// bundle-path.ts — BUG-867：bundle 内相对路径的 containment 正本（checks / pack host 共用）。
//
// 三处门禁（provenance / reader-gate / acceptance-check）都把外部可写的相对路径直接 join 到
// bundleDir：`../` 可逃出 bundle（目录冒充、symlink 外逃同理）。这里只做一件事：
// resolve 后词法上在 base 内、realpath 后仍在 base 内（存在时），否则 null。
import { lstatSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'

/** 剥除尾斜杠/反斜杠后的 bundle 目录名（兼容 POSIX 与 Windows 分隔符，BUG-1066）。 */
export function bundleBasenameOf(bundleDir: string): string {
  return bundleDir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? ''
}

function isAnyAbs(p: string): boolean {
  return isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p)
}

function isOutside(root: string, target: string): boolean {
  const rel = relative(root, target)
  // BUG-1095：严格段边界判定，避免误杀名称相近的合法路径。
  return rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAnyAbs(rel)
}

/**
 * Resolve a path relative to a base directory, keeping it inside that directory.
 *
 * @param baseDir Absolute base directory (bundle root, or bundle/final for reader links).
 * @param relPath Untrusted relative path (may contain backslashes on installs that came from Windows).
 * @returns The resolved path inside baseDir, or null when the path is absolute or escapes
 *          baseDir lexically / through a symlink (including dangling symlinks and missing children
 *          under symlinked parent directories).
 */
export function resolveContainedPath(baseDir: string, relPath: unknown): string | null {
  if (typeof relPath !== 'string' || relPath.trim() === '' || relPath.includes('\0')) return null
  const normalized = relPath.replaceAll('\\', '/')
  if (isAnyAbs(normalized)) return null
  const root = resolve(baseDir)
  const candidate = resolve(root, normalized)
  if (isOutside(root, candidate)) return null
  let realRoot: string
  try {
    realRoot = realpathSync(root)
  } catch {
    // BUG-1095：baseDir 无法 realpath 时必须 fail-closed 拒收，禁止跳过 containment。
    /* @silent-catch: baseDir 不可 realpath 时 fail-closed 返回 null，由调用方判为不可解析 */
    return null
  }
  try {
    const realTarget = realpathSync(candidate)
    return isOutside(realRoot, realTarget) ? null : candidate
  } catch {
    // Reject dangling symlinks outright; for missing children, walk up to nearest existing ancestor.
    try {
      if (lstatSync(candidate).isSymbolicLink()) return null
    } catch {
      // Truly missing leaf: check nearest existing ancestor below.
      /* @silent-catch: 叶子不存在时 lstat 抛 ENOENT，继续按最近存在祖先检查 containment */
    }
    let cursor = dirname(candidate)
    while (cursor !== candidate && cursor !== root && !isOutside(root, cursor)) {
      try {
        const realAncestor = realpathSync(cursor)
        const ancestorRel = relative(realRoot, realAncestor)
        if (ancestorRel === '..' || ancestorRel.startsWith(`..${sep}`) || isAnyAbs(ancestorRel)) return null
        return candidate
      } catch {
        /* @silent-catch: 祖先不存在则继续向上找，不改变 fail-closed 结论 */
        const parent = dirname(cursor)
        if (parent === cursor) break
        cursor = parent
      }
    }
  }
  return candidate
}
