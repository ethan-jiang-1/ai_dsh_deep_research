// method-library-tool-hmr.spec.ts — `method-library-tool` 的注册生命周期（DSH 台阶三「Every registry gets an
// HMR-safety test」的本仓落点）。
// 负例留证 2026-11-30：把 `apply` 里的 `ctx.sessionProjections.register(...)` 改挂到外层 `ctx` 之外的
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import ToolRuntime from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import { SessionProjectionRegistry } from '../../../vendor/dsh/packages/session/session-projection/src/index.ts'
import { MemorySessionDataService } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import * as NativeToolRegistry from '../../../vendor/dsh/packages/core/tool-registry-native/src/index.ts'
import { isProjectionRegistered, mountToolHostBase } from '../dsh-host-bench-helpers.ts'
import { apply, inject } from '../../../packages/deep-research-pack/src/method-library-tool.ts'
const TOOL_NAMES = ['method_library_upsert', 'method_library_set_default', 'method_library_remove']
const LEAD_TOOL_NAMES = ['lead_method_library_save', 'lead_method_library_set_default', 'lead_method_library_remove']
const PROJECTION_KEY = 'method-library-operation'
async function mount(config?: { mode: 'method-editor' | 'lead' }) {
  const ctx = new Context()
  await mountToolHostBase(ctx)
  assert.deepEqual([...inject].sort(), ['tools'], 'inject 顶层只声明 tools，避免 headless mode=lead 因缺少 sessionProjections 死锁')
  const registry = ctx.get('sessionProjections')
  assert.ok(registry !== undefined, 'SessionProjectionRegistry 未注册到 Context')
  const fiber = ctx.plugin({ inject: [...inject], apply }, config)
  await fiber.await()
  return { ctx, fiber, registry }
}
function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}
test('method-library ①：挂载后在真 ToolRuntime / SessionProjectionRegistry 上逐个可取', async () => {
  const { ctx, fiber } = await mount()
  try {
    for (const toolName of TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName)?.name, toolName, `工具 ${toolName} 未注册到真 ToolRuntime`)
    }
    assert.equal(await isProjectionRegistered(ctx, PROJECTION_KEY), true,
      `投影 ${PROJECTION_KEY} 未注册到真 SessionProjectionRegistry（dispose 断言会因此空转）`)
  } finally {
    await fiber.dispose()
    await ctx.fiber.dispose()
  }
})
test('method-library ②：fiber.dispose() 撤回全部 4 条贡献，服务 built-in 不受影响（HMR safety）', async () => {
  const { ctx, fiber } = await mount()
  try {
    for (const toolName of TOOL_NAMES) assert.ok(ctx.tools.get(toolName), `前置：${toolName} 应已注册`)
    assert.ok(await isProjectionRegistered(ctx, PROJECTION_KEY), `前置：${PROJECTION_KEY} 应已注册`)
    await fiber.dispose()
    const leakedTools = TOOL_NAMES.filter(toolName => ctx.tools.get(toolName) !== undefined)
    assert.deepEqual(leakedTools, [],
      `dispose 后这些工具仍留在真 ToolRuntime 里（HMR 残留，热重载会二次注册冲突）：${leakedTools.join(', ')}`)
    assert.equal(await isProjectionRegistered(ctx, PROJECTION_KEY), false,
      `dispose 后投影 ${PROJECTION_KEY} 仍处于活跃注册（refs > 0，HMR 残留）`)
    assert.ok(ctx.tools, 'dispose 贡献 fiber 不得连带拆掉 ToolRuntime 服务本身')
    assert.ok(ctx.sessionProjections, 'dispose 贡献 fiber 不得连带拆掉 SessionProjectionRegistry 服务本身')
  } finally {
    await ctx.fiber.dispose()
  }
})
test('method-library ③：dispose 后重挂洁净恢复（贡献不是靠 catch 吞重复注册错误）', async () => {
  const { ctx, fiber } = await mount()
  try {
    await fiber.dispose()
    const remount = ctx.plugin({ inject: [...inject], apply })
    await remount.await()
    for (const toolName of TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName)?.name, toolName, `重挂后 ${toolName} 未洁净恢复`)
    }
    await remount.dispose()
    const afterRemount = TOOL_NAMES.filter(toolName => ctx.tools.get(toolName) !== undefined)
    assert.deepEqual(afterRemount, [], `二次 dispose 后仍有残留：${afterRemount.join(', ')}`)
  } finally {
    await ctx.fiber.dispose()
  }
})
test('method-library ④（mode=lead）：注册 lead_method_library_*、不注册 UI 投影、dispose/重挂洁净', async () => {
  const { ctx, fiber } = await mount({ mode: 'lead' })
  try {
    for (const toolName of LEAD_TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName)?.name, toolName, `lead 工具 ${toolName} 未注册到真 ToolRuntime`)
    }
    for (const editorTool of TOOL_NAMES) {
      assert.equal(ctx.tools.get(editorTool), undefined, `mode=lead 不得挂载 Method Editor 工具 ${editorTool}`)
    }
    assert.equal(await isProjectionRegistered(ctx, PROJECTION_KEY), false,
      `mode=lead 不得注册 UI 投影 ${PROJECTION_KEY}`)
    await fiber.dispose()
    const leaked = LEAD_TOOL_NAMES.filter(toolName => ctx.tools.get(toolName) !== undefined)
    assert.deepEqual(leaked, [], `dispose 后仍残留 lead 工具：${leaked.join(', ')}`)
    assert.ok(ctx.tools, 'dispose 贡献 fiber 不得拆掉 ToolRuntime')
    const remount = ctx.plugin({ inject: [...inject], apply }, { mode: 'lead' })
    await remount.await()
    for (const toolName of LEAD_TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName)?.name, toolName, `重挂后 ${toolName} 未恢复`)
    }
    await remount.dispose()
    assert.deepEqual(LEAD_TOOL_NAMES.filter(toolName => ctx.tools.get(toolName) !== undefined), [])
  } finally {
    await ctx.fiber.dispose()
  }
})
// 负例留证 2026-12-13：BUG-783——顶层 inject 包含 sessionProjections 时，headless/worker 只挂 tools
test('BUG-783 headless（仅 tools、无 sessionProjections）：mode=lead 立即挂载 lead 工具；mode=method-editor 延后等待直到 sessionProjections 就绪', async () => {
  const ctx = new Context()
  try {
    // 「tools 在线、sessionProjections 缺席」的组合以守住 BUG-783 的顶层 inject 契约。
    ctx.provide('systemPrompt', stubAs<Context['systemPrompt']>({
      tools: () => () => {},
    }))
    await ctx.plugin(ToolRuntime, {})
    await ctx.plugin({ name: NativeToolRegistry.name, inject: ['tools'], apply: NativeToolRegistry.apply }).await()
    const leadFiber = ctx.plugin({ inject: [...inject], apply }, { mode: 'lead' })
    await Promise.race([
      leadFiber.await(),
      new Promise<never>((_, reject) => { setTimeout(() => { reject(new Error('BUG-783 deadlock: lead mode blocked waiting for sessionProjections')) }, 500) }),
    ])
    for (const toolName of LEAD_TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName)?.name, toolName, `无 sessionProjections 时 mode=lead 仍必须注册 ${toolName}`)
    }
    await leadFiber.dispose()
    for (const toolName of LEAD_TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName), undefined, `dispose 后 ${toolName} 必须卸载`)
    }
    const editorFiber = ctx.plugin({ inject: [...inject], apply }, { mode: 'method-editor' })
    await editorFiber.await()
    for (const toolName of TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName), undefined, `缺 sessionProjections 时 mode=method-editor 不得提前注册 ${toolName}`)
    }
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionProjectionRegistry)
    const registry = ctx.get('sessionProjections')
    assert.ok(registry !== undefined)
    for (let i = 0; i < 20 && ctx.tools.get(TOOL_NAMES[0]!) === undefined; i += 1) {
      await new Promise(resolve => setTimeout(resolve, 5))
    }
    for (const toolName of TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName)?.name, toolName, `sessionProjections 上线后 mode=method-editor 必须自动完成注册 ${toolName}`)
    }
    assert.equal(await isProjectionRegistered(ctx, PROJECTION_KEY), true, '延迟挂载后 UI projection 必须生效')
    await editorFiber.dispose()
    for (const toolName of TOOL_NAMES) {
      assert.equal(ctx.tools.get(toolName), undefined, `延迟挂载 dispose 后 ${toolName} 必须卸载`)
    }
  } finally {
    await ctx.fiber.dispose()
  }
})
