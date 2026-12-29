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
import ts from 'typescript'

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
  const exportsObj = raw.exports
  if (typeof exportsObj !== 'object' || exportsObj === null || Array.isArray(exportsObj)) {
    throw new Error('packages/deep-research-pack/package.json#exports 不是对象')
  }
  const sources = new Set<string>()
  for (const [, entry] of Object.entries(exportsObj)) {
    let target: string | null = null
    if (typeof entry === 'string') {
      target = entry
    } else if (typeof entry === 'object' && entry !== null) {
      const defaultVal: unknown = Reflect.get(entry, 'default')
      if (typeof defaultVal === 'string') target = defaultVal
    }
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
 * 统计单个源码文件的总行数与公平纯代码行数（复用 TypeScript Scanner 剔除空行与注释；保留正则/字符串/模板字面量）。
 */
function countLines(text: string): { raw: number; code: number } {
  const raw = text.length === 0 ? 0 : text.split('\n').length
  if (raw === 0) return { raw: 0, code: 0 }
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.JSX, text)
  const lineStarts: number[] = [0]
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') lineStarts.push(i + 1)
  }
  const lineIndexOf = (pos: number): number => {
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if ((lineStarts[mid] ?? 0) <= pos) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  const codeLines = new Set<number>()
  let prevToken = ts.SyntaxKind.Unknown
  while (true) {
    let token = scanner.scan()
    if (token === ts.SyntaxKind.SlashToken || token === ts.SyntaxKind.SlashEqualsToken) {
      const canStartRegex = prevToken === ts.SyntaxKind.Unknown
        || prevToken === ts.SyntaxKind.OpenParenToken
        || prevToken === ts.SyntaxKind.OpenBracketToken
        || prevToken === ts.SyntaxKind.OpenBraceToken
        || prevToken === ts.SyntaxKind.CommaToken
        || prevToken === ts.SyntaxKind.SemicolonToken
        || prevToken === ts.SyntaxKind.ColonToken
        || prevToken === ts.SyntaxKind.QuestionToken
        || prevToken === ts.SyntaxKind.EqualsToken
        || prevToken === ts.SyntaxKind.ReturnKeyword
        || prevToken === ts.SyntaxKind.ExclamationToken
        || prevToken === ts.SyntaxKind.AmpersandAmpersandToken
        || prevToken === ts.SyntaxKind.BarBarToken
      if (canStartRegex) token = scanner.reScanSlashToken()
    }
    if (token === ts.SyntaxKind.EndOfFileToken) break
    const tokenStart = scanner.getTokenStart()
    const startLine = lineIndexOf(tokenStart)
    const endPos = Math.max(tokenStart, scanner.getTokenEnd() - 1)
    const endLine = lineIndexOf(endPos)
    for (let ln = startLine; ln <= endLine; ln += 1) codeLines.add(ln)
    prevToken = token
  }
  return { raw, code: codeLines.size }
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
