// smoke 资产账契约（W0-3 / S2）——每条 smoke 必须回答四个问题：
//   ① cost：fast / medium / slow / manual；
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectSmokeDir, smokeSurfaceIssues } from '../../../checks/lib/test-infra/smoke-assets.ts'
interface SmokeOracleEntry {
  cost: string
  lane: string
  tier?: string
  reason?: string
  uniqueClaim: string
  noClaim: string
  sunset: string
  oracle: string[]
}
type SmokeRegistry = Record<string, SmokeOracleEntry>
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SMOKE = join(ROOT, 'checks', 'smoke')
const registry = JSON.parse(readFileSync(join(SMOKE, 'registry.json'), 'utf8')) as SmokeRegistry
const files = inspectSmokeDir(SMOKE).files.filter(f => f.endsWith('.ts')).sort()
const COSTS = new Set(['fast', 'medium', 'slow', 'manual'])
test('smoke 资产账：每条 smoke 有 cost/uniqueClaim/oracle/sunset，oracle 可直测或有 none 理由', () => {
  assert.deepEqual(smokeSurfaceIssues(SMOKE), [], `checks/smoke 只许顶层普通文件：${smokeSurfaceIssues(SMOKE).join('；')}`)
  assert.deepEqual(Object.keys(registry).sort(), files, 'registry 与 checks/smoke/*.mjs 集合必须相等')
  assert.ok(files.length >= 20, `防空语料：smoke 过少（${files.length}）`)
  let realOracles = 0
  for (const [file, entry] of Object.entries(registry)) {
    assert.ok(COSTS.has(entry.cost), `${file} 的 cost 非法：${entry.cost}`)
    assert.ok(['e2e', 'entry', 'support'].includes(entry.lane), `${file} 的 lane 非法：${entry.lane}`)
    assert.equal(typeof entry.uniqueClaim, 'string', `${file} 缺 uniqueClaim`)
    assert.ok(entry.uniqueClaim.trim().length >= 10, `${file} 的 uniqueClaim 太短（要写「只有它能证什么」）`)
    assert.equal(typeof entry.noClaim, 'string', `${file} 缺 noClaim`)
    assert.ok(entry.noClaim.trim().length >= 10, `${file} 的 noClaim 太短（要写「这条明确证明不了什么」）`)
    assert.equal(typeof entry.sunset, 'string', `${file} 缺 sunset`)
    assert.ok(entry.sunset.trim().length >= 10, `${file} 的 sunset 太短（要写退役/合并条件）`)
    assert.ok(Array.isArray(entry.oracle) && entry.oracle.length > 0, `${file} 的 oracle 必须是非空数组（没有核就写 none: 理由）`)
    for (const item of entry.oracle) {
      assert.equal(typeof item, 'string', `${file} 的 oracle 项不是字符串`)
      if (item.startsWith('none:')) {
        assert.ok(item.slice(5).trim().length >= 10, `${file} 的 none 理由太短：${item}`)
        continue
      }
      assert.ok((item.startsWith('tests/') || item.startsWith('mcp/tests/')) && /\.(?:spec\.(?:mjs|ts|tsx)|test\.(?:mjs|ts)|vendor\.spec\.(?:mjs|ts))$/.test(item),
        `${file} 的 oracle 必须是 tests/ 或 mcp/tests/ 下的测试路径，或 none:：${item}`)
      assert.ok(existsSync(join(ROOT, item)), `${file} 的 oracle 不存在：${item}`)
      realOracles += 1
    }
  }
  assert.ok(realOracles >= 10, `防空语料：真实 oracle 过少（${realOracles}）——不要把所有条目都写成 none`)
})
