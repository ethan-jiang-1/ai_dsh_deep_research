// version-range 子集回归 — pack engines.dsh 对照真实 vendor/dsh 版本与 semver PBT（R4 升级为 canonical）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { satisfiesVersion } from '../../../packages/deep-research-pack/scripts/lib/version-range.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const RANGE = '>=0.2.1-rc.2 <=0.2.1-rc.5'

test('真实 pack engines.dsh 与 vendor/dsh 当前版本互相匹配且范围边界清晰', () => {
  const packPkg = JSON.parse(readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'package.json'), 'utf8'))
  const vendorPkg = JSON.parse(readFileSync(join(ROOT, 'vendor', 'dsh', 'package.json'), 'utf8'))
  assert.equal(packPkg.engines?.dsh, RANGE)
  assert.equal(satisfiesVersion(vendorPkg.version, packPkg.engines.dsh), true, `vendor/dsh ${vendorPkg.version} 必须落在 engines.dsh 范围内`)
})

test('范围：已测 rc.2–rc.5 放行；rc.1 与 0.2.x 稳定版拒绝（未做首屏/客户端证据）', () => {
  for (const v of ['0.2.1-rc.2', '0.2.1-rc.3', '0.2.1-rc.4', '0.2.1-rc.5']) {
    assert.equal(satisfiesVersion(v, RANGE), true, `${v} 应放行`)
  }
  for (const v of ['0.2.0-rc.2', '0.2.1-rc.1', '0.2.1', '0.2.2', '0.3.0', '0.3.0-rc.1', '1.0.0']) {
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
