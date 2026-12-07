/**
 * 「终稿」页签体（学术/投研级单栏 & 全屏三栏精读台）。
 *
 * 形态：认领 `drt_<slug>/` 终稿地址族（`final.md` / `final/vN.md` / `final/readable*.md`）。
 * - 常规侧栏态：单条精致工具栏 + 可折叠目录 + 单列正文 + 150ms 行内证据悬停浮卡；
 * - 全屏态（`tab.sidebar.fullscreen === true` 且容器宽 ≥ 960px）：自动展开为
 *   「左常驻高亮章节 Sticky TOC + 中舒适 `72ch` 精读正文 + 右常驻证据/Critic 核查对照栏」。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MarkdownDelegateProvider, MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { extractNextVersionPriorities, rerunTriageRowsOf } from '../lib/run/rerun-triage.ts'
import {
  FINAL_BRIEF_NAME, FINAL_LEDGER_DIR, FINAL_NAME, FINAL_REVIEW_NAME, briefTargetOf, finalReadPlan, finalTargetOf, finalVersionOf, finalViewOf, sessionFileOf, watchTargetOf,
} from '../lib/run/final-target.ts'
import { parseBriefDocument, type BriefDocument } from '../lib/run/brief-schema.ts'
import { readArtifact, readStateOf, type ArtifactState } from '../lib/run/artifact-read.ts'
import { openRun, type RunSource } from '../lib/run/run-context.ts'
import { latestRunVersion } from '../lib/run/run-fold.ts'
import { parseReadinessDeclaration, readinessOfSources, reviewVerdictOf, type ReviewVerdict } from '../lib/review/review-readiness.ts'
import { joinClaimsVerdicts, readClaimsAndVerdicts, type ClaimsAuditSummary } from '../lib/run/claims-verdicts.ts'
import { evidenceAddressOf, isEvidenceAddress, normalizeEvidenceRelPath } from '../lib/run/evidence-card.ts'
import { endorsementSummaryOf, type EvidencePreviewEntry } from '../lib/run/evidence-preview.ts'
import { linkifyEvidenceCitations } from '../lib/run/citation-linkify.ts'
import { BriefView, downloadBriefDeckHtml } from './research-final/BriefView.tsx'
import { useDraftPrefill, type DraftSelectorHook } from './research-final/prefill.ts'
import { useBriefSlides } from './research-final/panel-state.ts'
import { buildFinalBars, expectedBriefNameOf, fetchWatchVersion, resolveLoadedView, shouldResetFinalViewOnReload, shouldShowStudioToc } from './research-final/brief-status.ts'
import { CitationHoverLayer } from './research-final/CitationHoverLayer.tsx'
import { ClaimsAuditView } from './research-final/ClaimsAuditView.tsx'
import { FinalFollowupFooter } from './research-final/FinalFollowupFooter.tsx'
import { FinalStatusBanners, finalMarkdownLabels } from './research-final/FinalStatusBanners.tsx'
import { FinalToc } from './research-final/FinalToc.tsx'
import { FinalToolbar, finalToolbarMetaOf, type FinalToolbarView } from './research-final/FinalToolbar.tsx'
import { StudioInspectorPane, type StudioInspectorTab } from './research-final/StudioInspectorPane.tsx'
import { useEvidencePreview } from './research-final/useEvidencePreview.ts'
import { useContainerWidth, useViewportWidth } from './useContainerWidth.ts'
import { isDockedFullscreenTabInfo, isFloatingTabInfo } from './rightbar-nav.ts'
import { RESEARCH_STATUS_TAB_KIND } from './keys.ts'
import css from './ResearchFinalTab.module.css'

export interface ResearchFinalTabInjected {
  readonly runSource: (sessionId: SessionId) => RunSource
  readonly openStatus?: (opts?: { readonly preferNewPane?: boolean }) => void
  readonly toggleFullscreen?: () => void
}

export type ResearchFinalTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<'deepResearchPack'> & ResearchFinalTabInjected

const REFRESH_MS = 30_000
type FinalView = FinalToolbarView

export function ResearchFinalTab(props: ResearchFinalTabProps): ReactNode {
  const tab = props.useTabInfo()
  const isFloating = isFloatingTabInfo(tab)
  const isFullscreen = isDockedFullscreenTabInfo(tab)
  const address = tab.tab.navigation.address
  const markdownLabelsMemo = useMemo(() => finalMarkdownLabels(props.t), [props.t])
  const file = useMemo(() => sessionFileOf(address), [address])
  const sessionId = (file?.sessionId as typeof props.sessionId | undefined) ?? props.sessionId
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
  const [text, setText] = useState<string | null>(null)
  const [readerText, setReaderText] = useState<string | null>(null)
  const [briefDoc, setBriefDoc] = useState<BriefDocument | null>(null)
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
  const briefSlides = useBriefSlides(file === null ? '' : `${sessionId ?? ''}:${plan?.dir ?? ''}:${plan?.target ?? file.path}`)
  // BUG-640：预填必须能看见「框里现在是什么」——读不到草稿时只追加，绝不整框替换。
  const draftSurface = props as { inputActions?: InputActions; useInput?: DraftSelectorHook }
  const { prefilledCopy, prefillDraft, resetPrefill } = useDraftPrefill({
    inputActions: draftSurface.inputActions, useInput: draftSurface.useInput,
    isFullscreen, toggleFullscreen: isFloating ? undefined : props.toggleFullscreen,
  })
  const [stale, setStale] = useState(false)
  const [resolved, setResolved] = useState<string | null>(null)
  const [view, setView] = useState<FinalView>('reader')
  const [tocOpen, setTocOpen] = useState(false)
  const [studioTab, setStudioTab] = useState<StudioInspectorTab>('claims')
  useEffect(() => {
    if (!studioActive || view !== 'claims') return
    setStudioTab('claims')
    setView(briefState === 'ok' && briefDoc !== null ? 'brief' : readerState === 'ok' && readerText !== null ? 'reader' : 'audit')
  }, [studioActive, view, briefState, briefDoc, readerState, readerText])
  const [inspectedRel, setInspectedRel] = useState<string | null>(null); const [inspectedEntry, setInspectedEntry] = useState<EvidencePreviewEntry | null>(null)
  const targetRef = useRef<{ dir: string; name: string } | null>(null)
  const targetNamesRef = useRef<{ audit: string; readerName: string | null; briefName: string | null; watchBriefName: string | null }>({ audit: '', readerName: null, briefName: null, watchBriefName: null })
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const assignBodyEl = useCallback((el: HTMLDivElement | null): void => { bodyRef.current = el; setBodyEl(el) }, [])

  const failLoad = useCallback((key: 'finalUnreadable' | 'finalReadFailed' | 'finalEmpty' | 'finalDirUnreadable'): void => {
    setText(null); setReaderText(null); setBriefDoc(null); setDraftText(null); setReaderName(null); setBriefName(null); setShownVersion(null)
    setClaimsSummary(null); setStale(false); setFailure(key); setLoading(false)
  }, [])

  viewRef.current = view

  const load = useCallback(async (signal: AbortSignal): Promise<void> => {
    if (sessionId === undefined || plan === null) return
    const epoch = ++loadEpochRef.current
    const isStale = (): boolean => signal.aborted || !aliveRef.current || loadEpochRef.current !== epoch
    const io = ioRef.current
    setLoading(true)
    setFailure(null)
    const opened = await openRun(io.runSource(sessionId), plan.final, { signal })
    if (isStale()) return
    if (!opened.ok) {
      failLoad(opened.reason === 'missing' ? 'finalUnreadable' : 'finalReadFailed')
      return
    }
    const viewIo = opened.value
    const listed = await viewIo.list(FINAL_LEDGER_DIR, { signal })
    if (isStale()) return
    if (readStateOf(listed) === 'unreadable') {
      failLoad('finalDirUnreadable')
      return
    }
    const versionNames = listed.ok ? listed.value.filter((entry) => entry.type === 'file').map((entry) => entry.name) : []
    const sortedVersions = [...new Set(versionNames.map(finalVersionOf).filter((v): v is number => v !== null))].sort((a, b) => a - b)
    setAvailableVersions(sortedVersions)
    const latest = latestRunVersion(versionNames)
    const target = finalTargetOf(plan, versionNames)
    if (target === null) {
      failLoad('finalUnreadable')
      return
    }
    const resolvedBriefName = briefTargetOf(target, versionNames)
    const [bodyArt, draftArt, reviewArt, readinessArt, readerArt, briefArt, claimsTuple] = await Promise.all([
      readArtifact(viewIo, target.audit, { signal }),
      readArtifact(viewIo, FINAL_NAME, { signal }),
      readArtifact(viewIo, FINAL_REVIEW_NAME, { signal }),
      readArtifact(viewIo, 'review/readiness.json', { signal, decoder: (_raw, rawText) => parseReadinessDeclaration(rawText) }),
      target.reader === null ? Promise.resolve(null) : readArtifact(viewIo, target.reader, { signal }),
      resolvedBriefName === null ? Promise.resolve(null) : readArtifact(viewIo, resolvedBriefName, { signal, decoder: (_raw, rawText) => parseBriefDocument(rawText) }),
      readClaimsAndVerdicts(viewIo, signal),
    ])
    if (isStale()) return
    const initial = finalViewOf({ body: bodyArt.state, reader: readerArt?.state ?? 'absent', requested: 'reader' })
    if (initial.failure !== null) {
      failLoad(initial.failure === 'empty' ? 'finalEmpty' : initial.failure === 'missing' ? 'finalUnreadable' : 'finalReadFailed')
      return
    }
    const parsedBrief = briefArt?.state === 'ok' ? briefArt.value : null
    const nextBriefState: ArtifactState = briefArt === null
      ? 'absent'
      : briefArt.state === 'ok' && parsedBrief === null ? 'invalid' : briefArt.state
    const nextView = resolveLoadedView(userSelectedViewRef.current, viewRef.current, parsedBrief)
    const watchBriefName = resolvedBriefName ?? expectedBriefNameOf(target.version)
    targetNamesRef.current = { audit: target.audit, readerName: target.reader, briefName: resolvedBriefName, watchBriefName }
    const effectiveView = nextView === 'claims' ? 'audit' : nextView
    const primaryName = watchTargetOf({
      view: effectiveView, body: bodyArt.state, reader: readerArt?.state ?? 'absent', brief: nextBriefState,
      audit: target.audit, readerName: target.reader, briefName: resolvedBriefName, draft: FINAL_NAME,
    })
    targetRef.current = { dir: viewIo.dir, name: primaryName }
    setBodyState(bodyArt.state)
    setReaderState(readerArt?.state ?? 'absent')
    setBriefState(nextBriefState)
    setResolved(`${viewIo.dir}/${target.audit}`)
    setText(bodyArt.state === 'ok' ? bodyArt.text : null)
    setDraftText(draftArt.state === 'ok' ? draftArt.text : null)
    setReaderText(readerArt?.state === 'ok' ? readerArt.text : null)
    setBriefDoc(parsedBrief)
    setClaimsSummary(joinClaimsVerdicts(claimsTuple.claims, claimsTuple.verdicts))
    setReaderName(target.reader); setBriefName(resolvedBriefName); setShownVersion(target.version)
    setFallback(target.fallback)
    setVersions(latest)
    if (nextView !== viewRef.current) {
      setView(nextView)
      viewRef.current = nextView
    }
    versionRef.current = null
    const reviewText = reviewArt.state === 'ok' ? reviewArt.text : null
    const declarationText = readinessArt.state === 'ok' ? readinessArt.text : null
    const reading = readinessOfSources({ reviewText, declarationText, hasReviewDir: viewIo.names.has('review') })
    setReviewVerdict(reviewVerdictOf(reading, { review: reviewArt.state, readiness: readinessArt.state }))
    setReviewDetail(reading.detail ?? null)
    const token = await fetchWatchVersion(io.runSource(sessionId), viewIo.dir, primaryName, watchBriefName, signal)
    if (isStale()) return
    if (token !== null) versionRef.current = token
    setLoading(false)
    setStale(false)
    setLoadEpoch((prev) => prev + 1)
  }, [sessionId, plan, failLoad])

  const prevDocIdentityRef = useRef<string | null>(null)
  const docIdentity = `${props.sessionId ?? ''}:${address}`
  useEffect(() => {
    const docChanged = shouldResetFinalViewOnReload(prevDocIdentityRef.current, docIdentity)
    prevDocIdentityRef.current = docIdentity
    aliveRef.current = true; manualControllerRef.current?.abort(); manualControllerRef.current = null
    loadEpochRef.current += 1; inspectTokenRef.current += 1
    const controller = new AbortController()
    setText(null); setReaderText(null); setBriefDoc(null); setDraftText(null); setReaderName(null); setBriefName(null); setShownVersion(null)
    setFallback(false); setBodyState('absent'); setReaderState('absent'); setBriefState('absent'); setReviewVerdict('absent'); setReviewDetail(null)
    targetNamesRef.current = { audit: '', readerName: null, briefName: null, watchBriefName: null }
    setStale(false); setResolved(null); versionRef.current = null; targetRef.current = null
    if (docChanged) { setView('reader'); setInspectedRel(null); setInspectedEntry(null); resetPrefill(); userSelectedViewRef.current = false; viewRef.current = 'reader' }
    void load(controller.signal)
    return () => { aliveRef.current = false; loadEpochRef.current += 1; inspectTokenRef.current += 1; controller.abort(); manualControllerRef.current?.abort(); manualControllerRef.current = null }
  }, [load, resetPrefill, docIdentity])

  useEffect(() => {
    const names = targetNamesRef.current
    if (targetRef.current === null || names.audit === '' || sessionId === undefined) return
    const effectiveView = view === 'claims' ? 'audit' : view
    const name = watchTargetOf({
      view: effectiveView, body: bodyState, reader: readerState, brief: briefState,
      audit: names.audit, readerName: names.readerName, briefName: names.briefName, draft: FINAL_NAME,
    })
    if (name === targetRef.current.name) return
    targetRef.current = { dir: targetRef.current.dir, name }
    versionRef.current = null
    const controller = new AbortController()
    void (async () => {
      const token = await fetchWatchVersion(
        ioRef.current.runSource(sessionId), targetRef.current!.dir, name, names.watchBriefName, controller.signal,
      )
      if (!controller.signal.aborted && token !== null) versionRef.current = token
    })()
    return () => controller.abort()
  }, [view, bodyState, readerState, briefState, sessionId])

  const wasVisibleRef = useRef(tab.tab.visible)
  useEffect(() => {
    const prev = wasVisibleRef.current
    wasVisibleRef.current = tab.tab.visible
    if (prev || !tab.tab.visible || sessionId === undefined || targetRef.current === null) return
    const controller = new AbortController()
    void (async () => {
      const target = targetRef.current
      if (target === null) return
      const token = await fetchWatchVersion(
        ioRef.current.runSource(sessionId), target.dir, target.name, targetNamesRef.current.watchBriefName, controller.signal,
      )
      if (controller.signal.aborted || token === null || versionRef.current === token) return
      // versionRef 仅在 load() 完成后提交（BUG-607）：此处提前赋值会导致切页 abort 后永久错过更新。
      void load(controller.signal)
    })()
    return () => controller.abort()
  }, [tab.tab.visible, sessionId, load])

  useEffect(() => {
    if (sessionId === undefined) return
    const controller = new AbortController()
    const timer = setInterval(() => {
      void (async () => {
        const target = targetRef.current
        if (target === null) return
        const token = await fetchWatchVersion(
          ioRef.current.runSource(sessionId), target.dir, target.name, targetNamesRef.current.watchBriefName, controller.signal,
        )
        if (controller.signal.aborted || token === null) return
        if (versionRef.current === null) { versionRef.current = token; return }
        if (token === versionRef.current) return
        if (visibleRef.current) {
          versionRef.current = token
          setStale(true)
        } else {
          void load(controller.signal)
        }
      })()
    }, REFRESH_MS)
    return () => { clearInterval(timer); controller.abort() }
  }, [sessionId, load])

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
    if (sessionId === undefined || plan === null) return
    const cleaned = rawPath.trim().replace(/^\.\//, '')
    const targetAddr = isEvidenceAddress(rawPath) ? rawPath : evidenceAddressOf(sessionId, targetRef.current?.dir ?? plan.dir, cleaned)
    if (!isEvidenceAddress(targetAddr)) return
    const openResource = (tab.tab.actions as { openResource?: (addr: string, opts?: { preferNewPane?: boolean }) => void }).openResource
    if (typeof openResource === 'function') openResource(targetAddr, { preferNewPane: true })
  }, [sessionId, plan, tab.tab.actions])

  const openEvidence = useCallback((rawPath: string): void => {
    if (sessionId === undefined || plan === null) return
    const cleaned = normalizeEvidenceRelPath(rawPath)
    if (studioActive && cleaned !== null) inspectInStudio(cleaned)
    else openEvidenceSplit(rawPath)
  }, [sessionId, plan, studioActive, inspectInStudio, openEvidenceSplit])

  const inputActions = draftSurface.inputActions

  const requested = view === 'draft' || view === 'claims' || view === 'brief' ? 'audit' : view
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
        <div className={css.retryBox}><button type="button" className={css.linkButton} onClick={reloadManually}>{props.t('retry')}</button></div>
      </div>
    )
  }
  if (displayed === null && !showingBrief && view !== 'claims') return <div className={css.message}>{props.t('finalUnread')}</div>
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
    <FinalFollowupFooter priorities={nextPriorities} triageRows={triageRows} canPrefill={inputActions !== undefined} prefilledCopy={prefilledCopy} onPrefill={prefillDraft} t={props.t} />
  )

  const proseContent = showingBrief && briefDoc !== null ? (
    <>
      <BriefView brief={briefDoc} onOpenEvidence={openEvidence} t={props.t} slideMode={briefSlides.slides.mode} slideIndex={briefSlides.slides.index} onSlideModeChange={briefSlides.setMode} onSlideIndexChange={briefSlides.setIndex} />
      {followupFooter}
    </>
  ) : (
    <>
      <MarkdownDelegateProvider openFile={(path) => { openEvidence(path) }}><MarkdownText text={linkifiedMarkdown} labels={markdownLabelsMemo} /></MarkdownDelegateProvider>
      {failure !== null && <div className={css.errorNote}>{props.t(failure)}</div>}
      {followupFooter}
    </>
  )

  const docKey = sessionId !== undefined ? `${sessionId}:${plan.dir}` : undefined
  const showStudioToc = shouldShowStudioToc(showingBrief, linkifiedMarkdown)
  const endorsement = endorsementSummaryOf(claimsSummary)
  const jumpToRiskClaims = (): void => {
    if (studioActive) setStudioTab('claims')
    else { userSelectedViewRef.current = true; setView('claims') }
  }
  const bars = buildFinalBars({ stale, noticeKey, briefState, briefName: briefName ?? FINAL_BRIEF_NAME, reviewNoticeKey, reviewDetail, t: props.t })

  return (
    <div ref={setRootEl} className={css.root} data-final-layout={studioActive ? 'studio' : 'sidebar'}>
      <FinalStatusBanners
        bars={bars}
        endorsement={endorsement}
        showJumpRisk={endorsement !== null && endorsement.risk > 0 && (studioActive ? studioTab !== 'claims' : view !== 'claims')}
        onReload={reloadManually}
        onJumpRisk={jumpToRiskClaims}
        t={props.t}
      />

      <FinalToolbar
        displayedPath={displayedPath}
        view={view}
        showingBrief={showingBrief}
        showingReader={showingReader}
        hasBrief={hasBrief}
        hasReader={hasReader}
        hasAudit={hasAudit}
        claimsCount={claimsSummary?.counts.total ?? 0}
        stateText={state}
        stateWarn={stateWarn}
        draftToggleLabel={draftToggleLabel}
        isFullscreen={isFullscreen} isCompactViewport={isCompactViewport} isFloating={isFloating} showClaimsTab={!studioActive}
        showTocToggle={!studioActive && view !== 'claims' && !showingBrief}
        versions={versions}
        availableVersions={availableVersions}
        shownVersion={shownVersion}
        onSelectVersion={(ver) => { if (ver !== (shownVersion ?? availableVersions[availableVersions.length - 1])) setSelectedVersion(ver) }}
        onChangeView={(next) => { userSelectedViewRef.current = true; setView(next) }}
        onToggleDraft={() => { userSelectedViewRef.current = true; setView(view === 'draft' ? 'audit' : 'draft') }}
        onToggleToc={() => { setTocOpen((prev) => !prev) }}
        onOpenSplitStatus={() => { if (props.openStatus !== undefined) props.openStatus({ preferNewPane: true }); else tab.tab.actions.openTab(RESEARCH_STATUS_TAB_KIND, { preferNewPane: true }) }}
        onOpenProcess={() => { if (props.openStatus !== undefined) props.openStatus(); else tab.tab.actions.openTab(RESEARCH_STATUS_TAB_KIND) }}
        {...(hasBrief ? { onExportHtml: exportDeckHtml } : {})}
        {...(!isFloating && props.toggleFullscreen !== undefined ? { onToggleFullscreen: props.toggleFullscreen } : {})}
        t={props.t}
      />
      {!studioActive && view !== 'claims' && !showingBrief && (
        <FinalToc markdown={linkifiedMarkdown} bodyRef={bodyRef} bodyEl={bodyEl} open={tocOpen} onToggleOpen={setTocOpen} t={props.t} />
      )}
      {studioActive && view !== 'claims' ? (
        <div key="studio-shell" className={showStudioToc ? css.studioShell : `${css.studioShell} ${css.studioShellNoToc ?? ''}`} data-testid="final-studio-shell">
          {showStudioToc && <FinalToc markdown={linkifiedMarkdown} bodyRef={bodyRef} bodyEl={bodyEl} mode="sticky" t={props.t} />}
          <div ref={assignBodyEl} className={`${css.body} ${css.studioBody}`}>
            <div className={css.studioProse}>{proseContent}</div>
          </div>
          <StudioInspectorPane docKey={docKey} mode={studioTab} onChangeMode={setStudioTab} claimsSummary={claimsSummary} inspectedRelPath={inspectedRel} inspectedEntry={inspectedEntry} onInspectEvidence={(rel) => { inspectInStudio(rel) }} onOpenEvidenceSplit={openEvidenceSplit} onFollowupClaim={inputActions !== undefined ? prefillDraft : undefined} prefilledCopy={prefilledCopy} onRetryEvidence={() => { if (inspectedRel !== null) inspectInStudio(inspectedRel, true) }} onRetryClaims={reloadManually} t={props.t} />
        </div>
      ) : (
        <div key="sidebar-body" ref={assignBodyEl} className={css.body}>
          {view === 'claims' ? (
            <div className={isFullscreen ? css.claimsFullscreenWrap : undefined}>
              <ClaimsAuditView docKey={docKey} summary={claimsSummary} onOpenEvidence={openEvidenceSplit} onFollowupClaim={inputActions !== undefined ? prefillDraft : undefined} prefilledCopy={prefilledCopy} onRetry={reloadManually} t={props.t} />
              {followupFooter}
            </div>
          ) : proseContent}
        </div>
      )}
      {view !== 'claims' && (
        <CitationHoverLayer containerEl={bodyEl} docKey={displayedPath} loadPreview={loadEvidencePreview} getCached={getCachedEvidence} onOpenSplit={openEvidenceSplit} {...(studioActive ? { onInspectInStudio: (rel: string) => { inspectInStudio(rel) } } : {})} t={props.t} />
      )}
    </div>
  )
}
