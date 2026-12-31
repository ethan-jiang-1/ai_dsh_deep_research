// 负例留证 2026-12-09：BUG-754——8 个透镜按钮同名；红配方：删 LensesView Button 的 aria-label → 本例红。
// research-hub-panel.spec.ts — 方案 A 全幅「方法库」main 面板 + LensesView 回归。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId, WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { ResearchHubPanelProps } from '../../../packages/deep-research-pack/src/client/research-hub/index.ts'
import type { MethodLibraryInjected } from '../../../packages/deep-research-pack/src/client/method-library/index.ts'
import { flushUi, loadRtl, makeTranslator } from '../client-dom-helpers.ts'

const { render, fireEvent, cleanup, act, screen } = await loadRtl()

const { ResearchHubIcon, ResearchHubPanel, LensesView } = await import('../../../packages/deep-research-pack/src/client/research-hub/index.ts')
const { MethodLibraryView } = await import('../../../packages/deep-research-pack/src/client/method-library/index.ts')

import {
  makeGlobalStandardProps,
  makeResearchHubPanelProps,
  makeSelectorHook,
  makeSessionSummary,
  makeWorkspaceSnapshot,
  makeWorkspaceView,
} from '../client-fixture-helpers.ts'

function wrapTranslator(table: Record<string, string>): (key: string, params?: Record<string, unknown>) => string {
  const base = makeTranslator(table)
  return (key: string, params?: Record<string, unknown>): string => {
    if (params === undefined) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

const tZh = wrapTranslator(zh)
const tEn = wrapTranslator(en)

function makeSessionsHook(state: Partial<SessionListState>): ResearchHubPanelProps['useSessions'] {
  const full: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {}, ...state }
  return selector => selector(full)
}

const EMPTY_SESSIONS = makeSessionsHook({})

const ONE_SESSION = makeSessionsHook({
  ids: [SessionId('s-hub')],
  byId: {
    [SessionId('s-hub')]: makeSessionSummary({
      id: SessionId('s-hub'),
      displayTitle: 'Main',
      cwd: '/ws/research',
      running: false,
      retainedBy: { mainView: 1 },
      blank: false,
      updatedAt: 1,
    }),
  },
})

const noopMethodLibrary: MethodLibraryInjected = {
  readLibrary: async () => ({ kind: 'absent' }),
  ensureCoach: async () => ({ id: SessionId('coach-1'), reference: { release() {} } }),
  sendCoach: async () => ({ ok: true }),
  watchCoach: async () => {},
  listDir: async () => [],
  readPreview: async () => ({ kind: 'absent' }),
}

afterEach(() => {
  cleanup()
})

test('方案 A ResearchHubIcon 与 ResearchHubPanel：无会话空态、无二级 Tab 栏、全幅直达方法库与 8 视角只读弹窗', async () => {
  const icon = render(createElement(ResearchHubIcon, { ...makeGlobalStandardProps(), size: 16, active: true }))
  assert.ok(icon.container.querySelector('svg'))
  cleanup()

  const noSessionPanel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: EMPTY_SESSIONS,
    backToChat: () => {},
    startResearch: () => {},
  })))
  assert.match(noSessionPanel.container.textContent ?? '', new RegExp(zh.hubMethodsNeedSession.slice(0, 12)))
  cleanup()

  const started: string[] = []
  const copied: string[] = []
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => { copied.push(text) } },
  })
  let switchedWs = 0
  try {
    const zhPanel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions: ONE_SESSION,
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard, onOpenLensesReference, hideTitle }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...noopMethodLibrary, registerLeaveGuard, onOpenLensesReference, hideTitle },
      ),
      chooseWorkspace: async () => { switchedWs += 1 },
      backToChat: () => {},
      startResearch: (prompt) => { started.push(prompt ?? '') },
    })))
    await flushUi(act)

    assert.equal(zhPanel.container.querySelector('#hub-tab-runs'), null, '方案 A 已移除 Hub 顶部的「研究档案」二级 Tab')
    assert.equal(zhPanel.container.querySelector('#hub-tab-defaults'), null, '方案 A 已移除 Hub 顶部的「开题默认」二级 Tab')
    assert.ok(zhPanel.container.querySelector('#hub-panel-methods') !== null, '面板直接渲染全幅方法库')
    assert.equal(
      [...zhPanel.container.querySelectorAll('strong')].some(el => el.textContent === zh.methodLibrary),
      false,
      'Wave 1 #04：Hub 顶栏已渲染「方法库」标题时，MethodLibraryView 内层不再重复渲染同名标题',
    )

    // BUG-741：保留紧凑顶部切换工作区入口
    const switchBtn = [...zhPanel.container.querySelectorAll('button')].find(b => b.textContent === zh.hubWorkspaceSwitch)
    assert.ok(switchBtn !== undefined, '全幅方法库顶栏须保留切换工作区入口')
    fireEvent.click(switchBtn)
    assert.equal(switchedWs, 1)

    const openLensesBtn = zhPanel.getByTestId('methods-open-lenses-ref')
    fireEvent.click(openLensesBtn)
    await flushUi(act)
    const modalBody = screen.getByTestId('hub-lenses-modal')
    assert.equal(modalBody.querySelectorAll('article').length, 8)
    fireEvent.change(screen.getByPlaceholderText(zh.hubSearchLenses), { target: { value: '监管' } })
    assert.equal(modalBody.querySelectorAll('article').length, 1)
    fireEvent.click(screen.getByTestId('lens-copy-prompt-btn'))
    await flushUi(act)
    assert.equal(copied.length, 1)
    assert.match(copied[0] ?? '', /监管与合规/)
    assert.equal(started.length, 0, '分析视角参考卡仅复制提示词，不自动发起研究会话')
    assert.equal(screen.getByTestId('lens-copy-prompt-btn').textContent, zh.hubLensCopied)
    cleanup()

    const enPanel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tEn,
      useSessions: ONE_SESSION,
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard, onOpenLensesReference }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...noopMethodLibrary, registerLeaveGuard, onOpenLensesReference },
      ),
      backToChat: () => {},
      startResearch: (prompt) => { started.push(prompt ?? '') },
    })))
    await flushUi(act)
    fireEvent.click(enPanel.getByTestId('methods-open-lenses-ref'))
    await flushUi(act)
    const enModal = screen.getByTestId('hub-lenses-modal')
    assert.equal(enModal.querySelectorAll('article').length, 8)
    assert.match(enModal.textContent ?? '', /Adversarial/)
  } finally {
    if (origClipboard !== undefined) Object.defineProperty(navigator, 'clipboard', origClipboard)
    cleanup()
  }
})

// 负例留证 2026-11-27：BUG-446——Hub 搜索框 Input 缺全宽类导致窄栏缩成半行；红配方：删 HubSearchInput className → 本例红。
// 负例留证 2026-12-09：BUG-754——8 个分析视角复制按钮必须各自带视角名，否则读屏听到 8 个同名按钮；红配方：删 aria-label → 本例红。
test('BUG-754 & BUG-446 LensesView：每个「复制使用提示」的 aria-label 两两不同且搜索 Input 挂载全宽类', () => {
  const { container } = render(createElement(LensesView, { t: tZh }))
  try {
    const labels = [...container.querySelectorAll('button[data-testid="lens-copy-prompt-btn"]')]
      .map(b => b.getAttribute('aria-label'))
      .filter((label): label is string => label !== null && label.includes(zh.hubLensCopyPrompt))
    assert.equal(labels.length, 8, `应渲染 8 个视角按钮，实际 ${labels.length}`)
    assert.equal(new Set(labels).size, 8, '视角按钮的 accessible name 必须两两不同')
    const input = container.querySelector('input')
    assert.ok(input !== null && (input.className.includes('searchInput') || input.closest('[class*="searchInput"]') !== null), 'LensesView 搜索 Input 必须挂载 searchInput 全宽类')
  } finally { cleanup() }
})

// 负例留证 2026-12-03：BUG-480 & BUG-524——方法库有未保存草稿时返回对话与跨面板离页守卫必须拦截；写盘进行中硬阻断并提示。
test('BUG-480 & BUG-524 ResearchHubPanel：脏草稿与在途写盘拦截返回对话并向外部注册共享离页守卫', async () => {
  const LIB = '## Alpha（2026-11-28，用户）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const saveHolder: { resolve: ((res: { readonly ok: boolean; readonly detail?: string }) => void) | null } = { resolve: null }
  let backCount = 0
  const methodLibrary: MethodLibraryInjected = {
    readLibrary: async () => ({ kind: 'ok', text: LIB }),
    ensureCoach: async () => ({ id: SessionId('coach-hub-480'), reference: { ready: Promise.resolve(), release: () => {} } }),
    sendCoach: async () => await new Promise((resolve) => { saveHolder.resolve = resolve }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    listDir: async () => [],
    readPreview: async () => ({ kind: 'absent' }),
  }
  const origConfirm = window.confirm
  const confirmCalls: Array<string | undefined> = []
  let confirmAnswer = false
  window.confirm = (msg) => { confirmCalls.push(msg); return confirmAnswer }
  const guardHolder: { current: (() => boolean) | null } = { current: null }
  try {
    const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions: ONE_SESSION,
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...methodLibrary, registerLeaveGuard },
      ),
      registerLeaveGuard: (fn) => { guardHolder.current = fn },
      backToChat: () => { backCount += 1 },
      startResearch: () => {},
    })))
    await flushUi(act)

    fireEvent.click(panel.container.querySelector('[data-method-new]')!)
    await flushUi(act)
    fireEvent.click(panel.getByRole('button', { name: zh.startFromScratch }))
    await flushUi(act)
    fireEvent.click(panel.getByRole('tab', { name: zh.formCheck }))
    await flushUi(act)
    fireEvent.change(panel.container.querySelector('[data-field="name"] input')!, { target: { value: 'UnsavedDraft' } })
    await flushUi(act)

    confirmAnswer = false
    fireEvent.click(panel.getByText(zh.hubBackToChat))
    assert.equal(confirmCalls.length, 1, '脏草稿点击返回对话必须触发 window.confirm')
    assert.equal(confirmCalls[0], zh.discardUnsaved)
    assert.equal(backCount, 0)
    assert.equal(guardHolder.current?.(), false, '外部导航询问离页守卫时取消确认必须返回 false')

    // 取消新建回到只读，再触发在途写盘（setDefault）→ 硬拦截并提示 hubMethodSavingBlocked
    confirmAnswer = true
    const cancelBtn = panel.container.querySelector('[data-method-summary-cancel]')
    assert.ok(cancelBtn instanceof HTMLButtonElement, '应存在方法编辑取消按钮')
    fireEvent.click(cancelBtn)
    await flushUi(act)
    const setDefaultBtn = [...panel.container.querySelectorAll('button')].find(b => b.textContent === zh.setDefault)
    assert.ok(setDefaultBtn !== undefined)
    fireEvent.click(setDefaultBtn)
    await flushUi(act)

    fireEvent.click(panel.getByText(zh.hubBackToChat))
    assert.equal(backCount, 0, '写盘进行中点击返回对话必须被阻断')
    assert.match(panel.container.textContent ?? '', new RegExp(zh.hubMethodSavingBlocked))
    saveHolder.resolve?.({ ok: false, detail: 'cleanup' })
  } finally {
    window.confirm = origConfirm
  }
})

// 负例留证 2026-12-04：BUG-539 & BUG-516 & BUG-648——方法库锚点优先 retainedBy.mainView > 0，排除已归档与 method-coach / method-editor 内部会话。
test('BUG-539 / BUG-516 / BUG-648 ResearchHubPanel：锚点选型排除已归档与内部 coach 会话，优先 retainedBy.mainView > 0', async () => {
  const { isInternalMethodSession } = await import('../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts')
  assert.equal(isInternalMethodSession({ id: 'method-coach-draft-1' }), true)
  assert.equal(isInternalMethodSession({ id: 's-1', agentPreset: 'method-editor' }), true)
  assert.equal(isInternalMethodSession({ id: 's-1', agentPreset: 'lead' }), false)

  const seenMethodSessions: SessionId[] = []
  const coachId = SessionId('method-coach-draft-1')
  const archId = SessionId('s-arch')
  const idleId = SessionId('s-idle')
  const mainId = SessionId('s-main')
  const wsSnap: WorkspaceSnapshot = makeWorkspaceSnapshot({
    items: [makeWorkspaceView({ workspaceId: brandString<WorkspaceId>('ws-a'), path: '/ws/a', sessionIds: [archId, idleId, mainId] })],
    archivedSessionIds: [archId],
  })
  render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useWorkspaces: makeSelectorHook(wsSnap),
    readStoredSessionId: () => archId,
    useSessions: makeSessionsHook({
      ids: [coachId, archId, idleId, mainId],
      byId: {
        [coachId]: makeSessionSummary({ id: coachId, cwd: '/ws/a', blank: true, projectionValues: { agentPreset: 'method-editor' }, retainedBy: { mainView: 1 } }),
        [archId]: makeSessionSummary({ id: archId, cwd: '/ws/a', retainedBy: { mainView: 1 } }),
        [idleId]: makeSessionSummary({ id: idleId, cwd: '/ws/a', retainedBy: { mainView: 0 } }),
        [mainId]: makeSessionSummary({ id: mainId, cwd: '/ws/a', retainedBy: { mainView: 1 } }),
      },
    }),
    renderMethodLibrary: ({ sessionId }) => {
      seenMethodSessions.push(sessionId)
      return null
    },
  })))
  await flushUi(act)
  assert.equal(seenMethodSessions.at(-1), mainId, '必须跳过 method-coach 与已归档会话，选中主会话 s-main')
})

test('V7 视角参考弹窗：开关 8 视角弹窗保留未保存草稿、离场守卫仍生效，且剪贴板异常静默降级', async () => {
  const LIB = '## Alpha（2026-12-15，用户）\n- 一句话: 示例\n- 何时用: 适用对比\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const methodLibrary: MethodLibraryInjected = {
    readLibrary: async () => ({ kind: 'ok', text: LIB }),
    ensureCoach: async () => ({ id: SessionId('coach-lenses-modal'), reference: { ready: Promise.resolve(), release: () => {} } }),
    sendCoach: async () => ({ ok: true }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    listDir: async () => [],
    readPreview: async () => ({ kind: 'absent' }),
  }
  const origConfirm = window.confirm
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  let confirmCalls = 0
  window.confirm = () => { confirmCalls += 1; return false }
  try {
    const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions: ONE_SESSION,
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard, onOpenLensesReference }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...methodLibrary, registerLeaveGuard, onOpenLensesReference },
      ),
      backToChat: () => {},
      startResearch: () => {},
    })))
    await flushUi(act)

    fireEvent.click(panel.container.querySelector('[data-method-new]')!)
    await flushUi(act)
    fireEvent.click(panel.getByRole('button', { name: zh.startFromScratch }))
    await flushUi(act)
    fireEvent.click(panel.getByRole('tab', { name: zh.formCheck }))
    await flushUi(act)
    const nameInput = panel.container.querySelector('[data-field="name"] input') as HTMLInputElement
    fireEvent.change(nameInput, { target: { value: 'PreservedDraft' } })
    await flushUi(act)

    fireEvent.click(panel.getByTestId('methods-open-lenses-ref'))
    await flushUi(act)
    assert.ok(document.querySelector('[data-testid="hub-lenses-modal"]'))

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    const firstCopyBtn = document.querySelector('[data-testid="lens-copy-prompt-btn"]')!
    fireEvent.click(firstCopyBtn)
    await flushUi(act)
    assert.equal(firstCopyBtn.getAttribute('data-copy-state'), 'failed')

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('Denied') } },
    })
    fireEvent.click(firstCopyBtn)
    await flushUi(act)
    assert.equal(firstCopyBtn.getAttribute('data-copy-state'), 'failed')

    fireEvent.click(document.querySelector('[data-testid="hub-lenses-modal-close"]')!)
    await flushUi(act)
    assert.equal(document.querySelector('[data-testid="hub-lenses-modal"]'), null)
    assert.equal((panel.container.querySelector('[data-field="name"] input') as HTMLInputElement).value, 'PreservedDraft')

    fireEvent.click(panel.getByText(zh.hubBackToChat))
    assert.equal(confirmCalls, 1, '关闭 Modal 后点击返回对话仍受离场守卫拦截')
  } finally {
    window.confirm = origConfirm
    if (origClipboard !== undefined) Object.defineProperty(navigator, 'clipboard', origClipboard)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})

// 负例留证 2026-12-06：BUG-659 — MethodLibraryView operationUnknown 不永久锁死离场门控，且提供显式解锁。
test('BUG-659 MethodLibraryView operationUnknown：不永久锁死离场门控，且提供显式解锁', async () => {
  const origConfirm = window.confirm
  let confirmCalls = 0
  let backCalls = 0
  window.confirm = () => { confirmCalls += 1; return true }
  try {
    const view = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      backToChat: () => { backCalls += 1 },
      startResearch: () => {},
      readStoredSessionId: () => 's-1',
      useSessions: makeSessionsHook({
        ids: [SessionId('s-1')],
        byId: { [SessionId('s-1')]: makeSessionSummary({ id: SessionId('s-1'), cwd: '/ws/a', blank: false, retainedBy: { mainView: 1 } }) },
      }),
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard }) => createElement(MethodLibraryView, {
        sessionId, t: slotT, registerLeaveGuard,
        readLibrary: async () => ({ kind: 'ok' as const, text: '# Lib\n\n## Alpha\n- 找来源: src\n- 怎么核实: ver\n- 报告怎么写: rep\n- 不承诺: lim\n' }),
        ensureCoach: async (_sid, draftKey) => ({
          id: SessionId(`method-coach-${draftKey}`),
          reference: { release: () => {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } },
        }),
        sendCoach: async () => ({ ok: false, uncertain: true, detail: 'uncertain' }),
        watchCoach: (_cid, signal, _e, onReady) => {
          onReady()
          return new Promise<void>((r) => { signal.addEventListener('abort', () => { r() }, { once: true }) })
        },
        listDir: async () => [], readPreview: async () => ({ kind: 'absent' as const }),
      }),
    })))
    await flushUi(act, 4)
    await act(async () => { fireEvent.click([...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes('设为默认'))!) })
    await flushUi(act, 5)
    assert.ok(view.container.querySelector('[data-method-unlock-unknown]') !== null)
    fireEvent.click(view.getByText(zh.hubBackToChat))
    await flushUi(act, 3)
    assert.equal(confirmCalls, 1)
    assert.equal(backCalls, 1)
    view.unmount()
  } finally { window.confirm = origConfirm }
})

// 负例留证 2026-12-05：BUG-575——ResearchHubPanel 在共享 selectedWorkspacePath 切换时不重算方法库锚点，导致仍在旧工作区读写 method-library.md。
test('BUG-575 ResearchHubPanel：共享 selectedWorkspacePath 切换时响应重算方法库锚点与工作区显示', async () => {
  let currentPath: string | null = '/ws/a'
  const listeners = new Set<() => void>()
  const selectedObs = {
    getSnapshot: () => currentPath,
    subscribe: (fn: () => void) => {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
  }
  const seenSessions: SessionId[] = []
  const sA = SessionId('s-ws-a')
  const sB = SessionId('s-ws-b')
  const wsSnap = makeWorkspaceSnapshot({
    items: [
      makeWorkspaceView({ workspaceId: brandString<WorkspaceId>('ws-a'), title: 'A', path: '/ws/a', sessionIds: [sA] }),
      makeWorkspaceView({ workspaceId: brandString<WorkspaceId>('ws-b'), title: 'B', path: '/ws/b', sessionIds: [sB] }),
    ],
  })
  const view = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    selectedWorkspacePath: selectedObs,
    useWorkspaces: makeSelectorHook(wsSnap),
    useSessions: makeSessionsHook({
      ids: [sA, sB],
      byId: {
        [sA]: makeSessionSummary({ id: sA, cwd: '/ws/a', retainedBy: { mainView: 1 } }),
        [sB]: makeSessionSummary({ id: sB, cwd: '/ws/b', retainedBy: { mainView: 0 } }),
      },
    }),
    renderMethodLibrary: ({ sessionId }) => {
      seenSessions.push(sessionId)
      return createElement('div', { 'data-testid': 'method-anchor' }, sessionId)
    },
  })))
  try {
    await flushUi(act)
    assert.equal(seenSessions.at(-1), sA)
    const scopeEl = view.container.querySelector('[data-testid="hub-workspace-scope"]')
    assert.equal(scopeEl?.getAttribute('title'), '/ws/a', '完整路径保留在 title 悬停提示中')
    assert.equal(scopeEl?.getAttribute('data-workspace-path'), '/ws/a')
    assert.match(scopeEl?.textContent ?? '', /工作区：a/, '胶囊正文展示目录短名而非冗长绝对路径')
    await act(async () => {
      currentPath = '/ws/b'
      for (const fn of listeners) fn()
    })
    await flushUi(act)
    assert.equal(seenSessions.at(-1), sB, 'BUG-575：切换工作区后方法库锚点必须即时切换到 /ws/b 的 s-ws-b')
    assert.equal(scopeEl?.getAttribute('title'), '/ws/b')
    assert.equal(scopeEl?.getAttribute('data-workspace-path'), '/ws/b')
    assert.match(scopeEl?.textContent ?? '', /工作区：b/)
  } finally {
    view.unmount()
  }

  // 路径短名边界：尾斜杠、Windows 反斜杠与根路径均不崩溃且完整路径保留在 title
  for (const [cwd, expectShort] of [
    ['/ws/trailing/', 'trailing'],
    ['C:\\ws\\win-dir\\', 'win-dir'],
    ['/', '/'],
  ] as const) {
    const sid = SessionId(`s-edge-${expectShort}`)
    const edgeView = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions: makeSessionsHook({ ids: [sid], byId: { [sid]: makeSessionSummary({ id: sid, cwd }) } }),
    })))
    const edgeScope = edgeView.container.querySelector('[data-testid="hub-workspace-scope"]')
    assert.equal(edgeScope?.getAttribute('title'), cwd)
    assert.ok((edgeScope?.textContent ?? '').includes(`工作区：${expectShort}`))
    edgeView.unmount()
  }
})

test('v3 UX 调优：ResearchHubPanel 注入 onStartWithMethod 预填新研究草稿，且 8 视角弹窗含定位副标题', async () => {
  const started: Array<{ prompt?: string; cwd?: string }> = []
  let capturedStartWithMethod: ((name: string) => void) | undefined
  let capturedOpenLenses: (() => void) | undefined
  const view = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: ONE_SESSION,
    startResearch: (prompt, cwd) => {
      started.push({
        ...(prompt === undefined ? {} : { prompt }),
        ...(cwd === undefined ? {} : { cwd }),
      })
    },
    renderMethodLibrary: ({ onStartWithMethod, onOpenLensesReference }) => {
      capturedStartWithMethod = onStartWithMethod
      capturedOpenLenses = onOpenLensesReference
      return createElement('div', { 'data-testid': 'stub-lib' })
    },
  })))
  try {
    assert.ok(capturedStartWithMethod !== undefined, 'ResearchHubPanel 必须向方法库注入 onStartWithMethod')
    capturedStartWithMethod('格局调研')
    assert.equal(started.length, 1)
    assert.match(started[0]?.prompt ?? '', /格局调研/)
    assert.equal(started[0]?.cwd, '/ws/research')

    assert.ok(capturedOpenLenses !== undefined)
    await act(async () => { capturedOpenLenses?.() })
    await flushUi(act)
    const dialog = document.querySelector('[role="dialog"]')
    assert.ok(dialog !== null, '应打开 8 视角弹窗')
    assert.ok((dialog.textContent ?? '').includes(zh.hubLensesModalSubtitle), '8 视角弹窗应包含定位副标题')
  } finally {
    view.unmount()
  }
})
