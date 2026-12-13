// defaults-ui.spec.ts — 项目默认按钮/面板的静态渲染（keyless；组件行为之外的最便宜截面）。
//
// 保障面（issue A8）：按钮四态文案、面板标题/方法行/深度/输出/读者/来源/清除/自动说明；
// 交互写盘由 client-load.entry 真浏览器覆盖，本文件只钉渲染与字典 key。
// 反证：把按钮 auto 分支改回「设置」、或删掉面板的「自动 = 字段省略」说明 → 红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { installClientDom } from '../client-dom-helpers.ts'
import { DefaultsButton, type DefaultsButtonProps } from '../../../packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx'

installClientDom()
import { DefaultsPanel } from '../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx'
import type { DefaultsSnapshot, DefaultsStore } from '../../../packages/deep-research-pack/src/client/defaults/store.ts'
import { emptyDefaults, parseDefaults } from '../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales/zh.ts'

const S1 = SessionId('s1')
const zhTable: Readonly<Record<string, string>> = zh
const t = (key: string, params: Record<string, unknown> = {}): string =>
  String(zhTable[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const snapshot = (overrides: Partial<DefaultsSnapshot> = {}): DefaultsSnapshot => ({
  phase: 'ready',
  value: emptyDefaults(),
  problems: [],
  warnings: [],
  methodDefault: null,
  methodConflict: false,
  methodRead: 'absent',
  revision: 0,
  pending: false,
  outcome: null,
  ...overrides,
})

const storeOf = (value: DefaultsSnapshot): DefaultsStore => ({
  subscribe: () => () => {},
  getSnapshot: () => value,
  cachedSessionIds: () => [],
  refresh: async () => {},
  setPatch: async () => {},
  unset: async () => {},
  clear: async () => {},
  dispose: () => {},
})

const button = (value: DefaultsSnapshot) => renderToStaticMarkup(createElement(DefaultsButton, stubAs<DefaultsButtonProps>({
  sessionId: S1, store: storeOf(value), openConfig: () => {}, t,
})))

test('按钮四态：纯自动静默隐身 / 方法 X / 已设 N 项 / 需检查', () => {
  assert.equal(button(snapshot()), '', 'V5.5 零困惑原则：纯默认自动态不在输入框旁挂噪音胶囊')
  assert.equal(button(snapshot({ phase: 'loading' })), '', '加载中无异常时不闪烁展示胶囊')
  assert.match(button(snapshot({ methodDefault: '格局调研' })), /研究默认：方法 格局调研/)
  const parsed = parseDefaults(JSON.stringify({ schema: 1, effort: 'deep', output: { shape: 'full_report' } }))
  assert.match(button(snapshot({ value: parsed.value, revision: 1 })), /研究默认：已设 2 项/)
  const invalid = snapshot({ problems: [{ field: 'effort', code: 'invalid', detail: 'bad' }] })
  assert.match(button(invalid), /研究默认：需检查/)
})

test('面板渲染：自动态、方法/深度/输出/读者/来源/清除/自动说明都在', () => {
  const html = renderToStaticMarkup(createElement(DefaultsPanel, {
    sessionId: S1, store: storeOf(snapshot()), t,
  }))
  for (const marker of ['项目默认', '方法', '自动（按题型推荐）', 'defaults-depth', 'defaults-output-shape', 'defaults-audience', 'defaults-source-official', 'defaults-authority', 'defaults-recency', '清除本项目默认', '自动 = 字段省略']) {
    assert.ok(html.includes(marker), `面板缺 ${marker}`)
  }
  assert.match(html, /由 Lead 按题型判断/)
})

test('面板渲染：显式值进入控件（depth/shape/audience/families）', () => {
  const parsed = parseDefaults(JSON.stringify({
    schema: 1, revision: 2, effort: 'deep',
    output: { shape: 'full_report', audience: '决策层' },
    source: { families: ['official'], authority: 'primary', recency: '12m' },
  }))
  const html = renderToStaticMarkup(createElement(DefaultsPanel, {
    sessionId: S1, store: storeOf(snapshot({ value: parsed.value, revision: 2 })), t,
  }))
  assert.match(html, /value="deep"/)
  assert.match(html, /value="full_report"/)
  assert.match(html, /value="决策层"/)
  assert.match(html, /aria-pressed="true"[^>]*>官方|官方/)
  assert.match(html, /v2/)
})

// 负例留证 2026-11-27：BUG-462——DefaultsButton 同时渲染 <Tooltip> 与原生 <button title={tooltip}> 造成双浮窗。
// 红配方：把 title={tooltip} 放回 DefaultsButton.tsx 的 <button> 上 → 本例红。
test('BUG-462 DefaultsButton：渲染按钮不带原生 title 属性（保留 aria-label 与外层 Tooltip）', () => {
  const parsed = parseDefaults(JSON.stringify({ schema: 1, effort: 'deep' }))
  const html = button(snapshot({ value: parsed.value, methodDefault: '格局调研', revision: 1 }))
  assert.match(html, /data-testid="deep-research-defaults"/)
  assert.match(html, /aria-label="[^"]+格局调研/)
  assert.doesNotMatch(html, /\stitle="/, 'DefaultsButton <button> 不得再带重复的原生 title 属性')
})
