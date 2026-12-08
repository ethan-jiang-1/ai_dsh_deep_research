// dev-tab-diag-plugin.spec.mjs — 进程内直测 Host dev-tab-diag 插件（零网络/子进程，keyless）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../../../tools/channel/dev-tab-diag/index.mjs'

function createFakeCtx() {
  /** @type {Array<() => void>} */
  const disposers = []
  /** @type {Map<string, Function>} */
  const events = new Map()
  /** @type {Map<string, any>} */
  const webRoutes = new Map()
  /** @type {Map<string, any>} */
  const fetchRoutes = new Map()
  /** @type {{ export?: Function } | null} */
  let loggerExporter = null
  let exporterDisposed = false

  const ctx = {
    webServer: {
      port: 3083,
      register(route) {
        webRoutes.set(route.path, route)
        return () => webRoutes.delete(route.path)
      },
    },
    connection: {
      fetch: {
        register(route) {
          fetchRoutes.set(route.path, route)
          return () => fetchRoutes.delete(route.path)
        },
      },
    },
    logger: {
      exporter(cfg) {
        loggerExporter = cfg
        return () => { exporterDisposed = true }
      },
    },
    on(name, cb) {
      events.set(name, cb)
      return () => events.delete(name)
    },
    effect(fn) {
      const teardown = fn()
      if (typeof teardown === 'function') disposers.push(teardown)
      return teardown
    },
  }

  return {
    ctx,
    events,
    webRoutes,
    fetchRoutes,
    emitLog(record) {
      loggerExporter?.export?.(record)
    },
    dispose() {
      for (const fn of disposers.splice(0)) fn()
    },
    get exporterDisposed() {
      return exporterDisposed
    },
  }
}

test('dev-tab-diag Host 插件装配、鉴权路由校验、脱敏落盘、logger 采集与 dispose 回收', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dev-diag-plugin-'))
  try {
    const logPath = join(dir, 'dev-blackbox.jsonl')
    const harness = createFakeCtx()
    apply(harness.ctx, { tag: 'dr', logPath, maxEntries: 10 })

    // 1) index-inject 注入全局配置与 /dev-diag/client.js
    const table = []
    const injectHandler = harness.events.get('webserver/index-inject')
    assert.ok(injectHandler)
    injectHandler(table)
    assert.deepEqual(table, [
      { kind: 'global', name: '__DSH_DEV_DIAG__', value: { tag: 'dr', port: 3083 } },
      { kind: 'script-src', placement: 'head', src: '/dev-diag/client.js' },
    ])

    // 2) /dev-diag/client.js 静态路由：GET=200，POST=405
    const staticRoute = harness.webRoutes.get('/dev-diag/client.js')
    assert.ok(staticRoute)
    let resState = { code: 0, headers: {}, body: '' }
    await staticRoute.handler(
      { method: 'GET' },
      { writeHead: (c, h) => { resState.code = c; resState.headers = h }, end: (b) => { resState.body = String(b ?? '') } },
    )
    assert.equal(resState.code, 200)
    assert.match(resState.body, /installDevTabDiag/)

    let postCode = 0
    await staticRoute.handler({ method: 'POST' }, { writeHead: (c) => { postCode = c }, end: () => {} })
    assert.equal(postCode, 405)

    // 3) POST /api/dev-diag/event 边界拒绝（坏 JSON / 非对象 / 超 64KB）与脱敏写入
    const callRoute = (route, req) => Reflect.get(route, 'fetch')(req)
    const eventRoute = harness.fetchRoutes.get('/api/dev-diag/event')
    assert.ok(eventRoute)
    const badJsonRes = await callRoute(eventRoute, { text: async () => '{bad' })
    assert.equal(badJsonRes.status, 400)
    const arrRes = await callRoute(eventRoute, { text: async () => '[]' })
    assert.equal(arrRes.status, 400)
    const bigRes = await callRoute(eventRoute, { text: async () => 'a'.repeat(65 * 1024) })
    assert.equal(bigRes.status, 413)

    const okPost = await callRoute(eventRoute, {
      text: async () => JSON.stringify({
        kind: 'ui/alert',
        level: 'error',
        message: 'occupied Bearer secretTok9999999',
        detail: { accessToken: 'accSecret123' },
      }),
    })
    assert.equal(okPost.status, 200)

    // 4) logger exporter：采集 warn/error，忽略 info；dispose 后停止并清理
    harness.emitLog({ ts: Date.now(), name: 'host', type: 'info', args: ['ignored info'] })
    harness.emitLog({ ts: Date.now(), name: 'host', type: 'warn', args: ['host warning sk-proj-abcdefghijklmnop1234'] })

    const snapRoute = harness.fetchRoutes.get('/api/dev-diag/snapshot')
    assert.ok(snapRoute)
    const snapRes = await callRoute(snapRoute, { url: 'http://127.0.0.1:3083/api/dev-diag/snapshot?limit=10' })
    assert.equal(snapRes.status, 200)
    const snap = await snapRes.json()
    assert.equal(snap.ok, true)
    assert.equal(snap.port, 3083)
    const serialized = JSON.stringify(snap)
    assert.doesNotMatch(serialized, /secretTok9999999|accSecret123|sk-proj-|ignored info/)
    assert.ok(snap.events.some((e) => e.kind === 'ui/alert'))
    assert.ok(snap.events.some((e) => e.kind === 'host/log' && e.level === 'warn'))

    const disk = readFileSync(logPath, 'utf8')
    assert.doesNotMatch(disk, /secretTok9999999|accSecret123|sk-proj-/)

    harness.dispose()
    assert.equal(harness.exporterDisposed, true)
    harness.emitLog({ ts: Date.now(), name: 'host', type: 'error', args: ['after dispose'] })
    assert.equal(harness.webRoutes.size, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
