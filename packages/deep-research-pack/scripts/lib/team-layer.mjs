/**
 * team-layer — 0.2.2 升级迁移守卫：检测旧版 0.2.1 遗留的实验团队包。
 *
 * 0.2.2 起 DSH 原生内置 agent-team / tool-agent-team / ui-agent-team，不再需要单独安装
 * `@deepseek-ai/dsh-experimental-agent-team-profile`。doctor 只读检测是否残留该遗留包并给出卸载提示。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** 0.2.1 遗留实验团队层包名（0.2.2 起已退役）。 */
export const LEGACY_TEAM_LAYER = '@deepseek-ai/dsh-experimental-agent-team-profile'

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

/**
 * 检查 profile 里是否仍残留 0.2.1 遗留实验团队包版本（正常 0.2.2 profile 返回 null）。
 * @param {string} profileDir
 * @returns {string | null}
 */
export function installedLegacyTeamVersion(profileDir) {
  return readJson(join(profileDir, 'node_modules', ...LEGACY_TEAM_LAYER.split('/'), 'package.json'))?.version ?? null
}
