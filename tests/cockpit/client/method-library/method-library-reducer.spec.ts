// method-library-reducer.spec.ts — Direct unit oracle for MethodLibrary OperationPhase state machine.
// Covers BUG-397 / BUG-401 / BUG-595 / BUG-596 / BUG-618 / BUG-659 / BUG-822 / BUG-930 / BUG-931 / BUG-1027 / BUG-1165.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  IDLE_OPERATION_PHASE,
  isOperationBusyForLeave,
  isOperationLocked,
  isOperationSending,
  isOperationUnknown,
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
} from '../../../../packages/deep-research-pack/src/client/method-library/method-library-reducer.ts'
import type {
  MethodLibraryOperationRequest,
  PendingMethodOperation,
} from '../../../../packages/deep-research-pack/src/client/method-library/model.ts'
import type { Draft } from '../../../../packages/deep-research-pack/src/client/method-library/views.tsx'

function makeOp(id = 'op-1'): PendingMethodOperation {
  const timeout = setTimeout(() => {}, 60_000)
  clearTimeout(timeout)
  return {
    operationId: id,
    sourceSessionId: SessionId('s-1'),
    requestId: `req-${id}`,
    turn: null,
    action: 'save',
    name: 'M1',
    expected: [],
    priorText: null,
    timeout,
  }
}

function makeDraft(name: string): Draft {
  return {
    name,
    sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
    provenance: null,
    legacyText: null,
  }
}

const REQ: MethodLibraryOperationRequest = { action: 'save', name: 'M1', instruction: 'save' }

test('idle -> queued -> disconnect releases sending immediately (BUG-401)', () => {
  assert.equal(isOperationLocked(IDLE_OPERATION_PHASE), false)
  assert.equal(isOperationSending(IDLE_OPERATION_PHASE), false)
  assert.equal(leaveStatusOf(IDLE_OPERATION_PHASE, false), 'allow')
  assert.equal(leaveStatusOf(IDLE_OPERATION_PHASE, true), 'confirm-discard')

  const queued = transitionOnQueue(IDLE_OPERATION_PHASE, REQ)
  assert.equal(queued.phase, 'queued')
  assert.equal(queuedRequestOf(queued), REQ)
  assert.equal(isOperationSending(queued), true)
  assert.equal(isOperationBusyForLeave(queued), true)
  assert.equal(leaveStatusOf(queued, false), 'blocked-saving')
  assert.equal(transitionOnQueue(queued, REQ), queued)

  const dropped = transitionOnCoachDisconnect(queued)
  assert.equal(dropped.effect, 'fail-queued')
  assert.equal(dropped.next.phase, 'idle')
  assert.equal(isOperationSending(dropped.next), false)
})

test('preparing token guards, BUG-930 discarded-save abort, and BUG-397 release on abort', () => {
  const tokA = Symbol('a')
  const tokB = Symbol('b')
  const prep = transitionOnPrepareStart(IDLE_OPERATION_PHASE, {
    token: tokA,
    preflightMode: 'edit',
    preflightDraftKey: 'k1',
    isDraftBound: true,
  })
  assert.equal(prep.phase, 'preparing')
  assert.equal(isOperationLocked(prep), true)
  assert.equal(isOperationSending(prep), true)
  assert.equal(shouldAbandonDiscardedSave(prep, { draft: makeDraft('M1'), mode: 'edit', draftKey: 'k1' }), false)
  assert.equal(shouldAbandonDiscardedSave(prep, { draft: makeDraft('M1'), mode: 'edit', draftKey: 'k2' }), true)
  assert.equal(shouldAbandonDiscardedSave(prep, { draft: null, mode: 'edit', draftKey: 'k1' }), true)

  const op = makeOp('op-1')
  assert.equal(transitionOnPreflightDone(prep, tokB, op, makeDraft('M1')), prep)
  assert.equal(transitionOnPrepareAbort(prep, tokB), prep)
  assert.equal(transitionOnPrepareAbort(prep, tokA).phase, 'idle')
})

test('in-flight -> coach disconnect promotes to unknown instead of clearing (BUG-618/822/1027)', () => {
  const tok = Symbol('prep')
  const draft = makeDraft('M1')
  const op = makeOp('op-1')
  const inFlight = transitionOnPreflightDone(
    transitionOnPrepareStart(IDLE_OPERATION_PHASE, {
      token: tok,
      preflightMode: 'edit',
      preflightDraftKey: 'k1',
      isDraftBound: true,
    }),
    tok,
    op,
    draft,
  )
  assert.equal(inFlight.phase, 'in-flight')
  assert.equal(pendingOperationOf(inFlight), op)

  const disconnected = transitionOnCoachDisconnect(inFlight)
  assert.equal(disconnected.effect, 'refresh-unknown')
  assert.equal(disconnected.operation, op)
  assert.equal(disconnected.next.phase, 'unknown')
  assert.equal(isOperationUnknown(disconnected.next), true)
  assert.equal(isOperationSending(disconnected.next), false)
  assert.equal(isOperationLocked(disconnected.next), true)
  // BUG-659: unknown allows confirm-discard instead of hard blocking tab leave.
  assert.equal(leaveStatusOf(disconnected.next, false), 'confirm-discard')

  const acked = transitionOnAcknowledgeUnknown(disconnected.next)
  assert.equal(acked.phase, 'idle')
})

test('stale send failure and stale settlement never overwrite active operation (BUG-1165 / BUG-595 / BUG-931)', () => {
  const tok = Symbol('prep')
  const origDraft = makeDraft('M1')
  const op1 = makeOp('op-1')
  const op2 = makeOp('op-2')
  const inFlight = transitionOnPreflightDone(
    transitionOnPrepareStart(IDLE_OPERATION_PHASE, {
      token: tok,
      preflightMode: 'edit',
      preflightDraftKey: 'k1',
      isDraftBound: true,
    }),
    tok,
    op1,
    origDraft,
  )

  assert.equal(transitionOnSendFailed(inFlight, op2, false), inFlight)
  assert.equal(transitionOnSendFailed(inFlight, op1, true).phase, 'unknown')
  assert.equal(transitionOnSendFailed(inFlight, op1, false).phase, 'idle')

  const staleSettle = transitionOnSettle(inFlight, op2, 'verified')
  assert.equal(staleSettle.outcome, 'stale')
  assert.equal(staleSettle.next, inFlight)

  const verified = transitionOnSettle(inFlight, op1, 'verified')
  assert.equal(verified.outcome, 'verified')
  assert.equal(verified.next.phase, 'idle')
  assert.equal(verified.savedDraft, origDraft)
  assert.equal(shouldPreserveChangedDraft(origDraft, makeDraft('M1-edited')), true)
  assert.equal(shouldPreserveChangedDraft(origDraft, origDraft), false)
})

test('reduceCoachStreamEvent binds requestId -> turn -> callId -> tool-result and handles turn-end', () => {
  const op = makeOp('op-7')
  let state = { activeTurn: null as number | null, turnBaseRevision: null as number | null, turnAcceptedRevision: null as number | null }

  const r1 = reduceCoachStreamEvent(state, { kind: 'turn-start', turn: 3 }, op, 5)
  state = r1.turnState
  assert.deepEqual(state, { activeTurn: 3, turnBaseRevision: 5, turnAcceptedRevision: null })
  assert.equal(r1.directive.kind, 'none')

  const r2 = reduceCoachStreamEvent(state, { kind: 'user-rpc', requestId: 'req-op-7' }, op, 5)
  assert.deepEqual(r2.directive, { kind: 'bind-turn', turn: 3 })
  op.turn = 3

  const r3 = reduceCoachStreamEvent(
    state,
    { kind: 'tool-call', turn: 3, callId: 'c-1', name: 'method_library_upsert', args: { operationId: 'op-7' } },
    op,
    5,
  )
  assert.deepEqual(r3.directive, { kind: 'bind-call', callId: 'c-1' })
  op.callId = 'c-1'

  const r4 = reduceCoachStreamEvent(
    state,
    { kind: 'tool-result', callId: 'c-1', failed: false, result: { ok: true } },
    op,
    5,
  )
  assert.deepEqual(r4.directive, { kind: 'settle-tool', failed: false, result: { ok: true } })

  const r5 = reduceCoachStreamEvent(state, { kind: 'turn-end', turn: 3 }, op, 5)
  assert.equal(r5.turnState.activeTurn, null)
  assert.deepEqual(r5.directive, { kind: 'settle-turn-end' })
})
