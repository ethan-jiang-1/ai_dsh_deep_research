#!/usr/bin/env node
// 维护面：show（只读投影/诊断/取证；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：bundle 的 evidence/ 未进 findings.md 的差集投影（收尾核验入口）
// 何时跑：收活前核验证据是否被消费
// 档位：keyless（纯读盘）
// 判据：不适用（show；exit 0 = 正常投影）
// 不证明：证据质量与结论正确性
// unconsumed-evidence —— B1 差集出题的操作侧 CLI（分析观察层；2026-10-21 卫生轮 B8 补壳）。
//
// 为什么存在：lib/unconsumed-evidence.ts 头注承诺"供操作侧收尾核验"（critic 差集出题的
// 机械基座），但仓内此前无 CLI 入口——承诺的动作没有工具。判据与差集语义**不在这里**：
// 唯一语义源 = checks/lib/analyze/unconsumed-evidence.ts（消费方 = 本件与 keyless 契约测试
// tests/run/analyze/unconsumed-evidence.spec.ts）；活体验证 E2E = notes/archived/testing/2026-10-07-living-verification-hook.md。
//
// 用法：node probes/analyze/unconsumed-evidence.ts <bundleDir> [--json]
// 退出码：0 = 正常投影（有无未消费证据是结论不是工具错误）/ 2 = 用法或前置错（bundle 缺席等）
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { unconsumedEvidence } from '../../checks/lib/analyze/unconsumed-evidence.ts'

const JSON_OUT = process.argv.includes('--json')
const positional = process.argv.slice(2).filter(a => !a.startsWith('--'))
const bundleArg = positional[0]
if (positional.length !== 1 || bundleArg === undefined) {
  console.error('用法：node probes/analyze/unconsumed-evidence.ts <bundleDir> [--json]')
  console.error('  <bundleDir> = run bundle 根（drt_<slug>/，含 evidence/ 与 findings.md）')
  process.exit(2)
}
const bundleDir = resolve(bundleArg)
if (!existsSync(bundleDir) || !statSync(bundleDir).isDirectory()) {
  console.error(`unconsumed-evidence: bundle 目录缺席或非目录：${bundleDir}——收尾核验对象必须在场，fail-loud`)
  process.exit(2)
}
const r = unconsumedEvidence(bundleDir)
if (JSON_OUT) {
  console.log(JSON.stringify({ bundle: bundleDir, ...r }, null, 1))
} else {
  const state = r.findingsPresent
    ? 'findings.md 在场'
    : 'findings.md 缺席（run 中期态：全部证据按未消费投影，差集语义由调用方自判）'
  console.log(`unconsumed-evidence: ${state} · 证据 ${r.total} 张 · 已引用 ${r.cited} · 未消费 ${r.unconsumed.length}`)
  if (r.total === 0) console.log('（evidence/ 缺席或空——空集显式，不静默不炸）')
  for (const c of r.unconsumed) console.log(`  未消费：evidence/${c}`)
  if (r.unconsumed.length > 0) {
    console.log('  → B1（critic 差集出题）：检索到但未被采用的信息是对抗核查的矿（语义正本 = lib 头注）')
  }
}
process.exit(0)
