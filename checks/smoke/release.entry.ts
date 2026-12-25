#!/usr/bin/env node
// release.entry.ts — L2 安装面冒烟（keyless，起真 DSH 环境、无模型调用）：真实安装形状的完成定义。
// 定义：docs/testing.md §L2。形态裁剪自 ai_dsh_company docs/release.md §发布冒烟（钉版复核
// 2026-10-09 对照 company@59551f2；对照后五处吸收缺口已补齐 = _backlog/_archived/settled_issues/
// 2026-10-09-release-smoke-hardening.md）：
//   ① npm pack（npm cache 重定向进仓库 gitignored 区——纪律：工具态不越界）
//   ② 干净 profile（先删后建，从 web 模板）+ .npmrc（pnpm store/cache 钉 repo 内）
//   ③ dsh plugin --profile release-check add file:<tarball>（⚠ --profile 挂在 plugin 子命令上）
//   ④ manifest 断言：bundles reconcile / 安装副本带 presets + lib/client.js / peers 在 manifest
//      且 dependencies 缺席（peers-only 发布形状）/ engines.dsh 与兼容矩阵同源
//   ④b 安装形状诊断 doctor（安装副本 roster/版本/团队层）
//   ⑤ preset.e2e 断言（安装域通道：--profile release-check --no-patch，含 boot 页模块表行断言）
//      → 端口释放验证（释放到静默）
// 进程卫生（company tools/drivers/release-process.mjs 的移植收窄）：run() 有界进程组（超时 →
//   SIGTERM → 宽限 → SIGKILL → 确认退出；退出不确认 = fail-loud 保留现场）+ mkdir 原子并发锁
//   （并发实例互撞 profile/tarball/端口）；超时预算 = company 实证值（install 180s / 其余默认
//   120s / preset.e2e 外层 300s 兜底——它内部自持 boot 120s 与端口收割）。
// 与 company 当前版的差异（有意裁剪，勿"补齐"）：
//   - 不显式重建产物：pack 的 prepack 跑 build（company 加 rm lib 防增量陈旧态——我们以
//     prepack 覆盖"构建发生"，rm-lib 防御未取）；
//   - CLI 走 tsx 源码基线（本仓 dsh 命令本身即源码——D10；company 用 built bin）。
// peers 装不进 profile 无碍（声明语义；行解析安装锚先于 profile 目录——company release.md
// §依赖姿态，本仓源码基线 = company 工作区即安装锚）。
//
// 前置：DSH_HOME 已设（source tools/env.sh）；DSH_SRC 默认本仓根（vendor/dsh submodule）。
// 用法：source tools/env.sh && node checks/smoke/release.entry.ts

import { spawn, type SpawnOptions } from 'node:child_process'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles } from '../lib/shared/roles.ts'
import { reclaimPort } from '../lib/harness/port-reclaim.ts'
import { acquireRunLock, exitCodeAfterLockRelease, formatRunLockBusy, reportRunLockRelease } from '../lib/harness/run-lock.ts'
import { processStartMsOf } from '../lib/harness/process-tree.ts'
import { satisfiesVersion } from '../../packages/deep-research-pack/src/lib/shared/version-range.ts'
import { cleanHome, engineIssues, isOutsideRepo, moduleLeakOf, pinnedDshBin } from '../lib/harness/clean-room.ts'
import { peerNamesOf } from '../lib/harness/clean-room-policy.ts'
import { fieldOf, isRecord, textOf } from '../lib/shared/unknown-readers.ts'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'
import { canonicalPathBestEffort } from '../lib/shared/path-hygiene.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** spawn/进程组错误的 errno code（非对象/无 code → undefined，不猜）。 */
const errnoOf = (error: unknown): string | undefined =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined
/** 字符串面（非字符串 = undefined）——canonical `textOf` 会把标量/对象也序列化，本处要的是「缺席」信号。 */
const textOrUndefined = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)
/** 字符串表（peer/dependency 表；非对象 = undefined，非字符串值丢弃）。 */
const stringRecordOf = (value: unknown): Record<string, string> | undefined => {
  if (!isRecord(value)) return undefined
  const out: Record<string, string> = {}
  for (const [key, raw] of Object.entries(value)) if (typeof raw === 'string') out[key] = raw
  return out
}
/** `package.json` 的断言面（逐字段收窄；缺字段 = undefined，不静默编造）。 */
interface PackageFacts {
  readonly version?: string | undefined
  readonly engines?: { readonly dsh: string } | undefined
  readonly peerDependencies?: Record<string, string> | undefined
  readonly dependencies?: Record<string, string> | undefined
}
const packageFactsOf = (path: string): PackageFacts => {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isRecord(raw)) throw new Error(`release.entry: package.json 不是 JSON 对象：${path}`)
  const engines = isRecord(raw.engines) ? raw.engines : null
  const engineDsh = engines === null ? undefined : textOrUndefined(engines.dsh)
  const peers = stringRecordOf(raw.peerDependencies)
  const deps = stringRecordOf(raw.dependencies)
  return {
    version: textOrUndefined(raw.version),
    ...(engineDsh === undefined ? {} : { engines: { dsh: engineDsh } }),
    ...(peers === undefined ? {} : { peerDependencies: peers }),
    ...(deps === undefined ? {} : { dependencies: deps }),
  }
}
/** 读 `package.json` 的 version（外部 JSON 边界；缺 version 字符串 = 前置损坏，fail-loud exit 2）。 */
const packageVersionOf = (path: string, label: string): string => {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
  const version = isRecord(raw) ? textOrUndefined(raw.version) : undefined
  if (version === undefined) {
    console.error(`release.entry: ${label} package.json 缺 version：${path}`)
    process.exit(2)
  }
  return version
}
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const PROFILE = 'release-check'
const PORT = '3100'
// 超时预算（company@59551f2 checks/smoke/release.entry.ts 实证值）：install 180s / 默认 120s。
// preset.e2e 内部自带 boot 120s + 会话断言，外层给 300s 兜底——只防挂死，不催正常跑。
const T_INSTALL = 180_000
const T_DEFAULT = 120_000
const T_SMOKE = 300_000

// 干净室默认（BUG-234）：仓外 mkdtemp home + vendor 钉版 DSH；显式 --dev-home 才回退到
// runtime/harness-home（需要既有凭据/模型的端到端用）。
const devHome = process.argv.includes('--dev-home') || process.env.RELEASE_DEV_HOME === '1'
const home = devHome
  ? (process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null)
  : cleanHome(ROOT, 'dsh-release-home')
if (home === null) {
  console.error('release.entry: --dev-home 需要 DSH_HOME（先 source tools/env.sh）')
  process.exit(2)
}
if (devHome && home !== join(ROOT, 'runtime', 'harness-home')) {
  console.error(`release.entry: refusing non-development DSH_HOME: ${home} (source tools/env.sh)`)
  process.exit(2)
}
const packVersion = packageVersionOf(join(PACK, 'package.json'), 'pack')
const packPkg = packageFactsOf(join(PACK, 'package.json'))
const packEnginePkg = packPkg.engines === undefined ? {} : { engines: packPkg.engines }
const packPeerPkg = packPkg.peerDependencies === undefined ? null : { peerDependencies: packPkg.peerDependencies }
const pinned = pinnedDshBin(ROOT)
const engineProblems = pinned === null
  ? ['vendor 钉版 dsh 缺席（vendor/dsh 未初始化）——未跑 ≠ 通过']
  : engineIssues(ROOT, pinned, packEnginePkg, { cwd: ROOT })
if (engineProblems.length > 0) {
  console.error(`release.entry: ${engineProblems.join('；')}`)
  process.exit(2)
}
const dshSrc = process.env.DSH_SRC ?? ROOT // 本仓根 = 安装锚（vendor/dsh submodule 在 workspace）
const bin = join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
if (!existsSync(bin)) {
  console.error(`release.entry: 机制基线源码不在位（${bin}）——检查 DSH_SRC`)
  process.exit(2)
}
requireVendorArtifacts(dshSrc)

const tmp = join(ROOT, 'runtime', 'smoke-workspace', 'release-pack')
const npmCache = join(ROOT, 'runtime', 'smoke-workspace', 'npm-cache')
const pnpmStore = join(ROOT, 'runtime', 'smoke-workspace', 'pnpm-store')
const profileDir = join(home, 'profiles', PROFILE)
const probeWs = join(home, 'smoke-scaffold-probe')
const lockDir = join(ROOT, 'runtime', 'smoke-workspace', 'release.entry.lock')
const fixedCleanupTargets = new Map([
  ['tmp', tmp],
  ['profile', profileDir],
  ['probe', probeWs],
  ['lock', lockDir],
])
const assertCleanupTarget = (name: string, target: string): void => {
  if (!devHome) {
    // 干净室模式：允许仓外 home 与其子路径，以及仓内 runtime/ 工具态区；其余拒绝。
    const runtimeRel = relative(join(ROOT, 'runtime'), resolve(target))
    if (!isOutsideRepo(ROOT, target) && (runtimeRel.startsWith('..') || runtimeRel === '')) {
      throw new Error(`release.entry: refusing to clean unexpected ${name} path: ${target}`)
    }
    return
  }
  const expected = fixedCleanupTargets.get(name)
  // 清理白名单前缀 = runtime/ 工具态区（2026-10-07 运行态区外移：tmp/npm 缓存迁 runtime/smoke-workspace，
  // home 本体钉在 runtime/harness-home——tools/ 前缀是迁移漏改的断链，实测 L2 通道第一步 clean 即崩）
  if (!expected || resolve(target) !== expected || !expected.startsWith(`${ROOT}/runtime/`)) {
    throw new Error(`release.entry: refusing to clean unexpected ${name} path: ${target}`)
  }
  for (let current = target; current !== ROOT; current = dirname(current)) {
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) {
      throw new Error(`release.entry: refusing symlink cleanup path: ${current}`)
    }
  }
}
const clean = (name: string, target: string): void => {
  if (devHome) assertCleanupTarget(name, target)
  else {
    const runtimeRel = relative(join(ROOT, 'runtime'), resolve(target))
    if (!isOutsideRepo(ROOT, target) && (runtimeRel.startsWith('..') || runtimeRel === '')) {
      throw new Error(`release.entry: refusing to clean unexpected ${name} path: ${target}`)
    }
  }
  rmSync(target, { recursive: true, force: true })
};

const failures: string[] = []
const step = (ok: boolean, label: string, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : `\n      → ${detail}`}`)
  if (!ok) failures.push(label)
};

/** 子进程退出的三态（code/signal 互斥；error 只在 spawn 失败时出现）。 */
interface JobOutcome {
  code?: number | null
  signal?: NodeJS.Signals | null
  error?: Error
}

/** `startJob`/`run` 的选项：超时预算 + spawn 选项（stdio 由本驱动自持，调用方不得覆盖）。 */
type StartJobOptions = Omit<SpawnOptions, 'stdio'> & { timeoutMs?: number, killGraceMs?: number }

/** 一次有界 job 的结算结果（status/signal 互斥；error 只在 spawn 失败时出现）。 */
interface JobResult {
  status: number | null
  error: Error | undefined
  signal: NodeJS.Signals | null | undefined
  timedOut: boolean
  stdout: string
  stderr: string
  output: string
}

/** 值为 job 句柄的最小契约（`result` 判据消费 status/输出，`stop` 收尾 await 到退出确认）。 */
interface JobHandle {
  result(): Promise<JobResult>
  stop(): Promise<void>
}

// ── 有界进程组驱动（company tools/drivers/release-process.mjs 移植收窄：start/result/stop；
//    company 的 waitFor 长命 boot 等待不需要——本脚本无自有 boot，preset.e2e 内部自持）。
//    result 不抛异常（step 判据要 status/stdout/stderr 原值）；超时被杀 = status null + timedOut。──
const activeJobs = new Set<JobHandle>()
const startJob = (cmd: string, args: readonly string[], { timeoutMs = T_DEFAULT, killGraceMs = 1_000, ...opts }: StartJobOptions = {}) => {
  const child = spawn(cmd, args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'], ...opts })
  let output = ''
  let stdout = ''
  let stderr = ''
  let outcome: JobOutcome | undefined
  let timedOut = false
  let killTimer: ReturnType<typeof setTimeout> | undefined
  const signalGroup = (signal: NodeJS.Signals): void => {
    if (!child.pid) return
    try { process.kill(-child.pid, signal) } catch (error) { if (errnoOf(error) !== 'ESRCH') throw error }
  }
  const groupAlive = () => {
    if (!child.pid) return false
    try { process.kill(-child.pid, 0); return true } catch (error) {
      if (errnoOf(error) === 'ESRCH') return false
      throw new Error(`${cmd}: cannot confirm process group ${child.pid} exit (${String(errnoOf(error))}); leave runtime files intact`, { cause: error })
    }
  }
  const terminate = () => {
    signalGroup('SIGTERM')
    killTimer ??= setTimeout(() => { signalGroup('SIGKILL') }, killGraceMs)
  };
  // setEncoding：管道 chunk 可落在多字节字符中间，不先解码会撕成 U+FFFD（安装面断言假红）。
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  const append = (chunk: string): void => { output = (output + chunk).slice(-64_000) }
  child.stdout.on('data', (chunk: string) => { stdout = (stdout + chunk).slice(-64_000); append(chunk) })
  child.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-64_000); append(chunk) })
  const done = new Promise<JobOutcome>((resolveDone) => {
    child.once('error', (error) => { outcome = { error }; resolveDone(outcome) })
    child.once('exit', (code, signal) => { outcome = { code, signal } })
    child.once('close', (code, signal) => { outcome ??= { code, signal }; resolveDone(outcome) })
  });
  const timer = setTimeout(() => { timedOut = true; terminate() }, timeoutMs)
  const job = {
    done,
    async result() {
      const r = await done
      clearTimeout(timer)
      return { status: r.code ?? null, error: r.error, signal: r.signal, timedOut, stdout, stderr, output }
    },
    async stop() {
      clearTimeout(timer)
      terminate()
      const deadline = Date.now() + killGraceMs + 2_500
      while (groupAlive() && Date.now() < deadline) await new Promise(r => setTimeout(r, 40))
      clearTimeout(killTimer)
      if (groupAlive()) throw new Error(`${cmd}: child group ${child.pid} did not stop; leave runtime files intact`)
      await done // close 事件 = stdio 一并收口（退出确认，孤儿进程 = 脚本缺陷）
      activeJobs.delete(job)
    },
  }
  activeJobs.add(job)
  return job
};
const run = async (cmd: string, args: readonly string[], opts: StartJobOptions = {}): Promise<JobResult> => {
  const job = startJob(cmd, args, opts)
  try { return await job.result() } finally { await job.stop() }
}
const tail = (r: JobResult, n = 400): string => [
  r.timedOut ? '⏱ 超时被杀（预算耗尽）' : '',
  (r.stderr || '').slice(-n),
].filter(Boolean).join('\n')

for (const [name, target] of fixedCleanupTargets) assertCleanupTarget(name, target)

const distTarball = process.env.PACK_TARBALL ?? join(ROOT, '_dist', `dsh-deep-research-pack-${packVersion}.tgz`)
if (!existsSync(distTarball)) {
  console.error(`release.entry: NOT-RUN — 发布 tarball 缺席：${distTarball}（先 node tools/release/export-dist.ts）`)
  process.exit(2)
}

if (!acquireRunLock({
  lockDir,
  processStartMsOf,
  onBusy: (ownerPid, reason) => {
    console.error(`release.entry: ${formatRunLockBusy(ownerPid, reason)}——拒绝启动`)
  },
})) {
  process.exit(2)
}

let exitCode = 1
let initialExitCode = 1
let retryReleaseAtExit = false
let exitReleaseFailed = false
process.on('exit', () => {
  if (retryReleaseAtExit) {
    // exit 只能同步改状态；已有失败或未跑在本次补救失败时转为失败。
    const released = reportRunLockRelease(lockDir, message => { console.error(`release.entry: ${message}`) })
    process.exitCode = exitCodeAfterLockRelease(initialExitCode, released)
    if (released) retryReleaseAtExit = false
    else {
      exitReleaseFailed = true
      process.exitCode = 1
    }
  }
})
try {
  // ① 用 _dist 的发布 tarball（export-dist 产物：manifest 已剥离 devDependencies，BUG-236）。
  //    本测试证安装形状，不再自己 npm pack——否则装的是源 manifest（带 workspace 协议）。
  clean('tmp', tmp)
  mkdirSync(tmp, { recursive: true })
  const tarball = basename(distTarball)
  cpSync(distTarball, join(tmp, tarball))
  step(true, `① 使用发布 tarball（${tarball}）`)

  // ② 干净 profile：先删后建（web 模板：自定义 profile 名走默认只有 dsh-base，起不了 web——
  //    company release.md 实证；--from-default-profile web 补齐 dsh-web-app）
  clean('profile', profileDir)
  console.log('② 建 profile（web 模板）…')
  const init = await run(process.execPath, ['--import', 'tsx/esm', bin, '--profile', PROFILE, '--from-default-profile', 'web', '--dump-config'],
    { cwd: dshSrc, env: scrubbedEnv({ DSH_HOME: home }) })
  step(init.status === 0 && existsSync(join(profileDir, 'cordis.yml')), 'profile 初始化（web 模板）', tail(init))
  // .npmrc：pnpm store/cache 钉 repo 内（工具态纪律）
  writeFileSync(join(profileDir, '.npmrc'),
    `store-dir=${pnpmStore}\ncache-dir=${npmCache}\n`)

  // ③ plugin add
  console.log('③ plugin add file:tarball …')
  const add = await run(process.execPath, ['--import', 'tsx/esm', bin, 'plugin', '--profile', PROFILE, 'add', `file:${join(tmp, tarball)}`],
    { cwd: dshSrc, env: scrubbedEnv({ DSH_HOME: home }), timeoutMs: T_INSTALL })
  step(add.status === 0, 'dsh plugin add 安装', tail(add))
  // 干净室：模块解析不得从 home 走到仓根 node_modules（否则缺失 peer 被补齐 = 假绿）。
  const leaks = moduleLeakOf({ home, profile: PROFILE, root: ROOT, names: peerNamesOf(packPeerPkg) })
  if (devHome) console.log('note  dev-home 模式：模块解析允许经仓根 node_modules（预期；干净室判据只对默认模式生效）')
  else step(leaks.length === 0, '模块解析不经过仓根 node_modules（干净室）', leaks.join('；'))

  // Piece ⑤G: assertInstalledTree —— 安装树 node_modules 不得有指向仓根内的 symlink 越界（pnpm file:tarball 真隔离）
  const profileModulesDir = join(profileDir, 'node_modules')
  const outOfTreeSymlinks: string[] = []
  const normRoot = realpathSync(ROOT)
  const walkSymlinks = (dir: string): void => {
    if (!existsSync(dir)) return
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name)
      const st = lstatSync(full)
      if (st.isSymbolicLink()) {
        let resolvedTarget = ''
        try { resolvedTarget = realpathSync(full) } catch {
          resolvedTarget = canonicalPathBestEffort(resolve(dirname(full), readlinkSync(full)))
        }
        if (resolvedTarget === normRoot || resolvedTarget.startsWith(normRoot + sep)) {
          outOfTreeSymlinks.push(`${relative(profileDir, full)} -> ${resolvedTarget}`)
        }
        continue
      }
      if (st.isDirectory()) walkSymlinks(full)
    }
  }
  walkSymlinks(profileModulesDir)
  if (!devHome) {
    step(
      outOfTreeSymlinks.length === 0,
      '安装树 node_modules 零指向仓根越界 symlink（assertInstalledTree）',
      outOfTreeSymlinks.slice(0, 5).join('；'),
    )
  }

  // ③b 单包自足：Agent Teams 已由 dsh-base/web-app 原生内置，不再单独装实验团队层。
  const anchorVersion = packageVersionOf(join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'package.json'), 'vendor dsh cli')

  // ④ manifest 断言（安装副本 = 真实安装形状的 manifest 事实源——npm pack 原样带入）
  const profilePkg: unknown = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
  const bundlesRaw = fieldOf(fieldOf(fieldOf(profilePkg, 'dsh'), 'profile'), 'bundles')
  const bundles: readonly unknown[] = Array.isArray(bundlesRaw) ? bundlesRaw : []
  const installed = join(profileDir, 'node_modules', 'dsh-deep-research-pack')
  step(bundles.includes('dsh-deep-research-pack'),
    'bundles reconcile 进 dsh-deep-research-pack', JSON.stringify(bundles))
  step(existsSync(join(installed, 'presets')) && existsSync(join(installed, 'cordis.patch.yml')),
    '安装副本带 presets/ + cordis.patch.yml')
  for (const role of presetRoles(ROOT)) {
    step(existsSync(join(installed, 'presets', `${role}.patch.yml`)), `安装形状含 presets/${role}.patch.yml`)
  }
  const installedManifest = packageFactsOf(join(installed, 'package.json'))
  // client 半在场（company postmortem 0002 层）：pack 带观察面 client 半（exports ./client →
  // lib/client.js），安装副本缺它 = 装配坏了整 UI 砖。声明面（exports ⟺ dsh.client）由 L0
  // 门禁 client-half 守，此处守真实安装形状。
  step(existsSync(join(installed, 'lib', 'client.js')), '安装副本带 client 产物（lib/client.js）')
  // peers-only 发布形状：dependencies 一旦回潮，安装锚会拖进嵌套依赖闭包（company 同款断言）
  const installedDeps = installedManifest.dependencies
  step(Object.keys(installedManifest.peerDependencies ?? {}).length > 0 && installedDeps === undefined,
    'manifest peers-only（peers 在场、dependencies 缺席）',
    installedDeps === undefined ? undefined : `dependencies=${Object.keys(installedDeps).join(',')}`)
  const installedEngine = installedManifest.engines?.dsh
  const engineCoversAnchor = typeof installedEngine === 'string'
    && installedEngine.trim() !== ''
    && satisfiesVersion(anchorVersion, installedEngine)
  step(engineCoversAnchor,
    'engines.dsh 覆盖本次安装的 DSH 版本',
    `engines.dsh=${installedEngine ?? '（缺）'}；dsh=${anchorVersion}`)

  // ④b 安装形状证据（pack 自带诊断 doctor）
  console.log('④b doctor（安装副本）…')
  const doctor = await run(process.execPath, [join(installed, 'scripts', 'doctor.mjs'),
    '--profile', PROFILE, '--home', home,
    '--install-anchor', join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'package.json'), '--install-only'],
  { env: scrubbedEnv({ DSH_HOME: home }) })
  step(doctor.status === 0 && doctor.stdout.includes('doctor: 通过'), 'doctor 安装验收通过（无凭据）', tail(doctor))

  // ⑤ boot + preset.e2e 断言（安装域通道：无 overlay，走已装 pack 的正式路径）
  console.log('⑤ preset.e2e（安装域：--profile release-check --no-patch）…')
  // 路径随 762eb6c 目录治理迁 checks/smoke/——旧平铺路径是迁移漏网（与守卫前缀同族：L2 未跑掩护）
  const smoke = await run(process.execPath, [join(ROOT, 'checks', 'smoke', 'preset.e2e.ts'), '--profile', PROFILE, '--no-patch', '--port', PORT],
    { env: scrubbedEnv({ DSH_HOME: home, DSH_SMOKE_REAL: '1' }), timeoutMs: T_SMOKE })
  console.log(smoke.stdout.split('\n').map(l => `    ${l}`).join('\n'))
  step(smoke.status === 0, 'preset.e2e 安装域全绿',
    [ ...(smoke.stdout || '').split('\n').filter(l => l.includes('FAIL')),
      ...(smoke.timedOut ? ['⏱ preset.e2e 外层预算耗尽被杀（T_SMOKE）'] : []),
      ...(smoke.status !== 0 && !(smoke.stdout || '').trim() ? [`stderr: ${(smoke.stderr || '').slice(-400)}`] : []) ].join(' | '))
  // ⑤b 卸载形状：remove 后 profile 的 bundles 与 dependencies 都不再提本包（手册“干净卸载”的证据）。
  console.log('⑤b dsh plugin remove …')
  const remove = await run(process.execPath, ['--import', 'tsx/esm', bin, 'plugin', '--profile', PROFILE, 'remove', 'dsh-deep-research-pack'],
    { cwd: dshSrc, env: scrubbedEnv({ DSH_HOME: home }) })
  let afterRemove: unknown = null
  try { afterRemove = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8')) } catch { /* 读不到 = 未清理，下方判据报红 */ }
  const afterBundlesRaw = fieldOf(fieldOf(fieldOf(afterRemove, 'dsh'), 'profile'), 'bundles')
  const afterBundles: readonly unknown[] = Array.isArray(afterBundlesRaw) ? afterBundlesRaw : []
  const afterPackageEntry = fieldOf(fieldOf(afterRemove, 'dependencies'), 'dsh-deep-research-pack')
  step(remove.status === 0 && afterRemove !== null
    && !afterBundles.includes('dsh-deep-research-pack')
    && afterPackageEntry === undefined,
  'dsh plugin remove 后 profile 无插件痕迹', tail(remove))

  // 释放到静默（checks/AGENTS.md）：preset.e2e 正常路径自收割；若它被外层超时击杀（finally
  // 不及跑），web 孙进程（独立进程组）会漏占端口——按端口收割兜底并验证释放。
  const leak = await reclaimPort(Number(PORT))
  step(leak === null, '端口释放验证（3100 用后无监听残留）', leak ?? undefined)

  exitCode = failures.length === 0 ? 0 : 1
} finally {
  // 进程卫生收尾：所有 job 确认退出后才释放锁（退出不确认 = fail-loud 保留现场，含锁——
  // 下次跑会看到锁在场并拿到退出不确认的线索，而非静默以为干净）
  const stopResults = await Promise.allSettled([...activeJobs].map(job => job.stop()))
  const stuck = stopResults.filter(r => r.status === 'rejected').map((r) => {
    const reason: unknown = r.reason
    return reason instanceof Error ? reason.message : textOf(reason)
  })
  if (stuck.length > 0) {
    console.error(`release.entry: 子进程退出不确认——保留现场（锁与 runtime/ 不清理）：${stuck.join(' | ')}`)
    exitCode = 1
  } else {
    retryReleaseAtExit = true
    try {
      if (reportRunLockRelease(lockDir, message => { console.error(`release.entry: ${message}`) })) retryReleaseAtExit = false
      else exitCode = 1
    } catch (error) {
      retryReleaseAtExit = true
      exitCode = 1
      console.error(`release.entry: 运行锁释放异常，待退出重试：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  try {
    if (!devHome) rmSync(home, { recursive: true, force: true })
  } catch (error) {
    exitCode = 1
    console.error(`release.entry: 隔离 home 清理失败：${error instanceof Error ? error.message : String(error)}`)
  }
}
console.log(exitCode === 0
  ? '\nrelease.entry: ALL PASS（真实安装形状可用）'
  : `\nrelease.entry: FAILURE(S)\n${failures.join('\n')}`)
process.exitCode = exitCode
initialExitCode = exitReleaseFailed ? 1 : exitCode
