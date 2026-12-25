/**
 * 「终稿」页签体（学术/投研级单栏 & 全屏三栏精读台）。
 *
 * 形态：认领 `drt_<slug>/` 终稿地址族（`final.md` / `final/vN.md` / `final/readable*.md`）。
 * - 常规侧栏态：单条精致工具栏 + 可折叠目录 + 单列正文 + 150ms 行内证据悬停浮卡；
 * - 全屏态（`tab.sidebar.fullscreen === true` 且容器宽 ≥ 960px）：自动展开为
 *   「左常驻高亮章节 Sticky TOC + 中舒适 `72ch` 精读正文 + 右常驻证据/Critic 核查对照栏」。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MarkdownDelegateProvider, MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { extractNextVersionPriorities, rerunTriageRowsOf } from '../../lib/run/rerun-triage.ts'
import {
  FINAL_BRIEF_NAME, FINAL_LEDGER_DIR, FINAL_NAME, finalReadPlan, finalViewOf, sessionFileOf, watchTargetOf,
} from '../../lib/run/final-target.ts'
import type { BriefDocument } from '../../lib/run/brief-schema.ts'
import type { ArtifactState } from '../../lib/run/artifact-read.ts'
import type { RunSource } from '../../lib/run/run-context.ts'
import type { ReviewVerdict } from '../../lib/review/review-readiness.ts'
import type { ClaimsAuditSummary } from '../../lib/run/claims-verdicts.ts'
import { evidenceAddressOf, isEvidenceAddress, normalizeEvidenceRelPath, parseEvidenceAddress } from '../../lib/run/evidence-card.ts'
import { endorsementSummaryOf, type EvidencePreviewEntry } from '../../lib/run/evidence-preview.ts'
import { linkifyEvidenceCitations } from '../../lib/run/citation-linkify.ts'
import { BriefView, downloadBriefDeckHtml } from './BriefView.tsx'
import { useDraftPrefill, type DraftSelectorHook } from '../contract/prefill.ts'
import { useBriefSlides } from './panel-state.ts'
import {
  buildFinalBars, fetchWatchVersion, loadFinalBundleArtifacts,
  shouldResetFinalViewOnReload, shouldShowStudioToc,
} from './brief-status.ts'
import { CitationHoverLayer } from './CitationHoverLayer.tsx'
import { ClaimsAuditView } from './ClaimsAuditView.tsx'
import { FinalFollowupFooter } from './FinalFollowupFooter.tsx'
import { FinalStatusBanners, finalMarkdownLabels } from './FinalStatusBanners.tsx'
import { FinalToc } from './FinalToc.tsx'
import { FinalToolbar, finalToolbarMetaOf, type FinalToolbarView } from './FinalToolbar.tsx'
import { StudioInspectorPane, type StudioInspectorTab } from './StudioInspectorPane.tsx'
import { useEvidencePreview } from './useEvidencePreview.ts'
import { useContainerWidth, useViewportWidth } from '../contract/useContainerWidth.ts'
import type { ClaimRiskFilter } from '../../lib/run/evidence-preview.ts'
import { reportClientSoftError } from '../contract/dsh-seam.ts'
import { changedWatchedNames, finalViewSetSignatureOf, refreshActionOf } from './html-views.ts'
import { openRun } from '../../lib/run/run-context.ts'
import { isDockedFullscreenTabInfo, isFloatingTabInfo } from '../contract/rightbar-nav.ts'
import { foldHitlPending } from '../../lib/events/hitl-fold.ts'
import { followMonotonicEvents, type Follow } from '../contract/session-follow.ts'
import { RESEARCH_STATUS_TAB_KIND } from '../contract/keys.ts'
import css from './ResearchFinalTab.module.css'

export interface ResearchFinalTabInjected {
  readonly runSource: (sessionId: SessionId) => RunSource
  readonly openStatus?: (opts?: { readonly preferNewPane?: boolean }) => void
  /** V6.0 S3：「过程」直达推理脉络（研究状态 › 推理脉络视图）。 */
  readonly openProcess?: () => void
  /** V6.0 S4：终稿页签内观察 HITL 挂起（全屏阅读时的不打断提示）。 */
  readonly follow: Follow
  readonly toggleFullscreen?: () => void
  /** 终稿缺失时的退出通道（BUG-772）：失败态不得成为死胡同，回到会话继续干活。 */
  readonly backToChat?: (() => void) | undefined
}

export type ResearchFinalTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<'deepResearchPack'> & ResearchFinalTabInjected

const REFRESH_MS = 30_000
type FinalView = FinalToolbarView

/** V6.0 S1：布局切换重建滚动容器后，把正文滚回进入宽幕前的位置（模块级纯函数，避免直接改写 state）。 */
function restoreReadingScroll(el: HTMLDivElement | null, pos: { current: number | null }): void {
  if (el === null || pos.current === null) return
  el.scrollTop = pos.current
  pos.current = null
}

export function ResearchFinalTab(props: ResearchFinalTabProps): ReactNode {
  const tab = props.useTabInfo()
  const isFloating = isFloatingTabInfo(tab)
  const isFullscreen = isDockedFullscreenTabInfo(tab)
  const address = tab.tab.navigation.address
  const markdownLabelsMemo = useMemo(() => finalMarkdownLabels(props.t), [props.t])
  const file = useMemo(() => sessionFileOf(address), [address])
  const sessionId = (file?.sessionId as typeof props.sessionId | undefined) ?? props.sessionId
  const sessionIdOrUndefined = ((): SessionId | undefined => sessionId)()
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null)
  const [availableVersions, setAvailableVersions] = useState<readonly number[]>([])
  const basePlan = useMemo(() => (file === null ? null : finalReadPlan(file.path)), [file])
  const plan = useMemo(() => (
    basePlan === null
      ? null
      : selectedVersion === null
        ? basePlan
        : (finalReadPlan(`${basePlan.dir.replace(/\/+$/, '')}/${FINAL_LEDGER_DIR}/v${String(selectedVersion)}.md`) ?? basePlan)
  ), [basePlan, selectedVersion])
  useEffect(() => { setSelectedVersion(null); setAvailableVersions([]) }, [address, sessionId])

  const ioRef = useRef(props)
  ioRef.current = props
  const visibleRef = useRef(false)
  visibleRef.current = tab.tab.visible
  const viewRef = useRef<FinalView>('reader')
  const userSelectedViewRef = useRef(false)
  const versionRef = useRef<string | null>(null)
  const aliveRef = useRef(true)
  const loadEpochRef = useRef(0)
  const inspectTokenRef = useRef(0)
  const manualControllerRef = useRef<AbortController | null>(null)
  useEffect(() => () => { manualControllerRef.current?.abort() }, [])

  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const rootWidth = useContainerWidth(rootEl)
  const viewportWidth = useViewportWidth()
  const isCompactViewport = viewportWidth !== null && viewportWidth < 768
  const studioActive = isFullscreen && (rootWidth === null || rootWidth >= 960)
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null)
  // V6.0 S1：宽幕精读是用户主动档位——进入前记滚动位置，返回（「返回」或 Esc）后回到原处。
  const readingScrollRef = useRef<number | null>(null)
  // BUG-935：进入专注阅读那次布局切换 effect 也会跑——此刻 bodyEl 还是即将卸载的旧侧栏节点，
  // 不能把保存的位置消费在它身上。只在返回非全屏布局、且当前 body 已真实挂载时恢复一次；
  // bodyEl 换新后 effect 会再触发（返回时新挂载的 sidebar body 才收到 scrollTop）。
  useEffect(() => {
    if (isFullscreen || bodyEl === null || !bodyEl.isConnected) return
    restoreReadingScroll(bodyEl, readingScrollRef)
  }, [isFullscreen, isFloating, bodyEl])
  // V6.0 S4：全屏阅读时的 HITL 观察（并排态对话就在眼前，无需横幅）。
  const [hitlPending, setHitlPending] = useState(false)
  useEffect(() => {
    setHitlPending(false)
    const follow = ioRef.current.follow
    if (sessionIdOrUndefined === undefined) return undefined
    const controller = new AbortController()
    void (async () => {
      try {
        for await (const { events } of followMonotonicEvents(follow, sessionIdOrUndefined, controller.signal)) {
          setHitlPending(foldHitlPending(events).pending)
        }
      } catch (error) {
        if (!controller.signal.aborted) reportClientSoftError('final-tab.follow', error)
      }
    })()
    return () => { controller.abort() }
  }, [sessionIdOrUndefined, props.follow])
  // V6.0 S1：全屏精读的键盘退路——Esc 返回；对输入焦点、活动弹窗与 BriefView 演示模式（preventDefault）让路。
  // 经 ioRef 读最新 props（ref 身份稳定，不入依赖）。
  useEffect(() => {
    if (!isFullscreen || isFloating) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key !== 'Escape') return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable === true) return
      if (typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]') !== null) return
      event.preventDefault()
      ioRef.current.toggleFullscreen?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [isFullscreen, isFloating])
  const [text, setText] = useState<string | null>(null)
  const [readerText, setReaderText] = useState<string | null>(null)
  const [briefDoc, setBriefDoc] = useState<BriefDocument | null>(null)
  // V6.1：final/ 内 HTML 视图载体（lead 手写可视化成品）——名字集合供工具栏入口，最新一份供内嵌渲染
  const [htmlViews, setHtmlViews] = useState<readonly string[]>([])
  const [htmlView, setHtmlView] = useState<{ readonly name: string; readonly text: string } | null>(null)
  const [staleFiles, setStaleFiles] = useState<readonly string[]>([])
  const setSigRef = useRef<string | null>(null)
  const [draftText, setDraftText] = useState<string | null>(null)
  const [failure, setFailure] = useState<'finalUnreadable' | 'finalReadFailed' | 'finalEmpty' | 'finalDirUnreadable' | null>(null)
  const [bodyState, setBodyState] = useState<ArtifactState>('absent')
  const [readerState, setReaderState] = useState<ArtifactState>('absent')
  const [briefState, setBriefState] = useState<ArtifactState>('absent')
  const [loading, setLoading] = useState(true)
  const [loadEpoch, setLoadEpoch] = useState(0)
  const [versions, setVersions] = useState(0)
  const [shownVersion, setShownVersion] = useState<number | null>(null)
  const [fallback, setFallback] = useState(false)
  const [readerName, setReaderName] = useState<string | null>(null)
  const [briefName, setBriefName] = useState<string | null>(null)
  const [reviewVerdict, setReviewVerdict] = useState<ReviewVerdict>('absent')
  const [reviewDetail, setReviewDetail] = useState<string | null>(null)
  const [claimsSummary, setClaimsSummary] = useState<ClaimsAuditSummary | null>(null)
  // BUG-656：16:9 演示模式与页码住页签体——全屏切换会重挂 `BriefView`，状态留在子组件里就会被清零。
  const slideKey = file === null
    ? ''
    : `${sessionIdOrUndefined ?? ''}:${plan?.dir ?? ''}:${plan?.target ?? file.path}`
  const briefSlides = useBriefSlides(slideKey)
  // BUG-640：预填必须能看见「框里现在是什么」——读不到草稿时只追加，绝不整框替换。
  const draftSurface = props as { inputActions?: InputActions; useInput?: DraftSelectorHook }
  const { prefilledCopy, prefillDraft, resetPrefill } = useDraftPrefill({
    inputActions: draftSurface.inputActions, useInput: draftSurface.useInput,
    isFullscreen, toggleFullscreen: isFloating ? undefined : props.toggleFullscreen,
  })
  const [stale, setStale] = useState(false)
  const [resolved, setResolved] = useState<string | null>(null)
  const [view, setView] = useState<FinalView>('reader')
  const [claimsFilter, setClaimsFilter] = useState<ClaimRiskFilter | null>(null)
  const [tocOpen, setTocOpen] = useState(false)
  const [studioTab, setStudioTab] = useState<StudioInspectorTab>('claims')
  useEffect(() => {
    if (!studioActive || view !== 'claims') return
    setStudioTab('claims')
    setView(briefState === 'ok' && briefDoc !== null ? 'brief' : readerState === 'ok' && readerText !== null ? 'reader' : 'audit')
  }, [studioActive, view, briefState, briefDoc, readerState, readerText])
  const [inspectedRel, setInspectedRel] = useState<string | null>(null)
  const [inspectedEntry, setInspectedEntry] = useState<EvidencePreviewEntry | null>(null)
  const targetRef = useRef<{ dir: string; name: string } | null>(null)
  const targetNamesRef = useRef<{
    audit: string
    readerName: string | null
    briefName: string | null
    watchBriefName: string | null
  }>({ audit: '', readerName: null, briefName: null, watchBriefName: null })
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const assignBodyEl = useCallback((el: HTMLDivElement | null): void => { bodyRef.current = el; setBodyEl(el) }, [])

  const resetContentFields = useCallback((): void => {
    setText(null); setReaderText(null); setBriefDoc(null); setDraftText(null)
    setReaderName(null); setBriefName(null); setShownVersion(null)
    setHtmlViews([]); setHtmlView(null); setSigRef.current = null; setStaleFiles([])
  }, [])

  const failLoad = useCallback((
    key: 'finalUnreadable' | 'finalReadFailed' | 'finalEmpty' | 'finalDirUnreadable',
  ): void => {
    resetContentFields()
    setClaimsSummary(null)
    setStale(false)
    setFailure(key)
    setLoading(false)
  }, [resetContentFields])

  viewRef.current = view

  const load = useCallback(async (signal: AbortSignal): Promise<void> => {
    if (sessionIdOrUndefined === undefined || plan === null) return
    const epoch = ++loadEpochRef.current
    const isStale = (): boolean => signal.aborted || !aliveRef.current || loadEpochRef.current !== epoch
    setLoading(true)
    setFailure(null)
    const result = await loadFinalBundleArtifacts({
      runSource: ioRef.current.runSource(sessionId), plan,
      userSelectedView: userSelectedViewRef.current, currentView: viewRef.current, signal,
    })
    if (isStale()) return
    if (!result.ok) {
      failLoad(result.failure)
      return
    }
    setAvailableVersions(result.availableVersions)
    targetNamesRef.current = {
      audit: result.resolvedPath.slice(result.dir.length + 1),
      readerName: result.readerName, briefName: result.briefName, watchBriefName: result.watchBriefName,
    }
    targetRef.current = { dir: result.dir, name: result.primaryName }
    setBodyState(result.bodyState); setReaderState(result.readerState); setBriefState(result.briefState)
    setResolved(result.resolvedPath); setText(result.text); setDraftText(result.draftText); setReaderText(result.readerText)
    setBriefDoc(result.briefDoc); setClaimsSummary(result.claimsSummary)
    setHtmlViews(result.htmlViews)
    setHtmlView(result.htmlName !== null && result.htmlText !== null ? { name: result.htmlName, text: result.htmlText } : null)
    if (result.htmlViews.length > 0 && result.htmlState !== 'ok') {
      reportClientSoftError('final-html-state', new Error(`htmlViews=${result.htmlViews.length} name=${result.htmlName ?? '-'} state=${result.htmlState}`))
    }
    setSigRef.current = result.viewSetSignature
    setReaderName(result.readerName); setBriefName(result.briefName); setShownVersion(result.shownVersion)
    setFallback(result.fallback); setVersions(result.latest)
    if (result.nextView !== viewRef.current) { setView(result.nextView); viewRef.current = result.nextView }
    setReviewVerdict(result.reviewVerdict); setReviewDetail(result.reviewDetail)
    versionRef.current = result.token; setLoading(false); setStale(false); setStaleFiles([]); setLoadEpoch(prev => prev + 1)
  }, [sessionId, sessionIdOrUndefined, plan, failLoad])

  const probeWatch = useCallback(async (signal: AbortSignal): Promise<string | null> => {
    const target = targetRef.current
    if (target === null || sessionIdOrUndefined === undefined) return null
    return fetchWatchVersion(
      ioRef.current.runSource(sessionIdOrUndefined),
      target.dir,
      target.name,
      targetNamesRef.current.watchBriefName,
      signal,
    )
  }, [sessionIdOrUndefined])

  const prevDocIdentityRef = useRef<string | null>(null)
  const docIdentity = `${props.sessionId}:${address}`
  useEffect(() => {
    const docChanged = shouldResetFinalViewOnReload(prevDocIdentityRef.current, docIdentity)
    prevDocIdentityRef.current = docIdentity
    aliveRef.current = true; manualControllerRef.current?.abort(); manualControllerRef.current = null
    loadEpochRef.current += 1; inspectTokenRef.current += 1
    const controller = new AbortController()
    resetContentFields()
    setFallback(false); setBodyState('absent'); setReaderState('absent'); setBriefState('absent')
    setReviewVerdict('absent'); setReviewDetail(null)
    targetNamesRef.current = { audit: '', readerName: null, briefName: null, watchBriefName: null }
    setStale(false); setResolved(null); versionRef.current = null; targetRef.current = null
    if (docChanged) {
      setView('reader'); setClaimsFilter(null); setInspectedRel(null); setInspectedEntry(null)
      resetPrefill(); userSelectedViewRef.current = false; viewRef.current = 'reader'
    }
    void load(controller.signal)
    return () => {
      aliveRef.current = false; loadEpochRef.current += 1; inspectTokenRef.current += 1
      controller.abort(); manualControllerRef.current?.abort(); manualControllerRef.current = null
    }
  }, [load, resetPrefill, resetContentFields, docIdentity])

  useEffect(() => {
    const names = targetNamesRef.current
    const currentTarget = targetRef.current
    if (currentTarget === null || names.audit === '' || sessionIdOrUndefined === undefined) return
    const effectiveView = view === 'claims' ? 'audit' : view
    const name = watchTargetOf({
      view: effectiveView, body: bodyState, reader: readerState, brief: briefState,
      audit: names.audit, readerName: names.readerName, briefName: names.briefName,
      htmlName: htmlView?.name ?? null, draft: FINAL_NAME,
    })
    if (name === currentTarget.name) return
    const targetDir = currentTarget.dir
    targetRef.current = { dir: targetDir, name }
    versionRef.current = null
    const controller = new AbortController()
    void (async () => {
      const token = await fetchWatchVersion(
        ioRef.current.runSource(sessionIdOrUndefined), targetDir, name, names.watchBriefName, controller.signal,
      )
      if (!controller.signal.aborted && token !== null) versionRef.current = token
    })()
    return () => { controller.abort() }
  }, [view, bodyState, readerState, briefState, htmlView?.name, sessionIdOrUndefined])

  const wasVisibleRef = useRef(tab.tab.visible)
  // V6.1：视图集合签名探测（openRun + list('final')，与 load 同一入口；签名变化 = 类型级）
  const probeViewSet = useCallback(async (signal: AbortSignal): Promise<string | null> => {
    const target = targetRef.current
    if (target === null || sessionIdOrUndefined === undefined) return null
    const opened = await openRun(ioRef.current.runSource(sessionIdOrUndefined), target.dir, { signal })
    if (!opened.ok) return null
    const listed = await opened.value.list(FINAL_LEDGER_DIR, { signal })
    if (!listed.ok) return null
    return finalViewSetSignatureOf(listed.value.filter(e => e.type === 'file').map(e => e.name))
  }, [sessionIdOrUndefined])

  useEffect(() => {
    const prev = wasVisibleRef.current
    wasVisibleRef.current = tab.tab.visible
    if (prev || !tab.tab.visible || sessionIdOrUndefined === undefined || targetRef.current === null) return
    const controller = new AbortController()
    void (async () => {
      const token = await probeWatch(controller.signal)
      if (controller.signal.aborted || token === null || versionRef.current === token) return
      // versionRef 仅在 load() 完成后提交（BUG-607）：此处提前赋值会导致切页 abort 后永久错过更新。
      void load(controller.signal)
    })()
    return () => { controller.abort() }
  }, [tab.tab.visible, sessionIdOrUndefined, load, probeWatch])

  useEffect(() => {
    if (sessionIdOrUndefined === undefined) return
    const controller = new AbortController()
    // 经函数读 `aborted`：TS 会把同一表达式在 await 前收窄成字面量，而 abort 可发生在 await 期间。
    const isAborted = (): boolean => controller.signal.aborted
    const timer = setInterval(() => {
      void (async () => {
        // V6.1 类型级：final/ 文件全集签名变化（新增 html/brief/新版本）→ 自动载入，在读也不吞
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
          setStaleFiles(changedWatchedNames([{ name: target === null ? '' : target.name, changed: true }]))
          setStale(true)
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
    const bind = (tab.tab.actions as { bindCommands?: (cmds: { refresh: () => void }) => () => void }).bindCommands
    if (typeof bind === 'function') return bind({ refresh: reloadManually })
    return undefined
  }, [tab.tab.actions, reloadManually])

  const { getCached: getCachedEvidence, loadPreview: loadEvidencePreview } = useEvidencePreview({
    sessionId, cacheEpoch: loadEpoch, getBundleDir: () => targetRef.current?.dir ?? plan?.dir ?? null, runSource: props.runSource,
  })

  const inspectInStudio = useCallback((relPath: string, forceRetry = false): void => {
    const token = ++inspectTokenRef.current
    const cleaned = normalizeEvidenceRelPath(relPath) ?? relPath.trim().replace(/^\.\//, '')
    setInspectedRel(cleaned)
    setStudioTab('evidence')
    const cached = forceRetry ? undefined : getCachedEvidence(cleaned)
    if (cached !== undefined && cached.state !== 'loading') {
      setInspectedEntry(cached)
      return
    }
    setInspectedEntry({ state: 'loading' })
    void loadEvidencePreview(cleaned, forceRetry).then((resolvedEntry) => {
      if (inspectTokenRef.current === token) setInspectedEntry(resolvedEntry)
    })
  }, [getCachedEvidence, loadEvidencePreview])

  const openEvidenceSplit = useCallback((rawPath: string): void => {
    if (sessionIdOrUndefined === undefined || plan === null) return
    const cleaned = rawPath.trim().replace(/^\.\//, '')
    const baseDir = targetRef.current?.dir ?? plan.dir
    let targetAddr: string
    if (isEvidenceAddress(rawPath)) {
      const parsed = parseEvidenceAddress(rawPath)
      if (parsed === null || parsed.sessionId !== sessionIdOrUndefined) return
      targetAddr = rawPath
    } else {
      targetAddr = evidenceAddressOf(sessionIdOrUndefined, baseDir, cleaned)
    }
    if (!isEvidenceAddress(targetAddr)) return
    const openResource = (tab.tab.actions as { openResource?: (addr: string, opts?: { preferNewPane?: boolean }) => void }).openResource
    // BUG-756：分屏里再 preferNewPane 会把报告列压到 ~287px；非全屏（已在分屏/侧栏）在同一 pane 开证据页签。
    if (typeof openResource === 'function') openResource(targetAddr, { preferNewPane: isFullscreen })
  }, [sessionIdOrUndefined, plan, tab.tab.actions, isFullscreen])

  const openEvidence = useCallback((rawPath: string): void => {
    if (sessionIdOrUndefined === undefined || plan === null) return
    const cleaned = normalizeEvidenceRelPath(rawPath)
    if (studioActive && cleaned !== null) inspectInStudio(cleaned)
    else openEvidenceSplit(rawPath)
  }, [sessionIdOrUndefined, plan, studioActive, inspectInStudio, openEvidenceSplit])

  const inputActions = draftSurface.inputActions

  const requested = view === 'draft' || view === 'claims' || view === 'brief' || view === 'html' ? 'audit' : view
  const decision = finalViewOf({ body: bodyState, reader: readerState, requested })
  const hasBrief = briefState === 'ok' && briefDoc !== null
  const hasReader = readerState === 'ok' && readerText !== null
  const hasAudit = bodyState === 'ok' && text !== null
  const showingBrief = view === 'brief' && hasBrief
  const showingDraft = view === 'draft' && draftText !== null
  const showingReader = !showingBrief && view !== 'claims' && !showingDraft && decision.view === 'reader' && hasReader
  const displayed = showingDraft ? draftText : showingReader ? readerText : text

  const exportDeckHtml = useCallback((): void => {
    if (briefDoc !== null) downloadBriefDeckHtml(briefDoc, plan?.dir, shownVersion, ioRef.current.t)
  }, [briefDoc, plan, shownVersion])
  const linkifiedMarkdown = useMemo(() => linkifyEvidenceCitations(displayed ?? ''), [displayed])
  const triageRows = useMemo(() => rerunTriageRowsOf(props.t), [props.t])
  const nextPriorities = useMemo(() => {
    const primary = extractNextVersionPriorities(displayed)
    return primary.length > 0 ? primary : extractNextVersionPriorities(text)
  }, [displayed, text])

  if (file === null || plan === null) return <div className={css.message}>{props.t('notFinalFile')}</div>
  if (loading && text === null && readerText === null && !hasBrief) return <div className={css.message}>{props.t('finalLoading')}</div>
  if (failure !== null && text === null && readerText === null && !hasBrief) {
    return (
      <div className={css.message}>
        {props.t(failure)}
        <div className={css.retryBox}>
          <button type="button" className={css.linkButton} onClick={reloadManually}>{props.t('retry')}</button>
          {props.backToChat !== undefined && (
            <button
              type="button"
              className={css.linkButton}
              data-testid="final-back-to-chat"
              onClick={() => { props.backToChat?.() }}
            >
              {props.t('finalBackToChat')}
            </button>
          )}
        </div>
      </div>
    )
  }
  if (displayed === null && !showingBrief && view !== 'claims' && !(view === 'html' && htmlView !== null)) return <div className={css.message}>{props.t('finalUnread')}</div>
  const displayedPath = showingBrief && briefName !== null
    ? briefName
    : showingReader && readerName !== null
      ? readerName
      : showingDraft ? FINAL_NAME : resolved ?? plan.final
  const { stateText: state, stateWarn, draftToggleLabel, noticeKey, reviewNoticeKey } = finalToolbarMetaOf({
    t: props.t, showingBrief, showingReader, showingDraft, hasReader, fallback, versions,
    hasDraft: draftText !== null, view, shownVersion, reviewVerdict, decisionNotice: decision.notice,
  })

  const followupFooter = (
    <FinalFollowupFooter
      priorities={nextPriorities}
      triageRows={triageRows}
      canPrefill={inputActions !== undefined}
      prefilledCopy={prefilledCopy}
      onPrefill={prefillDraft}
      t={props.t}
    />
  )

  const proseContent = showingBrief ? (
    <>
      <BriefView
        brief={briefDoc} onOpenEvidence={openEvidence} t={props.t}
        slideMode={briefSlides.slides.mode} slideIndex={briefSlides.slides.index}
        onSlideModeChange={briefSlides.setMode} onSlideIndexChange={briefSlides.setIndex}
      />
      {followupFooter}
    </>
  ) : (
    <>
      <MarkdownDelegateProvider openFile={(path) => { openEvidence(path) }}>
        <MarkdownText text={linkifiedMarkdown} labels={markdownLabelsMemo} />
      </MarkdownDelegateProvider>
      {failure !== null && <div className={css.errorNote}>{props.t(failure)}</div>}
      {followupFooter}
    </>
  )

  const docKey = sessionIdOrUndefined !== undefined ? `${sessionIdOrUndefined}:${plan.dir}` : undefined
  const showStudioToc = view !== 'html' && shouldShowStudioToc(showingBrief, linkifiedMarkdown)
  const endorsement = endorsementSummaryOf(claimsSummary)
  const jumpToRiskClaims = (): void => {
    if (studioActive) setStudioTab('claims')
    else { userSelectedViewRef.current = true; setView('claims') }
  }
  const bars = buildFinalBars({
    stale, noticeKey, briefState, briefName: briefName ?? FINAL_BRIEF_NAME, reviewNoticeKey, reviewDetail,
    staleFiles, t: props.t,
  })
  const openStatusPane = (opts?: { readonly preferNewPane?: boolean }): void => {
    if (props.openStatus !== undefined) props.openStatus(opts)
    else tab.tab.actions.openTab(RESEARCH_STATUS_TAB_KIND, opts)
  }
  // V6.0 S3：「过程」直达推理脉络（openProcess 未注入时回落到旧的状态页行为）。
  const openProcessFlow = (): void => {
    if (props.openProcess !== undefined) { props.openProcess(); return }
    openStatusPane()
  }
  // V6.1 / BUG-789：HTML 版只提供安全下载——同源 blob 文档若直接开窗，报告里的脚本会在
  // DSH Origin 执行（Stored XSS + Reverse Tabnabbing）。下载不进入宿主文档上下文；内嵌预览仍走
  // `<iframe sandbox="">`，两条出口都不执行不可信脚本。
  const downloadHtml = (): void => {
    if (htmlView === null) return
    const url = URL.createObjectURL(new Blob([htmlView.text], { type: 'text/html;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = htmlView.name.split('/').pop() ?? 'report.html'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => { URL.revokeObjectURL(url) }, 1000)
  }
  const enterFocusReading = (): void => {
    if (isFullscreen || isFloating || props.toggleFullscreen === undefined) return
    readingScrollRef.current = bodyEl?.scrollTop ?? null
    props.toggleFullscreen()
  }
  const onSelectVer = (ver: number): void => {
    if (ver !== (shownVersion ?? availableVersions.at(-1))) setSelectedVersion(ver)
  }

  return (
    <div ref={setRootEl} className={css.root} data-final-layout={studioActive ? 'studio' : 'sidebar'}>
      {isFullscreen && hitlPending && (
        <div className={css.hitlNotice} data-testid="final-hitl-notice">
          <span>{props.t('finalHitlPendingNotice')}</span>
          <button type="button" className={css.hitlGo} data-testid="final-hitl-go" onClick={() => { props.toggleFullscreen?.() }}>
            {props.t('finalHitlGoAnswer')}
          </button>
        </div>
      )}
      <FinalStatusBanners
        bars={bars} endorsement={endorsement} onReload={reloadManually} onJumpRisk={jumpToRiskClaims} t={props.t}
        showJumpRisk={endorsement !== null && endorsement.risk > 0 && (studioActive ? studioTab !== 'claims' : view !== 'claims')}
      />
      <FinalToolbar
        displayedPath={displayedPath} view={view} showingBrief={showingBrief} showingReader={showingReader}
        hasBrief={hasBrief} hasReader={hasReader} hasAudit={hasAudit} claimsCount={claimsSummary?.counts.total ?? 0}
        hasHtml={htmlViews.length > 0}
        stateText={state} stateWarn={stateWarn} draftToggleLabel={draftToggleLabel}
        isFullscreen={isFullscreen} isCompactViewport={isCompactViewport} isFloating={isFloating}
        showClaimsTab={!studioActive} showTocToggle={!studioActive && view !== 'claims' && !showingBrief}
        versions={versions} availableVersions={availableVersions} shownVersion={shownVersion}
        onSelectVersion={onSelectVer}
        onChangeView={(next) => { userSelectedViewRef.current = true; setView(next) }}
        onToggleDraft={() => { userSelectedViewRef.current = true; setView(view === 'draft' ? 'audit' : 'draft') }}
        onToggleToc={() => { setTocOpen(prev => !prev) }}
        onOpenSplitStatus={() => {
          // BUG-734：studio 三栏态下直接 split 会把报告列压到 <960px，TOC/inspector 静默消失且仍标 fullscreen；
          // 先退出 fullscreen 再分屏，让布局状态与「返回对话分屏」按钮语义一致。
          if (isFullscreen) props.toggleFullscreen?.()
          openStatusPane({ preferNewPane: true })
        }}
        onOpenProcess={() => { openProcessFlow() }}
        onEnterFocus={enterFocusReading}
        onDownloadHtml={downloadHtml}
        {...(hasBrief ? { onExportHtml: exportDeckHtml } : {})}
        {...(!isFloating && props.toggleFullscreen !== undefined ? { onToggleFullscreen: props.toggleFullscreen } : {})}
        t={props.t}
      />
      {!studioActive && view !== 'claims' && !showingBrief && (
        <FinalToc markdown={linkifiedMarkdown} bodyRef={bodyRef} bodyEl={bodyEl} open={tocOpen} onToggleOpen={setTocOpen} t={props.t} />
      )}
      {studioActive && view !== 'claims' ? (
        <div
          key="studio-shell"
          className={showStudioToc ? css.studioShell : `${css.studioShell} ${css.studioShellNoToc ?? ''}`}
          data-testid="final-studio-shell"
        >
          {showStudioToc && <FinalToc markdown={linkifiedMarkdown} bodyRef={bodyRef} bodyEl={bodyEl} mode="sticky" t={props.t} />}
          <div ref={assignBodyEl} className={`${css.body} ${css.studioBody}`}>
            {view === 'html' ? (
              htmlView !== null ? (
                <iframe
                  data-testid="final-html-frame"
                  sandbox=""
                  srcDoc={htmlView.text}
                  title={props.t('finalTabHtml')}
                  className={css.htmlFrame}
                />
              ) : <div className={css.message}>{props.t('finalHtmlReadFail')}</div>
            ) : <div className={css.studioProse}>{proseContent}</div>}
          </div>
          <StudioInspectorPane
            docKey={docKey} mode={studioTab} onChangeMode={setStudioTab} claimsSummary={claimsSummary}
            inspectedRelPath={inspectedRel} inspectedEntry={inspectedEntry}
            onInspectEvidence={(rel) => { inspectInStudio(rel) }} onOpenEvidenceSplit={openEvidenceSplit}
            onFollowupClaim={inputActions !== undefined ? prefillDraft : undefined}
            prefilledCopy={prefilledCopy} onRetryClaims={reloadManually} t={props.t}
            onRetryEvidence={() => { if (inspectedRel !== null) inspectInStudio(inspectedRel, true) }}
          />
        </div>
      ) : (
        <div key="sidebar-body" ref={assignBodyEl} className={css.body}>
          {view === 'claims' ? (
            <div className={isFullscreen ? css.claimsFullscreenWrap : undefined}>
              <ClaimsAuditView
                docKey={docKey}
                summary={claimsSummary}
                filter={claimsFilter ?? undefined}
                onFilterChange={setClaimsFilter}
                onOpenEvidence={openEvidenceSplit}
                onFollowupClaim={inputActions !== undefined ? prefillDraft : undefined}
                prefilledCopy={prefilledCopy} onRetry={reloadManually} t={props.t}
              />
              {followupFooter}
            </div>
          ) : view === 'html' && htmlView !== null ? (
            <iframe
              data-testid="final-html-frame"
              sandbox=""
              srcDoc={htmlView.text}
              title={props.t('finalTabHtml')}
              className={css.htmlFrame}
            />
          ) : view === 'html' ? (
            <div className={css.message}>{props.t('finalHtmlReadFail')}</div>
          ) : proseContent}
        </div>
      )}
      {view !== 'claims' && (
        <CitationHoverLayer
          containerEl={bodyEl} docKey={displayedPath} loadPreview={loadEvidencePreview}
          getCached={getCachedEvidence} onOpenSplit={openEvidenceSplit} t={props.t}
          {...(studioActive ? { onInspectInStudio: (rel: string) => { inspectInStudio(rel) } } : {})}
        />
      )}
    </div>
  )
}

/**
 * 终稿页签的响应式标题（BUG-1236）：vendor 的 tab.title 是创建时的字符串快照，live 切 locale 不会变；
 * 与 ResearchStatusTitle 一样走 `sidebar.right.pane.tab.title` 的 keyed slot，让 t() 重新求值。
 */
export function ResearchFinalTitle(
  props: PropsRuntime<'sidebar.right.pane.tab.title'> & Partial<PropsLocale<'deepResearchPack'>>,
): ReactNode {
  return props.t !== undefined ? props.t('tabFinal') : null
}
