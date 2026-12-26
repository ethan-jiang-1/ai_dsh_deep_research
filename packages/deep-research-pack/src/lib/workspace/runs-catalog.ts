/**
 * runs-catalog.ts —— 工作区 Research Hub 的纯折算（run 档案三位置扫描 + 内置 8 透镜表）。
 *
 * 纪律：
 * - 零 Node built-ins / 零 React；通过 `RunSource` + `readArtifact` 读文件，浏览器与 Node 都能测；
 * - 复用 `questionBodyLineOf` / `isEvidenceCardName` / `finalVersionOf` / `readableVersionOf` /
 *   `readinessOfSources` / `reviewVerdictOf` / `readArtifact`，不复制第二份语义；
 * - 可选目录（`archive/` / `_abandoned/`）`missing` 不计目录错误；任何桶/bundle 读失败 =
 *   诚实标记 `dirErrors` 或 `status: 'unreadable'` + `evidenceCount: null`。
 */
import { questionBodyLineOf, isEvidenceCardName } from '../run/artifact-content.ts'
import { readArtifact, type JsonDecoder } from '../run/artifact-read.ts'
import { decodeDeliveredReceipt, deliveryFromReceipt, finalVersionOf, readableVersionOf, receiptDeclaredVersionOf } from '../run/final-target.ts'
import { openRun, type RunSource, type RunView } from '../run/run-context.ts'
import {
  parseReadinessDeclaration,
  readinessOfSources,
  reviewVerdictOf,
  sha256HexOfBytes,
  withReadinessFinalBinding,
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

/**
 * 扫描当前工作区 `.`、`archive/`、`_abandoned/` 下的全部 `drt_*` 研究档案。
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
          decoder: decodeDeliveredReceipt,
        })
        if (receiptRead.state === 'ok') {
          const parsedDelivery = deliveryFromReceipt(receiptRead.value, slug)
          delivered = parsedDelivery !== null
          declaredPath = parsedDelivery?.path ?? null
          declaredVersion = receiptDeclaredVersionOf(receiptRead.value)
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
      const finalFileNames = new Set<string>()
      if (hasDirEntry(view, 'final')) {
        const finList = await view.list('final', listOpts)
        if (finList.ok) {
          for (const entry of finList.value) {
            if (entry.type !== 'file') continue
            finalFileNames.add(entry.name)
            const fv = finalVersionOf(entry.name)
            if (fv !== null) latestFinalVersion = Math.max(latestFinalVersion ?? 0, fv)
            const rv = readableVersionOf(entry.name)
            if (rv !== null) latestReaderVersion = Math.max(latestReaderVersion ?? 0, rv)
          }
        } else if (finList.reason === 'unreadable') {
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
          const reading = readinessOfSources({
            reviewText: revRead?.state === 'ok' && revRead.text !== null ? revRead.text : undefined,
            declarationText: declRead?.state === 'ok' && declRead.text !== null ? declRead.text : undefined,
            hasReviewDir,
          })
          let reviewReading = reading
          const parsedDecl = declRead?.state === 'ok' && declRead.text !== null
            ? parseReadinessDeclaration(declRead.text)
            : null
          if (parsedDecl?.ok === true && parsedDecl.value.version === 3 && reading.pass === true) {
            let actualFinalSha256: string | null = null
            if (view.readBytes !== undefined) {
              const bytes = await view.readBytes('final.md', listOpts)
              if (bytes.ok) actualFinalSha256 = await sha256HexOfBytes(bytes.value)
            }
            reviewReading = withReadinessFinalBinding({
              reading,
              declaration: parsedDecl.value,
              actualFinalSha256,
            })
          }
          verdict = reviewVerdictOf(reviewReading, {
            ...(revRead ? { review: revRead.state } : {}),
            ...(declRead ? { readiness: declRead.state } : {}),
          })
        }
      }

      // BUG-1055 / BUG-1101：回执声明精确版本或 path-only 目标路径时，必须核验该具体文件真实在盘。
      const declaredFinalFile = (() => {
        if (declaredPath === null) return null
        const marker = '/final/'
        const idx = declaredPath.lastIndexOf(marker)
        if (idx !== -1) return { kind: 'ledger' as const, name: declaredPath.slice(idx + marker.length) }
        if (declaredPath.endsWith('/final.md')) return { kind: 'root' as const, name: 'final.md' }
        return null
      })()
      const finalOnDisk = declaredVersion !== null
        ? (finalFileNames.has(`v${declaredVersion}.md`) || finalFileNames.has(`readable-v${declaredVersion}.md`))
        : declaredFinalFile !== null
          ? (declaredFinalFile.kind === 'root' ? hasFinalMd : finalFileNames.has(declaredFinalFile.name))
          : (hasFinalMd || latestFinalVersion !== null || latestReaderVersion !== null)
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
