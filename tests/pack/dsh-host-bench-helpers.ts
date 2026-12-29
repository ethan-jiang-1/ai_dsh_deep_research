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
import SessionStore, { Session } from '../../vendor/dsh/packages/core/session-store/src/index.ts'
import { SessionId } from '../../vendor/dsh/packages/core/session/src/index.ts'
import SessionProjectionRegistry from '../../vendor/dsh/packages/session/session-projection/src/index.ts'
import SessionTitleService, { SessionTitleProviderId } from '../../vendor/dsh/packages/session/session-title/src/index.ts'
import type SessionTitleServiceType from '../../vendor/dsh/packages/session/session-title/src/index.ts'
import { createUserMessage } from '../../vendor/dsh/packages/llm/llm/src/index.ts'
import { MemorySessionDataService } from '../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import SystemPrompt from '../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolsService from '../../vendor/dsh/packages/core/tools/src/index.ts'
import * as NativeToolRegistry from '../../vendor/dsh/packages/core/tool-registry-native/src/index.ts'
import { apply as packApply, inject as packInject } from '../../packages/deep-research-pack/src/index.ts'
import {
  assertCanonicalEvent,
  canonicalLlmRetry,
  canonicalStepEnd,
  canonicalStepStart,
  canonicalToolCall,
  canonicalToolResult,
  canonicalTurnEnd,
  canonicalTurnStart,
  sessionFormatCatalog,
  type CanonicalEventEnvelope,
} from '../fixtures/events.ts'

export {
  SessionId,
  SessionTitleProviderId,
  assertCanonicalEvent,
  canonicalLlmRetry,
  canonicalStepEnd,
  canonicalStepStart,
  canonicalToolCall,
  canonicalToolResult,
  canonicalTurnEnd,
  canonicalTurnStart,
  createUserMessage,
  sessionFormatCatalog,
  type CanonicalEventEnvelope,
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

/** 0.3.0 工具宿主底座：sessionData → sessionProjections → systemPrompt → tools → native root（缺一环则 ctx.tools 不激活）。 */
export async function mountToolHostBase(ctx: Context): Promise<void> {
  await ctx.plugin(MemorySessionDataService).await()
  await ctx.plugin(SessionProjectionRegistry).await()
  await ctx.plugin(SystemPrompt, {}).await()
  await ctx.plugin(ToolsService).await()
  await ctx.plugin({ name: NativeToolRegistry.name, inject: ['tools'], apply: NativeToolRegistry.apply }).await()
}


/** 0.3.0 投影注册活性探测：host-only 单元不在 summaryKeys()，用 getProjections 的 meta 键集判定。 */
export async function isProjectionRegistered(ctx: Context, key: string): Promise<boolean> {
  const data = await ctx.sessionData.create(SessionId(`proj-probe-${key}`))
  try {
    const snapshot = ctx.sessionProjections.getProjections(data)
    return Object.hasOwn(snapshot.meta, key)
  } finally {
    await data.close()
  }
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
  /** 建一个活 Session 并发布（0.3.0：sessionData.create → sessions.prepare/enter/announce；0.2.2 `sessions.create` 的替代）。 */
  readonly createSession: (id: string, options?: { readonly meta?: Record<string, unknown> }) => Promise<Session>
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
    sessionData: Context['sessionData']
    sessionProjections: SessionProjectionRegistry
    sessionTitle: SessionTitleServiceType
  }
  rawCtx['logger'] = () => ({
    warn: (m: unknown) => { warns.push(String(m)) },
    info: (m: unknown) => { infos.push(String(m)) },
  })

  await rawCtx.plugin(MemorySessionDataService).await()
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
            resolve: (title: string) =>{  resolve({ title, messageSeqs: messages.map(m => m.seq) }) },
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
    })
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
    getTitle: (session: Session) => rawCtx.sessionTitle.get(session),
    refreshTitle: (session: Session) => rawCtx.sessionTitle.refresh(session),
    renameTitle: (session: Session, title: string) => rawCtx.sessionTitle.rename(session, title),
    appendCustomEvent: (session: Session, type: string, data: Record<string, unknown>) => {
      ;(session as unknown as { append(t: string, d: unknown): void }).append(type, data)
    },
    registerControlledLlmTitleProvider,
    createSession: async (id: string, createOptions?: { readonly meta?: Record<string, unknown> }): Promise<Session> => {
      const data = await rawCtx.sessionData.create(SessionId(id), createOptions?.meta ?? {})
      try {
        const session = rawCtx.sessions.prepare(data, { mode: 'create' } as never)
        await data.flush()
        rawCtx.sessions.enter(session)
        rawCtx.sessions.announce(session)
        return session
      } catch (error) {
        await data.close().catch(() => {})
        throw error
      }
    },
    flush: (ms = 25) => new Promise(resolve => setTimeout(resolve, ms)),
    async dispose(): Promise<void> {
      for (const disposeProvider of providerDisposers.splice(0)) {
        try { await disposeProvider() } catch { /* ignore */ }
      }
      await ctx.fiber.dispose()
    },
  }
}
