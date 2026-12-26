// unknown-readers 回归 — 外部数据边界（JSON / CLI / env / 子进程输出 / RPC 载荷）收窄的唯一正本。
//
// 为什么：ts-03 脚本面严格化时 40+ 份 `isRecord` / `textOf` 副本各自漂移（有的把数组当记录、
// 有的把对象 stringify 成 `[object Object]`），漂移后果是**静默错数据**而不是报错。本测试把每个
// reader 的判据（含非可序列化退空串）钉成可失败的事实：脚本面改回就地手写时差异在这里露出。
//
// 负例留证 2026-12-08：删掉 `isRecord` 的 `!Array.isArray(value)` → 「isRecord：数组不算记录」红；
// 去掉 `textOf` JSON 序列化外的 try/catch → 「textOf 族：循环引用」宽松版抛 TypeError 红；
// 把 `textOfStrict`/`textOfOrNull` 改成宽松版 → 严格面 `assert.throws` 红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  fieldOf, isRecord, numberOf, objectOf, recordOf, stringsOf, textOf,
  textOfOrNull, textOfStrict, textOfString, textOfStringOrEmpty,
} from '../../../checks/lib/shared/unknown-readers.ts'

/** 原型上的属性（`fieldOf` 必须按普通属性读取命中，而不是只认自有键）。 */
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
  // textOfStrict：与 textOf 同口径，差别只在「不可序列化 → 抛出」（见下一条测试）。
  assert.equal(textOfStrict('text'), 'text')
  assert.equal(textOfStrict(42), '42')
  assert.equal(textOfStrict(10n), '10')
  assert.equal(textOfStrict(null), '')
  assert.equal(textOfStrict(undefined), '')
  assert.equal(textOfStrict([1, 'a']), '[1,"a"]')
  assert.equal(textOfStrict({ a: 1, ok: true }), '{"a":1,"ok":true}')
  // textOfOrNull：null 保留 JSON 字面量；undefined 仍是「缺值」。
  assert.equal(textOfOrNull(null), 'null')
  assert.equal(textOfOrNull(undefined), '')
  assert.equal(textOfOrNull('text'), 'text')
  assert.equal(textOfOrNull(42), '42')
  // 标量也走 JSON（no null/undefined branch）：NaN/Infinity → `'null'`，BigInt 无 JSON 字面量 → 抛出
  // （都与 textOfStrict 的 String 分支不同；这两个分支是 textOfOrNull 的判据，改回 String 口径会在这里红）。
  assert.equal(textOfOrNull(Number.NaN), 'null')
  assert.equal(textOfOrNull(Number.POSITIVE_INFINITY), 'null')
  assert.throws(() => textOfOrNull(10n), TypeError)
  assert.equal(textOfOrNull({ a: 1 }), '{"a":1}')
  assert.equal(textOfOrNull([1, 'a']), '[1,"a"]')
  // textOfString / textOfStringOrEmpty：非字符串不转换（区分 undefined 与空串）。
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
  // 严格面：不吞数据（证据/校验面宁可炸也不把不可序列化载荷读成空正文）。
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
