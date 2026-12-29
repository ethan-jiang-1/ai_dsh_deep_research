// index-commit-tools.spec.ts — Wave 3.2 三支控制索引窄工具（claims_submit / findings_commit_index /
// leads_commit_index）契约与正负控回归（keyless，真 dsh-tool-testkit + 既有 validator）。
//
// 负例留证 2026-12-28（红配方 → 对应断言红）：
//   - 删 claims_submit 的 final 原句对照 → 编造句 claim 通过（RT_CLAIMS_NOT_IN_FINAL 负控红）；
//   - 删 claims_submit 的 schema/critical/evidence/topic 校验 → 对应 4 项负控红；
//   - 删 findings_commit_index 的 gap/evidence/lens 校验 → 对应负控红；
//   - 删 leads_commit_index 的状态词/来源/owner 校验 → 对应负控红；
//   - config.mode 错配（lead 面注册 scout 工具或反之）→ 工具缺席负控红。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { SessionId, SessionSeq, type SessionEvent } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { createToolResultMessage, ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { executeModelToolFixture } from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply as researchToolsApply } from '../../../packages/deep-research-pack/src/research-tools.ts'
import { validateFindingsDocument, validateLeadsDocument } from '../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts'
import { parseClaims } from '../../../packages/deep-research-pack/src/lib/run/verdicts-schema.ts'
import { parseFindingsOf } from '../../../checks/lib/gates/findings-core.ts'

async function mountHarness(mode?: 'lead' | 'scout') {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await mountAgentLoopTestHarness(ctx)
  if (mode === undefined) researchToolsApply(ctx)
  // 生成的 .d.ts 待 `tsc -b` 刷新前仍标 1 参；Reflect.apply 让本测试先能进 tsconfig.tests 校验。
  else Reflect.apply(researchToolsApply, undefined, [ctx, { mode }])
  return ctx
}

async function makeAgent(
  ctx: Context,
  id: string,
  cwd: string,
  agentPreset: string,
  origin?: 'subagent',
): Promise<Agent> {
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

function call(
  ctx: Context,
  agent: Agent,
  name: string,
  args: Record<string, unknown>,
  tag: string,
) {
  return executeModelToolFixture(ctx, {
    callId: ToolCallId(`c-${name}-${tag}`),
    name,
    arguments: args,
    agent,
    signal: new AbortController().signal,
  })
}

function seedBundle(ws: string, slug = 'drt_demo'): string {
  const bundle = join(ws, slug)
  mkdirSync(join(bundle, 'review'), { recursive: true })
  mkdirSync(join(bundle, 'final'), { recursive: true })
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  writeFileSync(join(bundle, 'evidence', 'e1.md'), [
    '---',
    'source_url: https://example.com/1',
    'retrieved_at: 2026-12-28',
    'quality: A',
    'found_by: analyst',
    'supports: [T1]',
    'source_tier: primary',
    'publisher: example.com',
    'lens: official',
    '---',
    '',
    '# e1',
    '',
    '## 原文摘录',
    '> 核心结论一已由官网证实。',
    '',
    '## 解读',
    '官网一手原文证实。',
    '',
  ].join('\n'))
  writeFileSync(join(bundle, 'topics.md'), [
    '# Topics',
    '',
    '## T1: 核心问题',
    '- scope_role: primary',
    '- lenses: [official, quant]',
    '- must_answer:',
    '  - 第一个问题？',
    '  - 第二个问题？',
    '',
  ].join('\n'))
  writeFileSync(
    join(bundle, 'final', 'v1.md'),
    '# 报告\n\n核心结论一已由官网证实 [来源: evidence/e1.md]。\n\n核心结论二仍待验证。\n',
  )
  return bundle
}

test('claims_submit：Lead 正例原子落盘过 parseClaims；鉴权/伪原句/无 critical/坏 URL/缺证据/未知 topic 全拒写', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-claims-submit-'))
  const bundle = seedBundle(ws)
  const ctx = await mountHarness()
  try {
    const lead = await makeAgent(ctx, 'lead-claims', ws, 'lead')
    const critic = await makeAgent(ctx, 'critic-claims', ws, 'critic')
    const leadSub = await makeAgent(ctx, 'lead-sub-claims', ws, 'lead', 'subagent')
    const claimsPath = join(bundle, 'review', 'claims.json')
    const baseArgs = {
      bundle: 'drt_demo',
      finalRef: 1,
      claims: [{
        id: 'C1',
        text: '核心结论一已由官网证实 [来源: evidence/e1.md]',
        critical: true,
        topics: ['T1'],
        evidence: ['evidence/e1.md'],
        urls: ['https://example.com/1'],
      }],
    }

    // 鉴权负控：非 Lead 与 Lead subagent 拒收，盘面零文件
    for (const [label, badActor] of [['critic', critic], ['lead-sub', leadSub]] as const) {
      const denied = await call(ctx, badActor, 'claims_submit', baseArgs, `auth-${label}`)
      assert.equal(denied.isError, true, `${label} 必须拒收`)
      assert.match(JSON.stringify(denied.content), /\[RT_UNAUTHORIZED_PRESET\]/)
    }
    assert.equal(existsSync(claimsPath), false)

    // 写前负控：逐条指出同类既有 schema 规则，不落半成品
    const badCases: Array<[string, Record<string, unknown>, RegExp]> = [
      ['fake-text', {
        ...baseArgs,
        claims: [{ id: 'C1', text: '凭空编造的结论', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
      }, /\[RT_CLAIMS_NOT_IN_FINAL\]/],
      ['no-critical', {
        ...baseArgs,
        claims: [{ id: 'C1', text: '核心结论一已由官网证实', critical: false, evidence: ['evidence/e1.md'] }],
      }, /\[RT_CLAIMS_NO_CRITICAL\]/],
      ['bad-url', {
        ...baseArgs,
        claims: [{ id: 'C1', text: '核心结论一已由官网证实', critical: true, evidence: ['evidence/e1.md'], urls: ['not-a-url'] }],
      }, /\[RT_INVALID_CLAIMS\]/],
      ['missing-evidence', {
        ...baseArgs,
        claims: [{ id: 'C1', text: '核心结论一已由官网证实', critical: true, evidence: ['evidence/nope.md'] }],
      }, /\[RT_CLAIMS_EVIDENCE_MISSING\]/],
      ['empty-evidence', {
        ...baseArgs,
        claims: [{ id: 'C1', text: '核心结论一已由官网证实', critical: true, evidence: [] }],
      }, /\[RT_CLAIMS_EVIDENCE_MISSING\]/],
      ['non-card-evidence', {
        ...baseArgs,
        claims: [{ id: 'C1', text: '核心结论一已由官网证实', critical: true, evidence: ['topics.md'] }],
      }, /\[RT_CLAIMS_EVIDENCE_MISSING\]/],
      ['url-not-in-evidence', {
        ...baseArgs,
        claims: [{ id: 'C1', text: '核心结论一已由官网证实', critical: true, evidence: ['evidence/e1.md'], urls: ['https://example.com/fabricated'] }],
      }, /\[RT_CLAIMS_URL_NOT_IN_EVIDENCE\]/],
      ['unknown-topic', {
        ...baseArgs,
        claims: [{ id: 'C1', text: '核心结论一已由官网证实', critical: true, topics: ['T9'], evidence: ['evidence/e1.md'] }],
      }, /\[RT_CLAIMS_UNKNOWN_TOPIC\]/],
    ]
    for (const [label, args, pattern] of badCases) {
      const res = await call(ctx, lead, 'claims_submit', args, label)
      assert.equal(res.isError, true, `${label} 必须拒收`)
      assert.match(JSON.stringify(res.content), pattern, label)
      assert.equal(existsSync(claimsPath), false, `${label} 不得留下半成品文件`)
    }

    // 正例：引用标记被剥除后匹配 final 原句；落盘文件直接过 v2 严格 Schema
    const ok = await call(ctx, lead, 'claims_submit', baseArgs, 'ok')
    assert.equal(ok.isError, false, JSON.stringify(ok.content))
    assert.equal(existsSync(claimsPath), true)
    const written = readFileSync(claimsPath, 'utf8')
    const parsed = parseClaims(written)
    assert.deepEqual(parsed.problems, [])
    assert.notEqual(parsed.value, null)
    assert.equal(parsed.value?.claims.length, 1)
    assert.equal(parsed.value?.claims[0]?.critical, true)

    // 可重复提交（更新 claims 表）：replaced 语义 + 仍过 schema
    const again = await call(ctx, lead, 'claims_submit', {
      ...baseArgs,
      claims: [{ id: 'C1', text: '核心结论二仍待验证', critical: false, evidence: ['evidence/e1.md'] }],
      critical_exemption: '本表只登记可核对的结论，本版没有 must-answer 的关键结论，理由足够长。',
    }, 'again')
    assert.equal(again.isError, false, JSON.stringify(again.content))
    assert.match(JSON.stringify(again.content), /replaced/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('findings_commit_index：Lead 正例过既有 findings 校验；非 Lead / 假 gap 证据 / supported 无证据 / 未知 lens / 重复 F# 全拒写', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-findings-index-'))
  seedBundle(ws)
  const ctx = await mountHarness()
  try {
    const lead = await makeAgent(ctx, 'lead-findings', ws, 'lead')
    const critic = await makeAgent(ctx, 'critic-findings', ws, 'critic')
    const findingsPath = join(ws, 'drt_demo', 'findings.md')
    const baseEntry = {
      id: 'F1',
      title: '核心结论一成立',
      gap: 'supported',
      evidence: ['evidence/e1.md'],
      lenses: ['official'],
      lens_gaps: ['quant'],
      note: '官网原文 + 交叉验证',
    }
    const baseArgs = { bundle: 'drt_demo', findings: [baseEntry] }

    const denied = await call(ctx, critic, 'findings_commit_index', baseArgs, 'auth')
    assert.equal(denied.isError, true)
    assert.match(JSON.stringify(denied.content), /\[RT_UNAUTHORIZED_PRESET\]/)
    assert.equal(existsSync(findingsPath), false)

    const badCases: Array<[string, Record<string, unknown>, RegExp]> = [
      ['missing-evidence', { ...baseArgs, findings: [{ ...baseEntry, evidence: ['evidence/nope.md'] }] }, /\[RT_FINDINGS_EVIDENCE_MISSING\]/],
      ['supported-no-evidence', { ...baseArgs, findings: [{ ...baseEntry, evidence: [] }] }, /\[RT_FINDINGS_SUPPORTED_NO_EVIDENCE\]/],
      ['unknown-lens', { ...baseArgs, findings: [{ ...baseEntry, lenses: ['nonsense'] }] }, /\[RT_INVALID_LENS\]/],
      ['unknown-lens-gap', { ...baseArgs, findings: [{ ...baseEntry, lens_gaps: ['historical'] }] }, /\[RT_FINDINGS_UNKNOWN_LENS_GAP\]/],
      ['duplicate-id', { ...baseArgs, findings: [baseEntry, { ...baseEntry, title: '重复' }] }, /\[RT_INVALID_FINDINGS\]/],
      ['bad-id', { ...baseArgs, findings: [{ ...baseEntry, id: 'F0' }] }, /\[RT_INVALID_FINDINGS\]/],
    ]
    for (const [label, args, pattern] of badCases) {
      const res = await call(ctx, lead, 'findings_commit_index', args, label)
      assert.equal(res.isError, true, `${label} 必须拒收`)
      assert.match(JSON.stringify(res.content), pattern, label)
      assert.equal(existsSync(findingsPath), false, `${label} 不得留下半成品文件`)
    }

    const ok = await call(ctx, lead, 'findings_commit_index', {
      bundle: 'drt_demo',
      findings: [
        baseEntry,
        { id: 'F2', title: '核心结论二仍待验证', gap: 'needs_search', evidence: [], lenses: [] },
      ],
    }, 'ok')
    assert.equal(ok.isError, false, JSON.stringify(ok.content))
    const text = readFileSync(findingsPath, 'utf8')
    assert.deepEqual(validateFindingsDocument(text), [])
    assert.match(text, /- gap: supported/)
    assert.match(text, /- lens_gaps: quant/)
    assert.match(text, /- 备注: 官网原文 \+ 交叉验证/)
    const blocks = parseFindingsOf(text)
    assert.equal(blocks.length, 2)
    assert.deepEqual(blocks[0]?.evidence, ['evidence/e1.md'])
    assert.equal(blocks[1]?.gap, 'needs_search')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('leads_commit_index：scout 溯源/source_tier/file:///topic/覆盖记录保留 + Lead 拒收 / 未抓 URL / 未知 topic 全拒写；mode 互斥注册', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-leads-index-'))
  const bundle = seedBundle(ws)
  mkdirSync(join(bundle, 'sources'), { recursive: true })
  const localFile = join(bundle, 'sources', 'scout-note.txt')
  writeFileSync(localFile, 'Scout verified local report excerpt.\n')
  const outsideFile = join(ws, 'outside-note.txt')
  writeFileSync(outsideFile, 'Outside bundle note.\n')
  const scoutCtx = await mountHarness('scout')
  const leadCtx = await mountHarness()
  try {
    const scout = await makeAgent(scoutCtx, 'scout-leads', ws, 'scout')
    const scoutEvents: SessionEvent[] = [
      { type: 'tool/call', seq: SessionSeq(1), time: 1_000, data: { turn: 1, step: 1, callId: ToolCallId('sf-1'), name: 'web_fetch', arguments: JSON.stringify({ url: 'https://example.com/a' }) } },
      {
        type: 'tool/result',
        seq: SessionSeq(2),
        time: 1_001,
        surfaceOp: 'append',
        data: {
          turn: 1,
          step: 1,
          message: createToolResultMessage({
            callId: ToolCallId('sf-1'),
            isError: false,
            content: [{ type: 'text', text: 'Fetched https://example.com/a\n\nOfficial key metric disclosed.' }],
          }),
        },
      },
      { type: 'tool/call', seq: SessionSeq(3), time: 1_002, data: { turn: 1, step: 1, callId: ToolCallId('sr-1'), name: 'read', arguments: JSON.stringify({ file_path: 'drt_demo/sources/scout-note.txt' }) } },
      {
        type: 'tool/result',
        seq: SessionSeq(4),
        time: 1_003,
        surfaceOp: 'append',
        data: {
          turn: 1,
          step: 1,
          message: createToolResultMessage({
            callId: ToolCallId('sr-1'),
            isError: false,
            content: [{ type: 'text', text: 'Scout verified local report excerpt.' }],
          }),
        },
      },
    ]
    vi.spyOn(scout.session, 'readEvents').mockResolvedValue(scoutEvents)
    const lead = await makeAgent(leadCtx, 'lead-leads', ws, 'lead')
    const leadsPath = join(ws, 'drt_demo', 'leads.md')
    const digEntry = {
      direction: '方向甲值得深挖',
      status: '建议挖深',
      sources: [{ url: 'https://example.com/a', grade: 'A', source_tier: 'primary' }],
      retriever: '官方域',
      clue: '官方页直接披露了关键指标',
      owner: 'analyst',
      topic: 'T1',
    }
    const localDigEntry = {
      direction: '本地材料补充线索',
      status: '建议挖深',
      sources: [{ url: `FILE://${localFile}`, grade: 'B', source_tier: 'secondary' }],
      clue: '本地报告给出补充数据',
      owner: 'analyst',
      topic: 'T1',
    }
    const excludedEntry = {
      direction: '方向乙没有一手来源',
      status: '已排除',
      exclusion_reason: '只有二手转述',
      sources: [{ url: 'https://unfetched-excluded.example/post', grade: 'D' }],
    }
    const baseArgs = { bundle: 'drt_demo', leads: [digEntry, localDigEntry, excludedEntry] }

    // Lead 即使显式带 config.mode=lead 也拿不到 Scout 工具
    const wrongMode = await call(leadCtx, lead, 'leads_commit_index', baseArgs, 'mode')
    assert.equal(wrongMode.isError, true)
    assert.equal(existsSync(leadsPath), false)

    // Scout 也能调用但本测试的 leadCtx 没有该工具；在 scoutCtx 用 lead 身份必须拒收
    const wrongActor = await call(scoutCtx, lead, 'leads_commit_index', baseArgs, 'auth')
    assert.equal(wrongActor.isError, true)
    assert.match(JSON.stringify(wrongActor.content), /\[RT_UNAUTHORIZED_PRESET\]/)
    assert.equal(existsSync(leadsPath), false)

    const badCases: Array<[string, Record<string, unknown>, RegExp]> = [
      ['dig-no-sources', { ...baseArgs, leads: [{ ...digEntry, sources: [] }] }, /\[RT_INVALID_LEADS\]/],
      ['dig-no-clue', { ...baseArgs, leads: [{ ...digEntry, clue: '' }] }, /\[RT_INVALID_LEADS\]/],
      ['dig-no-owner', { ...baseArgs, leads: [{ ...digEntry, owner: '' }] }, /\[RT_INVALID_LEADS\]/],
      ['excluded-no-reason', { ...baseArgs, leads: [{ ...excludedEntry, exclusion_reason: '' }] }, /\[RT_INVALID_LEADS\]/],
      ['bad-url', { ...baseArgs, leads: [{ ...digEntry, sources: [{ url: 'not-a-url', grade: 'A' }] }] }, /\[RT_INVALID_LEADS\]/],
      ['unfetched-http', { ...baseArgs, leads: [{ ...digEntry, sources: [{ url: 'https://never-fetched.example/x', grade: 'A' }] }] }, /\[RT_UNFETCHED_SOURCE_URL\]/],
      ['outside-file', { ...baseArgs, leads: [{ ...digEntry, sources: [{ url: `file://${outsideFile}`, grade: 'B' }] }] }, /\[RT_INVALID_SOURCE_URL\]/],
      ['unknown-topic', { ...baseArgs, leads: [{ ...digEntry, topic: 'T99' }] }, /\[RT_LEADS_UNKNOWN_TOPIC\]/],
      ['newline-url', { ...baseArgs, leads: [{ ...digEntry, sources: [{ url: 'https://example.com/a\n## spoof', grade: 'A' }] }] }, /\[RT_INVALID_LEADS\]/],
      ['newline-topic', { ...baseArgs, leads: [{ ...digEntry, topic: 'T1\n- 状态: 已排除' }] }, /\[RT_INVALID_LEADS\]/],
    ]
    for (const [label, args, pattern] of badCases) {
      const res = await call(scoutCtx, scout, 'leads_commit_index', args, label)
      assert.equal(res.isError, true, `${label} 必须拒收`)
      assert.match(JSON.stringify(res.content), pattern, label)
      assert.equal(existsSync(leadsPath), false, `${label} 不得留下半成品文件`)
    }

    // 预写带 ## 覆盖记录（v1）及围栏内伪 ## 的旧 leads.md：省略 coverage_note 时必须完整保留
    const seededCoverage = '## 覆盖记录（v1）\n\n- 已查渠道：官方域、学术库\n```md\n## 围栏内示例标题\n```\n'
    writeFileSync(leadsPath, `# Leads\n\n${seededCoverage}`)
    const ok = await call(scoutCtx, scout, 'leads_commit_index', baseArgs, 'ok')
    assert.equal(ok.isError, false, JSON.stringify(ok.content))
    const text = readFileSync(leadsPath, 'utf8')
    assert.deepEqual(validateLeadsDocument(text), [])
    assert.match(text, /- 状态: 建议挖深/)
    assert.match(text, /https:\/\/example\.com\/a（A\/primary）/)
    assert.match(text, /（B\/secondary）/)
    assert.match(text, /- 建议 owner: analyst（对应 topic: T1）/)
    assert.match(text, /- 状态: 已排除（只有二手转述）/)
    assert.match(text, /## 覆盖记录（v1）\n\n- 已查渠道：官方域、学术库\n```md\n## 围栏内示例标题\n```/)

    // 显式传 coverage_note 时更新该尾节
    const updated = await call(scoutCtx, scout, 'leads_commit_index', { ...baseArgs, coverage_note: '- 第二轮补充：专利库' }, 'ok-cov')
    assert.equal(updated.isError, false, JSON.stringify(updated.content))
    assert.match(readFileSync(leadsPath, 'utf8'), /## 覆盖记录\n\n- 第二轮补充：专利库/)

    // mode 互斥：scout 面不注册 claims_submit / findings_commit_index
    for (const name of ['claims_submit', 'findings_commit_index']) {
      const res = await call(scoutCtx, scout, name, { bundle: 'drt_demo' }, `absent-${name}`)
      assert.equal(res.isError, true, `${name} 不应出现在 scout 面`)
    }
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('Wave E2 findings_commit_index：多行 note、extra_sections 保留/更新、自动计算与校验 lens_gaps', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-findings-e2-'))
  seedBundle(ws)
  const ctx = await mountHarness()
  try {
    const lead = await makeAgent(ctx, 'lead-f-e2', ws, 'lead')
    const findingsPath = join(ws, 'drt_demo', 'findings.md')

    // 1. 省略 lens_gaps → 自动按 topics(official, quant) − evidence(official) 计算为 [quant]
    const autoRes = await call(ctx, lead, 'findings_commit_index', {
      bundle: 'drt_demo',
      findings: [{
        id: 'F1',
        title: '自动算差集',
        gap: 'supported',
        evidence: ['evidence/e1.md'],
        lenses: ['official'],
        note: '第一行说明\n- 第二行明细',
      }],
      extra_sections: '## 视角覆盖\n\n- T1: official 已覆盖，quant 待补\n\n## 盲区处置\n\n- 暂未取得二源。',
    }, 'auto')
    assert.equal(autoRes.isError, false, JSON.stringify(autoRes.content))
    const text1 = readFileSync(findingsPath, 'utf8')
    assert.match(text1, /- lens_gaps: quant/)
    assert.match(text1, /- 备注:\n {2}第一行说明\n {2}- 第二行明细/)
    assert.match(text1, /## 视角覆盖/)
    assert.match(text1, /## 盲区处置/)
    assert.deepEqual(validateFindingsDocument(text1), [])

    // 2. 再次提交省略 extra_sections → 自动保留既有非 ## F<n>: 节
    const keepExtra = await call(ctx, lead, 'findings_commit_index', {
      bundle: 'drt_demo',
      findings: [{ id: 'F1', title: '保留尾节', gap: 'supported', evidence: ['evidence/e1.md'], lenses: ['official'] }],
    }, 'keep-extra')
    assert.equal(keepExtra.isError, false, JSON.stringify(keepExtra.content))
    assert.match(readFileSync(findingsPath, 'utf8'), /## 视角覆盖/)
    assert.match(readFileSync(findingsPath, 'utf8'), /## 盲区处置/)

    // 3. 负控：显式传错 lens_gaps → [RT_FINDINGS_LENS_GAPS_MISMATCH]
    const badGaps = await call(ctx, lead, 'findings_commit_index', {
      bundle: 'drt_demo',
      findings: [{
        id: 'F1',
        title: '差集错误',
        gap: 'supported',
        evidence: ['evidence/e1.md'],
        lenses: ['official'],
        lens_gaps: [],
      }],
    }, 'bad-gaps')
    assert.equal(badGaps.isError, true)
    assert.match(JSON.stringify(badGaps.content), /\[RT_FINDINGS_LENS_GAPS_MISMATCH\]/)

    // 4. 负控：note 内嵌 ## 标题 → 拒收
    const badNote = await call(ctx, lead, 'findings_commit_index', {
      bundle: 'drt_demo',
      findings: [{ id: 'F1', title: '坏备注', gap: 'needs_search', evidence: [], note: 'ok\n## 伪造节' }],
    }, 'bad-note')
    assert.equal(badNote.isError, true)
    assert.match(JSON.stringify(badNote.content), /\[RT_INVALID_FINDINGS\]/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('Wave E2 leads_commit_index：mode: merge 保留其他 Scout 方向与全部非方向节，并放行 research-worker', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-leads-e2-'))
  seedBundle(ws)
  const workerCtx = await mountHarness('scout')
  try {
    const leadsPath = join(ws, 'drt_demo', 'leads.md')
    writeFileSync(leadsPath, [
      '# Leads — drt_demo',
      '',
      '## 方向: 方向甲（Scout-1 已建）',
      '',
      '- 状态: 建议挖深',
      '- 支持来源: https://scout1.example/a（A/primary）',
      '- 关键线索: Scout-1 线索',
      '- 建议 owner: analyst（对应 topic: T1）',
      '',
      '## 检索策略',
      '',
      '- 先官方后学术。',
      '',
      '## 覆盖记录',
      '',
      '- 第一轮：Scout-1 已查官方。',
      '',
    ].join('\n'))

    const worker = await makeAgent(workerCtx, 'worker-leads', ws, 'research-worker')
    vi.spyOn(worker.session, 'readEvents').mockResolvedValue([
      {
        type: 'tool/call',
        seq: SessionSeq(1),
        time: 1_000,
        data: { turn: 1, step: 1, callId: ToolCallId('wf-1'), name: 'web_fetch', arguments: JSON.stringify({ url: 'https://worker.example/b' }) },
      },
      {
        type: 'tool/result',
        seq: SessionSeq(2),
        time: 1_001,
        surfaceOp: 'append',
        data: {
          turn: 1,
          step: 1,
          message: createToolResultMessage({
            callId: ToolCallId('wf-1'),
            isError: false,
            content: [{ type: 'text', text: 'Fetched https://worker.example/b\n\nWorker verified clue.' }],
          }),
        },
      },
    ])

    const merged = await call(workerCtx, worker, 'leads_commit_index', {
      bundle: 'drt_demo',
      mode: 'merge',
      leads: [{
        direction: '方向乙（Worker 新增）',
        status: '建议挖深',
        sources: [{ url: 'https://worker.example/b', grade: 'B', source_tier: 'secondary' }],
        clue: 'Worker 新线索',
        owner: 'analyst',
        topic: 'T1',
      }],
    }, 'merge-worker')
    assert.equal(merged.isError, false, JSON.stringify(merged.content))
    const text = readFileSync(leadsPath, 'utf8')
    assert.match(text, /## 方向: 方向甲（Scout-1 已建）/)
    assert.match(text, /https:\/\/scout1\.example\/a（A\/primary）/)
    assert.match(text, /## 方向: 方向乙（Worker 新增）/)
    assert.match(text, /## 检索策略/)
    assert.match(text, /## 覆盖记录/)
    assert.deepEqual(validateLeadsDocument(text), [])
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
