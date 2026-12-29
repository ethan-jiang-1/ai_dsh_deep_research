// 减法契约：scripts / dev / tests / pack src 里不得留下未使用的 import binding 或未导出的顶层声明。
//
// 的重构残留 decompressLog 都逃过了所有门禁；jscpd 一次性扫出 3% 重复面但没人消费。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCOPES = [
  join(ROOT, 'checks'),
  join(ROOT, 'probes'),
  join(ROOT, 'tools'),
  join(ROOT, 'tests'),
  join(ROOT, 'packages', 'deep-research-pack', 'src'),
]
const SKIP_DIRS = new Set(['node_modules', '.git', 'fixtures', '_tmp'])
function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue
    const path = join(dir, ent.name)
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name)) sourceFiles(path, out)
    } else if (/\.(mjs|ts|tsx)$/.test(ent.name) && !ent.name.endsWith('.d.ts')) {
      out.push(path)
    }
  }
  return out
}
function kindOf(file: string): ts.ScriptKind {
  return file.endsWith('.tsx') ? ts.ScriptKind.TSX : file.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS
}
function unusedIn(file: string, text: string): { imports: string[]; declarations: string[] } {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kindOf(file))
  const importNames = new Set<string>()
  const localDeclarations = new Set<string>()
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && statement.importClause) {
      const clause = statement.importClause
      if (clause.name) importNames.add(clause.name.text)
      if (clause.namedBindings) {
        if (ts.isNamespaceImport(clause.namedBindings)) importNames.add(clause.namedBindings.name.text)
        else for (const element of clause.namedBindings.elements) importNames.add(element.name.text)
      }
    }
    const exported = ts.canHaveModifiers(statement)
      && (ts.getModifiers(statement)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) === true)
    if (exported) continue
    if (ts.isFunctionDeclaration(statement) && statement.name) localDeclarations.add(statement.name.text)
    if ((ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement)
      || ts.isTypeAliasDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name) {
      localDeclarations.add(statement.name.text)
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) localDeclarations.add(declaration.name.text)
      }
    }
  }
  const counts = new Map<string, number>()
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return
    if (ts.isIdentifier(node)) counts.set(node.text, (counts.get(node.text) ?? 0) + 1)
    ts.forEachChild(node, visit)
  }
  visit(source)
  const imports = [...importNames].filter(name => (counts.get(name) ?? 0) === 0).sort()
  const declarations = [...localDeclarations]
    .filter(name => (counts.get(name) ?? 0) <= 1)
    .sort()
  return { imports, declarations }
}
test('减法契约：未使用 import / 未导出顶层声明的引用数为零', () => {
  const files = SCOPES.flatMap(scope => sourceFiles(scope))
  assert.ok(files.length >= 80, `防空语料：只扫到 ${files.length} 个源文件（范围收窄了？）`)
  const problems = []
  for (const file of files) {
    const { imports, declarations } = unusedIn(file, readFileSync(file, 'utf8'))
    for (const name of imports) problems.push(`${relative(ROOT, file)}: import ${name}`)
    for (const name of declarations) problems.push(`${relative(ROOT, file)}: declaration ${name}`)
  }
  assert.deepEqual(problems, [],
    `发现未使用的 import/顶层声明（清理后重跑；有副作用的初始化先人工确认）：\n${problems.join('\n')}`)
})
