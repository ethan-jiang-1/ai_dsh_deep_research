// brief-deck.spec.ts — 视觉简报 JSON契约（brief-schema）+ 独立 HTML Deck 渲染器（deck-html）+ briefTargetOf 守卫。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  briefVersionOf,
  collectBriefEvidenceRefs,
  parseBriefDocument,
} from '../../../../packages/deep-research-pack/src/lib/run/brief-schema.ts'
import { DEFAULT_DECK_LABELS, renderDeckHtml, type DeckHtmlLabels } from '../../../../packages/deep-research-pack/src/lib/run/deck-html.ts'
import { briefTargetOf, finalReadPlan } from '../../../../packages/deep-research-pack/src/lib/run/bundle.ts'

const SAMPLE = {
  schemaVersion: 1,
  title: '2026 Industrial Automation Landscape',
  subtitle: '2026-01 to 2026-11 · Project/EU focus · Protocol v1',
  thesis: {
    headline: 'Capex split, not industry-wide recovery or price war',
    verdict: 'OEM grows (+8%) while project/EU shrinks (-2%).',
    stance: 'split',
    confidenceNote: '38 cards · 3 Critic rounds PASS',
  },
  kpis: [
    {
      label: 'OEM vs Project',
      value: '+8% / -2%',
      delta: 'Split',
      trend: 'warn',
      context: 'H1 MIR caliber; NBS fixed investment -8.1%',
      tier: 'A',
      evidenceRef: 'evidence/t1-stats-2026-10-official.md',
    },
  ],
  tensions: [
    {
      title: 'Industry-wide price war myth',
      myth: 'Every player is slashing prices to survive.',
      reality: '2 domestic margins rose; foreign leaders raised prices (+3pp).',
      impact: 'Do not plan 2027 assuming foreign price cuts.',
      evidenceRef: 'evidence/x-price-margin-2026.md',
    },
  ],
  comparisons: [
    {
      title: 'Substitution Progress',
      kind: 'stages',
      rows: [
        {
          name: 'General Servo',
          tag: 'Won',
          metricValue: '35.2% (#1)',
          barPct: 80,
          barTone: 'positive',
          tier: 'A',
          evidenceRef: 'evidence/t1-inovance-h1-industry-official.md',
        },
      ],
    },
    {
      title: 'Competitor Alignment',
      kind: 'entities',
      columns: ['Revenue', 'Margin'],
      rows: [
        {
          name: 'Inovance',
          metricValue: '37.96B (+19.9%)',
          cells: ['37.96B (+19.88%)', '28.24% (-1.03pp)'],
          trap: 'Non-GAAP +0.49% vs Net +3.38% (491M non-recurring)',
          tier: 'A',
          evidenceRef: 'evidence/t2-cn-inovance-q3-official.md',
        },
      ],
    },
  ],
  decisions: [
    {
      action: 'Focus project growth on retrofit & SIS/APC',
      rationale: 'Greenfield DCS entry is saturated; EPC orders -7.8%.',
      priority: 'high',
      triggerToFlip: '2027 power/chemical capex turns positive',
      evidenceRef: 'evidence/t4-project-orders-gap.md',
    },
  ],
  boundaries: {
    verifiedCount: 38,
    reviewRounds: 3,
    tierBreakdown: 'A:26 / B:8 / C:4',
    blindspots: [
      {
        topic: 'Foreign China share delta',
        status: 'incommensurable',
        reason: '5 incompatible regional definitions',
        detail: 'Group China vs APAC vs Greater China cannot be ranked.',
      },
    ],
    nextPriorities: ['Obtain segment Q3 gross margin split'],
  },
}

test('brief-schema：严格校验合法 JSON、提取 evidenceRef、拒绝畸形输入', () => {
  const parsed = parseBriefDocument(JSON.stringify(SAMPLE))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.value.title, SAMPLE.title)
  assert.deepEqual(collectBriefEvidenceRefs(parsed.value), [
    'evidence/t1-stats-2026-10-official.md',
    'evidence/x-price-margin-2026.md',
    'evidence/t1-inovance-h1-industry-official.md',
    'evidence/t2-cn-inovance-q3-official.md',
    'evidence/t4-project-orders-gap.md',
  ])

  assert.equal(parseBriefDocument('not-json').ok, false)
  assert.equal(parseBriefDocument(JSON.stringify({ ...SAMPLE, schemaVersion: 2 })).ok, false)
  assert.equal(parseBriefDocument(JSON.stringify({ ...SAMPLE, thesis: {} })).ok, false)
  assert.equal(briefVersionOf('brief-v2.json'), 2)
  assert.equal(briefVersionOf('brief-v0.json'), null)
  assert.equal(briefVersionOf('brief.json'), null)
})

test('deck-html：生成零外链自包含 HTML，转义注入内容，含简报与 16:9 幻灯片模式', () => {
  const injected = {
    ...SAMPLE,
    title: 'Test <script>alert(1)</script>',
  }
  const parsed = parseBriefDocument(JSON.stringify(injected))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  const html = renderDeckHtml(parsed.value, DEFAULT_DECK_LABELS)
  assert.ok(html.startsWith('<!DOCTYPE html>'))
  assert.ok(!html.includes('<script>alert(1)</script>'), 'XSS 脚本必须被转义')
  assert.ok(html.includes('Test &lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(html.includes('data-slide="1"'))
  assert.ok(html.includes('data-mode="brief"'))
  assert.ok(html.includes('Non-GAAP +0.49% vs Net +3.38%'))
  assert.ok(html.includes('Foreign China share delta'))
})

test('final-target briefTargetOf：精确匹配对应版本或回退工作稿，绝不跨版本冒充', () => {
  const genericPlan = finalReadPlan('drt_demo/final.md')
  assert.ok(genericPlan !== null)
  assert.equal(
    briefTargetOf({ version: 2, audit: 'final/v2.md', reader: 'final/readable-v2.md', fallback: true }, ['v2.md', 'brief-v2.json', 'brief.json']),
    'final/brief-v2.json',
  )
  assert.equal(
    briefTargetOf({ version: null, audit: 'final.md', reader: 'final/readable.md', fallback: true }, ['brief.json']),
    'final/brief.json',
  )
  assert.equal(
    briefTargetOf({ version: 2, audit: 'final/v2.md', reader: null, fallback: false }, ['v2.md', 'brief-v1.json', 'brief.json']),
    null,
    '点名 v2 但缺 brief-v2.json 时不得跨版本借 brief-v1.json 或工作稿',
  )
})

// 负例留证 2026-12-04：BUG-535——matrix 省略 columns 不渲染 thead 且短行 cells 不补 —；红配方：移除 alignComparisonTable → BUG-535 用例红。
// 负例留证 2026-12-04：BUG-538——deck-html 硬编码 Entity/Trap/Breakdown 且第 10 页生成 010；红配方：改回 hardcoded 字符串或 `0${n}` → BUG-538 用例红。
// 负例留证 2026-12-04：BUG-541——@media print 末页仍分页；红配方：删除 .slide:last-child { page-break-after: auto } → BUG-541 用例红。
test('BUG-535 & BUG-538 & BUG-541 deck-html：表格列对齐无参columns补thead/短cells补em-dash、中文双位序号>=10、print末页不分页', () => {
  const richBrief = {
    ...SAMPLE,
    tensions: [
      { title: 'Tension 1', myth: 'm', reality: 'r', impact: 'i' },
    ],
    comparisons: [
      {
        title: '无 columns 对比表',
        kind: 'entities',
        rows: [
          { name: 'Firm A', metricValue: '10%' },
          { name: 'Firm B', metricValue: '20%', cells: ['20%', 'Extra'] },
        ],
      },
      ...Array.from({ length: 8 }, (_, idx) => ({
        title: `Extra Table ${idx + 2}`,
        kind: 'bars',
        rows: [{ name: `Row ${idx}`, metricValue: '1x', barPct: 40 }],
      })),
    ],
  }
  const parsed = parseBriefDocument(JSON.stringify(richBrief))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  const zhLabels: DeckHtmlLabels = {
    ...DEFAULT_DECK_LABELS,
    lang: 'zh-CN',
    entityCol: '主体',
    metricCol: '指标',
    trapCol: '口径提示 / 注释',
    tierBreakdownLabel: '分级分布',
  }
  const html = renderDeckHtml(parsed.value, zhLabels)
  // BUG-535：省略 columns 时仍输出 <thead> 且包含 localized entityCol/metricCol/trapCol，且短行补 '—'
  assert.ok(html.includes('<thead><tr><th>主体</th><th>指标</th><th>—</th><th>口径提示 / 注释</th></tr></thead>'), 'BUG-535：无 columns 或 ragged rows 时必须对齐表头与占位列')
  assert.ok(html.includes('<td>10%</td><td>—</td>'), 'BUG-535：短行 cells 必须补 — 与后续 Trap/Note 列对齐')
  // BUG-538：中文化 Entity / Trap / Breakdown + 10+ 页码 padStart(2,'0') 而不是 010
  assert.ok(!html.includes('<th>Entity</th>') && !html.includes('<th>Trap / Note</th>') && !html.includes('<span>Breakdown</span>'), 'BUG-538：中文导出不得硬编码英文 Entity / Trap / Note / Breakdown')
  assert.ok(html.includes('分级分布'), 'BUG-538：导出 HTML 须本地化 tierBreakdownLabel')
  assert.ok(html.includes('data-slide="10"'), '用例应生成 >= 10 张幻灯片')
  assert.ok(!html.includes('>010 ·'), 'BUG-538：第 10 张起序号应为 10 而非 010')
  assert.ok(html.includes('10 · '), 'BUG-538：第 10 张序号格式应为 padStart(2, "0")')
  // BUG-541：@media print 末页禁分页
  assert.match(html, /\.slide:last-child\s*\{[^}]*page-break-after:\s*auto/i, 'BUG-541：@media print 必须避免末页尾部多余空白分页')
})

// 负例留证 2026-12-04：BUG-580 / BUG-587——deck-html 未转义脚本内的 `slideOf`（可闭合 </script>），且 bars barPct 未钳制 [0, 100]。
test('BUG-580 & BUG-587 deck-html：script 内 JSON.stringify 转义 </script> 防脚本注入，barPct 钳制 [0, 100]', () => {
  const parsed = parseBriefDocument(JSON.stringify({
    ...SAMPLE,
    comparisons: [{
      title: 'Out of bounds bars',
      kind: 'bars',
      rows: [
        { name: 'Neg', metricValue: '-15%', barPct: 10 },
        { name: 'Over', metricValue: '240%', barPct: 90 },
      ],
    }],
  }))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  // BUG-1044 收紧了 parser 对越界 barPct 的拒绝；这里绕过 parser 直测 renderDeckHtml 的纵向钳制防线（BUG-587）。
  const outOfBoundsDoc = {
    ...parsed.value,
    comparisons: [{
      title: 'Out of bounds bars',
      kind: 'bars' as const,
      rows: [
        { name: 'Neg', metricValue: '-15%', barPct: -15 },
        { name: 'Over', metricValue: '240%', barPct: 240 },
      ],
    }],
  }
  const html = renderDeckHtml(outOfBoundsDoc, {
    ...DEFAULT_DECK_LABELS,
    slideOf: 'Slide {current}/{total}</script><script>alert(1)</script>',
  })
  const scriptSection = html.slice(html.lastIndexOf('<script>'))
  assert.equal(scriptSection.includes('</script><script>'), false, 'BUG-580：labels.slideOf 中的 </script> 必须转为 \\u003c')
  assert.ok(scriptSection.includes('\\u003c/script\\u003e'), 'BUG-580：脚本安全字面量应使用 Unicode 转义 <')
  assert.ok(html.includes('style="width:0%"'), 'BUG-587：负 barPct 必须钳制为 width:0%')
  assert.ok(html.includes('style="width:100%"'), 'BUG-587：超 100 barPct 必须钳制为 width:100%')
  assert.equal(html.includes('width:240%'), false)
})

test('UI-15 briefTargetOf：单版 v1 无任何 brief-v*.json 时允许回退 final/brief.json，存在多版或版本化简报则绝不冒充', () => {
  assert.equal(
    briefTargetOf({ version: 1, audit: 'final/v1.md', reader: 'final/readable-v1.md', fallback: false }, ['v1.md', 'readable-v1.md', 'brief.json']),
    'final/brief.json',
    '单版 v1（如 Thermo Fisher）应能回退盘上合法 final/brief.json',
  )
  assert.equal(
    briefTargetOf({ version: 1, audit: 'final/v1.md', reader: null, fallback: false }, ['v1.md', 'v2.md', 'brief.json']),
    null,
    '存在 v2 时不得用无版本 brief.json 冒充 v1',
  )
  assert.equal(
    briefTargetOf({ version: 1, audit: 'final/v1.md', reader: null, fallback: false }, ['v1.md', 'brief-v2.json', 'brief.json']),
    null,
    '存在 brief-v2.json 时不得用 brief.json 冒充 v1',
  )
  assert.equal(
    briefTargetOf({ version: 2, audit: 'final/v2.md', reader: null, fallback: false }, ['v2.md', 'brief.json']),
    'final/brief.json',
    '仅存在单一 v2.md 且无 brief-v*.json 时允许回退 final/brief.json',
  )
})
