/**
 * host/research-presets.ts — 盘上研究预设与 worker 清单单一事实源（零硬编码角色名）。
 *
 * 供 Host 主插件、手册内容过滤与运行态工具守卫共用，
 * 保证共住场景下只有本包管理的预设受手册注入、工具守卫与标题兜底作用，外部预设（如 deals/standard）零污染。
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
const DEFAULT_PACK_ROOT = [
  join(MODULE_DIR, '..'),
  join(MODULE_DIR, '..', '..'),
].find(root => existsSync(join(root, 'presets'))) ?? join(MODULE_DIR, '..', '..')

/** 盘上不属于研究流水线（不注入研究手册）的本包预设。 */
const NON_MANUAL_PACK_PRESETS: ReadonlySet<string> = new Set(['method-editor'])

let cachedPackPresets: ReadonlySet<string> | undefined

/** 读取盘上本包声明的全部预设与 worker ID（`presets/*.patch.yml` ∪ `workers/*.patch.yml`）。 */
export function loadPackPresetIds(packRoot?: string): ReadonlySet<string> {
  if (packRoot === undefined && cachedPackPresets !== undefined) return cachedPackPresets
  const base = packRoot ?? DEFAULT_PACK_ROOT
  const ids = new Set<string>()
  for (const root of [base, join(base, '..')]) {
    for (const sub of ['presets', 'workers']) {
      const dir = join(root, sub)
      if (!existsSync(dir)) continue
      for (const file of readdirSync(dir)) {
        if (file.endsWith('.patch.yml')) ids.add(file.slice(0, -'.patch.yml'.length))
      }
    }
    if (ids.size > 0) break
  }
  if (packRoot === undefined) cachedPackPresets = ids
  return ids
}

/** 读取盘上需要注入研究手册的白名单预设集合（全部本包 presets/workers 减去 `method-editor`）。 */
export function loadResearchManualPresetIds(packRoot?: string): ReadonlySet<string> {
  const out = new Set<string>()
  for (const id of loadPackPresetIds(packRoot)) {
    if (!NON_MANUAL_PACK_PRESETS.has(id)) out.add(id)
  }
  return out
}

/** 判定已知预设名是否明确属于外部非深研预设（用于 Host 守卫与标题兜底短路，兼容未设 preset 的历史/合成桩）。 */
export function isForeignPreset(
  preset: unknown,
  managedPresets: ReadonlySet<string>,
): boolean {
  if (typeof preset !== 'string') return false
  const normalized = preset.trim()
  if (normalized === '') return false
  return !managedPresets.has(normalized)
}
