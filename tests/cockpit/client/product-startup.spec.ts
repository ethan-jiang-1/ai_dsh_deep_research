// 负例留证 2026-12-09：BUG-737——method-coach 会话被新研究复用改写；红配方：shouldForceNewResearchSession 恒 false → 本例红。
// product-startup — GUI 侧工作区记忆的纯谓词（D40）；不碰 DOM/localStorage。
import { onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  CURRENT_SESSION_KEY, PRODUCT_WORKSPACE_KEY, PRODUCT_TITLE_PREFIX,
  buildMemberSessionTarget, buildStartResearchOptions, needsProductSwitch, shouldForceNewResearchSession,
  openResourceWhenMounted, openTabWhenMounted, pickProductWorkspace, pickStartWorkspaceId, readCurrentSessionId,
  type SidebarRightResourceHost,
} from '../../../packages/deep-research-pack/src/client/contract/startup.ts'
import { createRightbarNav } from '../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts'

const sid = (id: string): SessionId => id as SessionId

test('readCurrentSessionId：裸 id / {sessionId} / 坏值', () => {
  assert.equal(readCurrentSessionId(null), null)
  assert.equal(readCurrentSessionId(''), null)
  assert.equal(readCurrentSessionId('"session-a"'), 'session-a')
  assert.equal(readCurrentSessionId('{"sessionId":"session-b"}'), 'session-b')
  assert.equal(readCurrentSessionId('{"sessionId":42}'), null)
  assert.equal(readCurrentSessionId('not-json'), null)
})

test('pickProductWorkspace：保存 id 优先，其次唯一标题', () => {
  const items = [
    { workspaceId: 'w1', title: 'other', path: '/p/other' },
    { workspaceId: 'w2', title: `${PRODUCT_TITLE_PREFIX}acme`, path: '/p/acme' },
  ]
  assert.equal(pickProductWorkspace(items, 'w1')?.workspaceId, 'w1')
  assert.equal(pickProductWorkspace(items, 'gone')?.workspaceId, 'w2')
  assert.equal(pickProductWorkspace(items, null)?.workspaceId, 'w2')
  const [firstItem] = items
  assert.ok(firstItem)
  assert.equal(pickProductWorkspace([firstItem], null), null)
  assert.equal(pickProductWorkspace([], null), null)
})

test('needsProductSwitch：会话成员按 workspace.sessionIds 判定，不再看 cwd', () => {
  const workspaces = [{ sessionIds: ['s1'] }, { sessionIds: ['s2'] }]
  assert.equal(needsProductSwitch(undefined, workspaces), true)
  assert.equal(needsProductSwitch(null, workspaces), true)
  assert.equal(needsProductSwitch('s-orphan', workspaces), true, '不属于任何 workspace 的 cwd-only 会话需要切到产品会话')
  assert.equal(needsProductSwitch('s1', workspaces), false, '已属于已登记 workspace 的会话不强切')
  assert.equal(needsProductSwitch('s2', workspaces), false)
  assert.equal(needsProductSwitch('s1', [{ sessionIds: [] }]), true)
})

test('键名稳定（vendor 约定 + 产品键）', () => {
  assert.equal(CURRENT_SESSION_KEY, 'dsh.sessions.current')
  assert.equal(PRODUCT_WORKSPACE_KEY, 'dsh.deep-research.workspaceId.v1')
})

// 负例留证 2026-11-27：BUG-451——startResearch 用自定义 initialPrompt 调用 uiWorkspace.startSession 导致草稿丢失；
//   红配方：传 initialPrompt 或删 buildStartResearchOptions → 红。
// 负例留证 2026-12-04：BUG-545——无 prompt 时 buildStartResearchOptions 返回 undefined，导致 ui-workspace createInWorkspace
//   复用非 lead 角色空白会话；红配方：去掉 { agentPreset: 'lead' } → BUG-545 用例红。
test('BUG-737 新研究强制新建：只有内部 method-coach 活动会话才绕过原生复用', () => {
  assert.equal(shouldForceNewResearchSession('method-coach-abc'), true)
  assert.equal(shouldForceNewResearchSession('session-abc'), false)
  assert.equal(shouldForceNewResearchSession(undefined), false)
  assert.equal(shouldForceNewResearchSession(null), false)
})

test('BUG-451 & BUG-545 buildStartResearchOptions：使用 vendor 字段并始终锁定 agentPreset: lead', () => {
  assert.deepEqual(buildStartResearchOptions(undefined), { agentPreset: 'lead' })
  assert.deepEqual(buildStartResearchOptions('   '), { agentPreset: 'lead' })
  const opts = buildStartResearchOptions('请按监管口径研究 AI 芯片出口规则')
  assert.deepEqual(opts, { agentPreset: 'lead', prompt: '请按监管口径研究 AI 芯片出口规则', whenDraftExists: 'append' })
  assert.equal('initialPrompt' in opts, false)
})

// 负例留证 2026-11-27：BUG-459——从 ResearchHub 返回对话时会话右栏尚未完成重挂，直接调 openResource 会抛
// `sidebarRight: no session surface is mounted` 并被静默吞掉；且已收起的右栏必须确保展开。
// 红配方：删除 startup.ts openResourceWhenMounted 或移除重试 / toggleExpanded 逻辑 → 本例红。
test('BUG-459 openResourceWhenMounted：等待会话右栏重挂后打开资源，并在收起时展开右栏', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  onTestFinished(() => { vi.useRealTimers() })
  let attempts = 0
  let expanded = false
  const opened: string[] = []
  let errors = 0
  const cancel = openResourceWhenMounted(
    {
      openResource(addr: string) {
        attempts += 1
        if (attempts < 3) throw new Error('sidebarRight: no session surface is mounted')
        opened.push(addr)
      },
      isExpanded: () => expanded,
      toggleExpanded: () => { expanded = true },
    },
    'dsh-resource://file/session/s1/archive/drt_a/final/readable-v1.md',
    { intervalMs: 5, maxAttempts: 20, onError: () => { errors += 1 } },
  )
  for (let i = 0; i < 4; i += 1) vi.advanceTimersByTime(5)
  cancel()
  assert.deepEqual(opened, ['dsh-resource://file/session/s1/archive/drt_a/final/readable-v1.md'])
  assert.equal(expanded, true, '原本收起的右栏必须被展开')
  assert.equal(errors, 0)

  // dispose 时取消挂起重试，避免已卸载插件继续调宿主接口
  let postCancelAttempts = 0
  const cancelImmediate = openResourceWhenMounted(
    {
      openResource() {
        postCancelAttempts += 1
        throw new Error('sidebarRight: no session surface is mounted')
      },
    },
    'dsh-resource://file/session/s1/drt_a/final.md',
    { intervalMs: 5, maxAttempts: 10 },
  )
  cancelImmediate()
  vi.advanceTimersByTime(30)
  assert.equal(postCancelAttempts, 1, '取消后不得继续调度后台重试')
})

// 负例留证 2026-11-28：BUG-471——当前会话 A 仍挂载在右栏时跨会话打开会话 B 的终稿/状态页，
// 旧 openResourceWhenMounted 不核对 expectedSessionId 会直接把资源错开在会话 A；openMember 丢弃 parentSessionId。
// 红配方：去掉 expectedSessionId 校验或 openTabWhenMounted / buildMemberSessionTarget → 本例红。
test('BUG-471 openResourceWhenMounted / openTabWhenMounted / buildMemberSessionTarget：等待目标会话挂载不串台且成员地址携带 parentSessionId', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  onTestFinished(() => { vi.useRealTimers() })
  let mountedSession = 'sessionA'
  const listeners = new Set<() => void>()
  let expanded = false
  const openedResources: Array<readonly [string, string]> = []
  const openedTabs: Array<readonly [string, string, unknown]> = []
  const host: SidebarRightResourceHost = {
    mounted: {
      getSnapshot: () => mountedSession,
      subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    },
    openResource: (addr: string) => { openedResources.push([mountedSession, addr]) },
    openTab: (kind: string, opts?: unknown) => { openedTabs.push([mountedSession, kind, opts]) },
    isExpanded: () => expanded,
    toggleExpanded: () => { expanded = true },
  }

  const cancelRes = openResourceWhenMounted(host, 'dsh-resource://file/session/sessionB/drt_b/final.md', {
    expectedSessionId: 'sessionB',
    intervalMs: 10,
    maxAttempts: 20,
  })
  const cancelTab = openTabWhenMounted(host, 'research-status', {
    expectedSessionId: 'sessionB',
    intervalMs: 10,
    maxAttempts: 20,
  })

  // 尚在 sessionA 时绝不能误开
  assert.deepEqual(openedResources, [])
  assert.deepEqual(openedTabs, [])

  // 延迟切换到 sessionB 并通知 mounted 订阅者
  setTimeout(() => {
    mountedSession = 'sessionB'
    for (const fn of listeners) fn()
  }, 15)
  vi.advanceTimersByTime(20)
  cancelRes()
  cancelTab()

  assert.deepEqual(openedResources, [['sessionB', 'dsh-resource://file/session/sessionB/drt_b/final.md']])
  assert.deepEqual(openedTabs, [['sessionB', 'research-status', undefined]])
  assert.equal(expanded, true)

  // 负控：超时未切到目标会话走 onError，绝不在旧会话误开
  let timeoutErr: unknown = null
  const cancelMiss = openTabWhenMounted(host, 'research-status', {
    expectedSessionId: 'sessionC',
    intervalMs: 5,
    maxAttempts: 2,
    onError: (e: unknown) => { timeoutErr = e },
  })
  vi.advanceTimersByTime(20)
  cancelMiss()
  assert.ok(timeoutErr !== null, '超时未命中目标会话应触发 onError')
  assert.equal(openedTabs.length, 1, '超时绝不得在错误会话上打开页签')

  // openMember 地址契约 + createRightbarNav 端到端装配
  assert.deepEqual(buildMemberSessionTarget('lead-1', 'member-2'), {
    parentSessionId: 'lead-1',
    childSessionId: 'member-2',
    mode: 'continuable',
  })
  assert.equal(buildMemberSessionTarget('lead-1', 'lead-1'), 'lead-1')

  type WorkspaceNavLike = Parameters<typeof createRightbarNav>[1]
  const navOpenedSessions: Array<Parameters<WorkspaceNavLike['openSession']>[0]> = []
  let navBackCount = 0
  const nav = createRightbarNav(
    host,
    { openSession: (sessionTarget) => { navOpenedSessions.push(sessionTarget) } },
    () => { navBackCount += 1 },
  )
  nav.openMember(sid('lead-1'), sid('member-2'))
  nav.openSessionFinal(sid('sessionB'), 'drt_b/final.md')
  nav.revealGraphTab('W2.1')
  nav.dispose()
  assert.deepEqual(navOpenedSessions, [
    { parentSessionId: sid('lead-1'), childSessionId: sid('member-2'), mode: 'continuable' },
    sid('sessionB'),
  ])
  assert.equal(navBackCount, 1)
  assert.deepEqual(openedTabs[openedTabs.length - 1], ['sessionB', 'research-status', undefined])
  assert.deepEqual(nav.requestedStatusView.get(), { view: 'graph', nodeId: 'W2.1', seq: 1 })
})

// 负例留证 2026-11-28：BUG-479——startResearch 忽略当前工作区硬取旧 localStorage PRODUCT_WORKSPACE_KEY，
// 且 buildStartResearchOptions 使用 whenDraftExists:'keep' 静默丢弃透镜 prompt。
// 红配方：把 whenDraftExists 改回 'keep' 或 pickStartWorkspaceId 优先用 savedId → 本例红。
test('BUG-479 pickStartWorkspaceId 与 buildStartResearchOptions：优先当前会话工作区且已有草稿采用 append', () => {
  const items = [
    { workspaceId: 'w-old', title: `${PRODUCT_TITLE_PREFIX}old`, path: '/p/old' },
    { workspaceId: 'w-cur', title: 'user-workspace', path: '/p/cur' },
  ]
  assert.equal(pickStartWorkspaceId(items, 'w-cur', 'w-old'), 'w-cur')
  assert.equal(pickStartWorkspaceId(items, undefined, 'w-old'), 'w-old')
  assert.equal(buildStartResearchOptions('透镜提示')?.whenDraftExists, 'append')
})

// 负例留证 2026-11-29：client-hitl ⑤e/⑤f 实抓——DSH `SidebarRightController` 是 ES6 class，
// `openTab` / `openResource` / `isExpanded` / `toggleExpanded` 内部均调用 `this.require()`。
// `openTabWhenMounted` 此前把 `const openTab = sidebarRight.openTab` 拆离宿主后调用，
// 导致真实宿主下 `this === undefined` 抛出 `TypeError: Cannot read properties of undefined (reading 'require')`，
// 每次 HITL 挂起自动展开及页签跳转全静默失败。
// 红配方：把 `startup.ts` 的 `sidebarRight.openTab?.(...)` 改回 `const openTab = sidebarRight.openTab; openTab?.(...)` → 本例红。
test('SidebarRightController class receiver：openTabWhenMounted / openResourceWhenMounted 不得拆离 this 上下文', () => {
  class ClassSidebarRightController {
    #expanded = false
    readonly opened: Array<readonly ['resource', string] | readonly ['tab', string, unknown]> = []
    #require() { return { sessionId: 's1' } }
    openResource(addr: string): void {
      this.#require()
      this.opened.push(['resource', addr])
      this.#expanded = true
    }
    openTab(kind: string, opts?: unknown): void {
      this.#require()
      this.opened.push(['tab', kind, opts])
      this.#expanded = true
    }
    isExpanded(): boolean {
      this.#require()
      return this.#expanded
    }
    toggleExpanded(): void {
      this.#require()
      this.#expanded = !this.#expanded
    }
  }

  const host = new ClassSidebarRightController()
  const errors: unknown[] = []
  const cancelTab = openTabWhenMounted(host, 'research-status', { onError: (e: unknown) => { errors.push(e) } })
  cancelTab()
  const firstErr = errors[0]
  const firstErrText = firstErr instanceof Error ? firstErr.message : typeof firstErr === 'string' ? firstErr : '<unknown error>'
  assert.equal(errors.length, 0, `openTab 不得因拆离 this 抛错：${firstErrText}`)
  assert.deepEqual(host.opened, [['tab', 'research-status', undefined]])
  assert.equal(host.isExpanded(), true)

  const cancelRes = openResourceWhenMounted(host, 'dsh-resource://file/session/s1/drt_a/final.md', { onError: (e: unknown) => { errors.push(e) } })
  cancelRes()
  assert.equal(errors.length, 0)
  assert.deepEqual(host.opened[1], ['resource', 'dsh-resource://file/session/s1/drt_a/final.md'])
})


// 负例留证 2026-12-06：BUG-646 / BUG-664 — session.new 接管、无参重入防递归与非 LIFO 卸载安全。
test('BUG-646 / BUG-664 installSessionNewOwnership：裸 startSession 归研究侧、undefined 零无限递归且非 LIFO 卸载安全', async () => {
  const { installSessionNewOwnership } = await import('../../../packages/deep-research-pack/src/client/contract/session-start-ownership.ts')
  const { createWorkspaceBoot } = await import('../../../packages/deep-research-pack/src/client/contract/workspace-boot.ts')
  const calls: Array<[string | undefined, unknown]> = []
  const uiWs = { startSession: (wsId?: string, opts?: unknown) => { calls.push([wsId, opts]) } }
  let researchStarts = 0
  createWorkspaceBoot({
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items: [] }) }, create: async () => ({ workspaceId: 'w' }) },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: {} }) } },
    uiWorkspace: { ...uiWs, openSession: () => {}, pickDirectory: async () => null },
    storage: { getItem: () => null, setItem: () => {} },
  })
  const dispose = installSessionNewOwnership(uiWs, () => { researchStarts += 1; uiWs.startSession(undefined, { agentPreset: 'lead', prompt: 'hello' }) })
  uiWs.startSession()
  assert.equal(researchStarts, 1)
  assert.deepEqual(calls, [[undefined, { agentPreset: 'lead', prompt: 'hello' }]])
  uiWs.startSession('ws-1', { agentPreset: 'lead' })
  assert.deepEqual(calls.at(-1), ['ws-1', { agentPreset: 'lead' }])

  // 非 LIFO 卸载后不得再拦截
  const wrapped = uiWs.startSession
  const pluginBCalls: unknown[] = []
  uiWs.startSession = (w, o) => { pluginBCalls.push([w, o]); wrapped(w, o) }
  dispose()
  uiWs.startSession(undefined, { source: 'plugin-b' })
  assert.equal(researchStarts, 1)
  assert.equal(pluginBCalls.length, 1)
  assert.deepEqual(calls.at(-1), [undefined, { source: 'plugin-b' }])
})
