// 负例留证 2026-12-09：BUG-738——native picker 挂起无超时；红配方：删 Promise.race/timeout → 本例红。
// workspace-boot.spec.ts — 启动期工作区选择/恢复的纯逻辑契约（2026-11-03 P4 拆分）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { createWorkspaceBoot, waitReady, type WorkspaceSummary } from '../../../packages/deep-research-pack/src/client/contract/workspace-boot.ts'
import { CURRENT_SESSION_KEY, PRODUCT_WORKSPACE_KEY } from '../../../packages/deep-research-pack/src/client/contract/startup.ts'

const memoryStorage = (init: Record<string, string> = {}) => {
  const map = new Map<string, string>(Object.entries(init))
  return { getItem: (k: string): string | null => map.get(k) ?? null, setItem: (k: string, v: string): void => { map.set(k, v) }, map }
}

test('waitReady：pending → ready；超时返回当前快照', async () => {
  const list: { n: number; getSnapshot(): { readonly phase: 'pending' | 'ready' } } = {
    n: 0,
    getSnapshot() { this.n += 1; return { phase: this.n >= 2 ? 'ready' : 'pending' } },
  }
  assert.equal((await waitReady(list, 500)).phase, 'ready')
  const stuck: { getSnapshot(): { readonly phase: 'pending' | 'ready' } } = { getSnapshot: () => ({ phase: 'pending' }) }
  const started = Date.now()
  assert.equal((await waitReady(stuck, 50)).phase, 'pending')
  assert.ok(Date.now() - started >= 40, '超时应等满预算')
})

test('chooseWorkspace：选目录 → 登记 → 记 id → 开 Lead 会话', async () => {
  const calls: Array<unknown[]> = []
  const storage = memoryStorage()
  const boot = createWorkspaceBoot({
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items: [] }) }, create: async ({ path }) => ({ workspaceId: 'w-' + path }) },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: {} }) } },
    uiWorkspace: {
      pickDirectory: async () => '/proj',
      startSession: (id, opts) => { calls.push(['start', id, opts]) },
      openSession: () => { calls.push(['open']) },
    },
    storage,
  })
  await boot.chooseWorkspace()
  assert.deepEqual(calls, [['start', 'w-/proj', { agentPreset: 'lead' }]])
  assert.equal(storage.getItem(PRODUCT_WORKSPACE_KEY), 'w-/proj')

  const cancel = createWorkspaceBoot({
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items: [] }) }, create: async () => ({ workspaceId: 'x' }) },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: {} }) } },
    uiWorkspace: { pickDirectory: async () => null, startSession: () => { calls.push(['should-not']) }, openSession: () => {} },
    storage,
  })
  await cancel.chooseWorkspace()
  assert.equal(calls.length, 1, '取消选目录不产生会话')
})

test('BUG-738 native picker 挂起：有界超时后走 browse，无 browse 时显式报错（不永久 pending）', async () => {
  const never = (): Promise<string | null> => new Promise<string | null>(() => {})
  let browsed = 0
  const withBrowse = createWorkspaceBoot({
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items: [] }) }, create: async ({ path }) => ({ workspaceId: 'w-' + path }) },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: {} }) } },
    uiWorkspace: { pickDirectory: never, startSession: () => {}, openSession: () => {} },
    browse: { pick: async () => { browsed += 1; return '/from-browse' } },
    pickTimeoutMs: 20,
    pickTimeoutMessage: '选择目录超时',
    storage: memoryStorage(),
  })
  await withBrowse.chooseWorkspace()
  assert.equal(browsed, 1, '超时应回落到应用内目录浏览')

  const noBrowse = createWorkspaceBoot({
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items: [] }) }, create: async () => ({ workspaceId: 'x' }) },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: {} }) } },
    uiWorkspace: { pickDirectory: never, startSession: () => {}, openSession: () => {} },
    pickTimeoutMs: 20,
    pickTimeoutMessage: '选择目录超时',
    storage: memoryStorage(),
  })
  await assert.rejects(() => noBrowse.chooseWorkspace(), /选择目录超时/, '无 browse 时必须显式报错，不得永久挂起')
})

test('ensureProductWorkspace：当前会话不属于任何已登记工作区才切换；已归产品工作区不切', async () => {
  const itemsFor = (sessionIds: readonly SessionId[]): readonly WorkspaceSummary[] => [
    { workspaceId: 'w1', title: 'Deep Research — proj', path: '/proj', sessionIds },
  ]
  const make = (sessionIds: readonly SessionId[], saved = 'w1') => {
    const calls: string[] = []
    const storage = memoryStorage({ [PRODUCT_WORKSPACE_KEY]: saved, [CURRENT_SESSION_KEY]: JSON.stringify('s1') })
    const boot = createWorkspaceBoot({
      workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items: itemsFor(sessionIds) }) }, create: async () => ({ workspaceId: 'x' }) },
      sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: { s1: { cwd: '/proj' } } }) } },
      uiWorkspace: { pickDirectory: async () => null, startSession: (id) => { calls.push(id) }, openSession: () => {} },
      storage,
    })
    return { boot, calls }
  }
  const switched = make([])
  await switched.boot.ensureProductWorkspace()
  assert.deepEqual(switched.calls, ['w1'], '会话未登记到任何工作区 → 切回产品工作区')
  const kept = make([SessionId('s1')])
  await kept.boot.ensureProductWorkspace()
  assert.deepEqual(kept.calls, [], '会话已归产品工作区 → 不切')
})

test('ensureProductWorkspace：effect teardown（signal abort）后不再启动会话', async () => {
  const items: readonly WorkspaceSummary[] = [{ workspaceId: 'w1', title: 'Deep Research — proj', path: '/proj', sessionIds: [] }]
  const calls: string[] = []
  const controller = new AbortController()
  // abort 发生在第一个 cancelled() 检查之后（读 saved 时）——只有 startSession 前的第二次检查能拦住。
  const storage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (key: string) => {
      if (key === PRODUCT_WORKSPACE_KEY) { controller.abort(); return 'w1' }
      if (key === CURRENT_SESSION_KEY) return JSON.stringify('s1')
      return null
    },
    setItem: () => {},
  }
  const boot = createWorkspaceBoot({
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items }) }, create: async () => ({ workspaceId: 'x' }) },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: { s1: { cwd: '/other' } } }) } },
    uiWorkspace: { pickDirectory: async () => null, startSession: (id) => { calls.push(id) }, openSession: () => {} },
    storage,
  })
  await boot.ensureProductWorkspace(controller.signal)
  assert.deepEqual(calls, [], '已 dispose 的 effect 不应再开会话')
})

test('ensureProductWorkspace：多工作区 F5 恢复已登记工作区 B 会话时不强切回产品工作区 A', async () => {
  const items: readonly WorkspaceSummary[] = [
    { workspaceId: 'w-a', title: 'Deep Research — A', path: '/ws/a', sessionIds: [] },
    { workspaceId: 'w-b', title: 'Space B', path: '/ws/b', sessionIds: [SessionId('s-b')] },
  ]
  const calls: string[] = []
  const storage = memoryStorage({ [PRODUCT_WORKSPACE_KEY]: 'w-a', [CURRENT_SESSION_KEY]: JSON.stringify('s-b') })
  const boot = createWorkspaceBoot({
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items }) }, create: async () => ({ workspaceId: 'x' }) },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: { 's-b': { cwd: '/ws/b' } } }) } },
    uiWorkspace: { pickDirectory: async () => null, startSession: (id) => { calls.push(id) }, openSession: () => {} },
    storage,
  })
  await boot.ensureProductWorkspace()
  assert.deepEqual(calls, [], '当前会话属于已登记工作区 B 时不得强切回产品工作区 A 开空白会话')
})
