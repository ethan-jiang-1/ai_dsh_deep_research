/**
 * brief-status.ts —— 终稿简报失败态分类、TOC 显示判定与主稿+简报联合版本探测辅助。
 *
 * 从 `ResearchFinalTab.tsx` 拆出，保持主视图在 500 行预算内，并用完备 `switch` 覆盖 `ArtifactState`。
 */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { BriefDocument } from '../../lib/run/brief-schema.ts'
import type { ArtifactState } from '../../lib/run/artifact-read.ts'
import { extractTocHeadings } from '../../lib/run/evidence-preview.ts'
import type { DeepResearchPackLocaleKey } from '../locales.ts'
import type { RunSource } from '../../lib/run/run-context.ts'
import type { FinalToolbarView } from './FinalToolbar.tsx'

function assertNeverState(value: never): never {
  throw new Error(`Unhandled ArtifactState: ${String(value)}`)
}

/** `brief-v1.json` 异常降级条的提示键（`empty` / `invalid` / `unreadable` 显式告知，不静默回退）。 */
export function briefNoticeKeyOf(
  state: ArtifactState,
): 'finalBriefEmptyFallback' | 'finalBriefInvalidFallback' | 'finalBriefReadFailedFallback' | null {
  switch (state) {
    case 'absent':
    case 'ok':
      return null
    case 'empty':
      return 'finalBriefEmptyFallback'
    case 'invalid':
      return 'finalBriefInvalidFallback'
    case 'unreadable':
      return 'finalBriefReadFailedFallback'
    default:
      return assertNeverState(state)
  }
}

/** 仅当不处于简报卡片流且正文章节数 ≥ 2 时渲染 Studio 左侧 Sticky 大纲。 */
export function shouldShowStudioToc(showingBrief: boolean, markdown: string): boolean {
  return !showingBrief && extractTocHeadings(markdown).length >= 2
}

/** 解析加载后的有效视图：若简报已失效/清空且当前停在 brief，自动切出到读者版（读者版缺/空由 finalViewOf 回落审计并保留提示横幅）。 */
export function resolveLoadedView(
  userSelected: boolean,
  currentView: FinalToolbarView,
  parsedBrief: BriefDocument | null,
): FinalToolbarView {
  const base: FinalToolbarView = userSelected
    ? currentView
    : (parsedBrief !== null ? 'brief' : 'reader')
  return base === 'brief' && parsedBrief === null ? 'reader' : base
}

/** 仅当文档身份（sessionId:address）真正变更时才复位视图选择；切换版本号不丢用户视图（BUG-717）。 */
export function shouldResetFinalViewOnReload(
  prevDocIdentity: string | null,
  nextDocIdentity: string,
): boolean {
  return prevDocIdentity !== nextDocIdentity
}

/** 根据目标版本号推导预期 brief 路径，挂载时即使 brief 尚未生成也可纳入版本监控（BUG-563）。 */
export function expectedBriefNameOf(version: number | null): string {
  return version !== null ? `final/brief-v${String(version)}.json` : 'final/brief.json'
}

/** 联合探测主视图文件与 brief 文件版本，任一变化即触发 stale / 重载。 */
export async function fetchWatchVersion(
  source: RunSource,
  dir: string,
  primaryName: string,
  briefName: string | null,
  signal: AbortSignal,
): Promise<string | null> {
  const main = await source.version(`${dir}/${primaryName}`, { signal })
  if (signal.aborted || !main.ok) return null
  if (briefName === null || briefName === primaryName) return main.value
  const briefVer = await source.version(`${dir}/${briefName}`, { signal })
  if (signal.aborted) return null
  return `${main.value}|${briefVer.ok ? briefVer.value : 'missing'}`
}

export interface FinalBannerBar {
  readonly key: string
  readonly text: string
  readonly btn: string
  readonly title?: string
  readonly alert?: boolean
}

export function buildFinalBars(input: {
  readonly stale: boolean
  readonly noticeKey: DeepResearchPackLocaleKey | null
  readonly briefState: ArtifactState
  readonly briefName: string
  readonly reviewNoticeKey: DeepResearchPackLocaleKey | null
  readonly reviewDetail: string | null
  readonly t: TranslateNS<'deepResearchPack'>
}): readonly FinalBannerBar[] {
  const { stale, noticeKey, briefState, briefName, reviewNoticeKey, reviewDetail, t } = input
  const briefNoticeKey = briefNoticeKeyOf(briefState)
  const bars: FinalBannerBar[] = []
  if (stale) bars.push({ key: 'stale', text: t('finalUpdated'), btn: t('finalReload') })
  if (noticeKey !== null) bars.push({ key: 'notice', text: t(noticeKey), btn: t('retry') })
  if (briefNoticeKey !== null) {
    bars.push({ key: 'brief-notice', text: t(briefNoticeKey, { name: briefName }), btn: t('retry'), alert: true })
  }
  if (reviewNoticeKey !== null) {
    bars.push({ key: 'review', text: t(reviewNoticeKey), btn: t('retry'), ...(reviewDetail !== null ? { title: reviewDetail } : {}) })
  }
  return bars
}
