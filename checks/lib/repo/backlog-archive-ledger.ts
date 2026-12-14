// backlog-archive-ledger.ts — `_backlog/_archived/ledger.json` 瘦身冷账本契约、区间/查询解析与盘面校验核。
//
// 为什么存在：`_backlog/_archived/` 按池分治（L0 有界热窗 / L1 单文件机读冷账本 / L2 Git 历史对象）后，
// `ledger.json` 作为单调只增 L1 真相源只存 `watermark.nextBugIdFloor`、`permanentGuards`（已归一的在盘守卫文件路径列表）
// 与 `epochs[]`（每批父提交 SHA 与出树 ID）。不再冗余复制 `prunedIds` 或长中文摘要，也不存每条 BUG->path 映射。
// 外部 JSON 边界经 `unknown-readers.ts` 严格收窄，fail-closed。
import { createHash } from 'node:crypto'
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

/** 硬顶 = 软窗 × 1.1（向上取整）：软窗只 note，越硬顶即红（2026-12-14 L1 体检 D8）。
 *  为什么需要硬顶：软窗只打印 note，没人读就一直绿——归档区会无界增长，检索噪声反噬
 *  「历史可查」本身。硬顶把「该跑 GC 了」从建议变成不可忽略的闸：就地 `pnpm backlog:gc --apply`
 *  （先 --dry-run 核对出树清单与 fail-closed 跳过项），而不是抬顶或沉默。 */
export const HARD_CAPACITY_LIMITS = {
  totalArchivedFiles: Math.ceil(SOFT_CAPACITY_LIMITS.totalArchivedFiles * 1.1),
  fixedBugs: Math.ceil(SOFT_CAPACITY_LIMITS.fixedBugs * 1.1),
} as const

/** 单次 GC 切分批次记录（唯一 L1 历史来源：派生出全部已出树 ID，零冗余顶层副本）。 */
export interface BacklogArchiveEpoch {
  id: string
  date: string
  parentSha: string
  fixed_bugs: Array<[number, number]>
  fixed_bug_hashes?: Record<string, string>
  settled_issues: string[]
  research: string[]
}

/** `_backlog/_archived/ledger.json`（schema 1）瘦身契约。 */
export interface BacklogArchiveLedger {
  schema: 1
  watermark: {
    nextBugIdFloor: number
  }
  /** 已出树 BUG 沉淀的永久回归守卫文件路径（有序去重，盘面/重定向存活由 backlog-liveness 校验）。 */
  permanentGuards: string[]
  epochs: BacklogArchiveEpoch[]
}

/** `pnpm backlog:history` 解析后的强类型查询对象。 */
export type HistoryQuery =
  | { kind: 'bug'; bugNum: number }
  | { kind: 'issue'; stem: string }
  | { kind: 'research'; slug: string; subfile?: string }
  | { kind: 'stemOrSlug'; name: string; subfile?: string }
  | { kind: 'invalid'; reason: string }

/** `pnpm backlog:history` 严格解析后的 CLI 参数。 */
export type ParsedHistoryArgs =
  | { help: true }
  | {
    help: false
    list: boolean
    json: boolean
    pool: 'fixed_bugs' | 'settled_issues' | 'research' | undefined
    file: string | undefined
    query: string | undefined
  }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const SHA40_RE = /^[0-9a-f]{40}$/
const FIXED_BUG_FILE_RE = /^BUG-(\d{3,5})-[^/\s]+\.md$/
const FIXED_BUG_HASH_KEY_RE = /^[1-9]\d{0,4}$/
const FIXED_BUG_HASH_VAL_RE = /^[0-9a-f]{8}$/
const POOL_SET = new Set(['fixed_bugs', 'settled_issues', 'suspended_bugs', 'suspended_issues', 'research'])

/** 全仓共享的 BUG 编号与卡路径正则正本（BUG-777：统一支持 3–5 位数 BUG-1000+，防截断碰撞）。 */
export const BUG_ID_EXACT_RE = /^BUG-\d{3,5}$/
export const BUG_ID_WORD_RE = /\bBUG-\d{3,5}\b/
export const BUG_ID_GLOBAL_RE = /\bBUG-\d{3,5}\b/g
export const BUG_CARD_FILENAME_RE = /^BUG-\d{3,5}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/
export const STAGED_ACTIVE_BUG_RE = /^_backlog\/bugs\/BUG-\d{3,5}-.+\.md$/
export const STAGED_FIXED_BUG_RE = /^_backlog\/_archived\/fixed_bugs\/BUG-\d{3,5}-.+\.md$/

/** 计算已出树 BUG 卡文件名的 8 位小写 SHA-256 指纹（用于 `fixed_bug_hashes` 精确校验 slug，BUG-778）。 */
export function bugFilenameHash(filename: string): string {
  return createHash('sha256').update(filename, 'utf8').digest('hex').slice(0, 8)
}

/** 创建空基线冷账本（首轮清扫前的合法初始形态）。 */
export function emptyBacklogLedger(): BacklogArchiveLedger {
  return {
    schema: 1,
    watermark: { nextBugIdFloor: 0 },
    permanentGuards: [],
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

/** 从 `epochs[]` 汇总合并全部已出树 BUG 压缩闭区间。 */
export function prunedFixedBugsOf(ledger: BacklogArchiveLedger): Array<[number, number]> {
  const allNums: number[] = []
  for (const ep of ledger.epochs) {
    for (const [start, end] of ep.fixed_bugs) {
      for (let n = start; n <= end; n += 1) allNums.push(n)
    }
  }
  return mergeBugRanges(allNums)
}

/** 从 `epochs[]` 汇总全部已出树 `settled_issues` 卡片 stem（code-unit 升序去重）。 */
export function prunedSettledIssuesOf(ledger: BacklogArchiveLedger): string[] {
  const out = new Set<string>()
  for (const ep of ledger.epochs) {
    for (const stem of ep.settled_issues) out.add(stem)
  }
  return [...out].sort()
}

/** 从 `epochs[]` 汇总全部已出树 `research` 题 slug（code-unit 升序去重）。 */
export function prunedResearchOf(ledger: BacklogArchiveLedger): string[] {
  const out = new Set<string>()
  for (const ep of ledger.epochs) {
    for (const slug of ep.research) out.add(slug)
  }
  return [...out].sort()
}

/** 将瘦身冷账本格式化为「按批一行」的紧凑 JSON。
 *
 * 形状（2026-12-14 体积治理）：顶层四键各一行；`permanentGuards` 每条一行（可逐条 grep 存活面）；
 * **每个 epoch 恰好一行**（`fixed_bugs` 区间 / `fixed_bug_hashes` / `settled_issues` / `research` 全内联）。
 *
 * 为什么不是 `JSON.stringify(x, null, 2)`：逐 hash 缩进会把 700+ 条 8 位指纹展开成 700+ 行——
 * 实测 35,650 B / 1,096 行里约 10 KB 是缩进与换行；改成按批一行后同内容 ≈26.5 KB / 155 行，
 * 且「哪一批出树了什么」仍可一行读完、`grep '"712"'` 仍可定位。机器账本不放宽语义，只换排版。 */
export function formatBacklogLedger(ledger: BacklogArchiveLedger): string {
  const block = (items: readonly string[], indent: string): string => items.length === 0
    ? '[]'
    : `[\n${items.map(item => `${indent}${item}`).join(',\n')}\n  ]`
  const guards = block(ledger.permanentGuards.map(path => JSON.stringify(path)), '    ')
  const epochs = block(ledger.epochs.map(epoch => JSON.stringify(epoch)), '    ')
  return [
    '{',
    `  "schema": ${ledger.schema},`,
    `  "watermark": ${JSON.stringify(ledger.watermark)},`,
    `  "permanentGuards": ${guards},`,
    `  "epochs": ${epochs}`,
    '}',
    '',
  ].join('\n')
}

/** 从 `BUG-NNN`、`BUG-NNN-slug.md`、路径或数字中抽取正整数 BUG 编号（非法或 0 返回 null）。 */
export function extractBugNumber(bugIdOrNum: string | number): number | null {
  if (typeof bugIdOrNum === 'number') {
    return Number.isInteger(bugIdOrNum) && bugIdOrNum > 0 ? bugIdOrNum : null
  }
  const m = /^(?:.*\/)?BUG-(\d{1,5})(?:-[^/\s]+\.md)?$/i.exec(bugIdOrNum.trim())
  if (m?.[1] === undefined) return null
  const num = Number(m[1])
  return Number.isInteger(num) && num > 0 ? num : null
}

/** 判定指定 `BUG-NNN` 或整数编号是否已通过冷账本出树。 */
export function isBugIdPruned(ledger: BacklogArchiveLedger | null, bugIdOrNum: string | number): boolean {
  if (ledger === null) return false
  const num = extractBugNumber(bugIdOrNum)
  if (num === null) return false
  return ledger.epochs.some(ep => isBugIdInRanges(ep.fixed_bugs, num))
}

/** 判定仓内相对路径是否精准命中冷账本已出树卡片或研究题。 */
export function isPrunedArchivePath(ledger: BacklogArchiveLedger | null, repoRelPath: string): boolean {
  if (ledger === null) return false
  const raw = (repoRelPath.split('\\').join('/').replace(/^\.\//, '').split('#')[0] ?? '').trim()
  if (!raw) return false
  const noFrag = posix.normalize(raw)
  if (noFrag === '..' || noFrag.startsWith('../') || noFrag.startsWith('/')) return false
  if (noFrag.startsWith('_backlog/_archived/fixed_bugs/')) {
    const rest = noFrag.slice('_backlog/_archived/fixed_bugs/'.length)
    if (!rest || rest === 'README.md' || rest.includes('/')) return false
    const m = FIXED_BUG_FILE_RE.exec(rest)
    if (m?.[1] === undefined) return false
    const bugNum = Number(m[1])
    if (bugNum <= 0) return false
    const expectedHash = bugFilenameHash(rest)
    return ledger.epochs.some(
      ep => isBugIdInRanges(ep.fixed_bugs, bugNum) && ep.fixed_bug_hashes?.[String(bugNum)] === expectedHash,
    )
  }
  if (noFrag.startsWith('_backlog/_archived/settled_issues/')) {
    const rest = noFrag.slice('_backlog/_archived/settled_issues/'.length)
    if (!rest || rest === 'README.md' || rest.includes('/') || !rest.endsWith('.md')) return false
    const stem = rest.slice(0, -3)
    return ledger.epochs.some(ep => ep.settled_issues.includes(stem))
  }
  if (noFrag.startsWith('_backlog/_archived/research/')) {
    const rest = noFrag.slice('_backlog/_archived/research/'.length).replace(/\/+$/, '')
    if (!rest || rest === 'README.md') return false
    const slug = rest.split('/')[0] ?? ''
    return slug !== '' && ledger.epochs.some(ep => ep.research.includes(slug))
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

function parsePermanentGuards(raw: unknown, problems: string[]): string[] {
  if (!Array.isArray(raw)) {
    problems.push('permanentGuards 必须是字符串路径数组')
    return []
  }
  const out: string[] = []
  let prev = ''
  for (const item of raw) {
    if (
      typeof item !== 'string'
      || item.trim() === ''
      || item !== item.trim()
      || item.startsWith('/')
      || item.includes('\\')
      || item.split('/').includes('..')
      || item.split('/').includes('.')
    ) {
      problems.push(`permanentGuards 含非法路径：${JSON.stringify(item)}`)
      continue
    }
    if (prev !== '' && item <= prev) {
      problems.push(`permanentGuards 必须严格升序去重：${item} <= ${prev}`)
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
  const allowedEpoch = new Set(['id', 'date', 'parentSha', 'fixed_bugs', 'fixed_bug_hashes', 'settled_issues', 'research'])
  for (const key of Object.keys(raw)) {
    if (!allowedEpoch.has(key)) problems.push(`${prefix} 含未知字段：${key}`)
  }
  const id = fieldOf(raw, 'id')
  const date = fieldOf(raw, 'date')
  const parentSha = fieldOf(raw, 'parentSha')
  if (typeof id !== 'string' || id.trim() === '') problems.push(`${prefix}.id 必须是非空字符串`)
  if (typeof date !== 'string' || !DATE_RE.test(date)) problems.push(`${prefix}.date 须为 YYYY-MM-DD`)
  if (typeof parentSha !== 'string' || !SHA40_RE.test(parentSha)) {
    problems.push(`${prefix}.parentSha 须为 40 位小写 hex SHA`)
  }
  const fixedBugs = parseBugRangeArray(fieldOf(raw, 'fixed_bugs'), `${prefix}.fixed_bugs`, problems)
  let fixedBugHashes: Record<string, string> | undefined
  if ('fixed_bug_hashes' in raw && raw['fixed_bug_hashes'] !== undefined) {
    const rawHashes = raw['fixed_bug_hashes']
    if (!isRecord(rawHashes)) {
      problems.push(`${prefix}.fixed_bug_hashes 必须是对象`)
    } else {
      const parsedHashes: Record<string, string> = {}
      const rangeSet = expandBugRangesToSet(fixedBugs)
      for (const [key, val] of Object.entries(rawHashes)) {
        if (!FIXED_BUG_HASH_KEY_RE.test(key) || !rangeSet.has(Number(key))) {
          problems.push(`${prefix}.fixed_bug_hashes 含非法或越界 BUG 键：${key}`)
          continue
        }
        if (typeof val !== 'string' || !FIXED_BUG_HASH_VAL_RE.test(val)) {
          problems.push(`${prefix}.fixed_bug_hashes[${key}] 须为 8 位小写 hex`)
          continue
        }
        parsedHashes[key] = val
      }
      for (const bugNum of rangeSet) {
        if (!(String(bugNum) in parsedHashes)) {
          problems.push(`${prefix}.fixed_bug_hashes 缺已出树 BUG-${bugNum} 的文件名哈希`)
          break
        }
      }
      fixedBugHashes = parsedHashes
    }
  }
  const settledIssues = parseSortedUniqueStems(
    fieldOf(raw, 'settled_issues'),
    `${prefix}.settled_issues`,
    { forbidDotMd: true },
    problems,
  )
  const research = parseSortedUniqueStems(fieldOf(raw, 'research'), `${prefix}.research`, { forbidDotMd: false }, problems)
  if (typeof id !== 'string' || typeof date !== 'string' || typeof parentSha !== 'string') {
    return null
  }
  return {
    id,
    date,
    parentSha,
    fixed_bugs: fixedBugs,
    ...(fixedBugHashes === undefined ? {} : { fixed_bug_hashes: fixedBugHashes }),
    settled_issues: settledIssues,
    research,
  }
}

/** 严格解析并校验 `_backlog/_archived/ledger.json` 瘦身载荷（fail-closed：任意字段损坏即报红）。 */
export function parseBacklogLedger(raw: unknown): { ledger: BacklogArchiveLedger | null; problems: string[] } {
  const problems: string[] = []
  if (!isRecord(raw)) return { ledger: null, problems: ['ledger.json 必须是 JSON 对象'] }
  const allowedTop = new Set(['schema', 'watermark', 'permanentGuards', 'epochs'])
  for (const key of Object.keys(raw)) {
    if (!allowedTop.has(key)) problems.push(`ledger.json 含未知顶层字段：${key}`)
  }
  if (raw['schema'] !== 1) problems.push(`ledger.json schema 必须为 1（实得 ${JSON.stringify(raw['schema'])}）`)

  const watermarkRaw = raw['watermark']
  let nextBugIdFloor = -1
  if (!isRecord(watermarkRaw)) {
    problems.push('ledger.json 缺 watermark 对象')
  } else {
    for (const key of Object.keys(watermarkRaw)) {
      if (key !== 'nextBugIdFloor') problems.push(`watermark 含未知字段：${key}`)
    }
    const floor = watermarkRaw['nextBugIdFloor']
    if (!isNonNegInt(floor)) problems.push('watermark.nextBugIdFloor 必须是非负整数')
    else nextBugIdFloor = floor
  }

  const permanentGuards = parsePermanentGuards(raw['permanentGuards'], problems)

  const epochsRaw = raw['epochs']
  const epochs: BacklogArchiveEpoch[] = []
  const seenEpochIds = new Set<string>()
  const seenBugNums = new Set<number>()
  const seenIssues = new Set<string>()
  const seenResearch = new Set<string>()

  if (!Array.isArray(epochsRaw)) {
    problems.push('ledger.json epochs 必须是数组')
  } else {
    for (const [idx, item] of epochsRaw.entries()) {
      const epoch = parseEpoch(item, idx, problems)
      if (epoch === null) continue
      if (seenEpochIds.has(epoch.id)) problems.push(`epochs 含重复 id：${epoch.id}`)
      seenEpochIds.add(epoch.id)
      for (const bugNum of expandBugRangesToSet(epoch.fixed_bugs)) {
        if (seenBugNums.has(bugNum)) problems.push(`epochs[${idx}] 含跨批次重复 BUG-${bugNum}`)
        seenBugNums.add(bugNum)
      }
      for (const stem of epoch.settled_issues) {
        if (seenIssues.has(stem)) problems.push(`epochs[${idx}] 含跨批次重复 settled_issue：${stem}`)
        seenIssues.add(stem)
      }
      for (const slug of epoch.research) {
        if (seenResearch.has(slug)) problems.push(`epochs[${idx}] 含跨批次重复 research：${slug}`)
        seenResearch.add(slug)
      }
      epochs.push(epoch)
    }
  }

  let maxPrunedBug = 0
  for (const bugNum of seenBugNums) {
    if (bugNum > maxPrunedBug) maxPrunedBug = bugNum
  }
  if (nextBugIdFloor >= 0 && nextBugIdFloor < maxPrunedBug) {
    problems.push(`watermark.nextBugIdFloor (${nextBugIdFloor}) 小于已出树最大 BUG 编号 (${maxPrunedBug})`)
  }

  if (problems.length > 0 || nextBugIdFloor < 0) return { ledger: null, problems }
  return {
    ledger: {
      schema: 1,
      watermark: { nextBugIdFloor },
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

/** 校验冷账本与当前在盘/已跟踪工作树的一致性（防已出树卡在任意池回生、防删除永久守卫文件）。 */
export function validateBacklogLedger(
  ledger: BacklogArchiveLedger,
  { trackedFiles, guardExists }: {
    trackedFiles: readonly string[]
    guardExists: (guardPath: string) => boolean
  },
): string[] {
  const problems: string[] = []
  const prunedBugs = prunedFixedBugsOf(ledger)
  const maxPruned = maxBugIdInRanges(prunedBugs)
  if (ledger.watermark.nextBugIdFloor < maxPruned) {
    problems.push(`ledger.json watermark.nextBugIdFloor (${ledger.watermark.nextBugIdFloor}) 小于已出树最大 BUG 号 (${maxPruned})`)
  }
  const prunedIssues = new Set(prunedSettledIssuesOf(ledger))
  const prunedResearch = new Set(prunedResearchOf(ledger))
  const seenResearchOnDisk = new Set<string>()

  for (const rel of trackedFiles) {
    if (
      rel.startsWith('_backlog/bugs/')
      || rel.startsWith('_backlog/_archived/fixed_bugs/')
      || rel.startsWith('_backlog/_archived/suspended_bugs/')
    ) {
      const base = posix.basename(rel)
      const m = /^BUG-(\d{1,5})-/.exec(base)
      if (m?.[1] !== undefined) {
        const num = Number(m[1])
        if (isBugIdInRanges(prunedBugs, num)) {
          problems.push(`${rel}: 编号 BUG-${m[1]} 已在冷账本出树，不得与工作树重叠`)
        }
      }
      continue
    }
    if (
      (
        rel.startsWith('_backlog/issues/')
        || rel.startsWith('_backlog/_archived/settled_issues/')
        || rel.startsWith('_backlog/_archived/suspended_issues/')
      )
      && rel.endsWith('.md')
      && !rel.endsWith('/README.md')
    ) {
      const stem = posix.basename(rel).slice(0, -3)
      if (prunedIssues.has(stem)) {
        problems.push(`${rel}: ${stem} 已在冷账本出树，不得与工作树重叠`)
      }
      continue
    }
    for (const prefix of ['_backlog/research/', '_backlog/_archived/research/']) {
      if (!rel.startsWith(prefix)) continue
      const rest = rel.slice(prefix.length)
      const slug = rest.split('/')[0]
      if (slug !== undefined && rest.includes('/') && prunedResearch.has(slug) && !seenResearchOnDisk.has(prefix + slug)) {
        seenResearchOnDisk.add(prefix + slug)
        problems.push(`${prefix}${slug}/: 已在冷账本出树，不得与工作树重叠`)
      }
    }
  }

  for (const guardPath of ledger.permanentGuards) {
    if (!guardExists(guardPath)) {
      problems.push(`ledger.permanentGuards 登记的永久守卫已被删或失存：${guardPath}`)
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

/** 校验活文档/Note/触发器/索引中的反引号 `_backlog/_archived/...` 冷归档指针是否在盘或已在冷账本登记。 */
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
    const fromDir = posix.dirname(rel)
    for (const [lineIdx, line] of lines.entries()) {
      if (fences[lineIdx]?.inFence || fences[lineIdx]?.isFenceBoundary) continue
      for (const span of inlineCodeSpansOf(line)) {
        const trimmed = span.trim()
        if (!trimmed || /\s/.test(trimmed)) continue
        let candidate = trimmed.split('\\').join('/')
        if (candidate.startsWith('./_backlog/_archived/')) {
          candidate = candidate.slice(2)
        } else if (/^(?:\.\.\/)+_backlog\/_archived\//.test(candidate)) {
          candidate = posix.normalize(fromDir === '.' ? candidate : posix.join(fromDir, candidate))
        } else if (
          rel.startsWith('_backlog/')
          && (/^(?:\.\.\/)+_archived\//.test(candidate) || /^(?:\.\/)?_archived\//.test(candidate))
        ) {
          candidate = posix.normalize(fromDir === '.' ? candidate : posix.join(fromDir, candidate))
        }
        if (!candidate.startsWith('_backlog/_archived/')) continue
        const withoutFrag = (candidate.split('#')[0] ?? '').replace(/:\d+(?:-\d+|:\d+)?$/, '')
        if (/[<>*{}?[\]…]|\.\.\./.test(withoutFrag)) continue
        const clean = withoutFrag.replace(/\/+$/, '')
        if (
          clean === '_backlog/_archived'
          || clean === '_backlog/_archived/README.md'
          || clean === '_backlog/_archived/AGENTS.md'
          || clean === BACKLOG_LEDGER_REL
        ) continue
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

/** 解析 `pnpm backlog:history <query>` 输入（支持完整冷指针路径、带 `/` 研究题 slug、`#fragment`、`BUG-NNN` 大小写与穿越拦截）。 */
export function parseHistoryQuery(rawQuery: string): HistoryQuery {
  let clean = rawQuery.trim()
  if ((clean.startsWith('`') && clean.endsWith('`')) || (clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith("'") && clean.endsWith("'"))) {
    clean = clean.slice(1, -1).trim()
  }
  clean = clean.split('\\').join('/').split('#')[0]?.replace(/:\d+(?:-\d+|:\d+)?$/, '') ?? ''
  clean = clean.replace(/^\.\//, '').replace(/\/+$/, '').trim()
  if (!clean) return { kind: 'invalid', reason: '查询串为空' }
  if (clean.startsWith('/') || clean.split('/').includes('..')) {
    return { kind: 'invalid', reason: `非法路径查询（禁止绝对路径或 ..）：${rawQuery}` }
  }

  const bugMatch = /^(?:(?:_backlog\/(?:_archived\/(?:fixed_bugs|suspended_bugs)|bugs)\/)?BUG-(\d{1,5})(?:-[^/\s]+\.md)?)$/i.exec(clean)
  if (bugMatch?.[1] !== undefined) {
    const bugNum = Number(bugMatch[1])
    return bugNum > 0 ? { kind: 'bug', bugNum } : { kind: 'invalid', reason: `BUG 编号必须大于 0：${rawQuery}` }
  }

  for (const issuePrefix of ['_backlog/_archived/settled_issues/', '_backlog/_archived/suspended_issues/', '_backlog/issues/']) {
    if (clean.startsWith(issuePrefix)) {
      const rest = clean.slice(issuePrefix.length)
      if (!rest || rest.includes('/')) return { kind: 'invalid', reason: `非法 Issue 路径：${rawQuery}` }
      return { kind: 'issue', stem: rest.replace(/\.md$/, '') }
    }
  }

  for (const resPrefix of ['_backlog/_archived/research/', '_backlog/research/']) {
    if (clean.startsWith(resPrefix)) {
      const rest = clean.slice(resPrefix.length)
      if (!rest) return { kind: 'invalid', reason: `研究题路径缺少 slug：${rawQuery}` }
      const slash = rest.indexOf('/')
      if (slash === -1) return { kind: 'research', slug: rest }
      const slug = rest.slice(0, slash)
      const subfile = rest.slice(slash + 1)
      return subfile ? { kind: 'research', slug, subfile } : { kind: 'research', slug }
    }
  }

  if (clean.includes('/')) {
    const slash = clean.indexOf('/')
    const slug = clean.slice(0, slash)
    const subfile = clean.slice(slash + 1)
    return subfile ? { kind: 'stemOrSlug', name: slug, subfile } : { kind: 'stemOrSlug', name: slug }
  }

  return { kind: 'stemOrSlug', name: clean.replace(/\.md$/, '') }
}

/** 严格解析 `pnpm backlog:history` CLI 参数（拒绝未知选项、空值、`=` 误写与 `..` 文件过滤）。 */
export function parseBacklogHistoryArgs(argv: readonly string[]): { ok: true; value: ParsedHistoryArgs } | { ok: false; error: string } {
  let list = false
  let json = false
  let help = false
  let pool: 'fixed_bugs' | 'settled_issues' | 'research' | undefined
  let file: string | undefined
  let query: string | undefined

  const readOptValue = (
    idx: number,
    flag: string,
    eqVal: string | undefined,
  ): { ok: true; val: string; nextIdx: number } | { ok: false; error: string } => {
    const val = eqVal !== undefined ? eqVal : argv[idx + 1]
    if (val === undefined || val.trim() === '' || (eqVal === undefined && val.startsWith('-'))) {
      return { ok: false, error: `backlog-history: ${flag} 缺少参数值` }
    }
    return { ok: true, val: val.trim(), nextIdx: eqVal !== undefined ? idx : idx + 1 }
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === undefined) continue
    if (arg === '--help' || arg === '-h') { help = true; continue }
    if (arg === '--list') { list = true; continue }
    if (arg === '--json') { json = true; continue }
    if (arg.startsWith('--list=') || arg.startsWith('--json=') || arg.startsWith('--help=')) {
      return { ok: false, error: `backlog-history: 布尔开关 ${arg.split('=')[0]} 不接受 '=' 赋值` }
    }
    if (arg === '--pool' || arg.startsWith('--pool=')) {
      const eqVal = arg.startsWith('--pool=') ? arg.slice('--pool='.length) : undefined
      const parsed = readOptValue(i, '--pool', eqVal)
      if (!parsed.ok) return parsed
      if (parsed.val !== 'fixed_bugs' && parsed.val !== 'settled_issues' && parsed.val !== 'research') {
        return { ok: false, error: `backlog-history: --pool 必须是 fixed_bugs | settled_issues | research（收到 ${JSON.stringify(parsed.val)}）` }
      }
      pool = parsed.val
      i = parsed.nextIdx
      continue
    }
    if (arg === '--file' || arg.startsWith('--file=')) {
      const eqVal = arg.startsWith('--file=') ? arg.slice('--file='.length) : undefined
      const parsed = readOptValue(i, '--file', eqVal)
      if (!parsed.ok) return parsed
      const norm = parsed.val.split('\\').join('/').replace(/^\.\//, '')
      if (norm.startsWith('/') || norm.split('/').includes('..')) {
        return { ok: false, error: `backlog-history: --file 路径非法（禁止绝对路径或 ..）：${parsed.val}` }
      }
      file = norm
      i = parsed.nextIdx
      continue
    }
    if (arg.startsWith('-')) {
      return { ok: false, error: `backlog-history: 未知参数 ${arg}（运行 --help 查看可用选项）` }
    }
    if (query !== undefined) {
      return { ok: false, error: `backlog-history: 多余位置参数 ${arg}（每次仅查询一条记录）` }
    }
    query = arg
  }

  if (help) return { ok: true, value: { help: true } }
  if (!list && query === undefined) {
    return {
      ok: false,
      error: '用法：pnpm backlog:history <BUG-NNN|stem|slug|路径> [--file <rel>] [--json] | --list [--pool ...]',
    }
  }
  if (list && query !== undefined) {
    return { ok: false, error: 'backlog-history: --list 不能与位置查询参数同时使用' }
  }
  return { ok: true, value: { help: false, list, json, pool, file, query } }
}
