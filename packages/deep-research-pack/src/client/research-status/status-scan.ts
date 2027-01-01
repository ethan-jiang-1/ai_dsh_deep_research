// status-scan.ts — 「研究状态」页签派生投影核（纯扫描与控制文件追踪已下沉至 Layer-0 contract/run-bundle-scan.ts）。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { deriveAnchors } from '../../lib/events/hitl-fold.ts'
import { foldResearchRunEvents, isProjectionReopened } from '../../lib/events/research-projection.ts'
import { deriveSteps, isRerunPendingDelivery, runVersionFaceOf, type RunVersionFace } from '../../lib/run/client-run.ts'
import {
  type deliveryFromReceipt,
  finalVersionOfPath,
  latestFinalDeliveryForSlug,
  latestPresentedFinalVersionForSlug,
} from '../../lib/run/bundle.ts'
import type { PackTranslate } from '../../lib/shared/i18n.ts'
import { finalAvailabilityOf, type FinalAvailabilityFacts } from '../contract/final-availability-store.ts'
import type { BundleFace } from '../contract/status-types.ts'

export {
  createControlWriteTracker,
  isControlFilePath,
  scanRunBundle,
  type BundleScanOutcome,
  type ControlWriteTracker,
} from '../contract/run-bundle-scan.ts'

/** 纯派生投影输入。 */
export interface StatusFeedProjectionInput {
  readonly activeBoundSlug: string | null
  readonly journalEvents: readonly unknown[]
  readonly cwd: string | undefined
  readonly rawFace: BundleFace | null
  readonly receiptDelivery: ReturnType<typeof deliveryFromReceipt> | null
  readonly availabilityFacts: FinalAvailabilityFacts
  readonly sessionId: SessionId | undefined
  readonly t: PackTranslate
}

/** 纯派生投影输出。 */
export interface StatusFeedProjection {
  readonly delivery: ReturnType<typeof latestFinalDeliveryForSlug>
  readonly delivered: boolean
  /** delivered.json 回执确认的验收态；仅 present 事件（未跑 run-accept）为 false。 */
  readonly accepted: boolean
  readonly finalMissing: boolean
  readonly versionFace: RunVersionFace | null
  readonly face: BundleFace | null
  readonly anchors: ReturnType<typeof deriveAnchors>
}

/** 由扫描面 + 会话事件 + 终稿可用性纯折算最终呈现投影。 */
export function deriveStatusFeedProjection(input: StatusFeedProjectionInput): StatusFeedProjection {
  const { activeBoundSlug, journalEvents, cwd, rawFace, receiptDelivery, availabilityFacts, sessionId, t } = input
  const rawDelivery = activeBoundSlug === null
    ? null
    : (latestFinalDeliveryForSlug(journalEvents, cwd, activeBoundSlug) ?? receiptDelivery)
  const rawDeliveredVersion = activeBoundSlug === null
    ? null
    : (latestPresentedFinalVersionForSlug(journalEvents, cwd, activeBoundSlug) ?? finalVersionOfPath(rawDelivery?.path))

  // BUG-906：终稿可用性 = missing 时，交付态在一切派生投影上都不成立。
  const finalMissing = rawDelivery !== null
    && finalAvailabilityOf(availabilityFacts, sessionId ?? '', rawDelivery.path) === 'missing'
  const rawDelivered = rawDelivery !== null && !finalMissing

  const rawAnchors = deriveAnchors(
    journalEvents,
    rawFace !== null ? { question: rawFace.hasQuestion, delivered: rawDelivered } : undefined,
    t,
  )
  const hitl2Pending = rawAnchors.find(a => a.key === 'anchor-2')?.state === 'pending'
  const versionFace: RunVersionFace | null = rawFace === null
    ? null
    : runVersionFaceOf({
      planText: rawFace.planText,
      planSnapshotNames: rawFace.planSnapshotNames,
      finalFileNames: rawFace.finalFileNames,
      questionText: rawFace.questionText,
      delivered: rawDelivered,
      deliveredVersion: rawDeliveredVersion,
      hitlPending: hitl2Pending,
      draftPresent: rawFace.hasFinal,
    }, t)
  const projectionReopened = journalEvents.length === 0
    ? false
    : isProjectionReopened(foldResearchRunEvents(journalEvents, cwd === undefined ? undefined : { cwd }))
  const rerunPending = projectionReopened
    || (versionFace !== null && isRerunPendingDelivery(rawFace?.questionText, versionFace.deliveredFinalVersion))
  const delivery = rerunPending ? null : rawDelivery
  const delivered = delivery !== null && !finalMissing
  const receiptVersion = receiptDelivery === null ? null : finalVersionOfPath(receiptDelivery.path)
  const deliveredVersion = delivery === null ? null : finalVersionOfPath(delivery.path)
  const accepted = receiptDelivery !== null && delivery !== null && !finalMissing
    && (receiptDelivery.path === delivery.path
      || (receiptVersion !== null && receiptVersion === deliveredVersion))
  const face = rawFace === null
    ? null
    : rawFace.stepInputs === undefined
      ? { ...rawFace, delivered }
      : { ...rawFace, delivered, steps: deriveSteps(rawFace.stepInputs, t, { delivered }) }
  const anchors = deriveAnchors(journalEvents, face !== null ? { question: face.hasQuestion, delivered } : undefined, t)
  return { delivery, delivered, accepted, finalMissing, versionFace, face, anchors }
}
