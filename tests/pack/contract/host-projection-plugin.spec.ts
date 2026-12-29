// host-projection-plugin.spec.ts — 基于 DSH 生产 Cordis Context + SessionProjectionRegistry 的 Host 半插件契约与 HMR-safety。
//
// 证明面（毫秒级、零子进程、零手写假注册表）：
//   ① headless / 无 sessionProjections 时 `host.apply(ctx)` 优雅空转不抛错；
//   ② 挂载到真实 DSH `SessionProjectionRegistry` 后，`researchRun` 单元驱动完整会话事件流
//      （立项 write_file → HITL1 挂起 → deliverables/presented 交付），`stateSchema.parse` 与 `wire.viewSchema.parse` 全通；
//   ③ fail-closed schema 边界矩阵：未知字段、错版本、非法 phase/hitlKind、空串 slug/deliveredPath、负数/小数 updatedAt、非对象一律 throw；
//   ④ DSH HMR-safety：`fiber.dispose()` 彻底撤回 `researchRun` 注册并支持无冲突重挂。
import { test } from 'vitest'
import { createDetachedSession } from '../detached-session-helpers.ts'
import assert from 'node:assert/strict'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { Session, SESSION_FORMAT_VERSION, SessionId, SessionLogOffset, SessionSeq } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type {} from '../../../vendor/dsh/packages/team/agent-team/src/types.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import type {} from '../../../vendor/dsh/packages/deliverables/tool-present/src/types.ts'
import { SessionProjectionRegistry } from '../../../vendor/dsh/packages/session/session-projection/src/index.ts'
import type { SessionStateKeySelection, SessionStateRegistration, SessionStoredStateRows } from '../../../vendor/dsh/packages/core/session-data/src/data.ts'
import { MemorySessionDataService } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import type { ProjectionDefinition } from '../../../vendor/dsh/packages/session/session-projection/src/index.ts'
import { apply, inject } from '../../../packages/deep-research-pack/src/index.ts'
import { RESEARCH_RUN_PROJECTION_KEY } from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import type { ResearchRunProjection, ResearchRunProjectionState } from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function isProjectionActive(registry: SessionProjectionRegistry, key: string): boolean {
  // 0.3.0：registration 探测走 summaryKeys（wire unit 的在册键集），restore/checkpoint 已删。
  return (registry.summaryKeys() as ReadonlySet<string>).has(key)
}

function makeFakeSession(events: unknown[]) {
  const listeners = new Set<(...args: unknown[]) => void>()
  return {
    id: 'session-proj-1',
    header: { version: 4 as const, id: SessionId('session-proj-1'), createdAt: 1790522600000, cwd: '/tmp/ws', isSeeded: false, delegationDepth: 0 },
    events,
    getEvents: () => events,
    log: { events, getEvents: () => events },
    on: (_ev: string, fn: (...args: unknown[]) => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
  }
}

interface ProjectionHandleStub {
  stateOf: () => ResearchRunProjectionState
  readerFor: () => () => ResearchRunProjectionState
  dispose: () => Promise<void>
}

type CapturedResearchDef = ProjectionDefinition<'researchRun', ResearchRunProjectionState> & {
  stateVersion: number
  wire: {
    viewSchema: { parse: (v: unknown) => ResearchRunProjection }
    view: (s: ResearchRunProjectionState) => ResearchRunProjection
  }
}

test('host-projection ①：headless（无 sessionProjections）时 apply 优雅空转不抛错', async () => {
  const ctx = new Context()
  try {
    assert.deepEqual(inject, [])
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await fiber.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})

test('host-projection ②：在真实 DSH SessionProjectionRegistry 上注册、折叠事件流并支持 HMR dispose/重挂', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(MemorySessionDataService).await()
    const regFiber = ctx.plugin(SessionProjectionRegistry)
    await regFiber.await()
    const registry = ctx.get('sessionProjections')
    assert.ok(registry, '真实 SessionProjectionRegistry 应已挂载')

    // 捕获注册的 definition 以直接验 stateSchema / viewSchema / init / apply / wire.view
    const captured: CapturedResearchDef[] = []
    const origRegister = registry.register.bind(registry)
    registry.register = ((def: CapturedResearchDef) => {
      captured.push(def)
      return origRegister(def)
    })

    const hostFiber = ctx.plugin({ inject: [...inject], apply })
    await hostFiber.await()
    await Promise.resolve()
    assert.equal(captured.length, 1, 'host.apply 必须向真实 sessionProjections 注册 researchRun 单元')
    const def = captured[0]
    assert.ok(def !== undefined)
    assert.equal(def.key, RESEARCH_RUN_PROJECTION_KEY)
    // BUG-929：state 新增 inheritedEventCount（seeded fork 的 fold 语义变化）→ stateVersion 升 2 使旧 checkpoint 失效。
    assert.equal(def.stateVersion, 2)

    // 完整生命周期折叠：init -> write_file -> ask_user -> deliverables/presented
    const session = makeFakeSession([])
    let state = def.init(session.header, SessionLogOffset(0))
    assert.equal(def.stateSchema.parse(state).schemaVersion, 1)
    assert.equal(def.wire.viewSchema.parse(def.wire.view(state)).phase, 'idle')

    state = def.apply(state, {
      type: 'tool/call',
      seq: SessionSeq(1),
      time: 1790522610000,
      data: {
        turn: 1,
        step: 1,
        callId: ToolCallId('call-w1'),
        name: 'write',
        arguments: JSON.stringify({ path: 'drt_demo/question.md' }),
      },
    })
    assert.equal(def.stateSchema.parse(state).writeSlug, 'demo')
    const runningView = def.wire.viewSchema.parse(def.wire.view(state))
    assert.equal(runningView.slug, 'demo')
    assert.equal(runningView.phase, 'running')

    state = def.apply(state, stubAs<Parameters<CapturedResearchDef['apply']>[1]>({
      type: 'deliverables/presented',
      seq: SessionSeq(2),
      time: 1790522620000,
      data: {
        turn: 2,
        callId: ToolCallId('call-p1'),
        files: [{ path: 'drt_demo/final/v1.md', description: 'v1' }],
      },
    }))
    const deliveredView = def.wire.viewSchema.parse(def.wire.view(state))
    assert.equal(deliveredView.phase, 'delivered')
    assert.equal(deliveredView.deliveredPath, 'drt_demo/final/v1.md')

    // DSH HMR-safety（0.2.2 projection-released-checkpoint）：dispose 后从活跃驱动退出
    assert.equal(registry.summaryKeys().has(RESEARCH_RUN_PROJECTION_KEY), true, '前置：researchRun 应在 summaryKeys 中活跃')
    await hostFiber.dispose()
    assert.equal(registry.summaryKeys().has(RESEARCH_RUN_PROJECTION_KEY), false, 'dispose 后 researchRun 必须退出 summaryKeys 活跃驱动')
    assert.equal(isProjectionActive(registry, RESEARCH_RUN_PROJECTION_KEY), false, 'dispose 后 registration 必须退出活跃 checkpoint')

    const remount = ctx.plugin({ inject: [...inject], apply })
    await remount.await()
    await Promise.resolve()
    assert.equal(registry.summaryKeys().has(RESEARCH_RUN_PROJECTION_KEY), true, '重挂必须洁净恢复')
    await remount.dispose()
    assert.equal(registry.summaryKeys().has(RESEARCH_RUN_PROJECTION_KEY), false)
    assert.equal(isProjectionActive(registry, RESEARCH_RUN_PROJECTION_KEY), false)
  } finally {
    await ctx.fiber.dispose()
  }
})

test('host-projection ③：stateSchema 与 viewSchema 严格 fail-closed（未知键/错版本/非法枚举/空串/坏时间戳全拒）', async () => {
  const ctx = new Context()
  try {
    let capturedDef: CapturedResearchDef | null = null
    ctx.provide('sessionProjections', stubAs<SessionProjectionRegistry>({
      register: async (d: CapturedResearchDef) => {
        capturedDef = d
        return {
          stateOf: () => stubAs<ResearchRunProjectionState>({}),
          readerFor: () => () => stubAs<ResearchRunProjectionState>({}),
          dispose: async () => {},
        }
      },
    }))
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await Promise.resolve()
    assert.ok(capturedDef !== null)
    const def: CapturedResearchDef = capturedDef

    const validState = {
      schemaVersion: 1,
      writeSlug: 'demo',
      readSlug: null,
      kickoffSeen: false,
      pendingAskCallId: null,
      hitlKind: null,
      deliveredPath: null,
      cwd: null,
      deliveredTurn: null,
      reopenedAt: null,
      updatedAt: 0,
    }
    const validView = {
      schemaVersion: 1,
      slug: 'demo',
      phase: 'running',
      hitlKind: null,
      deliveredPath: null,
      reopenedAt: null,
      updatedAt: 100,
    }
    assert.deepEqual(def.stateSchema.parse(validState), validState)
    // 旧 checkpoint 同 stateVersion 内无 cwd：只验证 stateSchema 字段向后兼容（不覆盖 decodeCheckpoint 的 stateVersion 丢弃行为）。
    const { cwd: _cwd, ...legacyState } = validState
    assert.deepEqual(def.stateSchema.parse(legacyState), validState)
    assert.deepEqual(def.wire.viewSchema.parse(validView), validView)

    const badStates = [
      null,
      [],
      { ...validState, extraKey: 1 },
      { ...validState, schemaVersion: 2 },
      { ...validState, kickoffSeen: 'yes' },
      { ...validState, hitlKind: 'hitl9' },
      { ...validState, writeSlug: '' },
      { ...validState, deliveredPath: '' },
      { ...validState, deliveredTurn: -1 },
      { ...validState, reopenedAt: 1.5 },
      { ...validState, updatedAt: -1 },
      { ...validState, updatedAt: 1.5 },
    ]
    for (const bad of badStates) {
      assert.throws(() => def.stateSchema.parse(bad), `stateSchema 必须拒绝畸形输入: ${JSON.stringify(bad)}`)
    }

    const badViews = [
      null,
      [],
      { ...validView, extraKey: true },
      { ...validView, schemaVersion: 0 },
      { ...validView, phase: 'unknown-phase' },
      { ...validView, hitlKind: 'invalid' },
      { ...validView, slug: '' },
      { ...validView, deliveredPath: '' },
      { ...validView, reopenedAt: -2 },
      { ...validView, updatedAt: -5 },
    ]
    for (const bad of badViews) {
      assert.throws(() => def.wire.viewSchema.parse(bad), `viewSchema 必须拒绝畸形输入: ${JSON.stringify(bad)}`)
    }
  } finally {
    await ctx.fiber.dispose()
  }
})

test('host-projection ④：异步 sessionProjections.register 晚于 fiber.dispose 解析时自动撤回，无 HMR 泄漏', async () => {
  const ctx = new Context()
  try {
    let resolveRegister: ((handle: ProjectionHandleStub) => void) | undefined
    let handleDisposed = 0
    ctx.provide('sessionProjections', stubAs<SessionProjectionRegistry>({
      register: (() => new Promise<ProjectionHandleStub>((resolve) => {
        resolveRegister = resolve
      })),
    }))
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await Promise.resolve()
    assert.ok(resolveRegister !== undefined, '前置：apply 必须发起 sessionProjections.register')

    // 在 register 尚未 resolve 前就卸载 fiber
    await fiber.dispose()
    resolveRegister({
      stateOf: () => stubAs<ResearchRunProjectionState>({}),
      readerFor: () => () => stubAs<ResearchRunProjectionState>({}),
      dispose: async () => {
        handleDisposed += 1
      },
    })
    await new Promise(r => setTimeout(r, 10))
    assert.equal(handleDisposed, 1, 'fiber 先于 register 解析而卸载时，迟到句柄必须被自动 dispose')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('host-projection ⑤：仅 Lead 根会话自动启用 Agent Teams（method-editor/非 Lead/subagent 零污染；resume 尊重显式关；HMR 卸载清监听）', async () => {
  const ctx = new Context()
  try {
    const calls: Array<{ id: string; enabled: boolean }> = []
    const presetBySession = new Map<string, string | undefined>()
    interface AgentTeamsStub {
      isEnabled: () => boolean
      setEnabled: (agent: Agent, enabled: boolean) => Promise<void>
    }
    ctx.provide('agentTeams', stubAs<AgentTeamsStub>({
      isEnabled: () => false,
      setEnabled: async (agent: Agent, enabled: boolean) => {
        calls.push({ id: agent.id, enabled })
      },
    }))
    ctx.provide('agentPresets', stubAs<Context['agentPresets']>({
      presetForSession: (session: { id: string; header?: { agentPreset?: string } }) =>
        presetBySession.get(session.id) ?? session.header?.agentPreset ?? null,
    }))

    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()

    const makeAgent = (id: string, { preset, origin, isSeeded = false, seed }: {
      preset?: string
      origin?: 'subagent'
      isSeeded?: boolean
      seed?: (session: Session) => void
    }): Agent => {
      if (preset !== undefined) presetBySession.set(id, preset)
      const session = createDetachedSession(id, [], {
        version: SESSION_FORMAT_VERSION,
        id: SessionId(id),
        createdAt: 0,
        cwd: '/tmp/ws',
        isSeeded,
        delegationDepth: 0,
        ...(preset === undefined ? {} : { agentPreset: preset }),
        ...(origin === undefined ? {} : { origin }),
      }, isSeeded ? SessionLogOffset(0) : undefined)
      seed?.(session)
      return stubAs<Agent>({
        id: SessionId(id),
        session,
      })
    }

    // 1) Lead 根会话 startup → 自动开启
    await ctx.serial('agent/created', { agent: makeAgent('s-lead-1', { preset: 'lead' }), source: 'startup' })
    // 2) method-editor 根会话 startup → 绝不开启
    await ctx.serial('agent/created', { agent: makeAgent('s-me-1', { preset: 'method-editor' }), source: 'startup' })
    // 3) scout 独立根会话 startup → 绝不开启
    await ctx.serial('agent/created', { agent: makeAgent('s-scout-1', { preset: 'scout' }), source: 'startup' })
    // 4) subagent（即使 preset=lead）→ 绝不开启
    await ctx.serial('agent/created', { agent: makeAgent('s-sub-1', { preset: 'lead', origin: 'subagent' }), source: 'startup' })
    // 5) 历史 0.2.1 Lead 恢复（无 team/mode 事件）→ 自动开启
    await ctx.serial('agent/created', {
      agent: makeAgent('s-lead-legacy', { preset: 'lead', seed: s => s.append('turn/start', { turn: 1 }) }),
      source: 'resume',
    })
    // 6) 显式关过 team/mode: false 的 Lead 恢复 → 尊重关闭，不翻回 true
    await ctx.serial('agent/created', {
      agent: makeAgent('s-lead-off', { preset: 'lead', seed: s => s.append('team/mode', { enabled: false }) }),
      source: 'resume',
    })
    // 7) BUG-852：fork 子会话（isSeeded=true, origin 缺席, 继承 preset=lead）→ 绝不自动开启 Teams
    await ctx.serial('agent/created', {
      agent: makeAgent('s-lead-fork', { preset: 'lead', isSeeded: true }),
      source: 'startup',
    })

    assert.deepEqual(calls, [
      { id: 's-lead-1', enabled: true },
      { id: 's-lead-legacy', enabled: true },
    ])

    // 7) HMR 卸载后监听必须撤销
    await fiber.dispose()
    await ctx.serial('agent/created', { agent: makeAgent('s-lead-after-dispose', { preset: 'lead' }), source: 'startup' })
    assert.equal(calls.length, 2, 'fiber.dispose 后不得继续监听 agent/created')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-20：BUG-881——src/index.ts 只听 agent/created，不听 agent-preset/selected：
// 空白 lead（已被自动开 team/mode）后来 select 为 method-editor 时仍留着 team/mode:true；且旧代码
// 用 presetForSession/header 而不先看 composedPreset（选择后 header 仍冻结为 lead）。
test('BUG-881 host-projection ⑥：agent-preset/selected 离开 lead 清 team/mode；composedPreset 优先', async () => {
  const ctx = new Context()
  try {
    const enabled = new WeakSet<object>()
    const calls: Array<{ id: string; enabled: boolean }> = []
    ctx.provide('agentTeams', stubAs<{ isEnabled(agent: Agent): boolean; setEnabled(agent: Agent, on: boolean): Promise<void> }>({
      isEnabled: agent => enabled.has(agent),
      setEnabled: async (agent, on) => {
        calls.push({ id: agent.id, enabled: on })
        if (on) enabled.add(agent)
        else enabled.delete(agent)
      },
    }))
    const composed = new WeakMap<object, string>()
    ctx.provide('agentPresets', stubAs<Context['agentPresets']>({
      composedPreset: (agentCtx: object) => composed.get(agentCtx),
      presetForSession: () => null,
    }))
    const agentsById = new Map<string, Agent>()
    ctx.provide('agents', stubAs<Context['agents']>({ get: (id: string) => agentsById.get(id) }))
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()

    const session = createDetachedSession('s-881-team', [], {
      version: SESSION_FORMAT_VERSION,
      id: SessionId('s-881-team'),
      createdAt: 0,
      cwd: '/tmp/ws',
      isSeeded: false,
      delegationDepth: 0,
      agentPreset: 'lead',
    })
    const agentCtx = {} as Context
    const agent = stubAs<Agent>({ id: SessionId('s-881-team'), session, ctx: agentCtx })
    agentsById.set('s-881-team', agent)
    composed.set(agentCtx, 'lead')
    enabled.add(agent)
    // 模拟 select(method-editor) 已 recompose：composedPreset 变 method-editor（header 仍冻结 lead）
    composed.set(agentCtx, 'method-editor')
    await ctx.serial('agent-preset/selected' as never, agent.id, 'method-editor')
    await Promise.resolve()
    assert.deepEqual(calls, [{ id: 's-881-team', enabled: false }], '离开 lead 必须清掉遗留 team/mode')
    assert.equal(enabled.has(agent), false)

    // composedPreset 优先：header lead 仍是旧值，但选择后的 composedPreset=method-editor → 不得 auto-enable
    const s2 = createDetachedSession('s-881-composed', [], {
      version: SESSION_FORMAT_VERSION,
      id: SessionId('s-881-composed'),
      createdAt: 0,
      cwd: '/tmp/ws',
      isSeeded: false,
      delegationDepth: 0,
      agentPreset: 'lead',
    })
    const ctx2 = {} as Context
    const a2 = stubAs<Agent>({ id: SessionId('s-881-composed'), session: s2, ctx: ctx2 })
    composed.set(ctx2, 'method-editor')
    await ctx.serial('agent/created', { agent: a2, source: 'startup' })
    assert.deepEqual(calls, [{ id: 's-881-team', enabled: false }], 'composedPreset=method-editor 时不得按冻结 header=lead 自动开启')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-21：BUG-929——projection definition.init 不接 vendor 传入的 inheritedEventCount，
// seeded fork 的继承前缀仍被 apply 折成 hitl_pending；vendor user-questions 同源跳过 seq < inheritedEventCount。
test('BUG-929 host-projection：definition.init(header, inheritedEventCount) 跳过继承前缀，fork 自己的事件仍折叠', async () => {
  const ctx = new Context()
  try {
    let capturedDef: CapturedResearchDef | null = null
    ctx.provide('sessionProjections', stubAs<SessionProjectionRegistry>({
      register: async (d: CapturedResearchDef) => {
        capturedDef = d
        return {
          stateOf: () => stubAs<ResearchRunProjectionState>({}),
          readerFor: () => () => stubAs<ResearchRunProjectionState>({}),
          dispose: async () => {},
        }
      },
    }))
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await Promise.resolve()
    assert.ok(capturedDef !== null)
    const def: CapturedResearchDef = capturedDef

    const header = stubAs<Parameters<CapturedResearchDef['init']>[0]>({
      version: 4, id: SessionId('session-proj-fork'), createdAt: 1000, cwd: '/tmp/ws', isSeeded: true, delegationDepth: 0,
    })
    const inheritedAsk = {
      type: 'tool/call', seq: SessionSeq(0), time: 1100,
      data: { turn: 1, name: 'ask_user_question', callId: 'ask-fork-inherited', arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) },
    }
    const ownAsk = {
      type: 'tool/call', seq: SessionSeq(1), time: 2100,
      data: { turn: 2, name: 'ask_user_question', callId: 'ask-fork-own', arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) },
    }

    let state = def.init(header, SessionLogOffset(1))
    assert.equal(def.wire.view(state).phase, 'idle', 'init 后为 idle')
    state = def.apply(state, stubAs<Parameters<CapturedResearchDef['apply']>[1]>(inheritedAsk as never))
    assert.equal(def.wire.view(state).phase, 'idle', 'seq < inheritedEventCount 的继承 ask 不得折成 hitl_pending')
    state = def.apply(state, stubAs<Parameters<CapturedResearchDef['apply']>[1]>(ownAsk as never))
    assert.equal(def.wire.view(state).phase, 'hitl_pending', '负控：fork 自己的 ask 仍折成 hitl_pending')
    assert.equal(def.stateSchema.parse(state).pendingAskCallId, 'ask-fork-own')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('host-projection ⑤：动态 stateVersion 升级守卫（真实 SessionStateRegistry.decodeCheckpoint 丢弃旧 ver 并保留兄弟行）', async () => {
  const { SessionStateRegistry } = await import('../../../vendor/dsh/packages/core/session-data/src/state.ts')
  const { methodLibraryOperationProjection } = await import('../../../packages/deep-research-pack/src/lib/method-library/method-library-commands.ts')
  const ctx = new Context()
  try {
    let capturedDef: CapturedResearchDef | null = null
    ctx.provide('sessionProjections', stubAs<SessionProjectionRegistry>({
      register: async (d: CapturedResearchDef) => {
        capturedDef = d
        return {
          stateOf: () => stubAs<ResearchRunProjectionState>({}),
          readerFor: () => () => stubAs<ResearchRunProjectionState>({}),
          dispose: async () => {},
        }
      },
    }))
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await Promise.resolve()
    assert.ok(capturedDef !== null)

    const registry = new SessionStateRegistry()
    type AnyStateReg = SessionStateRegistration<string, unknown>
    type StateSchemaNonNull = NonNullable<AnyStateReg['stateSchema']>
    const siblingDef = stubAs<AnyStateReg>({
      key: 'sibling-meta',
      stateVersion: 1,
      stateSchema: stubAs<StateSchemaNonNull>({ parse: (v: unknown) => v }),
      init: () => ({ ok: false }),
      apply: (s: unknown) => s,
    })
    const defs = [capturedDef, methodLibraryOperationProjection] as const
    const dSibling = registry.retain(ctx, siblingDef)
    try {
      for (const def of defs) {
        const dUnit = registry.retain(ctx, stubAs<AnyStateReg>({
          key: def.key,
          stateVersion: def.stateVersion,
          stateSchema: stubAs<StateSchemaNonNull>(def.stateSchema ?? {}),
          init: (header, inheritedEventCount) => def.init(header, inheritedEventCount),
          apply: (state, event) => def.apply(stubAs<Parameters<typeof def.apply>[0]>(state ?? {}), event),
        }))
        try {
          const validVal = def.init(stubAs<Parameters<typeof def.init>[0]>({
            version: SESSION_FORMAT_VERSION,
            id: SessionId(`sv-${def.key}`),
            createdAt: 1000,
            cwd: '/ws',
            isSeeded: false,
            delegationDepth: 0,
            agentPreset: 'lead',
          }), SessionLogOffset(0))
          const staleRows: SessionStoredStateRows = {
            'sibling-meta': { ver: 1, seq: SessionSeq(5), val: { ok: true } },
            [def.key]: { ver: def.stateVersion - 1, seq: SessionSeq(5), val: validVal },
          }
          const keys: SessionStateKeySelection = stubAs<SessionStateKeySelection>(['sibling-meta', def.key])
          const partial = registry.decodeCheckpoint(staleRows, keys)
          assert.ok(partial !== undefined, `${def.key}: 兄弟行有效时 decodeCheckpoint 返回非 undefined 部分快照`)
          assert.equal(Object.hasOwn(partial.states, 'sibling-meta'), true, `${def.key}: 兄弟行必须保留`)
          assert.equal(Object.hasOwn(partial.states, def.key), false, `${def.key}: ver=${def.stateVersion - 1} 旧行必须被 decodeCheckpoint 跳过`)

          const currentRows: SessionStoredStateRows = {
            'sibling-meta': { ver: 1, seq: SessionSeq(5), val: { ok: true } },
            [def.key]: { ver: def.stateVersion, seq: SessionSeq(5), val: validVal },
          }
          const full = registry.decodeCheckpoint(currentRows, keys)
          assert.ok(full !== undefined)
          assert.equal(Object.hasOwn(full.states, def.key), true, `${def.key}: ver=${def.stateVersion} 当前行必须解码成功`)
        } finally {
          await dUnit.dispose()
        }
      }
    } finally {
      await dSibling.dispose()
    }
  } finally {
    await ctx.fiber.dispose()
  }
})
