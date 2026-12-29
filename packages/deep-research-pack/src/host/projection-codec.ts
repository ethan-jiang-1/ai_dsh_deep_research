/**
 * Host 投影编解码：`researchRun` 投影的严格 schema 校验、`ProjectionDefinition` 与冷事件重折快照。
 */
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import { toResearchRunStateSchema, toResearchRunViewSchema } from './dsh-seam.ts'
import {
  RESEARCH_RUN_PROJECTION_KEY,
  applyResearchRunEvent,
  foldResearchRunEvents,
  initialResearchRunState,
  projectResearchRunView,
  type PendingWriteRollback,
  type ResearchRunHitlKind,
  type ResearchRunPhase,
  type ResearchRunProjection,
  type ResearchRunProjectionState,
} from '../lib/events/research-projection.ts'
import { durableAgentPresetOf } from '../lib/events/journal-wire.ts'
import type { ProjectionSnapshotLike } from '../session-title-fallback.ts'

const VALID_PHASES: ReadonlySet<string> = new Set<ResearchRunPhase>(['idle', 'intake', 'running', 'hitl_pending', 'delivered'])
const VALID_HITL_KINDS: ReadonlySet<string> = new Set<ResearchRunHitlKind>(['hitl1', 'hitl2', 'other'])
const STATE_KEYS = new Set([
  'schemaVersion', 'writeSlug', 'readSlug', 'kickoffSeen', 'pendingAskCallId', 'hitlKind',
  'deliveredPath', 'cwd', 'deliveredTurn', 'reopenedAt', 'isSeeded', 'inheritedEventCount',
  'pendingWrite', 'pendingWrites', 'updatedAt',
])
const PENDING_WRITE_KEYS = new Set(['callId', 'writeSlug', 'readSlug', 'kickoffSeen', 'deliveredPath', 'deliveredTurn', 'reopenedAt'])
const VIEW_KEYS = new Set(['schemaVersion', 'slug', 'phase', 'hitlKind', 'deliveredPath', 'reopenedAt', 'isSeeded', 'updatedAt'])

function expectRecord(raw: unknown, allowedKeys: ReadonlySet<string>, label: string): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${label}: expected plain object`)
  }
  const rec = raw as Record<string, unknown>
  for (const key of Object.keys(rec)) {
    if (!allowedKeys.has(key)) throw new Error(`${label}: unexpected key "${key}"`)
  }
  return rec
}

function expectNullableNonEmptyString(value: unknown, field: string): string | null {
  if (value === null) return null
  if (typeof value === 'string' && value.length > 0) return value
  throw new Error(`researchRun.${field}: expected non-empty string or null`)
}

function expectNullableString(value: unknown, field: string): string | null {
  if (value === null || typeof value === 'string') return value
  throw new Error(`researchRun.${field}: expected string or null`)
}

function expectNullableTurn(value: unknown, field: string): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value
  throw new Error(`researchRun.${field}: expected non-negative integer or null`)
}

function expectTimestamp(value: unknown, field: string): number {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value
  throw new Error(`researchRun.${field}: expected non-negative safe integer`)
}

function expectOptionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'boolean') return value
  throw new Error(`researchRun.${field}: expected boolean`)
}

function parsePendingWrite(raw: unknown): PendingWriteRollback | undefined {
  if (raw === undefined || raw === null) return undefined
  const rec = expectRecord(raw, PENDING_WRITE_KEYS, 'researchRunState.pendingWrite')
  if (typeof rec.callId !== 'string') throw new Error('researchRunState.pendingWrite.callId: expected string')
  if (typeof rec.kickoffSeen !== 'boolean') throw new Error('researchRunState.pendingWrite.kickoffSeen: expected boolean')
  return {
    callId: rec.callId,
    writeSlug: expectNullableNonEmptyString(rec.writeSlug, 'pendingWrite.writeSlug'),
    readSlug: expectNullableNonEmptyString(rec.readSlug, 'pendingWrite.readSlug'),
    kickoffSeen: rec.kickoffSeen,
    deliveredPath: expectNullableNonEmptyString(rec.deliveredPath, 'pendingWrite.deliveredPath'),
    deliveredTurn: expectNullableTurn(rec.deliveredTurn, 'pendingWrite.deliveredTurn'),
    reopenedAt: expectNullableTurn(rec.reopenedAt, 'pendingWrite.reopenedAt'),
  }
}

function parseResearchRunState(raw: unknown): ResearchRunProjectionState {
  const rec = expectRecord(raw, STATE_KEYS, 'researchRunState')
  if (rec.schemaVersion !== 1) throw new Error('researchRunState.schemaVersion: expected 1')
  if (typeof rec.kickoffSeen !== 'boolean') throw new Error('researchRunState.kickoffSeen: expected boolean')
  const hitlKind = rec.hitlKind === null
    ? null
    : (typeof rec.hitlKind === 'string' && VALID_HITL_KINDS.has(rec.hitlKind) ? (rec.hitlKind as ResearchRunHitlKind) : null)
  if (rec.hitlKind !== null && hitlKind === null) throw new Error('researchRunState.hitlKind: invalid enum')
  const isSeeded = expectOptionalBoolean(rec.isSeeded, 'isSeeded')
  const inheritedEventCount = rec.inheritedEventCount === undefined
    ? undefined
    : expectTimestamp(rec.inheritedEventCount, 'inheritedEventCount')
  const pendingWrite = parsePendingWrite(rec.pendingWrite)
  const pendingWrites = rec.pendingWrites === undefined
    ? undefined
    : (Array.isArray(rec.pendingWrites)
      ? rec.pendingWrites.map((item) => {
        const parsed = parsePendingWrite(item)
        if (parsed === undefined) throw new Error('researchRunState.pendingWrites: expected object entries')
        return parsed
      })
      : (() => { throw new Error('researchRunState.pendingWrites: expected array') })())
  return {
    schemaVersion: 1,
    writeSlug: expectNullableNonEmptyString(rec.writeSlug, 'writeSlug'),
    readSlug: expectNullableNonEmptyString(rec.readSlug, 'readSlug'),
    kickoffSeen: rec.kickoffSeen,
    pendingAskCallId: expectNullableString(rec.pendingAskCallId, 'pendingAskCallId'),
    hitlKind,
    deliveredPath: expectNullableNonEmptyString(rec.deliveredPath, 'deliveredPath'),
    cwd: rec.cwd === undefined ? null : expectNullableNonEmptyString(rec.cwd, 'cwd'),
    deliveredTurn: expectNullableTurn(rec.deliveredTurn, 'deliveredTurn'),
    reopenedAt: expectNullableTurn(rec.reopenedAt, 'reopenedAt'),
    ...(isSeeded === undefined ? {} : { isSeeded }),
    ...(inheritedEventCount === undefined ? {} : { inheritedEventCount }),
    ...(pendingWrite === undefined ? {} : { pendingWrite }),
    ...(pendingWrites === undefined ? {} : { pendingWrites }),
    updatedAt: expectTimestamp(rec.updatedAt, 'updatedAt'),
  }
}

function parseResearchRunView(raw: unknown): ResearchRunProjection {
  const rec = expectRecord(raw, VIEW_KEYS, 'researchRunView')
  if (rec.schemaVersion !== 1) throw new Error('researchRunView.schemaVersion: expected 1')
  if (typeof rec.phase !== 'string' || !VALID_PHASES.has(rec.phase)) {
    throw new Error('researchRunView.phase: invalid phase')
  }
  const hitlKind = rec.hitlKind === null
    ? null
    : (typeof rec.hitlKind === 'string' && VALID_HITL_KINDS.has(rec.hitlKind) ? (rec.hitlKind as ResearchRunHitlKind) : null)
  if (rec.hitlKind !== null && hitlKind === null) throw new Error('researchRunView.hitlKind: invalid enum')
  const isSeeded = expectOptionalBoolean(rec.isSeeded, 'isSeeded')
  return {
    schemaVersion: 1,
    slug: expectNullableNonEmptyString(rec.slug, 'slug'),
    phase: rec.phase as ResearchRunPhase,
    hitlKind,
    deliveredPath: expectNullableNonEmptyString(rec.deliveredPath, 'deliveredPath'),
    reopenedAt: expectNullableTurn(rec.reopenedAt, 'reopenedAt'),
    ...(isSeeded === undefined ? {} : { isSeeded }),
    updatedAt: expectTimestamp(rec.updatedAt, 'updatedAt'),
  }
}

/** 宿主 `sessionProjections` 注册的 `researchRun` 投影定义。 */
export const researchRunProjectionDefinition = {
  key: RESEARCH_RUN_PROJECTION_KEY,
  stateVersion: 2,
  stateSchema: toResearchRunStateSchema(parseResearchRunState),
  init: (header, inheritedEventCount) => initialResearchRunState(header, inheritedEventCount),
  apply: (state, event) => applyResearchRunEvent(state, event),
  wire: {
    viewSchema: toResearchRunViewSchema(parseResearchRunView),
    view: projectResearchRunView,
  },
} satisfies ProjectionDefinition<typeof RESEARCH_RUN_PROJECTION_KEY, ResearchRunProjectionState>

/** 0.3.0 下从一段事件重折最小投影快照（替代已删 coldSnapshot 的安全前缀重建面）：只给标题/blank 判定用。 */
export function coldSnapshotFromEvents(
  header: SessionHeader,
  events: readonly SessionEvent[],
): ProjectionSnapshotLike {
  const folded = foldResearchRunEvents(events, header)
  let title: string | null = null
  const agentPreset = durableAgentPresetOf(events, header)
  let blank = true
  let lastPromptAt: number | null = null
  for (const event of events) {
    if (event.type === 'session/title' && typeof event.data.title === 'string' && event.data.title.trim().length > 0) {
      title = event.data.title
    }
    if (event.type === 'turn/start') blank = false
    if (event.type === 'user/message') {
      const msgSource: unknown = event.data.source
      if (typeof msgSource === 'object' && msgSource !== null && 'kind' in msgSource && msgSource.kind === 'user') {
        lastPromptAt = event.time
      }
    }
  }
  return {
    asOfSeq: events.length > 0 ? (events[events.length - 1]?.seq ?? -1) : -1,
    values: {
      [RESEARCH_RUN_PROJECTION_KEY]: folded,
      title,
      agentPreset,
      sessionListMetadata: { blank, lastPromptAt },
    },
  }
}
