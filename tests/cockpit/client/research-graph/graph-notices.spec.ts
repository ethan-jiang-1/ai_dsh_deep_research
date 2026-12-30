// graph-notices.spec.ts — 研究图谱坏表提示的 keyless 静态渲染（react-dom/server）。
//
// 归属：本 spec 只依赖 src/client/research-graph/GraphNotices，住同名 sub（pack-mirror）。
// 覆盖边界：中英诊断文案与英文零 CJK；hook 文件轮询/浏览器装配归 client-load 真机档。
// 反证：删 planIssueTableInvalid 文案或把 t 绕过 → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { GraphNotices } from '../../../../packages/deep-research-pack/src/client/research-graph/index.ts'
import { NodeCard } from '../../../../packages/deep-research-pack/src/client/research-graph/index.ts'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate as i18nInterpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { loadRtl } from '../../client-dom-helpers.ts'

const makeUiTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => i18nInterpolate(String(table[key]), params)
const tZh = makeUiTranslator(zh)
const tEn = makeUiTranslator(en)

test('坏表诊断：中英静态渲染且英文零 CJK', () => {
  const props = (t: TranslateNS<'deepResearchPack'>): ComponentProps<typeof GraphNotices> => ({
    planIssues: [{ kind: 'table-invalid', nodeId: '*', message: t('planIssueTableInvalid', { detail: 'row-arity@3' }) }],
    attention: [],
    onFocusTask: () => {},
    t,
  })
  const zhHtml = renderToStaticMarkup(createElement(GraphNotices, props(tZh)))
  assert.match(zhHtml, /节点表无法解析/)
  assert.match(zhHtml, /row-arity@3/)
  const enHtml = renderToStaticMarkup(createElement(GraphNotices, props(tEn)))
  assert.match(enHtml, /Node table cannot be decoded/)
  assert.doesNotMatch(enHtml, /[\u4e00-\u9fa5]/)
})

test('R4 NodeCard 展开态渲染「插入 @ 引用」按钮并触发回调（不自动提交）', async () => {
  const rtl = await loadRtl()
  const inserted: string[] = []
  try {
    const { container } = rtl.render(createElement(NodeCard, {
      node: {
        id: 'W2.1',
        label: 'deep-dive',
        subject: '深挖 Host 投影',
        ownerName: 'analyst-1',
        status: 'unplanned',
        blockedBy: ['W1.1'],
        state: { text: 'plan-only', icon: '○', color: 'var(--dsw-alias-label-secondary)' },
      },
      expanded: true,
      onToggle: () => {},
      copied: false,
      onCopy: () => {},
      inserted: false,
      onInsertRef: () => { inserted.push('@drt_demo/W2.1 ') },
      children: [],
      childStateOf: () => ({ text: 'plan-only', icon: '○', color: 'var(--dsw-alias-label-secondary)' }),
      leadSessionId: 'lead-1',
      useSessions: selector => selector({ phase: 'ready', ids: [], byId: {}, projectionsBySession: {} }),
      useSessionStatus: selector => selector(new Map()),
      boundSlug: 'demo',
      t: tZh,
    }))
    const insertBtn = container.querySelector('[data-testid="graph-insert-ref"]')
    assert.ok(insertBtn !== null, '展开的图谱节点卡应渲染「插入 @ 引用」按钮')
    rtl.fireEvent.click(insertBtn)
    assert.deepEqual(inserted, ['@drt_demo/W2.1 '])
  } finally {
    rtl.cleanup()
  }
})

test('UI-18 / UX-12 GraphNotices 交付态折叠 plan 结构提示；NodeCard 展开态不重复 deps/depth', () => {
  const collapsedHtml = renderToStaticMarkup(createElement(GraphNotices, {
    planIssues: [{ kind: 'table-invalid', nodeId: '*', message: 'legacy format note' }],
    attention: [],
    delivered: true,
    onFocusTask: () => {},
    t: tZh,
  }))
  assert.match(collapsedHtml, /data-testid="graph-plan-issues-collapsed"/)
  assert.match(collapsedHtml, /<details/)

  const emptyCell = { state: 'missing-cell' as const, line: 1 }
  const planCells = {
    id: emptyCell,
    parent: emptyCell,
    lifecycle: emptyCell,
    kind: emptyCell,
    question: emptyCell,
    ownerrole: emptyCell,
    deps: emptyCell,
    output: emptyCell,
    acceptance: emptyCell,
    budget: emptyCell,
    depth: emptyCell,
    taskid: emptyCell,
  }
  const nodeHtml = renderToStaticMarkup(createElement(NodeCard, {
    node: {
      id: 'W2.1', label: 'deep-dive', subject: '验证节点去重', ownerName: 'analyst-1',
      status: 'completed', blockedBy: ['W1.1'],
      planNode: {
        id: 'W2.1', cells: planCells, kind: 'deep-dive', deps: ['W1.1'], depth: 'deep', ownerRole: 'analyst-1',
        question: '核查核心指标', output: 'evidence/e1.md', acceptance: '两源交叉',
      },
      state: { text: '完成', icon: '●', color: 'var(--dsw-alias-state-success-primary)' },
    },
    expanded: true,
    onToggle: () => {}, copied: false, onCopy: () => {},
    children: [], childStateOf: () => ({ text: '未知', icon: '○', color: 'var(--dsw-alias-label-secondary)' }),
    leadSessionId: 'lead-1',
    useSessions: selector => selector({ phase: 'ready', ids: [], byId: {}, projectionsBySession: {} }),
    useSessionStatus: selector => selector(new Map()),
    boundSlug: 'demo', t: tZh,
  }))
  const depMatches = nodeHtml.match(/W1\.1/g) ?? []
  assert.equal(depMatches.length, 1, `展开态不应重复渲染依赖 W1.1：${nodeHtml}`)
  assert.match(nodeHtml, /核查核心指标/)
})
