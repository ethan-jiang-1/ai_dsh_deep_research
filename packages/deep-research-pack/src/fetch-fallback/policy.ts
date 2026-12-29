/**
 * policy.ts —— 本地抓取 → DeepSeek Fetch API 回退的**纯判据**（D31）。
 *
 * 零运行时依赖：包外 keyless 回归直接 import 本文件；
 * 决策流在 ./orchestrate.ts（依赖注入，同样 keyless 可测），vendor 接线只在 ./index.ts。
 *
 * 判据边界（为什么这样切）：
 * - 回退只救"本地取不到页面"的失败（超时 / 过大 / 不支持的类型 / 跨源重定向 / 传输错误）；
 * - **绝不**回退本地安全策略的拒绝（非公网地址、非法 URL）——那会把内网 URL 送给第三方；
 * - **绝不**回退调用方取消（WEB_ABORTED）——用户/工具已经不要了，再发一次是浪费与违背意图。
 */

/** 本包注册的 fetch provider id；bundle 的 `web.fetchProvider` 必须与它一致（单测对账）。 */
export const PROVIDER_ID = 'deepseek-fallback-fetch'

/** 安全策略与取消：任何情况下都不回退（穷尽黑名单，其余本地取回失败均允许回退；BUG-833）。 */
export const NEVER_FALLBACK_ERROR_CODES: ReadonlySet<string> = new Set([
  'WEB_ABORTED',
  'WEB_BLOCKED_URL',
  'WEB_INVALID_URL',
])

/** 从任意错误里取稳定的机器码（HarnessError/WebError 都有 `code`）。 */
export function errorCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const code: unknown = Reflect.get(error, 'code')
  return typeof code === 'string' && code.length > 0 ? code : undefined
}

/**
 * 本地抛错后是否该试回退（开集语义，BUG-833）：
 * 仅安全策略拒绝与调用方取消（`NEVER_FALLBACK_ERROR_CODES`）绝不回退；其余结构化/非结构化
 * 本地取回失败（含 0.3.0 `WEB_FETCH_*` 运输拆分码）均允许尝试 API 回退。
 * @param code - 本地失败码；undefined = 非结构化错误（未知传输失败），按可回退处理。
 */
export function fallbackForError(code: string | undefined): boolean {
  if (code === undefined) return true
  return !NEVER_FALLBACK_ERROR_CODES.has(code)
}

/** 本地 2xx 以外的结果里，哪些状态码值得换路径再取一次（默认只救 5xx）。 */
export function fallbackStatusMatches(status: number, configured: readonly number[]): boolean {
  return configured.includes(status)
}

/**
 * 两腿的**初始**预算切分（规划语义）：本地腿最多占 localTimeoutMs，剩余留给 API 腿。
 * 只在本地腿开始前调用；本地腿跑过之后改用 `remainingAfterLocal`（BUG-419：把「已耗时」
 * 塞进本函数会让 API 腿被重复扣一次 localTimeout——本地越慢，回退预算越少）。
 */
export function legBudget(totalMs: number, localTimeoutMs: number): { local: number; fallback: number } {
  const local = Math.max(1, Math.min(localTimeoutMs, totalMs))
  return { local, fallback: Math.max(0, totalMs - local) }
}

/**
 * 本地腿结束后、API 腿可用的预算：**总预算 − 已耗时**（已消耗只扣一次）。
 * @param totalMs - 两腿共享的总预算。
 * @param elapsedMs - 从开始到本地腿结束的墙钟耗时。
 * @returns 剩余预算（≥0；超支为 0）。
 */
export function remainingAfterLocal(totalMs: number, elapsedMs: number): number {
  return Math.max(0, totalMs - Math.max(0, elapsedMs))
}

/**
 * 回退成功时给正文加的一行来源标记——模型必须知道这段内容不是本地取的：
 * 状态码恒为 200、最终 URL 不可见、转义风格也不同。
 */
export function fallbackNotice(detail: string): string {
  return `> 回退：本地抓取失败（${detail}），以下内容经 DeepSeek Fetch API 取得。\n\n`
}

/** 反爬/挑战页或空壳的检测结果（只用于 200 OK 本地结果；绝不触发 API 绕过）。 */
export interface BlockedShellDetection {
  readonly blocked: boolean
  readonly kind: 'cloudflare-challenge' | 'captcha-challenge' | 'empty-shell' | null
  readonly detail: string
}

/** 本地 200 响应的最小结构（与 orchestrate FetchOutcome 同形）。 */
export interface ShellOutcome {
  readonly statusCode: number
  readonly body: { readonly kind: string; readonly content: string }
}

/** 线性单遍剥除 `<script>`/`<style>` 块（未闭合标签截断至末尾，防 O(N²) ReDoS，BUG-1016）。 */
function stripHtmlElement(content: string, tag: string): string {
  const lower = content.toLowerCase()
  const openNeedle = `<${tag}`
  const closeNeedle = `</${tag}`
  let out = ''
  let pos = 0
  while (pos < content.length) {
    const start = lower.indexOf(openNeedle, pos)
    if (start === -1) {
      out += content.slice(pos)
      break
    }
    const nextCh = lower[start + openNeedle.length]
    if (nextCh !== undefined && /[a-z0-9_-]/.test(nextCh)) {
      out += content.slice(pos, start + openNeedle.length)
      pos = start + openNeedle.length
      continue
    }
    out += content.slice(pos, start) + ' '
    const tagEnd = lower.indexOf('>', start + openNeedle.length)
    if (tagEnd === -1) break
    const closeStart = lower.indexOf(closeNeedle, tagEnd + 1)
    if (closeStart === -1) break
    const closeEnd = lower.indexOf('>', closeStart + closeNeedle.length)
    if (closeEnd === -1) break
    pos = closeEnd + 1
  }
  return out
}

function stripTagsLinear(content: string): string {
  // BUG-1169：线性扫描剥离 `<...>` 标签，消除 `/<[^>]+>/g` 在大量未闭合 `<` 上的 O(N²)。
  let out = ''
  let i = 0
  while (i < content.length) {
    const open = content.indexOf('<', i)
    if (open === -1) { out += content.slice(i); break }
    out += content.slice(i, open)
    const close = content.indexOf('>', open + 1)
    if (close === -1) { out += content.slice(open); break }
    out += ' '
    i = close + 1
  }
  return out
}

export function visibleTextOf(content: string): string {
  const stripped = stripHtmlElement(stripHtmlElement(content, 'script'), 'style')
  return stripTagsLinear(stripped)
    .replace(/&(?:nbsp|#160);/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 识别 200 OK 的 Cloudflare/CAPTCHA 挑战页与 HTML 空壳；长文正文即使提到 Cloudflare 也不误杀。
 * @param outcome 本地抓取结果（只看 200 OK）。
 * @returns 检测结果；非 200 或正常正文 blocked=false。
 */
export function detectBlockedShell(outcome: ShellOutcome): BlockedShellDetection {
  if (outcome.statusCode !== 200) return { blocked: false, kind: null, detail: `HTTP ${outcome.statusCode}` }
  const content = outcome.body.content
  const visible = visibleTextOf(content)
  const lower = content.toLowerCase()
  // 结构化挑战特征（避免正常短技术文档因提及 captcha/ray id 被误杀，BUG-1017）
  const cloudflareStrong = /cf-browser-verification|cf-challenge|challenge-platform|__cf_chl/i.test(lower)
  const cloudflareVisible = /just a moment|checking your browser|attention required/i.test(visible)
  const captchaVisible = /turnstile|verify you are human|press and hold|i['’]m not a robot|are you a robot/i.test(visible)
  if (visible.length < 800) {
    if (cloudflareStrong || cloudflareVisible) return { blocked: true, kind: 'cloudflare-challenge', detail: 'Cloudflare challenge page under HTTP 200' }
    if (captchaVisible) return { blocked: true, kind: 'captcha-challenge', detail: 'CAPTCHA/Turnstile challenge page under HTTP 200' }
  }
  if (outcome.body.kind === 'html' && visible.length === 0) {
    return { blocked: true, kind: 'empty-shell', detail: 'HTTP 200 HTML shell has no visible text' }
  }
  return { blocked: false, kind: null, detail: 'not a blocked shell' }
}

/**
 * 命中 `detectBlockedShell` 时给正文前注入的 fail-loud 警示（不调用 API、不绕过反爬/验证码）。
 * @param detection detectBlockedShell 的结果。
 * @returns 模型可见的 soft_blocked 说明。
 */
export function softBlockedNotice(detection: BlockedShellDetection): string {
  const detail = detection.kind === null
    ? detection.detail
    : `${detection.kind}: ${detection.detail}`
  return `> soft_blocked：本地返回 200 OK 但内容疑似反爬/挑战页或空壳（${detail}）。本插件不会调用 DeepSeek Fetch API 或第三方服务绕过反爬/验证码；请改从官方来源或授权渠道获取。

`
}

/** BUG-869：HTML 里的 soft_blocked 不能拼 Markdown 引用（turndown 会转义；深度 >512 时会整段
 *  被 `[HTML content omitted]` 吞掉）。调用方对 HTML 返回 body.kind='text' 并拼接本函数，
 *  让说明作为纯文本必然送达模型。 */
export function softBlockedHtmlBody(detection: BlockedShellDetection, html: string): string {
  return softBlockedNotice(detection) + '\n\n' + visibleTextOf(html)
}

/** IPv4 点分十进制解析（拒绝前导零/越界/非数字）。 */
function parseIpv4(raw: string): readonly [number, number, number, number] | null {
  const parts = raw.split('.')
  if (parts.length !== 4) return null
  const octets: number[] = []
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null
    const value = Number(part)
    if (value < 0 || value > 255) return null
    octets.push(value)
  }
  return [octets[0] ?? 0, octets[1] ?? 0, octets[2] ?? 0, octets[3] ?? 0]
}

/** 公网 IPv4：拒 unspecified/私网/环回/链路本地/CGNAT/保留/组播/TEST-NET。 */
function ipv4IsPublic([a, b, c]: readonly [number, number, number, number]): boolean {
  if (a === 0 || a === 10 || a === 127) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 0 && c === 0) return false
  if (a === 192 && b === 0 && c === 2) return false
  if (a === 192 && b === 168) return false
  if (a === 198 && (b === 18 || b === 19)) return false
  if (a === 198 && b === 51 && c === 100) return false
  if (a === 203 && b === 0 && c === 113) return false
  if (a >= 224) return false
  return true
}

/** IPv6 展开为 8 个 16-bit 组（支持 `::`、IPv4 尾段与 zone 后缀）；非法返回 null。 */
function parseIpv6(raw: string): readonly number[] | null {
  let text = raw.toLowerCase()
  const zoneAt = text.indexOf('%')
  if (zoneAt >= 0) text = text.slice(0, zoneAt)
  const lastColon = text.lastIndexOf(':')
  if (lastColon >= 0 && text.includes('.')) {
    const v4 = parseIpv4(text.slice(lastColon + 1))
    if (v4 === null) return null
    text = `${text.slice(0, lastColon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`
  }
  const halves = text.split('::')
  if (halves.length > 2) return null
  const parseSide = (side: string): number[] | null => {
    if (side === '') return []
    const out: number[] = []
    for (const part of side.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null
      out.push(Number.parseInt(part, 16))
    }
    return out
  }
  const left = parseSide(halves[0] ?? '')
  const right = halves.length === 2 ? parseSide(halves[1] ?? '') : []
  if (left === null || right === null) return null
  if (halves.length === 1) return left.length === 8 ? left : null
  const missing = 8 - left.length - right.length
  if (missing < 1) return null
  return [...left, ...Array<number>(missing).fill(0), ...right]
}

/** 公网 IPv6：拒 unspecified/loopback/ULA/link-local/multicast/IPv4-mapped 私网/NAT64 私网。 */
function ipv6IsPublic(groups: readonly number[]): boolean {
  if (groups.every(group => group === 0)) return false
  if (groups.slice(0, 7).every(group => group === 0) && groups[7] === 1) return false
  const first = groups[0] ?? 0
  const second = groups[1] ?? 0
  if ((first & 0xfe00) === 0xfc00) return false
  if ((first & 0xffc0) === 0xfe80) return false
  if ((first & 0xff00) === 0xff00) return false
  // 文档/基准/ORCHID/ORCHIDv2(/28)/段路由/丢弃前缀：非公网单播，不得外发（BUG-1018）。
  if (
    first === 0x2001
    && (second === 0x0db8 || second === 0x0002 || (second & 0xfff0) === 0x0010 || (second & 0xfff0) === 0x0020)
  ) return false
  // BUG-869：保留/过渡段不是公网单播：fec0::/10 站点本地、2001:0::/32 Teredo、2002::/16 6to4
  // （6to4 内嵌 IPv4 必须按普通 IPv4 公网判，内嵌 127/169.254 不得外发）。
  if ((first & 0xffc0) === 0xfec0) return false
  if (first === 0x2001 && second === 0x0000) return false
  if (first === 0x2002) {
    const hi = groups[1] ?? 0
    const lo = groups[2] ?? 0
    return ipv4IsPublic([hi >> 8, hi & 0xff, lo >> 8, lo & 0xff])
  }
  if ((first & 0xfff0) === 0x3ff0) return false
  if (first === 0x5f00) return false
  if (first === 0x0100 && second === 0 && (groups[2] ?? 0) === 0 && (groups[3] ?? 0) === 0) return false
  if (first === 0x0064 && second === 0xff9b && (groups[2] ?? 0) === 0x0001) return false
  // IPv4-translated `::ffff:0:0/96`（不是 IPv4-mapped）：整段拒绝，避免 127/169.254 等被漏判。
  if (groups.slice(0, 4).every(group => group === 0) && (groups[4] ?? 0) === 0xffff && (groups[5] ?? 0) === 0) return false
  const embedded = (high: number, low: number): readonly [number, number, number, number] => [
    high >> 8, high & 0xff, low >> 8, low & 0xff,
  ]
  const mapped = groups.slice(0, 5).every(group => group === 0) && groups[5] === 0xffff
  const low = groups[6] ?? 0
  const high = groups[7] ?? 0
  if (mapped) return ipv4IsPublic(embedded(low, high))
  const nat64 = groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every(group => group === 0)
  if (nat64) return ipv4IsPublic(embedded(low, high))
  // `::/96` 的 IPv4-compatible 形态不是当前公网单播地址；一并拒绝。
  if (groups.slice(0, 6).every(group => group === 0)) return false
  return true
}

/** 单个 IP 字面量是否属于可外发的公网地址（IPv4/IPv6；IPv4-mapped 沿 IPv4 规则）。 */
export function isFallbackSafePublicIp(raw: string): boolean {
  const ip = raw.trim().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  const v4 = parseIpv4(ip)
  if (v4 !== null) return ipv4IsPublic(v4)
  const v6 = parseIpv6(ip)
  if (v6 !== null) return ipv6IsPublic(v6)
  return false
}

/** 非公网主机后缀：单标签主机名与这些后缀一律不送给第三方 API。 */
const NEVER_PUBLIC_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.home', '.lan', '.arpa'] as const

/** 主机名是否可外发：IP 字面量按地址段判；域名拒绝 localhost/单标签/内网后缀。 */
export function isFallbackSafePublicHost(raw: string): boolean {
  // BUG-869：DNS 的全限定名末尾可带任意个点（example.com..），只剥一个会被当作普通域名放行。
  const host = raw.trim().toLowerCase().replace(/\.+$/, '')
  if (host === '') return false
  const bare = host.replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  if (parseIpv4(bare) !== null || parseIpv6(bare) !== null) return isFallbackSafePublicIp(bare)
  // BUG-1094：拦截八进制/十六进制/短格式/纯十进制等非规范 IPv4 字面量（经 WHATWG URL 归一化后再判）。
  if (/^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+)){0,3}$/i.test(bare)) {
    try {
      const normalizedHost = new URL(`http://${bare}/`).hostname
      if (parseIpv4(normalizedHost) !== null) return isFallbackSafePublicIp(normalizedHost)
    } catch {
      return false
    }
    return false
  }
  if (host === 'localhost') return false
  if (NEVER_PUBLIC_HOST_SUFFIXES.some(suffix => host.endsWith(suffix))) return false
  // 单标签内网主机（如 `intranet` / `metadata` / `nas`）没有可验证的公共后缀。
  return host.includes('.')
}

export interface FallbackUrlCheck {
  readonly safe: boolean
  readonly hostname: string | null
  readonly literal: boolean
  readonly reason?: 'invalid_url' | 'scheme' | 'userinfo' | 'non_public_host'
}

/** URL 级判定（不做 DNS；`orchestrate` 负责把 hostname 解析后交给 `isFallbackSafePublicIp`）。 */
export function fallbackUrlCheck(rawUrl: string): FallbackUrlCheck {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return { safe: false, hostname: null, literal: false, reason: 'invalid_url' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, hostname: null, literal: false, reason: 'scheme' }
  }
  const bare = parsed.hostname.replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  const literal = parseIpv4(bare) !== null || parseIpv6(bare) !== null
  // BUG-869：userinfo（user:pass@host）不得混进外发 URL——第三方 API 会按它自己的凭据语义解析
  // host，别让本机凭据/伪造权威在 URL 里偷渡；一律拒。
  if (parsed.username !== '' || parsed.password !== '') {
    return { safe: false, hostname: bare, literal, reason: 'userinfo' }
  }
  if (!isFallbackSafePublicHost(parsed.hostname)) {
    return { safe: false, hostname: bare, literal: parseIpv4(bare) !== null || parseIpv6(bare) !== null, reason: 'non_public_host' }
  }
  return { safe: true, hostname: bare, literal }
}

/** 纯判定：URL 与（可选）已解析 IP 全部公网才可外发。hostname 为域名且未给解析结果时只做主机名判定。 */
export function isFallbackSafePublicUrl(rawUrl: string, resolvedIps?: readonly string[]): boolean {
  const check = fallbackUrlCheck(rawUrl)
  if (!check.safe) return false
  if (check.literal) return true
  if (resolvedIps === undefined) return true
  return resolvedIps.length > 0 && resolvedIps.every(ip => isFallbackSafePublicIp(ip))
}
