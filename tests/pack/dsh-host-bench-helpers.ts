/**
 * dsh-host-bench-helpers.ts — 真 DSH Host 运行时测试夹具 + 规范 Wire 事件构造器（「成功之坑」M2）。
 *
 * 一步装配真实 `vendor/dsh` Host 原语：
 *   - Cordis `Context`
 *   - `SessionStore` + `SessionId`（真实 `session/event` 发布栈与重入保护——专杀 BUG-631 假 `emit` 替身）
 *   - `SessionProjectionRegistry`（真实投影状态机）
 *   - `SessionTitleService` + `SessionTitleProviderId`（真实自动命名、abort 信号与 `rename`）
 *   - `createUserMessage`
 *   - 经 `vendor/dsh/packages/session/session-format-catalog` `sessionFormatCatalog.encodeCurrentEvent`（V4 原生线协议）实时校验的规范事件构造器
 *     （专杀 BUG-599 伪造 `tool/result` 与 V1→V4 漂移）
 */
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import { AgentRegistry } from '../../vendor/dsh/packages/core/agent/src/index.ts'
import SessionStore, { SessionId, type Session } from '../../vendor/dsh/packages/core/session/src/index.ts'
import SessionProjectionRegistry from '../../vendor/dsh/packages/session/session-projection/src/index.ts'
import SessionTitleService, { SessionTitleProviderId } from '../../vendor/dsh/packages/session/session-title/src/index.ts'
import type SessionTitleServiceType from '../../vendor/dsh/packages/session/session-title/src/index.ts'
import { createUserMessage } from '../../vendor/dsh/packages/llm/llm/src/index.ts'
import { sessionFormatCatalog } from '../../vendor/dsh/packages/session/session-format-catalog/src/index.ts'
import type { SessionFormatEvent, SessionFormatJsonValue } from '../../vendor/dsh/packages/session/session-format/src/index.ts'
import { apply as packApply, inject as packInject } from '../../packages/deep-research-pack/src/index.ts'

export { SessionId, SessionTitleProviderId, createUserMessage, sessionFormatCatalog }

export interface CanonicalEventEnvelope {
  readonly type: string
  readonly seq: number
  readonly time: number
  readonly data: Record<string, SessionFormatJsonValue>
}

/** 使用真实 `vendor/dsh` 当前版本（V4）`sessionFormatCatalog.encodeCurrentEvent` 校验事件符合官方线协议（不合法即抛 `SessionFormatError`）。 */
export function assertCanonicalEvent<T extends CanonicalEventEnvelope>(event: T): T {
  sessionFormatCatalog.encodeCurrentEvent(event as unknown as SessionFormatEvent)
  return event
}

/** 构造并通过官方线协议校验的 `turn/start` 事件。 */
export function canonicalTurnStart(opts: { readonly seq?: number; readonly time: number; readonly turn?: number }): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'turn/start',
    seq: opts.seq ?? 1,
    time: opts.time,
    data: { turn: opts.turn ?? 1 },
  })
}

/** 构造并通过官方线协议校验的 `turn/end` 事件。 */
export function canonicalTurnEnd(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly reason:
    | { readonly kind: 'completed' | 'blocked' | 'max-tokens' | 'interrupted' }
    | { readonly kind: 'error'; readonly error: { readonly message: string; readonly code: string; readonly status?: number } }
}): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'turn/end',
    seq: opts.seq ?? 2,
    time: opts.time,
    data: {
      turn: opts.turn ?? 1,
      reason: opts.reason as unknown as Record<string, SessionFormatJsonValue>,
    },
  })
}

/** 构造并通过官方线协议校验的 `step/start` 事件。 */
export function canonicalStepStart(opts: { readonly seq?: number; readonly time: number; readonly turn?: number; readonly step?: number }): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'step/start',
    seq: opts.seq ?? 1,
    time: opts.time,
    data: { turn: opts.turn ?? 1, step: opts.step ?? 1 },
  })
}

/** 构造并通过官方线协议校验的 `step/end` 事件。 */
export function canonicalStepEnd(opts: { readonly seq?: number; readonly time: number; readonly turn?: number; readonly step?: number }): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'step/end',
    seq: opts.seq ?? 2,
    time: opts.time,
    data: { turn: opts.turn ?? 1, step: opts.step ?? 1 },
  })
}

/** 构造并通过官方线协议校验的 `tool/call` 事件。 */
export function canonicalToolCall(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly step?: number
  readonly callId: string
  readonly name: string
  readonly argumentsJson?: string
}): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'tool/call',
    seq: opts.seq ?? 2,
    time: opts.time,
    data: {
      turn: opts.turn ?? 1,
      step: opts.step ?? 1,
      callId: opts.callId,
      name: opts.name,
      arguments: opts.argumentsJson ?? '{}',
    },
  })
}

/**
 * 构造并通过官方 V4 线协议校验的 `tool/result` 事件（DSH 0.2.2 一等 `role: 'tool'` 消息，扁平 `content`、`toolCallId`、`message.isError`）。
 * 任何手写退役 V1/V3 包装块（`{ type: 'tool-result' }`）或错位 `error` 元数据都会被 `sessionFormatCatalog.encodeCurrentEvent` 当场拒绝。
 */
export function canonicalToolResult(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly step?: number
  readonly messageId?: string
  readonly callId: string
  readonly text?: string
  readonly contentBlocks?: readonly Record<string, SessionFormatJsonValue>[]
  readonly isError?: boolean
  readonly error?: { readonly name: string; readonly code: string }
}): CanonicalEventEnvelope {
  const innerContent: SessionFormatJsonValue[] = opts.contentBlocks !== undefined
    ? [...opts.contentBlocks]
    : (opts.text !== undefined ? [{ type: 'text', text: opts.text }] : [])
  const message: Record<string, SessionFormatJsonValue> = {
    id: opts.messageId ?? `m-${opts.callId}`,
    role: 'tool',
    toolCallId: opts.callId,
    content: innerContent,
    source: { kind: 'tool', callId: opts.callId },
    ...(opts.isError !== undefined ? { isError: opts.isError } : {}),
  }
  const data: Record<string, SessionFormatJsonValue> = {
    turn: opts.turn ?? 1,
    step: opts.step ?? 1,
    message,
    ...(opts.error !== undefined ? { error: { name: opts.error.name, code: opts.error.code } } : {}),
  }
  return assertCanonicalEvent({
    type: 'tool/result',
    seq: opts.seq ?? 3,
    time: opts.time,
    data,
  })
}

/** 构造并通过官方线协议校验的 `llm/retry` 事件。 */
export function canonicalLlmRetry(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly step?: number
  readonly retryId?: string
  readonly provider?: string
  readonly retry?: number
  readonly maxRetries?: number
  readonly delayMs?: number
  readonly message: string
  readonly code: string
}): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'llm/retry',
    seq: opts.seq ?? 2,
    time: opts.time,
    data: {
      retryId: opts.retryId ?? 'r1',
      turn: opts.turn ?? 1,
      step: opts.step ?? 1,
      provider: opts.provider ?? 'deepseek-official',
      mode: 'normal',
      policyKey: 'default',
      retry: opts.retry ?? 1,
      maxRetries: opts.maxRetries ?? 3,
      delayMs: opts.delayMs ?? 1000,
      failure: { message: opts.message, code: opts.code },
    },
  })
}

/** 构造并通过官方线协议校验的 `user/message` 事件。 */
export function canonicalUserMessage(opts: {
  readonly seq?: number
  readonly time: number
  readonly id?: string
  readonly text: string
}): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'user/message',
    seq: opts.seq ?? 0,
    time: opts.time,
    data: {
      id: opts.id ?? `u-${opts.seq ?? 0}`,
      role: 'user',
      content: [{ type: 'text', text: opts.text }],
      source: { kind: 'user' },
    },
  })
}

export interface DshHostBenchOptions {
  /** 是否自动挂载 `deep-research-pack` Host 插件（默认 true）。 */
  readonly mountPack?: boolean
  /** 传给 `SessionTitleService` 的选项。 */
  readonly titleOptions?: {
    readonly fallbackMaxWords?: number
    readonly fallbackMaxBytes?: number
    readonly maxTitleBytes?: number
  }
}

export interface ControlledLlmTitleProvider {
  readonly id: string
  readonly abortedCount: () => number
  readonly pendingCount: () => number
  readonly resolveNext: (title: string) => boolean
  readonly resolveAll: (title: string) => number
  readonly dispose: () => Promise<void>
}

export interface DshHostBench {
  readonly ctx: Context
  readonly rawCtx: Record<string, unknown> & {
    readonly sessions: SessionStore
    readonly sessionProjections: SessionProjectionRegistry
    readonly sessionTitle: SessionTitleServiceType
  }
  readonly sessions: SessionStore
  readonly sessionProjections: SessionProjectionRegistry
  readonly sessionTitle: SessionTitleServiceType
  readonly warns: string[]
  readonly infos: string[]
  readonly getTitle: (session: Session) => ReturnType<SessionTitleServiceType['get']>
  readonly refreshTitle: (session: Session) => ReturnType<SessionTitleServiceType['refresh']>
  readonly renameTitle: (session: Session, title: string) => ReturnType<SessionTitleServiceType['rename']>
  readonly appendCustomEvent: (session: Session, type: string, data: Record<string, unknown>) => void
  readonly registerControlledLlmTitleProvider: (id?: string) => ControlledLlmTitleProvider
  readonly flush: (ms?: number) => Promise<void>
  readonly dispose: () => Promise<void>
}

/**
 * 一步装配真实 `vendor/dsh` Host 运行态测试台（真 `SessionStore` + 真 `SessionProjectionRegistry` + 真 `SessionTitleService`）。
 */
export async function createDshHostBench(options: DshHostBenchOptions = {}): Promise<DshHostBench> {
  const ctx = new Context()
  const warns: string[] = []
  const infos: string[] = []
  const rawCtx = ctx as unknown as Record<string, unknown> & {
    plugin: (p: unknown, cfg?: unknown) => { await(): Promise<unknown> }
    sessions: SessionStore
    sessionProjections: SessionProjectionRegistry
    sessionTitle: SessionTitleServiceType
  }
  rawCtx['logger'] = () => ({
    warn: (m: unknown) => { warns.push(String(m)) },
    info: (m: unknown) => { infos.push(String(m)) },
  })

  await rawCtx.plugin(SessionStore).await()
  await rawCtx.plugin(AgentRegistry).await()
  await rawCtx.plugin(SessionProjectionRegistry).await()
  await rawCtx.plugin(SessionTitleService, {
    fallbackMaxWords: options.titleOptions?.fallbackMaxWords ?? 5,
    fallbackMaxBytes: options.titleOptions?.fallbackMaxBytes ?? 40,
    maxTitleBytes: options.titleOptions?.maxTitleBytes ?? 80,
  }).await()

  if (options.mountPack !== false) {
    await rawCtx.plugin({ inject: [...packInject], apply: packApply }).await()
  }

  const providerDisposers: Array<() => Promise<void>> = []

  const registerControlledLlmTitleProvider = (id = 'test-llm'): ControlledLlmTitleProvider => {
    let aborted = 0
    const pending: Array<{ readonly resolve: (title: string) => void; readonly reject: (err: Error) => void }> = []
    const disposeProvider = rawCtx.sessionTitle.register({
      id: SessionTitleProviderId(id),
      automatic: 'first-prompt',
      generate({ messages, signal }) {
        return new Promise((resolve, reject) => {
          const entry = {
            resolve: (title: string) => resolve({ title, messageSeqs: messages.map((m) => m.seq) }),
            reject,
          }
          pending.push(entry)
          signal.addEventListener('abort', () => {
            aborted += 1
            const idx = pending.indexOf(entry)
            if (idx >= 0) pending.splice(idx, 1)
            reject(new Error('aborted'))
          }, { once: true })
        })
      },
    } as Parameters<SessionTitleServiceType['register']>[0])
    const wrappedDispose = async () => {
      while (pending.length > 0) {
        pending.shift()?.reject(new Error('disposed'))
      }
      await disposeProvider()
    }
    providerDisposers.push(wrappedDispose)
    return {
      id,
      abortedCount: () => aborted,
      pendingCount: () => pending.length,
      resolveNext(title: string): boolean {
        const entry = pending.shift()
        if (entry === undefined) return false
        entry.resolve(title)
        return true
      },
      resolveAll(title: string): number {
        let count = 0
        while (pending.length > 0) {
          const entry = pending.shift()
          if (entry !== undefined) {
            entry.resolve(title)
            count += 1
          }
        }
        return count
      },
      dispose: wrappedDispose,
    }
  }

  return {
    ctx,
    rawCtx,
    sessions: rawCtx.sessions,
    sessionProjections: rawCtx.sessionProjections,
    sessionTitle: rawCtx.sessionTitle,
    warns,
    infos,
    getTitle: (session: Session) => rawCtx.sessionTitle.get(session as unknown as Parameters<SessionTitleServiceType['get']>[0]),
    refreshTitle: (session: Session) => rawCtx.sessionTitle.refresh(session as unknown as Parameters<SessionTitleServiceType['refresh']>[0]),
    renameTitle: (session: Session, title: string) => rawCtx.sessionTitle.rename(session as unknown as Parameters<SessionTitleServiceType['rename']>[0], title),
    appendCustomEvent: (session: Session, type: string, data: Record<string, unknown>) => {
      ;(session as unknown as { append(t: string, d: unknown): void }).append(type, data)
    },
    registerControlledLlmTitleProvider,
    flush: (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms)),
    async dispose(): Promise<void> {
      for (const disposeProvider of providerDisposers.splice(0)) {
        try { await disposeProvider() } catch { /* ignore */ }
      }
      await ctx.fiber.dispose()
    },
  }
}
