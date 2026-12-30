/**
 * client/defaults/DefaultsPanel — 「方法与档案 › 开题默认」与轻量弹窗共用的「开题默认」面板（D50 / V7）。
 *
 * 方法行只读（默认住方法库）；深度/输出/来源可改；无保存按钮：select 变更即发 host command，
 * 文本框 blur/Enter 发送；按钮与面板共用 `DefaultsStore`。自动 = 字段省略 = Lead 判断。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Input, Pill, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  AUTHORITIES, OUTPUT_SHAPES, RECENCIES, SOURCE_FAMILIES,
  type Authority, type DefaultsAxis, type DefaultsPatch, type DefaultsValue, type EffortBand,
  type OutputShape, type Recency, type SourceDefaults, type SourceFamily,
} from '../../../lib/workspace/research-defaults.ts'
import type { PackTranslate } from '../../../lib/shared/i18n.ts'
import { useDefaults, type DefaultsSnapshot, type DefaultsStore } from '../store.ts'
import { AUTHORITY_LABEL, FAMILY_LABEL, RECENCY_LABEL, SHAPE_LABEL } from '../labels.ts'
import { SelectMenu } from './SelectMenu.tsx'
import css from '../defaults.module.css'

/** 面板 props：由 ResearchHubPanel 注入。 */
export interface DefaultsPanelProps {
  readonly sessionId: SessionId
  readonly store: DefaultsStore
  readonly t: PackTranslate
  /** 点击「管理方法库 ›」跳转到方法与档案的方法库页签；缺席时不渲染可点入口（BUG-452）。 */
  readonly onOpenMethodLibrary?: () => void
  /** 宽屏双列紧凑排版（供方法与档案页签使用）。 */
  readonly layout?: 'vertical' | 'compact'
  /** 嵌入弹窗态时隐藏面板内置标题与副标题（避免与 Modal 外框双标题重复）。 */
  readonly hideHeader?: boolean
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

function receiptOf(state: DefaultsSnapshot, t: PackTranslate): { tone: 'ok' | 'warn' | 'error'; text: string } | null {
  const outcome = state.outcome
  if (outcome === null) return null
  if (outcome.kind === 'ok') return { tone: 'ok', text: t('defaultsSaved', { revision: outcome.revision ?? state.revision }) }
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
  const audienceComposingRef = useRef(false)
  useEffect(() => {
    setAudience(state.value.output?.audience ?? '')
  }, [sessionId, state.value.output?.audience])
  // 二次确认是**本会话的**瞬态：切 sessionId 必须复位，否则 B 会话首点即清空 B 的研究默认（BUG-399）。
  useEffect(() => {
    setConfirmClear(false)
  }, [sessionId])
  const busy = state.pending || state.phase === 'loading'
  const loadBlocked = state.phase === 'loading' || state.phase === 'unreadable'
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
  const receipt = receiptOf(state, t)

  const apply = (patch: DefaultsPatch): void => { setConfirmClear(false); void store.setPatch(sessionId, patch) }
  const unset = (fields: readonly DefaultsAxis[]): void => { setConfirmClear(false); void store.unset(sessionId, fields) }
  // BUG-934：pending 期间控件仍可点（BUG-666），source 轴不能拿渲染闭包里的 families/authority/recency
  // 算下一次 patch——排队函数形式，在任务真正执行时用最新快照派生（并决定是否整轴 unset）。
  type SourceDraft = {
    readonly families?: readonly SourceFamily[] | undefined
    readonly authority?: Authority | undefined
    readonly recency?: Recency | undefined
  }
  const applySource = (derive: (currentSource: SourceDefaults | undefined) => SourceDraft): void => {
    setConfirmClear(false)
    void store.setPatch(sessionId, (latest) => {
      const next = derive(latest.value.source)
      const patch = sourcePatch(next.families, next.authority, next.recency)
      return hasSource(patch) ? { source: patch } : null
    })
  }
  const applyOutput = (derive: (currentOutput: DefaultsValue['output']) => DefaultsValue['output']): void => {
    setConfirmClear(false)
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
  const commitAudience = (): void => {
    const next = audience.trim()
    if (next === (state.value.output?.audience ?? '')) {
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
        <span>{t('defaultsMethodGuidance')}</span>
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
        <div className={css.row}>
          <span className={css.label}>{t('defaultsDepth')}</span>
          <SelectMenu
            testId="defaults-depth"
            ariaLabel={t('defaultsDepth')}
            value={state.value.effort ?? 'auto'}
            disabled={controlsDisabled}
            options={[
              { value: 'auto', label: t('defaultsDepthAuto') },
              { value: 'quick', label: t('defaultsDepthQuick') },
              { value: 'standard', label: t('defaultsDepthStandard') },
              { value: 'deep', label: t('defaultsDepthDeep') },
            ]}
            onChange={(value) => {
              if (value === 'auto') unset(['effort'])
              else apply({ effort: value as EffortBand })
            }}
          />
          {!compact && <><span /><span className={css.hint}>{t('defaultsDepthHint')}</span></>}
        </div>

        <div className={css.row}>
          <span className={css.label}>{t('defaultsOutput')}</span>
          <div className={css.rowFlex}>
            <SelectMenu
              testId="defaults-output-shape"
              ariaLabel={t('defaultsOutput')}
              value={shape ?? 'auto'}
              disabled={controlsDisabled}
              className={css.controlFixed}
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
            <div className={css.audienceGroup}>
              <span className={css.labelNowrap}>{t('defaultsAudience')}</span>
              <Input
                data-testid="defaults-audience"
                aria-label={t('defaultsAudience')}
                placeholder={t('defaultsAudiencePlaceholder')}
                value={audience}
                disabled={controlsDisabled}
                maxLength={200}
                onChange={(event) => { setAudience(event.currentTarget.value) }}
                onBlur={commitAudience}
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
                className={css.controlGrow ?? ''}
              />
            </div>
          </div>
        </div>

        <div className={css.row}>
          <span className={css.label}>{t('defaultsSource')}</span>
          <div className={css.rowWrap}>
            <Button
              variant="ghost"
              size="sm"
              data-testid="defaults-source-auto"
              disabled={controlsDisabled}
              onClick={() => { applySource(currentSource => ({ authority: currentSource?.authority, recency: currentSource?.recency })) }}
            >
              {t('defaultsSourceAuto')}
            </Button>
            {SOURCE_FAMILIES.map((family) => {
              const selected = families.includes(family)
              return (
                <Pill
                  key={family}
                  active={selected}
                  data-testid={`defaults-source-${family}`}
                  aria-pressed={selected}
                  aria-label={t(FAMILY_LABEL[family])}
                  disabled={controlsDisabled}
                  onClick={() => { changeFamilies(family) }}
                >
                  {t(FAMILY_LABEL[family])}
                </Pill>
              )
            })}
          </div>
        </div>

        <div className={compact ? css.subRowCompact : css.subRow}>
          <span className={css.label}>{t('defaultsAuthority')}</span>
          <SelectMenu
            testId="defaults-authority"
            ariaLabel={t('defaultsAuthority')}
            value={authority ?? 'auto'}
            disabled={controlsDisabled}
            className={css.controlAuthority}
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
          <span className={css.labelSpaced}>{t('defaultsRecency')}</span>
          <SelectMenu
            testId="defaults-recency"
            ariaLabel={t('defaultsRecency')}
            value={recency ?? 'auto'}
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

      {receipt !== null ? (
        <div
          role="status"
          data-testid="defaults-receipt"
          className={receipt.tone === 'ok' ? css.bannerOk : receipt.tone === 'warn' ? css.bannerWarn : css.bannerError}
        >
          {receipt.text}
        </div>
      ) : null}

      <div className={css.footerActions}>
        <Button
          variant={confirmClear ? 'primary' : 'outline'}
          size="sm"
          data-testid="defaults-clear"
          disabled={loadBlocked || (!confirmClear && state.value.effort === undefined && state.value.output === undefined && state.value.source === undefined && problems.length === 0 && warnings.length === 0 && audience.trim() === '')}
          onClick={() => {
            if (!confirmClear) { setConfirmClear(true); return }
            setConfirmClear(false)
            setAudience('')
            void store.clear(sessionId)
          }}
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
      {!compact && (
        <div className={css.footerNotes}>
          <span>{t('defaultsFooterAuto')}</span>
          <span>{t('defaultsFooterScope')}</span>
        </div>
      )}
    </section>
  )
}
