/**
 * types.ts — `dsh-deep-research-mcp` 领域契约与 Runner 抽象类型。
 */
import type { HitlCardKind } from 'dsh-deep-research-pack/hitl'

/** 研究任务生命周期状态闭集。 */
export type JobStatus =
  | 'queued'
  | 'running'
  | 'suspended_waiting_caller'
  | 'delivered'
  | 'partial_unverified'
  | 'failed'
  | 'aborted'

/** 调用方可选择的 HITL 自动/桥接策略模式。 */
export type HitlMode = 'auto_all' | 'auto_hitl1_only' | 'interactive_bridge'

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

/** 挂起等待外部调用方回答的问题快照。 */
export interface PendingQuestion {
  readonly questionId: string
  readonly cardKind: HitlCardKind
  readonly askedAt: string
  readonly questions: readonly QuestionItem[]
  readonly recommendedAnswers: readonly QuestionAnswerItem[]
}

/** 单题回答项（与 DSH `SdkUserQuestionAnswer` 对齐）。 */
export interface QuestionAnswerItem {
  readonly id: string
  readonly selected: readonly string[]
  readonly custom?: string
}

/** 调用方偏好提示（仅用于 HITL1 自动选项匹配）。 */
export interface CallerPreferences {
  readonly method?: string
  readonly depth?: string
  readonly language?: string
  readonly audience?: string
  readonly maxAutoReruns?: number
  readonly maxDurationMs?: number
}

/** 提交研究任务的输入参数。 */
export interface InquireInput {
  readonly topic: string
  readonly context?: string
  readonly hitlMode?: HitlMode
  readonly preferences?: CallerPreferences
  readonly idempotencyKey?: string
}

/** 回复挂起问题或中止任务的输入参数（强类型判别联合）。 */
export type AnswerInput =
  | {
      readonly jobId: string
      readonly action: 'reply_question'
      readonly questionId: string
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

/** 交付/半交付报告产物摘录。 */
export interface JobReportArtifact {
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

/** 持久化在 `<jobDir>/job.json` 的权威任务快照。 */
export interface JobRecord {
  readonly jobId: string
  readonly sessionId: string
  readonly topic: string
  readonly context?: string
  readonly hitlMode: HitlMode
  readonly preferences: CallerPreferences
  readonly idempotencyKey?: string
  readonly workspaceDir: string
  readonly status: JobStatus
  readonly createdAt: string
  readonly updatedAt: string
  readonly autoReruns: number
  readonly maxAutoReruns: number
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

/** Runner 执行单次启动或恢复所需的上下文。 */
export interface RunnerTaskContext {
  readonly job: JobRecord
  readonly signal: AbortSignal
  /** 首次运行时的初始提示词；恢复运行时为格式化后的外部回答文本。 */
  readonly promptText: string
  readonly resume: boolean
  readonly onHitlEvent?: (entry: JobRecord['hitlLog'][number]) => void
}

/** 可替换的研究执行引擎接口（生产 = `SdkResearchRunner`，单测/模拟 = `FakeResearchRunner`）。 */
export interface ResearchRunner {
  execute(ctx: RunnerTaskContext): Promise<RunnerOutcome>
  /** 强力收割所有仍在飞的底层子进程（服务退出 / EOF 清理用）。 */
  disposeAll(): Promise<void>
}
