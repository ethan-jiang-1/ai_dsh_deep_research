/**
 * safe-write.ts — bundle 内生成物的唯一安全写/读接缝（run 门禁与 run-accept 共用）。
 *
 * 为什么存在：bundle 是模型可写的数据区；`audit.md`/`node-gate.md`/`acceptance.md` 等派生件
 * 若被替换成 symlink，直接 `writeFileSync` 会跟随链接覆写工作区外文件（2026-12-14 实证）。
 * 本接缝的判据：目标必须是 root 内的普通文件（或缺席），父目录 realpath 必须在 root 内；
 * 写入用同目录 temp + rename（rename 替换链接本身，不跟随目标），失败清理 temp。
 */
import {
  closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

export class SafeWriteError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SafeWriteError'
  }
}

function assertUnderRoot(target: string, root: string): void {
  const parent = realpathSync(dirname(target))
  const rootReal = realpathSync(root)
  const rel = relative(rootReal, parent)
  if (rel === '' ) return
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new SafeWriteError(`目标父目录解析到 root 外：${target}`)
  }
}

function assertSafeFileOnly(target: string): void {
  let stat
  try { stat = lstatSync(target) } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  if (stat.isSymbolicLink()) throw new SafeWriteError(`目标是 symlink，拒绝读写：${target}`)
  if (!stat.isFile()) throw new SafeWriteError(`目标不是普通文件，拒绝读写：${target}`)
  if (stat.nlink > 1) throw new SafeWriteError(`目标是 hardlink（nlink=${stat.nlink}），拒绝读写：${target}`)
}

function assertSafeTarget(target: string, root: string): void {
  assertUnderRoot(target, root)
  assertSafeFileOnly(target)
}

/** 原子写文本到普通文件（`openSync('wx')` + `fsync` + `rename`；拒绝 symlink/目录/hardlink，失败清理 temp）。 */
export function atomicWriteFile(target: string, text: string, options: { readonly mode?: number } = {}): void {
  const absTarget = resolve(target)
  const parent = dirname(absTarget)
  mkdirSync(parent, { recursive: true })
  assertSafeFileOnly(absTarget)
  const temp = join(parent, `.${basename(absTarget)}.safe-${String(process.pid)}-${randomUUID()}`)
  let fd: number | undefined
  try {
    fd = openSync(temp, 'wx', options.mode ?? 0o600)
    writeFileSync(fd, text, 'utf8')
    fsyncSync(fd)
    closeSync(fd)
    fd = undefined
    renameSync(temp, absTarget)
  } catch (error) {
    if (fd !== undefined) try { closeSync(fd) } catch { /* @silent-catch: cleanup must not mask primary error */ }
    try { rmSync(temp, { force: true }) } catch { /* @silent-catch: best-effort cleanup */ }
    throw error
  }
}

/** 安全写文本到 root 内的普通文件（目标可缺席；symlink/目录/hardlink 一律拒绝）。 */
export function safeWriteFile(root: string, target: string, text: string): void {
  const absTarget = resolve(target)
  assertSafeTarget(absTarget, root)
  atomicWriteFile(absTarget, text)
}

/** 安全读 root 内的普通文件（symlink/目录/hardlink 一律拒绝）。 */
export function safeReadText(root: string, target: string): string {
  const absTarget = resolve(target)
  assertSafeTarget(absTarget, root)
  return readFileSync(absTarget, 'utf8')
}
