#!/usr/bin/env node
// preset.e2e.ts — L1 真挂载冒烟。
// keyless 预检档（默认）：环境/安装形状断言，不发任何请求。
// 真会话档（DSH_SMOKE_REAL=1）：boot 真 web（钉 tag 源码基线 + 源码域 overlay），
//   boot 页模块表行断言 → roster 断言 → 逐角色 session/create 真挂载 → skills 硬隔离断言。
//   全程 keyless（组合与冷读，无模型调用）——session/create 才会触发行 config 校验，roster/dump
//   看不见（company postmortem 0001：挂载失败只有真会话抓得到，UI 还吞错）。
//   模块表行断言（company postmortem 0002 guardrail 的移植）：fetch boot 页断言本包 client 行
//   在场（served）——行没编进模块表 = client 半静默不存在。served ≠ loadable，真装载归
//   client-load.entry（源码域真浏览器）；安装域经 release.entry ⑤ 委托本脚本覆盖。
//
// 前置：DSH_HOME 已设（source tools/env.sh）；DSH_SRC 默认本仓根（vendor/dsh submodule）。
//   钉 tag 源码基线 + tsx 解析树——机制权威）。
// 用法：source tools/env.sh && DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts [--port 3099]

import { withModelKey } from '../lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc, readLatestStartupLogTail } from '../lib/shared/web-harness.ts'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, workerPresets } from '../lib/shared/roles.ts'
import { reclaimPort } from '../lib/harness/port-reclaim.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../lib/harness/vendor-artifacts.ts'
import { baselinePreflight } from '../lib/harness/baseline-preflight.ts'
import { arrayOf } from '../lib/shared/unknown-readers.ts'
import { argvValue } from '../lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const PRESETS = join(PACK, 'presets')
// 角色清单事实源 = 盘上 presets/ 目录（§3.2；硬编码清单被 verify role-list-sync 咬）
const ROLES = presetRoles(ROOT)
const WORKERS = workerPresets(ROOT)
const OVERLAY = join(ROOT, 'tools', 'record', 'research.overlay.yml')

/** 值树 → 记录（非对象 = null）：读 RPC 失败体等外部 JSON 用。
 *  保留本地实现（不换 unknown-readers.recordOf）：返回 `Object.fromEntries` 浅拷贝而非原对象引用，换正本会改对象身份。 */
const asRecord = (value: unknown): Record<string, unknown> | null => (
  value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null
)

/** unknown → 文本：字符串原样，其余走 JSON 序列化（不用 `[object Object]` 隐式转换）。
 *  保留本地实现（不换 unknown-readers.textOf）：JSON null 落成 `'null'`（正本 null → 空串），换正本会改输出。 */
const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) || '')

/** 外部 JSON 字段读取（非对象 / 缺键 = undefined；对 unknown 与 `{}` 同判）。
 *  保留本地实现（不换 unknown-readers.fieldOf）：本地允许数组作 holder（`key in` 判定），正本对数组一律 undefined。 */
const fieldOf = (value: unknown, key: string): unknown => (
  value !== null && typeof value === 'object' && key in value ? Reflect.get(value, key) : undefined
)


/** 严格 true 判据（非 boolean 或 false 一律 false——JSON 里的 "true"/1 不算）。 */
const isTrue = (value: unknown): boolean => typeof value === 'boolean' && value

const PORT = Number(argvValue('port', '3099'))
// 双通道：默认 = 源码域（web 出厂 profile + overlay 指向本仓 presets 源码）；
// --profile <name> --no-patch = 安装域（plugin add 过的 profile，走已装 pack 的正式路径）。
const PROFILE = argvValue('profile', 'web')
const NO_PATCH = process.argv.includes('--no-patch')
const BOOT_TIMEOUT_MS = 120_000
// 请求预算（company@59551f2 release.entry 实证值）：RPC/boot 页 fetch 挂死不拖垮整个冒烟。
// 值级不可证（构造"接受连接但不响应"的服务才能触发 AbortSignal——证的是 Node 语义非本仓逻辑），
// 申报见 notes/archived/testing/2026-10-09-release-smoke-hardening.md 件④。
const REQUEST_TIMEOUT_MS = 15_000

// `--dump-config-schema` 的 `x-cordis.entries` / `x-cordis.diagnostics` 行形状由 `asRecord` + `fieldOf`
// 现场验形（只取断言消费的字段）；不另立接口，避免与 RPC 输出的动态形状漂移。

/** 断言失败累积器（闭包写入用对象属性：布尔 let 会被流分析收敛成常量字面量面）。 */
const status = { failed: false }
const step = (ok: boolean, label: string, hint = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) { status.failed = true; if (hint) console.log(`      → ${hint}`) }
}

// ── keyless 预检（两档共用）──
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
// 前置缺席 = 未跑（verdict 契约 exit 2），不是断言红——旧版先跑完 keyless 预检再 exit 1，
// 把"没 source"读成"L1 失败"（2026-10-20 审计 P1-5）。
if (!home) {
  console.error('preset.e2e: 需要 DSH_HOME（先 source tools/env.sh）——按 verdict 契约 exit 2（未跑，不是断言红）')
  process.exit(2)
}

const dshSrc = process.env.DSH_SRC ?? ROOT // 本仓根 = 安装锚（vendor/dsh submodule 在 workspace）
const bin = join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')

// 挂载前置（2026-12-14 L1 接手体检 D3）：预检必须能判「这台机器能不能挂」。只断言包内文件形状时，
// 未构建的树同样全绿——真会话档的 boot 前自检不跑就看不见，预检的绿被读成「可挂载」。
// 缺件 = 未跑（exit 2，与「没 source tools/env.sh」同档，verdict 契约），不是断言红；
// 四底线全景（②③④ + 缺件 remedy）= 同一模块的 CLI：node checks/lib/harness/baseline-preflight.ts。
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

// boot 前自检（RFC vendor-build-guard）：0.1.7 起启动依赖构建产物，缺失时报错隐晦——
// 提前拦成一行 remedy。exit 2 = 环境前置缺失（与"未 source env"同档）。
{
  const va = assertVendorArtifacts(dshSrc)
  if (!va.ok) {
    console.error(`boot 前自检红：vendor 构建产物缺失（${va.missing.join('、')}）`)
    console.error(ARTIFACT_REMEDY)
    process.exit(2)
  }
}
// ══ 真会话档 ══
if (status.failed) {
  console.error('preset.e2e: 预检未过，真会话档不启动')
  process.exit(1)
}
step(existsSync(bin), `env: 机制基线源码在位（${bin}）`, '检查 DSH_SRC / vendor/dsh submodule（基线 = 本仓 vendor 钉 tag）')

const roleSkills = (role: string): string[] => readdirSync(join(PRESETS, role, 'skills'), { withFileTypes: true })
  .filter(e => e.isDirectory()).map(e => e.name).sort()
const unionSkills = (roles: readonly string[]): string[] => [...new Set(roles.flatMap(role => roleSkills(role)))].sort()
// Lead 在 R1 瘦身后只挂载自身技能目录（roles via subagent/worker 按需加载）。
const LEAD_SKILLS = roleSkills('lead')
// worker profile 的技能目录从 worker patch 的 customSkillDirs 现取，避免在脚本里再抄一份角色清单。
const workerSkillRoles = (id: string): string[] => {
  const raw = readFileSync(join(PACK, 'workers', `${id}.patch.yml`), 'utf8')
  return [...new Set([...raw.matchAll(/presets\/([a-z0-9-]+)\/skills/g)].map(match => match[1] ?? ''))].sort()
};
const expectedSkills = (id: string): string[] => id === 'lead'
  ? LEAD_SKILLS
  : WORKERS.includes(id) ? unionSkills(workerSkillRoles(id)) : roleSkills(id)

const sleep = (ms: number): Promise<unknown> => new Promise(r => { setTimeout(r, ms) })
// RPC 正本 = lib/web-harness.makeRpc（原值逐字参数化：前缀 `smoke-`、AbortSignal 预算 15s、
// 失败文案与 200 字符截断）
/** RPC 调用器（正本 = `MakeRpcOptions`；失败体是外部 JSON，由 `errorOf` 自己收口）。 */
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

// 端口自持有纪律（checks/AGENTS.md「用完释放」）的执行器住 checks/lib/harness/port-reclaim.ts
// （实测依据与收割策略的正本在该文件头注；本脚本消费它做 boot 失败兜底与收尾双保险）。

// boot 正本 = lib/web-harness.bootWeb（端口、boot 环境、超时、失败尾部字符都留本站点）；
// **失败收割留本站点**（组杀 + 端口回收——各站点判据不同，不进共享件）。
const isolatedHome = NO_PATCH ? null : join(ROOT, 'runtime', 'smoke-workspace', `preset-e2e-home-${process.pid}`)
const bootHome = isolatedHome ?? home
if (isolatedHome !== null) {
  rmSync(isolatedHome, { recursive: true, force: true })
  mkdirSync(isolatedHome, { recursive: true })
}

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
    // 启动失败（横幅超时 / web 早退）也不能留活口——原版直接 throw，child 成孤儿
    if (child !== null) {
      try { if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL') } catch { child.kill('SIGKILL') }
    }
    const leak = await reclaimPort(PORT)
    if (leak !== null) console.error(`[preset.e2e] ${leak}`)
    const startupTail = readLatestStartupLogTail(bootHome)
    if (startupTail !== null) console.error(startupTail)
    if (isolatedHome !== null) {
      rmSync(isolatedHome, { recursive: true, force: true })
    }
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

const SMOKE_CWD = join(ROOT, 'runtime', 'smoke-workspace')
const { child, token } = await boot()
// 横幅之后启动器不再消费子进程输出；这里挂一个环缓冲，红时把服务端现场带出来
// （L1 间歇红的网关/插件树诊断只在服务端 stdout/stderr 里，不落在回执日志）。
const serverOutput: string[] = []
const captureServerOutput = (chunk: unknown): void => {
  serverOutput.push(String(chunk))
  if (serverOutput.length > 400) serverOutput.shift()
}
// 与 web-banner 同一契约：先 setEncoding 再累加（多字节字符跨 chunk 边界不得撕裂）。
child.stdout.setEncoding('utf8')
child.stderr.setEncoding('utf8')
child.stdout.on('data', captureServerOutput)
child.stderr.on('data', captureServerOutput)
try {
  const base = `http://127.0.0.1:${String(PORT)}`
  const cookie = await authenticate(base, token)

  // ⓪ boot 页模块表行断言（company postmortem 0002 guardrail 的移植，形态 B——用户
  //    2026-10-09 拍板）：浏览器模块表 = boot 页内嵌的 dsh.client 行表；本包行缺席 =
  //    client 半静默不存在（宿主侧 roster 照常绿——"host healthy, UI empty"）。行在场
  //    证明 served；真装载（loadable）归 client-load.entry 真浏览器断言。
  //    用 check()（进 failures）而非 step()——真会话档退出码只认 failures。
  await check('boot 页模块表含本包 client 行（served）', async () => {
    const bootPage = await fetch(base, { headers: { cookie }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    if (!bootPage.ok) throw new Error(`boot 页 HTTP ${bootPage.status}`)
    const bootHtml = await bootPage.text()
    if (!(bootHtml.includes('dsh-deep-research-pack/client.js') || bootHtml.includes('"dsh-deep-research-pack"')))
      throw new Error('模块表未枚举本包 client 半（served 缺席——host healthy, UI empty 的装配面形态）')
  });

  // ⓪c 启动期网关就绪等待（2026-12-11）：插件树定型时 typert 严格定义会先 withdraw 再 commit，
  //    网关对"已见过但暂缺"的定义拒绝 SRC 兜底（`strict definition was withdrawn`）。这是服务
  //    未就绪，不是断言失败——显式等到 pluginInventory/list 可调用（有界 30s）；超时交回断言层，
  //    由下面的 check 带原始错误失败（不静默、不把等待当通过）。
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

  // ⓪b pluginInventory/list：DSH 0.3.0 运行态清单必须显示本包全员 active、零失败/阻塞项与零 broken preset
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

  // ① roster：盘上全部角色都在且零 broken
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

  // ② 真入口：逐角色建会话——这一步才触发行 config 校验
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

  // ③ skills：研究角色各自只看见自己的 skills；worker 挂自己的角色技能子集。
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

  // ③b tool isolation（Goal A / A3）：`dsh-deep-research-pack/method-library-tool` 仅分别以对应 `entryId`
  // 真挂载到 `lead`（`lead-method-library-tool`）与 `method-editor`（`method-library-tool`），
  // 研究队友（scout/analyst/critic）与 worker profiles（research-worker/research-wave）及根宿主均不得挂载。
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

  // ④ --dump-config-schema：无需挂载即可导出合法 JSON Schema，且本包全部行入表、非上游 preset 零错误诊断
  await check('--dump-config-schema：有效 JSON Schema 且本包零配置模式错误', () => {
    const schemaArgs = ['--import', 'tsx/esm', bin, '--profile', PROFILE, ...(NO_PATCH ? [] : ['--patch', OVERLAY]), '--dump-config-schema']
    const res = spawnSync(process.execPath, schemaArgs, {
      cwd: dshSrc,
      env: withModelKey({ DSH_HOME: bootHome }),
      encoding: 'utf8',
      timeout: 60_000,
      // 0.3.0 的 --dump-config-schema 输出超过 spawnSync 默认 1MB，ENOBUFS 会伪装成启动失败。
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
      'tool-present',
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
    // 上游已知 schema 收集器误报（与本包行无关）：
    //   - 0.2.2-rc.5 起对所有 @deepseek-ai/dsh-agent-preset 报 `unrecognized Loader tree carrier`；
    //   - 0.3.0 起对 web-app 的 `cua-runtime`（@deepseek-ai/dsh-cua/runtime-group，Group 子类）报同一条。
    // 只精确豁免这两类已知行/消息组合；本包条目与其余 error 诊断仍必须严格为零。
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
  // 双保险：先按进程拓扑杀（组杀），再按**端口**收割并验证——后者才是本修复的判据
  try { if (child.pid !== undefined) process.kill(-child.pid, 'SIGTERM'); else child.kill('SIGTERM') } catch { child.kill('SIGTERM') }
  await sleep(300)
  try { if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL') } catch { child.kill('SIGKILL') }
  const leak = await reclaimPort(PORT)
  if (leak !== null) { failures.push(leak); console.log(`  FAIL ${leak}`) }
  // 失败现场：真会话档的网关/插件树诊断在启动日志与子进程输出里；红时把两者带出来再清隔离 home。
  if (failures.length > 0) {
    const startupTail = readLatestStartupLogTail(bootHome)
    if (startupTail !== null) console.error(startupTail)
    if (serverOutput.length > 0) console.error(`\n[preset.e2e] web 输出尾部：\n${serverOutput.join('').slice(-6000)}`)
  }
  if (isolatedHome !== null) {
    rmSync(isolatedHome, { recursive: true, force: true })
  }
}

console.log(failures.length === 0
  ? `\npreset.e2e: ALL PASS（${ROLES.length} 个角色 + ${WORKERS.length} 个 worker profile 全部真挂载绿）`
  : `\npreset.e2e: ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
process.exit(failures.length === 0 ? 0 : 1)
