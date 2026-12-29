// cognitive-tools.spec.ts — Wave E3 三支确定性认知工具 + PASS 前派生视图守卫与 HTML 伴随 present 回归（keyless）。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { executeModelToolFixture } from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply as researchToolsApply, type ResearchToolsMode } from '../../../packages/deep-research-pack/src/research-tools.ts'
import { RESEARCH_CONTROL_WRITE_TOOLS, RESEARCH_WRITE_TOOLS } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { validateDerivedViewWriteGuard, validatePresentGuard } from '../../../packages/deep-research-pack/src/guards/policy.ts'

async function mountMode(mode: ResearchToolsMode) {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await mountAgentLoopTestHarness(ctx)
  researchToolsApply(ctx, { mode })
  return ctx
}

async function makeAgent(ctx: Context, id: string, cwd: string, agentPreset: string): Promise<Agent> {
  const handle = await ctx.agents.create({
    sessionId: SessionId(id),
    meta: { cwd, agentPreset },
  })
  return handle.agent
}

function callTool(ctx: Context, agent: Agent, name: string, args: Record<string, unknown>, tag: string) {
  return executeModelToolFixture(ctx, {
    callId: ToolCallId(`cog-${name}-${tag}`),
    name,
    arguments: args,
    agent,
    signal: new AbortController().signal,
  })
}

function makeGuardIo() {
  return {
    existsSync: (p: string) => existsSync(p),
    readTextSync: (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : null),
    sha256Sync: (p: string) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null),
  }
}

function readProp(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
}

function readStringList(value: unknown, key: string): string[] {
  const raw = readProp(value, key)
  return Array.isArray(raw) ? raw.map(String) : []
}

test('research_calc：5 类确定性计算、99–101% 偏离告警、#46 排名计数与除零拒收', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-cog-calc-'))
  const ctx = await mountMode('analyst')
  try {
    const analyst = await makeAgent(ctx, 'a-calc', ws, 'analyst')

    // ratio: 1/17.8 实算纠偏 table-tennis 误算 1/7–1/10
    const ratio = await callTool(ctx, analyst, 'research_calc', { op: 'ratio', numerator: 1, denominator: 17.8 }, 'r1')
    assert.equal(ratio.isError, false, JSON.stringify(ratio.content))
    assert.match(JSON.stringify(ratio.content), /5\.62%/)

    // 除零拒绝
    const divZero = await callTool(ctx, analyst, 'research_calc', { op: 'ratio', numerator: 5, denominator: 0 }, 'r0')
    assert.equal(divZero.isError, true)
    assert.match(JSON.stringify(divZero.content), /\[CALC_DIV_ZERO\]/)

    // share_sum: 百分比之和 105.3% 触发告警
    const shareBad = await callTool(ctx, analyst, 'research_calc', {
      op: 'share_sum',
      values_are_percent: true,
      items: [{ label: 'A', value: 60 }, { label: 'B', value: 45.3 }],
    }, 's1')
    assert.equal(shareBad.isError, false)
    assert.match(JSON.stringify(shareBad.content), /105\.3%.*\[99%, 101%\]/)

    // rank_threshold: Amy Wang #46 必须计入 <= 50
    const ranks = await callTool(ctx, analyst, 'research_calc', {
      op: 'rank_threshold',
      threshold: 50,
      comparator: '<=',
      items: [
        { label: 'Player A', rank: 12 },
        { label: 'Amy Wang', rank: 46 },
        { label: 'Player C', rank: 51 },
      ],
    }, 'rk1')
    assert.equal(ranks.isError, false)
    assert.match(JSON.stringify(ranks.content), /2\/3/)

    // date_delta
    const delta = await callTool(ctx, analyst, 'research_calc', { op: 'date_delta', from: '2026-01-01', to: '2026-01-31' }, 'd1')
    assert.equal(delta.isError, false)
    assert.match(JSON.stringify(delta.content), /30 天/)

    // text_stats
    const stats = await callTool(ctx, analyst, 'research_calc', { op: 'text_stats', text: '结论 hello\n第二行' }, 't1')
    assert.equal(stats.isError, false)
    assert.match(JSON.stringify(stats.content), /CJK=5/)

    // analyst 模式不注册 render_report_html 或 bundle_preflight
    const noHtml = await callTool(ctx, analyst, 'render_report_html', {}, 'no-html')
    assert.equal(noHtml.isError, true)
    const noPf = await callTool(ctx, analyst, 'bundle_preflight', {}, 'no-pf')
    assert.equal(noPf.isError, true)

    // Wave E6a: render_report_html 必须在 RESEARCH_WRITE_TOOLS / RESEARCH_CONTROL_WRITE_TOOLS 中
    assert.equal(RESEARCH_WRITE_TOOLS.has('render_report_html'), true)
    assert.equal(RESEARCH_CONTROL_WRITE_TOOLS.has('render_report_html'), true)

    // Wave E6a: values_are_percent + 显式 expected_total 须按 expected_total 告警（不忽略）
    const shareCustomExpected = await callTool(ctx, analyst, 'research_calc', {
      op: 'share_sum',
      values_are_percent: true,
      expected_total: 80,
      items: [{ label: 'A', value: 50 }, { label: 'B', value: 50 }],
    }, 's-exp')
    assert.equal(shareCustomExpected.isError, false)
    assert.match(JSON.stringify(shareCustomExpected.content), /100%.*80%/)

    // Wave E6a: 负零归一化（-0 → 0）与溢出拒收
    const negZero = await callTool(ctx, analyst, 'research_calc', { op: 'ratio', numerator: -0.000000001, denominator: 1000 }, 'nz')
    assert.equal(negZero.isError, false)
    const nzMeta: unknown = negZero.value
    assert.equal(Object.is(typeof nzMeta === 'object' && nzMeta !== null ? Reflect.get(nzMeta, 'ratio') : undefined, -0), false)
    const overflow = await callTool(ctx, analyst, 'research_calc', { op: 'ratio', numerator: 1e308, denominator: 1e-10 }, 'ovf')
    assert.equal(overflow.isError, true)
    assert.match(JSON.stringify(overflow.content), /\[CALC_OVERFLOW\]/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle_preflight：引用数字失锚、缺口卡误引、僵尸过去日期 TODO、已抓文档重复待办与覆盖矩阵', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-cog-pf-'))
  const ctx = await mountMode('critic')
  try {
    const bundle = join(ws, 'drt_pf')
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    mkdirSync(join(bundle, 'final'), { recursive: true })
    writeFileSync(join(bundle, 'topics.md'), [
      '# Topics',
      '## T1: 核心',
      '- scope_role: primary',
      '- lenses: [official, quant]',
      '- must_answer:',
      '  - 规模如何？',
    ].join('\n'))
    writeFileSync(join(bundle, 'evidence', 'usatt-990.md'), [
      '---',
      'source_url: https://example.org/990',
      'retrieved_at: 2026-12-01',
      'quality: A',
      'found_by: analyst',
      'supports: [T1]',
      'source_tier: primary',
      'publisher: example.org',
      'lens: official',
      '---',
      '',
      '# USATT 990 Filing',
      '',
      '## 原文摘录',
      '> Annual grant totaled 2097 thousand USD over five years.',
      '',
      '## 解读',
      '五年累计金额。',
    ].join('\n'))
    writeFileSync(join(bundle, 'evidence', 't1-gap.md'), [
      '---',
      'source_url: none',
      'retrieved_at: 2026-12-01',
      'quality: D',
      'found_by: analyst',
      'supports: [T1]',
      'source_tier: primary',
      'publisher: none',
      'lens: official',
      '---',
      '',
      '# 缺口卡：无数据',
      '',
      '本卡不承载任何结论（显式缺口记录）。',
      '',
      '## 已尝试检索与缺口说明',
      '未取得。',
    ].join('\n'))
    writeFileSync(join(bundle, 'final.md'), [
      '# Report',
      '',
      '拨款额为 3218 万美元 [来源: evidence/usatt-990.md]。',
      '核心结论成立 [来源: evidence/t1-gap.md]。',
      '',
      '## 下一版优先项',
      '- 等 2024-06-01 补充拿到 usatt-990 申报表。',
    ].join('\n'))

    const critic = await makeAgent(ctx, 'c-pf', ws, 'critic')
    const res = await callTool(ctx, critic, 'bundle_preflight', { bundle: 'drt_pf' }, 'pf1')
    assert.equal(res.isError, false, JSON.stringify(res.content))
    const rawMeta: unknown = res.value
    assert.equal(readProp(rawMeta, 'status'), 'ISSUES')
    const matrixSummary = readProp(rawMeta, 'matrixSummary')
    const validCards = readProp(matrixSummary, 'validCards')
    const gapCards = readProp(matrixSummary, 'gapCards')
    const uncovered = readProp(matrixSummary, 'uncoveredCells')
    const warnings = readStringList(rawMeta, 'warnings')
    assert.equal(validCards, 1)
    assert.equal(gapCards, 1)
    assert.deepEqual(uncovered, ['T1×quant'])
    assert.ok(warnings.some(w => w.includes('3218')), '应告警所引证据卡未出现的数字 3218')
    assert.ok(warnings.some(w => w.includes('缺口卡')), '应告警肯定句引用缺口卡')
    assert.ok(warnings.some(w => w.includes('2024-06-01')), '应告警过期日期 TODO')
    assert.ok(warnings.some(w => w.includes('usatt-990')), '应告警已入盘文档的僵尸 TODO')

    // Wave E6a: 英文 [source: evidence/...] 数字失锚 + 未知 supports topic + 孤立 readable.md + 损坏 topics.md
    writeFileSync(join(bundle, 'evidence', 'bad-topic.md'), [
      '---',
      'source_url: https://example.org/bad-topic',
      'retrieved_at: 2026-12-01',
      'quality: B',
      'found_by: analyst',
      'supports: [T9]',
      'source_tier: secondary',
      'publisher: example.org',
      'lens: official',
      '---',
      '',
      '# Bad Topic Card',
      '',
      '## 原文摘录',
      '> Actual revenue was 100 USD.',
      '',
      '## 解读',
      '测试。',
    ].join('\n'))
    writeFileSync(join(bundle, 'findings.md'), [
      '# Findings',
      '',
      '## F1: 测试发现',
      '- 支撑证据: evidence/bad-topic.md',
      '- lenses: [official]',
      '- lens_gaps: [quant]',
      '- gap: supported',
    ].join('\n'))
    writeFileSync(join(bundle, 'final.md'), 'Revenue hit 9876 million USD [source: evidence/usatt-990.md].\n')
    const pfEn = await callTool(ctx, critic, 'bundle_preflight', { bundle: 'drt_pf' }, 'pf-en')
    assert.equal(pfEn.isError, false)
    const pfEnMeta: unknown = pfEn.value
    const pfEnWarnings = readStringList(pfEnMeta, 'warnings')
    const pfEnErrors = readStringList(pfEnMeta, 'errors')
    assert.ok(pfEnWarnings.some(w => w.includes('9876')), '英文 [source: ...] 引用句应检测失锚数字 9876')
    assert.ok(pfEnErrors.some(e => e.includes('T9')), 'findings.md 应报未知 supports topic T9')

    // 孤立 final/readable.md（无 final.md）+ 损坏 topics.md（重复 T1）
    rmSync(join(bundle, 'final.md'))
    writeFileSync(join(bundle, 'final', 'readable.md'), '> no canonical header\n')
    writeFileSync(join(bundle, 'topics.md'), '# Topics\n## T1: A\n- scope_role: primary\n- lenses: [official]\n## T1: Dup\n- scope_role: primary\n- lenses: [official]\n')
    const pfOrphan = await callTool(ctx, critic, 'bundle_preflight', { bundle: 'drt_pf' }, 'pf-orphan')
    assert.equal(pfOrphan.isError, false)
    const pfOrphanMeta: unknown = pfOrphan.value
    const pfOrphanErrors = readStringList(pfOrphanMeta, 'errors')
    assert.ok(pfOrphanErrors.some(e => e.includes('缺少对应的 final.md')), '孤立 readable.md 必须报错')
    assert.ok(pfOrphanErrors.some(e => e.includes('重复 topic')), '损坏 topics.md 必须报错')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('render_report_html：PASS 前拒收、XSS 转义与零 JS、禁覆写、companion HTML 放行与单独 HTML 拒收', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-cog-html-'))
  const ctx = await mountMode('lead')
  try {
    const bundle = join(ws, 'drt_html')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    const canonical = '# Title <script>alert(1)</script>\n\n[click](javascript:alert(2)) **safe**\n'
    const readable = '# Brief\n\n> Canonical: final/v1.md — canonical prevails.\n\n## Summary\n\nClean takeaway.\n'
    writeFileSync(join(bundle, 'question.md'), '# Q\n- 研究类型: exploratory_map\n\n## Decisions\n')
    writeFileSync(join(bundle, 'final.md'), canonical)
    writeFileSync(join(bundle, 'final', 'v1.md'), canonical)
    writeFileSync(join(bundle, 'final', 'readable-v1.md'), readable)
    writeFileSync(join(bundle, 'review.md'), '# Review\nreadiness: FAIL\n')
    const lead = await makeAgent(ctx, 'lead-html', ws, 'lead')

    // 1. PASS/HITL2 前导出必须拒收
    const blocked = await callTool(ctx, lead, 'render_report_html', { bundle: 'drt_html', version: 1 }, 'pre')
    assert.equal(blocked.isError, true)
    assert.match(JSON.stringify(blocked.content), /\[RT_HTML_PREREQ_UNMET\]/)

    // 2. 写 PASS v3 + HITL2 + claims/verdicts 后导出静态 HTML
    const sha = createHash('sha256').update(Buffer.from(canonical, 'utf8')).digest('hex')
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    writeFileSync(join(bundle, 'evidence', 'e1.md'), '# e1\n')
    writeFileSync(join(bundle, 'review.md'), '# Review\nreadiness: PASS\n')
    writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
      version: 2,
      finalRef: 1,
      claims: [{ id: 'C1', text: 'safe', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
    }))
    writeFileSync(join(bundle, 'review', 'verdicts-r1.json'), JSON.stringify({
      version: 1,
      round: 1,
      batches: [{
        session: 'critic-1',
        preset: 'critic',
        depth: 1,
        raw: JSON.stringify([{ claim_id: 'C1', verdict: 'supported', quote: 'safe', reason: 'ok', rechecked_urls: [], source_tier_ok: true }]),
      }],
      verdicts: [{ batch: 0, claim_id: 'C1', verdict: 'supported', quote: 'safe', reason: 'ok', rechecked_urls: [], source_tier_ok: true }],
    }))
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-30T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      finalSha256: sha,
      finalRef: 1,
    }))
    writeFileSync(join(bundle, 'question.md'), '# Q\n- 研究类型: exploratory_map\n\n## Decisions\n- 2026-12-30 HITL2 v1 定稿\n')

    const ok = await callTool(ctx, lead, 'render_report_html', { bundle: 'drt_html', version: 1 }, 'ok')
    assert.equal(ok.isError, false, JSON.stringify(ok.content))
    const html = readFileSync(join(bundle, 'final', 'report-v1.html'), 'utf8')
    assert.equal(html.includes('<script>'), false, 'HTML 产物严禁包含 <script>')
    assert.equal(html.includes('javascript:'), false, 'HTML 产物严禁保留 javascript: 链接')
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
    assert.match(html, /<strong>safe<\/strong>/)
    assert.match(html, /<html lang="en">/, '英文主导报告应输出 lang="en"')

    // 3. 禁覆写已导出的 report-v1.html
    const dup = await callTool(ctx, lead, 'render_report_html', { bundle: 'drt_html', version: 1 }, 'dup')
    assert.equal(dup.isError, true)
    assert.match(JSON.stringify(dup.content), /\[RT_HTML_VERSION_EXISTS\]/)

    // 4. present 守卫：companion HTML 仅限 report-vN.html 且版本须匹配本次 final/vN.md；单独提交或置首位拒收
    const io = makeGuardIo()
    writeFileSync(join(bundle, 'final', 'scratch.html'), '<html></html>')
    writeFileSync(join(bundle, 'final', 'report-v2.html'), '<html></html>')
    assert.equal(validatePresentGuard({
      args: { files: ['drt_html/final/readable-v1.md', 'drt_html/final/v1.md', 'drt_html/final/report-v1.html'] },
      cwd: ws,
      workspaceRoot: ws,
      io,
    }), null)
    assert.match(validatePresentGuard({
      args: { files: ['drt_html/final/readable-v1.md', 'drt_html/final/v1.md', 'drt_html/final/scratch.html'] },
      cwd: ws,
      workspaceRoot: ws,
      io,
    }) ?? '', /交付副本必须在当前研究工作区内|不可单独 present|研究交付 present/)
    assert.match(validatePresentGuard({
      args: { files: ['drt_html/final/readable-v1.md', 'drt_html/final/v1.md', 'drt_html/final/report-v2.html'] },
      cwd: ws,
      workspaceRoot: ws,
      io,
    }) ?? '', /版本号 v2 未与本次 present/)
    assert.match(validatePresentGuard({
      args: { files: ['drt_html/final/report-v1.html'] },
      cwd: ws,
      workspaceRoot: ws,
      io,
    }) ?? '', /不可单独 present HTML/)
    assert.match(validatePresentGuard({
      args: { files: ['drt_html/final/report-v1.html', 'drt_html/final/readable-v1.md', 'drt_html/final/v1.md'] },
      cwd: ws,
      workspaceRoot: ws,
      io,
    }) ?? '', /置首位/)

    // 5. v3 PASS 哈希绑定新鲜度：未改 final.md 放行写 readable.md；改写 final.md 后阻断（stale PASS）
    assert.equal(validateDerivedViewWriteGuard('drt_html/final/readable.md', ws, ws, io), null)
    writeFileSync(join(bundle, 'final.md'), `${canonical}\n\ntampered after PASS\n`)
    assert.match(validateDerivedViewWriteGuard('drt_html/final/readable.md', ws, ws, io) ?? '', /失配/)

    // 6. quick_factual 豁免 PASS 前写 readable.md
    const quick = join(ws, 'drt_quick')
    mkdirSync(join(quick, 'final'), { recursive: true })
    writeFileSync(join(quick, 'question.md'), '# Q\n- 研究类型: quick_factual\n')
    assert.equal(validateDerivedViewWriteGuard('drt_quick/final/readable.md', ws, ws, io), null)

    // 7. Wave E6a: 损坏 brief-v2.json 必须抛 [RT_INVALID_BRIEF]，非法 UTF-8 final/v3.md 必须抛 [RT_INVALID_ENCODING]
    rmSync(join(bundle, 'final', 'report-v2.html'))
    const v2Content = '# English v2\n\nClean body.\n'
    const v2Sha = createHash('sha256').update(Buffer.from(v2Content, 'utf8')).digest('hex')
    writeFileSync(join(bundle, 'final', 'v2.md'), v2Content)
    writeFileSync(join(bundle, 'final', 'brief-v2.json'), '{not-valid-json')
    writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
      version: 2,
      finalRef: 2,
      claims: [{ id: 'C1', text: 'safe', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
    }))
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-30T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      finalSha256: v2Sha,
      finalRef: 2,
    }))
    writeFileSync(join(bundle, 'question.md'), '# Q\n- 研究类型: exploratory_map\n\n## Decisions\n- 2026-12-30 HITL2 v2 定稿\n')
    const badBrief = await callTool(ctx, lead, 'render_report_html', { bundle: 'drt_html', version: 2 }, 'bad-brief')
    assert.equal(badBrief.isError, true)
    assert.match(JSON.stringify(badBrief.content), /\[RT_INVALID_BRIEF\]/)

    writeFileSync(join(bundle, 'final', 'v3.md'), Buffer.from([0x23, 0x20, 0xff, 0xfe]))
    const badUtf8 = await callTool(ctx, lead, 'render_report_html', { bundle: 'drt_html', version: 3 }, 'bad-utf8')
    assert.equal(badUtf8.isError, true)
    assert.match(JSON.stringify(badUtf8.content), /\[RT_INVALID_ENCODING\]/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
