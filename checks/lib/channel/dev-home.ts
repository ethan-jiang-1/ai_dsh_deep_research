import { resolve } from 'node:path'

/** `pnpm run` 的脚本 cwd 是包根；调用者 shell cwd 在 INIT_CWD（直接 node 运行时退回 process.cwd）。 */
export function dshHomeCwdOf(
  env: Readonly<Record<string, string | undefined>>,
  processCwd: string,
): string {
  const initial = env.INIT_CWD?.trim()
  return initial !== undefined && initial !== '' ? initial : processCwd
}

/** `pnpm dsh` 入口的最终 home：INIT_CWD（调用者 shell cwd）→ 显式 DSH_DEV_HOME → 仓内默认。 */
export function resolveDshHomeForRun(input: {
  readonly repoRoot: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly processCwd: string
}): string {
  return resolveDshHome({
    repoRoot: input.repoRoot,
    env: input.env,
    cwd: dshHomeCwdOf(input.env, input.processCwd),
  })
}

/**
 * 解析 `pnpm dsh` 的隔离 home：显式 DSH_DEV_HOME 优先，否则仓内 runtime/harness-home。
 * 继承的 DSH_HOME（尤其是平台注入的 ~/.dsh）永不作为开发默认——入口在 vendor CLI
 * 动态载入前经本函数设置环境变量，不让「忘了 source tools/env.sh」穿透到日用 home。
 */
export function resolveDshHome(input: {
  readonly repoRoot: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly cwd?: string
}): string {
  const explicit = input.env.DSH_DEV_HOME?.trim()
  if (explicit !== undefined && explicit !== '') return resolve(input.cwd ?? input.repoRoot, explicit)
  return resolve(input.repoRoot, 'runtime', 'harness-home')
}
