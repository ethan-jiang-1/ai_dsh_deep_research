// checks/lib/shared/env.ts — 子进程环境清洗（vendor docs/defensive-patterns.md §27-29 吸纳：
// "Never hand untrusted output the ambient environment"——spawn 出去的命令拿到洗过的 env，
import { statSync } from 'node:fs'
import { join, resolve } from 'node:path'
const SECRET = /(KEY|SECRET|TOKEN|PASSWORD)/i
const PROXY_ENV = /^(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)$/i
export function scrubbedEnv(
  explicit: Record<string, string | undefined> = {},
  env: Record<string, string | undefined> = process.env,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  for (const [k, v] of Object.entries(env)) {
    if (SECRET.test(k) || PROXY_ENV.test(k)) continue
    out[k] = v
  }
  return { ...out, ...explicit }
}
export function withModelKey(
  explicit: Record<string, string | undefined> = {},
  env: Record<string, string | undefined> = process.env,
): Record<string, string | undefined> {
  const out = scrubbedEnv(explicit, env)
  if (typeof env.DEEPSEEK_API_KEY === 'string' && env.DEEPSEEK_API_KEY !== '') {
    out.DEEPSEEK_API_KEY = env.DEEPSEEK_API_KEY
  }
  return out
}
export function credentialsPresent(home: unknown): boolean {
  if (typeof home !== 'string' || home === '') return false
  try { return statSync(join(home, '.credentials.yaml')).isFile() } catch { return false }
}
export function isDevHome(
  home: string | undefined,
  { root, customHome = process.env.DSH_DEV_HOME }: { root?: string | undefined, customHome?: string | undefined } = {},
): boolean {
  if (typeof home !== 'string' || home === '' || typeof root !== 'string' || root === '') return false
  const actual = resolve(home)
  if (actual === resolve(root, 'runtime', 'harness-home')) return true
  return typeof customHome === 'string' && customHome !== '' && actual === resolve(customHome)
}
export function requireDevHome(
  label: string,
  { home, root, customHome }: { home?: string | undefined, root?: string | undefined, customHome?: string | undefined } = {},
): string {
  if (!home) {
    console.error(`${label}: 需要 DSH_HOME（先 source tools/env.sh）`)
    process.exit(2)
  }
  if (!isDevHome(home, { root, customHome })) {
    const expected = typeof root === 'string' ? resolve(root, 'runtime', 'harness-home') : '(未知)'
    console.error(`${label}: DSH_HOME=${resolve(home)} 不是开发 home——先 source tools/env.sh（默认 ${expected}；隔离实例用 DSH_DEV_HOME）`)
    process.exit(2)
  }
  return home
}
export function requireEnvHome(label: string): string {
  const home = process.env.DSH_HOME
  if (typeof home !== 'string' || home === '') {
    console.error(`${label}: 未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑`)
    process.exit(2)
  }
  return resolve(home)
}
export function requireCredentials(
  label: string,
  { home }: { home?: string | undefined } = {},
): string {
  const path = typeof home === 'string' && home !== '' ? join(home, '.credentials.yaml') : '(DSH_HOME 未设置)'
  if (typeof home !== 'string' || home === '' || !credentialsPresent(home)) {
    console.error(`${label}: 真模型档前置缺席——${path} 不在（先配置 DEEPSEEK_API_KEY）；未跑 ≠ 通过`)
    process.exit(2)
  }
  return home
}
