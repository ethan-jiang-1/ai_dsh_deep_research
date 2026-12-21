// version-range 子集回归 — pack engines.dsh 对照真实 vendor/dsh 版本与 semver PBT（R4 升级为 canonical）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { satisfiesVersion } from '../../../packages/deep-research-pack/src/lib/shared/version-range.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const RANGE = '>=0.3.0-rc.4 <0.4.0-0'

test('真实 pack engines.dsh 与 vendor/dsh 当前版本互相匹配且范围边界清晰', () => {
  const packPkgRaw: unknown = JSON.parse(readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'package.json'), 'utf8'))
  const vendorPkgRaw: unknown = JSON.parse(readFileSync(join(ROOT, 'vendor', 'dsh', 'package.json'), 'utf8'))
  if (typeof packPkgRaw !== 'object' || packPkgRaw === null || !('engines' in packPkgRaw)) {
    assert.fail('deep-research-pack package.json missing engines')
  }
  const engines = packPkgRaw.engines
  if (typeof engines !== 'object' || engines === null || !('dsh' in engines) || typeof engines.dsh !== 'string') {
    assert.fail('deep-research-pack package.json missing engines.dsh')
  }
  if (typeof vendorPkgRaw !== 'object' || vendorPkgRaw === null || !('version' in vendorPkgRaw) || typeof vendorPkgRaw.version !== 'string') {
    assert.fail('vendor/dsh package.json missing version')
  }
  assert.equal(engines.dsh, RANGE)
  assert.equal(
    satisfiesVersion(vendorPkgRaw.version, engines.dsh),
    true,
    `vendor/dsh ${vendorPkgRaw.version} 必须落在 engines.dsh 范围内`,
  )
})

test('范围：0.3.0-rc.4 至 0.3.0 稳定版放行；0.3.0-rc.1~3、0.2.x 与 0.4.0+ 拒绝', () => {
  for (const v of ['0.3.0-rc.4', '0.3.0']) {
    assert.equal(satisfiesVersion(v, RANGE), true, `${v} 应放行`)
  }
  for (const v of ['0.2.2-rc.5', '0.2.2', '0.2.3', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.4.0-rc.1', '0.4.0', '1.0.0']) {
    assert.equal(satisfiesVersion(v, RANGE), false, `${v} 应拒绝`)
  }
})

test('exact / caret / || / 非法范围', () => {
  assert.equal(satisfiesVersion('0.2.1-rc.2', '0.2.1-rc.2'), true)
  assert.equal(satisfiesVersion('0.2.1-rc.3', '0.2.1-rc.2'), false)
  assert.equal(satisfiesVersion('0.2.1-rc.3', '^0.2.1-rc.2'), true)
  assert.equal(satisfiesVersion('0.3.0-rc.1', '^0.2.1-rc.2'), false)
  assert.equal(satisfiesVersion('0.2.0-rc.2', '0.2.1-rc.2 || >=0.2.1-rc.3 <0.3.0'), false)
  assert.equal(satisfiesVersion('0.2.1-rc.3', '0.2.1-rc.2 || >=0.2.1-rc.3 <0.3.0'), true)
  assert.equal(satisfiesVersion('0.2.1-rc.2', 'not-a-range'), false)
  assert.equal(satisfiesVersion('not-a-version', RANGE), false)
})

// 负例留证 2026-12-21：BUG-908——caret 的 ^0.0.x 分支只比 minor 不比 patch，^0.0.3 错误接受 0.0.4/0.0.9。
test('BUG-908 caret ^0.0.x 必须同 patch：^0.0.3 拒 0.0.4/0.0.9', () => {
  assert.equal(satisfiesVersion('0.0.3', '^0.0.3'), true)
  assert.equal(satisfiesVersion('0.0.4', '^0.0.3'), false)
  assert.equal(satisfiesVersion('0.0.9', '^0.0.3'), false)
  assert.equal(satisfiesVersion('0.1.9', '^0.1.2'), true)
  assert.equal(satisfiesVersion('0.2.0', '^0.1.2'), false)
  assert.equal(satisfiesVersion('1.9.0', '^1.2.3'), true)
  assert.equal(satisfiesVersion('2.0.0', '^1.2.3'), false)
})

// 负例留证 2026-12-21：BUG-921——按空白切 token 后 `>=` 变独立 token，VERSION 正则又不收 `+build` → 合法 semver 判 false。
// 红配方：去掉 comparator-aware 分词与 build 组 → 下列 spaced/build 断言红。
test('BUG-921 satisfiesVersion：支持运算符后空格与 +build 元数据，负控不放宽', () => {
  assert.equal(satisfiesVersion('0.3.0', '>= 0.3.0'), true)
  assert.equal(satisfiesVersion('0.3.0+build.1', '>=0.3.0'), true)
  assert.equal(satisfiesVersion('0.3.0+build.1', '>= 0.3.0'), true)
  assert.equal(satisfiesVersion('0.3.0', '>=0.4.0'), false, '负控：不满足的范围仍拒')
  assert.equal(satisfiesVersion('0.3.0', '>= 0.4.0'), false, '负控：spaced 不满足仍拒')
  assert.equal(satisfiesVersion('0.3.0-rc.4', '>= 0.3.0-rc.4 < 0.4.0-0'), true)
  assert.equal(satisfiesVersion('0.0.4', '^0.0.3'), false, 'BUG-908 不回退')
  assert.equal(satisfiesVersion('0.0.3', '^0.0.3'), true, 'BUG-908 不回退')
})
