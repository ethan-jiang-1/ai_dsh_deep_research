/**
 * http-server.ts — V2 Streamable HTTP MCP 服务端（默认绑定 `127.0.0.1` + 预检 Host 防 DNS-rebinding + 严格 Origin 白名单 + 强 Bearer Token + 单次流式 256KB body 上限 + `/healthz`）。
 *
 * 安全红线（N10/N24/D8）：
 *   - 在读取请求体之前先于 Node HTTP 层校验 `Host`（`validateHostHeader` → `403`，防 DNS rebinding 及畸形 Host 触发 500）、路由（`/healthz` → `200`，非 `/mcp` → `404`）、`Origin`（含空 `Origin:` → `403`）、`Authorization: Bearer`（常量时间 `timingSafeEqual` → `401`）；
 *   - 单次 `for await (req)` 计字节读取请求体（绝不混用 `req.on('data')` 与 `toWebRequest`），超 `maxBodyBytes`（默认 256KB，含 chunked transfer）立即返 `413 Payload Too Large`；
 *   - 关闭时调用 `await mcpHandler.close()` 收尾所有现代会话流，`onerror` 脱敏写 stderr；支持 IPv6 `[::1]` 地址格式。
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import {
  createMcpHandler,
  localhostAllowedHostnames,
  validateHostHeader,
} from '@modelcontextprotocol/server'
import { toNodeHandler, type NodeIncomingMessageLike } from '@modelcontextprotocol/node'
import { duplicateJsonKeyOf } from 'dsh-deep-research-pack/domain'
import { createResearchMcpServer, MCP_PACKAGE_VERSION, sanitizePublicError } from './tools.ts'
import type { ResearchService } from './service.ts'

const DEFAULT_MAX_BODY_BYTES = 256 * 1024
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1'])
const CORS_ALLOW_METHODS = 'POST, GET, DELETE, OPTIONS'
const CORS_ALLOW_HEADERS = 'authorization, content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id'
const CORS_EXPOSE_HEADERS = 'mcp-session-id, mcp-protocol-version'

/** Streamable HTTP 服务端配置。 */
export interface StartHttpMcpOptions {
  readonly service: ResearchService
  readonly host?: string
  readonly port?: number
  /** 必需的 Bearer Token 原文（调用方从环境变量读取；空串 fail-loud 拒启）。 */
  readonly authToken: string
  /** 允许的浏览器 `Origin` 白名单（默认空集 = 拒绝任何带 `Origin` 头含空 `Origin:` 的请求，允许无 `Origin` 头的非浏览器客户端）。 */
  readonly allowedOrigins?: readonly string[]
  /** 允许的 `Host` 主机名白名单（默认 loopback 列表 + 显式绑定 `host`）。 */
  readonly allowedHosts?: readonly string[]
  readonly path?: string
  readonly version?: string
  readonly maxBodyBytes?: number
}

/** 运行中的 Streamable HTTP MCP 句柄。 */
export interface RunningHttpMcpServer {
  readonly host: string
  readonly port: number
  readonly url: string
  readonly healthUrl: string
  close(): Promise<void>
}

/** 常量时间比对 Bearer Token（先 SHA-256 归一化至固定 32 字节，消除长度侧信道，BUG-1126）。 */
export function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (typeof authHeader !== 'string' || expectedToken.length === 0) return false
  // RFC 7235：auth-scheme 大小写不敏感（只接受一个 SP 分隔的 Bearer 方案）。
  const separator = authHeader.indexOf(' ')
  if (separator < 0 || authHeader.slice(0, separator).toLowerCase() !== 'bearer') return false
  const provided = authHeader.slice(separator + 1)
  const a = createHash('sha256').update(provided, 'utf8').digest()
  const b = createHash('sha256').update(expectedToken, 'utf8').digest()
  return timingSafeEqual(a, b)
}

/** Node listen 只认裸 IPv6 地址：URL 字面量 `[::1]` → `::1`。 */
function normalizeListenHost(rawHost: string): string {
  const trimmed = rawHost.trim()
  return trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed
}

/** Host 必须是单一 authority 字面量：userinfo（@）、空白、逗号与 URL 定界符先拒，避免后续 URL 构造 500。 */
function hasMalformedHostCharacters(hostHeader: string): boolean {
  if (/[\s@,/?#\\]/.test(hostHeader)) return true
  for (let i = 0; i < hostHeader.length; i += 1) {
    const code = hostHeader.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

/** Node 的 req.headers.host 只留重复 Host 的首值；RFC 9110 要求多个 Host 头直接 400。 */
function countHostHeaders(rawHeaders: readonly string[]): number {
  let count = 0
  for (let i = 0; i < rawHeaders.length; i += 2) {
    if ((rawHeaders[i] ?? '').toLowerCase() === 'host') count += 1
  }
  return count
}

function buildAllowedHostnames(bindHost: string, extraHosts?: readonly string[]): string[] {
  const set = new Set<string>(localhostAllowedHostnames())
  const normalized = bindHost.trim().toLowerCase()
  if (normalized !== '' && normalized !== '0.0.0.0' && normalized !== '::') {
    set.add(normalized.includes(':') && !normalized.startsWith('[') ? `[${normalized}]` : normalized)
  }
  for (const h of extraHosts ?? []) {
    const clean = h.trim().toLowerCase()
    if (clean !== '') set.add(clean)
  }
  return [...set]
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function writeJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): void {
  if (res.headersSent) {
    if (!res.writableEnded) res.end()
    return
  }
  res.writeHead(status, { 'content-type': 'application/json', ...extraHeaders })
  res.end(JSON.stringify(body))
}

function parsePathname(rawUrl: string | undefined): string {
  const raw = rawUrl ?? '/'
  const qIdx = raw.indexOf('?')
  return qIdx >= 0 ? raw.slice(0, qIdx) : raw
}

function rejectPayloadTooLarge(
  req: IncomingMessage,
  res: ServerResponse,
  maxBodyBytes: number,
  streamingOverflow: boolean,
): void {
  // BUG-1126：超限 Content-Length 快拒置 Connection: close 并销毁请求；
  // 流式超限（客户端正在上传）走 Node v24 实测零 EPIPE/RST 的 writeJson(413) + req.destroy()
  // （实测在 Node v24 macOS 上对未读完 chunked 流加 Connection: close 会触发 premature destroySoon RST 抹掉状态行）。
  if (streamingOverflow) {
    writeJson(res, 413, { error: `Payload too large (limit ${maxBodyBytes} bytes)` })
    req.destroy()
    return
  }
  writeJson(res, 413, { error: `Payload too large (limit ${maxBodyBytes} bytes)` }, { connection: 'close' })
  req.destroy()
}

async function readBoundedBody(
  req: IncomingMessage,
  maxBodyBytes: number,
): Promise<{ readonly ok: true; readonly buffer: Buffer } | { readonly ok: false }> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const rawChunk of req) {
    const buf = typeof rawChunk === 'string' ? Buffer.from(rawChunk, 'utf8') : rawChunk as Buffer
    total += buf.length
    if (total > maxBodyBytes) {
      return { ok: false }
    }
    chunks.push(buf)
  }
  return { ok: true, buffer: chunks.length === 0 ? Buffer.alloc(0) : Buffer.concat(chunks, total) }
}

/** 启动 Streamable HTTP MCP 服务。 */
export async function startHttpMcpServer(options: StartHttpMcpOptions): Promise<RunningHttpMcpServer> {
  if (typeof options.authToken !== 'string' || options.authToken.trim().length < 8) {
    throw new Error('HTTP MCP server requires a non-empty authToken (at least 8 characters)')
  }
  const host = normalizeListenHost(options.host ?? '127.0.0.1')
  const port = options.port ?? 0
  const endpointPath = options.path ?? '/mcp'
  const version = options.version ?? MCP_PACKAGE_VERSION
  const rawMaxBody = options.maxBodyBytes
  const maxBodyBytes = typeof rawMaxBody === 'number' && Number.isFinite(rawMaxBody) && rawMaxBody > 0
    ? Math.max(4_096, Math.trunc(rawMaxBody))
    : DEFAULT_MAX_BODY_BYTES
  const allowedOrigins = new Set((options.allowedOrigins ?? []).map(o => o.trim()).filter(Boolean))
  const allowedHostnames = buildAllowedHostnames(host, options.allowedHosts)

  if (!LOOPBACK_HOSTS.has(host.toLowerCase())) {
    process.stderr.write(
      `dsh-deep-research-mcp: WARNING binding plain HTTP on non-loopback host "${host}" — terminate TLS in front of this server.\n`,
    )
  }

  const logError = (error: Error): void => {
    process.stderr.write(`dsh-deep-research-mcp http error: ${sanitizePublicError(error.message)}\n`)
  }

  const mcpHandler = createMcpHandler(
    () => createResearchMcpServer(options.service, { version }),
    { onerror: logError },
  )

  const nodeHandler = toNodeHandler(mcpHandler, { onerror: logError })

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    // 1. Host 校验（在任何 URL 构造或读体之前完成，畸形 Host 返回 403 而非 500）
    if (countHostHeaders(req.rawHeaders) > 1) {
      writeJson(res, 400, { error: 'Bad Request: multiple Host headers' })
      return
    }
    const hostHeader = firstHeader(req.headers.host)
    if (hostHeader !== undefined && hasMalformedHostCharacters(hostHeader)) {
      writeJson(res, 403, { error: 'Host not allowed' })
      return
    }
    const hostResult = validateHostHeader(hostHeader, allowedHostnames)
    if (!hostResult.ok) {
      writeJson(res, 403, { error: 'Host not allowed' })
      return
    }

    // 2. 路径分流（免鉴权只读 /healthz；非 endpointPath 立刻 404）
    const pathname = parsePathname(req.url)
    const method = (req.method ?? 'GET').toUpperCase()
    if (pathname === '/healthz') {
      if (method !== 'GET' && method !== 'HEAD') {
        writeJson(res, 405, { error: 'Method Not Allowed' })
        return
      }
      writeJson(res, 200, { ok: true, service: 'dsh-deep-research-mcp', version }, { 'cache-control': 'no-store' })
      return
    }
    if (pathname !== endpointPath) {
      writeJson(res, 404, { error: 'Not Found' })
      return
    }

    // 3. N24：Origin 严格白名单（存在即校验，拒绝空串 `Origin:` 与非白名单站）
    const rawOrigin = req.headers.origin
    let requestOrigin: string | undefined
    if (rawOrigin !== undefined) {
      const originVal = firstHeader(rawOrigin) ?? ''
      if (!allowedOrigins.has(originVal.trim())) {
        writeJson(res, 403, { error: 'Origin not allowed' })
        return
      }
      requestOrigin = originVal.trim()
      res.setHeader('access-control-allow-origin', requestOrigin)
      res.setHeader('vary', 'Origin')
      res.setHeader('access-control-expose-headers', CORS_EXPOSE_HEADERS)
    }

    // 3b. CORS 预检：浏览器预检不带 Authorization，白名单 Origin 直接 204（非白名单已在上面 403）。
    if (method === 'OPTIONS') {
      if (requestOrigin === undefined) {
        writeJson(res, 405, { error: 'Method Not Allowed' })
        return
      }
      const requestedHeaders = firstHeader(req.headers['access-control-request-headers'])?.trim()
      res.writeHead(204, {
        'access-control-allow-methods': CORS_ALLOW_METHODS,
        'access-control-allow-headers': requestedHeaders !== undefined && requestedHeaders !== ''
          ? requestedHeaders
          : CORS_ALLOW_HEADERS,
        'access-control-max-age': '600',
      })
      res.end()
      return
    }

    // 4. N10：常量时间 Bearer Token 鉴权（未过鉴权绝不缓冲 body）
    const authHeader = firstHeader(req.headers.authorization)
    if (!verifyBearerToken(authHeader, options.authToken)) {
      writeJson(res, 401, { error: 'Unauthorized' }, { 'www-authenticate': 'Bearer realm="dsh-deep-research-mcp"' })
      return
    }

    // 5. 快速拒绝声明超大 Content-Length（BUG-1126：置 connection: close 并销毁请求）
    const declaredLenRaw = firstHeader(req.headers['content-length'])
    if (declaredLenRaw !== undefined) {
      const declared = Number(declaredLenRaw)
      if (Number.isFinite(declared) && declared > maxBodyBytes) {
        rejectPayloadTooLarge(req, res, maxBodyBytes, false)
        return
      }
    }

    // 6. 单次流式受限读体：所有 method 同一入口（GET/HEAD 的 chunked body 也不能绕过上限），
    //    绝不混用 req.on('data') 与 toWebRequest。
    const bodyRes = await readBoundedBody(req, maxBodyBytes)
    if (!bodyRes.ok) {
      rejectPayloadTooLarge(req, res, maxBodyBytes, true)
      return
    }

    const buffered = bodyRes.buffer
    // BUG-1087：在转交 @modelcontextprotocol/server 前预检 JSON 重复键，杜绝权威参数被静默覆盖。
    const contentType = (firstHeader(req.headers['content-type']) ?? '').toLowerCase()
    if (contentType.includes('application/json') && buffered.length > 0) {
      const dupKey = duplicateJsonKeyOf(buffered.toString('utf8').replace(/^\uFEFF/, ''))
      if (dupKey !== null) {
        writeJson(res, 400, { error: `Duplicate JSON key rejected: ${dupKey}` })
        return
      }
    }
    // BUG-1126：重放缓冲后剥离 transfer-encoding/content-encoding 并精确设置 content-length。
    const replayHeaders: IncomingMessage['headers'] = { ...req.headers }
    delete replayHeaders['transfer-encoding']
    delete replayHeaders['content-encoding']
    replayHeaders['content-length'] = String(buffered.length)
    const replayReq: NodeIncomingMessageLike = {
      method: req.method ?? 'POST',
      url: req.url ?? endpointPath,
      headers: replayHeaders,
      [Symbol.asyncIterator]() {
        let sent = false
        return {
          next() {
            if (!sent && buffered.length > 0) {
              sent = true
              return Promise.resolve({ value: buffered, done: false })
            }
            return Promise.resolve({ value: undefined, done: true })
          },
        }
      },
    }
    await nodeHandler(replayReq, res)
  }

  const sockets = new Set<Socket>()
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void handleRequest(req, res).catch((error: unknown) => {
      writeJson(res, 500, { error: sanitizePublicError(error instanceof Error ? error.message : String(error)) })
    })
  })
  // BUG-1126：防 Slowloris 无超时连接占满进程。
  server.requestTimeout = 30_000
  server.headersTimeout = 15_000
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })

  await new Promise<void>((resolveListen, rejectListen) => {
    const onListenError = (error: Error): void => {
      rejectListen(new Error(`HTTP MCP server failed to listen on ${host}:${port}: ${error.message}`, { cause: error }))
    }
    server.once('error', onListenError)
    server.listen(port, host, () => {
      server.off('error', onListenError)
      resolveListen()
    })
  })

  const addr = server.address() as AddressInfo
  const urlHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  return {
    host,
    port: addr.port,
    url: `http://${urlHost}:${addr.port}${endpointPath}`,
    healthUrl: `http://${urlHost}:${addr.port}/healthz`,
    async close() {
      // BUG-1126：先停监听拒绝新连接，再关 mcpHandler 与销毁既有 sockets。
      const closingServer = new Promise<void>(res => server.close(() => { res() }))
      await mcpHandler.close().catch(() => { /* @silent-catch: 关闭阶段中止在飞现代流失败不阻塞 socket 回收 */ })
      for (const socket of sockets) socket.destroy()
      await closingServer
    },
  }
}
