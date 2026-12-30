/**
 * 交互式信源含金量比例条与议题覆盖矩阵（V5.5 / V7）：
 * 可视化信源比例条 + 可读议题短名矩阵，点击命中格展开证据摘录、悬停缺口格说明盲区。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, IconCloseOutlineRegular, LinkIconMedium, Tag, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { sourceTierBreakdownOf, type EvidenceMatrix, type EvidenceMeta, type EvidenceTier } from '../../../lib/run/evidence-matrix.ts'
import { safeExternalUrl } from '../../../lib/run/evidence-card.ts'
import { countText } from '../../../lib/shared/i18n.ts'
import type { CockpitLocaleKey } from '../../locales/zh-cockpit.ts'
import css from '../status.module.css'

const BUILTIN_LENS_IDS = new Set([
  'official', 'academic', 'adversarial', 'quant', 'practitioner', 'historical', 'structural', 'regulatory',
])

function lensLabelOf(lens: string, t: TranslateNS<'deepResearchPack'>): string {
  const key = lens.toLowerCase()
  return BUILTIN_LENS_IDS.has(key) ? t(`lens_${key}_name` as CockpitLocaleKey) : lens
}

function lensBlindSpotOf(lens: string, t: TranslateNS<'deepResearchPack'>): string {
  const key = lens.toLowerCase()
  if (BUILTIN_LENS_IDS.has(key)) {
    return t('statusRadarGapTooltip', {
      lens: lensLabelOf(lens, t),
      blindSpots: t(`lens_${key}_blindSpots` as CockpitLocaleKey),
    })
  }
  return t('statusRadarGapGeneric', { lens })
}

function tierSegmentClassOf(tier: EvidenceTier): string {
  switch (tier) {
    case 'primary': return css.tierSegPrimary ?? ''
    case 'secondary': return css.tierSegSecondary ?? ''
    case 'tertiary': return css.tierSegTertiary ?? ''
    case 'weak': return css.tierSegWeak ?? ''
    case 'unknown': return css.tierSegUnknown ?? ''
  }
}

function tierDotClassOf(tier: EvidenceTier): string {
  switch (tier) {
    case 'primary': return css.tierDotPrimary ?? ''
    case 'secondary': return css.tierDotSecondary ?? ''
    case 'tertiary': return css.tierDotTertiary ?? ''
    case 'weak': return css.tierDotWeak ?? ''
    case 'unknown': return css.tierDotUnknown ?? ''
  }
}

export function QualityRadar(props: {
  readonly matrix: EvidenceMatrix
  readonly onRetry: () => void
  readonly retrying?: boolean
  readonly onOpenEvidence?: (cardFile: string) => void
  readonly t: TranslateNS<'deepResearchPack'>
}): ReactNode {
  const { matrix, onRetry, retrying = false, onOpenEvidence, t } = props
  const cardRef = useRef<HTMLDivElement | null>(null)
  const [selectedCell, setSelectedCell] = useState<{ readonly topicId: string; readonly lens: string } | null>(null)
  useEffect(() => {
    if (selectedCell === null) return
    const count = matrix.cells[selectedCell.topicId]?.[selectedCell.lens] ?? 0
    if (count <= 0) setSelectedCell(null)
  }, [matrix, selectedCell])
  // UI-17：点击缺口格展开的 Tooltip 在滚动时立即失焦收起，避免浮层脱离目标单元格悬停。
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    const onScroll = (): void => {
      const card = cardRef.current
      const active = document.activeElement
      if (card === null || !(active instanceof HTMLElement)) return
      if (!card.contains(active) || !active.matches('[data-radar-gap]')) return
      active.blur()
      if (typeof PointerEvent === 'function') {
        active.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false }))
      }
      active.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }))
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => { document.removeEventListener('scroll', onScroll, true) }
  }, [])
  if (matrix.state === 'absent') return null

  const tierBreakdown = sourceTierBreakdownOf(matrix.byTier)
  const qualities = (['A', 'B', 'C', 'D'] as const)
    .map(grade => ({ grade, count: matrix.byQuality[grade] }))
    .filter(item => item.count > 0)
  const hasMatrix = matrix.topics.length > 0 && matrix.lenses.length > 0
  if (
    matrix.state === 'ok'
    && !hasMatrix
    && tierBreakdown.total === 0
    && qualities.length === 0
    && matrix.uniquePublishers === 0
    && matrix.unreadableCards === 0
    && matrix.invalidCards === 0
    && matrix.emptyCards === 0
  ) {
    return null
  }

  const selectedCards: readonly EvidenceMeta[] = selectedCell === null
    ? []
    : (matrix.cellCards?.[selectedCell.topicId]?.[selectedCell.lens] ?? [])
  const selectedTopic = selectedCell === null
    ? null
    : (matrix.topics.find(item => item.id === selectedCell.topicId) ?? null)

  return (
    <div ref={cardRef} className={css.radarCard} data-testid="research-quality-radar" data-radar-state={matrix.state}>
      <div className={css.radarHeader}>
        <strong className={css.protocolTitle}>{t('statusRadarTitle')}</strong>
        <Tag tone={matrix.state === 'ok' ? 'neutral' : 'warning'}>
          {countText(t, matrix.uniquePublishers, 'statusRadarPublishersOne', 'statusRadarPublishersOther')}
        </Tag>
        {hasMatrix && onOpenEvidence !== undefined && selectedCell === null && (
          <span className={css.radarClickHint}>{t('statusRadarClickHint')}</span>
        )}
        {(matrix.state === 'partial' || matrix.state === 'unreadable') && (
          <Button variant="ghost" size="sm" disabled={retrying} onClick={onRetry}>{t(retrying ? 'retrying' : 'retry')}</Button>
        )}
      </div>

      {(matrix.unreadableCards > 0 || matrix.invalidCards > 0) && (
        <div className={css.warnText}>
          {t('statusRadarGap', {
            unreadable: String(matrix.unreadableCards),
            invalid: String(matrix.invalidCards),
          })}
        </div>
      )}
      {matrix.emptyCards > 0 && (
        <div className={css.warnText}>
          {t('statusRadarEmptyGap', {
            empty: String(matrix.emptyCards),
          })}
        </div>
      )}
      {hasMatrix && <div className={css.matrixHint}>{t('statusMatrixScrollHint')}</div>}
      {matrix.state === 'unreadable' && matrix.unreadableCards === 0 && matrix.invalidCards === 0 && matrix.emptyCards === 0 && (
        <div className={css.warnText}>{t('statusRadarUnreadable')}</div>
      )}

      {/* 可视化信源含金量比例条（取代 P:5 S:3 密码） */}
      {tierBreakdown.total > 0 && (
        <div className={css.tierBarWrap} data-testid="radar-tier-bar">
          <div className={css.tierBarTop}>
            <span className={css.tierPrimaryHeadline}>
              {t('statusRadarPrimaryRatio', { pct: String(tierBreakdown.primaryPct) })}
              {tierBreakdown.unknownCount > 0 && (
                <> · {t('statusRadarUngradedRatio', { pct: String(tierBreakdown.ungradedPct), count: String(tierBreakdown.unknownCount) })}</>
              )}
            </span>
          </div>
          <div className={css.tierBarTrack} role="img" aria-label={t('statusRadarTierBarAria')}>
            {tierBreakdown.segments.map(seg => (
              <span
                key={seg.tier}
                className={`${css.tierBarSeg} ${tierSegmentClassOf(seg.tier)}`}
                style={{ width: `${String(seg.pct)}%` }}
                title={`${t(`evidenceTier_${seg.tier}`)}: ${String(seg.count)} (${String(seg.pct)}%)`}
              />
            ))}
          </div>
          <div className={css.tierLegend}>
            {tierBreakdown.segments.map(seg => (
              <span key={seg.tier} className={css.tierLegendItem}>
                <span className={`${css.tierDot} ${tierDotClassOf(seg.tier)}`} aria-hidden="true" />
                {t('statusRadarTierLegend', { tier: t(`evidenceTier_${seg.tier}`), count: String(seg.count) })}
              </span>
            ))}
          </div>
        </div>
      )}

      {qualities.length > 0 && (
        <div className={css.radarTags}>
          {qualities.map(q => (
            <Tag key={q.grade} tone={q.grade === 'A' ? 'success' : q.grade === 'B' ? 'info' : 'outline'}>
              {t('statusRadarQualityLegend', { grade: q.grade, count: String(q.count) })}
            </Tag>
          ))}
        </div>
      )}

      {hasMatrix && (
        <div className={css.matrixWrap}>
          <table className={css.matrixTable} aria-label={t('statusRadarMatrixAria')}>
            <thead>
              <tr>
                <th>{t('statusRadarTopicCol')}</th>
                {matrix.lenses.map(lens => (
                  <th key={lens} title={lensLabelOf(lens, t)} className={css.matrixLensHead}>
                    {lensLabelOf(lens, t)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.topics.map((topic) => {
                const row = matrix.cells[topic.id] ?? {}
                const topicDisplay = topic.title.trim() !== '' ? topic.title.trim() : topic.id
                const topicTitleAttr = topic.title.trim() !== '' ? `${topic.id} · ${topic.title.trim()}` : topic.id
                return (
                  <tr key={topic.id}>
                    <td title={topicTitleAttr} data-topic-id={topic.id} className={css.matrixTopicCell}>
                      {topicDisplay}
                    </td>
                    {matrix.lenses.map((lens) => {
                      const required = topic.lenses.includes(lens)
                      const count = row[lens] ?? 0
                      const isSelected = selectedCell?.topicId === topic.id && selectedCell.lens === lens
                      if (count > 0) {
                        return (
                          <td
                            key={lens}
                            className={`${css.matrixHit}${isSelected ? ` ${css.matrixCellActive}` : ''}`}
                          >
                            <button
                              type="button"
                              className={css.matrixHitBtn}
                              data-radar-cell={`${topic.id}:${lens}`}
                              aria-pressed={isSelected}
                              title={t(count === 1 ? 'statusRadarCellDrillHintOne' : 'statusRadarCellDrillHintOther', { topic: topicDisplay, lens: lensLabelOf(lens, t), count: String(count) })}
                              onClick={() => {
                                setSelectedCell(current =>
                                  current?.topicId === topic.id && current.lens === lens ? null : { topicId: topic.id, lens },
                                )
                              }}
                            >
                              {String(count)}
                            </button>
                          </td>
                        )
                      }
                      if (required) {
                        const gapTip = lensBlindSpotOf(lens, t)
                        return (
                          <td key={lens} className={css.matrixMiss}>
                            <Tooltip label={gapTip} side="top" portal openOnClick maxWidth={240}>
                              <button
                                type="button"
                                className={css.matrixGapTrigger}
                                aria-label={gapTip}
                                data-radar-gap={`${topic.id}:${lens}`}
                              >
                                0
                              </button>
                            </Tooltip>
                          </td>
                        )
                      }
                      return (
                        <td key={lens} className={css.matrixNa}>·</td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedCell !== null && (
        <div className={css.radarDrawer} data-testid="radar-cell-drawer">
          <div className={css.radarDrawerHeader}>
            <span className={css.radarDrawerTitle} title={selectedCell.topicId}>
              {selectedTopic !== null && selectedTopic.title.trim() !== '' ? selectedTopic.title.trim() : selectedCell.topicId} / {lensLabelOf(selectedCell.lens, t)}
            </span>
            <button
              type="button"
              className={css.radarDrawerClose}
              aria-label={t('statusRadarDrawerClose')}
              onClick={() => { setSelectedCell(null) }}
            >
              <IconCloseOutlineRegular size={12} />
            </button>
          </div>
          {selectedCards.length === 0 ? (
            <div className={css.radarDrawerEmpty}>{t('statusRadarCellNoMeta')}</div>
          ) : (
            <div className={css.radarCardList}>
              {selectedCards.map((card) => {
                const url = safeExternalUrl(card.sourceUrl)
                const gradeTone = card.quality === 'A' ? 'success' : card.quality === 'B' ? 'info' : 'outline'
                return (
                  <button
                    key={card.file}
                    type="button"
                    className={css.radarEvidenceItem}
                    data-radar-evidence-file={card.file}
                    disabled={onOpenEvidence === undefined}
                    onClick={() => { onOpenEvidence?.(card.file) }}
                  >
                    <span className={css.radarEvidenceIcon}>
                      <LinkIconMedium kind={url !== null ? 'url' : 'document'} href={url ?? undefined} size={14} />
                    </span>
                    <span className={css.radarEvidenceMain}>
                      <span className={css.radarEvidenceTitle}>{card.title ?? card.file}</span>
                      {card.publisher !== null && (
                        <span className={css.radarEvidenceMeta}>{card.publisher}</span>
                      )}
                    </span>
                    <Tag tone={gradeTone}>{card.quality === 'unknown' ? t('evidenceQualityUnknown') : card.quality}</Tag>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
