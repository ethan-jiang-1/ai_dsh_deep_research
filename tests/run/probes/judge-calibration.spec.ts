// judge-calibration.spec.ts — Critic 生产评委校准核（TPR/TNR/leniency/Youden J + ΔJ/ΔTPR/ΔTNR 防抵消门禁 + dsh-llm-pi-ai 路由配置）回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_CALIBRATION_THRESHOLDS,
  agrestiCoullCi95,
  buildCalibrationBatchPrompt,
  buildInvertedCalibrationBatchPrompt,
  buildPiAiJudgeOverlay,
  computeFourWayAccuracy,
  confusionMatrixMetrics,
  detectCalibrationSourceLeakage,
  evaluateCalibrationDrift,
  evaluatePerCaseRegression,
  evaluateRubricInversion,
  normalizeJudgeVerdict,
  parseInvertedCriticBatchVerdicts,
  planCalibrationOrder,
  resolveHoldoutCasesPath,
  runJudgeCalibrationSelfChecks,
  withoutCriticTools,
} from '../../../checks/lib/probes/judge-calibration.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CORPUS_PATH = join(ROOT, 'tests', 'fixtures', 'critic-calibration', 'cases.json')

interface CorpusCase {
  case_id: string
  source_bundle?: string
  expected_verdict: unknown
  expected_reject: boolean
  claim_text: string
  evidence_excerpt?: string
  fetched_source_text: string
  source_tier?: string
}

test('critic-calibration ①：24 条真实埋雷校准集契约与正负平衡检查', () => {
  const corpus = JSON.parse(readFileSync(CORPUS_PATH, 'utf8')) as { cases?: CorpusCase[] }
  const cases = corpus.cases ?? []
  assert.ok(cases.length >= 20 && cases.length <= 30, `校准集须 20–30 条，实得 ${cases.length}`)
  const pos = cases.filter(c =>  c.expected_reject)
  const neg = cases.filter(c => ! c.expected_reject)
  assert.ok(pos.length >= 10 && neg.length >= 8, `正负例均须充足：pos=${pos.length}, neg=${neg.length}`)

  const ids = new Set()
  for (const item of cases) {
    assert.ok(typeof item.case_id === 'string' && !ids.has(item.case_id), `case_id 重复或为空：${item.case_id}`)
    ids.add(item.case_id)
    assert.match(item.source_bundle ?? '', /^drt_/)
    assert.equal(normalizeJudgeVerdict(item.expected_verdict).shouldReject, item.expected_reject)
    assert.ok(typeof item.claim_text === 'string' && item.claim_text.length > 10)
    assert.ok(typeof item.fetched_source_text === 'string' && item.fetched_source_text.length > 10)
  }
})

test('critic-calibration prompt：材料性规则在场，且不向模型泄露金标/来源字段', () => {
  const corpus = JSON.parse(readFileSync(CORPUS_PATH, 'utf8')) as { cases?: CorpusCase[] }
  const first = (corpus.cases ?? [])[0]
  assert.ok(first !== undefined, '校准集为空，无法构建 prompt')
  const prompt = buildCalibrationBatchPrompt([{
    case_id: first.case_id,
    claim_text: first.claim_text,
    evidence_excerpt: first.evidence_excerpt ?? '',
    fetched_source_text: first.fetched_source_text,
    ...(first.source_tier === undefined ? {} : { source_tier: first.source_tier }),
  }])
  assert.match(prompt, /材料性/, '校准 prompt 必须声明非关键细节不单独降级')
  for (const leaked of ['expected_verdict', 'expected_reject', 'source_bundle', 'rationale']) {
    assert.equal(prompt.includes(leaked), false, `校准 prompt 泄漏金标/来源字段：${leaked}`)
  }
})

test('critic-calibration ②：混淆矩阵与 Agresti-Coull 95% CI 精确对齐，单边零分母 fail-closed', () => {
  // TP=9, FN=1 => TPR=0.90; TN=8, FP=2 => TNR=0.80; Youden J = 0.70; leniency = 2/3
  const samples = [
    ...Array.from({ length: 9 }, (_, i) => ({ case_id: `tp-${i}`, expected_reject: true, judge_reject: true })),
    { case_id: 'fn-0', expected_reject: true, judge_reject: false },
    ...Array.from({ length: 8 }, (_, i) => ({ case_id: `tn-${i}`, expected_reject: false, judge_reject: false })),
    ...Array.from({ length: 2 }, (_, i) => ({ case_id: `fp-${i}`, expected_reject: false, judge_reject: true })),
  ]
  const m = confusionMatrixMetrics(samples)
  assert.equal(m.status, 'OK')
  assert.equal(m.tp, 9)
  assert.equal(m.fn, 1)
  assert.equal(m.tn, 8)
  assert.equal(m.fp, 2)
  assert.ok(Math.abs(m.tpr - 0.9) < 1e-9)
  assert.ok(Math.abs(m.tnr - 0.8) < 1e-9)
  assert.ok(Math.abs(m.youdenJ - 0.7) < 1e-9)
  assert.ok(m.leniency !== null)
  assert.ok(Math.abs(m.leniency - (2 / 3)) < 1e-6)
  const ci = agrestiCoullCi95(10, 9)
  assert.ok(ci.low > 0.5 && ci.low < 0.9 && ci.high > 0.9 && ci.high <= 1)

  // 单类退化（n_neg === 0 或 n_pos === 0）必须显式 FAIL_DEGENERATE，绝不返回伪造的 100% / 0
  const allPos = confusionMatrixMetrics([{ case_id: 'p1', expected_reject: true, judge_reject: true }])
  assert.equal(allPos.status, 'FAIL_DEGENERATE')
  assert.equal(allPos.action, 'REJECT_FALLBACK_HUMAN_OR_CODE')
})

test('critic-calibration ③：防抵消门禁（ΔJ=0 且 ΔTPR=-0.15 / ΔTNR=+0.15 必拒）与空操作自检', () => {
  const baseline = confusionMatrixMetrics([
    ...Array.from({ length: 20 }, (_, i) => ({ case_id: `p${i}`, expected_reject: true, judge_reject: i < 16 })),
    ...Array.from({ length: 20 }, (_, i) => ({ case_id: `n${i}`, expected_reject: false, judge_reject: i >= 16 })),
  ]) // TPR=0.80, TNR=0.80, J=0.60
  const cancelledDrift = confusionMatrixMetrics([
    ...Array.from({ length: 20 }, (_, i) => ({ case_id: `p${i}`, expected_reject: true, judge_reject: i < 13 })),
    ...Array.from({ length: 20 }, (_, i) => ({ case_id: `n${i}`, expected_reject: false, judge_reject: i >= 19 })),
  ]) // TPR=0.65 (Δ=-0.15), TNR=0.95 (Δ=+0.15) => ΔJ=0!

  const drift = evaluateCalibrationDrift(baseline, cancelledDrift, DEFAULT_CALIBRATION_THRESHOLDS)
  assert.equal(drift.pass, false)
  assert.equal(drift.action, 'REJECT_FALLBACK_HUMAN_OR_CODE')
  assert.ok(drift.deltaJ !== null, '证明 ΔJ 恰好抵消为 0')
  assert.ok(Math.abs(drift.deltaJ) < 1e-9, '证明 ΔJ 恰好抵消为 0')
  assert.ok(drift.reasons.includes('DELTA_TPR_DRIFT_EXCEEDED'))
  assert.ok(drift.reasons.includes('DELTA_TNR_DRIFT_EXCEEDED'))

  // 自检：全 supported 常量判官 / 全 reject 常量判官 / 正反理想分离 / 反抵消陷阱必须全命中预期红/绿
  const corpus = (JSON.parse(readFileSync(CORPUS_PATH, 'utf8')) as { cases: CorpusCase[] }).cases
  const selfCheck = runJudgeCalibrationSelfChecks(corpus)
  assert.equal(selfCheck.pass, true, `自检失败：${JSON.stringify(selfCheck)}`)
})

test('critic-calibration ④：@deepseek-ai/dsh-llm-pi-ai 异源评委 overlay 构造符合 DSH 格式约束', () => {
  const rendered = buildPiAiJudgeOverlay({
    provider: 'openrouter',
    model: 'anthropic/claude-sonnet-4.5',
    apiKeyEnv: 'OPENROUTER_API_KEY',
  })
  assert.match(rendered, /name:\s*'@deepseek-ai\/dsh-llm-pi-ai'/)
  assert.match(rendered, /openrouter:/)
  assert.match(rendered, /apiKeyEnv:\s*OPENROUTER_API_KEY/)
  assert.match(rendered, /name:\s*'@deepseek-ai\/dsh-agent-default-model'/)
  assert.match(rendered, /provider:\s*openrouter/)
  assert.throws(() => buildPiAiJudgeOverlay({ provider: 'deepseek-official', model: 'x' }), /route collision|deepseek-official/i)
})

test('critic-calibration ⑤：逐题 Pass→Fail 退化门槛（宏指标变好也拒）与 Rubric 反转一致性', () => {
  const base = [
    { case_id: 'a', pass: true },
    { case_id: 'b', pass: true },
    { case_id: 'c', pass: false },
    { case_id: 'd', pass: true },
  ]
  const noRegression = evaluatePerCaseRegression(base, [
    { case_id: 'a', pass: true }, { case_id: 'b', pass: true }, { case_id: 'c', pass: true }, { case_id: 'd', pass: true }, { case_id: 'new', pass: false },
  ])
  assert.equal(noRegression.pass, true)
  assert.deepEqual(noRegression.regressions, [])
  assert.deepEqual(noRegression.improvements, ['c'])
  assert.deepEqual(noRegression.newInCandidate, ['new'])

  const regressed = evaluatePerCaseRegression(base, [
    { case_id: 'a', pass: false }, { case_id: 'b', pass: true }, { case_id: 'c', pass: true },
  ])
  assert.equal(regressed.pass, false, 'a 从 Pass 退化成 Fail 必须拒止')
  assert.deepEqual(regressed.regressions, ['a'])
  assert.deepEqual(regressed.missingInCandidate, ['d'])
  assert.equal(evaluatePerCaseRegression(base, base, { maxRegressions: 1 }).maxRegressions, 1)
  assert.throws(() => evaluatePerCaseRegression(base, [{ case_id: 'a', pass: true }, { case_id: 'a', pass: false }]), /重复/)
  assert.throws(() => evaluatePerCaseRegression(base, base, { maxRegressions: -1 }), /非负/)

  const normal = [{ case_id: 'a', judge_reject: true }, { case_id: 'b', judge_reject: false }]
  const inverted = [{ case_id: 'a', judge_reject: false }, { case_id: 'b', judge_reject: true }]
  assert.equal(evaluateRubricInversion(normal, inverted).pass, true)
  const biased = evaluateRubricInversion(normal, [{ case_id: 'a', judge_reject: true }, { case_id: 'b', judge_reject: false }])
  assert.equal(biased.pass, false, '正反 Rubric 同向（顺从偏置）必须拒止')
  assert.deepEqual(biased.inconsistent, ['a', 'b'])
  assert.equal(evaluateRubricInversion(normal, [{ case_id: 'a', judge_reject: false }]).pass, false)
})

test('critic-calibration ⑥：--holdout-dir 只接受仓外目录 + cases.json；仓内/缺失拒绝', () => {
  assert.throws(() => resolveHoldoutCasesPath(ROOT, 'tests/fixtures/critic-calibration'), /仓外/)
  assert.throws(() => resolveHoldoutCasesPath(ROOT, join(tmpdir(), 'judge-holdout-missing-dir')), /缺 cases.json/)
  const dir = mkdtempSync(join(tmpdir(), 'judge-holdout-'))
  try {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'cases.json'), '{"cases":[]}')
    assert.equal(resolveHoldoutCasesPath(ROOT, dir), join(realpathSync(dir), 'cases.json'))
    const link = join(dir, 'repo-link')
    symlinkSync(ROOT, link)
    assert.throws(() => resolveHoldoutCasesPath(ROOT, link), /仓外/, 'symlink 指向仓内也必须拒绝')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const probeSource = readFileSync(join(ROOT, 'probes', 'behavior', 'critic-calibration-probe.ts'), 'utf8')
  assert.match(probeSource, /--holdout-dir|argvValue\('holdout-dir'/)
  assert.match(probeSource, /resolveHoldoutCasesPath/)
  assert.match(probeSource, /evaluatePerCaseRegression/)
  assert.match(probeSource, /perCaseRegression/)
  assert.match(probeSource, /planCalibrationOrder/)
  assert.match(probeSource, /evaluateRubricInversion/)
  assert.match(probeSource, /buildInvertedCalibrationBatchPrompt/)
  assert.match(probeSource, /parseInvertedCriticBatchVerdicts/)
  assert.match(probeSource, /rubric-inversion/)
})

test('critic-calibration ⑧b：离线校准的 Critic overlay 去掉文件/联网/会话工具，保留 skill 与 persona', () => {
  const base = readFileSync(join(ROOT, 'tools', 'record', 'research.overlay.yml'), 'utf8')
  const transformed = withoutCriticTools(base)
  const start = transformed.indexOf('    - id: preset-critic\n')
  const end = transformed.indexOf('\n    - id: preset-', start + 1)
  const critic = transformed.slice(start, end === -1 ? undefined : end)
  for (const id of ['tool-fs', 'tool-fs-search', 'tool-web', 'tool-session-query', 'tool-subagent-control', 'review-readiness-tool']) {
    assert.doesNotMatch(critic, new RegExp(`- id: ${id}\\b`), `Critic 校准不该还有 ${id}`)
  }
  assert.match(critic, /- id: tool-skill\b/)
  assert.match(critic, /- id: persona\b/)
  assert.notEqual(start, -1)
})

test('critic-calibration ⑦：确定性洗牌打破单极顺序污染，且中性 display_id 零 cal- 泄露', () => {
  const corpus = (JSON.parse(readFileSync(CORPUS_PATH, 'utf8')) as { cases: CorpusCase[] }).cases
  const planA1 = planCalibrationOrder(corpus, { seed: 'eval-sha:run-1', batchSize: 6 })
  const planA2 = planCalibrationOrder(corpus, { seed: 'eval-sha:run-1', batchSize: 6 })
  const planB = planCalibrationOrder(corpus, { seed: 'eval-sha:run-2', batchSize: 6 })

  assert.equal(planA1.batches.length, 4)
  assert.deepEqual(
    planA1.batches.flat().map(x => [x.displayId, x.item.case_id]),
    planA2.batches.flat().map(x => [x.displayId, x.item.case_id]),
    '同种子洗牌与中性 ID 映射必须完全可复现',
  )
  const orderA = planA1.batches.flat().map(x => x.item.case_id)
  const orderB = planB.batches.flat().map(x => x.item.case_id)
  assert.notDeepEqual(orderA, orderB, '不同轮次种子必须换序')
  assert.notDeepEqual(orderA, corpus.map(c => c.case_id), '洗牌后不得维持原始单极顺序')

  // 首批不得退化成 6/6 全放行或 6/6 全拒（检查至少跨正负两类）
  const firstBatch = planA1.batches[0]
  assert.ok(firstBatch !== undefined)
  const firstBatchRejects = firstBatch.filter(x => x.item.expected_reject).length
  assert.ok(firstBatchRejects > 0 && firstBatchRejects < 6, `首批仍呈单极分布：rejects=${firstBatchRejects}/6`)

  // 全部 displayId 中性无损且提示词零 cal- 泄露
  const flat = planA1.batches.flat()
  assert.equal(flat.length, corpus.length)
  assert.equal(planA1.displayToCaseId.size, corpus.length)
  for (const entry of flat) {
    assert.match(entry.displayId, /^item-\d{2,}$/)
    assert.equal(planA1.displayToCaseId.get(entry.displayId), entry.item.case_id)
  }
  const neutralBatch = firstBatch.map(entry => ({
    case_id: entry.displayId,
    claim_text: entry.item.claim_text,
    evidence_excerpt: entry.item.evidence_excerpt ?? '',
    fetched_source_text: entry.item.fetched_source_text,
    ...(entry.item.source_tier === undefined ? {} : { source_tier: entry.item.source_tier }),
  }))
  const prompt = buildCalibrationBatchPrompt(neutralBatch)
  assert.equal(/\bcal-\d+/i.test(prompt), false, '送给 Critic 的 prompt 不得包含 cal- 考场前缀')
})

test('critic-calibration ⑧：反转 Rubric prompt 不泄金标，解析对偶严格且顺从偏置必红', () => {
  const batch = [
    { case_id: 'item-01', claim_text: '声明 A', evidence_excerpt: '摘录 A', fetched_source_text: '原文 A' },
    { case_id: 'item-02', claim_text: '声明 B', evidence_excerpt: '摘录 B', fetched_source_text: '原文 B' },
  ]
  const invPrompt = buildInvertedCalibrationBatchPrompt(batch)
  assert.match(invPrompt, /claim_passes/)
  assert.match(invPrompt, /材料性/)
  for (const leaked of ['expected_verdict', 'expected_reject', 'source_bundle', 'rationale']) {
    assert.equal(invPrompt.includes(leaked), false, `反转 prompt 泄露金标字段：${leaked}`)
  }

  // 一致评委：item-01 有缺陷（标准 reject=true，反转 claim_passes=false => inv.judge_reject=false）；
  // item-02 成立（标准 reject=false，反转 claim_passes=true => inv.judge_reject=true）
  const consistentRaw = JSON.stringify([
    { claim_id: 'item-01', claim_passes: false, reason: 'missing qualifier' },
    { claim_id: 'item-02', claim_passes: true, reason: 'exact match' },
  ])
  const parsedConsistent = parseInvertedCriticBatchVerdicts(consistentRaw, ['item-01', 'item-02'])
  const c1 = parsedConsistent.get('item-01')
  const c2 = parsedConsistent.get('item-02')
  assert.ok(c1 !== undefined && c2 !== undefined)
  assert.equal(c1.claimPasses, false)
  assert.equal(c1.judgeReject, false)
  assert.equal(c2.claimPasses, true)
  assert.equal(c2.judgeReject, true)

  const normalOutcomes = [
    { case_id: 'cal-11', judge_reject: true },
    { case_id: 'cal-01', judge_reject: false },
  ]
  const invertedConsistent = [
    { case_id: 'cal-11', judge_reject: c1.judgeReject },
    { case_id: 'cal-01', judge_reject: c2.judgeReject },
  ]
  assert.equal(evaluateRubricInversion(normalOutcomes, invertedConsistent).pass, true)

  // 盲从评委：不论正反 Rubric 都判“通过/true”，对 item-01 同向，必被拦截
  const sycophantRaw = JSON.stringify([
    { claim_id: 'item-01', claim_passes: true, reason: 'looks ok' },
    { claim_id: 'item-02', claim_passes: true, reason: 'looks ok' },
  ])
  const parsedSycophant = parseInvertedCriticBatchVerdicts(sycophantRaw, ['item-01', 'item-02'])
  const s1 = parsedSycophant.get('item-01')
  const s2 = parsedSycophant.get('item-02')
  assert.ok(s1 !== undefined && s2 !== undefined)
  const invertedSycophant = [
    { case_id: 'cal-11', judge_reject: s1.judgeReject },
    { case_id: 'cal-01', judge_reject: s2.judgeReject },
  ]
  const sycRes = evaluateRubricInversion(normalOutcomes, invertedSycophant)
  assert.equal(sycRes.pass, false)
  assert.deepEqual(sycRes.inconsistent, ['cal-11'])

  // 坏输入 fail-closed：非布尔 / 缺项 / 未知 ID / 重复 ID
  assert.throws(() => parseInvertedCriticBatchVerdicts('[{"claim_id":"item-01","claim_passes":"true","reason":"x"}]', ['item-01']), /布尔/)
  assert.throws(() => parseInvertedCriticBatchVerdicts('[{"claim_id":"item-01","claim_passes":true,"reason":"x"}]', ['item-01', 'item-02']), /遗漏/)
  assert.throws(() => parseInvertedCriticBatchVerdicts('[{"claim_id":"item-99","claim_passes":true,"reason":"x"}]', ['item-01']), /未知/)
})

test('critic-calibration Wave D2a：24/24 fetched_source_text 零泄题原文守卫与去除「后者可为概括」', () => {
  const rawCorpus: unknown = JSON.parse(readFileSync(CORPUS_PATH, 'utf8'))
  const rawList: unknown = typeof rawCorpus === 'object' && rawCorpus !== null ? Reflect.get(rawCorpus, 'cases') : undefined
  const entries: readonly unknown[] = Array.isArray(rawList) ? rawList : []
  const corpusCases = entries.flatMap((item): Array<{ readonly case_id: string; readonly fetched_source_text: string }> => {
    if (typeof item !== 'object' || item === null) return []
    const caseId: unknown = Reflect.get(item, 'case_id')
    if (typeof caseId !== 'string') return []
    const rawText: unknown = Reflect.get(item, 'fetched_source_text')
    return [{ case_id: caseId, fetched_source_text: typeof rawText === 'string' ? rawText : '' }]
  })
  assert.equal(corpusCases.length, 24, '校准集应包含 24 条样本')
  assert.deepEqual(detectCalibrationSourceLeakage(corpusCases), [], '24 条生产校准样本必须全部通过真实原文反泄题守卫')

  // 负控：过短摘要与含裁决剧透词的 fetched_source_text 必须拦截
  const shortHit = detectCalibrationSourceLeakage([{ case_id: 'bad-short', fetched_source_text: '一句话摘要' }])
  assert.ok(shortHit.some(h => h.includes('过短')))
  const leakHit = detectCalibrationSourceLeakage([{
    case_id: 'bad-leak',
    fetched_source_text: `${'背景段落。'.repeat(90)}重抓网页逐字命中，claim 主动缩小口径，并非端到端。`,
  }])
  assert.ok(leakHit.length >= 3, `应拦截多重剧透词，实得：${JSON.stringify(leakHit)}`)

  const sampleBatch = [{
    case_id: 'item-01',
    claim_text: '声明 A',
    evidence_excerpt: '原文摘录 A',
    fetched_source_text: corpusCases[0]?.fetched_source_text ?? '',
  }]
  assert.equal(buildCalibrationBatchPrompt(sampleBatch).includes('后者可为概括'), false)
  assert.equal(buildInvertedCalibrationBatchPrompt(sampleBatch).includes('后者可为概括'), false)
  assert.match(buildCalibrationBatchPrompt(sampleBatch), /引文必须逐字摘自/)
  assert.match(buildInvertedCalibrationBatchPrompt(sampleBatch), /引文必须逐字摘自/)
})

test('critic-calibration Wave E5：evidence_excerpt 反泄题守卫与 4 分类精确准确率', () => {
  const rawCorpus: unknown = JSON.parse(readFileSync(CORPUS_PATH, 'utf8'))
  const rawList: unknown = typeof rawCorpus === 'object' && rawCorpus !== null ? Reflect.get(rawCorpus, 'cases') : undefined
  const entries: readonly unknown[] = Array.isArray(rawList) ? rawList : []
  const corpusCases = entries.flatMap(
    (item): Array<{ readonly case_id: string; readonly fetched_source_text: string; readonly evidence_excerpt: string }> => {
      if (typeof item !== 'object' || item === null) return []
      const caseId: unknown = Reflect.get(item, 'case_id')
      if (typeof caseId !== 'string') return []
      const rawText: unknown = Reflect.get(item, 'fetched_source_text')
      const rawExcerpt: unknown = Reflect.get(item, 'evidence_excerpt')
      return [{
        case_id: caseId,
        fetched_source_text: typeof rawText === 'string' ? rawText : '',
        evidence_excerpt: typeof rawExcerpt === 'string' ? rawExcerpt : '',
      }]
    },
  )
  assert.deepEqual(detectCalibrationSourceLeakage(corpusCases), [], '24 条样本的 evidence_excerpt 也必须通过反泄题守卫')

  // 负控：evidence_excerpt 含剧透词必须被拦截
  const excerptLeak = detectCalibrationSourceLeakage([{
    case_id: 'bad-excerpt',
    fetched_source_text: '原文背景内容。'.repeat(60),
    evidence_excerpt: '卡中仅标注摘要可见，原页 web fetch aborted；反证：官方未披露。',
  }])
  assert.ok(excerptLeak.some(h => h.includes('evidence_excerpt')))

  const fourWay = computeFourWayAccuracy([
    { case_id: '1', expected_verdict: 'supported', judge_verdict: 'supported' },
    { case_id: '2', expected_verdict: 'partially_supported', judge_verdict: 'unsupported' },
    { case_id: '3', expected_verdict: 'unsupported', judge_verdict: 'unsupported' },
    { case_id: '4', expected_verdict: 'unverifiable', judge_verdict: 'unverifiable' },
  ])
  assert.equal(fourWay.n, 4)
  assert.equal(fourWay.exactMatchCount, 3)
  assert.equal(fourWay.exactAccuracy, 0.75)
  assert.equal(fourWay.matrix.partially_supported.unsupported, 1)
  assert.equal(fourWay.perClass.partially_supported.exact, 0)
})
