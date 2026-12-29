// 组装请求面逐条比较（persona 全文 / 全部 request/header / 四处 user/message 注入）。
// 消费 = snapshot-replay.entry B 层；比对面与判据集正本 = snapshots/README（声明不能削减比对面凑绿）。
import { projectTimeContext } from './replay-project.ts'
import { fieldOf, recordOf } from './unknown-readers.ts'
function textFieldOf(part: unknown): string | null {
  const text = fieldOf(part, 'text')
  return typeof text === 'string' ? text : null
}
const stableKeyOf = (_key: string, item: unknown): unknown => {
  const record = recordOf(item)
  if (record === null) return item
  return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]))
}
const stableStringify = (value: unknown): string => (value === undefined ? '' : JSON.stringify(value, stableKeyOf))
export interface ReplayVerdict {
  id: string
  ok: boolean
  detail: string
}
interface HeaderView {
  config: { provider: unknown; model: unknown }
  tools: unknown
}
const headersOf = (events: readonly unknown[]): HeaderView[] => {
  const out: HeaderView[] = []
  for (const event of events) {
    if (fieldOf(event, 'type') !== 'request/header') continue
    const header = fieldOf(fieldOf(event, 'data'), 'header')
    out.push({
      config: { provider: fieldOf(fieldOf(header, 'config'), 'provider'), model: fieldOf(fieldOf(header, 'config'), 'model') },
      tools: fieldOf(header, 'tools'),
    })
  }
  return out
}
const normalizePersona = (text: string): string => text
const normalizeRuntime = (text: string): string => text
const normalizeTimeContext = projectTimeContext
const normalizeContent = (content: unknown, kind: string): unknown => {
  if (!Array.isArray(content)) return content
  const parts: readonly unknown[] = content
  return parts.map((part) => {
    const text = textFieldOf(part)
    if (fieldOf(part, 'type') !== 'text' || text === null) return part
    const normalize = kind === 'system-prompt' ? normalizePersona
      : kind === 'runtime-context' ? normalizeRuntime
        : kind === 'time-context' ? normalizeTimeContext
          : (value: string): string => value
    return { ...recordOf(part), text: normalize(text) }
  })
}
const contentOf = (events: readonly unknown[], type: string, kind: string): unknown[] => {
  const messages: unknown[] = []
  for (const event of events) {
    if (fieldOf(event, 'type') !== type) continue
    const data = fieldOf(event, 'data')
    messages.push(type === 'system/message' ? fieldOf(data, 'message') : data)
  }
  return messages
    .filter(message => fieldOf(fieldOf(message, 'source'), 'kind') === kind)
    .map(message => normalizeContent(fieldOf(message, 'content'), kind))
}
const validContent = (content: unknown): boolean => Array.isArray(content)
  && content.some(part => fieldOf(part, 'type') === 'text' && (textFieldOf(part) ?? '').trim() !== '')
  && content.every(part => part !== null && typeof part === 'object'
    && typeof fieldOf(part, 'type') === 'string' && (fieldOf(part, 'type') !== 'text' || typeof fieldOf(part, 'text') === 'string'))
const validHeader = (header: unknown): boolean => typeof fieldOf(fieldOf(header, 'config'), 'provider') === 'string'
  && fieldOf(fieldOf(header, 'config'), 'provider') !== ''
  && typeof fieldOf(fieldOf(header, 'config'), 'model') === 'string'
  && fieldOf(fieldOf(header, 'config'), 'model') !== ''
  && Array.isArray(fieldOf(header, 'tools'))
function compare(id: string, expected: readonly unknown[], actual: readonly unknown[]): ReplayVerdict {
  if (expected.length === 0 || actual.length === 0) {
    return { id, ok: false, detail: `${id}: required kind absent (expected ${expected.length}, actual ${actual.length})` }
  }
  const valid = id === 'headers' ? validHeader : validContent
  const sides: Array<[string, readonly unknown[]]> = [['expected', expected], ['actual', actual]]
  for (const [side, entries] of sides) {
    const invalid = entries.findIndex(entry => !valid(entry))
    if (invalid !== -1) return { id, ok: false, detail: `${id}: ${side} entry ${invalid + 1} lacks required ${id === 'headers' ? 'provider/model/tools' : 'nonempty message content'}` }
  }
  const want = stableStringify(expected)
  const got = stableStringify(actual)
  if (want === got) return { id, ok: true, detail: `${id}: ${expected.length} entries match` }
  let at = 0
  while (at < Math.min(want.length, got.length) && want[at] === got[at]) at += 1
  const lo = Math.max(0, at - 60)
  return {
    id,
    ok: false,
    detail: `${id}: expected ${expected.length}, actual ${actual.length}; first difference @${at}\n`
      + `  expected: ${want.slice(lo, at + 80)}\n  actual: ${got.slice(lo, at + 80)}`,
  }
}
const JUDGED_KINDS = new Set(['system-prompt', 'agent-instructions', 'skill-catalog', 'runtime-context', 'time-context'])
// system/message half of the same blind spot open (review finding on BUG-018's failure class).
const injectionKindsOf = (events: readonly unknown[]): Set<string> => {
  const kinds = new Set<string>()
  for (const event of events) {
    const type = fieldOf(event, 'type')
    if (type !== 'system/message' && type !== 'user/message') continue
    const data = fieldOf(event, 'data')
    const message = type === 'system/message' ? fieldOf(data, 'message') : data
    const kind = fieldOf(fieldOf(message, 'source'), 'kind')
    if (typeof kind === 'string' && kind !== 'user') kinds.add(kind)
  }
  return kinds
}
export function unjudgedInjectionKinds(events: readonly unknown[]): string[] {
  return [...injectionKindsOf(events)].filter(kind => !JUDGED_KINDS.has(kind)).sort()
}
export function unexpectedInjectionKinds(expectedEvents: readonly unknown[], actualEvents: readonly unknown[]): string[] {
  const baseline = injectionKindsOf(expectedEvents)
  return [...injectionKindsOf(actualEvents)].filter(kind => !baseline.has(kind)).sort()
}
export function compareReplayRequests(expectedEvents: readonly unknown[], actualEvents: readonly unknown[]): ReplayVerdict[] {
  const injections = ['agent-instructions', 'skill-catalog', 'runtime-context', 'time-context']
    .map(kind => ({ kind, expected: contentOf(expectedEvents, 'user/message', kind), actual: contentOf(actualEvents, 'user/message', kind) }))
    .filter(({ kind, expected, actual }) => !(kind === 'agent-instructions' && expected.length === 0 && actual.length === 0))
  return [
    compare('persona', contentOf(expectedEvents, 'system/message', 'system-prompt'), contentOf(actualEvents, 'system/message', 'system-prompt')),
    compare('headers', headersOf(expectedEvents), headersOf(actualEvents)),
    ...injections.map(({ kind, expected, actual }) => compare(kind, expected, actual)),
  ]
}
// ── 回合落定判据（BUG-030 正修；单一正本）──────────────────────────────────────────────
// 一落盘时立刻放行（BUG-030 实测：A 层提前放行 → 后续层在回合在飞时执行 → 渲染金标准缺末行）。
function eventsOf(logText: string): unknown[] {
  const parsed: unknown[] = []
  for (const line of logText.split('\n')) {
    if (line === '') { parsed.push(null); continue }
    try { parsed.push(JSON.parse(line)) } catch { parsed.push(null) }
  }
  return parsed.filter(item => Boolean(item))
}
function currentTurnEventsOf(logText: string): unknown[] {
  const events = eventsOf(logText)
  let start = -1
  for (let i = 0; i < events.length; i++) if (fieldOf(events[i], 'type') === 'turn/start') start = i
  return start === -1 ? events : events.slice(start + 1)
}
function assistantTextsOf(logText: string): string[] {
  const out: string[] = []
  for (const event of currentTurnEventsOf(logText)) {
    if (fieldOf(event, 'type') !== 'assistant/message') continue
    const content = fieldOf(fieldOf(fieldOf(event, 'data'), 'message'), 'content')
    const parts: readonly unknown[] = Array.isArray(content) ? content : []
    const text = parts.filter(c => fieldOf(c, 'type') === 'text').map(c => textFieldOf(c) ?? '').join('')
    if (text) out.push(text)
  }
  return out
}
/** 收尾哨兵是否已**由当前回合的 assistant 消息**落地——prompt/回执回显/历史回合的哨兵不算数
 *  （BUG-030 根因 + BUG-106 当前回合限定）。 */
export function sentinelInAssistantText(logText: string, sentinel: string): boolean {
  return assistantTextsOf(logText).some(text => text.includes(sentinel))
}
/** 当前回合是否以 `completed` 结束（`turn/end` 显式态；缺席或非 completed = 未结束，fail-loud 不静默放行）。
 *  只认最后 `turn/start` 之后最后一个 `turn/end`（BUG-091：历史 completed 不得为后续 open/failed 回合作证）。 */
export function turnCompleted(logText: string): boolean {
  const ends = currentTurnEventsOf(logText).filter(event => fieldOf(event, 'type') === 'turn/end')
  const last = ends.at(-1)
  return fieldOf(fieldOf(fieldOf(last, 'data'), 'reason'), 'kind') === 'completed'
}
/** 捕获前就绪：夹具期望的 tool/call id 全部挂上客户端才算就绪；0 期望 = 无对象（BUG-027）。 */
export function captureReadyOf(expectedCallIds: unknown, mountedCallIds: unknown): boolean {
  const expected: readonly unknown[] = Array.isArray(expectedCallIds) ? expectedCallIds : []
  const mounted = new Set(Array.isArray(mountedCallIds) ? mountedCallIds : [])
  return expected.every(id => mounted.has(id))
}
export interface ReplaySettlementsVerdict {
  id: 'settlements'
  ok: boolean
  expected: number
  actual: number
  detail: string
}
export function compareReplaySettlements(expectedEvents: unknown, actualEvents: unknown): ReplaySettlementsVerdict {
  const count = (events: unknown): number => (Array.isArray(events) ? events : [])
    .filter(event => fieldOf(event, 'type') === 'assistant/message' || fieldOf(event, 'type') === 'assistant/attempt').length
  const expected = count(expectedEvents)
  const actual = count(actualEvents)
  const ok = expected === actual
  return {
    id: 'settlements',
    ok,
    expected,
    actual,
    detail: ok
      ? `settlements: ${actual}/${expected} 次模型结算全部消费`
      : `settlements: 录制 ${expected} 次模型结算，回放只消费 ${actual} 次`
        + '——有脚本位被别的 llm/stream 消费者偷走（title/摘要/新插件），或回放提前收场；'
        + '修法：把那个消费者在回放 patch 里 disabled，而不是放松本判据',
  }
}
const SPINE_SILENCED = new Set(['session/title', 'session/title-llm-request', 'session-log-deepseek/delivery-accepted'])
const spineFieldText = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return '?'
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return '?'
}
export function loopSpine(events: unknown): string[] {
  const source: readonly unknown[] = Array.isArray(events) ? events : []
  const out: string[] = []
  for (const event of source) {
    const type = fieldOf(event, 'type')
    if (type === 'session') continue
    if (typeof type === 'string' && SPINE_SILENCED.has(type)) continue
    const data = fieldOf(event, 'data')
    if (type === 'tool/call') { out.push(`tool/call ${spineFieldText(fieldOf(data, 'name'))} ${spineFieldText(fieldOf(data, 'callId'))}`); continue }
    if (type === 'turn/end') { out.push(`turn/end ${spineFieldText(fieldOf(fieldOf(data, 'reason'), 'kind'))}`); continue }
    out.push(typeof type === 'string' ? type : '?')
  }
  return out
}
export function compareLoopSpine(expectedEvents: unknown, actualEvents: unknown): ReplayVerdict {
  const expected = loopSpine(expectedEvents)
  const actual = loopSpine(actualEvents)
  let at = 0
  while (at < Math.min(expected.length, actual.length) && expected[at] === actual[at]) at += 1
  const ok = expected.length === actual.length && at === expected.length
  return {
    id: 'spine',
    ok,
    detail: ok
      ? `spine: ${expected.length} 个回环事件逐位一致（类型序 + tool/call name+callId + turn/end reason）`
      : `spine: 录制 ${expected.length} 个回环事件，回放 ${actual.length} 个；首个差异 @${at}：`
        + `期望 ${JSON.stringify(expected[at] ?? '(结束)')}，实得 ${JSON.stringify(actual[at] ?? '(结束)')}`
        + '——掉了/多了回环事件或 turn/end 变了 reason；先看 A 层停在哪，再查回放 patch 是否又多了 llm/stream 消费者',
  }
}
