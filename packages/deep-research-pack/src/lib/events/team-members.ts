/**
 * team-members.ts — 0.2.2 驾驶舱共享成员折算核（零 React / 零运行时 vendor 依赖，keyless 可直测）。
 *
 * 0.2.2 中 `agentTeam` 投影移除了 `members` 字段，成员发现单一真源统一收敛为 Lead 会话的
 * `subagentCatalog` 投影（v3 带 `name` / `label` / `mode`），忙闲状态取法对齐上游 `ui-subagent`
 * （`statuses.get(id)?.running ?? summaries[id]?.running`）。
 */

export interface SubagentCatalogEntryLike<Id extends string = string> {
  readonly id: Id
  readonly createdAt?: number
  readonly mode?: 'one-shot' | 'external' | 'continuable' | 'unknown' | (string & {})
  readonly label?: string
  readonly name?: string
}

export interface SessionRunningLike {
  readonly running?: boolean | undefined
  readonly projectionValues?: {
    readonly subagentTiming?: {
      readonly lastTurnCompleted?: boolean | undefined
    } | undefined
  } | undefined
}

export type DerivedMemberPhase = 'active' | 'inactive' | 'provisioning' | 'failed'

export interface DerivedTeamMember<Id extends string = string> {
  readonly id: Id
  readonly name: string
  readonly label: string
  readonly mode: string
  readonly running: boolean
  readonly phase: DerivedMemberPhase
}

/**
 * 从 Lead 的 `subagentCatalog` 与运行态状态表派生统一成员视图（供 StatusTab / GraphTab / ToolCard 共享）。
 */
export function deriveTeamMembers<Id extends string = string>(
  catalog: readonly SubagentCatalogEntryLike<Id>[] | undefined,
  statuses?: ReadonlyMap<Id, SessionRunningLike> | ReadonlyMap<string, SessionRunningLike> | null,
  summaries?: Readonly<Record<string, SessionRunningLike | undefined>> | null,
): readonly DerivedTeamMember<Id>[] {
  const rawCatalog: unknown = catalog
  if (!Array.isArray(rawCatalog) || catalog === undefined || catalog.length === 0) return []
  return catalog.map((entry) => {
    const rawName = typeof entry.name === 'string' && entry.name.trim() !== '' ? entry.name.trim() : undefined
    const rawLabel = typeof entry.label === 'string' && entry.label.trim() !== '' ? entry.label.trim() : undefined
    const name = rawName ?? rawLabel ?? entry.id
    const label = rawLabel ?? name
    const summary = summaries?.[entry.id]
    const running = (statuses?.get(entry.id)?.running ?? summary?.running) === true
    const lastTurnCompleted = summary?.projectionValues?.subagentTiming?.lastTurnCompleted
    const phase: DerivedMemberPhase = running
      ? 'active'
      : lastTurnCompleted === false
        ? 'failed'
        : 'inactive'
    return {
      id: entry.id,
      name,
      label,
      mode: typeof entry.mode === 'string' ? entry.mode : 'unknown',
      running,
      phase,
    }
  })
}

/** 按成员名或会话 id 在派生目录中定位成员（供工具卡一键跳转子会话）。 */
export function matchCatalogMember<T extends { readonly id: string; readonly name: string }>(
  members: readonly T[],
  nameOrId: string | null | undefined,
): T | undefined {
  if (typeof nameOrId !== 'string') return undefined
  const target = nameOrId.trim()
  if (target === '') return undefined
  return members.find(m => m.name === target || m.id === target)
}

/**
 * 判断子代理成员是否具备可打开的本地子会话（BUG-711 / DSH 0.2.2 契约）：
 * `mode === 'external'` 的外部子代理没有本地可继续子会话，不发起 follow 也不渲染跳转按钮。
 */
export function canOpenMemberSession(member: { readonly mode?: string | undefined }): boolean {
  return member.mode !== 'external'
}
