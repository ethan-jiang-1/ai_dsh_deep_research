/**
 * index.ts —— 抓取回退 provider 的宿主接线（D31）：注册 `deepseek-fallback-fetch`，把
 * 本地 `web-fetch-http` 与 DeepSeek Fetch API 两腿交给 `orchestrate.ts` 的决策流。
 *
 * 为什么是 provider 而不是配置：`ctx.web` 是单 provider 语义，vendor 明文拒绝隐藏的
 * 优先级链（见维护者接缝记录，不随包）；要让"本地失败 →
 * API"成为产品行为，只能注册一个**自己的** fetch provider（本包 host 半的第二处代码面，
 * 边界与理由 = D31）。
 *
 * 行为边界（全部显式，不做静默降级；判据在 policy.ts，编排在 orchestrate.ts）：
 * - 本地失败码若属安全策略（非公网地址/非法 URL）或调用方取消 → **不**回退，原样抛出；
 * - API 回退成功时正文前加一行来源标记（状态码恒 200、最终 URL 不可见）；
 * - 没有 `DEEPSEEK_API_KEY`（且 credentials 服务里没有该 ref）→ 不回退，原错误附一行
 *   "fallback unavailable" 说明——不假装救过；
 * - 两腿共用 `totalBudgetMs`，本地腿先占 `localTimeoutMs`，剩余给 API 腿。
 */

import { lookup } from 'node:dns/promises'
import type { Context } from '@deepseek-ai/cordis'
import { WebError, type WebFetchProvider, type WebFetchRequest, type WebFetchResult } from '@deepseek-ai/dsh-web'
import { DeepSeekFetchApiProvider, type DeepSeekFetchApiOptions } from '@deepseek-ai/dsh-web-deepseek-api'
import { HttpFetchProvider } from '@deepseek-ai/dsh-web-fetch-http'
import { getOptionalHostService } from '../host/dsh-seam.ts'
import type { Config as ConfigShape } from './config.ts'
import { resolveCredential, resolveFetchEndpoint, type CredentialsSource } from './internal/credentials.ts'
import { fetchWithFallback, withDeadline, type FallbackSettings } from './internal/orchestrate.ts'
import { PROVIDER_ID } from './internal/rules.ts'

export { Config } from './config.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'fetch-fallback'

/** Both the local and API legs need the web seam. */
export const inject = ['web']

/**
 * 可选测试注入：本地腿与 DNS 解析面（生产默认用 HttpFetchProvider + Node dns.lookup）。
 * 仅用于在 SSRF 公网边界不破的前提下做 keyless 真接线测试。
 */
export interface FetchFallbackApplyDeps {
  readonly local?: WebFetchProvider
  readonly resolveHost?: (hostname: string) => Promise<readonly string[]>
}

/**
 * Register the local-first fetch provider; the seam selects it through
 * `web.fetchProvider: deepseek-fallback-fetch`.
 * @param ctx - plugin context owning the web seam and credentials service.
 * @param config - resolved plugin config.
 * @param deps - 可选测试注入（本地腿 / DNS 解析面）；生产不传。
 */
function isCredentialsSource(value: unknown): value is CredentialsSource {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'resolve') === 'function'
}

export function apply(ctx: Context, config: ConfigShape, deps: FetchFallbackApplyDeps = {}): void {
  const local = deps.local ?? new HttpFetchProvider({
    maxResponseBytes: 5_000_000,
    maxBodyChars: 100_000,
    timeoutMs: config.localTimeoutMs,
    maxRedirects: 5,
    userAgent: 'deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)',
  })

  /**
   * Resolve the API key per attempt: mounted credentials service is authoritative when present
   * (even if empty/unset); launch environment is read only when no credentials service is mounted.
   */
  async function resolveApiKey(): Promise<string | undefined> {
    const rawCredentials = getOptionalHostService(ctx, 'credentials')
    const credentials = isCredentialsSource(rawCredentials) ? rawCredentials : undefined
    return resolveCredential(credentials, process.env, config.apiKeyEnv)
  }

  // 0.3.0：auth.sources 每项是绑定到完整端点的 DeepSeekAuthCandidate；构造前对齐 vendor deepseek-auth 守卫，
  // 无效 URL 或嵌有 userinfo 凭据的 baseURL 不建候选，避免晚失败或把凭据回显进模型可见诊断（BUG-829）。
  const endpoint = resolveFetchEndpoint(config.baseURL)
  if (endpoint === undefined) {
    ctx.logger.warn('fetch-fallback: invalid research-fetch-fallback.baseURL (must parse as URL without embedded credentials); DeepSeek Fetch API fallback disabled')
  }
  if (config.totalBudgetMs <= config.localTimeoutMs) {
    ctx.logger.warn(`fetch-fallback: totalBudgetMs (${config.totalBudgetMs}) <= localTimeoutMs (${config.localTimeoutMs}); API fallback leg may never run`)
  }
  const api = new DeepSeekFetchApiProvider((): DeepSeekFetchApiOptions => ({
    auth: {
      sources: endpoint === undefined
        ? []
        : [{
          kind: 'api-key',
          endpoint,
          configured: async () => (await resolveApiKey()) !== undefined,
          resolve: async () => {
            const key = await resolveApiKey()
            if (key === undefined) return undefined
            return { kind: 'api-key', endpoint, headers: { authorization: `Bearer ${key}` } }
          },
        }],
    },
    guidance: {
      subject: 'Fetch',
      plugin: 'research-fetch-fallback',
      custom: true,
      baseURLField: 'baseURL',
      apiKeyEnvField: 'apiKeyEnv',
    },
  }))

  // volatile 字段每次调用现取（Loader 把 volatile 修改提交到运行中的引用）；
  // 其余字段是 apply 时的常量。
  const settings = (): FallbackSettings => ({
    enabled: config.enabled.get(),
    localTimeoutMs: config.localTimeoutMs,
    totalBudgetMs: config.totalBudgetMs,
    fallbackOnStatus: config.fallbackOnStatus,
    apiKeyEnv: config.apiKeyEnv,
  })

  const provider: WebFetchProvider = {
    id: PROVIDER_ID,
    available: () => true,
    fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult> {
      // BUG-1133：单次回退尝试内缓存 resolveApiKey() 结果，避免重复调用 credentials.resolve()。
      let cachedKeyPromise: Promise<string | undefined> | undefined
      const resolveKeyOnce = (): Promise<string | undefined> => {
        cachedKeyPromise ??= resolveApiKey()
        return cachedKeyPromise
      }
      return fetchWithFallback({
        local: (req, sig) => local.fetch(req, sig),
        api: async (req, sig, _budgetMs, _detail): Promise<WebFetchResult | undefined> => {
          if (endpoint === undefined) return undefined
          const key = await resolveKeyOnce()
          if (key === undefined) return undefined
          return api.fetch(req, sig)
        },
        deadline: withDeadline,
        makeError: (message, code, cause) => new WebError(
          message, code, cause === undefined ? undefined : { cause },
        ),
        now: () => Date.now(),
        resolveHost: deps.resolveHost ?? (async hostname => (await lookup(hostname, { all: true })).map(entry => entry.address)),
        log: ctx.logger,
      }, settings(), request, signal)
    },
  }

  ctx.web.registerFetchProvider(provider)
}
