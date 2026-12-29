// useDraftState.ts — Thin React wrapper over `createDraftController` (zero `useRef`).
import { useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { LibraryEntry } from '../../lib/method-library/library-fold.ts'
import type { MethodLibraryOperationRequest, Mode, PendingMethodOperation, Receipt, Segment } from './model.ts'
import type { RunSourceCandidate } from './internal/views.tsx'
import { createDraftController, createMutableCell } from './store.ts'

export interface DraftStateDeps {
  readonly t: TranslateNS<'deepResearchPack'>
  readonly segment: Segment
  readonly entries: readonly LibraryEntry[]
  readonly selected: LibraryEntry | null
  readonly setSegment: (next: Segment) => void
  readonly setSelectedName: (name: string | null) => void
  readonly selectedBuiltinSource: LibraryEntry | null
  readonly setSelectedBuiltinSource: (entry: LibraryEntry | null) => void
  readonly selectedRunSource: RunSourceCandidate | null
  readonly setSelectedRunSource: (run: RunSourceCandidate | null) => void
  readonly setSelectedRunLoading: (loading: boolean) => void
  readonly abortRunRead: () => void
  readonly setReceipt: (receipt: Receipt | null) => void
  readonly setPendingDelete: (name: string | null) => void
  readonly setLibraryOpen: (open: boolean) => void
  readonly mode?: Mode
  readonly setMode?: (next: Mode) => void
  readonly pendingOperationRef: RefObject<PendingMethodOperation | null>
  readonly queuedOperationRef: RefObject<MethodLibraryOperationRequest | null>
  readonly operationUnknownRef?: RefObject<boolean>
  readonly coachIdRef: RefObject<SessionId | null>
  readonly setCoachId: (id: SessionId | null) => void
  readonly coachReadyRef: RefObject<boolean>
  readonly setCoachReady: (ready: boolean) => void
  readonly setCoachVisible: (visible: boolean) => void
  readonly activeTurnRef: RefObject<number | null>
}

export function useDraftState(deps: DraftStateDeps) {
  const [box] = useState(() => {
    const depsCell = createMutableCell(deps)
    const listeners = new Set<() => void>()
    const ctrl = createDraftController({
      getT: () => depsCell.current.t,
      getSegment: () => depsCell.current.segment,
      getEntries: () => depsCell.current.entries,
      getSelected: () => depsCell.current.selected,
      setSegment: (next) => { depsCell.current.setSegment(next) },
      setSelectedName: (name) => { depsCell.current.setSelectedName(name) },
      getSelectedBuiltinSource: () => depsCell.current.selectedBuiltinSource,
      setSelectedBuiltinSource: (entry) => { depsCell.current.setSelectedBuiltinSource(entry) },
      getSelectedRunSource: () => depsCell.current.selectedRunSource,
      setSelectedRunSource: (run) => { depsCell.current.setSelectedRunSource(run) },
      setSelectedRunLoading: (loading) => { depsCell.current.setSelectedRunLoading(loading) },
      abortRunRead: () => { depsCell.current.abortRunRead() },
      setReceipt: (receipt) => { depsCell.current.setReceipt(receipt) },
      setPendingDelete: (name) => { depsCell.current.setPendingDelete(name) },
      setLibraryOpen: (open) => { depsCell.current.setLibraryOpen(open) },
      getExternalMode: () => depsCell.current.mode,
      setExternalMode: (next) => { depsCell.current.setMode?.(next) },
      getPendingOperation: () => depsCell.current.pendingOperationRef.current,
      getQueuedOperation: () => depsCell.current.queuedOperationRef.current,
      isOperationUnknown: () => depsCell.current.operationUnknownRef?.current === true,
      setCoachId: (id) => { depsCell.current.coachIdRef.current = id; depsCell.current.setCoachId(id) },
      setCoachReady: (ready) => { depsCell.current.coachReadyRef.current = ready; depsCell.current.setCoachReady(ready) },
      setCoachVisible: (visible) => { depsCell.current.setCoachVisible(visible) },
      setActiveTurn: (turn) => { depsCell.current.activeTurnRef.current = turn },
      onChange: () => { for (const listener of [...listeners]) listener() },
    })
    return {
      updateDeps: (next: DraftStateDeps) => { depsCell.current = next },
      ctrl,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    }
  })
  box.updateDeps(deps)
  box.ctrl.syncExternalMode(deps.mode)
  const snap = useSyncExternalStore(box.subscribe, box.ctrl.getSnapshot, box.ctrl.getSnapshot)
  const mode = deps.mode ?? snap.mode

  return {
    mode,
    setMode: box.ctrl.setMode,
    modeRef: box.ctrl.modeRef,
    workbenchStage: snap.workbenchStage,
    setWorkbenchStage: box.ctrl.setWorkbenchStage,
    draft: snap.draft,
    setDraft: box.ctrl.setDraft,
    draftRef: box.ctrl.draftRef,
    draftRevision: snap.draftRevision,
    setDraftRevision: box.ctrl.setDraftRevision,
    draftRevisionRef: box.ctrl.draftRevisionRef,
    turnBaseRevisionRef: box.ctrl.turnBaseRevisionRef,
    turnAcceptedRevisionRef: box.ctrl.turnAcceptedRevisionRef,
    lastAssistantSeqRef: box.ctrl.lastAssistantSeqRef,
    activeDraftKey: snap.activeDraftKey,
    setActiveDraftKey: box.ctrl.setActiveDraftKey,
    activeDraftKeyRef: box.ctrl.activeDraftKeyRef,
    manual: snap.manual,
    setManual: box.ctrl.setManual,
    manualRef: box.ctrl.manualRef,
    coachFields: snap.coachFields,
    setCoachFields: box.ctrl.setCoachFields,
    coachFieldsRef: box.ctrl.coachFieldsRef,
    sourceFields: snap.sourceFields,
    setSourceFields: box.ctrl.setSourceFields,
    activeField: snap.activeField,
    setActiveField: box.ctrl.setActiveField,
    activeRef: box.ctrl.activeRef,
    coachBase: snap.coachBase,
    setCoachBase: box.ctrl.setCoachBase,
    coachBaseRef: box.ctrl.coachBaseRef,
    previousRef: box.ctrl.previousRef,
    bumpDraftRevision: box.ctrl.bumpDraftRevision,
    resetDraftRevision: box.ctrl.resetDraftRevision,
    dirty: box.ctrl.dirty(),
    confirmDiscard: box.ctrl.confirmDiscard,
    operationLocked: box.ctrl.operationLocked,
    switchSegment: box.ctrl.switchSegment,
    releaseCoachIfIdle: box.ctrl.releaseCoachIfIdle,
    beginNew: box.ctrl.beginNew,
    beginEdit: box.ctrl.beginEdit,
    selectMine: box.ctrl.selectMine,
    selectBuiltin: box.ctrl.selectBuiltin,
    restartSource: box.ctrl.restartSource,
    applyBuiltinReference: box.ctrl.applyBuiltinReference,
    startBlank: box.ctrl.startBlank,
    startBuiltinSource: box.ctrl.startBuiltinSource,
    startRunSource: box.ctrl.startRunSource,
    cancel: box.ctrl.cancel,
    updateMeta: box.ctrl.updateMeta,
    updateSection: box.ctrl.updateSection,
    markManual: box.ctrl.markManual,
    onNameChange: box.ctrl.onNameChange,
    undoCoach: box.ctrl.undoCoach,
  }
}
