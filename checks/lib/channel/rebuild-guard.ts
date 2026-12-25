// checks/lib/channel/rebuild-guard.ts — host 漂移"自愈重建"前的在飞守卫（keyless 纯 fs）。
//
// 为什么存在（2026-11-30 用户定调："启动后直接把 URL 拿出来"）：host 侧漂移必须停通道重建
// 镜像——host 代码在 boot 时装载并缓存，就地把文件同步过去不会更新加载面。这不是本仓自创口径：
// vendor/dsh `scripts/dev-web.ts` 写得很清楚，只有 client 产物由宿主 stat-poll 广播 rebuilt 热载，
// host 侧变更多久都得重启进程。停通道的代价 = 正在写的那个回合丢日志尾部（BUG-007），
// 所以"不问人地自愈"必须先机械地回答一句：现在还有没有人在写。
//
// 判据分层（与 vendor/dsh 的重启语义对齐）：
//   · 已收口回合（turn/end 在场）→ 永不是阻碍；
//   · 开回合 + 最近 ACTIVE_TURN_WINDOW_MS 内写过 → 阻碍（正在跑，停 = 丢尾部）；
//   · 开回合 + 长时间没写（HITL 挂着）→ 不阻碍：重启不会终局化挂起的 ask（BUG-009 实测），
//     用户答复作为新消息唤醒；
//   · 日志读不出 + 刚写过 → 保守视为阻碍（读失败不许折成"没有回合"，fail-loud 同款）。
//
// 判据住这里的理由：run-driver 是带 spawn 的驱动壳（layering 禁止被 keyless 测试 import），
// 判决必须下沉成纯函数才能进回归车道。
import { readdirSync, statSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { join } from 'node:path'
import { readSessionEvents, resolveSessionLog } from '../shared/session-log.ts'
import { turnOpenOf } from '../shared/turn-shape.ts'

/** 开回合 + 近窗写过 = 在飞。5 分钟：真在跑的回合事件是流式落盘的，静默 5 分钟基本只剩 HITL 挂起。 */
export const ACTIVE_TURN_WINDOW_MS = 5 * 60_000

/** 读不出的日志只在"刚写过"时才当在飞证据（旧坏尾巴不等于有人在跑）。 */
export const UNREADABLE_WINDOW_MS = 60_000

/** 在飞守卫的一条阻碍（原因 = 开回合近窗写过 / 日志读不出但刚写过）。 */
export interface RebuildBlocker {
  sessionId: string
  group: string
  mtimeMs: number
  reason: 'active-turn' | 'unreadable'
}

/** `inFlightBlockersOf` 的入参（窗口可注入，便于测试硬化判据）。 */
export interface InFlightBlockersOptions {
  sessionsRoot: string
  now?: number
  activeWindowMs?: number
  unreadableWindowMs?: number
}

const errnoCodeOf = (error: unknown): string | undefined =>
  error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined

/**
 * 近窗会话里"仍在写"的回合清单（按 mtime 倒序，最新的在前）。
 */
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

/**
 * 自愈判决：无阻碍放行；有阻碍拒绝；`--rebuild` 显式放行（仍把阻碍清单交给调用方点名）。
 */
export function rebuildDecision(
  blockers: readonly RebuildBlocker[] | null | undefined,
  { force = false }: { force?: boolean } = {},
): { allowed: boolean; reason: 'idle' | 'in-flight' | 'forced' } {
  if (Array.isArray(blockers) && blockers.length > 0) {
    return force ? { allowed: true, reason: 'forced' } : { allowed: false, reason: 'in-flight' }
  }
  return { allowed: true, reason: 'idle' }
}
