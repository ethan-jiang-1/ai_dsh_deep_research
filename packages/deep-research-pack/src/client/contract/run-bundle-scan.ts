// run-bundle-scan.ts — Layer-0 纯 run bundle 扫描、控制文件追踪与回执轻扫描（零 React / 零 Layer-1 依赖）。
//
// 从 research-status/status-scan.ts 下沉，供 RunSessionStore、ResearchStatusTab 与 ResearchHeaderPill 共用单一正本。
import { argsObjectOf, RESEARCH_CONTROL_WRITE_TOOLS, toolResultCallIdOf, toolWritePathsOf, WRITE_TOOLS } from '../../lib/events/journal-wire.ts'
import {
  parseReadinessDeclaration,
  resolveReadinessWithFinalBinding,
  reviewVerdictOf,
  type ReviewVerdict,
} from '../../lib/review/review-readiness.ts'
import { foldEvidenceMatrix, isGapCardText, resolveRunLenses, type EvidenceCardSample } from '../../lib/run/evidence-matrix.ts'
import { readProtocolContract } from '../../lib/run/protocol-fold.ts'
import {
  artifactBodyIssueOf,
  assertNever,
  hasBodyText,
  isEvidenceCard,
  isEvidenceCardName,
  openRun,
  questionBodyLineOf,
  readArtifact,
  readStateOf,
  type RunSource,
  type StatusReads,
  decodeDeliveredReceipt,
  deliveryFromReceipt,
  finalVersionOfPath,
  receiptDeclaredVersionOf,
  receiptTargetPresenceOf,
} from '../../lib/run/bundle.ts'
import { deriveSteps, latestRunVersion, type RunStepInputs } from '../../lib/run/client-run.ts'
import type { BundleFace } from './status-types.ts'

/** 初始/无绑定时的读取态：十个观测工件都还没有读到。 */
export const ABSENT_READS: StatusReads = {
  bundle: 'absent',
  question: 'absent',
  review: 'absent',
  readiness: 'absent',
  evidence: 'absent',
  plan: 'absent',
  leads: 'absent',
  findings: 'absent',
  final: 'absent',
  receipt: 'absent',
}

/** 控制文件正则：这些文件落盘完成时应触发状态面防抖重扫。 */
const CONTROL_FILE_RE = new RegExp(
  '(?:^|/)(?:protocol\\.json|topics\\.md|plan\\.md|question\\.md|review\\.md|'
  + 'delivered\\.json|review/readiness\\.json|final(?:/[^/]+)?\\.md)$',
  'i',
)

/** 判定路径是否命中控制文件集合（兼容 Windows 反斜杠分隔符）。 */
export function isControlFilePath(path: string): boolean {
  return CONTROL_FILE_RE.test(path.replace(/\\/g, '/'))
}

/** 跟踪未决控制文件写入 `callId` 的增量观测器。 */
export interface ControlWriteTracker {
  /** 从历史帧重建尚未落定的控制文件写调用集合（不触发重扫）。 */
  observeHistory(events: readonly unknown[]): void
  /** 观测单条增量事件；返回 true 表示刚有控制文件写落定、需要触发重扫。 */
  observeEvent(event: unknown): boolean
  /** 当前仍待匹配 `tool/result` 的控制文件写调用数。 */
  pendingCount(): number
}

/** 创建控制文件写入追踪器，用于精准触发防抖重扫。 */
export function createControlWriteTracker(): ControlWriteTracker {
  const controlWriteCalls = new Set<string>()
  const inspect = (ev: unknown, triggerOnResult: boolean): boolean => {
    const rec = argsObjectOf(ev)
    if (rec === null) return false
    const data = argsObjectOf(rec.data) ?? undefined
    if (rec.type === 'tool/call' && data !== undefined) {
      const name = typeof data.name === 'string' ? data.name : ''
      if (
        RESEARCH_CONTROL_WRITE_TOOLS.has(name)
        || (WRITE_TOOLS.has(name) && toolWritePathsOf(name, data.arguments).some(isControlFilePath))
      ) {
        const cid = typeof data.callId === 'string' && data.callId !== '' ? data.callId : null
        if (cid !== null) controlWriteCalls.add(cid)
        else if (triggerOnResult) return true
      }
      return false
    }
    if (rec.type === 'tool/result') {
      const cid = data === undefined ? null : toolResultCallIdOf(data)
      if (cid !== null && controlWriteCalls.has(cid)) {
        controlWriteCalls.delete(cid)
        return triggerOnResult
      }
    }
    return false
  }
  return {
    observeHistory(events: readonly unknown[]): void {
      controlWriteCalls.clear()
      for (const ev of events) inspect(ev, false)
    },
    observeEvent(event: unknown): boolean {
      return inspect(event, true)
    },
    pendingCount(): number {
      return controlWriteCalls.size
    },
  }
}

/** 轻量回执与 `question.md` 扫描结果（供 `ResearchHeaderPill` 在无 full 订阅时复用，零重复实现）。 */
export interface ReceiptScanSnapshot {
  readonly questionText: string | null
  readonly diskDelivered: string | null
  readonly diskDeliveredVersion: number | null
}

/** `scanReceiptAndQuestion` 三态判别联合。 */
export type ReceiptScanOutcome =
  | { readonly kind: 'aborted' }
  | { readonly kind: 'succeeded'; readonly receipt: ReceiptScanSnapshot }

/**
 * 轻量扫描 `question.md` 与 `delivered.json`（含 `final/` 目标在场核对）。
 * 当 `fullSubs > 0` 时 RunSessionStore 直接从 `scanRunBundle` 结果投影，不调用本函数。
 */
export async function scanReceiptAndQuestion(
  source: RunSource,
  boundSlug: string,
  signal: AbortSignal,
): Promise<ReceiptScanOutcome> {
  const isAborted = (): boolean => signal.aborted
  const opened = await openRun(source, boundSlug, { signal })
  if (isAborted()) return { kind: 'aborted' }
  if (!opened.ok) {
    return { kind: 'succeeded', receipt: { questionText: null, diskDelivered: null, diskDeliveredVersion: null } }
  }
  const qArt = await readArtifact(opened.value, 'question.md', { signal })
  if (isAborted()) return { kind: 'aborted' }
  const questionText = qArt.state === 'ok' ? qArt.text : null
  const hasReceipt = opened.value.entries.some(e => e.name === 'delivered.json' && e.type === 'file')
  if (!hasReceipt) {
    return { kind: 'succeeded', receipt: { questionText, diskDelivered: null, diskDeliveredVersion: null } }
  }
  const art = await readArtifact(opened.value, 'delivered.json', { signal, decoder: decodeDeliveredReceipt })
  if (isAborted()) return { kind: 'aborted' }
  if (art.state !== 'ok') {
    return { kind: 'succeeded', receipt: { questionText, diskDelivered: null, diskDeliveredVersion: null } }
  }
  const fromReceipt = deliveryFromReceipt(art.value, boundSlug)
  if (fromReceipt === null) {
    return { kind: 'succeeded', receipt: { questionText, diskDelivered: null, diskDeliveredVersion: null } }
  }
  const declaredVersion = receiptDeclaredVersionOf(art.value)
  const hasRootFinal = opened.value.entries.some(e => e.name === 'final.md' && e.type === 'file')
  let presence = receiptTargetPresenceOf({
    slug: boundSlug,
    declaredPath: fromReceipt.path,
    declaredVersion,
    hasRootFinal,
    finalDirState: 'unreadable',
    finalFileNames: [],
  })
  if (presence === 'unknown' && opened.value.names.has('final')) {
    const finalDir = await opened.value.list('final', { signal })
    if (isAborted()) return { kind: 'aborted' }
    const finalDirState = finalDir.ok ? 'ok' : 'unreadable'
    const finalNames = finalDir.ok
      ? new Set(finalDir.value.filter(e => e.type === 'file').map(e => e.name))
      : new Set<string>()
    presence = receiptTargetPresenceOf({
      slug: boundSlug,
      declaredPath: fromReceipt.path,
      declaredVersion,
      hasRootFinal,
      finalDirState,
      finalFileNames: finalNames,
    })
  } else if (presence === 'unknown') {
    presence = 'missing'
  }
  if (presence !== 'present') {
    return { kind: 'succeeded', receipt: { questionText, diskDelivered: null, diskDeliveredVersion: null } }
  }
  return {
    kind: 'succeeded',
    receipt: {
      questionText,
      diskDelivered: fromReceipt.path,
      diskDeliveredVersion: declaredVersion ?? finalVersionOfPath(fromReceipt.path),
    },
  }
}

/** `scanRunBundle` 的三态判别联合结果。 */
export type BundleScanOutcome =
  | { readonly kind: 'aborted' }
  | { readonly kind: 'bundle-failed'; readonly reads: StatusReads }
  | {
    readonly kind: 'succeeded'
    readonly face: BundleFace
    readonly receiptDelivery: ReturnType<typeof deliveryFromReceipt> | null
    readonly receiptDeclaredVersion: number | null
    readonly receiptConfirmedAbsent: boolean
    readonly receiptDangling: boolean
    readonly reviewVerdict: ReviewVerdict
    readonly reviewDetail: string | null
    readonly reads: StatusReads
  }

/** 扫描绑定 run bundle 的全部观测工件并折算为 `BundleScanOutcome`。 */
export async function scanRunBundle(
  source: RunSource,
  boundSlug: string,
  signal: AbortSignal,
): Promise<BundleScanOutcome> {
  const isAborted = (): boolean => signal.aborted
  const opened = await openRun(source, `drt_${boundSlug}`, { signal })
  if (isAborted()) return { kind: 'aborted' }
  if (!opened.ok) {
    return { kind: 'bundle-failed', reads: { ...ABSENT_READS, bundle: readStateOf(opened) } }
  }
  const view = opened.value
  const names = view.names
  const [
    evidenceDir,
    topicsArt,
    protocolArt,
    finalDir,
    leadsArt,
    findingsArt,
    receiptArt,
    planArt,
    planDir,
    reviewArt,
    readinessArt,
    questionArt,
    finalArt,
  ] = await Promise.all([
    names.has('evidence') ? view.list('evidence', { signal }) : Promise.resolve(null),
    names.has('topics.md') ? readArtifact(view, 'topics.md', { signal }) : Promise.resolve({ state: 'absent' as const, text: null }),
    names.has('protocol.json')
      ? readProtocolContract(view, signal)
      : Promise.resolve({ state: 'absent' as const, text: null, value: null }),
    names.has('final') ? view.list('final', { signal }) : Promise.resolve(null),
    readArtifact(view, 'leads.md', { signal }),
    readArtifact(view, 'findings.md', { signal }),
    readArtifact(view, 'delivered.json', { signal, decoder: decodeDeliveredReceipt }),
    readArtifact(view, 'plan.md', { signal }),
    names.has('plan') ? view.list('plan', { signal }) : Promise.resolve(null),
    readArtifact(view, 'review.md', { signal }),
    readArtifact(view, 'review/readiness.json', { signal, decoder: (_raw, rawText) => parseReadinessDeclaration(rawText) }),
    readArtifact(view, 'question.md', { signal }),
    readArtifact(view, 'final.md', { signal }),
  ])
  if (isAborted()) return { kind: 'aborted' }

  const evidenceState = readStateOf(evidenceDir)
  const evidenceEntries = evidenceState === 'ok' && evidenceDir !== null && evidenceDir.ok
    ? evidenceDir.value.filter(entry => entry.type === 'file')
    : []
  const evidenceFailedLog = evidenceEntries.some(entry => entry.name === '_failed.md')
  const cardEntries = evidenceEntries.filter(item => isEvidenceCardName(item.name))
  const cardReads = await Promise.all(
    cardEntries.map(async entry => ({
      entry,
      card: await readArtifact(view, `evidence/${entry.name}`, { signal }),
    })),
  )
  if (isAborted()) return { kind: 'aborted' }

  let evidenceCount = 0
  let evidenceEmptyCount = 0
  let evidenceGapCount = 0
  let evidenceUnreadableCount = 0
  const evidenceSamples: EvidenceCardSample[] = []
  for (const { entry, card } of cardReads) {
    evidenceSamples.push({ name: entry.name, state: card.state, text: card.text })
    if (card.state === 'ok' && card.text !== null && isEvidenceCard(card.text) && !isGapCardText(card.text)) evidenceCount += 1
    else if (card.state === 'ok' && card.text !== null && isGapCardText(card.text)) evidenceGapCount += 1
    else if (card.state === 'unreadable' || card.state === 'invalid') evidenceUnreadableCount += 1
    else evidenceEmptyCount += 1
  }
  const evidenceMatrix = foldEvidenceMatrix({
    topicsState: topicsArt.state,
    topicsText: topicsArt.text,
    evidenceState,
    cards: evidenceSamples,
  })
  const resolvedLenses = resolveRunLenses({
    topicsState: topicsArt.state,
    topicsText: topicsArt.text,
    questionState: questionArt.state,
    questionText: questionArt.text,
  })
  const finalState = readStateOf(finalDir)
  const finalFileNames = finalDir !== null && finalDir.ok
    ? finalDir.value.filter(entry => entry.type === 'file').map(entry => entry.name)
    : []
  const receiptDeliveryAtScan = receiptArt.state === 'ok' ? deliveryFromReceipt(receiptArt.value, boundSlug) : null
  const declaredVersion = receiptArt.state === 'ok' ? receiptDeclaredVersionOf(receiptArt.value) : null
  const receiptPresence = receiptArt.state === 'ok'
    ? receiptTargetPresenceOf({
      slug: boundSlug,
      declaredPath: receiptDeliveryAtScan?.path ?? null,
      declaredVersion,
      hasRootFinal: view.entries.some(e => e.name === 'final.md' && e.type === 'file'),
      finalDirState: finalState,
      finalFileNames,
    })
    : 'untargeted'
  const danglingReceipt = receiptArt.state === 'ok' && receiptPresence === 'missing'
  const receiptConfirmedAbsent = receiptArt.state === 'absent'
    || (receiptArt.state === 'ok' && receiptDeliveryAtScan === null)
  const nextReceiptDelivery = receiptArt.state === 'ok' && receiptPresence === 'present' ? receiptDeliveryAtScan : null
  const versions = latestRunVersion(finalFileNames)
  const planText = planArt.state === 'ok' ? planArt.text : null
  const planSnapshotNames = planDir !== null && planDir.ok
    ? planDir.value.filter(entry => entry.type === 'file').map(entry => entry.name)
    : []
  const reviewText = reviewArt.state === 'ok' ? reviewArt.text : null
  const declarationText = readinessArt.state === 'ok' ? readinessArt.text : null
  const readFinal = view.readBytes
  const reviewReading = await resolveReadinessWithFinalBinding({
    reviewText,
    declarationText,
    declaration: readinessArt.state === 'ok' ? readinessArt.value : null,
    declarationState: readinessArt.state,
    declarationDetail: readinessArt.detail ?? null,
    hasReviewDir: names.has('review'),
    readBundleBytes: readFinal === undefined ? undefined : relPath => readFinal(relPath, { signal }),
  })
  if (isAborted()) return { kind: 'aborted' }

  const nextReviewVerdict = reviewVerdictOf(reviewReading, { review: reviewArt.state, readiness: readinessArt.state })
  const reviewFail = (() => {
    switch (nextReviewVerdict) {
      case 'fail': return true
      case 'pass': return false
      case 'conflict':
      case 'unconfirmed':
      case 'absent':
        return null
      default:
        return assertNever(nextReviewVerdict)
    }
  })()
  const questionText = questionArt.state === 'ok' ? questionArt.text : null
  const questionBody = questionBodyLineOf(questionText)
  const firstLine = questionBody === null || questionBody === ''
    ? null
    : questionBody.length > 72 ? `${questionBody.slice(0, 72)}…` : questionBody
  const questionIssue = artifactBodyIssueOf(questionArt.state, questionBody !== null)
  const leadsBody = leadsArt.state === 'ok' && hasBodyText(leadsArt.text)
  const findingsBody = findingsArt.state === 'ok' && hasBodyText(findingsArt.text)
  const finalBody = finalArt.state === 'ok' && hasBodyText(finalArt.text)
  const leadsIssue = artifactBodyIssueOf(leadsArt.state, leadsBody)
  const findingsIssue = artifactBodyIssueOf(findingsArt.state, findingsBody)
  const evidenceIssue = evidenceState === 'unreadable'
    ? 'unreadable'
    : evidenceCount === 0 && evidenceGapCount === 0 && (evidenceEntries.length > 0 || evidenceFailedLog)
      ? (evidenceUnreadableCount > 0 ? 'unreadable' : evidenceFailedLog && evidenceEmptyCount === 0 ? 'failed-only' : 'empty')
      : null
  const finalBodyIssue = artifactBodyIssueOf(finalArt.state, finalBody)
  const stepInputs: RunStepInputs = {
    question: questionIssue !== null ? 'unknown' : (questionArt.state === 'ok' && questionBody !== null ? 'present' : 'absent'),
    team: questionArt.state === 'ok' && questionBody !== null ? 'present' : 'absent',
    leads: leadsIssue !== null ? 'unknown' : (leadsBody ? 'present' : 'absent'),
    evidence: evidenceIssue !== null ? 'unknown' : evidenceCount,
    findings: findingsIssue !== null ? 'unknown' : (findingsBody ? 'present' : 'absent'),
    review: nextReviewVerdict === 'unconfirmed' || nextReviewVerdict === 'conflict'
      ? 'unknown'
      : (nextReviewVerdict === 'pass' || nextReviewVerdict === 'fail' ? 'present' : 'absent'),
    final: finalBodyIssue !== null ? 'unknown' : (finalBody ? 'present' : 'absent'),
  }

  return {
    kind: 'succeeded',
    receiptDelivery: nextReceiptDelivery,
    receiptDeclaredVersion: nextReceiptDelivery === null ? null : (declaredVersion ?? finalVersionOfPath(nextReceiptDelivery.path)),
    receiptConfirmedAbsent,
    receiptDangling: danglingReceipt,
    reviewVerdict: nextReviewVerdict,
    reviewDetail: reviewReading.detail ?? null,
    reads: {
      bundle: 'ok',
      question: questionArt.state,
      review: reviewArt.state,
      readiness: readinessArt.state,
      evidence: evidenceState,
      plan: planArt.state,
      leads: leadsArt.state,
      findings: findingsArt.state,
      final: finalState,
      receipt: receiptArt.state,
    },
    face: {
      questionLine: firstLine,
      questionIssue,
      hasQuestion: questionArt.state === 'ok' && questionBody !== null,
      leadsIssue,
      findingsIssue,
      evidenceIssue,
      evidenceUnreadable: evidenceUnreadableCount,
      finalBodyIssue,
      steps: deriveSteps(stepInputs),
      stepInputs,
      evidenceCount,
      evidenceGapCount,
      delivered: false,
      versions,
      reviewFail,
      planText,
      planSnapshotNames,
      questionText,
      finalFileNames,
      hasFinal: finalBody,
      runDir: view.dir,
      protocol: { state: protocolArt.state, contract: protocolArt.value },
      evidenceMatrix,
      resolvedLenses,
    },
  }
}
