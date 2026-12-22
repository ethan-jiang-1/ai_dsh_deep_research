// fetch-fallback policy — 本地抓取失败 → DeepSeek Fetch API 回退的纯判据（D31 / BUG-833）。
// 判据对象 = packages/deep-research-pack/src/fetch-fallback/policy.ts（零 vendor 运行时依赖，
// keyless）；真实两腿编排在 src/fetch-fallback/index.ts，由 L1 + live headless 档证明。
//
// 负例留证 2026-12-16：BUG-833——旧闭集 FALLBACK_ERROR_CODES 拒掉 0.3.0 WEB_FETCH_* 运输拆码 →
//   「0.3.0 WEB_FETCH_* 传输失败码全部可回退」测红；改开集（!NEVER_FALLBACK_ERROR_CODES）→ 绿。
// 负例留证 2026-10-27：把 NEVER_FALLBACK_ERROR_CODES 里的 WEB_BLOCKED_URL 删掉 →
//   「安全策略拒绝绝不回退」测红；把 legBudget 的 local 改成 total → 「预算两腿」测红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  NEVER_FALLBACK_ERROR_CODES, errorCodeOf, fallbackForError,
  detectBlockedShell, fallbackNotice, fallbackStatusMatches, fallbackUrlCheck, isFallbackSafePublicHost,
  isFallbackSafePublicIp, isFallbackSafePublicUrl, legBudget, remainingAfterLocal, softBlockedNotice,
} from '../../../packages/deep-research-pack/src/fetch-fallback/policy.ts'
import { fetchWithFallback } from '../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts'

test('BUG-833：回退判据开集化——0.3.0 WEB_FETCH_* 传输拆分码与既有可救码全部可回退', () => {
  const recoverable = [
    'WEB_FETCH_TIMEOUT', 'WEB_FETCH_TOO_LARGE', 'WEB_UNSUPPORTED_CONTENT_TYPE',
    'WEB_REDIRECT_BLOCKED', 'WEB_PROVIDER_ERROR',
    'WEB_FETCH_DNS_FAILED', 'WEB_FETCH_CONNECTION_REFUSED', 'WEB_FETCH_CONNECTION_TIMEOUT',
    'WEB_FETCH_CERTIFICATE_INVALID', 'WEB_FETCH_CONNECTION_INTERRUPTED',
    'WEB_FETCH_NETWORK_UNREACHABLE', 'WEB_FETCH_NETWORK_ERROR',
  ]
  for (const code of recoverable) {
    assert.equal(fallbackForError(code), true, `${code} 应可回退`)
    assert.equal(NEVER_FALLBACK_ERROR_CODES.has(code), false, `${code} 不能在绝不回退黑名单里`)
  }
})

test('安全策略与取消绝不回退（内网 URL 不外送、用户取消不重发）', () => {
  const expected = ['WEB_ABORTED', 'WEB_BLOCKED_URL', 'WEB_INVALID_URL']
  assert.deepEqual([...NEVER_FALLBACK_ERROR_CODES].sort(), [...expected].sort(),
    '绝不回退码表变了——新增/删除码必须显式评审并同步本表')
  for (const code of expected) {
    assert.equal(fallbackForError(code), false, `${code} 绝不回退`)
  }
})

test('开集语义：不在 NEVER 黑名单的未来传输码与无码传输错皆允许尝试回退（安全拒绝对外兜底由 NEVER + URL 守卫把关）', () => {
  assert.equal(fallbackForError('WEB_FETCH_SOME_FUTURE_TRANSPORT_CODE'), true)
  assert.equal(fallbackForError(undefined), true)
})

test('状态码回退默认只救 5xx：4xx 换路径通常也取不到，白花一次 API', () => {
  const defaults = [500, 502, 503, 504]
  for (const status of defaults) assert.equal(fallbackStatusMatches(status, defaults), true, `${status} 应回退`)
  for (const status of [200, 301, 403, 404, 429]) {
    assert.equal(fallbackStatusMatches(status, defaults), false, `${status} 不应回退`)
  }
  assert.equal(fallbackStatusMatches(500, []), false, '空配置 = 关掉状态码回退')
})

test('预算两腿：本地腿封顶 localTimeoutMs，剩余给 API 腿，总量不超', () => {
  assert.deepEqual(legBudget(28_000, 10_000), { local: 10_000, fallback: 18_000 })
  assert.equal(remainingAfterLocal(28_000, 9_000), 19_000)
  assert.equal(remainingAfterLocal(28_000, 27_000), 1_000)
  assert.deepEqual(legBudget(5_000, 10_000), { local: 5_000, fallback: 0 })
  for (const elapsed of [0, 5_000, 20_000, 28_000, 40_000]) {
    const { local, fallback } = legBudget(28_000, 10_000)
    assert.ok(local + fallback <= 28_000 && remainingAfterLocal(28_000, elapsed) <= 28_000, `elapsed=${elapsed} 两腿预算超总量（${local}+${fallback}）`)
  }
})

test('errorCodeOf：结构化错误取 code，非结构化返回 undefined', () => {
  assert.equal(errorCodeOf({ code: 'WEB_FETCH_TIMEOUT' }), 'WEB_FETCH_TIMEOUT')
  assert.equal(errorCodeOf(new Error('boom')), undefined)
  assert.equal(errorCodeOf(null), undefined)
  assert.equal(errorCodeOf({ code: '' }), undefined)
})

test('回退正文标记：说明本地失败原因，模型能分辨内容不是本地取的', () => {
  const notice = fallbackNotice('WEB_REDIRECT_BLOCKED: cross-origin redirect')
  assert.match(notice, /^> 回退：本地抓取失败/)
  assert.match(notice, /WEB_REDIRECT_BLOCKED/)
  assert.match(notice, /DeepSeek Fetch API/)
  assert.ok(notice.endsWith('\n\n'), '标记后留空行，正文从新段开始')
})

// 负例留证 2026-11-24：BUG-419——`legBudget` 把「本地已耗时」当「预留」再扣一次 localTimeout，
// API 腿拿到 remaining − localTimeout（本地越慢，回退预算越少——与正确语义相反）。
// 红配方：把 remainingAfterLocal 改回 `legBudget(..., elapsed).fallback`。
test('BUG-419：本地腿耗时后，API 腿拿到「总预算 − 已耗时」（只扣一次）', () => {
  assert.equal(remainingAfterLocal(28_000, 0), 28_000)
  assert.equal(remainingAfterLocal(28_000, 9_000), 19_000)
  assert.equal(remainingAfterLocal(28_000, 9_900), 18_100)
  assert.equal(remainingAfterLocal(28_000, 27_000), 1_000)
  assert.equal(remainingAfterLocal(28_000, 30_000), 0, '超支不得为负')
  // 初始两腿切分保持「各占一份」语义（本地腿未被消耗前的规划）。
  assert.deepEqual(legBudget(28_000, 10_000), { local: 10_000, fallback: 18_000 })
})

// 实跑：本地腿「耗时 9s 后超时」→ 注入的 api 腿实际收到的 deadline/预算 = 19000ms。
test('BUG-419 实跑：本地腿慢不等于回退预算少（orchestrate 传入的 api 预算只扣一次）', async () => {
  let clock = 0
  let apiBudget: number | null = null
  const result = await fetchWithFallback(
    {
      now: () => clock,
      local: async () => {
        clock += 9_000
        throw new Error('ETIMEDOUT: local timed out after 9s')
      },
      api: async (_request, _deadline, budget) => {
        apiBudget = budget
        return { url: 'https://example.com', statusCode: 200, body: { kind: 'text', content: 'ok' }, truncated: false }
      },
      deadline: (_signal, ms) => AbortSignal.timeout(ms),
      makeError: (message, code, cause) => Object.assign(new Error(message), { code, cause }),
    },
    { enabled: true, totalBudgetMs: 28_000, localTimeoutMs: 10_000, fallbackOnStatus: [500], apiKeyEnv: 'X' },
    { url: 'https://example.com' },
  )
  assert.equal(apiBudget, 19_000, `api 腿预算应为 19000，实际 ${String(apiBudget)}`)
  assert.ok(result.statusCode === 200)
})

// 负例留证 2026-12-13：BUG-794——旧 policy 假定本地提供商对非公网 URL 抛 WEB_BLOCKED_URL，
// 实际 `HttpFetchProvider` 明确允许内网/本机，失败后整条内网 URL（含 token query）被送给外部 API。
// 红配方：把 `/^GIT.../` 无关；删掉 isFallbackSafePublicUrl 的 IP/主机名阻断（或只认 WEB_BLOCKED_URL）
// → 下方内网/环回/元数据/私网/DNS 断言转 true，编排用例 api 腿被调用。
test('BUG-794：非公网 URL/IP 绝不作为回退目标；公网目标仍放行', () => {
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
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://nas/documents',
    'ftp://example.com/file',
    'not a url',
  ]
  for (const url of unsafe) {
    assert.equal(isFallbackSafePublicUrl(url), false, `${url} 不得外发`)
  }
  for (const ip of [
    '127.0.0.1', '10.0.0.1', '172.16.0.1', '172.31.255.254', '192.168.1.1', '169.254.169.254', '100.64.0.1',
    '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1',
    // 邻接形态：IPv4-translated / well-known NAT64 / local-use NAT64 / 文档 / ORCHID / 段路由 / 丢弃前缀
    '::ffff:0:127.0.0.1', '::ffff:0:169.254.169.254', '64:ff9b::127.0.0.1', '64:ff9b:1::7f00:1',
    '2001:db8::1', '2001:2::1', '2001:10::1', '2001:20::1', '3fff::1', '5f00::1', '100::1',
  ]) {
    assert.equal(isFallbackSafePublicIp(ip), false, `${ip} 不得外发`)
  }
  for (const ip of ['172.32.0.1', '64:ff9b::93.184.216.34', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
    assert.equal(isFallbackSafePublicIp(ip), true, `${ip} 是公网单播，必须放行`)
  }
  assert.equal(isFallbackSafePublicUrl('https://93.184.216.34/doc'), true)
  assert.equal(isFallbackSafePublicUrl('https://example.com/doc'), true)
  assert.equal(isFallbackSafePublicHost('www.example.com'), true)
  assert.equal(isFallbackSafePublicHost('example.com.'), true)
  // DNS 解析结果：任一私网/环回即阻断；空结果也阻断（无法证明公网）。
  assert.equal(isFallbackSafePublicUrl('https://example.com/doc', ['93.184.216.34']), true)
  assert.equal(isFallbackSafePublicUrl('https://example.com/doc', ['93.184.216.34', '127.0.0.1']), false)
  assert.equal(isFallbackSafePublicUrl('https://example.com/doc', []), false)
  assert.deepEqual(fallbackUrlCheck('http://127.0.0.1/'), {
    safe: false, hostname: '127.0.0.1', literal: true, reason: 'non_public_host',
  })
})

// Issue 4 / R4：200 OK 反爬/挑战页与空壳只 fail-loud（soft_blocked），绝不调用 API 绕过反爬。
test('detectBlockedShell：Turnstile/Cloudflare/空 HTML 壳 → soft_blocked；长文谈 Cloudflare 零误杀', () => {
  const challenge = { statusCode: 200, body: { kind: 'html' as const, content: '<html><head><title>Just a moment...</title></head><body>Checking your browser before accessing. Cloudflare Ray ID</body></html>' } }
  const detected = detectBlockedShell(challenge)
  assert.equal(detected.blocked, true)
  assert.equal(detected.kind, 'cloudflare-challenge')
  assert.match(softBlockedNotice(detected), /soft_blocked/)
  const turnstile = detectBlockedShell({ statusCode: 200, body: { kind: 'html', content: '<html><body><div class="cf-turnstile">Verify you are human</div></body></html>' } })
  assert.equal(turnstile.blocked, true)
  assert.equal(turnstile.kind, 'captcha-challenge')
  assert.equal(detectBlockedShell({ statusCode: 200, body: { kind: 'html', content: '<html><body></body></html>' } }).kind, 'empty-shell')
  const article = `Cloudflare Turnstile is discussed here. ${'This long technical article explains edge routing and cache invalidation in detail. '.repeat(30)}`
  assert.ok(article.length > 1500)
  assert.equal(detectBlockedShell({ statusCode: 200, body: { kind: 'text', content: article } }).blocked, false, '长篇技术文章不得误杀')
  assert.equal(detectBlockedShell({ statusCode: 404, body: { kind: 'text', content: 'Just a moment' } }).blocked, false)
  assert.equal(detectBlockedShell({ statusCode: 200, body: { kind: 'text', content: 'ok' } }).blocked, false, '正常短文本不得当空壳')
})

test('fetchWithFallback：200 挑战页命中 soft_blocked → 正文警示、apiCalled === 0（即使 fallbackOnStatus 含 200）', async () => {
  let apiCalled = 0
  const result = await fetchWithFallback(
    {
      now: () => 0,
      local: async () => ({
        url: 'https://example.com',
        statusCode: 200,
        body: { kind: 'html', content: '<html><title>Just a moment...</title><body>Checking your browser before accessing</body></html>' },
        truncated: false,
      }),
      api: async () => {
        apiCalled += 1
        return { url: 'https://example.com', statusCode: 200, body: { kind: 'text', content: 'bypassed' }, truncated: false }
      },
      deadline: (_signal, ms) => AbortSignal.timeout(ms),
      makeError: (message, code, cause) => Object.assign(new Error(message), { code, cause }),
    },
    { enabled: true, totalBudgetMs: 10_000, localTimeoutMs: 5_000, fallbackOnStatus: [200], apiKeyEnv: 'X' },
    { url: 'https://example.com' },
  )
  assert.equal(apiCalled, 0, '反爬/挑战页绝不调用 API 绕过')
  assert.match(result.body.content, /soft_blocked/)
  assert.match(result.body.content, /不会调用 DeepSeek Fetch API/)
})

test('fetchWithFallback：fallback 关闭时仍执行 200 挑战页 soft_blocked 检测（不因 disabled 绕过）', async () => {
  let apiCalled = 0
  const result = await fetchWithFallback(
    {
      now: () => 0,
      local: async () => ({
        url: 'https://example.com',
        statusCode: 200,
        body: { kind: 'html', content: '<html><title>Just a moment...</title><body>Checking your browser</body></html>' },
        truncated: false,
      }),
      api: async () => { apiCalled += 1; return undefined },
      deadline: (_signal, ms) => AbortSignal.timeout(ms),
      makeError: (message, code, cause) => Object.assign(new Error(message), { code, cause }),
    },
    { enabled: false, totalBudgetMs: 10_000, localTimeoutMs: 5_000, fallbackOnStatus: [500], apiKeyEnv: 'X' },
    { url: 'https://example.com' },
  )
  assert.equal(apiCalled, 0)
  assert.match(result.body.content, /soft_blocked/)
})

// 负例留证 2026-12-20：BUG-869——修复前 IPv6 黑名单漏 fec0::/10 / 2002:: 6to4 嵌 127/169.254 /
// Teredo；`localhost..` 只剥一个点后 includes('.') 放行；userinfo URL 放行；HTML soft_blocked 拼
// Markdown 后经 turndown 被转义/深度>512 整段吞掉。修复后这些全部 safe=false 或 body.kind=text。
test('BUG-869 fetch policy：IPv6 保留/6to4/双尾点/userinfo 不得外发；公网负控放行', () => {
  for (const ip of ['fec0::1', '2002:7f00:1::', '2002:a9fe:a9fe::1', '2001:0:4136:e378:8000:63bf:3fff:fdd2']) {
    assert.equal(isFallbackSafePublicIp(ip), false, `${ip} 不得外发`)
  }
  assert.equal(isFallbackSafePublicHost('localhost..'), false, '双尾点 localhost 必须被剥全部点后拒')
  assert.equal(isFallbackSafePublicHost('metadata.internal..'), false, '双尾点 .internal 域必须拒')
  assert.equal(isFallbackSafePublicHost('example.com..'), true, '正常公网域带尾点仍放行')

  const creds = fallbackUrlCheck('https://user:pass@example.com/')
  assert.equal(creds.safe, false, 'userinfo URL 不得外发')
  assert.equal(creds.reason, 'userinfo')
  assert.equal(fallbackUrlCheck('https://example.com/').safe, true, '正常公网 URL 负控')
  assert.equal(isFallbackSafePublicIp('2002:5db8:d822::1'), true, '6to4 嵌 93.184.216.34 公网地址仍放行')
  assert.equal(isFallbackSafePublicIp('2606:4700:4700::1111'), true, '正常公网 IPv6 负控')
})

test('BUG-869 soft_blocked HTML：不拼 Markdown，body 转 text 让警示不被 turndown 吞掉', async () => {
  let apiCalled = 0
  const deepHtml = `<html><head><title>Just a moment...</title></head><body>${'<div>'.repeat(600)}Checking your browser before accessing${'</div>'.repeat(600)}</body></html>`
  const result = await fetchWithFallback(
    {
      now: () => 0,
      local: async () => ({
        url: 'https://example.com', statusCode: 200,
        body: { kind: 'html', content: deepHtml }, truncated: false,
      }),
      api: async () => { apiCalled += 1; return undefined },
      deadline: (_signal, ms) => AbortSignal.timeout(ms),
      makeError: (message, code, cause) => Object.assign(new Error(message), { code, cause }),
    },
    { enabled: true, totalBudgetMs: 10_000, localTimeoutMs: 5_000, fallbackOnStatus: [200], apiKeyEnv: 'X' },
    { url: 'https://example.com' },
  )
  assert.equal(apiCalled, 0)
  assert.equal(result.body.kind, 'text', 'HTML soft_blocked 必须转 text，避免 turndown 深度/转义吞掉警示')
  assert.match(result.body.content, /soft_blocked/)
  assert.match(result.body.content, /不会调用 DeepSeek Fetch API/)
  assert.doesNotMatch(result.body.content, /<div>/, '转 text 应剥 HTML 标签，警示保持纯文本可见')
})

// 负例留证 2026-12-22：BUG-1016 — visibleTextOf 对重复未闭合 <script> 呈 O(N²) ReDoS；线性扫描须 <15ms。
test('BUG-1016 visibleTextOf：大量未闭合 <script> 线性耗时不阻塞主线程', async () => {
  const { visibleTextOf } = await import('../../../packages/deep-research-pack/src/fetch-fallback/policy.ts')
  const payload = '<script>'.repeat(12500) + 'hello'
  const start = performance.now()
  const out = visibleTextOf(payload)
  const elapsed = performance.now() - start
  assert.equal(out, '', '未闭合 <script> 后内容须剥除')
  assert.ok(elapsed < 25, `visibleTextOf 不得 O(N²) 阻塞（实测 ${elapsed.toFixed(1)}ms）`)
  assert.equal(visibleTextOf('<script>x</script>ok'), 'ok')
})

// 负例留证 2026-12-22：BUG-1017 — detectBlockedShell 不误杀正常技术文档短页，且识别未闭合 <script> 挑战页。
test('BUG-1017 detectBlockedShell：正常短文档不误杀，未闭合 <script> 挑战页不漏判', () => {
  const normal = detectBlockedShell({
    statusCode: 200,
    body: { kind: 'html', content: '<html><body><h1>How to handle CAPTCHA in testing</h1></body></html>' },
  })
  assert.equal(normal.blocked, false, '正常短文档提及 CAPTCHA 不得误杀')

  const bypassed = detectBlockedShell({
    statusCode: 200,
    body: { kind: 'html', content: `<html><body>Just a moment<script>${'a'.repeat(900)}</body></html>` },
  })
  assert.equal(bypassed.blocked, true, 'Just a moment + 未闭合 <script> 仍须识别为挑战页')
})

// 负例留证 2026-12-22：BUG-1018 — IPv6 ORCHID/discard 段按 /28 掩码拦截 2001:11::1 / 2001:21::1。
test('BUG-1018 isFallbackSafePublicIp：拦截 2001:11::1 / 2001:21::1（/28 掩码）', () => {
  assert.equal(isFallbackSafePublicIp('2001:11::1'), false)
  assert.equal(isFallbackSafePublicIp('2001:21::1'), false)
  assert.equal(isFallbackSafePublicIp('2606:4700:4700::1111'), true)
})

// 负例留证 2026-12-23：BUG-1094 — 导出辅助函数 isFallbackSafePublicHost 必须拒绝非规范 IPv4 字面量。
test('BUG-1094 isFallbackSafePublicHost：拒绝八进制/短格式/十六进制 IPv4 字面量', () => {
  for (const host of ['0177.0.0.1', '127.1', '0x7f.0.0.1', '2130706433', '0177.1']) {
    assert.equal(isFallbackSafePublicHost(host), false, `非规范 IPv4 ${host} 必须拒绝`)
  }
  assert.equal(isFallbackSafePublicHost('example.com'), true)
})

// 负例留证 2026-12-23：BUG-1133 — resolveCredential 必须执行 trim 与拒绝 CRLF/控制字符。
test('BUG-1133 resolveCredential：拒绝纯空白与含 CRLF 控制字符凭据', async () => {
  const { resolveCredential } = await import('../../../packages/deep-research-pack/src/fetch-fallback/credentials.ts')
  assert.equal(await resolveCredential(undefined, { K: '   ' }, 'K'), undefined, '纯空白凭据必须判不可用')
  assert.equal(await resolveCredential(undefined, { K: 'sk-abc\r\nX-Inject: 1' }, 'K'), undefined, '含 CRLF 凭据必须判不可用')
  assert.equal(await resolveCredential(undefined, { K: '  sk-valid  ' }, 'K'), 'sk-valid', '合法前后空白凭据应 trim')
})
