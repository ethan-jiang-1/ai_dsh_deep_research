// 慢资产成本预算（W3-7 后成本治理）——ratchet，只降不升；2026-11-17 按 D54 拆频率两档：
//   required（tier: ci）= push 面 ≤ 3、required slow ≤ 3；nightly（tier: nightly）≤ 13；全部 slow ≤ 15。
//   required 与 nightly 共用一词 = 预算单位失真（BUG-215）。夜间档不消耗 required cap。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { smokeFiles, smokeSurfaceIssues } from '../../../checks/lib/test-infra/smoke-assets.ts'
interface SmokeCostEntry {
  tier: string
  cost: string
  sunset?: unknown
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function readSmokeRegistry(path: string): Record<string, SmokeCostEntry> {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isRecord(raw)) {
    throw new Error('registry.json must be an object')
  }
  const out: Record<string, SmokeCostEntry> = {}
  for (const [key, val] of Object.entries(raw)) {
    if (!isRecord(val)) {
      throw new Error(`invalid registry entry: ${key}`)
    }
    const tier = typeof val.tier === 'string' ? val.tier : ''
    const cost = typeof val.cost === 'string' ? val.cost : ''
    const sunset = val.sunset
    out[key] = { tier, cost, sunset }
  }
  return out
}
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SMOKE = join(ROOT, 'checks', 'smoke')
const registry: Record<string, SmokeCostEntry> = readSmokeRegistry(join(SMOKE, 'registry.json'))
const entries = Object.entries(registry)
const required = entries.filter(([, e]) => e.tier === 'ci')
const requiredSlow = required.filter(([, e]) => e.cost === 'slow')
const nightly = entries.filter(([, e]) => e.tier === 'nightly')
const slow = entries.filter(([, e]) => e.cost === 'slow')
const CAP = { required: 3, requiredSlow: 3, nightly: 13, slow: 11 }
test('慢资产预算 ratchet：required / nightly / slow 分档不超上限', () => {
  const issues = smokeSurfaceIssues(SMOKE)
  assert.deepEqual(issues, [], `checks/smoke 只许顶层普通文件：${issues.join('；')}`)
  const onDisk = smokeFiles(SMOKE)
  for (const file of Object.keys(registry)) assert.ok(onDisk.includes(file), `${file} 在 registry，但盘上不是顶层 smoke 文件`)
  assert.ok(required.length <= CAP.required, `required（tier: ci）${required.length} > ${CAP.required}——push 面只留最小集，新增先退役/合并或按 D54 改预算`)
  assert.ok(requiredSlow.length <= CAP.requiredSlow, `required slow ${requiredSlow.length} > ${CAP.requiredSlow}——先降一个慢资产，或按 D54 改预算`)
  assert.ok(nightly.length <= CAP.nightly, `nightly ${nightly.length} > ${CAP.nightly}——夜间承重先退役/合并一个，或按 D54 改预算（夜间档不消耗 required cap）`)
  assert.ok(slow.length <= CAP.slow, `全部 slow ${slow.length} > ${CAP.slow}——先退役/合并一个慢资产，或按 D54 改预算`)
})
test('每个 slow 资产仍有 sunset（预算不是唯一出口；退役条件必须在场）', () => {
  for (const [file, entry] of slow) {
    assert.ok(typeof entry.sunset === 'string' && entry.sunset.trim().length >= 10, `${file}: slow 资产缺 sunset`)
  }
})
