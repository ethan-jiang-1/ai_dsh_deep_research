// session-title-fallback.ts — BUG-514 下游无「未命名」兜底标题派生与冷态和解纯函数。
// Host 半插件在启动冷对账与活会话 turn/end 兜底时共享；零运行时 @deepseek-ai/* 依赖。
import { durableAgentPresetOf } from './lib/events/journal-wire.ts'

import { isRecord } from './lib/shared/text-fold.ts'

export interface SessionHeaderLike {
  readonly id: string
  readonly createdAt: number
  readonly cwd?: string
  readonly agentPreset?: string
  readonly parentSession?: string
  readonly origin?: 'subagent' | 'side' | 'rewind'
  readonly isSeeded?: boolean
}

/**
 * 判定会话头是否属于非顶层会话（无 cwd、subagent、side 或无 rewind/isSeeded 标记的历史子代理）。
 * 注意：DSH 0.3.0 中 `origin: 'rewind'` 与历史普通 fork 会保留 `parentSession`，不得仅凭 `parentSession` 误杀。
 */
export function isNonTopLevelHeader(header: SessionHeaderLike): boolean {
  if (!header.cwd) return true
  if (header.origin === 'subagent' || header.origin === 'side') return true
  if (header.parentSession !== undefined && header.origin !== 'rewind' && header.isSeeded !== true) return true
  return false
}

export interface SessionEventLike {
  readonly type: string
  readonly seq?: number
  readonly time?: number
  readonly surfaceOp?: unknown
  readonly data?: unknown
}

export interface SessionListMetadataLike {
  readonly blank?: boolean
  readonly lastPromptAt?: number | null
}

export interface ProjectionSnapshotLike {
  readonly asOfSeq: number
  readonly values: Readonly<Record<string, unknown>> & {
    readonly title?: unknown
    readonly agentPreset?: unknown
    readonly researchRun?: { readonly slug?: unknown } | null
    readonly sessionListMetadata?: SessionListMetadataLike
  }
}

export interface ColdSessionSummary {
  readonly sessionId: string
  readonly updatedAt: number
  readonly agentAvailable: false
  readonly formatStatus?: 'current' | 'migration-required'
  readonly running: false
  readonly blank: boolean
  readonly cwd?: string
  readonly parentSessionId?: string
  readonly origin?: 'subagent' | 'side' | 'rewind'
  readonly projections: {
    readonly kind: 'cached'
    readonly asOfSeq: number
    readonly values: Readonly<Record<string, unknown>>
  }
}

const DEFAULT_PRESET_LABEL = '研究会话'
const MAX_FALLBACK_TITLE_CHARS = 40
const PLACEHOLDER_COACH_TITLES = new Set(['方法编辑', 'method editor'])

export interface DeriveFallbackTitleOptions {
  readonly presetLabels?: Readonly<Record<string, string>>
}

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

const SYSTEM_TEXT_PREFIX_RE = new RegExp(
  '^(?:<system-reminder>|<system_notice>|<goal_|Team message from '
  + '|Background subagent |Agent [^\\n:]+ sent a message:|Time sampled while preparing )',
)
const INLINE_SYSTEM_TAG_RE = /<(?:system-reminder|system_notice|goal_round)>[\s\S]*?<\/(?:system-reminder|system_notice|goal_round)>/gi
const MARKDOWN_HEADING_RE = /^#{1,6}\s+/
const DRAFT_TEMPLATE_PREFIX_RES: readonly RegExp[] = [
  /^\[Research Lens\][^:]*:\s*/,
  /^【研究视角】[^：:]*[：:]\s*/,
  /^Please apply the "[^"]+" \([^)]+\) research lens to investigate:\s*/,
  /^请结合「[^」]+」(?:（[^）]+）)?研究透镜协助深度调研[：:]\s*/,
  /^\[Research Method\][^:]*:\s*/,
  /^【(?:采用方法|研究方法)】[^：:]*[：:]\s*/,
]

const UNUSABLE_SESSION_TITLES = new Set([
  '未命名',
  'untitled',
  '新研究',
  'new research',
  '未命名研究',
  'untitled research',
])

function cleanMessageTextForTitle(raw: string): string {
  let cur = normalizeText(raw.replace(INLINE_SYSTEM_TAG_RE, ' '))
  for (let pass = 0; pass < 4; pass += 1) {
    const before = cur
    cur = cur.replace(MARKDOWN_HEADING_RE, '')
    for (const prefixRe of DRAFT_TEMPLATE_PREFIX_RES) cur = cur.replace(prefixRe, '')
    cur = normalizeText(cur)
    if (cur === before) break
  }
  return cur
}

function isNonUserMessageSource(source: unknown): boolean {
  if (!isRecord(source)) return false
  return typeof source.kind === 'string' && source.kind !== 'user'
}

function isNonSystemText(text: string): boolean {
  return text.length > 0 && !SYSTEM_TEXT_PREFIX_RE.test(text)
}

export function isPlaceholderCoachTitle(candidate: string | undefined): boolean {
  if (!candidate) return false
  return PLACEHOLDER_COACH_TITLES.has(normalizeText(candidate).toLowerCase())
}

function extractGoalObjectiveTitle(data: unknown): string | undefined {
  if (!isRecord(data) || !isRecord(data.goal) || typeof data.goal.objective !== 'string') return undefined
  const objective = normalizeText(data.goal.objective)
  if (objective.length === 0) return undefined
  const quoted = /「([^」]{4,})」/.exec(objective)
  if (quoted?.[1] !== undefined) {
    const inner = normalizeText(quoted[1])
    if (inner.length > 0) return inner
  }
  return objective
}

export function isResearchRunActiveInEvents(
  header: SessionHeaderLike,
  events: readonly SessionEventLike[],
): boolean {
  if (durableAgentPresetOf(events, header) === 'lead') return true
  for (const event of events) {
    if (event.type === 'goal/change') return true
    if (event.type === 'tool/call' && isRecord(event.data)) {
      const name = event.data.name
      if (name === 'spawn_teammate' || name === 'subagent' || name === 'present') return true
    }
  }
  return false
}

function extractTextFromContent(content: unknown): string | undefined {
  if (typeof content === 'string') {
    const rawTrimmed = normalizeText(content)
    if (!isNonSystemText(rawTrimmed)) {
      const cleaned = cleanMessageTextForTitle(content)
      return isNonSystemText(cleaned) && isUsableTitle(cleaned) ? cleaned : undefined
    }
    const cleaned = cleanMessageTextForTitle(content)
    return cleaned.length > 0 ? cleaned : undefined
  }
  if (!Array.isArray(content)) return undefined
  let sawFirstText = false
  const parts: string[] = []
  for (const block of content) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue
    const rawTrimmed = normalizeText(block.text)
    if (!sawFirstText && rawTrimmed.length > 0) {
      sawFirstText = true
      if (SYSTEM_TEXT_PREFIX_RE.test(rawTrimmed)) {
        const cleanedFirst = cleanMessageTextForTitle(block.text)
        if (!isNonSystemText(cleanedFirst)) return undefined
      }
    }
    const cleaned = cleanMessageTextForTitle(block.text)
    if (isNonSystemText(cleaned)) {
      parts.push(cleaned)
    }
  }
  if (parts.length === 0) return undefined
  const joined = normalizeText(parts.join(' '))
  return joined.length > 0 ? joined : undefined
}

function extractInboxText(data: unknown): string | undefined {
  if (!isRecord(data) || !Array.isArray(data.inserted)) return undefined
  for (const item of data.inserted) {
    if (!isRecord(item) || isNonUserMessageSource(item.source)) continue
    const fromContent = extractTextFromContent(item.content)
    if (fromContent) return fromContent
    if (typeof item.text === 'string') {
      const cleaned = cleanMessageTextForTitle(item.text)
      if (isNonSystemText(cleaned)) return cleaned
    }
  }
  return undefined
}

function extractAssistantText(data: unknown): string | undefined {
  if (!isRecord(data)) return undefined
  if (isRecord(data.message)) {
    const fromMessage = extractTextFromContent(data.message.content)
    if (fromMessage) return fromMessage
  }
  return extractTextFromContent(data.content)
}

function truncateTitle(raw: string): string {
  const normalized = normalizeText(raw)
  const chars = Array.from(normalized)
  if (chars.length <= MAX_FALLBACK_TITLE_CHARS) return normalized
  return `${chars.slice(0, MAX_FALLBACK_TITLE_CHARS - 1).join('').trimEnd()}…`
}

function pathBasename(rawPath: string | undefined): string {
  if (!rawPath) return ''
  const parts = rawPath.split(/[/\\]+/).filter(part => part.length > 0)
  return parts[parts.length - 1] ?? ''
}

function buildPresetTitle(
  header: SessionHeaderLike,
  events: readonly SessionEventLike[],
  options?: DeriveFallbackTitleOptions,
): string {
  const presetId = (durableAgentPresetOf(events, header) ?? '').trim()
  const presetLabel = (presetId !== '' && options?.presetLabels?.[presetId])
    || (presetId !== '' ? presetId : DEFAULT_PRESET_LABEL)
  const workspaceName = pathBasename(header.cwd)
  return workspaceName.length > 0 ? `${presetLabel} · ${workspaceName}` : presetLabel
}

function isUsableTitle(candidate: string | undefined): candidate is string {
  if (!candidate) return false
  const trimmed = normalizeText(candidate)
  if (trimmed.length === 0) return false
  return !UNUSABLE_SESSION_TITLES.has(trimmed.toLowerCase())
}

/**
 * 为冷会话或缺失标题的活会话派生确定性、可读且绝不为「未命名」的标题。
 * 优先级：`goal/change` 课题名 → `user/message` → `agent/inbox/spliced` → `assistant/message` → preset + 工作区目录名。
 */
export function deriveFallbackSessionTitle(
  header: SessionHeaderLike,
  events: readonly SessionEventLike[],
  options?: DeriveFallbackTitleOptions,
): string {
  let firstUser: string | undefined
  let firstInbox: string | undefined
  let firstAssistant: string | undefined
  let latestGoalTitle: string | undefined

  for (const event of events) {
    if (event.type === 'goal/change') {
      const goalTitle = extractGoalObjectiveTitle(event.data)
      if (isUsableTitle(goalTitle) && !isPlaceholderCoachTitle(goalTitle)) latestGoalTitle = goalTitle
    } else if (event.type === 'user/message' && firstUser === undefined) {
      if (isRecord(event.data) && isNonUserMessageSource(event.data.source)) continue
      const text = isRecord(event.data) ? extractTextFromContent(event.data.content) : undefined
      if (isUsableTitle(text) && !isPlaceholderCoachTitle(text)) firstUser = text
    } else if (event.type === 'agent/inbox/spliced' && firstInbox === undefined) {
      const text = extractInboxText(event.data)
      if (isUsableTitle(text) && !isPlaceholderCoachTitle(text)) firstInbox = text
    } else if (event.type === 'assistant/message' && firstAssistant === undefined) {
      const text = extractAssistantText(event.data)
      if (isUsableTitle(text) && !isPlaceholderCoachTitle(text)) firstAssistant = text
    }
  }

  if (isUsableTitle(latestGoalTitle)) return truncateTitle(latestGoalTitle)
  if (isUsableTitle(firstUser)) return truncateTitle(firstUser)
  if (isUsableTitle(firstInbox)) return truncateTitle(firstInbox)
  if (isUsableTitle(firstAssistant)) return truncateTitle(firstAssistant)
  return buildPresetTitle(header, events, options)
}

/**
 * 判定一个冷会话在缓存重建后是否需要补充持久化 `session/title`。
 * 仅处理顶层、有 `cwd`、非空（`blank === false`）且当前无可用 `title` 的会话
 * （或占位「方法编辑」标题却已切为 Lead / 绑定研究 run 的会话）；
 * 零回合空壳（`blank === true`）与 subagent 会话绝不误触发 rename。
 */
export function shouldRenameColdUntitled(
  header: SessionHeaderLike,
  snapshot: ProjectionSnapshotLike | undefined,
): boolean {
  if (isNonTopLevelHeader(header)) {
    return false
  }
  if (!snapshot || snapshot.values.sessionListMetadata?.blank !== false) {
    return false
  }
  const rawTitle = snapshot.values.title
  if (typeof rawTitle !== 'string' || !isUsableTitle(rawTitle)) return true
  if (isPlaceholderCoachTitle(rawTitle)) {
    const slug = snapshot.values.researchRun?.slug
    const isResearch = (typeof slug === 'string' && slug.length > 0) || snapshot.values.agentPreset === 'lead'
    return isResearch
  }
  return false
}

/**
 * 基于已恢复/重命名后的 projection snapshot 构造 `api-session/added` 事件载荷，
 * 供前端 `ClientSessions` 无刷新立即覆盖缺省冷态卡片。
 */
export function buildColdSessionSummary(
  header: SessionHeaderLike,
  formatStatus: 'current' | 'migration-required' | undefined,
  snapshot: ProjectionSnapshotLike,
): ColdSessionSummary {
  const meta = snapshot.values.sessionListMetadata
  const lastPromptAt = typeof meta?.lastPromptAt === 'number' ? meta.lastPromptAt : 0
  return {
    sessionId: header.id,
    updatedAt: Math.max(header.createdAt, lastPromptAt),
    agentAvailable: false,
    ...(formatStatus !== undefined ? { formatStatus } : {}),
    running: false,
    blank: meta?.blank ?? false,
    ...(header.cwd ? { cwd: header.cwd } : {}),
    ...(header.parentSession ? { parentSessionId: header.parentSession } : {}),
    ...(header.origin ? { origin: header.origin } : {}),
    projections: {
      kind: 'cached',
      asOfSeq: snapshot.asOfSeq,
      values: snapshot.values,
    },
  }
}
