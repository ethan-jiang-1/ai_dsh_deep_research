// team-members.spec.mjs — 0.2.2 subagentCatalog + useSessionStatus 共享成员折算与工具卡匹配单测（keyless 纯函数）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deriveTeamMembers, matchCatalogMember } from '../../../../packages/deep-research-pack/src/lib/events/team-members.ts'

test('deriveTeamMembers：从 subagentCatalog + statuses/summaries 派生统一成员视图（含失败态）', () => {
  const catalog = [
    { id: 's-scout', createdAt: 1000, mode: 'continuable', label: '宽搜来源', name: 'scout-1' },
    { id: 's-analyst', createdAt: 2000, mode: 'continuable', label: '深挖证据', name: 'analyst-1' },
    { id: 's-critic', createdAt: 2500, mode: 'continuable', label: '反证复核', name: 'critic-1' },
    { id: 's-legacy', createdAt: 3000, mode: 'one-shot', label: '历史单点' },
    { id: 's-bare', createdAt: 4000, mode: 'unknown' },
  ]
  const statuses = new Map([
    ['s-scout', { running: true }],
    ['s-analyst', { running: false }],
    ['s-critic', { running: false }],
  ])
  const summaries = {
    's-critic': { running: false, projectionValues: { subagentTiming: { lastTurnCompleted: false } } },
    's-legacy': { running: true },
  }
  const members = deriveTeamMembers(catalog, statuses, summaries)
  assert.equal(members.length, 5)
  const [m0, m1, m2, m3, m4] = members
  assert.ok(m0 !== undefined && m1 !== undefined && m2 !== undefined && m3 !== undefined && m4 !== undefined)
  assert.deepEqual(m0, {
    id: 's-scout',
    name: 'scout-1',
    label: '宽搜来源',
    mode: 'continuable',
    running: true,
    phase: 'active',
  })
  assert.deepEqual(m1, {
    id: 's-analyst',
    name: 'analyst-1',
    label: '深挖证据',
    mode: 'continuable',
    running: false,
    phase: 'inactive',
  })
  // 非运行态且 subagentTiming.lastTurnCompleted === false → phase = 'failed'
  assert.equal(m2.name, 'critic-1')
  assert.equal(m2.running, false)
  assert.equal(m2.phase, 'failed')
  // 历史缺 name 条目回退 label，且从 summaries 读到 running=true
  assert.equal(m3.name, '历史单点')
  assert.equal(m3.running, true)
  assert.equal(m3.phase, 'active')
  // 全缺时回退 id，永不空名
  assert.equal(m4.name, 's-bare')
  assert.equal(m4.running, false)
  assert.equal(m4.phase, 'inactive')
})

test('deriveTeamMembers：缺席或空目录返回空数组，不抛错', () => {
  assert.deepEqual(deriveTeamMembers(undefined), [])
  assert.deepEqual(deriveTeamMembers([]), [])
})

test('matchCatalogMember：按 name / id 精准定位成员，未命中返回 undefined', () => {
  const members = deriveTeamMembers([
    { id: 's-1', createdAt: 1, mode: 'continuable', label: 'desc', name: 'critic-1' },
  ])
  assert.equal(matchCatalogMember(members, 'critic-1')?.id, 's-1')
  assert.equal(matchCatalogMember(members, 's-1')?.id, 's-1')
  assert.equal(matchCatalogMember(members, 'unknown'), undefined)
  assert.equal(matchCatalogMember(members, ''), undefined)
})
