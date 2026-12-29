/**
 * artifacts.ts — 硬化工作区/产物读取器、零影子 Critic 裁决投影与报告分层分页引擎。
 *
 * 安全红线（N20/N21/N22）：
 *   1. `evidenceId` 的文件名合法性用 canonical `isEvidenceCardName`（unicode 卡也合法），
 *      并继续拒绝 `..`、`/`、`\`、空字节与 `_` 前缀 sentinel；
 *   2. 任意盘上读取必须先 `lstatSync` 拒绝符号链接与非普通文件，再 `realpathSync` 确认落在 `bundleDir + sep` 内；
 *   3. 单次读取上限 512KB，防止大文件 OOM；
 *   4. 所有截断尾注零本机绝对路径泄露，只通过 `offset` 与 `resourceUri` 引导续读；
 *   5. 所有 readiness / claims / evidence / 版本选择与摘要提取 100% 复用 `dsh-deep-research-pack/domain`（零影子契约）。
 */
import { createHash } from 'node:crypto'
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { errnoCodeOf } from './atomic-fs.ts'
import {
  DRT_BUNDLE_DIR_RE,
  decodeClaimsAndVerdicts,
  extractExecutiveSummary,
  foldEvidenceSummary,
  isEvidenceCardName,
  maskMarkdownLines,
  parseReadinessDeclaration,
  projectBundleProgress,
  readinessOfSources,
  reviewVerdictOf,
  runTypeFromQuestionText,
  selectPreferredFinalFiles,
  verifyReadinessBundleBinding,
  type DomainBundleProgress,
  type DomainArtifactState,
  type DomainEvidenceCardSample,
  type DomainEvidenceMeta,
  type DomainReadinessCounts,
  type DomainReviewVerdict,
  type DomainRunHitlKind,
  type DomainRunPhase,
  type DomainRunType,
  type PreferredFinalFiles,
} from 'dsh-deep-research-pack/domain'
import type { ClaimsSummary, ReadinessDetails, ReportArtifactKind } from './types.ts'

export const MAX_ARTIFACT_READ_BYTES = 512 * 1024
/** 盘面字节级核验/非空白扫描统一封顶（16 MB），杜绝超大产物 OOM 或阻塞事件循环。 */
export const MAX_BUNDLE_FILE_BYTES = 16 * 1024 * 1024

/** 分块扫描文件是否包含任意非空白字符（超上限立即拒收，避免全量读入大文件）。 */
function isNonBlankRegularFileBounded(entryPath: string, sizeBytes: number, maxBytes = MAX_BUNDLE_FILE_BYTES): boolean {
  if (sizeBytes <= 0 || sizeBytes > maxBytes) return false
  const chunk = Buffer.allocUnsafe(64 * 1024)
  let fd: number | undefined
  try {
    fd = openSync(entryPath, 'r')
    let scanned = 0
    while (scanned < maxBytes) {
      const toRead = Math.min(chunk.length, maxBytes - scanned)
      const bytesRead = readSync(fd, chunk, 0, toRead, scanned)
      if (bytesRead <= 0) break
      const slice = chunk.subarray(0, bytesRead)
      // Fast ASCII/UTF-8 whitespace check without allocating decoded full-file strings.
      if (/\S/.test(slice.toString('utf8'))) return true
      scanned += bytesRead
    }
    return false
  } catch {
    return false
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd) } catch { /* @silent-catch: close cleanup must not mask scan result */ }
    }
  }
}

export const PARTIAL_UNVERIFIED_BANNER =
  '> [!WARNING] UNVERIFIED PARTIAL DRAFT — Critic verification did NOT pass. Treat every claim below as provisional and disclose verification gaps to the end user.'

/** 安全读取错误（由 `service.ts`/`tools.ts` 转成机器可读错误码）。 */
export class ArtifactReadError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ArtifactReadError'
    this.code = code
  }
}

function normalizeEvidenceFilenameWith(rawId: string, trim: boolean): string {
  const candidate = trim ? rawId.trim() : rawId
  if (
    candidate === ''
    || candidate.includes('\0')
    || candidate.includes('/')
    || candidate.includes('\\')
    || candidate.includes('..')
    || candidate.endsWith('.')
  ) {
    throw new ArtifactReadError('INVALID_EVIDENCE_ID', `Invalid evidenceId: ${rawId}`)
  }
  const filename = /\.md$/i.test(candidate) ? candidate : `${candidate}.md`
  if (!isEvidenceCardName(filename)) {
    throw new ArtifactReadError('INVALID_EVIDENCE_ID', `Invalid evidenceId: ${rawId}`)
  }
  return filename
}

/** 校验证据 ID（允许传 `e1` 或 `e1.md`；文件名合法性走 canonical `isEvidenceCardName`，仍严禁路径穿越、分隔符、尾点与空字节）。 */
export function normalizeEvidenceFilename(rawId: string): string {
  return normalizeEvidenceFilenameWith(rawId, true)
}

/** BUG-1223：不做 trim 的精确解析——带前导/尾随空格的合法文件名必须能原样读回。 */
export function normalizeEvidenceFilenameExact(rawId: string): string {
  return normalizeEvidenceFilenameWith(rawId, false)
}

/** BUG-1223：evidenceId 必须与 normalizeEvidenceFilename 可逆；能去掉一层 .md 且往返成立才去掉，否则用全文件名。 */
export function evidenceIdOf(filename: string): string {
  const stripped = filename.replace(/\.md$/i, '')
  if (stripped !== '') {
    try {
      if (normalizeEvidenceFilename(stripped) === filename) return stripped
    } catch { /* @silent-catch: evidenceId 往返不可逆时回落全文件名 */ }
  }
  return filename
}

/** 硬化读取 bundle 内相对路径普通文件原始字节（拒 symlink / hardlink / 目录逃逸 / 超限）。 */
function readBundleFileBytesSafe(
  bundleDir: string,
  relPath: string,
  maxBytes = MAX_ARTIFACT_READ_BYTES,
): { readonly exists: true; readonly bytes: Buffer } | { readonly exists: false } {
  if (
    relPath === ''
    || relPath.includes('\0')
    || relPath.startsWith('/')
    || relPath.includes('\\')
    || relPath.split('/').some(seg => seg === '' || seg === '.' || seg === '..')
  ) {
    throw new ArtifactReadError('PATH_TRAVERSAL_BLOCKED', `Rejected unsafe artifact path: ${relPath}`)
  }
  let rootStat: ReturnType<typeof lstatSync>
  try {
    rootStat = lstatSync(bundleDir)
  } catch (error) {
    if (errnoCodeOf(error) === 'ENOENT') return { exists: false }
    throw error
  }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new ArtifactReadError('PATH_TRAVERSAL_BLOCKED', 'Bundle root must be a real directory')
  }
  const realRoot = realpathSync(bundleDir)
  const parts = relPath.split('/')
  let cur = bundleDir
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]
    if (part === undefined) continue
    cur = join(cur, part)
    let st: ReturnType<typeof lstatSync>
    try {
      st = lstatSync(cur)
    } catch (error) {
      if (errnoCodeOf(error) === 'ENOENT') return { exists: false }
      throw error
    }
    if (st.isSymbolicLink()) {
      throw new ArtifactReadError('SYMLINK_BLOCKED', `Refused to read symlink artifact: ${relPath}`)
    }
    const isLast = i === parts.length - 1
    if (!isLast && !st.isDirectory()) return { exists: false }
    if (isLast) {
      if (!st.isFile()) return { exists: false }
      if (st.nlink > 1) {
        throw new ArtifactReadError('HARDLINK_BLOCKED', `Refused to read hardlinked artifact (nlink=${st.nlink}): ${relPath}`)
      }
      if (st.size > maxBytes) {
        throw new ArtifactReadError('ARTIFACT_TOO_LARGE', `Artifact ${relPath} exceeds ${maxBytes} bytes limit`)
      }
    }
  }
  const realTarget = realpathSync(cur)
  if (!realTarget.startsWith(`${realRoot}${sep}`)) {
    throw new ArtifactReadError('PATH_TRAVERSAL_BLOCKED', `Artifact path escapes bundle boundary: ${relPath}`)
  }
  return { exists: true, bytes: readFileSync(realTarget) }
}

/** 硬化读取 bundle 内相对路径普通文本文件（拒 symlink / hardlink / 目录逃逸 / 超 512KB）。 */
export function readBundleFileSafe(
  bundleDir: string,
  relPath: string,
  maxBytes = MAX_ARTIFACT_READ_BYTES,
): { readonly exists: true; readonly content: string } | { readonly exists: false } {
  const res = readBundleFileBytesSafe(bundleDir, relPath, maxBytes)
  if (!res.exists) return res
  return { exists: true, content: res.bytes.toString('utf8') }
}

/** 列出 bundle 内合法 `evidence/*.md` 文件名（跳过 symlink / hardlink / 含 `..` 与非 `.md`）。 */
export function listEvidenceFilenames(bundleDir: string): string[] {
  const evidenceDir = join(bundleDir, 'evidence')
  if (!existsSync(evidenceDir)) return []
  try {
    const dirStat = lstatSync(evidenceDir)
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return []
    const realRoot = realpathSync(bundleDir)
    if (!realpathSync(evidenceDir).startsWith(`${realRoot}${sep}`)) return []
    const out: string[] = []
    for (const ent of readdirSync(evidenceDir, { withFileTypes: true })) {
      if (!isEvidenceCardName(ent.name) || ent.name.includes('..')) continue
      const full = join(evidenceDir, ent.name)
      try {
        const st = lstatSync(full)
        if (st.isSymbolicLink() || !st.isFile() || st.nlink > 1) continue
        if (!realpathSync(full).startsWith(`${realRoot}${sep}`)) continue
        out.push(ent.name)
      } catch {
        /* @silent-catch: 跳过单条不可读/竞态消失的证据条目 */
      }
    }
    return out.sort()
  } catch {
    return []
  }
}

/** 解析工作区内的权威 `drt_<slug>` 目录（优先 `preferredSlug`，否则按 `mtimeMs` 降序选最新）。 */
export function resolveBundleDir(
  workspaceDir: string,
  preferredSlug?: string | null,
): { readonly slug: string; readonly dir: string } | null {
  if (!existsSync(workspaceDir)) return null
  let realWs: string
  try {
    const wsStat = lstatSync(workspaceDir)
    if (wsStat.isSymbolicLink() || !wsStat.isDirectory()) return null
    realWs = realpathSync(workspaceDir)
  } catch {
    return null
  }

  const checkDir = (dirName: string): { readonly slug: string; readonly dir: string; readonly mtimeMs: number } | null => {
    if (!DRT_BUNDLE_DIR_RE.test(dirName)) {
      return null
    }
    const candidate = join(workspaceDir, dirName)
    if (!existsSync(candidate)) return null
    try {
      const st = lstatSync(candidate)
      if (st.isSymbolicLink() || !st.isDirectory()) return null
      if (!realpathSync(candidate).startsWith(`${realWs}${sep}`)) return null
      return { slug: dirName.slice(4), dir: candidate, mtimeMs: statSync(candidate).mtimeMs }
    } catch {
      return null
    }
  }

  if (typeof preferredSlug === 'string' && preferredSlug.trim() !== '') {
    const bare = preferredSlug.trim().replace(/^drt_/, '')
    const hit = checkDir(`drt_${bare}`)
    if (hit !== null) return { slug: hit.slug, dir: hit.dir }
  }

  let candidates: Array<{ readonly slug: string; readonly dir: string; readonly mtimeMs: number }> = []
  try {
    candidates = readdirSync(workspaceDir)
      .filter(name => name.startsWith('drt_'))
      .map(name => checkDir(name))
      .filter((x): x is { readonly slug: string; readonly dir: string; readonly mtimeMs: number } => x !== null)
      .sort((a, b) => (b.mtimeMs !== a.mtimeMs ? b.mtimeMs - a.mtimeMs : (b.slug < a.slug ? -1 : b.slug > a.slug ? 1 : 0)))
  } catch {
    return null
  }
  const best = candidates[0]
  return best === undefined ? null : { slug: best.slug, dir: best.dir }
}

/** 单次工作区盘面完整投影结果（零影子解析）。 */
export interface BundleInspection {
  readonly slug: string | null
  readonly bundleDir: string | null
  readonly runType: DomainRunType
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

function readOptionalSafe(bundleDir: string, relPath: string): { readonly state: 'ok' | 'absent' | 'empty' | 'unreadable'; readonly text: string | null } {
  try {
    const res = readBundleFileSafe(bundleDir, relPath)
    if (!res.exists) return { state: 'absent', text: null }
    if (res.content.trim() === '') return { state: 'empty', text: res.content }
    return { state: 'ok', text: res.content }
  } catch {
    return { state: 'unreadable', text: null }
  }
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
  const runType = runTypeFromQuestionText(questionRead.text)

  // 1. Critic readiness 零影子裁决（严格通过 dsh-deep-research-pack/domain，含 v3 reviewSha256 绑定）
  const reviewPath = join(bundleDir, 'review.md')
  const reviewBytesRes = existsSync(reviewPath)
    ? readBundleFileBytesSafe(bundleDir, 'review.md', MAX_BUNDLE_FILE_BYTES)
    : null
  const actualReviewSha256 = reviewBytesRes !== null && reviewBytesRes.exists
    ? createHash('sha256').update(reviewBytesRes.bytes).digest('hex')
    : null
  const reading = readinessOfSources({
    reviewText: reviewRead.text,
    declarationText: readinessRead.state === 'ok' || readinessRead.state === 'empty' ? readinessRead.text : null,
    hasReviewDir,
    ...(actualReviewSha256 === null ? {} : { actualReviewSha256 }),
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

  // verified: Critic 明确 PASS，或 quick_factual 明确豁免审查且无冲突/失败
  const verified = verdict === 'pass' || (runType === 'quick_factual' && verdict === 'absent' && options.delivered === true)

  return {
    slug,
    bundleDir,
    runType,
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

/** 提取 Markdown 一至三级标题目录大纲（供 `view: "brief"` 导航；围栏/注释经 canonical 遮罩）。 */
export function extractMarkdownOutline(markdown: string): string[] {
  const out: string[] = []
  for (const line of maskMarkdownLines(markdown.replace(/^\uFEFF/, ''))) {
    const m = /^(#{1,3})\s+(.+)$/.exec(line.trim())
    if (m?.[1] !== undefined && m[2] !== undefined) {
      out.push(`${m[1]} ${m[2].trim()}`)
      if (out.length >= 40) break
    }
  }
  return out
}

/** 按标题关键词抽取单个章节内容（不区分大小写子串匹配；未命中返回 null；围栏/注释经 canonical 遮罩）。 */
export function extractMarkdownSection(markdown: string, sectionQuery: string): string | null {
  const needle = sectionQuery.trim().toLowerCase()
  if (needle === '') return null
  const lines = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  const maskedLines = maskMarkdownLines(markdown.replace(/^\uFEFF/, ''))
  let matchStart = -1
  let matchLevel = 0
  for (let i = 0; i < maskedLines.length; i += 1) {
    const line = maskedLines[i] ?? ''
    const m = /^(#{1,6})\s+(.+)$/.exec(line.trim())
    if (m?.[1] === undefined || m[2] === undefined) continue
    const level = m[1].length
    const title = m[2].trim().toLowerCase()
    if (matchStart === -1) {
      if (title.includes(needle)) {
        matchStart = i
        matchLevel = level
      }
    } else if (level <= matchLevel) {
      return lines.slice(matchStart, i).join('\n').trim()
    }
  }
  if (matchStart >= 0) {
    return lines.slice(matchStart).join('\n').trim()
  }
  return null
}

/**
 * BUG-960：partial_unverified 的 UNVERIFIED 横幅唯一判据（tool 的 report 视图与 MCP Resources 镜像共用）。
 * 仅 text/markdown 工件加横幅；已带横幅不重复；delivered 等其它状态原样返回。
 */
export function withPartialUnverifiedBanner(
  text: string,
  input: { readonly status: string; readonly mimeType: string },
): string {
  if (
    input.status !== 'partial_unverified'
    || input.mimeType !== 'text/markdown'
    || text.startsWith(PARTIAL_UNVERIFIED_BANNER)
  ) {
    return text
  }
  return `${PARTIAL_UNVERIFIED_BANNER}\n\n${text}`
}

/** 续读调用参数（nextAction 与分页尾注共用的事实源）。 */
export interface ContinuationCall {
  readonly jobId: string
  readonly view: 'brief' | 'full' | 'artifact'
  readonly artifact: ReportArtifactKind
  readonly section?: string
  readonly evidenceId?: string
}

/**
 * BUG-949：构造续读 `research_report(...)` 的实参串——nextAction 与正文截断尾注共用，
 * 保留 `section` / `evidenceId` 等全部收窄参数；brief 续读自动升为 full。
 */
export function nextCallArgs(input: ContinuationCall, offset: number): string {
  const args = [
    `jobId=${JSON.stringify(input.jobId)}`,
    `view=${JSON.stringify(input.view === 'brief' ? 'full' : input.view)}`,
    `artifact=${JSON.stringify(input.artifact)}`,
  ]
  if (input.section !== undefined) args.push(`section=${JSON.stringify(input.section)}`)
  if (input.evidenceId !== undefined) args.push(`evidenceId=${JSON.stringify(input.evidenceId)}`)
  args.push(`offset=${String(offset)}`)
  return args.join(', ')
}

function isHighSurrogateCodeUnit(code: number): boolean {
  return code >= 0xD800 && code <= 0xDBFF
}

function isLowSurrogateCodeUnit(code: number): boolean {
  return code >= 0xDC00 && code <= 0xDFFF
}

/**
 * 纯协议内分页切片（零本机路径泄露，给出清晰 `offset` 与 `resourceUri` 续读指引）。
 *
 * BUG-958：切片端点回退到 UTF-16 code point 边界（每页都是合法文本；调用方 offset 落在
 * 代理对中间时起点推进到下一个 code point 边界）。
 * BUG-983：`maxChars` 是 content 的总预算——截断尾注也计入，必要时缩短 slice 让位。
 */
export function paginateArtifactText(input: {
  readonly fullText: string
  readonly offset: number
  readonly maxChars: number
  readonly jobId: string
  readonly view: 'brief' | 'full' | 'artifact'
  readonly artifact: ReportArtifactKind
  readonly resourceUri: string
  readonly section?: string
  readonly evidenceId?: string
}): {
  readonly content: string
  readonly offset: number
  readonly returnedChars: number
  readonly totalChars: number
  readonly hasMore: boolean
  readonly nextOffset: number | null
} {
  const totalChars = input.fullText.length
  const requestedOffset = Math.max(0, Math.min(totalChars, Math.trunc(input.offset)))
  const safeMax = Math.max(256, Math.min(60_000, Math.trunc(input.maxChars)))
  let safeOffset = requestedOffset
  if (
    safeOffset > 0
    && safeOffset < totalChars
    && isLowSurrogateCodeUnit(input.fullText.charCodeAt(safeOffset))
    && isHighSurrogateCodeUnit(input.fullText.charCodeAt(safeOffset - 1))
  ) {
    safeOffset += 1
  }

  const boundaryEnd = (proposedEnd: number): number => {
    let end = Math.max(safeOffset, Math.min(totalChars, proposedEnd))
    if (
      end > safeOffset
      && end < totalChars
      && isHighSurrogateCodeUnit(input.fullText.charCodeAt(end - 1))
      && isLowSurrogateCodeUnit(input.fullText.charCodeAt(end))
    ) {
      end -= 1
    }
    return end
  }

  const fullNote = (endOffset: number): string =>
    `\n\n...[truncated at ${endOffset}/${totalChars} chars; call research_report(${nextCallArgs(input, endOffset)}) or read MCP resource ${input.resourceUri}]`
  const compactNote = (endOffset: number): string =>
    `\n\n...[truncated at ${endOffset}/${totalChars} chars; call research_report with the same arguments and offset=${String(endOffset)} (see nextAction) or read MCP resource ${input.resourceUri}]`

  const fit = (noteFor: (end: number) => string): { end: number; note: string; hasMore: boolean } => {
    let end = boundaryEnd(safeOffset + safeMax)
    let hasMore = end < totalChars
    let note = hasMore ? noteFor(end) : ''
    for (let attempt = 0; attempt < 16 && hasMore; attempt += 1) {
      const overflow = (end - safeOffset) + note.length - safeMax
      if (overflow <= 0) break
      const nextEnd = boundaryEnd(end - overflow)
      if (nextEnd >= end) break
      end = nextEnd
      hasMore = end < totalChars
      note = hasMore ? noteFor(end) : ''
    }
    return { end, note, hasMore }
  }

  let page = fit(fullNote)
  if (page.hasMore && (page.end - safeOffset) + page.note.length > safeMax) {
    // 极长 section/evidenceId 让完整尾注塞不进 maxChars：退到不依赖参数的紧凑尾注。
    page = fit(compactNote)
  }
  if (page.hasMore && (page.end - safeOffset) + page.note.length > safeMax) {
    // 病态长尾注（超长 resourceUri 等）：宁可不带尾注也必须让 content 落在 maxChars 内并保证前进。
    const end = boundaryEnd(safeOffset + safeMax)
    page = { end, note: '', hasMore: end < totalChars }
  }
  if (page.hasMore && page.end <= safeOffset) {
    let end = safeOffset + 1
    if (end < totalChars && isHighSurrogateCodeUnit(input.fullText.charCodeAt(safeOffset))) end += 1
    end = Math.min(totalChars, end)
    page = { end, note: '', hasMore: end < totalChars }
  }

  const slice = input.fullText.slice(safeOffset, page.end)
  const content = page.hasMore ? `${slice}${page.note}` : slice
  const nextOffset = page.hasMore ? page.end : null
  return {
    content,
    offset: safeOffset,
    returnedChars: slice.length,
    totalChars,
    hasMore: page.hasMore,
    nextOffset,
  }
}
