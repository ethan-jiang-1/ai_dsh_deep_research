import type { ReactNode } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ProtocolFace } from '../../lib/run/protocol-fold.ts'
import type { Authority, EffortBand, OutputShape, Recency, SourceFamily } from '../../lib/workspace/research-defaults.ts'
import { displayNameOf } from '../contract/builtin-display.ts'
import { AUTHORITY_LABEL, DEPTH_LABEL, FAMILY_LABEL, RECENCY_LABEL, SHAPE_LABEL } from '../contract/defaults-contract.ts'
import type { BlueprintTrack } from './status-state.ts'
import css from './status.module.css'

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
  readonly questionLine?: string | null
  readonly tracks?: readonly BlueprintTrack[]
  readonly onRetry: () => void
  readonly t: TranslateNS<'deepResearchPack'>
}): ReactNode {
  const { protocol, hitlPending, questionLine = null, tracks = [], onRetry, t } = props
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
  const scopePromise = (questionLine !== null && questionLine.trim() !== '' ? questionLine.trim() : null) ?? methodLabel
  const verifyPromise = humanVerifyParts.length > 0 ? humanVerifyParts.join(' · ') : t('statusBlueprintVerifyAuto')
  const deliverPromise = [outputText, effortBandOnly].filter((item): item is string => item !== null && item !== '').join(' · ')
    || t('statusBlueprintDeliverAuto')

  return (
    <div className={css.protocolCard} data-testid="research-protocol-card" data-protocol-state="ok">
      <div className={css.protocolHeader}>
        <strong className={css.protocolTitle}>{t('statusProtocolTitle')}</strong>
        <Tag tone={statusTone}>{protocolStatusText(c.status, t)}</Tag>
        {c.version !== null && <span className={css.versionTag}>v{String(c.version)}</span>}
      </div>

      {/* 表层：3 句高管立项承诺 */}
      <div className={css.blueprintPromises} data-testid="protocol-promises">
        {scopePromise !== null && (
          <div className={css.promiseRow}>
            <span className={css.promiseLabel}>{t('statusBlueprintPromiseScope')}</span>
            <span className={css.promiseText}>{scopePromise}</span>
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
