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
  buildPiAiJudgeOverlay,
  confusionMatrixMetrics,
  evaluateCalibrationDrift,
  evaluatePerCaseRegression,
  evaluateRubricInversion,
  normalizeJudgeVerdict,
  resolveHoldoutCasesPath,
  runJudgeCalibrationSelfChecks,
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
})
