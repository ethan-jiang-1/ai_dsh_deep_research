// workspace-boot.ts — 启动期工作区选择/恢复（首屏 onboarding + 记忆恢复）。
//
// 从 client/index.ts 拆出（2026-11-03 审计 P4）。服务面以结构类型注入，localStorage 可注入，
// 纯逻辑（pickProductWorkspace / needsProductSwitch）仍住 startup.ts。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  CURRENT_SESSION_KEY, PRODUCT_WORKSPACE_KEY, needsProductSwitch, pickProductWorkspace, readCurrentSessionId,
} from './startup.ts'
import { isNativePickUnavailable } from './directory-browse.ts'

/** vendor uiWorkspace 的导航面（本包不新增 peer）。 */
export interface UiWorkspaceLike {
  openSession(target: SessionId): void
  startSession(workspaceId: string, options?: { agentPreset?: string }): void
  pickDirectory(): Promise<string | null>
}

export interface WorkspaceSummary {
  readonly workspaceId: string
  readonly title: string
  readonly path: string
  readonly sessionIds: readonly SessionId[]
}

export interface WorkspacesLike {
  readonly list: {
    getSnapshot(): { readonly phase: 'pending' | 'ready'; readonly items: readonly WorkspaceSummary[] }
    subscribe?(listener: () => void): () => void
  }
  create(input: { readonly path: string }): Promise<{ readonly workspaceId: string }>
}

export interface SessionsLike {
  readonly list: { getSnapshot(): { readonly phase: 'pending' | 'ready'; readonly byId: Record<string, { readonly cwd?: string } | undefined> } }
}

/** browse 能力下的目录选择面（BUG-644：native pick 不可用时的包内浏览弹窗）。 */
export interface WorkspaceDirectoryBrowse {
  /** 打开浏览弹窗并等用户选定；取消 = null。 */
  pick(): Promise<string | null>
  /** 超时回退前探测宿主是否真具备 browse 能力；返回 false 时不误弹应用内目录框（UI-21）。 */
  canFallbackOnTimeout?(): Promise<boolean>
}

/** 注入位：storage 缺省 = localStorage（测试传内存实现）。 */
export interface WorkspaceBootDeps {
  readonly workspaces: WorkspacesLike
  readonly sessions: SessionsLike
  readonly uiWorkspace: UiWorkspaceLike
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'>
  /** 可选：browse 能力下的目录浏览（缺省 = 只有 native 一条路）。 */
  readonly browse?: WorkspaceDirectoryBrowse
  /** native picker 等待上限（毫秒；缺省 8000）。超时视为 unavailable：有 browse 就开 browse，否则显式报错。 */
  readonly pickTimeoutMs?: number
  /** 超时错误的人话文案（由装配层传入 t(...)）。 */
  readonly pickTimeoutMessage?: string
}

/** 等列表就绪（pending → ready）；超时返回当前快照（不抛——调用方用快照继续）。 */
export async function waitReady<T extends { readonly phase: 'pending' | 'ready' }>(
  list: { getSnapshot(): T }, timeoutMs = 2500,
): Promise<T> {
  const deadline = Date.now() + timeoutMs
  let snapshot = list.getSnapshot()
  while (snapshot.phase === 'pending' && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 100))
    snapshot = list.getSnapshot()
  }
  return snapshot
}

/** 建启动期动作：chooseWorkspace（首屏选目录）/ ensureProductWorkspace（恢复记忆）/ workspaceOf（卡片路径）。 */
export function createWorkspaceBoot({ workspaces, sessions, uiWorkspace, storage = localStorage, browse, pickTimeoutMs = 8_000, pickTimeoutMessage = '' }: WorkspaceBootDeps) {
  /**
   * 取一个目录：native 文件框优先；只有「宿主只提供 browse 能力」这一种失败退回包内浏览弹窗，
   * 其它失败原样上抛（BUG-644：不把权限/网络错误伪装成可浏览）。
   */
  const pickDirectoryPath = async (): Promise<string | null> => {
    const timeoutError = new Error(pickTimeoutMessage)
    timeoutError.name = 'DirectoryPickTimeoutError'
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { reject(timeoutError) }, pickTimeoutMs)
    })
    try {
      return await Promise.race([uiWorkspace.pickDirectory(), timeout])
    } catch (cause) {
      // BUG-738 / UI-21：native 宣称可用但不回包时不能永久挂起；仅当宿主真支持 browse 时才回退弹窗，
      // 否则在 native-only 宿主上显式报超时错，绝不误弹破损的目录浏览框。
      if (browse !== undefined && isNativePickUnavailable(cause)) return await browse.pick()
      if (browse !== undefined && cause === timeoutError) {
        const canBrowse = browse.canFallbackOnTimeout === undefined ? true : await browse.canFallbackOnTimeout()
        if (canBrowse) return await browse.pick()
      }
      throw cause
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  /** 首屏 onboarding：选目录 → 登记 Workspace → 记住 id → 开 Lead 会话。 */
  const chooseWorkspace = async (): Promise<void> => {
    const path = await pickDirectoryPath()
    if (path === null) return
    const workspace = await workspaces.create({ path })
    storage.setItem(PRODUCT_WORKSPACE_KEY, workspace.workspaceId)
    uiWorkspace.startSession(workspace.workspaceId, { agentPreset: 'lead' })
  }

  /** 启动时把选择恢复到产品工作区；失败只记日志，不阻断 composer。 */
  const ensureProductWorkspace = async (signal?: AbortSignal): Promise<void> => {
    const cancelled = (): boolean => signal?.aborted === true
    try {
      const list = await waitReady(workspaces.list)
      await waitReady(sessions.list)
      if (cancelled()) return
      const saved = storage.getItem(PRODUCT_WORKSPACE_KEY)
      const workspace = pickProductWorkspace(list.items, saved)
      if (workspace === null) return
      if (saved !== workspace.workspaceId) storage.setItem(PRODUCT_WORKSPACE_KEY, workspace.workspaceId)
      const current = readCurrentSessionId(storage.getItem(CURRENT_SESSION_KEY))
      const rows = sessions.list.getSnapshot()
      const row = current === null ? undefined : rows.byId[current as SessionId]
      if (!needsProductSwitch(row?.cwd, workspace.path, list.items.map(item => item.path))) return
      // effect teardown（HMR / dispose）后不再启动会话：避免重复 apply 在竞态窗口里多开一条。
      if (cancelled()) return
      uiWorkspace.startSession(workspace.workspaceId, { agentPreset: 'lead' })
    } catch (error) {
      /* @silent-catch: startup auto-recovery logs error and yields control to manual workspace selection */
      console.error('[research-startup] 工作区记忆恢复失败', String(error))
    }
  }

  /** 当前 Session 所属 Workspace 的显示信息（vendor picker 已显示标题；卡片再给路径）。 */
  const workspaceOf = (sessionId: SessionId): { title: string; path: string } | null => {
    try {
      const snapshot = workspaces.list.getSnapshot()
      const item = snapshot.items.find(workspace => workspace.sessionIds.includes(sessionId))
      return item === undefined ? null : { title: item.title, path: item.path }
    } catch {
      return null
    }
  }

  return { chooseWorkspace, ensureProductWorkspace, workspaceOf }
}
