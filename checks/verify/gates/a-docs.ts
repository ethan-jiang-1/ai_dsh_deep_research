// a-docs.ts — 域 A · md 文档卫生：tracked .md 的字节 / 链接 / 锚点 / 措辞合同（门禁列表 = context.gates 的 A 域段）。
//
// 从 2026-10-27 卫生轮前的单文件 verify.ts 原样切出（判据与文案逐字未改）；共享助手住
// ../context.ts。改本域门禁只需读本文件——域切分 = docs/testing.md §L0 表的 A–F 分组。

import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve, relative, isAbsolute, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROOT, fail, gitOnce, isGateActive, note, readTextCached, trackedFiles } from '../context.ts'
import { isRetiredRoot, retiredRootHint, scanDocument } from '../../lib/repo/doc-surface.ts'
import { loadRedirectMap, notePathProblems, pathExistsForDoc } from '../../lib/repo/note-paths.ts'
import { COUNT_NOUNS, countFraudTokens } from '../../lib/repo/doc-counts.ts'
import { commandsDocProblems, escapeRateLedgerProblems, packageCatalogProblems } from '../../lib/repo/docs-reference.ts'
import { MAX_REDIRECT_DEPTH, indexRedirects, resolveRedirect } from '../../lib/repo/redirect-ledger.ts'
import { isPrunedArchivePath, loadBacklogLedger } from '../../lib/repo/backlog-archive-ledger.ts'
import { scanMarkdownFences } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { fieldOf, isRecord } from '../../lib/shared/unknown-readers.ts'

/** 搬家登记簿 → 条目表（非法 JSON = 本门禁先红；非数组 = 红后按空表，不静默空转）。 */
const registryEntriesOf = (gate: string, registryPath: string): readonly unknown[] => {
  if (!existsSync(registryPath)) return []
  let parsed: unknown
  try { parsed = JSON.parse(readFileSync(registryPath, 'utf8')) } catch (e) {
    fail(gate, `test-path-redirects.json 非法 JSON：${e instanceof Error ? e.message : String(e)}`)
    return []
  }
  const raw = fieldOf(parsed, 'redirects')
  const items: readonly unknown[] = Array.isArray(raw) ? raw : []
  if (!Array.isArray(raw) && raw !== undefined) fail(gate, 'test-path-redirects.json 的 redirects 不是数组——账本形态不可判')
  return items
}

/** 读一篇 tracked Markdown，返回绝对路径与**围栏外**的逐行文本（文件缺席 = null，稀疏态由调用方跳过）。 */
const liveMarkdownLinesOf = (rel: string): { file: string, lines: string[] } | null => {
  const file = join(ROOT, rel)
  if (!existsSync(file)) return null
  const text = readTextCached(file).replace(/\r\n?/g, '\n')
  const fences = scanMarkdownFences(text)
  return {
    file,
    lines: text.split('\n').filter((_line, lineIdx) => !(fences[lineIdx]?.inFence || fences[lineIdx]?.isFenceBoundary)),
  }
}

export function runA() {
// ── md-utf8-newline（所有 tracked .md 严格 UTF-8、恰一个结尾换行；git
//    ls-files 驱动——运行区（gitignored bundle/profile 镜像）不扫，研究手册合同既有；
//    旧版全树 walk 曾被 live run 的 leads.md 双尾换行咬红，2026-09-24 修正范围）──
  if (isGateActive('md-utf8-newline')) {
    const gate = 'md-utf8-newline'
  // quotepath=false（2026-10-21 卫生轮补宽，md-links 同款先例）：非 ASCII tracked 路径
  //（_dist/安装手册.md）被引号转义后 existsSync miss → 稀疏态 continue 静默跳过 = 漏扫；
  // 反证 = gates.e2e 案例 md-utf8-newline-nonascii-path（先红后绿实录见案例注释）。
  const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files', '*.md'])
  if (r.status !== 0) fail(gate, `git ls-files 不可用（${r.stderr.slice(0, 120)}）——fail-loud`)
  else {
      for (const rel of r.stdout.split('\n').filter(Boolean)) {
        const f = join(ROOT, rel)
      if (!existsSync(f)) continue // 稀疏态防御（同 md-links）
      const raw = readFileSync(f)
      const text = raw.toString('utf8')
      // 逐字节比对：decode 后再 encode 不一致 = 有非法字节（BUG-811：旧的 `EF BF BD` 前置
      // 是 U+FFFD 的**合法**编码，只会在已替换的文本上命中，原始非法字节永远不会进入检查）。
      // 合法书写 U+FFFD 字面量时 roundtrip 相等 → 仍通过。
      if (!Buffer.from(text, 'utf8').equals(raw)) fail(gate, `${rel} 含非 UTF-8 字节`)
        if (!text.endsWith('\n')) fail(gate, `${rel} 缺结尾换行`)
      else if (text.endsWith('\n\n')) fail(gate, `${rel} 结尾多于一个换行`)
    }
    }
  }

  // ── md-links（除 notes/archived/*.md 冻结历史出链外，其余 tracked .md 的相对链接必须可解析且目标被 git 跟踪；git ls-files 驱动——基础整治 C10）──
  // 原版只扫具名目录（docs/notes/…），根目录其余 tracked .md 逃检——本单子文件初稿 31 条死链
  // 同刻全绿即实证。覆盖面 = tracked 集合（未 staged 的新文件扫不到——pre-commit 在 staged 后兜住）；反引号仓内路径归 doc-paths 门禁（2026-11-03）。
  // BUG-016 加宽（2026-10-07）：链接目标**盘上存在但未被 git 跟踪**同样红——旧判据查盘上
  // 存在性，绿色依赖机器状态（本机有归档产物就绿，fresh clone 即红，_done/_reference 摘要
  // 链接 research-workspace/archive/ 实证）。链接语法 = 仓内可解析承诺；引用运行区/本机数据
  // 请用反引号散文路径。目录目标按"其下有 tracked 文件"判。
  if (isGateActive('md-links')) {
    const gate = 'md-links'
  // quotepath=false（2026-10-07 ls-files 族收口同款）：非 ASCII 路径（_dist/安装手册.md）的
  // 引号转义会让 tracked 集合查不到 → 假红；旧版未加此参时该文件被 existsSync 跳过 = 静默漏扫
  const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files', '*.md'])
  if (r.status !== 0) {
      fail(gate, `git ls-files 不可用（${r.stderr.slice(0, 120)}）——本门禁覆盖面依赖仓库态，fail-loud`)
  } else {
      const lsAll = gitOnce(['-c', 'core.quotepath=false', 'ls-files'])
    if (lsAll.status !== 0) fail(gate, 'git ls-files（全量）不可用——tracked 目标判定失效，fail-loud')
    const trackedAll = new Set<string>(lsAll.stdout.split('\n').filter(Boolean))
    // 路径重定向登记簿（2026-11-15；2026-11-17 链式化）：旧路径只追加，旧条目的 `to` 可再次成为
    // `from`——解析沿链到最终落点；环/过深/重复 from/失真条目一律红。
    const registryPath = join(ROOT, 'checks', 'test-path-redirects.json')
    const archiveLedgerState = loadBacklogLedger(ROOT)
    if (archiveLedgerState.exists && archiveLedgerState.problems.length > 0) {
      for (const p of archiveLedgerState.problems) fail(gate, p)
    }
    const archiveLedger = archiveLedgerState.ledger
    let redirected = 0
    let prunedRefs = 0
    const entries: readonly unknown[] = registryEntriesOf(gate, registryPath)
      const indexed = indexRedirects(entries)
    for (const problem of indexed.problems) fail(gate, problem)
    const redirects = indexed.map
    for (const entry of entries) {
        const from = fieldOf(entry, 'from')
        const to = fieldOf(entry, 'to')
        if (typeof from !== 'string' || typeof to !== 'string') continue // 形状问题已报
      if (existsSync(join(ROOT, from))) {
          fail(gate, `重定向登记簿条目失真：${from} 仍在盘上——搬走时再登记，或删条目`); continue
      }
        const res = resolveRedirect(redirects, to)
      if (res.cycle || res.tooDeep) { fail(gate, `重定向登记簿${res.cycle ? '成环' : `链过深（>${MAX_REDIRECT_DEPTH}）`}：${from}`); continue }
        if (!existsSync(join(ROOT, res.final))) {
          if (isPrunedArchivePath(archiveLedger, res.final)) continue
          fail(gate, `重定向登记簿目标不存在：${from} → ${to}（最终 ${res.final}）`); continue
      }
        if (!trackedAll.has(res.final)) {
          if (isPrunedArchivePath(archiveLedger, res.final)) continue
          fail(gate, `重定向登记簿目标未被 git 跟踪：${from} → ${res.final}`); continue
      }
      }
      const ARCHIVE_POOL_INDEXES = new Set([
        '_backlog/_archived/AGENTS.md',
        '_backlog/_archived/README.md',
        '_backlog/_archived/fixed_bugs/README.md',
        '_backlog/_archived/settled_issues/README.md',
        '_backlog/_archived/suspended_bugs/README.md',
        '_backlog/_archived/suspended_issues/README.md',
        '_backlog/_archived/research/README.md',
      ])
      const isTrackedTarget = (abs: string): boolean => {
        const rel = relative(ROOT, abs)
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return false // BUG-1189：拒绝仓外绝对路径（如 /etc/hosts）
      if (trackedAll.has(rel)) return true
      try {
          if (statSync(abs).isDirectory()) {
            const prefix = rel.endsWith('/') ? rel : `${rel}/`
          for (const t of trackedAll) if (t.startsWith(prefix)) return true
        }
        } catch { /* 目标不存在由存在性断言管 */ }
        return false
    };
      for (const rel of r.stdout.split('\n').filter(Boolean)) {
        if (rel.startsWith('notes/archived/') && rel !== 'notes/archived/AGENTS.md') continue // 冻结归档免扫出链（README 宪章除外；入链仍归 archived-note-pointer）
      const f = join(ROOT, rel)
      if (!existsSync(f)) continue // 稀疏态防御
      const text = readFileSync(f, 'utf8').replace(/\r\n?/g, '\n')
      const lines = text.split('\n')
      const fences = scanMarkdownFences(text)
      for (const [lineIdx, line] of lines.entries()) {
          if (fences[lineIdx]?.inFence || fences[lineIdx]?.isFenceBoundary) continue
        for (const m of line.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
            const rawTarget = m[1]
          if (rawTarget === undefined) continue
            const target = rawTarget.split('#')[0] ?? ''
          if (!target || /^[a-z]+:\/\//i.test(target) || target.startsWith('mailto:')) continue
          const abs = resolve(dirname(f), target)
          if (!existsSync(abs)) {
              const relTarget = relative(ROOT, abs).split('\\').join('/')
              const isFrozenArchiveCard = rel.startsWith('_backlog/_archived/') && !ARCHIVE_POOL_INDEXES.has(rel)
            const res = resolveRedirect(redirects, relTarget)
            if (res.cycle || res.tooDeep) { fail(gate, `${rel}: 链接经重定向账本${res.cycle ? '成环' : '过深'} → ${relTarget}`); continue }
              if (res.final !== relTarget) {
                if (!existsSync(join(ROOT, res.final))) {
                  if (isFrozenArchiveCard && isPrunedArchivePath(archiveLedger, res.final)) {
                    prunedRefs++; continue
                  }
                  fail(gate, `${rel}: 链接经账本落到不存在的 ${res.final}（旧路径 ${relTarget}）`); continue
              }
                // 账本只服务**冻结层**：`notes/archived/`（封印件不追改）、`_backlog/_archived/`、
                // `vendor/`、`snapshots/replay/`。其余一律就地改指新位置——含 `notes/implemented/`
                // 与 `notes/rejected/`：上游 `implemented/AGENTS.md` 的"事实随实现同 diff 更新"
                // 是本仓执行的同一条纪律，账本对活跃层不构成豁免（2026-11-30 收口：此前 implemented/
                // rejected/ 在豁免名单里，53 篇 157 条链接靠重定向伪装成绿，活层事实静默腐烂）。
                // doc-paths 的退役根守卫看不见 markdown 链接目标，故这一条只在本门禁成立。
                if (!/^(notes\/archived\/|_backlog\/_archived\/|vendor\/|snapshots\/replay\/)/.test(rel)) {
                  fail(gate, `${rel}: 活文档链接依赖搬家账本 → ${relTarget}（现行 = ${res.final}）——活面必须直接指新路径；账本只服务冻结层`)
                continue;
                }
                redirected++; continue
            }
              if (isFrozenArchiveCard && isPrunedArchivePath(archiveLedger, relTarget)) {
                prunedRefs++; continue
              }
              fail(gate, `${rel}: 链接不可解析 → ${target}（若为搬家：登记 checks/test-path-redirects.json）`)
          } else if (!isTrackedTarget(abs)) fail(gate, `${rel}: 链接目标未被 git 跟踪 → ${target}（链接语法 = 仓内可解析承诺；运行区/本机数据引用请用反引号路径——BUG-016）`)
        }
        }
      }
      if (redirected > 0) note(gate, `${redirected} 条链接经 test-path-redirects.json 解析到新位置`)
      if (prunedRefs > 0) note(gate, `${prunedRefs} 条冻结热窗互引经 _backlog/_archived/ledger.json 放行`)
    }
  }

  // ── md-anchors（除 notes/archived/*.md 冻结历史出链外，其余相对链接的 #fragment 必须在目标文件里真的存在——
  //    《_agent_ready_development》语料 verify.ts 吸纳：它校验"内部链接与锚点"，
  //    本仓 md-links 只管文件存在，锚点漂移（标题改名后片段失效）是它的盲区。
  //    slug 规则照抄 GitHub：小写、去非 [字母/数字/_/空格/-]、空格→'-'、重复加 -N；
  //    另认手写 <a id="...">。外链与 mailto 不检（同 md-links）。）──
  if (isGateActive('md-anchors')) {
    const gate = 'md-anchors'
  const slug = (h: string): string => h
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')   // 链接 → 其文字
      .replace(/[*`]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_ -]/gu, '')
      .replaceAll(' ', '-')
  const anchorsOf = (f: string): Set<string> => {
      const out = new Set<string>()
    const seen = new Map<string, number>()
    const text = readTextCached(f).replace(/\r\n?/g, '\n')
    const fences = scanMarkdownFences(text)
    for (const [lineIdx, line] of text.split('\n').entries()) {
        if (fences[lineIdx]?.inFence || fences[lineIdx]?.isFenceBoundary) continue
      const m = /^ {0,3}#{1,6}\s+(.+?)\s*$/.exec(line)
      const heading = m?.[1]
      if (heading !== undefined) {
          const base = slug(heading)
        let a = base
        let n = seen.get(base) ?? 0
        while (out.has(a)) { n += 1; a = `${base}-${n}` }
          seen.set(base, n)
        out.add(a)
      }
        for (const id of line.matchAll(/<a\s+[^>]*\bid="([^"]+)"[^>]*>/g)) {
            const anchorId = id[1]
          if (anchorId !== undefined) out.add(anchorId)
        }
    }
      return out
  };
    const cache = new Map<string, Set<string>>()
  const anchorsFor = (f: string): Set<string> => {
      if (!cache.has(f)) cache.set(f, existsSync(f) ? anchorsOf(f) : new Set<string>())
    return cache.get(f) ?? new Set<string>()
  };
    // quotepath=false（2026-10-21 卫生轮补宽，同 md-utf8-newline/md-links 先例）：非 ASCII tracked
    // 路径的引号转义会让 existsSync miss → 静默跳过；反证 = gates.e2e 案例 md-anchors-nonascii-path。
    const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files', '*.md'])
  if (r.status !== 0) fail(gate, 'git ls-files 不可用——覆盖面依赖仓库态，fail-loud')
  else {
      for (const rel of r.stdout.split('\n').filter(Boolean)) {
        if (rel.startsWith('notes/archived/') && rel !== 'notes/archived/AGENTS.md') continue // 冻结归档免扫出链（README 宪章除外）
        const page = liveMarkdownLinesOf(rel)
        if (page === null) continue
        for (const line of page.lines) {
        for (const m of line.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
            const rawLink = m[1]
          if (rawLink === undefined) continue
            const [target = '', frag] = rawLink.split('#')
          if (!frag || /^[a-z]+:\/\//i.test(rawLink) || rawLink.startsWith('mailto:')) continue
          const abs = target === '' ? page.file : resolve(dirname(page.file), target)
          if (!existsSync(abs)) continue // 文件缺席归 md-links（单一失败源）
          let decodedFrag: string
          try {
            decodedFrag = decodeURIComponent(frag)
          } catch {
            fail(gate, `${rel}: 锚点百分比编码无效 → ${m[1]}`)
            continue
          }
          if (!anchorsFor(abs).has(decodedFrag)) {
              fail(gate, `${rel}: 锚点不可解析 → ${m[1]}（目标文件无此标题或 a-id）`)
          }
          }
        }
      }
    }
  }

  // ── doc-paths（live 文档 + Agent Note 现在时段的仓内路径必须存在（盘面 ∪ 搬家簿）——2026-11-03 七维卫生审计 D1-2；2026-11-30 扩到 notes 现在时段）──
  // 为什么：md-links 只管 Markdown 链接，反引号 / 散文 / 表格 / 围栏路径清单 / HTML href 里的散路径
  // 无人把守；agent 会照它们去读文件，指向空处 = 探索成本 + 误诊。
  // 形态正本 = checks/lib/repo/doc-surface.ts 的 SHAPES：本门禁只消费 token，不再自己枚举形态；
  // 形态台账 ↔ gates.e2e 案例双向对账（tests/checks/shared/doc-surface-shapes.test.ts），补一种写法不用改这里。
  // 分工：命令行（围栏 / 缩进 / CI）归 call-surface；本门禁只判路径面。
  // 范围：live 文档（notes/ 历史层、tests/fixtures/ 样本、vendor/、snapshots/replay/ 录制证据除外）；
  // 活指令面（_backlog/methods/*.md + _backlog/triggers.md）同在合同内——它们被技能与根 AGENTS 当
  // 当前步骤读（BUG-212：按目录判冻结会把活文档整树豁免）。
  // 解析优先级：仓根 → 文档所在目录（包内相对写法）→ `vendor/dsh/` 前缀；无扩展名再试
  // `.md/.mjs/.sh/.cjs/.ts`（`tools/README` 这类简写）。
  // 外链白名单（必须带理由）：company 仓路径与"守则要求不存在"的反例路径——路径存在性对它们不成立。
  // 构建产物（`packages/*/lib/`）按构建产物口径放行（gitignored，fresh clone 不存在）。
  // 退役根（dev|scripts|probes/run）残留引用点名报红；裸目录名、vendor/包内 shorthand、同句讨论退役放行。
  // 防空语料：路径 token / 散文 token / 文档数 / 活指令文档数 任一低于下限 → 红。
  if (isGateActive('doc-paths')) {
    const gate = 'doc-paths'
  const files = trackedFiles({
      gate,
      glob: '*.md',
      exclude: f => f.startsWith('vendor/') || f.startsWith('notes/') || f.startsWith('tests/fixtures/')
      || f.startsWith('snapshots/replay/')
      || (f.startsWith('_backlog/') && !f.startsWith('_backlog/methods/') && f !== '_backlog/triggers.md'),
      emptyMsg: '防空语料：未扫到任何 live 文档',
    })
  if (files) {
      const EXTS = ['.md', '.mjs', '.sh', '.cjs', '.ts']
    // 退役根名放行条件：① 裸目录名（讨论退役本身，以 / 结尾）② vendor 源 shorthand
    // （vendor/dsh/scripts/AGENTS.md 等）③ 包内 shorthand（packages/deep-research-pack/scripts/doctor.mjs）。
    const retiredAllowed = (p: string): boolean => !p.startsWith('vendor/') && (p.endsWith('/') || ['vendor/dsh/', 'packages/deep-research-pack/']
        .some(base => EXTS.concat(['']).some(e => existsSync(join(ROOT, base + p + e)))))
    // 显式豁免（必须带理由）：company 仓路径（外部参考，不随本仓）；反例路径（dev-runtime-clean 守则要求它不存在）。
    const EXEMPT = new Set(['docs/release.md', 'tests/layering.spec.ts', 'tools/harness-home'])
    const existsForDoc = (p: string, rel: string): boolean => pathExistsForDoc(ROOT, p, rel, EXEMPT)
    const FORM_LABEL: Record<string, string> = {
        backtick: '反引号路径', prose: '散文路径', table: '表格路径', 'fence-path': '围栏路径', 'html-href': 'HTML href 路径',
      };
      const isInstructionDoc = (f: string): boolean => f.startsWith('_backlog/methods/') || f === '_backlog/triggers.md'
    let checked = 0; let proseChecked = 0; let docs = 0; let instructionDocs = 0
    for (const { rel, text } of files) {
        docs++
      if (isInstructionDoc(rel)) instructionDocs++
      for (const token of scanDocument(text)) {
          if (token.kind === 'label') {
          // 讨论退役用裸目录名（`probes/run/`）；具体文件/无尾斜杠的入口名 = 引用。
            if (!/^(?:scripts|dev|probes\/run)(?:\/|$)/.test(token.text) || token.text.endsWith('/')) continue
          const hint = retiredRootHint(`${token.text}/`)
          fail(gate, `${rel}:${token.line} 链接文字是退役根名 \`${token.text}\`——现行 = ${hint}；标签也是入口名，agent 会照它去找`)
          continue;
          }
          if (token.kind !== 'path') continue
        const p = token.path
        if (typeof p !== 'string') continue
        checked++;
          if (token.form === 'prose' || token.form === 'table') proseChecked++
        if (isRetiredRoot(p)) {
            if (retiredAllowed(p)) continue
          fail(gate, `${rel}:${token.line} 退役根名 \`${p}\`——现行根 = ${retiredRootHint(p)}（vendor/包内 shorthand 与裸目录名已放行）`)
          continue;
          }
          if (existsForDoc(p, rel)) continue
        fail(gate, `${rel}:${token.line} ${FORM_LABEL[token.form] ?? '路径'} ${p} 不存在（仓根/文档目录/vendor 均未命中）——live 文档的散文件引用也是合同；修正路径或改用 Markdown 链接`)
      }
      }
      if (checked < 300) fail(gate, `防空语料：只解析到 ${checked} 条仓内路径 token（过少 = 扫描面被收窄）`)
    if (proseChecked < 50) fail(gate, `防空语料：只解析到 ${proseChecked} 条散文/表格仓内路径（过少 = 扫描面被收窄）`)
    if (docs < 100) fail(gate, `防空语料：只扫到 ${docs} 份 live 文档（过少 = 扫描面被收窄）`)
    if (instructionDocs < 4) fail(gate, `防空语料：只扫到 ${instructionDocs} 份活指令文档（_backlog/methods + triggers.md）——活/冻结按目录判是 BUG-212 的根因`)
  }

    // ── doc-paths · notes 现在时段：判据正本 = lib/repo/note-paths.ts（规则 = Note notes-present-tense-path-contract）；
    //    本块只管文件集与防空语料。
    const noteFiles = trackedFiles({
      gate,
      glob: '*.md',
      exclude: f => !f.startsWith('notes/implemented/') || f.endsWith('/AGENTS.md'),
      emptyMsg: '防空语料：notes/implemented/ 下未扫到任何 Note——现在时段路径合同失去对象',
    })
  if (noteFiles) {
      const { problems, stats } = notePathProblems({ root: ROOT, files: noteFiles, redirectMap: loadRedirectMap(ROOT) })
    for (const problem of problems) fail(gate, problem)
    if (stats.noteCount < 50) fail(gate, `防空语料：只扫到 ${stats.noteCount} 篇 implemented Note（过少 = 扫描面被收窄）`)
    if (stats.presentChecked < 100) fail(gate, `防空语料：现在时段只解析到 ${stats.presentChecked} 条路径 token（过少 = 节过滤器把正文全吃掉了）`)
    note(gate, `notes 现在时段 ${stats.presentChecked} 条路径 token 经盘面/搬家簿解析（${stats.ledgerHits} 条经簿）`)
  }
  }

  // ── archived-note-pointer（归档判定的可复核面——notes-stocktake 体检
  //    （_backlog/_archived/research/notes-stocktake/2026-10-08-notes-stocktake.md）结论"归档判据在本仓不可靠"的机械
  //    切片：活面（notes/archived/ 之外的 tracked .md）以 Markdown 链接引用
  //    notes/archived/<具体 Note> 前，必须在 checks/archived-note-pointers.json 登记
  //    （历史指针类，逐条带理由——登记动作 = 活面显式承认"我在引用冻结件"；被引用还想归档
  //    的 Note 由此在对账面上现形，归档进门条件的语义判断（「不再可能指导未来变更」）保留给人）。红 = ①未登记的
  //    活面→archived 链接；②登记条目失真（源文件已无此链接）；③登记条目失存（源/目标不在
  //    盘上、未跟踪、目标不在 archived）；④archived 语料非空但活面扫描集为空（范围收窄
  //    防空）。notes/archived/AGENTS.md 索引导航豁免。反引号裸路径不检（与 md-links 同边界
  //    ——wide 盘点另行决定）。已知边界：参考式定义 / 跨行链接 / 代码围栏内 / HTML href
  //    四形态逃逸（收窄 = 独立 writing-a-gate 轮，启动条件 = 出现真实的该形态引用）；带
  //    title 链接本门禁可捕（正则容忍尾注 title）而 md-links 失明（其正则遇空格即弃）。──
  if (isGateActive('archived-note-pointer')) {
    const gate = 'archived-note-pointer'
  const regPath = join(ROOT, 'checks', 'archived-note-pointers.json')
  const ls = gitOnce(['-c', 'core.quotepath=false', 'ls-files', '*.md'])
  if (ls.status !== 0) {
      fail(gate, `git ls-files 不可用（${ls.stderr.slice(0, 120)}）——本门禁覆盖面依赖仓库态，fail-loud`)
  } else if (!existsSync(regPath)) {
      fail(gate, 'checks/archived-note-pointers.json 缺席——登记簿是本门禁的判定面，fail-loud')
  } else {
      const all = ls.stdout.split('\n').filter(Boolean)
    // 生命周期宪章（AGENTS.md）与目录 README 不是 Note：它们是宪章，不入冻结语料，也不需登记指针。
    const archived = all.filter(p => p.startsWith('notes/archived/') && p.endsWith('.md') && !/\/(?:README|AGENTS)\.md$/.test(p))
    const live = all.filter(p => !p.startsWith('notes/archived/'))
    if (archived.length === 0) {
        fail(gate, 'notes/archived/ 零 Note——冻结语料为空，本门禁失去把守对象（真清空须同变更退役本门禁，不许静默空转）')
    } else if (live.length === 0) {
        fail(gate, '活面 .md 扫描集为空而 archived 语料非空——tracked 范围被收窄，fail-loud')
    }
      // 观测集：活面 Markdown 链接解析进 archived 的 (源, 目标) 对（代码围栏外；README 豁免）
      const observed = new Map<string, number>()
    for (const rel of live) {
        const page = liveMarkdownLinesOf(rel)
      if (page === null) continue // 稀疏态防御
        for (const line of page.lines) {
        for (const m of line.matchAll(/\[[^\]]*\]\(<?([^)\s]+?)>?(?:\s+"[^"]*")?\)/g)) {
            let t = m[1] ?? ''
          if (/^[a-z]+:/i.test(t)) continue // URL / mailto
          t = t.split('#')[0] ?? ''
          if (!t) continue // 纯锚
          const relTarget = relative(ROOT, resolve(dirname(page.file), t)).split(sep).join('/')
          if (relTarget.startsWith('..')) continue // 仓外目标不判
          if (!relTarget.startsWith('notes/archived/') || !relTarget.endsWith('.md') || /\/(?:README|AGENTS)\.md$/.test(relTarget)) continue
          const key = `${rel}\u0000${relTarget}`
          observed.set(key, (observed.get(key) ?? 0) + 1)
        }
        }
      }
      let pointers: unknown = null
    try { const parsed: unknown = JSON.parse(readFileSync(regPath, 'utf8')); pointers = fieldOf(parsed, 'pointers') } catch (e) {
        fail(gate, `登记簿不可解析（${String(e).slice(0, 80)}）`)
      pointers = null
    }
      if (pointers !== null) {
        if (!Array.isArray(pointers)) fail(gate, '登记簿 pointers 不是数组')
      const registered = new Set<string>()
      const entries: readonly unknown[] = Array.isArray(pointers) ? pointers : []
      for (const [i, entry] of entries.entries()) {
          const source = fieldOf(entry, 'source')
          const target = fieldOf(entry, 'target')
          const reason = fieldOf(entry, 'reason')
          if (typeof source !== 'string' || typeof target !== 'string' || typeof reason !== 'string' || !reason.trim()) {
            fail(gate, `登记簿第 ${i + 1} 条形状非法（需 source/target/reason 且 reason 非空）`)
          continue;
          }
          if (source.startsWith('notes/archived/')) fail(gate, `登记条目源在 archived 内（登记簿只收活面）：${source}`)
        const key = `${source}\u0000${target}`
        registered.add(key)
        if (!all.includes(source)) fail(gate, `登记条目失存（源不在 tracked .md）：${source} → ${target}`)
        if (!archived.includes(target)) {
            fail(gate, `登记条目失存（目标不在 notes/archived/）：${source} → ${target}（Note 复活/移位时同步登记簿）`)
        }
        }
        for (const [key, count] of observed) {
          if (!registered.has(key)) {
            const [s, t] = key.split('\u0000')
          fail(gate, `${s}: 未登记的活面→archived 链接 → ${t}（×${count}）——归档前解除引用，或在 checks/archived-note-pointers.json 登记为历史指针（带理由）`)
        }
        }
        for (const key of registered) {
          if (!observed.has(key)) {
            const [s, t] = key.split('\u0000')
          fail(gate, `登记条目失真（源文件已无此链接）：${s} → ${t}——更新或删除该条目`)
        }
        }
      }
    }
  }

  // ── count-free（live 文档不写硬编码计数）──
  // 为什么：门禁数 / tests 数 / 断言数 / 案例数是最易腐的一类自指事实；计数有正本（gates 数组 /
  // evaluation §L0 / CASES / ls），散文副本只会腐烂——一律改成"查正本"。
  // 名词闭集 = COUNT_NOUNS（一处登记）：词表窄于承诺 = 换一个名词就静默逃检（BUG-214：「案例」是
  // 增长最快的资产计数，却不在旧四名词里）。新增资产计数名词时同处登记，不要在别处补正则。
  // 范围：live 文件（notes/、vendor/、pnpm-lock.yaml、录制证据除外）；活指令面（_backlog/methods +
  // triggers.md）同在合同内——它们是当前步骤，不是历史（BUG-212 同源）。
  // 已知边界：中文数字与枚举不检（语义面由 docs-consistency 契约承接）。
  // 防空语料：0 个文件被检查 / 名词表过短 → 红。
  if (isGateActive('count-free')) {
    const gate = 'count-free'
  if (COUNT_NOUNS.length < 5) fail(gate, '防空语料：计数名词表过短——词表本身就是判据面')
  // 枚举四件套收口（形态正本 = trackedFiles 助手头注）；范围与防空语料措辞是本门禁自己的。
  const files = trackedFiles({
      gate,
      exclude: f => f.startsWith('vendor/') || f.startsWith('notes/') || f === 'pnpm-lock.yaml'
      || f.startsWith('snapshots/replay/') || f.startsWith('tests/fixtures/run-state/')
      || (f.startsWith('_backlog/') && !f.startsWith('_backlog/methods/') && f !== '_backlog/triggers.md'),
      emptyMsg: '防空语料：未扫到任何 live 文件',
    })
  if (files) for (const { rel, text } of files) {
      for (const token of countFraudTokens(text)) {
        const line = text.slice(0, token.index).split('\n').length
      fail(gate, `${rel}:${line} 写死计数"${token.match}"——计数有正本（gates 数组 / evaluation §L0 / CASES / ls），散文改指正本`)
    }
    }
  }
  // ── doc-now-only（live 文档只写 now，不写变更史）──
  // 为什么：docs/AGENTS.md §写作规则明令"写当前状态，不写变更史"，但 2026-09-26 清扫实测 live 文档
  // 里成片出现"已销账 / 修订 → / 曾用 / 首版…已由…替换"——读者会据此以为旧结论仍有效。
  // 范围：live 文档（排除 notes/ 历史层与 vendor/）。豁免两处——① `docs/AGENTS.md`（它是这条规则
  // 的家，slop 清单必须能举例禁用词）；② **含本门禁名 `doc-now-only` 的行**（本门禁在
  // testing.md §L0 的登记行与本节注释都要点名禁用词，否则规则无从表述）。
  // 防空语料：0 个文件被检查 → 红。
  if (isGateActive('doc-now-only')) {
    const gate = 'doc-now-only'
  // 枚举四件套收口（形态正本 = trackedFiles 助手头注——quotepath=false 即非 ASCII 的 .md 不再被
  // 引号转义输出而静默漏扫，_dist/安装手册.md 实测；不可读改为报红而非裸读崩栈）；豁免与
  // 防空语料措辞是本门禁自己的。
  const files = trackedFiles({
      gate,
      glob: '*.md',
      exclude: f => f.startsWith('vendor/') || f.startsWith('notes/') || f === 'docs/AGENTS.md',
      emptyMsg: '防空语料：未扫到任何 live 文档',
    })
  if (files) for (const { rel, text } of files) {
      const lines = text.split('\n')
    for (const mm of text.matchAll(/已销账|修订 →|曾用|首版[^\n]{0,15}已由/g)) {
        const line = text.slice(0, mm.index).split('\n').length
      if ((lines[line - 1] ?? '').includes('doc-now-only')) continue // 规则自身的表述行
      fail(gate, `${rel}:${line} 含变更史措辞"${mm[0]}"——live 文档只写 now；历史归 notes/ 与 git`)
    }
    }
  }

  // ── doc-budgets（常驻文档 UTF-8 字节预算——上游 verify-doc-budgets 的中文等价物：预算由
  //    checks/doc-budgets.json 拥有（不硬编码），登记项必须存在、不超字节上限且留 ≥5% 余量
  //    （2026-12-12：余量是给"下一行"的空间；docs/README 95.2% 实例），仓内新增
  //    AGENTS.md 必须登记（缺登记即红）。guides 与正文档是生长面，不设顶（vendor "review
  //    governs unbudgeted tiers" 同款）。运行区（tools/）与 vendor 不扫。──
  if (isGateActive('doc-budgets')) {
    const gate = 'doc-budgets'
  const manifestPath = join(ROOT, 'checks', 'doc-budgets.json')
  if (!existsSync(manifestPath)) fail(gate, 'checks/doc-budgets.json 缺席——常驻文档预算的 owner')
  else {
      let manifest: Record<string, unknown> = {}
    try {
        const parsed: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (isRecord(parsed)) manifest = parsed
      else fail(gate, 'doc-budgets.json 不是 JSON 对象——预算 manifest 不可判')
    } catch (error) { fail(gate, `doc-budgets.json 不是合法 JSON：${String(error).slice(0, 80)}`) }
      // `_` 前缀默认是 manifest 元数据键（_note/_unit/_raises）；但 `_backlog/AGENTS.md` 是真实路径，
      // 也必须受预算（2026-10-20 审计 P1：旧过滤把它的预算静默跳过）。
      const budgeted = Object.keys(manifest).filter(k => !k.startsWith('_') || k.endsWith('.md'))
    for (const rel of budgeted) {
        const limit = manifest[rel]
      if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
          fail(gate, `${rel}: 预算上限非法（${JSON.stringify(limit)}）——须为正整数字节数`)
        continue;
        }
        const f = join(ROOT, rel)
      if (!existsSync(f)) { fail(gate, `${rel}: 已登记预算但文件缺席`); continue }
        const bytes = Buffer.byteLength(readFileSync(f, 'utf8'), 'utf8')
      if (bytes > limit) {
          fail(gate, `${rel} ${bytes} B > 预算 ${limit} B——处置序：下放/压缩；升顶须改 manifest 并在同一变更登记理由`)
      } else {
          const free = limit - bytes
          const floor = Math.ceil(limit * 0.05)
        if (free < floor) {
            fail(gate, `${rel} ${bytes} B / 预算 ${limit} B：余量 ${free} B < 5%（下限 ${floor} B）——下放/压缩；升顶须改 manifest 并在同一变更登记理由`)
        }
      }
      }
      // AGENTS.md 枚举 = tracked-only（git ls-files；md-links 族同款 quotepath=false）。
      // 2026-10-08 收口（审计 P3 件④）：原 walk(ROOT) 无差别枚举把 gitignored 运行区卷进
      // 预算登记面——release.entry probeWs 直接铺工作区（非 node_modules 层）的 AGENTS.md
      // 实测误红（runtime/smoke-workspace 探针复现）。范围纪律正解 = 覆盖面跟 tracked 走。
      const lsAgents = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-files', '*AGENTS.md'], { cwd: ROOT, encoding: 'utf8' })
    if (lsAgents.status !== 0) fail(gate, `git ls-files 不可用（${lsAgents.stderr.slice(0, 120)}）——覆盖面依赖仓库态，fail-loud`)
    for (const rel of lsAgents.stdout.split('\n').filter(Boolean)) {
        if (rel.startsWith('tools/') || rel.startsWith('vendor/')) continue
      if (!Object.hasOwn(manifest, rel)) fail(gate, `${rel}: 常驻指令文件未登记预算（checks/doc-budgets.json）`)
    }
    }
  }

  // ── surface-claims（维护面声明一致性，2026-11-17）：三个门户 README 首屏的面词 = docs/policy.md §3.2
  // 三根面表；只钉可稳定判真假的面词，「装什么/不装什么」散文归交付自审。──
  if (isGateActive('surface-claims')) {
    const gate = 'surface-claims'
  const contractPath = join(ROOT, 'docs', 'policy.md')
  if (!existsSync(contractPath)) {
      fail(gate, 'docs/policy.md 缺席——维护面合同正本必须在盘上')
  } else {
      const contract = readFileSync(contractPath, 'utf8')
    const surfaces: Array<[string, string, string]> = [['checks/README.md', 'judge', 'checks/'], ['probes/README.md', 'show', 'probes/'], ['tools/README.md', 'operate', 'tools/']]
    for (const [rel, face, root] of surfaces) {
        const f = join(ROOT, rel)
      if (!existsSync(f)) { fail(gate, `${rel} 缺席——维护面门户必须在盘上`); continue }
        const head = readFileSync(f, 'utf8').split('\n').slice(0, 12).join('\n')
      if (!head.includes(`维护面：**${face}**`)) fail(gate, `${rel} 首屏未声明维护面 = ${face}——门户第一屏必须与 docs/policy.md §3.2 同词（面词是判据，不是文风）`)
      const row = contract.split('\n').find(line => line.startsWith(`| \`${root}\` |`))
      if (!row) { fail(gate, `docs/policy.md §3.2 缺 ${root} 行——三根面表必须逐根在场`); continue }
        if (!row.includes(`| ${face}`)) fail(gate, `docs/policy.md §3.2 的 ${root} 面不是 ${face}：${row.slice(0, 80)}…——README 与合同页打架`)
    }
    }
  }

  // ── docs-reference-fresh（参考生成物（三份 generated + escape-rate-ledger）新鲜度与 commands.md ↔ package.json 双向校验）──
  if (isGateActive('docs-reference-fresh')) {
    const gate = 'docs-reference-fresh'
  for (const problem of [...packageCatalogProblems(ROOT), ...commandsDocProblems(ROOT), ...escapeRateLedgerProblems(ROOT)]) fail(gate, problem)
}

// ══ 域 B · pack 与驾驶舱（preset 形状/pack 声明/client 半/槽与登记合同） ══
}
