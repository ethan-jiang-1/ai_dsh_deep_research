// checks/lib/analyze/provider-errors.ts —— 模型回合被上游流错误终结的**结构化抽取**（唯一语义源）。
//
// 上游只读、本仓修不了（BUG-022）：能做的是**可复跑地数**它、并让恢复程序有据可依。
import { isRecord } from '../shared/unknown-readers.ts'
export interface TurnEndError {
  seq: number | null
  code: string
  message: string
}
export interface RetryEvent {
  seq: number | null
  code: string
  message: string
  retry: number | null
  delayMs: number | null
  provider: string | null
}
export interface ErrorTallyRow {
  key: string
  count: number
}
export function turnEndErrorsOf(logText: string): TurnEndError[] {
  const out: TurnEndError[] = []
  if (typeof logText !== 'string' || logText === '') return out
  for (const line of logText.split('\n')) {
    if (!line.includes('turn/end')) continue
    let event: unknown
    try { event = JSON.parse(line) } catch { continue }
    if (!isRecord(event) || event.type !== 'turn/end') continue
    const data = event.data
    const reason = isRecord(data) ? data.reason : undefined
    if (!isRecord(reason) || reason.kind !== 'error') continue
    const error = reason.error
    out.push({
      seq: typeof event.seq === 'number' ? event.seq : null,
      code: isRecord(error) && typeof error.code === 'string' ? error.code : 'UNKNOWN',
      message: isRecord(error) && typeof error.message === 'string' ? error.message : '',
    })
  }
  return out
}
export function retryEventsOf(logText: string): RetryEvent[] {
  const out: RetryEvent[] = []
  if (typeof logText !== 'string' || logText === '') return out
  for (const line of logText.split('\n')) {
    if (!line.includes('llm/retry')) continue
    let event: unknown
    try { event = JSON.parse(line) } catch { continue }
    if (!isRecord(event) || event.type !== 'llm/retry') continue
    const data: Record<string, unknown> = isRecord(event.data) ? event.data : {}
    const failure: Record<string, unknown> = isRecord(data.failure) ? data.failure : {}
    out.push({
      seq: typeof event.seq === 'number' ? event.seq : null,
      code: typeof failure.code === 'string' ? failure.code : 'UNKNOWN',
      message: typeof failure.message === 'string' ? failure.message : '',
      retry: typeof data.retry === 'number' ? data.retry : null,
      delayMs: typeof data.delayMs === 'number' ? data.delayMs : null,
      provider: typeof data.provider === 'string' ? data.provider : null,
    })
  }
  return out
}
export function tallyTurnEndErrors(errors: readonly TurnEndError[]): ErrorTallyRow[] {
  const tally = new Map<string, number>()
  for (const e of errors) {
    const key = `${e.code}: ${e.message}`
    tally.set(key, (tally.get(key) ?? 0) + 1)
  }
  return [...tally.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count)
}
