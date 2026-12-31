/**
 * client/defaults/DefaultsButton — composer 左侧的「开题默认」条件门控胶囊（M2 / M6 / M13）。
 *
 * 规则：
 *   1. 仅在协议未锁（`writeSlug === null && !hitl.pending && phase !== 'running'/'delivered'`）时允许呈露；
 *   2. 纯自动且健康态（含存在健康 `〔默认偏好〕` 但 3 轴全自动）静默返回 null，起跑线零噪音；
 *   3. 已设显式 3 轴默认 → 显示直读摘要 `开题默认：<前2项>[ +N]`；异常/冲突 → `开题默认需检查`。
 */
import type { ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ResearchSessionsSnapshotLike } from '../../../lib/events/research-projection.ts'
import { defaultsButtonState, type DefaultsValue } from '../../../lib/workspace/research-defaults.ts'
import type { PackTranslate } from '../../../lib/shared/i18n.ts'
import { displayNameOf } from '../../contract/builtin-display.ts'
import { isDefaultsSnapshotInvalid, useSessionDefaultsEditable } from '../../contract/defaults-contract.ts'
import { AUTHORITY_LABEL, DEPTH_LABEL, FAMILY_LABEL, RECENCY_LABEL, SHAPE_LABEL } from '../labels.ts'
import { useDefaults, type DefaultsSnapshot, type DefaultsStore } from '../store.ts'
import css from '../defaults.module.css'

/** 注入面：会话 + 同一份 store + 会话投影流 + 打开配置弹窗的闭包。 */
export interface DefaultsButtonInjected {
  readonly sessionId: SessionId
  readonly store: DefaultsStore
  readonly sessions?: HostObservable<ResearchSessionsSnapshotLike>
  readonly openConfig: () => void
}

/** 按钮 props。 */
export type DefaultsButtonProps =
  PropsRuntime<'conversation.input.left'>
  & PropsLocale<'deepResearchPack'>
  & DefaultsButtonInjected

/** 抽提 3 轴已设项的用户可读标签，供胶囊直读摘要与 Tooltip 共用。 */
export function defaultsSummaryItemsOf(
  value: DefaultsValue,
  t: PackTranslate,
): readonly string[] {
  const items: string[] = []
  if (value.effort !== undefined) items.push(t(DEPTH_LABEL[value.effort]))
  if (value.output?.shape !== undefined) items.push(t(SHAPE_LABEL[value.output.shape]))
  if (value.output?.audience !== undefined && value.output.audience.trim() !== '') {
    items.push(value.output.audience.trim())
  }
  if (value.source?.families !== undefined && value.source.families.length > 0) {
    items.push(value.source.families.map(family => t(FAMILY_LABEL[family])).join('/'))
  }
  if (value.source?.authority !== undefined) items.push(t(AUTHORITY_LABEL[value.source.authority]))
  if (value.source?.recency !== undefined) items.push(t(RECENCY_LABEL[value.source.recency]))
  return items
}

/** 拼装 `开题默认：<前2项>[ +N]` 直读摘要文案；空数组返回空串。 */
export function formatDefaultsSummary(
  items: readonly string[],
  t: DefaultsButtonProps['t'],
): string {
  if (items.length === 0) return ''
  const head = items.slice(0, 2).join(' · ')
  const summary = items.length > 2 ? `${head} +${String(items.length - 2)}` : head
  return t('defaultsButtonSummary', { summary })
}

function tooltipOf(
  state: DefaultsSnapshot,
  t: DefaultsButtonProps['t'],
): string {
  const lines: string[] = []
  if (state.methodDefault !== null) {
    lines.push(t('defaultsTooltipMethod', { value: displayNameOf(state.methodDefault, t) }))
  }
  if (state.value.effort !== undefined) lines.push(t('defaultsTooltipEffort', { value: t(DEPTH_LABEL[state.value.effort]) }))
  const output = state.value.output
  if (output !== undefined) {
    const shape = output.shape === undefined ? t('defaultsShapeAuto') : t(SHAPE_LABEL[output.shape])
    const audience = output.audience === undefined ? '' : ` · ${output.audience}`
    lines.push(t('defaultsTooltipOutput', { value: `${shape}${audience}` }))
  }
  const source = state.value.source
  if (source !== undefined) {
    const parts: string[] = []
    if (source.families !== undefined) parts.push(source.families.map(family => t(FAMILY_LABEL[family])).join(', '))
    if (source.authority !== undefined) parts.push(t(AUTHORITY_LABEL[source.authority]))
    if (source.recency !== undefined) parts.push(t(RECENCY_LABEL[source.recency]))
    if (parts.length > 0) lines.push(t('defaultsTooltipSource', { value: parts.join(' · ') }))
  }
  if (lines.length === 0) return t('defaultsTooltipAuto')
  lines.push(t('defaultsTooltipNotConstraint'))
  return lines.join('\n')
}

/** 纯判定：仅在存在非自动生效 3 轴默认或配置异常时显示按钮；纯自动/加载中静默隐藏。 */
export function shouldShowDefaultsButton(input: {
  readonly phase: DefaultsSnapshot['phase']
  readonly buttonKind: ReturnType<typeof defaultsButtonState>['kind']
  readonly invalid: boolean
}): boolean {
  if (input.invalid) return true
  if (input.phase === 'loading') return false
  return input.buttonKind !== 'auto'
}

/**
 * 状态按钮。
 * @param props - slot props + locale + 注入面。
 * @returns 生效默认/异常胶囊，纯自动或协议已锁态返回 null。
 */
export function DefaultsButton(props: DefaultsButtonProps): ReactNode {
  const state = useDefaults(props.store, props.sessionId)
  const editable = useSessionDefaultsEditable(props.sessions, props.sessionId)
  if (!editable) return null

  const button = defaultsButtonState({
    value: state.value,
    methodDefault: state.methodDefault,
    problems: state.problems,
  })
  const loading = state.phase === 'loading'
  const invalid = isDefaultsSnapshotInvalid(state)
  if (!shouldShowDefaultsButton({ phase: state.phase, buttonKind: button.kind, invalid })) return null
  const summaryLabel = formatDefaultsSummary(defaultsSummaryItemsOf(state.value, props.t), props.t)
  const label = loading
    ? props.t('defaultsButtonLoading')
    : invalid
      ? props.t('defaultsButtonInvalid')
      : button.kind === 'count'
        ? (summaryLabel !== '' ? summaryLabel : props.t('defaultsButtonCount', { count: button.count }))
        : props.t('defaultsButtonAuto')
  const warn = state.warnings.map(item => `${item.field}:${item.code}`).join('\n')
  const invalidParts = [
    ...(state.phase === 'unreadable'
      ? [props.t('defaultsUnreadableBanner')]
      : state.problems.map(item => `${item.field}:${item.code}`)),
    ...(warn !== '' ? [props.t('defaultsWarnings', { detail: warn })] : []),
    ...(state.methodConflict ? [props.t('defaultsMethodConflict')] : []),
    ...(state.methodRead === 'error' ? [props.t('defaultsMethodUnreadable')] : []),
  ]
  const tooltip = loading
    ? props.t('defaultsButtonLoading')
    : invalid
      ? invalidParts.join('\n')
      : (warn === '' ? tooltipOf(state, props.t) : `${tooltipOf(state, props.t)}\n${props.t('defaultsWarnings', { detail: warn })}`)
  const active = !loading && !invalid && button.kind === 'count'
  const triggerClass = invalid && !loading
    ? `${css.triggerButton} ${css.triggerButtonInvalid}`
    : active
      ? `${css.triggerButton} ${css.triggerButtonActive}`
      : css.triggerButton
  return (
    <Tooltip label={tooltip} side="top" portal>
      <button
        type="button"
        data-testid="deep-research-defaults"
        data-defaults-state={loading ? 'loading' : invalid ? 'invalid' : button.kind}
        aria-label={tooltip === '' ? label : `${label} — ${tooltip}`}
        onClick={props.openConfig}
        className={triggerClass}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={css.triggerIcon}>
          <path d="M1 3h10M1 6h10M1 9h10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="3.5" cy="3" r="1.4" fill="currentColor" />
          <circle cx="7" cy="6" r="1.4" fill="currentColor" />
          <circle cx="4.5" cy="9" r="1.4" fill="currentColor" />
        </svg>
        <span className={css.triggerLabel}>{label}</span>
      </button>
    </Tooltip>
  )
}
