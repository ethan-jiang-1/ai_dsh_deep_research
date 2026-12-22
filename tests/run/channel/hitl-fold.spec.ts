// hitl-fold 回归 — HITL 挂起折算（keyless；v5 谓词 = 末位 ask 状态机：0.2.0 timed ask-user
// 适配——timed 超时落定〔tool/result 带 "pending":true〕后问题仍可答 = 仍挂起；agent 自身
// 事件不关闭 ask；answers 形态 result / 其后的 user/message 才关闭。legacy 在飞 = 其后无事件。）
//
// 负例留证 2026-10-09：BUG-002——deriveAnchors 判型退化（尾位无签名 ask / HITL1 重发误归
//   「交付审阅」pending——即 BUG-002 原始误标形态）→ 本文件两条 BUG-002 测齐红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { askKindOf, deriveAnchors, foldHitlPending } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { toolCall, toolResult } from '../../fixtures/events.ts'

// 事件构造走 tests/fixtures/events.ts（wire 正本）；本文件的语义包装（v5 谓词的形态 defaults）留下。
const ask = (time: number | string | undefined, callId = 'call_1') => toolCall({ name: 'ask_user_question', callId, ...(time !== undefined ? { time } : {}) })
const other = (name: string) => toolCall({ name, time: '2026-09-25T10:00:00Z' })
const askWithQs = (n: number, time: number | string) => toolCall({
  name: 'ask_user_question',
  arguments: { questions: Array.from({ length: n }, () => ({})) },
  time,
})
type AnchorsResult = ReturnType<typeof deriveAnchors>
const anchorAt = (anchors: AnchorsResult, index: number): AnchorsResult[number] => {
  const anchor = anchors[index]
  assert.ok(anchor !== undefined, `anchors[${index}] must exist`)
  return anchor
}
/** timed 超时落定的 tool/result（对应该 ask 的 callId，正文带 pending:true 标记）。 */
const timedPendingResult = (callId = 'call_1') => toolResult({
  callId,
  text: JSON.stringify({ pending: true, callId, message: 'No answer batch arrived before the timeout.' }),
  time: '2026-09-25T12:10:00Z',
})
/** answers 形态的 tool/result（已答）。 */
const answeredResult = (callId = 'call_1') => toolResult({
  callId,
  text: JSON.stringify({ answers: [{ id: 'q1', selected: ['a'] }] }),
  time: '2026-09-25T12:01:00Z',
})

test('末位是未答的 ask_user_question → 挂起（legacy 在飞）', () => {
  const r = foldHitlPending([other('web_search'), ask('2026-09-25T12:00:00Z')])
  assert.deepEqual(r, { pending: true, since: '2026-09-25T12:00:00Z' })
})

test('ask 的 answers 形态 result / 其后的 user-question-reply → 关闭（已答/迟到答复）', () => {
  assert.equal(foldHitlPending([ask('t'), answeredResult()]).pending, false)
  // BUG-900：vendor 的 settle 判据 = source.kind === 'user-question-reply'（普通 user 消息不清）。
  assert.equal(foldHitlPending([ask('t'), { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'call_1' } } }]).pending, false)
  assert.equal(foldHitlPending([ask('t'), timedPendingResult(), { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'call_1' } } }]).pending, false)
})

test('v5·timed：超时落定（pending:true result）→ 仍挂起（问题保持可答）', () => {
  const r = foldHitlPending([ask('2026-09-25T12:00:00Z'), timedPendingResult()])
  assert.deepEqual(r, { pending: true, since: '2026-09-25T12:00:00Z' })
})

test('v5·timed：超时落定后 agent 自身事件（assistant/其他工具/step/turn 边界）不关闭 → 仍挂起', () => {
  const events = [ask('t'), timedPendingResult(), { type: 'assistant/message' }, other('web_search'),
    { type: 'tool/result' }, { type: 'step/end' }, { type: 'turn/end' }]
  assert.equal(foldHitlPending(events).pending, true)
})

test('v5：他者 callId 的 result 不关闭（并行工具交错）；对不上 callId 的匿名 result 不关闭', () => {
  assert.equal(foldHitlPending([ask('t', 'call_A'), { type: 'tool/result', data: { message: { toolCallId: 'call_B', content: [{ type: 'text', text: 'ok' }] } } }]).pending, true)
  assert.equal(foldHitlPending([ask('t'), { type: 'tool/result' }]).pending, true)
})

test('v5：多 ask 取末位（前位 ask 的状态不参与判定）', () => {
  assert.equal(foldHitlPending([ask('t1', 'c1'), answeredResult('c1'), ask('t2', 'c2'), timedPendingResult('c2')]).pending, true)
  assert.equal(foldHitlPending([ask('t1', 'c1'), timedPendingResult('c1'), ask('t2', 'c2'), answeredResult('c2')]).pending, false)
})

test('末位是其他工具调用 / assistant 消息 → 不挂起', () => {
  assert.equal(foldHitlPending([other('spawn_teammate')]).pending, false)
  assert.equal(foldHitlPending([{ type: 'assistant/message' }]).pending, false)
})

test('空事件 / 畸形输入 → fail-soft 不挂起不崩', () => {
  assert.equal(foldHitlPending([]).pending, false)
  assert.equal(foldHitlPending([null, undefined, 'x', 42]).pending, false)
  assert.equal(foldHitlPending([{ type: 'tool/call' }]).pending, false)
  assert.equal(foldHitlPending([{ data: { name: 'ask_user_question' } }]).pending, false)
})

test('挂起事件缺 time 字段 → pending 仍真、since 为 undefined', () => {
  assert.deepEqual(foldHitlPending([ask(undefined)]), { pending: true, since: undefined })
})

test('v4 形态：ask 之后落了 session/title 元数据事件 → 仍挂起（从尾扫跳过 session/*）', () => {
  const r = foldHitlPending([other('todo_write'), ask('2026-09-25T12:00:00Z'), { type: 'session/title' }])
  assert.deepEqual(r, { pending: true, since: '2026-09-25T12:00:00Z' })
})

test('尾部全是 session/* 元数据 → 一路向前找到回合事件判定', () => {
  assert.equal(foldHitlPending([{ type: 'session/title' }, { type: 'session/x' }, other('web_search')]).pending, false)
  assert.equal(foldHitlPending([{ type: 'session/title' }, ask('t')]).pending, true)
})

// ── deriveAnchors（锚点入轨，RFC cockpit-flow-face；混合折算——passed 走文件事实、pending 走尾窗）──

test('无 ask 无文件事实 → 双 upcoming（不虚构 passed）', () => {
  const anchors = deriveAnchors([other('web_search')])
  assert.deepEqual(anchors.map(a => [a.label, a.state]), [['立项确认', 'upcoming'], ['交付审阅', 'upcoming']])
})

test('尾位未答 ask（bundle 未建）→ 立项确认 pending 带问数、交付审阅 upcoming', () => {
  const anchors = deriveAnchors([other('web_search'), askWithQs(3, 't')])
  assert.equal(anchorAt(anchors, 0).state, 'pending')
  assert.equal(anchorAt(anchors, 0).questions, 3)
  assert.equal(anchorAt(anchors, 1).state, 'upcoming')
})

test('passed 由文件事实承载（尾窗里没有 ask 也能正确显示——快照 DEFAULT_MAX_MESSAGES=50）', () => {
  assert.deepEqual(deriveAnchors([other('web_search')], { question: true, delivered: true }).map(a => a.state), ['passed', 'passed'])
  assert.deepEqual(deriveAnchors([other('web_search')], { question: true, delivered: false }).map(a => a.state), ['passed', 'upcoming'])
})

test('立项已落盘 + 尾位无签名 ask → 契约外「中途确认」第三锚（BUG-002：不再误标成交付审阅）', () => {
  const anchors = deriveAnchors([askWithQs(1, 't')], { question: true, delivered: false })
  assert.deepEqual(anchors.map(a => [a.label, a.state]), [['立项确认', 'passed'], ['交付审阅', 'upcoming'], ['中途确认', 'pending']])
  assert.equal(anchorAt(anchors, 2).questions, 1)
})

test('BUG-002 主场景：timed 超时后 lead 重发 HITL1 三问（研究类型签名）→ 立项确认 re-open pending，不误标交付审阅', () => {
  const hitl1ReAsk = { type: 'tool/call', data: { name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'research_type', header: '研究类型' }] }) } }
  const anchors = deriveAnchors([hitl1ReAsk], { question: true, delivered: false })
  assert.deepEqual(anchors.map(a => [a.label, a.state]), [['立项确认', 'pending'], ['交付审阅', 'upcoming']])
  assert.equal(anchorAt(anchors, 0).questions, 1)
})

test('HITL2 定稿卡签名（按现稿定稿）→ 交付审阅 pending', () => {
  const hitl2Ask = { type: 'tool/call', data: { name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'finalize', options: [{ label: '按现稿定稿（Recommended）' }] }] }) } }
  const anchors = deriveAnchors([hitl2Ask], { question: true, delivered: false })
  assert.deepEqual(anchors.map(a => [a.label, a.state]), [['立项确认', 'passed'], ['交付审阅', 'pending']])
})

test('HITL2 新措辞（定稿（按现稿交付））→ 交付审阅 pending；旧措辞仍判交付审阅（历史别名）', () => {
  const askNew = { type: 'tool/call', data: { name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'finalize', options: [{ label: '定稿（按现稿交付）(Recommended)' }, { label: '补研究（补哪块看报告末节；会出新版本）' }, { label: '改说法（只改措辞，版本不变）' }] }] }) } }
  assert.deepEqual(deriveAnchors([askNew], { question: true, delivered: false }).map(a => [a.label, a.state]), [['立项确认', 'passed'], ['交付审阅', 'pending']])
  const askOld = { type: 'tool/call', data: { name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'finalize', options: [{ label: '按现稿定稿（Recommended）' }] }] }) } }
  assert.deepEqual(deriveAnchors([askOld], { question: true, delivered: false }).map(a => [a.label, a.state]), [['立项确认', 'passed'], ['交付审阅', 'pending']])
})

test('交付后再来的挂起 ask（契约外）→ 如实缀第三锚 中途确认', () => {
  const anchors = deriveAnchors([askWithQs(2, 't')], { question: true, delivered: true })
  assert.equal(anchors.length, 3)
  assert.equal(anchorAt(anchors, 2).label, '中途确认')
  assert.equal(anchorAt(anchors, 2).state, 'pending')
  assert.equal(anchorAt(anchors, 2).questions, 2)
})

test('deriveAnchors 畸形输入 fail-soft（截断 JSON 问数 = 0、永不 throw）', () => {
  assert.equal(deriveAnchors([]).length, 2)
  assert.equal(deriveAnchors([null, 42, { type: 'tool/call' }]).length, 2)
  assert.equal(anchorAt(deriveAnchors([{ type: 'tool/call', data: { name: 'ask_user_question', arguments: '{"questions": [截断' } }]), 0).state, 'pending')
})

test('V7 M8 hitl1_plan（2B 计划确认卡）与中英文文案变体统一归属 hitl1', () => {
  const byId = toolCall({
    name: 'ask_user_question',
    arguments: { questions: [{ id: 'hitl1_plan', header: '确认计划', options: [{ label: '继续' }] }] },
  })
  assert.equal(askKindOf(byId.data.arguments), 'hitl1')
  assert.deepEqual(deriveAnchors([byId], { question: true, delivered: false }).map(a => [a.label, a.state]), [['立项确认', 'pending'], ['交付审阅', 'upcoming']])

  const byZhOption = { questions: [{ id: 'confirm', options: [{ label: '按计划开跑（Recommended）' }, { label: '修订计划' }] }] }
  assert.equal(askKindOf(byZhOption), 'hitl1')

  const byEnOption = { questions: [{ id: 'confirm', options: [{ label: 'Run as planned (Recommended)' }, { label: 'Revise plan' }] }] }
  assert.equal(askKindOf(byEnOption), 'hitl1')
})

// 负例留证 2026-12-20：BUG-884——hitl-fold 的 user/message 分支不查 source.kind、TOOL_OUTCOME_UNKNOWN
// 结果被当普通终态关闭 pending。修复后两者都不关闭；真人 source.kind=user 与正常 answers 仍关闭。
test('BUG-884 foldHitlPending：非人类消息 / TOOL_OUTCOME_UNKNOWN 保持 pending', () => {
  assert.equal(foldHitlPending([ask('t'), { type: 'user/message', data: { source: { kind: 'time-context' } } }]).pending, true)
  assert.equal(foldHitlPending([ask('t'), { type: 'user/message', data: { source: { kind: 'guard' } } }]).pending, true)
  assert.equal(foldHitlPending([ask('t'), {
    type: 'tool/result',
    data: {
      message: { toolCallId: 'call_1', isError: true, content: [{ type: 'text', text: 'interrupted after recorded' }] },
      error: { name: 'ToolOutcomeUnknownError', code: 'TOOL_OUTCOME_UNKNOWN' },
    },
  }]).pending, true)
  assert.equal(foldHitlPending([ask('t'), { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'call_1' } } }]).pending, false, '迟到答复仍关闭')
  assert.equal(foldHitlPending([ask('t'), { type: 'user/message', data: { source: { kind: 'user' } } }]).pending, true, '普通 user 消息不清 pending（BUG-900）')
})


// 负例留证 2026-12-21：BUG-900——vendor 的 user/message settle 判据是 source.kind === 'user-question-reply'
// 且 callId 命中；pack 却把 source.kind === 'user' 当「已应」→ 迟到答复永不清 pending，普通 user 消息反而清掉。
test('BUG-900 foldHitlPending：user-question-reply 迟到答复清 pending，普通 user 消息不清', () => {
  const late = { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'call_1' } } }
  assert.equal(foldHitlPending([ask('t'), late]).pending, false, '迟到答复（user-question-reply）清 pending')
  assert.equal(foldHitlPending([ask('t'), { type: 'user/message', data: { source: { kind: 'user' } } }]).pending, true, '普通 user 消息不清 pending（vendor 语义）')
  assert.equal(foldHitlPending([ask('t'), { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'other' } } }]).pending, true, 'callId 不匹配不清')
  assert.equal(foldHitlPending([ask('t'), timedPendingResult(), late]).pending, false, 'timed pending 后迟到答复仍清')
})

// 负例留证 2026-12-22：BUG-1057 — findLastAsk 只检 typeof data !== 'object' 漏 data === null。
test('BUG-1057 foldHitlPending：data 为 null / undefined / 数组 / primitive 均不抛错', () => {
  for (const badData of [null, undefined, [], 'str', 42]) {
    const result = foldHitlPending([{ type: 'tool/call', data: badData }])
    assert.equal(result.pending, false)
    assert.equal(result.since, undefined)
  }
})

// 负例留证 2026-12-23：BUG-1093 — callId 为空串/空白的 ask_user_question 必须与 research-projection 同判忽略。
test('BUG-1093 foldHitlPending：忽略空串/纯空白/null 显式 callId 的 ask_user_question', () => {
  for (const callId of ['', '   ', null]) {
    const res = foldHitlPending([{
      type: 'tool/call',
      time: 1000,
      data: { name: 'ask_user_question', callId, arguments: { questions: [{ id: 'research_type' }] } },
    }])
    assert.equal(res.pending, false, `callId=${JSON.stringify(callId)} 不得永久卡在 pending`)
  }
})
