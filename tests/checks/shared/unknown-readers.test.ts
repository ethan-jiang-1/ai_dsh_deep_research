// unknown-readers 回归 — 外部数据边界（JSON / CLI / env / 子进程输出 / RPC 载荷）收窄的唯一正本。
//
// 负例留证 2026-12-08：删掉 `isRecord` 的 `!Array.isArray(value)` → 「isRecord：数组不算记录」红；
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  fieldOf, isRecord, numberOf, objectOf, recordOf, stringsOf, textOf,
  textOfOrNull, textOfStrict, textOfString, textOfStringOrEmpty,
} from '../../../checks/lib/shared/unknown-readers.ts'
class InheritedHolder {
  get inherited(): string { return 'from-prototype' }
}
test('isRecord：普通对象算记录；数组 / null / 原始值不算', () => {
  assert.equal(isRecord({}), true)
  assert.equal(isRecord({ a: 1 }), true)
  assert.equal(isRecord(Object.create(null)), true)
  assert.equal(isRecord([]), false)
  assert.equal(isRecord([1, 2]), false)
  assert.equal(isRecord(null), false)
  assert.equal(isRecord(undefined), false)
  for (const rejected of ['text', 42, true]) assert.equal(isRecord(rejected), false)
})
test('recordOf：记录原样返回（同一引用）；非记录一律 null', () => {
  const record = { a: 1 }
  assert.equal(recordOf(record), record)
  assert.deepEqual(recordOf({ nested: { b: 2 } }), { nested: { b: 2 } })
  for (const rejected of [[], [1], null, undefined, 'text', 0, false]) assert.equal(recordOf(rejected), null)
})
// 负例留证 2026-12-08：把 `objectOf` 实现换成 `recordOf`（排除数组）→ 本测试数组两条断言红。
test('objectOf：非 null 对象与数组都原样（宽松版 recordOf）；null / 原始值 → null', () => {
  const record = { a: 1 }
  assert.equal(objectOf(record), record)
  const array = [1, 2]
  assert.equal(objectOf(array), array)
  const empty: unknown[] = []
  assert.equal(objectOf(empty), empty)
  for (const rejected of [null, undefined, 'text', 0, false]) assert.equal(objectOf(rejected), null)
})
test('fieldOf：命中自有字段与原型字段；非记录 / 缺键 → undefined', () => {
  assert.equal(fieldOf({ name: 'own' }, 'name'), 'own')
  assert.equal(fieldOf({ name: undefined }, 'name'), undefined)
  assert.equal(fieldOf(new InheritedHolder(), 'inherited'), 'from-prototype')
  assert.equal(fieldOf({}, 'absent'), undefined)
  for (const rejected of [null, undefined, 'text', 7, true, [1, 2]]) assert.equal(fieldOf(rejected, 'name'), undefined)
})
test('textOf 族：字符串原样；标量显式 String；空值按各成员口径；数组 / 对象走 JSON', () => {
  assert.equal(textOf('text'), 'text')
  assert.equal(textOf(42), '42')
  assert.equal(textOf(true), 'true')
  assert.equal(textOf(10n), '10')
  assert.equal(textOf(null), '')
  assert.equal(textOf(undefined), '')
  assert.equal(textOf([1, 'a']), '[1,"a"]')
  assert.equal(textOf({ a: 1, ok: true }), '{"a":1,"ok":true}')
  assert.equal(textOfStrict('text'), 'text')
  assert.equal(textOfStrict(42), '42')
  assert.equal(textOfStrict(10n), '10')
  assert.equal(textOfStrict(null), '')
  assert.equal(textOfStrict(undefined), '')
  assert.equal(textOfStrict([1, 'a']), '[1,"a"]')
  assert.equal(textOfStrict({ a: 1, ok: true }), '{"a":1,"ok":true}')
  assert.equal(textOfOrNull(null), 'null')
  assert.equal(textOfOrNull(undefined), '')
  assert.equal(textOfOrNull('text'), 'text')
  assert.equal(textOfOrNull(42), '42')
  assert.equal(textOfOrNull(Number.NaN), 'null')
  assert.equal(textOfOrNull(Number.POSITIVE_INFINITY), 'null')
  assert.throws(() => textOfOrNull(10n), TypeError)
  assert.equal(textOfOrNull({ a: 1 }), '{"a":1}')
  assert.equal(textOfOrNull([1, 'a']), '[1,"a"]')
  assert.equal(textOfString('text'), 'text')
  assert.equal(textOfString(''), '')
  for (const rejected of [42, true, null, undefined, { a: 1 }, [1]]) assert.equal(textOfString(rejected), undefined)
  assert.equal(textOfStringOrEmpty('text'), 'text')
  assert.equal(textOfStringOrEmpty(''), '')
  for (const rejected of [42, true, null, undefined, { a: 1 }, [1]]) assert.equal(textOfStringOrEmpty(rejected), '')
})
test('textOf 宽松 / 严格：不可序列化（循环引用）宽松退空串，严格抛出', () => {
  const circular: Record<string, unknown> = {}
  circular.self = circular
  assert.equal(textOf(circular), '')
  assert.equal(textOf({ nested: circular }), '')
  assert.throws(() => textOfStrict(circular), TypeError)
  assert.throws(() => textOfStrict({ nested: circular }), TypeError)
  assert.throws(() => textOfOrNull(circular), TypeError)
})
test('stringsOf：数组内只留字符串项；非数组 / 全非字符串 → 空数组', () => {
  assert.deepEqual(stringsOf(['a', 1, 'b', null, undefined, true]), ['a', 'b'])
  assert.deepEqual(stringsOf(['only']), ['only'])
  assert.deepEqual(stringsOf([1, null, {}]), [])
  assert.deepEqual(stringsOf([]), [])
  for (const rejected of ['text', 7, null, undefined, { a: 'b' }]) assert.deepEqual(stringsOf(rejected), [])
})
test('numberOf：有限数字与数字字符串；NaN / 无穷 / 空白 / 非数字 → null', () => {
  assert.equal(numberOf(42), 42)
  assert.equal(numberOf(0), 0)
  assert.equal(numberOf(-3.5), -3.5)
  assert.equal(numberOf('42.5'), 42.5)
  assert.equal(numberOf(' 7 '), 7)
  assert.equal(numberOf(Number.NaN), null)
  assert.equal(numberOf(Number.POSITIVE_INFINITY), null)
  assert.equal(numberOf(Number.NEGATIVE_INFINITY), null)
  assert.equal(numberOf(''), null)
  assert.equal(numberOf('   '), null)
  assert.equal(numberOf('abc'), null)
  for (const rejected of [null, undefined, true, false, {}, [], ['1']]) assert.equal(numberOf(rejected), null)
})
test('盘面正本：unknown-readers 真实消费 checks/root-layout.json 的 JSON 边界对象', () => {
  const parsed: unknown = JSON.parse(readFileSync(join(import.meta.dirname, '../../../checks/root-layout.json'), 'utf8'))
  assert.equal(isRecord(parsed), true)
  if (isRecord(parsed)) assert.equal(Array.isArray(parsed.entries), true)
})
