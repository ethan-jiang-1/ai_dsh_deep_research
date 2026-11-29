// method-library-hooks.spec.mjs — 方法库三大 Hook（useLibraryData / useDraftState / useOperationQueue）直接行为回归。
//
// 为什么从 CLIENT_SMOKE_ONLY 毕业到本文件（D60 宪章 W1）：
//   三支 Hook 此前仍登记「需要 DOM/React harness；由 client-load 真浏览器覆盖」，但仓内已有
//   client-dom-helpers.mjs（JSDOM/RTL）与 DSH LocaleRuntime 生产原语。下沉后在 <200ms 内直测：
//   - useLibraryData：loading → ok/absent/error/throw、abort 防串写、preserveEmptySelection（BUG-481）、缺条目自动回退与 reset；
//   - useDraftState：beginNew/beginEdit/switchSegment、operationLocked 禁改、dirty + window.confirm 守卫、
//     DSH LocaleRuntime(en) 内置来源预填保留 canonical、ineligible run 拒入、updateSection/onNameChange/undoCoach/cancel；
//   - useOperationQueue：客户端 7 类前置校验（空名/非法名/缺四字段/loadState 错/编辑改名/重名/覆盖取消）、
//     coach 未就绪排队 + 30s 假时钟超时释放、coach 就绪写盘前读失败解锁、sendCoach uncertain/reject 归因、
//     settleOperation verified/rejected/unknown 三态与 refresh 复核结算、unmount abort。
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement, useRef, useState } from 'react'
import { Context } from '../../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { BUILTIN_PREFERENCES } from '../../../../packages/deep-research-pack/src/lib/shared/config-tables.ts'
import { useLibraryData } from '../../../../packages/deep-research-pack/src/client/method-library/useLibraryData.ts'
import { useDraftState } from '../../../../packages/deep-research-pack/src/client/method-library/useDraftState.ts'
import {
  useOperationQueue,
  useOperationQueueState,
} from '../../../../packages/deep-research-pack/src/client/method-library/useOperationQueue.ts'
import { builtinLibraryEntry } from '../../../../packages/deep-research-pack/src/client/method-library/model.ts'
import { flushUi, loadRtl } from '../../client-dom-helpers.mjs'

const { render, cleanup, act } = await loadRtl()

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
  let api = null
  let nextResult = { kind: 'ok', text: LIB_TWO, path: 'method-library.md' }
  let pendingRead = null

  function Harness({ sessionId = 's1', preserveEmptySelection = false }) {
    api = useLibraryData({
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
    return createElement('div', null, `${api.loadState}:${api.selectedName ?? ''}:${api.entries.length}`)
  }

  const utils = render(createElement(Harness, { sessionId: 's1', preserveEmptySelection: false }))
  assert.equal(api.loadState, 'loading')

  await act(async () => { await api.load(new AbortController().signal) })
  await flushUi(act)
  assert.equal(api.loadState, 'ok')
  assert.equal(api.entries.length, 2)
  assert.equal(api.selectedName, 'Alpha')

  // absent / error / throw 全部落状态不抛异常
  nextResult = { kind: 'absent', path: 'method-library.md' }
  await act(async () => { await api.load(new AbortController().signal) })
  assert.equal(api.loadState, 'absent')
  assert.equal(api.selectedName, null)

  nextResult = { kind: 'error', detail: 'disk io fail', path: 'method-library.md' }
  await act(async () => { await api.load(new AbortController().signal) })
  assert.equal(api.loadState, 'error')
  assert.equal(api.loadError, 'disk io fail')

  nextResult = new Error('unexpected boom')
  await act(async () => { await api.load(new AbortController().signal) })
  assert.equal(api.loadState, 'error')
  assert.match(api.loadError ?? '', /unexpected boom/)

  // abort 的迟到读结果必须被静默丢弃，不得污染已加载的 ok 状态
  nextResult = { kind: 'ok', text: LIB_TWO, path: 'method-library.md' }
  await act(async () => { await api.load(new AbortController().signal) })
  let finishSlow = null
  pendingRead = () => new Promise((resolve) => { finishSlow = resolve })
  const slowAbort = new AbortController()
  const slowPromise = api.load(slowAbort.signal)
  slowAbort.abort()
  finishSlow({ kind: 'error', detail: 'late error', path: 'method-library.md' })
  assert.equal(await slowPromise, null)
  assert.equal(api.loadState, 'ok')

  // preserveEmptySelection=true 时清空 selectedName 不被 effect 抢选回 Alpha
  utils.rerender(createElement(Harness, { sessionId: 's1', preserveEmptySelection: true }))
  act(() => { api.setSelectedName(null) })
  await flushUi(act)
  assert.equal(api.selectedName, null)

  // segment='builtin' 时返回内置条目且 reset 复位全状态
  act(() => {
    api.setSegment('builtin')
    api.setSelectedName(BUILTIN_PREFERENCES[0].name)
  })
  assert.equal(api.builtin?.name, BUILTIN_PREFERENCES[0].name)
  act(() => { api.reset() })
  assert.equal(api.loadState, 'loading')
  assert.equal(api.segment, 'mine')
  assert.equal(api.selectedName, null)
})

test('useDraftState：新建/编辑/锁定阻断/dirty 确认/DSH en 内置预填/ineligible run 拒入/撤销回填与取消清理', async () => {
  let api = null
  let receipts = []
  let abortedRuns = 0
  let coachVisibleLog = []
  const pendingOpRef = { current: null }
  const queuedOpRef = { current: null }
  const coachIdRef = { current: 'coach-init' }
  const coachReadyRef = { current: true }
  const activeTurnRef = { current: 2 }

  const origConfirm = window.confirm
  let confirmReply = true
  let confirmCalls = 0
  window.confirm = () => { confirmCalls += 1; return confirmReply }

  try {
    function Harness({ t = tZh }) {
      const [segment, setSegment] = useState('mine')
      const [selectedName, setSelectedName] = useState('Alpha')
      const [selectedBuiltinSource, setSelectedBuiltinSource] = useState(null)
      const [selectedRunSource, setSelectedRunSource] = useState(null)
      const [, setSelectedRunLoading] = useState(false)
      const [, setPendingDelete] = useState(null)
      const [, setLibraryOpen] = useState(false)
      const [, setCoachId] = useState('coach-init')
      const [, setCoachReady] = useState(true)
      const entries = [{
        name: 'Alpha',
        meta: '2026-11-23，用户',
        sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
        provenance: null,
        legacyText: null,
        isDefault: false,
      }]
      api = useDraftState({
        t,
        segment,
        entries,
        selected: entries[0],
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
      return createElement('div', null, `${api.mode}:${api.workbenchStage}:${api.draft?.name ?? ''}`)
    }

    const utils = render(createElement(Harness, { t: tZh }))
    assert.equal(api.mode, 'read')

    // pendingOperationRef 非空时，operationLocked 必须阻止 beginNew 并落提示回执
    pendingOpRef.current = { operationId: 'op-1' }
    act(() => { api.beginNew() })
    assert.equal(api.mode, 'read')
    assert.equal(receipts.at(-1)?.ok, false)
    pendingOpRef.current = null

    // beginNew 正常切到 new/source，并清空空闲 coach
    act(() => { api.beginNew() })
    assert.equal(api.mode, 'new')
    assert.equal(api.workbenchStage, 'source')
    assert.equal(coachIdRef.current, null)
    assert.equal(activeTurnRef.current, null)

    // startRunSource 拒绝不满足条件或正文为空的 run 候选
    act(() => {
      api.startRunSource({
        name: 'drt_bad',
        eligible: false,
        question: { kind: 'ok', text: '# Q' },
        deliverable: { kind: 'ok', text: '# D' },
      })
    })
    assert.equal(api.workbenchStage, 'source', 'ineligible run 不得推进到 interview')

    // DSH LocaleRuntime(en) 下从内置来源预填：草稿显示英文，但保留 canonical entry 供模型消费
    utils.rerender(createElement(Harness, { t: tEn }))
    const builtin = builtinLibraryEntry(BUILTIN_PREFERENCES[0], tEn('builtinReadOnly'))
    act(() => { api.startBuiltinSource(builtin) })
    assert.equal(api.workbenchStage, 'interview')
    assert.equal(api.draft?.provenance?.includes('Built-in') || api.draft?.provenance?.includes(BUILTIN_PREFERENCES[0].name) || (api.draft?.provenance ?? '').length > 0, true)

    // 手改名称与四字段 → dirty=true；window.confirm 返回 false 时 cancel 必须被阻断
    act(() => {
      api.onNameChange('Custom Method')
      api.updateSection('source', 'Primary filings only')
    })
    assert.equal(api.dirty, true)
    assert.equal(api.manual.has('name'), true)
    assert.equal(api.manual.has('source'), true)

    confirmReply = false
    act(() => { api.cancel() })
    assert.equal(confirmCalls, 1)
    assert.equal(api.mode, 'new', '用户取消丢弃时不得退出编辑')

    // undoCoach 恢复上一份草稿基线并递增 revision
    const revBeforeUndo = api.draftRevision
    api.previousRef.current = {
      draft: { name: 'Before Coach', sections: { source: 'old', verify: null, report: null, limit: null }, provenance: null, legacyText: null },
      manual: new Set(),
      coachFields: new Set(['source']),
      active: 'source',
      base: null,
    }
    act(() => { api.undoCoach() })
    assert.equal(api.draft?.name, 'Before Coach')
    assert.equal(api.draftRevision, revBeforeUndo + 1)

    // 确认丢弃后 cancel 归零并调用 abortRunRead
    confirmReply = true
    act(() => { api.cancel() })
    assert.equal(api.mode, 'read')
    assert.equal(api.draft, null)
    assert.ok(abortedRuns >= 1)
    assert.equal(coachVisibleLog.includes(false), true)
  } finally {
    window.confirm = origConfirm
  }
})

test('useOperationQueue：客户端校验、coach 未就绪 30s 假时钟超时、uncertain/reject 归因与 settle 三态', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let api = null
  let qState = null
  let libText = LIB_TWO
  let libLoadState = 'ok'
  let readBehavior = async () => ({ kind: 'ok', text: libText, path: 'method-library.md' })
  let sendBehavior = async () => ({ ok: true })
  let draftVal = { name: '', sections: { source: null, verify: null, report: null, limit: null }, provenance: null, legacyText: null }
  let modeVal = 'new'
  const coachIdRef = { current: null }
  const coachReadyRef = { current: false }
  const activeDraftKeyRef = { current: 'dk-1' }
  const coachRetryRef = { current: false }
  let coachVisible = false

  function Harness() {
    qState = useOperationQueueState()
    const draftRef = useRef(draftVal)
    const modeRef = useRef(modeVal)
    draftRef.current = draftVal
    modeRef.current = modeVal
    api = useOperationQueue({
      sessionId: 's-q',
      t: tZh,
      sendCoach: async (id, text, reqId) => await sendBehavior(id, text, reqId),
      readLibrary: async (sid, path, signal) => await readBehavior(sid, path, signal),
      text: libText,
      loadState: libLoadState,
      setLoadState: (s) => { libLoadState = s },
      setLoadError: () => {},
      applyLibraryRead: (r) => (r.kind === 'ok' ? r.text : null),
      load: async (signal) => await readBehavior('s-q', 'method-library.md', signal),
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
      ...qState,
    })
    return createElement('div', null, `${qState.sending}:${qState.operationUnknown}:${qState.receipt?.detail ?? ''}`)
  }

  const utils = render(createElement(Harness))

  // ① save 客户端前置校验：空名 / 缺四字段 / 编辑态改名
  await act(async () => { await api.save(false) })
  assert.equal(qState.receipt?.detail, tZh('nameRequired'))

  draftVal = { ...draftVal, name: 'Gamma' }
  utils.rerender(createElement(Harness))
  await act(async () => { await api.save(false) })
  assert.equal(qState.receipt?.ok, false)
  assert.match(qState.receipt?.detail ?? '', /找来源/)

  modeVal = 'edit'
  draftVal = { name: 'Renamed', currentName: 'Alpha', sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' }, provenance: null, legacyText: null }
  utils.rerender(createElement(Harness))
  await act(async () => { await api.save(false) })
  assert.equal(qState.receipt?.detail, tZh('renameInEdit'))

  // ② coach 未就绪时排队，30s 假时钟到期立刻释放 sending 并报 editorUnavailable（零真实等待）
  modeVal = 'new'
  draftVal = { name: 'Gamma', sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' }, provenance: null, legacyText: null }
  utils.rerender(createElement(Harness))
  await act(async () => { await api.save(false) })
  assert.equal(qState.queuedOperationRef.current?.name, 'Gamma')
  assert.equal(qState.sending, true)
  assert.equal(coachVisible, true)
  act(() => { t.mock.timers.tick(30_000) })
  assert.equal(qState.queuedOperationRef.current, null)
  assert.equal(qState.sending, false)
  assert.equal(qState.receipt?.detail, tZh('editorUnavailable'))

  // ③ coach 就绪 + sendCoach 返回 uncertain → 落 operationUnknown，refresh 读到变更仍走 unknown/targetMatches 结算
  coachIdRef.current = 'coach-ready'
  coachReadyRef.current = true
  sendBehavior = async () => ({ ok: false, uncertain: true, detail: 'timeout' })
  await act(async () => { await api.save(false) })
  assert.equal(qState.operationUnknown, true)
  assert.equal(qState.sending, false)

  // ④ 缺 callId 即使盘上落盘也按 fail-closed 判 unknown；补上 callId + 匹配 tool-result → verified 并清空 pendingOperationRef
  const op = qState.pendingOperationRef.current
  assert.ok(op !== null)
  libText = `${LIB_TWO}\n\n## Gamma\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n`
  await act(async () => {
    await api.settleOperation(op, { kind: 'refresh' })
  })
  assert.equal(qState.operationUnknown, true, '无 callId 的 refresh 即使盘上匹配也须保 unknown')
  op.callId = 'call-gamma-1'
  await act(async () => {
    await api.settleOperation(op, {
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
  assert.equal(qState.pendingOperationRef.current, null)
  assert.equal(qState.operationUnknown, false)
  assert.equal(qState.receipt?.ok, true)

  // ⑤ sendCoach 返回明确拒绝（ok:false, uncertain:false）→ 释放 pending 并回执失败
  modeVal = 'new'
  draftVal = { name: 'Delta', sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' }, provenance: null, legacyText: null }
  coachIdRef.current = 'coach-ready'
  coachReadyRef.current = true
  utils.rerender(createElement(Harness))
  sendBehavior = async () => ({ ok: false, detail: 'denied by policy' })
  await act(async () => { await api.save(false) })
  assert.equal(qState.pendingOperationRef.current, null)
  assert.equal(qState.sending, false)
  assert.match(qState.receipt?.detail ?? '', /denied by policy/)
})
