import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button, Pill, Tag, type TagTone } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ClaimVerdictStatus, ClaimsAuditSummary } from '../../lib/run/claims-verdicts.ts'
import { countRiskClaims, filterClaimRows, type ClaimRiskFilter } from '../../lib/run/evidence-preview.ts'
import css from '../ResearchFinalTab.module.css'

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
 * 终稿「核查清单」视图：逐条展示 `claims.json × verdicts.json` 状态、风险筛选胶囊、反证摘录与证据卡分屏入口。
 */
export function ClaimsAuditView(props: {
  readonly docKey?: string | undefined
  readonly summary: ClaimsAuditSummary | null
  readonly onOpenEvidence: (relPath: string) => void
  readonly onRetry: () => void
  readonly t: TranslateNS<'deepResearchPack'>
}): ReactNode {
  const { docKey, summary, onOpenEvidence, onRetry, t } = props
  const [filter, setFilter] = useState<ClaimRiskFilter>('all')
  useEffect(() => {
    setFilter('all')
  }, [docKey])

  const riskCount = summary === null ? 0 : countRiskClaims(summary.counts)
  const visibleRows = useMemo(
    () => (summary === null ? [] : filterClaimRows(summary.rows, filter)),
    [summary, filter],
  )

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
          active={filter === 'all'}
          aria-pressed={filter === 'all'}
          data-testid="claims-filter-all"
          onClick={() => { setFilter('all') }}
        >
          {t('finalClaimsFilterAll', { count: String(summary.counts.total) })}
        </Pill>
        <Pill
          active={filter === 'risk'}
          aria-pressed={filter === 'risk'}
          data-testid="claims-filter-risk"
          onClick={() => { setFilter('risk') }}
        >
          {t('finalClaimsFilterRisk', { count: String(riskCount) })}
        </Pill>
        <Pill
          active={filter === 'supported'}
          aria-pressed={filter === 'supported'}
          data-testid="claims-filter-supported"
          onClick={() => { setFilter('supported') }}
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
      ) : visibleRows.map((row, rowIdx) => (
        <article key={`${row.claimId}:${rowIdx}`} className={css.claimCard} data-claim-status={row.status}>
          <div className={css.claimHeader}>
            <strong>{row.claimId}</strong>
            <Tag tone={STATUS_TONE[row.status]}>{statusLabelOf(row.status, t)}</Tag>
            {row.critical && <Tag tone="info">{t('finalClaimCritical')}</Tag>}
          </div>
          <div className={css.claimText}>{row.text}</div>
          {row.reason !== null && <div className={css.claimReason}>{row.reason}</div>}
          {row.quote !== null && <blockquote className={css.claimQuote}>{row.quote}</blockquote>}
          {row.evidence.length > 0 && (
            <div className={css.claimRefs}>
              {row.evidence.map((ref, refIdx) => (
                <Pill key={`${ref}:${refIdx}`} title={ref} className={css.claimRefPill} onClick={() => onOpenEvidence(ref)}>
                  <span className={css.claimRefText}>{ref}</span>
                </Pill>
              ))}
            </div>
          )}
        </article>
      ))}
    </div>
  )
}
