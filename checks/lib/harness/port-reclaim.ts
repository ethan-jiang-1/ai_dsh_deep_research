// port-reclaim.ts — 端口收割执行器（checks/AGENTS.md「端口与临时路径自持有」的机械面）。
// 实测依据（2026-09-26/27，preset.e2e 出生现场）：web 服务进程不在 spawn 子进程的进程组里
// （SIGTERM / 整组 SIGKILL 都够不着——连跑三次实测，每次跑完端口仍被占、下一次冒烟直接
// EADDRINUSE），按**端口**收割才可靠；web 有 supervisor 式监听重建行为，杀完立刻验存在竞态
// 窗口——三轮"杀→等→验"，仍不干净才 fail-loud（一个只在单独运行时通过的脚本是脚本的缺陷）。
// 消费方：checks/smoke/preset.e2e.ts（boot 失败兜底 + 收尾双保险）、
// checks/smoke/release.entry.ts（⑤ 安装域冒烟后的释放验证——preset.e2e 被外层超时击杀
// 时其 finally 不及跑，web 孙进程独立进程组会漏占端口）。
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { dirname, join, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PortListenerLsofResult, PortListenerPsResult } from './port-reclaim-policy.ts'
import {
  decidePortListenerOwnership,
  parseLsofPidHandles,
  reapBootedWeb,
  resolveProbePort,
} from './port-reclaim-policy.ts'

const DEFAULT_REPO_ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '../../..')

/** 取 spawn 失败的 errno code（`ps`/`lsof` 缺席与沙箱 EPERM/status 需区分）。 */
const errnoCodeOf = (error: Error | undefined): string | null =>
  error === undefined ? null : (error as NodeJS.ErrnoException).code ?? null

/**
 * 读取进程命令行，保留 EPERM/status/stderr 供沙箱回退判据区分"已退出"与"权限拦截"。
 * @param pid - 目标进程。
 */
const inspectCommandOf = (pid: string | number): PortListenerPsResult => {
  const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
  const errCode = errnoCodeOf(r.error)
  if (r.error !== undefined || r.status !== 0) {
    return { ok: false, status: r.status, errorCode: errCode, stderr: typeof r.stderr === 'string' ? r.stderr : '' }
  }
  return { ok: true, command: r.stdout.trim() }
};

/**
 * 读取指定 PID 的打开句柄与监听端口（仅在 `ps` 报 EPERM 时作二次核验）。
 * @param pid - 目标进程。
 */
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
  if (r.status === 1 && (r.stderr ?? '').trim() !== '') return null
  return r.stdout.split('\n').map(x => x.trim()).filter(Boolean)
};

const sleep = (ms: number): Promise<void> => new Promise<void>(resolve => { setTimeout(resolve, ms) })

// 返回 null = 端口已释放；非 null = 残留/降级描述（fail-loud 依据——lsof 缺席同样返回描述，
// 与 preset.e2e 既有语义一致：无法校验就不宣称已释放）。
const canonicalDir = (dir: string): string => {
  try { return realpathSync(dir) } catch { return resolvePath(dir) }
}

/**
 * 按端口收割监听进程（三轮"杀→等→验"，仍不干净才 fail-loud）。
 * @param port - 目标端口。
 * @param options.repoRoot - 仓根（归属判定的锚）。
 * @param options.homeDir - 隔离 home（归属判定的锚）。
 * @returns null = 端口已释放；非 null = 残留/降级描述。
 */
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
        return `端口 ${port} 返回异常 pid ${String(pid)}——拒绝 SIGKILL`
      }
      try { process.kill(targetPid, 'SIGKILL') } catch { /* 已死 */ }
    }
    await sleep(800)
  }
  const left = listenersOn(port)
  // BUG-1200：收尾的 lsof 不可读（null）不是「已释放」；与循环内同一 fail-closed 口径。
  if (left === null) return `端口 ${port} 收尾 lsof 探测失败，无法确认已释放`
  return left.length > 0 ? `端口 ${port} 用后未释放（残留 pid ${left.join(',')}）` : null
};

/** bind 0 取一个临时空闲端口（委托给 `pickFreePort`，消除双份探测实现）。 */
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
