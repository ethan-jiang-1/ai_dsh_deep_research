// backlog-liveness — 问题卡、缺陷、调研、方法与归档索引的结构合同（frontmatter 状态 / 结论倾向
// 闭集头 / 状态行镜像互查 / 池成员索引点名 / ready 门工件）。消费 = verify 门禁 backlog-liveness 与
// tests/backlog-liveness.test；规则正本 = _backlog/AGENTS（状态机）+ _backlog/README（工作路径/关闭）。
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join, posix, resolve } from 'node:path'
import { BACKLOG_LEDGER_REL, loadBacklogLedger, validateBacklogLedger } from './backlog-archive-ledger.ts'
import { fixEvidenceProblems, fixGuardOf } from './fix-evidence.ts'
import { indexRedirects, redirectEntriesOf, resolveRedirect } from './redirect-ledger.ts'

const CARD_STATES = {
  issues: ['推敲中', '待落地', '等人拍板'], bugs: ['排查中', '修复就绪', '修复落地', '等人拍板'],
  '_archived/settled_issues': ['已结'], '_archived/suspended_issues': ['叫停'],
  '_archived/fixed_bugs': ['已修'], '_archived/suspended_bugs': ['待修'],
}
type CardShelf = keyof typeof CARD_STATES
/** shelf 名是否在卡状态闭集表里（研究/方法页没有 status 闭集）。 */
const isCardShelf = (value: string): value is CardShelf => Object.hasOwn(CARD_STATES, value)
const GRADUATION = ['未定', '现在做', '以后做', '不做', '并入已有']
const SHELVES = [...Object.keys(CARD_STATES), 'research', '_archived/research', 'methods']
const METHODS = ['requirements-elicitation', 'requirements-probes', 'requirements-synthesis',
  'validation-design', 'validation-evidence', 'validation-judgment', 'issue-to-note']
const DATE_SLUG = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** frontmatter 解析结果：要么整份不可用（error），要么是扁平等长标量映射（fields）。 */
type MetadataResult = { error: string, fields?: undefined } | { error?: undefined, fields: Map<string, string> }

// The local contract admits a flat mapping of one-line scalars, not arbitrary YAML documents.
function metadata(text: string): MetadataResult {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1]
  if (block === undefined) return { error: 'missing frontmatter' }
  const fields = new Map<string, string>()
  for (const line of block.split('\n')) {
    if (!line.trim() || /^\s*#/.test(line)) continue
    const m = /^([A-Za-z][\w-]*):[ \t]*(.*?)[ \t]*$/.exec(line)
    if (!m) return { error: 'frontmatter must be a unique flat scalar mapping' }
    const key = m[1]
    const value = m[2]
    if (key === undefined || value === undefined) return { error: 'frontmatter must be a unique flat scalar mapping' }
    if (fields.has(key) || /^[|>{[]/.test(value)) return { error: 'frontmatter must be a unique flat scalar mapping' }
    if (/^["']/.test(value) && (value.length < 2 || value.at(-1) !== value[0])) return { error: 'unclosed scalar quote' }
    fields.set(key, value.replace(/^(["'])([\s\S]*)\1$/, '$2'))
  }
  return { fields }
}

// 状态行 = 卡头 12 行内首条 `> …状态：…` 引用行（加粗剥壳）；镜像记号 = 状态值取到空白/竖线/
// 括号为止并剥 🔒。生命周期互查（loop_advisor 借鉴，钉版见 docs/reference/external.md）：
// 活跃卡状态行记号必须等于 frontmatter status（frontmatter = 阶段唯一家，状态行 = 镜像 + 历史）；
// issues 另须带结论倾向闭集头。归档卡豁免——历史形态保留，退出值只查 CARD_STATES。
const statusLineOf = (text: string): string | undefined => text.split('\n').slice(0, 12)
  .find(line => /^>\s*.*状态[：:]/.test(line))?.replaceAll('**', '')
const phaseOf = (line: string): string | undefined => /状态[：:]\s*([^\s｜|（(]*)/.exec(line)?.[1]?.replace(/🔒/g, '').trim()
const RESEARCH_STATES = ['调研中', '已定性']
const headOf = (text: string, lines = 40): string => text.split('\n').slice(0, lines).join('\n')
// Section body = content under the first matching `## <heading>` until the next `## `.
// Used for the ready-gate artefacts: a heading with an empty body is not a written contract.
const sectionText = (text: string, heading: string): string | null => {
  const match = new RegExp(`^##\\s*${heading}[^\\n]*$`, 'm').exec(text)
  if (match === null) return null
  const rest = text.slice(match.index + match[0].length)
  const next = rest.search(/^##\s+/m)
  return (next === -1 ? rest : rest.slice(0, next)).trim()
};
const hasFilledSection = (text: string, heading: string): boolean => {
  const body = sectionText(text, heading)
  return body !== null && body !== ''
};
// 复现合同（2026-11-21 G2）：修复就绪 = 修复授权。没有可重放的命令或显式未复现协议时，授权没有
// 证据基础——18 张同模板薄卡曾以「稳定（读码）」+ 空围栏自授权，其中一半在代码变更后已不成立。
// 规则 = 围栏内的同边界命令，或 `复现状态：未复现` + 读法/协议行（方法 §3 的两种合法形态）。
const REPRO_COMMAND_HEAD = /^\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(?:node|pnpm|npx|bash|sh|git|timeout)\b/
function fencedBlocksOf(text: string): string[] {
  const blocks: string[] = []
  let fence: { ch: string, len: number } | null = null
  let current: string[] = []
  for (const line of text.split('\n')) {
    if (fence !== null) {
      if (new RegExp(`^ {0,3}${fence.ch}{${fence.len},}[ \\t]*$`).test(line)) {
        blocks.push(current.join('\n'))
        fence = null
        current = []
      } else {
        current.push(line)
      }
      continue
    }
    const open = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/.exec(line)
    const marker = open?.[1]
    if (marker !== undefined && !(marker[0] === '`' && (open?.[2] ?? '').includes('`'))) {
      const ch = marker[0] ?? '`'
      fence = { ch, len: marker.length }
      current = []
    }
  }
  return blocks
}
function reproProblems(text: string): string[] {
  const body = sectionText(text, '复现')
  if (body === null) return ['修复就绪 requires a ## 复现 section (command or 未复现 protocol)']
  if (/复现状态[：:]\s*未复现/.test(body)) {
    return /(读法|协议|判读)/.test(body) ? [] : ['复现状态：未复现 requires a 读法/协议 line']
  }
  // 命令必须真在围栏里：散文里的命令不是可重放证据（与 fix-evidence 的围栏口径一致）。
  const hasCommand = fencedBlocksOf(body).some(block => block.split('\n').some(line => REPRO_COMMAND_HEAD.test(line)))
  return hasCommand ? [] : ['修复就绪 requires a replayable command inside a fenced block in ## 复现 (or 复现状态：未复现 + 读法协议)']
}
/** 提取去向行的闭集处置值（容忍加粗 `> **去向**：`）。 */
export const dispositionOf = (text: string): string | undefined => {
  const line = /^>\s*\*{0,2}去向\*{0,2}[：:][^\n]*/m.exec(headOf(text))?.[0]
  if (line === undefined) return undefined
  return /^>\s*去向[：:]\s*(none|rejected|proposed|implemented|deferred)\b/.exec(line.replaceAll('**', ''))?.[1]
};

/**
 * 单遍扫描去向行正文，按 CommonMark 反引号等长语义与链接语法抽取全部目标：
 * - 反引号跨度优先消费（含 `[old](...)` 或 `[` 不干扰链接解析），仅收路径形态（含 `/` 且无空白）；
 * - Markdown 链接支持嵌套 `[]`、链接文本内反引号、`<url>` 与 `"title"` / `'title'`，剥离 `[?#].*$`。
 * @param {string} text
 * @returns {Array<{ kind: 'link' | 'code', value: string }>}
 */
export const dispositionTargetsOf = (text: string): Array<{ kind: 'link' | 'code', value: string }> => {
  const rawLine = /^>\s*\*{0,2}去向\*{0,2}[：:][^\n]*/m.exec(headOf(text))?.[0]
  if (rawLine === undefined) return []
  const rest = rawLine.replaceAll('**', '').replace(/^>\s*去向[：:]\s*/, '')
  const out: Array<{ kind: 'link' | 'code', value: string }> = []
  let i = 0
  while (i < rest.length) {
    if (rest[i] === '`') {
      let ticks = 0
      while (i + ticks < rest.length && rest[i + ticks] === '`') ticks += 1
      const openEnd = i + ticks
      let close = -1
      let j = openEnd
      while (j < rest.length) {
        if (rest[j] === '`') {
          let run = 0
          while (j + run < rest.length && rest[j + run] === '`') run += 1
          if (run === ticks) { close = j; break }
          j += run
        } else {
          j += 1
        }
      }
      if (close !== -1) {
        const inner = rest.slice(openEnd, close).trim().replace(/[?#].*$/, '')
        if (inner && inner.includes('/') && !/\s/.test(inner)) {
          out.push({ kind: 'code', value: inner })
        }
        i = close + ticks
      } else {
        i = openEnd
      }
      continue
    }
    if (rest[i] === '[') {
      let depth = 1
      let j = i + 1
      while (j < rest.length && depth > 0) {
        if (rest[j] === '`') {
          let ticks = 0
          while (j + ticks < rest.length && rest[j + ticks] === '`') ticks += 1
          const afterTicks = j + ticks
          let k = afterTicks
          let foundClose = -1
          while (k < rest.length) {
            if (rest[k] === '`') {
              let run = 0
              while (k + run < rest.length && rest[k + run] === '`') run += 1
              if (run === ticks) { foundClose = k + run; break }
              k += run
            } else {
              k += 1
            }
          }
          j = foundClose !== -1 ? foundClose : afterTicks
        } else if (rest[j] === '[') {
          depth += 1
          j += 1
        } else if (rest[j] === ']') {
          depth -= 1
          j += 1
        } else {
          j += 1
        }
      }
      if (depth === 0 && rest[j] === '(') {
        const destMatch = /^\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/.exec(rest.slice(j))
        if (destMatch !== null) {
          const rawUrl = (destMatch[1] ?? destMatch[2] ?? '').trim().replace(/[?#].*$/, '')
          if (rawUrl) out.push({ kind: 'link', value: rawUrl })
          i = j + destMatch[0].length
          continue;
        }
      }
    }
    i += 1
  }
  return out
};
/** 去向行的主目标（兼容既有单目标调用方）。 */
export const dispositionTargetOf = (text: string): { kind: 'link' | 'code', value: string } | null => dispositionTargetsOf(text)[0] ?? null
const conclusionOf = (text: string): string | undefined => /^>\s*结论[：:]\s*(.*)$/m.exec(text)?.[1]?.trim()

/** Check current backlog structure over tracked files; empty active shelves are deliberately legal. */
export function backlogLivenessProblems(backlogRoot: string, trackedFiles: string[]): string[] {
  if (!Array.isArray(trackedFiles)) throw new TypeError('backlog checker requires tracked files')
  const problems: string[] = []
  const tracked = new Set(trackedFiles)
  const repoRoot = resolve(backlogRoot, '..')
  const redirectLedgerPath = join(repoRoot, 'checks', 'test-path-redirects.json')
  let redirectMap: Map<string, string> = new Map()
  if (existsSync(redirectLedgerPath)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(redirectLedgerPath, 'utf8'))
      const indexed = indexRedirects(redirectEntriesOf(parsed))
      redirectMap = indexed.map
    } catch {
      // 损坏账本由 md-links/redirect-ledger 门禁单独判红，此处退回空表（fail-closed）
    }
  }
  const guardExists = (guardPath: string): boolean => {
    if (existsSync(resolve(repoRoot, guardPath))) return true
    const redirected = resolveRedirect(redirectMap, guardPath)
    if (redirected.depth === 0 || redirected.cycle || redirected.tooDeep) return false
    return existsSync(resolve(repoRoot, redirected.final))
  };
  const ledgerState = loadBacklogLedger(repoRoot)
  if (ledgerState.exists) {
    if (!tracked.has(BACKLOG_LEDGER_REL)) problems.push(`${BACKLOG_LEDGER_REL} must be tracked`)
    if (ledgerState.problems.length > 0) {
      problems.push(...ledgerState.problems)
    } else if (ledgerState.ledger !== null) {
      problems.push(...validateBacklogLedger(ledgerState.ledger, {
        repoRoot,
        trackedFiles,
        guardExists,
      }))
    }
  }
  const read = (rel: string): string => readFileSync(join(backlogRoot, rel), 'utf8')
  const usable = (rel: string): boolean => {
    const path = join(backlogRoot, rel)
    if (!existsSync(path)) { problems.push(`_backlog/${rel} missing`); return false }
    if (lstatSync(path).isSymbolicLink() || !lstatSync(path).isFile()) {
      problems.push(`_backlog/${rel} must be a regular file, not a symlink`); return false
    }
    return true
  };
  const files = (shelf: string): string[] => trackedFiles.filter(p => p.startsWith(`_backlog/${shelf}/`)
    && p.endsWith('.md') && !p.endsWith('/README.md'))
    .map(p => p.slice(`_backlog/${shelf}/`.length))
  for (const rel of ['README.md', 'triggers.md', '_archived/README.md', ...SHELVES.map(s => `${s}/README.md`)]) {
    if (!tracked.has(`_backlog/${rel}`)) problems.push(`_backlog/${rel} must be tracked (required layout)`)
    usable(rel)
  }
  for (const name of METHODS) if (!tracked.has(`_backlog/methods/${name}.md`))
    problems.push(`_backlog/methods/${name}.md missing from tracked method set`)

  for (const shelf of SHELVES) {
    const indexPath = `${shelf}/README.md`
    if (!existsSync(join(backlogRoot, indexPath))) continue
    const index = read(indexPath)
    const research = shelf.endsWith('research')
    // ── 研究题（2026-10-30）──
    // 研究按"题名目录 + 题名页 README.md"组织：shelf 根不再收平铺文件；题名页必须被 shelf
    // 索引按目录点名，材料必须被题名页逐份点名（新鲜度从 shelf 索引下移一层）。规则正本 =
    // _backlog/research/README.md 与 _backlog/_archived/research/README.md。
    const threads: Set<string> = new Set()
    if (research) {
      const prefix = `_backlog/${shelf}/`
      const rels = trackedFiles.filter(p => p.startsWith(prefix)).map(p => p.slice(prefix.length))
      for (const rel of rels) {
        const slash = rel.indexOf('/')
        if (slash > 0) threads.add(rel.slice(0, slash))
      }
      for (const thread of threads) {
        const bannerRel = `${shelf}/${thread}/README.md`
        if (!rels.includes(`${thread}/README.md`)) {
          problems.push(`_backlog/${bannerRel} missing——研究题必须有题名页（问题 / 消费者 / 产出的卡 / 材料）`)
          continue;
        }
        const banner = read(bannerRel)
        for (const field of ['问题', '消费者', '产出的卡']) {
          if (!new RegExp(`^>\\s*.*${field}[：:]`, 'm').test(banner))
            problems.push(`_backlog/${bannerRel} 缺「> ${field}：」行——题名页要回答研究什么、服务谁、产出了什么`)
        }
        if (!index.includes(`${thread}/`))
          problems.push(`_backlog/${indexPath} 未登记研究题 ${thread}/——索引按题名一行，不按文件`)
        if (shelf.startsWith('_archived/')) continue // 归档研究题保留旧形态，不追补 status。
        const parsedBanner = metadata(banner)
        if (parsedBanner.error) {
          problems.push(`_backlog/${bannerRel} ${parsedBanner.error}——活跃题名页需要 status/opened`)
          continue;
        }
        const bf = parsedBanner.fields
        if (!bf) continue
        if ([...bf.keys()][0] !== 'status') problems.push(`_backlog/${bannerRel} needs status as first field`)
        if (!RESEARCH_STATES.includes(bf.get('status') ?? '')) problems.push(`_backlog/${bannerRel} invalid status for research topic (${RESEARCH_STATES.join('/')})`)
        if (!DATE.test(bf.get('opened') ?? '')) problems.push(`_backlog/${bannerRel} needs opened: YYYY-MM-DD`)
        const bannerStatusLine = statusLineOf(banner)
        if (!bannerStatusLine) problems.push(`_backlog/${bannerRel} active research topic needs a status line (状态：<调研中|已定性>)`)
        else if (phaseOf(bannerStatusLine) !== bf.get('status'))
          problems.push(`_backlog/${bannerRel} status line must mirror frontmatter status (状态：${bf.get('status')})`)
        if (bf.get('status') === '已定性') {
          const conclusion = conclusionOf(banner)
          if (!conclusion || conclusion === '—' || conclusion === '-')
            problems.push(`_backlog/${bannerRel} 已定性 requires a non-empty > 结论： line`)
        }
      }
      for (const rel of rels) {
        if (rel === 'README.md' || rel.includes('/')) continue
        problems.push(`_backlog/${shelf}/${rel} 平铺在 shelf 根——研究材料必须住进题名目录（_backlog/${shelf}/<slug>/）`)
      }
    }
    for (const name of files(shelf)) {
      const rel = `${shelf}/${name}`
      const loc = `_backlog/${rel}`
      if (!usable(rel)) continue
      if (!research && !index.includes(name)) problems.push(`${loc} missing from ${indexPath} index`)
      const text = read(rel)
      const archived = shelf.startsWith('_archived/')
      if (!research && name.includes('/')) problems.push(`${loc} cards and methods must be flat files`)
      if (research && name.includes('/')) {
        const thread = name.split('/')[0]
        if (thread !== undefined) {
          const bannerRel = `${shelf}/${thread}/README.md`
          if (threads.has(thread) && existsSync(join(backlogRoot, bannerRel))) {
            const material = name.slice(thread.length + 1)
            if (!read(bannerRel).includes(material))
              problems.push(`${loc} 未在题名页 ${thread}/README.md 中被点名——材料清单必须与盘上一致`)
          }
        }
      }
      const parsed = metadata(text)
      if (archived && (research || parsed.error === 'missing frontmatter')) continue // Legacy bodies stay untouched.
      if (parsed.error || !parsed.fields) { problems.push(`${loc} ${parsed.error || 'missing metadata'}`); continue }
      const fields = parsed.fields
      if (research) {
        if ([...fields.keys()][0] !== 'topic' || !fields.get('topic')?.trim()) problems.push(`${loc} needs topic as first field`)
        if (!fields.get('intent')?.trim() || (fields.get('intent') ?? '').includes('\\n')) problems.push(`${loc} needs one-line intent`)
        if (fields.has('status')) problems.push(`${loc} research metadata must not contain status`)
      } else if (shelf === 'methods') {
        if (fields.get('name') !== name.replace(/\.md$/, '')) problems.push(`${loc} name must match filename`)
        for (const key of ['description', 'whenToUse']) if (!fields.get(key)?.trim()) problems.push(`${loc} needs ${key}`)
      } else {
        const cardStatus = fields.get('status') ?? ''
        const allowedStates: readonly string[] = isCardShelf(shelf) ? CARD_STATES[shelf] : []
        if ([...fields.keys()][0] !== 'status') problems.push(`${loc} needs status as first field`)
        if (!allowedStates.includes(cardStatus)) problems.push(`${loc} invalid status for shelf`)
        if (!DATE.test(fields.get('opened') ?? '')) problems.push(`${loc} needs opened: YYYY-MM-DD`)
        if (shelf.endsWith('bugs') && !['P0', 'P1', 'P2'].includes(fields.get('severity') ?? '')) problems.push(`${loc} needs severity: P0/P1/P2`)
        if (shelf.endsWith('bugs') && ['修复就绪', '修复落地'].includes(cardStatus) && !hasFilledSection(text, '修复判据'))
          problems.push(`${loc} ${cardStatus} requires a non-empty ## 修复判据`)
        if (shelf === 'bugs' && cardStatus === '修复就绪') {
          for (const problem of reproProblems(text)) problems.push(`${loc} ${problem}`)
        }
        if (shelf === 'bugs' && cardStatus === '修复落地') {
          for (const problem of fixEvidenceProblems(text)) problems.push(`${loc} ${problem}`)
          const guard = fixGuardOf(text)
          if (guard !== null && typeof guard.path === 'string' && !existsSync(resolve(backlogRoot, '..', guard.path))) {
            problems.push(`${loc} guard.path 不存在（${guard.path}）——永久守卫文件不可缺失`)
          }
        }
        if (shelf === '_archived/fixed_bugs') {
          for (const problem of fixEvidenceProblems(text, { allowLegacyProse: true })) problems.push(`${loc} ${problem}`)
          const guard = fixGuardOf(text)
          if (guard !== null && typeof guard.path === 'string' && !guardExists(guard.path)) {
            problems.push(`${loc} 已归档修复卡的 guard.path 已被删或移位（${guard.path}）——永久守卫必须在盘存活`)
          }
        }
        const statusLine = statusLineOf(text)
        // 归档卡的退出值：已结/已修 = 已离开活跃区，状态行（含历史头）不得再写可关闭：否。
        // 只看卡头 25 行——正文里的历史讨论可以引用旧值，卡头是当前记账面。
        if (archived && ['已结', '已修'].includes(cardStatus)) {
          const head = text.split('\n').slice(0, 25).join('\n')
          if (/可关闭\s*[：:=＝]\s*否/.test(head))
            problems.push(`${loc} 已归档（${cardStatus}）仍写可关闭：否——退出值必须与归档同次翻转为是`)
        }
        if (shelf === 'issues') {
          if (!DATE_SLUG.test(name)) problems.push(`${loc} filename must be YYYY-MM-DD-<slug>.md`)
          if (!statusLine || !/可关闭\s*[：:=＝]\s*否(?=[｜|\n（(]|$)/.test(statusLine))
            problems.push(`${loc} active status line must declare 可关闭：否`)
          if (statusLine && /可关闭\s*[：:=＝]\s*是(?=[｜|\n（(]|$)/.test(statusLine))
            problems.push(`${loc} is closeable but still active; archive in the same change`)
          if (cardStatus === '待落地') {
            if (!statusLine || !/结论倾向[：:]\s*现在做/.test(statusLine))
              problems.push(`${loc} 待落地 requires 结论倾向：现在做`)
            if (!hasFilledSection(text, '验收标准'))
              problems.push(`${loc} 待落地 requires a non-empty ## 验收标准`)
            const disposition = dispositionOf(text)
            if (disposition !== 'proposed' && disposition !== 'implemented')
              problems.push(`${loc} 待落地 requires 去向：proposed|implemented`)
            // Note 与卡关闭同变更（D52）：待落地 阶段目标 Note 已存在 = 提前写了 Note，红。
            if (disposition === 'implemented') {
              const seen = new Set()
              for (const target of dispositionTargetsOf(text)) {
                if (target.value.startsWith('http')) continue
                const relTarget = target.kind === 'link' || target.value.startsWith('../')
                  ? posix.normalize(posix.join(posix.dirname(`_backlog/${rel}`), target.value))
                  : posix.normalize(target.value)
                if (!/^notes\/implemented\/.+\.md$/.test(relTarget) || /\/(?:AGENTS|README)\.md$/.test(relTarget) || seen.has(relTarget)) continue
                seen.add(relTarget)
                if (existsSync(resolve(backlogRoot, '..', relTarget)))
                  problems.push(`${loc} 待落地 但 去向：implemented 的目标已存在（${relTarget}）——Note 与卡关闭同变更：先交付，或把卡翻到已结`)
              }
            }
          }
        }
        if (shelf === 'bugs' && !/^BUG-\d{3}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(name)) problems.push(`${loc} filename must preserve BUG-<NNN>-<slug>.md`)
        if (!archived) {
          if (statusLine) {
            const phase = phaseOf(statusLine)
            if (phase !== cardStatus)
              problems.push(`${loc} status line must mirror frontmatter status (状态：${cardStatus}；记号 = ${phase ?? '（无）'})`)
          } else if (shelf === 'bugs') {
            problems.push(`${loc} active bug needs a status line mirroring frontmatter status (状态：${cardStatus})`)
          }
          if (shelf === 'issues' && statusLine
            && !new RegExp(`结论倾向[：:]\\s*(?:${GRADUATION.join('|')})`).test(statusLine))
            problems.push(`${loc} active status line needs 结论倾向 head: <${GRADUATION.join('|')}> + 自由说明`)
        }
      }
    }
  }
  // 活跃索引 = 在办清单，不是归档导航：`## 活跃清单/列表` 节里的链接不得指向 _archived/。
  // 2026-10-20 审计 P0-3：bugs/issues 两页都把已归档卡列在"活跃"表里，fresh agent 会接手已结工作。
  for (const shelf of ['issues', 'bugs']) {
    const indexPath = `${shelf}/README.md`
    if (!existsSync(join(backlogRoot, indexPath))) continue
    const index = read(indexPath)
    const heading = /^##\s*活跃(?:清单|列表)[^\n]*$/m.exec(index)
    if (heading === null) continue
    const start = heading.index + heading[0].length
    const next = index.indexOf('\n## ', start)
    const section = index.slice(start, next === -1 ? undefined : next)
    for (const match of section.matchAll(/\]\(([^)]+)\)/g)) {
      // 池索引（.../README.md）是导航，不是"在办卡"；只抓具名卡链接。
      const linked = match[1]
      if (linked === undefined) continue
      if (linked.includes('_archived/') && !linked.endsWith('/README.md'))
        problems.push(`_backlog/${indexPath} 活跃清单指向已归档卡：${linked}——活跃区只列在办卡`)
    }
  }
  return problems
}
