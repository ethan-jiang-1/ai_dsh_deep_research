/**
 * client/defaults/DefaultsPanel — 「开题默认」统一轻量弹窗共用的面板（D50 / V7 / v3 局部调优）。
 *
 * 方法行只读（默认住方法库）；深度（原生 4 档分段直选 + 悬停/聚焦预读）/ 输出形态与目标读者 /
 * 来源类型（显性轻描边胶囊 + 滑过回显）与权威/时效可改；无保存按钮：改动即时发 host command，
 * 文本框 blur/Enter 发送；清除后提供 6 秒一键撤销。自动 = 字段省略 = 助手按题判断。
 */
import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from 'react'
import { Button, Input, Pill, SegmentedControl, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  AUTHORITIES, OUTPUT_SHAPES, RECENCIES, SOURCE_FAMILIES, hasAnyValue,
  type Authority, type DefaultsAxis, type DefaultsPatch, type DefaultsValue, type EffortBand,
  type OutputShape, type Recency, type SourceDefaults, type SourceFamily,
} from '../../../lib/workspace/research-defaults.ts'
import { BUILTIN_PREFERENCES } from '../../../lib/shared/config-tables.ts'
import type { PackTranslate } from '../../../lib/shared/i18n.ts'
import type { DeepResearchPackLocaleKey } from '../../locales.ts'
import { displayNameOf } from '../../contract/builtin-display.ts'
import { useDefaults, type DefaultsSnapshot, type DefaultsStore } from '../store.ts'
import { AUTHORITY_LABEL, FAMILY_LABEL, RECENCY_LABEL, SHAPE_LABEL } from '../labels.ts'
import { defaultsSummaryItemsOf } from './DefaultsButton.tsx'
import { SelectMenu } from './SelectMenu.tsx'
import css from '../defaults.module.css'

/** 面板 props：由 DefaultsModal 注入。 */
export interface DefaultsPanelProps {
  readonly sessionId: SessionId
  readonly store: DefaultsStore
  readonly t: PackTranslate
  /** 点击「管理方法库 ›」跳转到全局方法库面板；缺席时不渲染可点入口（BUG-452）。 */
  readonly onOpenMethodLibrary?: () => void
  /** 宽屏双列紧凑排版（供宽弹窗态使用）。 */
  readonly layout?: 'vertical' | 'compact'
  /** 嵌入弹窗态时隐藏面板内置标题与副标题（避免与 Modal 外框双标题重复）。 */
  readonly hideHeader?: boolean
}

type DepthOption = 'auto' | EffortBand
type SourceHoverTarget = 'auto' | SourceFamily

const DEPTH_SEG_ID = 'defaults-depth'
const UNDO_CLEAR_TIMEOUT_MS = 6000

const DEPTH_SEG_LABEL: Readonly<Record<DepthOption, DeepResearchPackLocaleKey>> = {
  auto: 'defaultsDepthSegAuto',
  quick: 'defaultsDepthSegQuick',
  standard: 'defaultsDepthSegStandard',
  deep: 'defaultsDepthSegDeep',
}

const DEPTH_HINT_KEY: Readonly<Record<DepthOption, DeepResearchPackLocaleKey>> = {
  auto: 'defaultsDepthHint',
  quick: 'defaultsDepthHintQuick',
  standard: 'defaultsDepthHintStandard',
  deep: 'defaultsDepthHintDeep',
}

const SOURCE_DESC_KEY: Readonly<Record<SourceHoverTarget, DeepResearchPackLocaleKey>> = {
  auto: 'defaultsSourceDescAuto',
  official: 'defaultsSourceDescOfficial',
  web: 'defaultsSourceDescWeb',
  academic: 'defaultsSourceDescAcademic',
  regulatory: 'defaultsSourceDescRegulatory',
  practitioner: 'defaultsSourceDescPractitioner',
  local: 'defaultsSourceDescLocal',
}

function parseDepthTabId(element: EventTarget | null): DepthOption | null {
  if (!(element instanceof HTMLElement)) return null
  const tab = element.closest<HTMLElement>('[role="tab"]')
  const raw = tab?.id ?? ''
  if (!raw.startsWith(`${DEPTH_SEG_ID}-`)) return null
  const value = raw.slice(DEPTH_SEG_ID.length + 1)
  if (value === 'auto' || value === 'quick' || value === 'standard' || value === 'deep') return value
  return null
}

function patchOfDefaultsValue(value: DefaultsValue): DefaultsPatch | null {
  const hasEffort = value.effort !== undefined
  const hasOutput = value.output !== undefined
  const hasSourceAxis = value.source !== undefined
  if (!hasEffort && !hasOutput && !hasSourceAxis) return null
  return {
    ...(hasEffort ? { effort: value.effort } : {}),
    ...(hasOutput ? { output: value.output } : {}),
    ...(hasSourceAxis ? { source: value.source } : {}),
  }
}

function sourcePatch(
  families: readonly SourceFamily[] | undefined,
  authority: Authority | undefined,
  recency: Recency | undefined,
): NonNullable<DefaultsPatch['source']> {
  return {
    ...families === undefined || families.length === 0 ? {} : { families },
    ...authority === undefined ? {} : { authority },
    ...recency === undefined ? {} : { recency },
  }
}

function hasSource(patch: NonNullable<DefaultsPatch['source']>): boolean {
  return patch.families !== undefined || patch.authority !== undefined || patch.recency !== undefined
}

function receiptOf(
  state: DefaultsSnapshot,
  t: PackTranslate,
): { readonly tone: 'ok' } | { readonly tone: 'warn' | 'error'; readonly text: string } | null {
  const outcome = state.outcome
  if (outcome === null) return null
  if (outcome.kind === 'ok') return { tone: 'ok' }
  if (outcome.code === 'stale') return { tone: 'warn', text: t('defaultsStale') }
  if (outcome.code === 'io') return { tone: 'error', text: t('defaultsIoError', { detail: outcome.detail ?? '' }) }
  if (outcome.code === 'invalid') return { tone: 'error', text: t('defaultsInvalidField') }
  if (outcome.code === 'unknown-keys') return { tone: 'error', text: t('defaultsUnknownKeysReceipt', { detail: outcome.detail ?? '' }) }
  return { tone: 'error', text: outcome.detail ?? outcome.code ?? '' }
}

/**
 * 项目默认块。
 * @param props - session + store + t。
 * @returns 面板。
 */
export function DefaultsPanel({ sessionId, store, t, onOpenMethodLibrary, layout = 'vertical', hideHeader = false }: DefaultsPanelProps): ReactNode {
  const compact = layout === 'compact'
  const state = useDefaults(store, sessionId)
  const [audience, setAudience] = useState(state.value.output?.audience ?? '')
  const [confirmClear, setConfirmClear] = useState(false)
  const [undoPatch, setUndoPatch] = useState<DefaultsPatch | null>(null)
  const [depthPreview, setDepthPreview] = useState<DepthOption | null>(null)
  const [sourcePreview, setSourcePreview] = useState<SourceHoverTarget | null>(null)
  const audienceComposingRef = useRef(false)
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  const activeSessionRef = useRef(sessionId)
  activeSessionRef.current = sessionId

  const clearUndo = (): void => {
    if (undoTimerRef.current !== null) {
      clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    setUndoPatch(null)
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (undoTimerRef.current !== null) clearTimeout(undoTimerRef.current)
    }
  }, [])

  useEffect(() => {
    setAudience(state.value.output?.audience ?? '')
  }, [sessionId, state.value.output?.audience])

  // 二次确认与撤销备份均属本会话瞬态：切 sessionId 必须复位，否则 B 会话首点即清空（BUG-399）。
  useEffect(() => {
    setConfirmClear(false)
    clearUndo()
    setDepthPreview(null)
    setSourcePreview(null)
  }, [sessionId])

  const busy = state.pending || state.phase === 'loading'
  const loadBlocked = state.phase === 'loading' || state.phase === 'unreadable'
  const effort: DepthOption = state.value.effort ?? 'auto'
  const output = state.value.output
  const shape = output?.shape
  const source = state.value.source
  const families = source?.families ?? []
  const authority = source?.authority
  const recency = source?.recency
  const problems = state.problems
  const warnings = state.warnings
  const unknownKeysPresent = warnings.some(item => item.code === 'unknown')
  // BUG-666：store 已用 writeQueues 串行排队，pending 期间不得把兄弟控件整块置灰吞掉 onBlur 后的点击。
  const controlsDisabled = loadBlocked || unknownKeysPresent
  useEffect(() => {
    if (controlsDisabled) {
      setDepthPreview(null)
      setSourcePreview(null)
    }
  }, [controlsDisabled])
  const receipt = receiptOf(state, t)

  const apply = (patch: DefaultsPatch): void => {
    setConfirmClear(false)
    clearUndo()
    void store.setPatch(sessionId, patch)
  }
  const unset = (fields: readonly DefaultsAxis[]): void => {
    setConfirmClear(false)
    clearUndo()
    void store.unset(sessionId, fields)
  }

  // BUG-934：pending 期间控件仍可点（BUG-666），source 轴在任务执行时用最新快照派生。
  type SourceDraft = {
    readonly families?: readonly SourceFamily[] | undefined
    readonly authority?: Authority | undefined
    readonly recency?: Recency | undefined
  }
  const applySource = (derive: (currentSource: SourceDefaults | undefined) => SourceDraft): void => {
    setConfirmClear(false)
    clearUndo()
    void store.setPatch(sessionId, (latest) => {
      const next = derive(latest.value.source)
      const patch = sourcePatch(next.families, next.authority, next.recency)
      return hasSource(patch) ? { source: patch } : null
    })
  }
  const applyOutput = (derive: (currentOutput: DefaultsValue['output']) => DefaultsValue['output']): void => {
    setConfirmClear(false)
    clearUndo()
    void store.setPatch(sessionId, (latest) => {
      const next = derive(latest.value.output)
      const hasShape = next?.shape !== undefined
      const hasAudience = next?.audience !== undefined && next.audience !== ''
      if (!hasShape && !hasAudience) return null
      return {
        output: {
          ...(hasShape ? { shape: next.shape } : {}),
          ...(hasAudience ? { audience: next.audience } : {}),
        },
      }
    }, { unsetAxis: 'output' })
  }
  const commitAudience = (overrideText?: string): void => {
    const next = (overrideText ?? audience).trim()
    // pending 期间磁盘快照尚未更新，禁止拿旧快照短路吞掉紧随其后的清空/改写请求。
    if (!state.pending && next === (state.value.output?.audience ?? '')) {
      if (audience !== next) setAudience(next)
      return
    }
    applyOutput(current => ({
      ...(current?.shape === undefined ? {} : { shape: current.shape }),
      ...(next === '' ? {} : { audience: next }),
    }))
  }
  const changeFamilies = (family: SourceFamily): void => {
    applySource((currentSource) => {
      const current = currentSource?.families ?? []
      const next = current.includes(family) ? current.filter(item => item !== family) : [...current, family]
      return { families: next, authority: currentSource?.authority, recency: currentSource?.recency }
    })
  }

  const handleDepthHover = (event: MouseEvent<HTMLDivElement> | FocusEvent<HTMLDivElement>): void => {
    const hit = parseDepthTabId(event.target)
    if (hit !== null) setDepthPreview(hit)
  }
  const handleDepthBlur = (event: FocusEvent<HTMLDivElement>): void => {
    const next = event.relatedTarget
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) setDepthPreview(null)
  }

  const totalMethodCount = BUILTIN_PREFERENCES.length + (state.methodCount ?? 0)
  const guidanceText = state.methodDefault !== null
    ? t('defaultsMethodGuidanceDefault', { name: displayNameOf(state.methodDefault, t), count: String(totalMethodCount) })
    : t('defaultsMethodGuidanceCount', { count: String(totalMethodCount) })

  const activeDepthPreview = depthPreview !== null && depthPreview !== effort ? depthPreview : null
  const depthHintText = activeDepthPreview !== null
    ? t('defaultsDepthPreview', { label: t(DEPTH_SEG_LABEL[activeDepthPreview]), hint: t(DEPTH_HINT_KEY[activeDepthPreview]) })
    : t(DEPTH_HINT_KEY[effort])

  const sourceEchoText = sourcePreview !== null
    ? t(SOURCE_DESC_KEY[sourcePreview])
    : families.length > 0
      ? t('defaultsSourceEchoSelected', { items: families.map(f => t(FAMILY_LABEL[f])).join(t('listSeparator')) })
      : t('defaultsSourceEchoIdle')

  const summaryItems = defaultsSummaryItemsOf(state.value, t)
  const summaryReadable = summaryItems.length > 0
    ? `${summaryItems.slice(0, 3).join(' · ')}${summaryItems.length > 3 ? ` +${String(summaryItems.length - 3)}` : ''}`
    : ''
  const isOkReceipt = receipt?.tone === 'ok'
  const showUndo = undoPatch !== null && summaryItems.length === 0 && !controlsDisabled
  const statusLineText = isOkReceipt
    ? (summaryItems.length > 0 ? t('defaultsStatusSavedSummary', { summary: summaryReadable }) : t('defaultsStatusCleared'))
    : summaryItems.length > 0
      ? t('defaultsStatusSummary', { summary: summaryReadable })
      : t('defaultsStatusAllAuto')
  const statusToneClass = isOkReceipt
    ? css.statusTextOk
    : summaryItems.length > 0
      ? css.statusTextModified
      : css.statusTextIdle

  const clearDisabled = loadBlocked
    || (!confirmClear && state.value.effort === undefined && state.value.output === undefined && state.value.source === undefined && problems.length === 0 && warnings.length === 0 && audience.trim() === '')

  const handleClearClick = (): void => {
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    const targetSession = sessionId
    const backup = patchOfDefaultsValue(state.value)
    setConfirmClear(false)
    clearUndo()
    void store.clear(targetSession).then(() => {
      if (!mountedRef.current || activeSessionRef.current !== targetSession) return
      const settled = store.getSnapshot(targetSession)
      if (settled.outcome?.kind === 'ok' && !hasAnyValue(settled.value)) {
        setAudience('')
        if (backup !== null) {
          setUndoPatch(backup)
          undoTimerRef.current = setTimeout(() => {
            if (mountedRef.current) setUndoPatch(null)
            undoTimerRef.current = null
          }, UNDO_CLEAR_TIMEOUT_MS)
        }
      } else {
        setAudience(settled.value.output?.audience ?? '')
      }
    })
  }

  const handleUndoClear = (): void => {
    if (undoPatch === null || controlsDisabled) return
    const restore = undoPatch
    clearUndo()
    void store.setPatch(sessionId, restore)
  }

  return (
    <section
      data-testid="defaults-panel"
      data-defaults-revision={state.revision}
      data-defaults-pending={busy}
      className={`${css.panel}${compact ? ` ${css.panelCompact}` : ''}`}
    >
      {!hideHeader && (
        <>
          <div className={css.headerRow}>
            <strong className={css.title}>{t('defaultsTitle')}</strong>
            <Tag tone="info">{t('defaultsBadge')}</Tag>
            {compact && <span className={css.subtitleInline} title={t('defaultsSubtitle')}>{t('defaultsSubtitle')}</span>}
          </div>
          {!compact && <div className={css.subtitle}>{t('defaultsSubtitle')}</div>}
        </>
      )}

      {state.phase === 'unreadable' ? (
        <div role="alert" className={`${css.bannerError} ${css.bannerRow}`}>
          <span>{t('defaultsUnreadableBanner')}</span>
          <Button variant="ghost" size="sm" onClick={() => { void store.refresh(sessionId) }}>{t('retry')}</Button>
        </div>
      ) : problems.length > 0 ? (
        <div role="alert" className={css.bannerError}>
          {t('defaultsInvalidBanner', { detail: problems.map(item => `${item.field}:${item.code}`).join('; ') })}
        </div>
      ) : null}
      {warnings.length > 0 ? (
        <div role="status" data-testid="defaults-warnings" className={css.bannerWarn}>
          {t('defaultsWarnings', {
            detail: warnings.every(item => item.code === 'unknown')
              ? warnings.map(item => item.field).join(t('listSeparator'))
              : warnings.map(item => `${item.field}:${item.code}`).join('; '),
          })}
        </div>
      ) : null}
      {state.methodConflict ? (
        <div role="alert" data-testid="defaults-method-conflict" className={`${css.bannerError} ${css.bannerRow}`}>
          <span>{t('defaultsMethodConflict')}</span>
          {onOpenMethodLibrary !== undefined && (
            <Button variant="ghost" size="sm" onClick={onOpenMethodLibrary}>{t('defaultsMethodLibraryLink')}</Button>
          )}
        </div>
      ) : state.methodRead === 'error' ? (
        <div role="alert" data-testid="defaults-method-unreadable" className={`${css.bannerError} ${css.bannerRow}`}>
          <span>{t('defaultsMethodUnreadable')}</span>
          <Button variant="ghost" size="sm" onClick={() => { void store.refresh(sessionId) }}>{t('retry')}</Button>
        </div>
      ) : null}

      <div className={css.guidanceBar} data-testid="defaults-method-guidance">
        <span className={css.guidanceText}>{guidanceText}</span>
        {onOpenMethodLibrary !== undefined && (
          <button
            type="button"
            data-testid="defaults-method-library-link"
            className={css.methodLink}
            onClick={onOpenMethodLibrary}
          >
            {t('defaultsMethodLibraryLink')}
          </button>
        )}
      </div>

      <div className={compact ? css.compactGrid : css.verticalStack}>
        <div className={css.fieldGroup}>
          <div className={css.fieldLabelLine}>
            <span id="defaults-depth-label" className={css.fieldLabel}>{t('defaultsDepth')}</span>
            <span className={`${css.fieldSub}${effort !== 'auto' ? ` ${css.fieldSubActive}` : ''}`}>
              {effort === 'auto'
                ? t('defaultsDepthStatusAuto')
                : t('defaultsDepthStatusFixed', { label: t(DEPTH_SEG_LABEL[effort]) })}
            </span>
          </div>
          <div
            role="group"
            aria-labelledby="defaults-depth-label"
            data-testid="defaults-depth"
            data-value={effort}
            data-modified={effort !== 'auto' ? 'true' : undefined}
            aria-describedby="defaults-depth-hint"
            className={`${css.depthSegmentedWrap}${effort !== 'auto' ? ` ${css.depthSegmentedModified}` : ''}`}
            onMouseOver={handleDepthHover}
            onMouseLeave={() => { setDepthPreview(null) }}
            onFocus={handleDepthHover}
            onBlur={handleDepthBlur}
          >
            <SegmentedControl<DepthOption>
              id={DEPTH_SEG_ID}
              value={effort}
              disabled={controlsDisabled}
              label={t('defaultsDepth')}
              className={css.depthSegmented}
              options={[
                { value: 'auto', label: t('defaultsDepthSegAuto') },
                { value: 'quick', label: t('defaultsDepthSegQuick') },
                { value: 'standard', label: t('defaultsDepthSegStandard') },
                { value: 'deep', label: t('defaultsDepthSegDeep') },
              ]}
              onChange={(value) => {
                if (value === 'auto') unset(['effort'])
                else apply({ effort: value })
              }}
            />
          </div>
          <div
            id="defaults-depth-hint"
            className={`${css.dynamicHint}${activeDepthPreview !== null ? ` ${css.dynamicHintPreview}` : ''}`}
          >
            {depthHintText}
          </div>
        </div>

        <div className={css.twoColGrid}>
          <div className={css.fieldGroup}>
            <label htmlFor="defaults-output-shape-trigger" className={css.fieldLabel}>{t('defaultsOutput')}</label>
            <SelectMenu
              id="defaults-output-shape-trigger"
              testId="defaults-output-shape"
              ariaLabel={t('defaultsOutput')}
              value={shape ?? 'auto'}
              modified={shape !== undefined}
              disabled={controlsDisabled}
              options={[
                { value: 'auto', label: t('defaultsShapeAuto') },
                ...OUTPUT_SHAPES.map(item => ({ value: item, label: t(SHAPE_LABEL[item]) })),
              ]}
              onChange={(value) => {
                applyOutput((current) => {
                  const effectiveAudience = current?.audience !== undefined && current.audience !== '' ? current.audience : undefined
                  if (value === 'auto') {
                    return effectiveAudience === undefined ? undefined : { audience: effectiveAudience }
                  }
                  return { shape: value as OutputShape, ...(effectiveAudience === undefined ? {} : { audience: effectiveAudience }) }
                })
              }}
            />
          </div>

          <div className={css.fieldGroup}>
            <div className={css.fieldLabelLine}>
              <label htmlFor="defaults-audience-input" className={css.fieldLabel}>{t('defaultsAudience')}</label>
              <span className={css.fieldSub}>{t('defaultsAudienceOptional')}</span>
            </div>
            <div className={css.inputWrap}>
              <Input
                id="defaults-audience-input"
                data-testid="defaults-audience"
                data-modified={audience.trim() !== '' ? 'true' : undefined}
                aria-label={t('defaultsAudience')}
                placeholder={t('defaultsAudiencePlaceholder')}
                value={audience}
                disabled={controlsDisabled}
                maxLength={200}
                onChange={(event) => { setAudience(event.currentTarget.value) }}
                onBlur={() => { commitAudience() }}
                onCompositionStart={() => { audienceComposingRef.current = true }}
                onCompositionEnd={() => { audienceComposingRef.current = false }}
                onKeyDown={(event) => {
                  const composing = audienceComposingRef.current
                    || event.nativeEvent.isComposing
                    || Reflect.get(event.nativeEvent, 'keyCode') === 229
                  if (event.key !== 'Enter' || composing) return
                  event.preventDefault()
                  event.currentTarget.blur()
                }}
                className={`${css.audienceInput}${audience.trim() !== '' ? ` ${css.audienceInputModified}` : ''}`}
              />
              {audience.trim() !== '' && !controlsDisabled && (
                <button
                  type="button"
                  data-testid="defaults-audience-clear"
                  aria-label={t('defaultsAudienceClearAria')}
                  className={css.inputClearBtn}
                  onMouseDown={(event) => { event.preventDefault() }}
                  onClick={() => {
                    setAudience('')
                    commitAudience('')
                  }}
                >
                  ×
                </button>
              )}
            </div>
          </div>
        </div>

        {!compact && <div className={css.hairline} aria-hidden="true" />}

        <div className={css.fieldGroup}>
          <div className={css.fieldLabelLine}>
            <span id="defaults-source-label" className={css.fieldLabel}>{t('defaultsSource')}</span>
            <span className={`${css.fieldSub}${families.length > 0 ? ` ${css.fieldSubActive}` : ''}`}>
              {families.length > 0
                ? t('defaultsSourceSelectedCount', { count: String(families.length) })
                : t('defaultsSourceMultiHint')}
            </span>
          </div>
          <div
            role="group"
            aria-labelledby="defaults-source-label"
            aria-describedby="defaults-source-hint"
            className={css.rowWrap}
          >
            <Pill
              active={families.length === 0}
              data-testid="defaults-source-auto"
              aria-pressed={families.length === 0}
              aria-label={t('defaultsSourceAuto')}
              title={t('defaultsSourceDescAuto')}
              disabled={controlsDisabled}
              className={`${css.sourcePill} ${css.sourceAutoPill}`}
              onMouseEnter={() => { setSourcePreview('auto') }}
              onMouseLeave={() => { setSourcePreview(null) }}
              onFocus={() => { setSourcePreview('auto') }}
              onBlur={() => { setSourcePreview(null) }}
              onClick={() => { applySource(currentSource => ({ authority: currentSource?.authority, recency: currentSource?.recency })) }}
            >
              {t('defaultsSourceAuto')}
            </Pill>
            {SOURCE_FAMILIES.map((family) => {
              const selected = families.includes(family)
              return (
                <Pill
                  key={family}
                  active={selected}
                  data-testid={`defaults-source-${family}`}
                  aria-pressed={selected}
                  aria-label={t(FAMILY_LABEL[family])}
                  title={t(SOURCE_DESC_KEY[family])}
                  disabled={controlsDisabled}
                  className={`${css.sourcePill}${selected ? ` ${css.sourcePillSelected}` : ''}`}
                  onMouseEnter={() => { setSourcePreview(family) }}
                  onMouseLeave={() => { setSourcePreview(null) }}
                  onFocus={() => { setSourcePreview(family) }}
                  onBlur={() => { setSourcePreview(null) }}
                  onClick={() => { changeFamilies(family) }}
                >
                  {selected && <span aria-hidden="true" className={css.sourceCheck}>✓</span>}
                  {t(FAMILY_LABEL[family])}
                </Pill>
              )
            })}
          </div>
          <div
            id="defaults-source-hint"
            className={`${css.dynamicHint}${sourcePreview !== null ? ` ${css.dynamicHintPreview}` : ''}`}
          >
            {sourceEchoText}
          </div>
        </div>

        <div className={css.twoColGrid}>
          <div className={css.fieldGroup}>
            <label htmlFor="defaults-authority-trigger" className={css.subLabel}>{t('defaultsAuthority')}</label>
            <SelectMenu
              id="defaults-authority-trigger"
              testId="defaults-authority"
              ariaLabel={t('defaultsAuthority')}
              value={authority ?? 'auto'}
              modified={authority !== undefined}
              disabled={controlsDisabled}
              options={[
                { value: 'auto', label: t('defaultsAuthorityAuto') },
                ...AUTHORITIES.map(item => ({ value: item, label: t(AUTHORITY_LABEL[item]) })),
              ]}
              onChange={(value) => {
                applySource(currentSource => ({
                  families: currentSource?.families,
                  authority: value === 'auto' ? undefined : value as Authority,
                  recency: currentSource?.recency,
                }))
              }}
            />
          </div>

          <div className={css.fieldGroup}>
            <label htmlFor="defaults-recency-trigger" className={css.subLabel}>{t('defaultsRecency')}</label>
            <SelectMenu
              id="defaults-recency-trigger"
              testId="defaults-recency"
              ariaLabel={t('defaultsRecency')}
              value={recency ?? 'auto'}
              modified={recency !== undefined}
              disabled={controlsDisabled}
              className={css.controlGrow}
              options={[
                { value: 'auto', label: t('defaultsRecencyAuto') },
                ...RECENCIES.map(item => ({ value: item, label: t(RECENCY_LABEL[item]) })),
              ]}
              onChange={(value) => {
                applySource(currentSource => ({
                  families: currentSource?.families,
                  authority: currentSource?.authority,
                  recency: value === 'auto' ? undefined : value as Recency,
                }))
              }}
            />
          </div>
        </div>
      </div>

      {receipt !== null && receipt.tone !== 'ok' ? (
        <div
          role="status"
          data-testid="defaults-receipt"
          className={receipt.tone === 'warn' ? css.bannerWarn : css.bannerError}
        >
          {receipt.text}
        </div>
      ) : null}

      <div
        role="status"
        data-testid={isOkReceipt ? 'defaults-receipt' : 'defaults-status-line'}
        className={css.statusSlot}
      >
        <span className={statusToneClass}>{statusLineText}</span>
        {showUndo && (
          <button
            type="button"
            data-testid="defaults-undo-clear"
            className={css.undoLink}
            onClick={handleUndoClear}
          >
            {t('defaultsUndoClear')}
          </button>
        )}
      </div>

      <div className={css.footerActions}>
        <Button
          variant={confirmClear ? 'primary' : 'outline'}
          size="sm"
          data-testid="defaults-clear"
          disabled={clearDisabled}
          onClick={handleClearClick}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && confirmClear) {
              event.preventDefault()
              setConfirmClear(false)
            }
          }}
          className={confirmClear ? undefined : css.clearButton}
        >
          {t(confirmClear ? 'defaultsClearConfirm' : 'defaultsClear')}
        </Button>
        {confirmClear && (
          <Button
            variant="ghost"
            size="sm"
            data-testid="defaults-clear-cancel"
            disabled={loadBlocked}
            onClick={() => { setConfirmClear(false) }}
          >
            {t('cancel')}
          </Button>
        )}
        <span className={css.footerSave}>{t('defaultsFooterSave')}</span>
      </div>
    </section>
  )
}
