// module-entrypoint-graph.ts — 零新依赖深模块入口边界守卫核（复用 client-domain-graph 的 TS AST 解析）。
//
// 约定：凡在 `srcRel`（默认 `packages/deep-research-pack/src`）下声明了私有 `internal/` 子目录的模块 `<modDir>`，
// 其公开面是 `<modDir>` 根文件，`<modDir>/internal/**` 对外私有：
//   1. `entrypoint-boundary-outside`：`<modDir>/` 之外的生产/脚本代码禁直接导入 `<modDir>/internal/**`；
//   2. `tests-through-entrypoints`：`testRels` 下的测试只穿过 `<modDir>` 公开入口，禁直插 `<modDir>/internal/**`；
//   3. `no-circular-deep-module`：深模块 `<modDir>/` 内部（含入口与 `internal/`）禁循环依赖。
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync, type Dirent } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { extractRelativeSpecifiers } from './client-domain-graph.ts'

/** 入口边界或循环依赖规则名。 */
export type ModuleEntrypointRule =
  | 'entrypoint-boundary-outside'
  | 'tests-through-entrypoints'
  | 'no-circular-deep-module'

/** 一条深模块入口边界或环依赖违例。 */
export interface ModuleEntrypointViolation {
  readonly file: string
  readonly line: number
  readonly imported: string
  readonly target: string
  readonly rule: ModuleEntrypointRule
  readonly reason: string
}

/** `collectModuleEntrypointViolations` 可选扫描范围。 */
export interface ModuleEntrypointOptions {
  readonly srcRel?: string
  readonly testRels?: readonly string[]
  readonly extraScanRels?: readonly string[]
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'fixtures', '_tmp'])

function toPosix(p: string): string {
  return p.split(sep).join('/')
}

function walkChecked(
  rootDir: string,
  baseDir: string,
  label: string,
  onEntry: (entry: Dirent, full: string, rel: string) => boolean,
  skipDirs: ReadonlySet<string> = SKIP_DIRS,
): void {
  for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue
    const full = join(baseDir, entry.name)
    const rel = toPosix(relative(rootDir, full))
    if (entry.isSymbolicLink()) {
      throw new Error(`module-entrypoint-graph: 禁止在 ${label} 使用符号链接：${rel}`)
    }
    const descend = onEntry(entry, full, rel)
    if (descend && entry.isDirectory()) {
      walkChecked(rootDir, full, label, onEntry, skipDirs)
    }
  }
}

function listTsFiles(rootDir: string, relDir: string, { allowMissing = false }: { allowMissing?: boolean } = {}): string[] {
  const absBase = join(rootDir, relDir)
  if (!existsSync(absBase)) {
    if (allowMissing) return []
    throw new Error(`module-entrypoint-graph: 扫描目录不存在：${relDir}`)
  }
  if (lstatSync(absBase).isSymbolicLink()) {
    throw new Error(`module-entrypoint-graph: 禁止在扫描目录使用符号链接：${relDir}`)
  }
  const out: string[] = []
  walkChecked(rootDir, absBase, '扫描目录', (entry, _full, rel) => {
    if (entry.isDirectory()) return true
    if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(rel)
    return false
  })
  return out.sort()
}

function discoverDeepModules(rootDir: string, srcRel: string): string[] {
  const absBase = join(rootDir, srcRel)
  if (!existsSync(absBase) || !statSync(absBase).isDirectory()) {
    throw new Error(`module-entrypoint-graph: srcRel 不存在或非目录：${srcRel}`)
  }
  if (lstatSync(absBase).isSymbolicLink()) {
    throw new Error(`module-entrypoint-graph: 禁止在 ${srcRel} 使用符号链接：${srcRel}`)
  }
  const mods: string[] = []
  walkChecked(rootDir, absBase, srcRel, (entry, full) => {
    if (!entry.isDirectory()) return false
    if (entry.name === 'internal') {
      mods.push(toPosix(relative(rootDir, dirname(full))))
      return false
    }
    return true
  })
  return [...new Set(mods)].sort()
}

function resolveTargetRel(rootDir: string, realRoot: string, fromRel: string, specifier: string): string | null {
  const cleaned = specifier.replace(/[?#].*$/, '')
  if (cleaned === '') return null
  const absFrom = join(rootDir, fromRel)
  const rawAbs = resolve(dirname(absFrom), cleaned)
  const candidates: string[] = [rawAbs]
  if (cleaned.endsWith('.js')) {
    const stem = rawAbs.slice(0, -3)
    candidates.push(`${stem}.ts`, `${stem}.tsx`)
  }
  for (const suffix of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
    candidates.push(`${rawAbs}${suffix}`)
  }
  for (const cand of candidates) {
    if (existsSync(cand) && !statSync(cand).isDirectory()) {
      const realRel = toPosix(relative(realRoot, realpathSync(cand)))
      if (realRel === '' || realRel === '..' || realRel.startsWith('../')) return null
      return realRel
    }
  }
  const rel = toPosix(relative(rootDir, rawAbs))
  if (rel === '' || rel === '..' || rel.startsWith('../')) return null
  return rel
}

function ownerInternalModuleOf(targetRel: string, deepModules: readonly string[]): string | null {
  for (const modDir of deepModules) {
    if (targetRel.startsWith(`${modDir}/internal/`)) return modDir
  }
  return null
}

function findCyclesInModule(
  modDir: string,
  adjacency: ReadonlyMap<string, ReadonlyArray<{ target: string; line: number; imported: string }>>,
): ModuleEntrypointViolation[] {
  const nodes = [...adjacency.keys()].sort()
  const state = new Map<string, 1 | 2>() // 1 = visiting, 2 = done
  const stack: string[] = []
  const seenCycles = new Set<string>()
  const violations: ModuleEntrypointViolation[] = []

  const dfs = (node: string): void => {
    state.set(node, 1)
    stack.push(node)
    for (const edge of adjacency.get(node) ?? []) {
      const nextState = state.get(edge.target)
      if (nextState === 1) {
        const startIdx = stack.indexOf(edge.target)
        const cycle = [...stack.slice(startIdx), edge.target]
        const body = cycle.slice(0, -1)
        let minIdx = 0
        for (let i = 1; i < body.length; i++) {
          const cur = body[i]
          const best = body[minIdx]
          if (cur !== undefined && best !== undefined && cur < best) minIdx = i
        }
        const key = [...body.slice(minIdx), ...body.slice(0, minIdx)].join('->')
        if (!seenCycles.has(key)) {
          seenCycles.add(key)
          violations.push({
            file: node,
            line: edge.line,
            imported: edge.imported,
            target: edge.target,
            rule: 'no-circular-deep-module',
            reason: `deep module "${modDir}" contains circular dependency: ${cycle.join(' -> ')}`,
          })
        }
      } else if (nextState === undefined && adjacency.has(edge.target)) {
        dfs(edge.target)
      }
    }
    stack.pop()
    state.set(node, 2)
  }

  for (const node of nodes) {
    if (!state.has(node)) dfs(node)
  }
  return violations
}

/**
 * 扫描仓库内所有声明了 `internal/` 子目录的深模块，返回入口边界越界与模块内循环依赖违例。
 */
export function collectModuleEntrypointViolations(
  rootDir: string,
  opts: ModuleEntrypointOptions = {},
): ModuleEntrypointViolation[] {
  const srcRel = opts.srcRel ?? 'packages/deep-research-pack/src'
  const testRels = opts.testRels ?? ['tests', 'mcp/tests']
  const extraScanRels = opts.extraScanRels ?? ['mcp/src', 'checks', 'tools', 'probes']
  const realRoot = realpathSync(rootDir)

  const deepModules = discoverDeepModules(rootDir, srcRel)
  if (deepModules.length === 0) return []

  const srcFiles = listTsFiles(rootDir, srcRel)
  const testFiles = testRels.flatMap(rel => listTsFiles(rootDir, rel, { allowMissing: true }))
  const extraFiles = extraScanRels.flatMap(rel => listTsFiles(rootDir, rel, { allowMissing: true }))
  const testFileSet = new Set(testFiles)
  const allScanFiles = [...new Set([...srcFiles, ...extraFiles, ...testFiles])].sort()

  const violations: ModuleEntrypointViolation[] = []
  const moduleAdjacency = new Map<string, Map<string, Array<{ target: string; line: number; imported: string }>>>()
  for (const modDir of deepModules) moduleAdjacency.set(modDir, new Map())

  for (const fileRel of allScanFiles) {
    const absFile = join(rootDir, fileRel)
    const sourceText = readFileSync(absFile, 'utf8')
    const specs = extractRelativeSpecifiers(fileRel, sourceText)
    const isTest = testFileSet.has(fileRel)
    const ownDeepModules = deepModules.filter(modDir => fileRel.startsWith(`${modDir}/`))
    for (const modDir of ownDeepModules) {
      const adj = moduleAdjacency.get(modDir)
      if (adj && !adj.has(fileRel)) adj.set(fileRel, [])
    }

    for (const { specifier, line } of specs) {
      const targetRel = resolveTargetRel(rootDir, realRoot, fileRel, specifier)
      if (targetRel === null) continue
      const internalOwner = ownerInternalModuleOf(targetRel, deepModules)
      if (internalOwner !== null) {
        if (isTest) {
          violations.push({
            file: fileRel,
            line,
            imported: specifier,
            target: targetRel,
            rule: 'tests-through-entrypoints',
            reason: `test "${fileRel}" reaches into private "${internalOwner}/internal/" (import root entrypoint instead)`,
          })
        } else if (!fileRel.startsWith(`${internalOwner}/`)) {
          violations.push({
            file: fileRel,
            line,
            imported: specifier,
            target: targetRel,
            rule: 'entrypoint-boundary-outside',
            reason: `"${fileRel}" bypasses "${internalOwner}" public entrypoints into private internal/`,
          })
        }
      }
      for (const modDir of ownDeepModules) {
        if (targetRel.startsWith(`${modDir}/`)) {
          moduleAdjacency.get(modDir)?.get(fileRel)?.push({ target: targetRel, line, imported: specifier })
        }
      }
    }
  }

  for (const [modDir, adj] of moduleAdjacency) {
    violations.push(...findCyclesInModule(modDir, adj))
  }
  return violations
}
