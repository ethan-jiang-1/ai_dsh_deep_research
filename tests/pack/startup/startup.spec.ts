// startup — 产品 Host 启动行（D40）：env/设置 → 登记工作区 → best-effort Lead 会话。
// 反证：删掉"无配置短路" / 删掉工作区校验 / 删掉 registry 缺席分支 → 本文件红。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { runStartup } from '../../../packages/deep-research-pack/src/startup/boot.ts'
import { readSettings, resolveStartupWorkspace, workspaceProblem, writeSettings } from '../../../packages/deep-research-pack/src/startup/settings.ts'
import { makeWorkspaceStub } from '../host-fixture-helpers.ts'

const temp = () => mkdtempSync(join(tmpdir(), 'dr-startup-'))
const cleanup = (dir: string) =>{  rmSync(dir, { recursive: true, force: true }) }
let fakeWorkspaceSequence = 0

function readSavedSettings(home: string): { readonly workspace: unknown; readonly workspaceId: unknown; readonly sessionId: unknown } {
  const raw: unknown = JSON.parse(readFileSync(join(home, 'deep-research', 'settings.json'), 'utf8'))
  assert.ok(typeof raw === 'object' && raw !== null)
  return {
    workspace: 'workspace' in raw ? raw.workspace : undefined,
    workspaceId: 'workspaceId' in raw ? raw.workspaceId : undefined,
    sessionId: 'sessionId' in raw ? raw.sessionId : undefined,
  }
}

function fakeContext({ withRegistry = true, withSessions = false } = {}) {
  const calls: Array<{ path: string; title?: string }> = []
  const sessions: unknown[] = []
  const logs: Array<[string, string]> = []
  const workspacePaths = new Map<string, string>()
  const workspaces = new Map<string, ReturnType<typeof makeWorkspaceStub>>()
  const workspaceId = `ws-test-${++fakeWorkspaceSequence}`
  const addWorkspace = (id: string, path: string) => {
    workspacePaths.set(`env-${id}`, path)
    const workspace = makeWorkspaceStub({ id, path, defaultEnvironmentId: `env-${id}` })
    workspaces.set(id, workspace)
    return workspace
  }
  const ctx = new Context()
  vi.spyOn(ctx.logger, 'info').mockImplementation((line: string) => { logs.push(['info', line]) })
  vi.spyOn(ctx.logger, 'warn').mockImplementation((line: string) => { logs.push(['warn', line]) })
  if (withRegistry) {
    ctx.provide('workspaceRegistry', {
      create: async (path: string, title?: string) => {
        calls.push(title === undefined ? { path } : { path, title })
        return addWorkspace(workspaceId, path)
      },
      get: (id: string) => workspaces.get(id),
      environments: {
        mainDirectory: (environmentId: string) => {
          const path = workspacePaths.get(environmentId)
          if (path === undefined) throw new Error(`unknown environment ${environmentId}`)
          return path
        },
      },
    })
  }
  if (withSessions) {
    ctx.provide('sessionController', {
      create: async (input: { workspaceId?: string; sessionId?: string; agentPreset?: string }) => {
        sessions.push(input)
        return { sessionId: 'session-test' }
      },
    })
  }
  return { ctx, calls, sessions, logs, workspaceId }
}

const withEnv = async <T>(vars: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> => {
  const saved: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(vars)) {
    saved[key] = Object.hasOwn(process.env, key) ? process.env[key] : undefined
    if (value === undefined) Reflect.deleteProperty(process.env, key)
    else process.env[key] = value
  }
  try {
    return await fn()
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) Reflect.deleteProperty(process.env, key)
      else process.env[key] = value
    }
  }
}

const workspaceEnv = (dir: string, home: string) => ({
  DSH_HOME: home,
  DEEP_RESEARCH_WORKSPACE: dir,
})

test('无 env 且无设置：零行为、不调用 registry', async () => {
  const home = temp()
  try {
    const { ctx, calls } = fakeContext()
    await withEnv({ DSH_HOME: home, DEEP_RESEARCH_WORKSPACE: undefined }, () => runStartup(ctx, new AbortController().signal))
    assert.deepEqual(calls, [])
  } finally { cleanup(home) }
})

test('env 在场：登记绝对路径 + 产品标题', async () => {
  const home = temp()
  const dir = temp()
  try {
    const { ctx, calls } = fakeContext()
    await withEnv(workspaceEnv(dir, home), () => runStartup(ctx, new AbortController().signal))
    assert.equal(calls.length, 1)
    const firstCall = calls[0]
    assert.ok(firstCall !== undefined)
    assert.equal(firstCall.path, dir)
    assert.equal(firstCall.title, `Deep Research — ${basename(dir)}`)
  } finally { cleanup(home); cleanup(dir) }
})

test('非目录：只 warn，不登记、不抛', async () => {
  const home = temp()
  const dir = temp()
  try {
    const file = join(dir, 'file.txt')
    writeFileSync(file, 'x')
    const { ctx, calls, logs } = fakeContext()
    await withEnv(workspaceEnv(file, home), () => runStartup(ctx, new AbortController().signal))
    assert.deepEqual(calls, [])
    assert.ok(logs.some(([, line]) => line.includes('工作区不可用')))
  } finally { cleanup(home); cleanup(dir) }
})

test('registry 缺席：只 warn，不抛', async () => {
  const home = temp()
  const dir = temp()
  try {
    const { ctx, logs } = fakeContext({ withRegistry: false })
    await withEnv(workspaceEnv(dir, home), () => runStartup(ctx, new AbortController().signal))
    assert.ok(logs.some(([, line]) => line.includes('workspaceRegistry')))
  } finally { cleanup(home); cleanup(dir) }
})

test('sessionController 在场：建 Lead 会话；env 来源也记录 last-used workspace/sessionId', async () => {
  const home = temp()
  const dir = temp()
  try {
    const { ctx, sessions, workspaceId } = fakeContext({ withSessions: true })
    await withEnv(workspaceEnv(dir, home), () => runStartup(ctx, new AbortController().signal))
    assert.deepEqual(sessions, [{ workspaceId, agentPreset: 'lead' }])
    const saved = readSavedSettings(home)
    assert.equal(saved.workspace, dir)
    assert.equal(saved.sessionId, 'session-test')
  } finally { cleanup(home); cleanup(dir) }
})

test('设置文件来源：建会话并回写 sessionId', async () => {
  const home = temp()
  const dir = temp()
  try {
    mkdirSync(join(home, 'deep-research'), { recursive: true })
    writeFileSync(join(home, 'deep-research', 'settings.json'),
      JSON.stringify({ schemaVersion: 2, workspace: dir, updatedAt: '2026-11-01T00:00:00.000Z' }))
    const { ctx, calls, sessions, workspaceId } = fakeContext({ withSessions: true })
    await withEnv({ DSH_HOME: home, DEEP_RESEARCH_WORKSPACE: undefined }, () => runStartup(ctx, new AbortController().signal))
    assert.equal(calls.length, 1)
    assert.deepEqual(sessions, [{ workspaceId, agentPreset: 'lead' }])
    const saved = readSavedSettings(home)
    assert.equal(saved.sessionId, 'session-test')
  } finally { cleanup(home); cleanup(dir) }
})

test('settings 权限与并发原子写：settings.json 与 .corrupt 均为 0600，同进程并发写零残留 .tmp', async () => {
  const home = temp()
  const dir = temp()
  try {
    const env = { DSH_HOME: home }
    await Promise.all([
      Promise.resolve().then(() => writeSettings({ workspace: dir, sessionId: 's-1' }, env)),
      Promise.resolve().then(() => writeSettings({ workspace: dir, sessionId: 's-2' }, env)),
    ])
    const settingsDir = join(home, 'deep-research')
    const settingsFile = join(settingsDir, 'settings.json')
    if (process.platform !== 'win32') {
      assert.equal(statSync(settingsFile).mode & 0o777, 0o600, 'settings.json 必须限制为 0600 权限')
    }
    assert.deepEqual(readdirSync(settingsDir).filter(f => f.endsWith('.tmp')), [], '原子写后不得残留 .tmp 文件')

    writeFileSync(settingsFile, '{bad-json', { mode: 0o644 })
    const res = readSettings(env)
    assert.equal(res.ok, false)
    assert.equal(res.reason, 'corrupt')
    assert.equal(readFileSync(settingsFile, 'utf8'), '{bad-json', '纯读 readSettings 不得改写或删除原设置文件')
    assert.equal(readdirSync(settingsDir).includes('settings.json.corrupt'), false, '纯读 readSettings 不得产生 .corrupt 写副作用')

    writeSettings({ workspace: dir, sessionId: 's-3' }, env)
    const corruptBackups = readdirSync(settingsDir).filter(f => f.startsWith('settings.json.corrupt.'))
    assert.equal(corruptBackups.length, 1, 'writeSettings 隔离坏文件后应生成唯一 settings.json.corrupt.<pid>-<uuid> 备份')
    const corruptBackupPath = join(settingsDir, corruptBackups[0]!)
    if (process.platform !== 'win32') {
      assert.equal(statSync(corruptBackupPath).mode & 0o777, 0o600, 'writeSettings 隔离坏文件后备份必须限制为 0600 权限')
    }
    assert.equal(readFileSync(corruptBackupPath, 'utf8'), '{bad-json')
  } finally { cleanup(home); cleanup(dir) }
})

test('优先级：env 压过设置文件；无会话时不写设置（三入口的顺序有机械判据）', async () => {
  const home = temp()
  const outside = temp()
  const fromEnv = mkdirSync(join(outside, 'env-dir'), { recursive: true })
  const fromSettings = mkdirSync(join(outside, 'settings-dir'), { recursive: true })
  mkdirSync(join(home, 'deep-research'), { recursive: true })
  const settingsFile = join(home, 'deep-research', 'settings.json')
  const saved = `${JSON.stringify({ schemaVersion: 2, workspace: fromSettings }, null, 2)}\n`
  writeFileSync(settingsFile, saved)
  const { ctx, calls } = fakeContext()
  try {
    await withEnv({ DSH_HOME: home, DEEP_RESEARCH_WORKSPACE: fromEnv }, () => runStartup(ctx, new AbortController().signal))
    assert.deepEqual(calls.map(call => call.path), [fromEnv], 'env 在场时必须用 env 的工作区')
    assert.equal(readFileSync(settingsFile, 'utf8'), saved, '无会话时 env 来源不写设置')
  } finally {
    cleanup(home)
    cleanup(outside)
  }
})

test('env 来源：同一工作区复用 saved sessionId；换工作区不复用', async () => {
  const home = temp()
  const first = temp()
  const second = temp()
  try {
    mkdirSync(join(home, 'deep-research'), { recursive: true })
    writeFileSync(join(home, 'deep-research', 'settings.json'),
      JSON.stringify({ schemaVersion: 2, workspace: first, sessionId: 'saved-session' }))

    const same = fakeContext({ withSessions: true })
    await withEnv(workspaceEnv(first, home), () => runStartup(same.ctx, new AbortController().signal))
    assert.deepEqual(same.sessions, [{ workspaceId: same.workspaceId, agentPreset: 'lead', sessionId: 'saved-session' }])

    const moved = fakeContext({ withSessions: true })
    await withEnv(workspaceEnv(second, home), () => runStartup(moved.ctx, new AbortController().signal))
    assert.deepEqual(moved.sessions, [{ workspaceId: moved.workspaceId, agentPreset: 'lead' }])
  } finally {
    cleanup(home)
    cleanup(first)
    cleanup(second)
  }
})

test('EXP-027 workspaceProblem：symlink 指向受保护目录（dshHome / home / packRoot）必须拒绝', async () => {
  const { workspaceProblem: checkWorkspaceProblem } = await import('../../../packages/deep-research-pack/src/startup/settings.ts')
  const base = temp()
  const dshHome = join(base, 'dsh-home')
  const home = join(base, 'user-home')
  const packRoot = join(base, 'pack-root')
  mkdirSync(dshHome, { recursive: true })
  mkdirSync(home, { recursive: true })
  mkdirSync(packRoot, { recursive: true })
  const symDsh = join(base, 'sym-dsh')
  const symPack = join(base, 'sym-pack')
  symlinkSync(dshHome, symDsh)
  symlinkSync(packRoot, symPack)
  try {
    assert.ok(checkWorkspaceProblem(symDsh, { home, dshHome }) !== null, 'symlink 指向 dshHome 须拒绝')
    assert.ok(checkWorkspaceProblem(symPack, { home, dshHome, packRoot }) !== null, 'symlink 指向 packRoot 须拒绝')
  } finally {
    cleanup(base)
  }
})

// 负例留证 2026-12-05：BUG-635——runStartup 忽略 workspaceRegistry.create 返回的规范 workspace.path，
// 仍拿 resolved.path（含 symlink/别名）调 sessions.create 与 settings.json，导致重开无法命中 savedSessionId。
// 红配方：把 sessions.create / previous.workspace 比对与 writeSettings 改回 resolved.path → 本例红。
test('BUG-635 runStartup：workspaceRegistry.create 返回规范路径后，复用匹配/sessions.create/writeSettings 均使用 canonical workspace.path', async () => {
  const home = temp()
  const base = temp()
  const realDir = join(base, 'real-ws')
  const linkDir = join(base, 'link-ws')
  mkdirSync(realDir, { recursive: true })
  symlinkSync(realDir, linkDir)
  try {
    mkdirSync(join(home, 'deep-research'), { recursive: true })
    writeFileSync(join(home, 'deep-research', 'settings.json'),
      JSON.stringify({ schemaVersion: 2, workspace: realDir, sessionId: 'saved-canonical-session' }))

    const sessions: unknown[] = []
    const sessionCtrl = {
      create: async (input: { sessionId?: string }) => {
        sessions.push(input)
        return { sessionId: input.sessionId ?? 'new-s' }
      },
    }
    const ctx = new Context()
    vi.spyOn(ctx.logger, 'info').mockImplementation(() => {})
    vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    ctx.provide('sessionController', sessionCtrl)
    ctx.provide('workspaceRegistry', {
      create: async () => makeWorkspaceStub({ id: 'ws-635', path: realDir, defaultEnvironmentId: 'env-635' }),
      get: () => undefined,
      environments: { mainDirectory: () => realDir },
    })
    await withEnv(workspaceEnv(linkDir, home), () => runStartup(ctx, new AbortController().signal))
    assert.deepEqual(sessions, [{ workspaceId: 'ws-635', agentPreset: 'lead', sessionId: 'saved-canonical-session' }],
      'sessions.create 必须用 registry 返回的 workspaceId 并命中 saved-canonical-session')
    const saved = readSavedSettings(home)
    assert.equal(saved.workspace, realDir, 'settings.json 须记录规范路径 realDir')
  } finally {
    cleanup(home)
    cleanup(base)
  }
})

test('Workspace v3 身份：saved workspaceId 优先（主目录已改/同目录多个 workspace），旧 v2 设置仍按路径首升', async () => {
  const home = temp()
  const oldRoot = temp()
  const oldPath = join(oldRoot, 'gone')
  const currentDir = temp()
  try {
    mkdirSync(join(home, 'deep-research'), { recursive: true })
    writeFileSync(join(home, 'deep-research', 'settings.json'), JSON.stringify({
      schemaVersion: 2,
      workspace: oldPath,
      workspaceId: 'ws-saved',
      sessionId: 's-saved',
    }))

    const sessions: unknown[] = []
    const ctx = new Context()
    vi.spyOn(ctx.logger, 'info').mockImplementation(() => {})
    vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    ctx.provide('sessionController', {
      create: async (input: unknown) => { sessions.push(input); return { sessionId: 'session-v3' } },
    })
    const saved = makeWorkspaceStub({ id: 'ws-saved', path: currentDir, defaultEnvironmentId: 'env-saved' })
    ctx.provide('workspaceRegistry', {
      create: async () => { throw new Error('create should not be called when saved workspaceId resolves') },
      get: (id: string) => id === 'ws-saved' ? saved : undefined,
      environments: { mainDirectory: () => currentDir },
    })

    await withEnv({ DSH_HOME: home, DEEP_RESEARCH_WORKSPACE: undefined }, () => runStartup(ctx, new AbortController().signal))
    assert.deepEqual(sessions, [{ workspaceId: 'ws-saved', agentPreset: 'lead', sessionId: 's-saved' }])
    const after = readSavedSettings(home)
    assert.equal(after.workspaceId, 'ws-saved')
    assert.equal(after.workspace, currentDir, '主目录已改时按 workspaceId 取当前环境主目录')
    assert.equal(after.sessionId, 'session-v3')
  } finally {
    cleanup(home)
    cleanup(oldRoot)
    cleanup(currentDir)
  }
})

// 负例留证 2026-12-05：BUG-605 兄弟面——readSettings 直接 JSON.parse(raw) 未剥离 UTF-8 BOM，
// 导致带 BOM 的 settings.json 被误判 corrupt。红配方：去掉 src/startup/settings.ts 的 stripBom() → 本例红。
test('readSettings：允许带 UTF-8 BOM 前缀的 settings.json，不误判 corrupt（BUG-605 兄弟面）', () => {
  const home = temp()
  try {
    mkdirSync(join(home, 'deep-research'), { recursive: true })
    writeFileSync(
      join(home, 'deep-research', 'settings.json'),
      `\uFEFF${JSON.stringify({ schemaVersion: 2, workspace: '/tmp/ws-bom', sessionId: 's-bom' })}`,
      'utf8',
    )
    const res = readSettings({ DSH_HOME: home })
    assert.equal(res.ok, true, `UTF-8 BOM settings.json 必须正常解析: ${JSON.stringify(res)}`)
    if (res.ok) {
      assert.equal(res.value.workspace, '/tmp/ws-bom')
      assert.equal(res.value.sessionId, 's-bom')
    }
  } finally {
    cleanup(home)
  }
})

// 负例留证 2026-12-13：BUG-802——runStartup 对 env 覆盖无差别 writeSettings，临时试用会覆写持久
// workspace/sessionId；resolveDshHome/resolveStartupWorkspace 未展开 `~/`。红配方：恢复无条件写 + 去
// expandHomePath → 下方 saved 与 tilde 断言红。
test('BUG-802：env 临时覆盖其他工作区不覆写持久设置；~/ 正确展开', async () => {
  const home = temp()
  const savedWs = temp()
  const overrideWs = temp()
  try {
    mkdirSync(join(home, 'deep-research'), { recursive: true })
    const settingsFile = join(home, 'deep-research', 'settings.json')
    const saved = `${JSON.stringify({ schemaVersion: 2, workspace: savedWs, sessionId: 'sess-persistent' }, null, 2)}\n`
    writeFileSync(settingsFile, saved)
    const { ctx, sessions, workspaceId } = fakeContext({ withSessions: true })
    await withEnv(workspaceEnv(overrideWs, home), () => runStartup(ctx, new AbortController().signal))
    assert.deepEqual(sessions, [{ workspaceId, agentPreset: 'lead' }])
    assert.equal(readFileSync(settingsFile, 'utf8'), saved, '临时 env 工作区不得覆写持久设置')

    const { resolveDshHome } = await import('../../../packages/deep-research-pack/src/startup/settings.ts')
    const fakeHome = temp()
    try {
      assert.equal(resolveDshHome({ HOME: fakeHome, DSH_HOME: '~/.dsh-custom' }), join(fakeHome, '.dsh-custom'))
      const resolved = resolveStartupWorkspace({ HOME: fakeHome, DEEP_RESEARCH_WORKSPACE: '~/my-ws' }, { home: fakeHome, dshHome: fakeHome })
      assert.equal(resolved?.path, join(fakeHome, 'my-ws'))
    } finally { cleanup(fakeHome) }
  } finally {
    cleanup(home); cleanup(savedWs); cleanup(overrideWs)
  }
})

test('BUG-802 负控：env 指向同一工作区仍可更新 sessionId；首次运行仍落盘', async () => {
  const home = temp()
  const ws = temp()
  try {
    mkdirSync(join(home, 'deep-research'), { recursive: true })
    writeFileSync(join(home, 'deep-research', 'settings.json'),
      JSON.stringify({ schemaVersion: 2, workspace: ws, sessionId: 'old' }))
    const same = fakeContext({ withSessions: true })
    await withEnv(workspaceEnv(ws, home), () => runStartup(same.ctx, new AbortController().signal))
    assert.deepEqual(same.sessions, [{ workspaceId: same.workspaceId, agentPreset: 'lead', sessionId: 'old' }])
    assert.equal(readSavedSettings(home).sessionId, 'session-test', '同一工作区允许更新 sessionId')

    const freshHome = temp()
    const freshWs = temp()
    try {
      const fresh = fakeContext({ withSessions: true })
      await withEnv(workspaceEnv(freshWs, freshHome), () => runStartup(fresh.ctx, new AbortController().signal))
      assert.equal(readSavedSettings(freshHome).workspace, freshWs, '首次 env 运行仍应落盘')
    } finally { cleanup(freshHome); cleanup(freshWs) }
  } finally { cleanup(home); cleanup(ws) }
})

// 负例留证 2026-12-20：BUG-881——workspaceRegistry.create 返回带 id 的 Workspace 后，旧 boot 仍只传
// cwd 调 sessions.create，vendor 仅 workspaceId 时 attachSession → 启动 Lead 脱离工作区分组。
test('BUG-881 runStartup：registry 返回 workspace.id 时 sessions.create 传 workspaceId 而非 cwd', async () => {
  const home = temp()
  const dir = temp()
  try {
    const sessions: Array<Record<string, unknown>> = []
    const ctx = new Context()
    vi.spyOn(ctx.logger, 'info').mockImplementation(() => {})
    vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    ctx.provide('sessionController', {
      create: async (input: Record<string, unknown>) => { sessions.push(input); return { sessionId: 'session-ws-881' } },
    })
    ctx.provide('workspaceRegistry', {
      create: async () => makeWorkspaceStub({ id: 'ws-881', path: dir, defaultEnvironmentId: 'env-881' }),
      get: () => undefined,
      environments: { mainDirectory: () => dir },
    })
    await withEnv(workspaceEnv(dir, home), () => runStartup(ctx, new AbortController().signal))
    assert.deepEqual(sessions, [{ workspaceId: 'ws-881', agentPreset: 'lead' }],
      '有 workspace.id 时只传 workspaceId（vendor 禁止 workspaceId 与 cwd 并存）')
    assert.equal(readSavedSettings(home).workspace, dir)
  } finally { cleanup(home); cleanup(dir) }
})

// 负例留证 2026-12-20：BUG-881——sessions.create await 返回后未再查 cancelled()，
// HMR dispose/取消仍写 settings 把已取消会话钉成 last-used。
test('BUG-881 runStartup：sessions.create 在取消后才返回 → 不写 settings', async () => {
  const home = temp()
  const dir = temp()
  try {
    let entered: (() => void) | undefined
    let release: ((value: { sessionId: string }) => void) | undefined
    const started = new Promise<void>((resolve) => { entered = resolve })
    const gate = new Promise<{ sessionId: string }>((resolve) => { release = resolve })
    const ctx = new Context()
    vi.spyOn(ctx.logger, 'info').mockImplementation(() => {})
    vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    ctx.provide('sessionController', {
      create: async () => { entered?.(); return await gate },
    })
    ctx.provide('workspaceRegistry', {
      create: async () => makeWorkspaceStub({ id: 'ws-881-cancel', path: dir, defaultEnvironmentId: 'env-881-cancel' }),
      get: () => undefined,
      environments: { mainDirectory: () => dir },
    })
    const controller = new AbortController()
    const run = withEnv(workspaceEnv(dir, home), () => runStartup(ctx, controller.signal))
    await started
    controller.abort()
    release?.({ sessionId: 'cancelled-session' })
    await run
    assert.equal(existsSync(join(home, 'deep-research', 'settings.json')), false, '取消后的 create 返回不得写 settings')
  } finally { cleanup(home); cleanup(dir) }
})

// 负例留证 2026-12-22：BUG-1001 — workspaceProblem 在大小写不敏感 FS 上被改写大小写绕过。
test('BUG-1001 workspaceProblem：HOME / DSH_HOME / packRoot 在大小写不敏感文件系统下仍被拦截', () => {
  if (process.platform === 'darwin' || process.platform === 'win32') {
    const dir = temp()
    try {
      const upper = dir.toUpperCase()
      if (existsSync(upper)) {
        assert.notEqual(workspaceProblem(upper, { home: dir }), null, '大小写变体不得绕过 HOME 保护')
        assert.notEqual(workspaceProblem(upper, { dshHome: dir }), null, '大小写变体不得绕过 DSH_HOME 保护')
        assert.notEqual(workspaceProblem(upper, { packRoot: dir }), null, '大小写变体不得绕过 packRoot 保护')
      }
      const other = temp()
      try {
        assert.equal(workspaceProblem(other, { home: dir, dshHome: join(dir, '.dsh'), packRoot: join(dir, 'pack') }), null)
      } finally { cleanup(other) }
    } finally { cleanup(dir) }
  }
})

// 负例留证 2026-12-22：BUG-1019 — resolveStartupWorkspace 须透传 env 中的 HOME/DSH_HOME 并 trim 环境变量路径。
test('BUG-1019 resolveStartupWorkspace：透传注入 env 的受保护目录并 trim 环境变量路径', () => {
  const dir = temp()
  try {
    const blocked = resolveStartupWorkspace({ HOME: dir, DSH_HOME: dir, DEEP_RESEARCH_WORKSPACE: dir }, {})
    assert.ok(blocked !== null && blocked.problem !== null, '注入 env 中 HOME/DSH_HOME 等于工作区必须被拒绝')

    const ws = join(dir, 'ws')
    mkdirSync(ws)
    const trimmed = resolveStartupWorkspace({ HOME: join(dir, 'other-home'), DSH_HOME: join(dir, 'other-dsh'), DEEP_RESEARCH_WORKSPACE: `  ${ws}  ` }, {})
    assert.ok(trimmed !== null)
    assert.equal(trimmed.path, ws, '环境变量路径须先 trim 再 resolve')
    assert.equal(trimmed.problem, null)
  } finally { cleanup(dir) }
})

// 负例留证 2026-12-22：BUG-1020 — quarantineCorrupt 不得覆写或 chmod 已存在的 .corrupt symlink 目标。
test('BUG-1020 readSettings(quarantineCorrupt)：.corrupt 为 symlink 时不得覆写或修改目标文件', () => {
  const home = temp()
  const victim = join(home, 'victim.txt')
  const dir = join(home, 'deep-research')
  mkdirSync(dir, { recursive: true })
  writeFileSync(victim, 'DO-NOT-TOUCH', { mode: 0o644 })
  writeFileSync(join(dir, 'settings.json'), '{corrupt-json')
  symlinkSync(victim, join(dir, 'settings.json.corrupt'))
  try {
    const res = readSettings({ DSH_HOME: home }, { quarantineCorrupt: true })
    assert.equal(res.ok, false)
    assert.equal(readFileSync(victim, 'utf8'), 'DO-NOT-TOUCH', 'symlink 目标不得被覆写')
  } finally { cleanup(home) }
})

// 负例留证 2026-12-23：BUG-1082 — 悬垂 symlink 锁或锁超时绝不得无锁穿透覆写 settings.json。
test('BUG-1082 writeSettings：悬垂 symlink 锁文件必须 fail-closed 抛错且不覆写 settings.json', () => {
  const home = temp()
  const dir = join(home, 'deep-research')
  mkdirSync(dir, { recursive: true })
  const original = JSON.stringify({ schemaVersion: 2, workspace: '/keep-me' })
  writeFileSync(join(dir, 'settings.json'), original)
  symlinkSync(join(home, 'nonexistent-lock-target'), join(dir, 'settings.json.lock'))
  try {
    assert.throws(
      () => writeSettings({ workspace: '/overwritten-lockless' }, { DSH_HOME: home }),
      /锁|symlink/i,
      '悬垂 symlink 锁必须拒绝写入',
    )
    assert.equal(readFileSync(join(dir, 'settings.json'), 'utf8'), original, 'settings.json 不得被无锁修改')
  } finally { cleanup(home) }
})

// 负例留证 2026-12-23：BUG-1087 — readSettings 必须拒收含重复键的 settings.json。
test('BUG-1087 readSettings：含重复键的 settings.json 判 corrupt', () => {
  const home = temp()
  const dir = join(home, 'deep-research')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'settings.json'), '{"schemaVersion":2,"workspace":"/a","workspace":"/b"}')
  try {
    const res = readSettings({ DSH_HOME: home })
    assert.equal(res.ok, false)
    if (!res.ok) assert.equal(res.reason, 'corrupt')
  } finally { cleanup(home) }
})

// 负例留证 2026-12-23：BUG-1141 — startup/settings 拒收 symlink settings.json 且不读取/不改权限。
test('BUG-1141: startup/settings refuses symlink settings.json without reading or chmodding target', () => {
  const dir = temp()
  try {
    const dshHome = join(dir, 'home')
    mkdirSync(join(dshHome, 'deep-research'), { recursive: true })
    const victim = join(dir, 'victim.txt')
    writeFileSync(victim, 'not valid json secret')
    chmodSync(victim, 0o644)
    symlinkSync(victim, join(dshHome, 'deep-research', 'settings.json'))
    assert.throws(() => writeSettings({ workspace: '/tmp/ws' }, { DSH_HOME: dshHome }))
    assert.equal((statSync(victim).mode & 0o777).toString(8), '644')
    assert.equal(readFileSync(victim, 'utf8'), 'not valid json secret')
  } finally { cleanup(dir) }
})
