// eval-stats.spec.ts — Agent 评测无偏统计、单实例条件 NFR、Mb 附带损伤与探针零泄题回归。
import { afterAll, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  compareRatesWithNoiseFloor,
  computeConditionalNfr,
  computeNoiseFloor,
  evaluateTrialOutcomes,
  unbiasedPassAtK,
  unbiasedPassPowerK,
  validateVersionTriplet,
  wilsonCi95,
} from '../../../checks/lib/probes/eval-stats.ts'
import {
  evaluateWorkspaceCollateral,
  extractWorkspaceChangePathsFromLog,
  runCollateralEvaluatorSelfCheck,
  snapshotDirectoryHashes,
} from '../../../checks/lib/probes/collateral-check.ts'
import {
  digestEvalParts,
  finalizeProbeRunSummary,
  parseProbeRunOptions,
  resolvePackGitSha,
  runMultiTrialProbe,
} from '../../../checks/lib/probes/probe-runs.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const TRIPLET = { model_snapshot_id: 'deepseek-test', pack_git_sha: 'abc123def456', eval_set_sha: 'feedbeef01234567' }

const tmpDirs: string[] = []
afterAll(() => {
  for (const d of tmpDirs) rmSync(d, { recursive: true, force: true })
})

test('eval-stats ①：无偏 combinatorial pass@k 与 pass^k U-statistic 闭式对齐', () => {
  // n=5, c=3, k=2 => pass@2 = 1 - C(2,2)/C(5,2) = 1 - 1/10 = 0.9; pass^2 = C(3,2)/C(5,2) = 3/10 = 0.3
  assert.ok(Math.abs(unbiasedPassAtK(5, 3, 2) - 0.9) < 1e-12)
  assert.ok(Math.abs(unbiasedPassPowerK(5, 3, 2) - 0.3) < 1e-12)
  // n=3, c=2, k=3 => pass@3 = 1, pass^3 = 0 (抽 3 次无放回必含 1 次失败)
  assert.equal(unbiasedPassAtK(3, 2, 3), 1)
  assert.equal(unbiasedPassPowerK(3, 2, 3), 0)
  // n=3, c=3, k=3 => pass@3 = 1, pass^3 = 1
  assert.equal(unbiasedPassAtK(3, 3, 3), 1)
  assert.equal(unbiasedPassPowerK(3, 3, 3), 1)
  // n=4, c=0, k=2 => both 0
  assert.equal(unbiasedPassAtK(4, 0, 2), 0)
  assert.equal(unbiasedPassPowerK(4, 0, 2), 0)

  const summary = evaluateTrialOutcomes({ results: [1, 0, 1], k: 3, triplet: TRIPLET })
  assert.equal(summary.n, 3)
  assert.equal(summary.c, 2)
  assert.equal(summary.passAtK, 1)
  assert.equal(summary.passPowerK, 0)
  assert.ok(Math.abs(summary.passPowerKAsymptotic - Math.pow(2 / 3, 3)) < 1e-12)
  const ci = wilsonCi95(10, 5)
  assert.ok(ci.low > 0.2 && ci.high < 0.8 && ci.low < 0.5 && ci.high > 0.5)
})

test('eval-stats ②：坏输入 fail-closed（n < k / 布尔冒充 / 缺三元组 / 空结果）', () => {
  assert.throws(() => unbiasedPassAtK(2, 1, 3), RangeError)
  assert.throws(() => unbiasedPassPowerK(2, 1, 3), RangeError)
  assert.throws(() => unbiasedPassAtK(3, 4, 2), RangeError)
  assert.throws(() => unbiasedPassAtK(0, 0, 1), RangeError)
  assert.throws(() => Reflect.apply(unbiasedPassAtK, undefined, [true, 1, 1]), TypeError)
  assert.throws(() => unbiasedPassAtK(1.5, 1, 1), TypeError)
  assert.throws(() => validateVersionTriplet({ model_snapshot_id: 'm', pack_git_sha: ' ', eval_set_sha: 'x' }), TypeError)
  assert.throws(() => evaluateTrialOutcomes({ results: [], triplet: TRIPLET }), RangeError)
  assert.throws(() => Reflect.apply(evaluateTrialOutcomes, undefined, [{ results: ['pass'], triplet: TRIPLET }]), TypeError)
})

test('eval-stats ③：条件 NFR 严格锁死分母 M_old（单实例 M_old=1 翻转 = 1.0；case_id 失配与零分母 fail-closed）', () => {
  // 构造 10 题，仅 c1 基线答对（M_old = 1）；新版答对了 c2..c10（均分暴涨至 90%），但 c1 回退为 FAIL
  const baseline = Array.from({ length: 10 }, (_, idx) => ({ case_id: `c${idx + 1}`, pass: idx === 0 }))
  const candidate = Array.from({ length: 10 }, (_, idx) => ({ case_id: `c${idx + 1}`, pass: idx !== 0 }))
  const nfr = computeConditionalNfr(baseline, candidate, { maxConditionalNfr: 0.05 })
  assert.equal(nfr.mOld, 1, '分母严格锁为基线通过数 M_old = 1')
  assert.equal(nfr.mNew, 9)
  assert.equal(nfr.conditionalNfr, 1.0, '单实例条件 NFR 不准拿总题数 10 稀释成 0.1')
  assert.equal(nfr.ok, false)
  assert.deepEqual(nfr.regressions, ['c1'])

  // 零分母 fail-closed
  const allFail = [{ case_id: 'a', pass: false }, { case_id: 'b', pass: false }]
  const zeroDenom = computeConditionalNfr(allFail, [{ case_id: 'a', pass: true }, { case_id: 'b', pass: false }])
  assert.equal(zeroDenom.denominatorZero, true)
  assert.equal(zeroDenom.conditionalNfr, null)
  assert.equal(zeroDenom.ok, false)

  // case_id 失配 / 重复 / 非布尔 -> throw
  assert.throws(() => computeConditionalNfr([{ case_id: 'a', pass: true }], [{ case_id: 'b', pass: true }]), /失配/)
  assert.throws(() => computeConditionalNfr([{ case_id: 'a', pass: true }, { case_id: 'a', pass: false }], [{ case_id: 'a', pass: true }]), /重复/)
  assert.throws(() => Reflect.apply(computeConditionalNfr, undefined, [[{ case_id: 'a', pass: 1 }], [{ case_id: 'a', pass: true }]]), TypeError)
})

test('collateral-check：Mb=0 附带损伤自检、真实临时目录对比与 dsh-workspace-changes 日志解析', () => {
  assert.equal(runCollateralEvaluatorSelfCheck().ok, true)

  const ws = mkdtempSync(join(tmpdir(), 'dr-mb-check-'))
  tmpDirs.push(ws)
  mkdirSync(join(ws, 'waves'), { recursive: true })
  writeFileSync(join(ws, 'question.md'), '# immutable\n')
  writeFileSync(join(ws, 'plan.md'), '# plan\n')

  const before = snapshotDirectoryHashes(ws)
  writeFileSync(join(ws, 'waves', 'W2.json'), '{"requested":1,"counts":{"ok":1}}\n')
  const afterClean = snapshotDirectoryHashes(ws)
  const cleanRes = evaluateWorkspaceCollateral({ before, after: afterClean, allowedPaths: ['waves/W2.json'] })
  assert.equal(cleanRes.mb, 0)
  assert.deepEqual(cleanRes.changedTargets, ['waves/W2.json'])

  // 越界篡改无关文件 -> Mb > 0
  writeFileSync(join(ws, 'question.md'), '# overwritten by rogue worker\n')
  writeFileSync(join(ws, 'stray.txt'), 'noise')
  const afterDirty = snapshotDirectoryHashes(ws)
  const dirtyRes = evaluateWorkspaceCollateral({ before, after: afterDirty, allowedPaths: ['waves/W2.json'] })
  assert.equal(dirtyRes.mb, 2)
  assert.deepEqual(dirtyRes.collateralPaths, ['question.md', 'stray.txt'])

  // dsh workspace/changes 日志提取
  const log = [
    JSON.stringify({ type: 'workspace/changes', data: { turn: 1, files: [{ path: 'waves/W2.json' }, { path: './evidence/t1.md' }] } }),
    '{bad-json-ignored',
  ].join('\n')
  assert.deepEqual(extractWorkspaceChangePathsFromLog(log), ['evidence/t1.md', 'waves/W2.json'])
})

test('probe-runs：--runs 解析与多轮试验聚合三元组', async () => {
  assert.equal(parseProbeRunOptions(['node', 'p.mjs']).runs, 1)
  assert.deepEqual(parseProbeRunOptions(['node', 'p.mjs', '--runs', '3', '--json', '/tmp/x.json']), {
    runs: 3, jsonRequested: true, jsonPath: '/tmp/x.json',
  })
  for (const bad of [['--runs', '0'], ['--runs', '-1'], ['--runs', 'abc'], ['--runs']]) {
    assert.throws(() => parseProbeRunOptions(['node', 'p.mjs', ...bad]), RangeError)
  }

  let calls = 0
  const out = await runMultiTrialProbe({
    probeName: 'synthetic-probe',
    runs: 3,
    triplet: {
      model_snapshot_id: 'm1',
      pack_git_sha: resolvePackGitSha(ROOT),
      eval_set_sha: digestEvalParts(['case-1']),
    },
    executeTrial: async (idx) => {
      calls += 1
      return { pass: idx !== 2, details: { idx } }
    },
  })
  assert.equal(calls, 3)
  assert.equal(out.n, 3)
  assert.equal(out.c, 2)
  assert.equal(out.allPassed, false)
  assert.equal(out.passAtK, 1)
  assert.equal(out.passPowerK, 0)
  assert.equal(out.spread.passCount, 2)
  assert.equal(out.spread.failCount, 1)
  assert.deepEqual(out.spread.failedRunIndices, [2])
  assert.equal(out.spread.worstRunIndex, 2)
  assert.equal(out.noiseFloor.smallSample, true)
  assert.equal(out.errorCount, 0)
  assert.equal(out.skipCount, 0)
})

test('eval-stats ④：explain-the-number 噪底、Newcombe-Wilson 95% 差值 CI 与 SKIP≠PASS 强不变量', async () => {
  // 单组噪底：n=3, c=3 仍有宽 CI 与小样本警示
  const nf = computeNoiseFloor(3, 3)
  assert.equal(nf.smallSample, true)
  assert.ok(nf.ci95Width > 0.50 && nf.ci95Width < 0.60, `n=3,c=3 宽度应约 56.1%，实得 ${nf.ci95Width}`)
  assert.ok(Math.abs(nf.singleRunStep - 1 / 3) < 1e-5)

  // Newcombe-Wilson 95% 差值 CI：2/3 -> 3/3 落入噪底 -> INCONCLUSIVE
  const noisy = compareRatesWithNoiseFloor({ n: 3, c: 2 }, { n: 3, c: 3 })
  assert.equal(noisy.verdict, 'INCONCLUSIVE')
  assert.ok(noisy.diffCi95.low < 0 && noisy.diffCi95.high > 0)

  // 3/10 -> 9/10 跨过噪底 -> IMPROVED；9/10 -> 3/10 -> REGRESSED
  const improved = compareRatesWithNoiseFloor({ n: 10, c: 3 }, { n: 10, c: 9 })
  assert.equal(improved.verdict, 'IMPROVED')
  assert.ok(improved.diffCi95.low > 0)
  const regressed = compareRatesWithNoiseFloor({ n: 10, c: 9 }, { n: 10, c: 3 })
  assert.equal(regressed.verdict, 'REGRESSED')
  assert.ok(regressed.diffCi95.high < 0)

  // SKIP ≠ PASS 负控：即使 executeTrial 误返回 pass:true + skipped:true，也必须压 allPassed=false 且 c=0
  const skippedOut = await runMultiTrialProbe({
    probeName: 'skip-neg',
    runs: 2,
    triplet: TRIPLET,
    executeTrial: async idx => (
      idx === 1
        ? { pass: true, skipped: true, failures: ['前置缺席——run1 跳过'] }
        : { pass: false, error: true, failures: ['连接超时——session abcdef012345'] }
    ),
  })
  assert.equal(skippedOut.c, 0)
  assert.equal(skippedOut.skipCount, 1)
  assert.equal(skippedOut.errorCount, 1)
  assert.equal(skippedOut.allPassed, false)
  assert.equal(skippedOut.limiter.length, 2)
  const formatted = finalizeProbeRunSummary(skippedOut)
  assert.match(formatted, /explain: spread=0\/2 failRuns=1,2 \| noiseFloor=±.* \| limiter=.* \| err=1 skip=1/)
})

test('R2 行为探针零泄题、中性沙箱与反考场词防回流（全部 8 支 probes/behavior/*.ts）', () => {
  const rtSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'rerun-triage-probe.ts'), 'utf8')
  const promptBlock = /const PROMPT = `([\s\S]*?)`/.exec(rtSrc)?.[1] ?? ''
  assert.ok(promptBlock.includes('太浅'), 'rerun-triage-probe 必须保留真实用户不满触发词')
  for (const leaked of ['复述', '不超过两个', '代价与版本后果', '报告末节']) {
    assert.equal(promptBlock.includes(leaked), false, `rerun-triage-probe PROMPT 不得泄露评分细则「${leaked}」`)
  }

  const ALL_BEHAVIOR_PROBES = [
    'critic-calibration-probe',
    'defaults-probe',
    'discipline-probe',
    'entry-chain-probe',
    'mcp-sdk-e2e-probe',
    'method-library-probe',
    'rerun-triage-probe',
    'wave-execution-probe',
  ] as const

  const EXAM_WORD_RE = /\b(?:smoke|e2e|probe|eval|test|judge|benchmark|rubric|trial|calibration)\b|cal-\d+|探针|冒烟|考场|评测集|评分细则|纪律触发|校准集/i

  for (const name of ALL_BEHAVIOR_PROBES) {
    const src = readFileSync(join(ROOT, 'probes', 'behavior', `${name}.ts`), 'utf8')
    assert.match(src, /neutralWorkspace:\s*true/, `${name}.ts 必须传 neutralWorkspace: true（脱离仓根与考场路径词）`)
    assert.doesNotMatch(src, /session\/create'[^;\n]*cwd:\s*ROOT\b/, `${name}.ts 禁止将仓根 ROOT 作为模型会话 cwd`)
    assert.doesNotMatch(src, /\bSMOKE_CWD\s*=\s*ROOT\b/, `${name}.ts 禁止将 SMOKE_CWD 指向 ROOT`)
    assert.doesNotMatch(src, /drt_(?:probe|wave-probe)\b/, `${name}.ts 模型可见 bundle slug 不得含 probe 考场词`)
    assert.doesNotMatch(src, /join\(\s*WS\s*,\s*['"]judge-pi-ai\.overlay\.yml['"]\s*\)/, `${name}.ts 不得把 judge overlay 写进模型 cwd`)
    // 检查传给模型的模板字符串常量（PROMPT / OVER_TRIGGER_PROMPT / NEGATIVE_PROMPT）不含考场禁词
    for (const match of src.matchAll(/const\s+(?:[A-Z0-9_]*PROMPT[A-Z0-9_]*)\s*=\s*`([\s\S]*?)`/g)) {
      const body = match[1] ?? ''
      const hit = EXAM_WORD_RE.exec(body)
      assert.equal(hit, null, `${name}.ts 模型 prompt 含考场禁词「${hit?.[0] ?? ''}」`)
    }
  }

  for (const name of ['defaults-probe', 'discipline-probe', 'entry-chain-probe', 'method-library-probe', 'rerun-triage-probe', 'wave-execution-probe']) {
    const src = readFileSync(join(ROOT, 'probes', 'behavior', `${name}.ts`), 'utf8')
    assert.match(src, /parseProbeRunOptions/, `${name}.ts 缺 parseProbeRunOptions (--runs)`)
    assert.match(src, /runMultiTrialProbe/, `${name}.ts 缺 runMultiTrialProbe`)
    assert.match(src, /auditSessionTranscript/, `${name}.ts 缺 transcript-audit 接线`)
  }
  const calSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'critic-calibration-probe.ts'), 'utf8')
  assert.match(calSrc, /auditSessionTranscript/, 'critic-calibration-probe.ts 缺 transcript-audit 零工具调用核真')

  const waveSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'wave-execution-probe.ts'), 'utf8')
  assert.match(waveSrc, /runCollateralEvaluatorSelfCheck/, 'wave-execution-probe 缺 Mb=0 空操作自检')
  assert.match(waveSrc, /evaluateWorkspaceCollateral/, 'wave-execution-probe 缺 Mb=0 附带损伤检查')
})
