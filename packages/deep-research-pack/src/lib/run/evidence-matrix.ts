/**
 * evidence-matrix.ts —— topics.md × evidence/*.md 的 Topic×Lens 覆盖矩阵与质量统计（纯函数）。
 *
 * 正本 Schema = content/templates/run/topics.md 与 content/templates/run/evidence-entry.md（8 字段 frontmatter）。
 * 不把 unreadable/invalid 证据卡静默折成 0：缺失、空与读取/解析失败在矩阵里显性计数。
 */
import type { ArtifactState, SourceRead } from './run-bundle.ts'
import { parseTopicsReport } from './topics-schema.ts'
import { maskMarkdownLines } from '../shared/markdown-mask.ts'
import { stripYamlScalarComment as stripInlineComment } from '../shared/text-fold.ts'

/** 校验 `publisher` 是否为合法注册域（`host.tld`；`localhost` 例外）。 */
export function isPublisherDomain(value: unknown): boolean {
  const v = typeof value === 'string' ? value.trim() : ''
  if (v === 'localhost') return true
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(v)
}

export type EvidenceTier = 'primary' | 'secondary' | 'tertiary' | 'weak' | 'unknown'
export type EvidenceQuality = 'A' | 'B' | 'C' | 'D' | 'unknown'

export interface TopicSpec {
  readonly id: string
  readonly title: string
  readonly scopeRole: string | null
  readonly lenses: readonly string[]
}

export interface EvidenceMeta {
  readonly file: string
  readonly title: string | null
  readonly sourceUrl: string | null
  readonly retrievedAt: string | null
  readonly quality: EvidenceQuality
  readonly foundBy: string | null
  readonly supports: readonly string[]
  readonly lens: string | null
  readonly sourceTier: EvidenceTier
  readonly publisher: string | null
}

export interface EvidenceMatrix {
  readonly state: 'ok' | 'partial' | 'unreadable' | 'absent'
  readonly topicsState: ArtifactState
  readonly evidenceState: SourceRead
  readonly topics: readonly TopicSpec[]
  readonly lenses: readonly string[]
  /** matrix[topicId][lensId] = matched valid card count */
  readonly cells: Readonly<Record<string, Readonly<Record<string, number>>>>
  /** matrix[topicId][lensId] = matched evidence metadata list for radar click drilldown */
  readonly cellCards?: Readonly<Record<string, Readonly<Record<string, readonly EvidenceMeta[]>>>>
  /** All parsed evidence cards in deterministic scan order. */
  readonly cards?: readonly EvidenceMeta[]
  readonly validCards: number
  readonly invalidCards: number
  readonly emptyCards: number
  readonly unreadableCards: number
  /** 「缺口卡」数量：显式记账的缺口，不冒充证据、不计入 byTier/cells/validCards。 */
  readonly gapCards: number
  readonly byTier: Readonly<Record<EvidenceTier, number>>
  readonly byQuality: Readonly<Record<EvidenceQuality, number>>
  readonly uniquePublishers: number
}

const GAP_CARD_RE = /(?:^|\n)#\s*缺口卡|本卡不承载任何结论/
const TOPIC_HEADING_RE = /^##\s+(T[A-Za-z0-9_-]+)\s*[:：]?\s*(.*)$/

/**
 * 缺口卡判定：`# 缺口卡` 标题或「本卡不承载任何结论」声明。
 * 缺口是显式记账，不是证据；矩阵/占比/步骤信号都必须排除（BUG-732）。
 * @param text - 证据卡全文（含 frontmatter）。
 * @returns 是否缺口卡。
 */
export function isGapCardText(text: string | null | undefined): boolean {
  if (typeof text !== 'string' || text === '') return false
  return GAP_CARD_RE.test(maskMarkdownLines(text).join('\n'))
}
const FRONTMATTER_BLOCK_RE = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/

function parseInlineArray(raw: string): readonly string[] {
  const trimmed = raw.trim()
  const inner = trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed
  if (inner.trim() === '') return []
  return [...new Set(inner.split(/[,，]/).map(item => stripInlineComment(item)).filter(Boolean))]
}

function normalizeTier(raw: string | undefined): EvidenceTier {
  const val = raw?.toLowerCase()
  if (val === 'primary' || val === 'secondary' || val === 'tertiary' || val === 'weak') return val
  return 'unknown'
}

function normalizeQuality(raw: string | undefined): EvidenceQuality {
  const val = raw?.toUpperCase()
  if (val === 'A' || val === 'B' || val === 'C' || val === 'D') return val
  return 'unknown'
}

/**
 * 解析 `topics.md` 的 topic 列表与各 topic 分配的 lenses。
 * 优先复用 `topics-schema.ts#parseTopicsReport` 单源解析标准 `## T<n>` 节；仅当存在非纯数字 ID
 * （如 `T_arch`）时补充读取，避免同一份 `topics.md` 双套口径漂移。
 * @param markdown - `topics.md` 全文。
 * @returns topic 规格数组。
 */
export function parseTopicsLenses(markdown: string | null | undefined): readonly TopicSpec[] {
  if (typeof markdown !== 'string' || markdown.trim() === '') return []
  const standard = parseTopicsReport(markdown).topics
  const out: TopicSpec[] = []
  const seen = new Set<string>()
  for (const topic of standard.values()) {
    seen.add(topic.id)
    out.push({
      id: topic.id,
      title: topic.title ?? '',
      scopeRole: topic.role !== '' ? topic.role : null,
      lenses: topic.lenses.map(lens => lens.toLowerCase()),
    })
  }
  // 兼容极少数非纯数字 topic ID（如 `## T_custom: ...`），保持不与标准 T<n> 重复。
  const lines = maskMarkdownLines(markdown.replace(/^\uFEFF/, ''))
  let current: { id: string; title: string; scopeRole: string | null; lenses: readonly string[] } | null = null
  const flush = (): void => {
    if (current !== null && !seen.has(current.id)) {
      seen.add(current.id)
      out.push(current)
    }
    current = null
  }
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    const heading = TOPIC_HEADING_RE.exec(trimmed)
    if (heading?.[1] !== undefined) {
      flush()
      const id = heading[1].trim()
      current = seen.has(id)
        ? null
        : { id, title: (heading[2] ?? '').trim(), scopeRole: null, lenses: [] }
      continue
    }
    if (current === null) continue
    const roleMatch = /^[-*+]\s*(?:\*\*|__)?scope_role(?:\*\*|__)?\s*[:：]\s*(.+)$/i.exec(trimmed)
    if (roleMatch?.[1] !== undefined) {
      current = { ...current, scopeRole: stripInlineComment(roleMatch[1]) || null }
      continue
    }
    const lensMatch = /^[-*+]\s*(?:\*\*|__)?lenses(?:\*\*|__)?\s*[:：]\s*(.+)$/i.exec(trimmed)
    if (lensMatch?.[1] !== undefined) {
      current = { ...current, lenses: parseInlineArray(lensMatch[1]).map(lens => lens.toLowerCase()) }
    }
  }
  flush()
  return out
}

/**
 * 解析单张 `evidence/*.md` 的 8 字段 YAML frontmatter。无完整 frontmatter 块返回 null。
 * @param filename - 证据文件名。
 * @param raw - Markdown 原文。
 * @returns 元数据或 null。
 */
export function parseEvidenceMeta(filename: string, raw: string | null | undefined): EvidenceMeta | null {
  if (typeof raw !== 'string') return null
  const match = FRONTMATTER_BLOCK_RE.exec(raw)
  if (match?.[1] === undefined) return null
  const fields: Record<string, string> = {}
  const supportsList: string[] = []
  let activeBlockList: 'supports' | null = null
  for (const line of match[1].split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    if (activeBlockList === 'supports' && /^\s*[-*]\s+(.+)$/.test(line)) {
      const itemMatch = /^\s*[-*]\s+(.+)$/.exec(line)
      if (itemMatch?.[1] !== undefined) {
        for (const item of parseInlineArray(itemMatch[1])) supportsList.push(item)
      }
      continue
    }
    const sep = trimmed.indexOf(':')
    if (sep <= 0) {
      activeBlockList = null
      continue
    }
    const key = trimmed.slice(0, sep).trim()
    const val = stripInlineComment(trimmed.slice(sep + 1))
    if (key !== '') fields[key] = val
    activeBlockList = key === 'supports' && val === '' ? 'supports' : null
  }
  const hasKnownKey = ['source_url', 'retrieved_at', 'quality', 'found_by', 'supports', 'lens', 'source_tier', 'publisher']
    .some(key => Object.hasOwn(fields, key))
  if (!hasKnownKey) return null
  const body = match[2] ?? ''
  const titleMatch = /^\s*#\s+(.+)$/m.exec(body)
  const supportsRaw = fields.supports
  const supports = [...new Set(supportsList.length > 0
    ? supportsList
    : (supportsRaw !== undefined && supportsRaw !== '' ? parseInlineArray(supportsRaw) : []))]
  const lens = fields.lens !== undefined && fields.lens !== '' ? fields.lens.toLowerCase() : null
  const publisher = fields.publisher !== undefined && fields.publisher !== '' ? fields.publisher.toLowerCase() : null
  return {
    file: filename,
    title: titleMatch?.[1]?.trim() || null,
    sourceUrl: fields.source_url !== undefined && fields.source_url !== '' ? fields.source_url : null,
    retrievedAt: fields.retrieved_at !== undefined && fields.retrieved_at !== '' ? fields.retrieved_at : null,
    quality: normalizeQuality(fields.quality),
    foundBy: fields.found_by !== undefined && fields.found_by !== '' ? fields.found_by : null,
    supports,
    lens,
    sourceTier: normalizeTier(fields.source_tier),
    publisher,
  }
}

export interface EvidenceCardSample {
  readonly name: string
  readonly state: ArtifactState
  readonly text: string | null
}

function hostOfUrl(url: string | null): string | null {
  if (url === null) return null
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').trim()
    return host === '' ? null : host
  } catch {
    return null
  }
}

/**
 * 汇总 Topic × Lens 覆盖矩阵与信源分层/质量等级分布（诚实降级）。
 */
export function foldEvidenceMatrix(input: {
  readonly topicsState: ArtifactState
  readonly topicsText: string | null
  readonly evidenceState: SourceRead
  readonly cards: readonly EvidenceCardSample[]
}): EvidenceMatrix {
  const topics = input.topicsState === 'ok' ? parseTopicsLenses(input.topicsText) : []
  const byTier: Record<EvidenceTier, number> = { primary: 0, secondary: 0, tertiary: 0, weak: 0, unknown: 0 }
  const byQuality: Record<EvidenceQuality, number> = { A: 0, B: 0, C: 0, D: 0, unknown: 0 }
  const publishers = new Set<string>()
  const lensSet = new Set<string>()
  for (const topic of topics) {
    for (const lens of topic.lenses) lensSet.add(lens)
  }

  let validCards = 0
  let invalidCards = 0
  let emptyCards = 0
  let unreadableCards = 0
  let gapCards = 0
  const metas: EvidenceMeta[] = []

  for (const card of input.cards) {
    if (card.state === 'unreadable') {
      unreadableCards += 1
      continue
    }
    if (card.state === 'empty') {
      emptyCards += 1
      continue
    }
    if (card.state === 'invalid') {
      invalidCards += 1
      continue
    }
    if (card.state !== 'ok' || card.text === null) continue
    const meta = parseEvidenceMeta(card.name, card.text)
    if (meta === null) {
      invalidCards += 1
      continue
    }
    if (isGapCardText(card.text)) {
      gapCards += 1
      continue
    }
    validCards += 1
    metas.push(meta)
    byTier[meta.sourceTier] += 1
    byQuality[meta.quality] += 1
    const pub = meta.publisher ?? hostOfUrl(meta.sourceUrl)
    if (pub !== null) publishers.add(pub)
    if (meta.lens !== null) lensSet.add(meta.lens)
  }

  const lenses = [...lensSet].sort()
  // BUG-1079：使用无原型字典，防止 supports: [toString/constructor/valueOf/__proto__] 污染全局内建对象或触发 list.push 崩溃。
  const cells = Object.create(null) as Record<string, Record<string, number>>
  const cellCards = Object.create(null) as Record<string, Record<string, EvidenceMeta[]>>
  for (const topic of topics) {
    const row = Object.create(null) as Record<string, number>
    const cardRow = Object.create(null) as Record<string, EvidenceMeta[]>
    for (const lens of lenses) {
      row[lens] = 0
      cardRow[lens] = []
    }
    cells[topic.id] = row
    cellCards[topic.id] = cardRow
  }
  for (const meta of metas) {
    if (meta.lens === null) continue
    for (const topicId of new Set(meta.supports)) {
      const row = Object.hasOwn(cells, topicId) ? cells[topicId] : undefined
      const cardRow = Object.hasOwn(cellCards, topicId) ? cellCards[topicId] : undefined
      if (row !== undefined) row[meta.lens] = (Object.hasOwn(row, meta.lens) ? (row[meta.lens] ?? 0) : 0) + 1
      if (cardRow !== undefined) {
        const list = Object.hasOwn(cardRow, meta.lens) ? cardRow[meta.lens] : undefined
        if (list !== undefined) list.push(meta)
        else cardRow[meta.lens] = [meta]
      }
    }
  }

  const state: EvidenceMatrix['state'] =
    input.evidenceState === 'unreadable' || input.topicsState === 'unreadable'
      ? (validCards > 0 || topics.length > 0 ? 'partial' : 'unreadable')
      : unreadableCards > 0 || invalidCards > 0 || emptyCards > 0 || input.topicsState === 'invalid' || input.topicsState === 'empty'
        ? 'partial'
        : input.evidenceState === 'absent' && input.topicsState === 'absent' && input.cards.length === 0
          ? 'absent'
          : 'ok'

  return {
    state,
    topicsState: input.topicsState,
    evidenceState: input.evidenceState,
    topics,
    lenses,
    cells,
    cellCards,
    cards: metas,
    validCards,
    invalidCards,
    emptyCards,
    unreadableCards,
    gapCards,
    byTier,
    byQuality,
    uniquePublishers: publishers.size,
  }
}

export interface SourceTierSegment {
  readonly tier: EvidenceTier
  readonly count: number
  readonly pct: number
}

export interface SourceTierBreakdown {
  readonly total: number
  readonly knownTotal: number
  readonly unknownCount: number
  readonly ungradedPct: number
  readonly primaryPct: number
  readonly segments: readonly SourceTierSegment[]
}

const KNOWN_TIER_ORDER = ['primary', 'secondary', 'tertiary', 'weak'] as const
const ALL_TIER_ORDER = ['primary', 'secondary', 'tertiary', 'weak', 'unknown'] as const

/**
 * 计算可视化信源含金量比例分布（将 unknown 纳入分母防止未分级卡片蒸发虚报一手占比，BUG-1097）。
 */
export function sourceTierBreakdownOf(byTier: Readonly<Record<EvidenceTier, number>>): SourceTierBreakdown {
  const knownTotal = KNOWN_TIER_ORDER.reduce((sum, tier) => sum + Math.max(0, byTier[tier]), 0)
  const unknownCount = Math.max(0, byTier.unknown)
  const total = knownTotal + unknownCount
  if (total === 0) return { total: 0, knownTotal: 0, unknownCount: 0, ungradedPct: 0, primaryPct: 0, segments: [] }
  const segments: SourceTierSegment[] = []
  for (const tier of ALL_TIER_ORDER) {
    const count = Math.max(0, byTier[tier])
    if (count === 0) continue
    segments.push({ tier, count, pct: Math.round((count / total) * 100) })
  }
  const primaryPct = Math.round((Math.max(0, byTier.primary) / total) * 100)
  const ungradedPct = Math.round((unknownCount / total) * 100)
  return { total, knownTotal, unknownCount, ungradedPct, primaryPct, segments }
}

const CANONICAL_LENS_ALIASES: Readonly<Record<string, string>> = {
  official: 'official',
  官方口径: 'official',
  academic: 'academic',
  学术与方法: 'academic',
  adversarial: 'adversarial',
  反例与证伪: 'adversarial',
  quant: 'quant',
  quantitative: 'quant',
  数字与口径: 'quant',
  practitioner: 'practitioner',
  一线实践: 'practitioner',
  historical: 'historical',
  时间与演化: 'historical',
  structural: 'structural',
  结构与格局: 'structural',
  regulatory: 'regulatory',
  监管与合规: 'regulatory',
}

function canonicalizeLens(raw: string): string {
  const trimmed = stripInlineComment(raw).trim()
  if (trimmed === '') return ''
  const unquoted = trimmed.replace(/^[`*_]+|[`*_]+$/g, '').trim()
  const core = unquoted.replace(/\s*[（(][^）)]*[）)]\s*$/, '').trim()
  if (core === '') return ''
  const normalized = core.toLowerCase()
  return CANONICAL_LENS_ALIASES[normalized] ?? CANONICAL_LENS_ALIASES[core] ?? normalized
}

export interface RunLensesResolution {
  readonly state: 'ok' | 'absent' | 'unreadable' | 'fallback_question'
  readonly source: 'topics' | 'question' | 'none'
  readonly lenses: readonly string[]
}

const QUESTION_LENS_LINE_RE = /^[-*+]\s*(?:\*\*|__)?(?:本次视角|分析视角|视角|lenses|analytical\s+lenses)(?:\*\*|__)?\s*[:：]\s*(.+)$/i

/**
 * 解析当前运行的分析视角列表（topics.md 优先，缺席时回退 question.md `- 本次视角:`；
 * topics.md 不可读时 fail-loud 返回 unreadable 而不静默降级）。
 */
export function resolveRunLenses(input: {
  readonly topicsState: ArtifactState
  readonly topicsText: string | null | undefined
  readonly questionState?: ArtifactState
  readonly questionText?: string | null | undefined
}): RunLensesResolution {
  if (input.topicsState === 'unreadable' || input.topicsState === 'invalid') {
    return { state: 'unreadable', source: 'none', lenses: [] }
  }
  const seen = new Set<string>()
  const pushUnique = (target: string[], raw: string): void => {
    const id = canonicalizeLens(raw)
    if (id !== '' && !seen.has(id)) {
      seen.add(id)
      target.push(id)
    }
  }
  if (input.topicsState === 'ok') {
    const lenses: string[] = []
    for (const topic of parseTopicsLenses(input.topicsText)) {
      for (const lens of topic.lenses) pushUnique(lenses, lens)
    }
    if (lenses.length > 0) return { state: 'ok', source: 'topics', lenses }
  }
  if (input.questionState !== 'unreadable' && input.questionState !== 'invalid' && typeof input.questionText === 'string' && input.questionText.trim() !== '') {
    const lenses: string[] = []
    for (const line of maskMarkdownLines(input.questionText.replace(/^\uFEFF/, ''))) {
      const m = QUESTION_LENS_LINE_RE.exec(line.trim())
      if (m?.[1] === undefined) continue
      const parts = m[1].split(/[、/]/).flatMap(seg => parseInlineArray(seg))
      for (const item of parts) pushUnique(lenses, item)
    }
    if (lenses.length > 0) return { state: 'fallback_question', source: 'question', lenses }
  }
  return { state: 'absent', source: 'none', lenses: [] }
}

/**
 * 证据卡 `source_url` 归一化键（去首尾空白、去 `#fragment`、去尾斜杠、转小写）：
 * 供跨卡 URL 去重与覆盖表计数单源共用。
 */
export function normalizeEvidenceSourceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (trimmed === '') return ''
  return (trimmed.split('#')[0] ?? '').replace(/\/+$/, '').toLowerCase()
}

const PUBLISHER_DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i

/**
 * 从 `source_url` 确定性推导证据卡 `publisher` 注册域（零猜测）：
 * `file://` → `'localhost'`；`http(s)://` → 去 `www.` 的小写主机名（校验 `host.tld` 或 `localhost`）。
 */
export function derivePublisherDomain(sourceUrl: string): string | null {
  const trimmed = sourceUrl.trim()
  if (trimmed === '') return null
  if (trimmed.startsWith('file://')) return 'localhost'
  if (!/^https?:\/\//i.test(trimmed)) return null
  try {
    const host = new URL(trimmed).hostname.replace(/^www\./i, '').toLowerCase()
    if (host === 'localhost' || PUBLISHER_DOMAIN_RE.test(host)) return host
    return null
  } catch {
    return null
  }
}

export interface EvidenceCardMarkdownInput {
  readonly title: string
  readonly sourceUrl: string
  readonly sourceTier: 'primary' | 'secondary' | 'tertiary' | 'weak'
  readonly publisher: string
  readonly retrievedAt: string
  readonly quality: 'A' | 'B' | 'C' | 'D'
  readonly foundBy: string
  readonly supports: readonly string[]
  readonly lens: string
  readonly quotes: readonly string[]
  readonly analysis: string
  readonly questionList?: string
}

export const SINGLE_LINE_CONTROL_RE = /[\r\n\0\u0085\u2028\u2029]/
export const YAML_UNSAFE_SCALAR_HEAD_RE = /^(?:-\s|:|\[|\{|>|\||'|")/

function assertSingleLineScalar(label: string, value: string): string {
  if (SINGLE_LINE_CONTROL_RE.test(value)) {
    throw new Error(`evidence card ${label} must be a single-line scalar without newline or control characters`)
  }
  return value.trim()
}

function assertYamlSafeFoundBy(value: string): string {
  const trimmed = assertSingleLineScalar('found_by', value)
  if (trimmed === '' || trimmed.includes('#') || YAML_UNSAFE_SCALAR_HEAD_RE.test(trimmed)) {
    throw new Error(`evidence card found_by contains YAML-unsafe characters: ${trimmed}`)
  }
  return trimmed
}

function formatCardFrontmatterLines(fields: {
  readonly sourceUrl: string
  readonly sourceTier: 'primary' | 'secondary' | 'tertiary' | 'weak'
  readonly publisher: string
  readonly retrievedAt: string
  readonly quality: 'A' | 'B' | 'C' | 'D'
  readonly foundBy: string
  readonly supports: readonly string[]
  readonly lens: string
}): string[] {
  const supportsField = fields.supports.length === 1
    ? (fields.supports[0] ?? '')
    : `[${fields.supports.join(', ')}]`
  return [
    '---',
    `source_url: ${fields.sourceUrl}`,
    `source_tier: ${fields.sourceTier}`,
    `publisher: ${fields.publisher}`,
    `retrieved_at: ${fields.retrievedAt}`,
    `quality: ${fields.quality}`,
    `found_by: ${fields.foundBy}`,
    `supports: ${supportsField}`,
    `lens: ${fields.lens}`,
    '---',
  ]
}

function prepareCardEnvelope(input: {
  readonly title: string
  readonly sourceUrl: string
  readonly sourceTier: 'primary' | 'secondary' | 'tertiary' | 'weak'
  readonly publisher: string
  readonly retrievedAt: string
  readonly quality: 'A' | 'B' | 'C' | 'D'
  readonly foundBy: string
  readonly supports: readonly string[]
  readonly lens: string
  readonly analysis: string
  readonly questionList?: string
}): {
  readonly title: string
  readonly frontmatterLines: string[]
  readonly normalizedAnalysis: string
  readonly questionList: string
} {
  const title = assertSingleLineScalar('title', input.title)
  const sourceUrl = assertSingleLineScalar('source_url', input.sourceUrl)
  const publisher = assertSingleLineScalar('publisher', input.publisher)
  const retrievedAt = assertSingleLineScalar('retrieved_at', input.retrievedAt)
  const foundBy = assertYamlSafeFoundBy(input.foundBy)
  const lens = assertSingleLineScalar('lens', input.lens)
  const supports = input.supports.map((item, idx) => assertSingleLineScalar(`supports[${idx}]`, item))
  return {
    title,
    frontmatterLines: formatCardFrontmatterLines({
      sourceUrl,
      sourceTier: input.sourceTier,
      publisher,
      retrievedAt,
      quality: input.quality,
      foundBy,
      supports,
      lens,
    }),
    normalizedAnalysis: input.analysis.replace(/\r\n/g, '\n').trim(),
    questionList: input.questionList?.replace(/\r\n/g, '\n').trim() ?? '',
  }
}

/**
 * 渲染符合八字段 YAML frontmatter 契约的证据卡 Markdown。
 * `## 原文摘录` 每行强制以 `> ` 开头；`## 解读` 保持自由散文，不造伪字段。
 */
export function formatEvidenceCardMarkdown(input: EvidenceCardMarkdownInput): string {
  const env = prepareCardEnvelope(input)
  if (/^#{1,3}\s*原文摘录(?:\s|$|[:：])/m.test(env.normalizedAnalysis)) {
    throw new Error('evidence card analysis must not contain ## 原文摘录 heading')
  }
  const quoteLines = input.quotes.flatMap(entry => entry
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(line => line.trim().replace(/^(?:>\s*)+/, ''))
    .filter(Boolean)
    .map(line => `> ${line}`))
  const lines = [
    ...env.frontmatterLines,
    '',
    `# ${env.title}`,
    '',
    '## 原文摘录',
    ...quoteLines,
    '',
    '## 解读',
    env.normalizedAnalysis,
  ]
  if (env.questionList !== '') lines.push('', '## Question List', env.questionList)
  return `${lines.join('\n')}\n`
}

export interface GapCardMarkdownInput {
  readonly title: string
  readonly sourceUrl?: string
  readonly sourceTier: 'primary' | 'secondary' | 'tertiary' | 'weak'
  readonly publisher?: string
  readonly retrievedAt: string
  readonly quality: 'A' | 'B' | 'C' | 'D'
  readonly foundBy: string
  readonly supports: readonly string[]
  readonly lens: string
  readonly analysis: string
  readonly questionList?: string
}

/**
 * 渲染显式缺口卡 Markdown（满足 `isGapCardText` 与 `parseEvidenceMeta`，不冒充证据）。
 */
export function formatGapCardMarkdown(input: GapCardMarkdownInput): string {
  const env = prepareCardEnvelope({
    ...input,
    sourceUrl: (input.sourceUrl?.trim() ?? '') === '' ? 'none' : (input.sourceUrl ?? 'none'),
    publisher: (input.publisher?.trim() ?? '') === '' ? 'none' : (input.publisher ?? 'none'),
  })
  const lines = [
    ...env.frontmatterLines,
    '',
    `# 缺口卡：${env.title}`,
    '',
    '本卡不承载任何结论（显式缺口记录）。',
    '',
    '## 已尝试检索与缺口说明',
    env.normalizedAnalysis,
  ]
  if (env.questionList !== '') lines.push('', '## Question List', env.questionList)
  return `${lines.join('\n')}\n`
}
