// 宿主兼容裁决 — 用 vendor 的真实决策函数证明 pack 的 engines.dsh 会被拒绝/放行，
// 而不只断言“字段在场”。反证：删 pack 的 engines.dsh 或改成另一个版本 → 本文件红。
// 边界：这是宿主决策函数的单元证据；安装命令的 exit/nothing-installed 由 vendor operations
// 负责，L2 只证安装形状。vendor 是 pinned 机制基线（submodule），不走网络。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluatePluginCompatibility } from '../../../vendor/dsh/packages/boot/app-boot/src/plugin-compatibility.ts'

interface PackManifest {
  readonly name: string
  readonly version: string
  readonly engines?: { readonly dsh?: string }
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const pkg = JSON.parse(readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'package.json'), 'utf8')) as PackManifest

test('宿主兼容：engines.dsh 范围内的 0.2.2-rc.5 至 0.2.2 放行', () => {
  for (const version of ['0.2.2-rc.5', '0.2.2-rc.6', '0.2.2']) {
    assert.equal(evaluatePluginCompatibility(pkg, {}, version), undefined, `${version} 应被范围放行`)
  }
})

test('宿主兼容：范围外版本被拒绝，且要求里点名 engines.dsh', () => {
  for (const version of ['0.2.0-rc.2', '0.2.1-rc.5', '0.2.1', '0.2.2-rc.4', '0.2.3-alpha.1', '0.2.3', '0.3.0', '0.3.0-rc.1']) {
    const denied = evaluatePluginCompatibility(pkg, {}, version)
    assert.ok(denied, `${version} 应被拒绝——engines.dsh 范围没有生效`)
    assert.deepEqual(denied.requirements, { 'engines.dsh': '>=0.2.2-rc.5 <=0.2.2' })
    assert.equal(denied.exempted, false)
    assert.equal(denied.name, pkg.name)
    assert.equal(denied.version, pkg.version)
  }
})
