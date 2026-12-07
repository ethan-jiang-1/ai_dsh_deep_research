/**
 * directory-browse.ts —— `browse` 能力下的目录选择（BUG-644）。
 *
 * 事故形态：`chooseWorkspace` 无条件 `uiWorkspace.pickDirectory()`，而 DSH 的
 * `directoryPicker.pick` 只服务 `native` 能力；在 `browse` 宿主（非环回 `--host`、SSH、
 * 无系统文件框的无头 Linux）下每次「添加/选择目录」都抛
 * `directory picker failed: directoryPicker.pick needs the native capability`。
 *
 * 包内不新增宿主能力：native 仍是首选；仅当 pick 以**能力不可用**失败时，退回包内
 * 目录浏览弹窗（`listDirectory` / `createDirectory` 是 browse 能力本就提供的公开原语）。
 * 其余失败原样上抛——不把「权限/网络错误」伪装成「可以改用浏览」。
 */

/** 一个子目录行（与 `DirectoryListing.entries` 结构兼容，不新增 vendor peer）。 */
export interface DirectoryEntryLike {
  readonly name: string
  readonly path: string
  readonly hidden: boolean
}

/** 一层目录 + 祖先链（与 DSH `DirectoryListing` 结构兼容）。 */
export interface DirectoryListingLike {
  readonly path: string
  readonly home: string
  readonly crumbs?: readonly DirectoryEntryLike[]
  readonly entries: readonly DirectoryEntryLike[]
  readonly truncated: boolean
}

/** browse 原语面（`uiWorkspace` 的结构类型子集）。 */
export interface DirectoryBrowseFace {
  listDirectory(path?: string, signal?: AbortSignal): Promise<DirectoryListingLike>
  createDirectory?(path: string, name: string): Promise<string>
}

/** 请求态：一次只允许一个目录浏览请求在途。 */
export interface DirectoryBrowseState {
  readonly open: boolean
  readonly seq: number
}

export type DirectoryBrowseListener = () => void

export interface DirectoryBrowseStore {
  getSnapshot(): DirectoryBrowseState
  subscribe(listener: DirectoryBrowseListener): () => void
  /** 打开弹窗并等用户选定；取消/关闭解析为 null。 */
  open(): Promise<string | null>
  /** 用户选定一个目录。 */
  pick(path: string): void
  /** 用户取消。 */
  cancel(): void
}

/** 判定 pick 失败是否因为宿主只提供 `browse`（而不是别的故障）。 */
export function isNativePickUnavailable(cause: unknown): boolean {
  const message = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : ''
  if (message === '') return false
  return message.includes('needs the native capability')
    || message.includes('directory-picker/unavailable')
    || /the composed picker serves "browse"/.test(message)
}

/** 目录浏览请求存储：UI 与调用方（`chooseWorkspace`）通过它握手，无需全局事件。 */
export function createDirectoryBrowseStore(): DirectoryBrowseStore {
  let state: DirectoryBrowseState = { open: false, seq: 0 }
  const listeners = new Set<DirectoryBrowseListener>()
  let settle: ((path: string | null) => void) | null = null
  const emit = (): void => {
    for (const listener of [...listeners]) listener()
  }
  const finish = (path: string | null): void => {
    const pending = settle
    settle = null
    state = { open: false, seq: state.seq + 1 }
    emit()
    pending?.(path)
  }
  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    open(): Promise<string | null> {
      // 重复请求（快捷键连按 / 多个入口同时触发）：先结掉上一个，不叠加弹窗。
      if (settle !== null) finish(null)
      state = { open: true, seq: state.seq + 1 }
      emit()
      return new Promise<string | null>((resolve) => { settle = resolve })
    },
    pick(path: string): void { finish(path) },
    cancel: (): void => { finish(null) },
  }
}
