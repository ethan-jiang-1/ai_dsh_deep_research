#!/usr/bin/env node
// verify.ts — L0 结构门禁入口（keyless，零依赖）。
//
// 组织（2026-10-27 卫生轮拆分）：本文件只做三件事——配 `--only`、按域顺序调用、汇总报红。
// 门禁本体按域住在 `gates/`：
//   a-docs（md 文档卫生）· b-pack（pack 与驾驶舱）· c-notes（notes 与开发技能）·
//   d-vendor（vendor 对齐）· e-workspace（工作区生成物）· f-repo（仓规环境）。
// 共享助手（tracked 枚举 / gitOnce / fail-note 收集器 / 路径常量 / gates 名单）= `context.ts`。
// 门禁登记表（正本）= docs/testing.md §L0——与 `context.gates` 经门禁 gate-ledger-sync 机械
// 对账（登记与实现漂移即红）；每条门禁的反证记录 = 表末列所指 notes/。
//
// 为什么要拆（维度2 实测）：单文件一格到底时，改一道门禁要读全文件（或盲改），
// 而改门禁的循环本来就是 `--only=<名>` 的窄面。拆后单域数百行，判据与文案逐字未改
// （红绿基线与拆分前一致——gates.e2e 的注入案例与对照同一判）。
//
// 用法：node checks/verify/verify.ts [--only=<gate[,gate]>]（可多次传，取并集）

import { gates, configureOnly, activeOnly, isGateActive, failures, notes } from './context.ts'
import { runA } from './gates/a-docs.ts'
import { runB } from './gates/b-pack.ts'
import { runLintRuleFingerprint, runPackLint } from './gates/b-pack-lint.ts'
import { runPackSurface } from './gates/b-pack-surface.ts'
import { runClientTokens } from './gates/b-pack-tokens.ts'
import { runClientVocab } from './gates/b-pack-vocab.ts'
import { runC } from './gates/c-notes.ts'
import { runD } from './gates/d-vendor.ts'
import { runE } from './gates/e-workspace.ts'
import { runF } from './gates/f-repo.ts'
import { lowerProcessPriority } from '../lib/test-infra/worker-budget.ts'

// `--only=<gate[,gate]>`：只判指定门禁（输出与退出码都只看它们），且按域跳过与 `only` 无交集的模块，
// 避免跑单道门禁仍拉起无关域的全树扫描或 `oxlint` 子进程；同域内门禁的判据与全量跑完全一致。
const onlyNames = process.argv
  .filter(a => a.startsWith('--only='))
  .flatMap(a => a.slice('--only='.length).split(','))
  .map(s => s.trim()).filter(Boolean)
configureOnly(onlyNames)
const only = activeOnly()

if (only !== null) {
  const unknown = [...only].filter(g => !gates.includes(g))
  if (unknown.length > 0) {
    console.error(`verify: --only 里有未登记的门禁：${unknown.join(', ')}（门禁名单正本 = context.gates + docs/testing.md §L0）`)
    process.exit(2)
  }
}

lowerProcessPriority()

const DOMAIN_RUNNERS: Array<[() => void, string[]]> = [
  [runA, ['md-utf8-newline', 'md-links', 'md-anchors', 'doc-paths', 'archived-note-pointer', 'count-free', 'doc-now-only', 'doc-budgets', 'surface-claims', 'docs-reference-fresh']],
  [runB, ['preset-structure', 'pack-bundle-compat', 'prereq-sync', 'client-half', 'row-deps', 'pack-deps', 'pack-contract-sync', 'role-list-sync', 'client-keys', 'client-effect-wrap', 'cockpit-doc-registry', 'run-context-single-source', 'pack-manifest', 'market-index', 'readme-shape', 'release-vocab']],
  [runLintRuleFingerprint, ['lint-rule-fingerprint']],
  [runPackSurface, ['surface-disabled-sync']],
  [runClientTokens, ['client-tokens']],
  [runClientVocab, ['client-vocab']],
  [runC, ['note-tree', 'note-format', 'note-status', 'note-seal', 'note-graduation-rewrite', 'note-owner', 'dev-skill-format', 'proposed-pointer-live']],
  [runD, ['vendor-pin', 'vendor-clean', 'pin-agreement', 'align-ledger', 'discipline-na-trigger', 'discipline-state-vocab', 'repo-conventions', 'vendor-links']],
  [runE, ['content-shape', 'dev-runtime-clean', 'overlay-fresh', 'release-version', 'dist-manual-version', 'dist-tarball']],
  [runF, ['secrets-untracked', 'root-layout', 'dev-parity', 'host-paths', 'probe-registry', 'guard-red-record', 'gate-ledger-sync', 'test-placement', 'entry-chain', 'backlog-liveness', 'staged-change-pairing', 'port-exclusive', 'hooks-active', 'call-surface', 'no-wide-suppress']],
]
const ASYNC_PACK_LINT_GATES = ['pack-lint']

{
  const covered = new Set([...DOMAIN_RUNNERS.flatMap(([, list]) => list), ...ASYNC_PACK_LINT_GATES])
  const unmapped = gates.filter(g => !covered.has(g))
  const extra = [...covered].filter(g => !gates.includes(g))
  if (unmapped.length > 0 || extra.length > 0) {
    console.error(`verify: DOMAIN_RUNNERS 与 context.gates 失步（缺：${unmapped.join(', ') || '无'}；多：${extra.join(', ') || '无'}）`)
    process.exit(2)
  }
}

// pack-lint 启动两个异步 oxlint 子进程，提前与同步域 A–F 并行执行，循环后再 await 汇合（保证失败归因输出顺序稳定）。
const packLintPromise = isGateActive('pack-lint') ? runPackLint() : Promise.resolve()
for (const [runDomain, domainGates] of DOMAIN_RUNNERS) {
  if (only === null || domainGates.some(g => only.has(g))) runDomain()
}
await packLintPromise

// ── 汇报 ──
// 归因正则钉 [^\]]+（到首个 ] 为止）：贪婪 (.+)\] 会被消息内嵌的 ]（如队列行的 [RFC] 链接）
// 污染，抓到最后一个 ] ——失败详情在场、门禁行却打 PASS（2026-10-07 gates.e2e 实证抓获）。
const failed = new Set(failures.map(f => f.match(/^\[([^\]]+)\]/)?.[1]))
for (const g of gates) { if (only === null || only.has(g)) console.log(`${failed.has(g) ? 'FAIL' : 'PASS'}  ${g}`) }
for (const n of notes) console.log(`note  ${n}`)
if (failures.length > 0) {
  console.log(`\n${failures.length} 处失败：`)
  for (const f of failures) console.log(`  ${f}`)
  // 不 process.exit(1)：POSIX 下管道写是**异步**的，进程立即退出会截断尚未排空的 stdout——
  // 实测（2026-11-16，Linux）同一棵树 file 重定向 75,522 B、管道捕获仅 11,401 B，位于失败清单
  // 末尾的报因整段丢失，宿主脚本（gates.e2e 的 expect 判据）因此报「门禁报了红但非本案例报因」。
  // 置 exitCode 让 Node 自然退出：stdio 排空后再走，退出码语义不变。
  process.exitCode = 1
} else {
  console.log(only === null ? '\nverify: 全绿' : `\nverify: 仅判 ${[...only].length} 道（--only）——其余门禁未计；收尾仍须全量跑`)
}
