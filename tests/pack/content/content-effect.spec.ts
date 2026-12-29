// content-effect.spec.ts — 内容注入行挂载真实 DSH Cordis Context（D60 / R4 从手写 fake ctx 升级为真原语）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { apply } from '../../../packages/deep-research-pack/src/content/index.ts'

type ManualContextValue = string | ((input: unknown) => string)

function mountContentHarness() {
  const ctx = new Context()
  const vars = new Map<string, unknown>()
  const contexts = new Map<string, ManualContextValue>()
  const events: string[] = []
  ctx.provide('logger', { warn: () => {}, info: () => {} })
  ctx.provide('systemPrompt', {
    variable(name: string, fn: () => string) {
      vars.set(name, fn)
      events.push(`add:var:${name}`)
      return () => {
        vars.delete(name)
        events.push(`dispose:var:${name}`)
      }
    },
    context(input: { name: string; order?: number; interpolate?: boolean; text: ManualContextValue }) {
      contexts.set(input.name, input.text)
      events.push(`add:ctx:${input.name}`)
      return () => {
        contexts.delete(input.name)
        events.push(`dispose:ctx:${input.name}`)
      }
    },
  })
  return { ctx, vars, contexts, events }
}

const contentPlugin = {
  apply(ctx: Context, cfg?: { packRoot?: string; manual?: string }) {
    apply(ctx, cfg)
  },
}

function renderEntry(entry: ManualContextValue | undefined, arg: unknown): string {
  return typeof entry === 'function' ? entry(arg) : (entry ?? '')
}

test('content.apply：真实 Cordis fiber.dispose() 完整回收 variable 与 context（HMR 零泄漏）', async () => {
  const { ctx, vars, contexts, events } = mountContentHarness()
  try {
    const fork = ctx.plugin(contentPlugin, { packRoot: '/fixture/pack', manual: '# Research manual\n' })
    await fork.await()
    assert.equal(vars.has('research_pack_root'), true, 'variable 未挂载')
    assert.equal(contexts.has('research:manual'), true, 'manual context 未挂载')

    await fork.dispose()
    assert.equal(vars.size, 0, 'dispose 后 variable 残留——HMR 重载会冲突')
    assert.equal(contexts.size, 0, 'dispose 后 context 残留——HMR 会重复注入')
    assert.ok(events.includes('dispose:var:research_pack_root'))
    assert.ok(events.includes('dispose:ctx:research:manual'))
  } finally {
    await ctx.fiber.dispose()
  }
})

test('嵌套沙箱：runtime context 追加脚本层不可用提示（真 Cordis fiber 对比）', async () => {
  const { ctx, contexts } = mountContentHarness()
  const previous = process.env.DSH_SANDBOX_UNAVAILABLE
  try {
    delete process.env.DSH_SANDBOX_UNAVAILABLE
    const f1 = ctx.plugin(contentPlugin, { packRoot: '/fixture/pack', manual: '# Manual\n' })
    await f1.await()
    const raw1 = contexts.get('research:manual')
    const text1 = renderEntry(raw1, { agent: { session: { header: { agentPreset: 'lead' } } } })
    assert.equal(text1.includes('脚本层沙箱不可用'), false)
    await f1.dispose()

    process.env.DSH_SANDBOX_UNAVAILABLE = '1'
    const f2 = ctx.plugin(contentPlugin, { packRoot: '/fixture/pack', manual: '# Manual\n' })
    await f2.await()
    const raw = contexts.get('research:manual')
    const rendered = renderEntry(raw, { agent: { session: { header: { agentPreset: 'lead' } } } })
    assert.equal(rendered.includes('脚本层沙箱不可用'), true)
    await f2.dispose()
  } finally {
    if (previous === undefined) delete process.env.DSH_SANDBOX_UNAVAILABLE
    else process.env.DSH_SANDBOX_UNAVAILABLE = previous
    await ctx.fiber.dispose()
  }
})

test('content.apply：按 preset 过滤研究手册（method-editor 不注入 17 KB 手册，研究角色照常注入）', async () => {
  const { ctx, contexts } = mountContentHarness()
  try {
    const sample = '# 手册\n## 状态头、读序与恢复\n恢复\n## 交付与审查终局\n终局\n## 证据文件契约\n证据\n## 交互纪律\nHITL\n## 完成判据\n判据\n'
    const fork = ctx.plugin(contentPlugin, { packRoot: '/fixture/pack', manual: sample })
    await fork.await()
    const entry = contexts.get('research:manual')
    assert.equal(typeof entry, 'function', 'research:manual 应使用动态回调按 preset 过滤')
    if (typeof entry !== 'function') throw new Error('unreachable')
    assert.equal(entry({ agent: { session: { header: { agentPreset: 'method-editor' } } } }), '', 'method-editor 不做研究，不应注入研究手册')
    assert.equal(entry({ agent: { session: { header: { agentPreset: 'deals' } } } }), '', '外部非深研预设（如 deals）不得注入研究手册')
    assert.equal(entry({ agent: { session: { header: { agentPreset: 'standard' } } } }), '', '外部预设 standard 不得注入研究手册')
    assert.equal(entry({ agent: { session: { header: { agentPreset: 'lead' } } } }), sample)
    const criticText = String(entry({ agent: { session: { header: { agentPreset: 'critic' } } } }))
    assert.ok(criticText.includes('## 交付与审查终局') && criticText.includes('## 完成判据'))
    assert.equal(criticText.includes('## 状态头、读序与恢复'), false)
    assert.equal(criticText.includes('## 交互纪律'), false)
    assert.equal(entry({}), '', '未知/缺失 preset 走白名单短路，不注入研究手册（防止跨插件污染）')
    await fork.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-07：research-worker / research-wave 此前无差别注入 Lead 专有 HITL/交付/恢复段。
// 红配方：把 manualTextForPreset 的 WORKER_SCOPED_PRESETS 置空 → worker 仍收到「交互纪律」与「完成判据」红。
test('content.apply：research-worker / research-wave 仅注入共享核，剥离 Lead 专有 HITL/交付段且保留能力提示', async () => {
  const { ctx, contexts } = mountContentHarness()
  const sampleManual = [
    '# 研究手册',
    '## 分层铁律',
    '核心铁律正文',
    '## 状态头、读序与恢复（D28）',
    '仅 Lead 恢复流程',
    '## 证据文件契约（evidence/ 下的硬格式）',
    '八字段证据卡正文',
    '## 交付与审查终局（D28）',
    '终局交付规则',
    '## 交付物三态',
    '成品三态',
    '## 交互纪律（两点交互）',
    'HITL1/HITL2 规则',
    '## 完成判据（verify the world）',
    '交付完成判据',
    '',
  ].join('\n')
  try {
    const fork = ctx.plugin(contentPlugin, { packRoot: '/fixture/pack', manual: sampleManual })
    await fork.await()
    const entry = contexts.get('research:manual')
    assert.equal(typeof entry, 'function')
    if (typeof entry !== 'function') throw new Error('unreachable')
    for (const worker of ['research-worker', 'research-wave']) {
      const rendered = entry({ agent: { session: { header: { agentPreset: worker } } } })
      assert.equal(rendered.includes('## 分层铁律'), true, `${worker} 应保留共享铁律`)
      assert.equal(rendered.includes('## 证据文件契约'), true, `${worker} 应保留证据文件契约`)
      assert.equal(rendered.includes('## 交互纪律'), false, `${worker} 不应收到 Lead 专有交互纪律段`)
      assert.equal(rendered.includes('## 完成判据'), false, `${worker} 不应收到 Lead 专有完成判据段`)
      assert.equal(rendered.includes('## 交付与审查终局'), false, `${worker} 不应收到交付终局段`)
      assert.equal(rendered.includes('## 状态头、读序与恢复'), false, `${worker} 不应收到恢复段`)
    }
    const leadRendered = entry({ agent: { session: { header: { agentPreset: 'lead' } } } })
    assert.equal(leadRendered.includes('## 交互纪律'), true, 'lead 必须保留完整手册')
    await fork.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-20：BUG-882——源码态 `src/content/index.ts` 的 PACK_ROOT=上一级 src，
// `research_pack_root/content/templates` 不存在（12_PACK_ROOT）。修复后按 content/manual.md 存在性认包根。
test('BUG-882 content.apply 源码态：默认 research_pack_root 指向包根且 content/templates 存在', async () => {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  const { ctx, vars } = mountContentHarness()
  try {
    apply(ctx)
    const provider = vars.get('research_pack_root')
    assert.equal(typeof provider, 'function')
    const packRoot = (provider as () => string)()
    assert.equal(packRoot, join(ROOT, 'packages', 'deep-research-pack'))
    assert.equal(existsSync(join(packRoot, 'content', 'manual.md')), true)
    assert.equal(existsSync(join(packRoot, 'content', 'templates')), true)
  } finally {
    await ctx.fiber.dispose()
  }
})
