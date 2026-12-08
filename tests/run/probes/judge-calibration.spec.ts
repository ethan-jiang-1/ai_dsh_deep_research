// judge-calibration.spec.mjs — Critic 生产评委校准核（TPR/TNR/leniency/Youden J + ΔJ/ΔTPR/ΔTNR 防抵消门禁 + dsh-llm-pi-ai 路由配置）回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_CALIBRATION_THRESHOLDS,
  agrestiCoullCi95,
  buildPiAiJudgeOverlay,
  confusionMatrixMetrics,
  evaluateCalibrationDrift,
  normalizeJudgeVerdict,
  runJudgeCalibrationSelfChecks,
} from '../../../checks/lib/probes/judge-calibration.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CORPUS_PATH = join(ROOT, 'tests', 'fixtures', 'critic-calibration', 'cases.json')

interface CorpusCase {
  case_id: string
  source_bundle?: string
  expected_verdict: unknown
  expected_reject: boolean
  claim_text: string
  fetched_source_text: string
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
