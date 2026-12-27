// b-pack-deps.ts — Domain B · pack `src/` + `lib/` 依赖闭包门禁（从 b-pack.ts 拆出以守住 550 行上限）。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  clientInjectIssues,
  declaredNamesOf,
  experimentalPackageIssues,
  manifestDependencyNames,
  packageNameOf,
  packDepsIssues,
  requiresOf,
  runtimeExternalImportsOf,
  sourcePackDepsIssues,
} from '../../lib/repo/pack-deps.ts'
import type { DependenciesManifest, ExperimentalHit } from '../../lib/repo/pack-deps.ts'
import { PACK, PRESETS, ROOT, fail, isGateActive, note, walk } from '../context.ts'

/** 本门禁读取的 package.json 面（`files` 用于定位随包发布 .d.ts）。 */
interface PackPackageManifest extends DependenciesManifest {
  files?: unknown
  dependencies?: unknown
  optionalDependencies?: unknown
}

/** package.json 边界守卫：`JSON.parse` 的 any 先收成对象，字段由各消费方按需收窄（不 cast）。 */
const isPackPackageManifest = (value: unknown): value is PackPackageManifest =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const relPosix = (file: string): string => relative(ROOT, file).split('\\').join('/')

/** 发行面 YAML：cordis + presets + workers。lib/ 缺席时实验包层仍要扫。 */
function yamlPatchFiles(): string[] {
  const workersDir = join(PACK, 'workers')
  const presets = existsSync(PRESETS)
    ? readdirSync(PRESETS).filter(f => f.endsWith('.patch.yml')).map(f => join(PRESETS, f))
    : []
  const workers = existsSync(workersDir)
    ? readdirSync(workersDir).filter(f => f.endsWith('.patch.yml')).map(f => join(workersDir, f))
    : []
  return [...presets, ...workers, join(PACK, 'cordis.patch.yml'), join(PACK, 'core.patch.yml')].filter(existsSync)
}

/**
 * 读上游实验目录的包名。
 * vendor/dsh/package.json 缺席 = submodule 未初始化（gates.e2e 副本与未 init 的 fresh clone），返回 null，
 * 由调用方 note 后跳过——不把「没有 vendor」写成空扫描绿。vendor 在场但目录缺席、读不出 name、
 * 或数量不足，交给 experimentalPackageIssues 判红。
 */
function readExperimentalCorpus(): { names: string[], unreadable: string[] } | null {
  const vendorPkg = join(ROOT, 'vendor', 'dsh', 'package.json')
  if (!existsSync(vendorPkg)) return null
  const expDir = join(ROOT, 'vendor', 'dsh', 'packages', 'experimental')
  if (!existsSync(expDir)) return { names: [], unreadable: ['vendor/dsh/packages/experimental 缺席'] }
  let entries: readonly { name: string, isDirectory: () => boolean }[]
  try {
    entries = readdirSync(expDir, { withFileTypes: true })
  } catch {
    return { names: [], unreadable: ['vendor/dsh/packages/experimental 不可读'] }
  }
  const names: string[] = []
  const unreadable: string[] = []
  for (const ent of entries) {
    if (!ent.isDirectory()) continue
    const rel = `vendor/dsh/packages/experimental/${ent.name}/package.json`
    const pkgPath = join(expDir, ent.name, 'package.json')
    if (!existsSync(pkgPath)) continue
    try {
      const parsed: unknown = JSON.parse(readFileSync(pkgPath, 'utf8'))
      const rawName: unknown = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        ? Reflect.get(parsed, 'name')
        : undefined
      const normalized = packageNameOf(rawName)
      if (normalized === null) unreadable.push(rel)
      else names.push(normalized)
    } catch {
      unreadable.push(rel)
    }
  }
  return { names, unreadable }
}

/** 五口命中：package.json 依赖表 + inject、YAML 点名、src 运行时导入。注释与字符串不进源码面。 */
function experimentalHits(pkg: PackPackageManifest, srcFiles: readonly string[]): ExperimentalHit[] {
  const hits: ExperimentalHit[] = []
  for (const name of manifestDependencyNames(pkg)) {
    hits.push({ file: 'packages/deep-research-pack/package.json', name })
  }
  for (const file of yamlPatchFiles()) {
    for (const name of declaredNamesOf(readFileSync(file, 'utf8'))) hits.push({ file: relPosix(file), name })
  }
  for (const file of srcFiles) {
    for (const spec of runtimeExternalImportsOf(readFileSync(file, 'utf8'))) hits.push({ file: relPosix(file), name: spec.name })
  }
  return hits
}

/**
 * ── pack-deps（源码与构建产物依赖闭包 = peerDependencies ∪ dsh.client.inject——BUG-608/610 升格 L0）──
 * 三层检查：
 *   ① 源码层（fresh clone 无 lib/ 必跑）：按 tsdown.config.ts 外置规则核对 src/** 运行时外部导入与 dsh.client.inject；
 *   ② 产物层（lib/ 在场时同跑）：对 lib/*.js + 随包 lib/types/*.d.ts + YAML 跑完整 packDepsIssues 与 lib/client.js inject 对账；
 *   ③ 实验包资格：vendor 实验目录是唯一事实源，未进 APPROVED_EXPERIMENTAL_PEERS 的包不得进入上述五口。
 */
export function runPackDeps() {
  const gate = 'pack-deps'
  if (!isGateActive(gate)) return
  const pkgPath = join(PACK, 'package.json')
  const srcDir = join(PACK, 'src')
  if (!existsSync(pkgPath) || !existsSync(srcDir)) {
    fail(gate, 'deep-research-pack/package.json 或 src/ 缺席')
    return;
  }
  let parsedPkg: unknown
  try { parsedPkg = JSON.parse(readFileSync(pkgPath, 'utf8')) } catch { fail(gate, 'deep-research-pack/package.json 不是合法 JSON'); return }
  if (!isPackPackageManifest(parsedPkg)) { fail(gate, 'deep-research-pack/package.json 不是对象'); return }
  const pkg = parsedPkg
  const allSrcFiles = walk(srcDir).filter(f => /\.(?:ts|tsx)$/.test(f))
  const clientPrefix = `${join(srcDir, 'client').split('\\').join('/')}/`
  const clientFiles = allSrcFiles.filter(f => f.split('\\').join('/').startsWith(clientPrefix))
  const hostFiles = allSrcFiles.filter(f => !f.split('\\').join('/').startsWith(clientPrefix))
  if (clientFiles.length < 10 || hostFiles.length < 5) {
    fail(gate, `防空语料：src 扫描集过小（client=${clientFiles.length}, host=${hostFiles.length}）`)
  } else {
    for (const issue of sourcePackDepsIssues({
      pkg,
      srcTexts: hostFiles.map(f => readFileSync(f, 'utf8')),
      clientSrcTexts: clientFiles.map(f => readFileSync(f, 'utf8')),
    })) fail(gate, issue)
  }
  const libDir = join(PACK, 'lib')
  const clientBundlePath = join(libDir, 'client.js')
  if (existsSync(clientBundlePath) && existsSync(join(libDir, 'index.js'))) {
    const jsTexts = readdirSync(libDir).filter(f => f.endsWith('.js')).map(f => readFileSync(join(libDir, f), 'utf8'))
    const packageFiles: unknown[] = Array.isArray(pkg.files) ? pkg.files : []
    const dtsTexts = packageFiles
      .filter((rel): rel is string => typeof rel === 'string' && rel.startsWith('lib/types/') && rel.endsWith('.d.ts'))
      .map(rel => join(PACK, rel))
      .filter(existsSync)
      .map(f => readFileSync(f, 'utf8'))
    const yamlTexts = yamlPatchFiles().map(f => readFileSync(f, 'utf8'))
    for (const issue of packDepsIssues({ pkg, jsTexts, dtsTexts, yamlTexts })) fail(gate, issue)
    for (const issue of clientInjectIssues({ pkg, clientImports: requiresOf(readFileSync(clientBundlePath, 'utf8')) })) fail(gate, issue)
  }
  const corpus = readExperimentalCorpus()
  if (corpus === null) {
    note(gate, 'vendor/dsh 未初始化（无 package.json）——实验包资格层跳过；vendor 在场但实验目录缺席或不足 20 个仍判红')
  } else {
    for (const issue of experimentalPackageIssues({
      experimentalNames: corpus.names,
      unreadable: corpus.unreadable,
      hits: experimentalHits(pkg, allSrcFiles),
    })) fail(gate, issue)
  }
}
