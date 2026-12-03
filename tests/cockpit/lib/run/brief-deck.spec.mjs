// brief-deck.spec.mjs — 视觉简报 JSON契约（brief-schema）+ 独立 HTML Deck 渲染器（deck-html）+ briefTargetOf 守卫。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  briefVersionOf,
  collectBriefEvidenceRefs,
  parseBriefDocument,
} from '../../../../packages/deep-research-pack/src/lib/run/brief-schema.ts'
import { DEFAULT_DECK_LABELS, renderDeckHtml } from '../../../../packages/deep-research-pack/src/lib/run/deck-html.ts'
import { briefTargetOf, finalReadPlan } from '../../../../packages/deep-research-pack/src/lib/run/final-target.ts'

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
