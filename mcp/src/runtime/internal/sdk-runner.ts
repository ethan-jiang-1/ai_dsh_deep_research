/**
 * sdk-runner.ts — 基于真实 DSH `deep-research-sdk` 子进程的生产级 `ResearchRunner`（V2）。
 *
 * 核心保障（D6/D7/N4/N5/N7/N13/N22/N23）：
 *   1. 首次运行前经 `dsh-deep-research-pack/domain` 的 `serializeResearchDefaults` 将 `depth`/`audience` 写入隔离工作区 `research-defaults.json`；
 *   2. 实时订阅 `session.event` 并经 `createRunTracker` 折叠 `writeSlug`、`deliveredPath` 与 `guardBlock`；
 *   3. `initialize` 前注册 `approval/request`（永远返回 `{ outcome: 'rejected' }`）与 `user-question/ask`（零影子 `HitlResolver`）；
 *   4. L2 `suspend` 绝不回 `{ cancelled: true }`，直接关闭 worker（`disposed` + `ESRCH`）；
 *   5. `session/wait` 返回后严格核验真实交付证据（`deliveredPath !== null` 或有效 `final` 工件且无阻断守卫、非 FAIL），绝不盲标 `delivered`（N23）；
 *   6. `partial_unverified` 若缺 `final.md` 自动回退采集 `findings.md` / `review.md`；跨 `suspend→resume` 计总墙钟预算并显式报 `JOB_TIMEOUT`。
 */
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  createRunTracker,
  normalizeEffortBand,
  RESEARCH_DEFAULTS_FILE,
  serializeResearchDefaults,
} from 'dsh-deep-research-pack/domain'
import { atomicWriteFile } from './atomic-fs.ts'
import { inspectBundleState, readBundleFileSafe } from '../../bundle/index.ts'
import { ensureSdkProfile, type BootstrappedSdkProfile } from './bootstrap.ts'
import { inspectWorkspaceReadiness, resolveHitlQuestion } from '../../hitl-resolver.ts'
import { SdkJsonRpcClient } from './sdk-client.ts'
import type {
  JobRecord,
  JobReportArtifact,
  PendingQuestion,
  QuestionItem,
  ResearchRunner,
  RunnerOutcome,
  RunnerTaskContext,
} from '../../types.ts'

const MAX_FALLBACK_CONTENT_CHARS = 16_000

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

/** 扫描工作区内最新（或指定 `preferredSlug`）`drt_<slug>/` 产物，生成紧凑结构化报告元数据（交付/半交付共用，零影子解析）。 */
export function harvestWorkspaceReport(
  workspaceDir: string,
  status: 'delivered' | 'partial_unverified',
  fallbackText: string,
  disclaimer?: string,
  preferredSlug?: string | null,
): JobReportArtifact {
  const inspected = inspectBundleState(workspaceDir, {
    preferredSlug: preferredSlug ?? null,
    delivered: status === 'delivered',
    fallbackText,
  })
  const bundleDir = inspected.bundleDir
  const finalPath = bundleDir !== null && inspected.finalFiles.audit !== null
    ? join(bundleDir, inspected.finalFiles.audit)
    : null
  const readablePath = bundleDir !== null && inspected.finalFiles.reader !== null
    ? join(bundleDir, inspected.finalFiles.reader)
    : null

  // 若盘上无任何报告/findings 文件，才在 report.content 里保留受限兜底文本（≤16KB），避免 job.json 膨胀
  let hasDiskReport = false
  if (bundleDir !== null) {
    const checkRel = inspected.finalFiles.preferred
      ?? inspected.finalFiles.audit
      ?? (status === 'partial_unverified' ? 'findings.md' : null)
    if (checkRel !== null) {
      try {
        hasDiskReport = readBundleFileSafe(bundleDir, checkRel).exists
      } catch {
        hasDiskReport = false
      }
    }
    if (!hasDiskReport && status === 'partial_unverified') {
      try {
        hasDiskReport = readBundleFileSafe(bundleDir, 'review.md').exists
      } catch {
        hasDiskReport = false
      }
    }
  }

  const legacyReadiness: 'PASS' | 'FAIL' | 'UNKNOWN' = inspected.readinessDetails.verdict === 'pass'
    ? 'PASS'
    : (inspected.readinessDetails.verdict === 'fail' ? 'FAIL' : 'UNKNOWN')

  const boundedFallback = !hasDiskReport && fallbackText.trim() !== ''
    ? fallbackText.slice(0, MAX_FALLBACK_CONTENT_CHARS)
    : undefined

  return {
    status,
    bundleSlug: inspected.slug,
    bundleDir,
    finalPath,
    readablePath,
    readinessPath: inspected.readinessPath,
    readiness: legacyReadiness,
    readinessDetails: inspected.readinessDetails,
    ...(inspected.claimsSummary !== null ? { claimsSummary: inspected.claimsSummary } : {}),
    verified: status === 'delivered' && inspected.verified,
    summary: inspected.executiveSummary,
    ...(boundedFallback !== undefined ? { content: boundedFallback } : {}),
    ...(disclaimer !== undefined ? { disclaimer } : {}),
  }
}

export function normalizeQuestionItems(raw: unknown): QuestionItem[] {
  if (!Array.isArray(raw)) return []
  const items: QuestionItem[] = []
  const seenIds = new Set<string>()
  for (let i = 0; i < raw.length; i += 1) {
    const entry: unknown = raw[i]
    if (typeof entry !== 'object' || entry === null) continue
    const rec = entry as Record<string, unknown>
    // BUG-1069：归一化键与校验键必须同源 trim（防止 "research_type" 与 " research_type " 并存死锁）。
    const trimmedRawId = typeof rec.id === 'string' ? rec.id.trim() : ''
    let id = trimmedRawId !== '' ? trimmedRawId : `q_${i + 1}`
    if (seenIds.has(id)) {
      if (trimmedRawId !== '') {
        // BUG-966：重复 question id 会生成两个同 id answer，SDK parseHostAnswer 判 BAD_ANSWER → first-wins 去重。
        continue
      }
      // 自动生成的兜底 id 与此前显式 id 撞车时，找下一个未占用的 q_N，避免丢掉匿名问题。
      let suffix = i + 1
      while (seenIds.has(`q_${suffix}`)) suffix += 1
      id = `q_${suffix}`
    }
    seenIds.add(id)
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

function maybeWriteWorkspaceDefaults(job: JobRecord): void {
  const defaultsPath = join(job.workspaceDir, RESEARCH_DEFAULTS_FILE)
  if (existsSync(defaultsPath)) return
  const effort = normalizeEffortBand(job.preferences.depth)
  const audience = job.preferences.audience
  const serialized = serializeResearchDefaults({
    ...(effort !== undefined ? { effort } : {}),
    ...(audience !== undefined ? { audience } : {}),
    updatedAt: new Date().toISOString(),
  })
  if (serialized !== null) {
    atomicWriteFile(defaultsPath, serialized)
  }
}

/** 生产级 DSH SDK 研究执行引擎。 */
/**
 * 检测 Critic 已对更高版本 `finalRef` 给出 PASS，但对应 `final/v<finalRef>.md` 尚未冻结
 * （防 rerun 未冻结 v2 PASS 误返盘上旧 `final/v1.md`）。
 */
export function hasUnfrozenNewerReadinessPass(
  auditRel: string | null,
  readinessFinalRef: number | undefined,
): { readonly unfrozen: boolean; readonly latestFrozenVersion: number } {
  const frozenMatch = auditRel !== null ? /^final\/v([1-9]\d*)\.md$/.exec(auditRel) : null
  const latestFrozenVersion = frozenMatch !== null ? Number(frozenMatch[1]) : 0
  return {
    unfrozen: typeof readinessFinalRef === 'number' && readinessFinalRef > latestFrozenVersion,
    latestFrozenVersion,
  }
}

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
    const maxDurationMs = ctx.remainingDurationMs
      ?? ctx.job.preferences.maxDurationMs
      ?? this.options.defaultMaxDurationMs
      ?? 30 * 60 * 1000
    if (maxDurationMs <= 0) {
      return {
        kind: 'failed',
        code: 'JOB_TIMEOUT',
        message: `Research job exceeded cumulative maxDurationMs budget (${ctx.job.preferences.maxDurationMs ?? this.options.defaultMaxDurationMs ?? 0}ms)`,
      }
    }

    if (!ctx.resume) {
      maybeWriteWorkspaceDefaults(ctx.job)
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
    let trackedSlug: string | null = ctx.job.bundleSlug ?? null
    const tracker = createRunTracker({ createdAt: Date.now(), cwd: ctx.job.workspaceDir })

    type EarlyExit =
      | { readonly kind: 'suspended'; readonly pendingQuestion: PendingQuestion }
      | { readonly kind: 'partial_unverified'; readonly disclaimer: string }
      | { readonly kind: 'aborted'; readonly reason: string }

    let earlyExit: EarlyExit | undefined
    let resolveEarly!: (exit: EarlyExit) => void
    const earlyPromise = new Promise<EarlyExit>((res) => { resolveEarly = res })

    const triggerEarly = (exit: EarlyExit): void => {
      // BUG-1083：abort 优先级高于 suspended，防止取消窗口内返回挂起态。
      if (earlyExit !== undefined && !(exit.kind === 'aborted' && earlyExit.kind !== 'aborted')) return
      earlyExit = exit
      resolveEarly(exit)
    }

    const onAbort = (): void => {
      triggerEarly({ kind: 'aborted', reason: 'caller_aborted' })
      void client.close()
    }
    ctx.signal.addEventListener('abort', onAbort, { once: true })

    // 实时投影主 Lead 会话事件：严格过滤子代理 sessionId，防止 Scout/Analyst/Critic 事件污染 Lead 守卫与摘要（P0）
    let lastNotifiedKey = ''
    const HEALTH_EVENT_TYPES = new Set(['tool/result', 'turn/start', 'turn/end', 'user/message', 'deliverables/presented', 'llm/retry'])
    const BUNDLE_MUTATING_TOOLS = new Set([
      'write', 'edit', 'apply_patch', 'multiedit', 'str_replace_editor',
      'protocol_commit', 'claims_submit', 'review_record_verdicts', 'review_submit_readiness',
      'bundle_freeze_delivery', 'evidence_write_card', 'leads_commit_index', 'findings_commit_index',
      'render_report_html', 'present',
    ])
    const mutatingCallIds = new Set<string>()
    const knownCallIds = new Set<string>()
    const rememberCall = (set: Set<string>, id: string): void => {
      if (set.size >= 256) {
        const oldest = set.values().next().value
        if (oldest !== undefined) set.delete(oldest)
      }
      set.add(id)
    }
    const readToolNameAndCallId = (rawData: unknown): { readonly callId?: string; readonly name?: string } => {
      const rec = typeof rawData === 'object' && rawData !== null && !Array.isArray(rawData) ? rawData : null
      if (rec === null) return {}
      const msg: unknown = Object.getOwnPropertyDescriptor(rec, 'message')?.value
      const msgRec = typeof msg === 'object' && msg !== null && !Array.isArray(msg) ? msg : null
      const rawId: unknown = Object.getOwnPropertyDescriptor(rec, 'callId')?.value
        ?? Object.getOwnPropertyDescriptor(rec, 'toolCallId')?.value
        ?? (msgRec !== null ? Object.getOwnPropertyDescriptor(msgRec, 'toolCallId')?.value : undefined)
      const rawName: unknown = Object.getOwnPropertyDescriptor(rec, 'name')?.value
        ?? Object.getOwnPropertyDescriptor(rec, 'toolName')?.value
        ?? (msgRec !== null ? Object.getOwnPropertyDescriptor(msgRec, 'name')?.value : undefined)
      return {
        ...(typeof rawId === 'string' && rawId !== '' ? { callId: rawId } : {}),
        ...(typeof rawName === 'string' && rawName !== '' ? { name: rawName } : {}),
      }
    }
    let lastGuardBlock: 'circuit_open' | 'present_prereq' | null = null
    let lastGuardMessage: string | null = null
    client.onNotification((notif) => {
      if (notif.method !== 'session.event') return
      if (typeof notif.params.sessionId === 'string' && notif.params.sessionId !== ctx.job.sessionId) return
      const rawEvent: unknown = notif.params.event
      const eventRec = typeof rawEvent === 'object' && rawEvent !== null && !Array.isArray(rawEvent) ? rawEvent : null
      const rawType: unknown = eventRec !== null ? Object.getOwnPropertyDescriptor(eventRec, 'type')?.value : undefined
      const eventType = typeof rawType === 'string' ? rawType : ''
      const eventData: unknown = eventRec !== null ? Object.getOwnPropertyDescriptor(eventRec, 'data')?.value : undefined
      if (eventType === 'tool/call') {
        const { callId, name } = readToolNameAndCallId(eventData)
        if (callId !== undefined) {
          rememberCall(knownCallIds, callId)
          if (name === undefined || BUNDLE_MUTATING_TOOLS.has(name)) {
            rememberCall(mutatingCallIds, callId)
          }
        }
      }
      const prevView = tracker.view()
      const nextView = tracker.push(rawEvent)
      if (nextView.slug !== null) trackedSlug = nextView.slug

      if (HEALTH_EVENT_TYPES.has(eventType)) {
        const health = tracker.health()
        lastGuardBlock = health.blockedByGuard
        lastGuardMessage = health.guardMessage
      }

      let isMutatingToolResult = false
      if (eventType === 'tool/result') {
        const { callId, name } = readToolNameAndCallId(eventData)
        if (name !== undefined) {
          isMutatingToolResult = BUNDLE_MUTATING_TOOLS.has(name)
        } else if (callId !== undefined && knownCallIds.has(callId)) {
          isMutatingToolResult = mutatingCallIds.has(callId)
          knownCallIds.delete(callId)
          mutatingCallIds.delete(callId)
        } else {
          // 未知形态的 tool/result 保守刷新，避免漏报合法写入；已知只读工具必跳过全盘扫描。
          isMutatingToolResult = true
        }
      }
      const shouldRefreshDisk = isMutatingToolResult
        || eventType === 'deliverables/presented'
        || nextView.slug !== prevView.slug
        || nextView.phase !== prevView.phase
      if (shouldRefreshDisk) {
        const inspected = inspectBundleState(ctx.job.workspaceDir, {
          preferredSlug: trackedSlug,
          livePhase: nextView.phase,
          liveHitlKind: nextView.hitlKind,
          delivered: nextView.deliveredPath !== null,
          guardBlock: lastGuardBlock,
          guardMessage: lastGuardMessage,
        })
        const progressKey = `${trackedSlug ?? inspected.slug ?? ''}|${inspected.progress.stage}|${inspected.evidenceCount}|${lastGuardBlock ?? ''}`
        if (progressKey !== lastNotifiedKey) {
          lastNotifiedKey = progressKey
          ctx.onProgress?.({
            slug: trackedSlug ?? inspected.slug,
            stage: inspected.progress.stage,
            guardBlock: lastGuardBlock,
            guardMessage: lastGuardMessage,
          })
        }
      }

      if (eventRec === null || eventType !== 'assistant/message') return
      const dataField: unknown = Object.getOwnPropertyDescriptor(eventRec, 'data')?.value
      const msgField: unknown = typeof dataField === 'object' && dataField !== null
        ? Object.getOwnPropertyDescriptor(dataField, 'message')?.value
        : undefined
      const blocks: unknown = typeof msgField === 'object' && msgField !== null
        ? Object.getOwnPropertyDescriptor(msgField, 'content')?.value
        : undefined
      if (!Array.isArray(blocks)) return
      const texts: string[] = []
      for (const block of blocks) {
        if (typeof block !== 'object' || block === null) continue
        const kind: unknown = Object.getOwnPropertyDescriptor(block, 'type')?.value
        const text: unknown = Object.getOwnPropertyDescriptor(block, 'text')?.value
        if (kind === 'text' && typeof text === 'string') texts.push(text)
      }
      if (texts.length > 0) lastAssistantText = texts.join('\n')
    })

    // 必须在 initialize 之前注册 approval/request（fail-closed）与 user-question/ask（三级零影子 HitlResolver）
    client.onRequest(async (method, params) => {
      if (method === 'approval/request') {
        return { outcome: 'rejected' }
      }
      if (method === 'user-question/ask') {
        const questions = normalizeQuestionItems(params.questions)
        const readiness = inspectWorkspaceReadiness(ctx.job.workspaceDir, trackedSlug)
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
          const disclaimer = `Critic readiness did not pass (${decision.readiness.summary}; reason=${decision.reason}) after ${autoReruns} automatic rerun(s). Delivered as partial_unverified without running present.`
          triggerEarly({ kind: 'partial_unverified', disclaimer })
          return new Promise(() => {})
        }

        const pendingQuestion: PendingQuestion = {
          questionId: typeof params.requestId === 'string' && params.requestId !== '' ? params.requestId : `q-${randomUUID()}`,
          cardKind: decision.cardKind,
          askedAt: new Date().toISOString(),
          mustAskUser: decision.mustAskUser,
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
          trackedSlug,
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

      // 正常达到 idle：关闭 worker 并严格按盘上证据 + 会话态势裁决是否真交付（N23：绝不盲标 delivered）
      await client.close()
      const finalView = tracker.view()
      const finalHealth = tracker.health()
      const inspected = inspectBundleState(ctx.job.workspaceDir, {
        preferredSlug: trackedSlug ?? finalView.slug,
        livePhase: finalView.phase,
        delivered: finalView.deliveredPath !== null,
        guardBlock: finalHealth.blockedByGuard,
        guardMessage: finalHealth.guardMessage,
        fallbackText: lastAssistantText,
      })

      const hasFinalArtifact = inspected.finalFiles.preferred !== null || inspected.finalFiles.audit !== null
      const hasAnyDraft = hasFinalArtifact
        || inspected.availableArtifacts.includes('findings')
        || inspected.availableArtifacts.includes('review')
      const blockedByGuard = finalHealth.blockedByGuard !== null
      const reviewNotPassed = inspected.readinessDetails.verdict === 'fail'
        || inspected.readinessDetails.verdict === 'conflict'
        || inspected.readinessDetails.verdict === 'unconfirmed'
      const unreviewedNonQuick = inspected.readinessDetails.verdict === 'absent'
        && !(inspected.runType === 'quick_factual' && inspected.reviewExempt)

      if (blockedByGuard) {
        const guardCode = finalHealth.blockedByGuard === 'circuit_open'
          ? 'TOOL_FAILURE_CIRCUIT_OPEN'
          : 'PRESENT_PREREQ_UNMET'
        if (hasAnyDraft) {
          const disclaimer = `Research halted by guard ${guardCode} (${finalHealth.guardMessage ?? 'delivery gate unmet'}) before formal present. Returning partial unverified draft.`
          return {
            kind: 'partial_unverified',
            report: harvestWorkspaceReport(ctx.job.workspaceDir, 'partial_unverified', lastAssistantText, disclaimer, trackedSlug ?? inspected.slug),
            autoReruns,
            hitlLogDelta,
          }
        }
        return {
          kind: 'failed',
          code: guardCode,
          message: finalHealth.guardMessage ?? `Research halted by guard ${guardCode} without producing any deliverable`,
        }
      }

      if (finalHealth.lastTurnError !== null) {
        if (hasAnyDraft) {
          const disclaimer = `Lead turn ended with error (${finalHealth.lastTurnError}) before formal present. Returning partial unverified draft.`
          return {
            kind: 'partial_unverified',
            report: harvestWorkspaceReport(ctx.job.workspaceDir, 'partial_unverified', lastAssistantText, disclaimer, trackedSlug ?? inspected.slug),
            autoReruns,
            hitlLogDelta,
          }
        }
        return {
          kind: 'failed',
          code: 'LEAD_TURN_ERROR',
          message: finalHealth.lastTurnError,
        }
      }

      if (!hasFinalArtifact) {
        if (hasAnyDraft) {
          const disclaimer = 'Lead session ended without producing a final report artifact (final/vN.md or final.md). Returning partial findings/review draft.'
          return {
            kind: 'partial_unverified',
            report: harvestWorkspaceReport(ctx.job.workspaceDir, 'partial_unverified', lastAssistantText, disclaimer, trackedSlug ?? inspected.slug),
            autoReruns,
            hitlLogDelta,
          }
        }
        return {
          kind: 'failed',
          code: 'NO_DELIVERABLE_PRODUCED',
          message: 'Lead session reached idle without presenting or writing a final research report',
        }
      }

      const { unfrozen: hasUnfrozenNewerPass, latestFrozenVersion } = hasUnfrozenNewerReadinessPass(
        inspected.finalFiles.audit,
        inspected.readinessDetails.finalRef,
      )

      if (reviewNotPassed || unreviewedNonQuick || hasUnfrozenNewerPass) {
        const disclaimer = hasUnfrozenNewerPass
          ? `Critic readiness passed for v${inspected.readinessDetails.finalRef}, which is not yet frozen (latest frozen v${latestFrozenVersion}). Returning partial unverified draft instead of stale frozen report.`
          : `Critic readiness did not pass (${inspected.readinessDetails.summary}) and present was not completed.`
        return {
          kind: 'partial_unverified',
          report: harvestWorkspaceReport(ctx.job.workspaceDir, 'partial_unverified', lastAssistantText, disclaimer, trackedSlug ?? inspected.slug),
          autoReruns,
          hitlLogDelta,
        }
      }

      const report = harvestWorkspaceReport(
        ctx.job.workspaceDir,
        'delivered',
        lastAssistantText,
        undefined,
        trackedSlug ?? finalView.slug ?? inspected.slug,
      )
      return {
        kind: 'completed',
        finalText: lastAssistantText,
        report,
        autoReruns,
        hitlLogDelta,
      }
    } catch (error) {
      if (earlyExit !== undefined) {
        await client.close()
        if (earlyExit.kind === 'suspended') {
          return { kind: 'suspended', pendingQuestion: earlyExit.pendingQuestion, autoReruns, hitlLogDelta }
        }
        if (earlyExit.kind === 'partial_unverified') {
          return {
            kind: 'partial_unverified',
            report: harvestWorkspaceReport(ctx.job.workspaceDir, 'partial_unverified', lastAssistantText, earlyExit.disclaimer, trackedSlug),
            autoReruns,
            hitlLogDelta,
          }
        }
        return { kind: 'aborted', reason: earlyExit.reason }
      }
      await client.close()
      const msg = error instanceof Error ? error.message : String(error)
      const isTimeout = /timed out/i.test(msg)
      return {
        kind: 'failed',
        code: isTimeout ? 'JOB_TIMEOUT' : 'SDK_WORKER_FAILED',
        message: msg,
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
