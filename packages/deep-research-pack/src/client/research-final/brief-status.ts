/**
 * brief-status.ts —— 终稿简报失败态分类、TOC 显示判定与主稿+简报联合版本探测辅助。
 *
 * 从 `ResearchFinalTab.tsx` 拆出，保持主视图在 500 行预算内，并用完备 `switch` 覆盖 `ArtifactState`。
 */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { parseBriefDocument, type BriefDocument } from '../../lib/run/brief-schema.ts'
import {
  assertNever,
  readArtifact,
  readStateOf,
  type ArtifactState,
  openRun,
  type RunSource,
  FINAL_LEDGER_DIR,
  FINAL_NAME,
  FINAL_REVIEW_NAME,
  briefTargetOf,
  finalTargetOf,
  finalVersionOf,
  finalViewOf,
  watchTargetOf,
  type FinalReadPlan,
} from '../../lib/run/bundle.ts'
import { extractTocHeadings } from '../../lib/run/evidence-preview.ts'
import { joinClaimsVerdicts, readClaimsAndVerdicts, type ClaimsAuditSummary } from '../../lib/run/claims-verdicts.ts'
import {
  parseReadinessDeclaration,
  resolveReadinessWithFinalBinding,
  reviewVerdictOf,
  type ReviewVerdict,
} from '../../lib/review/review-readiness.ts'
import { latestRunVersion } from '../../lib/run/client-run.ts'
import type { DeepResearchPackLocaleKey } from '../locales.ts'
import type { FinalToolbarView } from './internal/FinalToolbar.tsx'
import { finalViewSetSignatureOf, htmlViewNamesOf, htmlViewNameForVersion } from './html-views.ts'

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
      return assertNever(state)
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

/** 根据目标版本号推导预期 brief 路径，挂载时即使 brief 尚未生成也可纳入版本监控（BUG-563）。 */
function expectedBriefNameOf(version: number | null): string {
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
  const isAborted = (): boolean => signal.aborted
  const main = await source.version(`${dir}/${primaryName}`, { signal })
  if (isAborted() || !main.ok) return null
  if (briefName === null || briefName === primaryName) return main.value
  const briefVer = await source.version(`${dir}/${briefName}`, { signal })
  if (isAborted()) return null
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
  /** V6.1：内容修订时列出变化文件名（封顶 2 + 计数）；空 = 回落旧文案。 */
  readonly staleFiles?: readonly string[]
  readonly t: TranslateNS<'deepResearchPack'>
}): readonly FinalBannerBar[] {
  const { stale, noticeKey, briefState, briefName, reviewNoticeKey, reviewDetail, staleFiles, t } = input
  const briefNoticeKey = briefNoticeKeyOf(briefState)
  const bars: FinalBannerBar[] = []
  if (stale) {
    bars.push({
      key: 'stale',
      text: staleFiles !== undefined && staleFiles.length > 0
        ? t('finalStaleFiles', { files: staleFiles.join('、') })
        : t('finalUpdated'),
      btn: t('finalReload'),
    })
  }
  if (noticeKey !== null) bars.push({ key: 'notice', text: t(noticeKey), btn: t('retry') })
  if (briefNoticeKey !== null) {
    bars.push({ key: 'brief-notice', text: t(briefNoticeKey, { name: briefName }), btn: t('retry'), alert: true })
  }
  if (reviewNoticeKey !== null) {
    bars.push({ key: 'review', text: t(reviewNoticeKey), btn: t('retry'), ...(reviewDetail !== null ? { title: reviewDetail } : {}) })
  }
  return bars
}

export type LoadedFinalBundleResult =
  | {
    readonly ok: false
    readonly failure: 'finalUnreadable' | 'finalReadFailed' | 'finalEmpty' | 'finalDirUnreadable'
    readonly availableVersions: readonly number[]
  }
  | {
    readonly ok: true
    readonly availableVersions: readonly number[]
    readonly dir: string
    readonly primaryName: string
    readonly watchBriefName: string
    readonly resolvedPath: string
    readonly bodyState: ArtifactState
    readonly readerState: ArtifactState
    readonly briefState: ArtifactState
    readonly text: string | null
    readonly draftText: string | null
    readonly readerText: string | null
    readonly briefDoc: BriefDocument | null
    readonly htmlViews: readonly string[]
    readonly viewSetSignature: string
    readonly htmlName: string | null
    readonly htmlState: ArtifactState
    readonly htmlText: string | null
    readonly claimsSummary: ClaimsAuditSummary
    readonly readerName: string | null
    readonly briefName: string | null
    readonly shownVersion: number | null
    readonly fallback: boolean
    readonly latest: number
    readonly nextView: FinalToolbarView
    readonly reviewVerdict: ReviewVerdict
    readonly reviewDetail: string | null
    readonly token: string | null
  }

/** 读取并折算终稿页签所需全套盘面工件，使主视图体留在文件预算内。 */
export async function loadFinalBundleArtifacts(input: {
  readonly runSource: RunSource
  readonly plan: FinalReadPlan
  readonly userSelectedView: boolean
  readonly currentView: FinalToolbarView
  readonly preferredHtmlName?: string | null | undefined
  readonly signal: AbortSignal
}): Promise<LoadedFinalBundleResult> {
  const { runSource, plan, userSelectedView, currentView, preferredHtmlName = null, signal } = input
  const opened = await openRun(runSource, plan.final, { signal })
  if (!opened.ok) {
    return { ok: false, failure: opened.reason === 'missing' ? 'finalUnreadable' : 'finalReadFailed', availableVersions: [] }
  }
  const viewIo = opened.value
  const listed = await viewIo.list(FINAL_LEDGER_DIR, { signal })
  if (readStateOf(listed) === 'unreadable') {
    return { ok: false, failure: 'finalDirUnreadable', availableVersions: [] }
  }
  const versionNames = listed.ok ? listed.value.filter(entry => entry.type === 'file').map(entry => entry.name) : []
  const availableVersions = [...new Set(versionNames.map(finalVersionOf).filter((v): v is number => v !== null))].sort((a, b) => a - b)
  const latest = latestRunVersion(versionNames)
  const target = finalTargetOf(plan, versionNames)
  if (target === null) return { ok: false, failure: 'finalUnreadable', availableVersions }
  const resolvedBriefName = briefTargetOf(target, versionNames)
  // V6.1：final/ 内任意 *.html = 一等视图载体（lead 手写的可视化成品），取版本序最新的读取
  const htmlViews = htmlViewNamesOf(versionNames)
  // BUG-886 / UI-04：用户显式选中且仍在盘的 HTML 优先；否则按当前 target.version 选 HTML（同版静态优先），无同版本回退最新。
  const selectedHtmlName = preferredHtmlName !== null && htmlViews.includes(preferredHtmlName)
    ? preferredHtmlName
    : htmlViewNameForVersion(versionNames, target.version)
  const latestHtmlPath = selectedHtmlName === null ? null : `${FINAL_LEDGER_DIR}/${selectedHtmlName}`
  const [bodyArt, draftArt, reviewArt, readinessArt, readerArt, briefArt, htmlArt, claimsTuple] = await Promise.all([
    readArtifact(viewIo, target.audit, { signal }),
    readArtifact(viewIo, FINAL_NAME, { signal }),
    readArtifact(viewIo, FINAL_REVIEW_NAME, { signal }),
    readArtifact(viewIo, 'review/readiness.json', { signal, decoder: (_raw, rawText) => parseReadinessDeclaration(rawText) }),
    target.reader === null ? Promise.resolve(null) : readArtifact(viewIo, target.reader, { signal }),
    resolvedBriefName === null
      ? Promise.resolve(null)
      : readArtifact(viewIo, resolvedBriefName, { signal, decoder: (_raw, rawText) => parseBriefDocument(rawText) }),
    latestHtmlPath === null ? Promise.resolve(null) : readArtifact(viewIo, latestHtmlPath, { signal }),
    readClaimsAndVerdicts(viewIo, signal),
  ])
  const readerState = readerArt?.state ?? 'absent'
  const initial = finalViewOf({ body: bodyArt.state, reader: readerState, requested: 'reader' })
  if (initial.failure !== null) {
    return {
      ok: false,
      failure: initial.failure === 'empty' ? 'finalEmpty' : initial.failure === 'missing' ? 'finalUnreadable' : 'finalReadFailed',
      availableVersions,
    }
  }
  const parsedBrief = briefArt?.state === 'ok' ? briefArt.value : null
  const briefState: ArtifactState = briefArt === null
    ? 'absent'
    : briefArt.state === 'ok' && parsedBrief === null ? 'invalid' : briefArt.state
  const nextView = resolveLoadedView(userSelectedView, currentView, parsedBrief)
  const watchBriefName = resolvedBriefName ?? expectedBriefNameOf(target.version)
  const effectiveView = nextView === 'claims' ? 'audit' : nextView
  const primaryName = watchTargetOf({
    view: effectiveView, body: bodyArt.state, reader: readerState, brief: briefState,
    audit: target.audit, readerName: target.reader, briefName: resolvedBriefName, htmlName: latestHtmlPath, draft: FINAL_NAME,
  })
  const readFinal = viewIo.readBytes
  const reviewReading = await resolveReadinessWithFinalBinding({
    reviewText: reviewArt.state === 'ok' ? reviewArt.text : null,
    declarationText: readinessArt.state === 'ok' ? readinessArt.text : null,
    declaration: readinessArt.state === 'ok' ? readinessArt.value : null,
    declarationState: readinessArt.state,
    declarationDetail: readinessArt.detail ?? null,
    hasReviewDir: viewIo.names.has('review'),
    readBundleBytes: readFinal === undefined ? undefined : relPath => readFinal(relPath, { signal }),
  })
  const token = await fetchWatchVersion(runSource, viewIo.dir, primaryName, watchBriefName, signal)
  return {
    ok: true,
    availableVersions,
    dir: viewIo.dir,
    primaryName,
    watchBriefName,
    resolvedPath: `${viewIo.dir}/${target.audit}`,
    bodyState: bodyArt.state,
    readerState,
    briefState,
    text: bodyArt.state === 'ok' ? bodyArt.text : null,
    draftText: draftArt.state === 'ok' ? draftArt.text : null,
    readerText: readerArt?.state === 'ok' ? readerArt.text : null,
    briefDoc: parsedBrief,
    htmlViews,
    viewSetSignature: finalViewSetSignatureOf(versionNames),
    htmlName: latestHtmlPath,
    htmlState: htmlArt?.state ?? 'absent',
    htmlText: htmlArt?.state === 'ok' ? htmlArt.text : null,
    claimsSummary: joinClaimsVerdicts(claimsTuple.claims, claimsTuple.verdicts),
    readerName: target.reader,
    briefName: resolvedBriefName,
    shownVersion: target.version,
    fallback: target.fallback,
    latest,
    nextView,
    reviewVerdict: reviewVerdictOf(reviewReading, { review: reviewArt.state, readiness: readinessArt.state }),
    reviewDetail: reviewReading.detail ?? null,
    token,
  }
}
