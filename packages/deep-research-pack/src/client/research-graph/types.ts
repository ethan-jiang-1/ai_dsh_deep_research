// research-graph/types.ts — 「研究图谱」client 半的注入面类型（槽标准 props 在入口处合成）。
// 被谁消费：ResearchGraphTab 件 与 index 件（注册处按本类型接线）。
// 注入两条闭包（数据面全部复用既有 remote，无新 RPC；**只读观察，不发指令**）：
//   · readFile  = remote.workspaceFiles.read 的会话级闭包（只读 `plan.md` / `plan/vN.md`，缺文件合法）；
//   · listDir   = remote.workspaceFiles.list 的会话级闭包（列 `plan/` 快照；不可达 → null）；
//   · openOwner = 可选：打开队员会话（vendor `ui-agent-team` 的 openTeammate 同款接线；
//                 本页签只在提供时渲染「打开负责人」）。
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RunSource } from '../../lib/run/run-bundle.ts'
import type { RunSessionStore } from '../contract/run-session-store.ts'
import type { TeamTaskView } from '@deepseek-ai/dsh-agent-team/client'
import type { DerivedTeamMember } from '../../lib/events/team-members.ts'
import type { AttentionItem } from '../../lib/plan/plan-graph.ts'
import type { PlanNode } from '../../lib/plan/plan-index.ts'
import type { GraphNodeState } from '../../lib/plan/graph-model.ts'
// 标准 props 的类型增强（useSession / sessionId / useSessions / useSessionStatus）。
import type {  } from '@deepseek-ai/dsh-client-ui-session/client'
import type {  } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    readonly 'deep-research-graph': { readonly nodeId?: string | undefined }
  }
}

/** journal follow 帧（只用于绑定 run bundle；图本身不折活动流）。 */
export type GraphJournalFrame =
  | { readonly kind: 'history'; readonly events: readonly unknown[] }
  | { readonly kind: 'event'; readonly event: unknown }

/** 「研究图谱」页签的注入面（三条闭包；openOwner 可选）。 */
export interface ResearchGraphInjected {
  /** 以当前会话打开的 run bundle 读面（位置/读策略/翻页归 lib）；plan.md 缺席是合法形态。 */
  readonly runSource: (sessionId: SessionId) => RunSource
  /** 跟本会话 journal，仅用于 `bindingTrust` 找可信的 `drt_<slug>/`（plan 读取需要 bundle 基址）。 */
  readonly follow: (sessionId: SessionId, signal: AbortSignal) => AsyncIterable<GraphJournalFrame>
  /** 共享 Layer-0 会话状态与扫描 Store（可选，缺省按 follow 自动去重）。 */
  readonly runSessionStore?: RunSessionStore | undefined
  /** 打开队员会话的观察面（可选；缺省时不渲染「打开负责人」）。 */
  readonly openOwner?: (sessionId: SessionId, childSessionId: SessionId) => void
  /** 退出/切换右栏全屏（可选；全屏态插入草稿引用时自动退出以露出输入框）。 */
  readonly toggleFullscreen?: () => void
  /** 嵌入态势台「推理脉络」子视图时传入目标节点 ID、触发序号及嵌入态标记（避免抢占父页签 refresh 命令绑定）。 */
  readonly focusNodeId?: string | null | undefined
  readonly focusRevision?: number | undefined
  readonly embedded?: boolean | undefined
  readonly onRegisterRefresh?: ((fn: (() => void) | null) => void) | undefined
}

/** 槽标准 props + 注入面。 */
export type ResearchGraphTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<'deepResearchPack'> & ResearchGraphInjected & {
  /** 已交付 run：注意力告警抑制为交付后残留（BUG-729）。 */
  readonly delivered?: boolean
}

/** 图上的一个节点：plan 节点（优先）或 Team 任务；边 = blockedBy / plan deps。 */
export interface GraphNodeView {
  readonly id: string
  readonly label: string
  readonly subject: string
  readonly ownerName?: string
  readonly status: string
  readonly blockedBy: readonly string[]
  readonly task?: TeamTaskView
  readonly planNode?: PlanNode
  readonly member?: DerivedTeamMember<SessionId>
  readonly running?: boolean
  readonly attention?: AttentionItem
  readonly state: GraphNodeState
}
