/**
 * store.ts — Pure Layer-0 external store for the Method Library workbench.
 *
 * Zero React imports, zero `useRef` mirroring, zero CJK literals.
 * Owns all synchronous mutable state (library data, run-source picker, draft & coach fill,
 * write-operation phase/queue/controllers/timers, coach session/turn, and UI chrome state),
 * exposes immutable snapshots for `useSyncExternalStore`, and houses the single canonical
 * controller logic shared with the legacy hook wrappers.
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { MethodLibraryCoachEvent } from '../../lib/method-library/method-library-events.ts'
import type { MethodLibraryReadResult } from '../../lib/method-library/method-library-read.ts'
import {
  hasCompletionReceipt,
  isCompletedMethodSourceRun,
  latestFinalVersion,
  type SourcePreview,
} from '../../lib/method-library/method-library-source.ts'
import {
  META_LABELS,
  SECTION_LABELS,
  foldLibrary,
  methodNameIssue,
  renderLibraryEntry,
  type LibraryEntry,
  type LibraryMeta,
  type LibrarySections,
} from '../../lib/method-library/library-fold.ts'
import {
  coachPatchAppliesToDraft,
  mergeCoachDraft,
  parseMethodDraft,
  type DraftField,
} from '../../lib/method-library/method-draft.ts'
import { methodLibraryEntryHash } from '../../lib/method-library/method-library-hash.ts'
import { methodLibraryCommandText } from '../../lib/method-library/method-library-operation.ts'
import {
  expectedMethodLibrarySnapshot,
  methodLibraryMatchesSnapshot,
  methodLibrarySettlement,
  methodLibrarySnapshot,
  shouldStartFreshDraftContext,
} from '../../lib/method-library/method-library-operation-state.ts'
import { BUILTIN_PREFERENCES } from '../../lib/shared/config-tables.ts'
import { errorDetailOf } from '../../lib/shared/error-detail.ts'
import { mintUuid } from '../../lib/shared/uuid.ts'
import { displayBuiltinOf, displayPatternsOf } from '../contract/builtin-display.ts'
import { coachContextOf, coachStartAction } from './coach-prompts.ts'
import {
  IDLE_OPERATION_PHASE,
  isOperationLocked,
  leaveStatusOf,
  pendingOperationOf,
  queuedRequestOf,
  reduceCoachStreamEvent,
  shouldAbandonDiscardedSave,
  shouldPreserveChangedDraft,
  transitionOnAcknowledgeUnknown,
  transitionOnCoachDisconnect,
  transitionOnPreflightDone,
  transitionOnPrepareAbort,
  transitionOnPrepareStart,
  transitionOnQueue,
  transitionOnSendFailed,
  transitionOnSettle,
  type OperationPhase,
} from './method-library-reducer.ts'
import {
  LIBRARY_PATH,
  builtinLibraryEntry,
  draftDirty,
  draftOf,
  emptyMeta,
  emptySections,
  filterLibraryEntries,
  mineEntryKeys,
  missingSectionKeys,
  operationMetadataMatches,
  pickSelectedEntry,
  type LoadState,
  type MethodLibraryLeaveStatus,
  type MethodLibraryOperationRequest,
  type Mode,
  type OperationOutcome,
  type PendingMethodOperation,
  type Receipt,
  type Segment,
} from './model.ts'
import {
  clearDefaultOperationInstruction,
  removeOperationInstruction,
  saveOperationInstruction,
  setDefaultOperationInstruction,
} from './operation-prompts.ts'
import type { Draft, RunSourceCandidate, WorkbenchStage } from './internal/views.tsx'

/** Run-list load state shared with `SourceSelectionView`. */
export type RunListState = 'idle' | 'loading' | 'ready' | 'error' | 'cancelled'

/** Send result shape for the Method Editor coach session. */
export interface CoachSendResult {
  readonly ok: boolean
  readonly detail?: string
  readonly uncertain?: boolean
}

/** Mutable cell shape compatible with React's `RefObject<T>` without calling `useRef`. */
export interface MutableCell<T> {
  current: T
}

/** Create a lightweight mutable cell (`{ current }`). */
export function createMutableCell<T>(initial: T): MutableCell<T> {
  return { current: initial }
}

const SECTION_LABEL_KEYS = {
  source: 'sectionSource',
  verify: 'sectionVerify',
  report: 'sectionReport',
  limit: 'sectionLimit',
} as const

/** Snapshot of run-source picker state. */
export interface RunSourcePickerSnapshot {
  readonly runNames: readonly string[]
  readonly runState: RunListState
  readonly selectedRunSource: RunSourceCandidate | null
  readonly selectedRunLoading: boolean
}

/** Runtime deps required by `createRunSourcePickerController`. */
export interface RunSourcePickerBridge {
  getSessionId: () => SessionId | undefined
  getT: () => TranslateNS<'deepResearchPack'>
  listDir: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<readonly { type: string; name: string }[] | null>
  readPreview: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<SourcePreview>
  readLibrary: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<MethodLibraryReadResult>
  onChange: () => void
}

/** Pure controller for picking a completed `drt_*` run as method source. */
export function createRunSourcePickerController(bridge: RunSourcePickerBridge) {
  let runNames: readonly string[] = []
  let runState: RunListState = 'idle'
  let selectedRunSource: RunSourceCandidate | null = null
  let selectedRunLoading = false
  let sourceReadController: AbortController | null = null
  let pendingRunName: string | null = null
  let snapshot: RunSourcePickerSnapshot = { runNames, runState, selectedRunSource, selectedRunLoading }

  const commit = (): void => {
    snapshot = { runNames, runState, selectedRunSource, selectedRunLoading }
    bridge.onChange()
  }

  const abort = (): void => {
    sourceReadController?.abort()
    sourceReadController = null
    pendingRunName = null
  }

  const cancelRunRead = (): void => {
    const pendingName = pendingRunName
    abort()
    let changed = false
    if (runState === 'loading') { runState = 'cancelled'; changed = true }
    if (selectedRunLoading) { selectedRunLoading = false; changed = true }
    if (pendingName !== null) {
      selectedRunSource = {
        name: pendingName,
        finalPath: `${pendingName}/final/v1.md`,
        question: { kind: 'cancelled' },
        deliverable: { kind: 'cancelled' },
        eligible: false,
        status: bridge.getT()('sourceCancelled'),
      }
      changed = true
    }
    if (changed) commit()
  }

  const reset = (): void => {
    abort()
    runNames = []
    runState = 'idle'
    selectedRunSource = null
    selectedRunLoading = false
    commit()
  }

  const setSelectedRunSource = (next: RunSourceCandidate | null): void => {
    if (selectedRunSource === next) return
    selectedRunSource = next
    commit()
  }

  const setSelectedRunLoading = (next: boolean): void => {
    if (selectedRunLoading === next) return
    selectedRunLoading = next
    commit()
  }

  const loadRunNames = (): void => {
    const sessionId = bridge.getSessionId()
    if (sessionId === undefined) return
    runState = 'loading'
    runNames = []
    selectedRunSource = null
    commit()
    sourceReadController?.abort()
    const controller = new AbortController()
    sourceReadController = controller
    void (async () => {
      const [root, archive] = await Promise.all([
        bridge.listDir(sessionId, '.', controller.signal),
        bridge.listDir(sessionId, 'archive', controller.signal),
      ])
      if (sourceReadController !== controller) return
      if (controller.signal.aborted) { runState = 'cancelled'; commit(); return }
      if (root === null || archive === null) { runState = 'error'; commit(); return }
      const candidates = [
        ...root.filter(entry => entry.type === 'directory' && entry.name.startsWith('drt_')).map(entry => entry.name),
        ...archive.filter(entry => entry.type === 'directory' && entry.name.startsWith('drt_')).map(entry => `archive/${entry.name}`),
      ]
      const visible: string[] = []
      for (const name of candidates) {
        const files = await bridge.listDir(sessionId, name, controller.signal)
        if (sourceReadController !== controller) return
        if (files === null) { runState = 'error'; commit(); return }
        if (hasCompletionReceipt(files)) visible.push(name)
      }
      runNames = visible.sort((left, right) => left.localeCompare(right))
      runState = 'ready'
      commit()
    })().catch(() => {
      if (sourceReadController !== controller || controller.signal.aborted) return
      runState = 'error'
      commit()
    })
  }

  const selectRunSource = (name: string): void => {
    const sessionId = bridge.getSessionId()
    if (sessionId === undefined) return
    const t = bridge.getT()
    sourceReadController?.abort()
    const controller = new AbortController()
    sourceReadController = controller
    pendingRunName = name
    selectedRunLoading = true
    selectedRunSource = null
    commit()
    void (async () => {
      const isAborted = (): boolean => controller.signal.aborted
      const runFiles = await bridge.listDir(sessionId, name, controller.signal)
      const finalFiles = await bridge.listDir(sessionId, `${name}/final`, controller.signal)
      if (sourceReadController !== controller) return
      if (isAborted()) {
        selectedRunSource = {
          name,
          finalPath: `${name}/final/v1.md`,
          question: { kind: 'cancelled' },
          deliverable: { kind: 'cancelled' },
          eligible: false,
          status: t('sourceCancelled'),
        }
        selectedRunLoading = false
        commit()
        return
      }
      if (finalFiles === null || runFiles === null) {
        selectedRunSource = {
          name,
          finalPath: `${name}/final/v1.md`,
          question: { kind: 'error', detail: 'run listing failed' },
          deliverable: { kind: 'error', detail: 'run listing failed' },
          eligible: false,
          status: t('sourceReadFailure'),
        }
        selectedRunLoading = false
        commit()
        return
      }
      const version = latestFinalVersion(finalFiles)
      const finalPath = version === null ? `${name}/final/v1.md` : `${name}/final/${version}`
      const [question, deliverable, header, questionComplete] = await Promise.all([
        bridge.readPreview(sessionId, `${name}/question.md`, controller.signal),
        bridge.readPreview(sessionId, finalPath, controller.signal),
        bridge.readPreview(sessionId, `${name}/run.md`, controller.signal),
        bridge.readLibrary(sessionId, `${name}/question.md`, controller.signal),
      ])
      if (sourceReadController !== controller) return
      if (isAborted()) {
        selectedRunSource = {
          name,
          finalPath,
          question: { kind: 'cancelled' },
          deliverable: { kind: 'cancelled' },
          eligible: false,
          status: t('sourceCancelled'),
        }
        selectedRunLoading = false
        commit()
        return
      }
      const deliveredRecord = runFiles.some(file => file.type === 'file' && file.name === 'delivered.json')
      const legacyReceipt = runFiles.some(file => file.type === 'file' && file.name === 'acceptance.md')
      const hasFinal = version !== null
      const hasDeliverableContent = deliverable.kind === 'ok' && deliverable.text.trim() !== ''
      const eligible = isCompletedMethodSourceRun({
        hasFinalVersion: hasFinal,
        hasDeliverableContent,
        runHeader: header,
        hasDeliveredRecord: deliveredRecord,
        hasLegacyAcceptance: legacyReceipt,
        question: questionComplete,
      })
      const status = questionComplete.kind !== 'ok'
        ? t('runNoQuestion')
        : !hasFinal || !hasDeliverableContent
          ? t('runNoFinal')
          : eligible ? t('eligibleRun') : t('runNotCompleted')
      pendingRunName = null
      selectedRunSource = { name, finalPath, question, deliverable, eligible, status }
      selectedRunLoading = false
      commit()
    })().catch((cause: unknown) => {
      if (sourceReadController !== controller || controller.signal.aborted) return
      pendingRunName = null
      selectedRunSource = {
        name,
        finalPath: `${name}/final/v1.md`,
        question: { kind: 'error', detail: String(cause) },
        deliverable: { kind: 'error', detail: String(cause) },
        eligible: false,
        status: t('sourceReadFailure'),
      }
      selectedRunLoading = false
      commit()
    })
  }

  return {
    getSnapshot: () => snapshot,
    loadRunNames,
    selectRunSource,
    abort,
    cancelRunRead,
    reset,
    setSelectedRunSource,
    setSelectedRunLoading,
  }
}

/** Undo checkpoint for coach auto-fill mutations. */
export interface PreviousCoachFill {
  readonly draft: Draft
  readonly manual: ReadonlySet<DraftField>
  readonly coachFields: ReadonlySet<DraftField>
  readonly active: DraftField | null
  readonly base: LibraryEntry | null
}

/** Snapshot of draft & navigation state. */
export interface DraftStateSnapshot {
  readonly mode: Mode
  readonly workbenchStage: WorkbenchStage
  readonly draft: Draft | null
  readonly draftRevision: number
  readonly activeDraftKey: string | null
  readonly manual: ReadonlySet<DraftField>
  readonly coachFields: ReadonlySet<DraftField>
  readonly sourceFields: ReadonlySet<DraftField>
  readonly activeField: DraftField | null
  readonly coachBase: LibraryEntry | null
}

/** Bridge connecting `createDraftController` to library/queue/coach state. */
export interface DraftControllerBridge {
  getT: () => TranslateNS<'deepResearchPack'>
  getSegment: () => Segment
  getEntries: () => readonly LibraryEntry[]
  getSelected: () => LibraryEntry | null
  setSegment: (next: Segment) => void
  setSelectedName: (name: string | null) => void
  getSelectedBuiltinSource: () => LibraryEntry | null
  setSelectedBuiltinSource: (entry: LibraryEntry | null) => void
  getSelectedRunSource: () => RunSourceCandidate | null
  setSelectedRunSource: (run: RunSourceCandidate | null) => void
  setSelectedRunLoading: (loading: boolean) => void
  abortRunRead: () => void
  setReceipt: (receipt: Receipt | null) => void
  setPendingDelete: (name: string | null) => void
  setLibraryOpen: (open: boolean) => void
  getExternalMode?: () => Mode | undefined
  setExternalMode?: (next: Mode) => void
  getPendingOperation: () => PendingMethodOperation | null
  getQueuedOperation: () => MethodLibraryOperationRequest | null
  isOperationUnknown: () => boolean
  setCoachId: (id: SessionId | null) => void
  setCoachReady: (ready: boolean) => void
  setCoachVisible: (visible: boolean) => void
  setActiveTurn: (turn: number | null) => void
  onChange: () => void
}

/** Pure controller managing active draft, revisions, field tags, and coach undo state. */
export function createDraftController(bridge: DraftControllerBridge) {
  let internalMode: Mode = 'read'
  const modeRef = createMutableCell<Mode>(bridge.getExternalMode?.() ?? internalMode)
  let workbenchStage: WorkbenchStage = 'interview'
  const draftRef = createMutableCell<Draft | null>(null)
  let draftRevision = 0
  const draftRevisionRef = createMutableCell(0)
  const turnBaseRevisionRef = createMutableCell<number | null>(null)
  const turnAcceptedRevisionRef = createMutableCell<number | null>(null)
  const lastAssistantSeqRef = createMutableCell(-1)
  const activeDraftKeyRef = createMutableCell<string | null>(null)
  const manualRef = createMutableCell<ReadonlySet<DraftField>>(new Set())
  const coachFieldsRef = createMutableCell<ReadonlySet<DraftField>>(new Set())
  let sourceFields: ReadonlySet<DraftField> = new Set()
  const activeRef = createMutableCell<DraftField | null>(null)
  const coachBaseRef = createMutableCell<LibraryEntry | null>(null)
  const previousRef = createMutableCell<PreviousCoachFill | null>(null)

  const currentMode = (): Mode => bridge.getExternalMode?.() ?? internalMode
  const buildSnapshot = (): DraftStateSnapshot => ({
    mode: currentMode(),
    workbenchStage,
    draft: draftRef.current,
    draftRevision,
    activeDraftKey: activeDraftKeyRef.current,
    manual: manualRef.current,
    coachFields: coachFieldsRef.current,
    sourceFields,
    activeField: activeRef.current,
    coachBase: coachBaseRef.current,
  })
  let snapshot: DraftStateSnapshot = buildSnapshot()

  const commit = (): void => {
    modeRef.current = currentMode()
    snapshot = buildSnapshot()
    bridge.onChange()
  }

  const syncExternalMode = (next: Mode | undefined): void => {
    if (next !== undefined) modeRef.current = next
  }

  const setMode = (next: Mode): void => {
    internalMode = next
    modeRef.current = next
    bridge.setExternalMode?.(next)
    commit()
  }

  const setWorkbenchStage = (next: WorkbenchStage): void => {
    workbenchStage = next
    commit()
  }

  const setDraft = (next: Draft | null | ((current: Draft | null) => Draft | null)): void => {
    draftRef.current = typeof next === 'function' ? next(draftRef.current) : next
    commit()
  }

  const setDraftRevision = (next: number): void => {
    draftRevision = next
    draftRevisionRef.current = next
    commit()
  }

  const setActiveDraftKey = (next: string | null): void => {
    activeDraftKeyRef.current = next
    commit()
  }

  const setManual = (next: ReadonlySet<DraftField>): void => {
    manualRef.current = next
    commit()
  }

  const setCoachFields = (next: ReadonlySet<DraftField>): void => {
    coachFieldsRef.current = next
    commit()
  }

  const setSourceFields = (next: ReadonlySet<DraftField>): void => {
    sourceFields = next
    commit()
  }

  const setActiveField = (next: DraftField | null): void => {
    activeRef.current = next
    commit()
  }

  const setCoachBase = (next: LibraryEntry | null): void => {
    coachBaseRef.current = next
    commit()
  }

  const bumpDraftRevision = (): number => {
    const next = draftRevisionRef.current + 1
    draftRevision = next
    draftRevisionRef.current = next
    commit()
    return next
  }

  const resetDraftRevision = (): void => {
    draftRevision = 0
    draftRevisionRef.current = 0
    turnBaseRevisionRef.current = null
    turnAcceptedRevisionRef.current = null
    lastAssistantSeqRef.current = -1
    commit()
  }

  const clearCoachFill = (): void => {
    manualRef.current = new Set()
    coachFieldsRef.current = new Set()
    activeRef.current = null
    coachBaseRef.current = null
    previousRef.current = null
    commit()
  }

  const isDirty = (): boolean => draftDirty({
    draft: draftRef.current,
    mode: currentMode(),
    selected: bridge.getSelected(),
    selectedBuiltinSource: bridge.getSelectedBuiltinSource(),
    selectedRunSource: bridge.getSelectedRunSource(),
  })

  const confirmDiscard = (): boolean => {
    if (!isDirty()) return true
    return typeof window === 'undefined' ? true : window.confirm(bridge.getT()('discardUnsaved'))
  }

  const operationLocked = (): boolean => {
    if (bridge.getPendingOperation() === null && bridge.getQueuedOperation() === null) return false
    const t = bridge.getT()
    bridge.setReceipt({ ok: false, detail: t(bridge.isOperationUnknown() ? 'operationUnknown' : 'operationInProgress') })
    return true
  }

  const releaseCoachIfIdle = (force = false): void => {
    bridge.setCoachVisible(false)
    if (bridge.getPendingOperation() !== null) return
    // Keep MethodCoachPanel mounted during edit/new outside source stage so retries keep its handle (BUG-596).
    if (!force && modeRef.current !== 'read' && workbenchStage !== 'source') return
    bridge.setCoachId(null)
    bridge.setCoachReady(false)
    bridge.setActiveTurn(null)
  }

  const switchSegment = (next: Segment): void => {
    if (bridge.getSegment() === next || operationLocked()) return
    if (!confirmDiscard()) return
    bridge.setSegment(next)
    bridge.setSelectedName(next === 'mine' ? bridge.getEntries()[0]?.name ?? null : BUILTIN_PREFERENCES[0]?.name ?? null)
    setMode('read')
    draftRef.current = null
    bridge.setSelectedBuiltinSource(null)
    bridge.setSelectedRunSource(null)
    bridge.setPendingDelete(null)
    clearCoachFill()
    releaseCoachIfIdle()
  }

  const beginNew = (): void => {
    if (operationLocked() || !confirmDiscard()) return
    releaseCoachIfIdle(true)
    resetDraftRevision()
    internalMode = 'new'
    modeRef.current = 'new'
    bridge.setExternalMode?.('new')
    workbenchStage = 'source'
    activeDraftKeyRef.current = mintUuid()
    draftRef.current = { name: '', meta: emptyMeta(), sections: emptySections(), provenance: null, legacyText: null }
    sourceFields = new Set()
    bridge.setSegment('mine')
    bridge.setSelectedName(null)
    bridge.setSelectedBuiltinSource(null)
    bridge.setSelectedRunSource(null)
    bridge.setSelectedRunLoading(false)
    bridge.setReceipt(null)
    bridge.setPendingDelete(null)
    clearCoachFill()
    bridge.setLibraryOpen(false)
  }

  const beginEdit = (
    entry: LibraryEntry,
    options?: { readonly stage?: WorkbenchStage; readonly focusField?: DraftField },
  ): void => {
    if (operationLocked() || !confirmDiscard()) return
    releaseCoachIfIdle(true)
    resetDraftRevision()
    internalMode = 'edit'
    modeRef.current = 'edit'
    bridge.setExternalMode?.('edit')
    workbenchStage = options?.stage ?? 'form-check'
    activeDraftKeyRef.current = mintUuid()
    draftRef.current = draftOf(entry)
    bridge.setSegment('mine')
    bridge.setSelectedName(entry.name)
    bridge.setSelectedBuiltinSource(null)
    bridge.setSelectedRunSource(null)
    sourceFields = new Set([
      ...META_LABELS.filter(({ key }) => (entry.meta?.[key] ?? null) !== null).map(({ key }) => key),
      ...SECTION_LABELS.filter(({ key }) => entry.sections[key] !== null).map(({ key }) => key),
    ])
    bridge.setReceipt(null)
    bridge.setPendingDelete(null)
    clearCoachFill()
    if (options?.focusField !== undefined) {
      activeRef.current = options.focusField
      commit()
    }
    bridge.setLibraryOpen(false)
  }

  const selectMine = (entry: LibraryEntry): boolean => {
    if (operationLocked() || !confirmDiscard()) return false
    internalMode = 'read'
    modeRef.current = 'read'
    bridge.setExternalMode?.('read')
    draftRef.current = null
    bridge.setSegment('mine')
    bridge.setSelectedName(entry.name)
    bridge.setReceipt(null)
    bridge.setPendingDelete(null)
    clearCoachFill()
    releaseCoachIfIdle()
    bridge.setLibraryOpen(false)
    return true
  }

  const selectBuiltin = (name: string): boolean => {
    if (operationLocked() || !confirmDiscard()) return false
    internalMode = 'read'
    modeRef.current = 'read'
    bridge.setExternalMode?.('read')
    draftRef.current = null
    bridge.setSegment('builtin')
    bridge.setSelectedName(name)
    bridge.setReceipt(null)
    bridge.setPendingDelete(null)
    releaseCoachIfIdle()
    bridge.setLibraryOpen(false)
    commit()
    return true
  }

  const restartSource = (): void => {
    if (operationLocked() || !confirmDiscard()) return
    bridge.abortRunRead()
    resetDraftRevision()
    activeDraftKeyRef.current = mintUuid()
    releaseCoachIfIdle(true)
    internalMode = 'new'
    modeRef.current = 'new'
    bridge.setExternalMode?.('new')
    draftRef.current = { name: '', meta: emptyMeta(), sections: emptySections(), provenance: null, legacyText: null }
    sourceFields = new Set()
    bridge.setSelectedBuiltinSource(null)
    bridge.setSelectedRunSource(null)
    workbenchStage = 'source'
    bridge.setReceipt(null)
    clearCoachFill()
    bridge.setLibraryOpen(false)
  }

  const startBlank = (): void => {
    bridge.setSelectedBuiltinSource(null)
    bridge.setSelectedRunSource(null)
    draftRef.current = { name: '', meta: emptyMeta(), sections: emptySections(), provenance: null, legacyText: null }
    draftRevisionRef.current += 1
    draftRevision = draftRevisionRef.current
    workbenchStage = 'interview'
    sourceFields = new Set()
    clearCoachFill()
  }

  const startBuiltinSource = (entry: LibraryEntry): void => {
    const t = bridge.getT()
    const display = displayBuiltinOf(entry, t)
    const whenText = displayPatternsOf(entry.name, t)
    const meta: LibraryMeta = {
      summary: display.summary.trim() === '' ? null : display.summary,
      whenToUse: whenText.trim() === '' ? null : whenText,
    }
    draftRef.current = {
      name: '',
      meta,
      sections: { ...display.sections },
      provenance: t('provenanceBuiltin', { name: display.name }),
      legacyText: null,
    }
    bridge.setSelectedBuiltinSource(entry)
    bridge.setSelectedRunSource(null)
    draftRevisionRef.current += 1
    draftRevision = draftRevisionRef.current
    workbenchStage = 'interview'
    sourceFields = new Set([
      ...META_LABELS.filter(({ key }) => meta[key] !== null).map(({ key }) => key),
      ...SECTION_LABELS.filter(({ key }) => display.sections[key] !== null).map(({ key }) => key),
    ])
    clearCoachFill()
  }

  const applyBuiltinReference = (source: (typeof BUILTIN_PREFERENCES)[number]): void => {
    if (operationLocked() || !confirmDiscard()) return
    activeDraftKeyRef.current = mintUuid()
    releaseCoachIfIdle(true)
    bridge.abortRunRead()
    resetDraftRevision()
    internalMode = 'new'
    modeRef.current = 'new'
    bridge.setExternalMode?.('new')
    bridge.setSegment('mine')
    bridge.setSelectedName(null)
    // Jump straight into interview with prefilled draft instead of stopping at source picker (BUG-768).
    startBuiltinSource(builtinLibraryEntry(source, bridge.getT()('builtinReadOnly')))
    bridge.setSelectedRunLoading(false)
    bridge.setReceipt(null)
    bridge.setPendingDelete(null)
    bridge.setLibraryOpen(false)
  }

  const startRunSource = (run: RunSourceCandidate): void => {
    if (!run.eligible || run.question.kind !== 'ok' || run.question.text.trim() === ''
      || run.deliverable.kind !== 'ok' || run.deliverable.text.trim() === '') return
    draftRef.current = {
      name: '',
      meta: emptyMeta(),
      sections: emptySections(),
      provenance: bridge.getT()('provenanceRun', { name: run.name }),
      legacyText: null,
    }
    bridge.setSelectedRunSource(run)
    bridge.setSelectedBuiltinSource(null)
    draftRevisionRef.current += 1
    draftRevision = draftRevisionRef.current
    workbenchStage = 'interview'
    sourceFields = new Set()
    clearCoachFill()
  }

  const cancel = (): void => {
    if (operationLocked() || !confirmDiscard()) return
    internalMode = 'read'
    modeRef.current = 'read'
    bridge.setExternalMode?.('read')
    draftRef.current = null
    sourceFields = new Set()
    bridge.setPendingDelete(null)
    clearCoachFill()
    bridge.abortRunRead()
    releaseCoachIfIdle()
  }

  const markManual = (field: DraftField): void => {
    if (manualRef.current.has(field)) return
    manualRef.current = new Set(manualRef.current).add(field)
    commit()
  }

  const updateMeta = (key: keyof LibraryMeta, value: string): void => {
    const current = draftRef.current
    if (current === null) return
    if (!manualRef.current.has(key)) manualRef.current = new Set(manualRef.current).add(key)
    draftRevisionRef.current += 1
    draftRevision = draftRevisionRef.current
    const baseMeta = current.meta ?? emptyMeta()
    draftRef.current = { ...current, meta: { ...baseMeta, [key]: value === '' ? null : value } }
    commit()
  }

  const updateSection = (key: keyof LibrarySections, value: string): void => {
    const current = draftRef.current
    if (current === null) return
    if (!manualRef.current.has(key)) manualRef.current = new Set(manualRef.current).add(key)
    draftRevisionRef.current += 1
    draftRevision = draftRevisionRef.current
    draftRef.current = { ...current, sections: { ...current.sections, [key]: value === '' ? null : value } }
    commit()
  }

  const onNameChange = (name: string): void => {
    if (!manualRef.current.has('name')) manualRef.current = new Set(manualRef.current).add('name')
    draftRevisionRef.current += 1
    draftRevision = draftRevisionRef.current
    draftRef.current = draftRef.current === null ? null : { ...draftRef.current, name }
    commit()
  }

  const undoCoach = (): void => {
    const previous = previousRef.current
    if (previous === null) return
    draftRevisionRef.current += 1
    draftRevision = draftRevisionRef.current
    draftRef.current = previous.draft
    manualRef.current = previous.manual
    coachFieldsRef.current = previous.coachFields
    activeRef.current = previous.active
    coachBaseRef.current = previous.base
    previousRef.current = null
    commit()
  }

  const resetForSession = (): void => {
    internalMode = 'read'
    modeRef.current = 'read'
    bridge.setExternalMode?.('read')
    draftRef.current = null
    draftRevision = 0
    draftRevisionRef.current = 0
    turnBaseRevisionRef.current = null
    turnAcceptedRevisionRef.current = null
    lastAssistantSeqRef.current = -1
    sourceFields = new Set()
    workbenchStage = 'interview'
    activeDraftKeyRef.current = null
    manualRef.current = new Set()
    coachFieldsRef.current = new Set()
    activeRef.current = null
    coachBaseRef.current = null
    previousRef.current = null
    commit()
  }

  return {
    getSnapshot: () => snapshot,
    syncExternalMode,
    modeRef,
    draftRef,
    draftRevisionRef,
    turnBaseRevisionRef,
    turnAcceptedRevisionRef,
    lastAssistantSeqRef,
    activeDraftKeyRef,
    manualRef,
    coachFieldsRef,
    activeRef,
    coachBaseRef,
    previousRef,
    setMode,
    setWorkbenchStage,
    setDraft,
    setDraftRevision,
    setActiveDraftKey,
    setManual,
    setCoachFields,
    setSourceFields,
    setActiveField,
    setCoachBase,
    bumpDraftRevision,
    resetDraftRevision,
    dirty: isDirty,
    confirmDiscard,
    operationLocked,
    switchSegment,
    releaseCoachIfIdle,
    beginNew,
    beginEdit,
    selectMine,
    selectBuiltin,
    restartSource,
    applyBuiltinReference,
    startBlank,
    startBuiltinSource,
    startRunSource,
    cancel,
    updateMeta,
    updateSection,
    markManual,
    onNameChange,
    undoCoach,
    resetForSession,
  }
}

/** Snapshot of operation-queue state. */
export interface OperationQueueStateSnapshot {
  readonly phase: OperationPhase
  readonly operationUnknown: boolean
  readonly receipt: Receipt | null
  readonly sending: boolean
  readonly pendingDelete: string | null
}

/** Pure state container backing `useOperationQueueState` and `createMethodLibraryStore`. */
export function createOperationQueueStateController(onChange: () => void) {
  const operationPhaseRef = createMutableCell<OperationPhase>(IDLE_OPERATION_PHASE)
  const pendingOperationRef = createMutableCell<PendingMethodOperation | null>(null)
  const queuedOperationRef = createMutableCell<MethodLibraryOperationRequest | null>(null)
  const queuedOperationTimeoutRef = createMutableCell<ReturnType<typeof setTimeout> | null>(null)
  const operationUnknownRef = createMutableCell(false)
  let receipt: Receipt | null = null
  let sending = false
  let pendingDelete: string | null = null
  let snapshot: OperationQueueStateSnapshot = {
    phase: IDLE_OPERATION_PHASE,
    operationUnknown: false,
    receipt,
    sending,
    pendingDelete,
  }

  const commit = (): void => {
    snapshot = {
      phase: operationPhaseRef.current,
      operationUnknown: operationUnknownRef.current,
      receipt,
      sending,
      pendingDelete,
    }
    onChange()
  }

  const setOperationPhase = (next: OperationPhase): void => {
    operationPhaseRef.current = next
    pendingOperationRef.current = pendingOperationOf(next)
    queuedOperationRef.current = queuedRequestOf(next)
    operationUnknownRef.current = next.phase === 'unknown'
    sending = next.phase === 'queued' || next.phase === 'preparing' || next.phase === 'in-flight'
    commit()
  }

  const setOperationUnknown = (unknown: boolean): void => {
    operationUnknownRef.current = unknown
    if (!unknown && operationPhaseRef.current.phase === 'unknown') {
      setOperationPhase(IDLE_OPERATION_PHASE)
      return
    }
    commit()
  }

  const setReceipt = (next: Receipt | null): void => {
    receipt = next
    commit()
  }

  const setSending = (next: boolean): void => {
    sending = next
    commit()
  }

  const setPendingDelete = (next: string | null): void => {
    pendingDelete = next
    commit()
  }

  return {
    getSnapshot: () => snapshot,
    operationPhaseRef,
    setOperationPhase,
    pendingOperationRef,
    queuedOperationRef,
    queuedOperationTimeoutRef,
    operationUnknownRef,
    setOperationUnknown,
    setReceipt,
    setSending,
    setPendingDelete,
  }
}

/** Bridge connecting `createOperationQueueController` to library/draft/coach state. */
export interface OperationQueueBridge {
  getSessionId: () => SessionId | undefined
  getT: () => TranslateNS<'deepResearchPack'>
  sendCoach: (sessionId: SessionId, text: string, requestId?: string) => Promise<CoachSendResult>
  readLibrary: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<MethodLibraryReadResult>
  getText: () => string | null
  getLoadState: () => LoadState
  setLoadState: (state: LoadState) => void
  setLoadError: (error: string | null) => void
  applyLibraryRead: (result: MethodLibraryReadResult) => string | null
  load: (signal: AbortSignal) => Promise<MethodLibraryReadResult | null>
  getMode: () => Mode
  getDraft: () => Draft | null
  setMode: (mode: Mode) => void
  setDraft: (draft: Draft | null) => void
  setSelectedName: (name: string | null) => void
  getModeRef: () => MutableCell<Mode>
  getDraftRef: () => MutableCell<Draft | null>
  getActiveDraftKeyRef: () => MutableCell<string | null>
  setActiveDraftKey: (key: string | null) => void
  releaseCoachIfIdle: () => void
  getCoachIdRef: () => MutableCell<SessionId | null>
  setCoachId: (id: SessionId | null) => void
  getCoachReadyRef: () => MutableCell<boolean>
  setCoachReady: (ready: boolean) => void
  setCoachVisible: (visible: boolean) => void
  getCoachRetryRef: () => MutableCell<boolean>
  bumpCoachEpoch: () => void
  getPhaseRef: () => MutableCell<OperationPhase>
  commitPhase: (next: OperationPhase) => void
  getPendingOperationRef: () => MutableCell<PendingMethodOperation | null>
  getQueuedOperationRef: () => MutableCell<MethodLibraryOperationRequest | null>
  getQueuedOperationTimeoutRef: () => MutableCell<ReturnType<typeof setTimeout> | null>
  getOperationUnknownRef: () => MutableCell<boolean>
  setReceipt: (receipt: Receipt | null) => void
  setPendingDelete: (name: string | null) => void
  getOnLibraryMutated?: () => ((sessionId: SessionId) => void) | undefined
}

/** Pure controller managing serialized write operations, preflight checks, and settlement. */
export function createOperationQueueController(bridge: OperationQueueBridge) {
  let queueController: AbortController | null = null
  let refreshController: AbortController | null = null
  let preparingToken: symbol | null = null
  let savedDraft: Draft | null = null
  let operationDraft: { readonly operationId: string; readonly draft: Draft | null } | null = null
  let settling: { readonly operation: PendingMethodOperation; readonly kind: OperationOutcome['kind']; readonly promise: Promise<void> } | null = null

  const abortAll = (): void => {
    preparingToken = null
    queueController?.abort()
    refreshController?.abort()
  }

  const abortSession = (): void => {
    preparingToken = null
    queueController?.abort()
  }

  const nextQueueSignal = (): AbortSignal => {
    const controller = new AbortController()
    queueController?.abort()
    queueController = controller
    return controller.signal
  }

  const failOperation = (detail: string): void => {
    bridge.commitPhase(IDLE_OPERATION_PHASE)
    bridge.releaseCoachIfIdle()
    bridge.setReceipt({ ok: false, detail })
  }

  const markOperationUnknown = (operation: PendingMethodOperation): void => {
    if (bridge.getPendingOperationRef().current !== operation) return
    clearTimeout(operation.timeout)
    bridge.commitPhase({ phase: 'unknown', operation })
    bridge.setReceipt({ ok: false, detail: bridge.getT()('operationUnknown') })
  }

  const settleOperation = (operation: PendingMethodOperation, outcome: OperationOutcome): Promise<void> => {
    const pendingRef = bridge.getPendingOperationRef()
    if (pendingRef.current !== operation) return Promise.resolve()
    const inflight = settling
    if (inflight !== null && inflight.operation === operation) {
      if (outcome.kind !== 'tool-result' || inflight.kind === 'tool-result') return inflight.promise
    }
    const promise = (async () => {
      const t = bridge.getT()
      const sessionId = bridge.getSessionId()
      const signal = nextQueueSignal()
      let current: MethodLibraryReadResult
      try {
        current = await bridge.readLibrary(operation.sourceSessionId, LIBRARY_PATH, signal)
      } catch (cause) {
        if (signal.aborted) return
        markOperationUnknown(operation)
        bridge.setLoadError(String(cause))
        return
      }
      if (signal.aborted || pendingRef.current !== operation) return
      if (current.kind === 'error') {
        if (bridge.getSessionId() === operation.sourceSessionId) bridge.applyLibraryRead(current)
        markOperationUnknown(operation)
        return
      }
      const currentText = current.kind === 'ok' ? current.text : null
      if (bridge.getSessionId() === operation.sourceSessionId) bridge.applyLibraryRead(current)
      const reached = methodLibraryMatchesSnapshot(currentText, operation.expected)
      const unchanged = JSON.stringify(methodLibrarySnapshot(currentText)) === JSON.stringify(methodLibrarySnapshot(operation.priorText))
      const metadataMatches = outcome.kind === 'tool-result' && operationMetadataMatches(operation, outcome.result)
      const settlement = methodLibrarySettlement({
        outcome: outcome.kind === 'tool-result' ? (outcome.failed ? 'tool-error' : 'tool-success') : outcome.kind,
        targetReached: reached,
        unchanged,
        metadataMatches,
        callIdObserved: operation.callId !== undefined,
      })
      const settled = transitionOnSettle(bridge.getPhaseRef().current, operation, settlement)
      if (settled.outcome === 'unknown') {
        clearTimeout(operation.timeout)
        bridge.commitPhase(settled.next)
        bridge.setReceipt({
          ok: false,
          detail: (outcome.kind === 'turn-end' || outcome.kind === 'refresh') && reached
            ? t('operationTargetMatchesUnknown')
            : t('operationUnknown'),
        })
        return
      }
      if (settled.outcome === 'verified') {
        clearTimeout(operation.timeout)
        if (bridge.getSessionId() !== operation.sourceSessionId) {
          bridge.commitPhase(IDLE_OPERATION_PHASE)
          bridge.getOnLibraryMutated?.()?.(operation.sourceSessionId)
          return
        }
        bridge.commitPhase(settled.next)
        bridge.getOnLibraryMutated?.()?.(operation.sourceSessionId)
        if (operation.action === 'remove') {
          bridge.setPendingDelete(null)
          bridge.setSelectedName(null)
          bridge.getModeRef().current = 'read'
          bridge.setMode('read')
          bridge.setDraft(null)
          bridge.releaseCoachIfIdle()
          bridge.setReceipt({ ok: true, detail: t('removed', { name: operation.name ?? '' }) })
        } else if (operation.action === 'save' || operation.action === 'save-and-set-default') {
          const prevDraft = operationDraft?.operationId === operation.operationId ? operationDraft.draft : settled.savedDraft
          if (operationDraft?.operationId === operation.operationId) operationDraft = null
          if (shouldPreserveChangedDraft(prevDraft, bridge.getDraftRef().current)) {
            bridge.setReceipt({ ok: true, detail: t('savedDraftChanged', { name: operation.name ?? '' }) })
          } else {
            bridge.getModeRef().current = 'read'
            bridge.setMode('read')
            bridge.setSelectedName(operation.name ?? null)
            bridge.setDraft(null)
            bridge.releaseCoachIfIdle()
            bridge.setReceipt({
              ok: true,
              detail: operation.action === 'save-and-set-default'
                ? t('defaultSet', { name: operation.name ?? '' })
                : t('saved', { name: operation.name ?? '' }),
            })
          }
        } else if (operation.action === 'set-default') {
          bridge.releaseCoachIfIdle()
          bridge.setReceipt({ ok: true, detail: t('defaultSet', { name: operation.name ?? '' }) })
        } else {
          bridge.releaseCoachIfIdle()
          bridge.setReceipt({ ok: true, detail: t('defaultCleared') })
        }
        return
      }
      clearTimeout(operation.timeout)
      if (sessionId !== operation.sourceSessionId && bridge.getSessionId() !== operation.sourceSessionId) {
        bridge.commitPhase(IDLE_OPERATION_PHASE)
        return
      }
      bridge.commitPhase(settled.next)
      bridge.releaseCoachIfIdle()
      bridge.setReceipt({ ok: false, detail: t('noVerifiedChange') })
    })().finally(() => {
      if (settling?.promise === promise) settling = null
    })
    settling = { operation, kind: outcome.kind, promise }
    return promise
  }

  const runOperation = async (input: MethodLibraryOperationRequest, resume = false): Promise<void> => {
    const t = bridge.getT()
    const phaseRef = bridge.getPhaseRef()
    const pendingRef = bridge.getPendingOperationRef()
    const queuedRef = bridge.getQueuedOperationRef()
    const queuedTimeoutRef = bridge.getQueuedOperationTimeoutRef()
    const unknownRef = bridge.getOperationUnknownRef()
    if (
      isOperationLocked(phaseRef.current)
      || pendingRef.current !== null
      || preparingToken !== null
      || unknownRef.current
      || queuedRef.current !== null
    ) {
      bridge.setReceipt({ ok: false, detail: t('operationUnknown') })
      return
    }
    const modeRef = bridge.getModeRef()
    const draftRef = bridge.getDraftRef()
    const activeDraftKeyRef = bridge.getActiveDraftKeyRef()
    const coachIdRef = bridge.getCoachIdRef()
    const coachReadyRef = bridge.getCoachReadyRef()
    const coachRetryRef = bridge.getCoachRetryRef()
    let draftKey = activeDraftKeyRef.current
    if (shouldStartFreshDraftContext({ mode: modeRef.current, draftKey, resume })) {
      draftKey = mintUuid()
      activeDraftKeyRef.current = draftKey
      bridge.setActiveDraftKey(draftKey)
      coachIdRef.current = null
      bridge.setCoachId(null)
      coachReadyRef.current = false
      bridge.setCoachReady(false)
    }
    const activeCoachId = coachIdRef.current
    if (resume && (activeCoachId === null || !coachReadyRef.current)) {
      bridge.commitPhase(IDLE_OPERATION_PHASE)
      bridge.setReceipt({ ok: false, detail: t('operationUnknown') })
      return
    }
    if (activeCoachId === null || !coachReadyRef.current) {
      bridge.commitPhase(transitionOnQueue(phaseRef.current, input))
      if (coachRetryRef.current) {
        coachRetryRef.current = false
        bridge.bumpCoachEpoch()
      }
      bridge.setCoachVisible(true)
      bridge.setReceipt({ ok: true, detail: t('operationSent') })
      queuedTimeoutRef.current = setTimeout(() => {
        if (queuedRef.current !== input) return
        bridge.commitPhase(IDLE_OPERATION_PHASE)
        bridge.setCoachVisible(false)
        bridge.setReceipt({ ok: false, detail: bridge.getT()('editorUnavailable') })
      }, 30000)
      return
    }
    const sessionId = bridge.getSessionId()
    if (sessionId === undefined) {
      failOperation(t('operationUnknown'))
      return
    }
    const preflightMode = modeRef.current
    const preflightDraftKey = activeDraftKeyRef.current
    const isDraftBound = input.action === 'save' || input.action === 'save-and-set-default'
    const abandonDiscardedSave = (): boolean => {
      if (!shouldAbandonDiscardedSave(phaseRef.current, {
        draft: draftRef.current,
        mode: modeRef.current,
        draftKey: activeDraftKeyRef.current,
      })) return false
      preparingToken = null
      bridge.commitPhase(IDLE_OPERATION_PHASE)
      bridge.releaseCoachIfIdle()
      return true
    }
    const prepToken = Symbol('prepare-operation')
    preparingToken = prepToken
    bridge.commitPhase(transitionOnPrepareStart(phaseRef.current, {
      token: prepToken,
      preflightMode,
      preflightDraftKey,
      isDraftBound,
    }))
    try {
      let baseline: string | null
      try {
        const read = await bridge.readLibrary(sessionId, LIBRARY_PATH, nextQueueSignal())
        if (preparingToken !== prepToken) return
        if (abandonDiscardedSave()) return
        if (read.kind === 'error') {
          bridge.applyLibraryRead(read)
          failOperation(t('loadBeforeWrite'))
          return
        }
        baseline = read.kind === 'ok' ? read.text : null
        bridge.applyLibraryRead(read)
      } catch {
        if (preparingToken !== prepToken) return
        failOperation(t('loadBeforeWrite'))
        return
      }
      const targetMatches = input.name === undefined ? [] : foldLibrary(baseline).filter(entry => entry.name === input.name)
      if (targetMatches.length > 1) { failOperation(t('duplicateNames')); return }
      if (input.action === 'save' || input.action === 'save-and-set-default') {
        const currentDraftName = draftRef.current?.currentName
        const renaming = currentDraftName !== undefined && currentDraftName !== input.name
        if (targetMatches.length === 1 && (modeRef.current === 'new' || renaming) && input.confirmOverwrite !== true) {
          failOperation(t('overwriteNotConfirmed'))
          return
        }
      }
      const expected = expectedMethodLibrarySnapshot({
        before: baseline,
        action: input.action,
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.entryText === undefined ? {} : { entryText: input.entryText }),
      })
      if (expected === null) { failOperation(t('operationTargetChanged')); return }
      const operationId = mintUuid()
      const requestId = mintUuid()
      let payloadHash: string | undefined
      try {
        payloadHash = input.entryText === undefined ? undefined : await methodLibraryEntryHash(input.entryText)
      } catch (cause) {
        if (preparingToken !== prepToken) return
        failOperation(t('operationFailed', { detail: String(cause) }))
        return
      }
      if (preparingToken !== prepToken) return
      if (abandonDiscardedSave()) return
      const command = {
        operationId,
        action: input.action,
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(payloadHash === undefined ? {} : { payloadHash }),
      }
      const envelope = `${methodLibraryCommandText(command)}\n${input.instruction}`
      const operation: PendingMethodOperation = {
        ...command,
        sourceSessionId: sessionId,
        requestId,
        turn: null,
        expected,
        priorText: baseline,
        timeout: setTimeout(() => { markOperationUnknown(operation) }, 120000),
      }
      if (isDraftBound) operationDraft = { operationId, draft: savedDraft }
      preparingToken = null
      const nextPhase = transitionOnPreflightDone(
        phaseRef.current,
        prepToken,
        operation,
        isDraftBound ? savedDraft : null,
      )
      bridge.commitPhase(nextPhase)
      if (nextPhase.phase !== 'in-flight' || nextPhase.operation !== operation) {
        clearTimeout(operation.timeout)
        return
      }
      bridge.setReceipt({ ok: true, detail: t('operationSent') })
      let sent: CoachSendResult
      try {
        sent = await bridge.sendCoach(activeCoachId, envelope, requestId)
      } catch (cause) {
        clearTimeout(operation.timeout)
        if (bridge.getPendingOperationRef().current !== operation) return
        bridge.commitPhase(transitionOnSendFailed(phaseRef.current, operation, false))
        failOperation(t('operationFailed', { detail: errorDetailOf(cause) }))
        return
      }
      if (sent.ok) return
      if (sent.uncertain === true) { markOperationUnknown(operation); return }
      clearTimeout(operation.timeout)
      if (bridge.getPendingOperationRef().current !== operation) return
      bridge.commitPhase(transitionOnSendFailed(phaseRef.current, operation, false))
      bridge.releaseCoachIfIdle()
      bridge.setReceipt({ ok: false, detail: t('operationFailed', { detail: sent.detail ?? 'prompt rejected' }) })
    } finally {
      if (preparingToken === prepToken) {
        preparingToken = null
        const nextAfterAbort = transitionOnPrepareAbort(phaseRef.current, prepToken)
        if (nextAfterAbort !== phaseRef.current) bridge.commitPhase(nextAfterAbort)
      }
    }
  }

  const save = async (setDefault: boolean): Promise<void> => {
    const draft = bridge.getDraft()
    if (draft === null) return
    const t = bridge.getT()
    const name = draft.name.trim()
    if (name === '') { bridge.setReceipt({ ok: false, detail: t('nameRequired') }); return }
    if (methodNameIssue(name) !== null) { bridge.setReceipt({ ok: false, detail: t('invalidMethodName') }); return }
    const missing = missingSectionKeys(draft).map(key => t(SECTION_LABEL_KEYS[key]))
    if (missing.length > 0) {
      bridge.setReceipt({ ok: false, detail: t('missingFields', { fields: missing.join(t('listSeparator')) }) })
      return
    }
    const loadState = bridge.getLoadState()
    if (loadState !== 'ok' && loadState !== 'absent') {
      bridge.setReceipt({ ok: false, detail: t('loadBeforeWrite') })
      return
    }
    const mode = bridge.getMode()
    if (mode === 'edit' && draft.currentName !== undefined && draft.currentName !== name) {
      bridge.setReceipt({ ok: false, detail: t('renameInEdit') })
      return
    }
    const existingEntries = foldLibrary(bridge.getText()).filter(entry => entry.name === name)
    if (existingEntries.length > 1) { bridge.setReceipt({ ok: false, detail: t('duplicateNames') }); return }
    if (existingEntries.length === 1 && mode === 'new') {
      const confirmed = typeof window === 'undefined' ? true : window.confirm(t('overwriteConfirm', { name }))
      if (!confirmed) { bridge.setReceipt({ ok: false, detail: t('unsavedDuplicate', { name }) }); return }
    }
    const entryText = [
      renderLibraryEntry({
        name,
        ...(draft.meta === undefined ? {} : { meta: draft.meta }),
        sections: draft.sections,
        provenance: draft.provenance,
      }),
      ...(draft.legacyText !== null && draft.legacyText.trim() !== '' ? [draft.legacyText.trim()] : []),
    ].join('\n')
    savedDraft = draft
    await runOperation({
      action: setDefault ? 'save-and-set-default' : 'save',
      name,
      entryText,
      confirmOverwrite: existingEntries.length === 1 && mode === 'new',
      instruction: saveOperationInstruction({ name, entryText, setDefault, mode }),
    })
  }

  const remove = (entry: LibraryEntry) => runOperation({
    action: 'remove',
    name: entry.name,
    instruction: removeOperationInstruction(entry.name),
  })
  const setDefault = (entry: LibraryEntry) => runOperation({
    action: 'set-default',
    name: entry.name,
    instruction: setDefaultOperationInstruction(entry.name),
  })
  const clearDefault = () => runOperation({
    action: 'clear-default',
    instruction: clearDefaultOperationInstruction(),
  })

  const refresh = (): void => {
    refreshController?.abort()
    const controller = new AbortController()
    refreshController = controller
    bridge.setLoadState('loading')
    void (async () => {
      const result = await bridge.load(controller.signal)
      const operation = bridge.getPendingOperationRef().current
      if (operation !== null && bridge.getOperationUnknownRef().current && result !== null) {
        await settleOperation(operation, { kind: 'refresh' })
      }
    })()
  }

  return { abortAll, abortSession, settleOperation, runOperation, save, remove, setDefault, clearDefault, refresh }
}

/** Configuration injected into `MethodLibraryStore` from React or unit tests. */
export interface MethodLibraryStoreConfig {
  readonly sessionId: SessionId | undefined
  readonly t: TranslateNS<'deepResearchPack'>
  readonly readLibrary: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<MethodLibraryReadResult>
  readonly sendCoach: (sessionId: SessionId, text: string, requestId?: string) => Promise<CoachSendResult>
  readonly listDir: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<readonly { type: string; name: string }[] | null>
  readonly readPreview: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<SourcePreview>
  readonly onLibraryMutated?: ((sessionId: SessionId) => void) | undefined
}

/** Immutable view snapshot emitted by `MethodLibraryStore`. */
export interface MethodLibrarySnapshot {
  readonly text: string | null
  readonly loadState: LoadState
  readonly loadError: string | null
  readonly query: string
  readonly segment: Segment
  readonly selectedName: string | null
  readonly selectedKey: string | null
  readonly entries: readonly LibraryEntry[]
  readonly entryKeys: WeakMap<LibraryEntry, string>
  readonly filtered: readonly LibraryEntry[]
  readonly selected: LibraryEntry | null
  readonly builtin: (typeof BUILTIN_PREFERENCES)[number] | null
  readonly runNames: readonly string[]
  readonly runState: RunListState
  readonly selectedRunSource: RunSourceCandidate | null
  readonly selectedRunLoading: boolean
  readonly selectedBuiltinSource: LibraryEntry | null
  readonly mode: Mode
  readonly workbenchStage: WorkbenchStage
  readonly draft: Draft | null
  readonly draftRevision: number
  readonly activeDraftKey: string | null
  readonly manual: ReadonlySet<DraftField>
  readonly coachFields: ReadonlySet<DraftField>
  readonly sourceFields: ReadonlySet<DraftField>
  readonly activeField: DraftField | null
  readonly coachBase: LibraryEntry | null
  readonly dirty: boolean
  readonly operationPhase: OperationPhase
  readonly operationUnknown: boolean
  readonly pendingOperation: PendingMethodOperation | null
  readonly receipt: Receipt | null
  readonly sending: boolean
  readonly pendingDelete: string | null
  readonly coachId: SessionId | null
  readonly coachReady: boolean
  readonly coachVisible: boolean
  readonly coachEpoch: number
  readonly interviewStarted: boolean
  readonly libraryOpen: boolean
  readonly leftWidth: number
}

/**
 * Create the unified Layer-0 Method Library store.
 * Compatible with React's `useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)`
 * and directly testable in plain Node without jsdom.
 */
export function createMethodLibraryStore(initial: MethodLibraryStoreConfig) {
  let config = initial
  let text: string | null = null
  let loadState: LoadState = 'loading'
  let loadError: string | null = null
  let query = ''
  let segment: Segment = 'mine'
  let selectedName: string | null = null
  let selectedKey: string | null = null
  let entries: readonly LibraryEntry[] = []
  let entryKeys: WeakMap<LibraryEntry, string> = mineEntryKeys(entries)
  let filtered: readonly LibraryEntry[] = []
  let selectedBuiltinSource: LibraryEntry | null = null
  let coachId: SessionId | null = null
  const coachIdRef = createMutableCell<SessionId | null>(null)
  let coachReady = false
  const coachReadyRef = createMutableCell(false)
  let coachVisible = false
  let coachEpoch = 0
  const coachRetryRef = createMutableCell(false)
  const activeTurnRef = createMutableCell<number | null>(null)
  let interviewStarted = false
  let libraryOpen = false
  let leftWidth = 270
  let batching = 0
  let dirtyNotify = false
  const listeners = new Set<() => void>()

  const reconcileSelection = (): void => {
    if (segment !== 'mine') return
    if (entries.length === 0) {
      selectedName = null
      selectedKey = null
      return
    }
    if (selectedName === null) {
      if (draftCtrl.modeRef.current !== 'new') {
        const first = entries[0]
        selectedName = first?.name ?? null
        selectedKey = first ? (entryKeys.get(first) ?? null) : null
      }
      return
    }
    if (!entries.some(entry => entry.name === selectedName)) {
      const first = entries[0]
      selectedName = first?.name ?? null
      selectedKey = first ? (entryKeys.get(first) ?? null) : null
    }
  }

  const computeSnapshot = (): MethodLibrarySnapshot => {
    const selected = pickSelectedEntry({ entries, filtered, segment, query, selectedName, selectedKey, entryKeys })
    const builtin = segment === 'builtin'
      ? BUILTIN_PREFERENCES.find(entry => entry.name === selectedName) ?? null
      : null
    const runSnap = runPicker.getSnapshot()
    const draftSnap = draftCtrl.getSnapshot()
    const queueSnap = queueState.getSnapshot()
    return {
      text,
      loadState,
      loadError,
      query,
      segment,
      selectedName,
      selectedKey,
      entries,
      entryKeys,
      filtered,
      selected,
      builtin,
      runNames: runSnap.runNames,
      runState: runSnap.runState,
      selectedRunSource: runSnap.selectedRunSource,
      selectedRunLoading: runSnap.selectedRunLoading,
      selectedBuiltinSource,
      mode: draftSnap.mode,
      workbenchStage: draftSnap.workbenchStage,
      draft: draftSnap.draft,
      draftRevision: draftSnap.draftRevision,
      activeDraftKey: draftSnap.activeDraftKey,
      manual: draftSnap.manual,
      coachFields: draftSnap.coachFields,
      sourceFields: draftSnap.sourceFields,
      activeField: draftSnap.activeField,
      coachBase: draftSnap.coachBase,
      dirty: draftDirty({
        draft: draftSnap.draft,
        mode: draftSnap.mode,
        selected,
        selectedBuiltinSource,
        selectedRunSource: runSnap.selectedRunSource,
      }),
      operationPhase: queueSnap.phase,
      operationUnknown: queueSnap.operationUnknown,
      pendingOperation: queueState.pendingOperationRef.current,
      receipt: queueSnap.receipt,
      sending: queueSnap.sending,
      pendingDelete: queueSnap.pendingDelete,
      coachId,
      coachReady,
      coachVisible,
      coachEpoch,
      interviewStarted,
      libraryOpen,
      leftWidth,
    }
  }

  let snapshot: MethodLibrarySnapshot | null = null
  const emit = (): void => {
    if (batching > 0) { dirtyNotify = true; return }
    reconcileSelection()
    snapshot = computeSnapshot()
    for (const listener of [...listeners]) listener()
  }

  const batch = <T>(fn: () => T): T => {
    batching += 1
    try {
      return fn()
    } finally {
      batching -= 1
      if (batching === 0 && dirtyNotify) {
        dirtyNotify = false
        emit()
      }
    }
  }

  const setCoachId = (id: SessionId | null): void => {
    coachId = id
    coachIdRef.current = id
    emit()
  }
  const setCoachReady = (ready: boolean): void => {
    coachReady = ready
    coachReadyRef.current = ready
    emit()
  }
  const setCoachVisible = (visible: boolean): void => {
    coachVisible = visible
    emit()
  }
  const setInterviewStarted = (started: boolean): void => {
    if (interviewStarted === started) return
    interviewStarted = started
    emit()
  }
  const setSelectedBuiltinSource = (entry: LibraryEntry | null): void => {
    selectedBuiltinSource = entry
    emit()
  }
  const setLibraryOpen = (open: boolean): void => {
    if (libraryOpen === open) return
    libraryOpen = open
    emit()
  }
  const setLeftWidth = (next: number | ((current: number) => number)): void => {
    const resolved = typeof next === 'function' ? next(leftWidth) : next
    if (leftWidth === resolved) return
    leftWidth = resolved
    emit()
  }
  const setQuery = (next: string): void => {
    if (query === next) return
    query = next
    filtered = filterLibraryEntries(entries, query)
    emit()
  }
  const setSegment = (next: Segment): void => {
    if (segment === next) return
    segment = next
    emit()
  }
  const setSelectedName = (next: string | null): void => {
    selectedName = next
    if (next === null) {
      selectedKey = null
    } else if (selectedKey === null || !selectedKey.startsWith(`${next}\u0000`)) {
      const matched = entries.find(entry => entry.name === next)
      selectedKey = matched ? (entryKeys.get(matched) ?? null) : null
    }
    emit()
  }
  const setSelectedKey = (next: string | null): void => {
    if (selectedKey === next) return
    selectedKey = next
    emit()
  }
  const setLoadState = (next: LoadState): void => {
    loadState = next
    emit()
  }
  const setLoadError = (next: string | null): void => {
    loadError = next
    emit()
  }
  const applyLibraryRead = (result: MethodLibraryReadResult): string | null => {
    if (result.kind === 'absent') {
      text = null
      entries = []
      entryKeys = mineEntryKeys(entries)
      filtered = []
      loadState = 'absent'
      loadError = null
      emit()
      return null
    }
    if (result.kind === 'error') {
      text = null
      entries = []
      entryKeys = mineEntryKeys(entries)
      filtered = []
      loadState = 'error'
      loadError = result.detail
      emit()
      return null
    }
    text = result.text
    entries = foldLibrary(text)
    entryKeys = mineEntryKeys(entries)
    filtered = filterLibraryEntries(entries, query)
    loadState = 'ok'
    loadError = null
    emit()
    return result.text
  }

  const load = async (signal: AbortSignal): Promise<MethodLibraryReadResult | null> => {
    const sessionId = config.sessionId
    if (sessionId === undefined) return null
    try {
      const result = await config.readLibrary(sessionId, LIBRARY_PATH, signal)
      if (signal.aborted) return null
      applyLibraryRead(result)
      return result
    } catch (cause) {
      if (signal.aborted) return null
      const result: MethodLibraryReadResult = { kind: 'error', detail: String(cause) }
      applyLibraryRead(result)
      return result
    }
  }

  const resetLibrary = (): void => {
    text = null
    entries = []
    entryKeys = mineEntryKeys(entries)
    filtered = []
    loadState = 'loading'
    loadError = null
    query = ''
    segment = 'mine'
    selectedName = null
    selectedKey = null
    emit()
  }

  const queueState = createOperationQueueStateController(emit)
  const runPicker = createRunSourcePickerController({
    getSessionId: () => config.sessionId,
    getT: () => config.t,
    listDir: (sessionId, path, signal) => config.listDir(sessionId, path, signal),
    readPreview: (sessionId, path, signal) => config.readPreview(sessionId, path, signal),
    readLibrary: (sessionId, path, signal) => config.readLibrary(sessionId, path, signal),
    onChange: emit,
  })
  const draftCtrl = createDraftController({
    getT: () => config.t,
    getSegment: () => segment,
    getEntries: () => entries,
    getSelected: () => pickSelectedEntry({ entries, filtered, segment, query, selectedName, selectedKey, entryKeys }),
    setSegment,
    setSelectedName,
    getSelectedBuiltinSource: () => selectedBuiltinSource,
    setSelectedBuiltinSource,
    getSelectedRunSource: () => runPicker.getSnapshot().selectedRunSource,
    setSelectedRunSource: runPicker.setSelectedRunSource,
    setSelectedRunLoading: runPicker.setSelectedRunLoading,
    abortRunRead: runPicker.abort,
    setReceipt: queueState.setReceipt,
    setPendingDelete: queueState.setPendingDelete,
    setLibraryOpen,
    getPendingOperation: () => queueState.pendingOperationRef.current,
    getQueuedOperation: () => queueState.queuedOperationRef.current,
    isOperationUnknown: () => queueState.operationUnknownRef.current,
    setCoachId,
    setCoachReady,
    setCoachVisible,
    setActiveTurn: (turn) => { activeTurnRef.current = turn },
    onChange: emit,
  })
  const queueCtrl = createOperationQueueController({
    getSessionId: () => config.sessionId,
    getT: () => config.t,
    sendCoach: (sessionId, body, requestId) => config.sendCoach(sessionId, body, requestId),
    readLibrary: (sessionId, path, signal) => config.readLibrary(sessionId, path, signal),
    getText: () => text,
    getLoadState: () => loadState,
    setLoadState,
    setLoadError,
    applyLibraryRead,
    load,
    getMode: () => draftCtrl.modeRef.current,
    getDraft: () => draftCtrl.draftRef.current,
    setMode: draftCtrl.setMode,
    setDraft: draftCtrl.setDraft,
    setSelectedName,
    getModeRef: () => draftCtrl.modeRef,
    getDraftRef: () => draftCtrl.draftRef,
    getActiveDraftKeyRef: () => draftCtrl.activeDraftKeyRef,
    setActiveDraftKey: draftCtrl.setActiveDraftKey,
    releaseCoachIfIdle: () => { draftCtrl.releaseCoachIfIdle() },
    getCoachIdRef: () => coachIdRef,
    setCoachId,
    getCoachReadyRef: () => coachReadyRef,
    setCoachReady,
    setCoachVisible,
    getCoachRetryRef: () => coachRetryRef,
    bumpCoachEpoch: () => { coachEpoch += 1; emit() },
    getPhaseRef: () => queueState.operationPhaseRef,
    commitPhase: queueState.setOperationPhase,
    getPendingOperationRef: () => queueState.pendingOperationRef,
    getQueuedOperationRef: () => queueState.queuedOperationRef,
    getQueuedOperationTimeoutRef: () => queueState.queuedOperationTimeoutRef,
    getOperationUnknownRef: () => queueState.operationUnknownRef,
    setReceipt: queueState.setReceipt,
    setPendingDelete: queueState.setPendingDelete,
    getOnLibraryMutated: () => config.onLibraryMutated,
  })

  const clearQueuedOperation = (): boolean => {
    const queued = queueState.queuedOperationRef.current !== null
    if (queueState.queuedOperationTimeoutRef.current !== null) {
      clearTimeout(queueState.queuedOperationTimeoutRef.current)
    }
    queueState.queuedOperationTimeoutRef.current = null
    queueState.queuedOperationRef.current = null
    return queued
  }

  const cleanupTimers = (): void => {
    if (queueState.queuedOperationTimeoutRef.current !== null) {
      clearTimeout(queueState.queuedOperationTimeoutRef.current)
      queueState.queuedOperationTimeoutRef.current = null
    }
    if (queueState.pendingOperationRef.current !== null) {
      clearTimeout(queueState.pendingOperationRef.current.timeout)
    }
  }

  const onCoachReady = (id: SessionId): void => {
    batch(() => {
      coachId = id
      coachIdRef.current = id
      coachVisible = true
      coachRetryRef.current = false
      emit()
    })
  }

  const onCoachError = (cause: unknown): void => {
    batch(() => {
      coachRetryRef.current = true
      coachId = null
      coachIdRef.current = null
      coachReady = false
      coachReadyRef.current = false
      interviewStarted = false
      if (queueState.queuedOperationRef.current !== null) {
        if (queueState.queuedOperationTimeoutRef.current !== null) {
          clearTimeout(queueState.queuedOperationTimeoutRef.current)
        }
        queueState.queuedOperationTimeoutRef.current = null
        queueState.setOperationPhase(IDLE_OPERATION_PHASE)
        coachVisible = false
        queueState.setReceipt({ ok: false, detail: config.t('operationFailed', { detail: String(cause) }) })
      }
      emit()
    })
  }

  const onWatchInit = (): void => {
    setCoachReady(false)
  }

  const onWatchReady = (): void => {
    batch(() => {
      coachReady = true
      coachReadyRef.current = true
      const queued = queueState.queuedOperationRef.current
      if (queued !== null) {
        clearQueuedOperation()
        queueState.setOperationPhase(IDLE_OPERATION_PHASE)
        void queueCtrl.runOperation(queued, true)
      }
      emit()
    })
  }

  const onWatchReset = (failureDetail: string | null): void => {
    batch(() => {
      if (queueState.queuedOperationTimeoutRef.current !== null) {
        clearTimeout(queueState.queuedOperationTimeoutRef.current)
      }
      queueState.queuedOperationTimeoutRef.current = null
      const disconnected = transitionOnCoachDisconnect(queueState.operationPhaseRef.current)
      coachRetryRef.current = true
      coachId = null
      coachIdRef.current = null
      coachReady = false
      coachReadyRef.current = false
      interviewStarted = false
      coachVisible = false
      if (disconnected.effect === 'refresh-unknown' && disconnected.operation !== null) {
        clearTimeout(disconnected.operation.timeout)
        queueState.setOperationPhase(disconnected.next)
        queueState.setReceipt({ ok: false, detail: config.t('operationUnknown') })
        void queueCtrl.settleOperation(disconnected.operation, { kind: 'refresh' })
        emit()
        return
      }
      queueState.setOperationPhase(disconnected.next)
      if (failureDetail !== null) {
        queueState.setReceipt({ ok: false, detail: config.t('operationFailed', { detail: failureDetail }) })
      } else if (disconnected.effect === 'fail-queued') {
        queueState.setReceipt({ ok: false, detail: config.t('operationFailed', { detail: 'coach event stream closed' }) })
      }
      emit()
    })
  }

  const onCoachEvent = (event: MethodLibraryCoachEvent): void => {
    const pending = queueState.pendingOperationRef.current
    const { turnState: nextTurn, directive } = reduceCoachStreamEvent(
      {
        activeTurn: activeTurnRef.current,
        turnBaseRevision: draftCtrl.turnBaseRevisionRef.current,
        turnAcceptedRevision: draftCtrl.turnAcceptedRevisionRef.current,
      },
      event,
      pending,
      draftCtrl.draftRevisionRef.current,
    )
    activeTurnRef.current = nextTurn.activeTurn
    draftCtrl.turnBaseRevisionRef.current = nextTurn.turnBaseRevision
    draftCtrl.turnAcceptedRevisionRef.current = nextTurn.turnAcceptedRevision
    if (directive.kind === 'none') return
    if (directive.kind === 'bind-turn') {
      if (pending !== null) pending.turn = directive.turn
      return
    }
    if (directive.kind === 'bind-call') {
      if (pending !== null) pending.callId ??= directive.callId
      return
    }
    if (directive.kind === 'settle-tool') {
      if (pending !== null) {
        void queueCtrl.settleOperation(pending, { kind: 'tool-result', failed: directive.failed, result: directive.result })
      }
      return
    }
    if (directive.kind === 'settle-turn-end') {
      if (pending !== null) void queueCtrl.settleOperation(pending, { kind: 'turn-end' })
      return
    }
    if (draftCtrl.modeRef.current !== 'edit' && draftCtrl.modeRef.current !== 'new') return
    if (directive.turn !== activeTurnRef.current || directive.seq <= draftCtrl.lastAssistantSeqRef.current) return
    if (!coachPatchAppliesToDraft({
      currentRevision: draftCtrl.draftRevisionRef.current,
      baseRevision: draftCtrl.turnBaseRevisionRef.current,
      acceptedRevision: draftCtrl.turnAcceptedRevisionRef.current,
    })) return
    const entry = parseMethodDraft(directive.text)
    const current = draftCtrl.draftRef.current
    if (entry === null || current === null) return
    const merged = mergeCoachDraft(
      {
        name: current.name,
        lockName: draftCtrl.modeRef.current === 'edit',
        meta: current.meta,
        sections: current.sections,
        manual: draftCtrl.manualRef.current,
        base: draftCtrl.coachBaseRef.current,
      },
      entry,
    )
    batch(() => {
      draftCtrl.previousRef.current = {
        draft: current,
        manual: new Set(draftCtrl.manualRef.current),
        coachFields: new Set(draftCtrl.coachFieldsRef.current),
        active: draftCtrl.activeRef.current,
        base: draftCtrl.coachBaseRef.current,
      }
      draftCtrl.setDraft({
        ...current,
        name: merged.name,
        meta: merged.meta,
        sections: merged.sections,
        provenance: draftCtrl.modeRef.current === 'edit' || current.provenance !== null
          ? current.provenance
          : entry.provenance,
        legacyText: current.legacyText,
      })
      draftCtrl.setCoachFields(new Set(merged.coachFields))
      draftCtrl.setActiveField(merged.activeField)
      draftCtrl.setCoachBase(entry)
      draftCtrl.turnAcceptedRevisionRef.current = draftCtrl.bumpDraftRevision()
      draftCtrl.lastAssistantSeqRef.current = directive.seq
    })
  }

  const startInterview = async (id: SessionId): Promise<CoachSendResult> => {
    const snap = getSnapshot()
    const context = coachContextOf({
      text: snap.text,
      draft: snap.draft,
      draftRevision: snap.draftRevision,
      selectedBuiltinSource: snap.selectedBuiltinSource,
      selectedRunSource: snap.selectedRunSource,
    })
    const action = coachStartAction(snap.selectedRunSource, snap.selectedBuiltinSource)
    const result = await config.sendCoach(id, `${context}\n\n${action}`, mintUuid())
    if (result.ok) setInterviewStarted(true)
    return result
  }

  const acknowledgeUnknown = (): void => {
    batch(() => {
      if (queueState.pendingOperationRef.current !== null) {
        clearTimeout(queueState.pendingOperationRef.current.timeout)
      }
      queueState.setOperationPhase(transitionOnAcknowledgeUnknown(queueState.operationPhaseRef.current))
      queueState.setReceipt(null)
      draftCtrl.releaseCoachIfIdle()
    })
  }

  const leaveStatus = (): MethodLibraryLeaveStatus => {
    const snap = getSnapshot()
    return leaveStatusOf(queueState.operationPhaseRef.current, snap.dirty)
  }

  const resetSession = (signal: AbortSignal): void => {
    batch(() => {
      queueCtrl.abortSession()
      runPicker.reset()
      resetLibrary()
      draftCtrl.resetForSession()
      interviewStarted = false
      queueState.setPendingDelete(null)
      queueState.setReceipt(null)
      selectedBuiltinSource = null
      coachId = null
      coachIdRef.current = null
      coachReady = false
      coachReadyRef.current = false
      coachVisible = false
      coachRetryRef.current = false
      activeTurnRef.current = null
      cleanupTimers()
      queueState.setOperationPhase(IDLE_OPERATION_PHASE)
      emit()
    })
    void load(signal)
  }

  const getSnapshot = (): MethodLibrarySnapshot => {
    if (snapshot === null) {
      reconcileSelection()
      snapshot = computeSnapshot()
    }
    return snapshot
  }

  const configure = (next: MethodLibraryStoreConfig): void => {
    config = next
  }

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  const dispose = (): void => {
    cleanupTimers()
    runPicker.abort()
    queueCtrl.abortAll()
    listeners.clear()
  }

  return {
    configure,
    getSnapshot,
    subscribe,
    dispose,
    cleanupTimers,
    resetSession,
    load,
    refresh: queueCtrl.refresh,
    applyLibraryRead,
    setQuery,
    setSegment,
    setSelectedName,
    setSelectedKey,
    setSelectedBuiltinSource,
    setLibraryOpen,
    setLeftWidth,
    setInterviewStarted,
    setWorkbenchStage: draftCtrl.setWorkbenchStage,
    setActiveField: draftCtrl.setActiveField,
    setPendingDelete: queueState.setPendingDelete,
    loadRunNames: runPicker.loadRunNames,
    selectRunSource: runPicker.selectRunSource,
    cancelRunRead: runPicker.cancelRunRead,
    abortRunRead: runPicker.abort,
    switchSegment: draftCtrl.switchSegment,
    beginNew: draftCtrl.beginNew,
    beginEdit: draftCtrl.beginEdit,
    selectMine: draftCtrl.selectMine,
    selectBuiltin: draftCtrl.selectBuiltin,
    restartSource: draftCtrl.restartSource,
    applyBuiltinReference: draftCtrl.applyBuiltinReference,
    startBlank: draftCtrl.startBlank,
    startBuiltinSource: draftCtrl.startBuiltinSource,
    startRunSource: draftCtrl.startRunSource,
    cancel: draftCtrl.cancel,
    updateMeta: draftCtrl.updateMeta,
    updateSection: draftCtrl.updateSection,
    onNameChange: draftCtrl.onNameChange,
    undoCoach: draftCtrl.undoCoach,
    save: queueCtrl.save,
    remove: queueCtrl.remove,
    setDefault: queueCtrl.setDefault,
    clearDefault: queueCtrl.clearDefault,
    runOperation: queueCtrl.runOperation,
    settleOperation: queueCtrl.settleOperation,
    acknowledgeUnknown,
    leaveStatus,
    onCoachReady,
    onCoachError,
    onWatchInit,
    onWatchReady,
    onWatchReset,
    onCoachEvent,
    startInterview,
    hasPendingOperation: () => queueState.pendingOperationRef.current !== null,
  }
}

export type MethodLibraryStore = ReturnType<typeof createMethodLibraryStore>
