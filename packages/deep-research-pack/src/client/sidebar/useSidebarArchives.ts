/**
 * useSidebarArchives.ts —— 左侧栏底部「研究档案」抽屉的磁盘扫描与会话反查 Hook。
 *
 * 纪律：
 * - 不随流式 token 渲染狂发 RPC：仅由 `anchorKey`、`researchSignalKey`、`wide` 与手动 `refreshTick` 驱动；
 * - 多工作区「全部」视图下每个已登记工作区各挑 1 个可用锚点会话并发扫盘（上限 3），无会话的工作区诚实记入 `unscannedWorkspaces`；
 * - 全程 `AbortController` 取消清理，绝不把 `t` 放进异步 I/O deps。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  resolveRunSessionMatch,
  selectSessionResearchProjection,
  type ResearchSessionsSnapshotLike,
  type RunSessionMatch,
} from '../../lib/events/research-projection.ts'
import type { RunSource } from '../../lib/run/bundle.ts'
import {
  scanRunsCatalog,
  type RunCatalogDirError,
  type RunCatalogEntry,
} from '../../lib/workspace/runs-catalog.ts'
import {
  normalizeWorkspacePath,
  pickWorkspaceAnchorSession,
  type SharedWorkspaceItemLike,
} from '../contract/cross-panel-state.ts'

export interface SidebarArchiveEntryWithWorkspace extends RunCatalogEntry {
  readonly workspacePath?: string | undefined
  readonly workspaceTitle?: string | undefined
  readonly anchorSessionId: SessionId
}

export interface SidebarArchiveDirErrorWithWorkspace extends RunCatalogDirError {
  readonly workspacePath?: string | undefined
  readonly workspaceTitle?: string | undefined
}

export interface SidebarArchivesState {
  readonly loading: boolean
  readonly runs: readonly SidebarArchiveEntryWithWorkspace[]
  readonly dirErrors: readonly SidebarArchiveDirErrorWithWorkspace[]
  readonly sessionMatches: Readonly<Record<string, RunSessionMatch | undefined>>
  readonly unscannedWorkspaces: readonly string[]
  readonly hasAnyAnchor: boolean
}

interface WorkspaceScanAnchor {
  readonly sessionId: SessionId
  readonly workspacePath: string | null
  readonly workspaceTitle?: string | undefined
}

const SCAN_DEBOUNCE_MS = 150
const MAX_CONCURRENT_SCANS = 3

interface SidebarArchiveSessionsLike extends ResearchSessionsSnapshotLike {
  readonly ids: readonly SessionId[]
}

function resolveScanAnchors(input: {
  readonly sessions: SidebarArchiveSessionsLike
  readonly workspaces: readonly SharedWorkspaceItemLike[]
  readonly effectiveWorkspaceCwd: string | null
  readonly archivedSet: ReadonlySet<string>
  readonly storedSessionId: string | null
}): { readonly anchors: readonly WorkspaceScanAnchor[]; readonly unscanned: readonly string[] } {
  const { sessions, workspaces, effectiveWorkspaceCwd, archivedSet, storedSessionId } = input
  const normEffective = normalizeWorkspacePath(effectiveWorkspaceCwd)

  if (normEffective !== null) {
    const ws = workspaces.find(item => normalizeWorkspacePath(item.path) === normEffective)
    const sid = pickWorkspaceAnchorSession({
      sessions,
      archivedSet,
      targetWorkspaceCwd: normEffective,
      storedSessionId,
    })
    if (sid !== null) {
      return {
        anchors: [{ sessionId: sid, workspacePath: normEffective, ...(ws?.title !== undefined ? { workspaceTitle: ws.title } : {}) }],
        unscanned: [],
      }
    }
    return { anchors: [], unscanned: [ws?.title ?? normEffective] }
  }

  if (workspaces.length > 1) {
    const anchors: WorkspaceScanAnchor[] = []
    const unscanned: string[] = []
    const seen = new Set<string>()
    for (const ws of workspaces) {
      const norm = normalizeWorkspacePath(ws.path)
      if (norm === null || seen.has(norm)) continue
      seen.add(norm)
      const sid = pickWorkspaceAnchorSession({
        sessions,
        archivedSet,
        targetWorkspaceCwd: norm,
        storedSessionId,
      })
      if (sid !== null) {
        anchors.push({ sessionId: sid, workspacePath: norm, ...(ws.title !== undefined ? { workspaceTitle: ws.title } : {}) })
      } else {
        unscanned.push(ws.title ?? norm)
      }
    }
    return { anchors, unscanned }
  }

  const singleWs = workspaces[0]
  const singleNorm = normalizeWorkspacePath(singleWs?.path)
  const sid = pickWorkspaceAnchorSession({
    sessions,
    archivedSet,
    targetWorkspaceCwd: singleNorm,
    storedSessionId,
  }) ?? pickWorkspaceAnchorSession({
    sessions,
    archivedSet,
    targetWorkspaceCwd: null,
    storedSessionId,
  })
  if (sid === null) return { anchors: [], unscanned: [] }
  const rowCwd = sessions.byId[sid] !== undefined ? Reflect.get(sessions.byId[sid], 'cwd') : undefined
  const resolvedPath = singleNorm ?? normalizeWorkspacePath(typeof rowCwd === 'string' ? rowCwd : undefined)
  return {
    anchors: [{
      sessionId: sid,
      workspacePath: resolvedPath,
      ...(singleWs?.title !== undefined ? { workspaceTitle: singleWs.title } : {}),
    }],
    unscanned: [],
  }
}

export function archiveMatchKeyOf(run: { readonly rootPath: string; readonly workspacePath?: string | undefined }): string {
  return run.workspacePath !== undefined ? `${run.workspacePath}\u0000${run.rootPath}` : run.rootPath
}

export function useSidebarArchives(input: {
  readonly enabled: boolean
  readonly sessions: SidebarArchiveSessionsLike
  readonly workspaces: readonly SharedWorkspaceItemLike[]
  readonly effectiveWorkspaceCwd: string | null
  readonly archivedSet: ReadonlySet<string>
  readonly storedSessionId: string | null
  readonly runSource?: ((sessionId: SessionId) => RunSource) | undefined
  readonly refreshTick: number
}): SidebarArchivesState {
  const {
    enabled,
    sessions,
    workspaces,
    effectiveWorkspaceCwd,
    archivedSet,
    storedSessionId,
    runSource,
    refreshTick,
  } = input

  const { anchors, unscanned } = useMemo(() => resolveScanAnchors({
    sessions,
    workspaces,
    effectiveWorkspaceCwd,
    archivedSet,
    storedSessionId,
  }), [sessions, workspaces, effectiveWorkspaceCwd, archivedSet, storedSessionId])

  const anchorKey = anchors.map(a => `${a.workspacePath ?? ''}\u0000${a.sessionId}`).sort().join('|')
  // 低频研究态指纹：只在研究立项/阶段变化/交付/重开/归档变化时变更，流式 token 输出 0 触发。
  const researchSignalKey = useMemo(() => {
    const parts: string[] = []
    for (const id of sessions.ids) {
      if (archivedSet.has(id)) continue
      const proj = selectSessionResearchProjection(sessions, id)
      if (proj === null) continue
      parts.push(`${id}:${proj.slug ?? ''}:${proj.phase}:${String(proj.reopenedAt ?? '')}:${proj.deliveredPath ?? ''}`)
    }
    parts.sort()
    return parts.join('|')
  }, [sessions, archivedSet])

  const anchorsRef = useRef(anchors)
  anchorsRef.current = anchors
  const runSourceRef = useRef(runSource)
  runSourceRef.current = runSource

  const [loading, setLoading] = useState(false)
  const [runs, setRuns] = useState<readonly SidebarArchiveEntryWithWorkspace[]>([])
  const [dirErrors, setDirErrors] = useState<readonly SidebarArchiveDirErrorWithWorkspace[]>([])
  const prevAnchorKeyRef = useRef<string>(anchorKey)

  useEffect(() => {
    const sourceFactory = runSourceRef.current
    const anchorChanged = prevAnchorKeyRef.current !== anchorKey
    prevAnchorKeyRef.current = anchorKey
    if (!enabled || sourceFactory === undefined || anchorKey === '') {
      setRuns([])
      setDirErrors([])
      setLoading(false)
      return undefined
    }
    if (anchorChanged) {
      setRuns([])
      setDirErrors([])
    }
    const controller = new AbortController()
    const currentAnchors = anchorsRef.current
    const multiWorkspace = currentAnchors.length > 1
    setLoading(true)

    const timer = globalThis.setTimeout(() => {
      void (async () => {
        const nextRuns: SidebarArchiveEntryWithWorkspace[] = []
        const nextErrors: SidebarArchiveDirErrorWithWorkspace[] = []
        let cursor = 0
        const isAborted = (): boolean => controller.signal.aborted
        const worker = async (): Promise<void> => {
          while (!isAborted()) {
            const idx = cursor
            cursor += 1
            const anchor = currentAnchors[idx]
            if (anchor === undefined) return
            try {
              const res = await scanRunsCatalog(sourceFactory(anchor.sessionId), controller.signal)
              if (isAborted()) return
              for (const entry of res.runs) {
                nextRuns.push({
                  ...entry,
                  anchorSessionId: anchor.sessionId,
                  ...(anchor.workspacePath !== null ? { workspacePath: anchor.workspacePath } : {}),
                  ...(multiWorkspace && anchor.workspaceTitle !== undefined ? { workspaceTitle: anchor.workspaceTitle } : {}),
                })
              }
              for (const err of res.dirErrors) {
                nextErrors.push({
                  ...err,
                  ...(anchor.workspacePath !== null ? { workspacePath: anchor.workspacePath } : {}),
                  ...(multiWorkspace && anchor.workspaceTitle !== undefined ? { workspaceTitle: anchor.workspaceTitle } : {}),
                })
              }
            } catch (cause: unknown) {
              if (isAborted()) return
              nextErrors.push({
                location: 'active',
                path: '.',
                error: cause instanceof Error ? cause.message : String(cause),
                ...(anchor.workspacePath !== null ? { workspacePath: anchor.workspacePath } : {}),
                ...(multiWorkspace && anchor.workspaceTitle !== undefined ? { workspaceTitle: anchor.workspaceTitle } : {}),
              })
            }
          }
        }
        const workers = Array.from(
          { length: Math.min(MAX_CONCURRENT_SCANS, currentAnchors.length) },
          () => worker(),
        )
        await Promise.all(workers)
        if (!isAborted()) {
          setRuns(nextRuns)
          setDirErrors(nextErrors)
          setLoading(false)
        }
      })()
    }, SCAN_DEBOUNCE_MS)

    return () => {
      globalThis.clearTimeout(timer)
      controller.abort()
    }
  }, [enabled, anchorKey, researchSignalKey, refreshTick])

  const sessionMatches = useMemo(() => {
    const map: Record<string, RunSessionMatch> = {}
    for (const run of runs) {
      map[archiveMatchKeyOf(run)] = resolveRunSessionMatch({
        slug: run.slug,
        workspaceCwd: run.workspacePath ?? null,
        activeSessionId: run.anchorSessionId,
        archivedIds: archivedSet,
        sessions,
      })
    }
    return map
  }, [runs, sessions, archivedSet])

  return {
    loading,
    runs,
    dirErrors,
    sessionMatches,
    unscannedWorkspaces: unscanned,
    hasAnyAnchor: anchors.length > 0,
  }
}
