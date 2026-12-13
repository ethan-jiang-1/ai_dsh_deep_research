// watch-method-mutations.ts — 监听在屏会话的 live 方法库写工具完成事件并触发 defaultsStore 强制刷新（BUG-781）。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Follow } from '../contract/session-follow.ts'
import { METHOD_LIBRARY_TOOL_KEYS } from '../contract/keys.ts'

export interface MethodLibraryMutationWatchDeps {
  readonly follow: Follow
  readonly mounted: {
    getSnapshot(): SessionId | undefined
    subscribe(listener: () => void): () => void
  }
  readonly isObserverOnly?: (sessionId: SessionId) => boolean
  readonly onMutated: (sessionId: SessionId) => void
  readonly onError?: (message: string) => void
}

const MUTATING_TOOLS: ReadonlySet<string> = new Set<string>(METHOD_LIBRARY_TOOL_KEYS)

function isPlainRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate)
}

function callIdOfToolResult(data: Record<string, unknown>): string | null {
  const message = data['message']
  if (!isPlainRecord(message)) return null
  if (isPlainRecord(message['source']) && typeof message['source']['callId'] === 'string' && message['source']['callId'] !== '') {
    return message['source']['callId']
  }
  return typeof message['toolCallId'] === 'string' && message['toolCallId'] !== ''
    ? message['toolCallId']
    : null
}

function applyJournalEvent(
  event: unknown,
  trackedCalls: Set<string>,
  onSuccess: (() => void) | null,
): void {
  if (!isPlainRecord(event) || !isPlainRecord(event['data']) || typeof event['type'] !== 'string') return
  const data = event['data']
  if (event['type'] === 'tool/call') {
    const callId = data['callId']
    const name = data['name']
    if (typeof callId === 'string' && callId !== '' && typeof name === 'string' && MUTATING_TOOLS.has(name)) {
      trackedCalls.add(callId)
    }
    return
  }
  if (event['type'] !== 'tool/result') return
  const callId = callIdOfToolResult(data)
  if (callId === null || !trackedCalls.delete(callId)) return
  if (onSuccess === null) return
  const message = data['message']
  const failed = (isPlainRecord(message) && message['isError'] === true) || isPlainRecord(data['error'])
  if (!failed) onSuccess()
}

/** 启动对当前在屏主会话的方法库工具成功回执监听；返回 disposer（退订 + abort 当前流）。 */
export function watchMethodLibraryMutations({
  follow,
  mounted,
  isObserverOnly,
  onMutated,
  onError,
}: MethodLibraryMutationWatchDeps): () => void {
  let followed: SessionId | undefined
  let controller: AbortController | undefined
  const stop = (): void => {
    controller?.abort()
    controller = undefined
    followed = undefined
  }
  const watch = (sessionId: SessionId): void => {
    if (followed === sessionId) return
    stop()
    followed = sessionId
    const next = new AbortController()
    controller = next
    const trackedCalls = new Set<string>()
    void (async () => {
      try {
        for await (const frame of follow(sessionId, next.signal)) {
          if (frame.kind === 'history') {
            for (const event of frame.events) applyJournalEvent(event, trackedCalls, null)
            continue
          }
          applyJournalEvent(frame.event, trackedCalls, () => { onMutated(sessionId) })
        }
      } catch (cause) {
        if (!next.signal.aborted) {
          (onError ?? console.error)('[deep-research:defaults] method-library mutation watcher failed', String(cause))
        }
      }
    })()
  }
  const sync = (): void => {
    const sessionId = mounted.getSnapshot()
    if (sessionId === undefined || isObserverOnly?.(sessionId) === true) stop()
    else watch(sessionId)
  }
  const unsubscribe = mounted.subscribe(sync)
  sync()
  return () => { unsubscribe(); stop() }
}
