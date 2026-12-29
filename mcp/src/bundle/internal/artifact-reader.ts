/**
 * artifact-reader.ts — 硬化工作区/产物读取器与证据文件名校验（`bundle/` 内部原语）。
 *
 * 安全红线（N20/N21/N22）：
 *   1. `evidenceId` 的文件名合法性用 canonical `isEvidenceCardName`（unicode 卡也合法），
 *      并继续拒绝 `..`、`/`、`\`、空字节与 `_` 前缀 sentinel；
 *   2. 任意盘上读取必须先 `lstatSync` 拒绝符号链接与非普通文件，再 `realpathSync` 确认落在 `bundleDir + sep` 内；
 *   3. 单次读取上限 512KB，盘面核验封顶 16MB，防止大文件 OOM。
 */
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { DRT_BUNDLE_DIR_RE, isEvidenceCardName } from 'dsh-deep-research-pack/domain'

export const MAX_ARTIFACT_READ_BYTES = 512 * 1024
/** 盘面字节级核验/非空白扫描统一封顶（16 MB），杜绝超大产物 OOM 或阻塞事件循环。 */
export const MAX_BUNDLE_FILE_BYTES = 16 * 1024 * 1024

/** 安全提取类 Node Errno 错误码（零 `as NodeJS.ErrnoException` 断言，避免反向依赖 `runtime/` 成环）。 */
export function errnoCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

/** 分块扫描文件是否包含任意非空白字符（超上限立即拒收，避免全量读入大文件）。 */
export function isNonBlankRegularFileBounded(entryPath: string, sizeBytes: number, maxBytes = MAX_BUNDLE_FILE_BYTES): boolean {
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
export function readBundleFileBytesSafe(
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

/** 可选文件安全读取（区分 ok / absent / empty / unreadable）。 */
export function readOptionalSafe(bundleDir: string, relPath: string): { readonly state: 'ok' | 'absent' | 'empty' | 'unreadable'; readonly text: string | null } {
  try {
    const res = readBundleFileSafe(bundleDir, relPath)
    if (!res.exists) return { state: 'absent', text: null }
    if (res.content.trim() === '') return { state: 'empty', text: res.content }
    return { state: 'ok', text: res.content }
  } catch {
    return { state: 'unreadable', text: null }
  }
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
