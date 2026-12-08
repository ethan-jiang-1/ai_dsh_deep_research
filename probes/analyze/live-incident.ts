#!/usr/bin/env node
// 维护面：show（只读活态现场聚合诊断；不判 PASS/FAIL，不修改状态）。规则 = docs/policy.md
// 状态：常驻
// 一句话：一屏聚合通道进程/端口、session.lock 活持锁、dev 黑匣子快照、活跃会话与 web.log 尾部
// 何时跑：浏览器出现瞬时报错/Toast/会话被占用或 run 异常时诊断第一步（默认隔离 runtime/harness-home）
// 档位：keyless（只读隔离运行区与本机 live-api）
// 判据：不适用（show；exit 2 = 参数越界或误指个人 ~/.dsh）
// 不证明：不判定交付质量、不自动停进程或清理任何锁目录
//
// 为什么存在：此前切回 Agent 排查「刚才页面发生了什么」要人手串联 web.log、session-events、
// lsof 与端口检查，且抓不到刚消散的浏览器 Toast/JS 异常。本脚本严格限定在隔离 home/state，
// 绝不读取 ~/.dsh，并统一脱敏全部 token。
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readBlackboxTail } from '../../checks/lib/channel/dev-blackbox.ts'
import type { BlackboxEvent } from '../../checks/lib/channel/dev-blackbox.ts'
import { listTcpListeners, scanLiveSessionLocks } from '../../checks/lib/harness/session-lock-probe.ts'
import { cliArgsOf } from '../../checks/lib/shared/cli-entry.ts'
import { parsePort } from '../../checks/lib/shared/port.ts'
import { findGroup, readSessionEvents, sessionLogsInGroup } from '../../checks/lib/shared/session-log.ts'
import { sessionTitleOf } from '../../checks/lib/shared/run-state.ts'
import type { ActiveSessionEntry, BlackboxSnapshot, LiveIncidentReport, LockOwner, PluginInventorySnapshot, PluginInventorySummary } from '../../checks/lib/analyze/live-incident-core.ts'
import type { SessionLockScanVerdict } from '../../checks/lib/channel/session-lock-scan.ts'
import {
  evaluateControlPlane,
  parseStartupDiagnosticLog,
  parseWebLogSummary,
  renderLiveIncident,
  resolveIncidentScope,
  summarizeActiveSessions,
  summarizeLiveIncident,
  summarizePluginInventory,
} from '../../checks/lib/analyze/live-incident-core.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const argv = process.argv.slice(2)

if (argv.includes('--help')) {
  console.log('用法: node probes/analyze/live-incident.ts [--instance <name>] [--home <dir>] [--state <dir>] [--workspace <dir>] [--port <n>] [--tail 15] [--sessions 3] [--json]')
  process.exit(0)
}

const KNOWN_FLAGS = new Set(['--instance', '--home', '--state', '--workspace', '--port', '--tail', '--sessions', '--json', '--help'])
for (const arg of argv) {
  if (!arg.startsWith('--')) continue
  const name = arg.includes('=') ? arg.slice(0, arg.indexOf('=')) : arg
  if (!KNOWN_FLAGS.has(name)) {
    console.error(`live-incident: 未知参数 ${arg}`)
    process.exit(2)
  }
}

const parsed = cliArgsOf(argv, {
  valueFlags: ['--instance', '--home', '--state', '--workspace', '--port', '--tail', '--sessions'],
})
if (parsed.error !== null) {
  console.error(`live-incident: ${parsed.error}`)
  process.exit(2)
}
if (parsed.positionals.length > 0) {
  console.error(`live-incident: 存在多余位置参数 ${parsed.positionals.join(' ')}`)
  process.exit(2)
}

const instance = parsed.values.get('--instance') ?? null
const scope = resolveIncidentScope({
  root: ROOT,
  argvHome: parsed.values.get('--home'),
  argvState: parsed.values.get('--state'),
  argvWorkspace: parsed.values.get('--workspace'),
  instance,
  env: process.env,
})
const { homeDir, stateDir, workspaceDir, stateScoped, explicitHome } = scope

if (explicitHome && !existsSync(homeDir)) {
  console.error(`live-incident: 指定的 --home 目录不存在（${homeDir}）`)
  process.exit(2)
}

/**
 * @param {string} flagName
 * @param {string} rawValue
 * @param {number} max
 */
const parsePositiveInt = (flagName: string, rawValue: string, max: number): number => {
  const n = Number(rawValue)
  if (!/^\d+$/.test(rawValue) || !Number.isInteger(n) || n < 1 || n > max) {
    console.error(`live-incident: ${flagName} 参数非法（${rawValue}），须为 1..${max} 整数`)
    process.exit(2)
  }
  return n
}

const rawTail = parsed.values.get('--tail')
const tail = rawTail !== undefined ? parsePositiveInt('--tail', rawTail, 1000) : 15
const rawSessions = parsed.values.get('--sessions')
const maxSessions = rawSessions !== undefined ? parsePositiveInt('--sessions', rawSessions, 100) : 3
const jsonMode = argv.includes('--json')

const canonical = (p: string): string => {
  try { return realpathSync(p) } catch { return resolve(p) }
}
const personalHome = canonical(join(homedir(), '.dsh'))
const canonicalHome = canonical(homeDir)
if (canonicalHome === personalHome || canonicalHome.startsWith(`${personalHome}${sep}`)) {
  console.error(`live-incident: 拒绝读取个人目录 ${personalHome}（必须使用隔离 home）`)
  process.exit(2)
}

// 保留本地版（不迁 canonical `recordOf`）：本版把数组也当记录（canonical `isRecord` 排除数组），数组分支不同。
/** JSON 载荷的对象视图（控制面响应不可信，收窄只此一处）。 */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null

/** 锁 owner 元数据（不可信 JSON：非对象 → malformed；pid/at 逐字段验形）。 */
const lockOwnerOf = (value: unknown): LockOwner => {
  const record = asRecord(value)
  if (record === null) return { malformed: true }
  return {
    ...(typeof record.pid === 'number' ? { pid: record.pid } : {}),
    ...(typeof record.at === 'string' ? { at: record.at } : {}),
  }
}

const readLockInfo = (lockDir: string): { exists: boolean, path: string, owners: LockOwner[] } => {
  if (!existsSync(lockDir)) return { exists: false, path: lockDir, owners: [] }
  const owners: LockOwner[] = []
  try {
    for (const ent of readdirSync(lockDir)) {
      if (!ent.startsWith('owner-') || !ent.endsWith('.json')) continue
      try {
        const parsedOwner: unknown = JSON.parse(readFileSync(join(lockDir, ent), 'utf8'))
        owners.push(lockOwnerOf(parsedOwner))
      } catch {
        owners.push({ malformed: true })
      }
    }
  } catch { /* ignore unreadable lock dir */ }
  return { exists: true, path: lockDir, owners }
}

/** spawn/信号失败里的 errno code（非对象/缺 code → null）。 */
const errnoCodeOf = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null
  return typeof error.code === 'string' ? error.code : null
}

const pidAlive = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (err) { return errnoCodeOf(err) === 'EPERM' }
}

const driverPidPath = stateDir !== null ? join(stateDir, 'run-driver.pid') : null
const driverPid = driverPidPath !== null && existsSync(driverPidPath)
  ? (() => { const n = Number(readFileSync(driverPidPath, 'utf8').trim()); return Number.isInteger(n) && n > 0 ? n : null })()
  : null
const driverAlive = driverPid !== null && pidAlive(driverPid)

const webLogPath = stateDir !== null ? join(stateDir, 'web.log') : null
const webLogRaw = webLogPath !== null && existsSync(webLogPath) ? readFileSync(webLogPath, 'utf8') : ''
const webLog = parseWebLogSummary(webLogRaw, { tailLines: tail })

const portArg = parsed.values.get('--port')
// 指定 --instance 时优先相信实例自身 web.log 的端口，避免外层导出的 DSH_RUN_PORT 覆盖实例。
const rawExpectedPort = portArg ?? (instance || !stateScoped ? null : (process.env.DSH_RUN_PORT ?? null))
let expectedPort = webLog.port
if (rawExpectedPort !== null) {
  const checkedPort = parsePort(rawExpectedPort)
  if (!checkedPort.ok) {
    console.error(`live-incident: --port 参数非法（${checkedPort.error}）`)
    process.exit(2)
  }
  expectedPort = checkedPort.port
}

const stateLock = stateDir !== null
  ? readLockInfo(join(stateDir, 'channel-start.lock'))
  : { exists: false, path: '', owners: [] }
const homeLock = readLockInfo(join(homeDir, 'channel-start.lock'))
const stateLockAlive = stateLock.owners.some(o => typeof o.pid === 'number' && pidAlive(o.pid))
const tcp = listTcpListeners()
const controlPlane = stateScoped
  ? evaluateControlPlane({
    expectedPort,
    driverPid,
    driverAlive,
    stateLock,
    homeLock,
    stateLockAlive,
    listenersOk: tcp.ok,
    listenersReason: tcp.reason,
    listeners: tcp.listeners,
    bannerPort: webLog.port,
    homeLockSameAsState: stateDir !== null && canonical(homeDir) === canonical(stateDir),
  })
  : null

const sessionLocksRaw = scanLiveSessionLocks(homeDir, {
  ignorePids: [process.pid],
  portsByPid: tcp.ok ? tcp.byPid : null,
})
// 扫描器的 status 闭集收窄（未知值按 unverified——fail-closed，不静默当 clear）。
const sessionLocks: SessionLockScanVerdict = {
  ...sessionLocksRaw,
  status: sessionLocksRaw.status === 'clear' || sessionLocksRaw.status === 'conflict' || sessionLocksRaw.status === 'unverified'
    ? sessionLocksRaw.status
    : 'unverified',
}

/** 一次 live 控制面采集（黑匣子快照 + 插件清单；各自不可得 = null）。 */
interface LiveApiSnapshot {
  blackbox: BlackboxSnapshot | null
  pluginInventory: PluginInventorySummary | null
}

/** `pluginInventory/list` 的 `result.value` → 快照入参（非对象 → undefined）。 */
const inventorySnapshotOf = (value: unknown): PluginInventorySnapshot | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined

/** 黑匣子事件一条（控制面响应不可信：对象即按事件收，非对象项在消费面丢弃）。 */
const isBlackboxEvent = (value: unknown): value is BlackboxEvent =>
  value !== null && typeof value === 'object'

/** 黑匣子事件表（不把 any 漏进消费面）。 */
const blackboxEventsOf = (value: unknown): BlackboxEvent[] => {
  const items: readonly unknown[] = Array.isArray(value) ? value : []
  const events: BlackboxEvent[] = []
  for (const item of items) if (isBlackboxEvent(item)) events.push(item)
  return events
}

/** `snapshot` 响应 → 黑匣子快照（形状不符 → null，不猜）。 */
function blackboxSnapshotOf(body: unknown): BlackboxSnapshot | null {
  const record = asRecord(body)
  if (record?.ok !== true || !Array.isArray(record.events)) return null
  return {
    source: 'live-api',
    ...(typeof record.totalRecorded === 'number' ? { totalRecorded: record.totalRecorded } : {}),
    ...(typeof record.writeErrors === 'number' ? { writeErrors: record.writeErrors } : {}),
    events: blackboxEventsOf(record.events),
  }
}

/**
 * 复用单次 launch token Cookie 交换同时采集黑匣子快照与 `pluginInventory/list`（最多等待 2000ms）。
 */
async function fetchLiveApi(port: number | null, token: string | null, limit: number): Promise<LiveApiSnapshot | null> {
  if (!port || !token) return null
  const base = `http://127.0.0.1:${port}`
  const ac = new AbortController()
  const timer = setTimeout(() => { ac.abort() }, 2000)
  try {
    const authRes = await fetch(`${base}/?token=${encodeURIComponent(token)}`, { redirect: 'manual', signal: ac.signal })
    const cookies = [...authRes.headers.getSetCookie()]
    await authRes.body?.cancel().catch(() => {})
    if (cookies.length === 0) return null
    const cookie = cookies.map(c => c.split(';')[0]).join('; ')

    const [snapRes, invRes] = await Promise.allSettled([
      fetch(`${base}/api/dev-diag/snapshot?limit=${limit}`, { headers: { cookie }, signal: ac.signal }),
      fetch(`${base}/api/pluginInventory/list`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ type: 'client-request', rpcId: 'live-inc-inv-1', method: 'pluginInventory/list', payload: { args: {} } }),
        signal: ac.signal,
      }),
    ])

    let blackbox: BlackboxSnapshot | null = null
    if (snapRes.status === 'fulfilled') {
      const res = snapRes.value
      if (res.ok) {
        blackbox = blackboxSnapshotOf(await res.json().catch(() => null))
      } else {
        await res.body?.cancel().catch(() => {})
      }
    }

    let pluginInventory: PluginInventorySummary | null = null
    if (invRes.status === 'fulfilled') {
      const res = invRes.value
      if (res.ok) {
        const body = asRecord(await res.json().catch(() => null))
        const result = asRecord(body?.result)
        const snapshot = inventorySnapshotOf(result?.value)
        if (result?.ok === true) pluginInventory = summarizePluginInventory(snapshot)
      } else {
        await res.body?.cancel().catch(() => {})
      }
    }

    return { blackbox, pluginInventory }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// 仅当目标端口与 web.log 横幅端口一致时才交换 launch token，绝不向其它本地进程发送该 token。
const liveApi = stateScoped && controlPlane !== null && controlPlane.effectivePort !== null && controlPlane.effectivePort === webLog.port
  ? await fetchLiveApi(controlPlane.effectivePort, webLog.token, tail)
  : null
const liveSnap = liveApi?.blackbox ?? null
const pluginInventory = liveApi?.pluginInventory ?? summarizePluginInventory({
  source: 'unavailable',
  note: stateScoped ? 'live 控制面不可达或离线' : '仅指定了 --home，未挂载 live 控制面',
})

const blackbox: BlackboxSnapshot = !stateScoped
  ? { source: 'not-scoped', events: [], note: '仅指定了 --home，未指定 --state（已隔离跳过默认黑匣子）' }
  : (liveSnap ?? (() => {
    const disk = readBlackboxTail(join(stateDir ?? '', 'dev-blackbox.jsonl'), { limit: tail })
    return disk.exists
      ? { source: 'disk-fallback', parseErrors: disk.parseErrors, events: disk.events }
      : { source: 'absent', events: [], note: 'live snapshot 不可达且 dev-blackbox.jsonl 不存在' }
  })())

const sessionsRoot = join(homeDir, 'sessions')
const recentRaw: ActiveSessionEntry[] = []
if (existsSync(sessionsRoot)) {
  const groups = readdirSync(sessionsRoot, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)
  const preferred = findGroup(sessionsRoot, 'research-workspace')
  const orderedGroups = preferred ? [preferred, ...groups.filter(g => g !== preferred)] : groups
  const allLogs = orderedGroups.flatMap(g => sessionLogsInGroup(join(sessionsRoot, g)).map(l => ({ ...l, group: g })))
  allLogs.sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (const item of allLogs.slice(0, maxSessions)) {
    const decoded = readSessionEvents(item.logPath)
    recentRaw.push({
      sessionId: item.sessionId,
      group: item.group,
      mtimeMs: item.mtimeMs,
      readable: decoded.readable,
      title: decoded.readable ? sessionTitleOf(decoded.events) : '',
      events: decoded.events,
    })
  }
}

const workspaceSlugSet = new Set<string>()
if (existsSync(workspaceDir)) {
  for (const ent of readdirSync(workspaceDir, { withFileTypes: true })) {
    if (ent.isDirectory() && ent.name.startsWith('drt_')) workspaceSlugSet.add(ent.name)
  }
}
const sessions = summarizeActiveSessions(recentRaw, { workspaceSlugSet })

const publicWebLog = {
  exists: webLog.exists,
  port: webLog.port,
  redactedUrl: webLog.redactedUrl,
  isolationAnnounced: webLog.isolationAnnounced,
  warnErrorLines: webLog.warnErrorLines,
  tail: webLog.tail,
}

const startupLogsDir = join(homeDir, 'logs')
let startupDiagnostic = parseStartupDiagnosticLog('')
if (existsSync(startupLogsDir)) {
  const candidates = readdirSync(startupLogsDir)
    .filter(name => /^startup-.*\.log$/.test(name))
    .map((name) => {
      const fullPath = join(startupLogsDir, name)
      try { return { name, fullPath, mtimeMs: statSync(fullPath).mtimeMs } } catch { return null }
    })
    .filter(entry => entry !== null)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  const newestStartup = candidates[0]
  if (newestStartup !== undefined) {
    try {
      startupDiagnostic = parseStartupDiagnosticLog(readFileSync(newestStartup.fullPath, 'utf8'), newestStartup.name)
    } catch { /* unreadable startup log treated as absent */ }
  }
}

const reportBase: LiveIncidentReport = {
  generatedAt: new Date().toISOString(),
  homeDir,
  stateDir,
  workspaceDir,
  stateScoped,
  controlPlane,
  driverPid,
  driverAlive,
  stateLock,
  homeLock,
  sessionLocks,
  blackbox,
  sessions,
  webLog: publicWebLog,
  startupDiagnostic,
  pluginInventory,
}
const report = {
  ...reportBase,
  summary: summarizeLiveIncident(reportBase),
}

if (jsonMode) {
  console.log(JSON.stringify(report, null, 2))
} else {
  process.stdout.write(renderLiveIncident(report))
}
