// research-projection.spec.ts — Host sessionProjections 纯增量折算与 Hub 会话归属反查单测。
// 覆盖：空流 / 非研究事件引用保持(Object.is) / 立项预检抑制 / HITL1&2 挂起与应答 / timed pending /
// 交付迁移 / 畸形与截断容错 / 重放幂等 / Hub 同 slug + cwd 归属解析与孤立归档负例。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  RESEARCH_RUN_PROJECTION_KEY,
  applyResearchRunEvent,
  classifyHitlCard,
  isProjectionReopened,
  isSessionProtocolLocked,
  foldResearchRunEvents,
  initialResearchRunState,
  projectResearchRunView,
  resolveRunSessionMatch,
  resolveSessionDotState,
  selectSessionResearchProjection,
  type ResearchRunProjection,
  type ResearchSessionsSnapshotLike,
} from '../../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import { foldHitlPending } from '../../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { extractSlugFromToolArgs } from '../../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'

test('空流与非研究事件：严格保持 idle 且无关事件返回原状态引用(Object.is)', () => {
  const s0 = initialResearchRunState({ createdAt: 1700000000000 })
  assert.equal(RESEARCH_RUN_PROJECTION_KEY, 'researchRun')
  const v0 = projectResearchRunView(s0)
  assert.deepEqual(v0, {
    schemaVersion: 1,
    slug: null,
    phase: 'idle',
    hitlKind: null,
    deliveredPath: null,
    reopenedAt: null,
    isSeeded: false,
    updatedAt: 1700000000000,
  })
  assert.equal(projectResearchRunView(s0), v0, '同一 state 引用必须复用 view 引用')

  const noiseEvents = [
    null,
    undefined,
    'corrupted',
    { type: 'turn/start', time: 1700000001000, data: {} },
    { type: 'assistant/message', time: 1700000002000, data: { text: 'hello' } },
    { type: 'user/message', time: 1700000003000, data: {} },
    { type: 'tool/call', time: 1700000004000, data: { name: 'bash', arguments: '{"command":"ls"}' } },
    { type: 'tool/call', time: 1700000005000, data: { name: 'read', arguments: '{"file_path":"README.md"}' } },
    { type: 'deliverables/presented', time: 1700000006000, data: { files: [{ path: 'drafts/final.md' }] } },
  ]
  let cur = s0
  for (const ev of noiseEvents) {
    const next = applyResearchRunEvent(cur, ev)
    assert.equal(Object.is(next, cur), true, `无关事件 ${JSON.stringify(ev)} 不得分配新 state`)
    cur = next
  }
})

test('全生命周期转移：intake → HITL1 挂起(含 timed pending 保持) → 应答 → 写绑定 running → HITL2 → 交付', () => {
  const events = [
    { type: 'tool/call', time: 100, data: { name: 'read', arguments: JSON.stringify({ file_path: 'drt_old_run/question.md' }) } },
    { type: 'tool/call', time: 200, data: { name: 'skill', arguments: JSON.stringify({ name: 'research-brief' }) } },
  ]
  // 立项预检 read 旧 bundle + skill research-brief：kickoffSeen 必须抑制旧 readSlug，不串旧题！
  const atKickoff = foldResearchRunEvents(events)
  assert.equal(atKickoff.phase, 'intake')
  assert.equal(atKickoff.slug, null)

  // HITL1 挂起
  const ask1 = {
    type: 'tool/call',
    time: 300,
    data: {
      name: 'ask_user_question',
      callId: 'call-hitl1',
      arguments: JSON.stringify({ questions: [{ id: 'research_type', header: '研究类型' }] }),
    },
  }
  const atHitl1 = foldResearchRunEvents([...events, ask1])
  assert.equal(atHitl1.phase, 'hitl_pending')
  assert.equal(atHitl1.hitlKind, 'hitl1')
  assert.equal(atHitl1.slug, null)

  // timed 超时落定：带 "pending":true 的 tool/result 仍保持 hitl_pending
  const timedPending = {
    type: 'tool/result',
    time: 350,
    data: { callId: 'call-hitl1', message: { content: [{ type: 'text', text: '{"pending":true}' }] } },
  }
  const stillPending = foldResearchRunEvents([...events, ask1, timedPending])
  assert.equal(stillPending.phase, 'hitl_pending')
  assert.equal(stillPending.hitlKind, 'hitl1')

  // 真人应答 + Lead 落笔写入新 bundle → running + 强绑定新 slug
  const answered = { type: 'user/message', time: 400, data: { source: { kind: 'user-question-reply', callId: 'call-hitl1' } } }
  const writeQ = {
    type: 'tool/call',
    time: 500,
    data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_new_topic/question.md' }) },
  }
  const running = foldResearchRunEvents([...events, ask1, timedPending, answered, writeQ])
  assert.equal(running.phase, 'running')
  assert.equal(running.slug, 'new_topic')
  assert.equal(running.hitlKind, null)

  // HITL2 挂起 → 回答 → present 交付（读者版优先于审计版）
  const ask2 = {
    type: 'tool/call',
    time: 600,
    data: {
      name: 'ask_user_question',
      callId: 'call-hitl2',
      arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery', header: '交付审阅' }] }),
    },
  }
  const atHitl2 = foldResearchRunEvents([...events, ask1, timedPending, answered, writeQ, ask2])
  assert.equal(atHitl2.phase, 'hitl_pending')
  assert.equal(atHitl2.hitlKind, 'hitl2')

  const ans2 = {
    type: 'tool/result',
    time: 650,
    data: { callId: 'call-hitl2', message: { content: [{ type: 'text', text: '{"answers":{"hitl2_delivery":"approve"}}' }] } },
  }
  const present = {
    type: 'deliverables/presented',
    time: 700,
    data: {
      turn: 4,
      callId: 'call-present',
      files: [
        { path: 'drt_new_topic/final/v1.md' },
        { path: 'drt_new_topic/final/readable-v1.md' },
      ],
    },
  }
  const delivered = foldResearchRunEvents([...events, ask1, timedPending, answered, writeQ, ask2, ans2, present])
  assert.equal(delivered.phase, 'delivered')
  assert.equal(delivered.slug, 'new_topic')
  assert.equal(delivered.deliveredPath, 'drt_new_topic/final/readable-v1.md')
  assert.equal(delivered.hitlKind, null)
  assert.equal(delivered.updatedAt, 700)
})

test('交付地址归属：绝对路径必须在会话 cwd 内；brief 属于终稿族；notes/drt_ 不算', () => {
  const header = { createdAt: 0, cwd: '/ws' }
  const delivered = (path: string) => foldResearchRunEvents([
    { type: 'deliverables/presented', time: 1, data: { turn: 1, callId: 'p1', files: [{ path }] } },
  ], header).deliveredPath
  assert.equal(delivered('/other/drt_x/final/v1.md'), null, '跨 workspace 绝对路径不得别名成当前 bundle')
  assert.equal(delivered('/ws/drt_x/final/v1.md'), 'drt_x/final/v1.md', 'cwd 内绝对路径正常交付')
  assert.equal(delivered('drt_x/final/brief.json'), 'drt_x/final/brief.json', 'brief 属于终稿族（BUG-799 同源）')
  assert.equal(delivered('notes/drt_x/final.md'), null, 'notes 嵌套不得冒充终稿')
  assert.equal(delivered('foo_drt_x/final.md'), null, '非段边界的 drt_ 前缀不得折成 drt_x')
})

test('恢复会话（无立项动作、直接读取目标 bundle）可合法读取 readSlug', () => {
  const resumed = foldResearchRunEvents([
    { type: 'tool/call', time: 900, data: { name: 'read', arguments: JSON.stringify({ file_path: 'archive/drt_past_case/final/v1.md' }) } },
  ])
  assert.equal(resumed.phase, 'running')
  assert.equal(resumed.slug, 'past_case')
})

test('畸形/截断事件与重放幂等性', () => {
  const malformed = [
    { type: 'tool/call', time: 'not-a-date', data: { name: 'write', arguments: '{"file_path":"drt_broken/' } },
    { type: 'tool/call', time: -10, data: { callId: 'ask-truncated', name: 'ask_user_question', arguments: '{truncated' } },
    { type: 'tool/result', time: 100, data: null },
    { type: 'deliverables/presented', time: 200, data: { files: 'not-an-array' } },
  ]
  const v1 = foldResearchRunEvents(malformed)
  const v2 = foldResearchRunEvents(malformed)
  assert.deepEqual(v1, v2)
  assert.equal(v1.phase, 'hitl_pending')
  assert.equal(v1.hitlKind, 'other')
  assert.equal(v1.slug, null)
})

test('selectSessionResearchProjection：优先活投影，冷启动回退 byId.projectionValues', () => {
  const s1 = 's1' as SessionId
  const s2 = 's2' as SessionId
  const s3 = 's3' as SessionId
  const liveProj: ResearchRunProjection = { schemaVersion: 1, slug: 'live_run', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_live_run/final/v1.md', updatedAt: 200 }
  const coldProj: ResearchRunProjection = { schemaVersion: 1, slug: 'cold_run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 100 }
  const sessions: ResearchSessionsSnapshotLike = {
    ids: [s1, s2, s3],
    byId: {
      s1: { id: s1, cwd: '/ws/a', projectionValues: { researchRun: coldProj } },
      s2: { id: s2, cwd: '/ws/a', projectionValues: { researchRun: coldProj } },
      s3: { id: s3, cwd: '/ws/a' },
    },
    projectionsBySession: {
      s1: { values: { researchRun: liveProj } },
    },
  }
  assert.equal(selectSessionResearchProjection(sessions, s1), liveProj)
  assert.equal(selectSessionResearchProjection(sessions, s2), coldProj)
  assert.equal(selectSessionResearchProjection(sessions, s3), null)
})

test('resolveRunSessionMatch：精准反查所属会话、跳过 subagent、跨工作区隔离、孤立归档不串台', () => {
  const sActiveA = 's-active-a' as SessionId
  const sOwnerB = 's-owner-b' as SessionId
  const sSubagent = 's-subagent' as SessionId
  const sOtherWs = 's-other-ws' as SessionId
  const sessions: ResearchSessionsSnapshotLike = {
    ids: [sActiveA, sOwnerB, sSubagent, sOtherWs],
    byId: {
      's-active-a': {
        id: sActiveA,
        cwd: '/ws/research',
        updatedAt: 500,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: 'topic-a', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 500 },
        },
      },
      's-owner-b': {
        id: sOwnerB,
        cwd: '/ws/research',
        updatedAt: 400,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: 'topic-b', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_topic-b/final/readable-v1.md', updatedAt: 400 },
        },
      },
      's-subagent': {
        id: sSubagent,
        origin: 'subagent',
        cwd: '/ws/research',
        updatedAt: 999,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: 'topic-b', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 999 },
        },
      },
      's-other-ws': {
        id: sOtherWs,
        cwd: '/ws/elsewhere',
        updatedAt: 999,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: 'topic-orphan', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_topic-orphan/final/v1.md', updatedAt: 999 },
        },
      },
    },
    projectionsBySession: {},
  }

  // 在 A 题会话下点 B 题：必须精准切到 s-owner-b（忽略更新的 subagent），绝不复用 activeSessionId！
  const matchB = resolveRunSessionMatch({
    slug: 'drt_topic-b',
    workspaceCwd: '/ws/research',
    activeSessionId: sActiveA,
    sessions,
  })
  assert.equal(matchB.kind, 'owned')
  if (matchB.kind !== 'owned') return
  assert.equal(matchB.sessionId, 's-owner-b')
  assert.equal(matchB.isActive, false)

  // 同 slug 但在另一个 workspace：不得跨工作区串台 → orphan
  const matchOtherWs = resolveRunSessionMatch({
    slug: 'topic-orphan',
    workspaceCwd: '/ws/research',
    activeSessionId: sActiveA,
    sessions,
  })
  assert.equal(matchOtherWs.kind, 'orphan')

  // 磁盘归档无对应本地会话：返回 orphan，绝不伪造 activeSessionId 归属
  const matchMissing = resolveRunSessionMatch({
    slug: 'untracked-archive',
    workspaceCwd: '/ws/research',
    activeSessionId: sActiveA,
    sessions,
  })
  assert.equal(matchMissing.kind, 'orphan')
})

// 负例留证 2026-11-28：BUG-482——同会话二次研究写入新 slug drt_run2 时，research-projection 未清空
// 上一场 drt_run1 的 deliveredPath，导致新 run 错误沿用旧终稿路径并停在 delivered 态。
// 红配方：去掉 writeSlug 切换不同新 slug 时重置 deliveredPath: null 的逻辑。
test('BUG-482 同会话写切到新 slug drt_run2 时清空旧 drt_run1 的 deliveredPath；写回同 slug 保留 deliveredPath', () => {
  let state = initialResearchRunState({ createdAt: 100 })
  state = applyResearchRunEvent(state, {
    type: 'tool/call',
    time: 200,
    data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_run1/question.md' }) },
  })
  state = applyResearchRunEvent(state, {
    type: 'deliverables/presented',
    time: 300,
    data: { files: [{ path: 'drt_run1/final/readable-v1.md' }] },
  })
  assert.equal(projectResearchRunView(state).phase, 'delivered')
  assert.equal(projectResearchRunView(state).deliveredPath, 'drt_run1/final/readable-v1.md')

  // 负控：同 slug 再写文件保持 deliveredPath 与状态引用不变
  const sameSlugState = applyResearchRunEvent(state, {
    type: 'tool/call',
    time: 350,
    data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_run1/final.md' }) },
  })
  assert.equal(Object.is(sameSlugState, state), true, '写回同一 slug 不得清空 deliveredPath 或分配新 state')

  // 切到新 slug drt_run2：必须清空旧 deliveredPath，回到 running
  const run2State = applyResearchRunEvent(state, {
    type: 'tool/call',
    time: 400,
    data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_run2/question.md' }) },
  })
  const view2 = projectResearchRunView(run2State)
  assert.equal(view2.slug, 'run2')
  assert.equal(view2.phase, 'running')
  assert.equal(view2.deliveredPath, null, '同会话切到新 slug 必须清空上一场的 deliveredPath')
})

// 负例留证 2026-12-09：BUG-771 —— 投影把交付当终态：present 之后同一 bundle 在更晚回合被写
// 也永远停在 delivered，侧栏书架/顶栏胶囊/圆点各自把旧交付当当前状态。
// 红配方：删掉 applyResearchRunEvent 里 `reopenedEvidence` 分支（reopenedAt 永不置位）。
test('BUG-771 交付后更晚回合写同一 bundle → reopenedAt 置位；同回合/记账写/回合未知不误报；新 present 清空', () => {
  const t = 1_800_000_000_000
  const write = (time: number, turn: number, path: string) => ({
    type: 'tool/call',
    time,
    data: { turn, step: 1, callId: `c-${turn}-${time}`, name: 'write', arguments: JSON.stringify({ file_path: path }) },
  })
  const present = (time: number, turn: number, path: string) => ({
    type: 'deliverables/presented',
    time,
    data: { turn, callId: `p-${time}`, files: [{ path }] },
  })

  const base = [
    write(t, 1, 'drt_w/question.md'),
    present(t + 1, 2, 'drt_w/final/v1.md'),
  ]
  const atDelivery = foldResearchRunEvents(base)
  assert.equal(atDelivery.phase, 'delivered')
  assert.equal(atDelivery.reopenedAt, null, '刚交付不得预置重开')

  // 更晚回合写同 bundle 的研究件 → 重开（phase 仍是 delivered：交付过是事实，重跑是另一个事实）
  const reopened = foldResearchRunEvents([...base, write(t + 2, 3, 'drt_w/final/v2.md')])
  assert.equal(reopened.phase, 'delivered')
  assert.equal(reopened.reopenedAt, t + 2)

  // 同一回合（present 所在回合）的尾随写：不算重开
  assert.equal(foldResearchRunEvents([...base, write(t + 3, 2, 'drt_w/final/v2.md')]).reopenedAt, null)

  // 记账写（journal/run/ops 回执）：不是重跑，不得翻成重跑中
  for (const path of ['drt_w/journal.md', 'drt_w/run.md', 'drt_w/delivered.json', 'drt_w/acceptance.md']) {
    assert.equal(foldResearchRunEvents([...base, write(t + 4, 5, path)]).reopenedAt, null, `${path} 是记账写，不得翻成重跑`)
  }

  // 回合未知（旧日志/合成事件）：保守不重开，绝不伪造进行态
  const unknownTurn = { type: 'tool/call', time: t + 5, data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_w/final/v2.md' }) } }
  assert.equal(foldResearchRunEvents([...base, unknownTurn]).reopenedAt, null)

  // 新一轮 present 清空重开
  const redelivered = foldResearchRunEvents([
    ...base,
    write(t + 2, 3, 'drt_w/final/v2.md'),
    present(t + 6, 4, 'drt_w/final/v2.md'),
  ])
  assert.equal(redelivered.reopenedAt, null)

  // 切到新 slug 的新 run：旧 bundle 的重开标记必须清空
  const switched = foldResearchRunEvents([
    ...base,
    write(t + 2, 3, 'drt_w/final/v2.md'),
    write(t + 7, 5, 'drt_other/question.md'),
  ])
  assert.equal(switched.deliveredPath, null)
  assert.equal(switched.reopenedAt, null)
})

// 负例留证 2026-12-04：BUG-516（类修）——resolveRunSessionMatch 必须跳过 archivedIds，
// 避免 Hub RunsView 反查出已归档会话并点击引发 clearArchivedCurrent 死空屏；
// BUG-527——resolveSessionDotState 必须以 running 真值区分 ongoing 与 idle。
test('BUG-516 & BUG-527：resolveRunSessionMatch 排除 archivedIds，resolveSessionDotState 按 running 真值折算', () => {
  const sArch = 's-arch' as SessionId
  const sessions: ResearchSessionsSnapshotLike = {
    ids: [sArch],
    byId: {
      's-arch': {
        id: sArch,
        cwd: '/ws/research',
        updatedAt: 500,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: 'topic-a', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_topic-a/final.md', updatedAt: 500 },
        },
      },
    },
    projectionsBySession: {},
  }
  const match = resolveRunSessionMatch({
    slug: 'topic-a',
    workspaceCwd: '/ws/research',
    activeSessionId: null,
    archivedIds: new Set(['s-arch']),
    sessions,
  })
  assert.equal(match.kind, 'orphan', '已归档会话不得被 Hub 当成可跳转的活跃/交付归属会话')

  assert.equal(resolveSessionDotState({ phase: 'hitl_pending' }, false), 'warning')
  assert.equal(resolveSessionDotState({ phase: 'delivered' }, true), 'done')
  assert.equal(resolveSessionDotState({ phase: 'running' }, true), 'ongoing')
  assert.equal(resolveSessionDotState({ phase: 'running' }, false), 'idle', '非活跃运行的历史 running 会话不得显示 ongoing 旋转蓝点')
  assert.equal(resolveSessionDotState(null, false), 'idle')
})

const writeCall = (time: number, turn: number, path: string) => ({
  type: 'tool/call',
  time,
  data: { turn, step: 1, callId: `w-${turn}-${time}`, name: 'write', arguments: JSON.stringify({ file_path: path }) },
})
const patchCall = (time: number, turn: number, input: string) => ({
  type: 'tool/call',
  time,
  data: { turn, step: 1, callId: `ap-${turn}-${time}`, name: 'apply_patch', arguments: JSON.stringify({ input }) },
})

// 负例留证 2026-12-13：BUG-774——WRITE_TOOLS 漏掉 apply_patch 且 primaryPathOfToolArgs 不解析 patch.input，
// 导致交付后模型按 DSH 推荐改用 apply_patch 修改 drt_<slug>/final.md 时 reopenedAt 永远为 null（BUG-771 回归）。
// 红配方：从 journal-wire.WRITE_TOOLS 移除 apply_patch → 下方 reopened.reopenedAt 变 null。
test('BUG-774 researchProjection：apply_patch（单文件/多文件/前导空白/Move to）在交付后更晚回合写入触发 reopenedAt，纯记账补丁不误触发', () => {
  const t = 1_800_000_000_000

  // 纯 apply_patch 起手同样强绑定 writeSlug
  const initPatch = foldResearchRunEvents([
    patchCall(t, 1, '*** Begin Patch\n *** Add File: drt_ap_demo/question.md\n+# q\n*** End Patch'),
  ])
  assert.equal(initPatch.slug, 'ap_demo')
  assert.equal(initPatch.phase, 'running')

  const base = [
    writeCall(t, 1, 'drt_ap_demo/question.md'),
    { type: 'deliverables/presented', time: t + 1, data: { turn: 2, callId: `p-${t + 1}`, files: [{ path: 'drt_ap_demo/final/v1.md' }] } },
  ]

  // 交付后用 apply_patch（含 journal.md 记账文件 + 实质修改 final.md）→ 必须识别第二目标并置位 reopenedAt
  const reopened = foldResearchRunEvents([
    ...base,
    patchCall(t + 2, 3, [
      '*** Begin Patch',
      '*** Update File: drt_ap_demo/journal.md',
      '@@',
      '-a',
      '+b',
      '*** Update File: drt_ap_demo/final.md',
      '@@',
      '-old',
      '+new',
      '*** End Patch',
    ].join('\n')),
  ])
  assert.equal(reopened.reopenedAt, t + 2)

  // 负控：纯记账文件 apply_patch 不翻成重开
  const bookkeepingOnly = foldResearchRunEvents([
    ...base,
    patchCall(t + 3, 4, '*** Begin Patch\n*** Update File: drt_ap_demo/run.md\n@@\n-a\n+b\n*** End Patch'),
  ])
  assert.equal(bookkeepingOnly.reopenedAt, null)
})

// 负例留证 2026-12-13：BUG-804——单次跨 bundle apply_patch（drt_demo/journal.md + drt_other/findings.md）
// 旧实现用全量 toolWritePathsOf 判实质写、writeSlug 只取首个 slug，把其它 bundle 的 findings 算到
// drt_demo 头上并误置 reopenedAt。红配方：恢复全局 hasSubstantiveWrite（不按 writeSlug 过滤）→ 本例红。
test('BUG-804：跨 bundle apply_patch 不用其它 bundle 的实质写触发本 bundle 重开', () => {
  const t = 1_800_000_000_000
  const base = [
    writeCall(t, 1, 'drt_demo/question.md'),
    { type: 'deliverables/presented', time: t + 1, data: { turn: 2, callId: `p-${t + 1}`, files: [{ path: 'drt_demo/final/v1.md' }] } },
  ]
  const cross = foldResearchRunEvents([
    ...base,
    patchCall(t + 2, 3, [
      '*** Begin Patch',
      '*** Update File: drt_demo/journal.md',
      '@@',
      '-a',
      '+b',
      '*** Update File: drt_other/findings.md',
      '@@',
      '-x',
      '+y',
      '*** End Patch',
    ].join('\n')),
  ])
  assert.equal(cross.reopenedAt, null, '其它 bundle 的 findings 不得把 drt_demo 标成重跑')

  const same = foldResearchRunEvents([
    ...base,
    patchCall(t + 3, 4, [
      '*** Begin Patch',
      '*** Update File: drt_demo/journal.md',
      '@@',
      '-a',
      '+b',
      '*** Update File: drt_demo/findings.md',
      '@@',
      '-x',
      '+y',
      '*** End Patch',
    ].join('\n')),
  ])
  assert.equal(same.reopenedAt, t + 3, '同一 bundle 的实质写仍应判重开')
})

test('V7 M8：hitl1_plan 2B 确认卡在 research-projection 折叠为 hitlKind=hitl1（含中英兜底）', () => {
  const projById = foldResearchRunEvents([
    { type: 'tool/call', data: { callId: 'c-plan-1', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl1_plan', options: [{ label: 'confirm' }] }] } } },
  ])
  assert.equal(projById.phase, 'hitl_pending')
  assert.equal(projById.hitlKind, 'hitl1')

  const projByEn = foldResearchRunEvents([
    { type: 'tool/call', data: { callId: 'c-plan-2', name: 'ask_user_question', arguments: { questions: [{ id: 'q', options: [{ label: 'Run as planned' }] }] } } },
  ])
  assert.equal(projByEn.hitlKind, 'hitl1')
})

// 负例留证 2026-12-16：BUG-852——把 resolveRunSessionMatch 里 !isInherited 优先臂去掉且 projectResearchRunView
// 去掉 isSeeded → s-fork (updatedAt=9000) 与 s-rewind 夺走 s-parent 归属（红）；还原 → 绿。
test('BUG-852：fork（isSeeded）与 rewind 子会话继承交付事件后不夺走原会话的 resolveRunSessionMatch 归属', () => {
  const ws = '/ws'
  const parentHeader = { createdAt: 500, cwd: ws, isSeeded: false }
  const forkHeader = { createdAt: 2500, cwd: ws, isSeeded: true }
  const events = [
    { type: 'tool/call', time: 1000, data: { name: 'write', arguments: { file_path: 'drt_probe/plan.md' } } },
    { type: 'tool/call', time: 2000, data: { name: 'present', arguments: { file_path: 'drt_probe/final/v1.md' } } },
    { type: 'deliverables/presented', time: 2200, data: { files: [{ path: 'drt_probe/final/v1.md' }], turn: 3 } },
  ]
  const parentProj = foldResearchRunEvents(events, parentHeader)
  const forkProj = foldResearchRunEvents([...events, { type: 'session/end-seed', time: 2500, data: { inherited: true } }], forkHeader)
  assert.equal(parentProj.isSeeded, false)
  assert.equal(forkProj.isSeeded, true)

  const matchFork = resolveRunSessionMatch({
    slug: 'drt_probe',
    workspaceCwd: ws,
    activeSessionId: null,
    sessions: {
      ids: [SessionId('s-parent'), SessionId('s-fork'), SessionId('s-sub')],
      byId: {
        [SessionId('s-parent')]: { id: SessionId('s-parent'), cwd: ws, updatedAt: 2000 },
        [SessionId('s-fork')]: { id: SessionId('s-fork'), cwd: ws, updatedAt: 9000 },
        [SessionId('s-sub')]: { id: SessionId('s-sub'), cwd: ws, origin: 'subagent', updatedAt: 9999 },
      },
      projectionsBySession: {
        [SessionId('s-parent')]: { values: { researchRun: parentProj } },
        [SessionId('s-fork')]: { values: { researchRun: forkProj } },
        [SessionId('s-sub')]: { values: { researchRun: parentProj } },
      },
    },
  })
  assert.equal(matchFork.kind, 'owned')
  if (matchFork.kind === 'owned') {
    assert.equal(matchFork.sessionId, SessionId('s-parent'), 'fork 子会话即使 updatedAt 更新也不得夺走父会话归属')
  }

  // 邻接变体：rewind origin 子会话同样不得夺走未归档父会话归属
  const matchRewind = resolveRunSessionMatch({
    slug: 'drt_probe',
    workspaceCwd: ws,
    activeSessionId: null,
    sessions: {
      ids: [SessionId('s-parent'), SessionId('s-rewind')],
      byId: {
        [SessionId('s-parent')]: { id: SessionId('s-parent'), cwd: ws, updatedAt: 2000 },
        [SessionId('s-rewind')]: { id: SessionId('s-rewind'), cwd: ws, origin: 'rewind', updatedAt: 9000 },
      },
      projectionsBySession: {
        [SessionId('s-parent')]: { values: { researchRun: parentProj } },
        [SessionId('s-rewind')]: { values: { researchRun: parentProj } },
      },
    },
  })
  assert.equal(matchRewind.kind, 'owned')
  if (matchRewind.kind === 'owned') {
    assert.equal(matchRewind.sessionId, SessionId('s-parent'), 'rewind 子会话不得夺走原会话归属')
  }
})

// 负例留证 2026-12-20：BUG-884——user/message 分支不查 source.kind（time-context/guard/子代理通知
// 会清待决 HITL）；TOOL_OUTCOME_UNKNOWN（崩溃恢复）结果被告成已终清 pending。两处都须保留。
test('BUG-884：非人类 user/message 与 TOOL_OUTCOME_UNKNOWN 不得清除 pending HITL', () => {
  const ask = {
    type: 'tool/call', time: 1,
    data: { name: 'ask_user_question', callId: 'ask-884', arguments: JSON.stringify({ questions: [{ id: 'research_type' }] }) },
  }
  assert.equal(foldResearchRunEvents([ask]).phase, 'hitl_pending')
  const nonHuman = foldResearchRunEvents([ask, { type: 'user/message', time: 2, data: { source: { kind: 'time-context' }, content: [] } }])
  assert.equal(nonHuman.phase, 'hitl_pending', 'time-context user/message 不得冒充真人应答')
  const crashed = foldResearchRunEvents([ask, {
    type: 'tool/result', time: 3,
    data: {
      message: { toolCallId: 'ask-884', isError: true, content: [{ type: 'text', text: 'The tool call was interrupted after it was recorded.' }] },
      error: { name: 'ToolOutcomeUnknownError', code: 'TOOL_OUTCOME_UNKNOWN' },
    },
  }])
  assert.equal(crashed.phase, 'hitl_pending', 'TOOL_OUTCOME_UNKNOWN 保持提问活跃（vendor user-questions）')
  const human = foldResearchRunEvents([ask, { type: 'user/message', time: 4, data: { source: { kind: 'user-question-reply', callId: 'ask-884' } } }])
  assert.notEqual(human.phase, 'hitl_pending', '负控：迟到答复（user-question-reply）关闭 pending')
  const plainUser = foldResearchRunEvents([ask, { type: 'user/message', time: 5, data: { source: { kind: 'user' } } }])
  assert.equal(plainUser.phase, 'hitl_pending', 'BUG-900：普通 user 消息不得清 pending（vendor 语义）')
})

// 负例留证 2026-12-20：BUG-884——护栏拒绝的失败 write 的 tool/result 不会撤销 tool/call 已置的
// writeSlug → isSessionProtocolLocked 永远 true。修复：记录 pendingWrite 快照，失败 result 回滚。
test('BUG-884：失败 write 不锁协议；先成功后失败的 write 回滚到前一个成功状态', () => {
  const writeCall884 = (callId: string, slug: string) => ({
    type: 'tool/call', time: 10,
    data: { callId, name: 'write', arguments: JSON.stringify({ file_path: `drt_${slug}/question.md` }) },
  })
  const result = (callId: string, failed: boolean, time = 20) => ({
    type: 'tool/result', time,
    data: {
      message: { toolCallId: callId, isError: failed, content: [{ type: 'text', text: failed ? 'guard rejected' : 'ok' }] },
    },
  })
  const failed = [writeCall884('w-884-reject', 'rejected'), result('w-884-reject', true)]
  const failedProjection = foldResearchRunEvents(failed)
  assert.equal(failedProjection.slug, null, '失败 write 不得建立 writeSlug')
  assert.equal(failedProjection.phase, 'idle')
  assert.equal(isSessionProtocolLocked(failed), false, '护栏拒绝不得锁协议')

  const first = [writeCall884('w-884-ok', 'kept'), result('w-884-ok', false)]
  const afterFirst = foldResearchRunEvents(first)
  assert.equal(afterFirst.slug, 'kept')
  const both = [...first, writeCall884('w-884-reject-2', 'rejected2'), result('w-884-reject-2', true, 30)]
  const afterSecond = foldResearchRunEvents(both)
  assert.equal(afterSecond.slug, 'kept', '失败 write 必须回滚到前一个成功 write 的状态')
  assert.equal(isSessionProtocolLocked(both), true, '此前成功 write 的锁仍保留（负控）')

  const unknownOutcome = [writeCall884('w-884-unknown', 'maybe'), {
    type: 'tool/result', time: 40,
    data: {
      message: { toolCallId: 'w-884-unknown', isError: true, content: [{ type: 'text', text: 'interrupted' }] },
      error: { name: 'ToolOutcomeUnknownError', code: 'TOOL_OUTCOME_UNKNOWN' },
    },
  }]
  assert.equal(foldResearchRunEvents(unknownOutcome).slug, 'maybe', 'TOOL_OUTCOME_UNKNOWN 写可能已落盘，不能当失败回滚')
})


// 负例留证 2026-12-21：BUG-900——research-projection 的 user/message 分支与 hitl-fold 同一错：只认 kind=user。
test('BUG-900 research-projection：user-question-reply 才清 pending，普通 user 消息不清', () => {
  const ask = { type: 'tool/call', time: 1, data: { name: 'ask_user_question', callId: 'ask-900', arguments: JSON.stringify({ questions: [{ id: 'research_type' }] }) } }
  const late = { type: 'user/message', time: 2, data: { source: { kind: 'user-question-reply', callId: 'ask-900' } } }
  assert.notEqual(foldResearchRunEvents([ask, late]).phase, 'hitl_pending', '迟到答复清 pending')
  assert.equal(foldResearchRunEvents([ask, { type: 'user/message', time: 3, data: { source: { kind: 'user' } } }]).phase, 'hitl_pending', '普通 user 消息不清 pending')
})

// 负例留证 2026-12-21：BUG-926——`tool/result` 的 data:null 穿过 typeof === 'object' 归一化，
// isResultForCall 只 guard data === undefined → 读 data.message 抛 TypeError（有 callId 的 pending ask 才触发）。
test('BUG-926 research-projection：pending ask 遇到 tool/result data:null 不抛，原样返回同一 state', () => {
  const ask = {
    type: 'tool/call', seq: 1, time: 1000,
    data: { turn: 1, name: 'ask_user_question', callId: 'ask-926', arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) },
  }
  const state = applyResearchRunEvent(initialResearchRunState(), ask)
  assert.equal(state.pendingAskCallId, 'ask-926')
  const malformed = applyResearchRunEvent(state, { type: 'tool/result', seq: 2, time: 2000, data: null })
  assert.equal(Object.is(malformed, state), true, 'malformed data:null 必须原样返回同一 state 引用')
  assert.equal(projectResearchRunView(malformed).phase, 'hitl_pending', 'pending 状态必须保持')
  assert.equal(foldResearchRunEvents([ask, { type: 'tool/result', seq: 2, time: 2000, data: null }]).phase, 'hitl_pending')

  // 负控：同一 ask 的正常 tool/result 仍清 pending
  const cleared = foldResearchRunEvents([ask, {
    type: 'tool/result', seq: 2, time: 2000,
    data: { message: { toolCallId: 'ask-926', content: [{ type: 'text', text: 'answered' }] } },
  }])
  assert.equal(cleared.phase, 'idle', '负控：正常 tool/result 仍清 pending')
})

// 负例留证 2026-12-21：BUG-929——projection init/apply 不接 inheritedEventCount（vendor 的
// user-questions projection 会跳过 seq < inheritedEventCount）；seeded fork 的继承 ask/write/present
// 仍折成 hitl_pending / delivered，fork 被当成还在等拍板或已交付。
test('BUG-929 research-projection：inheritedEventCount 之前的继承事件不折叠，fork 自己的事件仍生效', () => {
  const header = { createdAt: 500, cwd: '/ws', isSeeded: true }
  const inheritedAsk = {
    type: 'tool/call', seq: 0, time: 1000,
    data: { turn: 1, name: 'ask_user_question', callId: 'ask-inherited', arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) },
  }
  const ownAsk = {
    type: 'tool/call', seq: 2, time: 3000,
    data: { turn: 2, name: 'ask_user_question', callId: 'ask-own', arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) },
  }
  assert.equal(foldResearchRunEvents([inheritedAsk], header, 1).phase, 'idle', '继承前缀的 ask 不得报 hitl_pending')
  assert.equal(foldResearchRunEvents([inheritedAsk], header).phase, 'hitl_pending', '负控：未给边界时同事件流仍按旧语义折叠')
  assert.equal(foldResearchRunEvents([inheritedAsk, ownAsk], header, 1).phase, 'hitl_pending', '负控：fork 自己的新 ask 仍进入投影')

  const inheritedWrite = {
    type: 'tool/call', seq: 0, time: 100,
    data: { turn: 1, name: 'write', arguments: JSON.stringify({ file_path: 'drt_x/final/v1.md' }) },
  }
  const inheritedPresent = {
    type: 'deliverables/presented', seq: 1, time: 200,
    data: { turn: 1, callId: 'p1', files: [{ path: 'drt_x/final/v1.md' }] },
  }
  assert.equal(foldResearchRunEvents([inheritedWrite, inheritedPresent], header, 2).phase, 'idle', '继承前缀的 write/present 不得报 delivered')

  // 同一状态机：initialResearchRunState(header, inheritedEventCount) + applyResearchRunEvent
  let state = initialResearchRunState(header, 1)
  assert.equal(Object.is(applyResearchRunEvent(state, inheritedAsk), state), true, '继承事件必须原样返回 state')
  state = applyResearchRunEvent(state, ownAsk)
  assert.equal(projectResearchRunView(state).phase, 'hitl_pending', 'fork 自己的新 ask 仍生效')
})

// 负例留证 2026-12-22：BUG-1047 — 单槽 pendingWrite 被并发 write 覆盖，双败后 slug 仍被污染；
// 迟到失败 write 还会抹掉先到的 deliverables/presented。
test('BUG-1047 research-projection：并发 write 双败清零、一败一成保留成功 slug、迟到失败不抹 delivered', () => {
  const w = (callId: string, slug: string, time: number) => ({
    type: 'tool/call', time,
    data: { callId, name: 'write', arguments: { file_path: `drt_${slug}/question.md` } },
  })
  const err = (callId: string, time: number) => ({
    type: 'tool/result', time,
    data: { message: { toolCallId: callId, isError: true }, error: { code: 'GUARD_DENIED' } },
  })
  const ok = (callId: string, time: number) => ({
    type: 'tool/result', time,
    data: { message: { toolCallId: callId, isError: false, content: [{ type: 'text', text: 'ok' }] } },
  })

  const bothFailed = foldResearchRunEvents([
    w('c1', 'alpha', 1),
    w('c2', 'beta', 2),
    err('c1', 3),
    err('c2', 4),
  ], { cwd: '/ws' })
  assert.equal(bothFailed.slug, null, 'BUG-1047：并发 write 双败后 slug 必须回滚为 null')

  const firstFailSecondOk = foldResearchRunEvents([
    w('c1', 'alpha', 1),
    w('c2', 'beta', 2),
    err('c1', 3),
    ok('c2', 4),
  ], { cwd: '/ws' })
  assert.equal(firstFailSecondOk.slug, 'beta', 'BUG-1047：c1 败 c2 成应保留 beta')

  const firstOkSecondFail = foldResearchRunEvents([
    w('c1', 'alpha', 1),
    w('c2', 'beta', 2),
    ok('c1', 3),
    err('c2', 4),
  ], { cwd: '/ws' })
  assert.equal(firstOkSecondFail.slug, 'alpha', 'BUG-1047：c1 成 c2 败应保留 alpha')

  const lateFailAfterPresent = foldResearchRunEvents([
    w('c1', 'alpha', 1),
    { type: 'deliverables/presented', time: 2, data: { callId: 'p1', files: [{ path: 'drt_alpha/final/v1.md' }] } },
    err('c1', 3),
  ], { cwd: '/ws' })
  assert.equal(lateFailAfterPresent.deliveredPath, 'drt_alpha/final/v1.md', 'BUG-1047：迟到失败 write 不得抹掉 deliveredPath')
})

// 负例留证 2026-12-22：BUG-1056 — 缺/空 callId 的 ask_user_question 将 pendingAskCallId 置为 ""，
// phaseOf 判 hitl_pending 而 isResultForCall 拒绝空串 → 永久锁死。
test('BUG-1056 research-projection：缺/空/非串 callId 的 ask_user_question 忽略不进入永久 hitl_pending', () => {
  for (const badCallId of [undefined, null, '', 123]) {
    const view = foldResearchRunEvents([
      {
        type: 'tool/call', time: 1,
        data: { name: 'ask_user_question', ...(badCallId === undefined ? {} : { callId: badCallId }), arguments: {} },
      },
      {
        type: 'tool/result', time: 2,
        data: { message: { toolCallId: '', isError: false } },
      },
    ], { cwd: '/ws' })
    assert.notEqual(view.phase, 'hitl_pending', `badCallId=${String(badCallId)} 不得永久锁定 hitl_pending`)
  }
  // 正控：非空 callId 仍正常进入 hitl_pending 并在 tool/result 解除
  const ask = { type: 'tool/call', time: 1, data: { name: 'ask_user_question', callId: 'ok-1', arguments: {} } }
  assert.equal(foldResearchRunEvents([ask], { cwd: '/ws' }).phase, 'hitl_pending')
  assert.equal(foldResearchRunEvents([
    ask,
    { type: 'tool/result', time: 2, data: { message: { toolCallId: 'ok-1', isError: false } } },
  ], { cwd: '/ws' }).phase, 'idle')
})

// 负例留证 2026-12-22：BUG-1038 — classifyHitlCard 扫全段 JSON 匹配 finalize，
// 导致含否定或讨论研究类型的问卡被误判为 hitl2_delivery。
test('BUG-1038 classifyHitlCard：散文提及 finalize 不误判 hitl2_delivery，真交付卡仍识别', () => {
  assert.equal(
    classifyHitlCard({ questions: [{ header: '研究范围', prompt: 'Before we finalize the research type, which market?' }] }),
    'hitl1_intake',
  )
  assert.equal(
    classifyHitlCard({ questions: [{ id: 'scope_q', prompt: 'Do not finalize yet — should we include EU?' }] }),
    'clarification',
  )
  assert.equal(
    classifyHitlCard({ questions: [{ id: 'hitl2_delivery', options: [{ label: '定稿（按现稿交付）' }] }] }),
    'hitl2_delivery',
  )
  assert.equal(
    classifyHitlCard({ questions: [{ options: [{ label: '按现稿定稿（Recommended）' }] }] }),
    'hitl2_delivery',
  )
})

// 负例留证 2026-12-23：BUG-1140 / BUG-1151 / BUG-1152 / BUG-1213 / BUG-1230 — 交付对齐、pending 误锁、复开边界与 multiedit slug 绑定。
test('BUG-1140: deliverables/presented aligns slug with deliveredPath across bundles', () => {
  const p = foldResearchRunEvents([
    { type: 'tool/call', time: 1, data: { name: 'write', callId: 'w1', turn: 1, arguments: JSON.stringify({ path: 'drt_a/question.md' }) } },
    { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_b/final/v1.md' }] } },
  ], { cwd: '/ws' })
  assert.equal(p.deliveredPath, 'drt_b/final/v1.md')
  assert.equal(p.slug, 'b')
})

test('BUG-1151: free-text containing "pending":true does not lock hitl_pending', () => {
  const ev = [
    { type: 'tool/call', time: 1, data: { name: 'ask_user_question', callId: 'a1', turn: 1, arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) } },
    { type: 'tool/result', time: 2, data: { message: { toolCallId: 'a1', content: [{ type: 'text', text: 'User answered: {"pending":true}' }] } } },
  ]
  assert.notEqual(foldResearchRunEvents(ev).phase, 'hitl_pending')
  assert.equal(foldHitlPending(ev).pending, false)

  const realTimed = [
    { type: 'tool/call', time: 1, data: { name: 'ask_user_question', callId: 'a1', turn: 1, arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) } },
    { type: 'tool/result', time: 2, data: { message: { toolCallId: 'a1', content: [{ type: 'text', text: '{"pending":true}' }] } } },
  ]
  assert.equal(foldHitlPending(realTimed).pending, true)
})

test('BUG-1152: writing notes/drt_a/scratch.md does not reopen delivered drt_a', () => {
  const p = foldResearchRunEvents([
    { type: 'tool/call', time: 1, data: { name: 'write', callId: 'w1', turn: 1, arguments: JSON.stringify({ path: 'drt_a/question.md' }) } },
    { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_a/final/v1.md' }] } },
    { type: 'tool/call', time: 3, data: { name: 'write', callId: 'w2', turn: 2, arguments: JSON.stringify({ path: 'notes/drt_a/scratch.md' }) } },
  ], { cwd: '/ws' })
  assert.equal(p.reopenedAt, null)
  assert.equal(isProjectionReopened(p), false)
})

test('BUG-1213: only workspace-root/archive/_abandoned drt_ writes reopen a delivered bundle', () => {
  const base = [
    { type: 'tool/call', time: 1, data: { name: 'write', callId: 'w1', turn: 1, arguments: JSON.stringify({ file_path: 'drt_a/question.md' }) } },
    { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_a/final/v1.md' }] } },
  ]
  const writeAt = (path: string) => ({ type: 'tool/call', time: 3, data: { name: 'write', callId: 'w2', turn: 2, arguments: JSON.stringify({ file_path: path }) } })
  for (const path of ['docs/drt_a/scratch.md', 'out/drt_a/scratch.md', 'tmp/drt_a/scratch.md', 'packages/drt_a/scratch.md', 'sandbox/drt_a/scratch.md', 'drt_a/../drt_a/scratch.md']) {
    assert.equal(isProjectionReopened(foldResearchRunEvents([...base, writeAt(path)], { cwd: '/ws' })), false, path)
  }
  for (const path of ['drt_a/scratch.md', 'archive/drt_a/scratch.md', '_abandoned/drt_a/scratch.md', '/ws/drt_a/scratch.md']) {
    assert.equal(isProjectionReopened(foldResearchRunEvents([...base, writeAt(path)], { cwd: '/ws' })), true, path)
  }
  assert.equal(isProjectionReopened(foldResearchRunEvents([...base, writeAt('/other/drt_a/scratch.md')], { cwd: '/ws' })), false)
})

test('BUG-1230: multiedit edits[] binds the slug and reopens a delivered bundle', () => {
  const re = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
  const args = { edits: [{ file_path: 'drt_demo/final/v1.md' }] }
  assert.equal(extractSlugFromToolArgs('multiedit', args, re), 'demo')
  const events = [
    { type: 'tool/call', time: 1, data: { name: 'multiedit', callId: 'c1', turn: 1, arguments: JSON.stringify(args) } },
    { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
    { type: 'tool/call', time: 3, data: { name: 'multiedit', callId: 'c2', turn: 2, arguments: JSON.stringify(args) } },
  ]
  const p = foldResearchRunEvents(events, { cwd: '/ws' })
  assert.equal(p.slug, 'demo')
  assert.notEqual(p.reopenedAt, null)
})

// 负例留证 2026-12-27：BUG-1242 —— workspaceRoot 自身是 bundle 时，根内绝对/相对写仍须绑定自身。
test('BUG-1242 workspaceRoot 自身是 bundle：投影不丢根内写绑定', () => {
  const writeAt = (path: string) => ({
    type: 'tool/call', time: 1,
    data: { name: 'write', callId: 'w1', turn: 1, arguments: JSON.stringify({ file_path: path }) },
  })
  assert.equal(foldResearchRunEvents([writeAt('/ws/drt_demo/topics.md')], { cwd: '/ws/drt_demo' }).slug, 'demo')
  assert.equal(foldResearchRunEvents([writeAt('topics.md')], { cwd: '/ws/drt_demo' }).slug, 'demo')
})

test('isProjectionReopened：重开后的 rerun 进入 hitl_pending 仍保持重开态', () => {
  const events = [
    { type: 'tool/call', time: 1, data: { name: 'write', callId: 'w1', turn: 1, arguments: JSON.stringify({ file_path: 'drt_demo/question.md' }) } },
    { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
    { type: 'tool/call', time: 3, data: { name: 'edit', callId: 'w2', turn: 2, arguments: JSON.stringify({ file_path: 'drt_demo/findings.md' }) } },
    { type: 'tool/call', time: 4, data: { name: 'ask_user_question', callId: 'a1', turn: 2, arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery', header: 'Review' }] }) } },
  ]
  const proj = foldResearchRunEvents(events, { cwd: '/ws' })
  assert.equal(proj.phase, 'hitl_pending')
  assert.ok((proj.reopenedAt ?? null) !== null)
  assert.equal(isProjectionReopened(proj), true)
})
