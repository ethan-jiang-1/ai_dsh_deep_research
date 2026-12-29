// method-library-state-machine.spec.ts — M3 ① MethodLibrary 操作队列 + 草稿/教练合并交错状态机属性测试。
//
// 验证不变量（fast-check 随机交错操作序列）：
//   1. sending 永不永久卡死（所有发送拒绝/抛错/确认结算后必须释放）；
//   2. 存在在途 pendingOperation 时，cancel / switchSegment / beginNew / beginEdit 均被 operationLocked 拦截，绝不产生取消脏写；
//   3. edit 模式下名称只读锁定，coach 草稿合并（mergeCoachDraft）与 save 均绝不覆写既有 currentName；
//   4. tool-result 权威回读在途时，交错 turn-end / refresh 合并等待，绝不中止或丢失 verified 结算（BUG-595）；
//   5. sendCoach 断流/抛错/拒收后释放队列并保留编辑态 coach 句柄可重试（BUG-397 / BUG-596）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useRef, type RefObject } from 'react'
import fc from 'fast-check'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { loadRtl, makeTranslator } from '../../client-dom-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { useOperationQueue, useOperationQueueState } from '../../../../packages/deep-research-pack/src/client/method-library/useOperationQueue.ts'
import { useDraftState } from '../../../../packages/deep-research-pack/src/client/method-library/useDraftState.ts'
import { mergeCoachDraft, type DraftField } from '../../../../packages/deep-research-pack/src/lib/method-library/method-draft.ts'
import { foldLibrary } from '../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import { methodLibrarySettlement } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-operation-state.ts'
import type { MethodLibraryReadResult } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-read.ts'
import type { LoadState, MethodLibraryOperationRequest, PendingMethodOperation, Segment } from '../../../../packages/deep-research-pack/src/client/method-library/model.ts'
import {
  IDLE_OPERATION_PHASE,
  isOperationLocked,
  isOperationSending,
  isOperationUnknown,
  leaveStatusOf,
  reduceCoachStreamEvent,
  transitionOnAcknowledgeUnknown,
  transitionOnCoachDisconnect,
  transitionOnPreflightDone,
  transitionOnPrepareAbort,
  transitionOnPrepareStart,
  transitionOnQueue,
  transitionOnSendFailed,
  transitionOnSettle,
  type CoachTurnState,
  type OperationPhase,
} from '../../../../packages/deep-research-pack/src/client/method-library/method-library-reducer.ts'

const sid = SessionId

const translateOf = (table: Record<string, string>): TranslateNS<'deepResearchPack'> => {
  const base = makeTranslator(table)
  return (key, params) => {
    if (!params) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

const tZh = translateOf(zh)
const BASE_LIBRARY = [
  '## 行业尽调',
  '- 找来源：财报与招股书',
  '- 怎么核实：交叉核对两家以上信源',
  '- 报告怎么写：结论前置给数据',
  '- 不承诺：不做价格预测',
  '',
].join('\n')

test('M3 ① MethodLibrary 状态机：fast-check 随机交错 edit/save/cancel/stream-drop/turn-end/retry 守住五条不变量', async () => {
  const rtl = await loadRtl()
  const baseEntry = foldLibrary(BASE_LIBRARY)[0]
  assert.ok(baseEntry !== undefined)

  // 先测纯状态机核心：mergeCoachDraft edit 锁名 + methodLibrarySettlement 完备性（高样本快跑）
  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 20 }),
      fc.string({ minLength: 1, maxLength: 20 }),
      fc.record({
        source: fc.option(fc.string({ minLength: 1, maxLength: 16 }), { nil: null }),
        verify: fc.option(fc.string({ minLength: 1, maxLength: 16 }), { nil: null }),
        report: fc.option(fc.string({ minLength: 1, maxLength: 16 }), { nil: null }),
        limit: fc.option(fc.string({ minLength: 1, maxLength: 16 }), { nil: null }),
      }),
      fc.subarray<DraftField>(['source', 'verify', 'report', 'limit', 'name']),
      (originalName, coachProposedName, coachSections, manualFields) => {
        const manual = new Set<DraftField>(manualFields)
        const merged = mergeCoachDraft(
          {
            name: originalName,
            lockName: true,
            sections: { source: '旧来源', verify: '旧核实', report: '旧报告', limit: '旧边界' },
            manual,
            base: null,
          },
          {
            name: coachProposedName,
            sections: coachSections,
            provenance: null,
            legacyText: null,
            isDefault: false,
          },
        )
        assert.equal(merged.name, originalName, 'edit 模式 lockName=true 时 coach 绝不得覆写方法名')
        assert.equal(merged.coachFields.has('name'), false, 'edit 锁名态 coachFields 不得标记 name')
        const oldSections = { source: '旧来源', verify: '旧核实', report: '旧报告', limit: '旧边界' } as const
        for (const key of ['source', 'verify', 'report', 'limit'] as const) {
          if (manual.has(key)) {
            assert.equal(merged.sections[key], oldSections[key], '手改字段必须永远以用户为准')
          }
        }
      },
    ),
    { numRuns: 100, seed: 20261205 },
  )

  fc.assert(
    fc.property(
      fc.constantFrom<'tool-success' | 'tool-error' | 'turn-end' | 'refresh'>('tool-success', 'tool-error', 'turn-end', 'refresh'),
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      (outcome, targetReached, unchanged, metadataMatches, callIdObserved) => {
        const res = methodLibrarySettlement({ outcome, targetReached, unchanged, metadataMatches, callIdObserved })
        if (outcome === 'turn-end' || outcome === 'refresh') {
          assert.notEqual(res, 'verified', '非 tool-result 事件绝不得单凭回读宣布 verified')
        }
        if (outcome === 'tool-success' && !targetReached) {
          assert.notEqual(res, 'verified', '盘面未达预期快照时绝不得宣布 verified')
        }
      },
    ),
    { numRuns: 100, seed: 20261206 },
  )

  // 有状态 Hook 交互序列测试（真 React Hook + useOperationQueue + useDraftState）
  const origConfirm = globalThis.window?.confirm
  if (typeof globalThis.window !== 'undefined') globalThis.window.confirm = () => true

  type StepKind =
    | 'beginEdit' | 'beginNew' | 'editSource'
    | 'saveOk' | 'saveReject' | 'saveThrow' | 'saveUncertain'
    | 'settleVerified' | 'settleTurnEndFirst' | 'cancel' | 'switchBuiltin' | 'refresh'
  const stepArb = fc.constantFrom<StepKind>(
    'beginEdit',
    'beginNew',
    'editSource',
    'saveOk',
    'saveReject',
    'saveThrow',
    'saveUncertain',
    'settleVerified',
    'settleTurnEndFirst',
    'cancel',
    'switchBuiltin',
    'refresh',
  )

  interface StateMachineApi {
    readonly queueState: ReturnType<typeof useOperationQueueState>
    readonly draftApi: ReturnType<typeof useDraftState>
    readonly queueApi: ReturnType<typeof useOperationQueue>
    readonly coachIdRef: RefObject<SessionId | null>
    readonly coachReadyRef: RefObject<boolean>
  }

  try {
    await fc.assert(
      fc.asyncProperty(fc.array(stepArb, { minLength: 5, maxLength: 14 }), async (steps) => {
        let diskText = BASE_LIBRARY
        let nextSendMode: 'ok' | 'reject' | 'throw' | 'uncertain' = 'ok'
        let readDelayToggle = 0
        const apiRef: { current: StateMachineApi | null } = { current: null }
        const getApi = (): StateMachineApi => {
          assert.ok(apiRef.current !== null)
          return apiRef.current
        }

        function Harness() {
          const queueState = useOperationQueueState()
          const coachIdRef = useRef<SessionId | null>(sid('coach-1'))
          const coachReadyRef = useRef(true)
          const coachRetryRef = useRef(false)
          const activeTurnRef = useRef<number | null>(null)
          const segmentRef = useRef<Segment>('mine')
          const selectedNameRef = useRef<string | null>('行业尽调')
          const loadStateRef = useRef<LoadState>('ok')

          const draftApi = useDraftState({
            t: tZh,
            segment: segmentRef.current,
            entries: foldLibrary(diskText),
            selected: foldLibrary(diskText)[0] ?? null,
            setSegment: (next) => { segmentRef.current = next },
            setSelectedName: (next) => { selectedNameRef.current = next },
            selectedBuiltinSource: null,
            setSelectedBuiltinSource: () => {},
            selectedRunSource: null,
            setSelectedRunSource: () => {},
            setSelectedRunLoading: () => {},
            abortRunRead: () => {},
            setReceipt: queueState.setReceipt,
            setPendingDelete: queueState.setPendingDelete,
            setLibraryOpen: () => {},
            pendingOperationRef: queueState.pendingOperationRef,
            queuedOperationRef: queueState.queuedOperationRef,
            coachIdRef,
            setCoachId: (id) => { coachIdRef.current = id },
            coachReadyRef,
            setCoachReady: (ready) => { coachReadyRef.current = ready },
            setCoachVisible: () => {},
            activeTurnRef,
          })

          const queueApi = useOperationQueue({
            sessionId: sid('s-1'),
            t: tZh,
            sendCoach: async () => {
              if (nextSendMode === 'throw') throw new Error('stream dropped')
              if (nextSendMode === 'reject') return { ok: false, detail: 'busy' }
              if (nextSendMode === 'uncertain') return { ok: false, uncertain: true, detail: 'timeout' }
              return { ok: true }
            },
            readLibrary: async (_sid, _path, signal): Promise<MethodLibraryReadResult> => {
              readDelayToggle += 1
              if (readDelayToggle % 2 === 0) await Promise.resolve()
              if (signal.aborted) throw new Error('aborted')
              return { kind: 'ok', text: diskText }
            },
            text: diskText,
            loadState: loadStateRef.current,
            setLoadState: (next) => { loadStateRef.current = next },
            setLoadError: () => {},
            applyLibraryRead: () => diskText,
            load: async () => ({ kind: 'ok', text: diskText }),
            mode: draftApi.mode,
            draft: draftApi.draft,
            setMode: draftApi.setMode,
            setDraft: draftApi.setDraft,
            setSelectedName: (next) => { selectedNameRef.current = next },
            modeRef: draftApi.modeRef,
            draftRef: draftApi.draftRef,
            activeDraftKeyRef: draftApi.activeDraftKeyRef,
            setActiveDraftKey: draftApi.setActiveDraftKey,
            releaseCoachIfIdle: draftApi.releaseCoachIfIdle,
            coachIdRef,
            setCoachId: (id) => { coachIdRef.current = id },
            coachReadyRef,
            setCoachReady: (ready) => { coachReadyRef.current = ready },
            setCoachVisible: () => {},
            coachRetryRef,
            setCoachEpoch: () => {},
            pendingOperationRef: queueState.pendingOperationRef,
            queuedOperationRef: queueState.queuedOperationRef,
            queuedOperationTimeoutRef: queueState.queuedOperationTimeoutRef,
            operationUnknownRef: queueState.operationUnknownRef,
            setOperationUnknown: queueState.setOperationUnknown,
            setReceipt: queueState.setReceipt,
            setSending: queueState.setSending,
            setPendingDelete: queueState.setPendingDelete,
          })

          apiRef.current = { queueState, draftApi, queueApi, coachIdRef, coachReadyRef }
          return null
        }

        const view = rtl.render(createElement(Harness))
        try {
          for (const [i, step] of steps.entries()) {
            const pendingBefore = getApi().queueState.pendingOperationRef.current

            if (step === 'beginEdit') {
              await rtl.act(async () => {
                getApi().draftApi.beginEdit(baseEntry)
                getApi().coachIdRef.current = sid('coach-1')
                getApi().coachReadyRef.current = true
              })
              if (pendingBefore !== null) {
                assert.equal(getApi().queueState.pendingOperationRef.current, pendingBefore, '在途写操作期间 beginEdit 不得破坏 pendingOperation')
              }
            } else if (step === 'beginNew') {
              await rtl.act(async () => {
                getApi().draftApi.beginNew()
                if (getApi().queueState.pendingOperationRef.current === null) {
                  getApi().draftApi.startBlank()
                  getApi().draftApi.onNameChange(`新方法${i}`)
                  getApi().draftApi.updateSection('source', '官方财报')
                  getApi().draftApi.updateSection('verify', '双向复核')
                  getApi().draftApi.updateSection('report', '要点先行')
                  getApi().draftApi.updateSection('limit', '不预测股价')
                  getApi().coachIdRef.current = sid('coach-1')
                  getApi().coachReadyRef.current = true
                }
              })
            } else if (step === 'editSource') {
              await rtl.act(async () => {
                getApi().draftApi.updateSection('source', `修订信源-${i}`)
              })
            } else if (step === 'saveOk' || step === 'saveReject' || step === 'saveThrow' || step === 'saveUncertain') {
              nextSendMode = step === 'saveOk' ? 'ok' : step === 'saveReject' ? 'reject' : step === 'saveThrow' ? 'throw' : 'uncertain'
              await rtl.act(async () => {
                await getApi().queueApi.save(false)
              })
              if (nextSendMode === 'throw' || nextSendMode === 'reject') {
                if (pendingBefore === null) {
                  assert.equal(getApi().queueState.pendingOperationRef.current, null, 'sendCoach 抛错或拒绝后不得残留 pendingOperation')
                  assert.equal(getApi().queueState.sending, false, 'sendCoach 抛错或拒绝后 sending 不得卡死为 true（BUG-397）')
                }
              }
              if (nextSendMode === 'uncertain' && pendingBefore === null && getApi().queueState.pendingOperationRef.current !== null) {
                assert.equal(getApi().queueState.sending, false, 'uncertain 后必须释放 sending 允许用户刷新确认')
                assert.equal(getApi().queueState.operationUnknownRef.current, true)
              }
            } else if (step === 'settleVerified') {
              const op = getApi().queueState.pendingOperationRef.current
              if (op !== null) {
                // 让盘面达到预期并按 tool-result 权威结算
                diskText = BASE_LIBRARY
                if (op.expected.length > 0) {
                  diskText = op.expected.map(e => [
                    `## ${e.name}`,
                    `- 找来源：${e.sections.source ?? '财报'}`,
                    `- 怎么核实：${e.sections.verify ?? '核验'}`,
                    `- 报告怎么写：${e.sections.report ?? '结论'}`,
                    `- 不承诺：${e.sections.limit ?? '无'}`,
                    '',
                  ].join('\n')).join('\n')
                }
                await rtl.act(async () => {
                  const p1 = getApi().queueApi.settleOperation(op, {
                    kind: 'tool-result',
                    failed: false,
                    result: { operationId: op.operationId, action: op.action, name: op.name, payloadHash: op.payloadHash },
                  })
                  // 同时并发交错一个 turn-end（BUG-595：不得中止 tool-result 权威回读）
                  const p2 = getApi().queueApi.settleOperation(op, { kind: 'turn-end' })
                  await Promise.all([p1, p2])
                })
                assert.equal(getApi().queueState.pendingOperationRef.current, null, '权威 tool-result 结算后必须清空 pendingOperation')
                assert.equal(getApi().queueState.sending, false, '结算完成后 sending 必须归 false')
                assert.equal(getApi().queueState.operationUnknownRef.current, false, '验证通过后 operationUnknown 必须复位')
              }
            } else if (step === 'settleTurnEndFirst') {
              const op = getApi().queueState.pendingOperationRef.current
              if (op !== null) {
                await rtl.act(async () => {
                  await getApi().queueApi.settleOperation(op, { kind: 'turn-end' })
                })
                assert.equal(getApi().queueState.sending, false, 'turn-end 结算后 sending 必须释放（不得永久卡死）')
              }
            } else if (step === 'cancel') {
              await rtl.act(async () => {
                getApi().draftApi.cancel()
              })
              if (pendingBefore !== null) {
                assert.equal(getApi().queueState.pendingOperationRef.current, pendingBefore, '在途 pendingOperation 期间 cancel 必须被锁拦截')
              }
            } else if (step === 'switchBuiltin') {
              await rtl.act(async () => {
                getApi().draftApi.switchSegment('builtin')
              })
              if (pendingBefore !== null) {
                assert.equal(getApi().queueState.pendingOperationRef.current, pendingBefore, '在途 pendingOperation 期间切页签必须被锁拦截')
              }
            } else if (step === 'refresh') {
              await rtl.act(async () => {
                getApi().queueApi.refresh()
                await Promise.resolve()
                await Promise.resolve()
              })
            }

            // 全局不变式：若无 pendingOperation 且无 queuedOperation，sending 绝不得卡死为 true
            if (getApi().queueState.pendingOperationRef.current === null && getApi().queueState.queuedOperationRef.current === null) {
              assert.equal(getApi().queueState.sending, false, `步骤 ${step} 结束无在途操作时 sending 绝不得为 true`)
            }
          }
        } finally {
          const finalApi = apiRef.current
          if (finalApi !== null) {
            if (finalApi.queueState.pendingOperationRef.current !== null) {
              clearTimeout(finalApi.queueState.pendingOperationRef.current.timeout)
            }
            if (finalApi.queueState.queuedOperationTimeoutRef.current !== null) {
              clearTimeout(finalApi.queueState.queuedOperationTimeoutRef.current)
            }
          }
          view.unmount()
        }
      }),
      { numRuns: 24, seed: 20261207 },
    )
  } finally {
    if (typeof globalThis.window !== 'undefined') {
      if (origConfirm !== undefined) globalThis.window.confirm = origConfirm
      else {
        const mutableWindow: Partial<Pick<Window, 'confirm'>> = globalThis.window
        delete mutableWindow.confirm
      }
    }
    rtl.cleanup()
  }
})

test('Round 3 Wave C3a：纯 method-library-reducer 状态机 fast-check 随机转移守住全相位不变式', () => {
  const sampleRequest: MethodLibraryOperationRequest = {
    action: 'save',
    name: '行业尽调',
    confirmOverwrite: false,
    instruction: 'save 行业尽调',
  }
  const makePending = (id: string, turn: number, callId: string): PendingMethodOperation => ({
    operationId: id,
    sourceSessionId: sid('s-1'),
    requestId: `req-${id}`,
    action: 'save',
    name: '行业尽调',
    payloadHash: `hash-${id}`,
    priorText: BASE_LIBRARY,
    expected: [],
    turn,
    callId,
    timeout: setTimeout(() => {}, 60_000),
  })
  const opA = makePending('op-a', 1, 'call-a')
  const opB = makePending('op-b', 2, 'call-b')
  const tokA = Symbol('tok-a')
  const tokB = Symbol('tok-b')

  type ReducerAction =
    | 'queue' | 'prepareA' | 'prepareB' | 'preflightA' | 'preflightB'
    | 'abortA' | 'abortB' | 'sendFailDefA' | 'sendFailUncA' | 'sendFailStaleB'
    | 'disconnect' | 'settleVerifiedA' | 'settleRejectedA' | 'settleUnknownA'
    | 'settleStaleB' | 'ackUnknown'
  const actionArb = fc.constantFrom<ReducerAction>(
    'queue', 'prepareA', 'prepareB', 'preflightA', 'preflightB',
    'abortA', 'abortB', 'sendFailDefA', 'sendFailUncA', 'sendFailStaleB',
    'disconnect', 'settleVerifiedA', 'settleRejectedA', 'settleUnknownA',
    'settleStaleB', 'ackUnknown',
  )

  try {
    fc.assert(
      fc.property(
        fc.array(actionArb, { minLength: 1, maxLength: 40 }),
        fc.boolean(),
        (actions, dirty) => {
          let phase: OperationPhase = IDLE_OPERATION_PHASE
          for (const action of actions) {
            const prev = phase
            switch (action) {
              case 'queue':
                phase = transitionOnQueue(phase, sampleRequest)
                if (prev.phase !== 'idle') assert.equal(phase, prev)
                break
              case 'prepareA':
                phase = transitionOnPrepareStart(phase, { token: tokA, preflightMode: 'edit', preflightDraftKey: 'k1', isDraftBound: true })
                if (prev.phase !== 'idle') assert.equal(phase, prev)
                break
              case 'prepareB':
                phase = transitionOnPrepareStart(phase, { token: tokB, preflightMode: 'new', preflightDraftKey: 'k2', isDraftBound: false })
                if (prev.phase !== 'idle') assert.equal(phase, prev)
                break
              case 'preflightA':
                phase = transitionOnPreflightDone(phase, tokA, opA, null)
                if (prev.phase !== 'preparing' || prev.token !== tokA) assert.equal(phase, prev)
                break
              case 'preflightB':
                phase = transitionOnPreflightDone(phase, tokB, opB, null)
                if (prev.phase !== 'preparing' || prev.token !== tokB) assert.equal(phase, prev)
                break
              case 'abortA':
                phase = transitionOnPrepareAbort(phase, tokA)
                if (prev.phase !== 'preparing' || prev.token !== tokA) assert.equal(phase, prev)
                break
              case 'abortB':
                phase = transitionOnPrepareAbort(phase, tokB)
                if (prev.phase !== 'preparing' || prev.token !== tokB) assert.equal(phase, prev)
                break
              case 'sendFailDefA':
                phase = transitionOnSendFailed(phase, opA, false)
                if (prev.phase !== 'in-flight' || prev.operation !== opA) assert.equal(phase, prev)
                break
              case 'sendFailUncA':
                phase = transitionOnSendFailed(phase, opA, true)
                if (prev.phase === 'in-flight' && prev.operation === opA) {
                  assert.equal(phase.phase, 'unknown')
                } else {
                  assert.equal(phase, prev)
                }
                break
              case 'sendFailStaleB':
                phase = transitionOnSendFailed(phase, opB, false)
                if (prev.phase !== 'in-flight' || prev.operation !== opB) assert.equal(phase, prev)
                break
              case 'disconnect': {
                const res = transitionOnCoachDisconnect(phase)
                if (prev.phase === 'in-flight') {
                  assert.equal(res.next.phase, 'unknown', 'in-flight disconnect must promote to unknown, never idle')
                  assert.equal(res.effect, 'refresh-unknown')
                  assert.equal(res.operation, prev.operation)
                } else if (prev.phase === 'unknown') {
                  assert.equal(res.next, prev)
                  assert.equal(res.effect, 'refresh-unknown')
                } else if (prev.phase === 'queued') {
                  assert.equal(res.next.phase, 'idle')
                  assert.equal(res.effect, 'fail-queued')
                } else {
                  assert.equal(res.next, prev)
                  assert.equal(res.effect, 'none')
                }
                phase = res.next
                break
              }
              case 'settleVerifiedA':
              case 'settleRejectedA':
              case 'settleUnknownA': {
                const s = action === 'settleVerifiedA' ? 'verified' : action === 'settleRejectedA' ? 'rejected' : 'unknown'
                const res = transitionOnSettle(phase, opA, s)
                if ((prev.phase !== 'in-flight' && prev.phase !== 'unknown') || prev.operation !== opA) {
                  assert.equal(res.outcome, 'stale')
                  assert.equal(res.next, prev)
                } else if (s === 'unknown') {
                  assert.equal(res.outcome, 'unknown')
                  assert.equal(res.next.phase, 'unknown')
                } else {
                  assert.equal(res.outcome, s)
                  assert.equal(res.next.phase, 'idle')
                }
                phase = res.next
                break
              }
              case 'settleStaleB': {
                const res = transitionOnSettle(phase, opB, 'verified')
                if ((prev.phase !== 'in-flight' && prev.phase !== 'unknown') || prev.operation !== opB) {
                  assert.equal(res.outcome, 'stale')
                  assert.equal(res.next, prev)
                }
                phase = res.next
                break
              }
              case 'ackUnknown':
                phase = transitionOnAcknowledgeUnknown(phase)
                if (prev.phase === 'unknown') assert.equal(phase.phase, 'idle')
                else assert.equal(phase, prev)
                break
            }

            // Phase selector invariants
            assert.equal(isOperationLocked(phase), phase.phase !== 'idle')
            assert.equal(isOperationUnknown(phase), phase.phase === 'unknown')
            assert.equal(isOperationSending(phase), phase.phase === 'queued' || phase.phase === 'preparing' || phase.phase === 'in-flight')
            if (phase.phase === 'unknown') {
              assert.equal(leaveStatusOf(phase, dirty), 'confirm-discard', 'BUG-659: unknown phase allows confirm-discard')
            } else if (phase.phase === 'idle') {
              assert.equal(leaveStatusOf(phase, dirty), dirty ? 'confirm-discard' : 'allow')
            } else {
              assert.equal(leaveStatusOf(phase, dirty), 'blocked-saving')
            }
          }
        },
      ),
      { numRuns: 100, seed: 20261229 },
    )

    // Pure coach stream correlation invariant (deterministic single check outside fc.property)
    const turn0: CoachTurnState = { activeTurn: null, turnBaseRevision: null, turnAcceptedRevision: null }
    const started = reduceCoachStreamEvent(turn0, { kind: 'turn-start', turn: 1 }, opA, 3)
    assert.equal(started.turnState.activeTurn, 1)
    const wrongCall = reduceCoachStreamEvent(started.turnState, { kind: 'tool-result', callId: 'call-other', failed: false, result: {} }, opA, 3)
    assert.equal(wrongCall.directive.kind, 'none')
    const rightCall = reduceCoachStreamEvent(started.turnState, { kind: 'tool-result', callId: 'call-a', failed: false, result: { ok: true } }, opA, 3)
    assert.equal(rightCall.directive.kind, 'settle-tool')
  } finally {
    clearTimeout(opA.timeout)
    clearTimeout(opB.timeout)
  }
})
