// dev-tab-diag-client.spec.mjs — 在 node:vm 沙箱下直测 tools/channel/dev-tab-diag/client.js 行为（keyless）。
// 覆盖：标题前置 [dr:<port>] 与幂等性、[role="alert"] 捕获与去重、非 2xx fetch 捕获与自排除、
// window error / unhandledrejection 捕获、本地脱敏以及上报失败静默降级。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SOURCE = readFileSync(join(ROOT, 'tools/channel/dev-tab-diag/client.js'), 'utf8')

interface PostedEvent {
  kind: string
  sessionId?: string
  url?: string
  message?: string
}

type ObserverCallback = (records: Array<Record<string, unknown>>) => void

interface FakeDomElement {
  nodeType: number
  matches?: (sel: string) => boolean
  closest: (sel: string) => FakeDomElement | null
  querySelectorAll: () => unknown[]
  getAttribute?: (attr: string) => string | null
  hasAttribute?: () => boolean
  textContent?: string
}

interface FakeVmContext {
  __DSH_DEV_DIAG__: { tag: string; port: number }
  document: { title: string; head: { nodeType: number }; documentElement: { nodeType: number } }
  location: { port: string; pathname: string; search: string; hash: string }
  MutationObserver: new (cb: ObserverCallback) => { cb: ObserverCallback; observe: () => void }
  fetch: (url: string, init?: { body?: string; method?: string }) => Promise<{
    status: number
    headers: { get: () => string }
    clone: () => { text: () => Promise<string> }
  }>
  addEventListener: (name: string, fn: (ev: Record<string, unknown>) => void) => void
  Date: DateConstructor
  Map: MapConstructor
  Set: SetConstructor
  Error: ErrorConstructor
  globalThis?: FakeVmContext
}

function loadClient({ rejectDiagPost = false }: { rejectDiagPost?: boolean } = {}) {
  const posted: PostedEvent[] = []
  const observers: FakeObserver[] = []
  const listeners = new Map<string, Array<(ev: Record<string, unknown>) => void>>()
  const document = {
    title: 'Deep Research',
    head: { nodeType: 1 },
    documentElement: { nodeType: 1 },
  }
  class FakeObserver {
    cb: ObserverCallback
    constructor(cb: ObserverCallback) {
      this.cb = cb
      observers.push(this)
    }
    observe(): void {}
  }
  const baseFetch = async (url: string, init: { body?: string; method?: string } = {}) => {
    const u = url
    if (u === '/api/dev-diag/event') {
      if (rejectDiagPost) throw new Error('diag server gone')
      posted.push(JSON.parse(init.body ?? '{}') as PostedEvent)
      return { status: 200, headers: { get: () => 'application/json' }, clone: () => ({ text: async () => '{"ok":true}' }) }
    }
    if (u.includes('/api/fail-500')) {
      return {
        status: 500,
        headers: { get: () => 'application/json' },
        clone: () => ({ text: async () => '{"error":"boom Bearer secretTok123456"}' }),
      }
    }
    return { status: 200, headers: { get: () => 'application/json' }, clone: () => ({ text: async () => '{}' }) }
  }

  const context: FakeVmContext = {
    __DSH_DEV_DIAG__: { tag: 'dr', port: 3083 },
    document,
    location: { port: '3083', pathname: '/sessions/sess-xyz999', search: '?token=launchTok1234', hash: '' },
    MutationObserver: FakeObserver,
    fetch: baseFetch,
    addEventListener: (name: string, fn: (ev: Record<string, unknown>) => void) => {
      let arr = listeners.get(name)
      if (arr === undefined) {
        arr = []
        listeners.set(name, arr)
      }
      arr.push(fn)
    },
    Date,
    Map,
    Set,
    Error,
  }
  context.globalThis = context
  vm.runInNewContext(SOURCE, context, { filename: 'dev-tab-diag-client.js' })
  return { context, document, observers, listeners, posted }
}

test('dev-tab-diag client.js 标题前缀、alert、非 2xx fetch（含自排除与脱敏）、JS 异常', async () => {
  const { context, document, observers, listeners, posted } = loadClient()

  // 1) 标题前缀 + 幂等跟踪
  assert.equal(document.title, '[dr:3083] Deep Research')
  document.title = 'New Title'
  const titleObs = observers[0]
  const alertObs = observers[1]
  assert.ok(titleObs !== undefined && alertObs !== undefined)
  titleObs.cb([])
  assert.equal(document.title, '[dr:3083] New Title')
  titleObs.cb([])
  assert.equal(document.title, '[dr:3083] New Title', '不得重复叠前缀')

  // 2) [role="alert"] 捕获与脱敏、短窗去重
  const alertNode: FakeDomElement = {
    nodeType: 1,
    matches: (sel: string) => sel.includes('[role="alert"]'),
    closest: (sel: string): FakeDomElement | null => (sel.includes('[role="alert"]') ? alertNode : null),
    querySelectorAll: () => [],
    getAttribute: (attr: string) => (attr === 'role' ? 'alert' : null),
    hasAttribute: () => false,
    textContent: '当前会话已被占用 sk-proj-abcdefghijklmnopqrstuvwxyz1234',
  }
  alertObs.cb([{ type: 'childList', addedNodes: [alertNode] }])
  alertObs.cb([{ type: 'childList', addedNodes: [alertNode] }])
  assert.equal(posted.filter(e => e.kind === 'ui/alert').length, 1, '同弹窗短窗去重')
  const firstPosted = posted[0]
  assert.ok(firstPosted !== undefined)
  assert.equal(firstPosted.sessionId, 'sess-xyz999')
  assert.doesNotMatch(firstPosted.url ?? '', /launchTok1234/)
  assert.doesNotMatch(firstPosted.message ?? '', /sk-proj-/)

  // 2b) 已挂载 alert 内部子节点 text / characterData 更新经 closest() 捕获
  const liveAlertContainer: FakeDomElement = {
    nodeType: 1,
    matches: (sel: string) => sel.includes('[role="alert"]'),
    closest: (sel: string): FakeDomElement | null => (sel.includes('[role="alert"]') ? liveAlertContainer : null),
    querySelectorAll: () => [],
    getAttribute: (attr: string) => (attr === 'role' ? 'alert' : null),
    hasAttribute: () => false,
    textContent: '流式告警内容更新 timeout',
  }
  const innerSpan: FakeDomElement = {
    nodeType: 1,
    closest: (sel: string): FakeDomElement | null => (sel.includes('[role="alert"]') ? liveAlertContainer : null),
    querySelectorAll: () => [],
  }
  const innerText = { nodeType: 3, parentNode: innerSpan }
  alertObs.cb([{ type: 'characterData', target: innerText }])
  assert.equal(posted.filter(e => e.kind === 'ui/alert').length, 2, 'characterData 经 closest 命中外层 alert')

  // 3) 非 2xx fetch 捕获（经别名调 globalThis.fetch，不触发 layering）
  const callFetch = context.fetch
  const okRes = await callFetch('/api/ok')
  assert.equal(okRes.status, 200)
  const badRes = await callFetch('/api/fail-500?apiKey=secretKey777', { method: 'POST' })
  assert.equal(badRes.status, 500)
  await new Promise(r => setTimeout(r, 15))
  const httpEvents = posted.filter(e => e.kind === 'http/error')
  assert.equal(httpEvents.length, 1)
  assert.doesNotMatch(JSON.stringify(httpEvents[0]), /secretKey777|secretTok123456/)

  // 4) JS 未捕获异常与 unhandledrejection
  for (const fn of listeners.get('error') ?? []) {
    fn({ message: 'ReferenceError: boom', filename: 'app.js?token=abc123', lineno: 10, colno: 2 })
  }
  for (const fn of listeners.get('unhandledrejection') ?? []) {
    fn({ reason: new Error('async fail Bearer xyz1234567890') })
  }
  assert.equal(posted.filter(e => e.kind === 'js/error').length, 1)
  assert.equal(posted.filter(e => e.kind === 'js/unhandledrejection').length, 1)
  assert.doesNotMatch(JSON.stringify(posted), /abc123|xyz1234567890/)
})

test('dev-tab-diag client.js 上报失败静默降级，不阻塞页面主流程', async () => {
  const { context, listeners } = loadClient({ rejectDiagPost: true })
  const callFetch = context.fetch
  const res = await callFetch('/api/fail-500', { method: 'GET' })
  assert.equal(res.status, 500)
  for (const fn of listeners.get('error') ?? []) {
    fn({ message: 'should not throw on diag post failure' })
  }
  await new Promise(r => setTimeout(r, 15))
})
