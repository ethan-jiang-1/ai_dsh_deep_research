// clean-room.ts — 干净室安装测试的唯一实现（BUG-233 / 234 / 235 类级）。
//
// 为什么：三个「安装测试」各缺一半——cold-start 在仓内 TEMP、走 run-driver 的源树；release.entry
// 只许 runtime/harness-home；lifecycle.entry 用 PATH 上的全局 dsh。三者都能被仓根 node_modules /
// 全局 DSH 的依赖兜底，于是缺失 peer 照样绿。本模块把「干净室」收成可执行的矩阵：
//
//   home  ∈ 仓外 mkdtemp（不在仓库祖先链上）       ← cleanHome
//   DSH   = vendor 钉版 wrapper（默认）或显式全局  ← pinnedDshBin / --global-dsh
//   pack  = _dist tarball 真实安装（plugin add）  ← installTarball
//   解析  不经过 ROOT/node_modules（否则 = 假绿）   ← moduleLeakOf
//   版本  dsh --version ∈ engines.dsh             ← engineIssues
//
// 消费方：checks/smoke/{release,lifecycle}.entry.ts。本文件含子进程 → 只能 smoke 档
// （tests/checks/test-infra/test-surface.test.ts 的 SMOKE_ONLY 登记）；纯判据（engineIssues/moduleLeakOf 的
// 版本与祖先判定）由 pack-deps.test 间接覆盖，spawn 行为只在真入口跑。

import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scrubbedEnv } from '../shared/env.ts'
import { dshVersionOfOutput, engineVersionIssues, isOutsideRepo } from './clean-room-policy.ts'

export { isOutsideRepo, moduleLeakOf, stopWeb } from './clean-room-policy.ts'

/** 仓外 mkdtemp home（不在仓库祖先链上）。 */
export function cleanHome(root: string, prefix: string): string {
  const home = mkdtempSync(join(tmpdir(), `${prefix}-`))
  if (!isOutsideRepo(root, home)) {
    rmSync(home, { recursive: true, force: true })
    throw new Error(`clean-room: 临时 home 落在仓库内（${home}）——干净室不成立`)
  }
  return home
}

/** vendor 钉版 dsh 的 wrapper（不经 PATH/全局安装）。缺席返回 null（调用方 exit 2）。 */
export function pinnedDshBin(root: string): string | null {
  const bin = join(root, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
  if (!existsSync(bin)) return null
  const dir = mkdtempSync(join(tmpdir(), 'dsh-pinned-'))
  const wrapper = join(dir, 'dsh')
  // BUG-1095：POSIX 单引号字面量转义，彻底阻断 root/bin 含 $、`、"、\ 时的 shell 注入。
  const shQuote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`
  const tsxLoader = import.meta.resolve('tsx/esm')
  writeFileSync(
    wrapper,
    `#!/usr/bin/env bash\nexec env TSX_TSCONFIG_PATH=${shQuote(`${root}/tsconfig.json`)} node --import ${shQuote(tsxLoader)} ${shQuote(bin)} "$@"\n`,
  )
  chmodSync(wrapper, 0o755)
  return wrapper
}

/** `dsh --version` → { status, version }（版本行可能是多行，取最后一个 semver）。
 * @param bin - dsh 可执行（或 vendor 钉版 wrapper）。
 * @param opts.cwd - 子进程工作目录（缺省 = 进程 cwd）。
 */
export function versionOf(bin: string, { cwd }: { cwd?: string | undefined } = {}): { status: number | null, version: string | null, output: string } {
  const result = spawnSync(bin, ['--version'], { encoding: 'utf8', env: scrubbedEnv(), cwd })
  const output = `${result.stdout}${result.stderr}`.trim()
  return { status: result.status, version: dshVersionOfOutput(output), output: output.slice(-400) }
}

/** 版本对账：dsh --version 必须落在 pkg.engines.dsh。返回问题数组（空 = 绿）。
 * @param _root - 仓根（调用点保形保留；诊断文案由 versionOf 的 output 承担）。
 * @param bin - dsh 可执行。
 * @param pkg - package.json 内容（只读 `engines.dsh`）。
 * @param opts.cwd - 子进程工作目录（缺省 = 进程 cwd）。
 */
export function engineIssues(
  _root: string,
  bin: string,
  pkg: { engines?: { dsh?: string } } | null | undefined,
  { cwd }: { cwd?: string | undefined } = {},
): string[] {
  const { status, output } = versionOf(bin, { cwd })
  if (status !== 0) return [`dsh --version 不可用（exit ${String(status)}）：${output}`]
  return engineVersionIssues(dshVersionOfOutput(output), pkg?.engines?.dsh)
}

/**
 * 干净室里跑一次 dsh 子进程：home 隔离（DSH_HOME + 独立 npm cache）、统一超时，输出取尾部 4000 字符
 * （stdout + stderr 合并；超长只留尾部，判据看结局不看全量日志）。
 */
function runDshInCleanRoom(bin: string, args: readonly string[], { home, cwd, timeoutMs }: {
  home: string
  cwd: string | undefined
  timeoutMs: number
}): { status: number | null, output: string } {
  const result = spawnSync(bin, args, {
    encoding: 'utf8', cwd, timeout: timeoutMs,
    env: scrubbedEnv({ DSH_HOME: home, npm_config_cache: join(home, '.npm-cache') }),
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}`.slice(-4000) }
}

/** 建 web 模板 profile（自定义 profile 名默认只有 base，起不了 web——先补 web-app）。 */
export function initWebProfile({ bin, home, profile, cwd, timeoutMs = 180_000 }: {
  bin: string
  home: string
  profile: string
  cwd?: string | undefined
  timeoutMs?: number
}): { status: number | null, output: string } {
  return runDshInCleanRoom(bin, ['--profile', profile, '--from-default-profile', 'web', '--dump-config'], { home, cwd, timeoutMs })
}

/** 真实安装：`dsh plugin --profile <profile> add file:<tarball>`，home = 干净 home。 */
export function installTarball({ bin, home, profile, tarball, cwd, timeoutMs = 180_000 }: {
  bin: string
  home: string
  profile: string
  tarball: string
  cwd?: string | undefined
  timeoutMs?: number
}): { status: number | null, output: string } {
  return runDshInCleanRoom(bin, ['plugin', '--profile', profile, 'add', `file:${tarball}`], { home, cwd, timeoutMs })
}

/**
 * 干净室起 web：`dsh --profile <profile> --no-open --port <port>`，等启动横幅里的 token URL。
 * 返回 { url, child, output }；超时/早退抛错（调用方判红并留现场）。
 */
export function startWeb({ bin, home, profile, port, cwd, timeoutMs = 120_000 }: {
  bin: string
  home: string
  profile: string
  port: number
  cwd?: string | undefined
  timeoutMs?: number
}): Promise<{ url: string, child: ReturnType<typeof spawn>, output: () => string }> {
  const child = spawn(bin, ['--profile', profile, '--no-open', '--port', String(port)], {
    cwd, stdio: ['ignore', 'pipe', 'pipe'],
    env: scrubbedEnv({ DSH_HOME: home, MCP_PLAYWRIGHT: '0' }),
  })
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  let output = ''
  const collect = (chunk: string): void => { output = (output + chunk).slice(-64_000) }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  return new Promise<{ url: string, child: ReturnType<typeof spawn>, output: () => string }>((resolveStarted, rejectStarted) => {
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM') } catch { /* 已退出 */ }
      rejectStarted(new Error(`clean-room: web 启动超时（${timeoutMs}ms）\n${output.split('\n').slice(-15).join('\n')}`))
    }, timeoutMs)
    const tick = setInterval(() => {
      const m = /dsh web:\s*(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(output)
      if (m === null) return
      const url = m[1]
      if (url === undefined) return
      clearInterval(tick)
      clearTimeout(timer)
      resolveStarted({ url, child, output: () => output })
    }, 100)
    child.once('error', (error) => { clearInterval(tick); clearTimeout(timer); rejectStarted(error) })
    child.once('exit', (code, signal) => {
      clearInterval(tick)
      clearTimeout(timer)
      rejectStarted(new Error(`clean-room: web 早退（code=${String(code)} signal=${String(signal)}）\n${output.split('\n').slice(-15).join('\n')}`))
    })
  })
}

// stopWeb 由 clean-room-policy.ts 导出与维护，确保空值安全且可供 headless 测试直达。
