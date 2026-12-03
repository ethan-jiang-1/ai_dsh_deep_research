// first-attempt.spec.mjs — 穿透 Retry-Masking 的首次尝试指标与 dsh-session-stats 口径回归。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeFirstAttempt } from '../../../checks/lib/analyze/first-attempt.mjs'
import { analyzeTrajectory, formatTrajectoryReport } from '../../../checks/lib/analyze/run-trajectory-core.mjs'

test('first-attempt ①：穿透写后重修与 URL 重试假象（终态全绿 ≠ 首次一次成型，含真实 DSH v4 tool/result + user/message guard 形状）', () => {
  const events = [
    { type: 'session', time: 1000, agentPreset: 'analyst', delegationDepth: 1 },
    { type: 'step/start', time: 1100, data: { turn: 1, step: 1 } },
    { type: 'tool/call', time: 1200, data: { turn: 1, step: 1, callId: 'c1', name: 'web_fetch', arguments: JSON.stringify({ url: 'https://a.example/spec' }) } },
    { type: 'tool/result', time: 1450, data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', source: { kind: 'tool', callId: 'c1' }, isError: true, content: [] } } },
    { type: 'tool/call', time: 1500, data: { turn: 1, step: 1, callId: 'c2', name: 'web_fetch', arguments: JSON.stringify({ url: 'https://a.example/spec' }) } },
    { type: 'tool/result', time: 1700, data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c2', source: { kind: 'tool', callId: 'c2' }, isError: false, content: [] } } },
    // e1 首写缺字段：DSH agent-loop 把 post-execute additionalContexts 作为下一步 user/message 落盘，随后 edit 补齐
    { type: 'tool/call', time: 1800, data: { turn: 1, step: 1, callId: 'c3', name: 'write', arguments: JSON.stringify({ file_path: 'drt_x/evidence/e1.md', content: 'partial' }) } },
    { type: 'tool/result', time: 1820, data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c3', source: { kind: 'tool', callId: 'c3' }, isError: false, content: [] } } },
    { type: 'user/message', time: 1830, data: { role: 'user', content: [{ type: 'text', text: '[guard:evidence-format] 刚写入的 e1.md 缺 lens' }], source: { kind: 'user' } } },
    { type: 'tool/call', time: 1850, data: { turn: 1, step: 1, callId: 'c4', name: 'edit', arguments: JSON.stringify({ file_path: 'drt_x/evidence/e1.md', new_string: 'full' }) } },
    { type: 'tool/result', time: 1870, data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c4', source: { kind: 'tool', callId: 'c4' }, isError: false, content: [] } } },
    // e2 一次写对
    { type: 'tool/call', time: 1900, data: { turn: 1, step: 1, callId: 'c5', name: 'write', arguments: JSON.stringify({ file_path: 'drt_x/evidence/e2.md', content: 'complete' }) } },
    { type: 'tool/result', time: 1930, data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c5', source: { kind: 'tool', callId: 'c5' }, isError: false, content: [] } } },
    { type: 'assistant/message', time: 2100, data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: 'done' }] }, usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 50 } } },
    { type: 'step/end', time: 2105, data: { turn: 1, step: 1 } },
  ]

  const fa = summarizeFirstAttempt({
    sessions: [{ sessionId: 's-analyst', events }],
    bundleFacts: {
      r1VerdictCounts: { supported: 1, partially_supported: 2, unsupported: 1, unverifiable: 0, total: 4 },
      verdictCounts: { supported: 4, partially_supported: 0, unsupported: 0, unverifiable: 0, total: 4 },
    },
  })

  assert.deepEqual(fa.artifacts, {
    total: 2,
    firstAttemptOk: 1,
    firstAttemptRate: 0.5,
    guardRemediations: 1,
  })
  assert.deepEqual(fa.fetches, {
    totalUrls: 1,
    firstAttemptOk: 0,
    finalOk: 1,
    firstAttemptRate: 0,
    finalRate: 1,
  })
  assert.deepEqual(fa.criticVerdicts, {
    r1SupportedRate: 0.25,
    finalSupportedRate: 1,
  })
  assert.deepEqual(fa.sessionStatsAligned, {
    turns: 1,
    steps: 1,
    llmMs: 1000,
    toolMs: 520,
  })

  // analyzeTrajectory + formatTrajectoryReport 集成拆报 First-Attempt
  const report = analyzeTrajectory({
    rootSessionId: 's-analyst',
    sessions: [{ sessionId: 's-analyst', events }],
    bundleFacts: {
      slug: 'drt_x',
      evidenceCount: 2,
      r1VerdictCounts: { supported: 1, partially_supported: 2, unsupported: 1, unverifiable: 0, total: 4 },
      verdictCounts: { supported: 4, partially_supported: 0, unsupported: 0, unverifiable: 0, total: 4 },
    },
  })
  assert.deepEqual(report.firstAttempt, fa)
  const text = formatTrajectoryReport(report)
  assert.match(text, /First-Attempt: 产物一次成型 1\/2\(50\.0%, guard纠偏=1\)/)
  assert.match(text, /抓取首访 0\/1\(0\.0% → 终态 100\.0%\)/)
  assert.match(text, /Critic r1=25\.0% → 终态 100\.0%/)
})

test('first-attempt ②：先写后补（即使首写未触发 guard）同样计入重修而非一次成型', () => {
  const events = [
    { type: 'tool/call', time: 10, data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: 'drt_y/findings.md' }) } },
    { type: 'tool/result', time: 20, data: { callId: 'w1', isError: false } },
    { type: 'tool/call', time: 30, data: { callId: 'e1', name: 'edit', arguments: JSON.stringify({ file_path: 'drt_y/findings.md' }) } },
    { type: 'tool/result', time: 40, data: { callId: 'e1', isError: false } },
  ]
  const fa = summarizeFirstAttempt({ sessions: [{ sessionId: 's1', events }] })
  assert.equal(fa.artifacts.total, 1)
  assert.equal(fa.artifacts.firstAttemptOk, 0)
  assert.equal(fa.artifacts.firstAttemptRate, 0)
})

test('EXP-050 first-attempt：guard 归因按会话隔离且按完整路径/词边界匹配，不因子串跨文件/跨会话误伤', () => {
  const s1Events = [
    { type: 'tool/call', time: 10, data: { callId: 'c1', name: 'write', arguments: JSON.stringify({ file_path: 'drt_z/evidence/a.md' }) } },
    { type: 'tool/result', time: 20, data: { callId: 'c1', isError: false } },
    // 同会话写入 t1-a.md 并触发它的 guard，不得误伤已一次成型的 a.md
    { type: 'user/message', time: 25, data: { content: [{ type: 'text', text: '[guard:evidence-format] 刚写入的 t1-a.md 缺项，请补 drt_z/evidence/t1-a.md' }] } },
  ]
  const s2Events = [
    // 另一会话提及 a.md 的 guard，绝不得污染 s1 的 a.md
    { type: 'user/message', time: 30, data: { content: [{ type: 'text', text: '[guard:evidence-format] drt_other/evidence/a.md 缺项' }] } },
  ]
  const faCross = summarizeFirstAttempt({
    sessions: [
      { sessionId: 's1', events: s1Events.slice(0, 2) },
      { sessionId: 's2', events: s2Events },
    ],
  })
  assert.equal(faCross.artifacts.guardRemediations, 0, 's2 的 guard 提示不得跨会话归因给 s1 的 drt_z/evidence/a.md')
  assert.equal(faCross.artifacts.firstAttemptOk, 1)

  const faSub = summarizeFirstAttempt({ sessions: [{ sessionId: 's1', events: s1Events }] })
  assert.equal(faSub.artifacts.guardRemediations, 0, 't1-a.md 的 basename a.md 子串不得误伤 evidence/a.md')
})
