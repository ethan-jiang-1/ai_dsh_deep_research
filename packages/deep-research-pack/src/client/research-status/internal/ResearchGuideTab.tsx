/**
 * ResearchGuideTab — 右栏官方空白引导页替代实现（`sidebar.right.tab.guide` chain 槽；V5.5）。
 *
 * 替代 DSH 默认多卡片指南针（含 `Files / 终端 / 插件管理` 等开发词汇）：
 * 用克制的三步研究节奏承接用户，并提供一步打开「研究状态」的主入口，以及底部弱化的「底层研究文件」回退链。
 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { DSH_FILES_TAB_KIND, RESEARCH_STATUS_TAB_KIND } from '../../contract/keys.ts'
import { openGuideReplacementTab } from '../../contract/rightbar-nav.ts'
import css from '../ResearchGuideTab.module.css'

export type ResearchGuideTabProps =
  PropsRuntime<'sidebar.right.tab.guide'>
  & PropsLocale<'deepResearchPack'>

/** 右栏研究引导页体（替换 shipped 指南针）。 */
export function ResearchGuideTab({ useTabInfo, t }: ResearchGuideTabProps): ReactNode {
  const { tab } = useTabInfo()
  return (
    <section className={css.root} data-testid="deep-research-guide" aria-label={t('guideTitle')}>
      <div className={css.card}>
        <div className={css.eyebrow}>{t('guideEyebrow')}</div>
        <h2 className={css.title}>{t('guideTitle')}</h2>
        <p className={css.subtitle}>{t('guideSubtitle')}</p>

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

        <div className={css.actions}>
          <Button
            variant="primary"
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
