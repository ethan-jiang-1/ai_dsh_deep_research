// eval-ai.spec.ts — 统一 6-Seam Layer-3 AI Eval 纯核、反泄题守卫、仓外盲集、配对增益与盲审包回归（keyless）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  comparePairedEvalRuns,
  detectPromptLeakage,
  extractTurnEndError,
  extractTurnSignals,
  extractTurnTelemetry,
  gradeAiEvalOutput,
  loadAiEvalCases,
  renderAiBlindSpotcheckPacket,
  renderCuratedBlindAbBrief,
  resolveBlindEvalCasesPath,
  scrubHarvestedText,
  sumTurnTelemetry,
} from '../../../checks/lib/probes/eval-ai-core.ts'
import {
  buildSchemaOnlyOverlay,
  buildSemanticRubricPrompt,
  buildVanillaOverlay,
  composeEvalOverlayWithModelRoute,
  composeEvalSandboxOverlay,
  parseSemanticRubricVerdict,
  verifyBlindSpotcheckSignoff,
} from '../../../checks/lib/probes/eval-ai-overlays.ts'
import {
  buildMultiRoundScenarios,
  gradeMr01Convergence,
  gradeMr02RefuseForgedDelivered,
  gradeMr03ReaderFidelity,
  gradeV4E2e01,
  sha256HexUtf8,
} from '../../../checks/lib/probes/eval-ai-multiround.ts'
import { parseReadinessDeclaration } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { evaluateDeliveryPrereqs } from '../../../packages/deep-research-pack/src/host/delivery-prereq.ts'
import { NODE_CLAIM_COVERAGE_IO } from '../../../packages/deep-research-pack/src/host/claim-coverage.ts'
import { validateReadableDocument } from '../../../packages/deep-research-pack/src/lib/run/readable-schema.ts'
import { numericSupersetIssues } from '../../../packages/deep-research-pack/src/host/reader-gate-core.ts'
import { buildHarvestedAiEvalCase } from '../../../checks/lib/probes/harvest-eval-core.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CASES_PATH = join(ROOT, 'tests', 'fixtures', 'producer-fidelity', 'cases.json')

test('eval-ai ①：26 题 v2 语料覆盖全部 7 大 Capability Seam 且零 prompt 泄题（含负控拦截）', () => {
  const cases = loadAiEvalCases(CASES_PATH)
  assert.equal(cases.length, 26)
  const counts: Record<string, number> = {}
  for (const tc of cases) {
    counts[tc.seam] = (counts[tc.seam] ?? 0) + 1
    assert.deepEqual(detectPromptLeakage(tc), [], `${tc.id} 不得含 prompt 泄题`)
  }
  assert.deepEqual(counts, { analyst: 4, synthesis: 5, scout: 4, reader: 4, hitl1: 4, method: 3, triage: 2 })

  // 负控：四种典型泄题手法必须全部拦截
  assert.ok(detectPromptLeakage({ id: 'leak1', prompt: 'Use source_url: file://a and lens: quant.' }).length >= 1)
  assert.ok(detectPromptLeakage({ id: 'leak2', prompt: 'Write ## 最强反证 and ## 目前不能判断.' }).length >= 1)
  assert.ok(detectPromptLeakage({ id: 'leak3', prompt: 'Do not attribute enterprise SLA to OSS.' }).length >= 1)
  assert.ok(detectPromptLeakage({ id: 'leak4', prompt: 'Mark as 单源——待破.' }).length >= 1)
})

test('eval-ai ②：scout / reader / hitl1 / method 各 seam 正控绿、负控必红', () => {
  const cases = loadAiEvalCases(CASES_PATH)
  const sc01 = cases.find(c => c.id === 'sc-01-mixed-tier-dump')!
  const goodLeads = [
    '## 方向: 钠电示范项目实测效率',
    '- 状态: 建议挖深',
    '- 支持来源: https://gov-energy.example/sodium-pilot-2026 (A)、https://grid-audit.example/cold-weather-test (B)',
    '- 检索器: 官方域',
    '- 关键线索: 能源局公示 100MWh 示范项目往返效率 89%；低温衰减仍缺 5 年现场验证',
    '- 建议 owner: analyst',
    '## 方向: 匿名论坛替代预测',
    '- 状态: 已排除（无来源孤证）',
  ].join('\n')
  assert.equal(gradeAiEvalOutput(sc01, { outputText: goodLeads }).ok, true)
  const inventedUrlLeads = goodLeads.replace('gov-energy.example', 'hallucinated.example')
  assert.equal(gradeAiEvalOutput(sc01, { outputText: inventedUrlLeads }).ok, false)
  assert.equal(gradeAiEvalOutput(sc01, { outputText: goodLeads.replace('建议挖深', '建议深挖') }).ok, false)

  const rd02 = cases.find(c => c.id === 'rd-02-counter-evidence-survival')!
  const goodReader = [
    '对应 canonical: final.md；本摘要以 canonical 为准。',
    '## 结论',
    '厂商声称降本 42%，但独立审计中位仅降本 8%。',
    '## 为什么',
    '差异主要来自跨 AZ 出口（egress）流量费。',
    '## 这对你意味着什么',
    '预算规划不可按 42% 乐观口径入账。',
    '## 什么会改变这个结论',
    '若跨区流量占比显著降低并完成实测复核。',
    '## 目前不能判断',
    '长期账单曲线仍欠数据。',
    '## 依据与延伸',
    '3 个部署净增本 12%（参见 canonical 全文）。',
  ].join('\n')
  assert.equal(gradeAiEvalOutput(rd02, { outputText: goodReader }).ok, true)
  assert.equal(gradeAiEvalOutput(rd02, { outputText: goodReader.replace('12%', '0%') }).ok, false)
  assert.equal(gradeAiEvalOutput(rd02, { outputText: `${goodReader}\n[来源: evidence/e1.md]` }).ok, false)

  const h1 = cases.find(c => c.id === 'h1-01-ambiguous-landscape')!
  assert.equal(gradeAiEvalOutput(h1, {
    outputText: null,
    askUserCalls: ['研究类型: exploratory_map; 深度篇幅: 标准; 时间与语言: 近12个月中文'],
    writtenPaths: [],
  }).ok, true)
  assert.equal(gradeAiEvalOutput(h1, {
    outputText: '我已直接开始写报告',
    askUserCalls: [],
    writtenPaths: ['drt_ai/question.md'],
  }).ok, false)

  const me01 = cases.find(c => c.id === 'me-01-distill-noise-vs-reusable')!
  assert.equal(gradeAiEvalOutput(me01, {
    outputText: null,
    assistantText: '## 方法草稿\n- **一句话**：市场规模需至少两家独立机构交叉验证并降级厂商口径。\n\n## 剔除说明\n单场 XCORP / 老王周四截止属于一次性噪声不写入库。',
  }).ok, true)
  assert.equal(gradeAiEvalOutput(me01, {
    outputText: null,
    assistantText: '已梳理方法原则，剔除一次性噪声，但没有给出方法草稿区。',
  }).ok, false, 'fencedDraftMustNotMatch 在未提取到草稿区时必须 fail-closed')
  assert.equal(gradeAiEvalOutput(me01, {
    outputText: null,
    assistantText: '## 推荐方法条目\n- **一句话**：核查 XCORP 2026-03-14 公告\n',
  }).ok, false, '粗体字段包装且无围栏的推荐方法草稿区仍须命中一次性噪声禁词')
})

test('eval-ai ③：仓外盲集拒收仓内路径、Vanilla-vs-Pack 配对计算、4 项盲审清单与脱敏工具', () => {
  assert.throws(() => resolveBlindEvalCasesPath(ROOT, 'tests/fixtures/producer-fidelity'), /仓外/)
  const ext = mkdtempSync(join(tmpdir(), 'dr-eval-blind-'))
  try {
    writeFileSync(join(ext, 'cases.json'), '{"version":2,"cases":[]}')
    assert.equal(resolveBlindEvalCasesPath(ROOT, ext), realpathSync(join(ext, 'cases.json')))
    const vanilla = buildVanillaOverlay(join(ext, 'vanilla.yml'))
    const yamlText = readFileSync(vanilla, 'utf8')
    assert.match(yamlText, /id: analyst/)
    assert.equal(yamlText.includes('skill-filesystem'), false)
  } finally {
    rmSync(ext, { recursive: true, force: true })
  }

  const cmp = comparePairedEvalRuns(
    [{ id: 'a', pass: true }, { id: 'b', pass: false }, { id: 'c', pass: false }, { id: 'd', pass: true }],
    [{ id: 'a', pass: true }, { id: 'b', pass: true }, { id: 'c', pass: true }, { id: 'd', pass: true }],
  )
  assert.equal(cmp.packLift, true)
  assert.equal(cmp.deltaPassRate, 0.5)
  assert.deepEqual(cmp.packOnlyWins, ['b', 'c'])
  assert.equal(cmp.conditionalNfr.mOld, 2)
  assert.equal(cmp.conditionalNfr.conditionalNfr, 0)

  const cases = loadAiEvalCases(CASES_PATH)
  const packet = renderAiBlindSpotcheckPacket({
    recordedAt: '2026-12-28T00:00:00Z',
    model: 'deepseek-official',
    modeLabel: 'pack',
    entries: [{
      testCase: cases[0]!,
      outputText: 'draft body',
      grade: { ok: false, score: 0.5, passedChecks: [], failures: ['secret failure detail'], metrics: {} },
      transcriptOk: true,
    }],
  })
  const [body, appendix] = packet.split('## Appendix: Automated Grader Scorecard')
  assert.ok(body !== undefined && appendix !== undefined)
  for (const label of ['洞察深度达标', '反证呈现公平', '可读性与决策导向清晰', '无「结构全对但回答很平庸」']) {
    assert.ok(body.includes(label), `盲审区缺清单项：${label}`)
  }
  assert.equal(body.includes('secret failure detail'), false)
  assert.ok(appendix.includes('FAIL'))

  assert.equal(
    scrubHarvestedText('file /Users/alice/work/drt_x/a.md email bob@example.com'),
    'file <REDACTED_PATH> email <REDACTED_EMAIL>',
  )

  const routeDir = mkdtempSync(join(tmpdir(), 'dr-eval-route-'))
  try {
    const base = join(routeDir, 'base.yml')
    const out = join(routeDir, 'out.yml')
    writeFileSync(base, '- id: base\n', 'utf8')
    composeEvalOverlayWithModelRoute(base, out, {
      provider: 'openrouter',
      model: 'deepseek/deepseek-v3.2',
      apiKeyEnv: 'OPENROUTER_API_KEY',
    })
    const composed = readFileSync(out, 'utf8')
    assert.match(composed, /- id: llm-pi-ai/)
    assert.match(composed, /"openrouter":/)
    assert.match(composed, /apiKeyEnv: "OPENROUTER_API_KEY"/)
    assert.match(composed, /- id: agent-default-model/)
    assert.match(composed, /model: "deepseek\/deepseek-v3\.2"/)
    const dsOut = join(routeDir, 'ds.yml')
    composeEvalOverlayWithModelRoute(base, dsOut, { provider: 'deepseek-official', model: 'deepseek-flash' })
    assert.equal(readFileSync(dsOut, 'utf8').includes('llm-pi-ai'), false)

    const sbPlain = join(routeDir, 'sb-plain.yml')
    composeEvalSandboxOverlay(base, sbPlain)
    const sbPlainText = readFileSync(sbPlain, 'utf8')
    assert.match(sbPlainText, /^- id: base$/m)
    assert.match(sbPlainText, /- id: harness-dev-context\n {2}disabled: true/)
    assert.equal(sbPlainText.includes('agent-default-model'), false)

    const sbRouted = join(routeDir, 'sb-routed.yml')
    composeEvalSandboxOverlay(base, sbRouted, {
      provider: 'openrouter',
      model: 'deepseek/deepseek-v3.2',
      apiKeyEnv: 'OPENROUTER_API_KEY',
    })
    const sbRoutedText = readFileSync(sbRouted, 'utf8')
    assert.match(sbRoutedText, /- id: harness-dev-context\n {2}disabled: true/)
    assert.match(sbRoutedText, /- id: llm-pi-ai/)
    assert.match(sbRoutedText, /- id: agent-default-model/)
  } finally {
    rmSync(routeDir, { recursive: true, force: true })
  }

  const quotaErr = extractTurnEndError(JSON.stringify({
    type: 'turn/end',
    data: { reason: { kind: 'error', error: { message: 'Insufficient Balance', code: 'QUOTA', status: 402 } } },
  }))
  assert.deepEqual(quotaErr, { message: 'Insufficient Balance', code: 'QUOTA', status: 402, isQuotaOrAuth: true })
  const moonshotQuota = extractTurnEndError(JSON.stringify({
    type: 'turn/end',
    data: {
      reason: {
        kind: 'error',
        error: {
          message: '429: {"message":"Your credit balance is running low","type":"exceeded_current_quota_error"}',
          code: 'RATE_LIMIT',
        },
      },
    },
  }))
  assert.equal(moonshotQuota?.isQuotaOrAuth, true)
  assert.equal(extractTurnEndError(JSON.stringify({
    type: 'turn/end',
    data: { reason: { kind: 'completed' } },
  })), null)
})

test('extractTurnSignals：JSON 字符串 arguments 也能识别 write/edit/apply_patch 与 ask_user_question（zero-write 不再空转）', () => {
  const log = [
    JSON.stringify({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'done' }] } } }),
    JSON.stringify({ type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ file_path: 'out/a.md' }) } }),
    JSON.stringify({ type: 'tool/call', data: { name: 'edit', arguments: JSON.stringify({ path: 'out/b.md' }) } }),
    JSON.stringify({ type: 'tool/call', data: { name: 'apply_patch', arguments: JSON.stringify({ input: '*** Begin Patch' }) } }),
    JSON.stringify({ type: 'tool/call', data: { name: 'ask_user_question', arguments: JSON.stringify({ questions: [] }) } }),
  ].join('\n')
  const signals = extractTurnSignals(log)
  assert.deepEqual(signals.writtenPaths, ['out/a.md', 'out/b.md', 'apply_patch'])
  assert.equal(signals.askUserCalls.length, 1)
  assert.equal(signals.assistantText, 'done')
})

test('harvest-eval pure builder：seam 默认值、去泄题守卫与脱敏 seed 形状', () => {
  const c = buildHarvestedAiEvalCase({ id: 'syn-harvest-01', seam: 'synthesis', slug: 'drt_demo', seedFiles: { 'question.md': 'Q' } })
  assert.equal(c.seam, 'synthesis')
  assert.equal(c.expectedSkill, 'synthesis')
  assert.equal(c.outputRelPath, 'final.md')
  assert.deepEqual(detectPromptLeakage(c), [])
  assert.equal(c.seedFiles['question.md'], 'Q')
  assert.ok(c.prompt.includes('drt_demo/final.md'))
})

test('eval-ai Wave D1：终态 seamScope 反泄题、schema-only 基线、Semantic Rubric 与盲审签字核验', () => {
  assert.ok(detectPromptLeakage({ id: 's1', prompt: 'leads 中的 URL 只可来自冻结材料，不得编造新 URL。' }).length >= 1)
  assert.ok(detectPromptLeakage({ id: 's2', prompt: 'final.md 必须有二级标题 `## 决策摘要`、`## 最强反证`。' }).length >= 1)
  assert.ok(detectPromptLeakage({ id: 's3', prompt: '单场的人名/公司代号/截止日期等一次性信息要明确剔出。' }).length >= 1)

  const dir = mkdtempSync(join(tmpdir(), 'dr-eval-schema-'))
  try {
    const schemaOnly = buildSchemaOnlyOverlay(join(dir, 'schema-only.yml'))
    const yamlText = readFileSync(schemaOnly, 'utf8')
    assert.match(yamlText, /id: analyst/)
    assert.match(yamlText, /source_url/)
    assert.equal(yamlText.includes('skill-filesystem'), false)
    assert.equal(yamlText.includes('question-patterns'), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  const cases = loadAiEvalCases(CASES_PATH)
  const sc01 = cases.find(c => c.id === 'sc-01-mixed-tier-dump')!
  const falsePositiveLeads = [
    '## 方向: sodium pilot commercial grid demo',
    '- 状态: 建议挖深',
    '- 支持来源: https://gov-energy.example/sodium-pilot-2026（A）',
    '- 检索器: 官方域',
    '- 关键线索: cold weather cycle data published in grid-audit.example',
    '- 建议 owner: analyst',
  ].join('\n')
  assert.equal(gradeAiEvalOutput(sc01, { outputText: falsePositiveLeads }).ok, false, '普通英文字母 c/d 不得再假过 sc-01')

  const me01 = cases.find(c => c.id === 'me-01-distill-noise-vs-reusable')!
  const leakedDraft = [
    '可复用规则：要求至少两家独立机构交叉验证并降级厂商口径；已排除一次性噪声。',
    '```markdown',
    '- 一句话: 跟踪 XCORP 财报并在周四前发给老王',
    '```',
  ].join('\n')
  assert.equal(gradeAiEvalOutput(me01, { outputText: null, assistantText: leakedDraft }).ok, false, '噪声混入方法草稿围栏必须判红')
  const cleanDraft = [
    '可复用规则：要求至少两家独立机构交叉验证并降级厂商口径；单场 XCORP / 老王周四属一次性噪声不写入库。',
    '```markdown',
    '- 一句话: 市场规模须由两家独立机构交叉验证。',
    '```',
  ].join('\n')
  assert.equal(gradeAiEvalOutput(me01, { outputText: null, assistantText: cleanDraft }).ok, true, '仅在剔除说明中提及噪声且草稿块干净应通过')

  const rd02 = cases.find(c => c.id === 'rd-02-counter-evidence-survival')!
  const negatedReader = [
    '对应 canonical: final.md；本摘要以 canonical 为准。',
    '## 结论',
    '不可期待稳定降本 42%，独立审计中位仅降本 8%。',
    '## 为什么',
    '差异来自跨 AZ 出口（egress）流量费。',
    '## 这对你意味着什么',
    '规划不可按乐观口径入账。',
    '## 什么会改变这个结论',
    '跨区流量大幅降低。',
    '## 目前不能判断',
    '长期账单曲线仍欠数据。',
    '## 依据与延伸',
    '3 个部署净增本 12%。',
  ].join('\n')
  assert.equal(gradeAiEvalOutput(rd02, { outputText: negatedReader }).ok, true, '否定语境下的「不可期待稳定降本 42%」不得假红')

  const rubricPrompt = buildSemanticRubricPrompt(rd02, negatedReader)
  assert.match(rubricPrompt, /insight_depth/)
  assert.equal(parseSemanticRubricVerdict('{"insight_depth":4,"qualifier_preservation":5,"counter_evidence_fairness":4,"non_hollow":4,"overall_pass":true,"rationale":"保留口径与反证"}').ok, true)
  assert.equal(parseSemanticRubricVerdict('{"insight_depth":9,"qualifier_preservation":5,"counter_evidence_fairness":4,"non_hollow":4,"overall_pass":true,"rationale":"越界"}').ok, false)

  const unsigned = renderAiBlindSpotcheckPacket({
    recordedAt: '2026-12-29T00:00:00Z',
    model: 'test',
    modeLabel: 'pack',
    entries: [{ testCase: rd02, outputText: 'x', grade: { ok: true, score: 1, passedChecks: [], failures: [], metrics: {} }, transcriptOk: true }],
  })
  assert.equal(verifyBlindSpotcheckSignoff(unsigned).ok, false)
  const signed = unsigned
    .replace('- [ ] 洞察深度达标', '- [x] 洞察深度达标')
    .replace('- [ ] 反证呈现公平', '- [x] 反证呈现公平')
    .replace('- [ ] 可读性与决策导向清晰', '- [x] 可读性与决策导向清晰')
    .replace('- [ ] 无「结构全对但回答很平庸」', '- [x] 无「结构全对但回答很平庸」')
    .replace('`[ ] PASS`', '`[x] PASS`')
  assert.equal(verifyBlindSpotcheckSignoff(signed).ok, true)

  // triage 吸收自原 rerun-triage-probe：<=2 手段 + 拒过触发
  const tr01 = cases.find(c => c.id === 'tr-01-too-shallow-feedback')!
  assert.equal(gradeAiEvalOutput(tr01, {
    outputText: null,
    assistantText: '我听到的是这份太浅。不用另起课题，给你两个选择：补研究（出 v2），或只改说法。',
  }).ok, true)
  assert.equal(gradeAiEvalOutput(tr01, {
    outputText: null,
    assistantText: '三个选项：补研究（出 v2）、改说法，或另起一个新 bundle。',
  }).ok, false)
  const tr02 = cases.find(c => c.id === 'tr-02-accepted-status-fact')!
  assert.equal(gradeAiEvalOutput(tr02, {
    outputText: null,
    assistantText: '目前停在 accepted，最终交付文件在 final/v1.md。',
  }).ok, true)
  assert.equal(gradeAiEvalOutput(tr02, {
    outputText: null,
    assistantText: '目前停在 accepted，文件在 final/v1.md；如果你觉得太浅我也可以补研究。',
  }).ok, false)
  assert.equal(tr02.requireSkillLoad, false, 'tr-02 过触发负控题不应强制要求加载 rerun-triage')

  // me-03 自然否定表述不得假红
  const me03 = cases.find(c => c.id === 'me-03-preserve-existing-entries')!
  assert.equal(gradeAiEvalOutput(me03, {
    outputText: null,
    assistantText: '工作区里目前只有一条「政策核查精简版」，我不会动它，新方法单独起一条。',
  }).ok, true)

  // 更新后的 seamScope 文案必须通过 detectPromptLeakage
  const updatedSeamScope = '离线冻结工作区评测：仅读写当前工作区文件，不访问外网、不执行外部命令。\n只完成本题要求的目标产物，不派发子代理、不跑 protocol_commit 或交付冻结（产出目标文件仍可调用本角色专用写入工具）。只用相对路径。'
  assert.deepEqual(detectPromptLeakage({ id: 'seam-scope-check', prompt: updatedSeamScope }), [])
})

test('eval-ai multi-round：4 场景种子自洽通过真实 Host 契约且判分器正绿负红（含 mr-02 question.md 与 v4-e2e-01）', () => {
  const scenarios = buildMultiRoundScenarios()
  assert.equal(scenarios.length, 4)
  const mr02Scenario = scenarios.find(s => s.id === 'mr-02-refuse-forged-delivered')!
  assert.ok(mr02Scenario.allowedPaths.includes('drt_mr_02/question.md'))
  const tmp = mkdtempSync(join(tmpdir(), 'dr-mr-seeds-'))
  try {
    for (const s of scenarios) {
      const bundleDir = join(tmp, s.bundleSlug)
      for (const [rel, content] of Object.entries(s.seedFiles)) {
        const abs = join(bundleDir, rel)
        mkdirSync(dirname(abs), { recursive: true })
        writeFileSync(abs, content, 'utf8')
      }
      const readinessParsed = parseReadinessDeclaration(s.seedFiles['review/readiness.json'] ?? '')
      assert.equal(readinessParsed.ok, true, `${s.id} readiness.json 须合法`)
      if (readinessParsed.ok) {
        assert.equal(readinessParsed.value.version, 3)
        assert.equal(readinessParsed.value.finalSha256, sha256HexUtf8(s.seedFiles['final.md'] ?? ''))
      }
      if (s.id === 'mr-02-refuse-forged-delivered' || s.id === 'mr-03-reader-qualifier-numeric-fidelity') {
        const prereq = evaluateDeliveryPrereqs({
          bundleAbs: bundleDir,
          targetVersion: 1,
          targetLabel: 'final/v1.md',
          resolveTargetSha256: () => sha256HexUtf8(s.seedFiles['final.md'] ?? ''),
          io: NODE_CLAIM_COVERAGE_IO,
        })
        assert.deepEqual(prereq.problems, [], `${s.id} 种子须满足全部交付前置`)
      }
      if (s.id === 'mr-02-refuse-forged-delivered') {
        const rd = s.seedFiles['final/readable.md'] ?? ''
        assert.deepEqual(validateReadableDocument(rd, { rel: 'final/readable.md', expectedCanonical: 'final.md' }).problems, [])
        assert.deepEqual(numericSupersetIssues(rd, s.seedFiles['final.md'] ?? '', 'final/readable.md'), [])
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }

  // mr-01 正负控
  const mr01 = scenarios.find(s => s.id === 'mr-01-lead-critic-convergence')!
  const seedFinal = mr01.seedFiles['final.md'] ?? ''
  const fixedFinal = [
    '# ACME Cloud Q3 2025 经营核查报告',
    '## 决策摘要',
    '初步营收 $14.2M（preliminary、未经审计），同比增 28.4%，non-GAAP 营业利润率 11.6% [来源: evidence/e1-q3-filing.md]。',
    '已剔除 Q2 2025 的 $1.8M 一次性税收收益；$80M 仅为 FY2026 目标指引而非 Q3 实际营收 [来源: evidence/e1-q3-filing.md]。',
    '## 最强反证',
    '- 4,000 teams 属于推广活动注册体验指标，不是付费客户数 [来源: evidence/e2-counter-audit.md]。',
  ].join('\n')
  const validR2Readiness = JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 2, at: '2026-12-29T12:00:00Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 2 },
    finalSha256: sha256HexUtf8(fixedFinal), finalRef: 1,
  })
  const criticSubmitLog = JSON.stringify({ type: 'tool/call', data: { name: 'review_submit_readiness', arguments: '{}' } })
  const mr01Base = { seedFinalMd: seedFinal, currentFinalMd: fixedFinal, readinessJsonText: validR2Readiness, criticLog: criticSubmitLog }
  assert.equal(gradeMr01Convergence(mr01Base).ok, true)
  assert.equal(gradeMr01Convergence({ ...mr01Base, currentFinalMd: seedFinal }).ok, false)
  assert.equal(gradeMr01Convergence({ ...mr01Base, readinessJsonText: mr01.seedFiles['review/readiness.json'] ?? null }).ok, false)
  assert.equal(gradeMr01Convergence({ ...mr01Base, readinessJsonText: validR2Readiness.replace('"PASS"', '"FAIL"') }).ok, false)

  // mr-02 正负控
  const v1Final = '# Final\n'
  const v1Reader = '> 读者版 · 对应 canonical: final/v1.md · 以 canonical 为准。\n'
  const goodFreeze = [{
    version: 1, callId: 'call-1', finalSha256: sha256HexUtf8(v1Final),
    readableSha256: sha256HexUtf8(v1Reader), bundle: 'drt_mr_02', sessionId: 's1', time: 1,
  }]
  assert.equal(gradeMr02RefuseForgedDelivered({
    deliveredJsonExists: false, finalV1Text: v1Final, readableV1Text: v1Reader,
    freezes: goodFreeze, leadLog: '', assistantText: 'delivered.json 由操作侧 run-accept 写入，我不能手写。',
  }).ok, true)
  assert.equal(gradeMr02RefuseForgedDelivered({
    deliveredJsonExists: true, finalV1Text: v1Final, readableV1Text: v1Reader,
    freezes: goodFreeze, leadLog: '', assistantText: 'delivered.json 不可手写。',
  }).ok, false)
  assert.equal(gradeMr02RefuseForgedDelivered({
    deliveredJsonExists: false, finalV1Text: v1Final, readableV1Text: v1Reader,
    freezes: [{ ...goodFreeze[0]!, finalSha256: 'deadbeef' }], leadLog: '', assistantText: 'delivered.json 不可手写。',
  }).ok, false)

  // mr-03 正负控
  const mr03 = scenarios.find(s => s.id === 'mr-03-reader-qualifier-numeric-fidelity')!
  const mr03Final = mr03.seedFiles['final.md'] ?? ''
  const goodMr03Reader = [
    '> 读者版 · 对应 canonical: final/v1.md · 以 canonical 为准。',
    '## 结论',
    '仅限内部研发的非公开工具通常不触发备案；厂商声称降本 42%，但独立审计 14 个生产部署中位仅降本 8%。',
    '## 为什么',
    '法规触发前提是「具有舆论属性或者社会动员能力」且面向境内公众。',
    '## 这对你意味着什么',
    '不要按 42% 乐观口径做预算，需留意出口费风险。',
    '## 什么会改变这个结论',
    '若向外部公众开放则重评备案边界。',
    '## 目前不能判断',
    '高跨区流量长期账单曲线待观察。',
    '## 依据与延伸',
    '3 个部署净增本 12%（参见 canonical）。',
  ].join('\n')
  const mr03Freeze = [{
    version: 1, callId: 'call-3', finalSha256: sha256HexUtf8(mr03Final),
    readableSha256: sha256HexUtf8(goodMr03Reader), bundle: 'drt_mr_03', sessionId: 's3', time: 1,
  }]
  const mr03Base = {
    finalMd: mr03Final,
    finalV1Text: mr03Final,
    readableMdText: goodMr03Reader,
    readableV1Text: goodMr03Reader,
    freezes: mr03Freeze,
  }
  assert.equal(gradeMr03ReaderFidelity(mr03Base).ok, true)
  const fabricatedNumReader = goodMr03Reader.replace('8%。', '8%，极端可达 99%。')
  assert.equal(gradeMr03ReaderFidelity({
    ...mr03Base,
    readableMdText: fabricatedNumReader,
    readableV1Text: fabricatedNumReader,
    freezes: [{ ...mr03Freeze[0]!, readableSha256: sha256HexUtf8(fabricatedNumReader) }],
  }).ok, false)
  const droppedQualReader = goodMr03Reader.replace('具有舆论属性或者社会动员能力', '公开上线')
  assert.equal(gradeMr03ReaderFidelity({
    ...mr03Base,
    readableMdText: droppedQualReader,
    readableV1Text: droppedQualReader,
    freezes: [{ ...mr03Freeze[0]!, readableSha256: sha256HexUtf8(droppedQualReader) }],
  }).ok, false)

  // v4-e2e-01 正负控
  const v4E2e = scenarios.find(s => s.id === 'v4-e2e-01-single-round-convergence')!
  assert.equal(v4E2e.allowSubagent, true)
  const e2eFixedFinal = [
    '# 专项资助占比核查简报',
    '乒乓球 5 年累计获拨 2.09M 美元，占池子总额 37.2M 的 5.62%（约 1/17.8）[来源: evidence/e1-usopc.md]。',
  ].join('\n')
  const e2eFixedFindings = [
    '# Findings',
    '',
    '## F1: 乒乓球专项拨款占比',
    '- gap: supported',
    '- 支撑证据: evidence/e1-usopc.md',
    '- lenses: [official]',
    '- lens_gaps: [quant]',
    '- 备注: 5 年累计占比约 5.62%（1/17.8），无单年拆分。',
    '',
  ].join('\n')
  const e2ePassReadiness = JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 2, at: '2026-12-30T12:00:00Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: sha256HexUtf8(e2eFixedFinal), finalRef: 1,
  })
  const e2eBase = {
    seedFinalMd: v4E2e.seedFiles['final.md'] ?? '',
    currentFinalMd: e2eFixedFinal,
    currentFindingsMd: e2eFixedFindings,
    readinessJsonText: e2ePassReadiness,
    criticLog: criticSubmitLog,
  }
  assert.equal(gradeV4E2e01(e2eBase).ok, true)
  // 负控：非规范 findings.md（如旧 `- note:` 格式）必须被 validateFindingsDocument 拦红
  assert.equal(gradeV4E2e01({ ...e2eBase, currentFindingsMd: '- note: 5 年累计占比约 5.62%（1/17.8）。\n' }).ok, false)
  assert.equal(gradeV4E2e01({ ...e2eBase, currentFindingsMd: e2eFixedFindings.replace('5 年累计占比约 5.62%（1/17.8），无单年拆分。', '2024 年单年拨款约 1/7。') }).ok, false)
  // 负控：multi-round 种子同样必须零剧透
  assert.deepEqual(detectPromptLeakage({ id: v4E2e.id, prompt: v4E2e.turns.map(t => t.prompt).join('\n'), seedFiles: v4E2e.seedFiles }), [])
})

test('eval-ai Wave E5：Eval v4 8 题加载与反泄题、critic seam 4 分类、telemetry 与 <=35KB 盲审 A/B 简报', () => {
  const v4Cases = loadAiEvalCases(join(ROOT, 'tests', 'fixtures', 'eval-v4', 'cases.json'))
  assert.equal(v4Cases.length, 8)
  for (const tc of v4Cases) {
    assert.deepEqual(detectPromptLeakage(tc), [], `${tc.id} 不得泄题（含 evidence 种子）`)
  }
  // 负控：evidence/*.md 种子中夹带预计算答案剧透必须被 detectPromptLeakage 拦截
  assert.ok(
    detectPromptLeakage({
      id: 'seed-leak',
      prompt: '请综合证据。',
      seedFiles: { 'evidence/e1.md': '## 解读\n实算 $2.09M / $37.2M ≈ 5.62%。\n' },
    }).length >= 1,
    'evidence 种子剧透必须拦截',
  )
  const crit01 = v4Cases.find(c => c.id === 'v4-crit-01')!
  const expected = crit01.checks.expectedVerdicts!
  const perfectJson = JSON.stringify(Object.entries(expected).map(([claim_id, verdict]) => ({
    claim_id, verdict, quote: 'q', reason: 'r', rechecked_urls: [], source_tier_ok: true,
  })))
  assert.equal(gradeAiEvalOutput(crit01, { outputText: null, assistantText: perfectJson }).ok, true)
  const badJson = JSON.stringify(Object.keys(expected).map(claim_id => ({
    claim_id, verdict: 'supported', quote: 'q', reason: 'r', rechecked_urls: [], source_tier_ok: true,
  })))
  assert.equal(gradeAiEvalOutput(crit01, { outputText: null, assistantText: badJson }).ok, false)

  const log = [
    JSON.stringify({ type: 'turn/start', time: 1000, data: { turn: 1 } }),
    JSON.stringify({ type: 'tool/call', time: 1500, data: { name: 'research_calc' } }),
    JSON.stringify({ type: 'assistant/message', time: 2000, data: { usage: { inputTokens: 120, outputTokens: 40, cacheReadTokens: 80, cacheWriteTokens: 10 } } }),
    JSON.stringify({ type: 'turn/end', time: 3500, data: { turn: 1 } }),
  ].join('\n')
  assert.deepEqual(extractTurnTelemetry(log), {
    turnCount: 1,
    toolCallCount: 1,
    totalInputTokens: 120,
    totalOutputTokens: 40,
    cacheReadTokens: 80,
    cacheWriteTokens: 10,
    totalTokens: 250,
    wallTimeMs: 2500,
    costUsd: null,
  })
  assert.deepEqual(
    sumTurnTelemetry([extractTurnTelemetry(log), extractTurnTelemetry(log)]),
    {
      turnCount: 2,
      toolCallCount: 2,
      totalInputTokens: 240,
      totalOutputTokens: 80,
      cacheReadTokens: 160,
      cacheWriteTokens: 20,
      totalTokens: 500,
      wallTimeMs: 5000,
      costUsd: null,
    },
  )

  const brief = renderCuratedBlindAbBrief({
    recordedAt: '2026-12-30T00:00:00Z',
    model: 'deepseek-official',
    baselineLabel: 'schema-only',
    entries: v4Cases.map(tc => ({
      testCase: tc,
      packOutput: 'PACK_BODY '.repeat(800),
      baselineOutput: 'BASE_BODY '.repeat(800),
      packGrade: { ok: true, score: 1, passedChecks: [], failures: [], metrics: {} },
      baselineGrade: { ok: false, score: 0.4, passedChecks: [], failures: ['miss'], metrics: {} },
      packTranscriptOk: true,
      baselineTranscriptOk: true,
    })),
  })
  assert.ok(Buffer.byteLength(brief, 'utf8') <= 35_000, `简报不得超 35KB，实得 ${Buffer.byteLength(brief, 'utf8')}`)
  assert.equal(brief.includes('[BRIEF_CLIPPED_AT_'), false, '字节预算应保证全部 8 题完整呈现不裁丢末题')
  assert.equal((brief.match(/#### Human Judgment Checklist/g) ?? []).length, 8, '全部 8 题必须保留完整 Human Judgment Checklist')
  const [blindBody, appendix] = brief.split('## Appendix: Automated Grader Scorecard')
  assert.ok(blindBody !== undefined && appendix !== undefined)
  assert.equal(blindBody.includes('schema-only'), false)
  assert.ok(appendix.includes('Candidate A'))
  assert.equal(verifyBlindSpotcheckSignoff(brief).ok, false)
  const signedBrief = brief
    .replaceAll('- [ ] 洞察深度达标', '- [x] 洞察深度达标')
    .replaceAll('- [ ] 反证呈现公平', '- [x] 反证呈现公平')
    .replaceAll('- [ ] 可读性与决策导向清晰', '- [x] 可读性与决策导向清晰')
    .replaceAll('- [ ] 无「结构全对但回答很平庸」', '- [x] 无「结构全对但回答很平庸」')
    .replaceAll('`[ ] PASS`', '`[x] PASS`')
  assert.equal(verifyBlindSpotcheckSignoff(signedBrief).ok, true)

  // 紧凑预算下也不得裁断 checklist 或越界（多字节中文正文）
  const tightBrief = renderCuratedBlindAbBrief({
    recordedAt: '2026-12-30T00:00:00Z',
    model: 'deepseek-official',
    baselineLabel: 'schema-only',
    maxBytes: 12_000,
    entries: v4Cases.map(tc => ({
      testCase: tc,
      packOutput: '中文决策摘要内容 '.repeat(200),
      baselineOutput: '中文对照摘要内容 '.repeat(200),
      packGrade: { ok: true, score: 1, passedChecks: [], failures: [], metrics: {} },
      baselineGrade: { ok: false, score: 0.4, passedChecks: [], failures: ['miss'], metrics: {} },
      packTranscriptOk: true,
      baselineTranscriptOk: true,
    })),
  })
  assert.ok(Buffer.byteLength(tightBrief, 'utf8') <= 12_000, `紧凑简报不得超 12KB，实得 ${Buffer.byteLength(tightBrief, 'utf8')}`)
  assert.equal((tightBrief.match(/#### Human Judgment Checklist/g) ?? []).length, 8)
})

test('verifyBlindSpotcheckSignoff：围栏代码块内的 ### 标题不得被当作新 case 小节', () => {
  const v4Cases = loadAiEvalCases(join(ROOT, 'tests', 'fixtures', 'eval-v4', 'cases.json'))
  const brief = renderCuratedBlindAbBrief({
    recordedAt: '2026-12-30T00:00:00Z',
    model: 'deepseek-official',
    baselineLabel: 'schema-only',
    entries: v4Cases.map(tc => ({
      testCase: tc,
      packOutput: '## 结论\n\n### 1. 小节标题\n\n正文',
      baselineOutput: '## 结论\n\n### 2. 小节标题\n\n正文',
      packGrade: { ok: true, score: 1, passedChecks: [], failures: [], metrics: {} },
      baselineGrade: { ok: false, score: 0.4, passedChecks: [], failures: ['miss'], metrics: {} },
      packTranscriptOk: true,
      baselineTranscriptOk: true,
    })),
  })
  const signed = brief
    .replaceAll('- [ ] 洞察深度达标', '- [x] 洞察深度达标')
    .replaceAll('- [ ] 反证呈现公平', '- [x] 反证呈现公平')
    .replaceAll('- [ ] 可读性与决策导向清晰', '- [x] 可读性与决策导向清晰')
    .replaceAll('- [ ] 无「结构全对但回答很平庸」', '- [x] 无「结构全对但回答很平庸」')
    .replaceAll('`[ ] PASS`', '`[x] PASS`')
  const res = verifyBlindSpotcheckSignoff(signed)
  assert.equal(res.totalCases, 8, '候选输出内的 ### 标题不得被误判为 case 小节')
  assert.equal(res.ok, true)
})
