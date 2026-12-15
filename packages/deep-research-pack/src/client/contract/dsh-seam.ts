/**
 * client/dsh-seam.ts — 客户端与 DSH 宿主服务契约的唯一受审防腐缝层（Anti-Corruption Layer）。
 *
 * 为什么存在（BUG-613 等影子契约复盘）：
 *   业务组件与 wiring 文件散落大量 `as unknown as` / `as { ... }` 匿名强转会致盲 `tsc`；
 *   本模块集中对接真实 DSH 宿主导出类型（`ILayout` / `MainPanelId` / `HostObservable` /
 *   `Shortcuts` / `DraftInitializationOptions`），业务文件严禁私自发明宿主服务字段。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ILayout, MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { Shortcuts } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { DraftInitializationOptions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { asRecord } from '../../lib/shared/text-fold.ts'
import type { SessionsLike, UiWorkspaceLike, WorkspacesLike } from './workspace-boot.ts'
import type { WorkspaceNavLike } from './rightbar-nav.ts'
import type { DirectoryBrowseFace, DirectoryListingLike } from './directory-browse.ts'
import type { SessionSnapshotHook } from './session-observation.ts'

/** 客户端扩展 `uiWorkspace` 操作面（兼容 `UiWorkspaceLike`、`WorkspaceNavLike`、browse 目录原语与侧栏行操作）。 */
export interface ClientUiWorkspaceSeam {
  startSession(workspaceId?: string, options?: DraftInitializationOptions & { readonly agentPreset?: string }): void
  openDirectoryPicker(): Promise<string | null>
  openSession(target: SessionId | { readonly sessionId: SessionId }): void
  pinSession(sessionId: SessionId): Promise<void>
  unpinSession(sessionId: SessionId): Promise<void>
  archiveSession(sessionId: SessionId, options?: { readonly stopActivity?: boolean }): Promise<void>
  unarchiveSession?(sessionId: SessionId): Promise<void>
  /** browse 能力原语（宿主只提供 browse 时存在，native 宿主同样可读）。 */
  readonly listDirectory?: (path?: string, signal?: AbortSignal) => Promise<DirectoryListingLike>
  readonly createDirectory?: (path: string, name: string) => Promise<string>
}

export interface ClientSessionRowSeam {
  readonly id: SessionId
  readonly blank?: boolean
  /** 会话来源（`subagent` = 队员子会话；BUG-653 的观察面解算依据）。 */
  readonly origin?: string
  readonly cwd?: string
  readonly title?: string
  readonly displayTitle?: string
  readonly agentPreset?: string
  readonly projectionValues?: Readonly<Record<string, unknown>>
  readonly retainedBy?: { readonly mainView?: number }
}

/** 侧栏/工作区接线所需的 `sessions` 读面与冷会话准备面（与 `SessionsLike` 兼容）。 */
export interface ClientSessionsSeam extends SessionsLike {
  readonly list: HostObservable<{
    readonly phase: 'ready' | 'pending'
    readonly ids: readonly SessionId[]
    readonly byId: Readonly<Record<string, ClientSessionRowSeam | undefined>>
    readonly projectionsBySession?: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>
  }>
  using?: (id: SessionId, opts: { readonly source: string }, fn: () => Promise<void>) => Promise<unknown>
}

/**
 * 判主视图是否被任意全局面板（如 Research Hub / Settings）遮盖。
 * 唯一正本 = 真实 DSH `ILayout.panelInfo.getSnapshot().activePanelId`（BUG-613）。
 */
export function isLayoutPanelActive(layout: ILayout): boolean {
  const activePanelId: MainPanelId | null = layout.panelInfo.getSnapshot().activePanelId
  return activePanelId !== null
}

/** 从客户端 `scoped` 读取已注入的 `uiWorkspace` 服务。 */
export function clientUiWorkspaceOf(scoped: ClientContext): ClientUiWorkspaceSeam & UiWorkspaceLike & WorkspaceNavLike {
  return (scoped as unknown as { readonly uiWorkspace: ClientUiWorkspaceSeam & UiWorkspaceLike & WorkspaceNavLike }).uiWorkspace
}

/**
 * 取 browse 目录原语面；宿主没有 `listDirectory` 时返回 null（调用方据此保持 native-only 行为）。
 * @param scoped - 已注入 `uiWorkspace` 的客户端上下文。
 * @returns 结构化的 browse 面，或 null。
 */
export function clientDirectoryBrowseOf(scoped: ClientContext): DirectoryBrowseFace | null {
  const uiWorkspace = clientUiWorkspaceOf(scoped)
  const listDirectory = uiWorkspace.listDirectory
  if (typeof listDirectory !== 'function') return null
  const createDirectory = uiWorkspace.createDirectory
  return {
    listDirectory: (path, signal) => listDirectory.call(uiWorkspace, path, signal),
    ...(typeof createDirectory === 'function'
      ? { createDirectory: (path: string, name: string) => createDirectory.call(uiWorkspace, path, name) }
      : {}),
  }
}

/** 从客户端 `scoped` 读取 `workspaces` 服务。 */
export function clientWorkspacesOf(scoped: ClientContext): WorkspacesLike {
  return (scoped as unknown as { readonly workspaces: WorkspacesLike }).workspaces
}

/** 从客户端 `scoped` 读取 `sessions` 服务。 */
export function clientSessionsOf(scoped: ClientContext): ClientSessionsSeam {
  return (scoped as unknown as { readonly sessions: ClientSessionsSeam }).sessions
}

/** 从客户端 `scoped` 提供可选服务 `get(name)` 读面（coach sessions）。 */
export function clientServiceGetterOf(scoped: ClientContext): { get(name: string): unknown } {
  return scoped
}

/** 订阅客户端可选 `sessions` 服务（用于快捷键空白/主视图判定与冷会话预设核对）。 */
export function injectClientSessions(
  scoped: ClientContext,
  callback: (withSessions: ClientContext & { readonly sessions?: ClientSessionsSeam }) => void,
): void {
  ;(scoped as unknown as {
    inject(names: readonly string[], cb: (ctx: ClientContext & { readonly sessions?: ClientSessionsSeam }) => void): void
  }).inject(['sessions'], callback)
}

/** 订阅客户端可选 `shortcuts` 服务（用于全局快捷键目录与固定输入接管）。 */
export function injectClientShortcuts(
  scoped: ClientContext,
  callback: (withShortcuts: ClientContext & { readonly shortcuts: Shortcuts }) => void,
): void {
  ;(scoped as unknown as {
    inject(names: readonly string[], cb: (ctx: ClientContext & { readonly shortcuts: Shortcuts }) => void): void
  }).inject(['shortcuts'], callback)
}

/** 订阅 DSH 0.2.2 网关 `connection/reset` 事件（WS 重连恢复通知；BUG-703）。 */
export function subscribeConnectionResetOf(
  scoped: ClientContext,
  listener: () => void,
): () => void {
  const hostOn = Reflect.get(scoped, 'on')
  if (typeof hostOn !== 'function') return () => {}
  const dispose = hostOn.call(scoped, 'connection/reset', listener)
  return typeof dispose === 'function' ? () => { dispose() } : () => {}
}

function isSessionSnapshotHook(value: unknown): value is SessionSnapshotHook {
  return typeof value === 'function'
}

/** 读取槽位标准 runtime props 上可选的 `useSession` 钩子（conversation.chat.turnTail 等）。 */
export function sessionHookOf(props: object): SessionSnapshotHook | undefined {
  const hook = asRecord(props)?.useSession
  return isSessionSnapshotHook(hook) ? hook : undefined
}

interface DynamicTurnDataReader {
  get(key: string): unknown
}

/** 读取 Turn 级原生 deliverables.presented 数组（未硬依赖 ui-deliverables 包时经唯一缝层安全隔离）。 */
export function readTurnDeliverables(data: object): readonly Record<string, unknown>[] {
  const value = asRecord((data as DynamicTurnDataReader).get('deliverables'))
  const raw: unknown = value?.presented
  if (!Array.isArray(raw)) return []
  return raw.map(item => asRecord(item)).filter((item): item is Record<string, unknown> => item !== null)
}

/**
 * 记录客户端 fail-soft 降级路径的可观测诊断，避免静默吞错掩盖真实故障。
 * 忽略正常生命周期取消产生的 AbortError；永不向外抛错。
 */
export function reportClientSoftError(scope: string, error: unknown): void {
  if (error instanceof Error && error.name === 'AbortError') return
  const detail = error instanceof Error ? error.message : String(error)
  if (typeof console !== 'undefined' && typeof console.debug === 'function') {
    console.debug('[deep-research-pack]', scope, detail)
  }
}
