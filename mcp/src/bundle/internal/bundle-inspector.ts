/**
 * bundle-inspector.ts — 零影子 Critic 裁决投影与深研 bundle 全量状态扫描器。
 *
 * 所有 readiness / claims / evidence / 版本选择与摘要提取 100% 复用 `dsh-deep-research-pack/domain`。
 */
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, realpathSync } from 'node:fs'
import { join, sep } from 'node:path'
import {
  decodeClaimsAndVerdicts,
  evaluateRunPolicyFromTexts,
  extractExecutiveSummary,
  foldEvidenceSummary,
  parseReadinessDeclaration,
  projectBundleProgress,
  readinessOfSources,
  reviewVerdictOf,
  runTypeFromQuestionText,
  selectPreferredFinalFiles,
  verifyReadinessBundleBinding,
  type DomainArtifactState,
  type DomainBundleProgress,
  type DomainEvidenceCardSample,
  type DomainEvidenceMeta,
  type DomainReadinessCounts,
  type DomainReviewVerdict,
  type DomainRunHitlKind,
  type DomainRunPhase,
  type DomainRunType,
  type PreferredFinalFiles,
} from 'dsh-deep-research-pack/domain'
import type { ClaimsSummary, ReadinessDetails, ReportArtifactKind } from '../../types.ts'
import {
  errnoCodeOf,
  isNonBlankRegularFileBounded,
  listEvidenceFilenames,
  MAX_BUNDLE_FILE_BYTES,
  readBundleFileBytesSafe,
  readOptionalSafe,
  resolveBundleDir,
} from './artifact-reader.ts'

/** 单次工作区盘面完整投影结果（零影子解析）。 */
export interface BundleInspection {
  readonly slug: string | null
  readonly bundleDir: string | null
  readonly runType: DomainRunType
  readonly reviewExempt: boolean
  readonly readinessDetails: ReadinessDetails
  readonly readinessPath: string | null
  readonly verified: boolean
  readonly claimsSummary: ClaimsSummary | null
  readonly evidenceCards: readonly DomainEvidenceMeta[]
  readonly evidenceFilenames: readonly string[]
  readonly evidenceState?: DomainArtifactState
  readonly evidenceCount: number
  readonly gapCount: number
  readonly finalFiles: PreferredFinalFiles
  readonly progress: DomainBundleProgress
  readonly availableArtifacts: readonly ReportArtifactKind[]
  readonly executiveSummary: string
}

function verdictToStatus(verdict: DomainReviewVerdict): ReadinessDetails['status'] {
  if (verdict === 'pass') return 'PASS'
  if (verdict === 'fail') return 'FAIL'
  if (verdict === 'conflict') return 'CONFLICT'
  if (verdict === 'unconfirmed') return 'UNCONFIRMED'
  return 'ABSENT'
}

function liveProgressOptionsOf(options: {
  readonly livePhase?: DomainRunPhase | null
  readonly liveHitlKind?: DomainRunHitlKind | null
  readonly delivered?: boolean
  readonly guardBlock?: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage?: string | null
}) {
  return {
    ...(options.livePhase !== undefined ? { livePhase: options.livePhase } : {}),
    ...(options.liveHitlKind !== undefined ? { liveHitlKind: options.liveHitlKind } : {}),
    ...(options.delivered !== undefined ? { delivered: options.delivered } : {}),
    ...(options.guardBlock !== undefined ? { guardBlock: options.guardBlock } : {}),
    ...(options.guardMessage !== undefined ? { guardMessage: options.guardMessage } : {}),
  }
}

/** 扫描并投影隔离工作区内的深研 bundle 全量状态（100% 复用 `dsh-deep-research-pack/domain`）。 */
export function inspectBundleState(
  workspaceDir: string,
  options: {
    readonly preferredSlug?: string | null
    readonly livePhase?: DomainRunPhase | null
    readonly liveHitlKind?: DomainRunHitlKind | null
    readonly delivered?: boolean
    readonly guardBlock?: 'circuit_open' | 'present_prereq' | null
    readonly guardMessage?: string | null
    readonly fallbackText?: string | null
  } = {},
): BundleInspection {
  const resolved = resolveBundleDir(workspaceDir, options.preferredSlug)
  if (resolved === null) {
    const emptyReadiness: ReadinessDetails = {
      status: 'ABSENT',
      verdict: 'absent',
      conditional: false,
      counts: null,
      summary: 'No research bundle created yet.',
    }
    const progress = projectBundleProgress({
      slug: null,
      runType: null,
      hasQuestion: false,
      hasPlanOrTopics: false,
      hasFindings: false,
      hasFinalDraft: false,
      hasReadable: false,
      hasReviewArtifact: false,
      evidenceCount: 0,
      gapCount: 0,
      reviewVerdict: 'absent',
      ...liveProgressOptionsOf(options),
    })
    return {
      slug: null,
      bundleDir: null,
      runType: null,
      reviewExempt: false,
      readinessDetails: emptyReadiness,
      readinessPath: null,
      verified: false,
      claimsSummary: null,
      evidenceCards: [],
      evidenceFilenames: [],
      evidenceCount: 0,
      gapCount: 0,
      finalFiles: {
        preferred: null,
        audit: null,
        reader: null,
        brief: null,
        latestFinalVersion: null,
        latestReaderVersion: null,
      },
      progress,
      availableArtifacts: [],
      executiveSummary: extractExecutiveSummary({ fallbackText: options.fallbackText ?? null }),
    }
  }

  const { slug, dir: bundleDir } = resolved
  const questionRead = readOptionalSafe(bundleDir, 'question.md')
  const protocolRead = readOptionalSafe(bundleDir, 'protocol.json')
  const topicsRead = readOptionalSafe(bundleDir, 'topics.md')
  const planRead = readOptionalSafe(bundleDir, 'plan.md')
  const findingsRead = readOptionalSafe(bundleDir, 'findings.md')
  const reviewRead = readOptionalSafe(bundleDir, 'review.md')
  const readinessRead = readOptionalSafe(bundleDir, 'review/readiness.json')
  const reviewDirPath = join(bundleDir, 'review')
  let hasReviewDir = false
  try {
    const revStat = lstatSync(reviewDirPath)
    hasReviewDir = !revStat.isSymbolicLink() && revStat.isDirectory()
  } catch {
    hasReviewDir = false
  }
  const rawRunType = runTypeFromQuestionText(questionRead.text)
  const runPolicy = evaluateRunPolicyFromTexts({
    qText: questionRead.text,
    protocolPresent: protocolRead.state !== 'absent',
    protocolText: protocolRead.state === 'ok' ? protocolRead.text : null,
  })
  const runType = !runPolicy.isQuick && rawRunType === 'quick_factual' ? 'other' : rawRunType
  const reviewExempt = runPolicy.isQuick && runPolicy.review?.reviewExempt === true

  // 1. Critic readiness 零影子裁决（严格通过 dsh-deep-research-pack/domain，含 v3 reviewSha256 绑定）
  let actualReviewSha256: string | null = null
  try {
    const reviewBytesRes = readBundleFileBytesSafe(bundleDir, 'review.md', MAX_BUNDLE_FILE_BYTES)
    if (reviewBytesRes.exists) {
      actualReviewSha256 = createHash('sha256').update(reviewBytesRes.bytes).digest('hex')
    }
  } catch {
    actualReviewSha256 = null
  }
  const reading = readinessOfSources({
    reviewText: reviewRead.text,
    declarationText: readinessRead.state === 'ok' || readinessRead.state === 'empty' ? readinessRead.text : null,
    declarationState: readinessRead.state,
    hasReviewDir,
    actualReviewSha256,
  })
  const verdictBase = reviewVerdictOf(reading, {
    review: reviewRead.state,
    readiness: readinessRead.state,
  })
  const parsedDecl = readinessRead.state === 'ok' && readinessRead.text !== null
    ? parseReadinessDeclaration(readinessRead.text)
    : null
  const counts: DomainReadinessCounts | null = parsedDecl !== null && parsedDecl.ok ? parsedDecl.value.counts : null
  const round = parsedDecl !== null && parsedDecl.ok ? parsedDecl.value.round : undefined
  const at = parsedDecl !== null && parsedDecl.ok ? parsedDecl.value.at : undefined
  const readinessPath = readinessRead.state !== 'absent' ? join(bundleDir, 'review', 'readiness.json') : null

  // 2. Claims & Verdicts 联合解码
  const claimsRead = readOptionalSafe(bundleDir, 'review/claims.json')
  const rootClaimsRead = claimsRead.state === 'absent' ? readOptionalSafe(bundleDir, 'claims.json') : claimsRead
  const verdictsTexts: string[] = []
  let verdictsStateOverride: DomainArtifactState | null = null
  let verdictsRoundScanned = false
  if (hasReviewDir) {
    try {
      const reviewFiles = readdirSync(join(bundleDir, 'review'))
      const rounds = reviewFiles
        .map((name) => {
          const m = /^verdicts-r([1-9]\d*)\.json$/.exec(name)
          return m?.[1] === undefined ? null : { name, round: Number(m[1]) }
        })
        .filter((x): x is { readonly name: string; readonly round: number } => x !== null)
        .sort((a, b) => a.round - b.round)
      for (const r of rounds) {
        verdictsRoundScanned = true
        const vr = readOptionalSafe(bundleDir, `review/${r.name}`)
        if (vr.state === 'ok' && vr.text !== null) verdictsTexts.push(vr.text)
        else if (vr.state !== 'ok') verdictsStateOverride ??= vr.state
      }
    } catch (error) {
      // BUG-959：review 目录读不动不能当 absent 回退旧根 verdicts.json（canonical list 失败 = unreadable）。
      if (errnoCodeOf(error) !== 'ENOENT') {
        verdictsStateOverride ??= 'unreadable'
        verdictsRoundScanned = true
      }
    }
  }
  if (!verdictsRoundScanned) {
    const legacyV = readOptionalSafe(bundleDir, 'verdicts.json')
    if (legacyV.state === 'ok' && legacyV.text !== null) verdictsTexts.push(legacyV.text)
    else if (legacyV.state !== 'absent') verdictsStateOverride ??= legacyV.state
  }
  const decodedClaims = rootClaimsRead.state !== 'absent' || verdictsTexts.length > 0 || verdictsStateOverride !== null
    ? decodeClaimsAndVerdicts({ claimsText: rootClaimsRead.text, verdictsTexts })
    : null
  // BUG-959：读态贯穿 decode——任一轮 unreadable/empty/invalid 时保留 canonical 合并计数，
  // 但 verdictsState 必须显性呈现该失败态（canonical mergeVerdictsDocuments 的 firstError 语义）。
  const claimsSummary: ClaimsSummary | null = decodedClaims === null
    ? null
    : {
      ...decodedClaims,
      ...(rootClaimsRead.state !== 'ok' && rootClaimsRead.state !== 'absent' ? { claimsState: rootClaimsRead.state } : {}),
      ...(verdictsStateOverride !== null ? { verdictsState: verdictsStateOverride } : {}),
    }

  // 3. Evidence Matrix 零影子折叠（BUG-1108：evidence/ 为 symlink 或非目录时报 unreadable）
  const evidencePath = join(bundleDir, 'evidence')
  let evidenceDirState: DomainArtifactState = 'absent'
  try {
    const evStat = lstatSync(evidencePath)
    const realRoot = realpathSync(bundleDir)
    if (evStat.isSymbolicLink() || !evStat.isDirectory()) {
      evidenceDirState = 'unreadable'
    } else if (!realpathSync(evidencePath).startsWith(`${realRoot}${sep}`)) {
      evidenceDirState = 'unreadable'
    } else {
      evidenceDirState = 'ok'
    }
  } catch (error) {
    evidenceDirState = errnoCodeOf(error) === 'ENOENT' ? 'absent' : 'unreadable'
  }
  const evidenceFilenames = evidenceDirState === 'ok' ? listEvidenceFilenames(bundleDir) : []
  const samples: DomainEvidenceCardSample[] = evidenceFilenames.map((name) => {
    const r = readOptionalSafe(bundleDir, `evidence/${name}`)
    return { name, state: r.state, text: r.text }
  })
  const evidenceMatrix = foldEvidenceSummary({
    topicsState: topicsRead.state,
    topicsText: topicsRead.text,
    evidenceState: evidenceDirState,
    cards: samples,
  })

  // 4. 终稿版本选择（v10 > v2 且同版读者版不压过新版审计版；BUG-1108：过滤 symlink/非普通/空文件后再选版）
  let finalDirFiles: string[] = []
  const finalDir = join(bundleDir, 'final')
  if (existsSync(finalDir)) {
    try {
      const st = lstatSync(finalDir)
      const realRoot = realpathSync(bundleDir)
      if (!st.isSymbolicLink() && st.isDirectory() && realpathSync(finalDir).startsWith(`${realRoot}${sep}`)) {
        finalDirFiles = readdirSync(finalDir).filter((name) => {
          try {
            const entryPath = join(finalDir, name)
            const est = lstatSync(entryPath)
            if (est.isSymbolicLink() || !est.isFile() || est.nlink > 1 || est.size === 0) return false
            if (!realpathSync(entryPath).startsWith(`${realRoot}${sep}`)) return false
            // BUG-1178 / BUG-1221：拒收纯空白或超出 MAX_BUNDLE_FILE_BYTES 的 final/vN.md（分块扫描零全量 OOM）。
            return isNonBlankRegularFileBounded(entryPath, est.size, MAX_BUNDLE_FILE_BYTES)
          } catch {
            return false
          }
        })
      }
    } catch {
      finalDirFiles = []
    }
  }
  const hasRootFinalMd = readOptionalSafe(bundleDir, 'final.md').state === 'ok'
  const finalFiles = selectPreferredFinalFiles(finalDirFiles, hasRootFinalMd)

  // M1.1 路径 β：v3 PASS 须核验终稿原始字节 SHA-256；若对应 final/v<finalRef>.md 已冻结则验冻结副本，
  // 且当工作稿 final.md 在盘时亦须与当前 finalRef 签名一致（防冻结后篡改副本，也防改工作稿误沿用旧 PASS；
  // rerun 时 finalRef=2 且 final/v2.md 尚未冻结，故不被旧 final/v1.md 假 conflict）。
  let verdict: DomainReviewVerdict = verdictBase
  let bindingFailureDetail: string | undefined
  if (verdict === 'pass' && parsedDecl !== null && parsedDecl.ok && parsedDecl.value.version === 3) {
    const binding = verifyReadinessBundleBinding({
      declaration: parsedDecl.value,
      readSha256: (relPath, skipIfMissing) => {
        try {
          const res = readBundleFileBytesSafe(bundleDir, relPath, MAX_BUNDLE_FILE_BYTES)
          if (!res.exists) return skipIfMissing ? null : { targetLabel: relPath, actualSha256: null }
          return {
            targetLabel: relPath,
            actualSha256: createHash('sha256').update(res.bytes).digest('hex'),
          }
        } catch {
          // 目标越界或不可读时按 final_unreadable 降级 conflict，不崩整份状态投影
          return { targetLabel: relPath, actualSha256: null }
        }
      },
    })
    if (!binding.ok) {
      verdict = 'conflict'
      bindingFailureDetail = binding.detail
    }
  }
  const status = verdictToStatus(verdict)
  const readinessSummary = bindingFailureDetail
    ?? reading.detail
    ?? (counts !== null
      ? `readiness=${status} (critical=${counts.critical}, major=${counts.major}, minor=${counts.minor}, unverified=${counts.unverified}, rechecked_urls=${counts.rechecked_urls})`
      : `readiness=${status}`)
  const finalRef = parsedDecl !== null && parsedDecl.ok && typeof parsedDecl.value.finalRef === 'number'
    ? parsedDecl.value.finalRef
    : undefined
  const readinessDetails: ReadinessDetails = {
    status,
    verdict,
    conditional: verdict === 'pass' && reading.conditional,
    ...(round !== undefined ? { round } : {}),
    ...(finalRef !== undefined ? { finalRef } : {}),
    ...(at !== undefined ? { at } : {}),
    counts,
    summary: readinessSummary,
  }

  const briefIsStaleUnversioned = finalFiles.brief === 'final/brief.json'
    && finalFiles.audit !== null
    && /^final\/v\d+\.md$/.test(finalFiles.audit)
  const briefText = finalFiles.brief !== null && !briefIsStaleUnversioned
    ? readOptionalSafe(bundleDir, finalFiles.brief).text
    : null
  const readableText = finalFiles.reader !== null ? readOptionalSafe(bundleDir, finalFiles.reader).text : null
  const hasReadableContent = readableText !== null && readableText.trim() !== ''
  const finalText = finalFiles.audit !== null ? readOptionalSafe(bundleDir, finalFiles.audit).text : null
  const preferredMatchesReader = finalFiles.preferred !== null && finalFiles.preferred === finalFiles.reader

  const executiveSummary = extractExecutiveSummary({
    briefText,
    readableText: preferredMatchesReader ? readableText : null,
    finalText: preferredMatchesReader ? null : finalText,
    findingsText: findingsRead.text,
    fallbackText: options.fallbackText ?? null,
  })

  const availableArtifacts: ReportArtifactKind[] = []
  if (finalFiles.reader !== null) availableArtifacts.push('readable')
  if (finalFiles.audit !== null) availableArtifacts.push('final')
  if (findingsRead.state === 'ok') availableArtifacts.push('findings')
  if (reviewRead.state === 'ok') availableArtifacts.push('review')
  if (readinessRead.state === 'ok') availableArtifacts.push('readiness')
  if (evidenceFilenames.length > 0) availableArtifacts.push('evidence_list', 'evidence')

  const progress = projectBundleProgress({
    slug,
    runType,
    hasQuestion: questionRead.state === 'ok',
    hasPlanOrTopics: planRead.state === 'ok' || topicsRead.state === 'ok',
    hasFindings: findingsRead.state === 'ok',
    hasFinalDraft: finalFiles.audit !== null || hasRootFinalMd,
    // BUG-956：0 字节 reader 不是「可读读者版」，不得冒充 reader_prep。
    hasReadable: hasReadableContent,
    hasReviewArtifact: reviewRead.state === 'ok' || readinessRead.state === 'ok',
    evidenceCount: evidenceMatrix.validCards,
    gapCount: evidenceMatrix.gapCards,
    reviewVerdict: verdict,
    ...liveProgressOptionsOf(options),
  })

  // verified: Critic 明确 PASS，或 quick 且协议无 Critic 审查义务（reviewExempt）且无冲突/失败
  const verified = verdict === 'pass'
    || (runType === 'quick_factual' && reviewExempt && verdict === 'absent' && options.delivered === true)

  return {
    slug,
    bundleDir,
    runType,
    reviewExempt,
    readinessDetails,
    readinessPath,
    verified,
    claimsSummary,
    evidenceCards: evidenceMatrix.cards,
    evidenceFilenames,
    evidenceState: evidenceDirState,
    evidenceCount: evidenceMatrix.validCards,
    gapCount: evidenceMatrix.gapCards,
    finalFiles,
    progress,
    availableArtifacts,
    executiveSummary,
  }
}
