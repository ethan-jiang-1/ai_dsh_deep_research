/**
 * host/dsh-seam.ts — Host 半与 DSH 宿主会话/投影服务的唯一受审防腐缝层（Anti-Corruption Layer）。
 *
 * 集中收敛 `SessionEvent` / `SessionSummary` / `ProjectionDefinition` schema 与活会话 `append` 适配，
 * 避免主插件入口等业务文件散落匿名 `as unknown as` 强转。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionSummary } from '@deepseek-ai/dsh-api-session-controller'
import type { Session, SessionEvent, SessionId, SessionLogOffset, SessionSeq, UserMessage } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type {
  RESEARCH_RUN_PROJECTION_KEY,
  ResearchRunProjection,
  ResearchRunProjectionState,
} from '../lib/events/research-projection.ts'
import type { SessionEventLike } from '../session-title-fallback.ts'

/** 将 DSH `SessionEvent[]` 投射为纯标题兜底函数消费的只读事件切片。 */
export function toSessionEventLikes(events: readonly SessionEvent[] | undefined): readonly SessionEventLike[] {
  return events ?? []
}

/** 将冷恢复安全事件前缀投射回 DSH `coldSnapshot` 所需的 `SessionEvent[]`。 */
export function toSessionEvents(events: readonly SessionEventLike[]): readonly SessionEvent[] {
  return events as unknown as readonly SessionEvent[]
}

function isSessionSeq(value: unknown): value is SessionSeq {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0)
}

/** 把写句柄返回的 log offset 收窄为事件 seq；非法数字在边界 fail-loud。 */
export function toSessionSeq(offset: SessionLogOffset): SessionSeq {
  if (!isSessionSeq(offset)) throw new TypeError(`toSessionSeq: 非法 session seq ${String(offset)}`)
  return offset
}

/** 将冷态构造的摘要收窄为 `api-session/added` 广播所需的 `SessionSummary`。 */
export function toSessionSummary(raw: unknown): SessionSummary {
  return raw as SessionSummary
}

type ResearchRunStateSchema = ProjectionDefinition<typeof RESEARCH_RUN_PROJECTION_KEY, ResearchRunProjectionState>['stateSchema']
type ResearchRunViewSchema = NonNullable<ProjectionDefinition<typeof RESEARCH_RUN_PROJECTION_KEY, ResearchRunProjectionState>['wire']>['viewSchema']

/** 适配轻量手写 `parse` 解码器至 `researchRun` 的 stateSchema 槽位。 */
export function toResearchRunStateSchema(parse: (raw: unknown) => ResearchRunProjectionState): ResearchRunStateSchema {
  return { parse } as unknown as ResearchRunStateSchema
}

/** 适配轻量手写 `parse` 解码器至 `researchRun` 的 viewSchema 槽位。 */
export function toResearchRunViewSchema(parse: (raw: unknown) => ResearchRunProjection): ResearchRunViewSchema {
  return { parse } as unknown as ResearchRunViewSchema
}

/** 安全读取声明在宿主 `Context` 上的可选服务（规避未进 `inject` 时 Cordis 类型报错）。 */
export function getOptionalHostService(ctx: Context, name: string): unknown {
  const getter: unknown = Reflect.get(ctx, 'get')
  return typeof getter === 'function' ? Reflect.apply(getter, ctx, [name]) : undefined
}

/**
 * 验证活会话是否仍注册在可选 `sessions` 服务中（避免 turn/end 微任务对已关闭/已替换会话追加事件）。
 * 无 `sessions` 服务时返回 true（兼容精简/无 sessions 测试壳）；存在 `sessions.get` 时必须严格命中同一实例。
 */
function isSessionsLookup(value: unknown): value is { get(sessionId: SessionId): unknown } {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'get') === 'function'
}

export function isLiveHostSession(scoped: Context, session: Session): boolean {
  const registry = getOptionalHostService(scoped, 'sessions')
  if (!isSessionsLookup(registry)) return true
  return registry.get(session.id) === session
}

/** 最近一条 human `user/message` 的 seq（V4 非 user 标题必须引用它；BUG-790）。 */
function latestHumanUserSeq(session: Session): number | null {
  const reader = (session as unknown as { snapshotEvents?: () => readonly SessionEvent[] }).snapshotEvents
  if (typeof reader !== 'function') return null
  const events = reader.call(session)
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i]
    if (event?.type !== 'user/message') continue
    const data: unknown = event.data
    const source: unknown = typeof data === 'object' && data !== null ? Reflect.get(data, 'source') : undefined
    const kind: unknown = typeof source === 'object' && source !== null ? Reflect.get(source, 'kind') : undefined
    if (kind === 'user' && typeof event.seq === 'number') return event.seq
  }
  return null
}

/** 安全判断并调用活会话 `session.append('session/title', ...)`（非重入微任务内调用，BUG-631）。
 *  V4 合同：非 user 标题的 `messageSeqs` 必须引用真实 earlier human `user/message`；无可引用消息时
 *  返回 false，由调用方回退到合法的 `sessionTitle.rename`（user 标题，空 messageSeqs）。 */
export function appendFallbackSessionTitle(session: Session, title: string): boolean {
  const appender = (session as unknown as { append?: (type: string, data: unknown) => unknown }).append
  if (typeof appender !== 'function') return false
  const userSeq = latestHumanUserSeq(session)
  if (userSeq === null) return false
  appender.call(session, 'session/title', {
    title,
    messageSeqs: [userSeq],
    source: { kind: 'fallback' },
  })
  return true
}

/** 构造守卫写后修法上下文（`@deepseek-ai/dsh-llm` 属传递依赖；DSH UI 按 merge-extensible sum type 透传未知 producer kind）。 */
export function toGuardUserMessage(id: string, text: string): UserMessage {
  return {
    id,
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'deep-research-guard' },
  } as unknown as UserMessage
}
