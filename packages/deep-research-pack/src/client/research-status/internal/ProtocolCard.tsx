import { useState, type ReactNode } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RunLensesResolution } from '../../../lib/run/evidence-matrix.ts'
import type { ProtocolFace } from '../../../lib/run/protocol-fold.ts'
import type { Authority, EffortBand, OutputShape, Recency, SourceFamily } from '../../../lib/workspace/research-defaults.ts'
import { displayNameOf } from '../../contract/builtin-display.ts'
import { AUTHORITY_LABEL, DEPTH_LABEL, FAMILY_LABEL, RECENCY_LABEL, SHAPE_LABEL } from '../../contract/defaults-contract.ts'
import type { BlueprintTrack } from '../status-state.ts'
import css from '../status.module.css'

const LENS_LOCALE_KEYS = {
  official: { name: 'lens_official_name', when: 'lens_official_when', verify: 'lens_official_verify', blindSpots: 'lens_official_blindSpots' },
  academic: { name: 'lens_academic_name', when: 'lens_academic_when', verify: 'lens_academic_verify', blindSpots: 'lens_academic_blindSpots' },
  adversarial: { name: 'lens_adversarial_name', when: 'lens_adversarial_when', verify: 'lens_adversarial_verify', blindSpots: 'lens_adversarial_blindSpots' },
  quant: { name: 'lens_quant_name', when: 'lens_quant_when', verify: 'lens_quant_verify', blindSpots: 'lens_quant_blindSpots' },
  practitioner: { name: 'lens_practitioner_name', when: 'lens_practitioner_when', verify: 'lens_practitioner_verify', blindSpots: 'lens_practitioner_blindSpots' },
  historical: { name: 'lens_historical_name', when: 'lens_historical_when', verify: 'lens_historical_verify', blindSpots: 'lens_historical_blindSpots' },
  structural: { name: 'lens_structural_name', when: 'lens_structural_when', verify: 'lens_structural_verify', blindSpots: 'lens_structural_blindSpots' },
  regulatory: { name: 'lens_regulatory_name', when: 'lens_regulatory_when', verify: 'lens_regulatory_verify', blindSpots: 'lens_regulatory_blindSpots' },
} as const

function lensLocaleRowOf(id: string) {
  return Object.prototype.hasOwnProperty.call(LENS_LOCALE_KEYS, id)
    ? LENS_LOCALE_KEYS[id as keyof typeof LENS_LOCALE_KEYS]
    : null
}

function protocolStatusText(status: string, t: TranslateNS<'deepResearchPack'>): string {
  if (status === 'approved') return t('statusProtocolApproved')
  if (status === 'draft') return t('statusProtocolDraft')
  if (status === 'superseded') return t('statusProtocolSuperseded')
  return status
}

function protocolEffortText(band: string, t: TranslateNS<'deepResearchPack'>): string {
  const key = (DEPTH_LABEL as Readonly<Record<string, typeof DEPTH_LABEL[EffortBand]>>)[band]
  return key !== undefined ? t(key) : band
}

function protocolScopeText(
  scope: NonNullable<NonNullable<ProtocolFace['contract']>['sourceScope']>,
  t: TranslateNS<'deepResearchPack'>,
): string {
  const familyMap = FAMILY_LABEL as Readonly<Record<string, typeof FAMILY_LABEL[SourceFamily]>>
  const authMap = AUTHORITY_LABEL as Readonly<Record<string, typeof AUTHORITY_LABEL[Authority]>>
  const recencyMap = RECENCY_LABEL as Readonly<Record<string, typeof RECENCY_LABEL[Recency]>>
  const parts: string[] = []
  for (const f of scope.families) {
    const k = familyMap[f]
    parts.push(k !== undefined ? t(k) : f)
  }
  if (scope.authority !== null) {
    const k = authMap[scope.authority]
    parts.push(k !== undefined ? t(k) : scope.authority)
  }
  if (scope.recency !== null) {
    const k = recencyMap[scope.recency]
    parts.push(k !== undefined ? t(k) : scope.recency)
  }
  return parts.join(' · ') || t('statusProtocolAuto')
}

function protocolEffortSummary(
  effort: NonNullable<NonNullable<ProtocolFace['contract']>['effort']>,
  t: TranslateNS<'deepResearchPack'>,
): string | null {
  const bandText = effort.band !== null ? protocolEffortText(effort.band, t) : null
  const nodesText = effort.nodesMax !== null ? t('statusProtocolNodesMax', { count: String(effort.nodesMax) }) : null
  if (bandText !== null && nodesText !== null) return `${bandText} (${nodesText})`
  return bandText ?? nodesText
}

function protocolOutputSummary(
  output: NonNullable<NonNullable<ProtocolFace['contract']>['output']>,
  t: TranslateNS<'deepResearchPack'>,
): string | null {
  const shapeMap = SHAPE_LABEL as Readonly<Record<string, typeof SHAPE_LABEL[OutputShape]>>
  const parts: string[] = []
  if (output.shape !== null) {
    const key = shapeMap[output.shape]
    parts.push(key !== undefined ? t(key) : output.shape)
  }
  if (output.audience !== null) parts.push(output.audience)
  const unit = output.lengthUnit ?? ''
  if (output.lengthMin !== null && output.lengthMax !== null) {
    parts.push(t('statusProtocolLengthRange', { min: String(output.lengthMin), max: String(output.lengthMax), unit }).trim())
  } else if (output.lengthMin !== null) {
    parts.push(t('statusProtocolLengthMin', { min: String(output.lengthMin), unit }).trim())
  } else if (output.lengthMax !== null) {
    parts.push(t('statusProtocolLengthMax', { max: String(output.lengthMax), unit }).trim())
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

function protocolCriticText(critic: string, t: TranslateNS<'deepResearchPack'>): string {
  if (critic === 'both') return t('statusProtocolCriticBoth')
  if (critic === 'report') return t('statusProtocolCriticReport')
  if (critic === 'claim') return t('statusProtocolCriticClaim')
  if (critic === 'light') return t('statusProtocolCriticLight')
  if (critic === 'none') return t('statusProtocolCriticNone')
  return critic
}

/**
 * Act 2B 顾问立项蓝图卡：
 * 表层呈现 3 句高管立项承诺（查清什么 / 怎么防偏核验 / 交付给你什么）+ 真实读盘解析的并行调研支线；
 * 完整 `protocol.json` 工程参数收进可展开详情；读异常/空/非法维持严格五态降级与重试。
 */
export function ProtocolCard(props: {
  readonly protocol: ProtocolFace
  readonly hitlPending: boolean
  readonly questionLine?: string | null | undefined
  readonly tracks?: readonly BlueprintTrack[] | undefined
  readonly resolvedLenses?: RunLensesResolution | undefined
  readonly onRetry: () => void
  readonly t: TranslateNS<'deepResearchPack'>
}): ReactNode {
  const { protocol, hitlPending, questionLine = null, tracks = [], resolvedLenses, onRetry, t } = props
  const [selectedLens, setSelectedLens] = useState<string | null>(null)
  if (protocol.state === 'absent') {
    if (!hitlPending) return null
    return (
      <div className={css.protocolCard} data-testid="research-protocol-card" data-protocol-state="absent">
        <div className={css.protocolHeader}>
          <strong className={css.protocolTitle}>{t('statusProtocolTitle')}</strong>
          <Tag tone="warning">{t('statusProtocolDraft')}</Tag>
        </div>
        <div className={css.mutedInline}>{t('statusProtocolAbsent')}</div>
      </div>
    )
  }
  if (protocol.state !== 'ok' || protocol.contract === null) {
    const isEmpty = protocol.state === 'empty'
    const isUnreadable = protocol.state === 'unreadable'
    const tagTone = isEmpty ? 'warning' : 'danger'
    const tagKey = isEmpty
      ? 'statusProtocolEmptyTag'
      : isUnreadable
        ? 'statusProtocolUnreadableTag'
        : 'statusProtocolInvalid'
    const bodyKey = isEmpty
      ? 'statusProtocolEmpty'
      : isUnreadable
        ? 'statusProtocolUnreadable'
        : 'statusProtocolInvalidBody'
    return (
      <div className={css.protocolCard} data-testid="research-protocol-card" data-protocol-state={protocol.state}>
        <div className={css.protocolHeader}>
          <strong className={css.protocolTitle}>{t('statusProtocolTitle')}</strong>
          <Tag tone={tagTone}>{t(tagKey)}</Tag>
          <Button variant="ghost" size="sm" onClick={onRetry}>{t('retry')}</Button>
        </div>
        <div className={css.warnText}>{t(bodyKey)}</div>
      </div>
    )
  }
  const c = protocol.contract
  const statusTone = c.status === 'approved' ? 'success' : 'warning'
  const methodLabel = c.method === null
    ? null
    : (c.method.libraryName !== null && c.method.libraryName !== ''
      ? displayNameOf(c.method.libraryName, t)
      : displayNameOf(c.method.id, t))
  const effortText = c.effort !== null ? protocolEffortSummary(c.effort, t) : null
  const effortBandOnly = c.effort?.band !== null && c.effort?.band !== undefined
    ? protocolEffortText(c.effort.band, t)
    : null
  const scopeText = c.sourceScope !== null ? protocolScopeText(c.sourceScope, t) : null
  const outputText = c.output !== null ? protocolOutputSummary(c.output, t) : null
  const gateParts = c.gates === null
    ? []
    : [
      c.gates.evidenceThreshold !== null ? `≥${c.gates.evidenceThreshold}` : null,
      c.gates.claimVerification === 'on' ? t('statusProtocolClaimsOn') : null,
      c.gates.critic !== null ? protocolCriticText(c.gates.critic, t) : null,
    ].filter((item): item is string => item !== null && item !== '')
  const humanVerifyParts = [
    scopeText !== null && scopeText !== t('statusProtocolAuto') ? scopeText : null,
    c.gates?.critic !== null && c.gates?.critic !== undefined ? protocolCriticText(c.gates.critic, t) : null,
    c.gates?.claimVerification === 'on' ? t('statusProtocolClaimsOn') : null,
  ].filter((item): item is string => item !== null && item !== '')
  const scopePromise = questionLine !== null && questionLine.trim() !== '' ? questionLine.trim() : t('statusProtocolQuestionMissing')
  const verifyPromise = humanVerifyParts.length > 0 ? humanVerifyParts.join(' · ') : t('statusBlueprintVerifyAuto')
  const deliverPromise = [outputText, effortBandOnly].filter((item): item is string => item !== null && item !== '').join(' · ')
    || t('statusBlueprintDeliverAuto')
  const surfaceMethodText = methodLabel
  const activeLens = selectedLens !== null && resolvedLenses !== undefined && resolvedLenses.lenses.includes(selectedLens)
    ? selectedLens
    : null
  const activeLensKeys = activeLens !== null ? lensLocaleRowOf(activeLens) : null

  return (
    <div className={css.protocolCard} data-testid="research-protocol-card" data-protocol-state="ok">
      <div className={css.protocolHeader}>
        <strong className={css.protocolTitle}>{t('statusProtocolTitle')}</strong>
        <Tag tone={statusTone}>{protocolStatusText(c.status, t)}</Tag>
        {c.version !== null && <span className={css.versionTag}>v{String(c.version)}</span>}
      </div>

      {/* 表层：3 句高管立项承诺 + 已定方法 + 可解释分析视角 */}
      <div className={css.blueprintPromises} data-testid="protocol-promises">
        <div className={css.promiseRow}>
          <span className={css.promiseLabel}>{t('statusBlueprintPromiseScope')}</span>
          <span className={css.promiseText}>{scopePromise}</span>
        </div>
        {surfaceMethodText !== null && (
          <div className={css.promiseRow} data-testid="protocol-method-surface">
            <span className={css.promiseLabel}>{t('statusProtocolMethod')}</span>
            <span className={css.promiseText}>{surfaceMethodText}</span>
          </div>
        )}
        <div className={css.promiseRow}>
          <span className={css.promiseLabel}>{t('statusBlueprintPromiseVerify')}</span>
          <span className={css.promiseText}>{verifyPromise}</span>
        </div>
        <div className={css.promiseRow}>
          <span className={css.promiseLabel}>{t('statusBlueprintPromiseDeliver')}</span>
          <span className={css.promiseText}>{deliverPromise}</span>
        </div>
      </div>

      {resolvedLenses?.state === 'unreadable' && (
        <div className={css.protocolLensesAlert} data-testid="protocol-lenses-unreadable">
          <span className={css.warnText}>{t('statusProtocolLensesUnreadable')}</span>
          <Button variant="ghost" size="sm" onClick={onRetry}>{t('retry')}</Button>
        </div>
      )}

      {resolvedLenses !== undefined && resolvedLenses.state !== 'unreadable' && resolvedLenses.lenses.length > 0 && (
        <div className={css.protocolLenses} data-testid="protocol-lenses">
          <div className={css.protocolLensesHead}>
            <span className={css.blueprintTracksTitle}>{t('statusProtocolLensesTitle')}</span>
            {resolvedLenses.source === 'question' && (
              <span className={css.mutedInline}>{t('statusProtocolLensesFallback')}</span>
            )}
          </div>
          <div className={css.protocolLensList}>
            {resolvedLenses.lenses.map((lensId) => {
              const row = lensLocaleRowOf(lensId)
              const label = row !== null ? t(row.name) : lensId
              const isSelected = activeLens === lensId
              return (
                <button
                  key={lensId}
                  type="button"
                  data-lens-id={lensId}
                  aria-expanded={isSelected}
                  title={row !== null ? t(row.when) : lensId}
                  className={isSelected ? css.protocolLensChipActive : css.protocolLensChip}
                  onClick={() => { setSelectedLens(prev => (prev === lensId ? null : lensId)) }}
                >
                  {label}
                </button>
              )
            })}
          </div>
          {activeLens !== null && (
            <div className={css.protocolLensDetail} data-testid="protocol-lens-detail">
              <strong className={css.protocolTitle}>{activeLensKeys !== null ? t(activeLensKeys.name) : activeLens}</strong>
              {activeLensKeys !== null && (
                <>
                  <div><span className={css.protocolKey}>{t('statusProtocolLensWhen')}{t('labelSeparator')}</span>{t(activeLensKeys.when)}</div>
                  <div><span className={css.protocolKey}>{t('statusProtocolLensVerify')}{t('labelSeparator')}</span>{t(activeLensKeys.verify)}</div>
                  <div><span className={css.protocolKey}>{t('statusProtocolLensBlindSpots')}{t('labelSeparator')}</span>{t(activeLensKeys.blindSpots)}</div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* 真实读盘解析的并行调研支线（plan.md / topics.md；缺失时不虚构） */}
      {tracks.length > 0 && (
        <div className={css.blueprintTracks} data-testid="protocol-tracks">
          <div className={css.blueprintTracksTitle}>{t('statusBlueprintTracksTitle')}</div>
          <ul className={css.blueprintTrackList}>
            {tracks.map(track => (
              <li key={track.id} className={css.blueprintTrackItem} title={track.id}>
                <span className={css.blueprintTrackDot} aria-hidden="true" />
                <span>{track.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 完整协议参数渐进披露（保留全部字段供审计与高阶核对） */}
      <details className={css.protocolDetails}>
        <summary className={css.protocolDetailsSummary}>{t('statusBlueprintDetailsToggle')}</summary>
        <div className={css.protocolGrid}>
          {methodLabel !== null && (
            <div><span className={css.protocolKey}>{t('statusProtocolMethod')}</span> {methodLabel}</div>
          )}
          {c.method !== null && c.method.adjustments.length > 0 && (
            <div data-testid="protocol-method-adjustments">
              <span className={css.protocolKey}>{t('statusProtocolDeviations')}</span> {c.method.adjustments.join(' · ')}
            </div>
          )}
          {effortText !== null && (
            <div>
              <span className={css.protocolKey}>{t('statusProtocolEffort')}</span> {effortText}
            </div>
          )}
          {scopeText !== null && (
            <div>
              <span className={css.protocolKey}>{t('statusProtocolScope')}</span> {scopeText}
            </div>
          )}
          {outputText !== null && (
            <div data-testid="protocol-output">
              <span className={css.protocolKey}>{t('statusProtocolOutput')}</span> {outputText}
            </div>
          )}
          {gateParts.length > 0 && (
            <div>
              <span className={css.protocolKey}>{t('statusProtocolGates')}</span> {gateParts.join(' · ')}
            </div>
          )}
          {c.deviations.length > 0 && (
            <div data-testid="protocol-deviations">
              <span className={css.protocolKey}>{t('statusProtocolDeviations')}</span> {c.deviations.join(' · ')}
            </div>
          )}
        </div>
      </details>
    </div>
  )
}
