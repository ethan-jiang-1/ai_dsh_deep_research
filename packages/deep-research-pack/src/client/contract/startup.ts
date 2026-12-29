/**
 * client/startup — 首屏工作区记忆与选择的纯谓词（D40）。
 *
 * 产品设置文件在 `$DSH_HOME`，浏览器拿不到；GUI 侧记住"上次选的产品工作区"只存
 * `localStorage`（设备/源级提示，不是权威）：权威仍是 DSH Workspace registry。
 * 谓词住这里，组件只做副作用。
 */
import { PRODUCT_TITLE_PREFIX } from '../../lib/workspace/workspace-title.ts'
import { parseStrictJson } from '../../lib/shared/json-strict.ts'
import { isRecord } from '../../lib/shared/text-fold.ts'

/** 上次选择的产品工作区 id（浏览器本地提示）。 */
export const PRODUCT_WORKSPACE_KEY = 'dsh.deep-research.workspaceId.v1'

/** DSH 当前会话选择键（vendor 约定；只读它判断是否需要切回产品工作区）。 */
export const CURRENT_SESSION_KEY = 'dsh.sessions.current'

/** Host 登记产品工作区时使用的标题前缀（单一正本 = workspace-title 折算件）。 */
export { PRODUCT_TITLE_PREFIX } from '../../lib/workspace/workspace-title.ts'

/** 只读选择所需的字段。 */
export interface WorkspaceRowLike {
  readonly workspaceId: string
  readonly title: string
  readonly path: string
}

/**
 * 从 `dsh.sessions.current` 的原始值里取会话 id。
 * @param raw - localStorage 原始字符串（可能是 `{sessionId}` 或裸 id）。
 * @returns 会话 id 或 null。
 */
export function readCurrentSessionId(raw: string | null): string | null {
  if (raw === null || raw === '') return null
  const result = parseStrictJson(raw)
  if (!result.ok) return null
  const parsed = result.value
  if (typeof parsed === 'string') return parsed === '' ? null : parsed
  if (isRecord(parsed)) {
    const id = parsed.sessionId
    return typeof id === 'string' && id !== '' ? id : null
  }
  return null
}

/**
 * 选出产品工作区：保存的 id 优先；否则唯一标题匹配。
 * @param items - Workspace 列表快照。
 * @param savedId - localStorage 里的 id。
 * @returns 命中的工作区或 null。
 */
export function pickProductWorkspace<T extends WorkspaceRowLike>(
  items: readonly T[],
  savedId: string | null,
): T | null {
  if (savedId !== null) {
    const saved = items.find(item => item.workspaceId === savedId)
    if (saved !== undefined) return saved
  }
  const titled = items.filter(item => item.title.startsWith(PRODUCT_TITLE_PREFIX))
  return titled.length === 1 ? (titled[0] ?? null) : null
}

function normalizeWorkspaceCwd(raw: string): string {
  return raw.trim().replace(/\\/g, '/').replace(/\/+$/, '')
}

/**
 * 当前会话是否已经属于产品工作区（或任意已登记工作区，避免多工作区 F5 刷新时强切回 A 开空白会话）。
 * @param currentCwd - 当前会话的 cwd（未知 = undefined）。
 * @param productPath - 产品工作区路径。
 * @param registeredPaths - 可选：全部已登记工作区路径。
 * @returns true = 需要切到产品会话。
 */
export function needsProductSwitch(
  currentCwd: string | undefined,
  productPath: string,
  registeredPaths?: readonly string[],
): boolean {
  if (currentCwd === undefined) return true
  const currentNorm = normalizeWorkspaceCwd(currentCwd)
  if (currentNorm === '') return true
  if (currentNorm === normalizeWorkspaceCwd(productPath)) return false
  if (registeredPaths !== undefined) {
    return !registeredPaths.some(path => normalizeWorkspaceCwd(path) === currentNorm)
  }
  return true
}

/**
 * 选出「新研究」目标工作区：优先当前会话所属工作区，避免切走后被旧 localStorage 强拉回（BUG-479）。
 */
export function pickStartWorkspaceId(
  items: readonly WorkspaceRowLike[],
  currentWorkspaceId: string | undefined,
  savedId: string | null,
): string | undefined {
  if (currentWorkspaceId !== undefined && items.some(item => item.workspaceId === currentWorkspaceId)) {
    return currentWorkspaceId
  }
  return pickProductWorkspace(items, savedId)?.workspaceId
}

/** 构造 `uiWorkspace.openSession` 的队员会话地址：显式携带 `parentSessionId`，避免依赖未预热的 subagentCatalog（BUG-471）。 */
export function buildMemberSessionTarget<S extends string>(
  leadSessionId: S,
  memberId: S,
): S | { readonly parentSessionId: S; readonly childSessionId: S; readonly mode: 'continuable' } {
  if (memberId === leadSessionId) return leadSessionId
  return { parentSessionId: leadSessionId, childSessionId: memberId, mode: 'continuable' }
}

/**
 * 「新研究」是否必须显式建新会话：活动会话是内部 method-coach 时，原生 startSession 会复用并
 * 改写它（BUG-737）。其余 blank 仍交给原生复用，保留未发草稿。
 * @param activeSessionId - 当前主视图会话 id（undefined/null = 未挂载）。
 * @returns 是否应走 remote.session.create 新建。
 */
export function shouldForceNewResearchSession(activeSessionId: string | null | undefined): boolean {
  return typeof activeSessionId === 'string' && activeSessionId.startsWith('method-coach-')
}

/**
 * 构造 `uiWorkspace.startSession` 的草稿初始化参数（BUG-451 / BUG-479 / BUG-545）：
 * 始终显式锁定 `agentPreset: 'lead'`，避免无 prompt 时 `ui-workspace` 复用 scout/analyst/critic 空白会话；
 * 有 prompt 时附带 `whenDraftExists: 'append'`，不静默丢弃透镜 prompt。
 */
export function buildStartResearchOptions(prompt?: string): {
  readonly agentPreset: 'lead'
  readonly prompt?: string
  readonly whenDraftExists?: 'append'
} {
  if (prompt === undefined || prompt.trim() === '') return { agentPreset: 'lead' }
  return { agentPreset: 'lead', prompt, whenDraftExists: 'append' }
}

export interface SidebarRightResourceHost {
  openResource(address: string): void
  openTab?: (kind: never, options?: never) => void
  mounted?: {
    readonly getSnapshot: () => string | undefined
    readonly subscribe?: (listener: () => void) => () => void
  }
  isExpanded?: () => boolean
  toggleExpanded?: () => void
  /** 某会话已提交的页签（`tabsIn`，vendor 公开读面）：单例页签去重的事实源（BUG-655）。 */
  tabsIn?: (sessionId: never) => readonly SidebarRightTabRecordLike[]
  /** 聚焦既有页签（并切到它所在分屏）。 */
  focus?: (tabId: never) => void
  /** 向右侧拆出新分屏并返回新窗格 id，无法拆分时返回 undefined（BUG-715）。 */
  split?: (paneId?: never) => unknown
  /** 关闭指定页签（用于把同窗格既有状态页签迁入新分屏，BUG-715）。 */
  close?: (tabId: never) => void
  /** 已打开页签的只读快照（BUG-735：同一 run 终稿页签去重的事实源）。 */
  openTabs?: {
    readonly getSnapshot: () => readonly {
      readonly sessionId: string
      readonly tabId: string
      readonly kind: string
      readonly contentId: string
    }[]
    readonly subscribe?: (listener: () => void) => () => void
  }
}

/** 页签记录的结构子集（vendor `TabRecord`：id / kind / contentId / title）。 */
export interface SidebarRightTabRecordLike {
  readonly id: string
  readonly kind: string
  readonly contentId?: string
  readonly title?: string
}

export interface SidebarRightMountWaitOptions {
  readonly expectedSessionId?: string
  readonly intervalMs?: number
  readonly maxAttempts?: number
  readonly suppressExpand?: boolean
  readonly onOpened?: () => void
  readonly onError?: (cause: unknown) => void
}

function whenSessionMounted(
  sidebarRight: SidebarRightResourceHost,
  runAction: () => void,
  opts?: SidebarRightMountWaitOptions,
): () => void {
  const intervalMs = opts?.intervalMs ?? 25
  const maxAttempts = opts?.maxAttempts ?? 24
  const expected = opts?.expectedSessionId
  let cancelled = false
  let done = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let unsubscribe: (() => void) | null = null
  let attempts = 0

  const cleanup = (): void => {
    if (timer !== null) { clearTimeout(timer); timer = null }
    if (unsubscribe !== null) { unsubscribe(); unsubscribe = null }
  }

  const tryOpen = (): void => {
    if (cancelled || done) return
    attempts += 1
    if (expected !== undefined && sidebarRight.mounted !== undefined) {
      const current = sidebarRight.mounted.getSnapshot()
      if (current !== expected) {
        if (attempts < maxAttempts) {
          timer = setTimeout(tryOpen, intervalMs)
          return
        }
        done = true
        cleanup()
        opts?.onError?.(new Error(`sidebarRight: expected session "${expected}" did not mount`))
        return
      }
    }
    try {
      runAction()
      if (!opts?.suppressExpand && sidebarRight.isExpanded?.() === false) sidebarRight.toggleExpanded?.()
      done = true
      cleanup()
      opts?.onOpened?.()
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : String(cause)
      if (/no session surface is mounted/i.test(msg) && attempts < maxAttempts) {
        timer = setTimeout(tryOpen, intervalMs)
        return
      }
      done = true
      cleanup()
      opts?.onError?.(cause)
    }
  }

  if (expected !== undefined && typeof sidebarRight.mounted?.subscribe === 'function') {
    unsubscribe = sidebarRight.mounted.subscribe(() => {
      if (cancelled || done) return
      if (sidebarRight.mounted?.getSnapshot() === expected) {
        if (timer !== null) { clearTimeout(timer); timer = null }
        tryOpen()
      }
    })
  }

  tryOpen()
  return () => {
    cancelled = true
    cleanup()
  }
}

/**
 * 等待 `ui-sidebar-right` 挂载到目标会话后打开资源并展开收起的右栏（BUG-459 / BUG-471）。
 */
export function openResourceWhenMounted(
  sidebarRight: SidebarRightResourceHost,
  address: string,
  opts?: SidebarRightMountWaitOptions,
): () => void {
  return whenSessionMounted(sidebarRight, () => { sidebarRight.openResource(address) }, opts)
}

/**
 * Call `sidebarRight.openTab` while preserving `this === sidebarRight` (DSH accesses `this.require()`),
 * avoiding `as never` escapes against vendor branded `TabKind` / options types.
 */
export function invokeSidebarOpenTab(
  sidebarRight: SidebarRightResourceHost,
  kind: string,
  options?: unknown,
): void {
  const fn: unknown = Reflect.get(sidebarRight, 'openTab')
  if (typeof fn !== 'function') return
  if (options === undefined) fn.call(sidebarRight, kind)
  else fn.call(sidebarRight, kind, options)
}

/**
 * 等待 `ui-sidebar-right` 挂载到目标会话后打开指定页签并展开收起的右栏（BUG-471 / BUG-479）。
 */
export function openTabWhenMounted(
  sidebarRight: SidebarRightResourceHost,
  kind: string,
  opts?: SidebarRightMountWaitOptions & { readonly params?: Record<string, unknown>; readonly preferNewPane?: boolean },
): () => void {
  const openOpts = opts?.params !== undefined || opts?.preferNewPane !== undefined
    ? {
      ...(opts.params !== undefined ? { params: opts.params } : {}),
      ...(opts.preferNewPane !== undefined ? { preferNewPane: opts.preferNewPane } : {}),
    }
    : undefined
  return whenSessionMounted(sidebarRight, () => {
    // 必须保留 sidebarRight 作为方法调用接收者：DSH SidebarRightController.openTab 内部访问 this.require()，
    // 拆离成裸函数引用会导致 this === undefined 抛 TypeError 并吞掉所有自动展开/页签跳转。
    invokeSidebarOpenTab(sidebarRight, kind, openOpts)
  }, opts)
}
