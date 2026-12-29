// keyless-imports.ts — 只读 import 检查（解析器 = typescript 包的 createSourceFile，纯函数
// 不执行任何东西）。移植自 ai_dsh_company tools/lib/keyless-imports.mjs@59551f2（2026-10-09
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
const FORBIDDEN_MODULES = new Set(['child_process', 'http', 'https', 'net', 'dgram'])
const FORBIDDEN_CALLS = new Set(['spawn', 'spawnSync', 'execSync', 'execFile', 'execFileSync', 'fetch'])
const FORBIDDEN_DIRECT_CALLS = new Set(['exec'])
export type KeylessImportKind = 'static' | 'dynamic' | 'require'
export interface KeylessImport {
  specifier: string
  kind: KeylessImportKind
  isTypeOnly?: boolean
}
export interface KeylessImportReport {
  imports: KeylessImport[]
  forbiddenCalls: string[]
  unresolvedImports: string[]
  syntaxErrors: string[]
}
export function parseKeylessImports(text: string, fileName = 'module.mjs'): KeylessImportReport {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true)
  const imports: KeylessImport[] = []
  const forbiddenCalls: string[] = []
  const unresolvedImports: string[] = []
  const add = (argument: ts.Node | undefined, kind: KeylessImportKind, isTypeOnly = false): void => {
    if (argument && ts.isStringLiteralLike(argument)) {
      imports.push(isTypeOnly ? { specifier: argument.text, kind, isTypeOnly: true } : { specifier: argument.text, kind })
    } else unresolvedImports.push(argument?.getText(source) ?? '<missing>')
  }
  const isTypeOnly = (node: ts.Node): boolean => {
    if (ts.isImportDeclaration(node)) return node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
    if (ts.isExportDeclaration(node)) return node.isTypeOnly
    return false
  }
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) add(node.moduleSpecifier, 'static', isTypeOnly(node))
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression
      if (callee.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0], 'dynamic')
      else if (ts.isIdentifier(callee) && callee.text === 'require') add(node.arguments[0], 'require')
      const name = ts.isIdentifier(callee) ? callee.text
        : ts.isPropertyAccessExpression(callee) ? callee.name.text
          : ts.isElementAccessExpression(callee) && ts.isStringLiteralLike(callee.argumentExpression)
            ? callee.argumentExpression.text : undefined
      const forbidden = name !== undefined && (ts.isIdentifier(callee)
        ? FORBIDDEN_DIRECT_CALLS.has(name) || FORBIDDEN_CALLS.has(name)
        : FORBIDDEN_CALLS.has(name))
      if (forbidden) forbiddenCalls.push(name)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  const parseDiagnostics: readonly ts.Diagnostic[] = 'parseDiagnostics' in source && Array.isArray(source.parseDiagnostics)
    ? source.parseDiagnostics
    : []
  return {
    imports, forbiddenCalls, unresolvedImports,
    syntaxErrors: parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')),
  }
}
function isForbiddenKeylessModule(specifier: string): boolean {
  return FORBIDDEN_MODULES.has(specifier.replace(/^node:/, '').split('/')[0] ?? '')
}
const inside = (root: string, path: string): boolean => {
  const part = relative(root, path)
  return part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part)
}
export function localImportPath(file: string, specifier: string): string | undefined {
  if (specifier.startsWith('file:')) return fileURLToPath(specifier)
  if (!specifier.startsWith('.') && !isAbsolute(specifier)) return undefined
  return resolve(dirname(file), specifier.replace(/[?#].*$/, ''))
}
export interface KeylessGraphViolation {
  file: string
  reason: string
  chain: string[]
}
export interface KeylessUnresolvedImport {
  file: string
  expression: string
}
export interface InspectKeylessGraphOptions {
  libRoot: string
  readSource?: (file: string) => string
  canonicalPath?: (file: string) => string
}
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
export function inspectKeylessGraph(entries: readonly string[], {
  libRoot,
  readSource = (file: string) => readFileSync(file, 'utf8'),
  canonicalPath = (file: string) => realpathSync(file),
}: InspectKeylessGraphOptions): { files: string[]; violations: KeylessGraphViolation[]; unresolvedImports: KeylessUnresolvedImport[] } {
  const root = canonicalPath(resolve(libRoot))
  const visited = new Set<string>()
  const violations: KeylessGraphViolation[] = []
  const unresolvedImports: KeylessUnresolvedImport[] = []
  const visit = (candidate: string, chain: string[]): void => {
    let file: string
    try {
      file = canonicalPath(candidate)
    } catch (error) {
      violations.push({ file: candidate, reason: `unreadable local dependency: ${errorMessageOf(error)}`, chain: [...chain, candidate] })
      return
    }
    const report = (reason: string): void => { violations.push({ file, reason, chain: [...chain, file] }) }
    if (!inside(root, file)) { report('local dependency leaves the graph root'); return }
    if (visited.has(file)) return
    visited.add(file)
    let text: string
    try {
      text = readSource(file)
    } catch (error) {
      report(`unreadable local dependency: ${errorMessageOf(error)}`)
      return
    }
    if (/\.css$/i.test(file)) return
    const parsed = parseKeylessImports(text, file)
    for (const error of parsed.syntaxErrors) report(`syntax error: ${error}`)
    for (const name of parsed.forbiddenCalls) report(`forbidden runtime call: ${name}`)
    for (const expression of parsed.unresolvedImports) unresolvedImports.push({ file, expression })
    for (const { specifier, isTypeOnly } of parsed.imports) {
      if (isTypeOnly === true) continue // 纯类型边：编译后零运行时痕迹
      if (isForbiddenKeylessModule(specifier)) report(`forbidden builtin: ${specifier}`)
      const target = localImportPath(file, specifier)
      if (target !== undefined) visit(target, [...chain, file])
    }
  }
  for (const entry of entries) visit(resolve(entry), [])
  return { files: [...visited], violations, unresolvedImports }
}
