// preset-switch.vendor.spec.ts — DSH 原生 AgentPreset 切换/隔离真源差分（Issue 3 / A1）。
//
// 用真实 DSH Context + Loader + AgentPresets + SystemPrompt + Tools 挂载全部盘上 presets/、workers/ 与
// 内置 minimal/standard 的同构探针预设：验证每预设的 tool/prompt 作用域互不泄漏、切换前 select 会
// 追加 agent-preset/selected 并把工具面切到目标预设；并动态对账 pack YAML 的 allowedAgentPresets 闭集。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import Loader from '../../vendor/dsh/vendor/loader/src/index.ts'
import AgentLoop from '../../vendor/dsh/packages/core/agent-loop/src/index.ts'
import AgentPresets from '../../vendor/dsh/packages/preset/agent-preset-registry/src/index.ts'
import { mountAgentLoopTestDependencies } from '../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { SessionId } from '../../vendor/dsh/packages/core/session/src/index.ts'
import { assembleContextFor } from '../../vendor/dsh/packages/core/agent/src/index.ts'
import { loadPreset, loadWorker, presetRoles, workerPresets } from '../pack/preset-helpers.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PROBE = new URL('../../vendor/dsh/packages/preset/agent-preset-registry/tests/fixtures/plugins/contribute.js', import.meta.url).href
const BUILTIN = ['minimal', 'standard']
const PACK_PRESETS = presetRoles()
const PACK_WORKERS = workerPresets()
const ALL_IDS = [...PACK_PRESETS, ...PACK_WORKERS, ...BUILTIN].sort()
const toolNameOf = (id: string): string => `probe_${id.replaceAll('-', '_')}`

test('pack presets/workers 与 builtin minimal/standard 全量注册；真实 AgentPresets 作用域工具/prompt 零串台', async () => {
  assert.ok(readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'presets', 'lead.patch.yml'), 'utf8').length > 0)
  const ctx = new Context()
  let disposed = false
  try {
    await ctx.plugin(Loader)
    await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
    await ctx.plugin(AgentLoop, { agents: [] })
    await ctx.plugin(AgentPresets, { default: 'lead' })
    for (const id of ALL_IDS) {
      await ctx.agentPresets.register({
        id,
        description: id,
        plugins: [{ name: PROBE, config: { tool: toolNameOf(id) } }],
      })
    }
    const listed = await ctx.agentPresets.list()
    const listedIds = listed.map(row => row.id).sort()
    assert.deepEqual(listedIds, ALL_IDS, '全部盘上 preset/worker + minimal/standard 必须注册成功')
    const agents = []
    try {
      for (const id of ALL_IDS) {
        const handle = await ctx.agents.create({
          sessionId: SessionId(`preset-switch-${id}`),
          setup: async (agentCtx) => { await ctx.agentPresets.mount(agentCtx, id) },
        })
        agents.push(handle)
        assert.equal(ctx.agentPresets.composedPreset(handle.agent.ctx), id, `${id}: composedPreset 错位`)
        assert.deepEqual(ctx.tools.schemas(handle.agent).map(row => row.name), [toolNameOf(id)], `${id}: 工具作用域串台`)
        const prompt = await ctx.systemPrompt.assemble(assembleContextFor(handle.agent))
        const sections = prompt.sections.map(row => row.name)
        assert.ok(sections.includes(`preset:${toolNameOf(id)}`), `${id}: 缺少自己的 preset prompt 段`)
        for (const other of ALL_IDS) {
          if (other === id) continue
          assert.equal(sections.includes(`preset:${toolNameOf(other)}`), false, `${id}: 泄漏了 ${other} 的 prompt 段`)
        }
      }
      assert.deepEqual(ctx.tools.schemas(), [], 'Host 根作用域不得出现 preset 工具')
      // 切换：未开轮前 select 必须追加 agent-preset/selected，且工具/prompt 指向新预设。
      const mutable = await ctx.agents.create({
        sessionId: SessionId('preset-switch-select'),
        setup: async (agentCtx) => { await ctx.agentPresets.mount(agentCtx, 'lead') },
      })
      agents.push(mutable)
      await ctx.agentPresets.select(mutable.agent, 'scout')
      const selected = mutable.agent.session.snapshotEvents().find(event => event.type === 'agent-preset/selected')
      assert.ok(selected !== undefined, 'select 必须写入 agent-preset/selected 会话事件')
      assert.deepEqual((selected.data as { agentPreset?: string }).agentPreset, 'scout')
      assert.equal(ctx.agentPresets.composedPreset(mutable.agent.ctx), 'scout')
      assert.deepEqual(ctx.tools.schemas(mutable.agent).map(row => row.name), [toolNameOf('scout')])
      const prompt = await ctx.systemPrompt.assemble(assembleContextFor(mutable.agent))
      assert.ok(prompt.sections.map(row => row.name).includes(`preset:${toolNameOf('scout')}`))
      assert.equal(prompt.sections.map(row => row.name).includes(`preset:${toolNameOf('lead')}`), false)
    } finally {
      for (const handle of agents) await handle.dispose()
    }
  } finally {
    if (!disposed) await ctx.fiber.dispose()
    disposed = true
  }
})

test('pack YAML 的动态角色清单与 allowedAgentPresets 引用全落在真实 DSH 预设集合内', () => {
  const known = new Set(ALL_IDS)
  assert.ok(PACK_PRESETS.length >= 1 && new Set(PACK_PRESETS).size === PACK_PRESETS.length, 'preset 清单必须非空且唯一')
  assert.ok(PACK_WORKERS.length >= 1 && new Set(PACK_WORKERS).size === PACK_WORKERS.length, 'worker 清单必须非空且唯一')
  assert.ok(known.has('minimal') && known.has('standard'))
  const readAll = [
    ...PACK_PRESETS.map(id => ({ id, rows: loadPreset(id).rows })),
    ...PACK_WORKERS.map(id => ({ id, rows: loadWorker(id).rows })),
  ]
  let checked = 0
  for (const { id, rows } of readAll) {
    for (const row of rows) {
      const config = row.config
      if (config === null || typeof config !== 'object' || Array.isArray(config)) continue
      const allowed = (config as { allowedAgentPresets?: unknown }).allowedAgentPresets
      if (!Array.isArray(allowed)) continue
      for (const target of allowed) {
        if (typeof target !== 'string') continue
        checked += 1
        assert.equal(known.has(target), true, `${id}: allowedAgentPresets 指向未知预设 ${target}`)
      }
    }
  }
  assert.ok(checked >= 5, `防空语料：未发现足够的 allowedAgentPresets 引用（${checked}）`)
})
