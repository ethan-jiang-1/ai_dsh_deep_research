// probe-collateral-wiring.spec.ts — 3 支种盘行为探针必须接入 collateral-check.ts（Issue 5 / A2）。
//
// 纯对话/评测集探针（critic-calibration / discipline / entry-chain）不硬套；此处只钉会种盘的 3 支。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SEEDED_PROBES = [
  'probes/behavior/rerun-triage-probe.ts',
  'probes/behavior/defaults-probe.ts',
  'probes/behavior/method-library-probe.ts',
] as const

test('3 支种盘探针均调用快照前后 + Mb=0 校验 + 评测器自检（allowedPaths 显式）', () => {
  for (const rel of SEEDED_PROBES) {
    const source = readFileSync(join(ROOT, rel), 'utf8')
    assert.match(source, /import \{[^}]*evaluateWorkspaceCollateral[^}]*\} from '\.\.\/\.\.\/checks\/lib\/probes\/collateral-check\.ts'/, `${rel}: 缺 collateral-check import`)
    assert.match(source, /snapshotDirectoryHashes\(/, `${rel}: 缺前后目录快照`)
    assert.match(source, /evaluateWorkspaceCollateral\(/, `${rel}: 缺 Mb 评估`)
    assert.match(source, /allowedPaths:\s*\[/, `${rel}: 缺显式 allowedPaths`)
    assert.match(source, /runCollateralEvaluatorSelfCheck\(\)/, `${rel}: 缺评测器空操作/篡改自检`)
    assert.match(source, /Mb=0|Mb=/, `${rel}: 缺 Mb 播报`)
  }
})
