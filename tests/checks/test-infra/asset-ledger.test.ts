// 负例留证 2026-11-14：测试资产组合账——禁止手写账与硬编码 OVERRIDES，由 AST 自动推导 oracleType。
// 红配方：新增/删除任一 spec/check 不重跑生成器 → 重算对账红；无外部语法解析 import 的测试被伪标为 external → AST 负例红。
// 负例留证 2026-11-16：BUG-198——把任一 uniqueClaim 里的 tests/… 路径改成不存在文件 → 下方 claim
// 路径检查点名红；还原 → 绿。
// 负例留证 2026-11-16：BUG-202——把 claim 的路径换成不存在的 checks/… 或 docs/…（重生成账本）
// → 同一检查点名红；旧版只认 tests/ 前缀会绿。还原 → 绿。
// 负例留证 2026-11-17：BUG-209——读取缝改名（handbook-surface.mjs → *-helpers.mjs）后分类表仍指旧名，
// template-contract.spec 的 oracleType 被静默翻成 self-referential；红配方 = 把 CANONICAL_LIBS 任一路径
// 改成不存在的名字（下方「分类表身份路径必须存在」用例红），还原 → 绿。
// 负例留证 2026-12-09：自证裁判预算双向红——SELF_REFERENTIAL_BUDGET 从 48 改成 47 → 「自证裁判资产 48 > 预算 47」红；
// 改成 49 → 「降到 48 < 预算 49」红（要求销账）；还原 48 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as assetLedgerMod from '../../../checks/lib/test-infra/asset-ledger.ts'
import { ASSET_CLASSES, ASSET_COSTS, ORACLE_TYPES, assetLedgerOf, ledgerTablePaths, listTestFiles, oracleTypeOf } from '../../../checks/lib/test-infra/asset-ledger.ts'

interface AssetEntry {
  path: string
  domain: string
  lane: string
  class: string
  cost: string
  uniqueClaim: string
  oracleType: string
  sunset: string
}

interface AssetLedger {
  assets: AssetEntry[]
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const LEDGER = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/asset-ledger/ledger.json'), 'utf8')) as AssetLedger

test('资产账与盘上测试逐一对应且禁止手写 OVERRIDES（生成物漂移 = 红）', () => {
  assert.equal('OVERRIDES' in assetLedgerMod, false, '禁止硬编码 OVERRIDES 覆盖字典')
  const computed = assetLedgerOf(ROOT, listTestFiles(ROOT))
  assert.deepEqual(LEDGER.assets, computed)
  const paths = LEDGER.assets.map(asset => asset.path)
  assert.equal(new Set(paths).size, paths.length, '路径唯一')
  assert.ok(paths.length >= 150, `防空语料：资产过少（${paths.length}）`)
})

test('MCP 测试资产进入同一资产账（不再只扫 tests/）', () => {
  const mcp = LEDGER.assets.filter(asset => asset.path.startsWith('mcp/tests/'))
  assert.ok(mcp.length >= 3, `MCP 测试资产过少（${mcp.length}）`)
  assert.ok(mcp.every(asset => asset.domain === 'mcp'), 'MCP 测试资产 domain 必须为 mcp')
})

test('每项具备完整六属性（lane/class/cost/uniqueClaim/oracleType/sunset）', () => {
  for (const asset of LEDGER.assets) {
    assert.ok(asset.domain !== '', `${asset.path}: domain 空`)
    assert.ok(['checks', 'vendor', 'spec'].includes(asset.lane), `${asset.path}: lane 非法`)
    assert.ok(ASSET_CLASSES.includes(asset.class), `${asset.path}: class 非法`)
    assert.ok(ASSET_COSTS.includes(asset.cost), `${asset.path}: cost 非法`)
    assert.ok(typeof asset.uniqueClaim === 'string' && asset.uniqueClaim.trim() !== '', `${asset.path}: uniqueClaim 空`)
    assert.ok(ORACLE_TYPES.includes(asset.oracleType), `${asset.path}: oracleType 非法`)
    assert.ok(typeof asset.sunset === 'string' && asset.sunset.trim() !== '', `${asset.path}: sunset 空`)
  }
})

test('uniqueClaim 里的仓内路径 token（tests/checks/<owner>/…）必须存在（BUG-198 / BUG-202；防空 ≥10 条 claim）', () => {
  const TOKEN = /(?:checks|tests|packages|docs|tools|probes|snapshots|notes)\/[A-Za-z0-9_./-]+\.(?:mjs|cjs|ts|tsx|md|json|yml|yaml|sh)/g
  const claimsWithPaths = LEDGER.assets.filter(asset => asset.uniqueClaim.match(TOKEN) !== null)
  const prefixes = new Map<string, number>()
  for (const asset of LEDGER.assets) {
    for (const match of asset.uniqueClaim.matchAll(new RegExp(TOKEN.source, TOKEN.flags))) {
      const prefix = match[0].split('/')[0] ?? ''
      prefixes.set(prefix, (prefixes.get(prefix) ?? 0) + 1)
    }
  }
  assert.ok(claimsWithPaths.length >= 10,
    `防空语料：只有 ${claimsWithPaths.length} 条 claim 含仓内路径 token——取样规则变了，先复核本判据（前缀计数 ${JSON.stringify([...prefixes])}）`)
  const bad: string[] = []
  for (const asset of LEDGER.assets) {
    for (const match of asset.uniqueClaim.matchAll(new RegExp(TOKEN.source, TOKEN.flags))) {
      if (!existsSync(join(ROOT, match[0]))) bad.push(`${asset.path}: uniqueClaim -> ${match[0]}（不存在）`)
    }
  }
  assert.deepEqual(bad, [], `生成物把不存在的路径固化成「事实」：\n${bad.join('\n')}`)
})


test('分类/白名单表的身份路径必须存在（BUG-209：死路径静默改变分类）', () => {
  const rawEntries: ReadonlyArray<{ table: unknown; path: unknown }> = ledgerTablePaths()
  const entries = rawEntries.map(({ table, path }) => {
    if (typeof table !== 'string' || typeof path !== 'string') {
      assert.fail(`expected string table/path in ledgerTablePaths, got ${typeof table}/${typeof path}`)
    }
    return { table, path }
  })
  assert.ok(entries.length >= 15, `防空语料：分类表路径过少（${entries.length}）——表的解析规则变了，先复核本判据`)
  const missing = entries
    .filter(({ path }) => !existsSync(join(ROOT, path)))
    .map(({ table, path }) => `${table}: ${path}`)
  assert.deepEqual(missing, [],
    '分类表里的死路径不会产生失败，只会让命中资产静默掉档（读取缝改名后 canonical → self-referential）；'
    + `搬家时同步改表并重生成账本：\n${missing.join('\n')}`)
})

test('AST 推导负控：无外部解析器 import 不得归为 external；单模块内联样例归为 self-referential', () => {
  const inlineOnly = [
    "import { test } from 'node:test'",
    "import assert from 'node:assert/strict'",
    "import { trimLabel } from '../../../packages/deep-research-pack/src/lib/x.ts'",
    "test('example only', () => { assert.equal(trimLabel(' a '), 'a') })",
  ].join('\n')
  assert.equal(oracleTypeOf(inlineOnly, { relPath: 'tests/pack/fake.spec.mjs', root: ROOT }), 'self-referential')

  const fakeStringCommentExternal = [
    '// typescript mdast-util-from-markdown yaml',
    "import { test } from 'node:test'",
    "import assert from 'node:assert/strict'",
    "const s = 'mdast-util-from-markdown'",
    "test('string mention is not import', () => { assert.ok(s.length > 0) })",
  ].join('\n')
  assert.notEqual(oracleTypeOf(fakeStringCommentExternal, { relPath: 'tests/checks/fake.test.mjs', root: ROOT }), 'external')

  const realExternal = [
    "import { test } from 'node:test'",
    "import { fromMarkdown } from 'mdast-util-from-markdown'",
    "test('real ast', () => { fromMarkdown('# h') })",
  ].join('\n')
  assert.equal(oracleTypeOf(realExternal, { relPath: 'tests/checks/fake.test.mjs', root: ROOT }), 'external')

  // 负控（M0 校准）：同域仅 import 两个 pack 模块 + 手写字面量 stub 不得自动虚升为 canonical；
  // 真实直挂 vendor/dsh 生产原语则判为 canonical。
  const twoPackStubbed = [
    "import { test } from 'node:test'",
    "import assert from 'node:assert/strict'",
    "import { a } from '../../../packages/deep-research-pack/src/lib/a.ts'",
    "import { b } from '../../../packages/deep-research-pack/src/lib/b.ts'",
    "test('hand stub only', () => { assert.ok(a && b) })",
  ].join('\n')
  assert.equal(oracleTypeOf(twoPackStubbed, { relPath: 'tests/cockpit/client/fake.spec.mjs', root: ROOT }), 'self-referential')

  const realVendorPrimitive = [
    "import { test } from 'node:test'",
    "import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'",
    "test('real vendor context', () => { new Context() })",
  ].join('\n')
  assert.equal(oracleTypeOf(realVendorPrimitive, { relPath: 'tests/cockpit/client/fake.spec.mjs', root: ROOT }), 'canonical')
})

/**
 * 自证裁判预算（2026-12-09，对标 DSH FAQ 32「异源裁判」）：`self-referential` 资产数必须**精确等于**本值。
 * 为什么是精确相等而不是 `<=`：预算松弛会让它悄悄涨回去（今年 48 → 明年 58，没人红）。精确钉住 =
 * 涨了必须解释（预算不能涨）、降了必须销账（把预算改小），与 `no-unknown-casts` 的 `--prune` 同款纪律。
 * 判定口径 = `asset-ledger` 的 AST 推导，非手写：新增只引用同模块内联样例的 spec 会直接把它推上去。
 */
const SELF_REFERENTIAL_BUDGET = 46

test('自证裁判预算：self-referential 资产精确等于预算（涨 = 红，降 = 销账后改小）', () => {
  const selfReferential = LEDGER.assets.filter(asset => asset.oracleType === 'self-referential')
  assert.deepEqual(
    selfReferential.map(asset => asset.path).filter((path, index, all) => all.indexOf(path) === index).length,
    selfReferential.length,
    '资产账出现重复路径——台账形状漂移',
  )
  assert.equal(
    selfReferential.length,
    SELF_REFERENTIAL_BUDGET,
    selfReferential.length > SELF_REFERENTIAL_BUDGET
      ? `自证裁判资产 ${selfReferential.length} > 预算 ${SELF_REFERENTIAL_BUDGET}：新增的 ${selfReferential.length - SELF_REFERENTIAL_BUDGET} 条只能靠同模块内联样例自证。`
        + '要么把它 canonical 化（导入真实 vendor 原语 / 规范语料 / 盘面正本），要么在台账 note 里写清为什么确实没有外源——预算本身不许上调。'
      : `自证裁判资产降到 ${selfReferential.length} < 预算 ${SELF_REFERENTIAL_BUDGET}：说明有资产 canonical 化了，同 diff 把 SELF_REFERENTIAL_BUDGET 改成 ${selfReferential.length}（只降不升，别留松弛）。`,
  )
})

test('自指资产与显式 oracle 资产双侧可见（迁移面不隐藏）', () => {
  const selfReferential = LEDGER.assets.filter(asset => asset.oracleType === 'self-referential')
  const external = LEDGER.assets.filter(asset => asset.oracleType === 'external')
  assert.ok(selfReferential.length > 0, '若已清零，删掉本断言并在 Note 记录')
  assert.ok(external.length >= 15, `外部 AST/规范解析资产过少（${external.length}）——验证层覆盖退化`)
})
