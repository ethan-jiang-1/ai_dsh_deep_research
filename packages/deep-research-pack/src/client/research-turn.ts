/**
 * research-turn.ts —— Turn 级研究里程碑投影（uiConversation.events Definition + selector）。
 *
 * 从 journal 回合内识别关键节点事件（protocol.json 定稿、review.md 写盘、deliverables/presented 交付），
 * 在对话流 Turn 尾呈现独立可读的结构化卡片（与 `ui-schedule` schedule-turn.ts 同款机制）。
 */
import type {
  ConversationNodeDefinition, TurnLocation,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { primaryPathOfToolArgs, WRITE_TOOLS } from '../lib/events/journal-wire.ts'
import { finalPathOf } from '../lib/run/final-target.ts'
import { isBundleTopLevelFile } from '../lib/run/run-context.ts'
import { RESEARCH_TURN_DATA_KEY } from './keys.ts'

export type ResearchMilestoneKind = 'protocol' | 'review' | 'delivered'

export interface ResearchMilestone {
  readonly kind: ResearchMilestoneKind
  readonly path: string
  readonly seq: number
}

export interface ResearchTurnData {
  readonly milestones: readonly ResearchMilestone[]
}

declare module '@deepseek-ai/dsh-client-ui-conversation/client' {
  interface ConversationTurnDataMap {
    'deep-research-milestone': ResearchTurnData
  }
}

interface TrackedMilestone {
  readonly milestone: ResearchMilestone
  readonly callId?: string
}

interface ResearchTurnState {
  readonly turn: number
  readonly milestones: readonly ResearchMilestone[]
  readonly tracked?: readonly TrackedMilestone[]
  readonly failedCallIds?: readonly string[]
}

function visibleMilestonesOf(tracked: readonly TrackedMilestone[], failedCallIds: readonly string[]): readonly ResearchMilestone[] {
  if (failedCallIds.length === 0) return tracked.map((entry) => entry.milestone)
  const failedSet = new Set(failedCallIds)
  const out: ResearchMilestone[] = []
  for (const entry of tracked) {
    if (entry.callId !== undefined && failedSet.has(entry.callId)) continue
    out.push(entry.milestone)
  }
  return out
}

function addTrackedMilestone(
  tracked: readonly TrackedMilestone[],
  next: TrackedMilestone,
): readonly TrackedMilestone[] {
  if (tracked.some((item) => item.milestone.kind === next.milestone.kind && item.milestone.path === next.milestone.path)) {
    return tracked
  }
  return [...tracked, next]
}

// 合法 bundle 顶层容器校验统一委托 lib/run/run-context.ts#isBundleTopLevelFile，保持单一路径事实源（BUG-621）。

function toolResultOutcomeOf(data: unknown): { readonly callId: string | null; readonly failed: boolean } {
  if (typeof data !== 'object' || data === null) return { callId: null, failed: false }
  const d = data as {
    readonly callId?: unknown
    readonly isError?: unknown
    readonly error?: unknown
    readonly message?: {
      readonly source?: { readonly callId?: unknown }
      readonly content?: unknown
    }
  }
  let callId: string | null = typeof d.callId === 'string' && d.callId !== ''
    ? d.callId
    : typeof d.message?.source?.callId === 'string' && d.message.source.callId !== ''
      ? d.message.source.callId
      : null
  let failed = d.isError === true || (d.error !== undefined && d.error !== null)
  const blocks = Array.isArray(d.message?.content) ? d.message.content : []
  for (const block of blocks) {
    if (typeof block !== 'object' || block === null) continue
    const b = block as { readonly toolCallId?: unknown; readonly isError?: unknown }
    if (callId === null && typeof b.toolCallId === 'string' && b.toolCallId !== '') {
      callId = b.toolCallId
    }
    if (b.isError === true) failed = true
  }
  return { callId, failed }
}

/** 从 Turn 结尾提取里程碑列表（若同回合原生 ui-deliverables 已渲染终稿交付卡，则对 delivered 行去重）。 */
export function selectResearchMilestones(owner: { readonly turn: TurnLocation; readonly seq: number }): readonly ResearchMilestone[] {
  const data = owner.turn.data.get(RESEARCH_TURN_DATA_KEY)
  if (data === undefined) return []
  const cutoff = owner.turn.end?.seq ?? owner.seq
  const nativeDeliverables = owner.turn.data.get('deliverables' as never) as
    | { readonly presented?: readonly { readonly seq?: number; readonly path?: unknown }[] }
    | undefined
  const nativePresentedFinal = (nativeDeliverables?.presented ?? []).some(
    (file) => typeof file.seq === 'number' && file.seq <= cutoff && finalPathOf(file.path) !== null,
  )
  return data.milestones.filter((m) => m.seq <= cutoff && !(nativePresentedFinal && m.kind === 'delivered'))
}

/** Turn 级研究里程碑累积器 Definition。 */
export const researchTurnDefinition: ConversationNodeDefinition<ResearchTurnState> = {
  kind: RESEARCH_TURN_DATA_KEY,
  match: (event) => {
    const rec = event as { type: string; data?: { turn?: number } }
    if (rec.type === 'turn/start' && typeof rec.data?.turn === 'number') {
      return { id: String(rec.data.turn), role: 'start' }
    }
    if ((rec.type === 'tool/call' || rec.type === 'tool/result' || rec.type === 'deliverables/presented') && typeof rec.data?.turn === 'number') {
      return { id: String(rec.data.turn), role: 'update' }
    }
    return null
  },
  start: (_context, match) => {
    const rec = match.event as { type: string; data?: { turn?: number } }
    return { turn: rec.data?.turn ?? 0, milestones: [], tracked: [], failedCallIds: [] }
  },
  update: (context, match) => {
    const rec = match.event as {
      type: string
      seq?: number
      data?: { name?: string; callId?: unknown; arguments?: unknown; files?: readonly { path?: unknown }[] }
    }
    const seq = typeof rec.seq === 'number' ? rec.seq : 0
    const prevTracked = context.state.tracked ?? context.state.milestones.map((milestone) => ({ milestone }))
    const prevFailed = context.state.failedCallIds ?? []

    if (rec.type === 'tool/result') {
      const { callId, failed } = toolResultOutcomeOf(rec.data)
      if (!failed || callId === null || prevFailed.includes(callId)) return context.state
      const failedCallIds = [...prevFailed, callId]
      const milestones = visibleMilestonesOf(prevTracked, failedCallIds)
      return { ...context.state, tracked: prevTracked, failedCallIds, milestones }
    }

    if (rec.type === 'tool/call' && typeof rec.data?.name === 'string' && WRITE_TOOLS.has(rec.data.name)) {
      const path = primaryPathOfToolArgs(rec.data.arguments)
      if (path === null) return context.state
      const callId = typeof rec.data.callId === 'string' && rec.data.callId !== '' ? rec.data.callId : undefined
      if (callId !== undefined && prevFailed.includes(callId)) return context.state
      let nextKind: ResearchMilestoneKind | null = null
      if (isBundleTopLevelFile(path, 'protocol.json')) nextKind = 'protocol'
      else if (isBundleTopLevelFile(path, 'review.md')) nextKind = 'review'
      if (nextKind === null) return context.state
      const tracked = addTrackedMilestone(prevTracked, {
        milestone: { kind: nextKind, path, seq },
        ...(callId === undefined ? {} : { callId }),
      })
      if (tracked === prevTracked) return context.state
      return {
        ...context.state,
        tracked,
        failedCallIds: prevFailed,
        milestones: visibleMilestonesOf(tracked, prevFailed),
      }
    }

    if (rec.type === 'deliverables/presented' && Array.isArray(rec.data?.files)) {
      const candidates = rec.data.files
        .map((f) => finalPathOf(f?.path))
        .filter((p): p is string => p !== null)
      if (candidates.length === 0) return context.state
      // 单次多文件交付优先读者版，其次正式定稿 vN.md，最后才回落工作草稿 final.md（BUG-440 / BUG-621）。
      const chosen = candidates.find((p) => /\/readable(?:-v[1-9]\d*)?\.md$/.test(p))
        ?? candidates.find((p) => /\/final\/v[1-9]\d*\.md$/.test(p))
        ?? candidates[0]!
      const withoutPrevDelivered = prevTracked.filter((m) => m.milestone.kind !== 'delivered')
      const tracked = addTrackedMilestone(withoutPrevDelivered, { milestone: { kind: 'delivered', path: chosen, seq } })
      return {
        ...context.state,
        tracked,
        failedCallIds: prevFailed,
        milestones: visibleMilestonesOf(tracked, prevFailed),
      }
    }
    return context.state
  },
  buildLocationData: (context, scope, previous) => {
    if (scope !== 'turn' || context.state === undefined) return null
    if (previous?.kind === 'turn'
      && previous.turn === context.state.turn
      && previous.key === RESEARCH_TURN_DATA_KEY
      && previous.value.milestones === context.state.milestones) {
      return previous
    }
    return {
      kind: 'turn',
      turn: context.state.turn,
      key: RESEARCH_TURN_DATA_KEY,
      value: { milestones: context.state.milestones },
    }
  },
}
