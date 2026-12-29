/**
 * manual-filter — 按研究角色白名单裁切研究手册（不破坏单 preset 内 KV cache 常量前缀，且绝不污染外部预设）。
 */
import { loadResearchManualPresetIds } from '../host/research-presets.ts'

/** Lead 专属控制面章节（非 Lead/Critic 角色省略，避免浪费常驻上下文与诱导越权）。 */
const LEAD_ONLY_MANUAL_HEADINGS: readonly string[] = [
  '状态头、读序与恢复',
  '交付与审查终局',
  '交付物三态',
  '交互纪律',
  '完成判据',
]

/** Critic 需保留交付与完成判据以执行审查，仅省略 Lead 会话恢复与 HITL 交互细则。 */
const CRITIC_OMITTED_MANUAL_HEADINGS: readonly string[] = [
  '状态头、读序与恢复',
  '交互纪律',
]

function omitHeadings(manual: string, omitted: readonly string[]): string {
  const sections = manual.split(/(?=^## )/m)
  const kept = sections.filter(
    (section, index) => index === 0 || !omitted.some(heading => section.startsWith(`## ${heading}`)),
  )
  return `${kept.join('').trimEnd()}\n`
}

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
 *   - `lead` → 完整手册；
 *   - `critic` → 省略 `状态头、读序与恢复` 与 `交互纪律`，保留交付终局与完成判据；
 *   - 其余研究角色与执行 worker → 省略全部 5 节 Lead 专有段，仅保留跨角色共享核。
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
  if (normalized === 'lead') return manual
  if (normalized === 'critic') return omitHeadings(manual, CRITIC_OMITTED_MANUAL_HEADINGS)
  return omitHeadings(manual, LEAD_ONLY_MANUAL_HEADINGS)
}
