#!/usr/bin/env node
// 探针：producer-fidelity-probe
// 状态：常驻
// 一句话：离线冻结夹具下测 Producer 端（Analyst/Lead）忠实度与引用边界（委托统一入口 eval-ai --seam producer）
// 何时跑：evidence-extraction/synthesis 技能或 evidence_write_card 改动后；模型换代
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：委托 probes/behavior/eval-ai.ts（analyst + synthesis seams）
// 不证明：真实联网检索质量（cap-06/10）；长 run 多轮协作收敛；人类语义终审
// 为什么存在：向后兼容既有入口名，统一复用 eval-ai.ts（零重复实现）
//
// 用法：source tools/env.sh && node probes/behavior/producer-fidelity-probe.ts [--port 3128] [--case <id>] [--runs 1] [--json [path]]
// verdict：exit 0=全绿 / 1=断言红 / 2=前置缺席（未跑 ≠ 通过）。
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireCredentials, requireDevHome } from '../../checks/lib/shared/env.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const sourceHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!sourceHome) {
  console.error('producer-fidelity-probe: 需要 DSH_HOME（先 source tools/env.sh）')
  process.exit(2)
}
requireDevHome('producer-fidelity-probe', { home: sourceHome, root: ROOT })
requireCredentials('producer-fidelity-probe', { home: sourceHome })

const forwarded = ['probes/behavior/eval-ai.ts', '--seam', 'producer', ...process.argv.slice(2)]
const res = spawnSync(process.execPath, forwarded, { cwd: ROOT, stdio: 'inherit', env: process.env })
if (res.status === 2) process.exit(2)
process.exit(res.status === 0 ? 0 : 1)
