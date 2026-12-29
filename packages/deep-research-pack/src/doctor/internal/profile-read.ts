/**
 * profile-read — 产品 profile 的纯读回与兼容性判据（零子进程、零写盘）。
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { satisfiesVersion } from '../../lib/shared/version-range.ts'
import { parseStrictJson } from '../../lib/shared/json-strict.ts'
import { asRecord } from '../../lib/shared/text-fold.ts'

/** 产品 bundle 包名。 */
export const PACK_NAME = 'dsh-deep-research-pack'

/** Web 模板 profile 必需的 bundle 名称。 */
export const WEB_APP_BUNDLE = '@deepseek-ai/dsh-web-app'

/** 包清单基础版本与 engines 字段视图。 */
export interface PackManifestSummary {
  readonly version: string
  readonly enginesDsh: string | undefined
  readonly enginesNode: string | undefined
}

/** engine 版本校验结果。 */
export interface EngineCheckResult {
  readonly ok: boolean
  readonly warning: string | null
  readonly error: string | null
}

/**
 * 读取并解析 JSON 对象（剥除 UTF-8 BOM）；缺失、不可读或非对象均返回 `null`。
 * @param path - JSON 文件路径。
 * @returns 解析后的键值对象或 `null`。
 */
export function readJsonRecord(path: string): Record<string, unknown> | null {
  try {
    const strict = parseStrictJson(readFileSync(path, 'utf8'))
    if (!strict.ok) return null
    return asRecord(strict.value) ?? null
  } catch {
    return null
  }
}

/**
 * 校验 profile 名是否安全合法（防路径穿越）。
 * @param name - 待校验 profile 名称。
 * @returns 名称合法返回 `true`。
 */
export function validateProfileName(name: string): boolean {
  // BUG-919：与 vendor `resolveProfileDir` 同判（只拒空 / 路径分隔符 / . / .. / node_modules）。
  return typeof name === 'string'
    && name !== ''
    && name !== '.'
    && name !== '..'
    && name !== 'node_modules'
    && !name.includes('/')
    && !name.includes('\\')
}

/**
 * 计算 profile 目录绝对路径（非法名称 fail closed 抛错）。
 * @param home - DSH home 目录。
 * @param profile - 目标 profile 名称。
 * @returns `<home>/profiles/<profile>` 路径。
 */
export function profileDirectory(home: string, profile: string): string {
  if (!validateProfileName(profile)) throw new Error(`profile 名不合法：${JSON.stringify(profile)}`)
  return join(home, 'profiles', profile)
}

/**
 * 读取 profile 的 `package.json`；缺失或坏 JSON 返回 `null`。
 * @param profileDir - profile 目录路径。
 * @returns 解析后的 manifest 对象或 `null`。
 */
export function readProfileManifest(profileDir: string): Record<string, unknown> | null {
  return readJsonRecord(join(profileDir, 'package.json'))
}

/**
 * 从 profile manifest 中提取已声明的 bundle 字符串列表。
 * @param manifest - profile manifest 对象。
 * @returns bundle 名称列表。
 */
export function profileBundles(manifest: Record<string, unknown> | null): string[] {
  const dsh = asRecord(manifest?.dsh)
  const profile = asRecord(dsh?.profile)
  const bundles = profile?.bundles
  return Array.isArray(bundles) ? bundles.filter((value): value is string => typeof value === 'string') : []
}

/**
 * 读取 profile `node_modules` 内已安装本包的版本号。
 * @param profileDir - profile 目录路径。
 * @returns 安装版本号或 `null`。
 */
export function installedPackVersion(profileDir: string): string | null {
  const pkg = readJsonRecord(join(profileDir, 'node_modules', PACK_NAME, 'package.json'))
  return typeof pkg?.version === 'string' ? pkg.version : null
}

/**
 * 读取 pack 根目录的 `package.json` 版本与 `engines` 范围（不可读直接抛错）。
 * @param packDir - pack 根目录路径。
 * @returns pack 版本与 `engines.dsh` / `engines.node` 摘要。
 */
export function packManifest(packDir: string): PackManifestSummary {
  const manifest = readJsonRecord(join(packDir, 'package.json'))
  if (manifest === null) throw new Error(`pack manifest 不可读：${join(packDir, 'package.json')}`)
  const engines = asRecord(manifest.engines)
  return {
    version: typeof manifest.version === 'string' ? manifest.version : '',
    enginesDsh: typeof engines?.dsh === 'string' ? engines.dsh : undefined,
    enginesNode: typeof engines?.node === 'string' ? engines.node : undefined,
  }
}

/**
 * 检查当前 Node.js 版本是否满足 `engines.node`。
 * @param options - 包版本、约束与当前 Node 版本号。
 * @returns 通过状态与警告/错误信息。
 */
export function checkNodeEngine(
  { packVersion, enginesNode, nodeVersion }: {
    readonly packVersion: string
    readonly enginesNode: string | undefined
    readonly nodeVersion: string | null
  },
): EngineCheckResult {
  if (typeof enginesNode !== 'string' || enginesNode.trim() === '') return { ok: true, warning: null, error: null }
  if (nodeVersion === null || nodeVersion.trim() === '') {
    return { ok: true, warning: `无法确认运行中的 Node.js 版本（pack ${packVersion}；engines.node=${enginesNode}）`, error: null }
  }
  const clean = nodeVersion.replace(/^v/, '')
  if (satisfiesVersion(clean, enginesNode)) return { ok: true, warning: null, error: null }
  return {
    ok: false,
    warning: null,
    error: `Node.js ${clean} 不满足 pack ${packVersion} 的 engines.node=${enginesNode}；请升级 Node.js`,
  }
}

/**
 * 检查 DSH 运行版本是否满足 `engines.dsh`；未知版本返回 warning（不误杀）。
 * @param options - 包版本、约束与检测到的 DSH 版本号。
 * @returns 通过状态与警告/错误信息。
 */
export function checkEngines(
  { packVersion, enginesDsh, dshVersion }: {
    readonly packVersion: string
    readonly enginesDsh: string | undefined
    readonly dshVersion: string | null
  },
): EngineCheckResult {
  if (typeof enginesDsh !== 'string' || enginesDsh.trim() === '') return { ok: true, warning: null, error: null }
  if (dshVersion === null) {
    return { ok: true, warning: `无法确认运行中的 DSH 版本（pack ${packVersion}；engines.dsh=${enginesDsh}）`, error: null }
  }
  if (satisfiesVersion(dshVersion, enginesDsh)) return { ok: true, warning: null, error: null }
  return {
    ok: false,
    warning: null,
    error: `DSH ${dshVersion} 不满足 pack ${packVersion} 的 engines.dsh=${enginesDsh}；先升级/切换 DSH，或换匹配的 pack 版本`,
  }
}

/**
 * 诊断辅助：计算 profile 内 pack 的安装目录路径。
 * @param profileDir - profile 目录路径。
 * @returns `node_modules/dsh-deep-research-pack` 路径。
 */
export const packInstallPath = (profileDir: string): string => join(profileDir, 'node_modules', PACK_NAME)

/**
 * 诊断辅助：检查 profile 内是否存在已安装本包的 `package.json`。
 * @param profileDir - profile 目录路径。
 * @returns 存在返回 `true`。
 */
export const hasPackInstall = (profileDir: string): boolean => existsSync(join(packInstallPath(profileDir), 'package.json'))
