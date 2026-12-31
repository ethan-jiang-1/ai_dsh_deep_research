/**
 * FinalToolbar.tsx —— 终稿页签合一单条工具栏（左：视图分段 + 版本状态；右：目录 / 分屏 / 全屏 / 过程）。
 */
import { useId, useState, type ReactNode } from 'react'
import {
  Button,
  IconBranchOutlineRegular,
  IconCompareSplitOutlineRegular,
  IconDownloadOutlineRegular,
  IconFlatListOutlineRegular,
  IconFullscreenOutlineRegular,
  SegmentedControl,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ReviewVerdict } from '../../../lib/review/review-readiness.ts'
import type { FinalNotice } from '../../../lib/run/bundle.ts'
import css from '../ResearchFinalTab.module.css'
import { useContainerWidth } from '../../contract/useContainerWidth.ts'

export type FinalToolbarView = 'brief' | 'reader' | 'audit' | 'draft' | 'claims' | 'html'

const NOTICE_KEY = {
  readerEmpty: 'finalReaderEmptyFallback',
  readerUnreadable: 'finalReaderReadFailedFallback',
  auditEmpty: 'finalBodyEmptyFallback',
  auditUnreadable: 'finalBodyReadFailedFallback',
  auditMissing: 'finalBodyMissingFallback',
} as const

const REVIEW_STATE_KEY: Record<ReviewVerdict, 'reviewFailed' | 'reviewConflict' | 'reviewUnconfirmed' | null> = {
  fail: 'reviewFailed', conflict: 'reviewConflict', unconfirmed: 'reviewUnconfirmed', pass: null, absent: null,
}

const REVIEW_NOTICE_KEY: Record<ReviewVerdict, 'finalReviewConflict' | 'finalReviewUnconfirmed' | null> = {
  conflict: 'finalReviewConflict', unconfirmed: 'finalReviewUnconfirmed', pass: null, fail: null, absent: null,
}

export function finalToolbarMetaOf(input: {
  readonly t: TranslateNS<'deepResearchPack'>
  readonly showingBrief: boolean
  readonly showingReader: boolean
  readonly showingDraft: boolean
  readonly hasReader: boolean
  readonly fallback: boolean
  readonly versions: number
  readonly hasDraft: boolean
  readonly view: FinalToolbarView
  readonly shownVersion: number | null
  readonly reviewVerdict: ReviewVerdict
  readonly decisionNotice: FinalNotice
}): {
  readonly stateText: string
  readonly stateWarn: boolean
  readonly draftToggleLabel: string | null
  readonly noticeKey: (typeof NOTICE_KEY)[Exclude<FinalNotice, null>] | null
  readonly reviewNoticeKey: 'finalReviewConflict' | 'finalReviewUnconfirmed' | null
} {
  const {
    t, showingBrief, showingReader, showingDraft, hasReader, fallback, versions, hasDraft,
    view, shownVersion, reviewVerdict, decisionNotice,
  } = input
  const reviewStateKey = REVIEW_STATE_KEY[reviewVerdict]
  const reviewStateCopy = reviewStateKey === null ? null : t(reviewStateKey)
  const stateText = reviewStateCopy ?? (view === 'claims'
    ? (shownVersion !== null ? t('finalClaimsEditionVersion', { version: String(shownVersion) }) : t('finalTabClaimsShort'))
    : showingBrief
      ? shownVersion !== null ? t('finalBriefEditionVersion', { version: String(shownVersion) }) : t('finalBriefEdition')
      : showingReader
        ? shownVersion !== null ? t('readerEditionVersion', { version: String(shownVersion) }) : `${t('readerEdition')}${t('notFinalized')}`
        : shownVersion !== null && shownVersion >= 1
          ? (showingDraft ? t('workingDraft') : t('auditEdition', { version: String(shownVersion) }))
          : t('currentVersion'))
  const draftToggleLabel = !hasReader && fallback && versions >= 1 && hasDraft
    ? (view === 'draft' ? t('viewVersion', { version: String(shownVersion ?? versions) }) : t('viewCurrentDraft'))
    : null
  return {
    stateText,
    stateWarn: reviewStateCopy !== null,
    draftToggleLabel,
    noticeKey: decisionNotice === null ? null : NOTICE_KEY[decisionNotice],
    reviewNoticeKey: REVIEW_NOTICE_KEY[reviewVerdict],
  }
}

export interface FinalToolbarProps {
  readonly displayedPath: string
  readonly view: FinalToolbarView
  readonly showingBrief?: boolean
  readonly showingReader: boolean
  readonly hasBrief?: boolean
  /** V6.1：final/ 内存在 HTML 视图载体（report-vN.html 等）→ 工具栏出「HTML」入口。 */
  readonly hasHtml?: boolean
  readonly hasReader: boolean
  readonly hasAudit: boolean
  readonly claimsCount: number
  readonly stateText: string
  readonly stateWarn: boolean
  readonly draftToggleLabel: string | null
  readonly isFullscreen: boolean
  readonly isCompactViewport?: boolean
  readonly showTocToggle?: boolean
  readonly showClaimsTab?: boolean
  readonly versions?: number
  readonly availableVersions?: readonly number[]
  readonly shownVersion?: number | null
  readonly isFloating?: boolean
  readonly onSelectVersion?: ((version: number) => void) | undefined
  readonly onChangeView: (next: FinalToolbarView) => void
  readonly onToggleDraft: () => void
  readonly onToggleToc: () => void
  readonly onOpenSplitStatus: () => void
  readonly onOpenProcess: () => void
  readonly onExportHtml?: () => void
  readonly onToggleFullscreen?: () => void
  /** V6.0 S1：用户主动进入宽幕精读（点击前由页签记录进入前的滚动位置）。 */
  readonly onEnterFocus?: () => void
  readonly t: TranslateNS<'deepResearchPack'>
}

export function FinalToolbar(props: FinalToolbarProps): ReactNode {
  const {
    displayedPath, view, showingBrief = false, showingReader, hasBrief = false, hasReader, hasAudit,
    claimsCount, stateText, stateWarn, draftToggleLabel, isFullscreen, isCompactViewport = false,
    isFloating = false, showTocToggle, showClaimsTab = true, versions = 0, availableVersions,
    shownVersion = null, onSelectVersion, onChangeView, onToggleDraft, onToggleToc,
    onOpenSplitStatus, onOpenProcess, onExportHtml, onToggleFullscreen, onEnterFocus, hasHtml = false, t,
  } = props
  const versionOptions = availableVersions !== undefined
    ? availableVersions
    : (versions >= 2 ? Array.from({ length: versions }, (_, idx) => idx + 1) : [])
  const latestOption = versionOptions[versionOptions.length - 1] ?? versions
  const controlId = useId()
  const tocToggleVisible = showTocToggle ?? (!isFullscreen && view !== 'claims' && view !== 'html' && !showingBrief)
  const segmentedValue: FinalToolbarView = view === 'claims'
    ? 'claims'
    : view === 'html'
      ? 'html'
      : view === 'draft'
        ? 'draft'
        : showingBrief
          ? 'brief'
          : showingReader
            ? 'reader'
            : 'audit'
  const [toolbarEl, setToolbarEl] = useState<HTMLDivElement | null>(null)
  const toolbarWidth = useContainerWidth(toolbarEl)
  // BUG-758 / UI-03 / UI-28：1024/1180 分屏下工具栏空间有限，EN 全称易折行或被裁；<780px 用短标签并保留全称 title。
  const narrowTabs = isCompactViewport || (toolbarWidth !== null && toolbarWidth < 780)
  const claimsFull = t('finalTabClaims', { count: String(claimsCount) })
  return (
    <div ref={setToolbarEl} className={css.toolbar} title={displayedPath} data-testid="final-toolbar">
      <div className={css.segmentedWrap}>
        <SegmentedControl<FinalToolbarView>
          id={`research-final-view-${controlId}`}
          label={t('tabFinal')}
          className={css.segmentedControl ?? ''}
          value={segmentedValue}
          options={[
            ...(hasBrief ? [{ value: 'brief' as const, label: t('finalTabBrief') }] : []),
            ...(hasHtml ? [{ value: 'html' as const, label: t('finalTabHtml') }] : []),
            { value: 'reader', label: narrowTabs ? t('finalTabReaderShort') : t('finalTabReader'), title: t('finalTabReader'), disabled: !hasReader },
            { value: 'audit', label: narrowTabs ? t('finalTabAuditShort') : t('finalTabAudit'), title: t('finalTabAudit'), disabled: !hasAudit },
            ...(showClaimsTab ? [{ value: 'claims' as const, label: narrowTabs ? t('finalTabClaimsShort') : claimsFull, title: claimsFull }] : []),
            ...(view === 'draft' ? [{ value: 'draft' as const, label: t('workingDraft') }] : []),
          ]}
          onChange={(next) => { onChangeView(next) }}
        />
      </div>
      <span className={stateWarn ? css.stateWarn : css.stateLabel}>{stateText}</span>
      {versionOptions.length >= 2 && onSelectVersion !== undefined && (
        <div className={css.versionSwitcher} role="group" aria-label={t('finalVersionSwitchAria')} data-testid="final-version-switcher">
          {versionOptions.map((ver) => {
            const active = (shownVersion ?? latestOption) === ver
            const isLatestUpdated = ver === latestOption && versionOptions.length >= 2
            return (
              <button
                key={ver}
                type="button"
                className={`${css.versionBtn}${active ? ` ${css.versionBtnActive}` : ''}`}
                aria-pressed={active}
                data-version-option={ver}
                onClick={() => { onSelectVersion(ver) }}
              >
                {isLatestUpdated && active
                  ? t('finalVersionEvolution', { version: String(ver) })
                  : t('finalVersionOption', { version: String(ver) })}
              </button>
            )
          })}
        </div>
      )}
      {draftToggleLabel !== null && (
        <button
          type="button"
          className={css.linkButton}
          title={t('ledgerNote')}
          onClick={onToggleDraft}
        >
          {draftToggleLabel}
        </button>
      )}
      <span className={css.stripSpacer} />
      {tocToggleVisible && (
        <Tooltip label={t('finalTocToggle')} side="bottom">
          <Button
            variant="ghost"
            size="sm"
            data-testid="final-toc-toggle"
            onClick={onToggleToc}
            aria-label={t('finalTocToggle')}
          >
            <IconFlatListOutlineRegular size={14} />
          </Button>
        </Tooltip>
      )}
      {!isCompactViewport && !isFloating && !isFullscreen && (
        <Tooltip label={t('finalSplitReview')} side="bottom">
          <Button
            variant="ghost"
            size="sm"
            className={css.splitReviewBtn ?? ''}
            aria-label={t('finalSplitReview')}
            onClick={onOpenSplitStatus}
          >
            <IconCompareSplitOutlineRegular size={14} />
            <span className={css.splitReviewLabel}>{t('finalSplitReview')}</span>
          </Button>
        </Tooltip>
      )}
      {hasBrief && onExportHtml !== undefined && (
        <Tooltip label={t('finalExportHtml')} side="bottom">
          <Button
            variant="outline"
            size="sm"
            className={css.exportHtmlBtn ?? ''}
            data-testid="final-export-html"
            aria-label={t('finalExportHtml')}
            onClick={onExportHtml}
          >
            <IconDownloadOutlineRegular size={14} />
            <span className={css.exportHtmlLabel}>{t('finalExportHtml')}</span>
          </Button>
        </Tooltip>
      )}
      {isFullscreen && !isFloating && onToggleFullscreen !== undefined && (
        <>
          <Button
            variant="outline"
            size="sm"
            data-testid="final-back-to-chat"
            onClick={onToggleFullscreen}
          >
            {t(isCompactViewport ? 'finalBackToChat' : 'finalBackToSplitChat')}
          </Button>
          {!isCompactViewport && (
            <span className={css.escHint} data-testid="final-esc-hint" title={t('finalExitFullscreen')}>{t('finalEscHint')}</span>
          )}
        </>
      )}
      {!isFullscreen && !isFloating && onToggleFullscreen !== undefined && !isCompactViewport && (
        <Tooltip label={t('finalFocusReading')} side="bottom">
          <Button
            variant="outline"
            size="sm"
            className={css.focusReadingBtn ?? ''}
            aria-label={t('finalFocusReading')}
            data-testid="final-focus-reading"
            onClick={onEnterFocus ?? onToggleFullscreen}
          >
            <IconFullscreenOutlineRegular size={14} />
            <span className={css.focusReadingLabel}>{t('finalFocusReading')}</span>
          </Button>
        </Tooltip>
      )}
      <Tooltip label={t('finalProcess')} side="bottom">
        <Button
          variant="outline"
          size="sm"
          className={css.processBtn ?? ''}
          data-testid="final-open-process"
          aria-label={t('finalProcess')}
          onClick={onOpenProcess}
        >
          <IconBranchOutlineRegular size={14} />
          <span className={css.processLabel}>{t('finalProcess')}</span>
        </Button>
      </Tooltip>
    </div>
  )
}
