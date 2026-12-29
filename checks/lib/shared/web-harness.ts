// web-harness.ts — DSH web 冒烟族共用的**启停与通道**单一正本（keyless；子进程 + fetch）。
//
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { waitForWebBanner } from './web-banner.ts'
import { redactBlackboxText } from '../channel/dev-blackbox.ts'
import { parseStartupDiagnosticLog } from '../analyze/live-incident-core.ts'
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
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
export async function authenticate(base: string, token: string): Promise<string> {
  const response = await fetch(`${base}/?token=${token}`, { redirect: 'manual' })
  const cookies = response.headers.getSetCookie()
  if (cookies.length === 0) throw new Error('token 交换没有拿到 cookie')
  return cookies.map(c => c.split(';')[0]).join('; ')
}
export interface MakeRpcOptions {
  prefix: string
  timeoutMs?: number | null
  errorOf: (endpoint: string, body: unknown) => string
}
export type RpcCaller = (base: string, cookie: string, endpoint: string, args?: unknown) => Promise<unknown>
function rpcValueOf(payload: unknown): { ok: boolean, value?: unknown } {
  const result = asRecord(asRecord(payload)?.result)
  if (result?.ok !== true) return { ok: false }
  return { ok: true, value: result.value }
}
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
