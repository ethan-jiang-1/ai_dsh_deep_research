// useDraftState.ts — 方法库工作台的草稿与导航状态（工作台「当前草稿」这一面）。
//
// 从 MethodLibraryView.tsx 拆出（2026-11-03 审计 P4 第六刀）。只负责：模式/工作台阶段、
// 草稿与修订号、活动草稿 key、手改/对话/来源三个字段标记、当前聚焦字段、对话回填基线，
// 以及围绕这些状态的新建/编辑/选中/换来源/取消/改字段/撤销对话回填。
// 方法编辑会话、写操作（settle/run/save/remove/…）与回执/发送态仍归组件：这里只通过 deps
// 借用它们的 ref/setter（`operationLocked`/`releaseCoachIfIdle` 必须看见 pending/queued 操作
// 与会话句柄）。函数体逐字搬自组件，只把 `props.*` 换成 deps。
import { useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { META_LABELS, SECTION_LABELS, type LibraryEntry, type LibraryMeta, type LibrarySections } from '../../lib/method-library/library-fold.ts'
import { BUILTIN_PREFERENCES } from '../../lib/shared/config-tables.ts'
import { mintUuid } from '../../lib/shared/uuid.ts'
import { displayBuiltinOf, displayPatternsOf } from '../contract/builtin-display.ts'
import type { DraftField } from '../../lib/method-library/method-draft.ts'
import {
  builtinLibraryEntry, draftDirty, draftOf, emptyMeta, emptySections,
  type MethodLibraryOperationRequest, type Mode, type PendingMethodOperation,
  type Receipt, type Segment,
} from './model.ts'
import type { Draft, RunSourceCandidate, WorkbenchStage } from './views.tsx'

/** 依赖面：库读取/来源选择的当前值与 setter、回执/抽屉 setter、方法编辑会话与写操作的 ref/setter。 */
export interface DraftStateDeps {
  /** 与 `SourceSelectionView` 同一座位：只接受本包字典的 key（`props.t` 原样传入）。 */
  readonly t: TranslateNS<'deepResearchPack'>
  /** 库读取面（useLibraryData）的当前值：切换分段要读条目，dirty 要对照当前选中。 */
  readonly segment: Segment
  readonly entries: readonly LibraryEntry[]
  readonly selected: LibraryEntry | null
  readonly setSegment: (next: Segment) => void
  readonly setSelectedName: (name: string | null) => void
  /** 内置参考的选择留组件状态；run 来源归 useRunSourcePicker（只读值 + setter 都从这里过）。 */
  readonly selectedBuiltinSource: LibraryEntry | null
  readonly setSelectedBuiltinSource: (entry: LibraryEntry | null) => void
  readonly selectedRunSource: RunSourceCandidate | null
  readonly setSelectedRunSource: (run: RunSourceCandidate | null) => void
  readonly setSelectedRunLoading: (loading: boolean) => void
  readonly abortRunRead: () => void
  /** 回执、删除二次确认与窄屏抽屉（组件状态，本 hook 只写不读）。 */
  readonly setReceipt: (receipt: Receipt | null) => void
  readonly setPendingDelete: (name: string | null) => void
  readonly setLibraryOpen: (open: boolean) => void
  /** 可选外部受控 mode（供父级提前传入 useLibraryData.preserveEmptySelection；BUG-481）。 */
  readonly mode?: Mode
  readonly setMode?: (next: Mode) => void
  /** 方法编辑会话与写操作的生命周期仍归组件：这里只借用 ref/setter（时序与内联版一致）。 */
  readonly pendingOperationRef: MutableRefObject<PendingMethodOperation | null>
  readonly queuedOperationRef: MutableRefObject<MethodLibraryOperationRequest | null>
  readonly operationUnknownRef?: MutableRefObject<boolean>
  readonly coachIdRef: MutableRefObject<SessionId | null>
  readonly setCoachId: (id: SessionId | null) => void
  readonly coachReadyRef: MutableRefObject<boolean>
  readonly setCoachReady: (ready: boolean) => void
  readonly setCoachVisible: (visible: boolean) => void
  readonly activeTurnRef: MutableRefObject<number | null>
}

export function useDraftState(deps: DraftStateDeps) {
  const {
    t, segment, entries, selected, setSegment, setSelectedName,
    selectedBuiltinSource, setSelectedBuiltinSource, selectedRunSource, setSelectedRunSource, setSelectedRunLoading,
    abortRunRead, setReceipt, setPendingDelete, setLibraryOpen,
    pendingOperationRef, queuedOperationRef, operationUnknownRef, coachIdRef, setCoachId, coachReadyRef, setCoachReady,
    setCoachVisible, activeTurnRef,
  } = deps
  const [internalMode, setInternalMode] = useState<Mode>('read')
  const mode = deps.mode ?? internalMode
  const setModeState = deps.setMode ?? setInternalMode
  const modeRef = useRef<Mode>(mode)
  const [workbenchStage, setWorkbenchStageState] = useState<WorkbenchStage>('interview')
  const workbenchStageRef = useRef<WorkbenchStage>(workbenchStage)
  const setMode = (next: Mode): void => {
    modeRef.current = next
    setModeState(next)
  }
  const setWorkbenchStage = (next: WorkbenchStage): void => {
    workbenchStageRef.current = next
    setWorkbenchStageState(next)
  }
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draftRevision, setDraftRevision] = useState(0)
  const draftRevisionRef = useRef(0)
  const turnBaseRevisionRef = useRef<number | null>(null)
  const turnAcceptedRevisionRef = useRef<number | null>(null)
  const lastAssistantSeqRef = useRef(-1)
  const [activeDraftKey, setActiveDraftKey] = useState<string | null>(null)
  const activeDraftKeyRef = useRef<string | null>(null)
  const [manual, setManual] = useState<ReadonlySet<DraftField>>(() => new Set())
  const [coachFields, setCoachFields] = useState<ReadonlySet<DraftField>>(() => new Set())
  const [sourceFields, setSourceFields] = useState<ReadonlySet<DraftField>>(() => new Set())
  const [activeField, setActiveField] = useState<DraftField | null>(null)
  const [coachBase, setCoachBase] = useState<LibraryEntry | null>(null)
  const previousRef = useRef<{
    draft: Draft
    manual: ReadonlySet<DraftField>
    coachFields: ReadonlySet<DraftField>
    active: DraftField | null
    base: LibraryEntry | null
  } | null>(null)
  const draftRef = useRef<Draft | null>(null)
  const manualRef = useRef<ReadonlySet<DraftField>>(manual)
  const coachFieldsRef = useRef<ReadonlySet<DraftField>>(coachFields)
  const activeRef = useRef<DraftField | null>(activeField)
  const coachBaseRef = useRef<LibraryEntry | null>(coachBase)
  draftRef.current = draft
  manualRef.current = manual
  coachFieldsRef.current = coachFields
  activeRef.current = activeField
  coachBaseRef.current = coachBase
  modeRef.current = mode
  workbenchStageRef.current = workbenchStage

  const bumpDraftRevision = (): number => {
    const next = draftRevisionRef.current + 1
    draftRevisionRef.current = next
    setDraftRevision(next)
    return next
  }

  const resetDraftRevision = (): void => {
    draftRevisionRef.current = 0
    setDraftRevision(0)
    turnBaseRevisionRef.current = null
    turnAcceptedRevisionRef.current = null
    lastAssistantSeqRef.current = -1
  }

  const dirty = draftDirty({ draft, mode, selected, selectedBuiltinSource, selectedRunSource })
  const confirmDiscard = (): boolean => {
    if (!dirty) return true
    return typeof window === 'undefined' ? true : window.confirm(t('discardUnsaved'))
  }

  const operationLocked = (): boolean => {
    if (pendingOperationRef.current === null && queuedOperationRef.current === null) return false
    setReceipt({ ok: false, detail: t(operationUnknownRef?.current === true ? 'operationUnknown' : 'operationInProgress') })
    return true
  }

  const switchSegment = (next: Segment): void => {
    if (segment === next || operationLocked()) return
    if (!confirmDiscard()) return
    setSegment(next)
    setSelectedName(next === 'mine' ? entries[0]?.name ?? null : BUILTIN_PREFERENCES[0]?.name ?? null)
    setMode('read')
    setDraft(null)
    setSelectedBuiltinSource(null)
    setSelectedRunSource(null)
    setPendingDelete(null)
    clearCoachFill()
    releaseCoachIfIdle()
  }

  const releaseCoachIfIdle = (force = false): void => {
    setCoachVisible(false)
    if (pendingOperationRef.current !== null) return
    // edit/new 非 source 阶段 MethodCoachPanel 保持挂载且不重跑 ensureCoach：失败重试不能清空其句柄（BUG-596）。
    if (!force && modeRef.current !== 'read' && workbenchStageRef.current !== 'source') return
    coachIdRef.current = null
    setCoachId(null)
    coachReadyRef.current = false
    setCoachReady(false)
    activeTurnRef.current = null
  }

  const beginNew = (): void => {
    if (operationLocked() || !confirmDiscard()) return
    releaseCoachIfIdle(true)
    resetDraftRevision()
    setSegment('mine')
    setSelectedName(null)
    const draftKey = mintUuid()
    activeDraftKeyRef.current = draftKey
    setActiveDraftKey(draftKey)
    setDraft({ name: '', meta: emptyMeta(), sections: emptySections(), provenance: null, legacyText: null })
    setSourceFields(new Set())
    setMode('new')
    setWorkbenchStage('source')
    setSelectedBuiltinSource(null)
    setSelectedRunSource(null)
    setSelectedRunLoading(false)
    setReceipt(null)
    setPendingDelete(null)
    clearCoachFill()
    setLibraryOpen(false)
  }

  const beginEdit = (entry: LibraryEntry): void => {
    if (operationLocked() || !confirmDiscard()) return
    releaseCoachIfIdle(true)
    resetDraftRevision()
    setSegment('mine')
    setSelectedName(entry.name)
    const draftKey = mintUuid()
    activeDraftKeyRef.current = draftKey
    setActiveDraftKey(draftKey)
    setDraft(draftOf(entry))
    setSelectedBuiltinSource(null)
    setSelectedRunSource(null)
    setMode('edit')
    setWorkbenchStage('interview')
    setSourceFields(new Set([
      ...META_LABELS.filter(({ key }) => (entry.meta?.[key] ?? null) !== null).map(({ key }) => key),
      ...SECTION_LABELS.filter(({ key }) => entry.sections[key] !== null).map(({ key }) => key),
    ]))
    setReceipt(null)
    setPendingDelete(null)
    clearCoachFill()
    setLibraryOpen(false)
  }

  const selectMine = (entry: LibraryEntry): boolean => {
    if (operationLocked() || !confirmDiscard()) return false
    setSegment('mine')
    setSelectedName(entry.name)
    setMode('read')
    setDraft(null)
    setReceipt(null)
    setPendingDelete(null)
    clearCoachFill()
    releaseCoachIfIdle()
    setLibraryOpen(false)
    return true
  }

  const selectBuiltin = (name: string): void => {
    if (operationLocked() || !confirmDiscard()) return
    setSegment('builtin')
    setSelectedName(name)
    setMode('read')
    setDraft(null)
    setReceipt(null)
    setPendingDelete(null)
    releaseCoachIfIdle()
    setLibraryOpen(false)
  }

  const restartSource = (): void => {
    if (operationLocked() || !confirmDiscard()) return
    abortRunRead()
    resetDraftRevision()
    const draftKey = mintUuid()
    activeDraftKeyRef.current = draftKey
    setActiveDraftKey(draftKey)
    releaseCoachIfIdle(true)
    setMode('new')
    setDraft({ name: '', meta: emptyMeta(), sections: emptySections(), provenance: null, legacyText: null })
    setSourceFields(new Set())
    setSelectedBuiltinSource(null)
    setSelectedRunSource(null)
    setWorkbenchStage('source')
    setReceipt(null)
    clearCoachFill()
    setLibraryOpen(false)
  }

  const applyBuiltinReference = (source: (typeof BUILTIN_PREFERENCES)[number]): void => {
    if (operationLocked() || !confirmDiscard()) return
    const draftKey = mintUuid()
    activeDraftKeyRef.current = draftKey
    setActiveDraftKey(draftKey)
    releaseCoachIfIdle(true)
    abortRunRead()
    resetDraftRevision()
    setSegment('mine')
    setSelectedName(null)
    setMode('new')
    // BUG-768：内置方法预览的「以此为基础开始」直接进入访谈并预填，不再落到 source 选择页让用户点第二次。
    startBuiltinSource(builtinLibraryEntry(source, t('builtinReadOnly')))
    setSelectedRunLoading(false)
    setReceipt(null)
    setPendingDelete(null)
    clearCoachFill()
    setLibraryOpen(false)
  }

  const startBlank = (): void => {
    setSelectedBuiltinSource(null)
    setSelectedRunSource(null)
    setDraft({ name: '', meta: emptyMeta(), sections: emptySections(), provenance: null, legacyText: null })
    bumpDraftRevision()
    setWorkbenchStage('interview')
    setSourceFields(new Set())
    clearCoachFill()
  }

  const startBuiltinSource = (entry: LibraryEntry): void => {
    // 预填 = 显示副本（英文界面下草稿即英文；保存的是新用户条目，不是内置条目）。
    // 选择留 canonical `entry`：它要喂 coach 上下文/动作句（模型面保持 canonical，BUG-069）。
    const display = displayBuiltinOf(entry, t)
    const whenText = displayPatternsOf(entry.name, t)
    const meta: LibraryMeta = {
      summary: display.summary.trim() === '' ? null : display.summary,
      whenToUse: whenText.trim() === '' ? null : whenText,
    }
    setDraft({
      name: '',
      meta,
      sections: { ...display.sections },
      provenance: t('provenanceBuiltin', { name: display.name }),
      legacyText: null,
    })
    setSelectedBuiltinSource(entry)
    setSelectedRunSource(null)
    bumpDraftRevision()
    setWorkbenchStage('interview')
    clearCoachFill()
    setSourceFields(new Set([
      ...META_LABELS.filter(({ key }) => meta[key] !== null).map(({ key }) => key),
      ...SECTION_LABELS.filter(({ key }) => display.sections[key] !== null).map(({ key }) => key),
    ]))
  }

  const startRunSource = (run: RunSourceCandidate): void => {
    if (!run.eligible || run.question.kind !== 'ok' || run.question.text.trim() === ''
      || run.deliverable.kind !== 'ok' || run.deliverable.text.trim() === '') return
    setDraft({ name: '', meta: emptyMeta(), sections: emptySections(), provenance: t('provenanceRun', { name: run.name }), legacyText: null })
    setSelectedRunSource(run)
    setSelectedBuiltinSource(null)
    bumpDraftRevision()
    setWorkbenchStage('interview')
    clearCoachFill()
    setSourceFields(new Set())
  }

  const cancel = (): void => {
    if (operationLocked() || !confirmDiscard()) return
    setMode('read')
    setDraft(null)
    setSourceFields(new Set())
    setPendingDelete(null)
    clearCoachFill()
    abortRunRead()
    releaseCoachIfIdle()
  }

  const updateMeta = (key: keyof LibraryMeta, value: string): void => {
    if (draft === null) return
    markManual(key)
    bumpDraftRevision()
    const baseMeta = draft.meta ?? emptyMeta()
    setDraft({ ...draft, meta: { ...baseMeta, [key]: value === '' ? null : value } })
  }

  const updateSection = (key: keyof LibrarySections, value: string): void => {
    if (draft === null) return
    markManual(key)
    bumpDraftRevision()
    setDraft({ ...draft, sections: { ...draft.sections, [key]: value === '' ? null : value } })
  }

  const markManual = (field: DraftField): void => {
    setManual(current => current.has(field) ? current : new Set(current).add(field))
  }

  const onNameChange = (name: string): void => {
    markManual('name')
    bumpDraftRevision()
    setDraft(current => current === null ? null : { ...current, name })
  }

  const undoCoach = (): void => {
    const previous = previousRef.current
    if (previous === null) return
    bumpDraftRevision()
    setDraft(previous.draft)
    setManual(previous.manual)
    setCoachFields(previous.coachFields)
    setActiveField(previous.active)
    setCoachBase(previous.base)
    previousRef.current = null
  }

  const clearCoachFill = (): void => {
    setManual(new Set())
    setCoachFields(new Set())
    setActiveField(null)
    setCoachBase(null)
    previousRef.current = null
  }

  return {
    mode, setMode, modeRef,
    workbenchStage, setWorkbenchStage,
    draft, setDraft, draftRef,
    draftRevision, setDraftRevision, draftRevisionRef,
    turnBaseRevisionRef, turnAcceptedRevisionRef, lastAssistantSeqRef,
    activeDraftKey, setActiveDraftKey, activeDraftKeyRef,
    manual, setManual, manualRef,
    coachFields, setCoachFields, coachFieldsRef,
    sourceFields, setSourceFields,
    activeField, setActiveField, activeRef,
    coachBase, setCoachBase, coachBaseRef,
    previousRef,
    bumpDraftRevision, resetDraftRevision, dirty, confirmDiscard, operationLocked,
    switchSegment, releaseCoachIfIdle, beginNew, beginEdit, selectMine, selectBuiltin,
    restartSource, applyBuiltinReference, startBlank, startBuiltinSource, startRunSource,
    cancel, updateMeta, updateSection, markManual, onNameChange, undoCoach,
  }
}
