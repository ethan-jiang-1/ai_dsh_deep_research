// brief-view.spec.ts — BriefView / FinalToolbar / ResearchFinalTab 简报总览、16:9 演示、证据联动与 HTML 导出回归。
import { afterEach, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import type { BriefDocument } from '../../../../packages/deep-research-pack/src/lib/run/brief-schema.ts'
import type { ResearchFinalTabProps } from '../../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx'
import { flushUi, loadRtl, makeMaliciousRunSource, type TreeDir } from '../../client-dom-helpers.ts'

const { ResearchFinalTab } = await import('../../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
const { deckHtmlLabelsOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/BriefView.tsx')

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const makePackTranslator = (table: Readonly<Record<string, string>>) =>
  (key: string, params: Record<string, unknown> = {}): string =>
    String(table[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

const { render, fireEvent, cleanup, act } = await loadRtl()
const tZh = makePackTranslator(zh)
const tEn = makePackTranslator(en)

afterEach(() => {
  cleanup()
})

const SAMPLE_BRIEF: BriefDocument = {
  schemaVersion: 1,
  title: '工业自动化竞争格局简报',
  subtitle: '基于 2026 年财报与渠道访谈的对比裁决',
  thesis: {
    headline: '中端 PLC 国产化加速，但高端工程总线壁垒仍在',
    verdict: '头部内资已拿下 OEM 价格带，但在欧洲流程工业与认证壁垒上仍落后 3–5 年。',
    stance: 'split',
    confidenceNote: '综合置信度 HIGH · 仅渠道折让依赖中等样本访谈',
  },
  kpis: [
    { label: '内资份额增速', value: '+4.2 pp', delta: '+4.2 pp', context: 'OEM 离散市场 YoY', trend: 'up', tier: 'A', evidenceRef: 'evidence/e1.md' },
    { label: '高端过程毛利差', value: '14 pp', context: 'SIEMENS vs 本土均值', trend: 'warn', tier: 'B' },
  ],
  tensions: [
    {
      title: '全栈替换叙事',
      myth: '大型流程项目将在两年内全面切换国产系统',
      reality: '安全认证与生态工具链迁移周期决定 2026–2028 年仍以增量边缘改造为主',
      impact: '短期主战场仍在离散 OEM 而非欧盟流程总包',
      evidenceRef: 'evidence/e1.md',
    },
  ],
  comparisons: [
    {
      title: '核心指标横向对比',
      subtitle: '同一口径下的 2026H1 披露数据',
      kind: 'bars',
      rows: [
        { name: 'Siemens Digital Industries', metricValue: '18.4%', barPct: 92, barTone: 'accent', evidenceRef: 'evidence/e1.md' },
        { name: '本土头部 A', metricValue: '11.2%', barPct: 56, barTone: 'positive' },
      ],
    },
  ],
  decisions: [
    {
      action: '优先切入内资伺服+中型 PLC 组合包',
      rationale: '若目标为 OEM 标准产线降本，硬件价差与交期优势已在实测中兑现',
      priority: 'high',
      triggerToFlip: '交期 > 12 周或报价溢价 > 25%',
      evidenceRef: 'evidence/e1.md',
    },
  ],
  boundaries: {
    verifiedCount: 18,
    reviewRounds: 2,
    tierBreakdown: 'A 10 · B 6 · C 2',
    blindspots: [
      {
        topic: '非上市渠道返点口径',
        status: 'single_source',
        reason: '缺少全国多区域样本对账',
        detail: '仅拿到两家华东代理商访谈，需补华南样本',
      },
    ],
    nextPriorities: ['补查欧洲渠道认证周期'],
  },
}

function makeBundle(briefContent?: string): TreeDir {
  return {
    drt_brief: {
      'final.md': '# 审计草案\n',
      final: {
        'v1.md': '# 审计终稿\n\n## 第一节\n核心结论 [来源: evidence/e1.md]。\n',
        'readable-v1.md': '# 读者版终稿\n\n## 一句话结论\n精简版 [来源: evidence/e1.md]。\n',
        ...(briefContent !== undefined ? { 'brief-v1.json': briefContent } : {}),
      },
      evidence: {
        'e1.md': '---\nsource_url: https://example.org/spec\nretrieved_at: 2026-12-03\nquality: A\nfound_by: scout-1\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.org\n---\n\n# 财报摘要\n',
      },
    },
  }
}

type FinalTabInfo = ReturnType<ResearchFinalTabProps['useTabInfo']>

function makeTabInfo(opts: {
  readonly address: string
  readonly visible: boolean
  readonly fullscreen?: boolean
  readonly onOpenResource?: (addr: string, opts?: unknown) => void
}): FinalTabInfo {
  return stubAs<FinalTabInfo>({
    ...(opts.fullscreen !== undefined ? { sidebar: { expanded: true, fullscreen: opts.fullscreen } } : {}),
    tab: stubAs<FinalTabInfo['tab']>({
      navigation: stubAs<FinalTabInfo['tab']['navigation']>({ address: opts.address }),
      visible: opts.visible,
      actions: stubAs<FinalTabInfo['tab']['actions']>({
        openTab: () => {},
        openResource: (addr, openOpts) => { opts.onOpenResource?.(addr, openOpts) },
        bindCommands: () => () => {},
        close: () => {},
      }),
    }),
  })
}

test('ResearchFinalTab + BriefView：存在 brief-v1.json 时默认进入简报视图，支持 16:9 演示、证据跳转与独立 HTML 导出', async () => {
  const run = makeMaliciousRunSource({ tree: makeBundle(JSON.stringify(SAMPLE_BRIEF)) })
  const openedResources: Array<{ readonly addr: string; readonly opts: unknown }> = []
  const exported: { blob: Blob | MediaSource | null } = { blob: null }
  const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    exported.blob = blob
    return 'blob:brief-deck-test'
  })
  const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

  try {
    const { container } = render(createElement(ResearchFinalTab, stubAs<ResearchFinalTabProps>({
      sessionId: 's1' as SessionId,
      t: tZh,
      useTabInfo: () => makeTabInfo({
        address: 'dsh-resource://file/session/s1/drt_brief/final/brief-v1.json',
        visible: true,
        onOpenResource: (addr, opts) => { openedResources.push({ addr, opts }) },
      }),
      runSource: () => run.source,
    })))
    await flushUi(act)
    await flushUi(act)

    const briefRoot = container.querySelector('[data-testid="final-brief-view"]')
    assert.ok(briefRoot, `存在合法 brief-v1.json 时应默认显示 BriefView; got: ${container.innerHTML}`)
    assert.ok(container.textContent?.includes('工业自动化竞争格局简报'))
    assert.ok(container.textContent?.includes('中端 PLC 国产化加速'))

    // 点击 Brief 中的证据胶囊 → 触发 onOpenEvidence -> openResource
    const evBtn = container.querySelector('[data-testid="final-brief-view"] button[class*="refButton"]')
    assert.ok(evBtn, 'BriefView 应渲染可点击的证据胶囊按钮')
    await act(async () => { fireEvent.click(evBtn) })
    assert.equal(openedResources.length, 1)
    const firstOpened = openedResources[0]
    assert.ok(firstOpened !== undefined)
    assert.match(firstOpened.addr, /drt_brief\/evidence\/e1\.md/)

    // 切换至 16:9 演示模式并翻页
    const slideBtn = container.querySelector('[data-testid="brief-slide-mode-toggle"]')
    assert.ok(slideBtn, '应提供 16:9 演示模式切换按钮')
    await act(async () => { fireEvent.click(slideBtn) })
    assert.equal(container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides', '切换后应进入 slides 模式')
    const nextBtn = container.querySelector('[data-testid="brief-slide-next"]')
    assert.ok(nextBtn)
    await act(async () => { fireEvent.click(nextBtn) })
    assert.ok(container.textContent?.includes('全栈替换叙事'), '点击下一页应切换到核心张力页')

    // 点击导出 HTML 按钮
    const exportBtn = container.querySelector('[data-testid="final-export-html"]')
    assert.ok(exportBtn, '存在 brief 时工具栏应显示导出 HTML 按钮')
    await act(async () => { fireEvent.click(exportBtn) })
    const capturedBlob = exported.blob
    assert.ok(capturedBlob instanceof Blob, '点击导出应生成独立 HTML Blob')
    if (!(capturedBlob instanceof Blob)) throw new Error('点击导出应生成独立 HTML Blob')
    const blobForText: Blob = capturedBlob
    const htmlText = await blobForText.text()
    assert.match(htmlText, /^<!doctype html>/i)
    assert.ok(htmlText.includes('工业自动化竞争格局简报'))
    assert.ok(htmlText.includes('中端 PLC 国产化加速'))

    // 切回读者版
    const readerTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent === tZh('finalTabReader'))
    assert.ok(readerTab)
    await act(async () => { fireEvent.click(readerTab) })
    await flushUi(act)
    assert.equal(container.querySelector('[data-testid="final-brief-view"]'), null)
    assert.ok(container.textContent?.includes('精简版'))
  } finally {
    createUrlSpy.mockRestore()
    revokeUrlSpy.mockRestore()
  }
})

test('ResearchFinalTab 负例守卫：brief JSON 损坏时不渲染 Brief 标签并安全回退读者版；deckHtmlLabelsOf 中英双语完整', async () => {
  const run = makeMaliciousRunSource({ tree: makeBundle('{not valid json') })
  const { container } = render(createElement(ResearchFinalTab, stubAs<ResearchFinalTabProps>({
    sessionId: 's1' as SessionId,
    t: tZh,
    useTabInfo: () => makeTabInfo({
      address: 'dsh-resource://file/session/s1/drt_brief/final.md',
      visible: true,
    }),
    runSource: () => run.source,
  })))
  await flushUi(act)
  await flushUi(act)

  assert.equal(container.querySelector('[data-testid="final-brief-view"]'), null, '损坏的 brief.json 不得渲染 BriefView')
  assert.equal(container.querySelector('[data-testid="final-export-html"]'), null, '损坏的 brief.json 不得渲染导出按钮')
  assert.ok(container.textContent?.includes('精简版'), '应安全回退显示读者版')

  const zhLabels = deckHtmlLabelsOf(tZh)
  const enLabels = deckHtmlLabelsOf(tEn)
  assert.equal(zhLabels.lang, 'zh-CN')
  assert.equal(enLabels.lang, 'en')
  assert.notEqual(zhLabels.sectionThesis, enLabels.sectionThesis)
  assert.notEqual(zhLabels.modeSlides, enLabels.modeSlides)
  assert.equal(zhLabels.entityCol, zh.finalBriefEntityCol)
  assert.equal(zhLabels.metricCol, zh.finalBriefMetricCol)
  assert.equal(zhLabels.trapCol, zh.finalBriefTrapCol)
  assert.equal(zhLabels.tierBreakdownLabel, zh.finalBriefTierBreakdownLabel)
})

// 负例留证 2026-12-04：BUG-535——BriefView matrix 省略 columns 或行 cell 不足时不补齐；红配方：移除 alignComparisonTable → BUG-535 用例红。
// 负例留证 2026-12-04：BUG-543——Studio 模式无左侧 TOC 时仍渲染占位空 div；红配方：恢复 `showingBrief ? <div /> : ...` → BUG-543 用例红。
// 负例留证 2026-12-04：BUG-546——brief 状态不入 bars、仅监控主文且 tab 重入不重载、坏 brief 不切出；
// 红配方：去掉 briefNoticeKeyOf 或 fetchWatchVersion/visible 重载 → BUG-546 用例红。
test('BUG-535 & BUG-543 & BUG-546 ResearchFinalTab + BriefView：矩阵对齐+Tier本地化、Studio无TOC无220px空栏、坏brief告警并切出过时brief以及切回自动检查', async () => {
  const { BriefView } = await import('../../../../packages/deep-research-pack/src/client/research-final/BriefView.tsx')

  // BUG-535 & BUG-538：BriefView matrix 省略 columns / ragged cells 对齐与 Tier 本地化
  const briefRender = render(createElement(BriefView, {
    brief: {
      ...SAMPLE_BRIEF,
      comparisons: [{
        title: '缺 columns 与参差矩阵',
        kind: 'entities',
        rows: [
          { name: 'Firm A', metricValue: '10%' },
          { name: 'Firm B', metricValue: '20%', cells: ['20%', 'Extra'] },
        ],
      }],
    },
    onOpenEvidence: () => {},
    t: tZh,
  }))
  const headerCells = briefRender.container.querySelectorAll('table thead th')
  assert.equal(headerCells.length, 4, 'BUG-535：缺省 columns + 最大 2 格行应生成 4 列表头（主体+2指标+注记）')
  const firstBodyCells = briefRender.container.querySelectorAll('table tbody tr:first-child td')
  assert.equal(firstBodyCells.length, 4, 'BUG-535：短行 cells 必须补齐至与表头等宽')
  assert.ok(!briefRender.container.textContent?.includes('Tier'), 'BUG-538：中文 BriefView 不得硬编码英文 Tier')
  assert.ok(briefRender.container.textContent?.includes(zh.finalBriefTierLabel), 'BUG-538：应显示本地化分级标签')
  cleanup()

  // BUG-543：Studio 模式渲染 BriefView（无左侧 TOC）时，studioShell 不渲染多余占栏空 div 且挂 studioShellNoToc 类
  const studioRun = makeMaliciousRunSource({ tree: makeBundle(JSON.stringify(SAMPLE_BRIEF)) })
  const studio = render(createElement(ResearchFinalTab, stubAs<ResearchFinalTabProps>({
    sessionId: 's1' as SessionId,
    t: tZh,
    useTabInfo: () => makeTabInfo({
      address: 'dsh-resource://file/session/s1/drt_brief/final.md',
      visible: true,
      fullscreen: true,
    }),
    runSource: () => studioRun.source,
  })))
  await flushUi(act)
  await flushUi(act)
  const studioShell = studio.container.querySelector('[data-testid="final-studio-shell"]')
  assert.ok(studioShell, 'Fullscreen 下应渲染 studioShell')
  assert.equal(studioShell.children.length, 2, 'BUG-543：无左栏目录时不得渲染占位空 <div> 造成左侧 220px 空白')
  assert.match(studioShell.className, /studioShellNoToc/, 'BUG-543：无目录时须挂载 studioShellNoToc 去掉左侧 220px 轨道')
  cleanup()

  // BUG-546：1) 初次有合法 brief 进入 brief 视图 -> tab 隐藏 -> brief 被改成损坏 JSON -> tab 重新 visible -> 自动重载并告警+从 brief 视图退回可用视图
  const makeReTree = (briefStr: string): TreeDir => ({
    drt_brief: {
      'final.md': '# 审计草案\n',
      final: {
        'v1.md': '# 审计终稿\n正文。\n',
        'readable-v1.md': '# 读者版\n精简内容。\n',
        'brief-v1.json': briefStr,
      },
    },
  })
  let tabVisible = true
  const reRun = makeMaliciousRunSource({
    tree: makeReTree(JSON.stringify(SAMPLE_BRIEF)),
    versions: { 'drt_brief/final/readable-v1.md': 'r1', 'drt_brief/final/brief-v1.json': 'b1', 'drt_brief/final/v1.md': 'a1' },
  })
  const makeProps = (): ResearchFinalTabProps => stubAs<ResearchFinalTabProps>({
    sessionId: 's1' as SessionId,
    t: tZh,
    useTabInfo: () => makeTabInfo({
      address: 'dsh-resource://file/session/s1/drt_brief/final.md',
      visible: tabVisible,
    }),
    runSource: () => reRun.source,
  })
  const view = render(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)
  assert.ok(view.container.querySelector('[data-testid="final-brief-view"]'), '初始应显示简报视图')

  // 隐藏页签并在后台将 brief-v1.json 变为无效 JSON 且递增 brief 版本号（readable-v1.md 版本不变）
  tabVisible = false
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  reRun.update({
    tree: makeReTree('{broken json'),
    versions: { 'drt_brief/final/readable-v1.md': 'r1', 'drt_brief/final/brief-v1.json': 'b2', 'drt_brief/final/v1.md': 'a1' },
  })
  tabVisible = true
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)

  assert.equal(view.container.querySelector('[data-testid="final-brief-view"]'), null, 'BUG-546：brief 失效后不得停留在过期/空简报视图')
  const alertBar = view.container.querySelector('[role="alert"]')
  assert.ok(alertBar && alertBar.textContent?.includes(zh.finalBriefInvalidFallback.replace('{name}', 'final/brief-v1.json')), 'BUG-546：损坏 brief 必须显示显式 role="alert" 提示')
  assert.ok(view.container.textContent?.includes('精简内容'), 'BUG-546：必须自动切出 brief 视图并呈现读者版')
  view.unmount()
})

// 负例留证 2026-12-04：BUG-563——挂载时无 brief-v1.json，ResearchFinalTab 向 fetchWatchVersion 传 resolvedBriefName=null，
// 后续 brief-v1.json 落盘时版本探测跳过检查、永远无法检测到新简报到达。
test('BUG-563 ResearchFinalTab：挂载时无 brief 后补齐 brief-v1.json，切回 tab 能感知并切换到简报视图', async () => {
  const treeWithoutBrief = () => ({
    drt_brief: {
      'final.md': '# 审计草案\n',
      final: {
        'v1.md': '# 审计终稿\n正文。\n',
        'readable-v1.md': '# 读者版\n先读正文。\n',
      },
    },
  })
  const treeWithBrief = () => ({
    drt_brief: {
      'final.md': '# 审计草案\n',
      final: {
        'v1.md': '# 审计终稿\n正文。\n',
        'readable-v1.md': '# 读者版\n先读正文。\n',
        'brief-v1.json': JSON.stringify(SAMPLE_BRIEF),
      },
    },
  })
  let tabVisible = true
  const run = makeMaliciousRunSource({
    tree: treeWithoutBrief(),
    versions: { 'drt_brief/final/readable-v1.md': 'r1', 'drt_brief/final/v1.md': 'a1' },
  })
  const makeProps = (): ResearchFinalTabProps => stubAs<ResearchFinalTabProps>({
    sessionId: 's1' as SessionId,
    t: tZh,
    useTabInfo: () => makeTabInfo({
      address: 'dsh-resource://file/session/s1/drt_brief/final.md',
      visible: tabVisible,
    }),
    runSource: () => run.source,
  })
  const view = render(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)
  assert.equal(view.container.querySelector('[data-testid="final-brief-view"]'), null, '无 brief 时应显示读者版')

  tabVisible = false
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  run.update({
    tree: treeWithBrief(),
    versions: { 'drt_brief/final/readable-v1.md': 'r1', 'drt_brief/final/brief-v1.json': 'b1', 'drt_brief/final/v1.md': 'a1' },
  })
  tabVisible = true
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)

  assert.ok(view.container.querySelector('[data-testid="final-brief-view"]'), 'BUG-563：后补 brief-v1.json 后切回页签必须触发重载并呈现 BriefView')
  view.unmount()
})

// 负例留证 2026-12-04：BUG-579 / BUG-587——BriefView 对非法 evidenceRef 仍渲染可点击 button，且 barPct 未钳制 [0,100]。
test('BUG-579 / BUG-587 BriefView：非法 evidenceRef 降级为不可点击文本，barPct 越界值钳制在 0%~100%', async () => {
  const { BriefView } = await import('../../../../packages/deep-research-pack/src/client/research-final/BriefView.tsx')
  const clicked: string[] = []
  const baseKpi = SAMPLE_BRIEF.kpis[0]
  const baseTension = SAMPLE_BRIEF.tensions[0]
  const baseDecision = SAMPLE_BRIEF.decisions[0]
  assert.ok(baseKpi !== undefined && baseTension !== undefined && baseDecision !== undefined)
  const { container } = render(createElement(BriefView, {
    brief: {
      ...SAMPLE_BRIEF,
      kpis: [
        { ...baseKpi, evidenceRef: '../../etc/passwd' },
      ],
      tensions: [{ ...baseTension, evidenceRef: 'invalid/bad.txt' }],
      comparisons: [{
        title: '越界条形图',
        kind: 'bars',
        rows: [
          { name: 'Low', metricValue: '-25%', barPct: -25 },
          { name: 'High', metricValue: '180%', barPct: 180 },
        ],
      }],
      decisions: [{ ...baseDecision, evidenceRef: 'evidence/e1.md' }],
    },
    onOpenEvidence: (ref) => { clicked.push(ref) },
    t: tZh,
  }))
  const buttons = [...container.querySelectorAll('button[class*="refButton"]')]
  assert.equal(buttons.length, 1, 'BUG-579：只有合法 evidence/e1.md 允许渲染为可点击溯源按钮')
  const invalidChips = container.querySelectorAll('[data-invalid-evidence-ref]')
  assert.equal(invalidChips.length, 2, 'BUG-579：非法 evidenceRef 应渲染为不可点击占位标签')
  const firstInvalid = invalidChips[0]
  assert.ok(firstInvalid !== undefined)
  fireEvent.click(firstInvalid)
  assert.deepEqual(clicked, [], 'BUG-579：点击非法路径标签不得触发 onOpenEvidence')

  const fills = [...container.querySelectorAll('[class*="barFill"]')].filter((el): el is HTMLElement => el instanceof HTMLElement)
  assert.equal(fills.length, 2)
  const [fill0, fill1] = fills
  assert.ok(fill0 !== undefined && fill1 !== undefined)
  assert.equal(fill0.style.width, '0%', 'BUG-587：负 barPct 必须钳制为 0%')
  assert.equal(fill1.style.width, '100%', 'BUG-587：超出 100 的 barPct 必须钳制为 100%')
  cleanup()
})

// 负例留证 2026-12-07：BUG-698——应用内 BriefView 16:9 演示模式缺失键盘翻页与 Escape 退出（ArrowRight/ArrowLeft/Escape 完全无响应）；
// 红配方：移除 BriefView 的 keydown 监听 → BUG-698 用例红。
test('BUG-698 BriefView：16:9 演示模式支持 ArrowRight/ArrowLeft 翻页与 Escape 退出，且对可编辑输入/活动弹窗让路', async () => {
  const { BriefView } = await import('../../../../packages/deep-research-pack/src/client/research-final/BriefView.tsx')
  const { container } = render(createElement(BriefView, {
    brief: SAMPLE_BRIEF,
    onOpenEvidence: () => {},
    t: tZh,
  }))
  try {
    const slideBtn = container.querySelector('[data-testid="brief-slide-mode-toggle"]')
    assert.ok(slideBtn, '应渲染 16:9 演示切换按钮')
    fireEvent.click(slideBtn)
    assert.equal(container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides')
    assert.match(container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /1\s*\//)

    // ArrowRight 翻到第 2 页
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    assert.match(
      container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '',
      /2\s*\//,
      'BUG-698：16:9 演示模式按 ArrowRight 必须翻到第 2 页',
    )

    // 焦点在 INPUT 内时不得劫持方向键
    const fakeInput = document.createElement('input')
    document.body.appendChild(fakeInput)
    try {
      fireEvent.keyDown(fakeInput, { key: 'ArrowRight', bubbles: true })
      assert.match(
        container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '',
        /2\s*\//,
        'BUG-698：焦点在输入框内按 ArrowRight 不得劫持翻页',
      )
    } finally {
      fakeInput.remove()
    }

    // ArrowLeft 退回第 1 页
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    assert.match(
      container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '',
      /1\s*\//,
      'BUG-698：16:9 演示模式按 ArrowLeft 必须退回第 1 页',
    )

    // 存在活动弹窗时 Escape 必须让路，不得退出演示
    const modal = document.createElement('div')
    modal.setAttribute('aria-modal', 'true')
    document.body.appendChild(modal)
    try {
      fireEvent.keyDown(window, { key: 'Escape' })
      assert.equal(
        container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'),
        'slides',
        'BUG-698：存在 aria-modal=true 弹窗时按 Escape 必须让路',
      )
    } finally {
      modal.remove()
    }

    // 无弹窗时按 Escape 退出 16:9 演示回长页简报
    fireEvent.keyDown(window, { key: 'Escape' })
    assert.equal(
      container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'),
      'scroll',
      'BUG-698：16:9 演示模式按 Escape 必须退回长页简报',
    )
  } finally {
    cleanup()
  }
})

test('BriefView：受控父组件替换回调时 keydown 监听必须调用最新回调（无 stale closure）', async () => {
  const { BriefView } = await import('../../../../packages/deep-research-pack/src/client/research-final/BriefView.tsx')
  const calls: string[] = []
  const { rerender } = render(createElement(BriefView, {
    brief: SAMPLE_BRIEF,
    onOpenEvidence: () => {},
    t: tZh,
    slideMode: true,
    slideIndex: 0,
    onSlideModeChange: (next) => { calls.push(`old-mode:${String(next)}`) },
    onSlideIndexChange: (next) => { calls.push(`old-idx:${String(next)}`) },
  }))
  try {
    rerender(createElement(BriefView, {
      brief: SAMPLE_BRIEF,
      onOpenEvidence: () => {},
      t: tZh,
      slideMode: true,
      slideIndex: 0,
      onSlideModeChange: (next) => { calls.push(`new-mode:${String(next)}`) },
      onSlideIndexChange: (next) => { calls.push(`new-idx:${String(next)}`) },
    }))
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    fireEvent.keyDown(window, { key: 'Escape' })
    assert.deepEqual(calls, ['new-idx:1', 'new-mode:false'], '替换回调后不得继续触发旧闭包')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-06：BUG-671 — deck-html 导出 HTML 的 @media print 强制覆盖 :root 为白底深字高对比度令牌。
test('BUG-671 deck-html.ts：@media print 强制覆盖 :root 为白底深字高对比度颜色令牌', async () => {
  const { renderDeckHtml } = await import('../../../../packages/deep-research-pack/src/lib/run/deck-html.ts')
  const html = renderDeckHtml({
    schemaVersion: 1, title: '深色打印回归测试', subtitle: '副标题',
    thesis: { stance: 'positive', headline: '核心判断', verdict: '通过' },
    kpis: [], tensions: [], comparisons: [], decisions: [],
    boundaries: { verifiedCount: 1, blindspots: [] },
  })
  const printIdx = html.indexOf('@media print')
  assert.notEqual(printIdx, -1)
  const printBlock = html.slice(printIdx)
  assert.match(printBlock, /--text:\s*#0f172a/i)
  assert.match(printBlock, /--bg:\s*#ffffff/i)
  assert.match(printBlock, /--muted:\s*#[0-9a-f]{3,6}/i)
})
