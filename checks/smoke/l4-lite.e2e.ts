#!/usr/bin/env node
// l4-lite.e2e.ts — L4-lite 真模型冒烟（真模型档，需 DEEPSEEK_API_KEY）。
import { spawnSync } from 'node:child_process'
import { requireCredentials, withModelKey } from '../lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../lib/shared/web-harness.ts'
import { createSessionLogWaiter, readSessionTextOf } from '../lib/shared/session-log.ts'
import { randomUUID } from 'node:crypto'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles } from '../lib/shared/roles.ts'
import { requireVendorArtifacts, requireVendorBin } from '../lib/harness/vendor-artifacts.ts'
import { createE2ESandbox } from '../lib/harness/e2e-sandbox.ts'
import { argvValue } from '../lib/shared/cli-entry.ts'
import { rpcFailureTextOf, sessionIdOfCreated, textOfOrNull } from '../lib/shared/unknown-readers.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OVERLAY = join(ROOT, 'tools', 'record', 'research.overlay.yml')
const PORT = Number(argvValue('port', '3101'))
const BOOT_TIMEOUT_MS = 120_000
const TURN_TIMEOUT_MS = 120_000
const POLL_MS = 3_000
const sourceHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!sourceHome) { console.error('l4-lite: 需要 DSH_HOME（先 source tools/env.sh）'); process.exit(2) }
requireCredentials('l4-lite', { home: sourceHome })
const sandbox = createE2ESandbox({ root: ROOT, label: 'l4-lite', sourceHome })
const home = sandbox.home
const dshSrc = process.env.DSH_SRC ?? ROOT // 机制基线 = 本仓 vendor/dsh 钉 tag（AGENTS §DSH 源码；E1 切换后统一默认）
const bin = requireVendorBin(join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts'), { label: 'l4-lite' })
const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
const rpc = makeRpc({
  prefix: 'l4-',
  errorOf: (endpoint: unknown, body: unknown) => `${String(endpoint)} 失败: ${rpcFailureTextOf(body, textOfOrNull)}`,
})
const boot = async () => bootWeb({
  bin, cwd: dshSrc, profile: 'web', patchPath: OVERLAY, port: PORT,
  env: withModelKey({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 600,
  detached: false,
})
const sessionsRoot = join(home, 'sessions')
const readSessionLog = (sessionId: string): string => readSessionTextOf(sessionsRoot, sessionId)
const waitFor = createSessionLogWaiter(sessionsRoot, {
  timeoutMs: TURN_TIMEOUT_MS,
  pollMs: POLL_MS,
  timeoutMessageOf: label => `等 ${label} 超时`,
  hitOf: (label, line) => `${label}（seq ${/"seq":(\d+)/.exec(line)?.[1] ?? '?'}）`,
})
type AssistantMessageEvent = {
  type: 'assistant/message'
  seq?: unknown
  data?: { usage?: { cacheReadTokens?: unknown } }
}
const isAssistantMessageEvent = (value: unknown): value is AssistantMessageEvent =>
  value !== null && typeof value === 'object' && 'type' in value && value.type === 'assistant/message'
const SMOKE_CWD = sandbox.workspace
const failures: string[] = []
const check = (label: string, fn: () => Promise<string | void> | string | void): Promise<void> =>
  Promise.resolve()
    .then(fn)
    .then(
      info => { console.log(`  PASS ${label}${info ? `（${info}）` : ''}`) },
      (error: unknown) => {
        const detail = error instanceof Error ? error.message : textOfOrNull(error)
        failures.push(`${label}: ${detail}`)
        console.log(`  FAIL ${label}: ${detail}`)
      },
    )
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
requireVendorArtifacts(dshSrc)
const { child, token } = await boot()
try {
  const base = `http://127.0.0.1:${String(PORT)}`
  const cookie = await authenticate(base, token)
  const sessionIds = new Map<string, string>()
  for (const role of ROLES) {
    await check(`${role} 会话挂载`, async () => {
      const created = await rpc(base, cookie, 'session/create', { request: { cwd: SMOKE_CWD, agentPreset: role } })
      const id = sessionIdOfCreated(created)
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
