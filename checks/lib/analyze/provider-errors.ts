// checks/lib/analyze/provider-errors.ts —— 模型回合被上游流错误终结的**结构化抽取**（唯一语义源）。
//
// 为什么存在：这类停摆此前只能靠临时正则猜（作者第一版正则把键序写死 → 全库零命中，白查一轮）。
// 事件形状本身是嵌套 JSON，**解析**才是对的判据（"parse, don't regex"）：
//   `{"type":"turn/end", …, "data":{"turn":N,"reason":{"kind":"error","error":{"message":"…","code":"MALFORMED_RESPONSE"}}}}`
// 上游只读、本仓修不了（BUG-022）：能做的是**可复跑地数**它、并让恢复程序有据可依。
// 消费方 = `probes/analyze/provider-error-stats.ts`（跨场分布）与 keyless 契约测试。

/** 被错误终结的回合（`turn/end` + `reason.kind === 'error'`），按出现序。 */
export interface TurnEndError {
  seq: number | null
  code: string
  message: string
}

/** 一条 `llm/retry`（请求重试）事件的抽取行（含重试序号/退避/供应商，供跨场聚合）。 */
export interface RetryEvent {
  seq: number | null
  code: string
  message: string
  retry: number | null
  delayMs: number | null
  provider: string | null
}

/** `code: message → 次数` 聚合行（供投影打印）。 */
export interface ErrorTallyRow {
  key: string
  count: number
}

/** 日志行解析后的对象守卫：JSON 行形状不可信，只做结构判定，不猜字段。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 抽取日志里所有**被错误终结的回合**（判据 = `turn/end` 且 `reason.kind === 'error'`）。
 *
 * 只认 `turn/end`：`assistant/attempt` 的 finish chunk 常带同一条错误（同一事故的第二次露面），
 * 计它会双算——"一次事故 = 一个回合"才是可解释的分母。
 *
 * @param logText 会话日志全文（已解压）
 * @returns 出现序
 */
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

/**
 * 抽取日志里所有**请求重试**事件（`llm/retry`；由 vendor `llm-retry` 插件在 `agent/request-error`
 * 决定重试时 append）。这是"缓解是否真的在拦截"的**直接证据**——某码出现在这里 = 它被重试了；
 * 某码只在 `turn/end` 里出现 = 它不在可重试集（或重试已耗尽）。
 *
 * ⚠ 判据只能取 `data.failure.code`：事件里还有个 `policyKey` 字段**列出了整个可重试码表**
 * （2026-10-11 实测形如 `["normal",5,["EMPTY_RESPONSE",…,"MALFORMED_RESPONSE"]]`）——按"行文本含某码"
 * 计数会把**每一次**重试都算成那个码（本文件第一版正则式猜法同族错误）。测试夹具钉住了这个陷阱。
 *
 * @param logText 会话日志全文（已解压）
 */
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

/** 把抽取结果聚成 `code: message → 次数`（供投影打印；同类不同措辞分开计，不做归一化猜测）。 */
export function tallyTurnEndErrors(errors: readonly TurnEndError[]): ErrorTallyRow[] {
  const tally = new Map<string, number>()
  for (const e of Array.isArray(errors) ? errors : []) {
    const key = `${e.code}: ${e.message}`
    tally.set(key, (tally.get(key) ?? 0) + 1)
  }
  return [...tally.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count)
}
