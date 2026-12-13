// backlog-gc-core.ts — `_backlog/_archived/` 按池分治垃圾回收、严格参数解析与冷溯源降级纯核。
//
// 为什么存在：AI 高频开发下 83.4% 的已修 BUG 卡产自近 30 天，按年龄清理失效。本纯核实现：
//   ① 三池分治（fixed_bugs 按最新 N 张 / settled_issues 按最新 N 张 / research 需显式 --include-research 且按天）；
//   ② suspended_bugs / suspended_issues 常驻 L0 永不自动出树；
//   ③ Fail-Closed 入链守卫（活文档/代码/测试/技能/归档总宪章硬保护；notes/implemented|rejected & triggers 仅在 --demote-provenance 下安全降级）；
//   ④ 抽取永久回归守卫（经 redirectMap 归一至盘面真路径）进瘦身 `ledger.permanentGuards`、同步收敛指针账本与各池索引。
// 零子进程：全部文件读盘、日期与 parentSha 由调用方注入，100% keyless 可单测。
import { posix } from 'node:path'
import { scanMarkdownFences } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import {
  type BacklogArchiveEpoch,
  type BacklogArchiveLedger,
  HOT_WINDOW_DEFAULTS,
  bugFilenameHash,
  expandBugRangesToSet,
  extractBugNumber,
  isPrunedArchivePath,
  mergeBugRanges,
  prunedFixedBugsOf,
  scanInlineCodeSpanAt,
} from './backlog-archive-ledger.ts'
import { fixGuardOf } from './fix-evidence.ts'
import { resolveRedirect } from './redirect-ledger.ts'

export type GcPool = 'fixed_bugs' | 'settled_issues' | 'research' | 'all'

/** 内存级已出树研究题摘要行（仅用于生成 `research/README.md` 与 CLI 展示，不冗余写入 `ledger.json`）。 */
export interface PrunedResearchDisplay {
  slug: string
  summary: string
  archivedDate: string
  files: number
}

/** `pnpm backlog:gc` CLI 严格解析结果。 */
export type ParsedGcArgs =
  | { help: true }
  | {
    help: false
    nextBugId: boolean
    apply: boolean
    pool: GcPool
    keepBugs: number
    keepIssues: number
    keepResearchDays: number
    includeResearch: boolean
    demoteProvenance: boolean
    json: boolean
  }

/** GC 编排参数（全部可注入；`today` 与 `parentSha` 由 CLI 或测试显式传入）。 */
export interface BacklogGcOptions {
  pool: GcPool
  keepBugs?: number | undefined
  keepIssues?: number | undefined
  keepResearchDays?: number | undefined
  includeResearch?: boolean | undefined
  demoteProvenance?: boolean | undefined
  today: string
  parentSha: string
}

/** `checks/archived-note-pointers.json` 单条指针。 */
export interface ArchivedPointerEntry {
  source: string
  target: string
  reason?: string | undefined
}

/** `checks/archived-note-pointers.json` 文档模型。 */
export interface ArchivedPointersDoc {
  comment?: string | undefined
  pointers: ArchivedPointerEntry[]
}

/** GC 纯核输入。 */
export interface BacklogGcInput {
  trackedFiles: readonly string[]
  readFile: (rel: string) => string | null
  ledger: BacklogArchiveLedger
  archivedPointersDoc: ArchivedPointersDoc
  redirectMap?: ReadonlyMap<string, string> | undefined
  options: BacklogGcOptions
}

/** 因活面入链而被 Fail-Closed 跳过的归档项记录。 */
export interface SkippedArchiveItem {
  id: string
  pool: 'fixed_bugs' | 'settled_issues' | 'research'
  reason: 'hard-linked' | 'provenance-linked'
  sources: string[]
}

/** GC 纯核计算产出的完整确定性计划（不触盘；CLI 依此执行写入与 `git rm`）。 */
export interface BacklogGcPlan {
  prunedFiles: string[]
  prunedFixedBugs: number[]
  prunedSettledIssues: string[]
  prunedResearch: PrunedResearchDisplay[]
  keptCounts: {
    fixed_bugs: number
    settled_issues: number
    research_topics: number
    research_files: number
    suspended_bugs: number
    suspended_issues: number
  }
  skipped: SkippedArchiveItem[]
  researchSkippedWithoutFlag: boolean
  nextLedger: BacklogArchiveLedger
  nextArchivedPointersDoc: ArchivedPointersDoc
  removedPointerCount: number
  rewrittenFiles: Array<{ rel: string; content: string }>
  demotedFileCount: number
  demotedLinkCount: number
  epochAdded: boolean
}

const ARCHIVE_ROOT = '_backlog/_archived/'
const RESEARCH_POOL_PREFIX = '_backlog/_archived/research/'
const FIXED_BUGS_README = '_backlog/_archived/fixed_bugs/README.md'
const SETTLED_ISSUES_README = '_backlog/_archived/settled_issues/README.md'
const RESEARCH_README = '_backlog/_archived/research/README.md'
const ARCHIVE_CHARTER_FILES = new Set(['_backlog/_archived/AGENTS.md', '_backlog/_archived/README.md'])

interface ParsedLinkSpan {
  start: number
  end: number
  label: string
  destPath: string
  frag: string
  resolvedRepoPath: string
  canonicalKey: string | null
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1
  return a > b ? 1 : 0
}

function isProvenanceSource(rel: string): boolean {
  return rel.startsWith('notes/implemented/') || rel.startsWith('notes/rejected/') || rel === '_backlog/triggers.md'
}

/** 严格解析 `pnpm backlog:gc` CLI 参数（拒绝 `--keep-bugs=` 空值、`--apply=false` 误删、互斥开关及未知参数）。 */
export function parseBacklogGcArgs(argv: readonly string[]): { ok: true; value: ParsedGcArgs } | { ok: false; error: string } {
  let dryRun = false
  let apply = false
  let includeResearch = false
  let demoteProvenance = false
  let nextBugId = false
  let json = false
  let help = false
  let pool: GcPool = 'all'
  let keepBugs: number = HOT_WINDOW_DEFAULTS.fixedBugs
  let keepIssues: number = HOT_WINDOW_DEFAULTS.settledIssues
  let keepResearchDays: number = HOT_WINDOW_DEFAULTS.researchDays

  const boolFlags = new Set([
    '--dry-run', '--apply', '--include-research', '--demote-provenance', '--next-bug-id', '--json', '--help', '-h',
  ])

  const readOptValue = (
    idx: number,
    flag: string,
    eqVal: string | undefined,
  ): { ok: true; val: string; nextIdx: number } | { ok: false; error: string } => {
    const raw = eqVal !== undefined ? eqVal : argv[idx + 1]
    if (raw === undefined || raw.trim() === '' || (eqVal === undefined && raw.startsWith('-'))) {
      return { ok: false, error: `backlog-gc: ${flag} 必须提供非空参数值` }
    }
    return { ok: true, val: raw.trim(), nextIdx: eqVal !== undefined ? idx : idx + 1 }
  }

  const parseNonNegInt = (flag: string, raw: string): { ok: true; n: number } | { ok: false; error: string } => {
    if (!/^\d+$/.test(raw)) {
      return { ok: false, error: `backlog-gc: ${flag} 必须是非负整数（收到 ${JSON.stringify(raw)}）` }
    }
    const n = Number(raw)
    if (!Number.isSafeInteger(n) || n < 0) {
      return { ok: false, error: `backlog-gc: ${flag} 必须是非负安全整数（收到 ${JSON.stringify(raw)}）` }
    }
    return { ok: true, n }
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === undefined) continue
    if (arg === '--') continue
    if (boolFlags.has(arg)) {
      if (arg === '--help' || arg === '-h') help = true
      else if (arg === '--dry-run') dryRun = true
      else if (arg === '--apply') apply = true
      else if (arg === '--include-research') includeResearch = true
      else if (arg === '--demote-provenance') demoteProvenance = true
      else if (arg === '--next-bug-id') nextBugId = true
      else if (arg === '--json') json = true
      continue
    }
    const eqPrefix = arg.includes('=') ? arg.slice(0, arg.indexOf('=')) : null
    if (eqPrefix !== null && boolFlags.has(eqPrefix)) {
      return { ok: false, error: `backlog-gc: 布尔开关 ${eqPrefix} 不接受 '=' 赋值（防止误传 =false 触发写入）` }
    }
    if (arg === '--pool' || arg.startsWith('--pool=')) {
      const parsed = readOptValue(i, '--pool', arg.startsWith('--pool=') ? arg.slice('--pool='.length) : undefined)
      if (!parsed.ok) return parsed
      if (parsed.val !== 'fixed_bugs' && parsed.val !== 'settled_issues' && parsed.val !== 'research' && parsed.val !== 'all') {
        return {
          ok: false,
          error: `backlog-gc: --pool 必须是 fixed_bugs | settled_issues | research | all（收到 ${JSON.stringify(parsed.val)}）`,
        }
      }
      pool = parsed.val
      i = parsed.nextIdx
      continue
    }
    if (arg === '--keep-bugs' || arg.startsWith('--keep-bugs=')) {
      const parsed = readOptValue(i, '--keep-bugs', arg.startsWith('--keep-bugs=') ? arg.slice('--keep-bugs='.length) : undefined)
      if (!parsed.ok) return parsed
      const num = parseNonNegInt('--keep-bugs', parsed.val)
      if (!num.ok) return num
      keepBugs = num.n
      i = parsed.nextIdx
      continue
    }
    if (arg === '--keep-issues' || arg.startsWith('--keep-issues=')) {
      const parsed = readOptValue(
        i,
        '--keep-issues',
        arg.startsWith('--keep-issues=') ? arg.slice('--keep-issues='.length) : undefined,
      )
      if (!parsed.ok) return parsed
      const num = parseNonNegInt('--keep-issues', parsed.val)
      if (!num.ok) return num
      keepIssues = num.n
      i = parsed.nextIdx
      continue
    }
    if (arg === '--keep-research-days' || arg.startsWith('--keep-research-days=')) {
      const parsed = readOptValue(
        i,
        '--keep-research-days',
        arg.startsWith('--keep-research-days=') ? arg.slice('--keep-research-days='.length) : undefined,
      )
      if (!parsed.ok) return parsed
      const num = parseNonNegInt('--keep-research-days', parsed.val)
      if (!num.ok) return num
      keepResearchDays = num.n
      i = parsed.nextIdx
      continue
    }
    if (arg.startsWith('-')) {
      return { ok: false, error: `backlog-gc: 未知参数 ${arg}（运行 --help 查看可用选项）` }
    }
    return { ok: false, error: `backlog-gc: 不接受位置参数 ${arg}` }
  }

  if (help) return { ok: true, value: { help: true } }
  if (dryRun && apply) {
    return { ok: false, error: 'backlog-gc: --dry-run 与 --apply 互斥，不能同时指定' }
  }
  if (!nextBugId && pool === 'research' && !includeResearch) {
    return {
      ok: false,
      error: 'backlog-gc: 清理 _backlog/_archived/research/ 须显式传 --include-research 以确认已完成向 docs/notes 的常青沉淀核对',
    }
  }
  return {
    ok: true,
    value: {
      help: false,
      nextBugId,
      apply,
      pool,
      keepBugs,
      keepIssues,
      keepResearchDays,
      includeResearch,
      demoteProvenance,
      json,
    },
  }
}

/** 将归档内相对仓根路径归一为入链归属键（研究题按目录聚合，其余按卡文件聚合）。 */
export function canonicalArchiveKeyOf(repoRel: string): string | null {
  const clean = repoRel.split('\\').join('/').replace(/^\.\//, '')
  if (clean.startsWith('_backlog/_archived/fixed_bugs/')) {
    const rest = clean.slice('_backlog/_archived/fixed_bugs/'.length)
    return rest && rest !== 'README.md' && !rest.includes('/') ? clean : null
  }
  if (clean.startsWith('_backlog/_archived/settled_issues/')) {
    const rest = clean.slice('_backlog/_archived/settled_issues/'.length)
    return rest && rest !== 'README.md' && !rest.includes('/') ? clean : null
  }
  if (clean.startsWith(RESEARCH_POOL_PREFIX)) {
    const rest = clean.slice(RESEARCH_POOL_PREFIX.length).replace(/\/+$/, '')
    if (!rest || rest === 'README.md') return null
    const slug = rest.split('/')[0] ?? ''
    return slug ? `${RESEARCH_POOL_PREFIX}${slug}` : null
  }
  return null
}

function parseLinkSpansOnLine(line: string, fileRel: string): ParsedLinkSpan[] {
  const out: ParsedLinkSpan[] = []
  const fromDir = posix.dirname(fileRel)
  let i = 0
  while (i < line.length) {
    if (line[i] === '`') {
      i = scanInlineCodeSpanAt(line, i).closeEnd
      continue
    }
    if (line[i] === '[' && !(i > 0 && line[i - 1] === '!')) {
      let depth = 1
      let j = i + 1
      while (j < line.length && depth > 0) {
        if (line[j] === '`') {
          j = scanInlineCodeSpanAt(line, j).closeEnd
        } else if (line[j] === '[') {
          depth += 1
          j += 1
        } else if (line[j] === ']') {
          depth -= 1
          j += 1
        } else {
          j += 1
        }
      }
      if (depth === 0 && line[j] === '(') {
        const destMatch = /^\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/.exec(line.slice(j))
        if (destMatch !== null) {
          const rawDest = (destMatch[1] ?? destMatch[2] ?? '').trim()
          const end = j + destMatch[0].length
          if (rawDest && !/^[a-z]+:\/\//i.test(rawDest) && !rawDest.startsWith('mailto:')) {
            const hashIdx = rawDest.indexOf('#')
            const destPath = hashIdx === -1 ? rawDest : rawDest.slice(0, hashIdx)
            const frag = hashIdx === -1 ? '' : rawDest.slice(hashIdx + 1)
            if (destPath !== '') {
              const joined = fromDir === '.' ? destPath : posix.join(fromDir, destPath)
              const resolvedRepoPath = posix.normalize(joined)
              const canonicalKey = canonicalArchiveKeyOf(resolvedRepoPath)
              out.push({
                start: i,
                end,
                label: line.slice(i + 1, j - 1),
                destPath,
                frag,
                resolvedRepoPath,
                canonicalKey,
              })
            }
          }
          i = end
          continue
        }
      }
    }
    i += 1
  }
  return out
}

function daysBetween(olderIso: string, newerIso: string): number {
  const t1 = Date.parse(`${olderIso}T00:00:00Z`)
  const t2 = Date.parse(`${newerIso}T00:00:00Z`)
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0
  return Math.floor((t2 - t1) / 86_400_000)
}

/** 从归档研究题页或材料文件名提取归档日期（支持行内/加粗/竖线归档行与 frontmatter `opened:`）。 */
export function parseResearchArchiveDate(
  slugFiles: readonly string[],
  readFile: (rel: string) => string | null,
  slug: string,
): string | null {
  const readmeText = readFile(`${RESEARCH_POOL_PREFIX}${slug}/README.md`)
  if (readmeText !== null) {
    const archivedMatch = /^>[^\n]*(?:\*\*)?归档(?:\*\*)?[：:]\s*(\d{4}-\d{2}-\d{2})/m.exec(readmeText)
    if (archivedMatch?.[1] !== undefined) return archivedMatch[1]
    const openedMatch = /^opened:\s*(\d{4}-\d{2}-\d{2})/m.exec(readmeText)
    if (openedMatch?.[1] !== undefined) return openedMatch[1]
  }
  let latest = ''
  for (const rel of slugFiles) {
    const m = /(\d{4}-\d{2}-\d{2})/.exec(posix.basename(rel))
    if (m?.[1] !== undefined && m[1] > latest) latest = m[1]
  }
  return latest || null
}

/** 生成纯文本表格安全的归档研究题结论摘要（先剥离 `**`/`__`/`\`` 与链接，再截断防破表）。 */
export function summarizeResearchTopic(readFile: (rel: string) => string | null, slug: string): string {
  const text = readFile(`${RESEARCH_POOL_PREFIX}${slug}/README.md`)
  if (text === null) return slug
  const cleanCell = (raw: string): string => {
    const cleaned = raw
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`]+/g, '')
      .replace(/\|/g, '/')
      .replace(/\s+/g, ' ')
      .trim()
    if (cleaned.length <= 110) return cleaned
    return `${cleaned.slice(0, 109)}…`
  }
  const conclusion = /^>[^\n]*(?:\*\*)?结论(?:\*\*)?[：:]\s*(.+)$/m.exec(text)?.[1]?.trim()
  if (conclusion && conclusion !== '—' && conclusion !== '-') {
    return cleanCell(conclusion)
  }
  const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim()
  if (heading) return cleanCell(heading)
  return slug
}

function isPlainCodeMatch(label: string, targetPath: string): boolean {
  const stripped = label.replace(/^`+|`+$/g, '').trim().replace(/\/+$/, '')
  const normalizedTarget = targetPath.replace(/\/+$/, '')
  if (stripped === normalizedTarget) return true
  const base = posix.basename(normalizedTarget)
  const stem = base.replace(/\.md$/, '')
  return stripped === base || stripped === stem
}

function formatDemotedLink(label: string, resolvedRepoPath: string, frag: string): string {
  const suffix = frag ? `#${frag}` : ''
  const pathText = `${resolvedRepoPath}${suffix}`
  if (isPlainCodeMatch(label, resolvedRepoPath)) {
    return `\`${pathText}\``
  }
  return `${label}（\`${pathText}\`）`
}

/** 将文本中指向已出树目标的 Markdown 相对链接精准降级为反引号冷指针（跳过代码块与反引号内联跨度）。 */
export function demoteLinksInMarkdown(
  fileRel: string,
  text: string,
  isTargetPruned: (resolvedRepoPath: string, canonicalKey: string | null) => boolean,
): { nextText: string; demotedCount: number } {
  const normalized = text.replace(/\r\n?/g, '\n')
  const fences = scanMarkdownFences(normalized)
  const lines = normalized.split('\n')
  let demotedCount = 0
  const outLines = lines.map((line, idx) => {
    if (fences[idx]?.inFence || fences[idx]?.isFenceBoundary) return line
    const spans = parseLinkSpansOnLine(line, fileRel)
    if (spans.length === 0) return line
    let cursor = 0
    let rebuilt = ''
    let changed = false
    for (const span of spans) {
      if (!isTargetPruned(span.resolvedRepoPath, span.canonicalKey)) continue
      rebuilt += line.slice(cursor, span.start)
      rebuilt += formatDemotedLink(span.label, span.resolvedRepoPath, span.frag)
      cursor = span.end
      demotedCount += 1
      changed = true
    }
    if (!changed) return line
    return rebuilt + line.slice(cursor)
  })
  return { nextText: outLines.join('\n'), demotedCount }
}

/** 根据盘上现存卡片与冷账本水位线计算下一个单调递增的 BUG 编号。 */
export function computeNextBugId(trackedFiles: readonly string[], ledger: BacklogArchiveLedger | null): number {
  let maxId = ledger?.watermark.nextBugIdFloor ?? 0
  for (const rel of trackedFiles) {
    if (!rel.startsWith('_backlog/bugs/') && !rel.startsWith('_backlog/_archived/fixed_bugs/') && !rel.startsWith('_backlog/_archived/suspended_bugs/')) {
      continue
    }
    const num = extractBugNumber(rel)
    if (num !== null && num > maxId) maxId = num
  }
  return maxId + 1
}

function collectInboundMaps(
  trackedFiles: readonly string[],
  readFile: (rel: string) => string | null,
): {
  hardSources: Map<string, Set<string>>
  provenanceSources: Map<string, Set<string>>
} {
  const hardSources = new Map<string, Set<string>>()
  const provenanceSources = new Map<string, Set<string>>()
  const addSource = (map: Map<string, Set<string>>, key: string, src: string): void => {
    let set = map.get(key)
    if (set === undefined) {
      set = new Set<string>()
      map.set(key, set)
    }
    set.add(src)
  }

  for (const rel of trackedFiles) {
    if (!rel.endsWith('.md')) continue
    if (rel.startsWith('notes/archived/')) continue
    if (rel.startsWith(ARCHIVE_ROOT) && !ARCHIVE_CHARTER_FILES.has(rel)) continue
    const raw = readFile(rel)
    if (raw === null) continue
    const normalized = raw.replace(/\r\n?/g, '\n')
    const fences = scanMarkdownFences(normalized)
    const lines = normalized.split('\n')
    const targetMap = isProvenanceSource(rel) ? provenanceSources : hardSources
    for (const [idx, line] of lines.entries()) {
      if (fences[idx]?.inFence || fences[idx]?.isFenceBoundary) continue
      for (const span of parseLinkSpansOnLine(line, rel)) {
        if (span.canonicalKey !== null) addSource(targetMap, span.canonicalKey, rel)
      }
    }
  }
  return { hardSources, provenanceSources }
}

function updateCardPoolReadme(
  rel: string,
  text: string,
  prunedBasenames: ReadonlySet<string>,
  noticeLine: string,
  isTargetPruned: (resolvedRepoPath: string, canonicalKey: string | null) => boolean,
): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const filtered: string[] = []
  for (const line of lines) {
    const rowMatch = /^\|\s*(?:\*\*|`)*\[[^\]]*\]\(([^)\s]+)\)/.exec(line)
    if (rowMatch?.[1] !== undefined && prunedBasenames.has(posix.basename(rowMatch[1].split('#')[0] ?? ''))) {
      continue
    }
    filtered.push(line)
  }
  let joined = filtered.join('\n')
  if (!joined.includes('../ledger.json') && !joined.includes('(ledger.json)')) {
    const firstNonHeading = filtered.findIndex((line, i) => i > 0 && line.trim() !== '')
    const at = firstNonHeading === -1 ? filtered.length : firstNonHeading
    const prev = filtered[at - 1] ?? ''
    if (prev.trim() !== '') {
      filtered.splice(at, 0, '', noticeLine, '')
    } else {
      filtered.splice(at, 0, noticeLine, '')
    }
    joined = filtered.join('\n')
  }
  return demoteLinksInMarkdown(rel, joined, isTargetPruned).nextText
}

function updateResearchPoolReadme(
  text: string,
  prunedResearch: readonly PrunedResearchDisplay[],
  parentSha: string,
  isTargetPruned: (resolvedRepoPath: string, canonicalKey: string | null) => boolean,
): string {
  const prunedSlugs = new Set(prunedResearch.map(r => r.slug))
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const keptLines: string[] = []
  for (const line of lines) {
    const rowMatch = /^\|\s*(?:\*\*|`)*\[[^\]]*\]\(([^)\s]+)\)/.exec(line)
    if (rowMatch?.[1] !== undefined) {
      const target = (rowMatch[1].split('#')[0] ?? '').replace(/^\.\//, '')
      const slug = target.split('/')[0] ?? ''
      if (slug && prunedSlugs.has(slug)) continue
    }
    keptLines.push(line)
  }
  const demoted = demoteLinksInMarkdown(RESEARCH_README, keptLines.join('\n'), isTargetPruned).nextText
  if (prunedResearch.length === 0) return demoted

  const coldHeading = '## 冷史摘要（L1/L2）'
  const outLines = demoted.split('\n')
  const shortSha = parentSha.slice(0, 8)
  const newRows = prunedResearch
    .filter(item => !demoted.includes(`\`${item.slug}/\``))
    .map(item => `| \`${item.slug}/\` | ${item.summary} | ${item.files} | ${item.archivedDate} | \`${shortSha}\` |`)

  if (newRows.length === 0) return demoted

  const existingIdx = outLines.findIndex(l => l.trim() === coldHeading)
  if (existingIdx !== -1) {
    let insertAt = existingIdx + 1
    while (insertAt < outLines.length && !(outLines[insertAt] ?? '').startsWith('## ')) {
      insertAt += 1
    }
    while (insertAt > existingIdx + 1 && (outLines[insertAt - 1] ?? '').trim() === '') {
      insertAt -= 1
    }
    outLines.splice(insertAt, 0, ...newRows)
    return outLines.join('\n')
  }

  const rulesIdx = outLines.findIndex(l => l.trim() === '## 归档规则')
  const block = [
    coldHeading,
    '',
    '> 已按时间窗出树至 Git 历史，完整条目见 [冷归档账本](../ledger.json)；按需还原：`pnpm backlog:history <slug>`。',
    '',
    '| 研究题 | 结论摘要 | 文件数 | 归档 | 父提交 |',
    '|---|---|---|---|---|',
    ...newRows,
    '',
  ]
  const at = rulesIdx === -1 ? outLines.length : rulesIdx
  outLines.splice(at, 0, ...block)
  return outLines.join('\n')
}

function collectSurvivingNotesArchivedLinks(rel: string, text: string): Set<string> {
  const found = new Set<string>()
  const normalized = text.replace(/\r\n?/g, '\n')
  const fences = scanMarkdownFences(normalized)
  const fromDir = posix.dirname(rel)
  for (const [idx, line] of normalized.split('\n').entries()) {
    if (fences[idx]?.inFence || fences[idx]?.isFenceBoundary) continue
    for (const m of line.matchAll(/\[[^\]]*\]\(<?([^)\s]+?)>?(?:\s+"[^"]*")?\)/g)) {
      let t = m[1] ?? ''
      if (/^[a-z]+:/i.test(t)) continue
      t = t.split('#')[0] ?? ''
      if (!t) continue
      const resolved = posix.normalize(fromDir === '.' ? t : posix.join(fromDir, t))
      if (resolved.startsWith('notes/archived/') && resolved.endsWith('.md') && !/\/(?:README|AGENTS)\.md$/.test(resolved)) {
        found.add(resolved)
      }
    }
  }
  return found
}

function canonicalizeGuardPath(rawPath: string, redirectMap: ReadonlyMap<string, string> | undefined): string | null {
  let candidate = rawPath.split('\\').join('/').replace(/^\.\//, '').trim()
  if (redirectMap !== undefined) {
    const resolved = resolveRedirect(redirectMap, candidate)
    if (!resolved.cycle && !resolved.tooDeep) candidate = resolved.final
  }
  const norm = posix.normalize(candidate)
  if (!norm || norm.startsWith('/') || norm === '.' || norm === '..' || norm.startsWith('../')) return null
  return norm
}

/** 计算确定性 Backlog 归档代谢计划（默认保守、硬保护不可绕过、二次运行幂等）。 */
export function planBacklogGc(input: BacklogGcInput): BacklogGcPlan {
  const { trackedFiles, readFile, ledger, archivedPointersDoc, redirectMap, options } = input
  const keepBugs = options.keepBugs ?? HOT_WINDOW_DEFAULTS.fixedBugs
  const keepIssues = options.keepIssues ?? HOT_WINDOW_DEFAULTS.settledIssues
  const keepResearchDays = options.keepResearchDays ?? HOT_WINDOW_DEFAULTS.researchDays
  const includeResearch = options.includeResearch ?? false
  const demoteProvenance = options.demoteProvenance ?? false

  const { hardSources, provenanceSources } = collectInboundMaps(trackedFiles, readFile)
  const skipped: SkippedArchiveItem[] = []
  const prunedKeys = new Set<string>()
  const prunedFiles: string[] = []
  const prunedFixedBugs: number[] = []
  const prunedBugBasenames = new Set<string>()
  const prunedBugHashByNum = new Map<number, string>()
  const prunedSettledIssues: string[] = []
  const prunedIssueBasenames = new Set<string>()
  const prunedResearch: PrunedResearchDisplay[] = []

  const checkSkip = (
    key: string,
    id: string,
    pool: 'fixed_bugs' | 'settled_issues' | 'research',
  ): boolean => {
    const hard = hardSources.get(key)
    if (hard !== undefined && hard.size > 0) {
      skipped.push({ id, pool, reason: 'hard-linked', sources: [...hard].sort(compareCodeUnits) })
      return true
    }
    const prov = provenanceSources.get(key)
    if (prov !== undefined && prov.size > 0 && !demoteProvenance) {
      skipped.push({ id, pool, reason: 'provenance-linked', sources: [...prov].sort(compareCodeUnits) })
      return true
    }
    return false
  }

  // 1. fixed_bugs（按 BUG 号倒序留热窗）
  const fixedBugCards = trackedFiles
    .filter(f => f.startsWith('_backlog/_archived/fixed_bugs/') && f.endsWith('.md') && !f.endsWith('/README.md'))
    .map(rel => ({ rel, num: extractBugNumber(rel) ?? 0 }))
    .filter(item => item.num > 0)
    .sort((a, b) => b.num - a.num)

  if (options.pool === 'all' || options.pool === 'fixed_bugs') {
    for (const item of fixedBugCards.slice(keepBugs)) {
      const bugId = `BUG-${String(item.num).padStart(3, '0')}`
      if (checkSkip(item.rel, bugId, 'fixed_bugs')) continue
      prunedKeys.add(item.rel)
      prunedFiles.push(item.rel)
      prunedFixedBugs.push(item.num)
      const base = posix.basename(item.rel)
      prunedBugBasenames.add(base)
      prunedBugHashByNum.set(item.num, bugFilenameHash(base))
    }
  }

  // 2. settled_issues（按文件名降序留热窗；使用与 parseSortedUniqueStems 同源的 code-unit 排序）
  const settledIssueCards = trackedFiles
    .filter(f => f.startsWith('_backlog/_archived/settled_issues/') && f.endsWith('.md') && !f.endsWith('/README.md'))
    .sort((a, b) => compareCodeUnits(posix.basename(b), posix.basename(a)))

  if (options.pool === 'all' || options.pool === 'settled_issues') {
    for (const rel of settledIssueCards.slice(keepIssues)) {
      const base = posix.basename(rel)
      const stem = base.slice(0, -3)
      if (checkSkip(rel, stem, 'settled_issues')) continue
      prunedKeys.add(rel)
      prunedFiles.push(rel)
      prunedSettledIssues.push(stem)
      prunedIssueBasenames.add(base)
    }
  }

  // 3. research（须显式 --include-research 且归档超过 keepResearchDays 天）
  const researchTopicMap = new Map<string, string[]>()
  for (const rel of trackedFiles) {
    if (!rel.startsWith(RESEARCH_POOL_PREFIX) || rel === RESEARCH_README) continue
    const rest = rel.slice(RESEARCH_POOL_PREFIX.length)
    const slash = rest.indexOf('/')
    if (slash <= 0) continue
    const slug = rest.slice(0, slash)
    const list = researchTopicMap.get(slug)
    if (list === undefined) researchTopicMap.set(slug, [rel])
    else list.push(rel)
  }

  let researchSkippedWithoutFlag = false
  if (options.pool === 'all' || options.pool === 'research') {
    if (!includeResearch) {
      researchSkippedWithoutFlag = true
    } else {
      for (const [slug, topicFiles] of [...researchTopicMap.entries()].sort((a, b) => compareCodeUnits(a[0], b[0]))) {
        const archivedDate = parseResearchArchiveDate(topicFiles, readFile, slug)
        if (archivedDate === null || daysBetween(archivedDate, options.today) <= keepResearchDays) continue
        const key = `${RESEARCH_POOL_PREFIX}${slug}`
        if (checkSkip(key, slug, 'research')) continue
        prunedKeys.add(key)
        for (const f of topicFiles) prunedFiles.push(f)
        prunedResearch.push({
          slug,
          summary: summarizeResearchTopic(readFile, slug),
          archivedDate,
          files: topicFiles.length,
        })
      }
    }
  }

  prunedFiles.sort(compareCodeUnits)
  const prunedFixedBugsSorted = [...prunedFixedBugs].sort((a, b) => a - b)
  const prunedSettledSorted = [...prunedSettledIssues].sort(compareCodeUnits)
  const prunedResearchSlugs = prunedResearch.map(r => r.slug).sort(compareCodeUnits)

  // 4. 抽取被出树 BUG 卡的永久回归守卫（经 redirectMap 归一至盘面路径）并合并进 permanentGuards: string[]
  const nextGuardSet = new Set<string>()
  for (const existing of ledger.permanentGuards) {
    const canon = canonicalizeGuardPath(existing, redirectMap)
    if (canon !== null) nextGuardSet.add(canon)
  }
  for (const rel of prunedFiles) {
    if (!rel.startsWith('_backlog/_archived/fixed_bugs/')) continue
    const text = readFile(rel)
    if (text === null) continue
    const guard = fixGuardOf(text)
    const rawGuardPath = guard !== null && typeof guard['path'] === 'string' ? guard['path'] : null
    if (rawGuardPath === null) continue
    const canon = canonicalizeGuardPath(rawGuardPath, redirectMap)
    if (canon !== null) nextGuardSet.add(canon)
  }
  const sortedGuards = [...nextGuardSet].sort(compareCodeUnits)

  // 5. 生成瘦身 nextLedger（epochs 作为唯一 L1 历史来源，不复制顶层 prunedIds）
  const existingPrunedBugs = expandBugRangesToSet(prunedFixedBugsOf(ledger))
  const deltaBugs = prunedFixedBugsSorted.filter(n => !existingPrunedBugs.has(n))
  const maxPrunedBug = deltaBugs.length > 0 ? (deltaBugs.at(-1) ?? 0) : 0
  const nextFloor = Math.max(ledger.watermark.nextBugIdFloor, maxPrunedBug)

  const epochAdded = prunedFiles.length > 0
  const nextEpochs: BacklogArchiveEpoch[] = [...ledger.epochs]
  if (epochAdded) {
    const epochId = `epoch-${String(ledger.epochs.length + 1).padStart(3, '0')}-${options.today}`
    const fixedBugHashes: Record<string, string> = {}
    for (const num of deltaBugs) {
      const hash = prunedBugHashByNum.get(num)
      if (hash !== undefined) fixedBugHashes[String(num)] = hash
    }
    nextEpochs.push({
      id: epochId,
      date: options.today,
      parentSha: options.parentSha,
      fixed_bugs: mergeBugRanges(deltaBugs),
      ...(Object.keys(fixedBugHashes).length > 0 ? { fixed_bug_hashes: fixedBugHashes } : {}),
      settled_issues: prunedSettledSorted,
      research: prunedResearchSlugs,
    })
  }

  const nextLedger: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: nextFloor },
    permanentGuards: sortedGuards,
    epochs: nextEpochs,
  }

  const isTargetPruned = (resolvedRepoPath: string, canonicalKey: string | null): boolean =>
    (canonicalKey !== null && prunedKeys.has(canonicalKey)) || isPrunedArchivePath(nextLedger, resolvedRepoPath)

  // 6. 重写（可选）溯源活文档与归档池 README.md
  const rewrittenMap = new Map<string, string>()
  let demotedFileCount = 0
  let demotedLinkCount = 0

  if (demoteProvenance) {
    for (const rel of trackedFiles) {
      if (!rel.endsWith('.md') || !isProvenanceSource(rel)) continue
      const text = readFile(rel)
      if (text === null) continue
      const { nextText, demotedCount } = demoteLinksInMarkdown(rel, text, isTargetPruned)
      if (demotedCount > 0 && nextText !== text) {
        rewrittenMap.set(rel, nextText)
        demotedFileCount += 1
        demotedLinkCount += demotedCount
      }
    }
  }

  const fixedReadme = readFile(FIXED_BUGS_README)
  if (fixedReadme !== null) {
    const updated = updateCardPoolReadme(
      FIXED_BUGS_README,
      fixedReadme,
      prunedBugBasenames,
      '> 冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。',
      isTargetPruned,
    )
    if (updated !== fixedReadme) rewrittenMap.set(FIXED_BUGS_README, updated)
  }

  const settledReadme = readFile(SETTLED_ISSUES_README)
  if (settledReadme !== null) {
    const updated = updateCardPoolReadme(
      SETTLED_ISSUES_README,
      settledReadme,
      prunedIssueBasenames,
      '> 冷史（已出树清单与批次 SHA）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <slug>`。',
      isTargetPruned,
    )
    if (updated !== settledReadme) rewrittenMap.set(SETTLED_ISSUES_README, updated)
  }

  const researchReadme = readFile(RESEARCH_README)
  if (researchReadme !== null) {
    const updated = updateResearchPoolReadme(researchReadme, prunedResearch, options.parentSha, isTargetPruned)
    if (updated !== researchReadme) rewrittenMap.set(RESEARCH_README, updated)
  }

  for (const poolReadme of ['_backlog/_archived/suspended_bugs/README.md', '_backlog/_archived/suspended_issues/README.md']) {
    const text = readFile(poolReadme)
    if (text === null) continue
    const updated = demoteLinksInMarkdown(poolReadme, text, isTargetPruned).nextText
    if (updated !== text) rewrittenMap.set(poolReadme, updated)
  }

  // 7. 同步收敛 checks/archived-note-pointers.json（移除已出树卡片与被裁剪索引中消失的源条目）
  const prunedSet = new Set(prunedFiles)
  const survivingLinksByRewrittenSource = new Map<string, Set<string>>()
  for (const [rel, content] of rewrittenMap) {
    survivingLinksByRewrittenSource.set(rel, collectSurvivingNotesArchivedLinks(rel, content))
  }
  const nextPointers = archivedPointersDoc.pointers.filter((entry) => {
    if (prunedSet.has(entry.source)) return false
    const surviving = survivingLinksByRewrittenSource.get(entry.source)
    if (surviving !== undefined && !surviving.has(entry.target)) return false
    return true
  })
  const removedPointerCount = archivedPointersDoc.pointers.length - nextPointers.length

  // 8. 统计保留池数量
  const suspendedBugs = trackedFiles.filter(f => f.startsWith('_backlog/_archived/suspended_bugs/') && f.endsWith('.md') && !f.endsWith('/README.md')).length
  const suspendedIssues = trackedFiles.filter(f => f.startsWith('_backlog/_archived/suspended_issues/') && f.endsWith('.md') && !f.endsWith('/README.md')).length
  const keptResearchTopics = [...researchTopicMap.keys()].filter(slug => !prunedResearchSlugs.includes(slug))
  const keptResearchFiles = keptResearchTopics.reduce((sum, slug) => sum + (researchTopicMap.get(slug)?.length ?? 0), 0)

  const rewrittenFiles = [...rewrittenMap.entries()]
    .sort((a, b) => compareCodeUnits(a[0], b[0]))
    .map(([rel, content]) => ({ rel, content }))

  return {
    prunedFiles,
    prunedFixedBugs: prunedFixedBugsSorted,
    prunedSettledIssues: prunedSettledSorted,
    prunedResearch,
    keptCounts: {
      fixed_bugs: fixedBugCards.length - prunedFixedBugsSorted.length,
      settled_issues: settledIssueCards.length - prunedSettledSorted.length,
      research_topics: keptResearchTopics.length,
      research_files: keptResearchFiles,
      suspended_bugs: suspendedBugs,
      suspended_issues: suspendedIssues,
    },
    skipped,
    researchSkippedWithoutFlag,
    nextLedger,
    nextArchivedPointersDoc: {
      ...(archivedPointersDoc.comment !== undefined ? { comment: archivedPointersDoc.comment } : {}),
      pointers: nextPointers,
    },
    removedPointerCount,
    rewrittenFiles,
    demotedFileCount,
    demotedLinkCount,
    epochAdded,
  }
}
