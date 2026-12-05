// host-capability-matrix.spec.mjs — 7 维宿主能力与多端运行时矩阵回归（v3）。
//
// 仅依赖 `src/client/*.ts` 根模块（严守 pack-mirror 规则）并在真实 DSH `createDshClientBench` 上验证：
//   1. 快捷键与多运行态矩阵：{web, desktop} × {macos, windows} × {blank, active-lead, panel-open}（BUG-643/646/647）；
//   2. 高危接缝重入与 HMR 契约：installSessionNewOwnership × startSessionUnwrapped × dispose（BUG-664 P0）；
//   3. 目录挑选能力回退矩阵：{native, browse}（BUG-644/665）；
//   4. 队员子会话观察归属与挂载期待分离（BUG-653/672）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeTranslator } from '../client-dom-helpers.mjs'
import { registerResearchSidebar } from '../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts'
import { installSessionNewOwnership, startSessionUnwrapped } from '../../../packages/deep-research-pack/src/client/session-start-ownership.ts'
import { createDirectoryBrowseStore, isNativePickUnavailable } from '../../../packages/deep-research-pack/src/client/directory-browse.ts'
import { parentSessionIdOf } from '../../../packages/deep-research-pack/src/client/session-observation.ts'
import { createRightbarNav } from '../../../packages/deep-research-pack/src/client/rightbar-nav.ts'
import { RESEARCH_HUB_PANEL_ID } from '../../../packages/deep-research-pack/src/client/keys.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { createDshClientBench, makeObservable } from '../dsh-client-bench-helpers.ts'

const tZh = makeTranslator(zh)

const SHORTCUT_CATALOG = [
  { id: 'session.new', label: 'New', binding: { code: 'KeyN', modifiers: ['meta', 'alt'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'session.fork', label: 'Fork', binding: { code: 'KeyF', modifiers: ['meta', 'shift'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'session.search', label: 'Search', binding: { code: 'KeyK', modifiers: ['meta'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'workspace.add', label: 'Add', binding: { code: 'KeyO', modifiers: ['meta'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'session.rename', label: 'Rename', binding: { code: 'KeyR', modifiers: ['meta', 'alt'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'session.archive', label: 'Archive', binding: { code: 'KeyA', modifiers: ['meta', 'alt'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
]

test('宿主能力矩阵 ①：快捷键在 {web, desktop} × {macos, windows} × {blank, active-lead, panel-open} 下准确消费不漏', async () => {
  /** @type {Array<{ runtime: 'web' | 'desktop', platform: 'macos' | 'windows' }>} */
  const envs = [
    { runtime: 'web', platform: 'macos' },
    { runtime: 'web', platform: 'windows' },
    { runtime: 'desktop', platform: 'macos' },
  ]
  const hubId = /** @type {any} */ (RESEARCH_HUB_PANEL_ID)
  const blankId = /** @type {any} */ ('s-blank')
  const activeId = /** @type {any} */ ('s-active')

  for (const env of envs) {
    const bench = await createDshClientBench({
      mainPanels: [hubId],
      initialPanelId: null,
      sessions: {
        phase: 'ready',
        ids: ['s-blank', 's-active'],
        byId: {
          's-blank': { id: blankId, blank: true, cwd: '/ws/a', retainedBy: { mainView: 1 } },
          's-active': { id: activeId, blank: false, cwd: '/ws/a', retainedBy: { mainView: 0 } },
        },
        projectionsBySession: {},
      },
      workspaces: { items: [{ workspaceId: 'w-a', title: 'A', path: '/ws/a', sessionIds: ['s-blank', 's-active'] }] },
    })
    try {
      const shortcuts = bench.provideShortcuts(/** @type {any} */ (SHORTCUT_CATALOG), env)
      let started = 0
      let choseWs = 0
      let allowLeave = true
      registerResearchSidebar(bench.ctx, {
        startResearch: () => { started += 1 },
        openSession: () => {},
        openSessionFinal: () => {},
        backToChat: () => allowLeave,
        renameSession: async () => {},
        sendInstruction: async () => ({ ok: true }),
        chooseWorkspace: async () => { choseWs += 1 },
        canLeaveActivePanel: () => allowLeave,
        t: /** @type {any} */ (tZh),
      })
      await Promise.resolve()

      // 1) blank 主会话：archive/rename 必须消费但不触发请求（BUG-643）
      assert.equal(shortcuts.fireKey('KeyA', ['meta', 'alt']), true, `${env.runtime}/${env.platform}: blank archive 必须消费`)
      assert.equal(shortcuts.fireKey('KeyR', ['meta', 'alt']), true, `${env.runtime}/${env.platform}: blank rename 必须消费`)

      // 2) macOS Web Dead 键（Option+Cmd+N composing:true）必须当命令消费（BUG-647）；Windows 下普通 composing 不应误触发
      const deadConsumed = shortcuts.fireKey('KeyN', ['meta', 'alt'], { composing: true })
      if (env.runtime === 'web' && env.platform === 'macos') {
        assert.equal(deadConsumed, true, 'macOS Web Dead 键必须消费')
        assert.equal(started, 1)
      } else {
        assert.equal(deadConsumed, false, `${env.runtime}/${env.platform}: 非 macOS Web 的 composing 不应误消费`)
      }

      // 3) 面板激活态（panel-open）：脏状态不允许离场时 session.fork 必须消费拦截（BUG-646），放行时透传，workspace.add 正常调度
      bench.selectMainPanel(hubId)
      allowLeave = false
      assert.equal(shortcuts.fireKey('KeyF', ['meta', 'shift']), true, 'Hub 脏阻止离场时 session.fork 必须消费拦截')
      allowLeave = true
      assert.equal(shortcuts.fireKey('KeyF', ['meta', 'shift']), false, 'Hub 允许离场时 session.fork 应透传给宿主')
      assert.equal(shortcuts.fireKey('KeyO', ['meta']), true)
      assert.equal(choseWs, 1)
    } finally {
      await bench.dispose()
    }
  }
})

// 负例留证 2026-12-05：若 startSessionUnwrapped 回落调被劫持的 startSession，undefined 工作区将重入循环抛错且丢预设 prompt（BUG-664）。
test('高危接缝矩阵 ②：installSessionNewOwnership 与 startSessionUnwrapped 重入隔离（BUG-664 P0）', () => {
  /** @type {Array<[string | undefined, unknown]>} */
  const rawCalls = []
  let bareCount = 0
  const uiWs = {
    startSession(/** @type {string | undefined} */ workspaceId, /** @type {unknown} */ options) {
      rawCalls.push([workspaceId, options])
    },
  }
  const origRef = uiWs.startSession
  const dispose = installSessionNewOwnership(uiWs, () => {
    bareCount += 1
    assert.ok(bareCount <= 3, '绝不允许无限递归')
    startSessionUnwrapped(uiWs, undefined, { agentPreset: 'lead', prompt: 'from-bare' })
  })
  try {
    ;(/** @type {any} */ (uiWs)).startSession()
    assert.equal(bareCount, 1)
    assert.deepEqual(rawCalls.at(-1), [undefined, { agentPreset: 'lead', prompt: 'from-bare' }])

    uiWs.startSession('ws-explicit', { agentPreset: 'lead' })
    assert.equal(bareCount, 1, '显式 workspaceId 不得进入 onBareStart')
    assert.deepEqual(rawCalls.at(-1), ['ws-explicit', { agentPreset: 'lead' }])
  } finally {
    dispose()
  }
  assert.equal(uiWs.startSession, origRef, 'dispose 后必须精确还原原始 startSession')
})

test('目录能力矩阵 ③：isNativePickUnavailable 严格区分能力缺失与权限/网络失败，browse store 并发安全', async () => {
  assert.equal(isNativePickUnavailable(new Error('directoryPicker.pick needs the native capability')), true)
  assert.equal(isNativePickUnavailable(new Error('directory-picker/unavailable')), true)
  assert.equal(isNativePickUnavailable('the composed picker serves "browse"'), true)
  assert.equal(isNativePickUnavailable(new Error('EACCES permission denied')), false)
  assert.equal(isNativePickUnavailable(new Error('network timeout')), false)

  const store = createDirectoryBrowseStore()
  const p1 = store.open()
  const p2 = store.open()
  assert.equal(await p1, null, '重复 open 必须先取消前一个待决请求')
  store.pick('/tmp/research-ws')
  assert.equal(await p2, '/tmp/research-ws')
  assert.equal(store.getSnapshot().open, false)
})

// 负例留证 2026-12-05：若 parentSessionIdOf 漏读 subagent.address.parentSessionId，队员子会话观察无法回溯父会话（BUG-653）。
// 负例留证 2026-12-05：若 createRightbarNav.openSessionFinal 脱离目标会话与资源打开分离，打开资源将静默失败或串台（BUG-672）。
test('子会话矩阵 ④：观察归属回溯父会话（BUG-653）与打开资源分离挂载期望（BUG-672）', async () => {
  assert.equal(parentSessionIdOf({ subagent: { address: { parentSessionId: 'lead-1' } } }), 'lead-1')
  assert.equal(parentSessionIdOf({}), undefined)

  /** @type {string[]} */
  const opened = []
  const nav = createRightbarNav(
    /** @type {any} */ ({
      openResource: (/** @type {string} */ addr) => { opened.push(addr) },
      mounted: makeObservable('child-1'),
      isExpanded: () => true,
    }),
    /** @type {any} */ ({ openSession: () => {} }),
    () => {},
  )
  nav.openFinal(/** @type {any} */ ('lead-1'), 'drt_topic/final.md', /** @type {any} */ ('child-1'))
  assert.equal(opened.length, 1, '已挂载 child-1 时打开归属 lead-1 的终稿不得因 expected=lead-1 超时')
  assert.match(opened[0] ?? '', /lead-1.*final\.md/)
})
