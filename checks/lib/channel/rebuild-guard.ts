// checks/lib/channel/rebuild-guard.ts — host 漂移"自愈重建"前的在飞守卫（keyless 纯 fs）。
//
// host 侧变更多久都得重启进程。停通道的代价 = 正在写的那个回合丢日志尾部（BUG-007），
//   · 开回合 + 长时间没写（HITL 挂着）→ 不阻碍：重启不会终局化挂起的 ask（BUG-009 实测），
import { readdirSync, statSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { join } from 'node:path'
import { readSessionEvents, resolveSessionLog } from '../shared/session-log.ts'
import { turnOpenOf } from '../shared/turn-shape.ts'
export const ACTIVE_TURN_WINDOW_MS = 5 * 60_000
export const UNREADABLE_WINDOW_MS = 60_000
export interface RebuildBlocker {
  sessionId: string
  group: string
  mtimeMs: number
  reason: 'active-turn' | 'unreadable'
}
export interface InFlightBlockersOptions {
  sessionsRoot: string
  now?: number
  activeWindowMs?: number
  unreadableWindowMs?: number
}
const errnoCodeOf = (error: unknown): string | undefined =>
  error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined
export function inFlightBlockersOf({
  sessionsRoot,
  now = Date.now(),
  activeWindowMs = ACTIVE_TURN_WINDOW_MS,
  unreadableWindowMs = UNREADABLE_WINDOW_MS,
}: InFlightBlockersOptions): RebuildBlocker[] {
  const blockers: RebuildBlocker[] = []
  let groups: Dirent[]
  try { groups = readdirSync(sessionsRoot, { withFileTypes: true }) } catch (error) {
    if (errnoCodeOf(error) === 'ENOENT') return blockers
    // BUG-1231：读不出 ≠ 没有在飞回合。EACCES/IO 等失败必须保守报阻碍（fail-closed）。
    blockers.push({ sessionId: '<sessions-root-unreadable>', group: '', mtimeMs: now, reason: 'unreadable' })
    return blockers
  }
  const horizon = Math.max(activeWindowMs, unreadableWindowMs)
  for (const group of groups) {
    if (!group.isDirectory()) continue
    let sessions: Dirent[]
    try { sessions = readdirSync(join(sessionsRoot, group.name), { withFileTypes: true }) } catch (error) {
      if (errnoCodeOf(error) === 'ENOENT') continue
      blockers.push({ sessionId: '<group-unreadable>', group: group.name, mtimeMs: now, reason: 'unreadable' })
      continue
    }
    for (const session of sessions) {
      if (!session.isDirectory()) continue
      const dir = join(sessionsRoot, group.name, session.name)
      const logPath = resolveSessionLog(dir)
      if (logPath === null) continue
      let mtimeMs: number
      try { mtimeMs = statSync(logPath).mtimeMs } catch (error) {
        if (errnoCodeOf(error) === 'ENOENT') continue
        blockers.push({ sessionId: session.name, group: group.name, mtimeMs: now, reason: 'unreadable' })
        continue
      }
      const age = now - mtimeMs
      if (age > horizon) continue
      const { readable, events } = readSessionEvents(logPath)
      if (!readable) {
        if (age <= unreadableWindowMs) {
          blockers.push({ sessionId: session.name, group: group.name, mtimeMs, reason: 'unreadable' })
        }
        continue
      }
      if (turnOpenOf(events) && age <= activeWindowMs) {
        blockers.push({ sessionId: session.name, group: group.name, mtimeMs, reason: 'active-turn' })
      }
    }
  }
  return blockers.sort((a, b) => b.mtimeMs - a.mtimeMs)
}
export function rebuildDecision(
  blockers: readonly RebuildBlocker[] | null | undefined,
  { force = false }: { force?: boolean } = {},
): { allowed: boolean; reason: 'idle' | 'in-flight' | 'forced' } {
  if (Array.isArray(blockers) && blockers.length > 0) {
    return force ? { allowed: true, reason: 'forced' } : { allowed: false, reason: 'in-flight' }
  }
  return { allowed: true, reason: 'idle' }
}
