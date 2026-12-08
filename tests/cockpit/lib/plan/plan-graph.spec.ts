// 负例留证 2026-12-09：BUG-729——已交付 run 仍弹 attention；红配方：去掉 delivered 过滤 → 本例红。
// tests/cockpit/lib/plan/plan-graph.spec.ts —— 「研究图谱」Team 任务图纯折算的 keyless 契约（W2 / F3）。
// 家 = packages/deep-research-pack/src/lib/plan/plan-graph.ts（plan.md 解析/问题提示 = plan-index.spec.mjs）；
// 设计 = docs/contracts/client-ui.md §2 + _backlog/research/dynamic-research-dag/2026-10-21-cockpit-plan-graph.md §3–§5。
// 钉住四件事：最长路径分层（缺 blocker/环/自环 fail-soft）、wave 稳定序、attention 的
// 四条判据（不发明 failed 任务状态、不猜年龄）、worker chips 的降级面。

import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  DEFAULT_ATTENTION_THRESHOLDS,
  attentionOf,
  countsOf,
  levelsOf,
  wavesOf,
  workerChipsOf,
} from '../../../../packages/deep-research-pack/src/lib/plan/plan-graph.ts'

const MINUTE = 60_000

test('levelsOf：最长路径分层（根 0，多前置取最大）', () => {
  const tasks = [
    { id: 'task-1', status: 'completed', blockedBy: [] },
    { id: 'task-2', status: 'in_progress', blockedBy: [] },
    { id: 'task-3', status: 'pending', blockedBy: ['task-1'] },
    { id: 'task-4', status: 'pending', blockedBy: ['task-1', 'task-3'] },
  ]
  const levels = levelsOf(tasks)
  assert.equal(levels.get('task-1'), 0)
  assert.equal(levels.get('task-2'), 0)
  assert.equal(levels.get('task-3'), 1)
  assert.equal(levels.get('task-4'), 2, '多前置取最长路径：task-1 直连不把它留在第 1 层')
})

test('levelsOf：缺失 blocker 忽略、自环忽略、成环钳在节点数 - 1（不 throw）', () => {
  const missing = levelsOf([{ id: 'X', blockedBy: ['ghost'] }])
  assert.equal(missing.get('X'), 0)

  const selfLoop = levelsOf([{ id: 'S', blockedBy: ['S'] }])
  assert.equal(selfLoop.get('S'), 0)

  const cyclic = [
    { id: 'A', blockedBy: ['C'] },
    { id: 'B', blockedBy: ['A'] },
    { id: 'C', blockedBy: ['B'] },
    { id: 'D', blockedBy: ['C'] },
  ]
  const levels = levelsOf(cyclic)
  assert.equal(levels.size, 4)
  for (const level of levels.values()) {
    assert.ok(Number.isInteger(level) && level >= 0 && level <= cyclic.length - 1, `环钳在有限层：${level}`)
  }
})

test('levelsOf：空 / 畸形输入退化为空结果（fail-soft）', () => {
  assert.equal(levelsOf([]).size, 0)
  assert.equal(levelsOf(undefined).size, 0)
  assert.equal(levelsOf(null).size, 0)
  const malformed: object = [null, 'text', 42, {}, { id: '' }, { id: 'ok' }]
  assert.equal(levelsOf(malformed as Parameters<typeof levelsOf>[0]).size, 1)
})

test('wavesOf：按 level 分组；组内数字 id 升序（2 在 10 前），非数字按输入序兜底', () => {
  const tasks = [
    { id: 'task-10' },
    { id: 'task-2' },
    { id: 'alpha' },
    { id: 'task-1', blockedBy: ['task-2'] },
    { id: 'beta' },
  ]
  const waves = wavesOf(tasks)
  assert.deepEqual(waves.map(wave => wave.level), [0, 1])
  const [wave0, wave1] = waves
  assert.ok(wave0 !== undefined && wave1 !== undefined)
  assert.deepEqual(wave0.tasks.map(task => task.id), ['task-2', 'task-10', 'alpha', 'beta'])
  assert.deepEqual(wave1.tasks.map(task => task.id), ['task-1'])
  assert.deepEqual(wavesOf([]), [])
})

test('attentionOf：ready + pending + 无 owner = 待派（warning）', () => {
  const items = attentionOf([{ id: 'N3', status: 'pending', ready: true, blockedBy: [] }], {}, 1_000)
  assert.equal(items.length, 1)
  const [item0] = items
  assert.ok(item0 !== undefined)
  assert.equal(item0.taskId, 'N3')
  assert.equal(item0.reason, 'unassigned')
  assert.equal(item0.severity, 'warning')
  assert.equal(item0.overdue, false, '没有 since 就不标超时')
})

test('attentionOf：in_progress + owner inactive = 可能卡住（文案不冒充事实、不发明 failed 状态）', () => {
  const tasks = [{ id: 'N3', status: 'in_progress', ownerName: 'scout', since: 0 }]
  const memberStatus = { scout: { phase: 'active', running: false } }
  const items = attentionOf(tasks, memberStatus, 10 * MINUTE)
  assert.equal(items.length, 1)
  const [item0] = items
  assert.ok(item0 !== undefined)
  assert.equal(item0.reason, 'stalled')
  assert.match(item0.message, /可能卡住/)
  assert.match(item0.message, /10 分钟/)
  assert.equal(item0.ageMs, 10 * MINUTE)
  assert.equal(item0.overdue, true)
  assert.doesNotMatch(item0.message, /任务失败|failed/)

  // 未观测到 running（undefined）= 不知道，不判卡住。
  assert.deepEqual(attentionOf(tasks, { scout: { phase: 'active' } }, 10 * MINUTE), [])
  // owner 在跑 = 正常。
  assert.deepEqual(attentionOf(tasks, { scout: { phase: 'active', running: true } }, 10 * MINUTE), [])
  // BUG-729：已交付 run 的遗留 in_progress 不再作为「需要你注意」告警。
  assert.deepEqual(attentionOf(tasks, memberStatus, 10 * MINUTE, undefined, undefined, { delivered: true }), [])
})

test('BUG-729 已交付 run：遗留 in_progress 的 attentionOf 必须为空', () => {
  const tasks = [{ id: 'N3', status: 'in_progress', ownerName: 'scout', since: 0 }]
  assert.deepEqual(attentionOf(tasks, { scout: { phase: 'active', running: false } }, 10 * MINUTE, undefined, undefined, { delivered: true }), [])
  assert.equal(attentionOf(tasks, { scout: { phase: 'active', running: false } }, 10 * MINUTE).length, 1)
})

test('attentionOf：owner phase failed = critical（失败只在 owner 侧，任务状态不伪造）', () => {
  const tasks = [
    { id: 'N1', status: 'in_progress', ownerName: 'scout' },
    { id: 'N2', status: 'pending', ready: true, ownerName: 'analyst' },
    { id: 'N9', status: 'completed', ownerName: 'scout' },
  ]
  const items = attentionOf(tasks, { scout: { phase: 'failed' }, analyst: { phase: 'failed' } }, 0)
  assert.deepEqual(items.map(item => [item.taskId, item.reason, item.severity]), [
    ['N1', 'owner-failed', 'critical'],
    ['N2', 'owner-failed', 'critical'],
  ], 'completed 任务不再报，ready 但 owner 失败时只报 owner 失败（不叠待派）')
  const [item0] = items
  assert.ok(item0 !== undefined)
  assert.match(item0.message, /owner「scout」会话失败/)
})

test('attentionOf：blocked-too-long 只在年龄已知且超阈值时出现（不猜年龄）', () => {
  const blocked = { id: 'N3', status: 'pending', ready: false, blockedBy: ['N1'], since: 0 }
  const long = attentionOf([blocked], {}, 20 * MINUTE)
  assert.equal(long.length, 1)
  const [long0] = long
  assert.ok(long0 !== undefined)
  assert.equal(long0.reason, 'blocked-too-long')
  assert.equal(long0.severity, 'info')
  assert.match(long0.message, /N1/)

  assert.deepEqual(attentionOf([blocked], {}, 5 * MINUTE), [], '未超阈值不报')
  const noSince = attentionOf([{ id: 'N3', status: 'pending', ready: false, blockedBy: ['N1'] }], {}, 20 * MINUTE)
  assert.deepEqual(noSince, [], '不知道年龄就不报「超久」')
})

test('attentionOf：阈值可覆盖（overdue 标注与 blocked 入场门），Map 形态可用', () => {
  const tasks = [{ id: 'N3', status: 'in_progress', ownerName: 'scout', since: 0 }]
  const memberStatus = new Map([['scout', { phase: 'active', running: false }]])
  const items = attentionOf(tasks, memberStatus, 30_000, { stalledMs: MINUTE })
  assert.equal(items.length, 1)
  const [item0] = items
  assert.ok(item0 !== undefined)
  assert.equal(item0.overdue, false, '30s < 1m 阈值：仍提示可能卡住，但不标超时')

  const over = attentionOf(tasks, memberStatus, 2 * MINUTE, { stalledMs: MINUTE })
  const [over0] = over
  assert.ok(over0 !== undefined)
  assert.equal(over0.overdue, true)
  assert.equal(DEFAULT_ATTENTION_THRESHOLDS.blockedMs, 15 * MINUTE)
})

test('countsOf：头部三数（running / ready / stalled）+ done / total', () => {
  const tasks = [
    { id: 'N1', status: 'pending', ready: true },
    { id: 'N2', status: 'in_progress', ownerName: 'scout' },
    { id: 'N3', status: 'in_progress', ownerName: 'analyst' },
    { id: 'N4', status: 'completed' },
    { id: 'N5', status: 'deleted' },
  ]
  const counts = countsOf(tasks, {
    scout: { phase: 'active', running: true },
    analyst: { phase: 'active', running: false },
  })
  assert.deepEqual(counts, { total: 4, running: 1, ready: 1, stalled: 1, done: 1 })
})

test('workerChipsOf：按队员摊平 catalog（mode / label / status），空 label = worker 不编名', () => {
  const catalogs: object = {
    'member-1': [
      { id: 'w1', mode: 'one-shot', label: 'scout', createdAt: 1 },
      { id: 'w2', mode: 'continuable', label: 'analyst' },
      { id: 'w3', mode: 'weird-mode' },
      null,
      { id: '' },
    ],
    'member-2': [],
    'member-3': null,
  }
  const statusOf = (sessionId: string) => sessionId === 'w1' ? true : sessionId === 'w2' ? false : undefined
  const chips = workerChipsOf(catalogs as Parameters<typeof workerChipsOf>[0], statusOf)
  assert.equal(chips.length, 3, '畸形条目被跳过')
  assert.deepEqual(chips.map(chip => [chip.memberId, chip.id, chip.mode, chip.label, chip.named, chip.status]), [
    ['member-1', 'w1', 'one-shot', 'scout', true, 'running'],
    ['member-1', 'w2', 'continuable', 'analyst', true, 'inactive'],
    ['member-1', 'w3', 'unknown', 'worker', false, 'unknown'],
  ])
})

test('workerChipsOf：缺失/空输入与状态查询抛错全部降级（不 throw）', () => {
  assert.deepEqual(workerChipsOf({}, undefined), [])
  assert.deepEqual(workerChipsOf(null, () => true), [])
  assert.deepEqual(workerChipsOf(undefined, () => true), [])
  const chips = workerChipsOf({ m: [{ id: 'x' }] }, () => { throw new Error('boom') })
  assert.equal(chips.length, 1)
  const [chip0] = chips
  assert.ok(chip0 !== undefined)
  assert.equal(chip0.status, 'unknown')
})
