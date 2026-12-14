/**
 * manual-filter — 按角色 preset 裁切研究手册（不破坏单 preset 内 KV cache 常量前缀）。
 */

/** 不做研究、不读 run bundle 的角色无需注入研究手册（省掉每轮常驻的 T0 段）。 */
const MANUAL_EXCLUDED_PRESETS: ReadonlySet<string> = new Set(['method-editor'])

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
 * 判断某 preset 是否需要注入研究手册（未知/缺失 preset 保持向后兼容默认注入）。
 * @param preset - 当前角色 preset 名。
 * @returns 是否应注入手册正文。
 */
export function shouldInjectManual(preset: string | null | undefined): boolean {
  if (typeof preset !== 'string' || preset.trim() === '') return true
  return !MANUAL_EXCLUDED_PRESETS.has(preset.trim())
}

/**
 * 按 preset 裁切静态手册文本（单 preset 内全程常量，不破坏 KV cache）：
 *   - `method-editor` → 空串；
 *   - `research-worker` / `research-wave` → 仅保留跨角色共享铁律、目录、来源证明、owner、lens 与证据卡契约；
 *   - 研究角色（lead/scout/analyst/critic）与未知 preset → 完整手册。
 * @param manual - 完整手册原文。
 * @param preset - 当前角色 preset 名。
 * @returns 裁切后的手册文本。
 */
export function manualTextForPreset(manual: string, preset: string | null | undefined): string {
  if (!shouldInjectManual(preset)) return ''
  const normalized = typeof preset === 'string' ? preset.trim() : ''
  if (!WORKER_SCOPED_PRESETS.has(normalized)) return manual
  const sections = manual.split(/(?=^## )/m)
  const kept = sections.filter(
    (section, index) => index === 0 || !WORKER_OMITTED_MANUAL_HEADINGS.some(heading => section.startsWith(`## ${heading}`)),
  )
  return `${kept.join('').trimEnd()}\n`
}
