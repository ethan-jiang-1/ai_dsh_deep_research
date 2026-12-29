// guards-post-execute.spec.ts — Guards tools/post-execute 写后即时纠偏、inspectWrittenArtifact 与单源 schema 回归。
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles } from '../../../checks/lib/shared/roles.ts'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import SystemPrompt from '../../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolRuntime, { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import * as NativeToolExecutor from '../../../vendor/dsh/packages/core/tool-registry-native/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { inspectWrittenArtifact } from '../../../packages/deep-research-pack/src/guards/policy.ts'
import { planIndex } from '../../../packages/deep-research-pack/src/lib/plan/plan-core.ts'
import { validatePlanDocument } from '../../../packages/deep-research-pack/src/lib/plan/plan-validate.ts'
import { validateProtocol } from '../../../packages/deep-research-pack/src/lib/run/protocol-schema.ts'
import { validateReadableDocument } from '../../../packages/deep-research-pack/src/lib/run/readable-schema.ts'
import { parseTopicsReport } from '../../../packages/deep-research-pack/src/lib/run/topics-schema.ts'
import { validateVerdictsFile } from '../../../packages/deep-research-pack/src/lib/run/verdicts-schema.ts'
import { validateProtocol as gateValidateProtocol } from '../../../checks/lib/gates/protocol-core.ts'
import { parseTopicsReport as gateParseTopicsReport } from '../../../checks/lib/gates/findings-core.ts'
import { cleanupWorkspaces, createRuntimeHarness, makeWorkspace, VALID_EVIDENCE } from './guards-harness-helpers.ts'

afterAll(() => {
  cleanupWorkspaces()
})


test('guards ③：tools/post-execute 仅对写偏 artifact 追加 additionalContexts，不篡改 tool/result', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const scout = await makeAgent('a-scout', { preset: 'scout' })
    const analyst = await makeAgent('a-analyst', { preset: 'analyst' })

    // 1) 缺字段 evidence/*.md -> isError false, value 保留, additionalContexts 含精确缺失项
    const badEv = await runTool('write', {
      file_path: 'drt_demo/evidence/e1-bad.md',
      content: '---\nsource_url: https://example.com\n---\n\nJust prose.\n',
    }, scout)
    assert.equal(badEv.isError, false)
    assert.equal(typeof badEv.value === 'object' && badEv.value !== null ? Reflect.get(badEv.value, 'path') : undefined, 'drt_demo/evidence/e1-bad.md')
    assert.equal(badEv.additionalContexts?.length, 1)
    const badEvBlock: unknown = badEv.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof badEvBlock === 'object' && badEvBlock !== null && typeof Reflect.get(badEvBlock, 'text') === 'string' ? String(Reflect.get(badEvBlock, 'text')) : '', /\[guard:evidence-format\].*lens/)

    // 2) 合规 8 字段证据卡 -> 无 additionalContexts
    const goodEv = await runTool('write', {
      file_path: 'drt_demo/evidence/e2-good.md',
      content: VALID_EVIDENCE,
    }, scout)
    assert.equal(goodEv.isError, false)
    assert.equal(goodEv.additionalContexts, undefined)

    // 3) leads.md 状态词漂移 -> [guard:leads-format]
    const badLeads = await runTool('write', {
      file_path: 'drt_demo/leads.md',
      content: '## Lead 1\n- 状态: 建议深挖\n',
    }, scout)
    assert.equal(badLeads.additionalContexts?.length, 1)
    const badLeadsBlock: unknown = badLeads.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof badLeadsBlock === 'object' && badLeadsBlock !== null && typeof Reflect.get(badLeadsBlock, 'text') === 'string' ? String(Reflect.get(badLeadsBlock, 'text')) : '', /\[guard:leads-format\].*建议深挖/)

    // 4) edit findings.md shorthand -> [guard:findings-format]（M1.2c：findings.md 归属顶层 lead）
    const leadOwner = await makeAgent('a-lead-claims', { preset: 'lead' })
    const badFindings = await runTool('edit', {
      file_path: 'drt_demo/findings.md',
      old_string: 'old',
      new_string: '## F1: Claim\n- gap: supported\n- 支撑证据: e1\n',
    }, leadOwner)
    assert.equal(badFindings.isError, false)
    assert.equal(badFindings.additionalContexts?.length, 1)
    const badFindingsBlock: unknown = badFindings.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof badFindingsBlock === 'object' && badFindingsBlock !== null && typeof Reflect.get(badFindingsBlock, 'text') === 'string' ? String(Reflect.get(badFindingsBlock, 'text')) : '', /\[guard:findings-format\]/)

    // 5) malformed review/claims.json -> [guard:claims-schema]（BUG-855：claims.json 归属 lead）
    const badClaims = await runTool('write', {
      file_path: 'drt_demo/review/claims.json',
      content: '{not-valid-json',
    }, leadOwner)
    assert.equal(badClaims.additionalContexts?.length, 1)
    const badClaimsBlock: unknown = badClaims.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof badClaimsBlock === 'object' && badClaimsBlock !== null && typeof Reflect.get(badClaimsBlock, 'text') === 'string' ? String(Reflect.get(badClaimsBlock, 'text')) : '', /\[guard:claims-schema\]/)

    // 6) content/templates/ 写模板零误报；但祖先含 packages/docs 路径下的 drt_* bundle 仍触发写后修法
    const tmpl = await runTool('write', {
      file_path: 'content/templates/run/leads.md',
      content: '# template\n',
    }, analyst)
    assert.equal(tmpl.additionalContexts, undefined)

    const pkgAncestorEv = await runTool('write', {
      file_path: '/Users/alice/packages/my-work/drt_demo/evidence/e3-bad.md',
      content: '# incomplete\n',
    }, scout)
    assert.equal(pkgAncestorEv.additionalContexts?.length, 1, 'drt_* under /packages/ ancestor must still receive post-execute remediation')
    const pkgAncestorBlock: unknown = pkgAncestorEv.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof pkgAncestorBlock === 'object' && pkgAncestorBlock !== null && typeof Reflect.get(pkgAncestorBlock, 'text') === 'string' ? String(Reflect.get(pkgAncestorBlock, 'text')) : '', /\[guard:evidence-format\]/)
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-05：BUG-632——guards makeRemediationContext 构造 source: { kind: 'user' } 伪装真人消息，
// 污染 DSH 会话标题与 sessionListMetadata.lastPromptAt。
// 红配方：把 makeRemediationContext 的 source 改回 { kind: 'user' } → 本例红。
test('BUG-632 guards：post-execute 纠偏注入不得伪装 source.kind="user" 污染会话标题与 lastPromptAt', async () => {
  const { default: SessionStore } = await import('../../../vendor/dsh/packages/core/session-store/src/index.ts')
  const { AgentRegistry } = await import('../../../vendor/dsh/packages/core/agent/src/index.ts')
  const { default: SessionProjectionRegistry } = await import('../../../vendor/dsh/packages/session/session-projection/src/index.ts')
  const { default: SessionTitleService } = await import('../../../vendor/dsh/packages/session/session-title/src/index.ts')
  const { ApiSessionList } = await import('../../../vendor/dsh/packages/api/session-controller/src/list.ts')
  const { MemorySessionDataService } = await import('../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts')
  const { default: LlmRuntime } = await import('../../../vendor/dsh/packages/llm/llm/src/index.ts')
  await import('../../../vendor/dsh/packages/attachment/attachment/src/index.ts')

  const cwd = makeWorkspace()
  const ctx = new Context()
  try {
    await ctx.plugin(LlmRuntime).await()
    await ctx.plugin(MemorySessionDataService).await()
    await ctx.plugin(SessionStore).await()
    await ctx.plugin(AgentRegistry).await()
    await ctx.plugin(SessionProjectionRegistry).await()
    await ctx.plugin(SystemPrompt, {}).await()
    await ctx.plugin(ToolRuntime).await()
    await ctx.plugin({ name: NativeToolExecutor.name, inject: ['tools'], apply: NativeToolExecutor.apply }).await()
    await mountAgentLoopTestHarness(ctx)
    await ctx.plugin(SessionTitleService, { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 }).await()
    // 0.3.0: sessionListMetadata 投影由 session-query 拥有（0.2.2 由 ApiSessionList 注册），此处显式注册以观察 lastPromptAt。
    const { sessionListMetadataDefinition } = await import('../../../vendor/dsh/packages/session-query/session-query/src/list-metadata.ts')
    await ctx.sessionProjections.register(sessionListMetadataDefinition)
    ctx.provide('attachments', {
      imageLimits: { maxImageBytes: 1, maxImagesPerMessage: 1, maxMessageImageBytes: 1, maxImagePixels: 1, maxImageDimension: 1, mediaTypes: ['image/png'] },
    })
    await new ApiSessionList(ctx, 50).initialize()
    ctx.tools.register(defineTool({
      name: 'write',
      description: 'write',
      parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } },
      output: {
        schema: { type: 'object', additionalProperties: false, properties: { path: { type: 'string', required: true }, after: { type: 'string', required: true } } },
        render: (_a, v) => [{ type: 'text', text: v.path }],
      },
      async execute(args) { return { path: args.file_path, after: args.content } },
    }))
    apply(ctx)

    const handle = await ctx.agents.create({ sessionId: SessionId('s-bug632'), meta: { cwd, agentPreset: 'lead' } })
    const session = handle.agent.session
    session.append('turn/start', { turn: 1 })
    const res = await ctx.tools.execute({
      calls: [{
        type: 'tool-call',
        id: ToolCallId('c-632'),
        name: 'write',
        arguments: JSON.stringify({ file_path: 'drt_demo/leads.md', content: 'bad leads format' }),
      }],
      agent: handle.agent,
      signal: new AbortController().signal,
    })
    assert.ok((res.additionalContexts?.length ?? 0) > 0, 'leads.md 结构错误应产出纠偏 context')
    for (const msg of res.additionalContexts ?? []) {
      assert.notEqual(msg.source.kind, 'user', 'guards 纠偏消息不得冒充 source.kind="user"')
      session.append('user/message', msg, { surfaceOp: 'append' })
    }
    await new Promise(r => setTimeout(r, 25))
    assert.equal(ctx.sessionTitle.get(session)?.title, undefined, '纠偏消息不得触发 fallback 标题生成')
    assert.equal(ctx.sessionProjections.getProjections(session, ['sessionListMetadata']).values.sessionListMetadata?.lastPromptAt, null, '纠偏消息不得污染 lastPromptAt')
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-13：BUG-774——tools/post-execute 仅放行 write/edit 并读取单数 args.file_path，
// 导致 apply_patch 写出缺八字段 evidence / 坏 leads / 多文件补丁时静默跳过写后自愈；
// 红配方：恢复 `if (exec.name !== 'write' && exec.name !== 'edit') return downstream` → 下面 additionalContexts 为空变红。
test('BUG-774 guards：tools/post-execute 支持 apply_patch（含多文件与 Move to）并在缺契约字段时注入 additionalContexts，跳过 Delete File', async () => {
  const cwd = makeWorkspace()
  mkdirSync(join(cwd, 'drt_demo', 'evidence'), { recursive: true })
  writeFileSync(join(cwd, 'drt_demo', 'evidence', 'e2.md'), '# incomplete evidence\n')
  writeFileSync(join(cwd, 'drt_demo', 'review.md'), '# Review\n')
  writeFileSync(join(cwd, 'drt_demo', 'leads.md'), '# Leads\n- 状态: 建议深挖\n')

  const h = await createRuntimeHarness(cwd)
  try {
    const scout = await h.makeAgent('a-774-scout', { preset: 'scout' })
    const res = await h.runTool('apply_patch', {
      input: [
        '*** Begin Patch',
        ' *** Update File: drt_demo/notes.md',
        '@@',
        '-a',
        '+b',
        '*** Add File: drt_demo/evidence/e2.md',
        '+# incomplete',
        '*** Update File: drt_demo/old-leads.md',
        '*** Move to: drt_demo/leads.md',
        '@@',
        '-x',
        '+y',
        '*** Delete File: drt_demo/evidence/deleted-missing.md',
        '*** End Patch',
      ].join('\n'),
    }, scout)
    assert.equal(res.isError, false)
    const texts = (res.additionalContexts ?? []).map((m) => {
      const b: unknown = m.content?.[0]
      return typeof b === 'object' && b !== null && typeof Reflect.get(b, 'text') === 'string' ? String(Reflect.get(b, 'text')) : ''
    })
    assert.ok(texts.some(t => /\[guard:evidence-format\]/.test(t)), 'apply_patch 写出坏 evidence 卡必须注入 guard:evidence-format')
    assert.ok(texts.some(t => /\[guard:leads-format\]/.test(t)), 'apply_patch Move to 写出坏 leads.md 必须注入 guard:leads-format')
  } finally {
    await h.ctx.fiber.dispose()
  }
})


test('V7 M11 + M1.2d guards/policy inspectWrittenArtifact：protocol/readiness/verdicts/readable/topics/plan 单源写后即时纠偏与模板豁免', () => {
  const validProtocolObj = {
    schema: 1,
    version: 1,
    status: 'draft',
    created: '2026-12-26T00:00:00Z',
    approved_at: null,
    approval_basis: null,
    method: {
      id: '方案比较',
      kind: 'preset',
      library_name: null,
      library_fields_sha256: null,
      fields: { source: '官方文档', verify: '交叉核验', report: '对比表', limit: '不作投资建议' },
      adjustments: [],
    },
    source_scope: { families: ['official'], domains: [], exclude_domains: [], recency: null, language: ['zh'], authority: 'primary' },
    effort: { band: 'standard', band_v: 1, nodes_max: 12, cells_max: 8, waves_max: 6, allowed_depths: ['L1', 'L2'] },
    output: { shape: 'full_report', sections: ['结论'], length: null, format: 'md', audience: '研发团队' },
    gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'on' },
    deviations: [],
  }
  assert.match(inspectWrittenArtifact('drt_demo/protocol.json', '{not json') ?? '', /\[guard:protocol-schema\]/)
  assert.match(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify({ status: 'approved' })) ?? '', /\[guard:protocol-schema\]/)
  // M1.2d：简写残缺 draft 现在被单源 validateProtocol 捕获；合法完整 protocol 放行
  assert.match(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify({ schema: 1, version: 1, status: 'draft' })) ?? '', /\[guard:protocol-schema\]/)
  assert.equal(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify(validProtocolObj)), null)
  // warning（超过 band cap 声明）不触发红项纠偏
  const warnProtocol = { ...validProtocolObj, effort: { ...validProtocolObj.effort, nodes_max: 16 } }
  assert.equal(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify(warnProtocol)), null)

  // readiness.json
  assert.match(inspectWrittenArtifact('drt_demo/review/readiness.json', JSON.stringify({ version: 1, readiness: 'PASS' })) ?? '', /\[guard:readiness-schema\]/)
  assert.equal(inspectWrittenArtifact('drt_demo/review/readiness.json', JSON.stringify({
    version: 2,
    readiness: 'PASS',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  })), null)

  // verdicts-r1.json：轮次失配 / 非 critic / raw↔verdicts 篡改必纠；合法单轮放行
  const rawItem = { claim_id: 'C1', verdict: 'supported', quote: '原文', reason: '一致', rechecked_urls: ['https://a.example/1'], source_tier_ok: true }
  const goodVerdicts = {
    version: 1,
    round: 1,
    batches: [{ session: 'kid-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
    verdicts: [{ ...rawItem, batch: 0 }],
  }
  assert.equal(inspectWrittenArtifact('drt_demo/review/verdicts-r1.json', JSON.stringify(goodVerdicts)), null)
  assert.match(inspectWrittenArtifact('drt_demo/review/verdicts-r2.json', JSON.stringify(goodVerdicts)) ?? '', /\[guard:verdicts-schema\].*轮次/)
  assert.match(
    inspectWrittenArtifact('drt_demo/review/verdicts-r1.json', JSON.stringify({
      ...goodVerdicts,
      batches: [{ ...goodVerdicts.batches[0], preset: 'lead' }],
    })) ?? '',
    /\[guard:verdicts-schema\].*critic/,
  )
  assert.match(
    inspectWrittenArtifact('drt_demo/review/verdicts-r1.json', JSON.stringify({
      ...goodVerdicts,
      verdicts: [{ ...rawItem, verdict: 'unsupported', batch: 0 }],
    })) ?? '',
    /\[guard:verdicts-schema\].*raw 原文不一致/,
  )

  // readable.md vs readable-v2.md：区分 canonical 指针 + 六节 + 禁 [来源:]
  const makeReadable = (canon: string, extra = '') => [
    '# 读者版',
    `> 对应 canonical: ${canon}；以 canonical 为准。`,
    '## 结论', '要点',
    '## 为什么', '原因',
    '## 这对你意味着什么', '影响',
    '## 什么会改变这个结论', '条件',
    '## 目前不能判断', '未知',
    '## 依据与延伸', `延伸${extra}`,
  ].join('\n')
  assert.equal(inspectWrittenArtifact('drt_demo/final/readable.md', makeReadable('final.md')), null)
  assert.equal(inspectWrittenArtifact('drt_demo/final/readable-v2.md', makeReadable('final/v2.md')), null)
  assert.match(inspectWrittenArtifact('drt_demo/final/readable-v2.md', makeReadable('final.md')) ?? '', /\[guard:readable-format\].*final\/v2\.md/)
  assert.match(inspectWrittenArtifact('drt_demo/final/readable.md', makeReadable('final.md', ' [来源: evidence/e1.md]')) ?? '', /\[guard:readable-format\]/)

  // topics.md：合法放行；环/缺 scope_role/非法 lens 必纠
  const goodTopics = [
    '# Topics',
    '## T1 核心能力',
    '- scope_role: primary',
    '- lenses: [official, quant]',
    '- must_answer: Q1, Q2',
    '- depends_on: 无',
  ].join('\n')
  assert.equal(inspectWrittenArtifact('drt_demo/topics.md', goodTopics), null)
  const cyclicTopics = [
    '## T1 A',
    '- scope_role: primary',
    '- must_answer: Q1, Q2',
    '- depends_on: T2',
    '## T2 B',
    '- scope_role: comparison',
    '- must_answer: Q1, Q2',
    '- depends_on: T1',
  ].join('\n')
  assert.match(inspectWrittenArtifact('drt_demo/topics.md', cyclicTopics) ?? '', /\[guard:topics-format\].*成环/)

  // plan.md：初写 task_id: — 合法放行；环/非法 kind/缺 ## 剩余工作必纠
  const goodPlan = [
    '# Plan',
    '- 图版本：v1',
    '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| W1.1 | — | active | broad-scan | 找官方来源 | scout | — | leads.md | ≥5 条线索 | — | L1 | — |',
    '',
    '## 剩余工作',
    '| node | state |',
    '|---|---|',
    '| W1.1 | 待派发 |',
  ].join('\n')
  assert.equal(inspectWrittenArtifact('drt_demo/plan.md', goodPlan), null, '初写 plan.md 带 task_id: — 必须合法放行')
  const badPlan = goodPlan.replace('broad-scan', 'invalid-kind').replace('## 剩余工作', '## 其他')
  assert.match(inspectWrittenArtifact('drt_demo/plan.md', badPlan) ?? '', /\[guard:plan-format\]/)

  // 模板目录豁免负控：content/templates/run/* 不触发写后纠偏
  assert.equal(inspectWrittenArtifact('content/templates/run/protocol.json', '{broken'), null)
  assert.equal(inspectWrittenArtifact('content/templates/run/topics.md', 'bad'), null)
  assert.equal(inspectWrittenArtifact('content/templates/run/plan.md', 'bad'), null)
})


// 负例留证 2026-12-22：BUG-1011 — apply_patch 部分失败时忽略 skipped op 写后提示且不清零熔断。
test('BUG-1011 guards：post-execute 忽略 apply_patch skipped op 提示且不把部分失败当成功清零', async () => {
  const cwd = makeWorkspace()
  mkdirSync(join(cwd, 'drt_demo', 'evidence'), { recursive: true })
  writeFileSync(join(cwd, 'drt_demo', 'evidence', 'skipped-bad.md'), '# incomplete evidence\n')
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx)
    ctx.tools.register(defineTool({
      name: 'apply_patch',
      description: 'apply patch partial',
      parameters: { input: { type: 'string', required: true } },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: () => [{ type: 'text', text: 'partial' }],
      },
      async execute() {
        return {
          phase: 'commit',
          cancelled: false,
          affectedPaths: ['drt_demo/notes.md'],
          operations: [
            { kind: 'update', path: 'drt_demo/notes.md', status: 'failed' },
            { kind: 'update', path: 'drt_demo/evidence/skipped-bad.md', status: 'skipped' },
          ],
        }
      },
    }))
    ctx.tools.register(defineTool({
      name: 'fail_tool',
      description: 'fail',
      parameters: {},
      output: { schema: { type: 'string' }, render: () => [{ type: 'text', text: 'fail' }] },
      async execute() { throw new Error('boom') },
    }))
    apply(ctx)
    await mountAgentLoopTestHarness(ctx)
    const handle = await ctx.agents.create({
      sessionId: SessionId('s-1011'),
      meta: { cwd, isSeeded: false, agentPreset: 'scout' },
    })
    const agent = handle.agent
    for (let i = 0; i < 7; i += 1) {
      await ctx.tools.execute({
        calls: [{ type: 'tool-call', id: ToolCallId(`f-${i}`), name: 'fail_tool', arguments: '{}' }],
        agent,
        signal: new AbortController().signal,
      })
    }
    const batch = await ctx.tools.execute({
      calls: [{
        type: 'tool-call',
        id: ToolCallId('ap-1011'),
        name: 'apply_patch',
        arguments: JSON.stringify({
          input: '*** Begin Patch\n*** Update File: drt_demo/notes.md\n@@\n-a\n+b\n*** Update File: drt_demo/evidence/skipped-bad.md\n@@\n-x\n+y\n*** End Patch',
        }),
      }],
      agent,
      signal: new AbortController().signal,
    })
    const res = batch.results[0]!.result
    assert.equal(res.isError, false, String(res.error?.message))
    const texts = (batch.additionalContexts ?? []).map((m) => {
      const b: unknown = m.content?.[0]
      return typeof b === 'object' && b !== null && typeof Reflect.get(b, 'text') === 'string' ? String(Reflect.get(b, 'text')) : ''
    })
    assert.equal(texts.some(t => t.includes('evidence-format')), false, 'skipped op 不得发出写后纠偏提示')
    // 部分失败不得清零 7 次连败计数：再失败 1 次即到 8，下一次触发熔断
    await ctx.tools.execute({
      calls: [{ type: 'tool-call', id: ToolCallId('f-8'), name: 'fail_tool', arguments: '{}' }],
      agent,
      signal: new AbortController().signal,
    })
    const blockedBatch = await ctx.tools.execute({
      calls: [{ type: 'tool-call', id: ToolCallId('f-9'), name: 'fail_tool', arguments: '{}' }],
      agent,
      signal: new AbortController().signal,
    })
    const blocked = blockedBatch.results[0]!.result
    assert.equal(blocked.isError, true)
    assert.match(blocked.error?.message ?? '', /\[guard:failure-streak\]/, '部分失败不得清零连败计数')
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-23：BUG-1109 — ToolFailureStreakTracker 需无条件 restoreAtLeast，防 abort/guard 恢复清零及并发双倍叠加；写后检视覆盖 str_replace_editor/multiedit。
test('BUG-1109 guards/policy & index：ToolFailureStreakTracker 支持 restoreAtLeast，写后检视含 str_replace_editor', async () => {
  const { ToolFailureStreakTracker } = await import('../../../packages/deep-research-pack/src/guards/policy.ts')
  const tracker = new ToolFailureStreakTracker()
  const agent = {}
  tracker.recordFailure(agent, new Error('e1'))
  tracker.recordFailure(agent, new Error('e2'))
  tracker.recordFailure(agent, new Error('e3'))
  tracker.recordSuccess(agent)
  assert.equal(tracker.countOf(agent), 0)
  // 模拟并发下已有 1 次新失败，恢复到 prior=3 必须取 max(1, 3)=3，而非叠加成 4
  tracker.recordFailure(agent, new Error('new-e1'))
  Reflect.apply(Reflect.get(tracker, 'restoreAtLeast') ?? (() => {}), tracker, [agent, 3])
  assert.equal(tracker.countOf(agent), 3, 'BUG-1109：restoreAtLeast 必须取 max(current, prior)=3 且不受 abort/guard 错误类型拦截')

  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const analyst = await makeAgent('a-1109', { preset: 'analyst' })
    for (const toolName of ['str_replace_editor', 'multiedit'] as const) {
      ctx.tools.register(defineTool({
        name: toolName,
        description: toolName,
        parameters: {
          file_path: { type: 'string', required: true },
          content: { type: 'string' },
          edits: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: true,
            },
          },
        },
        output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
        async execute() { return 'ok' },
      }))
      const badRel = `drt_demo/evidence/bad-${toolName}.md`
      mkdirSync(join(cwd, 'drt_demo/evidence'), { recursive: true })
      writeFileSync(join(cwd, badRel), '# incomplete card\n')
      const toolArgs = toolName === 'multiedit'
        ? { file_path: badRel, edits: [{ file_path: badRel, old_string: '', new_string: '# incomplete card\n' }] }
        : { file_path: badRel, content: '# incomplete card\n' }
      const res = await runTool(toolName, toolArgs, analyst)
      const note = (res.additionalContexts ?? [])
        .flatMap(item => item.content)
        .map(block => (block.type === 'text' ? block.text : ''))
        .join('\n')
      assert.match(note, /\[guard:evidence-format\]/, `BUG-1109：${toolName} 写畸形证据卡必须触发 post-execute 检视`)
    }
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-26：M1.2d — 5 类工件运行期 inspectWrittenArtifact 与 src/lib/* 纯核、checks/lib/gates/* 离线门禁同源一致。
test('M1.2d 五类工件单源校验核：运行期与离线纯核同源一致', () => {
  // 1) protocol.json：纯核与离线门禁为同一函数引用，且对同一非法样本同判 red
  assert.equal(gateValidateProtocol, validateProtocol, 'protocol-core 必须直接复用 protocol-schema#validateProtocol')
  const badProtocol = {
    schema: 1,
    version: 1,
    status: 'draft',
    created: '2026-12-26T00:00:00Z',
    approved_at: null,
    approval_basis: null,
    method: { id: '事实核查', kind: 'builtin', library_name: null, library_fields_sha256: null, goal: 'g', stop: 's', adjustments: [] },
    source_scope: { families: ['official'], prefer: [], exclude: [], recency: null, language: ['zh'], authority: 'open' },
    effort: { band: 'bogus_band', band_v: 1, topics_max: 2, must_answer_max: 2, waves_max: 1, nodes_max: 2, allowed_depths: ['L0'] },
    output: { shape: '完整报告', sections: ['结论'], length: { min: 100, max: 500, unit: 'words' }, format: 'md', audience: '工程' },
    gates: { hitl1: 'required', hitl2: 'required', review: 'required' },
    deviations: [],
  }
  const protoIssues = validateProtocol(badProtocol, null)
  assert.ok(protoIssues.some(i => i.level === 'red'), '纯核必须检出非法 band')
  assert.match(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify(badProtocol), '/ws') ?? '', /\[guard:protocol-schema\]/)

  // 2) review/verdicts-r<N>.json：纯核与运行期同判轮次不匹配
  const badVerdicts = JSON.stringify({ version: 1, round: 2, batches: [{ session: 's1', preset: 'critic', depth: 1, raw: '[]' }], verdicts: [] })
  assert.ok(validateVerdictsFile(badVerdicts, 1).length > 0)
  assert.match(inspectWrittenArtifact('drt_demo/review/verdicts-r1.json', badVerdicts, '/ws') ?? '', /\[guard:verdicts-schema\]/)

  // 3) final/readable-vN.md：纯核与运行期同判缺六节/缺 canonical 头
  const badReadable = '# 摘要\n含 [来源: evidence/e1.md]\n'
  assert.ok(validateReadableDocument(badReadable, { rel: 'final/readable-v1.md', expectedCanonical: 'final/v1.md' }).problems.length > 0)
  assert.match(inspectWrittenArtifact('drt_demo/final/readable-v1.md', badReadable, '/ws') ?? '', /\[guard:readable-format\]/)

  // 4) topics.md：findings-core 直接复用 parseTopicsReport，运行期同判非法 scope_role / 环
  assert.equal(gateParseTopicsReport, parseTopicsReport, 'findings-core 必须直接复用 topics-schema#parseTopicsReport')
  const badTopics = '# Topics\n\n## T1: A\n- scope_role: invalid_role\n- lenses: academic\n- depends_on: T1\n- must_answer: Q1\n'
  assert.ok(parseTopicsReport(badTopics).issues.length > 0)
  assert.match(inspectWrittenArtifact('drt_demo/topics.md', badTopics, '/ws') ?? '', /\[guard:topics-format\]/)

  // 5) plan.md：plan-core + plan-validate 纯核与运行期同判缺图版本/成环，且初写 task_id: — 放行
  const validPlan = [
    '# 执行计划',
    '图版本：v1',
    '',
    '## 节点',
    '| id | kind | owner_role | question | output | acceptance | deps | parent | depth | budget | task_id | lifecycle |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| W0.1 | broad-scan | scout | 确认范围 | leads.md | 覆盖三类源 | — | — | L0 | 5 | — | active |',
    '',
    '## 剩余工作',
    '| node | state |',
    '|---|---|',
    '| W0.1 | 待派发 |',
  ].join('\n')
  assert.equal(planIndex(validPlan).nodes.length, 1, 'plan-core 必须解码合法节点表')
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
  assert.deepEqual(validatePlanDocument(validPlan, { roles: new Set(presetRoles(repoRoot)) }).issues, [])
  assert.equal(inspectWrittenArtifact('drt_demo/plan.md', validPlan, '/ws'), null)
  const cyclicPlan = validPlan.replace('| — | — | L0 |', '| W0.1 | — | L0 |')
  assert.ok(validatePlanDocument(cyclicPlan).issues.length > 0)
  assert.match(inspectWrittenArtifact('drt_demo/plan.md', cyclicPlan, '/ws') ?? '', /\[guard:plan-format\]/)
})
