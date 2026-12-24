// web-harness.ts — DSH web 冒烟族共用的**启停与通道**单一正本（keyless；子进程 + fetch）。
//
// 为什么存在（2026-10-16 结构收敛 round3 §B）：`web_fetch` 之外，冒烟族里"起真 web → 等启动横幅
// 拿 token → token 换 cookie → 打 `client-request` RPC"这段在 7 个站点里近重复（约 500 行），
// 而它恰恰集中在真模型档脚本里——口径一漂，红的解释就各说各话。本件收**唯一正本**。
//
// ⚠ **参数保形**是硬约束：各站点的差异一律参数化，不合并、不取中间值。留在站点侧的（不许进本件）：
//   · **端口**：各站点自持（`port-exclusive` 门禁；本件不给缺省端口）；
//   · **超时与截断**：boot 超时、横幅失败时输出的尾部字符数、RPC 的 AbortSignal 预算；
//   · **失败收割**：preset.e2e 失败时组杀 + 回收端口、snapshot-replay 自持 cleanup 与
//     "释放到静默"等待——本件只负责"横幅失败即 reject"，收割语义留调用方（各站点判据的载重墙）；
//   · **boot 环境**：`withModelKey` / `scrubbedEnv` 由调用方构造后传入（凭据卫生的 owner 是站点）。
//
// 消费方：checks/smoke/preset.e2e.ts（首批）；client-load.entry / snapshot-replay.entry 随后
// 逐站点迁移（每站点独立 diff，单站点红只回滚该站点）。

import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { waitForWebBanner } from './web-banner.ts'
import { redactBlackboxText } from '../channel/dev-blackbox.ts'
import { parseStartupDiagnosticLog } from '../analyze/live-incident-core.ts'

/**
 * 起真 web 并等启动横幅（token）。
 * @param options.bin - vendor `apps/cli/src/bin.ts` 绝对路径。
 * @param options.cwd - 子进程工作目录。
 * @param options.profile - profile 名。
 * @param options.patchPath - `--patch` 的 overlay 路径（null = 不挂）。
 * @param options.port - 服务端口（owner = 调用站点）。
 * @param options.env - 洗过的子进程环境（`scrubbedEnv` / `withModelKey` 由调用方构造）。
 * @param options.timeoutMs - 等横幅的预算。
 * @param options.tailChars - 横幅失败时回显的输出尾部字符数。
 * @param options.extraArgs - 追加到 `--` 之后的透传参数。
 * @param options.detached - 是否自成进程组（默认 true；不需要整组收割的站点显式 false）。
 * @param options.onSpawn - 子进程创建后立即回调；启动失败时调用方可用它清理进程组。
 * @param options.onFailure - 横幅失败后、本件 SIGTERM 之前回调；调用方可在进程树仍完整时认领端口。
 */
export function bootWeb({
  bin,
  cwd,
  profile,
  patchPath = null,
  port,
  env,
  timeoutMs,
  tailChars,
  extraArgs = [],
  detached = true,
  onSpawn,
  onFailure,
}: {
  bin: string
  cwd: string
  profile: string
  patchPath?: string | null
  port: number
  env: Record<string, string | undefined>
  timeoutMs: number
  tailChars?: number
  extraArgs?: string[]
  detached?: boolean
  onSpawn?: (child: ChildProcess) => void
  onFailure?: (child: ChildProcess) => void
}) {
  if (typeof port !== 'number' || !Number.isInteger(port)) throw new TypeError('bootWeb: port 必填且为整数（端口 owner = 调用站点）')
  const argv = ['--import', 'tsx/esm', bin, '--profile', profile]
  if (patchPath !== null) argv.push('--patch', patchPath)
  argv.push('--', '--port', String(port), '--no-open', ...extraArgs)
  // detached 由调用方给（默认组长）：web 会再派生子进程（真正的服务进程），SIGTERM 直杀只达直接
  // 子进程、孙进程成孤儿占住端口——组长模式让调用方能整组收割（process.kill(-pid)）；**没有这一
  // 需求的站点必须显式 false**（保形：改了进程组就改了 Ctrl-C 与孤儿回收的行为）。
  const child = spawn(process.execPath, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached })
  onSpawn?.(child)
  return waitForWebBanner(child, { port, profile, timeoutMs, tailChars })
    .then(({ token, output }) => ({ child, token, output }))
    .catch((error: unknown) => {
      try { onFailure?.(child) } catch { /* 认领失败不阻止收割 */ }
      if (detached && child.pid !== undefined) {
        try { process.kill(-child.pid, 'SIGTERM') } catch { /* 进程组可能已退 */ }
      }
      try { child.kill('SIGTERM') } catch { /* 已退出 */ }
      throw error
    })
}

/** 事件/载荷的最小可读视图（`response.json()` 是 unknown，收窄只此一处）。
 *  保留本地实现（不换 unknown-readers.recordOf）：刻意把数组也当记录读——JSON-RPC 批量响应是数组，recordOf 会判 null。 */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null

/**
 * token → cookie（`redirect: 'manual'` 抓 Set-Cookie；多个 cookie 拼成一条 header）。
 * 各站点原签名不一（`(port, token)` / `(base, token)`）——统一为 `(base, token)` 的等价改写。
 */
export async function authenticate(base: string, token: string): Promise<string> {
  const response = await fetch(`${base}/?token=${token}`, { redirect: 'manual' })
  const cookies = response.headers.getSetCookie()
  if (cookies.length === 0) throw new Error('token 交换没有拿到 cookie')
  return cookies.map(c => c.split(';')[0]).join('; ')
}

/** `makeRpc` 的入参（各站点差异全参数化）。 */
export interface MakeRpcOptions {
  /** rpcId 前缀（`smoke-` / `cls-` / `snap-` …）。 */
  prefix: string
  /** 给了才挂 `AbortSignal.timeout`（原仅 preset.e2e 有）。 */
  timeoutMs?: number | null
  /** 失败信息拼法（各站点文案与截断长度不同——逐字保形）；`body` = 解析后的响应载荷。 */
  errorOf: (endpoint: string, body: unknown) => string
}

/** `client-request` 调用器（返回值 = `result.value`，形状随 endpoint 而定）。 */
export type RpcCaller = (base: string, cookie: string, endpoint: string, args?: unknown) => Promise<unknown>

/** 取 `result.value`；`result.ok !== true` → null（失败，由调用方拼文案）。 */
function rpcValueOf(payload: unknown): { ok: boolean, value?: unknown } {
  const result = asRecord(asRecord(payload)?.result)
  if (result?.ok !== true) return { ok: false }
  return { ok: true, value: result.value }
}

/**
 * 造 `client-request` RPC 调用器。各站点差异全部参数化（**原值**）：
 *   · `prefix`：rpcId 前缀（`smoke-` / `cls-` / `snap-` …）；
 *   · `timeoutMs`：给了才挂 `AbortSignal.timeout`（原仅 preset.e2e 有）；
 *   · `errorOf(endpoint, body)`：失败信息拼法（各站点文案与截断长度不同——逐字保形）。
 */
export function makeRpc({ prefix, timeoutMs = null, errorOf }: MakeRpcOptions): RpcCaller {
  if (typeof errorOf !== 'function') throw new TypeError('makeRpc: errorOf 必填（失败文案 owner = 调用站点）')
  let seq = 0
  return async (base: string, cookie: string, endpoint: string, args?: unknown): Promise<unknown> => {
    const init: RequestInit = {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ type: 'client-request', rpcId: `${prefix}${++seq}`, method: endpoint, payload: { args } }),
    }
    if (timeoutMs !== null) init.signal = AbortSignal.timeout(timeoutMs)
    const response = await fetch(`${base}/api/${endpoint}`, init)
    const body: unknown = await response.json()
    const outcome = rpcValueOf(body)
    if (!outcome.ok) throw new Error(errorOf(endpoint, body))
    return outcome.value
  }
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

/** 原生 fetch 的 client-request RPC 单发：POST `/api/<endpoint>` + JSON 信封 + 解析响应体。
 *  只做「发一次、解一次」——失败判据与文案仍归调用站点（不同冒烟的红态语义不同）。
 *  `idPrefix` 只影响信封里可读的 rpcId 前缀（排障时区分来源），不参与判据。 */
export async function postClientRequest(
  { base, cookie, rpcId, idPrefix, endpoint, args }:
  { base: string, cookie: string, rpcId: number, idPrefix: string, endpoint: string, args: unknown },
): Promise<unknown> {
  const response = await fetch(`${base}/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ type: 'client-request', rpcId: `${idPrefix}-${rpcId}`, method: endpoint, payload: { args } }),
  })
  return response.json()
}
