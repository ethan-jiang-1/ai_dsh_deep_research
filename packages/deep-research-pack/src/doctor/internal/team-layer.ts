/**
 * team-layer — 0.2.2 升级迁移守卫：只读检测 0.2.1 遗留实验团队包是否仍残留在 profile 中。
 */
import { join } from 'node:path'
import { readJsonRecord } from './profile-read.ts'

/** 0.2.1 遗留实验团队层包名（0.2.2 起已退役，由原生 Agent Teams 接管）。 */
export const LEGACY_TEAM_LAYER = '@deepseek-ai/dsh-experimental-agent-team-profile'

/**
 * 检查 profile 中是否残留 0.2.1 遗留实验团队包；正常 0.2.2 profile 返回 `null`。
 * @param profileDir - 目标 profile 目录绝对路径。
 * @returns 若残留则返回其版本号，否则返回 `null`。
 */
export function installedLegacyTeamVersion(profileDir: string): string | null {
  const rec = readJsonRecord(join(profileDir, 'node_modules', ...LEGACY_TEAM_LAYER.split('/'), 'package.json'))
  return typeof rec?.version === 'string' ? rec.version : null
}
