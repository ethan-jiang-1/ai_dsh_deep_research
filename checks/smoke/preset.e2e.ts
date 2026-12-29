#!/usr/bin/env node
// preset.e2e.ts — L1 真挂载冒烟。
import { withModelKey } from '../lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc, readLatestStartupLogTail } from '../lib/shared/web-harness.ts'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, workerPresets } from '../lib/shared/roles.ts'
import { reclaimPort } from '../lib/harness/port-reclaim.ts'
import { createE2ESandbox } from '../lib/harness/e2e-sandbox.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../lib/harness/vendor-artifacts.ts'
import { baselinePreflight } from '../lib/harness/baseline-preflight.ts'
import { arrayOf } from '../lib/shared/unknown-readers.ts'
import { argvValue } from '../lib/shared/cli-entry.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const PRESETS = join(PACK, 'presets')
const ROLES = presetRoles(ROOT)
const WORKERS = workerPresets(ROOT)
const OVERLAY = join(ROOT, 'tools', 'record', 'research.overlay.yml')
const asRecord = (value: unknown): Record<string, unknown> | null => (
  value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null
)
const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) || '')
const fieldOf = (value: unknown, key: string): unknown => (
  value !== null && typeof value === 'object' && key in value ? Reflect.get(value, key) : undefined
)
const isTrue = (value: unknown): boolean => typeof value === 'boolean' && value
const PORT = Number(argvValue('port', '3099'))
const PROFILE = argvValue('profile', 'web')
const NO_PATCH = process.argv.includes('--no-patch')
const BOOT_TIMEOUT_MS = 120_000
const REQUEST_TIMEOUT_MS = 15_000
const status = { failed: false }
const step = (ok: boolean, label: string, hint = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) { status.failed = true; if (hint) console.log(`      → ${hint}`) }
}
step(existsSync(join(PACK, 'cordis.patch.yml')), 'pack: cordis.patch.yml 存在')
for (const r of ROLES) {
  step(
    existsSync(join(PACK, 'presets', `${r}.patch.yml`)),
    `pack: presets/${r}.patch.yml（0.1.7 preset 行）`,
  )
  const skills = join(PACK, 'presets', r, 'skills')
  step(existsSync(skills) && readdirSync(skills).length > 0, `pack: presets/${r} skills 非空`)
}
for (const w of WORKERS) {
  step(existsSync(join(PACK, 'workers', `${w}.patch.yml`)), `pack: workers/${w}.patch.yml（D47 worker profile）`)
}
const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!home) {
  console.error('preset.e2e: 需要 DSH_HOME（先 source tools/env.sh）——按 verdict 契约 exit 2（未跑，不是断言红）')
  process.exit(2)
}
const dshSrc = process.env.DSH_SRC ?? ROOT // 本仓根 = 安装锚（vendor/dsh submodule 在 workspace）
const bin = join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
{
  const mount = baselinePreflight(ROOT).find(row => row.id === 'mount')
  if (mount === undefined || !mount.runnable) {
    console.error(`preset.e2e: 挂载前置未齐——缺 ${mount?.missing.join('、') ?? '（mount 预检行缺失）'}`)
    if (mount !== undefined && mount.remedy !== '') console.error(mount.remedy)
    process.exit(2)
  }
  step(true, 'env: 挂载前置齐（vendor 产物 + native addon + CLI 基线 + DSH_HOME）')
}
if (process.env.DSH_SMOKE_REAL !== '1') {
  console.log(status.failed ? '\npreset.e2e: 预检未全绿（见上）' : '\npreset.e2e: 预检绿（真挂载档：DSH_SMOKE_REAL=1）')
  process.exit(status.failed ? 1 : 0)
}
{
  const va = assertVendorArtifacts(dshSrc)
  if (!va.ok) {
    console.error(`boot 前自检红：vendor 构建产物缺失（${va.missing.join('、')}）`)
    console.error(ARTIFACT_REMEDY)
    process.exit(2)
  }
}
if (status.failed) {
  console.error('preset.e2e: 预检未过，真会话档不启动')
  process.exit(1)
}
step(existsSync(bin), `env: 机制基线源码在位（${bin}）`, '检查 DSH_SRC / vendor/dsh submodule（基线 = 本仓 vendor 钉 tag）')
const roleSkills = (role: string): string[] => readdirSync(join(PRESETS, role, 'skills'), { withFileTypes: true })
  .filter(e => e.isDirectory()).map(e => e.name).sort()
const unionSkills = (roles: readonly string[]): string[] => [...new Set(roles.flatMap(role => roleSkills(role)))].sort()
const LEAD_SKILLS = roleSkills('lead')
const workerSkillRoles = (id: string): string[] => {
  const raw = readFileSync(join(PACK, 'workers', `${id}.patch.yml`), 'utf8')
  return [...new Set([...raw.matchAll(/presets\/([a-z0-9-]+)\/skills/g)].map(match => match[1] ?? ''))].sort()
};
const expectedSkills = (id: string): string[] => id === 'lead'
  ? LEAD_SKILLS
  : WORKERS.includes(id) ? unionSkills(workerSkillRoles(id)) : roleSkills(id)
const sleep = (ms: number): Promise<unknown> => new Promise(r => { setTimeout(r, ms) })
const createRpc: (options: Parameters<typeof makeRpc>[0]) => ReturnType<typeof makeRpc> = makeRpc
const rpc = createRpc({
  prefix: 'smoke-',
  timeoutMs: REQUEST_TIMEOUT_MS,
  errorOf: (endpoint: string, body: unknown) => {
    const message = asRecord(asRecord(asRecord(body)?.result)?.error)?.message
    const detail = message === undefined || message === null ? JSON.stringify(body).slice(0, 200) : textOf(message)
    return `${endpoint} 失败: ${detail}`
  },
})
const sandbox = createE2ESandbox({
  root: ROOT,
  label: 'preset-e2e',
  sourceHome: home,
  profiles: NO_PATCH && existsSync(join(home, 'profiles', PROFILE)) ? [PROFILE] : [],
  credentials: false,
})
const bootHome = sandbox.home
const boot = async () => {
  let child = null
  try {
    const booted = await bootWeb({
      bin, cwd: dshSrc, profile: PROFILE, patchPath: NO_PATCH ? null : OVERLAY, port: PORT,
      env: withModelKey({ DSH_HOME: bootHome }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 800,
    })
    child = booted.child
    return { child: booted.child, token: booted.token }
  } catch (e) {
    if (child !== null) {
      try { if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL') } catch { child.kill('SIGKILL') }
    }
    const leak = await reclaimPort(PORT)
    if (leak !== null) console.error(`[preset.e2e] ${leak}`)
    const startupTail = readLatestStartupLogTail(bootHome)
    if (startupTail !== null) console.error(startupTail)
    throw e
  }
}
const failures: string[] = []
const check = (label: string, fn: () => unknown): Promise<void> => Promise.resolve().then(fn).then(
  () => { console.log(`  PASS ${label}`) },
  (error: unknown) => {
    const message = error instanceof Error ? error.message : textOf(error)
    failures.push(`${label}: ${message}`)
    console.log(`  FAIL ${label}: ${message}`)
  },
)
const SMOKE_CWD = sandbox.workspace
const { child, token } = await boot()
const serverOutput: string[] = []
const captureServerOutput = (chunk: unknown): void => {
  serverOutput.push(String(chunk))
  if (serverOutput.length > 400) serverOutput.shift()
}
child.stdout.setEncoding('utf8')
child.stderr.setEncoding('utf8')
child.stdout.on('data', captureServerOutput)
child.stderr.on('data', captureServerOutput)
try {
  const base = `http://127.0.0.1:${String(PORT)}`
  const cookie = await authenticate(base, token)
  await check('boot 页模块表含本包 client 行（served）', async () => {
    const bootPage = await fetch(base, { headers: { cookie }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    if (!bootPage.ok) throw new Error(`boot 页 HTTP ${bootPage.status}`)
    const bootHtml = await bootPage.text()
    if (!(bootHtml.includes('dsh-deep-research-pack/client.js') || bootHtml.includes('"dsh-deep-research-pack"')))
      throw new Error('模块表未枚举本包 client 半（served 缺席——host healthy, UI empty 的装配面形态）')
  });
  const waitGatewayReady = async (): Promise<void> => {
    const deadline = Date.now() + 30_000
    for (;;) {
      try {
        await rpc(base, cookie, 'pluginInventory/list', {})
        return
      } catch (error) {
        const message = error instanceof Error ? error.message : textOf(error)
        if (!message.includes('strict definition was withdrawn') || Date.now() >= deadline) return
        await sleep(250)
      }
    }
  }
  await waitGatewayReady()
  await check('pluginInventory/list：本包全部激活且零 broken preset', async () => {
    const inv = await rpc(base, cookie, 'pluginInventory/list', {})
    const entries = arrayOf(fieldOf(inv, 'entries'))
    if (entries.length === 0) throw new Error('pluginInventory/list 返回空条目表')
    const packEntries = entries.filter(e => typeof fieldOf(e, 'moduleName') === 'string' && String(fieldOf(e, 'moduleName')).startsWith('dsh-deep-research-pack'))
    if (packEntries.length === 0) throw new Error('pluginInventory/list 未列示任何 dsh-deep-research-pack 条目')
    const badPack = packEntries.filter(e => isTrue(fieldOf(e, 'enabled')) && (fieldOf(e, 'fiberPhase') !== 'active' || fieldOf(e, 'diagnostic') !== undefined || fieldOf(fieldOf(e, 'meta'), 'error') !== undefined))
    if (badPack.length > 0) {
      throw new Error(`本包运行态条目未全激活：${badPack.map(e => `${textOf(fieldOf(e, 'entryId'))}:${textOf(fieldOf(e, 'moduleName'))}=${textOf(fieldOf(e, 'fiberPhase'))}(${textOf(fieldOf(e, 'diagnostic') ?? fieldOf(fieldOf(e, 'meta'), 'error'))})`).join('; ')}`)
    }
    const failingHost = entries.filter(e => isTrue(fieldOf(e, 'enabled')) && (fieldOf(e, 'fiberPhase') === 'failed' || fieldOf(e, 'fiberPhase') === 'pending'))
    if (failingHost.length > 0) {
      throw new Error(`存在启用但未就绪的宿主条目：${failingHost.map(e => `${textOf(fieldOf(e, 'entryId'))}=${textOf(fieldOf(e, 'fiberPhase'))}`).join(', ')}`)
    }
    const brokenPresets = arrayOf(fieldOf(inv, 'agentPresets')).filter(p => [...ROLES, ...WORKERS].includes(String(fieldOf(p, 'id'))) && fieldOf(p, 'broken') !== undefined)
    if (brokenPresets.length > 0) {
      throw new Error(`存在 broken preset：${brokenPresets.map(p => `${textOf(fieldOf(p, 'id'))}:${textOf(fieldOf(p, 'broken'))}`).join('; ')}`)
    }
  })
  const roster = await rpc(base, cookie, 'agentPresets/list', {})
  const presets = arrayOf(fieldOf(roster, 'presets'))
  for (const id of [...ROLES, ...WORKERS]) {
    await check(`roster 含 ${id}`, () => {
      const row = presets.find(p => fieldOf(p, 'id') === id)
      if (row === undefined) throw new Error(`roster 里没有 ${id}（共 ${presets.length} 条）`)
      const broken = fieldOf(row, 'broken')
      if (broken !== undefined) throw new Error(`preset 被标 broken：${textOf(broken).slice(0, 160)}`)
    });
  }
  const sessionIds = new Map<string, string>()
  for (const id of [...ROLES, ...WORKERS]) {
    await check(`session/create 挂上 ${id}`, async () => {
      const created = await rpc(base, cookie, 'session/create', { request: { cwd: SMOKE_CWD, agentPreset: id } })
      if (fieldOf(created, 'agentPreset') !== id) throw new Error(`返回的 preset 不是 ${id}：${JSON.stringify(created).slice(0, 200)}`)
      const sessionId = fieldOf(created, 'id') ?? fieldOf(created, 'sessionId')
      if (typeof sessionId !== 'string') throw new Error(`session/create 没返回会话 id：${JSON.stringify(created).slice(0, 200)}`)
      sessionIds.set(id, sessionId)
    });
  }
  for (const id of [...ROLES, ...WORKERS]) {
    const label = WORKERS.includes(id)
      ? `${id} 看见角色 skills（D47 worker）`
      : `${id} 只看见自己的 skills`
    await check(label, async () => {
      const sessionId = sessionIds.get(id)
      if (sessionId === undefined) throw new Error('没有会话 id（上一步未通过）')
      const value = await rpc(base, cookie, 'skills/list', { request: { sessionId } })
      const actual = arrayOf(fieldOf(value, 'skills')).map(s => String(fieldOf(s, 'name'))).sort()
      const expected = expectedSkills(id)
      const extra = actual.filter((n: string) => !expected.includes(n))
      const missing = expected.filter((n: string) => !actual.includes(n))
      if (extra.length > 0) throw new Error(`看见了不该看的 skill：${extra.join(', ')}`)
      if (missing.length > 0) throw new Error(`skill 缺席：${missing.join(', ')}`)
    });
  }
  await check('pluginInventory/list（挂载后）：方法库写工具严格按 preset 物理隔离', async () => {
    const postInv = await rpc(base, cookie, 'pluginInventory/list', {})
    const hostMethodRows = arrayOf(fieldOf(postInv, 'entries')).filter(
      e => fieldOf(e, 'moduleName') === 'dsh-deep-research-pack/method-library-tool',
    )
    if (hostMethodRows.length > 0) {
      throw new Error(`根宿主不应全局挂载 method-library-tool：${hostMethodRows.map(e => textOf(fieldOf(e, 'entryId'))).join(', ')}`)
    }
    const presetGroups = arrayOf(fieldOf(postInv, 'agentPresets'))
    const byId = new Map<string, unknown>(presetGroups.map(p => [String(fieldOf(p, 'id')), p]))
    for (const id of [...ROLES, ...WORKERS]) {
      const group = byId.get(id)
      if (group === undefined) throw new Error(`pluginInventory/list.agentPresets 缺席 ${id}`)
      const rows = arrayOf(fieldOf(group, 'rows'))
      const toolRows = rows.filter(r => fieldOf(r, 'moduleName') === 'dsh-deep-research-pack/method-library-tool')
      if (id === 'lead') {
        const hit = toolRows.find(r => fieldOf(r, 'entryId') === 'lead-method-library-tool')
        if (hit === undefined || fieldOf(hit, 'enabled') !== true || fieldOf(hit, 'fiberPhase') !== 'active') {
          throw new Error(`lead 未以 active 状态挂载 lead-method-library-tool：${JSON.stringify(toolRows)}`)
        }
        if (toolRows.some(r => fieldOf(r, 'entryId') === 'method-library-tool')) {
          throw new Error(`lead 不得挂载 Method Editor 的 method-library-tool：${JSON.stringify(toolRows)}`)
        }
      } else if (id === 'method-editor') {
        const hit = toolRows.find(r => fieldOf(r, 'entryId') === 'method-library-tool')
        if (hit === undefined || fieldOf(hit, 'enabled') !== true || fieldOf(hit, 'fiberPhase') !== 'active') {
          throw new Error(`method-editor 未以 active 状态挂载 method-library-tool：${JSON.stringify(toolRows)}`)
        }
        if (toolRows.some(r => fieldOf(r, 'entryId') === 'lead-method-library-tool')) {
          throw new Error(`method-editor 不得挂载 lead-method-library-tool：${JSON.stringify(toolRows)}`)
        }
      } else if (toolRows.length > 0) {
        throw new Error(`${id} 不得挂载 method-library-tool：${JSON.stringify(toolRows)}`)
      }
    }
  })
  await check('--dump-config-schema：有效 JSON Schema 且本包零配置模式错误', () => {
    const schemaArgs = ['--import', 'tsx/esm', bin, '--profile', PROFILE, ...(NO_PATCH ? [] : ['--patch', OVERLAY]), '--dump-config-schema']
    const res = spawnSync(process.execPath, schemaArgs, {
      cwd: dshSrc,
      env: withModelKey({ DSH_HOME: bootHome }),
      encoding: 'utf8',
      timeout: 60_000,
      maxBuffer: 16 * 1024 * 1024,
    })
    if (res.error) throw res.error
    if (res.status !== 0 && res.status !== 1) {
      throw new Error(`--dump-config-schema 异常退出 code=${String(res.status)}：${(res.stderr || '').slice(-400)}`)
    }
    let schema: unknown
    try {
      schema = JSON.parse(res.stdout || '')
    } catch (parseErr) {
      throw new Error(`--dump-config-schema stdout 不是合法 JSON（exit=${res.status}）：${(res.stderr || '').slice(-400)}`, { cause: parseErr })
    }
    const xCordis = asRecord(fieldOf(schema, 'x-cordis'))
    if (typeof fieldOf(schema, '$schema') !== 'string' || xCordis === null || !Array.isArray(fieldOf(xCordis, 'entries'))) {
      throw new Error('--dump-config-schema 缺少 $schema 或 x-cordis.entries 元数据')
    }
    const rawEntries = arrayOf(fieldOf(xCordis, 'entries')).map(entry => asRecord(entry))
    if (rawEntries.some(entry => entry === null)) throw new Error('--dump-config-schema entries 含非对象条目')
    const entries = rawEntries.filter((entry): entry is Record<string, unknown> => entry !== null)
    const entryByPath = new Map<string, Record<string, unknown>>(entries.map(entry => [textOf(fieldOf(entry, 'path')), entry]))
    const entryById = new Map<string, Record<string, unknown>>(entries.map(entry => [textOf(fieldOf(entry, 'id')), entry]))
    const expectedIds = [
      'research-fetch-fallback',
      'research-content',
      'research-defaults',
      'research-client',
      'research-startup',
      'research-guards',
      ...[...ROLES, ...WORKERS].map(id => `preset-${id}`),
    ]
    const missingEntries = expectedIds.filter(id => !entryById.has(id))
    if (missingEntries.length > 0) {
      throw new Error(`schema entries 缺席本包条目：${missingEntries.join(', ')}`)
    }
    if (fieldOf(entryById.get('research-fetch-fallback'), 'status') !== 'schema') {
      throw new Error(`research-fetch-fallback schema status=${textOf(fieldOf(entryById.get('research-fetch-fallback'), 'status'))}`)
    }
    const diags = arrayOf(fieldOf(xCordis, 'diagnostics')).map(d => asRecord(d))
    if (diags.some(d => d === null)) throw new Error('--dump-config-schema diagnostics 含非对象条目')
    const badDiags = diags.filter((d) => {
      if (d === null) return false
      const target = entryByPath.get(textOf(fieldOf(d, 'path')))
      const targetName = fieldOf(target, 'name')
      if (typeof targetName === 'string' && targetName.startsWith('dsh-deep-research-pack')) return true
      if (fieldOf(d, 'level') !== 'error') return false
      const message = fieldOf(d, 'message')
      const isCarrierQuirk = typeof message === 'string' && message.includes('unrecognized Loader tree carrier')
      const isKnownPresetTreeQuirk = targetName === '@deepseek-ai/dsh-agent-preset' && isCarrierQuirk
      const isKnownCuaTreeQuirk = targetName === '@deepseek-ai/dsh-cua/runtime-group' && isCarrierQuirk
      return !(isKnownPresetTreeQuirk || isKnownCuaTreeQuirk)
    })
    if (badDiags.length > 0) {
      const describe = (d: Record<string, unknown> | null): string => {
        const path = textOf(fieldOf(d, 'path'))
        const entry = entryByPath.get(path)
        const id = entry === undefined ? '?' : textOf(fieldOf(entry, 'id'))
        return `${textOf(fieldOf(d, 'level'))}:${path}:${id}:${textOf(fieldOf(d, 'message'))}`
      }
      throw new Error(`schema 存在本包或非预期错误诊断：${badDiags.map(describe).join('; ')}`)
    }
    if (isTrue(fieldOf(xCordis, 'complete')) && res.status !== 0) {
      throw new Error(`complete=true 但 exit=${res.status}: ${(res.stderr || '').slice(-300)}`)
    }
  })
} finally {
  try { if (child.pid !== undefined) process.kill(-child.pid, 'SIGTERM'); else child.kill('SIGTERM') } catch { child.kill('SIGTERM') }
  await sleep(300)
  try { if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL') } catch { child.kill('SIGKILL') }
  const leak = await reclaimPort(PORT)
  if (leak !== null) { failures.push(leak); console.log(`  FAIL ${leak}`) }
  if (failures.length > 0) {
    const startupTail = readLatestStartupLogTail(bootHome)
    if (startupTail !== null) console.error(startupTail)
    if (serverOutput.length > 0) console.error(`\n[preset.e2e] web 输出尾部：\n${serverOutput.join('').slice(-6000)}`)
  }
}
console.log(failures.length === 0
  ? `\npreset.e2e: ALL PASS（${ROLES.length} 个角色 + ${WORKERS.length} 个 worker profile 全部真挂载绿）`
  : `\npreset.e2e: ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
process.exit(failures.length === 0 ? 0 : 1)
