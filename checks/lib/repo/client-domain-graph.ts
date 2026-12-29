// client-domain-graph.ts — 强制 src/client/ 三层单向域拓扑守卫核（对齐 vendor/dsh/scripts/verify-client-domain-graph.ts）。
//
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
export const CLIENT_CONTRACT_DIRS = new Set(['contract', 'locales'])
export const CLIENT_ASSEMBLY_FILES = new Set(['apply.ts', 'index.ts', 'index.tsx'])
const ASSEMBLY_TARGETS = new Set([
  '.',
  'apply',
  'apply.ts',
  'apply.js',
  'apply.jsx',
  'index',
  'index.ts',
  'index.tsx',
  'index.js',
  'index.jsx',
])
const TOP_LEVEL_CONTRACT_TARGETS = new Set(['locales', 'locales.ts', 'locales.js'])
export interface ClientDomainGraphViolation {
  file: string
  line: number
  imported: string
  target: string
  reason: string
}
export interface RelativeSpecifier {
  specifier: string
  line: number
}
function listClientSources(clientDir: string): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      const rel = relative(clientDir, full).split(sep).join('/')
      if (entry.isSymbolicLink()) {
        throw new Error(`client-domain-graph: 禁止在 src/client/ 使用符号链接：${rel}`)
      }
      if (entry.isDirectory()) {
        walk(full)
      } else if (/\.tsx?$/.test(entry.name)) {
        out.push(rel)
      }
    }
  }
  walk(clientDir)
  if (out.length === 0) {
    throw new Error(`client-domain-graph: 未在 ${clientDir} 发现任何 .ts/.tsx 源码（防空语料假绿）`)
  }
  return out.sort()
}
function domainOf(rel: string): string {
  const ix = rel.indexOf('/')
  return ix === -1 ? '' : rel.slice(0, ix)
}
export function resolveClientImport(file: string, specifier: string, clientDir: string | null = null): string {
  if (clientDir) {
    const resolvedRoot = resolve(clientDir)
    const absTarget = resolve(resolvedRoot, posix.dirname(file), specifier)
    const relTarget = relative(resolvedRoot, absTarget).split(sep).join('/')
    return relTarget === '' ? '.' : relTarget
  }
  return posix.normalize(posix.join(posix.dirname(file), specifier))
}
export function extractRelativeSpecifiers(rel: string, sourceText: string): RelativeSpecifier[] {
  const kind = rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sf = ts.createSourceFile(rel, sourceText, ts.ScriptTarget.Latest, true, kind)
  const specs: RelativeSpecifier[] = []
  const record = (node: ts.Node | undefined): void => {
    if (!node || !(ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return
    const text = node.text
    if (!text.startsWith('.')) return
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    specs.push({ specifier: text, line: line + 1 })
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      record(node.moduleSpecifier)
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      record(node.moduleReference.expression)
    } else if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword
      const isRequireCall = ts.isIdentifier(node.expression) && node.expression.text === 'require'
      if (isDynamicImport || isRequireCall) record(node.arguments[0])
    }
    ts.forEachChild(node, visit)
  };
  visit(sf)
  return specs
}
export function collectClientDomainGraphViolations(clientDir: string): ClientDomainGraphViolation[] {
  if (!statSync(clientDir).isDirectory()) {
    throw new Error(`client-domain-graph: 目录不存在 ${clientDir}`)
  }
  const files = listClientSources(clientDir)
  const violations: ClientDomainGraphViolation[] = []
  for (const rel of files) {
    const fromDomain = domainOf(rel)
    const isAssembly = fromDomain === '' && CLIENT_ASSEMBLY_FILES.has(rel)
    if (isAssembly) continue
    const sourceText = readFileSync(join(clientDir, rel), 'utf8')
    for (const { specifier, line } of extractRelativeSpecifiers(rel, sourceText)) {
      const target = resolveClientImport(rel, specifier, clientDir)
      if (target === '..' || target.startsWith('../')) continue
      if (ASSEMBLY_TARGETS.has(target)) {
        violations.push({
          file: rel,
          line,
          imported: specifier,
          target,
          reason: `non-assembly file "${rel}" imports assembly entry "${target}" (only Layer 2 may host assembly)`,
        })
        continue;
      }
      const toDomain = domainOf(target)
      if (toDomain === '') {
        if (TOP_LEVEL_CONTRACT_TARGETS.has(target)) continue
        violations.push({
          file: rel,
          line,
          imported: specifier,
          target,
          reason: `non-assembly file "${rel}" imports top-level non-contract target "${target}" (only locales.ts is Layer 0 top-level)`,
        })
        continue;
      }
      if (CLIENT_CONTRACT_DIRS.has(toDomain)) continue
      if (fromDomain === toDomain) continue
      let reason
      if (fromDomain === '') {
        reason = `top-level non-assembly file imports domain "${toDomain}" (only apply.ts/index.ts may assemble)`
      } else if (CLIENT_CONTRACT_DIRS.has(fromDomain)) {
        reason = `Layer 0 "${fromDomain}/" imports domain "${toDomain}/" (lower layer must not depend on domains)`
      } else {
        reason = `domain "${fromDomain}" imports sibling domain "${toDomain}" (route shared API through contract/)`
      }
      violations.push({ file: rel, line, imported: specifier, target, reason })
    }
  }
  return violations
}
