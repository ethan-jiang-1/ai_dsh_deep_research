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
import { DefaultsButton } from '../../../packages/deep-research-pack/src/client/defaults/index.ts'

installClientDom()
import { DefaultsPanel } from '../../../packages/deep-research-pack/src/client/defaults/index.ts'
import type { DefaultsSnapshot, DefaultsStore } from '../../../packages/deep-research-pack/src/client/defaults/store.ts'
import { emptyDefaults, parseDefaults } from '../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales/zh.ts'

const S1 = SessionId('s1')
const zhTable: Readonly<Record<string, string>> = zh
const t = (key: string, params: Record<string, unknown> = {}): string =>
  String(zhTable[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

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

import { makeGlobalStandardProps, makeSessionStandardProps } from '../client-fixture-helpers.ts'
const button = (value: DefaultsSnapshot) => renderToStaticMarkup(createElement(DefaultsButton, {
  ...makeGlobalStandardProps(),
  ...makeSessionStandardProps(S1),
  store: storeOf(value),
  openConfig: () => {},
  t,
}))

test('按钮三态与协议未锁门控（V7 M6/M13）：纯自动（含健康方法默认）隐身 / 3 轴直接摘要 / 需检查 / 锁后隐身', () => {
  assert.equal(button(snapshot()), '', 'V5.5/V7 零困惑原则：纯默认自动态不在输入框旁挂噪音胶囊')
  assert.equal(button(snapshot({ phase: 'loading' })), '', '加载中无异常时不闪烁展示胶囊')
  assert.equal(
    button(snapshot({ methodDefault: '格局调研' })),
    '',
    'M13：健康〔默认偏好〕但 3 轴全自动时，不再点亮开题默认胶囊',
  )
  const parsed2 = parseDefaults(JSON.stringify({ schema: 1, effort: 'deep', output: { shape: 'full_report' } }))
  assert.match(button(snapshot({ value: parsed2.value, revision: 1 })), /开题默认：深度档 · 完整报告/)
  const parsed3 = parseDefaults(JSON.stringify({
    schema: 1, effort: 'deep', output: { shape: 'full_report', audience: '决策层' }, source: { authority: 'primary' },
  }))
  assert.match(button(snapshot({ value: parsed3.value, revision: 1 })), /开题默认：深度档 · 完整报告 \+2/)
  const invalid = snapshot({ problems: [{ field: 'effort', code: 'invalid', detail: 'bad' }] })
  assert.match(button(invalid), /开题默认需检查/)
  const conflict = snapshot({ methodConflict: true, methodRead: 'ok' })
  assert.match(button(conflict), /开题默认需检查/)

  // 协议已锁或 ask 挂起时返回 null
  const seeded = snapshot({ value: parsed2.value, revision: 1 })
  const sessionsWith = (phase: 'idle' | 'intake' | 'hitl_pending' | 'running' | 'delivered', slug: string | null) => ({
    getSnapshot: () => ({
      ids: [S1],
      byId: {
        [S1]: {
          id: S1,
          projectionValues: {
            researchRun: { schemaVersion: 1 as const, slug, phase, hitlKind: null, deliveredPath: null, updatedAt: 1 },
          },
        },
      },
    }),
    subscribe: () => () => {},
  })
  const buttonWith = (
    value: DefaultsSnapshot,
    sessions: ReturnType<typeof sessionsWith>,
  ) => renderToStaticMarkup(createElement(DefaultsButton, {
    ...makeGlobalStandardProps(),
    ...makeSessionStandardProps(S1),
    store: storeOf(value),
    sessions,
    openConfig: () => {},
    t,
  }))
  assert.match(buttonWith(seeded, sessionsWith('intake', null)), /开题默认：深度档 · 完整报告/)
  assert.equal(buttonWith(seeded, sessionsWith('hitl_pending', null)), '', 'ask 挂起期退场交给 2A 右栏')
  assert.equal(buttonWith(seeded, sessionsWith('running', 'topic-a')), '', '协议锁定推进期永久退场')
  assert.equal(buttonWith(seeded, sessionsWith('delivered', 'topic-a')), '', '已交付阶段不得显示下一场默认胶囊')
})

test('面板渲染：自动态、引导条、深度/输出/读者/来源/清除/自动说明都在且无只读方法行', () => {
  const html = renderToStaticMarkup(createElement(DefaultsPanel, {
    sessionId: S1, store: storeOf(snapshot()), t,
  }))
  assert.equal(html.includes('data-testid="defaults-method"'), false, 'M13：不得再在开题默认保留只读方法行')
  for (const marker of ['本项目开题默认', 'defaults-method-guidance', 'defaults-depth', 'defaults-output-shape', 'defaults-audience', 'defaults-source-official', 'defaults-authority', 'defaults-recency', '清除开题默认', '怎么查和写归方法库']) {
    assert.ok(html.includes(marker), `面板缺 ${marker}`)
  }
  assert.match(html, /下场全部按题自动推荐/)
  const conflictHtml = renderToStaticMarkup(createElement(DefaultsPanel, {
    sessionId: S1, store: storeOf(snapshot({ methodConflict: true, methodRead: 'ok' })), onOpenMethodLibrary: () => {}, t,
  }))
  assert.match(conflictHtml, /data-testid="defaults-method-conflict"/)
  assert.match(conflictHtml, /管理方法库/)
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
  assert.match(html, /data-testid="defaults-depth"[^>]*data-value="deep"/)
  assert.match(html, /value="full_report"/)
  assert.match(html, /value="决策层"/)
  assert.match(html, /aria-pressed="true"[^>]*>.*官方|官方/)
  assert.match(html, /data-defaults-revision="2"/)
  assert.doesNotMatch(html, />v2</, 'UX-07：开题默认标题栏不再向读者裸露内部修订号 v2')
})

// 负例留证 2026-11-27：BUG-462——DefaultsButton 同时渲染 <Tooltip> 与原生 <button title={tooltip}> 造成双浮窗。
// 红配方：把 title={tooltip} 放回 DefaultsButton.tsx 的 <button> 上 → 本例红。
test('BUG-462 DefaultsButton：渲染按钮不带原生 title 属性（保留 aria-label 与外层 Tooltip）', () => {
  const parsed = parseDefaults(JSON.stringify({ schema: 1, effort: 'deep' }))
  const html = button(snapshot({ value: parsed.value, methodDefault: '格局调研', revision: 1 }))
  assert.match(html, /data-testid="deep-research-defaults"/)
  assert.match(html, /aria-label="[^"]+深度档/)
  assert.doesNotMatch(html, /\stitle="/, 'DefaultsButton <button> 不得再带重复的原生 title 属性')
})
