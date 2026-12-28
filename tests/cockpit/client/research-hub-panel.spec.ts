// 负例留证 2026-12-09：BUG-754——8 个透镜按钮同名；红配方：删 LensesView Button 的 aria-label → 本例红。
// research-hub-panel.spec.ts — ResearchHubPanel / RunsView / LensesView 全局 main 面板回归。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId, WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { DefaultsSnapshot, DefaultsStore } from '../../../packages/deep-research-pack/src/client/contract/defaults-contract.ts'
import type { HubTab, HubTabRequest } from '../../../packages/deep-research-pack/src/client/contract/hub-types.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import type { ResearchHubPanelProps } from '../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx'
import type { MethodLibraryInjected } from '../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx'
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.ts'

const { render, fireEvent, cleanup, act, screen } = await loadRtl()

const { ResearchHubIcon, ResearchHubPanel } = await import('../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx')
const { DefaultsPanel } = await import('../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx')
const { MethodLibraryView } = await import('../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx')
const { LensesView } = await import('../../../packages/deep-research-pack/src/client/research-hub/LensesView.tsx')

import {
  makeGlobalStandardProps,
  makeResearchHubPanelProps,
  makeSelectorHook,
  makeSessionSummary,
  makeWorkspaceId,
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
      running: false,
      retainedBy: {},
      blank: false,
      updatedAt: 1,
    }),
  },
})

const STUB_METHOD_LIBRARY: MethodLibraryInjected = {
  readLibrary: async () => ({ kind: 'absent' }),
  ensureCoach: async () => { throw new Error('unused') },
  sendCoach: async () => ({ ok: false }),
  watchCoach: async () => {},
  listDir: async () => [],
  readPreview: async () => ({ kind: 'absent' }),
}

function makeReadyDefaultsStore(): DefaultsStore {
  const readySnap: DefaultsSnapshot = {
    phase: 'ready',
    value: { schema: 1, revision: 0, source: {} },
    problems: [],
    warnings: [],
    methodDefault: null,
    methodConflict: false,
    methodRead: 'absent',
    revision: 0,
    pending: false,
    outcome: null,
  }
  return {
    subscribe: () => () => {},
    getSnapshot: () => readySnap,
    cachedSessionIds: () => [],
    refresh: async () => {},
    setPatch: async () => {},
    unset: async () => {},
    clear: async () => {},
    dispose: () => {},
  }
}

afterEach(() => {
  cleanup()
})

test('ResearchHubIcon 与 ResearchHubPanel：无会话空态、有会话扫描与打开终稿', async () => {
  const icon = render(createElement(ResearchHubIcon, { ...makeGlobalStandardProps(), size: 16, active: true }))
  assert.ok(icon.container.querySelector('svg'))
  cleanup()

  const emptyRun = makeMaliciousRunSource({ tree: {} })
  const noSessionPanel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: EMPTY_SESSIONS,
    runSource: () => emptyRun.source,
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
  })))
  assert.match(noSessionPanel.container.textContent ?? '', /尚未绑定或打开/)
  cleanup()

  const run = makeMaliciousRunSource({
    tree: {
      drt_hub: {
        'question.md': '# Q\nResearch Hub 集成测试问题\n',
        evidence: { 'e1.md': 'content' },
        'final.md': '# Final\n',
        'delivered.json': '{}',
      },
    },
    dirFaults: { archive: 'unreadable' },
  })
  const openedFinals: Array<{ sid: SessionId; path: string }> = []
  let backCount = 0

  const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: ONE_SESSION,
    runSource: () => run.source,
    openFinal: (sid, path) => { openedFinals.push({ sid, path }) },
    backToChat: () => { backCount += 1 },
    startResearch: () => {},
  })))

  await flushUi(act)
  assert.ok(panel.getByTestId('deep-research-hub'))
  assert.match(panel.container.textContent ?? '', /Research Hub 集成测试问题/)
  assert.match(panel.container.textContent ?? '', /证据 1 份/)
  assert.match(panel.container.textContent ?? '', /archive（simulated list error）/)

  fireEvent.click(panel.getByText(zh.hubOpenArchiveFinal))
  assert.deepEqual(openedFinals, [{ sid: 's-hub', path: 'drt_hub/final.md' }])
  assert.equal(backCount, 1)
})

const noopMethodLibrary: MethodLibraryInjected = {
  readLibrary: async () => ({ kind: 'absent' }),
  ensureCoach: async () => ({ id: SessionId('coach-1'), reference: { release() {} } }),
  sendCoach: async () => ({ ok: true }),
  watchCoach: async () => {},
  listDir: async () => [],
  readPreview: async () => ({ kind: 'absent' }),
}

test('V7 ResearchHubPanel：三分单责页签（研究档案 / 方法库 / 开题默认）与原生分析视角参考弹窗（复制使用提示，不自动起会话）', async () => {
  const started: string[] = []
  const copied: string[] = []
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => { copied.push(text) },
    },
  })
  const run = makeMaliciousRunSource({ tree: {} })
  const defaultsStore = makeReadyDefaultsStore()
  try {
    const zhPanel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions: ONE_SESSION,
      runSource: () => run.source,
      renderDefaultsPanel: ({ sessionId, t: slotT }) => createElement(
        DefaultsPanel,
        { sessionId, store: defaultsStore, t: slotT, layout: 'compact' },
      ),
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard, onOpenLensesReference }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...noopMethodLibrary, registerLeaveGuard, onOpenLensesReference },
      ),
      openFinal: () => {},
      backToChat: () => {},
      startResearch: (prompt) => { started.push(prompt ?? '') },
    })))
    await flushUi(act)

    // 3 tabs present: 研究档案 / 方法库 / 开题默认
    const tabs = zhPanel.getAllByRole('tab')
    assert.deepEqual(tabs.map(el => el.textContent), [zh.hubTabRuns, zh.hubTabMethods, zh.hubTabDefaults])

    // methods tab only shows MethodLibrary + header lens button (no embedded defaults, no <details> drawer)
    fireEvent.click(zhPanel.getByRole('tab', { name: zh.hubTabMethods }))
    await flushUi(act)
    assert.equal(zhPanel.container.querySelector('[data-testid="hub-methods-defaults"]'), null)
    assert.equal(zhPanel.container.querySelector('[data-testid="hub-lenses-drawer"]'), null)
    const openLensesBtn = zhPanel.getByTestId('methods-open-lenses-ref')
    assert.equal(openLensesBtn.textContent, zh.methodsOpenLensesRef)

    // clicking button opens native <Modal> with 8 analysis lenses and clipboard copy CTA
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

    // switch to dedicated defaults tab -> renders DefaultsPanel
    fireEvent.click(zhPanel.getByRole('tab', { name: zh.hubTabDefaults }))
    await flushUi(act)
    assert.equal(document.querySelector('[data-testid="hub-lenses-modal"]'), null)
    assert.ok(zhPanel.getByTestId('hub-defaults-panel'))
    assert.ok(zhPanel.getByTestId('defaults-panel'))
    cleanup()

    const enPanel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tEn,
      useSessions: ONE_SESSION,
      runSource: () => run.source,
      renderDefaultsPanel: ({ sessionId, t: slotT }) => createElement(
        DefaultsPanel,
        { sessionId, store: defaultsStore, t: slotT, layout: 'compact' },
      ),
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard, onOpenLensesReference }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...noopMethodLibrary, registerLeaveGuard, onOpenLensesReference },
      ),
      openFinal: () => {},
      backToChat: () => {},
      startResearch: (prompt) => { started.push(prompt ?? '') },
    })))
    await flushUi(act)
    fireEvent.click(enPanel.getByRole('tab', { name: en.hubTabMethods }))
    await flushUi(act)
    fireEvent.click(enPanel.getByTestId('methods-open-lenses-ref'))
    await flushUi(act)
    const enModal = screen.getByTestId('hub-lenses-modal')
    assert.equal(enModal.querySelectorAll('article').length, 8)
    assert.match(enModal.textContent ?? '', /Adversarial/)
  } finally {
    defaultsStore.dispose()
    if (origClipboard !== undefined) Object.defineProperty(navigator, 'clipboard', origClipboard)
    cleanup()
  }
})

// BUG-754：8 个分析视角复制按钮必须各自带视角名，否则读屏听到 8 个同名按钮。
test('BUG-754 LensesView：每个「复制使用提示」的 aria-label 含视角名且两两不同', () => {
  const { container } = render(createElement(LensesView, { t: tZh }))
  try {
    const labels = [...container.querySelectorAll('button[data-testid="lens-copy-prompt-btn"]')]
      .map(b => b.getAttribute('aria-label'))
      .filter((label): label is string => label !== null && label.includes(zh.hubLensCopyPrompt))
    assert.equal(labels.length, 8, `应渲染 8 个视角按钮，实际 ${labels.length}`)
    assert.equal(new Set(labels).size, 8, '视角按钮的 accessible name 必须两两不同')
  } finally { cleanup() }
})

// 负例留证 2026-11-27：BUG-446——Hub RunsView / LensesView 搜索 <Input> 未传 width: 100% 类，
// 停在 DSH Input 固有 ~198px 宽度导致 placeholder 被裁切。
// 红配方：去掉 RunsView/LensesView 的 searchInput 类名 → 本例红。
test('BUG-446 ResearchHubPanel：RunsView 与 LensesView 搜索 Input 必须挂载 searchInput 全宽类', async () => {
  const run = makeMaliciousRunSource({ tree: {} })
  const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: ONE_SESSION,
    runSource: () => run.source,
    renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard, onOpenLensesReference }) => createElement(
      MethodLibraryView,
      { sessionId, t: slotT, ...noopMethodLibrary, registerLeaveGuard, onOpenLensesReference },
    ),
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
  })))
  await flushUi(act)
  const runsInputWrap = panel.getByPlaceholderText(zh.hubSearchRuns).parentElement
  assert.ok(runsInputWrap !== null && /\bsearchInput\b/.test(runsInputWrap.className), `RunsView 搜索框缺少 searchInput 类：${runsInputWrap?.className}`)

  fireEvent.click(panel.getByRole('tab', { name: zh.hubTabMethods }))
  await flushUi(act)
  fireEvent.click(panel.getByTestId('methods-open-lenses-ref'))
  await flushUi(act)
  const lensesInputWrap = screen.getByPlaceholderText(zh.hubSearchLenses).parentElement
  assert.ok(lensesInputWrap !== null && /\bsearchInput\b/.test(lensesInputWrap.className), `LensesView 搜索框缺少 searchInput 类：${lensesInputWrap?.className}`)
})

// 负例留证 2026-11-27：BUG-451——apply.ts 的 startResearch 若继续向 startSession 传 initialPrompt，透镜提示词会被静默丢弃。
test('BUG-451 apply.ts startResearch：通过 buildStartResearchOptions 传递 prompt，禁止影子 initialPrompt', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const indexSrc = readFileSync(
    fileURLToPath(new URL('../../../packages/deep-research-pack/src/client/index.ts', import.meta.url)),
    'utf8',
  )
  const applySrc = readFileSync(
    fileURLToPath(new URL('../../../packages/deep-research-pack/src/client/apply.ts', import.meta.url)),
    'utf8',
  )
  assert.doesNotMatch(applySrc, /\binitialPrompt\b/, '不得使用不存在于 vendor StartSessionOptions 的 initialPrompt 字段')
  assert.match(applySrc, /buildStartResearchOptions\(/, 'startResearch 应复用 buildStartResearchOptions 构造 StartSessionOptions')
  assert.doesNotMatch(applySrc, /\.get\(\s*['"]layout['"]\s*\)/, 'layout 服务必须走显式 Cordis inject，禁止无类型 .get("layout") 静默降级')
  assert.match(indexSrc, /export const inject = \[[^\]]*'layout'/, 'export const inject 必须声明 layout 服务依赖')
})

// 负例留证 2026-11-27：BUG-452——requestedTab='defaults' 直达开题默认页签（V7 拆出独立 defaults tab，不与方法库混放）。
test('BUG-452 ResearchHubPanel：支持 requestedTab=defaults 直达开题默认页签，空会话给出提示与发起新研究入口', async () => {
  const run = makeMaliciousRunSource({ tree: {} })
  const defaultsStore = makeReadyDefaultsStore()
  let pendingReq: HubTab | null = 'defaults'
  const requestedTab: HubTabRequest = {
    get: () => pendingReq,
    clear: () => { pendingReq = null },
    subscribe: () => () => {},
  }
  const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: ONE_SESSION,
    runSource: () => run.source,
    renderDefaultsPanel: ({ sessionId, t: slotT }) => createElement(
      DefaultsPanel,
      { sessionId, store: defaultsStore, t: slotT, layout: 'compact' },
    ),
    requestedTab,
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
  })))
  await flushUi(act)

  assert.ok(panel.container.querySelector('#hub-panel-defaults') !== null, 'requestedTab=defaults 应直达「开题默认」页签')
  assert.ok(panel.getByTestId('hub-defaults-panel') !== null)
  assert.ok(panel.getByTestId('defaults-panel') !== null)
  assert.equal(panel.container.querySelector('[data-testid="defaults-method-library-link"]'), null, 'Hub 开题默认面板不渲染回跳弹窗伪链')
  cleanup()

  // 无活动会话时也明确提示并给发起新研究按钮
  const emptySessions: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
  pendingReq = 'defaults'
  const emptyPanel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: selectorHook => selectorHook(emptySessions),
    runSource: () => run.source,
    renderDefaultsPanel: ({ sessionId, t: slotT }) => createElement(
      DefaultsPanel,
      { sessionId, store: defaultsStore, t: slotT, layout: 'compact' },
    ),
    requestedTab,
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
  })))
  await flushUi(act)
  assert.match(emptyPanel.container.textContent ?? '', new RegExp(zh.hubDefaultsNeedSession))
  defaultsStore.dispose()
})

// 负例留证 2026-11-27：BUG-459——ResearchHub 点击归档 run「打开终稿」时曾先调 openFinal（此时 Hub 未关闭、
// 会话面未挂载，必抛 no session surface is mounted）且硬编码 `${rootPath}/final.md` 漏掉仅有 final/readable-vN.md 的归档。
// 红配方：把 onOpenFinal 改回先调 openFinal(`${rootPath}/final.md`) 再 backToChat → 本例红。
test('BUG-459 ResearchHubPanel：点击归档「打开终稿」先回对话再开真实终稿路径，且 apply.ts 走 openResourceWhenMounted', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const indexSrc = readFileSync(
    fileURLToPath(new URL('../../../packages/deep-research-pack/src/client/apply.ts', import.meta.url)),
    'utf8',
  )
  const navSrc = readFileSync(
    fileURLToPath(new URL('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts', import.meta.url)),
    'utf8',
  )
  assert.match(indexSrc, /createRightbarNav\(/, 'apply.ts 必须通过 createRightbarNav 装配右栏导航闭包')
  assert.match(navSrc, /openResourceWhenMounted\(/, 'rightbar-nav.ts openFinal 必须通过 openResourceWhenMounted 等待挂载并展开右栏')
  assert.match(navSrc, /expectedSessionId/, 'rightbar-nav.ts 跨会话打开必须校验 expectedSessionId 防止串台')

  const run = makeMaliciousRunSource({
    tree: {
      archive: {
        drt_arch: {
          'question.md': '# Q\n归档无根 final.md 测试\n',
          final: {
            'v1.md': '# V1\n',
            'v2.md': '# V2\n',
            'readable-v2.md': '# Readable V2\n',
          },
        },
      },
    },
  })
  const trace: Array<{ readonly event: string; readonly sid?: SessionId; readonly path?: string }> = []
  const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: ONE_SESSION,
    runSource: () => run.source,
    openFinal: (sid, path) => { trace.push({ event: 'openFinal', sid, path }) },
    backToChat: () => { trace.push({ event: 'backToChat' }) },
    startResearch: () => {},
  })))
  await flushUi(act)

  fireEvent.click(panel.getByText(zh.hubOpenArchiveFinal))
  assert.deepEqual(trace, [
    { event: 'backToChat' },
    { event: 'openFinal', sid: 's-hub', path: 'archive/drt_arch/final/readable-v2.md' },
  ], '必须先 backToChat 重挂会话面，再打开 archive/drt_arch/final/readable-v2.md')
})

// 负例留证 2026-11-27：BUG-461——RunsView copyPath 把 setCopiedPath 同步写在 clipboard.writeText().catch() 之外，
// 导致无剪贴板权限或 navigator.clipboard 缺失时仍假绿显示「已复制」。
// 红配方：在 RunsView.tsx 恢复无条件同步 setCopiedPath → 本例红。
test('BUG-461 RunsView：剪贴板被拒或缺失时不得假绿显示「已复制」，须诚实反馈失败状态', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_clip: { 'question.md': '# Q\n剪贴板失败态测试\n' },
    },
  })
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  try {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('NotAllowedError') } },
    })
    const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions: ONE_SESSION,
      runSource: () => run.source,
      openFinal: () => {},
      backToChat: () => {},
      startResearch: () => {},
    })))
    await flushUi(act)

    const copyBtn = panel.getByText(zh.hubCopyPath)
    fireEvent.click(copyBtn)
    await flushUi(act)
    assert.equal(copyBtn.textContent, '复制失败', 'clipboard reject 时应诚实显示「复制失败」而非「已复制」')
    assert.equal(copyBtn.getAttribute('data-copy-state'), 'failed')

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    fireEvent.click(copyBtn)
    await flushUi(act)
    assert.equal(copyBtn.textContent, '复制失败', '缺少 navigator.clipboard 时应显示「复制失败」')

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    })
    fireEvent.click(copyBtn)
    await flushUi(act)
    assert.equal(copyBtn.textContent, zh.hubCopied, 'clipboard resolve 后才显示「已复制」')
    assert.equal(copyBtn.getAttribute('data-copy-state'), 'copied')
  } finally {
    if (origClipboard !== undefined) Object.defineProperty(navigator, 'clipboard', origClipboard)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})

// 负例留证 2026-11-28：BUG-480——在方法库有未保存草稿或正在保存时，点击 Hub 其他页签或「返回对话」直接卸载
// MethodLibraryView，完全绕过 confirmDiscard 与 pendingOperationRef。
// 红配方：去掉 ResearchHubPanel 的 registerLeaveGuard 检查与拦截。
test('BUG-480 ResearchHubPanel：方法库有未保存草稿时切页签/返回对话须经确认，保存中时拦截并提示 hubMethodSavingBlocked', async () => {
  const LIB = '## Alpha（2026-11-28，用户）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const saveHolder: { resolve: ((res: { readonly ok: boolean; readonly detail?: string }) => void) | null } = { resolve: null }
  let backCount = 0
  const run = makeMaliciousRunSource({ tree: {} })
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
  try {
    const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions: ONE_SESSION,
      runSource: () => run.source,
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...methodLibrary, registerLeaveGuard },
      ),
      openFinal: () => {},
      backToChat: () => { backCount += 1 },
      startResearch: () => {},
    })))
    await flushUi(act)

    // 切到方法库 -> 新建 -> 从零开始 -> 检查表单 -> 填名称产生未保存草稿
    fireEvent.click(panel.getByRole('tab', { name: zh.hubTabMethods }))
    await flushUi(act)
    fireEvent.click(panel.container.querySelector('[data-method-new]')!)
    await flushUi(act)
    fireEvent.click(panel.getByRole('button', { name: zh.startFromScratch }))
    await flushUi(act)
    fireEvent.click(panel.getByRole('tab', { name: zh.formCheck }))
    await flushUi(act)
    fireEvent.change(panel.container.querySelector('[data-field="name"] input')!, { target: { value: 'UnsavedDraft' } })
    await flushUi(act)

    // 用户取消确认 -> 留在本页签，不触发 backToChat
    confirmAnswer = false
    fireEvent.click(panel.getByRole('tab', { name: zh.hubTabRuns }))
    assert.equal(confirmCalls.length, 1, '脏草稿切页签必须触发 window.confirm')
    assert.equal(confirmCalls[0], zh.discardUnsaved)
    assert.ok(panel.container.querySelector('#hub-panel-methods') !== null, '拒绝放弃草稿时必须留在方法库页签')

    fireEvent.click(panel.getByText(zh.hubBackToChat))
    assert.equal(confirmCalls.length, 2, '脏草稿点击返回对话必须触发 window.confirm')
    assert.equal(backCount, 0, '拒绝放弃草稿时不得调用 backToChat')

    // 用户确认放弃 -> 成功切走
    confirmAnswer = true
    fireEvent.click(panel.getByRole('tab', { name: zh.hubTabRuns }))
    assert.ok(panel.container.querySelector('#hub-panel-runs') !== null, '确认放弃后应切换到 Run 档案')

    // 回到方法库，触发一个在途写盘（setDefault），期间切页签与返回对话均被硬拦截并提示 hubMethodSavingBlocked
    fireEvent.click(panel.getByRole('tab', { name: zh.hubTabMethods }))
    await flushUi(act)
    const setDefaultBtn = [...panel.container.querySelectorAll('button')].find(b => b.textContent === zh.setDefault)
    assert.ok(setDefaultBtn !== undefined)
    fireEvent.click(setDefaultBtn)
    await flushUi(act)

    fireEvent.click(panel.getByRole('tab', { name: zh.hubTabRuns }))
    assert.ok(panel.container.querySelector('#hub-panel-methods') !== null, '写盘进行中切页签必须被阻断')
    assert.match(panel.container.textContent ?? '', new RegExp(zh.hubMethodSavingBlocked), '必须展示保存中禁止切换提示')

    fireEvent.click(panel.getByText(zh.hubBackToChat))
    assert.equal(backCount, 0, '写盘进行中点击返回对话必须被阻断')
    saveHolder.resolve?.({ ok: false, detail: 'cleanup' })
  } finally {
    window.confirm = origConfirm
  }
})

// 负例留证 2026-12-04：BUG-516（Hub 忽略 archivedSessionIds 将归档会话标为 owned 并绑定 activeSessionId）
// 与 BUG-524（registerLeaveGuard 未向宿主注册跨面离页守卫，侧栏点击「新研究」直接绕过）。
test('BUG-516 & BUG-524 ResearchHubPanel：排除已归档会话归属，且向外部导航注册共享离页守卫', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_arch: {
        'question.md': '# Q\n归档会话的磁盘档案\n',
        'final.md': '# Final\n',
        'delivered.json': '{}',
      },
    },
  })
  const sessionsArch = makeSessionsHook({
    ids: [SessionId('s-arch'), SessionId('s-live')],
    byId: {
      [SessionId('s-arch')]: makeSessionSummary({
        id: SessionId('s-arch'),
        displayTitle: 'Archived',
        cwd: '/ws/a',
        running: false,
        retainedBy: {},
        blank: false,
        updatedAt: 200,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: 'arch', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_arch/final.md', updatedAt: 200 },
        },
      }),
      [SessionId('s-live')]: makeSessionSummary({
        id: SessionId('s-live'),
        displayTitle: 'Live',
        cwd: '/ws/a',
        running: false,
        retainedBy: {},
        blank: false,
        updatedAt: 100,
      }),
    },
  })
  const workspacesSnapshot: WorkspaceSnapshot = {
    items: [{
      workspaceId: brandString<WorkspaceId>('ws-a'),
      title: 'a',
      path: '/ws/a',
      sessionIds: [SessionId('s-arch'), SessionId('s-live')],
      createdAt: '',
      updatedAt: '',
    }],
    archivedSessionIds: [SessionId('s-arch')],
    pinnedSessionIds: [],
    state: 'idle',
    phase: 'ready',
    error: null,
  }
  const workspacesArch: ResearchHubPanelProps['useWorkspaces'] = selector => selector(workspacesSnapshot)
  const guardHolder: { current: (() => boolean) | null } = { current: null }
  const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: sessionsArch,
    useWorkspaces: workspacesArch,
    readStoredSessionId: () => 's-arch',
    runSource: () => run.source,
    renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard }) => createElement(
      MethodLibraryView,
      { sessionId, t: slotT, ...STUB_METHOD_LIBRARY, registerLeaveGuard },
    ),
    registerLeaveGuard: (fn) => { guardHolder.current = fn },
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
  })))
  await flushUi(act)

  // BUG-516：drt_arch 所属 s-arch 已归档，Hub 必须视其为只读归档而非可进入研究会话
  const buttons = [...panel.container.querySelectorAll('button')].map(b => b.textContent)
  assert.ok(buttons.includes(zh.hubOpenArchiveFinal), '已归档会话的档案只能作为只读归档打开，不得误跳已归档会话')
  assert.equal(buttons.includes(zh.hubOpenFinal), false, '不得把已归档会话当作可直开会话')

  // BUG-524：切到方法库并构造未保存草稿后，外部查询 guardHolder.current() 必须返回 false（拒绝静默离页）
  const origConfirm = window.confirm
  window.confirm = () => false
  try {
    fireEvent.click(panel.getByRole('tab', { name: zh.hubTabMethods }))
    await flushUi(act)
    fireEvent.click(panel.container.querySelector('[data-method-new]')!)
    await flushUi(act)
    fireEvent.click(panel.getByRole('button', { name: zh.startFromScratch }))
    await flushUi(act)
    fireEvent.click(panel.getByRole('tab', { name: zh.formCheck }))
    await flushUi(act)
    fireEvent.change(panel.container.querySelector('[data-field="name"] input')!, { target: { value: 'UnsavedCrossNav' } })
    await flushUi(act)

    assert.equal(typeof guardHolder.current, 'function', 'Hub 挂载后必须向外部导航层注册离页守卫')
    if (guardHolder.current === null) assert.fail('registeredGuard must be assigned')
    assert.equal(guardHolder.current(), false, '外部侧栏导航询问离页守卫时，取消确认必须返回 false 拦截跳转')
  } finally {
    window.confirm = origConfirm
  }
})

// 负例留证 2026-12-04：BUG-539——ResearchHubPanel 在 readStoredSessionId 为空/失效时直接取 sessions.ids[0]，
// 忽略 retainedBy.mainView > 0 主会话；红配方：删掉 mainView 优先循环 → BUG-539 用例红。
test('BUG-539 ResearchHubPanel：优先选取 retainedBy.mainView > 0 的当前主会话而非 stale 列表首项', async () => {
  const seenSessions: SessionId[] = []
  const runSource = (sessionId: SessionId): RunSource => {
    seenSessions.push(sessionId)
    return {
      list: async () => ({ ok: false, reason: 'missing' }),
      read: async () => ({ ok: false, reason: 'missing' }),
      version: async () => ({ ok: false, reason: 'missing' }),
    }
  }
  const sessionsWithMain = makeSessionsHook({
    ids: [SessionId('s-idle-first'), SessionId('s-active-main')],
    byId: {
      [SessionId('s-idle-first')]: makeSessionSummary({
        id: SessionId('s-idle-first'),
        displayTitle: 'Other Workspace Chat',
        cwd: '/ws/other',
        running: false,
        retainedBy: {},
        blank: false,
        updatedAt: 10,
      }),
      [SessionId('s-active-main')]: makeSessionSummary({
        id: SessionId('s-active-main'),
        displayTitle: 'Current Main Session',
        cwd: '/ws/main',
        running: false,
        retainedBy: { mainView: 1 },
        blank: false,
        updatedAt: 5,
      }),
    },
  })

  render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    useSessions: sessionsWithMain,
    runSource,
    openSession: () => {},
    openStatus: () => {},
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
    readStoredSessionId: () => 's-missing',
    t: tZh,
  })))
  await flushUi(act)

  assert.equal(seenSessions[0], 's-active-main', 'BUG-539：必须优先扫描 retainedBy.mainView > 0 的当前主会话，而非列表首项 s-idle-first')
})

// 负例留证 2026-12-04：BUG-575 & BUG-594——ResearchHubPanel 无视侧栏 selectedWorkspacePath，总扫描原 retained 主会话；
// 且 hub.module.css .tabsControl 硬编码 min-width: 360px 在 375px 窄视口撑破 335px 内容区。
test('BUG-575 ResearchHubPanel：响应侧栏 selectedWorkspacePath 切换扫描工作区', async () => {
  const seenSessions: SessionId[] = []
  const runA = makeMaliciousRunSource({
    tree: { drt_ws_a: { 'question.md': '# Q\nWorkspace A 课题\n' } },
  })
  const runB = makeMaliciousRunSource({
    tree: { drt_ws_b: { 'question.md': '# Q\nWorkspace B 课题\n' } },
  })
  const runSource = (sessionId: SessionId): RunSource => {
    seenSessions.push(sessionId)
    return sessionId === 's-b' ? runB.source : runA.source
  }
  const sessionsMultiWs = makeSessionsHook({
    ids: [SessionId('s-a'), SessionId('s-b')],
    byId: {
      [SessionId('s-a')]: makeSessionSummary({
        id: SessionId('s-a'),
        displayTitle: 'Main A',
        cwd: '/ws/a',
        running: false,
        retainedBy: { mainView: 1 },
        blank: false,
        updatedAt: 20,
      }),
      [SessionId('s-b')]: makeSessionSummary({
        id: SessionId('s-b'),
        displayTitle: 'Chat B',
        cwd: '/ws/b',
        running: false,
        retainedBy: {},
        blank: false,
        updatedAt: 10,
      }),
    },
  })

  let currentWsPath = '/ws/a'
  const wsListeners = new Set<() => void>()
  const selectedWorkspacePath = {
    getSnapshot: () => currentWsPath,
    subscribe: (fn: () => void) => { wsListeners.add(fn); return () => { wsListeners.delete(fn) } },
  }

  const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    useSessions: sessionsMultiWs,
    useWorkspaces: makeSelectorHook(makeWorkspaceSnapshot({
      items: [
        makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-a'), path: '/ws/a' }),
        makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-b'), path: '/ws/b' }),
      ],
    })),
    runSource,
    selectedWorkspacePath,
    openSession: () => {},
    openStatus: () => {},
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
    t: tZh,
  })))
  await flushUi(act)
  assert.ok(panel.container.textContent?.includes('Workspace A 课题'))

  seenSessions.length = 0
  currentWsPath = '/ws/b'
  await act(async () => {
    for (const fn of wsListeners) fn()
    await Promise.resolve()
  })
  await flushUi(act)
  assert.equal(seenSessions[0], 's-b', 'BUG-575：侧栏切换到 /ws/b 后 Hub 必须切换扫描所属会话 s-b')
  assert.ok(panel.container.textContent?.includes('Workspace B 课题'), 'BUG-575：Hub 应渲染 /ws/b 下的 Runs 列表')
})

test('V7 Methods 页签与视角参考弹窗：开启并关闭 8 视角弹窗保留未保存草稿、离场守卫仍生效，且剪贴板不可用/被拒静默降级', async () => {
  const LIB = '## Alpha（2026-12-15，用户）\n- 一句话: 示例\n- 何时用: 适用对比\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const run = makeMaliciousRunSource({ tree: {} })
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
      runSource: () => run.source,
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard, onOpenLensesReference }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...methodLibrary, registerLeaveGuard, onOpenLensesReference },
      ),
      openFinal: () => {},
      backToChat: () => {},
      startResearch: () => {},
    })))
    await flushUi(act)

    fireEvent.click(panel.getByRole('tab', { name: zh.hubTabMethods }))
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
    assert.ok(document.querySelector('[data-testid="hub-lenses-modal"]'), '点击右上角参考入口应打开 8 视角只读 Modal')

    // navigator.clipboard 缺失时复制不抛未捕获异常，按钮态切为 failed
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    const copyBtns = [...document.querySelectorAll('[data-testid="lens-copy-prompt-btn"]')]
    const firstCopyBtn = copyBtns[0]
    assert.ok(firstCopyBtn !== undefined)
    fireEvent.click(firstCopyBtn)
    await flushUi(act)
    assert.equal(firstCopyBtn.getAttribute('data-copy-state'), 'failed')

    // navigator.clipboard.writeText reject 时同样切 failed
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('Denied') } },
    })
    fireEvent.click(firstCopyBtn)
    await flushUi(act)
    assert.equal(firstCopyBtn.getAttribute('data-copy-state'), 'failed')

    // 关闭弹窗后未保存草稿仍在，切换页签仍受 canLeaveMethods 拦截
    const closeBtn = document.querySelector('[data-testid="hub-lenses-modal-close"]') as HTMLButtonElement
    fireEvent.click(closeBtn)
    await flushUi(act)
    assert.equal(document.querySelector('[data-testid="hub-lenses-modal"]'), null)
    const afterNameInput = panel.container.querySelector('[data-field="name"] input') as HTMLInputElement
    assert.equal(afterNameInput.value, 'PreservedDraft', '关闭只读视角参考 Modal 后未保存表单草稿必须完整保留')

    fireEvent.click(panel.getByRole('tab', { name: zh.hubTabRuns }))
    assert.equal(confirmCalls, 1, '关闭 Modal 后切页签仍触发 canLeaveMethods 离开拦截')
    assert.ok(panel.container.querySelector('#hub-panel-methods') !== null)
  } finally {
    window.confirm = origConfirm
    if (origClipboard !== undefined) Object.defineProperty(navigator, 'clipboard', origClipboard)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})

// 负例留证 2026-12-22：BUG-1054 — RunsView 与 useStatusFeed 忽略 reopenedAt !== null，
// 已重开研究的 run 仍显示 delivered 与 Open Final。
test('BUG-1054 RunsView & useStatusFeed：reopenedAt !== null 统一视为重跑进行态', async () => {
  const { RunsView } = await import('../../../packages/deep-research-pack/src/client/research-hub/RunsView.tsx')
  const view = render(createElement(RunsView, {
    hasSession: true,
    loading: false,
    t: tZh,
    result: {
      runs: [{
        slug: 'reopened_demo',
        dirName: 'drt_reopened_demo',
        rootPath: 'drt_reopened_demo',
        location: 'active',
        title: 'Reopened Demo',
        status: 'delivered',
        delivered: true,
        hasFinalMd: true,
        latestFinalVersion: 1,
        latestReaderVersion: 1,
        evidenceCount: 3,
        reviewVerdict: 'pass',
      }],
      dirErrors: [],
    },
    sessionMatches: {
      drt_reopened_demo: {
        kind: 'owned',
        sessionId: SessionId('s-reopened'),
        isActive: true,
        projection: {
          schemaVersion: 1,
          slug: 'reopened_demo',
          phase: 'delivered',
          hitlKind: null,
          deliveredPath: 'drt_reopened_demo/final/v1.md',
          reopenedAt: 9999,
          updatedAt: 9999,
        },
      },
    },
    onRefresh: () => {},
    onEnterSession: () => {},
    onOpenFinal: () => {},
    onStartResearch: () => {},
  }))
  try {
    const card = view.container.querySelector('[data-hub-run-slug="reopened_demo"]')
    assert.ok(card !== null)
    assert.doesNotMatch(card.textContent ?? '', new RegExp(zh.hubStatusDelivered), 'BUG-1054：已重开的 run 不得再显示已交付徽标')
    assert.ok(card.querySelector('[data-testid="hub-enter-session"]') !== null, 'BUG-1054：已重开的 run 应优先显示进入会话入口')
  } finally {
    cleanup()
  }
  const hitlReopened = render(createElement(RunsView, {
    hasSession: true,
    result: {
      runs: [{
        slug: 'reopened_hitl',
        dirName: 'drt_reopened_hitl',
        rootPath: 'drt_reopened_hitl',
        location: 'active' as const,
        title: 'Reopened HITL Run',
        status: 'delivered' as const,
        delivered: true,
        hasFinalMd: true,
        latestFinalVersion: 1,
        latestReaderVersion: 1,
        evidenceCount: 3,
        reviewVerdict: 'pass' as const,
      }],
      dirErrors: [],
    },
    loading: false,
    sessionMatches: {
      drt_reopened_hitl: {
        kind: 'owned' as const,
        sessionId: SessionId('s-reopened-hitl'),
        isActive: false,
        projection: {
          schemaVersion: 1 as const,
          slug: 'reopened_hitl',
          phase: 'hitl_pending' as const,
          hitlKind: 'hitl2' as const,
          deliveredPath: 'drt_reopened_hitl/final/v1.md',
          reopenedAt: 1_700_000_000_000,
          updatedAt: 1_700_000_000_000,
        },
      },
    },
    t: tZh,
    onRefresh: () => {},
    onEnterSession: () => {},
    onOpenFinal: () => {},
    onStartResearch: () => {},
  }))
  try {
    const card = hitlReopened.container.querySelector('[data-hub-run-slug="reopened_hitl"]')
    assert.ok(card !== null)
    assert.equal(card.getAttribute('data-hub-run-phase'), 'hitl_pending', '重开后进入 hitl_pending 时 phase 须与 HITL 徽标优先级一致')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-09：BUG-739 / BUG-741 — active orphan 标「只读 · 无归属会话」且 Hub 标出工作区提供切换入口。
test('BUG-739 / BUG-741 ResearchHubPanel & RunsView：active orphan 徽标与工作区切换入口', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_orphan: { 'question.md': '# Q\n孤立课题\n', final: { 'v1.md': '# V1\n' } } },
  })
  let switched = 0
  const panel = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh,
    useSessions: ONE_SESSION,
    runSource: () => run.source,
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
    chooseWorkspace: async () => { switched += 1 },
  })))
  await flushUi(act)
  assert.ok(panel.container.querySelector('[data-testid="hub-workspace-scope"]') !== null, 'BUG-741：Hub 须显示工作区作用域')
  const switchBtn = [...panel.container.querySelectorAll('button')].find(b => b.textContent?.includes(zh.hubWorkspaceSwitch))
  assert.ok(switchBtn !== undefined, 'BUG-741：Hub 须提供切换工作区入口')
  fireEvent.click(switchBtn)
  assert.equal(switched, 1)
  assert.ok(panel.container.textContent?.includes(zh.hubReadonlyOrphan), 'BUG-739：活区孤立 run 必须标「只读 · 无归属会话」')
})

// 负例留证 2026-12-06：BUG-648 / BUG-661 / BUG-663 — 过滤内部 coach 会话、archive/_abandoned 不被活投影覆写、切工作区清空旧列表。
test('BUG-648 研究工作台锚点：method-coach / method-editor 内部会话不得被选为研究会话', async () => {
  const { isInternalMethodSession } = await import('../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts')
  assert.equal(isInternalMethodSession({ id: 'method-coach-draft-1' }), true)
  assert.equal(isInternalMethodSession({ id: 's-1', agentPreset: 'method-editor' }), true)
  assert.equal(isInternalMethodSession({ id: 's-1', agentPreset: 'lead' }), false)

  const coachId = SessionId('method-coach-draft-1'); const sReal = SessionId('s-real')
  const coachCalls: Array<[SessionId, string]> = []
  const run = makeMaliciousRunSource({ tree: {} })
  const view = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh, runSource: () => run.source, openFinal: () => {}, backToChat: () => {}, startResearch: () => {},
    selectedWorkspacePath: { getSnapshot: () => '/ws/a', subscribe: () => () => {} },
    useWorkspaces: makeSelectorHook(makeWorkspaceSnapshot({
      items: [
        makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-a'), path: '/ws/a' }),
        makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-b'), path: '/ws/b' }),
      ],
    })),
    useSessions: makeSessionsHook({
      ids: [coachId, sReal],
      byId: {
        [coachId]: makeSessionSummary({ id: coachId, cwd: '/ws/a', blank: true, projectionValues: { agentPreset: 'method-editor' }, retainedBy: { mainView: 1 } }),
        [sReal]: makeSessionSummary({ id: sReal, cwd: '/ws/a', blank: false, projectionValues: { agentPreset: 'lead' }, retainedBy: { mainView: 1 } }),
      },
    }),
    renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard }) => createElement(MethodLibraryView, {
      sessionId, t: slotT, ...noopMethodLibrary, registerLeaveGuard,
      readLibrary: async () => ({ kind: 'ok' as const, text: '# Lib\n\n## Alpha〔默认偏好〕\n- 找来源: src\n- 怎么核实: ver\n- 报告怎么写: rep\n- 不承诺: lim\n' }),
      ensureCoach: async (sid, draftKey) => {
        coachCalls.push([sid, draftKey])
        return { id: SessionId(`method-coach-${draftKey}`), reference: { release: () => {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } } }
      },
    }),
  })))
  await flushUi(act, 4)
  fireEvent.click(view.container.querySelector('#hub-tab-methods')!)
  await flushUi(act, 2)
  fireEvent.click(view.container.querySelector('[data-method-new]')!)
  await flushUi(act, 2)
  const fromZero = [...view.container.querySelectorAll('[data-method-source-selection] button')].find(b => /从零开始/.test(b.textContent ?? ''))!
  await act(async () => { fireEvent.click(fromZero) })
  await flushUi(act, 4)
  assert.equal(coachCalls[0]?.[0], 's-real')
})

test('BUG-661 / BUG-663 RunsView & ResearchHubPanel：归档/废弃不被活投影覆写，切工作区即清旧卡片且孤立终稿先 openSession', async () => {
  const { createDeferred } = await import('../client-dom-helpers.ts')
  const source = makeMaliciousRunSource({
    tree: {
      'drt_live-slug': { 'question.md': '# Q\n活研究\n' },
      archive: { 'drt_shared-arch': { 'question.md': '# Q\n已归档\n', final: { 'v1.md': '# Arch V1' } } },
      _abandoned: { 'drt_shared-abnd': { 'question.md': '# Q\n已废弃\n', final: { 'v1.md': '# Abnd V1' } } },
    },
  }).source
  const view1 = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
    t: tZh, runSource: () => source, openSession: () => {}, openStatus: () => {}, openFinal: () => {}, backToChat: () => {}, startResearch: () => {}, readStoredSessionId: () => 's-live',
    useSessions: makeSessionsHook({
      ids: [SessionId('s-live'), SessionId('s-arch'), SessionId('s-abnd')],
      byId: {
        [SessionId('s-live')]: makeSessionSummary({ id: SessionId('s-live'), cwd: '/ws/research', updatedAt: 500, projectionValues: { researchRun: { schemaVersion: 1, slug: 'live-slug', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 500 } } }),
        [SessionId('s-arch')]: makeSessionSummary({ id: SessionId('s-arch'), cwd: '/ws/research', updatedAt: 400, projectionValues: { researchRun: { schemaVersion: 1, slug: 'shared-arch', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 400 } } }),
        [SessionId('s-abnd')]: makeSessionSummary({ id: SessionId('s-abnd'), cwd: '/ws/research', updatedAt: 300, projectionValues: { researchRun: { schemaVersion: 1, slug: 'shared-abnd', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 300 } } }),
      },
    }),
  })))
  await flushUi(act, 6)
  const archCard = view1.container.querySelector('[data-hub-run-slug="shared-arch"]')!
  const abndCard = view1.container.querySelector('[data-hub-run-slug="shared-abnd"]')!
  const liveCard = view1.container.querySelector('[data-hub-run-slug="live-slug"]')!
  assert.doesNotMatch(archCard.textContent ?? '', /立项待拍板|待你拍板/)
  assert.equal(archCard.querySelector('[data-testid="hub-enter-session"]'), null)
  assert.equal(abndCard.querySelector('[data-testid="hub-enter-session"]'), null)
  assert.match(liveCard.textContent ?? '', /立项待拍板/)
  view1.unmount()

  const sourceA = makeMaliciousRunSource({ tree: { 'drt_ws-a-run': { 'question.md': '# Q\nWS-A\n' } } }).source
  const deferredB = createDeferred()
  const sourceB = makeMaliciousRunSource({ tree: { archive: { 'drt_orphan-b': { 'question.md': '# Q\nWS-B\n', final: { 'v1.md': '# V1' } } } }, deferredPaths: { '.': deferredB } }).source
  let activeWs = '/ws/a'
  const trace: string[][] = []
  const makeP = () => makeResearchHubPanelProps({
    t: tZh, runSource: sid => (sid === 's-a' ? sourceA : sourceB), readStoredSessionId: () => null,
    selectedWorkspacePath: { getSnapshot: () => activeWs, subscribe: () => () => {} },
    useWorkspaces: makeSelectorHook(makeWorkspaceSnapshot({
      items: [
        makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-a'), path: '/ws/a' }),
        makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-b'), path: '/ws/b' }),
      ],
    })),
    openSession: (sid) => { trace.push(['openSession', sid]) }, openStatus: () => {},
    openFinal: (sid, p) => { trace.push(['openFinal', sid, p]) }, backToChat: () => { trace.push(['backToChat']) }, startResearch: () => {},
    useSessions: makeSessionsHook({
      ids: [SessionId('s-a'), SessionId('s-b')],
      byId: {
        [SessionId('s-a')]: makeSessionSummary({ id: SessionId('s-a'), cwd: '/ws/a', updatedAt: 500, retainedBy: { mainView: 0 } }),
        [SessionId('s-b')]: makeSessionSummary({ id: SessionId('s-b'), cwd: '/ws/b', updatedAt: 400, retainedBy: { mainView: 0 } }),
      },
    }),
  })
  const view2 = render(createElement(ResearchHubPanel, makeP()))
  await flushUi(act, 6)
  assert.ok(view2.container.querySelector('[data-hub-run-slug="ws-a-run"]') !== null)
  activeWs = '/ws/b'
  view2.rerender(createElement(ResearchHubPanel, makeP()))
  await flushUi(act, 2)
  assert.equal(view2.container.querySelector('[data-hub-run-slug="ws-a-run"]'), null)
  assert.ok((view2.container.textContent ?? '').includes(zh.hubRunsLoading))
  await act(async () => { deferredB.resolve() })
  await flushUi(act, 6)
  fireEvent.click(view2.container.querySelector('[data-hub-run-slug="orphan-b"] [data-testid="hub-open-final"]')!)
  assert.deepEqual(trace, [['openSession', 's-b'], ['backToChat'], ['openFinal', 's-b', 'archive/drt_orphan-b/final/v1.md']])
  view2.unmount()
})

// 负例留证 2026-12-06：BUG-659 — MethodLibraryView operationUnknown 不永久锁死 Hub 离场门控，且提供显式解锁。
test('BUG-659 MethodLibraryView operationUnknown：不永久锁死 Hub 离场门控，且提供显式解锁', async () => {
  const run = makeMaliciousRunSource({ tree: {} })
  const origConfirm = window.confirm
  let confirmCalls = 0
  window.confirm = () => { confirmCalls += 1; return true }
  try {
    const view = render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh, runSource: () => run.source, openFinal: () => {}, backToChat: () => {}, startResearch: () => {}, readStoredSessionId: () => 's-1',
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
    fireEvent.click(view.container.querySelector('#hub-tab-methods')!)
    await flushUi(act, 4)
    await act(async () => { fireEvent.click([...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes('设为默认'))!) })
    await flushUi(act, 5)
    assert.ok(view.container.querySelector('[data-method-unlock-unknown]') !== null)
    fireEvent.click(view.container.querySelector('#hub-tab-runs')!)
    await flushUi(act, 3)
    assert.equal(confirmCalls, 1)
    assert.ok(view.container.querySelector('#hub-panel-runs') !== null)
    view.unmount()
  } finally { window.confirm = origConfirm }
})
