#!/usr/bin/env node
// node-gate —— 节点交接契约机检 v2（交付两门 + leads 交接门；RFC 2026-09-28-node-io-schema
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gateBundle } from '../lib/gates/node-gate-core.ts'
import { createSessionLogReader, resolveRunGateTarget } from '../lib/gates/run-gate-cli.ts'
import { SafeWriteError, safeWriteFile } from '../lib/shared/safe-write.ts'
import { isMain } from '../lib/shared/cli-entry.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const readLog = createSessionLogReader({ gate: 'node-gate', onDecompressFailure: 'empty' })
if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const { bundleDir, sessionsRoot } = await resolveRunGateTarget({
    gate: 'node-gate',
    root: ROOT,
    argv,
    usage: '<run-bundle-dir> [--sessions <dir>] [--write]',
    buckets: ['root', 'archive'],
    knownFlags: ['--latest', '--write', '--no-write', '--no-review'],
  })
  const noWrite = !argv.includes('--write') || argv.includes('--no-write')
  const requireReview = !argv.includes('--no-review')
  if (!requireReview) {
    console.error('node-gate: WARN --no-review 显式跳过 Gate A1 审查门（不代表已过 review；仅供诊断）')
  }
  const { gates, red, unattested } = gateBundle(bundleDir, sessionsRoot, { readLog, requireReview })
  const report = `# Node Gate — ${basename(bundleDir)}（${new Date().toISOString()}）

> checks/run-gates/node-gate.ts（keyless；契约正本 = research-workspace/NODES.md 第 3/7/8 行 + 回边版本语义节 + BUG-006 门①）。

| 门 | 状态 | 说明 |
|---|---|---|
| ① HITL 锚点 | ${gates.hitlAsk.status} | ${gates.hitlAsk.detail} |
| ③ §Decisions 拍板行 | ${gates.hitl2Row.status} | ${gates.hitl2Row.detail} |
| ② present 声明 | ${gates.present.status} | ${gates.present.detail} |
| L leads 交接 | ${gates.leads.status} | ${gates.leads.detail} |
| F findings 契约 | ${gates.findings.status} | ${gates.findings.detail} |
| T topics 结构 | ${gates.topics.status} | ${gates.topics.detail} |
| P plan 图/字段 | ${gates.plan.status} | ${gates.plan.detail} |
| ④ 版本记账 | ${gates.version.status} | ${gates.version.detail} |
| R 标题重复 | ${gates.degeneration.status} | ${gates.degeneration.detail} |
| A 交付完整性 | ${gates.delivery.status} | ${gates.delivery.detail} |
| C 读者版合同 | ${gates.reader.status} | ${gates.reader.detail} |
`
  console.log(`node-gate: ${basename(bundleDir)} ｜ 门① HITL 锚点 = ${gates.hitlAsk.status} ｜ 门③ §Decisions 拍板行 = ${gates.hitl2Row.status} ｜ 门② present 声明 = ${gates.present.status} ｜ 门L leads 交接 = ${gates.leads.status} ｜ 门F findings 契约 = ${gates.findings.status} ｜ 门T topics 结构 = ${gates.topics.status} ｜ 门P plan 图 = ${gates.plan.status} ｜ 门④ 版本记账 = ${gates.version.status} ｜ 门R 标题重复 = ${gates.degeneration.status} ｜ 门A 交付完整性 = ${gates.delivery.status} ｜ 门C 读者版合同 = ${gates.reader.status}`)
  console.log(`  ① ${gates.hitlAsk.detail}`)
  console.log(`  ③ ${gates.hitl2Row.detail}`)
  console.log(`  ② ${gates.present.detail}`)
  console.log(`  L ${gates.leads.detail}`)
  console.log(`  F ${gates.findings.detail}`)
  console.log(`  T ${gates.topics.detail}`)
  console.log(`  P ${gates.plan.detail}`)
  console.log(`  ④ ${gates.version.detail}`)
  console.log(`  R ${gates.degeneration.detail}`)
  console.log(`  A ${gates.delivery.detail}`)
  console.log(`  C ${gates.reader.detail}`)
  if (noWrite || resolve(bundleDir).startsWith(join(ROOT, 'tests') + '/')) {
    console.log(`  报告写入跳过（${argv.includes('--write') ? 'tests/ 夹具区——防 tracked 区污染' : '默认只读；--write 才落盘'}；判定如上）`)
  } else {
    try {
      safeWriteFile(bundleDir, join(bundleDir, 'node-gate.md'), report)
    } catch (error) {
      console.error(`node-gate: REFUSE 写 node-gate.md——${error instanceof SafeWriteError ? error.message : String(error)}`)
      process.exit(1)
    }
    console.log(`  报告已写 ${join(bundleDir, 'node-gate.md')}`)
  }
  process.exit(red ? 1 : unattested ? 2 : 0)
}
