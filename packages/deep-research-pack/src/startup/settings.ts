/**
 * settings — 产品的 home 级状态（D40）：`$DSH_HOME/deep-research/settings.json`。
 *
 * 为什么在 home 而不是 profile 目录：Host 行拿不到当前 profile 名（CLI 没把它暴露成
 * env 或服务）；home 级是 FAQ 26 允许的"产品自建 `$DSH_HOME/<plugin>/` 路径约定"。
 * 一个 home 一份产品状态；`--home` 天然隔离；删目录即重置。多 profile 共享——文档写明。
 *
 * 边界：只存工作区与上次会话；无秘密；不是 DSH Settings（Settings UI 不暴露工作区）。
 */
import { randomUUID } from 'node:crypto'
import { chmodSync, closeSync, constants, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolveDshHome as resolveDoctorDshHome, expandHomePath } from '../doctor/dsh-home.ts'
import { withWorkspaceFileLock } from '../method-library-io.ts'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { errnoCodeOf } from '../lib/shared/error-detail.ts'
import { parseStrictJson } from '../lib/shared/json-strict.ts'

/** 仅限当前用户读写（0600）、拒绝跟随 symlink（O_EXCL/O_NOFOLLOW）并强制落盘刷新。 */
function writeRestrictedFile(filePath: string, content: string): void {
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW
  const fd = openSync(filePath, flags, 0o600)
  let ok = false
  try {
    writeSync(fd, content, undefined, 'utf8')
    fsyncSync(fd)
    ok = true
  } finally {
    closeSync(fd)
    if (!ok) {
      try { unlinkSync(filePath) } catch { /* @silent-catch: best-effort temp cleanup */ }
    }
  }
  chmodSync(filePath, 0o600)
}

/** 当前设置 schema。旧文件（schema 1/缺失）读到即按缺失处理，首次写入升到 2。 */
export const SETTINGS_SCHEMA = 2

/** 产品设置文件的相对 `<DSH_HOME>` 路径。 */
const SETTINGS_REL = join('deep-research', 'settings.json')

/** 一段可读的失败原因；调用方决定 log 还是 fail loud。 */
export interface SettingsFailure {
  readonly ok: false
  readonly reason: 'missing' | 'corrupt' | 'schema' | 'io'
  readonly detail: string
}

/** 成功读到的设置。 */
export interface ProductSettings {
  readonly schemaVersion: number
  readonly workspace?: string
  readonly workspaceId?: string
  readonly sessionId?: string
  readonly updatedAt?: string
}

/** 读设置的结果。 */
export type SettingsRead = { readonly ok: true; readonly value: ProductSettings } | SettingsFailure

/** 写设置的补丁；`undefined` 字段不覆盖。 */
export interface SettingsPatch {
  readonly workspace?: string
  readonly workspaceId?: string
  readonly sessionId?: string
}

/**
 * 解析 DSH home：`$DSH_HOME` 优先，否则 `~/.dsh`。
 * @param env - 进程环境（测试可注入）。
 * @returns 绝对 home 路径。
 */
export function resolveDshHome(env: NodeJS.ProcessEnv = process.env): string {
  return resolveDoctorDshHome(env)
}

/**
 * 产品设置文件绝对路径。
 * @param env - 进程环境。
 * @returns `$DSH_HOME/deep-research/settings.json`。
 */
export function settingsPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(resolveDshHome(env), SETTINGS_REL)
}

/** 字符串字段的类型守卫。 */
const stringOrUndefined = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined

/**
 * 读产品设置。缺失/损坏都是可恢复状态，不抛；默认纯只读（不产生写/删副作用），
 * 仅在显式 `quarantineCorrupt: true`（如写路径覆盖前）备份 `.corrupt` 并移除坏文件。
 * @param env - 进程环境。
 * @param options - 读选项。
 * @returns 读结果。
 */
export function readSettings(
  env: NodeJS.ProcessEnv = process.env,
  options: { readonly quarantineCorrupt?: boolean } = {},
): SettingsRead {
  const path = settingsPath(env)
  let lst
  try {
    lst = lstatSync(path)
  } catch (error) {
    if (errnoCodeOf(error) === 'ENOENT') return { ok: false, reason: 'missing', detail: path }
    return { ok: false, reason: 'io', detail: `${path}: ${error instanceof Error ? error.message : String(error)}` }
  }
  // BUG-1141：绝不读取、rename 或 chmod symlink / 非普通文件，防止篡改外部目标权限与越界读。
  if (lst.isSymbolicLink() || !lst.isFile()) {
    return { ok: false, reason: 'io', detail: `${path}: refusing symlink or non-regular settings file` }
  }
  let raw: string
  try {
    raw = readFileSync(path, 'utf8')
  } catch (error) {
    return { ok: false, reason: 'io', detail: `${path}: ${error instanceof Error ? error.message : String(error)}` }
  }
  // BUG-1087：严格 JSON 解析，拒收重复键 settings.json。
  const strict = parseStrictJson(raw)
  if (!strict.ok) {
    if (options.quarantineCorrupt === true) {
      // 坏文件先原子 rename 到唯一备份名留证再让写入方覆写，绝不跟随 symlink 或误删并发新配置（BUG-1020）。
      try {
        const backupPath = `${path}.corrupt.${process.pid}-${randomUUID()}`
        renameSync(path, backupPath)
        try { chmodSync(backupPath, 0o600) } catch { /* @silent-catch: chmod best-effort on non-POSIX */ }
      } catch { /* @silent-catch: 备份失败不阻断调用方 */ }
    }
    return { ok: false, reason: 'corrupt', detail: `${path}: ${strict.detail}` }
  }
  const parsed: unknown = strict.value
  if (parsed === null || typeof parsed !== 'object') return { ok: false, reason: 'corrupt', detail: path }
  const record = parsed as Record<string, unknown>
  const schemaVersion = record.schemaVersion
  if (schemaVersion !== SETTINGS_SCHEMA) {
    return { ok: false, reason: 'schema', detail: `${path}: schemaVersion=${String(schemaVersion)}（期望 ${SETTINGS_SCHEMA}）` }
  }
  const workspace = stringOrUndefined(record.workspace)
  const workspaceId = stringOrUndefined(record.workspaceId)
  const sessionId = stringOrUndefined(record.sessionId)
  const updatedAt = stringOrUndefined(record.updatedAt)
  return {
    ok: true,
    value: {
      schemaVersion: SETTINGS_SCHEMA,
      ...(workspace === undefined ? {} : { workspace }),
      ...(workspaceId === undefined ? {} : { workspaceId }),
      ...(sessionId === undefined ? {} : { sessionId }),
      ...(updatedAt === undefined ? {} : { updatedAt }),
    },
  }
}

/**
 * 原子写产品设置（merging patch over the current readable value）。
 * @param patch - 要更新的字段。
 * @param env - 进程环境。
 * @returns 写入后的完整设置。
 */
export function writeSettings(patch: SettingsPatch, env: NodeJS.ProcessEnv = process.env): ProductSettings {
  const path = settingsPath(env)
  const dir = dirname(path)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  // BUG-1082：统一复用 withWorkspaceFileLock（拒 symlink/悬垂锁/目录、核验 pid+token+(dev,ino)、失败必 throw，绝不无锁覆写）。
  return withWorkspaceFileLock(dir, 'settings.json.lock', '设置', () => {
    const current = readSettings(env, { quarantineCorrupt: true })
    if (!current.ok && current.reason === 'io') {
      throw new Error(`拒绝覆盖不安全或不可读的设置文件：${current.detail}`)
    }
    const base: ProductSettings = current.ok ? current.value : { schemaVersion: SETTINGS_SCHEMA }
    const workspace = patch.workspace ?? base.workspace
    const workspaceId = patch.workspaceId ?? base.workspaceId
    const sessionId = patch.sessionId ?? base.sessionId
    const next: ProductSettings = {
      schemaVersion: SETTINGS_SCHEMA,
      ...(workspace === undefined ? {} : { workspace }),
      ...(workspaceId === undefined ? {} : { workspaceId }),
      ...(sessionId === undefined ? {} : { sessionId }),
      updatedAt: new Date().toISOString(),
    }
    const temp = `${path}.${process.pid}-${randomUUID()}.tmp`
    writeRestrictedFile(temp, `${JSON.stringify(next, null, 2)}\n`)
    try {
      renameSync(temp, path)
    } catch (error) {
      try { unlinkSync(temp) } catch { /* @silent-catch: best-effort temp cleanup */ }
      throw error
    }
    return next
  })
}

/** 工作区校验结果：`null` = 可用。 */
export type WorkspaceProblem = string | null

function resolveBestEffort(p: string): string {
  try {
    return realpathSync(p)
  } catch {
    return resolve(p)
  }
}

const inside = (root: string, target: string): boolean => {
  const realRoot = resolveBestEffort(root)
  const realTarget = resolveBestEffort(target)
  const fold = (p: string): string => (process.platform === 'darwin' || process.platform === 'win32' ? p.toLowerCase() : p)
  const rel = relative(fold(realRoot), fold(realTarget))
  if (rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))) return true
  // Fallback for case-insensitive filesystems/bind mounts: check matching (dev, ino) walking target ancestors.
  try {
    const rootStat = statSync(realRoot)
    let cursor = realTarget
    while (true) {
      const st = statSync(cursor)
      if (st.dev === rootStat.dev && st.ino === rootStat.ino) return true
      const parent = dirname(cursor)
      if (parent === cursor) break
      cursor = parent
    }
  } catch {
    /* @silent-catch: non-existent ancestor falls back to lexical containment result */
  }
  return false
}

/**
 * 校验一个候选工作区（绝对、存在、目录、不指向受保护目录）。
 * @param path - 候选路径。
 * @param options - 受保护根（home / dshHome / packRoot）。
 * @returns 问题描述；`null` = 可用。
 */
export function workspaceProblem(
  path: string,
  options: { home?: string; dshHome?: string; packRoot?: string } = {},
): WorkspaceProblem {
  if (!isAbsolute(path)) return `不是绝对路径：${path}`
  if (!existsSync(path)) return `目录不存在：${path}`
  let info
  try {
    info = statSync(path)
  } catch (error) {
    return `读不到目录：${path}（${error instanceof Error ? error.message : String(error)}）`
  }
  if (!info.isDirectory()) return `不是目录：${path}`
  const home = resolve(options.home ?? homedir())
  const dshHome = resolve(options.dshHome ?? resolveDshHome())
  if (inside(path, home)) return `不能把 HOME 或其祖先作为工作区：${path}`
  if (inside(dshHome, path)) return `不能把 DSH home 或其内部作为工作区：${path}`
  if (options.packRoot !== undefined && inside(resolve(options.packRoot), path)) {
    return `不能把插件安装副本或其内部作为工作区：${path}`
  }
  return null
}

/**
 * 用当前进程环境解析受保护根后校验工作区目录。
 * @param path - 已解析为绝对路径的主目录。
 * @param env - 进程环境。
 * @param options - 可注入的受保护根。
 * @returns 问题描述；`null` = 可用。
 */
export function workspaceProblemForEnv(
  path: string,
  env: NodeJS.ProcessEnv = process.env,
  options: { packRoot?: string } = {},
): WorkspaceProblem {
  const home = env.HOME ?? env.USERPROFILE ?? homedir()
  return workspaceProblem(path, { ...options, home, dshHome: resolveDshHome(env) })
}

/**
 * 解析"本次启动的工作区"：env 覆盖 > 设置文件；不做交互询问（询问归首屏）。
 * @param env - 进程环境。
 * @param options - 受保护根。
 * @returns 绝对路径与来源；无配置返回 null。
 */
export function resolveStartupWorkspace(
  env: NodeJS.ProcessEnv = process.env,
  options: { home?: string; dshHome?: string; packRoot?: string } = {},
): { path: string; source: 'env' | 'settings'; problem: WorkspaceProblem } | null {
  const explicit = env.DEEP_RESEARCH_WORKSPACE?.trim()
  const fromEnv = explicit !== undefined && explicit !== ''
  const settings = fromEnv ? null : readSettings(env)
  const configured = fromEnv ? explicit : settings?.ok === true ? settings.value.workspace?.trim() : undefined
  if (configured === undefined || configured === '') return null
  const home = options.home ?? env.HOME ?? env.USERPROFILE ?? homedir()
  const path = resolve(expandHomePath(configured, home))
  return {
    path,
    source: fromEnv ? 'env' : 'settings',
    problem: workspaceProblem(path, { ...options, home, dshHome: options.dshHome ?? resolveDshHome(env) }),
  }
}
