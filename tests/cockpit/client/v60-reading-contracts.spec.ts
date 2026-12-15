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
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { FinalToolbarProps } from '../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx'

const stubAs = <T>(value: Partial<T>): T => value as T

const makeUiTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => interpolate(String(table[key]), params)
const tZh = makeUiTranslator(zh)
const { render, fireEvent, cleanup, act } = await loadRtl()

async function flushUiHelper(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise(r => setTimeout(r, 15)) })
}
const { FinalToolbar } = await import('../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx')
// 必填字段给足默认值：不用 `{} as T` 兜底（type-aware lint 禁多余断言，也免掩盖字段漂移）。
const baseToolbarProps: FinalToolbarProps = {
  displayedPath: 'drt_demo/final/readable-v1.md', view: 'reader', showingReader: true, hasReader: true,
  hasAudit: true, claimsCount: 10, stateText: '读者版 v1', stateWarn: false, draftToggleLabel: null,
  isFullscreen: false,
  onToggleFullscreen: () => {}, onOpenProcess: () => {}, onChangeView: () => {},
  onToggleDraft: () => {}, onToggleToc: () => {}, onOpenSplitStatus: () => {}, t: tZh,
}
function toolbarProps(overrides: Partial<FinalToolbarProps> = {}): FinalToolbarProps {
  return { ...baseToolbarProps, ...overrides }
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

// ── S3：「过程」直达推理脉络 ──
// 负例留证 2026-12-09：终稿工具栏「过程」过去只打开「研究状态」（进度与覆盖视图），
// 好奇心重的用户要多点一下才能看到内部流程（研究题 calm-report-reading 走查第 6 站）。
// 红配方：把 ResearchFinalTab 的 openProcessFlow 回退成 openStatusPane 兜底。
test('V6.0 S3：点「过程」走注入的 openProcess（直达推理脉络），不再落回 openStatus', async () => {
  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const { SessionId: Sid } = await import('@deepseek-ai/dsh-session/types')
  const run = makeMaliciousRunSource({ tree: { drt_demo: { final: { 'v1.md': '# v1\n\n正文\n' } } } })
  const openProcessCalls: number[] = []
  const openStatusCalls: unknown[] = []
  const view = rtl.render(createElement(ResearchFinalTab, stubAs<Parameters<typeof ResearchFinalTab>[0]>({
    sessionId: Sid('s1'),
    t: tZh,
    useTabInfo: () => stubAs<SidebarRightTabInfo>({
      sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen: false }),
      panel: stubAs<SidebarRightTabInfo['panel']>({ isFloating: false }),
      tab: stubAs<SidebarRightTabInfo['tab']>({
        navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address: 'dsh-resource://file/session/s1/drt_demo/final/v1.md' }),
        visible: true,
        actions: stubAs<SidebarRightTabInfo['tab']['actions']>({ openTab: () => {}, bindCommands: () => () => {} }),
      }),
    }),
    runSource: () => run.source,
    openStatus: (opts) => { openStatusCalls.push(opts ?? {}) },
    openProcess: () => { openProcessCalls.push(1) },
  })))
  try {
    await flushUiHelper()
    const processBtn = [...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes(zh.finalProcess))
    assert.ok(processBtn !== undefined, '「过程 →」按钮在场')
    fireEvent.click(processBtn)
    assert.deepEqual(openProcessCalls, [1], 'V6.0 S3：过程直达推理脉络（openProcess）')
    assert.deepEqual(openStatusCalls, [], '不再落回 openStatus 的进度与覆盖视图')
  } finally { rtl.cleanup() }
})

// ── S4：待决定不打断 ──
// 负例留证 2026-12-09：useStatusFeed 在 HITL 挂起 false→true 时自动 revealStatusTab
// （avoidFullscreenOcclusion），把正在读的终稿切走（走查第 8 站）。
// 红配方：恢复 useStatusFeed 里挂起迁移时的 revealStatusTab(...) 调用。
test('V6.0 S4：HITL 挂起到达时状态页不再自动抢跳（revealStatusTab 零调用）', async () => {
  const { ResearchStatusTab } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  const rtl = await loadRtl()
  const { SessionId: Sid } = await import('@deepseek-ai/dsh-session/types')
  const revealCalls: unknown[] = []
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const runLive = makeMaliciousRunSource({ tree: { drt_demo: { 'question.md': '# Q\n\n课题\n', final: { 'v1.md': '# v1\n\n正文\n' } } } })
  const queue: unknown[] = []
  let closed = false
  const follow = async function* () {
    yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_demo/question.md' } } }] }
    while (!closed) {
      while (queue.length > 0) { const ev = queue.shift(); if (ev !== undefined) yield { kind: 'event', event: ev } }
      await new Promise(r => setTimeout(r, 8))
    }
  }
  rtl.render(createElement(ResearchStatusTab, stubAs<Parameters<typeof ResearchStatusTab>[0]>({
    sessionId: Sid('s-live'),
    t: tZh,
    follow: follow as never,
    runSource: () => runLive.source,
    revealStatusTab: (opts) => { revealCalls.push(opts ?? {}) },
    openFinal: () => {},
    useSession: sel => sel(stubAs({})),
    useSessions: sel => sel(stubAs<SessionListState>({ projectionsBySession: {} })),
    useSessionStatus: sel => sel(stubAs(new Map())),
  }) as never))
  try {
    await flushUiHelper()
    assert.deepEqual(revealCalls, [], '前置：初始挂载不触发 reveal')
    queue.push({ type: 'tool/call', seq: 2, time: 2, data: { callId: 'ask1', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl2_delivery', header: '交付审阅' }] } } })
    await new Promise(r => setTimeout(r, 120))
    assert.deepEqual(revealCalls, [], 'V6.0 S4：挂起到达不自动抢跳——用户在读什么就留在哪里（侧栏角标 + 问卡在对话里）')
  } finally { closed = true; rtl.cleanup() }
})

// ── S4：全屏阅读时的待决定横幅 + 去回答 ──
test('V6.0 S4：全屏读报告时 HITL 挂起 → 顶部一条提示；「去回答」退出全屏回到对话', async () => {
  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const { SessionId: Sid } = await import('@deepseek-ai/dsh-session/types')
  const run = makeMaliciousRunSource({ tree: { drt_demo: { final: { 'v1.md': '# v1\n\n正文\n' } } } })
  const fsCalls: number[] = []
  const follow = async function* () {
    yield { kind: 'history', events: [
      { type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_demo/final/v1.md' } } },
      { type: 'deliverables/presented', seq: 2, time: 2, data: { files: [{ path: 'drt_demo/final/v1.md' }] } },
    ] }
    yield { kind: 'event', event: { type: 'tool/call', seq: 3, time: 3, data: { callId: 'ask1', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl2_delivery', header: '交付审阅' }] } } } }
  }
  const view = rtl.render(createElement(ResearchFinalTab, stubAs<Parameters<typeof ResearchFinalTab>[0]>({
    sessionId: Sid('s1'),
    t: tZh,
    useTabInfo: () => stubAs<SidebarRightTabInfo>({
      sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen: true }),
      panel: stubAs<SidebarRightTabInfo['panel']>({ isFloating: false }),
      tab: stubAs<SidebarRightTabInfo['tab']>({
        navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address: 'dsh-resource://file/session/s1/drt_demo/final/v1.md' }),
        visible: true,
        actions: stubAs<SidebarRightTabInfo['tab']['actions']>({ openTab: () => {}, bindCommands: () => () => {} }),
      }),
    }),
    runSource: () => run.source,
    follow: follow as never,
    toggleFullscreen: () => { fsCalls.push(1) },
  })))
  try {
    await flushUiHelper()
    const banner = view.container.querySelector('[data-testid="final-hitl-notice"]')
    assert.ok(banner !== null, 'V6.0 S4：全屏阅读时 HITL 挂起出顶部提示')
    assert.match(banner.textContent ?? '', new RegExp(zh.finalHitlPendingNotice.slice(0, 6)))
    const goBtn = view.container.querySelector('[data-testid="final-hitl-go"]')
    assert.ok(goBtn !== null, '提示带「去回答」')
    fireEvent.click(goBtn)
    assert.deepEqual(fsCalls, [1], '去回答 = 退出全屏回对话（问卡在那里）')
  } finally { rtl.cleanup() }
})
