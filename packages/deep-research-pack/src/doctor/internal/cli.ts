/**
 * cli — `dsh-deep-research-doctor` 诊断命令实现（D40）。
 * 检查 engines、profile roster、安装副本完整性、配置行、团队层、设置文件与凭据。
 * 运行态装载不在检查范围；真启动验收由 `dsh --profile <name> --no-open --port 0` 承担。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDshHome, resolvePathInput } from '../dsh-home.ts'
import { findDshExecutableForAnchor, inferInstallAnchor, type InstallAnchor } from './install-anchor.ts'
import { credentialStatus } from './credentials-status.ts'
import {
  PACK_NAME, WEB_APP_BUNDLE, checkEngines, checkNodeEngine, installedPackVersion, packManifest,
  profileBundles, profileDirectory, readJsonRecord, readProfileManifest, validateProfileName,
} from './profile-read.ts'
import { installedLegacyTeamVersion, LEGACY_TEAM_LAYER } from './team-layer.ts'
import {
  doctorWorkspaceVerdict, evaluateDumpConfig, evaluateSettingsJson, expectedPackRowsOf, missingInstalledFiles,
} from './doctor-core.ts'

function resolvePackRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url))
  const oneUp = resolve(here, '..')
  return existsSync(join(oneUp, 'package.json')) ? oneUp : resolve(here, '..', '..')
}

function readArgValue(argv: readonly string[], name: string): string | null {
  const prefix = `--${name}=`
  const eq = argv.find(item => item.startsWith(prefix))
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

/**
 * 执行 `dsh-deep-research-doctor` 安装形状/配置诊断并将退出码写回当前进程。
 * @param argv - 命令行参数列表（默认 `process.argv.slice(2)`）。
 */
export function runDoctorCli(argv: readonly string[] = process.argv.slice(2)): void {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(
      '用法：dsh-deep-research-doctor [--profile <name>] [--home <dir>] [--workspace <dir>] [--install-only]'
      + ' [--install-anchor <dir|package.json>]（安装形状/配置诊断；不装载插件）',
    )
    process.exit(0)
  }

  const packRoot = resolvePackRoot()
  const pkg = readJsonRecord(join(packRoot, 'package.json')) ?? {}
  const installOnly = argv.includes('--install-only')
  const failures: string[] = []
  const warnings: string[] = []
  const record = (ok: boolean, label: string, detail: string): void => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail === '' ? '' : ` — ${detail}`}`)
    if (!ok) failures.push(label)
  }
  const warn = (label: string, detail: string): void => {
    console.log(`warn ${label}${detail === '' ? '' : ` — ${detail}`}`)
    warnings.push(label)
  }

  const home = resolvePathInput(readArgValue(argv, 'home') ?? resolveDshHome(process.env))
  const profile = readArgValue(argv, 'profile') ?? 'deep-research'
  if (!validateProfileName(profile)) {
    console.error(`doctor: --profile 非法名称 ${JSON.stringify(profile)}`)
    process.exit(2)
  }
  const profileDir = profileDirectory(home, profile)
  const workspaceArg = readArgValue(argv, 'workspace')
  const explicitAnchor = readArgValue(argv, 'install-anchor')

  // 1) pack manifest + engines
  const pack = packManifest(packRoot)
  const manifestVersion = typeof pkg.version === 'string' ? pkg.version : ''
  record(pack.version === manifestVersion, 'pack 版本', pack.version)
  const nodeEngine = checkNodeEngine({
    packVersion: pack.version,
    enginesNode: pack.enginesNode,
    nodeVersion: process.versions.node,
  })
  record(nodeEngine.ok, 'engines.node', nodeEngine.error ?? `Node ${process.versions.node} 满足 ${String(pack.enginesNode)}`)
  let anchor: InstallAnchor | null = null
  try {
    anchor = inferInstallAnchor({ explicit: explicitAnchor, env: process.env })
  } catch (error) {
    warn('安装锚', error instanceof Error ? error.message : String(error))
  }
  if (anchor === null) {
    if (existsSync(join(profileDir, 'package.json'))) {
      record(false, '安装锚', '找不到运行中的 DSH——版本门未验证（用 --install-anchor 指定安装目录或 package.json）')
    } else {
      warn('安装锚', '找不到运行中的 DSH；版本门未验证（用 --install-anchor 指定）')
    }
  } else {
    const engines = checkEngines({ packVersion: pack.version, enginesDsh: pack.enginesDsh, dshVersion: anchor.version })
    record(engines.ok, 'engines.dsh', engines.error ?? `DSH ${anchor.version} 满足 ${String(pack.enginesDsh)}`)
  }

  // 2) profile roster
  const manifest = existsSync(join(profileDir, 'package.json')) ? readProfileManifest(profileDir) : null
  if (manifest === null) {
    record(false, 'custom profile', `${profileDir} 不存在——先 \`dsh --profile ${profile} --from-default-profile web --dump-default-config\``)
  } else {
    const bundles = profileBundles(manifest)
    record(bundles.includes('@deepseek-ai/dsh-base'), 'profile base bundle', bundles.join(', '))
    record(bundles.includes(WEB_APP_BUNDLE), 'profile web-app bundle', WEB_APP_BUNDLE)
    record(
      bundles.includes(PACK_NAME),
      'profile 含本包',
      `${PACK_NAME}；装法 = dsh plugin --profile ${profile} add file:/path/to/dsh-deep-research-pack-${pack.version}.tgz`
      + '（npm/Plugins 未发布时；完整 = 包 README 的 Install into a profile 节）',
    )
    const legacyTeam = installedLegacyTeamVersion(profileDir)
    if (bundles.includes(LEGACY_TEAM_LAYER) || legacyTeam !== null) {
      warn(
        '遗留团队层',
        `检测到已退役的 ${LEGACY_TEAM_LAYER}${legacyTeam === null ? '' : `@${legacyTeam}`}；DSH 0.3.0 已原生内置 Agent Teams，建议执行 \`dsh plugin --profile ${profile} remove ${LEGACY_TEAM_LAYER}\``,
      )
    } else {
      record(true, '原生团队能力', 'DSH 0.3.0 内置 Agent Teams（无需额外团队层）')
    }
    const installed = installedPackVersion(profileDir)
    record(installed === pack.version, '安装副本版本', `${installed ?? '未安装'}（pack ${pack.version}）`)
    const installedRoot = join(profileDir, 'node_modules', PACK_NAME)
    if (installed !== null && existsSync(installedRoot)) {
      const { required, missing } = missingInstalledFiles(installedRoot, pkg)
      record(missing.length === 0, '安装副本完整性', missing.length === 0 ? `${required.length} 件在场` : `缺 ${missing.join(', ')}；重装本包`)
    }
  }

  // 2b) 配置行对账（--dump-config 不装载插件；DSH 会重写固定根 cordis.yml，配置语义不变）
  if (manifest !== null && existsSync(join(profileDir, 'cordis.yml'))) {
    const bin = findDshExecutableForAnchor({
      anchorPath: anchor?.path ?? null,
      anchorManifest: anchor?.manifest ?? null,
      explicit: explicitAnchor ?? process.env.DSH_INSTALL_ANCHOR ?? null,
      env: process.env,
    })
    if (bin === null) {
      warn('配置行', 'PATH 上找不到 dsh 可执行文件——跳过 --dump-config 对账（未验证 ≠ 通过）')
    } else {
      const expected = expectedPackRowsOf(readFileSync(join(packRoot, 'cordis.patch.yml'), 'utf8'))
      const child = spawnSync(bin, ['--profile', profile, '--dump-config'], {
        encoding: 'utf8',
        timeout: 30_000,
        env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', DSH_HOME: home, LANG: process.env.LANG ?? 'en_US.UTF-8' },
      })
      const dumpVerdict = evaluateDumpConfig({
        status: child.status,
        errorMessage: child.error !== undefined ? child.error.message : null,
        stdout: child.stdout,
        stderr: child.stderr,
        expectedRows: expected,
      })
      if (dumpVerdict.level === 'warn') warn('配置行', dumpVerdict.detail)
      else record(dumpVerdict.level === 'ok', '配置行', dumpVerdict.detail)
    }
  }

  // 3) deep-research 设置文件与工作区（只读）
  let settingsWorkspace: string | null = null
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
  const ws = doctorWorkspaceVerdict({
    workspaceArg,
    envWorkspace: process.env.DEEP_RESEARCH_WORKSPACE,
    settingsWorkspace,
    osHome: homedir(),
    dshHome: home,
    packRoot,
  })
  const workspace = ws.workspace
  if (workspace === null) {
    warn('工作区', '未设置（首屏 onboarding 会询问；脚本/CI 用 DEEP_RESEARCH_WORKSPACE）')
  } else if (ws.problem !== null) {
    // BUG-918/920：doctor 与真实 startup 同判（workspaceProblem + env trim），不再只 existsSync。
    record(false, '工作区', ws.problem)
  } else {
    record(true, '工作区', ws.path ?? workspace)
  }

  // 4) 凭据（安装验收可跳过）
  if (!installOnly) {
    const credentials = credentialStatus({ dshHome: home, workspace: workspace ?? null })
    if (credentials.ok) record(true, '模型凭据', `${credentials.source}：${credentials.detail}`)
    else warn('模型凭据', credentials.detail)
  } else {
    console.log('ok   模型凭据 — --install-only 跳过')
  }

  console.log(`note 运行时装载 — doctor 只校验安装形状与配置行，不装载插件、不替代真启动；真启动验收 = dsh --profile ${profile} --no-open --port 0`)
  console.log(`\ndoctor: ${failures.length === 0 ? '通过' : `${failures.length} 项失败`}${warnings.length === 0 ? '' : `，${warnings.length} 项警告`}`)
  process.exit(failures.length === 0 ? 0 : 1)
}
