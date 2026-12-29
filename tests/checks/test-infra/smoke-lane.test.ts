// smoke 车道选择契约（W0-10）——`test:e2e`/`test:entry` 只跑 registry 里对应 lane 的条目：
//   support 永不进车道；默认跑自动挂载面（tier: ci ∪ nightly）；--all 才带 dev-only；未知 lane = 明确报错。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { selectSmokeLane } from '../../../checks/lib/test-infra/smoke-lane.ts'

const registry = {
  'a.e2e.mjs': { lane: 'e2e', tier: 'ci' },
  'b.e2e.mjs': { lane: 'e2e', tier: 'dev-only' },
  'c.entry.mjs': { lane: 'entry', tier: 'nightly' },
  'd.support.mjs': { lane: 'support', tier: 'dev-only' },
}

interface SmokeEntry {
  readonly file: string
  readonly lane: string
  readonly tier: string
}

const select = (opts: Parameters<typeof selectSmokeLane>[1]): SmokeEntry[] => selectSmokeLane(registry, opts) as SmokeEntry[]

test('smoke lane：按 lane 选、默认 ci∪nightly、--all 带 dev-only、support 不进车道', () => {
  assert.deepEqual(select({ lane: 'e2e' }).map(e => e.file), ['checks/smoke/a.e2e.mjs'])
  assert.deepEqual(select({ lane: 'e2e', includeDevOnly: true }).map(e => e.file), ['checks/smoke/a.e2e.mjs', 'checks/smoke/b.e2e.mjs'])
  assert.deepEqual(select({ lane: 'entry' }).map(e => e.file), ['checks/smoke/c.entry.mjs'])
  assert.deepEqual(select({ lane: 'entry', includeDevOnly: true }).map(e => e.file), ['checks/smoke/c.entry.mjs'])
  assert.deepEqual(select({ lane: 'e2e', only: 'a.' }).map(e => e.file), ['checks/smoke/a.e2e.mjs'])
  assert.deepEqual(select({ lane: 'e2e', only: 'missing' }), [])
})

test('smoke lane：未知 lane / 空集合明确报错，不静默跑空', () => {
  assert.throws(() => select({ lane: 'support' }), /未知 smoke 车道/)
  assert.deepEqual(select({ lane: 'entry', includeDevOnly: false }), select({ lane: 'entry' }))
})

test('盘面正本：checks/smoke/registry.json 可按 e2e 与 entry 车道各选出非空清单', () => {
  const realRegistry = JSON.parse(readFileSync(join(import.meta.dirname, '../../../checks/smoke/registry.json'), 'utf8')) as Record<string, { lane: string; tier: string }>
  assert.ok(selectSmokeLane(realRegistry, { lane: 'e2e', includeDevOnly: true }).length > 0)
  assert.ok(selectSmokeLane(realRegistry, { lane: 'entry', includeDevOnly: true }).length > 0)
})
