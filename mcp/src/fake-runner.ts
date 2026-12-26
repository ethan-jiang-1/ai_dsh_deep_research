/**
 * fake-runner.ts — 确定性内存研究执行器（专供 T0 单元/PBT、沙箱模拟与 T3 `--probe-mock`）。
 *
 * 完全复用 `resolveHitlQuestion` 决策核与 `inspectBundleState` 零影子投影，不启外部进程、不连网，支持模拟：
 *   - 正常直通交付（HITL1-A → HITL1-B → evidence/findings/review/final → HITL2 PASS → delivered）；
 *   - 歧义问题 L2 挂起（无伪造推荐项，`mustAskUser: true`）→ `research_answer` 恢复交付；
 *   - Critic `FAIL` → 自动补研达上限 → `partial_unverified`；
 *   - 长任务并发中止隔离（仅取消被 abort 的任务）。
 */
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inspectBundleState } from './artifacts.ts'
import { inspectWorkspaceReadiness, resolveHitlQuestion } from './hitl-resolver.ts'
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
  /** 模拟单步异步延迟（毫秒，用于验证并发、长轮询唤醒与 abort 隔离）。 */
  readonly stepDelayMs?: number
  /** 可选自定义报告正文（用于测试大报告分页、章节提取等）。 */
  readonly customReportBody?: string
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
    const slug = ctx.job.jobId.slice(0, 12)
    const bundleDir = join(ctx.job.workspaceDir, `drt_${slug}`)

    // 1. 首次运行时先过 HITL1-A（经真实 resolveHitlQuestion）
    if (!ctx.resume) {
      const hitl1a: QuestionItem[] = [
        {
          id: 'research_type',
          header: '研究类型',
          question: '请选择本次研究类型',
          options: [{ label: 'comparison（方案比较）' }, { label: 'quick_factual（事实核查）' }],
        },
        {
          id: 'depth',
          header: '研究深度',
          question: '请选择研究深度',
          options: [{ label: '标准调研（推荐）' }, { label: '深度调研' }],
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
          mustAskUser: d1a.mustAskUser,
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
          mustAskUser: dc.action === 'suspend' ? dc.mustAskUser : true,
          questions: clarify,
          recommendedAnswers: dc.action === 'suspend' ? dc.recommendedAnswers : [],
        }
        hitlLogDelta.push({ at: new Date().toISOString(), cardKind: dc.cardKind, resolution: 'suspended', detail: 'clarification' })
        return { kind: 'suspended', pendingQuestion: pq, autoReruns, hitlLogDelta }
      }
    }

    mkdirSync(join(bundleDir, 'evidence'), { recursive: true })
    mkdirSync(join(bundleDir, 'final'), { recursive: true })
    mkdirSync(join(bundleDir, 'review'), { recursive: true })
    writeFileSync(join(bundleDir, 'question.md'), `# ${ctx.job.topic}\n\n- 研究类型: comparison\n`)
    writeFileSync(
      join(bundleDir, 'evidence', 'e1.md'),
      [
        '---',
        'source_url: https://example.org/primary-report',
        'retrieved_at: 2026-12-22T00:00:00Z',
        'quality: A',
        'found_by: scout-1',
        'supports: [T1]',
        'lens: official',
        'source_tier: primary',
        'publisher: example.org',
        '---',
        '# Primary Evidence 1',
        '',
        `Verified primary observation for ${ctx.job.topic}.`,
        '',
      ].join('\n'),
    )
    writeFileSync(join(bundleDir, 'findings.md'), `# Findings\n\nPrimary findings for ${ctx.job.topic}.\n`)
    ctx.onProgress?.({ slug, stage: 'evidence_mining', detail: 'evidence_collected' })

    if (!(await sleepAbortable(behavior.stepDelayMs ?? 0, ctx.signal))) {
      return { kind: 'aborted', reason: 'caller_aborted' }
    }

    // 2. HITL2 循环（模拟真实 v3 内容绑定 readiness.json 与 review.md）
    const readinessSeq = behavior.readinessSequence ?? ['PASS']
    const finalPath = join(bundleDir, 'final', 'v1.md')
    const readablePath = join(bundleDir, 'final', 'readable-v1.md')
    const readinessPath = join(bundleDir, 'review', 'readiness.json')
    const reviewPath = join(bundleDir, 'review.md')

    for (let round = 0; round <= ctx.job.maxAutoReruns + 1; round += 1) {
      const status = readinessSeq[Math.min(round, readinessSeq.length - 1)] ?? 'PASS'
      const critical = status === 'FAIL' ? 1 : 0
      const unverified = status === 'FAIL' ? 1 : 0
      const reportBody = behavior.customReportBody ?? [
        `# Deep Research Report: ${ctx.job.topic}`,
        '',
        '## 结论',
        '',
        `针对「${ctx.job.topic}」的核心核验结论已完成（Critic readiness=${status}），关键依据见 evidence/e1.md。`,
        '',
        '## 详细分析',
        '',
        `- Status: ${status}`,
        `- Prompt: ${ctx.promptText}`,
        '',
      ].join('\n')
      writeFileSync(join(bundleDir, 'final.md'), reportBody)
      writeFileSync(finalPath, reportBody)
      writeFileSync(readablePath, reportBody)
      const finalSha256 = createHash('sha256').update(Buffer.from(reportBody, 'utf8')).digest('hex')
      writeFileSync(
        readinessPath,
        JSON.stringify({
          version: 3,
          readiness: status,
          conditional: false,
          round: round + 1,
          at: new Date().toISOString(),
          counts: {
            critical,
            major: 0,
            minor: 0,
            unverified,
            rechecked_urls: 1,
          },
          finalSha256,
          finalRef: 1,
        }),
      )
      writeFileSync(reviewPath, `# Critic Review\n\nreadiness: ${status}\n\n- Round: ${round + 1}\n`)

      const readiness = inspectWorkspaceReadiness(ctx.job.workspaceDir, slug)
      ctx.onProgress?.({ slug, stage: 'review', detail: `readiness_${status}` })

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
          mustAskUser: d2.mustAskUser,
          questions: hitl2,
          recommendedAnswers: d2.recommendedAnswers,
        }
        hitlLogDelta.push({ at: new Date().toISOString(), cardKind: d2.cardKind, resolution: 'suspended', detail: d2.reason })
        return { kind: 'suspended', pendingQuestion: pq, autoReruns, hitlLogDelta }
      }

      if (d2.action === 'finalize_partial') {
        hitlLogDelta.push({ at: new Date().toISOString(), cardKind: d2.cardKind, resolution: 'partial_finalized', detail: d2.reason })
        const inspected = inspectBundleState(ctx.job.workspaceDir, { preferredSlug: slug, delivered: false })
        return {
          kind: 'partial_unverified',
          autoReruns,
          hitlLogDelta,
          report: {
            status: 'partial_unverified',
            bundleSlug: slug,
            bundleDir,
            finalPath,
            readablePath,
            readinessPath,
            readiness: 'FAIL',
            readinessDetails: inspected.readinessDetails,
            ...(inspected.claimsSummary !== null ? { claimsSummary: inspected.claimsSummary } : {}),
            verified: false,
            summary: inspected.executiveSummary,
            disclaimer: `Critic readiness remained FAIL after ${autoReruns} automatic rerun(s).`,
          },
        }
      }

      autoReruns = d2.nextAutoReruns
      hitlLogDelta.push({ at: new Date().toISOString(), cardKind: d2.cardKind, resolution: 'auto_replied', detail: d2.detail })
      if (status === 'PASS') {
        const inspected = inspectBundleState(ctx.job.workspaceDir, { preferredSlug: slug, delivered: true })
        return {
          kind: 'completed',
          finalText: reportBody,
          autoReruns,
          hitlLogDelta,
          report: {
            status: 'delivered',
            bundleSlug: slug,
            bundleDir,
            finalPath,
            readablePath,
            readinessPath,
            readiness: 'PASS',
            readinessDetails: inspected.readinessDetails,
            ...(inspected.claimsSummary !== null ? { claimsSummary: inspected.claimsSummary } : {}),
            verified: true,
            summary: inspected.executiveSummary,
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
