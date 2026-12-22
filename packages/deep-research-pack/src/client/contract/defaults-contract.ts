/**
 * contract/defaults-contract — 项目研究默认（defaults）的只读契约、标签投影与订阅 Hook。
 *
 * 供 defaults/（写状态实现）、research-status/（Act 2A 基线与协议展示）、start-and-chrome/
 * 与 contract/status-types 共享，切断跨业务域直接 import。
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  selectSessionResearchProjection,
  type ResearchSessionsSnapshotLike,
} from '../../lib/events/research-projection.ts'
import type { MethodLibraryReadResult } from '../../lib/method-library/method-library-read.ts'
import {
  isDefaultsEditableBeforeCommit,
  type Authority,
  type DefaultsAxis,
  type DefaultsPatch,
  type DefaultsProblem,
  type DefaultsValue,
  type EffortBand,
  type OutputShape,
  type Recency,
  type SourceFamily,
} from '../../lib/workspace/research-defaults.ts'

/** `remote.workspaceFiles.read` 的 client 闭包（apply.ts 的 readText 形态）。 */
export type DefaultsReadText = (
  sessionId: SessionId,
  path: string,
  signal: AbortSignal,
  limit?: number,
  missingOk?: boolean,
) => Promise<string | null>

/** 工作区目录列举（区分「文件缺席」与「文件在但读不回」）。 */
export type DefaultsListDir = (
  sessionId: SessionId,
  path: string,
  signal: AbortSignal,
) => Promise<readonly { readonly type: string; readonly name: string }[] | null>

/** 方法库全文读取（分页拼装归 workspace-files）。 */
export type DefaultsReadLibrary = (
  sessionId: SessionId,
  path: string,
  signal: AbortSignal,
) => Promise<MethodLibraryReadResult>

/** `/research-defaults` 的 Remote 结果最小面。 */
export interface CommandExecutionLike {
  readonly result: {
    readonly kind: 'success' | 'error'
    readonly text?: string
  }
}

export type CommandRemoteResult =
  | { readonly ok: true; readonly value: CommandExecutionLike }
  | { readonly ok: false; readonly error: unknown }

export type DefaultsExecute = (sessionId: SessionId, line: string) => Promise<CommandRemoteResult>

/** 一次写/读的回执。 */
export interface DefaultsOutcome {
  readonly kind: 'ok' | 'error'
  readonly code?: string
  readonly revision?: number
  readonly detail?: string
}

/** 面板/按钮消费的状态快照。 */
export interface DefaultsSnapshot {
  readonly phase: 'loading' | 'ready' | 'unreadable'
  readonly value: DefaultsValue
  readonly problems: readonly DefaultsProblem[]
  readonly warnings: readonly DefaultsProblem[]
  readonly methodDefault: string | null
  readonly methodConflict: boolean
  readonly methodRead: 'ok' | 'absent' | 'error'
  readonly methodCount?: number
  readonly revision: number
  readonly pending: boolean
  readonly outcome: DefaultsOutcome | null
}

/** store 依赖（apply.ts 装配；测试可注入）。 */
export interface DefaultsStoreDeps {
  readonly readText: DefaultsReadText
  readonly listDir: DefaultsListDir
  readonly readLibrary: DefaultsReadLibrary
  readonly execute: DefaultsExecute
}

/**
 * `setPatch` 的入参（BUG-934）：直接 patch，或**排队后执行时**按最新快照派生 patch 的函数。
 * 函数形式在排队任务真正执行时求值（读到前一次写完成后的最新快照）；返回 `null` = source 轴已无值
 * （全自动）→ 等价 `unset(['source'])`。
 */
export type DefaultsPatchInput = DefaultsPatch | ((latest: DefaultsSnapshot) => DefaultsPatch | null)

/** 对外接口。 */
export interface DefaultsStore {
  subscribe(listener: () => void): () => void
  getSnapshot(sessionId: SessionId | undefined): DefaultsSnapshot
  refresh(sessionId: SessionId, options?: { readonly force?: boolean }): Promise<void>
  cachedSessionIds(): readonly SessionId[]
  setPatch(sessionId: SessionId, patch: DefaultsPatchInput, options?: { readonly unsetAxis?: DefaultsAxis }): Promise<void>
  unset(sessionId: SessionId, fields: readonly DefaultsAxis[]): Promise<void>
  clear(sessionId: SessionId): Promise<void>
  dispose(): void
}

export const DEPTH_LABEL: Readonly<Record<EffortBand, 'defaultsDepthQuick' | 'defaultsDepthStandard' | 'defaultsDepthDeep'>> = {
  quick: 'defaultsDepthQuick',
  standard: 'defaultsDepthStandard',
  deep: 'defaultsDepthDeep',
}

type ShapeLabelKey =
  | 'defaultsShapeQuickAnswer'
  | 'defaultsShapeFullReport'
  | 'defaultsShapeOnePageMemo'
  | 'defaultsShapeComparisonTable'
  | 'defaultsShapeTimeline'
  | 'defaultsShapeLandscapeMap'

export const SHAPE_LABEL: Readonly<Record<OutputShape, ShapeLabelKey>> = {
  quick_answer: 'defaultsShapeQuickAnswer',
  full_report: 'defaultsShapeFullReport',
  one_page_memo: 'defaultsShapeOnePageMemo',
  comparison_table: 'defaultsShapeComparisonTable',
  timeline: 'defaultsShapeTimeline',
  landscape_map: 'defaultsShapeLandscapeMap',
}

type FamilyLabelKey =
  | 'defaultsFamilyOfficial'
  | 'defaultsFamilyWeb'
  | 'defaultsFamilyAcademic'
  | 'defaultsFamilyRegulatory'
  | 'defaultsFamilyPractitioner'
  | 'defaultsFamilyLocal'

export const FAMILY_LABEL: Readonly<Record<SourceFamily, FamilyLabelKey>> = {
  official: 'defaultsFamilyOfficial',
  web: 'defaultsFamilyWeb',
  academic: 'defaultsFamilyAcademic',
  regulatory: 'defaultsFamilyRegulatory',
  practitioner: 'defaultsFamilyPractitioner',
  local: 'defaultsFamilyLocal',
}

export const AUTHORITY_LABEL: Readonly<Record<Authority, 'defaultsAuthorityPrimary' | 'defaultsAuthoritySecondary' | 'defaultsAuthorityAny'>> = {
  primary: 'defaultsAuthorityPrimary',
  secondary: 'defaultsAuthoritySecondary',
  any: 'defaultsAuthorityAny',
}

export const RECENCY_LABEL: Readonly<Record<Recency, 'defaultsRecency6m' | 'defaultsRecency12m' | 'defaultsRecency24m' | 'defaultsRecencyAsOfCapture'>> = {
  '6m': 'defaultsRecency6m',
  '12m': 'defaultsRecency12m',
  '24m': 'defaultsRecency24m',
  'as-of-capture': 'defaultsRecencyAsOfCapture',
}

/**
 * React 订阅：挂载时刷新一次；store 变更时由 useSyncExternalStore 重渲染。
 * @param store - defaults store。
 * @param sessionId - 当前会话。
 * @returns 最新快照。
 */
export function useDefaults(store: DefaultsStore, sessionId: SessionId | undefined): DefaultsSnapshot {
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store])
  const getSnapshot = (): DefaultsSnapshot => store.getSnapshot(sessionId)
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  useEffect(() => {
    if (sessionId !== undefined) void store.refresh(sessionId)
  }, [store, sessionId])
  return snapshot
}

/** 轻量开题默认弹窗状态（`shell.overlay` 触发，不直连兄弟域）。 */
export interface DefaultsModalState {
  readonly open: boolean
  readonly sessionId: SessionId | null
}

export interface DefaultsModalStore {
  subscribe(listener: () => void): () => void
  getSnapshot(): DefaultsModalState
  open(sessionId: SessionId): void
  close(): void
}

const CLOSED_MODAL_STATE: DefaultsModalState = { open: false, sessionId: null }

/** 创建会话scoped 开题默认弹窗控制器。 */
export function createDefaultsModalStore(): DefaultsModalStore {
  let state: DefaultsModalState = CLOSED_MODAL_STATE
  const listeners = new Set<() => void>()
  const emit = (): void => {
    for (const listener of [...listeners]) {
      try { listener() } catch { /* @silent-catch: listener error must not break siblings */ }
    }
  }
  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => state,
    open(sessionId) {
      if (state.open && state.sessionId === sessionId) return
      state = { open: true, sessionId }
      emit()
    },
    close() {
      if (!state.open) return
      state = CLOSED_MODAL_STATE
      emit()
    },
  }
}

/** 订阅开题默认弹窗状态。 */
export function useDefaultsModal(store: DefaultsModalStore): DefaultsModalState {
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store])
  const getSnapshot = useCallback(() => store.getSnapshot(), [store])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

const EMPTY_SESSIONS_OBSERVABLE: HostObservable<ResearchSessionsSnapshotLike | null> = {
  getSnapshot: () => null,
  subscribe: () => () => {},
}

/** 订阅当前会话是否仍处于协议未锁前、可编辑开题默认的窗口。 */
export function useSessionDefaultsEditable(
  sessions: HostObservable<ResearchSessionsSnapshotLike> | undefined,
  sessionId: SessionId | null | undefined,
): boolean {
  const source = sessions ?? EMPTY_SESSIONS_OBSERVABLE
  const subscribe = useCallback((listener: () => void) => source.subscribe(listener), [source])
  const getSnapshot = useCallback(() => source.getSnapshot(), [source])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  if (snapshot === null || sessionId === null || sessionId === undefined) return true
  return isDefaultsEditableBeforeCommit(selectSessionResearchProjection(snapshot, sessionId))
}
