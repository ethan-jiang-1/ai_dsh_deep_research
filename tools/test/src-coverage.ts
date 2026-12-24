#!/usr/bin/env node
// src-coverage.ts — 按 packages/deep-research-pack/src/** 聚类的 per-file 覆盖率诊断雷达（D62 缺口收口）。
// 只作退化分支与死代码观察面，不立盲目 100% 硬阈值；消费 Vitest @vitest/coverage-v8 json-summary 输出。
// 用法：node tools/test/src-coverage.ts [--top=25] [--json]
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatWorkerBudgetNotice, lowerProcessPriority, vitestWorkerBudget } from '../../checks/lib/test-infra/worker-budget.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK_ROOT = join(ROOT, 'packages', 'deep-research-pack')
const PACK_SRC = join(PACK_ROOT, 'src')
const SUMMARY_JSON = join(ROOT, 'runtime', 'smoke-workspace', 'vitest-coverage', 'coverage-summary.json')

/** 递归枚举 `packages/deep-research-pack/src` 下所有非 `.d.ts` 源码相对路径（形如 `src/...`）。 */
function listPackSrcFiles(dir: string = PACK_SRC, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) listPackSrcFiles(abs, acc)
    else if (/\.(?:ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      acc.push(relative(PACK_ROOT, abs).replace(/\\/g, '/'))
    }
  }
  return acc.sort()
}

/** `coverage-summary.json` 的单文件指标块（字段可缺省；v8 reporter 形态）。 */
export interface SrcCoverageMetrics {
  lines?: { pct?: number }
  branches?: { pct?: number }
  functions?: { pct?: number }
}

/** 一行 per-file 覆盖率（`file` 相对 packages/deep-research-pack/）。 */
export interface SrcCoverageRow {
  file: string
  linePct: number
  branchPct: number
  funcsPct: number
  uncoveredLines: string
}

/** 从任意 JSON 值收 per-file 指标块（非对象/坏块 = 空块，pct 缺失按 0 收口）。 */
function metricsOf(value: unknown): SrcCoverageMetrics {
  if (value === null || typeof value !== 'object') return {}
  const record = value as Record<string, unknown>
  const out: SrcCoverageMetrics = {}
  for (const key of ['lines', 'branches', 'functions'] as const) {
    if (!(key in record)) continue
    const block = record[key]
    if (block === null || typeof block !== 'object' || !('pct' in block)) continue
    if (typeof block.pct === 'number') out[key] = { pct: block.pct }
  }
  return out
}

/**
 * 从 `@vitest/coverage-v8` `coverage-summary.json` 提取 `packages/deep-research-pack/src/**` per-file 行。
 * @param raw - summary 文本或已解析对象
 */
export function parseSrcCoverageTable(raw: string | Record<string, SrcCoverageMetrics>): SrcCoverageRow[] {
  const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
  const table = (parsed !== null && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>
  const rows: SrcCoverageRow[] = []
  for (const [absPath, rawMetrics] of Object.entries(table)) {
    const metrics = metricsOf(rawMetrics)
    if (absPath === 'total') continue
    const relFromRoot = relative(ROOT, absPath).replace(/\\/g, '/')
    if (!relFromRoot.startsWith('packages/deep-research-pack/src/') || !/\.(?:ts|tsx)$/.test(relFromRoot)) continue
    rows.push({
      file: relFromRoot.slice('packages/deep-research-pack/'.length),
      linePct: metrics.lines?.pct ?? 0,
      branchPct: metrics.branches?.pct ?? 0,
      funcsPct: metrics.functions?.pct ?? 0,
      uncoveredLines: '',
    })
  }
  return rows.sort((a, b) => a.branchPct - b.branchPct || a.linePct - b.linePct || a.file.localeCompare(b.file))
}

function main() {
  const topArg = process.argv.find(a => a.startsWith('--top='))
  const top = topArg ? Math.max(1, Number(topArg.slice('--top='.length)) || 25) : 25
  const asJson = process.argv.includes('--json')
  const priority = lowerProcessPriority()
  const maxWorkers = vitestWorkerBudget()
  const localVitest = join(ROOT, 'node_modules', '.bin', 'vitest')
  const useLocalBin = existsSync(localVitest)
  const vitestArgs = ['run', `--maxWorkers=${maxWorkers}`, '--project', 'spec', '--coverage']
  const r = spawnSync(
    useLocalBin ? localVitest : 'pnpm',
    useLocalBin ? vitestArgs : ['exec', 'vitest', ...vitestArgs],
    { cwd: ROOT, env: { ...process.env, NO_COLOR: '1' }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  const rows = existsSync(SUMMARY_JSON) ? parseSrcCoverageTable(readFileSync(SUMMARY_JSON, 'utf8')) : []
  if (rows.length === 0) {
    console.error('src-coverage: 未解析到 packages/deep-research-pack/src/** 覆盖率行')
    process.exit(1)
  }
  const avg = (key: 'linePct' | 'branchPct' | 'funcsPct') => Number((rows.reduce((s, row) => s + row[key], 0) / rows.length).toFixed(2))
  const coveredSet = new Set(rows.map(row => row.file))
  const unimportedFiles = listPackSrcFiles().filter(file => !coveredSet.has(file))
  const summary = {
    files: rows.length,
    totalDiskFiles: coveredSet.size + unimportedFiles.length,
    unimportedCount: unimportedFiles.length,
    meanLinePct: avg('linePct'),
    meanBranchPct: avg('branchPct'),
    meanFuncsPct: avg('funcsPct'),
    below50Branch: rows.filter(x => x.branchPct < 50).length,
    exitCode: r.status ?? 1,
  }
  if (asJson) {
    console.log(JSON.stringify({ summary, unimportedFiles, lowest: rows.slice(0, top) }, null, 2))
  } else {
    console.log(formatWorkerBudgetNotice(maxWorkers, undefined, priority.priority))
    console.log(`src-coverage: ${summary.files}/${summary.totalDiskFiles} files imported (${summary.unimportedCount} unimported) | mean line=${summary.meanLinePct}% branch=${summary.meanBranchPct}% funcs=${summary.meanFuncsPct}% | branch<50%: ${summary.below50Branch}`)
    if (unimportedFiles.length > 0) {
      console.log(`Unimported disk files (${unimportedFiles.length}): ${unimportedFiles.join(', ')}`)
    }
    console.log('Lowest branch coverage files:')
    for (const row of rows.slice(0, top)) {
      console.log(`  branch=${String(row.branchPct).padStart(6)}%  line=${String(row.linePct).padStart(6)}%  ${row.file}`)
    }
  }
  process.exit(r.status ?? 1)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
