// tests/ 落点闭集的纯函数负控（BUG-191：全集 − 已知子集 = 空）。
//
// 负例留证 2026-11-16：BUG-191——`tests/cockpit/misc/x.spec.mjs`、`tests/pack/misc/x.spec.mjs`、
// `tests/cockpit/lib/x.spec.mjs`、`tests/checks/nested/x.test.mjs` 等未知形态 → 本 spec 逐条红；
// 合法落点（cockpit/client/<sub>、pack/contract、run/<owner>）→ 绿。还原探针 → 绿。
// 负例留证 2026-11-18：tests/checks 由平铺改为 <owner>/ 镜像（与 checks/lib 同名）——
// 旧平铺样例 / 未知 owner / 二级目录 / 错后缀逐条红；`tests/checks/gates/` 也红（gates 回归属 tests/run）。
// 负例留证 2026-11-17：BUG-216——旧串 `\.(?:mjs|cjs)$` 让 `.ts/.tsx/.js` 助手零规则落位；
// 红配方 = 把 `.ts` 从 SUPPORT_EXT 删掉（`.ts` 助手用例红），或删未知扩展名兜底（`.py` 用例红）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  CHECK_OWNERS, CLIENT_SUBS, COCKPIT_LIB_DOMAINS, PACK_SURFACES, RUN_OWNERS,
  isTestFile, placementIssues,
} from '../../../checks/lib/repo/test-placement.ts'

const good = [
  'tests/run/gates/plan-card.spec.ts',
  'tests/run/shared/frontmatter.spec.ts',
  'tests/cockpit/lib/run/present-version.spec.ts',
  'tests/cockpit/client/research-tabs.spec.ts',
  'tests/cockpit/client/method-library/method-library-views.spec.ts',
  'tests/cockpit/shared/i18n.spec.ts',
  'tests/pack/contract/export-shape.spec.ts',
  'tests/pack/scripts/presets.spec.ts',
  'tests/contracts/verdict-conformance.spec.ts',
  'tests/checks/shared/test-lanes.test.ts',
  'tests/checks/repo/docs-consistency.test.ts',
  'tests/vendor/bundle-composition.vendor.spec.ts',
  'tests/run/gates/plan-card.spec.ts',
  'tests/cockpit/client/research-final/brief-view.spec.tsx',
  'tests/pack/contract/export-shape.spec.ts',
  'tests/contracts/verdict-conformance.spec.ts',
  'tests/checks/repo/docs-consistency.test.ts',
  'tests/vendor/bundle-composition.vendor.spec.ts',
  'tests/fixtures/anything/ignored.spec.mjs',
]

test('合法落点全集零问题（BUG-191 负控）', () => {
  assert.ok(good.length >= 10, '防空语料：合法样本过少')
  assert.deepEqual(placementIssues(good), [])
  assert.equal(isTestFile('tests/pack/preset-helpers.ts'), false)
  assert.equal(isTestFile('checks/lib/test-infra/x.spec.ts'), false)
  assert.equal(isTestFile('tests/run/gates/legacy.spec.mjs'), false)
  assert.equal(isTestFile('tests/checks/repo/legacy.test.mjs'), false)
})

test('未知子树/深度/平铺根与旧 .mjs 后缀逐条点名（BUG-191 / ts-02）', () => {
  const cases: ReadonlyArray<[string, RegExp]> = [
    ['tests/cockpit/misc/zz-place-probe.spec.ts', /未知落点.*misc/],
    ['tests/pack/misc/zz-place-probe.spec.ts', /未知落点.*misc/],
    ['tests/cockpit/lib/zz-place-probe.spec.ts', /必须再有 domain/],
    ['tests/cockpit/client/misc/zz-place-probe.spec.ts', /未知 client 子目录 misc/],
    ['tests/cockpit/shared/nested/zz-place-probe.spec.ts', /只收平铺 spec/],
    ['tests/run/misc/zz-place-probe.spec.ts', /未知 owner misc/],
    ['tests/checks/nested/zz-place-probe.test.ts', /未知 owner nested/],
    ['tests/checks/gates/zz-place-probe.test.ts', /未知 owner gates——.*tests\/run/],
    ['tests/checks/zz-place-probe.test.ts', /必须再有 owner 目录/],
    ['tests/checks/repo/deep/zz-place-probe.test.ts', /未知深度/],
    ['tests/checks/repo/zz-place-probe.spec.ts', /只收 \*\.test\./],
    ['tests/contracts/nested/zz-place-probe.spec.ts', /只收平铺 \*\.spec\./],
    ['tests/vendor/nested/zz-place-probe.vendor.spec.ts', /只收平铺 \*\.vendor\.spec\./],
    ['tests/cockpit/client/misc/zz-place-probe.spec.tsx', /未知 client 子目录 misc/],
    ['tests/pack/contract/nested/zz-place-probe.spec.ts', /只收平铺 spec/],
    ['tests/run/analyze/deep/zz.spec.ts', /未知深度/],
    ['tests/run/gates/a/b/c/x.spec.ts', /未知深度/],
    ['tests/cockpit/lib/run/deep/x.spec.ts', /未知深度/],
    ['tests/cockpit/client/defaults/deep/x.spec.ts', /未知深度/],
    ['tests/zz-place-probe.spec.ts', /tests\/ 根不得平铺测试/],
    ['tests/misc/zz-place-probe.spec.ts', /未知测试域 misc/],
    ['tests/run/gates/legacy.spec.mjs', /未知扩展名不得静默落位/],
    ['tests/checks/repo/legacy.test.mjs', /未知扩展名不得静默落位/],
    ['tests/vendor/legacy.vendor.spec.mjs', /未知扩展名不得静默落位/],
  ]
  for (const [path, pattern] of cases) {
    const issues = placementIssues([path])
    assert.equal(issues.length, 1, `${path} 应恰好命中一条落点规则，实得：${issues.join(' | ')}`)
    const firstIssue = issues[0]
    assert.ok(firstIssue !== undefined)
    assert.match(firstIssue, pattern, `${path} 的报因不可判：${firstIssue}`)
  }
})

test('已知闭集本身可判且非空（防空语料）', () => {
  assert.ok(RUN_OWNERS.length >= 6)
  assert.ok(CHECK_OWNERS.length >= 5)
  assert.ok(COCKPIT_LIB_DOMAINS.length >= 7)
  assert.ok(CLIENT_SUBS.length >= 6)
  assert.ok(PACK_SURFACES.length >= 6)
})

// 非测试模块进闭集（ts-02 收口）：扩展名闭集收敛为 ts/tsx，未知扩展名及旧 `.mjs`/`.cjs`/`.js` 均兜底红（BUG-216）。
test('非测试模块：落点与 -helpers.<ext> 后缀（审计 2026-11-17 / BUG-216 / ts-02）', () => {
  const cases: ReadonlyArray<[string, RegExp]> = [
    ['tests/pack/zz-support.ts', /-helpers\.<ext> 结尾/],
    ['tests/pack/zz-support.tsx', /-helpers\.<ext> 结尾/],
    ['tests/zz-support-helpers.ts', /根不得平铺非测试模块/],
    ['tests/pack/zz-support-helpers.mjs', /未知扩展名不得静默落位/],
    ['tests/run/gates/zz-support-helpers.cjs', /未知扩展名不得静默落位/],
    ['tests/pack/zz-support-helpers.js', /未知扩展名不得静默落位/],
    ['tests/pack/zz-probe.py', /未知扩展名不得静默落位/],
    ['tests/pack/sub/zz-probe.rs', /未知扩展名不得静默落位/],
  ]
  for (const [path, pattern] of cases) assert.match(placementIssues([path])[0] ?? '', pattern, `${path} 未按预期报红`)
  for (const path of [
    'tests/pack/zz-support-helpers.ts',
    'tests/pack/zz-support-helpers.tsx',
    'tests/run/gates/zz-support-helpers.ts',
    'tests/AGENTS.md',
    'tests/INDEX.generated.md',
  ]) assert.deepEqual(placementIssues([path]), [], `${path} 应合法`)
  // fixtures 内的样本不是模块合同
  assert.deepEqual(placementIssues(['tests/fixtures/x/zz-support.mjs']), [])
})

test('EXP-009 未知域下的 -helpers 支撑模块也必须报未知测试域', () => {
  const issues = placementIssues(['tests/unknown-domain/foo-helpers.ts'])
  assert.equal(issues.length, 1, '未知域下的支撑模块不得静默放行')
  const firstIssue = issues[0]
  assert.ok(firstIssue !== undefined)
  assert.match(firstIssue, /未知测试域/)
})

test('盘面正本：tests/ 顶层目录均在允许测试域闭集内', () => {
  const entries = readdirSync(join(import.meta.dirname, '../..'), { withFileTypes: true })
  const dirs = entries.filter(e => e.isDirectory() && e.name !== 'fixtures' && e.name !== '_tmp').map(e => e.name)
  for (const d of dirs) {
    assert.ok(['checks', 'cockpit', 'contracts', 'pack', 'run', 'vendor'].includes(d), `未知测试域目录：${d}`)
  }
})
