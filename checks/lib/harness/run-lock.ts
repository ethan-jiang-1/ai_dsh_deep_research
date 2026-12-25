// run-lock.ts — 冒烟脚本的进程级运行锁（同 DSH_HOME/工作区的脚本互斥；陈旧锁可接管）。
//
// 原子性（BUG-073）：锁目录必须**自带 owner.json 一次出现**——先在 `<lock>.tmp-<pid>-<rand>` 写好
// owner.json，再 `rename` 成锁目录（POSIX 目录 rename 对非空目标是原子失败）。绝不允许
// 「mkdir 后补写 owner.json」的两步窗口：那会被并发者读成「属主未知 = 陈旧」而接管。
// 目录已存在但 owner.json 缺席 → 先宽限 3×50ms（创建中），仍缺席才按陈旧处理。
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const GRACE_MS = 50
const GRACE_TRIES = 3

/** 取 Node 系统错误的 `code`（非对象/无字符串 code → null，不抛）。 */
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

/** 锁属主 pid；锁不在/坏 JSON/pid 非法 → null；EPERM 视为仍然存活（多用户机器不接管）。 */
/** 进程启动时刻探针：由入口注入（纯判据本件不 import child_process，keyless 回归不 spawn）。 */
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
  // 它不是原属主 → 陈旧。ps 不可用或没有 at 时保持旧的 pid-only 语义（不误接管活属主）。
  if (owner !== null && typeof owner === 'object' && 'at' in owner && typeof owner.at === 'string') {
    const acquiredAt = Date.parse(owner.at)
    const startedAt = startTimeOf?.(pid) ?? null
    if (Number.isFinite(acquiredAt) && startedAt !== null && startedAt > acquiredAt + 2_000) return null
  }
  return pid
}

/** 同 lockOwnerPid，但对「目录在、owner.json 暂缺」给创建者宽限；仍缺 → null（陈旧）。 */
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

/** 所有锁目录变更共享此门；残留门不能自动回收。 */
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

/** 门忙或属主不明时不删除；调用者可在退出后让后续进程接管陈旧主锁。 */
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

/** 释放失败或异常均报告，供清理路径保留原有退出状态。 */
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

/** 拿锁入参：`onBusy(ownerPid|null, reason)` 由调用方决定 exit 2 的呈现。 */
export interface AcquireRunLockInput {
  lockDir: string
  onBusy?: (pid: number | null, reason: RunLockBusyReason) => void
  /** 默认 true（既有调用契约）；false 时不自动接管死属主主锁，需确认无相关进程后离线清理。 */
  reclaimStale?: boolean
  /** 进程启动时刻探针（由 smoke/tools 入口注入 process-tree.processStartMsOf）。 */
  processStartMsOf?: ProcessStartProbe
}

/**
 * 拿锁；失败时调用 onBusy(ownerPid|null) 并返回 false（调用方决定 exit 2）。
 * `onBusy(null)` = 无法确认属主或接管门被占用；确认无人运行后人工清理 `.takeover`。
 * `onBusy(pid)` = 另一实例在跑。
 * @param input 锁目录与 busy 回调
 * @returns 是否拿到锁
 */
export function acquireRunLock({ lockDir, onBusy, reclaimStale = true, processStartMsOf }: AcquireRunLockInput): boolean {
  const candidate = `${lockDir}.tmp-${process.pid}-${randomUUID()}`
  const takeoverDir = `${lockDir}.takeover`
  const cleanupCandidate = (): void => { rmSync(candidate, { recursive: true, force: true }) }
  try {
    // 1) 候选锁自带 owner.json。
    mkdirSync(candidate, { recursive: true })
    writeFileSync(join(candidate, 'owner.json'), JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), 'utf8')
    // 所有创建者都经过同一门，避免在陈旧锁移除与发布之间插入新属主。
    // 门本身不可安全地自动回收：判死后删除会删掉后来者的门。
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
      // 写后复核：不是我的锁 → 不带着别人的锁继续。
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
