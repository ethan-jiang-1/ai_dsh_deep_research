// types.ts — research-status client 半的领域类型（journal 帧投影、follow 目标、页签注入面）。
// 被谁消费：本目录 useMemberActivity.ts 与 ResearchStatusTab 件 两消费方。
// 怎么不改坏：FollowTarget 的 subagent 父地址形态是 host 守卫要求（纯 id 被拒——2026-10-11
// 实测），改形状须连 follow 调用方与 vendor sessionAddress() 语义一起重校。
import type { ReactNode } from 'react'
import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SUBAGENT_ORIGIN_KEY } from './keys.ts'
import type { DefaultsStore } from './defaults-contract.ts'
import type { RunSource } from '../../lib/run/bundle.ts'
import type { FinalAvailabilityStore } from './final-availability-store.ts'
import type { RunSessionStore } from './run-session-store.ts'
import type { RunStep, RunStepInputs } from '../../lib/run/client-run.ts'
import type { ProtocolFace } from '../../lib/run/protocol-fold.ts'
import type { EvidenceMatrix, RunLensesResolution } from '../../lib/run/evidence-matrix.ts'
import type { ReceiptRepairFn } from './receipt-repair.ts'

/** journal 帧的最小投影（wire 形状 → 领域形状）。 */
export type JournalFrame =
  | {
    readonly kind: 'history'
    readonly events: readonly unknown[]
    /** BUG-925：vendor snapshot 的 hasMore/cursor 是「这不是完整历史」的事实；重订时不可整组覆盖已折叠事件。 */
    readonly hasMore?: boolean
    readonly cursor?: number
    /** BUG-1051：保留 vendor snapshot header（isSeeded/origin），供客户端共用 ownSessionEventsOf 裁剪继承前缀。 */
    readonly header?: { readonly isSeeded?: unknown; readonly origin?: unknown }
  }
  | { readonly kind: 'event'; readonly event: unknown }

/** follow 目标：普通会话 id，或 subagent 会话的持久父地址。队员（teammate）会话 origin =
 *  subagent，纯 id 形态被 host 守卫拒（session/agent-busy "subagent Sessions require their
 *  durable parent address"——2026-10-11 首验实测，三条队员流全灭）；父地址形态 = 官方
 *  ui-session 同款（vendor session.ts sessionAddress()）。mode 'unknown' = 观察者不断言
 *  队员的 one-shot/continuable 形态（host 侧 mode 对账跳过）。结构性子集，wire 类型 =
 *  vendor SessionAddress。 */
export type FollowTarget =
  | SessionId
  | { readonly kind: typeof SUBAGENT_ORIGIN_KEY; readonly parentSessionId: SessionId; readonly childSessionId: SessionId; readonly mode: 'unknown' }

/** 态势台内部子视图（进度与覆盖 ↔ 推理脉络）外部跳转请求存储。 */
export interface StatusViewRequest {
  readonly view: 'overview' | 'graph'
  readonly nodeId?: string | undefined
  readonly seq: number
}

export interface RequestedStatusViewStore {
  get(): StatusViewRequest | null
  clear(): void
  subscribe(listener: () => void): () => void
}

/** 页签体注入面：journal 流 + 文件读取闭包（绑定 remote.workspaceFiles）+ 挂起显性化入口。 */
export interface ResearchStatusTabInjected {
  readonly follow: (target: FollowTarget, signal: AbortSignal) => AsyncGenerator<JournalFrame>
  /** 以当前会话打开的 run bundle 读面（位置/在场/读策略/翻页归 lib）。 */
  readonly runSource: (sessionId: SessionId) => RunSource
  /** 挂起显性化：pending 迁移时由页签体调用（openTab——右栏同步骤展开）。 */
  readonly revealStatusTab: (opts?: { readonly avoidFullscreenOcclusion?: boolean }) => void
  /** 终稿门：按会话 + 终稿相对路径打开「终稿」页签（可选 expectedSessionId 区分队员挂载）。 */
  readonly openFinal: (sessionId: SessionId, path: string, expectedSessionId?: SessionId) => void
  /** 证据卡门：从质量雷达点击直达对应证据卡页签。 */
  readonly openEvidence?: (sessionId: SessionId, runDir: string, cardFile: string, expectedSessionId?: SessionId) => void
  /** 队员直达：从队员动态行一键切入队员子会话。 */
  readonly openMember?: (leadSessionId: SessionId, memberId: SessionId) => void
  /** 退出全屏 / 收起窄屏遮挡直达对话问卡（BUG-673）。 */
  readonly toggleFullscreen?: () => void
  /** 外部请求态势台切至推理脉络视图并高亮指定节点（Primary+Shift+G / `@W3.1`）。 */
  readonly requestedView?: RequestedStatusViewStore
  /** 可选输入框草稿预填面（供冷静自救「向主理研究员询问进展」及嵌入式图谱追问；D18 绝不自动提交）。 */
  readonly inputActions?: InputActions
  /** 可选项目默认只读源（Act 2A 立项对齐期在存在已设偏好时淡雅呈现继承基线；无默认时静默）。 */
  readonly defaultsStore?: DefaultsStore
  /** 嵌入式推理脉络插槽（由 apply.ts 装配，切断 status → graph 跨域直接引用）。 */
  readonly renderGraphTab?: (slot: EmbeddedGraphTabSlotProps) => ReactNode
  /** 终稿可用性单一事实（BUG-772）：交付焦点徽标/入口只据它判「此刻打不打得开」。 */
  readonly finalAvailability?: FinalAvailabilityStore | undefined
  /** 共享 Layer-0 会话状态与扫描 Store（可选，缺省按 follow 自动去重）。 */
  readonly runSessionStore?: RunSessionStore | undefined
  /** 从态势台异常引导直达当前工作区项目默认弹窗（V7 Slice 2）。 */
  readonly openDefaults?: (sessionId: SessionId) => void
  /** 交付回执「present.path 不在终稿族」旧形的窄修复（红错面「修回执」按钮 → host command）。 */
  readonly repairReceipt?: ReceiptRepairFn | undefined
}

/** 态势台嵌入式推理脉络插槽入参。 */
export interface EmbeddedGraphTabSlotProps {
  /** 已交付 run 的注意力抑制。 */
  readonly delivered?: boolean
  readonly runtimeProps: ResearchStatusTabProps
  readonly onRegisterRefresh: (fn: (() => void) | null) => void
  readonly focusNodeId: string | null
  readonly focusRevision: number
}

/** 活标题注入面：只需要 journal 流（挂起谓词）——标题不读文件、不开面。 */
export interface ResearchStatusTitleInjected {
  readonly follow: (target: FollowTarget, signal: AbortSignal) => AsyncGenerator<JournalFrame>
  /** 共享 Layer-0 会话状态与扫描 Store（可选，缺省按 follow 自动去重）。 */
  readonly runSessionStore?: RunSessionStore | undefined
  /** 可选静态文案兜底（测试直传用；生产态走 slot locale 注入的 `props.t`）。 */
  readonly labels?: { readonly idle: string; readonly pending: string }
}

/** 槽标准 props + 注入面。 */
export type ResearchStatusTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<'deepResearchPack'> & ResearchStatusTabInjected

/** bundle 渐进面模型（问题行 + 步骤 + 证据 + 交付）。 */
export interface BundleFace {
  readonly questionLine: string | null
  /** question.md 在场且有正文（锚点 passed 态的事实；标题-only 不算）。 */
  readonly hasQuestion: boolean
  /** question/leads/findings 的内容问题；evidence 有独立 union（含 failed-only）。 */
  readonly questionIssue: 'empty' | 'unreadable' | 'body-empty' | null
  readonly leadsIssue: 'empty' | 'unreadable' | 'body-empty' | null
  readonly findingsIssue: 'empty' | 'unreadable' | 'body-empty' | null
  readonly evidenceIssue: 'empty' | 'unreadable' | 'failed-only' | null
  /** 可读证据卡之外的读失败/非法卡数（>0 时摘要要显性提示「部分读取失败」，计数不冒充全集）。 */
  readonly evidenceUnreadable: number
  /** 工作稿 final.md 的内容问题（空/读失败）——与 final/ 目录读失败分开记（BUG-389）。 */
  readonly finalBodyIssue: 'empty' | 'unreadable' | 'body-empty' | null
  readonly steps: readonly RunStep[]
  /** 原始步骤信号（供渲染层按当前 `t` 响应式投影步骤文案，避免切语言触发重扫）。 */
  readonly stepInputs?: RunStepInputs
  readonly evidenceCount: number
  /** `evidence/` 内缺口/待补卡数量（不含在 `evidenceCount` 中；>0 时界面明示计数差异）。 */
  readonly evidenceGapCount?: number
  readonly delivered: boolean
  /** final/ 中最高 vN.md 编号——≥2 即有证据扩张 rerun 记账。 */
  readonly versions: number
  /** review.md 终局 readiness（多轮取末位：true=FAIL / false=PASS / null=未观测）。 */
  readonly reviewFail: boolean | null
  /** 版本面事实（rerun 版本轨的输入；交付见证由 journal 单独折）。 */
  readonly planText: string | null
  readonly planSnapshotNames: readonly string[]
  readonly questionText: string | null
  readonly finalFileNames: readonly string[]
  readonly hasFinal: boolean
  /** 当前扫描命中的 run 目录相对路径（含根 / archive / _abandoned 桶前缀，供证据卡跳转）。 */
  readonly runDir?: string | null
  readonly protocol?: ProtocolFace
  readonly evidenceMatrix?: EvidenceMatrix
  readonly resolvedLenses?: RunLensesResolution
}
