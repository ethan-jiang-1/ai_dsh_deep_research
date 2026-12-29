// process-group.ts — 对已 detach 的子进程组执行有界 SIGTERM → SIGKILL，并确认组内进程消失。
// 只接受本进程 spawn 的 detached 子进程；调用方仍须确认不会把该 pid 对应的组交给无关进程。

/** 只需要 pid 和信号能力；真实 `ChildProcess` 满足，不把运行时依赖带进 keyless 回归。 */
export interface ProcessGroupChild {
  readonly pid?: number | undefined
  kill(signal?: NodeJS.Signals | number): boolean
}

/** 停止进程组的可注入边界；缺省使用真实信号和等待。 */
export interface StopProcessGroupOptions {
  graceMs?: number
  killWaitMs?: number
  pollMs?: number
  kill?: (pid: number, signal: NodeJS.Signals | 0) => void
  sleep?: (ms: number) => Promise<void>
}

function errorCodeOf(error: unknown): string | null {
  if (error === null || typeof error !== 'object' || !('code' in error)) return null
  return typeof error.code === 'string' ? error.code : null
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 等待一个 detached 子进程组静默。
 * @param child - 本进程 spawn 的 detached 子进程；空值视为没有需要清理的对象。
 * @returns null = 已确认组不存在；字符串 = 无法确认或清理失败的原因。
 */
export async function stopProcessGroup(
  child: ProcessGroupChild | null | undefined,
  { graceMs = 2_000, killWaitMs = 2_000, pollMs = 25, kill = (target, signal) => { process.kill(target, signal) }, sleep = ms => new Promise<void>(done => setTimeout(done, ms)) }: StopProcessGroupOptions = {},
): Promise<string | null> {
  if (child === null || child === undefined) return null
  const pid = child.pid
  // Node 在 spawn 失败（ENOENT/EAGAIN/EMFILE）时给 child 但 pid 为 undefined——从未有进程组，
  // 属「没有需要清理的对象」，不能判成「清理未确认」把运行锁永久留下（BUG-1205）。
  if (pid === undefined) return null
  if (!Number.isSafeInteger(pid) || pid <= 1) return `无法确认 detached 子进程组 pid：${String(pid)}`

  let probeError = 'unknown error'
  const alive = (): boolean | null => {
    try {
      kill(-pid, 0)
      return true
    } catch (error) {
      const code = errorCodeOf(error)
      if (code === 'ESRCH') return false
      // 同仓 run-lock 的判据：EPERM 可能只是短暂的权限/沙箱窗口，不把它当成已消失。
      if (code === 'EPERM') return true
      probeError = messageOf(error)
      return null
    }
  }
  const waitGone = async (ms: number): Promise<boolean | null> => {
    const polls = Math.max(1, Math.ceil(ms / pollMs))
    for (let i = 0; i < polls; i += 1) {
      const state = alive()
      if (state === false) return true
      if (state === null) return null
      if (i + 1 < polls) await sleep(pollMs)
    }
    return false
  }
  const send = (signal: NodeJS.Signals): void => {
    try { kill(-pid, signal) } catch (error) {
      if (errorCodeOf(error) !== 'ESRCH') probeError = `${signal}: ${messageOf(error)}`
    }
    try { child.kill(signal) } catch { /* child may have exited */ }
  }

  const initial = alive()
  if (initial === null) return `无法探测 detached 子进程组 ${pid}：${probeError}`
  if (!initial) return null
  send('SIGTERM')
  const afterTerm = await waitGone(graceMs)
  if (afterTerm === null) return `SIGTERM 后无法探测 detached 子进程组 ${pid}：${probeError}`
  if (afterTerm) return null
  send('SIGKILL')
  const afterKill = await waitGone(killWaitMs)
  if (afterKill === null) return `SIGKILL 后无法探测 detached 子进程组 ${pid}：${probeError}`
  if (afterKill) return null
  return `detached 子进程组 ${pid} 在 SIGTERM → SIGKILL 后仍存在（无法确认静默）`
}

/** 判断 pid 是否为 rootPid 本身或其后代；parentOf 缺失或成环时返回 false。 */
export function pidInProcessTree(
  pid: number,
  rootPid: number,
  parentOf: ReadonlyMap<number, number>,
): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 1 || !Number.isSafeInteger(rootPid) || rootPid <= 1) return false
  if (pid === rootPid) return true
  let current = pid
  const seen = new Set<number>()
  while (true) {
    if (seen.has(current)) return false
    seen.add(current)
    const parent = parentOf.get(current)
    if (parent === undefined || parent <= 1) return false
    if (parent === rootPid) return true
    current = parent
  }
}
