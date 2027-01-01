// eight-tool-lifecycle.spec.ts — keyless <2s 8 工具 v1 首交付 + v2 证据扩张 rerun 全生命周期集成测试。
//
// 零 mock 内部解析器：直接挂载真实 Cordis Host 插件（research-tools lead/scout + evidence-tool + review-readiness-tool）
// 与真实离线判据（protocol-audit-core / validateAskUserGuard / journal-wire / research-projection / status-scan）。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { MessageId, ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { executeModelToolFixture } from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply as researchToolsApply } from '../../../packages/deep-research-pack/src/research-tools.ts'
import { apply as evidenceToolApply } from '../../../packages/deep-research-pack/src/evidence-tool.ts'
import { apply as readinessToolApply } from '../../../packages/deep-research-pack/src/review-readiness-tool.ts'
import { validateAskUserGuard } from '../../../packages/deep-research-pack/src/guards/policy.ts'
import {
  latestWriteBundleSlugOf,
  OwnSessionJournal,
  writeBundleSlugsOf,
} from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { foldResearchRunEvents } from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import { createControlWriteTracker } from '../../../packages/deep-research-pack/src/client/research-status/status-scan.ts'
import { RUN_SLUG } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { designSha256 } from '../../../checks/lib/gates/protocol-core.ts'
import { evaluateBundle, type ProtocolDoc, type ProtocolSnapshotEntry } from '../../../checks/lib/gates/protocol-audit-core.ts'

interface ObservedSession {
  readonly header: Record<string, unknown>
  readonly events: readonly Record<string, unknown>[]
}

async function callTool(ctx: Context, agent: Agent, name: string, args: Record<string, unknown>, tag: string) {
  return executeModelToolFixture(ctx, {
    callId: ToolCallId(`call-${name}-${tag}`),
    name,
    arguments: args,
    agent,
    signal: new AbortController().signal,
  })
}

function installSessionQuery(ctx: Context, sessions: ReadonlyMap<string, ObservedSession>): void {
  const service = {
    observeSession(sessionId: string) {
      const found = sessions.get(sessionId)
      if (found === undefined) return Promise.reject(new Error(`SESSION_NOT_FOUND:${sessionId}`))
      return Promise.resolve({
        header: found.header,
        data: { readEvents: () => Promise.resolve(found.events) },
        [Symbol.dispose]() {},
      })
    },
  }
  ctx.provide('sessionQuery')
  ctx.set('sessionQuery', service)
}

const VALID_READABLE = [
  '# 读者版摘要',
  '',
  '> 读者版 · 对应 canonical: final.md · 以 canonical 为准。',
  '',
  '## 结论',
  '主结论明确成立（口径：2026 Q4）。',
  '',
  '## 为什么',
  '官方一手页证实核心指标。',
  '',
  '## 这对你意味着什么',
  '按方案推进即可。',
  '',
  '## 什么会改变这个结论',
  '若官方条款变更。',
  '',
  '## 目前不能判断',
  '无额外缺口。',
  '',
  '## 依据与延伸',
  '详见 [canonical](v1.md)。',
  '',
].join('\n')

const VALID_BRIEF = JSON.stringify({
  schemaVersion: 1,
  title: '全链路测试简报',
  subtitle: '2026 Q4',
  thesis: { headline: '核心结论', verdict: '一手源证实。', stance: 'positive', confidenceNote: '高' },
  kpis: [{ label: '指标', value: '100%', delta: '0', trend: 'flat', context: '官方', tier: 'A', evidenceRef: 'evidence/e1.md' }],
  tensions: [{ title: '误区', myth: 'A', reality: 'B', impact: 'C', evidenceRef: 'evidence/e1.md' }],
  comparisons: [{
    title: '对比',
    subtitle: '口径对齐',
    kind: 'entities',
    columns: ['实体', '值'],
    rows: [{ name: '甲', tag: '稳', metricValue: '100%', barPct: 100, barTone: 'positive', cells: ['100%'], trap: '无', tier: 'A', evidenceRef: 'evidence/e1.md' }],
  }],
  decisions: [{ action: '采纳', rationale: '充分', priority: 'high', triggerToFlip: '条款变更', evidenceRef: 'evidence/e1.md' }],
  boundaries: { verifiedCount: 1, reviewRounds: 1, tierBreakdown: 'A 1', blindspots: [], nextPriorities: ['跟踪'] },
}, null, 2)

const BASE_PROTOCOL = {
  bundle: 'drt_life',
  status: 'approved' as const,
  approval_basis: 'card' as const,
  decision_note: '2026-12-29 HITL1 定稿开跑',
  method: {
    id: '方案比较',
    kind: 'preset' as const,
    fields: { source: '官方域', verify: '交叉核验', report: '对比骨架', limit: '不作预测' },
  },
  source_scope: { families: ['official'], recency: '12m', language: ['zh'], authority: 'primary' as const },
  effort: { band: 'standard' as const },
  output: { shape: 'full_report' as const, sections: ['decision'], audience: '架构师' },
  gates: { hitl1: 'protocol_projection' as const, hitl2: 'review' as const, evidence_threshold: 'B' as const, critic: 'both' as const, claim_verification: 'on' as const },
}

test('8 工具 v1 首交付（无预埋 final/v1.md）+ v1 耗尽 r1/r2 后 v2 证据扩张 rerun 全闭环', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-8tool-lifecycle-'))
  const leadCtx = new Context()
  const scoutCtx = new Context()
  const analystCtx = new Context()
  const criticCtx = new Context()
  try {
    const bundle = join(ws, 'drt_life')
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })

    await mountAgentLoopTestDependencies(leadCtx, { workingDirectory: true })
    await mountAgentLoopTestDependencies(scoutCtx, { workingDirectory: true })
    await mountAgentLoopTestDependencies(analystCtx, { workingDirectory: true })
    await mountAgentLoopTestDependencies(criticCtx, { workingDirectory: true })
    researchToolsApply(leadCtx)
    researchToolsApply(scoutCtx, { mode: 'scout' })
    evidenceToolApply(analystCtx)
    readinessToolApply(criticCtx)
    await mountAgentLoopTestHarness(leadCtx)
    await mountAgentLoopTestHarness(scoutCtx)
    await mountAgentLoopTestHarness(analystCtx)
    await mountAgentLoopTestHarness(criticCtx)

    const leadId = 'lead-life-1'
    const sessions = new Map<string, ObservedSession>([
      [leadId, {
        header: { id: leadId, agentPreset: 'lead', delegationDepth: 0, cwd: ws },
        events: [{
          type: 'tool/call',
          data: { callId: 'c-proto-own', name: 'protocol_commit', arguments: { bundle: 'drt_life' } },
        }],
      }],
      ['analyst-1', {
        header: { id: 'analyst-1', agentPreset: 'analyst', delegationDepth: 1, parentSession: leadId, cwd: ws },
        events: [
          { type: 'tool/call', data: { callId: 'f1', name: 'web_fetch', arguments: { url: 'https://official.example/spec' } } },
          { type: 'tool/result', data: { message: { toolCallId: 'f1', content: [{ type: 'text', text: 'Fetched https://official.example/spec\n核心结论一已由官方规范证实。' }] } } },
        ],
      }],
      ['critic-r1', {
        header: { id: 'critic-r1', agentPreset: 'critic', delegationDepth: 1, parentSession: leadId, cwd: ws },
        events: [{
          type: 'assistant/message',
          data: {
            message: {
              content: [{
                type: 'text',
                text: JSON.stringify([{ claim_id: 'C1', verdict: 'supported', quote: '核心结论一已由官方规范证实。', reason: '一致', rechecked_urls: ['https://official.example/spec'], source_tier_ok: true }]),
              }],
            },
          },
        }],
      }],
      ['critic-r2', {
        header: { id: 'critic-r2', agentPreset: 'critic', delegationDepth: 1, parentSession: leadId, cwd: ws },
        events: [{
          type: 'assistant/message',
          data: {
            message: {
              content: [{
                type: 'text',
                text: JSON.stringify([{ claim_id: 'C1', verdict: 'supported', quote: '核心结论一已由官方规范证实。', reason: '复验一致', rechecked_urls: ['https://official.example/spec'], source_tier_ok: true }]),
              }],
            },
          },
        }],
      }],
      ['critic-v2-r1', {
        header: { id: 'critic-v2-r1', agentPreset: 'critic', delegationDepth: 1, parentSession: leadId, cwd: ws },
        events: [{
          type: 'assistant/message',
          data: {
            message: {
              content: [{
                type: 'text',
                text: JSON.stringify([{ claim_id: 'C2', verdict: 'supported', quote: '第二版证据扩张结论已证实。', reason: 'v2 一致', rechecked_urls: ['https://official.example/spec'], source_tier_ok: true }]),
              }],
            },
          },
        }],
      }],
    ])
    installSessionQuery(leadCtx, sessions)
    installSessionQuery(analystCtx, sessions)
    installSessionQuery(criticCtx, sessions)
    writeFileSync(join(bundle, 'run.md'), 'schema: 2\ncreated: 2026-12-29\nphase: execution\n')
    writeFileSync(join(bundle, 'question.md'), [
      '# Question — life',
      '',
      '## 研究方法（本次实际采用）',
      '- 采用: 方案比较',
      '',
      '## HITL1 Alignment Snapshot',
      '- 研究类型: comparison',
      '',
      '## Decisions',
      '',
    ].join('\n'))
    writeFileSync(join(bundle, 'topics.md'), '# Topics\n\n## T1: 核心\n- scope_role: primary\n- lenses: [official, quant]\n- must_answer:\n  - 核心是什么？\n')
    writeFileSync(join(bundle, 'plan.md'), '# Plan\n- protocol: v1\n\n## 剩余工作\n- [x] done\n')
    const leadHandle = await leadCtx.agents.create({ sessionId: SessionId(leadId), meta: { cwd: ws, agentPreset: 'lead' } })
    const scoutHandle = await scoutCtx.agents.create({ sessionId: SessionId('scout-1'), meta: { cwd: ws, agentPreset: 'scout', origin: 'subagent' } })
    const analystHandle = await analystCtx.agents.create({ sessionId: SessionId('analyst-1'), meta: { cwd: ws, agentPreset: 'analyst', origin: 'subagent' } })
    const criticHandle = await criticCtx.agents.create({ sessionId: SessionId('critic-r1'), meta: { cwd: ws, agentPreset: 'critic', origin: 'subagent' } })
    const lead = leadHandle.agent
    const scout = scoutHandle.agent
    const analyst = analystHandle.agent
    const critic = criticHandle.agent

    // Append real canonical web_fetch call/result to scout & analyst live sessions (readAuthorizedToolSession reads session.readEvents())
    for (const [tag, targetAgent] of [['sf1', scout], ['f1', analyst]] as const) {
      const fetchCallId = ToolCallId(tag)
      targetAgent.session.append('tool/call', {
        turn: 1,
        step: 1,
        callId: fetchCallId,
        name: 'web_fetch',
        arguments: JSON.stringify({ url: 'https://official.example/spec' }),
      })
      targetAgent.session.append('tool/result', {
        turn: 1,
        step: 1,
        message: {
          id: MessageId(`msg-${tag}`),
          role: 'tool',
          source: { kind: 'tool', callId: fetchCallId },
          toolCallId: fetchCallId,
          isError: false,
          content: [{ type: 'text', text: 'Fetched https://official.example/spec\n核心结论一已由官方规范证实。' }],
        },
      }, { surfaceOp: 'append' })
    }

    // 1. protocol_commit v1
    const p1 = await callTool(leadCtx, lead, 'protocol_commit', BASE_PROTOCOL, 'p1')
    assert.equal(p1.isError, false, JSON.stringify(p1.content))
    const p1Doc = JSON.parse(readFileSync(join(bundle, 'protocol.json'), 'utf8')) as ProtocolDoc
    const p1Sha = designSha256(p1Doc)
    const badBasis = await callTool(leadCtx, lead, 'protocol_commit', {
      ...BASE_PROTOCOL,
      approval_basis: 'revision',
    }, 'p1-bad-basis')
    assert.equal(badBasis.isError, true, '未升版不得篡改 approval_basis')
    const badNoteCtrl = await callTool(leadCtx, lead, 'protocol_commit', {
      ...BASE_PROTOCOL,
      decision_note: '含换行\n注入',
    }, 'p1-bad-note-ctrl')
    assert.equal(badNoteCtrl.isError, true, 'decision_note 不得含换行控制符')
    const badNoteVer = await callTool(leadCtx, lead, 'protocol_commit', {
      ...BASE_PROTOCOL,
      decision_note: '误标 protocol: v2',
    }, 'p1-bad-note-ver')
    assert.equal(badNoteVer.isError, true, 'decision_note 不得错标 protocol: v2')

    // 2. leads_commit_index
    const leadsRes = await callTool(scoutCtx, scout, 'leads_commit_index', {
      bundle: 'drt_life',
      leads: [{ direction: '官方规范', status: '建议挖深', sources: [{ url: 'https://official.example/spec', grade: 'A' }], clue: '官方原文', owner: 'analyst', topic: 'T1' }],
    }, 'leads')
    assert.equal(leadsRes.isError, false, JSON.stringify(leadsRes.content))

    // 3. evidence_write_card
    const evRes = await callTool(analystCtx, analyst, 'evidence_write_card', {
      bundle: 'drt_life',
      filename: 'e1.md',
      title: '官方规范',
      source_url: 'https://official.example/spec',
      quality: 'A',
      found_by: 'analyst',
      supports: ['T1'],
      source_tier: 'primary',
      lens: 'official',
      quotes: ['核心结论一已由官方规范证实。'],
      analysis: '官方一手规范确认。',
    }, 'ev1')
    assert.equal(evRes.isError, false, JSON.stringify(evRes.content))
    writeFileSync(join(bundle, 'evidence', '_failed.md'), '# failed\n')
    writeFileSync(join(bundle, 'evidence', 'gap1.md'), '# 缺口卡\n本卡不承载任何结论。\n')

    // 4. findings_commit_index: 全空 evidence: [] 的 needs_search 必须成功；supported 拒 _failed.md 与缺口卡
    const emptyFindings = await callTool(leadCtx, lead, 'findings_commit_index', {
      bundle: 'drt_life',
      findings: [{ id: 'F1', title: '尚待补搜', gap: 'needs_search', evidence: [], lenses: ['official'], lens_gaps: ['quant'] }],
    }, 'f-empty')
    assert.equal(emptyFindings.isError, false, JSON.stringify(emptyFindings.content))
    const badGap = await callTool(leadCtx, lead, 'findings_commit_index', {
      bundle: 'drt_life',
      findings: [{ id: 'F1', title: '假支持', gap: 'supported', evidence: ['evidence/gap1.md'] }],
    }, 'f-gap')
    assert.equal(badGap.isError, true)
    assert.match(JSON.stringify(badGap.content), /\[RT_FINDINGS_GAP_CARD_AS_SUPPORTED\]/)
    const badFailed = await callTool(leadCtx, lead, 'findings_commit_index', {
      bundle: 'drt_life',
      findings: [{ id: 'F1', title: '假支持', gap: 'supported', evidence: ['evidence/_failed.md'] }],
    }, 'f-failed')
    assert.equal(badFailed.isError, true)

    // 5. claims_submit v1 对未冻结工作稿 final.md（无 final/v1.md）
    const finalV1 = '# 报告 v1\n\n## 决策摘要\n核心结论一已由官方规范证实 [来源: evidence/e1.md]。\n'
    writeFileSync(join(bundle, 'final.md'), finalV1)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)
    const badRef = await callTool(leadCtx, lead, 'claims_submit', {
      bundle: 'drt_life', finalRef: 2,
      claims: [{ id: 'C1', text: '核心结论一已由官方规范证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: ['https://official.example/spec'] }],
    }, 'c-badref')
    assert.equal(badRef.isError, true)
    assert.match(JSON.stringify(badRef.content), /\[RT_CLAIMS_FINAL_REF_MISMATCH\]/)
    const c1 = await callTool(leadCtx, lead, 'claims_submit', {
      bundle: 'drt_life', finalRef: 1,
      claims: [{ id: 'C1', text: '核心结论一已由官方规范证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: ['https://official.example/spec'] }],
    }, 'c1')
    assert.equal(c1.isError, false, JSON.stringify(c1.content))

    // 6. review_record_verdicts 用满 v1 两轮 (r1 + r2)
    const v1r1 = await callTool(leadCtx, lead, 'review_record_verdicts', { bundle: 'drt_life', round: 1, sessions: ['critic-r1'] }, 'v1r1')
    assert.equal(v1r1.isError, false, JSON.stringify(v1r1.content))
    const v1r2 = await callTool(leadCtx, lead, 'review_record_verdicts', { bundle: 'drt_life', round: 2, sessions: ['critic-r2'] }, 'v1r2')
    assert.equal(v1r2.isError, false, JSON.stringify(v1r2.content))
    const orphanDrop = await callTool(leadCtx, lead, 'claims_submit', {
      bundle: 'drt_life', finalRef: 1,
      claims: [{ id: 'C1X', text: '核心结论一已由官方规范证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: ['https://official.example/spec'] }],
    }, 'c-orphan')
    assert.equal(orphanDrop.isError, true, '同版本不得删除已有 verdict 的 claim_id')
    assert.match(JSON.stringify(orphanDrop.content), /\[RT_CLAIMS_VERDICT_ORPHAN\]/)

    // 7. review_submit_readiness v3 PASS 绑定 v1 final.md
    writeFileSync(
      join(bundle, 'review.md'),
      '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | quant |\n|---|---|---|\n| T1 | —（gap: 暂无官方源） | —（gap: 暂无量化源） |\n\nreadiness: PASS\n',
    )
    const r1 = await callTool(criticCtx, critic, 'review_submit_readiness', {
      bundle: 'drt_life', readiness: 'PASS', conditional: false, round: 2,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    }, 'ready1')
    assert.equal(r1.isError, false, JSON.stringify(r1.content))

    // 8. approved v1 原地追加 deviations[] 不改变 designSha256
    const p1Dev = await callTool(leadCtx, lead, 'protocol_commit', {
      ...BASE_PROTOCOL,
      deviations: [{ dimension: 'source_scope.recency', from: '12m', to: '24m', why: '官方未发近 12 月版本', authority: 'lead' }],
    }, 'p1-dev')
    assert.equal(p1Dev.isError, false, JSON.stringify(p1Dev.content))
    const p1DevDoc = JSON.parse(readFileSync(join(bundle, 'protocol.json'), 'utf8')) as ProtocolDoc
    assert.equal(designSha256(p1DevDoc), p1Sha, '追加 deviations 不得改变 designSha256')
    const dropDev = await callTool(leadCtx, lead, 'protocol_commit', { ...BASE_PROTOCOL }, 'p1-drop-dev')
    assert.equal(dropDev.isError, true, 'approved 协议不得静默删除已记录的 deviations')
    assert.match(JSON.stringify(dropDev.content), /\[RT_PROTOCOL_IMMUTABLE\]/)

    // 9. 冻结 v1（先写入 HITL2 v1）
    writeFileSync(join(bundle, 'final', 'readable.md'), VALID_READABLE)
    writeFileSync(join(bundle, 'final', 'brief.json'), VALID_BRIEF)
    writeFileSync(join(bundle, 'question.md'), `${readFileSync(join(bundle, 'question.md'), 'utf8')}\n- 2026-12-29 HITL2 v1 定稿（按现稿交付）\n`)
    const freeze1 = await callTool(leadCtx, lead, 'bundle_freeze_delivery', { bundle: 'drt_life', version: 1 }, 'freeze1')
    assert.equal(freeze1.isError, false, JSON.stringify(freeze1.content))
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), true)
    const rewriteFrozenClaims = await callTool(leadCtx, lead, 'claims_submit', {
      bundle: 'drt_life', finalRef: 1,
      claims: [{ id: 'C1', text: '核心结论一已由官方规范证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: ['https://official.example/spec'] }],
    }, 'c1-frozen-rewrite')
    assert.equal(rewriteFrozenClaims.isError, true, '已冻结且有 verdicts 的同版 claims.json 禁止原地重写')
    assert.match(JSON.stringify(rewriteFrozenClaims.content), /\[RT_CLAIMS_FROZEN_IMMUTABLE\]/)

    // 10. v2 证据扩张 rerun：升版 protocol v1→v2 并验证首次回填契约
    const p2 = await callTool(leadCtx, lead, 'protocol_commit', {
      ...BASE_PROTOCOL, bump_version: true, approval_basis: 'revision', decision_note: '2026-12-29 v2 补研究重跑',
    }, 'p2')
    assert.equal(p2.isError, false, JSON.stringify(p2.content))
    const p2Doc = JSON.parse(readFileSync(join(bundle, 'protocol.json'), 'utf8')) as ProtocolDoc
    const snap1 = JSON.parse(readFileSync(join(bundle, 'protocol', 'v1.json'), 'utf8')) as ProtocolDoc
    const snapshots: ProtocolSnapshotEntry[] = [{ version: 1, present: true, value: snap1 }]
    const readOnlyBefore = evaluateBundle({
      protocol: p2Doc, questionText: readFileSync(join(bundle, 'question.md'), 'utf8'),
      planText: '# Plan\n- protocol: v2\n', auditText: '', snapshots, runKind: 'other',
    })
    assert.ok(readOnlyBefore.some(f => f.level === 'red' && f.code === 'audit-missing'), '只读缺 audit.md 仍应报红')
    const backfill = evaluateBundle({
      protocol: p2Doc, questionText: readFileSync(join(bundle, 'question.md'), 'utf8'),
      planText: '# Plan\n- protocol: v2\n', auditText: '', snapshots, allowBootstrapBackfill: true, runKind: 'other',
    })
    assert.equal(backfill.some(f => f.level === 'red'), false, `首次 --write 回填不应报错：${JSON.stringify(backfill)}`)

    // 11. 修改 final.md 后旧 v1 v3 PASS 不可解锁 HITL2 问卡
    const finalV2 = '# 报告 v2\n\n## 决策摘要\n第二版证据扩张结论已证实 [来源: evidence/e1.md]。\n'
    writeFileSync(join(bundle, 'final.md'), finalV2)
    const guardIo = {
      existsSync: (p: string) => existsSync(p),
      readTextSync: (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : null),
      sha256Sync: (p: string) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null),
      listDrtBundlesSync: () => ['drt_life'],
    }
    const staleAsk = validateAskUserGuard({
      args: { timeout: -1, questions: [{ id: 'hitl2_delivery', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }] },
      cwd: ws, workspaceRoot: ws, sessionBundleSlug: 'life', io: guardIo,
    })
    assert.ok(staleAsk !== null, '旧 v1 v3 PASS 哈希失配时必须拦截 v2 HITL2 问卡')

    // 11b. 损坏 claims.json 必须 fail-closed
    const origClaims = readFileSync(join(bundle, 'review', 'claims.json'), 'utf8')
    writeFileSync(join(bundle, 'review', 'claims.json'), '{not-json')
    const corruptClaims = await callTool(leadCtx, lead, 'claims_submit', {
      bundle: 'drt_life', finalRef: 2,
      claims: [{ id: 'C2', text: '第二版证据扩张结论已证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: ['https://official.example/spec'] }],
    }, 'c2-corrupt')
    assert.equal(corruptClaims.isError, true, '损坏的旧 claims.json 必须 fail-closed')
    assert.match(JSON.stringify(corruptClaims.content), /\[RT_INVALID_CLAIMS\]/)
    writeFileSync(join(bundle, 'review', 'claims.json'), origClaims)

    // 12. claims_submit(finalRef: 2) 原子归档 v1 claims + verdicts-r1/r2 至 review/v1/，解锁 v2 r1
    const c2 = await callTool(leadCtx, lead, 'claims_submit', {
      bundle: 'drt_life', finalRef: 2,
      claims: [{ id: 'C2', text: '第二版证据扩张结论已证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: ['https://official.example/spec'] }],
    }, 'c2')
    assert.equal(c2.isError, false, JSON.stringify(c2.content))
    for (const archived of ['claims.json', 'verdicts-r1.json', 'verdicts-r2.json']) {
      assert.equal(existsSync(join(bundle, 'review', 'v1', archived)), true, `应归档 review/v1/${archived}`)
    }
    assert.equal(existsSync(join(bundle, 'review', 'verdicts-r1.json')), false)

    // 12b. 即使 final.md 字节一致，v3 PASS 的 finalRef=1 也不得解锁 claims.json finalRef=2 的 HITL2
    const sameBytesReadiness = JSON.stringify({
      version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-29T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: createHash('sha256').update(finalV2).digest('hex'),
      finalRef: 1,
    })
    writeFileSync(join(bundle, 'review', 'readiness.json'), sameBytesReadiness)
    const refMismatchAsk = validateAskUserGuard({
      args: { timeout: -1, questions: [{ id: 'hitl2_delivery', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }] },
      cwd: ws, workspaceRoot: ws, sessionBundleSlug: 'life', io: guardIo,
    })
    assert.ok(refMismatchAsk !== null, 'readiness.finalRef=1 与 claims.finalRef=2 不一致时必须拦截 HITL2')
    const v2r1 = await callTool(leadCtx, lead, 'review_record_verdicts', { bundle: 'drt_life', round: 1, sessions: ['critic-v2-r1'] }, 'v2r1')
    assert.equal(v2r1.isError, false, `v2 round 1 不得再触发 RT_VERDICTS_EXISTS：${JSON.stringify(v2r1.content)}`)

    // 13. 重签 v2 readiness PASS 并校验 v2 HITL2 守卫
    const r2 = await callTool(criticCtx, critic, 'review_submit_readiness', {
      bundle: 'drt_life', readiness: 'PASS', conditional: false, round: 1,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    }, 'ready2')
    assert.equal(r2.isError, false, JSON.stringify(r2.content))
    const freeze2Blocked = await callTool(leadCtx, lead, 'bundle_freeze_delivery', { bundle: 'drt_life', version: 2 }, 'freeze2-no-hitl2')
    assert.equal(freeze2Blocked.isError, true, '仅有 v1 HITL2 不得冻结 v2')
    writeFileSync(join(bundle, 'question.md'), `${readFileSync(join(bundle, 'question.md'), 'utf8')}\n- 2026-12-29 HITL2 v2 定稿（按现稿交付）\n`)
    const freeze2Ok = await callTool(leadCtx, lead, 'bundle_freeze_delivery', { bundle: 'drt_life', version: 2 }, 'freeze2-ok')
    assert.equal(freeze2Ok.isError, false, JSON.stringify(freeze2Ok.content))
    assert.equal(existsSync(join(bundle, 'final', 'v2.md')), true)
  } finally {
    await Promise.all([
      leadCtx.fiber.dispose(),
      scoutCtx.fiber.dispose(),
      analystCtx.fiber.dispose(),
      criticCtx.fiber.dispose(),
    ])
    rmSync(ws, { recursive: true, force: true })
  }
})

test('仅调用窄写工具的 Lead 会话在 writeBundleSlugsOf / latestWriteBundleSlugOf / projection / status-scan 均建立归属', () => {
  const header = { cwd: '/ws' }
  const events = [
    { type: 'tool/call', time: 10, data: { callId: 'c1', name: 'protocol_commit', arguments: { bundle: 'drt_narrow' } } },
    { type: 'tool/result', time: 11, data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: '已提交 drt_narrow/protocol.json' }] } } },
    { type: 'tool/call', time: 20, data: { callId: 'c2', name: 'claims_submit', arguments: {} } },
    { type: 'tool/result', time: 21, data: { message: { toolCallId: 'c2', content: [{ type: 'text', text: '已提交 drt_narrow/review/claims.json' }] } } },
  ]
  const journal = OwnSessionJournal.of(events, { isSeeded: false })
  assert.deepEqual([...writeBundleSlugsOf(journal, RUN_SLUG, { workspaceRoot: '/ws' })], ['narrow'])
  assert.equal(latestWriteBundleSlugOf(journal, RUN_SLUG, { workspaceRoot: '/ws' }), 'narrow')
  const proj = foldResearchRunEvents(events, header)
  assert.equal(proj.slug, 'narrow')
  assert.equal(proj.phase, 'running')

  const tracker = createControlWriteTracker()
  assert.equal(tracker.observeEvent(events[0]), false)
  assert.equal(tracker.pendingCount(), 1)
  assert.equal(tracker.observeEvent(events[1]), true)
  assert.equal(tracker.pendingCount(), 0)

  const omittedBundleEvents = [
    { type: 'tool/call', time: 10, data: { callId: 'c-omit', name: 'claims_submit', arguments: {} } },
    { type: 'tool/result', time: 11, data: { message: { toolCallId: 'c-omit', content: [{ type: 'text', text: '已提交 drt_inferred/review/claims.json' }] } } },
  ]
  const omittedProj = foldResearchRunEvents(omittedBundleEvents, header)
  assert.equal(omittedProj.slug, 'inferred')
  assert.equal(omittedProj.phase, 'running')
})
