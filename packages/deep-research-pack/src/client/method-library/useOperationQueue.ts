// useOperationQueue.ts — Thin React wrapper over `createOperationQueue*Controller` (zero `useRef`).
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { MethodLibraryReadResult } from '../../lib/method-library/method-library-read.ts'
import type { LoadState, MethodLibraryOperationRequest, Mode, PendingMethodOperation, Receipt } from './model.ts'
import {
  IDLE_OPERATION_PHASE,
  pendingOperationOf,
  queuedRequestOf,
  type OperationPhase,
} from './method-library-reducer.ts'
import type { Draft } from './internal/views.tsx'
import {
  createMutableCell,
  createOperationQueueController,
  createOperationQueueStateController,
  type CoachSendResult,
} from './store.ts'

export interface OperationQueueState {
  readonly operationPhaseRef: RefObject<OperationPhase>
  readonly setOperationPhase: (next: OperationPhase) => void
  readonly pendingOperationRef: RefObject<PendingMethodOperation | null>
  readonly queuedOperationRef: RefObject<MethodLibraryOperationRequest | null>
  readonly queuedOperationTimeoutRef: RefObject<ReturnType<typeof setTimeout> | null>
  readonly operationUnknown: boolean
  readonly setOperationUnknown: (unknown: boolean) => void
  readonly operationUnknownRef: RefObject<boolean>
  readonly receipt: Receipt | null
  readonly setReceipt: (receipt: Receipt | null) => void
  readonly sending: boolean
  readonly setSending: (sending: boolean) => void
  readonly pendingDelete: string | null
  readonly setPendingDelete: (name: string | null) => void
}

export function useOperationQueueState(): OperationQueueState {
  const [box] = useState(() => {
    const listeners = new Set<() => void>()
    const ctrl = createOperationQueueStateController(() => {
      for (const listener of [...listeners]) listener()
    })
    return {
      ctrl,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    }
  })
  const snap = useSyncExternalStore(box.subscribe, box.ctrl.getSnapshot, box.ctrl.getSnapshot)
  return {
    operationPhaseRef: box.ctrl.operationPhaseRef,
    setOperationPhase: box.ctrl.setOperationPhase,
    pendingOperationRef: box.ctrl.pendingOperationRef,
    queuedOperationRef: box.ctrl.queuedOperationRef,
    queuedOperationTimeoutRef: box.ctrl.queuedOperationTimeoutRef,
    operationUnknown: snap.operationUnknown,
    setOperationUnknown: box.ctrl.setOperationUnknown,
    operationUnknownRef: box.ctrl.operationUnknownRef,
    receipt: snap.receipt,
    setReceipt: box.ctrl.setReceipt,
    sending: snap.sending,
    setSending: box.ctrl.setSending,
    pendingDelete: snap.pendingDelete,
    setPendingDelete: box.ctrl.setPendingDelete,
  }
}

export interface OperationQueueDeps {
  readonly sessionId: SessionId | undefined
  readonly t: TranslateNS<'deepResearchPack'>
  readonly sendCoach: (sessionId: SessionId, text: string, requestId?: string) => Promise<CoachSendResult>
  readonly readLibrary: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<MethodLibraryReadResult>
  readonly text: string | null
  readonly loadState: LoadState
  readonly setLoadState: (state: LoadState) => void
  readonly setLoadError: (error: string | null) => void
  readonly applyLibraryRead: (result: MethodLibraryReadResult) => string | null
  readonly load: (signal: AbortSignal) => Promise<MethodLibraryReadResult | null>
  readonly mode: Mode
  readonly draft: Draft | null
  readonly setMode: (mode: Mode) => void
  readonly setDraft: (draft: Draft | null) => void
  readonly setSelectedName: (name: string | null) => void
  readonly modeRef: RefObject<Mode>
  readonly draftRef: RefObject<Draft | null>
  readonly activeDraftKeyRef: RefObject<string | null>
  readonly setActiveDraftKey: (key: string | null) => void
  readonly releaseCoachIfIdle: () => void
  readonly coachIdRef: RefObject<SessionId | null>
  readonly setCoachId: (id: SessionId | null) => void
  readonly coachReadyRef: RefObject<boolean>
  readonly setCoachReady: (ready: boolean) => void
  readonly setCoachVisible: (visible: boolean) => void
  readonly coachRetryRef: RefObject<boolean>
  readonly setCoachEpoch: (update: (epoch: number) => number) => void
  readonly operationPhaseRef?: RefObject<OperationPhase>
  readonly setOperationPhase?: (next: OperationPhase) => void
  readonly pendingOperationRef: RefObject<PendingMethodOperation | null>
  readonly queuedOperationRef: RefObject<MethodLibraryOperationRequest | null>
  readonly queuedOperationTimeoutRef: RefObject<ReturnType<typeof setTimeout> | null>
  readonly operationUnknownRef: RefObject<boolean>
  readonly setOperationUnknown: (unknown: boolean) => void
  readonly setReceipt: (receipt: Receipt | null) => void
  readonly setSending: (sending: boolean) => void
  readonly setPendingDelete: (name: string | null) => void
  readonly onLibraryMutated?: (sessionId: SessionId) => void
}

export function useOperationQueue(deps: OperationQueueDeps) {
  const [box] = useState(() => {
    const depsCell = createMutableCell(deps)
    const localPhaseRef = createMutableCell<OperationPhase>(IDLE_OPERATION_PHASE)
    const ctrl = createOperationQueueController({
      getSessionId: () => depsCell.current.sessionId,
      getT: () => depsCell.current.t,
      sendCoach: (sessionId, text, requestId) => depsCell.current.sendCoach(sessionId, text, requestId),
      readLibrary: (sessionId, path, signal) => depsCell.current.readLibrary(sessionId, path, signal),
      getText: () => depsCell.current.text,
      getLoadState: () => depsCell.current.loadState,
      setLoadState: (state) => { depsCell.current.setLoadState(state) },
      setLoadError: (error) => { depsCell.current.setLoadError(error) },
      applyLibraryRead: result => depsCell.current.applyLibraryRead(result),
      load: signal => depsCell.current.load(signal),
      getMode: () => depsCell.current.mode,
      getDraft: () => depsCell.current.draft,
      setMode: (mode) => { depsCell.current.setMode(mode) },
      setDraft: (draft) => { depsCell.current.setDraft(draft) },
      setSelectedName: (name) => { depsCell.current.setSelectedName(name) },
      getModeRef: () => depsCell.current.modeRef,
      getDraftRef: () => depsCell.current.draftRef,
      getActiveDraftKeyRef: () => depsCell.current.activeDraftKeyRef,
      setActiveDraftKey: (key) => { depsCell.current.setActiveDraftKey(key) },
      releaseCoachIfIdle: () => { depsCell.current.releaseCoachIfIdle() },
      getCoachIdRef: () => depsCell.current.coachIdRef,
      setCoachId: (id) => { depsCell.current.setCoachId(id) },
      getCoachReadyRef: () => depsCell.current.coachReadyRef,
      setCoachReady: (ready) => { depsCell.current.setCoachReady(ready) },
      setCoachVisible: (visible) => { depsCell.current.setCoachVisible(visible) },
      getCoachRetryRef: () => depsCell.current.coachRetryRef,
      bumpCoachEpoch: () => { depsCell.current.setCoachEpoch(epoch => epoch + 1) },
      getPhaseRef: () => depsCell.current.operationPhaseRef ?? localPhaseRef,
      commitPhase: (next) => {
        const d = depsCell.current
        if (d.setOperationPhase !== undefined) {
          d.setOperationPhase(next)
          return
        }
        const phaseRef = d.operationPhaseRef ?? localPhaseRef
        phaseRef.current = next
        d.pendingOperationRef.current = pendingOperationOf(next)
        d.queuedOperationRef.current = queuedRequestOf(next)
        const unknown = next.phase === 'unknown'
        d.operationUnknownRef.current = unknown
        d.setOperationUnknown(unknown)
        d.setSending(next.phase === 'queued' || next.phase === 'preparing' || next.phase === 'in-flight')
      },
      getPendingOperationRef: () => depsCell.current.pendingOperationRef,
      getQueuedOperationRef: () => depsCell.current.queuedOperationRef,
      getQueuedOperationTimeoutRef: () => depsCell.current.queuedOperationTimeoutRef,
      getOperationUnknownRef: () => depsCell.current.operationUnknownRef,
      setReceipt: (receipt) => { depsCell.current.setReceipt(receipt) },
      setPendingDelete: (name) => { depsCell.current.setPendingDelete(name) },
      getOnLibraryMutated: () => depsCell.current.onLibraryMutated,
    })
    return {
      updateDeps: (next: OperationQueueDeps) => { depsCell.current = next },
      ctrl,
    }
  })
  box.updateDeps(deps)

  useEffect(() => () => { box.ctrl.abortAll() }, [box])
  useEffect(() => () => { box.ctrl.abortSession() }, [box, deps.sessionId])

  return {
    settleOperation: box.ctrl.settleOperation,
    runOperation: box.ctrl.runOperation,
    save: box.ctrl.save,
    remove: box.ctrl.remove,
    setDefault: box.ctrl.setDefault,
    clearDefault: box.ctrl.clearDefault,
    refresh: box.ctrl.refresh,
  }
}
