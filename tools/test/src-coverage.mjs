#!/usr/bin/env node
// src-coverage.mjs — 按 packages/deep-research-pack/src/** 聚类的 per-file 覆盖率诊断雷达（D62 缺口收口）。
// 只作退化分支与死代码观察面，不立盲目 100% 硬阈值；零外部依赖，直接解析 Node V8 --experimental-test-coverage 文本表。
// 用法：node tools/test/src-coverage.mjs [--top=25] [--json]
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK_SRC = join(ROOT, 'packages', 'deep-research-pack', 'src')

/** 递归枚举 `packages/deep-research-pack/src` 下所有非 `.d.ts` 源码相对路径（形如 `src/...`）。 */
function listPackSrcFiles(dir = PACK_SRC, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) listPackSrcFiles(abs, acc)
    else if (/\.(?:ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      acc.push(relative(join(ROOT, 'packages', 'deep-research-pack'), abs).replace(/\\/g, '/'))
    }
  }
  return acc.sort()
}

/**
 * 从 `node --test --experimental-test-coverage` 输出提取 `packages/deep-research-pack/src/**` per-file 行。
 * @param {string} raw
 */
export function parseSrcCoverageTable(raw) {
  /** @type {Array<{ file: string, linePct: number, branchPct: number, funcsPct: number, uncoveredLines: string }>} */
  const rows = []
  const stack = []
  for (const line of String(raw ?? '').split('\n')) {
    const m = /^ℹ ( *)(.+?)\s*\|\s*([0-9.]*)\s*\|\s*([0-9.]*)\s*\|\s*([0-9.]*)\s*\|\s*(.*)$/.exec(line)
    if (!m) continue
    const depth = m[1].length
    const name = m[2].trim()
    if (name === 'file' || name === 'all files' || name.startsWith('-')) continue
    stack.length = depth
    stack[depth] = name
    if (m[3] === '' || m[4] === '' || m[5] === '') continue
    const full = stack.join('/')
    if (full.startsWith('packages/deep-research-pack/src/') && /\.(?:ts|tsx)$/.test(name)) {
      rows.push({
        file: full.slice('packages/deep-research-pack/'.length),
        linePct: Number(m[3]),
        branchPct: Number(m[4]),
        funcsPct: Number(m[5]),
        uncoveredLines: m[6].trim(),
      })
    }
  }
  return rows.sort((a, b) => a.branchPct - b.branchPct || a.linePct - b.linePct || a.file.localeCompare(b.file))
}

function main() {
  const topArg = process.argv.find((a) => a.startsWith('--top='))
  const top = topArg ? Math.max(1, Number(topArg.slice('--top='.length)) || 25) : 25
  const asJson = process.argv.includes('--json')
  const env = {
    ...process.env,
    TSX_TSCONFIG_PATH: join(ROOT, 'tsconfig.tsx.json'),
  }
  const r = spawnSync(
    process.execPath,
    [
      '--import', 'tsx/esm',
      '--import', './tests/cockpit/css-module-helpers.mjs',
      '--test', '--experimental-test-coverage', '--test-reporter=spec',
      'tests/run/**/*.spec.mjs', 'tests/cockpit/**/*.spec.mjs', 'tests/pack/**/*.spec.mjs', 'tests/contracts/**/*.spec.mjs',
    ],
    { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  const output = `${r.stdout ?? ''}\n${r.stderr ?? ''}`
  const rows = parseSrcCoverageTable(output)
  if (rows.length === 0) {
    console.error('src-coverage: 未解析到 packages/deep-research-pack/src/** 覆盖率行')
    process.exit(1)
  }
  const avg = (key) => Number((rows.reduce((s, row) => s + row[key], 0) / rows.length).toFixed(2))
  const coveredSet = new Set(rows.map((row) => row.file))
  const unimportedFiles = listPackSrcFiles().filter((file) => !coveredSet.has(file))
  const summary = {
    files: rows.length,
    totalDiskFiles: coveredSet.size + unimportedFiles.length,
    unimportedCount: unimportedFiles.length,
    meanLinePct: avg('linePct'),
    meanBranchPct: avg('branchPct'),
    meanFuncsPct: avg('funcsPct'),
    below50Branch: rows.filter((x) => x.branchPct < 50).length,
    exitCode: r.status ?? 1,
  }
  if (asJson) {
    console.log(JSON.stringify({ summary, unimportedFiles, lowest: rows.slice(0, top) }, null, 2))
  } else {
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
