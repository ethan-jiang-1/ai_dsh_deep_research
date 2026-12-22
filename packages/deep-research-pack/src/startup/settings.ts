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
import { chmodSync, closeSync, constants, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { expandHomePath } from '../doctor/dsh-home.ts'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { stripBom } from '../lib/shared/text-fold.ts'

/** 仅限当前用户读写（0600）、拒绝跟随 symlink（O_EXCL/O_NOFOLLOW）并强制落盘刷新。 */
function writeRestrictedFile(filePath: string, content: string): void {
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0)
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
  readonly sessionId?: string
  readonly updatedAt?: string
}

/** 读设置的结果。 */
export type SettingsRead = { readonly ok: true; readonly value: ProductSettings } | SettingsFailure

/** 写设置的补丁；`undefined` 字段不覆盖。 */
export interface SettingsPatch {
  readonly workspace?: string
  readonly sessionId?: string
}

/**
 * 解析 DSH home：`$DSH_HOME` 优先，否则 `~/.dsh`。
 * @param env - 进程环境（测试可注入）。
 * @returns 绝对 home 路径。
 */
export function resolveDshHome(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DSH_HOME?.trim()
  const home = (env.HOME ?? env.USERPROFILE ?? homedir()).trim()
  return configured === undefined || configured === '' ? join(home, '.dsh') : resolve(expandHomePath(configured, home))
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
  if (!existsSync(path)) return { ok: false, reason: 'missing', detail: path }
  let raw: string
  try {
    raw = readFileSync(path, 'utf8')
  } catch (error) {
    return { ok: false, reason: 'io', detail: `${path}: ${(error as Error).message}` }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(stripBom(raw))
  } catch {
    if (options.quarantineCorrupt === true) {
      // 坏文件先原子 rename 到唯一备份名留证再让写入方覆写，绝不跟随 symlink 或误删并发新配置（BUG-1020）。
      try {
        const backupPath = `${path}.corrupt.${process.pid}-${randomUUID()}`
        renameSync(path, backupPath)
        try { chmodSync(backupPath, 0o600) } catch { /* @silent-catch: chmod best-effort on non-POSIX */ }
      } catch { /* @silent-catch: 备份失败不阻断调用方 */ }
    }
    return { ok: false, reason: 'corrupt', detail: path }
  }
  if (parsed === null || typeof parsed !== 'object') return { ok: false, reason: 'corrupt', detail: path }
  const record = parsed as Record<string, unknown>
  const schemaVersion = record.schemaVersion
  if (schemaVersion !== SETTINGS_SCHEMA) {
    return { ok: false, reason: 'schema', detail: `${path}: schemaVersion=${String(schemaVersion)}（期望 ${SETTINGS_SCHEMA}）` }
  }
  const workspace = stringOrUndefined(record.workspace)
  const sessionId = stringOrUndefined(record.sessionId)
  const updatedAt = stringOrUndefined(record.updatedAt)
  return {
    ok: true,
    value: {
      schemaVersion: SETTINGS_SCHEMA,
      ...(workspace === undefined ? {} : { workspace }),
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
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const lockPath = `${path}.lock`
  let lockFd: number | undefined
  for (let attempt = 0; attempt < 200; attempt += 1) {
    try {
      lockFd = openSync(lockPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600)
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      try {
        if (Date.now() - statSync(lockPath).mtimeMs > 10_000) rmSync(lockPath, { force: true })
      } catch { /* @silent-catch: race with unlock */ }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
    }
  }
  try {
    const current = readSettings(env, { quarantineCorrupt: true })
    const base: ProductSettings = current.ok ? current.value : { schemaVersion: SETTINGS_SCHEMA }
    const workspace = patch.workspace ?? base.workspace
    const sessionId = patch.sessionId ?? base.sessionId
    const next: ProductSettings = {
      schemaVersion: SETTINGS_SCHEMA,
      ...(workspace === undefined ? {} : { workspace }),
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
  } finally {
    if (lockFd !== undefined) {
      closeSync(lockFd)
      try { rmSync(lockPath, { force: true }) } catch { /* @silent-catch: unlock cleanup */ }
    }
  }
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
    return `读不到目录：${path}（${(error as Error).message}）`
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
  const dshHome = options.dshHome ?? resolveDshHome(env)
  const effectiveOptions = { ...options, home, dshHome }
  const path = resolve(expandHomePath(configured, home))
  return { path, source: fromEnv ? 'env' : 'settings', problem: workspaceProblem(path, effectiveOptions) }
}
