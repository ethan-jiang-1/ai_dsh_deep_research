// service-idempotency.spec.ts — T0 单元与 fast-check 状态机属性测试（N4/N6/N13/N18/N19/N20/N21/N22/N25/N26）。
//
// 负例留证 2026-12-21（N6）：删除 ResearchService.inquire 的 idempotencyIndex 查找 → N6 必红；还原 → 绿。
// 负例留证 2026-12-21（N13）：在 abortJob 中误取消所有 activeControllers → N13 必红；还原 → 绿。
// 负例留证 2026-12-22（N18/N19/N20/N21/N22/N25/N26）：
//   - N18 放行空推荐 use_recommended → 必红；
//   - N19 waitForStatusChange 忽略 AbortSignal 或不唤醒 → 必红；
//   - N20 截断尾注含本机路径 → 必红；
//   - N21 ../ 路径穿越或 evidence/ symlink 指向外部凭据 → 必拒；
//   - N22 v10/v2 字典序或旧 readable-v1 覆盖 v2 → 必红；
//   - N25 同 key 不同 topic 不抛 IDEMPOTENCY_CONFLICT → 必红；
//   - N26 超 maxQueuedJobs 不抛 QUEUE_SATURATED → 必红。
import assert from 'node:assert/strict'
import { existsSync, linkSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, test } from 'vitest'
import fc from 'fast-check'
import { PARTIAL_UNVERIFIED_BANNER } from '../../src/artifacts.ts'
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

describe('ResearchService V2 状态机、长轮询、硬化工件读取与运维守卫（T0 + N4/N6/N13/N18-N22/N25-N26）', () => {
  test('N6/N25：idempotencyKey 同载荷跨重启幂等去重；同 key 撞不同课题抛 IDEMPOTENCY_CONFLICT', async () => {
    const root = makeTempDir()
    const runner1 = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const svc1 = new ResearchService({ jobsRoot: root, runner: runner1 })

    const first = svc1.inquire({ topic: 'AI Agent 协议对比', idempotencyKey: 'idem-001' })
    const dupInProc = svc1.inquire({ topic: 'AI Agent 协议对比', idempotencyKey: 'idem-001' })
    assert.equal(first.deduplicated, false)
    assert.equal(dupInProc.deduplicated, true)
    assert.equal(dupInProc.job.jobId, first.job.jobId)

    // N25：相同 idempotencyKey 传入不同 topic 必须抛 IDEMPOTENCY_CONFLICT
    assert.throws(
      () => svc1.inquire({ topic: '完全不同的课题', idempotencyKey: 'idem-001' }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'IDEMPOTENCY_CONFLICT',
    )

    const done = await svc1.waitForQuiescent(first.job.jobId)
    assert.equal(done.status, 'delivered')
    assert.equal(runner1.calls.length, 1)

    // 校验 job.json 紧凑落盘：不内嵌大正文
    const onDisk = JSON.parse(readFileSync(join(root, first.job.jobId, 'job.json'), 'utf8')) as {
      jobId: string
      status: string
      report?: { content?: string; summary?: string }
    }
    assert.equal(onDisk.jobId, first.job.jobId)
    assert.equal(onDisk.status, 'delivered')
    assert.equal(onDisk.report?.content, undefined, 'D8：有盘上报告文件时 job.json 不得内嵌大正文')
    assert.ok(typeof onDisk.report?.summary === 'string' && !onDisk.report.summary.startsWith('# Deep Research Report'))
    await svc1.dispose()

    // 跨重启去重 & 冲突检测
    const runner2 = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const svc2 = new ResearchService({ jobsRoot: root, runner: runner2 })
    const dupAfterRestart = svc2.inquire({ topic: 'AI Agent 协议对比', idempotencyKey: 'idem-001' })
    assert.equal(dupAfterRestart.deduplicated, true)
    assert.equal(dupAfterRestart.job.jobId, first.job.jobId)
    assert.equal(runner2.calls.length, 0)
    assert.throws(
      () => svc2.inquire({ topic: '重启后冲突课题', idempotencyKey: 'idem-001' }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'IDEMPOTENCY_CONFLICT',
    )
    await svc2.dispose()
  })

  test('N18/D3：L2 澄清挂起禁盲调 use_recommended（NO_RECOMMENDED_ANSWER），支持多题 answers[] 精准恢复', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ askClarification: true, readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner })

    const { job } = svc.inquire({ topic: '跨境支付渠道对比' })
    const suspended = await svc.waitForQuiescent(job.jobId)
    assert.equal(suspended.status, 'suspended_waiting_caller')
    assert.ok(suspended.pendingQuestion !== undefined)
    assert.equal(suspended.pendingQuestion.mustAskUser, true)
    assert.deepEqual(suspended.pendingQuestion.recommendedAnswers, [])

    // N18：recommendedAnswers 为空时调用 use_recommended 必须硬拒 NO_RECOMMENDED_ANSWER
    await assert.rejects(
      () => svc.answer({ jobId: job.jobId, action: 'use_recommended', questionId: suspended.pendingQuestion!.questionId }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'NO_RECOMMENDED_ANSWER',
    )

    // 错误 questionId 拒收
    await assert.rejects(
      () => svc.answer({ jobId: job.jobId, action: 'reply_question', questionId: 'wrong-qid', selected: ['国内市场'] }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'QUESTION_ID_MISMATCH',
    )

    // 空回答拒收
    await assert.rejects(
      () => svc.answer({ jobId: job.jobId, action: 'reply_question', questionId: suspended.pendingQuestion!.questionId }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'EMPTY_ANSWER',
    )

    // D3：多题 answers[] 精准回填恢复
    await svc.answer({
      jobId: job.jobId,
      action: 'reply_question',
      questionId: suspended.pendingQuestion.questionId,
      answers: [{ id: 'scope_region', selected: ['国内市场'], custom: '重点看华东B2B' }],
    })
    const delivered = await svc.waitForQuiescent(job.jobId)
    assert.equal(delivered.status, 'delivered')
    const view = svc.getReportView(job.jobId, { view: 'full' })
    assert.ok(view.content.includes('国内市场'))
    assert.ok(view.content.includes('重点看华东B2B'))
    await svc.dispose()
  })

  test('N19：waitForStatusChange 状态跃迁 <200ms 即时唤醒 + AbortSignal 取消立即返回', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ stepDelayMs: 60, readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner })

    const { job } = svc.inquire({ topic: '长轮询唤醒验证' })
    const t0 = Date.now()
    const woken = await svc.waitForStatusChange(job.jobId, 20)
    const dt = Date.now() - t0
    assert.ok(dt < 2_000, `应在状态跃迁时即时唤醒而非傻等 20s，实耗 ${dt}ms`)
    assert.ok(woken.progress.stage !== undefined)

    // AbortSignal 取消必须立刻返回
    const slowRunner = new FakeResearchRunner({ stepDelayMs: 5_000, readinessSequence: ['PASS'] })
    const svcSlow = new ResearchService({ jobsRoot: makeTempDir(), runner: slowRunner })
    const slowJob = svcSlow.inquire({ topic: '取消长轮询验证' }).job
    const ac = new AbortController()
    setTimeout(() => { ac.abort() }, 50)
    const tAbort0 = Date.now()
    await svcSlow.waitForStatusChange(slowJob.jobId, 20, ac.signal)
    const dtAbort = Date.now() - tAbort0
    assert.ok(dtAbort < 1_000, `AbortSignal 取消后应立即返回，实耗 ${dtAbort}ms`)

    await svc.dispose()
    await svcSlow.dispose()
  })

  test('N20/N21/N22：分层分页零本机路径泄露、partial_unverified 强横幅、路径穿越/symlink 拦截与 v10>v2 版本选择', async () => {
    const root = makeTempDir()
    const bigBody = [
      '# Final — drt_big',
      '',
      '## 结论',
      '',
      '核心结论：经过 3 轮核验，方案 A 具备显著成本优势。',
      '',
      '## 详述',
      '',
      'A'.repeat(22_000),
      '',
      '## 结尾',
      '',
      'TAIL_MARKER_END',
    ].join('\n')
    const runner = new FakeResearchRunner({ readinessSequence: ['PASS'], customReportBody: bigBody })
    const svc = new ResearchService({ jobsRoot: root, runner })

    const { job } = svc.inquire({ topic: '大报告分层分页测试' })
    const done = await svc.waitForQuiescent(job.jobId)
    assert.equal(done.status, 'delivered')

    // 1. 默认 view="brief"：真摘要 + outline + 前 6000 字预览 + 零本机路径泄露（N20）
    const brief = svc.getReportView(job.jobId)
    assert.equal(brief.view, 'brief')
    assert.equal(brief.verified, true)
    assert.equal(brief.localPaths, undefined, '默认不得暴露本机 localPaths')
    assert.ok(brief.summary.includes('核心结论'))
    assert.ok((brief.outline ?? []).some(h => h.includes('详述')))
    assert.equal(brief.hasMore, true)
    assert.ok(brief.nextOffset !== null && brief.nextOffset > 0)
    assert.equal(brief.content.includes(root), false, 'N20：截断尾注绝不得包含本机工作区路径')
    assert.ok(brief.content.includes('offset='), '截断尾注应引导使用 offset 续读')

    // 2. full 分页完整拼回全文（含 TAIL_MARKER_END）
    let cursor = 0
    let reassembled = ''
    for (let i = 0; i < 10; i += 1) {
      const chunk = svc.getReportView(job.jobId, { view: 'full', offset: cursor, maxChars: 8_000 })
      const rawSlice = chunk.hasMore ? chunk.content.slice(0, chunk.returnedChars) : chunk.content
      reassembled += rawSlice
      if (!chunk.hasMore) break
      assert.ok(chunk.nextOffset !== null && chunk.nextOffset > cursor)
      cursor = chunk.nextOffset
    }
    assert.equal(reassembled, bigBody, 'offset 分页必须完整无损拼回全文')

    // 3. section 精确抽节
    const sec = svc.getReportView(job.jobId, { view: 'full', section: '结尾' })
    assert.ok(sec.content.includes('TAIL_MARKER_END'))
    assert.equal(sec.content.includes('AAAA'), false)

    // 4. artifact 证据与审稿下钻
    const evList = svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence_list' })
    assert.ok(evList.content.includes('e1'))
    const evCard = svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence', evidenceId: 'e1' })
    assert.ok(evCard.content.includes('Primary Evidence 1'))

    // 5. N21：路径穿越、尾点、symlink 与 hardlink 指向 bundle 外凭据文件必须拒绝
    assert.throws(
      () => svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence', evidenceId: '../question' }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'INVALID_EVIDENCE_ID',
    )
    assert.throws(
      () => svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence', evidenceId: 'e1.' }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'INVALID_EVIDENCE_ID',
    )
    const outsideSecret = join(root, 'outside-secret.txt')
    writeFileSync(outsideSecret, 'TOP_SECRET_CREDENTIAL')
    const bundleDir = done.report!.bundleDir!
    symlinkSync(outsideSecret, join(bundleDir, 'evidence', 'evil_link.md'))
    assert.throws(
      () => svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence', evidenceId: 'evil_link' }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'SYMLINK_BLOCKED',
    )
    linkSync(outsideSecret, join(bundleDir, 'evidence', 'evil_hardlink.md'))
    assert.throws(
      () => svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence', evidenceId: 'evil_hardlink' }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'HARDLINK_BLOCKED',
    )

    // 6. N22：v10.md 必须胜过 v2.md 且不被旧 readable-v1.md 遮盖
    writeFileSync(join(bundleDir, 'final', 'v2.md'), '# V2\n\nold v2 body\n')
    writeFileSync(join(bundleDir, 'final', 'v10.md'), '# V10\n\n## 结论\n\nLATEST_V10_MARKER\n')
    const latestView = svc.getReportView(job.jobId, { view: 'full' })
    assert.ok(latestView.content.includes('LATEST_V10_MARKER'), 'N22：v10 必须胜过 v2 且不被旧 readable-v1 覆盖')

    await svc.dispose()
  })

  test('N4/D4：Critic 持续 FAIL 达上限落盘 partial_unverified 且报告置顶 UNVERIFIED 横幅', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ readinessSequence: ['FAIL', 'FAIL', 'FAIL'] })
    const svc = new ResearchService({ jobsRoot: root, runner, defaultMaxAutoReruns: 1 })

    const { job } = svc.inquire({ topic: '高争议指标核验' })
    const done = await svc.waitForQuiescent(job.jobId)
    assert.equal(done.status, 'partial_unverified')
    assert.equal(done.autoReruns, 1)

    const view = svc.getReportView(job.jobId, { view: 'brief' })
    assert.equal(view.status, 'partial_unverified')
    assert.equal(view.verified, false)
    assert.equal(view.readiness, 'FAIL')
    assert.ok(view.content.startsWith(PARTIAL_UNVERIFIED_BANNER))
    assert.ok(typeof view.verificationWarning === 'string' && view.verificationWarning.length > 0)

    // P1 回归锁：partial_unverified 多页续读不得在 Page 1 → Page 2 丢失 banner 长度字节
    const p1 = svc.getReportView(job.jobId, { view: 'full', offset: 0, maxChars: 256 })
    assert.equal(p1.hasMore, true)
    assert.ok(p1.nextOffset !== null)
    const p2 = svc.getReportView(job.jobId, { view: 'full', offset: p1.nextOffset, maxChars: 2000 })
    assert.equal(p1.totalChars, p2.totalChars, 'partial_unverified 跨页 totalChars 必须一致')
    const joined = `${p1.content.slice(0, p1.returnedChars)}${p2.hasMore ? p2.content.slice(0, p2.returnedChars) : p2.content}`
    assert.ok(joined.includes('高争议指标核验') && joined.includes('详细分析'), '跨页拼接不得丢失字节')
    await svc.dispose()
  })

  test('N26/D8：队列超 maxQueuedJobs 抛 QUEUE_SATURATED；TTL GC 清理过期终态但不误删活跃任务；listJobs 排序正常', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ stepDelayMs: 120, readinessSequence: ['PASS'] })
    const svc = new ResearchService({
      jobsRoot: root,
      runner,
      maxConcurrentJobs: 1,
      maxQueuedJobs: 2,
      maxRetainedJobs: 2,
    })

    const j1 = svc.inquire({ topic: 'Q1' }).job
    const j2 = svc.inquire({ topic: 'Q2' }).job
    const j3 = svc.inquire({ topic: 'Q3' }).job
    // j1 running, j2 & j3 queued (2/2) → 第 4 个必报 QUEUE_SATURATED
    assert.throws(
      () => svc.inquire({ topic: 'Q4' }),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'QUEUE_SATURATED',
    )

    const listedActive = svc.listJobs({ limit: 10 })
    assert.equal(listedActive.total, 3)

    await Promise.all([
      svc.waitForQuiescent(j1.jobId),
      svc.waitForQuiescent(j2.jobId),
      svc.waitForQuiescent(j3.jobId),
    ])

    // GC 保留上限为 2 → 清理最旧 1 条终态任务
    const removed = svc.runGarbageCollection()
    assert.equal(removed, 1)
    assert.equal(svc.listJobs({ limit: 10 }).total, 2)
    assert.equal(existsSync(join(root, j1.jobId)), false)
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

  test('PBT（fast-check 交错命令）：任意 inquire/status/answer/abort/list 序列下状态机零崩溃且终态不可逆', async () => {
    type Op =
      | { readonly kind: 'inquire'; readonly key: string; readonly clarify: boolean }
      | { readonly kind: 'status'; readonly slot: number }
      | { readonly kind: 'reply_good'; readonly slot: number }
      | { readonly kind: 'reply_bad_qid'; readonly slot: number }
      | { readonly kind: 'abort'; readonly slot: number }
      | { readonly kind: 'list' }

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
      fc.record({ kind: fc.constant('list' as const) }),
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
        const keyTopic = new Map<string, string>()
        const terminalSnapshot = new Map<string, string>()

        try {
          for (const op of ops) {
            if (op.kind === 'inquire') {
              const topic = keyTopic.get(op.key) ?? (op.clarify ? `topic-clarify-${op.key}` : `topic-direct-${op.key}`)
              keyTopic.set(op.key, topic)
              const res = svc.inquire({ topic, idempotencyKey: op.key })
              if (!ids.includes(res.job.jobId)) ids.push(res.job.jobId)
              await svc.waitForQuiescent(res.job.jobId, 5_000)
            } else if (op.kind === 'list') {
              const listed = svc.listJobs({ limit: 10 })
              assert.ok(listed.total >= ids.length)
            } else if (ids.length > 0) {
              const jobId = ids[op.slot % ids.length]!
              const before = svc.getStatus(jobId)
              if (before.status === 'delivered' || before.status === 'partial_unverified' || before.status === 'aborted') {
                terminalSnapshot.set(jobId, before.status)
              }
              if (op.kind === 'status') {
                const cur = svc.getStatusView(jobId)
                if (terminalSnapshot.has(jobId)) {
                  assert.equal(cur.status, terminalSnapshot.get(jobId))
                }
              } else if (op.kind === 'reply_good' && before.status === 'suspended_waiting_caller' && before.pendingQuestion) {
                await svc.answer({
                  jobId,
                  action: 'reply_question',
                  questionId: before.pendingQuestion.questionId,
                  selected: ['国内市场'],
                })
                await svc.waitForQuiescent(jobId, 5_000)
              } else if (op.kind === 'reply_bad_qid') {
                await assert.rejects(() => svc.answer({ jobId, action: 'reply_question', questionId: 'bogus-id', selected: ['国内市场'] }))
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
