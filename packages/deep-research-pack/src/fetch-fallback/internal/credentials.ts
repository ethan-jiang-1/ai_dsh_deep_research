/**
 * credentials.ts —— 回退腿的凭据解析与 endpoint 守卫（D31 / BUG-828 / BUG-829），纯函数 + 注入的环境。
 *
 * 优先级：mounted credentials 服务（服务在场即权威：有值用服务，无值/空串绝不回落 env）→ 启动环境变量（仅无服务时读）。
 * 两者都没有 = 不回退（orchestrate 的 api 腿返回 undefined，错误里标 fallback unavailable）。
 * 账号登录 token 不在本解析面（vendor 的 account 解析未从包入口导出；见 D31 输掉的方案）。
 */

/** Minimal credentials-service shape the resolver needs. */
export interface CredentialsSource {
  resolve(ref: string): Promise<{ value: string } | undefined>
}

/**
 * Resolve one credential reference, matching vendor `resolveCredentialRef`:
 * a mounted credentials service is authoritative even when it holds no value or empty string;
 * the launch environment is read only when no credentials service is mounted.
 * @param credentials - mounted credentials service, when the host has one.
 * @param env - launch environment map (production: `process.env`).
 * @param ref - credential reference, e.g. `DEEPSEEK_API_KEY`.
 * @returns the non-empty credential value, or undefined when unavailable.
 */
/** 按上游 normalizeApiKey 语义：trim 并拒收空白与含 CR/LF/NUL/控制字符的凭据（BUG-1133）。 */
function normalizeApiKey(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) return undefined
  }
  return trimmed
}

export async function resolveCredential(
  credentials: CredentialsSource | undefined,
  env: Readonly<Record<string, string | undefined>>,
  ref: string,
): Promise<string | undefined> {
  if (credentials !== undefined) {
    const resolved = await credentials.resolve(ref)
    return normalizeApiKey(resolved?.value)
  }
  return normalizeApiKey(env[ref])
}

/**
 * Construct the DeepSeek Fetch API endpoint matching vendor `deepseek-auth` candidate guards:
 * invalid URLs or URLs embedding credentials (`username`/`password`) yield `undefined` so the
 * API leg stays unavailable without late dispatch failure or credential echo in diagnostics.
 * @param baseURL - configured DeepSeek tools base URL.
 * @returns normalized `/fetch` endpoint URL, or undefined if invalid or credential-bearing.
 */
export function resolveFetchEndpoint(baseURL: string): string | undefined {
  if (typeof baseURL !== 'string' || baseURL.length === 0 || baseURL !== baseURL.trim()) return undefined
  let deployment: URL
  try {
    deployment = new URL(baseURL)
  } catch {
    /* @silent-catch: invalid URL maps to undefined per vendor candidate contract */
    return undefined
  }
  if (!/^https?:$/u.test(deployment.protocol)) return undefined
  if (deployment.search !== '' || deployment.hash !== '') return undefined
  const candidate = `${baseURL.replace(/\/+$/u, '')}/fetch`
  let destination: URL
  try {
    destination = new URL(candidate)
  } catch {
    /* @silent-catch: invalid URL maps to undefined per vendor candidate contract */
    return undefined
  }
  if (destination.origin !== deployment.origin) return undefined
  if (
    deployment.username !== ''
    || deployment.password !== ''
    || destination.username !== ''
    || destination.password !== ''
  ) {
    return undefined
  }
  return candidate
}
