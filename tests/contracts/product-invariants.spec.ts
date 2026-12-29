// product-invariants — D40 的产品不变量（keyless，静态面）。
//
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8')
const rawPkg: unknown = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
test('I1 安装形态：custom profile + DSH 原生安装，无 launcher/scaffold bin', () => {
  const manual = read('tools/release/product-manual.md')
  assert.match(manual, /dsh --profile deep-research --from-default-profile web/, '手册缺 DSH profile 初始化')
  assert.match(manual, /dsh plugin --profile deep-research add/, '手册缺 DSH 原生安装')
  assert.match(manual, /dsh --profile deep-research/, '手册缺原生启动')
  assert.match(read('README.md'), /_dist\/安装手册\.md/, '根 README 没有把安装步骤指向手册')
  const binObj = typeof rawPkg === 'object' && rawPkg !== null && 'bin' in rawPkg
    && typeof rawPkg.bin === 'object' && rawPkg.bin !== null
    ? rawPkg.bin
    : {}
  assert.deepEqual(Object.keys(binObj), ['dsh-deep-research-doctor'], 'bin 只允许安装形状诊断 doctor')
  assert.equal(existsSync(join(PACK, 'scripts', 'launch.mjs')), false, 'launcher 必须已删除')
  assert.equal(existsSync(join(PACK, 'scripts', 'scaffold.mjs')), false, 'scaffold 必须已删除')
  const patch = read('packages/deep-research-pack/cordis.patch.yml')
  assert.match(patch, /id: research-startup/, 'bundle patch 缺启动行')
  assert.match(patch, /id: research-content/, 'bundle patch 缺内容注入行')
  assert.equal(/research-workspace-boot/.test(patch), false, '旧 workspace-boot 行必须删除')
})
test('I2 启动期解决工作区：Host 读设置/登记；client 建/选会话', () => {
  const startup = read('packages/deep-research-pack/src/startup/index.ts')
    + read('packages/deep-research-pack/src/startup/boot.ts')
  assert.match(startup, /resolveStartupWorkspace/, '启动行未解析产品设置/env 工作区')
  assert.match(startup, /workspaceRegistry\.create|workspaceRegistry\?/, '启动行未登记 Workspace')
  const client = read('packages/deep-research-pack/src/client/index.ts')
    + read('packages/deep-research-pack/src/client/apply.ts')
    + read('packages/deep-research-pack/src/client/contract/workspace-boot.ts')
  assert.match(client, /startSession\(/, 'client 未建/选产品会话')
  assert.match(client, /ensureProductWorkspace/, 'client 缺启动恢复')
  assert.match(read('docs/contracts/run-forms.md'), /--from-default-profile web/, '运行形态合同缺 DSH 安装路径')
})
