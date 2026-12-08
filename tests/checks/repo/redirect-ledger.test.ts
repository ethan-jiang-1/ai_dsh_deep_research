// redirect-ledger 契约（2026-11-17 维护层对齐；R4 升级为真实账本对账 + canonical）：账本 append-only 后必须能走链。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_REDIRECT_DEPTH, indexRedirects, resolveRedirect } from '../../../checks/lib/repo/redirect-ledger.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const build = (pairs: ReadonlyArray<[string, string]>) => indexRedirects(pairs.map(([from, to]) => ({ from, to }))).map

interface RedirectLedger {
  redirects?: Array<{ from?: unknown; to?: unknown }>
}

test('真实 checks/test-path-redirects.json 全量建索引零冲突且链式迁移解析到位', () => {
  const raw = JSON.parse(readFileSync(join(ROOT, 'checks', 'test-path-redirects.json'), 'utf8')) as RedirectLedger
  const { map, problems } = indexRedirects(raw.redirects ?? [])
  assert.deepEqual(problems, [])
  const resolved = resolveRedirect(map, 'tests/checks/smoke-identifiers.test.mjs')
  assert.equal(resolved.final, 'tests/checks/repo/scripts-typecheck.test.ts')
  assert.ok(resolved.depth >= 2, '多步合并搬家应沿链走到最终落点')
})

test('链式解析：旧路径 → 中间态 → 现路径', () => {
  const map = build([['scripts/a.mjs', 'checks/lib/a.mjs'], ['checks/lib/a.mjs', 'checks/lib/analyze/a.mjs']])
  assert.deepEqual(resolveRedirect(map, 'scripts/a.mjs'), { final: 'checks/lib/analyze/a.mjs', depth: 2, cycle: false, tooDeep: false })
  assert.deepEqual(resolveRedirect(map, 'checks/lib/a.mjs'), { final: 'checks/lib/analyze/a.mjs', depth: 1, cycle: false, tooDeep: false })
  assert.deepEqual(resolveRedirect(map, 'unrelated.mjs'), { final: 'unrelated.mjs', depth: 0, cycle: false, tooDeep: false })
})

test('环与自指 fail-loud，不静默选一个终点；过深（> MAX）标记 tooDeep', () => {
  const cycle = build([['a.mjs', 'b.mjs'], ['b.mjs', 'a.mjs']])
  assert.equal(resolveRedirect(cycle, 'a.mjs').cycle, true)
  assert.equal(resolveRedirect(build([['a.mjs', 'a.mjs']]), 'a.mjs').cycle, true)
  const pairs: Array<[string, string]> = Array.from({ length: MAX_REDIRECT_DEPTH + 2 }, (_, i) => [`p${i}.mjs`, `p${i + 1}.mjs`])
  assert.equal(resolveRedirect(build(pairs), 'p0.mjs').tooDeep, true)
  const runIndexRedirects = indexRedirects as (entries: Array<{ from?: unknown; to?: unknown } | null>) => ReturnType<typeof indexRedirects>
  const { problems } = runIndexRedirects([{ from: 'a.mjs' }, { from: 'b.mjs', to: 'c.mjs' }, { from: 'b.mjs', to: 'd.mjs' }, null])
  assert.ok(problems.some(p => p.includes('缺 from/to')))
  assert.ok(problems.some(p => p.includes('重复 from：b.mjs')))
})
