#!/usr/bin/env node
// pack.e2e.ts — T0 打包形状证据（keyless，不构建、不联网）。
// `npm pack --dry-run --json --ignore-scripts` 看 tarball 真正会带哪些文件；构建产物必须已在位
//（bootstrap/prepack 的职责），缺席 exit 2——未跑 ≠ 通过。
//
// 两类判据（BUG-227/219/228 类级，纯函数正本 = checks/lib/repo/shipped-surface.ts）：
//   ① 文本：随包文本（README / presets / content / scripts / workers / 构建产物）零 dev 引用；
//      README 用户段（折叠区外）零开发命令。
//   ② 集合：tarball 顶层 = 允许集；`lib/types/**/*.d.ts` = `exports.*.types`；`files` 是显式允许集。
// 负控 = tests/checks/repo/shipped-surface.test.ts 的纯函数矩阵 + 逐卡红证回放；本件证真实产物。
// 用法：node checks/smoke/pack.e2e.ts
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { relative } from 'node:path'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../lib/shared/env.ts'
import {
  displayMetaTargetsOf, filesAllowlistIssues, packSpecifiersOf, readmeUserSectionIssues, runtimeJsPathsOf,
  shippedSourceFilesOf, shippedTextIssues, topLevelIssues, typeClosureOf, typeSetIssues,
} from '../lib/repo/shipped-surface.ts'
import type { PackManifest } from '../lib/repo/shipped-surface.ts'
import { packDepsIssues } from '../lib/repo/pack-deps.ts'
import {
  isBrowserBundleFormatFalsePositive, scriptIssues, stripDevDependencies, stripScripts, workspaceProtocolIssues,
} from '../lib/repo/publish-manifest.ts'
import type { PublintMessageLike } from '../lib/repo/publish-manifest.ts'
import { createSmokeChecks } from '../lib/harness/smoke-checks.ts'

/** 本冒烟读取的 package.json 面（依赖闭包/发布集合判据的公共面 + 本件额外的 dsh/scripts 字段）。 */
interface PackE2eManifest extends PackManifest {
  name?: string
  version?: string
  peerDependencies?: Readonly<Record<string, string>>
  scripts?: Readonly<Record<string, string>>
  dsh?: {
    bundle?: { patch?: readonly string[] }
    client?: { inject?: readonly string[] }
  }
}

/** publint 模块的最小面（vendorRequire 是运行时 require，源码里拿不到它的类型）。 */
interface PublintModule {
  publint: (options: { pkgDir: string, pack: string }) => Promise<{ messages: PublintMessageLike[] }>
}

/** 任意记录判定（JSON 边界：只判对象形态，键值由调用方按需读）。 */
function isRecordValue(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** 字符串数组判定（非数组/含非字符串元素 → false）。 */
function isStringArray(value: unknown): value is readonly string[] {
  if (!Array.isArray(value)) return false
  const rows: readonly unknown[] = value
  return rows.every(row => typeof row === 'string')
}

/** 字符串映射判定（值必须全是字符串）。 */
function isStringRecord(value: unknown): value is Readonly<Record<string, string>> {
  if (!isRecordValue(value)) return false
  return Reflect.ownKeys(value).every((key) => {
    if (typeof key !== 'string') return false
    const fieldValue: unknown = Reflect.get(value, key)
    return typeof fieldValue === 'string'
  })
}

/** package.json 冒烟面守卫（逐字段按本文件读取形态判定；形态不符 = 前置 fail-loud）。 */
function isPackE2eManifest(value: unknown): value is PackE2eManifest {
  if (!isRecordValue(value)) return false
  if (value.name !== undefined && typeof value.name !== 'string') return false
  if (value.version !== undefined && typeof value.version !== 'string') return false
  if (value.exports !== undefined && !isRecordValue(value.exports)) return false
  if (value.files !== undefined && !isStringArray(value.files)) return false
  if (value.peerDependencies !== undefined && !isStringRecord(value.peerDependencies)) return false
  if (value.scripts !== undefined && !isStringRecord(value.scripts)) return false
  if (value.dsh === undefined) return true
  if (!isRecordValue(value.dsh)) return false
  const bundle: unknown = value.dsh.bundle
  const client: unknown = value.dsh.client
  if (bundle !== undefined) {
    if (!isRecordValue(bundle)) return false
    if (bundle.patch !== undefined && !isStringArray(bundle.patch)) return false
  }
  if (client !== undefined) {
    if (!isRecordValue(client)) return false
    if (client.inject !== undefined && !isStringArray(client.inject)) return false
  }
  return true
}

/** vendor publint 模块形态守卫（CJS `require` 无类型：只判 publint 函数在场）。 */
function isPublintModule(value: unknown): value is PublintModule {
  if (value === null || typeof value !== 'object') return false
  return typeof Reflect.get(value, 'publint') === 'function'
}

/** 导出目标的 `default` 面（非对象/无该字段 → undefined）。 */
const exportDefaultOf = (target: unknown): unknown =>
  target !== null && typeof target === 'object' && 'default' in target ? target.default : undefined

/** `npm pack --json` 输出 → 打包含文件清单（形状不符/缺 files → 空数组，交给下游防空断言判红）。 */
const packedFilePathsOf = (value: unknown): string[] => {
  if (!Array.isArray(value)) return []
  const first: unknown = value[0]
  if (first === null || typeof first !== 'object' || !('files' in first) || !Array.isArray(first.files)) return []
  const packedFiles: readonly unknown[] = first.files
  return packedFiles
    .map(entry => (entry !== null && typeof entry === 'object' && 'path' in entry && typeof entry.path === 'string' ? entry.path : ''))
    .filter(path => path !== '')
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
// publint internally spawns `npm pack` using the process environment; route that npm state into
// the gitignored smoke workspace too, so a machine with a root-owned ~/.npm cache can still run
// this keyless smoke. (The explicit `npm pack` below already sets cache; this covers publint.)
const npmCache = join(ROOT, 'runtime', 'smoke-workspace', 'npm-cache')
const npmLogs = join(npmCache, 'logs')
mkdirSync(npmLogs, { recursive: true })
process.env.npm_config_cache = npmCache
process.env.npm_config_logs_dir = npmLogs
const pkgJson: unknown = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
if (!isPackE2eManifest(pkgJson)) {
  console.error('pack.e2e: packages/deep-research-pack/package.json 形态不符（name/version/exports/files/peerDependencies/scripts/dsh）')
  process.exit(2)
}
const pkg = pkgJson
const { check, finish } = createSmokeChecks({ label: 'pack.e2e', order: 'ok-first', blankLineOnFail: true })

for (const rel of ['lib/index.js', 'lib/client.js', 'lib/types/index.d.ts', 'lib/types/client/index.d.ts']) {
  if (!existsSync(join(PACK, rel))) {
    console.error(`pack.e2e: 构建产物缺席（${rel}）——先 pnpm build / export-dist；未跑 ≠ 通过`)
    process.exit(2)
  }
}
const run = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
  cwd: PACK, encoding: 'utf8',
  env: scrubbedEnv({ npm_config_cache: npmCache, npm_config_logs_dir: npmLogs }),
})
let listed: string[] = []
try { listed = packedFilePathsOf(JSON.parse(run.stdout)) } catch {}
check(run.status === 0 && listed.length > 0, 'npm pack --dry-run --json 可解析', (run.stderr || '').slice(-500))
const has = (rel: string): boolean => listed.includes(rel)
const patchYamls = (pkg.dsh?.bundle?.patch ?? []).map(rel => readFileSync(join(PACK, rel), 'utf8'))
const requiredEntries = [
  'package.json',
  ...(pkg.dsh?.bundle?.patch ?? []).map(rel => rel.replace(/^\.\//, '')),
  ...runtimeJsPathsOf(pkg),
  ...displayMetaTargetsOf(packSpecifiersOf(patchYamls), pkg).flatMap(({ localeDir }) => [`${localeDir}/en.json`, `${localeDir}/zh.json`]),
  'content/manual.md',
  'content/templates/run/run.md',
  'scripts/doctor.mjs',
  'lib/doctor.js',
]
for (const required of [...new Set(requiredEntries)]) {
  check(has(required), `tarball 含 ${required}`)
}
for (const forbidden of ['.env', '.credentials' + '.yaml', 'node_modules', '_dist']) {
  check(!listed.some(rel => rel === forbidden || rel.startsWith(`${forbidden}/`)), `tarball 不含 ${forbidden}`)
}
check(exportDefaultOf(pkg.exports?.['./client']) === './lib/client.js', 'exports["./client"] 指向已存在的 lib/client.js')

// ── 发布面自足（BUG-227 / 219 / 228 / 239）：集合 = 公开合同的反投影；随包文本零 dev 引用 ──
check(listed.length >= 50, '防空语料：tarball 条目下限', `只列出 ${listed.length} 条——构建产物缺席或 files 被收窄成空`)
const closure = typeClosureOf(pkg, {
  read: rel => readFileSync(join(PACK, rel), 'utf8'),
  exists: rel => existsSync(join(PACK, rel)),
})
check(closure.unresolved.length === 0, '类型闭包可解析', closure.unresolved.slice(0, 4).join('；'))
let closureFixture: { entries?: unknown, files?: unknown } | null = null
try {
  const parsedFixture: unknown = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'shipped', 'type-closure.json'), 'utf8'))
  closureFixture = isRecordValue(parsedFixture) ? { entries: parsedFixture.entries, files: parsedFixture.files } : null
} catch { /* 缺失按漂移处理 */ }
check(
  closureFixture !== null
    && JSON.stringify(closureFixture.entries) === JSON.stringify(closure.entries)
    && JSON.stringify(closureFixture.files) === JSON.stringify(closure.files),
  '类型闭包夹具 = 盘上闭包',
  '重跑 node tools/record/record-type-closure.ts',
)
const surfaceProblems = [
  ...filesAllowlistIssues(pkg, { typeClosure: closure.files }),
  ...topLevelIssues(listed),
  ...typeSetIssues(listed.filter(rel => rel.startsWith('lib/types/')), closure.files),
]
check(surfaceProblems.length === 0, '发布集合 = 允许集 / exports.types 可达闭包', surfaceProblems.slice(0, 6).join('；'))
const TEXT = /\.(?:md|js|mjs|cjs|ts|tsx|yml|yaml|json)$/
const shippedTexts = listed.filter(rel => rel !== 'package.json' && TEXT.test(rel)).map(rel => ({ path: rel, text: readFileSync(join(PACK, rel), 'utf8') }))
check(shippedTexts.length >= 20, '防空语料：随包文本文件下限', `只读到 ${shippedTexts.length} 份——扫描面被收窄`)
const textProblems = shippedTextIssues(shippedTexts)
for (const name of ['README.md', 'README.zh.md']) {
  if (existsSync(join(PACK, name))) textProblems.push(...readmeUserSectionIssues(readFileSync(join(PACK, name), 'utf8')))
}
check(textProblems.length === 0, '随包文本零 dev 引用', textProblems.slice(0, 6).join('；'))
// 源侧扫描集 ⊇ 发布文本集（BUG-231）：keyless 只能扫它派生的那套；这里对真实 tarball 兜底。
const packAll: string[] = []
const collect = (dir: string): void => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) collect(abs)
    else packAll.push(relative(PACK, abs).split('\\').join('/'))
  }
}
collect(PACK)
const derivedSources = new Set(shippedSourceFilesOf(pkg, packAll))
const uncovered = shippedTexts.filter(({ path }) => !path.startsWith('lib/') && !derivedSources.has(path)).map(({ path }) => path)
check(uncovered.length === 0, '发布文本集 ⊆ 源侧扫描集', uncovered.slice(0, 6).join('；'))
check(derivedSources.size >= 20, '防空语料：源侧扫描集下限', `只派生 ${derivedSources.size} 份`)

// ── 发布物依赖闭包 = peers（BUG-229 / 232 / 238）：正向 require/import、反向死 peer、范围对账 ──
const readListed = (rel: string): string => readFileSync(join(PACK, rel), 'utf8')
const jsTexts = listed.filter(rel => /^lib\/[^/]+\.js$/.test(rel)).map(readListed)
const dtsTexts = listed.filter(rel => rel.startsWith('lib/types/') && rel.endsWith('.d.ts')).map(readListed)
const yamlTexts = listed.filter(rel => /\.ya?ml$/.test(rel)
  && (rel.startsWith('presets/') || rel.startsWith('workers/') || rel === 'cordis.patch.yml')).map(readListed)
check(jsTexts.length >= 5 && dtsTexts.length >= 5, '防空语料：发布物依赖扫描面', `js=${jsTexts.length} dts=${dtsTexts.length}`)
const depProblems = packDepsIssues({ pkg, jsTexts, dtsTexts, yamlTexts })
check(depProblems.length === 0, '发布物依赖闭包 = peers（正向/反向/范围）', depProblems.slice(0, 6).join('；'))

// client 模块表（2026-11-03 从 tests/pack/package-contract 迁入）：断言读 lib/client.js，
// 属构建产物面；keyless 回归必须能 fresh-clone 跑（无 lib/），故由本冒烟拥有——它本就要求
// lib/ 在位，缺席 exit 2。
const clientBundle = readFileSync(join(PACK, 'lib', 'client.js'), 'utf8')
const clientRequires = [...new Set([...clientBundle.matchAll(/require\("(@deepseek-ai\/[^"]+)"\)/g)].map(match => match[1] ?? ''))]
const inject = new Set(pkg.dsh?.client?.inject ?? [])
check(clientRequires.length > 0, 'client 模块表：构建产物含可检查的 @deepseek-ai require')
// BUG-608：所有 client 运行时 require 的 @deepseek-ai/* 宿主模块须同时声明在 dsh.client.inject 与 peerDependencies。
// 0.3.0 的浏览器模块表要求运行时走 `<pkg>/client` 子路径，但 package identity（inject / peer）仍是
// 包名本身；vendor 官方 client 包同样按包名声明 inject。断言必须按同一身份归一，否则会把
// 正确的 `/client` 运行时导入误报成未声明。
const hostPackageOf = (specifier: string): string => specifier.replace(/\/client$/, '')
for (const specifier of clientRequires) {
  const name = hostPackageOf(specifier)
  check(inject.has(name), `client 运行时 require ${specifier} 的包名 ${name} 已在 dsh.client.inject（BUG-608）`)
  check(Object.hasOwn(pkg.peerDependencies ?? {}, name), `client inject ${name} 已在 peerDependencies（BUG-608）`)
}
const manual = join(ROOT, '_dist', '安装手册.md')
const tgz = join(ROOT, '_dist', `dsh-deep-research-pack-${pkg.version}.tgz`)
if (existsSync(tgz)) {
  // 发布 manifest 收口（BUG-236）：tarball 的 package.json 不得带 devDependencies / workspace 协议。
  const manifestRead = spawnSync('tar', ['-xOf', tgz, 'package/package.json'], { encoding: 'utf8' })
  let packedManifest: Record<string, unknown> | undefined
  try {
    const parsedManifest: unknown = JSON.parse(manifestRead.stdout)
    packedManifest = isRecordValue(parsedManifest) ? parsedManifest : undefined
  } catch { packedManifest = undefined }
  check(packedManifest !== undefined, 'tarball manifest 可解析', manifestRead.stderr.slice(0, 300))
  check(packedManifest !== undefined && packedManifest.devDependencies === undefined,
    'tarball manifest 无 devDependencies（发布面剥离，BUG-236）',
    packedManifest === undefined ? '' : JSON.stringify(Object.keys(packedManifest.devDependencies ?? {})))
  const protocol = packedManifest === undefined ? [] : workspaceProtocolIssues(packedManifest)
  check(protocol.length === 0, 'tarball manifest 无 workspace 协议', protocol.slice(0, 4).join('；'))
  const scriptProblems = packedManifest === undefined ? [] : scriptIssues(packedManifest)
  check(scriptProblems.length === 0, 'tarball manifest 无 scripts（发布面剥离，BUG-249）', scriptProblems.join('；'))
}
if (existsSync(manual) && existsSync(tgz)) {
  const declared = /sha256\s*\|\s*`([0-9a-f]{64})`/.exec(readFileSync(manual, 'utf8'))?.[1] ?? null
  const actual = createHash('sha256').update(readFileSync(tgz)).digest('hex')
  check(declared !== null && declared === actual, '手册 sha256 = 实际 tarball', `${declared?.slice(0, 12) ?? '（缺）'} vs ${actual.slice(0, 12)}`)
  const listing = spawnSync('tar', ['-tvzf', tgz], { encoding: 'utf8' })
  const entries = listing.stdout.split('\n').filter(Boolean)
  check(listing.status === 0 && entries.length > 0, 'tarball 可列出', (listing.stderr || '').slice(-200))
  check(entries.every(line => !line.startsWith('l')), 'tarball 无 symlink 条目')
  check(entries.every(line => !/^[^\s]+\s+[^\s]*s[^\s]*\s/.test(line)), 'tarball 无 setuid 条目')
} else {
  console.log('SKIP  手册/ tarball 不在场：本次不验 sha256/条目（export-dist 后应重跑）')
}

// 可复现性：同一源码两次 npm pack 必须字节相同（tarball sha 相同）
const repro = mkdtempSync(join(tmpdir(), 'pack-repro-'))
try {
  const copy = join(repro, 'pack')
  cpSync(PACK, copy, { recursive: true })
  const outs = [join(repro, 'out1'), join(repro, 'out2')]
  for (const out of outs) {
    spawnSync('mkdir', ['-p', out])
    const r = spawnSync('npm', ['pack', '--ignore-scripts', '--pack-destination', out], {
      cwd: copy, encoding: 'utf8', env: scrubbedEnv({ npm_config_cache: join(repro, 'cache') }),
    })
    if (r.status !== 0) { check(false, 'npm pack 可复现性预跑', (r.stderr || '').slice(-300)); break }
  }
  const tgzs = outs.map((out) => {
    const files = readdirSync(out).filter(n => n.endsWith('.tgz'))
    return files.length === 1 ? join(out, files[0] ?? '') : null
  })
  const completeTgzs = tgzs.filter((p): p is string => p !== null)
  if (completeTgzs.length === tgzs.length && completeTgzs.every(p => existsSync(p))) {
    const hashes = completeTgzs.map(p => createHash('sha256').update(readFileSync(p)).digest('hex'))
    const first = hashes[0] ?? ''
    const second = hashes[1] ?? ''
    check(first === second, 'npm pack 两次同 sha（可复现）', `${first.slice(0, 12)} vs ${second.slice(0, 12)}`)
  }
} finally {
  rmSync(repro, { recursive: true, force: true })
}
check(pkg.scripts?.install === undefined && pkg.scripts?.postinstall === undefined && pkg.scripts?.prepare === undefined,
  '无安装期生命周期脚本（tarball 不需要 allowBuilds）')

// Piece ⑤F-1: publint 包导出/类型契约（复用 vendor/dsh/package.json 已解析依赖，仅排除 classic-script ./client 误报）
const rootDir = resolve(PACK, '../..')
const vendorRequire = createRequire(join(rootDir, 'vendor/dsh/package.json'))
const publintModule: unknown = vendorRequire('publint')
if (!isPublintModule(publintModule)) {
  console.error('pack.e2e: vendor publint 模块形态不符（缺 publint 函数）')
  process.exit(2)
}
const { publint } = publintModule
const { messages: publintMessages } = await publint({ pkgDir: PACK, pack: 'npm' })
const publintReal = publintMessages.filter(m => !isBrowserBundleFormatFalsePositive(m))
check(
  publintReal.length === 0,
  'publint 包导出/类型契约零问题（仅排除 browser classic-script ./client 已知误报）',
  publintReal.map((m) => {
    const code = typeof m.code === 'string' ? m.code : JSON.stringify(m.code)
    const pathText = Array.isArray(m.path)
      ? m.path.map(part => (typeof part === 'string' ? part : JSON.stringify(part))).join('.')
      : ''
    return `${code}:${pathText}`
  }).join('；'),
)

// Piece ⑤F-2: NodeNext 声明文件显式扩展名检查（同源 vendor/dsh/scripts/verify-node-next-types.ts：禁止无扩展名相对导入）
const typesRoot = join(PACK, 'lib/types')
const badDtsSpecs: string[] = []
if (existsSync(typesRoot)) {
  const walkDts = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name)
      if (ent.isDirectory()) { walkDts(full); continue }
      if (!ent.name.endsWith('.d.ts')) continue
      const content = readFileSync(full, 'utf8')
      for (const m of content.matchAll(/(?:from\s*|import\s*\(\s*|import\s+)["'](\.{1,2}(?:\/[^"']*)?)["']/g)) {
        if (!/\.[^/.]+$/.test(m[1] ?? '')) {
          badDtsSpecs.push(`${full.slice(typesRoot.length + 1)} -> ${m[1]}`)
        }
      }
    }
  }
  walkDts(typesRoot)
}
check(
  badDtsSpecs.length === 0,
  'NodeNext .d.ts 声明文件全部相对导入带显式扩展名',
  badDtsSpecs.slice(0, 5).join('；'),
)

// Piece ⑤F-3: 真实外部 NodeNext tsc 消费编译校验（镜像 vendor/dsh/scripts/verify-node-next-types.ts）
const packName = pkg.name ?? ''
const typeSpecifiers: string[] = []
for (const [subpath, target] of Object.entries(pkg.exports ?? {})) {
  if (subpath.includes('*') || subpath === './package.json') continue
  if (target && typeof target === 'object' && 'types' in target && typeof target.types === 'string') {
    typeSpecifiers.push(subpath === '.' ? packName : `${packName}/${subpath.slice(2)}`)
  }
}
const expectedTypeEntryCount = Array.isArray(closureFixture?.entries) ? closureFixture.entries.length : 0
check(
  expectedTypeEntryCount > 0 && typeSpecifiers.length === expectedTypeEntryCount,
  `exports.*.types 公开类型入口数与类型闭包夹具一致（期望 ${expectedTypeEntryCount}，实得 ${typeSpecifiers.length}）`,
)

const nodeNextTmp = mkdtempSync(join(tmpdir(), 'pack-nodenext-consumer-'))
try {
  const pkgInstallDir = join(nodeNextTmp, 'node_modules', packName)
  for (const rel of listed) {
    const src = join(PACK, rel)
    const dst = join(pkgInstallDir, rel)
    mkdirSync(dirname(dst), { recursive: true })
    cpSync(src, dst)
  }
  writeFileSync(join(pkgInstallDir, 'package.json'), `${JSON.stringify(stripScripts(stripDevDependencies({ ...pkg })), null, 2)}\n`)

  const linkIfPresent = (source: string, dest: string): void => {
    if (!existsSync(source) || existsSync(dest)) return
    mkdirSync(dirname(dest), { recursive: true })
    symlinkSync(source, dest, 'dir')
  }
  const searchNodeModules = [
    join(PACK, 'node_modules'),
    join(ROOT, 'node_modules'),
    join(ROOT, 'vendor/dsh/node_modules'),
  ]
  for (const peer of Object.keys(pkg.peerDependencies ?? {})) {
    for (const nm of searchNodeModules) {
      linkIfPresent(join(nm, peer), join(nodeNextTmp, 'node_modules', peer))
    }
  }
  for (const nm of searchNodeModules) {
    const typesDir = join(nm, '@types')
    if (existsSync(typesDir)) {
      for (const ent of readdirSync(typesDir)) {
        linkIfPresent(join(typesDir, ent), join(nodeNextTmp, 'node_modules', '@types', ent))
      }
    }
  }

  writeFileSync(join(nodeNextTmp, 'package.json'), `${JSON.stringify({ name: 'nodenext-consumer', private: true, type: 'module' }, null, 2)}\n`)
  const consumeLines = typeSpecifiers.map((spec, idx) => `import * as exp${idx} from ${JSON.stringify(spec)};\nvoid exp${idx};`)
  writeFileSync(join(nodeNextTmp, 'consume.ts'), `${consumeLines.join('\n')}\n`)
  const runNodeNextTsc = (skipLibCheck: boolean): ReturnType<typeof spawnSync> => {
    writeFileSync(join(nodeNextTmp, 'tsconfig.json'), `${JSON.stringify({
      compilerOptions: {
        target: 'es2024',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        skipLibCheck,
        noEmit: true,
        types: ['node'],
      },
      include: ['consume.ts'],
    }, null, 2)}\n`)
    return spawnSync(process.execPath, [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', join(nodeNextTmp, 'tsconfig.json'), '--pretty', 'false'], {
      cwd: nodeNextTmp,
      encoding: 'utf8',
    })
  }
  const strictRes = runNodeNextTsc(false)
  const strictDiag = `${String(strictRes.stdout)}${String(strictRes.stderr)}`.trim()
  check(
    strictRes.status === 0,
    `外部 NodeNext 项目消费 ${typeSpecifiers.length} 个 exports.*.types 严格编译（skipLibCheck: false）通过`,
    strictDiag.split('\n').slice(0, 6).join(' | '),
  )
} finally {
  rmSync(nodeNextTmp, { recursive: true, force: true })
}

finish(`（${listed.length} 个 tarball 条目；导出/入口/凭据/publint/NodeNext 边界）`)
