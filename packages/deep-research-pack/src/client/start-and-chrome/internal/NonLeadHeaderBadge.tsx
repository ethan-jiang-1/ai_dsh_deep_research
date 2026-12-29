/**
 * NonLeadHeaderBadge.tsx —— 会话顶栏异常态预设提示标（`conversation.session.header.actions`）。
 *
 * 正常深研会话（`lead`）或尚未水合的空白会话不渲染任何内容，把顶栏空间完整留给
 * `ResearchHeaderPill`；子代理/队员观测会话（`origin === RESEARCH_TOOL_KEYS[3]`）同样静默；
 * 仅当顶层历史/异常会话运行在非 `lead` 预设时显示人话只读提示标，避免用户对行为差异困惑。
 */
import type { ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { RESEARCH_TOOL_KEYS } from '../../contract/keys.ts'
import type { DeepResearchPackLocaleKey } from '../../locales.ts'
import css from '../NonLeadHeaderBadge.module.css'

const LEAD_PRESET_ID = 'lead'

const NON_LEAD_LABEL_KEYS: Readonly<Record<string, DeepResearchPackLocaleKey>> = {
  standard: 'nonLeadPresetStandard',
  ptc: 'nonLeadPresetPtc',
  minimal: 'nonLeadPresetMinimal',
  cordis: 'nonLeadPresetCordis',
}

export interface NonLeadPresetInfo {
  readonly id: string
  readonly labelKey: DeepResearchPackLocaleKey | null
}

/** 从投影映射中安全读取字符串形式的 `agentPreset`（缺席或非字符串返回 `undefined`）。 */
export function readSessionAgentPreset(projectionValues: object | null | undefined): string | undefined {
  if (projectionValues === null || projectionValues === undefined) return undefined
  const raw: unknown = Reflect.get(projectionValues, 'agentPreset')
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  return trimmed === '' ? undefined : trimmed
}

/** 仅顶层非 `lead` 会话返回提示描述；`lead`、未知或子代理会话返回 `null`。 */
export function resolveNonLeadPreset(
  preset: string | undefined,
  origin: string | undefined,
): NonLeadPresetInfo | null {
  if (origin === RESEARCH_TOOL_KEYS[3]) return null
  if (preset === undefined || preset === '' || preset === LEAD_PRESET_ID) return null
  const labelKey = Object.hasOwn(NON_LEAD_LABEL_KEYS, preset) ? NON_LEAD_LABEL_KEYS[preset] : undefined
  return { id: preset, labelKey: labelKey ?? null }
}

export type NonLeadHeaderBadgeProps =
  PropsRuntime<'conversation.session.header.actions'> & PropsLocale<'deepResearchPack'>

export function NonLeadHeaderBadge({ sessionId, useSessions, t }: NonLeadHeaderBadgeProps): ReactNode {
  const nonLeadPresetId = useSessions((state) => {
    const row = state.byId[sessionId]
    if (row?.origin === RESEARCH_TOOL_KEYS[3]) return null
    const livePreset = readSessionAgentPreset(state.projectionsBySession[sessionId]?.values)
    const rowPreset = readSessionAgentPreset(row?.projectionValues)
    const preset = livePreset ?? rowPreset
    if (preset === undefined || preset === LEAD_PRESET_ID) return null
    return preset
  })

  const info = resolveNonLeadPreset(nonLeadPresetId ?? undefined, undefined)
  if (info === null) return null

  const label = info.labelKey !== null
    ? t(info.labelKey)
    : t('nonLeadPresetUnknown', { id: info.id })

  return (
    <span
      className={css.badge}
      data-testid="non-lead-preset-badge"
      data-non-lead-preset={info.id}
      title={t('nonLeadPresetHint', { role: label })}
    >
      {label}
    </span>
  )
}
