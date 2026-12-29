// checks/lib/analyze/stream-diagnostics-core.ts — model-activity selection and attempt analysis.

const MODEL_ACTIVITY = new Set<string>([
  'assistant/attempt',
  'assistant/message',
  'llm/retry',
  'llm/retry-started',
])
export interface StreamEventLike {
  readonly type?: string
  readonly seq?: number
  readonly time?: number
  readonly data?: unknown
}
export interface ModelAttempt {
  seq: number | null
  time: number | null
  turn: number | null
  step: number | null
  status: 'failed' | 'success'
  code: string | null
}
export interface ModelAttemptAnalysis {
  attempts: ModelAttempt[]
  fails: number
  firstFail: ModelAttempt | null
  lastFail: ModelAttempt | null
  spanMin: number
  ratePerMin: number | null
  gaps: number[]
  endState: 'recovered' | 'alive-or-idle' | 'dead' | 'unknown'
}
export interface RecentActiveSessionEntry {
  readonly logPath: string
  readonly mtime: number
}
export interface SessionEventsReadResult {
  readonly readable: boolean
  readonly events?: readonly StreamEventLike[]
}
function dataNumberFieldOf(data: unknown, field: 'turn' | 'step'): number | null {
  if (data === null || typeof data !== 'object') return null
  if (field === 'turn') return 'turn' in data && typeof data.turn === 'number' ? data.turn : null
  return 'step' in data && typeof data.step === 'number' ? data.step : null
}
function hasModelActivity(events: readonly StreamEventLike[]): boolean {
  return events.some(event => typeof event.type === 'string' && MODEL_ACTIVITY.has(event.type))
}
export function analyzeModelAttempts(events: readonly StreamEventLike[] | null | undefined): ModelAttemptAnalysis {
  const attempts: ModelAttempt[] = []
  for (const event of events ?? []) {
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue
    const failed = event.type === 'assistant/attempt'
    const code = failed ? JSON.stringify(event).match(/"code":"([A-Z_]+)"/)?.[1] ?? null : null
    attempts.push({
      seq: event.seq ?? null,
      time: event.time ?? null,
      turn: dataNumberFieldOf(event.data, 'turn'),
      step: dataNumberFieldOf(event.data, 'step'),
      status: failed ? 'failed' : 'success',
      code,
    })
  }
  const failures = attempts.filter(attempt => attempt.code !== null)
  const firstFailure = failures[0] ?? null
  const lastFailure = failures.at(-1) ?? null
  const failureSpanMin = firstFailure !== null && lastFailure !== null
    && lastFailure.time !== null && firstFailure.time !== null && lastFailure.time > firstFailure.time
    ? (lastFailure.time - firstFailure.time) / 60000
    : 0
  const gaps: number[] = []
  for (let i = 1; i < attempts.length; i++) {
    const current = attempts[i]
    const previous = attempts[i - 1]
    if (current === undefined || previous === undefined) continue
    const time = current.time
    const priorTime = previous.time
    if (time !== null && priorTime !== null && time > priorTime) gaps.push(Math.round((time - priorTime) / 1000))
  }
  const lastAttempt = attempts.at(-1)
  const endState = lastAttempt?.status === 'success' ? failures.length > 0 ? 'recovered' : 'alive-or-idle'
    : lastAttempt?.code !== null && lastAttempt !== undefined ? 'dead' : 'unknown'
  return {
    attempts,
    fails: failures.length,
    firstFail: firstFailure,
    lastFail: lastFailure,
    spanMin: Math.round(failureSpanMin * 10) / 10,
    ratePerMin: failureSpanMin > 0.2 ? Math.round((failures.length / failureSpanMin) * 10) / 10 : null,
    gaps: gaps.slice(-8),
    endState,
  }
}
export function selectRecentActiveSessions<T extends RecentActiveSessionEntry>(
  entries: readonly T[],
  limit: number,
  readEvents: (logPath: string) => SessionEventsReadResult | null | undefined,
): Array<T & { events: readonly StreamEventLike[] }> {
  const count = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 1
  const newestFirst = [...entries].sort((a, b) => b.mtime - a.mtime)
  const selected: Array<T & { events: readonly StreamEventLike[] }> = []
  for (const entry of newestFirst) {
    let result: SessionEventsReadResult | null | undefined
    try { result = readEvents(entry.logPath) } catch { continue }
    if (!result?.readable || !hasModelActivity(result.events ?? [])) continue
    selected.push({ ...entry, events: result.events ?? [] })
    if (selected.length >= count) break
  }
  return selected
}
