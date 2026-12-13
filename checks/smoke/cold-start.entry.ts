#!/usr/bin/env node
// cold-start.entry.ts — L2 干净室冷启动（BUG-233 / 234 / 235 的同一矩阵）。
//
// 干净室判据（checks/lib/harness/clean-room.ts）：
//   home  = 仓外 mkdtemp（不在仓库祖先链上）
//   DSH   = vendor 钉版（`dsh --version ∈ engines.dsh`）；显式 `--global-dsh` 才用 PATH
//   pack  = `_dist` tarball 真实 `plugin add`（不是 run-driver 的源树）
//   解析  = 从 home 起解析，不得落到仓根 node_modules（缺失 peer 不能被仓内依赖补齐）
// 证明什么：用户拿到 tarball + 一个合同内的 DSH，能在干净 home 里装、起 web、换到 token。
// 不证明什么：浏览器面（归 client-load.entry 真浏览器档）、模型行为、团队层/MCP 预置。
//
// 前置：`_dist` 有本版本 tarball（先 node tools/release/export-dist.ts）；vendor/dsh 在位。
// 用法：node checks/smoke/cold-start.entry.ts [--global-dsh]
// 退出码：0 GREEN / 1 红 / 2 未跑（前置缺席）
import { existsSync, readFileSync, rmSync } from 'node:fs'
import type { ChildProcess } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { authenticate, readLatestStartupLogTail } from '../lib/shared/web-harness.ts'
import { isRecord } from '../lib/shared/unknown-readers.ts'
import { pickFreePort, reclaimPort } from '../lib/harness/port-reclaim.ts'
import {
  cleanHome, engineIssues, initWebProfile, installTarball, moduleLeakOf, pinnedDshBin, startWeb, stopWeb,
} from '../lib/harness/clean-room.ts'
import { peerNamesOf } from '../lib/harness/clean-room-policy.ts'
import { parsePort } from '../lib/shared/port.ts'
import { bootOnFreePort } from '../lib/shared/boot-port.ts'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const ENV_PORT = process.env.COLD_START_PORT
const parsedPort = ENV_PORT === undefined ? null : parsePort(ENV_PORT)
if (parsedPort !== null && !parsedPort.ok) { console.error(`cold-start.entry: COLD_START_PORT ${parsedPort.error}`); process.exit(2) }
const EXPLICIT_PORT = parsedPort === null ? null : parsedPort.port
let PORT = EXPLICIT_PORT === null ? await pickFreePort() : EXPLICIT_PORT
if (PORT === null) { console.error('cold-start.entry: 找不到空闲端口'); process.exit(2) }
const PROFILE = 'cold-start'

/** pack package.json 的构建消费面（version/engines.dsh 是干净室判据的输入，缺一即 NOT-RUN）。 */
interface PackManifest {
  version: string
  engines: { dsh: string }
  peerDependencies?: Record<string, string>
}
const isPackManifest = (value: unknown): value is PackManifest => {
  if (!isRecord(value) || typeof value.version !== 'string') return false
  const engines = value.engines
  if (!isRecord(engines) || typeof engines.dsh !== 'string') return false
  const peerDependencies = value.peerDependencies
  if (peerDependencies === undefined) return true
  return isRecord(peerDependencies) && Object.values(peerDependencies).every(version => typeof version === 'string')
}
const rawPkg: unknown = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
if (!isPackManifest(rawPkg)) notRun('pack package.json 缺 version/engines.dsh 或 peerDependencies 形态非法——构建产物不完整')
const pkg = rawPkg
const tarball = process.env.PACK_TARBALL ?? join(ROOT, '_dist', `dsh-deep-research-pack-${pkg.version}.tgz`)

function notRun(reason: string): never { console.error(`cold-start.entry: NOT-RUN — ${reason}`); process.exit(2) }
function fail(reason: string): never { throw new Error(reason) }

/** 干净室 web 启动面的最小视图（`checks/lib/harness/clean-room.ts` startWeb 产物）。 */
interface StartedWeb {
  url: string
  child: ChildProcess
}

/** 把 startWeb 的返回值收窄成契约形状（干净室启动面漂移 → fail-loud，不静默）。 */
const startedWebOf = (value: unknown): StartedWeb => {
  if (value === null || typeof value !== 'object') {
    throw new Error('clean-room: startWeb 返回值不是对象（干净室启动面形状漂移）')
  }
  const record = value as Record<string, unknown>
  const rawUrl = record.url
  const rawChild = record.child
  const childOk = rawChild !== null && typeof rawChild === 'object'
    && 'kill' in rawChild && typeof rawChild.kill === 'function'
    && 'once' in rawChild && typeof rawChild.once === 'function'
    && 'exitCode' in rawChild
  if (typeof rawUrl !== 'string' || !childOk) {
    throw new Error('clean-room: startWeb 返回值缺 url/child（干净室启动面形状漂移）')
  }
  return { url: rawUrl, child: rawChild as ChildProcess }
}

if (!existsSync(tarball)) notRun(`tarball 缺席：${tarball}（先 node tools/release/export-dist.ts）`)
const globalDsh = process.argv.includes('--global-dsh')
const dsh = process.env.DSH_BIN ?? (globalDsh ? 'dsh' : pinnedDshBin(ROOT))
if (dsh === null) notRun('vendor 钉版 dsh 缺席（vendor/dsh 未初始化）；或用 --global-dsh / DSH_BIN')
if (!globalDsh && !process.env.DSH_BIN) requireVendorArtifacts(ROOT)
const engine = engineIssues(ROOT, dsh, pkg, { cwd: ROOT })
if (engine.length > 0) notRun(engine.join('；'))

const home = cleanHome(ROOT, 'dsh-cold-start')
let web: StartedWeb | null = null
let exitCode = 1
try {
  const init = initWebProfile({ bin: dsh, home, profile: PROFILE, cwd: ROOT })
  if (init.status !== 0) fail(`profile 初始化失败（web 模板）：\n${init.output.split('\n').slice(-12).join('\n')}`)
  const install = installTarball({ bin: dsh, home, profile: PROFILE, tarball, cwd: ROOT })
  if (install.status !== 0) fail(`plugin add 失败：\n${install.output.split('\n').slice(-12).join('\n')}`)
  const installed = join(home, 'profiles', PROFILE, 'node_modules', 'dsh-deep-research-pack')
  if (!existsSync(join(installed, 'presets', 'lead.patch.yml'))) fail(`安装副本缺 presets（${installed}）`)
  const leaks = moduleLeakOf({ home, profile: PROFILE, root: ROOT, names: peerNamesOf(pkg) })
  if (leaks.length > 0) fail(`依赖解析落到仓根 node_modules（不是干净室）：${leaks.join('；')}`)

  // 先收割端口，避免上一轮残留把「起不来」误判成「装坏了」。
  const leftover = await reclaimPort(PORT)
  if (leftover !== null) fail(`端口 ${PORT} 上有残留监听（${leftover}）——先收干净再跑`)
  const boot = await bootOnFreePort<StartedWeb>({
    explicitPort: EXPLICIT_PORT,
    pick: pickFreePort,
    boot: async (port: number): Promise<StartedWeb> =>
      startedWebOf(await startWeb({ bin: dsh, home, profile: PROFILE, port, cwd: ROOT, timeoutMs: 180_000 })),
    onRetry: ({ port, attempt, attempts }) => { console.error(`cold-start.entry: 端口 ${port} 被抢占，重选（${attempt}/${attempts}）`) },
  })
  PORT = boot.port
  web = boot.value
  const url = new URL(web.url)
  const token = url.searchParams.get('token')
  if (token === null) fail(`干净室 web 启动 URL 缺 token（${web.url}）`)
  const cookie = await authenticate(url.origin, token)
  const response = await fetch(url.origin, { headers: { cookie }, signal: AbortSignal.timeout(5000) })
  if (!response.ok) fail(`干净室 web 首页 HTTP ${response.status}`)
  console.log(`cold-start.entry: GREEN（仓外 home + 钉版 DSH ${pkg.engines.dsh} + tarball 安装）`)
  console.log(`  URL=${web.url} profile=${PROFILE}`)
  console.log('  边界：浏览器面归 client-load.entry；团队层/MCP 预置不在本 smoke 内')
  exitCode = 0
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`cold-start.entry: 红 — ${message.split('\n').slice(0, 12).join('\n')}`)
  const startupTail = readLatestStartupLogTail(home)
  if (startupTail !== null) console.error(startupTail)
  exitCode = 1
} finally {
  try { await stopWeb(web?.child) } catch (cleanupErr) { console.error(`cold-start.entry: 停 web 失败 — ${String(cleanupErr)}`) }
  try { await reclaimPort(PORT) } catch (cleanupErr) { console.error(`cold-start.entry: 收割端口失败 — ${String(cleanupErr)}`) }
  try { rmSync(home, { recursive: true, force: true }) } catch (cleanupErr) { console.error(`cold-start.entry: 清理 home 失败 — ${String(cleanupErr)}`) }
}
process.exit(exitCode)
