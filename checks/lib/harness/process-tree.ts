// process-tree.ts — 读取当前进程父子表，判断 listener 是否属于本场子进程树。
// 与 process-group.ts 分开：后者被 spec 直引，不得带入 node:child_process。
import { spawnSync } from 'node:child_process'
import { pidInProcessTree } from './process-group.ts'

/** 读取当前进程父子表；ps 不可用时返回 null，不把未知当成无关。 */
export function readProcessParentMap(): Map<number, number> | null {
  const result = spawnSync('ps', ['-ax', '-o', 'pid=,ppid='], { encoding: 'utf8' })
  if (result.error !== undefined || result.status !== 0 || typeof result.stdout !== 'string') return null
  const parentOf = new Map<number, number>()
  for (const line of result.stdout.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s*$/.exec(line)
    if (match === null) continue
    parentOf.set(Number(match[1]), Number(match[2]))
  }
  return parentOf
}

/** 进程启动时刻（ps lstart）；读不到 → null（不猜，按 pid 存活旧语义）。 */
export function processStartMsOf(pid: number): number | null {
  const result = spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' })
  if (result.error !== undefined || result.status !== 0) return null
  const ms = Date.parse(result.stdout.trim())
  return Number.isFinite(ms) ? ms : null
}

/**
 * 当前进程树是否包含 pid。
 * @returns true/false = 已确认；null = 无法读取进程表。
 */
export function processTreeContains(rootPid: number, pid: number): boolean | null {
  if (!Number.isSafeInteger(rootPid) || rootPid <= 1 || !Number.isSafeInteger(pid) || pid <= 1) return false
  if (pid === rootPid) return true
  const parentOf = readProcessParentMap()
  if (parentOf === null) return null
  return pidInProcessTree(pid, rootPid, parentOf)
}
