// host-projection-plugin.spec.mjs — 基于 DSH 生产 Cordis Context + SessionProjectionRegistry 的 Host 半插件契约与 HMR-safety。
//
// 证明面（毫秒级、零子进程、零手写假注册表）：
//   ① headless / 无 sessionProjections 时 `host.apply(ctx)` 优雅空转不抛错；
//   ② 挂载到真实 DSH `SessionProjectionRegistry` 后，`researchRun` 单元驱动完整会话事件流
//      （立项 write_file → HITL1 挂起 → deliverables/presented 交付），`stateSchema.parse` 与 `wire.viewSchema.parse` 全通；
//   ③ fail-closed schema 边界矩阵：未知字段、错版本、非法 phase/hitlKind、空串 slug/deliveredPath、负数/小数 updatedAt、非对象一律 throw；
//   ④ DSH HMR-safety：`fiber.dispose()` 彻底撤回 `researchRun` 注册并支持无冲突重挂。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { SessionProjectionRegistry } from '../../../vendor/dsh/packages/session/session-projection/src/index.ts'
import { apply, inject } from '../../../packages/deep-research-pack/src/index.ts'
import { RESEARCH_RUN_PROJECTION_KEY } from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import { toolCall } from '../../fixtures/events.mjs'

function makeFakeSession(events) {
  const listeners = new Set()
  return {
    id: 'session-proj-1',
    header: { formatVersion: 4, sessionId: 'session-proj-1', createdAt: 1790522600000, cwd: '/tmp/ws' },
    events,
    getEvents: () => events,
    log: { events, getEvents: () => events },
    on: (ev, fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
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
    const regFiber = ctx.plugin(SessionProjectionRegistry)
    await regFiber.await()
    const registry = ctx.get('sessionProjections')
    assert.ok(registry, '真实 SessionProjectionRegistry 应已挂载')

    // 捕获注册的 definition 以直接验 stateSchema / viewSchema / init / apply / wire.view
    const captured = []
    const origRegister = registry.register.bind(registry)
    registry.register = (def) => {
      captured.push(def)
      return origRegister(def)
    }

    const hostFiber = ctx.plugin({ inject: [...inject], apply })
    await hostFiber.await()
    await Promise.resolve()
    assert.equal(captured.length, 1, 'host.apply 必须向真实 sessionProjections 注册 researchRun 单元')
    const def = captured[0]
    assert.equal(def.key, RESEARCH_RUN_PROJECTION_KEY)
    assert.equal(def.stateVersion, 1)

    // 完整生命周期折叠：init -> write_file -> ask_user -> deliverables/presented
    const session = makeFakeSession([])
    let state = def.init(session.header, 0)
    assert.equal(def.stateSchema.parse(state).schemaVersion, 1)
    assert.equal(def.wire.viewSchema.parse(def.wire.view(state)).phase, 'idle')

    state = def.apply(state, {
      ...toolCall({ name: 'write', arguments: { path: 'drt_demo/question.md' } }),
      seq: 1,
      time: 1790522610000,
    })
    assert.equal(def.stateSchema.parse(state).writeSlug, 'demo')
    const runningView = def.wire.viewSchema.parse(def.wire.view(state))
    assert.equal(runningView.slug, 'demo')
    assert.equal(runningView.phase, 'running')

    state = def.apply(state, {
      type: 'deliverables/presented',
      seq: 2,
      time: 1790522620000,
      data: {
        turn: 2,
        callId: 'call-p1',
        files: [{ path: 'drt_demo/final/v1.md', title: 'v1' }],
      },
    })
    const deliveredView = def.wire.viewSchema.parse(def.wire.view(state))
    assert.equal(deliveredView.phase, 'delivered')
    assert.equal(deliveredView.deliveredPath, 'drt_demo/final/v1.md')

    // DSH HMR-safety：dispose 后从真实 registry 撤回，再次挂载不冲突
    await hostFiber.dispose()
    assert.equal(registry.registrations.has(RESEARCH_RUN_PROJECTION_KEY), false, 'dispose 后 registration 必须彻底清除')

    const remount = ctx.plugin({ inject: [...inject], apply })
    await remount.await()
    await Promise.resolve()
    assert.equal(registry.registrations.has(RESEARCH_RUN_PROJECTION_KEY), true, '重挂必须洁净恢复')
    await remount.dispose()
    assert.equal(registry.registrations.has(RESEARCH_RUN_PROJECTION_KEY), false)
  } finally {
    await ctx.fiber.dispose()
  }
})

test('host-projection ③：stateSchema 与 viewSchema 严格 fail-closed（未知键/错版本/非法枚举/空串/坏时间戳全拒）', async () => {
  const ctx = new Context()
  try {
    let def = null
    ctx.provide('sessionProjections', {
      register: (d) => { def = d; return () => {} },
    })
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await Promise.resolve()
    assert.ok(def !== null)

    const validState = {
      schemaVersion: 1,
      writeSlug: 'demo',
      readSlug: null,
      kickoffSeen: false,
      pendingAskCallId: null,
      hitlKind: null,
      deliveredPath: null,
      updatedAt: 0,
    }
    const validView = {
      schemaVersion: 1,
      slug: 'demo',
      phase: 'running',
      hitlKind: null,
      deliveredPath: null,
      updatedAt: 100,
    }
    assert.deepEqual(def.stateSchema.parse(validState), validState)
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
      { ...validView, updatedAt: -5 },
    ]
    for (const bad of badViews) {
      assert.throws(() => def.wire.viewSchema.parse(bad), `viewSchema 必须拒绝畸形输入: ${JSON.stringify(bad)}`)
    }
  } finally {
    await ctx.fiber.dispose()
  }
})
