// session-title-fallback.ts — BUG-514 下游无「未命名」兜底标题派生与冷态和解纯函数。
// Host 半插件在启动冷对账与活会话 turn/end 兜底时共享；零运行时 @deepseek-ai/* 依赖。

export interface SessionHeaderLike {
  readonly id: string
  readonly createdAt: number
  readonly cwd?: string
  readonly agentPreset?: string
  readonly parentSession?: string
  readonly origin?: 'subagent'
}

export interface SessionEventLike {
  readonly type: string
  readonly seq?: number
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
  readonly origin?: 'subagent'
  readonly projections: {
    readonly kind: 'cached'
    readonly asOfSeq: number
    readonly values: Readonly<Record<string, unknown>>
  }
}

const DEFAULT_PRESET_LABEL = '研究会话'
const MAX_FALLBACK_TITLE_CHARS = 40

export interface DeriveFallbackTitleOptions {
  readonly presetLabels?: Readonly<Record<string, string>>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

function isNonSystemText(text: string): boolean {
  return text.length > 0 && !text.startsWith('<system-reminder>')
}

function extractTextFromContent(content: unknown): string | undefined {
  if (typeof content === 'string') {
    const normalized = normalizeText(content)
    return isNonSystemText(normalized) ? normalized : undefined
  }
  if (!Array.isArray(content)) return undefined
  const parts: string[] = []
  for (const block of content) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue
    const normalized = normalizeText(block.text)
    if (isNonSystemText(normalized)) {
      parts.push(normalized)
    }
  }
  if (parts.length === 0) return undefined
  const joined = normalizeText(parts.join(' '))
  return joined.length > 0 ? joined : undefined
}

function extractInboxText(data: unknown): string | undefined {
  if (!isRecord(data) || !Array.isArray(data.inserted)) return undefined
  for (const item of data.inserted) {
    if (!isRecord(item)) continue
    const fromContent = extractTextFromContent(item.content)
    if (fromContent) return fromContent
    if (typeof item.text === 'string') {
      const normalized = normalizeText(item.text)
      if (isNonSystemText(normalized)) return normalized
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
  const chars = [...normalized]
  if (chars.length <= MAX_FALLBACK_TITLE_CHARS) return normalized
  return `${chars.slice(0, MAX_FALLBACK_TITLE_CHARS - 1).join('').trimEnd()}…`
}

function pathBasename(rawPath: string | undefined): string {
  if (!rawPath) return ''
  const parts = rawPath.split(/[/\\]+/).filter((part) => part.length > 0)
  return parts[parts.length - 1] ?? ''
}

function buildPresetTitle(header: SessionHeaderLike, options?: DeriveFallbackTitleOptions): string {
  const presetId = typeof header.agentPreset === 'string' ? header.agentPreset.trim() : ''
  const presetLabel = (presetId !== '' && options?.presetLabels?.[presetId])
    || (presetId !== '' ? presetId : DEFAULT_PRESET_LABEL)
  const workspaceName = pathBasename(header.cwd)
  return workspaceName.length > 0 ? `${presetLabel} · ${workspaceName}` : presetLabel
}

function isUsableTitle(candidate: string | undefined): candidate is string {
  if (!candidate) return false
  const trimmed = normalizeText(candidate)
  if (trimmed.length === 0) return false
  return trimmed !== '未命名' && trimmed.toLowerCase() !== 'untitled'
}

/**
 * 为冷会话或缺失标题的活会话派生确定性、可读且绝不为「未命名」的标题。
 * 优先级：`user/message` → `agent/inbox/spliced` → `assistant/message` → preset + 工作区目录名。
 */
export function deriveFallbackSessionTitle(
  header: SessionHeaderLike,
  events: readonly SessionEventLike[],
  options?: DeriveFallbackTitleOptions,
): string {
  let firstInbox: string | undefined
  let firstAssistant: string | undefined

  for (const event of events) {
    if (event.type === 'user/message') {
      const text = isRecord(event.data) ? extractTextFromContent(event.data.content) : undefined
      if (isUsableTitle(text)) return truncateTitle(text)
    } else if (event.type === 'agent/inbox/spliced' && firstInbox === undefined) {
      const text = extractInboxText(event.data)
      if (isUsableTitle(text)) firstInbox = text
    } else if (event.type === 'assistant/message' && firstAssistant === undefined) {
      const text = extractAssistantText(event.data)
      if (isUsableTitle(text)) firstAssistant = text
    }
  }

  if (isUsableTitle(firstInbox)) return truncateTitle(firstInbox)
  if (isUsableTitle(firstAssistant)) return truncateTitle(firstAssistant)
  return buildPresetTitle(header, options)
}

/**
 * 判定一个冷会话在缓存重建后是否需要补充持久化 `session/title`。
 * 仅处理顶层、有 `cwd`、非空（`blank === false`）且当前无可用 `title` 的会话；
 * 零回合空壳（`blank === true`）与 subagent 会话绝不误触发 rename。
 */
export function shouldRenameColdUntitled(
  header: SessionHeaderLike,
  snapshot: ProjectionSnapshotLike | undefined,
): boolean {
  if (!header.cwd || header.parentSession !== undefined || header.origin === 'subagent') {
    return false
  }
  if (!snapshot || snapshot.values.sessionListMetadata?.blank !== false) {
    return false
  }
  return typeof snapshot.values.title !== 'string' || !isUsableTitle(snapshot.values.title)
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
