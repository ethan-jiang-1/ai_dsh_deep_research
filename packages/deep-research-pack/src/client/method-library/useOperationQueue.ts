// useOperationQueue.ts — 方法库写操作队列：一次只允许一个显式写操作，从发送走到结算或结果未知。
import { methodNameIssue } from '../../lib/method-library/library-fold.ts'
import { errorDetailOf } from '../../lib/shared/error-detail.ts'
import { mintUuid } from '../../lib/shared/uuid.ts'
//
// 从 MethodLibraryView.tsx 拆出（2026-11-03 审计 P4 续拆）。同文件两半，调用顺序是硬约束：
// - `useOperationQueueState`：队列自己的 state/refs，必须在 `useDraftState` **之前**调用——
//   草稿 hook 借用 pending/queued 操作 ref 判忙，并借用 `setReceipt`/`setPendingDelete` 落回执；
// - `useOperationQueue`：八个动作，必须在 `useDraftState` **之后**调用——它们要读草稿的
//   mode/draft/refs 与 `releaseCoachIfIdle`。状态面与行为面分开，只为解开这个方向环。
//
// 八个函数体逐字搬自组件，只把 `props.t` / `props.readLibrary` / `props.sendCoach` 换成 deps
// 同名；setState 顺序、timeout 时序与文案 key 未动。`runOperationRef.current = runOperation`
// 仍由组件在 hook 返回后赋值。coach 事件流 effect、`startInterview`、首问上下文与复位 effect
// 仍留组件（时序敏感）。
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { foldLibrary, renderLibraryEntry, type LibraryEntry } from '../../lib/method-library/library-fold.ts'
import { methodLibraryCommandText } from '../../lib/method-library/method-library-operation.ts'
import { methodLibraryEntryHash } from '../../lib/method-library/method-library-hash.ts'
import type { MethodLibraryReadResult } from '../../lib/method-library/method-library-read.ts'
import {
  expectedMethodLibrarySnapshot, methodLibraryMatchesSnapshot, methodLibrarySettlement,
  methodLibrarySnapshot, shouldStartFreshDraftContext,
} from '../../lib/method-library/method-library-operation-state.ts'
import {
  LIBRARY_PATH, missingSectionKeys, operationMetadataMatches,
  type LoadState, type MethodLibraryOperationRequest, type Mode, type OperationOutcome,
  type PendingMethodOperation, type Receipt,
} from './model.ts'
import type { Draft } from './views.tsx'
import {
  clearDefaultOperationInstruction, removeOperationInstruction, saveOperationInstruction, setDefaultOperationInstruction,
} from './operation-prompts.ts'

/** 四字段标签的字典键（UI 回执按 locale 取词；file-format 标签仍住 library-fold）。 */
const SECTION_LABEL_KEYS = {
  source: 'sectionSource',
  verify: 'sectionVerify',
  report: 'sectionReport',
  limit: 'sectionLimit',
} as const

/** 写操作队列的状态面；`useOperationQueue` 借用同一批 ref/setter（不复制、不重建）。 */
export interface OperationQueueState {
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
  const pendingOperationRef = useRef<PendingMethodOperation | null>(null)
  const queuedOperationRef = useRef<MethodLibraryOperationRequest | null>(null)
  const queuedOperationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [operationUnknown, setOperationUnknown] = useState(false)
  const operationUnknownRef = useRef(false)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [sending, setSending] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  return {
    pendingOperationRef, queuedOperationRef, queuedOperationTimeoutRef,
    operationUnknown, setOperationUnknown, operationUnknownRef,
    receipt, setReceipt, sending, setSending, pendingDelete, setPendingDelete,
  }
}

/** 行为面依赖：队列状态面 + 库读取/草稿/coach 的当前值与动作（组件注入）。 */
export interface OperationQueueDeps {
  readonly sessionId: SessionId | undefined
  readonly t: TranslateNS<'deepResearchPack'>
  readonly sendCoach: (
    sessionId: SessionId,
    text: string,
    requestId?: string,
  ) => Promise<{ readonly ok: boolean; readonly detail?: string; readonly uncertain?: boolean }>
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
  const {
    sessionId, t, sendCoach, readLibrary, text, loadState, setLoadState, setLoadError,
    applyLibraryRead, load, mode, draft, setMode, setDraft, setSelectedName,
    modeRef, draftRef, activeDraftKeyRef, setActiveDraftKey, releaseCoachIfIdle,
    coachIdRef, setCoachId, coachReadyRef, setCoachReady, setCoachVisible,
    coachRetryRef, setCoachEpoch,
    pendingOperationRef, queuedOperationRef, queuedOperationTimeoutRef,
    operationUnknownRef, setOperationUnknown, setReceipt, setSending, setPendingDelete,
    onLibraryMutated,
  } = deps

  const queueControllerRef = useRef<AbortController | null>(null)
  const refreshControllerRef = useRef<AbortController | null>(null)
  const preparingTokenRef = useRef<symbol | null>(null)
  // BUG-931：保存发起时的草稿快照；verified 结算拿它和当前草稿比对，变了就不清草稿。
  const savedDraftRef = useRef<Draft | null>(null)
  const operationDraftRef = useRef<{ readonly operationId: string; readonly draft: Draft | null } | null>(null)
  const settlingRef = useRef<{ readonly operation: PendingMethodOperation; readonly kind: OperationOutcome['kind']; readonly promise: Promise<void> } | null>(null)
  useEffect(() => () => {
    preparingTokenRef.current = null
    queueControllerRef.current?.abort()
    refreshControllerRef.current?.abort()
  }, [])
  useEffect(() => () => {
    preparingTokenRef.current = null
    queueControllerRef.current?.abort()
  }, [sessionId])
  const nextQueueSignal = (): AbortSignal => {
    const controller = new AbortController()
    queueControllerRef.current?.abort()
    queueControllerRef.current = controller
    return controller.signal
  }

  /**
   * 预检/发送失败的统一出口（BUG-397）：写回调 + **释放忙态与教练句柄**。
   * 为什么必须集中：`sending` 可能在「排队等待教练」时已被置 true，此后任何早退分支若只写
   * 回执就 return，按钮会永久禁用（同族出口 = 排队超时、watchCoach 失败、unmount）。
   */
  const failOperation = (detail: string): void => {
    setSending(false)
    releaseCoachIfIdle()
    setReceipt({ ok: false, detail })
  }

  const markOperationUnknown = (operation: PendingMethodOperation): void => {
    if (pendingOperationRef.current !== operation) return
    clearTimeout(operation.timeout)
    operationUnknownRef.current = true
    setOperationUnknown(true)
    setSending(false)
    setReceipt({ ok: false, detail: t('operationUnknown') })
  }

  const settleOperation = (operation: PendingMethodOperation, outcome: OperationOutcome): Promise<void> => {
    if (pendingOperationRef.current !== operation) return Promise.resolve()
    const inflight = settlingRef.current
    if (inflight !== null && inflight.operation === operation) {
      // 同一操作已有回读结算在途：turn-end / refresh 合并等待，绝不中止 tool-result 权威回读（BUG-595）。
      if (outcome.kind !== 'tool-result' || inflight.kind === 'tool-result') {
        return inflight.promise
      }
    }
    const promise = (async () => {
      const signal = nextQueueSignal()
      let current: MethodLibraryReadResult
      try {
        current = await readLibrary(operation.sourceSessionId, LIBRARY_PATH, signal)
      } catch (cause) {
        if (signal.aborted) return
        markOperationUnknown(operation)
        setLoadError(String(cause))
        return
      }
      if (signal.aborted || pendingOperationRef.current !== operation) return
      if (current.kind === 'error') {
        if (sessionId === operation.sourceSessionId) applyLibraryRead(current)
        markOperationUnknown(operation)
        return
      }
      const currentText = current.kind === 'ok' ? current.text : null
      if (sessionId === operation.sourceSessionId) applyLibraryRead(current)
      const reached = methodLibraryMatchesSnapshot(currentText, operation.expected)
      const unchanged = JSON.stringify(methodLibrarySnapshot(currentText)) === JSON.stringify(methodLibrarySnapshot(operation.priorText))
      const metadataMatches = outcome.kind === 'tool-result' && operationMetadataMatches(operation, outcome.result)
      const settlement = methodLibrarySettlement({
        outcome: outcome.kind === 'tool-result' ? outcome.failed ? 'tool-error' : 'tool-success' : outcome.kind,
        targetReached: reached,
        unchanged,
        metadataMatches,
        callIdObserved: operation.callId !== undefined,
      })
      if (settlement === 'unknown') {
        clearTimeout(operation.timeout)
        operationUnknownRef.current = true
        setOperationUnknown(true)
        setSending(false)
        setReceipt({ ok: false, detail: (outcome.kind === 'turn-end' || outcome.kind === 'refresh') && reached
          ? t('operationTargetMatchesUnknown')
          : t('operationUnknown') })
        return
      }
      if (settlement === 'verified') {
        clearTimeout(operation.timeout)
        pendingOperationRef.current = null
        operationUnknownRef.current = false
        onLibraryMutated?.(operation.sourceSessionId)
        if (sessionId !== operation.sourceSessionId) return
        setOperationUnknown(false)
        setSending(false)
        if (operation.action === 'remove') {
          setPendingDelete(null)
          setSelectedName(null)
          modeRef.current = 'read'
          setMode('read')
          setDraft(null)
          releaseCoachIfIdle()
          setReceipt({ ok: true, detail: t('removed', { name: operation.name ?? '' }) })
        } else if (operation.action === 'save' || operation.action === 'save-and-set-default') {
          const savedDraft = operationDraftRef.current?.operationId === operation.operationId
            ? operationDraftRef.current.draft
            : null
          if (operationDraftRef.current?.operationId === operation.operationId) operationDraftRef.current = null
          if (draftRef.current !== null && savedDraft !== null && draftRef.current !== savedDraft) {
            // 保存已落盘，但 pending 期间草稿又被改过（如方法编辑回填）：保留当前草稿，不静默吞掉（BUG-931）。
            setReceipt({ ok: true, detail: t('savedDraftChanged', { name: operation.name ?? '' }) })
          } else {
            modeRef.current = 'read'
            setMode('read')
            setSelectedName(operation.name ?? null)
            setDraft(null)
            releaseCoachIfIdle()
            setReceipt({
              ok: true,
              detail: operation.action === 'save-and-set-default'
                ? t('defaultSet', { name: operation.name ?? '' })
                : t('saved', { name: operation.name ?? '' }),
            })
          }
        } else if (operation.action === 'set-default') {
          releaseCoachIfIdle()
          setReceipt({ ok: true, detail: t('defaultSet', { name: operation.name ?? '' }) })
        } else {
          releaseCoachIfIdle()
          setReceipt({ ok: true, detail: t('defaultCleared') })
        }
        return
      }
      clearTimeout(operation.timeout)
      pendingOperationRef.current = null
      operationUnknownRef.current = false
      if (sessionId !== operation.sourceSessionId) return
      setOperationUnknown(false)
      setSending(false)
      releaseCoachIfIdle()
      setReceipt({ ok: false, detail: t('noVerifiedChange') })
    })().finally(() => {
      if (settlingRef.current?.promise === promise) settlingRef.current = null
    })
    settlingRef.current = { operation, kind: outcome.kind, promise }
    return promise
  }

  const runOperation = async (input: MethodLibraryOperationRequest, resume = false): Promise<void> => {
    if (
      pendingOperationRef.current !== null
      || preparingTokenRef.current !== null
      || operationUnknownRef.current
      || queuedOperationRef.current !== null
    ) {
      setReceipt({ ok: false, detail: t('operationUnknown') })
      return
    }
    let draftKey = activeDraftKeyRef.current
    if (shouldStartFreshDraftContext({ mode: modeRef.current, draftKey, resume })) {
      draftKey = mintUuid()
      activeDraftKeyRef.current = draftKey
      setActiveDraftKey(draftKey)
      coachIdRef.current = null
      setCoachId(null)
      coachReadyRef.current = false
      setCoachReady(false)
    }
    const activeCoachId = coachIdRef.current
    if (resume && (activeCoachId === null || !coachReadyRef.current)) {
      setSending(false)
      setReceipt({ ok: false, detail: t('operationUnknown') })
      return
    }
    if (activeCoachId === null || !coachReadyRef.current) {
      queuedOperationRef.current = input
      if (coachRetryRef.current) {
        coachRetryRef.current = false
        setCoachEpoch(epoch => epoch + 1)
      }
      setCoachVisible(true)
      setSending(true)
      setReceipt({ ok: true, detail: t('operationSent') })
      queuedOperationTimeoutRef.current = setTimeout(() => {
        if (queuedOperationRef.current !== input) return
        queuedOperationRef.current = null
        setSending(false)
        setCoachVisible(false)
        setReceipt({ ok: false, detail: t('editorUnavailable') })
      }, 30000)
      return
    }
    if (sessionId === undefined) {
      failOperation(t('operationUnknown'))
      return
    }
    // BUG-930：预检 await 期间草稿上下文可能被丢弃（selectMine / cancel / switchSegment / beginNew…）。
    // 记下发起预检时的草稿上下文，await 回来后若已丢弃就不再派发旧草稿的写指令。
    const preflightMode = modeRef.current
    const preflightDraftKey = activeDraftKeyRef.current
    const isDraftBound = input.action === 'save' || input.action === 'save-and-set-default'
    const draftDiscarded = (): boolean => isDraftBound
      && (draftRef.current === null || modeRef.current !== preflightMode || activeDraftKeyRef.current !== preflightDraftKey)
    const abandonDiscardedSave = (): boolean => {
      if (!draftDiscarded()) return false
      preparingTokenRef.current = null
      setSending(false)
      releaseCoachIfIdle()
      return true
    }
    const prepToken = Symbol('prepare-operation')
    preparingTokenRef.current = prepToken
    setSending(true)
    try {
      let baseline: string | null
      try {
        const read = await readLibrary(sessionId, LIBRARY_PATH, nextQueueSignal())
        if (preparingTokenRef.current !== prepToken) return
        if (abandonDiscardedSave()) return
        if (read.kind === 'error') {
          applyLibraryRead(read)
          failOperation(t('loadBeforeWrite'))
          return
        }
        baseline = read.kind === 'ok' ? read.text : null
        applyLibraryRead(read)
      } catch {
        if (preparingTokenRef.current !== prepToken) return
        failOperation(t('loadBeforeWrite'))
        return
      }
      const targetMatches = input.name === undefined ? [] : foldLibrary(baseline).filter(entry => entry.name === input.name)
      if (targetMatches.length > 1) {
        failOperation(t('duplicateNames'))
        return
      }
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
      if (expected === null) {
        failOperation(t('operationTargetChanged'))
        return
      }
      const operationId = mintUuid()
      const requestId = mintUuid()
      let payloadHash: string | undefined
      try {
        payloadHash = input.entryText === undefined ? undefined : await methodLibraryEntryHash(input.entryText)
      } catch (cause) {
        if (preparingTokenRef.current !== prepToken) return
        failOperation(t('operationFailed', { detail: String(cause) }))
        return
      }
      if (preparingTokenRef.current !== prepToken) return
      if (abandonDiscardedSave()) return
      const command = {
        operationId,
        action: input.action,
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(payloadHash === undefined ? {} : { payloadHash }),
      }
      const marker = methodLibraryCommandText(command)
      const envelope = `${marker}\n${input.instruction}`
      const operation = {
        ...command,
        sourceSessionId: sessionId,
        requestId,
        turn: null,
        expected,
        priorText: baseline,
        timeout: setTimeout(() => { markOperationUnknown(operation) }, 120000),
      } satisfies PendingMethodOperation
      if (isDraftBound) operationDraftRef.current = { operationId, draft: savedDraftRef.current }
      preparingTokenRef.current = null
      pendingOperationRef.current = operation
      operationUnknownRef.current = false
      setOperationUnknown(false)
      setSending(true)
      setReceipt({ ok: true, detail: t('operationSent') })
      let sent: { readonly ok: boolean; readonly detail?: string; readonly uncertain?: boolean }
      try {
        sent = await sendCoach(activeCoachId, envelope, requestId)
      } catch (cause) {
        // 发送抛错 = 没有拿到任何投递回执：按「发送失败」收尾（释放 pending/timeout/sending），
        // 不冒充成功也不冒充未知（uncertain 由传输层显式表达——BUG-397）。
        clearTimeout(operation.timeout)
        if (pendingOperationRef.current !== operation) return
        pendingOperationRef.current = null
        operationUnknownRef.current = false
        failOperation(t('operationFailed', { detail: errorDetailOf(cause) }))
        return
      }
      if (sent.ok) return
      if (sent.uncertain === true) {
        markOperationUnknown(operation)
        return
      }
      clearTimeout(operation.timeout)
      if (pendingOperationRef.current !== operation) return
      pendingOperationRef.current = null
      setSending(false)
      releaseCoachIfIdle()
      setReceipt({ ok: false, detail: t('operationFailed', { detail: sent.detail ?? 'prompt rejected' }) })
    } finally {
      if (preparingTokenRef.current === prepToken) preparingTokenRef.current = null
    }
  }

  const save = async (setDefault: boolean): Promise<void> => {
    if (draft === null) return
    const name = draft.name.trim()
    if (name === '') {
      setReceipt({ ok: false, detail: t('nameRequired') })
      return
    }
    if (methodNameIssue(name) !== null) {
      setReceipt({ ok: false, detail: t('invalidMethodName') })
      return
    }
    const missing = missingSectionKeys(draft).map(key => t(SECTION_LABEL_KEYS[key]))
    if (missing.length > 0) {
      setReceipt({ ok: false, detail: t('missingFields', { fields: missing.join(t('listSeparator')) }) })
      return
    }
    if (loadState !== 'ok' && loadState !== 'absent') {
      setReceipt({ ok: false, detail: t('loadBeforeWrite') })
      return
    }
    if (mode === 'edit' && draft.currentName !== undefined && draft.currentName !== name) {
      setReceipt({ ok: false, detail: t('renameInEdit') })
      return
    }
    const existingEntries = foldLibrary(text).filter(entry => entry.name === name)
    if (existingEntries.length > 1) {
      setReceipt({ ok: false, detail: t('duplicateNames') })
      return
    }
    if (existingEntries.length === 1 && mode === 'new') {
      const confirmed = typeof window === 'undefined' ? true : window.confirm(t('overwriteConfirm', { name }))
      if (!confirmed) { setReceipt({ ok: false, detail: t('unsavedDuplicate', { name }) }); return }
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
    const saveAction = setDefault ? 'save-and-set-default' : 'save'
    savedDraftRef.current = draft
    await runOperation({ action: saveAction, name, entryText, confirmOverwrite: existingEntries.length === 1 && mode === 'new', instruction: saveOperationInstruction({ name, entryText, setDefault, mode }) })
  }

  const remove = (entry: LibraryEntry) => runOperation({ action: 'remove', name: entry.name, instruction: removeOperationInstruction(entry.name) })
  const setDefault = (entry: LibraryEntry) => runOperation({ action: 'set-default', name: entry.name, instruction: setDefaultOperationInstruction(entry.name) })
  const clearDefault = () => runOperation({ action: 'clear-default', instruction: clearDefaultOperationInstruction() })

  const refresh = (): void => {
    refreshControllerRef.current?.abort()
    const controller = new AbortController()
    refreshControllerRef.current = controller
    setLoadState('loading')
    void (async () => {
      const result = await load(controller.signal)
      const operation = pendingOperationRef.current
      if (operation !== null && operationUnknownRef.current && result !== null) await settleOperation(operation, { kind: 'refresh' })
    })()
  }

  return { settleOperation, runOperation, save, remove, setDefault, clearDefault, refresh }
}
