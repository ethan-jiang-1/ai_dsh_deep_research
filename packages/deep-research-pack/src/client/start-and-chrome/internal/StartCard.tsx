/**
 * StartCard — 意图优先首屏起步卡（D38 / X5）：
 *   - 当会话已绑定有效研究工作区时，不再重复渲染第二套大号工作区路径框（工作区归 DSH Hero 原生选择器）；
 *   - 仅在尚未绑定有效工作区时突出引导目录选择；
 *   - 去除说明书长文与凭据絮叨，聚焦极简副标题 + 4 张带题型标签的起题灵感卡 + 最近活跃/已交付 Run 快捷续接条。
 *
 * 边界：Client 渲染，不进模型请求；点击灵感卡只预填草稿不提交（D18）。
 */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Button, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  countWorkspaceRuns,
  isSessionBlankForStartCard,
  shouldShowStartCard,
  type StartCardSessionFacts,
} from '../../../lib/workspace/start-card.ts'
import { errorDetailOf } from '../../../lib/shared/error-detail.ts'
import { asRecord } from '../../../lib/shared/text-fold.ts'
import {
  resolveSessionDotState,
  selectSessionResearchProjection,
  type ResearchRunProjection,
  type ResearchSessionsSnapshotLike,
} from '../../../lib/events/research-projection.ts'
import { RESEARCH_TOOL_KEYS } from '../../contract/keys.ts'
import {
  finalAvailabilityOf,
  useFinalAvailability,
  type FinalAvailabilityStore,
} from '../../contract/final-availability-store.ts'
import { insertDraftText } from '../../contract/prefill.ts'
import {
  inboxClickableSessionIdsOf,
  loadInboxSeenMarks,
  missingFinalSessionIdsOf,
  partitionInbox,
} from '../inbox-model.ts'
import {
  archivedSessionSetOf,
  deliveredPathOf,
  useEmptySharedWorkspaces,
  type SharedWorkspacesStateLike,
} from '../../contract/cross-panel-state.ts'
import css from '../StartCard.module.css'

/** `conversation.input.dock` 运行时由 DSH 注入的 SessionSnapshot 子集。 */
interface StartCardSessionSnapshotLike {
  readonly blank: boolean
  readonly promptAttempted: boolean
  readonly running: boolean
  readonly openState?: 'cold' | 'loading' | 'open' | 'error'
  readonly pendingSubmissions?: readonly unknown[]
  readonly subagent?: unknown
}

/** 注入面：会话身份、当前工作区、只读文件列表与一次性消息探测。 */
export interface StartCardInjected {
  sessionId: SessionId
  workspaceTitle: string | null
  workspacePath: string | null
  listDir: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<readonly { name: string }[]>
  hasUserMessage: (sessionId: SessionId) => Promise<boolean>
  chooseWorkspace: () => Promise<void>
  openSession?: (sessionId: SessionId) => void
  openSessionFinal?: (sessionId: SessionId, path: string) => void
  openHub?: () => void
  readonly inputActions?: InputActions
  readonly session?: StartCardSessionSnapshotLike
  readonly useSession?: <T>(selector: (state: StartCardSessionSnapshotLike | undefined) => T) => T
  readonly useConversation?: <T>(selector: (state: { readonly activeTargets: ReadonlySet<string> }) => T) => T
  readonly useSessions?: <T>(selector: (state: ResearchSessionsSnapshotLike) => T) => T
  readonly useWorkspaces?: <T>(selector: (state: SharedWorkspacesStateLike) => T) => T
  readonly useInput?: <T>(selector: (state: { readonly draft?: string }) => T) => T
  /** 终稿可用性单一事实（BUG-772）：最近 Run 的「打开终稿」也是「可读」承诺，须同源校验。 */
  readonly finalAvailability?: FinalAvailabilityStore | undefined
  /** 是否剔除已在 ResearchInboxCard 展示的会话，避免首屏重复出现（D2=A / UX-01）。 */
  readonly excludeInboxShown?: boolean | undefined
  /** 测试注入 storage；缺省 = window.localStorage。 */
  readonly storage?: Storage | undefined
}

/** Dock 组件的完整 props。 */
export type StartCardProps = PropsRuntime<'conversation.input.dock'> & PropsLocale<'deepResearchPack'> & StartCardInjected

const STARTER_TEMPLATES = [
  { id: 'landscape', badgeKey: 'startBadgeLandscape', titleKey: 'startTplLandscapeTitle', promptKey: 'startTplLandscapePrompt', outcomeKey: 'startOutcomeLandscape' },
  { id: 'diligence', badgeKey: 'startBadgeDiligence', titleKey: 'startTplDiligenceTitle', promptKey: 'startTplDiligencePrompt', outcomeKey: 'startOutcomeDiligence' },
  { id: 'compare', badgeKey: 'startBadgeCompare', titleKey: 'startTplCompareTitle', promptKey: 'startTplComparePrompt', outcomeKey: 'startOutcomeCompare' },
  { id: 'fact-check', badgeKey: 'startBadgeFactCheck', titleKey: 'startTplFactCheckTitle', promptKey: 'startTplFactCheckPrompt', outcomeKey: 'startOutcomeFactCheck' },
] as const

interface RecentRunItem {
  readonly sessionId: SessionId
  readonly title: string
  readonly running: boolean
  readonly projection: ResearchRunProjection
}

type SharedWorkspaceItem = NonNullable<SharedWorkspacesStateLike['items']>[number]

function findLiveWorkspaceItem(
  items: SharedWorkspacesStateLike['items'],
  sessionId: SessionId,
  candidateCwd: string | null,
): SharedWorkspaceItem | null {
  const rawItems: unknown = items
  if (!Array.isArray(rawItems) || items === undefined || items.length === 0) return null
  const bySessionId = items.find((ws) => {
    const rawIds: unknown = ws.sessionIds
    return Array.isArray(rawIds) && ws.sessionIds !== undefined && ws.sessionIds.includes(sessionId)
  })
  if (bySessionId !== undefined) return bySessionId
  if (candidateCwd !== null) {
    return items.find(ws => normalizePath(ws.path) === candidateCwd) ?? null
  }
  return null
}

function cleanRunTitle(raw: string | undefined): string | null {
  const trimmed = raw?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

function selectRecentRuns(
  sessionsSnap: ResearchSessionsSnapshotLike,
  sessionId: SessionId,
  resolvedWorkspacePath: string | null,
  archivedIds: readonly string[] | undefined,
  liveSessionIds: readonly string[] | undefined,
  excludedIds?: ReadonlySet<string>,
): readonly RecentRunItem[] {
  if (asRecord(sessionsSnap) === null) return []
  const targetCwd = normalizePath(resolvedWorkspacePath)
  if (targetCwd === null) return []
  const archivedSet = new Set<string>(archivedIds)
  const byRun = new Map<string, RecentRunItem>()
  for (const id of sessionsSnap.ids) {
    if (id === sessionId || archivedSet.has(id) || excludedIds?.has(id)) continue
    const row = sessionsSnap.byId[id]
    if (row === undefined || row.origin === RESEARCH_TOOL_KEYS[3] || row.origin === 'rewind') continue
    const proj = selectSessionResearchProjection(sessionsSnap, id)
    if (proj === null || proj.phase === 'idle' || proj.slug === null) continue
    // BUG-940：seeded fork 不是独立最近研究（BUG-852 的同一判据，StartCard 消费面漏了）。
    if (proj.isSeeded === true) continue
    const rowRec = asRecord(row)
    const rowCwd = normalizePath(row.cwd)
    const inTargetWorkspace = rowCwd === targetCwd
      || (rowCwd === null && Array.isArray(liveSessionIds) && liveSessionIds.includes(id))
    if (!inTargetWorkspace) continue
    const titleStr = typeof rowRec?.title === 'string' ? rowRec.title : undefined
    const displayTitleStr = typeof rowRec?.displayTitle === 'string' ? rowRec.displayTitle : undefined
    const item: RecentRunItem = {
      sessionId: id,
      title: cleanRunTitle(titleStr) ?? cleanRunTitle(displayTitleStr) ?? `drt_${proj.slug}`,
      running: rowRec?.running === true,
      projection: proj,
    }
    // BUG-940：同一 (cwd, slug) 只留一条（含 cwd 维度；cwd 未知的 live 行单独成键）。
    const key = `${rowCwd ?? ''}\u0000${proj.slug}`
    const existing = byRun.get(key)
    if (existing === undefined || proj.updatedAt > existing.projection.updatedAt) byRun.set(key, item)
  }
  const items = [...byRun.values()]
  items.sort((a, b) => {
    const pDiff = phasePriority(b.projection.phase) - phasePriority(a.projection.phase)
    return pDiff !== 0 ? pDiff : b.projection.updatedAt - a.projection.updatedAt
  })
  return items.slice(0, 2)
}

function fillComposerDraft(
  actions: InputActions | undefined,
  text: string,
  lastTemplateRef: { current: string | null },
  currentDraft: string | undefined,
): void {
  if (actions === undefined) return
  if (currentDraft !== undefined) {
    if (currentDraft.trim() === '' || (lastTemplateRef.current !== null && currentDraft === lastTemplateRef.current)) {
      actions.setDraft(text)
      lastTemplateRef.current = text
      return
    }
    const appended = currentDraft.endsWith('\n') ? text : `\n${text}`
    insertDraftText(actions, appended)
    lastTemplateRef.current = null
    return
  }
  if (lastTemplateRef.current !== null) {
    actions.setDraft(text)
    lastTemplateRef.current = text
    return
  }
  if (!insertDraftText(actions, text)) actions.setDraft(text)
  lastTemplateRef.current = text
}

function normalizePath(path: string | null | undefined): string | null {
  if (typeof path !== 'string') return null
  const clean = path.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  return clean === '' ? null : clean
}

function phasePriority(phase: ResearchRunProjection['phase']): number {
  if (phase === 'hitl_pending') return 3
  if (phase === 'running' || phase === 'intake') return 2
  if (phase === 'delivered') return 1
  return 0
}

const EMPTY_SESSIONS_SNAPSHOT: ResearchSessionsSnapshotLike = {
  ids: [],
  byId: {},
  projectionsBySession: {},
}

const EMPTY_ACTIVE_TARGETS: ReadonlySet<string> = new Set()

function useEmptySessions<T>(selector: (state: ResearchSessionsSnapshotLike) => T): T {
  return selector(EMPTY_SESSIONS_SNAPSHOT)
}

function useEmptyConversation<T>(selector: (state: { readonly activeTargets: ReadonlySet<string> }) => T): T {
  return selector({ activeTargets: EMPTY_ACTIVE_TARGETS })
}

function useAbsentSession<T>(selector: (state: StartCardSessionSnapshotLike | undefined) => T): T {
  return selector(undefined)
}

function useAbsentInput<T>(selector: (state: { readonly draft?: string }) => T): T {
  return selector({})
}

function readOptionalInputDraft(state: { readonly draft?: string } | null | undefined): string | undefined {
  return state?.draft
}

function withOptionalFallback<T>(value: T | undefined, fallback: T): T {
  return value ?? fallback
}

function buildStartCardSessionFacts(
  liveSession: StartCardSessionSnapshotLike | undefined,
  options: {
    readonly hasActiveConversationTarget: boolean
    readonly summaryBlank: boolean | undefined
    readonly hasResearchRunActivity: boolean
  },
): StartCardSessionFacts | undefined {
  const { hasActiveConversationTarget, summaryBlank, hasResearchRunActivity } = options
  if (liveSession !== undefined) {
    return {
      blank: liveSession.blank,
      promptAttempted: liveSession.promptAttempted,
      running: liveSession.running,
      ...(liveSession.openState === undefined ? {} : { openState: liveSession.openState }),
      pendingSubmissionCount: liveSession.pendingSubmissions?.length ?? 0,
      hasActiveConversationTarget,
      isSubagent: liveSession.subagent !== null && liveSession.subagent !== undefined,
      ...(summaryBlank === undefined ? {} : { summaryBlank }),
      hasResearchRunActivity,
    }
  }
  if (hasActiveConversationTarget || summaryBlank === false || hasResearchRunActivity) {
    return {
      blank: summaryBlank !== false,
      promptAttempted: false,
      running: false,
      hasActiveConversationTarget,
      ...(summaryBlank === undefined ? {} : { summaryBlank }),
      hasResearchRunActivity,
    }
  }
  return undefined
}

interface StartCardProbeState {
  readonly sessionId: SessionId
  readonly status: 'loading' | 'ready'
  readonly hasUserMessage: boolean
  readonly diskRunCount: number
}

/**
 * 意图优先首屏起步卡。
 * @param props - dock props + 注入面。
 */
export function StartCard(props: StartCardProps): ReactElement | null {
  const {
    sessionId, workspacePath, listDir, hasUserMessage, chooseWorkspace,
    openSession, openSessionFinal, openHub, t,
    inputActions, session: propSession,
    useSession: useSessionProp,
    useConversation: useConversationProp,
    useSessions: useSessionsProp,
    useWorkspaces: useWorkspacesProp,
    useInput: useInputProp,
    finalAvailability,
  } = props
  const useSessionHook = withOptionalFallback(useSessionProp, useAbsentSession)
  const liveSession = useSessionHook(state => state) ?? propSession
  const useConversationHook = withOptionalFallback(useConversationProp, useEmptyConversation)
  const hasActiveConversationTarget = useConversationHook(state => state.activeTargets.size > 0)
  const useSessionsHook = withOptionalFallback(useSessionsProp, useEmptySessions)
  const sessionsSnap = useSessionsHook(state => state)
  const useWorkspacesHook = withOptionalFallback(useWorkspacesProp, useEmptySharedWorkspaces)
  const workspacesState: SharedWorkspacesStateLike = useWorkspacesHook(state => state)
  const archivedIds = workspacesState.archivedSessionIds
  const useInputHook = withOptionalFallback(useInputProp, useAbsentInput)
  const currentDraft = useInputHook(state => readOptionalInputDraft(state))
  const safeInputActions = withOptionalFallback<InputActions | undefined>(inputActions, undefined)
  // BUG-772：最近 Run 行的「打开终稿」与胶囊/书架是同一条承诺——先问终稿可用性事实。
  const availabilityFacts = useFinalAvailability(finalAvailability)

  const currentSessionRow = asRecord(sessionsSnap.byId[sessionId])
  const sessionRowCwd = normalizePath(typeof currentSessionRow?.cwd === 'string' ? currentSessionRow.cwd : undefined)
  const liveSessionRecord = asRecord(liveSession)
  const liveSessionCwd = normalizePath(typeof liveSessionRecord?.cwd === 'string' ? liveSessionRecord.cwd : undefined)
  const workspaceItems = workspacesState.items
  const candidateCwd = liveSessionCwd ?? sessionRowCwd
  const liveWorkspaceItem = findLiveWorkspaceItem(workspaceItems, sessionId, candidateCwd)
  const resolvedWorkspacePath = liveWorkspaceItem?.path ?? liveSessionCwd ?? sessionRowCwd ?? workspacePath
  const summaryBlank = typeof currentSessionRow?.blank === 'boolean' ? currentSessionRow.blank : undefined
  const currentProjection = selectSessionResearchProjection(sessionsSnap, sessionId)
  const hasResearchRunActivity = currentProjection !== null && currentProjection.phase !== 'idle'

  const sessionFacts = buildStartCardSessionFacts(liveSession, {
    hasActiveConversationTarget,
    summaryBlank,
    hasResearchRunActivity,
  })

  // DSH 原生会话/对话态已证明非空白（含同会话点击发送的首帧）→ 同步收起，且不再发起无谓探测。
  const liveAllowed = sessionFacts === undefined || isSessionBlankForStartCard(sessionFacts)

  const [probe, setProbe] = useState<StartCardProbeState>({
    sessionId,
    status: 'loading',
    hasUserMessage: false,
    diskRunCount: 0,
  })
  const [choosing, setChoosing] = useState(false)
  const [chooseError, setChooseError] = useState<string | null>(null)
  /** 目录选择请求代次：切会话/重复点击后，旧 promise 的结算不得改写当前 UI（BUG-409）。 */
  const chooseTokenRef = useRef(0)
  const lastTemplateRef = useRef<string | null>(null)
  useEffect(() => {
    chooseTokenRef.current += 1
    lastTemplateRef.current = null
    setChoosing(false)
    setChooseError(null)
  }, [sessionId])
  useEffect(() => {
    if (!liveAllowed) return
    const controller = new AbortController()
    let cancelled = false
    const isCancelled = (): boolean => cancelled
    void (async () => {
      try {
        const userMessage = await hasUserMessage(sessionId)
        // workspaceFiles.list 拒绝空路径（gateway/bad-request）；`''` = 工作区根，映射成 `.`。
        const entries = userMessage ? [] : await listDir(sessionId, '.', controller.signal)
        if (isCancelled()) return
        setProbe({
          sessionId,
          status: 'ready',
          hasUserMessage: userMessage,
          diskRunCount: countWorkspaceRuns(entries),
        })
      } catch {
        // 工作区/会话探测不可达不阻塞启动卡渲染，显式置 ready 兜底态
        if (!isCancelled()) {
          setProbe({
            sessionId,
            status: 'ready',
            hasUserMessage: false,
            diskRunCount: 0,
          })
        }
      }
    })()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [sessionId, liveAllowed, listDir, hasUserMessage, resolvedWorkspacePath])

  const liveSessionIds = liveWorkspaceItem?.sessionIds
  const excludeInboxShown = props.excludeInboxShown === true
  const inboxStorage = props.storage
  const inboxShownIds = (() => {
    if (!excludeInboxShown || !liveAllowed) return undefined
    const marks = loadInboxSeenMarks(
      inboxStorage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined),
    )
    const missingFinalIds = missingFinalSessionIdsOf(
      sessionsSnap,
      (id, deliveredPath) => finalAvailabilityOf(availabilityFacts, id, deliveredPath) === 'missing',
    )
    const partition = partitionInbox(sessionsSnap, marks, {
      archivedIds: archivedSessionSetOf(workspacesState),
      missingFinalIds,
    })
    const ids = inboxClickableSessionIdsOf(partition)
    return ids.size > 0 ? ids : undefined
  })()
  const recentRuns: readonly RecentRunItem[] = selectRecentRuns(
    sessionsSnap,
    sessionId,
    resolvedWorkspacePath,
    archivedIds,
    liveSessionIds,
    inboxShownIds,
  )

  // recentRuns 每次渲染都是新数组：按「会话 + 终稿路径」拼键，只在集合真变时补探（ensure 另自带 TTL 去重）。
  const recentFinalTargets = recentRuns
    .map(item => ({ sessionId: item.sessionId, deliveredPath: deliveredPathOf(item.projection) }))
    .filter((entry): entry is { readonly sessionId: SessionId; readonly deliveredPath: string } => entry.deliveredPath !== null)
  const recentFinalKey = recentFinalTargets.map(entry => `${entry.sessionId}\u0000${entry.deliveredPath}`).join('|')
  const recentFinalTargetsRef = useRef(recentFinalTargets)
  recentFinalTargetsRef.current = recentFinalTargets
  useEffect(() => {
    if (finalAvailability === undefined) return
    for (const entry of recentFinalTargetsRef.current) finalAvailability.ensure(entry)
  }, [finalAvailability, recentFinalKey])

  const currentProbe = probe.sessionId === sessionId ? probe : null
  const isVisible = liveAllowed
    && currentProbe !== null
    && currentProbe.status === 'ready'
    && shouldShowStartCard({
      hasUserMessage: currentProbe.hasUserMessage,
      ...(sessionFacts === undefined ? {} : { session: sessionFacts }),
    })
  if (!isVisible) return null
  const diskRunCount = currentProbe.diskRunCount
  const hasValidWorkspace = normalizePath(resolvedWorkspacePath) !== null

  return (
    <section data-testid="deep-research-start" aria-label={t('startAria')} className={css.root}>
      <div className={css.subtitle}>{t('startSubtitle')}</div>

      {/* 仅在尚未绑定有效工作区时突出引导目录选择；已绑定工作区直接由 DSH Hero 选择器承载 */}
      {!hasValidWorkspace && (
        <div className={css.workspacePrompt} data-testid="deep-research-workspace-prompt">
          <div className={css.workspacePromptText}>{t('startWorkspaceNeeded')}</div>
          <Button
            variant="outline"
            size="sm"
            data-testid="deep-research-choose-workspace"
            disabled={choosing}
            onClick={() => {
              if (choosing) return
              const token = ++chooseTokenRef.current
              setChoosing(true)
              setChooseError(null)
              void chooseWorkspace()
                .catch((error: unknown) => {
                  if (chooseTokenRef.current !== token) return
                  setChooseError(t('startChooseWorkspaceFailed', { detail: errorDetailOf(error) }))
                })
                .finally(() => {
                  if (chooseTokenRef.current === token) setChoosing(false)
                })
            }}
          >
            {choosing ? t('startChoosingWorkspace') : t('startChooseWorkspace')}
          </Button>
        </div>
      )}
      {chooseError === null ? null : <div className={css.error} role="alert">{chooseError}</div>}

      <div className={css.templatesGrid}>
        {STARTER_TEMPLATES.map((tpl) => {
          const promptText = t(tpl.promptKey)
          return (
            <button
              key={tpl.id}
              type="button"
              className={css.intentCard}
              data-testid={`deep-research-start-template-${tpl.id}`}
              disabled={safeInputActions === undefined}
              onClick={() => { fillComposerDraft(safeInputActions, promptText, lastTemplateRef, currentDraft) }}
            >
              <div className={css.intentTop}>
                <span className={css.intentTitle}>{t(tpl.titleKey)}</span>
                <Tag tone="outline">{t(tpl.badgeKey)}</Tag>
              </div>
              <div className={css.intentPreview}>{promptText}</div>
              <div className={css.intentOutcome} data-testid={`start-card-outcome-${tpl.id}`}>
                {t(tpl.outcomeKey)}
              </div>
            </button>
          )
        })}
      </div>

      {recentRuns.length > 0 ? (
        <div className={css.recentStrip} data-testid="deep-research-start-recent">
          <span className={css.recentLabel}>{t('startRecentRunsLabel')}</span>
          <div className={css.recentList}>
            {recentRuns.map((item) => {
              const deliveredPath = deliveredPathOf(item.projection)
              const finalMissing = deliveredPath !== null
                && finalAvailabilityOf(availabilityFacts, item.sessionId, deliveredPath) === 'missing'
              const dotState = finalMissing ? 'warning' : resolveSessionDotState(item.projection, item.running)
              const opensFinal = deliveredPath !== null && !finalMissing && openSessionFinal !== undefined
              return (
                <button
                  key={item.sessionId}
                  type="button"
                  className={css.recentItem}
                  data-recent-slug={item.projection.slug ?? ''}
                  data-recent-final={finalMissing ? 'missing' : undefined}
                  onClick={() => {
                    if (opensFinal) openSessionFinal(item.sessionId, deliveredPath)
                    else openSession?.(item.sessionId)
                  }}
                >
                  <StateDot state={dotState} size={8} />
                  <span className={css.recentTitle}>{item.title}</span>
                  <span className={css.recentAction}>
                    {finalMissing
                      ? t('startRecentFinalMissing')
                      : deliveredPath !== null ? t('startRecentOpenFinal') : t('startRecentResume')}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : diskRunCount > 0 && openHub !== undefined ? (
        <div className={css.recentStrip} data-testid="deep-research-start-workspace-runs">
          <span className={css.recentLabel}>
            {t('startWorkspaceRunsSummary', { count: String(diskRunCount) })}
          </span>
          <button
            type="button"
            className={css.recentHubLink}
            onClick={openHub}
          >
            {t('startOpenHubAction')}
          </button>
        </div>
      ) : null}
    </section>
  )
}
