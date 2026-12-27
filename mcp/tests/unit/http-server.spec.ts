// http-server.spec.ts — T0 HTTP 传输边界守卫：Bearer scheme 大小写、Host userinfo/重复 Host、
// GET/HEAD body 上限、CORS 预检、方括号 IPv6 host（BUG-968–973）。
//
// 负例留证 2026-12-22：BUG-968——verifyBearerToken 恢复大小写敏感的 'Bearer ' 前缀 → 小写 bearer 被 401。
// 负例留证 2026-12-22：BUG-969——Host 校验不拒 userinfo（evil@127.0.0.1）→ 白名单放行后 toWebRequest 抛错 500。
// 负例留证 2026-12-22：BUG-970——恢复 GET/HEAD 直通 nodeHandler → chunked GET 983040B 从未 413（405）。
// 负例留证 2026-12-22：BUG-971——去掉 OPTIONS 预检与 ACAO → 白名单 Origin 预检 401、POST 200 无 ACAO。
// 负例留证 2026-12-22：BUG-972——host='[::1]' 不去方括号 → server.listen ENOTFOUND [::1]。
// 负例留证 2026-12-22：BUG-973——Host 只看 req.headers.host 首值、不数 rawHeaders → 双 Host 被接受 200。
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { connect, createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { FakeResearchRunner } from '../../src/fake-runner.ts'
import {
  startHttpMcpServer,
  verifyBearerToken,
  type RunningHttpMcpServer,
  type StartHttpMcpOptions,
} from '../../src/http-server.ts'
import { ResearchService } from '../../src/service.ts'

const AUTH_TOKEN = 'g7-http-server-token-0123456789'
const ALLOWED_ORIGIN = 'https://trusted.example'
const INITIALIZE_BODY = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'g7-http-server-spec', version: '1.0.0' },
  },
})

type ServerOverrides = Omit<Partial<StartHttpMcpOptions>, 'service'>

function createService(): { service: ResearchService; jobsRoot: string } {
  const jobsRoot = mkdtempSync(join(tmpdir(), 'dsh-mcp-http-spec-'))
  const service = new ResearchService({
    jobsRoot,
    runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
  })
  return { service, jobsRoot }
}

async function disposeService(service: ResearchService, jobsRoot: string): Promise<void> {
  await service.dispose()
  rmSync(jobsRoot, { recursive: true, force: true })
}

async function withHttpServer(
  overrides: ServerOverrides,
  run: (server: RunningHttpMcpServer) => Promise<void>,
): Promise<void> {
  const { service, jobsRoot } = createService()
  let server: RunningHttpMcpServer | undefined
  try {
    server = await startHttpMcpServer({
      service,
      host: '127.0.0.1',
      port: 0,
      authToken: AUTH_TOKEN,
      allowedOrigins: [ALLOWED_ORIGIN],
      ...overrides,
    })
    await run(server)
  } finally {
    try {
      if (server !== undefined) await server.close()
    } finally {
      try {
        await service.dispose()
      } finally {
        rmSync(jobsRoot, { recursive: true, force: true })
      }
    }
  }
}

function postInitialize(url: string, headers: Record<string, string>): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: INITIALIZE_BODY,
  })
}

function rawPostRequest(hostLines: readonly string[]): string {
  return [
    'POST /mcp HTTP/1.1',
    ...hostLines.map(host => `Host: ${host}`),
    `Authorization: Bearer ${AUTH_TOKEN}`,
    'Content-Type: application/json',
    'Accept: application/json, text/event-stream',
    `Content-Length: ${Buffer.byteLength(INITIALIZE_BODY)}`,
    '',
    INITIALIZE_BODY,
  ].join('\r\n')
}

function chunkedBodyRequest(method: 'GET' | 'HEAD' | 'POST', port: number, chunkCount: number, chunkSize: number): string {
  const head = [
    `${method} /mcp HTTP/1.1`,
    `Host: 127.0.0.1:${port}`,
    `Authorization: Bearer ${AUTH_TOKEN}`,
    'Accept: text/event-stream',
    ...(method === 'POST' ? ['Content-Type: application/json'] : []),
    'Transfer-Encoding: chunked',
    '',
    '',
  ].join('\r\n')
  const piece = 'a'.repeat(chunkSize)
  const body = Array.from({ length: chunkCount }, () => `${chunkSize.toString(16)}\r\n${piece}\r\n`).join('') + '0\r\n\r\n'
  return head + body
}

/** 原生 socket 发一帧 HTTP，只读到状态行为止（写大 body 时服务端可能中途 destroy，须容忍 EPIPE/ECONNRESET）。 */
function rawHttpStatus(port: number, requestText: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port })
    let received = ''
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      socket.destroy()
      reject(new Error(`raw HTTP request timed out; received: ${JSON.stringify(received.slice(0, 120))}`))
    }, 10_000)
    const finish = (status: number): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.destroy()
      resolve(status)
    }
    const statusOf = (): number | undefined => {
      const match = /^HTTP\/1\.[01] (\d{3})\b/.exec(received)
      return match?.[1] === undefined ? undefined : Number(match[1])
    }
    socket.on('connect', () => { socket.write(requestText) })
    socket.on('data', (chunk: Buffer) => {
      received += chunk.toString('utf8')
      const status = statusOf()
      if (status !== undefined) finish(status)
    })
    socket.on('error', (error: Error) => {
      if (settled) return
      const status = statusOf()
      if (status !== undefined) finish(status)
      else {
        settled = true
        clearTimeout(timer)
        reject(error)
      }
    })
    socket.on('close', () => {
      if (settled) return
      const status = statusOf()
      if (status !== undefined) finish(status)
      else {
        settled = true
        clearTimeout(timer)
        reject(new Error(`raw HTTP socket closed without a status line; received: ${JSON.stringify(received.slice(0, 120))}`))
      }
    })
  })
}

test('BUG-968：Authorization scheme 大小写不敏感（RFC 7235），Bearer/bearer 带对 token 均 200，错 token/非 Bearer 仍 401', async () => {
  assert.equal(verifyBearerToken(`Bearer ${AUTH_TOKEN}`, AUTH_TOKEN), true)
  assert.equal(verifyBearerToken(`bearer ${AUTH_TOKEN}`, AUTH_TOKEN), true)
  assert.equal(verifyBearerToken(`bEaReR ${AUTH_TOKEN}`, AUTH_TOKEN), true)
  assert.equal(verifyBearerToken(`Bearer ${AUTH_TOKEN}x`, AUTH_TOKEN), false)
  assert.equal(verifyBearerToken(`Basic ${AUTH_TOKEN}`, AUTH_TOKEN), false)
  assert.equal(verifyBearerToken(undefined, AUTH_TOKEN), false)

  await withHttpServer({}, async (server) => {
    for (const scheme of ['Bearer', 'bearer', 'bEaReR']) {
      const ok = await postInitialize(server.url, { authorization: `${scheme} ${AUTH_TOKEN}` })
      assert.equal(ok.status, 200, `${scheme} scheme with the right token must authenticate`)
      await ok.text()
    }
    const wrongToken = await postInitialize(server.url, { authorization: 'bearer definitely-wrong-token' })
    assert.equal(wrongToken.status, 401)
    await wrongToken.text()
    const nonBearer = await postInitialize(server.url, { authorization: `Basic ${AUTH_TOKEN}` })
    assert.equal(nonBearer.status, 401)
    await nonBearer.text()
    const missing = await postInitialize(server.url, {})
    assert.equal(missing.status, 401)
    await missing.text()
  })
})

test('BUG-969：Host 带 userinfo（evil@127.0.0.1）必须 403 而非 URL 构造 500，正常 Host 仍 200', async () => {
  await withHttpServer({}, async (server) => {
    const userinfoHost = `evil.example@127.0.0.1:${server.port}`
    const status = await rawHttpStatus(server.port, rawPostRequest([userinfoHost]))
    assert.equal(status, 403, 'Host with userinfo must be rejected with 403 before URL construction')

    const ok = await postInitialize(server.url, { authorization: `Bearer ${AUTH_TOKEN}` })
    assert.equal(ok.status, 200)
    await ok.text()
    const rawOk = await rawHttpStatus(server.port, rawPostRequest([`127.0.0.1:${server.port}`]))
    assert.equal(rawOk, 200, 'a normal Host with port must still pass')
  })
})

test('BUG-970：GET/HEAD 的 chunked body 与 POST 同过 256KB 上限 → 413，正常无 body GET 仍 405', async () => {
  await withHttpServer({}, async (server) => {
    for (const method of ['GET', 'HEAD'] as const) {
      const status = await rawHttpStatus(server.port, chunkedBodyRequest(method, server.port, 60, 16_384))
      assert.equal(status, 413, `${method} + 983040-byte chunked body must hit the body limit`)
    }
    const postStatus = await rawHttpStatus(server.port, chunkedBodyRequest('POST', server.port, 60, 16_384))
    assert.equal(postStatus, 413, 'POST chunked body over the limit must keep returning 413')

    const plainGet = [
      'GET /mcp HTTP/1.1',
      `Host: 127.0.0.1:${server.port}`,
      `Authorization: Bearer ${AUTH_TOKEN}`,
      'Accept: text/event-stream',
      '',
      '',
    ].join('\r\n')
    assert.equal(await rawHttpStatus(server.port, plainGet), 405, 'GET without a body must still take the normal MCP path')
  })
})

test('BUG-971：白名单 Origin 的 OPTIONS 预检 204 + ACAO，POST 带 ACAO/Vary；非白名单仍 403，无 Origin 不受影响', async () => {
  await withHttpServer({}, async (server) => {
    const preflight = await fetch(server.url, {
      method: 'OPTIONS',
      headers: {
        origin: ALLOWED_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization, content-type, accept',
      },
    })
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN)
    assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /POST/)
    assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /authorization/i)
    assert.match(preflight.headers.get('vary') ?? '', /Origin/i)
    await preflight.text()

    const allowed = await postInitialize(server.url, {
      authorization: `Bearer ${AUTH_TOKEN}`,
      origin: ALLOWED_ORIGIN,
    })
    assert.equal(allowed.status, 200)
    assert.equal(allowed.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN)
    assert.match(allowed.headers.get('vary') ?? '', /Origin/i)
    await allowed.text()

    const denied = await postInitialize(server.url, {
      authorization: `Bearer ${AUTH_TOKEN}`,
      origin: 'https://evil.example',
    })
    assert.equal(denied.status, 403)
    await denied.text()

    const plain = await postInitialize(server.url, { authorization: `Bearer ${AUTH_TOKEN}` })
    assert.equal(plain.status, 200)
    assert.equal(plain.headers.get('access-control-allow-origin'), null)
    await plain.text()
  })
})

test('BUG-972：host="[::1]" 归一后成功 listen 且 url 仍为方括号形式；::1 同样可起，listen 异常带 host:port 上下文', async () => {
  await withHttpServer({ host: '[::1]' }, async (server) => {
    assert.match(server.url, /^http:\/\/\[::1\]:\d+\/mcp$/)
    assert.match(server.healthUrl, /^http:\/\/\[::1\]:\d+\/healthz$/)
    const health = await fetch(server.healthUrl)
    assert.equal(health.status, 200)
    interface HealthPayload { readonly ok?: boolean }
    const payload = await health.json() as HealthPayload
    assert.equal(payload.ok, true)
    const ok = await postInitialize(server.url, { authorization: `Bearer ${AUTH_TOKEN}` })
    assert.equal(ok.status, 200)
    await ok.text()
  })

  await withHttpServer({ host: '::1' }, async (server) => {
    assert.match(server.url, /^http:\/\/\[::1\]:\d+\/mcp$/)
    const health = await fetch(server.healthUrl)
    assert.equal(health.status, 200)
    await health.text()
  })

  // 端口被占时 listen 失败须带 host:port 上下文（而非只有裸 DNS 错误）
  const blocker = createServer()
  await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve))
  try {
    const address = blocker.address() as AddressInfo
    const { service, jobsRoot } = createService()
    try {
      await assert.rejects(
        startHttpMcpServer({
          service,
          host: '127.0.0.1',
          port: address.port,
          authToken: AUTH_TOKEN,
        }),
        (error: unknown) => {
          assert.ok(error instanceof Error)
          assert.match(error.message, new RegExp(`failed to listen on 127\\.0\\.0\\.1:${address.port}`))
          assert.match(error.message, /EADDRINUSE/)
          return true
        },
      )
    } finally {
      await disposeService(service, jobsRoot)
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      blocker.close((error) => {
        if (error) reject(error)
        else resolve()
      })
    })
  }
})

test('BUG-973：重复 Host 头（任意顺序）→ 400，单 Host 仍 200', async () => {
  await withHttpServer({}, async (server) => {
    const validHost = `127.0.0.1:${server.port}`
    const validFirst = await rawHttpStatus(server.port, rawPostRequest([validHost, 'evil.example']))
    assert.equal(validFirst, 400, 'duplicate Host (valid then evil) must be 400')
    const evilFirst = await rawHttpStatus(server.port, rawPostRequest(['evil.example', validHost]))
    assert.equal(evilFirst, 400, 'duplicate Host (evil then valid) must be 400')
    const single = await rawHttpStatus(server.port, rawPostRequest([validHost]))
    assert.equal(single, 200, 'a single valid Host must still be accepted')
  })
})

// 负例留证 2026-12-23：BUG-1126 — maxBodyBytes: NaN 不得禁用上限；token 定长哈希比较；关闭顺序先停监听再关 handler。
test('BUG-1126 http-server：maxBodyBytes=NaN 规范化为有限正整数，超限返回 413', async () => {
  await withHttpServer({ maxBodyBytes: Number.NaN }, async (server) => {
    const huge = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', pad: 'x'.repeat(300_000) })
    const res = await fetch(server.url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${AUTH_TOKEN}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: huge,
    })
    assert.equal(res.status, 413, 'BUG-1126：maxBodyBytes=NaN 不得导致 300KB body 绕过 256KB 上限')
  })
})
