// ui-perturbation-contract.spec.mjs — 跨面板五大永恒扰动契约（v3，替代按 BUG 编号堆点状用例）。
//
// 覆五类 UI/UX 常见扰动，确保任何面板改版都不在跨态切变下静默失守：
//   P1 途中切语言（zh ↔ en）：不断流、不隐藏宿主、不丢未保存草稿（BUG-476 / BUG-658）；
//   P2 途中切布局形态（全屏 ↔ 侧栏重挂、窄屏折叠 ↔ 展开）：阅读态保留、折叠态即时反馈不延迟回放（BUG-656 / BUG-678）；
//   P3 非破坏性草稿预填环（空框 / 重复 / 手改 / 发送清空后恢复 / 无 useInput，BUG-640 / BUG-669）；
//   P4 异步写盘不阻塞兄弟控件 & 切工作区立即清旧目录（BUG-663 / BUG-666）；
//   P5 唯一门面离场守卫全通道矩阵：覆盖 backToChat / selectPanel / openSession / openMember / archiveSession /
//      workspace.add / session.new，守卫拒离时全部零突变，放行后全部直达（BUG-649/650/660/676/677）。
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createDeferred, flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.mjs'
import { createElement } from 'react'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { DefaultsPanel } from '../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx'
import { createDefaultsStore } from '../../../packages/deep-research-pack/src/client/defaults/store.ts'
import { MethodCoachPanel } from '../../../packages/deep-research-pack/src/client/method-library/coach.tsx'
import { useBriefSlides } from '../../../packages/deep-research-pack/src/client/research-final/panel-state.ts'
import { prefillActionOf } from '../../../packages/deep-research-pack/src/client/contract/prefill.ts'
import { ResearchHubPanel } from '../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx'
import { ResearchSidebarBrowser } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx'
import { createHubNavControl, createRightbarNav } from '../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts'
import { registerResearchSidebar } from '../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts'
import { RESEARCH_HUB_PANEL_ID, RESEARCH_SIDEBAR_SLOT } from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { createDshClientBench, makeObservable } from '../dsh-client-bench-helpers.ts'

const tZh = makeTranslator(zh)
const tEn = makeTranslator(en)

afterEach(async () => {
  const rtl = await loadRtl()
  rtl.cleanup()
})

test('P1 永恒扰动（途中切 zh ↔ en）：DefaultsPanel 保留草稿且 MethodCoachPanel 不断流/不隐藏', async () => {
  const rtl = await loadRtl()
  const ctx = new Context()
  const runtime = new LocaleRuntime(/** @type {any} */ (ctx))
  runtime.register('deepResearchPack', { zh, en })
  runtime.setLocale('zh')

  let ensureCalls = 0
  /** @type {any} */
  const ensure = async (_sid, draftKey) => {
    ensureCalls += 1
    return {
      id: `method-coach-${String(draftKey)}`,
      reference: {
        release: () => {},
        ready: Promise.resolve(),
        binding: { session: { getSnapshot: () => ({ openState: 'open' }) } },
      },
    }
  }

  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ schema: 1, revision: 1 }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }),
  })

  try {
    const t0 = /** @type {any} */ (runtime.bind('deepResearchPack'))
    const defaultsView = rtl.render(createElement(DefaultsPanel, /** @type {any} */ ({
      sessionId: 's-p1',
      store,
      t: (/** @type {any} */ k, /** @type {any} */ p) => t0(k, p),
    })))
    await rtl.waitFor(() => {
      const btn = /** @type {HTMLButtonElement | null} */ (defaultsView.container.querySelector('[data-testid="defaults-depth"]'))
      if (btn === null || btn.disabled) throw new Error('wait defaults ready')
    })
    const aud = /** @type {HTMLInputElement | null} */ (defaultsView.container.querySelector('[data-testid="defaults-audience"]'))
    assert.ok(aud !== null)
    rtl.fireEvent.change(aud, { target: { value: 'Unsaved Audience Draft' } })

    runtime.setLocale('en')
    const t1 = /** @type {any} */ (runtime.bind('deepResearchPack'))
    defaultsView.rerender(createElement(DefaultsPanel, /** @type {any} */ ({
      sessionId: 's-p1',
      store,
      t: (/** @type {any} */ k, /** @type {any} */ p) => t1(k, p),
    })))
    await flushUi(rtl.act, 2)
    assert.equal(aud.value, 'Unsaved Audience Draft', '切语言不得清空未提交受众草稿')
    rtl.cleanup()

    const coachView = rtl.render(createElement(MethodCoachPanel, /** @type {any} */ ({
      sessionId: 's-p1',
      draftKey: 'd-p1',
      visible: true,
      ensure,
      onStartInterview: async () => ({ ok: true }),
      title: '方法编辑',
      startLabel: '开始访谈',
      readyLabel: '就绪',
      pendingLabel: '开始中',
      startedLabel: '访谈已开始',
      t: (/** @type {any} */ k, /** @type {any} */ p) => tZh(k, p),
    })))
    await flushUi(rtl.act, 4)
    const startBtn = coachView.container.querySelector('[data-method-coach-start]')
    assert.ok(startBtn !== null)
    await rtl.act(async () => { rtl.fireEvent.click(startBtn) })
    await flushUi(rtl.act, 3)

    const host = /** @type {HTMLElement | null} */ (coachView.container.querySelector('[data-method-coach-host]'))
    assert.equal(host?.style.display, 'flex')

    coachView.rerender(createElement(MethodCoachPanel, /** @type {any} */ ({
      sessionId: 's-p1',
      draftKey: 'd-p1',
      visible: true,
      ensure,
      onStartInterview: async () => ({ ok: true }),
      title: 'Method Editor',
      startLabel: 'Start interview',
      readyLabel: 'Ready',
      pendingLabel: 'Starting',
      startedLabel: 'Interview started',
      t: (/** @type {any} */ k, /** @type {any} */ p) => tEn(k, p),
    })))
    await flushUi(rtl.act, 4)
    assert.equal(ensureCalls, 1, '切语言（t 引用变更）不得重启教练会话')
    assert.equal(host?.style.display, 'flex', '切语言后聊天宿主不得隐藏')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('P2 永恒扰动（布局形态切换）：useBriefSlides 跨重挂保页码且折叠侧栏即时 Toast 不滞后回放', async () => {
  const rtl = await loadRtl()
  /** @type {ReturnType<typeof useBriefSlides> | null} */
  let api = null
  function SlidesChild({ modeLabel }) {
    return createElement('div', { 'data-testid': 'slide-shell' }, `${modeLabel}:${String(api?.slides.mode)}:${String(api?.slides.index)}`)
  }
  function ParentShell({ fullscreen }) {
    api = useBriefSlides('s-1|drt_a|brief.json')
    return fullscreen
      ? createElement('section', { key: 'studio' }, createElement(SlidesChild, { modeLabel: 'studio' }))
      : createElement('aside', { key: 'sidebar' }, createElement(SlidesChild, { modeLabel: 'sidebar' }))
  }
  const slidesView = rtl.render(createElement(ParentShell, { fullscreen: false }))
  rtl.act(() => {
    api?.setMode(true)
    api?.setIndex(2)
  })
  assert.equal(slidesView.container.textContent, 'sidebar:true:2')
  slidesView.rerender(createElement(ParentShell, { fullscreen: true }))
  assert.equal(slidesView.container.textContent, 'studio:true:2', '全屏换容器重挂必须保住幻灯模式与页码')
  rtl.cleanup()

  /** @type {{ seq: number; message: string } | null} */
  let currentNotice = null
  const makeProps = (/** @type {boolean} */ wide) => /** @type {any} */ ({
    wide,
    expandSidebar: () => {},
    t: tZh,
    useSessions: (/** @type {any} */ sel) => sel({
      phase: 'ready',
      ids: ['s-1'],
      byId: { 's-1': { id: 's-1', title: 'R1', cwd: '/ws/a', updatedAt: 100 } },
      projectionsBySession: {},
    }),
    useWorkspaces: (/** @type {any} */ sel) => sel({
      phase: 'ready',
      items: [{ workspaceId: 'w-a', title: 'WS-A', path: '/ws/a', sessionIds: ['s-1'] }],
      archivedSessionIds: [],
      pinnedSessionIds: [],
    }),
    usePanelInfo: (/** @type {any} */ sel) => sel({ activePanelId: 'deep-research-hub' }),
    useActionNotices: (/** @type {any} */ sel) => sel(currentNotice),
    openSession: () => {},
    openSessionFinal: () => {},
    backToChat: () => true,
    promoteSession: async () => {},
    chooseWorkspace: async () => {},
    renameSession: async () => {},
    pinSession: async () => {},
    unpinSession: async () => {},
    archiveSession: async () => {},
    unarchiveSession: async () => {},
  })
  const sbView = rtl.render(createElement(ResearchSidebarBrowser, makeProps(false)))
  currentNotice = { seq: 1, message: '面板内不可归档' }
  sbView.rerender(createElement(ResearchSidebarBrowser, makeProps(false)))
  await flushUi(rtl.act, 3)
  const alertEl = document.body.querySelector('[role="alert"]')
  assert.ok(alertEl !== null && (alertEl.textContent ?? '').includes('面板内不可归档'), '折叠态 !wide 必须即时以 Toast 展示提示')

  sbView.rerender(createElement(ResearchSidebarBrowser, makeProps(true)))
  await flushUi(rtl.act, 2)
  assert.equal(sbView.container.querySelector('[data-testid="research-sidebar-notice-dismiss"]'), null, '展开后不得在 noticeBar 回放已过期的折叠态提示')
})

test('P3 永恒扰动（非破坏性预填环）：空框 / 重复 / 手改 / 清空后再填 / 无 useInput 完整闭合', () => {
  const A = '请补充 A 维度'
  const B = '请补充 B 维度'
  assert.equal(prefillActionOf({ currentDraft: '', prefilledCopy: null, copyText: A }), 'replace')
  assert.equal(prefillActionOf({ currentDraft: '用户手写内容', prefilledCopy: null, copyText: A }), 'append')
  assert.equal(prefillActionOf({ currentDraft: A, prefilledCopy: A, copyText: A }), 'skip')
  assert.equal(prefillActionOf({ currentDraft: A, prefilledCopy: A, copyText: B }), 'replace')
  assert.equal(prefillActionOf({ currentDraft: `${A} + 补充`, prefilledCopy: A, copyText: B }), 'append')
  assert.equal(prefillActionOf({ currentDraft: '', prefilledCopy: A, copyText: A }), 'replace', '发送/清空后不得永久卡死 skip')
  assert.equal(prefillActionOf({ currentDraft: null, prefilledCopy: null, copyText: A }), 'append')
})

test('P4 永恒扰动（异步并发不锁兄弟 & 切工作区立即清旧目录）', async () => {
  const rtl = await loadRtl()
  /** @type {Array<() => void>} */
  const resolvers = []
  let executed = 0
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ schema: 1, revision: 1 }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: () => new Promise((resolve) => {
      executed += 1
      resolvers.push(() => resolve({ ok: true, value: { result: { kind: 'success', text: `ok revision=${executed + 1}` } } }))
    }),
  })

  const dView = rtl.render(createElement(DefaultsPanel, /** @type {any} */ ({ sessionId: 's-p4', store, t: tZh })))
  await rtl.waitFor(() => {
    const btn = /** @type {HTMLButtonElement | null} */ (dView.container.querySelector('[data-testid="defaults-depth"]'))
    if (btn === null || btn.disabled) throw new Error('wait ready')
  })
  const input = /** @type {HTMLInputElement | null} */ (dView.container.querySelector('[data-testid="defaults-audience"]'))
  const pill = /** @type {HTMLButtonElement | null} */ (dView.container.querySelector('[data-testid="defaults-source-academic"]'))
  assert.ok(input !== null && pill !== null)
  rtl.fireEvent.focus(input)
  rtl.fireEvent.change(input, { target: { value: 'Board' } })
  rtl.fireEvent.blur(input)
  await flushUi(rtl.act, 2)
  assert.equal(executed, 1, 'blur 必须触发写盘')
  assert.equal(pill.disabled, false, 'blur 写盘 pending 期间不得禁用兄弟 Pill')
  rtl.fireEvent.click(pill)
  while (resolvers.length > 0) {
    await rtl.act(async () => { resolvers.shift()?.() })
    await flushUi(rtl.act, 2)
  }
  assert.equal(executed, 2)
  rtl.cleanup()

  const sourceA = makeMaliciousRunSource({ tree: { 'drt_ws-a': { 'question.md': '# Q\nA\n' } } }).source
  const deferredB = createDeferred()
  const sourceB = makeMaliciousRunSource({ tree: { 'drt_ws-b': { 'question.md': '# Q\nB\n' } } }).source
  const pendingSourceB = { ...sourceB, list: async (/** @type {string} */ p, /** @type {AbortSignal | undefined} */ sig) => p === '.' ? /** @type {Promise<any>} */ (deferredB.promise) : sourceB.list(p, sig) }
  let currentWs = '/ws/a'
  const sessionsState = {
    ids: ['s-a', 's-b'],
    byId: { 's-a': { id: 's-a', cwd: '/ws/a', updatedAt: 2 }, 's-b': { id: 's-b', cwd: '/ws/b', updatedAt: 1 } },
    projectionsBySession: {},
  }
  const wsState = {
    phase: 'ready',
    items: [{ workspaceId: 'wa', title: 'A', path: '/ws/a', sessionIds: ['s-a'] }, { workspaceId: 'wb', title: 'B', path: '/ws/b', sessionIds: ['s-b'] }],
    archivedSessionIds: [],
  }
  const stubMethodLibrary = { readLibrary: async () => ({ kind: 'absent' }), ensureCoach: async () => ({}), sendCoach: async () => ({ ok: false }), watchCoach: () => () => {}, listDir: async () => [], readPreview: async () => null }
  const makeHubProps = () => /** @type {any} */ ({
    t: tZh,
    useSessions: (/** @type {any} */ sel) => sel(sessionsState),
    useWorkspaces: (/** @type {any} */ sel) => sel(wsState),
    selectedWorkspacePath: { getSnapshot: () => currentWs, subscribe: () => () => {} },
    runSource: (/** @type {string} */ sid) => sid === 's-a' ? sourceA : pendingSourceB,
    methodLibrary: stubMethodLibrary,
    openSession: () => {},
    openStatus: () => {},
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
  })
  const hubView = rtl.render(createElement(ResearchHubPanel, makeHubProps()))
  await rtl.waitFor(() => {
    if (hubView.container.querySelector('[data-hub-run-slug="ws-a"]') === null) throw new Error('wait A')
  })
  currentWs = '/ws/b'
  hubView.rerender(createElement(ResearchHubPanel, makeHubProps()))
  await flushUi(rtl.act, 2)
  assert.equal(hubView.container.querySelector('[data-hub-run-slug="ws-a"]'), null, '切工作区必须立刻清掉旧目录卡片')
  await rtl.act(async () => { /** @type {any} */ (deferredB).resolve([]) })
})

test('P5 永恒扰动（唯一门面离场守卫全通道矩阵）：全部离场入口统一服从 hubLeaveGuard', async () => {
  const calls = /** @type {string[]} */ ([])
  const hubId = /** @type {any} */ (RESEARCH_HUB_PANEL_ID)
  const leadId = /** @type {any} */ ('s-lead')
  const childId = /** @type {any} */ ('s-child')
  const bench = await createDshClientBench({
    mainPanels: [hubId],
    initialPanelId: hubId,
    withRightbarTabs: true,
    shortcuts: /** @type {any} */ ([
      { id: 'session.new', label: 'New', binding: { code: 'KeyN', modifiers: ['meta'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
      { id: 'workspace.add', label: 'Add', binding: { code: 'KeyO', modifiers: ['meta'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
      { id: 'session.archive', label: 'Archive', binding: { code: 'KeyA', modifiers: ['meta', 'alt'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
    ]),
    sessions: {
      phase: 'ready',
      ids: ['s-lead'],
      byId: { 's-lead': { id: leadId, cwd: '/ws/a', blank: false, retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    },
    workspaces: { items: [{ workspaceId: 'w-a', title: 'A', path: '/ws/a', sessionIds: ['s-lead'] }] },
    uiWorkspace: {
      openSession: (t) => {
        const rec = /** @type {{ childSessionId?: string }} */ (/** @type {unknown} */ (t))
        calls.push(`openSession:${typeof t === 'string' ? t : String(rec.childSessionId ?? '')}`)
      },
      archiveSession: async (id) => { calls.push(`archiveSession:${id}`) },
    },
  })

  try {
    let allowLeave = false
    const hubNav = createHubNavControl(bench.layout, hubId)
    hubNav.registerHubLeaveGuard(() => allowLeave)
    const rightNav = createRightbarNav(
      /** @type {any} */ ({ openResource: () => {}, mounted: makeObservable('s-lead') }),
      /** @type {any} */ (bench.ctx.get('uiWorkspace')),
      () => { hubNav.backToChat() },
      hubNav.canLeaveActivePanel,
    )

    let chosenWs = 0
    let startedResearch = 0
    registerResearchSidebar(bench.ctx, {
      startResearch: () => { if (hubNav.canLeaveActivePanel()) startedResearch += 1 },
      openSession: (id) => { if (hubNav.canLeaveActivePanel()) rightNav.openSession(id) },
      openSessionFinal: (id, path) => { if (hubNav.canLeaveActivePanel()) rightNav.openSessionFinal(id, path) },
      backToChat: hubNav.backToChat,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => { chosenWs += 1 },
      canLeaveActivePanel: hubNav.canLeaveActivePanel,
      t: /** @type {any} */ (tZh),
    })
    await Promise.resolve()

    const shellEntry = /** @type {any} */ (bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0])
    assert.ok(shellEntry !== undefined)
    const shellProps = /** @type {{ selectPanel?: (id: any) => void }} */ (shellEntry.inject?.() ?? {})

    // 1) 守卫拦截：全部通道均不得突变面板或触发底层调用
    assert.equal(hubNav.backToChat(), false)
    shellProps.selectPanel?.('settings')
    rightNav.openMember(leadId, childId)
    assert.equal(bench.shortcuts?.fireKey('KeyN', ['meta']), true)
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['meta']), true)
    assert.equal(bench.shortcuts?.fireKey('KeyA', ['meta', 'alt']), true)
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, hubId, '守卫拒绝期间 Hub 面板不得关闭')
    assert.deepEqual(calls, [], '守卫拒绝期间不得发生 openSession / archiveSession')
    assert.equal(chosenWs, 0)
    assert.equal(startedResearch, 0)

    // 2) 放行后：全部离场通道正常工作
    allowLeave = true
    rightNav.openMember(leadId, childId)
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['meta']), true)
    assert.equal(bench.shortcuts?.fireKey('KeyN', ['meta']), true)
    assert.equal(hubNav.backToChat(), true)
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, null)
    assert.ok(/** @type {readonly string[]} */ (calls).includes('openSession:s-child'))
    assert.equal(chosenWs, 1)
    assert.equal(startedResearch, 1)
  } finally {
    await bench.dispose()
  }
})

test('S1 client-dom-helpers：JSDOM Node.prototype 注册 util.inspect.custom，DOM 断言失败毫秒级返回紧凑标签', async () => {
  const { inspect } = await import('node:util')
  const inspectSym = Symbol.for('nodejs.util.inspect.custom')
  assert.equal(typeof Node.prototype[inspectSym], 'function', 'installClientDom 必须在 Node.prototype 注册 util.inspect.custom 防止 Node 24 递归展开卡顿')
  const btn = document.createElement('button')
  btn.id = 'probe-id'
  btn.setAttribute('data-testid', 'probe-btn')
  btn.className = 'primary compact'
  const summary = inspect(btn)
  assert.match(summary, /<button#probe-id\[data-testid="probe-btn"\]/, `自定义 inspect 应输出紧凑标签，实际：${summary}`)
  assert.ok(summary.length < 160, `自定义 inspect 输出须紧凑（<160 字符），实际 ${summary.length}`)

  const startedAt = Date.now()
  let caught = null
  try {
    assert.equal(btn, null)
  } catch (err) {
    caught = err
  }
  assert.ok(caught !== null)
  const serialized = inspect(caught)
  const actualSummary = inspect(/** @type {any} */ (caught).actual)
  const elapsedMs = Date.now() - startedAt
  assert.match(actualSummary, /<button#probe-id\[data-testid="probe-btn"\]/, 'err.actual 经 util.inspect 必须命中紧凑 DOM 摘要')
  assert.ok(serialized.length < 1_000, `AssertionError 序列化必须保持紧凑，实际长度 ${serialized.length}`)
  assert.ok(elapsedMs < 500, `DOM assert.equal + inspect 失败耗时须 <500ms，实际 ${elapsedMs}ms`)
})
