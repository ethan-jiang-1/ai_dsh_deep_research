/**
 * InheritedBaselineCard.tsx —— Act 2A 立项对齐期的「继承研究基线」淡雅卡片（V5.5 / V7）。
 *
 * 诚实机制边界：绝不偷窥或伪造 `ui-user-questions` 私有未提交草稿；
 * 仅在 `protocol.json` 尚未落盘且工作区存在生效项目默认/默认方法时，从唯一 `DefaultsStore` 读面淡雅提示；
 * 纯自动（零生效默认）或异常/加载态均静默返回 `null`（异常告警仍归 `DefaultsButton`）。
 */
import type { ReactNode } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { BUILTIN_PREFERENCES } from '../../../lib/shared/config-tables.ts'
import { displayNameOf } from '../../contract/builtin-display.ts'
import {
  AUTHORITY_LABEL,
  DEPTH_LABEL,
  FAMILY_LABEL,
  RECENCY_LABEL,
  SHAPE_LABEL,
  useDefaults,
  type DefaultsSnapshot,
  type DefaultsStore,
} from '../../contract/defaults-contract.ts'
import css from '../status.module.css'

/** 从项目默认快照折算 Act 2A 可展示的继承基线标签列表；纯自动或未就绪返回空数组。 */
export function inheritedBaselineItemsOf(
  snap: DefaultsSnapshot | null,
  t: TranslateNS<'deepResearchPack'>,
): readonly string[] {
  if (snap === null || snap.phase !== 'ready') return []
  const items: string[] = []
  if (snap.methodDefault !== null && snap.methodDefault.trim() !== '') {
    items.push(displayNameOf(snap.methodDefault, t))
  }
  const v = snap.value
  if (v.effort !== undefined) items.push(t(DEPTH_LABEL[v.effort]))
  if (v.output?.shape !== undefined) items.push(t(SHAPE_LABEL[v.output.shape]))
  if (v.output?.audience !== undefined && v.output.audience.trim() !== '') items.push(v.output.audience.trim())
  if (v.source?.families !== undefined) {
    for (const family of v.source.families) items.push(t(FAMILY_LABEL[family]))
  }
  if (v.source?.authority !== undefined) items.push(t(AUTHORITY_LABEL[v.source.authority]))
  if (v.source?.recency !== undefined) items.push(t(RECENCY_LABEL[v.source.recency]))
  return items
}

export function InheritedBaselineCard(props: {
  readonly store: DefaultsStore
  readonly sessionId: SessionId
  readonly onOpenDefaults?: (() => void) | undefined
  readonly t: TranslateNS<'deepResearchPack'>
}): ReactNode {
  const snap = useDefaults(props.store, props.sessionId)
  if (snap.phase === 'loading') return null
  const hasAlert = snap.phase === 'unreadable'
    || snap.problems.length > 0
    || snap.warnings.length > 0
    || snap.methodConflict
    || snap.methodRead === 'error'
  if (hasAlert) {
    const detail = snap.problems[0]?.detail ?? snap.warnings[0]?.detail ?? props.t('statusBaselineAlertBody')
    return (
      <section className={css.inheritedBaselineAlert} data-testid="status-inherited-baseline-alert">
        <div className={css.inheritedBaselineHead}>
          <strong className={css.warnText}>{props.t('statusBaselineAlertTitle')}</strong>
          {props.onOpenDefaults !== undefined && (
            <Button variant="ghost" size="sm" data-testid="status-baseline-fix-btn" onClick={props.onOpenDefaults}>
              {props.t('statusBaselineFixBtn')}
            </Button>
          )}
        </div>
        <div className={css.mutedInline}>{detail}</div>
      </section>
    )
  }
  const totalMethods = BUILTIN_PREFERENCES.length + (snap.methodCount ?? 0)
  const items = inheritedBaselineItemsOf(snap, props.t)
  if (items.length === 0) {
    return (
      <div className={css.methodIndexHint} data-testid="status-method-index-hint">
        {props.t('statusMethodIndexHint', { count: String(totalMethods) })}
      </div>
    )
  }
  return (
    <section className={css.inheritedBaselineCard} data-testid="status-inherited-baseline">
      <div className={css.inheritedBaselineHead}>
        <strong className={css.inheritedBaselineTitle}>{props.t('statusInheritedBaselineTitle')}</strong>
      </div>
      <div className={css.inheritedBaselineTags}>
        {items.map((label, idx) => <Tag key={`${idx}:${label}`} tone="neutral">{label}</Tag>)}
      </div>
      <div className={css.mutedInline}>{props.t('statusInheritedBaselineHint')}</div>
      <div className={css.methodIndexHint} data-testid="status-method-index-hint">
        {props.t('statusMethodIndexHint', { count: String(totalMethods) })}
      </div>
    </section>
  )
}
