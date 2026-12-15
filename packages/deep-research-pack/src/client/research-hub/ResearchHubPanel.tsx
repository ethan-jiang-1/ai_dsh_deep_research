/**
 * 全局「方法与档案（Research Hub）」main keyed 面板：
 * 平铺三分单责页签（研究档案 | 方法库 | 开题默认），并以 Host `researchRun` 投影精确关联所属会话。
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconBrowseOutlineRegular, Modal, SegmentedTabs } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { scanRunsCatalog, type RunCatalogResult } from '../../lib/workspace/runs-catalog.ts'
import type { RunSource } from '../../lib/run/run-context.ts'
import {
  resolveRunSessionMatch,
  type ResearchSessionsSnapshotLike,
  type RunSessionMatch,
} from '../../lib/events/research-projection.ts'
import type { HubTab, HubTabRequest, MethodLibraryLeaveStatus } from '../contract/hub-types.ts'
import { OrcaMark } from '../contract/BrandMark.tsx'
import {
  EMPTY_SELECTED_WORKSPACE_OBSERVABLE,
  archivedSessionSetOf,
  normalizeWorkspacePath,
  resolveEffectiveWorkspacePath,
  useEmptySharedWorkspaces,
  type SharedWorkspacesStateLike,
} from '../contract/cross-panel-state.ts'
import { RESEARCH_TOOL_KEYS } from '../contract/keys.ts'
import { isInternalMethodSession } from '../../lib/workspace/sidebar-partition.ts'
import { asRecord } from '../../lib/shared/text-fold.ts'
import { RunsView } from './RunsView.tsx'
import { LensesView } from './LensesView.tsx'
import css from './hub.module.css'

export type { HubTab, HubTabRequest }

export interface HubDefaultsSlotProps {
  readonly sessionId: SessionId
  readonly t: PropsLocale<'deepResearchPack'>['t']
}

export interface HubMethodLibrarySlotProps {
  readonly sessionId: SessionId
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly registerLeaveGuard: (guard: (() => MethodLibraryLeaveStatus) | null) => void
  readonly onOpenLensesReference?: () => void
}

export interface ResearchHubInjected {
  readonly runSource: (sessionId: SessionId) => RunSource
  readonly renderDefaultsPanel?: (slot: HubDefaultsSlotProps) => ReactNode
  readonly renderMethodLibrary?: (slot: HubMethodLibrarySlotProps) => ReactNode
  readonly requestedTab?: HubTabRequest
  readonly openSession?: (sessionId: SessionId) => void
  readonly openStatus?: (expectedSessionId?: SessionId) => void
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly backToChat: () => void
  readonly startResearch: (prompt?: string, preferredCwd?: string) => void
  readonly chooseWorkspace?: () => Promise<void>
  readonly readStoredSessionId?: () => string | null
  readonly registerLeaveGuard?: (guard: (() => boolean) | null) => void
  readonly selectedWorkspacePath?: {
    readonly getSnapshot: () => string | null
    readonly subscribe: (listener: () => void) => () => void
  }
}

export type ResearchHubPanelProps = PropsRuntime<'main'> & PropsLocale<'deepResearchPack'> & ResearchHubInjected

/** 左侧栏全局入口图标（`sidebar.panellist`）。 */
export function ResearchHubIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconBrowseOutlineRegular size={size} />
}

export function ResearchHubPanel(props: ResearchHubPanelProps): ReactNode {
  const {
    t, useSessions, runSource, renderDefaultsPanel, renderMethodLibrary, requestedTab,
    openSession, openStatus, openFinal, backToChat, startResearch, chooseWorkspace, readStoredSessionId,
    registerLeaveGuard, selectedWorkspacePath,
  } = props
  const sessions = useSessions(state => state)
  const useWorkspacesHook = (props as {
    readonly useWorkspaces?: <T>(selector: (state: SharedWorkspacesStateLike) => T) => T
  }).useWorkspaces ?? useEmptySharedWorkspaces
  const workspacesState = useWorkspacesHook(state => state)
  const archivedSet = useMemo(() => archivedSessionSetOf(workspacesState), [workspacesState])
  const selectedWsObs = selectedWorkspacePath ?? EMPTY_SELECTED_WORKSPACE_OBSERVABLE
  const selectedWorkspaceRaw = useSyncExternalStore(selectedWsObs.subscribe, selectedWsObs.getSnapshot, selectedWsObs.getSnapshot)
  const targetWorkspaceCwd = normalizeWorkspacePath(
    resolveEffectiveWorkspacePath(selectedWorkspaceRaw, workspacesState.items, workspacesState.phase),
  )
  const storedId = readStoredSessionId?.() ?? null
  const hasMainViewInfo = Object.values(sessions.byId).some(
    row => typeof asRecord(asRecord(row)?.retainedBy)?.mainView === 'number',
  )
  const mainMountedSessionId: SessionId | null = (() => {
    const subagentKind = RESEARCH_TOOL_KEYS[3]
    for (const id of sessions.ids) {
      if (archivedSet.has(id)) continue
      const row = sessions.byId[id] as {
        readonly id: SessionId
        readonly origin?: string
        readonly agentPreset?: string
        readonly retainedBy?: { readonly mainView?: number }
        readonly projectionValues?: Readonly<Record<string, unknown>>
      } | undefined
      if (row !== undefined && row.origin !== subagentKind && !isInternalMethodSession(row) && (row.retainedBy?.mainView ?? 0) > 0) {
        return row.id
      }
    }
    return null
  })()
  const activeSessionId: SessionId | null = (() => {
    const subagentKind = RESEARCH_TOOL_KEYS[3]
    const matchesTargetWs = (cwd: string | undefined): boolean =>
      targetWorkspaceCwd === null || normalizeWorkspacePath(cwd) === targetWorkspaceCwd
    for (const id of sessions.ids) {
      if (archivedSet.has(id)) continue
      const row = sessions.byId[id] as {
        readonly id: SessionId
        readonly origin?: string
        readonly cwd?: string
        readonly agentPreset?: string
        readonly retainedBy?: { readonly mainView?: number }
        readonly projectionValues?: Readonly<Record<string, unknown>>
      } | undefined
      if (row !== undefined && row.origin !== subagentKind && !isInternalMethodSession(row)
        && (row.retainedBy?.mainView ?? 0) > 0 && matchesTargetWs(row.cwd)) {
        return row.id
      }
    }
    if (storedId !== null && !archivedSet.has(storedId)) {
      const row = sessions.byId[storedId as SessionId]
      if (row !== undefined && row.origin !== subagentKind && !isInternalMethodSession(row) && matchesTargetWs(row.cwd)) return row.id
    }
    for (const id of sessions.ids) {
      if (archivedSet.has(id)) continue
      const row = sessions.byId[id]
      if (row !== undefined && row.origin !== subagentKind && !isInternalMethodSession(row) && matchesTargetWs(row.cwd)) return row.id
    }
    return null
  })()
  const activeWorkspaceCwd = activeSessionId !== null ? (sessions.byId[activeSessionId]?.cwd ?? null) : null

  const initialReqRef = useRef<HubTab | null | undefined>(undefined)
  if (initialReqRef.current === undefined) {
    const req = requestedTab?.get() ?? null
    if (req !== null) requestedTab?.clear()
    initialReqRef.current = req
  }
  const [tab, setTab] = useState<HubTab>(() => (
    initialReqRef.current === 'methods' || initialReqRef.current === 'defaults'
      ? initialReqRef.current
      : 'runs'
  ))
  const [lensesModalOpen, setLensesModalOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [catalog, setCatalog] = useState<RunCatalogResult>({ runs: [], dirErrors: [] })
  const [refreshTick, setRefreshTick] = useState(0)
  const [guardNotice, setGuardNotice] = useState<string | null>(null)
  const methodLeaveGuardRef = useRef<(() => MethodLibraryLeaveStatus) | null>(null)
  const registerMethodLeaveGuard = useCallback((guard: (() => MethodLibraryLeaveStatus) | null): void => {
    methodLeaveGuardRef.current = guard
  }, [])
  const canLeaveMethods = useCallback((): boolean => {
    if (tab !== 'methods') return true
    const status = methodLeaveGuardRef.current?.() ?? 'allow'
    if (status === 'blocked-saving') {
      setGuardNotice(t('hubMethodSavingBlocked'))
      return false
    }
    if (status === 'confirm-discard') {
      const ok = typeof window === 'undefined' ? true : window.confirm(t('discardUnsaved'))
      if (!ok) return false
    }
    setGuardNotice(null)
    return true
  }, [tab, t])
  const canLeaveMethodsRef = useRef(canLeaveMethods)
  canLeaveMethodsRef.current = canLeaveMethods
  useEffect(() => {
    if (registerLeaveGuard === undefined) return undefined
    registerLeaveGuard(() => canLeaveMethodsRef.current())
    return () => { registerLeaveGuard(null) }
  }, [registerLeaveGuard])
  const handleTabChange = useCallback((next: HubTab): void => {
    if (next === tab) return
    if (!canLeaveMethods()) return
    setLensesModalOpen(false)
    setTab(next)
  }, [tab, canLeaveMethods])
  const handleBackToChat = useCallback((): void => {
    if (!canLeaveMethods()) return
    setLensesModalOpen(false)
    backToChat()
  }, [canLeaveMethods, backToChat])
  const handleStartResearch = useCallback((prompt?: string, preferredCwd?: string): void => {
    if (!canLeaveMethods()) return
    setLensesModalOpen(false)
    startResearch(prompt, preferredCwd)
  }, [canLeaveMethods, startResearch])

  useEffect(() => {
    if (requestedTab === undefined) return undefined
    const consume = (): void => {
      const next = requestedTab.get()
      if (next !== null) {
        requestedTab.clear()
        if (next === 'methods') {
          setTab('methods')
        } else if (canLeaveMethodsRef.current()) {
          setLensesModalOpen(false)
          setTab(next)
        }
      }
    }
    consume()
    return requestedTab.subscribe(consume)
  }, [requestedTab])

  const reloadRuns = useCallback(() => {
    setRefreshTick(tick => tick + 1)
  }, [])

  useEffect(() => {
    if (activeSessionId === null) {
      setCatalog({ runs: [], dirErrors: [] })
      setLoading(false)
      return undefined
    }
    const controller = new AbortController()
    setLoading(true)
    setCatalog({ runs: [], dirErrors: [] })
    void scanRunsCatalog(runSource(activeSessionId), controller.signal).then(
      (res) => {
        if (!controller.signal.aborted) {
          setCatalog(res)
          setLoading(false)
        }
      },
      (err: unknown) => {
        if (!controller.signal.aborted) {
          setCatalog({
            runs: [],
            dirErrors: [{ location: 'active', path: '.', error: err instanceof Error ? err.message : String(err) }],
          })
          setLoading(false)
        }
      },
    )
    return () => { controller.abort() }
  }, [activeSessionId, runSource, refreshTick])

  const sessionMatchByRootPath = useMemo(() => {
    const map: Record<string, RunSessionMatch> = {}
    const snapshot = sessions as unknown as ResearchSessionsSnapshotLike
    for (const run of catalog.runs) {
      map[run.rootPath] = resolveRunSessionMatch({
        slug: run.slug,
        workspaceCwd: activeWorkspaceCwd,
        activeSessionId,
        archivedIds: archivedSet,
        sessions: snapshot,
      })
    }
    return map
  }, [catalog.runs, sessions, activeWorkspaceCwd, activeSessionId, archivedSet])

  const tabItems: [
    { value: HubTab; label: string; id: string; panelId: string },
    ...{ value: HubTab; label: string; id: string; panelId: string }[],
  ] = [
    { value: 'runs', label: t('hubTabRuns'), id: 'hub-tab-runs', panelId: 'hub-panel-runs' },
    { value: 'methods', label: t('hubTabMethods'), id: 'hub-tab-methods', panelId: 'hub-panel-methods' },
    { value: 'defaults', label: t('hubTabDefaults'), id: 'hub-tab-defaults', panelId: 'hub-panel-defaults' },
  ]

  return (
    <section className={css.root} data-testid="deep-research-hub" data-research-face="hub">
      <header className={css.header}>
        <div className={css.brandGroup}>
          <OrcaMark size={24} />
          <div className={css.titleBlock}>
            <h1 className={css.title}>{t('hubTitle')}</h1>
            <p className={css.subtitle}>{t('hubSubtitle')}</p>
            <p className={css.workspaceScope} data-testid="hub-workspace-scope" title={activeWorkspaceCwd ?? undefined}>
              <span>{activeWorkspaceCwd === null ? t('hubWorkspaceNone') : t('hubWorkspaceScope', { path: activeWorkspaceCwd })}</span>
              {chooseWorkspace !== undefined && (
                <button type="button" className={css.workspaceSwitch} onClick={() => { void chooseWorkspace() }}>
                  {t('hubWorkspaceSwitch')}
                </button>
              )}
            </p>
          </div>
        </div>
        <div className={css.actions}>
          <Button variant="outline" size="sm" onClick={handleBackToChat}>{t('hubBackToChat')}</Button>
          <Button variant="primary" size="sm" onClick={() => { handleStartResearch() }}>{t('hubNewResearch')}</Button>
        </div>
      </header>

      <div className={css.tabsBar}>
        <SegmentedTabs
          items={tabItems}
          value={tab}
          onChange={handleTabChange}
          label={t('hubTitle')}
          className={css.tabsControl}
        />
      </div>

      {guardNotice !== null && (
        <div role="status" aria-live="polite" data-testid="hub-leave-guard-notice" className={css.errorBox}>
          {guardNotice}
        </div>
      )}

      {tab === 'methods' ? (
        <div id="hub-panel-methods" role="tabpanel" aria-labelledby="hub-tab-methods" className={css.methodsBody}>
          <div className={css.methodLibrarySlot}>
            {activeSessionId !== null && renderMethodLibrary !== undefined ? (
              renderMethodLibrary({
                sessionId: activeSessionId,
                t,
                registerLeaveGuard: registerMethodLeaveGuard,
                onOpenLensesReference: () => { setLensesModalOpen(true) },
              })
            ) : (
              <div className={css.panelBody}>
                <div className={css.emptyState}>
                  <div>{t('hubMethodsNeedSession')}</div>
                  <Button variant="primary" size="sm" onClick={() => { handleStartResearch() }}>{t('hubNewResearch')}</Button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : tab === 'defaults' ? (
        <div
          id="hub-panel-defaults"
          role="tabpanel"
          aria-labelledby="hub-tab-defaults"
          className={css.panelBody}
        >
          {activeSessionId !== null && renderDefaultsPanel !== undefined ? (
            <section className={css.defaultsSection} data-testid="hub-defaults-panel" aria-label={t('hubDefaultsSectionTitle')}>
              {renderDefaultsPanel({ sessionId: activeSessionId, t })}
            </section>
          ) : (
            <div className={css.emptyState}>
              <div>{t('hubDefaultsNeedSession')}</div>
              <Button variant="primary" size="sm" onClick={() => { handleStartResearch() }}>{t('hubNewResearch')}</Button>
            </div>
          )}
        </div>
      ) : (
        <div
          id="hub-panel-runs"
          role="tabpanel"
          aria-labelledby="hub-tab-runs"
          className={css.panelBody}
        >
          <RunsView
            hasSession={activeSessionId !== null}
            loading={loading}
            result={catalog}
            sessionMatches={sessionMatchByRootPath}
            onRefresh={reloadRuns}
            onEnterSession={(targetSessionId) => {
              openSession?.(targetSessionId)
              backToChat()
              openStatus?.(targetSessionId)
            }}
            onOpenFinal={(finalPath, ownerSessionId) => {
              const targetSessionId = ownerSessionId ?? activeSessionId
              if (targetSessionId === null) return
              const needsMountActivation = mainMountedSessionId !== null
                ? mainMountedSessionId !== targetSessionId
                : (hasMainViewInfo || storedId !== targetSessionId)
              const shouldActivateSession = ownerSessionId !== null || needsMountActivation
              if (shouldActivateSession) openSession?.(targetSessionId)
              backToChat()
              openFinal(targetSessionId, finalPath)
            }}
            onResumeOrphan={(orphanRun) => {
              handleStartResearch(
                t('hubResumeOrphanPrompt', { rootPath: orphanRun.rootPath, title: orphanRun.title }),
                activeWorkspaceCwd ?? undefined,
              )
            }}
            onStartResearch={() => { handleStartResearch(undefined, activeWorkspaceCwd ?? undefined) }}
            t={t}
          />
        </div>
      )}

      {lensesModalOpen && (
        <Modal
          open
          onClose={() => { setLensesModalOpen(false) }}
          title={t('hubLensesModalTitle')}
          closeLabel={t('close')}
          footer={(
            <Button variant="outline" size="sm" data-testid="hub-lenses-modal-close" onClick={() => { setLensesModalOpen(false) }}>
              {t('close')}
            </Button>
          )}
        >
          <div className={css.lensesModalBody} data-testid="hub-lenses-modal">
            <LensesView t={t} />
          </div>
        </Modal>
      )}
    </section>
  )
}
