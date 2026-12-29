// Method Library operation snapshots describe desired effects independently of the Markdown writer.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  expectedMethodLibrarySnapshot,
  methodLibraryMatchesSnapshot,
  methodLibrarySettlement,
  shouldStartFreshDraftContext,
} from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-operation-state.ts'
import { methodLibraryCoachEventOf } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-events.ts'

const existing = '## Old〔默认偏好〕\n- 找来源: old source\n- 怎么核实: old verify\n- 报告怎么写: old report\n- 不承诺: old limit\n'
const entry = '## New\n- 找来源: new source\n- 怎么核实: new verify\n- 报告怎么写: new report\n- 不承诺: new limit'

test('ordinary save-as preserves the old default and leaves the new entry non-default', () => {
  const expected = expectedMethodLibrarySnapshot({ before: existing, action: 'save', name: 'New', entryText: entry })
  assert.ok(expected)
  assert.deepEqual(expected.map(({ name, isDefault }) => ({ name, isDefault })), [
    { name: 'Old', isDefault: true },
    { name: 'New', isDefault: false },
  ])
  assert.equal(methodLibraryMatchesSnapshot(`${existing}\n${entry}\n`, expected), true)
})

test('save-and-set-default selects the new entry and clears every earlier marker', () => {
  const expected = expectedMethodLibrarySnapshot({ before: existing, action: 'save-and-set-default', name: 'New', entryText: entry })
  assert.ok(expected)
  assert.deepEqual(expected.filter(({ isDefault }) => isDefault).map(({ name }) => name), ['New'])
})

test('clear-default and removal can leave a library with no default', () => {
  const cleared = expectedMethodLibrarySnapshot({ before: existing, action: 'clear-default' })
  assert.ok(cleared)
  assert.deepEqual(cleared.filter(({ isDefault }) => isDefault), [])
  const removed = expectedMethodLibrarySnapshot({ before: existing, action: 'remove', name: 'Old' })
  assert.ok(removed)
  assert.deepEqual(removed, [])
})

test('ordinary content edits preserve a default while save-as retains the original entry', () => {
  const sameTarget = expectedMethodLibrarySnapshot({ before: existing, action: 'save', name: 'Old', entryText: entry.replace('New', 'Old') })
  assert.ok(sameTarget)
  assert.equal(sameTarget[0]?.isDefault, true)
  const saveAs = expectedMethodLibrarySnapshot({ before: existing, action: 'save', name: 'New', entryText: entry })
  assert.ok(saveAs)
  assert.equal(saveAs[0]?.name, 'Old')
  assert.equal(saveAs[0]?.isDefault, true)
  assert.equal(saveAs[1]?.name, 'New')
  assert.equal(saveAs[1]?.isDefault, false)
})

test('only a matching successful tool result settles an operation', () => {
  assert.equal(methodLibrarySettlement({ outcome: 'tool-success', targetReached: true, unchanged: false, metadataMatches: true, callIdObserved: true }), 'verified')
  assert.equal(methodLibrarySettlement({ outcome: 'tool-success', targetReached: true, unchanged: false, metadataMatches: false, callIdObserved: true }), 'unknown')
  assert.equal(methodLibrarySettlement({ outcome: 'tool-success', targetReached: false, unchanged: false, metadataMatches: true, callIdObserved: true }), 'unknown')
  assert.equal(methodLibrarySettlement({ outcome: 'tool-success', targetReached: true, unchanged: false, metadataMatches: true, callIdObserved: false }), 'unknown')
})

test('tool errors reject only when the file stayed unchanged', () => {
  assert.equal(methodLibrarySettlement({ outcome: 'tool-error', targetReached: false, unchanged: true, metadataMatches: false, callIdObserved: true }), 'rejected')
  assert.equal(methodLibrarySettlement({ outcome: 'tool-error', targetReached: true, unchanged: false, metadataMatches: false, callIdObserved: true }), 'unknown')
  assert.equal(methodLibrarySettlement({ outcome: 'tool-error', targetReached: false, unchanged: true, metadataMatches: false, callIdObserved: false }), 'unknown')
})

test('turn end rejects only when no tool call was observed and the file is unchanged', () => {
  assert.equal(methodLibrarySettlement({ outcome: 'turn-end', targetReached: false, unchanged: true, metadataMatches: false, callIdObserved: false }), 'rejected')
  assert.equal(methodLibrarySettlement({ outcome: 'turn-end', targetReached: true, unchanged: false, metadataMatches: false, callIdObserved: false }), 'unknown')
  assert.equal(methodLibrarySettlement({ outcome: 'turn-end', targetReached: false, unchanged: true, metadataMatches: false, callIdObserved: true }), 'unknown')
})

test('manual refresh preserves unknown lock regardless of current target state', () => {
  assert.equal(methodLibrarySettlement({ outcome: 'refresh', targetReached: true, unchanged: false, metadataMatches: true, callIdObserved: true }), 'unknown')
  assert.equal(methodLibrarySettlement({ outcome: 'refresh', targetReached: false, unchanged: true, metadataMatches: false, callIdObserved: false }), 'unknown')
})

test('a resumed queued operation reuses its read-mode context', () => {
  assert.equal(shouldStartFreshDraftContext({ mode: 'read', draftKey: null, resume: false }), true)
  assert.equal(shouldStartFreshDraftContext({ mode: 'read', draftKey: 'draft-1', resume: false }), true)
  assert.equal(shouldStartFreshDraftContext({ mode: 'read', draftKey: 'draft-1', resume: true }), false)
  assert.equal(shouldStartFreshDraftContext({ mode: 'edit', draftKey: 'draft-1', resume: false }), false)
  assert.equal(shouldStartFreshDraftContext({ mode: 'new', draftKey: null, resume: false }), true)
})

test('ambiguous targets do not produce an expected success state', () => {
  assert.equal(expectedMethodLibrarySnapshot({
    before: `${existing}\n${existing.replace('Old', 'Old')}`,
    action: 'remove',
    name: 'Old',
  }), null)
})

// ── Method Library Coach 事件解码（自 method-library-events.spec.ts 零流失并入） ──

test('identifies owner prompt request IDs from durable user messages', () => {
  assert.deepEqual(methodLibraryCoachEventOf({
    type: 'user/message',
    data: { source: { kind: 'user', rpcId: 'request-1' }, content: [{ type: 'text', text: 'operation' }] },
  }), { kind: 'user-rpc', requestId: 'request-1' })
  assert.equal(methodLibraryCoachEventOf({
    type: 'user/message',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'manual prompt' }] },
  }), null)
})

test('reads live assistant text for draft fill', () => {
  assert.deepEqual(methodLibraryCoachEventOf({
    type: 'assistant/message',
    seq: 7,
    data: { turn: 2, message: { content: [{ type: 'text', text: '草稿' }, { type: 'reasoning', text: '隐藏' }] } },
  }), { kind: 'assistant-text', seq: 7, turn: 2, text: '草稿' })
  assert.equal(methodLibraryCoachEventOf({
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text: '草稿' }] } },
  }), null)
})

test('decodes a method tool call and correlates its result by callId', () => {
  const call = methodLibraryCoachEventOf({
    type: 'tool/call', data: { turn: 1, callId: 'call-1', name: 'method_library_upsert', arguments: '{"operationId":"op-1234567890123456"}' },
  })
  assert.deepEqual(call, { kind: 'tool-call', callId: 'call-1', turn: 1, name: 'method_library_upsert', args: { operationId: 'op-1234567890123456' } })
  const result = methodLibraryCoachEventOf({
    type: 'tool/result', data: { message: { source: { callId: 'call-1' }, isError: false }, meta: { operationId: 'op-1234567890123456' } },
  })
  assert.deepEqual(result, { kind: 'tool-result', callId: 'call-1', failed: false, result: { operationId: 'op-1234567890123456' } })
})

test('ignores prose confirmation as an operation result and safely rejects malformed events', () => {
  assert.deepEqual(methodLibraryCoachEventOf({
    type: 'assistant/message', seq: 9, data: { turn: 3, message: { content: [{ type: 'text', text: '已写入：方法' }] } },
  }), { kind: 'assistant-text', seq: 9, turn: 3, text: '已写入：方法' })
  assert.equal(methodLibraryCoachEventOf({ type: 'tool/result', data: { message: { source: { callId: '' } } } }), null)
  assert.deepEqual(methodLibraryCoachEventOf({ type: 'tool/call', data: { turn: 2, callId: 'call', name: 'x', arguments: '{bad' } }), {
    kind: 'tool-call', callId: 'call', turn: 2, name: 'x', args: null,
  })
  assert.deepEqual(methodLibraryCoachEventOf({ type: 'turn/start', data: { turn: 1 } }), { kind: 'turn-start', turn: 1 })
})
