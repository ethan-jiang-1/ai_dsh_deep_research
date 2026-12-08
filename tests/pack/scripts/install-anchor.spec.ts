// install-anchor 解析件 — preflight/scaffold 必须从“实际运行的 DSH 安装”解析 peer/版本，
// 不能从 profile 目录向上走（那会走进用户 home，或测试仓的 node_modules）。
// 反证：漏掉 PATH 推断、把任意包当 DSH、或从 profile 解析 → 本文件红。
import { test, onTestFinished } from 'vitest'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  findAnchorFromExecutable,
  findDshExecutable,
  inferInstallAnchor,
  readAnchorVersion,
  resolveRowPeers,
} from '../../../packages/deep-research-pack/src/doctor/install-anchor.ts'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-install-anchor-'))
  onTestFinished(() =>{  rmSync(root, { recursive: true, force: true }) })
  return root
}

function writeManifest(dir: string, manifest: Record<string, unknown>) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
}

function fakeAnchor(root: string, version = '0.2.1-rc.3') {
  const app = join(root, 'node_modules', '@deepseek-ai', 'dsh')
  writeManifest(app, { name: '@deepseek-ai/dsh', version, bin: { dsh: 'lib/bin.js' } })
  mkdirSync(join(app, 'lib'), { recursive: true })
  writeFileSync(join(app, 'lib', 'bin.js'), '#!/usr/bin/env node\n')
  return app
}

test('findAnchorFromExecutable：沿真实路径向上找到 @deepseek-ai/dsh', () => {
  const root = fixture()
  const app = fakeAnchor(root)
  const bin = join(root, 'bin', 'dsh')
  mkdirSync(join(root, 'bin'), { recursive: true })
  symlinkSync(join(app, 'lib', 'bin.js'), bin)
  assert.equal(findAnchorFromExecutable(bin), realpathSync(join(app, 'package.json')))
})

test('findAnchorFromExecutable：不把别的包误认成 DSH', () => {
  const root = fixture()
  const other = join(root, 'node_modules', '@deepseek-ai', 'dsh-tool-web')
  writeManifest(other, { name: '@deepseek-ai/dsh-tool-web', version: '0.2.1-rc.3' })
  writeFileSync(join(other, 'index.js'), 'export {}\n')
  assert.equal(findAnchorFromExecutable(join(other, 'index.js')), null)
})

test('findDshExecutable：按 PATH 顺序找可执行 dsh；空 PATH 返回 null', () => {
  const root = fixture()
  const one = join(root, 'one')
  const two = join(root, 'two')
  mkdirSync(one, { recursive: true })
  mkdirSync(two, { recursive: true })
  writeFileSync(join(two, 'dsh'), '#!/bin/sh\n')
  chmodSync(join(two, 'dsh'), 0o755)
  assert.equal(findDshExecutable({ pathEnv: `${one}:${two}`, platform: 'linux' }), join(two, 'dsh'))
  assert.equal(findDshExecutable({ pathEnv: '', platform: 'linux' }), null)
  assert.equal(findDshExecutable({ pathEnv: one, platform: 'linux' }), null)
})

test('inferInstallAnchor：显式目录 / 文件 / 环境变量优先；不合法时给出可读错误', () => {
  const root = fixture()
  const app = fakeAnchor(root)
  assert.equal(inferInstallAnchor({ explicit: app })?.path, join(app, 'package.json'))
  assert.equal(inferInstallAnchor({ explicit: join(app, 'package.json') })?.path, join(app, 'package.json'))
  assert.equal(inferInstallAnchor({ explicit: app, env: {} })?.source, 'explicit')
  assert.equal(inferInstallAnchor({ env: { DSH_INSTALL_ANCHOR: app } })?.source, 'env')
  assert.throws(
    () => inferInstallAnchor({ explicit: root }),
    /install anchor.*package\.json|@deepseek-ai\/dsh/i,
    '目录里没有 DSH 安装清单时必须 fail-loud，而不是随便取一个 package.json',
  )
})

test('resolveRowPeers：从 anchor 解析行依赖；缺件进 missing', () => {
  const root = fixture()
  const app = fakeAnchor(root)
  for (const name of ['@deepseek-ai/dsh-tool-web', '@deepseek-ai/dsh-tool-present']) {
    const dir = join(app, 'node_modules', name)
    writeManifest(dir, { name, version: '0.2.1-rc.3' })
    writeFileSync(join(dir, 'index.js'), 'export {}\n')
  }
  const result = resolveRowPeers(join(app, 'package.json'), [
    '@deepseek-ai/dsh-tool-web',
    '@deepseek-ai/dsh-tool-present',
    '@deepseek-ai/dsh-missing',
  ])
  assert.deepEqual(result.missing, ['@deepseek-ai/dsh-missing'])
  assert.ok(result.resolved.includes('@deepseek-ai/dsh-tool-web'))
})

test('readAnchorVersion：读安装清单版本；坏清单返回 null', () => {
  const root = fixture()
  const app = fakeAnchor(root, '0.2.1-rc.2')
  assert.equal(readAnchorVersion(join(app, 'package.json')), '0.2.1-rc.2')
  const broken = join(root, 'broken', 'package.json')
  mkdirSync(join(root, 'broken'), { recursive: true })
  writeFileSync(broken, '{ not json')
  assert.equal(readAnchorVersion(broken), null)
})

// 负例留证 2026-12-05：BUG-638——doctor 第 2b 步 --dump-config 只按 PATH 找 dsh，忽略显式 --install-anchor。
// 红配方：去掉 findDshExecutableForAnchor 或只用 PATH → 本例红。
test('BUG-638 findDshExecutableForAnchor：显式 anchor/node_modules/.bin/dsh 优先于全局 PATH', async () => {
  const mod = await import('../../../packages/deep-research-pack/src/doctor/install-anchor.ts')
  assert.equal(typeof mod.findDshExecutableForAnchor, 'function', 'install-anchor 须导出 findDshExecutableForAnchor')
  const root = fixture()
  const anchorDir = join(root, 'anchor')
  const anchorBinDir = join(anchorDir, 'node_modules', '.bin')
  const pathBinDir = join(root, 'global-bin')
  mkdirSync(anchorBinDir, { recursive: true })
  mkdirSync(pathBinDir, { recursive: true })
  writeManifest(anchorDir, { name: '@deepseek-ai/dsh', version: '0.2.1-rc.5' })
  const anchorBin = join(anchorBinDir, 'dsh')
  const pathBin = join(pathBinDir, 'dsh')
  writeFileSync(anchorBin, '#!/bin/sh\nexit 1\n')
  writeFileSync(pathBin, '#!/bin/sh\nexit 0\n')
  chmodSync(anchorBin, 0o755)
  chmodSync(pathBin, 0o755)

  const resolvedWithEmptyPath = mod.findDshExecutableForAnchor({
    anchorPath: join(anchorDir, 'package.json'),
    anchorManifest: { name: '@deepseek-ai/dsh', version: '0.2.1-rc.5' },
    pathEnv: '',
    platform: 'linux',
  })
  assert.equal(resolvedWithEmptyPath, anchorBin, '空 PATH 时必须找到 anchor/node_modules/.bin/dsh')

  const resolvedPreferAnchor = mod.findDshExecutableForAnchor({
    anchorPath: join(anchorDir, 'package.json'),
    anchorManifest: { name: '@deepseek-ai/dsh', version: '0.2.1-rc.5' },
    pathEnv: pathBinDir,
    platform: 'linux',
  })
  assert.equal(resolvedPreferAnchor, anchorBin, '即使 PATH 上有全局 dsh，显式 anchor 自带可执行文件必须优先')
})

// 负例留证 2026-12-07：源码接手时传 --install-anchor vendor/dsh 曾因根 package.json 非 @deepseek-ai/dsh 报错。
// 红配方：删除 explicitAnchor 的 apps/cli/package.json 探测分支 → 本例红。
test('inferInstallAnchor：源码 monorepo 根目录自动识别 apps/cli/package.json，非 DSH 根目录仍 fail-loud', () => {
  const root = fixture()
  const repo = join(root, 'dsh-repo')
  writeManifest(repo, { name: 'deepseek-harness', private: true })
  writeManifest(join(repo, 'apps', 'cli'), { name: '@deepseek-ai/dsh', version: '0.2.2-rc.5' })
  const resolved = inferInstallAnchor({ explicit: repo })
  assert.equal(resolved?.path, join(repo, 'apps', 'cli', 'package.json'))
  assert.equal(resolved?.version, '0.2.2-rc.5')
  assert.equal(resolved?.source, 'explicit')

  const otherRepo = join(root, 'unrelated-repo')
  writeManifest(otherRepo, { name: 'unrelated', private: true })
  assert.throws(() => inferInstallAnchor({ explicit: otherRepo }), /@deepseek-ai\/dsh/)
})
