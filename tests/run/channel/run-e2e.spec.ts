// run-e2e.spec.ts — 无人值守 run 编排的纯判据（keyless）。
//
// 为什么存在：tools/channel/run-e2e.ts 把「起通道 → 建会话 → 盯场 → HITL 代答 → 收口取证」
// 收成一条命令；驱动策略与退出码若只活在 CLI 里，就没人能证明它在 TIMEOUT / 交付卡 / 日志回退
// 这些分叉上真的不猜。判据住 checks/lib/channel/run-e2e.ts，本文件直测。
//
// 红配方（本文件先写）：把 planAfterWatch 的 LOG-REGRESSION 分支删掉 → 例红；
//   把 exitCodeOf 的 prereq 分支挪到 settled 之后 → 未跑被判红例红。
// 负例留证 2026-12-01：BUG-510——新实例 home 无 .credentials.yaml 时，驱动先烧通道与盯场、
// 才在第一轮模型调用炸 `no API key`（agent-c 实测两轮 TIMEOUT / 10 分钟）。
// 红配方：删掉 credentialSourceOf 的仓内兜底或 CLI 的预置分支 → 候选序/无来源用例红；
// 另：把 ensureChannel 的「验监听」去掉 → 死通道复用（实测 ECONNREFUSED）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { basePortOf, credentialSourceOf, exitCodeOf, instancePaths, parseWatchState, planAfterWatch, selectRunE2ePort, shouldProvisionCredentials, INSTANCE_RE } from '../../../checks/lib/channel/run-e2e.ts'

test('instancePaths：隔离四件套落在 runtime/instances/<name>/ 且名字非法即抛', () => {
  const p = instancePaths({ root: '/repo', name: 'agent-b' })
  assert.equal(p.home, '/repo/runtime/instances/agent-b/home')
  assert.equal(p.state, '/repo/runtime/instances/agent-b/state')
  assert.equal(p.workspace, '/repo/runtime/instances/agent-b/workspace')
  assert.equal(p.runs, '/repo/runtime/instances/agent-b/runs')
  for (const bad of ['Agent', '1agent', 'a b', '../x', '', 'a'.repeat(40)]) {
    assert.equal(INSTANCE_RE.test(bad), false, `${JSON.stringify(bad)} 应被拒绝`)
    assert.throws(() => instancePaths({ root: '/repo', name: bad }))
  }
})

test('basePortOf：确定、落在 3200–3899、且避开开发/冒烟端口段', () => {
  const a = basePortOf('agent-b')
  assert.equal(a, basePortOf('agent-b'), '同名同端口（可复跑）')
  assert.ok(a >= 3200 && a <= 3899)
  for (const name of ['a', 'agent', 'wave-2', 'checkout']) {
    const p = basePortOf(name)
    assert.ok(![3080, 3083, 3101, 3103, 3109, 3113, 3137].includes(p), `${name} 撞冒烟端口 ${p}`)
  }
})

test('planAfterWatch：收口/挂起/超时/回退/需人五条分叉', () => {
  assert.equal(planAfterWatch({ state: 'RUN-SETTLED', wakeBudget: 0 }).action, 'settle')
  assert.equal(planAfterWatch({ state: 'HITL-PENDING', wakeBudget: 0 }).action, 'answer')
  assert.equal(planAfterWatch({ state: 'HITL-PENDING', wakeBudget: 0, deliveryCard: true }).action, 'stop-human')
  assert.equal(planAfterWatch({ state: 'HITL-PENDING', wakeBudget: 0, deliveryCard: true, autoHitl2: true }).action, 'answer')
  assert.equal(planAfterWatch({ state: 'TIMEOUT', wakeBudget: 2 }).action, 'wake')
  assert.equal(planAfterWatch({ state: 'TIMEOUT', wakeBudget: 0 }).action, 'stop-timeout')
  assert.equal(planAfterWatch({ state: 'LOG-REGRESSION', wakeBudget: 2 }).action, 'stop-regression')
  assert.equal(planAfterWatch({ state: 'RUNNING', wakeBudget: 2 }).action, 'continue')
  assert.equal(planAfterWatch({ state: 'RUNNING', wakeBudget: 0 }).action, 'continue')
  assert.equal(planAfterWatch({ state: 'UNREADABLE', wakeBudget: 2 }).action, 'continue')
  assert.equal(planAfterWatch({ state: null, wakeBudget: 2 }).action, 'continue')
})

test('exitCodeOf：未跑(2) / 需人(1) / 未收口(1) / 收口但门红(1) / 全绿(0)', () => {
  assert.equal(exitCodeOf({ prereq: true, settled: true, gatesOk: true }), 2)
  assert.equal(exitCodeOf({ needsHuman: true }), 1)
  assert.equal(exitCodeOf({ settled: false, gatesOk: false }), 1)
  assert.equal(exitCodeOf({ settled: true, gatesOk: false }), 1)
  assert.equal(exitCodeOf({ settled: true, gatesOk: true }), 0)
  assert.equal(exitCodeOf(), 1)
})

test('parseWatchState：取最后一条 STATE（多轮拼接以最新为准），无状态 = null', () => {
  assert.equal(parseWatchState('STATE: HITL-PENDING\nSTATE: TIMEOUT\n'), 'TIMEOUT')
  assert.equal(parseWatchState('noise\n'), null)
  assert.equal(parseWatchState('STATE: LOG-REGRESSION'), 'LOG-REGRESSION')
})

test('credentialSourceOf：DSH_DEV_HOME → DSH_HOME → 仓内 dev home 的候选序，缺席 = null（BUG-510）', () => {
  const files = new Set(['/c/creds.yaml', '/r/runtime/harness-home/.credentials.yaml'])
  const exists = (p: string): boolean => files.has(p)
  assert.equal(credentialSourceOf({ env: { DSH_DEV_HOME: '/a' }, root: '/r', exists }), '/r/runtime/harness-home/.credentials.yaml', 'DSH_DEV_HOME 无凭据时落到仓内 dev home')
  files.add('/c/.credentials.yaml')
  assert.equal(credentialSourceOf({ env: { DSH_HOME: '/c' }, root: '/none', exists }), null, 'ambient DSH_HOME（日用 ~/.dsh）绝不作为来源')
  assert.equal(credentialSourceOf({ env: { DSH_DEV_HOME: '/c' }, root: '/none', exists }), '/c/.credentials.yaml', '只有显式 DSH_DEV_HOME（开发 home）才认')
  assert.equal(credentialSourceOf({ env: { DSH_DEV_HOME: '/r/runtime/harness-home' }, root: '/r', exists }), '/r/runtime/harness-home/.credentials.yaml')
  assert.equal(credentialSourceOf({ env: {}, root: '/r', exists }), '/r/runtime/harness-home/.credentials.yaml')
  assert.equal(credentialSourceOf({ env: {}, root: '/r', exists: () => false }), null, '无来源 = 前置缺席')
})

test('shouldProvisionCredentials（BUG-510 续）：空壳文件（无 refs 段）必须重新预置', () => {
  assert.equal(shouldProvisionCredentials(null), true, '文件不存在 → 预置')
  assert.equal(shouldProvisionCredentials('version: 1\nrecords:\n  client-connection/browser-session:\n'), true, 'DSH 无凭据首 boot 的空壳 = 还需预置')
  assert.equal(shouldProvisionCredentials('version: 1\nrefs:\n  DEEPSEEK_API_KEY: {}\nrecords:\n'), false, '真正带 refs 的凭据不覆盖')
})

test('EXP-017 shouldProvisionCredentials：refs 为空对象或无子键时仍需预置', () => {
  assert.equal(shouldProvisionCredentials('version: 1\nrefs: {}\nrecords:\n'), true, 'refs: {} 无实质凭据须预置')
  assert.equal(shouldProvisionCredentials('version: 1\nrefs:\nrecords:\n'), true, 'refs: 后无缩进键须预置')
})

test('selectRunE2ePort：复用活端口、顺延空闲端口，且 listenersOn 返回 null 时 fail-closed', () => {
  const base = basePortOf('agent-b')
  assert.deepEqual(selectRunE2ePort({ explicitPort: 3456, livePort: base, instance: 'agent-b', listenersOn: () => null }), { ok: true, port: 3456 })
  assert.deepEqual(selectRunE2ePort({ livePort: 3999, instance: 'agent-b', listenersOn: p => (p === 3999 ? ['123'] : []) }), { ok: true, port: 3999 })
  assert.deepEqual(
    selectRunE2ePort({ instance: 'agent-b', listenersOn: p => (p === base || p === base + 1 ? ['99'] : []) }),
    { ok: true, port: base + 2 },
  )
  const failNullLive = selectRunE2ePort({ livePort: 3999, instance: 'agent-b', listenersOn: () => null })
  assert.equal(failNullLive.ok, false)
  const failNullScan = selectRunE2ePort({ instance: 'agent-b', listenersOn: () => null })
  assert.equal(failNullScan.ok, false)
  const exhausted = selectRunE2ePort({ instance: 'agent-b', listenersOn: () => ['1'], maxSteps: 2 })
  assert.equal(exhausted.ok, false)
})
