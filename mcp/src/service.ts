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
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseStrictJson } from 'dsh-deep-research-pack/domain'
import { atomicWriteJson } from './atomic-fs.ts'
import {
  ArtifactReadError,
  evidenceIdOf,
  extractMarkdownOutline,
  extractMarkdownSection,
  inspectBundleState,
  normalizeEvidenceFilename,
  normalizeEvidenceFilenameExact,
  nextCallArgs,
  paginateArtifactText,
  readBundleFileSafe,
  withPartialUnverifiedBanner,
  type ContinuationCall,
} from './artifacts.ts'
import {
  JOB_ID_RE,
  parsePersistedJobRecord,
} from './internal/job-persistence.ts'
import {
  computeRequestFingerprint,
  legacyRequestFingerprint,
  mergeHitlLog,
  requestFingerprintMatches,
  sanitizeHostPaths,
  verifiedOf,
} from './internal/job-fingerprint.ts'
import {
  ResearchServiceError,
  formatCallerAnswerPrompt,
  formatInitialPrompt,
  isActiveOrSuspended,
  isTerminalStatus,
  nextActionForStatus,
  statusViewSignature,
  validateReplyQuestionInput,
} from './internal/answer-format.ts'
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

export { JOB_ID_RE, ResearchServiceError, computeRequestFingerprint, formatCallerAnswerPrompt, sanitizeHostPaths }

const DEFAULT_MAX_QUEUED_JOBS = 20
const DEFAULT_JOB_TTL_HOURS = 168
const DEFAULT_MAX_RETAINED_JOBS = 200
const DEFAULT_BRIEF_MAX_CHARS = 6_000
const DEFAULT_FULL_MAX_CHARS = 12_000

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
  private readonly abortingJobs = new Set<string>()
  private readonly queue: Array<{ readonly jobId: string; readonly promptText: string; readonly resume: boolean }> = []
  private readonly changeListeners = new Map<string, Set<(job: JobRecord) => void>>()
  private readonly sharedPollTimers = new Map<string, ReturnType<typeof setInterval>>()
  private readonly sharedPollCheckers = new Map<string, Set<() => void>>()
  /** service 级 dispose 唤醒集合：不等记录差分，dispose 落定终态后立即结束全部长轮询等待者（BUG-945）。 */
  private readonly disposeWaiters = new Set<() => void>()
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
        const strictJob = parseStrictJson(readFileSync(file, 'utf8'))
        if (!strictJob.ok) continue
        // BUG-1077 + 边界强解析：持久化 jobId/workspaceDir/枚举/数组结构逐项校验，畸形记录 fail-closed 忽略。
        const parsed = parsePersistedJobRecord(strictJob.value, entry.name, dir)
        if (parsed === null) continue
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

  /** 两条入队路径（inquire + answer resume）共用的等待队列容量判据（BUG-947）。 */
  private assertQueueCapacity(): void {
    if (this.queue.length >= this.maxQueuedJobs) {
      throw new ResearchServiceError(
        'QUEUE_SATURATED',
        `Research queue is saturated (${this.queue.length}/${this.maxQueuedJobs} queued). Retry later or abort obsolete jobs.`,
      )
    }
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
      ...(input.hitlMode !== undefined ? { hitlMode: input.hitlMode } : {}),
      preferences,
    })
    const legacyResolvedFingerprint = legacyRequestFingerprint({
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
          if (!requestFingerprintMatches(existing, {
            fingerprint,
            legacyResolvedFingerprint,
            hitlModeSpecified: input.hitlMode !== undefined,
          })) {
            throw new ResearchServiceError(
              'IDEMPOTENCY_CONFLICT',
              `idempotencyKey "${idempotencyKey}" is already bound to a different request payload (existing jobId=${existing.jobId})`,
            )
          }
          return { job: existing, deduplicated: true }
        }
      }
    }

    this.assertQueueCapacity()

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
    // BUG-1074 / BUG-1108：持久化报告快照优先，避免同一响应混拼持久化 readinessDetails 与活盘 claimsSummary。
    const readinessDetails = job.report?.readinessDetails ?? inspected.readinessDetails
    const claimsSummary = job.report !== undefined
      ? (job.report.claimsSummary ?? null)
      : inspected.claimsSummary
    const verified = verifiedOf(job)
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
      ...(claimsSummary !== null ? { claimsSummary } : {}),
      ...(job.report !== undefined ? { summary: job.report.summary } : {}),
      ...(job.pendingQuestion !== undefined ? { pendingQuestion: job.pendingQuestion } : {}),
      ...(recommendedNextPollSec !== undefined ? { recommendedNextPollSec } : {}),
      nextAction,
      ...(job.error !== undefined
        ? { error: { code: job.error.code, message: sanitizeHostPaths(job.error.message) } }
        : {}),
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
    const startViewSignature = statusViewSignature(this.getStatusView(jobId))

    await new Promise<void>((resolveWait) => {
      let settled = false
      let progressTimer: ReturnType<typeof setInterval> | undefined

      const cleanup = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (progressTimer !== undefined) clearInterval(progressTimer)
        const checkers = this.sharedPollCheckers.get(jobId)
        if (checkers !== undefined) {
          checkers.delete(pollChecker)
          if (checkers.size === 0) {
            this.sharedPollCheckers.delete(jobId)
            const shared = this.sharedPollTimers.get(jobId)
            if (shared !== undefined) {
              clearInterval(shared)
              this.sharedPollTimers.delete(jobId)
            }
          }
        }
        this.disposeWaiters.delete(cleanup)
        const set = this.changeListeners.get(jobId)
        if (set !== undefined) {
          set.delete(onChange)
          if (set.size === 0) this.changeListeners.delete(jobId)
        }
        signal?.removeEventListener('abort', onAbort)
        resolveWait()
      }

      const recordChanged = (updated: JobRecord): boolean => (
        updated.status !== startStatus
        || updated.liveStage !== startStage
        || updated.hitlLog.length !== startHitlLen
      )
      const derivedViewChanged = (): boolean => (
        statusViewSignature(this.getStatusView(jobId)) !== startViewSignature
      )

      const onAbort = () => { cleanup() }
      const onChange = (updated: JobRecord) => {
        if (recordChanged(updated)) { cleanup(); return }
        try {
          if (derivedViewChanged()) cleanup()
        } catch {
          cleanup()
        }
      }

      let set = this.changeListeners.get(jobId)
      if (set === undefined) {
        set = new Set()
        this.changeListeners.set(jobId, set)
      }
      set.add(onChange)
      this.disposeWaiters.add(cleanup)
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

      // BUG-954 / BUG-1075：按 jobId 共享单一低频轮询器（1s），仅在有活跃 waiter 时存活，
      // 消除每 waiter 10Hz 同步全盘 inspectBundleState 放大 FS DoS。
      const pollChecker = () => {
        try {
          if (derivedViewChanged()) cleanup()
        } catch {
          cleanup()
        }
      }
      let checkers = this.sharedPollCheckers.get(jobId)
      if (checkers === undefined) {
        checkers = new Set()
        this.sharedPollCheckers.set(jobId, checkers)
      }
      checkers.add(pollChecker)
      if (!this.sharedPollTimers.has(jobId)) {
        const sharedTimer = setInterval(() => {
          const active = this.sharedPollCheckers.get(jobId)
          if (active === undefined || active.size === 0) return
          for (const check of [...active]) check()
        }, 1_000)
        sharedTimer.unref()
        this.sharedPollTimers.set(jobId, sharedTimer)
      }

      const timer = setTimeout(cleanup, boundedSec * 1_000)

      // 防止注册监听前状态已变化的竞态
      const current = this.jobs.get(jobId)
      if (
        current === undefined
        || recordChanged(current)
        || derivedViewChanged()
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
      verified: verifiedOf(j),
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
    // BUG-1125：拒绝 abort / use_recommended 携带冲突多余参数，严禁静默丢弃。
    const rawInput = input as Record<string, unknown>
    if (input.action === 'abort' || input.action === 'use_recommended') {
      for (const forbidden of ['answers', 'selected', 'custom']) {
        if (rawInput[forbidden] !== undefined) {
          throw new ResearchServiceError(
            'INVALID_ARGUMENT',
            `Parameter "${forbidden}" is not allowed for action "${input.action}"`,
          )
        }
      }
    }
    // BUG-1181：reply_question 禁止 answers[] 与顶层 selected/custom 混传（防静默丢弃约束）。
    if (input.action === 'reply_question' && Array.isArray(input.answers) && input.answers.length > 0) {
      for (const forbidden of ['selected', 'custom']) {
        if (rawInput[forbidden] !== undefined) {
          throw new ResearchServiceError(
            'INVALID_ARGUMENT',
            `Parameter "${forbidden}" cannot be combined with "answers" for action "reply_question"`,
          )
        }
      }
    }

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
      const recommendations = job.pendingQuestion.recommendedAnswers
      const recommendationIds = recommendations.map(item => item.id.trim())
      // BUG-964：空 selected/custom 的推荐不是「明确推荐」；必须每题恰好一条且非空。
      const recommendationComplete = recommendations.length === job.pendingQuestion.questions.length
        && new Set(recommendationIds).size === recommendationIds.length
        && job.pendingQuestion.questions.every(question => {
          const item = recommendations.find(candidate => candidate.id.trim() === question.id.trim())
          if (item === undefined) return false
          return item.selected.some(value => value.trim() !== '')
            || (typeof item.custom === 'string' && item.custom.trim() !== '')
        })
      if (job.pendingQuestion.mustAskUser || !recommendationComplete) {
        throw new ResearchServiceError(
          'NO_RECOMMENDED_ANSWER',
          `Pending question "${job.pendingQuestion.questionId}" has no complete explicit recommended answers (mustAskUser=${String(job.pendingQuestion.mustAskUser)}, covered=${job.pendingQuestion.recommendedAnswers.length}/${job.pendingQuestion.questions.length}). Use action="reply_question" with explicit answers after confirming with the user.`,
        )
      }
    } else {
      validateReplyQuestionInput(job.pendingQuestion, input)
    }

    // BUG-947：resume 也是入队路径，必须与 inquire 过同一容量判据；饱和时不改挂起记录。
    this.assertQueueCapacity()

    const pending = job.pendingQuestion
    const promptText = formatCallerAnswerPrompt(pending, input)
    const now = new Date().toISOString()
    // BUG-950：恢复时清掉上一次挂起残留的 liveStage/guard 投影，由盘面或后续 onProgress 重新给出。
    const {
      pendingQuestion: _dropped,
      liveStage: _staleLiveStage,
      liveGuardBlock: _staleLiveGuardBlock,
      liveGuardMessage: _staleLiveGuardMessage,
      ...withoutPending
    } = job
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
          const itemEvidenceId = evidenceIdOf(file)
          return {
            evidenceId: itemEvidenceId,
            file,
            title: meta?.title ?? null,
            sourceUrl: meta?.sourceUrl ?? null,
            sourceTier: meta?.sourceTier ?? 'unknown',
            quality: meta?.quality ?? 'unknown',
            lens: meta?.lens ?? null,
            publisher: meta?.publisher ?? null,
            resourceUri: `deep-research://jobs/${job.jobId}/evidence/${encodeURIComponent(itemEvidenceId)}`,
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
      let text = safeRead(`evidence/${filename}`)
      if (text === null) {
        // BUG-1223：evidence_list 的 id 可能是带前导/尾随空格的全文件名；trim 后找不到时
        // 再按精确文件名回读（list↔read 必须同一映射）。
        try {
          const exact = normalizeEvidenceFilenameExact(evidenceId)
          if (exact !== filename) {
            const exactText = safeRead(`evidence/${exact}`)
            if (exactText !== null) { filename = exact; text = exactText }
          }
        } catch { /* @silent-catch: 精确文件名不合法时保留原始 NOT_FOUND */ }
      }
      if (text === null) {
        throw new ResearchServiceError('ARTIFACT_NOT_FOUND', `Evidence card not found: ${filename}`)
      }
      return {
        job,
        inspected,
        text,
        mimeType: 'text/markdown',
        resourceUri: `deep-research://jobs/${job.jobId}/evidence/${encodeURIComponent(filename.replace(/\.md$/i, ''))}`,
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
      const onDisk = rel !== null ? safeRead(rel) : null
      let text = onDisk !== null && onDisk.trim() !== '' ? onDisk : null
      if (text === null) {
        const fallback = job.report?.content ?? null
        if (fallback !== null && fallback.trim() !== '') text = fallback
      }
      if (text === null) {
        throw new ResearchServiceError('ARTIFACT_NOT_FOUND', `Final audit report is not available for job ${job.jobId}`)
      }
      return {
        job,
        inspected,
        text,
        mimeType: 'text/markdown',
        // BUG-982：final 与 readable 是不同工件，必须各有可 round-trip 的独立资源 URI。
        resourceUri: `deep-research://jobs/${job.jobId}/final`,
      }
    }

    // artifact === 'readable' (默认主报告：按 preferredFinalFiles 优先同版读者版，否则新版审计版，半交付回退 findings/review)
    const primaryRel = inspected.finalFiles.preferred
      ?? inspected.finalFiles.audit
      ?? (job.status === 'partial_unverified' ? 'findings.md' : null)
    const candidates: string[] = []
    if (primaryRel !== null) candidates.push(primaryRel)
    if (inspected.finalFiles.audit !== null && inspected.finalFiles.audit !== primaryRel) {
      candidates.push(inspected.finalFiles.audit)
    }
    if (job.status === 'partial_unverified') {
      if (primaryRel !== 'findings.md') candidates.push('findings.md')
      candidates.push('review.md')
    }
    // BUG-956：0 字节/纯空白的 preferred reader 不是可用内容 → 回退 audit，再回退 report.content。
    let text: string | null = null
    for (const rel of candidates) {
      const candidate = safeRead(rel)
      if (candidate !== null && candidate.trim() !== '') {
        text = candidate
        break
      }
    }
    if (text === null) {
      const fallback = job.report?.content ?? null
      if (fallback !== null && fallback.trim() !== '') text = fallback
    }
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

    if (typeof options.section === 'string' && options.section.trim() !== '') {
      if (raw.mimeType !== 'text/markdown') {
        throw new ResearchServiceError(
          'INVALID_ARGUMENT',
          `Parameter "section" is not supported for non-markdown artifact "${artifact}" (${raw.mimeType})`,
        )
      }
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
    body = withPartialUnverifiedBanner(body, { status: job.status, mimeType: raw.mimeType })

    // BUG-949：续读参数唯一事实源——nextAction 与分页尾注都从它构造，section/evidenceId 不丢。
    const continuation: ContinuationCall = {
      jobId: job.jobId,
      view,
      artifact,
      ...(typeof options.section === 'string' && options.section.trim() !== '' ? { section: options.section } : {}),
      ...(options.evidenceId !== undefined ? { evidenceId: options.evidenceId } : {}),
    }

    const paged = paginateArtifactText({
      fullText: body,
      offset,
      maxChars,
      jobId: job.jobId,
      view,
      artifact,
      resourceUri: raw.resourceUri,
      ...(continuation.section !== undefined ? { section: continuation.section } : {}),
      ...(continuation.evidenceId !== undefined ? { evidenceId: continuation.evidenceId } : {}),
    })

    const outline = view === 'brief' && raw.mimeType === 'text/markdown'
      ? extractMarkdownOutline(raw.text)
      : undefined
    // BUG-1074 / BUG-1108：与 getStatusView 共用持久化优先的 readinessDetails 与 claimsSummary 快照源。
    const readinessDetails = job.report.readinessDetails ?? raw.inspected.readinessDetails
    const claimsSummary = job.report.claimsSummary ?? null
    const verified = verifiedOf(job)
    const verificationWarning = isUnverified
      ? (job.report.disclaimer ?? `Critic verification did not pass (${readinessDetails.summary}). Disclose unverified status before citing.`)
      : undefined

    const nextAction = paged.hasMore
      ? `Content truncated (${paged.returnedChars}/${paged.totalChars} chars). Call research_report(${nextCallArgs(continuation, paged.nextOffset ?? 0)}) to continue, or inspect evidence via artifact="evidence_list".`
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
      ...(claimsSummary !== null ? { claimsSummary } : {}),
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
    this.abortingJobs.add(job.jobId)
    try {
      // BUG-1083：循环排空并 abort 所有因竞态新起的代际 controller，绝不留下孤儿 worker。
      for (;;) {
        for (let i = this.queue.length - 1; i >= 0; i -= 1) {
          if (this.queue[i]?.jobId === job.jobId) this.queue.splice(i, 1)
        }
        const controller = this.activeControllers.get(job.jobId)
        if (controller !== undefined && !controller.signal.aborted) {
          controller.abort(new Error(reason))
        }
        const inflight = this.inflightTasks.get(job.jobId)
        if (inflight === undefined) break
        await inflight.catch(() => { /* @silent-catch: abort 流程只等待在飞任务清理完成，错误态由 job 记录权威表达 */ })
        if (!this.activeControllers.has(job.jobId) && !this.inflightTasks.has(job.jobId)) {
          const hasQueued = this.queue.some(item => item.jobId === job.jobId)
          if (!hasQueued) break
        }
      }
      const latest = this.jobs.get(job.jobId) ?? job
      // BUG-953：await 期间 runSingle 可能已落 delivered/partial_unverified/failed 任一终态；终态不可逆。
      if (isTerminalStatus(latest.status)) return latest
      const { pendingQuestion: _dropped, ...rest } = latest
      const aborted: JobRecord = {
        ...rest,
        status: 'aborted',
        updatedAt: new Date().toISOString(),
        error: { code: 'ABORTED', message: sanitizeHostPaths(reason) },
      }
      this.persist(aborted)
      return aborted
    } finally {
      this.abortingJobs.delete(job.jobId)
    }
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
      if (current === undefined || current.status === 'aborted' || this.abortingJobs.has(next.jobId)) continue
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
          if (this.activeControllers.get(next.jobId) === controller) this.activeControllers.delete(next.jobId)
          if (this.inflightTasks.get(next.jobId) === task) this.inflightTasks.delete(next.jobId)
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
        hitlLog: mergeHitlLog(latest.hitlLog, outcome.hitlLogDelta),
        report: outcome.report,
      })
      return
    }

    if (outcome.kind === 'suspended') {
      // BUG-1083：若本代已收到 abort 信号或正在 aborting，禁止再落 suspended 唤醒 reply_question 竞态。
      if (signal.aborted || this.abortingJobs.has(job.jobId)) {
        const { pendingQuestion: _p, liveStage: _ls, ...rest } = latest
        this.persist({
          ...rest,
          status: 'aborted',
          updatedAt: now,
          error: { code: 'ABORTED', message: 'caller_aborted' },
        })
        return
      }
      const { error: _e, ...rest } = latest
      this.persist({
        ...rest,
        status: 'suspended_waiting_caller',
        updatedAt: now,
        autoReruns: outcome.autoReruns,
        hitlLog: mergeHitlLog(latest.hitlLog, outcome.hitlLogDelta),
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
        hitlLog: mergeHitlLog(latest.hitlLog, outcome.hitlLogDelta),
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
        error: { code: 'ABORTED', message: sanitizeHostPaths(outcome.reason) },
      })
      return
    }

    const { pendingQuestion: _p, liveStage: _ls, ...rest } = latest
    this.persist({
      ...rest,
      status: 'failed',
      updatedAt: now,
      error: { code: outcome.code, message: sanitizeHostPaths(outcome.message) },
    })
  }

  /** 服务退出 / stdin EOF 时调用：取消全部在飞任务并收割底层全部子进程（N7）。 */
  async dispose(): Promise<void> {
    this.disposed = true

    // BUG-946：清空 queue 前把排队中的 job 显式落终态，绝不能留下永远 queued 的僵尸。
    const disposedAt = new Date().toISOString()
    for (const jobId of new Set(this.queue.map(entry => entry.jobId))) {
      const queued = this.jobs.get(jobId)
      if (queued === undefined || isTerminalStatus(queued.status)) continue
      const { pendingQuestion: _dropped, ...rest } = queued
      this.persist({
        ...rest,
        status: 'aborted',
        updatedAt: disposedAt,
        error: { code: 'SERVICE_DISPOSED', message: 'ResearchService was disposed before this queued job started' },
      })
    }
    this.queue.length = 0
    for (const controller of this.activeControllers.values()) {
      controller.abort(new Error('service_disposed'))
    }
    await Promise.allSettled([...this.inflightTasks.values()])

    // BUG-945：在飞任务落终态后，用 service 级 dispose 信号立即唤醒全部长轮询等待者（不等计时器）。
    for (const wake of [...this.disposeWaiters]) {
      try { wake() } catch { /* @silent-catch: dispose 唤醒阶段忽略单个等待者异常 */ }
    }
    this.disposeWaiters.clear()
    for (const sharedTimer of this.sharedPollTimers.values()) clearInterval(sharedTimer)
    this.sharedPollTimers.clear()
    this.sharedPollCheckers.clear()
    this.changeListeners.clear()
    await this.runner.disposeAll()
  }
}
