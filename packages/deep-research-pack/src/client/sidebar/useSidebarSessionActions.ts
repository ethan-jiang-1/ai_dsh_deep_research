/**
 * useSidebarSessionActions.ts —— 参谋台行操作状态与异步突变编排（pin / archive / sweep / rename / promote）。
 *
 * 将会话突变、活动拒绝二次确认与重名校验从 `ResearchSidebarBrowser` 拆出，保持主视图在单文件预算内。
 */
import { useEffect, useRef, useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { errorDetailOf } from '../../lib/shared/error-detail.ts'
import { isRecord } from '../../lib/shared/text-fold.ts'
import type { BrowserSessionRow } from './internal/SidebarBrowserSections.tsx'

export function isActiveSessionRefusal(error: unknown): boolean {
  if (!(error instanceof Error) || error.name !== 'WorkspaceArchiveError') return false
  const rpcError: unknown = Reflect.get(error, 'rpcError')
  return isRecord(rpcError) && rpcError.code === 'workspace/session-active'
}

export interface UseSidebarSessionActionsOptions {
  readonly rows: readonly BrowserSessionRow[]
  readonly currentSessionId: SessionId | undefined
  readonly staleOtherIds: readonly string[]
  readonly renameRequestCount: number
  readonly archiveRequestCount: number
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly guardLeave?: (() => boolean) | undefined
  readonly onNotice: (message: string | null) => void
  readonly onOpenChat: (sessionId: SessionId) => void
  readonly onArchivedCurrent?: ((preferredCwd?: string) => void) | undefined
  readonly pinSession: (sessionId: SessionId) => Promise<void>
  readonly unpinSession: (sessionId: SessionId) => Promise<void>
  readonly archiveSession: (sessionId: SessionId, options?: { readonly stopActivity?: boolean }) => Promise<void>
  readonly unarchiveSession?: ((sessionId: SessionId) => Promise<void>) | undefined
  readonly renameSession: (sessionId: SessionId, title: string) => Promise<void>
  readonly promoteSession: (sessionId: SessionId) => Promise<void>
}

export function useSidebarSessionActions({
  rows,
  currentSessionId,
  staleOtherIds,
  renameRequestCount,
  archiveRequestCount,
  t,
  guardLeave,
  onNotice,
  onOpenChat,
  onArchivedCurrent,
  pinSession,
  unpinSession,
  archiveSession,
  unarchiveSession,
  renameSession,
  promoteSession,
}: UseSidebarSessionActionsOptions) {
  const lastRenameRequestRef = useRef(renameRequestCount)
  const lastArchiveRequestRef = useRef(archiveRequestCount)
  const toastSeqRef = useRef(0)

  const [renameTarget, setRenameTarget] = useState<{
    readonly id: SessionId
    readonly title: string
    readonly persistedTitle?: string | undefined
  } | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [promotingId, setPromotingId] = useState<SessionId | null>(null)
  const [sweepConfirmOpen, setSweepConfirmOpen] = useState(false)
  const [sweeping, setSweeping] = useState(false)
  const [archiveConfirm, setArchiveConfirm] = useState<{
    readonly sessionId: SessionId
    readonly title: string
    readonly cwd?: string | undefined
    readonly wasCurrent: boolean
  } | null>(null)
  const [archiveBusy, setArchiveBusy] = useState(false)
  const [archiveConfirmError, setArchiveConfirmError] = useState<string | null>(null)
  const [archiveToast, setArchiveToast] = useState<{
    readonly seq: number
    readonly sessionId: SessionId
    readonly wasCurrent: boolean
  } | null>(null)

  const runSafe = (action: () => Promise<void>): void => {
    onNotice(null)
    void action().catch((error: unknown) => { onNotice(errorDetailOf(error)) })
  }

  const togglePin = (item: BrowserSessionRow): void => {
    runSafe(() => (item.pinned ? unpinSession(item.id) : pinSession(item.id)))
  }

  const finishArchive = (item: { readonly id: SessionId; readonly cwd?: string | undefined }, wasCurrent: boolean): void => {
    if (wasCurrent) onArchivedCurrent?.(item.cwd)
    setArchiveToast({ seq: ++toastSeqRef.current, sessionId: item.id, wasCurrent })
  }

  const requestArchive = (item: BrowserSessionRow): void => {
    if (guardLeave !== undefined && !guardLeave()) return
    const wasCurrent = item.id === currentSessionId
    onNotice(null)
    void archiveSession(item.id)
      .then(() => { finishArchive(item, wasCurrent) })
      .catch((error: unknown) => {
        if (isActiveSessionRefusal(error)) {
          setArchiveConfirmError(null)
          setArchiveConfirm({ sessionId: item.id, title: item.title, cwd: item.cwd, wasCurrent })
          return
        }
        onNotice(errorDetailOf(error))
      })
  }

  const confirmStopAndArchive = (): void => {
    if (archiveConfirm === null || archiveBusy) return
    const target = archiveConfirm
    setArchiveBusy(true)
    setArchiveConfirmError(null)
    void archiveSession(target.sessionId, { stopActivity: true })
      .then(() => {
        setArchiveConfirm(null)
        finishArchive({ id: target.sessionId, cwd: target.cwd }, target.wasCurrent)
      })
      .catch((error: unknown) => { setArchiveConfirmError(errorDetailOf(error)) })
      .finally(() => { setArchiveBusy(false) })
  }

  const restoreArchived = (id: SessionId, reopen = false): void => {
    if (unarchiveSession === undefined) return
    runSafe(async () => {
      await unarchiveSession(id)
      if (reopen) onOpenChat(id)
    })
  }

  const runPromote = (id: SessionId): void => {
    if (promotingId === id) return
    setPromotingId(id)
    onNotice(null)
    void promoteSession(id)
      .catch((error: unknown) => { onNotice(errorDetailOf(error)) })
      .finally(() => { setPromotingId(prev => (prev === id ? null : prev)) })
  }

  const executeSweepStaleOther = (): void => {
    if (guardLeave !== undefined && !guardLeave()) return
    const targets = [...staleOtherIds]
    if (targets.length === 0 || sweeping) return
    const currentRow = currentSessionId !== undefined ? rows.find(row => row.id === currentSessionId) : undefined
    setSweeping(true)
    onNotice(null)
    void (async () => {
      let okCount = 0
      let archivedCurrent = false
      const failed: string[] = []
      for (const id of targets) {
        try {
          await archiveSession(id as SessionId)
          okCount += 1
          if (id === currentSessionId) archivedCurrent = true
        } catch (err: unknown) {
          failed.push(errorDetailOf(err))
        }
      }
      setSweepConfirmOpen(false)
      if (archivedCurrent) onArchivedCurrent?.(currentRow?.cwd)
      if (failed.length > 0) {
        onNotice(t('sidebarSweepPartialError', {
          ok: String(okCount),
          failed: String(failed.length),
          detail: failed[0] ?? t('unknownError'),
        }))
      }
    })().finally(() => { setSweeping(false) })
  }

  const startRename = (item: BrowserSessionRow): void => {
    setRenameError(null)
    const persistedTitle = 'persistedTitle' in item ? item.persistedTitle : item.title
    setRenameTarget({ id: item.id, title: item.title, persistedTitle })
    setRenameDraft(item.title)
  }

  const confirmRename = (): void => {
    if (renameTarget === null || busy) return
    const trimmed = renameDraft.trim()
    if (trimmed === '' || trimmed === renameTarget.persistedTitle) {
      setRenameTarget(null)
      setRenameError(null)
      return
    }
    setBusy(true)
    setRenameError(null)
    void renameSession(renameTarget.id, trimmed)
      .then(() => { setRenameTarget(null) })
      .catch((error: unknown) => { setRenameError(errorDetailOf(error)) })
      .finally(() => { setBusy(false) })
  }

  useEffect(() => {
    if (renameRequestCount === lastRenameRequestRef.current) return
    lastRenameRequestRef.current = renameRequestCount
    if (currentSessionId === undefined) return
    const currentRow = rows.find(row => row.id === currentSessionId && !row.blank)
    if (currentRow !== undefined) startRename(currentRow)
  }, [renameRequestCount, currentSessionId, rows])

  const requestArchiveRef = useRef(requestArchive)
  requestArchiveRef.current = requestArchive
  useEffect(() => {
    if (archiveRequestCount === lastArchiveRequestRef.current) return
    lastArchiveRequestRef.current = archiveRequestCount
    if (currentSessionId === undefined) return
    const currentRow = rows.find(row => row.id === currentSessionId)
    if (currentRow !== undefined) requestArchiveRef.current(currentRow)
  }, [archiveRequestCount, currentSessionId, rows])

  return {
    renameTarget,
    renameDraft,
    renameError,
    busy,
    promotingId,
    sweepConfirmOpen,
    sweeping,
    archiveConfirm,
    archiveBusy,
    archiveConfirmError,
    archiveToast,
    setRenameTarget,
    setRenameDraft,
    setRenameError,
    setSweepConfirmOpen,
    setArchiveConfirm,
    setArchiveConfirmError,
    setArchiveToast,
    runSafe,
    togglePin,
    requestArchive,
    confirmStopAndArchive,
    restoreArchived,
    runPromote,
    executeSweepStaleOther,
    startRename,
    confirmRename,
  }
}
