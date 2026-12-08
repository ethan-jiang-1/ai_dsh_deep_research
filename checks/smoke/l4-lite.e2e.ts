#!/usr/bin/env node
// l4-lite.e2e.ts — L4-lite 真模型冒烟（真模型档，需 DEEPSEEK_API_KEY）。
// 定义：docs/testing.md §L4-lite——每角色一条消息，验证模型响应 + 工具调用真实发生。
// 断言用标记法 + 会话日志即真相：prompt 要求模型回复指定标记，轮询**落盘的会话日志**
// （zstd 解压），断言 `assistant/message` 事件携带标记（不是用户消息回显）与
// `tool/call` 事件真实出现——事件词汇表来自 2026-09-24 首跑实证（见 implemented Note）。
//
// 前置：DSH_HOME（dev home 已配凭据；日志解压走 node zlib）；DSH_SRC（缺省 = 本仓根——vendor/dsh 钉 tag，E1 起统一默认）。
// 用法：source tools/env.sh && node checks/smoke/l4-lite.e2e.ts [--port 3101]

import { spawnSync } from 'node:child_process'
import { requireCredentials, withModelKey } from '../lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../lib/shared/web-harness.ts'
import { readSessionTextOf } from '../lib/shared/session-log.ts'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles } from '../lib/shared/roles.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../lib/harness/vendor-artifacts.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OVERLAY = join(ROOT, 'tools', 'record', 'research.overlay.yml')
const arg = (name: string, fallback: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
};
const PORT = Number(arg('port', '3101'))
const BOOT_TIMEOUT_MS = 120_000
const TURN_TIMEOUT_MS = 120_000
const POLL_MS = 3_000

const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!home) { console.error('l4-lite: 需要 DSH_HOME（先 source tools/env.sh）'); process.exit(2) }
requireCredentials('l4-lite', { home })
const dshSrc = process.env.DSH_SRC ?? ROOT // 机制基线 = 本仓 vendor/dsh 钉 tag（AGENTS §DSH 源码；E1 切换后统一默认）
const bin = join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
if (!existsSync(bin)) { console.error(`l4-lite: 机制基线不在位（${bin}）`); process.exit(2) }

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
// RPC 正本 = lib/web-harness.makeRpc（原值：前缀 `l4-`、无 AbortSignal 预算、
// 失败文案与 200 字符截断逐字保形）
/** 未类型化正文的字符串面（对象按 JSON 序列化，不落 `[object Object]`）。 */
const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return JSON.stringify(value)
}
/** 从 RPC 失败响应体提取错误文案（缺 message 时退回 200 字符 JSON 截断——逐字保形原实现）。 */
const rpcFailureText = (body: unknown): string => {
  if (body !== null && typeof body === 'object' && 'result' in body) {
    const result = body.result
    if (result !== null && typeof result === 'object' && 'error' in result) {
      const error = result.error
      if (error !== null && typeof error === 'object' && 'message' in error) {
        const message = error.message
        if (message !== null && message !== undefined) return textOf(message)
      }
    }
  }
  return JSON.stringify(body).slice(0, 200)
}
/** `created?.id ?? created?.sessionId` 的收窄版：非对象或缺字段 = undefined。 */
const sessionIdOf = (created: unknown): unknown => {
  if (created === null || typeof created !== 'object') return undefined
  const id = 'id' in created ? created.id : undefined
  const sid = 'sessionId' in created ? created.sessionId : undefined
  return id ?? sid
}
const rpc = makeRpc({
  prefix: 'l4-',
  errorOf: (endpoint: unknown, body: unknown) => `${String(endpoint)} 失败: ${rpcFailureText(body)}`,
})

// 启停与横幅等待正本 = lib/web-harness.bootWeb（原值：**非组长** detached:false、
// withModelKey({DSH_HOME}) 环境、超时 BOOT_TIMEOUT_MS、失败尾部 600 字符）
const boot = async () => bootWeb({
  bin, cwd: dshSrc, profile: 'web', patchPath: OVERLAY, port: PORT,
  env: withModelKey({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 600,
  detached: false,
})


// ── 会话日志读取（会话日志即真相；目录发现/选择/解压全归 canonical session-log）──
const sessionsRoot = join(home, 'sessions')
const readSessionLog = (sessionId: string): string => readSessionTextOf(sessionsRoot, sessionId)

/** 轮询会话日志直到条件函数命中（扫 assistant/message / tool/call 行）。 */
const waitFor = async (sessionId: string, label: string, predicate: (line: string) => boolean): Promise<string> => {
  const deadline = Date.now() + TURN_TIMEOUT_MS
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    const log = readSessionLog(sessionId)
    for (const line of log.split('\n')) {
      if (predicate(line)) return `${label}（seq ${/"seq":(\d+)/.exec(line)?.[1] ?? '?'}）`
    }
  }
  throw new Error(`等 ${label} 超时`)
};

type AssistantMessageEvent = {
  type: 'assistant/message'
  seq?: unknown
  data?: { usage?: { cacheReadTokens?: unknown } }
}

const isAssistantMessageEvent = (value: unknown): value is AssistantMessageEvent =>
  value !== null && typeof value === 'object' && 'type' in value && value.type === 'assistant/message'

const SMOKE_CWD = join(ROOT, 'runtime', 'smoke-workspace')
const failures: string[] = []
const check = (label: string, fn: () => Promise<string | void> | string | void): Promise<void> =>
  Promise.resolve()
    .then(fn)
    .then(
      info => { console.log(`  PASS ${label}${info ? `（${info}）` : ''}`) },
      (error: unknown) => {
        const detail = error instanceof Error ? error.message : textOf(error)
        failures.push(`${label}: ${detail}`)
        console.log(`  FAIL ${label}: ${detail}`)
      },
    )

// 每角色：一条消息断言 assistant 响应；scout 额外强制 web_search 工具调用。
// 角色清单事实源 = 盘上 presets/（§3.2）；PROMPTS 只是已知角色的 prompt 覆盖映射——
// 盘上冒出新角色而无覆盖、或覆盖键漂移出盘上集合，都 fail-loud（不再静默忽略）。
const ROLES = presetRoles(ROOT)
const PROMPTS: Record<string, { text: string; marker: string }> = {
  lead: { text: '这是一次连通性冒烟测试。请不要使用任何工具，只回复这几个字：就绪-LEAD', marker: '就绪-LEAD' },
  scout: { text: '这是一次连通性冒烟测试。请用 web_search 工具搜索 DeepSeek API，然后只回复：搜索完成-SCOUT', marker: '搜索完成-SCOUT' },
  analyst: { text: '这是一次连通性冒烟测试。请不要使用任何工具，只回复这几个字：就绪-ANALYST', marker: '就绪-ANALYST' },
  critic: { text: '这是一次连通性冒烟测试。请不要使用任何工具，只回复这几个字：就绪-CRITIC', marker: '就绪-CRITIC' },
  'method-editor': { text: '这是一次连通性冒烟测试。请不要使用任何工具，只回复这几个字：就绪-METHOD-EDITOR', marker: '就绪-METHOD-EDITOR' },
}
for (const role of ROLES) {
  if (PROMPTS[role] === undefined) {
    console.error(`l4-lite: 盘上角色 ${role} 无 prompt 覆盖——l4-lite 是全角色冒烟，请在 PROMPTS 增加该角色的标记 prompt`)
    process.exit(2)
  }
}
for (const key of Object.keys(PROMPTS)) {
  if (!ROLES.includes(key)) {
    console.error(`l4-lite: PROMPTS 覆盖键 ${key} 不在盘上角色集合（${ROLES.join(', ')}）——覆盖映射漂移，删掉或改名`)
    process.exit(2)
  }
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
const { child, token } = await boot()
try {
  const base = `http://127.0.0.1:${String(PORT)}`
  const cookie = await authenticate(base, token)
  const sessionIds = new Map<string, string>()
  for (const role of ROLES) {
    await check(`${role} 会话挂载`, async () => {
      const created = await rpc(base, cookie, 'session/create', { request: { cwd: SMOKE_CWD, agentPreset: role } })
      const id = sessionIdOf(created)
      if (typeof id !== 'string') throw new Error('无会话 id')
      sessionIds.set(role, id)
      return undefined
    });
  }
  for (const [role, spec] of Object.entries(PROMPTS)) {
    await check(`${role} 模型响应（assistant/message 携带标记）`, async () => {
      const sessionId = sessionIds.get(role)
      if (sessionId === undefined) throw new Error(`${role} 会话 id 缺席（session/create 未成功）`)
      await rpc(base, cookie, 'session/prompt', {
        request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: spec.text }] },
      })
      return waitFor(sessionId, `assistant 响应 ${spec.marker}`, line =>
        line.includes('"assistant/message"') && line.includes(spec.marker))
    });
  }
  await check('scout 工具调用真实发生（tool/call name=web_search）', async () => {
    const sessionId = sessionIds.get('scout')
    if (sessionId === undefined) throw new Error('scout 会话 id 缺席（session/create 未成功）')
    return waitFor(sessionId, 'web_search 调用', line =>
      line.includes('"tool/call"') && line.includes('"name":"web_search"'))
  });
  await check('scout 多步前缀缓存命中（第 2+ 步 assistant/message 报告 cacheReadTokens > 0）', () => {
    const sessionId = sessionIds.get('scout')
    if (sessionId === undefined) throw new Error('scout 会话 id 缺席（session/create 未成功）')
    const log = readSessionLog(sessionId)
    const steps: Array<{ seq: number; cacheReadTokens: number }> = []
    for (const raw of log.split('\n')) {
      const line = raw.trim()
      if (!line || !line.includes('"assistant/message"')) continue
      let ev: unknown
      try { ev = JSON.parse(line) } catch { continue }
      if (!isAssistantMessageEvent(ev)) continue
      const hit = typeof ev.data?.usage?.cacheReadTokens === 'number' ? ev.data.usage.cacheReadTokens : 0
      steps.push({ seq: typeof ev.seq === 'number' ? ev.seq : -1, cacheReadTokens: hit })
    }
    if (steps.length < 2) {
      throw new Error(`scout 多步不足（仅 ${steps.length} 条 assistant/message），无法验证 KV-Cache 命中`)
    }
    const laterHits = steps.slice(1).filter(s => s.cacheReadTokens > 0)
    if (laterHits.length === 0) {
      throw new Error(`第 2+ 步全部未命中前缀缓存（steps=${JSON.stringify(steps)}）——排查 system prompt / tools 动态漂移`)
    }
    return `steps=${steps.length}, laterHits=${laterHits.map(s => s.cacheReadTokens).join('/')}`
  });
} finally {
  // 端口自持有（checks/AGENTS.md「用完释放」）：SIGTERM 直杀只达直接子进程，孙进程会占着
  // 端口成为孤儿——与 preset.e2e 同款按端口收割（2026-09-27 实测 3099 孤儿反复出现的同因）。
  child.kill('SIGTERM')
  await sleep(400)
  const taker = spawnSync('lsof', ['-t', '-nP', `-iTCP:${PORT}`, '-sTCP', 'LISTEN'], { encoding: 'utf8' })
  for (const pid of taker.stdout.split('\n').map(x => x.trim()).filter(Boolean)) {
    try { process.kill(Number(pid), 'SIGKILL') } catch { /* 已死 */ }
  }
  await sleep(300)
}

console.log(failures.length === 0
  ? '\nl4-lite.e2e: ALL PASS（全角色（含 method-editor）assistant 响应 + scout web_search 工具调用）'
  : `\nl4-lite.e2e: ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
process.exit(failures.length === 0 ? 0 : 1)
