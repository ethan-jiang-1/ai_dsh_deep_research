#!/usr/bin/env node
// team-preflight.e2e.ts — team 机制迷你预检（真模型档，需 DEEPSEEK_API_KEY）。
// 通道 = run 通道（--profile deep-research 安装域，boot 形状同 tools/channel/boot-run.sh）。
// 断言：DSH 0.2.2 原生具名 subagent(agent_preset=scout/analyst) 真调用 ×2 / list_agents /
//   成员会话建立 + send_message({ agent: "lead" }) 响应标记 / lead 的 one-shot research-worker 调用 /
//   成员组合画像（发现型：agentPreset 字段 + 工具面线索 → 验证 0.2.2 原生角色 preset 挂载）。
// 时序教训（首跑实证）：模型会在确认语里**早现标记词**，且回合含多步工具调用——等标记
//   不等于等回合完成；这里用静默检测（日志行数连续 4 次轮询不变）等回合真正落定。
// 成员发现（首跑实证）：lead 日志的 "Background subagent <uuid>" user/message 行 =
//   成员 session id 的机制原生记录（roster childId）；行级标记扫描作 fallback。
// 前置：DSH_HOME（dev home 已配凭据）+ research 组合在位（缺则先跑 tools/channel/boot-run.sh）+ zstd。
// 用法：source tools/env.sh && node checks/smoke/team-preflight.e2e.ts [--port 3102]

import { spawnSync } from 'node:child_process'
import { requireCredentials, withModelKey } from '../lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../lib/shared/web-harness.ts'
import { readSessionTextOf } from '../lib/shared/session-log.ts'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles } from '../lib/shared/roles.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../lib/harness/vendor-artifacts.ts'
import { profileLayerIssues, runtimeVersionOf } from '../lib/shared/profile-health.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const arg = (name: string, fallback: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
};
const PROFILE = 'deep-research'
const PORT = Number(arg('port', '3102'))
const BOOT_TIMEOUT_MS = 120_000
const LEAD_TURN_TIMEOUT_MS = 300_000
const MEMBER_WAIT_MS = 180_000
const POLL_MS = 3_000
const QUIET_POLLS = 4

// ── 前置校验 ──
const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!home) { console.error('team-preflight: 需要 DSH_HOME（先 source tools/env.sh）'); process.exit(2) }
requireCredentials('team-preflight', { home })
if (spawnSync('zstd', ['--version']).status !== 0) {
  console.error('team-preflight: 需要 zstd 且须在 PATH 上（会话日志为 zstd 压缩）')
  process.exit(2)
}
const dshSrc = process.env.DSH_SRC ?? ROOT // 机制基线 = 本仓 vendor/dsh 钉 tag（AGENTS §DSH 源码；E1 切换后统一默认）
const bin = join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
if (!existsSync(bin)) { console.error(`team-preflight: 机制基线不在位（${bin}）`); process.exit(2) }
// run 通道组合校验（镜像 boot-run.sh 的 profile_ok；缺则提示先跑 boot-run）
const profDir = join(home, 'profiles', PROFILE)
{
  let ok = existsSync(join(profDir, 'package.json'))
  if (ok) {
    const manifest: unknown = JSON.parse(readFileSync(join(profDir, 'package.json'), 'utf8'))
    const b = new Set(bundlesOfManifest(manifest))
    ok = b.has('dsh-deep-research-pack') && !b.has('@deepseek-ai/dsh-experimental-agent-team-profile')
  }
  for (const r of presetRoles(ROOT)) {
    ok = ok && existsSync(join(profDir, 'node_modules', 'dsh-deep-research-pack', 'presets', `${r}.patch.yml`))
  }
  if (!ok) {
    console.error(`team-preflight: ${PROFILE} profile 组合不完整（本包 + vendor 层 + 盘上全部角色 preset）——先跑 tools/channel/boot-run.sh 再来`)
    process.exit(2)
  }
  const issues = profileLayerIssues({ profileDir: profDir, runtimeVersion: runtimeVersionOf(ROOT) ?? '', profileName: PROFILE })
  if (issues.length > 0) { console.error(`team-preflight: ${issues.join('；')}——本次未跑（exit 2）`); process.exit(2) }
}

const sleep = (ms: number): Promise<void> => new Promise<void>(done => { setTimeout(() => { done() }, ms) })
// RPC 正本 = lib/web-harness.makeRpc（原值：前缀 `tp-`、无 AbortSignal 预算、
// 失败文案与 300 字符截断逐字保形）
const rpc = makeRpc({
  prefix: 'tp-',
  errorOf: (endpoint: string, body: unknown) => `${endpoint} 失败: ${messageOf(body) ?? JSON.stringify(body).slice(0, 300)}`,
})

// 启停与横幅等待正本 = lib/web-harness.bootWeb（原值：**非组长** detached:false、
// withModelKey({DSH_HOME}) 环境、超时 BOOT_TIMEOUT_MS、失败尾部 600 字符）
const boot = async () => bootWeb({
  bin, cwd: dshSrc, profile: PROFILE, patchPath: null, port: PORT,
  env: withModelKey({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 600,
  detached: false,
})


/** 松取对象字段（RPC 载荷是 unknown）。 */
function fieldOf(value: unknown, key: string): unknown {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined
}

/** `unknown` 数组边界（避免 `Array.isArray` 的 `any[]` 收窄）。 */
const isUnknownArray = (value: unknown): value is unknown[] => Array.isArray(value)

/** profile 清单的 `dsh.profile.bundles` 面（`JSON.parse` 的 any 不外泄，非数组 = 空）。 */
function bundlesOfManifest(manifest: unknown): readonly unknown[] {
  const bundles = fieldOf(fieldOf(fieldOf(manifest, 'dsh'), 'profile'), 'bundles')
  return isUnknownArray(bundles) ? bundles : []
}

/** 取 `result.error.message`（失败文案的机制侧原文；缺席 → null）。 */
function messageOf(body: unknown): string | null {
  const message = fieldOf(fieldOf(fieldOf(body, 'result'), 'error'), 'message')
  return typeof message === 'string' ? message : null
}

// ── 会话日志读取（会话日志即真相；目录发现/选择/解压全归 canonical session-log）──
const sessionsRoot = join(home, 'sessions')
const readSessionLog = (sessionId: string): string => readSessionTextOf(sessionsRoot, sessionId)

/** 等回合真正落定：日志行数连续 QUIET_POLLS 次轮询不变（多步工具回合没有 turn/end 事件，
 *  且模型会在确认语里早现标记——静默是唯一可靠的完成信号；首跑实证）。 */
const waitForQuiescence = async (sessionId: string, label: string, timeoutMs: number): Promise<string> => {
  const deadline = Date.now() + timeoutMs
  let stable = 0
  let lastCount = -1
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    const n = readSessionLog(sessionId).split('\n').length
    if (n === lastCount) stable += 1
    else { stable = 0; lastCount = n }
    if (stable >= QUIET_POLLS && n > 1) return `${n} 行已静默`
  }
  throw new Error(`等 ${label} 静默超时（日志停在 ${lastCount} 行）`)
};

const waitForLine = async (
  sessionId: string,
  label: string,
  predicate: (line: string) => boolean,
  timeoutMs?: number,
): Promise<string> => {
  const deadline = Date.now() + (timeoutMs ?? 120_000)
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    for (const line of readSessionLog(sessionId).split('\n')) {
      if (predicate(line)) return `"seq":${/"seq":(\d+)/.exec(line)?.[1] ?? '?'}`
    }
  }
  throw new Error(`等 ${label} 超时`)
};

const countEvents = (sessionId: string, predicate: (line: string) => boolean): number => {
  let n = 0
  for (const line of readSessionLog(sessionId).split('\n')) {
    if (predicate(line)) n += 1
  }
  return n
};

const SMOKE_CWD = join(ROOT, 'runtime', 'smoke-workspace')
const LEAD_MARKER = '预检完成-LEAD'
const SCOUT_MARKER = '预检就绪-SCOUT'
const ANALYST_MARKER = '预检就绪-ANALYST'
const LEAD_PROMPT = `这是一次 0.2.2 团队机制预检，不是研究任务。严格按以下四个步骤执行；每一步都必须真实调用指定的工具，不得跳过、不得用其他工具替代、不得凭记忆回答。不要在开始时复述任何标记词；"预检完成-LEAD"这个词组只许在第 4 步输出。
1. 调用 subagent 工具两次创建具名队友：
   - 第一次：name=probe-scout、agent_preset=scout、description=侦察预检，prompt 只写：请用 send_message 向主编（agent="lead"）发送且只回复这几个字：${SCOUT_MARKER}
   - 第二次：name=probe-analyst、agent_preset=analyst、description=分析预检，prompt 只写：请用 send_message 向主编（agent="lead"）发送且只回复这几个字：${ANALYST_MARKER}
2. 调用 list_agents 工具（无参数），确认两名队友在场。
3. 再调用一次 subagent 工具（agent_preset=research-worker，不传 name 或传 probe-worker）查证：珠穆朗玛峰海拔多少米。不要用 web_search。
4. 只回复这几个字：${LEAD_MARKER}`

const failures: string[] = []
const findings: string[] = []
const check = (label: string, fn: () => Promise<string | undefined> | string | undefined): Promise<void> => Promise.resolve().then(fn).then(
  info => { console.log(`  PASS ${label}${info ? `（${info}）` : ''}`) },
  (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    failures.push(`${label}: ${message}`)
    console.log(`  FAIL ${label}: ${message}`)
  },
)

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
const { child, token } = await boot()
try {
  const base = `http://127.0.0.1:${String(PORT)}`
  const cookie = await authenticate(base, token)

  // 闭包内赋值不计入 TS 收窄（`let x: T | null = null` → 后续读只有 null），故用容器承接。
  const leadIdBox: string[] = []
  await check('lead 会话挂载（research 安装域）', async () => {
    const created = await rpc(base, cookie, 'session/create', { request: { cwd: SMOKE_CWD, agentPreset: 'lead' } })
    const id = fieldOf(created, 'id') ?? fieldOf(created, 'sessionId')
    if (typeof id !== 'string') throw new Error(`无会话 id：${JSON.stringify(created).slice(0, 200)}`)
    leadIdBox.push(id)
    return undefined
  });
  const leadId = leadIdBox[0]
  if (leadId === undefined) throw new Error('lead 会话未建立，后续断言无从谈起')
  const leadSessionId: string = leadId

  // 判据改锚（RFC team-preflight-marker，2026-09-25）：被测对象 = 机制完成——回合落定
  // （waitForQuiescence 已锚定）+ 下方机制断言集（spawn/list/probe/成员响应）。末标记只是
  // 模型服从度的副产品：在场 = 证据加分；缺席 = findings 观察点，**不再红灯**（历史实测
  // 三跑两红一绿，红的全是标记缺席、机制面三次全 PASS——把回合完成寄托在字面服从上
  // 是断言设计错误，不是机制问题）。
  await check('lead 回合落定（机制判据）＋ 末标记（服从度观察）', async () => {
    await rpc(base, cookie, 'session/prompt', {
      request: { requestId: randomUUID(), sessionId: leadSessionId, mode: 'queue', content: [{ type: 'text', text: LEAD_PROMPT }] },
    })
    await waitForQuiescence(leadSessionId, 'lead 回合', LEAD_TURN_TIMEOUT_MS)
    try {
      await waitForLine(leadSessionId, `assistant 携带 ${LEAD_MARKER}`, line =>
        line.includes('"assistant/message"') && line.includes(LEAD_MARKER), 15_000)
      return '回合落定；标记在场'
    } catch {
      findings.push('lead 末标记缺席但回合已落定（模型服从度观察点，非机制失败——判据改锚见 RFC team-preflight-marker）')
      return '回合落定；标记缺席（已记 findings，不红）'
    }
  })

  await check('0.2.2 具名 subagent 队友真调用 ×2（tool/call）', () => {
    const n = countEvents(leadSessionId, line => line.includes('"tool/call"') && line.includes('"name":"subagent"') && (line.includes('probe-scout') || line.includes('probe-analyst')))
    if (n < 2) throw new Error(`具名 subagent 调用数 = ${n}（期望 ≥2）`)
    return `共 ${n} 次`
  });

  await check('list_agents 真调用（tool/call）', () => {
    const n = countEvents(leadSessionId, line => line.includes('"tool/call"') && line.includes('"name":"list_agents"'))
    if (n < 1) throw new Error('list_agents 调用未见（lead 可能跳过了第 2 步）')
    return `共 ${n} 次`
  });

  await check('lead 的 research-worker subagent 调用真实发生', () => {
    const n = countEvents(leadSessionId, line => line.includes('"tool/call"') && line.includes('"name":"subagent"'))
    if (n < 3) throw new Error(`subagent 总调用数 = ${n}（期望 ≥3：2 队友 + 1 worker）`)
    return `共 ${n} 次`
  });

  // 归属按内容不按位置（2026-09-25 实证修正）：spawn 顺序与日志出现顺序不保证一致，
  // 位置配对在顺序交叉时误报（probe-scout 位回 ANALYST 标记 = 冒烟自身缺陷非机制缺陷）——
  // 每个成员会话的日志含自己的 spawn prompt 标记，按标记内容归属天然免疫顺序。
  const memberSpecs: Array<[string, string]> = [[SCOUT_MARKER, 'probe-scout'], [ANALYST_MARKER, 'probe-analyst']]

  // 成员发现（0.2.0 实测修正）：lead 日志的 "Background subagent <uuid>" 行是**完成通知**
  // （0.2.0 实测只有先完成者落此行，后完成者被收场截断），当成员全集会在单成员场景假红；
  // 成员全集改为**按 spawn prompt 标记内容**扫描近窗会话——与归属免疫是同一哲学。
  const scanRecentSessions = (needle: string, windowMs: number): string | null => {
    if (!existsSync(sessionsRoot)) return null
    for (const ws of readdirSync(sessionsRoot)) {
      const wsDir = join(sessionsRoot, ws)
      for (const d of readdirSync(wsDir)) {
        const dir = join(wsDir, d)
        if (!existsSync(dir)) continue
        const file = readdirSync(dir).find(f => f.endsWith('.jsonl.zstd') || f.endsWith('.jsonl'))
        if (file === undefined) continue
        const p = join(dir, file)
        if (Date.now() - statSync(p).mtimeMs > windowMs) continue
        const r = spawnSync('zstd', ['-dc', p], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
        const text = file.endsWith('.zstd') ? (r.status === 0 ? r.stdout : '') : readFileSync(p, 'utf8')
        if (text.includes(needle)) return d.startsWith('session-') ? d.slice('session-'.length) : d
      }
    }
    return null
  };
  const memberIds: string[] = []
  await check('成员发现（两个成员标记各命中一个近窗会话）', () => {
    const windowMs = 60 * 60 * 1000
    for (const [marker] of memberSpecs) {
      const hit = scanRecentSessions(marker, windowMs)
      if (hit === null) throw new Error(`${marker}: 近窗会话无一携带标记`)
      memberIds.push(hit)
    }
    return [...new Set(memberIds)].map(i => i.slice(0, 8)).join(' / ')
  });

  const idOfMarker = (marker: string): string | undefined => memberIds.find(mid => readSessionLog(mid).includes(marker))

  for (const [marker, name] of memberSpecs) {
    await check(`成员 ${name} 响应（assistant 携带 ${marker}）`, async () => {
      const id = idOfMarker(marker)
      if (id === undefined) throw new Error('成员 id 缺席（按标记内容未找到对应会话）')
      return await waitForLine(id, `成员标记 ${marker}`, line =>
        line.includes('"assistant/message"') && line.includes(marker), MEMBER_WAIT_MS)
    });
  }

  // 发现型画像：验证 0.2.2 具名 subagent 队友原生挂载各自角色 preset 与工具面
  for (const [marker, name] of memberSpecs) {
    const id = idOfMarker(marker)
    if (id === undefined) continue
    const log = readSessionLog(id)
    const presetHit = /"agentPreset":"([^"]*)"/.exec(log)
    const tools = [...new Set([...log.matchAll(/"name":"([a-z_]+)"/g)].map(m => m[1]))]
    findings.push(`${name}（session ${id.slice(0, 8)}…）：agentPreset = ${presetHit ? `"${presetHit[1]}"` : '（日志无此字段）'}；`
      + `会话出现过的 name 词汇：${tools.slice(0, 14).join(', ')}`)
  }
} finally {
  child.kill('SIGTERM')
  await sleep(300)
}

console.log('\n── 成员组合画像（0.2.2 具名 preset 队友实证）──')
for (const f of findings) console.log(`  · ${f}`)
if (failures.length === 0) {
  console.log(findings.some(f => f.includes('agentPreset = "scout"') || f.includes('agentPreset = "analyst"'))
    ? '\nteam-preflight: ALL PASS（机制绿；0.2.2 具名 subagent 队友已原生挂载各自角色 preset）'
    : '\nteam-preflight: ALL PASS（机制绿；成员日志未出现角色 agentPreset 字段，请复核）')
} else {
  console.log(`\nteam-preflight: ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
  console.log('\n（预检的价值在暴露：以上失败即雷区清单，请按失败项逐条排查）')
}
process.exit(failures.length === 0 ? 0 : 1)
