/**
 * Host 共享辅助：研究 bundle 目录定位、子目录安全检查与整数参数校验。
 *
 * 供 `review-readiness-tool.ts`（Critic 窄工具）与 `research-tools.ts`（Lead 窄工具）复用，
 * 保持 symlink/越界 fail-closed 语义单源一致且零克隆。
 */
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync } from 'node:fs'
import { basename, join, sep } from 'node:path'

const DRT_SEGMENT_RE = /^drt_[A-Za-z0-9._-]+$/

/** 定位目标研究 bundle 的安全结果。 */
export interface ResolvedBundleTarget {
  readonly bundleRelPrefix: string
  readonly bundleLabel: string
  readonly bundleAbs: string
}

/** 校验整数参数处于闭区间 `[min, max]` 内。 */
export function validateSafeInt(
  value: unknown,
  field: string,
  min: number,
  max: number,
  codePrefix: string,
): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`[${codePrefix}_INVALID_ARGS] ${field} 必须是 ${min}–${max} 的安全整数`)
  }
  return value
}

/**
 * 解析目标 bundle 相对工作区路径（或空串表示 cwd 本身即 `drt_<slug>`）：
 * 显式传入 `bundle` 时要求路径段包含合法 `drt_<slug>` 且无穿越/越界；
 * 省略时若 `cwd` 本身是 `drt_*` 则直用，否则扫描 `cwd` 下唯一顶层 `drt_*` 目录（零个或多个均 fail-closed）。
 */
export function resolveBundleTarget(
  cwd: string,
  rawBundle: string | undefined,
  codePrefix: string,
): ResolvedBundleTarget {
  const baseReal = realpathSync(cwd)
  const validateDirContained = (absDir: string, label: string): void => {
    let st
    try {
      st = lstatSync(absDir)
    } catch {
      throw new Error(`[${codePrefix}_BUNDLE_NOT_FOUND] 找不到研究 bundle 目录：${label}`)
    }
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new Error(`[${codePrefix}_INVALID_BUNDLE] bundle 路径必须是普通目录（禁止 symlink）：${label}`)
    }
    const realDir = realpathSync(absDir)
    if (realDir !== baseReal && !realDir.startsWith(`${baseReal}${sep}`)) {
      throw new Error(`[${codePrefix}_BUNDLE_ESCAPE] bundle 目录解析到工作区外，拒绝写入：${label}`)
    }
  }

  const trimmed = rawBundle?.trim().replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (trimmed !== undefined && trimmed !== '') {
    if (trimmed.startsWith('/') || /^[A-Za-z]:/.test(trimmed) || trimmed.includes('\0')) {
      throw new Error(`[${codePrefix}_INVALID_BUNDLE] bundle 必须是相对工作区路径（例如 drt_<slug>）：${trimmed}`)
    }
    const segments = trimmed.split('/')
    if (segments.some(seg => seg === '' || seg === '.' || seg === '..')) {
      throw new Error(`[${codePrefix}_INVALID_BUNDLE] bundle 路径含非法段：${trimmed}`)
    }
    const lastSeg = segments.at(-1) ?? ''
    if (!DRT_SEGMENT_RE.test(lastSeg)) {
      throw new Error(`[${codePrefix}_INVALID_BUNDLE] bundle 目录名必须以 drt_ 开头：${trimmed}`)
    }
    if (segments.length === 1 && basename(baseReal) === lastSeg && !existsSync(join(cwd, trimmed))) {
      return { bundleRelPrefix: '', bundleLabel: lastSeg, bundleAbs: cwd }
    }
    const bundleAbs = join(cwd, trimmed)
    validateDirContained(bundleAbs, trimmed)
    return { bundleRelPrefix: `${trimmed}/`, bundleLabel: trimmed, bundleAbs }
  }

  const cwdName = basename(baseReal)
  if (DRT_SEGMENT_RE.test(cwdName)) {
    return { bundleRelPrefix: '', bundleLabel: cwdName, bundleAbs: cwd }
  }
  const drtDirs = readdirSync(cwd, { withFileTypes: true })
    .filter(ent => ent.isDirectory() && !ent.isSymbolicLink() && DRT_SEGMENT_RE.test(ent.name))
    .map(ent => ent.name)
    .sort()
  if (drtDirs.length === 1 && drtDirs[0] !== undefined) {
    const only = drtDirs[0]
    const bundleAbs = join(cwd, only)
    validateDirContained(bundleAbs, only)
    return { bundleRelPrefix: `${only}/`, bundleLabel: only, bundleAbs }
  }
  if (drtDirs.length === 0) {
    throw new Error(`[${codePrefix}_BUNDLE_NOT_FOUND] 工作区根未找到 drt_<slug> 目录，请显式传入 bundle 参数`)
  }
  throw new Error(`[${codePrefix}_BUNDLE_AMBIGUOUS] 工作区存在多个 drt_* 目录（${drtDirs.join(', ')}），请显式传入 bundle 参数`)
}

/** 校验 bundle 内一级子目录（如 `review` / `final`）为真实目录且未越界；缺席时按需创建。 */
export function ensureSafeBundleSubdir(
  cwd: string,
  bundleAbs: string,
  subdir: string,
  errorCode: string,
  createIfMissing = true,
): string {
  const dirAbs = join(bundleAbs, subdir)
  if (existsSync(dirAbs)) {
    const st = lstatSync(dirAbs)
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new Error(`[${errorCode}] ${subdir}/ 必须是普通目录（禁止 symlink 或文件占位）`)
    }
    const baseReal = realpathSync(cwd)
    const dirReal = realpathSync(dirAbs)
    if (dirReal !== baseReal && !dirReal.startsWith(`${baseReal}${sep}`)) {
      throw new Error(`[${errorCode}] ${subdir}/ 解析到工作区外，拒绝操作`)
    }
    return dirAbs
  }
  if (createIfMissing) mkdirSync(dirAbs, { recursive: true })
  return dirAbs
}
