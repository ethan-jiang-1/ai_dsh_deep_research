#!/usr/bin/env node
// One owner for both public launch paths. A crash retains its locks for offline recovery.
import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcessByStdio } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, realpathSync, writeFileSync, writeSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { performance } from 'node:perf_hooks'
import { acquireStartLock } from '../../checks/lib/channel/start-lock.ts'
import { startupBudgetVerdict, startupTimeoutReason } from '../../checks/lib/channel/startup-budget.ts'
import { sandboxAvailability } from '../../checks/lib/shared/env.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const generation = randomUUID()
const env = { ...process.env }
const SANDBOX_AVAILABLE = probeSandbox()
// 嵌套沙箱探测（BUG-349）：跑在已沙箱化的进程里时，sandbox-exec 二次 apply 会 EPERM。
// 探测结果只进诊断；不改 vendor、不假装已执行。
function probeSandbox(): boolean | null {
  if (process.platform !== 'darwin') return null
  const result = spawnSync('/usr/bin/sandbox-exec', ['-p', '(version 1)', '/usr/bin/true'], { encoding: 'utf8', timeout: 1000 })
  const errCode = errorCodeOf(result.error)
  return sandboxAvailability({ platform: process.platform, status: result.status, errorCode: errCode })
}

/** spawn 失败的 errno code（嵌套沙箱 EPERM 判据）；非对象或 code 非字符串 = undefined。 */
function errorCodeOf(error: unknown): string | undefined {
  if (error === null || typeof error !== 'object' || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

/** 任意 throw 值的诊断文本（Error → message，其它 → 字符串化）。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const argv = process.argv.slice(2)
const background = argv.includes('--background')
const args = argv.filter(arg => arg !== '--background')
const modes = new Set(['--prepare-profile', '--drift-check', '--drift-only', '--sync-mirror'])
const mode = args[0] ?? 'serve'
type BashProcess = ChildProcessByStdio<Writable, Readable, Readable>
interface HeldLock {
  release: () => boolean
  path: string
}
interface CloseResult {
  code: number | null
  signal?: NodeJS.Signals | null
  error?: Error
}
interface ChannelError extends Error {
  exit: number
}
const locks: HeldLock[] = []
let child: BashProcess | null = null
let closed: Promise<CloseResult> | null = null
let logFd: number | null = null
let stopping: Promise<number> | null = null
/** 读当前收尾态：CFA 会把主线同步读点窄化成初始字面量 null（异步写发生在事件回调里），
 *  函数读取拿到声明的 union 类型——运行期语义仍是「现在有没有在收尾」。 */
const stoppingInFlight = (): Promise<number> | null => stopping
let handedOff = false
let ready = false
let startupTimer: NodeJS.Timeout | null = null
let handoffTimer: NodeJS.Timeout | null = null
let startupStartedAt = 0
let lastStartupProgressAt = 0
let outputTail = ''
let childClosed = false
let requestedExit: number | null = null

/** clearTimeout 只接受确定的定时器：null = 未安排。 */
function clearTimer(timer: NodeJS.Timeout | null): void {
  if (timer !== null) clearTimeout(timer)
}

function send(type: string, detail: Record<string, unknown> = {}): Promise<boolean> {
  return new Promise((resolveSend) => {
    if (!process.connected || typeof process.send !== 'function') { resolveSend(false); return }
    try { process.send({ type, generation, ...detail }, error => { resolveSend(!error) }) }
    catch { resolveSend(false) }
  })
}

function safeDiagnostic(message: string): void {
  const line = `${message}\n`
  // Background stderr is detached; retain supervisor failures in its owned log.
  if (logFd !== null) {
    try { writeSync(logFd, line) } catch { /* Still attempt the foreground diagnostic. */ }
  }
  try { process.stderr.write(line, () => {}) } catch { /* A closed parent pipe cannot block cleanup. */ }
}

/** fork IPC 入站消息面（driver → supervisor）：字段只有 runtime 才可信，故按 unknown 取再判。 */
interface SupervisorInboundMessage {
  generation?: unknown
  type?: unknown
}

function inboundMessageOf(raw: object): SupervisorInboundMessage {
  const msg: SupervisorInboundMessage = {}
  if ('generation' in raw) msg.generation = raw.generation
  if ('type' in raw) msg.type = raw.type
  return msg
}

function fail(message: string, exit = 1): ChannelError {
  return Object.assign(new Error(message), { exit })
}

/** `main` 抛出的失败对象携带期望退出码；其它 throw 一律 1。 */
function exitOf(error: unknown): number {
  if (error instanceof Error && 'exit' in error && typeof error.exit === 'number') return error.exit
  return 1
}

function canonicalDirectory(path: string): string {
  mkdirSync(path, { recursive: true })
  return realpathSync(path)
}

// Group silence: probe existence with kill(-pgid, 0), not `ps`. Under a sandbox `ps` cannot
// read agent children (EPERM), which used to turn a proven-quiet group into "unknown" and retain
// ownership forever (BUG-346). ESRCH = the whole group is gone; EPERM or success = still alive.
function groupQuiet(pid: number | undefined): boolean | null {
  if (pid === undefined || !Number.isInteger(pid) || pid <= 0) return true
  try {
    process.kill(-pid, 0)
    return false
  } catch (error) {
    const code = errorCodeOf(error)
    if (code === 'ESRCH') return true
    if (code === 'EPERM') return false
    return null
  }
}

function signalGroup(signal: NodeJS.Signals): void {
  const pid = child?.pid
  if (pid === undefined || !Number.isInteger(pid) || pid <= 0) return
  try { process.kill(-pid, signal) } catch (error) {
    if (errorCodeOf(error) !== 'ESRCH') throw error
  }
}

async function waitQuiet(timeoutMs: number): Promise<boolean> {
  const deadline = performance.now() + timeoutMs
  while (performance.now() < deadline) {
    if (childClosed && child !== null && groupQuiet(child.pid) === true) return true
    await delay(30)
  }
  return childClosed && child !== null && groupQuiet(child.pid) === true
}

async function stop(exit: number, reason: string | null): Promise<number> {
  if (stopping !== null) return stopping
  requestedExit = exit
  stopping = (async () => {
    clearTimer(startupTimer)
    clearTimer(handoffTimer)
    const notify = reason ? send('failed', { exit, reason }).catch(() => false) : Promise.resolve(false)
    if (reason) safeDiagnostic(`start-channel: ${reason}`)
    const proc = child
    let quiet = proc === null || !Number.isInteger(proc.pid)
    if (!quiet) {
      try {
        signalGroup('SIGTERM')
        quiet = await waitQuiet(3000)
        if (!quiet) {
          signalGroup('SIGKILL')
          quiet = await waitQuiet(3000)
        }
      } catch (error) {
        safeDiagnostic(`start-channel: cleanup failed: ${messageOf(error)}`)
      }
    }
    if (quiet) {
      for (const lock of [...locks].reverse()) {
        if (!lock.release()) {
          safeDiagnostic(`start-channel: ownership release failed (${lock.path}); recover offline`)
          exit = 1
        }
      }
    } else {
      const held = locks.map(lock => lock.path).join(', ')
      safeDiagnostic(`start-channel: process group is not proven quiet; ownership retained (${held}); stop related processes, verify none remain, then remove the lock directories and recover offline`)
      exit = 1
    }
    if (logFd !== null) { closeSync(logFd); logFd = null }
    if (process.connected) process.disconnect()
    await Promise.race([notify, delay(100)])
    process.exitCode = exit
    return exit
  })()
  return stopping
}

async function publishReady(url: string): Promise<void> {
  if (ready || stopping !== null) return
  ready = true
  clearTimer(startupTimer)
  if (background) {
    handoffTimer = setTimeout(() => { void stop(1, 'driver did not hand off the ready channel') }, 15_000)
    if (!await send('ready', { url, pid: process.pid })) await stop(1, 'driver disconnected before handoff')
  }
}

function consumeOutput(chunk: Buffer, target: NodeJS.WritableStream | null, { detectBanner = false }: { detectBanner?: boolean } = {}): void {
  if (startupStartedAt > 0) lastStartupProgressAt = Date.now()
  if (logFd !== null) writeSync(logFd, chunk)
  else if (target?.writable) {
    try { target.write(chunk) } catch (error) {
      if (stopping === null) void stop(1, `parent output closed: ${messageOf(error)}`)
    }
  }
  if (!detectBanner || mode !== 'serve' || ready) return
  outputTail = (outputTail + chunk.toString('utf8')).slice(-16_384)
  const lines = outputTail.split('\n')
  outputTail = lines.pop() ?? ''
  for (const line of lines) {
    const match = /dsh web: (https?:\/\/\S+)/.exec(line)
    if (!match) continue
    const rawUrl = match[1]
    if (rawUrl === undefined) continue
    try {
      const url = new URL(rawUrl)
      if (Number(url.port) !== Number(env.DSH_RUN_PORT) || !url.searchParams.has('token')) continue
      void publishReady(url.href)
    } catch { /* A malformed banner never establishes readiness. */ }
  }
}

async function main(): Promise<number | undefined> {
  if (args.length > 1 || (args.length === 1 && !modes.has(mode))) throw fail('unknown mode; use --prepare-profile, --drift-check, --drift-only or --sync-mirror', 2)
  if (argv.filter(arg => arg === '--background').length > 1) throw fail('duplicate --background', 2)
  if (background && (!process.connected || mode !== 'serve')) throw fail('--background requires a fork IPC channel and serve mode', 2)
  const profile = env.DSH_RUN_PROFILE || 'deep-research'
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(profile) || profile === '.' || profile === '..') throw fail('invalid DSH_RUN_PROFILE', 2)
  const port = env.DSH_RUN_PORT || '3083'
  if (!/^[0-9]+$/.test(port) || !Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65535) throw fail('DSH_RUN_PORT must be an integer from 1 to 65535', 2)
  // Match tools/env.sh: inherited platform DSH_HOME is not the dev home selector.
  const home = canonicalDirectory(resolve(env.DSH_DEV_HOME || join(ROOT, 'runtime/harness-home')))
  const state = canonicalDirectory(resolve(env.DSH_RUN_STATE_DIR || join(ROOT, 'runtime/smoke-workspace')))
  const workspace = resolve(env.DSH_RUN_WORKSPACE || env.DEEP_RESEARCH_WORKSPACE || join(ROOT, 'research-workspace'))
  Object.assign(env, { DSH_HOME: home, DSH_DEV_HOME: home, DSH_RUN_STATE_DIR: state,
    DSH_RUN_PROFILE: profile, DSH_RUN_PORT: String(Number(port)), DSH_RUN_WORKSPACE: workspace,
    DEEP_RESEARCH_WORKSPACE: workspace })

  process.on('SIGINT', () => { void stop(130, 'cancelled by SIGINT') })
  process.on('SIGTERM', () => { void stop(143, 'cancelled by SIGTERM') })
  process.on('disconnect', () => {
    if (background && !handedOff) void stop(1, 'driver disconnected before handoff')
  })
  process.on('message', (rawMessage: unknown) => {
    if (rawMessage === null || typeof rawMessage !== 'object') return
    const msg = inboundMessageOf(rawMessage)
    if (msg.generation !== generation) return
    if (msg.type === 'cancel' && !handedOff) { void stop(1, 'driver cancelled startup'); return }
    if (msg.type !== 'handoff' || !ready || handedOff || stopping !== null) return
    handedOff = true
    clearTimer(handoffTimer)
    void send('handed-off', { pid: process.pid }).then((sent) => {
      if (!sent) { handedOff = false; void stop(1, 'handoff acknowledgement failed'); return }
      if (process.connected) process.disconnect()
    })
  })

  if (mode !== '--drift-only' && mode !== '--sync-mirror') {
    // Legacy locks cannot be safely interpreted or reclaimed by the new protocol.
    for (const name of ['boot-run.lock', 'run-driver-up.lock']) {
      if (existsSync(join(state, name))) throw fail(`legacy ownership exists (${join(state, name)}); stop related processes and recover offline`, 2)
    }
    if (SANDBOX_AVAILABLE === false) safeDiagnostic('start-channel: nested sandbox detected (sandbox-exec EPERM)')
    // Home-level writes occur during preparation; keeping this lock for the service
    // also prohibits rebuilding a loaded profile. Independent homes can run in parallel.
    // --sync-mirror is the controlled exception (BUG-435): it only atomically replaces
    // drifted client artifacts (hot-loaded by the running web via client-hmr stat-poll)
    // and non-runtime docs, and refuses host-runtime drift — so it must run concurrently
    // with the service that holds the home lock for its lifetime.
    const paths = [...new Set([join(home, 'channel-start.lock'), join(state, 'channel-start.lock')])].sort()
    for (const path of paths) {
      const lock: { ok: boolean, reason?: string, release: () => boolean } = acquireStartLock(path)
      if (!lock.ok) throw fail(lock.reason ?? `lock acquisition failed (${path})`, 2)
      locks.push({ release: lock.release, path })
    }
  }
  if (background && !await send('acquired', { pid: process.pid, stateDir: state })) throw fail('driver disconnected before startup')
  if (stopping !== null) return
  if (background) {
    logFd = openSync(join(state, 'run-driver-boot.log'), 'w')
    writeFileSync(join(state, 'run-driver.pid'), String(process.pid))
  }
  // There is no executable body entry or environment flag that bypasses ownership.
  startupStartedAt = Date.now()
  lastStartupProgressAt = startupStartedAt
  const proc = spawn('bash', ['-s', '--', join(ROOT, 'tools/channel/boot-run-body.sh'), ...args], {
    cwd: ROOT, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'],
  })
  child = proc
  closed = new Promise<CloseResult>((resolveClose) => {
    proc.once('error', (error) => { void stop(1, `body spawn failed: ${error.message}`); resolveClose({ code: 1, error }) })
    proc.once('exit', (code, signal) => {
      // Exit is earlier than close: descendants may still hold inherited pipes.
      let exit = code ?? (signal === 'SIGINT' ? 130 : signal === 'SIGTERM' ? 143 : 1)
      if (mode === 'serve' && !ready && exit === 0) exit = 1
      void stop(exit, `body exited (${code ?? signal}); current-generation ready=${ready}`)
    })
    proc.once('close', (code, signal) => { childClosed = true; resolveClose({ code, signal }) })
  })
  proc.stdin.on('error', (error: Error) => { if (stopping === null) void stop(1, `body input failed: ${error.message}`) })
  proc.stdout.on('data', (chunk: Buffer) => {
    try { consumeOutput(chunk, process.stdout, { detectBanner: true }) } catch (error) { void stop(1, `output failed: ${messageOf(error)}`) }
  })
  proc.stderr.on('data', (chunk: Buffer) => {
    try { consumeOutput(chunk, process.stderr) } catch (error) { void stop(1, `output failed: ${messageOf(error)}`) }
  })
  if (!background) {
    for (const stream of [process.stdout, process.stderr]) {
      stream.on('error', (error: Error) => { if (stopping === null) void stop(1, `parent output closed: ${error.message}`) })
      stream.on('close', () => { if (stopping === null) void stop(1, 'parent output closed') })
    }
  }
  proc.stdin.end('source "$1"\nshift\nrunBootBody "$@"\n')
  if (mode === 'serve') {
    startupTimer = setInterval(() => {
      const verdict = startupBudgetVerdict({
        now: Date.now(),
        startedAt: startupStartedAt,
        lastProgressAt: lastStartupProgressAt,
      })
      if (verdict.timedOut) void stop(1, startupTimeoutReason(verdict, 'boot'))
    }, 1_000)
  }
  const result = await closed
  const inFlight = stoppingInFlight()
  if (inFlight !== null) return inFlight
  if (result.error) return stop(1, `body spawn failed: ${result.error.message}`)
  let exit = result.code ?? (result.signal === 'SIGINT' ? 130 : result.signal === 'SIGTERM' ? 143 : 1)
  if (mode === 'serve' && !ready && exit === 0) exit = 1
  return stop(exit, exit !== 0 ? `body exited (${result.code ?? result.signal}); current-generation ready=${ready}` : null)
}

main().catch((error: unknown) => stop(exitOf(error), messageOf(error))).catch((error: unknown) => {
  // An unexpected cleanup error must not trigger a second release attempt.
  safeDiagnostic(`start-channel: cleanup could not finish: ${messageOf(error)}`)
  process.exitCode = requestedExit || 1
})
