// module-entrypoint-graph.ts — 零新依赖深模块入口边界与零环守卫核（复用 client-domain-graph 的 TS AST 解析）。
//
// 约定：凡在 `srcRels`（默认 `packages/deep-research-pack/src`、`mcp/src`、`checks/lib`）下声明了私有 `internal/` 子目录的模块 `<modDir>`，
// 其公开面是 `<modDir>` 根文件，`<modDir>/internal/**` 对外私有：
//   1. `entrypoint-boundary-outside`：`<modDir>/` 之外的生产/脚本代码禁直接导入 `<modDir>/internal/**`（含非相对别名）；
//   2. `tests-through-entrypoints`：`testRels` 下的测试只穿过 `<modDir>` 公开入口，禁直插 `<modDir>/internal/**`（含非相对别名）；
//   3. `no-circular-deep-module`：深模块 `<modDir>/` 内部（含入口与 `internal/`）禁循环依赖；
//   4. `no-circular-module`：非 client 生产/脚本根（`pack/src` 非 client、`mcp/src`、`checks/lib`）禁文件级循环依赖；
//   5. `no-circular-directory`：`checks/lib/*` 子目录间保持严格无环 DAG（防 `shared ↔ gates/channel/analyze` 回流）。
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync, type Dirent } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { extractModuleSpecifiers } from './client-domain-graph.ts'

/** 入口边界或循环依赖规则名。 */
export type ModuleEntrypointRule =
  | 'entrypoint-boundary-outside'
  | 'tests-through-entrypoints'
  | 'no-circular-deep-module'
  | 'no-circular-module'
  | 'no-circular-directory'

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
  readonly srcRels?: readonly string[]
  readonly testRels?: readonly string[]
  readonly extraScanRels?: readonly string[]
  readonly checkDirectoryCycles?: boolean
}

const DEFAULT_SRC_RELS = ['packages/deep-research-pack/src', 'mcp/src', 'checks/lib'] as const
const SKIP_DIRS = new Set(['node_modules', '.git', 'fixtures', '_tmp'])

function normalizeNonRelativeInternalCandidate(specifier: string): string | null {
  const cleaned = specifier.replace(/[?#].*$/, '')
  if (!/(?:^|\/)internal(?:\/|$)/.test(cleaned)) return null
  if (cleaned.startsWith('dsh-deep-research-pack/')) {
    const rest = cleaned.slice('dsh-deep-research-pack/'.length).replace(/^dist\//, '')
    return rest.startsWith('src/') ? `packages/deep-research-pack/${rest}` : `packages/deep-research-pack/src/${rest}`
  }
  if (cleaned.startsWith('dsh-deep-research-mcp/')) {
    const rest = cleaned.slice('dsh-deep-research-mcp/'.length).replace(/^dist\//, '')
    return rest.startsWith('src/') ? `mcp/${rest}` : `mcp/src/${rest}`
  }
  if (cleaned.startsWith('file://')) {
    const match = /((?:packages\/deep-research-pack\/src|mcp\/src|checks\/lib)\/.*)$/.exec(cleaned)
    return match?.[1] ?? null
  }
  return cleaned
}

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

function discoverDeepModules(rootDir: string, srcRel: string, { allowMissing = false }: { allowMissing?: boolean } = {}): string[] {
  const absBase = join(rootDir, srcRel)
  if (!existsSync(absBase)) {
    if (allowMissing) return []
    throw new Error(`module-entrypoint-graph: srcRel 不存在或非目录：${srcRel}`)
  }
  if (!statSync(absBase).isDirectory()) {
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
    if (targetRel === `${modDir}/internal`) return modDir
  }
  return null
}

function findCyclesInGraph(
  scopeLabel: string,
  rule: 'no-circular-deep-module' | 'no-circular-module' | 'no-circular-directory',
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
            rule,
            reason: `${scopeLabel} contains circular dependency: ${cycle.join(' -> ')}`,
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
 * 扫描仓库内所有声明了 `internal/` 子目录的深模块、非 client 生产/脚本模块图与 `checks/lib/*` 目录 DAG，
 * 返回入口边界越界（含非相对别名）与循环依赖违例。
 */
export function collectModuleEntrypointViolations(
  rootDir: string,
  opts: ModuleEntrypointOptions = {},
): ModuleEntrypointViolation[] {
  const explicitSingle = opts.srcRel !== undefined
  const srcRels = opts.srcRel !== undefined
    ? [opts.srcRel]
    : (opts.srcRels ?? DEFAULT_SRC_RELS)
  const allowMissingOptionalRoot = opts.srcRel === undefined && opts.srcRels === undefined
  const testRels = opts.testRels ?? ['tests', 'mcp/tests']
  const extraScanRels = opts.extraScanRels ?? ['mcp/src', 'checks', 'tools', 'probes']
  const checkDirectoryCycles = opts.checkDirectoryCycles ?? !explicitSingle
  const realRoot = realpathSync(rootDir)

  const deepModules = [...new Set(srcRels.flatMap((rel, idx) =>
    discoverDeepModules(rootDir, rel, { allowMissing: allowMissingOptionalRoot && idx > 0 })))]
    .sort()

  const srcFiles = [...new Set(srcRels.flatMap((rel, idx) =>
    listTsFiles(rootDir, rel, { allowMissing: allowMissingOptionalRoot && idx > 0 })))]
    .sort()
  const testFiles = testRels.flatMap(rel => listTsFiles(rootDir, rel, { allowMissing: true }))
  const extraFiles = extraScanRels.flatMap(rel => listTsFiles(rootDir, rel, { allowMissing: true }))
  const testFileSet = new Set(testFiles)
  const allScanFiles = [...new Set([...srcFiles, ...extraFiles, ...testFiles])].sort()

  const violations: ModuleEntrypointViolation[] = []
  const moduleAdjacency = new Map<string, Map<string, Array<{ target: string; line: number; imported: string }>>>()
  for (const modDir of deepModules) moduleAdjacency.set(modDir, new Map())

  const rootGraphNodes = new Map<string, Map<string, Array<{ target: string; line: number; imported: string }>>>()
  for (const rel of srcRels) rootGraphNodes.set(rel, new Map())
  const checksDirAdjacency = new Map<string, Array<{ target: string; line: number; imported: string }>>()

  const checkInternalBypass = (
    fileRel: string,
    line: number,
    specifier: string,
    targetRel: string,
    isTest: boolean,
  ): void => {
    const internalOwner = ownerInternalModuleOf(targetRel, deepModules)
    if (internalOwner === null) return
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

  for (const fileRel of allScanFiles) {
    const absFile = join(rootDir, fileRel)
    const sourceText = readFileSync(absFile, 'utf8')
    const allSpecs = extractModuleSpecifiers(fileRel, sourceText, text => !text.startsWith('node:'))
    const specs = allSpecs.filter(item => item.specifier.startsWith('.'))
    const nonRelSpecs = deepModules.length > 0 ? allSpecs.filter(item => !item.specifier.startsWith('.')) : []
    const isTest = testFileSet.has(fileRel)
    const ownDeepModules = deepModules.filter(modDir => fileRel.startsWith(`${modDir}/`))
    for (const modDir of ownDeepModules) {
      const adj = moduleAdjacency.get(modDir)
      if (adj && !adj.has(fileRel)) adj.set(fileRel, [])
    }

    const isPackClient = fileRel.startsWith('packages/deep-research-pack/src/client/')
    const ownRoot = !isPackClient
      ? srcRels.find(rel => fileRel.startsWith(`${rel}/`))
      : undefined
    if (ownRoot !== undefined) {
      const adj = rootGraphNodes.get(ownRoot)
      if (adj && !adj.has(fileRel)) adj.set(fileRel, [])
    }
    const isChecksLib = checkDirectoryCycles && fileRel.startsWith('checks/lib/')
    const fromChecksDir = isChecksLib ? fileRel.split('/')[2] : undefined
    if (fromChecksDir !== undefined && !checksDirAdjacency.has(fromChecksDir)) {
      checksDirAdjacency.set(fromChecksDir, [])
    }

    for (const { specifier, line } of nonRelSpecs) {
      const candidate = normalizeNonRelativeInternalCandidate(specifier)
      if (candidate === null) continue
      checkInternalBypass(fileRel, line, specifier, candidate, isTest)
    }

    for (const { specifier, line } of specs) {
      const targetRel = resolveTargetRel(rootDir, realRoot, fileRel, specifier)
      if (targetRel === null) continue
      checkInternalBypass(fileRel, line, specifier, targetRel, isTest)
      for (const modDir of ownDeepModules) {
        if (targetRel.startsWith(`${modDir}/`)) {
          moduleAdjacency.get(modDir)?.get(fileRel)?.push({ target: targetRel, line, imported: specifier })
        }
      }
      if (ownRoot !== undefined && targetRel.startsWith(`${ownRoot}/`) && !targetRel.startsWith('packages/deep-research-pack/src/client/')) {
        rootGraphNodes.get(ownRoot)?.get(fileRel)?.push({ target: targetRel, line, imported: specifier })
      }
      if (fromChecksDir !== undefined && targetRel.startsWith('checks/lib/')) {
        const toChecksDir = targetRel.split('/')[2]
        if (toChecksDir !== undefined && toChecksDir !== fromChecksDir) {
          checksDirAdjacency.get(fromChecksDir)?.push({ target: toChecksDir, line, imported: specifier })
        }
      }
    }
  }

  for (const [modDir, adj] of moduleAdjacency) {
    violations.push(...findCyclesInGraph(`deep module "${modDir}"`, 'no-circular-deep-module', adj))
  }
  const deepCycleKeys = new Set(
    violations
      .filter(v => v.rule === 'no-circular-deep-module')
      .map(v => `${v.file}:${v.line}->${v.target}`),
  )
  for (const [rootRel, adj] of rootGraphNodes) {
    for (const cyc of findCyclesInGraph(`module root "${rootRel}"`, 'no-circular-module', adj)) {
      if (!deepCycleKeys.has(`${cyc.file}:${cyc.line}->${cyc.target}`)) {
        violations.push(cyc)
      }
    }
  }
  if (checkDirectoryCycles && checksDirAdjacency.size > 0) {
    violations.push(...findCyclesInGraph('checks/lib directories', 'no-circular-directory', checksDirAdjacency))
  }
  return violations
}
