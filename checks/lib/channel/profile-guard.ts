// profile-guard.ts — run-driver 的非默认 profile 守卫（BUG-237）。
//
export const DEFAULT_PROFILE = 'deep-research'
export function staleProfileMessage(profile: string | undefined): string | null {
  if (profile === DEFAULT_PROFILE) return null
  return `run-driver: profile「${profile}」不是默认 ${DEFAULT_PROFILE}——直起非默认 profile 会跳过镜像漂移检测（静默用旧插件）；显式 --allow-stale-profile 才继续`
}
export function profileGuardDecision({ profile, allowStale = false }: { profile: string | undefined, allowStale?: boolean }): string | null {
  if (allowStale) return null
  return staleProfileMessage(profile)
}
/** boot-run.sh 的直起守卫契约：必须同时含非默认 profile 判据与显式逃生口（BUG-243）。 */
export function bootRunGuardProblems(text: string): string[] {
  const problems: string[] = []
  if (!/DSH_ALLOW_STALE_PROFILE/.test(text)) problems.push('boot-run.sh 缺 DSH_ALLOW_STALE_PROFILE 逃生口')
  if (!/!= *"deep-research"/.test(text)) problems.push('boot-run.sh 缺非默认 profile 判据（!= deep-research）')
  if (!/exit 2/.test(text)) problems.push('boot-run.sh 守卫未 fail-loud（缺 exit 2）')
  return problems
}
