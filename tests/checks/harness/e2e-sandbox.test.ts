// e2e-sandbox 契约：目录名/清理判据的纯函数、环境复制与退出策略的最小边界。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createE2ESandbox,
  e2eSandboxDirName,
  shouldRemoveSandboxOnExit,
} from '../../../checks/lib/harness/e2e-sandbox.ts'

function sourceHomeOf(root: string): string {
  const home = join(root, 'source-home')
  mkdirSync(join(home, 'profiles', 'deep-research', 'nested'), { recursive: true })
  writeFileSync(join(home, '.credentials.yaml'), 'refs:\n  TEST_PROVIDER_REF: fixture-value\n')
  writeFileSync(join(home, 'profiles', 'deep-research', 'nested', 'file.txt'), 'from-source\n')
  symlinkSync('nested/file.txt', join(home, 'profiles', 'deep-research', 'linked.txt'))
  symlinkSync('nested', join(home, 'profiles', 'deep-research', 'linked-dir'))
  return home
}

test('e2eSandboxDirName 固定 e2e- 前缀；非法 label/pid/now fail-loud', () => {
  assert.equal(e2eSandboxDirName({ label: 'l4-lite', pid: 42, now: 123 }), 'e2e-l4-lite-42-3f')
  assert.throws(() => e2eSandboxDirName({ label: 'Bad Label', pid: 1, now: 0 }), /label 必须匹配/)
  assert.throws(() => e2eSandboxDirName({ label: 'ok', pid: 0, now: 0 }), /pid 必须是正整数/)
  assert.throws(() => e2eSandboxDirName({ label: 'ok', pid: 1, now: Number.NaN }), /now 必须是非负有限数/)
})

test('shouldRemoveSandboxOnExit：只有成功退出且未 keep 才删；信号/失败保留', () => {
  assert.equal(shouldRemoveSandboxOnExit({ code: 0, keep: false }), true)
  assert.equal(shouldRemoveSandboxOnExit({ code: 0, keep: true }), false)
  assert.equal(shouldRemoveSandboxOnExit({ code: 1, keep: false }), false)
  assert.equal(shouldRemoveSandboxOnExit({ code: 2, keep: false }), false)
  assert.equal(shouldRemoveSandboxOnExit({ code: null, keep: false }), false)
})

test('createE2ESandbox：只读复制凭据/profile，owner.json 在位；cleanup 幂等删除', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-e2e-sandbox-'))
  try {
    const sourceHome = sourceHomeOf(root)
    const sandbox = createE2ESandbox({
      root,
      label: 'unit',
      sourceHome,
      profiles: ['deep-research'],
      now: 123,
      pid: 4242,
      argv: [],
      env: {},
    })
    assert.equal(sandbox.dir, join(root, 'runtime', 'smoke-workspace', 'e2e-unit-4242-3f'))
    assert.equal(sandbox.relativeDir, 'runtime/smoke-workspace/e2e-unit-4242-3f')
    assert.equal(sandbox.home, join(sandbox.dir, 'home'))
    assert.equal(sandbox.workspace, join(sandbox.dir, 'workspace'))
    assert.equal(readFileSync(join(sandbox.home, '.credentials.yaml'), 'utf8'), 'refs:\n  TEST_PROVIDER_REF: fixture-value\n')
    assert.equal(readFileSync(join(sandbox.home, 'profiles', 'deep-research', 'nested', 'file.txt'), 'utf8'), 'from-source\n')
    assert.equal(lstatSync(join(sandbox.home, 'profiles', 'deep-research', 'linked.txt')).isSymbolicLink(), false, 'profile symlink 解引用为实体文件（runtime-clean 可删）')
    assert.equal(readFileSync(join(sandbox.home, 'profiles', 'deep-research', 'linked.txt'), 'utf8'), 'from-source\n')
    assert.equal(lstatSync(join(sandbox.home, 'profiles', 'deep-research', 'linked-dir')).isSymbolicLink(), false, '目录 symlink 也物化')
    assert.equal(readFileSync(join(sandbox.home, 'profiles', 'deep-research', 'linked-dir', 'file.txt'), 'utf8'), 'from-source\n')
    assert.equal(readFileSync(join(sourceHome, 'profiles', 'deep-research', 'nested', 'file.txt'), 'utf8'), 'from-source\n', '源文件只读不动')
    const owner: unknown = JSON.parse(readFileSync(join(sandbox.dir, 'owner.json'), 'utf8'))
    assert.ok(owner !== null && typeof owner === 'object' && !Array.isArray(owner))
    assert.equal(Object.getOwnPropertyDescriptor(owner, 'kind')?.value, 'e2e-sandbox')
    assert.equal(Object.getOwnPropertyDescriptor(owner, 'label')?.value, 'unit')
    assert.equal(Object.getOwnPropertyDescriptor(owner, 'pid')?.value, 4242)
    sandbox.cleanup()
    assert.equal(existsSync(sandbox.dir), false)
    sandbox.cleanup()
    assert.equal(existsSync(sandbox.dir), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createE2ESandbox：源 home 缺凭据/profile 显式抛错并回滚半成品目录', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-e2e-sandbox-'))
  try {
    const emptySource = join(root, 'empty-source')
    mkdirSync(emptySource, { recursive: true })
    assert.throws(
      () => createE2ESandbox({ root, label: 'missing-cred', sourceHome: emptySource, now: 1, pid: 7, argv: [], env: {} }),
      /缺凭据/,
    )
    const noProfile = sourceHomeOf(join(root, 'second'))
    assert.throws(
      () => createE2ESandbox({ root, label: 'missing-profile', sourceHome: noProfile, profiles: ['missing'], now: 2, pid: 8, argv: [], env: {} }),
      /缺 profile missing/,
    )
    const base = join(root, 'runtime', 'smoke-workspace')
    const leftover = existsSync(base)
      ? readdirSync(base, { withFileTypes: true }).filter(ent => ent.isDirectory() && ent.name.startsWith('e2e-'))
      : []
    assert.deepEqual(leftover, [], '抛错后不留下半成品沙箱')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createE2ESandbox：credentials=false 不复制凭据（keyless 档可复用）', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-e2e-sandbox-'))
  try {
    const sourceHome = sourceHomeOf(root)
    const sandbox = createE2ESandbox({
      root,
      label: 'keyless',
      sourceHome,
      credentials: false,
      now: 10,
      pid: 11,
      argv: [],
      env: {},
    })
    assert.equal(readdirSync(sandbox.home).includes('.credentials.yaml'), false)
    sandbox.cleanup()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
