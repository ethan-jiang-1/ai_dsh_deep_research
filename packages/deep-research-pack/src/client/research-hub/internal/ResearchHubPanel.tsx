/**
 * 全局「方法库（Method Library）」main keyed 面板（方案 A）：
 * 取消原「方法与档案」大 Header 与 3-Tab 栏（研究档案已下沉左栏底部、开题默认统一收口至 DefaultsModal），
 * 直接以紧凑单行顶部工具条 + 全幅双栏方法库 + 只读「8 种内置分析视角」弹窗呈现。
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type {  } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {  } from '@deepseek-ai/dsh-client-ui-session/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconSkillOutlineRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { buildMethodDraftInstruction } from '../../../lib/events/research-references.ts'
import type { MethodLibraryLeaveStatus } from '../../contract/hub-types.ts'
import {
  EMPTY_SELECTED_WORKSPACE_OBSERVABLE,
  archivedSessionSetOf,
  normalizeWorkspacePath,
  pickWorkspaceAnchorSession,
  resolveEffectiveWorkspacePath,
  useEmptySharedWorkspaces,
} from '../../contract/cross-panel-state.ts'
import { readOptionalWorkspacesHook } from '../../contract/dsh-seam.ts'
import { LensesView } from './LensesView.tsx'
import css from '../hub.module.css'

export interface HubMethodLibrarySlotProps {
  readonly sessionId: SessionId
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly registerLeaveGuard: (guard: (() => MethodLibraryLeaveStatus) | null) => void
  readonly onOpenLensesReference?: () => void
  /** 点击方法详情「用此方法起题」：回到新对话并预填方法草稿（不自动发送，严守 D18）。 */
  readonly onStartWithMethod?: (methodName: string) => void
  /** 由顶栏已渲染「方法库」标题时隐藏内层重复标题。 */
  readonly hideTitle?: boolean
}

function workspaceDisplayNameOf(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '')
  if (trimmed === '') return path
  const sep = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  const base = sep >= 0 ? trimmed.slice(sep + 1) : trimmed
  return base === '' ? path : base
}

export interface ResearchHubInjected {
  readonly renderMethodLibrary?: (slot: HubMethodLibrarySlotProps) => ReactNode
  readonly backToChat: () => void
  readonly startResearch: (prompt?: string, preferredCwd?: string) => void
  readonly chooseWorkspace?: () => Promise<void>
  readonly readStoredSessionId?: () => string | null
  readonly registerLeaveGuard?: (guard: (() => boolean) | null) => void
  readonly selectedWorkspacePath?: {
    readonly getSnapshot: () => string | null
    readonly subscribe: (listener: () => void) => () => void
  }
}

export type ResearchHubPanelProps = PropsRuntime<'main'> & PropsLocale<'deepResearchPack'> & ResearchHubInjected

/** 左侧栏红框「方法库」全局入口图标（`sidebar.panellist`）。 */
export function ResearchHubIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconSkillOutlineRegular size={size} />
}

export function ResearchHubPanel(props: ResearchHubPanelProps): ReactNode {
  const {
    t, useSessions, renderMethodLibrary, backToChat, startResearch, chooseWorkspace,
    readStoredSessionId, registerLeaveGuard, selectedWorkspacePath,
  } = props
  const sessions = useSessions(state => state)
  const useWorkspacesHook = readOptionalWorkspacesHook(props) ?? useEmptySharedWorkspaces
  const workspacesState = useWorkspacesHook(state => state)
  const archivedSet = useMemo(() => archivedSessionSetOf(workspacesState), [workspacesState])
  const selectedWsObs = selectedWorkspacePath ?? EMPTY_SELECTED_WORKSPACE_OBSERVABLE
  const selectedWorkspaceRaw = useSyncExternalStore(selectedWsObs.subscribe, selectedWsObs.getSnapshot, selectedWsObs.getSnapshot)
  const targetWorkspaceCwd = normalizeWorkspacePath(
    resolveEffectiveWorkspacePath(selectedWorkspaceRaw, workspacesState.items, workspacesState.phase),
  )
  const storedId = readStoredSessionId?.() ?? null
  const activeSessionId: SessionId | null = pickWorkspaceAnchorSession({
    sessions,
    archivedSet,
    targetWorkspaceCwd,
    storedSessionId: storedId,
  })
  const activeWorkspaceCwd = activeSessionId !== null ? (sessions.byId[activeSessionId]?.cwd ?? null) : null

  const [lensesModalOpen, setLensesModalOpen] = useState(false)
  const [guardNotice, setGuardNotice] = useState<string | null>(null)
  const methodLeaveGuardRef = useRef<(() => MethodLibraryLeaveStatus) | null>(null)
  const registerMethodLeaveGuard = useCallback((guard: (() => MethodLibraryLeaveStatus) | null): void => {
    methodLeaveGuardRef.current = guard
  }, [])
  const canLeaveMethods = useCallback((): boolean => {
    const status = methodLeaveGuardRef.current?.() ?? 'allow'
    if (status === 'blocked-saving') {
      setGuardNotice(t('hubMethodSavingBlocked'))
      return false
    }
    if (status === 'confirm-discard') {
      const ok = typeof window === 'undefined' ? true : window.confirm(t('discardUnsaved'))
      if (!ok) return false
    }
    setGuardNotice(null)
    return true
  }, [t])
  const canLeaveMethodsRef = useRef(canLeaveMethods)
  canLeaveMethodsRef.current = canLeaveMethods
  useEffect(() => {
    if (registerLeaveGuard === undefined) return undefined
    registerLeaveGuard(() => canLeaveMethodsRef.current())
    return () => { registerLeaveGuard(null) }
  }, [registerLeaveGuard])

  const handleBackToChat = (): void => {
    if (!canLeaveMethods()) return
    setLensesModalOpen(false)
    backToChat()
  }

  const handleStartResearch = (prompt?: string, preferredCwd?: string): void => {
    if (!canLeaveMethods()) return
    setLensesModalOpen(false)
    startResearch(prompt, preferredCwd)
  }

  return (
    <section className={css.root} data-testid="deep-research-hub" data-research-face="hub">
      <header className={css.headerCompact}>
        <div className={css.compactLeft}>
          <span className={css.compactIcon} aria-hidden="true">
            <IconSkillOutlineRegular size={16} />
          </span>
          <h1 className={css.title}>{t('hubTabMethods')}</h1>
          <span
            className={css.workspaceChip}
            data-testid="hub-workspace-scope"
            data-workspace-path={activeWorkspaceCwd ?? undefined}
            title={activeWorkspaceCwd ?? undefined}
          >
            <span className={css.workspaceChipText}>
              {activeWorkspaceCwd === null
                ? t('hubWorkspaceNone')
                : t('hubWorkspaceScope', { path: workspaceDisplayNameOf(activeWorkspaceCwd) })}
            </span>
            {chooseWorkspace !== undefined && (
              <button type="button" className={css.workspaceSwitch} onClick={() => { void chooseWorkspace() }}>
                {t('hubWorkspaceSwitch')}
              </button>
            )}
          </span>
        </div>
        <div className={css.actions}>
          <Button variant="outline" size="sm" onClick={handleBackToChat}>{t('hubBackToChat')}</Button>
          <Button variant="outline" size="sm" onClick={() => { handleStartResearch() }}>{t('hubNewResearch')}</Button>
        </div>
      </header>

      {guardNotice !== null && (
        <div role="status" aria-live="polite" data-testid="hub-leave-guard-notice" className={css.errorBox}>
          {guardNotice}
        </div>
      )}

      <div id="hub-panel-methods" className={css.methodsBody}>
        <div className={css.methodLibrarySlot}>
          {activeSessionId !== null && renderMethodLibrary !== undefined ? (
            renderMethodLibrary({
              sessionId: activeSessionId,
              t,
              registerLeaveGuard: registerMethodLeaveGuard,
              onOpenLensesReference: () => { setLensesModalOpen(true) },
              onStartWithMethod: (methodName) => {
                handleStartResearch(buildMethodDraftInstruction(methodName, t), activeWorkspaceCwd ?? undefined)
              },
              hideTitle: true,
            })
          ) : (
            <div className={css.panelBody}>
              <div className={css.emptyState}>
                <div>{t('hubMethodsNeedSession')}</div>
                <Button variant="primary" size="sm" onClick={() => { handleStartResearch() }}>{t('hubNewResearch')}</Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {lensesModalOpen && (
        <Modal
          open
          onClose={() => { setLensesModalOpen(false) }}
          title={t('hubLensesModalTitle')}
          description={t('hubLensesModalSubtitle')}
          closeLabel={t('close')}
          className={css.lensesModalDialog ?? ''}
          contentClassName={css.lensesModalContent ?? ''}
          footer={(
            <Button variant="outline" size="sm" data-testid="hub-lenses-modal-close" onClick={() => { setLensesModalOpen(false) }}>
              {t('close')}
            </Button>
          )}
        >
          <div className={css.lensesModalBody} data-testid="hub-lenses-modal">
            <LensesView t={t} />
          </div>
        </Modal>
      )}
    </section>
  )
}
