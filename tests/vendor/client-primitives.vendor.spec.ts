// 客户端上游原语导出契约守卫（vendor 源码契约层，跑 `pnpm test:vendor`）。
//
// 为什么需要：驾驶舱复用 `@deepseek-ai/dsh-client-ui-primitives` 与 `@deepseek-ai/dsh-client-ui-slots`
// 以保证原生视觉一致性与 `--dsw-*` token 对齐；上游 `dsh-doc/references/practices.md` 提醒原语包
// 随小版本可能移除或改签导出（例如 0.2.2-alpha.2 移除 `useAnchoredPosition`）。本测试用真实
// TypeScript TypeChecker 对比 `src/client/**` 的全部运行时导入与 `vendor/dsh` 真实值导出，
// 在换 pin 当刻秒级暴露破坏性改动，零手抄影子清单。
//
// 负例留证 2026-12-07：向 synthetic 扫描输入注入已于 0.2.2-alpha.2 移除的 `useAnchoredPosition`
// → `missingClientPrimitivesExports` 命中并返回缺席符号；真仓输入 0 缺席 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLIENT_SRC = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client')

const WATCHED_PACKAGES = {
  // 0.3.0：客户端包根 src/index.ts 已改为 Host 空壳（只有 apply）；真实值导出在 src/client/index.ts。
  '@deepseek-ai/dsh-client-ui-primitives': join(ROOT, 'vendor', 'dsh', 'packages', 'client', 'ui-primitives', 'src', 'client', 'index.ts'),
  '@deepseek-ai/dsh-client-ui-slots': join(ROOT, 'vendor', 'dsh', 'packages', 'client', 'ui-slots', 'src', 'client', 'index.ts'),
}

function walkTs(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkTs(abs))
    else if (/\.(?:ts|tsx)$/.test(entry.name)) out.push(abs)
  }
  return out.sort()
}

function extractRuntimeImports(
  filePath: string,
  sourceText: string,
  packageNames: ReadonlySet<string>,
): Array<{ pkg: string; name: string; file: string }> {
  const kind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, false, kind)
  const imports: Array<{ pkg: string; name: string; file: string }> = []
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt)) continue
    if (!ts.isStringLiteral(stmt.moduleSpecifier)) continue
    const rawPkg = stmt.moduleSpecifier.text
    // 0.3.0：运行时值导入走 `/client` 子路径；归一回包根名与 vendor 值导出表对齐。
    const pkg = rawPkg.endsWith('/client') ? rawPkg.slice(0, -'/client'.length) : rawPkg
    if (!packageNames.has(pkg)) continue
    const clause = stmt.importClause
    if (clause === undefined || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue
    const bindings = clause.namedBindings
    if (bindings !== undefined && ts.isNamedImports(bindings)) {
      for (const spec of bindings.elements) {
        if (spec.isTypeOnly) continue
        const exportedName = (spec.propertyName ?? spec.name).text
        imports.push({ pkg, name: exportedName, file: filePath })
      }
    }
  }
  return imports
}

function resolveVendorValueExports(entryMap: Record<string, string>): Map<string, Set<string>> {
  const entryPaths = Object.values(entryMap)
  const program = ts.createProgram(entryPaths, {
    target: ts.ScriptTarget.ES2024,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    allowImportingTsExtensions: true,
    skipLibCheck: true,
    noEmit: true,
  })
  const checker = program.getTypeChecker()
  const result = new Map<string, Set<string>>()
  for (const [pkg, entryPath] of Object.entries(entryMap)) {
    const sf = program.getSourceFile(entryPath)
    assert.ok(sf !== undefined, `无法加载 vendor 入口：${entryPath}`)
    const moduleSymbol = checker.getSymbolAtLocation(sf)
    assert.ok(moduleSymbol !== undefined, `无法解析模块符号：${entryPath}`)
    const valueNames = new Set<string>()
    for (const sym of checker.getExportsOfModule(moduleSymbol)) {
      const target = (sym.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(sym) : sym
      if ((target.flags & ts.SymbolFlags.Value) !== 0) {
        valueNames.add(sym.getName())
      }
    }
    result.set(pkg, valueNames)
  }
  return result
}

function findMissingExports(
  imports: ReadonlyArray<{ pkg: string; name: string; file: string }>,
  vendorExports: Map<string, Set<string>>,
): Array<{ pkg: string; name: string; file: string }> {
  return imports.filter(({ pkg, name }) => !(vendorExports.get(pkg)?.has(name) ?? false))
}

const vendorExports = resolveVendorValueExports(WATCHED_PACKAGES)

test('client-primitives ①：src/client 运行时导入的全部 ui-primitives / ui-slots 符号均真实存在于 vendor/dsh 值导出', () => {
  const pkgSet = new Set(Object.keys(WATCHED_PACKAGES))
  const files = walkTs(CLIENT_SRC)
  assert.ok(files.length >= 20, `防空语料：src/client 源文件数过少（${files.length}）`)
  const allImports = files.flatMap(file => extractRuntimeImports(file, readFileSync(file, 'utf8'), pkgSet))
  const primitivesCount = allImports.filter(item => item.pkg === '@deepseek-ai/dsh-client-ui-primitives').length
  assert.ok(primitivesCount >= 10, `防空语料：ui-primitives 运行时导入数过少（${primitivesCount}）`)
  const missing = findMissingExports(allImports, vendorExports)
  assert.deepEqual(
    missing,
    [],
    `客户端导入了 vendor/dsh 已移除或非值导出的符号：${missing.map(m => `${m.pkg}#${m.name} (${m.file})`).join(', ')}`,
  )
})

test('client-primitives ②（负控）：导入已移除的 0.2.2 符号 useAnchoredPosition 与纯类型 PropsLocale 均必红', () => {
  const pkgSet = new Set(Object.keys(WATCHED_PACKAGES))
  const badImports = extractRuntimeImports(
    'synthetic.tsx',
    [
      "import { Button, useAnchoredPosition } from '@deepseek-ai/dsh-client-ui-primitives/client'",
      "import { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'",
    ].join('\n'),
    pkgSet,
  )
  const missing = findMissingExports(badImports, vendorExports)
  assert.deepEqual(
    missing.map(m => `${m.pkg}#${m.name}`),
    [
      '@deepseek-ai/dsh-client-ui-primitives#useAnchoredPosition',
      '@deepseek-ai/dsh-client-ui-slots#PropsLocale',
    ],
  )
})
