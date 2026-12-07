// DSH 0.2.2 工具流水线、KV-Cache 前缀稳定性、异常隔离与 V4 线协议契约测试（Batch 2a 件 ③）。
// 直接复用 vendor/dsh 官方 dsh-tool-testkit + dsh-agent-loop-testkit + session-format-catalog（零手搓替身）：
//   1. `defineContentToolFixture` + `executeToolFixture` 驱动真实 `deep-research-guards`：
//      - `ctx.tools.guard` 在 execute 运行前硬拦 Critic 越权写 final/ 与缺失前置的 premature `present`（executed === 0）
//      - `tools/post-execute` 对缺字段的 `evidence/*.md` 追加 `additionalContexts` 修法提示，不篡改 `tool/result`
//   2. `executeModelToolFixture` 驱动真实 `method-library-tool`：
//      - 非 Method Editor 会话被所有权守卫拒绝、方法库盘面零污染；非 JSON 参数当场抛 TypeError
//   3. 真实 `AgentLoop` 多步 + 多回合 KV-Cache 前缀稳定性 + 插件异常隔离：
//      - 每步请求深拷贝后逐段断言 `expectPrefixExtension`（messages 严格前缀扩展 + tools 序列完全同构 + system=undefined）
//      - 故意抛错的 `session/event` 观察者不得破坏 `turn/start === turn/end` 成对收口
//   4. V4 `sessionFormatCatalog.encodeCurrentEvent` 负控：接受原生 V4 `role: 'tool'`，拒收退役 V1/V3 包装块与非法 `error` 元数据。
//
// 负例留证 2026-12-07：
//   - 红配方 ①：注销 `deep-research-guards` → Critic write 放行（executed=1）、premature present 放行、post-execute 缺 additionalContexts 全红；
//   - 红配方 ②：在 `canonicalToolResult` 换回 V1 嵌套 `tool-result` 包装块 → `assertCanonicalEvent` 抛 SessionFormatError 红；
//   - 红配方 ③：在 step 2 篡改 system prompt 或重排 tools → `expectPrefixExtension` 红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LlmAdapter, ToolCallId, createUserMessage } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import {
  defineContentToolFixture,
  executeModelToolFixture,
  executeToolFixture,
} from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply as guardsApply, inject as guardsInject } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { apply as methodToolApply, inject as methodToolInject } from '../../../packages/deep-research-pack/src/method-library-tool.ts'
import { assertCanonicalEvent, canonicalToolResult } from '../dsh-host-bench-helpers.ts'

/** @param {string} text */
function textChunks(text) {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 16, outputTokens: text.length } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

/**
 * @param {string} rawCallId
 * @param {string} name
 * @param {Record<string, unknown>} args
 */
function toolCallChunks(rawCallId, name, args) {
  const id = ToolCallId(rawCallId)
  const argumentsJson = JSON.stringify(args)
  return [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: argumentsJson },
    { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: argumentsJson } },
    { type: 'usage', usage: { inputTokens: 16, outputTokens: 8 } },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  ]
}

/** 极薄确定性 LlmAdapter：深冻结每次收到的 GenerateOptions，确保后续变异无法遮蔽 KV-Cache 漂移。 */
class RecordingLlmAdapter extends LlmAdapter {
  /** @param {Array<readonly any[]>} script */
  constructor(script) {
    super()
    this.script = [...script]
    /** @type {Array<{ messages: unknown[]; tools: unknown; system: unknown }>} */
    this.requests = []
  }

  /** @param {string} provider @param {string} model */
  resolveModel(provider, model) {
    return Promise.resolve({ provider, id: model, name: model })
  }

  /** @param {any} options */
  async * stream(options) {
    this.requests.push(structuredClone({
      messages: options.messages,
      tools: options.tools,
      system: options.system,
    }))
    const entry = this.script.shift()
    if (entry === undefined) throw new Error('RecordingLlmAdapter: script exhausted')
    for (const chunk of entry) {
      if (options.signal?.aborted) throw new Error('aborted')
      yield chunk
    }
  }
}

/**
 * 断言 current 严格前缀扩展 previous（KV-Cache 命中前提：messages 逐字节前缀扩展 + tools 稳定 + 无散落 system）。
 * @param {{ messages: unknown[]; tools: unknown; system: unknown }} previous
 * @param {{ messages: unknown[]; tools: unknown; system: unknown }} current
 */
function expectPrefixExtension(previous, current) {
  assert.ok(
    current.messages.length > previous.messages.length,
    `messages 必须严格增长：prev=${previous.messages.length} curr=${current.messages.length}`,
  )
  assert.deepEqual(
    current.messages.slice(0, previous.messages.length),
    previous.messages,
    '历史消息前缀发生非追加变异——会击穿 KV-Cache',
  )
  assert.equal(current.system, undefined, 'V4 请求 system prompt 必须物化在 messages 前缀中，而非散落顶层 system')
  assert.deepEqual(current.tools, previous.tools, '同一会话相邻步的 tools 声明顺序/内容必须严格稳定')
}

/** @param {any} ctx @param {any} agent */
function waitForIdle(ctx, agent) {
  return new Promise((resolve) => {
    const dispose = ctx.on('agent/status', (/** @type {any} */ ev) => {
      if (ev.agent === agent && ev.status === 'idle') {
        dispose()
        resolve(undefined)
      }
    })
  })
}

test('① dsh-tool-testkit + deep-research-guards：单调 guard 硬拦 Critic 越权写与 premature present，post-execute 追加修法上下文', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'dr-tool-pipeline-'))
  mkdirSync(join(workDir, 'drt_demo', 'evidence'), { recursive: true })
  const ctx = new Context()
  /** @type {any} */
  const rawCtx = ctx

  try {
    await mountAgentLoopTestDependencies(rawCtx, { workingDirectory: true })
    const harness = await mountAgentLoopTestHarness(rawCtx)
    await rawCtx.plugin({ inject: [...guardsInject], apply: guardsApply }).await()

    let writeExecuted = 0
    let presentExecuted = 0
    rawCtx.tools.register(defineContentToolFixture({
      name: 'write',
      description: 'test write fixture',
      parameters: {
        file_path: { type: 'string', required: true },
        content: { type: 'string', required: true },
      },
      async execute(args) {
        writeExecuted += 1
        return [{ type: 'text', text: `wrote ${String(args.file_path)}` }]
      },
    }))
    rawCtx.tools.register(defineContentToolFixture({
      name: 'present',
      description: 'test present fixture',
      parameters: {
        files: { type: 'array', items: { type: 'json' } },
      },
      async execute() {
        presentExecuted += 1
        return [{ type: 'text', text: 'presented' }]
      },
    }))

    const criticAgent = await harness.create(
      SessionId('critic-guard-check'),
      { provider: 'mock', model: 'mock' },
      /** @type {any} */ ({ cwd: workDir, agentPreset: 'critic' }),
    )

    // 1. Critic 越权写 final/v1.md：必须在 execute 运行前被 ctx.tools.guard 阻断
    const blockedWrite = await executeToolFixture(rawCtx, {
      callId: ToolCallId('c-critic-write'),
      name: 'write',
      arguments: { file_path: 'drt_demo/final/v1.md', content: '# unauthorized edit' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(writeExecuted, 0, 'Critic 越权写被 guard 拦截时 execute 不得被调用')
    assert.equal(blockedWrite.isError, true)
    assert.match(JSON.stringify(blockedWrite.content), /critic-readonly/i)

    // 2. Lead 在缺失 final/vN + readiness PASS 时调 present：必须在 execute 运行前被阻断
    const leadAgent = await harness.create(
      SessionId('lead-guard-check'),
      { provider: 'mock', model: 'mock' },
      /** @type {any} */ ({ cwd: workDir, agentPreset: 'lead' }),
    )

    const blockedPresent = await executeToolFixture(rawCtx, {
      callId: ToolCallId('c-lead-present'),
      name: 'present',
      arguments: { files: [{ path: 'drt_demo/final/v1.md' }] },
      agent: leadAgent,
      signal: new AbortController().signal,
    })
    assert.equal(presentExecuted, 0, '前置未齐备时 present 不得执行')
    assert.equal(blockedPresent.isError, true)
    assert.match(JSON.stringify(blockedPresent.content), /present-prereq/i)

    // 3. Lead 写出缺 frontmatter 的 evidence/*.md：execute 正常落盘（不篡改 tool/result），post-execute 追加修法上下文
    const malformedEvidence = await executeToolFixture(rawCtx, {
      callId: ToolCallId('c-lead-evidence'),
      name: 'write',
      arguments: {
        file_path: 'drt_demo/evidence/raw-note.md',
        content: '# Notes without required frontmatter\nJust plain text.\n',
      },
      agent: leadAgent,
      signal: new AbortController().signal,
    })
    assert.equal(writeExecuted, 1, '合法写盘应正常执行一次')
    assert.equal(malformedEvidence.isError, false, 'post-execute 只注入修法上下文，不得把成功写盘篡改为 isError')
    const extras = malformedEvidence.additionalContexts ?? []
    assert.ok(extras.length >= 1, '缺字段的 evidence/*.md 必须触发 post-execute additionalContexts 修法提示')
    assert.equal(/** @type {any} */ (extras[0]?.source)?.kind, 'deep-research-guard')
    assert.match(JSON.stringify(extras[0]?.content), /evidence|frontmatter|source_url|fetched_at/i)
  } finally {
    await ctx.fiber.dispose()
    rmSync(workDir, { recursive: true, force: true })
  }
})

test('② executeModelToolFixture + method-library-tool：所有权拒绝、盘面零写入与非 JSON 参数拦截', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'dr-ml-tool-'))
  const ctx = new Context()
  /** @type {any} */
  const rawCtx = ctx

  try {
    await mountAgentLoopTestDependencies(rawCtx, { workingDirectory: true })
    const harness = await mountAgentLoopTestHarness(rawCtx)
    await rawCtx.plugin({ inject: [...methodToolInject], apply: methodToolApply }).await()

    const leadAgent = await harness.create(
      SessionId('lead-cannot-write-ml'),
      { provider: 'mock', model: 'mock' },
      /** @type {any} */ ({ cwd: workDir, agentPreset: 'lead' }),
    )

    const rejected = await executeModelToolFixture(rawCtx, {
      callId: ToolCallId('c-ml-lead'),
      name: 'method_library_upsert',
      arguments: {
        entry: '## 越权方法（2026-12-07，测试）\n- 找来源: A\n- 怎么核实: B\n- 报告怎么写: C\n- 不承诺: D\n',
        operationId: 'op-unauth-1',
        operationHash: '0'.repeat(64),
        defaultAction: 'preserve',
      },
      agent: leadAgent,
      signal: new AbortController().signal,
    })
    assert.equal(rejected.isError, true, '非 method-editor 会话调 method_library_upsert 必须失败')
    assert.match(JSON.stringify(rejected.content), /Method Editor owning session/)
    assert.equal(existsSync(join(workDir, 'method-library.md')), false, '拒绝后不得创建或污染 method-library.md')

    // executeModelToolFixture 自身契约：不可 JSON 序列化的参数直接抛 TypeError
    await assert.rejects(
      () => executeModelToolFixture(rawCtx, {
        callId: ToolCallId('c-ml-nonjson'),
        name: 'method_library_upsert',
        arguments: /** @type {any} */ (undefined),
        agent: leadAgent,
        signal: new AbortController().signal,
      }),
      TypeError,
    )
  } finally {
    await ctx.fiber.dispose()
    rmSync(workDir, { recursive: true, force: true })
  }
})

test('③ 真实 AgentLoop 多步+多回合：KV-Cache 前缀严格单调扩展 + 恶意抛错插件不破坏回合闭环', async () => {
  const ctx = new Context()
  /** @type {any} */
  const rawCtx = ctx

  try {
    await mountAgentLoopTestDependencies(rawCtx, {
      systemPrompt: { personaPrefix: 'Stable research persona prefix for KV cache validation.' },
    })
    const harness = await mountAgentLoopTestHarness(rawCtx)
    const adapter = new RecordingLlmAdapter([
      toolCallChunks('call-kv-1', 'echo_fact', { key: 'alpha' }),
      textChunks('Turn 1 complete with alpha.'),
      textChunks('Turn 2 complete on same KV prefix.'),
    ])
    rawCtx.llm.registerAdapter(['mock'], adapter)
    rawCtx.tools.register(defineContentToolFixture({
      name: 'echo_fact',
      description: 'Return a deterministic fact for prefix stability testing.',
      parameters: { key: { type: 'string', required: true } },
      async execute(args) {
        return [{ type: 'text', text: `fact:${String(args.key)}=42` }]
      },
    }))

    const agent = await harness.create(SessionId('kv-cache-and-containment'), { provider: 'mock', model: 'mock' })

    // Turn 1（2 steps：tool-call → final text）
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'Look up alpha' }],
      source: { kind: 'user' },
    }))
    await waitForIdle(ctx, agent)

    // 在 Turn 2 前挂载一个故意抛错的 session/event 监听器，验证插件异常隔离（回合不得悬空/崩盘）
    let rogueThrows = 0
    const disposeRogue = rawCtx.on('session/event', () => {
      rogueThrows += 1
      throw new Error('rogue observer crash')
    })

    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'Summarize once more' }],
      source: { kind: 'user' },
    }))
    await waitForIdle(ctx, agent)
    disposeRogue()

    assert.equal(adapter.requests.length, 3, '两回合应共发出 3 次模型请求（2 步 + 1 步）')
    const [req0, req1, req2] = adapter.requests
    assert.ok(req0 && req1 && req2)
    expectPrefixExtension(req0, req1)
    expectPrefixExtension(req1, req2)

    assert.ok(rogueThrows > 0, '恶意观察者确实被触发并抛出异常')
    const events = agent.session.snapshotEvents()
    const starts = events.filter((e) => e.type === 'turn/start')
    const ends = events.filter((e) => e.type === 'turn/end')
    assert.equal(starts.length, 2, '两回合应有 2 条 turn/start')
    assert.equal(ends.length, 2, '异常隔离生效：两回合必须全部收口 2 条 turn/end')
    for (const end of ends) {
      assert.equal(/** @type {any} */ (end.data)?.reason?.kind, 'completed')
    }
  } finally {
    await ctx.fiber.dispose()
  }
})

test('④ V4 sessionFormatCatalog.encodeCurrentEvent 负控：接受原生 V4 role=tool，拒收退役 V1/V3 包装块与错位 error', () => {
  const validV4 = canonicalToolResult({
    seq: 3,
    time: 1_700_000_000_000,
    callId: 'c-v4-ok',
    isError: true,
    text: 'upstream 502',
    error: { name: 'ToolError', code: 'UPSTREAM_502' },
  })
  assert.equal(/** @type {any} */ (validV4.data.message).role, 'tool')
  assert.equal(/** @type {any} */ (validV4.data.message).isError, true)

  // 负控 A：退役 V1/V3 包装块 `{ role: 'user', content: [{ type: 'tool-result', ... }] }` 必须被当场拒绝
  assert.throws(() => assertCanonicalEvent({
    type: 'tool/result',
    seq: 3,
    time: 1_700_000_000_000,
    data: {
      turn: 1,
      step: 1,
      message: {
        id: 'm-legacy',
        role: 'user',
        content: [{ type: 'tool-result', toolCallId: 'c1', content: [{ type: 'text', text: 'old' }] }],
        source: { kind: 'tool', callId: 'c1' },
      },
    },
  }), /tool-role|tool-result/i)

  // 负控 B：非错误结果携带 data.error 元数据必须被 V4 校验器拒绝
  assert.throws(() => canonicalToolResult({
    seq: 4,
    time: 1_700_000_000_000,
    callId: 'c-bad-meta',
    isError: false,
    text: 'ok',
    error: { name: 'ToolError', code: 'MISMATCH' },
  }), /non-error tool result/i)
})
