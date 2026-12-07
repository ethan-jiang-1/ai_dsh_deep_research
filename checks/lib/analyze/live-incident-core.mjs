// live-incident-core.mjs — 单命令活态现场聚合、控制面诊断与脱敏报告渲染纯核（keyless；零子进程/网络）。
//
// 为什么存在：切回 Agent 问「刚才页面发生了什么」时，此前需要人手串联 web.log、
// session-events、lsof 与端口检查。本核把 5 路只读观测收敛为单份一屏报告（同时输出
// 脱敏摘要，绝不把 web.log 启动横幅 token 泄漏给 stdout 或 --json）。
import { join, resolve } from 'node:path'
import { redactBlackboxText } from '../channel/dev-blackbox.mjs'
import { formatEventLine, readableTitle, stuckOf, tailEvents } from './session-events-core.mjs'

/**
 * 解析 live-incident 的 home / state / workspace 作用域（S2 跨 --home 隔离）：
 * 当调用方显式指定 `--home` 但未指定 `--state` 且非 `--instance` 时，
 * 不再回退读取无关的 `runtime/smoke-workspace` 控制面锁/黑匣子/web.log（避免幽灵 PID 串台）。
 * @param {{
 *   root: string,
 *   argvHome?: string | undefined,
 *   argvState?: string | undefined,
 *   argvWorkspace?: string | undefined,
 *   instance?: string | null | undefined,
 *   env?: Record<string, string | undefined>,
 * }} input
 */
export function resolveIncidentScope({
  root,
  argvHome,
  argvState,
  argvWorkspace,
  instance = null,
  env = {},
}) {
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
export function summarizeLiveIncident(report) {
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
  const blackboxEvents = Array.isArray(report.blackbox?.events) ? report.blackbox.events : []
  const blackboxErrorCount = blackboxEvents.filter((ev) => ev?.level === 'error').length
  const sessions = Array.isArray(report.sessions) ? report.sessions : []
  const stuckSessionCount = sessions.filter((s) => s?.stuck?.stuck === true).length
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

  /** @type {string[]} */
  const issues = []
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
 * @param {string} text
 * @param {{ tailLines?: number }} [opts]
 */
export function parseWebLogSummary(text, { tailLines = 20 } = {}) {
  const raw = String(text ?? '')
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
      const candidate = new URL(match[1])
      if (candidate.searchParams.has('token')) latestUrl = candidate
    } catch { /* ignore malformed banner */ }
  }
  const port = latestUrl && latestUrl.port ? Number(latestUrl.port) : null
  const token = latestUrl ? latestUrl.searchParams.get('token') : null
  const redactedUrl = latestUrl
    ? `${latestUrl.protocol}//${latestUrl.host}${latestUrl.pathname}?token=[REDACTED]`
    : null

  const lines = raw.split(/\r?\n/).filter((l) => l !== '')
  const tail = lines.slice(-tailLines).map((l) => redactBlackboxText(l, 400))
  const warnErrorLines = lines
    .filter((l) => /\b(?:error|warn|EADDRINUSE|EPERM|Unhandled|fatal)\b/i.test(l))
    .slice(-10)
    .map((l) => redactBlackboxText(l, 400))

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
 * @param {string} text
 * @param {string} [fileName]
 */
export function parseStartupDiagnosticLog(text, fileName = '') {
  const raw = String(text ?? '')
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
  const pickField = (name) => {
    const m = raw.match(new RegExp(`${name}:\\s*'([^'\\n]+)'`))
    return m ? redactBlackboxText(m[1], 160) : null
  }
  const timestamp = pickField('timestamp')
  const dshVersion = pickField('dshVersion')
  const profile = pickField('profile')
  const errMatch = raw.match(/\[message\]:\s*'([^'\n]+)'/) ?? raw.match(/message:\s*'([^'\n]+)'/)
  const errorSummary = errMatch ? redactBlackboxText(errMatch[1], 300) : null

  /** @type {Array<{ id: string, module: string, state: string, missing: string[] }>} */
  const inactivePlugins = []
  const pluginRe = /\{\s*id:\s*'([^']+)'\s*,\s*module:\s*'([^']+)'[\s\S]*?state:\s*'(pending|failed|disposed|loading|unloading)'[\s\S]*?missing:\s*\[([^\]]*)\]\s*\}/g
  for (const m of raw.matchAll(pluginRe)) {
    if (inactivePlugins.length >= 12) break
    const missing = [...m[4].matchAll(/'([^']+)'/g)].map((x) => x[1])
    inactivePlugins.push({
      id: redactBlackboxText(m[1], 120),
      module: redactBlackboxText(m[2], 160),
      state: m[3],
      missing,
    })
  }

  /** @type {Array<{ consumer: string, service: string, visibility: string }>} */
  const missingServices = []
  const serviceRe = /consumer:\s*'([^']+)'\s*,\s*service:\s*'([^']+)'[\s\S]*?providers:\s*\[([^\]]*)\]/g
  for (const m of raw.matchAll(serviceRe)) {
    if (missingServices.length >= 12) break
    const vis = m[3].includes('other-scope')
      ? 'other-scope'
      : (m[3].includes('same-scope') ? 'same-scope' : 'none')
    missingServices.push({
      consumer: redactBlackboxText(m[1], 120),
      service: redactBlackboxText(m[2], 120),
      visibility: vis,
    })
  }

  const excerpt = raw
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '' && !l.startsWith('WARNING:'))
    .slice(0, 12)
    .map((l) => redactBlackboxText(l, 240))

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
}) {
  const effectivePort = expectedPort ?? bannerPort
  const portListeners = effectivePort !== null
    ? listeners.filter((l) => l.port === effectivePort)
    : []
  const ownerAlive = driverAlive || stateLockAlive

  /** @type {string[]} */
  const anomalies = []
  if (driverPid !== null && !driverAlive) {
    anomalies.push(`run-driver.pid=${driverPid} 已不存在（疑似僵死控制面残留）`)
  }
  if (!stateLock.exists && portListeners.length > 0) {
    anomalies.push(`端口 ${String(effectivePort)} 存在监听进程（pid=${portListeners.map((l) => l.pid).join(',')}），但 state channel-start.lock 缺席（脱离 supervisor 管理的幽灵监听）`)
  }
  if (stateLock.exists && portListeners.length > 0 && !ownerAlive) {
    anomalies.push(`state channel-start.lock 存在，但控制面持锁进程（${stateLock.owners.map((o) => `pid=${o.pid ?? '?'}`).join(',') || '无有效 PID'}）已不存在`)
  }
  if (stateLock.exists && portListeners.length === 0 && !ownerAlive) {
    anomalies.push('state channel-start.lock 存在，但无存活控制面 PID 且目标端口未见监听（疑似崩溃遗留启动锁）')
  }
  if (stateLock.owners.some((o) => o.malformed)) {
    anomalies.push('state channel-start.lock 含损坏 owner 元数据')
  }
  if (!homeLockSameAsState && homeLock.owners.some((o) => o.malformed)) {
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
 * @param {{ workspaceSlugSet?: ReadonlySet<string>, now?: number, eventTail?: number }} [opts]
 */
export function summarizeActiveSessions(sessionEntries, {
  workspaceSlugSet = new Set(),
  now = Date.now(),
  eventTail = 4,
} = {}) {
  return sessionEntries.map((entry) => {
    if (!entry.readable || !Array.isArray(entry.events)) {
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
    /** @type {string | null} */
    let slug = null
    let hasDelivered = false
    for (let i = entry.events.length - 1; i >= 0; i -= 1) {
      const ev = entry.events[i]
      if (ev?.type === 'deliverables/presented') hasDelivered = true
      if (slug === null) {
        const serialized = JSON.stringify(ev ?? '')
        for (const m of serialized.matchAll(SLUG_RE)) {
          const cand = `drt_${m[1]}`
          if (workspaceSlugSet.size === 0 || workspaceSlugSet.has(cand)) {
            slug = cand
            break
          }
        }
      }
    }
    const stuck = stuckOf(entry.events, now)
    const phase = hasDelivered ? 'delivered' : (stuck?.reason ?? null)
    const tailLines = tailEvents(entry.events, eventTail).map((ev) => redactBlackboxText(formatEventLine(ev), 220))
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
 * @param {any} raw
 * @param {{ note?: string }} [opts]
 */
export function summarizePluginInventory(raw, opts = {}) {
  if (!raw || raw.source === 'unavailable' || !Array.isArray(raw.entries)) {
    return {
      source: /** @type {const} */ ('unavailable'),
      note: redactBlackboxText(String(raw?.note ?? opts.note ?? 'pluginInventory/list 不可达'), 160),
      totalEntries: 0,
      inactiveEntries: /** @type {Array<{ entryId: string, moduleName: string, fiberPhase: string | null, diagnostic: string | null }>} */ ([]),
      brokenPresets: /** @type {Array<{ id: string, broken: string }>} */ ([]),
      metaErrors: /** @type {Array<{ moduleName: string, error: string }>} */ ([]),
    }
  }
  const entries = raw.entries
  const inactiveEntries = entries
    .filter((e) => e?.enabled === true && e?.fiberPhase !== 'active')
    .map((e) => ({
      entryId: String(e.entryId ?? ''),
      moduleName: String(e.moduleName ?? ''),
      fiberPhase: e.fiberPhase ?? null,
      diagnostic: e.diagnostic ? redactBlackboxText(String(e.diagnostic), 200) : null,
    }))
  const presets = Array.isArray(raw.agentPresets) ? raw.agentPresets : []
  const brokenPresets = presets
    .filter((p) => typeof p?.broken === 'string' && p.broken !== '')
    .map((p) => ({ id: String(p.id ?? ''), broken: redactBlackboxText(p.broken, 200) }))
  const metaErrors = entries
    .filter((e) => e?.meta?.error !== undefined)
    .map((e) => ({ moduleName: String(e.moduleName ?? ''), error: redactBlackboxText(String(e.meta.error), 160) }))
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
 * @param {any} report
 */
export function renderLiveIncident(report) {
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
          `- state lock: ${report.stateLock.exists ? `present (${report.stateLock.owners.map((o) => `pid=${o.pid ?? '?'}`).join(', ') || 'empty'})` : 'absent'}`,
          `- home lock: ${report.homeLock.exists ? `present (${report.homeLock.owners.map((o) => `pid=${o.pid ?? '?'}`).join(', ') || 'empty'})` : 'absent'}`,
          `- web banner: ${report.webLog.redactedUrl ?? '（无）'} | isolation=${report.webLog.isolationAnnounced ? 'yes' : 'no'}`,
          `- port ${report.controlPlane.effectivePort ?? '?'} listeners: ${
            report.controlPlane.portListeners.length > 0
              ? report.controlPlane.portListeners.map((l) => `pid=${l.pid} (${l.command}) ${l.address}`).join('; ')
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
      const ports = h.ports && h.ports.length > 0 ? ` ports=[${h.ports.join(',')}]` : ''
      lines.push(`  - pid=${h.pid} (${h.command})${ports} group=${h.group} session=${h.sessionId}`)
    }
  }

  lines.push('', '## 3. Dev Tab 黑匣子快照')
  lines.push(`- source: ${report.blackbox.source}${report.blackbox.note ? ` (${report.blackbox.note})` : ''}`)
  if (report.blackbox.events.length === 0) {
    lines.push('  （无近期黑匣子事件）')
  } else {
    for (const ev of report.blackbox.events) {
      lines.push(`  - [${ev.iso ?? '?'}] ${ev.source}/${ev.kind} (${ev.level}) ${ev.sessionId ? `[${ev.sessionId}] ` : ''}${ev.message}`)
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

  if (report.startupDiagnostic?.exists) {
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

  if (report.pluginInventory) {
    const inv = report.pluginInventory
    lines.push('', '## 7. 运行态插件清单（pluginInventory/list）')
    lines.push(`- source: ${inv.source}${inv.note ? ` (${inv.note})` : ''} | entries=${inv.totalEntries} | inactive=${inv.inactiveEntries.length} | brokenPresets=${inv.brokenPresets.length}`)
    for (const p of inv.inactiveEntries) lines.push(`  - inactive ${p.moduleName} (${p.entryId}) phase=${p.fiberPhase ?? 'null'}${p.diagnostic ? ` diag=${p.diagnostic}` : ''}`)
    for (const bp of inv.brokenPresets) lines.push(`  - brokenPreset ${bp.id}: ${bp.broken}`)
    for (const me of inv.metaErrors) lines.push(`  - metaError ${me.moduleName}: ${me.error}`)
  }

  return `${lines.join('\n')}\n`
}
