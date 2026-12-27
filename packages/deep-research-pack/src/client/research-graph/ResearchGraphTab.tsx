/**
 * 「研究图谱 / 推理脉络」观察组件（V5.5 嵌入「研究状态」顶部 `进度与覆盖 ↔ 推理脉络` 切换）：只读观察面。
 *
 * 形态：头部计数 + SVG DAG 小图（按最长路径分层，缺依赖边时不画假图）+ 节点详情与「针对此路追问 / 复制引用」
 * + plan.md 折叠原文 + plan↔task 映射提示（未映射显式标「状态未知」）。
 * 数据面：全部沿用既有 `agentTeam` 投影、`useSessionStatus` 与 `useGraphFeed`（三位置读取 `plan.md`）。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { countText } from '../../lib/shared/i18n.ts'
import type { TeamProjection, TeamTaskView } from '@deepseek-ai/dsh-agent-team/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { canOpenMemberSession, deriveTeamMembers, type DerivedTeamMember } from '../../lib/events/team-members.ts'
import { inlineMentionPayloadOf, insertDraftText, useOptionalDraft } from '../contract/prefill.ts'
import { isDockedFullscreenTabInfo } from '../contract/rightbar-nav.ts'
import { formatPlanNodeMention, parseResearchRefToken } from '../../lib/events/research-references.ts'
import {
  DEFAULT_ATTENTION_THRESHOLDS,
  attentionOf,
  countsOf,
  wavesOf,
  type MemberStatus,
} from '../../lib/plan/plan-graph.ts'
import { planIssuesOf, type PlanNode } from '../../lib/plan/plan-index.ts'
import { planDiffOf, type PlanDiff } from '../../lib/plan/plan-diff.ts'
import {
  coverageLineOf,
  coverageOf,
  coverageWarningOf,
  planMappingOf,
  planNodeStateOf,
  nodeStateOf,
  projectionPendingState,
  type GraphCoverage,
} from '../../lib/plan/graph-model.ts'
import { useContainerWidth } from '../contract/useContainerWidth.ts'
import { useGraphFeed } from './useGraphFeed.ts'
import type { GraphNodeView, ResearchGraphTabProps } from './types.ts'
import { formatClock, shortLabel } from './format.ts'
import { graphStateNote, snapshotDiffMessage } from './state-note.ts'
import { NodeCard } from './NodeCard.tsx'
import { GraphVersionRail } from './GraphVersionRail.tsx'
import { GraphNotices } from './GraphNotices.tsx'
import { DagMap } from './DagMap.tsx'
import styles from './graph.module.css'
export type { ResearchGraphInjected, ResearchGraphTabProps } from './types.ts'

interface GraphTabInfo {
  readonly panel?: { readonly isFloating?: boolean }
  readonly sidebar?: { readonly fullscreen?: boolean }
  readonly tab?: {
    readonly navigation?: { readonly revision?: number; readonly params?: { readonly nodeId?: unknown } | undefined }
    readonly actions?: { readonly bindCommands?: (c: { refresh: () => void }) => () => void }
  }
}

/**
 * 「研究图谱」页签体（只读观察）。
 * @param props - 槽标准 props + 注入面（readFile / openOwner）。
 */
export function ResearchGraphTab(props: ResearchGraphTabProps): ReactNode {
  const tabInfoHost = props as unknown as { readonly useTabInfo?: () => GraphTabInfo }
  const tabInfo = typeof tabInfoHost.useTabInfo === 'function' ? tabInfoHost.useTabInfo() : undefined
  const isFullscreen = isDockedFullscreenTabInfo(tabInfo)
  const rawNavNodeId = props.focusNodeId ?? (typeof tabInfo?.tab?.navigation?.params?.nodeId === 'string'
    ? tabInfo.tab.navigation.params.nodeId
    : null)
  const navNodeId = rawNavNodeId !== null && rawNavNodeId !== '' ? rawNavNodeId : null
  const navRevision = props.focusRevision ?? tabInfo?.tab?.navigation?.revision ?? 0
  // 当前会话若是 teammate，读 Lead 的团队投影（TeamAction 同款；队员自己的投影没有整队视图）。
  const leadSessionId = props.useSession(snapshot => snapshot.subagent?.address.parentSessionId) ?? props.sessionId
  const team: TeamProjection | undefined = props.useSessions(state => state.projectionsBySession[leadSessionId]?.values.agentTeam)
  const subagentCatalog = props.useSessions(state => state.projectionsBySession[leadSessionId]?.values.subagentCatalog)
  const summaries = props.useSessions(state => state.byId)
  const statuses = props.useSessionStatus(state => state)
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const rootWidth = useContainerWidth(rootEl)
  const dagWide = isFullscreen && (rootWidth === null || rootWidth >= 768)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [insertedId, setInsertedId] = useState<string | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const insertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      if (insertTimerRef.current !== null) clearTimeout(insertTimerRef.current)
    }
  }, [])
  const [scrollRequest, setScrollRequest] = useState<{ readonly id: string; readonly seq: number } | null>(null)
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map())
  const {
    boundSlug, plan, planText, planState, planVersion, snapshots, latestSnapshot, graphView, setGraphView, retry,
    snapshotPlan, snapshotState, showSnapshotPlan, setShowSnapshotPlan, planLoadedAt, followError,
    retryFollow, snapshotsState,
  } = useGraphFeed(props, leadSessionId)
  const prevScopeRef = useRef<{ readonly lead: string; readonly slug: string | null }>({ lead: leadSessionId, slug: boundSlug })
  useEffect(() => {
    const prev = prevScopeRef.current
    if (prev.lead === leadSessionId && prev.slug === boundSlug) return
    const preserveNavBind = prev.lead === leadSessionId && prev.slug === null && boundSlug !== null && navNodeId !== null && navNodeId !== ''
    prevScopeRef.current = { lead: leadSessionId, slug: boundSlug }
    if (!preserveNavBind) setExpandedId(null)
    setCopiedId(null)
    setInsertedId(null)
    setScrollRequest(null)
  }, [leadSessionId, boundSlug, navNodeId])
  const isEmbedded = props.embedded === true
  const registerEmbeddedRefresh = props.onRegisterRefresh
  useEffect(() => {
    if (isEmbedded) {
      registerEmbeddedRefresh?.(retry)
      return () => { registerEmbeddedRefresh?.(null) }
    }
    const bind = tabInfo?.tab?.actions?.bindCommands
    if (typeof bind !== 'function') return undefined
    return bind({ refresh: retry })
  }, [isEmbedded, registerEmbeddedRefresh, tabInfo, retry])
  useEffect(() => {
    if (scrollRequest === null || graphView !== 'current') return
    const target = cardRefs.current.get(`selected:${scrollRequest.id}`)
      ?? cardRefs.current.get(`list:${scrollRequest.id}`)
    if (target === undefined) return
    target.scrollIntoView({ block: 'nearest' })
    setScrollRequest(null)
  }, [scrollRequest, graphView, expandedId])
  const registerCardRef = useCallback((key: string, el: HTMLElement | null): void => {
    if (el === null) cardRefs.current.delete(key)
    else cardRefs.current.set(key, el)
  }, [])
  const inputActions = (props as { inputActions?: InputActions }).inputActions

  // journal → 本会话可信绑定的 run bundle（只用于 plan 基址；不折活动流）。
  // read 弱绑定在立项/挂起期不可信（binding-trust 单一政策）；write 命中后才显示 plan。
  const teamReady = team !== undefined
  const tasks: readonly TeamTaskView[] = team?.tasks ?? []
  const members: readonly DerivedTeamMember<SessionId>[] = deriveTeamMembers(subagentCatalog, statuses, summaries)
  const memberByName = new Map<string, DerivedTeamMember<SessionId>>()
  const memberById = new Map<string, DerivedTeamMember<SessionId>>()
  const memberStatus = new Map<string, MemberStatus>()
  for (const member of members) {
    const status: MemberStatus = { phase: member.phase, running: member.running }
    memberStatus.set(member.name, status)
    memberStatus.set(member.id, status)
    memberByName.set(member.name, member)
    memberById.set(member.id, member)
  }
  const attention = attentionOf(
    tasks, memberStatus, Date.now(), DEFAULT_ATTENTION_THRESHOLDS, props.t, { delivered: props.delivered === true },
  )
  const counts = countsOf(tasks, memberStatus)
  const planNodes: readonly PlanNode[] = plan?.nodes ?? []
  const planNodeById = new Map(planNodes.map(node => [node.id, node]))
  // 引用 id → 顶层可展开节点：已是顶层即原样，子节点沿 parent 上溯（防环）。
  const navTopId: string | null = (() => {
    if (navNodeId === null || navNodeId === '') return null
    let current = navNodeId
    const seen = new Set<string>()
    while (!seen.has(current)) {
      seen.add(current)
      const parent = planNodeById.get(current)?.parent
      if (parent === undefined || parent === '' || !planNodeById.has(parent)) return current
      current = parent
    }
    return current
  })()

  // BUG-651：复合子节点引用沿 parent 上溯到顶层节点卡片再展开。
  useEffect(() => {
    if (navNodeId === null || navNodeId === '') return
    setGraphView('current')
    setExpandedId(navTopId)
  }, [navNodeId, navRevision, navTopId, setGraphView])
  const topPlanNodes: readonly PlanNode[] = (plan?.topLevel ?? planNodes)
    .filter((node, index, all) => all.findIndex(candidate => candidate.id === node.id) === index)
  const childrenByParent = plan?.childrenByParent ?? new Map<string, readonly PlanNode[]>()
  const planIssues = planIssuesOf(plan, props.t)
  const childCounts = new Map<string, number>()
  for (const [parentId, children] of childrenByParent) childCounts.set(parentId, children.length)

  // plan ↔ Team 任务映射（task_id / id 精确；不按数字后缀猜）。折算住 `graph-model 折算件`：
  // 没有映射的节点是**状态未知**，不是“未执行”（BUG-043）。
  const mappingIndex = planMappingOf(plan, tasks)
  const taskByPlanId = mappingIndex.taskByPlanId
  const coverage: GraphCoverage = coverageOf(plan, tasks, mappingIndex)
  const coverageWarning = coverageWarningOf(coverage, props.t)
  const unmappedTasks = planNodes.length > 0 ? mappingIndex.tasksOutsidePlan : []
  const resolveExec = (task: TeamTaskView | undefined, fallbackOwner?: string) => {
    const member = (task?.ownerId !== undefined ? memberById.get(task.ownerId) : undefined)
      ?? (task?.ownerName !== undefined ? memberByName.get(task.ownerName) : undefined)
      ?? (fallbackOwner !== undefined ? memberByName.get(fallbackOwner) : undefined)
    const owner = task?.ownerName ?? member?.name ?? fallbackOwner
    const running = member !== undefined
      ? (statuses.get(member.id)?.running ?? summaries[member.id]?.running)
      : undefined
    const attentionItem = task !== undefined ? attention.find(entry => entry.taskId === task.id) : undefined
    return { owner, member, running, attentionItem }
  }

  // 顶层图只画 parent 缺省的 active 节点；W3.1… 默认收在 W3 详情里（复合节点折叠；墓碑不进图）。
  const graphNodes: readonly GraphNodeView[] = planNodes.length > 0
    ? topPlanNodes.map((planNode) => {
      const task = taskByPlanId.get(planNode.id)
      const { owner, member, running, attentionItem } = resolveExec(task, planNode.ownerRole)
      // 状态词表归 graph-model：未映射 / 失效 / plan-only 都显示“状态未知/无任务”，
      // 绝不在没有映射时落回“未执行”；投影未就绪时不给映射结论。
      const state = teamReady
        ? planNodeStateOf(mappingIndex.mapping.get(planNode.id), running, attentionItem, props.t)
        : projectionPendingState(props.t)
      return {
        id: planNode.id,
        label: planNode.kind ?? planNode.id,
        subject: planNode.question ?? planNode.output ?? '',
        ...(owner !== undefined ? { ownerName: owner } : {}), status: task?.status ?? 'unplanned',
        blockedBy: planNode.deps,
        ...(task !== undefined ? { task } : {}), planNode,
        ...(member !== undefined ? { member } : {}), ...(running !== undefined ? { running } : {}),
        ...(attentionItem !== undefined ? { attention: attentionItem } : {}),
        state,
      }
    })
    : tasks.map((task) => {
      const { owner, member, running, attentionItem } = resolveExec(task)
      return {
        id: task.id,
        label: task.subject !== '' ? task.subject : task.id,
        subject: task.subject,
        ...(owner !== undefined ? { ownerName: owner } : {}), status: task.status,
        blockedBy: task.blockedBy,
        task, ...(member !== undefined ? { member } : {}),
        ...(running !== undefined ? { running } : {}), ...(attentionItem !== undefined ? { attention: attentionItem } : {}),
        state: nodeStateOf(task, running, attentionItem, props.t),
      }
    })

  const planDiff: PlanDiff | null = snapshotPlan !== null && plan !== null ? planDiffOf(snapshotPlan, plan, props.t) : null
  const selectedNode = expandedId !== null ? graphNodes.find(n => n.id === expandedId) ?? null : null
  const knownIds = new Set(graphNodes.map(node => node.id))
  const hasEdges = graphNodes.some(node => node.blockedBy.some(dep => dep !== node.id && knownIds.has(dep)))
  const hasPlan = planNodes.length > 0
  const hasTopLevel = topPlanNodes.length > 0

  // 降级说明（纯映射，住 research-graph/state-note.ts）
  const stateNote = graphStateNote({ planState, boundSlug, followError, hasPlan, hasEdges, hasTopLevel }, props.t)
  const waves = wavesOf(graphNodes)
  const nodeByTaskId = new Map<string, GraphNodeView>()
  for (const node of graphNodes) {
    if (node.task !== undefined) nodeByTaskId.set(node.task.id, node)
    if (node.planNode !== undefined) {
      for (const child of childrenByParent.get(node.planNode.id) ?? []) {
        const childTask = taskByPlanId.get(child.id)
        if (childTask !== undefined && !nodeByTaskId.has(childTask.id)) nodeByTaskId.set(childTask.id, node)
      }
    }
  }

  const focusNode = (nodeId: string): void => {
    setGraphView('current')
    setExpandedId(nodeId)
    setScrollRequest(prev => ({ id: nodeId, seq: (prev?.seq ?? 0) + 1 }))
  }
  const focusTask = (taskId: string): void => {
    const node = nodeByTaskId.get(taskId)
    focusNode(node?.id ?? taskId)
  }
  const openOwner = (member: DerivedTeamMember<SessionId>): void => {
    if (!canOpenMemberSession(member)) return
    const opener = props.openOwner
    if (typeof opener !== 'function') return
    try {
      opener(leadSessionId, member.id)
    } catch (cause) {
      /* @silent-catch: opener telemetry is fail-soft in read-only graph pane */
      console.error('[research-graph] 打开负责人失败', String(cause))
    }
  }

  // 只复制引用，不发任何指令；用户把 `drt_<slug>/W3.1` 贴回对话即可。
  const copyReference = (node: GraphNodeView): void => {
    const text = boundSlug !== null ? `drt_${boundSlug}/${node.id}` : node.id
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined) return
    void clipboard.writeText(text).then(() => {
      if (!mountedRef.current) return
      setCopiedId(node.id)
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null
        setCopiedId(current => current === node.id ? null : current)
      }, 1800)
    }).catch((cause: unknown) => {
      /* @silent-catch: clipboard write failure is non-fatal in browser pane */
      console.error('[research-graph] 复制引用失败', String(cause))
    })
  }

  const canInsertReference = (nodeId: string): boolean => (
    inputActions !== undefined
    && boundSlug !== null
    && parseResearchRefToken(formatPlanNodeMention(boundSlug, nodeId)) !== null
  )

  const currentDraft = useOptionalDraft(props)
  // 一键填入 `@drt_<slug>/W#.#` 到对话草稿，不自动发送（D18 只读边界；insertText 失败绝不 setDraft 清空用户草稿，BUG-479 / BUG-712）。
  const insertReference = (node: GraphNodeView): void => {
    if (inputActions === undefined || boundSlug === null) return
    const text = formatPlanNodeMention(boundSlug, node.id)
    if (parseResearchRefToken(text) === null) return
    if (!insertDraftText(inputActions, inlineMentionPayloadOf(currentDraft, text))) return
    if (isFullscreen) props.toggleFullscreen?.()
    setInsertedId(node.id)
    if (insertTimerRef.current !== null) clearTimeout(insertTimerRef.current)
    insertTimerRef.current = setTimeout(() => {
      insertTimerRef.current = null
      setInsertedId(current => current === node.id ? null : current)
    }, 1800)
  }

  const childStateOf = (childId: string) => {
    if (!teamReady) return projectionPendingState(props.t)
    const { running, attentionItem } = resolveExec(taskByPlanId.get(childId), planNodeById.get(childId)?.ownerRole)
    return planNodeStateOf(mappingIndex.mapping.get(childId), running, attentionItem, props.t)
  }

  // 有边/无边两条渲染分支共用同一张卡；此前两处逐字重复，改一处忘另一处会分叉。
  const renderNodeCard = (node: GraphNodeView, slot: 'selected' | 'list') => (
    <NodeCard
      key={node.id}
      node={node}
      expanded={expandedId === node.id}
      onToggle={() => { setExpandedId(expandedId === node.id ? null : node.id) }}
      copied={copiedId === node.id}
      onCopy={() => { copyReference(node) }}
      inserted={insertedId === node.id}
      {...(canInsertReference(node.id) ? { onInsertRef: () => { insertReference(node) } } : {})}
      {...(node.member !== undefined && canOpenMemberSession(node.member)
        ? { onOpenOwner: () => { openOwner(node.member as DerivedTeamMember<SessionId>) } } : {})}
      cardRef={(el) => { registerCardRef(`${slot}:${node.id}`, el) }}
      children={node.planNode !== undefined ? childrenByParent.get(node.planNode.id) ?? [] : []}
      childStateOf={childStateOf}
      leadSessionId={leadSessionId}
      useSessions={props.useSessions}
      useSessionStatus={props.useSessionStatus}
      boundSlug={boundSlug}
      t={props.t}
    />
  )

  return (
    // 滚动义务在页签体自己（vendor .tabBody = overflow:hidden 的定高 flex 列——同状态页/终稿页）。
    <div ref={setRootEl} className={styles.tabRoot}>
      <div className={styles.tabHeader}>
        <strong className={styles.tabTitle}>{props.t('graphHeader')}</strong>
        <span className={styles.readonlyBadge}>{props.t('graphReadonly')}</span>
        {boundSlug !== null && <span className={styles.mutedSlug}>{props.t('graphRunSlug', { slug: shortLabel(boundSlug, 32) })}</span>}
        <span className={styles.mutedLine}>
          {hasPlan ? `${props.t('graphPlanLoaded', { version: '' }).trim()} ${countText(props.t, topPlanNodes.length, 'graphTopLevelOne', 'graphTopLevelOther')}${planNodes.length !== topPlanNodes.length ? ` / ${countText(props.t, planNodes.length, 'graphPlanNodesTotalOne', 'graphPlanNodesTotalOther')}` : ''} · ` : ''}{countText(props.t, counts.total, 'graphTeamTasksOne', 'graphTeamTasksOther', { done: String(counts.done) })}
        </span>
        {counts.running > 0 && <span className={`${styles.runningText} ${styles.mutedLine}`}>{props.t('graphRunning', { count: String(counts.running) })}</span>}
        {counts.ready > 0 && <span className={`${styles.warnText} ${styles.mutedLine}`}>{props.t('graphReady', { count: String(counts.ready) })}</span>}
        {counts.stalled > 0 && <span className={`${styles.warnText} ${styles.mutedLine}`}>{props.t('graphStalled', { count: String(counts.stalled) })}</span>}
      </div>

      <GraphVersionRail
        hasPlan={hasPlan}
        planVersion={planVersion}
        snapshots={snapshots}
        latestSnapshot={latestSnapshot}
        showSnapshotPlan={showSnapshotPlan}
        setShowSnapshotPlan={setShowSnapshotPlan}
        graphView={graphView}
        setGraphView={setGraphView}
        snapshotState={snapshotState}
        snapshotPlan={snapshotPlan}
        snapshotsState={snapshotsState}
        t={props.t}
      />

      {/* 结构差异：只比 id/lifecycle/deps（重编号靠 superseded_by，不解析散文）。 */}
      {graphView === 'diff' && latestSnapshot !== null && (
        <div className={styles.cardBox}>
          <div className={styles.diffHeading}>{props.t('graphStructDiff', { from: String(latestSnapshot) })}</div>
          {planDiff === null ? (
            <>
              <div className={styles.mutedLine}>{snapshotDiffMessage(snapshotState, props.t, latestSnapshot)}</div>
              {(snapshotState === 'missing' || snapshotState === 'empty' || snapshotState === 'invalid' || snapshotState === 'unreadable') && (
                <button type="button" onClick={retry} className={styles.retryBtn}>{props.t('graphRetryRead')}</button>
              )}
            </>
          ) : (
            <>
              <div className={styles.diffSummary}>{planDiff.summary}</div>
              {planDiff.added.length > 0 && <div className={`${styles.addedText} ${styles.diffDetail}`}>{props.t('planAdded', { items: planDiff.added.join(', ') })}</div>}
              {planDiff.removed.length > 0 && <div className={`${styles.warnText} ${styles.diffDetail}`}>{props.t('planRemoved', { items: planDiff.removed.join(', ') })}</div>}
              {planDiff.aliases.length > 0 && <div className={`${styles.aliasText} ${styles.diffDetail}`}>{props.t('planRenumbered', { items: planDiff.aliases.map(alias => `${alias.from} → ${alias.to}`).join(' · ') })}</div>}
              {planDiff.dependencyChanges.length > 0 && <div className={`${styles.warnText} ${styles.diffDetail}`}>{props.t('planDepsChanged', { items: planDiff.dependencyChanges.map(change => `${change.id} (${change.from.join(', ') || '—'} → ${change.to.join(', ') || '—'})`).join(' · ') })}</div>}
              {planDiff.kept.length > 0 && <div className={styles.mutedLine}>{countText(props.t, planDiff.kept.length, 'graphKeptOne', 'graphKeptOther')}</div>}
            </>
          )}
        </div>
      )}

      {(hasPlan && teamReady && coverageWarning !== null || stateNote !== null) && (
        <div className={styles.banner}>
          {hasPlan && teamReady && coverageWarning !== null && (
            <div className={stateNote !== null ? styles.bannerGroupGap : undefined}>
              <div className={`${styles.bannerTitle} ${styles.bannerTitleWarn}`}>{props.t('graphMappingGap')}</div>
              <div className={styles.mutedLine}>{coverageWarning}</div>
            </div>
          )}
          {stateNote !== null && (
            <div>
              <div className={styles.bannerTitle}>{stateNote.title}</div>
              <div className={styles.mutedLine}>{stateNote.body}</div>
              {(planState === 'error' || followError !== null) && (
                <button
                  type="button"
                  onClick={() => { if (planState === 'error') retry(); if (followError !== null) retryFollow() }}
                  className={styles.retryBtn}
                >
                  {props.t('graphRetryRead')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {hasPlan && (
        <div className={styles.planLoadedRow}>
          {props.t('graphPlanLoaded', { version: plan?.version !== undefined ? ` ${plan.version}` : '' })} · {countText(props.t, coverage.planNodes, 'graphCoverageOne', 'graphCoverageOther', { top: String(coverage.topNodes) })} · {teamReady ? coverageLineOf(coverage, props.t) : props.t('graphWaitingTeam')}
          {planLoadedAt !== null ? props.t('refreshAt', { clock: formatClock(planLoadedAt) }) : ''}
        </div>
      )}

      <GraphNotices planIssues={planIssues} attention={attention} onFocusTask={focusTask} t={props.t} />

      {team === undefined && !hasPlan && (
        <div className={styles.emptyBlock}>
          {props.t('graphNoTeam')}
        </div>
      )}
      {team !== undefined && tasks.length === 0 && planNodes.length === 0 && (
        <div className={styles.emptyBlock}>
          {props.t('graphNoTasks')}
        </div>
      )}

      {hasEdges && graphView === 'current' && (
        <>
          <DagMap
            nodes={graphNodes}
            selectedId={selectedNode?.id ?? null}
            childCounts={childCounts}
            wide={dagWide}
            onSelect={(id) => { setExpandedId(current => (current === id ? null : id)) }}
            t={props.t}
          />
          <div className={styles.edgesHint}>
            {props.t('graphEdgesHint')}
          </div>
          {selectedNode !== null && (
            <section className={styles.selectedNodeSection} data-testid="graph-selected-node">
              <div className={styles.sectionEyebrow}>{props.t('graphSelectedNode')}</div>
              {renderNodeCard(selectedNode, 'selected')}
            </section>
          )}
        </>
      )}

      {graphView === 'current' && (hasEdges ? (
        <details className={styles.allNodesDetails} data-testid="graph-all-nodes">
          <summary className={styles.allNodesSummary}>
            {props.t('graphAllNodesToggle', { count: String(graphNodes.length) })}
          </summary>
          <div className={styles.allNodesBody}>
            {waves.map(wave => (
              <section key={wave.level} className={styles.selectedNodeSection}>
                <div className={styles.waveTitle}>
                  {props.t('graphWaveTitle', { index: String(wave.level + 1) })}{wave.tasks.length > 1 ? props.t('parallelCount', { count: String(wave.tasks.length) }) : ''}
                </div>
                {wave.tasks.map(node => renderNodeCard(node, 'list'))}
              </section>
            ))}
          </div>
        </details>
      ) : graphNodes.length > 0 && (
        <section className={styles.selectedNodeSection}>
          <div className={styles.waveTitle}>{props.t('graphNoEdges')}</div>
          {graphNodes.map(node => renderNodeCard(node, 'list'))}
        </section>
      ))}

      {unmappedTasks.length > 0 && (
        <section className={styles.selectedNodeSection}>
          <div className={styles.waveTitle}>{props.t('graphUnplannedTasks')}</div>
          {unmappedTasks.map((task) => {
            const owner = task.ownerName ?? (task.ownerId !== undefined ? memberById.get(task.ownerId)?.name : undefined) ?? props.t('unassigned')
            return (
              <div key={task.id} className={`${styles.cardBox} ${styles.diffSummary}`}>
                <strong>{task.id}</strong> · {shortLabel(task.subject !== '' ? task.subject : task.id, 60)}
                {' · '}{props.t('graphOwner', { name: owner })} · {task.status}
              </div>
            )
          })}
        </section>
      )}

      {planState === 'ready' && planText !== null && (
        <details className={styles.planDetails}>
          <summary className={styles.detailsSummary}>{props.t('graphPlanSource')}</summary>
          <pre className={styles.planSourcePre}>{planText}</pre>
        </details>
      )}
    </div>
  )
}
