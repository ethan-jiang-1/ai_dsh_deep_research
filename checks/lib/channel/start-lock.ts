// Startup ownership: atomic mkdir, no age-based or check-then-delete takeover.
// Missing/malformed owner metadata is busy too. Crash remnants require offline recovery.
import { mkdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

/** 取锁结果：`ok:false` 带 fail-loud 理由，`release` 永不再删目录（只消费一次自身身份）。 */
export interface StartLockHeld {
  ok: true
  release: () => boolean
}

export interface StartLockDenied {
  ok: false
  reason: string
  release: () => boolean
}

export type StartLockResult = StartLockHeld | StartLockDenied

/** 错误信息（非 Error 的抛出物也给出可读文本，不静默丢原因）。 */
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** `mkdirSync` 失败时区分"已存在"与其它失败（沙箱 EPERM 等）。 */
const errorCodeOf = (error: unknown): string | null =>
  error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : null

/**
 * Acquire one resource until release. All participants must use this protocol;
 * externally deleting/replacing an active lock directory is unsupported.
 * A release consumes its unique identity once and never recursively deletes.
 */
export function acquireStartLock(
  lockDir: string,
  { now = Date.now(), pid = process.pid }: { now?: number; pid?: number } = {},
): StartLockResult {
  const identity = `owner-${randomUUID()}.json`
  const ownerPath = join(lockDir, identity)
  try {
    mkdirSync(lockDir)
  } catch (error) {
    return { ok: false, reason: errorCodeOf(error) === 'EEXIST'
      ? `另一实例持锁或异常残留（${lockDir}）；禁止在线删除，先停相关进程并核实后离线恢复`
      : `锁创建失败（${lockDir}）：${errorMessageOf(error)}`, release: () => false }
  }
  let consumed = false
  const release = (): boolean => {
    if (consumed) return false
    consumed = true
    try {
      unlinkSync(ownerPath)
      rmdirSync(lockDir)
      return true
    } catch {
      // Never remove a directory after failing to remove our own identity.
      return false
    }
  }
  try {
    writeFileSync(ownerPath, JSON.stringify({ pid, at: new Date(now).toISOString() }), { flag: 'wx' })
    return { ok: true, release }
  } catch (error) {
    // mkdir succeeded, and no conforming contender can enter this directory.
    try { unlinkSync(ownerPath) } catch {}
    try { rmdirSync(lockDir) } catch {}
    consumed = true
    return { ok: false, reason: `锁 owner 写入失败（${lockDir}）：${errorMessageOf(error)}`, release: () => false }
  }
}
