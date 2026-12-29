// session-events-core.ts — 会话日志事件的**人读摘要**与筛选（agent 的"刚才发生了什么"入口）。
//
import { fieldOf } from '../shared/unknown-readers.ts'
const MAX_TEXT = 160
function textPartOf(part: unknown): string | null {
  if (fieldOf(part, 'type') !== 'text') return null
  const text = fieldOf(part, 'text')
  return typeof text === 'string' ? text : null
}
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
export function eventSummary(event: unknown): string {
  const rawType = fieldOf(event, 'type')
  const type = typeof rawType === 'string' ? rawType : 'unknown'
  const data = fieldOf(event, 'data') ?? {}
  switch (type) {
    case 'tool/call':
      return `tool ${short(fieldOf(data, 'name') ?? '?', 40)} ${argsSummary(fieldOf(data, 'arguments'))}`
    case 'tool/result': {
      const message = fieldOf(data, 'message')
      const text = textOfContent(fieldOf(message, 'content'))
      // BUG-901：v4 的 isError 在 data.message.isError（旧 data.isError 兼容 fallback）。
      const isError = fieldOf(message, 'isError') ?? fieldOf(data, 'isError')
      const status = typeof isError === 'boolean' && isError ? 'ERROR' : 'ok'
      return text === ''
        ? `result ${status} ${short(fieldOf(message, 'toolCallId') ?? fieldOf(data, 'toolCallId') ?? fieldOf(data, 'callId') ?? '', 40)}`
        : `result ${status} ${short(text)}`
    }
    case 'assistant/message':
      return `assistant: ${short(textOfContent(fieldOf(fieldOf(data, 'message'), 'content')))}`
    case 'user/message':
      // BUG-901：v4 user/message 的 data 就是 message（content 直接挂 data）；旧 data.message 兼容 fallback。
      return `user: ${short(textOfContent(fieldOf(data, 'content') ?? fieldOf(fieldOf(data, 'message'), 'content')))}`
    case 'turn/start':
      return `turn ${short(fieldOf(data, 'turn') ?? '?', 12)} start`
    case 'turn/end':
      return `turn ${short(fieldOf(data, 'turn') ?? '?', 12)} end ${short(fieldOf(fieldOf(data, 'reason'), 'kind') ?? '', 40)}`
    case 'llm/retry':
      return `retry ${short(fieldOf(data, 'provider') ?? '', 40)} ${short(fieldOf(data, 'reason') ?? '', 60)}`
    case 'session': {
      // BUG-901：v4 header 的 agentPreset 是顶层字段（旧 data.agentPreset 兼容 fallback）。
      const preset = fieldOf(event, 'agentPreset') ?? fieldOf(data, 'agentPreset') ?? fieldOf(data, 'preset')
      return `session${typeof preset === 'string' ? ` preset=${preset}` : ''}`
    }
    case 'session/title':
      return `title ${short(readableTitle(fieldOf(data, 'title') ?? ''))}`
    default:
      return `${type} ${short(data)}`
  }
}
export function eventClock(event: unknown): string {
  const t = fieldOf(event, 'time')
  if (typeof t !== 'number' || !Number.isFinite(t)) return '--:--:--'
  const d = new Date(t)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
export function formatEventLine(event: unknown): string {
  return `[${eventClock(event)}] ${eventSummary(event)}`
}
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
export function tailEvents(events: unknown, n: unknown): unknown[] {
  if (!Array.isArray(events)) return []
  const source: readonly unknown[] = events
  const count = Number(n)
  if (!Number.isFinite(count) || count <= 0) return [...source]
  return source.slice(-count)
}
export interface StuckVerdict {
  stuck: boolean
  reason: 'no-events' | 'no-open-turn' | 'open-turn-idle' | 'open-turn-active'
  idleMs: number
  lastType: unknown
  openTurn: unknown
}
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
