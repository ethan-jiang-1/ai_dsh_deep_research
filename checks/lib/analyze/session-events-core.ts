// session-events-core.ts — 会话日志事件的**人读摘要**与筛选（agent 的"刚才发生了什么"入口）。
//
// 为什么住 lib：session-events.ts 是 CLI 壳（解析参数/发现会话/打印）；摘要与筛选是纯函数，
// 默认回归可直接断言（tests/session-events.spec.mjs），不需要真日志或子进程。
// 事件形状只取已知稳定字段；未知事件保留 type + 截断 data，不猜语义。

const MAX_TEXT = 160

/** 宽松记录视图：事件/载荷是非结构化 JSON，读取时按对象形态 defensively 取字段。 */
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

/** 文本段判定（`{ type: 'text', text: string }`）→ 文本；其余 → null。 */
function textPartOf(part: unknown): string | null {
  if (fieldOf(part, 'type') !== 'text') return null
  const text = fieldOf(part, 'text')
  return typeof text === 'string' ? text : null
}

/** 内容数组/字符串 → 单行文本（assistant/user message 的 content 形态）。 */
export function textOfContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts: readonly unknown[] = content
  const texts: string[] = []
  for (const part of parts) {
    const text = textPartOf(part)
    if (text !== null) texts.push(text)
  }
  return texts.join(' ')
}

const short = (value: unknown, max = MAX_TEXT): string => {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? '')
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/** 标题人读化：剥掉 harness 兜底标题里的 `<system-reminder>` 前缀噪声（该形态来自
 *  system-reminder 文本被截断充当会话标题，teammate 会话高发），保留 teammate 名等
 *  有效信息。非字符串输入 → ''（fail-soft，与 textOfContent 同口径）。 */
export function readableTitle(title: unknown): string {
  if (typeof title !== 'string') return ''
  return title.replace(/^<system-reminder>\s*/, '')
}

function argsSummary(args: unknown): string {
  if (typeof args === 'string') {
    try { return short(JSON.parse(args)) } catch { return short(args) }
  }
  return short(args)
}

/** 单事件 → `type 摘要`（不含时间；时间由 formatEventLine 提供）。 */
export function eventSummary(event: unknown): string {
  const rawType = fieldOf(event, 'type')
  const type = typeof rawType === 'string' ? rawType : 'unknown'
  const data = fieldOf(event, 'data') ?? {}
  switch (type) {
    case 'tool/call':
      return `tool ${short(fieldOf(data, 'name') ?? '?', 40)} ${argsSummary(fieldOf(data, 'arguments'))}`
    case 'tool/result': {
      const text = textOfContent(fieldOf(fieldOf(data, 'message'), 'content'))
      const isError = fieldOf(data, 'isError')
      const status = typeof isError === 'boolean' && isError ? 'ERROR' : 'ok'
      return text === ''
        ? `result ${status} ${short(fieldOf(data, 'toolCallId') ?? fieldOf(data, 'callId') ?? '', 40)}`
        : `result ${status} ${short(text)}`
    }
    case 'assistant/message':
      return `assistant: ${short(textOfContent(fieldOf(fieldOf(data, 'message'), 'content')))}`
    case 'user/message':
      return `user: ${short(textOfContent(fieldOf(fieldOf(data, 'message'), 'content')))}`
    case 'turn/start':
      return `turn ${short(fieldOf(data, 'turn') ?? '?', 12)} start`
    case 'turn/end':
      return `turn ${short(fieldOf(data, 'turn') ?? '?', 12)} end ${short(fieldOf(fieldOf(data, 'reason'), 'kind') ?? '', 40)}`
    case 'llm/retry':
      return `retry ${short(fieldOf(data, 'provider') ?? '', 40)} ${short(fieldOf(data, 'reason') ?? '', 60)}`
    case 'session': {
      const preset = fieldOf(data, 'agentPreset') ?? fieldOf(data, 'preset')
      return `session${typeof preset === 'string' ? ` preset=${preset}` : ''}`
    }
    case 'session/title':
      return `title ${short(readableTitle(fieldOf(data, 'title') ?? ''))}`
    default:
      return `${type} ${short(data)}`
  }
}

/** 事件时间 → `HH:MM:SS`（epoch ms；缺失/非法 → `--:--:--`）。 */
export function eventClock(event: unknown): string {
  const t = fieldOf(event, 'time')
  if (typeof t !== 'number' || !Number.isFinite(t)) return '--:--:--'
  // 人读时间 = 本机本地时（与 `date`/journal 记账一致）；ISO UTC 会让 CST 用户看到早 8 小时。
  const d = new Date(t)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** 单事件 → 一行 `[HH:MM:SS] type 摘要`。 */
export function formatEventLine(event: unknown): string {
  return `[${eventClock(event)}] ${eventSummary(event)}`
}

/**
 * 筛选：type 子串 + 原文 grep（对 JSON 文本做大小写不敏感包含）。
 * 空筛选 = 原样返回。未知字段不影响。
 * @param events 会话事件数组（非数组按空处理）。
 * @param opts.type event type 子串；opts.grep 原文大小写不敏感包含。
 */
export function filterEvents(events: unknown, { type, grep }: { type?: string; grep?: string } = {}): unknown[] {
  let out: unknown[] = Array.isArray(events) ? events : []
  if (typeof type === 'string' && type !== '') {
    out = out.filter((e) => {
      const kind = fieldOf(e, 'type')
      return typeof kind === 'string' && kind.includes(type)
    })
  }
  if (typeof grep === 'string' && grep !== '') {
    const needle = grep.toLowerCase()
    out = out.filter(e => JSON.stringify(e ?? '').toLowerCase().includes(needle))
  }
  return out
}

/** 尾部 N 条（N 非正/非数 → 全部；不修改入参）。 */
export function tailEvents(events: unknown, n: unknown): unknown[] {
  if (!Array.isArray(events)) return []
  const source: readonly unknown[] = events
  const count = Number(n)
  if (!Number.isFinite(count) || count <= 0) return [...source]
  return source.slice(-count)
}

/** 卡住判定的结论（`lastType`/`openTurn` 取原始事件字段，调用方自行分流）。 */
export interface StuckVerdict {
  stuck: boolean
  reason: 'no-events' | 'no-open-turn' | 'open-turn-idle' | 'open-turn-active'
  idleMs: number
  lastType: unknown
  openTurn: unknown
}

/**
 * 卡住判定（agent 的"这台 run 是不是停了"入口，2026-11-03 D6）：
 * 末位回合未闭合（turn/start 之后没有 turn/end / session/end-seed）且末事件静默超过阈值。
 * 边界：HITL 挂起（awaiting 用户）也是 open turn，但那是"等你"，不是"卡住"——本函数只报
 * idle 事实，调用方结合 `ask`/`hitlPending`（watch-run）分流；无事件/无开回合 → 明确 reason。
 * @param events - 会话事件（`time` = epoch ms；缺失事件不参与判定）。
 * @param now - 当前时刻（测试注入）。
 * @param thresholdMs - 静默阈值（默认 20 分钟）。
 */
export function stuckOf(events: unknown, now = Date.now(), thresholdMs = 20 * 60_000): StuckVerdict {
  const source: readonly unknown[] = Array.isArray(events) ? events : []
  const list = source.filter(event => typeof fieldOf(event, 'time') === 'number')
  if (list.length === 0) return { stuck: false, reason: 'no-events', idleMs: 0, lastType: null, openTurn: null }
  let openTurn: unknown = null
  for (const event of list) {
    const type = fieldOf(event, 'type')
    if (type === 'turn/start') openTurn = fieldOf(fieldOf(event, 'data'), 'turn') ?? null
    else if (type === 'turn/end' || type === 'session/end-seed') openTurn = null
  }
  const last = list[list.length - 1]
  if (last === undefined) return { stuck: false, reason: 'no-events', idleMs: 0, lastType: null, openTurn: null }
  const lastTime = Number(fieldOf(last, 'time'))
  const idleMs = Math.max(0, now - lastTime)
  const lastType = fieldOf(last, 'type')
  if (openTurn === null) return { stuck: false, reason: 'no-open-turn', idleMs, lastType, openTurn: null }
  return {
    stuck: idleMs > thresholdMs,
    reason: idleMs > thresholdMs ? 'open-turn-idle' : 'open-turn-active',
    idleMs, lastType, openTurn,
  }
}
