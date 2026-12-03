// brief-view.spec.mjs — BriefView / FinalToolbar / ResearchFinalTab 简报总览、16:9 演示、证据联动与 HTML 导出回归。
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from '../../client-dom-helpers.mjs'

const { ResearchFinalTab } = await import('../../../../packages/deep-research-pack/src/client/ResearchFinalTab.tsx')
const { deckHtmlLabelsOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/BriefView.tsx')

const { render, fireEvent, cleanup, act } = await loadRtl()
const tZh = makeTranslator(zh)
const tEn = makeTranslator(en)

afterEach(() => {
  cleanup()
})

const SAMPLE_BRIEF = {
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

function makeBundle(briefContent) {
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

test('ResearchFinalTab + BriefView：存在 brief-v1.json 时默认进入简报视图，支持 16:9 演示、证据跳转与独立 HTML 导出', async () => {
  const run = makeMaliciousRunSource({ tree: makeBundle(JSON.stringify(SAMPLE_BRIEF)) })
  const openedResources = []
  let exportedBlob = null
  const origCreateObjUrl = URL.createObjectURL
  const origRevokeObjUrl = URL.revokeObjectURL
  URL.createObjectURL = (blob) => {
    exportedBlob = blob
    return 'blob:brief-deck-test'
  }
  URL.revokeObjectURL = () => {}

  try {
    const { container } = render(createElement(ResearchFinalTab, {
      sessionId: 's1',
      t: tZh,
      useTabInfo: () => ({
        tab: {
          navigation: { address: 'dsh-resource://file/session/s1/drt_brief/final/brief-v1.json' },
          visible: true,
          actions: {
            openTab: () => {},
            openResource: (addr, opts) => { openedResources.push({ addr, opts }) },
            bindCommands: () => () => {},
          },
        },
      }),
      runSource: () => run.source,
    }))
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
    assert.match(openedResources[0].addr, /drt_brief\/evidence\/e1\.md/)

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
    assert.ok(exportedBlob instanceof Blob, '点击导出应生成独立 HTML Blob')
    const htmlText = await exportedBlob.text()
    assert.match(htmlText, /^<!doctype html>/i)
    assert.ok(htmlText.includes('工业自动化竞争格局简报'))
    assert.ok(htmlText.includes('中端 PLC 国产化加速'))

    // 切回读者版
    const readerTab = [...container.querySelectorAll('[role="tab"]')].find((el) => el.textContent === tZh('finalTabReader'))
    assert.ok(readerTab)
    await act(async () => { fireEvent.click(readerTab) })
    await flushUi(act)
    assert.equal(container.querySelector('[data-testid="final-brief-view"]'), null)
    assert.ok(container.textContent?.includes('精简版'))
  } finally {
    URL.createObjectURL = origCreateObjUrl
    URL.revokeObjectURL = origRevokeObjUrl
  }
})

test('ResearchFinalTab 负例守卫：brief JSON 损坏时不渲染 Brief 标签并安全回退读者版；deckHtmlLabelsOf 中英双语完整', async () => {
  const run = makeMaliciousRunSource({ tree: makeBundle('{not valid json') })
  const { container } = render(createElement(ResearchFinalTab, {
    sessionId: 's1',
    t: tZh,
    useTabInfo: () => ({
      tab: {
        navigation: { address: 'dsh-resource://file/session/s1/drt_brief/final.md' },
        visible: true,
        actions: { openTab: () => {}, openResource: () => {}, bindCommands: () => () => {} },
      },
    }),
    runSource: () => run.source,
  }))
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
})
