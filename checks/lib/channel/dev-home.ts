import { resolve } from 'node:path'

export function dshHomeCwdOf(
  env: Readonly<Record<string, string | undefined>>,
  processCwd: string,
): string {
  const initial = env.INIT_CWD?.trim()
  return initial !== undefined && initial !== '' ? initial : processCwd
}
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
export function resolveDshHome(input: {
  readonly repoRoot: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly cwd?: string
}): string {
  const explicit = input.env.DSH_DEV_HOME?.trim()
  if (explicit !== undefined && explicit !== '') return resolve(input.cwd ?? input.repoRoot, explicit)
  return resolve(input.repoRoot, 'runtime', 'harness-home')
}
