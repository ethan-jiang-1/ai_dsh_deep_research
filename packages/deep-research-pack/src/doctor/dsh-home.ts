/**
 * dsh-home — 把 `$DSH_HOME` 解析成与 DSH 本体相同的绝对路径。
 *
 * 为什么单独成件：doctor 与启动行都要读凭据/profile，两者必须与 `dsh` 解析到同一个 home：
 * 全空白 = 未设置、`~` / `~/` / `~\` 展开、其余原样 `resolve`。
 */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * 展开 DSH 支持的 home 前缀（`~`、`~/`、`~\`）。
 * @param value - 可能以 `~` 开头的路径。
 * @param home - 当前用户 home 目录（默认 `os.homedir()`）。
 * @returns 展开后的路径；不支持的前缀原样返回。
 */
export function expandHomePath(value: string, home: string = homedir()): string {
  if (value === '~') return home
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(home, value.slice(2))
  return value
}

/**
 * 解析 DSH home：非空白 `$DSH_HOME` 优先，否则 `<home>/.dsh`；结果按 cwd 绝对化。
 * @param env - 环境变量映射（默认 `process.env`）。
 * @param home - 当前用户 home 目录（默认 `os.homedir()`）。
 * @returns 绝对化后的 DSH home 路径。
 */
export function resolveDshHome(
  env: Record<string, string | undefined> = process.env,
  home?: string,
): string {
  const envHome = typeof env.HOME === 'string' && env.HOME.trim() !== '' ? env.HOME.trim() : undefined
  const envProfile = typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim() !== '' ? env.USERPROFILE.trim() : undefined
  const resolvedHome = (home !== undefined && home.trim() !== '' ? home.trim() : undefined)
    ?? envHome
    ?? envProfile
    ?? homedir()
  // 对齐 DSH 上游 util/home-paths 契约：仅全空白视作未设置；非空 DSH_HOME 不 trim，doctor 与 startup 共用单一正本。
  const raw = env.DSH_HOME
  const selected = typeof raw === 'string' && raw.trim() !== ''
    ? expandHomePath(raw, resolvedHome)
    : join(resolvedHome, '.dsh')
  return resolve(selected)
}

/**
 * 解析一个用户输入的路径参数（支持 `~` 展开后按 cwd 绝对化）。
 * @param value - 用户输入路径。
 * @param home - 当前用户 home 目录（默认 `os.homedir()`）。
 * @returns 绝对路径。
 */
export function resolvePathInput(value: string, home: string = homedir()): string {
  return resolve(expandHomePath(value, home))
}
