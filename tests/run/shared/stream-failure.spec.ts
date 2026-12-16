// 流畸形死亡折算回归（stream-failure）——BUG-023 修复①的判据面。
// 真实事件形状（session-e0408634 实录）：末位 turn/end error(MALFORMED) → dead；
// 其后新 turn/start → 不打扰；成功 turn/end / 其他错误码 / 空事件 → 不误报。
// 负例留证 2026-10-13：BUG-023——删掉 MALFORMED_RESPONSE 终结识别或忽略其后新 turn/start →
//   死亡回合漏报或重试中误报，下方用例红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { streamFailureOf } from '../../../packages/deep-research-pack/src/lib/events/stream-failure.ts'

const malformedTurnEnd = (seq: number, turn = 1) => ({
  type: 'turn/end', seq,
  data: { turn, reason: { kind: 'error', error: { message: 'DeepSeek Messages stream: event precedes message_start', code: 'MALFORMED_RESPONSE' } } },
})
const okTurnEnd = (seq: number, turn = 1) => ({ type: 'turn/end', seq, data: { turn, reason: { kind: 'stop' } } })

test('末位 turn/end 为 MALFORMED 且无新回合 → dead（真实死亡形态，BUG-023）', () => {
  const s = streamFailureOf([
    { type: 'turn/start', seq: 6, data: { turn: 1 } },
    { type: 'user/message', seq: 10, data: { content: [{ type: 'text', text: '研究一下' }] } },
    { type: 'assistant/attempt', seq: 17, data: { turn: 1, step: 1, stream: [{ type: 'chunk', chunk: { type: 'finish', reason: { kind: 'error', failure: { code: 'MALFORMED_RESPONSE', message: 'x' } } } }] } },
    malformedTurnEnd(20),
  ])
  assert.equal(s.dead, true)
  assert.equal(s.code, 'MALFORMED_RESPONSE')
  assert.ok(s.message !== null)
  assert.match(s.message, /event precedes message_start/)
})

test('死亡后有新 turn/start（重试回合在跑）→ 不打扰', () => {
  const s = streamFailureOf([malformedTurnEnd(20), { type: 'turn/start', seq: 30, data: { turn: 2 } }])
  assert.equal(s.dead, false)
})

test('末位回合成功 / 其他错误码 / 空事件 / 无 turn/end → 不误报', () => {
  assert.equal(streamFailureOf([okTurnEnd(20)]).dead, false)
  assert.equal(streamFailureOf([{ type: 'turn/end', seq: 20, data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT', message: 'x' } } } }]).dead, false)
  assert.equal(streamFailureOf([]).dead, false)
  assert.equal(streamFailureOf([{ type: 'user/message', seq: 1, data: {} }]).dead, false)
})

test('多回合：先成功后死亡 → dead；先死亡后成功 → 不 dead（时序取末位）', () => {
  assert.equal(streamFailureOf([okTurnEnd(10), malformedTurnEnd(20, 2)]).dead, true)
  assert.equal(streamFailureOf([malformedTurnEnd(10), okTurnEnd(20, 2)]).dead, false)
})

test('0.2.2 CONTENT_REFUSED 内容拒绝触发显式流失败提示（不静默吞掉）', () => {
  const s = streamFailureOf([
    { type: 'turn/end', seq: 20, data: { turn: 1, reason: { kind: 'error', error: { code: 'CONTENT_REFUSED', message: 'response refused by safety filter' } } } },
  ])
  assert.equal(s.dead, true)
  assert.equal(s.code, 'CONTENT_REFUSED')
  assert.match(s.message ?? '', /refused/)
})

// 负例留证 2026-12-16：BUG-832——把 STREAM_FAILURE_CODES 里的 INVALID_TOOL_ARGUMENTS 删掉 → 本用例报 dead=false/code=null 红；还原 → 绿。
test('BUG-832：INVALID_TOOL_ARGUMENTS 重试耗尽的末位 turn/end → dead；后跟新 turn/start → 不打扰', () => {
  const invalidEnd = {
    type: 'turn/end',
    seq: 20,
    data: { turn: 1, reason: { kind: 'error', error: { code: 'INVALID_TOOL_ARGUMENTS', message: 'tool arguments are not a JSON object' } } },
  }
  const dead = streamFailureOf([invalidEnd])
  assert.equal(dead.dead, true)
  assert.equal(dead.code, 'INVALID_TOOL_ARGUMENTS')
  assert.equal(streamFailureOf([invalidEnd, { type: 'turn/start', seq: 30, data: { turn: 2 } }]).dead, false)
})
