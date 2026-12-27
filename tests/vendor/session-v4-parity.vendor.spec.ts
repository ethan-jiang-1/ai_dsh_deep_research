// session-v4-parity.vendor.spec.ts — DSH V4 会话格式真源差分（Issue 3 / A1）。
//
// 直调 vendor/dsh/packages/session/session-format-v3-to-v4/src/validation.ts：
// appendFallbackSessionTitle 产出的 fallback 标题与 buildProjectionSafeEvents 的冷恢复安全前缀，
// 都必须在 vendor 原生 restoreReleasedV4Artifact 下通过；畸形 header 与缺字段 artifact 必须被拒。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { KNOWN_SESSION_EVENT_TYPES, SessionId } from '../../vendor/dsh/packages/core/session/src/index.ts'
import { createDetachedSession } from '../pack/detached-session-helpers.ts'
import { createUserMessage } from '../../vendor/dsh/packages/llm/llm/src/index.ts'
import type { SessionFormatArtifact } from '../../vendor/dsh/packages/session/session-format/src/types.ts'
import { assertReleasedV4Header, restoreReleasedV4Artifact } from '../../vendor/dsh/packages/session/session-format-v3-to-v4/src/validation.ts'
import { appendFallbackSessionTitle } from '../../packages/deep-research-pack/src/host/dsh-seam.ts'
import { buildProjectionSafeEvents } from '../../packages/deep-research-pack/src/session-log-fallback.ts'

const HEADER = {
  version: 4 as const,
  id: 's-v4-parity',
  createdAt: 1000,
  cwd: '/tmp/ws',
  isSeeded: false,
  delegationDepth: 0,
  agentPreset: 'lead',
}

function artifactOfJson(header: unknown, events: readonly unknown[], inheritedEventCount = 0): SessionFormatArtifact {
  return JSON.parse(JSON.stringify({ header, inheritedEventCount, events })) as SessionFormatArtifact
}

test('appendFallbackSessionTitle 的 session/title 在 vendor V4 restore 下合法；空会话不写非法标题', () => {
  const live = createDetachedSession('v4-parity-live', [], { ...HEADER, id: SessionId('v4-parity-live') })
  const message = createUserMessage({
    content: [{ type: 'text', text: 'Parity title' }],
    source: { kind: 'user' },
  })
  live.append('user/message', message, { surfaceOp: 'append' })
  assert.equal(appendFallbackSessionTitle(live, 'Parity Title'), true)
  const title = live.snapshotEvents().find(event => event.type === 'session/title')
  const titleData: unknown = title?.data
  const titleSeqs: unknown = typeof titleData === 'object' && titleData !== null ? Reflect.get(titleData, 'messageSeqs') : undefined
  const titleSource: unknown = typeof titleData === 'object' && titleData !== null ? Reflect.get(titleData, 'source') : undefined
  const userSeq = live.snapshotEvents().find(event => event.type === 'user/message')?.seq
  assert.equal(typeof userSeq, 'number')
  assert.deepEqual(titleSeqs, [userSeq])
  assert.equal(typeof titleSource === 'object' && titleSource !== null ? Reflect.get(titleSource, 'kind') : undefined, 'fallback')
  assert.doesNotThrow(() => restoreReleasedV4Artifact(artifactOfJson(live.header, live.snapshotEvents()), KNOWN_SESSION_EVENT_TYPES))

  const empty = createDetachedSession('v4-parity-empty', [], { ...HEADER, id: SessionId('v4-parity-empty') })
  assert.equal(appendFallbackSessionTitle(empty, 'No user message'), false, '无 user/message 时不得写非法 fallback 标题')
  assert.equal(empty.snapshotEvents().some(event => event.type === 'session/title'), false)
})

test('buildProjectionSafeEvents 的冷恢复前缀通过 vendor V4 restore；缺 source 的旧 user 消息补齐且 seq 稠密', () => {
  const message = createUserMessage({
    content: [{ type: 'text', text: 'Cold recovery' }],
    source: { kind: 'user' },
  })
  const safe = buildProjectionSafeEvents(HEADER, [
    { type: 'user/message', seq: 0, time: 1000, data: message },
    { type: 'user/message', seq: 1, time: 1100, data: { id: 'u-legacy', role: 'user', content: [{ type: 'text', text: 'legacy without source' }] } },
    { type: 'turn/start', seq: 2, time: 1200, data: { turn: 1 } },
    { type: 'turn/end', seq: 3, time: 1300, data: { turn: 1, reason: { kind: 'completed' } } },
  ], true)
  assert.deepEqual(safe.map(event => event.seq), safe.map((_event, index) => index), 'safe 事件 seq 必须从 0 稠密')
  const legacy = safe.find(event => event.type === 'user/message' && event.seq === 1)
  const legacyData: unknown = legacy?.data
  const legacySource: unknown = typeof legacyData === 'object' && legacyData !== null ? Reflect.get(legacyData, 'source') : undefined
  assert.equal(typeof legacySource === 'object' && legacySource !== null ? Reflect.get(legacySource, 'kind') : undefined, 'user', '旧 user/message 缺 source 必须补齐 { kind: user }')
  const safeTitle = safe.find(event => event.type === 'session/title')
  assert.ok(safeTitle !== undefined, 'appendFallbackTitle=true 时必须合成标题')
  assert.doesNotThrow(() => restoreReleasedV4Artifact(artifactOfJson(HEADER, safe), KNOWN_SESSION_EVENT_TYPES))
})

test('vendor V4 边界负控：v3 header / 缺必填字段 / 缺 events 的 artifact 必须被拒', () => {
  assert.doesNotThrow(() => { assertReleasedV4Header(HEADER) })
  assert.throws(() => { assertReleasedV4Header({ ...HEADER, version: 3 }) }, /v4 header/)
  const withoutSeeded: Record<string, unknown> = { ...HEADER }
  delete withoutSeeded.isSeeded
  assert.throws(() => { assertReleasedV4Header(withoutSeeded) }, /lacks required field isSeeded/)
  assert.throws(
    () => { restoreReleasedV4Artifact(artifactOfJson({ ...HEADER, cwd: 'relative' }, []), KNOWN_SESSION_EVENT_TYPES) },
    /cwd must be absolute/,
  )
  assert.throws(
    () => { restoreReleasedV4Artifact(artifactOfJson(HEADER, [{ type: 'user/message', seq: 5, time: 1, data: {} }]), KNOWN_SESSION_EVENT_TYPES) },
    /not dense/,
  )
})
