// ask-drive 回归 — ask 卡代答驱动策略与裁决（keyless；BUG-004/BUG-005 的契约钉）。
//
// 为什么是纯函数库：真浏览器/通道侧无法进 tests（layering 守卫禁子进程与网络）——把
// 驱动决策与成功裁决抽成"观察进、动作出"的纯函数，行为契约在这里钉死；浏览器适配层
// （tools/channel/hitl-answer.ts）只做 IO 搬运，其正确性由策略函数 + 下一场 run 实测收口。
//
// 核心契约（正本 = _backlog/bugs/BUG-004-hitl-answer-submit-not-landing.md）：
// ① UI 形状（卡头消失/题干更换）**永不**单独判"已提交"——多题卡 auto-advance 换题头
//    正是第 5 例假绿的形态（答 1/3 题自报完成）；
// ② Submit 可用 = 唯一提交动作；无卡可读 = 交回盘侧裁决，不自行宣布完成；
//
// 负例留证 2026-12-01：BUG-505——parseAskArgs 只认历史 `wait:-1`，现行 `timeout:-1` 被判成
// timed（log 原文 = `{"questions":[…],"timeout":-1}`）→「timeout:-1 → 无限期」例红；还原 → 绿。
// ③ 盘侧复核是 verdict（不落地 = 红），不是警告；
// ④ ask 形态（wait:-1 无限期）可从盘侧日志判别（BUG-005：活等待的兜底语义不同）。
//
// 负例留证 2026-10-09：BUG-004——driveVerdict 判据弱化（result 缺席 / UI 自报也当 settled 放行）
//   →「driveVerdict：未 settled」测红；还原判据 → 绿。
// 负例留证 2026-10-09：BUG-005——parseAskArgs 丢 wait 参数（或把 -1 当默认 timed）→「三问卡带
//   wait:-1」测红；还原 → 绿。
// 负例留证 2026-10-09：BUG-015——决策层退回「Submit 可用即 click-submit」（去意图符合性）→
//   「nextDriveAction：Submit 可用但预选与意图不符」测红；还原 → 绿。
// 负例留证 2026-10-09：BUG-017——parseAskQuestions 丢 header 字段（题面富集源缺席）→ deepEqual
//   红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readinessBindingOfBundle, readinessOfBundle } from '../../../checks/lib/shared/node-gate-contracts.ts'
import { closingProvenanceRow } from '../../../checks/lib/shared/hitl-provenance.ts'
import { isHitl2Mention } from '../../../checks/lib/shared/node-gate-session-gates.ts'
import { operateOnTargetCard } from '../../../checks/lib/channel/hitl-card-driver.ts'
import { deliveryAnswerGuard, isDeliveryReviewCard, answerBatchOf, customLandedInBatch, driveVerdict, hitlUiIdentityOf, hitlUiSessionOf, intentReconcile, nextDriveAction, optionIndexToClick, parseAskArgs, parseAskQuestions, pickTargetLabel, questionCardKeyOf, selectPendingSession, sidebarMissVerdict, submittedOptionLabel, type AskQuestionSummary } from '../../../checks/lib/channel/ask-drive.ts'

test('parseAskArgs：三问卡带 wait:-1 → 3 题 + 无限期（BUG-005 第 5 例现场的盘侧形态）', () => {
  const args = JSON.stringify({
    questions: [
      { id: 'research_type', question: 'q1', options: [{ label: 'a（Recommended）' }] },
      { id: 'depth', question: 'q2', options: [{ label: 'b（Recommended）' }] },
      { id: 'scope_lang', question: 'q3', options: [{ label: 'c（Recommended）' }] },
    ],
    wait: -1,
  })
  assert.deepEqual(parseAskArgs(args), { questionCount: 3, indefinite: true })
})

test('parseAskArgs：无 wait 参数 → 非无限期（preset 默认 600s timed 形态）', () => {
  const args = JSON.stringify({ questions: [{ id: 'hitl2_verdict', question: 'q', options: [{ label: '定稿' }] }] })
  assert.deepEqual(parseAskArgs(args), { questionCount: 1, indefinite: false })
})

test('parseAskArgs：现行 timeout:-1 → 无限期（BUG-505 真实现场；旧实现只认 wait）', () => {
  const args = JSON.stringify({ questions: [{ id: 'hitl2_delivery', question: 'q' }], timeout: -1 })
  assert.deepEqual(parseAskArgs(args), { questionCount: 1, indefinite: true })
  const timed = JSON.stringify({ questions: [{ id: 'hitl2_delivery', question: 'q' }], timeout: 600 })
  assert.deepEqual(parseAskArgs(timed), { questionCount: 1, indefinite: false })
})

test('parseAskArgs：坏参数串不抛——按未知形态处理（0 题 + 非无限期）', () => {
  assert.deepEqual(parseAskArgs('{not json'), { questionCount: 0, indefinite: false })
  assert.deepEqual(parseAskArgs(undefined), { questionCount: 0, indefinite: false })
})

// 负例留证 2026-12-01：BUG-505 同批实测——`--custom` 是交付闸文案写明的出路，实现却只认 pick，
// 给了 custom 仍 exit 4；更危险的是 custom 填卡失败时驱动仍提交预选「定稿」。红配方：删 custom 分支
// →「custom 显式作答放行」例红。
test('deliveryAnswerGuard：--custom 显式作答在 readiness 非 PASS 时放行（与 --pick 同属显式意图）', () => {
  const base: { isDeliveryCard: boolean; readiness: 'PASS' | 'FAIL' | null; pick: string; custom?: string | boolean } = {
    isDeliveryCard: true,
    readiness: 'FAIL',
    pick: 'recommended',
  }
  assert.equal(deliveryAnswerGuard(base).allow, false)
  assert.equal(deliveryAnswerGuard({ ...base, custom: true }).allow, true)
  assert.equal(deliveryAnswerGuard({ ...base, pick: '2' }).allow, true)
})

test('nextDriveAction：Submit 可用 = 唯一提交动作（点击它）', () => {
  const obs = { radioCount: 2, checkedCount: 1, submitFound: true, submitDisabled: false }
  assert.equal(nextDriveAction(obs).action, 'click-submit')
})

test('nextDriveAction：多题卡换题后（radio 在、本题未选中）→ click-option，绝不判完成（第 5 例回归钉）', () => {
  // 第 5 例现场形态：答完 Q1 auto-advance 到 Q2——新题头 + 新 radio 未选中 + Submit 禁用。
  // 旧启发式在此形态以"卡头消"判"提交完成"（假绿）；策略必须给 click-option 继续答。
  for (const submitDisabled of [true, false]) {
    const obs = { radioCount: 3, checkedCount: 0, submitFound: submitDisabled, submitDisabled }
    assert.equal(nextDriveAction(obs).action, 'click-option', `submitFound=${submitDisabled}`)
  }
})

test('nextDriveAction：本题已选中、Submit 缺席 → 复点选中项推进（实测复点即翻页）', () => {
  const obs = { radioCount: 3, checkedCount: 1, submitFound: false, submitDisabled: false }
  assert.equal(nextDriveAction(obs).action, 'click-option')
})

test('nextDriveAction：无卡可读 → abort 交盘侧裁决，不自行宣布完成', () => {
  const obs = { radioCount: 0, checkedCount: 0, submitFound: false, submitDisabled: false }
  assert.equal(nextDriveAction(obs).action, 'abort')
})

test('driveVerdict：未 settled（盘侧仍挂起 / result 缺席）= 红——UI 自报永不作为成功判据（BUG-004 裁决升格）', () => {
  const v = driveVerdict({ dryRun: false, settled: false, batch: [], clickCount: 3 })
  assert.equal(v.pass, false)
  assert.equal(v.exitCode, 1)
})

test('driveVerdict：settled + 混合批 = 绿，但跳过数必须显性（偏差不静默）', () => {
  const v = driveVerdict({
    dryRun: false, settled: true,
    batch: [
      { id: 'a', selected: ['x（Recommended）'] },
      { id: 'b', selected: [] },
    ],
    clickCount: 2,
  })
  assert.deepEqual({ pass: v.pass, exitCode: v.exitCode }, { pass: true, exitCode: 0 })
  assert.match(v.reason, /跳过 1 题/, '理由行未点名跳过数')
})

test('driveVerdict：settled + 批有实质作答 = 绿（exit 0）', () => {
  const v = driveVerdict({
    dryRun: false, settled: true,
    batch: [{ id: 'a', selected: ['x（Recommended）'] }, { id: 'b', selected: ['y（Recommended）'] }, { id: 'c', selected: ['z（Recommended）'] }],
    clickCount: 3,
  })
  assert.deepEqual({ pass: v.pass, exitCode: v.exitCode }, { pass: true, exitCode: 0 })
})

test('driveVerdict：dry-run 不判提交（信息性绿）——它本来就不该点', () => {
  const v = driveVerdict({ dryRun: true, settled: false, batch: [], clickCount: 0 })
  assert.deepEqual({ pass: v.pass, exitCode: v.exitCode }, { pass: true, exitCode: 0 })
})

test('driveVerdict：裁决吃盘侧 answer 批内容，不吃点击计数（活体验证发现的形态）', () => {
  // 活体验证实录：UI 在卡上预选/自动推进选中态，点击计数 = 0 而盘侧批非空——
  // 旧判据（answeredCount===0 → 红）在此形态假红。盘侧批有实质选择 = 唯一成功事实。
  const v = driveVerdict({
    dryRun: false, settled: true,
    batch: [{ id: 'hitl2_final', selected: ['按现稿定稿（Recommended）'] }],
    clickCount: 0,
  })
  assert.deepEqual({ pass: v.pass, exitCode: v.exitCode }, { pass: true, exitCode: 0 })
})

test('driveVerdict：settled 但批全空 = 红——空批提交即"把沉默当拍板"（不可放行）', () => {
  const v = driveVerdict({
    dryRun: false, settled: true,
    batch: [{ id: 'hitl2_final', selected: [] }],
    clickCount: 1,
  })
  assert.equal(v.pass, false)
  assert.equal(v.exitCode, 1)
})

test('driveVerdict：未 settled（盘侧仍挂起 / result 缺席）= 红', () => {
  for (const settled of [false]) {
    const v = driveVerdict({ dryRun: false, settled, batch: [], clickCount: 3 })
    assert.equal(v.exitCode, 1, `settled=${settled}`)
  }
})

test('answerBatchOf：从盘侧事件抠 ask 的 answer 批（result 缺席 → 空数组）', () => {
  const callId = 'call_x1'
  const events = [
    { type: 'tool/call', data: { callId, name: 'ask_user_question', arguments: '{"questions":[{"id":"q1"}]}' } },
    { type: 'tool/result', data: { message: { role: 'tool', source: { kind: 'tool', callId }, content: [
      { type: 'text', text: JSON.stringify({ answers: [{ id: 'q1', selected: ['a（Recommended）'] }] }) },
    ] } } },
  ]
  assert.deepEqual(answerBatchOf(events, callId), [{ id: 'q1', selected: ['a（Recommended）'] }])
  assert.deepEqual(answerBatchOf(events.slice(0, 1), callId), [], 'result 未落地 → 空数组')
  assert.deepEqual(answerBatchOf([{ type: 'turn/start' }], callId), [])
})

// ── BUG-015 契约：pick 实现（决策层）+ 意图对账（裁决后）——license run 劫持实录的机制钉 ──
// 劫持机制：UI 预选推荐项 → Submit 立即可用 → 旧决策层第一步就 click-submit，clickOption 的
// pick 逻辑永远够不着。修复 = 决策层带意图符合性（不符先改选）+ 盘侧落地批与 pick 命令对账。

test('parseAskQuestions：完整参数 → 逐题 id / header / prompt / option 标签（意图解析的输入面；header = provenance 题面富集源，BUG-017）', () => {
  const args = JSON.stringify({
    questions: [
      { id: 'hitl2', header: '交付审阅', question: '定稿还是补研究？', options: [{ label: '定稿（Recommended）' }, { label: '补研究：破单源' }] },
    ],
  })
  assert.deepEqual(parseAskQuestions(args), [
    { id: 'hitl2', header: '交付审阅', prompt: '定稿还是补研究？', options: ['定稿（Recommended）', '补研究：破单源'] },
  ])
  assert.deepEqual(parseAskQuestions('{not json'), [], '坏串 → 空数组（不猜）')
  assert.deepEqual(parseAskQuestions(undefined), [])
})

test('pickTargetLabel：recommended → 带 Recommended 标签；缺席 → 回退首项并标 fallback', () => {
  const labels = ['定稿（Recommended）', '补研究：破单源']
  assert.deepEqual(pickTargetLabel(labels, 'recommended'), { label: '定稿（Recommended）', resolved: 'exact' })
  assert.deepEqual(pickTargetLabel(['甲', '乙'], 'recommended'), { label: '甲', resolved: 'fallback' }, '无 Recommended 标签 → 回退首项（回退是确定性的，对账仍可判）')
})

test('pickTargetLabel：中文「（推荐）」与英文 Recommended 同源识别（同一 RECOMMENDED_SUFFIX_RE）', () => {
  assert.deepEqual(pickTargetLabel(['甲（推荐）', '乙'], 'recommended'), { label: '甲（推荐）', resolved: 'exact' })
  assert.deepEqual(pickTargetLabel(['甲 (Recommended)', '乙'], 'recommended'), { label: '甲 (Recommended)', resolved: 'exact' })
})

test('optionIndexToClick：预选项不符合 pick 时点击目标项，而非重复点击错误预选', () => {
  const labels = ['定稿（Recommended）', '补研究：破单源']
  assert.equal(optionIndexToClick({ optionLabels: labels, checkedIndex: 0, pick: '2' }), 1)
  assert.equal(optionIndexToClick({ optionLabels: labels, checkedIndex: 1, pick: '2' }), 1, '意图相符且需推进时允许复点当前项')
  assert.equal(optionIndexToClick({ optionLabels: labels, checkedIndex: null, pick: '2' }), 1, '没有预选时选择 pick 目标')
  assert.equal(optionIndexToClick({ optionLabels: labels, checkedIndex: 0, pick: '9' }), 0, '目标不可解析时不猜改，保留当前项并由盘侧对账裁决')
})

interface PendingSessionCandidate {
  sessionId: string
  canonicalSessionId?: string
  logPath: string
  title: string | null
  pending: boolean
}

function pickPendingSession(
  candidates: PendingSessionCandidate[],
  requestedTitle: string | null = null,
): { candidate: PendingSessionCandidate | null; reason: string | null } {
  const res = selectPendingSession(candidates, requestedTitle)
  const rawCandidate: unknown = res.candidate
  if (rawCandidate === null) return { candidate: null, reason: res.reason }
  assert.ok(typeof rawCandidate === 'object')
  assert.ok('sessionId' in rawCandidate && typeof rawCandidate.sessionId === 'string')
  assert.ok('logPath' in rawCandidate && typeof rawCandidate.logPath === 'string')
  assert.ok('pending' in rawCandidate && typeof rawCandidate.pending === 'boolean')
  const title = 'title' in rawCandidate && typeof rawCandidate.title === 'string' ? rawCandidate.title : null
  const canonicalSessionId = 'canonicalSessionId' in rawCandidate && typeof rawCandidate.canonicalSessionId === 'string'
    ? rawCandidate.canonicalSessionId
    : undefined
  return {
    candidate: {
      sessionId: rawCandidate.sessionId,
      ...(canonicalSessionId !== undefined ? { canonicalSessionId } : {}),
      logPath: rawCandidate.logPath,
      title,
      pending: rawCandidate.pending,
    },
    reason: res.reason,
  }
}

test('selectPendingSession：明确标题必须唯一且仍挂起；缺省选择最近待答并要求 UI 可定位', () => {
  const candidates = [
    { sessionId: 's1', canonicalSessionId: 's1', logPath: '/s1.jsonl', title: 'Run Alpha', pending: true },
    { sessionId: 's2', canonicalSessionId: 's2', logPath: '/s2.jsonl', title: 'Run Beta', pending: true },
    { sessionId: 's3', canonicalSessionId: 's3', logPath: '/s3.jsonl', title: 'Run Archived', pending: false },
  ]
  const beta = pickPendingSession(candidates, 'Beta')
  assert.equal(beta.candidate?.sessionId, 's2')
  assert.equal(beta.candidate?.logPath, '/s2.jsonl', 'UI session ID 与盘侧 canonical 日志必须来自同一个候选')
  assert.equal(pickPendingSession(candidates, 'Archived').reason, 'session-not-pending')
  assert.equal(pickPendingSession(candidates, 'Run').reason, 'session-title-ambiguous')
  assert.equal(pickPendingSession(candidates).candidate?.sessionId, 's1')
  assert.equal(
    pickPendingSession([{ sessionId: 's4', canonicalSessionId: 's4', logPath: '/s4', title: null, pending: true }]).candidate?.sessionId,
    's4',
  )
  assert.equal(pickPendingSession([{ sessionId: 's5', logPath: '/s5', title: 'Untitled', pending: true }]).reason, 'session-id-unavailable')
})

test('selectPendingSession：标题/UI 目录身份必须与 canonical 日志头 ID 一致', () => {
  const mismatched = { sessionId: 'directory-a', canonicalSessionId: 'header-b', logPath: '/a/session.jsonl', title: 'Run Alpha', pending: true }
  assert.equal(pickPendingSession([mismatched]).reason, 'session-id-mismatch')
  assert.equal(pickPendingSession([mismatched], 'Alpha').reason, 'session-id-mismatch')
  const matching = { ...mismatched, canonicalSessionId: 'directory-a' }
  assert.equal(pickPendingSession([matching]).candidate?.sessionId, 'directory-a')
})

test('questionCardKeyOf：缺 session ID 或 callId 时不合成卡身份', () => {
  assert.equal(questionCardKeyOf('session-target', 'call-target'), 'question:session-target:call-target')
  assert.equal(questionCardKeyOf('', 'call-target'), null)
  assert.equal(questionCardKeyOf('session-target', null), null)
})

test('hitlUiSessionOf：标题与全页文字不能代替主视图 session ID', () => {
  type HitlUiSessionFn = (input?: {
    targetSessionId?: string
    activeSessionIds?: Array<string | null>
    selectedSessionIds?: Array<string | null>
  }) => ReturnType<typeof hitlUiSessionOf>
  const checkHitlUiSession = hitlUiSessionOf as HitlUiSessionFn
  const base = { targetSessionId: 'session-target', activeSessionIds: ['session-target'], selectedSessionIds: ['session-target'] }
  assert.deepEqual(checkHitlUiSession(base), { ready: true, reason: null })
  assert.equal(checkHitlUiSession({ ...base, activeSessionIds: ['session-old'] }).reason, 'active-session-mismatch')
  assert.equal(checkHitlUiSession({ ...base, activeSessionIds: [] }).reason, 'active-session-unavailable')
  assert.equal(checkHitlUiSession({ ...base, activeSessionIds: [null] }).reason, 'active-session-unavailable')
  assert.equal(checkHitlUiSession({ ...base, activeSessionIds: ['session-target', 'session-old'] }).reason, 'active-session-ambiguous')
  assert.equal(checkHitlUiSession({ ...base, selectedSessionIds: [] }).reason, 'session-row-not-selected')
  assert.equal(checkHitlUiSession({ ...base, selectedSessionIds: ['session-target', 'session-old'] }).reason, 'session-row-ambiguous')
})

test('hitlUiIdentityOf：只有主视图和唯一 ask 卡都匹配目标 session/callId 才可交互', () => {
  const targetSessionId = 'session-target'
  const callId = 'call-target'
  const expectedCardKey = questionCardKeyOf(targetSessionId, callId)
  const base = {
    targetSessionId,
    callId,
    activeSessionIds: [targetSessionId],
    selectedSessionIds: [targetSessionId],
    cardKeys: [expectedCardKey],
  }
  assert.deepEqual(hitlUiIdentityOf(base), { ready: true, reason: null, cardKey: expectedCardKey })
  assert.equal(hitlUiIdentityOf({ ...base, activeSessionIds: ['session-old'] }).reason, 'active-session-mismatch')
  assert.equal(hitlUiIdentityOf({ ...base, cardKeys: [] }).reason, 'ask-card-unavailable')
  assert.equal(hitlUiIdentityOf({ ...base, cardKeys: [null] }).reason, 'ask-card-identity-unavailable')
  assert.equal(hitlUiIdentityOf({ ...base, cardKeys: ['question:session-old:call-old'] }).reason, 'ask-card-mismatch')
  assert.equal(hitlUiIdentityOf({ ...base, cardKeys: [expectedCardKey, expectedCardKey] }).reason, 'ask-card-ambiguous')
  assert.equal(hitlUiIdentityOf({ ...base, callId: null }).reason, 'ask-call-id-unavailable')
})

test('optionIndexToClick：空选项返回 null（不猜）', () => {
  assert.equal(optionIndexToClick({ optionLabels: [], checkedIndex: null, pick: 'recommended' }), null)
})

test('pickTargetLabel：first → 首项；数字 N → 第 N 项；越界/空 → 不可解析（label=null，不猜）', () => {
  const labels = ['甲（Recommended）', '乙', '丙']
  assert.deepEqual(pickTargetLabel(labels, 'first'), { label: '甲（Recommended）', resolved: 'exact' })
  assert.deepEqual(pickTargetLabel(labels, '2'), { label: '乙', resolved: 'exact' })
  assert.deepEqual(pickTargetLabel(labels, '9'), { label: null, resolved: null }, '越界 → 不猜（对账据此响亮红）')
  assert.deepEqual(pickTargetLabel([], 'recommended'), { label: null, resolved: null })
})

test('nextDriveAction：Submit 可用但预选与意图不符 → click-option（先改选再提交）——BUG-015 劫持形态的决策层钉', () => {
  // license run 劫持实录形态：单题卡、UI 预选推荐项、Submit 已可用、pick=2 意图第二项。
  const obs = { radioCount: 2, checkedCount: 1, submitFound: true, submitDisabled: false, selectionMatchesIntent: false }
  const act = nextDriveAction(obs)
  assert.equal(act.action, 'click-option', 'Submit 可用 ≠ 意图达成——不符先改选')
  assert.match(act.reason, /意图/, '理由行须点名意图不符')
})

test('nextDriveAction：selectionMatchesIntent 缺席或相符 + Submit 可用 → click-submit（旧行为不破坏）', () => {
  const base = { radioCount: 2, checkedCount: 1, submitFound: true, submitDisabled: false }
  assert.equal(nextDriveAction(base).action, 'click-submit', '缺席（旧调用方）= 视为相符')
  assert.equal(nextDriveAction({ ...base, selectionMatchesIntent: true }).action, 'click-submit')
})

test('intentReconcile：落地批与 pick 一致 → ok（含 recommended 回退形态仍可判）', () => {
  const questions = [{ id: 'hitl2', prompt: 'q', options: ['定稿（Recommended）', '补研究：破单源'] }]
  const batch = [{ id: 'hitl2', selected: ['补研究：破单源'] }]
  assert.deepEqual(intentReconcile({ batch, questions, pick: '2' }), { ok: true, mismatches: [] })
  const batchRec = [{ id: 'hitl2', selected: ['定稿'] }]
  assert.equal(intentReconcile({ batch: batchRec, questions, pick: 'recommended' }).ok, true)
})

test('intentReconcile：vendor 真 UI 的 answer value 已剥推荐后缀（本轮真 run 的 ask 往返形状）→ ok', () => {
  const questions = [
    { id: 'research_type', prompt: '研究类型', options: ['对比评估 (Recommended)', '事态跟踪/时间线', '领域全景'] },
    { id: 'depth_output', prompt: '深度与输出', options: ['标准深度 · 对比报告 (Recommended)', '深度研究 · 完整报告', '快答 · 对比表'] },
    { id: 'hitl1_plan', prompt: '计划确认', options: ['按计划开跑 (Recommended)', '修订计划', '放弃'] },
  ]
  const batch = [
    { id: 'research_type', selected: ['对比评估'] },
    { id: 'depth_output', selected: ['标准深度 · 对比报告'] },
    { id: 'hitl1_plan', selected: ['按计划开跑'] },
  ]
  assert.deepEqual(intentReconcile({ batch, questions, pick: 'recommended' }), { ok: true, mismatches: [] })
  assert.equal(submittedOptionLabel(questions[0]!.options, '对比评估 (Recommended)'), '对比评估')
})

test('intentReconcile：裸 label 撞另一选项时 vendor 保留后缀 → expected 也保留', () => {
  const questions = [{ id: 'channel', prompt: 'q', options: ['Beta (Recommended)', 'Beta', 'Stable（推荐）'] }]
  // 第一项 recommended 与第二项完整 label 同名冲突 → 真 UI 提交带后缀的原 label。
  assert.equal(intentReconcile({ batch: [{ id: 'channel', selected: ['Beta (Recommended)'] }], questions, pick: 'recommended' }).ok, true)
  // 第三项（中文后缀）不撞名 → 剥后缀。
  assert.equal(intentReconcile({ batch: [{ id: 'channel', selected: ['Stable'] }], questions, pick: '3' }).ok, true)
  // 第二项裸 label 也是合法答案（它不是被选中的推荐项）。
  assert.equal(intentReconcile({ batch: [{ id: 'channel', selected: ['Beta'] }], questions, pick: '2' }).ok, true)
  // 负控：推荐项被剥成裸 label 与第二项撞名 → 不能算成意图达成（真 UI 不会这么提交）。
  assert.equal(intentReconcile({ batch: [{ id: 'channel', selected: ['Beta'] }], questions, pick: 'recommended' }).ok, false)
})

test('intentReconcile：落地与 pick 不符 → ok=false + 逐题报告——license run 劫持实录形态（答案落地但不是命令的答案）', () => {
  const questions = [{ id: 'hitl2', prompt: 'q', options: ['定稿（Recommended）', '补研究：破单源'] }]
  const batch = [{ id: 'hitl2', selected: ['定稿（Recommended）'] }] // 命令 pick=2，UI 预选被提交
  const rec = intentReconcile({ batch, questions, pick: '2' })
  assert.equal(rec.ok, false)
  assert.equal(rec.mismatches.length, 1)
  const mismatch = rec.mismatches[0]
  assert.ok(mismatch !== undefined)
  assert.deepEqual(
    { id: mismatch.id, expected: mismatch.expected, landed: mismatch.landed },
    { id: 'hitl2', expected: '补研究：破单源', landed: '定稿（Recommended）' },
  )
})

test('intentReconcile：目标不可解析（数字越界）→ 红，不猜；批缺席题不误报', () => {
  const questions = [
    { id: 'a', prompt: 'q1', options: ['x', 'y'] },
    { id: 'b', prompt: 'q2', options: ['m（Recommended）', 'n'] },
  ]
  const rec = intentReconcile({ batch: [{ id: 'a', selected: ['x'] }], questions, pick: '9' })
  assert.equal(rec.ok, false, '不可解析目标 = 意图未证实，不放行')
  assert.ok(rec.mismatches[0] !== undefined)
  assert.equal(rec.mismatches[0].id, 'a')
  const recOk = intentReconcile({ batch: [{ id: 'a', selected: ['x'] }], questions, pick: 'first' })
  assert.equal(recOk.ok, true, '批缺席的题（b）不进对账（跳过已由 driveVerdict 显性报告）')
})

// ── 纯文本作答题（2026-10-16 真实需求触发：nvidia 交付闭合的 HITL2 卡 Q1 是自由文本题，
//    旧驱动观察 radio=0 → abort「无选项可读」→ 整张卡答不了）──
test('nextDriveAction：纯文本题（无选项 + 有可填字段 + 给了作答文本）→ fill-text', () => {
  const act = nextDriveAction({ radioCount: 0, checkedCount: 0, submitFound: false, submitDisabled: false, textFieldAvailable: true, textValue: '', textAnswer: '按现稿定稿' })
  assert.equal(act.action, 'fill-text', JSON.stringify(act))
})

test('nextDriveAction：纯文本题已填到位（textValue === textAnswer）→ 不再重复填（幂等，防回环）', () => {
  const act = nextDriveAction({ radioCount: 0, checkedCount: 0, submitFound: true, submitDisabled: false, textFieldAvailable: true, textValue: '按现稿定稿', textAnswer: '按现稿定稿' })
  assert.equal(act.action, 'click-submit', JSON.stringify(act))
})

test('nextDriveAction：无选项又没给作答文本 → 仍 abort（不猜、fail-loud，旧行为不松）', () => {
  const act = nextDriveAction({ radioCount: 0, checkedCount: 0, submitFound: false, submitDisabled: false, textFieldAvailable: true, textValue: '' })
  assert.equal(act.action, 'abort', JSON.stringify(act))
})

test('nextDriveAction：有选项时文本面不夺权（老路径逐字不变）', () => {
  const act = nextDriveAction({ radioCount: 2, checkedCount: 0, submitFound: false, submitDisabled: false, textFieldAvailable: true, textValue: '', textAnswer: 'x' })
  assert.equal(act.action, 'click-option', JSON.stringify(act))
})

// ── 终局提交 vs 推进钮（2026-10-16 实卡：HITL2 第二题可选文本，Skip 可用 / Submit 禁用）──
test('nextDriveAction：零 radio 且 Submit 禁用、Skip 可用 → click-advance（可选文本题的标准出口）', () => {
  const act = nextDriveAction({ radioCount: 0, checkedCount: 0, submitFound: true, submitDisabled: true, advanceFound: true, advanceDisabled: false, textFieldAvailable: true, textValue: '' })
  assert.equal(act.action, 'click-advance', JSON.stringify(act))
})

test('nextDriveAction：零 radio 且 Submit 可用 → click-submit（终局提交优先，不被推进钮夺权）', () => {
  const act = nextDriveAction({
    radioCount: 0,
    checkedCount: 0,
    submitFound: true,
    submitDisabled: false,
    advanceFound: true,
    advanceDisabled: false,
  })
  assert.equal(act.action, 'click-submit', JSON.stringify(act))
})

test('nextDriveAction：选项题未选 → 不因推进钮可用而跳题（仍 click-option）', () => {
  const act = nextDriveAction({
    radioCount: 3,
    checkedCount: 0,
    submitFound: false,
    submitDisabled: false,
    advanceFound: true,
    advanceDisabled: false,
  })
  assert.equal(act.action, 'click-option', JSON.stringify(act))
})

test('nextDriveAction：选项题已预选但 Submit 禁用、Next 可用 → **仍 click-option**（预选≠登记；按推进钮会交空批）', () => {
  const act = nextDriveAction({
    radioCount: 3,
    checkedCount: 1,
    submitFound: true,
    submitDisabled: true,
    advanceFound: true,
    advanceDisabled: false,
  })
  assert.equal(act.action, 'click-option', JSON.stringify(act))
})

test('nextDriveAction：零 radio 且推进钮也禁用 → 仍 abort（不空转，fail-loud）', () => {
  const act = nextDriveAction({
    radioCount: 0,
    checkedCount: 0,
    submitFound: true,
    submitDisabled: true,
    advanceFound: true,
    advanceDisabled: true,
  })
  assert.equal(act.action, 'abort', JSON.stringify(act))
})

// ── 侧栏找不到目标行时的错因判据（BUG-031：通道实例老化 vs 目标确实不在侧栏）──
// 负例留证 2026-10-18：BUG-031——把组已全展开且零会话行的情形混入 absent → 丢失老化重启诊断，下方 aging 例红。
test('sidebarMissVerdict：扫窗命中 → cap（不是"不在侧栏"）', () => {
  const v = sidebarMissVerdict({ renderedSessionRows: 0, collapsedGroups: 0, capHit: true, diskPending: true })
  assert.equal(v.kind, 'cap', JSON.stringify(v))
})

test('sidebarMissVerdict：UI 零会话行 + 组已全展开 + 盘侧确有挂起 → aging（疑通道实例老化，处置=重启通道+新会话，BUG-031）', () => {
  const v = sidebarMissVerdict({ renderedSessionRows: 0, collapsedGroups: 0, capHit: false, diskPending: true })
  assert.equal(v.kind, 'aging', JSON.stringify(v))
  assert.match(v.message, /重启通道/)
})

// 负例留证 2026-10-18：BUG-037（兜底已试搜索仍不命中 → 仍打"疑实例老化 → 重启"的误诊文案）。
//   红配方：删掉 sidebarMissVerdict 里的 `if (triedSearch === true && searchHit !== true)` 分支
//           → 下方 not-in-scope 用例红（落回 aging/absent），且"不含重启"断言也红。
test('sidebarMissVerdict：兜底搜索已试且未命中 → not-in-scope，且不得再把"重启"当处置（BUG-037）', () => {
  const v = sidebarMissVerdict({
    renderedSessionRows: 0,
    collapsedGroups: 0,
    capHit: false,
    diskPending: true,
    triedSearch: true,
    searchHit: false,
  })
  assert.equal(v.kind, 'not-in-scope', JSON.stringify(v))
  assert.doesNotMatch(v.message, /重启/, '搜索兜底都试过了，还把重启当处置 = 误诊')
  assert.match(v.message, /标题/, '要给出可执行的对账动作')
})

test('sidebarMissVerdict：侧栏壳未渲染 → not-ready，不得判成 not-in-scope/aging', () => {
  const v = sidebarMissVerdict({
    renderedSessionRows: 0,
    collapsedGroups: 0,
    capHit: false,
    diskPending: true,
    triedSearch: true,
    searchHit: false,
    pageReady: false,
  })
  assert.equal(v.kind, 'not-ready', JSON.stringify(v))
  assert.match(v.message, /尚未渲染|未就绪/)
})

test('sidebarMissVerdict：搜索命中则不走 miss 判据（该分支前提 = searchHit 非 true）', () => {
  const v = sidebarMissVerdict({
    renderedSessionRows: 0,
    collapsedGroups: 0,
    capHit: false,
    diskPending: true,
    triedSearch: true,
    searchHit: true,
  })
  assert.notEqual(v.kind, 'not-in-scope', JSON.stringify(v))
})

test('sidebarMissVerdict：仍有折叠组在 → absent（不能断言老化——先展开再说）', () => {
  const v = sidebarMissVerdict({ renderedSessionRows: 0, collapsedGroups: 2, capHit: false, diskPending: true })
  assert.equal(v.kind, 'absent', JSON.stringify(v))
})

test('sidebarMissVerdict：渲染出了会话行但目标不在其中 → absent（真不在侧栏）', () => {
  const v = sidebarMissVerdict({ renderedSessionRows: 12, collapsedGroups: 0, capHit: false, diskPending: true })
  assert.equal(v.kind, 'absent', JSON.stringify(v))
})

test('sidebarMissVerdict：盘侧已无挂起（目标非真挂起）→ absent（别把"已答/已终局"说成老化）', () => {
  const v = sidebarMissVerdict({ renderedSessionRows: 0, collapsedGroups: 0, capHit: false, diskPending: false })
  assert.equal(v.kind, 'absent', JSON.stringify(v))
})

// ── custom 文本是否真进答复批（BUG-032：UI 自定义是"替换选择"语义，二者只能留一个）──
// 负例留证 2026-10-18：BUG-032——把仅有选项 label 无 custom 的批也判 customLanded=true → 静默丢失形态例红。
test('customLandedInBatch：批里带 custom 文本 → true（真进批的形态：selected:[] + custom，BUG-032）', () => {
  const batch = [{ id: 'q1', selected: [], custom: '仍需一处修订（我逐项核过盘面）：\n\n① …' }]
  assert.equal(customLandedInBatch({ batch, custom: '仍需一处修订（我逐项核过盘面）：' }), true)
})

test('customLandedInBatch：批里只有选项 label、没有 custom → false（本次实测的静默丢失形态）', () => {
  const batch = [{ id: 'q1', selected: ['修订表述（说明哪段）'] }]
  assert.equal(customLandedInBatch({ batch, custom: '仍需一处修订：① 拆括号' }), false)
})

test('customLandedInBatch：空批 → false；custom 为空串 → false（缺省不判"在场"）', () => {
  assert.equal(customLandedInBatch({ batch: [], custom: 'x' }), false)
  assert.equal(customLandedInBatch({ batch: [{ id: 'q1', selected: [], custom: 'y' }], custom: '   ' }), false)
})

test('customLandedInBatch：多题批里任一带该文本即 true', () => {
  const batch = [{ id: 'q1', selected: ['定稿'] }, { id: 'q2', selected: [], custom: '具体指明项：§一 压短' }]
  assert.equal(customLandedInBatch({ batch, custom: '具体指明项：§一 压短' }), true)
})

// 负例留证 2026-10-18：代答在 review FAIL 态给交付卡投「定稿」→ 交付越过前置（端到端实测）。
//   红配方：删掉 deliveryAnswerGuard 的 `if (pick !== 'recommended')` 与自拒分支 → 下方用例红。
test('交付代答闸：默认档遇 readiness 非 PASS 的交付卡必须自拒；显式指定才放行（运行纪律）', () => {
  const refuse = deliveryAnswerGuard({ isDeliveryCard: true, readiness: 'FAIL', pick: 'recommended' })
  assert.equal(refuse.allow, false, '默认档不得把定稿投给未过审的报告')
  assert.match(refuse.reason, /越过前置|PASS/, '要说明依据')
  assert.match(refuse.reason, /--pick|人工/, '要给出路')
  assert.equal(deliveryAnswerGuard({ isDeliveryCard: true, readiness: 'PASS' }).allow, true, 'PASS 态正常放行')
  assert.equal(deliveryAnswerGuard({ isDeliveryCard: true, readiness: 'FAIL', pick: '2' }).allow, true, '操作者显式指定 = 有意为之')
  assert.equal(deliveryAnswerGuard({ isDeliveryCard: true, readiness: null, pick: 'recommended' }).allow, false, '无判定行同样不放行')
  assert.equal(deliveryAnswerGuard({ isDeliveryCard: false, readiness: 'FAIL' }).allow, true, '非交付卡不受此闸约束')
})

/** 驱动输入的规范形状（= parseAskQuestions 的产物）：缺 id/question 的卡归一为 ''（与解析器同形）。 */
const askCard = (header: string, options: readonly string[], id = ''): AskQuestionSummary[] => [
  { id, header, prompt: '', options: [...options] },
]

test('交付审阅卡识别：选项含定稿+补研究/修订族才认；HITL1 三问卡不认', () => {
  const hitl2 = askCard('交付审阅', ['按现稿定稿 (Recommended)', '补研究', '修订表述'])
  const hitl1 = askCard('研究类型', ['探索性全景 (Recommended)', '快速事实核查'])
  assert.equal(isDeliveryReviewCard(hitl2), true)
  assert.equal(isDeliveryReviewCard(hitl1), false)
  assert.equal(isDeliveryReviewCard([]), false)
})

// 负例留证 2026-10-18：BUG-041（用 `run-kickoff --session` 发自由文本关闭挂起问询——仓里官方的恢复手段
//   ——不落任何记账 → 交付段 §Decisions 无 HITL2 行，门②/门③ 如实判红，而复盘时看不出"谁在何时答的"）。
//   红配方：删掉 closingProvenanceRow 的「交付审阅」/「代理模拟」措辞或去掉该函数调用 → 下方用例红。
test('自由文本关闭挂起的记账行：含卡名 + 代理标记 + 文本摘录，且被门认作 HITL2 记录行（同钉）', () => {
  const row = closingProvenanceRow({ cardKey: 'anchor-2', text: '按现稿定稿，别再改了', date: '2026-10-18' })
  assert.match(row, /交付审阅/, '要写明关的是哪张卡')
  assert.match(row, /代理模拟|操作侧/, '要标明作答者非用户本人')
  assert.match(row, /按现稿定稿/, '要留文本摘录（复盘依据）')
  assert.equal(isHitl2Mention(row), true, '门侧记录判据必须认这条行——否则记账白落（同钉）')
})

test('自由文本关闭挂起的记账行：HITL1 卡不得被门认成 HITL2 拍板行（不越权）', () => {
  const row = closingProvenanceRow({ cardKey: 'anchor-1', text: '按计划开跑', date: '2026-10-18' })
  assert.match(row, /计划确认|HITL1/)
  assert.equal(isHitl2Mention(row), false, 'HITL1 的记账不能顶替交付记录行')
})

test('交付审阅卡识别（缺陷⑧）：选项缺"补研究/修订"族时，靠 ask 原文兜底（实测形态）', () => {
  const realCard = askCard('交付审阅', ['按现稿定稿 (Recommended)', '继续打磨'])
  // 2026-11-24（BUG-426）：判型收敛到 askKindOf 后，这张卡**不带 askText 也认**——它的 wire 文本
  // 含「按现稿定稿」，属判型正本的 hitl2 签名；旧断言（false）编码的是「只按选项标签」的旧实现。
  assert.equal(isDeliveryReviewCard(realCard), true, '判型正本认得（按现稿定稿 = hitl2 签名）')
  assert.equal(isDeliveryReviewCard(realCard, JSON.stringify(realCard)), true, '原文含「交付审阅」→ 必须认（同钉）')
  assert.equal(isDeliveryReviewCard(askCard('研究类型', ['探索性全景']), '研究类型/深度/口径'), false, '计划卡不得误认')
})

// 负例留证 2026-11-24：BUG-426——交付卡识别只认中文字面（`定稿`/`交付审阅`），英文选项集
// （`Finalize as is` / `More research`）判 false，交付代答闸对英文卡整体失效（fail-open）。
// 红配方：把两处中文字面判据删回旧实现（不调 askKindOf / 不认英文 askText）。
test('BUG-426：英文 HITL2 卡与结构化 id 都算交付审阅卡（判型与 askKindOf 同源）', () => {
  const enCard = askCard('Delivery review', ['Finalize as is', 'More research'], 'hitl2_delivery')
  assert.equal(isDeliveryReviewCard(enCard, ''), true, '英文交付卡必须被识别')
  assert.equal(isDeliveryReviewCard(enCard, 'Delivery review'), true, '英文 askText 兜底')
  // 结构化 id 优先（语言无关）：即使选项文案完全中性也必须认。
  const neutral = askCard('Review', ['A', 'B'], 'hitl2_delivery')
  assert.equal(isDeliveryReviewCard(neutral, ''), true, '结构化 id 必须优先于文案')
  // 交付代答闸随判型生效：readiness FAIL + 默认档 → 自拒。
  assert.equal(deliveryAnswerGuard({ isDeliveryCard: isDeliveryReviewCard(enCard, ''), readiness: 'FAIL', pick: 'recommended' }).allow, false)
  // 负控：英文计划卡（HITL1）不得被认成交付卡。
  const planCard = askCard('Research type', ['Exploratory', 'Quick facts'], 'research_type')
  assert.equal(isDeliveryReviewCard(planCard, ''), false)
})

test('EXP-011 ask-drive：HITL1 结构化卡不被 askText 定稿字样误判、recommended/空白不绕过代答闸、--custom 与意图对账共存', () => {
  const hitl1WithWord = askCard('研究类型', ['全面深研'], 'research_type')
  assert.equal(isDeliveryReviewCard(hitl1WithWord, '确认范围以便后续定稿输出'), false, 'askKindOf=hitl1 不得被正文字面误判为 HITL2')
  assert.equal(deliveryAnswerGuard({ isDeliveryCard: true, readiness: 'FAIL', pick: ' Recommended ' }).allow, false)
  assert.equal(deliveryAnswerGuard({ isDeliveryCard: true, readiness: 'FAIL', pick: '   ' }).allow, false)
  assert.equal(deliveryAnswerGuard({ isDeliveryCard: true, readiness: 'FAIL', pick: 'recommended', custom: '   ' }).allow, false)

  const rec = intentReconcile({
    batch: [{ id: 'q1', selected: [], custom: '修订 §2 后再定稿' }],
    questions: [{ id: 'q1', options: [{ label: '按现稿定稿 (Recommended)' }] }],
    pick: 'recommended',
    custom: '修订 §2 后再定稿',
  })
  assert.equal(rec.ok, true, '自定义文本替换选中时不得按默认 pick 误报意图失败')
})

test('EXP-013 operateOnTargetCard：零 radio 纯文本题面（无 radiogroup）仍可执行 click-advance 与 click-submit', () => {
  const prev = {
    document: globalThis.document,
    getComputedStyle: globalThis.getComputedStyle,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    HTMLInputElement: globalThis.HTMLInputElement,
  }
  try {
    class FakeTextarea {
      value = ''
      disabled = false
    }
    class FakeInput {
      value = ''
      disabled = false
    }
    interface FakeDomElement {
      parentElement: FakeDomElement | null
      textContent: string
      disabled: boolean
      clicked: boolean
      getAttribute: (k: string) => string | null
      getBoundingClientRect: () => { width: number; height: number }
      scrollIntoView: () => void
      click: () => void
      querySelectorAll: (sel: string) => FakeDomElement[]
      contains: (other: FakeDomElement | null) => boolean
      _attrs: Record<string, string | undefined>
      _children: FakeDomElement[]
      _isBtn: boolean
    }
    const makeEl = (
      attrs: Record<string, string | undefined> = {},
      text = '',
      children: FakeDomElement[] = [],
      disabled = false,
    ): FakeDomElement => {
      const el: FakeDomElement = {
        parentElement: null,
        textContent: text,
        disabled,
        clicked: false,
        getAttribute: (k: string) => attrs[k] ?? null,
        getBoundingClientRect: () => ({ width: 100, height: 30 }),
        scrollIntoView: () => {},
        click() { el.clicked = true },
        querySelectorAll: (sel: string) => {
          const out: FakeDomElement[] = []
          const matches = (c: FakeDomElement): boolean => {
            if (sel === '[role="radiogroup"]') return c._attrs.role === 'radiogroup'
            if (sel === 'textarea, input[type="text"]') return c instanceof FakeTextarea
            if (sel === 'button') return c._isBtn
            if (sel === '[data-conversation-region="composer"]') return c._attrs['data-conversation-region'] === 'composer'
            if (sel === '[data-question-key], [data-plan-review-key]') {
              return Boolean(c._attrs['data-question-key'] || c._attrs['data-plan-review-key'])
            }
            return false
          }
          const visit = (node: FakeDomElement) => {
            for (const c of node._children) {
              if (matches(c)) out.push(c)
              visit(c)
            }
          }
          visit(el)
          return out
        },
        contains: (other: FakeDomElement | null) => {
          let cur = other
          while (cur) { if (cur === el) return true; cur = cur.parentElement }
          return false
        },
        _attrs: attrs,
        _children: children,
        _isBtn: false,
      }
      for (const c of children) c.parentElement = el
      return el
    }
    const nextBtn = makeEl({}, 'Next')
    nextBtn._isBtn = true
    const submitBtn = makeEl({}, 'Submit')
    submitBtn._isBtn = true
    const card = makeEl({ 'data-question-key': 'question:s1:c1' }, '', [nextBtn, submitBtn])
    const composer = makeEl({ 'data-conversation-region': 'composer' }, '', [card])
    const conv = makeEl({ 'data-conversation-content': '1', 'data-conversation-session': 's1' }, '', [composer])
    const row = makeEl({ 'data-row-key': 'session:s1', 'aria-selected': 'true' })
    Object.assign(globalThis, {
      HTMLTextAreaElement: FakeTextarea,
      HTMLInputElement: FakeInput,
      getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
      document: {
        querySelectorAll: (sel: string) => {
          if (sel === '[data-conversation-content]') return [conv]
          if (sel === '[data-row-key^="session:"][aria-selected="true"]') return [row]
          return []
        },
      },
    })

    const adv = operateOnTargetCard({ targetSessionId: 's1', expectedCardKey: 'question:s1:c1', action: 'click-advance' })
    assert.equal(adv.ready, true, `零 radio 无 radiogroup 卡必须允许 click-advance: ${JSON.stringify(adv)}`)
    assert.equal(adv.label, 'Next')
    const sub = operateOnTargetCard({ targetSessionId: 's1', expectedCardKey: 'question:s1:c1', action: 'click-submit' })
    assert.equal(sub.ready, true, `零 radio 无 radiogroup 卡必须允许 click-submit: ${JSON.stringify(sub)}`)
    assert.equal(sub.kind, 'final')
  } finally {
    globalThis.document = prev.document
    globalThis.getComputedStyle = prev.getComputedStyle
    globalThis.HTMLTextAreaElement = prev.HTMLTextAreaElement
    globalThis.HTMLInputElement = prev.HTMLInputElement
  }
})

// 负例留证 2026-12-20：BUG-877——hitl-answer 只看 review.md prose，忽视权威 review/readiness.json：
// prose PASS + 声明 FAIL 时仍放行 HITL2 自动推荐的「定稿」。修复后 readinessOfBundle 的 pass 压过 prose。
test('BUG-877 readiness.json FAIL 压过 prose PASS → 交付代答闸拒绝', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hitl-877-'))
  try {
    writeFileSync(join(dir, 'review.md'), '# Review\n\nreadiness: PASS\n')
    mkdirSync(join(dir, 'review'), { recursive: true })
    writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify({ version: 2, readiness: 'FAIL', counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }))
    const reading = readinessOfBundle(dir)
    assert.equal(reading.pass, false, '声明 FAIL 必须压过 prose PASS')
    const verdict = deliveryAnswerGuard({ isDeliveryCard: true, readiness: !reading.pass ? 'FAIL' : null, pick: 'recommended' })
    assert.equal(verdict.allow, false, 'readiness.json FAIL 时 hitl-answer 默认推荐档必须拒')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-26：M1.1 路径 β — hitl-answer 交付代答闸核验 v3 内容哈希，审后改稿默认自拒、显式指令放行。
test('M1.1 deliveryAnswerGuard：v3 哈希失配时默认推荐档自拒，显式 --pick/--custom 留痕放行', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hitl-m11-'))
  try {
    const body = '# Final\n\nVerified.\n'
    const sha = createHash('sha256').update(Buffer.from(body, 'utf8')).digest('hex')
    writeFileSync(join(dir, 'final.md'), `${body}tampered`)
    writeFileSync(join(dir, 'review.md'), '# Review\n\nreadiness: PASS\n')
    mkdirSync(join(dir, 'review'), { recursive: true })
    writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-26T00:00:00Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: sha,
    }))
    const binding = readinessBindingOfBundle(dir, { targetRel: 'final.md' })
    assert.ok(binding !== null && !binding.result.ok && binding.result.reason === 'hash_mismatch')
    const denied = deliveryAnswerGuard({
      isDeliveryCard: true,
      readiness: 'PASS',
      bindingMismatch: binding.result.detail,
      pick: 'recommended',
    })
    assert.equal(denied.allow, false)
    assert.match(denied.reason, /哈希|review_submit_readiness/)

    const explicit = deliveryAnswerGuard({
      isDeliveryCard: true,
      readiness: 'PASS',
      bindingMismatch: binding.result.detail,
      pick: '2',
    })
    assert.equal(explicit.allow, true)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
