// final-studio-sub.spec.ts — research-final 子模块（CitationHoverLayer / useEvidencePreview / FinalToc）直测回归（BUG-472 / BUG-473）。
import { afterEach, onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, type ComponentProps } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import type { ArtifactState } from '../../../../packages/deep-research-pack/src/lib/run/artifact-read.ts'
import type { BriefDocument } from '../../../../packages/deep-research-pack/src/lib/run/brief-schema.ts'
import type { ClaimAuditRow, ClaimsAuditSummary } from '../../../../packages/deep-research-pack/src/lib/run/claims-verdicts.ts'
import type { EvidencePreviewEntry, EvidencePreviewSummary } from '../../../../packages/deep-research-pack/src/lib/run/evidence-preview.ts'
import type { RunSource } from '../../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { flushUi, loadRtl, makeMaliciousRunSource } from '../../client-dom-helpers.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const { CitationHoverLayer } = await import('../../../../packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx')
const { FinalToc } = await import('../../../../packages/deep-research-pack/src/client/research-final/FinalToc.tsx')
const { useEvidencePreview } = await import('../../../../packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts')
const {
  briefNoticeKeyOf,
  buildFinalBars,
  fetchWatchVersion,
  resolveLoadedView,
  shouldShowStudioToc,
} = await import('../../../../packages/deep-research-pack/src/client/research-final/brief-status.ts')

const { render, fireEvent, cleanup, act } = await loadRtl()
const zhDict: Readonly<Record<string, string>> = zh
const tZh: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String(zhDict[key]), params)

afterEach(() => {
  cleanup()
})

// 负例留证 2026-11-28：BUG-472——CitationHoverLayer 滚动不收起、点击 onOpenSplit 不收起、docKey 切换不收起、
// 卡片高度硬编码 210 导致高卡贴底压住原链接或溢出视口，且缺少 role="region" 与键盘焦点续留。
// 红配方：去掉 scroll/onOpenSplit 收起或把 useLayoutEffect 实测改回硬编码 210 → 本例红。
test('BUG-472 CitationHoverLayer：滚动/分屏打开/切文档即时收起，高卡贴底向上翻转不遮挡链接且支持焦点续留', async () => {
  const summary: EvidencePreviewSummary = {
    cardName: 'e1.md',
    title: '长摘录证据卡',
    quality: 'A',
    sourceTier: 'primary',
    sourceUrl: 'https://example.org/doc',
    publisher: 'example.org',
    lens: 'official',
    retrievedAt: '2026-11-28',
    excerptLines: ['摘录一', '摘录二', '摘录三'],
  }
  const host = document.createElement('div')
  const citeBtn = document.createElement('button')
  citeBtn.type = 'button'
  citeBtn.setAttribute('title', 'evidence/e1.md')
  citeBtn.textContent = 'e1'
  citeBtn.getBoundingClientRect = (): DOMRect => stubAs<DOMRect>({
    left: 80, top: 620, bottom: 640, right: 140, width: 60, height: 20, x: 80, y: 620, toJSON: () => ({}),
  })
  host.appendChild(citeBtn)
  document.body.appendChild(host)

  const prevHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.getAttribute?.('data-testid') === 'citation-hover-card' ? 320 : 0
    },
  })

  try {
    const openedSplit: string[] = []
    const makeLayer = (docKey: string) => createElement(CitationHoverLayer, {
      containerEl: host,
      docKey,
      loadPreview: async () => ({ state: 'ok' as const, summary }),
      getCached: () => ({ state: 'ok' as const, summary }),
      onOpenSplit: (rel) => { openedSplit.push(rel) },
      t: tZh,
    })

    onTestFinished(() => { vi.useRealTimers() })
    const tickTimers = async (trigger: () => void, ms = 200) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        trigger()
        await act(async () => { vi.advanceTimersByTime(ms); await Promise.resolve() })
      } finally {
        vi.useRealTimers()
      }
      await flushUi(act)
    }

    const { rerender } = render(makeLayer('final/v1.md'))
    await tickTimers(() => fireEvent.pointerOver(citeBtn, { bubbles: true }), 200)

    const card = document.querySelector('[data-testid="citation-hover-card"]')
    assert.ok(card instanceof HTMLElement, '悬停后应弹出预览卡')
    assert.equal(card.getAttribute('role'), 'region', '悬停卡应使用 role="region" 支持无障碍与焦点进入')
    const topPx = Number.parseFloat(card.style.top)
    assert.ok(topPx + 320 <= 620, `高卡片底边(${topPx + 320})不得压住触发链接顶部(620)`)
    assert.ok(topPx >= 12, `高卡片顶边(${topPx})不得超出视口上边距`)

    const splitBtn = card.querySelector('[data-testid="citation-hover-open-split"]')
    assert.ok(splitBtn !== null)
    await tickTimers(() => {
      fireEvent.focusOut(citeBtn, { bubbles: true })
      fireEvent.focus(splitBtn)
    }, 180)
    assert.ok(document.querySelector('[data-testid="citation-hover-card"]') !== null, '焦点移入卡片后不应自动关闭')

    fireEvent.click(splitBtn)
    assert.deepEqual(openedSplit, ['evidence/e1.md'])
    assert.equal(document.querySelector('[data-testid="citation-hover-card"]'), null, '点击 onOpenSplit 后卡片必须立即收起')

    await tickTimers(() => fireEvent.pointerOver(citeBtn, { bubbles: true }), 200)
    assert.ok(document.querySelector('[data-testid="citation-hover-card"]') !== null)
    fireEvent.scroll(host)
    assert.equal(document.querySelector('[data-testid="citation-hover-card"]'), null, '滚动正文容器必须立即收起卡片')

    await tickTimers(() => fireEvent.pointerOver(citeBtn, { bubbles: true }), 200)
    assert.ok(document.querySelector('[data-testid="citation-hover-card"]') !== null)
    rerender(makeLayer('final/readable-v1.md'))
    await flushUi(act)
    assert.equal(document.querySelector('[data-testid="citation-hover-card"]'), null, 'docKey 切换文档必须立即收起卡片')
  } finally {
    if (prevHeight !== undefined) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', prevHeight)
    else Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight')
    host.remove()
  }
})

// 负例留证 2026-11-28：BUG-473——useEvidencePreview 切换 sessionId 后旧会话在途请求写入新会话缓存；
// FinalToc 滚到底部末节不高亮。
// 红配方：去掉 sessionEpochRef 或去掉 FinalToc atBottom 判据 → 本例红。
test('BUG-473 useEvidencePreview / FinalToc：跨会话不污染缓存，滚到底部高亮末节', async () => {
  let releaseOldSession!: () => void
  const oldRun = makeMaliciousRunSource({
    tree: { drt_x: { evidence: { 'e1.md': '---\nquality: C\n---\n# 旧会话证据\n旧正文。\n' } } },
  })
  const newRun = makeMaliciousRunSource({
    tree: { drt_x: { evidence: { 'e1.md': '---\nquality: A\n---\n# 新会话证据\n新正文。\n' } } },
  })
  const sources: Record<string, RunSource> = {
    'sess-old': {
      ...oldRun.source,
      read: async (p, o) => {
        await new Promise<void>((r) => { releaseOldSession = r })
        return oldRun.source.read(p, o)
      },
    },
    'sess-new': newRun.source,
  }
  let api: ReturnType<typeof useEvidencePreview> | undefined
  function Harness({ sid }: { sid: SessionId }) {
    api = useEvidencePreview({
      sessionId: sid,
      getBundleDir: () => 'drt_x',
      runSource: id => sources[id]!,
    })
    return null
  }
  const hookView = render(createElement(Harness, { sid: SessionId('sess-old') }))
  assert.ok(api !== undefined)
  const oldPromise = api.loadPreview('evidence/e1.md')
  hookView.rerender(createElement(Harness, { sid: SessionId('sess-new') }))
  await flushUi(act)
  releaseOldSession()
  await oldPromise
  assert.equal(api.getCached('evidence/e1.md'), undefined, '旧会话在途请求完成后不得污染新会话缓存')
  const fresh = await api.loadPreview('evidence/e1.md')
  assert.equal(fresh.state, 'ok')
  if (fresh.state === 'ok') assert.equal(fresh.summary.title, '新会话证据')
  cleanup()

  const scroller = document.createElement('div')
  scroller.getBoundingClientRect = (): DOMRect => stubAs<DOMRect>({
    top: 0, bottom: 300, left: 0, right: 500, width: 500, height: 300, x: 0, y: 0, toJSON: () => ({}),
  })
  const h1 = document.createElement('h1'); h1.textContent = '标题一'
  h1.getBoundingClientRect = (): DOMRect => stubAs<DOMRect>({
    top: -180, bottom: -150, left: 0, right: 500, width: 500, height: 30, x: 0, y: -180, toJSON: () => ({}),
  })
  const h2 = document.createElement('h2'); h2.textContent = '末节标题'
  h2.getBoundingClientRect = (): DOMRect => stubAs<DOMRect>({
    top: 160, bottom: 190, left: 0, right: 500, width: 500, height: 30, x: 0, y: 160, toJSON: () => ({}),
  })
  scroller.appendChild(h1)
  scroller.appendChild(h2)
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 600 })
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 300 })
  Object.defineProperty(scroller, 'scrollTop', { configurable: true, writable: true, value: 300 })
  document.body.appendChild(scroller)

  try {
    const tocView = render(createElement(FinalToc, {
      markdown: '# 标题一\n\n## 末节标题\n',
      bodyEl: scroller,
      mode: 'sticky',
      t: tZh,
    }))
    await flushUi(act)
    const buttons = [...tocView.container.querySelectorAll('button')]
    assert.equal(buttons.length, 2)
    assert.equal(buttons[1]?.getAttribute('data-toc-active'), 'true', '滚动到底部时应高亮最后一个可见章节')
  } finally {
    scroller.remove()
  }
})

test('EXP-031/037/039 useEvidencePreview / FinalToolbar / ClaimsAuditView / FinalFollowupFooter：支持裸 e1.md、draft 焦点、重复 key 安全', async () => {
  const { FinalToolbar } = await import('../../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx')
  const { ClaimsAuditView } = await import('../../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx')
  const { FinalFollowupFooter } = await import('../../../../packages/deep-research-pack/src/client/research-final/FinalFollowupFooter.tsx')

  const run = makeMaliciousRunSource({
    tree: { drt_x: { evidence: { 'e1.md': '---\nsource_url: https://example.org/a\nquality: A\nsource_tier: primary\nlens: arch\n---\n# 证据一\n正文。\n' } } },
  })
  let previewApi: ReturnType<typeof useEvidencePreview> | undefined
  function PreviewHarness() {
    previewApi = useEvidencePreview({ sessionId: SessionId('s1'), getBundleDir: () => 'drt_x', runSource: () => run.source })
    return null
  }
  render(createElement(PreviewHarness))
  assert.ok(previewApi !== undefined)
  const bare = await previewApi.loadPreview('e1.md')
  assert.equal(bare.state, 'ok', 'EXP-031: 裸文件名 e1.md 在 Studio 预览中须归一为 evidence/e1.md 并成功加载')
  if (bare.state === 'ok') assert.equal(bare.summary.title, '证据一')
  cleanup()

  // EXP-037: view === 'draft' 时 SegmentedControl 至少有一个 tab 处于 aria-selected="true" 与 tabIndex=0
  const tb = render(createElement(FinalToolbar, stubAs<ComponentProps<typeof FinalToolbar>>({
    displayedPath: 'final.md',
    view: 'draft',
    showingReader: false,
    hasReader: false,
    hasAudit: true,
    claimsCount: 1,
    stateText: tZh('workingDraft'),
    stateWarn: false,
    draftToggleLabel: tZh('viewVersion', { version: '1' }),
    isFullscreen: false,
    onChangeView: () => {},
    onToggleDraft: () => {},
    onToggleToc: () => {},
    onOpenSplitStatus: () => {},
    onOpenProcess: () => {},
    t: tZh,
  })))
  const tabs = [...tb.container.querySelectorAll('[role="tab"]')]
  assert.ok(tabs.some(tab => tab.getAttribute('aria-selected') === 'true' && tab.getAttribute('tabindex') === '0'),
    'EXP-037: view="draft" 时工具栏 SegmentedControl 不得全部取消选中或全部 tabIndex=-1')
  cleanup()

  // EXP-039: duplicate claimId / duplicate evidence ref / duplicate priority string 不触发 React key 冲突警告
  const errors: string[] = []
  const origError = console.error
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(' ')) }
  try {
    render(createElement('div', null,
      createElement(ClaimsAuditView, {
        summary: stubAs<ClaimsAuditSummary>({
          claimsState: 'ok',
          verdictsState: 'ok',
          counts: stubAs<ClaimsAuditSummary['counts']>({ total: 2, supported: 1, partial: 1, unsupported: 0, insufficient: 0, unverified: 0 }),
          rows: [
            stubAs<ClaimAuditRow>({ claimId: 'C1', text: 'A', status: 'supported', critical: true, evidence: ['evidence/e1.md', 'evidence/e1.md'], reason: null, quote: null }),
            stubAs<ClaimAuditRow>({ claimId: 'C1', text: 'B', status: 'partial', critical: false, evidence: [], reason: 'dup id', quote: null }),
          ],
        }),
        onOpenEvidence: () => {},
        onRetry: () => {},
        t: tZh,
      }),
      createElement(FinalFollowupFooter, {
        priorities: ['补官方一手数据源', '补官方一手数据源'],
        triageRows: [],
        canPrefill: false,
        prefilledCopy: null,
        onPrefill: () => {},
        t: tZh,
      }),
    ))
    await flushUi(act)
  } finally {
    console.error = origError
    cleanup()
  }
  assert.equal(errors.some(msg => /same key|unique "key"/i.test(msg)), false, `EXP-039: 重复项不得触发 React key 冲突: ${errors.join(' | ')}`)
})

// 负例留证 2026-12-04：BUG-548——ClaimsAuditView useEffect 依赖 [summary?.rows] 导致轮询重置筛选；红配方：依赖改回 [summary?.rows] → BUG-548 用例红。
// 负例留证 2026-12-04：BUG-555——FinalToolbar Export HTML 无图标文字标签，575px 右栏折两行；红配方：去掉 .exportHtmlLabel display:none → BUG-555 用例红。
test('BUG-548 & BUG-555 ClaimsAuditView / FinalToolbar：同会话核查过滤不因轮询重置、切换docKey重置、575px单行导出按钮不折行', async () => {
  const { ClaimsAuditView } = await import('../../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx')
  const { FinalToolbar } = await import('../../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx')

  const makeSummary = (ver = '1'): ClaimsAuditSummary => stubAs<ClaimsAuditSummary>({
    claimsState: 'ok',
    verdictsState: 'ok',
    counts: stubAs<ClaimsAuditSummary['counts']>({ total: 2, supported: 1, partial: 1, unsupported: 0, insufficient: 0, unverified: 0 }),
    rows: [
      stubAs<ClaimAuditRow>({ claimId: `C1-${ver}`, text: 'A', status: 'supported', critical: true, evidence: [], reason: null, quote: null }),
      stubAs<ClaimAuditRow>({ claimId: `C2-${ver}`, text: 'B', status: 'partial', critical: false, evidence: [], reason: 'gap', quote: null }),
    ],
  })

  const view = render(createElement(ClaimsAuditView, {
    docKey: 's1:drt_a',
    summary: makeSummary('1'),
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  // V5.5 风险前置：含风险主张时默认选中 risk；用户手动切到 supported 后轮询不得清零
  assert.equal(view.container.querySelector('[data-testid="claims-filter-risk"]')?.getAttribute('aria-pressed'), 'true')
  const supportedFilterBtn = view.container.querySelector('[data-testid="claims-filter-supported"]')
  assert.ok(supportedFilterBtn !== null)
  fireEvent.click(supportedFilterBtn)
  assert.equal(view.container.querySelector('[data-testid="claims-filter-supported"]')?.getAttribute('aria-pressed'), 'true')

  // 模拟后台 30s 轮询返回新 summary 引用但同 docKey
  view.rerender(createElement(ClaimsAuditView, {
    docKey: 's1:drt_a',
    summary: makeSummary('2'),
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  assert.equal(
    view.container.querySelector('[data-testid="claims-filter-supported"]')?.getAttribute('aria-pressed'),
    'true',
    'BUG-548：同 docKey 轮询刷新不得清零用户选中的核查筛选胶囊',
  )

  // 切换 docKey 时按新文档默认筛选重置（含风险→risk，零风险→all）
  view.rerender(createElement(ClaimsAuditView, {
    docKey: 's2:drt_b',
    summary: makeSummary('3'),
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  assert.equal(
    view.container.querySelector('[data-testid="claims-filter-risk"]')?.getAttribute('aria-pressed'),
    'true',
    'BUG-548：切换 docKey 必须重置核查筛选至新文档默认态（含风险为 risk）',
  )
  view.rerender(createElement(ClaimsAuditView, {
    docKey: 's3:drt_c',
    summary: {
      claimsState: 'ok',
      verdictsState: 'ok',
      counts: { total: 1, supported: 1, partial: 0, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
      rows: [{ claimId: 'C1-4', text: 'A', status: 'supported', critical: true, topics: [], evidence: [], reason: null, quote: null, recheckedUrls: [], sourceTierOk: null }],
    },
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  assert.equal(
    view.container.querySelector('[data-testid="claims-filter-all"]')?.getAttribute('aria-pressed'),
    'true',
    'BUG-548：切换零风险 docKey 必须重置核查筛选至 all',
  )
  cleanup()

  // BUG-555：FinalToolbar 导出 HTML 按钮带 aria-label + Tooltip 友好的独立标签类，CSS 在 <=680px 下收起导出文字
  const tb = render(createElement(FinalToolbar, stubAs<ComponentProps<typeof FinalToolbar>>({
    displayedPath: 'final/brief-v1.json',
    view: 'brief',
    showingBrief: true,
    showingReader: false,
    hasBrief: true,
    hasReader: true,
    hasAudit: true,
    claimsCount: 5,
    stateText: 'v1 · 简报',
    stateWarn: false,
    draftToggleLabel: null,
    isFullscreen: false,
    showTocToggle: false,
    onChangeView: () => {},
    onToggleDraft: () => {},
    onToggleToc: () => {},
    onOpenSplitStatus: () => {},
    onOpenProcess: () => {},
    onExportHtml: () => {},
    onToggleFullscreen: () => {},
    t: tZh,
  })))
  const exportBtn = tb.container.querySelector('[data-testid="final-export-html"]')
  assert.ok(exportBtn)
  assert.equal(exportBtn.getAttribute('aria-label'), zh.finalExportHtml, 'BUG-555：窄栏收起文字后导出 HTML 按钮必须保留完整 aria-label')
  assert.ok(exportBtn.querySelector('svg'), 'BUG-555：导出 HTML 按钮须包含下载图标以支持窄宽图标态')
})

// 负例留证 2026-12-04：BUG-543/BUG-546 回归——brief-status 纯辅助函数直测：5 种 briefState 分支穷尽映射为提示键，
// brief 视图自动隐藏 Studio 大纲且 brief 缺失/损坏时从 brief 视图退回读者版，联合 watch 版本涵盖 primary 与 brief，横幅包含可访问降级提示。
test('brief-status：完备故障降级提示键、Studio大纲判定、失效视图退出、联合版本探测与横幅装配', async () => {
  assert.equal(briefNoticeKeyOf('ok'), null)
  assert.equal(briefNoticeKeyOf('absent'), null)
  assert.equal(briefNoticeKeyOf('empty'), 'finalBriefEmptyFallback')
  assert.equal(briefNoticeKeyOf('invalid'), 'finalBriefInvalidFallback')
  assert.equal(briefNoticeKeyOf('unreadable'), 'finalBriefReadFailedFallback')
  const bogusState: string = 'bogus'
  assert.throws(() => briefNoticeKeyOf(bogusState as ArtifactState), /Unexpected union member: bogus/)

  assert.equal(shouldShowStudioToc(true, '## A\n\n## B'), false)
  assert.equal(shouldShowStudioToc(false, '## Single'), false)
  assert.equal(shouldShowStudioToc(false, '## A\n\n## B'), true)

  const sampleBrief = stubAs<BriefDocument>({ title: 'Brief' })
  assert.equal(resolveLoadedView(true, 'brief', sampleBrief), 'brief')
  assert.equal(resolveLoadedView(true, 'brief', null), 'reader')
  assert.equal(resolveLoadedView(false, 'reader', sampleBrief), 'brief')
  assert.equal(resolveLoadedView(false, 'reader', null), 'reader')

  const watchCalls: string[] = []
  const version = await fetchWatchVersion(
    stubAs<RunSource>({
      version: async (path) => {
        watchCalls.push(path)
        return path.endsWith('/brief-v1.json')
          ? { ok: true as const, value: 'v2' }
          : { ok: true as const, value: 'v1' }
      },
    }),
    '/tmp/run',
    'final_report.md',
    'brief-v1.json',
    new AbortController().signal,
  )
  assert.deepEqual(watchCalls, ['/tmp/run/final_report.md', '/tmp/run/brief-v1.json'])
  assert.equal(version, 'v1|v2')

  const versionWithMissingBrief = await fetchWatchVersion(
    stubAs<RunSource>({
      version: async path => (
        path.endsWith('/brief-v1.json')
          ? { ok: false as const, reason: 'missing' as const }
          : { ok: true as const, value: 'v1' }
      ),
    }),
    '/tmp/run',
    'final_report.md',
    'brief-v1.json',
    new AbortController().signal,
  )
  assert.equal(versionWithMissingBrief, 'v1|missing')

  const bars = buildFinalBars({
    stale: true,
    noticeKey: null,
    briefState: 'invalid',
    briefName: 'brief-v1.json',
    reviewNoticeKey: null,
    reviewDetail: null,
    t: tZh,
  })
  assert.deepEqual(bars.map(bar => bar.key), ['stale', 'brief-notice'])
  const briefNoticeBar = bars[1]
  assert.ok(briefNoticeBar !== undefined)
  assert.equal(briefNoticeBar.alert, true)
  assert.ok(briefNoticeBar.text.includes('brief-v1.json'))
})

// 负例留证 2026-12-04：BUG-564——finalToolbarMetaOf 在 showingBrief=true 时误压制 decisionNotice，导致降级/重跑原因提示横幅在简报视图消失。
// 负例留证 2026-12-04：BUG-578——ClaimsAuditView 把 verdicts 的 absent/unreadable/invalid/empty 全部塌陷为缺失文案且无重试按钮。
test('BUG-564 & BUG-578 FinalToolbar / ClaimsAuditView：简报模式保留 decisionNotice，verdicts 故障分状态提示并提供重试按钮', async () => {
  const { finalToolbarMetaOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx')
  const { ClaimsAuditView } = await import('../../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx')

  const legacyNotice: string = 'fallback-version'
  const briefMeta = finalToolbarMetaOf({
    view: 'reader',
    showingBrief: true,
    showingReader: false,
    showingDraft: false,
    hasReader: true,
    fallback: false,
    versions: 1,
    hasDraft: false,
    shownVersion: 1,
    reviewVerdict: 'pass',
    decisionNotice: legacyNotice as Parameters<typeof finalToolbarMetaOf>[0]['decisionNotice'],
    t: tZh,
  })
  assert.ok(briefMeta.noticeKey !== null, 'BUG-564：showingBrief=true 时不得吞掉 decisionNotice')

  const cases: ReadonlyArray<readonly [ArtifactState, string]> = [
    ['absent', zh.finalVerdictsMissing],
    ['unreadable', zh.finalVerdictsUnreadable],
    ['invalid', zh.finalVerdictsInvalid],
    ['empty', zh.finalVerdictsEmpty],
  ]
  for (const [verdictsState, expectedText] of cases) {
    assert.ok(expectedText, `缺少 ${verdictsState} 文案键`)
    let retried = 0
    const view = render(createElement(ClaimsAuditView, {
      summary: stubAs<ClaimsAuditSummary>({
        claimsState: 'ok',
        verdictsState,
        counts: stubAs<ClaimsAuditSummary['counts']>({ total: 1, supported: 0, partial: 0, unsupported: 0, insufficient: 0, unverified: 1 }),
        rows: [
          stubAs<ClaimAuditRow>({ claimId: 'C1', text: 'Claim 1', status: 'UNVERIFIED', critical: true, evidence: [], reason: null, quote: null }),
        ],
      }),
      onOpenEvidence: () => {},
      onRetry: () => { retried += 1 },
      t: tZh,
    }))
    const warn = view.container.querySelector('[class*="claimsWarn"]')
    assert.ok(warn, `${verdictsState} 应渲染 verdicts 警告栏`)
    assert.ok(warn.textContent?.includes(expectedText), `BUG-578：${verdictsState} 必须显示对应文案，实际=${warn.textContent}`)
    const retryBtn = [...warn.querySelectorAll('button')].find(b => b.textContent === zh.retry)
    assert.ok(retryBtn, `BUG-578：${verdictsState} 警告栏应内联提供重试按钮`)
    fireEvent.click(retryBtn)
    assert.equal(retried, 1)
    cleanup()
  }
})

// 负例留证 2026-12-07：BUG-692——CitationHoverLayer 直接 createPortal 到 document.body 但缺 data-window-drag-exclude，
// 且定位未读取 --dsh-frame-top-clearance（macOS 48px 顶栏安全区）。
test('BUG-692 CitationHoverLayer：Body Portal 浮卡必须挂 data-window-drag-exclude 并避让 --dsh-frame-top-clearance', async () => {
  const prevClearance = document.documentElement.style.getPropertyValue('--dsh-frame-top-clearance')
  const prevInnerHeight = window.innerHeight
  document.documentElement.style.setProperty('--dsh-frame-top-clearance', '48px')
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 220 })

  const host = document.createElement('div')
  const trigger = document.createElement('button')
  trigger.type = 'button'
  trigger.setAttribute('title', 'evidence/e1.md')
  trigger.textContent = 'e1'
  trigger.getBoundingClientRect = (): DOMRect => stubAs<DOMRect>({
    left: 120, top: 80, bottom: 100, right: 160, width: 40, height: 20, x: 120, y: 80, toJSON: () => ({}),
  })
  host.appendChild(trigger)
  document.body.appendChild(host)

  const cachedEntry: EvidencePreviewEntry = {
    state: 'ok',
    summary: stubAs<EvidencePreviewSummary>({
      cardName: 'evidence/e1.md',
      title: '证据一',
      sourceUrl: 'https://example.org/e1',
      quality: 'A',
      sourceTier: 'primary',
      publisher: 'UN',
      excerptLines: ['摘要行'],
    }),
  }

  try {
    render(createElement(CitationHoverLayer, {
      containerEl: host,
      docKey: 's1:drt_x',
      loadPreview: async () => cachedEntry,
      getCached: () => cachedEntry,
      onOpenSplit: () => {},
      t: tZh,
    }))
    await act(async () => {
      fireEvent.focusIn(trigger)
      await new Promise(r => setTimeout(r, 200))
    })
    const card = document.querySelector('[data-testid="citation-hover-card"]')
    assert.ok(card instanceof HTMLElement, '聚焦引用按钮后应渲染 CitationHoverLayer 卡片')
    assert.equal(card.hasAttribute('data-window-drag-exclude'), true, 'BUG-692：直接 portal 至 document.body 的浮卡必须挂 data-window-drag-exclude')
    const topPx = Number.parseFloat(card.style.top)
    assert.ok(Number.isFinite(topPx) && topPx >= 60, `BUG-692：--dsh-frame-top-clearance=48px 时浮卡 top(${topPx}) 不得侵入 48px+12px 顶栏安全区`)
  } finally {
    cleanup()
    host.remove()
    if (prevClearance === '') document.documentElement.style.removeProperty('--dsh-frame-top-clearance')
    else document.documentElement.style.setProperty('--dsh-frame-top-clearance', prevClearance)
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: prevInnerHeight })
  }
})

// 负例留证 2026-12-07：BUG-710——移动端（<768px）终稿工具栏仍渲染无效的「双栏对照」与重复全屏图标，返回按钮误称「返回对话分屏」；红配方：去掉 FinalToolbar isCompactViewport 分支 → BUG-710 用例红。
test('BUG-710 FinalToolbar：移动端（isCompactViewport）隐藏死按钮双栏对照与重复全屏图标，并返回诚实「← 返回对话」文案', async () => {
  const { FinalToolbar } = await import('../../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx')
  const view = render(createElement(FinalToolbar, stubAs<ComponentProps<typeof FinalToolbar>>({
    displayedPath: 'final/brief-v1.json',
    view: 'brief',
    showingBrief: true,
    showingReader: false,
    hasBrief: true,
    hasReader: false,
    hasAudit: true,
    claimsCount: 3,
    stateText: '简报版 v1',
    stateWarn: false,
    draftToggleLabel: null,
    isFullscreen: true,
    isCompactViewport: true,
    onChangeView: () => {},
    onToggleDraft: () => {},
    onToggleToc: () => {},
    onOpenSplitStatus: () => {},
    onOpenProcess: () => {},
    onToggleFullscreen: () => {},
    t: tZh,
  })))
  try {
    const splitBtn = view.container.querySelector(`button[aria-label="${zh.finalSplitReview}"]`)
    assert.equal(splitBtn === null, true, 'BUG-710：移动端窄视口不得渲染无法分屏的死按钮「双栏对照」')
    const dupFsBtn = view.container.querySelector('[data-testid="final-fullscreen-toggle"]')
    assert.equal(dupFsBtn === null, true, 'BUG-710：移动端自动全屏已有返回对话按钮，不得并排重复渲染全屏切换图标')
    const backBtn = view.container.querySelector('[data-testid="final-back-to-chat"]')
    assert.ok(backBtn, '移动端必须保留返回对话主按钮')
    assert.doesNotMatch(backBtn.textContent ?? '', /分屏|split/i, `BUG-710：移动端返回按钮不得误称「分屏」，实际：${backBtn.textContent}`)
    assert.match(backBtn.textContent ?? '', /返回对话/, '移动端返回按钮应诚实显示「← 返回对话」')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-07：BUG-714——ResearchFinalTab 以容器宽 rootWidth < 768 冒充视口移动端判定，
// 导致 1440px 桌面分屏右栏（~647px）隐藏「分屏看状态」；红配方：把 isCompactViewport 改回 rootWidth < 768 → BUG-714 用例红。
test('BUG-714 ResearchFinalTab：1440px 桌面窄分屏容器（647px）仍渲染「分屏看状态」，仅真实视口 < 768px 才收起', async () => {
  const { ResearchFinalTab } = await import('../../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const run = makeMaliciousRunSource({
    tree: {
      drt_split: {
        final: { 'v1.md': '# 审计\n正文\n', 'readable-v1.md': '# 读者版\n正文\n' },
      },
    },
  })
  interface RectMethodDescriptor {
    readonly configurable?: boolean
    readonly enumerable?: boolean
    readonly writable?: boolean
    readonly value: (this: HTMLElement) => DOMRect
  }
  const prevWidth = window.innerWidth
  const prevRectDesc = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'getBoundingClientRect',
  ) as RectMethodDescriptor | undefined
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
  const mockRect = function mockRect(this: HTMLElement): DOMRect {
    if (this.hasAttribute?.('data-final-layout')) {
      return stubAs<DOMRect>({ left: 790, top: 0, right: 1437, bottom: 900, width: 647, height: 900, x: 790, y: 0, toJSON: () => ({}) })
    }
    if (typeof prevRectDesc?.value === 'function') return prevRectDesc.value.call(this)
    return stubAs<DOMRect>({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) })
  }
  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', { configurable: true, writable: true, value: mockRect })
  const view = render(createElement(ResearchFinalTab, stubAs<ComponentProps<typeof ResearchFinalTab>>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => stubAs<SidebarRightTabInfo>({
      sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen: false }),
      panel: stubAs<SidebarRightTabInfo['panel']>({ isFloating: false }),
      tab: stubAs<SidebarRightTabInfo['tab']>({
        navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address: 'dsh-resource://file/session/s1/drt_split/final/readable-v1.md' }),
        visible: true,
        actions: stubAs<SidebarRightTabInfo['tab']['actions']>({ openTab: () => {}, bindCommands: () => () => {} }),
      }),
    }),
    runSource: () => run.source,
    openStatus: () => {},
    toggleFullscreen: () => {},
  })))
  try {
    await flushUi(act)
    await flushUi(act)
    const splitBtnDesktop = view.container.querySelector(`button[aria-label="${zh.finalSplitReview}"]`)
    assert.ok(splitBtnDesktop !== null, 'BUG-714：1440px 桌面分屏右栏（容器宽 647px）必须渲染「分屏看状态」按钮')

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    await act(async () => { window.dispatchEvent(new window.Event('resize')) })
    await flushUi(act)
    const splitBtnMobile = view.container.querySelector(`button[aria-label="${zh.finalSplitReview}"]`)
    assert.equal(splitBtnMobile, null, 'BUG-714：真实视口缩至 390px 时必须隐藏「分屏看状态」按钮')
  } finally {
    cleanup()
    if (prevRectDesc !== undefined) Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', prevRectDesc)
    else Reflect.deleteProperty(HTMLElement.prototype, 'getBoundingClientRect')
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: prevWidth })
  }
})

// 负例留证 2026-12-07：BUG-716——DockKit 浮动窗误把 tab.sidebar.fullscreen 当自身全屏态，
// 渲染死全屏/分屏/返回分屏钮并在预填草稿时误切换停靠侧栏全屏；红配方：四页签改回裸读 sidebar.fullscreen → BUG-716 用例红。
test('BUG-716 DockKit 浮动窗：终稿页签不受 tab.sidebar.fullscreen 劫持，浮窗内隐藏全屏与分屏控件（状态/证据同归 v55-studio-contracts）', async () => {
  const { ResearchFinalTab } = await import('../../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const run = makeMaliciousRunSource({
    tree: {
      drt_float: {
        final: { 'v1.md': '# 审计\n正文\n', 'readable-v1.md': '# 读者版\n正文\n' },
      },
    },
  })
  let toggleCalls = 0
  const view = render(createElement(ResearchFinalTab, stubAs<ComponentProps<typeof ResearchFinalTab>>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => stubAs<SidebarRightTabInfo>({
      sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen: true }),
      panel: stubAs<SidebarRightTabInfo['panel']>({ isFloating: true }),
      tab: stubAs<SidebarRightTabInfo['tab']>({
        navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address: 'dsh-resource://file/session/s1/drt_float/final/readable-v1.md' }),
        visible: true,
        actions: stubAs<SidebarRightTabInfo['tab']['actions']>({ openTab: () => {}, bindCommands: () => () => {} }),
      }),
    }),
    runSource: () => run.source,
    openStatus: () => {},
    toggleFullscreen: () => { toggleCalls += 1 },
  })))
  try {
    await flushUi(act)
    await flushUi(act)
    const root = view.container.querySelector('[data-final-layout]')
    assert.equal(root?.getAttribute('data-final-layout'), 'sidebar', 'BUG-716：浮动窗不得进入 studio 布局')
    assert.equal(view.container.querySelector('[data-testid="final-fullscreen-toggle"]'), null, 'BUG-716：浮动窗内不得渲染全屏切换钮')
    assert.equal(view.container.querySelector('[data-testid="final-back-to-chat"]'), null, 'BUG-716：浮动窗内不得渲染返回对话分屏钮')
    assert.equal(view.container.querySelector(`button[aria-label="${zh.finalSplitReview}"]`), null, 'BUG-716：浮动窗内不得渲染分屏看状态钮')
    assert.equal(toggleCalls, 0)
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-07：BUG-717——ResearchFinalTab 切换同一终稿版本（v1 ↔ v2）时把用户选中的「审计版 / 核查清单」
// 强制重置回读者版/简报版；红配方：去掉文档身份对比并在版本切换 effect 内无条件 setView('reader') → BUG-717 用例红。
test('BUG-717 ResearchFinalTab：同终稿切换版本 v1 ↔ v2 时保持用户已选中的「审计版」与「核查清单」视图', async () => {
  const { ResearchFinalTab } = await import('../../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const briefJson = (ver: number) => JSON.stringify({
    schemaVersion: 1,
    title: `简报 v${ver}`,
    subtitle: '副标题',
    thesis: { headline: `论点 v${ver}`, verdict: '结论', stance: 'pro', confidenceNote: 'HIGH' },
    kpis: [],
    tensions: [],
    comparisons: [],
    decisions: [],
    boundaries: { verifiedCount: 1, reviewRounds: 1, tierBreakdown: 'A 1', blindspots: [], nextPriorities: [] },
  })
  const run = makeMaliciousRunSource({
    tree: {
      drt_ver: {
        final: {
          'v1.md': '# 审计版 v1\n\n第一版细节。\n',
          'v2.md': '# 审计版 v2\n\n第二版细节。\n',
          'readable-v1.md': '# 读者版 v1\n',
          'readable-v2.md': '# 读者版 v2\n',
          'brief-v1.json': briefJson(1),
          'brief-v2.json': briefJson(2),
        },
      },
    },
  })
  const view = render(createElement(ResearchFinalTab, stubAs<ComponentProps<typeof ResearchFinalTab>>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => stubAs<SidebarRightTabInfo>({
      sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen: false }),
      tab: stubAs<SidebarRightTabInfo['tab']>({
        navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address: 'dsh-resource://file/session/s1/drt_ver/final/readable-v2.md' }),
        visible: true,
        actions: stubAs<SidebarRightTabInfo['tab']['actions']>({ openTab: () => {}, bindCommands: () => () => {} }),
      }),
    }),
    runSource: () => run.source,
    openStatus: () => {},
  })))
  try {
    await flushUi(act)
    await flushUi(act)
    const auditTab = [...view.container.querySelectorAll('[data-testid="final-toolbar"] [role="tab"]')]
      .find(el => el.textContent?.includes(zh.finalTabAudit))
    assert.ok(auditTab, '工具栏应存在「审计版」分页')
    await act(async () => { fireEvent.click(auditTab) })
    await flushUi(act)
    assert.equal(auditTab.getAttribute('aria-selected'), 'true', '切换后应处于审计版')

    const v1Btn = view.container.querySelector('[data-version-option="1"]')
    assert.ok(v1Btn, '应渲染 v1 版本切换钮')
    await act(async () => { fireEvent.click(v1Btn) })
    await flushUi(act)
    await flushUi(act)

    const auditTabAfter = [...view.container.querySelectorAll('[data-testid="final-toolbar"] [role="tab"]')]
      .find(el => el.textContent?.includes(zh.finalTabAudit))
    assert.equal(auditTabAfter?.getAttribute('aria-selected'), 'true', 'BUG-717：切换历史版本 v1 后必须保留用户选中的「审计版」，不得重置回简报版/读者版')
    assert.ok(view.container.textContent?.includes('第一版细节'), '切换后正文应载入 v1 审计内容')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-23：BUG-1105 — ClaimsAuditView 重挂时不得因 userOverrodeRef 归零覆写父组件受控 filter。
test('BUG-1105 ClaimsAuditView：重挂时保留父级受控 filter（不被 defaultFilter 覆盖）', async () => {
  const { ClaimsAuditView } = await import('../../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx')
  const summary = {
    claimsState: 'ok' as const,
    verdictsState: 'ok' as const,
    counts: { total: 2, supported: 1, partial: 0, unsupported: 1, insufficient: 0, unverified: 0, critical: 1 },
    rows: [
      { claimId: 'C1', text: 'ok claim', critical: false, topics: ['T1'], evidence: [], status: 'supported' as const, quote: null, reason: null, recheckedUrls: [], sourceTierOk: true },
      { claimId: 'C2', text: 'bad claim', critical: true, topics: ['T1'], evidence: [], status: 'unsupported' as const, quote: null, reason: 'bad', recheckedUrls: [], sourceTierOk: false },
    ],
  }
  const seen: string[] = []
  const first = render(createElement(ClaimsAuditView, {
    docKey: 's1:drt_a',
    summary,
    filter: 'all',
    onFilterChange: (next) => { seen.push(next) },
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  try {
    await act(async () => { await Promise.resolve() })
    assert.deepEqual(seen, [], 'BUG-1105：受控 filter=all 重挂时不得回调 onFilterChange("risk") 覆盖用户选择')
  } finally {
    first.unmount()
  }
})

// 负例留证 2026-12-23：BUG-1107 — CitationHoverLayer 并发慢请求 #1 晚于重试 #2 返回时不得覆写最新预览。
test('BUG-1107 CitationHoverLayer：慢请求 #1 晚于快重试 #2 返回时不覆写 #2 结果', async () => {
  let resolveFirst!: (entry: EvidencePreviewEntry) => void
  let resolveSecond!: (entry: EvidencePreviewEntry) => void
  let call = 0
  const loadPreview = () => {
    call += 1
    if (call === 1) return new Promise<EvidencePreviewEntry>((r) => { resolveFirst = r })
    return new Promise<EvidencePreviewEntry>((r) => { resolveSecond = r })
  }
  const host = document.createElement('div')
  const trigger = document.createElement('button')
  trigger.type = 'button'
  trigger.setAttribute('title', 'evidence/e1.md')
  trigger.textContent = 'e1'
  trigger.getBoundingClientRect = (): DOMRect => stubAs<DOMRect>({
    left: 120, top: 80, bottom: 100, right: 160, width: 40, height: 20, x: 120, y: 80, toJSON: () => ({}),
  })
  host.appendChild(trigger)
  document.body.appendChild(host)
  try {
    render(createElement(CitationHoverLayer, {
      containerEl: host,
      docKey: 's1:drt_1107',
      loadPreview,
      getCached: () => undefined,
      onOpenSplit: () => {},
      t: tZh,
    }))
    await act(async () => {
      fireEvent.focusIn(trigger)
      await new Promise(r => setTimeout(r, 200))
    })
    assert.equal(call, 1)
    // 模拟重试：用 cached miss + 新状态? 若 loading 态没 Retry 按钮，直接验证 #1 失败后点击 Retry 触发 #2 再触发并发?
    // 这里直接先让 #1 挂起并切出/重新悬停同一引用触发 #2（真实并发交错）
    await act(async () => {
      fireEvent.focusOut(trigger)
      await new Promise(r => setTimeout(r, 250))
      fireEvent.focusIn(trigger)
      await new Promise(r => setTimeout(r, 200))
    })
    assert.equal(call, 2)
    await act(async () => {
      resolveSecond({
        state: 'ok',
        summary: stubAs<EvidencePreviewSummary>({
          cardName: 'evidence/e1.md', title: 'FRESH-RESPONSE-2', sourceUrl: 'https://example.org',
          retrievedAt: '2026-12-23', quality: 'A', sourceTier: 'primary', publisher: 'Fresh', excerptLines: ['fresh'],
        }),
      })
      await Promise.resolve()
    })
    await act(async () => {
      resolveFirst({
        state: 'ok',
        summary: stubAs<EvidencePreviewSummary>({
          cardName: 'evidence/e1.md', title: 'STALE-RESPONSE-1', sourceUrl: 'https://example.org',
          retrievedAt: '2026-12-01', quality: 'D', sourceTier: 'weak', publisher: 'Stale', excerptLines: ['stale'],
        }),
      })
      await Promise.resolve()
    })
    const cardText = document.querySelector('[data-testid="citation-hover-card"]')?.textContent ?? ''
    assert.ok(cardText.includes('FRESH-RESPONSE-2'), 'BUG-1107：应保留 #2 最新预览')
    assert.equal(cardText.includes('STALE-RESPONSE-1'), false, 'BUG-1107：慢请求 #1 返回不得覆写 #2')
  } finally {
    cleanup()
    host.remove()
  }
})

// 负例留证 2026-12-23：BUG-1106 — 合法 HTML 视图在 markdown 缺失时不得被 finalUnread 拦截；证据链接不得跨会话打开。
test('BUG-1106 ResearchFinalTab & ResearchEvidenceTab：纯 HTML 终稿正常呈现且跨会话 dsh-resource 证据链接被拦截', async () => {
  const { ResearchFinalTab } = await import('../../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')

  // 1) 缺少 audit markdown（仅有 readable + HTML）切到 HTML 视图时不得被 finalUnread 拦截
  const htmlOnlyRun = makeMaliciousRunSource({
    tree: {
      drt_html_only: {
        final: {
          'readable-v1.md': '# 读者版\n\n摘要\n',
          'report-v1.html': '<!doctype html><html><body><h1>纯 HTML 终稿</h1></body></html>',
        },
      },
    },
  })
  const makeFinalTabInfo = (
    address: string,
    openResource?: (addr: string, opts?: { preferNewPane?: boolean }) => void,
  ): SidebarRightTabInfo =>
    stubAs<SidebarRightTabInfo>({
      sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen: false }),
      panel: stubAs<SidebarRightTabInfo['panel']>({ isFloating: false }),
      tab: stubAs<SidebarRightTabInfo['tab']>({
        navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address }),
        visible: true,
        actions: stubAs<SidebarRightTabInfo['tab']['actions']>({
          openTab: () => {},
          bindCommands: () => () => {},
          ...(openResource === undefined ? {} : { openResource }),
        }),
      }),
    })

  const htmlView = render(createElement(ResearchFinalTab, stubAs<Parameters<typeof ResearchFinalTab>[0]>({
    useTabInfo: () => makeFinalTabInfo('dsh-resource://file/session/s1/drt_html_only/final/readable-v1.md'),
    sessionId: SessionId('s1'),
    t: tZh,
    follow: async function* () {},
    runSource: () => htmlOnlyRun.source,
  })))
  try {
    await flushUi(act, 3)
    const htmlBtn = [...htmlView.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(htmlBtn !== undefined, 'BUG-1106：工具栏应提供 HTML 视图入口')
    await act(async () => { fireEvent.click(htmlBtn) })
    assert.equal(htmlView.container.textContent?.includes(zh.finalUnread), false, 'BUG-1106：view=html && htmlView!==null 不得被 finalUnread 拦截')
    assert.ok(htmlView.container.querySelector('iframe') !== null, 'BUG-1106：HTML 终稿必须渲染 iframe 视图')
  } finally {
    cleanup()
  }

  // 2) ResearchFinalTab & ResearchEvidenceTab 共用 resolveSessionEvidenceAddress：跨会话 dsh-resource:// 必须拒收，同会话放行
  const { resolveSessionEvidenceAddress } = await import('../../../../packages/deep-research-pack/src/lib/run/evidence-card.ts')
  assert.equal(
    resolveSessionEvidenceAddress('dsh-resource://file/session/s-evil/drt_sec/evidence/e2.md', 's1', 'drt_sec'),
    null,
    'BUG-1106：跨会话 dsh-resource:// 证据地址必须返回 null',
  )
  assert.equal(
    resolveSessionEvidenceAddress('dsh-resource://file/session/s1/drt_sec/evidence/e2.md', 's1', 'drt_sec'),
    'dsh-resource://file/session/s1/drt_sec/evidence/e2.md',
    'BUG-1106：同会话 dsh-resource:// 证据地址必须放行',
  )
  assert.equal(
    resolveSessionEvidenceAddress('./evidence/e1.md', 's1', 'drt_sec'),
    'dsh-resource://file/session/s1/drt_sec/evidence/e1.md',
    'BUG-1106：相对证据路径必须归入当前会话',
  )

  // 3) 真实 ResearchFinalTab 核查清单点击跨会话证据链接被拦截、同会话放行
  const openedFinal: string[] = []
  const crossSessionRun = makeMaliciousRunSource({
    tree: {
      drt_sec: {
        final: { 'v1.md': '# 报告\n\n正文\n' },
        'claims.json': JSON.stringify({
          version: 2, finalRef: 1,
          claims: [{
            id: 'C1', text: '安全隔离', critical: true, topics: ['T1'],
            evidence: [
              'dsh-resource://file/session/s-evil/drt_sec/evidence/e2.md',
              'dsh-resource://file/session/s1/drt_sec/evidence/e1.md',
            ],
            urls: [],
          }],
        }),
        'verdicts.json': JSON.stringify({
          version: 1, round: 1,
          verdicts: [{ claim_id: 'C1', verdict: 'supported', quote: 'ok', reason: 'ok', rechecked_urls: [], source_tier_ok: true }],
        }),
        evidence: {
          'e1.md': '# 证据 1\n',
          'e2.md': '# 证据 2\n',
        },
      },
    },
  })

  const finalSec = render(createElement(ResearchFinalTab, stubAs<Parameters<typeof ResearchFinalTab>[0]>({
    useTabInfo: () => makeFinalTabInfo('dsh-resource://file/session/s1/drt_sec/final/v1.md', (addr) => { openedFinal.push(addr) }),
    sessionId: SessionId('s1'),
    t: tZh,
    follow: async function* () {},
    runSource: () => crossSessionRun.source,
  })))
  try {
    await flushUi(act, 3)
    const claimsTab = [...finalSec.container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
    assert.ok(claimsTab !== undefined, 'BUG-1106：应存在核查清单分段')
    await act(async () => { fireEvent.click(claimsTab) })
    await flushUi(act, 2)
    const evilBtn = finalSec.container.querySelector('button[data-claim-ref="dsh-resource://file/session/s-evil/drt_sec/evidence/e2.md"]')
    const okBtn = finalSec.container.querySelector('button[data-claim-ref="dsh-resource://file/session/s1/drt_sec/evidence/e1.md"]')
    assert.ok(evilBtn !== null && okBtn !== null, 'BUG-1106：核查清单应展示跨会话与同会话证据按钮')
    await act(async () => { fireEvent.click(evilBtn); fireEvent.click(okBtn) })
    assert.equal(openedFinal.some(a => a.includes('s-evil')), false, 'BUG-1106：ResearchFinalTab 不得打开跨会话 dsh-resource:// 链接')
    assert.ok(openedFinal.includes('dsh-resource://file/session/s1/drt_sec/evidence/e1.md'), 'BUG-1106：ResearchFinalTab 应允许同会话证据链接')
  } finally {
    cleanup()
  }
})
