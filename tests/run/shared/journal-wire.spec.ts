// journal-wire 回归 — journal wire 入参/正文解析共享核（R4 升级为 structured + fixtures/events + PBT）。
// 反证（2026-10-13 实录）：把 normalizeQueries 的空白剔除条件去掉 → 「空白项剔除」用例红；
// 把 argsObjectOf 的截断 catch 改为抛出 → 「截断 JSON」用例红；还原 → 全绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { toolCall, toolResult } from '../../fixtures/events.ts'
import {
  argsObjectOf,
  argValueOf,
  contentTextParts,
  durableAgentPresetOf,
  extractFetchedUrlsFromEvents,
  latestWriteBundleSlugOf,
  normalizeQueries,
  ownSessionEventsOf,
  OwnSessionJournal,
  toolWritePathsOf,
  writeBundleSlugsOf,
  WRITE_TOOLS,
} from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { extractApplyPatchOps, extractApplyPatchPaths } from '../../../packages/deep-research-pack/src/lib/events/patch-targets.ts'

test('argsObjectOf / argValueOf：对象直通 / 真实 toolCall JSON 串解析 / 截断前缀永不抛错', () => {
  assert.deepEqual(argsObjectOf({ a: 1 }), { a: 1 })
  assert.deepEqual(argsObjectOf('{"a": 1}'), { a: 1 })
  assert.equal(argsObjectOf('{"questions": [截断'), null)
  assert.equal(argsObjectOf('123'), null)
  assert.equal(argsObjectOf('null'), null)
  assert.equal(argsObjectOf(undefined), null)
  assert.deepEqual(argsObjectOf(['x']), ['x'])
  assert.deepEqual(argsObjectOf('["x"]'), ['x'])
  assert.equal(argValueOf({ queries: ['a'] }, 'queries') instanceof Array, true)
  assert.equal(argValueOf('{"url": "https://x"}', 'url'), 'https://x')
  assert.equal(argValueOf({ a: 1 }, 'missing'), null)
  assert.equal(argValueOf('{"url": "https://x 截断', 'url'), null)

  const wireCall = toolCall({ callId: 'call-9', name: 'web_search', arguments: { queries: ['DSH', 'eval'] }, time: 100 })
  assert.deepEqual(normalizeQueries(argValueOf(wireCall.data.arguments, 'queries')), ['DSH', 'eval'])
  const wireRes = toolResult({ callId: 'call-9', text: 'ok', time: 200 })
  assert.deepEqual(contentTextParts(wireRes.data.message.content), ['ok'])
})

test('normalizeQueries / contentTextParts 与任意截断 JSON PBT 不崩溃', () => {
  assert.deepEqual(normalizeQueries(['DSH', ' 深研 ', 42, '', '   ']), ['DSH', ' 深研 '])
  assert.deepEqual(normalizeQueries('not-array'), [])
  assert.deepEqual(normalizeQueries(undefined), [])
  const blocks = [
    { type: 'text', text: '第一条' },
    { type: 'image', url: 'x' },
    { type: 'text', text: '第二条' },
    '裸字符串项',
  ]
  assert.deepEqual(contentTextParts(blocks), ['第一条', '第二条'])
  assert.deepEqual(contentTextParts({ not: 'array' }), [])
  assert.deepEqual(contentTextParts(undefined), [])
  assert.deepEqual(contentTextParts([{ type: 'text', text: '' }]), [''])

  fc.assert(
    fc.property(fc.dictionary(fc.stringMatching(/^[a-z]{1,6}$/), fc.string()), fc.integer({ min: 0, max: 40 }), (rawObj, cut) => {
      const obj = Object.assign({}, rawObj)
      const encoded = JSON.stringify(obj)
      assert.deepEqual(argsObjectOf(encoded), obj)
      assert.doesNotThrow(() => argsObjectOf(encoded.slice(0, cut)))
    }),
    { numRuns: 50 },
  )
})

// 负例留证 2026-12-13：BUG-773 / BUG-774——WRITE_TOOLS 曾缺失 apply_patch 且手抄正则漏掉前导空白；
// 红配方：从 WRITE_TOOLS 删去 apply_patch 或退回旧正则 → 下方两项断言红。
test('toolWritePathsOf / extractApplyPatchOps：统一提取 write/edit/apply_patch 目标列表（BUG-773 / BUG-774）', () => {
  assert.equal(WRITE_TOOLS.has('apply_patch'), true)
  const patch = '<<\'EOF\'\n*** Begin Patch\n *** Update File: drt_demo/notes.md\n*** Move to: drt_demo/review.md\n@@\n-a\n+b\n*** Add File: drt_demo/evidence/e1.md\n+hi\n*** End Patch\nEOF'
  assert.deepEqual(extractApplyPatchOps(patch), [
    { kind: 'update', path: 'drt_demo/notes.md', moveTo: 'drt_demo/review.md' },
    { kind: 'add', path: 'drt_demo/evidence/e1.md' },
  ])
  assert.deepEqual(extractApplyPatchPaths(patch), ['drt_demo/notes.md', 'drt_demo/review.md', 'drt_demo/evidence/e1.md'])
  assert.deepEqual(toolWritePathsOf('apply_patch', JSON.stringify({ input: patch })), ['drt_demo/notes.md', 'drt_demo/review.md', 'drt_demo/evidence/e1.md'])
  assert.deepEqual(toolWritePathsOf('write', { file_path: 'drt_demo/a.md' }), ['drt_demo/a.md'])
})

test('durableAgentPresetOf：header init + selected last-wins，空串与缺失不捏造', () => {
  assert.equal(durableAgentPresetOf([]), null)
  assert.equal(durableAgentPresetOf([{ type: 'session', agentPreset: 'lead' }]), 'lead')
  assert.equal(durableAgentPresetOf([{ type: 'session' }, { type: 'agent-preset/selected', data: { agentPreset: 'critic' } }]), 'critic')
  assert.equal(durableAgentPresetOf([
    { type: 'session', agentPreset: 'lead' },
    { type: 'agent-preset/selected', data: { agentPreset: 'critic' } },
    { type: 'agent-preset/selected', data: { agentPreset: '' } },
  ]), 'critic', '空串不得抹掉已有 durable preset')
  assert.equal(durableAgentPresetOf(
    [{ type: 'agent-preset/selected', data: { agentPreset: 'analyst' } }],
    { agentPreset: 'lead' },
  ), 'analyst', '显式 initialHeader 被后续 selected 覆盖')
})

test('ownSessionEventsOf：非 seeded 原样透传；seeded/rewind 按 end-seed 切分，缺标记 fail-closed 返回空', () => {
  const plain = [{ type: 'session', id: 's1' }, { type: 'turn/start' }]
  assert.deepEqual(ownSessionEventsOf(plain), plain)

  const seededWithEnd = [
    { type: 'session', id: 's2', isSeeded: true },
    { type: 'tool/call', data: { name: 'ask_user_question' } },
    { type: 'session/end-seed', data: { inherited: true } },
    { type: 'turn/start' },
  ]
  assert.deepEqual(ownSessionEventsOf(seededWithEnd), [{ type: 'turn/start' }])

  const seededMissingEnd = [
    { type: 'session', id: 's3', isSeeded: true },
    { type: 'tool/call', data: { name: 'ask_user_question' } },
  ]
  assert.deepEqual(ownSessionEventsOf(seededMissingEnd), [], '缺 end-seed 必须 fail-closed 返回 []')

  const rewindWithEnd = [
    { type: 'session', id: 's4', origin: 'rewind' },
    { type: 'tool/call', data: { name: 'ask_user_question' } },
    { type: 'session/end-seed', data: { inherited: true } },
    { type: 'user/message' },
  ]
  assert.deepEqual(ownSessionEventsOf(rewindWithEnd), [{ type: 'user/message' }])
})

// 负例留证 2026-12-22：BUG-1008 — 多层 fork/rewind 含多个 session/end-seed { inherited: true } 时须取最后一个标记。
test('BUG-1008 ownSessionEventsOf：多层 seeded 会话按最后一个 session/end-seed { inherited: true } 截断', () => {
  const nested = [
    { type: 'session', isSeeded: true },
    { type: 'user/message', id: 'ancestor' },
    { type: 'session/end-seed', data: { inherited: true } },
    { type: 'user/message', id: 'parent-only' },
    { type: 'session/end-seed', data: { inherited: true } },
    { type: 'user/message', id: 'child-own' },
  ]
  assert.deepEqual(ownSessionEventsOf(nested), [{ type: 'user/message', id: 'child-own' }])
})

// 负例留证 2026-12-23：BUG-1155 / BUG-1166 — 重复键/原型链键防护与 multiedit.edits[] 写目标抽取。
test('BUG-1155: journal-wire rejects duplicate JSON keys and prototype lookups', async () => {
  const { classifyHitlCard } = await import('../../../packages/deep-research-pack/src/lib/events/journal-wire.ts')
  assert.equal(classifyHitlCard('{"questions":[{"id":"hitl2_delivery"}],"questions":[{"id":"research_type"}]}'), 'clarification')
  assert.equal(argValueOf({}, 'toString'), null)
  assert.equal(argValueOf({}, 'constructor'), null)
})

test('BUG-1166: toolWritePathsOf extracts targets from multiedit args.edits[]', () => {
  assert.deepEqual(toolWritePathsOf('multiedit', {
    edits: [{ file_path: 'drt_demo/final/v1.md', old_string: 'a', new_string: 'b' }, { path: 'drt_demo/review/readiness.json' }],
  }), ['drt_demo/final/v1.md', 'drt_demo/review/readiness.json'])
})

test('OwnSessionJournal：编译期拒绝裸 events/伪造对象，运行期默认裁除 seeded/nested/rewind 继承前缀', () => {
  const inheritedWrite = toolCall({ callId: 'old-w', name: 'write', arguments: { file_path: 'drt_old/run.md' }, time: 1 })
  const inheritedWriteRes = toolResult({ callId: 'old-w', text: 'ok', time: 2 })
  const inheritedFetch = toolCall({ callId: 'old-f', name: 'web_fetch', arguments: { url: 'https://old.example/a' }, time: 3 })
  const inheritedFetchRes = toolResult({ callId: 'old-f', text: 'Fetched https://old.example/a\nok', time: 4 })
  const ownWrite = toolCall({ callId: 'own-w', name: 'write', arguments: { file_path: 'drt_own/run.md' }, time: 5 })
  const ownWriteRes = toolResult({ callId: 'own-w', text: 'ok', time: 6 })
  const ownFetch = toolCall({ callId: 'own-f', name: 'web_fetch', arguments: { url: 'https://own.example/b' }, time: 7 })
  const ownFetchRes = toolResult({ callId: 'own-f', text: 'Fetched https://own.example/b\nok', time: 8 })
  const seedEnd = { type: 'session/end-seed', data: { inherited: true } }
  const slugRe = /^[a-z0-9][a-z0-9._-]*$/i

  // 非 seeded（显式传 null header）透传全部事件
  const plain = OwnSessionJournal.of([inheritedWrite, inheritedWriteRes], null)
  assert.equal(latestWriteBundleSlugOf(plain, slugRe), 'old')
  assert.deepEqual([...writeBundleSlugsOf(plain, slugRe)], ['old'])

  // 多层 seeded：取最后一个 session/end-seed { inherited: true } 之后
  const nested = OwnSessionJournal.of(
    [inheritedWrite, inheritedWriteRes, inheritedFetch, inheritedFetchRes, seedEnd, ownWrite, ownWriteRes, seedEnd, ownFetch, ownFetchRes],
    { isSeeded: true },
  )
  assert.equal(latestWriteBundleSlugOf(nested, slugRe), undefined)
  assert.deepEqual([...writeBundleSlugsOf(nested, slugRe)], [])
  assert.deepEqual([...extractFetchedUrlsFromEvents(nested).fetchedOk], ['https://own.example/b'])

  // seeded 缺 end-seed：fail-closed 为空
  const missingEnd = OwnSessionJournal.of([inheritedWrite, inheritedWriteRes], { isSeeded: true })
  assert.deepEqual(missingEnd.ownEvents, [])
  assert.equal(latestWriteBundleSlugOf(missingEnd, slugRe), undefined)

  // rewind + end-seed：仅保留 rewind 之后本会话事件
  const rewound = OwnSessionJournal.of([inheritedWrite, inheritedWriteRes, seedEnd, ownWrite, ownWriteRes], { origin: 'rewind' })
  assert.equal(latestWriteBundleSlugOf(rewound, slugRe), 'own')
  assert.deepEqual([...writeBundleSlugsOf(rewound, slugRe)], ['own'])

  // 编译期防线：漏传 header、裸数组或结构伪造对象均被 TypeScript 拒绝
  const checkCompileTimeGuard = () => {
    // @ts-expect-error header 必填（即使无头也必须显式传 null）
    OwnSessionJournal.of([ownWrite])
    // @ts-expect-error 下游不再接受裸 events[]
    latestWriteBundleSlugOf([ownWrite, ownWriteRes], slugRe)
    // @ts-expect-error #ownEvents 私有字段使普通对象无法冒充 OwnSessionJournal
    writeBundleSlugsOf({ ownEvents: [ownWrite, ownWriteRes] }, slugRe)
    // @ts-expect-error extractFetchedUrlsFromEvents 亦只接受 OwnSessionJournal
    extractFetchedUrlsFromEvents([ownFetch, ownFetchRes])
  }
  assert.equal(typeof checkCompileTimeGuard, 'function')
})
