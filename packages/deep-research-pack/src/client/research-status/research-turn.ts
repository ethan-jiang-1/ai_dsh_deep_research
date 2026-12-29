/**
 * research-turn.ts —— Turn 级研究里程碑投影（uiConversation.events Definition + selector）。
 *
 * 从 journal 回合内识别关键节点事件（protocol.json 定稿、review.md 写盘、deliverables/presented 交付），
 * 在对话流 Turn 尾呈现独立可读的结构化卡片（与 `ui-schedule` schedule-turn.ts 同款机制）。
 */
import type {
  ConversationNodeDefinition, TurnLocation,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { argsObjectOf, toolWritePathsOf, WRITE_TOOLS } from '../../lib/events/journal-wire.ts'
import { extractApplyPatchOps } from '../../lib/events/patch-targets.ts'
import { finalPathOf } from '../../lib/run/run-delivery.ts'
import { asRecord } from '../../lib/shared/text-fold.ts'
import { isBundleTopLevelFile } from '../../lib/run/run-bundle.ts'
import { readTurnDeliverables } from '../contract/dsh-seam.ts'
import { RESEARCH_TURN_DATA_KEY } from '../contract/keys.ts'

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
  if (failedCallIds.length === 0) return tracked.map(entry => entry.milestone)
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
  failedCallIds: readonly string[] = [],
): readonly TrackedMilestone[] {
  const failedSet = failedCallIds.length === 0 ? null : new Set(failedCallIds)
  if (tracked.some((item) => {
    if (failedSet !== null && item.callId !== undefined && failedSet.has(item.callId)) return false
    return item.milestone.kind === next.milestone.kind && item.milestone.path === next.milestone.path
  })) {
    return tracked
  }
  return [...tracked, next]
}

// 合法 bundle 顶层容器校验统一委托 lib/run/run-context.ts#isBundleTopLevelFile，保持单一路径事实源（BUG-621）。

function toolResultOutcomeOf(data: unknown): { readonly callId: string | null; readonly failed: boolean } {
  const d = asRecord(data)
  if (d === null) return { callId: null, failed: false }
  const message = asRecord(d.message)
  const source = asRecord(message?.source)
  let callId: string | null = typeof d.callId === 'string' && d.callId !== ''
    ? d.callId
    : typeof source?.callId === 'string' && source.callId !== ''
      ? source.callId
      : typeof message?.toolCallId === 'string' && message.toolCallId !== ''
        ? message.toolCallId
        : null
  let failed = d.isError === true
    || message?.isError === true
    || (d.error !== undefined && d.error !== null)
  const blocks = Array.isArray(message?.content) ? message.content : []
  for (const block of blocks) {
    const b = asRecord(block)
    if (b === null) continue
    if (callId === null && typeof b.toolCallId === 'string' && b.toolCallId !== '') {
      callId = b.toolCallId
    }
    if (b.isError === true) failed = true
  }
  return { callId, failed }
}

/** 里程碑只认产物写：apply_patch 的 Delete File 不是产物，只保留 add/update 目标（含 Move to）。 */
function milestoneWritePathsOf(name: string, argsRaw: unknown): readonly string[] {
  if (name !== 'apply_patch') return toolWritePathsOf(name, argsRaw)
  const args = argsObjectOf(argsRaw)
  const patch = typeof args?.input === 'string' ? args.input : typeof args?.patch === 'string' ? args.patch : ''
  return extractApplyPatchOps(patch)
    .filter(op => op.kind !== 'delete')
    .map(op => op.moveTo ?? op.path)
}

/** 从 Turn 结尾提取里程碑列表（若同回合原生 ui-deliverables 已渲染终稿交付卡，则对 delivered 行去重）。 */
export function selectResearchMilestones(owner: { readonly turn: TurnLocation; readonly seq: number }): readonly ResearchMilestone[] {
  const data = owner.turn.data.get(RESEARCH_TURN_DATA_KEY)
  if (data === undefined) return []
  const cutoff = owner.turn.end?.seq ?? owner.seq
  const nativePresentedFinal = readTurnDeliverables(owner.turn.data).some(
    file => typeof file.seq === 'number' && file.seq <= cutoff && finalPathOf(file.path) !== null,
  )
  return data.milestones.filter(m => m.seq <= cutoff && !(nativePresentedFinal && m.kind === 'delivered'))
}

/** Turn 级研究里程碑累积器 Definition。 */
export const researchTurnDefinition: ConversationNodeDefinition<ResearchTurnState> = {
  kind: RESEARCH_TURN_DATA_KEY,
  match: (event) => {
    const rec = asRecord(event)
    const data = asRecord(rec?.data)
    if (rec?.type === 'turn/start' && typeof data?.turn === 'number') {
      return { id: String(data.turn), role: 'start' }
    }
    if ((rec?.type === 'tool/call' || rec?.type === 'tool/result' || rec?.type === 'deliverables/presented') && typeof data?.turn === 'number') {
      return { id: String(data.turn), role: 'update' }
    }
    return null
  },
  start: (_context, match) => {
    const data = asRecord(asRecord(match.event)?.data)
    return { turn: typeof data?.turn === 'number' ? data.turn : 0, milestones: [], tracked: [], failedCallIds: [] }
  },
  update: (context, match) => {
    const rec = asRecord(match.event)
    if (rec === null) return context.state
    const data = asRecord(rec.data)
    const seq = typeof rec.seq === 'number' ? rec.seq : 0
    const prevTracked = context.state.tracked ?? context.state.milestones.map(milestone => ({ milestone }))
    const prevFailed = context.state.failedCallIds ?? []

    if (rec.type === 'tool/result') {
      const { callId, failed } = toolResultOutcomeOf(data)
      if (!failed || callId === null || prevFailed.includes(callId)) return context.state
      const failedCallIds = [...prevFailed, callId]
      const milestones = visibleMilestonesOf(prevTracked, failedCallIds)
      return { ...context.state, tracked: prevTracked, failedCallIds, milestones }
    }

    if (rec.type === 'tool/call' && typeof data?.name === 'string' && (WRITE_TOOLS.has(data.name) || data.name === 'protocol_commit')) {
      const callId = typeof data.callId === 'string' && data.callId !== '' ? data.callId : undefined
      if (callId !== undefined && prevFailed.includes(callId)) return context.state
      if (data.name === 'protocol_commit') {
        const parsedArgs = argsObjectOf(data.arguments)
        const rawBundle = typeof parsedArgs?.bundle === 'string' ? parsedArgs.bundle.trim().replaceAll('\\', '/').replace(/\/+$/, '') : ''
        const path = rawBundle !== '' ? `${rawBundle}/protocol.json` : 'protocol.json'
        const tracked = addTrackedMilestone(prevTracked, {
          milestone: { kind: 'protocol', path, seq },
          ...(callId === undefined ? {} : { callId }),
        }, prevFailed)
        return {
          ...context.state,
          tracked,
          failedCallIds: prevFailed,
          milestones: visibleMilestonesOf(tracked, prevFailed),
        }
      }
      const paths = milestoneWritePathsOf(data.name, data.arguments)
      if (paths.length === 0) return context.state
      let tracked = prevTracked
      for (const path of paths) {
        let nextKind: ResearchMilestoneKind | null = null
        if (isBundleTopLevelFile(path, 'protocol.json')) nextKind = 'protocol'
        else if (isBundleTopLevelFile(path, 'review.md')) nextKind = 'review'
        if (nextKind === null) continue
        tracked = addTrackedMilestone(tracked, {
          milestone: { kind: nextKind, path, seq },
          ...(callId === undefined ? {} : { callId }),
        }, prevFailed)
      }
      if (tracked === prevTracked) return context.state
      return {
        ...context.state,
        tracked,
        failedCallIds: prevFailed,
        milestones: visibleMilestonesOf(tracked, prevFailed),
      }
    }

    if (rec.type === 'deliverables/presented' && Array.isArray(data?.files)) {
      const candidates = data.files
        .map(f => finalPathOf(asRecord(f)?.path))
        .filter((p): p is string => p !== null)
      if (candidates.length === 0) return context.state
      // 单次多文件交付优先读者版，其次正式定稿 vN.md，最后才回落工作草稿 final.md（BUG-440 / BUG-621）。
      const chosen = candidates.find(p => /\/readable(?:-v[1-9]\d*)?\.md$/.test(p))
        ?? candidates.find(p => /\/final\/v[1-9]\d*\.md$/.test(p))
        ?? candidates[0]
      if (chosen === undefined) return context.state
      const withoutPrevDelivered = prevTracked.filter(m => m.milestone.kind !== 'delivered')
      const tracked = addTrackedMilestone(withoutPrevDelivered, { milestone: { kind: 'delivered', path: chosen, seq } }, prevFailed)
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
