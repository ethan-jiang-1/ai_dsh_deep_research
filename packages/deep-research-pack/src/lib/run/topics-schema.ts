/**
 * topics-schema.ts — `topics.md` 结构化字段与依赖图纯无 IO 校验核（零 `node:*`）。
 *
 * 单源校验逻辑同时服务运行期写后纠偏（`[guard:topics-format]`）与离线门禁。
 */
import { maskMarkdownLines } from '../shared/markdown-mask.ts'
import { stripBom } from '../shared/text-fold.ts'

export const GAP_STATES = Object.freeze(['supported', 'needs_search', 'contradicted', 'insufficient'])
export const SCOPE_ROLES = Object.freeze(['primary', 'synthesis', 'comparison', 'supporting'])
/** 真实 lens id（正本 = content/lenses/*.md 的 `id:`；template-contract 对账）。 */
export const LENS_IDS = Object.freeze([
  'academic',
  'adversarial',
  'historical',
  'official',
  'practitioner',
  'quant',
  'regulatory',
  'structural',
])
export const MUST_ANSWER_MIN = 2
export const MUST_ANSWER_MAX = 5

export interface TopicState {
  id: string
  title?: string
  role: string
  lenses: string[]
  dependsOn: string[]
  mustAnswer: string[]
}

/** `lenses` 行读取结果：matched = 看起来是 lens 行；ok = 可解析。 */
export interface LensDeclaration {
  matched: boolean
  ok: boolean
  ids: string[]
}

const scalarTextOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

export const scalarOf = (value: unknown): string => scalarTextOf(value).trim().replace(/^['"]|['"]$/g, '')

/** 列表值切分（lens / 内联 must_answer 共用）：半角/全角逗号与顿号；去反引号/强调与空项。 */
const splitListItems = (raw: unknown): string[] => scalarTextOf(raw)
  .split(/[,，、]/)
  .map(item => item.replace(/`/g, '').replace(/\*\*/g, '').trim())
  .filter(Boolean)

/** `[a, b]` / `a, b` / `无` / `[]` → 字符串数组。 */
export function listOf(raw: unknown): string[] {
  const value = scalarOf(raw)
  if (value === '' || value === '无' || value === '[]') return []
  return splitListItems(value.replace(/^\[|\]$/g, '')).map(x => scalarOf(x)).filter(Boolean)
}

const isTopField = (line: string): boolean => /^\s*-\s*[A-Za-z_\u4e00-\u9fff]+\s*[:：]/.test(line)

/**
 * `lenses` 行文法（**唯一正本**，BUG-428）。
 */
export function lensDeclarationOf(line: unknown): LensDeclaration {
  const match = /^\s*[-*+]\s*(?:\*\*|__)?lenses(?:\*\*|__)?\s*[:：]\s*(.*)$/i.exec(scalarTextOf(line))
  if (match === null) return { matched: false, ok: false, ids: [] }
  const raw = (match[1] ?? '').trim()
  if (raw.startsWith('[') || raw.endsWith(']')) {
    const inner = /^\[(.*)\]$/.exec(raw)
    if (inner === null) return { matched: true, ok: false, ids: [] }
    return { matched: true, ok: true, ids: [...new Set(splitListItems(inner[1] ?? ''))] }
  }
  const ids = [...new Set(splitListItems(raw))]
  return { matched: true, ok: ids.length > 0, ids }
}

/**
 * `depends_on` 值文法（BUG-429）：剥括注/强调后按逗号与空白切；`无`/`none`/`—` = 空依赖。
 */
export function dependsOnValueOf(raw: unknown): string[] {
  const stripped = scalarTextOf(raw)
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/[`*]/g, ' ')
  const items = stripped.split(/[,，、;；\s]+/).map(item => item.trim()).filter(Boolean)
  const ids = items.filter(item => !/^(无|none|n\/a|—|–|-)$/i.test(item))
  return [...new Set(ids)]
}

/**
 * 单源校验证据卡 `lens` 是否落在 `supports` 指向的 topic 声明集合（取并集、忽略大小写）。
 * 当 `supports` 未声明有效 `lenses` 时回退 `fallbackLenses`（整份 topics.md 的并集）。
 * @returns 越界则返回 `{ lens, allowed, scopeLabel }`，合法或无约束返回 `null`。
 */
export function lensScopeIssueOf(
  topics: ReadonlyMap<string, Pick<TopicState, 'lenses'>>,
  supportedTopicIds: readonly string[],
  lens: string,
  fallbackLenses: readonly string[] = [],
): { readonly lens: string; readonly allowed: readonly string[]; readonly scopeLabel: string } | null {
  const normalizedLens = lens.trim().toLowerCase()
  if (normalizedLens === '') return null
  const scoped = new Set<string>()
  for (const topicId of supportedTopicIds) {
    const topic = topics.get(topicId)
    if (topic === undefined) continue
    for (const item of topic.lenses) {
      const normalized = item.trim().toLowerCase()
      if (normalized !== '') scoped.add(normalized)
    }
  }
  const allowed = scoped.size > 0
    ? [...scoped]
    : [...new Set(fallbackLenses.map(item => item.trim().toLowerCase()).filter(Boolean))]
  if (allowed.length === 0 || allowed.includes(normalizedLens)) return null
  return {
    lens: normalizedLens,
    allowed,
    scopeLabel: scoped.size > 0 ? `supports(${supportedTopicIds.join(',')})` : 'topics.md',
  }
}

/** `topics.md` → `{ topics, duplicates, issues, lensUnparsable }`。 */
export function parseTopicsReport(text: string): {
  topics: Map<string, TopicState>
  duplicates: string[]
  issues: string[]
  lensUnparsable: string[]
} {
  const topics = new Map<string, TopicState>()
  const duplicates: string[] = []
  let cur: TopicState | null = null
  let inMustAnswer = false
  const lensUnparsable: string[] = []
  for (const line of maskMarkdownLines(stripBom(text))) {
    const h = /^##\s+(T\d+)\b(?:\s*[:：—–-]\s*|\s+)?(.*)$/.exec(line)
    if (h !== null) {
      const topicId = h[1] ?? ''
      const title = (h[2] ?? '').trim()
      cur = { id: topicId, ...(title !== '' ? { title } : {}), role: '', lenses: [], dependsOn: [], mustAnswer: [] }
      if (topics.has(topicId)) duplicates.push(topicId)
      else topics.set(topicId, cur)
      inMustAnswer = false
      continue
    }
    if (/^##\s+/.test(line)) {
      cur = null
      continue
    }
    if (cur === null) continue
    const must = /^\s*[-*+]\s*must_answer\s*[:：]\s*(.*)$/i.exec(line)
    if (must !== null) {
      inMustAnswer = true
      cur.mustAnswer = listOf(must[1] ?? '')
      continue
    }
    if (inMustAnswer && isTopField(line)) inMustAnswer = false
    if (inMustAnswer && /^\s{2,}-\s+(.+)$/.test(line)) {
      cur.mustAnswer.push(scalarOf(line.replace(/^\s{2,}-\s+/, '')))
      continue
    }
    const role = /^\s*[-*+]\s*(?:\*\*|__)?scope_role(?:\*\*|__)?\s*[:：]\s*(\S+)/i.exec(line)
    if (role !== null) cur.role = scalarOf(role[1] ?? '')
    const lens = lensDeclarationOf(line)
    if (lens.matched) {
      if (lens.ok) cur.lenses = lens.ids
      else lensUnparsable.push(line.trim())
    }
    const deps = /^\s*[-*+]\s*depends_on\s*[:：]\s*(.*)$/i.exec(line)
    if (deps !== null) cur.dependsOn = dependsOnValueOf(deps[1] ?? '')
  }
  const issues: string[] = []
  for (const dup of duplicates) issues.push(`topics.md 重复 T#：${dup}（后出现的节覆盖了前一个）`)
  const ids = new Set(topics.keys())
  for (const [id, topic] of topics) {
    if (topic.mustAnswer.length < MUST_ANSWER_MIN || topic.mustAnswer.length > MUST_ANSWER_MAX) {
      issues.push(`${id} 的 must_answer 数量 ${topic.mustAnswer.length} ∉ [${MUST_ANSWER_MIN}, ${MUST_ANSWER_MAX}]`)
    }
    if (topic.role === '') {
      issues.push(`${id} 缺 scope_role（合法 = ${SCOPE_ROLES.join('/')}；缺省不得当成「无需覆盖」）`)
    } else if (!SCOPE_ROLES.includes(topic.role)) {
      issues.push(`${id} 的 scope_role「${topic.role}」不在闭集（合法 = ${SCOPE_ROLES.join('/')}）`)
    }
    for (const lens of topic.lenses) {
      if (!LENS_IDS.includes(lens)) issues.push(`${id} 的 lenses「${lens}」不是真实 lens id（${LENS_IDS.join('/')}）`)
    }
    for (const dep of topic.dependsOn) {
      if (dep === id) issues.push(`${id} 的 depends_on 指向自身`)
      else if (!ids.has(dep)) issues.push(`${id} 的 depends_on「${dep}」不存在`)
    }
  }
  const color = new Map<string, number>()
  const visit = (id: string, stack: string[]): void => {
    color.set(id, 1)
    for (const dep of topics.get(id)?.dependsOn ?? []) {
      if (!topics.has(dep)) continue
      if (color.get(dep) === 1) issues.push(`topics depends_on 成环：${[...stack, dep].join(' → ')}`)
      else if (!color.has(dep)) visit(dep, [...stack, dep])
    }
    color.set(id, 2)
  }
  for (const rawLine of lensUnparsable) issues.push(`topics.md 无法解析 lenses 行：${rawLine}`)
  for (const id of ids) if (!color.has(id)) visit(id, [id])
  return { topics, duplicates, issues, lensUnparsable }
}

/** 兼容包装：topics.md → Map<T#, TopicState>。 */
export function parseTopicsOf(text: string): Map<string, TopicState> {
  return parseTopicsReport(text).topics
}
