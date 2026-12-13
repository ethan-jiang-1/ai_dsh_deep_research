#!/usr/bin/env node
// Keyless real-Loader composition smoke for Method Library Host tool writes.
//
// 前置：vendor 树的 **native system 产物**（vendor-build.sh ⑨ 提供；nightly deploy job
// 经缓存 v2 携带，CI 已在跑）。
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runPackLoaderSmoke } from './loader-smoke.support.ts'
import { fieldOf } from '../lib/shared/unknown-readers.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const DRIVER = join(ROOT, 'tests/fixtures/method-library-tool/driver.ts')
const PATCH = join(ROOT, 'tests/fixtures/method-library-tool/cordis.patch.yml')
// 装配正本 = checks/smoke/loader-smoke.support.ts（隔离 profile 链接本包 + src 模式启动）。
const { stdout, stderr } = await runPackLoaderSmoke({
  root: ROOT,
  label: 'method-library-tool',
  driver: DRIVER,
  patch: PATCH,
  processTimeoutMs: 60_000,
})
assert.equal(stderr, '', `method-library-tool smoke wrote stderr: ${stderr}`)
const lines = stdout.trim().split('\n')
const parsed: unknown = JSON.parse(lines.at(-1) ?? 'null')
/** 数字字段读：非数字 → 断言红，返回收窄后的 number。 */
const numberAt = (value: unknown, key: string): number => {
  const field = fieldOf(value, key)
  if (typeof field !== 'number') assert.fail(`${key} must be a number (got ${typeof field})`)
  return field
}
const result = (key: string): unknown => fieldOf(parsed, key)
assert.equal(result('type'), 'method-library-tool.e2e')
const checks = result('checks')
const leadChecks = result('leadChecks')
assert.ok(typeof checks === 'number' && Number.isInteger(checks) && checks >= 20, `expected >= 20 checks, got ${String(checks)}`)
assert.ok(typeof leadChecks === 'number' && Number.isInteger(leadChecks) && leadChecks >= 10, `expected >= 10 leadChecks, got ${String(leadChecks)}`)
const schemaEstimate = result('methodToolSchemaTokenEstimate')
const firstTurnEstimate = result('firstTurnInputTokenEstimate')
assert.equal(typeof fieldOf(schemaEstimate, 'before'), 'number')
assert.equal(typeof fieldOf(schemaEstimate, 'after'), 'number')
assert.ok(numberAt(schemaEstimate, 'delta') > 0, 'method-tool schema token estimate did not increase for the new operation contract')
assert.ok(numberAt(firstTurnEstimate, 'after') > numberAt(firstTurnEstimate, 'before'), 'first-turn input estimate omitted the changed tool schema')
assert.equal(numberAt(firstTurnEstimate, 'delta'), numberAt(schemaEstimate, 'delta'), 'first-turn estimate and tool-schema delta disagree')
process.stdout.write(`PASS method-library-tool: method-editor + lead (${String(leadChecks)} checks w/ R1 cd guard) & workspace effects; first-turn estimate +${numberAt(firstTurnEstimate, 'delta')} tokens (${numberAt(firstTurnEstimate, 'after')} total)\n`)
