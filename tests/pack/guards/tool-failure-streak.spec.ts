// tool-failure-streak.spec.ts — 连续工具失败追踪器的 warn/block、guard 错误豁免与隔离（Issue 4 / A3）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  DEFAULT_WORKFLOW_TIMEOUT_MS,
  FAILURE_STREAK_BLOCK_AT,
  FAILURE_STREAK_WARN_AT,
  ToolFailureStreakTracker,
  isDeepResearchGuardError,
} from '../../../packages/deep-research-pack/src/guards/policy.ts'

test('ToolFailureStreakTracker：warn=4 / block=8，成功归零、agent 隔离、guard 错误不计数', () => {
  const tracker = new ToolFailureStreakTracker()
  const a = { id: 'a' }
  const b = { id: 'b' }
  assert.equal(FAILURE_STREAK_WARN_AT, 4)
  assert.equal(FAILURE_STREAK_BLOCK_AT, 8)
  assert.ok(DEFAULT_WORKFLOW_TIMEOUT_MS > 0)
  const guardError = structuredClone({ info: { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' } })
  assert.equal(isDeepResearchGuardError(guardError), true)
  assert.equal(isDeepResearchGuardError({ info: { name: 'WorkflowTimeoutError' } }), false)
  assert.equal(isDeepResearchGuardError(new Error('boom')), false)

  for (let i = 1; i <= 3; i += 1) {
    const s = tracker.recordFailure(a, new Error('boom'))
    assert.equal(s.count, i)
    assert.equal(s.level, 'none')
  }
  assert.equal(tracker.recordFailure(a, guardError).count, 3, 'guard 错误不得递增')
  assert.equal(tracker.recordFailure(a, new Error('boom')).level, 'warn')
  for (let i = 5; i <= 8; i += 1) tracker.recordFailure(a, new Error('boom'))
  const blocked = tracker.recordFailure(a, new Error('boom'))
  assert.equal(blocked.count, 9)
  assert.equal(blocked.level, 'block')
  assert.equal(blocked.blocked, true)
  assert.equal(tracker.countOf(a), 9)
  assert.equal(tracker.countOf(b), 0, 'agent 隔离')
  tracker.recordSuccess(a)
  assert.equal(tracker.countOf(a), 0)
  for (let i = 1; i <= 8; i += 1) tracker.recordFailure(b, new Error('boom'))
  tracker.reset(b)
  assert.equal(tracker.countOf(b), 0)
})

// 负例留证 2026-12-16：BUG-853——把 ToolFailureStreakTracker.recordFailure 的 isAbortToolError 豁免去掉 → abort 错误把计数从 3 抬到 7 红；还原 → 绿。
test('BUG-853：caller abort 错误不计入连败；WorkflowTimeoutError（真实执行超时）照常计入', () => {
  const tracker = new ToolFailureStreakTracker()
  const agent = { id: 'abort-agent' }
  for (let i = 0; i < 3; i += 1) tracker.recordFailure(agent, new Error('real fail'))
  assert.equal(tracker.countOf(agent), 3)

  // caller abort 各类形态（mid-exec AbortError / TOOL_ABORTED_BEFORE_DISPATCH / 顶层 AbortError）绝不递增
  for (const abortErr of [
    { message: 'tool call aborted', info: { name: 'AbortError', code: 'TOOL_ABORTED_BEFORE_DISPATCH' } },
    { message: 'resolve aborted', info: { name: 'AbortError', code: 'ABORTED' } },
    Object.assign(new Error('aborted'), { name: 'AbortError' }),
    { code: 'TOOL_ABORTED_BEFORE_DISPATCH' },
  ]) {
    assert.equal(tracker.recordFailure(agent, abortErr).count, 3, 'abort 类错误不得毒化连败计数')
  }

  // 负控：WorkflowTimeoutError 属真实工具执行超时（非 caller abort），必须计入连败
  const afterTimeout = tracker.recordFailure(agent, {
    message: 'workflow timed out',
    info: { name: 'WorkflowTimeoutError', code: 'WORKFLOW_TIMEOUT' },
  })
  assert.equal(afterTimeout.count, 4)
  assert.equal(afterTimeout.level, 'warn')
})
