/**
 * http-server.ts — Streamable HTTP MCP 服务端（默认绑定 `127.0.0.1` + 强 Bearer Token + Origin 白名单）。
 *
 * 安全红线（N10）：
 *   - 缺失或错误的 `Authorization: Bearer <token>` → `401 Unauthorized`（常量时间 `timingSafeEqual`）；
 *   - 存在 `Origin` 请求头且未命中 `allowedOrigins` 白名单 → `403 Forbidden`（DNS rebinding / CSRF 免疫）；
 *   - 路由仅接受 `/mcp`（其余路径返回 `404`）。
 */
import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { toNodeHandler, type NodeIncomingMessageLike } from '@modelcontextprotocol/node'
import { createResearchMcpServer, sanitizePublicError } from './tools.ts'
import type { ResearchService } from './service.ts'

/** Streamable HTTP 服务端配置。 */
export interface StartHttpMcpOptions {
  readonly service: ResearchService
  readonly host?: string
  readonly port?: number
  /** 必需的 Bearer Token 原文（调用方从环境变量读取；空串 fail-loud 拒启）。 */
  readonly authToken: string
  /** 允许的浏览器 `Origin` 白名单（默认空集 = 拒绝任何带 `Origin` 头的跨站请求，允许无 `Origin` 的非浏览器客户端）。 */
  readonly allowedOrigins?: readonly string[]
  readonly path?: string
  readonly version?: string
}

/** 运行中的 Streamable HTTP MCP 句柄。 */
export interface RunningHttpMcpServer {
  readonly host: string
  readonly port: number
  readonly url: string
  close(): Promise<void>
}

/** 常量时间比对 Bearer Token。 */
export function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (typeof authHeader !== 'string' || expectedToken.length === 0) return false
  const prefix = 'Bearer '
  if (!authHeader.startsWith(prefix)) return false
  const provided = authHeader.slice(prefix.length)
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expectedToken, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/** 启动 Streamable HTTP MCP 服务。 */
export async function startHttpMcpServer(options: StartHttpMcpOptions): Promise<RunningHttpMcpServer> {
  if (typeof options.authToken !== 'string' || options.authToken.trim().length < 8) {
    throw new Error('HTTP MCP server requires a non-empty authToken (at least 8 characters)')
  }
  const host = options.host ?? '127.0.0.1'
  const port = options.port ?? 0
  const endpointPath = options.path ?? '/mcp'
  const allowedOrigins = new Set((options.allowedOrigins ?? []).map(o => o.trim()).filter(Boolean))

  const mcpHandler = createMcpHandler(() => createResearchMcpServer(options.service, {
    ...(options.version !== undefined ? { version: options.version } : {}),
  }))

  const nodeHandler = toNodeHandler({
    async fetch(request, context) {
      const url = new URL(request.url)
      if (url.pathname !== endpointPath) {
        return new Response(JSON.stringify({ error: 'Not Found' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        })
      }

      const origin = request.headers.get('origin')
      if (origin !== null && origin !== '' && !allowedOrigins.has(origin)) {
        return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        })
      }

      const authHeader = request.headers.get('authorization') ?? undefined
      if (!verifyBearerToken(authHeader, options.authToken)) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: {
            'content-type': 'application/json',
            'www-authenticate': 'Bearer realm="dsh-deep-research-mcp"',
          },
        })
      }

      return mcpHandler.fetch(request, context)
    },
  })

  const sockets = new Set<Socket>()
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void nodeHandler(req as NodeIncomingMessageLike, res).catch((error: unknown) => {
      if (res.headersSent) {
        res.end()
        return
      }
      res.writeHead(500, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: sanitizePublicError(error instanceof Error ? error.message : String(error)) }))
    })
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(port, host, () => {
      server.off('error', rejectListen)
      resolveListen()
    })
  })

  const addr = server.address() as AddressInfo
  return {
    host,
    port: addr.port,
    url: `http://${host}:${addr.port}${endpointPath}`,
    async close() {
      for (const socket of sockets) socket.destroy()
      await new Promise<void>(res => server.close(() => { res() }))
    },
  }
}
