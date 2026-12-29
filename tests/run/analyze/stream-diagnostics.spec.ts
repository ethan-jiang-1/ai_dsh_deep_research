// stream-diagnostics selection contract: --recent counts model-active sessions, not merely fresh logs.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { analyzeModelAttempts, selectRecentActiveSessions } from '../../../checks/lib/analyze/stream-diagnostics-core.ts'
import type { StreamEventLike } from '../../../checks/lib/analyze/stream-diagnostics-core.ts'

interface DiagnosticEvent {
  readonly type: string
  readonly data?: Readonly<Record<string, unknown>>
}

/** 失败尝试事件：`error.code` 是真实日志字段（`StreamEventLike` 只声明选择面/时间线消费的核心字段，
 *  provider 错误码由核心的 JSON 序列化提取，故本文件按真实形状补声明）。 */
interface FailedAttemptEvent extends StreamEventLike {
  readonly error?: { readonly code: string } | undefined
}

interface SessionEntry {
  readonly id: string
  readonly logPath: string
  readonly mtime: number
}

interface SelectedSession extends SessionEntry {
  readonly events: readonly DiagnosticEvent[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function selectRecent(
  inputEntries: readonly SessionEntry[],
  limit: number,
  reader: (path: string) => { readonly readable: boolean; readonly events?: readonly DiagnosticEvent[] },
): SelectedSession[] {
  const raw: unknown = selectRecentActiveSessions(inputEntries, limit, reader)
  assert.ok(isUnknownArray(raw), 'selectRecentActiveSessions must return an array')
  return raw.map((item) => {
    assert.ok(isRecord(item) && typeof item.id === 'string' && typeof item.logPath === 'string' && typeof item.mtime === 'number')
    assert.ok(isUnknownArray(item.events))
    const evs: DiagnosticEvent[] = item.events.map((ev) => {
      assert.ok(isRecord(ev) && typeof ev.type === 'string')
      return isRecord(ev.data) ? { type: ev.type, data: ev.data } : { type: ev.type }
    })
    return { id: item.id, logPath: item.logPath, mtime: item.mtime, events: evs }
  })
}

const activeEvents = new Map<string, DiagnosticEvent[]>([
  ['new-tool-only', [{ type: 'tool/call', data: { name: 'web_search' } }]],
  ['new-hitl-only', [{ type: 'tool/call', data: { name: 'ask_user_question' } }, { type: 'user/message' }]],
  ['older-failed-model', [{ type: 'assistant/attempt', data: { turn: 1 } }]],
  ['old-retry', [{ type: 'llm/retry', data: { provider: 'test' } }]],
])
const entries: SessionEntry[] = [
  { id: 'new-tool-only', logPath: 'new-tool-only', mtime: 400 },
  { id: 'new-hitl-only', logPath: 'new-hitl-only', mtime: 300 },
  { id: 'older-failed-model', logPath: 'older-failed-model', mtime: 200 },
  { id: 'old-retry', logPath: 'old-retry', mtime: 100 },
]
const readEvents = (path: string) => ({ readable: true, events: activeEvents.get(path) ?? [] })

test('--recent N filters model activity before limiting; tool/HITL-only sessions do not occupy slots', () => {
  const selected = selectRecent(entries, 1, readEvents)
  assert.deepEqual(selected.map(entry => entry.id), ['older-failed-model'])
  const first = selected[0]
  assert.ok(first !== undefined)
  assert.equal(first.events[0]?.type, 'assistant/attempt')
})

test('--recent includes successful assistant messages and retry-only model activity', () => {
  const events = new Map<string, DiagnosticEvent[]>([
    ['assistant-message', [{ type: 'assistant/message' }]],
    ['retry-started', [{ type: 'llm/retry-started' }]],
  ])
  const selected = selectRecent([
    { id: 'assistant-message', logPath: 'assistant-message', mtime: 2 },
    { id: 'retry-started', logPath: 'retry-started', mtime: 1 },
  ], 2, (path: string) => ({ readable: true, events: events.get(path) ?? [] }))
  assert.deepEqual(selected.map(entry => entry.id), ['assistant-message', 'retry-started'])
})

test('successful settlements count in the attempt timeline and recover a preceding failed attempt', () => {
  const events: readonly FailedAttemptEvent[] = [
    { type: 'assistant/attempt', seq: 1, time: 10, data: { turn: 1, step: 1 }, error: { code: 'PROVIDER_ERROR' } },
    { type: 'assistant/message', seq: 4, time: 25, data: { turn: 1, step: 2 } },
  ]
  const analysis = analyzeModelAttempts(events)
  assert.deepEqual(analysis.attempts.map(({ status, code }) => ({ status, code })), [
    { status: 'failed', code: 'PROVIDER_ERROR' },
    { status: 'success', code: null },
  ])
  assert.equal(analysis.fails, 1)
  assert.equal(analysis.endState, 'recovered')
})

test('successful-only histories report one successful model attempt and no failure', () => {
  const analysis = analyzeModelAttempts([
    { type: 'assistant/message', seq: 2, time: 20, data: { turn: 1, step: 1 } },
    { type: 'assistant/message', seq: 5, time: 50, data: { turn: 1, step: 2 } },
  ])
  assert.equal(analysis.attempts.length, 2)
  assert.deepEqual(analysis.attempts.map(attempt => attempt.status), ['success', 'success'])
  assert.equal(analysis.fails, 0)
  assert.equal(analysis.endState, 'alive-or-idle')
})

test('terminal failure remains dead when no later successful provider settlement exists', () => {
  const events: readonly FailedAttemptEvent[] = [
    { type: 'assistant/message', seq: 1, time: 10, data: { turn: 1, step: 1 } },
    { type: 'assistant/attempt', seq: 4, time: 40, data: { turn: 1, step: 2 }, error: { code: 'STREAM_ERROR' } },
  ]
  const analysis = analyzeModelAttempts(events)
  assert.equal(analysis.fails, 1)
  assert.equal(analysis.endState, 'dead')
})
test('--recent skips unreadable logs and preserves newest-first order', () => {
  const selected = selectRecent([
    { id: 'unreadable', logPath: 'unreadable', mtime: 3 },
    { id: 'active-newer', logPath: 'active-newer', mtime: 2 },
    { id: 'active-older', logPath: 'active-older', mtime: 1 },
  ], 1, (path: string) => (path === 'unreadable'
    ? { readable: false, events: [] }
    : { readable: true, events: [{ type: 'assistant/message' }] }))
  assert.deepEqual(selected.map(entry => entry.id), ['active-newer'])
})

test('--recent falls back to one result when the requested count is invalid', () => {
  const selected = selectRecent([
    { id: 'active-newer', logPath: 'active-newer', mtime: 2 },
    { id: 'active-older', logPath: 'active-older', mtime: 1 },
  ], Number.NaN, () => ({ readable: true, events: [{ type: 'assistant/message' }] }))
  assert.deepEqual(selected.map(entry => entry.id), ['active-newer'])
})
