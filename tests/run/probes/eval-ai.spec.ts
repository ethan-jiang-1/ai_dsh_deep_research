// eval-ai.spec.ts — 统一 6-Seam Layer-3 AI Eval 纯核、反泄题守卫、仓外盲集、配对增益与盲审包回归（keyless）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildSchemaOnlyOverlay,
  buildSemanticRubricPrompt,
  buildVanillaOverlay,
  comparePairedEvalRuns,
  composeEvalOverlayWithModelRoute,
  detectPromptLeakage,
  extractTurnEndError,
  extractTurnSignals,
  gradeAiEvalOutput,
  loadAiEvalCases,
  parseSemanticRubricVerdict,
  renderAiBlindSpotcheckPacket,
  resolveBlindEvalCasesPath,
  scrubHarvestedText,
  verifyBlindSpotcheckSignoff,
} from '../../../checks/lib/probes/eval-ai-core.ts'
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
