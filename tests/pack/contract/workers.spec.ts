// worker profile 结构回归（D47）——keyless，纯 fs + YAML。
//
// 为什么存在：role-list-sync / preset-structure 只守 presets/ 的研究角色；workers/ 是非研究
// 角色的薄 profile，必须有独立契约：无 Team / goal / ask-user / present / subagent；Lead/Scout/Analyst
// 的 subagent 默认落到 research-worker。workflow 族已随上游删除，worker 不再挂任何 workflow 行。
//
// 红配方（本次落地前实跑）：把 research-worker 的 workflow 行抄进去 → 本测红；把
// research-worker 的 agentPreset 默认删掉 → 本测红；把 worker 的 `tool-subagent` 加回 → 本测红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PACK, loadPreset, loadWorker, presetRoles, rowById, workerPresets } from '../preset-helpers.ts'

const WORKERS = workerPresets()
const ROLES = presetRoles()
const RESEARCH_ROLES = ROLES.filter(role => role !== 'method-editor')
const DELEGATING_ROLES = RESEARCH_ROLES.filter(role => rowById(loadPreset(role).rows, 'tool-subagent') !== undefined)
const FORBIDDEN = ['tool-subagent', 'tool-goal', 'tool-ask-user', 'tool-present', 'team_task_create', 'spawn_teammate', 'wait_agent', 'interrupt_agent', 'list_agents']

test('worker profile 清单 = 唯一非研究角色 research-worker', () => {
  assert.deepEqual(WORKERS, ['research-worker'])
})

test('每个 worker 是一条完整 preset 行：id/name/description/order/plugins + 恰一条时钟', () => {
  for (const id of WORKERS) {
    const worker = loadWorker(id)
    const raw = worker.raw
    assert.match(raw, new RegExp(`^\\s*- id: preset-${id}\\s*$`, 'm'), `${id}: 缺 preset-${id} 声明行`)
    assert.match(raw, /^\s+name:\s*'@deepseek-ai\/dsh-agent-preset'\s*$/m, `${id}: 声明行 name 不对`)
    for (const field of ['id:', 'name:', 'description:', 'order:', 'plugins:']) {
      assert.match(raw, new RegExp(`^\\s+${field}`, 'm'), `${id}: config 缺 ${field}`)
    }
    assert.equal(worker.rows.filter(row => row.id === 'time-context').length, 1, `${id}: 须恰一条 time-context`)
    assert.ok(rowById(worker.rows, 'skill-filesystem'), `${id}: 缺 skill-filesystem`)
    assert.ok(rowById(worker.rows, 'tool-skill'), `${id}: 缺 tool-skill（有技能目录没加载器）`)
  }
})

test('worker 薄工具面：无 Team/goal/ask/present/subagent，也无已删除的 workflow 行', () => {
  for (const id of WORKERS) {
    const worker = loadWorker(id)
    const ids = new Set(worker.rows.map(row => row.id).filter((rowId): rowId is string => typeof rowId === 'string'))
    for (const forbidden of FORBIDDEN) {
      assert.ok(!ids.has(forbidden), `${id}: 不应有 ${forbidden}（非研究角色薄 profile）`)
    }
    assert.ok(!ids.has('workflow-delegation') && !ids.has('tool-workflow'), 'research-worker 不应挂已删除的 workflow')
  }
})

function rowConfigField(row: unknown, key: string): unknown {
  const cfg: unknown = typeof row === 'object' && row !== null ? Reflect.get(row, 'config') : undefined
  return typeof cfg === 'object' && cfg !== null ? Reflect.get(cfg, key) : undefined
}

function rowConfigArray(row: unknown, key: string): unknown[] {
  const value = rowConfigField(row, key)
  return Array.isArray(value) ? value : []
}

test('worker 技能目录：保留 scout/analyst 方法论；研究主编仅留自有目录（R1 瘦身）', () => {
  const lead = loadPreset('lead')
  const leadDirs = rowConfigArray(rowById(lead.rows, 'skill-filesystem'), 'customSkillDirs')
  assert.ok(leadDirs.some(dir => String(dir).includes('presets/lead/skills')), 'Lead 缺 presets/lead/skills')
  for (const role of RESEARCH_ROLES.filter(id => id !== 'lead')) {
    assert.equal(leadDirs.some(dir => String(dir).includes(`presets/${role}/skills`)), false,
      `Lead 不应常驻挂载 ${role} skill 目录（按 subagent/read 按需加载）`)
  }
  const workerDirs = rowConfigArray(rowById(loadWorker('research-worker').rows, 'skill-filesystem'), 'customSkillDirs')
  // BUG-857：isCriticRole 仅认 preset === 'critic' 且 review_submit_readiness 只挂 critic；
  // research-worker 不得挂载 critic/skills，否则派发 adversarial-review 必撞 ARTIFACT_OWNER_FORBIDDEN。
  for (const role of ['scout', 'analyst']) {
    assert.ok(workerDirs.some(dir => String(dir).includes(`presets/${role}/skills`)), `research-worker 缺 ${role} skill 目录`)
  }
  assert.equal(workerDirs.some(dir => String(dir).includes('presets/critic/skills')), false,
    'research-worker 不得挂载 presets/critic/skills（BUG-857：审查仅归 critic preset）')
})

test('有 subagent 的研究角色默认 = research-worker；wave 不在任何 allowlist', () => {
  for (const role of DELEGATING_ROLES) {
    const preset = loadPreset(role)
    const sub = rowById(preset.rows, 'tool-subagent')
    assert.ok(sub, `${role}: 缺 tool-subagent`)
    assert.equal(rowConfigField(sub, 'agentPreset'), 'research-worker', `${role}: subagent 默认不是 research-worker`)
    assert.ok(Array.isArray(rowConfigField(sub, 'allowedAgentPresets')), `${role}: allowedAgentPresets 不是数组`)
  }
  const leadSub = rowById(loadPreset('lead').rows, 'tool-subagent')
  const leadAllowed = rowConfigArray(leadSub, 'allowedAgentPresets')
  for (const role of DELEGATING_ROLES) {
    const sub = rowById(loadPreset(role).rows, 'tool-subagent')
    const roleAllowed = rowConfigArray(sub, 'allowedAgentPresets')
    assert.equal(roleAllowed.includes('research-wave'), false, `${role} 不应再声明已删除的 research-wave`)
  }
  assert.ok(leadAllowed.includes('research-worker'), 'Lead 应允许明确派 research-worker')
})

test('pack manifest 携带 worker patch：files + dsh.bundle.patch', () => {
  interface WorkerPackManifest {
    readonly files?: readonly string[]
    readonly dsh?: {
      readonly bundle?: {
        readonly patch?: readonly string[]
      }
    }
  }
  const pkg = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8')) as WorkerPackManifest
  assert.ok(pkg.files?.includes('workers/**'), 'files 缺 workers/**（发布包会丢 worker profile）')
  for (const id of WORKERS) {
    assert.ok(pkg.dsh?.bundle?.patch?.includes(`./workers/${id}.patch.yml`), `dsh.bundle.patch 缺 ./workers/${id}.patch.yml`)
  }
})
