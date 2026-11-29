// content-effect.spec.mjs — 内容注入行挂载真实 DSH Cordis Context（D60 / R4 从手写 fake ctx 升级为真原语）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { apply } from '../../../packages/deep-research-pack/src/content/index.ts'

function mountContentHarness() {
  const ctx = new Context()
  const vars = new Map()
  const contexts = new Map()
  const events = []
  ctx.provide('logger', { warn: () => {}, info: () => {} })
  ctx.provide('systemPrompt', {
    variable(name, fn) {
      vars.set(name, fn)
      events.push(`add:var:${name}`)
      return () => {
        vars.delete(name)
        events.push(`dispose:var:${name}`)
      }
    },
    context(input) {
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

test('content.apply：真实 Cordis fiber.dispose() 完整回收 variable 与 context（HMR 零泄漏）', async () => {
  const { ctx, vars, contexts, events } = mountContentHarness()
  try {
    const fork = ctx.plugin({ apply }, { packRoot: '/fixture/pack', manual: '# Research manual\n' })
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
    const f1 = ctx.plugin({ apply }, { packRoot: '/fixture/pack', manual: '# Manual\n' })
    await f1.await()
    const raw1 = contexts.get('research:manual')
    const text1 = typeof raw1 === 'function' ? raw1({ agent: { session: { header: { agentPreset: 'lead' } } } }) : raw1
    assert.equal(text1?.includes('脚本层沙箱不可用'), false)
    await f1.dispose()

    process.env.DSH_SANDBOX_UNAVAILABLE = '1'
    const f2 = ctx.plugin({ apply }, { packRoot: '/fixture/pack', manual: '# Manual\n' })
    await f2.await()
    const raw = contexts.get('research:manual')
    const rendered = typeof raw === 'function' ? raw({ agent: { session: { header: { agentPreset: 'lead' } } } }) : raw
    assert.equal(rendered?.includes('脚本层沙箱不可用'), true)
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
    const fork = ctx.plugin({ apply }, { packRoot: '/fixture/pack', manual: '# Research manual\n' })
    await fork.await()
    const entry = contexts.get('research:manual')
    assert.equal(typeof entry, 'function', 'research:manual 应使用动态回调按 preset 过滤')
    assert.equal(entry({ agent: { session: { header: { agentPreset: 'method-editor' } } } }), '', 'method-editor 不做研究，不应注入研究手册')
    assert.equal(entry({ agent: { session: { header: { agentPreset: 'lead' } } } }), '# Research manual\n')
    assert.equal(entry({ agent: { session: { header: { agentPreset: 'critic' } } } }), '# Research manual\n')
    assert.equal(entry({}), '# Research manual\n', '无 agent 信息时默认保留手册（向后兼容）')
    await fork.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})
