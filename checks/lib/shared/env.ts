// checks/lib/shared/env.ts — 子进程环境清洗（vendor docs/defensive-patterns.md §27-29 吸纳：
// "Never hand untrusted output the ambient environment"——spawn 出去的命令拿到洗过的 env，
// 丢掉 *KEY*/*SECRET*/*TOKEN*/*PASSWORD*，凭据不会漏进输出、`env` 或 spill 文件）。
//
// 纪律：**先洗，再显式加白**。唯一允许出现在子进程 env 里的密钥，是调用点写明的那一把
// （例如真模型档的 DEEPSEEK_API_KEY）——整体透传 `{...process.env}` 是本仓禁止的写法
// （repo-conventions 门禁机械检查）。
import { statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const SECRET = /(KEY|SECRET|TOKEN|PASSWORD)/i
// DSH 0.2.2 接入 @deepseek-ai/dsh-http-proxy 后，开发机 Clash/Squid 导出的 8 个代理变量会真实接管请求
// （正本 = vendor/dsh/scripts/test-proxy-environment.ts）。默认清洗，需要代理的用例经 explicit 显式传入。
const PROXY_ENV = /^(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)$/i

/**
 * 洗掉继承环境里的密钥类变量与 8 个代理环境变量，再叠加调用点显式的白名单条目。
 */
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

/**
 * 真模型档专用：显式带白名单的那一把 key（未配置则不带，交由下层 fail-loud）。
 */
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

/** 凭据文件是否为常规文件（纯判定；测试用）。 */
export function credentialsPresent(home: unknown): boolean {
  if (typeof home !== 'string' || home === '') return false
  try { return statSync(join(home, '.credentials.yaml')).isFile() } catch { return false }
}

/**
 * 是否本仓开发 home（纯判定）：默认 `runtime/harness-home`，或 `DSH_DEV_HOME` 指定的隔离实例。
 * 为什么需要：会话/agent shell 的 ambient `DSH_HOME` 常是日用平台 home（~/.dsh）；只查
 * `DSH_HOME` 在场会让探针去 boot 日用 home，失败成 exit 1，违反「未 source 自拒 exit 2」。
 */
export function isDevHome(
  home: string | undefined,
  { root, customHome = process.env.DSH_DEV_HOME }: { root?: string | undefined, customHome?: string | undefined } = {},
): boolean {
  if (typeof home !== 'string' || home === '' || typeof root !== 'string' || root === '') return false
  const actual = resolve(home)
  if (actual === resolve(root, 'runtime', 'harness-home')) return true
  return typeof customHome === 'string' && customHome !== '' && actual === resolve(customHome)
}

/**
 * 探针/真模型档的开发 home 前置：不是开发 home → exit 2（未跑 ≠ 通过）。
 * 只拒绝环境面错误，不判业务；凭据仍由 requireCredentials 单独检查。
 */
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

/**
 * DSH_HOME 前置（"先 source"轻档）：未设置/空串 → exit 2（未跑 ≠ 通过）；**不判**是否开发 home。
 * 消费面 = 只读统计探针（不 boot / 不写 / 不要凭据，只要会话根）；与 `requireDevHome`（拒绝日用
 * home）区分：本档接受任意 home（调用方仍可用 `--sessions` 显式覆盖根）。
 * @param label 脚本名（错误消息前缀）。
 * @returns 解析后的 home 绝对路径。
 */
export function requireEnvHome(label: string): string {
  const home = process.env.DSH_HOME
  if (typeof home !== 'string' || home === '') {
    console.error(`${label}: 未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑`)
    process.exit(2)
  }
  return resolve(home)
}

/**
 * 真模型档前置：凭据文件缺席 → exit 2（未跑 ≠ 通过）。
 * 这是 8 个真模型档脚本唯一的前置检查实现；档位闭集检测器认本 helper 的调用。
 * @param label - 脚本名（错误消息前缀）。
 * @param opts.home - 已解析的 dev home（调用方必须先 source tools/env.sh 或显式传入）。
 * @returns home。
 */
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

/** 沙箱探测事实（BUG-349）：调用方 spawn 探测后的平台 / 退出码 / errno code。 */
export interface SandboxProbeFacts {
  readonly platform: string
  readonly status: number | null
  readonly errorCode?: string | undefined
}

/** darwin 上探测非零或 EPERM = 不可用；其余 darwin = 可用；非 darwin = 未知（null）。 */
export function sandboxAvailability({ platform, status, errorCode }: SandboxProbeFacts): boolean | null {
  if (platform !== 'darwin') return null
  if (errorCode === 'EPERM' || status !== 0) return false
  return true
}
