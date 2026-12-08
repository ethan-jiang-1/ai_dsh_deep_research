// 负例留证 2026-11-12：BUG-066——修复前 profile 版本面无人校验，banner 超时归因成主机慢。
// 还原法 = profileLayerIssues 跳过版本比较。
// profile-health — dev profile 版本面预检（BUG-066）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { profileLayerIssues } from '../../../checks/lib/shared/profile-health.mjs'

const LEGACY_LAYER = '@deepseek-ai/dsh-experimental-agent-team-profile'

function homeWith({ pack = true, legacy }: { pack?: boolean; legacy?: string | undefined } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'profile-health-'))
  const profile = join(dir, 'profiles', 'deep-research')
  mkdirSync(profile, { recursive: true })
  const dependencies: Record<string, string> = {}
  const bundles = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app']
  if (pack) {
    dependencies['dsh-deep-research-pack'] = 'file:fixture.tgz'
    bundles.push('dsh-deep-research-pack')
  }
  if (legacy !== undefined) {
    dependencies[LEGACY_LAYER] = legacy
    bundles.push(LEGACY_LAYER)
  }
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies, dsh: { profile: { bundles } } }))
  return { dir, profile }
}

test('BUG-066：0.2.2 单包就绪 → 无问题；残留旧实验层/缺包 → 给重建指令', () => {
  const ok = homeWith({ pack: true })
  try { assert.deepEqual(profileLayerIssues({ profileDir: ok.profile, runtimeVersion: '0.2.2-rc.5' }), []) } finally { rmSync(ok.dir, { recursive: true, force: true }) }

  const stale = homeWith({ pack: true, legacy: '0.2.1-rc.5' })
  try {
    const issues = profileLayerIssues({ profileDir: stale.profile, runtimeVersion: '0.2.2-rc.5' })
    assert.equal(issues.length, 1)
    assert.ok(issues[0] !== undefined)
    assert.match(issues[0], /已退役/)
    assert.match(issues[0], /tools\/channel\/boot-run\.sh/)
  } finally { rmSync(stale.dir, { recursive: true, force: true }) }

  const noPack = homeWith({ pack: false })
  try {
    const issues = profileLayerIssues({ profileDir: noPack.profile, runtimeVersion: '0.2.2-rc.5' })
    assert.equal(issues.length, 1)
    assert.ok(issues[0] !== undefined)
    assert.match(issues[0], /profile 缺 dsh-deep-research-pack/)
  } finally { rmSync(noPack.dir, { recursive: true, force: true }) }

  const missing = join(tmpdir(), 'profile-health-missing-xyz')
  const missingIssue = profileLayerIssues({ profileDir: missing, runtimeVersion: '0.2.2-rc.5' })[0]
  assert.ok(missingIssue !== undefined)
  assert.match(missingIssue, /profile 不在场/)
})

test('BUG-066：读不到 runtime 版本 → 拒绝猜（fail-loud）', () => {
  const item = homeWith({ pack: true })
  try {
    const issue = profileLayerIssues({ profileDir: item.profile, runtimeVersion: '' })[0]
    assert.ok(issue !== undefined)
    assert.match(issue, /拒绝用猜的版本门/)
  } finally { rmSync(item.dir, { recursive: true, force: true }) }
})


// 负例留证 2026-11-12：BUG-070——修复前 research 档失配也提示「跑 tools/channel/boot-run.sh」，而
// boot-run 只维护 deep-research；该指令对 research 是死路。还原法 = 忽略 profileName 参数。
test('BUG-070 research 档失配：提示已弃用并指向 deep-research，不冒充 boot-run 能修', () => {
  const item = homeWith({ pack: true, legacy: '0.2.1-rc.5' })
  try {
    const issues = profileLayerIssues({ profileDir: item.profile, runtimeVersion: '0.2.2-rc.5', profileName: 'research' })
    assert.equal(issues.length, 1)
    assert.ok(issues[0] !== undefined)
    assert.match(issues[0], /research 档已弃用/)
    assert.match(issues[0], /deep-research/)
    assert.doesNotMatch(issues[0], /先跑 tools\/channel\/boot-run\.sh 重建/, '不得给死路指令')
  } finally { rmSync(item.dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-14：BUG-080——42b589e7 录制快照时 profile 的团队层版本合法，但镜像里的
// content/manual.md 停在旧版，导致新快照带入过期手册且本机回放假绿；packDir 对账在入口阻断陈旧镜像。
test('BUG-080 packDir 镜像新鲜度对账：manual.md 或 preset 漂移即阻断并给重建指令', () => {
  const item = homeWith({ pack: true })
  try {
    const packDir = join(item.dir, 'pack-src')
    const mirrorDir = join(item.profile, 'node_modules', 'dsh-deep-research-pack')
    mkdirSync(join(packDir, 'content'), { recursive: true })
    mkdirSync(join(packDir, 'presets'), { recursive: true })
    mkdirSync(join(mirrorDir, 'content'), { recursive: true })
    mkdirSync(join(mirrorDir, 'presets'), { recursive: true })
    writeFileSync(join(packDir, 'cordis.patch.yml'), '[]\n')
    writeFileSync(join(mirrorDir, 'cordis.patch.yml'), '[]\n')
    writeFileSync(join(packDir, 'content', 'manual.md'), '# 新版手册\n')
    writeFileSync(join(mirrorDir, 'content', 'manual.md'), '# 旧版手册\n')
    writeFileSync(join(packDir, 'presets', 'lead.patch.yml'), '[]\n')
    writeFileSync(join(mirrorDir, 'presets', 'lead.patch.yml'), '[]\n')

    const staleIssues = profileLayerIssues({ profileDir: item.profile, runtimeVersion: '0.2.2-rc.5', packDir })
    assert.equal(staleIssues.length, 1)
    assert.ok(staleIssues[0] !== undefined)
    assert.match(staleIssues[0], /content\/manual\.md/)
    assert.match(staleIssues[0], /--prepare-profile/)

    writeFileSync(join(mirrorDir, 'content', 'manual.md'), '# 新版手册\n')
    assert.deepEqual(profileLayerIssues({ profileDir: item.profile, runtimeVersion: '0.2.2-rc.5', packDir }), [])
  } finally {
    rmSync(item.dir, { recursive: true, force: true })
  }
})
