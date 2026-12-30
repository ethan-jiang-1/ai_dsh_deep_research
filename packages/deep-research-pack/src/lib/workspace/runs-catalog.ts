/**
 * runs-catalog.ts —— 工作区 Research Hub 的纯折算（run 档案三位置扫描 + 内置 8 透镜表）。
 *
 * 纪律：
 * - 零 Node built-ins / 零 React；通过 `RunSource` + `readArtifact` 读文件，浏览器与 Node 都能测；
 * - 复用 `questionBodyLineOf` / `isEvidenceCardName` / `finalVersionOf` / `readableVersionOf` /
 *   `resolveReadinessWithFinalBinding` / `receiptTargetPresenceOf` / `reviewVerdictOf` / `readArtifact`，不复制第二份语义；
 * - 可选目录（`archive/` / `_abandoned/`）`missing` 不计目录错误；任何桶/bundle 读失败 =
 *   诚实标记 `dirErrors` 或 `status: 'unreadable'` + `evidenceCount: null`。
 */
import {
  questionBodyLineOf,
  isEvidenceCardName,
  readArtifact,
  type JsonDecoder,
  openRun,
  type RunSource,
  type RunView,
  decodeDeliveredReceipt,
  deliveryFromReceipt,
  finalVersionOf,
  isLegacyDeliveredReceipt,
  readableVersionOf,
  receiptDeclaredVersionOf,
  receiptTargetPresenceOf,
  type DeliveredReceiptData,
} from '../run/bundle.ts'
import {
  resolveReadinessWithFinalBinding,
  reviewVerdictOf,
  type ReviewVerdict,
} from '../review/review-readiness.ts'

export type RunLocation = 'active' | 'archive' | 'abandoned'

export type RunCatalogStatus =
  | 'delivered'
  | 'reviewed_pass'
  | 'reviewed_fail'
  | 'reviewed_conflict'
  | 'in_progress'
  | 'archived'
  | 'abandoned'
  | 'unreadable'

export interface RunCatalogEntry {
  readonly slug: string
  readonly dirName: string
  readonly rootPath: string
  readonly location: RunLocation
  readonly title: string
  readonly status: RunCatalogStatus
  readonly delivered: boolean
  readonly hasFinalMd: boolean
  readonly latestFinalVersion: number | null
  readonly latestReaderVersion: number | null
  readonly evidenceCount: number | null
  readonly reviewVerdict: ReviewVerdict
  readonly error?: string
}

export interface RunCatalogDirError {
  readonly location: RunLocation
  readonly path: string
  readonly error: string
}

export interface RunCatalogResult {
  readonly runs: readonly RunCatalogEntry[]
  readonly dirErrors: readonly RunCatalogDirError[]
}

export interface LensSpec {
  readonly id: string
  readonly pairsWith: readonly string[]
}

/** 内置 8 个研究透镜标识（正本 = content/lenses/*.md；显示文案归 locales）。 */
export const BUILT_IN_LENSES: readonly LensSpec[] = [
  { id: 'official', pairsWith: ['practitioner', 'quant'] },
  { id: 'academic', pairsWith: ['practitioner', 'quant'] },
  { id: 'adversarial', pairsWith: ['official', 'quant'] },
  { id: 'quant', pairsWith: ['adversarial', 'practitioner'] },
  { id: 'practitioner', pairsWith: ['official', 'quant'] },
  { id: 'historical', pairsWith: ['official', 'structural'] },
  { id: 'structural', pairsWith: ['historical', 'practitioner'] },
  { id: 'regulatory', pairsWith: ['official', 'practitioner'] },
] as const

const BUCKETS: readonly { readonly location: RunLocation; readonly path: string }[] = [
  { location: 'active', path: '.' },
  { location: 'archive', path: 'archive' },
  { location: 'abandoned', path: '_abandoned' },
]

export const DRT_DIR_RE = /^drt_([A-Za-z0-9][A-Za-z0-9._-]*)$/

const rawJsonTextDecoder: JsonDecoder<string> = (_raw, text) => ({ ok: true, value: text })

function hasFileEntry(view: RunView, name: string): boolean {
  return view.entries.some(entry => entry.name === name && entry.type === 'file')
}

function hasDirEntry(view: RunView, name: string): boolean {
  return view.entries.some(entry => entry.name === name && entry.type === 'directory')
}

function deriveStatus(args: {
  readonly location: RunLocation
  readonly unreadable: boolean
  readonly delivered: boolean
  readonly finalOnDisk: boolean
  readonly verdict: ReviewVerdict
}): RunCatalogStatus {
  if (args.unreadable) return 'unreadable'
  if (args.location === 'abandoned') return 'abandoned'
  if (args.location === 'archive') return 'archived'
  // BUG-887：审查 fail/conflict 必须先于“已交付”告警；回执只有在终稿确实在盘时才算 delivered。
  if (args.verdict === 'fail') return 'reviewed_fail'
  if (args.verdict === 'conflict') return 'reviewed_conflict'
  if (args.delivered && args.finalOnDisk) return 'delivered'
  if (args.verdict === 'pass') return 'reviewed_pass'
  return 'in_progress'
}

type CatalogReceiptDecoded =
  | { readonly kind: 'v1'; readonly receipt: DeliveredReceiptData }
  | { readonly kind: 'legacy' }

function decodeCatalogReceipt(
  raw: unknown,
): { readonly ok: true; readonly value: CatalogReceiptDecoded } | { readonly ok: false; readonly detail: string } {
  const v1 = decodeDeliveredReceipt(raw)
  if (v1.ok) return { ok: true, value: { kind: 'v1', receipt: v1.value } }
  if (isLegacyDeliveredReceipt(raw)) return { ok: true, value: { kind: 'legacy' } }
  return v1
}

/** 扫描当前工作区 `.`、`archive/`、`_abandoned/` 下的全部 `drt_*` 研究档案。
 * 不因 `archive/` / `_abandoned/` 缺席报错；任何可读性异常诚实记录到 `dirErrors` 或单条 `unreadable`。
 */
export async function scanRunsCatalog(source: RunSource, signal?: AbortSignal): Promise<RunCatalogResult> {
  const dirErrors: RunCatalogDirError[] = []
  const runs: RunCatalogEntry[] = []
  const listOpts = signal !== undefined ? { signal } : undefined

  for (const bucket of BUCKETS) {
    const listed = await source.list(bucket.path, listOpts)
    if (!listed.ok) {
      if (listed.reason === 'unreadable') {
        dirErrors.push({
          location: bucket.location,
          path: bucket.path,
          error: listed.detail ?? 'unreadable',
        })
      }
      continue
    }

    const dirs = listed.value
      .filter(entry => (entry.type === 'directory' || entry.type === 'other') && DRT_DIR_RE.test(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name))

    for (const dir of dirs) {
      const slug = dir.name.slice(4)
      const rootPath = bucket.path === '.' ? dir.name : `${bucket.path}/${dir.name}`
      const opened = await openRun(source, rootPath, listOpts)
      if (!opened.ok) {
        runs.push({
          slug,
          dirName: dir.name,
          rootPath,
          location: bucket.location,
          title: slug,
          status: 'unreadable',
          delivered: false,
          hasFinalMd: false,
          latestFinalVersion: null,
          latestReaderVersion: null,
          evidenceCount: null,
          reviewVerdict: 'absent',
          error: opened.detail ?? opened.reason,
        })
        continue
      }

      const view = opened.value
      const hasFinalMd = hasFileEntry(view, 'final.md')

      let title = slug
      let unreadableError: string | undefined
      let delivered = false
      let declaredVersion: number | null = null
      let declaredPath: string | null = null
      if (hasFileEntry(view, 'delivered.json')) {
        const receiptRead = await readArtifact(view, 'delivered.json', {
          ...listOpts,
          decoder: decodeCatalogReceipt,
        })
        if (receiptRead.state === 'ok' && receiptRead.value !== null) {
          if (receiptRead.value.kind === 'v1') {
            const parsedDelivery = deliveryFromReceipt(receiptRead.value.receipt, slug)
            delivered = parsedDelivery !== null
            declaredPath = parsedDelivery?.path ?? null
            declaredVersion = receiptDeclaredVersionOf(receiptRead.value.receipt)
          }
          // 历史旧版回执（如 v2 { bundle, version, files }）不报红色损坏，保留已有终稿可读。
        } else if (receiptRead.state === 'unreadable' || receiptRead.state === 'invalid' || receiptRead.state === 'empty') {
          unreadableError = `delivered.json ${receiptRead.state}`
        }
      }

      if (hasFileEntry(view, 'question.md')) {
        const qRead = await readArtifact(view, 'question.md', listOpts)
        if (qRead.state === 'ok') {
          title = questionBodyLineOf(qRead.text) ?? slug
        } else if (qRead.state === 'unreadable') {
          unreadableError = 'question.md unreadable'
        }
      }

      let evidenceCount: number | null = 0
      if (hasDirEntry(view, 'evidence')) {
        const evList = await view.list('evidence', listOpts)
        if (!evList.ok) {
          if (evList.reason === 'unreadable') {
            evidenceCount = null
            unreadableError ??= evList.detail ?? 'evidence/ unreadable'
          }
        } else {
          evidenceCount = evList.value.filter(e => e.type === 'file' && isEvidenceCardName(e.name)).length
        }
      }

      let latestFinalVersion: number | null = null
      let latestReaderVersion: number | null = null
      let finalDirState: 'ok' | 'absent' | 'unreadable' = 'absent'
      const finalFileNames = new Set<string>()
      if (hasDirEntry(view, 'final')) {
        const finList = await view.list('final', listOpts)
        if (finList.ok) {
          finalDirState = 'ok'
          for (const entry of finList.value) {
            if (entry.type !== 'file') continue
            finalFileNames.add(entry.name)
            const fv = finalVersionOf(entry.name)
            if (fv !== null) latestFinalVersion = Math.max(latestFinalVersion ?? 0, fv)
            const rv = readableVersionOf(entry.name)
            if (rv !== null) latestReaderVersion = Math.max(latestReaderVersion ?? 0, rv)
          }
        } else if (finList.reason === 'unreadable') {
          finalDirState = 'unreadable'
          unreadableError ??= finList.detail ?? 'final/ unreadable'
        }
      }

      let verdict: ReviewVerdict = 'absent'
      const hasReviewDir = hasDirEntry(view, 'review')
      if (hasFileEntry(view, 'review.md') || hasReviewDir) {
        const revRead = hasFileEntry(view, 'review.md')
          ? await readArtifact(view, 'review.md', listOpts)
          : null
        const declRead = hasReviewDir
          ? await readArtifact(view, 'review/readiness.json', { ...listOpts, decoder: rawJsonTextDecoder })
          : null
        if (revRead?.state === 'unreadable') {
          verdict = 'unconfirmed'
          unreadableError ??= 'review.md unreadable'
        } else if (declRead?.state === 'unreadable') {
          verdict = 'unconfirmed'
          unreadableError ??= 'review/readiness.json unreadable'
        } else if (declRead?.state === 'invalid') {
          // BUG-1039：readiness.json 损坏不得落入干净 delivered 态。
          verdict = 'unconfirmed'
          unreadableError ??= 'review/readiness.json invalid'
        } else {
          const readFinal = view.readBytes
          const reviewReading = await resolveReadinessWithFinalBinding({
            reviewText: revRead?.state === 'ok' && revRead.text !== null ? revRead.text : undefined,
            declarationText: declRead?.state === 'ok' && declRead.text !== null ? declRead.text : undefined,
            ...(declRead !== null ? { declarationState: declRead.state, declarationDetail: declRead.detail ?? null } : {}),
            hasReviewDir,
            readBundleBytes: readFinal === undefined ? undefined : relPath => readFinal(relPath, listOpts),
          })
          verdict = reviewVerdictOf(reviewReading, {
            ...(revRead ? { review: revRead.state } : {}),
            ...(declRead ? { readiness: declRead.state } : {}),
          })
        }
      }

      // 回执声明精确版本或路径时走单源核验（与状态页 / 胶囊同判）。
      const presence = receiptTargetPresenceOf({
        slug,
        declaredPath,
        declaredVersion,
        hasRootFinal: hasFinalMd,
        finalDirState,
        finalFileNames,
      })
      const finalOnDisk = presence === 'untargeted'
        ? (hasFinalMd || latestFinalVersion !== null || latestReaderVersion !== null)
        : presence === 'present'
      const effectiveDelivered = delivered && finalOnDisk
      runs.push({
        slug,
        dirName: dir.name,
        rootPath,
        location: bucket.location,
        title,
        status: deriveStatus({
          location: bucket.location,
          unreadable: unreadableError !== undefined,
          delivered: effectiveDelivered,
          finalOnDisk,
          verdict,
        }),
        delivered: effectiveDelivered,
        hasFinalMd,
        latestFinalVersion,
        latestReaderVersion,
        evidenceCount,
        reviewVerdict: verdict,
        ...(unreadableError !== undefined ? { error: unreadableError } : {}),
      })
    }
  }

  return { runs, dirErrors }
}

/** 按位置桶优先级挑选该研究档案最合适的可读终稿路径（读者版 > 审计版 > 根 final.md）。 */
export function preferredFinalPathOf(
  run: Pick<RunCatalogEntry, 'rootPath' | 'hasFinalMd' | 'latestFinalVersion' | 'latestReaderVersion'>,
): string | null {
  // BUG-887 / BUG-1036：只有与 latestFinalVersion 同版的读者版才是该版权威读者版；
  // 孤儿更高/更低版本 reader 不得盖过审计版 final/vN.md。
  if (run.latestReaderVersion !== null
    && (run.latestFinalVersion === null || run.latestReaderVersion === run.latestFinalVersion)) {
    return `${run.rootPath}/final/readable-v${run.latestReaderVersion}.md`
  }
  if (run.latestFinalVersion !== null) return `${run.rootPath}/final/v${run.latestFinalVersion}.md`
  if (run.hasFinalMd) return `${run.rootPath}/final.md`
  return null
}

/** 按关键词与位置桶筛选 run 档案。 */
export function filterRunsCatalog(
  runs: readonly RunCatalogEntry[],
  query: string,
  locationFilter: 'all' | RunLocation = 'all',
): readonly RunCatalogEntry[] {
  const q = query.trim().toLowerCase()
  return runs.filter((run) => {
    if (locationFilter !== 'all' && run.location !== locationFilter) return false
    if (q === '') return true
    return (
      run.slug.toLowerCase().includes(q)
      || run.title.toLowerCase().includes(q)
      || run.rootPath.toLowerCase().includes(q)
    )
  })
}

export interface SidebarArchiveSessionMatchLike {
  readonly kind: string
  readonly sessionId?: string | undefined
}

export type SidebarArchiveRunLike = RunCatalogEntry & {
  readonly workspacePath?: string | undefined
  readonly workspaceTitle?: string | undefined
}

export interface SidebarArchiveItem<
  TRun extends SidebarArchiveRunLike = SidebarArchiveRunLike,
  TMatch extends SidebarArchiveSessionMatchLike = SidebarArchiveSessionMatchLike,
> {
  readonly run: TRun
  readonly match: TMatch | undefined
  readonly isDelta: boolean
  readonly isOrphan: boolean
  readonly workspacePath?: string | undefined
  readonly workspaceTitle?: string | undefined
}

export interface PartitionedSidebarArchives<
  TRun extends SidebarArchiveRunLike = SidebarArchiveRunLike,
  TMatch extends SidebarArchiveSessionMatchLike = SidebarArchiveSessionMatchLike,
> {
  readonly all: readonly SidebarArchiveItem<TRun, TMatch>[]
  readonly delta: readonly SidebarArchiveItem<TRun, TMatch>[]
}

const ABNORMAL_ARCHIVE_STATUSES: ReadonlySet<RunCatalogStatus> = new Set([
  'unreadable',
  'reviewed_fail',
  'reviewed_conflict',
])

function archiveUrgencyRank(item: SidebarArchiveItem): number {
  const { run, isOrphan } = item
  if (ABNORMAL_ARCHIVE_STATUSES.has(run.status)) return 0
  if (isOrphan && run.location === 'active') return 1
  if (run.location === 'active' && run.status === 'in_progress') return 2
  if (run.location === 'active' && (run.status === 'delivered' || run.status === 'reviewed_pass')) return 3
  if (run.location === 'archive') return 4
  return 5
}

/**
 * 左侧栏底部「研究档案」抽屉的纯分区与排序（方案 A 补位 4 条铁律）：
 * 1. `location !== 'active'`（`archive/` 或 `_abandoned/`）→ 必入补位；
 * 2. `status` 为 `unreadable` / `reviewed_fail` / `reviewed_conflict` → 必入补位（盘上异常强露头）；
 * 3. 无活跃会话归属（`match.kind !== 'owned'`）→ 必入补位（孤儿目录）；
 * 4. 归属会话不在上方直接可见区 `coveredSessionIds`（已归档或终稿缺失降级）→ 必入补位。
 * 其余已在上方「进行中 / 研究报告」明列的健康档案仅出现在 `all`。
 */
export function partitionSidebarArchives<
  TRun extends RunCatalogEntry & { readonly workspacePath?: string | undefined; readonly workspaceTitle?: string | undefined },
  TMatch extends SidebarArchiveSessionMatchLike = SidebarArchiveSessionMatchLike,
>(
  runs: readonly TRun[],
  options: {
    readonly sessionMatches?: Readonly<Record<string, TMatch | undefined>> | undefined
    readonly coveredSessionIds?: ReadonlySet<string> | undefined
    readonly query?: string | undefined
  } = {},
): PartitionedSidebarArchives<TRun, TMatch> {
  const q = (options.query ?? '').trim().toLowerCase()
  const covered = options.coveredSessionIds ?? new Set<string>()
  const matches = options.sessionMatches ?? {}

  const all: SidebarArchiveItem<TRun, TMatch>[] = []
  const delta: SidebarArchiveItem<TRun, TMatch>[] = []

  for (const run of runs) {
    if (q !== '') {
      const hit = run.slug.toLowerCase().includes(q)
        || run.title.toLowerCase().includes(q)
        || run.rootPath.toLowerCase().includes(q)
      if (!hit) continue
    }
    const matchKey = run.workspacePath !== undefined ? `${run.workspacePath}\u0000${run.rootPath}` : run.rootPath
    const match = matches[matchKey] ?? matches[run.rootPath]
    const ownedId = match?.kind === 'owned' && typeof match.sessionId === 'string' ? match.sessionId : null
    const isOrphan = ownedId === null
    const isAbnormal = ABNORMAL_ARCHIVE_STATUSES.has(run.status)
    const isDelta = run.location !== 'active'
      || isAbnormal
      || isOrphan
      || !covered.has(ownedId)
    const item: SidebarArchiveItem<TRun, TMatch> = {
      run,
      match,
      isDelta,
      isOrphan,
      ...(run.workspacePath !== undefined ? { workspacePath: run.workspacePath } : {}),
      ...(run.workspaceTitle !== undefined ? { workspaceTitle: run.workspaceTitle } : {}),
    }
    all.push(item)
    if (isDelta) delta.push(item)
  }

  const compare = (a: SidebarArchiveItem<TRun, TMatch>, b: SidebarArchiveItem<TRun, TMatch>): number => {
    const rankDiff = archiveUrgencyRank(a) - archiveUrgencyRank(b)
    if (rankDiff !== 0) return rankDiff
    return a.run.rootPath.localeCompare(b.run.rootPath)
  }
  all.sort(compare)
  delta.sort(compare)
  return { all, delta }
}

/** 按关键词筛选内置研究透镜。 */
export function filterLenses(
  lenses: readonly LensSpec[],
  query: string,
  searchableTextOf: (lens: LensSpec) => string = lens => `${lens.id} ${lens.pairsWith.join(' ')}`,
): readonly LensSpec[] {
  const q = query.trim().toLowerCase()
  if (q === '') return lenses
  return lenses.filter(lens => (
    lens.id.toLowerCase().includes(q)
    || lens.pairsWith.some(pair => pair.toLowerCase().includes(q))
    || searchableTextOf(lens).toLowerCase().includes(q)
  ))
}
