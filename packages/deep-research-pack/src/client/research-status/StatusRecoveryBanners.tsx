/**
 * StatusRecoveryBanners.tsx —— 「研究状态」顶部告警、Critic 严谨自愈安心卡与断流/停摆冷静双键自救条。
 *
 * 从 ResearchStatusTab 拆出，确保主组件精简且每类逆境均有明确确定性出口（D18 观察面绝不自动发送）。
 */
import type { ReactNode } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { countText } from '../../lib/shared/i18n.ts'
import type { CriticHealingState } from './status-state.ts'
import css from './status.module.css'

export interface StatusRecoveryBannersProps {
  readonly hitlPending: boolean
  readonly pendingLabel: string
  readonly pendingQuestions: number
  readonly isFullscreen: boolean
  readonly toggleFullscreen?: (() => void) | undefined
  readonly criticHealing: CriticHealingState
  readonly streamDead: boolean
  readonly stalledBanner: string | null
  readonly bundleReadFailed: boolean
  readonly retrying: boolean
  readonly retryLabel: string
  readonly retryFeedbackText: string | null
  readonly onRetry: () => void
  readonly onAskLead?: (() => void) | undefined
  /** BUG-772：交付记录在、盘上终稿文件已不在（已从成品书架降级）。 */
  readonly finalMissing?: boolean | undefined
  /** 终稿可用性「重新检查」（强制重探一次）。 */
  readonly onRecheckFinal?: (() => void) | undefined
  readonly t: TranslateNS<'deepResearchPack'>
}

export function StatusRecoveryBanners(props: StatusRecoveryBannersProps): ReactNode {
  const {
    hitlPending, pendingLabel, pendingQuestions, isFullscreen, toggleFullscreen,
    criticHealing, streamDead, stalledBanner, bundleReadFailed,
    retrying, retryLabel, retryFeedbackText, onRetry, onAskLead, finalMissing, onRecheckFinal, t,
  } = props
  const showCalmRecovery = (streamDead && !hitlPending) || stalledBanner !== null
  return (
    <>
      {hitlPending && (
        <div className={css.bannerWarn}>
          <span>{t('hitlBanner', {
            label: pendingLabel,
            count: pendingQuestions > 0 ? countText(t, pendingQuestions, 'questionCountOne', 'questionCountOther') : '',
          })}</span>
          {isFullscreen && toggleFullscreen !== undefined && (
            <button type="button" data-testid="status-hitl-back-to-chat" className={css.retryLink} onClick={toggleFullscreen}>
              {t('statusHitlBackToChat')}
            </button>
          )}
        </div>
      )}

      {finalMissing === true && (
        <div className={css.bannerWarn} data-testid="status-final-missing" role="status">
          <span>{t('statusFinalMissingBanner')}</span>
          {onRecheckFinal !== undefined && (
            <button type="button" data-testid="status-final-recheck" className={css.retryLink} onClick={onRecheckFinal}>
              {t('statusFinalMissingRecheck')}
            </button>
          )}
        </div>
      )}

      {criticHealing === 'healing' && !hitlPending && (
        <div className={css.healingCard} data-testid="status-critic-healing" role="status">
          <div className={css.healingHeader}>
            <Tag tone="warning">{t('statusCriticHealingTag')}</Tag>
          </div>
          <div className={css.healingBody}>{t('statusCriticHealingBody')}</div>
        </div>
      )}

      {showCalmRecovery && (
        <div className={css.bannerError} data-testid="status-calm-recovery" role="alert">
          {streamDead && !hitlPending && (
            <div className={css.recoveryHead}>{t('streamFailureBanner')}</div>
          )}
          {stalledBanner !== null && (
            <div className={css.recoveryHead}>{stalledBanner}</div>
          )}
          <div className={css.recoverySafeNote}>{t('statusRecoverySafeNote')}</div>
          <div className={css.recoveryActions}>
            <Button
              variant="outline"
              size="sm"
              data-testid="status-recovery-resync"
              disabled={retrying}
              onClick={onRetry}
            >
              {retrying ? retryLabel : t('statusRecoveryResync')}
            </Button>
            {onAskLead !== undefined && (
              <Button
                variant="ghost"
                size="sm"
                data-testid="status-recovery-ask-lead"
                onClick={onAskLead}
              >
                {t('statusRecoveryAskLead')}
              </Button>
            )}
          </div>
        </div>
      )}

      {bundleReadFailed && (
        <div className={`${css.bannerError} ${css.bannerErrorText}`}>
          {t('statusReadFailed')}
          <button type="button" disabled={retrying} onClick={onRetry} className={css.retryLink}>{retryLabel}</button>
          {retryFeedbackText !== null && <span className={css.retryFeedback} data-testid="status-retry-feedback">{retryFeedbackText}</span>}
        </div>
      )}
    </>
  )
}
