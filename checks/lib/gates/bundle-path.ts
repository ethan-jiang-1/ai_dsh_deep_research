// bundle-path.ts — BUG-867：bundle 内相对路径的 containment 正本。
//
// 三处门禁（provenance / reader-gate / acceptance-check）都把外部可写的相对路径直接 join 到
// bundleDir：`../` 可逃出 bundle（目录冒充、symlink 外逃同理）。这里只做一件事：
// resolve 后词法上在 base 内、realpath 后仍在 base 内（存在时），否则 null。
import { realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'

/**
 * Resolve a path relative to a base directory, keeping it inside that directory.
 *
 * @param baseDir Absolute base directory (bundle root, or bundle/final for reader links).
 * @param relPath Untrusted relative path (may contain backslashes on installs that came from Windows).
 * @returns The resolved path inside baseDir, or null when the path is absolute or escapes
 *          baseDir lexically / through a symlink. A non-existent but lexically-inside path is
 *          returned so the caller can report it as missing.
 */
export function resolveContainedPath(baseDir: string, relPath: unknown): string | null {
  if (typeof relPath !== 'string' || relPath.trim() === '' || relPath.includes('\0')) return null
  const normalized = relPath.replaceAll('\\', '/')
  const root = resolve(baseDir)
  const candidate = resolve(root, normalized)
  const rel = relative(root, candidate)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null
  try {
    const realRoot = realpathSync(root)
    const realTarget = realpathSync(candidate)
    const realRel = relative(realRoot, realTarget)
    if (realRel === '' || realRel.startsWith('..') || isAbsolute(realRel)) return null
  } catch {
    // Target missing (or base absent): the lexical containment check above already decided it.
  }
  return candidate
}
