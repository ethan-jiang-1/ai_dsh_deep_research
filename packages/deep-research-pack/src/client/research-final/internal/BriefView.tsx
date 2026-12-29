/**
 * BriefView.tsx —— 结构化视觉简报与 16:9 演示 / 独立 HTML 导出视图。
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Button, Pill, Tag, type TagTone } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  BriefBarTone,
  BriefBlindspotStatus,
  BriefDocument,
  BriefEvidenceTier,
  BriefTrend,
} from '../../../lib/run/brief-schema.ts'
import { alignComparisonTable, clampBarPct, renderDeckHtml, type DeckHtmlLabels } from '../../../lib/run/deck-html.ts'
import { normalizeEvidenceRelPath } from '../../../lib/run/evidence-card.ts'
import css from '../BriefView.module.css'

function BriefEvidenceRef(props: {
  readonly refPath: string
  readonly label: string
  readonly onOpenEvidence: (relPath: string) => void
}): ReactNode {
  const safePath = normalizeEvidenceRelPath(props.refPath)
  if (safePath === null) {
    return <span className={css.trapPill} data-invalid-evidence-ref="">{props.label}</span>
  }
  return (
    <button
      type="button"
      className={css.refButton}
      onClick={() => { props.onOpenEvidence(safePath) }}
    >
      {props.label}
    </button>
  )
}

function OptionalBriefEvidenceRef(props: {
  readonly refPath: string | undefined
  readonly onOpenEvidence: (relPath: string) => void
  readonly t: TranslateNS<'deepResearchPack'>
}): ReactNode {
  if (props.refPath === undefined) return null
  return (
    <BriefEvidenceRef
      refPath={props.refPath}
      label={props.t('finalBriefOpenSource', { ref: props.refPath })}
      onOpenEvidence={props.onOpenEvidence}
    />
  )
}

export interface BriefViewProps {
  readonly brief: BriefDocument
  readonly onOpenEvidence: (relPath: string) => void
  readonly t: TranslateNS<'deepResearchPack'>
  /**
   * 受控的演示模式与页码（BUG-656）：全屏切换会重挂本组件，状态必须由页签体持有才有连续性。
   * 三件都不传 = 自持局部状态（既有调用点与单测不受影响）。
   */
  readonly slideMode?: boolean
  readonly slideIndex?: number
  readonly onSlideModeChange?: (mode: boolean) => void
  readonly onSlideIndexChange?: (index: number) => void
}

function tierToneOf(tier: BriefEvidenceTier): TagTone {
  if (tier === 'A') return 'success'
  if (tier === 'B') return 'info'
  if (tier === 'C') return 'warning'
  return 'danger'
}

function trendClassOf(trend: BriefTrend | undefined): string {
  if (trend === 'up') return css.trendUp ?? ''
  if (trend === 'down') return css.trendDown ?? ''
  if (trend === 'warn') return css.trendWarn ?? ''
  return css.trendFlat ?? ''
}

function barToneClassOf(tone: BriefBarTone | undefined): string {
  if (tone === 'positive') return css.tonePositive ?? ''
  if (tone === 'warning') return css.toneWarning ?? ''
  if (tone === 'danger') return css.toneDanger ?? ''
  if (tone === 'neutral') return css.toneNeutral ?? ''
  return css.toneAccent ?? ''
}

function blindspotLabelOf(status: BriefBlindspotStatus, t: TranslateNS<'deepResearchPack'>): string {
  switch (status) {
    case 'incommensurable': return t('finalBriefStatusIncommensurable')
    case 'single_source': return t('finalBriefStatusSingleSource')
    case 'untested': return t('finalBriefStatusUntested')
    case 'unavailable': return t('finalBriefStatusUnavailable')
  }
}

export function deckHtmlLabelsOf(t: TranslateNS<'deepResearchPack'>): DeckHtmlLabels {
  return {
    lang: t('hubLocaleCode') === 'zh' ? 'zh-CN' : 'en',
    modeBrief: t('finalBriefModeScroll'),
    modeSlides: t('finalBriefModeSlides'),
    printLabel: t('finalBriefPrint'),
    prevSlide: t('finalBriefPrevSlide'),
    nextSlide: t('finalBriefNextSlide'),
    slideOf: t('finalBriefSlideOf'),
    sectionThesis: t('finalBriefSectionThesis'),
    sectionTensions: t('finalBriefSectionTensions'),
    sectionComparisons: t('finalBriefSectionComparisons'),
    sectionDecisions: t('finalBriefSectionDecisions'),
    sectionBoundaries: t('finalBriefSectionBoundaries'),
    mythLabel: t('finalBriefMythLabel'),
    realityLabel: t('finalBriefRealityLabel'),
    triggerLabel: t('finalBriefTriggerLabel'),
    verifiedLabel: t('finalBriefVerifiedLabel'),
    roundsLabel: t('finalBriefRoundsLabel'),
    prioritiesLabel: t('finalBriefPrioritiesLabel'),
    statusUnavailable: t('finalBriefStatusUnavailable'),
    statusIncommensurable: t('finalBriefStatusIncommensurable'),
    statusSingleSource: t('finalBriefStatusSingleSource'),
    statusUntested: t('finalBriefStatusUntested'),
    footerNote: t('finalBriefFooterNote'),
    entityCol: t('finalBriefEntityCol'),
    metricCol: t('finalBriefMetricCol'),
    trapCol: t('finalBriefTrapCol'),
    tierBreakdownLabel: t('finalBriefTierBreakdownLabel'),
  }
}

export function downloadBriefDeckHtml(
  brief: BriefDocument,
  bundleDir: string | undefined,
  version: number | null,
  t: TranslateNS<'deepResearchPack'>,
): void {
  const html = renderDeckHtml(brief, deckHtmlLabelsOf(t))
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const slug = bundleDir?.replace(/\/+$/, '').split('/').pop() ?? 'research'
  anchor.href = url
  anchor.download = `${slug}-deck${version !== null ? `-v${String(version)}` : ''}.html`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => { URL.revokeObjectURL(url) }, 1000)
}

export function BriefView({
  brief,
  onOpenEvidence,
  t,
  slideMode,
  slideIndex,
  onSlideModeChange,
  onSlideIndexChange,
}: BriefViewProps): ReactNode {
  const [localSlideMode, setLocalSlideMode] = useState(false)
  const [localSlideIndex, setLocalSlideIndex] = useState(0)
  const controlled = slideMode !== undefined || slideIndex !== undefined
  const mode = slideMode ?? localSlideMode
  const index = slideIndex ?? localSlideIndex
  const setSlideMode = useCallback((next: boolean): void => {
    if (slideMode !== undefined) onSlideModeChange?.(next)
    else setLocalSlideMode(next)
  }, [slideMode, onSlideModeChange])
  const setSlideIndex = useCallback((next: number | ((prev: number) => number)): void => {
    const value = typeof next === 'function' ? next(index) : next
    if (slideIndex !== undefined) onSlideIndexChange?.(value)
    else setLocalSlideIndex(value)
  }, [index, slideIndex, onSlideIndexChange])

  const slides: Array<{ readonly id: string; readonly render: () => ReactNode }> = []

  slides.push({
    id: 'thesis',
    render: () => (
      <>
        <span className={css.eyebrow}>{`01 · ${t('finalBriefSectionThesis')}`}</span>
        <h2 className={css.title}>{brief.title}</h2>
        {brief.subtitle !== '' && <p className={css.subtitle}>{brief.subtitle}</p>}
        <div className={css.thesisHero}>
          <div className={css.thesisHeadline}>{brief.thesis.headline}</div>
          <p className={css.thesisVerdict}>{brief.thesis.verdict}</p>
          {brief.thesis.confidenceNote !== undefined && (
            <div className={css.confidenceNote}>{brief.thesis.confidenceNote}</div>
          )}
        </div>
        <div className={css.kpiGrid}>
          {brief.kpis.map((kpi, idx) => (
            <article key={`${kpi.label}:${idx}`} className={css.card}>
              <div className={css.cardHead}>
                <span className={css.kpiLabel}>{kpi.label}</span>
                {kpi.tier !== undefined && <Tag tone={tierToneOf(kpi.tier)}>{kpi.tier}</Tag>}
              </div>
              <div className={css.kpiValueRow}>
                <strong className={css.kpiValue}>{kpi.value}</strong>
                {kpi.delta !== undefined && (
                  <span className={`${css.deltaPill} ${trendClassOf(kpi.trend)}`}>{kpi.delta}</span>
                )}
              </div>
              <p className={css.kpiContext}>{kpi.context}</p>
              {kpi.evidenceRef !== undefined && (
                <BriefEvidenceRef refPath={kpi.evidenceRef} label={t('finalBriefOpenSource', { ref: kpi.evidenceRef })} onOpenEvidence={onOpenEvidence} />
              )}
            </article>
          ))}
        </div>
      </>
    ),
  })

  if (brief.tensions.length > 0) {
    const num = String(slides.length + 1).padStart(2, '0')
    slides.push({
      id: 'tensions',
      render: () => (
        <>
          <span className={css.eyebrow}>{`${num} · ${t('finalBriefSectionTensions')}`}</span>
          <h3 className={css.sectionTitle}>{t('finalBriefSectionTensions')}</h3>
          <div className={css.cardGrid}>
            {brief.tensions.map((item, idx) => (
              <article key={`${item.title}:${idx}`} className={css.card}>
                <h4 className={css.tensionTitle}>{item.title}</h4>
                <div className={css.mythBox}>
                  <span className={css.boxTagMyth}>{t('finalBriefMythLabel')}</span>
                  <p className={css.boxBody}>{item.myth}</p>
                </div>
                <div className={css.realityBox}>
                  <span className={css.boxTagReality}>{t('finalBriefRealityLabel')}</span>
                  <p className={css.boxBody}>{item.reality}</p>
                </div>
                {item.impact !== '' && <div className={css.impactNote}>{item.impact}</div>}
                <OptionalBriefEvidenceRef refPath={item.evidenceRef} onOpenEvidence={onOpenEvidence} t={t} />
              </article>
            ))}
          </div>
        </>
      ),
    })
  }

  for (const [compIdx, comp] of brief.comparisons.entries()) {
    const num = String(slides.length + 1).padStart(2, '0')
    slides.push({
      id: `comp-${compIdx}`,
      render: () => {
        const isBars = comp.kind === 'bars' || comp.kind === 'stages'
        return (
          <>
            <span className={css.eyebrow}>{`${num} · ${t('finalBriefSectionComparisons')}`}</span>
            <h3 className={css.sectionTitle}>{comp.title}</h3>
            {comp.subtitle !== undefined && <p className={css.subtitle}>{comp.subtitle}</p>}
            {isBars ? (
              <div className={css.barsList}>
                {comp.rows.map((row, idx) => (
                  <div key={`${row.name}:${idx}`} className={css.barRow}>
                    <div className={css.barMeta}>
                      <span className={css.barName}>{row.name}</span>
                      {row.tag !== undefined && <Tag tone="outline">{row.tag}</Tag>}
                      {row.tier !== undefined && <Tag tone={tierToneOf(row.tier)}>{row.tier}</Tag>}
                      <span className={css.barValue}>{row.metricValue}</span>
                    </div>
                    <div className={css.barTrack}>
                      <div
                        className={`${css.barFill} ${barToneClassOf(row.barTone)}`}
                        style={{ width: `${String(clampBarPct(row.barPct))}%` }}
                      />
                    </div>
                    {row.trap !== undefined && <span className={css.trapPill}>{row.trap}</span>}
                    {row.evidenceRef !== undefined && (
                      <BriefEvidenceRef refPath={row.evidenceRef} label={t('finalBriefOpenSource', { ref: row.evidenceRef })} onOpenEvidence={onOpenEvidence} />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              (() => {
                const aligned = alignComparisonTable(comp, t('finalBriefMetricCol'))
                return (
                  <div className={css.tableWrap}>
                    <table className={css.matrixTable}>
                      <thead>
                        <tr>
                          <th>{t('finalBriefEntityCol')}</th>
                          {aligned.columns.map((col, ci) => <th key={`${col}:${ci}`}>{col}</th>)}
                          <th>{t('finalBriefTrapCol')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {comp.rows.map((row, idx) => (
                          <tr key={`${row.name}:${idx}`}>
                            <td>
                              <strong>{row.name}</strong>
                              {row.tier !== undefined && <> <Tag tone={tierToneOf(row.tier)}>{row.tier}</Tag></>}
                              {row.evidenceRef !== undefined && (
                                <div>
                                  <BriefEvidenceRef refPath={row.evidenceRef} label={row.evidenceRef} onOpenEvidence={onOpenEvidence} />
                                </div>
                              )}
                            </td>
                            {aligned.padRow(row).map((cell, ci) => <td key={ci}>{cell}</td>)}
                            <td>
                              {row.trap !== undefined
                                ? <span className={css.trapPill}>{row.trap}</span>
                                : row.tag !== undefined
                                  ? <Tag tone="outline">{row.tag}</Tag>
                                  : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              })()
            )}
          </>
        )
      },
    })
  }

  if (brief.decisions.length > 0) {
    const num = String(slides.length + 1).padStart(2, '0')
    slides.push({
      id: 'decisions',
      render: () => (
        <>
          <span className={css.eyebrow}>{`${num} · ${t('finalBriefSectionDecisions')}`}</span>
          <h3 className={css.sectionTitle}>{t('finalBriefSectionDecisions')}</h3>
          <div className={css.cardGrid}>
            {brief.decisions.map((item, idx) => (
              <article key={`${item.action}:${idx}`} className={css.card}>
                <div className={css.decisionAction}>{item.action}</div>
                <p className={css.decisionRationale}>{item.rationale}</p>
                <div className={css.flipBox}>
                  <span className={css.flipLabel}>{t('finalBriefTriggerLabel')}</span>
                  <span>{item.triggerToFlip}</span>
                </div>
                <OptionalBriefEvidenceRef refPath={item.evidenceRef} onOpenEvidence={onOpenEvidence} t={t} />
              </article>
            ))}
          </div>
        </>
      ),
    })
  }

  {
    const num = String(slides.length + 1).padStart(2, '0')
    slides.push({
      id: 'boundaries',
      render: () => (
        <>
          <span className={css.eyebrow}>{`${num} · ${t('finalBriefSectionBoundaries')}`}</span>
          <h3 className={css.sectionTitle}>{t('finalBriefSectionBoundaries')}</h3>
          <div className={css.auditStrip}>
            <div className={css.auditStat}>
              <span className={css.auditStatLabel}>{t('finalBriefVerifiedLabel')}</span>
              <strong className={css.auditStatVal}>{String(brief.boundaries.verifiedCount)}</strong>
            </div>
            {brief.boundaries.reviewRounds !== undefined && (
              <div className={css.auditStat}>
                <span className={css.auditStatLabel}>{t('finalBriefRoundsLabel')}</span>
                <strong className={css.auditStatVal}>{String(brief.boundaries.reviewRounds)}</strong>
              </div>
            )}
            {brief.boundaries.tierBreakdown !== undefined && (
              <div className={css.auditStat}>
                <span className={css.auditStatLabel}>{t('finalBriefTierLabel')}</span>
                <strong className={css.auditStatVal}>{brief.boundaries.tierBreakdown}</strong>
              </div>
            )}
          </div>
          <div className={css.cardGrid}>
            {brief.boundaries.blindspots.map((b, idx) => (
              <article key={`${b.topic}:${idx}`} className={css.card}>
                <div className={css.cardHead}>
                  <strong>{b.topic}</strong>
                  <Tag tone="warning">{blindspotLabelOf(b.status, t)}</Tag>
                </div>
                <div className={css.blindspotReason}>{b.reason}</div>
                {b.detail !== '' && <p className={css.blindspotDetail}>{b.detail}</p>}
              </article>
            ))}
          </div>
          {brief.boundaries.nextPriorities !== undefined && brief.boundaries.nextPriorities.length > 0 && (
            <div className={css.prioritiesBox}>
              <strong>{t('finalBriefPrioritiesLabel')}</strong>
              <ul>
                {brief.boundaries.nextPriorities.map((p, idx) => <li key={idx}>{p}</li>)}
              </ul>
            </div>
          )}
        </>
      ),
    })
  }

  const totalSlides = slides.length
  const safeIndex = Math.max(0, Math.min(totalSlides - 1, index))

  // 非受控时文档变化才回到第一页；受控时复位归页签体（重挂不得清零，BUG-656）。
  useEffect(() => {
    if (!controlled) setLocalSlideIndex(0)
  }, [brief, controlled])

  // BUG-698：16:9 演示模式支持键盘方向键翻页与 Escape 退出（对齐导出 HTML 演示稿，对输入框与活动弹窗让路）。
  useEffect(() => {
    if (!mode || typeof window === 'undefined') return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable === true) return
      if (typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]') !== null) return
      if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault()
        setSlideIndex(Math.min(totalSlides - 1, safeIndex + 1))
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault()
        setSlideIndex(Math.max(0, safeIndex - 1))
      } else if (event.key === 'Escape') {
        event.preventDefault()
        setSlideMode(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [mode, safeIndex, totalSlides, setSlideIndex, setSlideMode])

  const currentSlide = slides[safeIndex]
  const visibleSlides = mode && currentSlide !== undefined ? [currentSlide] : slides

  return (
    <div className={css.root} data-testid="final-brief-view" data-brief-mode={mode ? 'slides' : 'scroll'}>
      <div className={css.modeBar}>
        <Pill active={!mode} onClick={() => { setSlideMode(false) }}>
          {t('finalBriefModeScroll')}
        </Pill>
        <Pill active={mode} data-testid="brief-slide-mode-toggle" onClick={() => { setSlideMode(true) }}>
          {t('finalBriefModeSlides')}
        </Pill>
        <span className={css.modeSpacer} />
        {mode && (
          <div className={css.slideNav}>
            <Button
              variant="outline"
              size="sm"
              disabled={safeIndex <= 0}
              onClick={() => { setSlideIndex(i => Math.max(0, i - 1)) }}
            >
              {t('finalBriefPrevSlide')}
            </Button>
            <span data-testid="brief-slide-counter">
              {t('finalBriefSlideOf', { current: String(safeIndex + 1), total: String(totalSlides) })}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={safeIndex >= totalSlides - 1}
              data-testid="brief-slide-next"
              onClick={() => { setSlideIndex(i => Math.min(totalSlides - 1, i + 1)) }}
            >
              {t('finalBriefNextSlide')}
            </Button>
          </div>
        )}
      </div>
      <div className={css.deck}>
        {visibleSlides.map(s => (
          <section
            key={s.id}
            data-brief-slide={s.id}
            className={`${css.slide} ${mode ? (css.slideDeckActive ?? '') : ''}`}
          >
            {s.render()}
          </section>
        ))}
      </div>
    </div>
  )
}
