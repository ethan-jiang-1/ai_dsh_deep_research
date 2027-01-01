// DSH 0.2.2 工具流水线、KV-Cache 前缀稳定性、异常隔离、抓取回退与 V4 线协议契约测试（Batch 2a 件 ③ + Batch 3 件 ⑤B）。
// 直接复用 vendor/dsh 官方 dsh-tool-testkit + dsh-agent-loop-testkit + session-format-catalog（零手搓替身）：
//   1. `defineContentToolFixture` + `executeToolFixture` 驱动真实 `deep-research-guards`：
//      - `ctx.tools.guard` 在 execute 运行前硬拦 Critic 越权写/apply_patch final/ 与缺失前置的 premature `present`（executed === 0）
//      - 返回结构化 `error.info = { name: 'DeepResearchGuardError', code }`
//      - `tools/post-execute` 对缺字段的 `evidence/*.md` 追加 `additionalContexts` 修法提示，不篡改 `tool/result`
//   2. `executeModelToolFixture` 驱动真实 `method-library-tool`：
//      - 非 Method Editor 会话被所有权守卫拒绝（带 `[ML_UNAUTHORIZED_PRESET]` 稳定码）、方法库盘面零污染；非 JSON 参数当场抛 TypeError
//   3. 真实 `AgentLoop` 多步 + 多回合 + real `content`/`defaults`/`guards`/`methodTool`：
//      - `RecordingLlmAdapter.stream` 深冻结快照 + 逐段断言 `expectPrefixExtension`（含 `research:manual` + `research:defaults` 前缀）
//      - 挂载置换稳定（正序 vs 反序插件挂载产出一模一样的前缀）+ `deriveFallbackSessionTitle` 标题派生
//      - 故意抛错的 `session/event` 观察者不得破坏 `turn/start === turn/end` 成对收口
//   4. V4 `sessionFormatCatalog.encodeCurrentEvent` 负控：接受原生 V4 `role: 'tool'`（含 `DeepResearchGuardError`），拒收退役 V1/V3 包装块与错位 `error` 元数据；
//   5. `fetchWithFallback` 两腿编排纯函数契约：禁用/本地失败回退/禁退码/预算耗尽/无 Key/双失败/caller 取消/URL 脱敏。
//
// 负例留证 2026-12-07：
//   - 红配方 ①：注销 `deep-research-guards` → Critic write/apply_patch 放行（executed=1）、premature present 放行、post-execute 缺 additionalContexts 全红；
//   - 红配方 ②：在 `canonicalToolResult` 换回 V1 嵌套 `tool-result` 包装块 → `assertCanonicalEvent` 抛 SessionFormatError 红；
//   - 红配方 ③：在 step 2 篡改 system prompt 或重排 tools → `expectPrefixExtension` 红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import type { SessionHeader } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import type { StreamChunk } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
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
import { apply as contentApply, inject as contentInject } from '../../../packages/deep-research-pack/src/content/index.ts'
import { apply as defaultsApply, inject as defaultsInject } from '../../../packages/deep-research-pack/src/defaults/index.ts'
import { apply as guardsApply, inject as guardsInject } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { apply as methodToolApply, inject as methodToolInject } from '../../../packages/deep-research-pack/src/method-library-tool.ts'
import { apply as reviewReadinessToolApply, inject as reviewReadinessToolInject } from '../../../packages/deep-research-pack/src/review-readiness-tool.ts'
import { parseReadinessDeclaration } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { deriveFallbackSessionTitle } from '../../../packages/deep-research-pack/src/session-title-fallback.ts'
import { fetchWithFallback, sanitizeUrlForLog, withDeadline } from '../../../packages/deep-research-pack/src/fetch-fallback/policy.ts'
import { assertCanonicalEvent, canonicalToolResult } from '../dsh-host-bench-helpers.ts'

function presetMeta(cwd: string, agentPreset: string): Pick<SessionHeader, 'cwd'> {
  const meta: Pick<SessionHeader, 'cwd'> & { agentPreset: string } = { cwd, agentPreset }
  return meta
}

function textChunks(text: string): readonly StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 16, outputTokens: text.length } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

function toolCallChunks(rawCallId: string, name: string, args: Record<string, unknown>): readonly StreamChunk[] {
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

/** 递归深冻结快照对象（与测试侧只读契约一致，防止后续逻辑变异掩盖 KV-Cache 漂移）。 */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key])
    }
  }
  return value
}

/** 极薄确定性 LlmAdapter：深冻结每次收到的 GenerateOptions，确保后续变异无法遮蔽 KV-Cache 漂移。 */
class RecordingLlmAdapter extends LlmAdapter {
  script: Array<readonly StreamChunk[]>
  requests: Array<{ messages: unknown[]; tools: unknown; system: unknown }>

  constructor(script: Array<readonly StreamChunk[]>) {
    super()
    this.script = [...script]
    this.requests = []
  }

  override resolveModel(provider: string, model: string) {
    return Promise.resolve({ provider, id: model, name: model })
  }

  async * stream(options: Parameters<LlmAdapter['stream']>[0]): AsyncGenerator<StreamChunk> {
    this.requests.push(deepFreeze(structuredClone({
      messages: options.messages,
      tools: options.tools,
      system: options.system,
    })))
    const entry = this.script.shift()
    if (entry === undefined) throw new Error('RecordingLlmAdapter: script exhausted')
    for (const chunk of entry) {
      if (options.signal?.aborted) throw new Error('aborted')
      yield chunk
    }
  }
}

/** 断言 current 严格前缀扩展 previous（KV-Cache 命中前提：messages 逐字节前缀扩展 + tools 稳定 + 无散落 system）。 */
function expectPrefixExtension(
  previous: { messages: unknown[]; tools: unknown; system: unknown },
  current: { messages: unknown[]; tools: unknown; system: unknown },
) {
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

function waitForIdle(ctx: Context, agent: Agent) {
  return new Promise<void>((resolve) => {
    const dispose = ctx.on('agent/status', (ev) => {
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

  try {
    await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
    const harness = await mountAgentLoopTestHarness(ctx)
    await ctx.plugin({ inject: [...guardsInject], apply: guardsApply }).await()

    let writeExecuted = 0
    let applyPatchExecuted = 0
    let presentExecuted = 0
    ctx.tools.register(defineContentToolFixture({
      name: 'write',
      description: 'test write fixture',
      parameters: {
        file_path: { type: 'string', required: true },
        content: { type: 'string', required: true },
      },
      async execute(args) {
        writeExecuted += 1
        return [{ type: 'text', text: `wrote ${args.file_path}` }]
      },
    }))
    ctx.tools.register(defineContentToolFixture({
      name: 'apply_patch',
      description: 'test apply_patch fixture',
      parameters: {
        input: { type: 'string', required: true },
      },
      async execute() {
        applyPatchExecuted += 1
        return [{ type: 'text', text: 'patched' }]
      },
    }))
    ctx.tools.register(defineContentToolFixture({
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
      presetMeta(workDir, 'critic'),
    )

    // 1. Critic 越权写 / apply_patch final/v1.md：必须在 execute 运行前被 ctx.tools.guard 阻断，并带结构化 error.info
    const blockedWrite = await executeToolFixture(ctx, {
      callId: ToolCallId('c-critic-write'),
      name: 'write',
      arguments: { file_path: 'drt_demo/final/v1.md', content: '# unauthorized edit' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(writeExecuted, 0, 'Critic 越权写被 guard 拦截时 execute 不得被调用')
    assert.equal(blockedWrite.isError, true)
    assert.match(JSON.stringify(blockedWrite.content), /frozen-final-immutable/i)
    assert.deepEqual((blockedWrite as { error?: { info?: unknown } }).error?.info, {
      name: 'DeepResearchGuardError',
      code: 'FROZEN_FINAL_BARE_WRITE',
    })

    const blockedPatch = await executeToolFixture(ctx, {
      callId: ToolCallId('c-critic-patch'),
      name: 'apply_patch',
      arguments: { input: '*** Begin Patch\n*** Update File: drt_demo/final/v1.md\n@@\n+bypass\n*** End Patch\n' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(applyPatchExecuted, 0, 'Critic apply_patch 越权写被 guard 拦截时 execute 不得被调用')
    assert.equal(blockedPatch.isError, true)
    assert.match(JSON.stringify(blockedPatch.content), /frozen-final-immutable/i)
    assert.deepEqual((blockedPatch as { error?: { info?: unknown } }).error?.info, {
      name: 'DeepResearchGuardError',
      code: 'FROZEN_FINAL_BARE_WRITE',
    })

    // 1b. Critic 越权写未冻结工作稿 final.md 仍命中 CRITIC_READONLY
    const blockedDraftWrite = await executeToolFixture(ctx, {
      callId: ToolCallId('c-critic-draft-write'),
      name: 'write',
      arguments: { file_path: 'drt_demo/final.md', content: '# unauthorized draft edit' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(writeExecuted, 0)
    assert.equal(blockedDraftWrite.isError, true)
    assert.match(JSON.stringify(blockedDraftWrite.content), /critic-readonly/i)
    const draftErr: unknown = Reflect.get(blockedDraftWrite, 'error')
    assert.deepEqual(typeof draftErr === 'object' && draftErr !== null ? Reflect.get(draftErr, 'info') : undefined, {
      name: 'DeepResearchGuardError',
      code: 'CRITIC_READONLY',
    })

    // 2. Lead 在缺失 final/vN + readiness PASS 时调 present：必须在 execute 运行前被阻断
    const leadAgent = await harness.create(
      SessionId('lead-guard-check'),
      { provider: 'mock', model: 'mock' },
      presetMeta(workDir, 'lead'),
    )

    const blockedPresent = await executeToolFixture(ctx, {
      callId: ToolCallId('c-lead-present'),
      name: 'present',
      arguments: { files: [{ path: 'drt_demo/final/v1.md' }] },
      agent: leadAgent,
      signal: new AbortController().signal,
    })
    assert.equal(presentExecuted, 0, '前置未齐备时 present 不得执行')
    assert.equal(blockedPresent.isError, true)
    assert.match(JSON.stringify(blockedPresent.content), /present-prereq/i)
    assert.deepEqual((blockedPresent as { error?: { info?: unknown } }).error?.info, {
      name: 'DeepResearchGuardError',
      code: 'PRESENT_PREREQ_UNMET',
    })

    // 3a. Wave E2: 裸写 evidence/*.md 在执行前硬拒（改用 evidence_write_card）
    const bareEvidence = await executeToolFixture(ctx, {
      callId: ToolCallId('c-lead-evidence-bare'),
      name: 'write',
      arguments: {
        file_path: 'drt_demo/evidence/raw-note.md',
        content: '# Notes without required frontmatter\nJust plain text.\n',
      },
      agent: leadAgent,
      signal: new AbortController().signal,
    })
    assert.equal(bareEvidence.isError, true)
    assert.equal(writeExecuted, 0, '裸写证据卡必须在执行前短路')
    assert.match(JSON.stringify(bareEvidence.content), /evidence-tool-only/i)

    // 3b. Lead 写出结构破损的 topics.md：execute 正常落盘（不篡改 tool/result），post-execute 追加修法上下文
    const malformedTopics = await executeToolFixture(ctx, {
      callId: ToolCallId('c-lead-topics'),
      name: 'write',
      arguments: {
        file_path: 'drt_demo/topics.md',
        content: '# Topics without any T# heading\nJust plain text.\n',
      },
      agent: leadAgent,
      signal: new AbortController().signal,
    })
    assert.equal(writeExecuted, 1, '合法写盘应正常执行一次')
    assert.equal(malformedTopics.isError, false, 'post-execute 只注入修法上下文，不得把成功写盘篡改为 isError')
    const extras = malformedTopics.additionalContexts ?? []
    assert.ok(extras.length >= 1, '缺结构的 topics.md 必须触发 post-execute additionalContexts 修法提示')
    const extraSource: unknown = extras[0]?.source
    assert.equal(typeof extraSource === 'object' && extraSource !== null ? Reflect.get(extraSource, 'kind') : undefined, 'deep-research-guard')
    assert.match(JSON.stringify(extras[0]?.content), /topics-format/i)
  } finally {
    await ctx.fiber.dispose()
    rmSync(workDir, { recursive: true, force: true })
  }
})

test('② executeModelToolFixture + method-library-tool：所有权拒绝、盘面零写入与非 JSON 参数拦截', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'dr-ml-tool-'))
  const ctx = new Context()

  try {
    await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
    const harness = await mountAgentLoopTestHarness(ctx)
    await ctx.plugin({ inject: [...methodToolInject], apply: methodToolApply }).await()

    const leadAgent = await harness.create(
      SessionId('lead-cannot-write-ml'),
      { provider: 'mock', model: 'mock' },
      presetMeta(workDir, 'lead'),
    )

    const rejected = await executeModelToolFixture(ctx, {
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
    assert.match(JSON.stringify(rejected.content), /\[ML_UNAUTHORIZED_PRESET\]/)
    assert.match(JSON.stringify(rejected.content), /Method Editor owning session/)
    assert.equal(existsSync(join(workDir, 'method-library.md')), false, '拒绝后不得创建或污染 method-library.md')

    // executeModelToolFixture 自身契约：不可 JSON 序列化的参数直接抛 TypeError
    const nonJsonArgs: Record<string, unknown> = { bad: 1n }
    await assert.rejects(
      () => executeModelToolFixture(ctx, {
        callId: ToolCallId('c-ml-nonjson'),
        name: 'method_library_upsert',
        arguments: nonJsonArgs,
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

test('③ 真实 AgentLoop + real content/defaults/guards/methodTool：KV-Cache 前缀单调、挂载置换稳定、标题兜底与异常隔离', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'dr-host-loop-'))
  writeFileSync(
    join(workDir, 'research-defaults.json'),
    JSON.stringify({ schema: 1, revision: 1, effort: 'deep', output: { shape: 'full_report' } }, null, 2),
    'utf8',
  )

  async function runMountedLoop(
    order: readonly ('content' | 'defaults' | 'guards' | 'methodTool')[],
    script: Array<readonly StreamChunk[]>,
    withRogueTurn2: boolean,
  ) {
    const ctx = new Context()
    const mountPlugin: Record<'content' | 'defaults' | 'guards' | 'methodTool', () => Promise<void>> = {
      content: async () => { await ctx.plugin({ inject: [...contentInject], apply: contentApply }).await() },
      defaults: async () => { await ctx.plugin({ inject: [...defaultsInject], apply: defaultsApply }).await() },
      guards: async () => { await ctx.plugin({ inject: [...guardsInject], apply: guardsApply }).await() },
      methodTool: async () => { await ctx.plugin({ inject: [...methodToolInject], apply: methodToolApply }).await() },
    }
    try {
      await mountAgentLoopTestDependencies(ctx, {
        workingDirectory: true,
        systemPrompt: { personaPrefix: 'Stable research persona prefix for KV cache validation.' },
      })
      const harness = await mountAgentLoopTestHarness(ctx)
      for (const key of order) {
        await mountPlugin[key]()
      }
      const adapter = new RecordingLlmAdapter(script)
      ctx.llm.registerAdapter(['mock'], adapter)
      ctx.tools.register(defineContentToolFixture({
        name: 'echo_fact',
        description: 'Return a deterministic fact for prefix stability testing.',
        parameters: { key: { type: 'string', required: true } },
        async execute(args) {
          return [{ type: 'text', text: `fact:${args.key}=42` }]
        },
      }))

      const agent = await harness.create(
        SessionId('kv-cache-and-containment'),
        { provider: 'mock', model: 'mock' },
        presetMeta(workDir, 'lead'),
      )

      agent.followup(createUserMessage({
        content: [{ type: 'text', text: 'Look up alpha' }],
        source: { kind: 'user' },
      }))
      await waitForIdle(ctx, agent)

      let rogueThrows = 0
      if (withRogueTurn2) {
        // 在 Turn 2 前挂载故意抛错的 session/event 监听器，验证插件异常隔离
        const disposeRogue = ctx.on('session/event', () => {
          rogueThrows += 1
          throw new Error('rogue observer crash')
        })
        agent.followup(createUserMessage({
          content: [{ type: 'text', text: 'Summarize once more' }],
          source: { kind: 'user' },
        }))
        await waitForIdle(ctx, agent)
        disposeRogue()
      }

      return {
        requests: adapter.requests,
        events: agent.session.snapshotEvents(),
        rogueThrows,
      }
    } finally {
      await ctx.fiber.dispose()
    }
  }

  try {
    const forward = await runMountedLoop(
      ['content', 'defaults', 'guards', 'methodTool'],
      [
        toolCallChunks('call-kv-1', 'echo_fact', { key: 'alpha' }),
        textChunks('Turn 1 complete with alpha.'),
        textChunks('Turn 2 complete on same KV prefix.'),
      ],
      true,
    )

    assert.equal(forward.requests.length, 3, '两回合应共发出 3 次模型请求（2 步 + 1 步）')
    const [req0, req1, req2] = forward.requests
    assert.ok(req0 && req1 && req2)
    assert.equal(Object.isFrozen(req0) && Object.isFrozen(req0.messages), true, 'RecordingLlmAdapter 捕获请求必须已深冻结')
    const runtimeContextMsg = (req0.messages as Array<{ source?: { kind?: string } }>).find(m => m?.source?.kind === 'runtime-context')
    assert.ok(runtimeContextMsg !== undefined, 'Step 0 必须物化 runtime-context 消息（承载 research:manual + research:defaults）')
    const prefixText = JSON.stringify(req0.messages.slice(0, 3))
    assert.match(prefixText, /Stable research persona prefix/)
    assert.match(prefixText, /研究/)
    assert.match(prefixText, /深度档/)
    assert.doesNotMatch(prefixText, /\{\{research_pack_root\}\}/, 'content 注入变量必须已展开，不得残留未插值占位符')
    expectPrefixExtension(req0, req1)
    expectPrefixExtension(req1, req2)

    assert.ok(forward.rogueThrows > 0, '恶意观察者确实被触发并抛出异常')
    const starts = forward.events.filter(e => e.type === 'turn/start')
    const ends = forward.events.filter((e): e is Extract<(typeof forward.events)[number], { type: 'turn/end' }> => e.type === 'turn/end')
    assert.equal(starts.length, 2, '两回合应有 2 条 turn/start')
    assert.equal(ends.length, 2, '异常隔离生效：两回合必须全部收口 2 条 turn/end')
    for (const end of ends) {
      assert.equal(end.data?.reason?.kind, 'completed')
    }

    const fallbackTitle = deriveFallbackSessionTitle(
      { id: 'kv-cache-and-containment', createdAt: 1_700_000_000_000, cwd: workDir, agentPreset: 'lead' },
      forward.events,
    )
    assert.equal(fallbackTitle, 'Look up alpha', 'deriveFallbackSessionTitle 必须稳定产出用户首问标题且绝非未命名')

    // 挂载置换稳定性：完全反转 [methodTool, guards, defaults, content] 顺序，第 1 步请求前缀应严格同构
    const reversed = await runMountedLoop(
      ['methodTool', 'guards', 'defaults', 'content'],
      [
        toolCallChunks('call-kv-1', 'echo_fact', { key: 'alpha' }),
        textChunks('Turn 1 complete with alpha.'),
      ],
      false,
    )
    const revReq0 = reversed.requests[0]
    assert.ok(revReq0)
    const stripMessageIds = (msgs: readonly unknown[]) => msgs.map((m) => {
      const { id: _id, ...rest } = m as Record<string, unknown>
      return rest
    })
    assert.deepEqual(
      stripMessageIds(revReq0.messages.slice(0, 3)),
      stripMessageIds(req0.messages.slice(0, 3)),
      '插件反序挂载不得改变系统/上下文前缀与 sections 顺序',
    )
    assert.deepEqual(revReq0.tools, req0.tools, '插件反序挂载不得改变 tools 声明顺序与定义')
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
})

test('④ V4 sessionFormatCatalog.encodeCurrentEvent 负控：接受原生 V4 role=tool（含 DeepResearchGuardError），拒收退役 V1/V3 包装块与错位 error', () => {
  const validV4 = canonicalToolResult({
    seq: 3,
    time: 1_700_000_000_000,
    callId: 'c-v4-ok',
    isError: true,
    text: '[guard:critic-readonly] Critic cannot apply_patch final/v1.md',
    error: { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' },
  })
  assert.equal((validV4.data.message as { role?: unknown }).role, 'tool')
  assert.equal((validV4.data.message as { isError?: unknown }).isError, true)
  assert.deepEqual(validV4.data.error, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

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

test('⑤ fetchWithFallback 两腿编排契约：禁用/本地失败回退/禁退码/预算耗尽/无 Key/双失败/caller 取消', async () => {
  const settings = {
    enabled: true,
    localTimeoutMs: 500,
    totalBudgetMs: 1200,
    fallbackOnStatus: [403, 502],
    apiKeyEnv: 'MOCK_FETCH_FALLBACK_KEY',
  }
  const makeError = (msg: string, code: string, cause?: unknown, statusCode?: number) => {
    const err = Object.assign(new Error(msg), {
      code,
      ...(statusCode === undefined ? {} : { statusCode }),
      ...(cause === undefined ? {} : { cause }),
    })
    return err
  }
  const request = { url: 'https://example.com/private/doc?token=secret#frag' }
  assert.equal(sanitizeUrlForLog(request.url), 'https://example.com/private/doc')

  // 1. disabled: 只走 local，永不触碰 api
  let apiCalls = 0
  const direct = await fetchWithFallback({
    local: async () => ({ url: request.url, statusCode: 200, body: { kind: 'text', content: 'ok-local' }, truncated: false }),
    api: async () => { apiCalls += 1; return undefined },
    deadline: withDeadline,
    makeError,
    now: () => 100,
  }, { ...settings, enabled: false }, request)
  assert.equal(direct.body.content, 'ok-local')
  assert.equal(apiCalls, 0)

  // 2. rescuable 403 -> API rescue + provenance notice + fallback_ok trace
  const logs: string[] = []
  let clock = 1000
  const rescued = await fetchWithFallback({
    local: async () => { clock += 150; throw makeError('forbidden', 'WEB_HTTP_ERROR', undefined, 403) },
    api: async (_req, _sig, budgetMs) => {
      assert.equal(budgetMs, 1050)
      clock += 200
      return { url: request.url, statusCode: 200, body: { kind: 'text', content: 'rescued body' }, truncated: false }
    },
    deadline: withDeadline,
    makeError,
    now: () => clock,
    log: { info: m => logs.push(`info:${m}`), warn: m => logs.push(`warn:${m}`) },
  }, settings, request)
  assert.match(rescued.body.content, /rescued body/)
  assert.match(rescued.body.content, /DeepSeek Fetch API/)
  assert.ok(logs.some(line => line.includes('event=fallback_ok') && line.includes('url=https://example.com/private/doc') && !line.includes('token=secret')))

  // 3. NEVER_FALLBACK_ERROR_CODES (WEB_SSRF_BLOCKED) -> 不走 api，直接原错上抛
  await assert.rejects(() => fetchWithFallback({
    local: async () => { throw makeError('blocked private ip', 'WEB_SSRF_BLOCKED', undefined, undefined) },
    api: async () => { throw new Error('must not be called') },
    deadline: withDeadline,
    makeError,
    now: () => 100,
    log: { info: m => logs.push(m), warn: m => logs.push(m) },
  }, settings, request), err => (err as { code?: unknown }).code === 'WEB_SSRF_BLOCKED')

  // 4. budget exhausted -> 不走 api
  let tBudget = 0
  await assert.rejects(() => fetchWithFallback({
    local: async () => { tBudget += 1200; throw makeError('timed out', 'WEB_FETCH_TIMEOUT', undefined, undefined) },
    api: async () => { throw new Error('must not be called when budget exhausted') },
    deadline: withDeadline,
    makeError,
    now: () => tBudget,
  }, settings, request), err => (err as { code?: unknown }).code === 'WEB_FETCH_TIMEOUT')

  // 5. API key unavailable (api returns undefined)
  await assert.rejects(() => fetchWithFallback({
    local: async () => { throw makeError('upstream 502', 'WEB_HTTP_ERROR', undefined, 502) },
    api: async () => undefined,
    deadline: withDeadline,
    makeError,
    now: () => 50,
  }, settings, request), /MOCK_FETCH_FALLBACK_KEY is not configured/)

  // 6. Both legs fail -> combined error detail
  await assert.rejects(() => fetchWithFallback({
    local: async () => { throw makeError('local 502', 'WEB_HTTP_ERROR', undefined, 502) },
    api: async () => { throw makeError('api gateway down', 'WEB_PROVIDER_ERROR', undefined, undefined) },
    deadline: withDeadline,
    makeError,
    now: () => 50,
  }, settings, request), /local retrieval failed[\s\S]*DeepSeek Fetch API fallback also failed/)

  // 7. Caller aborted -> propagates immediately without calling api
  const ac = new AbortController()
  await assert.rejects(() => fetchWithFallback({
    local: async () => {
      ac.abort()
      throw makeError('caller cancelled', 'WEB_ABORTED', undefined, undefined)
    },
    api: async () => { throw new Error('must not fallback when caller aborted') },
    deadline: withDeadline,
    makeError,
    now: () => 50,
  }, settings, request, ac.signal), err => (err as { code?: unknown }).code === 'WEB_ABORTED')
})

// 负例留证 2026-12-26：M1.1 路径 β — review_submit_readiness 正反例 + 真 AgentLoop V4 线协议往返。
// 负例留证 2026-12-27：BUG-1254 —— review.md 无终局判定行时 review_submit_readiness 必须拒写。
test('M1.1 review-readiness-tool（BUG-1254）：Critic 专属签发 v3 哈希绑定、非 Critic/矛盾/缺稿/symlink 拒收且经真 AgentLoop 落 V4 事件', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rr-tool-'))
  try {
    const bundleDir = join(ws, 'drt_demo')
    mkdirSync(join(bundleDir, 'review'), { recursive: true })
    const finalContent = '# Final Report\n\nVerified claim [来源: evidence/e1.md].\n'
    const expectedSha = createHash('sha256').update(Buffer.from(finalContent, 'utf8')).digest('hex')
    writeFileSync(join(bundleDir, 'final.md'), finalContent)
    writeFileSync(join(bundleDir, 'review.md'), '# Review\n\n## readiness: PASS\n')
    writeFileSync(join(bundleDir, 'review', 'claims.json'), JSON.stringify({
      version: 2,
      finalRef: 2,
      claims: [{ id: 'C1', text: 'claim', critical: true, evidence: ['evidence/e1.md'], urls: ['https://a.example'] }],
    }))
    const coverageRaw = [{
      claim_id: 'C1',
      verdict: 'supported',
      quote: 'Verified claim',
      reason: 'ok',
      rechecked_urls: ['https://a.example'],
      source_tier_ok: true,
    }]
    for (const round of [1, 2]) {
      writeFileSync(join(bundleDir, 'review', `verdicts-r${round}.json`), JSON.stringify({
        version: 1,
        round,
        batches: [{ session: `child-${round}`, preset: 'critic', depth: 1, raw: JSON.stringify(coverageRaw) }],
        verdicts: coverageRaw.map(item => ({ ...item, batch: 0 })),
      }))
    }

    const ctx = new Context()
    await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
    const harness = await mountAgentLoopTestHarness(ctx)
    await ctx.plugin({ name: 'review-readiness-tool', inject: [...reviewReadinessToolInject], apply: reviewReadinessToolApply }).await()

    const baseCounts = { critical: 0, major: 1, minor: 2, unverified: 0, rechecked_urls: 3 }
    const baseArgs = { bundle: 'drt_demo', readiness: 'PASS', conditional: false, round: 2, counts: baseCounts }

    // 1) 非 Critic 预设（lead）拒收且不脏盘
    const leadAgent = await harness.create(SessionId('rr-lead'), { provider: 'mock', model: 'mock' }, presetMeta(ws, 'lead'))
    const leadRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-lead'),
      name: 'review_submit_readiness',
      arguments: baseArgs,
      agent: leadAgent,
      signal: new AbortController().signal,
    })
    assert.equal(leadRes.isError, true)
    assert.match(JSON.stringify(leadRes.content), /\[RR_UNAUTHORIZED_PRESET\]/)
    assert.equal(existsSync(join(bundleDir, 'review', 'readiness.json')), false, '非 Critic 拒收不得落盘')

    // 2) review.md 与提交参数矛盾拒收
    const criticAgent = await harness.create(SessionId('rr-critic'), { provider: 'mock', model: 'mock' }, presetMeta(ws, 'critic'))
    const mismatchRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-mismatch'),
      name: 'review_submit_readiness',
      arguments: { ...baseArgs, readiness: 'FAIL', counts: { ...baseCounts, critical: 1 } },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(mismatchRes.isError, true)
    assert.match(JSON.stringify(mismatchRes.content), /\[RR_REVIEW_MISMATCH\]/)
    assert.equal(existsSync(join(bundleDir, 'review', 'readiness.json')), false)

    // 2b) review.md 完全没有终局判定行 → 不得凭参数 PASS 写声明
    const noVerdictBundle = join(ws, 'drt_no_verdict')
    mkdirSync(join(noVerdictBundle, 'review'), { recursive: true })
    writeFileSync(join(noVerdictBundle, 'final.md'), finalContent)
    writeFileSync(join(noVerdictBundle, 'review.md'), '# Review\nLooks fine.\n')
    const noVerdictRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-no-verdict'),
      name: 'review_submit_readiness',
      arguments: { ...baseArgs, bundle: 'drt_no_verdict' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(noVerdictRes.isError, true)
    assert.match(JSON.stringify(noVerdictRes.content), /\[RR_MISSING_VERDICT\]/)
    assert.equal(existsSync(join(noVerdictBundle, 'review', 'readiness.json')), false)

    // 2c) 有 lens 的 topics 但 review.md 缺 topic × lens 覆盖表 → 产品 readiness 工具必须与 node-gate 同判拒绝
    const reviewCoverageBundle = join(ws, 'drt_rr_review_coverage')
    mkdirSync(join(reviewCoverageBundle, 'review'), { recursive: true })
    writeFileSync(join(reviewCoverageBundle, 'final.md'), finalContent)
    writeFileSync(join(reviewCoverageBundle, 'topics.md'), '# Topics\n\n## T1: x\n\n- scope_role: primary\n- lenses: [official]\n')
    writeFileSync(join(reviewCoverageBundle, 'review.md'), '# Review\n\n## readiness: PASS\n')
    writeFileSync(join(reviewCoverageBundle, 'review', 'claims.json'), JSON.stringify({
      version: 2,
      finalRef: 2,
      claims: [{ id: 'C1', text: 'claim', critical: true, evidence: ['evidence/e1.md'], urls: ['https://a.example'] }],
    }))
    for (const round of [1, 2]) {
      writeFileSync(join(reviewCoverageBundle, 'review', `verdicts-r${round}.json`), JSON.stringify({
        version: 1,
        round,
        batches: [{ session: `child-${round}`, preset: 'critic', depth: 1, raw: JSON.stringify(coverageRaw) }],
        verdicts: coverageRaw.map(item => ({ ...item, batch: 0 })),
      }))
    }
    const reviewCoverageMissing = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-review-coverage-missing'),
      name: 'review_submit_readiness',
      arguments: { ...baseArgs, bundle: 'drt_rr_review_coverage' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(reviewCoverageMissing.isError, true)
    assert.match(JSON.stringify(reviewCoverageMissing.content), /\[RR_REVIEW_CONTRACT\].*覆盖表/s)
    assert.equal(existsSync(join(reviewCoverageBundle, 'review', 'readiness.json')), false)

    // 正控：补齐覆盖表后同一产品工具可签发（不是“一律拒绝”的假守卫）。
    writeFileSync(
      join(reviewCoverageBundle, 'review.md'),
      '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official |\n|---|---|\n| T1 | —（gap: 暂无公开源） |\n\n## readiness: PASS\n',
    )
    const reviewCoverageOk = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-review-coverage-ok'),
      name: 'review_submit_readiness',
      arguments: { ...baseArgs, bundle: 'drt_rr_review_coverage' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(reviewCoverageOk.isError, false, `补齐覆盖表后应签发：${JSON.stringify(reviewCoverageOk.content)}`)
    assert.equal(existsSync(join(reviewCoverageBundle, 'review', 'readiness.json')), true)

    // 3) final.md 为 symlink 时拒收
    const symBundle = join(ws, 'drt_sym')
    mkdirSync(join(symBundle, 'review'), { recursive: true })
    writeFileSync(join(symBundle, 'review.md'), '# Review\nreadiness: PASS\n')
    symlinkSync(join(bundleDir, 'final.md'), join(symBundle, 'final.md'))
    const symRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-sym'),
      name: 'review_submit_readiness',
      arguments: { ...baseArgs, bundle: 'drt_sym' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(symRes.isError, true)
    assert.match(JSON.stringify(symRes.content), /symlink/)
    assert.equal(existsSync(join(symBundle, 'review', 'readiness.json')), false)

    // 4) 缺失 final.md 时 PASS 拒收
    const noFinalBundle = join(ws, 'drt_nofinal')
    mkdirSync(join(noFinalBundle, 'review'), { recursive: true })
    writeFileSync(join(noFinalBundle, 'review.md'), '# Review\nreadiness: PASS\n')
    const noFinalRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-nofinal'),
      name: 'review_submit_readiness',
      arguments: { ...baseArgs, bundle: 'drt_nofinal' },
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(noFinalRes.isError, true)
    assert.match(JSON.stringify(noFinalRes.content), /\[RR_MISSING_FINAL\]/)

    // 5) 真 AgentLoop 驱动 Critic 调用 review_submit_readiness → 原子落盘 v3 + V4 线协议合规
    const llm = new RecordingLlmAdapter([
      toolCallChunks('call-rr-1', 'review_submit_readiness', baseArgs),
      textChunks('已提交 v3 readiness.json。'),
    ])
    ctx.llm.registerAdapter(['mock'], llm)
    const loopEvents: Array<Parameters<typeof assertCanonicalEvent>[0]> = []
    ctx.on('session/event', (_session: unknown, ev: unknown) => {
      if (typeof ev === 'object' && ev !== null && 'type' in ev && 'seq' in ev && 'time' in ev) {
        loopEvents.push(ev as Parameters<typeof assertCanonicalEvent>[0])
      }
    })
    const loopAgent = await harness.create(SessionId('rr-loop-critic'), { provider: 'mock', model: 'mock' }, presetMeta(ws, 'critic'))
    loopAgent.followup(createUserMessage({
      content: [{ type: 'text', text: '提交本轮审查结论' }],
      source: { kind: 'user' },
    }))
    await waitForIdle(ctx, loopAgent)

    const diskText = readFileSync(join(bundleDir, 'review', 'readiness.json'), 'utf8')
    const parsed = parseReadinessDeclaration(diskText)
    assert.equal(parsed.ok, true, parsed.ok ? '' : parsed.detail)
    if (!parsed.ok) throw new Error('unreachable')
    assert.equal(parsed.value.version, 3)
    assert.equal(parsed.value.readiness, 'PASS')
    assert.equal(parsed.value.round, 2)
    assert.equal(parsed.value.finalSha256, expectedSha)
    assert.equal(parsed.value.finalRef, 2)
    assert.ok(typeof parsed.value.at === 'string' && parsed.value.at.endsWith('Z'))

    // 验证真 AgentLoop 产出的 V4 tool/result 线协议事件合规
    const toolResultEv = loopEvents.find(ev => ev.type === 'tool/result')
    assert.ok(toolResultEv !== undefined, 'AgentLoop 应产出 tool/result 事件')
    assertCanonicalEvent(toolResultEv)

    // BUG-1267：schema:2 非 quick 的 readiness=PASS 必须过 claim-verdict 覆盖前置；
    // 缺 verdicts 不得签发，补齐同一轮 verdicts 后才可落盘 v3。
    const coverageDir = join(ws, 'drt_rr_coverage')
    mkdirSync(join(coverageDir, 'review'), { recursive: true })
    writeFileSync(join(coverageDir, 'question.md'), '## Research Type\nstandard\n## Decisions\n- HITL2 定稿\n')
    writeFileSync(join(coverageDir, 'final.md'), finalContent)
    writeFileSync(join(coverageDir, 'review.md'), '# Review\n\n## readiness: PASS\n')
    writeFileSync(join(coverageDir, 'review', 'claims.json'), JSON.stringify({
      version: 2,
      finalRef: 1,
      claims: [{ id: 'C1', text: 'Verified claim', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
    }))
    const coverageArgs = {
      bundle: 'drt_rr_coverage',
      readiness: 'PASS',
      conditional: false,
      round: 1,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
    }
    const missingCoverage = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-coverage-missing'),
      name: 'review_submit_readiness',
      arguments: coverageArgs,
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(missingCoverage.isError, true)
    assert.match(JSON.stringify(missingCoverage.content), /RR_CLAIM_VERDICTS_UNMET|verdicts-r1|no-verdicts/)
    assert.equal(existsSync(join(coverageDir, 'review', 'readiness.json')), false)

    const rawCoverageItem = {
      claim_id: 'C1',
      verdict: 'supported',
      quote: 'Verified claim',
      reason: 'ok',
      rechecked_urls: [],
      source_tier_ok: true,
    }
    writeFileSync(join(coverageDir, 'review', 'verdicts-r1.json'), JSON.stringify({
      version: 1,
      round: 1,
      batches: [{ session: 'child-coverage', preset: 'critic', depth: 1, raw: JSON.stringify([rawCoverageItem]) }],
      verdicts: [{ ...rawCoverageItem, batch: 0 }],
    }))
    const coverageOk = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rr-coverage-ok'),
      name: 'review_submit_readiness',
      arguments: coverageArgs,
      agent: criticAgent,
      signal: new AbortController().signal,
    })
    assert.equal(coverageOk.isError, false, `补齐覆盖后应签发：${JSON.stringify(coverageOk.content)}`)
    assert.equal(existsSync(join(coverageDir, 'review', 'readiness.json')), true)

    await ctx.fiber.dispose()
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-26：M1.2a+c — dsh-tool-testkit 驱动真实 deep-research-guards 拦截
// 违规 ask_user_question（executed === 0）与非顶层 Lead 写 topics/plan/findings。
test('M1.2a+c tool-testkit：违规 ask_user_question 与非顶层 Lead 写 topics/plan/findings 在 execute 前被硬拦', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-m12-pipeline-'))
  const ctx = new Context()
  try {
    mkdirSync(join(ws, 'drt_demo'), { recursive: true })
    writeFileSync(join(ws, 'drt_demo', 'question.md'), '## Research Type\nstandard\n')
    await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
    await ctx.plugin({ inject: [...guardsInject], apply: guardsApply }).await()
    await mountAgentLoopTestHarness(ctx)

    let askExecuted = 0
    ctx.tools.register(defineContentToolFixture({
      name: 'ask_user_question',
      description: 'ask fixture',
      parameters: {
        timeout: { type: 'number' },
        wait: { type: 'number' },
        questions: { type: 'array', items: { type: 'json' } },
      },
      async execute() {
        askExecuted += 1
        return [{ type: 'text', text: 'ok' }]
      },
    }))
    let writeExecuted = 0
    ctx.tools.register(defineContentToolFixture({
      name: 'write',
      description: 'write fixture',
      parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } },
      async execute() {
        writeExecuted += 1
        return [{ type: 'text', text: 'ok' }]
      },
    }))

    const leadHandle = await ctx.agents.create({
      sessionId: SessionId('m12-lead'),
      meta: { cwd: ws, agentPreset: 'lead' },
    })
    const analystHandle = await ctx.agents.create({
      sessionId: SessionId('m12-analyst'),
      meta: { cwd: ws, agentPreset: 'analyst', origin: 'subagent' },
    })
    const leadAgent = leadHandle.agent
    const analystAgent = analystHandle.agent

    const blockedAsk = await executeToolFixture(ctx, {
      callId: ToolCallId('c-m12-ask'),
      name: 'ask_user_question',
      arguments: {
        wait: -1,
        questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
      },
      agent: leadAgent,
      signal: new AbortController().signal,
    })
    assert.equal(blockedAsk.isError, true)
    assert.equal(askExecuted, 0, '违规 ask_user_question 不得进入工具执行体')

    const blockedPlanWrite = await executeToolFixture(ctx, {
      callId: ToolCallId('c-m12-plan'),
      name: 'write',
      arguments: { file_path: 'drt_demo/plan.md', content: '# hijacked\n' },
      agent: analystAgent,
      signal: new AbortController().signal,
    })
    assert.equal(blockedPlanWrite.isError, true)
    assert.equal(writeExecuted, 0, '非顶层 Lead 写 plan.md 不得进入工具执行体')
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})
