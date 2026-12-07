// DSH 0.2.2 子代理预设路由、深度预算、外部执行取消、Guard 越权拦截与父子 ID 脱敏契约测试（Batch 3 件 ⑤D）。
// 直接复用 vendor/dsh 官方 @deepseek-ai/dsh-tool-subagent + scripted-provider + SubagentRuntime +
// @deepseek-ai/dsh-agent-preset-registry + @deepseek-ai/dsh-session-snapshot + dsh-tool-testkit（零自造替身、零 Vitest）：
//   1. Lead → Scout / Analyst / Critic preset 允许列表路由（allowedAgentPresets）+ allowlist 外预设负控拒收；
//   2. `maxDepth: 1` 深度封顶：depth=1 子代理 runtime context 注入深度告警，再调 subagent 被硬拒；
//   3. `mode: 'external'` + `AbortController` 流中取消：清理 dispose 触发、`stopReason: 'aborted'` 收口且 `subagentCatalog` 记入 external；
//   4. `deep-research-guards` 对 subagent / 非 Lead 会话执行 `TEAM_TOOL_FORBIDDEN` + `CRITIC_READONLY`（Lead 正常放行）；
//   5. `redactSessionSnapshotIds` 跨父/子日志脱敏保留 `parentSession` ↔ `header.id` 与 `subagent/catalog` 相等关系且幂等。
//
// 负例留证 2026-12-07：
//   - 红配方 ①：向 allowlist 外的 `method-editor` 委派 subagent → 必须返回 isError=true 且 provider.onStart 不得被调用；
//   - 红配方 ②：depth=1 会话再次调用 `subagent`（maxDepth=1）→ 必须拒收且 `onStart` 调用数 = 0；
//   - 红配方 ③：非 Lead 会话（scout/critic）调 `team_task_create / ask_user_question` → 必须被 `deep-research-guards` 拦截并带 `TEAM_TOOL_FORBIDDEN`。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, researchRoles } from '../../../checks/lib/shared/roles.mjs'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import Loader from '../../../vendor/dsh/vendor/loader/src/index.ts'
import Include from '../../../vendor/dsh/vendor/include/src/index.ts'
import AgentLoop from '../../../vendor/dsh/packages/core/agent-loop/src/index.ts'
import { assembleContextFor } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import AgentPresets from '../../../vendor/dsh/packages/preset/agent-preset-registry/src/index.ts'
import * as JsonlSessionPersistence from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import SubagentRuntime from '../../../vendor/dsh/packages/subagent/subagent/src/index.ts'
import * as SubagentSpawn from '../../../vendor/dsh/packages/subagent/subagent-spawn-in-process/src/index.ts'
import * as toolSubagent from '../../../vendor/dsh/packages/subagent/tool-subagent/src/index.ts'
import { mountScriptedProvider } from '../../../vendor/dsh/packages/subagent/tool-subagent/tests/scripted-provider.ts'
import { mountAgentLoopTestDependencies } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { defineContentToolFixture, executeToolFixture } from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import { redactSessionSnapshotIds } from '../../../vendor/dsh/packages/test-support/session-snapshot/src/identity.ts'
import { apply as guardsApply, inject as guardsInject } from '../../../packages/deep-research-pack/src/guards/index.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const ALL_PRESETS = presetRoles(ROOT)
const TEAMMATE_PRESETS = researchRoles(ROOT).filter((role) => role !== 'lead')

/**
 * ES2022 兼容的延迟句柄辅助器（checkJs 零诊断，不依赖 Promise.withResolvers lib 版本）。
 * @template [T=any]
 * @returns {{ promise: Promise<T>; resolve: (value: T) => void; reject: (reason?: unknown) => void }}
 */
function createDeferred() {
  /** @type {(value: T) => void} */
  let resolve = () => {}
  /** @type {(reason?: unknown) => void} */
  let reject = () => {}
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

/**
 * 装配带 AgentPresets + SubagentRuntime + scripted provider 的真实 host test context。
 * @param {{ maxDepth?: number | 'provider-managed'; allowedAgentPresets?: string[]; onStart?: (req: any) => void; capabilities?: Record<string, boolean> }} opts
 */
async function createTeamFixture(opts = {}) {
  const ctx = new Context()
  /** @type {any} */
  const rawCtx = ctx
  await rawCtx.plugin(Loader)
  rawCtx.loader.builtins.include = Include
  await mountAgentLoopTestDependencies(rawCtx, { workingDirectory: true })
  await rawCtx.plugin(AgentLoop, { agents: [] })
  await rawCtx.plugin(AgentPresets, { default: 'lead' })
  for (const id of ALL_PRESETS) {
    await rawCtx.agentPresets.register({ id, description: `${id} persona`, plugins: [] })
  }
  await rawCtx.plugin(SubagentRuntime)
  await mountScriptedProvider(rawCtx, {
    name: 'mock',
    capabilities: { agentPreset: true, outputSchema: true, depthLimit: true, ...opts.capabilities },
    onStart: opts.onStart,
  })
  await rawCtx.plugin(toolSubagent, {
    provider: 'mock',
    maxDepth: opts.maxDepth ?? 2,
    ...(opts.allowedAgentPresets !== undefined ? { allowedAgentPresets: opts.allowedAgentPresets } : {}),
  })
  return { ctx, rawCtx }
}

test('① Lead → 研究队友允许列表预设路由 + allowlist 外预设负控拒收', async () => {
  /** @type {Array<{ agentPreset?: string; prompt: unknown }>} */
  const starts = []
  const { ctx, rawCtx } = await createTeamFixture({
    allowedAgentPresets: TEAMMATE_PRESETS,
    maxDepth: 2,
    onStart: (req) => { starts.push({ agentPreset: req.agentPreset, prompt: req.prompt }) },
  })
  try {
    const { agent: lead } = await rawCtx.agents.create({
      sessionId: SessionId('lead-router'),
      meta: { agentPreset: 'lead', delegationDepth: 0 },
    })

    for (const preset of TEAMMATE_PRESETS) {
      const res = await executeToolFixture(rawCtx, {
        callId: ToolCallId(`call-route-${preset}`),
        name: 'subagent',
        arguments: { description: `Run ${preset}`, prompt: `Task for ${preset}`, agent_preset: preset },
        agent: lead,
        signal: new AbortController().signal,
      })
      assert.equal(res.isError, false, `allowed preset ${preset} 必须成功启动`)
    }
    assert.deepEqual(starts.map((s) => s.agentPreset), TEAMMATE_PRESETS)

    // 负控：allowedAgentPresets 之外的 method-editor 必须被拒绝且不触达 provider.onStart
    const countBefore = starts.length
    const denied = await executeToolFixture(rawCtx, {
      callId: ToolCallId('call-route-denied'),
      name: 'subagent',
      arguments: { description: 'Unauthorized preset', prompt: 'Should fail', agent_preset: 'method-editor' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(denied.isError, true, 'allowlist 外的 agent_preset 必须拒收')
    assert.match(JSON.stringify(denied.content), /agent_preset/i)
    assert.equal(starts.length, countBefore, '被拒 preset 不得触发 provider.onStart')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('② maxDepth=1 深度上限：真实 SubagentSpawn 下 depth=1 注入深度告警且禁止再次委派', async () => {
  const sessionsRoot = mkdtempSync(join(tmpdir(), 'dr-subagent-depth-'))
  const ctx = new Context()
  /** @type {any} */
  const rawCtx = ctx
  let childStarts = 0
  try {
    await rawCtx.plugin(Loader)
    rawCtx.loader.builtins.include = Include
    await rawCtx.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'none' })
    await mountAgentLoopTestDependencies(rawCtx, { workingDirectory: true })
    await rawCtx.plugin(AgentLoop, { agents: [] })
    await rawCtx.plugin(AgentPresets, { default: 'lead' })
    for (const id of ALL_PRESETS) {
      await rawCtx.agentPresets.register({ id, description: `${id} persona`, plugins: [] })
    }
    await rawCtx.plugin(SubagentRuntime)
    await rawCtx.plugin(SubagentSpawn, { providerName: 'spawn' })
    await rawCtx.plugin(toolSubagent, {
      provider: 'spawn',
      maxDepth: 1,
      allowedAgentPresets: TEAMMATE_PRESETS,
    })
    rawCtx.on('subagent/start', () => { childStarts += 1 })

    const { agent: depth1Child } = await rawCtx.agents.create({
      sessionId: SessionId('depth1-scout'),
      meta: { agentPreset: 'scout', delegationDepth: 1 },
    })
    const assembly = await rawCtx.systemPrompt.assemble(assembleContextFor(depth1Child))
    const depthParts = assembly.contexts
      .filter((/** @type {any} */ part) => String(part.name).endsWith(':depth') && part.text !== '')
      .map((/** @type {any} */ part) => part.text)
    assert.deepEqual(depthParts, [
      'Delegation depth for `subagent`: current 1, maximum 1, remaining levels 0. Do not call `subagent` at this depth; carry out the work directly.',
    ])

    const denied = await executeToolFixture(rawCtx, {
      callId: ToolCallId('call-depth-overflow'),
      name: 'subagent',
      arguments: { description: 'Nested delegation', prompt: 'Try depth 2', agent_preset: 'analyst' },
      agent: depth1Child,
      signal: new AbortController().signal,
    })
    assert.equal(denied.isError, true, '到达 maxDepth=1 后再委派必须被真实 SubagentSpawn 拒绝')
    assert.match(JSON.stringify(denied.content), /subagent depth 2 exceeds maxDepth 1/i)
    assert.equal(childStarts, 0, '深度越界不得发出 subagent/start 事件')
  } finally {
    await ctx.fiber.dispose()
    rmSync(sessionsRoot, { recursive: true, force: true })
  }
})

test('③ mode=external + 流中 AbortController 启动取消 & 已接纳运行 dispose 清理（含 subagentCatalog）', async () => {
  const ctx = new Context()
  /** @type {any} */
  const rawCtx = ctx
  await mountAgentLoopTestDependencies(rawCtx, { workingDirectory: true })
  await rawCtx.plugin(AgentLoop, { agents: [] })
  await rawCtx.plugin(SubagentRuntime)

  let disposedCount = 0
  let mode = /** @type {'startup-abort' | 'accepted-dispose'} */ ('startup-abort')
  const startupEntered = createDeferred()
  const startupAborted = createDeferred()

  rawCtx.subagents.registerProvider({
    name: 'external-wave',
    capabilities: { agentOptions: false, agentPreset: false, outputSchema: false, depthLimit: false },
    inheritsParentContext: false,
    /** @param {{ signal: AbortSignal }} req */
    async start(req) {
      if (mode === 'startup-abort') {
        startupEntered.resolve(undefined)
        req.signal.addEventListener('abort', () => { startupAborted.resolve(undefined) }, { once: true })
        await startupAborted.promise
        req.signal.throwIfAborted()
        throw new Error('startup abort unexpectedly continued')
      }
      const res = createDeferred()
      return {
        id: SessionId('external-wave-child-accepted'),
        result: res.promise,
        async dispose() {
          disposedCount += 1
          res.resolve({ output: [{ type: 'text', text: 'disposed' }], stopReason: 'aborted' })
        },
      }
    },
  })

  try {
    const { agent: parent } = await rawCtx.agents.create({ sessionId: SessionId('parent-external-cancel') })

    // A. 启动阶段 AbortController.abort()：中止未发布的 startup，且绝不写入 subagentCatalog
    const startupAc = new AbortController()
    const starting = rawCtx.subagents.startActivation({
      provider: 'external-wave',
      label: 'External wave abort startup',
      signal: startupAc.signal,
      delivery: 'parent',
      parent,
      prompt: [{ type: 'text', text: 'Investigate startup abort' }],
    })
    await startupEntered.promise
    startupAc.abort(new Error('cancel startup'))
    await assert.rejects(() => starting, /cancel startup/)
    const emptyCatalog = rawCtx.sessionProjections.snapshot(parent.session, ['subagentCatalog']).values.subagentCatalog
    assert.deepEqual(emptyCatalog, [], '启动阶段取消不得污染父 subagentCatalog')

    // B. 已接纳运行：写入 subagentCatalog(mode='external')；caller abort 剥离，activation.dispose() 驱动清理
    mode = 'accepted-dispose'
    const acceptedAc = new AbortController()
    const activation = await rawCtx.subagents.startActivation({
      provider: 'external-wave',
      label: 'External wave accepted',
      signal: acceptedAc.signal,
      delivery: 'parent',
      parent,
      prompt: [{ type: 'text', text: 'Investigate wave' }],
    })
    acceptedAc.abort(new Error('caller detached'))
    assert.equal(disposedCount, 0, '已接纳外部激活必须脱离 caller signal，不得被 caller abort 误杀')

    const catalog = rawCtx.sessionProjections.snapshot(parent.session, ['subagentCatalog']).values.subagentCatalog
    assert.ok(Array.isArray(catalog) && catalog.some((/** @type {any} */ r) => r.id === activation.childId && r.mode === 'external'))

    await activation.dispose()
    const outcome = await activation.result
    assert.equal(outcome.stopReason, 'aborted')
    assert.equal(disposedCount, 1, 'activation.dispose() 必须执行外部运行句柄 dispose() 清理')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('④ deep-research-guards 对 subagent 与 Lead 组队工具差异执行（TEAM_TOOL_FORBIDDEN + CRITIC_READONLY）', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'dr-team-guard-'))
  mkdirSync(join(workDir, 'drt_demo', 'final'), { recursive: true })
  const ctx = new Context()
  /** @type {any} */
  const rawCtx = ctx
  try {
    await mountAgentLoopTestDependencies(rawCtx, { workingDirectory: true })
    await rawCtx.plugin(AgentLoop, { agents: [] })
    await rawCtx.plugin({ inject: [...guardsInject], apply: guardsApply }).await()

    let taskCreateExecuted = 0
    let askExecuted = 0
    rawCtx.tools.register(defineContentToolFixture({
      name: 'team_task_create',
      description: 'test team_task_create fixture',
      parameters: { subject: { type: 'string', required: true } },
      async execute() {
        taskCreateExecuted += 1
        return [{ type: 'text', text: 'task created' }]
      },
    }))
    rawCtx.tools.register(defineContentToolFixture({
      name: 'ask_user_question',
      description: 'test ask_user_question fixture',
      parameters: { questions: { type: 'array', items: { type: 'json' } } },
      async execute() {
        askExecuted += 1
        return [{ type: 'text', text: 'asked' }]
      },
    }))
    rawCtx.tools.register(defineContentToolFixture({
      name: 'write',
      description: 'test write fixture',
      parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } },
      async execute(args) {
        return [{ type: 'text', text: `wrote ${String(args.file_path)}` }]
      },
    }))

    const { agent: lead } = await rawCtx.agents.create({
      sessionId: SessionId('guard-lead'),
      meta: { cwd: workDir, agentPreset: 'lead' },
    })
    const { agent: methodEditor } = await rawCtx.agents.create({
      sessionId: SessionId('guard-method-editor'),
      meta: { cwd: workDir, agentPreset: 'method-editor' },
    })
    const { agent: scoutSub } = await rawCtx.agents.create({
      sessionId: SessionId('guard-scout-sub'),
      meta: { cwd: workDir, agentPreset: 'scout', origin: 'subagent', parentSession: SessionId('guard-lead') },
    })
    const { agent: criticSub } = await rawCtx.agents.create({
      sessionId: SessionId('guard-critic-sub'),
      meta: { cwd: workDir, agentPreset: 'critic', origin: 'subagent', parentSession: SessionId('guard-lead') },
    })

    // 1. method-editor 禁止调用 team_task_create
    const blockedTask = await executeToolFixture(rawCtx, {
      callId: ToolCallId('c-team-me'),
      name: 'team_task_create',
      arguments: { subject: 'illegal task' },
      agent: methodEditor,
      signal: new AbortController().signal,
    })
    assert.equal(blockedTask.isError, true)
    assert.deepEqual(/** @type {any} */ (blockedTask).error?.info, {
      name: 'DeepResearchGuardError',
      code: 'TEAM_TOOL_FORBIDDEN',
    })
    assert.equal(taskCreateExecuted, 0, '非研究队 preset 调 team_task_create 不得进入 execute')

    // 2. Teammate subagent (scout/critic) 禁止调用 ask_user_question
    for (const teammate of [scoutSub, criticSub]) {
      const blockedAsk = await executeToolFixture(rawCtx, {
        callId: ToolCallId(`c-ask-${teammate.id}`),
        name: 'ask_user_question',
        arguments: { questions: [{ id: 'q1', prompt: 'hi' }] },
        agent: teammate,
        signal: new AbortController().signal,
      })
      assert.equal(blockedAsk.isError, true)
      assert.deepEqual(/** @type {any} */ (blockedAsk).error?.info, {
        name: 'DeepResearchGuardError',
        code: 'TEAM_TOOL_FORBIDDEN',
      })
    }
    assert.equal(askExecuted, 0, 'Teammate subagent 调 ask_user_question 不得进入 execute')

    // 3. Lead 根会话调用 team_task_create 放行
    const allowed = await executeToolFixture(rawCtx, {
      callId: ToolCallId('c-team-lead-ok'),
      name: 'team_task_create',
      arguments: { subject: 'research wave task' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(allowed.isError, false, 'Lead 根会话调用 team_task_create 必须放行')
    assert.equal(taskCreateExecuted, 1)

    // 4. Critic subagent 禁止越权写入 final/v1.md
    const criticWrite = await executeToolFixture(rawCtx, {
      callId: ToolCallId('c-critic-write-denied'),
      name: 'write',
      arguments: { file_path: 'drt_demo/final/v1.md', content: '# illegal' },
      agent: criticSub,
      signal: new AbortController().signal,
    })
    assert.equal(criticWrite.isError, true)
    assert.deepEqual(/** @type {any} */ (criticWrite).error?.info, {
      name: 'DeepResearchGuardError',
      code: 'CRITIC_READONLY',
    })
  } finally {
    await ctx.fiber.dispose()
    rmSync(workDir, { recursive: true, force: true })
  }
})

test('⑤ redactSessionSnapshotIds 跨父/子会话日志保持引用相等性与幂等性', () => {
  const parentUuid = '11111111-2222-4333-8444-555555555555'
  const childUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
  const msgUuid = '99999999-8888-4777-8666-555555555555'

  const parentLog = [
    JSON.stringify({ type: 'session', version: 4, id: parentUuid, createdAt: 1000, agentPreset: 'lead' }),
    JSON.stringify({
      type: 'user/message',
      seq: 1,
      time: 1001,
      data: { id: msgUuid, role: 'user', content: [{ type: 'text', text: 'Investigate' }], source: { kind: 'user' } },
    }),
    JSON.stringify({
      type: 'subagent/catalog',
      seq: 2,
      time: 1002,
      data: { version: 3, childId: childUuid, label: 'Scout 1' },
    }),
  ].join('\n')

  const childLog = [
    JSON.stringify({ type: 'session', version: 4, id: childUuid, createdAt: 1005, agentPreset: 'scout', parentSession: parentUuid, origin: 'subagent' }),
    JSON.stringify({ type: 'turn/start', seq: 1, time: 1006, data: { turn: 1 } }),
  ].join('\n')

  const redacted = redactSessionSnapshotIds([parentLog, childLog])
  assert.equal(redacted.length, 2)
  const [rParent, rChild] = redacted
  assert.ok(rParent !== undefined && rChild !== undefined)
  assert.doesNotMatch(rParent + rChild, new RegExp(parentUuid))
  assert.doesNotMatch(rParent + rChild, new RegExp(childUuid))
  assert.doesNotMatch(rParent, new RegExp(msgUuid))

  const pEvents = rParent.split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const cEvents = rChild.split('\n').filter(Boolean).map((l) => JSON.parse(l))
  assert.equal(pEvents[0].id, '{{session:1}}')
  assert.equal(cEvents[0].id, '{{session:2}}')
  assert.equal(pEvents[2].data.childId, cEvents[0].id, '父日志 subagent/catalog.childId 必须与子日志 header.id 脱敏后全等')
  assert.equal(cEvents[0].parentSession, pEvents[0].id, '子日志 parentSession 必须与父日志 header.id 脱敏后全等')
  assert.equal(pEvents[1].data.id, '{{message:1}}')

  // 幂等性验证
  assert.deepEqual(redactSessionSnapshotIds(redacted), redacted, '重复脱敏已含 {{kind:N}} 令牌必须完全幂等')
})
