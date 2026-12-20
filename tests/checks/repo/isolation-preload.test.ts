// 负例留证 2026-11-14：BUG-024 / BUG-028——隔离预载此前只有 soak/日志，无 keyless 行为测试。
// 本测试在 node:vm 沙箱里执行 tools/channel/llm-socket-isolation.cjs，注入假 fetch/假 undici：
//   ① DeepSeek POST 必开一次性 Agent + dispatcher，走 undici 而非共享池（024）；
//   ② undici 不可用时逐次计数并 console.warn，不静默（028）；
//   ③ 一旦一次性请求已发出，失败原样抛，绝不回落共享池（028）。
// 红配方：删掉 dispatcher/Agent → ①红；删 unisolatedCount/警告 → ②红；把 issued 分支改成回落 → ③红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SOURCE = readFileSync(join(ROOT, 'tools/channel/llm-socket-isolation.cjs'), 'utf8')

const emptyBody = () => new ReadableStream({ start(controller) { controller.close() } })

interface FetchOptions {
  method?: string
  headers?: Record<string, string> | Headers
  body?: string
  signal?: AbortSignal
  redirect?: string
  dispatcher?: object
}

interface FakeResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  body: { tee: () => ReadableStream<unknown>[] } | null
}

type FetchFn = (url: string | URL | Request, options?: FetchOptions) => Promise<FakeResponse>

interface FakeUndici {
  Agent: new (options: { connections?: number }) => { close: () => Promise<void> }
  EnvHttpProxyAgent?: new (options: Record<string, unknown>) => { close: () => Promise<void> }
  fetch: FetchFn
}

interface LoadState {
  origCalls: number
  agentInstances: number
  undiciCalls: number
  dispatcher: { connections?: number } | null
  undiciOptions?: FetchOptions
  dispatcherKind?: string
  timersSet: number
  timersCleared: number
}

interface SandboxContext {
  __dirname: string
  module: { exports: Record<string, unknown> }
  exports: Record<string, unknown>
  process: { env: Record<string, string | undefined>; pid: number }
  console: { warn: (...args: unknown[]) => number; error: (...args: unknown[]) => number }
  setTimeout: (fn: () => void, ms?: number) => { unref: () => void }
  clearTimeout: (timer: unknown) => void
  Headers: typeof Headers
  Response: typeof Response
  fetch: FetchFn
  URL: typeof URL
  Request: typeof Request
  require: (name: string) => FakeUndici | { join: (...parts: string[]) => string } | { readdirSync: () => string[]; existsSync: () => boolean } | { createRequire: () => () => FakeUndici | 'throw' }
  globalThis?: SandboxContext
}

function load({ undici = null, dirWithSpace = false, env = {} }: { undici?: FakeUndici | 'throw' | null; dirWithSpace?: boolean; env?: Record<string, string> } = {}) {
  const logs: string[] = []
  const state: LoadState = { origCalls: 0, agentInstances: 0, undiciCalls: 0, dispatcher: null, timersSet: 0, timersCleared: 0 }
  const fakeUndici: FakeUndici = {
    Agent: class {
      constructor(options: { connections?: number }) { state.agentInstances += 1; state.dispatcher = options; state.dispatcherKind = 'Agent' }
      close() { return Promise.resolve() }
    },
    EnvHttpProxyAgent: class {
      constructor(options: Record<string, unknown>) { state.agentInstances += 1; state.dispatcher = options; state.dispatcherKind = 'EnvHttpProxyAgent' }
      close() { return Promise.resolve() }
    },
    fetch: async (_url: string | URL | Request, options?: FetchOptions) => {
      state.undiciCalls += 1
      if (options !== undefined) state.undiciOptions = options
      return { status: 200, statusText: 'OK', headers: {}, body: { tee: () => [emptyBody(), emptyBody()] } }
    },
  }
  const origin: FetchFn = async () => { state.origCalls += 1; return { status: 299, statusText: 'ORIG', headers: {}, body: null } }
  const context: SandboxContext = {
    __dirname: dirWithSpace ? join(ROOT, 'tools dir with space') : join(ROOT, 'tools'),
    module: { exports: {} },
    exports: {},
    process: { env: { DSH_ISOLATION_ANNOUNCE: '1', ...env }, pid: 4242 },
    console: { warn: (...args: unknown[]) => logs.push(args.join(' ')), error: (...args: unknown[]) => logs.push(args.join(' ')) },
    setTimeout: () => { state.timersSet += 1; return { unref() {} } },
    clearTimeout: () => { state.timersCleared += 1 },
    Headers,
    Response,
    URL,
    Request,
    fetch: origin,
    require: (name: string) => {
      if (name === 'node:path') return { join: (...parts: string[]) => parts.join('/') }
      if (name === 'node:fs') return { readdirSync: () => ['undici@1.0.0'], existsSync: () => true }
      if (name === 'node:module') return { createRequire: () => () => undici ?? fakeUndici }
      if (undici === 'throw') throw new Error('no undici')
      return undici ?? fakeUndici
    },
  }
  context.globalThis = context
  vm.runInNewContext(SOURCE, context, { filename: 'llm-socket-isolation.cjs' })
  return { context, logs, state }
}

test('DeepSeek POST 必开一次性 Agent + dispatcher（BUG-024）', async () => {
  const { context, logs, state } = load()
  const call = context.fetch // 别名：静态 layering 扫描不把假 fetch 当真网络调用
  assert.ok(logs.some(line => /预载已生效 pid=4242/.test(line)), '预载自证行')
  const res = await call('https://api.deepseek.com/messages', { method: 'POST', headers: {}, body: '{}' })
  assert.equal(state.undiciCalls, 1, '走 undici 一次性连接')
  assert.equal(state.origCalls, 0, '不得走共享池')
  assert.equal(state.agentInstances, 1, '每请求一个 Agent')
  assert.ok(state.dispatcher !== null)
  assert.equal(state.dispatcher.connections, 1)
  assert.ok(state.undiciOptions !== undefined)
  assert.equal(state.undiciOptions.dispatcher instanceof Object, true, 'dispatcher 已传给 undici.fetch')
  assert.equal(res.status, 200)
  const pass = await call('https://api.deepseek.com/other', { method: 'POST' })
  assert.equal(state.origCalls, 1, '非 /messages 透传')
  assert.equal(pass.status, 299)
})

test('undici 不可用：逐次计数 + 警告，不静默（BUG-028）', async () => {
  const { context, logs, state } = load({ undici: 'throw' })
  const call = context.fetch
  const a = await call('https://api.deepseek.com/messages', { method: 'POST' })
  const b = await call('https://api.deepseek.com/messages', { method: 'POST' })
  assert.equal(a.status, 299)
  assert.equal(b.status, 299)
  assert.equal(state.origCalls, 2, '回落全局池仍只发一次')
  assert.ok(logs.some(line => /未隔离请求 #1/.test(line)), '第一次回退计数 #1')
  assert.ok(logs.some(line => /未隔离请求 #2/.test(line)), '第二次回退计数 #2')
})

test('一次性请求已发出后失败：原样抛，不回落共享池（BUG-028）', async () => {
  const { context, state } = load()
  const call = context.fetch
  // 覆盖 fake undici.fetch：第一次抛错；orig 计数应保持 0。
  const fake = context.require('/fake/undici')
  assert.ok('fetch' in fake)
  fake.fetch = async () => { throw new Error('socket boom') }
  await assert.rejects(() => call('https://api.deepseek.com/messages', { method: 'POST' }), /socket boom/)
  assert.equal(state.origCalls, 0, '已发出后绝不回落共享池（不双发）')
})

// 负例留证 2026-12-13：BUG-810——旧脚本只读 init.method === 'POST'、未读 Request、用 execSync 拼路径。
// 红配方：恢复旧判定/旧底路径查找 → 下例 Request/小写/负控/含空格目录断言红。
test('BUG-810：Request 单参、小写 post、精确 host/path 与含空格目录都正确隔离', async () => {
  const { context, state } = load({ dirWithSpace: true })
  const call = context.fetch

  const request = new Request('https://api.deepseek.com/anthropic/v1/messages', {
    method: 'POST',
    headers: new Headers({ 'x-a': '1' }),
    body: '{"hello":1}',
  })
  const res = await call(request)
  assert.equal(state.undiciCalls, 1, 'Request 单参形态必须走一次性通道')
  assert.equal(state.origCalls, 0, 'Request 单参形态不得回落共享池')
  assert.equal(res.status, 200)
  const forwardedHeaders = state.undiciOptions?.headers
  const forwardedXa = forwardedHeaders instanceof Headers ? forwardedHeaders.get('x-a') : forwardedHeaders?.['x-a']
  assert.equal(forwardedXa, '1', 'Request headers 必须透传')

  const lower = await call('https://api.deepseek.com/anthropic/v1/messages', { method: 'post', body: '{}' })
  assert.equal(lower.status, 200)
  assert.equal(state.undiciCalls, 2, '小写 post 也必须隔离')

  const negative = await call('https://example.com/?q=api.deepseek.com/messages', { method: 'POST', body: '{}' })
  assert.equal(negative.status, 299, '非 api.deepseek.com 主机必须透传')
  assert.equal(state.origCalls, 1, '仅负控请求回落共享池')
})

// 负例留证 2026-12-13：BUG-810——结构面必须同时钉住“无 shell 拼路径”与 NODE_OPTIONS 引号。
// 红配方：恢复 execSync 或去掉 boot 的引号 → 本例红。
test('BUG-810 结构：隔离脚本无 execSync；boot-run 的 --require 路径带引号', () => {
  assert.doesNotMatch(SOURCE, /execSync/)
  const boot = readFileSync(join(ROOT, 'tools/channel/boot-run-body.sh'), 'utf8')
  assert.match(boot, /NODE_OPTIONS="--require \\"\$ISOLATION_GUARD\\"/)
})

// 负例留证 2026-12-20：BUG-870——修复前 wrapper 调 undici.fetch 不传 redirect（adapter 的
// redirect:'error' 丢失→跨源重定向带着 x-api-key）、只认 /messages（漏 /v1/tools/search|fetch）、
// new Agent 绕过 dsh-http-proxy、10 分钟定时器不 clear。修复后字段透传 / 三端点隔离 / 代理 agent / 清定时器。
test('BUG-870：redirect 透传、/v1/tools 端点隔离、代理 dispatcher、定时器清理', async () => {
  const { context, state } = load({ env: { HTTPS_PROXY: 'http://proxy.invalid:8080' } })
  const call = context.fetch
  const redirected = await call('https://api.deepseek.com/v1/tools/search', { method: 'POST', redirect: 'error' })
  assert.equal(redirected.status, 200)
  assert.equal(state.undiciCalls, 1, '/v1/tools/search 必须走隔离')
  assert.equal(state.undiciOptions?.redirect, 'error', 'adapter 的 redirect:error 必须原样透传')
  assert.equal(state.dispatcherKind, 'EnvHttpProxyAgent', '有 HTTPS_PROXY 时必须用代理 dispatcher 而非裸 Agent')
  const fields = state.dispatcher as Record<string, unknown>
  assert.equal(fields.connections, 1)
  assert.equal(fields.httpsProxy, 'http://proxy.invalid:8080')

  const fetched = await call('https://api.deepseek.com/v1/tools/fetch', { method: 'POST' })
  assert.equal(fetched.status, 200)
  assert.equal(state.undiciCalls, 2, '/v1/tools/fetch 必须走隔离')
  assert.equal(state.origCalls, 0)

  const normal = await call('https://api.deepseek.com/other', { method: 'POST' })
  assert.equal(normal.status, 299)
  assert.equal(state.origCalls, 1, '非隔离端点仍透传')
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(state.timersCleared, state.timersSet, '响应体读尽/关闭后必须 clearTimeout 生命周期定时器')
})
