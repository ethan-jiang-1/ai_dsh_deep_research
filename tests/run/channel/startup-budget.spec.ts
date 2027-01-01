// startup-budget.spec.ts — 启动预算：进展重置空闲计时，但总上限仍会截断。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  STARTUP_IDLE_MS,
  STARTUP_MAX_MS,
  startupBudgetVerdict,
  startupTimeoutReason,
} from '../../../checks/lib/channel/startup-budget.ts'

test('启动预算：无进展 120s 才判 idle；有进展时同一时刻不超时', () => {
  const base = { startedAt: 1_000_000, idleMs: STARTUP_IDLE_MS, maxMs: STARTUP_MAX_MS }
  const stillAlive = startupBudgetVerdict({ ...base, now: 1_000_000 + 119_000, lastProgressAt: 1_000_000 })
  assert.equal(stillAlive.timedOut, false)
  assert.equal(stillAlive.reason, null)

  const idle = startupBudgetVerdict({ ...base, now: 1_000_000 + 120_000, lastProgressAt: 1_000_000 })
  assert.equal(idle.timedOut, true)
  assert.equal(idle.reason, 'idle')

  const progressed = startupBudgetVerdict({ ...base, now: 1_000_000 + 200_000, lastProgressAt: 1_000_000 + 110_000 })
  assert.equal(progressed.timedOut, false, 'profile 重建仍在输出时不得按启动总时长误杀')
  assert.equal(progressed.elapsedMs, 200_000)
})

test('启动预算：持续有进展也不能越过总上限', () => {
  const max = startupBudgetVerdict({
    now: 1_000_000 + STARTUP_MAX_MS,
    startedAt: 1_000_000,
    lastProgressAt: 1_000_000 + STARTUP_MAX_MS - 1_000,
  })
  assert.equal(max.timedOut, true)
  assert.equal(max.reason, 'max')
})

test('启动超时文案点名阶段、原因与日志，供下一次操作直接定位', () => {
  const idle = startupBudgetVerdict({ now: 121_000, startedAt: 0, lastProgressAt: 1_000 })
  const text = startupTimeoutReason(idle, 'boot', '/tmp/run-driver-boot.log')
  assert.match(text, /phase=boot/)
  assert.match(text, /无进展 120s/)
  assert.match(text, /run-driver-boot\.log/)

  const max = startupBudgetVerdict({ now: STARTUP_MAX_MS, startedAt: 0, lastProgressAt: STARTUP_MAX_MS - 1 })
  assert.match(startupTimeoutReason(max, 'handoff'), /超过总上限 900s/)
})
