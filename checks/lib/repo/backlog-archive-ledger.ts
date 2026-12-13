// backlog-archive-ledger.ts — `_backlog/_archived/ledger.json` 冷账本契约、区间压缩与门禁校验纯核。
//
// 为什么存在：`_backlog/_archived/` 按池分治（L0 有界热窗 / L1 单文件机读冷账本 / L2 Git 历史对象）后，
// `guard-red-record`、`backlog-liveness`（含永久守卫防删与冷指针校验）、`escape-ledger`、`md-links` 与
// `staged-change-pairing` 均只读 L0 + L1，对浅克隆（`--depth=1`）100% 零依赖。
// 纯函数模块：不启子进程；外部 JSON 边界经 `unknown-readers.ts` 严格收窄，fail-closed。
import { existsSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { scanMarkdownFences } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { fieldOf, isRecord } from '../shared/unknown-readers.ts'

export const BACKLOG_LEDGER_REL = '_backlog/_archived/ledger.json'

export const HOT_WINDOW_DEFAULTS = {
  fixedBugs: 60,
  settledIssues: 30,
  researchDays: 30,
} as const

export const SOFT_CAPACITY_LIMITS = {
  totalArchivedFiles: 260,
  fixedBugs: 120,
} as const

/** 已出树研究题的冷史摘要行（L1 机读副本，供 `backlog:history` 与索引对齐）。 */
export interface PrunedResearchSummary {
  slug: string
  summary: string
  archivedDate: string
  files: number
}

/** 单次 GC 切分批次记录（L2 定位源：仅记录切分前父提交 SHA，零新增 Git Tag）。 */
export interface BacklogArchiveEpoch {
  id: string
  date: string
  parentSha: string
  counts: {
    fixed_bugs: number
    settled_issues: number
    research_topics: number
    research_files: number
  }
  fixedBugRanges: Array<[number, number]>
  settledIssueStems: string[]
  researchSummaries: PrunedResearchSummary[]
}

/** `_backlog/_archived/ledger.json`（schema 1）唯一结构契约。 */
export interface BacklogArchiveLedger {
  schema: 1
  watermark: {
    nextBugIdFloor: number
  }
  prunedIds: {
    fixed_bugs: Array<[number, number]>
    settled_issues: string[]
    research: string[]
  }
  /** 永久回归守卫文件路径 → 代表 BUG-NNN（防出树后误删守卫文件静默失效）。 */
  permanentGuards: Record<string, string[]>
  epochs: BacklogArchiveEpoch[]
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const SHA40_RE = /^[0-9a-f]{40}$/
const BUG_ID_RE = /^BUG-(\d{3,5})$/
const FIXED_BUG_FILE_RE = /^BUG-(\d{3,5})-[^/\s]+\.md$/
const POOL_SET = new Set(['fixed_bugs', 'settled_issues', 'suspended_bugs', 'suspended_issues', 'research'])

/** 创建空基线冷账本（首轮清扫前的合法初始形态）。 */
export function emptyBacklogLedger(): BacklogArchiveLedger {
  return {
    schema: 1,
    watermark: { nextBugIdFloor: 0 },
    prunedIds: {
      fixed_bugs: [],
      settled_issues: [],
      research: [],
    },
    permanentGuards: {},
    epochs: [],
  }
}

/** 将正整数 BUG 编号集合排序去重并折叠为升序闭区间 `[[start, end], ...]`。 */
export function mergeBugRanges(nums: readonly number[]): Array<[number, number]> {
  const unique = [...new Set(nums.filter(n => Number.isInteger(n) && n > 0))].sort((a, b) => a - b)
  const ranges: Array<[number, number]> = []
  for (const n of unique) {
    const last = ranges.at(-1)
    if (last !== undefined && n <= last[1] + 1) {
      if (n > last[1]) last[1] = n
    } else {
      ranges.push([n, n])
    }
  }
  return ranges
}

/** 将压缩区间展开为全集编号 `Set<number>`（用于编号去重或集合对比）。 */
export function expandBugRangesToSet(ranges: ReadonlyArray<readonly [number, number]>): Set<number> {
  const out = new Set<number>()
  for (const [start, end] of ranges) {
    for (let n = start; n <= end; n += 1) out.add(n)
  }
  return out
}

/** 取压缩区间集合中的最大 BUG 编号（空集返回 0）。 */
export function maxBugIdInRanges(ranges: ReadonlyArray<readonly [number, number]>): number {
  let max = 0
  for (const [, end] of ranges) {
    if (end > max) max = end
  }
  return max
}

/** 判定单个正整数 BUG 号是否落入压缩区间集合。 */
export function isBugIdInRanges(ranges: ReadonlyArray<readonly [number, number]>, bugNum: number): boolean {
  if (!Number.isInteger(bugNum) || bugNum <= 0) return false
  for (const [start, end] of ranges) {
    if (bugNum >= start && bugNum <= end) return true
  }
  return false
}

/** 从 `BUG-NNN`、`BUG-NNN-slug.md`、路径或数字中抽取正整数 BUG 编号（非法返回 null）。 */
export function extractBugNumber(bugIdOrNum: string | number): number | null {
  if (typeof bugIdOrNum === 'number') {
    return Number.isInteger(bugIdOrNum) && bugIdOrNum > 0 ? bugIdOrNum : null
  }
  const m = /^(?:.*\/)?BUG-(\d{3,5})(?:-[^/\s]+\.md)?$/.exec(bugIdOrNum.trim())
  return m?.[1] !== undefined ? Number(m[1]) : null
}

/** 判定指定 `BUG-NNN` 或整数编号是否已通过冷账本出树。 */
export function isBugIdPruned(ledger: BacklogArchiveLedger | null, bugIdOrNum: string | number): boolean {
  if (ledger === null) return false
  const num = extractBugNumber(bugIdOrNum)
  return num !== null && isBugIdInRanges(ledger.prunedIds.fixed_bugs, num)
}

/** 判定仓内相对路径是否精准命中冷账本已出树卡片或研究题。 */
export function isPrunedArchivePath(ledger: BacklogArchiveLedger | null, repoRelPath: string): boolean {
  if (ledger === null) return false
  const noFrag = (repoRelPath.split('\\').join('/').replace(/^\.\//, '').split('#')[0] ?? '').trim()
  if (noFrag.startsWith('_backlog/_archived/fixed_bugs/')) {
    const rest = noFrag.slice('_backlog/_archived/fixed_bugs/'.length)
    if (!rest || rest === 'README.md' || rest.includes('/')) return false
    const m = FIXED_BUG_FILE_RE.exec(rest)
    return m?.[1] !== undefined && isBugIdInRanges(ledger.prunedIds.fixed_bugs, Number(m[1]))
  }
  if (noFrag.startsWith('_backlog/_archived/settled_issues/')) {
    const rest = noFrag.slice('_backlog/_archived/settled_issues/'.length)
    if (!rest || rest === 'README.md' || rest.includes('/') || !rest.endsWith('.md')) return false
    return ledger.prunedIds.settled_issues.includes(rest.slice(0, -3))
  }
  if (noFrag.startsWith('_backlog/_archived/research/')) {
    const rest = noFrag.slice('_backlog/_archived/research/'.length).replace(/\/+$/, '')
    if (!rest || rest === 'README.md') return false
    const slug = rest.split('/')[0] ?? ''
    return slug !== '' && ledger.prunedIds.research.includes(slug)
  }
  return false
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function parseBugRangeArray(raw: unknown, label: string, problems: string[]): Array<[number, number]> {
  if (!Array.isArray(raw)) {
    problems.push(`${label} 必须是闭区间数组`)
    return []
  }
  const out: Array<[number, number]> = []
  let prevEnd = 0
  for (const item of raw) {
    if (!Array.isArray(item) || item.length !== 2) {
      problems.push(`${label} 包含非法区间条目（须为 [start, end]）`)
      continue
    }
    const start: unknown = item[0]
    const end: unknown = item[1]
    if (!isPositiveInt(start) || !isPositiveInt(end) || start > end) {
      problems.push(`${label} 区间边界非法（须为正整数且 start <= end）`)
      continue
    }
    if (start <= prevEnd) {
      problems.push(`${label} 区间必须严格升序且不重叠（${start} <= ${prevEnd}）`)
      continue
    }
    prevEnd = end
    out.push([start, end])
  }
  return out
}

function parseSortedUniqueStems(
  raw: unknown,
  label: string,
  { forbidDotMd }: { forbidDotMd: boolean },
  problems: string[],
): string[] {
  if (!Array.isArray(raw)) {
    problems.push(`${label} 必须是字符串数组`)
    return []
  }
  const out: string[] = []
  let prev = ''
  for (const item of raw) {
    if (typeof item !== 'string' || item.trim() === '' || item.includes('/') || (forbidDotMd && item.endsWith('.md'))) {
      problems.push(`${label} 含非法条目：${JSON.stringify(item)}`)
      continue
    }
    if (prev !== '' && item <= prev) {
      problems.push(`${label} 必须严格升序去重：${item} <= ${prev}`)
      continue
    }
    prev = item
    out.push(item)
  }
  return out
}

function parseEpoch(raw: unknown, index: number, problems: string[]): BacklogArchiveEpoch | null {
  const prefix = `epochs[${index}]`
  if (!isRecord(raw)) {
    problems.push(`${prefix} 必须是对象`)
    return null
  }
  const id = fieldOf(raw, 'id')
  const date = fieldOf(raw, 'date')
  const parentSha = fieldOf(raw, 'parentSha')
  const countsRaw = fieldOf(raw, 'counts')
  if (typeof id !== 'string' || id.trim() === '') problems.push(`${prefix}.id 必须是非空字符串`)
  if (typeof date !== 'string' || !DATE_RE.test(date)) problems.push(`${prefix}.date 须为 YYYY-MM-DD`)
  if (typeof parentSha !== 'string' || !SHA40_RE.test(parentSha)) problems.push(`${prefix}.parentSha 须为 40 位小写 hex SHA`)
  if (!isRecord(countsRaw)) {
    problems.push(`${prefix}.counts 必须是对象`)
  }
  const cFixed = isRecord(countsRaw) ? countsRaw['fixed_bugs'] : undefined
  const cIssues = isRecord(countsRaw) ? countsRaw['settled_issues'] : undefined
  const cTopics = isRecord(countsRaw) ? countsRaw['research_topics'] : undefined
  const cFiles = isRecord(countsRaw) ? countsRaw['research_files'] : undefined
  if (!isNonNegInt(cFixed) || !isNonNegInt(cIssues) || !isNonNegInt(cTopics) || !isNonNegInt(cFiles)) {
    problems.push(`${prefix}.counts 各池计数须为非负整数`)
  }
  const fixedBugRanges = parseBugRangeArray(fieldOf(raw, 'fixedBugRanges'), `${prefix}.fixedBugRanges`, problems)
  const settledIssueStems = parseSortedUniqueStems(fieldOf(raw, 'settledIssueStems'), `${prefix}.settledIssueStems`, { forbidDotMd: true }, problems)
  const summariesRaw = fieldOf(raw, 'researchSummaries')
  const researchSummaries: PrunedResearchSummary[] = []
  if (!Array.isArray(summariesRaw)) {
    problems.push(`${prefix}.researchSummaries 必须是数组`)
  } else {
    for (const [sIdx, item] of summariesRaw.entries()) {
      if (!isRecord(item)) {
        problems.push(`${prefix}.researchSummaries[${sIdx}] 必须是对象`)
        continue
      }
      const slug = item['slug']
      const summary = item['summary']
      const archivedDate = item['archivedDate']
      const files = item['files']
      if (typeof slug !== 'string' || slug.trim() === '' || slug.includes('/')) {
        problems.push(`${prefix}.researchSummaries[${sIdx}].slug 非法`)
      }
      if (typeof summary !== 'string') problems.push(`${prefix}.researchSummaries[${sIdx}].summary 须为字符串`)
      if (typeof archivedDate !== 'string' || (!DATE_RE.test(archivedDate) && archivedDate !== 'unknown')) {
        problems.push(`${prefix}.researchSummaries[${sIdx}].archivedDate 非法`)
      }
      if (!isNonNegInt(files)) problems.push(`${prefix}.researchSummaries[${sIdx}].files 须为非负整数`)
      if (typeof slug === 'string' && typeof summary === 'string' && typeof archivedDate === 'string' && isNonNegInt(files)) {
        researchSummaries.push({ slug, summary, archivedDate, files })
      }
    }
  }
  if (
    typeof id !== 'string' || typeof date !== 'string' || typeof parentSha !== 'string'
    || !isNonNegInt(cFixed) || !isNonNegInt(cIssues) || !isNonNegInt(cTopics) || !isNonNegInt(cFiles)
  ) {
    return null
  }
  return {
    id,
    date,
    parentSha,
    counts: {
      fixed_bugs: cFixed,
      settled_issues: cIssues,
      research_topics: cTopics,
      research_files: cFiles,
    },
    fixedBugRanges,
    settledIssueStems,
    researchSummaries,
  }
}

/** 严格解析并校验 `_backlog/_archived/ledger.json` 载荷（fail-closed：任意字段损坏即报红）。 */
export function parseBacklogLedger(raw: unknown): { ledger: BacklogArchiveLedger | null; problems: string[] } {
  const problems: string[] = []
  if (!isRecord(raw)) return { ledger: null, problems: ['ledger.json 必须是 JSON 对象'] }
  const allowedTop = new Set(['schema', 'watermark', 'prunedIds', 'permanentGuards', 'epochs'])
  for (const key of Object.keys(raw)) {
    if (!allowedTop.has(key)) problems.push(`ledger.json 含未知顶层字段：${key}`)
  }
  if (raw['schema'] !== 1) problems.push(`ledger.json schema 必须为 1（实得 ${JSON.stringify(raw['schema'])}）`)

  const watermarkRaw = raw['watermark']
  let nextBugIdFloor = -1
  if (!isRecord(watermarkRaw)) {
    problems.push('ledger.json 缺 watermark 对象')
  } else {
    const floor = watermarkRaw['nextBugIdFloor']
    if (!isNonNegInt(floor)) problems.push('watermark.nextBugIdFloor 必须是非负整数')
    else nextBugIdFloor = floor
  }

  const prunedRaw = raw['prunedIds']
  let fixedBugs: Array<[number, number]> = []
  let settledIssues: string[] = []
  let research: string[] = []
  if (!isRecord(prunedRaw)) {
    problems.push('ledger.json 缺 prunedIds 对象')
  } else {
    fixedBugs = parseBugRangeArray(prunedRaw['fixed_bugs'], 'prunedIds.fixed_bugs', problems)
    settledIssues = parseSortedUniqueStems(prunedRaw['settled_issues'], 'prunedIds.settled_issues', { forbidDotMd: true }, problems)
    research = parseSortedUniqueStems(prunedRaw['research'], 'prunedIds.research', { forbidDotMd: false }, problems)
  }

  const maxPrunedBug = maxBugIdInRanges(fixedBugs)
  if (nextBugIdFloor >= 0 && nextBugIdFloor < maxPrunedBug) {
    problems.push(`watermark.nextBugIdFloor (${nextBugIdFloor}) 小于 prunedIds.fixed_bugs 最大编号 (${maxPrunedBug})`)
  }

  const guardsRaw = raw['permanentGuards']
  const permanentGuards: Record<string, string[]> = {}
  if (!isRecord(guardsRaw)) {
    problems.push('ledger.json 缺 permanentGuards 对象')
  } else {
    for (const [guardPath, idsRaw] of Object.entries(guardsRaw)) {
      if (!guardPath || guardPath.startsWith('/') || guardPath.split('/').includes('..')) {
        problems.push(`permanentGuards 含非法路径：${guardPath}`)
        continue
      }
      if (!Array.isArray(idsRaw) || idsRaw.length === 0) {
        problems.push(`permanentGuards[${guardPath}] 必须是非空 BUG ID 数组`)
        continue
      }
      const bugIds: string[] = []
      for (const item of idsRaw) {
        if (typeof item !== 'string' || !BUG_ID_RE.test(item)) {
          problems.push(`permanentGuards[${guardPath}] 含非法 BUG ID：${JSON.stringify(item)}`)
        } else {
          bugIds.push(item)
        }
      }
      if (bugIds.length > 0) permanentGuards[guardPath] = bugIds
    }
  }

  const epochsRaw = raw['epochs']
  const epochs: BacklogArchiveEpoch[] = []
  if (!Array.isArray(epochsRaw)) {
    problems.push('ledger.json epochs 必须是数组')
  } else {
    for (const [idx, item] of epochsRaw.entries()) {
      const epoch = parseEpoch(item, idx, problems)
      if (epoch !== null) epochs.push(epoch)
    }
  }

  if (problems.length > 0 || nextBugIdFloor < 0) return { ledger: null, problems }
  return {
    ledger: {
      schema: 1,
      watermark: { nextBugIdFloor },
      prunedIds: {
        fixed_bugs: fixedBugs,
        settled_issues: settledIssues,
        research,
      },
      permanentGuards,
      epochs,
    },
    problems: [],
  }
}

/** 读取并校验仓内 `_backlog/_archived/ledger.json`（文件不存在 = `{ exists: false, ledger: null, problems: [] }`）。 */
export function loadBacklogLedger(repoRoot: string): {
  exists: boolean
  ledger: BacklogArchiveLedger | null
  problems: string[]
} {
  const abs = join(repoRoot, BACKLOG_LEDGER_REL)
  if (!existsSync(abs)) return { exists: false, ledger: null, problems: [] }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(abs, 'utf8'))
  } catch (error) {
    return {
      exists: true,
      ledger: null,
      problems: [`_backlog/_archived/ledger.json 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`],
    }
  }
  const { ledger, problems } = parseBacklogLedger(parsed)
  return { exists: true, ledger, problems }
}

/** 校验冷账本与当前在盘/已跟踪工作树的一致性（防已出树卡回生、防删除永久守卫文件）。 */
export function validateBacklogLedger(
  ledger: BacklogArchiveLedger,
  { trackedFiles, guardExists }: {
    repoRoot?: string | undefined
    trackedFiles: readonly string[]
    guardExists: (guardPath: string) => boolean
  },
): string[] {
  const problems: string[] = []
  const maxPruned = maxBugIdInRanges(ledger.prunedIds.fixed_bugs)
  if (ledger.watermark.nextBugIdFloor < maxPruned) {
    problems.push(`ledger.json watermark.nextBugIdFloor (${ledger.watermark.nextBugIdFloor}) 小于已出树最大 BUG 号 (${maxPruned})`)
  }
  const prunedIssues = new Set(ledger.prunedIds.settled_issues)
  const prunedResearch = new Set(ledger.prunedIds.research)
  const seenResearchOnDisk = new Set<string>()

  for (const rel of trackedFiles) {
    if (rel.startsWith('_backlog/bugs/') || rel.startsWith('_backlog/_archived/fixed_bugs/')) {
      const base = posix.basename(rel)
      const m = /^BUG-(\d{3,5})-/.exec(base)
      if (m?.[1] !== undefined) {
        const num = Number(m[1])
        if (isBugIdInRanges(ledger.prunedIds.fixed_bugs, num)) {
          problems.push(`${rel}: 编号 BUG-${m[1]} 已在 ledger.prunedIds.fixed_bugs 出树，不得与工作树重叠`)
        }
      }
      continue
    }
    if (rel.startsWith('_backlog/_archived/settled_issues/') && rel.endsWith('.md') && !rel.endsWith('/README.md')) {
      const stem = posix.basename(rel).slice(0, -3)
      if (prunedIssues.has(stem)) {
        problems.push(`${rel}: ${stem} 已在 ledger.prunedIds.settled_issues 出树，不得与工作树重叠`)
      }
      continue
    }
    if (rel.startsWith('_backlog/_archived/research/')) {
      const rest = rel.slice('_backlog/_archived/research/'.length)
      const slug = rest.split('/')[0]
      if (slug !== undefined && rest.includes('/') && prunedResearch.has(slug) && !seenResearchOnDisk.has(slug)) {
        seenResearchOnDisk.add(slug)
        problems.push(`_backlog/_archived/research/${slug}/: 已在 ledger.prunedIds.research 出树，不得与工作树重叠`)
      }
    }
  }

  for (const [guardPath, bugIds] of Object.entries(ledger.permanentGuards)) {
    if (!guardExists(guardPath)) {
      problems.push(`ledger.permanentGuards 登记的永久守卫已被删或失存：${guardPath}（代表 ${bugIds.slice(0, 3).join('/')}）`)
    }
  }
  return problems
}

/** 扫描从 `openIndex` 开始的 CommonMark 等长反引号内联代码跨度（未闭合时 `closeStart = -1`）。 */
export function scanInlineCodeSpanAt(
  line: string,
  openIndex: number,
): { openEnd: number; closeStart: number; closeEnd: number } {
  let ticks = 0
  while (openIndex + ticks < line.length && line[openIndex + ticks] === '`') ticks += 1
  const openEnd = openIndex + ticks
  let j = openEnd
  while (j < line.length) {
    if (line[j] === '`') {
      let run = 0
      while (j + run < line.length && line[j + run] === '`') run += 1
      if (run === ticks) return { openEnd, closeStart: j, closeEnd: j + run }
      j += run
    } else {
      j += 1
    }
  }
  return { openEnd, closeStart: -1, closeEnd: openEnd }
}

/** 提取单行围栏外正文内的 CommonMark 行内反引号片段（避免跨反引号误匹配 Markdown 链接）。 */
export function inlineCodeSpansOf(line: string): string[] {
  const spans: string[] = []
  let i = 0
  while (i < line.length) {
    if (line[i] === '`') {
      const { openEnd, closeStart, closeEnd } = scanInlineCodeSpanAt(line, i)
      if (closeStart !== -1) spans.push(line.slice(openEnd, closeStart))
      i = closeEnd
      continue
    }
    i += 1
  }
  return spans
}

/** 校验活文档/Note/触发器中的反引号 `_backlog/_archived/...` 冷归档指针是否在盘或已在 `ledger.prunedIds` 登记。 */
export function coldBacklogPointerProblems(
  files: ReadonlyArray<{ rel: string; text: string }>,
  { existsOnDisk, ledger }: {
    existsOnDisk: (rel: string) => boolean
    ledger: BacklogArchiveLedger | null
  },
): string[] {
  const problems: string[] = []
  for (const { rel, text } of files) {
    const normalizedText = text.replace(/\r\n?/g, '\n')
    const fences = scanMarkdownFences(normalizedText)
    const lines = normalizedText.split('\n')
    for (const [lineIdx, line] of lines.entries()) {
      if (fences[lineIdx]?.inFence || fences[lineIdx]?.isFenceBoundary) continue
      for (const span of inlineCodeSpansOf(line)) {
        const trimmed = span.trim()
        if (!trimmed || /\s/.test(trimmed)) continue
        let candidate = trimmed
        if (/^(?:\.\.\/)+_backlog\/_archived\//.test(candidate)) {
          candidate = posix.normalize(posix.join(posix.dirname(rel), candidate))
        } else if (candidate.startsWith('./_backlog/_archived/')) {
          candidate = candidate.slice(2)
        }
        if (!candidate.startsWith('_backlog/_archived/')) continue
        const withoutFrag = (candidate.split('#')[0] ?? '').replace(/:\d+(?::\d+)?$/, '')
        if (/[<>*{}?[\]…]|\.\.\./.test(withoutFrag)) continue
        const clean = withoutFrag.replace(/\/+$/, '')
        if (clean === '_backlog/_archived' || clean === '_backlog/_archived/README.md' || clean === '_backlog/_archived/AGENTS.md' || clean === BACKLOG_LEDGER_REL) continue
        const after = clean.slice('_backlog/_archived/'.length)
        if (!after || after === 'README.md') continue
        const firstSeg = after.split('/')[0] ?? ''
        if (!POOL_SET.has(firstSeg)) {
          problems.push(`${rel}:${lineIdx + 1} 反引号冷指针指向未知归档池：${trimmed}`)
          continue
        }
        if (after === firstSeg || after === `${firstSeg}/README.md`) continue
        if (existsOnDisk(clean) || isPrunedArchivePath(ledger, clean)) continue
        problems.push(`${rel}:${lineIdx + 1} 反引号冷指针 \`${trimmed}\` 既不在盘上，也未在 _backlog/_archived/ledger.json 登记——检查拼写或编号`)
      }
    }
  }
  return problems
}
