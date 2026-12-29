/**
 * install-anchor — 解析实际运行的 `@deepseek-ai/dsh` 安装清单作为版本/peer 解析锚。
 * 解析顺序：显式 `--install-anchor` → `$DSH_INSTALL_ANCHOR` → PATH 上的 `dsh` 可执行文件。
 */
import { accessSync, constants as fsConstants, existsSync, realpathSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, delimiter, dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { resolvePathInput } from '../dsh-home.ts'
import { readJsonRecord } from './profile-read.ts'
import { asRecord } from '../../lib/shared/text-fold.ts'

/** DSH 应用安装清单的 package 名称。 */
export const DSH_APP_PACKAGE = '@deepseek-ai/dsh'

/** 已解析的安装锚信息。 */
export interface InstallAnchor {
  readonly path: string
  readonly manifest: Record<string, unknown>
  readonly version: string
  readonly source: 'explicit' | 'env' | 'path'
}

function isDshAppManifest(manifest: Record<string, unknown> | null): manifest is Record<string, unknown> & { version: string } {
  return manifest !== null && manifest.name === DSH_APP_PACKAGE && typeof manifest.version === 'string'
}

/**
 * 沿可执行文件的真实路径向上查找 `@deepseek-ai/dsh` 的 `package.json`。
 * @param executablePath - `dsh` 可执行文件、bin 入口或符号链接路径。
 * @returns 找到的 `package.json` 绝对路径，未命中返回 `null`。
 */
export function findAnchorFromExecutable(executablePath: string): string | null {
  let current: string
  try {
    current = dirname(realpathSync(executablePath))
  } catch {
    return null
  }
  while (true) {
    const manifestPath = join(current, 'package.json')
    if (isDshAppManifest(readJsonRecord(manifestPath))) return manifestPath
    const parent = dirname(current)
    if (parent === current) return null
    current = parent
  }
}

function isExecutableFile(candidate: string, platform: NodeJS.Platform): boolean {
  try {
    if (!statSync(candidate).isFile()) return false
    if (platform !== 'win32') accessSync(candidate, fsConstants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * 按 `PATH` 顺序定位 `dsh` 可执行文件（不执行进程）。
 * @param options - 可选 `pathEnv` 与 `platform`（测试注入）。
 * @returns 可执行文件绝对路径，未找到返回 `null`。
 */
export function findDshExecutable(
  { pathEnv = process.env.PATH ?? '', platform = process.platform }: {
    readonly pathEnv?: string
    readonly platform?: NodeJS.Platform
  } = {},
): string | null {
  if (typeof pathEnv !== 'string' || pathEnv === '') return null
  const separator = platform === 'win32' ? ';' : delimiter
  const names = platform === 'win32' ? ['dsh.cmd', 'dsh.exe', 'dsh'] : ['dsh']
  for (const entry of pathEnv.split(separator)) {
    const dir = entry === '' ? process.cwd() : entry
    for (const name of names) {
      const candidate = resolve(join(dir, name))
      if (isExecutableFile(candidate, platform)) return candidate
    }
  }
  return null
}

/**
 * 优先解析显式安装锚自带的 `.bin/dsh` / `bin.dsh`，未命中再回退全局 `PATH`。
 * @param options - 锚路径、manifest、显式输入与环境参数。
 * @returns `dsh` 可执行文件绝对路径，未找到返回 `null`。
 */
export function findDshExecutableForAnchor(
  {
    anchorPath = null,
    anchorManifest = null,
    explicit = null,
    env = process.env,
    pathEnv = env.PATH ?? process.env.PATH ?? '',
    platform = process.platform,
    home = homedir(),
  }: {
    readonly anchorPath?: string | null
    readonly anchorManifest?: Record<string, unknown> | null
    readonly explicit?: string | null
    readonly env?: Record<string, string | undefined>
    readonly pathEnv?: string
    readonly platform?: NodeJS.Platform
    readonly home?: string
  } = {},
): string | null {
  const names = platform === 'win32' ? ['dsh.cmd', 'dsh.exe', 'dsh'] : ['dsh']
  const candidates: string[] = []
  const addBinDirs = (baseDir: string): void => {
    for (const name of names) {
      candidates.push(join(baseDir, 'node_modules', '.bin', name))
      candidates.push(join(baseDir, 'bin', name))
    }
  }
  if (typeof explicit === 'string' && explicit.trim().length > 0) {
    const raw = resolvePathInput(explicit.trim(), home)
    const expDir = existsSync(raw) && statSync(raw).isDirectory() ? raw : dirname(raw)
    addBinDirs(expDir)
  }
  if (typeof anchorPath === 'string' && anchorPath.trim().length > 0) {
    const anchorDir = dirname(resolve(anchorPath))
    const binField = anchorManifest?.bin
    const binRec = asRecord(binField)
    if (typeof binField === 'string' && binField.trim() !== '') {
      candidates.push(resolve(anchorDir, binField.trim()))
    } else if (typeof binRec?.dsh === 'string' && binRec.dsh.trim() !== '') {
      candidates.push(resolve(anchorDir, binRec.dsh.trim()))
    }
    addBinDirs(anchorDir)
    const inNodeModules = basename(anchorDir) === 'dsh'
      && basename(dirname(anchorDir)) === '@deepseek-ai'
      && basename(dirname(dirname(anchorDir))) === 'node_modules'
    if (inNodeModules) {
      const nodeModulesDir = dirname(dirname(anchorDir))
      for (const name of names) {
        candidates.push(join(nodeModulesDir, '.bin', name))
        candidates.push(join(dirname(nodeModulesDir), 'bin', name))
      }
    }
  }
  for (const candidate of new Set(candidates)) {
    if (isExecutableFile(candidate, platform)) return resolve(candidate)
  }
  return findDshExecutable({ pathEnv, platform })
}

function explicitAnchor(value: string, source: 'explicit' | 'env', home: string = homedir()): InstallAnchor {
  const raw = resolvePathInput(value, home)
  const isDir = existsSync(raw) && statSync(raw).isDirectory()
  const path = isDir ? join(raw, 'package.json') : raw
  if (isDir) {
    const directManifest = existsSync(path) ? readJsonRecord(path) : null
    if (isDshAppManifest(directManifest)) {
      return { path, manifest: directManifest, version: directManifest.version, source }
    }
    const monorepoCliPath = join(raw, 'apps', 'cli', 'package.json')
    const monorepoManifest = existsSync(monorepoCliPath) ? readJsonRecord(monorepoCliPath) : null
    if (isDshAppManifest(monorepoManifest)) {
      return { path: monorepoCliPath, manifest: monorepoManifest, version: monorepoManifest.version, source }
    }
  }
  if (!existsSync(path)) {
    throw new Error(`install anchor 不存在：${path}（需要 @deepseek-ai/dsh 安装目录或其 package.json）`)
  }
  const manifest = readJsonRecord(path)
  if (!isDshAppManifest(manifest)) {
    throw new Error(`install anchor 不是 @deepseek-ai/dsh 安装清单：${path}`)
  }
  return { path, manifest, version: manifest.version, source }
}

/**
 * 解析 `@deepseek-ai/dsh` 安装锚；显式或 env 指定非法时直接抛错，PATH 找不到返回 `null`。
 * @param options - 显式路径、环境变量、PATH 与 home 覆写。
 * @returns 安装锚摘要，未找到返回 `null`。
 */
export function inferInstallAnchor(
  { explicit = null, env = process.env, pathEnv, home = homedir() }: {
    readonly explicit?: string | null
    readonly env?: Record<string, string | undefined>
    readonly pathEnv?: string
    readonly home?: string
  } = {},
): InstallAnchor | null {
  if (explicit !== null && explicit !== '') {
    return explicitAnchor(explicit, 'explicit', home)
  }
  const fromEnv = env.DSH_INSTALL_ANCHOR
  if (typeof fromEnv === 'string' && fromEnv.trim().length > 0) {
    return explicitAnchor(fromEnv, 'env', home)
  }
  const executable = findDshExecutable({ pathEnv: pathEnv ?? env.PATH ?? '', platform: process.platform })
  if (executable === null) return null
  const path = findAnchorFromExecutable(executable)
  if (path === null) return null
  const manifest = readJsonRecord(path)
  return isDshAppManifest(manifest) ? { path, manifest, version: manifest.version, source: 'path' } : null
}

/**
 * 读取安装锚清单的版本字段；非法的 `@deepseek-ai/dsh` 清单返回 `null`。
 * @param path - 安装清单 `package.json` 路径。
 * @returns 版本字符串或 `null`。
 */
export function readAnchorVersion(path: string): string | null {
  const manifest = readJsonRecord(path)
  return isDshAppManifest(manifest) ? manifest.version : null
}

/**
 * 从安装锚上下文解析一组包名（DSH 安装范围解析，不沿 profile 向上爬树）。
 * @param anchorPath - 安装清单 `package.json` 路径。
 * @param names - 待解析包名列表。
 * @returns 成功解析集与缺失集。
 */
export function resolveRowPeers(
  anchorPath: string,
  names: readonly string[],
): { readonly resolved: string[]; readonly missing: string[] } {
  let requireFrom: ReturnType<typeof createRequire>
  try {
    requireFrom = createRequire(anchorPath)
  } catch {
    return { resolved: [], missing: [...names] }
  }
  const resolved: string[] = []
  const missing: string[] = []
  for (const name of [...new Set(names)]) {
    let ok = false
    for (const specifier of [name, `${name}/package.json`]) {
      try {
        requireFrom.resolve(specifier)
        ok = true
        break
      } catch {
        /* @silent-catch: probe next specifier candidate */
      }
    }
    if (ok) resolved.push(name)
    else missing.push(name)
  }
  return { resolved, missing }
}
