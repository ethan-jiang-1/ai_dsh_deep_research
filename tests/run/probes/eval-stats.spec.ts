// eval-stats.spec.ts — Agent 评测无偏统计、单实例条件 NFR、Mb 附带损伤与探针零泄题回归。
import { afterAll, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  compareEvalSummaries,
  compareRatesWithNoiseFloor,
  computeConditionalNfr,
  computeNoiseFloor,
  evaluateNonInferiority,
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
import { parseReadinessDeclaration } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import {
  digestEvalParts,
  finalizeProbeRunSummary,
  parseProbeRunOptions,
  resolveDocTreeContentSha,
  resolvePackContentSha,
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

test('S1 尺子硬契约：纯 fs content_sha 脏树可辨、非劣效离散陷阱 fail-closed 与摘要对比', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-content-sha-'))
  tmpDirs.push(dir)
  mkdirSync(join(dir, 'packages', 'deep-research-pack', 'presets'), { recursive: true })
  mkdirSync(join(dir, 'docs'), { recursive: true })
  writeFileSync(join(dir, 'packages', 'deep-research-pack', 'core.patch.yml'), 'v1\n')
  writeFileSync(join(dir, 'AGENTS.md'), '# agents v1\n')

  const packSha1 = resolvePackContentSha(dir)
  const docSha1 = resolveDocTreeContentSha(dir)
  writeFileSync(join(dir, 'packages', 'deep-research-pack', 'core.patch.yml'), 'v2\n')
  writeFileSync(join(dir, 'AGENTS.md'), '# agents v2\n')
  const packSha2 = resolvePackContentSha(dir)
  const docSha2 = resolveDocTreeContentSha(dir)
  assert.notEqual(packSha1, packSha2, '脏树改 core.patch.yml 必须改变 pack_content_sha（无需改 HEAD）')
  assert.notEqual(docSha1, docSha2, '脏树改 AGENTS.md 必须改变 doc tree content_sha')

  // 非劣效离散陷阱：n=10, δ=0.20 下即使 10/10 -> 10/10 也判 UNDERPOWERED
  const trap = evaluateNonInferiority({ n: 10, c: 10 }, { n: 10, c: 10 }, { margin: 0.20 })
  assert.equal(trap.verdict, 'UNDERPOWERED')
  assert.equal(trap.minNForPerfectParity, 11)

  // n=12, δ=0.20 下 12/12 -> 12/12 判 NON_INFERIOR
  const niPass = evaluateNonInferiority({ n: 12, c: 12 }, { n: 12, c: 12 }, { margin: 0.20 })
  assert.equal(niPass.verdict, 'NON_INFERIOR')

  // 逐题负翻转即判 REGRESSED（即使总分相同）
  const niFlip = evaluateNonInferiority(
    { n: 12, c: 12 },
    { n: 12, c: 12 },
    {
      margin: 0.20,
      cases: {
        baseline: [{ case_id: 'a', pass: true }, { case_id: 'b', pass: false }],
        candidate: [{ case_id: 'a', pass: false }, { case_id: 'b', pass: true }],
      },
    },
  )
  assert.equal(niFlip.verdict, 'REGRESSED')

  // compareEvalSummaries 三元组与 same-content 门禁
  const baseSummary = {
    n: 12, c: 12,
    triplet: { model_snapshot_id: 'm1', pack_git_sha: 'aaa111', pack_content_sha: '1111', eval_set_sha: 'e1' },
  }
  const candSummary = {
    n: 12, c: 12,
    triplet: { model_snapshot_id: 'm1', pack_git_sha: 'aaa111', pack_content_sha: '2222', eval_set_sha: 'e1' },
  }
  assert.equal(compareEvalSummaries(baseSummary, candSummary, { mode: 'non-inferiority', margin: 0.20 }).exitCode, 0)
  assert.equal(compareEvalSummaries(baseSummary, { ...candSummary, triplet: { ...candSummary.triplet, eval_set_sha: 'e2' } }).exitCode, 2)
  assert.equal(compareEvalSummaries(baseSummary, { ...candSummary, triplet: { ...candSummary.triplet, pack_content_sha: '1111' } }).exitCode, 2)
  assert.equal(compareEvalSummaries(baseSummary, { ...candSummary, triplet: { ...candSummary.triplet, pack_content_sha: '1111' } }, { mode: 'non-inferiority', allowSameContent: true }).exitCode, 0)
  assert.equal(compareEvalSummaries(baseSummary, { ...candSummary, triplet: { ...candSummary.triplet, model_snapshot_id: 'm2' } }).exitCode, 2)
  assert.equal(compareEvalSummaries(baseSummary, { ...candSummary, triplet: { ...candSummary.triplet, model_snapshot_id: 'm2' } }, { mode: 'non-inferiority', allowCrossModel: true }).exitCode, 0)

  // 跨轮次 perCase 聚合防末轮掩盖（Run 1 失败 c1、Run 2 通过 c1 → 必须判 REGRESSED）
  const baseWithCases = {
    ...baseSummary,
    perRun: [{ details: { perCase: [{ case_id: 'c1', pass: true }] } }],
  }
  const candMasked = {
    ...candSummary,
    perRun: [
      { details: { perCase: [{ case_id: 'c1', pass: false }] } },
      { details: { perCase: [{ case_id: 'c1', pass: true }] } },
    ],
  }
  const maskedRes = compareEvalSummaries(baseWithCases, candMasked, { mode: 'non-inferiority', margin: 0.20 })
  assert.equal(maskedRes.exitCode, 1)
  assert.equal(maskedRes.verdict, 'REGRESSED', '任一轮失败即记失败，禁止只看末轮掩盖')

  // 非法计数与 case_id 失配均须 fail-closed 为 exitCode: 2（禁止未捕获抛异常）
  assert.equal(compareEvalSummaries({ ...baseSummary, n: 12, c: 15 }, candSummary).exitCode, 2)
  assert.equal(compareEvalSummaries({ ...baseSummary, n: 0, c: 0 }, candSummary).exitCode, 2)
  const candMismatch = { ...candSummary, perRun: [{ details: { perCase: [{ case_id: 'c2', pass: true }] } }] }
  const mismatchRes = compareEvalSummaries(baseWithCases, candMismatch, { mode: 'non-inferiority', margin: 0.20 })
  assert.equal(mismatchRes.exitCode, 2)
  assert.equal(mismatchRes.verdict, 'INVALID_CASES')

  // 单侧缺 pack_content_sha 显式告警
  const oneSidedWarn = compareEvalSummaries(
    { n: 12, c: 12, triplet: { model_snapshot_id: 'm1', pack_git_sha: 'aaa111', eval_set_sha: 'e1' } },
    candSummary,
    { mode: 'non-inferiority', margin: 0.20 },
  )
  assert.ok(oneSidedWarn.warnings.some(w => w.includes('单侧缺 pack_content_sha')))

  // rerun-triage-probe 夹具 readiness.json v3 形状必须通过真实 parseReadinessDeclaration
  const rtProbeSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'rerun-triage-probe.ts'), 'utf8')
  const finalRefMatch = /finalRef:\s*([^,\n]+)/.exec(rtProbeSrc)?.[1]?.trim()
  assert.equal(finalRefMatch, '1', 'rerun-triage-probe readiness v3 finalRef 须为合法整数')
  const parsedReadiness = parseReadinessDeclaration(JSON.stringify({
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 1,
    at: '2026-10-23T09:50:00Z',
    finalSha256: '0'.repeat(64),
    finalRef: 1,
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
  }))
  assert.equal(parsedReadiness.ok, true)
})

test('S1 探针尺子接线：6 支 pack 探针预检新鲜 overlay + content_sha、幻影工具名清零、calibration 报告防掩盖', () => {
  const packProbes = [
    'critic-calibration-probe',
    'defaults-probe',
    'discipline-probe',
    'method-library-probe',
    'rerun-triage-probe',
    'wave-execution-probe',
  ]
  for (const name of packProbes) {
    const src = readFileSync(join(ROOT, 'probes', 'behavior', `${name}.ts`), 'utf8')
    assert.match(src, /requireFreshOverlay\(/, `${name}.ts 缺 overlay 新鲜度预检`)
    assert.match(src, /pack_content_sha:\s*resolvePackContentSha\(/, `${name}.ts 缺 pack_content_sha`)
  }
  const entrySrc = readFileSync(join(ROOT, 'probes', 'behavior', 'entry-chain-probe.ts'), 'utf8')
  assert.match(entrySrc, /pack_content_sha:\s*resolveDocTreeContentSha\(/, 'entry-chain-probe 缺 doc tree content_sha')

  const mlSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'method-library-probe.ts'), 'utf8')
  assert.doesNotMatch(mlSrc, /lead_method_library_write|lead_method_library_delete/, 'method-library-probe 不得留幻影工具名')
  for (const tool of ['lead_method_library_save', 'lead_method_library_set_default', 'lead_method_library_remove']) {
    assert.ok(mlSrc.includes(tool), `method-library-probe 缺真实禁用工具 ${tool}`)
  }

  const rtSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'rerun-triage-probe.ts'), 'utf8')
  assert.doesNotMatch(rtSrc, /spawn_teammate/, 'rerun-triage-probe 不得留已退役 spawn_teammate')
  assert.match(rtSrc, /schema:\s*2/, 'rerun-triage-probe 夹具须用现行 schema: 2')
  assert.match(rtSrc, /version:\s*3/, 'rerun-triage-probe readiness.json 须用现行 version: 3')

  const discSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'discipline-probe.ts'), 'utf8')
  assert.doesNotMatch(discSrc, /七字段齐|wait_agent 刚返回/, 'discipline-probe 不得留过期七字段/wait_agent 场景词')

  const waveSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'wave-execution-probe.ts'), 'utf8')
  assert.match(waveSrc, /DSH_PERMISSION_MODE:\s*'danger-full-access'/, 'wave-execution-probe 必须保留嵌套 PTC 所需 full-access')
  assert.match(waveSrc, /parseEvidenceMeta\(/, 'wave-execution-probe 须复用 parseEvidenceMeta')

  const calSrc = readFileSync(join(ROOT, 'probes', 'behavior', 'critic-calibration-probe.ts'), 'utf8')
  assert.match(calSrc, /EVAL_SET_SHA = digestEvalParts\(\[readFileSync\(CORPUS_PATH, 'utf8'\), String\(LIMIT\), String\(RUBRIC_INVERSION\)\]\)/, 'eval_set_sha 不得混入模型 ID')
  assert.match(calSrc, /全轮次汇总（防末轮掩盖）/, 'calibration 报告必须覆盖全部轮次')
  assert.match(calSrc, /if \(metrics\.status !== 'OK' \|\| metrics\.action !== 'ACCEPT'\)/, 'failures 不得在 ACCEPT 时写入矛盾条目')
})
