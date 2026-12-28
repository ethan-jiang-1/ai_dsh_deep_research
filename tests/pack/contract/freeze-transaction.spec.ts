// 负例留证 2026-12-27：BUG-1256 —— bundle_freeze_delivery 成组写入：第二次写入失败必须回滚且可重试。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
      actual.writeWorkspaceFileAtomic(...args)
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

// 负例留证 2026-12-28：protocol_commit 升版三文件顺序写（protocol/v1.json → protocol.json → question.md）
// 在第 2 或第 3 步失败时必须回滚已写文件并清理新归档快照，禁止留下半写脏状态。
test('protocol_commit：升版写入第 2/3 步失败时原子回滚 snapshot 与 protocol.json 且可重试', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-proto-tx-'))
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  ctx.provide('sessionQuery')
  ctx.set('sessionQuery', { observeSession: () => Promise.reject(new Error('not used')) })
  await ctx.plugin({ inject: [...researchToolsInject], apply: researchToolsApply }).await()
  try {
    const bundle = join(ws, 'drt_proto_tx')
    mkdirSync(bundle, { recursive: true })
    writeFileSync(join(bundle, 'question.md'), [
      '# Question — proto_tx',
      '',
      '## 研究方法（本次实际采用）',
      '- 采用: 方案比较',
      '',
      '## HITL1 Alignment Snapshot',
      '- 研究类型: exploratory_map',
      '',
      '## Decisions（append-only，尾部追加）',
      '',
    ].join('\n'))
    const lead = {
      session: {
        id: SessionId('lead-proto-tx'),
        header: { cwd: ws, agentPreset: 'lead' } as SessionHeader,
      },
    } as Agent
    const protoArgs = {
      bundle: 'drt_proto_tx',
      status: 'approved' as const,
      approval_basis: 'card' as const,
      method: {
        id: '方案比较',
        kind: 'preset' as const,
        fields: {
          source: '官方文档与基准',
          verify: '同口径双源交叉',
          report: '维度对比',
          limit: '无场景不推唯一答案',
        },
      },
      source_scope: {
        families: ['official', 'web'],
        recency: '12m',
        language: ['zh', 'en'],
        authority: 'primary' as const,
      },
      effort: { band: 'standard' as const },
      output: {
        shape: 'full_report' as const,
        sections: ['decision', 'options', 'criteria', 'tradeoffs', 'risks'],
        audience: '架构团队',
      },
      gates: {
        hitl1: 'protocol_projection' as const,
        hitl2: 'review' as const,
        evidence_threshold: 'B' as const,
        critic: 'both' as const,
        claim_verification: 'on' as const,
      },
    }

    hook.calls = 0
    hook.failAt = 0
    const v1 = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-tx-v1'),
      name: 'protocol_commit',
      arguments: { ...protoArgs, decision_note: '2026-12-28 HITL1 初始批准' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(v1.isError, false, JSON.stringify(v1.content))
    const v1Raw = readFileSync(join(bundle, 'protocol.json'), 'utf8')
    const q1Raw = readFileSync(join(bundle, 'question.md'), 'utf8')

    for (const failAt of [2, 3] as const) {
      hook.calls = 0
      hook.failAt = failAt
      const failed = await executeModelToolFixture(ctx, {
        callId: ToolCallId(`c-proto-tx-fail-${failAt}`),
        name: 'protocol_commit',
        arguments: {
          ...protoArgs,
          bump_version: true,
          approval_basis: 'revision',
          effort: { band: 'deep' },
          decision_note: `2026-12-28 升档失败-${failAt}`,
        },
        agent: lead,
        signal: new AbortController().signal,
      })
      assert.equal(failed.isError, true)
      assert.match(JSON.stringify(failed.content), /injected freeze write failure/)
      assert.equal(existsSync(join(bundle, 'protocol', 'v1.json')), false, `failAt=${failAt} 必须回滚删除新归档快照`)
      assert.equal(readFileSync(join(bundle, 'protocol.json'), 'utf8'), v1Raw, `failAt=${failAt} 必须还原 v1 protocol.json`)
      assert.equal(readFileSync(join(bundle, 'question.md'), 'utf8'), q1Raw, `failAt=${failAt} 不得污染 question.md`)
    }

    hook.calls = 0
    hook.failAt = 0
    const retry = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-tx-retry'),
      name: 'protocol_commit',
      arguments: {
        ...protoArgs,
        bump_version: true,
        approval_basis: 'revision',
        effort: { band: 'deep' },
        decision_note: '2026-12-28 升档重试',
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(retry.isError, false, JSON.stringify(retry.content))
    assert.equal(existsSync(join(bundle, 'protocol', 'v1.json')), true)
    const v2Parsed: unknown = JSON.parse(readFileSync(join(bundle, 'protocol.json'), 'utf8'))
    const v2Version = typeof v2Parsed === 'object' && v2Parsed !== null && 'version' in v2Parsed ? v2Parsed.version : undefined
    assert.equal(v2Version, 2)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})
