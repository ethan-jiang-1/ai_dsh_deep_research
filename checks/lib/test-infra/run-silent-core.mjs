// run-silent-core.mjs — node:test（TAP / Spec）输出解析与防空跑判决核（tools/test/run-silent.mjs 消费）。
// 禁止以 stdout 包含 PASS/0 退出码充数：必须实解析汇总计数，确保 executed_tests > 0、fail/cancelled == 0、skipped/todo == 0，
// 并剔除 Node 22 在 `--test-name-pattern` 零命中时仍计 pass=1 的空文件包装（`1..0` + `# Subtest: *.mjs` 或 spec 裸文件路径行）。

const FILE_WRAPPER_RE = /^tests\/.*\.(?:spec|test)\.[mc]?[jt]s$/;

/**
 * 解析 node:test 输出（支持 TAP 与 Spec，允许同一日志包含多次连续 suite 执行）。
 * @param {string} output
 */
export function parseNodeTestOutput(output) {
  const lines = String(output ?? '').split(/\r?\n/);
  let hasTapSummary = false;
  let hasSpecSummary = false;
  const tapTotals = { tests: 0, pass: 0, fail: 0, cancelled: 0, skipped: 0, todo: 0 };
  const specTotals = { tests: 0, pass: 0, fail: 0, cancelled: 0, skipped: 0, todo: 0 };

  let tapEmptyPlan = false;
  let tapEmptyWrappers = 0;
  let specEmptyWrappers = 0;
  let lastDurationMs = 0;

  for (const raw of lines) {
    const line = raw.trimEnd();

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

  const format = hasTapSummary ? 'tap' : (hasSpecSummary ? 'spec' : 'unknown');
  const totals = hasTapSummary ? tapTotals : specTotals;
  const emptyFileWrappers = hasTapSummary ? tapEmptyWrappers : specEmptyWrappers;
  const executedTests = Math.max(0, totals.pass + totals.fail + totals.cancelled - emptyFileWrappers);

  return {
    format,
    hasSummary: hasTapSummary || hasSpecSummary,
    total: totals.tests,
    pass: totals.pass,
    fail: totals.fail,
    cancelled: totals.cancelled,
    skipped: totals.skipped,
    todo: totals.todo,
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
    reasons.push('未解析到 node:test 汇总计数（疑中途崩溃或非 node:test 输出）');
  } else {
    if (parsed.fail > 0 || parsed.cancelled > 0) {
      reasons.push(`fail=${parsed.fail}, cancelled=${parsed.cancelled}`);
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
