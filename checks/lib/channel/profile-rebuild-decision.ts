// checks/lib/channel/profile-rebuild-decision.ts — boot-run 重建分支的放行决策（BUG-850；keyless 纯 fs）。
//
// 为什么存在：boot-run-body 的「组合不完整 → 重建」分支用 `dsh --profile X --from-default-profile web`
// 初始化模板，而上游语义是**破坏性 replace**（v0.2.1-alpha.2 起明示：清空该 profile 的
// dependencies / bundles / cordis.patch.yml 并删除安装镜像；本仓 2026-12-16 沙盒实证——对带用户层
// 的 profile 执行该命令 exit 0 且用户层被清、镜像被删）。用户层 cordis.patch.yml（安装手册附录 A
// 归属：用户/设置页手写的覆盖值）不可再生——所以已存在的 profile 绝不允许无信号重建：
// fail-loud + 显式 DSH_RUN_REBUILD=1 放行，放行后备份用户层、装好或失败都原样恢复。
//
// 判据住这里的理由：boot-run-body.sh 是编排 shell（无单测缝），判决必须下沉成纯函数才能进
// 回归车道（与 rebuild-guard.ts 同款理由）。
import { existsSync } from 'node:fs'

/** profile 的「用户层痕迹」文件：任一在场 = 这个目录承载过真实 profile，不是空壳/残留。 */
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
  // 只看代码行：说明注释里出现同名字样不算消费/使用（位置断言只对真实代码有意义）。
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
