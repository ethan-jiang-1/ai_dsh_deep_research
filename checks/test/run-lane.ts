#!/usr/bin/env node
// checks/test/run-lane.ts — `pnpm test:e2e` / `pnpm test:entry` 的车道 runner。
//
// 读 `checks/smoke/registry.json` 的 `lane`/`tier`，按文件名排序逐个跑：
//   0 = PASS；1 = FAIL；2 = SKIP（前置缺席/未 source，未跑 ≠ 通过）。
// 汇总退出码（契约 = checks/lib/shared/cli-exit.ts）：有 FAIL = 1；一条都没跑（PASS 0 / SKIP>0）= 2；
// 混合 PASS+SKIP = 0（有证据）。默认跑自动挂载面（`tier: ci` ∪ `nightly`）；`--all` 带 dev-only；`--only <substr>` 定向子集；
// `--list` 只列不跑（带 tier/cost）。无匹配 = exit 2（未跑）。前置（`source tools/env.sh`、tarball、浏览器）由各脚本自检。
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { noMatchMessage, selectSmokeLane } from '../lib/test-infra/smoke-lane.ts'
import { EXIT, verdictOf } from '../lib/shared/cli-exit.ts'
import { lowerProcessPriority } from '../lib/test-infra/worker-budget.ts'

/** registry 条目的展示/执行字段（selectSmokeLane 只认 lane/tier；其余字段随条目透传）。 */
interface LaneEntry {
  file: string
  lane?: string
  tier?: string
  cost?: string
  args?: string[]
}

/** registry 条目中车道选择要读的字段（其余字段不参与判定，原样透传）。 */
interface RegistryEntryShape {
  lane?: string
  tier?: string
}

/** `JSON.parse` 结果 → 条目映射；形状不符 → false（调用方 fail-loud，不做类型断言）。 */
function isRegistryShape(value: unknown): value is Record<string, RegistryEntryShape> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  return Reflect.ownKeys(value).every((key) => {
    if (typeof key !== 'string') return false
    const entry: unknown = Reflect.get(value, key)
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return false
    const laneOfEntry: unknown = Reflect.get(entry, 'lane')
    const tierOfEntry: unknown = Reflect.get(entry, 'tier')
    return (laneOfEntry === undefined || typeof laneOfEntry === 'string')
      && (tierOfEntry === undefined || typeof tierOfEntry === 'string')
  })
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lane = process.argv[2]
const includeDevOnly = process.argv.includes('--all')
const listOnly = process.argv.includes('--list')
const onlyIndex = process.argv.indexOf('--only')
const only: string | undefined = onlyIndex === -1 ? undefined : process.argv[onlyIndex + 1]
if (onlyIndex !== -1 && (only === undefined || only.startsWith('--'))) { console.error('run-lane: --only 需要 <substr>'); process.exit(EXIT.NOT_RUN) }
// exactOptionalPropertyTypes：缺省值不进对象字面量（`{ only: undefined }` 不等于"未指定"）。
const scope: { lane?: string, only?: string } = {}
if (lane !== undefined) scope.lane = lane
if (only !== undefined) scope.only = only
let entries: LaneEntry[] = []
try {
  const registry: unknown = JSON.parse(readFileSync(join(ROOT, 'checks', 'smoke', 'registry.json'), 'utf8'))
  if (!isRegistryShape(registry)) throw new TypeError('registry.json 顶层必须是 { 文件名: 条目 } 映射（lane/tier 为字符串或缺席）')
  entries = selectSmokeLane(registry, { ...scope, includeDevOnly })
} catch (error) { console.error(`run-lane: ${error instanceof Error ? error.message : String(error)}`); process.exit(EXIT.NOT_RUN) }
if (entries.length === 0) { console.error(noMatchMessage(scope)); process.exit(EXIT.NOT_RUN) }
if (listOnly) { for (const entry of entries) console.log(`${entry.file}\t${entry.tier ?? ''}\t${entry.cost ?? ''}`); process.exit(EXIT.PASS) }
lowerProcessPriority()

let pass = 0; let fail = 0; let skip = 0; const laneStart = Date.now()
for (const entry of entries) {
  console.log(`\n── ${entry.file}（${entry.tier}/${entry.cost}）`)
  const started = Date.now()
  const args: string[] = Array.isArray(entry.args) ? entry.args : []
  const result = spawnSync(process.execPath, ['--import', 'tsx/esm', entry.file, ...args], { cwd: ROOT, stdio: 'inherit', env: process.env })
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  if (result.status === 0) { pass += 1; console.log(`PASS  ${entry.file}（${seconds}s）`) }
  else if (result.status === 2) { skip += 1; console.log(`SKIP  ${entry.file}（exit 2：前置缺席/未跑；${seconds}s）`) }
  else { fail += 1; console.log(`FAIL  ${entry.file}（exit ${String(result.status)}；${seconds}s）`) }
}
console.log(`\nrun-lane ${lane}: PASS ${pass} / FAIL ${fail} / SKIP ${skip}（${((Date.now() - laneStart) / 1000).toFixed(1)}s）`)
process.exit(verdictOf({ pass, fail, skip }))
