// run-silent-core.test.mjs — 验证 run-silent 防空跑、防跳过与真实 TAP/Spec 计数解析。
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSilentRun, parseNodeTestOutput } from '../../../checks/lib/test-infra/run-silent-core.mjs';

test('run-silent-core: 拦截 0 用例过滤命中与 empty file wrapper 假绿（TAP & Spec）', () => {
  const tapZero = [
    'TAP version 13',
    '1..0',
    '# Subtest: tests/checks/repo/wide-suppress.test.mjs',
    'ok 1 - tests/checks/repo/wide-suppress.test.mjs',
    '1..1',
    '# tests 1',
    '# pass 1',
    '# fail 0',
    '# cancelled 0',
    '# skipped 0',
    '# todo 0',
  ].join('\n');

  const specZero = [
    '✔ tests/checks/repo/wide-suppress.test.mjs (322.25ms)',
    'ℹ tests 1',
    'ℹ pass 1',
    'ℹ fail 0',
    'ℹ cancelled 0',
    'ℹ skipped 0',
    'ℹ todo 0',
  ].join('\n');

  for (const [kind, out] of [['TAP zero-match', tapZero], ['Spec zero-match', specZero]]) {
    const res = evaluateSilentRun({ exitCode: 0, output: out, label: kind });
    assert.equal(res.ok, false, `${kind} 即使 exit 0 也必须判红`);
    assert.equal(res.executedTests, 0, `${kind} executedTests 应为 0`);
    assert.match(res.summaryLine, /executed_tests=0/);
  }
});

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
  ].join('\n');
  const skippedRes = evaluateSilentRun({ exitCode: 0, output: skippedOut });
  assert.equal(skippedRes.ok, false);
  assert.match(skippedRes.summaryLine, /skipped=1/);

  const fakePassRes = evaluateSilentRun({ exitCode: 0, output: 'All PASS ok\n' });
  assert.equal(fakePassRes.ok, false);
  assert.match(fakePassRes.summaryLine, /未解析到 node:test 汇总/);
});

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
  ].join('\n');
  const parsed = parseNodeTestOutput(combined);
  assert.equal(parsed.executedTests, 12 + 8);
  const evalRes = evaluateSilentRun({ exitCode: 0, output: combined, label: 'suite' });
  assert.equal(evalRes.ok, true);
  assert.equal(evalRes.summaryLine, `PASS suite: ${parsed.executedTests} tests executed, 0 failed, 0 skipped (0.80s)`);
});
