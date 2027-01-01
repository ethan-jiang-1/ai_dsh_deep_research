#!/usr/bin/env node
// stream-fault.e2e.ts — W5 DSH 原生 `llm-mock-server` × 真 `LlmDeepSeek` × 真 `AgentLoop` 协议级 SSE 故障契约冒烟（keyless 零外网）。
//
// 为什么存在（D60 宪章 W5 首支活范本）：
//   纯单测（stream-failure.spec / provider-errors.spec）喂手写 `turn/end` JSON——若上游 vendor/dsh
//   改了 `LlmDeepSeek` 在 `malformed_event` / `malformed_json` / `rate_limit` 下吐出的错误码或事件形状，
//   手写单测会假绿。本脚本零外网、零 API Key，在本地 loopback 起 DSH 原生 `@deepseek-ai/dsh-llm-mock-server`
//   + 真实 `LlmDeepSeek` + 真实 `llm-retry` + 真实 `AgentLoop`，把上游实时吐出的 `SessionEvent` 直接喂给
//   本包 `streamFailureOf` 与 `provider-errors`（`turnEndErrorsOf` / `retryEventsOf`）双向对账。
//
// 用法：node --import tsx/esm checks/smoke/stream-fault.e2e.ts
import assert from 'node:assert/strict'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import AgentLoop from '../../vendor/dsh/packages/core/agent-loop/src/index.ts'
import { SessionId, type SessionEvent } from '../../vendor/dsh/packages/core/session/src/index.ts'
import DeepSeekAuth from '../../vendor/dsh/packages/account/deepseek-auth/src/index.ts'
import { createUserMessage } from '../../vendor/dsh/packages/llm/llm/src/index.ts'
import * as LlmDeepSeek from '../../vendor/dsh/packages/llm/llm-deepseek-api-key/src/index.ts'
import * as LlmRetry from '../../vendor/dsh/packages/llm/llm-retry/src/index.ts'
import { mountAgentLoopTestDependencies } from '../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { startMockLlmServer } from '../../vendor/dsh/packages/test-support/llm-mock-server/src/index.ts'
import { streamFailureOf } from '../../packages/deep-research-pack/src/lib/events/stream-failure.ts'
import { retryEventsOf, turnEndErrorsOf } from '../lib/analyze/provider-errors.ts'

const PREV_KEY = process.env.DEEPSEEK_API_KEY
process.env.DEEPSEEK_API_KEY = 'sk-mock-loopback-key-not-a-real-secret'

type MockSequence = Parameters<typeof startMockLlmServer>[0]['sequence']
interface LoopbackHandle {
  readonly events: SessionEvent[]
  readonly sendTurn: (text: string) => Promise<void>
  readonly jsonl: () => string
}

async function withLoopbackAgent(
  { sequence, maxRetries = 0, withRetryPlugin = false }: {
    readonly sequence: MockSequence
    readonly maxRetries?: number
    readonly withRetryPlugin?: boolean
  },
  fn: (handle: LoopbackHandle) => Promise<void>,
): Promise<void> {
  const server = await startMockLlmServer({ sequence })
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx)
    // 0.3.0 起 llm-deepseek-api-key inject = ['llm', 'deepseekAuth']（迁移手册 09 §2.2）：组合缺
    // 认证服务时插件 pending → adapter 永不注册 → 每回合 NO_ADAPTER（BUG-848 的假红形态）。
    // mock key 经 launch env（无 credentials 服务挂载 → resolveCredentialRef 读环境）。
    await ctx.plugin(DeepSeekAuth, undefined)
    await ctx.plugin(LlmDeepSeek, {
      baseURL: server.baseURL,
      retryPolicy: {
        mode: 'normal',
        maxRetries,
        backoff: { initialDelayMs: 5, maxDelayMs: 5, jitterRatio: 0 },
      },
    })
    await ctx.plugin(AgentLoop, { agents: [] })
    // 前置断言（BUG-848 邻接）：adapter 注册必须可观测——组合退化成 NO_ADAPTER 时这里先红，
    // 不再被折算层误读成「流失败折算失效」。
    assert.ok(
      ctx.llm.listProviders().some(provider => provider.id === 'deepseek-official'),
      `deepseek-official adapter 未注册（组合缺认证面或 llm 面损坏）：${JSON.stringify(ctx.llm.listProviders())}`,
    )
    if (withRetryPlugin) await ctx.plugin(LlmRetry)
    const events: SessionEvent[] = []
    ctx.on('session/event', (_session, event) => { events.push(event) })
    const handle = await ctx.agents.create({
      sessionId: SessionId(`s-w5-${sequence[0] ?? 'empty'}`),
      agentOptions: {
        provider: 'deepseek-official',
        model: 'mock-model',
      },
    })
    const { agent } = handle
    const sendTurn = async (text: string): Promise<void> => {
      agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
      await agent.whenIdle()
    }
    const jsonl = () => events.map(e => JSON.stringify(e)).join('\n')
    try {
      await fn({ events, sendTurn, jsonl })
    } finally {
      await handle.dispose()
    }
  } finally {
    await Promise.allSettled([ctx.fiber.dispose(), server.close()])
  }
}

try {
  // ① malformed_event（event precedes message_start）→ dead=true + turnEndErrorsOf 命中；下一回合 success → 恢复 dead=false
  await withLoopbackAgent({ sequence: ['malformed_event', 'success'], maxRetries: 0 }, async ({ events, sendTurn, jsonl }) => {
    await sendTurn('trigger malformed_event')
    const afterFault = streamFailureOf(events)
    assert.equal(afterFault.dead, true, `malformed_event 必须被 streamFailureOf 判死：${JSON.stringify(afterFault)}`)
    assert.equal(afterFault.code, 'MALFORMED_RESPONSE')
    const errs = turnEndErrorsOf(jsonl())
    assert.equal(errs.length, 1)
    const firstErr = errs[0]
    assert.ok(firstErr !== undefined)
    assert.equal(firstErr.code, 'MALFORMED_RESPONSE')
    assert.match(firstErr.message, /event precedes message_start/i)

    await sendTurn('recover next turn')
    const afterRecovery = streamFailureOf(events)
    assert.equal(afterRecovery.dead, false, `后续成功回合必须清除死亡态：${JSON.stringify(afterRecovery)}`)
  })
  console.log('PASS  ① malformed_event 真实 SSE 帧 → streamFailureOf=dead(MALFORMED_RESPONSE) + turnEndErrorsOf 对账 → 次回合恢复')

  // ② malformed_json → dead=true + turnEndErrorsOf 命中
  await withLoopbackAgent({ sequence: ['malformed_json'], maxRetries: 0 }, async ({ events, sendTurn, jsonl }) => {
    await sendTurn('trigger malformed_json')
    const sf = streamFailureOf(events)
    assert.equal(sf.dead, true, `malformed_json 必须判死：${JSON.stringify(sf)}`)
    assert.equal(sf.code, 'MALFORMED_RESPONSE')
    assert.equal(turnEndErrorsOf(jsonl())[0]?.code, 'MALFORMED_RESPONSE')
  })
  console.log('PASS  ② malformed_json 真实 SSE 帧 → streamFailureOf=dead(MALFORMED_RESPONSE) + turnEndErrorsOf 对账')

  // ③ rate_limit 负控：turnEndErrorsOf 计入，但 streamFailureOf 绝不误报流畸形死亡
  await withLoopbackAgent({ sequence: ['rate_limit'], maxRetries: 0 }, async ({ events, sendTurn, jsonl }) => {
    await sendTurn('trigger rate_limit')
    const sf = streamFailureOf(events)
    assert.equal(sf.dead, false, `rate_limit 不得被 streamFailureOf 误判为流畸形死亡：${JSON.stringify(sf)}`)
    const errs = turnEndErrorsOf(jsonl())
    assert.equal(errs.length, 1, 'rate_limit 仍须被 turnEndErrorsOf 统计为错误终结回合')
  })
  console.log('PASS  ③ rate_limit 负控：turnEndErrorsOf 统计在场，streamFailureOf 零误报')

  // ④ 真 llm-retry 插件（默认 retryableCodes）：server_error 自动重试成功，retryEventsOf 真实捕获 SERVER（不误数 policyKey）且无死亡态
  await withLoopbackAgent({ sequence: ['server_error', 'success'], maxRetries: 1, withRetryPlugin: true }, async ({ events, sendTurn, jsonl }) => {
    await sendTurn('trigger retry recovery')
    const retries = retryEventsOf(jsonl())
    assert.equal(retries.length, 1, `真 llm-retry 遇 server_error 必须产出 1 条 llm/retry 事件（实际 ${retries.length}）`)
    assert.equal(retries[0]?.code, 'SERVER')
    assert.equal(turnEndErrorsOf(jsonl()).length, 0, '重试成功后回合应正常结束，不得计入 turn/end error')
    assert.equal(streamFailureOf(events).dead, false, '重试成功后不得残留流死亡态')
  })
  console.log('PASS  ④ 真 llm-retry 重试恢复：server_error → retryEventsOf 捕获 SERVER 且回合零 error、dead=false')

  // ⑤ partial_disconnect → error 终结后次回合 success 干净恢复（半截断线不得污染后续回合）
  await withLoopbackAgent({ sequence: ['partial_disconnect', 'success'], maxRetries: 0 }, async ({ events, sendTurn, jsonl }) => {
    await sendTurn('trigger partial_disconnect')
    const errs = turnEndErrorsOf(jsonl())
    assert.equal(errs.length, 1, `partial_disconnect 必须记入 turnEndErrorsOf：${JSON.stringify(errs)}`)
    await sendTurn('recover after partial_disconnect')
    assert.equal(streamFailureOf(events).dead, false, 'partial_disconnect 之后成功回合必须清除任何死亡/半截断状态')
  })
  console.log('PASS  ⑤ partial_disconnect：中断记入 turnEndErrorsOf → 次回合 success 恢复')

  // ⑥ stream_eof → premature EOF 后次回合 success 干净恢复
  await withLoopbackAgent({ sequence: ['stream_eof', 'success'], maxRetries: 0 }, async ({ events, sendTurn, jsonl }) => {
    await sendTurn('trigger stream_eof')
    const errs = turnEndErrorsOf(jsonl())
    assert.equal(errs.length, 1, `stream_eof 必须记入 turnEndErrorsOf：${JSON.stringify(errs)}`)
    await sendTurn('recover after stream_eof')
    assert.equal(streamFailureOf(events).dead, false, 'stream_eof 之后成功回合必须清零死亡态')
  })
  console.log('PASS  ⑥ stream_eof：流提前 EOF 记入 turnEndErrorsOf → 次回合 success 恢复')

  // ⑦ context_overflow 负控：计入 turnEndErrorsOf 但绝不误判为流畸形死亡
  await withLoopbackAgent({ sequence: ['context_overflow'], maxRetries: 0 }, async ({ events, sendTurn, jsonl }) => {
    await sendTurn('trigger context_overflow')
    assert.equal(streamFailureOf(events).dead, false, 'context_overflow 不得被 streamFailureOf 误判为流畸形')
    assert.equal(turnEndErrorsOf(jsonl()).length, 1, 'context_overflow 仍须被 turnEndErrorsOf 统计为错误终结')
  })
  console.log('PASS  ⑦ context_overflow 负控：turnEndErrorsOf 捕获 1 次错误，streamFailureOf 零误报')

  // ⑧ max_tokens 截断：回合以 max-tokens 正常停驻，不误计为 error 与流死亡
  await withLoopbackAgent({ sequence: ['max_tokens'], maxRetries: 0 }, async ({ events, sendTurn, jsonl }) => {
    await sendTurn('trigger max_tokens')
    const ends = events.filter(e => e.type === 'turn/end')
    assert.equal(ends.length, 1)
    const firstEnd = ends[0]
    assert.ok(firstEnd !== undefined)
    assert.equal(firstEnd.data.reason.kind, 'max-tokens', `max_tokens 必须产出 reason.kind=max-tokens（实际 ${JSON.stringify(firstEnd.data)}）`)
    assert.equal(turnEndErrorsOf(jsonl()).length, 0)
    assert.equal(streamFailureOf(events).dead, false)
  })
  console.log('PASS  ⑧ max_tokens：reason.kind=max-tokens，零 error 零误报流死亡')

  // ⑨–⑫ 真实 SSE/HTTP 故障 + 真 llm-retry 恢复：连接重置 / 流中断 / 空响应 / 503 都必须在同一回合重试成功后零 error、dead=false。
  for (const [label, fault, code] of [
    ['⑨', 'connection_reset', 'TRANSPORT'],
    ['⑩', 'stream_disconnect', 'TRANSPORT'],
    ['⑪', 'empty', 'EMPTY_RESPONSE'],
    ['⑫', 'service_unavailable', 'SERVER'],
  ] as const) {
    await withLoopbackAgent({ sequence: [fault, 'success'], maxRetries: 1, withRetryPlugin: true }, async ({ events, sendTurn, jsonl }) => {
      await sendTurn(`trigger ${fault} + retry recovery`)
      const retries = retryEventsOf(jsonl())
      assert.equal(retries.length, 1, `${fault} 必须产出 1 条 llm/retry（实际 ${retries.length}）`)
      assert.equal(retries[0]?.code, code, `${fault} 的重试码应为 ${code}`)
      assert.equal(turnEndErrorsOf(jsonl()).length, 0, `${fault} 重试成功后回合不得计入 turn/end error`)
      assert.equal(streamFailureOf(events).dead, false, `${fault} 重试恢复后不得残留流死亡态`)
    })
    console.log(`PASS  ${label} ${fault}：真 llm-retry 以 ${code} 重试成功，零 turn/end error、dead=false`)
  }

  console.log('\nstream-fault.e2e: ALL PASS（W5 DSH llm-mock-server 12 类协议级 SSE/HTTP 故障/边界契约全绿）')
} finally {
  if (PREV_KEY === undefined) delete process.env.DEEPSEEK_API_KEY
  else process.env.DEEPSEEK_API_KEY = PREV_KEY
}
