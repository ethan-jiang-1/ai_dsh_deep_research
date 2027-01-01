#!/usr/bin/env node
// doctor.e2e — 安装形状诊断 doctor 的 keyless 判据（D40）：真入口、假 anchor/profile/home。
//
// 证：齐全绿 / 缺 pack 红 / engines 不匹配红 / 坏设置 warn 不红 / 不改写 profile 依赖 / 明确标注运行时装载未验证。
// 前置：vendor/dsh 的 CLI package.json 在盘（fake anchor 版本从它派生）；不联网、不起 dsh。
// 用法：node checks/smoke/doctor.e2e.ts
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { displayMetaTargetsOf, packSpecifiersOf, runtimeJsPathsOf } from '../lib/repo/shipped-surface.ts'
import type { PackManifest } from '../lib/repo/shipped-surface.ts'
import { fileURLToPath } from 'node:url'
import { createSmokeChecks } from '../lib/harness/smoke-checks.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const DOCTOR = join(PACK, 'scripts', 'doctor.mjs')
const TEMP = join(ROOT, 'runtime', 'smoke-workspace', `doctor.e2e-${process.pid}`)

const { check, finish } = createSmokeChecks({ label: 'doctor.e2e', order: 'name-first' })
/** pack `package.json` 的读取面（本脚本 + shipped-surface 判据实际消费的字段）。 */
interface PackPackageJson extends PackManifest {
  version: string
  dsh?: { bundle?: { patch?: readonly string[] } } | undefined
}

/** plain object 守卫（package.json 是外部 JSON）。 */
const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** 当前 vendor 钉版的 CLI 版本（doctor 的 engines.dsh 门只能对其通过）。 */
const ANCHOR_VERSION = (() => {
  const raw: unknown = JSON.parse(readFileSync(join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'package.json'), 'utf8'))
  if (!isPlainRecord(raw)) throw new Error('doctor.e2e: vendor dsh CLI package.json 不是对象')
  const { version } = raw
  if (typeof version !== 'string') throw new Error('doctor.e2e: vendor dsh CLI package.json 缺 version')
  return version
})()

/** 读 pack `package.json`：`JSON.parse` 的 any 只在本层出现，逐字段验形后才进消费面。 */
function readPackPackageJson(): PackPackageJson {
  const raw: unknown = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
  if (!isPlainRecord(raw)) throw new Error('doctor.e2e: pack package.json 不是对象')
  const { version } = raw
  if (typeof version !== 'string') throw new Error('doctor.e2e: pack package.json 缺 version 字符串')
  const dsh = isPlainRecord(raw.dsh) ? raw.dsh : undefined
  const bundle = dsh !== undefined && isPlainRecord(dsh.bundle) ? dsh.bundle : undefined
  const rawPatch = bundle !== undefined && Array.isArray(bundle.patch) ? bundle.patch : []
  const patch = rawPatch.map((rel): string => {
    if (typeof rel !== 'string') throw new Error('doctor.e2e: pack package.json dsh.bundle.patch 含非字符串条目')
    return rel
  })
  return {
    version,
    dsh: { bundle: { patch } },
    ...(isPlainRecord(raw.exports) ? { exports: raw.exports } : {}),
  }
}

const packPkg = readPackPackageJson()
const packVersion = packPkg.version
const packPatchYamls = (packPkg.dsh?.bundle?.patch ?? []).map(rel => readFileSync(join(PACK, rel), 'utf8'))
const packMetaTargets = displayMetaTargetsOf(packSpecifiersOf(packPatchYamls), packPkg)

function sandbox(): { home: string, anchor: string, ws: string, profile: string } {
  rmSync(TEMP, { recursive: true, force: true })
  const home = join(TEMP, 'home')
  const anchor = join(TEMP, 'anchor')
  const ws = join(TEMP, 'ws')
  const profile = join(home, 'profiles', 'deep-research')
  for (const dir of [home, anchor, ws, profile, join(profile, 'node_modules', 'dsh-deep-research-pack'),
    join(home, 'deep-research')]) {
    mkdirSync(dir, { recursive: true })
  }
  writeFileSync(join(anchor, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: ANCHOR_VERSION, type: 'module' }))
  const installed = join(profile, 'node_modules', 'dsh-deep-research-pack')
  writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'dsh-deep-research-pack', version: packVersion }))
  writeFileSync(join(installed, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
  for (const rel of (packPkg.dsh?.bundle?.patch ?? []).map(p => p.replace(/^\.\//, ''))) {
    const abs = join(installed, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, '')
  }
  mkdirSync(join(installed, 'lib'), { recursive: true })
  for (const rel of runtimeJsPathsOf(packPkg)) {
    writeFileSync(join(installed, rel), '')
  }
  mkdirSync(join(installed, 'content'), { recursive: true })
  writeFileSync(join(installed, 'content', 'manual.md'), '')
  for (const { localeDir } of packMetaTargets) {
    mkdirSync(join(installed, localeDir), { recursive: true })
    writeFileSync(join(installed, localeDir, 'en.json'), '{}')
    writeFileSync(join(installed, localeDir, 'zh.json'), '{}')
  }
  writeFileSync(join(home, 'deep-research', 'settings.json'), JSON.stringify({ schemaVersion: 2, workspace: ws, updatedAt: new Date().toISOString() }))
  return { home, anchor, ws, profile }
}

function writeProfile(profile: string, { withPack = true }: { withPack?: boolean } = {}): void {
  const bundles = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app']
  if (withPack) bundles.push('dsh-deep-research-pack')
  writeFileSync(join(profile, 'package.json'), JSON.stringify({
    name: 'deep-research',
    dependencies: { 'dsh-deep-research-pack': packVersion },
    dsh: { profile: { bundles } },
  }))
}

/** doctor 运行入参（home/anchor/ws 由沙箱给；extra = 追加参数；path = 覆盖 PATH）。 */
interface DoctorRunOptions {
  home: string
  anchor: string
  ws: string
  extra?: string[]
  path?: string | null
}

function runDoctor({ home, anchor, ws, extra = [], path = null }: DoctorRunOptions) {
  return spawnSync(process.execPath, [DOCTOR, '--profile', 'deep-research', '--home', home,
    '--install-anchor', join(anchor, 'package.json'), '--workspace', ws, '--install-only', ...extra],
  { encoding: 'utf8', env: scrubbedEnv({ DSH_HOME: home, DEEP_RESEARCH_WORKSPACE: '', ...(path === null ? {} : { PATH: path }) }) })
}

/** 假 dsh：只回 `--dump-config` 的行名（不起服务、不联网），用于配置行探针的正/负判据。 */
function installFakeDsh(binDir: string, names: string[]): void {
  mkdirSync(binDir, { recursive: true })
  const script = join(binDir, 'dump.mjs')
  writeFileSync(script, `const names = ${JSON.stringify(names)}\nfor (const name of names) console.log('  name: ' + name)\n`)
  const bin = join(binDir, 'dsh')
  writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`)
  chmodSync(bin, 0o755)
}

const box = sandbox()
try {
  writeProfile(box.profile)
  const ok = runDoctor(box)
  check('齐全：doctor 通过', ok.status === 0 && ok.stdout.includes('doctor: 通过'), `${ok.status}\n${ok.stdout}\n${ok.stderr}`)
  check('齐全：输出 profile/工作区/原生团队能力', /profile 含本包/.test(ok.stdout) && /工作区/.test(ok.stdout) && /原生团队能力/.test(ok.stdout), ok.stdout)
  check('齐全：明确标注运行时装载未验证', ok.stdout.includes('note 运行时装载') && ok.stdout.includes('不替代真启动'), ok.stdout)

  writeProfile(box.profile, { withPack: false })
  const missing = runDoctor(box)
  check('缺 pack：exit 1 且点名', missing.status === 1 && /profile 含本包/.test(missing.stdout), `${missing.status}\n${missing.stdout}`)

  writeProfile(box.profile)
  writeFileSync(join(box.anchor, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '9.9.9', type: 'module' }))
  const engines = runDoctor(box)
  check('engines 不匹配：exit 1 且点名', engines.status === 1 && /engines\.dsh/.test(engines.stdout), `${engines.status}\n${engines.stdout}`)

  writeFileSync(join(box.anchor, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: ANCHOR_VERSION, type: 'module' }))
  rmSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'lib', 'client.js'))
  const half = runDoctor(box)
  check('半装：缺安装副本 client 产物 → exit 1 且点名', half.status === 1 && /安装副本完整性/.test(half.stdout), `${half.status}\n${half.stdout}`)
  writeFileSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'lib', 'client.js'), '')
  rmSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'lib', 'startup.js'))
  const halfStartup = runDoctor(box)
  check('半装：缺 startup 行产物 → exit 1 且点名', halfStartup.status === 1 && /安装副本完整性/.test(halfStartup.stdout), `${halfStartup.status}\n${halfStartup.stdout}`)
  writeFileSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'lib', 'startup.js'), '')

  rmSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'lib', 'defaults.js'))
  const halfDefaults = runDoctor(box)
  check('半装：缺 defaults 行产物 → exit 1 且点名 lib/defaults.js', halfDefaults.status === 1 && /lib\/defaults\.js/.test(halfDefaults.stdout), `${halfDefaults.status}\n${halfDefaults.stdout}`)
  writeFileSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'lib', 'defaults.js'), '')

  rmSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'workers', 'research-worker.patch.yml'))
  const halfWorker = runDoctor(box)
  check('半装：缺 worker patch → exit 1 且点名 workers/research-worker.patch.yml', halfWorker.status === 1 && /workers\/research-worker\.patch\.yml/.test(halfWorker.stdout), `${halfWorker.status}\n${halfWorker.stdout}`)
  writeFileSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'workers', 'research-worker.patch.yml'), '')

  rmSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'locale-defaults', 'zh.json'))
  const halfLocale = runDoctor(box)
  check('半装：缺子路径 locale → exit 1 且点名 locale-defaults/zh.json', halfLocale.status === 1 && /locale-defaults\/zh\.json/.test(halfLocale.stdout), `${halfLocale.status}\n${halfLocale.stdout}`)
  writeFileSync(join(box.profile, 'node_modules', 'dsh-deep-research-pack', 'locale-defaults', 'zh.json'), '{}')

  writeFileSync(join(box.home, 'deep-research', 'settings.json'), '{not json')
  const corrupt = runDoctor(box)
  check('坏设置：warn 不红', corrupt.status === 0 && /deep-research 设置文件/.test(corrupt.stdout), `${corrupt.status}\n${corrupt.stdout}`)
  check('doctor 不改写 profile 依赖清单', readFileSync(join(box.profile, 'package.json'), 'utf8').includes('dsh-deep-research-pack'))

  // 配置行探针（2026-11-25 接手诊断 D10）：真 profile 形态（含 cordis.yml）+ 假 dsh 回 dump。
  // 正判据 = 行全在 → 通过；负判据 = 少一行 → exit 1 且点名该行。
  const packNames: string[] = []
  for (const match of readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')
    .matchAll(/name:\s*'?(dsh-deep-research-pack[^'\s]*)'?/g)) {
    const name = match[1]
    if (name !== undefined) packNames.push(name)
  }
  writeFileSync(join(box.profile, 'cordis.yml'), '# doctor.e2e probe\n')
  const mountedBin = join(TEMP, 'bin-mounted')
  installFakeDsh(mountedBin, packNames)
  const mounted = runDoctor({ ...box, path: `${mountedBin}:${process.env.PATH ?? ''}` })
  check('配置行：本包行全在 effective config → 通过',
    mounted.status === 0 && new RegExp(`配置行 — ${packNames.length} 个本包行`).test(mounted.stdout), `${mounted.status}\n${mounted.stdout}`)
  const missingBin = join(TEMP, 'bin-missing')
  installFakeDsh(missingBin, packNames.filter(name => name !== 'dsh-deep-research-pack/startup'))
  const missingRow = runDoctor({ ...box, path: `${missingBin}:${process.env.PATH ?? ''}` })
  check('配置行：缺 startup 行 → exit 1 且点名',
    missingRow.status === 1 && /effective config 缺 .*startup/.test(missingRow.stdout), `${missingRow.status}\n${missingRow.stdout}`)
  rmSync(join(box.profile, 'cordis.yml'))
} finally {
  rmSync(TEMP, { recursive: true, force: true })
}

finish()
