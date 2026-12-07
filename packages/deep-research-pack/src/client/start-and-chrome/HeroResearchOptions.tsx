/**
 * HeroResearchOptions.tsx —— 空白会话 Hero 控件行右侧单枚克制偏好入口（`conversation.hero.options`）。
 *
 * 面向非 AI 专家管理者做减法：把原先散落的「方法 / 视角 / 工作台」三枚工程胶囊收口为单枚
 * 「自动托管 · 偏好」原生 `<Menu>` 触发器——日常直接提问零配置负担，需要定制时一步直达。
 */
import { useState, type ReactNode } from 'react'
import {
  IconBrowseOutlineRegular,
  IconChevronDownOutlineRegular,
  IconInspectOutlineRegular,
  IconSkillOutlineRegular,
  IconSlidersTwoOutlineRegular,
  Menu,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { HubTab } from '../research-hub/ResearchHubPanel.tsx'
import css from './HeroResearchOptions.module.css'

export interface HeroResearchOptionsInjected {
  readonly openHubTab: (tab: HubTab) => void
}

export type HeroResearchOptionsProps =
  PropsRuntime<'conversation.hero.options'> & PropsLocale<'deepResearchPack'> & HeroResearchOptionsInjected

export function HeroResearchOptions({ openHubTab, t }: HeroResearchOptionsProps): ReactNode {
  const [open, setOpen] = useState(false)
  return (
    <div className={css.bar} data-testid="deep-research-hero-options">
      <Menu
        open={open}
        onClose={() => { setOpen(false) }}
        items={[
          { id: 'methods', label: t('heroOptionMethods'), icon: <IconSkillOutlineRegular size={14} /> },
          { id: 'lenses', label: t('heroOptionLenses'), icon: <IconInspectOutlineRegular size={14} /> },
          { id: 'runs', label: t('heroOptionHub'), icon: <IconBrowseOutlineRegular size={14} /> },
        ]}
        onSelect={(id) => {
          setOpen(false)
          if (id === 'methods' || id === 'lenses' || id === 'runs') openHubTab(id)
        }}
        align="end"
        dense
        portal
        anchor={(
          <button
            type="button"
            className={css.chip}
            data-testid="hero-opt-preferences"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => { setOpen(prev => !prev) }}
          >
            <IconSlidersTwoOutlineRegular size={13} />
            <span className={css.chipLabel}>{t('heroOptionAutoTrigger')}</span>
            <IconChevronDownOutlineRegular size={12} />
          </button>
        )}
      />
    </div>
  )
}
