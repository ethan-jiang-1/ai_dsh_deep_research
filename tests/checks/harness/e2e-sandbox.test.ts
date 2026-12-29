// e2e-sandbox 契约：目录名/清理判据的纯函数、环境复制与退出策略的最小边界。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import {
  createE2ESandbox,
  e2eNeutralWorkspaceName,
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

test('createE2ESandbox：neutralWorkspace=true 将 workspace 脱离仓根建在 work-<8hex>，零考场词且双清理与失败回滚', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-e2e-sandbox-'))
  const neutralBase = mkdtempSync(join(tmpdir(), 'dsh-neutral-base-'))
  try {
    const sourceHome = sourceHomeOf(root)
    const name = e2eNeutralWorkspaceName({ label: 'discipline-probe', pid: 42, now: 999 })
    assert.match(name, /^work-[0-9a-f]{8}$/)

    const sandbox = createE2ESandbox({
      root,
      label: 'discipline-probe',
      sourceHome,
      neutralWorkspace: true,
      neutralWorkspaceBaseDir: neutralBase,
      now: 999,
      pid: 42,
      argv: [],
      env: {},
    })
    assert.equal(sandbox.dir, join(root, 'runtime', 'smoke-workspace', 'e2e-discipline-probe-42-rr'))
    assert.equal(sandbox.workspace, join(realpathSync(neutralBase), name))
    assert.equal(sandbox.workspace.startsWith(root), false, 'neutralWorkspace 必须物理脱离仓根')
    assert.doesNotMatch(basename(sandbox.workspace), /smoke|e2e|probe|eval|test|judge|trial/i)
    assert.equal(existsSync(sandbox.workspace), true)
    const owner: unknown = JSON.parse(readFileSync(join(sandbox.dir, 'owner.json'), 'utf8'))
    assert.equal(Object.getOwnPropertyDescriptor(owner, 'workspaceDir')?.value, sandbox.workspace)

    sandbox.cleanup()
    assert.equal(existsSync(sandbox.dir), false, 'cleanup 删 dir')
    assert.equal(existsSync(sandbox.workspace), false, 'cleanup 同步删 neutralWorkspace')

    // 构造失败回滚：dir 与 neutralWorkspace 双清理，不留孤儿
    const emptySource = join(root, 'empty-source')
    mkdirSync(emptySource, { recursive: true })
    assert.throws(
      () => createE2ESandbox({
        root,
        label: 'fail-neutral',
        sourceHome: emptySource,
        neutralWorkspace: true,
        neutralWorkspaceBaseDir: neutralBase,
        now: 1000,
        pid: 43,
        argv: [],
        env: {},
      }),
      /缺凭据/,
    )
    assert.deepEqual(readdirSync(neutralBase), [], '构造失败后 neutralWorkspace 必须回滚删除')
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(neutralBase, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1192 — createE2ESandbox 拒收指向 sourceHome 外部的 symlink。
test('BUG-1192: createE2ESandbox refuses symlinks pointing outside sourceHome', () => {
  const base = mkdtempSync(join(tmpdir(), 'r7-sb-'))
  try {
    const srcHome = join(base, 'src')
    const sbRoot = join(base, 'out')
    mkdirSync(join(srcHome, 'profiles', 'p'), { recursive: true })
    mkdirSync(sbRoot, { recursive: true })
    const secret = join(base, 'secret.txt')
    writeFileSync(secret, 'OUTSIDE_HOST_SECRET')
    symlinkSync(secret, join(srcHome, 'profiles', 'p', 'leak.txt'))
    assert.throws(
      () => createE2ESandbox({ root: sbRoot, label: 't', sourceHome: srcHome, profiles: ['p'], credentials: false }),
      /symlink|逃逸|越界|sourceHome/i,
    )
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
