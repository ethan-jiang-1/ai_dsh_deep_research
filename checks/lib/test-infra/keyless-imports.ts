// keyless-imports.ts — 只读 import 检查（解析器 = typescript 包的 createSourceFile，纯函数
// 不执行任何东西）。移植自 ai_dsh_company tools/lib/keyless-imports.mjs@59551f2（2026-10-09
// layering 二代，用户拍板解析器路径 A）；typescript@6.0.3 是本仓既有 root devDep——keyless
// 判据 = 运行时禁子进程/网络/凭据（company 同款实践：npm 解析库在其 keyless 缝隙合法存活）。
//
// 能证明什么 / 不证明什么（company 原文边界照搬）：包内幕与 computed module name 不被证明
// （unresolvedImports 是观测不是认证）。返回的 unresolvedImports 只如实记录，白名单裁决归
// 消费方（tests/checks/test-infra/layering.test.ts）。
// 消费方：tests/checks/test-infra/layering.test.ts（解析级禁物 + import 闭包图）。
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const FORBIDDEN_MODULES = new Set(['child_process', 'http', 'https', 'net', 'dgram'])
// 0.3.0：vendor SessionData 原生有 `fork()` 方法与本地 `fork(state)` 函数；调用名扫描会把它们误判成
// child_process.fork。child_process 模块本身仍被 FORBIDDEN_MODULES 硬禁（import 级），真 fork 逃不出去，
// 故不再按调用名拦 `fork`。
const FORBIDDEN_CALLS = new Set(['spawn', 'spawnSync', 'execSync', 'execFile', 'execFileSync', 'fetch'])
const FORBIDDEN_DIRECT_CALLS = new Set(['exec'])

/** 可执行 import 的种类（静态 / 动态 `import()` / `require()`）。 */
export type KeylessImportKind = 'static' | 'dynamic' | 'require'

/** 一条 import 边。`isTypeOnly` = `import type` / `export type`（编译后零运行时痕迹）。 */
export interface KeylessImport {
  specifier: string
  kind: KeylessImportKind
  isTypeOnly?: boolean
}

/** `parseKeylessImports` 的解析报告（unresolvedImports 是观测，不是已证明安全）。 */
export interface KeylessImportReport {
  imports: KeylessImport[]
  forbiddenCalls: string[]
  unresolvedImports: string[]
  syntaxErrors: string[]
}

/** 解析源文本但不执行；字符串夹具与注释不算可执行 import/调用。 */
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
  // `import type ...` / `export type ...` 是**纯类型边**：编译后零运行时痕迹，不可能 spawn / 读凭据 / 开端口，
  // 因此不进 keyless 闭包图（否则把 `import type { ChildProcess } from 'node:child_process'` 这类
  // 合法类型引用误判成禁物）。值导入与动态 import 不受影响。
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
  // `parseDiagnostics` 是 TS 解析器的内部字段（公开 SourceFile 类型未声明）：用 `in` + Array.isArray 收窄，拒绝 any 逃生口。
  const parseDiagnostics: readonly ts.Diagnostic[] = 'parseDiagnostics' in source && Array.isArray(source.parseDiagnostics)
    ? source.parseDiagnostics
    : []
  return {
    imports, forbiddenCalls, unresolvedImports,
    syntaxErrors: parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')),
  }
}

/** 拒进程/网络内置 import（含 Node 无前缀写法）。 */
function isForbiddenKeylessModule(specifier: string): boolean {
  return FORBIDDEN_MODULES.has(specifier.replace(/^node:/, '').split('/')[0] ?? '')
}

const inside = (root: string, path: string): boolean => {
  const part = relative(root, path)
  return part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part)
}

/** 只解析本地字面量模块引用；包名留在这张有界图之外。 */
export function localImportPath(file: string, specifier: string): string | undefined {
  if (specifier.startsWith('file:')) return fileURLToPath(specifier)
  if (!specifier.startsWith('.') && !isAbsolute(specifier)) return undefined
  return resolve(dirname(file), specifier.replace(/[?#].*$/, ''))
}

/**
 * 逐个访问可达的本地文件一次（跟随静态/动态字面量与再导出）。默认只读字节与真实路径；
 * 注入 reader 可跑纯夹具图。返回的 unresolved 表达式是观测，不是已证明安全的依赖。
 */
/** 图内违规（local dependency 越界 / 不可读 / 禁物调用）。 */
export interface KeylessGraphViolation {
  file: string
  reason: string
  chain: string[]
}

/** 图内未解析 import 表达式（观测：白名单裁决归消费方）。 */
export interface KeylessUnresolvedImport {
  file: string
  expression: string
}

/** `inspectKeylessGraph` 的注入面（缺省 = 真 fs；注入 reader 可跑纯夹具图）。 */
export interface InspectKeylessGraphOptions {
  libRoot: string
  readSource?: (file: string) => string
  canonicalPath?: (file: string) => string
}

/** 不可读错误的文案（非 Error 抛出物也给可读文本）。 */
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
    /* canonicalPath 先于 containment 应用：文件系统别名不能让外部依赖看起来像图内文件。 */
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
    // CSS Modules 等样式表资产不含 JS import / 调用，确认在图边界内且可读即可放行。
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
