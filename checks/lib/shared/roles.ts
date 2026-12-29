// roles.ts — 角色清单的单一事实源访问器（基础整治 §3.2）。
// 事实源 = 盘上 packages/deep-research-pack/presets/ 目录本身；任何消费点不得
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
export const presetRoles = (root: string): string[] => readdirSync(join(root, 'packages', 'deep-research-pack', 'presets'))
  .filter(f => f.endsWith('.patch.yml'))
  .map(f => f.replace(/\.patch\.yml$/, ''))
  .filter(n => /^[a-z0-9][a-z0-9-]*$/.test(n))
  .sort()
const NON_RESEARCH_ROLES = new Set(['method-editor'])
export const workerPresets = (root: string): string[] => {
  const dir = join(root, 'packages', 'deep-research-pack', 'workers')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter(f => f.endsWith('.patch.yml'))
    .map(f => f.replace(/\.patch\.yml$/, ''))
    .filter(n => /^[a-z0-9][a-z0-9-]*$/.test(n))
    .sort()
}
export const researchRoles = (root: string): string[] => presetRoles(root).filter(role => !NON_RESEARCH_ROLES.has(role))
