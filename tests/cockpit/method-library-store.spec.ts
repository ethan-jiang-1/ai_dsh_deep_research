// method-library-store.spec.ts — Pure Node unit tests for Layer-0 MethodLibraryStore (zero jsdom).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { createMethodLibraryStore } from '../../packages/deep-research-pack/src/client/method-library/store.ts'
import type { MethodLibraryReadResult } from '../../packages/deep-research-pack/src/lib/method-library/method-library-read.ts'
import { methodLibraryEntryHash } from '../../packages/deep-research-pack/src/lib/method-library/method-library-hash.ts'
import { renderLibraryEntry } from '../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'

const sid = (value: string): SessionId => value as SessionId
const tStub: TranslateNS<'deepResearchPack'> = ((key: string, params?: Record<string, unknown>) => (
  params === undefined ? key : `${key}:${JSON.stringify(params)}`
)) as TranslateNS<'deepResearchPack'>

const SAMPLE_LIBRARY = renderLibraryEntry({
  name: 'alpha-method',
  meta: { summary: 'First test method', whenToUse: 'Unit tests' },
  sections: {
    source: 'official docs',
    verify: 'cross-check two sources',
    report: 'concise memo',
    limit: 'public sources only',
  },
  provenance: null,
})

function makeStore(overrides: Partial<Parameters<typeof createMethodLibraryStore>[0]> = {}) {
  let disk: MethodLibraryReadResult = { kind: 'ok', text: SAMPLE_LIBRARY }
  const sent: Array<{ sessionId: SessionId; text: string; requestId?: string }> = []
  const store = createMethodLibraryStore({
    sessionId: sid('lead-1'),
    t: tStub,
    readLibrary: async () => disk,
    sendCoach: async (sessionId, text, requestId) => {
      sent.push({ sessionId, text, ...(requestId === undefined ? {} : { requestId }) })
      return { ok: true }
    },
    listDir: async (_sid, path) => (path === '.' ? [{ type: 'directory', name: 'drt_demo' }] : []),
    readPreview: async () => ({ kind: 'absent' }),
    ...overrides,
  })
  return {
    store,
    sent,
    setDisk: (next: MethodLibraryReadResult) => { disk = next },
  }
}

test('MethodLibraryStore: immutable snapshot contract, subscribe notifications, and load/filter/select', async () => {
  const { store } = makeStore()
  const snap0 = store.getSnapshot()
  assert.equal(store.getSnapshot(), snap0, 'unchanged state must preserve snapshot reference')

  let notifications = 0
  const unsub = store.subscribe(() => { notifications += 1 })

  const controller = new AbortController()
  await store.load(controller.signal)
  controller.abort()

  const snap1 = store.getSnapshot()
  assert.notEqual(snap1, snap0)
  assert.ok(notifications > 0)
  assert.equal(snap1.loadState, 'ok')
  assert.equal(snap1.entries.length, 1)
  assert.equal(snap1.selected?.name, 'alpha-method')

  store.setQuery('no-such-method')
  assert.equal(store.getSnapshot().filtered.length, 0)
  store.setQuery('alpha')
  assert.equal(store.getSnapshot().filtered.length, 1)

  const countBeforeUnchanged = notifications
  store.setQuery('alpha')
  assert.equal(notifications, countBeforeUnchanged, 'no-op setQuery must not notify')

  unsub()
  store.setQuery('')
  assert.equal(notifications, countBeforeUnchanged, 'unsubscribed listener must not fire')
  store.dispose()
})

test('MethodLibraryStore: draft lifecycle, manual tracking, coach fill, undo, and leave guard', async () => {
  const { store } = makeStore()
  const controller = new AbortController()
  await store.load(controller.signal)
  controller.abort()

  assert.equal(store.leaveStatus(), 'allow')
  store.beginNew()
  assert.equal(store.getSnapshot().mode, 'new')
  assert.equal(store.getSnapshot().workbenchStage, 'source')
  assert.equal(store.getSnapshot().selectedName, null)

  store.startBlank()
  assert.equal(store.getSnapshot().workbenchStage, 'interview')
  store.onNameChange('beta-method')
  assert.equal(store.getSnapshot().dirty, true)
  assert.equal(store.leaveStatus(), 'confirm-discard')
  assert.equal(store.getSnapshot().manual.has('name'), true)

  const revBeforeCoach = store.getSnapshot().draftRevision
  store.onCoachReady(sid('coach-1'))
  store.onWatchReady()
  store.onCoachEvent({ kind: 'turn-start', turn: 1 })
  const coachDraftText = renderLibraryEntry({
    name: 'coach-should-not-overwrite-manual',
    sections: {
      source: 'primary filings',
      verify: 'independent audit',
      report: 'structured brief',
      limit: 'lagging quarterly data',
    },
    provenance: null,
  })
  store.onCoachEvent({
    kind: 'assistant-message',
    turn: 1,
    seq: 1,
    text: `\`\`\`method-draft\n${coachDraftText}\n\`\`\``,
  })

  const afterCoach = store.getSnapshot()
  assert.equal(afterCoach.draft?.name, 'beta-method', 'manual field must be preserved on coach fill')
  assert.equal(afterCoach.draft?.sections.source, 'primary filings')
  assert.ok(afterCoach.draftRevision > revBeforeCoach)

  store.undoCoach()
  assert.equal(store.getSnapshot().draft?.sections.source, null)
  store.dispose()
})

test('MethodLibraryStore: write operation queue, disconnect -> unknown, and verified settle', async () => {
  const { store, sent, setDisk } = makeStore()
  const controller = new AbortController()
  await store.load(controller.signal)
  controller.abort()

  store.beginEdit(store.getSnapshot().entries[0]!)
  store.onCoachReady(sid('coach-op'))
  store.onWatchReady()
  store.updateSection('source', 'updated primary source')

  await store.save(false)
  assert.equal(sent.length, 1)
  assert.equal(store.getSnapshot().sending, true)
  assert.equal(store.leaveStatus(), 'blocked-saving')
  assert.ok(store.getSnapshot().pendingOperation !== null)

  // Coach disconnect must promote in-flight write to unknown (never silently clear).
  store.onWatchReset('socket lost')
  assert.equal(store.getSnapshot().operationUnknown, true)
  assert.equal(store.leaveStatus(), 'confirm-discard')

  // Verify hash helper stays usable & manual acknowledge unlocks workbench.
  assert.equal(typeof (await methodLibraryEntryHash('x')), 'string')
  setDisk({ kind: 'ok', text: SAMPLE_LIBRARY.replace('official docs', 'updated primary source') })
  store.acknowledgeUnknown()
  assert.equal(store.getSnapshot().operationUnknown, false)
  assert.equal(store.getSnapshot().operationPhase.phase, 'idle')
  store.dispose()
})
