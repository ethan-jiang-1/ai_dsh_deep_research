#!/usr/bin/env node
// Real public-entry startup ownership, in an isolated copy of the current source.
// External adapters only: fixture vendor CLI/dashboard/artifact check + lsof/npm/git.
// The wrapper, supervisor, body, driver, lock and drift/cache logic are copied unchanged.
// This proves process ownership/delegation/cleanup, not real DSH, GUI or model quality.
// node checks/smoke/channel-start.e2e.ts
// node checks/smoke/channel-start.e2e.ts --mutate=drop-home-lock   # expected exit 1
// node checks/smoke/channel-start.e2e.ts --mutate=bypass-wrapper   # expected exit 1
// Exit: 0 assertions passed; 1 assertion/cleanup failed; 2 prerequisite unavailable.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcessByStdio } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { Readable } from 'node:stream'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { performance } from 'node:perf_hooks'
import { buildChannelStartFixture } from './channel-start-fixture.support.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const mutation = process.argv.slice(2).find(arg => arg.startsWith('--mutate='))?.slice(9) ?? null
const allowed = new Set(['drop-home-lock', 'bypass-wrapper'])
const unknown = process.argv.slice(2).filter(arg => !arg.startsWith('--mutate='))
const CHANNEL_SEEDS = [
  'tools/env.sh', 'tools/channel/boot-run.sh', 'tools/channel/boot-run-body.sh',
  'checks/lib/channel/profile-rebuild-decision.ts',
  'tools/channel/start-channel.ts', 'tools/channel/run-driver.ts',
  'tools/channel/llm-socket-isolation.cjs',
  'tools/channel/check-session-locks.ts',
  'tools/channel/dev-tab-diag/index.ts',
  'tools/channel/dev-tab-diag/client.js',
]
// BUG-609：按种子脚本传递闭包动态收集需拷贝进隔离夹具的通道模块（避免静态列表漏掉新建/新增依赖如 rebuild-guard.ts）。
function collectChannelClosure(seeds: string[]): string[] {
  const seen = new Set<string>()
  const queue = [...seeds]
  while (queue.length > 0) {
    const rel = queue.shift()
    if (rel === undefined) continue
    if (seen.has(rel)) continue
    seen.add(rel)
    const abs = join(ROOT, rel)
    if (!existsSync(abs)) continue
    const source = readFileSync(abs, 'utf8')
    for (const m of source.matchAll(/(?:from|import|require\()\s*['"](\.\.?\/[^'"]+)['"]/g)) {
      const specifier = m[1]
      if (specifier === undefined) continue
      const dep = relative(ROOT, resolve(dirname(abs), specifier)).replaceAll('\\', '/')
      if (!dep.startsWith('vendor/') && !dep.startsWith('..') && !seen.has(dep) && existsSync(join(ROOT, dep))) {
        queue.push(dep)
      }
    }
  }
  return [...seen].sort()
}
const required = collectChannelClosure(CHANNEL_SEEDS)
interface LaunchRecord {
  child: ChildProcessByStdio<null, Readable, Readable>
  output: string
  result: { code: number | null, signal: NodeJS.Signals | null } | null
  outputFile: string
  error?: Error
  closed?: Promise<{ code: number | null, signal: NodeJS.Signals | null }>
}

interface ChannelInstance {
  name: string
  area: string
  home: string
  state: string
  fixture: string
  env: NodeJS.ProcessEnv
  cwd?: string
  direct: LaunchRecord | null
  driver: LaunchRecord | null
}

interface PrerequisiteError extends Error {
  code?: string
  prerequisite?: boolean
}

/** errno code of a thrown error (non-object / no code → undefined). */
const errnoOf = (error: unknown): string | undefined =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined

/** 人读错误文本（保留 `error.stack ?? error` 的原始形态）。 */
const errorDetailOf = (error: unknown): string => (error instanceof Error ? String(error.stack ?? error) : String(error))

/** 是否为前置缺席错误（exit 2 语义）。 */
const isPrerequisiteError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'prerequisite' in error && error.prerequisite === true

/** External JSON boundary: only objects count (null/primitive = no).
 *  Kept local (not canonical `isRecord`): arrays also count here; canonical rejects arrays. */
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object'

let archive = ''
const children = new Set<LaunchRecord>()
const instances: ChannelInstance[] = []
const outcomes: Array<{ name: string, detail: string }> = []
let launchSequence = 0
const report = (name: string, detail: string): void => { outcomes.push({ name, detail }); console.log(`PASS ${name}: ${detail}`) }
const text = (path: string): string => { try { return readFileSync(path, 'utf8') } catch { return '' } }
const put = (path: string, content: string | Buffer, executable = false): void => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content, { mode: executable ? 0o755 : 0o644 })
}
function live(pid: number): boolean {
  if (!Number.isInteger(pid) || pid < 1) return false
  // Existence via kill, not ps: under the agent sandbox ps cannot read child processes (EPERM),
  // which used to make the whole runner NOT-RUN (BUG-346). A zombie still answers kill; every
  // entry we own is awaited to `close`, so reap latency is bounded here.
  try { process.kill(pid, 0); return true } catch (error) {
    if (errnoOf(error) === 'ESRCH') return false
    if (errnoOf(error) === 'EPERM') return true
    throw error
  }
}
async function until<T>(label: string, predicate: () => T, timeoutMs = 12_000): Promise<T> {
  const deadline = performance.now() + timeoutMs
  while (performance.now() < deadline) {
    const value = predicate()
    if (value) return value
    // Predicate polling, never a delay used as evidence of success.
    await delay(20)
  }
  throw new Error(`deadline waiting for ${label}`)
}
async function port(): Promise<number> {
  const socket = createServer()
  await new Promise<void>((yes, no) => {
    socket.once('error', (error: PrerequisiteError) => {
      if (typeof error.code === 'string' && ['EACCES', 'EPERM'].includes(error.code)) error.prerequisite = true
      no(error)
    })
    socket.listen(0, '127.0.0.1', yes)
  })
  const address = socket.address()
  if (address === null || typeof address === 'string') throw new Error('expected TCP address from server socket')
  const value = address.port
  await new Promise<void>((yes, no) => socket.close((error) => { if (error) { no(error); return } yes() }))
  return value
}
function launch(command: string, args: readonly string[], env: NodeJS.ProcessEnv, cwd: string = archive): LaunchRecord {
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
  const outputFile = join(archive, 'process-output', `${++launchSequence}.log`)
  const record: LaunchRecord = { child, output: '', result: null, outputFile }
  children.add(record)
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => { record.output += chunk })
  child.stderr.on('data', (chunk: string) => { record.output += chunk })
  record.closed = new Promise((resolveClose) => {
    child.once('error', (error) => { record.error = error })
    child.once('close', (code, signal) => {
      const result = { code, signal }
      record.result = result
      put(outputFile, `${JSON.stringify({ command, args, cwd, code, signal })}\n${record.output}`)
      children.delete(record)
      resolveClose(result)
    })
  })
  return record
}
/** @param {LaunchRecord} record @param {string} label @param {number} [timeoutMs] */
async function exited(record: LaunchRecord, label: string, timeoutMs = 15_000): Promise<number | null> {
  await until(`${label} close`, () => record.result !== null, timeoutMs)
  if (record.error) throw record.error
  if (record.result === null) throw new Error(`${label} missing close result`)
  return record.result.code
}
/** `channel-start.lock/owner-*.json` 的 owner 记录（pid 必在；其余字段透传）。 */
interface ChannelStartOwner {
  pid: number
}

function owners(inst: ChannelInstance): Array<ChannelStartOwner | null> {
  return [inst.home, inst.state].map((root): ChannelStartOwner | null => {
    const dir = join(root, 'channel-start.lock')
    if (!existsSync(dir)) return null
    const files = readdirSync(dir).filter(name => /^owner-.*\.json$/.test(name))
    assert.equal(files.length, 1, `exactly one owner at ${dir}`)
    const only = files[0]
    if (only === undefined) return null
    const parsed: unknown = JSON.parse(readFileSync(join(dir, only), 'utf8'))
    const pidValue = isRecord(parsed) ? parsed.pid : undefined
    if (typeof pidValue !== 'number') throw new Error(`owner record without numeric pid: ${join(dir, only)}`)
    return { ...(parsed as Record<string, unknown>), pid: pidValue }
  })
}
function assertOwned(inst: ChannelInstance): number {
  const current = owners(inst)
  assert(current.every(Boolean), 'home and state both have owners')
  const [homeOwner, stateOwner] = current
  if (homeOwner === null || homeOwner === undefined || stateOwner === null || stateOwner === undefined) {
    throw new Error(`exactly one owner at ${inst.name}`)
  }
  assert.equal(homeOwner.pid, stateOwner.pid, 'one supervisor owns both resources')
  assert(live(homeOwner.pid), 'owner supervisor is live')
  return homeOwner.pid
}
interface InstanceOptions {
  home?: string
  state?: string
  ready?: boolean
  fail?: boolean
}

async function instance(name: string, { home, state, ready: allowReady = true, fail = false }: InstanceOptions = {}): Promise<ChannelInstance> {
  const area = join(archive, 'cases', name)
  const resolvedHome = home ?? join(area, 'home')
  const resolvedState = state ?? join(area, 'state')
  const workspace = join(area, 'workspace')
  const fixture = join(area, 'fixture')
  for (const dir of [resolvedHome, resolvedState, workspace, fixture]) mkdirSync(dir, { recursive: true })
  const source = join(archive, 'packages/deep-research-pack')
  const profile = join(resolvedHome, 'profiles/deep-research')
  const mirror = join(profile, 'node_modules/dsh-deep-research-pack')
  for (const rel of ['package.json', 'presets/fixture.patch.yml', 'payload.txt', 'lib/client.js', 'lib/types/fixture.d.ts', 'README.md']) {
    put(join(mirror, rel), readFileSync(join(source, rel)))
  }
  put(join(profile, 'package.json'), JSON.stringify({
    dependencies: { 'dsh-deep-research-pack': 'file:fixture' },
    dsh: { profile: { bundles: ['dsh-deep-research-pack'] } },
  }))
  put(join(profile, 'cordis.patch.yml'), '[]\n')
  if (allowReady) put(join(fixture, 'allow-ready'), '')
  // Isolated fixture env: rebuild from the parent env without the inherited keys (no dynamic delete).
  const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !(key.startsWith('GIT_') || key.startsWith('DSH_') || key.startsWith('DEEP_RESEARCH_') || /API_KEY|TOKEN|SECRET|PASSWORD/i.test(key))))
  delete env.NODE_OPTIONS
  Object.assign(env, {
    PATH: `${join(archive, 'bin')}:${process.env.PATH}`,
    DSH_DEV_HOME: resolvedHome, DSH_RUN_STATE_DIR: resolvedState, DSH_RUN_WORKSPACE: workspace,
    DSH_RUN_PORT: String(await port()), DSH_RUN_RUNTIME: 'built', MCP_PLAYWRIGHT: '0',
    CHANNEL_FIXTURE_DIR: fixture, CHANNEL_FIXTURE_REGISTRY: join(archive, 'listeners'),
    CHANNEL_FIXTURE_FAIL: fail ? '1' : '0',
  })
  /** @type {ChannelInstance} */
  const value = { name, area, home: resolvedHome, state: resolvedState, fixture, env, direct: null, driver: null }
  instances.push(value)
  return value
}
const direct = (value: ChannelInstance): LaunchRecord => (value.direct = launch('bash', [join(archive, 'tools/channel/boot-run.sh')], value.env, value.cwd ?? archive))
const driver = (value: ChannelInstance): LaunchRecord => (value.driver = launch(process.execPath, [join(archive, 'tools/channel/run-driver.ts'), 'up', '--no-probe'], value.env, value.cwd ?? archive))
async function entered(value: ChannelInstance): Promise<number> {
  await until(`${value.name} fixture vendor entered`, () => existsSync(join(value.fixture, 'entered')))
  return Number(text(join(value.fixture, 'entered')))
}
async function ready(value: ChannelInstance): Promise<void> {
  await until(`${value.name} current banner`, () => /dsh web: http/.test(text(join(value.state, 'web.log'))))
}
/** @param {ChannelInstance} value @param {number} pid @param {LaunchRecord | null} [handle] */
async function release(value: ChannelInstance, pid: number, handle: LaunchRecord | null = null): Promise<void> {
  if (live(pid)) process.kill(pid, 'SIGTERM')
  await until(`${value.name} child received TERM`, () => existsSync(join(value.fixture, 'terminating')))
  // The child deliberately remains alive until the harness acknowledges TERM.
  // A supervisor releasing before child close is observable here.
  assert(live(Number(text(join(value.fixture, 'entered')))), 'child still live at TERM barrier')
  assertOwned(value)
  put(join(value.fixture, 'allow-stop'), '')
  if (handle) await exited(handle, `${value.name} supervisor`)
  await until(`${value.name} supervisor gone`, () => !live(pid))
  await until(`${value.name} both locks released`, () => owners(value).every(owner => owner === null))
  assert(existsSync(join(value.fixture, 'closed')), 'vendor child exit observed before lock absence')
  assert(!live(Number(text(join(value.fixture, 'entered')))), 'vendor child no longer runs')
  const dashboardPid = Number(text(join(value.fixture, 'dashboard-pid')))
  if (dashboardPid) assert(!live(dashboardPid), 'dashboard child no longer runs')
}

function fixtureRoot() {
  archive = buildChannelStartFixture({ root: ROOT, required, mutation, put })
}

async function scenarios() {
  const first = await instance('direct-first', { ready: false })
  const owner = direct(first)
  await entered(first)
  await until('body tee has opened its current log', () => existsSync(join(first.state, 'web.log')))
  const ownerPid = assertOwned(first)
  assert.equal(ownerPid, owner.child.pid ?? -1, 'foreground wrapper execs the supervisor')
  const sentinel = `keep-existing-logs-${randomUUID()}\n`
  put(join(first.state, 'web.log'), sentinel)
  put(join(first.state, 'run-driver-boot.log'), sentinel)
  const contender = driver(first)
  assert.equal(await exited(contender, 'driver busy contender'), 2, contender.output)
  assert.match(contender.output, /持锁|ownership|busy|残留/i, 'busy is ownership refusal, not arbitrary failure')
  assert.equal(text(join(first.state, 'web.log')), sentinel, 'busy driver cannot truncate web.log')
  assert.equal(text(join(first.state, 'run-driver-boot.log')), sentinel, 'busy driver cannot truncate boot log')
  assert.equal(assertOwned(first), ownerPid, 'busy attempt leaves owner intact')
  report('direct → driver', 'real public driver rejects before readiness and preserves both logs')
  put(join(first.fixture, 'allow-ready'), '')
  await ready(first)
  const drift = launch('bash', [join(archive, 'tools/channel/boot-run.sh'), '--drift-only'], first.env)
  assert.equal(await exited(drift, 'drift-only'), 0, drift.output)
  assert.equal(assertOwned(first), ownerPid, 'drift-only leaves active ownership intact')
  const reuse = driver(first)
  assert.equal(await exited(reuse, 'driver reuse'), 2, reuse.output)
  assert.match(reuse.output, /复用/)
  assert.match(reuse.output, /--no-probe/)
  assert.equal(assertOwned(first), ownerPid, 'reuse does not acquire or replace ownership')
  report('drift / reuse', 'real drift-only succeeds under active owner; driver reuses without GUI')

  // BUG-435：漂移恢复快路径。client 产物/文档漂移 → --sync-mirror 原子同步（不取锁、不重启）；
  // host 运行时漂移 → 拒绝就地同步（运行进程 boot 时缓存 host 代码，同步盘上文件不等于更新加载面）。
  const mirror = join(first.home, 'profiles/deep-research/node_modules/dsh-deep-research-pack')
  const packSource = join(archive, 'packages/deep-research-pack')
  const syncMode = (value: ChannelInstance): LaunchRecord => launch('bash', [join(archive, 'tools/channel/boot-run.sh'), '--sync-mirror'], value.env)
  const driftMode = (value: ChannelInstance): LaunchRecord => launch('bash', [join(archive, 'tools/channel/boot-run.sh'), '--drift-only'], value.env)
  put(join(mirror, 'lib/client.js'), text(join(packSource, 'lib/client.js')) + '// stale-client\n')
  assert.equal(await exited(driftMode(first), 'client drift red'), 1)
  const clientSync = syncMode(first)
  assert.equal(await exited(clientSync, 'client sync'), 0, clientSync.output)
  assert.equal(text(join(mirror, 'lib/client.js')), text(join(packSource, 'lib/client.js')), 'sync restored client artifact byte-for-byte')
  assert.equal(assertOwned(first), ownerPid, 'sync does not acquire or replace ownership')
  assert.equal(await exited(driftMode(first), 'drift green after sync'), 0)
  put(join(mirror, 'payload.txt'), 'host mutation\n')
  const hostSync = syncMode(first)
  assert.equal(await exited(hostSync, 'host drift refusal'), 1, hostSync.output)
  assert.match(hostSync.output, /host|重建/, 'refusal names host drift and the rebuild remedy')
  assert.equal(text(join(mirror, 'payload.txt')), 'host mutation\n', 'refused sync must not touch host files')
  put(join(mirror, 'payload.txt'), text(join(packSource, 'payload.txt')))
  put(join(mirror, 'README.md'), 'doc mutation\n')
  assert.equal(await exited(driftMode(first), 'doc drift not red'), 0, 'README drift stays advisory (G-20 class)')
  const docSync = syncMode(first)
  assert.equal(await exited(docSync, 'doc sync'), 0, docSync.output)
  assert.equal(text(join(mirror, 'README.md')), text(join(packSource, 'README.md')))
  put(join(mirror, 'lib/types/fixture.d.ts'), 'export declare const mutated: string\n')
  const dtsSync = syncMode(first)
  assert.equal(await exited(dtsSync, 'd.ts sync'), 0, dtsSync.output)
  assert.equal(text(join(mirror, 'lib/types/fixture.d.ts')), text(join(packSource, 'lib/types/fixture.d.ts')), '.d.ts is non-runtime: syncable without rebuild')
  put(join(mirror, 'lib/client.js'), text(join(packSource, 'lib/client.js')) + '// stale-again\n')
  const reuseSync = driver(first)
  assert.equal(await exited(reuseSync, 'driver reuse with client drift'), 2, reuseSync.output)
  assert.match(reuseSync.output, /--no-probe/)
  assert.equal(text(join(mirror, 'lib/client.js')), text(join(packSource, 'lib/client.js')), 'driver reuse auto-synced client drift before verdict')
  assert.equal(assertOwned(first), ownerPid, 'driver sync leaves ownership intact')
  report('mirror sync recovery', 'client/doc drift syncs atomically under active owner; host drift refuses; driver reuse takes the fast path')

  await release(first, ownerPid, owner)
  report('foreground TERM', 'both locks remain until vendor child close; supervisor and dashboard exit')

  // ps unreadable: the group-silence probe must not depend on ps (BUG-346). A failing ps on PATH
  // used to turn a proven-quiet group into "unknown" and retain both locks after a normal TERM.
  const noPs = await instance('ps-unreadable')
  const fakeBin = join(noPs.area, 'fakebin')
  mkdirSync(fakeBin, { recursive: true })
  put(join(fakeBin, 'ps'), '#!/usr/bin/env bash\necho "ps: Operation not permitted" >&2\nexit 1\n', true)
  noPs.env.PATH = `${fakeBin}:${noPs.env.PATH}`
  const noPsHandle = direct(noPs)
  await ready(noPs)
  const noPsPid = assertOwned(noPs)
  await release(noPs, noPsPid, noPsHandle)
  report('ps unreadable', 'normal TERM proves quiet via kill(-pgid,0); both locks released without ps')

  const second = await instance('driver-first')
  const driverOwner = driver(second)
  assert.equal(await exited(driverOwner, 'driver handoff'), 2, driverOwner.output)
  assert.match(driverOwner.output, /横幅已出/)
  assert.match(driverOwner.output, /--no-probe/)
  const detachedPid = assertOwned(second)
  assert.equal(Number(text(join(second.state, 'run-driver.pid'))), detachedPid, 'handed-off supervisor PID matches ownership')
  const beforeWeb = text(join(second.state, 'web.log'))
  const beforeBoot = text(join(second.state, 'run-driver-boot.log'))
  if (mutation === 'bypass-wrapper') {
    // Reach the real ownership rejection assertion: bypass the owner in the copied
    // public wrapper, retaining the real body and its ordinary port check.
    put(join(archive, 'tools/channel/boot-run.sh'), '#!/usr/bin/env bash\nSCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"\nsource "$SCRIPT_DIR/../env.sh"\nsource "$SCRIPT_DIR/boot-run-body.sh"\nrunBootBody "$@"\n')
  }
  const directContender = direct(second)
  assert.equal(await exited(directContender, 'foreground busy contender'), 2, `ownership must reject before the body/port check: ${directContender.output}`)
  assert.match(directContender.output, /持锁|ownership|busy|残留/i)
  assert.equal(text(join(second.state, 'web.log')), beforeWeb)
  assert.equal(text(join(second.state, 'run-driver-boot.log')), beforeBoot)
  assert.equal(assertOwned(second), detachedPid, 'service keeps ownership after driver exits')
  report('driver → direct', 'private READY/handoff completes and service ownership survives driver exit')

  const sameHome = await instance('same-home-other-state', { home: second.home })
  // A rejected candidate must finish without executing the vendor. If a mutated
  // owner admits it, the failing external vendor gives a bounded exit 23, making
  // the same public-entry assertion fail instead of hanging on a live service.
  sameHome.env.CHANNEL_FIXTURE_FAIL = '1'
  if (mutation === 'drop-home-lock') {
    const file = join(archive, 'tools/channel/start-channel.ts')
    const source = readFileSync(file, 'utf8')
    const target = "join(home, 'channel-start.lock'), "
    assert(source.includes(target), 'drop-home-lock mutation target exists')
    put(file, source.replace(target, ''))
  }
  const homeContender = direct(sameHome)
  assert.equal(await exited(homeContender, 'same home contender'), 2, `shared home must be rejected before vendor execution: ${homeContender.output}`)
  assert.match(homeContender.output, /持锁|ownership|busy|残留/i)
  assert(!existsSync(join(sameHome.fixture, 'entered')), 'same home is rejected before vendor execution')
  assert(!existsSync(join(sameHome.state, 'channel-start.lock')), 'partial acquisition is rolled back')
  report('shared home', 'different state roots cannot bypass canonical home ownership')

  const independent = await instance('independent-home-state')
  const independentOwner = direct(independent)
  await entered(independent)
  await ready(independent)
  const independentPid = assertOwned(independent)
  assert.notEqual(independentPid, detachedPid)
  assert.equal(assertOwned(second), detachedPid)
  report('independent resources', 'different homes and state roots run concurrently')
  await release(independent, independentPid, independentOwner)
  await release(second, detachedPid)
  assert.match(text(join(second.state, 'run-driver-boot.log')), /start-channel: cancelled by SIGTERM/, 'detached supervisor cancellation diagnostic is retained in its owned boot log')
  report('background shutdown diagnostic', 'normal handed-off service TERM records supervisor reason in its boot log')

  const failed = await instance('vendor-failure', { fail: true })
  const failOwner = direct(failed)
  assert.notEqual(await exited(failOwner, 'failed startup'), 0)
  assert(existsSync(join(failed.fixture, 'closed')), 'failure child close observed')
  assert(owners(failed).every(value => value === null), 'failed startup releases both locks')
  report('startup failure', 'real body vendor exit propagates and both resources release after child close')

  const cancel = await instance('driver-cancel', { ready: false })
  const pendingDriver = driver(cancel)
  await entered(cancel)
  const cancelOwnerPid = assertOwned(cancel)
  pendingDriver.child.kill('SIGTERM')
  await until('driver cancellation reaches child', () => existsSync(join(cancel.fixture, 'terminating')))
  assert.equal(assertOwned(cancel), cancelOwnerPid, 'driver cancellation waits for child close')
  put(join(cancel.fixture, 'allow-stop'), '')
  assert.equal(await exited(pendingDriver, 'cancelled driver'), 143, pendingDriver.output)
  await until('cancelled supervisor exit', () => !live(cancelOwnerPid))
  assert(owners(cancel).every(value => value === null), 'cancellation releases both locks')
  assert(existsSync(join(cancel.fixture, 'closed')))
  report('driver TERM cancellation', 'generation-bound cancellation waits for child close and releases ownership')

  const early = await instance('body-exit-held-pipe', { ready: false })
  early.env.CHANNEL_FIXTURE_BODY_EARLY_EXIT = '1'
  const earlyOwner = direct(early)
  await entered(early)
  await until('pipe-holding descendant started', () => existsSync(join(early.fixture, 'descendant-pid')))
  const earlyOwnerPid = assertOwned(early)
  const bodyPid = Number(text(join(early.fixture, 'body-pid')))
  const holderPid = Number(text(join(early.fixture, 'descendant-pid')))
  assert(live(bodyPid) && live(holderPid), 'body and inherited-pipe descendant are live before failure')
  // Group membership is proven by behavior below (holder survives body exit, ignores TERM, then
  // dies on the group KILL). pgid equality cannot be read under a ps-less sandbox; the group
  // existence probe is enough here.
  let groupAlive = true
  try { process.kill(-bodyPid, 0) } catch { groupAlive = false }
  assert(groupAlive, 'detached body process group exists (pgid = body pid)')
  put(join(early.fixture, 'allow-body-exit'), '')
  await until('body exit is observed while descendant retains pipe', () => !live(bodyPid) && existsSync(join(early.fixture, 'descendant-term')))
  assert(live(holderPid), 'descendant ignores TERM and still holds inherited stdout/stderr after body exit')
  assert.equal(earlyOwner.result, null, 'supervisor has not closed while descendant retains its pipe')
  assert.equal(assertOwned(early), earlyOwnerPid, 'both ownership locks remain while descendant is live')
  const earlyExit = await exited(earlyOwner, 'body-exit supervisor cleanup', 12_000)
  assert.notEqual(earlyExit, 0, 'body exit without readiness must fail')
  assert.match(earlyOwner.output, /body exited/, 'body exit, rather than startup deadline, initiates cleanup')
  assert(!live(holderPid), 'TERM-resistant descendant is killed before supervisor close')
  assert(!live(bodyPid) && !live(earlyOwnerPid), 'body and supervisor have exited')
  assert(owners(early).every(value => value === null), 'both locks release only after inherited pipes close')
  const earlyDashboardPid = Number(text(join(early.fixture, 'dashboard-pid')))
  if (earlyDashboardPid) assert(!live(earlyDashboardPid), 'body group cleanup also terminates dashboard')
  report('body exit / inherited pipe', 'real body exits before close; group TERM then KILL stops pipe holder before releasing both locks')

  const relInst = await instance('relative-caller-paths', { ready: false })
  relInst.cwd = relInst.area
  relInst.env.DSH_DEV_HOME = './home'
  relInst.env.DSH_RUN_WORKSPACE = './workspace'
  const relativeDriver = driver(relInst)
  const relativeVendorPid = await entered(relInst)
  const relativeOwnerPid = assertOwned(relInst)
  assert.equal(Number(text(join(relInst.state, 'run-driver.pid'))), relativeOwnerPid, 'relative caller driver uses expected absolute home')
  assert.equal(text(join(relInst.fixture, 'vendor-cwd')), join(relInst.area, 'workspace'), 'real body starts external vendor in caller-relative workspace')
  const relativeContender = direct(relInst)
  assert.equal(await exited(relativeContender, 'relative direct contender'), 2, relativeContender.output)
  assert.match(relativeContender.output, /持锁|ownership|busy|残留/i)
  assert.equal(assertOwned(relInst), relativeOwnerPid, 'both public entries resolve relative home to the same resource')
  relativeDriver.child.kill('SIGTERM')
  await until('relative driver cancel reaches vendor', () => existsSync(join(relInst.fixture, 'terminating')))
  assert.equal(assertOwned(relInst), relativeOwnerPid)
  put(join(relInst.fixture, 'allow-stop'), '')
  assert.equal(await exited(relativeDriver, 'relative driver cleanup'), 143, relativeDriver.output)
  await until('relative supervisor gone', () => !live(relativeOwnerPid))
  assert(owners(relInst).every(value => value === null))
  assert(!live(relativeVendorPid))
  report('caller-relative paths', 'driver and foreground entry use the same caller-relative home; real body uses caller-relative workspace')

  const raced = await instance('handoff-term-race')
  const hook = join(archive, 'fixtures/handoff-term-hook.mjs')
  raced.env.NODE_OPTIONS = `--import ${JSON.stringify(hook)}`
  const racedDriver = driver(raced)
  await entered(raced)
  await until('real handoff ACK is held in driver event queue', () => existsSync(join(raced.fixture, 'handoff-ack-held.json')))
  const heldRaw: unknown = JSON.parse(text(join(raced.fixture, 'handoff-ack-held.json')))
  const held = isRecord(heldRaw) ? heldRaw : {}
  const racedOwnerPid = assertOwned(raced)
  assert.equal(held.driver, racedDriver.child.pid)
  assert.equal(held.supervisor, racedOwnerPid, 'held ACK came from the real owner supervisor')
  assert.equal(typeof held.generation, 'string')
  await until('TERM after supervisor handoff reaches vendor', () => existsSync(join(raced.fixture, 'terminating')))
  assert.equal(racedDriver.result, null, 'driver must await supervisor cleanup after signal')
  assert.equal(assertOwned(raced), racedOwnerPid, 'handoff race retains locks while vendor is still live')
  assert(live(Number(text(join(raced.fixture, 'entered')))))
  put(join(raced.fixture, 'deliver-handoff-ack'), '')
  put(join(raced.fixture, 'allow-stop'), '')
  assert.equal(await exited(racedDriver, 'handoff cancellation driver'), 143, racedDriver.output)
  await until('handoff cancellation supervisor gone', () => !live(racedOwnerPid))
  assert(owners(raced).every(value => value === null), 'handoff race releases both locks after child close')
  assert(existsSync(join(raced.fixture, 'closed')))
  assert(!live(Number(text(join(raced.fixture, 'entered')))))
  const racedDashboardPid = Number(text(join(raced.fixture, 'dashboard-pid')))
  if (racedDashboardPid) assert(!live(racedDashboardPid))
  assert.match(text(join(raced.state, 'run-driver-boot.log')), /start-channel: cancelled by SIGTERM/)
  report('handoff ACK / driver TERM', 'real supervisor has handed off; held ACK permits TERM-before-driver-delivery and cleanup completes with driver exit 143')
}

async function cleanup(): Promise<void> {
  const errors: string[] = []
  for (const value of instances) {
    put(join(value.fixture, 'allow-stop'), '')
    put(join(value.fixture, 'deliver-handoff-ack'), '')
  }
  const ownersToStop = new Set<number>()
  const fixturePids = new Set<number>()
  const bodyGroups = new Set<number>()
  for (const value of instances) {
    for (const base of [value.home, value.state]) {
      const dir = join(base, 'channel-start.lock')
      if (!existsSync(dir)) continue
      for (const name of readdirSync(dir)) {
        try {
          const parsed: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'))
          const pid = isRecord(parsed) ? parsed.pid : undefined
          if (typeof pid === 'number') ownersToStop.add(pid)
        } catch { /* half-written owner file → nothing to stop */ }
      }
    }
    const detached = Number(text(join(value.state, 'run-driver.pid')))
    if (detached) ownersToStop.add(detached)
    for (const name of ['entered', 'dashboard-pid', 'descendant-pid', 'body-pid']) {
      const pid = Number(text(join(value.fixture, name)))
      if (Number.isInteger(pid) && pid > 0) fixturePids.add(pid)
      if (name === 'body-pid' && Number.isInteger(pid) && pid > 0) bodyGroups.add(pid)
    }
  }
  for (const record of children) if (record.child.pid) ownersToStop.add(record.child.pid)
  function signal(pid: number, name: NodeJS.Signals, group = false): void {
    if (!Number.isInteger(pid) || pid <= 0) return
    try { process.kill(group ? -pid : pid, name) } catch (error) { if (errnoOf(error) !== 'ESRCH') errors.push(errorDetailOf(error)) }
  }
  for (const pid of ownersToStop) signal(pid, 'SIGTERM')
  try {
    await until('normal supervisor cleanup', () => [...ownersToStop].every(pid => !live(pid)) && [...fixturePids].every(pid => !live(pid)) && children.size === 0, 10_000)
  } catch (error) {
    // A failing owner must not leave the smoke hanging on inherited pipes. Rescue
    // cleanup remains a test failure; force-kill is never used to make it pass.
    errors.push(errorDetailOf(error))
    for (const group of bodyGroups) signal(group, 'SIGKILL', true)
    for (const pid of fixturePids) signal(pid, 'SIGKILL')
    for (const pid of ownersToStop) signal(pid, 'SIGKILL')
    try { await until('forced cleanup closes public pipes', () => children.size === 0, 5000) } catch (closeError) { errors.push(errorDetailOf(closeError)) }
  }
  // ChildProcess close, not only PID disappearance, is required for entries we own.
  for (const record of [...children]) {
    try { await exited(record, 'cleanup public entry', 5000) } catch (error) { errors.push(errorDetailOf(error)) }
  }
  for (const pid of new Set([...ownersToStop, ...fixturePids])) {
    try { await until(`cleanup PID ${pid}`, () => !live(pid), 5000) } catch (error) { errors.push(errorDetailOf(error)) }
  }
  if (errors.length) throw new Error(`cleanup did not reach quiescence without rescue: ${errors.join('; ')}`)
}

function prerequisiteError(message: string): PrerequisiteError {
  const error: PrerequisiteError = new Error(message)
  error.prerequisite = true
  return error
}

let exit = 0
try {
  if (unknown.length || (mutation !== null && !allowed.has(mutation))) throw new Error('usage: channel-start.e2e.ts [--mutate=drop-home-lock|bypass-wrapper]')
  if (process.platform === 'win32') throw prerequisiteError('requires POSIX bash/process groups/ps')
  const preflight = spawnSync('bash', ['-c', 'for name in tee diff sed grep head tr cat dirname; do command -v "$name" >/dev/null || exit 2; done'], { encoding: 'utf8', timeout: 3000 })
  if (preflight.error || preflight.status !== 0) throw prerequisiteError(`unavailable shell prerequisite: ${preflight.error?.message ?? preflight.stderr}`)
  // No process-group observation prerequisite: existence is probed with kill (BUG-346), so a
  // sandbox that denies ps must not turn this runner into NOT-RUN.
  for (const rel of required) if (!existsSync(join(ROOT, rel))) throw prerequisiteError(`missing prerequisite ${rel}`)
  fixtureRoot()
  console.log(`channel-start fixture: ${archive}${mutation ? ` (mutation=${mutation})` : ''}`)
  await scenarios()
} catch (error) {
  exit = isPrerequisiteError(error) ? 2 : 1
  console.error(`${exit === 2 ? 'NOT-RUN' : 'FAIL'} channel-start: ${errorDetailOf(error)}`)
} finally {
  try { await cleanup() } catch (error) { exit = 1; console.error(`FAIL ${errorDetailOf(error)}`) }
  if (archive) put(join(archive, 'result.json'), JSON.stringify({ exit, mutation, outcomes, proof: 'real process ownership with external fixture adapters; no DSH/GUI/model proof' }, null, 2) + '\n')
}
console.log(`channel-start: exit=${exit}; ${outcomes.length} checks; external DSH/GUI/model not run`)
process.exitCode = exit
