// method-library-hooks.spec.ts — 方法库三大 Hook（useLibraryData / useDraftState / useOperationQueue）直接行为回归。
//
//   - useLibraryData：loading → ok/absent/error/throw、abort 防串写、preserveEmptySelection（BUG-481）、缺条目自动回退与 reset；
import { afterEach, onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useRef, useState } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Context } from '../../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { en, zh } from '../../../../packages/deep-research-pack/src/public-api.ts'
import { BUILTIN_PREFERENCES } from '../../../../packages/deep-research-pack/src/lib/shared/config-tables.ts'
import type { LibraryEntry } from '../../../../packages/deep-research-pack/src/public-api.ts'
import type { MethodLibraryReadResult } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-read.ts'
import { useLibraryData } from '../../../../packages/deep-research-pack/src/client/method-library/useLibraryData.ts'
import { useDraftState } from '../../../../packages/deep-research-pack/src/client/method-library/useDraftState.ts'
import {
  useOperationQueue,
  useOperationQueueState,
  type OperationQueueState,
} from '../../../../packages/deep-research-pack/src/client/method-library/useOperationQueue.ts'
import {
  builtinLibraryEntry,
  type LoadState,
  type MethodLibraryOperationRequest,
  type Mode,
  type PendingMethodOperation,
  type Receipt,
  type Segment,
} from '../../../../packages/deep-research-pack/src/client/method-library/model.ts'
import type { Draft, RunSourceCandidate } from '../../../../packages/deep-research-pack/src/client/method-library/views.tsx'
import { flushUi, loadRtl } from '../../client-dom-helpers.ts'
const { render, cleanup, act } = await loadRtl()
const S1 = SessionId('s1')
const S_Q = SessionId('s-q')
function makeDshTranslator(lang = 'zh') {
  const ctx = new Context()
  const runtime = new LocaleRuntime(ctx)
  runtime.register('deepResearchPack', { zh, en })
  runtime.setLocale(lang)
  return { t: runtime.bind('deepResearchPack'), dispose: () => ctx.fiber.dispose() }
}
const { t: tZh } = makeDshTranslator('zh')
const { t: tEn } = makeDshTranslator('en')
afterEach(() => {
  cleanup()
})
const LIB_TWO = [
  '## Alpha（2026-11-23，用户）',
  '- 找来源: a',
  '- 怎么核实: b',
  '- 报告怎么写: c',
  '- 不承诺: d',
  '',
  '## Beta（2026-11-23，用户）',
  '- 找来源: x',
  '- 怎么核实: y',
  '- 报告怎么写: z',
  '- 不承诺: w',
].join('\n')
test('useLibraryData：loading → ok/absent/error/throw、abort 防串写、preserveEmptySelection 与 reset', async () => {
  let apiState: ReturnType<typeof useLibraryData> | null = null
  const getApi = (): ReturnType<typeof useLibraryData> => {
    assert.ok(apiState !== null)
    return apiState
  }
  let nextResult: MethodLibraryReadResult | Error = { kind: 'ok', text: LIB_TWO }
  let pendingRead: ((signal: AbortSignal) => Promise<MethodLibraryReadResult>) | null = null
  function Harness({
    sessionId = S1,
    preserveEmptySelection = false,
    onApi,
  }: {
    readonly sessionId?: SessionId
    readonly preserveEmptySelection?: boolean
    readonly onApi: (next: ReturnType<typeof useLibraryData>) => void
  }) {
    const current = useLibraryData({
      sessionId,
      preserveEmptySelection,
      readLibrary: async (_sid, _path, signal) => {
        if (pendingRead !== null) {
          const d = pendingRead
          pendingRead = null
          return await d(signal)
        }
        if (nextResult instanceof Error) throw nextResult
        return nextResult
      },
    })
    onApi(current)
    return createElement('div', null, `${current.loadState}:${current.selectedName ?? ''}:${current.entries.length}`)
  }
  const onApi = (next: ReturnType<typeof useLibraryData>): void => { apiState = next }
  const utils = render(createElement(Harness, { sessionId: S1, preserveEmptySelection: false, onApi }))
  assert.equal(getApi().loadState, 'loading')
  await act(async () => { await getApi().load(new AbortController().signal) })
  await flushUi(act)
  assert.equal(getApi().loadState, 'ok')
  assert.equal(getApi().entries.length, 2)
  assert.equal(getApi().selectedName, 'Alpha')
  nextResult = { kind: 'absent' }
  await act(async () => { await getApi().load(new AbortController().signal) })
  assert.equal(getApi().loadState, 'absent')
  assert.equal(getApi().selectedName, null)
  nextResult = { kind: 'error', detail: 'disk io fail' }
  await act(async () => { await getApi().load(new AbortController().signal) })
  assert.equal(getApi().loadState, 'error')
  assert.equal(getApi().loadError, 'disk io fail')
  nextResult = new Error('unexpected boom')
  await act(async () => { await getApi().load(new AbortController().signal) })
  assert.equal(getApi().loadState, 'error')
  assert.match(getApi().loadError ?? '', /unexpected boom/)
  nextResult = { kind: 'ok', text: LIB_TWO }
  await act(async () => { await getApi().load(new AbortController().signal) })
  const slowBox: { resolve: ((value: MethodLibraryReadResult) => void) | null } = { resolve: null }
  pendingRead = () => new Promise<MethodLibraryReadResult>((resolve) => { slowBox.resolve = resolve })
  const slowAbort = new AbortController()
  const slowPromise = getApi().load(slowAbort.signal)
  slowAbort.abort()
  assert.ok(slowBox.resolve !== null)
  slowBox.resolve({ kind: 'error', detail: 'late error' })
  assert.equal(await slowPromise, null)
  assert.equal(getApi().loadState, 'ok')
  utils.rerender(createElement(Harness, { sessionId: S1, preserveEmptySelection: true, onApi }))
  act(() => { getApi().setSelectedName(null) })
  await flushUi(act)
  assert.equal(getApi().selectedName, null)
  const firstBuiltin = BUILTIN_PREFERENCES[0]
  assert.ok(firstBuiltin !== undefined)
  act(() => {
    getApi().setSegment('builtin')
    getApi().setSelectedName(firstBuiltin.name)
  })
  assert.equal(getApi().builtin?.name, firstBuiltin.name)
  act(() => { getApi().reset() })
  assert.equal(getApi().loadState, 'loading')
  assert.equal(getApi().segment, 'mine')
  assert.equal(getApi().selectedName, null)
})
test('useDraftState：新建/编辑/锁定阻断/dirty 确认/DSH en 内置预填/ineligible run 拒入/撤销回填与取消清理', async () => {
  let apiState: ReturnType<typeof useDraftState> | null = null
  const getApi = (): ReturnType<typeof useDraftState> => {
    assert.ok(apiState !== null)
    return apiState
  }
  const receipts: Array<Receipt | null> = []
  let abortedRuns = 0
  const coachVisibleLog: boolean[] = []
  const pendingOpRef: { current: PendingMethodOperation | null } = { current: null }
  const queuedOpRef: { current: MethodLibraryOperationRequest | null } = { current: null }
  const coachIdRef: { current: SessionId | null } = { current: SessionId('coach-init') }
  const coachReadyRef = { current: true }
  const activeTurnRef: { current: number | null } = { current: 2 }
  const origConfirm = window.confirm
  let confirmReply = true
  let confirmCalls = 0
  window.confirm = () => { confirmCalls += 1; return confirmReply }
  try {
    function Harness({ t = tZh, onApi }: { readonly t?: TranslateNS<'deepResearchPack'>; readonly onApi: (next: ReturnType<typeof useDraftState>) => void }) {
      const [segment, setSegment] = useState<Segment>('mine')
      const [, setSelectedName] = useState<string | null>('Alpha')
      const [selectedBuiltinSource, setSelectedBuiltinSource] = useState<LibraryEntry | null>(null)
      const [selectedRunSource, setSelectedRunSource] = useState<RunSourceCandidate | null>(null)
      const [, setSelectedRunLoading] = useState(false)
      const [, setPendingDelete] = useState<string | null>(null)
      const [, setLibraryOpen] = useState(false)
      const [, setCoachId] = useState<SessionId | null>(SessionId('coach-init'))
      const [, setCoachReady] = useState(true)
      const entries: readonly LibraryEntry[] = [{
        name: 'Alpha',
        sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
        provenance: null,
        legacyText: null,
        isDefault: false,
      }]
      const current = useDraftState({
        t,
        segment,
        entries,
        selected: entries[0] ?? null,
        setSegment,
        setSelectedName,
        selectedBuiltinSource,
        setSelectedBuiltinSource,
        selectedRunSource,
        setSelectedRunSource,
        setSelectedRunLoading,
        abortRunRead: () => { abortedRuns += 1 },
        setReceipt: (r) => { receipts.push(r) },
        setPendingDelete,
        setLibraryOpen,
        pendingOperationRef: pendingOpRef,
        queuedOperationRef: queuedOpRef,
        coachIdRef,
        setCoachId,
        coachReadyRef,
        setCoachReady,
        setCoachVisible: (v) => { coachVisibleLog.push(v) },
        activeTurnRef,
      })
      onApi(current)
      return createElement('div', null, `${current.mode}:${current.workbenchStage}:${current.draft?.name ?? ''}`)
    }
    const onApi = (next: ReturnType<typeof useDraftState>): void => { apiState = next }
    const utils = render(createElement(Harness, { t: tZh, onApi }))
    assert.equal(getApi().mode, 'read')
    const pendingTimer = setTimeout(() => {}, 0)
    pendingOpRef.current = {
      operationId: 'op-1',
      sourceSessionId: S1,
      requestId: 'req-1',
      turn: null,
      action: 'save',
      expected: [],
      priorText: '',
      timeout: pendingTimer,
    }
    act(() => { getApi().beginNew() })
    assert.equal(getApi().mode, 'read')
    assert.equal(receipts.at(-1)?.ok, false)
    clearTimeout(pendingTimer)
    pendingOpRef.current = null
    act(() => { getApi().beginNew() })
    assert.equal(getApi().mode, 'new')
    assert.equal(getApi().workbenchStage, 'source')
    assert.equal(coachIdRef.current, null)
    assert.equal(activeTurnRef.current, null)
    act(() => {
      getApi().startRunSource({
        name: 'drt_bad',
        finalPath: 'drt_bad/final.md',
        eligible: false,
        status: 'in_progress',
        question: { kind: 'ok', text: '# Q', eof: true },
        deliverable: { kind: 'ok', text: '# D', eof: true },
      })
    })
    assert.equal(getApi().workbenchStage, 'source', 'ineligible run 不得推进到 interview')
    utils.rerender(createElement(Harness, { t: tEn, onApi }))
    const firstBuiltin = BUILTIN_PREFERENCES[0]
    assert.ok(firstBuiltin !== undefined)
    const builtin = builtinLibraryEntry(firstBuiltin, tEn('builtinReadOnly'))
    act(() => { getApi().startBuiltinSource(builtin) })
    assert.equal(getApi().workbenchStage, 'interview')
    assert.equal(getApi().draft?.provenance?.includes('Built-in') || getApi().draft?.provenance?.includes(firstBuiltin.name) || (getApi().draft?.provenance ?? '').length > 0, true)
    act(() => {
      getApi().onNameChange('Custom Method')
      getApi().updateSection('source', 'Primary filings only')
    })
    assert.equal(getApi().dirty, true)
    assert.equal(getApi().manual.has('name'), true)
    assert.equal(getApi().manual.has('source'), true)
    confirmReply = false
    act(() => { getApi().cancel() })
    assert.equal(confirmCalls, 1)
    assert.equal(getApi().mode, 'new', '用户取消丢弃时不得退出编辑')
    const revBeforeUndo = getApi().draftRevision
    getApi().previousRef.current = {
      draft: { name: 'Before Coach', sections: { source: 'old', verify: null, report: null, limit: null }, provenance: null, legacyText: null },
      manual: new Set(),
      coachFields: new Set(['source']),
      active: 'source',
      base: null,
    }
    act(() => { getApi().undoCoach() })
    assert.equal(getApi().draft?.name, 'Before Coach')
    assert.equal(getApi().draftRevision, revBeforeUndo + 1)
    confirmReply = true
    act(() => { getApi().cancel() })
    assert.equal(getApi().mode, 'read')
    assert.equal(getApi().draft, null)
    assert.ok(abortedRuns >= 1)
    assert.equal(coachVisibleLog.includes(false), true)
  } finally {
    window.confirm = origConfirm
  }
})
test('useOperationQueue：客户端校验、coach 未就绪 30s 假时钟超时、uncertain/reject 归因与 settle 三态', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  onTestFinished(() => { vi.useRealTimers() })
  let apiState: ReturnType<typeof useOperationQueue> | null = null
  const getApi = (): ReturnType<typeof useOperationQueue> => {
    assert.ok(apiState !== null)
    return apiState
  }
  let qStateRef: OperationQueueState | null = null
  const getQState = (): OperationQueueState => {
    assert.ok(qStateRef !== null)
    return qStateRef
  }
  let libText = LIB_TWO
  let libLoadState: LoadState = 'ok'
  const readBehavior = async (): Promise<MethodLibraryReadResult> => ({ kind: 'ok', text: libText })
  let sendBehavior: (
    id: SessionId,
    text: string,
    reqId?: string,
  ) => Promise<{ readonly ok: boolean; readonly detail?: string; readonly uncertain?: boolean }> = async () => ({ ok: true })
  let draftVal: Draft | null = { name: '', sections: { source: null, verify: null, report: null, limit: null }, provenance: null, legacyText: null }
  let modeVal: Mode = 'new'
  const coachIdRef: { current: SessionId | null } = { current: null }
  const coachReadyRef = { current: false }
  const activeDraftKeyRef: { current: string | null } = { current: 'dk-1' }
  const coachRetryRef = { current: false }
  let coachVisible = false
  function Harness({
    onApi,
    onState,
  }: {
    readonly onApi: (next: ReturnType<typeof useOperationQueue>) => void
    readonly onState: (next: OperationQueueState) => void
  }) {
    const nextQState = useOperationQueueState()
    onState(nextQState)
    const draftRef = useRef<Draft | null>(draftVal)
    const modeRef = useRef<Mode>(modeVal)
    draftRef.current = draftVal
    modeRef.current = modeVal
    const current = useOperationQueue({
      sessionId: S_Q,
      t: tZh,
      sendCoach: async (id, text, reqId) => await sendBehavior(id, text, reqId),
      readLibrary: async () => await readBehavior(),
      text: libText,
      loadState: libLoadState,
      setLoadState: (s) => { libLoadState = s },
      setLoadError: () => {},
      applyLibraryRead: r => (r.kind === 'ok' ? r.text : null),
      load: async () => await readBehavior(),
      mode: modeVal,
      draft: draftVal,
      setMode: (m) => { modeVal = m },
      setDraft: (d) => { draftVal = d },
      setSelectedName: () => {},
      modeRef,
      draftRef,
      activeDraftKeyRef,
      setActiveDraftKey: (k) => { activeDraftKeyRef.current = k },
      releaseCoachIfIdle: () => { coachVisible = false },
      coachIdRef,
      setCoachId: (id) => { coachIdRef.current = id },
      coachReadyRef,
      setCoachReady: (r) => { coachReadyRef.current = r },
      setCoachVisible: (v) => { coachVisible = v },
      coachRetryRef,
      setCoachEpoch: () => {},
      ...nextQState,
    })
    onApi(current)
    return createElement('div', null, `${nextQState.sending}:${nextQState.operationUnknown}:${nextQState.receipt?.detail ?? ''}`)
  }
  const onApi = (next: ReturnType<typeof useOperationQueue>): void => { apiState = next }
  const onState = (next: OperationQueueState): void => { qStateRef = next }
  const utils = render(createElement(Harness, { onApi, onState }))
  await act(async () => { await getApi().save(false) })
  assert.equal(getQState().receipt?.detail, tZh('nameRequired'))
  assert.ok(draftVal !== null)
  draftVal = { ...draftVal, name: 'Gamma' }
  utils.rerender(createElement(Harness, { onApi, onState }))
  await act(async () => { await getApi().save(false) })
  assert.equal(getQState().receipt?.ok, false)
  assert.match(getQState().receipt?.detail ?? '', /找来源/)
  modeVal = 'edit'
  draftVal = { name: 'Renamed', currentName: 'Alpha', sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' }, provenance: null, legacyText: null }
  utils.rerender(createElement(Harness, { onApi, onState }))
  await act(async () => { await getApi().save(false) })
  assert.equal(getQState().receipt?.detail, tZh('renameInEdit'))
  modeVal = 'new'
  draftVal = { name: 'Gamma', sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' }, provenance: null, legacyText: null }
  utils.rerender(createElement(Harness, { onApi, onState }))
  await act(async () => { await getApi().save(false) })
  assert.equal(getQState().queuedOperationRef.current?.name, 'Gamma')
  assert.equal(getQState().sending, true)
  assert.equal(coachVisible, true)
  act(() => { vi.advanceTimersByTime(30_000) })
  assert.equal(getQState().queuedOperationRef.current, null)
  assert.equal(getQState().sending, false)
  assert.equal(getQState().receipt?.detail, tZh('editorUnavailable'))
  coachIdRef.current = SessionId('coach-ready')
  coachReadyRef.current = true
  sendBehavior = async () => ({ ok: false, uncertain: true, detail: 'timeout' })
  await act(async () => { await getApi().save(false) })
  assert.equal(getQState().operationUnknown, true)
  assert.equal(getQState().sending, false)
  const op = getQState().pendingOperationRef.current
  assert.ok(op !== null)
  libText = `${LIB_TWO}\n\n## Gamma\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n`
  await act(async () => {
    await getApi().settleOperation(op, { kind: 'refresh' })
  })
  assert.equal(getQState().operationUnknown, true, '无 callId 的 refresh 即使盘上匹配也须保 unknown')
  op.callId = 'call-gamma-1'
  await act(async () => {
    await getApi().settleOperation(op, {
      kind: 'tool-result',
      failed: false,
      result: {
        operationId: op.operationId,
        action: 'created',
        name: op.name,
        isDefault: false,
        defaults: [],
      },
    })
  })
  assert.equal(getQState().pendingOperationRef.current, null)
  assert.equal(getQState().operationUnknown, false)
  assert.equal(getQState().receipt?.ok, true)
  modeVal = 'new'
  draftVal = { name: 'Delta', sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' }, provenance: null, legacyText: null }
  coachIdRef.current = SessionId('coach-ready')
  coachReadyRef.current = true
  utils.rerender(createElement(Harness, { onApi, onState }))
  sendBehavior = async () => ({ ok: false, detail: 'denied by policy' })
  await act(async () => { await getApi().save(false) })
  assert.equal(getQState().pendingOperationRef.current, null)
  assert.equal(getQState().sending, false)
  assert.match(getQState().receipt?.detail ?? '', /denied by policy/)
})
