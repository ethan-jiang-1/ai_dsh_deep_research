/**
 * atomic-fs.ts — `dsh-deep-research-mcp` 原子落盘唯一原语（`wx` + `fsync` + `rename` + symlink/hardlink 防护）。
 */
import { randomUUID } from 'node:crypto'
import {
  closeSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

/** 安全提取类 Node Errno 错误码（零 `as NodeJS.ErrnoException` 断言）。 */
export function errnoCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

/** 拒绝覆写已存在的 symlink / 目录 / 多硬链文件（防符号链接覆写攻击）。 */
function assertSafeAtomicTarget(absTarget: string): void {
  let stat
  try {
    stat = lstatSync(absTarget)
  } catch (error) {
    if (errnoCodeOf(error) === 'ENOENT') return
    throw error
  }
  if (stat.isSymbolicLink()) throw new Error(`ATOMIC_WRITE_REFUSED: target is a symlink (${absTarget})`)
  if (!stat.isFile()) throw new Error(`ATOMIC_WRITE_REFUSED: target is not a regular file (${absTarget})`)
  if (stat.nlink > 1) throw new Error(`ATOMIC_WRITE_REFUSED: target is a hardlink (${absTarget})`)
}

/** 原子写入 UTF-8 文本文件：`openSync('wx', 0o600)` → `write` → `fsync` → `close` → `rename`，失败必清 `.tmp`。 */
export function atomicWriteFile(filePath: string, content: string, mode = 0o600): void {
  const absTarget = resolve(filePath)
  const parent = dirname(absTarget)
  mkdirSync(parent, { recursive: true })
  assertSafeAtomicTarget(absTarget)
  const tmpPath = join(parent, `.${basename(absTarget)}.${String(process.pid)}.${randomUUID().slice(0, 8)}.tmp`)
  let fd: number | undefined
  try {
    fd = openSync(tmpPath, 'wx', mode)
    writeFileSync(fd, content, 'utf8')
    fsyncSync(fd)
    closeSync(fd)
    fd = undefined
    renameSync(tmpPath, absTarget)
  } catch (error) {
    if (fd !== undefined) {
      try { closeSync(fd) } catch { /* @silent-catch: cleanup must not mask primary write error */ }
    }
    try { rmSync(tmpPath, { force: true }) } catch { /* @silent-catch: best-effort temp cleanup */ }
    throw error
  }
}

/** 原子写入格式化 JSON 文件（带尾换行）。 */
export function atomicWriteJson(filePath: string, data: unknown, mode = 0o600): void {
  atomicWriteFile(filePath, `${JSON.stringify(data, null, 2)}\n`, mode)
}
