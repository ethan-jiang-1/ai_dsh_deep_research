// fetch-fallback orchestration — 两腿决策流的假腿回归（D31）。被测 = orchestrate.ts：
// 回退顺序、安全拒绝、取消、无凭据、两腿失败、状态码路径、预算耗尽、开关。
// 负例留证 2026-10-27：把 orchestrate.ts 里"!fallbackForError(code) throw"删掉 →
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchWithFallback, markRescued, describeFailure, sanitizeUrlForLog } from '../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts'
import { PROVIDER_ID, visibleTextOf } from '../../../packages/deep-research-pack/src/fetch-fallback/policy.ts'
import { researchRoles } from '../../../checks/lib/shared/roles.ts'
import type { FallbackDeps, FallbackLogger, FallbackSettings, FetchOutcome, FetchRequest } from '../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const settings = (over: Partial<FallbackSettings> = {}): FallbackSettings => ({
  enabled: true,
  localTimeoutMs: 10_000,
  totalBudgetMs: 28_000,
  fallbackOnStatus: [500, 503],
  apiKeyEnv: 'REF',
  ...over,
})
const text = (content: string, statusCode = 200): FetchOutcome => ({ url: 'https://example.com/', statusCode, body: { kind: 'text', content }, truncated: false })
const html = (content: string, statusCode = 200): FetchOutcome => ({ url: 'https://example.com/', statusCode, body: { kind: 'html', content }, truncated: false })
const failure = (code: string, message = 'boom') => Object.assign(new Error(message), { code })
const makeError = (message: string, code: string, cause?: unknown) => Object.assign(new Error(message), { code, cause })
interface TestDeps extends FallbackDeps {
  log?: FallbackLogger
}
function harness(over: {
  local?: (req: FetchRequest, sig?: AbortSignal) => Promise<FetchOutcome>
  api?: (req: FetchRequest, sig: AbortSignal, budget: number, detail: string) => Promise<FetchOutcome | undefined>
  resolveHost?: (hostname: string) => Promise<readonly string[]>
} = {}) {
  const calls = { local: 0, api: 0 }
  let clock = 0
  const deps: TestDeps = {
    local: async (req, sig) => { calls.local++; return over.local ? over.local(req, sig) : text('local body') },
    api: async (req, sig, budget, detail) => { calls.api++; return over.api ? over.api(req, sig, budget, detail) : text('api body') },
    deadline: (_signal, _ms) => new AbortController().signal,
    makeError,
    now: () => clock,
    ...(over.resolveHost === undefined ? {} : { resolveHost: over.resolveHost }),
  }
  return { deps, calls, advance: (ms: number) => { clock += ms } }
}
test('本地成功 → 原样返回，API 腿不启动', async () => {
  const h = harness()
  const out = await fetchWithFallback(h.deps, settings(), { url: 'https://example.com/' })
  assert.equal(out.body.content, 'local body')
  assert.deepEqual(h.calls, { local: 1, api: 0 })
})
test('本地取不到页面 + API 成功 → 带来源标记返回，状态沿用 API 的 200', async () => {
  const h = harness({ local: async () => { throw failure('WEB_REDIRECT_BLOCKED', 'cross-origin redirect') } })
  const out = await fetchWithFallback(h.deps, settings(), { url: 'https://example.com/' })
  assert.match(out.body.content, /^> 回退：本地抓取失败（WEB_REDIRECT_BLOCKED/)
  assert.match(out.body.content, /api body$/)
  assert.equal(out.statusCode, 200)
  assert.deepEqual(h.calls, { local: 1, api: 1 })
})
test('安全策略拒绝（内网/非法 URL）绝不回退：原错抛出，API 腿不启动', async () => {
  for (const code of ['WEB_BLOCKED_URL', 'WEB_INVALID_URL']) {
    const original = failure(code)
    const h = harness({ local: async () => { throw original } })
    await assert.rejects(
      () => fetchWithFallback(h.deps, settings(), { url: 'http://127.0.0.1/' }),
      error => error === original,
    )
    assert.deepEqual(h.calls, { local: 1, api: 0 }, `${code} 不应发 API 请求`)
  }
})
test('调用方取消绝不回退：原错抛出，API 腿不启动', async () => {
  const original = failure('WEB_ABORTED')
  const h = harness({ local: async () => { throw original } })
  await assert.rejects(
    () => fetchWithFallback(h.deps, settings(), { url: 'https://example.com/' }),
    error => error === original,
  )
  assert.deepEqual(h.calls, { local: 1, api: 0 })
})
test('无凭据：API 腿返回 undefined → 抛本地码 + fallback unavailable，不假装救过', async () => {
  const h = harness({
    local: async () => { throw failure('WEB_FETCH_TIMEOUT', 'timed out') },
    api: async () => undefined,
  })
  await assert.rejects(
    () => fetchWithFallback(h.deps, settings(), { url: 'https://example.com/' }),
    (error) => {
      const coded = error as { code?: unknown; message: string }
      assert.equal(coded.code, 'WEB_FETCH_TIMEOUT')
      assert.match(coded.message, /fallback unavailable: REF is not configured/)
      return true
    },
  )
  assert.deepEqual(h.calls, { local: 1, api: 1 })
})
test('两腿都失败：保留本地码，错误里同时点名两条腿', async () => {
  const h = harness({
    local: async () => { throw failure('WEB_REDIRECT_BLOCKED', 'redirect') },
    api: async () => { throw failure('WEB_PROVIDER_ERROR', 'api down') },
  })
  await assert.rejects(
    () => fetchWithFallback(h.deps, settings(), { url: 'https://example.com/' }),
    (error) => {
      const coded = error as { code?: unknown; message: string }
      assert.equal(coded.code, 'WEB_REDIRECT_BLOCKED')
      assert.match(coded.message, /local retrieval failed \(WEB_REDIRECT_BLOCKED/)
      assert.match(coded.message, /fallback also failed \(WEB_PROVIDER_ERROR/)
      return true
    },
  )
  assert.deepEqual(h.calls, { local: 1, api: 1 })
})
test('状态码路径：5xx 且 API 成功 → 回退；API 无凭据 → 返回本地 5xx 结果', async () => {
  const withApi = harness({ local: async () => text('server error page', 503) })
  const rescued = await fetchWithFallback(withApi.deps, settings(), { url: 'https://example.com/' })
  assert.match(rescued.body.content, /^> 回退：本地抓取失败（HTTP 503）/)
  assert.deepEqual(withApi.calls, { local: 1, api: 1 })
  const noKey = harness({ local: async () => text('server error page', 503), api: async () => undefined })
  const kept = await fetchWithFallback(noKey.deps, settings(), { url: 'https://example.com/' })
  assert.equal(kept.statusCode, 503)
  assert.equal(kept.body.content, 'server error page')
  assert.deepEqual(noKey.calls, { local: 1, api: 1 })
})
test('4xx 不进回退：本地 404 原样返回，API 腿不启动', async () => {
  const h = harness({ local: async () => text('not found', 404) })
  const out = await fetchWithFallback(h.deps, settings(), { url: 'https://example.com/' })
  assert.equal(out.statusCode, 404)
  assert.deepEqual(h.calls, { local: 1, api: 0 })
})
test('预算耗尽：本地腿花光总预算 → 不做 API 请求，抛本地错', async () => {
  const h = harness({
    local: async () => { h.advance(28_000); throw failure('WEB_FETCH_TIMEOUT', 'slow') },
  })
  await assert.rejects(
    () => fetchWithFallback(h.deps, settings(), { url: 'https://example.com/' }),
    error => (error as { code?: unknown }).code === 'WEB_FETCH_TIMEOUT',
  )
  assert.deepEqual(h.calls, { local: 1, api: 0 })
})
test('API 腿进行中调用方取消 → 抛取消，不吞成"回退成功"', async () => {
  const controller = new AbortController()
  const aborted = failure('WEB_ABORTED', 'caller cancelled')
  const h = harness({
    local: async () => { throw failure('WEB_REDIRECT_BLOCKED') },
    api: async () => { controller.abort(); throw aborted },
  })
  await assert.rejects(
    () => fetchWithFallback(h.deps, settings(), { url: 'https://example.com/' }, controller.signal),
    error => error === aborted,
  )
  assert.deepEqual(h.calls, { local: 1, api: 1 })
})
test('enabled: false = 只走本地（开关不需要改 provider 选择）', async () => {
  const h = harness({ local: async () => { throw failure('WEB_REDIRECT_BLOCKED') } })
  await assert.rejects(
    () => fetchWithFallback(h.deps, settings({ enabled: false }), { url: 'https://example.com/' }),
    error => (error as { code?: unknown }).code === 'WEB_REDIRECT_BLOCKED',
  )
  assert.deepEqual(h.calls, { local: 1, api: 0 })
})
test('markRescued 只改 text 正文；HTML 结果不加标记（API 腿不会返回 html，防御性）', () => {
  assert.match(markRescued(text('body'), 'WEB_FETCH_TIMEOUT').body.content, /^> 回退：/)
  const kept = markRescued(html('<p>x</p>'), 'WEB_FETCH_TIMEOUT')
  assert.equal(kept.body.kind, 'html')
  assert.equal(kept.body.content, '<p>x</p>')
})
test('describeFailure 带码且截断，模型可读', () => {
  assert.match(describeFailure(failure('WEB_FETCH_TIMEOUT', 'x'.repeat(400))), /^WEB_FETCH_TIMEOUT: x{157}…$/)
  assert.match(describeFailure(new Error('plain')), /^plain$/)
})
test('单源对账：provider id / 行名 / 预算在 YAML 与代码间一致（D30/D31）', () => {
  const yml = readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')
  assert.match(yml, new RegExp(`fetchProvider: ${PROVIDER_ID}$`, 'm'), 'web.fetchProvider 与 PROVIDER_ID 不一致')
  assert.match(yml, /^\s*- id: research-fetch-fallback$/m)
  assert.match(yml, /name:\s*['"]?dsh-deep-research-pack\/fetch-fallback['"]?/)
  const total = Number(/totalBudgetMs:\s*(\d+)/.exec(yml)?.[1])
  const local = Number(/localTimeoutMs:\s*(\d+)/.exec(yml)?.[1])
  assert.ok(Number.isFinite(total) && Number.isFinite(local), '回退行必须有可解析的两腿预算')
  assert.ok(local < total, '本地腿预算必须小于总预算')
  for (const role of researchRoles(ROOT).filter(r => r !== 'lead')) {
    const preset = readFileSync(join(PACK, 'presets', `${role}.patch.yml`), 'utf8')
    const toolBudget = Number(/fetchTimeoutMs:\s*(\d+)/.exec(preset)?.[1])
    assert.ok(Number.isFinite(toolBudget), `${role}: tool-web 缺 fetchTimeoutMs`)
    assert.ok(toolBudget > total, `${role}: 工具预算 ${toolBudget} 必须大于回退两腿总预算 ${total}`)
  }
  const leadPreset = readFileSync(join(PACK, 'presets', 'lead.patch.yml'), 'utf8')
  assert.doesNotMatch(leadPreset, /- id: tool-web/, 'Lead 刻意不挂 tool-web（不代跑搜索）')
})
test('原生运行留痕：剥除 URL query/userinfo，覆盖回退成功/跳过/双腿失败分支', async () => {
  assert.equal(sanitizeUrlForLog('https://user:secret@example.com/path/page?token=abc#sec'), 'https://example.com/path/page')
  assert.equal(sanitizeUrlForLog('not a url'), 'invalid-url')
  const logs: Array<{ level: string; m: string }> = []
  const log = { info: (m: string) => { logs.push({ level: 'info', m }) }, warn: (m: string) => { logs.push({ level: 'warn', m }) } }
  const hOk = harness({ local: async () => { throw failure('WEB_REDIRECT_BLOCKED', 'cross-origin') } })
  hOk.deps.log = log
  await fetchWithFallback(hOk.deps, settings(), { url: 'https://example.com/doc?token=topsecret' })
  assert.equal(logs.length, 1)
  const okLog = logs[0]
  assert.ok(okLog !== undefined)
  assert.equal(okLog.level, 'info')
  assert.match(
    okLog.m,
    /^\[deep-research:fetch-fallback\] event=fallback_ok url=https:\/\/example\.com\/doc localCode=WEB_REDIRECT_BLOCKED /,
  )
  assert.doesNotMatch(okLog.m, /topsecret/)
  logs.length = 0
  const hSkip = harness({ local: async () => { throw failure('WEB_BLOCKED_URL') } })
  hSkip.deps.log = log
  await assert.rejects(() => fetchWithFallback(hSkip.deps, settings(), { url: 'http://127.0.0.1/secret?k=1' }))
  assert.equal(logs.length, 1)
  const skipLog = logs[0]
  assert.ok(skipLog !== undefined)
  assert.equal(skipLog.level, 'warn')
  assert.match(skipLog.m, /event=fallback_skipped reason=policy url=http:\/\/127\.0\.0\.1\/secret localCode=WEB_BLOCKED_URL/)
  assert.doesNotMatch(skipLog.m, /k=1/)
  logs.length = 0
  const hFail = harness({
    local: async () => { throw failure('WEB_FETCH_TIMEOUT') },
    api: async () => { throw failure('WEB_PROVIDER_ERROR', 'HTTP 404') },
  })
  hFail.deps.log = log
  await assert.rejects(() => fetchWithFallback(hFail.deps, settings(), { url: 'https://bis.gov/media/1575?api_key=xyz' }))
  assert.equal(logs.length, 1)
  const failLog = logs[0]
  assert.ok(failLog !== undefined)
  assert.equal(failLog.level, 'warn')
  assert.match(failLog.m, /event=fallback_fail url=https:\/\/bis\.gov\/media\/1575 localCode=WEB_FETCH_TIMEOUT apiCode=WEB_PROVIDER_ERROR/)
  assert.doesNotMatch(failLog.m, /xyz/)
})
// 负例留证 2026-11-28：BUG-488——本地 deadline signal 先于 HttpFetchProvider 内部 timer 触发时，
test('BUG-488：本地 deadline 超时被底层判成 WEB_ABORTED 时按 WEB_FETCH_TIMEOUT 回退 API，保留 URL 且调用方取消绝不回退', async () => {
  const url = 'https://www.reuters.com/technology/example-article'
  const logs: Array<{ level: string; m: string }> = []
  const log = { info: (m: string) => { logs.push({ level: 'info', m }) }, warn: (m: string) => { logs.push({ level: 'warn', m }) } }
  const localTimeoutCtrl = new AbortController()
  const hRescued = harness({
    local: async (_req, sig) => {
      localTimeoutCtrl.abort(new DOMException('timed out', 'TimeoutError'))
      assert.equal(sig?.aborted, true)
      throw failure('WEB_ABORTED', 'web fetch aborted')
    },
  })
  hRescued.deps.deadline = () => localTimeoutCtrl.signal
  hRescued.deps.log = log
  const rescued = await fetchWithFallback(hRescued.deps, settings(), { url })
  assert.deepEqual(hRescued.calls, { local: 1, api: 1 }, '本地 deadline 超时必须触发 API 回退')
  assert.match(rescued.body.content, /^> 回退：本地抓取失败（WEB_FETCH_TIMEOUT:/)
  assert.match(rescued.body.content, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  const rescuedLog = logs[0]
  assert.ok(rescuedLog !== undefined)
  assert.match(rescuedLog.m, /event=fallback_ok .*localCode=WEB_FETCH_TIMEOUT/)
  const budgetCtrl = new AbortController()
  const hExhausted = harness({
    local: async () => {
      hExhausted.advance(28_000)
      budgetCtrl.abort(new DOMException('timed out', 'TimeoutError'))
      throw failure('WEB_ABORTED', 'web fetch aborted')
    },
  })
  hExhausted.deps.deadline = () => budgetCtrl.signal
  await assert.rejects(
    () => fetchWithFallback(hExhausted.deps, settings(), { url }),
    (error) => {
      const coded = error as { code?: unknown; message: string }
      assert.equal(coded.code, 'WEB_FETCH_TIMEOUT')
      assert.match(coded.message, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      return true
    },
  )
  assert.deepEqual(hExhausted.calls, { local: 1, api: 0 })
  const legSignals = [new AbortController(), new AbortController()] as const
  let legIdx = 0
  const hDualTimeout = harness({
    local: async () => {
      legSignals[0].abort(new DOMException('local timeout', 'TimeoutError'))
      throw failure('WEB_ABORTED', 'web fetch aborted')
    },
    api: async () => {
      legSignals[1].abort(new DOMException('api timeout', 'TimeoutError'))
      throw failure('WEB_ABORTED', 'web fetch aborted')
    },
  })
  hDualTimeout.deps.deadline = () => {
    const ctrl = legSignals[legIdx++]
    assert.ok(ctrl !== undefined)
    return ctrl.signal
  }
  await assert.rejects(
    () => fetchWithFallback(hDualTimeout.deps, settings(), { url }),
    (error) => {
      const coded = error as { code?: unknown; message: string }
      assert.equal(coded.code, 'WEB_FETCH_TIMEOUT')
      assert.match(coded.message, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      assert.match(coded.message, /DeepSeek Fetch API fallback also failed \(WEB_FETCH_TIMEOUT:/)
      return true
    },
  )
  assert.deepEqual(hDualTimeout.calls, { local: 1, api: 1 })
  const callerCtrl = new AbortController()
  const hStatusAbort = harness({
    local: async () => text('server error', 503),
    api: async () => { callerCtrl.abort(); throw failure('WEB_ABORTED', 'cancelled') },
  })
  await assert.rejects(
    () => fetchWithFallback(hStatusAbort.deps, settings(), { url }, callerCtrl.signal),
    (error) => {
      const coded = error as { code?: unknown; message: string }
      assert.equal(coded.code, 'WEB_ABORTED')
      assert.match(coded.message, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      return true
    },
  )
  const trueCancel = new AbortController()
  const originalAbort = failure('WEB_ABORTED', 'web fetch aborted')
  const hCancel = harness({
    local: async () => {
      trueCancel.abort()
      throw originalAbort
    },
  })
  hCancel.deps.deadline = sig => sig ?? new AbortController().signal
  await assert.rejects(
    () => fetchWithFallback(hCancel.deps, settings(), { url }, trueCancel.signal),
    error => error === originalAbort,
  )
  assert.deepEqual(hCancel.calls, { local: 1, api: 0 })
})
// 负例留证 2026-12-04：BUG-593——① fallbackOnStatus 匹配且 API 腿非取消抛错时，208 行静默吞错返回本地 5xx 页；
test('BUG-593：状态码回退腿 API 失败必须抛合并双腿错误；抛错携带匹配 statusCode 同样触发回退', async () => {
  const url = 'https://example.com/report'
  const hStatusBothFail = harness({
    local: async () => text('server 503', 503),
    api: async () => { throw failure('WEB_PROVIDER_ERROR', 'api timeout or 502') },
  })
  await assert.rejects(
    () => fetchWithFallback(hStatusBothFail.deps, settings(), { url }),
    (error) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /HTTP 503/)
      assert.match(error.message, /WEB_PROVIDER_ERROR/)
      return true
    },
  )
  assert.deepEqual(hStatusBothFail.calls, { local: 1, api: 1 })
  const hThrownHttp = harness({
    local: async () => {
      throw Object.assign(failure('WEB_HTTP_ERROR', 'upstream 503'), { statusCode: 503 })
    },
  })
  const rescued = await fetchWithFallback(hThrownHttp.deps, settings(), { url })
  assert.match(rescued.body.content, /^> 回退：本地抓取失败（WEB_HTTP_ERROR/)
  assert.deepEqual(hThrownHttp.calls, { local: 1, api: 1 })
  const blocked = Object.assign(failure('WEB_BLOCKED_URL', 'ssrf blocked'), { statusCode: 503 })
  const hBlocked = harness({ local: async () => { throw blocked } })
  await assert.rejects(
    () => fetchWithFallback(hBlocked.deps, settings(), { url: 'http://127.0.0.1/' }),
    error => error === blocked,
  )
  assert.deepEqual(hBlocked.calls, { local: 1, api: 0 })
})
// 负例留证 2026-12-13：BUG-794——把非公网 URL 在本地腿失败/配置状态码后转发给外部 API。
test('BUG-794：非公网目标在失败腿与状态码腿都不启动 API 腿', async () => {
  const unsafe = [
    'http://127.0.0.1:8080/internal/admin?token=secret',
    'http://localhost/private',
    'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
    'http://[::1]:8080/',
    'http://[::ffff:127.0.0.1]/',
    'http://10.0.0.5/secret',
    'http://172.16.0.1/',
    'http://192.168.1.1/',
    'http://0.0.0.0/',
    'http://service.local/',
    'http://intranet.internal/',
  ]
  for (const url of unsafe) {
    const original = failure('WEB_PROVIDER_ERROR', 'local refused')
    const h = harness({ local: async () => { throw original } })
    await assert.rejects(
      () => fetchWithFallback(h.deps, settings(), { url }),
      error => error === original,
      `${url} 应原样抛本地错误`,
    )
    assert.deepEqual(h.calls, { local: 1, api: 0 }, `${url} 不得调用外部 API`)
    const status = harness({ local: async () => text('bad gateway', 503) })
    const out = await fetchWithFallback(status.deps, settings(), { url })
    assert.equal(out.statusCode, 503, `${url} 状态码腿应原样返回本地结果`)
    assert.deepEqual(status.calls, { local: 1, api: 0 }, `${url} 状态码腿不得调用外部 API`)
  }
  for (const resolved of [['127.0.0.1'], ['93.184.216.34', '10.0.0.5'], []]) {
    const h = harness({
      local: async () => { throw failure('WEB_FETCH_TIMEOUT', 'timeout') },
      resolveHost: async () => resolved,
    })
    await assert.rejects(() => fetchWithFallback(h.deps, settings(), { url: 'https://rebind.example/doc' }))
    assert.deepEqual(h.calls, { local: 1, api: 0 }, `解析结果 ${JSON.stringify(resolved)} 不得外发`)
  }
  const failedDns = harness({
    local: async () => { throw failure('WEB_FETCH_TIMEOUT', 'timeout') },
    resolveHost: async () => { throw new Error('ENOTFOUND') },
  })
  await assert.rejects(() => fetchWithFallback(failedDns.deps, settings(), { url: 'https://nxdomain.example/doc' }))
  assert.deepEqual(failedDns.calls, { local: 1, api: 0 }, 'DNS 失败不得外发')
  const publicDns = harness({
    local: async () => { throw failure('WEB_FETCH_TIMEOUT', 'timeout') },
    resolveHost: async () => ['93.184.216.34'],
  })
  const rescued = await fetchWithFallback(publicDns.deps, settings(), { url: 'https://example.com/doc' })
  assert.match(rescued.body.content, /api body$/)
  assert.deepEqual(publicDns.calls, { local: 1, api: 1 })
  assert.equal(await (async () => {
    const h = harness({ local: async () => text('bad', 503) })
    const out = await fetchWithFallback(h.deps, settings(), { url: 'https://93.184.216.34/doc' })
    return h.calls.api === 1 && out.body.content.endsWith('api body')
  })(), true)
})
// 负例留证 2026-12-22：BUG-1018 — Config 拒绝非 4xx/5xx fallbackOnStatus（如 200），local error abort 与 5xx abort 统一报 WEB_ABORTED，挂起 DNS 受 deadline 约束。
test('BUG-1018 fetch-fallback：Config 拒 200、abort 错误码统一、DNS 受 deadline/abort 约束', async () => {
  const { Config } = await import('../../../packages/deep-research-pack/src/fetch-fallback/config.ts')
  assert.throws(() => Config({ fallbackOnStatus: [200] }), 'fallbackOnStatus 不得允许 200')
  const caller = new AbortController()
  const hLocalAbort = harness({
    local: async () => { throw failure('WEB_FETCH_TIMEOUT', 'timeout') },
    api: async () => { caller.abort(); throw failure('WEB_PROVIDER_ERROR', 'raw api error') },
  })
  await assert.rejects(
    () => fetchWithFallback(hLocalAbort.deps, settings(), { url: 'https://example.com/abort' }, caller.signal),
    err => (err as { code?: unknown }).code === 'WEB_ABORTED',
    'local error 分支 caller abort 须统一抛 WEB_ABORTED',
  )
  const { withDeadline } = await import('../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts')
  const hHangingDns = harness({
    local: async () => { throw failure('WEB_FETCH_TIMEOUT', 'timeout') },
    resolveHost: async () => new Promise<string[]>(() => {}),
  })
  hHangingDns.deps.deadline = withDeadline
  const start = Date.now()
  await assert.rejects(() => fetchWithFallback(
    hHangingDns.deps,
    { ...settings(), totalBudgetMs: 120, localTimeoutMs: 20 },
    { url: 'https://hanging.example/doc' },
  ))
  assert.ok(Date.now() - start < 500, '挂起 DNS 必须在剩余预算内及时退出')
  assert.equal(hHangingDns.calls.api, 0)
})
// 负例留证 2026-12-23：BUG-1169 / BUG-1170 — HTML 剥离线性时间与重定向私网拒回退。
test('BUG-1169: visibleTextOf strips HTML linearly without O(N^2) backtracking', () => {
  const t0 = performance.now()
  visibleTextOf('<'.repeat(25_000))
  assert.ok(performance.now() - t0 < 80)
  assert.equal(visibleTextOf('<p>Hello&nbsp;<b>World</b></p>'), 'Hello World')
})
test('BUG-1170: fetchWithFallback skips API rescue when localOutcome.url redirected to metadata/private IP', async () => {
  let apiCalled = false
  await fetchWithFallback({
    local: async () => ({ url: 'http://169.254.169.254/latest/meta-data/', statusCode: 503, body: { kind: 'text', content: 'err' }, truncated: false }),
    api: async (req: { url: string }) => { apiCalled = true; return { url: req.url, statusCode: 200, body: { kind: 'text', content: 'ok' }, truncated: false } },
    deadline: (_sig: AbortSignal | undefined, ms: number) => AbortSignal.timeout(ms),
    makeError: (m: string, c: string) => Object.assign(new Error(m), { code: c }),
    now: () => 1000,
    resolveHost: async () => ['93.184.216.34'],
  } as never, { enabled: true, localTimeoutMs: 50, totalBudgetMs: 100, fallbackOnStatus: [503], apiKeyEnv: 'TEST_API_KEY_ENV' }, { url: 'https://public-redirect.example/' })
  assert.equal(apiCalled, false)
})
