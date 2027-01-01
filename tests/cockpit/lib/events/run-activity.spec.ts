// run-activity.spec.ts — 研究活性单源：Lead 回合结束但 worker 仍在跑时不得退化成 idle。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  activeWorkerCountOf,
  isLiveRunActivity,
  runActivityOf,
} from '../../../../packages/deep-research-pack/src/lib/events/run-activity.ts'

test('activeWorkerCountOf 只数 catalog 中仍在 running 的子会话', () => {
  const catalog = [{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }]
  const byId = { w1: { running: true }, w2: { running: false }, w3: { running: true } }
  assert.equal(activeWorkerCountOf(catalog, byId), 2)
  assert.equal(activeWorkerCountOf(undefined, byId), 0)
  assert.equal(activeWorkerCountOf(catalog, undefined), 0)
})

test('runActivityOf：worker 活跃优先于 Lead 回合结束，HITL/已交付/停摆各有单态', () => {
  assert.equal(runActivityOf({ activeWorkers: 1, sessionRunning: false, turnOpen: false }), 'waiting-workers')
  assert.equal(runActivityOf({ activeWorkers: 1, sessionRunning: true }), 'waiting-workers')
  assert.equal(runActivityOf({ hitlPending: true, activeWorkers: 1 }), 'hitl')
  assert.equal(runActivityOf({ delivered: true, activeWorkers: 1 }), 'delivered')
  assert.equal(runActivityOf({ stalled: true, activeWorkers: 1 }), 'stalled')
  assert.equal(runActivityOf({ reopened: true, delivered: true }), 'reopened')
  assert.equal(runActivityOf({ sessionRunning: true }), 'lead-running')
  assert.equal(runActivityOf({}), 'idle')
})

test('isLiveRunActivity：只有 Lead/队员/重开在推进；HITL、已交付、停摆不算 live', () => {
  for (const activity of ['lead-running', 'waiting-workers', 'reopened'] as const) {
    assert.equal(isLiveRunActivity(activity), true)
  }
  for (const activity of ['hitl', 'delivered', 'stalled', 'idle'] as const) {
    assert.equal(isLiveRunActivity(activity), false)
  }
})
