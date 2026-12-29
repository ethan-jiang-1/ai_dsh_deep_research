#!/usr/bin/env node
// Keyless real-Loader composition smoke for Method Library Host tool writes.
//
// 前置：vendor 树的 **native system 产物**（vendor-build.sh ⑨ 提供；nightly deploy job
// 经缓存 v2 携带，CI 已在跑）。
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runPackLoaderSmoke } from './loader-smoke.support.ts'
import { fieldOf, isRecord } from '../lib/shared/unknown-readers.ts'
import { presetRoles } from '../lib/shared/roles.ts'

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
/** 字符串列表读：非字符串项 = null（fail-closed）。 */
const stringsOf = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) return null
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return null
    out.push(item)
  }
  return out
}
interface RolePricing { readonly role: string; readonly total: number; readonly toolTokens: number; readonly toolNames: readonly string[] }
const rolePricingOf = (value: unknown): RolePricing | null => {
  if (!isRecord(value)) return null
  const role = fieldOf(value, 'role')
  const total = fieldOf(value, 'total')
  const toolTokens = fieldOf(value, 'toolTokens')
  const toolNames = stringsOf(fieldOf(value, 'toolNames'))
  if (typeof role !== 'string' || typeof total !== 'number' || typeof toolTokens !== 'number' || toolNames === null) return null
  return { role, total, toolTokens, toolNames }
}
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
// 吸收原 model-experience.e2e：全 preset 首请求计价、manual 注入/排除与预算棘轮。
const modelExperience = result('modelExperience')
const pricingRaw = fieldOf(modelExperience, 'roles')
assert.ok(Array.isArray(pricingRaw), 'modelExperience.roles must be an array')
const pricingRows: readonly unknown[] = pricingRaw
const priced: RolePricing[] = []
for (const row of pricingRows) {
  const entry = rolePricingOf(row)
  assert.ok(entry !== null, `modelExperience.roles entry malformed: ${JSON.stringify(row)}`)
  priced.push(entry)
}
const expectedRoles = presetRoles(ROOT)
assert.equal(priced.length, expectedRoles.length, `expected all ${expectedRoles.length} presets priced, got ${priced.length}`)
assert.deepEqual(priced.map((entry) => entry.role).sort(), [...expectedRoles].sort(), 'priced roles must match presets/ roster')
for (const entry of priced) {
  assert.ok(Number.isInteger(entry.total) && entry.total > 0, `${entry.role}: first-request total must be a positive integer`)
  assert.ok(Number.isInteger(entry.toolTokens) && entry.toolTokens > 0, `${entry.role}: tool schema tokens must be positive`)
  assert.ok(entry.toolNames.length > 0, `${entry.role}: request carried no tools`)
  assert.equal(entry.toolNames.includes('working_directory'), false, `BUG-847：${entry.role} 请求头不得出现 0.3.0 已删工具 working_directory`)
  const cap = entry.role === 'lead' ? 12000 : entry.role === 'method-editor' ? 7500 : 10500
  assert.ok(entry.total <= cap, `${entry.role} first-request token 膨胀 (${entry.total} > ${cap})`)
}
const manualTokens = fieldOf(modelExperience, 'manualTokens')
const manualShare = fieldOf(modelExperience, 'manualShareOfLeadMessages')
assert.ok(typeof manualTokens === 'number' && Number.isInteger(manualTokens) && manualTokens > 0, 'manual.md token estimate must be positive')
assert.ok(manualTokens <= 2500, `manual.md token 膨胀 (${manualTokens} > 2500)`)
assert.ok(typeof manualShare === 'number' && manualShare > 0 && manualShare <= 1, 'manual share of Lead messages out of range')
const pricingSummary = priced.map((entry) => `${entry.role} ${entry.total} (tools ${entry.toolTokens})`).join('; ')
process.stdout.write(`PASS method-library-tool: method-editor + lead (${String(leadChecks)} checks w/ R1 cd guard) & workspace effects; first-turn estimate +${numberAt(firstTurnEstimate, 'delta')} tokens (${numberAt(firstTurnEstimate, 'after')} total); ${pricingSummary}; manual.md ${manualTokens} tokens ≈ ${(manualShare * 100).toFixed(1)}% of Lead message tokens\n`)
