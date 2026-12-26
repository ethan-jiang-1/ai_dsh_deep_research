// 负例留证 2026-12-14：2026-12-14 复盘——run 门禁报告写入跟随 bundle 内 symlink，覆写工作区外文件。
// 红配方：把 safeWriteFile 的 symlink 拒绝/父目录 root 校验删掉 → symlink 目标被覆写 / outside 写入成功。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { linkSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SafeWriteError, atomicWriteFile, safeReadText, safeWriteFile } from '../../../checks/lib/shared/safe-write.ts'

const make = () => {
  const base = mkdtempSync(join(tmpdir(), 'safe-write-'))
  const root = join(base, 'bundle')
  mkdirSync(root, { recursive: true })
  const outside = join(base, 'outside.txt')
  writeFileSync(outside, 'ORIGINAL\n')
  return { base, root, outside, cleanup: () => { rmSync(base, { recursive: true, force: true }) } }
}

test('safeWriteFile：普通文件可写；symlink/悬空 symlink/目录/hardlink 一律拒绝且外部不变', () => {
  const { root, outside, cleanup } = make()
  try {
    safeWriteFile(root, join(root, 'audit.md'), 'AUDIT\n')
    assert.equal(readFileSync(join(root, 'audit.md'), 'utf8'), 'AUDIT\n')
    symlinkSync(outside, join(root, 'audit-link.md'))
    assert.throws(() => { safeWriteFile(root, join(root, 'audit-link.md'), 'TAMPER\n') }, SafeWriteError)
    assert.equal(readFileSync(outside, 'utf8'), 'ORIGINAL\n')
    symlinkSync(join(root, 'missing-target.md'), join(root, 'dangling.md'))
    assert.throws(() => { safeWriteFile(root, join(root, 'dangling.md'), 'TAMPER\n') }, SafeWriteError)
    mkdirSync(join(root, 'dir.md'))
    assert.throws(() => { safeWriteFile(root, join(root, 'dir.md'), 'TAMPER\n') }, SafeWriteError)
    linkSync(outside, join(root, 'hard.md'))
    assert.throws(() => { safeWriteFile(root, join(root, 'hard.md'), 'TAMPER\n') }, SafeWriteError)
    assert.equal(readFileSync(outside, 'utf8'), 'ORIGINAL\n')
  } finally { cleanup() }
})

test('safeWriteFile：父目录 symlink 指向 root 外时拒绝（root 归属校验）', () => {
  const { base, root, cleanup } = make()
  try {
    const outsideDir = join(base, 'outside-dir')
    mkdirSync(outsideDir)
    symlinkSync(outsideDir, join(root, 'alias-dir'))
    assert.throws(() => { safeWriteFile(root, join(root, 'alias-dir', 'audit.md'), 'X') }, SafeWriteError)
  } finally { cleanup() }
})

test('safeReadText：symlink 不读穿；普通文件正常读', () => {
  const { root, outside, cleanup } = make()
  try {
    writeFileSync(join(root, 'ok.md'), 'OK\n')
    assert.equal(safeReadText(root, join(root, 'ok.md')), 'OK\n')
    symlinkSync(outside, join(root, 'link.md'))
    assert.throws(() => { safeReadText(root, join(root, 'link.md')) }, SafeWriteError)
  } finally { cleanup() }
})

test('C4.3 atomicWriteFile：原子写普通文件、拒 symlink/目录/hardlink 且失败零临时文件残留', () => {
  const { root, outside, cleanup } = make()
  try {
    const okPath = join(root, 'nested', 'cache.json')
    atomicWriteFile(okPath, '{"ok":true}\n', { mode: 0o644 })
    assert.equal(readFileSync(okPath, 'utf8'), '{"ok":true}\n')

    const sym = join(root, 'sym.json')
    symlinkSync(outside, sym)
    assert.throws(() => { atomicWriteFile(sym, 'BAD') }, SafeWriteError)
    assert.equal(readFileSync(outside, 'utf8'), 'ORIGINAL\n')

    const hard = join(root, 'hard-atomic.json')
    linkSync(outside, hard)
    assert.throws(() => { atomicWriteFile(hard, 'BAD') }, SafeWriteError)

    const leftovers = readdirSync(root).filter(n => n.includes('.safe-'))
    assert.deepEqual(leftovers, [], 'atomicWriteFile 失败后不得残留 .safe-* 临时文件')
  } finally { cleanup() }
})
