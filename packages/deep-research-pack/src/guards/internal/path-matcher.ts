/**
 * path-matcher.ts — 守卫路径物理归一、家目录展开与 `drt_<slug>` bundle 相对路径解析（keyless）。
 */
import { lstatSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, posix, relative, resolve } from 'node:path'

const TEMPLATE_DIR_RE = /^content\/templates\//i
const REPO_SCAFFOLD_REL_RE = /^(?:docs|notes|tests|packages)\//i
export const DRT_BUNDLE_RE = /(?:^|\/)drt_[\w.-]+\//i
export const DRT_SEGMENT_RE = /^drt_[\w.-]+$/i

function resolveRealThroughAncestors(absPath: string): string {
  const segments: string[] = []
  let cursor = resolve(absPath)
  while (true) {
    try {
      const stat = lstatSync(cursor)
      let baseReal: string
      if (stat.isSymbolicLink()) {
        try {
          baseReal = realpathSync(cursor)
        } catch {
          const parentReal = realpathSync(dirname(cursor))
          baseReal = resolve(parentReal, readlinkSync(cursor))
        }
      } else {
        baseReal = realpathSync(cursor)
      }
      return (segments.length === 0 ? baseReal : join(baseReal, ...segments)).replaceAll('\\', '/')
    } catch {
      const parent = dirname(cursor)
      if (parent === cursor) return absPath.replaceAll('\\', '/')
      segments.unshift(basename(cursor))
      cursor = parent
    }
  }
}

/** 家目录展开的唯一入口：优先进程 `HOME`/`USERPROFILE`（测试可隔离），否则 `os.homedir()`。
 *  语义与 DSH `fs-local` 的 `expandHomePrefix` 对齐：`~` → home，`~/x` → home/x；`~user` 不展开。 */
function guardHome(): string {
  const fromEnv = process.env.HOME ?? process.env.USERPROFILE
  const home = typeof fromEnv === 'string' && fromEnv.trim() !== '' ? fromEnv : homedir()
  return home.replaceAll('\\', '/').replace(/\/+$/, '')
}

/** BUG-879 / BUG-1014：POSIX isAbsolute 不认 Windows 盘符路径；guard 面必须同时识别两种根。 */
export const isAnyAbsolutePath = (value: string): boolean => isAbsolute(value) || /^[A-Za-z]:\//.test(value.replaceAll('\\', '/'))

/** `~/` 展开不得经过 `path.join`（它会词法折叠 `..`，重新制造 symlink/.. 绕过）。 */
export function expandGuardHome(raw: string): string {
  if (raw === '~') return guardHome()
  if (raw.startsWith('~/')) return `${guardHome()}/${raw.slice(2)}`
  return raw
}

/**
 * 逐段物理解析（`namei` 语义）：遇 symlink 先展开目标，再消费后续 `..`；不存在段按词法继续
 * （未来段重新进入已存在目录时仍会 lstat/展开）。**绝不先 `posix.normalize`**——那会在
 * `realpath` 之前把 `symlink/..` 词法抵消，正是 BUG-792 的根因。
 */
export function resolvePhysicalAbsolute(rawAbs: string, depth = 0): string {
  const normalized = rawAbs.replaceAll('\\', '/')
  if (depth > 40) return posix.normalize(normalized)
  // BUG-879：旧实现硬编码 current='/' → Windows `C:/...` 被当成 `/C:/...` 去 lstat（永 ENOENT）。
  // 盘符根改从 root 起拼；`..` 不能交给 POSIX dirname(`C:/a`)（会得 `C:` 丢根）。
  const drive = /^([A-Za-z]):\//.exec(normalized)
  const root = drive === null ? '/' : `${drive[0].slice(0, 2)}/`
  const body = drive === null ? normalized.replace(/^\/+/, '') : normalized.slice(drive[0].length)
  const parentOf = (value: string): string => {
    if (value === root || value === '/') return value
    const cut = value.slice(0, value.lastIndexOf('/'))
    if (cut === '') return '/'
    return /^[A-Za-z]:$/.test(cut) ? `${cut}/` : cut
  }
  let current = root
  let symlinks = 0
  for (const seg of body.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') {
      current = parentOf(current)
      continue
    }
    const candidate = current.endsWith('/') ? `${current}${seg}` : `${current}/${seg}`
    let stat
    try { stat = lstatSync(candidate) } catch { current = candidate; continue }
    if (!stat.isSymbolicLink()) {
      current = candidate
      continue
    }
    symlinks += 1
    if (symlinks > 40) return posix.normalize(normalized)
    let target: string
    try {
      target = realpathSync(candidate)
    } catch {
      const link = readlinkSync(candidate)
      // BUG-1080：严禁调 path.resolve() 提前词法折叠悬垂相对 symlink 目标里的 `symlink/..`（复现 BUG-792 同类）。
      const parentDir = dirname(candidate).replaceAll('\\', '/')
      target = isAbsolute(link) || /^[A-Za-z]:[\\/]/.test(link)
        ? link
        : `${parentDir.endsWith('/') ? parentDir : `${parentDir}/`}${link}`
    }
    current = resolvePhysicalAbsolute(target, depth + 1)
  }
  return current
}

/** 组装绝对原始路径（保留 `..` 段给物理解析器；`path.resolve` 会提前折叠）。 */
export function guardAbsoluteRaw(raw: string, cwd?: string): string | null {
  // BUG-879：先把 `\\` 归成 `/` 再展开 `~`（Windows `~\ws` 才能被认成 `~/ws`）；旧顺序会漏。
  const expanded = expandGuardHome(raw.trim().replaceAll('\\', '/'))
  if (expanded === '') return null
  if (isAnyAbsolutePath(expanded)) return expanded
  if (typeof cwd !== 'string' || cwd.trim() === '') return null
  const base = cwd.trim().replaceAll('\\', '/')
  const baseAbs = isAnyAbsolutePath(base) ? base : resolve(base).replaceAll('\\', '/')
  return `${baseAbs.replace(/\/+$/, '')}/${expanded}`
}

/**
 * 守卫路径归一：`~/` 展开 + 逐段物理解析（symlink 先解引用再消费 `..`）。返回：
 * - 绝对输入/escaping 相对路径 → 物理绝对路径；
 * - 相对输入且仍在 cwd 内 → 物理相对路径；无 cwd 时退回词法归一（无法解析 symlink）。
 */
export function normalizeGuardPath(raw: unknown, cwd?: string): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const expanded = expandGuardHome(trimmed.replaceAll('\\', '/'))
  const absoluteRaw = guardAbsoluteRaw(trimmed, cwd)
  if (absoluteRaw === null) {
    const collapsed = posix.normalize(expanded).replace(/^(?:\.\/)+/, '').replace(/\/+$/, '')
    if (collapsed === '' || collapsed === '.') return null
    return collapsed
  }
  const physicalAbs = resolvePhysicalAbsolute(absoluteRaw)
  if (isAnyAbsolutePath(expanded) || typeof cwd !== 'string' || cwd.trim() === '') return physicalAbs
  const cwdPhysical = resolvePhysicalAbsolute(isAnyAbsolutePath(cwd.trim()) ? cwd.trim().replaceAll('\\', '/') : resolve(cwd).replaceAll('\\', '/'))
  const rel = relative(cwdPhysical, physicalAbs).replaceAll('\\', '/')
  if (rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)) return rel
  return physicalAbs
}

export function isRepoScaffoldPath(norm: string, cwd?: string, workspaceRoot?: string): boolean {
  const anchor = typeof workspaceRoot === 'string' && workspaceRoot.trim() !== '' ? workspaceRoot : cwd
  let rel = norm
  let abs = norm
  if (typeof cwd === 'string' && cwd.trim() !== '' && !isAnyAbsolutePath(norm)) {
    abs = posix.normalize(resolve(cwd, norm).replaceAll('\\', '/')).replace(/\/+$/, '')
  }
  if (typeof anchor === 'string' && anchor.trim() !== '' && isAnyAbsolutePath(abs)) {
    for (const base of [anchor, resolveRealThroughAncestors(anchor)]) {
      const anchorNorm = posix.normalize(resolve(base).replaceAll('\\', '/')).replace(/\/+$/, '')
      const computed = relative(anchorNorm, abs).replaceAll('\\', '/')
      if (computed !== '' && !computed.startsWith('..') && !isAnyAbsolutePath(computed)) {
        rel = computed
        break
      }
    }
  }
  if (DRT_BUNDLE_RE.test(rel)) return false
  if (TEMPLATE_DIR_RE.test(rel)) return true
  return REPO_SCAFFOLD_REL_RE.test(rel)
}

/** 取 `drt_<slug>/` 之后的 bundle 相对路径。
 *  BUG-859：祖先目录里的 `drt_*` 不夺权；BUG-942：cwd 与目标共同前缀之后的**首个**
 *  `drt_*` 才是 bundle root，bundle 内嵌套的 `drt_notes/` 不得重置 owner/critic 作用域。
 *  cwd 位于 bundle 子目录（共同前缀之后没有 `drt_*`）时退回最末段，保持 BUG-776 行为。 */
export function bundleRelativeOf(candidate: string, cwd?: string, workspaceRoot?: string): string | null {
  const normalized = candidate.replaceAll('\\', '/')
  const anchor = typeof workspaceRoot === 'string' && workspaceRoot.trim() !== '' ? workspaceRoot : undefined
  if (anchor !== undefined) {
    const baseCwd = typeof cwd === 'string' && cwd.trim() !== '' ? cwd.trim().replaceAll('\\', '/') : anchor.trim().replaceAll('\\', '/')
    const anchorAbs = posix.normalize(isAnyAbsolutePath(anchor.trim()) ? anchor.trim().replaceAll('\\', '/') : resolve(anchor).replaceAll('\\', '/')).replace(/\/+$/, '')
    const candidateAbs = posix.normalize(isAnyAbsolutePath(normalized) ? normalized : `${baseCwd.replace(/\/+$/, '')}/${normalized}`)
    const anchorParts = anchorAbs.split('/')
    const candidateParts = candidateAbs.split('/')
    let common = 0
    while (common < anchorParts.length && common < candidateParts.length && anchorParts[common] === candidateParts[common]) {
      common += 1
    }
    if (common === anchorParts.length) {
      for (let i = common; i < candidateParts.length - 1; i += 1) {
        if (DRT_SEGMENT_RE.test(candidateParts[i] ?? '')) return candidateParts.slice(i + 1).join('/')
      }
      return null
    }
  }
  if (typeof cwd === 'string' && cwd.trim() !== '') {
    const cwdAbs = posix.normalize(
      isAnyAbsolutePath(cwd.trim()) ? cwd.trim().replaceAll('\\', '/') : resolve(cwd).replaceAll('\\', '/'),
    ).replace(/\/+$/, '')
    const candidateAbs = posix.normalize(isAnyAbsolutePath(normalized) ? normalized : `${cwdAbs}/${normalized}`)
    const cwdParts = cwdAbs.split('/')
    const candidateParts = candidateAbs.split('/')
    let common = 0
    while (common < cwdParts.length && common < candidateParts.length && cwdParts[common] === candidateParts[common]) {
      common += 1
    }
    for (let i = common; i < candidateParts.length - 1; i += 1) {
      if (DRT_SEGMENT_RE.test(candidateParts[i] ?? '')) return candidateParts.slice(i + 1).join('/')
    }
  }
  const parts = normalized.split('/')
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    if (DRT_SEGMENT_RE.test(parts[i] ?? '')) return parts.slice(i + 1).join('/')
  }
  return null
}

export function resolvedGuardCandidates(norm: string, cwd?: string): readonly string[] {
  if (isAnyAbsolutePath(norm) || typeof cwd !== 'string' || cwd.trim() === '') return [norm]
  const lexicalAbs = posix.normalize(resolve(cwd, norm).replaceAll('\\', '/')).replace(/\/+$/, '')
  const physicalAbs = resolvePhysicalAbsolute(`${cwd.trim().replaceAll('\\', '/').replace(/\/+$/, '')}/${norm}`)
  return physicalAbs !== lexicalAbs ? [norm, lexicalAbs, physicalAbs] : [norm, lexicalAbs]
}

/**
 * 原始拼写候选（保留 `drt_` 段）：`normalizeGuardPath` 在 cwd 内返回物理相对拼写，可能把
 * `drt_demo -> data-v2` 这类目录 symlink 的 `drt_` 身份丢掉；守卫必须同时看原始词法/物理落点。
 */
export function rawGuardCandidates(pathStr: string, cwd?: string): readonly string[] {
  const absoluteRaw = guardAbsoluteRaw(pathStr, cwd)
  if (absoluteRaw === null) return []
  const lexical = posix.normalize(absoluteRaw.replaceAll('\\', '/')).replace(/\/+$/, '')
  const physical = resolvePhysicalAbsolute(absoluteRaw)
  return physical === lexical ? [lexical] : [lexical, physical]
}

export function bundleRelCandidatesOf(
  pathStr: string,
  cwd?: string,
  workspaceRoot?: string,
): readonly { readonly candidate: string; readonly rel: string }[] | null {
  const norm = normalizeGuardPath(pathStr, cwd)
  if (norm === null || isRepoScaffoldPath(norm, cwd, workspaceRoot)) return null
  const out: Array<{ readonly candidate: string; readonly rel: string }> = []
  for (const candidate of [...resolvedGuardCandidates(norm, cwd), ...rawGuardCandidates(pathStr, cwd)]) {
    const rel = bundleRelativeOf(candidate, cwd, workspaceRoot)
    if (rel !== null) out.push({ candidate, rel })
  }
  return out
}

export function matchesBundleRelTarget(
  pattern: RegExp,
  pathStr: string,
  cwd?: string,
  workspaceRoot?: string,
): boolean {
  const hits = bundleRelCandidatesOf(pathStr, cwd, workspaceRoot)
  if (hits === null) return false
  if (hits.some(hit => pattern.test(hit.rel))) return true
  const norm = normalizeGuardPath(pathStr, cwd)
  // cwd 缺席时相对路径无处锚定——保留 fail-closed 形状兜底，避免守卫在缺 cwd 的调用面上放行裸写。
  if (cwd === undefined && norm !== null) return pattern.test(norm)
  return false
}

export function locateBundleAbsForTarget(pathStr: string, cwd?: string, workspaceRoot?: string): string | null {
  const hits = bundleRelCandidatesOf(pathStr, cwd, workspaceRoot)
  if (hits === null) return null
  for (const { candidate, rel } of hits) {
    const suffix = `/${rel}`
    if (candidate.endsWith(suffix) && isAnyAbsolutePath(candidate)) {
      return candidate.slice(0, candidate.length - suffix.length)
    }
    if (typeof cwd === 'string' && cwd.trim() !== '') {
      const abs = posix.normalize(resolve(cwd, candidate).replaceAll('\\', '/')).replace(/\/+$/, '')
      if (abs.endsWith(suffix)) return abs.slice(0, abs.length - suffix.length)
    }
  }
  return null
}

/** 检查目录在盘上是否真实存在（遵循符号链接）。 */
export function isExistingDirectory(dirPath: string): boolean {
  try {
    return statSync(dirPath).isDirectory()
  } catch {
    return false
  }
}
