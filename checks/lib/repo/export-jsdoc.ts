// export-jsdoc.ts — 包公开导出 JSDoc 完备性守卫核（镜像 vendor/dsh/scripts/verify-export-jsdoc.ts）。
//
// 校验所有通过 `package.json#exports` 可达的非协议导出（协议保留词：Config / inject / name / reusable / apply）：
// - 函数 / 可调用 const / 类公有方法：必须有说明散文、每个非豁免形参的 `@param`，以及非 void 返回类型的 `@returns`；
// - 类 / 接口 / type / enum / namespace / 数据 const：必须有说明散文；
// - 支持 `restrictedPackages` 语义：未开放 `./src/*` 的包仅检查从 `exports` 可达的公开导出，不误伤内部模块。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { checkScope, declarationName } from './export-jsdoc-scan.ts'
import { isRecord } from '../shared/unknown-readers.ts'

/** `exports` 字段的目标串：字符串原样、数组取元素、对象取 values（其余形态 → 空表，仍按受限包处理）。 */
export function exportTargetsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) {
    const items: readonly unknown[] = value
    return items.flatMap(exportTargetsOf)
  }
  if (!isRecord(value)) return []
  return Object.values(value).flatMap(exportTargetsOf)
}

function resolveSourceEntry(scanRoot: string, packageDir: string, target: string): string | undefined {
  if (target.includes('*')) return undefined
  let stem: string
  if (target.startsWith('./lib/types/') && target.endsWith('.d.ts')) {
    stem = target.slice('./lib/types/'.length, -'.d.ts'.length)
  } else if (target.startsWith('./lib/') && target.endsWith('.js')) {
    stem = target.slice('./lib/'.length, -'.js'.length)
  } else {
    return undefined
  }
  const candidates = [`src/${stem}.ts`, `src/${stem}.tsx`, `src/${stem}/index.ts`, `src/${stem}/index.tsx`]
  for (const cand of candidates) {
    const rel = `${packageDir}/${cand}`
    if (existsSync(resolve(scanRoot, rel))) return rel
  }
  return undefined
}

/**
 * 声明所属源文件：类型上非空，但合成节点在运行时仍可能缺席——
 * 走函数边界保留运行时判空（缺席即跳过，不猜也不崩），而不是信任类型。
 */
function sourceFileOf(declaration: ts.Declaration): ts.SourceFile | undefined {
  return declaration.getSourceFile()
}

function discoverPackageDirs(scanRoot: string): string[] {
  const pkgRoot = resolve(scanRoot, 'packages')
  if (!existsSync(pkgRoot)) return []
  const dirs: string[] = []
  const walk = (dir: string): void => {
    if (existsSync(join(dir, 'package.json'))) {
      dirs.push(relative(scanRoot, dir).split(sep).join('/'))
      return;
    }
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name === 'node_modules' || ent.name === 'lib') continue
      walk(join(dir, ent.name))
    }
  }
  walk(pkgRoot)
  return dirs.sort()
}

function collectPackageSources(scanRoot: string, packageDirs: string[]): string[] {
  const files: string[] = []
  for (const pkgDir of packageDirs) {
    const srcRoot = resolve(scanRoot, pkgDir, 'src')
    if (!existsSync(srcRoot)) continue
    const walk = (dir: string): void => {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, ent.name)
        if (ent.isDirectory()) walk(full)
        else if (/\.tsx?$/.test(ent.name)) files.push(relative(scanRoot, full).split(sep).join('/'))
      }
    }
    walk(srcRoot)
  }
  return files.sort()
}

function restrictedPublicNames(
  scanRoot: string,
  packageDirs: string[],
  program: ts.Program,
  checker: ts.TypeChecker,
  violations: string[],
): { restrictedPackages: Set<string>; namesByFile: Map<string, Set<string>>; resolvedEntryCount: number } {
  const restrictedPackages = new Set<string>()
  const namesByFile = new Map<string, Set<string>>()
  let resolvedEntryCount = 0
  for (const packageDir of packageDirs) {
    const manifestPath = resolve(scanRoot, packageDir, 'package.json')
    if (!existsSync(manifestPath)) continue
    const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const exportsField: unknown = isRecord(manifest) ? manifest.exports : undefined
    if (!exportsField) continue
    if (isRecord(exportsField) && exportsField['./src/*'] !== undefined) continue
    restrictedPackages.add(packageDir)
    const entries = new Set<string>()
    for (const target of exportTargetsOf(exportsField)) {
      const resolved = resolveSourceEntry(scanRoot, packageDir, target)
      if (resolved !== undefined) {
        entries.add(resolved)
        resolvedEntryCount += 1
        continue
      }
      if (typeof target !== 'string') continue
      // fail-closed：任何声明目标（.d.ts，含通配符）都必须能逐一映射到 src/；否则该 exports 子路径的
      // 公开导出会静默逃出 JSDoc 校验。图片/locale/补丁等非声明目标不参与本判据。
      if (target.includes('*') && target.endsWith('.d.ts')) {
        violations.push(`${packageDir}/package.json: exports 声明目标 '${target}' 含通配符，无法逐一校验 JSDoc`)
        continue
      }
      if (!target.includes('*') && (target.endsWith('.d.ts') || (target.startsWith('./lib/') && target.endsWith('.js')))) {
        violations.push(`${packageDir}/package.json: exports 目标 '${target}' 无法映射到 src/ 源文件`)
      }
    }
    const addName = (rel: string, name: string): void => {
      if (!name || !rel.startsWith(`${packageDir}/src/`)) return
      const existing = namesByFile.get(rel) ?? new Set()
      existing.add(name)
      namesByFile.set(rel, existing)
    };
    const visitedSymbols = new Set<ts.Symbol>()
    const recordSymbol = (sym: ts.Symbol | undefined, forceDefault = false): void => {
      if (!sym || visitedSymbols.has(sym)) return
      visitedSymbols.add(sym)
      const target = (sym.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(sym) : sym
      const decls = [...(sym.declarations ?? []), ...(target.declarations ?? [])]
      const symIsDefault = forceDefault || sym.getName() === 'default' || target.getName() === 'default'
      for (const declaration of decls) {
        if (ts.isSourceFile(declaration)) {
          const modSym = checker.getSymbolAtLocation(declaration)
          if (modSym) {
            for (const child of checker.getExportsOfModule(modSym)) recordSymbol(child, false)
          }
          continue
        }
        const sf = sourceFileOf(declaration)
        if (sf === undefined) continue
        const rel = relative(scanRoot, sf.fileName).split(sep).join('/')
        if (ts.isExportAssignment(declaration) || symIsDefault) addName(rel, 'default')
        const declName = declarationName(declaration)
        if (declName) addName(rel, declName)
      }
    }
    for (const entry of entries) {
      const source = program.getSourceFile(resolve(scanRoot, entry))
      const moduleSymbol = source && checker.getSymbolAtLocation(source)
      if (!source || !moduleSymbol) {
        violations.push(`${packageDir}/package.json: exports 入口 '${entry}' 无法解析模块符号（fail-closed）`)
        continue
      }
      for (const exported of checker.getExportsOfModule(moduleSymbol)) {
        recordSymbol(exported, exported.getName() === 'default')
      }
    }
  }
  return { restrictedPackages, namesByFile, resolvedEntryCount }
}

function loadExportJsdocCompilerOptions(scanRoot: string): ts.CompilerOptions {
  const vendorBase = resolve(scanRoot, 'vendor/dsh/tsconfig.base.json')
  if (existsSync(vendorBase)) {
    const cfg = ts.readConfigFile(vendorBase, ts.sys.readFile.bind(ts.sys))
    const parsed = ts.parseJsonConfigFileContent(cfg.config ?? {}, ts.sys, dirname(vendorBase))
    return {
      ...parsed.options,
      paths: {},
      jsx: ts.JsxEmit.ReactJSX,
      noEmit: true,
      skipLibCheck: true,
      composite: false,
      declaration: false,
      declarationMap: false,
      sourceMap: false,
      incremental: false,
    }
  }
  return {
    target: ts.ScriptTarget.ES2024,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    jsx: ts.JsxEmit.ReactJSX,
    noEmit: true,
    skipLibCheck: true,
    noLib: true,
    types: [],
  }
}

/** 一次 export-jsdoc 审计的违例面与统计面（统计面用于钉死「零声明也绿」的结构性空转）。 */
export interface ExportJsdocAudit {
  violations: string[]
  restrictedPackages: string[]
  resolvedEntries: number
  checkedNames: number
}

/**
 * 扫描仓库内非 vendor 包源码，返回违例与覆盖统计。
 * @param scanRoot - 仓库根目录或虚拟测试根目录。
 */
export function auditExportJsdoc(scanRoot: string): ExportJsdocAudit {
  const violations: string[] = []
  const packageDirs = discoverPackageDirs(scanRoot)
  const rels = collectPackageSources(scanRoot, packageDirs)
  if (packageDirs.length === 0 || rels.length === 0) {
    throw new Error(`export-jsdoc: 未在 ${scanRoot}/packages 下发现任何 TS/TSX 包源码（防空语料假绿）`)
  }
  const program = ts.createProgram(
    rels.map(rel => resolve(scanRoot, rel)),
    loadExportJsdocCompilerOptions(scanRoot),
  )
  const checker = program.getTypeChecker()
  const { restrictedPackages, namesByFile, resolvedEntryCount } = restrictedPublicNames(scanRoot, packageDirs, program, checker, violations)
  const packageForRel = (rel: string): string | undefined => packageDirs.find(dir => rel.startsWith(`${dir}/src/`))
  for (const rel of rels) {
    const sf = program.getSourceFile(resolve(scanRoot, rel))
    if (!sf) continue
    const pkgDir = packageForRel(rel)
    const allowedNames = pkgDir !== undefined && restrictedPackages.has(pkgDir)
      ? (namesByFile.get(rel) ?? new Set())
      : undefined
    checkScope(
      sf.statements,
      '',
      { rel, sf, text: sf.text, checker, violations },
      sf.isDeclarationFile && !ts.isExternalModule(sf),
      allowedNames,
    )
  }
  const checkedNames = [...namesByFile.values()].reduce((sum, names) => sum + names.size, 0)
  return {
    violations,
    restrictedPackages: [...restrictedPackages].sort(),
    resolvedEntries: resolvedEntryCount,
    checkedNames,
  }
}

/**
 * 扫描仓库内非 vendor 包源码，返回所有违反公开导出 JSDoc 完备性契约的条目。
 * @param scanRoot - 仓库根目录或虚拟测试根目录。
 */
export function collectExportJsdocViolations(scanRoot: string): string[] {
  return auditExportJsdoc(scanRoot).violations
}
