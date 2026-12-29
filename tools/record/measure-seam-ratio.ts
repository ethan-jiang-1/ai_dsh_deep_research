#!/usr/bin/env node
// measure-seam-ratio.ts — 诚实遥测：公开 Seam import 占比（静态 + 动态，排除伪桶）与公平纯代码自重比。
//
// 口径原则（RS7 反 Goodhart）：
//   1. 公开入口从 packages/deep-research-pack/package.json#exports 实时派生（零手抄影子清单）；
//   2. 同时统计静态 `from` 与动态 `import()` / `vi.mock()`；
//   3. 单列内部门面（lib/run/run-{bundle,delivery,client}.ts），并拦截未发布聚合桶 src/public-api.ts；
//   4. 代码自重比对 prod 与 tests+checks(+probes+tools) 双侧同等剔除空行与注释（不设刷分式 exit-1 阈值）。
//
// 用法：node --import tsx/esm tools/record/measure-seam-ratio.ts
// 退出码：0 = 遥测完成；1 = 检出未发布伪桶 public-api.ts 或扫描语料为空。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK_DIR = join(ROOT, 'packages', 'deep-research-pack')
const PACK_SRC = join(PACK_DIR, 'src')

const INTERNAL_FACADES = new Set([
  'lib/run/run-bundle.ts',
  'lib/run/run-delivery.ts',
  'lib/run/run-client.ts',
])
const FORBIDDEN_BARRELS = new Set(['public-api.ts'])
const SOURCE_EXT_RE = /\.(?:ts|tsx|mjs|cjs|js)$/

function walkSourceFiles(dir: string, skipAbs?: ReadonlySet<string>): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === '.DS_Store') continue
    const abs = join(dir, ent.name)
    if (skipAbs?.has(abs)) continue
    if (ent.isDirectory()) out.push(...walkSourceFiles(abs, skipAbs))
    else if (SOURCE_EXT_RE.test(ent.name)) out.push(abs)
  }
  return out
}

function derivePackageExportSources(): Set<string> {
  const raw: unknown = JSON.parse(readFileSync(join(PACK_DIR, 'package.json'), 'utf8'))
  if (typeof raw !== 'object' || raw === null || !('exports' in raw)) {
    throw new Error('packages/deep-research-pack/package.json 缺 exports')
  }
  const exportsObj = (raw as { exports: unknown }).exports
  if (typeof exportsObj !== 'object' || exportsObj === null) {
    throw new Error('packages/deep-research-pack/package.json#exports 不是对象')
  }
  const sources = new Set<string>()
  for (const entry of Object.values(exportsObj as Record<string, unknown>)) {
    const target = typeof entry === 'string'
      ? entry
      : (typeof entry === 'object' && entry !== null && 'default' in entry && typeof (entry as { default: unknown }).default === 'string'
        ? (entry as { default: string }).default
        : null)
    if (target === null || !/^\.\/lib\/[^/]+\.js$/.test(target)) continue
    const stem = target.slice('./lib/'.length, -'.js'.length)
    const direct = `${stem}.ts`
    const nested = `${stem}/index.ts`
    if (existsSync(join(PACK_SRC, direct))) sources.add(direct)
    else if (existsSync(join(PACK_SRC, nested))) sources.add(nested)
  }
  return sources
}

/**
 * 统计单个源码文件的总行数与公平纯代码行数（剔除空行与 //、/* *\/ 注释；保留字符串与模板字面量）。
 */
function countLines(text: string): { raw: number; code: number } {
  const raw = text.length === 0 ? 0 : text.split('\n').length
  let code = 0
  let inBlock = false
  let inLine = false
  let quote: '"' | "'" | '`' | null = null
  let escaped = false
  let lineHasCode = false

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? ''
    const next = text[i + 1] ?? ''
    if (ch === '\n') {
      if (lineHasCode) code += 1
      lineHasCode = false
      inLine = false
      escaped = false
      continue
    }
    if (inLine) continue
    if (inBlock) {
      if (ch === '*' && next === '/') {
        inBlock = false
        i += 1
      }
      continue
    }
    if (quote !== null) {
      if (escaped) { escaped = false; continue }
      if (ch === '\\') { escaped = true; continue }
      if (ch === quote) quote = null
      if (ch.trim() !== '') lineHasCode = true
      continue
    }
    if (ch === '/' && next === '/') {
      inLine = true
      i += 1
      continue
    }
    if (ch === '/' && next === '*') {
      inBlock = true
      i += 1
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      lineHasCode = true
      continue
    }
    if (ch.trim() !== '') lineHasCode = true
  }
  if (lineHasCode) code += 1
  return { raw, code }
}

function summarizeTree(dirs: readonly string[], skipAbs?: ReadonlySet<string>): { files: number; raw: number; code: number } {
  let files = 0
  let raw = 0
  let code = 0
  for (const dir of dirs) {
    for (const file of walkSourceFiles(dir, skipAbs)) {
      files += 1
      const c = countLines(readFileSync(file, 'utf8'))
      raw += c.raw
      code += c.code
    }
  }
  return { files, raw, code }
}

const STATIC_IMPORT_RE = /\bfrom\s+['"]([^'"]*?)packages\/deep-research-pack\/src\/([^'"]+)['"]/g
const DYNAMIC_IMPORT_RE = /\b(?:import|vi\.mock)\s*\(\s*['"]([^'"]*?)packages\/deep-research-pack\/src\/([^'"]+)['"]/g

function scanImports(dir: string, realExports: ReadonlySet<string>) {
  let staticTotal = 0
  let dynamicTotal = 0
  let exportHits = 0
  let facadeHits = 0
  let barrelHits = 0
  let internalHits = 0
  let filesWithPackImports = 0
  let filesPurePublic = 0

  for (const file of walkSourceFiles(dir)) {
    const text = readFileSync(file, 'utf8')
    const fileHits: string[] = []
    for (const m of text.matchAll(STATIC_IMPORT_RE)) {
      staticTotal += 1
      fileHits.push(m[2] ?? '')
    }
    for (const m of text.matchAll(DYNAMIC_IMPORT_RE)) {
      dynamicTotal += 1
      fileHits.push(m[2] ?? '')
    }
    if (fileHits.length === 0) continue
    filesWithPackImports += 1
    let touchesInternal = false
    for (const target of fileHits) {
      if (FORBIDDEN_BARRELS.has(target)) {
        barrelHits += 1
        touchesInternal = true
      } else if (realExports.has(target)) {
        exportHits += 1
      } else if (INTERNAL_FACADES.has(target)) {
        facadeHits += 1
      } else {
        internalHits += 1
        touchesInternal = true
      }
    }
    if (!touchesInternal) filesPurePublic += 1
  }
  return {
    total: staticTotal + dynamicTotal,
    staticTotal,
    dynamicTotal,
    exportHits,
    facadeHits,
    barrelHits,
    internalHits,
    filesWithPackImports,
    filesPurePublic,
  }
}

const realExports = derivePackageExportSources()
const barrelExists = [...FORBIDDEN_BARRELS].filter(rel => existsSync(join(PACK_SRC, rel)))
const testsScan = scanImports(join(ROOT, 'tests'), realExports)
const checksScan = scanImports(join(ROOT, 'checks'), realExports)

const pct = (n: number, d: number): string => (d === 0 ? '0.0%' : `${((n / d) * 100).toFixed(1)}%`)

const testsSeam = testsScan.exportHits + testsScan.facadeHits
console.log(`package.json#exports runtime entries: ${realExports.size}`)
console.log(
  `tests/ seam imports (non-barrel): ${testsSeam}/${testsScan.total} = ${pct(testsSeam, testsScan.total)}`
  + ` [static=${testsScan.staticTotal}, dynamic=${testsScan.dynamicTotal};`
  + ` exports=${testsScan.exportHits} (${pct(testsScan.exportHits, testsScan.total)}),`
  + ` run-facades=${testsScan.facadeHits} (${pct(testsScan.facadeHits, testsScan.total)}),`
  + ` forbidden-barrel=${testsScan.barrelHits},`
  + ` internal=${testsScan.internalHits} (${pct(testsScan.internalHits, testsScan.total)})]`,
)
console.log(`tests/ files without internal pack imports: ${testsScan.filesPurePublic}/${testsScan.filesWithPackImports} = ${pct(testsScan.filesPurePublic, testsScan.filesWithPackImports)}`)
console.log(
  `checks/ seam imports (info): ${checksScan.exportHits + checksScan.facadeHits}/${checksScan.total} = ${pct(checksScan.exportHits + checksScan.facadeHits, checksScan.total)}`
  + ` [static=${checksScan.staticTotal}, dynamic=${checksScan.dynamicTotal}, forbidden-barrel=${checksScan.barrelHits}]`,
)

const skipBuild = new Set([join(PACK_DIR, 'lib'), join(ROOT, 'mcp', 'lib')])
const prod = summarizeTree([PACK_SRC, join(ROOT, 'mcp', 'src')], skipBuild)
const testsChecks = summarizeTree([join(ROOT, 'tests'), join(ROOT, 'mcp', 'tests'), join(ROOT, 'checks')], skipBuild)
const probesTools = summarizeTree([join(ROOT, 'probes'), join(ROOT, 'tools')], skipBuild)
const ratio = (n: number, d: number): string => (d === 0 ? '0.00x' : `${(n / d).toFixed(2)}x`)

console.log(`LOC prod (pack/src + mcp/src): ${prod.files} files, ${prod.raw} raw, ${prod.code} code`)
console.log(`LOC tests+checks (tests + mcp/tests + checks): ${testsChecks.files} files, ${testsChecks.raw} raw, ${testsChecks.code} code`)
console.log(`LOC probes+tools (probes + tools): ${probesTools.files} files, ${probesTools.raw} raw, ${probesTools.code} code`)
console.log(`fair code-only ratio (tests+checks)/prod: ${ratio(testsChecks.code, prod.code)} (raw: ${ratio(testsChecks.raw, prod.raw)})`)
console.log(`fair code-only ratio (tests+checks+probes+tools)/prod: ${ratio(testsChecks.code + probesTools.code, prod.code)}`)

if (barrelExists.length > 0 || testsScan.barrelHits > 0 || checksScan.barrelHits > 0) {
  console.error(`FAIL: forbidden unpublished barrel detected (${barrelExists.join(', ') || 'referenced'}; tests=${testsScan.barrelHits}, checks=${checksScan.barrelHits})`)
  process.exit(1)
}
if (realExports.size === 0 || testsScan.total === 0) {
  console.error('FAIL: empty corpus (exports or tests imports is 0)')
  process.exit(1)
}
