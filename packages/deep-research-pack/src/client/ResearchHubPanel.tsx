import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button, IconBrowseOutlineRegular, SegmentedTabs } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { scanRunsCatalog, type RunCatalogResult } from '../lib/workspace/runs-catalog.ts'
import type { RunSource } from '../lib/run/run-context.ts'
import {
  resolveRunSessionMatch,
  type ResearchSessionsSnapshotLike,
  type RunSessionMatch,
} from '../lib/events/research-projection.ts'
import { MethodLibraryView, type MethodLibraryInjected, type MethodLibraryViewProps } from './MethodLibraryView.tsx'
import type { MethodLibraryLeaveStatus } from './method-library/model.ts'
import { DefaultsPanel } from './defaults/DefaultsPanel.tsx'
import type { DefaultsStore } from './defaults/store.ts'
import { OrcaMark } from './BrandMark.tsx'
import { RESEARCH_TOOL_KEYS } from './keys.ts'
import { RunsView } from './research-hub/RunsView.tsx'
import { LensesView } from './research-hub/LensesView.tsx'
import css from './research-hub/hub.module.css'

export type HubTab = 'runs' | 'methods' | 'lenses'

export interface HubTabRequest {
  readonly get: () => HubTab | null
  readonly clear: () => void
  readonly subscribe: (listener: () => void) => () => void
}

export interface ResearchHubInjected {
  readonly runSource: (sessionId: SessionId) => RunSource
  readonly methodLibrary: MethodLibraryInjected
  readonly defaultsStore?: DefaultsStore
  readonly requestedTab?: HubTabRequest
  readonly openSession?: (sessionId: SessionId) => void
  readonly openStatus?: (expectedSessionId?: SessionId) => void
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly backToChat: () => void
  readonly startResearch: (prompt?: string) => void
  readonly readStoredSessionId?: () => string | null
  readonly registerLeaveGuard?: (guard: (() => boolean) | null) => void
  readonly selectedWorkspacePath?: {
    readonly getSnapshot: () => string | null
    readonly subscribe: (listener: () => void) => () => void
  }
}

const EMPTY_WS_OBSERVABLE = {
  getSnapshot: (): string | null => null,
  subscribe: (): (() => void) => () => {},
}

function normalizeHubCwd(path: string | null | undefined): string | null {
  if (typeof path !== 'string') return null
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '').trim()
  return normalized === '' ? null : normalized
}

interface HubWorkspacesStateLike {
  readonly phase?: string
  readonly items?: readonly { readonly path: string }[]
  readonly archivedSessionIds: readonly string[]
}

function useEmptyWorkspaces<T>(selector: (state: HubWorkspacesStateLike) => T): T {
  return selector({ archivedSessionIds: [] })
}

export type ResearchHubPanelProps = PropsRuntime<'main'> & PropsLocale<'deepResearchPack'> & ResearchHubInjected

/** 左侧栏全局入口图标（`sidebar.panellist`）。 */
export function ResearchHubIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconBrowseOutlineRegular size={size} />
}

/**
 * 全局「研究工作台（Research Hub）」main keyed 面板：
 * 聚合当前工作区 `drt_*` 研究档案、方法库与 8 条研究透镜；
 * 档案卡通过 Host `researchRun` 投影精确关联所属会话，彻底避免跨会话打开终稿串台。
 */
export function ResearchHubPanel(props: ResearchHubPanelProps): ReactNode {
  const {
    t, useSessions, runSource, methodLibrary, defaultsStore, requestedTab,
    openSession, openStatus, openFinal, backToChat, startResearch, readStoredSessionId,
    registerLeaveGuard, selectedWorkspacePath,
  } = props
  const sessions = useSessions((state) => state)
  const useWorkspacesHook = (props as {
    readonly useWorkspaces?: <T>(selector: (state: HubWorkspacesStateLike) => T) => T
  }).useWorkspaces ?? useEmptyWorkspaces
  const workspacesState = useWorkspacesHook((state) => state)
  const archivedSessionIds = workspacesState.archivedSessionIds
  const archivedSet = useMemo(() => new Set<string>(archivedSessionIds), [archivedSessionIds])
  const selectedWsObs = selectedWorkspacePath ?? EMPTY_WS_OBSERVABLE
  const selectedWorkspaceRaw = useSyncExternalStore(selectedWsObs.subscribe, selectedWsObs.getSnapshot, selectedWsObs.getSnapshot)
  const rawTargetWorkspaceCwd = normalizeHubCwd(selectedWorkspaceRaw)
  const targetWorkspaceCwd = (() => {
    if (rawTargetWorkspaceCwd === null) return null
    const items = workspacesState.items
    if (!Array.isArray(items) || workspacesState.phase === 'pending') return rawTargetWorkspaceCwd
    if (items.length <= 1) return null
    return items.some((ws) => normalizeHubCwd(ws.path) === rawTargetWorkspaceCwd) ? rawTargetWorkspaceCwd : null
  })()
  const storedId = readStoredSessionId?.() ?? null
  const mainMountedSessionId: SessionId | null = (() => {
    const subagentKind = RESEARCH_TOOL_KEYS[3]
    for (const id of sessions.ids) {
      if (archivedSet.has(id)) continue
      const row = sessions.byId[id] as {
        readonly id: SessionId; readonly origin?: string; readonly retainedBy?: { readonly mainView?: number }
      } | undefined
      if (row !== undefined && row.origin !== subagentKind && (row.retainedBy?.mainView ?? 0) > 0) {
        return row.id
      }
    }
    return null
  })()
  const activeSessionId: SessionId | null = (() => {
    const subagentKind = RESEARCH_TOOL_KEYS[3]
    const matchesTargetWs = (cwd: string | undefined): boolean =>
      targetWorkspaceCwd === null || normalizeHubCwd(cwd) === targetWorkspaceCwd
    for (const id of sessions.ids) {
      if (archivedSet.has(id)) continue
      const row = sessions.byId[id] as {
        readonly id: SessionId; readonly origin?: string; readonly cwd?: string; readonly retainedBy?: { readonly mainView?: number }
      } | undefined
      if (row !== undefined && row.origin !== subagentKind && (row.retainedBy?.mainView ?? 0) > 0 && matchesTargetWs(row.cwd)) {
        return row.id
      }
    }
    if (storedId !== null && !archivedSet.has(storedId)) {
      const row = sessions.byId[storedId as SessionId]
      if (row !== undefined && row.origin !== subagentKind && matchesTargetWs(row.cwd)) return row.id
    }
    for (const id of sessions.ids) {
      if (archivedSet.has(id)) continue
      const row = sessions.byId[id]
      if (row !== undefined && row.origin !== subagentKind && matchesTargetWs(row.cwd)) return row.id
    }
    return null
  })()
  const activeWorkspaceCwd = activeSessionId !== null ? (sessions.byId[activeSessionId]?.cwd ?? null) : null

  const [tab, setTab] = useState<HubTab>(() => {
    const req = requestedTab?.get() ?? null
    if (req !== null) {
      requestedTab?.clear()
      return req
    }
    return 'runs'
  })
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
    setTab(next)
  }, [tab, canLeaveMethods])
  const handleBackToChat = useCallback((): void => {
    if (!canLeaveMethods()) return
    backToChat()
  }, [canLeaveMethods, backToChat])
  const handleStartResearch = useCallback((prompt?: string): void => {
    if (!canLeaveMethods()) return
    startResearch(prompt)
  }, [canLeaveMethods, startResearch])

  useEffect(() => {
    if (requestedTab === undefined) return undefined
    const consume = (): void => {
      const next = requestedTab.get()
      if (next !== null) {
        requestedTab.clear()
        if (next === 'methods' || canLeaveMethodsRef.current()) setTab(next)
      }
    }
    consume()
    return requestedTab.subscribe(consume)
  }, [requestedTab])

  const reloadRuns = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  useEffect(() => {
    if (activeSessionId === null) {
      setCatalog({ runs: [], dirErrors: [] })
      setLoading(false)
      return undefined
    }
    const controller = new AbortController()
    setLoading(true)
    void scanRunsCatalog(runSource(activeSessionId), controller.signal).then(
      (res) => {
        if (!controller.signal.aborted) {
          setCatalog(res)
          setLoading(false)
        }
      },
      (err) => {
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
    { value: 'lenses', label: t('hubTabLenses'), id: 'hub-tab-lenses', panelId: 'hub-panel-lenses' },
  ]

  return (
    <section className={css.root} data-testid="deep-research-hub" data-research-face="hub">
      <header className={css.header}>
        <div className={css.brandGroup}>
          <OrcaMark size={24} />
          <div className={css.titleBlock}>
            <h1 className={css.title}>{t('hubTitle')}</h1>
            <p className={css.subtitle}>{t('hubSubtitle')}</p>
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
          {activeSessionId !== null ? (
            <MethodLibraryView
              {...({ ...props, sessionId: activeSessionId, ...methodLibrary, registerLeaveGuard: registerMethodLeaveGuard } as unknown as MethodLibraryViewProps)}
            />
          ) : (
            <div className={css.panelBody}>
              <div className={css.emptyState}>
                <div>{t('hubMethodsNeedSession')}</div>
                <Button variant="primary" size="sm" onClick={() => { handleStartResearch() }}>{t('hubNewResearch')}</Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          id={tab === 'runs' ? 'hub-panel-runs' : 'hub-panel-lenses'}
          role="tabpanel"
          aria-labelledby={tab === 'runs' ? 'hub-tab-runs' : 'hub-tab-lenses'}
          className={css.panelBody}
        >
          {tab === 'runs' && (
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
                const shouldActivateSession = ownerSessionId !== null
                  || (mainMountedSessionId !== null && mainMountedSessionId !== targetSessionId)
                if (shouldActivateSession) openSession?.(targetSessionId)
                backToChat()
                openFinal(targetSessionId, finalPath)
              }}
              onStartResearch={() => { startResearch() }}
              t={t}
            />
          )}
          {tab === 'lenses' && (
            <>
              {activeSessionId !== null && defaultsStore !== undefined && (
                <section className={css.defaultsSection} data-testid="hub-lenses-defaults" aria-label={t('hubDefaultsSectionTitle')}>
                  <DefaultsPanel sessionId={activeSessionId} store={defaultsStore} t={t} layout="compact" onOpenMethodLibrary={() => { setTab('methods') }} />
                </section>
              )}
              <LensesView
                onDraftWithLens={(prompt) => { startResearch(prompt) }}
                t={t}
              />
            </>
          )}
        </div>
      )}
    </section>
  )
}
