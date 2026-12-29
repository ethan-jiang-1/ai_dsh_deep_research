/**
 * types.ts — `dsh-deep-research-mcp` V2 领域契约与 Runner 抽象类型。
 */
import type { z } from 'zod'
import type { HitlCardKind } from 'dsh-deep-research-pack/hitl'
import type {
  DomainArtifactState,
  DomainBundleStage,
  DomainClaimsAuditCounts,
  DomainReadinessCounts,
  DomainReviewVerdict,
  DomainRunType,
} from 'dsh-deep-research-pack/domain'
import type {
  HitlModeSchema,
  InquireInputSchema,
  JobStatusSchema,
  MultiAnswerItemSchema,
  PreferencesSchema,
  ReportArtifactKindSchema,
  ReportViewModeSchema,
} from './schemas.ts'

/** 研究任务生命周期状态闭集（由 `JobStatusSchema` 派生）。 */
export type JobStatus = z.infer<typeof JobStatusSchema>

/** 调用方可选择的 HITL 自动/桥接策略模式（由 `HitlModeSchema` 派生）。 */
export type HitlMode = z.infer<typeof HitlModeSchema>

/** 单个结构化问询项（与 DSH `user-question/ask` 线协议对齐）。 */
export interface QuestionOption {
  readonly label: string
  readonly description?: string
}

/** 单个结构化问题条目。 */
export interface QuestionItem {
  readonly id: string
  readonly header?: string
  readonly question: string
  readonly options?: readonly QuestionOption[]
  readonly multiSelect?: boolean
}

/** 单题回答项（与 DSH `SdkUserQuestionAnswer` 对齐）。 */
export interface QuestionAnswerItem {
  readonly id: string
  readonly selected: readonly string[]
  readonly custom?: string
}

/** 挂起等待外部调用方回答的问题快照。 */
export interface PendingQuestion {
  readonly questionId: string
  readonly cardKind: HitlCardKind
  readonly askedAt: string
  /** 是否属于未知歧义问题（true 时调用方必须转问终端用户或由明确业务上下文作答，禁止盲选推荐）。 */
  readonly mustAskUser: boolean
  readonly questions: readonly QuestionItem[]
  readonly recommendedAnswers: readonly QuestionAnswerItem[]
}

/** 将 Zod 4 `.optional()` 的 `T | undefined` 与可变数组投影为兼容 `exactOptionalPropertyTypes: true` 的只读类型。 */
type DeepExactReadonly<T> = T extends readonly (infer U)[]
  ? readonly DeepExactReadonly<U>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepExactReadonly<Exclude<T[K], undefined>> }
    : T

/** 调用方偏好提示（由 `PreferencesSchema` 派生，注入 `research-defaults.json` 并用于 HITL1 双语选项匹配）。 */
export type CallerPreferences = DeepExactReadonly<z.infer<typeof PreferencesSchema>>

/** 提交研究任务的输入参数（由 `InquireInputSchema` 派生）。 */
export type InquireInput = DeepExactReadonly<z.infer<typeof InquireInputSchema>>

/** 多题精确回答条目（由 `MultiAnswerItemSchema` 派生，对应 `PendingQuestion.questions[i].id`）。 */
export type MultiQuestionAnswerInput = DeepExactReadonly<z.infer<typeof MultiAnswerItemSchema>>

/** 回复挂起问题或中止任务的输入参数（强类型判别联合）。 */
export type AnswerInput =
  | {
      readonly jobId: string
      readonly action: 'reply_question'
      readonly questionId: string
      readonly answers?: readonly MultiQuestionAnswerInput[]
      readonly selected?: readonly string[]
      readonly custom?: string
    }
  | {
      readonly jobId: string
      readonly action: 'use_recommended'
      readonly questionId: string
    }
  | {
      readonly jobId: string
      readonly action: 'abort'
      readonly questionId?: string
      readonly reason?: string
    }

/** Critic 审稿裁决结构化详情（派生自 `dsh-deep-research-pack/domain`，零影子契约）。 */
export interface ReadinessDetails {
  readonly status: 'PASS' | 'FAIL' | 'CONFLICT' | 'UNCONFIRMED' | 'ABSENT'
  readonly verdict: DomainReviewVerdict
  readonly conditional: boolean
  readonly round?: number
  readonly finalRef?: number
  readonly at?: string
  readonly counts: DomainReadinessCounts | null
  readonly summary: string
}

/** Claims / Verdicts 核查统计摘要。 */
export interface ClaimsSummary {
  readonly claimsState: DomainArtifactState
  readonly verdictsState: DomainArtifactState
  readonly counts: DomainClaimsAuditCounts
}

/** 实时任务进度投影（供 `research_status` 输出）。 */
export interface JobProgressView {
  readonly stage: DomainBundleStage
  readonly slug: string | null
  readonly runType: DomainRunType
  readonly method: string | null
  readonly elapsedSec: number
  readonly evidenceCount: number
  readonly gapCount: number
  readonly hitlStepsCompleted: number
  readonly autoReruns: number
  readonly maxAutoReruns: number
  readonly guardBlock: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage: string | null
}

/** 交付/半交付报告产物元数据（紧凑落盘于 `job.json`，大正文按需从隔离工作区现读）。 */
export interface JobReportArtifact {
  readonly status: 'delivered' | 'partial_unverified'
  readonly bundleSlug?: string | null
  readonly bundleDir: string | null
  readonly finalPath: string | null
  readonly readablePath: string | null
  readonly readinessPath: string | null
  readonly readiness: 'PASS' | 'FAIL' | 'UNKNOWN'
  readonly readinessDetails?: ReadinessDetails
  readonly claimsSummary?: ClaimsSummary
  readonly verified?: boolean
  readonly summary: string
  /** 仅在无盘上报告文件时保存的兜底文本（上限 16KB；BUG-956 无盘兜底活路径）。 */
  readonly content?: string
  readonly disclaimer?: string
}

/** 持久化在 `<jobDir>/job.json` 的权威任务快照。 */
export interface JobRecord {
  readonly jobId: string
  readonly sessionId: string
  readonly topic: string
  readonly context?: string
  readonly hitlMode: HitlMode
  readonly preferences: CallerPreferences
  readonly idempotencyKey?: string
  /** 规范化请求载荷 SHA-256 指纹（用于 `idempotencyKey` 撞不同课题时抛出 `IDEMPOTENCY_CONFLICT`）。 */
  readonly requestFingerprint?: string
  readonly workspaceDir: string
  readonly bundleSlug?: string | null
  readonly status: JobStatus
  readonly createdAt: string
  readonly updatedAt: string
  readonly autoReruns: number
  readonly maxAutoReruns: number
  readonly liveStage?: DomainBundleStage
  readonly liveGuardBlock?: 'circuit_open' | 'present_prereq' | null
  readonly liveGuardMessage?: string | null
  readonly hitlLog: readonly {
    readonly at: string
    readonly cardKind: HitlCardKind
    readonly resolution: 'auto_replied' | 'suspended' | 'partial_finalized' | 'caller_replied'
    readonly detail?: string
  }[]
  readonly pendingQuestion?: PendingQuestion
  readonly report?: JobReportArtifact
  readonly error?: { readonly code: string; readonly message: string }
}

/** `research_report` 视图与工件下钻类型（由 Zod 正本派生）。 */
export type ReportViewMode = z.infer<typeof ReportViewModeSchema>
export type ReportArtifactKind = z.infer<typeof ReportArtifactKindSchema>

/** `research_report` 请求参数。 */
export interface ReportQueryOptions {
  readonly view?: ReportViewMode
  readonly section?: string
  readonly artifact?: ReportArtifactKind
  readonly evidenceId?: string
  readonly offset?: number
  readonly maxChars?: number
  readonly exposeLocalPaths?: boolean
}

/** Runner 上报给 Service 的运行结果。 */
export type RunnerOutcome =
  | {
      readonly kind: 'completed'
      readonly finalText: string
      readonly report: JobReportArtifact
      readonly autoReruns?: number
      readonly hitlLogDelta?: JobRecord['hitlLog']
    }
  | {
      readonly kind: 'suspended'
      readonly pendingQuestion: PendingQuestion
      readonly autoReruns: number
      readonly hitlLogDelta: JobRecord['hitlLog']
    }
  | {
      readonly kind: 'partial_unverified'
      readonly report: JobReportArtifact
      readonly autoReruns: number
      readonly hitlLogDelta: JobRecord['hitlLog']
    }
  | {
      readonly kind: 'aborted'
      readonly reason: string
    }
  | {
      readonly kind: 'failed'
      readonly code: string
      readonly message: string
    }

/** Runner 实时进度推送负载。 */
export interface RunnerProgressUpdate {
  readonly slug?: string | null
  readonly stage?: DomainBundleStage
  readonly guardBlock?: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage?: string | null
  readonly detail?: string
}

/** Runner 执行单次启动或恢复所需的上下文。 */
export interface RunnerTaskContext {
  readonly job: JobRecord
  readonly signal: AbortSignal
  /** 首次运行时的初始提示词；恢复运行时为格式化后的外部回答文本。 */
  readonly promptText: string
  readonly resume: boolean
  /** 跨 `suspend → resume` 累计剩余墙钟预算（毫秒）。 */
  readonly remainingDurationMs?: number
  readonly onHitlEvent?: (entry: JobRecord['hitlLog'][number]) => void
  readonly onProgress?: (update: RunnerProgressUpdate) => void
}

/** 可替换的研究执行引擎接口（生产 = `SdkResearchRunner`，单测/模拟 = `FakeResearchRunner`）。 */
export interface ResearchRunner {
  execute(ctx: RunnerTaskContext): Promise<RunnerOutcome>
  /** 强力收割所有仍在飞的底层子进程（服务退出 / EOF 清理用）。 */
  disposeAll(): Promise<void>
}
