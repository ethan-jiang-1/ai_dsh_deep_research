/**
 * orchestrate.ts —— 抓取回退的**两腿编排**（D31）：本地 → API 的决策流，依赖全注入。
 *
 * 零 vendor 运行时依赖：provider 实例、凭据解析、时钟、deadline、错误构造都由
 * `抓取回退入口` 注入；包外 keyless 回归
 * 用假腿覆盖"什么情况回退 / 什么情况绝不回退 / 两腿失败怎么报"。
 */

import { errorDetailOf } from '../../lib/shared/error-detail.ts'
import {
  NEVER_FALLBACK_ERROR_CODES, detectBlockedShell, errorCodeOf, fallbackForError, fallbackNotice, fallbackStatusMatches,
  fallbackUrlCheck, isFallbackSafePublicIp, legBudget, remainingAfterLocal, softBlockedHtmlBody, softBlockedNotice,
} from './rules.ts'

/** Structural subset of `WebFetchResult` the orchestration needs (no vendor import). */
export interface FetchOutcome {
  readonly url: string
  readonly statusCode: number
  readonly body: { readonly kind: 'html' | 'text'; readonly content: string }
  readonly truncated: boolean
}

/** One fetch request; only `url` is read. */
export interface FetchRequest {
  readonly url: string
}

/** The knobs this module reads; the provider's config supplies them. */
export interface FallbackSettings {
  readonly enabled: boolean
  readonly localTimeoutMs: number
  readonly totalBudgetMs: number
  readonly fallbackOnStatus: readonly number[]
  readonly apiKeyEnv: string
}

/** Optional native logger sink (injected from `ctx.logger`; absent in minimal tests). */
export interface FallbackLogger {
  info?(message: string): void
  warn?(message: string): void
}

/** Everything the flow needs from the outside world. */
export interface FallbackDeps {
  /** Local anonymous retrieval leg. */
  local(request: FetchRequest, signal?: AbortSignal): Promise<FetchOutcome>
  /**
   * DeepSeek Fetch API leg. Returns `undefined` when no credential is configured
   * (the flow then reports `fallback unavailable` instead of attempting a call).
   */
  api(request: FetchRequest, signal: AbortSignal, budgetMs: number, detail: string): Promise<FetchOutcome | undefined>
  /** One caller signal + one deadline, combined. */
  deadline(signal: AbortSignal | undefined, ms: number): AbortSignal
  /** Construct a machine-routable error (index injects the vendor `WebError`). */
  makeError(message: string, code: string, cause?: unknown): Error
  /** Monotonic clock (ms); `Date.now` in production. */
  now(): number
  /** Optional DNS resolver for the fallback target (production injects `dns.lookup`; absent = hostname-only). */
  resolveHost?(hostname: string): Promise<readonly string[]>
  /** Optional host logger for native runtime tracing (`ctx.logger`). */
  readonly log?: FallbackLogger
}

/** Strip query string, fragment, and userinfo from a URL before writing runtime traces. */
export function sanitizeUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return 'invalid-url'
  }
}

function emitTrace(
  log: FallbackLogger | undefined,
  level: 'info' | 'warn',
  event: string,
  fields: Record<string, string | number | boolean | undefined>,
): void {
  if (log === undefined) return
  const pairs = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${String(value)}`)
  const line = `[deep-research:fetch-fallback] event=${event}${pairs.length > 0 ? ` ${pairs.join(' ')}` : ''}`
  if (level === 'warn') log.warn?.(line)
  else log.info?.(line)
}

/** Resolve one caller signal and one wall-clock deadline into a single abort signal. */
export function withDeadline(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(Math.max(1, Math.floor(ms)))
  return signal === undefined ? timeout : AbortSignal.any([signal, timeout])
}

/** 外部 API 外发前的显式安全边界：URL 主机名 + 解析后全部 IP 必须公网。
 *  上游 `HttpFetchProvider` 明确允许访问内网/本机，**不能**把拦截义务假手于它（BUG-794）。 */
async function fallbackTargetIsSafe(deps: FallbackDeps, request: FetchRequest, signal?: AbortSignal): Promise<boolean> {
  const check = fallbackUrlCheck(request.url)
  if (!check.safe || check.hostname === null) return false
  if (check.literal) return true
  if (deps.resolveHost === undefined) return true
  if (signal?.aborted) return false
  let onAbort: (() => void) | undefined
  try {
    const dnsPromise = deps.resolveHost(check.hostname)
    const ips = signal === undefined
      ? await dnsPromise
      : await Promise.race([
        dnsPromise,
        new Promise<never>((_resolve, reject) => {
          onAbort = () => { reject(new DOMException('DNS lookup aborted', 'AbortError')) }
          signal.addEventListener('abort', onAbort, { once: true })
        }),
      ])
    return ips.length > 0 && ips.every(ip => isFallbackSafePublicIp(ip))
  } catch {
    return false
  } finally {
    if (onAbort !== undefined && signal !== undefined) {
      signal.removeEventListener('abort', onAbort)
    }
  }
}

/** Human/model-readable detail for one local failure, bounded to a phrase. */
export function describeFailure(error: unknown): string {
  const code = errorCodeOf(error)
  const message = errorDetailOf(error)
  const detail = message.length > 160 ? `${message.slice(0, 157)}…` : message
  return code === undefined ? detail : `${code}: ${detail}`
}

function isAbortLikeCode(code: string | undefined): boolean {
  return code === undefined || code === 'WEB_ABORTED' || code === 'TimeoutError'
}

function errorStatusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const statusCode: unknown = Reflect.get(error, 'statusCode')
  const status: unknown = Reflect.get(error, 'status')
  const raw = typeof statusCode === 'number' ? statusCode : status
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 100 && raw < 600 ? raw : undefined
}

function classifyApiError(
  deps: FallbackDeps,
  apiError: unknown,
  apiSignal: AbortSignal,
  callerAborted: boolean,
  remaining: number,
): { readonly apiCode: string; readonly normalizedApiError: unknown } {
  const rawApiCode = errorCodeOf(apiError)
  const apiTimedOut = !callerAborted && apiSignal.aborted && isAbortLikeCode(rawApiCode)
  const apiCode = apiTimedOut
    ? 'WEB_FETCH_TIMEOUT'
    : (rawApiCode ?? (callerAborted ? 'WEB_ABORTED' : 'WEB_PROVIDER_ERROR'))
  const normalizedApiError = apiTimedOut
    ? deps.makeError(`DeepSeek Fetch API timed out after ${remaining}ms`, 'WEB_FETCH_TIMEOUT', apiError)
    : apiError
  return { apiCode, normalizedApiError }
}

/** 200 OK 反爬/挑战页或空壳 → 只写 soft_blocked 警示；未命中返回 null（不调用 API、不绕过反爬）。 */
function softBlockedOutcome(deps: FallbackDeps, safeUrl: string, localOutcome: FetchOutcome): FetchOutcome | null {
  const blockedShell = detectBlockedShell(localOutcome)
  if (!blockedShell.blocked) return null
  emitTrace(deps.log, 'warn', 'soft_blocked', {
    url: safeUrl, localStatus: localOutcome.statusCode, reason: blockedShell.kind ?? 'unknown',
  })
  if (localOutcome.body.kind === 'html') {
    // Don't prepend Markdown to HTML: it gets escaped by turndown or swallowed with the whole
    // deep document (`[HTML content omitted]`). Flatten to text so the notice always reaches the model.
    return {
      ...localOutcome,
      body: { kind: 'text', content: softBlockedHtmlBody(blockedShell, localOutcome.body.content) },
    }
  }
  return {
    ...localOutcome,
    body: { ...localOutcome.body, content: softBlockedNotice(blockedShell) + localOutcome.body.content },
  }
}

/**
 * Run one fetch with the local-first fallback policy.
 * @param deps - injected legs, clock, deadline, and error factory.
 * @param settings - budgets and the status codes worth rescuing.
 * @param request - the fetch request.
 * @param signal - the caller's cancellation signal.
 * @returns the local outcome, or the rescued API outcome with a provenance notice.
 */
export async function fetchWithFallback(
  deps: FallbackDeps, settings: FallbackSettings, request: FetchRequest, signal?: AbortSignal,
): Promise<FetchOutcome> {
  if (!settings.enabled) {
    const localOutcome = await deps.local(request, signal)
    return softBlockedOutcome(deps, sanitizeUrlForLog(request.url), localOutcome) ?? localOutcome
  }

  const callerAborted = (): boolean => signal !== undefined && signal.aborted
  const startedAt = deps.now()
  const safeUrl = sanitizeUrlForLog(request.url)
  const budget = legBudget(settings.totalBudgetMs, settings.localTimeoutMs)

  let localOutcome: FetchOutcome
  const localSignal = deps.deadline(signal, budget.local)
  try {
    localOutcome = await deps.local(request, localSignal)
  } catch (localError) {
    const localMs = Math.max(0, deps.now() - startedAt)
    const rawCode = errorCodeOf(localError)
    if (callerAborted()) {
      emitTrace(deps.log, 'warn', 'local_aborted', { url: safeUrl, localCode: rawCode ?? 'WEB_ABORTED', localMs })
      throw localError
    }
    // Outer leg deadline fires before the underlying provider's internal timer; providers classify
    // an already-aborted outer signal as WEB_ABORTED, so distinguish leg timeout from caller cancel here.
    const localTimedOut = localSignal.aborted && isAbortLikeCode(rawCode)
    const code = localTimedOut ? 'WEB_FETCH_TIMEOUT' : rawCode
    const normalizedLocalError = localTimedOut
      ? deps.makeError(`web fetch timed out for ${request.url} after ${budget.local}ms`, 'WEB_FETCH_TIMEOUT', localError)
      : localError
    const localStatus = errorStatusOf(localError)
    const canRescue = (code === undefined || !NEVER_FALLBACK_ERROR_CODES.has(code))
      && (fallbackForError(code) || (localStatus !== undefined && fallbackStatusMatches(localStatus, settings.fallbackOnStatus)))
    if (!canRescue) {
      emitTrace(deps.log, 'warn', 'fallback_skipped', { reason: 'policy', url: safeUrl, localCode: code ?? 'UNKNOWN', localMs })
      throw normalizedLocalError
    }
    const remaining = remainingAfterLocal(settings.totalBudgetMs, localMs)
    if (remaining <= 0) {
      emitTrace(deps.log, 'warn', 'fallback_skipped', { reason: 'budget_exhausted', url: safeUrl, localCode: code ?? 'UNKNOWN', localMs, totalBudgetMs: settings.totalBudgetMs })
      throw normalizedLocalError
    }

    const apiSignal = deps.deadline(signal, remaining)
    if (!(await fallbackTargetIsSafe(deps, request, apiSignal))) {
      emitTrace(deps.log, 'warn', 'fallback_skipped', {
        reason: 'non_public_url', url: safeUrl, localCode: code ?? 'UNKNOWN', localMs,
      })
      throw normalizedLocalError
    }
    const detail = describeFailure(normalizedLocalError)
    let rescued: FetchOutcome | undefined
    try {
      rescued = await deps.api(request, apiSignal, remaining, detail)
    } catch (apiError) {
      const totalMs = Math.max(0, deps.now() - startedAt)
      const aborted = callerAborted()
      const { apiCode, normalizedApiError } = classifyApiError(deps, apiError, apiSignal, aborted, remaining)
      emitTrace(deps.log, 'warn', 'fallback_fail', { url: safeUrl, localCode: code ?? 'UNKNOWN', apiCode, localMs, totalMs, aborted })
      if (aborted) {
        throw errorCodeOf(apiError) === 'WEB_ABORTED'
          ? apiError
          : deps.makeError(`web fetch aborted for ${request.url}`, 'WEB_ABORTED', apiError)
      }
      throw deps.makeError(
        `web fetch failed for ${request.url}: local retrieval failed (${detail}); `
        + `DeepSeek Fetch API fallback also failed (${describeFailure(normalizedApiError)})`,
        code ?? 'WEB_PROVIDER_ERROR',
        apiError,
      )
    }
    const totalMs = Math.max(0, deps.now() - startedAt)
    if (rescued !== undefined) {
      emitTrace(deps.log, 'info', 'fallback_ok', { url: safeUrl, localCode: code ?? 'UNKNOWN', localMs, totalMs })
      return markRescued(rescued, detail)
    }
    emitTrace(deps.log, 'warn', 'fallback_unavailable', { url: safeUrl, localCode: code ?? 'UNKNOWN', apiKeyEnv: settings.apiKeyEnv, localMs })
    throw deps.makeError(
      `${detail} [DeepSeek fetch fallback unavailable: ${settings.apiKeyEnv} is not configured]`,
      code ?? 'WEB_PROVIDER_ERROR',
      normalizedLocalError,
    )
  }

  // 200 OK 反爬/挑战页或空壳：只 fail-loud 标记 soft_blocked，绝不调用 API 绕过反爬。
  const blockedOutcome = softBlockedOutcome(deps, safeUrl, localOutcome)
  if (blockedOutcome !== null) return blockedOutcome

  // A returned response exists; only configured server statuses buy one rescue.
  if (!fallbackStatusMatches(localOutcome.statusCode, settings.fallbackOnStatus)) return localOutcome
  const localMs = Math.max(0, deps.now() - startedAt)
  const remaining = remainingAfterLocal(settings.totalBudgetMs, localMs)
  if (remaining <= 0) {
    emitTrace(deps.log, 'warn', 'fallback_skipped', { reason: 'budget_exhausted', url: safeUrl, localStatus: localOutcome.statusCode, localMs, totalBudgetMs: settings.totalBudgetMs })
    return localOutcome
  }
  const apiSignal = deps.deadline(signal, remaining)
  // BUG-1170：若本地请求发生重定向，必须同时校验重定向终址 `localOutcome.url` 的 SSRF 安全性。
  if (!(await fallbackTargetIsSafe(deps, request, apiSignal))
    || (localOutcome.url !== request.url && !(await fallbackTargetIsSafe(deps, { ...request, url: localOutcome.url }, apiSignal)))) {
    emitTrace(deps.log, 'warn', 'fallback_skipped', {
      reason: 'non_public_url', url: safeUrl, localStatus: localOutcome.statusCode, localMs,
    })
    return localOutcome
  }
  try {
    const rescued = await deps.api(request, apiSignal, remaining, `HTTP ${localOutcome.statusCode}`)
    const totalMs = Math.max(0, deps.now() - startedAt)
    if (rescued === undefined) {
      emitTrace(deps.log, 'warn', 'fallback_unavailable', { url: safeUrl, localStatus: localOutcome.statusCode, apiKeyEnv: settings.apiKeyEnv, localMs })
      return localOutcome
    }
    emitTrace(deps.log, 'info', 'fallback_ok', { url: safeUrl, localStatus: localOutcome.statusCode, localMs, totalMs })
    return markRescued(rescued, `HTTP ${localOutcome.statusCode}`)
  } catch (apiError) {
    const totalMs = Math.max(0, deps.now() - startedAt)
    const aborted = callerAborted()
    const { apiCode, normalizedApiError } = classifyApiError(deps, apiError, apiSignal, aborted, remaining)
    emitTrace(deps.log, 'warn', 'fallback_fail', { url: safeUrl, localStatus: localOutcome.statusCode, apiCode, localMs, totalMs, aborted })
    if (aborted) throw deps.makeError(`web fetch aborted for ${request.url}`, 'WEB_ABORTED', apiError)
    throw deps.makeError(
      `web fetch failed for ${request.url}: local retrieval failed (HTTP ${localOutcome.statusCode}); `
      + `DeepSeek Fetch API fallback also failed (${describeFailure(normalizedApiError)})`,
      apiCode,
      apiError,
    )
  }
}

/** Prepend the provenance notice to a rescued text body (status/URL stay the API's). */
export function markRescued(outcome: FetchOutcome, detail: string): FetchOutcome {
  return outcome.body.kind === 'text'
    ? { ...outcome, body: { kind: 'text', content: fallbackNotice(detail) + outcome.body.content } }
    : outcome
}
