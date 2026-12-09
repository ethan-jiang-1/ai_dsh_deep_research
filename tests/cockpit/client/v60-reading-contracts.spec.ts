// v60-reading-contracts.spec.ts — V6.0 S1「读报告不被带走」契约。
//
// 负例留证 2026-12-09：V5.5 铁律 1/3 落地成「点报告即整屏」，用户实机反馈换话题被反复跳走、
// 起点消失（研究题 calm-report-reading；issue 2026-12-09-v60-calm-return-experience）。
// 红配方：S1——恢复 openSessionFinal 的 preferFullscreen 默认 / maybeAutoFullscreen；
// 或把 FinalToolbar 的「专注阅读」改回裸图标、删掉 Esc 与「回到进入前位置」的语义。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { interpolate } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { loadRtl } from '../client-dom-helpers.ts'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { FinalToolbarProps } from '../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx'

const stubAs = <T>(value: Partial<T>): T => value as T

const makeUiTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => interpolate(String(table[key]), params)
const tZh = makeUiTranslator(zh)
const { render, fireEvent, cleanup } = await loadRtl()
const { FinalToolbar } = await import('../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx')
function toolbarProps(overrides: Partial<FinalToolbarProps> = {}): FinalToolbarProps {
  return { ...({} as FinalToolbarProps),
    displayedPath: 'drt_demo/final/readable-v1.md', view: 'reader', showingReader: true,
    hasAudit: true, claimsCount: 10, stateText: '读者版 v1', stateWarn: false, draftToggleLabel: null,
    onToggleFullscreen: () => {}, onOpenProcess: () => {}, onChangeView: () => {},
    onToggleDraft: () => {}, onToggleToc: () => {}, onOpenSplitStatus: () => {}, t: tZh,
    ...overrides } as FinalToolbarProps
}

test('V6.0 S1：并排态终稿工具栏渲染带字的「专注阅读」主按钮（不是裸图标）', async () => {
  const fired: number[] = []
  const view = render(createElement(FinalToolbar, toolbarProps({ onToggleFullscreen: () => { fired.push(1) } })))
  try {
    const btn = view.container.querySelector('[data-testid="final-focus-reading"]') as HTMLButtonElement | null
    assert.ok(btn !== null, 'V6.0：并排态必须有 data-testid=final-focus-reading 的「专注阅读」按钮')
    assert.match(btn.textContent ?? '', new RegExp(zh.finalFocusReading), '按钮必须带字（zh.finalFocusReading），不是裸图标')
    fireEvent.click(btn)
    assert.deepEqual(fired, [1], '点击进入专注（用户主动）')
  } finally { cleanup() }
})

test('V6.0 S1：全屏态退路收敛为「返回」+ Esc 提示，不再渲染第二个同义全屏切换图标', async () => {
  const exits: string[] = []
  const view = render(createElement(FinalToolbar, toolbarProps({ isFullscreen: true, onToggleFullscreen: () => { exits.push('fs') } })))
  try {
    const back = view.container.querySelector('[data-testid="final-back-to-chat"]') as HTMLButtonElement | null
    assert.ok(back !== null, '全屏态保留「返回」按钮')
    assert.match(back.textContent ?? '', /返回/)
    // 布尔形态（assert.equal(<JSDOM 节点>, null) 失败路径会深比较 DOM 令 fork OOM——BUG-710 同款写法）
    const dupToggle = view.container.querySelector('[data-testid="final-fullscreen-toggle"]')
    assert.equal(dupToggle === null, true, 'V6.0：全屏态不再渲染第二个同义的全屏切换图标（宿主自带图标除外）')
    fireEvent.click(back)
    assert.deepEqual(exits, ['fs'])
    assert.match(view.container.textContent ?? '', /Esc/, '退路提示里写明 Esc')
  } finally { cleanup() }
})

test('V6.0 S1：点终稿不自动整屏——createRightbarNav 不再暴露自动整屏路径（旧 maybeAutoFullscreen 已退役）', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const resources: string[] = []
  let fsToggled = 0
  const origWidth = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  try {
    const host = stubAs<Parameters<typeof createRightbarNav>[0] & { commandTarget: () => { pane: string }; toggleFullscreen: () => void }>({
      mounted: { getSnapshot: () => SessionId('s1'), subscribe: () => () => {} },
      isExpanded: () => true,
      toggleExpanded: () => {},
      openResource: (addr: string) => { resources.push(addr) },
      openTab: () => {},
      commandTarget: () => ({ pane: 'p1' }),
      toggleFullscreen: () => { fsToggled += 1 },
    })
    const nav = createRightbarNav(host, { openSession: () => {} }, () => {})
    assert.equal('rearmAutoFullscreen' in nav, false, 'V6.0：自动整屏与其重算面整体退役（不再有 rearmAutoFullscreen）')

    nav.openSessionFinal(SessionId('s1'), 'drt_a/final/v1.md')
    nav.openSessionFinal(SessionId('s1'), 'drt_b/final/v1.md')
    await Promise.resolve()
    assert.equal(fsToggled, 0, 'V6.0：打开报告从不自动整屏')
    assert.equal(resources.length, 2, '报告照常在右栏打开')
    nav.dispose()
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth })
  }
})
