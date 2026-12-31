/**
 * StartCard — 意图优先首屏起步卡（D38 / 方案 3A 收敛）：
 *   - 贯彻「左栏管已有，主列管新建」：历史报告、进行中、待确认与磁盘档案全部由左栏承载，
 *     主列空白首屏不再重复渲染收件台、最近研究或档案兜底条；
 *   - 当会话已绑定有效研究工作区时，不再重复渲染第二套大号工作区路径框（工作区归 DSH Hero 原生选择器）；
 *   - 仅在尚未绑定有效工作区时突出引导目录选择，其余只留极简副标题 + 4 张紧凑起题灵感卡。
 *
 * 边界：Client 渲染，不进模型请求；点击灵感卡只预填草稿不提交（D18）。
 */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  isSessionBlankForStartCard,
  shouldShowStartCard,
  type StartCardSessionFacts,
} from '../../../lib/workspace/start-card.ts'
import { errorDetailOf } from '../../../lib/shared/error-detail.ts'
import { asRecord } from '../../../lib/shared/text-fold.ts'
import {
  selectSessionResearchProjection,
  type ResearchSessionsSnapshotLike,
} from '../../../lib/events/research-projection.ts'
import { insertDraftText } from '../../contract/prefill.ts'
import {
  normalizeWorkspacePath,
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

/** 注入面：会话身份、当前工作区与一次性消息探测。 */
export interface StartCardInjected {
  sessionId: SessionId
  workspacePath: string | null
  hasUserMessage: (sessionId: SessionId) => Promise<boolean>
  chooseWorkspace: () => Promise<void>
  readonly inputActions?: InputActions
  readonly session?: StartCardSessionSnapshotLike
  readonly useSession?: <T>(selector: (state: StartCardSessionSnapshotLike | undefined) => T) => T
  readonly useConversation?: <T>(selector: (state: { readonly activeTargets: ReadonlySet<string> }) => T) => T
  readonly useSessions?: <T>(selector: (state: ResearchSessionsSnapshotLike) => T) => T
  readonly useWorkspaces?: <T>(selector: (state: SharedWorkspacesStateLike) => T) => T
  readonly useInput?: <T>(selector: (state: { readonly draft?: string }) => T) => T
}

/** Dock 组件的完整 props。 */
export type StartCardProps = PropsRuntime<'conversation.input.dock'> & PropsLocale<'deepResearchPack'> & StartCardInjected

const STARTER_TEMPLATES = [
  { id: 'landscape', titleKey: 'startTplLandscapeTitle', promptKey: 'startTplLandscapePrompt', outcomeKey: 'startOutcomeLandscape' },
  { id: 'diligence', titleKey: 'startTplDiligenceTitle', promptKey: 'startTplDiligencePrompt', outcomeKey: 'startOutcomeDiligence' },
  { id: 'compare', titleKey: 'startTplCompareTitle', promptKey: 'startTplComparePrompt', outcomeKey: 'startOutcomeCompare' },
  { id: 'fact-check', titleKey: 'startTplFactCheckTitle', promptKey: 'startTplFactCheckPrompt', outcomeKey: 'startOutcomeFactCheck' },
] as const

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
    return items.find(ws => normalizeWorkspacePath(ws.path) === candidateCwd) ?? null
  }
  return null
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
}

/**
 * 意图优先首屏起步卡。
 * @param props - dock props + 注入面。
 */
export function StartCard(props: StartCardProps): ReactElement | null {
  const {
    sessionId, workspacePath, hasUserMessage, chooseWorkspace, t,
    inputActions, session: propSession,
    useSession: useSessionProp,
    useConversation: useConversationProp,
    useSessions: useSessionsProp,
    useWorkspaces: useWorkspacesProp,
    useInput: useInputProp,
  } = props
  const useSessionHook = withOptionalFallback(useSessionProp, useAbsentSession)
  const liveSession = useSessionHook(state => state) ?? propSession
  const useConversationHook = withOptionalFallback(useConversationProp, useEmptyConversation)
  const hasActiveConversationTarget = useConversationHook(state => state.activeTargets.size > 0)
  const useSessionsHook = withOptionalFallback(useSessionsProp, useEmptySessions)
  const sessionsSnap = useSessionsHook(state => state)
  const useWorkspacesHook = withOptionalFallback(useWorkspacesProp, useEmptySharedWorkspaces)
  const workspacesState: SharedWorkspacesStateLike = useWorkspacesHook(state => state)
  const useInputHook = withOptionalFallback(useInputProp, useAbsentInput)
  const currentDraft = useInputHook(state => readOptionalInputDraft(state))
  const safeInputActions = withOptionalFallback<InputActions | undefined>(inputActions, undefined)

  const currentSessionRow = asRecord(sessionsSnap.byId[sessionId])
  const sessionRowCwd = normalizeWorkspacePath(typeof currentSessionRow?.cwd === 'string' ? currentSessionRow.cwd : undefined)
  const liveSessionRecord = asRecord(liveSession)
  const liveSessionCwd = normalizeWorkspacePath(typeof liveSessionRecord?.cwd === 'string' ? liveSessionRecord.cwd : undefined)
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
    let cancelled = false
    const isCancelled = (): boolean => cancelled
    void (async () => {
      try {
        const userMessage = await hasUserMessage(sessionId)
        if (isCancelled()) return
        setProbe({
          sessionId,
          status: 'ready',
          hasUserMessage: userMessage,
        })
      } catch {
        // 会话消息探测不可达不阻塞启动卡渲染，显式置 ready 兜底态
        if (!isCancelled()) {
          setProbe({
            sessionId,
            status: 'ready',
            hasUserMessage: false,
          })
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [sessionId, liveAllowed, hasUserMessage])

  const currentProbe = probe.sessionId === sessionId ? probe : null
  const isVisible = liveAllowed
    && currentProbe !== null
    && currentProbe.status === 'ready'
    && shouldShowStartCard({
      hasUserMessage: currentProbe.hasUserMessage,
      ...(sessionFacts === undefined ? {} : { session: sessionFacts }),
    })
  if (!isVisible) return null
  const hasValidWorkspace = normalizeWorkspacePath(resolvedWorkspacePath) !== null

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
              <span className={css.intentTitle}>{t(tpl.titleKey)}</span>
              <div className={css.intentPreview}>{promptText}</div>
              <div className={css.intentOutcome} data-testid={`start-card-outcome-${tpl.id}`}>
                {t(tpl.outcomeKey)}
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
