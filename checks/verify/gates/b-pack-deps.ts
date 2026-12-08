// b-pack-deps.ts — Domain B · pack `src/` + `lib/` 依赖闭包门禁（从 b-pack.ts 拆出以守住 550 行上限）。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { clientInjectIssues, packDepsIssues, requiresOf, sourcePackDepsIssues } from '../../lib/repo/pack-deps.ts'
import type { DependenciesManifest } from '../../lib/repo/pack-deps.ts'
import { PACK, PRESETS, fail, walk } from '../context.ts'

/** 本门禁读取的 package.json 面（`files` 用于定位随包发布 .d.ts）。 */
interface PackPackageManifest extends DependenciesManifest {
  files?: unknown
}

/** package.json 边界守卫：`JSON.parse` 的 any 先收成对象，字段由各消费方按需收窄（不 cast）。 */
const isPackPackageManifest = (value: unknown): value is PackPackageManifest =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * ── pack-deps（源码与构建产物依赖闭包 = peerDependencies ∪ dsh.client.inject——BUG-608/610 升格 L0）──
 * 两层检查：
 *   ① 源码层（fresh clone 无 lib/ 必跑）：按 tsdown.config.ts 外置规则核对 src/** 运行时外部导入与 dsh.client.inject；
 *   ② 产物层（lib/ 在场时同跑）：对 lib/*.js + 随包 lib/types/*.d.ts + YAML 跑完整 packDepsIssues 与 lib/client.js inject 对账。
 */
export function runPackDeps() {
  const gate = 'pack-deps'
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
    const workersDir = join(PACK, 'workers')
    const yamlFiles = [
      ...readdirSync(PRESETS).filter(f => f.endsWith('.patch.yml')).map(f => join(PRESETS, f)),
      ...(existsSync(workersDir) ? readdirSync(workersDir).filter(f => f.endsWith('.patch.yml')).map(f => join(workersDir, f)) : []),
      join(PACK, 'cordis.patch.yml'),
    ].filter(existsSync)
    const yamlTexts = yamlFiles.map(f => readFileSync(f, 'utf8'))
    for (const issue of packDepsIssues({ pkg, jsTexts, dtsTexts, yamlTexts })) fail(gate, issue)
    for (const issue of clientInjectIssues({ pkg, clientImports: requiresOf(readFileSync(clientBundlePath, 'utf8')) })) fail(gate, issue)
  }
}
