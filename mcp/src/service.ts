/**
 * service.ts — `ResearchService`：任务状态机、原子 `job.json` 持久化、幂等去重、有界并发与隔离中止。
 *
 * 契约保障：
 *   - 每条任务独占 `<jobsRoot>/<jobId>/workspace` 工作区与 `<jobsRoot>/<jobId>/job.json`；
 *   - 写盘全部走同目录临时文件 + `renameSync` 原子替换（防半截 JSON）；
 *   - `idempotencyKey` 持久化进 `job.json` 并在构造时重建索引，重启/断连重发仍返回同一 `jobId`（N6）；
 *   - `maxConcurrentJobs` 信号量队列控制并发上限；`abort` 仅取消目标 `jobId` 的 `AbortController`，绝不干扰同在飞兄弟任务（N13）。
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type {
  AnswerInput,
  HitlMode,
  InquireInput,
  JobRecord,
  JobReportArtifact,
  PendingQuestion,
  ResearchRunner,
  RunnerOutcome,
} from './types.ts'

const JOB_ID_RE = /^drj_[a-z0-9_-]{4,64}$/i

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
  readonly defaultMaxAutoReruns?: number
  readonly defaultHitlMode?: HitlMode
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = resolve(filePath, '..')
  mkdirSync(dir, { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  renameSync(tmpPath, filePath)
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
  const selectedText = (answer.selected ?? []).join(', ')
  const customText = typeof answer.custom === 'string' ? answer.custom.trim() : ''
  const parts = [
    selectedText ? `已选=${selectedText}` : null,
    customText ? `补充说明=${customText}` : null,
  ].filter((x): x is string => x !== null)
  return `[外部调用方已回答问题，questionId=${pending.questionId}] ${parts.join('；')}\n请基于该回答继续推进研究。`
}

/** 异步研究任务状态机与调度中心。 */
export class ResearchService {
  readonly jobsRoot: string
  private readonly runner: ResearchRunner
  private readonly maxConcurrentJobs: number
  private readonly defaultMaxAutoReruns: number
  private readonly defaultHitlMode: HitlMode

  private readonly jobs = new Map<string, JobRecord>()
  private readonly idempotencyIndex = new Map<string, string>()
  private readonly activeControllers = new Map<string, AbortController>()
  private readonly inflightTasks = new Map<string, Promise<void>>()
  private readonly queue: Array<{ readonly jobId: string; readonly promptText: string; readonly resume: boolean }> = []
  private activeCount = 0
  private disposed = false

  constructor(options: ResearchServiceOptions) {
    this.jobsRoot = resolve(options.jobsRoot)
    this.runner = options.runner
    this.maxConcurrentJobs = Math.max(1, options.maxConcurrentJobs ?? 2)
    this.defaultMaxAutoReruns = Math.max(0, options.defaultMaxAutoReruns ?? 1)
    this.defaultHitlMode = options.defaultHitlMode ?? 'auto_all'
    mkdirSync(this.jobsRoot, { recursive: true })
    this.loadPersistedJobs()
  }

  private jobDir(jobId: string): string {
    return join(this.jobsRoot, jobId)
  }

  private jobFile(jobId: string): string {
    return join(this.jobDir(jobId), 'job.json')
  }

  private persist(record: JobRecord): void {
    this.jobs.set(record.jobId, record)
    if (record.idempotencyKey !== undefined && record.idempotencyKey !== '') {
      this.idempotencyIndex.set(record.idempotencyKey, record.jobId)
    }
    atomicWriteJson(this.jobFile(record.jobId), record)
  }

  private loadPersistedJobs(): void {
    if (!existsSync(this.jobsRoot)) return
    for (const entry of readdirSync(this.jobsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !JOB_ID_RE.test(entry.name)) continue
      const file = join(this.jobsRoot, entry.name, 'job.json')
      if (!existsSync(file)) continue
      try {
        const parsed = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as JobRecord
        if (typeof parsed.jobId !== 'string' || !JOB_ID_RE.test(parsed.jobId)) continue
        // 进程重启后，上次遗留的 queued/running 进程已不存在，显式标记为 failed（不假装还在跑）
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

  /** 提交新研究课题（支持 `idempotencyKey` 幂等重入），立即返回任务快照。 */
  inquire(input: InquireInput): { readonly job: JobRecord; readonly deduplicated: boolean } {
    if (this.disposed) {
      throw new ResearchServiceError('SERVICE_DISPOSED', 'ResearchService has been disposed')
    }
    const topic = input.topic.trim()
    if (topic.length === 0) {
      throw new ResearchServiceError('INVALID_TOPIC', 'topic must be a non-empty string')
    }
    const idempotencyKey = typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim() !== ''
      ? input.idempotencyKey.trim()
      : undefined

    if (idempotencyKey !== undefined) {
      const existingId = this.idempotencyIndex.get(idempotencyKey)
      if (existingId !== undefined) {
        const existing = this.jobs.get(existingId)
        if (existing !== undefined) {
          return { job: existing, deduplicated: true }
        }
      }
    }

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
      hitlMode: input.hitlMode ?? this.defaultHitlMode,
      preferences: input.preferences ?? {},
      ...(idempotencyKey !== undefined ? { idempotencyKey } : {}),
      workspaceDir,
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

  /** 查询单条任务当前状态（含挂起问题快照）。 */
  getStatus(jobId: string): JobRecord {
    return this.assertValidJobId(jobId)
  }

  /** 对挂起问题做决策（`reply_question` / `use_recommended`）或中止任务（`abort`）。 */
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

    if (input.action === 'reply_question') {
      const rawSelected: readonly unknown[] | null = Array.isArray(input.selected) ? input.selected : null
      const hasSelected = rawSelected !== null && rawSelected.some(s => typeof s === 'string' && s.trim() !== '')
      const hasCustom = typeof input.custom === 'string' && input.custom.trim() !== ''
      if (!hasSelected && !hasCustom) {
        throw new ResearchServiceError(
          'EMPTY_ANSWER',
          'reply_question requires non-empty selected options or custom text',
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

  /** 获取终稿报告（支持 `delivered` 与 `partial_unverified`，超长安全截断）。 */
  getReport(jobId: string, maxChars = 60_000): {
    readonly jobId: string
    readonly status: 'delivered' | 'partial_unverified'
    readonly report: JobReportArtifact
    readonly truncated: boolean
    readonly totalChars: number
  } {
    const job = this.assertValidJobId(jobId)
    if ((job.status !== 'delivered' && job.status !== 'partial_unverified') || job.report === undefined) {
      throw new ResearchServiceError(
        'REPORT_NOT_READY',
        `Report is not available while job ${job.jobId} is in status "${job.status}"`,
      )
    }
    const safeLimit = Math.max(256, Math.min(200_000, Math.trunc(maxChars)))
    const totalChars = job.report.content.length
    const truncated = totalChars > safeLimit
    const content = truncated ? `${job.report.content.slice(0, safeLimit)}\n\n...[truncated; read full file at ${job.report.readablePath ?? job.report.finalPath ?? 'bundle'}]` : job.report.content
    return {
      jobId: job.jobId,
      status: job.status,
      report: { ...job.report, content },
      truncated,
      totalChars,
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
    if (job.status === 'delivered' || job.status === 'partial_unverified' || job.status === 'aborted' || job.status === 'failed') {
      return job
    }
    // 1. 从等待队列中移除
    for (let i = this.queue.length - 1; i >= 0; i -= 1) {
      if (this.queue[i]?.jobId === job.jobId) this.queue.splice(i, 1)
    }
    // 2. 仅中止当前 job 的 AbortController（N13：零干扰同在飞兄弟任务）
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
    try {
      outcome = await this.runner.execute({
        job,
        signal,
        promptText,
        resume,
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
      })
    } catch (error) {
      outcome = {
        kind: 'failed',
        code: 'RUNNER_UNCAUGHT_ERROR',
        message: error instanceof Error ? error.message : String(error),
      }
    }

    const latest = this.jobs.get(job.jobId) ?? job
    // 如果外部已将本任务标记为 aborted，不再覆盖终态
    if (latest.status === 'aborted') return

    const now = new Date().toISOString()
    if (outcome.kind === 'completed') {
      const { pendingQuestion: _p, error: _e, ...rest } = latest
      this.persist({
        ...rest,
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
      const { pendingQuestion: _p, error: _e, ...rest } = latest
      this.persist({
        ...rest,
        status: 'partial_unverified',
        updatedAt: now,
        autoReruns: outcome.autoReruns,
        hitlLog: liveHitlCount > 0 ? latest.hitlLog : [...latest.hitlLog, ...outcome.hitlLogDelta],
        report: outcome.report,
      })
      return
    }

    if (outcome.kind === 'aborted') {
      const { pendingQuestion: _p, ...rest } = latest
      this.persist({
        ...rest,
        status: 'aborted',
        updatedAt: now,
        error: { code: 'ABORTED', message: outcome.reason },
      })
      return
    }

    const { pendingQuestion: _p, ...rest } = latest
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
    for (const controller of this.activeControllers.values()) {
      controller.abort(new Error('service_disposed'))
    }
    await Promise.allSettled([...this.inflightTasks.values()])
    await this.runner.disposeAll()
  }
}
