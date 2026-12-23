// run-lock.ts — 冒烟脚本的进程级运行锁（同 DSH_HOME/工作区的脚本互斥；陈旧锁可接管）。
//
// 原子性（BUG-073）：锁目录必须**自带 owner.json 一次出现**——先在 `<lock>.tmp-<pid>-<rand>` 写好
// owner.json，再 `rename` 成锁目录（POSIX 目录 rename 对非空目标是原子失败）。绝不允许
// 「mkdir 后补写 owner.json」的两步窗口：那会被并发者读成「属主未知 = 陈旧」而接管。
// 目录已存在但 owner.json 缺席 → 先宽限 3×50ms（创建中），仍缺席才按陈旧处理。
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const GRACE_MS = 50
const GRACE_TRIES = 3

/** 取 Node 系统错误的 `code`（非对象/无字符串 code → null，不抛）。 */
function errorCodeOf(error: unknown): string | null {
  if (error === null || typeof error !== 'object' || !('code' in error)) return null
  return typeof error.code === 'string' ? error.code : null
}

/** 锁属主 pid；锁不在/坏 JSON/pid 非法 → null；EPERM 视为仍然存活（多用户机器不接管）。 */
export function lockOwnerPid(lockDir: string): number | null {
  try {
    const owner: unknown = JSON.parse(readFileSync(join(lockDir, 'owner.json'), 'utf8'))
    const rawPid = owner !== null && typeof owner === 'object' && 'pid' in owner ? owner.pid : undefined
    const pid = Number(rawPid)
    if (!Number.isInteger(pid) || pid <= 0) return null
    try { process.kill(pid, 0) } catch (error) { if (errorCodeOf(error) !== 'EPERM') return null }
    return pid
  } catch {
    return null
  }
}

/** 同 lockOwnerPid，但对「目录在、owner.json 暂缺」给创建者宽限；仍缺 → null（陈旧）。 */
function ownerPidWithGrace(lockDir: string): number | null {
  let pid = lockOwnerPid(lockDir)
  if (pid !== null || !existsSync(lockDir)) return pid
  for (let i = 0; i < GRACE_TRIES; i += 1) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, GRACE_MS)
    pid = lockOwnerPid(lockDir)
    if (pid !== null || !existsSync(lockDir)) return pid
  }
  return null
}

/** 释放锁（幂等；不存在直接 true；仅当确认属主为 process.pid 时删锁，owner.json 损坏/不可读时不动，BUG-1128）。 */
export function releaseRunLock(lockDir: string): boolean {
  if (!existsSync(lockDir)) return true
  const pid = lockOwnerPid(lockDir)
  if (pid === null || pid !== process.pid) return false
  rmSync(lockDir, { recursive: true, force: true })
  return true
}

/** 拿锁入参：`onBusy(ownerPid|null)` 由调用方决定 exit 2 的呈现。 */
export interface AcquireRunLockInput {
  lockDir: string
  onBusy?: (pid: number | null) => void
}

/**
 * 拿锁；失败时调用 onBusy(ownerPid|null) 并返回 false（调用方决定 exit 2）。
 * `onBusy(null)` = 陈旧锁且接管失败（人工删除）；`onBusy(pid)` = 另一实例在跑。
 * @param input 锁目录与 busy 回调
 * @returns 是否拿到锁
 */
export function acquireRunLock({ lockDir, onBusy }: AcquireRunLockInput): boolean {
  const candidate = `${lockDir}.tmp-${process.pid}-${randomUUID()}`
  const takeoverDir = `${lockDir}.takeover`
  const takeoverToken = randomUUID()
  const cleanupCandidate = (): void => { rmSync(candidate, { recursive: true, force: true }) }
  const readTakeoverOwner = (): { pid: number | null; token: string | null } => {
    try {
      const parsed: unknown = JSON.parse(readFileSync(join(takeoverDir, 'owner.json'), 'utf8'))
      if (parsed === null || typeof parsed !== 'object') return { pid: null, token: null }
      const rec = parsed as Record<string, unknown>
      const pid = typeof rec.pid === 'number' && Number.isInteger(rec.pid) && rec.pid > 0 ? rec.pid : null
      const token = typeof rec.token === 'string' && rec.token !== '' ? rec.token : null
      return { pid, token }
    } catch {
      return { pid: null, token: null }
    }
  }
  const releaseTakeover = (): void => {
    const owner = readTakeoverOwner()
    if (owner.pid === process.pid && owner.token === takeoverToken) {
      rmSync(takeoverDir, { recursive: true, force: true })
    }
  }
  const acquireTakeover = (): boolean => {
    const takeoverCandidate = `${takeoverDir}.tmp-${process.pid}-${takeoverToken}`
    const cleanupTakeoverCandidate = (): void => { rmSync(takeoverCandidate, { recursive: true, force: true }) }
    try {
      mkdirSync(takeoverCandidate, { recursive: true })
      writeFileSync(join(takeoverCandidate, 'owner.json'), JSON.stringify({ pid: process.pid, token: takeoverToken, at: new Date().toISOString() }), 'utf8')
      try {
        renameSync(takeoverCandidate, takeoverDir)
      } catch (error) {
        const code = errorCodeOf(error)
        if (code !== 'EEXIST' && code !== 'ENOTEMPTY' && code !== 'EISDIR') throw error
        const holder = ownerPidWithGrace(takeoverDir)
        if (holder !== null && holder !== process.pid) {
          cleanupTakeoverCandidate()
          return false
        }
        rmSync(takeoverDir, { recursive: true, force: true })
        renameSync(takeoverCandidate, takeoverDir)
      }
      const owner = readTakeoverOwner()
      if (owner.pid !== process.pid || owner.token !== takeoverToken) {
        cleanupTakeoverCandidate()
        return false
      }
      return true
    } catch {
      cleanupTakeoverCandidate()
      return false
    }
  }
  try {
    // 1) 候选锁自带 owner.json。
    mkdirSync(candidate, { recursive: true })
    writeFileSync(join(candidate, 'owner.json'), JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), 'utf8')
    // 2) 已存在的锁：存活 → busy；宽限后仍无属主 → 在 takeover 原子互斥锁内复核再接管（BUG-1150）。
    if (existsSync(lockDir)) {
      const pid = ownerPidWithGrace(lockDir)
      if (pid !== null) { cleanupCandidate(); onBusy?.(pid); return false }
      if (!acquireTakeover()) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, GRACE_MS)
        cleanupCandidate()
        onBusy?.(ownerPidWithGrace(lockDir))
        return false
      }
      try {
        const rechecked = existsSync(lockDir) ? ownerPidWithGrace(lockDir) : null
        if (rechecked !== null) { cleanupCandidate(); onBusy?.(rechecked); return false }
        rmSync(lockDir, { recursive: true, force: true })
        renameSync(candidate, lockDir)
      } finally {
        releaseTakeover()
      }
    } else {
      // 3) 原子出现：rename 对非空目标失败（EEXIST/ENOTEMPTY），不会覆盖别人的 owner.json。
      renameSync(candidate, lockDir)
    }
    const owner: unknown = JSON.parse(readFileSync(join(lockDir, 'owner.json'), 'utf8'))
    const ownerPid = owner !== null && typeof owner === 'object' && 'pid' in owner ? owner.pid : undefined
    if (ownerPid !== process.pid) {
      // 写后复核：不是我的锁 → 不带着别人的锁继续。
      cleanupCandidate()
      onBusy?.(lockOwnerPid(lockDir))
      return false
    }
    cleanupCandidate()
    return true
  } catch (error) {
    cleanupCandidate()
    const code = errorCodeOf(error)
    if (code === 'EEXIST' || code === 'ENOTEMPTY' || code === 'EISDIR' || code === 'ENOTDIR' || code === 'EPERM') {
      onBusy?.(lockOwnerPid(lockDir))
      return false
    }
    throw error
  }
}
