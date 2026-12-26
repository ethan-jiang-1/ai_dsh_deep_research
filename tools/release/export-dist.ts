#!/usr/bin/env node
// export-dist.ts — 一条命令出完整交付：tarball + 安装手册 → _dist/。
// 精神移植自 ai_dsh_architect tools/release/export-dist.ts（docs/distribution.md 的导出合同）：
//   ① 手册是**生成物**不是手写物——版本/日期/条目数在导出时注入，手册与旁边的 tarball 不能漂移；
//   ② 打包步骤 = release.entry 每轮证明的同一条 `npm pack`（cache 钉进仓库 gitignored 区，
//      工具态纪律：npm 不碰 ~/.npm）；inventory 在导出的产物本体上重申发布边界；
//   ③ 手册正文每一步都走 lifecycle.entry / release.entry 验证过的路径（profile init → plugin add → 真启动），
//      是被证明过的顺序，不是设想；
//   ④ _dist/ 是导出目的地，不是源——tarball gitignored，安装手册与 market.json 是仅有的 tracked 例外
//      （verify 门禁 dist-manual-version / market-index 钉版本一致：版本动 → 必须同 diff 重导出）。
// 导出不是发布：不动版本、不跑自带门禁之外的面、不发布任何东西——打包的是当下工作树的 pack；
// 市场索引（_dist/market.json）与 tarball/手册同源同版本，供 Plugins → Discover 添加。
//
// 用法：node tools/release/export-dist.ts

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localDateStr } from '../../checks/lib/shared/local-date.ts'
import { atomicWriteFile } from '../../checks/lib/shared/safe-write.ts'
import { packInputRoots, writeBuildManifest } from '../../checks/lib/shared/artifact-freshness.ts'
import { writeMarketIndex } from './market.ts'
import { stripDevDependencies, stripScripts } from '../../checks/lib/repo/publish-manifest.ts'
import { displayMetaTargetsOf, packSpecifiersOf, runtimeJsPathsOf } from '../../checks/lib/repo/shipped-surface.ts'
import type { PackManifest } from '../../checks/lib/repo/shipped-surface.ts'
import { collectReleaseAnchorInput, evaluateRelease } from '../../checks/lib/repo/release-anchor.ts'
import { isRecord } from '../../checks/lib/shared/unknown-readers.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const DIST = join(ROOT, '_dist')
const MANUAL = '安装手册.md'

const jsonRecordOf = (value: unknown, label: string): Record<string, unknown> => {
  if (!isRecord(value)) throw new Error(`export-dist: ${label} 不是 JSON 对象`)
  return value
}
/** 读取必备字符串字段（缺席/异型即 fail-loud）。非 shared textOf：本件 fail-loud，shared 版降级成文本。 */
const textOf = (value: unknown, label: string): string => {
  if (typeof value !== 'string') throw new Error(`export-dist: ${label} 缺失或不是字符串`)
  return value
}
/** 读取可选字符串数组（`dsh.bundle.patch` 这类发布边界清单）。非 shared stringsOf：本件 fail-loud（含非字符串即抛），shared 版过滤降级。 */
const stringsOf = (value: unknown, label: string): readonly string[] => {
  if (!Array.isArray(value)) throw new Error(`export-dist: ${label} 必须是字符串数组`)
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') throw new Error(`export-dist: ${label} 必须是字符串数组`)
    out.push(item)
  }
  return out
}
/** package.json engines 面：本脚本读取 `dsh` 与 `node` 版本声明（缺席 = 未声明，交给展示层写「缺」）。 */
const enginesOf = (value: unknown): { dsh?: string; node?: string } | undefined => {
  if (value === undefined) return undefined
  const engines = jsonRecordOf(value, 'package.json engines')
  const out: { dsh?: string; node?: string } = {}
  if (engines.dsh !== undefined) out.dsh = textOf(engines.dsh, 'package.json engines.dsh')
  if (engines.node !== undefined) out.node = textOf(engines.node, 'package.json engines.node')
  return Object.keys(out).length === 0 ? undefined : out
}
/** 本脚本消费的 `dsh` 面：`bundle.patch` 指向随包挂载的 patch YAML。 */
const dshOf = (value: unknown): ExportPackageManifest['dsh'] => {
  if (value === undefined) return undefined
  const dsh = jsonRecordOf(value, 'package.json dsh')
  if (dsh.bundle === undefined) return undefined
  const bundle = jsonRecordOf(dsh.bundle, 'package.json dsh.bundle')
  if (bundle.patch === undefined) return undefined
  return { bundle: { patch: stringsOf(bundle.patch, 'package.json dsh.bundle.patch') } }
}

const failed: string[] = []
const report = (name: string, ok: boolean, detail: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed.push(name)
}

/** 本脚本读取的 package.json 面（依赖 / 版本 / 发布边界判据）。 */
interface ExportPackageManifest extends PackManifest {
  name?: string
  version: string
  engines?: { dsh?: string; node?: string }
  dsh?: { bundle?: { patch?: readonly string[] } }
}

try {
  const rootJson: unknown = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  const packJson: unknown = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
  const rootPkg = jsonRecordOf(rootJson, '根 package.json')
  const packPkg = jsonRecordOf(packJson, 'packages/deep-research-pack/package.json')
  // exports 供 displayMetaTargetsOf 派生 locale 目录；files 不在本脚本消费面内。
  const packExports = packPkg.exports === undefined ? undefined : jsonRecordOf(packPkg.exports, 'package.json exports')
  const packEngines = enginesOf(packPkg.engines)
  const packDsh = dshOf(packPkg.dsh)
  const pkg: ExportPackageManifest = {
    version: textOf(packPkg.version, 'pack version'),
    ...(packExports === undefined ? {} : { exports: packExports }),
    ...(packEngines === undefined ? {} : { engines: packEngines }),
    ...(packDsh === undefined ? {} : { dsh: packDsh }),
  }
  const dshEngine = pkg.engines?.dsh ?? '（缺）'
  const nodeEngine = pkg.engines?.node ?? '（缺）'
  // Markdown 表格的单元格里必须转义竖线；表格注入与本仓引擎范围副本共用这个安全形态。
  const nodeEngineTable = nodeEngine.replaceAll('|', '\\|')
  const version = pkg.version
  const tarballName = `dsh-deep-research-pack-${version}.tgz`

  // 前置发布锚护栏：已打 tag 指在历史 commit 时拒绝重导 _dist/（允许在已打上一版 tag 的 HEAD 上升版新号）。
  const anchorProblems = evaluateRelease({
    ...collectReleaseAnchorInput({
      rootVersion: textOf(rootPkg.version, '根 package.json version'),
      packVersion: version,
      runGit: args => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }),
    }),
    checkHeadTag: false,
  })
  if (anchorProblems.length > 0) {
    for (const p of anchorProblems) report('release-anchor', false, `[${p.code}] ${p.message}`)
    throw new Error('发布版本锚检查失败，拒绝复用已占用的 tag 号重导 _dist/')
  }
  report('release-anchor', true, `version=${version}`)

  // 全新导出：只清本脚本自己的既有产物，不碰放进 _dist/ 的其他东西。
  mkdirSync(DIST, { recursive: true })
  for (const name of readdirSync(DIST)) {
    if (name === MANUAL || name === 'build-manifest.json' || /^dsh-deep-research-pack-.*\.tgz$/.test(name)) {
      rmSync(join(DIST, name), { force: true })
    }
  }

  // 1. 显式构建 + 打包：不把“构建发生了”押在 npm 的 prepack 上（ignore-scripts 环境会
  //    静默跳过 prepack 发陈旧 lib/）。先 pnpm build，再 npm pack --ignore-scripts。
  const built = spawnSync('pnpm', ['build'], { cwd: PACK, encoding: 'utf8' })
  report('pnpm build', built.status === 0,
    `exit ${built.status}${built.stderr.trim() ? `：${built.stderr.trim().split('\n').slice(-2).join(' ')}` : ''}`)
  if (built.status !== 0) throw new Error('构建失败，拒绝打包陈旧 lib/')
  const scratch = mkdtempSync(join(tmpdir(), 'dsh-export-dist-'))
  // 发布 manifest 收口（BUG-236）：在 staging 副本里剥离 devDependencies，再从副本打包——
  // 源 package.json 不动（构建仍需要 devDeps），tarball 的 manifest 不带 workspace 协议。
  const stage = join(scratch, 'stage')
  cpSync(PACK, stage, {
    recursive: true,
    filter: (src) => {
      const segs = src.replaceAll('\\', '/').split('/')
      return !segs.includes('node_modules') && !segs.includes('.git')
    },
  })
  const stageJson: unknown = JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8'))
  writeFileSync(join(stage, 'package.json'), `${JSON.stringify(stripScripts(stripDevDependencies(jsonRecordOf(stageJson, 'staging package.json'))), null, 2)}\n`)
  const packed = spawnSync('npm', ['pack', '--ignore-scripts', '--pack-destination', DIST, '--cache', join(scratch, 'npm-cache')], {
    cwd: stage, encoding: 'utf8',
  })
  rmSync(scratch, { recursive: true, force: true })
  const packedName = packed.stdout.trim().split('\n').filter(Boolean).pop()
  const packOk = packed.status === 0 && packedName === tarballName
  report('npm pack', packOk,
    `exit ${packed.status}, ${packedName ?? '无 tarball'}${packed.stderr.trim() ? `：${packed.stderr.trim().split('\n')[0]}` : ''}`)
  if (!packOk) throw new Error('npm pack 失败，拒绝更新 _dist 元数据')

  // 2. inventory——发布边界在导出的产物本体上重申：必备条目在场、全部 preset 随包、
  //    content 与诊断 doctor 随包、tarball 里没有 package/ 之外的东西
  const tarball = join(DIST, tarballName)
  const tarballSha = createHash('sha256').update(readFileSync(tarball)).digest('hex')
  const listed = spawnSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
  const entries = listed.stdout.split('\n').filter(Boolean)
  const patchYamls = (pkg.dsh?.bundle?.patch ?? []).map(rel => readFileSync(join(PACK, rel), 'utf8'))
  const metaTargets = displayMetaTargetsOf(packSpecifiersOf(patchYamls), pkg)
  const must = [
    'package/LICENSE',
    'package/README.md',
    'package/README.zh.md',
    'package/package.json',
    'package/content/manual.md',
    'package/content/templates/run/run.md',
    'package/scripts/doctor.mjs',
    'package/lib/doctor.js',
    'package/icon.svg',
    ...(pkg.dsh?.bundle?.patch ?? []).map(rel => `package/${rel.replace(/^\.\//, '')}`),
    ...runtimeJsPathsOf(pkg).map(rel => `package/${rel}`),
    ...metaTargets.flatMap(({ localeDir }) => [`package/${localeDir}/en.json`, `package/${localeDir}/zh.json`]),
  ]
  const missing = must.filter(entry => !entries.includes(entry))
  // 发布边界：sourcemap 与 lib/types 下的 JS 是构建中间产物，不是运行时；进包即用户装垃圾
  // （DSH 自家包约定：不发布 src / JS maps / declaration maps）。
  const forbidden = entries.filter(entry => /^package\/lib\/.*\.(?:js\.map|map)$/.test(entry) || /^package\/lib\/types\/.*\.js$/.test(entry))
  // 角色 id 允许连字符（method-editor），不能只匹配 [a-z]+；同时与盘上 preset 数逐个对账，
  // 少于应有数量即红（否则第 5 个 preset 缺席也能靠 >= 4 静默通过）。
  const expectedPresetRows = readdirSync(join(PACK, 'presets')).filter(f => f.endsWith('.patch.yml')).length
  const presetRows = entries.filter(e => /^package\/presets\/[a-z0-9][a-z0-9-]*\.patch\.yml$/.test(e)).length
  const skills = entries.filter(e => e.endsWith('/SKILL.md')).length
  const templates = entries.filter(e => e.startsWith('package/content/templates/')).length
  const outside = entries.filter(e => !e.startsWith('package/'))
  const inventoryOk = listed.status === 0 && missing.length === 0 && forbidden.length === 0 && outside.length === 0 && expectedPresetRows > 0 && presetRows === expectedPresetRows && skills > 0 && templates > 0
  report('inventory',
    inventoryOk,
    missing.length > 0 ? `缺：${missing.join(', ')}`
      : forbidden.length > 0 ? `构建中间产物进包：${forbidden.slice(0, 5).join(', ')}${forbidden.length > 5 ? '…' : ''}（改 package.json files 排除）`
        : outside.length > 0 ? `package/ 之外的条目：${outside.join(', ')}`
          : `${entries.length} 条目，preset 行 ${presetRows}/${expectedPresetRows}，skill ${skills}，模板 ${templates}`)
  if (!inventoryOk) throw new Error('inventory 校验失败，拒绝更新 _dist 元数据')

  // 3. 手册——版本/日期/条目数注入，让它指名它旁边这份产物；步骤 = release.entry 的路径
  //    日期 = 本地口径（人读日期行；UTC slice 在 00:00–08:00 窗口差一天——BUG-017 同款口径纪律）
  const date = localDateStr()
  const manual = readFileSync(join(ROOT, 'tools', 'release', 'product-manual.md'), 'utf8')
    .replaceAll('{{version}}', version)
    .replaceAll('{{tarballName}}', tarballName)
    .replaceAll('{{date}}', date)
    .replaceAll('{{sha256}}', tarballSha)
    .replaceAll('{{dshEngine}}', dshEngine)
    .replaceAll('{{nodeEngine}}', nodeEngine)
    .replaceAll('{{nodeEngineTable}}', nodeEngineTable)
    .replaceAll('{{entryCount}}', String(entries.length))

  atomicWriteFile(join(DIST, MANUAL), manual, { mode: 0o644 })
  report('手册写入', true, `${MANUAL} — 版本 ${version}，${date}`)

  // 4. 市场索引——staged 发现面：npm 未发布时只给合法空索引（plugins: []）+ staged 文案，
  //    不列 source=npm 条目；发布后再由发布流程恢复。
  const market = writeMarketIndex()
  report('市场索引', true, `market.json — staged（0 installable entries），${market.bytes}B，sha256 ${market.sha256.slice(0, 12)}…`)

  // 5. 构建清单（BUG-181）：源指纹 + tarball 哈希；lifecycle 优先对清单，删除/替换源文件
  //    不会被「剩余文件最大 mtime」蒙混过去。
  const manifest = writeBuildManifest({
    artifact: tarball,
    roots: packInputRoots(PACK),
    manifestPath: join(DIST, 'build-manifest.json'),
  })
  report('构建清单', true, `build-manifest.json — source ${manifest.sourceFingerprint.slice(0, 12)}…（${manifest.sourceFiles} files）`)

  console.log('\n_dist/ 内容：')
  for (const name of readdirSync(DIST).sort()) console.log(`  ${name}`)
} catch (error) {
  report('意外失败', false, String(error))
}

if (failed.length > 0) {
  console.log(`\nexport-dist: ${failed.length} 步失败`)
  process.exit(1)
}
console.log('\nexport-dist: 全绿')
