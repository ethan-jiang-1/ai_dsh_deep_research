/**
 * ResearchGuideTab — 右栏官方空白引导页替代实现（`sidebar.right.tab.guide` chain 槽；V5.5 → 2026-12-31 方案 B）。
 *
 * 替代 DSH 默认多卡片指南针（含 `Files / 终端 / 插件管理` 等开发词汇）：
 * 按当前会话研究态势上下文感知呈现——
 *   - 已交付且终稿可用：直接提供「打开研究报告」主入口 + 「查看当前研究进度」次入口；
 *   - 已交付但终稿缺失：显性提示并回退到「查看当前研究进度」（不给打不开的终稿入口）；
 *   - 进行中 / 待确认（HITL）：撤掉“去左侧提问”说明书，展示当前状态与「查看当前研究进度」；
 *   - 全新空白 / 未绑定会话：展示三步研究节奏 + 「查看当前研究进度」；
 * 全态均保留 `guide-open-status` 与底部弱化的「底层研究文件」回退链（零自动抢跳、零关闭死循环）。
 */
import { useEffect, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  isProjectionReopened,
  selectSessionResearchProjection,
} from '../../../lib/events/research-projection.ts'
import { finalAddressOf } from '../../../lib/run/bundle.ts'
import { deliveredPathOf } from '../../contract/cross-panel-state.ts'
import {
  finalAvailabilityOf,
  useFinalAvailability,
  type FinalAvailabilityStore,
} from '../../contract/final-availability-store.ts'
import { DSH_FILES_TAB_KIND, RESEARCH_STATUS_TAB_KIND } from '../../contract/keys.ts'
import { openGuideReplacementResource, openGuideReplacementTab } from '../../contract/rightbar-nav.ts'
import { useObservedSessionId } from '../../contract/session-observation.ts'
import css from '../ResearchGuideTab.module.css'

export interface ResearchGuideTabInjected {
  readonly finalAvailability?: FinalAvailabilityStore | undefined
}

export type ResearchGuideTabProps =
  PropsRuntime<'sidebar.right.tab.guide'>
  & PropsLocale<'deepResearchPack'>
  & ResearchGuideTabInjected

type GuideMode = 'delivered' | 'final_missing' | 'hitl' | 'active' | 'idle'

function resolveGuideMode(
  proj: ReturnType<typeof selectSessionResearchProjection>,
  deliveredPath: string | null,
  finalMissing: boolean,
): GuideMode {
  if (proj === null || proj.phase === 'idle') return 'idle'
  if (proj.phase === 'hitl_pending') return 'hitl'
  if (deliveredPath !== null) {
    return finalMissing ? 'final_missing' : 'delivered'
  }
  return 'active'
}

/** 右栏研究引导页体（上下文感知替换 shipped 指南针；子智能体会话同源观测父 Lead）。 */
export function ResearchGuideTab({
  sessionId, useSession, useSessions, useTabInfo, t, finalAvailability,
}: ResearchGuideTabProps): ReactNode {
  const { tab } = useTabInfo()
  // BUG-653 同源契约：队员子会话观测其持久父 Lead 会话，避免只读子会话误落回空白三步教学卡。
  const observedSessionId = useObservedSessionId(useSession, sessionId) ?? sessionId
  const proj = useSessions(state => selectSessionResearchProjection(state, observedSessionId))
  const rawTitleValue = useSessions(state => state.byId[observedSessionId]?.title)
  const availabilityFacts = useFinalAvailability(finalAvailability)
  const deliveredPath = proj !== null && !isProjectionReopened(proj) ? deliveredPathOf(proj) : null

  useEffect(() => {
    if (finalAvailability === undefined || deliveredPath === null) return
    finalAvailability.ensure({ sessionId: observedSessionId, deliveredPath })
  }, [finalAvailability, observedSessionId, deliveredPath])

  const finalMissing = deliveredPath !== null
    && finalAvailabilityOf(availabilityFacts, observedSessionId, deliveredPath) === 'missing'
  const mode = resolveGuideMode(proj, deliveredPath, finalMissing)
  const rawTitle = typeof rawTitleValue === 'string' ? rawTitleValue.trim() : ''

  const eyebrow = mode === 'delivered'
    ? t('guideDeliveredEyebrow')
    : mode === 'final_missing'
      ? t('guideFinalMissingEyebrow')
      : mode === 'hitl'
        ? t('guideHitlEyebrow')
        : mode === 'active'
          ? t('guideActiveEyebrow')
          : t('guideEyebrow')

  const title = mode === 'delivered'
    ? (rawTitle !== '' ? rawTitle : t('guideDeliveredTitle'))
    : mode === 'final_missing'
      ? t('guideFinalMissingTitle')
      : mode === 'hitl'
        ? t('guideHitlTitle')
        : mode === 'active'
          ? (rawTitle !== '' ? rawTitle : t('guideActiveTitle'))
          : t('guideTitle')

  const subtitle = mode === 'delivered'
    ? t('guideDeliveredSubtitle')
    : mode === 'final_missing'
      ? t('guideFinalMissingSubtitle')
      : mode === 'hitl'
        ? t('guideHitlSubtitle')
        : mode === 'active'
          ? t('guideActiveSubtitle')
          : t('guideSubtitle')

  return (
    <section
      className={css.root}
      data-testid="deep-research-guide"
      data-guide-mode={mode}
      aria-label={title}
    >
      <div className={css.card}>
        <div className={css.eyebrow}>{eyebrow}</div>
        <h2 className={css.title}>{title}</h2>
        <p className={css.subtitle}>{subtitle}</p>

        {mode === 'idle' && (
          <ol className={css.steps}>
            <li className={css.step}>
              <div className={css.stepTitle}>{t('guideStep1Title')}</div>
              <div className={css.stepDesc}>{t('guideStep1Desc')}</div>
            </li>
            <li className={css.step}>
              <div className={css.stepTitle}>{t('guideStep2Title')}</div>
              <div className={css.stepDesc}>{t('guideStep2Desc')}</div>
            </li>
            <li className={css.step}>
              <div className={css.stepTitle}>{t('guideStep3Title')}</div>
              <div className={css.stepDesc}>{t('guideStep3Desc')}</div>
            </li>
          </ol>
        )}

        <div className={css.actions}>
          {mode === 'delivered' && deliveredPath !== null && (
            <Button
              variant="primary"
              size="sm"
              data-testid="guide-open-final"
              onClick={() => { openGuideReplacementResource(tab, finalAddressOf(observedSessionId, deliveredPath)) }}
            >
              {t('guideOpenFinal')}
            </Button>
          )}
          <Button
            variant={mode === 'delivered' ? 'outline' : 'primary'}
            size="sm"
            data-testid="guide-open-status"
            onClick={() => { openGuideReplacementTab(tab, RESEARCH_STATUS_TAB_KIND) }}
          >
            {t('guideOpenStatus')}
          </Button>
          <button
            type="button"
            className={css.filesLink}
            data-testid="guide-open-files"
            onClick={() => { openGuideReplacementTab(tab, DSH_FILES_TAB_KIND) }}
          >
            {t('guideOpenFiles')}
          </button>
        </div>
      </div>
    </section>
  )
}
