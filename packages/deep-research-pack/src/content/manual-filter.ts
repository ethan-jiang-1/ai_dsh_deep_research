/**
 * manual-filter — 按研究角色白名单裁切研究手册（不破坏单 preset 内 KV cache 常量前缀，且绝不污染外部预设）。
 */
import { loadResearchManualPresetIds } from '../host/research-presets.ts'

/** 一次性执行 worker（不立项、不 HITL、不交付、不做跨轮恢复）只注入共享文件/证据/owner 核，省去 Lead 专有段。 */
const WORKER_SCOPED_PRESETS: ReadonlySet<string> = new Set(['research-worker', 'research-wave'])

const WORKER_OMITTED_MANUAL_HEADINGS: readonly string[] = [
  '状态头、读序与恢复',
  '交付与审查终局',
  '交付物三态',
  '交互纪律',
  '完成判据',
]

/**
 * 判断某 preset 是否在研究手册白名单内（非研究/外部/未知/空预设一律不注入，防跨插件污染）。
 * @param preset - 当前角色 preset 名。
 * @param allowedPresets - 可选显式白名单（缺省从盘上 `presets/` + `workers/` 减去 `method-editor` 派生）。
 * @returns 是否应注入手册正文。
 */
export function shouldInjectManual(
  preset: string | null | undefined,
  allowedPresets?: ReadonlySet<string>,
): boolean {
  if (typeof preset !== 'string') return false
  const normalized = preset.trim()
  if (normalized === '') return false
  const allow = allowedPresets ?? loadResearchManualPresetIds()
  return allow.has(normalized)
}

/**
 * 按 preset 白名单裁切静态手册文本（单 preset 内全程常量，不破坏 KV cache）：
 *   - 非研究预设（含 `method-editor`、`deals`、`standard`、未知/空）→ 空串；
 *   - `research-worker` / `research-wave` → 仅保留跨角色共享铁律、目录、来源证明、owner、lens 与证据卡契约；
 *   - 其余研究角色（盘上研究 preset）→ 完整手册。
 * @param manual - 完整手册原文。
 * @param preset - 当前角色 preset 名。
 * @param allowedPresets - 可选显式白名单。
 * @returns 裁切后的手册文本。
 */
export function manualTextForPreset(
  manual: string,
  preset: string | null | undefined,
  allowedPresets?: ReadonlySet<string>,
): string {
  if (!shouldInjectManual(preset, allowedPresets)) return ''
  const normalized = typeof preset === 'string' ? preset.trim() : ''
  if (!WORKER_SCOPED_PRESETS.has(normalized)) return manual
  const sections = manual.split(/(?=^## )/m)
  const kept = sections.filter(
    (section, index) => index === 0 || !WORKER_OMITTED_MANUAL_HEADINGS.some(heading => section.startsWith(`## ${heading}`)),
  )
  return `${kept.join('').trimEnd()}\n`
}
