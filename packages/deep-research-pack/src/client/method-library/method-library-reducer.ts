// method-library-reducer.ts — Pure state-machine transitions for MethodLibrary write operations and coach turns.
//
// Zero React imports, zero timers, zero I/O, zero CJK literals.
// Models OperationPhase as a discriminated union so impossible combinations
// (e.g. sending=true with idle phase, or silent clearing of an in-flight op on coach disconnect)
// cannot be represented.
import type { MethodLibraryCoachEvent } from '../../lib/method-library/method-library-events.ts'
import type { methodLibrarySettlement } from '../../lib/method-library/method-library-operation-state.ts'

type MethodLibrarySettlement = ReturnType<typeof methodLibrarySettlement>
import {
  METHOD_LIBRARY_DEFAULT,
  METHOD_LIBRARY_REMOVE,
  METHOD_LIBRARY_TOOL,
} from '../contract/keys.ts'
import type {
  MethodLibraryLeaveStatus,
  MethodLibraryOperationRequest,
  Mode,
  PendingMethodOperation,
} from './model.ts'
import type { Draft } from './internal/views.tsx'

const METHOD_LIBRARY_TOOL_NAMES: readonly string[] = [
  METHOD_LIBRARY_TOOL,
  METHOD_LIBRARY_DEFAULT,
  METHOD_LIBRARY_REMOVE,
]

/** Single discriminated union representing the MethodLibrary write-operation lifecycle. */
export type OperationPhase =
  | { readonly phase: 'idle' }
  | { readonly phase: 'queued'; readonly request: MethodLibraryOperationRequest }
  | {
    readonly phase: 'preparing'
    readonly token: symbol
    readonly preflightMode: Mode
    readonly preflightDraftKey: string | null
    readonly isDraftBound: boolean
  }
  | {
    readonly phase: 'in-flight'
    readonly operation: PendingMethodOperation
    readonly savedDraft: Draft | null
  }
  | {
    readonly phase: 'unknown'
    readonly operation: PendingMethodOperation
  }

/** Shared frozen idle state sentinel. */
export const IDLE_OPERATION_PHASE: OperationPhase = Object.freeze({ phase: 'idle' })

/** True when any operation is queued, preparing, in-flight, or awaiting unknown resolution. */
export function isOperationLocked(phase: OperationPhase): boolean {
  return phase.phase !== 'idle'
}

/** True when leaving the tab must be hard-blocked (unknown allows confirm-discard; BUG-659). */
export function isOperationBusyForLeave(phase: OperationPhase): boolean {
  return phase.phase === 'queued' || phase.phase === 'preparing' || phase.phase === 'in-flight'
}

/** True when the UI submit/new buttons must stay disabled because work is active. */
export function isOperationSending(phase: OperationPhase): boolean {
  return phase.phase === 'queued' || phase.phase === 'preparing' || phase.phase === 'in-flight'
}

/** True when an in-flight write ended without authoritative confirmation. */
export function isOperationUnknown(phase: OperationPhase): boolean {
  return phase.phase === 'unknown'
}

/** Returns the active PendingMethodOperation if phase is in-flight or unknown. */
export function pendingOperationOf(phase: OperationPhase): PendingMethodOperation | null {
  return phase.phase === 'in-flight' || phase.phase === 'unknown' ? phase.operation : null
}

/** Returns the queued request waiting for coach readiness, if any. */
export function queuedRequestOf(phase: OperationPhase): MethodLibraryOperationRequest | null {
  return phase.phase === 'queued' ? phase.request : null
}

/** Derives Hub leave-guard verdict from OperationPhase and draft dirty flag. */
export function leaveStatusOf(phase: OperationPhase, dirty: boolean): MethodLibraryLeaveStatus {
  if (isOperationBusyForLeave(phase)) return 'blocked-saving'
  return dirty || isOperationUnknown(phase) ? 'confirm-discard' : 'allow'
}

/** Returns true when a draft-bound preparing save must abort because draft context changed (BUG-930). */
export function shouldAbandonDiscardedSave(
  phase: OperationPhase,
  current: { readonly draft: Draft | null; readonly mode: Mode; readonly draftKey: string | null },
): boolean {
  if (phase.phase !== 'preparing' || !phase.isDraftBound) return false
  return current.draft === null
    || current.mode !== phase.preflightMode
    || current.draftKey !== phase.preflightDraftKey
}

/** Returns true when draft changed after save started and must be preserved on verified settle (BUG-931). */
export function shouldPreserveChangedDraft(savedDraft: Draft | null, currentDraft: Draft | null): boolean {
  return currentDraft !== null && savedDraft !== null && currentDraft !== savedDraft
}

/** Transitions idle -> queued while waiting for coach mount/readiness. */
export function transitionOnQueue(phase: OperationPhase, request: MethodLibraryOperationRequest): OperationPhase {
  if (isOperationLocked(phase)) return phase
  return { phase: 'queued', request }
}

/** Transitions idle -> preparing before async preflight readLibrary/hash work. */
export function transitionOnPrepareStart(
  phase: OperationPhase,
  input: {
    readonly token: symbol
    readonly preflightMode: Mode
    readonly preflightDraftKey: string | null
    readonly isDraftBound: boolean
  },
): OperationPhase {
  if (isOperationLocked(phase)) return phase
  return {
    phase: 'preparing',
    token: input.token,
    preflightMode: input.preflightMode,
    preflightDraftKey: input.preflightDraftKey,
    isDraftBound: input.isDraftBound,
  }
}

/** Transitions preparing -> in-flight once preflight validates and matches token. */
export function transitionOnPreflightDone(
  phase: OperationPhase,
  token: symbol,
  operation: PendingMethodOperation,
  savedDraft: Draft | null,
): OperationPhase {
  if (phase.phase !== 'preparing' || phase.token !== token) return phase
  return { phase: 'in-flight', operation, savedDraft }
}

/** Releases a preparing phase back to idle if the token still owns it (BUG-397). */
export function transitionOnPrepareAbort(phase: OperationPhase, token: symbol): OperationPhase {
  if (phase.phase !== 'preparing' || phase.token !== token) return phase
  return IDLE_OPERATION_PHASE
}

/** Transitions in-flight -> idle (definitive failure) or unknown (uncertain delivery) (BUG-397 / BUG-1165). */
export function transitionOnSendFailed(
  phase: OperationPhase,
  operation: PendingMethodOperation,
  uncertain: boolean,
): OperationPhase {
  if (phase.phase !== 'in-flight' || phase.operation !== operation) return phase
  return uncertain ? { phase: 'unknown', operation } : IDLE_OPERATION_PHASE
}

/** Outcome of coach stream disconnect/error across all phases (BUG-401 / BUG-618 / BUG-822 / BUG-1027). */
export interface CoachDisconnectTransition {
  readonly next: OperationPhase
  readonly effect: 'none' | 'fail-queued' | 'refresh-unknown'
  readonly operation: PendingMethodOperation | null
}

/** Never silently clears an in-flight write on disconnect; promotes it to unknown and triggers disk refresh. */
export function transitionOnCoachDisconnect(phase: OperationPhase): CoachDisconnectTransition {
  if (phase.phase === 'in-flight') {
    return {
      next: { phase: 'unknown', operation: phase.operation },
      effect: 'refresh-unknown',
      operation: phase.operation,
    }
  }
  if (phase.phase === 'unknown') {
    return { next: phase, effect: 'refresh-unknown', operation: phase.operation }
  }
  if (phase.phase === 'queued') {
    return { next: IDLE_OPERATION_PHASE, effect: 'fail-queued', operation: null }
  }
  return { next: phase, effect: 'none', operation: null }
}

/** Outcome of reconciling a readLibrary settlement against the active operation. */
export interface SettleTransition {
  readonly next: OperationPhase
  readonly outcome: 'stale' | 'unknown' | 'verified' | 'rejected'
  readonly savedDraft: Draft | null
}

/** Applies verified/rejected/unknown settlement only if the operation still matches (BUG-595 / BUG-1165). */
export function transitionOnSettle(
  phase: OperationPhase,
  operation: PendingMethodOperation,
  settlement: MethodLibrarySettlement,
): SettleTransition {
  if ((phase.phase !== 'in-flight' && phase.phase !== 'unknown') || phase.operation !== operation) {
    return { next: phase, outcome: 'stale', savedDraft: null }
  }
  if (settlement === 'unknown') {
    return {
      next: { phase: 'unknown', operation },
      outcome: 'unknown',
      savedDraft: phase.phase === 'in-flight' ? phase.savedDraft : null,
    }
  }
  const savedDraft = phase.phase === 'in-flight' ? phase.savedDraft : null
  return {
    next: IDLE_OPERATION_PHASE,
    outcome: settlement === 'verified' ? 'verified' : 'rejected',
    savedDraft,
  }
}

/** Explicitly clears unknown phase back to idle after user acknowledgment. */
export function transitionOnAcknowledgeUnknown(phase: OperationPhase): OperationPhase {
  return phase.phase === 'unknown' ? IDLE_OPERATION_PHASE : phase
}

/** Mutable-free turn cursor for correlating watchCoach stream events with the active write operation. */
export interface CoachTurnState {
  readonly activeTurn: number | null
  readonly turnBaseRevision: number | null
  readonly turnAcceptedRevision: number | null
}

/** Action produced by classifying a single watchCoach event. */
export type CoachStreamDirective =
  | { readonly kind: 'none' }
  | { readonly kind: 'bind-turn'; readonly turn: number | null }
  | { readonly kind: 'bind-call'; readonly callId: string }
  | { readonly kind: 'settle-tool'; readonly failed: boolean; readonly result: unknown }
  | { readonly kind: 'settle-turn-end' }
  | { readonly kind: 'assistant-message'; readonly turn: number; readonly seq: number; readonly text: string }

/** Pure classifier for coach stream events: correlates requestId/turn/callId without touching React state. */
export function reduceCoachStreamEvent(
  turnState: CoachTurnState,
  event: MethodLibraryCoachEvent,
  pending: PendingMethodOperation | null,
  currentDraftRevision: number,
): { readonly turnState: CoachTurnState; readonly directive: CoachStreamDirective } {
  switch (event.kind) {
    case 'user-rpc':
      if (pending !== null && event.requestId === pending.requestId) {
        return { turnState, directive: { kind: 'bind-turn', turn: turnState.activeTurn } }
      }
      return { turnState, directive: { kind: 'none' } }
    case 'turn-start':
      return {
        turnState: {
          activeTurn: event.turn,
          turnBaseRevision: currentDraftRevision,
          turnAcceptedRevision: null,
        },
        directive: { kind: 'none' },
      }
    case 'tool-call':
      if (
        pending !== null
        && pending.turn === event.turn
        && event.args?.['operationId'] === pending.operationId
        && METHOD_LIBRARY_TOOL_NAMES.includes(event.name)
      ) {
        return { turnState, directive: { kind: 'bind-call', callId: event.callId } }
      }
      return { turnState, directive: { kind: 'none' } }
    case 'tool-result':
      if (pending !== null && pending.callId === event.callId) {
        return {
          turnState,
          directive: { kind: 'settle-tool', failed: event.failed, result: event.result },
        }
      }
      return { turnState, directive: { kind: 'none' } }
    case 'turn-end': {
      const nextTurnState: CoachTurnState = turnState.activeTurn === event.turn
        ? { activeTurn: null, turnBaseRevision: null, turnAcceptedRevision: null }
        : turnState
      return {
        turnState: nextTurnState,
        directive: pending !== null && pending.turn === event.turn
          ? { kind: 'settle-turn-end' }
          : { kind: 'none' },
      }
    }
    default:
      return {
        turnState,
        directive: {
          kind: 'assistant-message',
          turn: event.turn,
          seq: event.seq,
          text: event.text,
        },
      }
  }
}
