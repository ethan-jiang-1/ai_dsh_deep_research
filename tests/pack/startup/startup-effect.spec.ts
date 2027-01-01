// startup-effect.spec.ts — Host 启动行的 effect 生命周期（2026-11-03 审计 P2/⑦）。
//
// 合同：`apply` 只能通过 `ctx.effect` 注册（dispose 即取消在途登记/建会话）；取消后不得再产生
// 新副作用（尤其 sessionController.create —— 重复 apply 不能多开 Lead 会话）。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type {} from '../../../vendor/dsh/packages/workspace/workspace/src/index.ts'
import { apply, inject } from '../../../packages/deep-research-pack/src/startup/index.ts'
import { makeWorkspaceStub } from '../host-fixture-helpers.ts'

const makeCtx = () => {
  const registryPaths: string[] = []
  const sessionCreates: unknown[] = []
  let workspacePath = ''
  const ctx = new Context()
  const effectSpy = vi.spyOn(ctx, 'effect')
  vi.spyOn(ctx.logger, 'info').mockImplementation(() => {})
  vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
  ctx.provide('workspaceRegistry', {
    create: async (path: string) => {
      registryPaths.push(path)
      await new Promise(resolve => setTimeout(resolve, 15))
      workspacePath = path
      return makeWorkspaceStub({ path, defaultEnvironmentId: 'env-startup-effect' })
    },
    get: () => undefined,
    environments: { mainDirectory: () => workspacePath },
  })
  const sessionController = {
    create: async (input: unknown) => {
      sessionCreates.push(input)
      return { sessionId: SessionId('session-x') }
    },
  }
  ctx.provide('sessionController', sessionController)
  return { ctx, effectSpy, registryPaths, sessionCreates }
}

test('apply 走 ctx.effect；dispose 后不再建会话（登记已发生，会话未发生）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drs-startup-'))
  const previous = process.env.DEEP_RESEARCH_WORKSPACE
  process.env.DEEP_RESEARCH_WORKSPACE = dir
  try {
    const { ctx, effectSpy, registryPaths, sessionCreates } = makeCtx()
    apply(ctx)
    assert.equal(effectSpy.mock.calls.length, 1, 'apply 必须只注册一个 effect')
    await ctx.fiber.dispose() // 模拟 HMR/dispose：abort 在途动作
    await new Promise(resolve => setTimeout(resolve, 50))
    assert.equal(registryPaths.length, 1, '工作区登记可以已发生（它先于取消点）')
    assert.deepEqual(sessionCreates, [], '取消后不得再建会话——重复 apply 不能多开')
  } finally {
    if (previous === undefined) delete process.env.DEEP_RESEARCH_WORKSPACE
    else process.env.DEEP_RESEARCH_WORKSPACE = previous
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-20：BUG-881——startup 的 inject 只含 workspaceRegistry；apply 时 ctx.get('sessionController')
// 可能尚缺（web 晚挂 sessionController），于是注册完工作区就永远早退，Lead 会话不建。
// 修复后 sessionController 进 inject，晚到服务也会启动。
test('BUG-881 apply 依赖 sessionController：晚挂服务也会触发 startup 建 Lead 会话', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drs-startup-late-'))
  const previous = process.env.DEEP_RESEARCH_WORKSPACE
  process.env.DEEP_RESEARCH_WORKSPACE = dir
  const ctx = new Context()
  try {
    const registryPaths: string[] = []
    const sessionCreates: unknown[] = []
    let workspacePath = ''
    vi.spyOn(ctx.logger, 'info').mockImplementation(() => {})
    vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    ctx.provide('workspaceRegistry', {
      create: async (path: string) => {
        registryPaths.push(path)
        workspacePath = path
        return makeWorkspaceStub({ id: 'ws-881-late', path, defaultEnvironmentId: 'env-881-late' })
      },
      get: () => undefined,
      environments: { mainDirectory: () => workspacePath },
    })
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.deepEqual(registryPaths, [], 'sessionController 未到前 apply 不应运行（inject 等待而非同步 ctx.get 早退）')
    ctx.provide('sessionController', {
      create: async (input: unknown) => { sessionCreates.push(input); return { sessionId: SessionId('session-late') } },
    })
    await fiber.await()
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(registryPaths.length, 1)
    assert.deepEqual(sessionCreates, [{ workspaceId: 'ws-881-late', agentPreset: 'lead' }])
  } finally {
    await ctx.fiber.dispose()
    if (previous === undefined) delete process.env.DEEP_RESEARCH_WORKSPACE
    else process.env.DEEP_RESEARCH_WORKSPACE = previous
    rmSync(dir, { recursive: true, force: true })
  }
})
