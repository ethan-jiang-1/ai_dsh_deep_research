/**
 * sdk-runner.ts — 基于真实 DSH `deep-research-sdk` 子进程的生产级 `ResearchRunner`。
 *
 * 核心保障：
 *   1. `initialize` 前注册 `approval/request`（永远返回 `{ outcome: 'rejected' }`）与 `user-question/ask`（交 `HitlResolver`）；
 *   2. L2 `suspend` 绝不回 `{ cancelled: true }`，而是立刻关闭当前 worker（`disposed` + OS PID `ESRCH`），零额外 LLM step（N5）；
 *   3. `finalize_partial` 绝不放行 `present`，采集盘上最新草稿与 `review/readiness.json` 标注 `partial_unverified` 后关闭 worker（N4）；
 *   4. `disposeAll()` 与 `signal.abort` 并行收割全部在飞子进程，确保 EOF/中止零孤儿进程（N7/N13）。
 */
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ensureSdkProfile, type BootstrappedSdkProfile } from './bootstrap.ts'
import { inspectWorkspaceReadiness, resolveHitlQuestion } from './hitl-resolver.ts'
import { SdkJsonRpcClient } from './sdk-client.ts'
import type {
  JobRecord,
  JobReportArtifact,
  PendingQuestion,
  QuestionItem,
  ResearchRunner,
  RunnerOutcome,
  RunnerTaskContext,
} from './types.ts'

/** `SdkResearchRunner` 配置项。 */
export interface SdkResearchRunnerOptions {
  readonly dshCommand: string
  readonly dshArgs?: readonly string[]
  readonly dshHome: string
  readonly profileName?: string
  readonly packSource?: string
  readonly provider?: string
  readonly model?: string
  readonly apiKey?: string
  readonly baseUrl?: string
  readonly configureDeepResearchWeb?: boolean
  readonly defaultMaxDurationMs?: number
}

/** 扫描工作区内最新 `drt_<slug>/` 产物，生成结构化报告对象（交付/半交付共用）。 */
export function harvestWorkspaceReport(
  workspaceDir: string,
  status: 'delivered' | 'partial_unverified',
  fallbackText: string,
  disclaimer?: string,
): JobReportArtifact {
  const readiness = inspectWorkspaceReadiness(workspaceDir)
  let bundleDir: string | null = null
  let finalPath: string | null = null
  let readablePath: string | null = null
  let content = fallbackText

  if (existsSync(workspaceDir)) {
    const slugs = readdirSync(workspaceDir).filter(name => name.startsWith('drt_')).sort()
    const latest = slugs.at(-1)
    if (latest !== undefined) {
      bundleDir = join(workspaceDir, latest)
      const finalDir = join(bundleDir, 'final')
      if (existsSync(finalDir)) {
        const files = readdirSync(finalDir).sort()
        const readableVersions = files.filter(f => /^readable-v\d+\.md$/i.test(f))
        const finalVersions = files.filter(f => /^v\d+\.md$/i.test(f))
        const lastReadable = readableVersions.at(-1)
        const lastFinal = finalVersions.at(-1)
        if (lastReadable !== undefined) {
          readablePath = join(finalDir, lastReadable)
        } else if (existsSync(join(finalDir, 'readable.md'))) {
          readablePath = join(finalDir, 'readable.md')
        }
        if (lastFinal !== undefined) {
          finalPath = join(finalDir, lastFinal)
        }
      }
      if (finalPath === null && existsSync(join(bundleDir, 'final.md'))) {
        finalPath = join(bundleDir, 'final.md')
      }
      const preferred = readablePath ?? finalPath
      if (preferred !== null && existsSync(preferred)) {
        content = readFileSync(preferred, 'utf8')
      }
    }
  }

  const summaryLine = content
    .split('\n')
    .map(line => line.trim())
    .find(line => line.length > 0 && !line.startsWith('---')) ?? (status === 'delivered' ? 'Research completed.' : 'Partial unverified draft.')

  return {
    status,
    bundleDir,
    finalPath,
    readablePath,
    readinessPath: readiness.path,
    readiness: readiness.status,
    summary: summaryLine.slice(0, 240),
    content,
    ...(disclaimer !== undefined ? { disclaimer } : {}),
  }
}

function normalizeQuestionItems(raw: unknown): QuestionItem[] {
  if (!Array.isArray(raw)) return []
  const items: QuestionItem[] = []
  for (let i = 0; i < raw.length; i += 1) {
    const entry: unknown = raw[i]
    if (typeof entry !== 'object' || entry === null) continue
    const rec = entry as Record<string, unknown>
    const id = typeof rec.id === 'string' && rec.id.trim() !== '' ? rec.id : `q_${i + 1}`
    const question = typeof rec.question === 'string' ? rec.question : ''
    const header = typeof rec.header === 'string' ? rec.header : undefined
    const multiSelect = typeof rec.multiSelect === 'boolean' ? rec.multiSelect : undefined
    const rawOptions: readonly unknown[] | null = Array.isArray(rec.options) ? rec.options : null
    const options = rawOptions !== null
      ? rawOptions
          .filter((o): o is Record<string, unknown> => typeof o === 'object' && o !== null && typeof (o as Record<string, unknown>).label === 'string')
          .map(o => ({
            label: String(o.label),
            ...(typeof o.description === 'string' ? { description: o.description } : {}),
          }))
      : undefined
    items.push({
      id,
      question,
      ...(header !== undefined ? { header } : {}),
      ...(options !== undefined ? { options } : {}),
      ...(multiSelect !== undefined ? { multiSelect } : {}),
    })
  }
  return items
}

/** 生产级 DSH SDK 研究执行引擎。 */
export class SdkResearchRunner implements ResearchRunner {
  private readonly options: SdkResearchRunnerOptions
  private readonly activeClients = new Set<SdkJsonRpcClient>()
  private profileCache: BootstrappedSdkProfile | undefined

  constructor(options: SdkResearchRunnerOptions) {
    this.options = options
  }

  private getProfile(): BootstrappedSdkProfile {
    this.profileCache ??= ensureSdkProfile({
      dshHome: this.options.dshHome,
      ...(this.options.profileName !== undefined ? { profileName: this.options.profileName } : {}),
      ...(this.options.packSource !== undefined ? { packSource: this.options.packSource } : {}),
      ...(this.options.configureDeepResearchWeb !== undefined ? { configureDeepResearchWeb: this.options.configureDeepResearchWeb } : {}),
    })
    return this.profileCache
  }

  async execute(ctx: RunnerTaskContext): Promise<RunnerOutcome> {
    if (ctx.signal.aborted) {
      return { kind: 'aborted', reason: 'aborted_before_start' }
    }
    const profile = this.getProfile()
    const client = new SdkJsonRpcClient({
      dshCommand: this.options.dshCommand,
      ...(this.options.dshArgs !== undefined ? { dshArgs: this.options.dshArgs } : {}),
      profileName: profile.profileName,
      patches: profile.patches,
      cwd: ctx.job.workspaceDir,
      dshHome: this.options.dshHome,
      ...(this.options.apiKey !== undefined ? { apiKey: this.options.apiKey } : {}),
      ...(this.options.baseUrl !== undefined ? { baseUrl: this.options.baseUrl } : {}),
    })
    this.activeClients.add(client)

    let autoReruns = ctx.job.autoReruns
    const hitlLogDelta: Array<JobRecord['hitlLog'][number]> = []
    let lastAssistantText = ''

    type EarlyExit =
      | { readonly kind: 'suspended'; readonly pendingQuestion: PendingQuestion }
      | { readonly kind: 'partial_unverified'; readonly disclaimer: string }
      | { readonly kind: 'aborted'; readonly reason: string }

    let earlyExit: EarlyExit | undefined
    let resolveEarly!: (exit: EarlyExit) => void
    const earlyPromise = new Promise<EarlyExit>((res) => { resolveEarly = res })

    const triggerEarly = (exit: EarlyExit): void => {
      if (earlyExit !== undefined) return
      earlyExit = exit
      resolveEarly(exit)
    }

    const onAbort = (): void => {
      triggerEarly({ kind: 'aborted', reason: 'caller_aborted' })
      void client.close()
    }
    ctx.signal.addEventListener('abort', onAbort, { once: true })

    // 捕获 assistant 最后一条文本用于兜底摘要
    client.onNotification((notif) => {
      if (notif.method !== 'session.event') return
      const event = notif.params.event as { type?: string; data?: { message?: { content?: unknown[] } } } | undefined
      if (event?.type !== 'assistant/message') return
      const blocks = event.data?.message?.content
      if (!Array.isArray(blocks)) return
      const texts = blocks
        .filter((b): b is { type: string; text: string } => typeof b === 'object' && b !== null && (b as { type?: string }).type === 'text' && typeof (b as { text?: unknown }).text === 'string')
        .map(b => b.text)
      if (texts.length > 0) lastAssistantText = texts.join('\n')
    })

    // 必须在 initialize 之前注册 approval/request（fail-closed）与 user-question/ask（三级 HitlResolver）
    client.onRequest(async (method, params) => {
      if (method === 'approval/request') {
        return { outcome: 'rejected' }
      }
      if (method === 'user-question/ask') {
        const questions = normalizeQuestionItems(params.questions)
        const readiness = inspectWorkspaceReadiness(ctx.job.workspaceDir)
        const decision = resolveHitlQuestion({
          questions,
          hitlMode: ctx.job.hitlMode,
          preferences: ctx.job.preferences,
          autoReruns,
          maxAutoReruns: ctx.job.maxAutoReruns,
          readiness,
        })

        if (decision.action === 'reply') {
          autoReruns = decision.nextAutoReruns
          const logEntry: JobRecord['hitlLog'][number] = {
            at: new Date().toISOString(),
            cardKind: decision.cardKind,
            resolution: 'auto_replied',
            detail: decision.detail,
          }
          hitlLogDelta.push(logEntry)
          ctx.onHitlEvent?.(logEntry)
          return { answers: decision.answers }
        }

        if (decision.action === 'finalize_partial') {
          const logEntry: JobRecord['hitlLog'][number] = {
            at: new Date().toISOString(),
            cardKind: decision.cardKind,
            resolution: 'partial_finalized',
            detail: decision.reason,
          }
          hitlLogDelta.push(logEntry)
          ctx.onHitlEvent?.(logEntry)
          const disclaimer = `Critic readiness remained FAIL after ${autoReruns} automatic rerun(s): ${decision.readiness.summary}. Delivered as partial_unverified without running present.`
          triggerEarly({ kind: 'partial_unverified', disclaimer })
          // N5/N4：不返回 { cancelled: true }，直接保持 pending 交由外层立即 close() 结束进程
          return new Promise(() => {})
        }

        // L2 挂起：构造 PendingQuestion，触发外层直接 close()（disposed + ESRCH），绝不回 { cancelled: true }！
        const pendingQuestion: PendingQuestion = {
          questionId: typeof params.requestId === 'string' && params.requestId !== '' ? params.requestId : `q-${randomUUID()}`,
          cardKind: decision.cardKind,
          askedAt: new Date().toISOString(),
          questions,
          recommendedAnswers: decision.recommendedAnswers,
        }
        const logEntry: JobRecord['hitlLog'][number] = {
          at: new Date().toISOString(),
          cardKind: decision.cardKind,
          resolution: 'suspended',
          detail: decision.reason,
        }
        hitlLogDelta.push(logEntry)
        ctx.onHitlEvent?.(logEntry)
        triggerEarly({ kind: 'suspended', pendingQuestion })
        return new Promise(() => {})
      }

      throw new Error(`Unsupported SDK server request: ${method}`)
    })

    const maxDurationMs = ctx.job.preferences.maxDurationMs ?? this.options.defaultMaxDurationMs ?? 30 * 60 * 1000
    try {
      await client.request('initialize', {
        cwd: ctx.job.workspaceDir,
        provider: this.options.provider ?? 'deepseek-official',
        model: this.options.model ?? 'deepseek-v4-flash',
        approvalRequests: true,
        capabilities: { userQuestions: true },
      })

      if (ctx.resume) {
        await client.request('session/resume', { sessionId: ctx.job.sessionId })
      }

      await client.request('session/prompt', {
        sessionId: ctx.job.sessionId,
        contentBlocks: [{ type: 'text', text: ctx.promptText }],
      })

      // 必须调 DSH 原生 `session/wait`（而非只等首条 session.status=idle）：
      // Lead 派发 Agent Team 队友（scout/analyst/critic）后会短暂进入 idle 等队友回报，
      // `session/wait` 会循环等待整棵子代理树（waitForTreeWork）与续轮完全静默。
      const waitPromise = client.request('session/wait', { sessionId: ctx.job.sessionId }, maxDurationMs)

      const raceResult = await Promise.race([
        waitPromise.then(() => ({ kind: 'idle' as const })),
        earlyPromise,
      ])

      if (raceResult.kind === 'suspended') {
        await client.close()
        return {
          kind: 'suspended',
          pendingQuestion: raceResult.pendingQuestion,
          autoReruns,
          hitlLogDelta,
        }
      }

      if (raceResult.kind === 'partial_unverified') {
        await client.close()
        const report = harvestWorkspaceReport(
          ctx.job.workspaceDir,
          'partial_unverified',
          lastAssistantText,
          raceResult.disclaimer,
        )
        return {
          kind: 'partial_unverified',
          report,
          autoReruns,
          hitlLogDelta,
        }
      }

      if (raceResult.kind === 'aborted') {
        await client.close()
        return { kind: 'aborted', reason: raceResult.reason }
      }

      // 正常达到 idle：关闭 worker 并采集终稿产物
      await client.close()
      const report = harvestWorkspaceReport(ctx.job.workspaceDir, 'delivered', lastAssistantText)
      return {
        kind: 'completed',
        finalText: lastAssistantText,
        report,
        autoReruns,
        hitlLogDelta,
      }
    } catch (error) {
      // 若是触发了 L2 挂起/半交付/中止导致 close 拒绝等待，优先返回语义结果
      if (earlyExit !== undefined) {
        await client.close()
        if (earlyExit.kind === 'suspended') {
          return { kind: 'suspended', pendingQuestion: earlyExit.pendingQuestion, autoReruns, hitlLogDelta }
        }
        if (earlyExit.kind === 'partial_unverified') {
          return {
            kind: 'partial_unverified',
            report: harvestWorkspaceReport(ctx.job.workspaceDir, 'partial_unverified', lastAssistantText, earlyExit.disclaimer),
            autoReruns,
            hitlLogDelta,
          }
        }
        return { kind: 'aborted', reason: earlyExit.reason }
      }
      await client.close()
      return {
        kind: 'failed',
        code: 'SDK_WORKER_FAILED',
        message: error instanceof Error ? error.message : String(error),
      }
    } finally {
      ctx.signal.removeEventListener('abort', onAbort)
      await client.close().catch(() => { /* @silent-catch: finally 阶段回收 SDK 子进程失败不覆盖主错误返回值 */ })
      this.activeClients.delete(client)
    }
  }

  async disposeAll(): Promise<void> {
    const clients = [...this.activeClients]
    this.activeClients.clear()
    await Promise.allSettled(clients.map(c => c.close()))
  }
}
