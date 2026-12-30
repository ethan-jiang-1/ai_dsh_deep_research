import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Pill, Tag, type TagTone } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ClaimVerdictStatus, ClaimsAuditSummary } from '../../../lib/run/claims-verdicts.ts'
import {
  countRiskClaims,
  defaultClaimFilterOf,
  filterClaimRows,
  formatClaimFollowupDraft,
  isRiskClaimStatus,
  type ClaimRiskFilter,
} from '../../../lib/run/evidence-preview.ts'
import css from '../ResearchFinalTab.module.css'
import { stripInlineMarkdown } from '../../../lib/shared/text-fold.ts'

const STATUS_TONE: Record<ClaimVerdictStatus, TagTone> = {
  supported: 'success',
  partial: 'warning',
  unsupported: 'danger',
  insufficient: 'warning',
  UNVERIFIED: 'outline',
}

function statusLabelOf(status: ClaimVerdictStatus, t: TranslateNS<'deepResearchPack'>): string {
  switch (status) {
    case 'supported': return t('finalClaimSupported')
    case 'partial': return t('finalClaimPartial')
    case 'unsupported': return t('finalClaimUnsupported')
    case 'insufficient': return t('finalClaimInsufficient')
    case 'UNVERIFIED': return t('finalClaimUnverified')
  }
}

function verdictsWarnKeyOf(state: ClaimsAuditSummary['verdictsState']):
  | 'finalVerdictsMissing'
  | 'finalVerdictsUnreadable'
  | 'finalVerdictsInvalid'
  | 'finalVerdictsEmpty' {
  switch (state) {
    case 'unreadable': return 'finalVerdictsUnreadable'
    case 'invalid': return 'finalVerdictsInvalid'
    case 'empty': return 'finalVerdictsEmpty'
    case 'absent':
    case 'ok':
    default:
      return 'finalVerdictsMissing'
  }
}

/**
 * 终稿「核查清单」视图（V5.5）：
 * - 风险前置：存在待核/存疑主张时默认激活 `risk` 筛选，全绿回落 `all`；用户手动切换后轮询不覆盖（BUG-548）；
 * - 去表层工程编号：隐藏裸 `claimId` 与文件路径，保留在 `title` / `data-claim-id` 供悬停与审计；
 * - 闭环直连补查：每条风险主张配「针对此缺口发起 v2 补查 →」，经 `useDraftPrefill`（BUG-654 退全屏）回填真输入框。
 */
export function ClaimsAuditView(props: {
  readonly docKey?: string | undefined
  readonly summary: ClaimsAuditSummary | null
  readonly onOpenEvidence: (relPath: string) => void
  readonly onFollowupClaim?: ((draftText: string) => void) | undefined
  readonly prefilledCopy?: string | null | undefined
  /** 受控筛选：父级持有可在视图/检查器切换时不丢（BUG-763）。 */
  readonly filter?: ClaimRiskFilter | undefined
  readonly onFilterChange?: ((next: ClaimRiskFilter) => void) | undefined
  readonly onRetry: () => void
  readonly t: TranslateNS<'deepResearchPack'>
}): ReactNode {
  const {
    docKey, summary, onOpenEvidence, onFollowupClaim, prefilledCopy = null,
    filter: controlledFilter, onFilterChange, onRetry, t,
  } = props
  const defaultFilter = defaultClaimFilterOf(summary)
  const [localFilter, setLocalFilter] = useState<ClaimRiskFilter>(defaultFilter)
  const filter = controlledFilter ?? localFilter
  const userOverrodeRef = useRef(false)
  const prevDocKeyRef = useRef(docKey)
  const commitFilter = useCallback((next: ClaimRiskFilter, user: boolean): void => {
    if (user) userOverrodeRef.current = true
    onFilterChange?.(next)
    setLocalFilter(next)
  }, [onFilterChange])

  useEffect(() => {
    if (prevDocKeyRef.current !== docKey) {
      prevDocKeyRef.current = docKey
      userOverrodeRef.current = false
      if (controlledFilter === undefined) commitFilter(defaultFilter, false)
      return
    }
    if (!userOverrodeRef.current && controlledFilter === undefined) {
      commitFilter(defaultFilter, false)
    }
  }, [docKey, defaultFilter, controlledFilter, commitFilter])

  const selectFilter = (next: ClaimRiskFilter): void => {
    commitFilter(next, true)
  }

  const riskCount = summary === null ? 0 : countRiskClaims(summary.counts)
  const visibleRows = useMemo(
    () => (summary === null ? [] : filterClaimRows(summary.rows, filter)),
    [summary, filter],
  )

  if (summary !== null && summary.claimsState === 'absent') {
    return (
      <div className={css.claimsMessage} data-testid="final-claims-absent">
        <div>{t('finalClaimsAbsent')}</div>
      </div>
    )
  }
  if (summary === null || summary.claimsState !== 'ok') {
    return (
      <div className={css.claimsMessage}>
        <div>{t('finalClaimsUnavailable')}</div>
        <div><Button variant="outline" size="sm" onClick={onRetry}>{t('retry')}</Button></div>
      </div>
    )
  }

  return (
    <div data-testid="final-claims-audit-view" className={css.claimsList}>
      {summary.verdictsState !== 'ok' && (
        <div className={css.claimsWarn}>
          <span>{t(verdictsWarnKeyOf(summary.verdictsState))}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>{t('retry')}</Button>
        </div>
      )}
      <div className={css.claimsFilterBar} role="group" aria-label={t('finalClaimsFilterAria')} data-testid="claims-filter-bar">
        <Pill
          active={filter === 'risk'}
          aria-pressed={filter === 'risk'}
          data-testid="claims-filter-risk"
          onClick={() => { selectFilter('risk') }}
        >
          {t('finalClaimsFilterRisk', { count: String(riskCount) })}
        </Pill>
        <Pill
          active={filter === 'all'}
          aria-pressed={filter === 'all'}
          data-testid="claims-filter-all"
          onClick={() => { selectFilter('all') }}
        >
          {t('finalClaimsFilterAll', { count: String(summary.counts.total) })}
        </Pill>
        <Pill
          active={filter === 'supported'}
          aria-pressed={filter === 'supported'}
          data-testid="claims-filter-supported"
          onClick={() => { selectFilter('supported') }}
        >
          {t('finalClaimsFilterSupported', { count: String(summary.counts.supported) })}
        </Pill>
      </div>
      <div className={css.claimsStats}>
        <Tag tone="success">{t('finalClaimSupported')}: {String(summary.counts.supported)}</Tag>
        {summary.counts.partial > 0 && <Tag tone="warning">{t('finalClaimPartial')}: {String(summary.counts.partial)}</Tag>}
        {summary.counts.unsupported > 0 && <Tag tone="danger">{t('finalClaimUnsupported')}: {String(summary.counts.unsupported)}</Tag>}
        {summary.counts.insufficient > 0 && <Tag tone="warning">{t('finalClaimInsufficient')}: {String(summary.counts.insufficient)}</Tag>}
        {summary.counts.unverified > 0 && <Tag tone="outline">{t('finalClaimUnverified')}: {String(summary.counts.unverified)}</Tag>}
      </div>
      {visibleRows.length === 0 ? (
        <div className={css.claimsMessage} data-testid="claims-filter-empty">{t('finalClaimsFilterEmpty')}</div>
      ) : visibleRows.map((row, rowIdx) => {
        const isRisk = isRiskClaimStatus(row.status)
        const draftPrompt = isRisk && onFollowupClaim !== undefined ? formatClaimFollowupDraft(row, t) : null
        const alreadyDrafted = draftPrompt !== null && prefilledCopy === draftPrompt
        return (
          <article
            key={`${row.claimId}:${rowIdx}`}
            className={css.claimCard}
            data-claim-status={row.status}
            data-claim-id={row.claimId}
            title={row.claimId}
          >
            <div className={css.claimHeader}>
              <Tag tone={STATUS_TONE[row.status]}>{statusLabelOf(row.status, t)}</Tag>
              {row.critical && <Tag tone="info">{t('finalClaimCritical')}</Tag>}
            </div>
            <div className={css.claimText}>{row.text}</div>
            {row.reason !== null && <div className={css.claimReason}>{row.reason}</div>}
            {row.quote !== null && <blockquote className={css.claimQuote}>{stripInlineMarkdown(row.quote)}</blockquote>}
            {(row.evidence.length > 0 || draftPrompt !== null) && (
              <div className={css.claimActionsRow}>
                {row.evidence.length > 0 && (
                  <div className={css.claimRefs}>
                    {row.evidence.map((ref, refIdx) => (
                      <Pill
                        key={`${ref}:${refIdx}`}
                        title={ref}
                        data-claim-ref={ref}
                        className={css.claimRefPill}
                        onClick={() => { onOpenEvidence(ref) }}
                      >
                        <span className={css.claimRefText}>{t('finalClaimSourceCount', { index: String(refIdx + 1) })}</span>
                      </Pill>
                    ))}
                  </div>
                )}
                {draftPrompt !== null && onFollowupClaim !== undefined && (
                  <Button
                    variant="outline"
                    size="sm"
                    data-testid="claim-followup-btn"
                    onClick={() => { onFollowupClaim(draftPrompt) }}
                  >
                    {alreadyDrafted ? t('finalClaimFollowupPrefilled') : t('finalClaimFollowupBtn')}
                  </Button>
                )}
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
