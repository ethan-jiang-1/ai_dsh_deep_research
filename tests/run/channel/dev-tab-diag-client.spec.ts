// dev-tab-diag-client.spec.mjs — 在 node:vm 沙箱下直测 tools/channel/dev-tab-diag/client.js 行为（keyless）。
// 覆盖：标题前置 [dr:<port>] 与幂等性、[role="alert"] 捕获与去重、非 2xx fetch 捕获与自排除、
// window error / unhandledrejection 捕获、本地脱敏以及上报失败静默降级。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SOURCE = readFileSync(join(ROOT, 'tools/channel/dev-tab-diag/client.js'), 'utf8')

function loadClient({ rejectDiagPost = false } = {}) {
  const posted = []
  const observers = []
  const listeners = new Map()
  const document = {
    title: 'Deep Research',
    head: { nodeType: 1 },
    documentElement: { nodeType: 1 },
  }
  class FakeObserver {
    constructor(cb) {
      this.cb = cb
      observers.push(this)
    }
    observe() {}
  }
  const baseFetch = async (url, init = {}) => {
    const u = String(url)
    if (u === '/api/dev-diag/event') {
      if (rejectDiagPost) throw new Error('diag server gone')
      posted.push(JSON.parse(String(init.body ?? '{}')))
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

  const context = {
    __DSH_DEV_DIAG__: { tag: 'dr', port: 3083 },
    document,
    location: { port: '3083', pathname: '/sessions/sess-xyz999', search: '?token=launchTok1234', hash: '' },
    MutationObserver: FakeObserver,
    fetch: baseFetch,
    addEventListener: (name, fn) => {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(fn)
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
  observers[0].cb([])
  assert.equal(document.title, '[dr:3083] New Title')
  observers[0].cb([])
  assert.equal(document.title, '[dr:3083] New Title', '不得重复叠前缀')

  // 2) [role="alert"] 捕获与脱敏、短窗去重
  const alertNode = {
    nodeType: 1,
    matches: (sel) => sel.includes('[role="alert"]'),
    closest: (sel) => (sel.includes('[role="alert"]') ? alertNode : null),
    querySelectorAll: () => [],
    getAttribute: (attr) => (attr === 'role' ? 'alert' : null),
    hasAttribute: () => false,
    textContent: '当前会话已被占用 sk-proj-abcdefghijklmnopqrstuvwxyz1234',
  }
  observers[1].cb([{ type: 'childList', addedNodes: [alertNode] }])
  observers[1].cb([{ type: 'childList', addedNodes: [alertNode] }])
  assert.equal(posted.filter((e) => e.kind === 'ui/alert').length, 1, '同弹窗短窗去重')
  assert.equal(posted[0].sessionId, 'sess-xyz999')
  assert.doesNotMatch(posted[0].url, /launchTok1234/)
  assert.doesNotMatch(posted[0].message, /sk-proj-/)

  // 2b) 已挂载 alert 内部子节点 text / characterData 更新经 closest() 捕获
  const liveAlertContainer = {
    nodeType: 1,
    matches: (sel) => sel.includes('[role="alert"]'),
    closest: (sel) => (sel.includes('[role="alert"]') ? liveAlertContainer : null),
    querySelectorAll: () => [],
    getAttribute: (attr) => (attr === 'role' ? 'alert' : null),
    hasAttribute: () => false,
    textContent: '流式告警内容更新 timeout',
  }
  const innerSpan = {
    nodeType: 1,
    closest: (sel) => (sel.includes('[role="alert"]') ? liveAlertContainer : null),
    querySelectorAll: () => [],
  }
  const innerText = { nodeType: 3, parentNode: innerSpan }
  observers[1].cb([{ type: 'characterData', target: innerText }])
  assert.equal(posted.filter((e) => e.kind === 'ui/alert').length, 2, 'characterData 经 closest 命中外层 alert')

  // 3) 非 2xx fetch 捕获（经别名调 globalThis.fetch，不触发 layering）
  const callFetch = context.fetch
  const okRes = await callFetch('/api/ok')
  assert.equal(okRes.status, 200)
  const badRes = await callFetch('/api/fail-500?apiKey=secretKey777', { method: 'POST' })
  assert.equal(badRes.status, 500)
  await new Promise((r) => setTimeout(r, 15))
  const httpEvents = posted.filter((e) => e.kind === 'http/error')
  assert.equal(httpEvents.length, 1)
  assert.doesNotMatch(JSON.stringify(httpEvents[0]), /secretKey777|secretTok123456/)

  // 4) JS 未捕获异常与 unhandledrejection
  for (const fn of listeners.get('error') ?? []) {
    fn({ message: 'ReferenceError: boom', filename: 'app.js?token=abc123', lineno: 10, colno: 2 })
  }
  for (const fn of listeners.get('unhandledrejection') ?? []) {
    fn({ reason: new Error('async fail Bearer xyz1234567890') })
  }
  assert.equal(posted.filter((e) => e.kind === 'js/error').length, 1)
  assert.equal(posted.filter((e) => e.kind === 'js/unhandledrejection').length, 1)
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
  await new Promise((r) => setTimeout(r, 15))
})
