// 组装请求面逐条比较（persona 全文 / 全部 request/header / 四处 user/message 注入）。
// 消费 = snapshot-replay.entry B 层；比对面与判据集正本 = snapshots/README（声明不能削减比对面凑绿）。
// Pure comparison of durable model-visible request assembly, in event order.
//
// 2026-11-30 起**两侧在进入本件前都已是投影态**（shared/replay-project：fixture 由录制器/迁移器写成
// 归一化不动点，live 日志由入口先 projectLog 再送进来）。此前 normalizeRuntime 的 5 条句式正则
// （gui-port / harness-root / workspace-root / cwd / pack-root）因此退役：它们存在的原因正是 fixture 里
// 带着易变值、只能在比对时擦；句式一变正则就静默失配。位置身份现在由写入侧换成**带类型的令牌**
// （`{{cwd}}`/`{{dsh-home}}`/`{{repo-root}}`/`{{gui-port}}`，精确串替换），句式与其余正文仍逐字全等——
// 改前缀或删行照样红（两侧令牌相同、句式不同即不等）。
import { projectTimeContext } from './replay-project.ts'

/** 宽松记录视图：会话事件是 JSON 行解码产物，读取时按对象形态防御。 */
type LooseRecord = { readonly [key: string]: unknown }

/** unknown → 可读记录；非对象（含数组）→ null。 */
function asLooseRecord(value: unknown): LooseRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as LooseRecord : null
}

/** 取记录字段；非对象或字段缺席 → undefined（不抛）。 */
function fieldOf(value: unknown, key: string): unknown {
  const record = asLooseRecord(value)
  return record === null ? undefined : record[key]
}

/** 取文本段字段（`{ text: string }`）→ 文本；非字符串 → null。 */
function textFieldOf(part: unknown): string | null {
  const text = fieldOf(part, 'text')
  return typeof text === 'string' ? text : null
}

/** JSON 序列化时按键排序（值按原序递归——数组顺序即判据的一部分）。 */
const stableKeyOf = (_key: string, item: unknown): unknown => {
  const record = asLooseRecord(item)
  if (record === null) return item
  return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]))
}

// 事件是 JSON 解码产物：唯一可能序列化成 undefined 的形态是 `undefined` 本身（函数/symbol 不进日志）。
const stableStringify = (value: unknown): string => (value === undefined ? '' : JSON.stringify(value, stableKeyOf))

/** 比较判据的结论（`id` = 比对面名；`detail` = 人读差异）。 */
export interface ReplayVerdict {
  id: string
  ok: boolean
  detail: string
}

/** request/header 的比对面（provider/model + 全量工具表；会话调参不比）。 */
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

// persona / runtime-context：两侧已投影，零归一化——persona 无可变令牌（0.2.1 起 boot 身份不再嵌进
// persona 正文），runtime-context 的位置值已是令牌。留着旧 replace = 死规则（永不命中 = 假装在防漂移）。
// No SHA, URL, path, or date in persona/manual/schema text is normalized.
const normalizePersona = (text: string): string => text
const normalizeRuntime = (text: string): string => text

// time-context：墙钟物理上不可复现——判据 = 结构（turn/step）。单一正本 = shared/replay-project.projectTimeContext
// （写入侧同一函数，故 fixture 里已是 `time-context:turn=N;step=M`，此处再投影是幂等空操作）。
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
    return { ...asLooseRecord(part), text: normalize(text) }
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

// Kinds the compared judges own. A model-visible injection outside this set is uncovered:
// it must be added to the compared set here (and the baseline re-recorded) rather than accepted.
const JUDGED_KINDS = new Set(['system-prompt', 'agent-instructions', 'skill-catalog', 'runtime-context', 'time-context'])

// Both message families carry source-attributed injections; watching only user/message left the
// system/message half of the same blind spot open (review finding on BUG-018's failure class).
// 返回 Set<string>：`kind` 是模型可见的注入类别名（非字符串/`user` 一律滤掉），供下方与判据集对账。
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

/**
 * Injection kinds present in the logs that no compared judge covers.
 * Falsifiable invariant, not a tautology: a re-recorded baseline carrying an unregistered kind
 * makes this non-empty, forcing the kind into the compared set before it can be trusted.
 * @param events Parsed session events.
 * @returns Sorted uncovered injection kinds.
 */
export function unjudgedInjectionKinds(events: readonly unknown[]): string[] {
  return [...injectionKindsOf(events)].filter(kind => !JUDGED_KINDS.has(kind)).sort()
}

/**
 * Injection kinds the replay carries that the reviewed baseline never had.
 * A new model-visible injector must enter the compared set with a re-recorded baseline;
 * silently ignoring it would recreate the "advertised coverage exceeds actual" defect.
 * @param expectedEvents Parsed session events from the reviewed baseline.
 * @param actualEvents Parsed session events from the replay.
 * @returns Sorted kinds injected in the replay but absent from the baseline.
 */
export function unexpectedInjectionKinds(expectedEvents: readonly unknown[], actualEvents: readonly unknown[]): string[] {
  const baseline = injectionKindsOf(expectedEvents)
  return [...injectionKindsOf(actualEvents)].filter(kind => !baseline.has(kind)).sort()
}

/**
 * Compare every persona, header and required injected-message occurrence independently.
 * Source ids/digests and event timestamps are bookkeeping; message content is compared.
 * Headers compare provider/model and complete tool schemas; session tuning is excluded.
 * @param expectedEvents Parsed session events from the reviewed baseline.
 * @param actualEvents Parsed session events from the replay.
 * @returns Six ordered verdicts.
 */
export function compareReplayRequests(expectedEvents: readonly unknown[], actualEvents: readonly unknown[]): ReplayVerdict[] {
  const injections = ['agent-instructions', 'skill-catalog', 'runtime-context', 'time-context']
    .map(kind => ({ kind, expected: contentOf(expectedEvents, 'user/message', kind), actual: contentOf(actualEvents, 'user/message', kind) }))
    // agent-instructions 只在用户项目有 AGENTS.md 时出现（D40 后产品手册改走 runtime context）；
    // 两侧都缺席 = 该场景没有项目指令，跳过而不判红。
    .filter(({ kind, expected, actual }) => !(kind === 'agent-instructions' && expected.length === 0 && actual.length === 0))
  return [
    compare('persona', contentOf(expectedEvents, 'system/message', 'system-prompt'), contentOf(actualEvents, 'system/message', 'system-prompt')),
    compare('headers', headersOf(expectedEvents), headersOf(actualEvents)),
    ...injections.map(({ kind, expected, actual }) => compare(kind, expected, actual)),
  ]
}

// ── 回合落定判据（BUG-030 正修；单一正本）──────────────────────────────────────────────
// 消费 = snapshot-replay.entry A 层（"回放回合是否走完"）+ tools/record/record-role-fixture（录制收尾）。
// 为什么必须单独成件：哨兵字样**写在录制 prompt 里**，用"全文 includes"判回合完成会在 user/message
// 一落盘时立刻放行（BUG-030 实测：A 层提前放行 → 后续层在回合在飞时执行 → 渲染金标准缺末行）。

/** 会话日志文本 → 事件清单（坏行跳过；只保留真值——空行/解码为 null 的行不算事件）。 */
function eventsOf(logText: string): unknown[] {
  const parsed: unknown[] = []
  for (const line of logText.split('\n')) {
    if (line === '') { parsed.push(null); continue }
    try { parsed.push(JSON.parse(line)) } catch { parsed.push(null) }
  }
  return parsed.filter(item => Boolean(item))
}

/** 当前回合事件 = 最后一个 `turn/start` 之后（无 start 的旧日志退化为全量）。 */
function currentTurnEventsOf(logText: string): unknown[] {
  const events = eventsOf(logText)
  let start = -1
  for (let i = 0; i < events.length; i++) if (fieldOf(events[i], 'type') === 'turn/start') start = i
  return start === -1 ? events : events.slice(start + 1)
}

/** 会话日志文本 → **当前回合**的 assistant 消息文本清单（`data.message.content` 的 text 项拼接）。 */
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

/** 回放「脚本位全消费」判据的结论。 */
export interface ReplaySettlementsVerdict {
  id: 'settlements'
  ok: boolean
  expected: number
  actual: number
  detail: string
}

/**
 * 回放「脚本位全消费」判据（DSH `assertConsumed` 的本仓等价物）。
 *
 * 为什么需要：`@deepseek-ai/dsh-llm-replay` 按 first-call 序把录制脚本绑给会话；**任何**别的 llm/stream
 * 消费者（title LLM、摘要、未来新插件）先发一次调用就会偷走一个脚本位，而回放仍可能"走通"——只是少走了
 * 若干步。失败类原型见 `snapshot-replay.entry` 头注（3 次搜索只回放 2 次）。当时修法是禁用 title
 * **没有计数断言**；本函数补上：录制多少次模型结算，live 就必须消费多少次，双向都不许偏。
 *
 * 结算 = `assistant/message`（成功落定）或 `assistant/attempt`（含被重试/失败的一次流）。
 */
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

// ── 回环脊柱（A·spine）：录制会话「既是输入也是输出」的结构半边（vendor corpus note：
// "the normalized re-persisted result must equal the fixture"）。本仓回放对工具结果正文不可逐字比
// （A 层离线：web_fetch 实得 ≠ 录制），故比**结构**：事件类型序列 + tool/call 的 name+callId + turn/end 的 reason。
// 剔除的三类由回放 patch **刻意**改写（禁 title LLM → 少 title-llm-request / 一次 title 更新；
// delivery-accepted 随 LLM 消费者数走）——它们是 harness 侧簿记，不是 agent loop 的行为。
// 抓什么：掉了 tool/call 或 tool/result、step/end 缺席、turn/end 变成非 completed、多出一次用户注入。
const SPINE_SILENCED = new Set(['session/title', 'session/title-llm-request', 'session-log-deepseek/delivery-accepted'])

/** 脊柱字段的字符串面（`name`/`callId`/`reason.kind`）：非字符串按显式序列化，绝不落 `[object Object]`。 */
const spineFieldText = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return '?'
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return '?'
}

/** 事件清单 → 脊柱序列（字符串化便于逐位 diff）。 */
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

/**
 * 回环脊柱逐位比对。首个差异点名位置与两侧（掉事件 / 乱序 / 换 reason 都红）。
 * @param expectedEvents 基线事件清单
 * @param actualEvents 回放事件清单
 */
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
