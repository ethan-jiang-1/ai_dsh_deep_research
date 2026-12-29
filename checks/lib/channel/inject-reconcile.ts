// checks/lib/channel/inject-reconcile.ts —— 「注入的消息是否真的落进会话日志」的纯判据（BUG-021 修复核心）。
//
// （BUG-021 三次现场即此形态）。会话日志是权威落点（model-visible ⟺ logged 的对偶），
//   · `tests/run/channel/inject-reconcile.spec.ts`（keyless 契约测试；用例即负例留证）
import { recordOf } from '../shared/unknown-readers.ts'
const INJECT_EVENT_TYPES = ['user/message']
function textOf(data: unknown): string {
  const record = recordOf(data)
  if (record === null) return ''
  if (Array.isArray(record.content)) {
    const parts: readonly unknown[] = record.content
    const texts: string[] = []
    for (const part of parts) {
      const partRecord = recordOf(part)
      if (partRecord === null || partRecord.type !== 'text' || typeof partRecord.text !== 'string') continue
      texts.push(partRecord.text)
    }
    return texts.join('')
  }
  return typeof record.text === 'string' ? record.text : ''
}
export interface ReconcileInjectedMessageInput {
  events: unknown
  text: unknown
  sinceMs?: number
  types?: readonly string[]
}
export interface ReconcileInjectedMessageResult {
  landed: boolean
  seq: number | null
  at: number | null
  scanned: number
  reason: 'not-found' | 'empty-text' | 'no-events' | 'landed'
}
export function reconcileInjectedMessage({
  events,
  text,
  sinceMs = 0,
  types = INJECT_EVENT_TYPES,
}: ReconcileInjectedMessageInput): ReconcileInjectedMessageResult {
  const out: ReconcileInjectedMessageResult = { landed: false, seq: null, at: null, scanned: 0, reason: 'not-found' }
  if (typeof text !== 'string' || text.trim() === '') {
    out.reason = 'empty-text' // includes('') 恒真——空串必须显式拒绝，不给假绿
    return out
  }
  if (!Array.isArray(events)) {
    out.reason = 'no-events'
    return out
  }
  const wanted = new Set(types)
  const list: readonly unknown[] = events
  for (const event of list) {
    const record = recordOf(event)
    if (record === null) continue
    if (typeof record.type !== 'string' || !wanted.has(record.type)) continue
    if (typeof record.time !== 'number' || record.time < sinceMs) continue
    out.scanned++
    if (textOf(record.data).includes(text)) {
      out.landed = true
      out.seq = typeof record.seq === 'number' ? record.seq : null
      out.at = record.time
      out.reason = 'landed'
    }
  }
  return out
}
