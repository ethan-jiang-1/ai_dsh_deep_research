/**
 * session-observation.ts —— 观察面的会话解算：队员子会话 → 持久父 Lead 会话（BUG-653）。
 *
 * 事故形态：`openMember` 切入 origin 为队员（`RESEARCH_TOOL_KEYS[3]`）的会话后，研究状态 / 配置 /
 * 顶栏胶囊 / 交付监听全部拿**裸子会话 id** 去 `follow()`。vendor `session-controller` 的
 * `validateAddress` 对 `address.kind === 'session'` 且 header.origin 为队员来源的会话直接抛
 * `RemoteError: subagent Sessions require their durable parent address`——四个面同时崩。
 *
 * 解算规则与 `ResearchGraphTab` 既有范式一致：读当前会话快照的 `subagent.address.parentSessionId`，
 * 缺席（普通会话）即返回自身。队员子会话没有自己的 run bundle / 团队投影，观察它的父 Lead 才是产品语义。
 *
 * 为什么这里只有一个结构化读取函数：宿主快照类型随 vendor 演进，业务件不得各自发明 `as {...}`；
 * 本模块是这份投影的唯一家（选择器面收 `unknown`，真实 `useSession` 因参数逆变可直接传入）。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** 会话快照选择器钩子的结构形状（真实 `useSession` 的参数逆变可赋值）。 */
export type SessionSnapshotHook = <T>(selector: (snapshot: unknown) => T) => T

interface SubagentSnapshotLike {
  readonly running?: boolean
  readonly subagent?: {
    readonly address?: { readonly parentSessionId?: SessionId } | null
  } | null
}

function asSnapshotLike(snapshot: unknown): SubagentSnapshotLike | undefined {
  return snapshot === null || typeof snapshot !== 'object' ? undefined : snapshot as SubagentSnapshotLike
}

/** 取会话快照的持久父会话 id；普通会话 / 快照缺席 → undefined。 */
export function parentSessionIdOf(snapshot: unknown): SessionId | undefined {
  return asSnapshotLike(snapshot)?.subagent?.address?.parentSessionId
}

/** 会话是否正在跑（顶栏胶囊的 shimmer 依据）。 */
export function sessionRunningOf(snapshot: unknown): boolean {
  return asSnapshotLike(snapshot)?.running === true
}

/**
 * 解算观察目标会话。
 * @param useSession - 会话快照选择器钩子；不可用时退化为自身。
 * @param sessionId - 页签 / 槽位拿到的会话 id。
 * @returns 队员子会话 → 父 Lead 会话 id；其它 → 原 id。
 */
export function useObservedSessionId(
  useSession: SessionSnapshotHook | undefined,
  sessionId: SessionId | undefined,
): SessionId | undefined {
  const parent = useSession?.((snapshot) => parentSessionIdOf(snapshot))
  return parent ?? sessionId
}
