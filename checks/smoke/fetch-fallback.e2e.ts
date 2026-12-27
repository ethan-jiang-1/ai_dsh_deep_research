#!/usr/bin/env node
// fetch-fallback.e2e.ts — 真 HttpFetchProvider × fetchWithFallback 契约冒烟（BUG-488，keyless 零外网）。
//
// 为什么住 checks/smoke/ 而非 tests/：vendor 的 HttpFetchProvider 传递引入 `node:net` 与 `fetch`，
// 回归层（tests/）按 layering 守卫必须零网络/零 fetch 闭包；本脚本通过构造函数第二参
// `resolveAddresses` 注入挂起到 signal abort 的零外网解析器，真实触发 HttpFetchProvider.fetch
// 内部 deadline 与外层 AbortSignal.timeout(localTimeoutMs) 的竞态，堵住纯假腿单测的盲区。
//
// 用法：node --import tsx/esm checks/smoke/fetch-fallback.e2e.ts
//
// 场景 ③（HMR-safety，2026-11-30 补）为什么也住这里而不是 tests/：本插件 `apply` 的唯一注册面是
// `ctx.web.registerFetchProvider`，而 `web` 缝合 vendor 的 fetch 闭包——`tests/` 的 layering 守卫按设计
// 禁止该闭包（实测 `packages/.../src/fetch-fallback/index.ts → forbidden runtime call: fetch`）。
// 证据住在能 import 被测对象的车道：本脚本真挂 vendor `WebRuntime` 服务，按插件实际的注册形态
// （effect 域内注册）验 `fiber.dispose()` 后 provider 撤回、重挂无冲突、重复 id 仍抛 WEB_DUPLICATE_PROVIDER。
// 负例留证 2026-11-30（场景③）：把注册改成 `inner.web.fetchProviders.set(...)`（绕过 effect 域）→
//   本脚本 #3 报 `dispose 贡献 fiber 后 provider 仍在真 WebRuntime 里（HMR 残留…）` exit 1；还原 → 3/3 PASS exit 0。
// 负例留证 2026-11-28：BUG-488——去掉 orchestrate.ts 里 `localSignal.aborted && !callerAborted()` 的
// WEB_FETCH_TIMEOUT 归一化 → 本脚本场景① 报 `WebError: web fetch aborted`（apiCalls === 0）exit 1；修复后 exit 0。
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { ServerResponse } from 'node:http'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import WebRuntime, { WebError } from '../../vendor/dsh/packages/web/web/src/index.ts'
import { HttpFetchProvider } from '../../vendor/dsh/packages/web/web-fetch-http/src/provider.ts'
import { classifyTransportFailure } from '../../vendor/dsh/packages/web/web-fetch-http/src/transport-failure.ts'
import { apply as applyFetchFallback } from '../../packages/deep-research-pack/src/fetch-fallback/index.ts'
import { fetchWithFallback, withDeadline } from '../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts'

/** 零外网 loopback 挂起服务：接连接后不回包，直到调用方 abort 或关闭服务（取代被上游忽略的构造第二参）。 */
async function withHangingLoopbackServer(fn: (hangUrl: string) => Promise<void>): Promise<void> {
  const openResponses = new Set<ServerResponse>()
  const server = createServer((_req, res) => {
    openResponses.add(res)
    res.on('close', () => { openResponses.delete(res) })
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', () => { resolve() }) })
  const addr = server.address()
  const port = typeof addr === 'object' && addr !== null ? addr.port : 0
  try {
    await fn(`http://127.0.0.1:${port}/hang`)
  } finally {
    for (const res of openResponses) res.destroy()
    server.closeAllConnections()
    await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  }
}

const PUBLIC_HOST = () => Promise.resolve(['93.184.216.34'])
const fallbackDeps = (
  local: Parameters<typeof fetchWithFallback>[0]['local'],
  api: Parameters<typeof fetchWithFallback>[0]['api'],
): Parameters<typeof fetchWithFallback>[0] => ({
  local,
  api,
  deadline: withDeadline,
  makeError: (message, code, cause) => new WebError(message, code, cause === undefined ? undefined : { cause }),
  now: () => Date.now(),
  resolveHost: PUBLIC_HOST,
})
const fallbackSettings = (overrides: Partial<Parameters<typeof fetchWithFallback>[1]> = {}): Parameters<typeof fetchWithFallback>[1] => ({
  enabled: true,
  localTimeoutMs: 2_000,
  totalBudgetMs: 5_000,
  fallbackOnStatus: [500, 503],
  apiKeyEnv: 'REF',
  ...overrides,
})

async function run() {
  // 1) 真 HttpFetchProvider 遇外层 localTimeoutMs 超时 → 必须归一为 WEB_FETCH_TIMEOUT 并触发 API 回退
  await withHangingLoopbackServer(async (hangUrl) => {
    const localTimeoutMs = 40
    const local = new HttpFetchProvider({
      maxResponseBytes: 5_000_000,
      maxBodyChars: 100_000,
      timeoutMs: localTimeoutMs,
      maxRedirects: 5,
      userAgent: 'deepseek-harness-smoke/0.0.1',
    })

    let apiCalls = 0
    const rescued = await fetchWithFallback(
      fallbackDeps(
        (_req, sig) => local.fetch({ url: hangUrl }, sig),
        (req) => {
          apiCalls++
          return Promise.resolve({
            url: req.url,
            statusCode: 200,
            body: { kind: 'text', content: 'rescued by fallback API' },
            truncated: false,
          })
        },
      ),
      fallbackSettings({ localTimeoutMs, totalBudgetMs: 1_000, fallbackOnStatus: [403, 429, 500, 502, 503, 504] }),
      { url: 'https://example.com/hang' },
    )

    assert.equal(apiCalls, 1, '真 HttpFetchProvider 外层超时必须触发 API 回退')
    assert.match(rescued.body.content, /^> 回退：本地抓取失败（WEB_FETCH_TIMEOUT:/)
    assert.match(rescued.body.content, /rescued by fallback API$/)
    console.log('PASS  fetch-fallback.e2e #1: 真 HttpFetchProvider 外层超时触发 API 回退（WEB_FETCH_TIMEOUT）')
  })

  // 2) 负控：真 HttpFetchProvider 遇调用方主动 abort → 绝不触发 API 回退，保持 WEB_ABORTED
  await withHangingLoopbackServer(async (hangUrl) => {
    const local = new HttpFetchProvider({
      maxResponseBytes: 5_000_000,
      maxBodyChars: 100_000,
      timeoutMs: 2_000,
      maxRedirects: 5,
      userAgent: 'deepseek-harness-smoke/0.0.1',
    })

    let apiCalls = 0
    const caller = new AbortController()
    setTimeout(() => { caller.abort(new Error('user stopped')) }, 25)

    await assert.rejects(
      () => fetchWithFallback(
        fallbackDeps(
          (_req, sig) => local.fetch({ url: hangUrl }, sig),
          () => {
            apiCalls++
            return Promise.resolve({ url: 'https://example.com/hang', statusCode: 200, body: { kind: 'text', content: 'unexpected' }, truncated: false })
          },
        ),
        fallbackSettings(),
        { url: 'https://example.com/hang' },
        caller.signal,
      ),
      (error: unknown) => error instanceof WebError && error.code === 'WEB_ABORTED',
    )
    assert.equal(apiCalls, 0, '调用方主动取消绝不能触发 API 回退')
    console.log('PASS  fetch-fallback.e2e #2: 真 HttpFetchProvider 调用方主动取消绝不触发 API 回退')
  })

  // 3) HMR-safety：真 WebRuntime 上按本插件的注册形态（fiber 的 effect 域内）注册 fetch provider，
  //    dispose 贡献 fiber 后必须撤回；重挂洁净；重复 id 仍按 seam 契约抛错。
  {
    const ctx = new Context()
    const webFiber = ctx.plugin(WebRuntime)
    await webFiber.await()
    const provider = () => ({
      id: 'deepseek-fallback-fetch',
      available: () => true,
      fetch: () => Promise.resolve({ url: 'https://example.com/', statusCode: 200, body: { kind: 'text' as const, content: 'x' }, truncated: false }),
    })
    const registeredIds = () => ctx.web.listProviders().fetch.map(item => item.id)

    const contrib = ctx.plugin({
      name: 'fetch-fallback-probe',
      inject: ['web'],
      apply(inner) { inner.web.registerFetchProvider(provider()) },
    })
    await contrib.await()
    assert.ok(registeredIds().includes('deepseek-fallback-fetch'), '前置：provider 应已注册到真 WebRuntime')

    await contrib.dispose()
    assert.equal(
      registeredIds().includes('deepseek-fallback-fetch'), false,
      'dispose 贡献 fiber 后 provider 仍在真 WebRuntime 里（HMR 残留；热重载会撞 WEB_DUPLICATE_PROVIDER）',
    )
    assert.ok(ctx.web, 'dispose 贡献 fiber 不得连带拆掉 WebRuntime 服务本身')

    const remount = ctx.plugin({
      name: 'fetch-fallback-probe-2',
      inject: ['web'],
      apply(inner) { inner.web.registerFetchProvider(provider()) },
    })
    await remount.await()
    assert.ok(registeredIds().includes('deepseek-fallback-fetch'), '重挂后必须洁净恢复')
    await remount.dispose()
    assert.equal(registeredIds().includes('deepseek-fallback-fetch'), false, '二次 dispose 后仍有残留')

    await ctx.fiber.dispose()
    console.log('PASS  fetch-fallback.e2e #3: provider 注册是 effect 域的——dispose 撤回、重挂洁净、服务不被连带拆除')
  }

  // 4) DeepSeekFetchApiOptions（auth/guidance）真接线：公网 URL 本地 403 → 回退打 mock /fetch 带 Bearer → 救回正文；缺 key 显式 fallback unavailable
  // 用 deps.local 注入 403 本地腿 + resolveHost 公网解析，保持 BUG-794 的 SSRF 边界不被测试绕过。
  {
    const seenAuth: string[] = []
    const server = createServer((req, res) => {
      if (req.url === '/page') {
        res.writeHead(403, { 'content-type': 'text/plain' })
        res.end('blocked')
        return
      }
      if (req.url === '/v1/tools/fetch' && req.method === 'POST') {
        seenAuth.push(req.headers.authorization ?? '')
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ content: 'rescued-via-022-auth' }))
        return
      }
      res.writeHead(404)
      res.end('not found')
    })
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', () => { resolve() }) })
    const addr = server.address()
    const port = typeof addr === 'object' && addr !== null ? addr.port : 0
    const base = `http://127.0.0.1:${port}`
    const ctx = new Context()
    try {
      await ctx.plugin(WebRuntime).await()
      let currentKey: string | undefined = 'test-secret-022'
      ctx.provide('credentials', {
        resolve: () => Promise.resolve(currentKey === undefined ? undefined : { value: currentKey }),
      })
      const fakeLocal = {
        id: 'cutpoint-local-403',
        available: () => true,
        fetch: (_request: unknown) => Promise.resolve({
          url: 'https://example.com/page',
          statusCode: 403,
          body: { kind: 'text' as const, content: 'blocked' },
          truncated: false,
        }),
      }
      const fiber = ctx.plugin({
        name: 'fetch-fallback',
        inject: ['web'],
        apply: (inner) => { applyFetchFallback(inner, {
          enabled: { get: () => true },
          localTimeoutMs: 2_000,
          totalBudgetMs: 5_000,
          fallbackOnStatus: [403, 429, 500, 502, 503, 504],
          apiKeyEnv: 'TEST_FETCH_FALLBACK_KEY_022',
          baseURL: `${base}/v1/tools`,
        }, { local: fakeLocal, resolveHost: () => Promise.resolve(['93.184.216.34']) }) },
      })
      await fiber.await()
      assert.ok(ctx.web.listProviders().fetch.some(item => item.id === 'deepseek-fallback-fetch'), 'applyFetchFallback 必须注册 deepseek-fallback-fetch')
      const rescued = await ctx.web.fetch({ url: 'https://example.com/page' })
      assert.deepEqual(seenAuth, ['Bearer test-secret-022'], 'DeepSeekFetchApiProvider 必须用 Bearer 发送凭据')
      assert.match(rescued.body.content, /rescued-via-022-auth/)

      // 负控：缺凭据时不调用 API，原样返回本地 403 响应
      currentKey = undefined
      const noKey = await ctx.web.fetch({ url: 'https://example.com/page' })
      assert.equal(noKey.statusCode, 403, '缺凭据时应返回原本地 403 响应')
      assert.equal(seenAuth.length, 1, '缺凭据不得发起 API 请求')

      // BUG-828：credentials 服务挂载且返回 undefined（即使同名环境变量在场）→ 服务在场即权威，不得回落 env
      const prevEnvKey = process.env.TEST_FETCH_FALLBACK_KEY_022
      process.env.TEST_FETCH_FALLBACK_KEY_022 = 'ambient-env-should-not-win'
      try {
        const authCheck = await ctx.web.fetch({ url: 'https://example.com/page' })
        assert.equal(authCheck.statusCode, 403, 'BUG-828：credentials 服务在场无值时不得回落环境发 API 请求')
        assert.equal(seenAuth.length, 1, 'BUG-828：credentials 服务无值时不得携带环境变量打 API')
      } finally {
        if (prevEnvKey === undefined) delete process.env.TEST_FETCH_FALLBACK_KEY_022
        else process.env.TEST_FETCH_FALLBACK_KEY_022 = prevEnvKey
      }

      await fiber.dispose()
      console.log('PASS  fetch-fallback.e2e #4: 0.3.0 DeepSeekFetchApiOptions(auth/guidance) 真回退与服务权威降级')
    } finally {
      await ctx.fiber.dispose()
      await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
    }
  }

  // 5) BUG-829：坏 baseURL（空串 / 嵌 userinfo）→ API 腿不可用，错误文本绝不含 userinfo 凭据
  {
    const prevKey = process.env.TEST_FETCH_FALLBACK_KEY_829
    process.env.TEST_FETCH_FALLBACK_KEY_829 = 'key-829'
    try {
      for (const badBase of ['', 'https://', 'http://secret-user:secret-pass@127.0.0.1:1/v1/tools']) {
        const ctx = new Context()
        await ctx.plugin(WebRuntime).await()
        const failingLocal = {
          id: 'cutpoint-local-err',
          available: () => true,
          fetch: () => Promise.reject(new WebError('connect refused', 'WEB_FETCH_CONNECTION_REFUSED')),
        }
        await ctx.plugin({
          name: 'fetch-fallback-bad-base',
          inject: ['web'],
          apply: (inner) => { applyFetchFallback(inner, {
            enabled: { get: () => true },
            localTimeoutMs: 2_000,
            totalBudgetMs: 5_000,
            fallbackOnStatus: [500],
            apiKeyEnv: 'TEST_FETCH_FALLBACK_KEY_829',
            baseURL: badBase,
          }, { local: failingLocal, resolveHost: () => Promise.resolve(['93.184.216.34']) }) },
        }).await()
        assert.ok(ctx.web.listProviders().fetch.some(item => item.id === 'deepseek-fallback-fetch'))
        await assert.rejects(
          () => ctx.web.fetch({ url: 'https://example.com/page' }),
          (error: Error) => {
            assert.doesNotMatch(error.message, /secret-user|secret-pass/, `BUG-829：错误文本泄漏了 userinfo 凭据：${error.message}`)
            assert.match(error.message, /fallback unavailable/, `BUG-829：坏 baseURL（${JSON.stringify(badBase)}）应走 explicit fallback unavailable，实得：${error.message}`)
            return true
          },
        )
        await ctx.fiber.dispose()
      }
      console.log('PASS  fetch-fallback.e2e #5: 坏 baseURL（空串/无 host/嵌 userinfo）早拒绝且零凭据回显')
    } finally {
      if (prevKey === undefined) delete process.env.TEST_FETCH_FALLBACK_KEY_829
      else process.env.TEST_FETCH_FALLBACK_KEY_829 = prevKey
    }
  }

  // 6) BUG-833：vendor classifyTransportFailure 的 0.3.0 WEB_FETCH_* 拆码必须触发 API 回退
  {
    const transportFailure = classifyTransportFailure(Object.assign(new Error('getaddrinfo ENOTFOUND example.com'), { code: 'ENOTFOUND' }))
    assert.equal(transportFailure.code, 'WEB_FETCH_DNS_FAILED')
    let apiCalls = 0
    const rescued = await fetchWithFallback(
      fallbackDeps(
        () => Promise.reject(new WebError(transportFailure.message, transportFailure.code)),
        (req) => {
          apiCalls++
          return Promise.resolve({ url: req.url, statusCode: 200, body: { kind: 'text', content: 'rescued-dns' }, truncated: false })
        },
      ),
      fallbackSettings({ localTimeoutMs: 1_000, totalBudgetMs: 3_000, fallbackOnStatus: [500] }),
      { url: 'https://example.com/dns' },
    )
    assert.equal(apiCalls, 1)
    assert.match(rescued.body.content, /WEB_FETCH_DNS_FAILED/)
    console.log('PASS  fetch-fallback.e2e #6: 0.3.0 classifyTransportFailure(WEB_FETCH_DNS_FAILED) 真触发回退')
  }
}

run().then(() => {
  process.exit(0)
}).catch((error: unknown) => {
  console.error('FAIL  fetch-fallback.e2e:', error)
  process.exit(1)
})
