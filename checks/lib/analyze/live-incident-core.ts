// live-incident-core.ts — 单命令活态现场聚合、控制面诊断与脱敏报告渲染纯核（keyless；零子进程/网络）。
//
// 为什么存在：切回 Agent 问「刚才页面发生了什么」时，此前需要人手串联 web.log、
// session-events、lsof 与端口检查。本核把 5 路只读观测收敛为单份一屏报告（同时输出
// 脱敏摘要，绝不把 web.log 启动横幅 token 泄漏给 stdout 或 --json）。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { BlackboxEvent } from '../channel/dev-blackbox.ts'
import { redactBlackboxText } from '../channel/dev-blackbox.ts'
import type { SessionLockScanVerdict, TcpListener } from '../channel/session-lock-scan.ts'
import { formatEventLine, readableTitle, stuckOf, tailEvents } from './session-events-core.ts'

/** 控制面锁 owner 元数据（pid/at 可缺失；malformed = 解析不出）。 */
export interface LockOwner {
  pid?: number | undefined
  at?: string | undefined
  malformed?: boolean | undefined
}

/** 一路控制面锁的读取结果。 */
export interface LockSnapshot {
  exists: boolean
  owners: LockOwner[]
}

/** `evaluateControlPlane` 结论。 */
export interface ControlPlaneVerdict {
  effectivePort: number | null
  portListeners: TcpListener[]
  anomalies: string[]
  healthy: boolean
}

/** web.log 解析结果（`token` 只给 cookie 交换用，展示字段全脱敏）。 */
export interface WebLogSummary {
  exists: boolean
  port: number | null
  token: string | null
  redactedUrl: string | null
  isolationAnnounced: boolean
  tail: string[]
  warnErrorLines: string[]
}

/** startup-diagnostics 里未激活的一条插件。 */
export interface StartupInactivePlugin {
  id: string
  module: string
  state: string
  missing: string[]
}

/** startup-diagnostics 里缺失服务归因的一条。 */
export interface StartupMissingService {
  consumer: string
  service: string
  visibility: string
}

/** `parseStartupDiagnosticLog` 结论。 */
export interface StartupDiagnosticSummary {
  exists: boolean
  fileName: string | null
  timestamp: string | null
  dshVersion: string | null
  profile: string | null
  errorSummary: string | null
  inactivePlugins: StartupInactivePlugin[]
  missingServices: StartupMissingService[]
  excerpt: string[]
}

/** 黑匣子快照（live-api / disk-fallback / absent / not-scoped 四路）。 */
export interface BlackboxSnapshot {
  source: 'live-api' | 'disk-fallback' | 'absent' | 'not-scoped'
  note?: string | undefined
  totalRecorded?: number | undefined
  writeErrors?: number | undefined
  parseErrors?: number | undefined
  events: BlackboxEvent[]
}

/** 活态插件清单里未被启用的一条。 */
export interface InactivePluginEntry {
  entryId: string
  moduleName: string
  fiberPhase: string | null
  diagnostic: string | null
}

/** 破损 preset 一条。 */
export interface BrokenPreset {
  id: string
  broken: string
}

/** 插件元数据错误一条。 */
export interface MetaError {
  moduleName: string
  error: string
}

/** `summarizePluginInventory` 结论（unavailable / live-api 两态）。 */
export interface PluginInventorySummary {
  source: 'unavailable' | 'live-api'
  note: string | null
  totalEntries: number
  inactiveEntries: InactivePluginEntry[]
  brokenPresets: BrokenPreset[]
  metaErrors: MetaError[]
}

/** `pluginInventory/list` 快照（不可信输入：字段全可选）。 */
export interface PluginInventorySnapshot {
  source?: string | undefined
  note?: string | undefined
  entries?: Array<{
    enabled?: boolean | undefined
    fiberPhase?: string | null | undefined
    entryId?: string | undefined
    moduleName?: string | undefined
    diagnostic?: unknown
    meta?: { error?: unknown } | undefined
  }> | undefined
  agentPresets?: Array<{ id?: string | undefined; broken?: string | undefined }> | undefined
}

/** 已解码会话列表的一项（events 缺失/不可读 = 尾部摘要退化为一句说明）。 */
export interface ActiveSessionEntry {
  sessionId: string
  group: string
  mtimeMs: number
  readable: boolean
  title?: string | null | undefined
  events?: unknown[] | undefined
}

/** `summarizeActiveSessions` 的选项。 */
export interface ActiveSessionOptions {
  workspaceSlugSet?: ReadonlySet<string> | undefined
  now?: number | undefined
  eventTail?: number | undefined
}

/** 单个会话的尾部摘要。 */
export interface ActiveSessionSummary {
  sessionId: string
  group: string
  mtimeIso: string
  readable: boolean
  title: string
  slug: string | null
  phase: string | null
  stuck: ReturnType<typeof stuckOf> | null
  tailLines: string[]
}

/** 一屏活态现场报告（probes/analyze/live-incident.ts 组装；renderLiveIncident 消费）。 */
export interface LiveIncidentReport {
  generatedAt: string
  homeDir: string
  stateDir: string | null
  workspaceDir: string
  stateScoped: boolean
  controlPlane: ControlPlaneVerdict | null
  driverPid: number | null
  driverAlive: boolean
  stateLock: LockSnapshot
  homeLock: LockSnapshot
  sessionLocks: SessionLockScanVerdict
  blackbox: BlackboxSnapshot
  sessions: ActiveSessionSummary[]
  webLog: Omit<WebLogSummary, 'token'>
  startupDiagnostic: StartupDiagnosticSummary
  pluginInventory: PluginInventorySummary
}

/** `summarizeLiveIncident` 的输入（报告子集即可；缺项按良性处理）。 */
export interface LiveIncidentReportLike {
  stateScoped?: boolean | undefined
  controlPlane?: { healthy?: boolean | undefined; anomalies?: string[] | undefined } | null | undefined
  sessionLocks?: { status?: string | undefined; holders?: unknown[] | undefined } | null | undefined
  blackbox?: { events?: Array<{ level?: string | undefined }> | undefined } | null | undefined
  sessions?: Array<{ stuck?: { stuck?: boolean | undefined } | null | undefined }> | null | undefined
  startupDiagnostic?: {
    exists?: boolean | undefined
    inactivePlugins?: unknown[] | undefined
    missingServices?: unknown[] | undefined
  } | null | undefined
  pluginInventory?: {
    source?: string | undefined
    inactiveEntries?: unknown[] | undefined
    brokenPresets?: unknown[] | undefined
  } | null | undefined
}

/** 正则捕获组（命中时恒在；此处为空串兜底只为 noUncheckedIndexedAccess 收窄）。 */
const capture = (match: RegExpExecArray | RegExpMatchArray, index: number): string => match[index] ?? ''

/** unknown → 文本：字符串原样，其余走 JSON 序列化（不做 `[object Object]` 隐式转换）。
 *  保留本件实现（不复用 canonical `textOf`）：`null` 这里序列化成 `"null"`、不可序列化形态直接抛；
 *  canonical 对这两类分别退空串与吞掉，降级方向不同。 */
const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) || '')

/** `resolveIncidentScope` 的输入：显式覆盖项 + 进程 env 注入（env 只读不写）。 */
interface IncidentScopeInput {
  root: string
  argvHome?: string | undefined
  argvState?: string | undefined
  argvWorkspace?: string | undefined
  instance?: string | null | undefined
  env?: Record<string, string | undefined>
}

/**
 * 解析 live-incident 的 home / state / workspace 作用域（S2 跨 --home 隔离）：
 * 当调用方显式指定 `--home` 但未指定 `--state` 且非 `--instance` 时，
 * 不再回退读取无关的 `runtime/smoke-workspace` 控制面锁/黑匣子/web.log（避免幽灵 PID 串台）。
 */
export function resolveIncidentScope({
  root,
  argvHome,
  argvState,
  argvWorkspace,
  instance = null,
  env = {},
}: IncidentScopeInput) {
  const defaultHome = instance
    ? join(root, 'runtime', 'instances', instance, 'home')
    : (env.DSH_HOME || env.DSH_DEV_HOME || join(root, 'runtime', 'harness-home'))
  const defaultState = instance
    ? join(root, 'runtime', 'instances', instance, 'state')
    : (env.DSH_RUN_STATE_DIR || join(root, 'runtime', 'smoke-workspace'))
  const defaultWorkspace = instance
    ? join(root, 'runtime', 'instances', instance, 'workspace')
    : (env.DSH_RUN_WORKSPACE || env.DEEP_RESEARCH_WORKSPACE || join(root, 'research-workspace'))

  const explicitHome = typeof argvHome === 'string' && argvHome.trim() !== ''
  const explicitState = typeof argvState === 'string' && argvState.trim() !== ''
  const stateScoped = !explicitHome || explicitState || Boolean(instance)

  return {
    homeDir: resolve(explicitHome ? argvHome : defaultHome),
    stateDir: stateScoped ? resolve(explicitState ? argvState : defaultState) : null,
    workspaceDir: resolve(argvWorkspace ?? defaultWorkspace),
    stateScoped,
    explicitHome,
  }
}

/**
 * 确定性汇总单次活态现场快照的顶层健康摘要（供脚本/探针直读，不破坏既有报告字段）。
 * @param {{
 *   stateScoped?: boolean,
 *   controlPlane?: { healthy: boolean, anomalies?: string[], [key: string]: any } | null,
 *   sessionLocks?: { status?: string, holders?: unknown[], [key: string]: any },
 *   blackbox?: { events?: Array<{ level?: string, kind?: string, [key: string]: any }>, [key: string]: any },
 *   sessions?: Array<{ stuck?: { stuck?: boolean, [key: string]: any } | null, [key: string]: any }>,
 *   startupDiagnostic?: { exists?: boolean, inactivePlugins?: unknown[], missingServices?: unknown[], [key: string]: any } | null,
 *   pluginInventory?: { source?: string, inactiveEntries?: unknown[], brokenPresets?: unknown[], [key: string]: any } | null,
 *   [key: string]: any,
 * }} report
 */
export function summarizeLiveIncident(report: LiveIncidentReportLike) {
  const stateScoped = report.stateScoped !== false
  const controlPlaneHealthy = stateScoped && report.controlPlane !== null && report.controlPlane !== undefined
    ? Boolean(report.controlPlane.healthy)
    : null
  const startupDiagnosticPresent = Boolean(report.startupDiagnostic?.exists)
  const inactivePluginCount = Array.isArray(report.startupDiagnostic?.inactivePlugins)
    ? report.startupDiagnostic.inactivePlugins.length
    : 0
  const missingServiceCount = Array.isArray(report.startupDiagnostic?.missingServices)
    ? report.startupDiagnostic.missingServices.length
    : 0
  const reportEvents = report.blackbox?.events
  const blackboxEvents: Array<{ level?: string | undefined }> = Array.isArray(reportEvents) ? reportEvents : []
  const blackboxErrorCount = blackboxEvents.filter(ev => ev.level === 'error').length
  const reportSessions = report.sessions
  const sessions: Array<{ stuck?: { stuck?: boolean | undefined } | null | undefined }> = Array.isArray(reportSessions) ? reportSessions : []
  const stuckSessionCount = sessions.filter(s => s.stuck?.stuck === true).length
  const sessionLockHolderCount = Array.isArray(report.sessionLocks?.holders)
    ? report.sessionLocks.holders.length
    : 0
  const invLive = report.pluginInventory?.source === 'live-api'
  const liveInactivePluginCount = invLive && Array.isArray(report.pluginInventory?.inactiveEntries)
    ? report.pluginInventory.inactiveEntries.length
    : 0
  const brokenPresetCount = invLive && Array.isArray(report.pluginInventory?.brokenPresets)
    ? report.pluginInventory.brokenPresets.length
    : 0

  const issues: string[] = []
  if (controlPlaneHealthy === false) {
    issues.push(`controlPlane:${(report.controlPlane?.anomalies ?? []).join('; ') || 'unhealthy'}`)
  }
  if (startupDiagnosticPresent) issues.push(`startupDiagnostic:present(inactive=${inactivePluginCount},missingServices=${missingServiceCount})`)
  if (blackboxErrorCount > 0) issues.push(`blackboxErrors:${blackboxErrorCount}`)
  if (stuckSessionCount > 0) issues.push(`stuckSessions:${stuckSessionCount}`)
  if (report.sessionLocks?.status === 'conflict') issues.push(`sessionLocks:conflict(${sessionLockHolderCount})`)
  if (liveInactivePluginCount > 0) issues.push(`pluginInventory:inactive(${liveInactivePluginCount})`)
  if (brokenPresetCount > 0) issues.push(`pluginInventory:brokenPresets(${brokenPresetCount})`)

  return {
    healthy: issues.length === 0,
    stateScoped,
    controlPlaneHealthy,
    startupDiagnosticPresent,
    inactivePluginCount,
    missingServiceCount,
    blackboxErrorCount,
    stuckSessionCount,
    sessionLockHolderCount,
    liveInactivePluginCount,
    brokenPresetCount,
    issues,
  }
}

const BANNER_RE = /dsh web:\s*(https?:\/\/\S+)/g
const SLUG_RE = /\bdrt_([A-Za-z0-9._-]+)/g

/**
 * 解析 `web.log`：提取最后一条启动横幅（内部换 cookie 用 token 单独返回，展示字段全脱敏）、
 * socket 隔离标记与尾部日志。
 */
export function parseWebLogSummary(text: string, { tailLines = 20 }: { tailLines?: number } = {}): WebLogSummary {
  const raw = text
  if (raw === '') {
    return {
      exists: false,
      port: /** @type {number | null} */ (null),
      token: /** @type {string | null} */ (null),
      redactedUrl: /** @type {string | null} */ (null),
      isolationAnnounced: false,
      tail: /** @type {string[]} */ ([]),
      warnErrorLines: /** @type {string[]} */ ([]),
    }
  }
  let latestUrl = /** @type {URL | null} */ (null)
  for (const match of raw.matchAll(BANNER_RE)) {
    try {
      const candidate = new URL(capture(match, 1))
      if (candidate.searchParams.has('token')) latestUrl = candidate
    } catch { /* ignore malformed banner */ }
  }
  const port = latestUrl && latestUrl.port ? Number(latestUrl.port) : null
  const token = latestUrl ? latestUrl.searchParams.get('token') : null
  const redactedUrl = latestUrl
    ? `${latestUrl.protocol}//${latestUrl.host}${latestUrl.pathname}?token=[REDACTED]`
    : null

  const lines = raw.split(/\r?\n/).filter(l => l !== '')
  const tail = lines.slice(-tailLines).map(l => redactBlackboxText(l, 400))
  const warnErrorLines = lines
    .filter(l => /\b(?:error|warn|EADDRINUSE|EPERM|Unhandled|fatal)\b/i.test(l))
    .slice(-10)
    .map(l => redactBlackboxText(l, 400))

  return {
    exists: true,
    port: port !== null && Number.isInteger(port) ? port : null,
    token,
    redactedUrl,
    isolationAnnounced: /llm-socket-isolation/.test(raw),
    tail,
    warnErrorLines,
  }
}

/**
 * 解析 DSH 0.2.2 自动落盘的 `$DSH_HOME/logs/startup-*.log` 启动崩溃诊断日志（统一脱敏）。
 * 源格式正本 = `vendor/dsh/apps/cli/src/startup-diagnostics.ts`（`util.inspect` 序列化对象）。
 */
export function parseStartupDiagnosticLog(text: string, fileName = ''): StartupDiagnosticSummary {
  const raw = text
  if (raw.trim() === '') {
    return {
      exists: false,
      fileName: fileName || null,
      timestamp: /** @type {string | null} */ (null),
      dshVersion: /** @type {string | null} */ (null),
      profile: /** @type {string | null} */ (null),
      errorSummary: /** @type {string | null} */ (null),
      inactivePlugins: /** @type {Array<{ id: string, module: string, state: string, missing: string[] }>} */ ([]),
      missingServices: /** @type {Array<{ consumer: string, service: string, visibility: string }>} */ ([]),
      excerpt: /** @type {string[]} */ ([]),
    }
  }
  const pickField = (name: string): string | null => {
    const m = raw.match(new RegExp(`${name}:\\s*'([^'\\n]+)'`))
    return m ? redactBlackboxText(capture(m, 1), 160) : null
  }
  const timestamp = pickField('timestamp')
  const dshVersion = pickField('dshVersion')
  const profile = pickField('profile')
  const errMatch = raw.match(/\[message\]:\s*'([^'\n]+)'/) ?? raw.match(/message:\s*'([^'\n]+)'/)
  const errorSummary = errMatch ? redactBlackboxText(capture(errMatch, 1), 300) : null

  const inactivePlugins: StartupInactivePlugin[] = []
  const pluginRe = /\{\s*id:\s*'([^']+)'\s*,\s*module:\s*'([^']+)'[\s\S]*?state:\s*'(pending|failed|disposed|loading|unloading)'[\s\S]*?missing:\s*\[([^\]]*)\]\s*\}/g
  for (const m of raw.matchAll(pluginRe)) {
    if (inactivePlugins.length >= 12) break
    const missing = [...capture(m, 4).matchAll(/'([^']+)'/g)].map(x => capture(x, 1))
    inactivePlugins.push({
      id: redactBlackboxText(capture(m, 1), 120),
      module: redactBlackboxText(capture(m, 2), 160),
      state: capture(m, 3),
      missing,
    })
  }

  const missingServices: StartupMissingService[] = []
  const serviceRe = /consumer:\s*'([^']+)'\s*,\s*service:\s*'([^']+)'[\s\S]*?providers:\s*\[([^\]]*)\]/g
  for (const m of raw.matchAll(serviceRe)) {
    if (missingServices.length >= 12) break
    const providers = capture(m, 3)
    const vis = providers.includes('other-scope')
      ? 'other-scope'
      : (providers.includes('same-scope') ? 'same-scope' : 'none')
    missingServices.push({
      consumer: redactBlackboxText(capture(m, 1), 120),
      service: redactBlackboxText(capture(m, 2), 120),
      visibility: vis,
    })
  }

  const excerpt = raw
    .split(/\r?\n/)
    .filter(l => l.trim() !== '' && !l.startsWith('WARNING:'))
    .slice(0, 12)
    .map(l => redactBlackboxText(l, 240))

  return {
    exists: true,
    fileName: fileName || null,
    timestamp,
    dshVersion,
    profile,
    errorSummary,
    inactivePlugins,
    missingServices,
    excerpt,
  }
}

/**
 * 综合 `run-driver.pid`、`channel-start.lock`、`web.log` 与 `lsof` 实际 TCP LISTEN 对照出控制面真态与幽灵进程。
 * @param {{
 *   expectedPort: number | null,
 *   driverPid: number | null,
 *   driverAlive: boolean,
 *   stateLock: { exists: boolean, owners: Array<{ pid?: number, at?: string, malformed?: boolean }> },
 *   homeLock: { exists: boolean, owners: Array<{ pid?: number, at?: string, malformed?: boolean }> },
 *   stateLockAlive?: boolean,
 *   listenersOk: boolean,
 *   listenersReason?: string | null,
 *   listeners: Array<{ pid: number, command: string, port: number, address: string }>,
 *   bannerPort: number | null,
 *   homeLockSameAsState?: boolean,
 * }} input
 */
export function evaluateControlPlane({
  expectedPort,
  driverPid,
  driverAlive,
  stateLock,
  homeLock,
  stateLockAlive = false,
  listenersOk,
  listenersReason = null,
  listeners,
  bannerPort,
  homeLockSameAsState = false,
}: {
  expectedPort: number | null
  driverPid: number | null
  driverAlive: boolean
  stateLock: LockSnapshot
  homeLock: LockSnapshot
  stateLockAlive?: boolean | undefined
  listenersOk: boolean
  listenersReason?: string | null | undefined
  listeners: TcpListener[]
  bannerPort: number | null
  homeLockSameAsState?: boolean | undefined
}): ControlPlaneVerdict {
  const effectivePort = expectedPort ?? bannerPort
  const portListeners = effectivePort !== null
    ? listeners.filter(l => l.port === effectivePort)
    : []
  const ownerAlive = driverAlive || stateLockAlive

  const anomalies: string[] = []
  if (driverPid !== null && !driverAlive) {
    anomalies.push(`run-driver.pid=${driverPid} 已不存在（疑似僵死控制面残留）`)
  }
  if (!stateLock.exists && portListeners.length > 0) {
    anomalies.push(`端口 ${String(effectivePort)} 存在监听进程（pid=${portListeners.map(l => l.pid).join(',')}），但 state channel-start.lock 缺席（脱离 supervisor 管理的幽灵监听）`)
  }
  if (stateLock.exists && portListeners.length > 0 && !ownerAlive) {
    anomalies.push(`state channel-start.lock 存在，但控制面持锁进程（${stateLock.owners.map(o => `pid=${o.pid ?? '?'}`).join(',') || '无有效 PID'}）已不存在`)
  }
  if (stateLock.exists && portListeners.length === 0 && !ownerAlive) {
    anomalies.push('state channel-start.lock 存在，但无存活控制面 PID 且目标端口未见监听（疑似崩溃遗留启动锁）')
  }
  if (stateLock.owners.some(o => o.malformed)) {
    anomalies.push('state channel-start.lock 含损坏 owner 元数据')
  }
  if (!homeLockSameAsState && homeLock.owners.some(o => o.malformed)) {
    anomalies.push('home channel-start.lock 含损坏 owner 元数据')
  }
  if (!listenersOk) {
    anomalies.push(`TCP 监听探测降级（${listenersReason ?? 'lsof 不可用'}）`)
  }

  return {
    effectivePort,
    portListeners,
    anomalies,
    healthy: anomalies.length === 0,
  }
}

/**
 * 从已解码会话列表提取尾部摘要并尽量关联工作区 `drt_<slug>`。
 * @param {Array<{
 *   sessionId: string,
 *   group: string,
 *   mtimeMs: number,
 *   readable: boolean,
 *   title?: string | null,
 *   events?: any[],
 * }>} sessionEntries
 */
export function summarizeActiveSessions(sessionEntries: ActiveSessionEntry[], {
  workspaceSlugSet = new Set<string>(),
  now = Date.now(),
  eventTail = 4,
}: ActiveSessionOptions = {}): ActiveSessionSummary[] {
  return sessionEntries.map((entry): ActiveSessionSummary => {
    const events = entry.events
    if (!entry.readable || !Array.isArray(events)) {
      return {
        sessionId: entry.sessionId,
        group: entry.group,
        mtimeIso: new Date(entry.mtimeMs).toISOString(),
        readable: false,
        title: redactBlackboxText(readableTitle(entry.title ?? ''), 200),
        slug: null,
        phase: null,
        stuck: null,
        tailLines: ['（日志不可读或帧损坏）'],
      }
    }
    let slug: string | null = null
    let hasDelivered = false
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const ev = events[i]
      if (isPresentedEvent(ev)) hasDelivered = true
      if (slug === null) {
        const serialized = JSON.stringify(ev ?? '')
        for (const m of serialized.matchAll(SLUG_RE)) {
          const cand = `drt_${capture(m, 1)}`
          if (workspaceSlugSet.size === 0 || workspaceSlugSet.has(cand)) {
            slug = cand
            break
          }
        }
      }
    }
    const stuck = stuckOf(events, now)
    const phase = hasDelivered ? 'delivered' : stuck.reason
    const tailLines = tailEvents(events, eventTail).map(ev => redactBlackboxText(formatEventLine(ev), 220))
    return {
      sessionId: entry.sessionId,
      group: entry.group,
      mtimeIso: new Date(entry.mtimeMs).toISOString(),
      readable: true,
      title: redactBlackboxText(readableTitle(entry.title ?? ''), 200),
      slug,
      phase,
      stuck,
      tailLines,
    }
  })
}

/**
 * 归纳 DSH `pluginInventory/list` 运行态快照（未启用行不误报；故障诊断与报错全脱敏）。
 * @param raw 快照原文（不可达时 `source === 'unavailable'`）。
 * @param opts.note 回退说明（原文无 note 时使用）。
 */
export function summarizePluginInventory(
  raw: PluginInventorySnapshot | null | undefined,
  opts: { note?: string | undefined } = {},
): PluginInventorySummary {
  if (!raw || raw.source === 'unavailable' || !Array.isArray(raw.entries)) {
    return {
      source: /** @type {const} */ ('unavailable'),
      note: redactBlackboxText(raw?.note ?? opts.note ?? 'pluginInventory/list 不可达', 160),
      totalEntries: 0,
      inactiveEntries: [],
      brokenPresets: [],
      metaErrors: [],
    }
  }
  const entries = raw.entries
  const inactiveEntries = entries
    .filter(e => e.enabled === true && e.fiberPhase !== 'active')
    .map(e => ({
      entryId: e.entryId ?? '',
      moduleName: e.moduleName ?? '',
      fiberPhase: e.fiberPhase ?? null,
      diagnostic: e.diagnostic ? redactBlackboxText(textOf(e.diagnostic), 200) : null,
    }))
  const presets: Array<{ id?: string | undefined; broken?: string | undefined }> = Array.isArray(raw.agentPresets) ? raw.agentPresets : []
  const brokenPresets = presets
    .filter(isBrokenPreset)
    .map(p => ({ id: p.id ?? '', broken: redactBlackboxText(p.broken, 200) }))
  const metaErrors = entries
    .filter(e => e.meta?.error !== undefined)
    .map(e => ({ moduleName: e.moduleName ?? '', error: redactBlackboxText(textOf(e.meta?.error), 160) }))
  return {
    source: /** @type {const} */ ('live-api'),
    note: null,
    totalEntries: entries.length,
    inactiveEntries,
    brokenPresets,
    metaErrors,
  }
}

/**
 * 渲染一屏人读活态现场诊断报告（7 节：控制面、session.lock、黑匣子、活跃会话、web.log、startup、pluginInventory）。
 */
export function renderLiveIncident(report: LiveIncidentReport): string {
  const lines = [
    `# Live Incident Snapshot (${report.generatedAt})`,
    `- home: ${report.homeDir}`,
    `- state: ${report.stateDir ?? '（未指定 --state，已隔离跳过）'}`,
    `- workspace: ${report.workspaceDir}`,
    '',
    '## 1. 控制面与端口监听对照',
    ...(report.controlPlane === null
      ? ['- （仅指定了 --home，未挂载控制面 state 目录）']
      : [
        `- driver.pid: ${report.driverPid ?? '（无）'} (${report.driverPid === null ? 'absent' : (report.driverAlive ? 'alive' : 'dead')})`,
        `- state lock: ${report.stateLock.exists ? `present (${report.stateLock.owners.map(o => `pid=${o.pid ?? '?'}`).join(', ') || 'empty'})` : 'absent'}`,
        `- home lock: ${report.homeLock.exists ? `present (${report.homeLock.owners.map(o => `pid=${o.pid ?? '?'}`).join(', ') || 'empty'})` : 'absent'}`,
        `- web banner: ${report.webLog.redactedUrl ?? '（无）'} | isolation=${report.webLog.isolationAnnounced ? 'yes' : 'no'}`,
        `- port ${report.controlPlane.effectivePort ?? '?'} listeners: ${
          report.controlPlane.portListeners.length > 0
            ? report.controlPlane.portListeners.map(l => `pid=${l.pid} (${l.command}) ${l.address}`).join('; ')
            : '（无）'
        }`,
      ]),
  ]
  if (report.controlPlane !== null && report.controlPlane.anomalies.length > 0) {
    lines.push('- ⚠ 控制面告警:')
    for (const a of report.controlPlane.anomalies) lines.push(`  - ${a}`)
  }

  lines.push('', '## 2. session.lock 活持锁扫描')
  lines.push(`- status: ${report.sessionLocks.status}${report.sessionLocks.reason ? ` (${report.sessionLocks.reason})` : ''}`)
  if (report.sessionLocks.holders.length > 0) {
    for (const h of report.sessionLocks.holders) {
      const ports = h.ports.length > 0 ? ` ports=[${h.ports.join(',')}]` : ''
      lines.push(`  - pid=${h.pid} (${h.command})${ports} group=${h.group} session=${h.sessionId}`)
    }
  }

  lines.push('', '## 3. Dev Tab 黑匣子快照')
  lines.push(`- source: ${report.blackbox.source}${report.blackbox.note ? ` (${report.blackbox.note})` : ''}`)
  if (report.blackbox.events.length === 0) {
    lines.push('  （无近期黑匣子事件）')
  } else {
    for (const ev of report.blackbox.events) {
      lines.push(`  - [${ev.iso}] ${ev.source}/${ev.kind} (${ev.level}) ${ev.sessionId ? `[${ev.sessionId}] ` : ''}${ev.message}`)
    }
  }

  lines.push('', '## 4. 最近活跃会话尾部')
  if (report.sessions.length === 0) {
    lines.push('  （无会话日志）')
  } else {
    for (const s of report.sessions) {
      const slugTag = s.slug ? ` [${s.slug}]` : ''
      const phaseTag = s.phase ? ` | phase=${s.phase}` : ''
      lines.push(`- ${s.sessionId}${slugTag} (${s.group}${phaseTag}) title="${s.title}"`)
      for (const l of s.tailLines) lines.push(`    ${l}`)
    }
  }

  lines.push('', '## 5. web.log 尾部（已脱敏）')
  if (!report.webLog.exists) {
    lines.push('  （web.log 缺席）')
  } else {
    if (report.webLog.warnErrorLines.length > 0) {
      lines.push('- 近期警告/错误行:')
      for (const w of report.webLog.warnErrorLines) lines.push(`  ! ${w}`)
    }
    lines.push('- 尾部:')
    for (const t of report.webLog.tail) lines.push(`  ${t}`)
  }

  if (report.startupDiagnostic.exists) {
    const sd = report.startupDiagnostic
    lines.push('', '## 6. 最近启动诊断日志（startup-*.log，已脱敏）')
    lines.push(`- file: ${sd.fileName ?? '?'} | dsh=${sd.dshVersion ?? '?'} | profile=${sd.profile ?? '?'} | at=${sd.timestamp ?? '?'}`)
    if (sd.errorSummary) lines.push(`- error: ${sd.errorSummary}`)
    if (sd.inactivePlugins.length > 0) {
      lines.push('- 未激活插件:')
      for (const p of sd.inactivePlugins) {
        const miss = p.missing.length > 0 ? ` missing=[${p.missing.join(', ')}]` : ''
        lines.push(`  - ${p.id} (${p.module}) state=${p.state}${miss}`)
      }
    }
    if (sd.missingServices.length > 0) {
      lines.push('- 缺失服务归因:')
      for (const ms of sd.missingServices) {
        lines.push(`  - consumer=${ms.consumer} service=${ms.service} providerVisibility=${ms.visibility}`)
      }
    }
  }

  const inv = report.pluginInventory
  lines.push('', '## 7. 运行态插件清单（pluginInventory/list）')
  lines.push(`- source: ${inv.source}${inv.note ? ` (${inv.note})` : ''} | entries=${inv.totalEntries} | inactive=${inv.inactiveEntries.length} | brokenPresets=${inv.brokenPresets.length}`)
  for (const p of inv.inactiveEntries) lines.push(`  - inactive ${p.moduleName} (${p.entryId}) phase=${p.fiberPhase ?? 'null'}${p.diagnostic ? ` diag=${p.diagnostic}` : ''}`)
  for (const bp of inv.brokenPresets) lines.push(`  - brokenPreset ${bp.id}: ${bp.broken}`)
  for (const me of inv.metaErrors) lines.push(`  - metaError ${me.moduleName}: ${me.error}`)

  return `${lines.join('\n')}\n`
}

/** 事件形状：`deliverables/presented`（值从不可信 JSON 来，只做结构判定）。 */
function isPresentedEvent(event: unknown): boolean {
  return typeof event === 'object' && event !== null && 'type' in event && event.type === 'deliverables/presented'
}

/** 破损 preset 形状守卫（`broken` 必为非空串——判据与旧过滤器逐字同）。 */
function isBrokenPreset(preset: { id?: string | undefined; broken?: string | undefined } | undefined): preset is {
  id?: string | undefined
  broken: string
} {
  return typeof preset?.broken === 'string' && preset.broken !== ''
}

/**
 * 读取 `$DSH_HOME/logs/startup-*.log` 最新启动诊断摘要与脱敏尾部，用于 boot 失败诊断（缺失返 null）。
 * @param homeDir 会话 home（`$DSH_HOME`）；缺席 → null。
 * @param maxLines 尾部最多保留的日志行数。
 */
export function readLatestStartupLogTail(homeDir: string | null | undefined, maxLines = 40): string | null {
  if (!homeDir) return null
  const logsDir = join(homeDir, 'logs')
  if (!existsSync(logsDir)) return null
  try {
    const candidates = readdirSync(logsDir)
      .filter(name => /^startup-.*\.log$/.test(name))
      .map((name) => {
        const fullPath = join(logsDir, name)
        try { return { name, fullPath, mtimeMs: statSync(fullPath).mtimeMs } } catch { return null }
      })
      .filter(entry => entry !== null)
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
    if (candidates.length === 0) return null
    const latest = candidates[0]
    if (latest === undefined) return null
    const raw = readFileSync(latest.fullPath, 'utf8')
    const parsed = parseStartupDiagnosticLog(raw, latest.name)
    const lines = raw.split(/\r?\n/).filter(l => l.trim() !== '')
    const tail = lines.slice(-maxLines).map(l => redactBlackboxText(l, 240))
    const header = [`[startup-diagnostic] ${latest.name} (dsh=${parsed.dshVersion ?? '?'}, profile=${parsed.profile ?? '?'})`]
    if (parsed.errorSummary) header.push(`  error: ${parsed.errorSummary}`)
    for (const p of parsed.inactivePlugins) {
      header.push(`  inactive: ${p.id} (${p.module}) state=${p.state} missing=[${p.missing.join(', ')}]`)
    }
    for (const ms of parsed.missingServices) {
      header.push(`  missing-service: ${ms.consumer} -> ${ms.service} (${ms.visibility})`)
    }
    return [...header, ...tail.map(l => `  ${l}`)].join('\n')
  } catch {
    return null
  }
}
