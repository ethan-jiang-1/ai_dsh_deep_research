/**
 * job-persistence.ts — `job.json` 持久化边界强解析与路径 containment（`mcp/src/` 私有子模块）。
 *
 * fail-closed：消灭裸 `as JobRecord`，缺必填/非法枚举/越界路径一律返回 null。
 */
import { existsSync, realpathSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import type {
  CallerPreferences,
  ClaimsSummary,
  HitlMode,
  JobRecord,
  JobStatus,
  PendingQuestion,
  QuestionItem,
  ReadinessDetails,
} from '../../types.ts'

/** 合法任务 ID 正则（`drj_<token>`）。 */
export const JOB_ID_RE = /^drj_[a-z0-9_-]{4,64}$/i

const PERSISTED_JOB_STATUS_MAP: Readonly<Record<JobStatus, true>> = {
  queued: true,
  running: true,
  suspended_waiting_caller: true,
  delivered: true,
  partial_unverified: true,
  failed: true,
  aborted: true,
}

const PERSISTED_HITL_MODE_MAP: Readonly<Record<HitlMode, true>> = {
  auto_all: true,
  auto_hitl1_only: true,
  interactive_bridge: true,
}

const PERSISTED_HITL_RESOLUTION_MAP: Readonly<Record<JobRecord['hitlLog'][number]['resolution'], true>> = {
  auto_replied: true,
  suspended: true,
  partial_finalized: true,
  caller_replied: true,
}

const PERSISTED_HITL_CARD_KIND_MAP: Readonly<Record<PendingQuestion['cardKind'], true>> = {
  hitl1_intake: true,
  hitl1_plan: true,
  hitl2_delivery: true,
  clarification: true,
}

const PERSISTED_BUNDLE_STAGE_MAP: Readonly<Record<NonNullable<JobRecord['liveStage']>, true>> = {
  initializing: true,
  intake: true,
  planning: true,
  scouting: true,
  evidence_mining: true,
  synthesis: true,
  review: true,
  reader_prep: true,
  hitl2_pending: true,
  delivered: true,
}

const PERSISTED_REVIEW_VERDICT_MAP: Readonly<Record<ReadinessDetails['verdict'], true>> = {
  pass: true,
  fail: true,
  conflict: true,
  unconfirmed: true,
  absent: true,
}

const PERSISTED_ARTIFACT_STATE_MAP: Readonly<Record<ClaimsSummary['claimsState'], true>> = {
  ok: true,
  absent: true,
  empty: true,
  invalid: true,
  unreadable: true,
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === 'string' && Object.hasOwn(PERSISTED_JOB_STATUS_MAP, value)
}

function isHitlMode(value: unknown): value is HitlMode {
  return typeof value === 'string' && Object.hasOwn(PERSISTED_HITL_MODE_MAP, value)
}

function isHitlResolution(value: unknown): value is JobRecord['hitlLog'][number]['resolution'] {
  return typeof value === 'string' && Object.hasOwn(PERSISTED_HITL_RESOLUTION_MAP, value)
}

function isHitlCardKind(value: unknown): value is PendingQuestion['cardKind'] {
  return typeof value === 'string' && Object.hasOwn(PERSISTED_HITL_CARD_KIND_MAP, value)
}

function isBundleStage(value: unknown): value is NonNullable<JobRecord['liveStage']> {
  return typeof value === 'string' && Object.hasOwn(PERSISTED_BUNDLE_STAGE_MAP, value)
}

function isReviewVerdict(value: unknown): value is ReadinessDetails['verdict'] {
  return typeof value === 'string' && Object.hasOwn(PERSISTED_REVIEW_VERDICT_MAP, value)
}

function isArtifactState(value: unknown): value is ClaimsSummary['claimsState'] {
  return typeof value === 'string' && Object.hasOwn(PERSISTED_ARTIFACT_STATE_MAP, value)
}

function nullableString(value: unknown): string | null | undefined {
  if (value === null || typeof value === 'string') return value
  return undefined
}

function nonNegInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

/** BUG-1077：校验持久化 workspaceDir 是否落在任务自身目录 `jobDir` 内（沿父链取 realpath 防 symlink 逃逸）。 */
export function isContainedPath(jobDir: string, candidate: string): boolean {
  if (candidate.trim() === '' || candidate.includes('\0')) return false
  let baseReal: string
  try {
    baseReal = realpathSync(jobDir)
  } catch {
    return false
  }
  const abs = resolve(candidate)
  let cursor = abs
  const suffix: string[] = []
  while (!existsSync(cursor)) {
    const parent = dirname(cursor)
    if (parent === cursor) return false
    suffix.unshift(cursor.slice(parent.length + (parent.endsWith(sep) ? 0 : 1)))
    cursor = parent
  }
  let cursorReal: string
  try {
    cursorReal = realpathSync(cursor)
  } catch {
    return false
  }
  const realTarget = suffix.length > 0 ? join(cursorReal, ...suffix) : cursorReal
  return realTarget === baseReal || realTarget.startsWith(`${baseReal}${sep}`)
}

function parsePersistedPreferences(raw: unknown): CallerPreferences | null {
  if (!isPlainRecord(raw)) return null
  const out: {
    method?: string
    depth?: string
    language?: string
    audience?: string
    maxAutoReruns?: number
    maxDurationMs?: number
  } = {}
  if (raw.method !== undefined) {
    if (typeof raw.method !== 'string') return null
    out.method = raw.method
  }
  if (raw.depth !== undefined) {
    if (typeof raw.depth !== 'string') return null
    out.depth = raw.depth
  }
  if (raw.language !== undefined) {
    if (typeof raw.language !== 'string') return null
    out.language = raw.language
  }
  if (raw.audience !== undefined) {
    if (typeof raw.audience !== 'string') return null
    out.audience = raw.audience
  }
  if (raw.maxAutoReruns !== undefined) {
    if (typeof raw.maxAutoReruns !== 'number' || !Number.isSafeInteger(raw.maxAutoReruns) || raw.maxAutoReruns < 0) return null
    out.maxAutoReruns = raw.maxAutoReruns
  }
  if (raw.maxDurationMs !== undefined) {
    if (typeof raw.maxDurationMs !== 'number' || !Number.isSafeInteger(raw.maxDurationMs) || raw.maxDurationMs <= 0) return null
    out.maxDurationMs = raw.maxDurationMs
  }
  return out
}

function parsePersistedHitlLog(raw: unknown): JobRecord['hitlLog'] | null {
  if (!Array.isArray(raw)) return null
  const out: Array<JobRecord['hitlLog'][number]> = []
  for (const item of raw) {
    if (!isPlainRecord(item)) return null
    if (typeof item.at !== 'string' || !isHitlCardKind(item.cardKind) || !isHitlResolution(item.resolution)) return null
    if (item.detail !== undefined && typeof item.detail !== 'string') return null
    out.push({
      at: item.at,
      cardKind: item.cardKind,
      resolution: item.resolution,
      ...(item.detail === undefined ? {} : { detail: item.detail }),
    })
  }
  return out
}

function parsePersistedQuestionItem(raw: unknown): QuestionItem | null {
  if (!isPlainRecord(raw) || typeof raw.id !== 'string' || typeof raw.question !== 'string') return null
  if (raw.header !== undefined && typeof raw.header !== 'string') return null
  if (raw.multiSelect !== undefined && typeof raw.multiSelect !== 'boolean') return null
  let options: QuestionItem['options']
  if (raw.options !== undefined) {
    if (!Array.isArray(raw.options)) return null
    const parsedOptions: Array<{ readonly label: string; readonly description?: string }> = []
    for (const opt of raw.options) {
      if (!isPlainRecord(opt) || typeof opt.label !== 'string') return null
      if (opt.description !== undefined && typeof opt.description !== 'string') return null
      parsedOptions.push({
        label: opt.label,
        ...(opt.description === undefined ? {} : { description: opt.description }),
      })
    }
    options = parsedOptions
  }
  return {
    id: raw.id,
    question: raw.question,
    ...(raw.header === undefined ? {} : { header: raw.header }),
    ...(options === undefined ? {} : { options }),
    ...(raw.multiSelect === undefined ? {} : { multiSelect: raw.multiSelect }),
  }
}

function parsePersistedPendingQuestion(raw: unknown): PendingQuestion | null {
  if (!isPlainRecord(raw)) return null
  if (
    typeof raw.questionId !== 'string'
    || !isHitlCardKind(raw.cardKind)
    || typeof raw.askedAt !== 'string'
    || typeof raw.mustAskUser !== 'boolean'
    || !Array.isArray(raw.questions)
    || !Array.isArray(raw.recommendedAnswers)
  ) return null
  const questions: QuestionItem[] = []
  for (const item of raw.questions) {
    const parsed = parsePersistedQuestionItem(item)
    if (parsed === null) return null
    questions.push(parsed)
  }
  const recommendedAnswers: Array<{ readonly id: string; readonly selected: readonly string[]; readonly custom?: string }> = []
  for (const ans of raw.recommendedAnswers) {
    if (!isPlainRecord(ans) || typeof ans.id !== 'string' || !Array.isArray(ans.selected)) return null
    if (!ans.selected.every((s): s is string => typeof s === 'string')) return null
    if (ans.custom !== undefined && typeof ans.custom !== 'string') return null
    recommendedAnswers.push({
      id: ans.id,
      selected: ans.selected,
      ...(ans.custom === undefined ? {} : { custom: ans.custom }),
    })
  }
  return {
    questionId: raw.questionId,
    cardKind: raw.cardKind,
    askedAt: raw.askedAt,
    mustAskUser: raw.mustAskUser,
    questions,
    recommendedAnswers,
  }
}

function parsePersistedReadinessDetails(raw: unknown): ReadinessDetails | null {
  if (!isPlainRecord(raw)) return null
  const status = raw.status
  const verdict = raw.verdict
  if (status !== 'PASS' && status !== 'FAIL' && status !== 'CONFLICT' && status !== 'UNCONFIRMED' && status !== 'ABSENT') return null
  if (!isReviewVerdict(verdict)) return null
  if (typeof raw.conditional !== 'boolean' || typeof raw.summary !== 'string') return null
  if (raw.round !== undefined && nonNegInt(raw.round) === null) return null
  if (raw.finalRef !== undefined && nonNegInt(raw.finalRef) === null) return null
  if (raw.at !== undefined && typeof raw.at !== 'string') return null
  let counts: ReadinessDetails['counts'] = null
  if (raw.counts !== null) {
    if (!isPlainRecord(raw.counts)) return null
    const critical = nonNegInt(raw.counts.critical)
    const major = nonNegInt(raw.counts.major)
    const minor = nonNegInt(raw.counts.minor)
    const unverified = nonNegInt(raw.counts.unverified)
    const recheckedUrls = nonNegInt(raw.counts.rechecked_urls)
    if (critical === null || major === null || minor === null || unverified === null || recheckedUrls === null) return null
    counts = { critical, major, minor, unverified, rechecked_urls: recheckedUrls }
  }
  return {
    status,
    verdict,
    conditional: raw.conditional,
    counts,
    summary: raw.summary,
    ...(typeof raw.round === 'number' ? { round: raw.round } : {}),
    ...(typeof raw.finalRef === 'number' ? { finalRef: raw.finalRef } : {}),
    ...(raw.at === undefined ? {} : { at: raw.at }),
  }
}

function parsePersistedClaimsSummary(raw: unknown): ClaimsSummary | null {
  if (!isPlainRecord(raw)) return null
  if (!isArtifactState(raw.claimsState) || !isArtifactState(raw.verdictsState)) return null
  if (!isPlainRecord(raw.counts)) return null
  const total = nonNegInt(raw.counts.total)
  const supported = nonNegInt(raw.counts.supported)
  const partial = nonNegInt(raw.counts.partial)
  const unsupported = nonNegInt(raw.counts.unsupported)
  const insufficient = nonNegInt(raw.counts.insufficient)
  const unverified = nonNegInt(raw.counts.unverified)
  const critical = nonNegInt(raw.counts.critical)
  if (
    total === null || supported === null || partial === null
    || unsupported === null || insufficient === null || unverified === null || critical === null
  ) return null
  return {
    claimsState: raw.claimsState,
    verdictsState: raw.verdictsState,
    counts: { total, supported, partial, unsupported, insufficient, unverified, critical },
  }
}

function parsePersistedReport(raw: unknown): NonNullable<JobRecord['report']> | null {
  if (!isPlainRecord(raw)) return null
  const status = raw.status
  const readiness = raw.readiness
  if (status !== 'delivered' && status !== 'partial_unverified') return null
  if (readiness !== 'PASS' && readiness !== 'FAIL' && readiness !== 'UNKNOWN') return null
  const bundleDir = nullableString(raw.bundleDir)
  const finalPath = nullableString(raw.finalPath)
  const readablePath = nullableString(raw.readablePath)
  const readinessPath = nullableString(raw.readinessPath)
  if (bundleDir === undefined || finalPath === undefined || readablePath === undefined || readinessPath === undefined) return null
  if (typeof raw.summary !== 'string') return null
  if (raw.bundleSlug !== undefined && raw.bundleSlug !== null && typeof raw.bundleSlug !== 'string') return null
  if (raw.verified !== undefined && typeof raw.verified !== 'boolean') return null
  if (raw.content !== undefined && typeof raw.content !== 'string') return null
  if (raw.disclaimer !== undefined && typeof raw.disclaimer !== 'string') return null
  const readinessDetails = raw.readinessDetails === undefined ? undefined : parsePersistedReadinessDetails(raw.readinessDetails)
  const claimsSummary = raw.claimsSummary === undefined ? undefined : parsePersistedClaimsSummary(raw.claimsSummary)
  return {
    status,
    bundleDir,
    finalPath,
    readablePath,
    readinessPath,
    readiness,
    summary: raw.summary,
    ...(raw.bundleSlug === undefined ? {} : { bundleSlug: raw.bundleSlug }),
    ...(raw.verified === undefined ? {} : { verified: raw.verified }),
    ...(raw.content === undefined ? {} : { content: raw.content }),
    ...(raw.disclaimer === undefined ? {} : { disclaimer: raw.disclaimer }),
    ...(readinessDetails === undefined || readinessDetails === null ? {} : { readinessDetails }),
    ...(claimsSummary === undefined || claimsSummary === null ? {} : { claimsSummary }),
  }
}

function isValidPersistedError(value: unknown): value is { readonly code: string; readonly message: string } {
  return isPlainRecord(value) && typeof value.code === 'string' && typeof value.message === 'string'
}

/** 持久化 `job.json` 边界强解析（fail-closed：缺必填/非法枚举/越界路径一律返回 null）。 */
export function parsePersistedJobRecord(raw: unknown, expectedJobId: string, jobDir: string): JobRecord | null {
  if (!isPlainRecord(raw)) return null
  const jobId = raw.jobId
  const sessionId = raw.sessionId
  const topic = raw.topic
  const workspaceDir = raw.workspaceDir
  const status = raw.status
  const hitlMode = raw.hitlMode
  const createdAt = raw.createdAt
  const updatedAt = raw.updatedAt
  const autoReruns = raw.autoReruns
  const maxAutoReruns = raw.maxAutoReruns

  if (typeof jobId !== 'string' || !JOB_ID_RE.test(jobId) || jobId !== expectedJobId) return null
  if (sessionId !== undefined && typeof sessionId !== 'string') return null
  if (typeof topic !== 'string') return null
  if (typeof workspaceDir !== 'string' || !isContainedPath(jobDir, workspaceDir)) return null
  if (!isJobStatus(status) || !isHitlMode(hitlMode)) return null
  if (typeof createdAt !== 'string' || typeof updatedAt !== 'string') return null
  if (typeof autoReruns !== 'number' || !Number.isSafeInteger(autoReruns) || autoReruns < 0) return null
  if (typeof maxAutoReruns !== 'number' || !Number.isSafeInteger(maxAutoReruns) || maxAutoReruns < 0) return null

  const preferences = parsePersistedPreferences(raw.preferences)
  const hitlLog = parsePersistedHitlLog(raw.hitlLog)
  if (preferences === null || hitlLog === null) return null

  if (raw.context !== undefined && typeof raw.context !== 'string') return null
  if (raw.idempotencyKey !== undefined && typeof raw.idempotencyKey !== 'string') return null
  if (raw.requestFingerprint !== undefined && typeof raw.requestFingerprint !== 'string') return null
  if (raw.bundleSlug !== undefined && raw.bundleSlug !== null && typeof raw.bundleSlug !== 'string') return null
  if (raw.liveStage !== undefined && !isBundleStage(raw.liveStage)) return null
  if (
    raw.liveGuardBlock !== undefined
    && raw.liveGuardBlock !== null
    && raw.liveGuardBlock !== 'circuit_open'
    && raw.liveGuardBlock !== 'present_prereq'
  ) return null
  if (raw.liveGuardMessage !== undefined && raw.liveGuardMessage !== null && typeof raw.liveGuardMessage !== 'string') return null
  if (raw.error !== undefined && !isValidPersistedError(raw.error)) return null

  const pendingQuestion = raw.pendingQuestion === undefined ? undefined : parsePersistedPendingQuestion(raw.pendingQuestion)
  if (pendingQuestion === null) return null
  const report = raw.report === undefined ? undefined : parsePersistedReport(raw.report)
  if (report === null) return null

  return {
    jobId,
    sessionId: sessionId ?? '',
    topic,
    workspaceDir,
    status,
    hitlMode,
    createdAt,
    updatedAt,
    autoReruns,
    maxAutoReruns,
    preferences,
    hitlLog,
    ...(raw.context === undefined ? {} : { context: raw.context }),
    ...(raw.idempotencyKey === undefined ? {} : { idempotencyKey: raw.idempotencyKey }),
    ...(raw.requestFingerprint === undefined ? {} : { requestFingerprint: raw.requestFingerprint }),
    ...(raw.bundleSlug === undefined ? {} : { bundleSlug: raw.bundleSlug }),
    ...(raw.liveStage === undefined ? {} : { liveStage: raw.liveStage }),
    ...(raw.liveGuardBlock === undefined ? {} : { liveGuardBlock: raw.liveGuardBlock }),
    ...(raw.liveGuardMessage === undefined ? {} : { liveGuardMessage: raw.liveGuardMessage }),
    ...(pendingQuestion === undefined ? {} : { pendingQuestion }),
    ...(report === undefined ? {} : { report }),
    ...(raw.error === undefined ? {} : { error: raw.error }),
  }
}
