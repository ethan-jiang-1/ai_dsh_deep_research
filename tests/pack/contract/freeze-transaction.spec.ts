// 负例留证 2026-12-27：BUG-1256 —— bundle_freeze_delivery 成组写入：第二次写入失败必须回滚且可重试。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { SessionId, type SessionHeader } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { executeModelToolFixture } from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import { mountAgentLoopTestDependencies } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply as researchToolsApply, inject as researchToolsInject } from '../../../packages/deep-research-pack/src/research-tools.ts'

const hook = vi.hoisted(() => ({ calls: 0, failAt: 0 }))

vi.mock('../../../packages/deep-research-pack/src/method-library-io.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../packages/deep-research-pack/src/method-library-io.ts')>()
  return {
    ...actual,
    writeWorkspaceFileAtomic: (...args: Parameters<typeof actual.writeWorkspaceFileAtomic>) => {
      hook.calls += 1
      if (hook.failAt > 0 && hook.calls === hook.failAt) throw new Error('injected freeze write failure')
      return actual.writeWorkspaceFileAtomic(...args)
    },
  }
})

const READABLE = [
  '# 读者版摘要',
  '',
  '> 读者版 · 对应 canonical: final.md · 以 canonical 为准。',
  '',
  '## 结论',
  '主结论明确成立。',
  '',
  '## 为什么',
  '两条独立一手源交叉证实。',
  '',
  '## 这对你意味着什么',
  '可按方案 A 推进。',
  '',
  '## 什么会改变这个结论',
  '监管阈值发生变化。',
  '',
  '## 目前不能判断',
  '海外子市场数据未取得。',
  '',
  '## 依据与延伸',
  '完整论证见 [canonical](v1.md) 与 [review](../review.md)。',
  '',
].join('\n')

test('BUG-1256 bundle_freeze_delivery：第二次写入失败回滚全部目标并可重试', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-freeze-tx-'))
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  ctx.provide('sessionQuery')
  ctx.set('sessionQuery', { observeSession: () => Promise.reject(new Error('not used')) })
  await ctx.plugin({ inject: [...researchToolsInject], apply: researchToolsApply }).await()
  try {
    const bundle = join(ws, 'drt_tx')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    const finalText = '# 完整报告\n\n结论已由一手源证实。\n'
    const finalSha = createHash('sha256').update(Buffer.from(finalText, 'utf8')).digest('hex')
    writeFileSync(join(bundle, 'run.md'), 'schema: 2\ncreated: 2026-12-26\nphase: delivery\n')
    writeFileSync(join(bundle, 'final.md'), finalText)
    writeFileSync(join(bundle, 'review.md'), '# Review\n## readiness（终局）: PASS\n')
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-26T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 2 },
      finalSha256: finalSha, finalRef: 1,
    }))
    writeFileSync(join(bundle, 'final', 'readable.md'), READABLE)
    writeFileSync(join(bundle, 'question.md'), '## Research Type\nstandard\n## Decisions\n- 2026-12-26 HITL2 定稿（按现稿交付）\n')
    writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
      version: 2,
      finalRef: 1,
      claims: [{
        id: 'C1',
        text: '结论已由一手源证实',
        critical: true,
        topics: ['T1'],
        evidence: ['evidence/e1.md'],
        urls: [],
      }],
    }))
    const rawItem = {
      claim_id: 'C1',
      verdict: 'supported',
      quote: '结论已由一手源证实',
      reason: '与原文一致',
      rechecked_urls: [],
      source_tier_ok: true,
    }
    writeFileSync(join(bundle, 'review', 'verdicts-r1.json'), JSON.stringify({
      version: 1,
      round: 1,
      batches: [{ session: 'child-tx', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
      verdicts: [{ ...rawItem, batch: 0 }],
    }))

    const lead = {
      session: {
        id: SessionId('lead-freeze-tx'),
        header: { cwd: ws, agentPreset: 'lead' } as SessionHeader,
      },
    } as Agent
    const call = (tag: string) => executeModelToolFixture(ctx, {
      callId: ToolCallId(`c-freeze-tx-${tag}`),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_tx' },
      agent: lead,
      signal: new AbortController().signal,
    })

    hook.calls = 0
    hook.failAt = 2
    const failed = await call('fail')
    assert.equal(failed.isError, true)
    assert.match(JSON.stringify(failed.content), /injected freeze write failure/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)
    assert.equal(existsSync(join(bundle, 'final', 'readable-v1.md')), false)

    hook.failAt = 0
    const retry = await call('retry')
    assert.equal(retry.isError, false, JSON.stringify(retry.content))
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), true)
    assert.equal(existsSync(join(bundle, 'final', 'readable-v1.md')), true)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})
