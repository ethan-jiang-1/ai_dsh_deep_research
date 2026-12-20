// staged-change-pairing — 暂存区里的成对变更判据（D52）。纯函数；消费 = verify 门禁
// `staged-change-pairing`（pre-commit 的暂存索引；无暂存 = 无对象）。
//
// 三条规则：
//   ① 归档卡移入 `_backlog/_archived/settled_issues/` 时，其 `去向` 指向的 Note 必须在同一暂存集
//      （「Note 与卡关闭同变更」从散文规则变成可判）；
//   ② `snapshots/replay/**/ui.expected.md` 变更时，同目录 `snapshot.json` 必须在暂存集且
//      `lastRewrite.why` 非空、载体存在（金标准重录必须带理由）；
//   ③ bug 卡归档到 `_archived/fixed_bugs/` 时，卡内「改动」声明的至少一个仓内文件必须在同一暂存集，
//      且 `## 修复落地` 有红证/绿证的实跑片段——只翻状态/移动卡 = 假修（2026-11-14 事故：
//      批量把卡改已修并移动，repo 无任何变更；红→绿证据必须是流程的一部分，不是散文）。
//
// 边界：`staged` 由调用方从 `git diff --cached --name-status -M` 解析（不在本件跑 git）；
// `read`/`exists` 由调用方注入（keyless 测试不触盘）。
import { posix } from 'node:path'
import {
  BACKLOG_LEDGER_REL,
  BUG_ID_WORD_RE,
  STAGED_ACTIVE_BUG_RE,
  STAGED_FIXED_BUG_RE,
  expandBugRangesToSet,
  parseBacklogLedger,
  prunedFixedBugsOf,
  prunedResearchOf,
  prunedSettledIssuesOf,
} from './backlog-archive-ledger.ts'
import { dispositionOf, dispositionTargetsOf } from './backlog-liveness.ts'
import { fixGuardOf } from './fix-evidence.ts'
import { fixChangePathsOf, fixEvidenceProblems } from './fix-evidence.ts'
import { resolveRedirect } from './redirect-ledger.ts'

/** 一条暂存条目（`git diff --cached --name-status -M` 的一行；R/C 带两段路径）。 */
export interface StagedChange {
  status: string
  paths: string[]
}

/** `stagedChangePairingProblems` 的注入面（读盘由调用方给，本件不触盘）。 */
export interface StagedChangePairingInput {
  staged: readonly StagedChange[]
  read: (rel: string) => string | null
  exists: (rel: string) => boolean
  readHead?: (rel: string) => string | null
  redirectMap?: ReadonlyMap<string, string> | undefined
}

/**
 * 解析 `git diff --cached --name-status -M` 输出。
 */
export function parseStagedChanges(text: string): StagedChange[] {
  const out: StagedChange[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    const parts = line.split('\t')
    const status = (parts[0] ?? '').trim()
    const paths = parts.slice(1).map(part => part.trim()).filter(part => part !== '')
    if (status === '' || paths.length === 0) continue
    out.push({ status, paths })
  }
  return out
}

/**
 * `snapshot.json` 的 `lastRewrite.why`（外部 JSON 边界：只认对象上的字符串字段，其余一律空串）。
 * @param snapshot - 已解析的 snapshot.json（未知形状）。
 * @returns 去空白后的 why；缺失/非字符串 = 空串。
 */
const lastRewriteWhyOf = (snapshot: unknown): string => {
  if (snapshot === null || typeof snapshot !== 'object' || !('lastRewrite' in snapshot)) return ''
  const { lastRewrite } = snapshot
  if (lastRewrite === null || typeof lastRewrite !== 'object' || !('why' in lastRewrite)) return ''
  return typeof lastRewrite.why === 'string' ? lastRewrite.why.trim() : ''
}

/**
 * 暂存区配对判据。
 * @returns 失败原因（空 = 绿）。
 */
export function stagedChangePairingProblems({ staged, read, exists, readHead, redirectMap }: StagedChangePairingInput): string[] {
  const problems: string[] = []
  const present = new Set<string>()
  const statusOf = new Map<string, string>()
  for (const entry of staged) {
    if (entry.status === 'D') continue
    const dest = entry.paths.at(-1)
    if (dest !== undefined) present.add(dest)
    for (const path of entry.paths) statusOf.set(path, entry.status)
  }

  // ① 新归档卡（R/A）↔ Note 同暂存集（M 为已归档旧卡的链接/措辞维护，不倒查已冻结 Note）
  const ACTIVE_NOTE_RE = /^notes\/(?:implemented|rejected|proposed)\/.+\.md$/
  for (const entry of staged) {
    if (!/^[RAC]/.test(entry.status)) continue
    const card = entry.paths.at(-1)
    if (card === undefined || !/^_backlog\/_archived\/settled_issues\/[^/]+\.md$/.test(card)) continue
    if (card.endsWith('/README.md')) continue
    const text = read(card)
    if (text === null) continue
    const disposition = dispositionOf(text)
    const seen = new Set<string>()
    for (const target of dispositionTargetsOf(text)) {
      if (target.value.startsWith('http')) continue
      const targetPath = target.kind === 'link' || target.value.startsWith('../')
        ? posix.normalize(posix.join(posix.dirname(card), target.value))
        : posix.normalize(target.value)
      if (targetPath.startsWith('..') || !ACTIVE_NOTE_RE.test(targetPath) || /\/(?:AGENTS|README)\.md$/.test(targetPath) || seen.has(targetPath)) continue
      seen.add(targetPath)
      // none / deferred 引用既有已存在的非 rejected Note 时不要求无故修改该 Note；伴生 rejected Note 仍必须同暂存。
      if ((disposition === 'none' || disposition === 'deferred') && !targetPath.startsWith('notes/rejected/') && exists(targetPath)) continue
      if (!present.has(targetPath)) {
        const hint = targetPath.startsWith('notes/rejected/')
          ? '并挂入所属活 docs/'
          : '先补 Note 的验证节再提交'
        problems.push(`${card} 归档但其去向 Note ${targetPath} 不在同一暂存集——卡关闭与 Note 必须同变更（${hint}）`)
      }
    }
  }

  // ③ bug 修复卡：同暂存集必须有卡内「改动」声明的代码/测试/文档变更，且红证/绿证在场。
  //    这一条直接咬 2026-11-14 事故：批量翻已修 + 移动卡，repo 没有其它变更。
  //    活跃 修复落地 卡也拦（不只归档）：状态一翻就得有实证，不能等归档才补。
  const fixPairProblems = (card: string, text: string, { allowPriorLanded = false }: { allowPriorLanded?: boolean } = {}): string[] => {
    const evidence = fixEvidenceProblems(text)
    if (evidence.length > 0) return [`${card} 不是可复核的修复：${evidence.join('；')}——先写 ## 修复落地 的 改动/红证/绿证/guard`]
    const guard = fixGuardOf(text)
    if (guard !== null && typeof guard.path === 'string') {
      if (!exists(guard.path)) {
        return [`${card} 的 guard 路径不存在：${guard.path}——修复必须沉淀永久守卫，或写 notMechanizable + trigger`]
      }
      const bugId = BUG_ID_WORD_RE.exec(card)?.[0] ?? null
      if (!present.has(guard.path)) {
        const guardText = read(guard.path) ?? ''
        const claimsBug = bugId !== null
          && new RegExp(`^\\s*(?:await\\s+)?(?:t\\.)?(?:test|it)\\(\\s*['"\`][^'"\`]*?\\b${bugId}\\b`, 'm').test(guardText)
        const isSmoke = guard.path.startsWith('checks/smoke/') && present.has('checks/lib/harness/gates-cases.ts')
        if (!claimsBug && !isSmoke) {
          return [`${card} 的 guard.path (${guard.path}) 未在同一暂存集修改，且不含 ${bugId ?? '对应 BUG'} 标题声明——禁止借无关旧测试零改动挂靠`]
        }
      }
    }
    // 只做精确文件对账：目录前缀不再命中任意同目录 staged 文件（BUG-189）。
    const changes = fixChangePathsOf(text)
      .filter((path): path is string => typeof path === 'string' && !path.startsWith('_backlog/'))
    const hit = changes.filter(path => present.has(path))
    if (hit.length === 0) {
      if (allowPriorLanded && changes.length > 0 && changes.every(path => exists(path))) return []
      return [`${card} 的「改动」没有任何文件在同一暂存集——只翻状态/移动卡不算修复；先落代码/测试并跑出红→绿`]
    }
    return []
  }
  const hasPriorLandedInHead = (entry: StagedChange): boolean => {
    if (!entry.status.startsWith('R') || entry.paths.length < 2 || readHead === undefined) return false
    const prev = entry.paths[0]
    if (prev === undefined || !STAGED_ACTIVE_BUG_RE.test(prev)) return false
    const headText = readHead(prev)
    if (headText === null || !/^status:\s*修复落地\s*$/m.test(headText)) return false
    if (fixEvidenceProblems(headText).length > 0) return false
    const headChanges = fixChangePathsOf(headText)
      .filter((path): path is string => typeof path === 'string' && !path.startsWith('_backlog/'))
    return headChanges.length > 0 && headChanges.every(path => exists(path))
  }
  for (const entry of staged) {
    // BUG-877：R/C 也是「新翻状态」的入口（仅 A/M 会漏掉改名/复制绕过 fix-evidence 配对）。
    if (!/^[AMRC]/.test(entry.status)) continue
    const card = entry.paths.at(-1)
    if (card === undefined || !STAGED_ACTIVE_BUG_RE.test(card)) continue
    const text = read(card)
    if (text === null) continue
    if (!/^status:\s*修复落地\s*$/m.test(text)) continue
    problems.push(...fixPairProblems(card, text))
  }
  for (const entry of staged) {
    // 只判**新归档**（R/A/C）；已归档卡的链接/措辞维护是 M，不应被倒查历史改动。
    if (!/^[RAC]/.test(entry.status)) continue
    const card = entry.paths.at(-1)
    if (card === undefined || !STAGED_FIXED_BUG_RE.test(card)) continue
    const text = read(card)
    if (text === null) continue
    if (!/^status:\s*已修\s*$/m.test(text)) {
      problems.push(`${card} 归档修复卡 status 必须为 已修（当前不是——状态机与目录必须互验）`)
      continue
    }
    problems.push(...fixPairProblems(card, text, { allowPriorLanded: hasPriorLandedInHead(entry) }))
  }

  // ② ui.expected / sidecars / workspace.expected/** ↔ snapshot.lastRewrite：
  // 场景宣言 snapshot.json 住场景根，case 子目录里的侧车（<scene>/<role>/system-prompt.expected.txt）
  // 与终态世界树（<scene>/<case>/workspace.expected/**）都向上归属到最近的 snapshot.json。
  const snapshotSceneDir = (startDir: string): string => {
    let dir = startDir
    while (dir.startsWith('snapshots/replay') && !exists(`${dir}/snapshot.json`)) {
      dir = dir.slice(0, dir.lastIndexOf('/'))
    }
    return dir.startsWith('snapshots/replay') ? dir : startDir
  }
  const expectedRewriteProblems = (path: string, sceneDir: string, { flag, label }: { flag: string, label: string }): void => {
    const snapshotPath = `${sceneDir}/snapshot.json`
    if (!present.has(snapshotPath)) {
      problems.push(`${path} 变更但 ${snapshotPath} 未暂存——${label}必须同 diff 写 lastRewrite（${flag} --why <载体>）`)
      return
    }
    let parsed: unknown = null
    try { parsed = JSON.parse(read(snapshotPath) ?? '') } catch { parsed = null }
    const why = lastRewriteWhyOf(parsed)
    if (why === '') {
      problems.push(`${snapshotPath} 缺 lastRewrite.why——${label}必须带 --why <载体>`)
    } else if (why !== 'none' && !/^https?:/.test(why) && !exists(why)) {
      problems.push(`${snapshotPath} 的 lastRewrite.why 指向不存在的载体：${why}`)
    }
  }
  const deletedOrChanged = new Map<string, string>()
  for (const entry of staged) {
    for (const path of entry.paths) {
      if (statusOf.has(path)) continue
      if (entry.status === 'D') deletedOrChanged.set(path, 'D')
    }
  }
  for (const [path, status] of [...statusOf, ...deletedOrChanged]) {
    // 金标准三件：ui.expected.md（渲染）/ system-prompt.expected.txt（persona）/ tool-schemas.expected.json（工具表）。
    // 侧车由 --refresh-sidecars 回写；A = 随 pin 落地的新文件，同 ui.expected 的 A 例外。
    const match = /^(snapshots\/replay\/.+)\/(?:ui\.expected\.md|system-prompt\.expected\.txt|tool-schemas\.expected\.json)$/.exec(path)
    const sceneRel = match?.[1]
    if (sceneRel !== undefined) {
      // 只判「重录」（M/R）。A = 新场景的首次金标准（随场景一起生成），没有 lastRewrite 语义；
      // gates.e2e 的全量副本把所有文件标 A，也必须落在这里。
      if (!/^[MR]/.test(status)) continue
      expectedRewriteProblems(path, snapshotSceneDir(sceneRel), {
        flag: '--update-expected',
        label: '金标准重录',
      })
      continue
    }
    const ws = /^(snapshots\/replay\/.+)\/workspace\.expected(?:\/|$)/.exec(path)
    const wsScene = ws?.[1]
    if (wsScene === undefined || status === 'A') continue
    expectedRewriteProblems(path, snapshotSceneDir(wsScene), {
      flag: '--update-workspace-expected',
      label: '期望树重写（workspace.expected 是独立 oracle）',
    })
  }

  // ④ _backlog/_archived/ledger.json 单调棘轮：禁止删除/移走、禁止回退 nextBugIdFloor、
  //    禁止缩减三池出树集合/permanentGuards（允许经 redirectMap 合法迁移），禁止篡改历史 epochs。
  const ledgerDeletedOrMovedAway = staged.some(
    entry => (entry.status === 'D' && entry.paths[0] === BACKLOG_LEDGER_REL)
      || (entry.status.startsWith('R') && entry.paths[0] === BACKLOG_LEDGER_REL && entry.paths.at(-1) !== BACKLOG_LEDGER_REL),
  )
  const ledgerWritten = staged.find(
    entry => /^[AMRC]/.test(entry.status) && entry.paths.at(-1) === BACKLOG_LEDGER_REL,
  )
  const headRaw = readHead?.(BACKLOG_LEDGER_REL) ?? null
  if (ledgerDeletedOrMovedAway && ledgerWritten === undefined) {
    if (headRaw !== null) problems.push(`${BACKLOG_LEDGER_REL} 禁止删除或移走——冷账本是单调只增事实源`)
  }
  if (ledgerWritten !== undefined) {
    const stagedRaw = read(BACKLOG_LEDGER_REL)
    if (stagedRaw === null) {
      problems.push(`${BACKLOG_LEDGER_REL} 已暂存但不可读`)
    } else {
      let stagedParsed: unknown = null
      try { stagedParsed = JSON.parse(stagedRaw) } catch { stagedParsed = null }
      const stagedCheck = parseBacklogLedger(stagedParsed)
      if (stagedCheck.ledger === null) {
        problems.push(`${BACKLOG_LEDGER_REL} 暂存版结构非法：${stagedCheck.problems.join('；')}`)
      } else if (headRaw !== null) {
        let headParsed: unknown = null
        try { headParsed = JSON.parse(headRaw) } catch { headParsed = null }
        const headCheck = parseBacklogLedger(headParsed)
        if (headCheck.ledger !== null) {
          const headLedger = headCheck.ledger
          const nextLedger = stagedCheck.ledger
          if (nextLedger.watermark.nextBugIdFloor < headLedger.watermark.nextBugIdFloor) {
            problems.push(
              `${BACKLOG_LEDGER_REL} watermark.nextBugIdFloor 回退（${headLedger.watermark.nextBugIdFloor} → `
              + `${nextLedger.watermark.nextBugIdFloor}）——单调只增`,
            )
          }
          const nextBugs = expandBugRangesToSet(prunedFixedBugsOf(nextLedger))
          for (const bugNum of expandBugRangesToSet(prunedFixedBugsOf(headLedger))) {
            if (!nextBugs.has(bugNum)) {
              problems.push(`${BACKLOG_LEDGER_REL} fixed_bugs 不得删减已出树编号 BUG-${bugNum}`)
              break
            }
          }
          const nextIssues = new Set(prunedSettledIssuesOf(nextLedger))
          for (const stem of prunedSettledIssuesOf(headLedger)) {
            if (!nextIssues.has(stem)) {
              problems.push(`${BACKLOG_LEDGER_REL} settled_issues 不得删减已出树条目 ${stem}`)
              break
            }
          }
          const nextResearch = new Set(prunedResearchOf(nextLedger))
          for (const slug of prunedResearchOf(headLedger)) {
            if (!nextResearch.has(slug)) {
              problems.push(`${BACKLOG_LEDGER_REL} research 不得删减已出树条目 ${slug}`)
              break
            }
          }
          const nextGuards = new Set(nextLedger.permanentGuards)
          for (const guardPath of headLedger.permanentGuards) {
            if (nextGuards.has(guardPath)) continue
            let migrated = false
            if (redirectMap !== undefined) {
              const res = resolveRedirect(redirectMap, guardPath)
              if (res.depth > 0 && !res.cycle && !res.tooDeep && nextGuards.has(res.final)) migrated = true
            }
            if (!migrated) {
              problems.push(`${BACKLOG_LEDGER_REL} permanentGuards 不得删减已沉淀守卫 ${guardPath}`)
              break
            }
          }
          if (nextLedger.epochs.length < headLedger.epochs.length) {
            problems.push(`${BACKLOG_LEDGER_REL} epochs 不得删减历史批次（${headLedger.epochs.length} → ${nextLedger.epochs.length}）`)
          } else {
            for (let i = 0; i < headLedger.epochs.length; i += 1) {
              const prevEp = headLedger.epochs[i]
              const currEp = nextLedger.epochs[i]
              if (prevEp === undefined || currEp === undefined) continue
              if (currEp.id !== prevEp.id || currEp.date !== prevEp.date || currEp.parentSha !== prevEp.parentSha) {
                problems.push(`${BACKLOG_LEDGER_REL} epochs[${i}] 元数据（id/date/parentSha）禁止修改`)
                break
              }
              const prevBugs = expandBugRangesToSet(prevEp.fixed_bugs)
              const currBugs = expandBugRangesToSet(currEp.fixed_bugs)
              const sameBugSet = prevBugs.size === currBugs.size && [...prevBugs].every(n => currBugs.has(n))
              if (!sameBugSet) {
                problems.push(`${BACKLOG_LEDGER_REL} epochs[${i}] fixed_bugs 是历史冻结集，禁止增删（历史归档只能追加新 epoch）`)
                break
              }
              const prevHashes = prevEp.fixed_bug_hashes ?? {}
              const currHashes = currEp.fixed_bug_hashes ?? {}
              const prevHashKeys = Object.keys(prevHashes).sort()
              const currHashKeys = Object.keys(currHashes).sort()
              const sameHashes = prevHashKeys.length === currHashKeys.length
                && prevHashKeys.every((key, idx) => currHashKeys[idx] === key && prevHashes[key] === currHashes[key])
              if (!sameHashes) {
                problems.push(`${BACKLOG_LEDGER_REL} epochs[${i}] fixed_bug_hashes 是历史冻结集，禁止增删改`)
                break
              }
              const sameIssues = prevEp.settled_issues.length === currEp.settled_issues.length
                && prevEp.settled_issues.every((stem, idx) => currEp.settled_issues[idx] === stem)
              if (!sameIssues) {
                problems.push(`${BACKLOG_LEDGER_REL} epochs[${i}] settled_issues 是历史冻结集，禁止增删改`)
                break
              }
              const sameResearch = prevEp.research.length === currEp.research.length
                && prevEp.research.every((slug, idx) => currEp.research[idx] === slug)
              if (!sameResearch) {
                problems.push(`${BACKLOG_LEDGER_REL} epochs[${i}] research 是历史冻结集，禁止增删改`)
                break
              }
            }
            for (let i = headLedger.epochs.length; i < nextLedger.epochs.length; i += 1) {
              const appended = nextLedger.epochs[i]
              if (appended === undefined) continue
              if (appended.fixed_bugs.length > 0 && appended.fixed_bug_hashes === undefined) {
                problems.push(`${BACKLOG_LEDGER_REL} epochs[${i}] 新增 fixed_bugs 必须带完整 fixed_bug_hashes（历史归档不得无哈希扩张）`)
              }
            }
          }
        }
      }
    }
  }
  return problems
}
