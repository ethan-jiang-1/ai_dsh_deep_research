/**
 * FinalStatusBanners.tsx —— 终稿顶部横幅、独立核查背书带与 Markdown 本地化标签工厂（从 ResearchFinalTab 拆出）。
 */
import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ReviewVerdict } from '../../../lib/review/review-readiness.ts'
import type { AuditEndorsementSummary } from '../../../lib/run/evidence-preview.ts'
import css from '../ResearchFinalTab.module.css'

export interface FinalBarItem {
  readonly key: string
  readonly text: string
  readonly btn: string
  readonly alert?: boolean
  readonly title?: string | undefined
}

export function finalMarkdownLabels(t: TranslateNS<'deepResearchPack'>) {
  return {
    code: {
      copyLabel: t('copy'),
      copiedLabel: t('copied'),
      toolbarLabels: {
        codeLabel: t('codeLabel'),
        wrapLabel: t('wrapLabel'),
        unwrapLabel: t('unwrapLabel'),
      },
    },
    footnotes: t('footnotes'),
  }
}

export function FinalStatusBanners(props: {
  readonly bars: readonly FinalBarItem[]
  readonly endorsement: AuditEndorsementSummary | null
  readonly reviewVerdict?: ReviewVerdict | undefined
  readonly showJumpRisk: boolean
  readonly onReload: () => void
  readonly onJumpRisk: () => void
  readonly t: TranslateNS<'deepResearchPack'>
}): ReactNode {
  const { bars, endorsement, reviewVerdict, showJumpRisk, onReload, onJumpRisk, t } = props
  const mutedEndorsement = reviewVerdict === 'unconfirmed' || reviewVerdict === 'conflict' || reviewVerdict === 'fail'
  return (
    <>
      {bars.map(bar => (
        <div key={bar.key} className={css.bar} role={bar.alert ? 'alert' : undefined} title={bar.title}>
          <span className={css.barText}>{bar.text}</span>
          <button type="button" className={css.linkButton} onClick={onReload}>{bar.btn}</button>
        </div>
      ))}

      {endorsement !== null && (
        <div
          className={mutedEndorsement ? css.endorsementStripMuted : css.endorsementStrip}
          data-testid="final-endorsement-strip"
          data-endorsement-muted={mutedEndorsement ? 'true' : undefined}
        >
          <span className={css.endorsementText}>
            {mutedEndorsement
              ? t('finalClaimsProgressUnconfirmed', { supported: String(endorsement.supported), total: String(endorsement.total) })
              : (
                <>
                  {t('finalEndorsementBar', { supported: String(endorsement.supported), total: String(endorsement.total) })}
                  {endorsement.risk > 0 ? t('finalEndorsementRiskNote', { risk: String(endorsement.risk) }) : ''}
                </>
              )}
          </span>
          {showJumpRisk && (
            <button type="button" className={css.linkButton} data-testid="final-endorsement-jump-risk" onClick={onJumpRisk}>
              {t('finalEndorsementJumpRisk')}
            </button>
          )}
        </div>
      )}
    </>
  )
}
