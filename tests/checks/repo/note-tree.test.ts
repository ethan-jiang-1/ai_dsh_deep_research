// note-tree 回归 — Agent Note 树形闭集的 keyless 断言；判据核心 = checks/lib/repo/note-tree.ts
// （对齐 vendor/dsh/scripts/agent-note-tree.ts 的结构合同）。
//
// 覆盖边界（每个被纳入/排除的形态各一条）：合法四层树被接受；未知 lifecycle、未知 class、
// 生命周期根下的裸 Note（漏 class 层）、class 层下的第四层、坏文件名、notes/INDEX.md、
// 缺席生命周期，全部判红。负例即本测试的反证记录（先红后绿）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NOTE_ARCHIVE, NOTE_CLASSES, NOTE_LIFECYCLES, walkNoteTree } from '../../../checks/lib/repo/note-tree.ts'

const NOTE = '# Agent Note: x\n\nStatus: implemented\n'
const LIFECYCLES = [...NOTE_LIFECYCLES, NOTE_ARCHIVE]

/** 建一棵最小合法树：每个生命周期 × 每类各一篇。 */
function validTree(root: string): void {
  for (const lifecycle of LIFECYCLES) {
    mkdirSync(join(root, lifecycle), { recursive: true })
    writeFileSync(join(root, lifecycle, 'README.md'), '# charter\n')
    for (const cls of NOTE_CLASSES) {
      mkdirSync(join(root, lifecycle, cls), { recursive: true })
      writeFileSync(join(root, lifecycle, cls, '2026-01-01-sample.md'), NOTE)
    }
  }
}

const withTree = <T>(fn: (root: string) => T): T => {
  const root = mkdtempSync(join(tmpdir(), 'note-tree-'))
  try { return fn(root) } finally { rmSync(root, { recursive: true, force: true }) }
}

const firstError = (errors: string[]): string => {
  const first = errors[0]
  assert.ok(first !== undefined)
  return first
}

test('合法树：四个生命周期 × 六类全部被索引，零 error', () =>{  withTree((root: string) => {
  validTree(root)
  const { notes, errors } = walkNoteTree(root)
  assert.deepEqual(errors, [])
  assert.equal(notes.length, LIFECYCLES.length * NOTE_CLASSES.length)
  const sample = notes.find(n => n.lifecycle === 'implemented' && n.cls === 'process')
  assert.equal(sample?.rel, 'notes/implemented/process/2026-01-01-sample.md')
  assert.equal(sample?.date, '2026-01-01')
}) })

test('未知 lifecycle 目录判红（目录里的 Note 会被 walk 静默跳过）', () =>{  withTree((root: string) => {
  validTree(root)
  mkdirSync(join(root, 'research'))
  writeFileSync(join(root, 'research', 'x.md'), NOTE)
  const { errors } = walkNoteTree(root)
  assert.equal(errors.length, 1)
  assert.match(firstError(errors), /未知生命周期目录/)
}) })

test('未知 class 目录判红（class 是闭集，加类是显式动作）', () =>{  withTree((root: string) => {
  validTree(root)
  mkdirSync(join(root, 'implemented', 'refactor'))
  writeFileSync(join(root, 'implemented', 'refactor', '2026-01-01-x.md'), NOTE)
  const { errors } = walkNoteTree(root)
  assert.equal(errors.length, 1)
  assert.match(firstError(errors), /未知 class 目录/)
}) })

test('生命周期根下的裸 Note 判红（漏 class 层不是可绕过的一层）', () =>{  withTree((root: string) => {
  validTree(root)
  writeFileSync(join(root, 'implemented', '2026-01-01-flat.md'), NOTE)
  const { errors } = walkNoteTree(root)
  assert.equal(errors.length, 1)
  assert.match(firstError(errors), /必须住 notes\/implemented\/<class>\//)
}) })

test('class 层下的第四层判红', () =>{  withTree((root: string) => {
  validTree(root)
  mkdirSync(join(root, 'implemented', 'process', 'sub'))
  writeFileSync(join(root, 'implemented', 'process', 'sub', '2026-01-01-x.md'), NOTE)
  const { errors } = walkNoteTree(root)
  assert.equal(errors.length, 1)
  assert.match(firstError(errors), /禁止第四层/)
}) })

test('文件名缺日期前缀判红', () =>{  withTree((root: string) => {
  validTree(root)
  writeFileSync(join(root, 'implemented', 'process', 'notadate.md'), NOTE)
  const { errors } = walkNoteTree(root)
  assert.equal(errors.length, 1)
  assert.match(firstError(errors), /文件名须为 yyyy-mm-dd-topic\.md/)
}) })

test('notes/INDEX.md 判红（集中索引被禁止）', () =>{  withTree((root: string) => {
  validTree(root)
  writeFileSync(join(root, 'INDEX.md'), '# index\n')
  const { errors } = walkNoteTree(root)
  assert.equal(errors.length, 1)
  assert.match(firstError(errors), /禁止集中索引/)
}) })

test('生命周期目录缺席判红（四层必须同时在场，空层合法）', () =>{  withTree((root: string) => {
  validTree(root)
  rmSync(join(root, 'rejected'), { recursive: true })
  const { errors } = walkNoteTree(root)
  assert.equal(errors.length, 1)
  assert.match(firstError(errors), /生命周期目录缺席/)
}) })

test('notes/ 缺席 fail-loud（防空语料）', () =>{  withTree((root: string) => {
  const { notes, errors } = walkNoteTree(join(root, 'missing'))
  assert.deepEqual(notes, [])
  assert.equal(errors.length, 1)
  assert.match(firstError(errors), /失去扫描面/)
}) })

// 负例留证 2026-12-25：BUG-1234 — symlink 的 Note class 目录必须报错，不得静默跳过。
test('BUG-1234: a symlinked Note class directory is reported, not silently skipped', () => {
  const root = mkdtempSync(join(tmpdir(), 'r8w6-notes-'))
  try {
    const notes = join(root, 'notes')
    for (const lifecycle of ['proposed', 'implemented', 'rejected', 'archived']) mkdirSync(join(notes, lifecycle), { recursive: true })
    mkdirSync(join(notes, 'implemented', 'bug-fix'), { recursive: true })
    writeFileSync(join(notes, 'implemented', 'bug-fix', '2026-01-01-normal.md'), '# Note\n')
    const outside = join(root, 'outside'); mkdirSync(outside)
    writeFileSync(join(outside, '2026-01-01-hidden.md'), '# Hidden\n')
    symlinkSync(outside, join(notes, 'implemented', 'feature'), 'dir')
    const result = walkNoteTree(notes)
    assert.equal(result.errors.some(e => e.includes('symlink')), true)
    assert.equal(result.notes.some(n => n.rel.includes('hidden')), false)
    assert.equal(result.notes.some(n => n.rel.includes('normal')), true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
