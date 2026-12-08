// run-silent-core.ts — node:test（TAP / Spec）与 Vitest 输出解析与防空跑判决核（tools/test/run-silent.ts 消费）。
// 禁止以 stdout 包含 PASS/0 退出码充数：必须实解析汇总计数，确保 executed_tests > 0、fail/cancelled == 0、skipped/todo == 0，
// 并剔除 Node 在 `--test-name-pattern` 零命中时仍计 pass=1 的空文件包装（`1..0` + `# Subtest: *.mjs` 或 spec 裸文件路径行）。

import { stripVTControlCharacters } from 'node:util'

const FILE_WRAPPER_RE = /^tests\/.*\.(?:spec|test)\.[mc]?[jt]s$/

/** node:test 汇总行的六个计数键（TAP `# key n` / Spec `ℹ key n` 共用同一组）。 */
const NODE_SUMMARY_KEYS = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'] as const
type NodeSummaryKey = (typeof NODE_SUMMARY_KEYS)[number]

/** 汇总键守卫——正则捕获面是 `string`，收窄到可索引的键联合。 */
function isNodeSummaryKey(value: string): value is NodeSummaryKey {
  return NODE_SUMMARY_KEYS.some(key => key === value)
}

/** node:test 汇总计数（TAP / Spec 各一份）。 */
type NodeSummaryTotals = Record<NodeSummaryKey, number>

/** Vitest 汇总计数。 */
interface VitestSummaryTotals {
  tests: number
  pass: number
  fail: number
  skipped: number
  todo: number
  fileFailed: number
}

/** 结构化解析结果（防空跑判决的输入）。 */
export interface ParsedTestOutput {
  format: 'mixed' | 'vitest' | 'tap' | 'spec' | 'unknown'
  hasSummary: boolean
  total: number
  pass: number
  fail: number
  cancelled: number
  skipped: number
  todo: number
  fileFailed: number
  emptyFileWrappers: number
  executedTests: number
  durationMs: number
}

/** 静默运行判决（解析计数 + 人读摘要行）。 */
export interface SilentRunVerdict extends ParsedTestOutput {
  ok: boolean
  reasons: string[]
  summaryLine: string
}

/**
 * 解析 node:test（TAP / Spec）及 Vitest 输出（允许同一日志包含多次或混合执行）。
 */
export function parseNodeTestOutput(output: string): ParsedTestOutput {
  const lines = String(output ?? '').split(/\r?\n/)
  let hasTapSummary = false
  let hasSpecSummary = false
  let hasVitestSummary = false
  const tapTotals: NodeSummaryTotals = { tests: 0, pass: 0, fail: 0, cancelled: 0, skipped: 0, todo: 0 }
  const specTotals: NodeSummaryTotals = { tests: 0, pass: 0, fail: 0, cancelled: 0, skipped: 0, todo: 0 }
  const vitestTotals: VitestSummaryTotals = { tests: 0, pass: 0, fail: 0, skipped: 0, todo: 0, fileFailed: 0 }

  let tapEmptyPlan = false
  let tapEmptyWrappers = 0
  let specEmptyWrappers = 0
  let lastDurationMs = 0

  for (const raw of lines) {
    const line = stripVTControlCharacters(raw).trimEnd()

    // TAP summary comments (# tests 12)
    let m = /^#\s+(tests|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$/.exec(line)
    if (m) {
      const key = m[1]
      const count = m[2]
      if (key !== undefined && count !== undefined && isNodeSummaryKey(key)) {
        hasTapSummary = true
        tapTotals[key] += Number(count)
      }
      continue;
    }
    m = /^#\s+duration_ms\s+([\d.]+)\s*$/.exec(line)
    if (m) {
      lastDurationMs += Number(m[1])
      continue;
    }

    // Spec summary lines (ℹ tests 12)
    m = /^ℹ\s+(tests|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$/.exec(line)
    if (m) {
      const key = m[1]
      const count = m[2]
      if (key !== undefined && count !== undefined && isNodeSummaryKey(key)) {
        hasSpecSummary = true
        specTotals[key] += Number(count)
      }
      continue;
    }
    m = /^ℹ\s+duration_ms\s+([\d.]+)\s*$/.exec(line)
    if (m) {
      lastDurationMs += Number(m[1])
      continue;
    }

    // Vitest summary lines (Test Files ..., Tests ..., Duration ...)
    m = /^\s*Test Files\s+(.+)$/.exec(line)
    if (m) {
      const totalsLine = m[1]
      const failedMatch = totalsLine === undefined ? null : /(\d+)\s+failed\b/.exec(totalsLine)
      const failedCount = failedMatch?.[1]
      if (failedCount !== undefined) vitestTotals.fileFailed += Number(failedCount)
      continue;
    }
    if (/^\s*Tests\s+no tests\s*$/.test(line)) {
      hasVitestSummary = true
      continue;
    }
    m = /^\s*Tests\s+((?:\d+\s+(?:failed|passed|expected fail|skipped|todo)(?:\s*\|\s*)?)+)\s*\((\d+)\)\s*$/.exec(line)
    if (m) {
      const parts = m[1]
      const totalText = m[2]
      if (parts === undefined || totalText === undefined) continue
      hasVitestSummary = true
      vitestTotals.tests += Number(totalText)
      for (const part of parts.split('|')) {
        const seg = /^\s*(\d+)\s+(failed|passed|expected fail|skipped|todo)\s*$/.exec(part)
        const segCount = seg?.[1]
        const segKind = seg?.[2]
        if (segCount === undefined || segKind === undefined) continue
        const count = Number(segCount)
        if (segKind === 'failed') vitestTotals.fail += count
        else if (segKind === 'passed' || segKind === 'expected fail') vitestTotals.pass += count
        else if (segKind === 'skipped') vitestTotals.skipped += count
        else if (segKind === 'todo') vitestTotals.todo += count
      }
      continue
    }
    m = /^\s*Duration\s+(?:(\d+)m\s+)?([\d.]+)(ms|s)(?:\s+\(.*\))?\s*$/.exec(line)
    if (m) {
      const mins = m[1] ? Number(m[1]) * 60_000 : 0
      const val = Number(m[2])
      lastDurationMs += mins + (m[3] === 'ms' ? val : val * 1000)
      continue;
    }

    // Node 22 `--test-name-pattern` 0-match TAP 特征：`1..0` 紧跟 `# Subtest: tests/xxx.test.mjs`
    if (line === '1..0') {
      tapEmptyPlan = true
      continue;
    }
    if (tapEmptyPlan) {
      const sub = /^#\s+Subtest:\s+(.+?)\s*$/.exec(line)
      const subName = sub?.[1]
      if (subName !== undefined && FILE_WRAPPER_RE.test(subName.trim())) {
        tapEmptyWrappers++
        tapEmptyPlan = false
        continue;
      }
      if (line.trim() !== '') tapEmptyPlan = false
    }

    // Node 22 `--test-name-pattern` 0-match Spec 特征：顶层 `✔ tests/xxx.test.mjs (123ms)`
    const specFilePass = /^✔\s+(tests\/[^\s()]+\.(?:spec|test)\.[mc]?[jt]s)\s+\([\d.]+m?s\)\s*$/.exec(line)
    if (specFilePass) {
      specEmptyWrappers++
    }
  }

  const hasNodeSummary = hasTapSummary || hasSpecSummary
  const nodeTotals = hasTapSummary ? tapTotals : specTotals
  const emptyFileWrappers = hasTapSummary ? tapEmptyWrappers : (hasSpecSummary ? specEmptyWrappers : 0)
  const nodeExecuted = hasNodeSummary ? Math.max(0, nodeTotals.pass + nodeTotals.fail + nodeTotals.cancelled - emptyFileWrappers) : 0
  const vitestExecuted = hasVitestSummary ? vitestTotals.pass + vitestTotals.fail : 0
  const total = (hasNodeSummary ? nodeTotals.tests : 0) + (hasVitestSummary ? vitestTotals.tests : 0)
  const pass = (hasNodeSummary ? nodeTotals.pass : 0) + (hasVitestSummary ? vitestTotals.pass : 0)
  const fail = (hasNodeSummary ? nodeTotals.fail : 0) + (hasVitestSummary ? vitestTotals.fail : 0)
  const cancelled = hasNodeSummary ? nodeTotals.cancelled : 0
  const skipped = (hasNodeSummary ? nodeTotals.skipped : 0) + (hasVitestSummary ? vitestTotals.skipped : 0)
  const todo = (hasNodeSummary ? nodeTotals.todo : 0) + (hasVitestSummary ? vitestTotals.todo : 0)
  const executedTests = nodeExecuted + vitestExecuted
  const format = hasVitestSummary && hasNodeSummary ? 'mixed'
    : hasVitestSummary ? 'vitest'
      : hasTapSummary ? 'tap'
        : hasSpecSummary ? 'spec'
          : 'unknown'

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
  }
}

/**
 * 依据退出码与结构化计数判定静默测试运行是否真实通过。
 */
export function evaluateSilentRun({ exitCode, output, label = 'tests' }: {
  exitCode: number | null
  output: string
  label?: string
}): SilentRunVerdict {
  const parsed = parseNodeTestOutput(output)
  const reasons: string[] = []

  if (exitCode !== 0) {
    reasons.push(`exit code ${String(exitCode)}`)
  }
  if (!parsed.hasSummary) {
    reasons.push('未解析到测试汇总计数（疑中途崩溃或非 node:test/vitest 输出）')
  } else {
    if (parsed.fail > 0 || parsed.cancelled > 0 || parsed.fileFailed > 0) {
      reasons.push(`fail=${parsed.fail}, cancelled=${parsed.cancelled}, fileFailed=${parsed.fileFailed}`)
    }
    if (parsed.skipped > 0 || parsed.todo > 0) {
      reasons.push(`存在跳过或未完成用例（skipped=${parsed.skipped}, todo=${parsed.todo}）`)
    }
    if (parsed.executedTests <= 0) {
      reasons.push(`executed_tests=0（0 用例空跑或过滤器零命中，wrappers=${parsed.emptyFileWrappers}）`)
    }
  }

  const ok = reasons.length === 0
  const secs = parsed.durationMs > 0 ? `${(parsed.durationMs / 1000).toFixed(2)}s` : ''
  const summaryLine = ok
    ? `PASS ${label}: ${parsed.executedTests} tests executed, 0 failed, 0 skipped${secs ? ` (${secs})` : ''}`
    : `FAIL ${label}: ${reasons.join('；')} (executed=${parsed.executedTests}, pass=${parsed.pass}, fail=${parsed.fail}, skipped=${parsed.skipped})`

  return {
    ok,
    reasons,
    summaryLine,
    ...parsed,
  }
}
