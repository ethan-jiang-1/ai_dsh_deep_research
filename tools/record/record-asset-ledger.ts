// record-asset-ledger.ts — 生成测试资产组合账（D55）。用法：
//   node tools/record/record-asset-ledger.ts [--check]
// --check：重算并与 tests/fixtures/asset-ledger/ledger.json 比对；漂移 exit 1，不写盘。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSET_CLASSES, ASSET_COSTS, ORACLE_TYPES, assetLedgerOf, listTestFiles } from '../../checks/lib/test-infra/asset-ledger.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = join(ROOT, 'tests/fixtures/asset-ledger/ledger.json')
const assets = assetLedgerOf(ROOT, listTestFiles(ROOT))
const counts: Record<string, number> = assets.reduce<Record<string, number>>(
  (acc, asset) => ((acc[asset.oracleType] = (acc[asset.oracleType] ?? 0) + 1), acc),
  {},
)
console.log(`asset-ledger: ${assets.length} assets`, JSON.stringify(counts))
const invalid = assets.filter(asset =>
  !ORACLE_TYPES.includes(asset.oracleType)
  || !ASSET_CLASSES.includes(asset.class)
  || !ASSET_COSTS.includes(asset.cost)
  || asset.uniqueClaim.trim() === ''
  || asset.sunset.trim() === '')
if (invalid.length > 0) {
  console.error('asset-ledger: 非法字段或空 uniqueClaim:', invalid.map(a => a.path).slice(0, 5))
  process.exit(1)
}
const payload = {
  generatedBy: 'tools/record/record-asset-ledger.ts',
  note: '组合账：lane/class/cost/uniqueClaim/oracleType/sunset；oracleType 由 AST 推导（禁手写 OVERRIDES）；self-referential = 下一轮迁移面；覆盖由 tests/checks/test-infra/asset-ledger.test 重算对账。',
  assets,
}

/** 已落盘账本的形态收窄：非对象/缺 assets/note 即判红（形态残缺 ≠ 漂移，但同样不放行）。 */
function ledgerOf(value: unknown): { assets: unknown[], note: string } | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const storedAssets: unknown = Reflect.get(value, 'assets')
  const storedNote: unknown = Reflect.get(value, 'note')
  if (!Array.isArray(storedAssets)) return undefined
  if (typeof storedNote !== 'string') return undefined
  return { assets: storedAssets, note: storedNote }
}

if (process.argv.includes('--check')) {
  const parsed: unknown = JSON.parse(readFileSync(OUT, 'utf8'))
  const current = ledgerOf(parsed)
  if (current === undefined) {
    console.error('asset-ledger: 账本形态残缺（缺 assets/note）——重跑 node tools/record/record-asset-ledger.ts')
    process.exit(1)
  }
  if (JSON.stringify(current.assets) !== JSON.stringify(assets) || current.note !== payload.note) {
    console.error('asset-ledger: 漂移——重跑 node tools/record/record-asset-ledger.ts')
    process.exit(1)
  }
  console.log('asset-ledger: up to date')
} else {
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`)
  console.log(`wrote ${OUT}`)
}
