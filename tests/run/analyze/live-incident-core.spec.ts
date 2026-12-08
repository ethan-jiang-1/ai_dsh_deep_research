// live-incident-core.spec.mjs — 活态现场聚合与脱敏渲染纯核单测（keyless）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import {
  evaluateControlPlane,
  parseStartupDiagnosticLog,
  parseWebLogSummary,
  renderLiveIncident,
  resolveIncidentScope,
  summarizeActiveSessions,
  summarizeLiveIncident,
  summarizePluginInventory as rawSummarizePluginInventory,
} from '../../../checks/lib/analyze/live-incident-core.ts'
import type {
  ActiveSessionSummary,
  BlackboxSnapshot,
  ControlPlaneVerdict,
} from '../../../checks/lib/analyze/live-incident-core.ts'
import type { SessionLockScanVerdict } from '../../../checks/lib/channel/session-lock-scan.ts'

interface PluginInventorySummary {
  readonly source: 'unavailable' | 'live-api'
  readonly note: string | null
  readonly totalEntries: number
  inactiveEntries: Array<{
    readonly entryId: string
    readonly moduleName: string
    readonly fiberPhase: string | null
    readonly diagnostic: string | null
  }>
  brokenPresets: Array<{
    readonly id: string
    readonly broken: string
  }>
  metaErrors: Array<{
    readonly moduleName: string
    readonly error: string
  }>
}

const summarizePluginInventory = rawSummarizePluginInventory as (
  raw: unknown,
  opts?: { readonly note?: string },
) => PluginInventorySummary

test('parseWebLogSummary 取最后横幅并彻底脱敏 token', () => {
  const log = [
    'dsh web: http://127.0.0.1:3083/?token=oldSecretTok111',
    '[llm-socket-isolation] 预载已生效 pid=100',
    'WARN something minor',
    'dsh web: http://127.0.0.1:3089/?token=newSecretTok999',
  ].join('\n')
  const parsed = parseWebLogSummary(log, { tailLines: 3 })
  assert.equal(parsed.exists, true)
  assert.equal(parsed.port, 3089)
  assert.equal(parsed.token, 'newSecretTok999')
  assert.equal(parsed.redactedUrl, 'http://127.0.0.1:3089/?token=[REDACTED]')
  assert.equal(parsed.isolationAnnounced, true)
  assert.equal(parsed.warnErrorLines.length, 1)
  assert.doesNotMatch(parsed.tail.join('\n'), /oldSecretTok111|newSecretTok999/)
})

test('evaluateControlPlane 识别幽灵监听与健康通道，renderLiveIncident 零 token 泄漏', () => {
  const ghost = evaluateControlPlane({
    expectedPort: 3083,
    driverPid: null,
    driverAlive: false,
    stateLock: { exists: false, owners: [] },
    homeLock: { exists: false, owners: [] },
    listenersOk: true,
    listeners: [{ pid: 8888, command: 'node', port: 3083, address: '127.0.0.1:3083' }],
    bannerPort: 3083,
  })
  assert.equal(ghost.healthy, false)
  assert.ok(ghost.anomalies.some(a => /幽灵监听/.test(a)))

  const healthy = evaluateControlPlane({
    expectedPort: 3083,
    driverPid: 1234,
    driverAlive: true,
    stateLock: { exists: true, owners: [{ pid: 1234, at: '2026-12-05T00:00:00Z' }] },
    homeLock: { exists: true, owners: [{ pid: 1234, at: '2026-12-05T00:00:00Z' }] },
    listenersOk: true,
    listeners: [{ pid: 1235, command: 'node', port: 3083, address: '127.0.0.1:3083' }],
    bannerPort: 3083,
  })
  assert.equal(healthy.healthy, true)
  assert.deepEqual(healthy.anomalies, [])

  // 前台 boot-run.sh 形态（无 run-driver.pid，但 stateLockAlive=true）必须判定健康且无告警
  const fgHealthy = evaluateControlPlane({
    expectedPort: 3083,
    driverPid: null,
    driverAlive: false,
    stateLock: { exists: true, owners: [{ pid: 2001, at: '2026-12-05T00:00:00Z' }] },
    homeLock: { exists: true, owners: [{ pid: 2001, at: '2026-12-05T00:00:00Z' }] },
    stateLockAlive: true,
    listenersOk: true,
    listeners: [{ pid: 2002, command: 'node', port: 3083, address: '127.0.0.1:3083' }],
    bannerPort: 3083,
  })
  assert.equal(fgHealthy.healthy, true)
  assert.deepEqual(fgHealthy.anomalies, [])

  // 持锁 owner 已死亡但仍有监听 → healthy=false 且 anomalies 非空（绝不无声矛盾）
  const deadOwner = evaluateControlPlane({
    expectedPort: 3083,
    driverPid: null,
    driverAlive: false,
    stateLock: { exists: true, owners: [{ pid: 2999, at: '2026-12-05T00:00:00Z' }] },
    homeLock: { exists: true, owners: [{ pid: 2999, at: '2026-12-05T00:00:00Z' }] },
    stateLockAlive: false,
    listenersOk: true,
    listeners: [{ pid: 3000, command: 'node', port: 3083, address: '127.0.0.1:3083' }],
    bannerPort: 3083,
  })
  assert.equal(deadOwner.healthy, false)
  assert.ok(deadOwner.anomalies.length >= 1)

  // 长会话（早期事件才提及 drt_<slug>，末尾已 deliverables/presented）也能识别 slug 与 phase=delivered
  const earlyEvents = [
    { type: 'turn/start', time: 1_700_000_000_000, data: { turn: 1 } },
    { type: 'tool/call', time: 1_700_000_001_000, data: { name: 'fs_write', arguments: { path: 'drt_ai-test/plan.md' } } },
    ...Array.from({ length: 70 }, (_, idx) => ({ type: 'turn/start', time: 1_700_000_002_000 + idx, data: { turn: idx + 2 } })),
    { type: 'deliverables/presented', time: 1_700_000_099_000, data: { path: 'drt_ai-test/final/v1.md' } },
  ]
  const sessions = summarizeActiveSessions([
    {
      sessionId: 'sess-1',
      group: '--rw--',
      mtimeMs: 1_700_000_000_000,
      readable: true,
      title: '<system-reminder> Deep Research Lead sk-proj-secretTitleToken1234567890',
      events: earlyEvents,
    },
  ], { workspaceSlugSet: new Set(['drt_ai-test']), now: 1_700_000_100_000 })
  const firstSession = sessions[0]
  assert.ok(firstSession !== undefined)
  assert.equal(firstSession.slug, 'drt_ai-test')
  assert.equal(firstSession.phase, 'delivered')
  assert.match(firstSession.title, /^Deep Research Lead /)
  assert.doesNotMatch(firstSession.title, /secretTitleToken1234567890/)

  const rendered = renderLiveIncident({
    generatedAt: '2026-12-05T10:00:00Z',
    homeDir: '/repo/runtime/harness-home',
    stateDir: '/repo/runtime/smoke-workspace',
    workspaceDir: '/repo/research-workspace',
    stateScoped: true,
    controlPlane: ghost,
    driverPid: null,
    driverAlive: false,
    stateLock: { exists: false, owners: [] },
    homeLock: { exists: false, owners: [] },
    sessionLocks: {
      status: 'conflict',
      holders: [{
        pid: 8888,
        command: 'node',
        fd: '7',
        group: '--rw--',
        sessionId: 'sess-1',
        lockPath: '/repo/runtime/harness-home/sessions/sess-1/session.lock',
        ports: [3083],
      }],
      reason: '1 holder',
    },
    blackbox: {
      source: 'live-api',
      events: [{
        ts: Date.parse('2026-12-05T10:00:00Z'),
        iso: '2026-12-05T10:00:00Z',
        source: 'client',
        kind: 'ui/alert',
        level: 'error',
        port: null,
        sessionId: 'sess-1',
        url: null,
        message: '当前会话已被占用',
        detail: null,
      }],
    },
    sessions,
    webLog: { exists: true, port: 3083, redactedUrl: 'http://127.0.0.1:3083/?token=[REDACTED]', isolationAnnounced: true, warnErrorLines: [], tail: ['line 1'] },
    startupDiagnostic: parseStartupDiagnosticLog(''),
    pluginInventory: rawSummarizePluginInventory(undefined),
  })
  assert.match(rendered, /## 1\. 控制面与端口监听对照/)
  assert.match(rendered, /## 2\. session\.lock 活持锁扫描/)
  assert.match(rendered, /## 3\. Dev Tab 黑匣子快照/)
  assert.match(rendered, /## 4\. 最近活跃会话尾部/)
  assert.match(rendered, /## 5\. web\.log 尾部/)
  assert.match(rendered, /当前会话已被占用/)
  assert.match(rendered, /\[drt_ai-test\]/)
})

test('parseStartupDiagnosticLog & renderLiveIncident：提取未激活插件、跨 scope 缺失服务并脱敏密钥', () => {
  const sample = [
    'WARNING: Raw diagnostics may contain configuration or credential values from plugin errors.',
    '',
    '{',
    "  timestamp: '2026-12-07T01:02:03.000Z',",
    "  dshVersion: '0.2.2-rc.5',",
    "  profile: 'deep-research',",
    '  error: StartupError [Error]: 1 entry did not activate (token=sk-proj-secretValue1234567890) {',
    "    [message]: '1 entry did not activate (Bearer secretBearerToken12345)',",
    '    composition: {',
    '      plugins: [',
    "        { id: 'sandbox-policy', module: '@deepseek-ai/dsh-sandbox', state: 'pending', missing: [ 'headlessStartup' ] }",
    '      ],',
    '      services: [',
    "        { consumer: 'sandbox-policy', service: 'headlessStartup', providers: [ { entry: 'other', state: 'active', visibility: 'other-scope' } ] }",
    '      ]',
    '    }',
    '  }',
    '}',
  ].join('\n')

  const parsed = parseStartupDiagnosticLog(sample, 'startup-2026-12-07.log')
  assert.equal(parsed.exists, true)
  assert.equal(parsed.dshVersion, '0.2.2-rc.5')
  assert.equal(parsed.profile, 'deep-research')
  assert.doesNotMatch(parsed.errorSummary ?? '', /secretBearerToken12345/)
  assert.equal(parsed.inactivePlugins.length, 1)
  assert.deepEqual(parsed.inactivePlugins[0], {
    id: 'sandbox-policy',
    module: '@deepseek-ai/dsh-sandbox',
    state: 'pending',
    missing: ['headlessStartup'],
  })
  assert.deepEqual(parsed.missingServices, [
    { consumer: 'sandbox-policy', service: 'headlessStartup', visibility: 'other-scope' },
  ])
  assert.equal(parseStartupDiagnosticLog('').exists, false)

  const rendered = renderLiveIncident({
    generatedAt: '2026-12-07T01:05:00Z',
    homeDir: '/repo/runtime/harness-home',
    stateDir: '/repo/runtime/smoke-workspace',
    workspaceDir: '/repo/research-workspace',
    stateScoped: true,
    controlPlane: { effectivePort: 3083, portListeners: [], anomalies: [], healthy: true },
    driverPid: null,
    driverAlive: false,
    stateLock: { exists: false, owners: [] },
    homeLock: { exists: false, owners: [] },
    sessionLocks: { status: 'clear', holders: [], reason: null },
    blackbox: { source: 'absent', events: [] },
    sessions: [],
    webLog: { exists: false, port: null, redactedUrl: null, isolationAnnounced: false, warnErrorLines: [], tail: [] },
    startupDiagnostic: parsed,
    pluginInventory: rawSummarizePluginInventory(undefined),
  })
  assert.match(rendered, /## 6\. 最近启动诊断日志/)
  assert.match(rendered, /sandbox-policy.*missing=\[headlessStartup\]/)
  assert.match(rendered, /providerVisibility=other-scope/)
  assert.doesNotMatch(rendered, /secretValue1234567890|secretBearerToken12345/)
})

test('S2 resolveIncidentScope & summarizeLiveIncident：仅传 --home 时不串台读默认 stateDir，并产出确定性顶层 summary', () => {
  // 1) 仅传 --home（无 --state / --instance）：stateScoped=false, stateDir=null, explicitHome=true，绝不回退默认 runtime/smoke-workspace
  const homeOnly = resolveIncidentScope({
    root: '/repo',
    argvHome: '/tmp/custom-home',
    argvState: undefined,
    argvWorkspace: undefined,
    instance: null,
    env: {},
  })
  assert.equal(homeOnly.stateScoped, false)
  assert.equal(homeOnly.stateDir, null)
  assert.equal(homeOnly.explicitHome, true)
  assert.equal(homeOnly.homeDir, resolve('/tmp/custom-home'))

  // 2) 默认不传 --home 或同时传 --state 或传 --instance：stateScoped=true
  const defaultScope = resolveIncidentScope({ root: '/repo', instance: null, env: {} })
  assert.equal(defaultScope.stateScoped, true)
  assert.equal(defaultScope.explicitHome, false)
  assert.equal(defaultScope.stateDir, resolve('/repo/runtime/smoke-workspace'))

  const bothScope = resolveIncidentScope({
    root: '/repo',
    argvHome: '/tmp/custom-home',
    argvState: '/tmp/custom-state',
    instance: null,
    env: {},
  })
  assert.equal(bothScope.stateScoped, true)
  assert.equal(bothScope.explicitHome, true)
  assert.equal(bothScope.stateDir, resolve('/tmp/custom-state'))

  const instScope = resolveIncidentScope({
    root: '/repo',
    argvHome: undefined,
    argvState: undefined,
    instance: 'run-alpha',
    env: {},
  })
  assert.equal(instScope.stateScoped, true)
  assert.equal(instScope.stateDir, resolve('/repo/runtime/instances/run-alpha/state'))
  assert.equal(instScope.homeDir, resolve('/repo/runtime/instances/run-alpha/home'))

  // 3) summarizeLiveIncident：干净态 healthy=true；启动崩溃 / 卡死会话 / 黑匣子报错 / 控制面异常均翻 healthy=false
  const cleanSessionLocks: SessionLockScanVerdict = { status: 'clear', holders: [], reason: null }
  const cleanBlackbox: BlackboxSnapshot = { source: 'not-scoped', events: [] }
  const cleanSummary = summarizeLiveIncident({
    stateScoped: false,
    controlPlane: null,
    sessionLocks: cleanSessionLocks,
    blackbox: cleanBlackbox,
    sessions: [],
    startupDiagnostic: parseStartupDiagnosticLog(''),
  })
  assert.equal(cleanSummary.healthy, true)
  assert.equal(cleanSummary.stateScoped, false)
  assert.equal(cleanSummary.controlPlaneHealthy, null)
  assert.deepEqual(cleanSummary.issues, [])

  const badControlPlane: ControlPlaneVerdict = { effectivePort: 3083, portListeners: [], anomalies: ['幽灵监听'], healthy: false }
  const badSessionLocks: SessionLockScanVerdict = {
    status: 'conflict',
    holders: [{
      pid: 9999,
      command: 'node',
      fd: '9',
      group: 'g',
      sessionId: 's1',
      lockPath: '/repo/runtime/harness-home/sessions/s1/session.lock',
      ports: [3083],
    }],
    reason: '1 holder',
  }
  const badBlackbox: BlackboxSnapshot = {
    source: 'disk-fallback',
    events: [{
      ts: Date.parse('2026-12-07T01:00:00Z'),
      iso: '2026-12-07T01:00:00Z',
      source: 'client',
      kind: 'js/error',
      level: 'error',
      port: null,
      sessionId: null,
      url: null,
      message: 'boom',
      detail: null,
    }],
  }
  const badSessions: ActiveSessionSummary[] = [{
    sessionId: 's1',
    group: 'g',
    mtimeIso: '2026-12-07T00:30:00.000Z',
    readable: true,
    title: 's1',
    slug: null,
    phase: 'open-turn-idle',
    stuck: { stuck: true, reason: 'open-turn-idle', idleMs: 30 * 60_000, lastType: 'turn/start', openTurn: 1 },
    tailLines: [],
  }]
  const badSummary = summarizeLiveIncident({
    stateScoped: true,
    controlPlane: badControlPlane,
    sessionLocks: badSessionLocks,
    blackbox: badBlackbox,
    sessions: badSessions,
    startupDiagnostic: { exists: true, inactivePlugins: [{ id: 'p1', module: 'm1', state: 'pending', missing: ['svc'] }], missingServices: [{ consumer: 'p1', service: 'svc', visibility: 'other-scope' }] },
  })
  assert.equal(badSummary.healthy, false)
  assert.equal(badSummary.controlPlaneHealthy, false)
  assert.equal(badSummary.startupDiagnosticPresent, true)
  assert.equal(badSummary.inactivePluginCount, 1)
  assert.equal(badSummary.missingServiceCount, 1)
  assert.equal(badSummary.blackboxErrorCount, 1)
  assert.equal(badSummary.stuckSessionCount, 1)
  assert.equal(badSummary.sessionLockHolderCount, 1)
  assert.ok(badSummary.issues.length >= 5)

  // 4) renderLiveIncident 在 stateDir=null / controlPlane=null（仅 --home 独立态）下安全渲染且不崩溃
  const renderedIsolated = renderLiveIncident({
    generatedAt: '2026-12-07T02:00:00Z',
    homeDir: '/tmp/custom-home',
    stateDir: null,
    workspaceDir: '/repo/research-workspace',
    stateScoped: false,
    controlPlane: null,
    driverPid: null,
    driverAlive: false,
    stateLock: { exists: false, owners: [] },
    homeLock: { exists: false, owners: [] },
    sessionLocks: { status: 'clear', holders: [], reason: null },
    blackbox: { source: 'not-scoped', events: [] },
    sessions: [],
    webLog: { exists: false, port: null, redactedUrl: null, isolationAnnounced: false, warnErrorLines: [], tail: [] },
    startupDiagnostic: parseStartupDiagnosticLog(''),
    pluginInventory: rawSummarizePluginInventory(undefined),
  })
  assert.match(renderedIsolated, /未指定 --state/)
  assert.match(renderedIsolated, /not-scoped/)
})

test('summarizePluginInventory：正常禁用行不误报、未激活/broken/meta.error 脱敏告警、离线降级不崩', () => {
  const healthyInv = summarizePluginInventory({
    entries: [
      { entryId: 'research-client', moduleName: 'dsh-deep-research-pack', enabled: true, fiberPhase: 'active' },
      { entryId: 'ui-trajectory', moduleName: '@deepseek-ai/dsh-client-ui-trajectory', enabled: false, fiberPhase: null },
    ],
    agentPresets: [{ id: 'lead', isDefault: true, rows: [] }],
  })
  assert.equal(healthyInv.source, 'live-api')
  assert.equal(healthyInv.totalEntries, 2)
  assert.deepEqual(healthyInv.inactiveEntries, [])
  assert.deepEqual(healthyInv.brokenPresets, [])
  assert.deepEqual(healthyInv.metaErrors, [])
  const cleanWithInv = summarizeLiveIncident({
    stateScoped: true,
    controlPlane: { healthy: true },
    sessionLocks: { status: 'clear', holders: [] },
    blackbox: { events: [] },
    sessions: [],
    pluginInventory: healthyInv,
  })
  assert.equal(cleanWithInv.healthy, true)
  assert.equal(cleanWithInv.liveInactivePluginCount, 0)
  assert.equal(cleanWithInv.brokenPresetCount, 0)

  const degradedInv = summarizePluginInventory({
    entries: [
      {
        entryId: 'research-guards',
        moduleName: 'dsh-deep-research-pack/guards',
        enabled: true,
        fiberPhase: 'failed',
        diagnostic: 'boot failed token=sk-proj-inventorySecretToken1234567890',
        meta: { error: 'Bearer secretMetaBearerToken99999' },
      },
      { entryId: 'ui-goal', moduleName: '@deepseek-ai/dsh-client-ui-goal', enabled: false, fiberPhase: 'pending' },
    ],
    agentPresets: [{ id: 'critic', isDefault: false, broken: 'invalid config token=sk-proj-presetSecret1234567890', rows: [] }],
  })
  assert.equal(degradedInv.inactiveEntries.length, 1)
  const firstInactive = degradedInv.inactiveEntries[0]
  assert.ok(firstInactive !== undefined)
  assert.equal(firstInactive.entryId, 'research-guards')
  assert.doesNotMatch(firstInactive.diagnostic ?? '', /inventorySecretToken1234567890/)
  assert.equal(degradedInv.brokenPresets.length, 1)
  const firstBroken = degradedInv.brokenPresets[0]
  assert.ok(firstBroken !== undefined)
  assert.doesNotMatch(firstBroken.broken, /presetSecret1234567890/)
  assert.equal(degradedInv.metaErrors.length, 1)
  const firstMetaErr = degradedInv.metaErrors[0]
  assert.ok(firstMetaErr !== undefined)
  assert.doesNotMatch(firstMetaErr.error, /secretMetaBearerToken99999/)

  const badSummary = summarizeLiveIncident({
    stateScoped: true,
    controlPlane: { healthy: true },
    sessionLocks: { status: 'clear', holders: [] },
    blackbox: { events: [] },
    sessions: [],
    pluginInventory: degradedInv,
  })
  assert.equal(badSummary.healthy, false)
  assert.equal(badSummary.liveInactivePluginCount, 1)
  assert.equal(badSummary.brokenPresetCount, 1)
  assert.ok(badSummary.issues.some(i => i.includes('pluginInventory:inactive(1)')))
  assert.ok(badSummary.issues.some(i => i.includes('pluginInventory:brokenPresets(1)')))

  const rendered = renderLiveIncident({
    generatedAt: '2026-12-07T02:05:00Z',
    homeDir: '/repo/runtime/harness-home',
    stateDir: '/repo/runtime/smoke-workspace',
    workspaceDir: '/repo/research-workspace',
    stateScoped: true,
    controlPlane: { effectivePort: 3083, portListeners: [], anomalies: [], healthy: true },
    driverPid: null,
    driverAlive: false,
    stateLock: { exists: false, owners: [] },
    homeLock: { exists: false, owners: [] },
    sessionLocks: { status: 'clear', holders: [], reason: null },
    blackbox: { source: 'absent', events: [] },
    sessions: [],
    webLog: { exists: false, port: null, redactedUrl: null, isolationAnnounced: false, warnErrorLines: [], tail: [] },
    startupDiagnostic: parseStartupDiagnosticLog(''),
    pluginInventory: degradedInv,
  })
  assert.match(rendered, /## 7\. 运行态插件清单（pluginInventory\/list）/)
  assert.match(rendered, /inactive dsh-deep-research-pack\/guards/)
  assert.match(rendered, /brokenPreset critic/)
  assert.doesNotMatch(rendered, /inventorySecretToken1234567890|presetSecret1234567890|secretMetaBearerToken99999/)

  const offline = summarizePluginInventory({ source: 'unavailable', note: 'offline' })
  assert.equal(offline.source, 'unavailable')
  assert.equal(summarizeLiveIncident({ pluginInventory: offline }).healthy, true)
})
