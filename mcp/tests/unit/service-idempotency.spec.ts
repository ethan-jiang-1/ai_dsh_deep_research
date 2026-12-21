// service-idempotency.spec.ts — T0 单元与 fast-check 状态机交错属性测试（N6 幂等 + N13 并发中止隔离）。
//
// 负例留证 2026-12-21（N6）：删除 ResearchService.inquire 的 idempotencyIndex 查找
//   → 下方 N6 幂等去重与跨重启去重用例立即报红；还原 → 绿。
// 负例留证 2026-12-21（N13）：在 abortJob 中误取消所有 activeControllers
//   → 下方 N13 并发双任务中止隔离用例立即报红；还原 → 绿。
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, test } from 'vitest'
import fc from 'fast-check'
import { FakeResearchRunner } from '../../src/fake-runner.ts'
import { ResearchService, ResearchServiceError } from '../../src/service.ts'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-svc-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('ResearchService 状态机、原子持久化与并发隔离（T0 + N6/N13）', () => {
  test('N6：idempotencyKey 内存去重 + 跨服务重启从 job.json 恢复去重，不创建重复任务', async () => {
    const root = makeTempDir()
    const runner1 = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const svc1 = new ResearchService({ jobsRoot: root, runner: runner1 })

    const first = svc1.inquire({ topic: 'AI Agent 协议对比', idempotencyKey: 'idem-001' })
    const dupInProc = svc1.inquire({ topic: 'AI Agent 协议对比', idempotencyKey: 'idem-001' })
    assert.equal(first.deduplicated, false)
    assert.equal(dupInProc.deduplicated, true)
    assert.equal(dupInProc.job.jobId, first.job.jobId)

    const done = await svc1.waitForQuiescent(first.job.jobId)
    assert.equal(done.status, 'delivered')
    assert.equal(runner1.calls.length, 1)

    // 校验盘上 job.json 原子落盘合法
    const onDisk = JSON.parse(readFileSync(join(root, first.job.jobId, 'job.json'), 'utf8')) as { jobId: string; status: string }
    assert.equal(onDisk.jobId, first.job.jobId)
    assert.equal(onDisk.status, 'delivered')
    await svc1.dispose()

    // 模拟断连/进程重启：全新 ResearchService 实例指向同一 jobsRoot
    const runner2 = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const svc2 = new ResearchService({ jobsRoot: root, runner: runner2 })
    const dupAfterRestart = svc2.inquire({ topic: 'AI Agent 协议对比', idempotencyKey: 'idem-001' })
    assert.equal(dupAfterRestart.deduplicated, true)
    assert.equal(dupAfterRestart.job.jobId, first.job.jobId)
    assert.equal(dupAfterRestart.job.status, 'delivered')
    assert.equal(runner2.calls.length, 0, '跨重启幂等命中不得重新触发 Runner')
    await svc2.dispose()
  })

  test('L2 澄清挂起 → questionId 错配拒绝 → 正确 questionId 恢复交付', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ askClarification: true, readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner })

    const { job } = svc.inquire({ topic: '跨境支付渠道对比' })
    const suspended = await svc.waitForQuiescent(job.jobId)
    assert.equal(suspended.status, 'suspended_waiting_caller')
    assert.ok(suspended.pendingQuestion !== undefined)

    // 错误 questionId 必须拒收
    await assert.rejects(
      () => svc.answer({ jobId: job.jobId, action: 'reply_question', questionId: 'wrong-qid', selected: ['国内市场'] }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'QUESTION_ID_MISMATCH',
    )

    // 空回答必须拒收
    await assert.rejects(
      () => svc.answer({ jobId: job.jobId, action: 'reply_question', questionId: suspended.pendingQuestion!.questionId }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'EMPTY_ANSWER',
    )

    // 正确回答恢复执行并完成交付
    await svc.answer({
      jobId: job.jobId,
      action: 'reply_question',
      questionId: suspended.pendingQuestion.questionId,
      selected: ['国内市场'],
    })
    const delivered = await svc.waitForQuiescent(job.jobId)
    assert.equal(delivered.status, 'delivered')
    const report = svc.getReport(job.jobId)
    assert.equal(report.status, 'delivered')
    assert.ok(report.report.content.includes('国内市场'))
    await svc.dispose()
  })

  test('N4 端到端状态机：Critic 持续 FAIL 达到 maxAutoReruns 上限时落盘 partial_unverified', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ readinessSequence: ['FAIL', 'FAIL', 'FAIL'] })
    const svc = new ResearchService({ jobsRoot: root, runner, defaultMaxAutoReruns: 1 })

    const { job } = svc.inquire({ topic: '高争议指标核验' })
    const done = await svc.waitForQuiescent(job.jobId)
    assert.equal(done.status, 'partial_unverified')
    assert.equal(done.autoReruns, 1)
    const report = svc.getReport(job.jobId)
    assert.equal(report.status, 'partial_unverified')
    assert.equal(report.report.readiness, 'FAIL')
    assert.ok(typeof report.report.disclaimer === 'string' && report.report.disclaimer.length > 0)
    await svc.dispose()
  })

  test('N13：双任务并发执行，中止任务 A 不影响任务 B 正常完成交付', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner((job) => ({
      stepDelayMs: job.topic === 'TASK_A' ? 120 : 80,
      readinessSequence: ['PASS'],
    }))
    const svc = new ResearchService({ jobsRoot: root, runner, maxConcurrentJobs: 2 })

    const a = svc.inquire({ topic: 'TASK_A' }).job
    const b = svc.inquire({ topic: 'TASK_B' }).job

    await new Promise(r => setTimeout(r, 20))
    const abortedA = await svc.answer({ jobId: a.jobId, action: 'abort', reason: 'stop A only' })
    assert.equal(abortedA.status, 'aborted')

    const doneB = await svc.waitForQuiescent(b.jobId)
    assert.equal(doneB.status, 'delivered', '中止任务 A 绝不得误杀同在飞任务 B')
    assert.equal(svc.getStatus(a.jobId).status, 'aborted')
    await svc.dispose()
  })

  test('PBT（fast-check 200+ 交错命令）：任意 inquire/status/answer/abort 序列下状态机零崩溃且终态不可逆', async () => {
    type Op =
      | { readonly kind: 'inquire'; readonly key: string; readonly clarify: boolean }
      | { readonly kind: 'status'; readonly slot: number }
      | { readonly kind: 'reply_good'; readonly slot: number }
      | { readonly kind: 'reply_bad_qid'; readonly slot: number }
      | { readonly kind: 'abort'; readonly slot: number }

    const opArb: fc.Arbitrary<Op> = fc.oneof(
      fc.record({
        kind: fc.constant('inquire' as const),
        key: fc.constantFrom('k1', 'k2', 'k3', 'k4'),
        clarify: fc.boolean(),
      }),
      fc.record({ kind: fc.constant('status' as const), slot: fc.integer({ min: 0, max: 3 }) }),
      fc.record({ kind: fc.constant('reply_good' as const), slot: fc.integer({ min: 0, max: 3 }) }),
      fc.record({ kind: fc.constant('reply_bad_qid' as const), slot: fc.integer({ min: 0, max: 3 }) }),
      fc.record({ kind: fc.constant('abort' as const), slot: fc.integer({ min: 0, max: 3 }) }),
    )

    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 4, maxLength: 16 }), async (ops) => {
        const root = makeTempDir()
        const runner = new FakeResearchRunner((job) => ({
          askClarification: job.topic.includes('clarify'),
          readinessSequence: ['PASS'],
        }))
        const svc = new ResearchService({ jobsRoot: root, runner, maxConcurrentJobs: 2 })
        const ids: string[] = []
        const terminalSnapshot = new Map<string, string>()

        try {
          for (const op of ops) {
            if (op.kind === 'inquire') {
              const res = svc.inquire({
                topic: op.clarify ? `topic-clarify-${op.key}` : `topic-direct-${op.key}`,
                idempotencyKey: op.key,
              })
              if (!ids.includes(res.job.jobId)) ids.push(res.job.jobId)
              await svc.waitForQuiescent(res.job.jobId, 5_000)
            } else if (ids.length > 0) {
              const jobId = ids[op.slot % ids.length]!
              const before = svc.getStatus(jobId)
              if (before.status === 'delivered' || before.status === 'partial_unverified' || before.status === 'aborted') {
                terminalSnapshot.set(jobId, before.status)
              }
              if (op.kind === 'status') {
                const cur = svc.getStatus(jobId)
                if (terminalSnapshot.has(jobId)) {
                  assert.equal(cur.status, terminalSnapshot.get(jobId))
                }
              } else if (op.kind === 'reply_good' && before.status === 'suspended_waiting_caller' && before.pendingQuestion) {
                await svc.answer({ jobId, action: 'use_recommended', questionId: before.pendingQuestion.questionId })
                await svc.waitForQuiescent(jobId, 5_000)
              } else if (op.kind === 'reply_bad_qid') {
                await assert.rejects(() => svc.answer({ jobId, action: 'use_recommended', questionId: 'bogus-id' }))
              } else if (op.kind === 'abort') {
                await svc.answer({ jobId, action: 'abort', reason: 'pbt-abort' })
              }
              const after = svc.getStatus(jobId)
              if (terminalSnapshot.has(jobId)) {
                assert.equal(after.status, terminalSnapshot.get(jobId), '终态绝不得逆转')
              }
            }
          }
        } finally {
          await svc.dispose()
        }
      }),
      { numRuns: 30 },
    )
  })
})
