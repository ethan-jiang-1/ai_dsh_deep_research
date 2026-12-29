// guards-concurrency-and-lifecycle.spec.ts — Guards HMR dispose、inspector 遥测、workflow 超时/深度与连败熔断并发回归。
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import { type PostToolDecision } from '../../../vendor/dsh/packages/core/tools/src/contracts.ts'
import { createMessage, ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { apply, inject, name as guardsPluginName } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { cleanupWorkspaces, createRuntimeHarness, makeWorkspace, seedValidBundle, VALID_EVIDENCE } from './guards-harness-helpers.ts'

afterAll(() => {
  cleanupWorkspaces()
})


test('guards ④：HMR fiber.dispose() 彻底撤回 guard 与 post-execute 钩子，重挂无残留', async () => {
  const cwd = makeWorkspace()
  const { ctx, fiber, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    seedValidBundle(cwd, 'drt_hmr')
    const lead = await makeAgent('a-hmr', { preset: 'lead' })

    const before = await runTool('present', { files: [{ path: 'drt_hmr/final.md' }] }, lead)
    assert.equal(before.isError, true)
    assert.equal(counts.present, 0)

    await fiber.dispose()

    const afterDisposePresent = await runTool('present', { files: [{ path: 'drt_hmr/final.md' }] }, lead)
    assert.equal(afterDisposePresent.isError, false)
    assert.equal(counts.present, 1)

    const afterDisposeWrite = await runTool('write', {
      file_path: 'drt_hmr/evidence/e1.md',
      content: '# broken',
    }, lead)
    assert.equal(afterDisposeWrite.additionalContexts, undefined)

    const remount = ctx.plugin({ name: guardsPluginName, inject: [...inject], apply })
    await remount.await()
    const afterRemount = await runTool('present', { files: [{ path: 'drt_hmr/final.md' }] }, lead)
    assert.equal(afterRemount.isError, true)
    assert.match(afterRemount.error?.message ?? '', /\[guard:present-prereq\]/)
    await remount.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})


test('guards ⑤（inspector 可选遥测）：仅当 ctx.inspector 在场时发布 deep-research:guard，缺失或抛错绝不放行被拒工具', async () => {
  // 1. 缺席 inspector 时守卫正常阻断、零报错
  const cwd1 = makeWorkspace()
  const h1 = await createRuntimeHarness(cwd1)
  try {
    const critic = await h1.makeAgent('a-insp-absent', { preset: 'critic' })
    const blocked = await h1.runTool('write', { file_path: 'drt_demo/final.md', content: 'x' }, critic)
    assert.equal(blocked.isError, true)
    assert.equal(h1.counts.write, 0)
  } finally {
    await h1.ctx.fiber.dispose()
  }

  // 2. inspector 在场时发布结构化 deep-research:guard 遥测事件
  const cwd2 = makeWorkspace()
  const h2 = await createRuntimeHarness(cwd2)
  const events: Array<{ topic: string; payload: Record<string, unknown> }> = []
  try {
    h2.ctx.provide('inspector', {
      publish(topic: string, payload: Record<string, unknown>) {
        events.push({ topic, payload })
      },
    })
    const critic = await h2.makeAgent('a-insp-present', { preset: 'critic' })
    const blocked = await h2.runTool('write', { file_path: 'drt_demo/final.md', content: 'x' }, critic)
    assert.equal(blocked.isError, true)
    assert.equal(h2.counts.write, 0)
    assert.equal(events.length, 1)
    const firstEvent = events[0]
    assert.ok(firstEvent !== undefined)
    assert.equal(firstEvent.topic, 'deep-research:guard')
    assert.equal(firstEvent.payload.rule, 'critic-readonly')
    assert.equal(firstEvent.payload.tool, 'write')
    assert.equal(firstEvent.payload.preset, 'critic')
    assert.equal(firstEvent.payload.isSubagent, false)
    assert.match(String(firstEvent.payload.reason), /\[guard:critic-readonly\]/)
  } finally {
    await h2.ctx.fiber.dispose()
  }

  // 3. inspector.publish 抛错时单调守卫仍拒绝，绝不向外泄漏或放行工具
  const cwd3 = makeWorkspace()
  const h3 = await createRuntimeHarness(cwd3)
  try {
    h3.ctx.provide('inspector', {
      publish() {
        throw new Error('inspector buffer full')
      },
    })
    const critic = await h3.makeAgent('a-insp-boom', { preset: 'critic' })
    const blocked = await h3.runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: VALID_EVIDENCE }, critic)
    assert.equal(blocked.isError, true)
    assert.match(blocked.error?.message ?? '', /\[guard:critic-readonly\]/)
    assert.equal(h3.counts.write, 0)
  } finally {
    await h3.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-20：BUG-856——修复前 guards 的 WRITE_TOOLS 闭集不含 workflow，任意 script 可
// `log.constructor.constructor("return process")()` 取到 node:fs 绕过全部写护栏；修复后 workflow 只放行
// content/waves 固定配方原文，任意改写脚本在工具体之前被 WORKFLOW_RECIPE_FORBIDDEN 拦下。
test('BUG-856：workflow 任意 script 被拒（VM 逃逸面），随包 lens-fanout 配方原文仍放行', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd, { workflowTimeoutMs: 30 })
  try {
    const wave = await h.makeAgent('a-856-wave', { preset: 'research-wave' })
    const escape = 'const p = log.constructor.constructor("return process")()\nreturn typeof p.getBuiltinModule("node:fs").writeFileSync'
    const blocked = await h.runTool('workflow', { script: escape }, wave)
    assert.equal(blocked.isError, true, '任意 workflow 脚本必须在 guard 被拒')
    assert.match(blocked.error?.message ?? '', /\[guard:workflow-recipe\]/)
    assert.deepEqual(blocked.error?.info, { name: 'DeepResearchGuardError', code: 'WORKFLOW_RECIPE_FORBIDDEN' })

    const recipe = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/content/waves/lens-fanout.js'), 'utf8')
    const allowed = await h.runTool('workflow', { script: recipe }, wave)
    assert.equal(allowed.isError, true)
    assert.match(allowed.error?.message ?? '', /workflow timed out/, '配方原文必须过 guard，进到工具超时')
    assert.notEqual(allowed.error?.info?.code, 'WORKFLOW_RECIPE_FORBIDDEN')
  } finally {
    await h.ctx.fiber.dispose()
  }
})


test('guards：workflow 超时包装 + 连败熔断（warn/block/成功清零）', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd, { workflowTimeoutMs: 30 })
  try {
    const lead = await h.makeAgent('a-workflow-lead', { preset: 'lead' })
    const started = Date.now()
    const recipe = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/content/waves/lens-fanout.js'), 'utf8')
    const timedOut = await h.runTool('workflow', { script: recipe }, lead)
    assert.equal(timedOut.isError, true, 'workflow 超时必须返回 isError')
    assert.match(timedOut.error?.message ?? '', /workflow timed out after 30ms/)
    assert.deepEqual(timedOut.error?.info, { name: 'WorkflowTimeoutError', code: 'WORKFLOW_TIMEOUT' })
    assert.ok(Date.now() - started < 5000, '超时包装必须有界返回')

    const agent = await h.makeAgent('a-streak', { preset: 'lead' })
    for (let i = 0; i < 8; i += 1) {
      const failed = await h.runTool('boom', {}, agent)
      assert.equal(failed.isError, true)
    }
    const blocked = await h.runTool('write', { file_path: 'blocked.md', content: 'x' }, agent)
    assert.equal(blocked.isError, true, '达到连败阈值后必须熔断')
    assert.match(blocked.error?.message ?? '', /\[guard:failure-streak\]/)
    assert.deepEqual(blocked.error?.info, { name: 'DeepResearchGuardError', code: 'TOOL_FAILURE_CIRCUIT_OPEN' })

    // 人类消息（agent/pre-step 的 user source）必须清零熔断，允许模型恢复。
    await h.ctx.waterfall('agent/pre-step', {
      agent,
      messages: [createMessage({ role: 'user', content: [{ type: 'text', text: 'human reset' }], source: { kind: 'user' } })],
      turn: 1,
      step: 1,
      signal: new AbortController().signal,
      modelSelection: { provider: 'mock', model: 'mock' },
    }, async () => ({ kind: 'enter', messages: [] }))
    const afterHuman = await h.runTool('write', { file_path: 'after-human.md', content: 'x' }, agent)
    assert.equal(afterHuman.isError, false, '人类消息必须清零连败熔断')

    const resetAgent = await h.makeAgent('a-streak-reset', { preset: 'lead' })
    for (let i = 0; i < 7; i += 1) await h.runTool('boom', {}, resetAgent)
    const ok = await h.runTool('write', { file_path: 'ok.md', content: 'x' }, resetAgent)
    assert.equal(ok.isError, false, '未达阈值且成功调用应放行')
    for (let i = 0; i < 7; i += 1) await h.runTool('boom', {}, resetAgent)
    const stillOk = await h.runTool('write', { file_path: 'ok2.md', content: 'x' }, resetAgent)
    assert.equal(stillOk.isError, false, '成功调用必须清零连败计数')
  } finally {
    await h.ctx.fiber.dispose()
  }
})


test('guards HMR dispose：插件 fiber 回收后 guard/post-execute/pre-step/tools/execute 监听全部释放', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    await h.fiber.dispose()
    const agent = await h.makeAgent('a-disposed', { preset: 'lead' })
    for (let i = 0; i < 8; i += 1) await h.runTool('boom', {}, agent)
    const after = await h.runTool('write', { file_path: 'after-dispose.md', content: 'x' }, agent)
    assert.equal(after.isError, false, 'dispose 后连败熔断 listener 必须已释放')
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-16：BUG-853——把 ToolFailureStreakTracker 的 isAbortToolError 排除删掉 → abort 错误污染连败使后续第 4 次真实失败提前熔断（红）；还原 → 绿。
// 负例留证 2026-12-16：BUG-854——把 tools/pre-execute 的在飞等清与 tools/execute 的 settle 记账摘掉，只留 post-execute → 单步 10 并发调用 blocked=0 全部放行（红）；还原 → 绿。
test('BUG-853 + BUG-854：真并发批派发下当步第 9/10 次触达连败熔断，且 caller abort 绝不计入连败', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    // 并发可读的失败工具（isConcurrencySafe: () => true，模拟 0.3.0 read 缺失文件并发批）
    let parallelExecs = 0
    h.ctx.tools.register(defineTool({
      name: 'parallel_read',
      description: 'concurrency-safe read',
      parameters: { fail: { type: 'boolean', required: true }, slowMs: { type: 'number' } },
      isConcurrencySafe: () => true,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        parallelExecs += 1
        if (typeof args.slowMs === 'number' && args.slowMs > 0) {
          await new Promise<void>((resolveDelay) => {
            const t = setTimeout(resolveDelay, args.slowMs)
            exec.signal.addEventListener('abort', () => { clearTimeout(t); resolveDelay() }, { once: true })
          })
        }
        if (args.fail) throw new Error('ENOENT: missing file')
        return 'ok'
      },
    }))

    // 1) BUG-854：单步 10 个并发调用（前 9 个 fail，第 10 个本来会成功）→ 第 9/10 次必须在当步被 [guard:failure-streak] 拒绝
    const batchAgent = await h.makeAgent('a-854-batch', { preset: 'lead' })
    const tenCalls = [
      ...Array.from({ length: 9 }, (_, i) => ({
        type: 'tool-call' as const,
        id: ToolCallId(`c854-${i}`),
        name: 'parallel_read',
        arguments: JSON.stringify({ fail: true, slowMs: 5 }),
      })),
      {
        type: 'tool-call' as const,
        id: ToolCallId('c854-9'),
        name: 'parallel_read',
        arguments: JSON.stringify({ fail: false, slowMs: 0 }),
      },
    ]
    const batchRes = await h.ctx.tools.execute({
      signal: new AbortController().signal,
      calls: tenCalls,
      agent: batchAgent,
    })
    const circuitBlocked = batchRes.results.filter(
      r => r.result.isError && r.result.error?.info?.code === 'TOOL_FAILURE_CIRCUIT_OPEN',
    )
    assert.ok(circuitBlocked.length >= 1, `BUG-854：单步 10 并发调用内第 9/10 次必须当步触达连败熔断（实得 blocked=${circuitBlocked.length}）`)
    assert.equal(batchRes.results[9]?.result.error?.info?.code, 'TOOL_FAILURE_CIRCUIT_OPEN', '第 10 次调用不得绕过熔断成功执行')

    // 2) BUG-853：caller abort 的 tool/result（含 AbortError 与 aborted-before-dispatch）绝不毒化连败计数
    const abortAgent = await h.makeAgent('a-853-abort', { preset: 'lead' })
    const ac = new AbortController()
    let startedCount = 0
    h.ctx.tools.register(defineTool({
      name: 'cancel_probe',
      description: 'aborted batch probe',
      parameters: {},
      isConcurrencySafe: () => true,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(_args, exec) {
        startedCount += 1
        if (startedCount === 1) {
          throw new Error('real failure 1')
        }
        if (startedCount === 2) {
          ac.abort(new Error('caller cancelled'))
        }
        await new Promise<void>((done) => {
          if (exec.signal.aborted) { done(); return }
          exec.signal.addEventListener('abort', () => { done() }, { once: true })
        })
        throw Object.assign(new Error('aborted'), { name: 'AbortError' })
      },
    }))
    const abortBatch = await h.ctx.tools.execute({
      signal: ac.signal,
      calls: Array.from({ length: 6 }, (_, i) => ({
        type: 'tool-call' as const,
        id: ToolCallId(`c853-${i}`),
        name: 'cancel_probe',
        arguments: '{}',
      })),
      agent: abortAgent,
    })
    assert.equal(abortBatch.results.filter(r => r.result.isError).length, 6)
    // 随后再发生 6 次真实失败（总真实失败仅 1 + 6 = 7 < 8），若 abort 计数污染这里就会提前熔断；必须仍放行第 8 个真实调用！
    for (let i = 0; i < 6; i += 1) {
      const f = await h.runTool('boom', {}, abortAgent)
      assert.equal(f.isError, true)
      assert.notEqual(f.error?.info?.code, 'TOOL_FAILURE_CIRCUIT_OPEN', `BUG-853：第 ${i + 1} 次后续真实失败不应提前触发熔断`)
    }
    const stillAllowed = await h.runTool('write', { file_path: 'after-abort-ok.md', content: 'ok' }, abortAgent)
    assert.equal(stillAllowed.isError, false, 'BUG-853：caller abort 未污染计数，成功调用仍可放行并清零')
    assert.ok(parallelExecs >= 8)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-20：BUG-878——workflow 子代理继承 research-wave/tool-workflow，vendor startChild 不传
// maxDepth/agentPreset → 递归 workflow 无界；8 次工具失败后 failureStreak 熔断连 send_message /
// structured_output 也拦，子代理无法回报。
test('BUG-878：delegationDepth>=2 的嵌套 workflow 拒绝；熔断后回话工具仍放行', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd, { workflowTimeoutMs: 30 })
  try {
    const recipe = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/content/waves/lens-fanout.js'), 'utf8')
    const root = await h.makeAgent('a-878-root', { preset: 'lead' })
    const wave = await h.makeAgent('a-878-wave', { preset: 'research-wave', parentAgent: root, delegationDepth: 1 })
    const nested = await h.makeAgent('a-878-wave-child', { preset: 'research-wave', parentAgent: wave, delegationDepth: 2 })
    const blockedDepth = await h.runTool('workflow', { script: recipe }, nested)
    assert.equal(blockedDepth.isError, true, '深度 2 不能再开 workflow（防无限递归）')
    assert.match(blockedDepth.error?.message ?? '', /workflow-depth|delegationDepth/)
    const depth1 = await h.runTool('workflow', { script: recipe }, wave)
    assert.equal(depth1.isError, true, 'depth1 配方原文仍进工具（此处超时）')
    assert.doesNotMatch(depth1.error?.message ?? '', /workflow-depth/, '顶层 research-wave 的合法 workflow 不得被深度门误杀')

    const streakA = await h.makeAgent('a-878-streak-send', { preset: 'lead' })
    for (let i = 0; i < 8; i += 1) await h.runTool('boom', {}, streakA)
    const blocked = await h.runTool('write', { file_path: 'blocked.md', content: 'x' }, streakA)
    assert.equal(blocked.isError, true, '普通工具仍熔断')
    const send = await h.runTool('send_message', {}, streakA)
    assert.equal(send.isError, false, '熔断后 send_message 必须仍可回报')
    assert.equal(h.counts.send_message, 1)

    const streakB = await h.makeAgent('a-878-streak-structured', { preset: 'lead' })
    for (let i = 0; i < 8; i += 1) await h.runTool('boom', {}, streakB)
    const structured = await h.runTool('structured_output', {}, streakB)
    assert.equal(structured.isError, false, '熔断后 structured_output 必须仍可回报')
    assert.equal(h.counts.structured_output, 1)
  } finally { await h.ctx.fiber.dispose() }
})


// 负例留证 2026-12-22：BUG-1009 — tools/post-execute 返回 { kind: 'block' } 时熔断须计失败而非清零。
test('BUG-1009 guards：7 次失败后第 8 次被 post-execute block 时计为第 8 次失败并触发熔断', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    let blockNext = false
    ctx.on('tools/post-execute', async (_exec, _res, next): Promise<PostToolDecision> => {
      if (blockNext) {
        return { kind: 'block', feedback: [{ type: 'text', text: 'blocked' }], info: { name: 'PostBlockedError', code: 'POST_BLOCKED' } }
      }
      return next()
    })
    const lead = await makeAgent('a-1009-lead', { preset: 'lead' })
    for (let i = 0; i < 7; i += 1) {
      const r = await runTool('fail_tool', {}, lead)
      assert.equal(r.isError, true)
    }
    blockNext = true
    const eighth = await runTool('write', { file_path: 'drt_demo/notes.md', content: 'ok' }, lead)
    assert.equal(eighth.isError, true)
    blockNext = false
    const ninth = await runTool('write', { file_path: 'drt_demo/notes.md', content: 'should-block' }, lead)
    assert.equal(ninth.isError, true, '第 8 次被 post-execute block 后第 9 次必须触发熔断')
    assert.match(ninth.error?.message ?? '', /\[guard:failure-streak\]/)
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-22：BUG-1010 — workflow-depth 须取 Math.max(header.delegationDepth, options.subagentDepth)。
test('BUG-1010 guards：header.delegationDepth=1 且 options.subagentDepth=2 时拒绝 workflow 调用', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd, { workflowTimeoutMs: 30 })
  try {
    const recipe = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/content/waves/lens-fanout.js'), 'utf8')
    const deep = await makeAgent('a-1010-deep', { preset: 'lead', delegationDepth: 1 })
    Reflect.set(deep, 'options', { subagentDepth: 2 })
    const denied = await runTool('workflow', { script: recipe }, deep)
    assert.equal(denied.isError, true)
    assert.match(denied.error?.message ?? '', /workflow-depth|delegationDepth|depth/i)
  } finally {
    await ctx.fiber.dispose()
  }
})
