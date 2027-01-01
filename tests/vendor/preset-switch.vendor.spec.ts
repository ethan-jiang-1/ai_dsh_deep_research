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
import {
  resolveConfig as resolveCompactionConfig,
  resolveCompactSpec,
  resolveTargetPolicy,
  TargetPressureConfigError,
} from '../../vendor/dsh/packages/compaction/compaction-basic/src/config.ts'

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
        assert.deepEqual(ctx.tools.getAll(handle.agent).map(row => row.name), [toolNameOf(id)], `${id}: 工具作用域串台`)
        const prompt = await ctx.systemPrompt.assemble(assembleContextFor(handle.agent))
        const sections = prompt.sections.map(row => row.name)
        assert.ok(sections.includes(`preset:${toolNameOf(id)}`), `${id}: 缺少自己的 preset prompt 段`)
        for (const other of ALL_IDS) {
          if (other === id) continue
          assert.equal(sections.includes(`preset:${toolNameOf(other)}`), false, `${id}: 泄漏了 ${other} 的 prompt 段`)
        }
      }
      assert.deepEqual(ctx.tools.getAll(), [], 'Host 根作用域不得出现 preset 工具')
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
      assert.deepEqual(ctx.tools.getAll(mutable.agent).map(row => row.name), [toolNameOf('scout')])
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

test('6 个研究 preset/worker 均按 DSH 0.4 规范挂隔离 compaction 组（thresholdRatio 0.6 + retainTail + pruner 默认）', () => {
  interface RowLike {
    readonly id?: unknown
    readonly name?: unknown
    readonly group?: unknown
    readonly isolate?: unknown
    readonly config?: unknown
  }
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
  const rowsOf = (id: string, rows: readonly unknown[]): readonly RowLike[] => {
    const hit = rows.find(row => isRecord(row) && row.id === id)
    return isRecord(hit) && Array.isArray(hit.config) ? hit.config.filter(isRecord) : []
  }
  for (const [id, rows] of [
    ...PACK_PRESETS.map(presetId => [presetId, loadPreset(presetId).rows] as const),
    ...PACK_WORKERS.map(workerId => [workerId, loadWorker(workerId).rows] as const),
  ]) {
    const compaction = rows.find(row => row.id === 'compaction')
    assert.ok(compaction !== undefined && isRecord(compaction), `${id}: 缺 compaction 组`)
    assert.equal(compaction.name, 'cordis:group')
    assert.equal(compaction.group, true)
    assert.ok(isRecord(compaction.isolate) && compaction.isolate.compaction === true && compaction.isolate.toolResultPruner === true, `${id}: compaction isolate 缺失`)
    const children = rowsOf('compaction', rows)
    const basic = children.find(row => row.id === 'compaction-basic')
    assert.ok(basic !== undefined && isRecord(basic.config) && basic.config.thresholdRatio === 0.6 && basic.config.retainTail === true, `${id}: compaction-basic thresholdRatio 0.6 / retainTail true 缺失`)
    assert.equal(resolveCompactionConfig({ thresholdRatio: 0.6, retainTail: true }).retainTail, true)
    assert.ok(children.some(row => row.id === 'command-compact' && row.name === '@deepseek-ai/dsh-command-compact'), `${id}: command-compact 缺失`)
    const pruner = children.find(row => row.id === 'tool-result-pruner')
    assert.ok(pruner !== undefined && isRecord(pruner.config) && pruner.config.thresholdChars === 8192 && pruner.config.headChars === 4096 && pruner.config.tailChars === 1024, `${id}: tool-result-pruner 默认阈值缺失`)
  }
  const pkg: unknown = JSON.parse(readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'package.json'), 'utf8'))
  assert.ok(isRecord(pkg) && isRecord(pkg.peerDependencies) && isRecord(pkg.peerDependenciesMeta))
  for (const name of ['@deepseek-ai/dsh-command-compact', '@deepseek-ai/dsh-compaction-basic', '@deepseek-ai/dsh-compaction-tool-result-pruner']) {
    assert.equal(typeof pkg.peerDependencies[name], 'string', `peerDependencies 缺 ${name}`)
    const meta = pkg.peerDependenciesMeta[name]
    assert.ok(isRecord(meta) && meta.optional === true, `peerDependenciesMeta.${name}.optional 必须为 true`)
  }
})

test('DSH 0.4 compaction pressure 边界：32k 无预算；48k/64k 需 output < window；128k 可到 64k', () => {
  const config = resolveCompactionConfig({ thresholdRatio: 0.6, retainTail: true })
  const target = resolveTargetPolicy(config, { provider: 'deepseek', model: 'matrix' })

  // 默认 headroom 32768 已占满 32k 窗口，任何 output 都在加载期报错。
  assert.throws(() => resolveCompactSpec(target, 32_768, 0), TargetPressureConfigError)
  for (const window of [49_152, 65_536]) {
    const atLimit = resolveCompactSpec(target, window, 32_768)
    assert.ok(atLimit.retainTokens > 0 && atLimit.retainTokens < atLimit.thresholdTokens)
    assert.throws(() => resolveCompactSpec(target, window, window), TargetPressureConfigError)
  }
  const wide = resolveCompactSpec(target, 131_072, 65_536)
  assert.equal(wide.thresholdTokens, 78_643)
  assert.ok(wide.retainTokens > 0 && wide.retainTokens < wide.thresholdTokens)
})
