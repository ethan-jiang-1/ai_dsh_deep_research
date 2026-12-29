// clean-room.ts — 干净室安装测试的唯一实现（BUG-233 / 234 / 235 类级）。
//
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scrubbedEnv } from '../shared/env.ts'
import { dshVersionOfOutput, engineVersionIssues, isOutsideRepo } from './clean-room-policy.ts'
export { isOutsideRepo, moduleLeakOf, stopWeb } from './clean-room-policy.ts'
export function cleanHome(root: string, prefix: string): string {
  const home = mkdtempSync(join(tmpdir(), `${prefix}-`))
  if (!isOutsideRepo(root, home)) {
    rmSync(home, { recursive: true, force: true })
    throw new Error(`clean-room: 临时 home 落在仓库内（${home}）——干净室不成立`)
  }
  return home
}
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
export function versionOf(bin: string, { cwd }: { cwd?: string | undefined } = {}): { status: number | null, version: string | null, output: string } {
  const result = spawnSync(bin, ['--version'], { encoding: 'utf8', env: scrubbedEnv(), cwd })
  const output = `${result.stdout}${result.stderr}`.trim()
  return { status: result.status, version: dshVersionOfOutput(output), output: output.slice(-400) }
}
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
export function initWebProfile({ bin, home, profile, cwd, timeoutMs = 180_000 }: {
  bin: string
  home: string
  profile: string
  cwd?: string | undefined
  timeoutMs?: number
}): { status: number | null, output: string } {
  return runDshInCleanRoom(bin, ['--profile', profile, '--from-default-profile', 'web', '--dump-config'], { home, cwd, timeoutMs })
}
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
