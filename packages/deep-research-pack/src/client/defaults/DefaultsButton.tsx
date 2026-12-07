/**
 * client/defaults/DefaultsButton — composer 左侧的「研究默认」状态按钮（D50 / V5.5 零困惑显性条件）。
 *
 * 规则：纯默认自动态（且无异常）静默隐身，不把「研究默认：自动」挂在每条新消息旁；
 * 仅当存在显式默认方法 / 已设 N 项工作区默认 / 配置异常需检查时才浮现，点击直达 Hub「研究打法与偏好」。
 */
import type { ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { defaultsButtonState } from '../../lib/workspace/research-defaults.ts'
import { displayNameOf } from '../contract/builtin-display.ts'
import { AUTHORITY_LABEL, DEPTH_LABEL, FAMILY_LABEL, RECENCY_LABEL, SHAPE_LABEL } from './labels.ts'
import { useDefaults, type DefaultsSnapshot, type DefaultsStore } from './store.ts'
import css from './defaults.module.css'

/** 注入面：会话 + 同一份 store + 打开配置页签的闭包。 */
export interface DefaultsButtonInjected {
  readonly sessionId: SessionId
  readonly store: DefaultsStore
  readonly openConfig: () => void
}

/** 按钮 props。 */
export type DefaultsButtonProps =
  PropsRuntime<'conversation.input.left'>
  & PropsLocale<'deepResearchPack'>
  & DefaultsButtonInjected

function tooltipOf(
  state: DefaultsSnapshot,
  t: DefaultsButtonProps['t'],
): string {
  const lines: string[] = []
  if (state.methodDefault !== null) lines.push(t('defaultsTooltipMethod', { name: displayNameOf(state.methodDefault, t) }))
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

/** 纯判定：仅在存在非自动生效默认或配置异常时显示按钮；纯自动/加载中静默隐藏。 */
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
 * @returns 生效默认/异常胶囊，纯自动态返回 null。
 */
export function DefaultsButton(props: DefaultsButtonProps): ReactNode {
  const state = useDefaults(props.store, props.sessionId)
  const button = defaultsButtonState({
    value: state.value,
    methodDefault: state.methodDefault,
    problems: state.problems,
  })
  const loading = state.phase === 'loading'
  const unknownKeysPresent = state.warnings.some(item => item.code === 'unknown')
  const invalid = state.phase === 'unreadable' || state.problems.length > 0 || state.methodConflict || state.methodRead === 'error' || unknownKeysPresent
  if (!shouldShowDefaultsButton({ phase: state.phase, buttonKind: button.kind, invalid })) return null
  const label = loading
    ? props.t('defaultsButtonLoading')
    : invalid
      ? props.t('defaultsButtonInvalid')
      : button.kind === 'method' && button.methodDefault !== null
        ? props.t('defaultsButtonMethod', { name: displayNameOf(button.methodDefault, props.t) })
        : button.kind === 'count'
          ? props.t('defaultsButtonCount', { count: button.count })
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
  const active = !loading && !invalid && (button.kind === 'method' || button.kind === 'count')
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
