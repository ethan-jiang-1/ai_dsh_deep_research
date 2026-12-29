// checks/lib/channel/profile-rebuild-decision.ts — boot-run 重建分支的放行决策（BUG-850；keyless 纯 fs）。
//
import { existsSync } from 'node:fs'
export const PROFILE_USER_LAYER_FILES = ['package.json', 'cordis.patch.yml', 'cordis.yml'] as const
export type ProfileRebuildVerdict =
  | { readonly action: 'fresh-install', readonly why: string }
  | { readonly action: 'rebuild', readonly why: string }
  | { readonly action: 'reject', readonly why: string }
/**
 * 纯决策：已存在的 profile 拒绝静默重建（BUG-850）。
 * - 目录无任何用户层痕迹 → fresh-install（全新安装，重建分支直接放行，无用户层可丢）；
 * - 有痕迹 + 显式 DSH_RUN_REBUILD=1 → rebuild（boot-run-body 先备份用户层再动手）；
 * - 有痕迹 + 未放行 → reject（fail-loud，拒绝把破坏性 replace 当幂等自愈用）。
 */
export function profileRebuildDecision(
  profileDir: string,
  { rebuildRequested = false, exists = existsSync }: { rebuildRequested?: boolean, exists?: (path: string) => boolean } = {},
): ProfileRebuildVerdict {
  const hasUserLayer = PROFILE_USER_LAYER_FILES.some(rel => exists(`${profileDir}/${rel}`))
  if (!hasUserLayer) return { action: 'fresh-install', why: '无 profile 痕迹——全新安装，重建分支直接放行（无用户层可丢）' }
  if (rebuildRequested) return { action: 'rebuild', why: '显式 DSH_RUN_REBUILD=1——备份用户层后重建，装好或失败都原样恢复' }
  return { action: 'reject', why: 'profile 在场但组合损坏且未显式放行——拒绝静默重建（会清空用户层 cordis.patch.yml）' }
}
/**
 * boot-run-body.sh 的重建分支契约（对真文件断言，回归车道防复发）：
 * 决策消费在场、显式逃生口在场、fail-loud 文案在场、用户层备份恢复在场，
 * 且 `--from-default-profile`（破坏性 replace）只许出现在决策之后——被当无守卫检查原语
 * 重新用（BUG-850 复发形态）即红。
 */
export function bootRunRebuildContractProblems(text: string): string[] {
  const problems: string[] = []
  const code = text.split('\n').filter(line => !/^\s*#/.test(line)).join('\n')
  if (!code.includes('profile-rebuild-decision')) problems.push('boot-run-body 缺 profileRebuildDecision 消费——重建决策脱离回归车道')
  if (!/DSH_RUN_REBUILD/.test(code)) problems.push('boot-run-body 缺 DSH_RUN_REBUILD 显式逃生口')
  if (!code.includes('拒绝静默重建')) problems.push('boot-run-body 缺 BUG-850 fail-loud 文案')
  if (!code.includes('restore_user_patch')) problems.push('boot-run-body 缺用户层备份恢复（restore_user_patch）——重建失败即残局')
  const decisionAt = code.indexOf('profile-rebuild-decision')
  const destructiveAt = code.indexOf('--from-default-profile')
  if (destructiveAt < 0) {
    problems.push('boot-run-body 缺模板初始化（--from-default-profile web）——重建分支装不出骨架')
  } else if (decisionAt >= 0 && destructiveAt < decisionAt) {
    problems.push('--from-default-profile 出现在重建决策之前——重建分支又被当成无守卫检查原语（BUG-850 复发形态）')
  }
  return problems
}
