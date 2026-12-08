// errorDetailOf 失败详情折算（BUG-410；R4 升级为真实 Node OS ENOENT/JSON 拒绝结构测试）。
//
// 负例留证 2026-11-24：BUG-410——StartCard 曾用 `(error as Error).message`，字符串/结构化对象/
// 数字拒绝值都渲染「失败：undefined」。红配方：把该调用改回 `(error as Error).message`。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { errorDetailOf } from '../../../../packages/deep-research-pack/src/lib/shared/error-detail.ts'

test('Error 与真实系统 ENOENT/SyntaxError：保留可读错误而非 undefined', () => {
  assert.equal(errorDetailOf(new Error('boom')), 'boom')
  const unnamed = new Error('')
  unnamed.name = 'TypeError'
  assert.equal(errorDetailOf(unnamed), 'TypeError')
  const blank = new Error('')
  blank.name = ''
  assert.equal(errorDetailOf(blank, '未知失败'), '未知失败')

  const dir = mkdtempSync(join(tmpdir(), 'err-detail-'))
  try {
    assert.throws(() => readFileSync(join(dir, 'absent.json'), 'utf8'), (err) => {
      const detail = errorDetailOf(err)
      assert.ok(detail.includes('ENOENT') || detail.includes('absent.json'))
      return true
    })
    assert.throws(() => JSON.parse('{bad json'), (err) => {
      assert.ok(errorDetailOf(err).length > 3)
      return true
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('非 Error 拒绝值与空值：绝不返回 undefined/null 字面量', () => {
  assert.equal(errorDetailOf('EACCES: permission denied'), 'EACCES: permission denied')
  assert.equal(errorDetailOf({ code: 'EACCES', message: 'permission denied' }), 'permission denied')
  assert.equal(errorDetailOf({ code: 'EACCES' }), 'EACCES')
  assert.equal(errorDetailOf({ code: 42 }), '42')
  assert.equal(errorDetailOf(42), '42')
  assert.equal(errorDetailOf(false), 'false')
  for (const value of [undefined, null, '', '   ', {}, []]) {
    const detail = errorDetailOf(value)
    assert.equal(typeof detail, 'string')
    assert.notEqual(detail, '')
    assert.notEqual(detail, 'undefined')
    assert.notEqual(detail, 'null')
  }
  assert.equal(errorDetailOf(undefined, '未知失败'), '未知失败')
})
