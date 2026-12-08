#!/usr/bin/env node
// Keyless real-Loader composition smoke for Method Library Host tool writes.
//
// 前置：vendor 树的 **native system 产物**（vendor-build.sh ⑨ 提供；nightly deploy job
// 经缓存 v2 携带，CI 已在跑）。
import assert from 'node:assert/strict'
import { mkdir, lstat, symlink } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const DRIVER = join(ROOT, 'tests/fixtures/method-library-tool/driver.ts')
const PATCH = join(ROOT, 'tests/fixtures/method-library-tool/cordis.patch.yml')
const packDirectory = resolve(ROOT, 'packages/deep-research-pack')
const { stdout, stderr } = await runLoaderSmoke({
  label: 'method-library-tool',
  tempDirPrefix: 'method-library-tool.e2e-',
  binScript: DRIVER,
  libBinScript: DRIVER,
  configPath: PATCH,
  binArgs: [PATCH],
  mode: 'src',
  sourceImport: 'tsx/esm',
  tsconfigPath: join(ROOT, 'tsconfig.json'),
  processTimeoutMs: 60_000,
  prepare: async (cwd) => {
    const profileModules = join(cwd, '.dsh', 'profiles', 'headless', 'node_modules')
    const linkPath = join(profileModules, 'dsh-deep-research-pack')
    await mkdir(profileModules, { recursive: true })
    try {
      await lstat(linkPath)
      throw new Error(`unexpected package link already exists in isolated profile: ${linkPath}`)
    } catch (cause) {
      if (cause instanceof Error && 'code' in cause && cause.code !== 'ENOENT') throw cause
      if (cause instanceof Error && !('code' in cause)) throw cause
    }
    await symlink(packDirectory, linkPath, 'dir')
  },
})
assert.equal(stderr, '', `method-library-tool smoke wrote stderr: ${stderr}`)
const lines = stdout.trim().split('\n')
const parsed: unknown = JSON.parse(lines.at(-1) ?? 'null')
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
/** 逐层字段读（未类型化 JSON：非对象 → undefined；断言面把缺字段判红，不猜）。 */
const fieldOf = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)
/** 数字字段读：非数字 → 断言红，返回收窄后的 number。 */
const numberAt = (value: unknown, key: string): number => {
  const field = fieldOf(value, key)
  if (typeof field !== 'number') assert.fail(`${key} must be a number (got ${typeof field})`)
  return field
}
const result = (key: string): unknown => fieldOf(parsed, key)
assert.equal(result('type'), 'method-library-tool.e2e')
const checks = result('checks')
assert.ok(typeof checks === 'number' && Number.isInteger(checks) && checks >= 10)
const schemaEstimate = result('methodToolSchemaTokenEstimate')
const firstTurnEstimate = result('firstTurnInputTokenEstimate')
assert.equal(typeof fieldOf(schemaEstimate, 'before'), 'number')
assert.equal(typeof fieldOf(schemaEstimate, 'after'), 'number')
assert.ok(numberAt(schemaEstimate, 'delta') > 0, 'method-tool schema token estimate did not increase for the new operation contract')
assert.ok(numberAt(firstTurnEstimate, 'after') > numberAt(firstTurnEstimate, 'before'), 'first-turn input estimate omitted the changed tool schema')
assert.equal(numberAt(firstTurnEstimate, 'delta'), numberAt(schemaEstimate, 'delta'), 'first-turn estimate and tool-schema delta disagree')
process.stdout.write(`PASS method-library-tool: registered tool, durable owner command, workspace effects; first-turn estimate +${numberAt(firstTurnEstimate, 'delta')} tokens (${numberAt(firstTurnEstimate, 'after')} total)\n`)
