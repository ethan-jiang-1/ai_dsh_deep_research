/**
 * status-waiter.ts — 事件驱动任务状态长轮询中枢（淘汰无条件 `inspectBundleState` 全盘读取轮询）。
 *
 * 三层唤醒（零空闲句柄，全部在最后一个 waiter 退出或 `disposeAll()` 时立即释放）：
 *   1. 内存状态跃迁（`notifyJobChanged`）：0ms 即时唤醒；
 *   2. 可选 `fs.watch(workspaceDir, { recursive: true })`（25ms 防抖）：未禁 FSEvents/inotify 的宿主即时唤醒；
 *   3. 轻量 `stat`-only 脏哨兵（250ms，`.unref()`，仅在有活跃 waiter 时运行）：
 *      只对至多 7 个固定路径做 `statSync`（`mtimeMs` / `ctimeMs` / `size`），零 `readFileSync` / 零哈希 / 零全盘扫描；
 *      仅当 stat 签名实际变化时才调用 `onDiskCheck()`（兼顾 macOS 沙箱屏蔽 vnode/FSEvents 事件的场景，BUG-954）。
 */
import { existsSync, statSync, watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'
import { resolveBundleDir } from '../../bundle/index.ts'
import type { JobRecord } from '../../types.ts'

const SENTINEL_INTERVAL_MS = 250

interface WorkspaceWatchHandle {
  readonly checkers: Set<() => void>
  readonly getPreferredSlug: () => string | null
  watcher?: FSWatcher | undefined
  debounceTimer?: ReturnType<typeof setTimeout> | undefined
  sentinelTimer?: ReturnType<typeof setInterval> | undefined
  lastWsMtimeKey: string
  cachedBundleDir: string | null
  lastStatSignature: string
}

function statTokenOf(absPath: string): string {
  try {
    const st = statSync(absPath)
    return `${String(st.mtimeMs)}:${String(st.ctimeMs)}:${String(st.size)}`
  } catch {
    return '-'
  }
}

function resolveWatchedBundleDir(
  workspaceDir: string,
  preferredSlug: string | null,
  handle: WorkspaceWatchHandle,
  wsMtimeKey: string,
): string | null {
  if (typeof preferredSlug === 'string' && preferredSlug.trim() !== '') {
    return resolveBundleDir(workspaceDir, preferredSlug)?.dir ?? null
  }
  if (handle.cachedBundleDir !== null && handle.lastWsMtimeKey === wsMtimeKey) {
    return handle.cachedBundleDir
  }
  handle.lastWsMtimeKey = wsMtimeKey
  handle.cachedBundleDir = resolveBundleDir(workspaceDir)?.dir ?? null
  return handle.cachedBundleDir
}

function computeDiskStatSignature(
  workspaceDir: string,
  preferredSlug: string | null,
  handle: WorkspaceWatchHandle,
): string {
  const wsMtimeKey = statTokenOf(workspaceDir)
  const bundleDir = resolveWatchedBundleDir(workspaceDir, preferredSlug, handle, wsMtimeKey)
  if (bundleDir === null) return wsMtimeKey
  return [
    wsMtimeKey,
    statTokenOf(bundleDir),
    statTokenOf(join(bundleDir, 'review')),
    statTokenOf(join(bundleDir, 'final')),
    statTokenOf(join(bundleDir, 'review', 'readiness.json')),
    statTokenOf(join(bundleDir, 'review.md')),
    statTokenOf(join(bundleDir, 'final.md')),
  ].join('|')
}

export class StatusWaiterHub {
  /** 保留公开只读 Map 引用以兼容既有观察/单元测试句柄。 */
  readonly changeListeners = new Map<string, Set<(job: JobRecord) => void>>()
  private readonly disposeWaiters = new Set<() => void>()
  private readonly watchHandles = new Map<string, WorkspaceWatchHandle>()

  notifyJobChanged(record: JobRecord): void {
    const listeners = this.changeListeners.get(record.jobId)
    if (listeners === undefined || listeners.size === 0) return
    for (const cb of [...listeners]) {
      try {
        cb(record)
      } catch {
        /* @silent-catch: 单个监听者异常不阻断其他长轮询唤醒 */
      }
    }
  }

  /** 只读诊断：当前 job 的活跃 waiter 数（abort 清理是否同步完成的确定性判据）。 */
  activeCount(jobId: string): number {
    return this.changeListeners.get(jobId)?.size ?? 0
  }

  private detachWatcher(jobId: string, handle: WorkspaceWatchHandle): void {
    if (handle.debounceTimer !== undefined) {
      clearTimeout(handle.debounceTimer)
      handle.debounceTimer = undefined
    }
    if (handle.sentinelTimer !== undefined) {
      clearInterval(handle.sentinelTimer)
      handle.sentinelTimer = undefined
    }
    if (handle.watcher !== undefined) {
      try { handle.watcher.close() } catch { /* @silent-catch: watcher close cleanup */ }
      handle.watcher = undefined
    }
    this.watchHandles.delete(jobId)
  }

  private runCheckers(handle: WorkspaceWatchHandle): void {
    for (const check of [...handle.checkers]) {
      try {
        check()
      } catch {
        /* @silent-catch: 单个监听回调异常不阻断其他长轮询或定时器 */
      }
    }
  }

  private ensureWatcher(
    jobId: string,
    workspaceDir: string,
    getPreferredSlug: () => string | null,
    checker: () => void,
  ): () => void {
    let handle = this.watchHandles.get(jobId)
    if (handle === undefined) {
      const created: WorkspaceWatchHandle = {
        checkers: new Set(),
        getPreferredSlug,
        lastWsMtimeKey: '',
        cachedBundleDir: null,
        lastStatSignature: '',
      }
      created.lastStatSignature = computeDiskStatSignature(workspaceDir, getPreferredSlug(), created)
      this.watchHandles.set(jobId, created)
      handle = created

      const checkIfDirty = () => {
        if (created.checkers.size === 0) return
        const nextSig = computeDiskStatSignature(workspaceDir, created.getPreferredSlug(), created)
        if (nextSig === created.lastStatSignature) return
        created.lastStatSignature = nextSig
        this.runCheckers(created)
      }

      const scheduleDebouncedCheck = () => {
        if (created.debounceTimer !== undefined) return
        created.debounceTimer = setTimeout(() => {
          created.debounceTimer = undefined
          checkIfDirty()
        }, 25)
        created.debounceTimer.unref()
      }

      if (existsSync(workspaceDir)) {
        try {
          const watcher = watch(workspaceDir, { recursive: true }, () => {
            scheduleDebouncedCheck()
          })
          watcher.on('error', () => {
            if (created.watcher !== watcher) return
            try { watcher.close() } catch { /* @silent-catch: error recovery */ }
            created.watcher = undefined
          })
          created.watcher = watcher
        } catch {
          /* @silent-catch: 平台不支持 fs.watch 时依赖 stat-only 脏哨兵 */
        }
      }

      const sentinel = setInterval(checkIfDirty, SENTINEL_INTERVAL_MS)
      sentinel.unref()
      created.sentinelTimer = sentinel
    }
    handle.checkers.add(checker)
    const activeHandle = handle
    return () => {
      activeHandle.checkers.delete(checker)
      if (activeHandle.checkers.size === 0) {
        this.detachWatcher(jobId, activeHandle)
      }
    }
  }

  /** 注册一次状态变化等待；返回清理函数（幂等）。 */
  register(input: {
    readonly jobId: string
    readonly workspaceDir: string
    readonly getPreferredSlug: () => string | null
    readonly onChange: (updated: JobRecord) => void
    readonly onDiskCheck: () => void
    readonly onDispose: () => void
  }): () => void {
    let set = this.changeListeners.get(input.jobId)
    if (set === undefined) {
      set = new Set()
      this.changeListeners.set(input.jobId, set)
    }
    set.add(input.onChange)
    this.disposeWaiters.add(input.onDispose)
    const releaseWatch = this.ensureWatcher(
      input.jobId,
      input.workspaceDir,
      input.getPreferredSlug,
      input.onDiskCheck,
    )
    let released = false
    return () => {
      if (released) return
      released = true
      releaseWatch()
      this.disposeWaiters.delete(input.onDispose)
      const listeners = this.changeListeners.get(input.jobId)
      if (listeners !== undefined) {
        listeners.delete(input.onChange)
        if (listeners.size === 0) this.changeListeners.delete(input.jobId)
      }
    }
  }

  /** 服务关闭时即时唤醒所有等待者并释放全部 watcher/哨兵定时器。 */
  disposeAll(): void {
    for (const wake of [...this.disposeWaiters]) {
      try { wake() } catch { /* @silent-catch: dispose 唤醒阶段忽略单个等待者异常 */ }
    }
    this.disposeWaiters.clear()
    for (const [jobId, handle] of [...this.watchHandles.entries()]) {
      this.detachWatcher(jobId, handle)
    }
    this.changeListeners.clear()
  }
}
