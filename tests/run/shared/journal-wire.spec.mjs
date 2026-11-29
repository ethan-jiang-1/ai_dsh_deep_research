// journal-wire 回归 — journal wire 入参/正文解析共享核（R4 升级为 structured + fixtures/events + PBT）。
// 反证（2026-10-13 实录）：把 normalizeQueries 的空白剔除条件去掉 → 「空白项剔除」用例红；
// 把 argsObjectOf 的截断 catch 改为抛出 → 「截断 JSON」用例红；还原 → 全绿。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { toolCall, toolResult } from '../../fixtures/events.mjs'
import { argsObjectOf, argValueOf, normalizeQueries, contentTextParts } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'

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
