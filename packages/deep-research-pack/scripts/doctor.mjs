#!/usr/bin/env node
/**
 * dsh-deep-research-doctor — 只读诊断（D40）。
 *
 * 检查：pack engines / custom profile roster / 安装副本版本 / **挂载行（--dump-config）** /
 * 团队层 / 设置文件与工作区 / 模型凭据。**不安装、不启动、不写 profile、不写设置**；
 * 修复动作只打印建议。
 *
 * 退出码：0 = 无硬失败（可有 warning）；1 = 硬失败；2 = 用法/前置缺失。
 *
 * 用法：
 *   dsh-deep-research-doctor [--profile <name>] [--home <dir>] [--workspace <dir>] [--install-only]
 *                            [--install-anchor <dir|package.json>]
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDshHome, resolvePathInput } from './lib/dsh-home.mjs'
import { findDshExecutableForAnchor, inferInstallAnchor } from './lib/install-anchor.mjs'
import { credentialStatus } from './lib/credentials-status.mjs'
import {
  PACK_NAME, WEB_APP_BUNDLE, checkEngines, checkNodeEngine, installedPackVersion, packManifest,
  profileBundles, profileDirectory, readProfileManifest, validateProfileName,
} from './lib/profile-read.mjs'
import { installedLegacyTeamVersion, LEGACY_TEAM_LAYER } from './lib/team-layer.mjs'
import {
  evaluateDumpConfig, evaluateSettingsJson, expectedPackRowsOf, missingInstalledFiles,
} from './lib/doctor-core.mjs'

const PACK = resolve(fileURLToPath(new URL('..', import.meta.url)))
const pkg = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
const argv = process.argv.slice(2)
const installOnly = argv.includes('--install-only')

const argValue = (name) => {
  const prefix = `--${name}=`
  const eq = argv.find((item) => item.startsWith(prefix))
  if (eq !== undefined) {
    const value = eq.slice(prefix.length)
    if (value === '') {
      console.error(`doctor: --${name} 需要一个值`)
      process.exit(2)
    }
    return value
  }
  const index = argv.indexOf(`--${name}`)
  if (index === -1) return null
  const value = argv[index + 1]
  if (value === undefined || value === '' || value.startsWith('-')) {
    console.error(`doctor: --${name} 需要一个值`)
    process.exit(2)
  }
  return value
}
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法：dsh-deep-research-doctor [--profile <name>] [--home <dir>] [--workspace <dir>] [--install-only] [--install-anchor <dir|package.json>]')
  process.exit(0)
}

const failures = []
const warnings = []
const record = (ok, label, detail) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail === '' ? '' : ` — ${detail}`}`)
  if (!ok) failures.push(label)
}
const warn = (label, detail) => {
  console.log(`warn ${label}${detail === '' ? '' : ` — ${detail}`}`)
  warnings.push(label)
}

const home = resolvePathInput(argValue('home') ?? resolveDshHome(process.env))
const profile = argValue('profile') ?? 'deep-research'
if (!validateProfileName(profile)) {
  console.error(`doctor: --profile 非法名称 ${JSON.stringify(profile)}`)
  process.exit(2)
}
const profileDir = profileDirectory(home, profile)
const workspaceArg = argValue('workspace')

// 1) pack manifest + engines
const pack = packManifest(PACK)
record(pack.version === String(pkg.version), 'pack 版本', `${pack.version}`)
const nodeEngine = checkNodeEngine({ packVersion: pack.version, enginesNode: pack.enginesNode, nodeVersion: process.versions.node })
record(nodeEngine.ok, 'engines.node', nodeEngine.error ?? `Node ${process.versions.node} 满足 ${pack.enginesNode}`)
let anchor = null
try {
  anchor = inferInstallAnchor({ explicit: argValue('install-anchor'), env: process.env })
} catch (error) {
  warn('安装锚', `${error instanceof Error ? error.message : String(error)}`)
}
if (anchor === null) {
  // 有安装面（profile 存在）时，解析不到运行中的 DSH 是硬失败：版本门是装得上/跑得动的判据，
  // 「未验证」不能打印成「通过」（2026-11-25 接手诊断 D10）。
  if (existsSync(join(profileDir, 'package.json'))) {
    record(false, '安装锚', '找不到运行中的 DSH——版本门未验证（用 --install-anchor 指定安装目录或 package.json）')
  } else warn('安装锚', '找不到运行中的 DSH；版本门未验证（用 --install-anchor 指定）')
} else {
  const engines = checkEngines({ packVersion: pack.version, enginesDsh: pack.enginesDsh, dshVersion: anchor.version })
  record(engines.ok, 'engines.dsh', engines.error ?? `DSH ${anchor.version} 满足 ${pack.enginesDsh}`)
}

// 2) profile roster
const manifest = existsSync(join(profileDir, 'package.json')) ? readProfileManifest(profileDir) : null
if (manifest === null) {
  record(false, 'custom profile', `${profileDir} 不存在——先 \`dsh --profile ${profile} --from-default-profile web --dump-default-config\``)
} else {
  const bundles = profileBundles(manifest)
  record(bundles.includes('@deepseek-ai/dsh-base'), 'profile base bundle', bundles.join(', '))
  record(bundles.includes(WEB_APP_BUNDLE), 'profile web-app bundle', WEB_APP_BUNDLE)
  record(bundles.includes(PACK_NAME), 'profile 含本包', `${PACK_NAME}；装法 = dsh plugin --profile ${profile} add file:/path/to/dsh-deep-research-pack-${pack.version}.tgz（npm/Plugins 未发布时；完整 = 包 README 的 Install into a profile 节）`)
  const legacyTeam = installedLegacyTeamVersion(profileDir)
  if (bundles.includes(LEGACY_TEAM_LAYER) || legacyTeam !== null) {
    warn('遗留团队层', `检测到已退役的 ${LEGACY_TEAM_LAYER}${legacyTeam === null ? '' : `@${legacyTeam}`}；DSH 0.2.2 已原生内置 Agent Teams，建议执行 \`dsh plugin --profile ${profile} remove ${LEGACY_TEAM_LAYER}\``)
  } else {
    record(true, '原生团队能力', 'DSH 0.2.2 内置 Agent Teams（无需额外团队层）')
  }
  const installed = installedPackVersion(profileDir)
  record(installed === pack.version, '安装副本版本', `${installed ?? '未安装'}（pack ${pack.version}）`)
  // 半装/旧装：profile 认了本包，但安装副本缺 patch/client 产物时 roster 会空或驾驶舱白屏。
  const installedRoot = join(profileDir, 'node_modules', PACK_NAME)
  if (installed !== null && existsSync(installedRoot)) {
    const { required, missing } = missingInstalledFiles(installedRoot, pkg)
    record(missing.length === 0, '安装副本完整性', missing.length === 0 ? `${required.length} 件在场` : `缺 ${missing.join(', ')}；重装本包`)
  }
}

// 2b) 挂载行对账（--dump-config，只读；2026-11-25 接手诊断 D10 缺口）
// roster 认了本包 ≠ 行真挂载：`patch: entry "…" not found` 与行整块丢失只有 effective config
// 看得见。这里只断言**行在场**，不冒充真挂载（Loader ACTIVE 仍归 L1/L2 真会话断言）。
if (manifest !== null && existsSync(join(profileDir, 'cordis.yml'))) {
  const bin = findDshExecutableForAnchor({
    anchorPath: anchor?.path ?? null,
    anchorManifest: anchor?.manifest ?? null,
    explicit: argValue('install-anchor') ?? process.env.DSH_INSTALL_ANCHOR ?? null,
    env: process.env,
  })
  if (bin === null) {
    warn('挂载行', 'PATH 上找不到 dsh 可执行文件——跳过 --dump-config 对账（未验证 ≠ 通过）')
  } else {
    const expected = expectedPackRowsOf(readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8'))
    const child = spawnSync(bin, ['--profile', profile, '--dump-config'], {
      encoding: 'utf8',
      timeout: 30_000,
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', DSH_HOME: home, LANG: process.env.LANG ?? 'en_US.UTF-8' },
    })
    const dumpVerdict = evaluateDumpConfig({
      status: child.status,
      errorMessage: child.error !== undefined ? child.error.message : null,
      stdout: child.stdout ?? '',
      stderr: child.stderr ?? '',
      expectedRows: expected,
    })
    if (dumpVerdict.level === 'warn') warn('挂载行', dumpVerdict.detail)
    else record(dumpVerdict.level === 'ok', '挂载行', dumpVerdict.detail)
  }
}

// 3) deep-research 设置文件与工作区（只读）
let settingsWorkspace = null
const settingsPath = join(home, 'deep-research', 'settings.json')
if (existsSync(settingsPath)) {
  try {
    const raw = readFileSync(settingsPath, 'utf8')
    const verdict = evaluateSettingsJson(raw, settingsPath)
    settingsWorkspace = verdict.workspace
    if (verdict.warning !== null) warn('deep-research 设置文件', verdict.warning)
  } catch (error) {
    warn('deep-research 设置文件', `${settingsPath} 不可读/坏 JSON：${error instanceof Error ? error.message : String(error)}`)
  }
}
const workspace = workspaceArg ?? process.env.DEEP_RESEARCH_WORKSPACE ?? settingsWorkspace
if (workspace === null || workspace === undefined || workspace === '') {
  warn('工作区', '未设置（首屏 onboarding 会询问；脚本/CI 用 DEEP_RESEARCH_WORKSPACE）')
} else {
  const path = resolve(resolvePathInput(workspace, homedir()))
  if (!existsSync(path)) warn('工作区', `${path} 不存在`)
  else record(true, '工作区', path)
}

// 4) 凭据（安装验收可跳过）
if (!installOnly) {
  const credentials = credentialStatus({ dshHome: home, workspace: workspace ?? null })
  if (credentials.ok) record(true, '模型凭据', `${credentials.source}：${credentials.detail}`)
  else warn('模型凭据', credentials.detail)
} else {
  console.log('ok   模型凭据 — --install-only 跳过')
}

console.log(`\ndoctor: ${failures.length === 0 ? '通过' : `${failures.length} 项失败`}${warnings.length === 0 ? '' : `，${warnings.length} 项警告`}`)
process.exit(failures.length === 0 ? 0 : 1)
