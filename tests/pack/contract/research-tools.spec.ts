// research-tools.spec.ts — M1.3 Lead 专属双窄工具（review_record_verdicts + bundle_freeze_delivery）契约与负控回归。
// 直接驱动真实 dsh-tool-testkit + ToolRuntime + 离线真门禁（auditClaimVerdicts / readerGate），零影子 mock。
// 负例留证 2026-12-26：
//   - 红配方 ①：放宽 requireTopLevelLeadSession → 非 Lead 或 Lead subagent 调两工具放行，鉴权测试红；
//   - 红配方 ②：删去 parentSession / writeTools / missingCritical 校验 → 对应 6 项负控红；
//   - 红配方 ③：删去 bundle_freeze_delivery 的哈希绑定 / 门 C / 不可覆写校验 → 对应 5 项负控红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { executeModelToolFixture } from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply as researchToolsApply, inject as researchToolsInject } from '../../../packages/deep-research-pack/src/research-tools.ts'
import { auditClaimVerdicts, parseSessionFacts } from '../../../checks/lib/gates/verdict-audit-core.ts'
import { readerGate } from '../../../checks/lib/gates/node-gate-reader-gate.ts'
import { evaluateBundle, methodLibraryEntryOf, type ProtocolDoc } from '../../../checks/lib/gates/protocol-audit-core.ts'

interface FakeObservedSession {
  readonly header: Record<string, unknown>
  readonly events: readonly Record<string, unknown>[]
}

function makeChildJsonl(session: FakeObservedSession): string {
  const lines = [
    JSON.stringify({ type: 'session', ...session.header }),
    ...session.events.map(ev => JSON.stringify(ev)),
  ]
  return `${lines.join('\n')}\n`
}

const VALID_READABLE_WORK = [
  '# 读者版摘要',
  '',
  '> 读者版 · 对应 canonical: final.md · 以 canonical 为准。',
  '',
  '## 结论',
  '主结论明确成立（口径：2026 Q4）。',
  '',
  '## 为什么',
  '两条独立一手源交叉证实。',
  '',
  '## 这对你意味着什么',
  '可直接按方案 A 推进实施。',
  '',
  '## 什么会改变这个结论',
  '若监管新规收紧阈值超过 20%。',
  '',
  '## 目前不能判断',
  '未取得海外子市场一手数据（已查官方年报无披露）。',
  '',
  '## 依据与延伸',
  '完整论证与来源见 [canonical](v1.md) 与 [review](../review.md)。',
  '',
].join('\n')

const VALID_BRIEF = JSON.stringify({
  schemaVersion: 1,
  title: '演示简报',
  subtitle: '2026 Q4 口径',
  thesis: {
    headline: '核心结论',
    verdict: '双源支撑结论成立。',
    stance: 'positive',
    confidenceNote: '高置信度',
  },
  kpis: [{ label: '增速', value: '18%', delta: '+3pp', trend: 'up', context: 'YoY', tier: 'A', evidenceRef: 'evidence/e1.md' }],
  tensions: [{ title: '常见误判', myth: 'A', reality: 'B', impact: 'C', evidenceRef: 'evidence/e1.md' }],
  comparisons: [{
    title: '对比',
    subtitle: '口径对齐',
    kind: 'entities',
    columns: ['实体', '指标'],
    rows: [{ name: '甲', tag: '领先', metricValue: '18%', barPct: 80, barTone: 'positive', cells: ['18%'], trap: '无', tier: 'A', evidenceRef: 'evidence/e1.md' }],
  }],
  decisions: [{ action: '推进 A', rationale: '证据充分', priority: 'high', triggerToFlip: '阈值超 20%', evidenceRef: 'evidence/e1.md' }],
  boundaries: { verifiedCount: 2, reviewRounds: 1, tierBreakdown: 'A 2', blindspots: [], nextPriorities: ['跟踪 Q1'] },
}, null, 2)

function writeClaimCoverage(bundle: string, finalRef = 1): void {
  writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
    version: 2,
    finalRef,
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
    batches: [{ session: 'child-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
    verdicts: [{ ...rawItem, batch: 0 }],
  }))
}

async function mountToolsHarness(observed: Map<string, FakeObservedSession>) {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  ctx.provide('sessionQuery')
  ctx.set('sessionQuery', {
    observeSession(sessionId: string) {
      const entry = observed.get(sessionId)
      if (entry === undefined) return Promise.reject(new Error(`session not found: ${sessionId}`))
      return Promise.resolve({
        header: entry.header,
        data: { readEvents: () => Promise.resolve(entry.events) },
        [Symbol.dispose]() {},
      })
    },
  })
  await ctx.plugin({ inject: [...researchToolsInject], apply: researchToolsApply }).await()
  await mountAgentLoopTestHarness(ctx)
  return ctx
}

async function makeAgent(ctx: Context, id: string, cwd: string, agentPreset: string, origin?: 'subagent'): Promise<Agent> {
  const handle = await ctx.agents.create({
    sessionId: SessionId(id),
    meta: {
      cwd,
      agentPreset,
      ...(origin === undefined ? {} : { origin }),
    },
  })
  return handle.agent
}

function writeFreezeBundle(ws: string, slug: string, options: {
  readonly finalBytes?: Buffer
  readonly readableText?: string
  readonly readableBytes?: Buffer
  readonly briefText?: string | null
  readonly briefBytes?: Buffer
  readonly reviewText?: string
  readonly questionText?: string
} = {}): { readonly bundle: string; readonly finalBytes: Buffer; readonly finalText: string } {
  const bundle = join(ws, slug)
  mkdirSync(join(bundle, 'final'), { recursive: true })
  mkdirSync(join(bundle, 'review'), { recursive: true })
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  writeFileSync(join(bundle, 'evidence', 'e1.md'), '# e1\n')
  const finalBytes = options.finalBytes ?? Buffer.from('# 完整报告\n\n结论已由一手源证实；若监管新规收紧阈值超过 20% 则需重评。\n', 'utf8')
  const finalText = finalBytes.toString('utf8')
  const finalSha = createHash('sha256').update(finalBytes).digest('hex')
  writeFileSync(join(bundle, 'run.md'), 'schema: 2\ncreated: 2026-12-26\nphase: delivery\n')
  writeFileSync(join(bundle, 'final.md'), finalBytes)
  writeFileSync(join(bundle, 'review.md'), options.reviewText ?? '# Review\n## readiness（终局）: PASS\n')
  writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-26T00:00:00.000Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 2 },
    finalSha256: finalSha, finalRef: 1,
  }))
  writeFileSync(join(bundle, 'final', 'readable.md'), options.readableBytes ?? options.readableText ?? VALID_READABLE_WORK)
  if (options.briefBytes !== undefined) {
    writeFileSync(join(bundle, 'final', 'brief.json'), options.briefBytes)
  } else if (options.briefText !== null) {
    writeFileSync(join(bundle, 'final', 'brief.json'), options.briefText ?? VALID_BRIEF)
  }
  writeFileSync(
    join(bundle, 'question.md'),
    options.questionText ?? '## Research Type\nstandard\n## Decisions\n- 2026-12-26 HITL2 定稿（按现稿交付）\n',
  )
  writeClaimCoverage(bundle)
  return { bundle, finalBytes, finalText }
}

test('M1.3 review_record_verdicts：2 批 Critic 日志无损拼装直过 auditClaimVerdicts + 鉴权与 6 项负控', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-verdicts-'))
  const bundle = join(ws, 'drt_demo')
  mkdirSync(join(bundle, 'review'), { recursive: true })
  const finalText = '# Final Report\n\n核心结论一已由官网证实 [来源: evidence/e1.md]。\n\n核心结论二由论文证实 [来源: evidence/e2.md]。\n'
  writeFileSync(join(bundle, 'final.md'), finalText)
  mkdirSync(join(bundle, 'final'), { recursive: true })
  writeFileSync(join(bundle, 'final', 'v1.md'), finalText)
  const claimsJson = JSON.stringify({
    version: 2,
    finalRef: 1,
    claims: [
      { id: 'C1', text: '核心结论一已由官网证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: ['https://example.com/1'] },
      { id: 'C2', text: '核心结论二由论文证实', critical: true, topics: ['T1'], evidence: ['evidence/e2.md'], urls: ['https://example.com/2'] },
    ],
  }, null, 2)
  writeFileSync(join(bundle, 'review', 'claims.json'), claimsJson)

  const batch1Raw = JSON.stringify([
    { claim_id: 'C1', verdict: 'supported', quote: '官网确认核心结论一', rechecked_urls: ['https://example.com/1'], source_tier_ok: true },
  ])
  const batch2Raw = `\`\`\`json\n${JSON.stringify([
    { claim_id: 'C2', verdict: 'partially_supported', quote: '论文在限定条件下证实核心结论二', rechecked_urls: ['https://example.com/2'], source_tier_ok: true },
  ], null, 2)}\n\`\`\``

  const leadId = 'lead-run-1'
  const observed = new Map<string, FakeObservedSession>([
    [leadId, {
      header: { id: leadId, agentPreset: 'lead', delegationDepth: 0, cwd: ws },
      events: [{ type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/question.md' }) } }],
    }],
    ['child-b1', {
      header: { id: 'child-b1', agentPreset: 'critic', delegationDepth: 1, parentSession: leadId, cwd: ws },
      events: [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: batch1Raw }] } } }],
    }],
    ['child-b2', {
      header: { id: 'child-b2', agentPreset: 'critic', delegationDepth: 1, parentSession: leadId, cwd: ws },
      events: [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: batch2Raw }] } } }],
    }],
    ['child-non-critic', {
      header: { id: 'child-non-critic', agentPreset: 'analyst', delegationDepth: 1, parentSession: leadId, cwd: ws },
      events: [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: batch1Raw }] } } }],
    }],
    ['child-wrong-parent', {
      header: { id: 'child-wrong-parent', agentPreset: 'critic', delegationDepth: 1, parentSession: 'other-lead', cwd: ws },
      events: [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: batch1Raw }] } } }],
    }],
    ['child-wrote', {
      header: { id: 'child-wrote', agentPreset: 'critic', delegationDepth: 1, parentSession: leadId, cwd: ws },
      events: [
        { type: 'tool/call', data: { name: 'write', arguments: { file_path: 'drt_demo/final.md' } } },
        { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: batch1Raw }] } } },
      ],
    }],
    ['child-bad-json', {
      header: { id: 'child-bad-json', agentPreset: 'critic', delegationDepth: 1, parentSession: leadId, cwd: ws },
      events: [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'not json at all' }] } } }],
    }],
  ])

  const ctx = await mountToolsHarness(observed)
  try {
    const lead = await makeAgent(ctx, leadId, ws, 'lead')
    const critic = await makeAgent(ctx, 'critic-1', ws, 'critic')
    const leadSub = await makeAgent(ctx, 'lead-sub', ws, 'lead', 'subagent')
    const verdictsPath = join(bundle, 'review', 'verdicts-r1.json')

    // 鉴权负控：非 Lead 与 Lead subagent 必须拒收
    for (const badActor of [critic, leadSub]) {
      const denied = await executeModelToolFixture(ctx, {
        callId: ToolCallId('c-rv-auth'),
        name: 'review_record_verdicts',
        arguments: { round: 1, sessions: ['child-b1', 'child-b2'] },
        agent: badActor,
        signal: new AbortController().signal,
      })
      assert.equal(denied.isError, true)
      assert.match(JSON.stringify(denied.content), /\[RT_UNAUTHORIZED_PRESET\]/)
    }
    assert.equal(existsSync(verdictsPath), false)

    // 5 项写前负控：全部拒写且盘面零半成品
    const badCases: Array<[string, string[], RegExp]> = [
      ['非 critic child', ['child-non-critic', 'child-b2'], /\[RT_NON_CRITIC_SESSION\]/],
      ['跨 run parentSession', ['child-wrong-parent', 'child-b2'], /\[RT_PARENT_MISMATCH\]/],
      ['child 调写工具', ['child-wrote', 'child-b2'], /\[RT_VERIFIER_WROTE\]/],
      ['child 坏 JSON', ['child-bad-json', 'child-b2'], /\[RT_INVALID_CHILD_JSON\]/],
      ['漏覆盖 critical', ['child-b1'], /\[RT_MISSING_CRITICAL\]/],
    ]
    for (const [label, sessions, pattern] of badCases) {
      const res = await executeModelToolFixture(ctx, {
        callId: ToolCallId(`c-rv-${label}`),
        name: 'review_record_verdicts',
        arguments: { round: 1, sessions },
        agent: lead,
        signal: new AbortController().signal,
      })
      assert.equal(res.isError, true, `${label} 必须拒收`)
      assert.match(JSON.stringify(res.content), pattern)
      assert.equal(existsSync(verdictsPath), false, `${label} 不得留下半成品文件`)
    }

    // 正例：2 批合法 Critic 会话 → 原子落盘且直接通过离线 auditClaimVerdicts
    const okRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rv-ok'),
      name: 'review_record_verdicts',
      arguments: { round: 1, sessions: ['child-b1', 'child-b2'] },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(okRes.isError, false, `合法 2 批应成功：${JSON.stringify(okRes.content)}`)
    assert.equal(existsSync(verdictsPath), true)
    const writtenText = readFileSync(verdictsPath, 'utf8')
    const audit = auditClaimVerdicts({
      required: true,
      claimsText: claimsJson,
      rounds: [{ round: 1, text: writtenText }],
      finalVersion: 1,
      finalText,
      reviewText: '依据 verdicts-r1.json 核查。\nreadiness: PASS\n',
      readinessPass: true,
      sessions: {
        'child-b1': parseSessionFacts(makeChildJsonl(observed.get('child-b1')!)),
        'child-b2': parseSessionFacts(makeChildJsonl(observed.get('child-b2')!)),
      },
      bundleSlug: 'demo',
      parentSessions: {
        [leadId]: { preset: 'lead', depth: 0, parentSession: null, assistantTexts: [], toolNames: ['write'], boundSlugs: ['demo'], cwd: ws },
      },
    })
    assert.equal(audit.problems.length, 0, `auditClaimVerdicts 必须 0 问题：${JSON.stringify(audit.problems)}`)

    // 第 6 项负控：不可覆写已存在的 verdicts-r1.json
    const overwrite = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rv-dup'),
      name: 'review_record_verdicts',
      arguments: { round: 1, sessions: ['child-b1', 'child-b2'] },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(overwrite.isError, true)
    assert.match(JSON.stringify(overwrite.content), /\[RT_VERDICTS_EXISTS\]/)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-27：BUG-1250 —— review_record_verdicts 写入前按前轮 verdicts 与 assistantTexts 复算 child cursor。
// 负例留证 2026-12-27：BUG-1251 —— 同一 claim_id 在同轮跨 batch 重复（同值）必须拒写。
// 负例留证 2026-12-27：BUG-1252 —— 空裁决 batch（raw="[]"）必须拒写。
// 负例留证 2026-12-27：BUG-1253 —— URL claim 的 supported 裁决缺 rechecked_urls 必须拒写。
// 负例留证 2026-12-27：BUG-1257 —— 当前 Lead 未写过目标 bundle 时不得记录其 Critic 裁决。
test('BUG-1250, BUG-1251, BUG-1252, BUG-1253, BUG-1257 review_record_verdicts：落盘前同源判据矩阵', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-verdicts-b-'))
  const bundle = join(ws, 'drt_demo')
  const otherBundle = join(ws, 'drt_other')
  const finalText = '# Final Report\n\n核心结论一已由官网证实 [来源: evidence/e1.md]。\n'
  const claimsJson = JSON.stringify({
    version: 2,
    finalRef: 1,
    claims: [{ id: 'C1', text: '核心结论一已由官网证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: ['https://example.com/1'] }],
  })
  for (const dir of [bundle, otherBundle]) {
    mkdirSync(join(dir, 'review'), { recursive: true })
    mkdirSync(join(dir, 'final'), { recursive: true })
    writeFileSync(join(dir, 'final.md'), finalText)
    writeFileSync(join(dir, 'final', 'v1.md'), finalText)
    writeFileSync(join(dir, 'review', 'claims.json'), claimsJson)
  }
  const goodRaw = JSON.stringify([{
    claim_id: 'C1', verdict: 'supported', quote: '官网确认核心结论一',
    rechecked_urls: ['https://example.com/1'], source_tier_ok: true,
  }])
  const newRaw = JSON.stringify([{
    claim_id: 'C1', verdict: 'supported', quote: '官网再次确认核心结论一',
    rechecked_urls: ['https://example.com/1'], source_tier_ok: true,
  }])
  const missingUrlRaw = JSON.stringify([{ claim_id: 'C1', verdict: 'supported', quote: '官网确认核心结论一', source_tier_ok: true }])
  const duplicateRaw = JSON.stringify([
    { claim_id: 'C1', verdict: 'supported', quote: '官网确认核心结论一', rechecked_urls: ['https://example.com/1'], source_tier_ok: true },
    { claim_id: 'C1', verdict: 'supported', quote: '官网确认核心结论一', rechecked_urls: ['https://example.com/1'], source_tier_ok: true },
  ])
  const leadId = 'lead-verdicts-b'
  const assistant = (text: string) => ({
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text }] } },
  })
  const child = (id: string, raw: string): FakeObservedSession => ({
    header: { id, agentPreset: 'critic', delegationDepth: 1, parentSession: leadId, cwd: ws },
    events: [assistant(raw)],
  })
  const observed = new Map<string, FakeObservedSession>([
    [leadId, {
      header: { id: leadId, agentPreset: 'lead', delegationDepth: 0, cwd: ws },
      events: [{ type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/question.md' }) } }],
    }],
    ['child-good', child('child-good', goodRaw)],
    ['child-missing-url', child('child-missing-url', missingUrlRaw)],
    ['child-empty', child('child-empty', '[]')],
    ['child-dup', child('child-dup', duplicateRaw)],
  ])
  const ctx = await mountToolsHarness(observed)
  try {
    const lead = await makeAgent(ctx, leadId, ws, 'lead')
    const call = async (args: Record<string, unknown>, tag: string) => executeModelToolFixture(ctx, {
      callId: ToolCallId(`c-verdict-b-${tag}`),
      name: 'review_record_verdicts',
      arguments: { bundle: 'drt_demo', ...args },
      agent: lead,
      signal: new AbortController().signal,
    })
    const r1Path = join(bundle, 'review', 'verdicts-r1.json')
    const r2Path = join(bundle, 'review', 'verdicts-r2.json')

    // 1253：URL claim 的 supported 缺 rechecked_urls 必须拒写。
    const missingUrl = await call({ round: 1, sessions: ['child-missing-url'] }, 'missing-url')
    assert.equal(missingUrl.isError, true)
    assert.match(JSON.stringify(missingUrl.content), /rechecked_urls|RT_VERDICTS_SCHEMA_FAILED/)
    assert.equal(existsSync(r1Path), false)

    // 1252：空裁决批次必须拒写。
    const empty = await call({ round: 1, sessions: ['child-empty'] }, 'empty')
    assert.equal(empty.isError, true)
    assert.match(JSON.stringify(empty.content), /\[RT_EMPTY_CHILD_BATCH\]/)
    assert.equal(existsSync(r1Path), false)

    // 1251：同一 claim 跨 batch 重复（同值）必须拒写。
    const duplicate = await call({ round: 1, sessions: ['child-dup'] }, 'duplicate')
    assert.equal(duplicate.isError, true)
    assert.match(JSON.stringify(duplicate.content), /\[RT_DUPLICATE_CLAIM\]/)
    assert.equal(existsSync(r1Path), false)

    // 1257：Lead 从未写过目标 bundle 时不得记录其 Critic 裁决。
    const notLead = await call({ bundle: 'drt_other', round: 1, sessions: ['child-good'] }, 'not-lead')
    assert.equal(notLead.isError, true)
    assert.match(JSON.stringify(notLead.content), /\[RT_NOT_BUNDLE_LEAD\]/)
    assert.equal(existsSync(join(otherBundle, 'review', 'verdicts-r1.json')), false)

    // 1250：r1 成功后，同一 child 会话没有新正文不得复用为 r2。
    const ok1 = await call({ round: 1, sessions: ['child-good'] }, 'ok1')
    assert.equal(ok1.isError, false, JSON.stringify(ok1.content))
    assert.equal(existsSync(r1Path), true)
    const stale = await call({ round: 2, sessions: ['child-good'] }, 'stale')
    assert.equal(stale.isError, true)
    assert.match(JSON.stringify(stale.content), /\[RT_STALE_CHILD_SESSION\]/)
    assert.equal(existsSync(r2Path), false)

    // 同 session 确实产出了新的助手正文 → r2 允许。
    const goodChild = observed.get('child-good')!
    observed.set('child-good', { ...goodChild, events: [...goodChild.events, assistant(newRaw)] })
    const ok2 = await call({ round: 2, sessions: ['child-good'] }, 'ok2')
    assert.equal(ok2.isError, false, JSON.stringify(ok2.content))
    assert.equal(existsSync(r2Path), true)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('M1.3 bundle_freeze_delivery：标准/quick_factual 正例直过 readerGate + 5 项负控', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-freeze-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const lead = await makeAgent(ctx, 'lead-freeze', ws, 'lead')
    const scout = await makeAgent(ctx, 'scout-freeze', ws, 'scout')
    const bundle = join(ws, 'drt_std')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    writeFileSync(join(bundle, 'evidence', 'e1.md'), '# e1\n')

    const finalText = '# 完整报告\n\n结论已由一手源证实；若监管新规收紧阈值超过 20% 则需重评。\n'
    const finalSha = createHash('sha256').update(Buffer.from(finalText, 'utf8')).digest('hex')
    writeFileSync(join(bundle, 'run.md'), 'schema: 2\ncreated: 2026-12-26\nphase: delivery\n')
    writeFileSync(join(bundle, 'final.md'), finalText)
    writeFileSync(join(bundle, 'review.md'), '# Review\n## readiness（终局）: PASS\n')
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-26T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 2 },
      finalSha256: finalSha, finalRef: 1,
    }))
    writeFileSync(join(bundle, 'final', 'readable.md'), VALID_READABLE_WORK)
    writeFileSync(join(bundle, 'final', 'brief.json'), VALID_BRIEF)
    writeFileSync(join(bundle, 'question.md'), '## Research Type\nstandard\n## Decisions\n- 2026-12-26 HITL1 定稿\n')
    writeClaimCoverage(bundle)

    // 鉴权负控
    const authDenied = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-fd-auth'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_std' },
      agent: scout,
      signal: new AbortController().signal,
    })
    assert.equal(authDenied.isError, true)
    assert.match(JSON.stringify(authDenied.content), /\[RT_UNAUTHORIZED_PRESET\]/)

    // 负控 1：缺 HITL2 拍板记录
    const noHitl2 = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-fd-nohitl2'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_std' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(noHitl2.isError, true)
    assert.match(JSON.stringify(noHitl2.content), /\[RT_MISSING_HITL2\]/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)

    // 补 HITL2
    writeFileSync(join(bundle, 'question.md'), '## Research Type\nstandard\n## Decisions\n- 2026-12-26 HITL2 定稿（按现稿交付）\n')

    // 负控 2：审后改稿导致内容哈希失配
    writeFileSync(join(bundle, 'final.md'), `${finalText} `)
    const hashBad = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-fd-hash'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_std' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(hashBad.isError, true)
    assert.match(JSON.stringify(hashBad.content), /\[RT_READINESS_UNMET\]/)
    writeFileSync(join(bundle, 'final.md'), finalText)

    // 负控 3：readable.md 违反门 C（缺六节且含 [来源:）
    writeFileSync(join(bundle, 'final', 'readable.md'), '# 坏读者版\n[来源: evidence/e1.md]\n')
    const badGateC = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-fd-gatec'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_std' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(badGateC.isError, true)
    assert.match(JSON.stringify(badGateC.content), /\[RT_READABLE_GATE_FAILED\]/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)

    // D3a 负控：读者版编造 canonical 不存在的量化数字（99）→ 门 C 冻结前硬拒且不产 v1
    writeFileSync(join(bundle, 'final', 'readable.md'), `${VALID_READABLE_WORK}\n\n新增未经 canonical 证实的指标：99%。\n`)
    const badNumFreeze = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-fd-num-superset'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_std' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(badNumFreeze.isError, true, 'D3a: 读者版引入 canonical 外量化数字必须冻结前拒收')
    assert.match(JSON.stringify(badNumFreeze.content), /\[RT_READABLE_GATE_FAILED\].*99/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)
    writeFileSync(join(bundle, 'final', 'readable.md'), VALID_READABLE_WORK)

    // 正例 1：标准研究冻结成功，首段指针自动改为 final/v1.md，返回 freezeCallId + readableSha256，且直过离线 readerGate
    const okStd = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-fd-std-ok'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_std' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(okStd.isError, false, `标准冻结应成功：${JSON.stringify(okStd.content)}`)
    assert.equal(readFileSync(join(bundle, 'final', 'v1.md'), 'utf8'), finalText)
    const frozenReadable = readFileSync(join(bundle, 'final', 'readable-v1.md'), 'utf8')
    assert.match(frozenReadable, /对应 canonical: final\/v1\.md/)
    assert.equal(readFileSync(join(bundle, 'final', 'brief-v1.json'), 'utf8'), VALID_BRIEF)
    const stdVal: unknown = okStd.value
    const stdFreezeCallId = typeof stdVal === 'object' && stdVal !== null && 'freezeCallId' in stdVal ? stdVal.freezeCallId : undefined
    const stdReadableSha = typeof stdVal === 'object' && stdVal !== null && 'readableSha256' in stdVal ? stdVal.readableSha256 : undefined
    assert.equal(stdFreezeCallId, 'c-fd-std-ok')
    assert.equal(
      stdReadableSha,
      createHash('sha256').update(Buffer.from(frozenReadable, 'utf8')).digest('hex'),
    )

    const gate = readerGate(bundle)
    assert.equal(gate.status, 'PASS', `离线门 C 必须 PASS：${gate.detail}`)

    // 负控 4：禁止覆写已冻结的 v1
    const dupVer = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-fd-dup'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_std', version: 1 },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(dupVer.isError, true)
    assert.match(JSON.stringify(dupVer.content), /\[RT_VERSION_EXISTS\]/)

    // 负控 5：symlink 越界 bundle 必须拒收
    const outside = mkdtempSync(join(tmpdir(), 'dr-rt-outside-'))
    try {
      symlinkSync(outside, join(ws, 'drt_escape'))
      const esc = await executeModelToolFixture(ctx, {
        callId: ToolCallId('c-fd-sym'),
        name: 'bundle_freeze_delivery',
        arguments: { bundle: 'drt_escape' },
        agent: lead,
        signal: new AbortController().signal,
      })
      assert.equal(esc.isError, true)
      assert.match(JSON.stringify(esc.content), /\[RT_INVALID_BUNDLE\]/)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }

    // 正例 2：quick_factual 无需 review/readable 即可冻结 final/v1.md
    const qfBundle = join(ws, 'drt_qf')
    mkdirSync(qfBundle, { recursive: true })
    writeFileSync(join(qfBundle, 'question.md'), '## Research Type\nquick_factual\n## Decisions\n- 2026-12-26 HITL2 定稿（按现稿交付）\n')
    writeFileSync(join(qfBundle, 'final.md'), '# Quick Answer\n42.\n')
    const okQf = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-fd-qf-ok'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_qf' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(okQf.isError, false, `quick_factual 冻结应成功：${JSON.stringify(okQf.content)}`)
    assert.equal(readFileSync(join(qfBundle, 'final', 'v1.md'), 'utf8'), '# Quick Answer\n42.\n')
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-27：BUG-1267 — bundle_freeze_delivery 必须对 schema:2 非 quick
// 新契约 run 强制 claim-verdict 覆盖；缺 claims / 缺 verdicts 都不得冻结。
test('BUG-1267 bundle_freeze_delivery：schema:2 非 quick 缺 claim 表或 verdicts 必须拒绝', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-freeze-claim-gate-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const lead = await makeAgent(ctx, 'lead-freeze-claim-gate', ws, 'lead')
    const { bundle } = writeFreezeBundle(ws, 'drt_claim_gate')
    rmSync(join(bundle, 'review', 'claims.json'))
    rmSync(join(bundle, 'review', 'verdicts-r1.json'))
    const call = (tag: string) => executeModelToolFixture(ctx, {
      callId: ToolCallId(`c-freeze-claim-gate-${tag}`),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_claim_gate' },
      agent: lead,
      signal: new AbortController().signal,
    })

    const noClaims = await call('no-claims')
    assert.equal(noClaims.isError, true)
    assert.match(JSON.stringify(noClaims.content), /RT_CLAIM_VERDICTS_UNMET|claims\.json/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)

    writeClaimCoverage(bundle)
    rmSync(join(bundle, 'review', 'verdicts-r1.json'))
    const noVerdicts = await call('no-verdicts')
    assert.equal(noVerdicts.isError, true)
    assert.match(JSON.stringify(noVerdicts.content), /RT_CLAIM_VERDICTS_UNMET|verdicts-r1|no-verdicts/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)

    writeClaimCoverage(bundle)
    const ok = await call('ok')
    assert.equal(ok.isError, false, `补齐覆盖后应冻结成功：${JSON.stringify(ok.content)}`)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-27：BUG-1248 —— freeze 的门 C 必须是真 readerGate 判据（链接/brief ref/CRITICAL 复发）。
// 负例留证 2026-12-27：BUG-1255 —— canonical 指针必须只在首段一处，前置引语不能替它过关。
test('BUG-1248, BUG-1255 bundle_freeze_delivery：坏链接、断链 brief、CRITICAL 复发与错位 canonical 指针冻结前拒', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-freeze-c-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const lead = await makeAgent(ctx, 'lead-freeze-c', ws, 'lead')
    const freeze = async (bundle: string, tag: string) => executeModelToolFixture(ctx, {
      callId: ToolCallId(`c-freeze-c-${tag}`),
      name: 'bundle_freeze_delivery',
      arguments: { bundle },
      agent: lead,
      signal: new AbortController().signal,
    })

    const badLink = writeFreezeBundle(ws, 'drt_link', {
      readableText: VALID_READABLE_WORK.replace('[canonical](v1.md)', '[canonical](missing.md)'),
    })
    const linkRes = await freeze('drt_link', 'link')
    assert.equal(linkRes.isError, true)
    assert.match(JSON.stringify(linkRes.content), /\[RT_READABLE_GATE_FAILED\]/)
    assert.match(JSON.stringify(linkRes.content), /链接不可解析/)
    assert.equal(existsSync(join(badLink.bundle, 'final', 'v1.md')), false)

    const badBrief = writeFreezeBundle(ws, 'drt_brief', {
      briefText: VALID_BRIEF.replace('evidence/e1.md', 'evidence/missing.md'),
    })
    const briefRes = await freeze('drt_brief', 'brief')
    assert.equal(briefRes.isError, true)
    assert.match(JSON.stringify(briefRes.content), /\[RT_READABLE_GATE_FAILED\]/)
    assert.match(JSON.stringify(briefRes.content), /evidence\/missing\.md/)
    assert.equal(existsSync(join(badBrief.bundle, 'final', 'v1.md')), false)

    const noBrief = writeFreezeBundle(ws, 'drt_nobrief', {
      briefText: null,
      readableText: VALID_READABLE_WORK.replace('[review](../review.md)', '[brief](brief-v1.json)'),
    })
    const noBriefRes = await freeze('drt_nobrief', 'nobrief')
    assert.equal(noBriefRes.isError, true)
    assert.match(JSON.stringify(noBriefRes.content), /\[RT_READABLE_GATE_FAILED\]/)
    assert.match(JSON.stringify(noBriefRes.content), /brief-v1\.json/)
    assert.equal(existsSync(join(noBrief.bundle, 'final', 'v1.md')), false)

    const canonical = '# 报告\n\n昇腾是国产阵营里出货规模最大的一家（28% 份额）。\n'
    const relapseReview = [
      '# 第 2 轮终局块',
      '',
      '## readiness（终局）: PASS',
      '',
      '### CRITICAL',
      '',
      '- **C1（已闭合）** 首屏原为无来源链全称断言「昇腾是唯一能规模交付的全国产 AI 算力选项」，现已改写为出货规模最大。',
    ].join('\n')
    const relapse = writeFreezeBundle(ws, 'drt_relapse', {
      finalBytes: Buffer.from(canonical, 'utf8'),
      reviewText: relapseReview,
      readableText: VALID_READABLE_WORK.replace(
        '主结论明确成立（口径：2026 Q4）。',
        '昇腾是国产阵营里唯一已经形成规模交付的 AI 算力体系。',
      ),
    })
    const relapseRes = await freeze('drt_relapse', 'relapse')
    assert.equal(relapseRes.isError, true)
    assert.match(JSON.stringify(relapseRes.content), /\[RT_READABLE_GATE_FAILED\]/)
    assert.match(JSON.stringify(relapseRes.content), /CRITICAL|唯一/)
    assert.equal(existsSync(join(relapse.bundle, 'final', 'v1.md')), false)

    const misplacedPointer = VALID_READABLE_WORK.replace(
      '> 读者版 · 对应 canonical: final.md · 以 canonical 为准。',
      '> 引语：模板要求首段写「对应 canonical: final.md」。\n\n> 读者版 · 对应 canonical: final.md · 以 canonical 为准。',
    )
    const pointer = writeFreezeBundle(ws, 'drt_pointer', { readableText: misplacedPointer })
    const pointerRes = await freeze('drt_pointer', 'pointer')
    assert.equal(pointerRes.isError, true)
    assert.match(JSON.stringify(pointerRes.content), /\[RT_READABLE_GATE_FAILED\]/)
    assert.match(JSON.stringify(pointerRes.content), /canonical 指针|首段/)
    assert.equal(existsSync(join(pointer.bundle, 'final', 'v1.md')), false)

    const suffixPointer = writeFreezeBundle(ws, 'drt_pointer_suffix', {
      readableText: VALID_READABLE_WORK.replace('对应 canonical: final.md', '对应 canonical: final/v1.md.bak'),
    })
    const suffixRes = await freeze('drt_pointer_suffix', 'pointer-suffix')
    assert.equal(suffixRes.isError, true)
    assert.match(JSON.stringify(suffixRes.content), /\[RT_READABLE_GATE_FAILED\]/)
    assert.equal(existsSync(join(suffixPointer.bundle, 'final', 'v1.md')), false)

    // 双语：英文 Canonical: final.md 在冻结时自动改写为 Canonical: final/v1.md 并过门 C
    const enReadable = [
      '# Executive Brief',
      '',
      '> Canonical: final.md — canonical prevails if anything diverges.',
      '',
      '## Summary',
      '',
      'Primary finding holds for the scoped period.',
      '',
    ].join('\n')
    const enCase = writeFreezeBundle(ws, 'drt_en_freeze', { readableText: enReadable })
    const enRes = await freeze('drt_en_freeze', 'en-freeze')
    assert.equal(enRes.isError, false, JSON.stringify(enRes.content))
    const frozenEn = readFileSync(join(enCase.bundle, 'final', 'readable-v1.md'), 'utf8')
    assert.match(frozenEn, /> Canonical: final\/v1\.md — canonical prevails/)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-27：BUG-1249 —— 非 UTF-8 final.md 不能按 toString(utf8) 重编码后冻结。
test('BUG-1249 bundle_freeze_delivery：非 UTF-8 final.md 拒写且不产生冻结副本', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-freeze-enc-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const lead = await makeAgent(ctx, 'lead-freeze-enc', ws, 'lead')
    const finalBytes = Buffer.concat([
      Buffer.from('# 报告\n\n', 'utf8'),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('\n', 'utf8'),
    ])
    const { bundle } = writeFreezeBundle(ws, 'drt_nonutf8', { finalBytes })
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-freeze-enc'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_nonutf8' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(res.isError, true)
    assert.match(JSON.stringify(res.content), /\[RT_INVALID_ENCODING\]/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)
    assert.equal(existsSync(join(bundle, 'final', 'readable-v1.md')), false)
    assert.deepEqual(readFileSync(join(bundle, 'final.md')), finalBytes)

    const badReadable = writeFreezeBundle(ws, 'drt_nonutf8_readable', {
      readableBytes: Buffer.concat([Buffer.from(VALID_READABLE_WORK, 'utf8'), Buffer.from([0xff])]),
    })
    const readableRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-freeze-enc-readable'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_nonutf8_readable' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(readableRes.isError, true)
    assert.match(JSON.stringify(readableRes.content), /\[RT_INVALID_ENCODING\]/)
    assert.equal(existsSync(join(badReadable.bundle, 'final', 'v1.md')), false)

    const badBrief = writeFreezeBundle(ws, 'drt_nonutf8_brief', {
      briefBytes: Buffer.concat([Buffer.from(VALID_BRIEF, 'utf8'), Buffer.from([0xff])]),
    })
    const briefRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-freeze-enc-brief'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_nonutf8_brief' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(briefRes.isError, true)
    assert.match(JSON.stringify(briefRes.content), /\[RT_INVALID_ENCODING\]/)
    assert.equal(existsSync(join(badBrief.bundle, 'final', 'v1.md')), false)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('review_record_verdicts：seeded 继承前缀写入与失败写入均不建立 Lead bundle 写绑定', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-writebind-'))
  const bundle = join(ws, 'drt_demo')
  mkdirSync(join(bundle, 'review'), { recursive: true })
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  writeFileSync(join(bundle, 'evidence', 'e1.md'), '# e1\n')
  writeFileSync(join(bundle, 'final.md'), '# Report\n\n结论一已证实。\n')
  writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
    version: 2,
    finalRef: 1,
    claims: [{ id: 'C1', text: '结论一已证实', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
  }))
  const childRaw = JSON.stringify([
    { claim_id: 'C1', verdict: 'supported', quote: '结论一已证实', rechecked_urls: [], source_tier_ok: true },
  ])
  const seededLeadId = 'lead-seeded'
  const failedWriteLeadId = 'lead-failed-write'
  const observed = new Map<string, FakeObservedSession>([
    [seededLeadId, {
      header: { id: seededLeadId, agentPreset: 'lead', delegationDepth: 0, cwd: ws, isSeeded: true },
      events: [
        { type: 'tool/call', data: { callId: 'w-seed', name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/question.md' }) } },
        { type: 'tool/result', data: { message: { toolCallId: 'w-seed', isError: false, content: [{ type: 'text', text: 'ok' }] } } },
        { type: 'session/end-seed', data: { inherited: true } },
      ],
    }],
    [failedWriteLeadId, {
      header: { id: failedWriteLeadId, agentPreset: 'lead', delegationDepth: 0, cwd: ws },
      events: [
        { type: 'tool/call', data: { callId: 'w-fail', name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/question.md' }) } },
        { type: 'tool/result', data: { message: { toolCallId: 'w-fail', isError: true, content: [{ type: 'text', text: 'denied' }] } } },
      ],
    }],
    ['child-seeded', {
      header: { id: 'child-seeded', agentPreset: 'critic', delegationDepth: 1, parentSession: seededLeadId, cwd: ws },
      events: [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: childRaw }] } } }],
    }],
    ['child-failed', {
      header: { id: 'child-failed', agentPreset: 'critic', delegationDepth: 1, parentSession: failedWriteLeadId, cwd: ws },
      events: [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: childRaw }] } } }],
    }],
  ])

  const ctx = await mountToolsHarness(observed)
  try {
    const seededRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rv-seeded'),
      name: 'review_record_verdicts',
      arguments: { bundle: 'drt_demo', round: 1, sessions: ['child-seeded'] },
      agent: await makeAgent(ctx, seededLeadId, ws, 'lead'),
      signal: new AbortController().signal,
    })
    assert.equal(seededRes.isError, true)
    assert.match(JSON.stringify(seededRes.content), /\[RT_NOT_BUNDLE_LEAD\]/)

    const failedRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-rv-failed-write'),
      name: 'review_record_verdicts',
      arguments: { bundle: 'drt_demo', round: 1, sessions: ['child-failed'] },
      agent: await makeAgent(ctx, failedWriteLeadId, ws, 'lead'),
      signal: new AbortController().signal,
    })
    assert.equal(failedRes.isError, true)
    assert.match(JSON.stringify(failedRes.content), /\[RT_NOT_BUNDLE_LEAD\]/)
    assert.equal(existsSync(join(bundle, 'review', 'verdicts-r1.json')), false)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle_freeze_delivery：契约日前历史 v2 PASS bundle 与 present 同口径断代放行', async () => {
  const { utimesSync } = await import('node:fs')
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-legacy-v2-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const bundle = join(ws, 'drt_legacy_v2')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    writeFileSync(join(bundle, 'evidence', 'e1.md'), '# e1\n')
    writeFileSync(join(bundle, 'run.md'), 'schema: 2\ncreated: 2026-12-20\nphase: delivery\n')
    writeFileSync(join(bundle, 'final.md'), '# 完整报告\n\n结论已由一手源证实；若监管新规收紧阈值超过 20% 则需重评。\n')
    writeFileSync(join(bundle, 'review.md'), '# Review\n## readiness（终局）: PASS\n')
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 2,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-20T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    }))
    writeFileSync(join(bundle, 'final', 'readable.md'), VALID_READABLE_WORK)
    writeFileSync(
      join(bundle, 'question.md'),
      '## Research Type\nstandard\n## Decisions\n- 2026-12-20 HITL2 定稿（按现稿交付）\n',
    )
    writeClaimCoverage(bundle)
    const oldDate = new Date('2026-12-20T12:00:00.000Z')
    utimesSync(join(bundle, 'final.md'), oldDate, oldDate)

    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-freeze-legacy-v2'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_legacy_v2' },
      agent: await makeAgent(ctx, 'lead-legacy-v2', ws, 'lead'),
      signal: new AbortController().signal,
    })
    assert.equal(res.isError, false, `契约日前 v2 PASS 应同口径放行：${JSON.stringify(res.content)}`)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), true)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle_freeze_delivery：symlink 的 review/readiness.json 或 review/ 目录一律拒绝且不落冻结件', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-symlink-'))
  const ext = mkdtempSync(join(tmpdir(), 'dr-rt-symlink-ext-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const { bundle: bundleFile } = writeFreezeBundle(ws, 'drt_sym_file')
    const extReadiness = join(ext, 'readiness.json')
    writeFileSync(extReadiness, readFileSync(join(bundleFile, 'review', 'readiness.json')))
    rmSync(join(bundleFile, 'review', 'readiness.json'))
    symlinkSync(extReadiness, join(bundleFile, 'review', 'readiness.json'))

    const fileRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-freeze-sym-file'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_sym_file' },
      agent: await makeAgent(ctx, 'lead-sym-file', ws, 'lead'),
      signal: new AbortController().signal,
    })
    assert.equal(fileRes.isError, true, 'symlink review/readiness.json 必须拒绝')
    assert.match(JSON.stringify(fileRes.content), /symlink/i)
    assert.equal(existsSync(join(bundleFile, 'final', 'v1.md')), false)

    const { bundle: bundleDir } = writeFreezeBundle(ws, 'drt_sym_dir')
    const extReviewDir = join(ext, 'review')
    mkdirSync(extReviewDir, { recursive: true })
    for (const name of ['readiness.json', 'claims.json', 'verdicts-r1.json']) {
      writeFileSync(join(extReviewDir, name), readFileSync(join(bundleDir, 'review', name)))
    }
    rmSync(join(bundleDir, 'review'), { recursive: true, force: true })
    symlinkSync(extReviewDir, join(bundleDir, 'review'))

    const dirRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-freeze-sym-dir'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_sym_dir' },
      agent: await makeAgent(ctx, 'lead-sym-dir', ws, 'lead'),
      signal: new AbortController().signal,
    })
    assert.equal(dirRes.isError, true, 'symlink review/ 目录必须拒绝')
    assert.match(JSON.stringify(dirRes.content), /symlink/i)
    assert.equal(existsSync(join(bundleDir, 'final', 'v1.md')), false)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
    rmSync(ext, { recursive: true, force: true })
  }
})

test('bundle_freeze_delivery：review/claims.json 含未知字段时经严格 parseClaims 拦截', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-claims-unknown-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const { bundle } = writeFreezeBundle(ws, 'drt_claims_unknown')
    writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
      version: 2,
      finalRef: 1,
      unexpectedExtra: true,
      claims: [{
        id: 'C1',
        text: '结论已由一手源证实',
        critical: true,
        topics: ['T1'],
        evidence: ['evidence/e1.md'],
        urls: [],
      }],
    }))
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-freeze-claims-unknown'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_claims_unknown' },
      agent: await makeAgent(ctx, 'lead-claims-unknown', ws, 'lead'),
      signal: new AbortController().signal,
    })
    assert.equal(res.isError, true)
    assert.match(JSON.stringify(res.content), /\[RT_INVALID_CLAIMS\]/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle_freeze_delivery：quick_factual 若已落盘 v3 PASS 且 finalSha256 失配仍须拦截', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-quick-mismatch-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const { bundle } = writeFreezeBundle(ws, 'drt_quick_mismatch', {
      questionText: '## Research Type\nquick_factual\n## Decisions\n- 2026-12-26 HITL2 定稿（按现稿交付）\n',
      finalBytes: Buffer.from('# 快答终稿\n\n终稿在审核后被修改。\n', 'utf8'),
    })
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-26T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: '0'.repeat(64),
      finalRef: 1,
    }))
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-freeze-quick-mismatch'),
      name: 'bundle_freeze_delivery',
      arguments: { bundle: 'drt_quick_mismatch' },
      agent: await makeAgent(ctx, 'lead-quick-mismatch', ws, 'lead'),
      signal: new AbortController().signal,
    })
    assert.equal(res.isError, true)
    assert.match(JSON.stringify(res.content), /\[RT_READINESS_UNMET\]/)
    assert.equal(existsSync(join(bundle, 'final', 'v1.md')), false)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

const BASE_PROTOCOL_ARGS = {
  bundle: 'drt_proto_demo',
  status: 'draft' as const,
  method: {
    id: '方案比较',
    kind: 'preset' as const,
    fields: {
      source: '官方文档与一线基准',
      verify: '同口径双源交叉',
      report: '维度对比与适用场景',
      limit: '无场景不推唯一答案',
    },
  },
  source_scope: {
    families: ['official', 'web'],
    recency: '12m',
    language: ['zh', 'en'],
    authority: 'primary' as const,
  },
  effort: {
    band: 'standard' as const,
  },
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

test('protocol_commit：创建 v1 draft、批准并同步 §Protocol/§Decisions、归档升版 v2、支持 library sha 与 deviations 追加', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-proto-ok-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const bundle = join(ws, 'drt_proto_demo')
    mkdirSync(bundle, { recursive: true })
    writeFileSync(join(bundle, 'question.md'), [
      '# Question — proto_demo',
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
    writeFileSync(join(bundle, 'plan.md'), '# Plan\n- protocol: v1\n\n## 剩余工作\n- [x] done\n')
    const lead = await makeAgent(ctx, 'lead-proto', ws, 'lead')

    // 1. 创建 v1 draft（自动填 BAND_TABLE）
    const draftRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-draft'),
      name: 'protocol_commit',
      arguments: BASE_PROTOCOL_ARGS,
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(draftRes.isError, false, JSON.stringify(draftRes.content))
    const draftDoc = JSON.parse(readFileSync(join(bundle, 'protocol.json'), 'utf8')) as ProtocolDoc
    assert.equal(draftDoc.version, 1)
    assert.equal(draftDoc.status, 'draft')
    assert.equal(draftDoc.effort.band_v, 1)
    assert.equal(draftDoc.effort.nodes_max, 12)
    assert.equal(draftDoc.effort.cells_max, 8)
    assert.deepEqual(draftDoc.effort.allowed_depths, ['L1', 'L2'])

    // 2. 批准 v1 并同步 question.md §Protocol 与 §Decisions
    const approveRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-approve'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        status: 'approved',
        approval_basis: 'card',
        decision_note: '2026-12-28 HITL1 计划确认：按计划开跑',
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(approveRes.isError, false, JSON.stringify(approveRes.content))
    const approvedDoc = JSON.parse(readFileSync(join(bundle, 'protocol.json'), 'utf8')) as ProtocolDoc
    const qAfterV1 = readFileSync(join(bundle, 'question.md'), 'utf8')
    assert.match(qAfterV1, /## Protocol（本次研究设计，v1）/)
    assert.match(qAfterV1, /2026-12-28 HITL1 计划确认：按计划开跑（protocol: v1）/)
    const redsV1 = evaluateBundle({
      protocol: approvedDoc,
      questionText: qAfterV1,
      planText: readFileSync(join(bundle, 'plan.md'), 'utf8'),
      runKind: 'other',
    }).filter(f => f.level === 'red')
    assert.deepEqual(redsV1, [], `protocol_commit v1 产物须通过 evaluateBundle 零红：${JSON.stringify(redsV1)}`)

    // 3. approved 状态下原位追加 deviations 允许；改动核心设计须 bump_version
    const devRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-dev'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        status: 'approved',
        approval_basis: 'card',
        deviations: [{ dimension: 'source_scope.recency', from: '12m', to: '24m', why: '官方未发近 12 个月报告', authority: 'lead' }],
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(devRes.isError, false, JSON.stringify(devRes.content))

    const mutNoBump = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-mut-no-bump'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        status: 'approved',
        approval_basis: 'revision',
        effort: { band: 'deep' },
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(mutNoBump.isError, true)
    assert.match(JSON.stringify(mutNoBump.content), /\[RT_PROTOCOL_IMMUTABLE\]/)

    const revertDraft = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-revert-draft'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        status: 'draft',
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(revertDraft.isError, true, 'approved 协议不得在未升版时原地回退为 draft')
    assert.match(JSON.stringify(revertDraft.content), /\[RT_PROTOCOL_IMMUTABLE\]/)
    assert.equal((JSON.parse(readFileSync(join(bundle, 'protocol.json'), 'utf8')) as ProtocolDoc).status, 'approved')

    // 4. bump_version 归档 protocol/v1.json 并写 v2
    const bumpRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-bump'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        status: 'approved',
        approval_basis: 'revision',
        bump_version: true,
        effort: { band: 'deep' },
        decision_note: '2026-12-28 修订升档 deep',
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(bumpRes.isError, false, JSON.stringify(bumpRes.content))
    assert.equal(existsSync(join(bundle, 'protocol', 'v1.json')), true)
    const v2Doc = JSON.parse(readFileSync(join(bundle, 'protocol.json'), 'utf8')) as ProtocolDoc
    assert.equal(v2Doc.version, 2)
    assert.equal(v2Doc.effort.band, 'deep')
    assert.match(readFileSync(join(bundle, 'question.md'), 'utf8'), /protocol: v2/)

    // 5. method.kind=library 计算真实 library_fields_sha256 并通过 evaluateBundle
    const libBundle = join(ws, 'drt_proto_lib')
    mkdirSync(libBundle, { recursive: true })
    const libText = [
      '## 自定义基准法',
      '- 一句话: 核验自建基准',
      '- 何时用: 方案评估',
      '- 找来源: 官方 release notes 与独立复现',
      '- 怎么核实: 双源逐字核对',
      '- 报告怎么写: 维度表加边界说明',
      '- 不承诺: 不做主观打分',
      '',
    ].join('\n')
    writeFileSync(join(ws, 'method-library.md'), libText)
    writeFileSync(join(libBundle, 'question.md'), '# Q\n\n## 研究方法（本次实际采用）\n- 采用: 自定义基准法\n')
    const libRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-lib'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_lib',
        status: 'approved',
        approval_basis: 'card',
        method: { id: '自定义基准法', kind: 'library', library_name: '自定义基准法' },
        decision_note: '2026-12-28 HITL1 采用库条目',
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(libRes.isError, false, JSON.stringify(libRes.content))
    const libDoc = JSON.parse(readFileSync(join(libBundle, 'protocol.json'), 'utf8')) as ProtocolDoc
    assert.match(libDoc.method.library_fields_sha256 ?? '', /^[0-9a-f]{64}$/)
    const libEntry = methodLibraryEntryOf({ protocol: libDoc, libraryText: libText, found: true })
    const libReds = evaluateBundle({
      protocol: libDoc,
      questionText: readFileSync(join(libBundle, 'question.md'), 'utf8'),
      methodLibraryEntry: libEntry,
      runKind: 'other',
    }).filter(f => f.level === 'red')
    assert.deepEqual(libReds, [], `library protocol 须过 evaluateBundle：${JSON.stringify(libReds)}`)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('protocol_commit 负控：非顶层 Lead、非 quick 自关 hitl1、未知库条目、symlink protocol/ 全部拒收且零脏盘', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-proto-neg-'))
  const ext = mkdtempSync(join(tmpdir(), 'dr-rt-proto-ext-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const bundle = join(ws, 'drt_proto_neg')
    mkdirSync(bundle, { recursive: true })
    writeFileSync(join(bundle, 'question.md'), '- 研究类型: exploratory_map\n')
    const lead = await makeAgent(ctx, 'lead-neg', ws, 'lead')

    for (const badAgent of [
      await makeAgent(ctx, 'analyst-neg', ws, 'analyst'),
      await makeAgent(ctx, 'sub-lead-neg', ws, 'lead', 'subagent'),
    ]) {
      const denied = await executeModelToolFixture(ctx, {
        callId: ToolCallId('c-proto-auth'),
        name: 'protocol_commit',
        arguments: { ...BASE_PROTOCOL_ARGS, bundle: 'drt_proto_neg' },
        agent: badAgent,
        signal: new AbortController().signal,
      })
      assert.equal(denied.isError, true)
      assert.match(JSON.stringify(denied.content), /\[RT_UNAUTHORIZED_PRESET\]/)
    }

    const selfCloseHitl = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-hitl'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_neg',
        status: 'approved',
        approval_basis: 'auto',
        gates: { ...BASE_PROTOCOL_ARGS.gates, hitl1: 'none' },
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(selfCloseHitl.isError, true)
    assert.match(JSON.stringify(selfCloseHitl.content), /\[RT_PROTOCOL_INVALID\]/)
    assert.equal(existsSync(join(bundle, 'protocol.json')), false)

    const missingLib = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-nolib'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_neg',
        method: { id: '不存在的条目', kind: 'library', library_name: '不存在的条目' },
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(missingLib.isError, true)
    assert.match(JSON.stringify(missingLib.content), /\[RT_LIBRARY_ENTRY_NOT_FOUND\]/)

    // 先写合法 v1，再用 symlink protocol/ 拦截升版
    const okV1 = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-v1-for-sym'),
      name: 'protocol_commit',
      arguments: { ...BASE_PROTOCOL_ARGS, bundle: 'drt_proto_neg' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(okV1.isError, false)
    symlinkSync(ext, join(bundle, 'protocol'))
    const symBump = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-sym-bump'),
      name: 'protocol_commit',
      arguments: { ...BASE_PROTOCOL_ARGS, bundle: 'drt_proto_neg', bump_version: true },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(symBump.isError, true)
    assert.match(JSON.stringify(symBump.content), /symlink/i)
    assert.equal(existsSync(join(ext, 'v1.json')), false)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
    rmSync(ext, { recursive: true, force: true })
  }
})

test('protocol_commit 收口负控与结构化 adjustments：缺 question 禁自关 hitl1、superseded 禁原地覆写、bump 禁静默继承 basis、支持对象 adjustments', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-proto-harden-'))
  const ctx = await mountToolsHarness(new Map())
  try {
    const lead = await makeAgent(ctx, 'lead-harden', ws, 'lead')

    // (a) question.md 缺席时 runKind 须 fail-closed 为 ''，不得跳过 quick_factual 校验自关 hitl1
    const noQBundle = join(ws, 'drt_proto_noq')
    mkdirSync(noQBundle, { recursive: true })
    const noQHitlNone = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-noq-hitl'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_noq',
        status: 'approved',
        approval_basis: 'auto',
        gates: { ...BASE_PROTOCOL_ARGS.gates, hitl1: 'none' },
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(noQHitlNone.isError, true, 'question.md 缺席时不得自关 hitl1')
    assert.match(JSON.stringify(noQHitlNone.content), /\[RT_PROTOCOL_INVALID\]/)
    assert.equal(existsSync(join(noQBundle, 'protocol.json')), false)

    // (b) superseded 协议未传 bump_version 不得原地覆写
    const supBundle = join(ws, 'drt_proto_sup')
    mkdirSync(supBundle, { recursive: true })
    writeFileSync(join(supBundle, 'question.md'), '- 研究类型: exploratory_map\n')
    writeFileSync(join(supBundle, 'protocol.json'), JSON.stringify({
      schema: 1,
      version: 1,
      status: 'superseded',
      created: '2026-12-20T00:00:00.000Z',
      approved_at: '2026-12-20T00:05:00.000Z',
      approval_basis: 'card',
      method: BASE_PROTOCOL_ARGS.method,
      source_scope: { ...BASE_PROTOCOL_ARGS.source_scope, domains: [], exclude_domains: [], recency: null },
      effort: { band: 'standard', band_v: 1, nodes_max: 6, cells_max: 18, waves_max: 2, allowed_depths: ['L1', 'L2'] },
      output: { ...BASE_PROTOCOL_ARGS.output, length: null, format: 'md' },
      gates: BASE_PROTOCOL_ARGS.gates,
      deviations: [],
    }, null, 2))
    const overwriteSup = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-sup-overwrite'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_sup',
        status: 'draft',
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(overwriteSup.isError, true, 'superseded 协议未升版不得原地覆写')
    assert.match(JSON.stringify(overwriteSup.content), /\[RT_PROTOCOL_IMMUTABLE\]/)

    // (c) approved + bump_version 省略 approval_basis 不得静默继承旧 'card'
    const bumpBundle = join(ws, 'drt_proto_basis')
    mkdirSync(bumpBundle, { recursive: true })
    writeFileSync(join(bumpBundle, 'question.md'), '- 研究类型: exploratory_map\n')
    const v1Approved = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-basis-v1'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_basis',
        status: 'approved',
        approval_basis: 'card',
        decision_note: '2026-12-28 HITL1 批准',
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(v1Approved.isError, false, JSON.stringify(v1Approved.content))
    const bumpNoBasis = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-basis-bump-missing'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_basis',
        status: 'approved',
        bump_version: true,
        effort: { band: 'deep' },
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(bumpNoBasis.isError, true, 'approved 升版省略 approval_basis 必须拒收')
    assert.match(JSON.stringify(bumpNoBasis.content), /\[RT_PROTOCOL_INVALID\]/)

    // (d) method.adjustments 支持字符串与 { what, owner?, role?, lens? } 混排，并能在追加 deviations 时无损保留
    const adjBundle = join(ws, 'drt_proto_adj')
    mkdirSync(adjBundle, { recursive: true })
    writeFileSync(join(adjBundle, 'question.md'), '- 研究类型: exploratory_map\n')
    const mixedAdjustments = [
      '定价只认官网公告',
      { what: '补充官网报价对比', owner: 'scout', role: 'scout', lens: 'quant' },
    ]
    const adjApproved = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-adj-v1'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_adj',
        status: 'approved',
        approval_basis: 'card',
        method: { ...BASE_PROTOCOL_ARGS.method, adjustments: mixedAdjustments },
        decision_note: '2026-12-28 HITL1 批准',
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(adjApproved.isError, false, JSON.stringify(adjApproved.content))
    const adjDoc = JSON.parse(readFileSync(join(adjBundle, 'protocol.json'), 'utf8')) as ProtocolDoc
    assert.deepEqual(adjDoc.method.adjustments, mixedAdjustments)
    const adjDev = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-proto-adj-dev'),
      name: 'protocol_commit',
      arguments: {
        ...BASE_PROTOCOL_ARGS,
        bundle: 'drt_proto_adj',
        status: 'approved',
        approval_basis: 'card',
        method: { ...BASE_PROTOCOL_ARGS.method, adjustments: mixedAdjustments },
        deviations: [{ dimension: 'source_scope.recency', from: '12m', to: '24m', why: '官网缺近一年披露', authority: 'lead' }],
      },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(adjDev.isError, false, JSON.stringify(adjDev.content))
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('repair_delivered_receipt：Lead 窄工具走同一修复核（只修 present.path）；非 Lead 被拒', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-rt-repair-'))
  const bundle = join(ws, 'drt_demo')
  mkdirSync(join(bundle, 'final'), { recursive: true })
  writeFileSync(join(bundle, 'final', 'v1.md'), '# Final v1\n')
  writeFileSync(join(bundle, 'delivered.json'), JSON.stringify({
    version: 1,
    slug: 'drt_demo',
    acceptedAt: '2026-12-10T16:40:00+08:00',
    gate: { status: 'PASS', exit: 0 },
    present: { path: 'drt_demo/final/report-v1.html', version: 1 },
    final: { version: 1 },
  }, null, 2))
  const observed = new Map<string, FakeObservedSession>([
    ['lead-repair-1', { header: { id: 'lead-repair-1', agentPreset: 'lead', delegationDepth: 0, cwd: ws }, events: [] }],
  ])
  const ctx = await mountToolsHarness(observed)
  try {
    const lead = await makeAgent(ctx, 'lead-repair-1', ws, 'lead')
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-repair-receipt'),
      name: 'repair_delivered_receipt',
      arguments: { bundle: 'drt_demo' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(res.isError, false, JSON.stringify(res.content))
    assert.match(readFileSync(join(bundle, 'delivered.json'), 'utf8'), /"path": "drt_demo\/final\/v1\.md"/)

    const again = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-repair-receipt-again'),
      name: 'repair_delivered_receipt',
      arguments: { bundle: 'drt_demo' },
      agent: lead,
      signal: new AbortController().signal,
    })
    assert.equal(again.isError, false, `已经是合法回执时是 already-valid（不是错误）：${JSON.stringify(again.content)}`)

    const analyst = await makeAgent(ctx, 'analyst-repair-1', ws, 'analyst')
    const denied = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-repair-receipt-denied'),
      name: 'repair_delivered_receipt',
      arguments: { bundle: 'drt_demo' },
      agent: analyst,
      signal: new AbortController().signal,
    })
    assert.equal(denied.isError, true, 'analyst 不得调用 Lead 窄修工具')
    assert.match(JSON.stringify(denied.content), /UNAUTHORIZED_PRESET/)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})
