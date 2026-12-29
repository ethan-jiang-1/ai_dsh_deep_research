// port-reclaim.ts — 端口收割执行器（checks/AGENTS.md「端口与临时路径自持有」的机械面）。
// 实测依据（2026-09-26/27，preset.e2e 出生现场）：web 服务进程不在 spawn 子进程的进程组里
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { dirname, join, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PortListenerLsofResult, PortListenerPsResult } from './port-reclaim-policy.ts'
import {
  decidePortListenerOwnership,
  parseLsofPidHandles,
  reclaimPortFinalProblem,
  reapBootedWeb,
  resolveProbePort,
} from './port-reclaim-policy.ts'
const DEFAULT_REPO_ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '../../..')
const errnoCodeOf = (error: Error | undefined): string | null =>
  error === undefined ? null : (error as NodeJS.ErrnoException).code ?? null
const inspectCommandOf = (pid: string | number): PortListenerPsResult => {
  const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
  const errCode = errnoCodeOf(r.error)
  if (r.error !== undefined || r.status !== 0) {
    return { ok: false, status: r.status, errorCode: errCode, stderr: typeof r.stderr === 'string' ? r.stderr : '' }
  }
  return { ok: true, command: r.stdout.trim() }
};
const readLsofHandles = (pid: string | number): PortListenerLsofResult => {
  const r = spawnSync('lsof', ['-p', String(pid), '-nP', '-F', 'pcnT'], { encoding: 'utf8' })
  if (r.error !== undefined || (r.status !== 0 && r.status !== 1)) {
    const code = errnoCodeOf(r.error) ?? `exit ${String(r.status)}`
    return { ok: false, reason: `lsof 失败（${code}）` }
  }
  const handles = parseLsofPidHandles(r.stdout)
  if (handles.paths.length === 0 && handles.listensPorts.length === 0) {
    return { ok: false, reason: 'lsof 未读到有效句柄' }
  }
  return { ok: true, handles }
};
export const listenersOn = (port: string | number): string[] | null => {
  const p = Number(port)
  if (!Number.isInteger(p) || p < 1 || p > 65535) return null
  const r = spawnSync('lsof', ['-t', '-nP', `-iTCP:${p}`, '-sTCP:LISTEN'], { encoding: 'utf8' })
  // BUG-1195：macOS lsof 权限/沙箱报错可能 exit 1 且 stderr 非空，不得当空闲端口放行。
  if (r.error !== undefined || (r.status !== 0 && r.status !== 1)) return null
  if (r.status === 1 && r.stderr.trim() !== '') return null
  return r.stdout.split('\n').map(x => x.trim()).filter(Boolean)
};
const sleep = (ms: number): Promise<void> => new Promise<void>(resolve => { setTimeout(resolve, ms) })
const canonicalDir = (dir: string): string => {
  try { return realpathSync(dir) } catch { return resolvePath(dir) }
}
export const reclaimPort = async (
  port: number,
  options: { repoRoot?: string; homeDir?: string } = {},
) => {
  const repoRoot = canonicalDir(options.repoRoot ?? DEFAULT_REPO_ROOT)
  const homeDir = canonicalDir(options.homeDir ?? process.env.DSH_HOME ?? process.env.DSH_DEV_HOME ?? join(repoRoot, 'runtime/harness-home'))
  for (let attempt = 0; attempt < 3; attempt++) {
    const pids = listenersOn(port)
    if (pids === null) return `lsof 缺席，跳过端口 ${port} 收割校验（本机无 lsof）`
    if (pids.length === 0) return null
    for (const pid of pids) {
      const decision = decidePortListenerOwnership({
        pid,
        port,
        psResult: inspectCommandOf(pid),
        readLsofHandles,
        stillListening: (targetPid, targetPort) => {
          const current = listenersOn(targetPort)
          return current === null ? true : current.includes(String(targetPid))
        },
        repoRoot,
        homeDir,
      })
      if (decision.action === 'gone') continue
      if (decision.action === 'refuse') return decision.reason
      const targetPid = Number(pid)
      if (!Number.isSafeInteger(targetPid) || targetPid <= 1) {
        return `端口 ${port} 返回异常 pid ${pid}——拒绝 SIGKILL`
      }
      try { process.kill(targetPid, 'SIGKILL') } catch { /* 已死 */ }
    }
    await sleep(800)
  }
  // BUG-1200：收尾的 lsof 不可读（null）不是「已释放」；判据与纯策略同源。
  return reclaimPortFinalProblem(port, listenersOn(port))
};
const allocateEphemeralPort = async (): Promise<number> => {
  const chosen = await pickFreePort()
  if (chosen === null) throw new Error('allocateEphemeralPort: 找不到空闲端口')
  return chosen
};
/** 行为探针统一端口准备入口（预收割失败自动回落临时端口，BUG-136）。 */
export const prepareProbePort = (preferredPort: number, label = 'probe'): Promise<number> => resolveProbePort(preferredPort, {
  reclaim: reclaimPort,
  allocateFreePort: allocateEphemeralPort,
  onFallback: (from, to, reason) => {
    console.error(`${label}: 端口 ${from} 预收割失败（${reason}）——自动改用临时端口 ${to}`)
  },
})
/** 行为探针统一 finally 收割入口（整组 SIGKILL + 按端口回收孙进程，BUG-136）。 */
export const cleanupBootedProbe = (
  booted: Parameters<typeof reapBootedWeb>[0],
  port: number,
): Promise<string | null> => reapBootedWeb(booted, port, { reclaim: reclaimPort })
/** 取一个空闲端口（bind 0 后关闭；失败 null）。并行入口各自持有，避免固定端口互撞（BUG-315–317）。 */
export async function pickFreePort(): Promise<number | null> {
  const { createServer: openServer } = await import('node:net')
  return new Promise<number | null>((resolve) => {
    const server = openServer()
    server.once('error', () => { resolve(null) })
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : null
      server.close(() => { resolve(port) })
    })
  })
}
