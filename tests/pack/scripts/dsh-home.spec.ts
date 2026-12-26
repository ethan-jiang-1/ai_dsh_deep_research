// dsh-home 解析件 — pack 的 scaffold/preflight 与 DSH 上游 util/home-paths 差分契约（R4）。
// 反证：把空白/空串当普通相对路径、或漏掉 ~ 展开 → 与上游 resolveDshHome 差分即红。
//
// 判据来源（真实 DSH 权威差分）：vendor/dsh/packages/util/home-paths/src/index.ts 的
// resolveDshHome / expandHomePath：全空白视为未设置，~ / ~/ / ~\ 展开，其余原样 resolve。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import fc from 'fast-check'
import { expandHomePath, resolveDshHome } from '../../../packages/deep-research-pack/src/doctor/dsh-home.ts'
import { resolveDshHome as settingsResolveDshHome } from '../../../packages/deep-research-pack/src/startup/settings.ts'
import {
  expandHomePath as vendorExpandHomePath,
  resolveDshHome as vendorResolveDshHome,
} from '../../../vendor/dsh/packages/util/home-paths/src/index.ts'

const HOME = '/tmp/dsh-home-fixture'

test('expandHomePath：~ / ~/ / ~\\ 展开，其他原样', () => {
  assert.equal(expandHomePath('~', HOME), HOME)
  assert.equal(expandHomePath('~/research', HOME), `${HOME}/research`)
  assert.equal(expandHomePath('~\\research', HOME), `${HOME}/research`)
  assert.equal(expandHomePath('~other', HOME), '~other', '只有 ~ 或 ~/、~\\ 前缀才展开')
  assert.equal(expandHomePath('/absolute/path', HOME), '/absolute/path')
  assert.equal(expandHomePath('relative/path', HOME), 'relative/path')
})

test('resolveDshHome：未设置、空串、全空白都回落到 <home>/.dsh', () => {
  assert.equal(resolveDshHome({}, HOME), resolve(HOME, '.dsh'))
  assert.equal(resolveDshHome({ DSH_HOME: '' }, HOME), resolve(HOME, '.dsh'))
  assert.equal(resolveDshHome({ DSH_HOME: '   ' }, HOME), resolve(HOME, '.dsh'))
})

test('resolveDshHome：~ 展开与绝对路径', () => {
  assert.equal(resolveDshHome({ DSH_HOME: '~/custom home' }, HOME), resolve(HOME, 'custom home'))
  assert.equal(resolveDshHome({ DSH_HOME: '~' }, HOME), resolve(HOME))
  assert.equal(resolveDshHome({ DSH_HOME: '/var/dsh-home' }, HOME), '/var/dsh-home')
})

test('resolveDshHome：相对路径与空白边界与上游 DSH util/home-paths 差分一致（PBT）', () => {
  assert.equal(resolveDshHome({ DSH_HOME: 'relative-home' }, HOME), resolve(process.cwd(), 'relative-home'))
  assert.equal(resolveDshHome({ DSH_HOME: ' ~/custom' }, HOME), resolve(process.cwd(), ' ~/custom'))

  const realHome = vendorResolveDshHome(undefined, {})
  const realRoot = vendorExpandHomePath('~')
  assert.equal(resolveDshHome({}, realRoot), realHome)

  const pathArb = fc.oneof(
    fc.constant(undefined),
    fc.constant(''),
    fc.constant('   '),
    fc.constant('~'),
    fc.constant('~/dsh-sub'),
    fc.constant('~\\win-sub'),
    fc.constant(' ~/lead-space'),
    fc.stringMatching(/^[a-z0-9_-]{1,12}(\/[a-z0-9_-]{1,8})?$/),
  )
  fc.assert(
    fc.property(pathArb, (val) => {
      const env = val === undefined ? {} : { DSH_HOME: val }
      assert.equal(resolveDshHome(env, realRoot), vendorResolveDshHome(undefined, env))
    }),
    { numRuns: 60 },
  )
})

// 负例留证 2026-12-23：BUG-1174 — doctor 与 startup 的 resolveDshHome 对齐填充 DSH_HOME 与空 HOME。
test('BUG-1174: doctor and startup resolveDshHome agree on padded DSH_HOME and empty HOME', () => {
  const expectedPadded = resolveDshHome({ DSH_HOME: '  ~/my-dsh  ', HOME: '/Users/alice' })
  assert.equal(settingsResolveDshHome({ DSH_HOME: '  ~/my-dsh  ', HOME: '/Users/alice' }), expectedPadded)
  assert.equal(settingsResolveDshHome({ DSH_HOME: '   ', HOME: '', USERPROFILE: '/Users/fallback' }), '/Users/fallback/.dsh')
  assert.equal(resolveDshHome({ DSH_HOME: '   ', HOME: '', USERPROFILE: '/Users/fallback' }), '/Users/fallback/.dsh')
})
