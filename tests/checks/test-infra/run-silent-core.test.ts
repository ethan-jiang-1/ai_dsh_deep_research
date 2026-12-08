// run-silent-core.test.mjs — 验证 run-silent 防空跑、防跳过与真实 TAP/Spec 计数解析。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { evaluateSilentRun, parseNodeTestOutput } from '../../../checks/lib/test-infra/run-silent-core.mjs'

test('run-silent-core: 拦截 0 用例过滤命中与 empty file wrapper 假绿（TAP & Spec）', () => {
  const tapZero = [
    'TAP version 13',
    '1..0',
    '# Subtest: tests/checks/repo/wide-suppress.test.ts',
    'ok 1 - tests/checks/repo/wide-suppress.test.ts',
    '1..1',
    '# tests 1',
    '# pass 1',
    '# fail 0',
    '# cancelled 0',
    '# skipped 0',
    '# todo 0',
  ].join('\n')

  const specZero = [
    '✔ tests/checks/repo/wide-suppress.test.ts (322.25ms)',
    'ℹ tests 1',
    'ℹ pass 1',
    'ℹ fail 0',
    'ℹ cancelled 0',
    'ℹ skipped 0',
    'ℹ todo 0',
  ].join('\n')

  const cases: ReadonlyArray<[string, string]> = [['TAP zero-match', tapZero], ['Spec zero-match', specZero]]
  for (const [kind, out] of cases) {
    const res = evaluateSilentRun({ exitCode: 0, output: out, label: kind })
    assert.equal(res.ok, false, `${kind} 即使 exit 0 也必须判红`)
    assert.equal(res.executedTests, 0, `${kind} executedTests 应为 0`)
    assert.match(res.summaryLine, /executed_tests=0/)
  }
})

test('run-silent-core: 拦截 skipped > 0 与无汇总文本输出（即使含 PASS 字样且 exit 0）', () => {
  const skippedOut = [
    '✔ ok (1.2ms)',
    '﹣ sk (0.1ms) # SKIP',
    'ℹ tests 2',
    'ℹ pass 1',
    'ℹ fail 0',
    'ℹ cancelled 0',
    'ℹ skipped 1',
    'ℹ todo 0',
  ].join('\n')
  const skippedRes = evaluateSilentRun({ exitCode: 0, output: skippedOut })
  assert.equal(skippedRes.ok, false)
  assert.match(skippedRes.summaryLine, /skipped=1/)

  const fakePassRes = evaluateSilentRun({ exitCode: 0, output: 'All PASS ok\n' })
  assert.equal(fakePassRes.ok, false)
  assert.match(fakePassRes.summaryLine, /未解析到测试汇总/)
})

test('run-silent-core: 聚合多轮 spec/checks 输出并产出单行 PASS 摘要', () => {
  const combined = [
    '✔ contract test A (2.0ms)',
    'ℹ tests 12',
    'ℹ pass 12',
    'ℹ fail 0',
    'ℹ cancelled 0',
    'ℹ skipped 0',
    'ℹ todo 0',
    'ℹ duration_ms 500',
    '✔ repo test B (3.0ms)',
    'ℹ tests 8',
    'ℹ pass 8',
    'ℹ fail 0',
    'ℹ cancelled 0',
    'ℹ skipped 0',
    'ℹ todo 0',
    'ℹ duration_ms 300',
  ].join('\n')
  const parsed = parseNodeTestOutput(combined)
  assert.equal(parsed.executedTests, 12 + 8)
  const evalRes = evaluateSilentRun({ exitCode: 0, output: combined, label: 'suite' })
  assert.equal(evalRes.ok, true)
  assert.equal(evalRes.summaryLine, `PASS suite: ${parsed.executedTests} tests executed, 0 failed, 0 skipped (0.80s)`)
})

test('run-silent-core: 解析 Vitest 输出（含 ANSI、mixed node:test + Vitest、failed/skipped/todo/no tests 必红）', () => {
  const nPassed = 12
  const nTotal = 5 + nPassed
  const vitestPass = [
    ' \u001b[32m✓\u001b[39m spec tests/pack/foo.spec.ts (2' + ' tests) 14ms',
    ' \u001b[2mTest Files\u001b[22m  \u001b[1m\u001b[32m1 passed\u001b[39m\u001b[22m \u001b[90m(1)\u001b[39m',
    `      \u001b[2mTests\u001b[22m  \u001b[1m\u001b[32m${nPassed} passed\u001b[39m\u001b[22m \u001b[90m(${nPassed})\u001b[39m`,
    '   \u001b[2mDuration\u001b[22m  1.25s (transform 100ms, setup 0ms, import 200ms, tests 14ms, environment 0ms)',
  ].join('\n')
  const passRes = evaluateSilentRun({ exitCode: 0, output: vitestPass, label: 'vitest-ok' })
  assert.equal(passRes.ok, true)
  assert.equal(passRes.executedTests, nPassed)
  assert.equal(passRes.format, 'vitest')
  assert.equal(passRes.summaryLine, `PASS vitest-ok: ${nPassed} ` + 'tests executed, 0 failed, 0 skipped (1.25s)')

  const mixed = [
    'ℹ tests 5',
    'ℹ pass 5',
    'ℹ fail 0',
    'ℹ cancelled 0',
    'ℹ skipped 0',
    'ℹ todo 0',
    'ℹ duration_ms 250',
    vitestPass,
  ].join('\n')
  const mixRes = evaluateSilentRun({ exitCode: 0, output: mixed, label: 'mixed' })
  assert.equal(mixRes.ok, true)
  assert.equal(mixRes.format, 'mixed')
  assert.equal(mixRes.executedTests, nTotal)
  assert.equal(mixRes.summaryLine, `PASS mixed: ${nTotal} ` + 'tests executed, 0 failed, 0 skipped (1.50s)')

  const badCases: ReadonlyArray<[string, string]> = [
    ['vitest-no-tests', ' Test Files  1 failed (1)\n      Tests  no tests\n   Duration  450ms\n'],
    ['vitest-skipped', ' Test Files  1 passed (1)\n      Tests  10 passed | 1 skipped (11)\n   Duration  500ms\n'],
    ['vitest-todo', ' Test Files  1 passed (1)\n      Tests  10 passed | 1 todo (11)\n   Duration  500ms\n'],
    ['vitest-failed', ' Test Files  1 failed (1)\n      Tests  1 failed | 10 passed (11)\n   Duration  500ms\n'],
  ]
  for (const [label, out] of badCases) {
    const res = evaluateSilentRun({ exitCode: 0, output: out, label })
    assert.equal(res.ok, false, `${label} 即使 exit 0 也必须判红`)
  }
})
