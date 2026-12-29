// core-decoupling.spec.ts — Phase 0 壳核分离白名单隔离与 HITL 细粒度分类契约（keyless）。
//
// 负例留证 2026-12-21（N1）：将 src/content/manual-filter.ts 的 shouldInjectManual 改回黑名单
//   （仅排除 method-editor）→ 下方「非研究 preset 零手册污染」用例立即对 'deals'/'standard' 报红；还原 → 绿。
// 负例留证 2026-12-21（N2）：去掉 src/guards/index.ts 的 isForeignPreset 短路与 src/index.ts 标题过滤
//   → 'deals' 会话 8 次工具失败后被深研熔断拦截、且 turn/end 被深研标题兜底改名报红；还原 → 绿。
// 负例留证 2026-12-22：BUG-872 / N15 / N22 —— 把 review-readiness.ts 的 BUG-872 矛盾 PASS 校验去掉、或把
//   selectPreferredFinalFiles 改回字典序排序 → 下方 ./domain 契约用例立即报红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import { SESSION_FORMAT_VERSION, SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { presetRoles, workerPresets } from '../../../checks/lib/shared/roles.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { manualTextForPreset, shouldInjectManual } from '../../../packages/deep-research-pack/src/content/manual-filter.ts'
import { apply as applyGuards } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { apply as applyHost } from '../../../packages/deep-research-pack/src/index.ts'
import { classifyHitlCard } from '../../../packages/deep-research-pack/src/hitl.ts'
import {
  BUILTIN_METHODS,
  createRunTracker,
  decodeClaimsAndVerdicts,
  evaluateRunHealth,
  extractExecutiveSummary,
  parseReadinessDeclaration,
  projectBundleProgress,
  selectPreferredFinalFiles,
  serializeResearchDefaults,
} from '../../../packages/deep-research-pack/src/domain.ts'
import { readArtifact } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { parseBriefDocument } from '../../../packages/deep-research-pack/src/lib/run/brief-schema.ts'
import { decodeDeliveredReceipt } from '../../../packages/deep-research-pack/src/lib/run/run-delivery.ts'
import { duplicateJsonKeyOf, parseStrictJson } from '../../../packages/deep-research-pack/src/lib/shared/json-strict.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

test('N1：manual-filter 严格白名单与按角色分层裁切——lead 全量、critic 去恢复/交互、其余角色与 worker 仅留共享核、外部零污染', () => {
  const manual = [
    '# 研究手册',
    '## 状态头、读序与恢复',
    'Lead 恢复',
    '## 交付与审查终局',
    '终局规则',
    '## 交付物三态',
    '三态',
    '## 证据文件契约',
    '八字段',
    '## 交互纪律',
    'HITL',
    '## 完成判据',
    'PASS',
    '',
  ].join('\n')
  const allRoles = presetRoles(ROOT)
  const allWorkers = workerPresets(ROOT)
  assert.ok(allRoles.length >= 5, '防空语料：盘上 preset 角色数异常')
  assert.ok(allWorkers.length >= 2, '防空语料：盘上 worker 数异常')

  for (const role of allRoles) {
    if (role === 'method-editor') {
      assert.equal(shouldInjectManual(role), false)
      assert.equal(manualTextForPreset(manual, role), '')
    } else if (role === 'lead') {
      assert.equal(shouldInjectManual(role), true)
      assert.equal(manualTextForPreset(manual, role), manual)
    } else if (role === 'critic') {
      assert.equal(shouldInjectManual(role), true)
      const text = manualTextForPreset(manual, role)
      assert.ok(text.includes('## 证据文件契约'))
      assert.ok(text.includes('## 交付与审查终局'))
      assert.ok(text.includes('## 完成判据'))
      assert.equal(text.includes('## 状态头、读序与恢复'), false)
      assert.equal(text.includes('## 交互纪律'), false)
    } else {
      assert.equal(shouldInjectManual(role), true, `研究角色 ${role} 应在白名单内`)
      const text = manualTextForPreset(manual, role)
      assert.ok(text.includes('## 证据文件契约'))
      assert.equal(text.includes('## 状态头、读序与恢复'), false)
      assert.equal(text.includes('## 交付与审查终局'), false)
      assert.equal(text.includes('## 交互纪律'), false)
      assert.equal(text.includes('## 完成判据'), false)
    }
  }
  for (const worker of allWorkers) {
    assert.equal(shouldInjectManual(worker), true, `worker ${worker} 应在白名单内`)
    const text = manualTextForPreset(manual, worker)
    assert.ok(text.includes('## 证据文件契约'))
    assert.equal(text.includes('## 交互纪律'), false)
    assert.equal(text.includes('## 完成判据'), false)
  }

  for (const foreign of ['deals', 'standard', 'chat', 'ptc', 'minimal', 'cordis', 'custom-plugin', '', '   ', null, undefined]) {
    assert.equal(shouldInjectManual(foreign), false, `非研究 preset (${String(foreign)}) 不得命中白名单`)
    assert.equal(manualTextForPreset(manual, foreign), '', `非研究 preset (${String(foreign)}) 必须返回空串`)
  }
})

test('N2：guards 研究作用域短路——deals 会话连败 9 次与调工具零拦截，lead 会话正常触发熔断', async () => {
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
    await mountAgentLoopTestHarness(ctx)
    const guardsFiber = ctx.plugin({ inject: ['tools'], apply: applyGuards })
    await guardsFiber.await()

    let failingCalls = 0
    ctx.tools.register(defineTool({
      name: 'deals_probe_fail',
      description: 'always fails to test failure streak isolation',
      parameters: {},
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async () => {
        failingCalls += 1
        throw new Error(`simulated failure ${failingCalls}`)
      },
    }))
    ctx.tools.register(defineTool({
      name: 'deals_probe_ok',
      description: 'succeeds when not blocked by circuit breaker',
      parameters: {},
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async () => 'ok',
    }))

    const makeAgent = async (id: string, agentPreset: string): Promise<Agent> => {
      const handle = await ctx.agents.create({
        sessionId: SessionId(id),
        meta: { cwd: ROOT, agentPreset, delegationDepth: 0 },
      })
      return handle.agent
    }

    const runTool = async (name: string, agent: Agent, tag: string) => {
      const batch = await ctx.tools.execute({
        signal: new AbortController().signal,
        calls: [{
          type: 'tool-call',
          id: ToolCallId(tag),
          name,
          arguments: '{}',
        }],
        agent,
      })
      const first = batch.results[0]
      assert.ok(first !== undefined)
      return first.result
    }

    const dealsAgent = await makeAgent('sess-deals-guard-1', 'deals')
    const leadAgent = await makeAgent('sess-lead-guard-1', 'lead')

    // 外部根 deals 派出的无 preset 子代理也必须被短路（不得被深研守卫误拦）
    const dealsPresetlessSub = (await ctx.agents.create({
      sessionId: SessionId('sess-deals-sub-1'),
      meta: { cwd: ROOT, origin: 'subagent', delegationDepth: 1 },
    })).agent
    ctx.provide('subagents' as never, {
      rootOf: (a: unknown) => (a === dealsPresetlessSub ? dealsAgent : a),
      namesOf: () => undefined,
    } as never)

    // deals 连败 9 次（超过 8 次熔断阈值）后仍可正常执行后续工具，零干扰
    for (let i = 0; i < 9; i += 1) {
      const res = await runTool('deals_probe_fail', dealsAgent, `deals-fail-${i}`)
      assert.equal(res.isError, true)
    }
    const dealsOk = await runTool('deals_probe_ok', dealsAgent, 'deals-ok-after-9')
    assert.equal(dealsOk.isError, false, 'deals 外部预设绝不得被深研 failureStreak 熔断拦截')

    // deals 派出的无 preset 子代理连败 9 次后也必须零拦截
    for (let i = 0; i < 9; i += 1) {
      const res = await runTool('deals_probe_fail', dealsPresetlessSub, `deals-sub-fail-${i}`)
      assert.equal(res.isError, true)
    }
    const dealsSubOk = await runTool('deals_probe_ok', dealsPresetlessSub, 'deals-sub-ok-after-9')
    assert.equal(dealsSubOk.isError, false, 'deals 外部根派出的无 preset 子代理不得被深研熔断拦截')

    // lead 连败 8 次后第 9 次必须被深研熔断拦截（正反对照）
    for (let i = 0; i < 8; i += 1) {
      const res = await runTool('deals_probe_fail', leadAgent, `lead-fail-${i}`)
      assert.equal(res.isError, true)
    }
    const leadBlocked = await runTool('deals_probe_ok', leadAgent, 'lead-blocked-after-8')
    assert.equal(leadBlocked.isError, true, 'lead 研究预设达到 8 次连败后应被深研熔断拦截')
    const leadErrInfo: unknown = typeof leadBlocked.error === 'object' && leadBlocked.error !== null
      ? Reflect.get(leadBlocked.error, 'info')
      : undefined
    assert.equal(typeof leadErrInfo === 'object' && leadErrInfo !== null ? Reflect.get(leadErrInfo, 'code') : undefined, 'TOOL_FAILURE_CIRCUIT_OPEN')

    await guardsFiber.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})

test('N2-title：Host 热会话 turn/end 标题兜底跳过 deals 等外部预设，对 lead 正常补写', async () => {
  const ctx = new Context()
  const renamed: Array<{ id: string; title: string }> = []
  try {
    const liveSessions = new Map<string, unknown>()
    ctx.provide('sessions', {
      get: (id: string) => liveSessions.get(id),
    })
    ctx.provide('sessionTitle', {
      get: () => undefined,
      rename: (session: { id: string }, title: string) => {
        renamed.push({ id: session.id, title })
      },
    })
    const hostFiber = ctx.plugin({ inject: [], apply: applyHost })
    await hostFiber.await()

    const makeSession = (id: string, agentPreset: string) => {
      const session = {
        id,
        header: {
          version: SESSION_FORMAT_VERSION,
          id: SessionId(id),
          createdAt: Date.now(),
          cwd: ROOT,
          agentPreset,
          isSeeded: false,
          delegationDepth: 0,
        },
        snapshotEvents: () => [{
          type: 'user/message',
          seq: 1,
          time: Date.now(),
          data: { source: { kind: 'user' }, content: [{ type: 'text', text: '测试会话标题' }] },
        }],
      }
      liveSessions.set(id, session)
      return session
    }

    const dealsSession = makeSession('sess-deals-title', 'deals')
    const leadSession = makeSession('sess-lead-title', 'lead')
    ctx.emit('session/event' as never, dealsSession as never, { type: 'turn/end', seq: 2, time: Date.now(), data: { turn: 1 } } as never)
    ctx.emit('session/event' as never, leadSession as never, { type: 'turn/end', seq: 2, time: Date.now(), data: { turn: 1 } } as never)
    await new Promise<void>((resolve) => { queueMicrotask(resolve) })
    await new Promise<void>(resolve => setImmediate(resolve))

    assert.equal(renamed.some(r => r.id === 'sess-deals-title'), false, '外部预设 deals 会话不得被深研标题兜底改名')
    assert.equal(renamed.some(r => r.id === 'sess-lead-title'), true, '研究预设 lead 无标题时应触发兜底命名')

    await hostFiber.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})

test('classifyHitlCard（./hitl 入口）：四态正负矩阵精确判型，未知/畸形一律返回 clarification', () => {
  // 结构化 ID 优先
  assert.equal(classifyHitlCard({ questions: [{ id: 'research_type', header: '类型', options: [] }] }), 'hitl1_intake')
  assert.equal(classifyHitlCard({ questions: [{ id: 'hitl1_plan', header: '计划确认', options: [] }] }), 'hitl1_plan')
  assert.equal(classifyHitlCard({ questions: [{ id: 'hitl2_delivery', header: '审阅', options: [] }] }), 'hitl2_delivery')
  // 直接传 SDK questions 数组
  assert.equal(classifyHitlCard([{ id: 'hitl1_plan', question: '确认计划' }]), 'hitl1_plan')
  assert.equal(classifyHitlCard([{ id: 'hitl2_delivery', question: '确认交付' }]), 'hitl2_delivery')

  // 中英锚定文案回落
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', question: '请选择研究类型' }] }), 'hitl1_intake')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', question: 'Pick research type' }] }), 'hitl1_intake')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', options: [{ label: '按计划开跑(Recommended)' }, { label: '修订计划' }] }] }), 'hitl1_plan')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', options: [{ label: 'Run as planned (Recommended)' }] }] }), 'hitl1_plan')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }] }), 'hitl2_delivery')
  assert.equal(classifyHitlCard({ questions: [{ id: 'q1', options: [{ label: 'Finalize and deliver as-is' }] }] }), 'hitl2_delivery')

  // 负例：开放歧义题与畸形输入绝不猜测成 hitl1/hitl2
  assert.equal(classifyHitlCard({ questions: [{ id: 'entity_disambig', question: '华东科技指哪家子公司？' }] }), 'clarification')
  assert.equal(classifyHitlCard({ questions: [] }), 'clarification')
  assert.equal(classifyHitlCard([]), 'clarification')
  assert.equal(classifyHitlCard(null), 'clarification')
  assert.equal(classifyHitlCard(undefined), 'clarification')
  assert.equal(classifyHitlCard('not-an-object'), 'clarification')
})

test('N15/N22/BUG-990：./domain 零影子导出契约（单文件类型闭包、readiness round/at & BUG-872、数值版本排序、真实摘要与进度投影）', () => {
  // 1. 公开 .d.ts 闭包仅含 domain.d.ts + domain-types.d.ts，零 @deepseek-ai/* / zod / yaml / host / internal 污染
  const domainDtsPath = join(ROOT, 'packages', 'deep-research-pack', 'lib', 'types', 'domain.d.ts')
  const domainTypesDtsPath = join(ROOT, 'packages', 'deep-research-pack', 'lib', 'types', 'domain-types.d.ts')
  // BUG-990：缺席 = 红（先跑 pnpm build）；不能 if (existsSync) 静默跳过这个唯一闭包断言。
  assert.ok(existsSync(domainDtsPath), 'domain.d.ts 缺席：先构建 pack（pnpm build）——闭包断言不得静默跳过')
  assert.ok(existsSync(domainTypesDtsPath), 'domain-types.d.ts 缺席：先构建 pack（pnpm build）——闭包断言不得静默跳过')
  const dts = readFileSync(domainDtsPath, 'utf8')
  const typesDts = readFileSync(domainTypesDtsPath, 'utf8')
  assert.equal(dts.includes('@deepseek-ai/'), false, 'domain.d.ts 绝不得泄露 @deepseek-ai/* 内部类型')
  assert.equal(typesDts.includes('@deepseek-ai/'), false, 'domain-types.d.ts 绝不得泄露 @deepseek-ai/* 内部类型')
  const domainImports = [...dts.matchAll(/^\s*(?:import|export)\s+.*?\bfrom\s+['"]([^'"]+)['"]/gm)].map(m => m[1])
  assert.deepEqual([...new Set(domainImports)], ['./domain-types.ts'], 'domain.d.ts 只能引用 ./domain-types.ts（双文件自包含闭包）')
  assert.equal(/^\s*import\s/m.test(typesDts), false, 'domain-types.d.ts 应保持零 import 自包含闭包')

  // 2. 内置方法真源（5 条完整）
  assert.equal(BUILTIN_METHODS.length, 5)
  assert.ok(BUILTIN_METHODS.some(m => m.id === 'quick_factual' && m.name === '事实核查'))
  assert.ok(BUILTIN_METHODS.some(m => m.id === 'comparison' && m.name === '方案比较'))

  // 3. readiness.json v2 保留 round / at 且严格执行 BUG-872
  const validPass = parseReadinessDeclaration(JSON.stringify({
    version: 2,
    readiness: 'PASS',
    conditional: false,
    round: 2,
    at: '2026-12-22T06:00:00Z',
    counts: { critical: 0, major: 0, minor: 1, unverified: 0, rechecked_urls: 3 },
  }))
  assert.equal(validPass.ok, true)
  if (validPass.ok) {
    assert.equal(validPass.value.round, 2)
    assert.equal(validPass.value.at, '2026-12-22T06:00:00Z')
  }
  const contradictory = parseReadinessDeclaration(JSON.stringify({
    version: 2,
    readiness: 'PASS',
    counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  }))
  assert.equal(contradictory.ok, false, 'BUG-872：PASS 带 critical>0 必须判非法')

  // 4. N22：数值版本排序（v10 > v2）且旧 readable-v1 不得覆盖新 final/v2
  const v10Pick = selectPreferredFinalFiles(['v2.md', 'v10.md', 'readable-v2.md'], true)
  assert.equal(v10Pick.latestFinalVersion, 10)
  assert.equal(v10Pick.preferred, 'final/v10.md', '旧 readable-v2 不得遮盖新版 final/v10')
  const sameVerPick = selectPreferredFinalFiles(['v2.md', 'readable-v2.md', 'v1.md'], true)
  assert.equal(sameVerPick.preferred, 'final/readable-v2.md', '同版读者版优先')

  // 5. 真摘要提取（跳过 # Final — drt_xxx 与「读者版 · 对应 canonical」元信息行）
  const summary = extractExecutiveSummary({
    readableText: '# Final — drt_demo\n\n> 方法: 事实核查\n\n## 结论\n\nNode.js 24 于 2025 年发布并在同年进入 Active LTS。\n',
  })
  assert.equal(summary.startsWith('# Final'), false)
  assert.ok(summary.includes('Node.js 24'))

  const readerMetaSkipped = extractExecutiveSummary({
    readableText: [
      '# Node.js 24 发布与 LTS 核查',
      '',
      '> 读者版 · 对应 canonical: final/v1.md · 以 canonical 为准。',
      '',
      'Node.js 24 于 2025 年 5 月发布，并于 2025 年 10 月进入 Active LTS，维护期至 2028 年 4 月。',
    ].join('\n'),
  })
  assert.equal(readerMetaSkipped.includes('对应 canonical'), false, '必须跳过读者版 canonical 元信息行')
  assert.ok(readerMetaSkipped.includes('2025 年 5 月'))

  // 6. research-defaults.json 序列化与进度投影
  const serialized = serializeResearchDefaults({ effort: 'quick', audience: 'executive' })
  assert.ok(serialized !== null && serialized.includes('"effort": "quick"') && serialized.includes('"audience": "executive"'))
  const progress = projectBundleProgress({
    slug: 'demo',
    runType: 'other',
    hasQuestion: true,
    hasPlanOrTopics: true,
    hasFindings: false,
    hasFinalDraft: false,
    hasReadable: false,
    hasReviewArtifact: false,
    evidenceCount: 4,
    gapCount: 1,
    reviewVerdict: 'absent',
  })
  assert.equal(progress.stage, 'evidence_mining')
})

test('BUG-988：extractExecutiveSummary 识别中文结论标题（行尾/空格/冒号），英文同形与 fallback 负控不变', () => {
  const preamble = '这是一段开头的背景介绍，它并不是结论，但会被当作摘要返回，因为正则没有匹配到中文标题。'
  const conclusion = 'Node.js 24 于 2025 年 5 月发布，并于同年 10 月进入 Active LTS，维护期至 2028 年 4 月。'
  const headings = ['一句话结论', '核心结论', '直接结论', '结论', '决策摘要', '执行摘要', '摘要', '概要', '直接回答', '答案', '关键结论', '总结']
  for (const heading of headings) {
    for (const suffix of ['', '：要点', ' 补充', ': key point']) {
      const summary = extractExecutiveSummary({
        finalText: `# 报告\n\n${preamble}\n\n## ${heading}${suffix}\n\n${conclusion}\n`,
      })
      assert.ok(summary.includes('Node.js 24'), `中文标题 ## ${heading}${suffix} 必须命中`)
      assert.equal(summary.includes('背景介绍'), false, `中文标题 ## ${heading}${suffix} 不得回退到前言`)
    }
  }

  // 英文标题同形回归（行尾/冒号/空格）
  for (const heading of ['Executive Summary', 'Summary', 'Conclusion', 'Key Takeaways', 'Direct Answer', 'Verdict']) {
    for (const suffix of ['', ':', ' 说明']) {
      const summary = extractExecutiveSummary({
        finalText: `# Report\n\n${preamble}\n\n## ${heading}${suffix}\n\n${conclusion}\n`,
      })
      assert.ok(summary.includes('Node.js 24'), `英文标题 ## ${heading}${suffix} 必须命中`)
    }
  }

  // 负控 1：无结论标题时仍走 fallback（正文提到「结论」不等于标题）
  const noHeading = extractExecutiveSummary({
    finalText: `# 报告\n\n${preamble}\n\n这段正文只是提到结论，但并不是标题。\n`,
  })
  assert.ok(noHeading.includes('背景介绍'), '无结论标题时必须仍走 fallback 前言段')

  // 负控 2：以结论开头的更长词不得被当成标题
  const lookalike = extractExecutiveSummary({
    finalText: `# 报告\n\n${preamble}\n\n## 结论性分析\n\n${conclusion}\n`,
  })
  assert.ok(lookalike.includes('背景介绍'), '## 结论性分析 不得被误认为结论标题')
})

test('BUG-989：extractExecutiveSummary 跳过中文元信息引用行（> 方法：… / > 状态：…），普通引用仍可当正文', () => {
  const body = 'Node.js 24 于 2025 年 5 月发布，并于同年 10 月进入 Active LTS，维护期至 2028 年 4 月。'
  const zh = extractExecutiveSummary({
    finalText: `# 报告\n\n> 方法：方案比较\n> 状态：已定稿\n\n${body}\n\n## 结论\n\n${body}\n`,
  })
  assert.equal(zh.includes('方法：方案比较'), false, '中文元信息行 > 方法：… 必须被跳过')
  assert.equal(zh.includes('已定稿'), false, '中文元信息行 > 状态：… 必须被跳过')
  assert.ok(zh.includes('Node.js 24'), '摘要必须来自正文/结论')

  const en = extractExecutiveSummary({
    finalText: `# Report\n\n> Method: comparison\n> Status: final\n\n${body}\n\n## Conclusion\n\n${body}\n`,
  })
  assert.equal(en.includes('Method: comparison'), false, '英文元信息行行为不变（必须跳过）')
  assert.ok(en.includes('Node.js 24'))

  // 负控：普通 blockquote 不是元信息，必须仍可作为摘要正文
  const quoted = extractExecutiveSummary({
    finalText: '# 报告\n\n> 这是一条普通的引用正文，应该作为摘要候选保留下来而不是被跳过。\n',
  })
  assert.ok(quoted.includes('普通的引用正文'), '普通 > 引用不得被当作元信息跳过')
})

// 负例留证 2026-12-22：BUG-992——selectPreferredFinalFiles 曾用 readable>=final，让没有同版
// 审计版的孤儿 readable-v3 盖过当前 final/v2（canonical finalTargetOf 以 latestFinalVersion 为锚、只认同版 reader）。
// 红配方：把 preferred/reader 的同版 `===` 判据退回 `>=` → 第一例变红（preferred 变 readable-v3）。
test('BUG-992：selectPreferredFinalFiles 以最新 final 版为锚——只取同版 reader，孤儿更高/更低 reader 不得盖过审计版', () => {
  const orphan = selectPreferredFinalFiles(['v2.md', 'readable-v3.md'], false)
  assert.equal(orphan.preferred, 'final/v2.md', '没有同版 v3 审计版时，首选必须是 latestFinalVersion 的 final/v2.md')
  assert.equal(orphan.audit, 'final/v2.md')
  assert.equal(orphan.reader, null, '孤儿 readable-v3 不是 latest final 同版 reader，不得被当成权威读者版')
  assert.equal(orphan.latestFinalVersion, 2)
  assert.equal(orphan.latestReaderVersion, 3)

  const older = selectPreferredFinalFiles(['v2.md', 'readable-v1.md'], false)
  assert.equal(older.preferred, 'final/v2.md', '低版 reader 同样不得盖过最新审计版')
  assert.equal(older.reader, null, '只认同版 reader：低版 readable-v1 也不是 v2 的权威读者版')

  const sameVersion = selectPreferredFinalFiles(['v10.md', 'readable-v10.md'], false)
  assert.equal(sameVersion.preferred, 'final/readable-v10.md', '同版读者版仍优先（数值版本 v10）')
  assert.equal(sameVersion.reader, 'final/readable-v10.md')

  // 无 final 的 legacy / unversioned 路径保持原行为
  assert.equal(selectPreferredFinalFiles(['readable-v3.md'], false).preferred, 'final/readable-v3.md')
  assert.equal(selectPreferredFinalFiles(['readable.md'], false).preferred, 'final/readable.md')
  assert.equal(selectPreferredFinalFiles([], true).preferred, 'final.md')
})

// 负例留证 2026-12-22：BUG-1036 — selectPreferredFinalFiles 丢弃合法同版 readable-v2 且选中孤儿 brief-v3。
test('BUG-1036 selectPreferredFinalFiles：含孤儿 readable-v3/brief-v3 时仍选中同版 readable-v2 且忽略孤儿 brief-v3', () => {
  const withOrphanReader = selectPreferredFinalFiles(['v2.md', 'readable-v2.md', 'readable-v3.md'], false)
  assert.equal(withOrphanReader.reader, 'final/readable-v2.md')
  assert.equal(withOrphanReader.preferred, 'final/readable-v2.md')
  const withOrphanBrief = selectPreferredFinalFiles(['v2.md', 'brief-v3.json'], false)
  assert.equal(withOrphanBrief.brief, null)
  const withSameBrief = selectPreferredFinalFiles(['v2.md', 'brief-v2.json', 'brief-v3.json'], false)
  assert.equal(withSameBrief.brief, 'final/brief-v2.json')
})

// 负例留证 2026-12-22：BUG-967——createRunTracker.health() 曾对每个 health 事件重折全部 events 数组
// （evaluateRunHealth(events) → O(n²)，8k 事件 ≈ 7.8s）；增量健康必须与一次性折叠逐前缀等价，
// 且 health() 查询本身不得再读取任何历史事件（Proxy 计数为零，无墙钟阈值）。
test('BUG-967：createRunTracker.health() 增量维护——与一次性折叠逐前缀等价，查询不重扫历史事件', () => {
  const BASE = 1_790_000_000_000
  const NOW = BASE + 10_000_000
  const makeStream = (count: number, seedValue: number): unknown[] => {
    let seed = seedValue
    const rand = (): number => {
      seed = (seed + 0x6D2B79F5) | 0
      let t = seed
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    let tick = 0
    const nextTime = (): number => {
      tick += 1 + Math.floor(rand() * 500)
      return BASE + tick
    }
    const events: unknown[] = []
    for (let i = 0; i < count; i += 1) {
      switch (Math.floor(rand() * 17)) {
        case 0:
          events.push({ type: 'turn/start', time: nextTime(), data: { turn: tick } })
          break
        case 1:
          events.push({ type: 'step/start', time: nextTime() })
          break
        case 2:
          events.push({ type: 'tool/call', time: nextTime(), data: { name: 'read_file', arguments: '{}', callId: `c-${i}` } })
          break
        case 3:
          events.push({ type: 'tool/result', time: nextTime(), data: { message: { content: [{ type: 'text', text: 'ok' }] } } })
          break
        case 4:
          events.push({ type: 'tool/result', time: nextTime(), data: { message: { content: [{ type: 'text', text: 'Error: boom' }] } } })
          break
        case 5:
          events.push({ type: 'tool/result', time: nextTime(), data: { isError: true, message: { content: [{ type: 'text', text: 'failed' }] } } })
          break
        case 6:
          events.push({ type: 'llm/retry', time: nextTime(), data: { failure: { message: 'TIMEOUT' } } })
          break
        case 7:
          events.push({ type: 'llm/retry', time: nextTime(), data: { failure: { code: 'E_RETRY' } } })
          break
        case 8:
          events.push({ type: 'turn/end', time: nextTime(), data: { reason: { type: 'interrupted' } } })
          break
        case 9:
          events.push({ type: 'turn/end', time: nextTime(), data: { reason: { type: 'completed' } } })
          break
        case 10:
          events.push({ type: 'turn/end', time: nextTime(), data: { reason: { error: 'provider failed' } } })
          break
        case 11:
          events.push({ type: 'user/message', time: nextTime(), data: { content: 'continue' } })
          break
        case 12:
          events.push({ type: 'deliverables/presented', time: nextTime() })
          break
        case 13:
          events.push({
            type: 'tool/result',
            time: nextTime(),
            data: { isError: true, error: { code: 'TOOL_FAILURE_CIRCUIT_OPEN', message: 'circuit open' }, message: { content: [{ type: 'text', text: 'circuit' }] } },
          })
          break
        case 14:
          events.push({ type: 'turn/end', time: nextTime(), data: { reason: { error: { code: 'PRESENT_PREREQ_UNMET', message: 'present prereq unmet' } } } })
          break
        case 15:
          events.push({ type: 'session/end-seed', time: nextTime() })
          break
        default:
          events.push({ type: 'assistant/message', time: nextTime(), data: { message: { content: [{ type: 'text', text: 'hello' }] } } })
          break
      }
    }
    return events
  }

  const mixed = makeStream(120, 0x967)
  const tracker = createRunTracker()
  const prefix: unknown[] = []
  for (const event of mixed) {
    prefix.push(event)
    tracker.push(event)
    assert.deepEqual(
      tracker.health(NOW),
      evaluateRunHealth(prefix, NOW),
      `前 ${prefix.length} 条事件：增量健康必须与一次性折叠完全一致`,
    )
  }

  // sdk-runner 的调用形态：每条事件后 health()。查询不得重读历史事件（旧实现每条事件全量重折 → O(n²)）。
  const large = makeStream(900, 0x9670)
  let reads = 0
  const wrapped = large.map(event => new Proxy(event as object, {
    get(target, property, receiver) {
      reads += 1
      const value: unknown = Reflect.get(target, property, receiver)
      return value
    },
  }))
  const incremental = createRunTracker()
  for (const event of wrapped) {
    incremental.push(event)
    incremental.health(NOW)
  }
  reads = 0
  const finalHealth = incremental.health(NOW)
  assert.equal(reads, 0, 'BUG-967：health() 不得在查询时重读历史事件，必须使用 push 时增量维护的状态')
  assert.deepEqual(finalHealth, evaluateRunHealth(large, NOW), '大事件流最终健康仍须与一次性折叠完全一致')
})
// 负例留证 2026-12-22：BUG-988 / BUG-989 — 退掉 CJK 词尾边界与 metadata 行遮罩 → 中文摘要标题/元信息行用例必红；
//   负例留证 2026-12-22：BUG-990 — 把 domain.d.ts 断言放回 if (existsSync) → 隐藏 d.ts 时门禁仍绿（poc-990-gate.sh 输出 FALSE GREEN）。

// 负例留证 2026-12-22：BUG-1003 — readArtifact / domain.decodeClaimsAndVerdicts / brief-schema 须拒绝重复 JSON 键（含 \uXXXX 转义键）。
test('BUG-1003 严格 JSON 解码：readArtifact / domain / brief-schema 拒绝重复键与转义重复键', async () => {
  assert.equal(duplicateJsonKeyOf('{"a":1,"\\u0061":2}'), 'a', 'json-strict 应识别 Unicode 转义重复键')
  assert.equal(parseStrictJson('\ufeff{"a":1}').ok, true, 'json-strict 应剥离前导 BOM')
  const dupDelivered = '{"version":1,"slug":"foo","acceptedAt":"2026-01-01","gate":{"status":"FAIL","status":"PASS"},"final":{"version":1}}'
  const art = await readArtifact({
    read: async () => ({ ok: true as const, value: { text: dupDelivered, bytes: dupDelivered.length } }),
  }, 'delivered.json', { decoder: decodeDeliveredReceipt })
  assert.equal(art.state, 'invalid', 'delivered.json 重复 status 键必须 invalid')

  const dupEscapedVerdict = decodeClaimsAndVerdicts({
    claimsText: '{"version":1,"claims":[{"id":"C1","text":"x","critical":true}]}',
    verdictsTexts: ['{"version":1,"round":1,"verdicts":[{"claim_id":"C1","verdict":"unsupported","\\u0076erdict":"supported"}]}'],
  })
  assert.equal(dupEscapedVerdict.verdictsState, 'invalid', 'verdicts.json 转义重复键必须 invalid')

  const dupBrief = parseBriefDocument('{"schemaVersion":1,"title":"A","title":"B","thesis":{"headline":"H","verdict":"V"},"kpis":[],"boundaries":{}}')
  assert.equal(dupBrief.ok, false, 'brief.json 重复键必须失败')

  // 正控：不同对象内的同名键仍合法
  const nestedOk = await readArtifact({
    read: async () => ({ ok: true as const, value: { text: '{"version":1,"slug":"foo","acceptedAt":"2026-01-01","gate":{"status":"PASS"},"present":{"version":1},"final":{"version":1}}', bytes: 120 } }),
  }, 'delivered.json', { decoder: decodeDeliveredReceipt })
  assert.equal(nestedOk.state, 'ok')
})

// 负例留证 2026-12-22：BUG-1040 — r1 合法 + r2 损坏时不得泄漏 r1 的 supported 计数；critical 非布尔须拒绝。
test('BUG-1040 decodeClaimsAndVerdicts：后续轮次损坏清零 stale supported，critical 须为严格布尔', () => {
  const mixed = decodeClaimsAndVerdicts({
    claimsText: '{"version":1,"claims":[{"id":"C1","text":"x","critical":true}]}',
    verdictsTexts: [
      '{"version":1,"round":1,"verdicts":[{"claim_id":"C1","verdict":"supported"}]}',
      '{bad json',
    ],
  })
  assert.equal(mixed.verdictsState, 'invalid')
  assert.equal(mixed.counts.supported, 0, 'r2 损坏时不得沿用 r1 supported:1')
  assert.equal(mixed.counts.unverified, 1, 'r2 损坏时 claim 须计为 unverified')

  const badCritical = decodeClaimsAndVerdicts({
    claimsText: '{"version":1,"claims":[{"id":"C1","text":"x","critical":"true"}]}',
    verdictsTexts: [],
  })
  assert.equal(badCritical.claimsState, 'invalid', 'critical: "true" 非布尔必须 invalid')
})
