// health.spec.ts — run 停摆派生判据（BUG-348）：静默 + 最后回合错误才告警。
// 负例留证 2026-11-22：BUG-353 / BUG-354——停摆横幅四轴门：已交付/未绑定都应抑制；
// 负例留证 2026-11-21：BUG-348——stalled 只看 quietMs（去掉最后一回合错误）→ 「静默但无错误」例红；
// 删掉 capabilityNote 式的横幅接线 → stalledBannerLine 例红。还原 → 绿。
// 反证：把 stalled 改成只看 quietMs → 「长回合无错误」例红；只看 lastTurnError → 「错误后仍有活动」例红。
import { test } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
import assert from 'node:assert/strict'
import { runHealthOf, stalledBannerOf, DEFAULT_STALL_MS } from '../../../../packages/deep-research-pack/src/lib/run/health.ts'
import {
  canonicalLlmRetry,
  canonicalStepEnd,
  canonicalStepStart,
  canonicalToolCall,
  canonicalToolResult,
  canonicalTurnEnd,
  canonicalTurnStart,
} from '../../../fixtures/events.ts'

const T = 1_800_000_000_000
const event = (type: string, time: number, data: Record<string, unknown> = {}) => ({ type, time, data })

test('无事件：不告警，未知保持 null', () => {
  const health = runHealthOf([], { now: T })
  assert.equal(health.lastActivityAt, null)
  assert.equal(health.quietMs, null)
  assert.equal(health.lastTurnError, null)
  assert.equal(health.stalled, false)
})

test('静默超阈值 + 最后回合错误 → stalled', () => {
  const events = [
    canonicalTurnStart({ seq: 1, time: T - DEFAULT_STALL_MS - 60_000, turn: 1 }),
    canonicalLlmRetry({ seq: 2, time: T - DEFAULT_STALL_MS - 30_000, turn: 1, step: 1, message: 'DeepSeek Messages stream idle timeout', code: 'TIMEOUT' }),
  ]
  const health = runHealthOf(events, { now: T })
  assert.equal(health.lastTurnError, 'DeepSeek Messages stream idle timeout')
  assert.equal(health.quietMs, DEFAULT_STALL_MS + 30_000)
  assert.equal(health.stalled, true)
})

test('静默超阈值但没有错误 → 不告警（正常长回合）', () => {
  const health = runHealthOf([event('turn/start', T - DEFAULT_STALL_MS - 60_000)], { now: T })
  assert.equal(health.stalled, false)
})

test('错误之后又有活动 → 不告警（已恢复）', () => {
  const events = [event('llm/retry', T - DEFAULT_STALL_MS - 60_000, { failure: { message: 'TRANSPORT' } }), event('assistant/message', T - 1000)]
  const health = runHealthOf(events, { now: T })
  assert.equal(health.lastTurnError, 'TRANSPORT')
  assert.equal(health.stalled, false)
})

test('上一回合的错误不翻旧账：新回合开始后清空', () => {
  const events = [event('llm/retry', T - DEFAULT_STALL_MS - 60_000, { failure: { message: 'OLD' } }), event('turn/start', T - DEFAULT_STALL_MS - 30_000)]
  const health = runHealthOf(events, { now: T })
  assert.equal(health.lastTurnError, null)
  assert.equal(health.stalled, false)
})

test('错误在阈值内 → 不告警', () => {
  const health = runHealthOf([event('llm/retry', T - 60_000, { failure: { message: 'TIMEOUT' } })], { now: T })
  assert.equal(health.stalled, false)
})

test('BUG-348 / BUG-353 / BUG-354：停摆横幅四轴门（stalled × bound × delivered × hitl）', () => {
  const t: Parameters<typeof stalledBannerOf>[1] = (key, params = {}) => `${key}:${params.minutes ?? ''}:${params.error ?? ''}`
  const stalled = { stalled: true, quietMs: 3_600_000, lastTurnError: 'TIMEOUT', lastActivityAt: null }
  assert.equal(stalledBannerOf({ health: stalled, bound: true, delivered: false }, t), 'runStalledBanner:60:TIMEOUT')
  // 353：已交付 → 不再给「恢复」指引
  assert.equal(stalledBannerOf({ health: stalled, bound: true, delivered: true }, t), null)
  // 354：未绑定（或立项抑制）→ 没有 run 可恢复
  assert.equal(stalledBannerOf({ health: stalled, bound: false, delivered: false }, t), null)
  // HITL 挂起 / 未停摆 / 无健康输入 → 不显示
  assert.equal(stalledBannerOf({ health: stalled, bound: true, delivered: false, hitlPending: true }, t), null)
  assert.equal(stalledBannerOf({ health: { ...stalled, stalled: false }, bound: true, delivered: false }, t), null)
  assert.equal(stalledBannerOf({ health: null, bound: true, delivered: false }, t), null)
})

// 负例留证 2026-11-22：BUG-351——打开会话注入的生命周期事件（时间戳=打开时刻）不算活动；
// 否则 durable log 与 follow 快照对同一会话给出不同 stalled。反证：把活动谓词改回「任意事件」→ 本例红。
test('BUG-351：生命周期事件不推进最后活动时间（两个输入集同判）', () => {
  const durable = [
    event('turn/end', T - DEFAULT_STALL_MS - 60_000),
    event('llm/retry', T - DEFAULT_STALL_MS - 30_000, { failure: { message: 'TRANSPORT' } }),
  ]
  const snapshot = [
    ...durable,
    event('session/end-seed', T - 60_000),
    event('permission/preset', T - 60_000),
    event('sandbox/mode', T - 60_000),
    event('approval/policy', T - 60_000),
  ]
  const fromLog = runHealthOf(durable, { now: T })
  const fromSnapshot = runHealthOf(snapshot, { now: T })
  assert.equal(fromLog.stalled, true)
  assert.equal(fromSnapshot.stalled, true, '打开会话注入的事件不得把静默窗口清零')
  assert.equal(fromSnapshot.quietMs, fromLog.quietMs)
})

test('BUG-351：时间推进面在位（hook 以 tick 驱动 now，不冻结在 memo）', () => {
  const source = readFileSync(join(ROOT, 'packages/deep-research-pack/src/client/research-status/useStatusFeed.ts'), 'utf8')
  assert.match(source, /setInterval\(\(\) => \{?\s*setNowTick\(Date\.now\(\)\)/, '缺 30s tick')
  assert.match(source, /runHealthOf\(sessionState\.events, \{ now: nowTick \}\)/, 'health 仍用一次性 now')
  assert.match(source, /\[sessionState\.events, nowTick\]/, 'health memo 未依赖 tick')
})

// 负例留证 2026-12-01：BUG-507——回合悬空（turn 未收口、最后事件是 tool/result、此后零活动）
// 不会被判 stalled：lastTurnError 只认 llm/retry 与 data.error，工具结果里的错误没人读。
// 红配方：去掉 health.ts 的悬空回合判据 → 下面第一例红（false !== true）；还原 → 绿。
test('BUG-507：回合悬空（tool/result 后再无活动）超阈值 → stalled（静默死亡必须可见）', () => {
  const events = [
    canonicalTurnStart({ seq: 1, time: T - DEFAULT_STALL_MS - 120_000, turn: 7 }),
    canonicalStepStart({ seq: 2, time: T - DEFAULT_STALL_MS - 110_000, turn: 7, step: 6 }),
    canonicalToolCall({ seq: 3, time: T - DEFAULT_STALL_MS - 100_000, turn: 7, step: 6, callId: 'c-ask', name: 'ask_user_question' }),
    canonicalToolResult({
      seq: 4,
      time: T - DEFAULT_STALL_MS - 90_000,
      turn: 7,
      step: 6,
      callId: 'c-ask',
      isError: true,
      text: 'Error: ask_user_question was aborted before the user answered',
    }),
  ]
  const health = runHealthOf(events, { now: T })
  assert.equal(health.stalled, true, '悬空回合静默超阈值必须判 stalled')
  assert.match(health.lastTurnError ?? '', /aborted/, '工具结果里的错误应当成为停摆横幅的解释')
})

test('BUG-507 负控：tool/result 之后仍有步骤活动 → 不判悬空', () => {
  const events = [
    event('turn/start', T - DEFAULT_STALL_MS - 120_000),
    event('tool/result', T - DEFAULT_STALL_MS - 90_000, { message: { role: 'tool', content: [{ type: 'text', text: 'Error: boom' }] } }),
    event('step/end', T - 80_000, { turn: 7, step: 6 }),
    event('step/start', T - 70_000, { turn: 7, step: 7 }),
  ]
  const health = runHealthOf(events, { now: T })
  assert.equal(health.stalled, false, '有后续步骤活动 = 没悬空')
})

test('BUG-507 负控：最后事件是 tool/call（长工具在飞）→ 不判悬空', () => {
  const events = [
    event('turn/start', T - DEFAULT_STALL_MS - 120_000),
    event('tool/call', T - DEFAULT_STALL_MS - 90_000, { turn: 7, step: 6, name: 'bash' }),
  ]
  const health = runHealthOf(events, { now: T })
  assert.equal(health.stalled, false, '工具还在跑 = 合法长回合，不能误报停摆')
})

// 负例留证 2026-12-01：BUG-509——终结回合的错误住 `turn/end.data.reason.error`；只读 `data.error`
// 会让「回合以错误结束」整类信号消失，停摆判据与横幅双双沉默。
// 红配方：删掉 health.ts 的 reason 分支 → 本例红（stalled false / lastTurnError null）。
test('BUG-509：turn/end 的 reason.error 计入最后回合错误并触发停摆', () => {
  const events = [
    canonicalTurnStart({ seq: 1, time: T - DEFAULT_STALL_MS - 120_000, turn: 1 }),
    canonicalTurnEnd({
      seq: 2,
      time: T - DEFAULT_STALL_MS - 90_000,
      turn: 1,
      reason: { kind: 'error', error: { message: 'llm-deepseek: no API key for provider route "deepseek-official"', code: 'MISSING_CREDENTIAL' } },
    }),
  ]
  const health = runHealthOf(events, { now: T })
  assert.match(health.lastTurnError ?? '', /no API key/)
  assert.equal(health.stalled, true)
})

test('BUG-509 负控：错误后新回合清零（旧回合错误不翻旧账）', () => {
  const events = [
    event('turn/end', T - DEFAULT_STALL_MS - 90_000, { turn: 1, reason: { kind: 'error', error: { message: 'OLD' } } }),
    event('turn/start', T - DEFAULT_STALL_MS - 60_000),
  ]
  const health = runHealthOf(events, { now: T })
  assert.equal(health.lastTurnError, null)
  assert.equal(health.stalled, false)
})

test('EXP-022/023 runHealthOf：turn/end 正常收口清空同回合已恢复 retry，tool/result 读取 data.error，非活动事件不遮盖 tool/result 悬空', () => {
  const recovered = [
    event('turn/start', T - DEFAULT_STALL_MS - 120_000),
    event('llm/retry', T - DEFAULT_STALL_MS - 110_000, { failure: { message: '429 rate limit' } }),
    event('assistant/message', T - DEFAULT_STALL_MS - 100_000, { text: 'done' }),
    event('turn/end', T - DEFAULT_STALL_MS - 90_000, { turn: 1, reason: { kind: 'completed' } }),
  ]
  const hRecovered = runHealthOf(recovered, { now: T })
  assert.equal(hRecovered.lastTurnError, null, '正常 turn/end 收口后已恢复的 llm/retry 不得继续充当 lastTurnError')
  assert.equal(hRecovered.stalled, false, '干净完成的历史会话在静默后不得误报 stalled')

  const danglingFollowed = [
    event('turn/start', T - DEFAULT_STALL_MS - 120_000),
    event('tool/result', T - DEFAULT_STALL_MS - 60_000, {
      toolName: 'bash',
      error: 'ENOENT tool error',
      message: { content: [{ type: 'text', text: 'failed without prefix' }] },
    }),
    event('session/end-seed', T, {}),
  ]
  const hDangling = runHealthOf(danglingFollowed, { now: T })
  assert.equal(hDangling.lastTurnError, 'ENOENT tool error', 'tool/result 的 data.error 不得被吞')
  assert.equal(hDangling.stalled, true, 'follow snapshot 尾随 session/end-seed 等非活动事件不得掩盖 tool/result 悬空')
})

// 负例留证 2026-12-04：BUG-574——health.ts failureOf 只认 `/^Error:/` 文本，忽略 `tool/result.data.isError === true`。
test('BUG-574 runHealthOf：识别 data.isError === true 的 tool/result 错误（无 Error: 前缀）', () => {
  const events = [
    event('turn/start', T - DEFAULT_STALL_MS - 120_000),
    event('tool/result', T - DEFAULT_STALL_MS - 90_000, {
      toolName: 'web_search',
      isError: true,
      message: { role: 'tool', content: [{ type: 'text', text: 'Rate limit reached (429)' }] },
    }),
  ]
  const health = runHealthOf(events, { now: T })
  assert.equal(health.stalled, true, 'BUG-574：isError=true 的工具失败超静默阈值应判 stalled')
  assert.match(health.lastTurnError ?? '', /Rate limit reached/, 'BUG-574：必须提取 isError=true 工具错误详情')
})

// 负例留证 2026-12-05：BUG-599 + DSH 0.2.2 V4 迁移——health.ts 必须同时识别：
//   1. 原生 V4 `role: 'tool'` 的 `message.isError === true` + 扁平 `message.content[].text`
//      （`canonicalToolResult` 经 `sessionFormatCatalog.encodeCurrentEvent` 实时检验）
//   2. 历史 V1/V3 嵌套 `tool-result` 块内 `isError` / `content[].text` 及 `data.error.code`。
// 红配方：去掉 `message?.isError === true` 或嵌套 `tool-result` 读取 → 本例 lastTurnError=null 红。
test('BUG-599 / V4 runHealthOf：识别原生 V4 role=tool 与历史嵌套 tool-result 块的 isError/content[].text 及 data.error.code', () => {
  const canonicalErrEvent = canonicalToolResult({
    seq: 2,
    time: T - DEFAULT_STALL_MS - 90_000,
    turn: 1,
    step: 1,
    messageId: 'm-599',
    callId: 'c1',
    isError: true,
    text: 'upstream search timeout',
    error: { name: 'ToolError', code: 'TOOL_EXECUTION_FAILED' },
  })
  const h1 = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - DEFAULT_STALL_MS - 120_000, turn: 1 }),
    canonicalErrEvent,
    canonicalStepEnd({ seq: 3, time: T - DEFAULT_STALL_MS - 80_000, turn: 1, step: 1 }),
  ], { now: T })
  assert.equal(h1.lastTurnError, 'upstream search timeout', '原生 V4 tool/result 文本不得被吞掉（即使无 Error: 前缀）')
  assert.equal(h1.stalled, true, '携带规范 tool/result 失败后停在 step/end 超静默阈值须判 stalled')

  const noTextErrEvent = canonicalToolResult({
    seq: 2,
    time: T - DEFAULT_STALL_MS - 90_000,
    turn: 1,
    step: 1,
    callId: 'c2',
    isError: true,
    contentBlocks: [],
    error: { name: 'ToolError', code: 'TOOL_EXECUTION_FAILED' },
  })
  const h2 = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - DEFAULT_STALL_MS - 120_000, turn: 1 }),
    noTextErrEvent,
  ], { now: T })
  assert.equal(h2.lastTurnError, 'TOOL_EXECUTION_FAILED', '无文本但有 data.error.code 时须回退可读错误码')

  const isErrorOnlyEvent = canonicalToolResult({
    seq: 2,
    time: T - DEFAULT_STALL_MS - 90_000,
    turn: 1,
    step: 1,
    callId: 'c3',
    isError: true,
    text: 'v4 message.isError without data.error',
  })
  const h3 = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - DEFAULT_STALL_MS - 120_000, turn: 1 }),
    isErrorOnlyEvent,
  ], { now: T })
  assert.equal(h3.lastTurnError, 'v4 message.isError without data.error', '原生 V4 仅靠 message.isError=true（无 data.error）也必须提取文本')
  assert.equal(h3.stalled, true)

  const legacyNestedV1Event = event('tool/result', T - DEFAULT_STALL_MS - 90_000, {
    turn: 1,
    step: 1,
    message: {
      id: 'm-legacy',
      role: 'user',
      content: [{
        type: 'tool-result',
        toolCallId: 'c-legacy',
        isError: true,
        content: [{ type: 'text', text: 'legacy nested isError without data.error' }],
      }],
      source: { kind: 'tool', callId: 'c-legacy' },
    },
  })
  const h4 = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - DEFAULT_STALL_MS - 120_000, turn: 1 }),
    legacyNestedV1Event,
  ], { now: T })
  assert.equal(h4.lastTurnError, 'legacy nested isError without data.error', '历史 V1/V3 嵌套 tool-result.isError=true 向后兼容')
  assert.equal(h4.stalled, true)
})

// 负例留证 2026-12-13：BUG-803——llm/retry 失败后跟无嵌字 error 的 `turn/end reason=interrupted`，
// 旧实现把「无 error」当成功收口清空 lastTurnError；静默超阈值也不告警。
// 红配方：删掉 isInterruptedTurnEnd 分支（turn/end 一律清空）→ 本例 lastTurnError/stalled 转 null/false。
test('BUG-803：retry 失败 + interrupted turn/end 保留错误并进入 stalled；正常 completed 仍清空', () => {
  const interrupted = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - DEFAULT_STALL_MS - 60_000, turn: 1 }),
    canonicalLlmRetry({ seq: 2, time: T - DEFAULT_STALL_MS - 30_000, turn: 1, step: 1, message: '429 rate limit', code: 'RATE_LIMIT' }),
    event('turn/end', T - DEFAULT_STALL_MS - 10_000, { turn: 1, reason: { type: 'interrupted' } }),
  ], { now: T })
  assert.equal(interrupted.lastTurnError, '429 rate limit')
  assert.equal(interrupted.stalled, true)

  const noPrior = runHealthOf([
    event('turn/start', T - DEFAULT_STALL_MS - 60_000, { turn: 1 }),
    event('turn/end', T - DEFAULT_STALL_MS - 30_000, { turn: 1, reason: { kind: 'aborted' } }),
  ], { now: T })
  assert.equal(noPrior.lastTurnError, 'turn interrupted')
  assert.equal(noPrior.stalled, true)

  const completed = runHealthOf([
    event('llm/retry', T - DEFAULT_STALL_MS - 60_000, { failure: { message: 'OLD' } }),
    event('turn/end', T - DEFAULT_STALL_MS - 30_000, { turn: 1, reason: { kind: 'completed' } }),
  ], { now: T })
  assert.equal(completed.lastTurnError, null, '正常 completed 收口仍应清空旧错误')
  assert.equal(completed.stalled, false)
})

// 负例留证 2026-12-22：BUG-1046 — 自动 turn/start 与合成 user/message 清空了 blockedByGuard；
// 仅 source.kind==='user' 的真人消息或 deliverables/presented 可复位。
test('V7 M9：TOOL_FAILURE_CIRCUIT_OPEN 与 PRESENT_PREREQ_UNMET 跨正常 turn/end 与自动 turn/start 保持阻塞，由真人 user/message 或 deliverables/presented 复位（BUG-1046）', () => {
  const circuitBlocked = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - 60_000, turn: 1 }),
    canonicalToolResult({
      seq: 2,
      time: T - 45_000,
      callId: 'c-circuit',
      text: '[TOOL_FAILURE_CIRCUIT_OPEN] web_fetch failed 3 times consecutively',
      isError: true,
    }),
    canonicalTurnEnd({ seq: 3, time: T - 30_000, turn: 1, reason: { kind: 'completed' } }),
  ], { now: T })
  assert.equal(circuitBlocked.blockedByGuard, 'circuit_open')
  assert.match(circuitBlocked.guardMessage ?? '', /TOOL_FAILURE_CIRCUIT_OPEN/)
  assert.match(circuitBlocked.lastTurnError ?? '', /TOOL_FAILURE_CIRCUIT_OPEN/)

  const clearedByUser = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - 60_000, turn: 1 }),
    canonicalToolResult({
      seq: 2,
      time: T - 45_000,
      callId: 'c-circuit',
      text: '[TOOL_FAILURE_CIRCUIT_OPEN] web_fetch failed 3 times consecutively',
      isError: true,
    }),
    canonicalTurnEnd({ seq: 3, time: T - 30_000, turn: 1, reason: { kind: 'completed' } }),
    event('user/message', T - 10_000, { text: '请换检索工具继续', source: { kind: 'user' } }),
  ], { now: T })
  assert.equal(clearedByUser.blockedByGuard, null)
  assert.equal(clearedByUser.guardMessage, null)
  assert.equal(clearedByUser.lastTurnError, null)

  // BUG-1046：自动续轮 turn/start 与合成 user/message 不得清空 blockedByGuard。
  const keptAcrossTurnStart = runHealthOf([
    canonicalToolResult({
      seq: 2,
      time: T - 45_000,
      callId: 'c-circuit',
      text: '[TOOL_FAILURE_CIRCUIT_OPEN] blocked',
      isError: true,
    }),
    canonicalTurnEnd({ seq: 3, time: T - 30_000, turn: 1, reason: { kind: 'completed' } }),
    canonicalTurnStart({ seq: 4, time: T - 10_000, turn: 2 }),
  ], { now: T })
  assert.equal(keptAcrossTurnStart.blockedByGuard, 'circuit_open')
  assert.match(keptAcrossTurnStart.guardMessage ?? '', /TOOL_FAILURE_CIRCUIT_OPEN/)

  const keptAcrossSyntheticMsg = runHealthOf([
    canonicalToolResult({
      seq: 2,
      time: T - 45_000,
      callId: 'c-circuit',
      text: '[TOOL_FAILURE_CIRCUIT_OPEN] blocked',
      isError: true,
    }),
    canonicalTurnEnd({ seq: 3, time: T - 30_000, turn: 1, reason: { kind: 'completed' } }),
    event('user/message', T - 10_000, { text: 'guard nudge', source: { kind: 'deep-research-guard' } }),
  ], { now: T })
  assert.equal(keptAcrossSyntheticMsg.blockedByGuard, 'circuit_open')

  const presentBlocked = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - 60_000, turn: 1 }),
    canonicalToolResult({
      seq: 2,
      time: T - 45_000,
      callId: 'c-present',
      text: '[PRESENT_PREREQ_UNMET] missing critic APPROVED readiness',
      isError: true,
    }),
    canonicalTurnEnd({ seq: 3, time: T - 30_000, turn: 1, reason: { kind: 'completed' } }),
  ], { now: T })
  assert.equal(presentBlocked.blockedByGuard, 'present_prereq')
  assert.match(presentBlocked.guardMessage ?? '', /PRESENT_PREREQ_UNMET/)

  const clearedByPresented = runHealthOf([
    canonicalTurnStart({ seq: 1, time: T - 60_000, turn: 1 }),
    canonicalToolResult({
      seq: 2,
      time: T - 45_000,
      callId: 'c-present',
      text: '[PRESENT_PREREQ_UNMET] missing critic APPROVED readiness',
      isError: true,
    }),
    canonicalTurnEnd({ seq: 3, time: T - 30_000, turn: 1, reason: { kind: 'completed' } }),
    event('deliverables/presented', T - 5_000, {}),
  ], { now: T })
  assert.equal(clearedByPresented.blockedByGuard, null)
  assert.equal(clearedByPresented.guardMessage, null)
})

// 负例留证 2026-12-23：BUG-1154 — 成功 tool/result 正文以 Error: 开头不得误触发 circuit_open。
test('BUG-1154: successful tool/result text starting with Error: does not trigger circuit_open', () => {
  const h = runHealthOf([
    { type: 'tool/result', time: 1000, data: { message: { isError: false, content: [{ type: 'text', text: 'Error: [guard:failure-streak] quoted in doc' }] } } },
  ], { now: 1000 + 31 * 60_000 })
  assert.equal(h.blockedByGuard, null)
})
