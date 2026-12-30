/**
 * cross-panel-state.ts — 跨面板共享客户端状态的单一权威选择器与和解器（M3.2）。
 *
 * 统一收口侧栏（`ResearchSidebarBrowser` / `research-sidebar-wiring`）、首屏（`StartCard`）、
 * 全局工作台（`ResearchHubPanel`）与顶栏胶囊（`ResearchHeaderPill`）共享的四类状态语义：
 *   1. `selectedWorkspacePath`：工作区路径归一与存在性收敛（单工作区或已删除路径统一回落 `null`，BUG-531/614）；
 *   2. `archivedSessionIds`：统一归档集合派生与缺省空 hook；
 *   3. `deliveredPath`：统一终稿交付路径判定（Host `researchRun` 投影 / 显式回执）；
 *   4. `hubLeaveGuard`：委托 `createHubNavControl`（`rightbar-nav.ts`）唯一持有，本模块导出只读辅助契约。
 */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { asRecord } from '../../lib/shared/text-fold.ts'
import { isInternalMethodSession } from '../../lib/workspace/sidebar-partition.ts'
import { SUBAGENT_ORIGIN_KEY } from './keys.ts'

export interface SharedWorkspaceItemLike {
  readonly workspaceId?: string
  readonly title?: string
  readonly path: string
  readonly sessionIds?: readonly string[]
}

export interface SharedWorkspacesStateLike {
  readonly phase?: string
  readonly items?: readonly SharedWorkspaceItemLike[]
  readonly archivedSessionIds: readonly string[]
}

export interface DeliveredProjectionLike {
  readonly deliveredPath?: string | null
}

/** 缺省只读空工作区选择观测源（未注入 `selectedWorkspacePath` 时复用）。 */
export const EMPTY_SELECTED_WORKSPACE_OBSERVABLE: HostObservable<string | null> = {
  getSnapshot: (): string | null => null,
  subscribe: (): (() => void) => () => {},
}

/** 未注入 `useWorkspaces` 时的统一空选择器 hook。 */
export function useEmptySharedWorkspaces<T>(selector: (state: SharedWorkspacesStateLike) => T): T {
  return selector({ archivedSessionIds: [] })
}

/** 跨面板统一工作区路径归一化（先去空白、反斜杠归一、去尾斜杠，空串归 null）。 */
export function normalizeWorkspacePath(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const normalized = raw.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  return normalized === '' ? null : normalized
}

/**
 * 单一和解器：校验 `selectedPath` 在当前活工作区列表下是否仍有效。
 * - `phase === 'pending'` 或 `items` 尚未就绪时暂保留当前选择（不抢跑清零）；
 * - 工作区总数 ≤ 1 或所选路径已从 `items` 删除时统一收敛为 `null`（BUG-531 / BUG-614）。
 */
export function resolveEffectiveWorkspacePath(
  selectedPath: string | null | undefined,
  items: readonly SharedWorkspaceItemLike[] | undefined,
  phase?: string,
): string | null {
  const normalized = normalizeWorkspacePath(selectedPath)
  if (normalized === null) return null
  const rawItems: unknown = items
  if (!Array.isArray(rawItems) || items === undefined || phase === 'pending') return normalized
  if (items.length <= 1) return null
  const matched = items.find(ws => normalizeWorkspacePath(ws.path) === normalized)
  return matched !== undefined ? matched.path : null
}

/** 跨面板统一的 `archivedSessionIds` 集合派生。 */
export function archivedSessionSetOf(state: { readonly archivedSessionIds?: readonly string[] } | undefined): ReadonlySet<string> {
  const ids = state?.archivedSessionIds
  return Array.isArray(ids) && ids.length > 0 ? new Set<string>(ids) : new Set<string>()
}

/** 跨面板统一的终稿交付路径判定（优先显式回执/投影 deliveredPath，空白串归一为 null）。 */
export function deliveredPathOf(
  projection: DeliveredProjectionLike | null | undefined,
  fallbackPath?: string | null,
): string | null {
  const primary = projection?.deliveredPath
  if (typeof primary === 'string' && primary.trim() !== '') return primary.trim()
  if (typeof fallbackPath === 'string' && fallbackPath.trim() !== '') return fallbackPath.trim()
  return null
}

export interface AnchorSessionSnapshotLike {
  readonly ids?: readonly SessionId[] | undefined
  readonly byId: Readonly<Record<string, unknown>>
}

function mainViewCountOfRow(row: unknown): number {
  const count = asRecord(asRecord(row)?.retainedBy)?.mainView
  return typeof count === 'number' ? count : 0
}

function isUsableWorkspaceAnchor(
  id: string,
  row: unknown,
  archivedSet: ReadonlySet<string>,
  targetNormCwd: string | null,
): boolean {
  const rec = asRecord(row)
  if (rec === null || archivedSet.has(id)) return false
  const origin = rec.origin
  if (origin === SUBAGENT_ORIGIN_KEY || origin === 'side') return false
  const preset = rec.agentPreset
  const pv = asRecord(rec.projectionValues)
  if (isInternalMethodSession({
    id,
    ...(typeof preset === 'string' ? { agentPreset: preset } : {}),
    ...(pv !== null ? { projectionValues: pv } : {}),
  })) return false
  if (targetNormCwd === null) return true
  const cwd = typeof rec.cwd === 'string' ? rec.cwd : undefined
  return normalizeWorkspacePath(cwd) === targetNormCwd
}

/**
 * 跨面板单一锚点会话选择器（供 `apply.ts`、`useSidebarArchives`、`ResearchHubPanel` 共用）：
 * 排除已归档、队员子会话、`side` 旁路与内部 `method-coach`/`method-editor` 会话，按
 * `preferredSessionId → retainedBy.mainView > 0 → storedSessionId → 首个匹配工作区会话` 顺序挑选。
 */
export function pickWorkspaceAnchorSession(input: {
  readonly sessions: AnchorSessionSnapshotLike
  readonly archivedSet: ReadonlySet<string>
  readonly targetWorkspaceCwd: string | null
  readonly storedSessionId?: string | null | undefined
  readonly preferredSessionId?: SessionId | null | undefined
}): SessionId | null {
  const { sessions, archivedSet, storedSessionId, preferredSessionId } = input
  const targetNormCwd = normalizeWorkspacePath(input.targetWorkspaceCwd)
  const ids: readonly SessionId[] = Array.isArray(sessions.ids) ? sessions.ids : []

  if (
    preferredSessionId !== undefined
    && preferredSessionId !== null
    && isUsableWorkspaceAnchor(preferredSessionId, sessions.byId[preferredSessionId], archivedSet, targetNormCwd)
  ) {
    return preferredSessionId
  }
  for (const id of ids) {
    const row = sessions.byId[id]
    if (isUsableWorkspaceAnchor(id, row, archivedSet, targetNormCwd) && mainViewCountOfRow(row) > 0) {
      return id
    }
  }
  if (storedSessionId !== undefined && storedSessionId !== null) {
    const matchedStored = ids.find(id => id === storedSessionId)
    if (
      matchedStored !== undefined
      && isUsableWorkspaceAnchor(matchedStored, sessions.byId[matchedStored], archivedSet, targetNormCwd)
    ) {
      return matchedStored
    }
  }
  for (const id of ids) {
    if (isUsableWorkspaceAnchor(id, sessions.byId[id], archivedSet, targetNormCwd)) {
      return id
    }
  }
  return null
}
