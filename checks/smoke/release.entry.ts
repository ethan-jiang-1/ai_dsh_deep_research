#!/usr/bin/env node
// release.entry.ts — L2 安装面冒烟（keyless，起真 DSH 环境、无模型调用）：真实安装形状的完成定义。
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
const errnoOf = (error: unknown): string | undefined =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined
const textOrUndefined = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)
const stringRecordOf = (value: unknown): Record<string, string> | undefined => {
  if (!isRecord(value)) return undefined
  const out: Record<string, string> = {}
  for (const [key, raw] of Object.entries(value)) if (typeof raw === 'string') out[key] = raw
  return out
}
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
const T_INSTALL = 180_000
const T_DEFAULT = 120_000
const T_SMOKE = 300_000
// 干净室默认（BUG-234）：仓外 mkdtemp home + vendor 钉版 DSH；显式 --dev-home 才回退到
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
    const runtimeRel = relative(join(ROOT, 'runtime'), resolve(target))
    if (!isOutsideRepo(ROOT, target) && (runtimeRel.startsWith('..') || runtimeRel === '')) {
      throw new Error(`release.entry: refusing to clean unexpected ${name} path: ${target}`)
    }
    return
  }
  const expected = fixedCleanupTargets.get(name)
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
interface JobOutcome {
  code?: number | null
  signal?: NodeJS.Signals | null
  error?: Error
}
type StartJobOptions = Omit<SpawnOptions, 'stdio'> & { timeoutMs?: number, killGraceMs?: number }
interface JobResult {
  status: number | null
  error: Error | undefined
  signal: NodeJS.Signals | null | undefined
  timedOut: boolean
  stdout: string
  stderr: string
  output: string
}
interface JobHandle {
  result(): Promise<JobResult>
  stop(): Promise<void>
}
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
process.on('exit', () => {
  if (retryReleaseAtExit) {
    const released = reportRunLockRelease(lockDir, message => { console.error(`release.entry: ${message}`) })
    process.exitCode = exitCodeAfterLockRelease(initialExitCode, released)
    if (released) retryReleaseAtExit = false
    else {
      process.exitCode = 1
    }
  }
})
try {
  // ① 用 _dist 的发布 tarball（export-dist 产物：manifest 已剥离 devDependencies，BUG-236）。
  clean('tmp', tmp)
  mkdirSync(tmp, { recursive: true })
  const tarball = basename(distTarball)
  cpSync(distTarball, join(tmp, tarball))
  step(true, `① 使用发布 tarball（${tarball}）`)
  clean('profile', profileDir)
  console.log('② 建 profile（web 模板）…')
  const init = await run(process.execPath, ['--import', 'tsx/esm', bin, '--profile', PROFILE, '--from-default-profile', 'web', '--dump-config'],
    { cwd: dshSrc, env: scrubbedEnv({ DSH_HOME: home }) })
  step(init.status === 0 && existsSync(join(profileDir, 'cordis.yml')), 'profile 初始化（web 模板）', tail(init))
  writeFileSync(join(profileDir, '.npmrc'),
    `store-dir=${pnpmStore}\ncache-dir=${npmCache}\n`)
  console.log('③ plugin add file:tarball …')
  const add = await run(process.execPath, ['--import', 'tsx/esm', bin, 'plugin', '--profile', PROFILE, 'add', `file:${join(tmp, tarball)}`],
    { cwd: dshSrc, env: scrubbedEnv({ DSH_HOME: home }), timeoutMs: T_INSTALL })
  step(add.status === 0, 'dsh plugin add 安装', tail(add))
  const leaks = moduleLeakOf({ home, profile: PROFILE, root: ROOT, names: peerNamesOf(packPeerPkg) })
  if (devHome) console.log('note  dev-home 模式：模块解析允许经仓根 node_modules（预期；干净室判据只对默认模式生效）')
  else step(leaks.length === 0, '模块解析不经过仓根 node_modules（干净室）', leaks.join('；'))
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
  const anchorVersion = packageVersionOf(join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'package.json'), 'vendor dsh cli')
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
  step(existsSync(join(installed, 'lib', 'client.js')), '安装副本带 client 产物（lib/client.js）')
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
  console.log('④b doctor（安装副本）…')
  const doctor = await run(process.execPath, [join(installed, 'scripts', 'doctor.mjs'),
    '--profile', PROFILE, '--home', home,
    '--install-anchor', join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'package.json'), '--install-only'],
  { env: scrubbedEnv({ DSH_HOME: home }) })
  step(doctor.status === 0 && doctor.stdout.includes('doctor: 通过'), 'doctor 安装验收通过（无凭据）', tail(doctor))
  console.log('⑤ preset.e2e（安装域：--profile release-check --no-patch）…')
  const smoke = await run(process.execPath, [join(ROOT, 'checks', 'smoke', 'preset.e2e.ts'), '--profile', PROFILE, '--no-patch', '--port', PORT],
    { env: scrubbedEnv({ DSH_HOME: home, DSH_SMOKE_REAL: '1' }), timeoutMs: T_SMOKE })
  console.log(smoke.stdout.split('\n').map(l => `    ${l}`).join('\n'))
  step(smoke.status === 0, 'preset.e2e 安装域全绿',
    [ ...(smoke.stdout || '').split('\n').filter(l => l.includes('FAIL')),
      ...(smoke.timedOut ? ['⏱ preset.e2e 外层预算耗尽被杀（T_SMOKE）'] : []),
      ...(smoke.status !== 0 && !(smoke.stdout || '').trim() ? [`stderr: ${(smoke.stderr || '').slice(-400)}`] : []) ].join(' | '))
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
  const leak = await reclaimPort(Number(PORT))
  step(leak === null, '端口释放验证（3100 用后无监听残留）', leak ?? undefined)
  exitCode = failures.length === 0 ? 0 : 1
} finally {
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
initialExitCode = exitCode
