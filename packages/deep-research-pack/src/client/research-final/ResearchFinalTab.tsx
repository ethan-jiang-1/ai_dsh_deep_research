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
import { FINAL_BRIEF_NAME, FINAL_NAME, finalViewOf } from '../../lib/run/final-target.ts'
import type { RunSource } from '../../lib/run/run-context.ts'
import { normalizeEvidenceRelPath, resolveSessionEvidenceAddress } from '../../lib/run/evidence-card.ts'
import { endorsementSummaryOf, type ClaimRiskFilter } from '../../lib/run/evidence-preview.ts'
import { linkifyEvidenceCitations } from '../../lib/run/citation-linkify.ts'
import { BriefView, downloadBriefDeckHtml } from './BriefView.tsx'
import { useDraftPrefill, type DraftSelectorHook } from '../contract/prefill.ts'
import { useBriefSlides } from './panel-state.ts'
import { buildFinalBars, shouldShowStudioToc } from './brief-status.ts'
import { CitationHoverLayer } from './CitationHoverLayer.tsx'
import { ClaimsAuditView } from './ClaimsAuditView.tsx'
import { FinalFollowupFooter } from './FinalFollowupFooter.tsx'
import { FinalStatusBanners, finalMarkdownLabels } from './FinalStatusBanners.tsx'
import { FinalToc } from './FinalToc.tsx'
import { FinalToolbar, finalToolbarMetaOf } from './FinalToolbar.tsx'
import { StudioInspectorPane, type StudioInspectorTab } from './StudioInspectorPane.tsx'
import { useEvidencePreview } from './useEvidencePreview.ts'
import { useContainerWidth, useViewportWidth } from '../contract/useContainerWidth.ts'
import { installFinalPrintStyles } from '../contract/styles.ts'
import { reportClientSoftError } from '../contract/dsh-seam.ts'
import { isDockedFullscreenTabInfo, isFloatingTabInfo } from '../contract/rightbar-nav.ts'
import { foldHitlPending } from '../../lib/events/hitl-fold.ts'
import { followMonotonicEvents, type Follow } from '../contract/session-follow.ts'
import { RESEARCH_STATUS_TAB_KIND } from '../contract/keys.ts'
import type { StudioInspectionState } from './final-bundle-state.ts'
import { useFinalBundleLoader } from './useFinalBundleLoader.ts'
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

  const ioRef = useRef(props)
  ioRef.current = props
  const inspectTokenRef = useRef(0)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const readingScrollRef = useRef<number | null>(null)

  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null)
  const [hitlPending, setHitlPending] = useState(false)
  const [claimsFilter, setClaimsFilter] = useState<ClaimRiskFilter | null>(null)
  const [tocOpen, setTocOpen] = useState(false)
  const [studioTab, setStudioTab] = useState<StudioInspectorTab>('claims')
  const [inspection, setInspection] = useState<StudioInspectionState | null>(null)

  const assignBodyEl = useCallback((el: HTMLDivElement | null): void => {
    bodyRef.current = el
    setBodyEl(el)
  }, [])

  const rootWidth = useContainerWidth(rootEl)
  const viewportWidth = useViewportWidth()
  const isCompactViewport = viewportWidth !== null && viewportWidth < 768
  const studioActive = isFullscreen && (rootWidth === null || rootWidth >= 960)

  // BUG-640：预填必须能看见「框里现在是什么」——读不到草稿时只追加，绝不整框替换。
  const draftSurface = props as { inputActions?: InputActions; useInput?: DraftSelectorHook }
  const { prefilledCopy, prefillDraft, resetPrefill } = useDraftPrefill({
    inputActions: draftSurface.inputActions,
    useInput: draftSurface.useInput,
    isFullscreen,
    toggleFullscreen: isFloating ? undefined : props.toggleFullscreen,
  })

  const onDocChanged = useCallback((): void => {
    inspectTokenRef.current += 1
    setClaimsFilter(null)
    setInspection(null)
    resetPrefill()
  }, [resetPrefill])

  const bindCommands = (tab.tab.actions as { bindCommands?: (cmds: { refresh: () => void }) => () => void }).bindCommands
  const {
    file,
    sessionId,
    plan,
    state: bundleState,
    availableVersions,
    view,
    selectView,
    selectVersion,
    reloadManually,
    getBundleDir,
  } = useFinalBundleLoader({
    propsSessionId: props.sessionId,
    address,
    visible: tab.tab.visible,
    runSource: props.runSource,
    bindCommands,
    onDocChanged,
  })

  useEffect(() => {
    if (!tab.tab.visible) return undefined
    return installFinalPrintStyles()
  }, [tab.tab.visible])

  useEffect(() => {
    inspectTokenRef.current += 1
    return () => { inspectTokenRef.current += 1 }
  }, [plan])

  const sessionIdOrUndefined = ((): SessionId | undefined => sessionId)()

  // BUG-935：进入专注阅读那次布局切换 effect 也会跑——只在返回非全屏布局、且当前 body 已真实挂载时恢复一次。
  useEffect(() => {
    if (isFullscreen || bodyEl === null || !bodyEl.isConnected) return
    restoreReadingScroll(bodyEl, readingScrollRef)
  }, [isFullscreen, isFloating, bodyEl])

  // V6.0 S4：全屏阅读时的 HITL 观察（并排态对话就在眼前，无需横幅）。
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

  // BUG-656：16:9 演示模式与页码住页签体——全屏切换会重挂 `BriefView`，状态留在子组件里就会被清零。
  const slideKey = file === null
    ? ''
    : `${sessionIdOrUndefined ?? ''}:${plan?.dir ?? ''}:${plan?.target ?? file.path}`
  const briefSlides = useBriefSlides(slideKey)

  const readyData = bundleState.kind === 'ready' ? bundleState.data : null
  useEffect(() => {
    if (!studioActive || view !== 'claims' || readyData === null) return
    setStudioTab('claims')
    const fallbackView = readyData.briefState === 'ok' && readyData.briefDoc !== null
      ? 'brief'
      : readyData.readerState === 'ok' && readyData.readerText !== null
        ? 'reader'
        : 'audit'
    selectView(fallbackView, false)
  }, [studioActive, view, readyData, selectView])

  const { getCached: getCachedEvidence, loadPreview: loadEvidencePreview } = useEvidencePreview({
    sessionId,
    cacheEpoch: bundleState.loadEpoch,
    getBundleDir,
    runSource: props.runSource,
  })

  const inspectInStudio = useCallback((relPath: string, forceRetry = false): void => {
    const token = ++inspectTokenRef.current
    const cleaned = normalizeEvidenceRelPath(relPath) ?? relPath.trim().replace(/^\.\//, '')
    setStudioTab('evidence')
    const cached = forceRetry ? undefined : getCachedEvidence(cleaned)
    if (cached !== undefined && cached.state !== 'loading') {
      setInspection({ relPath: cleaned, entry: cached })
      return
    }
    setInspection({ relPath: cleaned, entry: { state: 'loading' } })
    void loadEvidencePreview(cleaned, forceRetry).then((resolvedEntry) => {
      if (inspectTokenRef.current === token) setInspection({ relPath: cleaned, entry: resolvedEntry })
    })
  }, [getCachedEvidence, loadEvidencePreview])

  const openEvidenceSplit = useCallback((rawPath: string): void => {
    if (sessionIdOrUndefined === undefined || plan === null) return
    const baseDir = getBundleDir() ?? plan.dir
    const targetAddr = resolveSessionEvidenceAddress(rawPath, sessionIdOrUndefined, baseDir)
    if (targetAddr === null) return
    const openResource = (tab.tab.actions as { openResource?: (addr: string, opts?: { preferNewPane?: boolean }) => void }).openResource
    // BUG-756：分屏里再 preferNewPane 会把报告列压到 ~287px；非全屏（已在分屏/侧栏）在同一 pane 开证据页签。
    if (typeof openResource === 'function') openResource(targetAddr, { preferNewPane: isFullscreen })
  }, [sessionIdOrUndefined, plan, getBundleDir, tab.tab.actions, isFullscreen])

  const openEvidence = useCallback((rawPath: string): void => {
    if (sessionIdOrUndefined === undefined || plan === null) return
    const cleaned = normalizeEvidenceRelPath(rawPath)
    if (studioActive && cleaned !== null) inspectInStudio(cleaned)
    else openEvidenceSplit(rawPath)
  }, [sessionIdOrUndefined, plan, studioActive, inspectInStudio, openEvidenceSplit])

  const inputActions = draftSurface.inputActions

  const requested = view === 'draft' || view === 'claims' || view === 'brief' || view === 'html' ? 'audit' : view
  const decision = finalViewOf({
    body: readyData?.bodyState ?? 'absent',
    reader: readyData?.readerState ?? 'absent',
    requested,
  })
  const hasBrief = readyData !== null && readyData.briefState === 'ok' && readyData.briefDoc !== null
  const hasReader = readyData !== null && readyData.readerState === 'ok' && readyData.readerText !== null
  const hasAudit = readyData !== null && readyData.bodyState === 'ok' && readyData.text !== null
  const showingBrief = view === 'brief' && hasBrief
  const showingDraft = view === 'draft' && readyData?.draftText !== null && readyData?.draftText !== undefined
  const showingReader = !showingBrief && view !== 'claims' && !showingDraft && decision.view === 'reader' && hasReader
  const displayed = readyData === null
    ? null
    : showingDraft ? readyData.draftText : showingReader ? readyData.readerText : readyData.text

  const exportDeckHtml = useCallback((): void => {
    if (readyData?.briefDoc !== null && readyData?.briefDoc !== undefined) {
      downloadBriefDeckHtml(readyData.briefDoc, plan?.dir, readyData.shownVersion, ioRef.current.t)
    }
  }, [readyData, plan])

  const linkifiedMarkdown = useMemo(() => linkifyEvidenceCitations(displayed ?? ''), [displayed])
  const triageRows = useMemo(() => rerunTriageRowsOf(props.t), [props.t])
  const nextPriorities = useMemo(() => {
    const primary = extractNextVersionPriorities(displayed)
    return primary.length > 0 ? primary : extractNextVersionPriorities(readyData?.text ?? null)
  }, [displayed, readyData])

  if (file === null || plan === null) return <div className={css.message}>{props.t('notFinalFile')}</div>
  if (bundleState.kind === 'loading') return <div className={css.message}>{props.t('finalLoading')}</div>
  if (bundleState.kind === 'failed') {
    return (
      <div className={css.message}>
        {props.t(bundleState.failure)}
        {availableVersions.length > 0 && (
          <div
            className={css.versionSwitcher}
            role="group"
            aria-label={props.t('finalVersionSwitchAria')}
            data-testid="final-version-switcher"
          >
            {availableVersions.map(ver => (
              <button
                key={ver}
                type="button"
                className={css.versionBtn}
                data-version-option={ver}
                onClick={() => { selectVersion(ver) }}
              >
                {props.t('finalVersionOption', { version: String(ver) })}
              </button>
            ))}
          </div>
        )}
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

  const { data, stale, staleFiles } = bundleState
  if (displayed === null && !showingBrief && view !== 'claims' && !(view === 'html' && data.htmlView !== null)) {
    return <div className={css.message}>{props.t('finalUnread')}</div>
  }

  const displayedPath = showingBrief && data.briefName !== null
    ? data.briefName
    : showingReader && data.readerName !== null
      ? data.readerName
      : showingDraft ? FINAL_NAME : data.resolvedPath
  const { stateText: state, stateWarn, draftToggleLabel, noticeKey, reviewNoticeKey } = finalToolbarMetaOf({
    t: props.t,
    showingBrief,
    showingReader,
    showingDraft,
    hasReader,
    fallback: data.fallback,
    versions: data.versions,
    hasDraft: data.draftText !== null,
    view,
    shownVersion: data.shownVersion,
    reviewVerdict: data.reviewVerdict,
    decisionNotice: decision.notice,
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

  const proseContent = showingBrief && data.briefDoc !== null ? (
    <>
      <BriefView
        brief={data.briefDoc} onOpenEvidence={openEvidence} t={props.t}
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
      {followupFooter}
    </>
  )

  const docKey = sessionIdOrUndefined !== undefined ? `${sessionIdOrUndefined}:${plan.dir}` : undefined
  const showStudioToc = view !== 'html' && shouldShowStudioToc(showingBrief, linkifiedMarkdown)
  const endorsement = endorsementSummaryOf(data.claimsSummary)
  const jumpToRiskClaims = (): void => {
    if (studioActive) setStudioTab('claims')
    else selectView('claims')
  }
  const bars = buildFinalBars({
    stale,
    noticeKey,
    briefState: data.briefState,
    briefName: data.briefName ?? FINAL_BRIEF_NAME,
    reviewNoticeKey,
    reviewDetail: data.reviewDetail,
    staleFiles,
    t: props.t,
  })
  const openStatusPane = (opts?: { readonly preferNewPane?: boolean }): void => {
    if (props.openStatus !== undefined) props.openStatus(opts)
    else tab.tab.actions.openTab(RESEARCH_STATUS_TAB_KIND, opts)
  }
  const openProcessFlow = (): void => {
    if (props.openProcess !== undefined) { props.openProcess(); return }
    openStatusPane()
  }
  // V6.1 / BUG-789：HTML 版只提供安全下载；内嵌预览走 `<iframe sandbox="">`，两条出口都不执行不可信脚本。
  const downloadHtml = (): void => {
    if (data.htmlView === null) return
    const url = URL.createObjectURL(new Blob([data.htmlView.text], { type: 'text/html;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = data.htmlView.name.split('/').pop() ?? 'report.html'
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
        hasBrief={hasBrief} hasReader={hasReader} hasAudit={hasAudit} claimsCount={data.claimsSummary.counts.total}
        hasHtml={data.htmlViews.length > 0}
        stateText={state} stateWarn={stateWarn} draftToggleLabel={draftToggleLabel}
        isFullscreen={isFullscreen} isCompactViewport={isCompactViewport} isFloating={isFloating}
        showClaimsTab={!studioActive} showTocToggle={!studioActive && view !== 'claims' && view !== 'html' && !showingBrief}
        versions={data.versions} availableVersions={data.availableVersions} shownVersion={data.shownVersion}
        onSelectVersion={selectVersion}
        onChangeView={(next) => { selectView(next) }}
        onToggleDraft={() => { selectView(view === 'draft' ? 'audit' : 'draft') }}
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
      {!studioActive && view !== 'claims' && view !== 'html' && !showingBrief && (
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
              data.htmlView !== null ? (
                <iframe
                  data-testid="final-html-frame"
                  sandbox=""
                  srcDoc={data.htmlView.text}
                  title={props.t('finalTabHtml')}
                  className={css.htmlFrame}
                />
              ) : <div className={css.message}>{props.t('finalHtmlReadFail')}</div>
            ) : <div className={css.studioProse}>{proseContent}</div>}
          </div>
          <StudioInspectorPane
            docKey={docKey} mode={studioTab} onChangeMode={setStudioTab} claimsSummary={data.claimsSummary}
            inspectedRelPath={inspection?.relPath ?? null} inspectedEntry={inspection?.entry ?? null}
            onInspectEvidence={(rel) => { inspectInStudio(rel) }} onOpenEvidenceSplit={openEvidenceSplit}
            onFollowupClaim={inputActions !== undefined ? prefillDraft : undefined}
            prefilledCopy={prefilledCopy} onRetryClaims={reloadManually} t={props.t}
            onRetryEvidence={() => { if (inspection !== null) inspectInStudio(inspection.relPath, true) }}
          />
        </div>
      ) : (
        <div key="sidebar-body" ref={assignBodyEl} className={css.body}>
          {view === 'claims' ? (
            <div className={isFullscreen ? css.claimsFullscreenWrap : undefined}>
              <ClaimsAuditView
                docKey={docKey}
                summary={data.claimsSummary}
                filter={claimsFilter ?? undefined}
                onFilterChange={setClaimsFilter}
                onOpenEvidence={openEvidenceSplit}
                onFollowupClaim={inputActions !== undefined ? prefillDraft : undefined}
                prefilledCopy={prefilledCopy} onRetry={reloadManually} t={props.t}
              />
              {followupFooter}
            </div>
          ) : view === 'html' && data.htmlView !== null ? (
            <iframe
              data-testid="final-html-frame"
              sandbox=""
              srcDoc={data.htmlView.text}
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
