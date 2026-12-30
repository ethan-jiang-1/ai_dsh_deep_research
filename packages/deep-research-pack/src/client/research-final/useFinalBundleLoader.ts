/**
 * useFinalBundleLoader.ts —— 终稿页签的数据加载、版本切换、可见性重读与 30s 轮询 hook。
 *
 * 将加载与同步副作用从 `ResearchFinalTab.tsx` 抽出，统一经 `finalBundleReducer` 迁移状态，
 * 保证切文档/切版本/慢读中止交错下零旧内容泄漏、热重载失败保留已有正文。
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  FINAL_LEDGER_DIR,
  FINAL_NAME,
  finalReadPlan,
  readArtifact,
  sessionFileOf,
  watchTargetOf,
  type FinalReadPlan,
  openRun,
  type RunSource,
} from '../../lib/run/bundle.ts'
import { reportClientSoftError } from '../contract/dsh-seam.ts'
import { fetchWatchVersion, loadFinalBundleArtifacts } from './brief-status.ts'
import {
  INITIAL_FINAL_BUNDLE_STATE, finalBundleDataFromLoaded, finalBundleReducer, type FinalBundleState,
} from './final-bundle-state.ts'
import { changedWatchedNames, finalViewSetSignatureOf, refreshActionOf } from './html-views.ts'
import type { FinalToolbarView } from './internal/FinalToolbar.tsx'

const REFRESH_MS = 30_000

export interface UseFinalBundleLoaderInput {
  readonly propsSessionId: SessionId
  readonly address: string
  readonly visible: boolean
  readonly runSource: (sessionId: SessionId) => RunSource
  readonly bindCommands?: ((cmds: { refresh: () => void }) => () => void) | undefined
  readonly onDocChanged: () => void
}

export interface FinalBundleLoaderResult {
  readonly file: ReturnType<typeof sessionFileOf>
  readonly sessionId: SessionId
  readonly plan: FinalReadPlan | null
  readonly state: FinalBundleState
  readonly availableVersions: readonly number[]
  readonly view: FinalToolbarView
  readonly selectView: (next: FinalToolbarView, userInitiated?: boolean) => void
  readonly selectVersion: (ver: number) => void
  readonly selectHtmlView: (name: string) => void
  readonly reloadManually: () => void
  readonly getBundleDir: () => string | null
}

export function useFinalBundleLoader(input: UseFinalBundleLoaderInput): FinalBundleLoaderResult {
  const { propsSessionId, address, visible, runSource, bindCommands, onDocChanged } = input
  const file = useMemo(() => sessionFileOf(address), [address])
  const sessionId = (file?.sessionId as SessionId | undefined) ?? propsSessionId
  const sessionIdOrUndefined = ((): SessionId | undefined => sessionId)()

  const [selectedVersion, setSelectedVersion] = useState<number | null>(null)
  const selectedHtmlNameRef = useRef<string | null>(null)
  const htmlSwitchEpochRef = useRef(0)
  const htmlSwitchControllerRef = useRef<AbortController | null>(null)
  const basePlan = useMemo(() => (file === null ? null : finalReadPlan(file.path)), [file])
  const plan = useMemo(() => (
    basePlan === null
      ? null
      : selectedVersion === null
        ? basePlan
        : (finalReadPlan(`${basePlan.dir.replace(/\/+$/, '')}/${FINAL_LEDGER_DIR}/v${String(selectedVersion)}.md`) ?? basePlan)
  ), [basePlan, selectedVersion])

  useEffect(() => {
    setSelectedVersion(null)
    selectedHtmlNameRef.current = null
    htmlSwitchEpochRef.current += 1
    htmlSwitchControllerRef.current?.abort()
    htmlSwitchControllerRef.current = null
  }, [address, sessionId])

  const [state, dispatch] = useReducer(finalBundleReducer, INITIAL_FINAL_BUNDLE_STATE)
  const [view, setView] = useState<FinalToolbarView>('reader')

  const runSourceRef = useRef(runSource)
  runSourceRef.current = runSource
  const onDocChangedRef = useRef(onDocChanged)
  onDocChangedRef.current = onDocChanged
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const viewRef = useRef<FinalToolbarView>(view)
  viewRef.current = view
  const userSelectedViewRef = useRef(false)
  const versionRef = useRef<string | null>(null)
  const setSigRef = useRef<string | null>(null)
  const aliveRef = useRef(true)
  const loadEpochRef = useRef(0)
  const manualControllerRef = useRef<AbortController | null>(null)
  const targetRef = useRef<{ dir: string; name: string } | null>(null)
  const targetNamesRef = useRef<{
    audit: string
    readerName: string | null
    briefName: string | null
    watchBriefName: string | null
  }>({ audit: '', readerName: null, briefName: null, watchBriefName: null })

  useEffect(() => () => {
    manualControllerRef.current?.abort()
    htmlSwitchControllerRef.current?.abort()
  }, [])

  const selectView = useCallback((next: FinalToolbarView, userInitiated = true): void => {
    if (userInitiated) userSelectedViewRef.current = true
    setView(next)
    viewRef.current = next
  }, [])

  const selectVersion = useCallback((ver: number): void => {
    const shownVersion = state.kind === 'ready' ? state.data.shownVersion : null
    const latestAvail = state.kind === 'ready' ? state.data.availableVersions.at(-1) : undefined
    if (ver !== (shownVersion ?? latestAvail)) {
      selectedHtmlNameRef.current = null
      htmlSwitchEpochRef.current += 1
      htmlSwitchControllerRef.current?.abort()
      htmlSwitchControllerRef.current = null
      setSelectedVersion(ver)
    }
  }, [state])

  const selectHtmlView = useCallback((name: string): void => {
    userSelectedViewRef.current = true
    selectedHtmlNameRef.current = name
    if (sessionIdOrUndefined === undefined || state.kind !== 'ready' || !state.data.htmlViews.includes(name)) return
    const targetDir = state.data.dir
    const htmlPath = `${FINAL_LEDGER_DIR}/${name}`
    const epoch = ++htmlSwitchEpochRef.current
    htmlSwitchControllerRef.current?.abort()
    const controller = new AbortController()
    htmlSwitchControllerRef.current = controller
    const isStale = (): boolean => controller.signal.aborted || !aliveRef.current || htmlSwitchEpochRef.current !== epoch
    void (async () => {
      try {
        const opened = await openRun(runSourceRef.current(sessionId), targetDir, { signal: controller.signal })
        if (!opened.ok || isStale()) return
        const htmlArt = await readArtifact(opened.value, htmlPath, { signal: controller.signal })
        if (isStale()) return
        if (htmlArt.state === 'ok' && htmlArt.text !== null) {
          dispatch({ kind: 'html-switched', htmlView: { name: htmlPath, text: htmlArt.text } })
          return
        }
        reportClientSoftError('final-html-switch', new Error(`name=${htmlPath} state=${htmlArt.state}`))
      } catch (error) {
        if (!isStale()) reportClientSoftError('final-html-switch', error)
      }
    })()
  }, [sessionId, sessionIdOrUndefined, state])

  const load = useCallback(async (signal: AbortSignal): Promise<void> => {
    if (sessionIdOrUndefined === undefined || plan === null) return
    const epoch = ++loadEpochRef.current
    const isStale = (): boolean => signal.aborted || !aliveRef.current || loadEpochRef.current !== epoch
    dispatch({ kind: 'load-start', epoch })
    const result = await loadFinalBundleArtifacts({
      runSource: runSourceRef.current(sessionId),
      plan,
      userSelectedView: userSelectedViewRef.current,
      currentView: viewRef.current,
      preferredHtmlName: selectedHtmlNameRef.current,
      signal,
    })
    if (isStale()) return
    if (!result.ok) {
      if (selectedVersion !== null && result.failure === 'finalUnreadable' && !result.availableVersions.includes(selectedVersion)) {
        setSelectedVersion(null)
        return
      }
      dispatch({ kind: 'load-failed', epoch, failure: result.failure, availableVersions: result.availableVersions })
      return
    }
    targetNamesRef.current = {
      audit: result.resolvedPath.slice(result.dir.length + 1),
      readerName: result.readerName,
      briefName: result.briefName,
      watchBriefName: result.watchBriefName,
    }
    targetRef.current = { dir: result.dir, name: result.primaryName }
    if (result.htmlViews.length > 0 && result.htmlState !== 'ok') {
      reportClientSoftError('final-html-state', new Error(`htmlViews=${result.htmlViews.length} name=${result.htmlName ?? '-'} state=${result.htmlState}`))
    }
    setSigRef.current = result.viewSetSignature
    versionRef.current = result.token
    if (result.nextView !== viewRef.current) {
      setView(result.nextView)
      viewRef.current = result.nextView
    }
    dispatch({ kind: 'load-succeeded', epoch, data: finalBundleDataFromLoaded(result) })
  }, [selectedVersion, sessionId, sessionIdOrUndefined, plan])

  const probeWatch = useCallback(async (signal: AbortSignal): Promise<string | null> => {
    const target = targetRef.current
    if (target === null || sessionIdOrUndefined === undefined) return null
    return fetchWatchVersion(
      runSourceRef.current(sessionIdOrUndefined),
      target.dir,
      target.name,
      targetNamesRef.current.watchBriefName,
      signal,
    )
  }, [sessionIdOrUndefined])

  const probeViewSet = useCallback(async (signal: AbortSignal): Promise<string | null> => {
    const target = targetRef.current
    if (target === null || sessionIdOrUndefined === undefined) return null
    const opened = await openRun(runSourceRef.current(sessionIdOrUndefined), target.dir, { signal })
    if (!opened.ok) return null
    const listed = await opened.value.list(FINAL_LEDGER_DIR, { signal })
    if (!listed.ok) return null
    return finalViewSetSignatureOf(listed.value.filter(e => e.type === 'file').map(e => e.name))
  }, [sessionIdOrUndefined])

  const prevDocIdentityRef = useRef<string | null>(null)
  const docIdentity = `${propsSessionId}:${address}`
  useEffect(() => {
    const docChanged = prevDocIdentityRef.current !== docIdentity
    prevDocIdentityRef.current = docIdentity
    aliveRef.current = true
    manualControllerRef.current?.abort()
    manualControllerRef.current = null
    loadEpochRef.current += 1
    const controller = new AbortController()
    targetNamesRef.current = { audit: '', readerName: null, briefName: null, watchBriefName: null }
    targetRef.current = null
    versionRef.current = null
    setSigRef.current = null
    dispatch({ kind: 'doc-reset' })
    if (docChanged) {
      setView('reader')
      userSelectedViewRef.current = false
      viewRef.current = 'reader'
      onDocChangedRef.current()
    }
    void load(controller.signal)
    return () => {
      aliveRef.current = false
      loadEpochRef.current += 1
      controller.abort()
      manualControllerRef.current?.abort()
      manualControllerRef.current = null
    }
  }, [load, docIdentity])

  const readyBodyState = state.kind === 'ready' ? state.data.bodyState : 'absent'
  const readyReaderState = state.kind === 'ready' ? state.data.readerState : 'absent'
  const readyBriefState = state.kind === 'ready' ? state.data.briefState : 'absent'
  const readyHtmlName = state.kind === 'ready' ? (state.data.htmlView?.name ?? null) : null

  useEffect(() => {
    const names = targetNamesRef.current
    const currentTarget = targetRef.current
    if (currentTarget === null || names.audit === '' || sessionIdOrUndefined === undefined) return
    const effectiveView = view === 'claims' ? 'audit' : view
    const name = watchTargetOf({
      view: effectiveView,
      body: readyBodyState,
      reader: readyReaderState,
      brief: readyBriefState,
      audit: names.audit,
      readerName: names.readerName,
      briefName: names.briefName,
      htmlName: readyHtmlName,
      draft: FINAL_NAME,
    })
    if (name === currentTarget.name) return
    const targetDir = currentTarget.dir
    targetRef.current = { dir: targetDir, name }
    versionRef.current = null
    const controller = new AbortController()
    void (async () => {
      const token = await fetchWatchVersion(
        runSourceRef.current(sessionIdOrUndefined), targetDir, name, names.watchBriefName, controller.signal,
      )
      if (!controller.signal.aborted && token !== null) versionRef.current = token
    })()
    return () => { controller.abort() }
  }, [view, readyBodyState, readyReaderState, readyBriefState, readyHtmlName, sessionIdOrUndefined])

  const wasVisibleRef = useRef(visible)
  useEffect(() => {
    const prev = wasVisibleRef.current
    wasVisibleRef.current = visible
    if (prev || !visible || sessionIdOrUndefined === undefined || targetRef.current === null) return
    const controller = new AbortController()
    void (async () => {
      const token = await probeWatch(controller.signal)
      if (controller.signal.aborted || token === null || versionRef.current === token) return
      // versionRef 仅在 load() 完成后提交（BUG-607）：此处提前赋值会导致切页 abort 后永久错过更新。
      void load(controller.signal)
    })()
    return () => { controller.abort() }
  }, [visible, sessionIdOrUndefined, load, probeWatch])

  useEffect(() => {
    if (sessionIdOrUndefined === undefined) return
    const controller = new AbortController()
    const isAborted = (): boolean => controller.signal.aborted
    const timer = setInterval(() => {
      void (async () => {
        const signature = await probeViewSet(controller.signal)
        if (isAborted() || signature === null) return
        const typeChanged = setSigRef.current !== null && signature !== setSigRef.current
        const token = await probeWatch(controller.signal)
        if (isAborted()) return
        const contentChanged = token !== null && versionRef.current !== null && token !== versionRef.current
        const action = refreshActionOf({ typeChanged, contentChanged, visible: visibleRef.current })
        if (action === 'none') return
        if (action === 'stale') {
          const target = targetRef.current
          if (token !== null) versionRef.current = token
          dispatch({
            kind: 'mark-stale',
            staleFiles: changedWatchedNames([{ name: target === null ? '' : target.name, changed: true }]),
          })
          return
        }
        void load(controller.signal)
      })()
    }, REFRESH_MS)
    return () => { clearInterval(timer); controller.abort() }
  }, [sessionIdOrUndefined, load, probeWatch, probeViewSet])

  const reloadManually = useCallback((): void => {
    manualControllerRef.current?.abort()
    const next = new AbortController()
    manualControllerRef.current = next
    void load(next.signal)
  }, [load])

  useEffect(() => {
    if (typeof bindCommands === 'function') return bindCommands({ refresh: reloadManually })
    return undefined
  }, [bindCommands, reloadManually])

  const getBundleDir = useCallback((): string | null => targetRef.current?.dir ?? plan?.dir ?? null, [plan])

  const availableVersions = state.kind === 'ready'
    ? state.data.availableVersions
    : state.kind === 'failed'
      ? state.availableVersions
      : []

  return {
    file,
    sessionId,
    plan,
    state,
    availableVersions,
    view,
    selectView,
    selectVersion,
    selectHtmlView,
    reloadManually,
    getBundleDir,
  }
}
