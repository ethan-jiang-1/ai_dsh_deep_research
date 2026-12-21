// run-trajectory.spec.ts — 多角色研究轨迹体检纯核（run-trajectory-core.ts）的 keyless 回归。
//
// 覆盖 5 类深研域非确定性 Smells 的正向触发与负向控制、missing-child 显性标记、
// 以及原生 web.log 时间窗切片。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  analyzeTrajectory,
  discoverExplicitChildSessionIds,
  discoverReferencedSessionIds,
  formatTrajectoryReport,
  sliceDeepResearchWebLog,
} from '../../../checks/lib/analyze/run-trajectory-core.ts'

const ROOT_ID = 'session-11111111-1111-1111-1111-111111111111'
const CHILD_ID = '22222222-2222-2222-2222-222222222222'

function cleanRunSessions() {
  return [
    {
      sessionId: ROOT_ID,
      events: [
        { type: 'session', id: ROOT_ID, createdAt: 1000, agentPreset: 'lead', delegationDepth: 0 },
        { type: 'step/start', time: 1000, data: { turn: 1, step: 1 } },
        { type: 'tool/call', time: 1010, data: { step: 1, callId: 'c1', name: 'skill', arguments: JSON.stringify({ name: 'synthesis' }) } },
        { type: 'tool/call', time: 1020, data: { step: 1, callId: 'c2', name: 'team_task_create', arguments: JSON.stringify({ subject: 'W1' }) } },
        { type: 'tool/call', time: 1030, data: { step: 1, callId: 'c3', name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/findings.md' }) } },
        { type: 'tool/call', time: 1040, data: { step: 1, callId: 'c4', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'critic' }) } },
        { type: 'tool/result', time: 1050, data: { step: 1, callId: 'c4', message: { content: [{ type: 'text', text: `child=${CHILD_ID}` }] } } },
        { type: 'assistant/message', time: 2000, data: { message: { content: [{ type: 'text', text: '共 10 张证据卡；7 supported、3 partially。' }] }, usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 900 } } },
        { type: 'goal/change', time: 2100, data: { operation: 'complete' } },
      ],
    },
    {
      sessionId: CHILD_ID,
      events: [
        { type: 'session', id: CHILD_ID, parentSession: ROOT_ID, createdAt: 1050, agentPreset: 'analyst', delegationDepth: 1 },
        { type: 'step/start', time: 1050, data: { turn: 1, step: 1 } },
        { type: 'tool/call', time: 1060, data: { step: 1, callId: 'a1', name: 'skill', arguments: JSON.stringify({ name: 'evidence-extraction' }) } },
        { type: 'tool/call', time: 1070, data: { step: 1, callId: 'a2', name: 'team_task_update', arguments: JSON.stringify({ task_id: 'task-1', action: 'complete' }) } },
        { type: 'tool/call', time: 1080, data: { step: 1, callId: 'a3', name: 'web_fetch', arguments: JSON.stringify({ url: 'https://example.com/ok' }) } },
        { type: 'tool/result', time: 1200, data: { step: 1, callId: 'a3', message: { content: [{ type: 'text', text: 'Fetched https://example.com/ok (HTTP 200)\n正常中文正文' }] } } },
        { type: 'tool/call', time: 1250, data: { step: 1, callId: 'a4', name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/evidence/t1.md' }) } },
      ],
    },
  ]
}

test('干净多角色 run：零 Smells，准确聚合拓扑、缓存率与引用发现', () => {
  const sessions = cleanRunSessions()
  const rootSession = sessions[0]
  assert.ok(rootSession !== undefined)
  assert.deepEqual(discoverReferencedSessionIds(rootSession.events, ROOT_ID), [CHILD_ID])
  const report = analyzeTrajectory({
    rootSessionId: ROOT_ID,
    sessions,
    bundleFacts: { slug: 'drt_demo', evidenceCount: 10, verdictCounts: { supported: 7, partially_supported: 3, unsupported: 0, unverifiable: 0, total: 10 } },
  })
  assert.equal(report.smells.length, 0)
  assert.equal(report.totals.sessions, 2)
  assert.equal(report.totals.steps, 2)
  assert.equal(report.totals.cacheHitRate, 0.9)
  assert.match(formatTrajectoryReport(report), /Smells \(0\)/)
})

test('正向触发全部 5 类深研域 Smells + missing-child 显性标记', () => {
  const report = analyzeTrajectory({
    rootSessionId: ROOT_ID,
    sessions: [
      {
        sessionId: ROOT_ID,
        events: [
          { type: 'session', id: ROOT_ID, createdAt: 1000, agentPreset: 'lead', delegationDepth: 0 },
          { type: 'step/start', time: 1000, data: { turn: 1, step: 1 } },
          // 未加载 synthesis 直接写 findings.md
          { type: 'tool/call', time: 1010, data: { step: 1, callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/findings.md' }) } },
          // 创建 2 个任务但都不闭合
          { type: 'tool/call', time: 1020, data: { step: 1, callId: 't1', name: 'team_task_create', arguments: JSON.stringify({ subject: 'W1' }) } },
          { type: 'tool/call', time: 1030, data: { step: 1, callId: 't2', name: 'team_task_create', arguments: JSON.stringify({ subject: 'W2' }) } },
          // 同 step 并发 2 个 claim 复核批次（BUG-499 真违约形态；Wave 并行另见 BUG-500 用例）
          { type: 'tool/call', time: 1040, data: { step: 1, callId: 's1', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'critic', description: 'claim 复核批次 r1' }) } },
          { type: 'tool/call', time: 1045, data: { step: 1, callId: 's2', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'critic', description: 'claim 复核批次 r2' }) } },
          // 写盘并发冲突
          { type: 'tool/call', time: 1050, data: { step: 1, callId: 'e1', name: 'edit', arguments: JSON.stringify({ file_path: 'drt_demo/journal.md' }) } },
          { type: 'tool/result', time: 1055, data: { step: 1, callId: 'e1', isError: true, message: { content: [{ type: 'text', text: 'Error: cannot edit journal.md: file changed since it was read' }] } } },
          // 叙述数字与盘上不符
          { type: 'assistant/message', time: 2000, data: { message: { content: [{ type: 'text', text: '证据 48 张证据卡；8 supported、3 partially。' }] } } },
          { type: 'goal/change', time: 2100, data: { operation: 'complete' } },
        ],
      },
      {
        sessionId: CHILD_ID,
        events: [
          { type: 'session', id: CHILD_ID, parentSession: ROOT_ID, createdAt: 1100, agentPreset: 'analyst', delegationDepth: 1 },
          { type: 'step/start', time: 1100, data: { turn: 1, step: 1 } },
          // 10.1s 本地超时误判 WEB_ABORTED
          { type: 'tool/call', time: 10000, data: { step: 1, callId: 'f1', name: 'web_fetch', arguments: JSON.stringify({ url: 'https://www.eet-china.com/mp/a1.html' }) } },
          { type: 'tool/result', time: 20100, data: { step: 1, callId: 'f1', isError: true, message: { content: [{ type: 'text', text: 'Error: web fetch aborted' }] } } },
          // HTTP 200 GBK 乱码
          { type: 'tool/call', time: 21000, data: { step: 1, callId: 'f2', name: 'web_fetch', arguments: JSON.stringify({ url: 'https://www.c114.com.cn/a.html' }) } },
          { type: 'tool/result', time: 21500, data: { step: 1, callId: 'f2', message: { content: [{ type: 'text', text: 'Fetched https://www.c114.com.cn/a.html (HTTP 200)\n20\ufffd\ufffd\ufffd\ufffd\ufffd\ufffd' }] } } },
        ],
      },
      { sessionId: '33333333-3333-3333-3333-333333333333', events: [], missing: true },
    ],
    bundleFacts: { slug: 'drt_demo', evidenceCount: 49, verdictCounts: { supported: 7, partially_supported: 3, unsupported: 0, unverifiable: 0, total: 10 } },
    webLog: { status: 'absent' },
  })

  const codes = new Set(report.smells.map(s => s.code))
  for (const expected of ['missing-skill', 'fetch-anomaly', 'orchestration-drift', 'write-conflict', 'count-mismatch', 'missing-child'] as const) {
    assert.ok(codes.has(expected), `应检出 ${expected}，实际=${[...codes].join(',')}`)
  }
  assert.ok(report.smells.some(s => s.code === 'fetch-anomaly' && s.severity === 'error' && /10100ms/.test(s.detail)))
  assert.ok(report.smells.some(s => s.code === 'fetch-anomaly' && /U\+FFFD/.test(s.detail)))
  assert.equal(report.webLog.status, 'absent')
  assert.match(formatTrajectoryReport(report), /web-log: absent/)
})

test('web.log 切片仅保留 [deep-research:*] 且遵守时间窗过滤', () => {
  const sample = [
    '2026-11-28T10:00:00Z [deep-research:fetch-fallback] event=fallback_ok url=https://a.test/old',
    '2026-11-28T16:10:00Z [deep-research:fetch-fallback] event=fallback_fail url=https://a.test/in',
    '2026-11-28T16:10:05Z unrelated noise line',
    '[deep-research:defaults] event=command_ok op=set detail=ok revision=2',
  ].join('\n')
  const startMs = Date.parse('2026-11-28T16:00:00Z')
  const endMs = Date.parse('2026-11-28T16:30:00Z')
  const kept = sliceDeepResearchWebLog(sample, { startMs, endMs })
  assert.equal(kept.length, 2)
  assert.ok(kept[0] !== undefined && kept[1] !== undefined)
  assert.match(kept[0], /a\.test\/in/)
  assert.match(kept[1], /event=command_ok/)
})

// 负例留证 2026-12-01：BUG-500——Wave 并行取证（3 个 analyst 同 step 派发，plan 的 Wave 分组设计）
// 被旧判据误报「违反串行逐批」。红配方：去掉 batchLike 判型（回到 count>=2 即报）→ 本例红。
test('BUG-500：Wave 并行派发 3 个 analyst（非 claim 批次）→ 不报 orchestration-drift', () => {
  const report = analyzeTrajectory({
    rootSessionId: ROOT_ID,
    sessions: [
      {
        sessionId: ROOT_ID,
        events: [
          { type: 'session', id: ROOT_ID, createdAt: 1000, agentPreset: 'lead', delegationDepth: 0 },
          { type: 'step/start', time: 1000, data: { turn: 1, step: 44 } },
          { type: 'tool/call', time: 1010, data: { step: 44, callId: 'a1', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'analyst', description: 'W2.1 T1 场景边界取证' }) } },
          { type: 'tool/call', time: 1011, data: { step: 44, callId: 'a2', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'analyst', description: 'W2.2 T2 能力指标取证' }) } },
          { type: 'tool/call', time: 1012, data: { step: 44, callId: 'a3', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'analyst', description: 'W2.3 T3 风险边界取证' }) } },
        ],
      },
    ],
  })
  const drifts = report.smells.filter(x => x.code === 'orchestration-drift')
  assert.deepEqual(drifts.map(x => x.detail), [], 'Wave 并行取证是设计，不属串行逐批判据')
})

// 负例留证 2026-12-01：BUG-499——claim 复核批次同 step 并发（真实 run step30 实抓）必须仍报
// orchestration-drift；红配方：把 batchLike 判型的 claim 触发路径去掉（Wave 并行也不报）→ 本例红。
test('BUG-499：claim 复核批次同 step 并发 → 仍报 orchestration-drift（判型不放宽真违约）', () => {
  const report = analyzeTrajectory({
    rootSessionId: ROOT_ID,
    sessions: [
      {
        sessionId: ROOT_ID,
        events: [
          { type: 'session', id: ROOT_ID, createdAt: 1000, agentPreset: 'lead', delegationDepth: 0 },
          { type: 'step/start', time: 1000, data: { turn: 1, step: 30 } },
          { type: 'tool/call', time: 1010, data: { step: 30, callId: 'c1', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'critic', description: 'W5.1 claim 复核批次 r1' }) } },
          { type: 'tool/call', time: 1011, data: { step: 30, callId: 'c2', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'critic', description: 'W5.2 claim 复核批次 r2' }) } },
        ],
      },
    ],
  })
  assert.ok(report.smells.some(x => x.code === 'orchestration-drift' && /claim 复核批次/.test(x.detail)))
})

test('discoverExplicitChildSessionIds 仅认原生 subagent/catalog 与 team/member，不误吸网页随机 UUID', () => {
  const webUuid = '99999999-9999-9999-9999-999999999999'
  const teamChild = '44444444-4444-4444-4444-444444444444'
  const events = [
    { type: 'subagent/catalog', data: { childId: CHILD_ID } },
    { type: 'team/member', data: { member: { id: teamChild, name: 'scout-1' } } },
    { type: 'tool/result', data: { message: { content: [{ type: 'text', text: `random page uuid ${webUuid}` }] } } },
  ]
  assert.deepEqual(discoverExplicitChildSessionIds(events, ROOT_ID), [CHILD_ID, teamChild])
  assert.deepEqual(discoverReferencedSessionIds(events, ROOT_ID), [CHILD_ID, teamChild, webUuid])
})

test('实跑盲区回归：read SKILL.md 回退、跨 turn 同 step subagent 不误报、原生 team/task 权威状态优先', () => {
  const report = analyzeTrajectory({
    rootSessionId: ROOT_ID,
    sessions: [
      {
        sessionId: ROOT_ID,
        events: [
          { type: 'session', id: ROOT_ID, createdAt: 1000, agentPreset: 'lead', delegationDepth: 0 },
          // Turn 1 step 2 与 Turn 2 step 2 各派 1 个 subagent — 跨 turn 同 step 不应误报并发
          { type: 'tool/call', time: 1010, data: { turn: 1, step: 2, callId: 's1', name: 'subagent', arguments: '{}' } },
          { type: 'tool/call', time: 1020, data: { turn: 2, step: 2, callId: 's2', name: 'subagent', arguments: '{}' } },
          // 原生 team/task 权威终态：task-1 completed、task-2 cancelled → 均为已闭合，即使工具调用里没有 update
          { type: 'team/task', time: 1030, data: { task: { id: 'task-1', revision: 1, subject: 'W1', status: 'pending' } } },
          { type: 'team/task', time: 1040, data: { task: { id: 'task-1', revision: 2, subject: 'W1', status: 'completed' } } },
          { type: 'team/task', time: 1050, data: { task: { id: 'task-2', revision: 1, subject: 'W2', status: 'cancelled' } } },
          { type: 'goal/change', time: 1060, data: { operation: 'complete' } },
        ],
      },
      {
        sessionId: CHILD_ID,
        events: [
          { type: 'session', id: CHILD_ID, parentSession: ROOT_ID, createdAt: 1010, agentPreset: 'lead', delegationDepth: 1 },
          // 通过 read SKILL.md 回退加载 lead-mapping，再写 leads.md — 不应误报 missing-skill
          { type: 'tool/call', time: 1015, data: { turn: 1, step: 1, callId: 'r1', name: 'read', arguments: JSON.stringify({ file_path: '/pkg/presets/scout/skills/lead-mapping/SKILL.md' }) } },
          { type: 'tool/call', time: 1025, data: { turn: 1, step: 2, callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/leads.md' }) } },
        ],
      },
    ],
  })
  assert.ok(report.sessions[1] !== undefined)
  assert.deepEqual(report.sessions[1].loadedSkills, ['lead-mapping'])
  assert.equal(report.smells.length, 0, `不应误报 Smells，实际=${JSON.stringify(report.smells)}`)
})

test('EXP-051 run-trajectory：并行 analyst Wave 派发描述含 "claim" 不得误报 orchestration-drift', () => {
  const report = analyzeTrajectory({
    rootSessionId: ROOT_ID,
    sessions: [
      {
        sessionId: ROOT_ID,
        events: [
          { type: 'session', id: ROOT_ID, createdAt: 1000, agentPreset: 'lead', delegationDepth: 0 },
          { type: 'step/start', time: 1000, data: { turn: 1, step: 12 } },
          { type: 'tool/call', time: 1010, data: { turn: 1, step: 12, callId: 'w1', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'analyst', description: 'W2.1 verify claim evidence from official docs' }) } },
          { type: 'tool/call', time: 1011, data: { turn: 1, step: 12, callId: 'w2', name: 'subagent', arguments: JSON.stringify({ agent_preset: 'analyst', description: 'W2.2 verify claim evidence from benchmarks' }) } },
        ],
      },
    ],
  })
  assert.equal(report.smells.some(x => x.code === 'orchestration-drift'), false, 'analyst Wave 并行取证描述含 claim 不得误判为 claim 复核批次')
})

test('DSH 0.2.2 formatSessionMarkdown：纯函数把会话事件渲染为带标题与可读引用的复盘 Markdown', async () => {
  const { formatSessionMarkdown } = await import('../../../vendor/dsh/packages/session-query/session-log-export/src/markdown.ts')
  const { SessionSeq } = await import('@deepseek-ai/dsh-session/types')
  const { MessageId } = await import('@deepseek-ai/dsh-llm')
  const md = formatSessionMarkdown([
    { type: 'session/title', seq: SessionSeq(0), time: 1000, data: { title: 'Deep Research 复盘样张', messageSeqs: [], source: { kind: 'fallback' } } },
    { type: 'turn/start', seq: SessionSeq(1), time: 1001, data: { turn: 1 } },
    {
      type: 'user/message',
      seq: SessionSeq(2),
      time: 1002,
      data: { role: 'user', id: MessageId('u1'), source: { kind: 'user' }, content: [{ type: 'text', text: '调研 DSH 0.2.2 能力' }] },
      surfaceOp: 'append',
    },
    {
      type: 'assistant/message',
      seq: SessionSeq(3),
      time: 1003,
      data: {
        turn: 1,
        step: 1,
        stream: [],
        message: { role: 'assistant', id: MessageId('a1'), source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-chat' }, content: [{ type: 'text', text: '已整理完成五件套方案。' }] },
      },
      surfaceOp: 'append',
    },
    { type: 'turn/end', seq: SessionSeq(4), time: 1004, data: { turn: 1, reason: { kind: 'completed' } } },
  ], '/tmp/demo/session.v4.jsonl')
  assert.match(md, /# Deep Research 复盘样张/)
  assert.match(md, /> 调研 DSH 0\.2\.2 能力/)
  assert.match(md, /已整理完成五件套方案。/)
  assert.match(md, /Session file:/)
  assert.ok(md.endsWith('\n') && !md.endsWith('\n\n'), 'formatSessionMarkdown 须恰以单个换行结尾')
})

// 负例留证 2026-12-21：BUG-902——v4 tool/result 的 isError 在 data.message.isError，run-trajectory 读
// data.isError（恒 undefined）→ 工具错误计数恒 0（只靠英文 Error: 文本兜底）。
test('BUG-902 run-trajectory：v4 tool/result 的 message.isError 计入 toolErrors', () => {
  const report = analyzeTrajectory({
    rootSessionId: ROOT_ID,
    sessions: [{
      sessionId: ROOT_ID,
      events: [
        { type: 'session', id: ROOT_ID, createdAt: 1000, agentPreset: 'lead', delegationDepth: 0 },
        { type: 'tool/call', time: 1010, data: { step: 1, callId: 'c1', name: 'web_fetch', arguments: JSON.stringify({ url: 'https://example.com' }) } },
        { type: 'tool/result', time: 1020, data: { step: 1, callId: 'c1', message: { toolCallId: 'c1', isError: true, content: [{ type: 'text', text: 'boom' }] } } },
      ],
    }],
  })
  assert.equal(report.totals.toolCalls, 1)
  assert.equal(report.totals.toolErrors, 1)
})
