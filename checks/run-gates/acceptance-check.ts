#!/usr/bin/env node
// acceptance-check —— 收活判据三态求值的操作侧 CLI（交付验收层；2026-10-21 卫生轮 B8 补壳）。
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { acceptanceCheck, acceptanceExitCode } from '../lib/gates/acceptance-check.ts'
const rawArgs = process.argv.slice(2)
const unknownFlag = rawArgs.find(a => a.startsWith('--'))
if (unknownFlag !== undefined) {
  console.error(`acceptance-check: 未知参数 ${unknownFlag}（仅接受 <bundleDir> <criteria.json>）`)
  process.exit(2)
}
const positional = rawArgs
const [bundleDirArg, criteriaPathArg] = positional
if (positional.length !== 2 || bundleDirArg === undefined || criteriaPathArg === undefined) {
  console.error('用法：node checks/run-gates/acceptance-check.ts <bundleDir> <criteria.json>')
  console.error('  <bundleDir>     run bundle 根（判据 path/file 相对它解析）')
  console.error('  <criteria.json> 判据 JSON 文件（数组；叶子三型 = file_exists / file_contains / frontmatter_fields）')
  process.exit(2)
}
const bundleDir = resolve(bundleDirArg)
const criteriaPath = resolve(criteriaPathArg)
if (!existsSync(bundleDir) || !statSync(bundleDir).isDirectory()) {
  console.error(`acceptance-check: bundle 目录缺席或非目录：${bundleDir}——fail-loud`)
  process.exit(2)
}
if (!existsSync(criteriaPath)) {
  console.error(`acceptance-check: 判据文件缺席：${criteriaPath}——判据必须显式给出，fail-loud`)
  process.exit(2)
}
let criteria: unknown
try {
  criteria = JSON.parse(readFileSync(criteriaPath, 'utf8'))
} catch (err) {
  const detail = err instanceof Error ? err.message : String(err)
  console.error(`acceptance-check: 判据文件不是合法 JSON：${detail.slice(0, 120)}——fail-loud`)
  process.exit(2)
}
if (!Array.isArray(criteria)) {
  console.error('acceptance-check: 判据文件顶层不是数组——模块签名 = 判据清单（数组），fail-loud')
  process.exit(2)
}
const { verdicts, summary } = acceptanceCheck(bundleDir, criteria)
console.log(`acceptance-check: 判据 ${summary.total} 条 · PASS ${summary.pass} · FAIL ${summary.fail} · UNVERIFIED ${summary.unverified}${summary.noCriteria ? '（noCriteria：清单为空——无判据委派是缺陷形态，显式报告不静默全 PASS）' : ''}`)
for (const v of verdicts) console.log(`  [${v.status}] ${v.criterion} — ${v.detail}`)
if (summary.fail > 0) console.log('  → 有 FAIL：收活不放行（三态语义与处置 = lib 头注）')
if (summary.unverified > 0) console.log('  → 有 UNVERIFIED：需人工或 critic 判——永不静默放行')
process.exit(acceptanceExitCode(summary))
