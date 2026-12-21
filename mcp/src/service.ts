/**
 * service.ts — V2 `ResearchService`：事件驱动长轮询、紧凑原子 `job.json`、指纹幂等、队列反压、TTL GC、多题回填与硬化工件读取。
 *
 * 契约保障（D2/D3/D4/D5/D8/N6/N13/N18/N19/N20/N21/N25/N26）：
 *   - 每条任务独占 `<jobsRoot>/<jobId>/workspace` 与紧凑 `<jobsRoot>/<jobId>/job.json`（大正文留盘按需经硬化读取器读）；
 *   - `idempotencyKey` 绑定规范化请求载荷 SHA-256 指纹，同 key 撞不同课题/上下文/模式显式抛 `IDEMPOTENCY_CONFLICT`（N25）；
 *   - `maxQueuedJobs` 控制等待队列上限，超限返回 `QUEUE_SATURATED`（N26）；
 *   - `waitForStatusChange` 订阅 per-job 事件，状态/阶段跃迁或 `AbortSignal` 取消立即唤醒并彻底清理监听（N19）；
 *   - `answer` 支持多题 `answers[]` 与单题简写，且对 `recommendedAnswers` 为空的 `clarification` 拒收 `use_recommended`（N18）；
 *   - 启动与建单时清理过期终态任务（绝不误删 `queued`/`running`/`suspended_waiting_caller`）及崩溃遗留 `*.tmp`；
 *   - `abort` 仅取消目标 `jobId` 的 `AbortController`，绝不干扰同在飞兄弟任务（N13）。
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  ArtifactReadError,
  extractMarkdownOutline,
  extractMarkdownSection,
  inspectBundleState,
  normalizeEvidenceFilename,
  paginateArtifactText,
  PARTIAL_UNVERIFIED_BANNER,
  readBundleFileSafe,
} from './artifacts.ts'
import type {
  AnswerInput,
  CallerPreferences,
  ClaimsSummary,
  HitlMode,
  InquireInput,
  JobProgressView,
  JobRecord,
  JobStatus,
  PendingQuestion,
  ReadinessDetails,
  ReportArtifactKind,
  ReportQueryOptions,
  ReportViewMode,
  ResearchRunner,
  RunnerOutcome,
} from './types.ts'

export const JOB_ID_RE = /^drj_[a-z0-9_-]{4,64}$/i

const DEFAULT_MAX_QUEUED_JOBS = 20
const DEFAULT_JOB_TTL_HOURS = 168
const DEFAULT_MAX_RETAINED_JOBS = 200
const DEFAULT_BRIEF_MAX_CHARS = 6_000
const DEFAULT_FULL_MAX_CHARS = 12_000

/** 服务级错误（携带机器可读错误码）。 */
export class ResearchServiceError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ResearchServiceError'
    this.code = code
  }
}

/** `ResearchService` 构造选项。 */
export interface ResearchServiceOptions {
  readonly jobsRoot: string
  readonly runner: ResearchRunner
  readonly maxConcurrentJobs?: number
  readonly maxQueuedJobs?: number
  readonly defaultMaxAutoReruns?: number
  readonly defaultHitlMode?: HitlMode
  readonly jobTtlHours?: number
  readonly maxRetainedJobs?: number
  readonly exposeLocalPaths?: boolean
}

/** `research_status` 对外结构化视图。 */
export interface JobStatusView {
  readonly jobId: string
  readonly topic: string
  readonly status: JobStatus
  readonly hitlMode: HitlMode
  readonly autoReruns: number
  readonly maxAutoReruns: number
  readonly progress: JobProgressView
  readonly createdAt: string
  readonly updatedAt: string
  readonly reportReady: boolean
  readonly verified: boolean
  readonly readiness?: 'PASS' | 'FAIL' | 'UNKNOWN'
  readonly readinessDetails?: ReadinessDetails
  readonly claimsSummary?: ClaimsSummary
  readonly summary?: string
  readonly pendingQuestion?: PendingQuestion
  readonly recommendedNextPollSec?: number
  readonly nextAction: string
  readonly error?: { readonly code: string; readonly message: string }
}

/** `research_report` 对外结构化视图。 */
export interface JobReportView {
  readonly jobId: string
  readonly status: 'delivered' | 'partial_unverified'
  readonly verified: boolean
  readonly readiness: 'PASS' | 'FAIL' | 'UNKNOWN'
  readonly readinessDetails: ReadinessDetails
  readonly claimsSummary?: ClaimsSummary
  readonly verificationWarning?: string
  readonly view: ReportViewMode
  readonly artifact: ReportArtifactKind
  readonly summary: string
  readonly outline?: readonly string[]
  readonly content: string
  readonly offset: number
  readonly returnedChars: number
  readonly totalChars: number
  readonly truncated: boolean
  readonly hasMore: boolean
  readonly nextOffset: number | null
  readonly availableArtifacts: readonly ReportArtifactKind[]
  readonly resourceUri: string
  readonly localPaths?: {
    readonly bundleDir: string | null
    readonly finalPath: string | null
    readonly readablePath: string | null
    readonly readinessPath: string | null
  }
  readonly nextAction: string
}

/** `research_list` 单条摘要。 */
export interface JobListItem {
  readonly jobId: string
  readonly topic: string
  readonly status: JobStatus
  readonly verified: boolean
  readonly readiness: 'PASS' | 'FAIL' | 'UNKNOWN'
  readonly createdAt: string
  readonly updatedAt: string
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = resolve(filePath, '..')
  mkdirSync(dir, { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  renameSync(tmpPath, filePath)
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[key]
      if (v !== undefined) out[key] = stableSortValue(v)
    }
    return out
  }
  return value
}

/** 计算幂等载荷指纹（归一化 topic / context / hitlMode / preferences）。 */
export function computeRequestFingerprint(input: {
  readonly topic: string
  readonly context?: string
  readonly hitlMode: HitlMode
  readonly preferences: CallerPreferences
}): string {
  const canonical = stableSortValue({
    topic: input.topic.trim(),
    context: typeof input.context === 'string' ? input.context.trim() : '',
    hitlMode: input.hitlMode,
    preferences: input.preferences,
  })
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}

function formatInitialPrompt(input: InquireInput): string {
  const lines = [`研究主题：${input.topic}`]
  if (typeof input.context === 'string' && input.context.trim() !== '') {
    lines.push('', '补充背景：', input.context.trim())
  }
  const prefs = input.preferences
  if (prefs !== undefined) {
    const prefPairs = [
      prefs.method ? `方法偏好=${prefs.method}` : null,
      prefs.depth ? `深度=${prefs.depth}` : null,
      prefs.language ? `语言=${prefs.language}` : null,
      prefs.audience ? `受众=${prefs.audience}` : null,
    ].filter((x): x is string => x !== null)
    if (prefPairs.length > 0) {
      lines.push('', `调用方偏好：${prefPairs.join('；')}`)
    }
  }
  return lines.join('\n')
}

function formatCallerAnswerPrompt(pending: PendingQuestion, answer: Exclude<AnswerInput, { action: 'abort' }>): string {
  if (answer.action === 'use_recommended') {
    const summary = pending.recommendedAnswers
      .map(a => `${a.id}: ${a.selected.join(', ') || '(default)'}`)
      .join('; ')
    return `[外部调用方确认采用推荐项，questionId=${pending.questionId}] ${summary}\n请基于该确认继续推进研究。`
  }
  if (answer.answers !== undefined && answer.answers.length > 0) {
    const lines = [`[外部调用方已按题号回答全部问题，questionId=${pending.questionId}]`]
    for (const item of answer.answers) {
      const sel = (item.selected ?? []).map(s => s.trim()).filter(Boolean).join(', ')
      const cust = typeof item.custom === 'string' ? item.custom.trim() : ''
      const detail = [sel ? `已选=${sel}` : null, cust ? `补充=${cust}` : null].filter(Boolean).join('；')
      lines.push(`- ${item.id}: ${detail}`)
    }
    lines.push('请基于以上结构化回答继续推进研究。')
    return lines.join('\n')
  }
  const selectedText = (answer.selected ?? []).join(', ')
  const customText = typeof answer.custom === 'string' ? answer.custom.trim() : ''
  const parts = [
    selectedText ? `已选=${selectedText}` : null,
    customText ? `补充说明=${customText}` : null,
  ].filter((x): x is string => x !== null)
  return `[外部调用方已回答问题，questionId=${pending.questionId}] ${parts.join('；')}\n请基于该回答继续推进研究。`
}

function isTerminalStatus(status: JobStatus): boolean {
  return status === 'delivered' || status === 'partial_unverified' || status === 'failed' || status === 'aborted'
}

function isActiveOrSuspended(status: JobStatus): boolean {
  return status === 'queued' || status === 'running' || status === 'suspended_waiting_caller'
}

function nextActionForStatus(job: JobRecord): { readonly nextAction: string; readonly recommendedNextPollSec?: number } {
  if (job.status === 'queued') {
    return {
      recommendedNextPollSec: 15,
      nextAction: 'Job is queued. Call research_status(jobId, waitSeconds=20) to wait for progress; do not tight-loop.',
    }
  }
  if (job.status === 'running') {
    return {
      recommendedNextPollSec: 20,
      nextAction: 'Research is in progress. Call research_status(jobId, waitSeconds=20) to long-poll for stage transitions or completion; do not tight-loop.',
    }
  }
  if (job.status === 'suspended_waiting_caller') {
    const pq = job.pendingQuestion
    if (pq?.mustAskUser === true || (pq?.recommendedAnswers.length ?? 0) === 0) {
      return {
        nextAction: `Job paused on clarification question (${pq?.questionId ?? 'unknown'}). Do NOT guess or call use_recommended. If you already have explicit user/business context, call research_answer(action="reply_question", questionId, answers/selected/custom); otherwise ask the end user first.`,
      }
    }
    return {
      nextAction: `Job paused on structured HITL card (${pq?.questionId ?? 'unknown'}). Review pendingQuestion and call research_answer with action="reply_question" or action="use_recommended" (passing exact questionId).`,
    }
  }
  if (job.status === 'delivered') {
    return {
      nextAction: 'Research delivered. Call research_report(jobId, view="brief") first for executive summary, outline, and quality badge; pass view="full" or view="artifact" to drill down.',
    }
  }
  if (job.status === 'partial_unverified') {
    return {
      nextAction: 'Research ended as partial_unverified (Critic checks did NOT pass). Call research_report(jobId, view="brief") and inspect artifact="review" or "readiness"; clearly disclose unverified status to the end user.',
    }
  }
  if (job.status === 'aborted') {
    return {
      nextAction: 'Job was aborted. Start a new research_inquire call if investigation is still needed.',
    }
  }
  return {
    nextAction: `Job failed (${job.error?.code ?? 'UNKNOWN'}). Inspect error details before retrying with a new idempotencyKey.`,
  }
}

/** 异步研究任务状态机与调度中心（V2）。 */
export class ResearchService {
  readonly jobsRoot: string
  readonly exposeLocalPaths: boolean
  private readonly runner: ResearchRunner
  private readonly maxConcurrentJobs: number
  private readonly maxQueuedJobs: number
  private readonly defaultMaxAutoReruns: number
  private readonly defaultHitlMode: HitlMode
  private readonly jobTtlMs: number
  private readonly maxRetainedJobs: number

  private readonly jobs = new Map<string, JobRecord>()
  private readonly idempotencyIndex = new Map<string, string>()
  private readonly activeControllers = new Map<string, AbortController>()
  private readonly inflightTasks = new Map<string, Promise<void>>()
  private readonly queue: Array<{ readonly jobId: string; readonly promptText: string; readonly resume: boolean }> = []
  private readonly changeListeners = new Map<string, Set<(job: JobRecord) => void>>()
  private activeCount = 0
  private disposed = false

  constructor(options: ResearchServiceOptions) {
    this.jobsRoot = resolve(options.jobsRoot)
    this.runner = options.runner
    this.maxConcurrentJobs = Math.max(1, options.maxConcurrentJobs ?? 2)
    this.maxQueuedJobs = Math.max(1, options.maxQueuedJobs ?? DEFAULT_MAX_QUEUED_JOBS)
    this.defaultMaxAutoReruns = Math.max(0, options.defaultMaxAutoReruns ?? 1)
    this.defaultHitlMode = options.defaultHitlMode ?? 'auto_all'
    this.jobTtlMs = Math.max(0, (options.jobTtlHours ?? DEFAULT_JOB_TTL_HOURS) * 3_600_000)
    this.maxRetainedJobs = Math.max(1, options.maxRetainedJobs ?? DEFAULT_MAX_RETAINED_JOBS)
    this.exposeLocalPaths = options.exposeLocalPaths === true
    mkdirSync(this.jobsRoot, { recursive: true })
    this.loadPersistedJobs()
    this.runGarbageCollection()
  }

  private jobDir(jobId: string): string {
    return join(this.jobsRoot, jobId)
  }

  private jobFile(jobId: string): string {
    return join(this.jobDir(jobId), 'job.json')
  }

  private notifyJobChanged(record: JobRecord): void {
    const listeners = this.changeListeners.get(record.jobId)
    if (listeners === undefined || listeners.size === 0) return
    for (const cb of [...listeners]) {
      try {
        cb(record)
      } catch {
        /* @silent-catch: 单个监听者异常不阻断其他长轮询唤醒 */
      }
    }
  }

  private persist(record: JobRecord): void {
    this.jobs.set(record.jobId, record)
    if (record.idempotencyKey !== undefined && record.idempotencyKey !== '') {
      this.idempotencyIndex.set(record.idempotencyKey, record.jobId)
    }
    atomicWriteJson(this.jobFile(record.jobId), record)
    this.notifyJobChanged(record)
  }

  private cleanupOrphanTmpFiles(dir: string): void {
    try {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        if (ent.isFile() && ent.name.endsWith('.tmp') && ent.name.startsWith('job.json.')) {
          rmSync(join(dir, ent.name), { force: true })
        }
      }
    } catch {
      /* @silent-catch: 清理遗留临时文件失败不影响正常加载 */
    }
  }

  private loadPersistedJobs(): void {
    if (!existsSync(this.jobsRoot)) return
    for (const entry of readdirSync(this.jobsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !JOB_ID_RE.test(entry.name)) continue
      const dir = join(this.jobsRoot, entry.name)
      this.cleanupOrphanTmpFiles(dir)
      const file = join(dir, 'job.json')
      if (!existsSync(file)) continue
      try {
        const parsed = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as JobRecord
        if (typeof parsed.jobId !== 'string' || !JOB_ID_RE.test(parsed.jobId)) continue
        const normalized: JobRecord = parsed.status === 'running' || parsed.status === 'queued'
          ? {
              ...parsed,
              status: 'failed',
              updatedAt: new Date().toISOString(),
              error: { code: 'SERVICE_RESTARTED', message: 'MCP service restarted before job completed' },
            }
          : parsed
        this.jobs.set(normalized.jobId, normalized)
        if (normalized.idempotencyKey !== undefined && normalized.idempotencyKey !== '') {
          this.idempotencyIndex.set(normalized.idempotencyKey, normalized.jobId)
        }
        if (normalized !== parsed) atomicWriteJson(file, normalized)
      } catch {
        /* @silent-catch: 外部无关或损坏的 job 目录忽略，避免单目录异常阻断服务启动 */
      }
    }
  }

  /** 按 TTL 与保留数上限清理已终结任务目录（绝不删除活跃或挂起任务）。 */
  runGarbageCollection(nowMs = Date.now()): number {
    const terminalJobs: JobRecord[] = []
    for (const job of this.jobs.values()) {
      if (isActiveOrSuspended(job.status)) continue
      terminalJobs.push(job)
    }
    terminalJobs.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))

    const toDelete = new Set<string>()
    for (let i = 0; i < terminalJobs.length; i += 1) {
      const job = terminalJobs[i]
      if (job === undefined) continue
      const updatedMs = Date.parse(job.updatedAt)
      const expired = this.jobTtlMs > 0 && Number.isFinite(updatedMs) && (nowMs - updatedMs > this.jobTtlMs)
      const overCap = i >= this.maxRetainedJobs
      if (expired || overCap) toDelete.add(job.jobId)
    }

    for (const jobId of toDelete) {
      const rec = this.jobs.get(jobId)
      this.jobs.delete(jobId)
      if (rec?.idempotencyKey !== undefined && this.idempotencyIndex.get(rec.idempotencyKey) === jobId) {
        this.idempotencyIndex.delete(rec.idempotencyKey)
      }
      try {
        rmSync(this.jobDir(jobId), { recursive: true, force: true })
      } catch {
        /* @silent-catch: 目录已被外部清理时忽略 */
      }
    }
    return toDelete.size
  }

  private assertValidJobId(jobId: string): JobRecord {
    if (!JOB_ID_RE.test(jobId)) {
      throw new ResearchServiceError('INVALID_JOB_ID', `Invalid jobId format: ${jobId}`)
    }
    const job = this.jobs.get(jobId)
    if (job === undefined) {
      throw new ResearchServiceError('JOB_NOT_FOUND', `Research job not found: ${jobId}`)
    }
    return job
  }

  /** 提交新研究课题（支持指纹校验 `idempotencyKey` 与队列上限反压），立即返回任务快照。 */
  inquire(input: InquireInput): { readonly job: JobRecord; readonly deduplicated: boolean } {
    if (this.disposed) {
      throw new ResearchServiceError('SERVICE_DISPOSED', 'ResearchService has been disposed')
    }
    const topic = input.topic.trim()
    if (topic.length === 0) {
      throw new ResearchServiceError('INVALID_TOPIC', 'topic must be a non-empty string')
    }
    const hitlMode = input.hitlMode ?? this.defaultHitlMode
    const preferences: CallerPreferences = input.preferences ?? {}
    const fingerprint = computeRequestFingerprint({
      topic,
      ...(input.context !== undefined ? { context: input.context } : {}),
      hitlMode,
      preferences,
    })

    const idempotencyKey = typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim() !== ''
      ? input.idempotencyKey.trim()
      : undefined

    if (idempotencyKey !== undefined) {
      const existingId = this.idempotencyIndex.get(idempotencyKey)
      if (existingId !== undefined) {
        const existing = this.jobs.get(existingId)
        if (existing !== undefined) {
          const existingFp = existing.requestFingerprint ?? computeRequestFingerprint({
            topic: existing.topic,
            ...(existing.context !== undefined ? { context: existing.context } : {}),
            hitlMode: existing.hitlMode,
            preferences: existing.preferences,
          })
          if (existingFp !== fingerprint) {
            throw new ResearchServiceError(
              'IDEMPOTENCY_CONFLICT',
              `idempotencyKey "${idempotencyKey}" is already bound to a different request payload (existing jobId=${existing.jobId})`,
            )
          }
          return { job: existing, deduplicated: true }
        }
      }
    }

    if (this.queue.length >= this.maxQueuedJobs) {
      throw new ResearchServiceError(
        'QUEUE_SATURATED',
        `Research queue is saturated (${this.queue.length}/${this.maxQueuedJobs} queued). Retry later or abort obsolete jobs.`,
      )
    }

    this.runGarbageCollection()

    const jobId = `drj_${randomUUID().replaceAll('-', '').slice(0, 16)}`
    const sessionId = `sess-${jobId}`
    const workspaceDir = join(this.jobDir(jobId), 'workspace')
    mkdirSync(workspaceDir, { recursive: true })
    const now = new Date().toISOString()

    const maxAutoReruns = input.preferences?.maxAutoReruns !== undefined
      ? Math.max(0, Math.min(3, Math.trunc(input.preferences.maxAutoReruns)))
      : this.defaultMaxAutoReruns

    const record: JobRecord = {
      jobId,
      sessionId,
      topic,
      ...(input.context !== undefined ? { context: input.context } : {}),
      hitlMode,
      preferences,
      ...(idempotencyKey !== undefined ? { idempotencyKey } : {}),
      requestFingerprint: fingerprint,
      workspaceDir,
      bundleSlug: null,
      status: 'queued',
      createdAt: now,
      updatedAt: now,
      autoReruns: 0,
      maxAutoReruns,
      hitlLog: [],
    }
    this.persist(record)
    this.enqueueExecution(jobId, formatInitialPrompt(input), false)
    return { job: this.jobs.get(jobId) ?? record, deduplicated: false }
  }

  /** 查询单条任务原始记录。 */
  getStatus(jobId: string): JobRecord {
    return this.assertValidJobId(jobId)
  }

  /** 返回富含实时盘面进度、Critic 裁决与 HATEOAS `nextAction` 的状态视图。 */
  getStatusView(jobId: string): JobStatusView {
    const job = this.assertValidJobId(jobId)
    const inspected = inspectBundleState(job.workspaceDir, {
      preferredSlug: job.bundleSlug ?? job.report?.bundleSlug ?? null,
      delivered: job.status === 'delivered',
      guardBlock: job.liveGuardBlock ?? null,
      guardMessage: job.liveGuardMessage ?? null,
      fallbackText: job.report?.content ?? null,
    })
    const createdMs = Date.parse(job.createdAt)
    const endMs = isTerminalStatus(job.status) ? Date.parse(job.updatedAt) : Date.now()
    const elapsedSec = Number.isFinite(createdMs) && Number.isFinite(endMs)
      ? Math.max(0, Math.round((endMs - createdMs) / 1000))
      : 0

    // 盘面进度为权威真源（避免过期的 liveStage 遮盖盘面阶段跃迁，P1）
    const isActiveJob = job.status === 'running' || job.status === 'suspended_waiting_caller'
    const resolvedStage = job.status === 'delivered'
      ? 'delivered'
      : (isActiveJob && job.liveStage === 'hitl2_pending')
        ? 'hitl2_pending'
        : (inspected.progress.stage !== 'initializing' ? inspected.progress.stage : (job.liveStage ?? 'initializing'))

    const progress: JobProgressView = {
      stage: resolvedStage,
      slug: job.bundleSlug ?? inspected.slug,
      runType: inspected.runType,
      method: job.preferences.method ?? null,
      elapsedSec,
      evidenceCount: inspected.evidenceCount,
      gapCount: inspected.gapCount,
      hitlStepsCompleted: job.hitlLog.length,
      autoReruns: job.autoReruns,
      maxAutoReruns: job.maxAutoReruns,
      guardBlock: job.liveGuardBlock ?? inspected.progress.guardBlock,
      guardMessage: job.liveGuardMessage ?? inspected.progress.guardMessage,
    }

    const reportReady = (job.status === 'delivered' || job.status === 'partial_unverified') && job.report !== undefined
    const readinessDetails = job.report?.readinessDetails ?? inspected.readinessDetails
    const verified = job.status === 'delivered' && (job.report?.verified ?? inspected.verified)
    const { nextAction, recommendedNextPollSec } = nextActionForStatus(job)

    return {
      jobId: job.jobId,
      topic: job.topic,
      status: job.status,
      hitlMode: job.hitlMode,
      autoReruns: job.autoReruns,
      maxAutoReruns: job.maxAutoReruns,
      progress,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      reportReady,
      verified,
      ...(job.report !== undefined ? { readiness: job.report.readiness } : {}),
      ...(readinessDetails.verdict !== 'absent' || reportReady ? { readinessDetails } : {}),
      ...(inspected.claimsSummary !== null ? { claimsSummary: inspected.claimsSummary } : {}),
      ...(job.report !== undefined ? { summary: job.report.summary } : {}),
      ...(job.pendingQuestion !== undefined ? { pendingQuestion: job.pendingQuestion } : {}),
      ...(recommendedNextPollSec !== undefined ? { recommendedNextPollSec } : {}),
      nextAction,
      ...(job.error !== undefined ? { error: job.error } : {}),
    }
  }

  /**
   * 有界事件驱动长轮询（D5/N19）：
   *   - 若任务已处于终态或 `suspended_waiting_caller`，或 `waitSeconds <= 0` → 0ms 立即返回；
   *   - 运行中/排队中监听状态或阶段跃迁，一有变化或外部 `signal` 中止立刻返回并彻底清理监听与定时器。
   */
  async waitForStatusChange(
    jobId: string,
    waitSeconds: number,
    signal?: AbortSignal,
    onTick?: (view: JobStatusView) => void | Promise<void>,
  ): Promise<JobStatusView> {
    const initial = this.assertValidJobId(jobId)
    const boundedSec = Math.max(0, Math.min(25, Math.trunc(waitSeconds)))
    if (boundedSec === 0 || initial.status !== 'queued' && initial.status !== 'running') {
      return this.getStatusView(jobId)
    }
    if (signal?.aborted === true) {
      return this.getStatusView(jobId)
    }

    const startStatus = initial.status
    const startStage = initial.liveStage
    const startHitlLen = initial.hitlLog.length

    await new Promise<void>((resolveWait) => {
      let settled = false
      let progressTimer: ReturnType<typeof setInterval> | undefined

      const cleanup = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (progressTimer !== undefined) clearInterval(progressTimer)
        const set = this.changeListeners.get(jobId)
        if (set !== undefined) {
          set.delete(onChange)
          if (set.size === 0) this.changeListeners.delete(jobId)
        }
        signal?.removeEventListener('abort', onAbort)
        resolveWait()
      }

      const onAbort = () => { cleanup() }
      const onChange = (updated: JobRecord) => {
        if (
          updated.status !== startStatus
          || updated.liveStage !== startStage
          || updated.hitlLog.length !== startHitlLen
        ) {
          cleanup()
        }
      }

      let set = this.changeListeners.get(jobId)
      if (set === undefined) {
        set = new Set()
        this.changeListeners.set(jobId, set)
      }
      set.add(onChange)
      signal?.addEventListener('abort', onAbort, { once: true })

      if (onTick !== undefined) {
        progressTimer = setInterval(() => {
          try {
            const view = this.getStatusView(jobId)
            void Promise.resolve(onTick(view)).catch(() => { /* @silent-catch: 进度通知失败不影响主等待 */ })
          } catch {
            /* @silent-catch: 任务已清理时停止触发 */
          }
        }, 4_000)
      }

      const timer = setTimeout(cleanup, boundedSec * 1_000)

      // 防止注册监听前状态已变化的竞态
      const current = this.jobs.get(jobId)
      if (
        current === undefined
        || current.status !== startStatus
        || current.liveStage !== startStage
        || current.hitlLog.length !== startHitlLen
      ) {
        cleanup()
      }
    })

    return this.getStatusView(jobId)
  }

  /** 列出最近及在飞任务（防下游会话压缩/重启后丢 `jobId`）。 */
  listJobs(options: { readonly status?: JobStatus; readonly limit?: number } = {}): {
    readonly jobs: readonly JobListItem[]
    readonly total: number
  } {
    const all = [...this.jobs.values()]
      .filter(j => options.status === undefined || j.status === options.status)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    const limit = Math.max(1, Math.min(50, Math.trunc(options.limit ?? 10)))
    const sliced = all.slice(0, limit).map((j): JobListItem => ({
      jobId: j.jobId,
      topic: j.topic,
      status: j.status,
      verified: j.status === 'delivered' && (j.report?.verified === true || j.report?.readiness === 'PASS'),
      readiness: j.report?.readiness ?? 'UNKNOWN',
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
    }))
    return { jobs: sliced, total: all.length }
  }

  /** 对挂起问题做决策（支持多题 `answers[]`、单题简写、`use_recommended` 守卫或 `abort`）。 */
  async answer(input: AnswerInput): Promise<JobRecord> {
    if (this.disposed) {
      throw new ResearchServiceError('SERVICE_DISPOSED', 'ResearchService has been disposed')
    }
    const job = this.assertValidJobId(input.jobId)

    if (input.action === 'abort') {
      return this.abortJob(job, input.reason ?? 'caller_aborted')
    }

    if (job.status !== 'suspended_waiting_caller' || job.pendingQuestion === undefined) {
      throw new ResearchServiceError(
        'JOB_NOT_SUSPENDED',
        `Job ${job.jobId} is in status "${job.status}" and has no pending question`,
      )
    }

    if (input.questionId !== job.pendingQuestion.questionId) {
      throw new ResearchServiceError(
        'QUESTION_ID_MISMATCH',
        `Expected pending questionId "${job.pendingQuestion.questionId}", got "${input.questionId}"`,
      )
    }

    if (input.action === 'use_recommended') {
      if (
        job.pendingQuestion.mustAskUser
        || job.pendingQuestion.recommendedAnswers.length === 0
        || job.pendingQuestion.recommendedAnswers.length < job.pendingQuestion.questions.length
      ) {
        throw new ResearchServiceError(
          'NO_RECOMMENDED_ANSWER',
          `Pending question "${job.pendingQuestion.questionId}" has no complete explicit recommended answers (mustAskUser=${String(job.pendingQuestion.mustAskUser)}, covered=${job.pendingQuestion.recommendedAnswers.length}/${job.pendingQuestion.questions.length}). Use action="reply_question" with explicit answers after confirming with the user.`,
        )
      }
    } else {
      const hasAnswersArr = input.answers !== undefined && input.answers.some((item) => {
        const sOk = item.selected !== undefined && item.selected.some(s => s.trim() !== '')
        const cOk = typeof item.custom === 'string' && item.custom.trim() !== ''
        return item.id.trim() !== '' && (sOk || cOk)
      })
      const hasSelected = Array.isArray(input.selected) && input.selected.some(s => typeof s === 'string' && s.trim() !== '')
      const hasCustom = typeof input.custom === 'string' && input.custom.trim() !== ''
      if (!hasAnswersArr && !hasSelected && !hasCustom) {
        throw new ResearchServiceError(
          'EMPTY_ANSWER',
          'reply_question requires non-empty answers[], selected options, or custom text',
        )
      }
    }

    const pending = job.pendingQuestion
    const promptText = formatCallerAnswerPrompt(pending, input)
    const now = new Date().toISOString()
    const { pendingQuestion: _dropped, ...withoutPending } = job
    const resumedRecord: JobRecord = {
      ...withoutPending,
      status: 'queued',
      updatedAt: now,
      hitlLog: [
        ...job.hitlLog,
        {
          at: now,
          cardKind: pending.cardKind,
          resolution: 'caller_replied',
          detail: input.action === 'use_recommended' ? 'use_recommended' : 'reply_question',
        },
      ],
    }
    this.persist(resumedRecord)
    this.enqueueExecution(job.jobId, promptText, true)
    return this.jobs.get(job.jobId) ?? resumedRecord
  }

  /** 按硬化路径读取指定任务的单类工件原文（供 `research_report` 与 MCP Resources 共享）。 */
  readJobArtifactRaw(
    jobId: string,
    artifact: ReportArtifactKind,
    evidenceId?: string,
  ): {
    readonly job: JobRecord
    readonly inspected: ReturnType<typeof inspectBundleState>
    readonly text: string
    readonly mimeType: string
    readonly resourceUri: string
  } {
    const job = this.assertValidJobId(jobId)
    const inspected = inspectBundleState(job.workspaceDir, {
      preferredSlug: job.bundleSlug ?? job.report?.bundleSlug ?? null,
      delivered: job.status === 'delivered',
      fallbackText: job.report?.content ?? null,
    })
    const bundleDir = inspected.bundleDir

    const safeRead = (relPath: string): string | null => {
      if (bundleDir === null) return null
      try {
        const res = readBundleFileSafe(bundleDir, relPath)
        return res.exists ? res.content : null
      } catch (error) {
        if (error instanceof ArtifactReadError) {
          throw new ResearchServiceError(error.code, error.message)
        }
        throw error
      }
    }

    if (artifact === 'evidence_list') {
      const payload = {
        jobId: job.jobId,
        bundleSlug: inspected.slug,
        count: inspected.evidenceFilenames.length,
        gapCards: inspected.gapCount,
        items: inspected.evidenceFilenames.map((file) => {
          const meta = inspected.evidenceCards.find(c => c.file === file)
          const itemEvidenceId = file.replace(/\.md$/i, '')
          return {
            evidenceId: itemEvidenceId,
            file,
            title: meta?.title ?? null,
            sourceUrl: meta?.sourceUrl ?? null,
            sourceTier: meta?.sourceTier ?? 'unknown',
            quality: meta?.quality ?? 'unknown',
            lens: meta?.lens ?? null,
            publisher: meta?.publisher ?? null,
            resourceUri: `deep-research://jobs/${job.jobId}/evidence/${itemEvidenceId}`,
          }
        }),
      }
      return {
        job,
        inspected,
        text: JSON.stringify(payload, null, 2),
        mimeType: 'application/json',
        resourceUri: `deep-research://jobs/${job.jobId}/evidence`,
      }
    }

    if (artifact === 'evidence') {
      if (typeof evidenceId !== 'string' || evidenceId.trim() === '') {
        throw new ResearchServiceError('MISSING_EVIDENCE_ID', 'artifact="evidence" requires a non-empty evidenceId')
      }
      let filename: string
      try {
        filename = normalizeEvidenceFilename(evidenceId)
      } catch (error) {
        if (error instanceof ArtifactReadError) throw new ResearchServiceError(error.code, error.message)
        throw error
      }
      const text = safeRead(`evidence/${filename}`)
      if (text === null) {
        throw new ResearchServiceError('ARTIFACT_NOT_FOUND', `Evidence card not found: ${filename}`)
      }
      return {
        job,
        inspected,
        text,
        mimeType: 'text/markdown',
        resourceUri: `deep-research://jobs/${job.jobId}/evidence/${filename.replace(/\.md$/i, '')}`,
      }
    }

    if (artifact === 'readiness') {
      const rawJson = safeRead('review/readiness.json')
      const text = rawJson ?? JSON.stringify({
        status: inspected.readinessDetails.status,
        verdict: inspected.readinessDetails.verdict,
        conditional: inspected.readinessDetails.conditional,
        counts: inspected.readinessDetails.counts,
        summary: inspected.readinessDetails.summary,
      }, null, 2)
      return {
        job,
        inspected,
        text,
        mimeType: 'application/json',
        resourceUri: `deep-research://jobs/${job.jobId}/readiness`,
      }
    }

    if (artifact === 'review') {
      const text = safeRead('review.md')
      if (text === null) {
        throw new ResearchServiceError('ARTIFACT_NOT_FOUND', `review.md is not available for job ${job.jobId}`)
      }
      return {
        job,
        inspected,
        text,
        mimeType: 'text/markdown',
        resourceUri: `deep-research://jobs/${job.jobId}/review`,
      }
    }

    if (artifact === 'findings') {
      const text = safeRead('findings.md')
      if (text === null) {
        throw new ResearchServiceError('ARTIFACT_NOT_FOUND', `findings.md is not available for job ${job.jobId}`)
      }
      return {
        job,
        inspected,
        text,
        mimeType: 'text/markdown',
        resourceUri: `deep-research://jobs/${job.jobId}/findings`,
      }
    }

    if (artifact === 'final') {
      const rel = inspected.finalFiles.audit
      const text = (rel !== null ? safeRead(rel) : null) ?? job.report?.content ?? null
      if (text === null) {
        throw new ResearchServiceError('ARTIFACT_NOT_FOUND', `Final audit report is not available for job ${job.jobId}`)
      }
      return {
        job,
        inspected,
        text,
        mimeType: 'text/markdown',
        resourceUri: `deep-research://jobs/${job.jobId}/report`,
      }
    }

    // artifact === 'readable' (默认主报告：按 preferredFinalFiles 优先同版读者版，否则新版审计版，半交付回退 findings/review)
    const primaryRel = inspected.finalFiles.preferred
      ?? inspected.finalFiles.audit
      ?? (job.status === 'partial_unverified' ? 'findings.md' : null)
    let text = primaryRel !== null ? safeRead(primaryRel) : null
    if (text === null && job.status === 'partial_unverified') {
      text = safeRead('review.md')
    }
    text ??= job.report?.content ?? null
    if (text === null) {
      throw new ResearchServiceError('ARTIFACT_NOT_FOUND', `No report artifact found on disk for job ${job.jobId}`)
    }
    return {
      job,
      inspected,
      text,
      mimeType: 'text/markdown',
      resourceUri: `deep-research://jobs/${job.jobId}/report`,
    }
  }

  /**
   * V2 分层报告与工件检索（D4/N20/N21/N22）：
   *   - 默认 `view: "brief"`（真摘要 + Critic 质量徽章 + 目录大纲 + 6,000 字预览 + `hasMore`/`nextOffset`）；
   *   - 支持 `view: "full"`（分页续读完整报告，支持 `section` 按节抽取）与 `view: "artifact"`（下钻 `findings`/`review`/`readiness`/`evidence_list`/`evidence`）；
   *   - 默认零本机绝对路径泄露（仅显式 `exposeLocalPaths: true` 输出 `localPaths`）；
   *   - `partial_unverified` 强制置顶 `[!WARNING] UNVERIFIED PARTIAL DRAFT` 警示横幅。
   */
  getReportView(jobId: string, options: ReportQueryOptions = {}): JobReportView {
    const job = this.assertValidJobId(jobId)
    if ((job.status !== 'delivered' && job.status !== 'partial_unverified') || job.report === undefined) {
      throw new ResearchServiceError(
        'REPORT_NOT_READY',
        `Report is not available while job ${job.jobId} is in status "${job.status}"`,
      )
    }

    const view: ReportViewMode = options.view ?? 'brief'
    const artifact: ReportArtifactKind = view === 'artifact'
      ? (options.artifact ?? 'evidence_list')
      : (options.artifact ?? 'readable')
    const defaultLimit = view === 'brief' ? DEFAULT_BRIEF_MAX_CHARS : DEFAULT_FULL_MAX_CHARS
    const maxChars = options.maxChars ?? defaultLimit
    const offset = options.offset ?? 0

    const raw = this.readJobArtifactRaw(jobId, artifact, options.evidenceId)
    let body = raw.text

    if (typeof options.section === 'string' && options.section.trim() !== '' && raw.mimeType === 'text/markdown') {
      const extracted = extractMarkdownSection(body, options.section)
      if (extracted === null) {
        throw new ResearchServiceError(
          'SECTION_NOT_FOUND',
          `Section matching "${options.section}" not found in artifact "${artifact}"`,
        )
      }
      body = extracted
    }

    const isUnverified = job.status === 'partial_unverified'
    if (isUnverified && raw.mimeType === 'text/markdown' && !body.startsWith(PARTIAL_UNVERIFIED_BANNER)) {
      body = `${PARTIAL_UNVERIFIED_BANNER}\n\n${body}`
    }

    const paged = paginateArtifactText({
      fullText: body,
      offset,
      maxChars,
      jobId: job.jobId,
      view,
      artifact,
      resourceUri: raw.resourceUri,
      ...(options.section !== undefined ? { section: options.section } : {}),
      ...(options.evidenceId !== undefined ? { evidenceId: options.evidenceId } : {}),
    })

    const outline = view === 'brief' && raw.mimeType === 'text/markdown'
      ? extractMarkdownOutline(raw.text)
      : undefined
    const readinessDetails = raw.inspected.readinessDetails
    const verified = job.status === 'delivered' && (job.report.verified ?? raw.inspected.verified)
    const verificationWarning = isUnverified
      ? (job.report.disclaimer ?? `Critic verification did not pass (${readinessDetails.summary}). Disclose unverified status before citing.`)
      : undefined

    const nextAction = paged.hasMore
      ? `Content truncated (${paged.returnedChars}/${paged.totalChars} chars). Call research_report(jobId=${JSON.stringify(job.jobId)}, view=${JSON.stringify(view === 'brief' ? 'full' : view)}, artifact=${JSON.stringify(artifact)}, offset=${String(paged.nextOffset)}) to continue, or inspect evidence via artifact="evidence_list".`
      : (view === 'brief'
          ? `Brief view complete. Pass view="full" for complete prose or view="artifact" (artifact="evidence_list"|"review"|"readiness") to inspect sources and Critic audit.`
          : 'Full artifact delivered. Inspect artifact="evidence_list" or artifact="review" if source verification is needed.')

    const shouldExposeLocalPaths = options.exposeLocalPaths ?? this.exposeLocalPaths
    return {
      jobId: job.jobId,
      status: job.status,
      verified,
      readiness: job.report.readiness,
      readinessDetails,
      ...(raw.inspected.claimsSummary !== null ? { claimsSummary: raw.inspected.claimsSummary } : {}),
      ...(verificationWarning !== undefined ? { verificationWarning } : {}),
      view,
      artifact,
      summary: job.report.summary || raw.inspected.executiveSummary,
      ...(outline !== undefined ? { outline } : {}),
      content: paged.content,
      offset: paged.offset,
      returnedChars: paged.returnedChars,
      totalChars: paged.totalChars,
      truncated: paged.hasMore,
      hasMore: paged.hasMore,
      nextOffset: paged.nextOffset,
      availableArtifacts: raw.inspected.availableArtifacts,
      resourceUri: raw.resourceUri,
      ...(shouldExposeLocalPaths
        ? {
            localPaths: {
              bundleDir: job.report.bundleDir,
              finalPath: job.report.finalPath,
              readablePath: job.report.readablePath,
              readinessPath: job.report.readinessPath,
            },
          }
        : {}),
      nextAction,
    }
  }

  /**
   * 兼容 V1 的便捷读取包装（供既有内部调用方/单元测试平滑过渡；底层复用 `getReportView` 硬化读取器）。
   */
  getReport(jobId: string, maxChars = DEFAULT_FULL_MAX_CHARS): {
    readonly jobId: string
    readonly status: 'delivered' | 'partial_unverified'
    readonly report: {
      readonly status: 'delivered' | 'partial_unverified'
      readonly bundleDir: string | null
      readonly finalPath: string | null
      readonly readablePath: string | null
      readonly readinessPath: string | null
      readonly readiness: 'PASS' | 'FAIL' | 'UNKNOWN'
      readonly summary: string
      readonly content: string
      readonly disclaimer?: string
    }
    readonly truncated: boolean
    readonly totalChars: number
  } {
    const job = this.assertValidJobId(jobId)
    const view = this.getReportView(jobId, { view: 'full', maxChars, exposeLocalPaths: true })
    return {
      jobId: view.jobId,
      status: view.status,
      report: {
        status: view.status,
        bundleDir: job.report?.bundleDir ?? null,
        finalPath: job.report?.finalPath ?? null,
        readablePath: job.report?.readablePath ?? null,
        readinessPath: job.report?.readinessPath ?? null,
        readiness: view.readiness,
        summary: view.summary,
        content: view.content,
        ...(view.verificationWarning !== undefined ? { disclaimer: view.verificationWarning } : {}),
      },
      truncated: view.truncated,
      totalChars: view.totalChars,
    }
  }

  /** 等待某条任务进入非活跃态（`suspended` / `delivered` / `partial_unverified` / `failed` / `aborted`），供测试与 CLI 工具用。 */
  async waitForQuiescent(jobId: string, timeoutMs = 60_000): Promise<JobRecord> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const job = this.assertValidJobId(jobId)
      if (job.status !== 'queued' && job.status !== 'running') {
        const inflight = this.inflightTasks.get(jobId)
        if (inflight !== undefined) await inflight.catch(() => { /* @silent-catch: 终态已落盘，等待收尾 promise 结束不二次抛错 */ })
        return this.assertValidJobId(jobId)
      }
      const inflight = this.inflightTasks.get(jobId)
      if (inflight !== undefined) {
        await Promise.race([inflight.catch(() => { /* @silent-catch: 轮询状态由 job.json 裁决，不在竞速里吞掉最终错误码 */ }), new Promise(res => setTimeout(res, 50))])
      } else {
        await new Promise(res => setTimeout(res, 20))
      }
    }
    throw new ResearchServiceError('WAIT_TIMEOUT', `Timed out waiting for job ${jobId} to reach quiescent state`)
  }

  private async abortJob(job: JobRecord, reason: string): Promise<JobRecord> {
    if (isTerminalStatus(job.status)) {
      return job
    }
    for (let i = this.queue.length - 1; i >= 0; i -= 1) {
      if (this.queue[i]?.jobId === job.jobId) this.queue.splice(i, 1)
    }
    const controller = this.activeControllers.get(job.jobId)
    if (controller !== undefined) {
      controller.abort(new Error(reason))
    }
    const inflight = this.inflightTasks.get(job.jobId)
    if (inflight !== undefined) {
      await inflight.catch(() => { /* @silent-catch: abort 流程只等待在飞任务清理完成，错误态由 job 记录权威表达 */ })
    }
    const latest = this.jobs.get(job.jobId) ?? job
    if (latest.status === 'aborted') return latest
    const { pendingQuestion: _dropped, ...rest } = latest
    const aborted: JobRecord = {
      ...rest,
      status: 'aborted',
      updatedAt: new Date().toISOString(),
      error: { code: 'ABORTED', message: reason },
    }
    this.persist(aborted)
    return aborted
  }

  private enqueueExecution(jobId: string, promptText: string, resume: boolean): void {
    this.queue.push({ jobId, promptText, resume })
    this.pumpQueue()
  }

  private pumpQueue(): void {
    while (!this.disposed && this.activeCount < this.maxConcurrentJobs && this.queue.length > 0) {
      const next = this.queue.shift()
      if (next === undefined) break
      const current = this.jobs.get(next.jobId)
      if (current === undefined || current.status === 'aborted') continue
      this.activeCount += 1
      const controller = new AbortController()
      this.activeControllers.set(next.jobId, controller)
      const running: JobRecord = {
        ...current,
        status: 'running',
        updatedAt: new Date().toISOString(),
      }
      this.persist(running)

      const task = this.runSingle(running, next.promptText, next.resume, controller.signal)
        .finally(() => {
          this.activeControllers.delete(next.jobId)
          this.inflightTasks.delete(next.jobId)
          this.activeCount = Math.max(0, this.activeCount - 1)
          this.pumpQueue()
        })
      this.inflightTasks.set(next.jobId, task)
    }
  }

  private async runSingle(
    job: JobRecord,
    promptText: string,
    resume: boolean,
    signal: AbortSignal,
  ): Promise<void> {
    let outcome: RunnerOutcome
    let liveHitlCount = 0
    const totalBudget = job.preferences.maxDurationMs
    const remainingDurationMs = totalBudget !== undefined
      ? Math.max(0, totalBudget - Math.max(0, Date.now() - Date.parse(job.createdAt)))
      : undefined
    try {
      outcome = await this.runner.execute({
        job,
        signal,
        promptText,
        resume,
        ...(remainingDurationMs !== undefined ? { remainingDurationMs } : {}),
        onHitlEvent: (entry) => {
          liveHitlCount += 1
          const cur = this.jobs.get(job.jobId)
          if (cur === undefined || cur.status === 'aborted') return
          this.persist({
            ...cur,
            updatedAt: new Date().toISOString(),
            hitlLog: [...cur.hitlLog, entry],
          })
        },
        onProgress: (update) => {
          const cur = this.jobs.get(job.jobId)
          if (cur === undefined || cur.status === 'aborted') return
          const nextSlug = update.slug ?? cur.bundleSlug ?? null
          const nextStage = update.stage ?? cur.liveStage
          const nextGuard = update.guardBlock !== undefined ? update.guardBlock : cur.liveGuardBlock
          const nextGuardMsg = update.guardMessage !== undefined ? update.guardMessage : cur.liveGuardMessage
          if (
            nextSlug === (cur.bundleSlug ?? null)
            && nextStage === cur.liveStage
            && nextGuard === cur.liveGuardBlock
            && nextGuardMsg === cur.liveGuardMessage
          ) {
            return
          }
          this.persist({
            ...cur,
            bundleSlug: nextSlug,
            ...(nextStage !== undefined ? { liveStage: nextStage } : {}),
            ...(nextGuard !== undefined ? { liveGuardBlock: nextGuard } : {}),
            ...(nextGuardMsg !== undefined ? { liveGuardMessage: nextGuardMsg } : {}),
            updatedAt: new Date().toISOString(),
          })
        },
      })
    } catch (error) {
      outcome = {
        kind: 'failed',
        code: 'RUNNER_UNCAUGHT_ERROR',
        message: error instanceof Error ? error.message : String(error),
      }
    }

    const latest = this.jobs.get(job.jobId) ?? job
    if (latest.status === 'aborted') return

    const now = new Date().toISOString()
    if (outcome.kind === 'completed') {
      const { pendingQuestion: _p, error: _e, ...rest } = latest
      this.persist({
        ...rest,
        bundleSlug: outcome.report.bundleSlug ?? latest.bundleSlug ?? null,
        liveStage: 'delivered',
        status: 'delivered',
        updatedAt: now,
        autoReruns: outcome.autoReruns ?? latest.autoReruns,
        hitlLog: liveHitlCount > 0 || outcome.hitlLogDelta === undefined
          ? latest.hitlLog
          : [...latest.hitlLog, ...outcome.hitlLogDelta],
        report: outcome.report,
      })
      return
    }

    if (outcome.kind === 'suspended') {
      const { error: _e, ...rest } = latest
      this.persist({
        ...rest,
        status: 'suspended_waiting_caller',
        updatedAt: now,
        autoReruns: outcome.autoReruns,
        hitlLog: liveHitlCount > 0 ? latest.hitlLog : [...latest.hitlLog, ...outcome.hitlLogDelta],
        pendingQuestion: outcome.pendingQuestion,
      })
      return
    }

    if (outcome.kind === 'partial_unverified') {
      const { pendingQuestion: _p, error: _e, liveStage: _ls, ...rest } = latest
      this.persist({
        ...rest,
        bundleSlug: outcome.report.bundleSlug ?? latest.bundleSlug ?? null,
        status: 'partial_unverified',
        updatedAt: now,
        autoReruns: outcome.autoReruns,
        hitlLog: liveHitlCount > 0 ? latest.hitlLog : [...latest.hitlLog, ...outcome.hitlLogDelta],
        report: outcome.report,
      })
      return
    }

    if (outcome.kind === 'aborted') {
      const { pendingQuestion: _p, liveStage: _ls, ...rest } = latest
      this.persist({
        ...rest,
        status: 'aborted',
        updatedAt: now,
        error: { code: 'ABORTED', message: outcome.reason },
      })
      return
    }

    const { pendingQuestion: _p, liveStage: _ls, ...rest } = latest
    this.persist({
      ...rest,
      status: 'failed',
      updatedAt: now,
      error: { code: outcome.code, message: outcome.message },
    })
  }

  /** 服务退出 / stdin EOF 时调用：取消全部在飞任务并收割底层全部子进程（N7）。 */
  async dispose(): Promise<void> {
    this.disposed = true
    this.queue.length = 0
    for (const [jobId, listeners] of [...this.changeListeners.entries()]) {
      const rec = this.jobs.get(jobId)
      if (rec !== undefined) {
        for (const cb of [...listeners]) {
          try { cb(rec) } catch { /* @silent-catch: dispose 唤醒阶段忽略单个监听异常 */ }
        }
      }
    }
    this.changeListeners.clear()
    for (const controller of this.activeControllers.values()) {
      controller.abort(new Error('service_disposed'))
    }
    await Promise.allSettled([...this.inflightTasks.values()])
    await this.runner.disposeAll()
  }
}
