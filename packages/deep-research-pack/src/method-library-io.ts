/**
 * method-library-io.ts — 方法库文件的**安全写入**接缝（host 半）。
 *
 * 三条合同（对应三张缺陷卡）：
 *   · symlink / 目录目标一律拒绝，realpath 必须仍在 cwd 内（BUG-111）；
 *   · 同目录 temp + fsync + rename 原子替换，崩溃不截断用户库（BUG-098）；
 *   · 读-改-写持有跨进程锁 `.method-library.lock`，并发写者明确冲突而非静默覆盖（BUG-097）。
 * 纯折算仍住 method-library-write.ts；本件只管文件边界。
 */
import {
  closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join, sep } from 'node:path'

import { parseStrictJson } from './lib/shared/json-strict.ts'
export const LIBRARY_FILE = 'method-library.md'
const LOCK_FILE = '.method-library.lock'
const LOCK_STALE_MS = 30_000
const LOCK_LIVE_SUSPECT_MS = 10 * 60_000

/** 安全目标：拒绝 symlink/非普通文件/hardlink；realpath 必须在 cwd 内（含 ENOENT 时的父链校验，BUG-1000 / BUG-1091）。 */
export function safeWorkspaceFilePath(cwd: string, fileName: string, options: { createDir?: boolean } = {}): string {
  if (
    fileName === ''
    || fileName.includes('\0')
    || fileName.startsWith('/')
    || fileName.startsWith('\\')
    || /^[A-Za-z]:/.test(fileName)
  ) {
    throw new Error(`${fileName} 不是合法的工作区相对文件名，拒绝读写`)
  }
  const segments = fileName.replaceAll('\\', '/').split('/')
  if (segments.some(seg => seg === '..')) {
    throw new Error(`${fileName} 含路径穿越段 ..，解析到工作区外，拒绝读写`)
  }
  if (options.createDir !== false) mkdirSync(cwd, { recursive: true })
  const path = join(cwd, fileName)
  const assertParentContained = (): void => {
    if (!existsSync(cwd)) return
    const base = realpathSync(cwd)
    // BUG-1091：逐段 lstat 检查相对父目录（existsSync 会跟随悬垂 symlink 跳过）。
    let relCursor = cwd
    for (const seg of segments.slice(0, -1)) {
      if (seg === '' || seg === '.') continue
      relCursor = join(relCursor, seg)
      try {
        const segStat = lstatSync(relCursor)
        if (segStat.isSymbolicLink()) {
          throw new Error(`${fileName} 父目录含 symlink，拒绝读写`)
        }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') break
        throw err
      }
    }
    let cursor = dirname(path)
    while (!existsSync(cursor)) {
      const parent = dirname(cursor)
      if (parent === cursor) break
      cursor = parent
    }
    const realCursor = realpathSync(cursor)
    if (realCursor !== base && !realCursor.startsWith(`${base}${sep}`)) {
      throw new Error(`${fileName} 父目录解析到工作区外，拒绝读写`)
    }
  }
  let st
  try { st = lstatSync(path) } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      assertParentContained()
      return path
    }
    throw error
  }
  if (st.isSymbolicLink()) throw new Error(`${fileName} 是 symlink，拒绝读写（工作区文件必须是普通文件）`)
  if (!st.isFile()) throw new Error(`${fileName} 不是普通文件，拒绝读写`)
  if (st.nlink > 1) throw new Error(`${fileName} 是 hardlink（nlink=${st.nlink}），拒绝读写——工作区文件必须是独立文件`)
  const base = realpathSync(cwd)
  const real = realpathSync(path)
  if (real !== base && !real.startsWith(`${base}${sep}`)) throw new Error(`${fileName} 解析到工作区外，拒绝读写`)
  return path
}

/** 安全目标：拒绝 symlink/非普通文件；realpath 必须在 cwd 内。 */
export function safeMethodLibraryPath(cwd: string): string {
  return safeWorkspaceFilePath(cwd, LIBRARY_FILE, { createDir: true })
}

/** 读库（missing = 空库）；目标不安全时抛错。 */
export function readLibraryFile(cwd: string): string {
  const path = safeMethodLibraryPath(cwd)
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw error
  }
}

/** 同目录原子写（通用工作区文件）：temp（wx 0600）→ fsync → rename；失败清理 temp，旧文件保持完整。 */
export function writeWorkspaceFileAtomic(cwd: string, fileName: string, text: string, options: { createDir?: boolean } = {}): void {
  const path = safeWorkspaceFilePath(cwd, fileName, options)
  const temp = join(dirname(path), `.${basename(path)}.tmp-${process.pid}-${randomUUID()}`)
  let fd
  try {
    fd = openSync(temp, 'wx', 0o600)
    writeFileSync(fd, text, 'utf8')
    fsyncSync(fd)
  } catch (error) {
    if (fd !== undefined) try { closeSync(fd) } catch { /* @silent-catch: closeSync cleanup must not mask primary error */ }
    rmSync(temp, { force: true })
    throw error
  }
  closeSync(fd)
  try {
    renameSync(temp, path)
  } catch (error) {
    rmSync(temp, { force: true })
    throw error
  }
}

/** 同目录原子写：temp（wx）→ fsync → rename；失败清理 temp，旧文件保持完整。 */
export function writeLibraryFileAtomic(cwd: string, text: string): void {
  writeWorkspaceFileAtomic(cwd, LIBRARY_FILE, text, { createDir: true })
}

/** 锁属主存活：pid <= 0 非合法进程号直接判死（避开 kill(0,0) 同组假活）；ESRCH = 死；EPERM = 活。 */
function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM' }
}

interface LockOwner { readonly pid?: unknown; readonly token?: unknown; readonly at?: unknown }
interface LockSnapshot {
  readonly dev: number | bigint
  readonly ino: number | bigint
  readonly mtimeMs: number
  readonly owner: LockOwner | null
}

/**
 * 校验锁路径必须是普通文件（拒绝 symlink 与目录，BUG-1025 / BUG-1026）。
 * 返回 `null` 仅当 `ENOENT`；其它非普通文件直接抛明确可恢复错误（避免 EISDIR 死循环）。
 */
function inspectLockFile(lock: string, label: string): LockSnapshot | null {
  let st
  try {
    st = lstatSync(lock)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
  if (st.isSymbolicLink()) {
    throw new Error(`${label}锁文件是 symlink，拒绝读取或回收（${lock}）——确认没有其它写入后删除该条目再重试`)
  }
  if (!st.isFile()) {
    throw new Error(`${label}锁文件不是普通文件（可能是目录），拒绝回收（${lock}）——确认没有其它写入后手动删除该条目再重试`)
  }
  let owner: LockOwner | null = null
  try {
    const parsed = parseStrictJson(readFileSync(lock, 'utf8'))
    if (parsed.ok && typeof parsed.value === 'object' && parsed.value !== null && !Array.isArray(parsed.value)) {
      owner = parsed.value as LockOwner
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    owner = null
  }
  return { dev: st.dev, ino: st.ino, mtimeMs: st.mtimeMs, owner }
}

function lockOwnerOf(lock: string, label: string): LockOwner | null {
  return inspectLockFile(lock, label)?.owner ?? null
}

function writeLockFileExclusive(lock: string, payload: string): void {
  let fd: number | undefined
  try {
    fd = openSync(lock, 'wx', 0o600)
    writeFileSync(fd, payload, 'utf8')
    fsyncSync(fd)
    closeSync(fd)
    fd = undefined
  } catch (error) {
    const existed = fd !== undefined
    if (fd !== undefined) {
      try { closeSync(fd) } catch { /* @silent-catch: closeSync cleanup must not mask primary error */ }
    }
    if (existed) {
      try { rmSync(lock, { force: true }) } catch { /* @silent-catch: unlink cleanup must not mask primary error */ }
    }
    throw error
  }
}

function isSameLockIdentity(a: LockSnapshot, b: LockSnapshot): boolean {
  const pidA = typeof a.owner?.pid === 'number' ? a.owner.pid : null
  const pidB = typeof b.owner?.pid === 'number' ? b.owner.pid : null
  const tokenA = typeof a.owner?.token === 'string' ? a.owner.token : null
  const tokenB = typeof b.owner?.token === 'string' ? b.owner.token : null
  return a.dev === b.dev && a.ino === b.ino && pidA === pidB && tokenA === tokenB
}

function isStaleLockState(owner: LockOwner | null, age: number): boolean {
  const pid = typeof owner?.pid === 'number' ? owner.pid : null
  if (pid !== null && pidAlive(pid)) return false
  return pid === null ? age > LOCK_STALE_MS : true
}

/**
 * 原子抢占陈旧锁（BUG-617 / BUG-1025）：用排他 `.reclaim` 门闩串行化抢占窗口，
 * 抢占陈旧 `.reclaim` 与删除死主锁前均核对 `lstatSync` 的 `(dev, ino, pid, token)`，
 * 防止 ABA/TOCTOU 误删并发进程刚创建的新锁，并拒绝 symlink 与目录（BUG-1026）。
 */
function tryReclaimStaleLock(
  lock: string,
  expected: LockSnapshot,
  label: string,
  beforeStaleReclaim?: () => void,
): void {
  const reclaimPath = `${lock}.reclaim`
  const reclaimToken = randomUUID()
  const acquireReclaim = (allowSteal: boolean): boolean => {
    try {
      writeLockFileExclusive(reclaimPath, JSON.stringify({ pid: process.pid, token: reclaimToken }))
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') return false
      if (!allowSteal) return false
      const existingReclaim = inspectLockFile(reclaimPath, label)
      if (existingReclaim === null) return acquireReclaim(false)
      if (!isStaleLockState(existingReclaim.owner, Date.now() - existingReclaim.mtimeMs)) return false
      const rechecked = inspectLockFile(reclaimPath, label)
      if (rechecked === null || !isSameLockIdentity(existingReclaim, rechecked)) return false
      if (!isStaleLockState(rechecked.owner, Date.now() - rechecked.mtimeMs)) return false
      rmSync(reclaimPath, { force: true })
      return acquireReclaim(false)
    }
  }
  if (!acquireReclaim(true)) return
  try {
    beforeStaleReclaim?.()
    const current = inspectLockFile(lock, label)
    if (current === null) return
    if (!isStaleLockState(current.owner, Date.now() - current.mtimeMs)) return
    if (!isSameLockIdentity(expected, current)) return
    rmSync(lock, { force: true })
  } finally {
    try {
      const reclaimNow = inspectLockFile(reclaimPath, label)
      if (reclaimNow?.owner?.token === reclaimToken) rmSync(reclaimPath, { force: true })
    } catch {
      /* @silent-catch: BUG-1129 finally 清理不得掩盖主返回值或主异常 */
    }
  }
}

/** 跨进程写锁（通用工作区锁）：token 属主 + pid 存活；只有「死 pid 且超龄」或坏锁超龄才接管。 */
export function withWorkspaceFileLock<T>(
  cwd: string,
  lockFile: string,
  label: string,
  fn: () => T,
  options?: { readonly beforeStaleReclaim?: () => void },
): T {
  mkdirSync(cwd, { recursive: true })
  const lock = join(cwd, lockFile)
  const token = randomUUID()
  const acquire = (retry: boolean): boolean => {
    try {
      writeLockFileExclusive(lock, JSON.stringify({ pid: process.pid, token, at: new Date().toISOString() }))
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      const snapshot = inspectLockFile(lock, label)
      if (snapshot === null) {
        return retry ? acquire(false) : false
      }
      const pid = typeof snapshot.owner?.pid === 'number' ? snapshot.owner.pid : null
      const age = Date.now() - snapshot.mtimeMs
      // 活 pid：不自动接管（长写/暂停不是死亡），但给出可恢复的明确错误（BUG-130）。
      if (pid !== null && pidAlive(pid)) {
        if (age > LOCK_LIVE_SUSPECT_MS) {
          throw new Error(`${label}锁疑似陈旧：pid ${pid} 存活但锁龄 ${Math.round(age / 60_000)} 分钟（锁文件 ${lock}）——确认没有其它写入后删除该文件再重试`)
        }
        throw new Error(`另一个${label}写入正在进行（pid ${pid}；锁文件 ${lock}）——请稍后重试；确认没有其它写入后可删除该锁文件`)
      }
      if (retry && isStaleLockState(snapshot.owner, age)) {
        tryReclaimStaleLock(lock, snapshot, label, options?.beforeStaleReclaim)
        return acquire(false)
      }
      const latestOwner = lockOwnerOf(lock, label)
      const latestPid = typeof latestOwner?.pid === 'number' ? latestOwner.pid : null
      if (latestPid !== null && pidAlive(latestPid)) {
        throw new Error(`另一个${label}写入正在进行（pid ${latestPid}；锁文件 ${lock}）——请稍后重试；确认没有其它写入后可删除该锁文件`)
      }
      throw new Error(`另一个${label}写入正在进行，请稍后重试（未写入）`)
    }
  }
  if (!acquire(true)) throw new Error(`无法获取${label}写锁`)
  try {
    return fn()
  } finally {
    // 只删自己的锁：陈旧接管后旧 owner 的 finally 不得删新 owner 的锁（BUG-114 / BUG-1129）。
    try {
      if (lockOwnerOf(lock, label)?.token === token) rmSync(lock, { force: true })
    } catch {
      /* @silent-catch: BUG-1129 finally 清理不得掩盖主返回值或主异常 */
    }
  }
}

/** 跨进程写锁：token 属主 + pid 存活；只有「死 pid 且超龄」或坏锁超龄才接管（BUG-114/126）。 */
export function withMethodLibraryLock<T>(cwd: string, fn: () => T): T {
  return withWorkspaceFileLock(cwd, LOCK_FILE, '方法库', fn)
}

export interface MutateMethodLibraryOptions<T> {
  readonly verify?: (state: {
    readonly before: string
    readonly after: string
    readonly value: T
  }) => void
}

/** 读-改-写一体：锁内读、改、原子写、回读与校验；verify 失败时在锁内回滚到修改前盘面再抛错（BUG-780）。 */
export function mutateMethodLibrary<T>(
  cwd: string,
  mutate: (text: string) => { readonly text: string; readonly value: T },
  options?: MutateMethodLibraryOptions<T>,
): { readonly before: string; readonly after: string; readonly value: T } {
  return withMethodLibraryLock(cwd, () => {
    const libraryPath = safeMethodLibraryPath(cwd)
    const existed = existsSync(libraryPath)
    const before = readLibraryFile(cwd)
    const { text, value } = mutate(before)
    const dirty = text !== before
    if (dirty) writeLibraryFileAtomic(cwd, text)
    const after = dirty ? readLibraryFile(cwd) : before
    try {
      options?.verify?.({ before, after, value })
    } catch (error) {
      if (dirty) {
        if (existed) writeLibraryFileAtomic(cwd, before)
        else rmSync(libraryPath, { force: true })
      }
      throw error
    }
    return { before, after, value }
  })
}
