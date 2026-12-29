import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, DisclosureRow, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { BUILT_IN_LENSES, filterLenses, type LensSpec } from '../../../lib/workspace/runs-catalog.ts'
import type { CockpitLocaleKey } from '../../locales/zh-cockpit.ts'
import { HubSearchInput } from './HubSearchInput.tsx'
import css from '../hub.module.css'

export type LensesViewProps = PropsLocale<'deepResearchPack'>

function lensField(t: PropsLocale<'deepResearchPack'>['t'], id: string, field: string): string {
  return t(`lens_${id}_${field}` as CockpitLocaleKey)
}

/** 8 种内置分析视角只读参考目录（支持检索与一键复制使用提示，不自动起会话）。 */
export function LensesView({ t }: LensesViewProps): ReactNode {
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Readonly<Record<string, boolean>>>({})
  const [copyFeedback, setCopyFeedback] = useState<{ readonly id: string; readonly state: 'copied' | 'failed' } | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
  }, [])

  const setTimedFeedback = (id: string, state: 'copied' | 'failed'): void => {
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
    setCopyFeedback({ id, state })
    copyTimerRef.current = setTimeout(() => {
      setCopyFeedback(current => (current?.id === id && current.state === state ? null : current))
      copyTimerRef.current = null
    }, 2000)
  }

  const copyPrompt = (id: string, prompt: string): void => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined || typeof clipboard.writeText !== 'function') {
      setTimedFeedback(id, 'failed')
      return
    }
    void clipboard.writeText(prompt).then(
      () => { setTimedFeedback(id, 'copied') },
      () => { setTimedFeedback(id, 'failed') },
    )
  }

  const textOf = (lens: LensSpec): string => [
    lensField(t, lens.id, 'name'),
    lensField(t, lens.id, 'when'),
    lensField(t, lens.id, 'seek'),
  ].join(' ')
  const lenses = filterLenses(BUILT_IN_LENSES, query, textOf)

  const toggle = (id: string) => {
    setExpanded(prev => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div>
      <div className={css.toolbar}>
        <HubSearchInput value={query} placeholder={t('hubSearchLenses')} onChange={setQuery} />
      </div>

      {lenses.length === 0 ? (
        <div className={css.emptyState}>{t('hubLensesEmpty')}</div>
      ) : (
        <div className={css.grid}>
          {lenses.map((lens) => {
            const name = lensField(t, lens.id, 'name')
            const when = lensField(t, lens.id, 'when')
            const seek = lensField(t, lens.id, 'seek')
            const verify = lensField(t, lens.id, 'verify')
            const frame = lensField(t, lens.id, 'frame')
            const refuse = lensField(t, lens.id, 'refuse')
            const bias = lensField(t, lens.id, 'bias')
            const blindSpots = lensField(t, lens.id, 'blindSpots')
            const isOpen = expanded[lens.id] === true
            const sep = t('labelSeparator')
            const pairedNames = lens.pairsWith.map(pairId => lensField(t, pairId, 'name')).join(' / ')
            const copyState = copyFeedback?.id === lens.id ? copyFeedback.state : 'idle'
            const prompt = t('hubLensPrompt', { name, id: lens.id })
            return (
              <article key={lens.id} className={css.card}>
                <div className={css.cardTop}>
                  <div className={css.cardTitle}>{name}</div>
                  <Tag tone="neutral">{lens.id}</Tag>
                </div>
                <div className={css.lensDesc}>
                  <strong>{t('hubLensWhen')}{sep}</strong>{when}
                </div>
                <div className={css.lensPairs}>
                  {t('hubLensPairs')}{sep}{pairedNames}
                </div>
                <DisclosureRow
                  icon={<span aria-hidden="true">◎</span>}
                  title={t('hubLensDetailToggle')}
                  open={isOpen}
                  expandable
                  expandOnRowClick
                  onToggle={() => { toggle(lens.id) }}
                >
                  <div className={css.lensDetails}>
                    <div className={css.lensDetailRow}><strong>{t('hubLensSeek')}{sep}</strong>{seek}</div>
                    <div className={css.lensDetailRow}><strong>{t('hubLensVerify')}{sep}</strong>{verify}</div>
                    <div className={css.lensDetailRow}><strong>{t('hubLensFrame')}{sep}</strong>{frame}</div>
                    <div className={css.lensDetailRow}><strong>{t('hubLensRefuse')}{sep}</strong>{refuse}</div>
                    <div className={css.lensDetailRow}><strong>{t('hubLensBias')}{sep}</strong>{bias}</div>
                    <div className={css.lensDetailRow}><strong>{t('hubLensBlindSpots')}{sep}</strong>{blindSpots}</div>
                  </div>
                </DisclosureRow>
                <div className={css.cardFooter}>
                  <Button
                    variant="outline"
                    size="sm"
                    data-testid="lens-copy-prompt-btn"
                    data-copy-state={copyState}
                    aria-label={`${t('hubLensCopyPrompt')}: ${name}`}
                    onClick={() => { copyPrompt(lens.id, prompt) }}
                  >
                    {copyState === 'copied'
                      ? t('hubLensCopied')
                      : copyState === 'failed'
                        ? t('hubLensCopyFailed')
                        : t('hubLensCopyPrompt')}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
