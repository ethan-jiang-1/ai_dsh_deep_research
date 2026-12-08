// run-silent-core.mjs — node:test（TAP / Spec）与 Vitest 输出解析与防空跑判决核（tools/test/run-silent.mjs 消费）。
// 禁止以 stdout 包含 PASS/0 退出码充数：必须实解析汇总计数，确保 executed_tests > 0、fail/cancelled == 0、skipped/todo == 0，
// 并剔除 Node 在 `--test-name-pattern` 零命中时仍计 pass=1 的空文件包装（`1..0` + `# Subtest: *.mjs` 或 spec 裸文件路径行）。

import { stripVTControlCharacters } from 'node:util';

const FILE_WRAPPER_RE = /^tests\/.*\.(?:spec|test)\.[mc]?[jt]s$/;

/**
 * 解析 node:test（TAP / Spec）及 Vitest 输出（允许同一日志包含多次或混合执行）。
 * @param {string} output
 */
export function parseNodeTestOutput(output) {
  const lines = String(output ?? '').split(/\r?\n/);
  let hasTapSummary = false;
  let hasSpecSummary = false;
  let hasVitestSummary = false;
  const tapTotals = { tests: 0, pass: 0, fail: 0, cancelled: 0, skipped: 0, todo: 0 };
  const specTotals = { tests: 0, pass: 0, fail: 0, cancelled: 0, skipped: 0, todo: 0 };
  const vitestTotals = { tests: 0, pass: 0, fail: 0, skipped: 0, todo: 0, fileFailed: 0 };

  let tapEmptyPlan = false;
  let tapEmptyWrappers = 0;
  let specEmptyWrappers = 0;
  let lastDurationMs = 0;

  for (const raw of lines) {
    const line = stripVTControlCharacters(raw).trimEnd();

    // TAP summary comments (# tests 12)
    let m = /^#\s+(tests|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$/.exec(line);
    if (m) {
      hasTapSummary = true;
      tapTotals[m[1]] += Number(m[2]);
      continue;
    }
    m = /^#\s+duration_ms\s+([\d.]+)\s*$/.exec(line);
    if (m) {
      lastDurationMs += Number(m[1]);
      continue;
    }

    // Spec summary lines (ℹ tests 12)
    m = /^ℹ\s+(tests|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$/.exec(line);
    if (m) {
      hasSpecSummary = true;
      specTotals[m[1]] += Number(m[2]);
      continue;
    }
    m = /^ℹ\s+duration_ms\s+([\d.]+)\s*$/.exec(line);
    if (m) {
      lastDurationMs += Number(m[1]);
      continue;
    }

    // Vitest summary lines (Test Files ..., Tests ..., Duration ...)
    m = /^\s*Test Files\s+(.+)$/.exec(line);
    if (m) {
      const failedMatch = /(\d+)\s+failed\b/.exec(m[1]);
      if (failedMatch) vitestTotals.fileFailed += Number(failedMatch[1]);
      continue;
    }
    if (/^\s*Tests\s+no tests\s*$/.test(line)) {
      hasVitestSummary = true;
      continue;
    }
    m = /^\s*Tests\s+((?:\d+\s+(?:failed|passed|expected fail|skipped|todo)(?:\s*\|\s*)?)+)\s*\((\d+)\)\s*$/.exec(line);
    if (m) {
      hasVitestSummary = true;
      vitestTotals.tests += Number(m[2]);
      for (const part of m[1].split('|')) {
        const seg = /^\s*(\d+)\s+(failed|passed|expected fail|skipped|todo)\s*$/.exec(part);
        if (!seg) continue;
        const count = Number(seg[1]);
        if (seg[2] === 'failed') vitestTotals.fail += count;
        else if (seg[2] === 'passed' || seg[2] === 'expected fail') vitestTotals.pass += count;
        else if (seg[2] === 'skipped') vitestTotals.skipped += count;
        else if (seg[2] === 'todo') vitestTotals.todo += count;
      }
      continue;
    }
    m = /^\s*Duration\s+(?:(\d+)m\s+)?([\d.]+)(ms|s)(?:\s+\(.*\))?\s*$/.exec(line);
    if (m) {
      const mins = m[1] ? Number(m[1]) * 60_000 : 0;
      const val = Number(m[2]);
      lastDurationMs += mins + (m[3] === 'ms' ? val : val * 1000);
      continue;
    }

    // Node 22 `--test-name-pattern` 0-match TAP 特征：`1..0` 紧跟 `# Subtest: tests/xxx.test.mjs`
    if (line === '1..0') {
      tapEmptyPlan = true;
      continue;
    }
    if (tapEmptyPlan) {
      const sub = /^#\s+Subtest:\s+(.+?)\s*$/.exec(line);
      if (sub && FILE_WRAPPER_RE.test(sub[1].trim())) {
        tapEmptyWrappers++;
        tapEmptyPlan = false;
        continue;
      }
      if (line.trim() !== '') tapEmptyPlan = false;
    }

    // Node 22 `--test-name-pattern` 0-match Spec 特征：顶层 `✔ tests/xxx.test.mjs (123ms)`
    const specFilePass = /^✔\s+(tests\/[^\s()]+\.(?:spec|test)\.[mc]?[jt]s)\s+\([\d.]+m?s\)\s*$/.exec(line);
    if (specFilePass) {
      specEmptyWrappers++;
    }
  }

  const hasNodeSummary = hasTapSummary || hasSpecSummary;
  const nodeTotals = hasTapSummary ? tapTotals : specTotals;
  const emptyFileWrappers = hasTapSummary ? tapEmptyWrappers : (hasSpecSummary ? specEmptyWrappers : 0);
  const nodeExecuted = hasNodeSummary ? Math.max(0, nodeTotals.pass + nodeTotals.fail + nodeTotals.cancelled - emptyFileWrappers) : 0;
  const vitestExecuted = hasVitestSummary ? vitestTotals.pass + vitestTotals.fail : 0;
  const total = (hasNodeSummary ? nodeTotals.tests : 0) + (hasVitestSummary ? vitestTotals.tests : 0);
  const pass = (hasNodeSummary ? nodeTotals.pass : 0) + (hasVitestSummary ? vitestTotals.pass : 0);
  const fail = (hasNodeSummary ? nodeTotals.fail : 0) + (hasVitestSummary ? vitestTotals.fail : 0);
  const cancelled = hasNodeSummary ? nodeTotals.cancelled : 0;
  const skipped = (hasNodeSummary ? nodeTotals.skipped : 0) + (hasVitestSummary ? vitestTotals.skipped : 0);
  const todo = (hasNodeSummary ? nodeTotals.todo : 0) + (hasVitestSummary ? vitestTotals.todo : 0);
  const executedTests = nodeExecuted + vitestExecuted;
  const format = hasVitestSummary && hasNodeSummary ? 'mixed'
    : hasVitestSummary ? 'vitest'
    : hasTapSummary ? 'tap'
    : hasSpecSummary ? 'spec'
    : 'unknown';

  return {
    format,
    hasSummary: hasNodeSummary || hasVitestSummary,
    total,
    pass,
    fail,
    cancelled,
    skipped,
    todo,
    fileFailed: vitestTotals.fileFailed,
    emptyFileWrappers,
    executedTests,
    durationMs: lastDurationMs,
  };
}

/**
 * 依据退出码与结构化计数判定静默测试运行是否真实通过。
 * @param {{ exitCode: number | null, output: string, label?: string }} input
 */
export function evaluateSilentRun({ exitCode, output, label = 'tests' }) {
  const parsed = parseNodeTestOutput(output);
  const reasons = [];

  if (exitCode !== 0) {
    reasons.push(`exit code ${String(exitCode)}`);
  }
  if (!parsed.hasSummary) {
    reasons.push('未解析到测试汇总计数（疑中途崩溃或非 node:test/vitest 输出）');
  } else {
    if (parsed.fail > 0 || parsed.cancelled > 0 || parsed.fileFailed > 0) {
      reasons.push(`fail=${parsed.fail}, cancelled=${parsed.cancelled}, fileFailed=${parsed.fileFailed}`);
    }
    if (parsed.skipped > 0 || parsed.todo > 0) {
      reasons.push(`存在跳过或未完成用例（skipped=${parsed.skipped}, todo=${parsed.todo}）`);
    }
    if (parsed.executedTests <= 0) {
      reasons.push(`executed_tests=0（0 用例空跑或过滤器零命中，wrappers=${parsed.emptyFileWrappers}）`);
    }
  }

  const ok = reasons.length === 0;
  const secs = parsed.durationMs > 0 ? `${(parsed.durationMs / 1000).toFixed(2)}s` : '';
  const summaryLine = ok
    ? `PASS ${label}: ${parsed.executedTests} tests executed, 0 failed, 0 skipped${secs ? ` (${secs})` : ''}`
    : `FAIL ${label}: ${reasons.join('；')} (executed=${parsed.executedTests}, pass=${parsed.pass}, fail=${parsed.fail}, skipped=${parsed.skipped})`;

  return {
    ok,
    reasons,
    summaryLine,
    ...parsed,
  };
}
