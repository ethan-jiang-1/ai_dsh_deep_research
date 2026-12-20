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
  /** 流优雅关闭后在同会话在屏下自动去抖重订的延迟（ms）；默认 150ms（BUG-823）。 */
  readonly resubscribeDelayMs?: number
  /** clean end 的自动重订上限（默认 5）；耗尽后停到切换会话/重新挂载，避免空流转圈（BUG-888）。 */
  readonly maxCleanEndResubscribes?: number
}

const DEFAULT_RESUBSCRIBE_DELAY_MS = 150
const DEFAULT_MAX_CLEAN_END_RESUBSCRIBES = 5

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

interface MutationScanState {
  /** 已消费过的成功写回执 callId 高水位（跨重连/切屏保留）。 */
  readonly seenResults: Set<string>
  /** 首帧 history 是既往基线；之后 history 中出现的新结果才算增量。 */
  baselineReady: boolean
}

/** @returns true = 新出现的成功方法库写回执（调用方应刷新 defaultsStore）。 */
function applyJournalEvent(
  event: unknown,
  trackedCalls: Set<string>,
  scan: MutationScanState,
  mode: 'history' | 'live',
): boolean {
  if (!isPlainRecord(event) || !isPlainRecord(event['data']) || typeof event['type'] !== 'string') return false
  const data = event['data']
  if (event['type'] === 'tool/call') {
    const callId = data['callId']
    const name = data['name']
    if (typeof callId === 'string' && callId !== '' && typeof name === 'string' && MUTATING_TOOLS.has(name)) {
      trackedCalls.add(callId)
    }
    return false
  }
  if (event['type'] !== 'tool/result') return false
  const callId = callIdOfToolResult(data)
  if (callId === null || !trackedCalls.delete(callId)) return false
  const message = isPlainRecord(data['message']) ? data['message'] : null
  const blocks = message !== null && Array.isArray(message['content']) ? message['content'] : []
  const blockError = blocks.some(block => isPlainRecord(block) && block['isError'] === true)
  const failed = (message !== null && message['isError'] === true)
    || data['isError'] === true
    || data['error'] !== undefined && data['error'] !== null
    || blockError
  if (failed) return false
  if (scan.seenResults.has(callId)) return false
  scan.seenResults.add(callId)
  // 首次 history = 既往基线：只记账，不把已有结果误报成“刚刚发生”。
  return mode === 'live' || scan.baselineReady
}

/** 启动对当前在屏主会话的方法库工具成功回执监听；返回 disposer（退订 + abort 当前流）。 */
export function watchMethodLibraryMutations({
  follow,
  mounted,
  isObserverOnly,
  onMutated,
  onError,
  resubscribeDelayMs = DEFAULT_RESUBSCRIBE_DELAY_MS,
  maxCleanEndResubscribes = DEFAULT_MAX_CLEAN_END_RESUBSCRIBES,
}: MethodLibraryMutationWatchDeps): () => void {
  let followed: SessionId | undefined
  let lastSessionId: SessionId | undefined
  let cleanEndStreak = 0
  let controller: AbortController | undefined
  let resubscribeTimer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  const scanBySession = new Map<SessionId, MutationScanState>()
  const clearResubscribe = (): void => {
    if (resubscribeTimer !== undefined) {
      clearTimeout(resubscribeTimer)
      resubscribeTimer = undefined
    }
  }
  const stop = (): void => {
    clearResubscribe()
    controller?.abort()
    controller = undefined
    followed = undefined
  }
  const watch = (sessionId: SessionId): void => {
    if (followed === sessionId) return
    if (lastSessionId !== sessionId) {
      lastSessionId = sessionId
      cleanEndStreak = 0
    } else if (cleanEndStreak > maxCleanEndResubscribes) {
      // BUG-888：clean-end 重订额度耗尽后停止，不得被同会话的 mount 通知再次唤醒成空转。
      return
    }
    stop()
    followed = sessionId
    const next = new AbortController()
    controller = next
    const trackedCalls = new Set<string>()
    let scan = scanBySession.get(sessionId)
    if (scan === undefined) {
      scan = { seenResults: new Set(), baselineReady: false }
      scanBySession.set(sessionId, scan)
    }
    const currentScan = scan
    void (async () => {
      let cleanEnded = false
      try {
        for await (const frame of follow(sessionId, next.signal)) {
          if (next.signal.aborted) return
          if (frame.kind === 'history') {
            for (const event of frame.events) {
              if (applyJournalEvent(event, trackedCalls, currentScan, 'history')) onMutated(sessionId)
            }
            currentScan.baselineReady = true
            continue
          }
          if (applyJournalEvent(frame.event, trackedCalls, currentScan, 'live')) onMutated(sessionId)
        }
        cleanEnded = !next.signal.aborted
      } catch (cause) {
        if (!next.signal.aborted) {
          (onError ?? console.error)('[deep-research:defaults] method-library mutation watcher failed', String(cause))
        }
      } finally {
        // 流正常结束/报错后释放占用；否则同会话再 sync 会命中 `followed` 永不重订（BUG-795）。
        if (controller === next) {
          controller = undefined
          followed = undefined
          // BUG-823：clean end 后同会话仍在屏时安排去抖重订，防止外部写库窗口静默丢失。
          // BUG-888：重订有指数退避 + 硬上限，避免对流立即 clean-end 时每 150ms 无限重订。
          if (cleanEnded && !disposed) {
            if (cleanEndStreak < maxCleanEndResubscribes) {
              cleanEndStreak += 1
              const delayMs = resubscribeDelayMs * 2 ** (cleanEndStreak - 1)
              clearResubscribe()
              resubscribeTimer = setTimeout(() => {
                resubscribeTimer = undefined
                if (!disposed && mounted.getSnapshot() === sessionId) sync()
              }, delayMs)
            } else {
              cleanEndStreak = maxCleanEndResubscribes + 1
            }
          }
        }
      }
    })()
  }
  const sync = (): void => {
    const sessionId = mounted.getSnapshot()
    if (sessionId === undefined || isObserverOnly?.(sessionId) === true) {
      lastSessionId = undefined
      cleanEndStreak = 0
      stop()
    } else watch(sessionId)
  }
  const unsubscribe = mounted.subscribe(sync)
  sync()
  return () => {
    disposed = true
    unsubscribe()
    stop()
  }
}
