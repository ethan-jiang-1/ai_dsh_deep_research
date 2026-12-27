// profile-guard.test.ts — 非默认 profile 守卫的纯判据（BUG-237）。
//
// 负例留证 2026-11-17：BUG-237——把默认 profile 名改掉（deep-research 用例红）或让非默认返回 null
// （拒绝用例红）；还原 → 绿。真入口红证 = `DSH_RUN_PROFILE=research node tools/channel/run-driver.ts up` exit 2。
// 负例留证 2026-11-18：BUG-242 / BUG-243——把决策改回只看 DEFAULT_PROFILE（--profile 用例红）、
// 删 boot-run 守卫（契约用例红）；真入口红证 = `up --profile research` 旧路径 exit 1、boot-run 直起 exit 1。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_PROFILE, profileGuardDecision, staleProfileMessage,
} from '../../../checks/lib/channel/profile-guard.ts'
import { dshHomeCwdOf, resolveDshHome, resolveDshHomeForRun } from '../../../checks/lib/channel/dev-home.ts'

test('非默认 profile fail-loud，默认 profile 放行（BUG-237）', () => {
  assert.equal(DEFAULT_PROFILE, 'deep-research')
  assert.equal(staleProfileMessage('deep-research'), null)
  const message = staleProfileMessage('research')
  assert.ok(message !== null)
  assert.match(message, /不是默认 deep-research/)
  assert.match(message, /跳过镜像漂移检测/)
  assert.match(message, /--allow-stale-profile/)
  const pilotMsg = staleProfileMessage('wave-pilot')
  assert.ok(pilotMsg !== null)
  assert.match(pilotMsg, /wave-pilot/)
})

test('守卫决策看实际 profile：--profile/非默认都拒，显式放行才过（BUG-242）', () => {
  assert.equal(profileGuardDecision({ profile: 'deep-research' }), null)
  const decision = profileGuardDecision({ profile: 'research' })
  assert.ok(decision !== null)
  assert.match(decision, /不是默认 deep-research/)
  assert.equal(profileGuardDecision({ profile: 'research', allowStale: true }), null, '显式 --allow-stale-profile 放行')
})

test('公开启动 body 对非默认 profile fail-loud，并支持显式放行（BUG-243）', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  const text = readFileSync(join(root, 'tools', 'channel', 'boot-run-body.sh'), 'utf8')
  assert.match(text, /PROFILE.*deep-research/)
  assert.match(text, /DSH_ALLOW_STALE_PROFILE/)
  assert.match(text, /exit 2/)
})

test('pnpm dsh: 继承平台 DSH_HOME=~/.dsh 时仍默认落 runtime/harness-home', () => {
  const root = join('/repo')
  assert.equal(
    resolveDshHome({ repoRoot: root, env: { DSH_HOME: '/Users/me/.dsh' } }),
    join(root, 'runtime', 'harness-home'),
  )
})

test('pnpm dsh: 显式 DSH_DEV_HOME 优先，并解析为绝对路径', () => {
  const root = join('/repo')
  assert.equal(
    resolveDshHome({ repoRoot: root, env: { DSH_DEV_HOME: './runtime/dev-home', DSH_HOME: '/Users/me/.dsh' } }),
    join(root, 'runtime/dev-home'),
  )
  assert.equal(resolveDshHome({ repoRoot: root, env: { DSH_DEV_HOME: '  ' } }), join(root, 'runtime', 'harness-home'))
})

// 负例留证 2026-12-27：BUG-1265 — pnpm run 的脚本 cwd 是包根，相对 DSH_DEV_HOME 必须用 INIT_CWD（shell cwd）。
test('BUG-1265 pnpm dsh 相对 DSH_DEV_HOME 以 INIT_CWD 为基准，与 env.sh 对齐', () => {
  const root = '/repo'
  const caller = '/repo/tests'
  assert.equal(dshHomeCwdOf({ INIT_CWD: caller }, root), caller)
  assert.equal(dshHomeCwdOf({ INIT_CWD: '  ' }, root), root)
  assert.equal(
    resolveDshHomeForRun({ repoRoot: root, processCwd: root, env: { INIT_CWD: caller, DSH_DEV_HOME: './h' } }),
    join(caller, 'h'),
  )
  assert.equal(
    resolveDshHomeForRun({ repoRoot: root, processCwd: caller, env: { DSH_DEV_HOME: './h' } }),
    join(caller, 'h'),
  )
  assert.equal(
    resolveDshHomeForRun({ repoRoot: root, processCwd: root, env: { INIT_CWD: caller, DSH_DEV_HOME: '' } }),
    join(root, 'runtime', 'harness-home'),
  )
})
