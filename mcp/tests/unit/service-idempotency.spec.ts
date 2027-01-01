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
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterEach, describe, test } from 'vitest'
import fc from 'fast-check'
import { inspectBundleState, paginateArtifactText, PARTIAL_UNVERIFIED_BANNER } from '../../src/artifacts.ts'
import { FakeResearchRunner } from '../../src/fake-runner.ts'
import { formatCallerAnswerPrompt, ResearchService, ResearchServiceError, sanitizeHostPaths } from '../../src/service.ts'
import { hasUnfrozenNewerReadinessPass, normalizeQuestionItems } from '../../src/sdk-runner.ts'
import { createResearchMcpServer, sanitizePublicError } from '../../src/tools.ts'
import type { JobRecord, PendingQuestion, ResearchRunner, RunnerOutcome, RunnerProgressUpdate } from '../../src/types.ts'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-svc-'))
  tempDirs.push(dir)
  return dir
}

async function invokeRawAnswer(service: ResearchService, payload: Record<string, unknown>): Promise<unknown> {
  const method: unknown = Reflect.get(ResearchService.prototype, 'answer')
  if (typeof method !== 'function') throw new Error('ResearchService.prototype.answer is missing')
  const result: unknown = await Reflect.apply(method, service, [payload])
  return result
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

interface McpHarness {
  rpc(method: string, params?: Record<string, unknown>): Promise<unknown>
  notify(method: string, params?: Record<string, unknown>): Promise<void>
  close(): Promise<void>
}

interface McpToolResult {
  isError?: boolean
  structuredContent?: Record<string, unknown>
  content?: Array<{ type: string; text?: string; uri?: string; name?: string; mimeType?: string }>
}

/** 最小内存 MCP 客户端（与 deals-guard-compat.spec.ts 的线协议夹具同形）：tools/call + resources/read。 */
interface McpRpcFrame {
  readonly id?: number
  readonly result?: unknown
  readonly error?: { readonly code?: number; readonly message?: string }
}
interface McpReadResourceReply { readonly contents?: Array<{ readonly text?: string }> }
interface PersistedJobOnDisk {
  readonly jobId: string
  readonly status: string
  readonly error?: { readonly code?: string }
  readonly report?: { readonly content?: string; readonly summary?: string }
}
interface McpErrorStructured { readonly code?: string; readonly message?: string }
interface EvidenceListJson { readonly items: Array<{ readonly evidenceId: string; readonly resourceUri: string }> }
interface TestServiceInternals { readonly waiters: { readonly changeListeners: Map<string, Set<unknown>> } }
type ClientTransportMsg = Parameters<InMemoryTransport['send']>[0]

async function waitForCondition(pred: () => boolean, label: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (pred()) return
    await new Promise<void>(resolve => { setTimeout(resolve, 2) })
  }
  throw new Error(`waitForCondition timed out (${timeoutMs}ms): ${label}`)
}

async function createMcpHarness(service: ResearchService): Promise<McpHarness> {
  const server = createResearchMcpServer(service)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  let seq = 0
  clientTransport.onmessage = (msg) => {
    const frame = msg as McpRpcFrame
    if (frame.id !== undefined) {
      const entry = pending.get(frame.id)
      if (entry !== undefined) {
        pending.delete(frame.id)
        if (frame.error !== undefined) entry.reject(new Error(`RPC error ${String(frame.error.code)}: ${frame.error.message}`))
        else entry.resolve(frame.result)
      }
    }
  }
  await server.connect(serverTransport)
  await clientTransport.start()
  const rpc = (method: string, params?: Record<string, unknown>): Promise<unknown> => {
    const id = ++seq
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      const payload: ClientTransportMsg = { jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }
      void clientTransport.send(payload)
    })
  }
  const notify = (method: string, params?: Record<string, unknown>): Promise<void> => {
    const payload: ClientTransportMsg = { jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) }
    return clientTransport.send(payload)
  }
  await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'g4-regression', version: '1.0.0' },
  })
  await notify('notifications/initialized')
  return {
    rpc,
    notify,
    async close() {
      await clientTransport.close()
      await server.close()
    },
  }
}

async function callMcpTool(harness: McpHarness, name: string, args: Record<string, unknown>): Promise<McpToolResult> {
  return await harness.rpc('tools/call', { name, arguments: args }) as McpToolResult
}

async function readMcpResource(harness: McpHarness, uri: string): Promise<string> {
  const res = await harness.rpc('resources/read', { uri }) as McpReadResourceReply
  return res.contents?.[0]?.text ?? ''
}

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
    const onDisk = JSON.parse(readFileSync(join(root, first.job.jobId, 'job.json'), 'utf8')) as PersistedJobOnDisk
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

  test('N19/BUG-995：waitForStatusChange 状态跃迁即时唤醒 + AbortSignal 取消立即返回', async () => {
    const root = makeTempDir()
    // BUG-995：runner 由测试手动放行；阶段跃迁必须在任务完成前唤醒 waiter，不依赖墙钟阈值。
    let startedResolve: (() => void) | undefined
    let release: (() => void) | undefined
    let onProgress: ((update: RunnerProgressUpdate) => void) | undefined
    let completed = false
    const started = new Promise<void>((resolve) => { startedResolve = resolve })
    const runner: ResearchRunner = {
      async execute(ctx) {
        onProgress = ctx.onProgress
        startedResolve?.()
        await new Promise<void>((resolve) => { release = resolve })
        completed = true
        return { kind: 'aborted', reason: 'caller_aborted' }
      },
      async disposeAll() { release?.() },
    }
    const svc = new ResearchService({ jobsRoot: root, runner })

    const { job } = svc.inquire({ topic: '长轮询唤醒验证' })
    await started
    assert.ok(onProgress !== undefined, 'runner 应收到 onProgress 回调')
    const waiting = svc.waitForStatusChange(job.jobId, 20)
    onProgress({ stage: 'evidence_mining', detail: 'test_stage' })
    const woken = await waiting
    assert.equal(completed, false, '必须在任务完成前由阶段跃迁唤醒')
    assert.ok(woken.progress.stage !== undefined)
    assert.equal(woken.status, 'running', 'N19/BUG-995：必须在阶段跃迁（非终态）醒来，不能等 delivered 顺带返回')
    assert.notEqual(woken.progress.stage, 'delivered', 'N19/BUG-995：返回的 stage 不能是终态 delivered')

    // AbortSignal 取消必须立刻返回
    const slowRunner = new FakeResearchRunner({ stepDelayMs: 5_000, readinessSequence: ['PASS'] })
    const svcSlow = new ResearchService({ jobsRoot: makeTempDir(), runner: slowRunner })
    const slowJob = svcSlow.inquire({ topic: '取消长轮询验证' }).job
    const ac = new AbortController()
    // waitForStatusChange 在首个 await 前同步注册 abort listener；启动后立刻 abort，直接验证
    // listener 唤醒与清理。全量并行下墙钟会受 CPU 调度影响，用 waiter 计数归零作确定性判据。
    const abortWaiting = svcSlow.waitForStatusChange(slowJob.jobId, 20, ac.signal)
    ac.abort()
    assert.equal(svcSlow.waiterCount(slowJob.jobId), 0, 'AbortSignal 取消后必须同步释放 waiter')
    await abortWaiting

    release?.()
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

    await waitForCondition(() => svc.getStatus(a.jobId).status === 'running' && svc.getStatus(b.jobId).status === 'running', 'TASK_A/B running')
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

  test('BUG-945：dispose() 立即唤醒 waitForStatusChange 等待者（view=aborted，listener 清空）', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ stepDelayMs: 10_000, readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'dispose 唤醒长轮询' })
      await waitForCondition(() => svc.getStatus(job.jobId).status === 'running', 'job running before wait')
      // 轮询窗口拉大到 10s，只证明 dispose 会主动唤醒而非等到超时；阈值留足 CPU 调度余量，
      // 避免全量并发测试下 1s 墙钟阈值（实测 1.1–1.6s）把真实唤醒误报成假红。
      const waiting = svc.waitForStatusChange(job.jobId, 10)
      const listenersRef = (Reflect.get(svc, 'waiters') as TestServiceInternals['waiters']).changeListeners
      await waitForCondition(() => (listenersRef.get(job.jobId)?.size ?? 0) > 0, 'waiter registered')

      const disposeAt = Date.now()
      const disposing = svc.dispose()
      const view = await waiting
      const elapsedMs = Date.now() - disposeAt
      await disposing

      assert.equal(view.status, 'aborted')
      assert.ok(elapsedMs < 5_000, `dispose 后等待者应主动返回（不得等 10s 轮询超时），实耗 ${elapsedMs}ms`)
      assert.equal(svc.getStatus(job.jobId).status, 'aborted')
      assert.equal(listenersRef.size, 0, 'dispose 后 changeListeners 必须清空')
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-946：dispose() 先把排队 job 落终态 aborted/SERVICE_DISPOSED 再清队列', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ stepDelayMs: 5_000, readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner, maxConcurrentJobs: 1 })
    try {
      const running = svc.inquire({ topic: 'running job' }).job
      const queued = svc.inquire({ topic: 'queued job' }).job
      assert.equal(svc.getStatus(running.jobId).status, 'running')
      assert.equal(svc.getStatus(queued.jobId).status, 'queued')

      await svc.dispose()

      const after = svc.getStatus(queued.jobId)
      assert.equal(after.status, 'aborted')
      assert.equal(after.error?.code, 'SERVICE_DISPOSED')
      const onDisk = JSON.parse(readFileSync(join(root, queued.jobId, 'job.json'), 'utf8')) as PersistedJobOnDisk
      assert.equal(onDisk.status, 'aborted')
      assert.equal(onDisk.error?.code, 'SERVICE_DISPOSED')
      const view = svc.getStatusView(queued.jobId)
      assert.equal(view.status, 'aborted')
      assert.equal(view.nextAction.includes('queued'), false, '终态后 nextAction 不得再声称 queued')
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-947：answer() 恢复路径同样受 maxQueuedJobs 反压（饱和抛 QUEUE_SATURATED 且保持挂起）', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner((_job, resume) => ({
      askClarification: true,
      readinessSequence: ['PASS'],
      stepDelayMs: resume ? 30_000 : 0,
    }))
    const svc = new ResearchService({ jobsRoot: root, runner, maxConcurrentJobs: 1, maxQueuedJobs: 1 })
    try {
      const suspendedJobs: Array<{ jobId: string; questionId: string }> = []
      for (let i = 0; i < 4; i += 1) {
        const { job } = svc.inquire({ topic: `挂起任务 ${i}` })
        const quiescent = await svc.waitForQuiescent(job.jobId)
        assert.equal(quiescent.status, 'suspended_waiting_caller')
        assert.ok(quiescent.pendingQuestion !== undefined)
        suspendedJobs.push({ jobId: job.jobId, questionId: quiescent.pendingQuestion.questionId })
      }

      const reply = (index: number) => svc.answer({
        jobId: suspendedJobs[index]!.jobId,
        action: 'reply_question',
        questionId: suspendedJobs[index]!.questionId,
        selected: ['国内市场'],
      })

      await reply(0)
      assert.equal(svc.getStatus(suspendedJobs[0]!.jobId).status, 'running')
      await reply(1)
      assert.equal(svc.getStatus(suspendedJobs[1]!.jobId).status, 'queued')

      await assert.rejects(
        () => reply(2),
        (err: unknown) => err instanceof ResearchServiceError && err.code === 'QUEUE_SATURATED',
      )
      assert.equal(svc.getStatus(suspendedJobs[2]!.jobId).status, 'suspended_waiting_caller', '饱和时挂起 job 必须原样保留')
      assert.ok(svc.getStatus(suspendedJobs[2]!.jobId).pendingQuestion !== undefined)

      // drain：中止 running 后 queued 会被泵起，队列空出 → 挂起 job 可以再次 answer 入队
      await svc.answer({ jobId: suspendedJobs[0]!.jobId, action: 'abort', reason: 'free the slot' })
      assert.equal(svc.getStatus(suspendedJobs[1]!.jobId).status, 'running')
      await reply(2)
      assert.equal(svc.getStatus(suspendedJobs[2]!.jobId).status, 'queued')
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-950：answer() 恢复 HITL2 挂起后清掉 stale liveStage，progress.stage 不再 hitl2_pending', async () => {
    const root = makeTempDir()
    let releaseResume!: () => void
    const resumeGate = new Promise<void>((res) => { releaseResume = res })
    const runner: ResearchRunner = {
      async execute(ctx): Promise<RunnerOutcome> {
        if (!ctx.resume) {
          ctx.onProgress?.({ slug: 'drt_stale', stage: 'hitl2_pending' })
          return {
            kind: 'suspended',
            autoReruns: 0,
            hitlLogDelta: [],
            pendingQuestion: {
              questionId: 'q-hitl2-stale',
              cardKind: 'hitl2_delivery',
              askedAt: new Date().toISOString(),
              mustAskUser: false,
              questions: [{ id: 'hitl2_delivery', question: '确认交付', options: [{ label: '定稿（按现稿交付）' }] }],
              recommendedAnswers: [{ id: 'hitl2_delivery', selected: ['定稿（按现稿交付）'] }],
            },
          }
        }
        await resumeGate
        return {
          kind: 'completed',
          finalText: 'done',
          autoReruns: 0,
          hitlLogDelta: [],
          report: {
            status: 'delivered',
            bundleSlug: 'drt_stale',
            bundleDir: null,
            finalPath: null,
            readablePath: null,
            readinessPath: null,
            readiness: 'UNKNOWN',
            summary: 'done',
            verified: false,
          },
        }
      },
      async disposeAll() {},
    }
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'stale hitl2 stage after resume' })
      const suspended = await svc.waitForQuiescent(job.jobId)
      assert.equal(suspended.status, 'suspended_waiting_caller')
      assert.equal(svc.getStatusView(job.jobId).progress.stage, 'hitl2_pending', '挂起期间仍应显示 hitl2_pending')

      await svc.answer({
        jobId: job.jobId,
        action: 'reply_question',
        questionId: suspended.pendingQuestion!.questionId,
        selected: ['定稿（按现稿交付）'],
      })
      const view = svc.getStatusView(job.jobId)
      assert.equal(view.status, 'running')
      assert.notEqual(view.progress.stage, 'hitl2_pending', 'answer 恢复后不得残留 hitl2_pending 投影')
    } finally {
      releaseResume()
      await svc.dispose()
    }
  })

  test('BUG-953：晚到 abort 不得覆盖已落盘的 delivered 终态', async () => {
    const root = makeTempDir()
    const runner: ResearchRunner = {
      async execute(ctx): Promise<RunnerOutcome> {
        await new Promise<void>((resolve) => {
          if (ctx.signal.aborted) { resolve(); return }
          ctx.signal.addEventListener('abort', () => { resolve() }, { once: true })
        })
        return {
          kind: 'completed',
          finalText: 'finished right as abort arrived',
          report: {
            status: 'delivered',
            bundleSlug: null,
            bundleDir: null,
            finalPath: null,
            readablePath: null,
            readinessPath: null,
            readiness: 'UNKNOWN',
            summary: 'done',
            verified: false,
          },
        }
      },
      async disposeAll() {},
    }
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'abort vs completion race' })
      await waitForCondition(() => svc.getStatus(job.jobId).status === 'running', 'job running before late abort')
      const waiting = svc.waitForStatusChange(job.jobId, 2)
      const aborted = await svc.answer({ jobId: job.jobId, action: 'abort', reason: 'late abort' })
      const waiterView = await waiting
      const final = svc.getStatus(job.jobId)

      assert.equal(aborted.status, 'delivered', 'abort 必须对已落终态短路并返回 delivered')
      assert.equal(final.status, 'delivered')
      assert.ok(final.report !== undefined)
      assert.equal(waiterView.status, 'delivered')
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-954：waitForStatusChange 对盘面派生 stage 变化（review→reader_prep）即时唤醒', async () => {
    const root = makeTempDir()
    let reviewReady!: () => void
    const reviewGate = new Promise<void>((res) => { reviewReady = res })
    let releaseWrite!: () => void
    const writeGate = new Promise<void>((res) => { releaseWrite = res })
    let filesWritten!: () => void
    const writtenGate = new Promise<void>((res) => { filesWritten = res })
    let releaseFinish!: () => void
    const finishGate = new Promise<void>((res) => { releaseFinish = res })

    const runner: ResearchRunner = {
      async execute(ctx): Promise<RunnerOutcome> {
        const bundleDir = join(ctx.job.workspaceDir, 'drt_diskstage')
        mkdirSync(join(bundleDir, 'final'), { recursive: true })
        mkdirSync(join(bundleDir, 'review'), { recursive: true })
        writeFileSync(join(bundleDir, 'question.md'), '# topic\n')
        writeFileSync(join(bundleDir, 'review.md'), '# Critic Review\n\nreadiness: PASS\n')
        ctx.onProgress?.({ slug: 'drt_diskstage', stage: 'review' })
        reviewReady()
        await writeGate
        writeFileSync(join(bundleDir, 'review', 'readiness.json'), JSON.stringify({
          version: 2,
          readiness: 'PASS',
          conditional: false,
          round: 1,
          at: new Date().toISOString(),
          counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
        }))
        writeFileSync(join(bundleDir, 'final', 'readable-v1.md'), '# Report\n\n## 结论\n\nreader body\n')
        filesWritten()
        await finishGate
        return { kind: 'failed', code: 'TEST_END', message: 'end' }
      },
      async disposeAll() {},
    }

    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'disk-derived stage should wake waiter' })
      await reviewGate
      assert.equal(svc.getStatusView(job.jobId).progress.stage, 'review')

      // 等待窗（10s）必须显著大于 race 超时（5s）：否则即便盘面唤醒完全失灵，waitForStatusChange
      // 也会在自己的 5s 到期时返回同一 stage，测试会变成假绿。
      const waiting = svc.waitForStatusChange(job.jobId, 10)
      releaseWrite()
      await writtenGate
      assert.equal(svc.getStatusView(job.jobId).progress.stage, 'reader_prep')

      const timeout = new Promise<null>((res) => { setTimeout(() => { res(null) }, 5_000) })
      const raced = await Promise.race([waiting.then(view => ({ view })), timeout])
      if (raced === null) {
        releaseFinish()
        await waiting
      }
      assert.ok(raced !== null, '盘面 stage 变化后等待者必须主动醒来（不得等 5s 轮询超时）')
      assert.equal(raced.view.progress.stage, 'reader_prep')
    } finally {
      releaseFinish()
      await svc.dispose()
    }
  })

  test('BUG-948：answer(answers[]) 按 pendingQuestion.questions 校验未知 id/重复/覆盖/选项；多题简写拒收；prompt 仅全覆盖才称全部问题', async () => {
    const root = makeTempDir()
    const promptsByTopic = new Map<string, string[]>()
    const multiPending: PendingQuestion = {
      questionId: 'q-bug948-multi',
      cardKind: 'hitl1_intake',
      askedAt: new Date().toISOString(),
      mustAskUser: false,
      questions: [
        {
          id: 'research_type',
          question: '请选择研究类型',
          options: [{ label: 'comparison（方案比较）' }, { label: 'quick_factual（事实核查）' }],
        },
        {
          id: 'depth',
          question: '请选择研究深度',
          options: [{ label: '标准调研（推荐）' }, { label: '深度调研' }],
        },
      ],
      recommendedAnswers: [
        { id: 'research_type', selected: ['comparison（方案比较）'] },
        { id: 'depth', selected: ['标准调研（推荐）'] },
      ],
    }
    const singlePending: PendingQuestion = {
      questionId: 'q-bug948-single',
      cardKind: 'clarification',
      askedAt: new Date().toISOString(),
      mustAskUser: true,
      questions: [{
        id: 'scope_region',
        question: '优先关注哪个市场？',
        options: [{ label: '国内市场' }, { label: '海外市场' }],
      }],
      recommendedAnswers: [],
    }
    const runner: ResearchRunner = {
      async execute(ctx): Promise<RunnerOutcome> {
        const prompts = promptsByTopic.get(ctx.job.topic) ?? []
        prompts.push(ctx.promptText)
        promptsByTopic.set(ctx.job.topic, prompts)
        if (!ctx.resume) {
          return {
            kind: 'suspended',
            autoReruns: 0,
            hitlLogDelta: [],
            pendingQuestion: ctx.job.topic.includes('single') ? singlePending : multiPending,
          }
        }
        return {
          kind: 'completed',
          finalText: 'done',
          autoReruns: 0,
          hitlLogDelta: [],
          report: {
            status: 'delivered',
            bundleSlug: null,
            bundleDir: null,
            finalPath: null,
            readablePath: null,
            readinessPath: null,
            readiness: 'UNKNOWN',
            summary: 'done',
            verified: false,
          },
        }
      },
      async disposeAll() {},
    }
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'bug948 multi' })
      const suspended = await svc.waitForQuiescent(job.jobId)
      assert.equal(suspended.status, 'suspended_waiting_caller')
      const pending = suspended.pendingQuestion!
      assert.deepEqual(pending.questions.map(q => q.id), ['research_type', 'depth'])
      const qid = pending.questionId

      const rejectWith = (answers: readonly { id: string; selected?: readonly string[]; custom?: string }[], code: string) =>
        assert.rejects(
          () => svc.answer({ jobId: job.jobId, action: 'reply_question', questionId: qid, answers }),
          (err: unknown) => err instanceof ResearchServiceError && err.code === code,
        )

      await rejectWith(
        [{ id: 'totally_not_a_question_id', selected: ['comparison（方案比较）'] }],
        'UNKNOWN_QUESTION_ID',
      )
      await rejectWith(
        [
          { id: 'research_type', selected: ['comparison（方案比较）'] },
          { id: 'research_type', selected: ['comparison（方案比较）'] },
          { id: 'depth', selected: ['标准调研（推荐）'] },
        ],
        'DUPLICATE_QUESTION_ID',
      )
      await rejectWith(
        [{ id: 'research_type', selected: ['comparison（方案比较）'] }],
        'INCOMPLETE_ANSWERS',
      )
      await rejectWith(
        [
          { id: 'research_type', selected: ['not an option label'] },
          { id: 'depth', selected: ['标准调研（推荐）'] },
        ],
        'INVALID_OPTION',
      )
      await assert.rejects(
        () => svc.answer({
          jobId: job.jobId,
          action: 'reply_question',
          questionId: qid,
          selected: ['comparison（方案比较）'],
        }),
        (err: unknown) => err instanceof ResearchServiceError && err.code === 'SHORTHAND_REQUIRES_SINGLE_QUESTION',
      )
      await assert.rejects(
        () => svc.answer({
          jobId: job.jobId,
          action: 'reply_question',
          questionId: qid,
          custom: '多题不能只给一段 custom',
        }),
        (err: unknown) => err instanceof ResearchServiceError && err.code === 'SHORTHAND_REQUIRES_SINGLE_QUESTION',
      )

      assert.equal(svc.getStatus(job.jobId).status, 'suspended_waiting_caller', '被拒回答不得改变挂起态')
      assert.equal(promptsByTopic.get('bug948 multi')?.length, 1, '被拒回答不得触发 resume execution')

      await svc.answer({
        jobId: job.jobId,
        action: 'reply_question',
        questionId: qid,
        answers: [
          { id: 'research_type', selected: ['comparison（方案比较）'] },
          { id: 'depth', selected: ['标准调研（推荐）'] },
        ],
      })
      const delivered = await svc.waitForQuiescent(job.jobId)
      assert.equal(delivered.status, 'delivered', '合法全覆盖 answers[] 应恢复并交付')
      const fullPrompt = promptsByTopic.get('bug948 multi')?.[1] ?? ''
      assert.ok(fullPrompt.includes('已按题号回答全部问题'), '全覆盖 answers[] 的 prompt 应声明全部问题')
      assert.ok(fullPrompt.includes('research_type') && fullPrompt.includes('depth'))

      const partialPrompt = formatCallerAnswerPrompt(pending, {
        jobId: job.jobId,
        action: 'reply_question',
        questionId: qid,
        answers: [{ id: 'research_type', selected: ['comparison（方案比较）'] }],
      })
      assert.equal(partialPrompt.includes('全部问题'), false, '部分覆盖不得声称「已按题号回答全部问题」')

      const { job: singleJob } = svc.inquire({ topic: 'bug948 single' })
      const singleSuspended = await svc.waitForQuiescent(singleJob.jobId)
      assert.equal(singleSuspended.status, 'suspended_waiting_caller')
      const singleQuestionId = singleSuspended.pendingQuestion!.questionId
      await assert.rejects(
        () => svc.answer({
          jobId: singleJob.jobId,
          action: 'reply_question',
          questionId: singleQuestionId,
          selected: ['不存在的选项'],
        }),
        (err: unknown) => err instanceof ResearchServiceError && err.code === 'INVALID_OPTION',
      )
      await svc.answer({
        jobId: singleJob.jobId,
        action: 'reply_question',
        questionId: singleQuestionId,
        selected: ['国内市场'],
      })
      const singleDelivered = await svc.waitForQuiescent(singleJob.jobId)
      assert.equal(singleDelivered.status, 'delivered', '单题 selected 简写仍应可用')

      const { job: customJob } = svc.inquire({ topic: 'bug948 single-custom' })
      const customSuspended = await svc.waitForQuiescent(customJob.jobId)
      assert.equal(customSuspended.status, 'suspended_waiting_caller')
      await svc.answer({
        jobId: customJob.jobId,
        action: 'reply_question',
        questionId: customSuspended.pendingQuestion!.questionId,
        custom: '只看国内市场',
      })
      const customDelivered = await svc.waitForQuiescent(customJob.jobId)
      assert.equal(customDelivered.status, 'delivered', '单题 custom 简写仍应可用')
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-966：normalizeQuestionItems 对重复 question id 去重（first-wins），唯一 id 顺序不变', () => {
    const normalized = normalizeQuestionItems([
      { id: 'research_type', question: 'first', options: [{ label: 'A' }] },
      { id: 'research_type', question: 'duplicate', options: [{ label: 'B' }] },
      { id: 'depth', question: 'depth' },
    ])
    assert.deepEqual(normalized.map(item => item.id), ['research_type', 'depth'])
    assert.equal(normalized[0]?.question, 'first')
    assert.equal(normalized[0]?.options?.[0]?.label, 'A')
    assert.equal(new Set(normalized.map(item => item.id)).size, normalized.length)

    const unique = normalizeQuestionItems([
      { id: 'research_type', question: 'q1' },
      { id: 'depth', question: 'q2' },
    ])
    assert.deepEqual(unique.map(item => item.id), ['research_type', 'depth'])

    const generated = normalizeQuestionItems([
      { id: 'q_2', question: 'explicit q_2' },
      { question: 'anonymous fallback' },
    ])
    assert.deepEqual(generated.map(item => item.id), ['q_2', 'q_3'])
  })

  // 负例留证 2026-12-22：BUG-1069 — normalizeQuestionItems 未 trim question.id 去重，
  // "research_type" 与 " research_type " 并存导致 reply_question 死锁。
  test('BUG-1069 normalizeQuestionItems：trim 后重复 question.id 归并去重', () => {
    const normalized = normalizeQuestionItems([
      { id: 'research_type', question: 'Q1', options: [{ label: 'a' }] },
      { id: ' research_type ', question: 'Q2', options: [{ label: 'b' }] },
    ])
    assert.deepEqual(normalized.map(item => item.id), ['research_type'])
    assert.equal(normalized[0]?.question, 'Q1')
  })

  test('BUG-964（service 守卫）：recommendedAnswers 全是 selected:[] 时 use_recommended 必拒 NO_RECOMMENDED_ANSWER', async () => {
    const root = makeTempDir()
    const runner: ResearchRunner = {
      async execute(ctx): Promise<RunnerOutcome> {
        if (!ctx.resume) {
          return {
            kind: 'suspended',
            autoReruns: 0,
            hitlLogDelta: [],
            pendingQuestion: {
              questionId: 'q-empty-recommendation',
              cardKind: 'hitl1_intake',
              askedAt: new Date().toISOString(),
              mustAskUser: false,
              questions: [
                { id: 'research_type', question: '研究类型' },
                { id: 'depth', question: '深度' },
              ],
              recommendedAnswers: [
                { id: 'research_type', selected: [] },
                { id: 'depth', selected: [] },
              ],
            },
          }
        }
        return { kind: 'failed', code: 'TEST_END', message: 'unused' }
      },
      async disposeAll() {},
    }
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'empty recommendations' })
      const suspended = await svc.waitForQuiescent(job.jobId)
      assert.equal(suspended.status, 'suspended_waiting_caller')
      await assert.rejects(
        () => svc.answer({ jobId: job.jobId, action: 'use_recommended', questionId: suspended.pendingQuestion!.questionId }),
        (error: unknown) => error instanceof ResearchServiceError && error.code === 'NO_RECOMMENDED_ANSWER',
      )
      assert.equal(svc.getStatus(job.jobId).status, 'suspended_waiting_caller', '被拒后仍保持挂起，不能已转 queued')
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-951：幂等指纹只绑定调用方字段——服务默认 hitlMode 变更后同 payload 仍去重，显式差异仍冲突', async () => {
    const root = makeTempDir()
    const payload = { topic: 'BUG-951 default hitlMode change', idempotencyKey: 'idem-bug-951' }
    const svc1 = new ResearchService({
      jobsRoot: root,
      runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
      defaultHitlMode: 'auto_all',
    })
    const first = svc1.inquire(payload)
    const jobId = first.job.jobId
    assert.equal(first.deduplicated, false)
    assert.equal(first.job.hitlMode, 'auto_all')
    await svc1.waitForQuiescent(jobId)
    await svc1.dispose()

    const svc2 = new ResearchService({
      jobsRoot: root,
      runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
      defaultHitlMode: 'interactive_bridge',
    })
    try {
      const retry = svc2.inquire(payload)
      assert.equal(retry.deduplicated, true, '缺省 hitlMode 的同 payload 在服务默认值变更后必须仍去重')
      assert.equal(retry.job.jobId, jobId)
      assert.equal(retry.job.hitlMode, 'auto_all', '既有 job 的 resolved hitlMode 不因新默认值漂移')

      const variants: readonly [string, Parameters<ResearchService['inquire']>[0]][] = [
        ['hitlMode', { ...payload, hitlMode: 'interactive_bridge' }],
        ['preferences', { ...payload, preferences: { depth: 'deep' } }],
        ['topic', { ...payload, topic: 'BUG-951 other topic' }],
        ['context', { ...payload, context: 'BUG-951 other context' }],
      ]
      for (const [label, variant] of variants) {
        assert.throws(
          () => svc2.inquire(variant),
          (err: unknown) => err instanceof ResearchServiceError && err.code === 'IDEMPOTENCY_CONFLICT',
          `同 key 不同 ${label} 必须抛 IDEMPOTENCY_CONFLICT`,
        )
      }
    } finally {
      await svc2.dispose()
    }

    // 兼容旧版把 resolved hitlMode 算进指纹的 job.json：旧指纹在默认值变更后仍可重试。
    const jobFile = join(root, jobId, 'job.json')
    const stored = JSON.parse(readFileSync(jobFile, 'utf8')) as Record<string, unknown>
    stored.requestFingerprint = createHash('sha256')
      .update(JSON.stringify({ context: '', hitlMode: 'auto_all', preferences: {}, topic: payload.topic }))
      .digest('hex')
    writeFileSync(jobFile, JSON.stringify(stored, null, 2))

    const svc3 = new ResearchService({
      jobsRoot: root,
      runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
      defaultHitlMode: 'auto_hitl1_only',
    })
    try {
      const legacyRetry = svc3.inquire(payload)
      assert.equal(legacyRetry.deduplicated, true, '旧版指纹（含 resolved hitlMode）在默认值变更后仍必须能去重')
      assert.equal(legacyRetry.job.jobId, jobId)
      assert.throws(
        () => svc3.inquire({ ...payload, hitlMode: 'interactive_bridge' }),
        (err: unknown) => err instanceof ResearchServiceError && err.code === 'IDEMPOTENCY_CONFLICT',
        '旧指纹兼容不得放行显式不同的 hitlMode',
      )
    } finally {
      await svc3.dispose()
    }
  })

  test('BUG-952：verified 三投影共用一个判据——delivered PASS + verified:false 时 status/report/list 全 false，正常 PASS 全 true', async () => {
    const root = makeTempDir()
    const runner: ResearchRunner = {
      async execute(ctx): Promise<RunnerOutcome> {
        const bundleDir = join(ctx.job.workspaceDir, 'drt_verified_projection')
        mkdirSync(join(bundleDir, 'final'), { recursive: true })
        mkdirSync(join(bundleDir, 'review'), { recursive: true })
        writeFileSync(join(bundleDir, 'final', 'v1.md'), '# Report\n\n## 结论\n\nverified body\n')
        writeFileSync(join(bundleDir, 'review.md'), '# Critic Review\n\nreadiness: PASS\n')
        writeFileSync(join(bundleDir, 'review', 'readiness.json'), JSON.stringify({
          version: 2,
          readiness: 'PASS',
          conditional: false,
          round: 1,
          at: new Date().toISOString(),
          counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
        }))
        return {
          kind: 'completed',
          finalText: 'done',
          autoReruns: 0,
          hitlLogDelta: [],
          report: {
            status: 'delivered',
            bundleSlug: 'drt_verified_projection',
            bundleDir,
            finalPath: join(bundleDir, 'final', 'v1.md'),
            readablePath: null,
            readinessPath: join(bundleDir, 'review', 'readiness.json'),
            readiness: 'PASS',
            verified: false,
            summary: 'verified body',
          },
        }
      },
      async disposeAll() {},
    }
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'BUG-952 verified projection' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')
      const statusView = svc.getStatusView(job.jobId)
      const reportView = svc.getReportView(job.jobId, { view: 'brief' })
      const listed = svc.listJobs({ limit: 10 }).jobs.find(item => item.jobId === job.jobId)
      assert.ok(listed !== undefined, 'listJobs 必须包含刚交付的 job')
      assert.equal(statusView.readiness, 'PASS')
      assert.equal(statusView.verified, false)
      assert.equal(reportView.verified, false)
      assert.equal(listed.verified, false, 'listJobs 不得用 readiness===PASS 绕过 report.verified')
    } finally {
      await svc.dispose()
    }

    const passSvc = new ResearchService({
      jobsRoot: makeTempDir(),
      runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
    })
    try {
      const { job } = passSvc.inquire({ topic: 'BUG-952 verified pass positive control' })
      const done = await passSvc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')
      const listed = passSvc.listJobs({ limit: 10 }).jobs.find(item => item.jobId === job.jobId)
      assert.ok(listed !== undefined)
      assert.equal(passSvc.getStatusView(job.jobId).verified, true)
      assert.equal(passSvc.getReportView(job.jobId, { view: 'brief' }).verified, true)
      assert.equal(listed.verified, true)
    } finally {
      await passSvc.dispose()
    }
  })

  test('BUG-955：onHitlEvent 与 outcome.hitlLogDelta 并集去重——live 存在时也不得整包丢弃 delta', async () => {
    const root = makeTempDir()
    type HitlEntry = JobRecord['hitlLog'][number]
    const entry = (detail: string): HitlEntry => ({
      at: new Date().toISOString(),
      cardKind: 'hitl1_intake',
      resolution: 'auto_replied',
      detail,
    })
    const report = {
      status: 'delivered' as const,
      bundleSlug: null,
      bundleDir: null,
      finalPath: null,
      readablePath: null,
      readinessPath: null,
      readiness: 'UNKNOWN' as const,
      summary: 'done',
      verified: false,
    }
    const runner: ResearchRunner = {
      async execute(ctx): Promise<RunnerOutcome> {
        const topic = ctx.job.topic
        if (topic === 'bug955 both') {
          const live = entry('live-one')
          ctx.onHitlEvent?.(live)
          return { kind: 'completed', finalText: 'done', autoReruns: 0, hitlLogDelta: [live, entry('delta-two')], report }
        }
        if (topic === 'bug955 cloned') {
          const live = entry('clone-live')
          ctx.onHitlEvent?.(live)
          return { kind: 'completed', finalText: 'done', autoReruns: 0, hitlLogDelta: [{ ...live }, entry('clone-delta')], report }
        }
        if (topic === 'bug955 live-only') {
          ctx.onHitlEvent?.(entry('live-only'))
          return { kind: 'completed', finalText: 'done', autoReruns: 0, hitlLogDelta: [], report }
        }
        if (topic === 'bug955 delta-only') {
          return { kind: 'completed', finalText: 'done', autoReruns: 0, hitlLogDelta: [entry('delta-only')], report }
        }
        return { kind: 'completed', finalText: 'done', autoReruns: 0, hitlLogDelta: [], report }
      },
      async disposeAll() {},
    }
    const svc = new ResearchService({ jobsRoot: root, runner })
    const detailsByTopic = new Map<string, string[]>()
    try {
      for (const topic of ['bug955 both', 'bug955 cloned', 'bug955 live-only', 'bug955 delta-only', 'bug955 empty']) {
        const { job } = svc.inquire({ topic })
        const done = await svc.waitForQuiescent(job.jobId)
        assert.equal(done.status, 'delivered')
        detailsByTopic.set(topic, done.hitlLog.map(item => item.detail ?? ''))
        assert.equal(
          svc.getStatusView(job.jobId).progress.hitlStepsCompleted,
          done.hitlLog.length,
          `${topic}: hitlStepsCompleted 必须与 hitlLog.length 一致`,
        )
      }
      assert.deepEqual(detailsByTopic.get('bug955 both'), ['live-one', 'delta-two'])
      assert.deepEqual(detailsByTopic.get('bug955 cloned'), ['clone-live', 'clone-delta'])
      assert.deepEqual(detailsByTopic.get('bug955 live-only'), ['live-only'])
      assert.deepEqual(detailsByTopic.get('bug955 delta-only'), ['delta-only'])
      assert.deepEqual(detailsByTopic.get('bug955 empty'), [])
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-949：分页 nextAction 保留 section/evidenceId，照它续读仍留在该节/同一证据卡', async () => {
    const root = makeTempDir()
    const body = [
      '# Report',
      '',
      '## Intro',
      '',
      'I'.repeat(400),
      '',
      '## LongSection',
      '',
      ...Array.from({ length: 40 }, (_, i) => `LONGSECTION_LINE_${i} ` + 'x'.repeat(20)),
      '',
      '## Tail',
      '',
      'TAIL_MARKER',
    ].join('\n')
    const runner = new FakeResearchRunner({ readinessSequence: ['PASS'], customReportBody: body })
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'BUG-949 nextAction continuation args' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')

      const fullSection = svc.getReportView(job.jobId, { view: 'full', section: 'LongSection', maxChars: 60_000 })
      const p1 = svc.getReportView(job.jobId, { view: 'full', section: 'LongSection', maxChars: 256 })
      assert.equal(p1.hasMore, true)
      assert.ok(p1.nextAction.includes('section="LongSection"'), `nextAction 必须保留 section：${p1.nextAction}`)
      assert.ok(p1.content.includes('section="LongSection"'), '正文尾注也必须保留 section')
      assert.ok(p1.nextOffset !== null)
      const p2 = svc.getReportView(job.jobId, {
        view: 'full',
        section: 'LongSection',
        offset: p1.nextOffset,
        maxChars: 256,
      })
      assert.equal(
        p2.content.slice(0, 20),
        fullSection.content.slice(p1.nextOffset, p1.nextOffset + 20),
        '照 nextAction 带 section 续读必须仍在该节',
      )

      const bundleDir = done.report!.bundleDir!
      const evidenceText = '# Big Evidence\n\n' + 'EVIDENCE_BODY_'.repeat(200) + '\n'
      writeFileSync(join(bundleDir, 'evidence', 'e1.md'), evidenceText)
      const e1 = svc.getReportView(job.jobId, {
        view: 'artifact',
        artifact: 'evidence',
        evidenceId: 'e1',
        maxChars: 256,
      })
      assert.equal(e1.hasMore, true)
      assert.ok(e1.nextAction.includes('evidenceId="e1"'), `nextAction 必须保留 evidenceId：${e1.nextAction}`)
      assert.ok(e1.content.includes('evidenceId="e1"'), '正文尾注也必须保留 evidenceId')
      assert.ok(e1.nextOffset !== null)
      const e2 = svc.getReportView(job.jobId, {
        view: 'artifact',
        artifact: 'evidence',
        evidenceId: 'e1',
        offset: e1.nextOffset,
        maxChars: 256,
      })
      assert.equal(
        e2.content.slice(0, 20),
        evidenceText.slice(e1.nextOffset, e1.nextOffset + 20),
        '照 nextAction 带 evidenceId 续读必须成功且在同一张证据卡',
      )
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-956：0 字节 readable-vN 不再遮蔽审计终稿；非空 reader 仍首选；全空报 ARTIFACT_NOT_FOUND', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'BUG-956 empty reader fallback' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')
      const bundleDir = done.report!.bundleDir!
      const auditFile = join(bundleDir, 'final', 'v1.md')
      const readerFile = join(bundleDir, 'final', 'readable-v1.md')
      writeFileSync(auditFile, '# Audit\n\n## 结论\n\nAUDIT_ONLY_MARKER\n')
      writeFileSync(readerFile, '')

      const fallback = svc.getReportView(job.jobId, { view: 'full' })
      assert.ok(fallback.totalChars > 0, '空 reader 不得把默认 report 变成 0 字')
      assert.ok(fallback.content.includes('AUDIT_ONLY_MARKER'), '空 reader 必须回退 audit 正文')

      writeFileSync(readerFile, '# Reader\n\n## 结论\n\nREADER_ONLY_MARKER\n')
      const preferred = svc.getReportView(job.jobId, { view: 'full' })
      assert.ok(preferred.content.includes('READER_ONLY_MARKER'), '非空 reader 仍须首选')
      assert.equal(preferred.content.includes('AUDIT_ONLY_MARKER'), false)

      writeFileSync(auditFile, '')
      writeFileSync(readerFile, '')
      writeFileSync(join(bundleDir, 'final.md'), '')
      assert.throws(
        () => svc.getReportView(job.jobId, { view: 'full' }),
        (err: unknown) => err instanceof ResearchServiceError && err.code === 'ARTIFACT_NOT_FOUND',
        '全空/无 final 时必须 ARTIFACT_NOT_FOUND，不得虚构内容',
      )
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-958：分页切片落在代理对中间时回退到 code point 边界，每页合法且可无损拼回', () => {
    const full = 'a' + '😀'.repeat(500)
    const paginate = (offset: number) => paginateArtifactText({
      fullText: full,
      offset,
      maxChars: 256,
      jobId: 'drj_bug958',
      view: 'full',
      artifact: 'readable',
      resourceUri: 'deep-research://jobs/drj_bug958/report',
    })

    let cursor = 0
    let reassembled = ''
    let pages = 0
    for (; pages < 500; pages += 1) {
      const page = paginate(cursor)
      const slice = page.hasMore ? page.content.slice(0, page.returnedChars) : page.content
      assert.equal(/[\uD800-\uDBFF]$/.test(slice), false, `第 ${pages + 1} 页不得以孤立高代理结尾`)
      assert.equal(/^[\uDC00-\uDFFF]/.test(slice), false, `第 ${pages + 1} 页不得以孤立低代理开头`)
      assert.equal(Buffer.from(slice, 'utf8').toString('utf8').includes('\uFFFD'), false, '每页 UTF-8 化不得出现 U+FFFD')
      reassembled += slice
      if (!page.hasMore) break
      assert.ok(page.nextOffset !== null && page.nextOffset > cursor, 'nextOffset 必须严格单调前进')
      cursor = page.nextOffset
    }
    assert.ok(pages < 500, '分页必须有限步收敛')
    assert.equal(reassembled, full, '逐页拼接必须无损等于原文')

    // 调用方给到代理对中间的 offset：起始也必须推进到 code point 边界
    const mid = paginate(2)
    const midSlice = mid.content.slice(0, mid.returnedChars)
    assert.equal(/^[\uDC00-\uDFFF]/.test(midSlice), false, '中间 offset 不得产出以孤立低代理开头的页')
    assert.ok(mid.offset >= 3, '中间 offset 必须推进到 code point 边界')

    // 无 emoji 的普通文本：不丢字、不多退
    const plain = 'x'.repeat(500)
    const plainPage = paginateArtifactText({
      fullText: plain,
      offset: 0,
      maxChars: 256,
      jobId: 'drj_bug958',
      view: 'full',
      artifact: 'readable',
      resourceUri: 'deep-research://jobs/drj_bug958/report',
    })
    assert.equal(plainPage.content.slice(0, plainPage.returnedChars), plain.slice(0, plainPage.returnedChars))
    assert.ok(plainPage.returnedChars > 0 && plainPage.hasMore)
  })

  test('BUG-959：review/verdicts-rN.json 读不动时 verdictsState=unreadable 且不回退旧根 verdicts.json', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'BUG-959 unreadable verdicts' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')
      const bundleDir = done.report!.bundleDir!
      const slug = done.report!.bundleSlug ?? null
      writeFileSync(join(bundleDir, 'review', 'claims.json'), JSON.stringify({
        claims: [
          { id: 'c1', text: 'claim one', critical: true },
          { id: 'c2', text: 'claim two' },
        ],
      }))
      writeFileSync(join(bundleDir, 'verdicts.json'), JSON.stringify({
        version: 1,
        verdicts: [
          { claim_id: 'c1', verdict: 'supported' },
          { claim_id: 'c2', verdict: 'supported' },
        ],
      }))
      const r2 = join(bundleDir, 'review', 'verdicts-r2.json')
      writeFileSync(r2, JSON.stringify({
        version: 1,
        round: 2,
        verdicts: [{ claim_id: 'c1', verdict: 'unsupported' }],
      }))
      chmodSync(r2, 0o000)

      const inspect = () => inspectBundleState(done.workspaceDir, { preferredSlug: slug, delivered: true })
      const unreadable = inspect()
      assert.equal(unreadable.claimsSummary?.verdictsState, 'unreadable', '最新轮不可读必须保持 unreadable')
      assert.equal(unreadable.claimsSummary?.counts.supported, 0, '不得用旧根 verdicts 的 supported 冒充')
      assert.equal(unreadable.claimsSummary?.counts.unverified, 2)

      // 正常 r1/r2 合并（高轮覆盖）仍绿
      chmodSync(r2, 0o600)
      const r1 = join(bundleDir, 'review', 'verdicts-r1.json')
      writeFileSync(r1, JSON.stringify({
        version: 1,
        round: 1,
        verdicts: [
          { claim_id: 'c1', verdict: 'supported' },
          { claim_id: 'c2', verdict: 'supported' },
        ],
      }))
      const merged = inspect()
      assert.equal(merged.claimsSummary?.verdictsState, 'ok')
      assert.equal(merged.claimsSummary?.counts.supported, 1)
      assert.equal(merged.claimsSummary?.counts.unsupported, 1)

      // 真 absent 时才回退根 verdicts.json（旧契约）
      rmSync(r1)
      rmSync(r2)
      const legacy = inspect()
      assert.equal(legacy.claimsSummary?.verdictsState, 'ok')
      assert.equal(legacy.claimsSummary?.counts.supported, 2)
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-960：partial_unverified 横幅在 findings/review/evidence 资源上与 tool 视图一致（delivered 负控无横幅）', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ readinessSequence: ['FAIL', 'FAIL', 'FAIL'] })
    const svc = new ResearchService({ jobsRoot: root, runner, defaultMaxAutoReruns: 1 })
    const harness = await createMcpHarness(svc)
    try {
      const { job } = svc.inquire({ topic: 'BUG-960 partial resource banner' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'partial_unverified')

      for (const artifact of ['findings', 'review'] as const) {
        const text = await readMcpResource(harness, `deep-research://jobs/${job.jobId}/${artifact}`)
        assert.ok(text.startsWith(PARTIAL_UNVERIFIED_BANNER), `${artifact} resource 必须以 UNVERIFIED 横幅开头`)
        assert.equal(text.split(PARTIAL_UNVERIFIED_BANNER).length - 1, 1, `${artifact} resource 横幅不得重复`)
        const toolView = svc.getReportView(job.jobId, { view: 'artifact', artifact })
        assert.ok(toolView.content.startsWith(PARTIAL_UNVERIFIED_BANNER))
      }
      const evidenceText = await readMcpResource(harness, `deep-research://jobs/${job.jobId}/evidence/e1`)
      assert.ok(evidenceText.startsWith(PARTIAL_UNVERIFIED_BANNER), 'evidence resource 必须以 UNVERIFIED 横幅开头')
      assert.equal(evidenceText.split(PARTIAL_UNVERIFIED_BANNER).length - 1, 1)
      const reportText = await readMcpResource(harness, `deep-research://jobs/${job.jobId}/report`)
      assert.ok(reportText.startsWith(PARTIAL_UNVERIFIED_BANNER))
      assert.equal(reportText.split(PARTIAL_UNVERIFIED_BANNER).length - 1, 1, 'readable resource 横幅不得重复')

      // 负控：delivered job 的任何资源都不带 banner
      const passSvc = new ResearchService({
        jobsRoot: makeTempDir(),
        runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
      })
      const passHarness = await createMcpHarness(passSvc)
      try {
        const { job: passJob } = passSvc.inquire({ topic: 'BUG-960 delivered negative control' })
        const passDone = await passSvc.waitForQuiescent(passJob.jobId)
        assert.equal(passDone.status, 'delivered')
        for (const uri of [
          `deep-research://jobs/${passJob.jobId}/findings`,
          `deep-research://jobs/${passJob.jobId}/review`,
          `deep-research://jobs/${passJob.jobId}/evidence/e1`,
          `deep-research://jobs/${passJob.jobId}/report`,
        ]) {
          const text = await readMcpResource(passHarness, uri)
          assert.equal(text.startsWith(PARTIAL_UNVERIFIED_BANNER), false, `${uri} delivered 不得带 UNVERIFIED 横幅`)
        }
      } finally {
        await passHarness.close()
        await passSvc.dispose()
      }
    } finally {
      await harness.close()
      await svc.dispose()
    }
  })

  test('BUG-961：unicode 证据卡按 canonical isEvidenceCardName 枚举且可读；穿越/symlink/hardlink 仍拒', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'BUG-961 unicode evidence name' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')
      const bundleDir = done.report!.bundleDir!
      const card = [
        '---',
        'source_url: https://example.org/unicode',
        'retrieved_at: 2026-12-22T00:00:00Z',
        'quality: A',
        'found_by: scout-1',
        'supports: [T1]',
        'lens: official',
        'source_tier: primary',
        'publisher: example.org',
        '---',
        '# 证据一',
        '',
        'UNICODE_EVIDENCE_MARKER',
        '',
      ].join('\n')
      writeFileSync(join(bundleDir, 'evidence', '证据一.md'), card)

      const inspected = inspectBundleState(done.workspaceDir, {
        preferredSlug: done.report!.bundleSlug ?? null,
        delivered: true,
      })
      assert.ok(inspected.evidenceFilenames.includes('证据一.md'), 'unicode 证据卡必须被枚举')
      assert.equal(inspected.evidenceCount, 2, 'evidenceCount 必须计入 unicode 证据卡')

      const listed = svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence_list' })
      assert.ok(listed.content.includes('证据一'), 'evidence_list 必须列出 unicode 证据卡')
      const unicodeCard = svc.getReportView(job.jobId, {
        view: 'artifact',
        artifact: 'evidence',
        evidenceId: '证据一',
      })
      assert.ok(unicodeCard.content.includes('UNICODE_EVIDENCE_MARKER'), 'unicode 证据卡必须可读')
      const asciiCard = svc.getReportView(job.jobId, {
        view: 'artifact',
        artifact: 'evidence',
        evidenceId: 'e1',
      })
      assert.ok(asciiCard.content.includes('Primary Evidence 1'), 'e1 既有正常证据卡仍可读')

      for (const bad of ['../question', 'e1.', '_failed', '']) {
        assert.throws(
          () => svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence', evidenceId: bad }),
          (err: unknown) => err instanceof ResearchServiceError && (err.code === 'INVALID_EVIDENCE_ID' || err.code === 'MISSING_EVIDENCE_ID'),
          `非法 evidenceId ${JSON.stringify(bad)} 必须被拒`,
        )
      }
      const outsideSecret = join(root, 'outside-secret.txt')
      writeFileSync(outsideSecret, 'TOP_SECRET_CREDENTIAL')
      symlinkSync(outsideSecret, join(bundleDir, 'evidence', '证据链接.md'))
      assert.throws(
        () => svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence', evidenceId: '证据链接' }),
        (err: unknown) => err instanceof ResearchServiceError && err.code === 'SYMLINK_BLOCKED',
      )
      linkSync(outsideSecret, join(bundleDir, 'evidence', '证据硬链.md'))
      assert.throws(
        () => svc.getReportView(job.jobId, { view: 'artifact', artifact: 'evidence', evidenceId: '证据硬链' }),
        (err: unknown) => err instanceof ResearchServiceError && err.code === 'HARDLINK_BLOCKED',
      )
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-982：artifact="final" 的 resourceUri 指向独立 /final 资源，读回与 content 相同文本', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const svc = new ResearchService({ jobsRoot: root, runner })
    const harness = await createMcpHarness(svc)
    try {
      const { job } = svc.inquire({ topic: 'BUG-982 final resource identity' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')
      const bundleDir = done.report!.bundleDir!
      writeFileSync(join(bundleDir, 'final', 'v1.md'), '# Audit Final\n\nAUDIT_FINAL_MARKER\n')
      writeFileSync(join(bundleDir, 'final', 'readable-v1.md'), '# Reader\n\nREADER_MARKER\n')

      const finalView = svc.getReportView(job.jobId, { view: 'artifact', artifact: 'final' })
      assert.ok(finalView.content.includes('AUDIT_FINAL_MARKER'))
      assert.equal(finalView.resourceUri, `deep-research://jobs/${job.jobId}/final`)
      const finalResource = await readMcpResource(harness, finalView.resourceUri)
      assert.equal(finalResource, finalView.content, 'final resource 必须返回与 content 相同的字节')

      const readableView = svc.getReportView(job.jobId, { view: 'full' })
      assert.ok(readableView.content.includes('READER_MARKER'))
      assert.equal(readableView.resourceUri, `deep-research://jobs/${job.jobId}/report`)
      const reportResource = await readMcpResource(harness, readableView.resourceUri)
      assert.equal(reportResource, readableView.content, 'readable 仍走 /report 且同字节')

      const toolRes = await callMcpTool(harness, 'research_report', {
        jobId: job.jobId,
        view: 'artifact',
        artifact: 'final',
      })
      assert.notEqual(toolRes.isError, true)
      const link = toolRes.content?.find(block => block.type === 'resource_link')
      assert.ok(link !== undefined, 'research_report 必须返回 resource_link')
      assert.equal(link.uri, finalView.resourceUri)
      assert.equal(link.mimeType, 'text/markdown')
      assert.ok(link.name?.includes('final'))
    } finally {
      await harness.close()
      await svc.dispose()
    }
  })

  test('BUG-983：maxChars 预算包含截断尾注——content.length ≤ maxChars，分页仍无损拼回', async () => {
    const root = makeTempDir()
    const body = [
      '# Report',
      '',
      '## 结论',
      '',
      '结论正文：' + '甲'.repeat(300),
      '',
      '## 详述',
      '',
      ...Array.from({ length: 30 }, (_, i) => `LINE_${i} ` + 'x'.repeat(40)),
    ].join('\n')
    const runner = new FakeResearchRunner({ readinessSequence: ['PASS'], customReportBody: body })
    const svc = new ResearchService({ jobsRoot: root, runner })
    try {
      const { job } = svc.inquire({ topic: 'BUG-983 maxChars budget' })
      await svc.waitForQuiescent(job.jobId)

      for (const maxChars of [256, 512, 1024, 4096]) {
        const view = svc.getReportView(job.jobId, { view: 'full', maxChars })
        assert.ok(
          view.content.length <= maxChars,
          `maxChars=${maxChars} 时 content.length=${view.content.length} 必须 ≤ 上限`,
        )
        assert.equal(view.hasMore, view.nextOffset !== null)
        assert.ok(view.returnedChars <= view.content.length)
      }

      let cursor = 0
      let reassembled = ''
      let pages = 0
      for (; pages < 500; pages += 1) {
        const page = svc.getReportView(job.jobId, { view: 'full', offset: cursor, maxChars: 256 })
        assert.ok(page.content.length <= 256, '每页 content（含尾注）不得超过 maxChars')
        reassembled += page.hasMore ? page.content.slice(0, page.returnedChars) : page.content
        if (!page.hasMore) break
        assert.ok(page.nextOffset !== null && page.nextOffset > cursor)
        cursor = page.nextOffset
      }
      assert.ok(pages < 500, '分页必须有限步收敛')
      assert.equal(reassembled, body, '预算尾注后 offset 分页仍必须无损拼回全文')

      const sectionView = svc.getReportView(job.jobId, { view: 'full', section: '结论', maxChars: 256 })
      assert.ok(sectionView.content.length <= 256, '带 section 的尾注同样必须落在 maxChars 预算内')
    } finally {
      await svc.dispose()
    }
  })

  test('BUG-984：终态 job 的 research_answer(abort) 说明 already terminal，不再称 resumed；运行中 abort 仍 clean', async () => {
    const root = makeTempDir()
    const runner = new FakeResearchRunner((job) => {
      if (job.topic.includes('failed')) return { failWith: { code: 'TEST_FAIL', message: 'boom' } }
      if (job.topic.includes('partial')) return { readinessSequence: ['FAIL', 'FAIL', 'FAIL'] }
      return { readinessSequence: ['PASS'] }
    })
    const svc = new ResearchService({ jobsRoot: root, runner, defaultMaxAutoReruns: 1 })
    const harness = await createMcpHarness(svc)
    try {
      for (const [topic, expected] of [
        ['BUG-984 delivered', 'delivered'],
        ['BUG-984 partial', 'partial_unverified'],
        ['BUG-984 failed', 'failed'],
      ] as const) {
        const { job } = svc.inquire({ topic })
        const done = await svc.waitForQuiescent(job.jobId)
        assert.equal(done.status, expected)
        const res = await callMcpTool(harness, 'research_answer', { jobId: job.jobId, action: 'abort' })
        assert.notEqual(res.isError, true)
        assert.equal(res.structuredContent?.status, expected)
        const nextActionValue = res.structuredContent?.nextAction
        const nextAction = typeof nextActionValue === 'string' ? nextActionValue : ''
        assert.equal(nextAction.includes('resumed'), false, `${expected} abort 不得声称 resumed：${nextAction}`)
        assert.ok(
          nextAction.includes('no-op') || nextAction.includes('already'),
          `${expected} abort 必须说明已是终态：${nextAction}`,
        )
      }

      const slowSvc = new ResearchService({
        jobsRoot: makeTempDir(),
        runner: new FakeResearchRunner({ stepDelayMs: 5_000, readinessSequence: ['PASS'] }),
      })
      const slowHarness = await createMcpHarness(slowSvc)
      try {
        const slowJob = slowSvc.inquire({ topic: 'BUG-984 running abort' }).job
        await waitForCondition(() => slowSvc.getStatus(slowJob.jobId).status === 'running', 'slowJob running')
        const res = await callMcpTool(slowHarness, 'research_answer', { jobId: slowJob.jobId, action: 'abort' })
        assert.equal(res.structuredContent?.status, 'aborted')
        assert.equal(res.structuredContent?.nextAction, 'Job aborted cleanly.')
      } finally {
        await slowHarness.close()
        await slowSvc.dispose()
      }
    } finally {
      await harness.close()
      await svc.dispose()
    }
  })

  test('BUG-985：runner 失败的 research_status error.message 不泄漏宿主绝对路径，code/说明仍可读', async () => {
    const root = makeTempDir()
    const hostLeak = ['', 'Users', 'bowhead', 'private-pack-source-does-not-exist'].join('/')
    const runner: ResearchRunner = {
      async execute(): Promise<RunnerOutcome> {
        throw new Error(`deep-research-pack source does not exist: ${hostLeak}`)
      },
      async disposeAll() {},
    }
    const svc = new ResearchService({ jobsRoot: root, runner })
    const harness = await createMcpHarness(svc)
    try {
      const { job } = svc.inquire({ topic: 'BUG-985 status error path leak' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'failed')

      const statusView = svc.getStatusView(job.jobId)
      assert.equal(statusView.error?.code, 'RUNNER_UNCAUGHT_ERROR')
      assert.equal(statusView.error?.message.includes('/Users/'), false, 'status 视图 error.message 不得含 /Users 路径')
      assert.equal(statusView.error?.message.includes(root), false, 'status 视图 error.message 不得含 jobsRoot')
      assert.ok(statusView.error?.message.includes('source does not exist'), '正常错误说明仍可读')

      const res = await callMcpTool(harness, 'research_status', { jobId: job.jobId, waitSeconds: 0 })
      assert.notEqual(res.isError, true)
      const error = (res.structuredContent?.error ?? {}) as McpErrorStructured
      assert.equal(error.code, 'RUNNER_UNCAUGHT_ERROR')
      assert.equal(String(error.message).includes('/Users/'), false, 'research_status 输出不得含 /Users 绝对路径')
      assert.equal(String(error.message).includes(root), false, 'research_status 输出不得含 jobsRoot')
      assert.ok(String(error.message).includes('source does not exist'), '正常 error message 仍可读')

      assert.equal(
        sanitizePublicError(`deep-research-pack source does not exist: ${hostLeak}`).includes('/Users/'),
        false,
        'sanitizePublicError 必须对宿主绝对路径脱敏',
      )
    } finally {
      await harness.close()
      await svc.dispose()
    }
  })

  // 负例留证 2026-12-22：BUG-1068 — Unicode/空格/#/?/% 证据 ID 未做 URI 编解码导致 resources/read 404。
  test('BUG-1068 MCP evidence_list & resources/read：Unicode/空格/#/?/% 证据 ID 无损 URI 往返', async () => {
    const root = makeTempDir()
    const cardName = '报告 #1 (100%)'
    const svc = new ResearchService({
      jobsRoot: root,
      runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
    })
    const harness = await createMcpHarness(svc)
    try {
      const { job } = svc.inquire({ topic: 'BUG-1068 unicode evidence uri' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')
      assert.ok(done.report?.bundleDir)
      const evDir = join(done.report.bundleDir, 'evidence')
      mkdirSync(evDir, { recursive: true })
      writeFileSync(join(evDir, `${cardName}.md`), '---\nsource_url: https://example.com\n---\n# 中文卡片正文\n')
      const list = svc.readJobArtifactRaw(job.jobId, 'evidence_list')
      const parsed = JSON.parse(list.text) as EvidenceListJson
      const item = parsed.items.find(i => i.evidenceId === cardName)
      assert.ok(item !== undefined, 'evidence_list 应包含中文/#/% 卡片')
      assert.ok(item.resourceUri.includes(encodeURIComponent(cardName)), `resourceUri 必须 percent-encode：${item.resourceUri}`)
      const text = await readMcpResource(harness, item.resourceUri)
      assert.match(text, /中文卡片正文/, 'resources/read 必须无损往返读回原文')
    } finally {
      await harness.close()
      await svc.dispose()
    }
  })

  // 负例留证 2026-12-22：BUG-1072 — running/failed/aborted 态直读 /report 或 /final 绕过 REPORT_NOT_READY 门。
  test('BUG-1072 MCP resources/read：running 态 /report 与 /final 必须拒读（与 research_report 同源）', async () => {
    const root = makeTempDir()
    const svc = new ResearchService({
      jobsRoot: root,
      runner: new FakeResearchRunner({ stepDelayMs: 5_000, readinessSequence: ['PASS'] }),
    })
    const harness = await createMcpHarness(svc)
    try {
      const { job } = svc.inquire({ topic: 'BUG-1072 resource report gate' })
      await assert.rejects(
        () => readMcpResource(harness, `deep-research://jobs/${job.jobId}/report`),
        /REPORT_NOT_READY|not available|not ready/i,
      )
      await assert.rejects(
        () => readMcpResource(harness, `deep-research://jobs/${job.jobId}/final`),
        /REPORT_NOT_READY|not available|not ready/i,
      )
    } finally {
      await harness.close()
      await svc.dispose()
    }
  })

  // 负例留证 2026-12-22：BUG-1073 — StdioMcpClient 遇非 JSON/null 崩进程、子进程退出挂死 30s、缺 stdin error 监听。
  test('BUG-1073 StdioMcpClient：噪声/null 不崩溃，子进程退出立即 reject 且不挂满超时', async () => {
    const { EventEmitter } = await import('node:events')
    const { StdioMcpClient } = await import('../../src/stdio-client.ts')
    const fakeChild = Object.assign(new EventEmitter(), {
      pid: 999999,
      kill: () => true,
      stdout: Object.assign(new EventEmitter(), { setEncoding() {} }),
      stderr: Object.assign(new EventEmitter(), { setEncoding() {} }),
      stdin: Object.assign(new EventEmitter(), { destroyed: false, write() {}, end() {} }),
    })
    const client = new StdioMcpClient(fakeChild)
    assert.doesNotThrow(() => {
      fakeChild.stdout.emit('data', 'not-json\nnull\n[]\n{"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n')
    }, '非 JSON / null / 数组行不得抛未捕获异常')
    const p = client.rpc('tools/list', {}, 15_000)
    const start = Date.now()
    fakeChild.emit('exit', 1, null)
    await assert.rejects(p, /exited|closed|terminated/i)
    assert.ok(Date.now() - start < 5_000, '子进程退出后 pending RPC 必须主动 reject 而非等待 5s 超时')
  })

  // 负例留证 2026-12-22：BUG-1074 — getReportView 混用实时磁盘 readinessDetails 与持久化 verified 自相矛盾。
  test('BUG-1074 getReportView & getStatusView：交付后篡改盘上 readiness.json 时三字段保持同源一致', async () => {
    const root = makeTempDir()
    const svc = new ResearchService({
      jobsRoot: root,
      runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
    })
    try {
      const { job } = svc.inquire({ topic: 'BUG-1074 readiness snapshot parity' })
      const done = await svc.waitForQuiescent(job.jobId)
      assert.equal(done.status, 'delivered')
      assert.ok(done.report?.readinessPath)
      writeFileSync(done.report.readinessPath, '{CORRUPT')
      const status = svc.getStatusView(job.jobId)
      const report = svc.getReportView(job.jobId, { view: 'brief' })
      assert.equal(report.verified, status.verified)
      assert.equal(report.readiness, status.readiness)
      assert.equal(report.readinessDetails.status, status.readinessDetails?.status, 'BUG-1074：两视图 readinessDetails 必须同源')
    } finally {
      await svc.dispose()
    }
  })

  // 负例留证 2026-12-22：BUG-1075 — waitForStatusChange 每 waiter 100ms 同步全盘扫描放大 FS DoS。
  test('BUG-1075 waitForStatusChange：并发 waiter 共享低频轮询而非每 waiter 10Hz 同步全盘扫描', async () => {
    const { readFileSync: readSrc } = await import('node:fs')
    const { fileURLToPath } = await import('node:url')
    const src = readSrc(fileURLToPath(new URL('../../src/service.ts', import.meta.url)), 'utf8')
    assert.doesNotMatch(src, /const viewPollTimer = setInterval\([\s\S]*?,\s*100\)/, 'BUG-1075：不得每 waiter 10Hz 轮询 inspectBundleState')
    assert.doesNotMatch(src, /sharedPollTimers/, 'Wave F3b：service.ts 已移除 1s sharedPollTimers 轮询，改由 StatusWaiterHub 事件驱动 + stat 脏哨兵')
  })

  test('Wave F3b-1：StatusWaiterHub 空闲 600ms 零次触发 onDiskCheck；文件变更即时触发并完整释放', async () => {
    const { StatusWaiterHub } = await import('../../src/jobs/index.ts')
    const ws = makeTempDir()
    const reviewDir = join(ws, 'drt_x', 'review')
    mkdirSync(reviewDir, { recursive: true })
    const hub = new StatusWaiterHub()
    let checks = 0
    const release = hub.register({
      jobId: 'drj_f3b_wait',
      workspaceDir: ws,
      getPreferredSlug: () => 'x',
      onChange: () => {},
      onDiskCheck: () => { checks += 1 },
      onDispose: () => {},
    })
    try {
      await new Promise((r) => { setTimeout(r, 600) })
      assert.equal(checks, 0, '无盘面变更时 stat-only 哨兵不得触发全盘 inspectBundleState')
      const t0 = Date.now()
      writeFileSync(join(reviewDir, 'readiness.json'), '{"version":2}\n')
      await waitForCondition(() => checks > 0, 'stat-only sentinel detects write', 10_000)
      assert.ok(Date.now() - t0 < 5_000, '文件写入后必须主动唤醒（不得等超时）')
    } finally {
      release()
      hub.disposeAll()
    }
    assert.equal(hub.changeListeners.size, 0, '释放后监听表必须清空')
  }, 60_000)

  // 负例留证 2026-12-22：BUG-1076 — sanitizeHostPaths 泄漏 file:///、UNC 与含空格 Windows 绝对路径。
  test('BUG-1076 sanitizeHostPaths：脱敏 file:///、UNC 与含空格绝对路径且不误伤 https URL', () => {
    const fileUri = `file://${['', 'Users', 'alice', 'secret', 'job.json'].join('/')}`
    assert.equal(sanitizeHostPaths(`Failed loading ${fileUri}`).includes('alice'), false)
    assert.equal(sanitizeHostPaths('Open \\\\server\\share\\secret.txt failed').includes('share'), false)
    assert.equal(sanitizeHostPaths('Open C:\\Program Files\\app\\secret.txt failed').includes('secret.txt'), false)
    assert.ok(sanitizeHostPaths('See https://example.com/docs for details').includes('https://example.com/docs'))
  })

  // 负例留证 2026-12-22：BUG-1077 — loadPersistedJobs 轻信 job.json 的 jobId 与 workspaceDir。
  test('BUG-1077 loadPersistedJobs：跳过 jobId 与目录名不符或 workspaceDir 越界的损坏记录', async () => {
    const root = makeTempDir()
    const victimDir = join(root, 'drj_bbbbbbbb')
    const evilDir = join(root, 'drj_aaaaaaaa')
    mkdirSync(victimDir, { recursive: true })
    mkdirSync(evilDir, { recursive: true })
    const nowIso = new Date().toISOString()
    writeFileSync(join(victimDir, 'job.json'), JSON.stringify({
      jobId: 'drj_bbbbbbbb',
      topic: 'Real victim',
      status: 'delivered',
      hitlMode: 'auto_all',
      autoReruns: 0,
      maxAutoReruns: 1,
      preferences: {},
      workspaceDir: join(victimDir, 'ws'),
      createdAt: nowIso,
      updatedAt: nowIso,
      hitlLog: [],
    }))
    // 篡改 drj_aaaaaaaa/job.json 声称自己是 drj_bbbbbbbb 并指向 /etc
    writeFileSync(join(evilDir, 'job.json'), JSON.stringify({
      jobId: 'drj_bbbbbbbb',
      topic: 'Spoofed evil',
      status: 'failed',
      hitlMode: 'auto_all',
      autoReruns: 0,
      maxAutoReruns: 1,
      preferences: {},
      workspaceDir: '/etc',
      createdAt: nowIso,
      updatedAt: nowIso,
      hitlLog: [],
    }))
    const svc = new ResearchService({ jobsRoot: root, runner: new FakeResearchRunner() })
    try {
      const victim = svc.getStatusView('drj_bbbbbbbb')
      assert.equal(victim.topic, 'Real victim', 'BUG-1077：篡改的 sibling job.json 不得覆写 drj_bbbbbbbb')
    } finally {
      await svc.dispose()
    }
  })
})

// 负例留证 2026-12-23：BUG-1083 — abortJob 与 reply_question 竞态下，旧任务 abort 不得覆写已 resume 的新一代 running 任务。
test('BUG-1083 abortJob vs reply_question 竞态：旧代 abort 不得把新代 running 覆盖为 aborted 或漏 abort 新 controller', async () => {
  const root = makeTempDir()
  let callNum = 0
  let releaseTask1!: () => void
  let task1Ready!: () => void
  const task1Started = new Promise<void>((res) => { task1Ready = res })
  const task1Gate = new Promise<void>((res) => { releaseTask1 = res })
  let task2Signal: AbortSignal | undefined
  let releaseTask2!: () => void
  const task2Gate = new Promise<void>((res) => { releaseTask2 = res })

  const raceRunner: ResearchRunner = {
    async execute(ctx) {
      callNum += 1
      if (callNum === 1) {
        task1Ready()
        await task1Gate
        return {
          kind: 'suspended',
          pendingQuestion: {
            questionId: 'q_race_1',
            cardKind: 'clarification',
            questions: [{ id: 'scope', question: 'Which scope?', options: [{ label: 'Global' }, { label: 'US' }] }],
            recommendedAnswers: [],
            mustAskUser: true,
            askedAt: new Date().toISOString(),
          },
          autoReruns: 0,
          hitlLogDelta: [],
        }
      }
      task2Signal = ctx.signal
      await task2Gate
      return { kind: 'aborted', reason: 'test_done' }
    },
    async disposeAll() {},
  }

  const svc = new ResearchService({ jobsRoot: root, runner: raceRunner, maxConcurrentJobs: 2 })
  try {
    const { job } = svc.inquire({ topic: 'Race test' })
    await task1Started
    const abortPromise = svc.answer({ jobId: job.jobId, action: 'abort', reason: 'race' })
    // 监听 suspended 状态落盘瞬间立即发起 reply_question，验证 abort 期间不再泄漏 suspended 窗口或遗留孤儿 worker
    const resumePromise = (async () => {
      for (let i = 0; i < 400; i += 1) {
        const view = svc.getStatusView(job.jobId)
        if (view.status === 'suspended_waiting_caller') {
          return svc.answer({
            jobId: job.jobId,
            action: 'reply_question',
            questionId: 'q_race_1',
            answers: [{ id: 'scope', selected: ['Global'] }],
          })
        }
        if (view.status === 'aborted') return null
        await Promise.resolve()
      }
      return null
    })()
    releaseTask1()
    const resumed = await resumePromise
    const abortedRes = await abortPromise
    assert.equal(abortedRes.status, 'aborted')
    if (resumed !== null) {
      assert.equal(task2Signal?.aborted, true, 'BUG-1083：状态被写成 aborted 时 task2Signal 必须已 abort，不得遗留孤儿 worker')
    } else {
      assert.equal(callNum, 1, 'BUG-1083：abort 赢得竞态后不得再启动第二代 worker')
    }
  } finally {
    releaseTask2()
    await svc.dispose()
  }
})

// 负例留证 2026-12-23：BUG-1108 — MCP artifacts/service 与 domain 跨面一致（summary 与 preferred 同源、final/ symlink 过滤、evidence symlink 报 unreadable）。
test('BUG-1108 inspectBundleState：summary 绑定 preferred、final/ 过滤 symlink/空文件、evidence symlink 不报 ok', () => {
  const root = makeTempDir()
  const bundleDir = join(root, 'drt_1108')
  mkdirSync(join(bundleDir, 'final'), { recursive: true })
  writeFileSync(join(bundleDir, 'question.md'), '# Q\ntest\n')
  writeFileSync(join(bundleDir, 'final', 'v2.md'), '# Final V2\n\n## Executive Summary\nV2-FRESH-SUMMARY\n')
  writeFileSync(join(bundleDir, 'final', 'readable.md'), '# Stale Readable\n\n## Executive Summary\nSTALE-READABLE-SUMMARY\n')
  // 创建坏 symlink v3.md 指向不存在目标，不得遮蔽合法 v2.md
  symlinkSync(join(root, 'nonexistent.md'), join(bundleDir, 'final', 'v3.md'))
  // 创建空文件 v4.md，不得遮蔽合法 v2.md
  writeFileSync(join(bundleDir, 'final', 'v4.md'), '')
  // 创建 evidence symlink 指向外部目录，不得报 evidence ok
  const extEv = join(root, 'ext-ev')
  mkdirSync(extEv, { recursive: true })
  symlinkSync(extEv, join(bundleDir, 'evidence'))

  const inspected = inspectBundleState(root, { preferredSlug: 'drt_1108' })
  assert.equal(inspected.finalFiles.preferred, 'final/v2.md', 'BUG-1108：坏 symlink v3.md 与空 v4.md 不得遮蔽 v2.md')
  assert.equal(inspected.evidenceState, 'unreadable', 'BUG-1108：evidence/ 为 symlink 时必须报 unreadable')
  assert.ok(inspected.executiveSummary.includes('V2-FRESH-SUMMARY'), `BUG-1108：summary 必须取自 preferred(v2.md)，实际=${inspected.executiveSummary}`)
  assert.equal(inspected.executiveSummary.includes('STALE-READABLE-SUMMARY'), false, 'BUG-1108：不得被陈旧 unversioned readable.md 抢占摘要')
})

// 负例留证 2026-12-23：BUG-1121 / BUG-1124 / BUG-1125 / BUG-1127 / BUG-1130。
test('BUG-1121 sdk-runner：deliveredPath 不得跳过 idle 安全门', () => {
  const src = readFileSync('mcp/src/runtime/internal/sdk-runner.ts', 'utf8')
  assert.equal(src.includes('blockedByGuard && finalView.deliveredPath === null'), false, 'BUG-1121：blockedByGuard 不得被 deliveredPath 跳过')
  assert.equal(src.includes('finalHealth.lastTurnError !== null && finalView.deliveredPath === null'), false, 'BUG-1121：lastTurnError 不得被 deliveredPath 跳过')
  assert.equal(src.includes('!hasFinalArtifact && finalView.deliveredPath === null'), false, 'BUG-1121：!hasFinalArtifact 不得被 deliveredPath 跳过')
  assert.equal(src.includes('(reviewNotPassed || unreviewedNonQuick) && finalView.deliveredPath === null'), false, 'BUG-1121：reviewNotPassed 不得被 deliveredPath 跳过')
})

test('BUG-1124 MCP resources：全部 7 类工件在 running/failed 下均受 REPORT_NOT_READY 门禁', async () => {
  const root = makeTempDir()
  const runner: ResearchRunner = {
    async execute(ctx): Promise<RunnerOutcome> {
      const bundle = join(ctx.job.workspaceDir, 'drt_1124')
      mkdirSync(join(bundle, 'evidence'), { recursive: true })
      writeFileSync(join(bundle, 'findings.md'), '# draft findings\n')
      writeFileSync(join(bundle, 'review.md'), '# draft review\n')
      writeFileSync(join(bundle, 'evidence', 'e1.md'), '# e1\n')
      await new Promise<void>((resolve) => {
        if (ctx.signal.aborted) { resolve(); return }
        ctx.signal.addEventListener('abort', () => { resolve() }, { once: true })
      })
      return { kind: 'aborted', reason: 'done' }
    },
    async disposeAll() {},
  }
  const svc = new ResearchService({ jobsRoot: root, runner })
  const server = createResearchMcpServer(svc)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  try {
    const { job } = svc.inquire({ topic: 'Resource gate test' })
    await waitForCondition(() => existsSync(join(job.workspaceDir, 'drt_1124', 'evidence', 'e1.md')), 'bundle files written')
    const replies = new Map<number, unknown>()
    clientTransport.onmessage = (msg) => {
      const id = (msg as McpRpcFrame).id
      if (typeof id === 'number') replies.set(id, msg)
    }
    const uris = [
      `deep-research://jobs/${job.jobId}/findings`,
      `deep-research://jobs/${job.jobId}/review`,
      `deep-research://jobs/${job.jobId}/readiness`,
      `deep-research://jobs/${job.jobId}/evidence`,
    ]
    for (let i = 0; i < uris.length; i += 1) {
      const uri = uris[i]!
      const id = 100 + i
      await clientTransport.send({ jsonrpc: '2.0', id, method: 'resources/read', params: { uri } })
      await waitForCondition(() => replies.has(id), `reply ${id} received`)
      const reply = replies.get(id) as McpRpcFrame | undefined
      assert.ok(reply?.error !== undefined, `BUG-1124：running 态读取 ${uri} 必须返回 error，实际=${JSON.stringify(reply)}`)
      assert.match(reply.error.message ?? '', /REPORT_NOT_READY|not available/i)
    }
    const toolsSrc = readFileSync('mcp/src/tools.ts', 'utf8')
    assert.equal(toolsSrc.includes("if (artifact === 'readable' || artifact === 'final')"), false, 'BUG-1124：readResourceSafe 不得只拦 readable/final')
  } finally {
    await server.close()
    await svc.dispose()
  }
})

test('BUG-1125 service：单选问题拒多选，use_recommended/abort 拒冲突多余字段', async () => {
  const root = makeTempDir()
  const runner: ResearchRunner = {
    async execute(): Promise<RunnerOutcome> {
      const pending: PendingQuestion = {
        questionId: 'q_1125',
        cardKind: 'clarification',
        askedAt: new Date().toISOString(),
        mustAskUser: true,
        recommendedAnswers: [],
        questions: [{
          id: 'single',
          header: '单选',
          question: '选一个',
          multiSelect: false,
          options: [{ label: 'A' }, { label: 'B' }],
        }],
      }
      return { kind: 'suspended', pendingQuestion: pending, autoReruns: 0, hitlLogDelta: [] }
    },
    async disposeAll() {},
  }
  const svc = new ResearchService({ jobsRoot: root, runner })
  try {
    const { job } = svc.inquire({ topic: 'MultiSelect test' })
    await svc.waitForQuiescent(job.jobId)
    await assert.rejects(
      () => svc.answer({
        jobId: job.jobId,
        action: 'reply_question',
        questionId: 'q_1125',
        answers: [{ id: 'single', selected: ['A', 'B'] }],
      }),
      /INVALID_OPTION|multiSelect|INVALID_ARGUMENT/i,
      'BUG-1125：multiSelect=false 传入 2 个选项必须拒绝',
    )
    const invalidAbortInput: Record<string, unknown> = {
      jobId: job.jobId,
      action: 'abort',
      selected: ['A'],
    }
    await assert.rejects(
      () => invokeRawAnswer(svc, invalidAbortInput),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'INVALID_ARGUMENT',
      'BUG-1125：abort 携带 selected 冲突参数必须拒绝',
    )
  } finally {
    await svc.dispose()
  }
})

test('BUG-1127 bootstrap：ensureSdkProfile 拒绝路径穿越 profileName', async () => {
  const { ensureSdkProfile } = await import('../../src/bootstrap.ts')
  const root = makeTempDir()
  assert.throws(
    () => ensureSdkProfile({ dshHome: root, profileName: '../escape' }),
    /INVALID_PROFILE_NAME|profileName/i,
    'BUG-1127：../escape 必须拒绝',
  )
})

test('BUG-1130 sdk-client / stdio-client：断管安全与 id:null 通知路由', () => {
  const sdkSrc = readFileSync('mcp/src/runtime/internal/sdk-client.ts', 'utf8')
  const stdioSrc = readFileSync('mcp/src/stdio-client.ts', 'utf8')
  assert.equal(sdkSrc.includes("child.stdin.on('error', () => {})"), false, 'BUG-1130：sdk-client 不得吞 stdin error')
  assert.match(sdkSrc, /frame\.id !== undefined && frame\.id !== null/, 'BUG-1130：id: null 必须视作通知而非请求/响应')
  assert.match(stdioSrc, /notify\([\s\S]*?try\s*\{/, 'BUG-1130：stdio-client.notify 必须保护断管写异常')
})

test('loadPersistedJobs 边界强解析：畸形 job.json 全部 fail-closed 忽略，合法历史记录正常加载', async () => {
  const root = makeTempDir()
  const writeJob = (jobId: string, body: Record<string, unknown>) => {
    const dir = join(root, jobId)
    const ws = join(dir, 'workspace')
    mkdirSync(ws, { recursive: true })
    writeFileSync(join(dir, 'job.json'), JSON.stringify({ workspaceDir: ws, ...body }))
  }
  const baseValid = {
    sessionId: 'sess_ok',
    topic: 'Valid persisted topic',
    hitlMode: 'auto_all',
    preferences: { language: 'zh-CN' },
    status: 'delivered',
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:10:00.000Z',
    autoReruns: 0,
    maxAutoReruns: 1,
    hitlLog: [],
  }
  writeJob('drj_valid001', { jobId: 'drj_valid001', ...baseValid })
  writeJob('drj_badst001', { jobId: 'drj_badst001', ...baseValid, status: 'bogus_status' })
  writeJob('drj_nost0001', { jobId: 'drj_nost0001', ...baseValid, status: undefined })
  writeJob('drj_badhl001', { jobId: 'drj_badhl001', ...baseValid, hitlMode: 'magic_mode' })
  writeJob('drj_badlg001', { jobId: 'drj_badlg001', ...baseValid, hitlLog: 'not-an-array' })
  writeJob('drj_badpr001', { jobId: 'drj_badpr001', ...baseValid, preferences: ['not-an-object'] })

  // 只测 job.json 边界强解析：关掉 TTL，避免固定 2026-12-20 的合法记录随真实时钟到期被 GC。
  const svc = new ResearchService({ jobsRoot: root, runner: new FakeResearchRunner(), jobTtlHours: 0 })
  try {
    const listed = svc.listJobs()
    assert.deepEqual(listed.jobs.map(j => j.jobId), ['drj_valid001'], '仅合法 job.json 可加载，5 类畸形必须 fail-closed 拒收')
  } finally {
    await svc.dispose()
  }
})

// 负例留证 2026-12-23/25：BUG-1177 / BUG-1178 / BUG-1181 / BUG-1220 / BUG-1221 / BUG-1223 / BUG-1227 — artifacts 与 service 边界守卫。
test('BUG-1177: inspectBundleState reports unreadable instead of absent for symlinked claims.json', () => {
  const ws = makeTempDir()
  mkdirSync(join(ws, 'drt_x', 'review'), { recursive: true })
  writeFileSync(join(ws, 'drt_x', 'question.md'), '# Q\n')
  const ext = join(ws, 'ext-claims.json')
  writeFileSync(ext, JSON.stringify({ claims: [] }))
  symlinkSync(ext, join(ws, 'drt_x', 'review', 'claims.json'))
  assert.equal(inspectBundleState(ws).claimsSummary?.claimsState, 'unreadable')
})

test('BUG-1178: inspectBundleState ignores whitespace-only final/v2.md', () => {
  const ws = makeTempDir()
  mkdirSync(join(ws, 'drt_x', 'final'), { recursive: true })
  mkdirSync(join(ws, 'drt_x', 'review'), { recursive: true })
  writeFileSync(join(ws, 'drt_x', 'question.md'), '# Q\n')
  writeFileSync(join(ws, 'drt_x', 'final', 'v1.md'), '# Valid report\n')
  writeFileSync(join(ws, 'drt_x', 'final', 'v2.md'), '   \n')
  assert.equal(inspectBundleState(ws).finalFiles.preferred, 'final/v1.md')
})

test('BUG-1221: a whitespace-only final/v2.md larger than 4096 bytes does not mask final/v1.md', () => {
  const ws = makeTempDir()
  mkdirSync(join(ws, 'drt_x', 'final'), { recursive: true })
  writeFileSync(join(ws, 'drt_x', 'question.md'), '# Q\n')
  writeFileSync(join(ws, 'drt_x', 'final', 'v1.md'), '# Valid report\n')
  writeFileSync(join(ws, 'drt_x', 'final', 'v2.md'), ' '.repeat(5000))
  assert.equal(inspectBundleState(ws).finalFiles.preferred, 'final/v1.md')
})

test('Wave F3a: oversized final/v2.md (> MAX_BUNDLE_FILE_BYTES) is skipped without masking final/v1.md', async () => {
  const { MAX_BUNDLE_FILE_BYTES } = await import('../../src/artifacts.ts')
  const { truncateSync, closeSync, openSync } = await import('node:fs')
  const ws = makeTempDir()
  mkdirSync(join(ws, 'drt_x', 'final'), { recursive: true })
  writeFileSync(join(ws, 'drt_x', 'question.md'), '# Q\n')
  writeFileSync(join(ws, 'drt_x', 'final', 'v1.md'), '# Valid report\n')
  const bigPath = join(ws, 'drt_x', 'final', 'v2.md')
  const fd = openSync(bigPath, 'w')
  try {
    truncateSync(bigPath, MAX_BUNDLE_FILE_BYTES + 1)
  } finally {
    closeSync(fd)
  }
  assert.equal(inspectBundleState(ws).finalFiles.preferred, 'final/v1.md')
})

test('BUG-1181: mcp/service rejects conflicting answers[] combined with selected/custom on reply_question', async () => {
  const jobsRoot = makeTempDir()
  const runner = new FakeResearchRunner({ askClarification: true, readinessSequence: ['PASS'] })
  const service = new ResearchService({ jobsRoot, runner })
  try {
    const inq = service.inquire({ topic: 'bug-1181 conflicting reply fields' })
    const jobId = inq.job.jobId
    await service.waitForQuiescent(jobId, 10_000)
    const pending = service.getStatus(jobId).pendingQuestion
    const conflictingSelectedInput: Record<string, unknown> = {
      jobId,
      action: 'reply_question',
      ...(pending?.questionId !== undefined ? { questionId: pending.questionId } : {}),
      answers: [{ id: 'scope_region', selected: ['国内市场'] }],
      selected: ['国内市场'],
    }
    await assert.rejects(
      () => invokeRawAnswer(service, conflictingSelectedInput),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'INVALID_ARGUMENT',
    )
    const conflictingCustomInput: Record<string, unknown> = {
      jobId,
      action: 'reply_question',
      ...(pending?.questionId !== undefined ? { questionId: pending.questionId } : {}),
      answers: [{ id: 'scope_region', selected: ['国内市场'] }],
      custom: 'conflicting custom',
    }
    await assert.rejects(
      () => invokeRawAnswer(service, conflictingCustomInput),
      (err: unknown) => err instanceof ResearchServiceError && err.code === 'INVALID_ARGUMENT',
    )
  } finally {
    await service.dispose()
  }
})

test('BUG-1220: research_answer passes conflicting extras to the service INVALID_ARGUMENT guard', async () => {
  const jobsRoot = makeTempDir()
  const runner = new FakeResearchRunner({ askClarification: true, readinessSequence: ['PASS'] })
  const service = new ResearchService({ jobsRoot, runner })
  const h = await createMcpHarness(service)
  try {
    const inq = await h.rpc('tools/call', { name: 'research_inquire', arguments: { topic: 'round8 abort extras' } }) as McpToolResult
    const jobId = typeof inq.structuredContent?.jobId === 'string' ? inq.structuredContent.jobId : ''
    assert.notEqual(jobId, '')
    await service.waitForQuiescent(jobId, 10_000)
    const abort = await h.rpc('tools/call', {
      name: 'research_answer',
      arguments: {
        jobId, action: 'abort', reason: 'probe',
        answers: [{ id: 'scope_region', selected: ['国内市场'] }],
        selected: ['国内市场'], custom: 'ignored constraint',
      },
    }) as McpToolResult
    assert.equal(abort.isError, true)
    assert.equal(service.getStatus(jobId).status, 'suspended_waiting_caller')

    const inq2 = await h.rpc('tools/call', {
      name: 'research_inquire',
      arguments: { topic: 'round8 use_recommended extras', hitlMode: 'interactive_bridge' },
    }) as McpToolResult
    const jobId2 = typeof inq2.structuredContent?.jobId === 'string' ? inq2.structuredContent.jobId : ''
    await service.waitForQuiescent(jobId2, 10_000)
    const pending = service.getStatus(jobId2).pendingQuestion
    const rec = await h.rpc('tools/call', {
      name: 'research_answer',
      arguments: {
        jobId: jobId2, action: 'use_recommended', questionId: pending?.questionId,
        selected: ['CRITICAL EXCLUSION'], custom: 'do not ignore me',
      },
    }) as McpToolResult
    assert.equal(rec.isError, true)
  } finally {
    await h.close()
    await service.dispose()
  }
})

test('BUG-1223: evidence_list ids (double suffix, leading space) read back via both service and resource', async () => {
  const jobsRoot = makeTempDir()
  const runner = new FakeResearchRunner({ readinessSequence: ['PASS'] })
  const service = new ResearchService({ jobsRoot, runner })
  const h = await createMcpHarness(service)
  try {
    const inq = await h.rpc('tools/call', { name: 'research_inquire', arguments: { topic: 'round8 evidence id roundtrip' } }) as McpToolResult
    const jobId = typeof inq.structuredContent?.jobId === 'string' ? inq.structuredContent.jobId : ''
    const done = await service.waitForQuiescent(jobId, 10_000)
    const bundleDir = done.report?.bundleDir
    assert.equal(typeof bundleDir, 'string')
    if (typeof bundleDir !== 'string') return
    mkdirSync(join(bundleDir, 'evidence'), { recursive: true })
    writeFileSync(join(bundleDir, 'evidence', 'api.md.md'), '# doc about api.md\n')
    writeFileSync(join(bundleDir, 'evidence', ' report space.md'), '# leading space card\n')
    const raw = service.readJobArtifactRaw(jobId, 'evidence_list')
    const parsed = JSON.parse(raw.text) as EvidenceListJson
    assert.ok(parsed.items.map(item => item.evidenceId).includes('api.md.md'))
    assert.ok(parsed.items.map(item => item.evidenceId).includes(' report space.md'))
    for (const item of parsed.items) {
      const card = service.readJobArtifactRaw(jobId, 'evidence', item.evidenceId)
      assert.ok(card.text.length > 0)
      const res = await h.rpc('resources/read', { uri: item.resourceUri }) as McpReadResourceReply
      assert.equal(res.contents?.[0]?.text ?? '', card.text)
    }
  } finally {
    await h.close()
    await service.dispose()
  }
})

test('BUG-1227: sanitizeHostPaths redacts host paths after CJK punctuation/text', () => {
  const hostPath = ['', 'Users', 'alice', 'secret', 'file.txt'].join('/')
  assert.equal(sanitizeHostPaths(`无法读取：${hostPath}`), '无法读取：<path>')
  assert.equal(sanitizeHostPaths(`错误（${hostPath}）`), '错误（<path>）')
  assert.equal(sanitizeHostPaths(`失败在${hostPath}中`), '失败在<path>')
  assert.equal(sanitizeHostPaths('see https://example.com/a/b'), 'see https://example.com/a/b')
})

test('Wave B1b: unfrozen newer v3 readiness PASS must not return stale final/v1.md', () => {
  const root = makeTempDir()
  const bundleDir = join(root, 'drt_unfrozen_v2')
  mkdirSync(join(bundleDir, 'final'), { recursive: true })
  mkdirSync(join(bundleDir, 'review'), { recursive: true })
  const v1Text = '# Final v1\n\nOld frozen report.\n'
  const v2Draft = '# Final v2 draft\n\nReviewed but not yet frozen.\n'
  const v2Sha = createHash('sha256').update(v2Draft, 'utf8').digest('hex')
  writeFileSync(join(bundleDir, 'question.md'), '- 研究类型: exploratory_map\n')
  writeFileSync(join(bundleDir, 'final', 'v1.md'), v1Text)
  writeFileSync(join(bundleDir, 'final.md'), v2Draft)
  writeFileSync(join(bundleDir, 'review.md'), '# Review\nreadiness: PASS\n')
  writeFileSync(join(bundleDir, 'review', 'readiness.json'), JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 2, at: '2026-12-29T00:00:00.000Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: v2Sha, finalRef: 2,
  }))
  const inspected = inspectBundleState(root, { preferredSlug: 'drt_unfrozen_v2' })
  assert.equal(inspected.finalFiles.audit, 'final/v1.md')
  assert.equal(inspected.readinessDetails.verdict, 'pass')
  assert.equal(inspected.readinessDetails.finalRef, 2)
  assert.deepEqual(
    hasUnfrozenNewerReadinessPass(inspected.finalFiles.audit, inspected.readinessDetails.finalRef),
    { unfrozen: true, latestFrozenVersion: 1 },
  )
  assert.deepEqual(
    hasUnfrozenNewerReadinessPass('final/v2.md', inspected.readinessDetails.finalRef),
    { unfrozen: false, latestFrozenVersion: 2 },
  )
  assert.deepEqual(
    hasUnfrozenNewerReadinessPass('final/v1.md', undefined),
    { unfrozen: false, latestFrozenVersion: 1 },
  )
})

test('protocol.json anchors MCP inspectBundleState runType and verified against tampered quick_factual question.md', () => {
  const root = makeTempDir()
  const bundleDir = join(root, 'drt_tampered_quick')
  mkdirSync(join(bundleDir, 'final'), { recursive: true })
  writeFileSync(join(bundleDir, 'question.md'), '# Q\n- 研究类型: quick_factual\n')
  writeFileSync(join(bundleDir, 'final', 'v1.md'), '# Unreviewed\n')

  // 无 protocol.json 的合法快答保持 quick_factual & verified=true（delivered=true）
  const legal = inspectBundleState(root, { preferredSlug: 'drt_tampered_quick', delivered: true })
  assert.equal(legal.runType, 'quick_factual')
  assert.equal(legal.verified, true)

  // 非快答 protocol.json → 降级 other、verified=false
  writeFileSync(join(bundleDir, 'protocol.json'), JSON.stringify({
    status: 'approved',
    approval_basis: 'card',
    effort: { band: 'deep' },
    gates: { hitl1: 'protocol_projection', hitl2: 'review', critic: 'both', claim_verification: 'on' },
  }))
  const nonQuick = inspectBundleState(root, { preferredSlug: 'drt_tampered_quick', delivered: true })
  assert.equal(nonQuick.runType, 'other')
  assert.equal(nonQuick.verified, false)

  // draft 快答 protocol.json → 同样 fail-closed 降级 other、verified=false
  writeFileSync(join(bundleDir, 'protocol.json'), JSON.stringify({
    status: 'draft',
    approval_basis: null,
    effort: { band: 'quick' },
    gates: { hitl1: 'none', hitl2: 'none', evidence_threshold: 'C', critic: 'none', claim_verification: 'off' },
  }))
  const draftQuick = inspectBundleState(root, { preferredSlug: 'drt_tampered_quick', delivered: true })
  assert.equal(draftQuick.runType, 'other')
  assert.equal(draftQuick.verified, false)

  // 严格批准态快答闭集 → 允许 quick_factual & verified=true
  writeFileSync(join(bundleDir, 'protocol.json'), JSON.stringify({
    status: 'approved',
    approval_basis: 'auto',
    effort: { band: 'quick' },
    gates: { hitl1: 'none', hitl2: 'none', evidence_threshold: 'C', critic: 'none', claim_verification: 'off' },
  }))
  const approvedQuick = inspectBundleState(root, { preferredSlug: 'drt_tampered_quick', delivered: true })
  assert.equal(approvedQuick.runType, 'quick_factual')
  assert.equal(approvedQuick.verified, true)
})

test('protocol.json anchors MCP reviewed quick: runType stays quick but verified requires review', () => {
  const root = makeTempDir()
  const bundleDir = join(root, 'drt_reviewed_quick')
  mkdirSync(join(bundleDir, 'final'), { recursive: true })
  mkdirSync(join(bundleDir, 'review'), { recursive: true })
  writeFileSync(join(bundleDir, 'question.md'), '# Q\n- 研究类型: quick_factual\n')
  writeFileSync(join(bundleDir, 'final', 'v1.md'), '# Reviewed quick\n')
  writeFileSync(join(bundleDir, 'protocol.json'), JSON.stringify({
    status: 'approved',
    approval_basis: 'auto',
    effort: { band: 'quick' },
    gates: { hitl1: 'none', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'off' },
  }))

  const unreviewed = inspectBundleState(root, { preferredSlug: 'drt_reviewed_quick', delivered: true })
  assert.equal(unreviewed.runType, 'quick_factual', 'reviewed quick 不是 other')
  assert.equal(unreviewed.reviewExempt, false, 'critic=both 不得被 quick 类型吞成免审')
  assert.equal(unreviewed.verified, false, '无 review 的 reviewed quick 不得 verified')

  writeFileSync(join(bundleDir, 'review.md'), '# Review\n\nreadiness: PASS\n')
  writeFileSync(join(bundleDir, 'review', 'readiness.json'), JSON.stringify({
    version: 2,
    readiness: 'PASS',
    conditional: false,
    round: 1,
    at: '2026-12-26T00:00:00Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
  }))
  const reviewed = inspectBundleState(root, { preferredSlug: 'drt_reviewed_quick', delivered: true })
  assert.equal(reviewed.runType, 'quick_factual')
  assert.equal(reviewed.reviewExempt, false)
  assert.equal(reviewed.verified, true, 'PASS readiness 后 reviewed quick 可 verified')
})
