/**
 * 研究通道品牌（虎鲸 Orca）——注册进宿主 `sidebar.brand.mark` / `sidebar.brand.name`
 * 与 `conversation.hero.brand.mark` 三槽（kind: single / scope: root）。用户定调 2026-10-13：
 * 本通道品牌面 = 虎鲸（声呐"以耳成像" + 群体协作狩猎——"广听广察、群队协作"与研究通道的
 * 语义同构）。形状纪律：纯 currentColor 单路径剪影（随主题自动明暗），眼斑以 evenodd 挖空；
 * 钝圆头 + 高背鳍 + 双叶尾 + 后掠胸鳍在 24px 下仍可辨（2026-12 换形：旧版四块拼接过简）。
 */
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './BrandMark.module.css'

/** 虎鲸标的几何（viewBox 24；供 size 缩放；面朝右）。 */
export function OrcaMark({
  size = 24,
  className,
}: {
  readonly size?: number | undefined
  readonly className?: string | undefined
}): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className={className}>
      {/* 单体剪影 + 眼斑挖空（evenodd）：钝圆头、高背鳍、双叶尾、后掠胸鳍 */}
      <path
        fillRule="evenodd"
        d="M11.9 4.6 C11.8 4.7 11.4 4.5 11.3 4.8 C11.3 5.1 11.8 5.9 11.8 6.5 C11.9 7.2 11.9 8.1 11.8 8.5 C11.8 9 11.9 8.9 11.5 9.1 C11.2 9.3 10.1 9.6 9.5 9.8 C8.9 10.1 8.1 10.6 7.8 10.8 C7.5 11 7.9 10.9 7.7 11 C7.5 11.1 6.9 11.4 6.7 11.6 C6.5 11.8 6.5 12 6.4 12.1 C6.3 12.1 6.3 11.9 6.2 12.1 C6.1 12.2 5.8 12.6 5.7 12.8 C5.5 12.9 5.3 13 5.2 13.1 C5.1 13.2 5.1 13.4 5.1 13.5 C5 13.6 4.9 13.7 4.6 13.7 C4.4 13.7 4.1 13.5 3.7 13.5 C3.3 13.4 2.7 13.4 2.3 13.5 C1.9 13.6 1.4 13.9 1.2 14.1 C1 14.2 1 14.4 1.2 14.5 C1.4 14.7 2 14.7 2.2 14.9 C2.5 15.1 2.6 15.4 2.7 15.6 C2.9 15.7 3 15.8 3.1 15.8 C3.3 15.9 3.7 15.7 3.7 15.8 C3.8 16 3.6 16.4 3.6 16.8 C3.7 17.1 4.1 17.5 4.2 17.9 C4.4 18.4 4.2 19.1 4.3 19.2 C4.4 19.4 4.7 19.2 4.8 19 C5 18.8 5.3 18.3 5.5 17.9 C5.6 17.6 5.6 17.4 5.7 17 C5.7 16.6 5.5 15.8 5.7 15.5 C5.8 15.1 6.2 15 6.8 14.9 C7.3 14.8 8 14.8 8.9 15 C9.8 15.2 11.6 16 12.2 16.3 C12.7 16.5 12.1 16.4 12.4 16.5 C12.7 16.6 13.8 16.6 14 16.9 C14.2 17.2 13.6 18 13.5 18.4 C13.4 18.8 13.4 19 13.5 19.1 C13.5 19.3 13.5 19.3 13.7 19.4 C13.9 19.4 14.3 19.4 14.6 19.4 C14.9 19.3 15 19.3 15.3 19 C15.6 18.7 16.2 18.1 16.4 17.8 C16.6 17.6 16.2 17.4 16.6 17.4 C17 17.3 18.2 17.5 18.9 17.4 C19.7 17.3 20.6 17 21.1 16.8 C21.6 16.6 21.8 16.4 22.1 16.2 C22.4 15.9 22.7 15.6 22.8 15.2 C22.9 14.9 22.9 14.5 22.8 14.3 C22.7 14.1 22.5 14.1 22.4 13.8 C22.3 13.5 22.3 13 22 12.5 C21.7 12.1 21.3 11.4 20.8 11 C20.3 10.5 19.9 10.2 18.9 9.8 C18 9.5 16 9 15.3 8.8 C14.6 8.5 15.1 8.6 14.9 8.3 C14.7 8 14.4 7.3 14.3 7 C14.1 6.7 14 6.8 14 6.8 C13.9 6.7 14.2 6.8 14 6.5 C13.8 6.3 13.1 5.4 12.8 5.1 C12.4 4.8 12.1 4.7 11.9 4.6 C11.8 4.6 12.1 4.6 11.9 4.6 Z M18.1 11.8 C18.3 11.9 19.1 12.2 19.5 12.4 C19.8 12.6 20 12.9 20.2 13.2 C20.3 13.5 20.2 13.8 20.2 14 C20.1 14.2 20.1 14.2 19.8 14.3 C19.4 14.4 18.7 14.4 18.2 14.3 C17.8 14.2 17.2 13.8 16.9 13.5 C16.6 13.2 16.4 12.9 16.3 12.7 C16.2 12.5 16.2 12.4 16.3 12.2 C16.4 12.1 16.6 11.8 16.9 11.8 C17.2 11.7 17.9 11.8 18.1 11.8 C18.3 11.8 17.9 11.7 18.1 11.8 Z"
      />
    </svg>
  )
}

/** 品牌名（替换 fallback 的本地构建标签；owner share 为空——内容与宽度自持）。
 *  名字随 locale：zh `Orca 深度搜索` / en `Orca Deep Research`（字典 `brandName`）。 */
export function OrcaName(props: PropsLocale<'deepResearchPack'>): ReactNode {
  // 侧栏品牌槽是 24px 定高的单行（host `.brandName` = 18px/24px，无 nowrap）：长名（en
  // "Orca Deep Research"）会折成两行被裁掉。这里自持单行 + 17px + 省略号兜底窄侧栏。
  const name = props.t('brandName')
  return <span title={name} style={{ display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 17, letterSpacing: 0.01 }}>{name}</span>
}

/**
 * 空白会话 Hero 品牌组合（虎鲸标 + 双语主标题与徽标），配合 `styles.ts` 隐藏原生 `.titleGroup`。
 * 保留外层传入的 `className` 于 `<svg>` 上，使宿主的悬停游动动画只作用于虎鲸图标而非整行文字。
 */
export function OrcaHeroBrand(
  props: PropsLocale<'deepResearchPack'> & { readonly size?: number | undefined; readonly className?: string | undefined },
): ReactNode {
  const { t, size = 34, className } = props
  return (
    <span className={css.heroBrand} data-testid="deep-research-hero-brand">
      <OrcaMark size={size} className={className} />
      <span className={css.heroTitleGroup}>
        <span>{t('heroBrandTitle')}</span>
        <span className={css.heroBadge}>{t('heroBrandBadge')}</span>
      </span>
    </span>
  )
}
