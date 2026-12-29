// run-lock.ts — 冒烟脚本的进程级运行锁（同 DSH_HOME/工作区的脚本互斥；陈旧锁可接管）。
//
// 原子性（BUG-073）：锁目录必须**自带 owner.json 一次出现**——先在 `<lock>.tmp-<pid>-<rand>` 写好
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
const GRACE_MS = 50
const GRACE_TRIES = 3
function errorCodeOf(error: unknown): string | null {
  if (error === null || typeof error !== 'object' || !('code' in error)) return null
  return typeof error.code === 'string' ? error.code : null
}
function lockPathExists(lockDir: string): boolean {
  try { lstatSync(lockDir); return true } catch (error) {
    if (errorCodeOf(error) === 'ENOENT') return false
    throw new Error(`无法检查运行锁 ${lockDir}`, { cause: error })
  }
}
export type ProcessStartProbe = (pid: number) => number | null
export function lockOwnerPid(lockDir: string, startTimeOf?: ProcessStartProbe): number | null {
  const ownerPath = join(lockDir, 'owner.json')
  let body: string
  try {
    body = readFileSync(ownerPath, 'utf8')
  } catch (error) {
    const code = errorCodeOf(error)
    if (code === 'ENOENT') return null
    if (code === 'ENOTDIR') {
      try { if (lstatSync(lockDir).isFile()) return null } catch (statError) {
        throw new Error(`无法检查运行锁 ${lockDir}`, { cause: statError })
      }
    }
    throw new Error(`无法读取锁 owner ${ownerPath}`, { cause: error })
  }
  let owner: unknown
  try { owner = JSON.parse(body) } catch { return null }
  const rawPid = owner !== null && typeof owner === 'object' && 'pid' in owner ? owner.pid : undefined
  const pid = Number(rawPid)
  if (!Number.isInteger(pid) || pid <= 0) return null
  try { process.kill(pid, 0) } catch (error) {
    const code = errorCodeOf(error)
    if (code === 'ESRCH') return null
    if (code !== 'EPERM') throw new Error(`无法探测锁属主 ${pid}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
  // BUG-1207：owner.json 的 at 是拿锁时刻；若该 pid 现在指向的进程启动晚于 at（pid 被复用），
  if (owner !== null && typeof owner === 'object' && 'at' in owner && typeof owner.at === 'string') {
    const acquiredAt = Date.parse(owner.at)
    const startedAt = startTimeOf?.(pid) ?? null
    if (Number.isFinite(acquiredAt) && startedAt !== null && startedAt > acquiredAt + 2_000) return null
  }
  return pid
}
function ownerPidWithGrace(lockDir: string, startTimeOf?: ProcessStartProbe): number | null {
  let pid = lockOwnerPid(lockDir, startTimeOf)
  if (pid !== null || !lockPathExists(lockDir)) return pid
  for (let i = 0; i < GRACE_TRIES; i += 1) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, GRACE_MS)
    pid = lockOwnerPid(lockDir, startTimeOf)
    if (pid !== null || !lockPathExists(lockDir)) return pid
  }
  return null
}
function acquireMutationGate(lockDir: string): (() => void) | null {
  const takeoverDir = `${lockDir}.takeover`
  const takeoverToken = randomUUID()
  try {
    mkdirSync(takeoverDir)
  } catch (error) {
    if (errorCodeOf(error) === 'EEXIST') return null
    throw new Error(`无法创建接管门 ${takeoverDir}`, { cause: error })
  }
  try {
    writeFileSync(join(takeoverDir, 'owner.json'), JSON.stringify({ pid: process.pid, token: takeoverToken, at: new Date().toISOString() }), 'utf8')
  } catch (error) {
    throw new Error(`无法写入接管门 ${takeoverDir}；确认所有相关进程结束后仅删除此接管门，不要删除主锁`, { cause: error })
  }
  return () => {
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(join(takeoverDir, 'owner.json'), 'utf8'))
    } catch (error) {
      throw new Error(`无法确认接管门属主 ${takeoverDir}；保留现场`, { cause: error })
    }
    if (parsed === null || typeof parsed !== 'object' || !('pid' in parsed) || !('token' in parsed) || parsed.pid !== process.pid || parsed.token !== takeoverToken) {
      throw new Error(`接管门属主不匹配 ${takeoverDir}；保留现场`)
    }
    rmSync(takeoverDir, { recursive: true, force: true })
  }
}
export function releaseRunLock(lockDir: string): boolean {
  if (!lockPathExists(lockDir)) return true
  const releaseGate = acquireMutationGate(lockDir)
  if (releaseGate === null) return false
  try {
    if (!lockPathExists(lockDir)) return true
    const pid = lockOwnerPid(lockDir)
    if (pid === null || pid !== process.pid) return false
    rmSync(lockDir, { recursive: true, force: true })
    return true
  } finally {
    releaseGate()
  }
}
export function reportRunLockRelease(lockDir: string, report: (message: string) => void): boolean {
  try {
    if (releaseRunLock(lockDir)) return true
    report(`运行锁未释放：${lockDir}（接管门占用或无法确认属主）`)
  } catch (error) {
    report(`运行锁释放异常：${lockDir}：${error instanceof Error ? error.message : String(error)}`)
  }
  return false
}
export function exitCodeAfterLockRelease(exitCode: number, released: boolean): number {
  return exitCode === 0 && !released ? 1 : exitCode
}
export interface RunLockBusyReason {
  kind: 'owner' | 'takeover-blocked' | 'stale-retained'
  path: string
}
export function formatRunLockBusy(pid: number | null, reason: RunLockBusyReason): string {
  if (reason.kind === 'takeover-blocked') {
    return `接管门被占用：${reason.path}；可能有进程正在操作。若残留，请先确认所有相关进程结束，再仅删除此接管门；不要删除主锁。`
  }
  if (reason.kind === 'stale-retained') {
    return `运行锁残留且属主无法确认：${reason.path}；确认相关进程全部结束后再离线清理此主锁。`
  }
  return `运行锁被占用：${reason.path}（pid=${String(pid)}）`
}
export interface AcquireRunLockInput {
  lockDir: string
  onBusy?: (pid: number | null, reason: RunLockBusyReason) => void
  reclaimStale?: boolean
  processStartMsOf?: ProcessStartProbe
}
export function acquireRunLock({ lockDir, onBusy, reclaimStale = true, processStartMsOf }: AcquireRunLockInput): boolean {
  const candidate = `${lockDir}.tmp-${process.pid}-${randomUUID()}`
  const takeoverDir = `${lockDir}.takeover`
  const cleanupCandidate = (): void => { rmSync(candidate, { recursive: true, force: true }) }
  try {
    mkdirSync(candidate, { recursive: true })
    writeFileSync(join(candidate, 'owner.json'), JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), 'utf8')
    const releaseGate = acquireMutationGate(lockDir)
    if (releaseGate === null) {
      cleanupCandidate()
      onBusy?.(ownerPidWithGrace(lockDir, processStartMsOf), { kind: 'takeover-blocked', path: takeoverDir })
      return false
    }
    let busyPid: number | null = null
    let busyReason: RunLockBusyReason | null = null
    try {
      if (lockPathExists(lockDir)) {
        busyPid = ownerPidWithGrace(lockDir, processStartMsOf)
        if (busyPid !== null) {
          busyReason = { kind: 'owner', path: lockDir }
        } else if (reclaimStale) {
          rmSync(lockDir, { recursive: true, force: true })
        } else {
          busyReason = { kind: 'stale-retained', path: lockDir }
        }
      }
      if (busyReason === null) renameSync(candidate, lockDir)
    } finally {
      releaseGate()
    }
    if (busyReason !== null) { cleanupCandidate(); onBusy?.(busyPid, busyReason); return false }
    const owner: unknown = JSON.parse(readFileSync(join(lockDir, 'owner.json'), 'utf8'))
    const ownerPid = owner !== null && typeof owner === 'object' && 'pid' in owner ? owner.pid : undefined
    if (ownerPid !== process.pid) {
      cleanupCandidate()
      onBusy?.(lockOwnerPid(lockDir, processStartMsOf), { kind: 'owner', path: lockDir })
      return false
    }
    cleanupCandidate()
    return true
  } catch (error) {
    cleanupCandidate()
    const code = errorCodeOf(error)
    if (code === 'EEXIST' || code === 'ENOTEMPTY' || code === 'EISDIR' || code === 'ENOTDIR' || code === 'EPERM') {
      onBusy?.(lockOwnerPid(lockDir, processStartMsOf), { kind: 'owner', path: lockDir })
      return false
    }
    throw error
  }
}
