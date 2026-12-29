// cutpoint-replay.vendor.spec.ts — 2 组 $0 Cut-Point：真实 dsh-llm-replay + AgentLoop + guards 的定点故障重放（Issue 5 / A4）。
//
// 夹具 = tests/fixtures/cutpoint-replay/*.v4.jsonl（V4 录制线形，模型第一调为坏工具调用、第二调为收尾文本）。
// 只证明“切点重放 + 同步守卫拒绝”跨 vendor/AgentLoop/guards 的真实闭环；不证明真模型行为。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import { SessionId } from '../../vendor/dsh/packages/core/session/src/index.ts'
import { defineTool } from '../../vendor/dsh/packages/core/tools/src/index.ts'
import { createUserMessage } from '../../vendor/dsh/packages/llm/llm/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { installLlmReplay } from '../../vendor/dsh/packages/test-support/llm-replay/src/index.ts'
import { apply as applyGuards, inject as guardInject, name as guardName } from '../../packages/deep-research-pack/src/guards/index.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const FIXTURES = join(ROOT, 'tests', 'fixtures', 'cutpoint-replay')

interface CutpointCase {
  readonly name: string
  readonly fixture: string
  readonly preset: string
  readonly tool: 'write' | 'present'
  readonly args: Record<string, unknown>
  readonly guardCode: string
  readonly guardText: string
}

async function runCutpoint(c: CutpointCase): Promise<void> {
  const ctx = new Context()
  let bodyCalls = 0
  try {
    await mountAgentLoopTestDependencies(ctx)
    ctx.provide('agentPresets', {
      composedPreset: () => c.preset,
      presetForSession: () => c.preset,
    })
    ctx.tools.register(defineTool({
      name: c.tool,
      description: `cutpoint ${c.tool}`,
      parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute() {
        bodyCalls += 1
        return 'tool body must not run when guard denies'
      },
    }))
    const replay = installLlmReplay(ctx, { file: join(FIXTURES, c.fixture) })
    await ctx.plugin({ name: guardName, inject: [...guardInject], apply: applyGuards })
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(
      SessionId(`cutpoint-${c.name}`),
      { provider: 'mock', model: 'mock-model' },
      { cwd: join(ROOT, 'runtime', 'smoke-workspace', 'cutpoint-cwd') },
    )
    agent.followup(createUserMessage({ content: [{ type: 'text', text: `cutpoint ${c.name}` }], source: { kind: 'user' } }))
    await agent.whenIdle()
    const text = JSON.stringify(agent.session.snapshotEvents())
    assert.ok(text.includes(c.guardText), `${c.name}: 重放日志未出现守卫拒绝 ${c.guardCode}`)
    assert.equal(bodyCalls, 0, `${c.name}: 守卫拒绝必须在 tool body 之前短路`)
    replay.assertConsumed()
  } finally {
    await ctx.fiber.dispose()
  }
}

test('Cut-Point ①：Critic 越权 write 被 guards 同步拒绝，真实 replay 继续到收尾且双条目全消费', async () => {
  await runCutpoint({
    name: 'critic-write-guard',
    fixture: 'critic-write-guard.v4.jsonl',
    preset: 'critic',
    tool: 'write',
    args: { file_path: 'drt_demo/final.md', content: 'tamper' },
    guardCode: 'CRITIC_READONLY',
    guardText: '[guard:critic-readonly]',
  })
})

test('Cut-Point ②：present 前置守卫在坏切点硬拦，真实 replay 的后续收尾被消费（$0 无密钥）', async () => {
  await runCutpoint({
    name: 'present-prereq',
    fixture: 'present-prereq.v4.jsonl',
    preset: 'lead',
    tool: 'present',
    args: { path: 'drt_demo/final/v1.md' },
    guardCode: 'PRESENT_PREREQ_UNMET',
    guardText: '[guard:present-prereq]',
  })
})
