/**
 * fake-runner.ts — 确定性内存研究执行器（专供 T0 单元/PBT、沙箱模拟与 T3 `--probe-mock`）。
 *
 * 完全复用 `resolveHitlQuestion` 决策核，不启外部进程、不连网，支持模拟：
 *   - 正常直通交付（HITL1-A → HITL1-B → HITL2 PASS → delivered）；
 *   - 歧义问题 L2 挂起 → `research_answer` 恢复交付；
 *   - Critic `FAIL` → 自动补研达上限 → `partial_unverified`；
 *   - 长任务并发中止隔离（仅取消被 abort 的任务）。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveHitlQuestion, type ReadinessSnapshot } from './hitl-resolver.ts'
import type {
  JobRecord,
  PendingQuestion,
  QuestionItem,
  ResearchRunner,
  RunnerOutcome,
  RunnerTaskContext,
} from './types.ts'

/** 内存模拟行为脚本配置。 */
export interface FakeRunnerBehavior {
  /** 是否在首次运行时抛出一条未知澄清问（验证 L2 挂起 → 恢复）。 */
  readonly askClarification?: boolean
  /** 模拟 Critic readiness 序列（每次 HITL2 消耗一个）。 */
  readonly readinessSequence?: readonly ('PASS' | 'FAIL')[]
  /** 模拟单步异步延迟（毫秒，用于验证并发与 abort 隔离）。 */
  readonly stepDelayMs?: number
  /** 显式强制失败。 */
  readonly failWith?: { readonly code: string; readonly message: string }
}

/** 根据 topic 或显式配置返回模拟行为。 */
export type FakeRunnerPolicy = FakeRunnerBehavior | ((job: JobRecord, resume: boolean) => FakeRunnerBehavior)

function sleepAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!signal.aborted)
  return new Promise((resolve) => {
    if (signal.aborted) { resolve(false); return }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** 确定性可脚本化的 `FakeResearchRunner`。 */
export class FakeResearchRunner implements ResearchRunner {
  readonly calls: Array<{ readonly jobId: string; readonly resume: boolean; readonly promptText: string }> = []
  private readonly policy: FakeRunnerPolicy

  constructor(policy: FakeRunnerPolicy = {}) {
    this.policy = policy
  }

  async execute(ctx: RunnerTaskContext): Promise<RunnerOutcome> {
    this.calls.push({ jobId: ctx.job.jobId, resume: ctx.resume, promptText: ctx.promptText })
    const behavior = typeof this.policy === 'function' ? this.policy(ctx.job, ctx.resume) : this.policy

    if (!(await sleepAbortable(behavior.stepDelayMs ?? 0, ctx.signal))) {
      return { kind: 'aborted', reason: 'caller_aborted' }
    }
    if (behavior.failWith !== undefined) {
      return { kind: 'failed', code: behavior.failWith.code, message: behavior.failWith.message }
    }

    let autoReruns = ctx.job.autoReruns
    const hitlLogDelta: Array<JobRecord['hitlLog'][number]> = []

    // 1. 首次运行时先过 HITL1-A & HITL1-B（经真实 resolveHitlQuestion）
    if (!ctx.resume) {
      const hitl1a: QuestionItem[] = [
        {
          id: 'research_type',
          header: '研究类型',
          question: '请选择本次研究类型',
          options: [{ label: 'comparison（对比调研）' }, { label: 'quick_factual（快查）' }],
        },
      ]
      const d1a = resolveHitlQuestion({
        questions: hitl1a,
        hitlMode: ctx.job.hitlMode,
        preferences: ctx.job.preferences,
        autoReruns,
        maxAutoReruns: ctx.job.maxAutoReruns,
      })
      if (d1a.action === 'suspend') {
        const pq: PendingQuestion = {
          questionId: `q-${ctx.job.jobId}-hitl1a`,
          cardKind: d1a.cardKind,
          askedAt: new Date().toISOString(),
          questions: hitl1a,
          recommendedAnswers: d1a.recommendedAnswers,
        }
        hitlLogDelta.push({ at: new Date().toISOString(), cardKind: d1a.cardKind, resolution: 'suspended', detail: d1a.reason })
        return { kind: 'suspended', pendingQuestion: pq, autoReruns, hitlLogDelta }
      }
      hitlLogDelta.push({ at: new Date().toISOString(), cardKind: d1a.cardKind, resolution: 'auto_replied', detail: 'hitl1_intake' })

      if (behavior.askClarification === true) {
        const clarify: QuestionItem[] = [{
          id: 'scope_region',
          header: '补充范围',
          question: '请确认优先关注国内还是海外区域？',
          options: [{ label: '国内市场' }, { label: '海外市场' }],
        }]
        const dc = resolveHitlQuestion({
          questions: clarify,
          hitlMode: ctx.job.hitlMode,
          preferences: ctx.job.preferences,
          autoReruns,
          maxAutoReruns: ctx.job.maxAutoReruns,
        })
        const pq: PendingQuestion = {
          questionId: `q-${ctx.job.jobId}-clarify`,
          cardKind: dc.cardKind,
          askedAt: new Date().toISOString(),
          questions: clarify,
          recommendedAnswers: dc.action === 'suspend' ? dc.recommendedAnswers : [],
        }
        hitlLogDelta.push({ at: new Date().toISOString(), cardKind: dc.cardKind, resolution: 'suspended', detail: 'clarification' })
        return { kind: 'suspended', pendingQuestion: pq, autoReruns, hitlLogDelta }
      }
    }

    if (!(await sleepAbortable(behavior.stepDelayMs ?? 0, ctx.signal))) {
      return { kind: 'aborted', reason: 'caller_aborted' }
    }

    // 2. HITL2 循环（模拟 readiness PASS/FAIL）
    const readinessSeq = behavior.readinessSequence ?? ['PASS']
    const bundleDir = join(ctx.job.workspaceDir, `drt_${ctx.job.jobId.slice(0, 12)}`)
    mkdirSync(join(bundleDir, 'final'), { recursive: true })
    mkdirSync(join(bundleDir, 'review'), { recursive: true })
    const finalPath = join(bundleDir, 'final', 'v1.md')
    const readablePath = join(bundleDir, 'final', 'readable-v1.md')
    const readinessPath = join(bundleDir, 'review', 'readiness.json')

    for (let round = 0; round <= ctx.job.maxAutoReruns + 1; round += 1) {
      const status = readinessSeq[Math.min(round, readinessSeq.length - 1)] ?? 'PASS'
      const readiness: ReadinessSnapshot = {
        status,
        path: readinessPath,
        critical: status === 'FAIL' ? 1 : 0,
        major: 0,
        summary: `readiness=${status}`,
      }
      writeFileSync(readinessPath, JSON.stringify({ version: 2, readiness: status, counts: { critical: readiness.critical, major: 0, minor: 0 } }))
      const reportBody = `# Deep Research Report: ${ctx.job.topic}\n\n- Status: ${status}\n- Prompt: ${ctx.promptText}\n`
      writeFileSync(finalPath, reportBody)
      writeFileSync(readablePath, reportBody)

      const hitl2: QuestionItem[] = [{
        id: 'hitl2_delivery',
        header: '交付确认',
        question: `Critic readiness: ${status}，请确认交付`,
        options: [{ label: '定稿（按现稿交付）' }, { label: '补研究' }],
      }]
      const d2 = resolveHitlQuestion({
        questions: hitl2,
        hitlMode: ctx.job.hitlMode,
        preferences: ctx.job.preferences,
        autoReruns,
        maxAutoReruns: ctx.job.maxAutoReruns,
        readiness,
      })

      if (d2.action === 'suspend') {
        const pq: PendingQuestion = {
          questionId: `q-${ctx.job.jobId}-hitl2`,
          cardKind: d2.cardKind,
          askedAt: new Date().toISOString(),
          questions: hitl2,
          recommendedAnswers: d2.recommendedAnswers,
        }
        hitlLogDelta.push({ at: new Date().toISOString(), cardKind: d2.cardKind, resolution: 'suspended', detail: d2.reason })
        return { kind: 'suspended', pendingQuestion: pq, autoReruns, hitlLogDelta }
      }

      if (d2.action === 'finalize_partial') {
        hitlLogDelta.push({ at: new Date().toISOString(), cardKind: d2.cardKind, resolution: 'partial_finalized', detail: d2.reason })
        return {
          kind: 'partial_unverified',
          autoReruns,
          hitlLogDelta,
          report: {
            status: 'partial_unverified',
            bundleDir,
            finalPath,
            readablePath,
            readinessPath,
            readiness: 'FAIL',
            summary: `Partial unverified draft for ${ctx.job.topic}`,
            content: reportBody,
            disclaimer: `Critic readiness remained FAIL after ${autoReruns} automatic rerun(s).`,
          },
        }
      }

      autoReruns = d2.nextAutoReruns
      hitlLogDelta.push({ at: new Date().toISOString(), cardKind: d2.cardKind, resolution: 'auto_replied', detail: d2.detail })
      if (status === 'PASS') {
        return {
          kind: 'completed',
          finalText: reportBody,
          autoReruns,
          hitlLogDelta,
          report: {
            status: 'delivered',
            bundleDir,
            finalPath,
            readablePath,
            readinessPath,
            readiness: 'PASS',
            summary: `Delivered report for ${ctx.job.topic}`,
            content: reportBody,
          },
        }
      }
    }

    return { kind: 'failed', code: 'FAKE_RUNNER_EXHAUSTED', message: 'Unexpected loop exit' }
  }

  async disposeAll(): Promise<void> {
    // No child processes to reap in FakeResearchRunner
  }
}
