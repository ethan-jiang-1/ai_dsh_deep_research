// client-domain-graph.ts — 强制 src/client/ 三层单向域拓扑守卫核（对齐 vendor/dsh/scripts/verify-client-domain-graph.ts）。
//
// 层级模型（低层严禁依赖高层，同层业务域严禁直连）：
//   Layer 0: contract/ + locales/ + 顶层共享字典（locales.ts）
//   Layer 1: 9 个独立业务域目录 <domain>/
//   Layer 2: 唯一装配层（apply.ts、index.ts、index.tsx）
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

/** Layer 0 公共契约与静态词典目录，可供所有上层导入，但自身禁止反向依赖业务域或装配层。 */
export const CLIENT_CONTRACT_DIRS = new Set(['contract', 'locales'])

/** Layer 2 顶层装配入口文件，仅允许此处跨业务域导入。 */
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

/** 一条域拓扑违规边。 */
export interface ClientDomainGraphViolation {
  file: string
  line: number
  imported: string
  target: string
  reason: string
}

/** 一条相对路径 module 引用（`rel` = client-relative 文件，`line` = 1-based 行号）。 */
export interface RelativeSpecifier {
  specifier: string
  line: number
}

/** 递归收集目录下全部 `.ts`/`.tsx` 源码相对路径（拒绝空目录与符号链接；不设 `.legacy.` 豁免——无台账的绕过口一律不认）。 */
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

/** 取 client-relative 路径的第一段目录名，顶层文件返回 `''`。 */
function domainOf(rel: string): string {
  const ix = rel.indexOf('/')
  return ix === -1 ? '' : rel.slice(0, ix)
}

/** 将一条相对 module specifier 规范化为相对 `src/client` 的 POSIX 路径（支持识别经 `../client/` 绕回目录）。 */
export function resolveClientImport(file: string, specifier: string, clientDir: string | null = null): string {
  if (clientDir) {
    const resolvedRoot = resolve(clientDir)
    const absTarget = resolve(resolvedRoot, posix.dirname(file), specifier)
    const relTarget = relative(resolvedRoot, absTarget).split(sep).join('/')
    return relTarget === '' ? '.' : relTarget
  }
  return posix.normalize(posix.join(posix.dirname(file), specifier))
}

/** 提取源码中所有静态/动态模块引用（可按谓词筛选相对路径或非相对别名）。 */
export function extractModuleSpecifiers(
  rel: string,
  sourceText: string,
  include: (specifier: string) => boolean = () => true,
): RelativeSpecifier[] {
  const kind = rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sf = ts.createSourceFile(rel, sourceText, ts.ScriptTarget.Latest, true, kind)
  const specs: RelativeSpecifier[] = []
  const record = (node: ts.Node | undefined): void => {
    if (!node || !(ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return
    const text = node.text
    if (!include(text)) return
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    specs.push({ specifier: text, line: line + 1 })
  }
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
  }
  visit(sf)
  return specs
}

/** 提取源码中所有相对路径模块引用（静态 import/re-export、动态 import()、import=、require()）。 */
export function extractRelativeSpecifiers(rel: string, sourceText: string): RelativeSpecifier[] {
  return extractModuleSpecifiers(rel, sourceText, text => text.startsWith('.'))
}

/**
 * 扫描 `src/client/` 目录，返回违反三层单向域拓扑的全部边。
 * @param clientDir - 待扫描的 `src/client` 绝对目录。
 */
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
