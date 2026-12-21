// core-decoupling.spec.ts — Phase 0 壳核分离白名单隔离与 HITL 细粒度分类契约（keyless）。
//
// 负例留证 2026-12-21（N1）：将 src/content/manual-filter.ts 的 shouldInjectManual 改回黑名单
//   （仅排除 method-editor）→ 下方「非研究 preset 零手册污染」用例立即对 'deals'/'standard' 报红；还原 → 绿。
// 负例留证 2026-12-21（N2）：去掉 src/guards/index.ts 的 isForeignPreset 短路与 src/index.ts 标题过滤
//   → 'deals' 会话 8 次工具失败后被深研熔断拦截、且 turn/end 被深研标题兜底改名报红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import { SESSION_FORMAT_VERSION, SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { presetRoles, workerPresets } from '../../../checks/lib/shared/roles.ts'
import { createDetachedSession } from '../detached-session-helpers.ts'
import { mountToolHostBase } from '../dsh-host-bench-helpers.ts'
import { manualTextForPreset, shouldInjectManual } from '../../../packages/deep-research-pack/src/content/manual-filter.ts'
import { apply as applyGuards } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { apply as applyHost } from '../../../packages/deep-research-pack/src/index.ts'
import { classifyHitlCard } from '../../../packages/deep-research-pack/src/hitl.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

test('N1：manual-filter 严格白名单——盘上研究 preset/worker 注入，非研究/外部/空 preset 零污染', () => {
  const manual = '# 研究手册\n## 分层铁律\n正文\n## 交互纪律\nHITL\n'
  const allRoles = presetRoles(ROOT)
  const allWorkers = workerPresets(ROOT)
  assert.ok(allRoles.length >= 5, '防空语料：盘上 preset 角色数异常')
  assert.ok(allWorkers.length >= 2, '防空语料：盘上 worker 数异常')

  for (const role of allRoles) {
    if (role === 'method-editor') {
      assert.equal(shouldInjectManual(role), false)
      assert.equal(manualTextForPreset(manual, role), '')
    } else {
      assert.equal(shouldInjectManual(role), true, `研究角色 ${role} 应在白名单内`)
      assert.equal(manualTextForPreset(manual, role), manual)
    }
  }
  for (const worker of allWorkers) {
    assert.equal(shouldInjectManual(worker), true, `worker ${worker} 应在白名单内`)
    const text = manualTextForPreset(manual, worker)
    assert.ok(text.includes('## 分层铁律'))
    assert.equal(text.includes('## 交互纪律'), false)
  }

  for (const foreign of ['deals', 'standard', 'chat', 'ptc', 'minimal', 'cordis', 'custom-plugin', '', '   ', null, undefined]) {
    assert.equal(shouldInjectManual(foreign), false, `非研究 preset (${String(foreign)}) 不得命中白名单`)
    assert.equal(manualTextForPreset(manual, foreign), '', `非研究 preset (${String(foreign)}) 必须返回空串`)
  }
})

test('N2：guards 研究作用域短路——deals 会话连败 9 次与调工具零拦截，lead 会话正常触发熔断', async () => {
  const ctx = new Context()
  try {
    await mountToolHostBase(ctx)
    const guardsFiber = ctx.plugin({ inject: ['tools'], apply: applyGuards })
    await guardsFiber.await()

    let failingCalls = 0
    ctx.tools.register(defineTool({
      name: 'deals_probe_fail',
      description: 'always fails to test failure streak isolation',
      parameters: {},
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: String(value) }],
      },
      execute: async () => {
        failingCalls += 1
        throw new Error(`simulated failure ${failingCalls}`)
      },
    }))
    ctx.tools.register(defineTool({
      name: 'deals_probe_ok',
      description: 'succeeds when not blocked by circuit breaker',
      parameters: {},
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: String(value) }],
      },
      execute: async () => 'ok',
    }))

    const makeAgent = (id: string, agentPreset: string): Agent => {
      const session = createDetachedSession(id, [], {
        createdAt: Date.now(),
        cwd: ROOT,
        agentPreset,
        delegationDepth: 0,
      })
      return stubAs<Agent>({ id: SessionId(id), session, ctx })
    }

    const runTool = async (name: string, agent: Agent, tag: string) => {
      const batch = await ctx.tools.execute({
        signal: new AbortController().signal,
        calls: [{
          type: 'tool-call',
          id: ToolCallId(tag),
          name,
          arguments: '{}',
        }],
        agent,
      })
      const first = batch.results[0]
      assert.ok(first !== undefined)
      return first.result
    }

    const dealsAgent = makeAgent('sess-deals-guard-1', 'deals')
    const leadAgent = makeAgent('sess-lead-guard-1', 'lead')

    // 外部根 deals 派出的无 preset 子代理也必须被短路（不得被深研守卫误拦）
    const dealsPresetlessSub = stubAs<Agent>({
      id: SessionId('sess-deals-sub-1'),
      session: createDetachedSession('sess-deals-sub-1', [], {
        createdAt: Date.now(),
        cwd: ROOT,
        origin: 'subagent',
        delegationDepth: 1,
      }),
      ctx,
    })
    ctx.provide('subagents' as never, {
      rootOf: (a: unknown) => (a === dealsPresetlessSub ? dealsAgent : a),
      namesOf: () => undefined,
    } as never)

    // deals 连败 9 次（超过 8 次熔断阈值）后仍可正常执行后续工具，零干扰
    for (let i = 0; i < 9; i += 1) {
      const res = await runTool('deals_probe_fail', dealsAgent, `deals-fail-${i}`)
      assert.equal(res.isError, true)
    }
    const dealsOk = await runTool('deals_probe_ok', dealsAgent, 'deals-ok-after-9')
    assert.equal(dealsOk.isError, false, 'deals 外部预设绝不得被深研 failureStreak 熔断拦截')

    // deals 派出的无 preset 子代理连败 9 次后也必须零拦截
    for (let i = 0; i < 9; i += 1) {
      const res = await runTool('deals_probe_fail', dealsPresetlessSub, `deals-sub-fail-${i}`)
      assert.equal(res.isError, true)
    }
    const dealsSubOk = await runTool('deals_probe_ok', dealsPresetlessSub, 'deals-sub-ok-after-9')
    assert.equal(dealsSubOk.isError, false, 'deals 外部根派出的无 preset 子代理不得被深研熔断拦截')

    // lead 连败 8 次后第 9 次必须被深研熔断拦截（正反对照）
    for (let i = 0; i < 8; i += 1) {
      const res = await runTool('deals_probe_fail', leadAgent, `lead-fail-${i}`)
      assert.equal(res.isError, true)
    }
    const leadBlocked = await runTool('deals_probe_ok', leadAgent, 'lead-blocked-after-8')
    assert.equal(leadBlocked.isError, true, 'lead 研究预设达到 8 次连败后应被深研熔断拦截')
    assert.equal((leadBlocked.error as { info?: { code?: string } } | undefined)?.info?.code, 'TOOL_FAILURE_CIRCUIT_OPEN')

    await guardsFiber.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})

test('N2-title：Host 热会话 turn/end 标题兜底跳过 deals 等外部预设，对 lead 正常补写', async () => {
  const ctx = new Context()
  const renamed: Array<{ id: string; title: string }> = []
  try {
    const liveSessions = new Map<string, unknown>()
    ctx.provide('sessions', {
      get: (id: string) => liveSessions.get(id),
    })
    ctx.provide('sessionTitle', {
      get: () => undefined,
      rename: (session: { id: string }, title: string) => {
        renamed.push({ id: session.id, title })
      },
    })
    const hostFiber = ctx.plugin({ inject: [], apply: applyHost })
    await hostFiber.await()

    const makeSession = (id: string, agentPreset: string) => {
      const session = {
        id,
        header: {
          version: SESSION_FORMAT_VERSION,
          id: SessionId(id),
          createdAt: Date.now(),
          cwd: ROOT,
          agentPreset,
          isSeeded: false,
          delegationDepth: 0,
        },
        snapshotEvents: () => [{
          type: 'user/message',
          seq: 1,
          time: Date.now(),
          data: { source: { kind: 'user' }, content: [{ type: 'text', text: '测试会话标题' }] },
        }],
      }
      liveSessions.set(id, session)
      return session
    }

    const dealsSession = makeSession('sess-deals-title', 'deals')
    const leadSession = makeSession('sess-lead-title', 'lead')
    ctx.emit('session/event' as never, dealsSession as never, { type: 'turn/end', seq: 2, time: Date.now(), data: { turn: 1 } } as never)
    ctx.emit('session/event' as never, leadSession as never, { type: 'turn/end', seq: 2, time: Date.now(), data: { turn: 1 } } as never)
    await new Promise<void>(resolve => queueMicrotask(resolve))
    await new Promise<void>(resolve => setImmediate(resolve))

    assert.equal(renamed.some(r => r.id === 'sess-deals-title'), false, '外部预设 deals 会话不得被深研标题兜底改名')
    assert.equal(renamed.some(r => r.id === 'sess-lead-title'), true, '研究预设 lead 无标题时应触发兜底命名')

    await hostFiber.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})

test('classifyHitlCard（./hitl 入口）：四态正负矩阵精确判型，未知/畸形一律返回 clarification', () => {
  // 结构化 ID 优先
  assert.equal(classifyHitlCard({ questions: [{ id: 'research_type', header: '类型', options: [] }] }), 'hitl1_intake')
  assert.equal(classifyHitlCard({ questions: [{ id: 'hitl1_plan', header: '计划确认', options: [] }] }), 'hitl1_plan')
  assert.equal(classifyHitlCard({ questions: [{ id: 'hitl2_delivery', header: '审阅', options: [] }] }), 'hitl2_delivery')
  // 直接传 SDK questions 数组
  assert.equal(classifyHitlCard([{ id: 'hitl1_plan', question: '确认计划' }]), 'hitl1_plan')
  assert.equal(classifyHitlCard([{ id: 'hitl2_delivery', question: '确认交付' }]), 'hitl2_delivery')

  // 中英锚定文案回落
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', question: '请选择研究类型' }] }), 'hitl1_intake')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', question: 'Pick research type' }] }), 'hitl1_intake')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', options: [{ label: '按计划开跑(Recommended)' }, { label: '修订计划' }] }] }), 'hitl1_plan')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', options: [{ label: 'Run as planned (Recommended)' }] }] }), 'hitl1_plan')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }] }), 'hitl2_delivery')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', options: [{ label: 'Finalize and deliver as-is' }] }] }), 'hitl2_delivery')

  // 负例：开放歧义题与畸形输入绝不猜测成 hitl1/hitl2
  assert.equal(classifyHitlCard({ questions: [{ id: 'entity_disambig', question: '华东科技指哪家子公司？' }] }), 'clarification')
  assert.equal(classifyHitlCard({ questions: [] }), 'clarification')
  assert.equal(classifyHitlCard([]), 'clarification')
  assert.equal(classifyHitlCard(null), 'clarification')
  assert.equal(classifyHitlCard(undefined), 'clarification')
  assert.equal(classifyHitlCard('not-an-object'), 'clarification')
})
