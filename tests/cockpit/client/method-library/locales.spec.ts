import { methodNameIssue } from '../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
// locales.spec.ts — 插件 UI 的中英文对账（BUG-055 的机械守卫）。
//
// 为什么存在：2026-11-11 用户报障 = 方法库面板 tab 名是英文、按钮/空态却是中文（半套 i18n）。
// 字典与 `t()` 先在位并不意味着覆盖：任何组件都能绕过字典写死中文。本文件钉三件：
//   ① zh / en 键集一致、值非空、占位符集合逐个键一致（漏译 = 红）；
//   ② en 值里不出现 CJK（"英文字典里混中文" = 红）；
//   ③ 关键视图在英文 locale 下渲染出的 HTML 不含 CJK（组件绕过字典 = 红）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { BuiltinView, EditorView, LibraryRow, ReadMineView, SourceSelectionView } from '../../../../packages/deep-research-pack/src/client/method-library/index.ts'
import { builtinLibraryEntry } from '../../../../packages/deep-research-pack/src/client/method-library/model.ts'
import { BUILTIN_PREFERENCES } from '../../../../packages/deep-research-pack/src/lib/shared/config-tables.ts'
import { SousaHeroBrand, SousaName } from '../../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx'

const CJK = /[\u4e00-\u9fa5]/
const placeholders = (text: string): string[] => [...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(m => m[1]!).sort()

const zhDict: Readonly<Record<string, string>> = zh
const enDict: Readonly<Record<string, string>> = en

/** 与 DSH translate 同形的占位符插值；缺参原样留 `{k}`（对账更容易看出漏参）。 */
const tEn: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String(enDict[key]), params)
const tZh: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String(zhDict[key]), params)
const stripTags = (html: string): string => html.replace(/<[^>]*>/g, '')

// 负例留证 2026-11-11：BUG-055——修复前方法库面板半套 i18n（英文 tab 下按钮/空态仍渲染中文或字典漏键）；
// 任删一个 en 键或在英文视图硬编码中文即红。
test('zh / en 键集一致、值非空、占位符集合逐键一致（BUG-055）', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort(), '英文/中文字典键集必须一致（漏译 = 半套 i18n）')
  for (const key of Object.keys(zh)) {
    const zVal = zhDict[key] ?? ''
    const eVal = enDict[key] ?? ''
    assert.ok(zVal.trim() !== '', `zh.${key} 为空`)
    assert.ok(eVal.trim() !== '', `en.${key} 为空`)
    assert.deepEqual(placeholders(eVal), placeholders(zVal), `${key} 的占位符集合中英不一致`)
  }
})

test('英文值里不出现 CJK', () => {
  const bad = Object.entries(en).filter(([, value]) => CJK.test(value)).map(([key]) => key)
  assert.deepEqual(bad, [], `这些英文翻译仍是中文：${bad.join(', ')}`)
})

test('英文 locale 下：方法库关键视图不渲染任何中文', () => {
  const sections = { source: 'Official first', verify: 'Cross-check two sources', report: 'Conclusions first', limit: 'No coverage claims' }
  const renders = {
    LibraryRow: renderToStaticMarkup(createElement(LibraryRow, { name: 'Fact check', summary: 'Verify a claim', isDefault: true, selected: true, t: tEn, onSelect() {} })),
    ReadMineView: renderToStaticMarkup(createElement(ReadMineView, {
      entry: { name: 'Fact check', provenance: 'My library', isDefault: false, legacyText: null, sections },
      pendingDelete: 'Fact check', sending: false, t: tEn,
      onEdit() {}, onPendingDelete() {}, onRemove() {}, onSetDefault() {}, onClearDefault() {},
    })),
    EditorView: renderToStaticMarkup(createElement(EditorView, {
      mode: 'new', sending: false, t: tEn,
      draft: { name: 'Fact check', provenance: null, legacyText: null, sections },
      onNameChange() {}, onSectionChange() {}, onSave() {}, onCancel() {},
    })),
    BuiltinView: renderToStaticMarkup(createElement(BuiltinView, {
      entry: { name: 'Landscape', summary: 'Map who is doing what', sections }, onUse() {}, t: tEn,
    })),
  }
  for (const [name, html] of Object.entries(renders)) {
    const hit = html.match(new RegExp(CJK.source + '[^<]*'))
    assert.equal(hit, null, `${name} 在英文 locale 下仍渲染中文：${hit?.[0] ?? ''}`)
  }
})

// 负例留证 2026-11-12：BUG-069——此前本文件的 BuiltinView 只用合成英文 entry，真实
// BUILTIN_PREFERENCES（中文 canonical）从未被渲染，所以「en 界面内置内容整片中文」一直绿。
// 红配方：把 views.tsx 的 BuiltinView/SourceSelectionView 退回直接渲染 entry.name/sections →
// 下面的真实数据渲染断言红；把 SourceSelectionView 的内置候选项退回 entry.name → 同红。
test('BUG-069 英文 locale 下：真实 BUILTIN_PREFERENCES 渲染 BuiltinView / SourceSelectionView 零 CJK', () => {
  const renders: Record<string, string> = {}
  for (const entry of BUILTIN_PREFERENCES) {
    renders[`BuiltinView:${entry.name}`] = renderToStaticMarkup(createElement(BuiltinView, {
      entry: { ...builtinLibraryEntry(entry, tEn('builtinReadOnly')), summary: entry.summary }, onUse() {}, t: tEn,
    }))
  }
  const builtinChoices = BUILTIN_PREFERENCES.map(entry => builtinLibraryEntry(entry, tEn('builtinReadOnly')))
  renders.SourceSelectionView = renderToStaticMarkup(createElement(SourceSelectionView, {
    builtinChoices,
    runNames: [],
    runState: 'idle',
    selectedRunLoading: false,
    onCancelRunRead() {},
    selectedBuiltin: builtinChoices[4] ?? null,
    selectedRun: null,
    onSelectBuiltin() {},
    onSelectRun() {},
    onLoadRuns() {},
    onStartBlank() {},
    onStartBuiltin() {},
    onStartRun() {},
    onCancel() {},
    t: tEn,
  }))
  for (const [name, html] of Object.entries(renders)) {
    const hit = html.match(new RegExp(CJK.source + '[^<]*'))
    assert.equal(hit, null, `${name} 在英文 locale 下仍渲染中文：${hit?.[0] ?? ''}`)
  }
  assert.ok((renders[`BuiltinView:${BUILTIN_PREFERENCES[4]!.name}`] ?? '').includes('Timeline &amp; signals'), '真实内置条目应渲染英文显示名')
})


// 负例留证 2026-11-12：BUG-068——修复前品牌组件硬编码英文，品牌槽也未声明 locale。
// 还原法 = 组件退回硬编码英文、槽注册去掉 locale。
test('BUG-068 品牌名随 locale：zh=Sousa 深度研究 / en=Sousa Deep Research', () => {
  const zhBrand = renderToStaticMarkup(createElement(SousaName, { t: tZh }))
  const enBrand = renderToStaticMarkup(createElement(SousaName, { t: tEn }))
  assert.equal(stripTags(zhBrand), 'Sousa 深度研究')
  assert.equal(stripTags(enBrand), 'Sousa Deep Research')
  // 侧栏品牌槽 24px 定高：长名必须单行（折行会被裁）——BUG-069 的现场回归。
  for (const html of [zhBrand, enBrand]) assert.match(html, /white-space:nowrap/, '品牌名必须单行渲染')
  assert.equal(zh.brandName, 'Sousa 深度研究')
  assert.equal(en.brandName, 'Sousa Deep Research')
  assert.ok(zh.startTitle.startsWith('Sousa 深度研究 · '), '首屏标题前缀用同一品牌名')
  assert.ok(en.startTitle.startsWith('Sousa Deep Research · '), '英文首屏标题前缀用同一品牌名')
})

test('Hero 品牌槽 SousaHeroBrand 随 locale 切换并保留 svg className（先红后绿）', () => {
  const zhHero = renderToStaticMarkup(createElement(SousaHeroBrand, { t: tZh, size: 34, className: 'host-swim-mark' }))
  const enHero = renderToStaticMarkup(createElement(SousaHeroBrand, { t: tEn, size: 34, className: 'host-swim-mark' }))
  assert.match(zhHero, /<svg[^>]*class="host-swim-mark"/)
  assert.match(enHero, /<svg[^>]*class="host-swim-mark"/)
  assert.equal(stripTags(zhHero), 'Sousa 深度研究研究助手')
  assert.equal(stripTags(enHero), 'Sousa Deep ResearchResearch Assistant')
  assert.equal(CJK.test(stripTags(enHero)), false, '英文 Hero 品牌不得含 CJK')
  assert.equal(zh.heroBrandTitle, 'Sousa 深度研究')
  assert.equal(en.heroBrandTitle, 'Sousa Deep Research')
  assert.equal(zh.heroBrandBadge, '研究助手')
  assert.equal(en.heroBrandBadge, 'Research Assistant')
})


// 负例留证 2026-11-13：BUG-115——zh namePlaceholder 示例本身被名称校验拒绝。
test('BUG-115 zh 名称占位符示例必须能通过方法名校验', () => {
  const example = zh.namePlaceholder.replace(/^例如：/, '').trim()
  assert.equal(methodNameIssue(example), null, example)
})
