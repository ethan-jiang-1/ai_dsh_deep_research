// dev-tab-diag — 零业务耦合的 dev-only 浏览器 ↔ Host 黑匣子 Cordis 插件（仅经 dev overlay 挂载）。
//
// 职责：
// - 提供 /dev-diag/client.js 静态探针并通过 webserver/index-inject 注入脚本与 __DSH_DEV_DIAG__ 配置；
// - 通过 ctx.connection.fetch.register 暴露受鉴权保护的 POST /api/dev-diag/event 与 GET /api/dev-diag/snapshot；
// - 注册 Cordis logger exporter 采集 Host WARN/ERROR，与客户端事件一并脱敏写入内存环缓冲与 $STATE_DIR/dev-blackbox.jsonl。
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { format } from 'node:util'
import { createBlackboxStore } from '../../../checks/lib/channel/dev-blackbox.mjs'

export const name = 'dev-tab-diag'
export const inject = ['webServer', 'connection']

const DIR = dirname(fileURLToPath(import.meta.url))
const CLIENT_SCRIPT_PATH = join(DIR, 'client.js')
const MAX_BODY_BYTES = 64 * 1024

/**
 * @param {any} ctx
 * @param {{ tag?: string, logPath?: string, maxEntries?: number, maxFileBytes?: number }} [config]
 */
export function apply(ctx, config = {}) {
  const tag = typeof config?.tag === 'string' && config.tag.trim() !== '' ? config.tag.trim() : 'dr'
  const logPath = typeof config?.logPath === 'string' && config.logPath.trim() !== '' ? config.logPath.trim() : null
  const maxEntries = typeof config?.maxEntries === 'number' && Number.isInteger(config.maxEntries) ? config.maxEntries : 200
  const maxFileBytes = typeof config?.maxFileBytes === 'number' && Number.isInteger(config.maxFileBytes) ? config.maxFileBytes : undefined
  const startedAt = new Date().toISOString()

  const store = createBlackboxStore({ logPath, maxEntries, maxFileBytes })
  const clientScript = readFileSync(CLIENT_SCRIPT_PATH, 'utf8')
  const portOf = () => (typeof ctx.webServer?.port === 'number' ? ctx.webServer.port : null)

  let disposed = false

  store.record({
    source: 'host',
    kind: 'diag/boot',
    level: 'info',
    port: portOf(),
    message: 'dev-tab-diag initialized',
    detail: { tag, logPath },
  }, { defaultSource: 'host', defaultPort: portOf() })

  // 1) Host Cordis logger WARN/ERROR exporter（注意：export 回调内绝不调 ctx.logger，防递归）
  if (ctx.logger && typeof ctx.logger.exporter === 'function') {
    const disposeLogger = ctx.logger.exporter({
      levels: { default: 2 },
      /** @param {{ ts?: number, name?: string, type?: string, args?: unknown[] }} record */
      export: (record) => {
        if (disposed || !record) return
        if (record.type !== 'warn' && record.type !== 'error') return
        const args = Array.isArray(record.args) ? record.args : []
        const formatted = args.length > 0 ? format(...args) : ''
        store.record({
          ts: typeof record.ts === 'number' ? record.ts : Date.now(),
          source: 'host',
          kind: 'host/log',
          level: record.type,
          port: portOf(),
          message: formatted,
          detail: { logger: record.name ?? 'root' },
        }, { defaultSource: 'host', defaultPort: portOf() })
      },
    })
    ctx.effect(() => () => {
      disposed = true
      if (typeof disposeLogger === 'function') disposeLogger()
    }, 'dev-tab-diag: logger exporter')
  } else {
    ctx.effect(() => () => { disposed = true }, 'dev-tab-diag: lifecycle')
  }

  // 2) 静态提供 /dev-diag/client.js（非 index 静态资产，同 frontend-static 语义）
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dev-diag/client.js',
    /**
     * @param {import('node:http').IncomingMessage} req
     * @param {import('node:http').ServerResponse} res
     */
    handler: async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405)
        res.end()
        return
      }
      res.writeHead(200, {
        'content-type': 'text/javascript; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(req.method === 'HEAD' ? undefined : clientScript)
    },
  }), 'dev-tab-diag: client script route')

  // 3) 向 index.html 注入 __DSH_DEV_DIAG__ 与 <script src="/dev-diag/client.js">
  ctx.effect(() => ctx.on('webserver/index-inject', (/** @type {unknown[]} */ table) => {
    table.push({ kind: 'global', name: '__DSH_DEV_DIAG__', value: { tag, port: portOf() } })
    table.push({ kind: 'script-src', placement: 'head', src: '/dev-diag/client.js' })
  }), 'dev-tab-diag: index injection')

  // 4) 受 DSH Connection 鉴权（Host/Origin 围栏 + owner cookie）保护的事件上报与快照端点
  ctx.connection.fetch.register({
    path: '/api/dev-diag/event',
    methods: ['POST'],
    requestBody: 'buffered',
    /** @param {Request} request */
    fetch: async (request) => {
      let text = ''
      try {
        text = await request.text()
      } catch {
        return new Response('bad body', { status: 400 })
      }
      if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
        return new Response('payload too large', { status: 413 })
      }
      /** @type {unknown} */
      let payload
      try {
        payload = JSON.parse(text)
      } catch {
        return new Response('invalid json', { status: 400 })
      }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return new Response('payload must be object', { status: 400 })
      }
      const event = store.record(/** @type {Record<string, unknown>} */ (payload), {
        defaultSource: 'client',
        defaultPort: portOf(),
      })
      return Response.json({ ok: true, ts: event.ts })
    },
  })

  ctx.connection.fetch.register({
    path: '/api/dev-diag/snapshot',
    methods: ['GET'],
    requestBody: 'buffered',
    /** @param {Request} request */
    fetch: async (request) => {
      const url = new URL(request.url)
      const rawLimit = url.searchParams.get('limit')
      const parsedLimit = rawLimit !== null ? Number(rawLimit) : undefined
      const limit = parsedLimit !== undefined && Number.isInteger(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, maxEntries)
        : undefined
      return Response.json({
        ok: true,
        pid: process.pid,
        port: portOf(),
        tag,
        startedAt,
        logPath,
        ...store.snapshot({ limit }),
      })
    },
  })
}
