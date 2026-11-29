// escape-ledger.mjs — 带分母的月度逃逸率台账校验与渲染纯核（R4）。
//
// 消费方：tests/checks/repo/escape-ledger.test.mjs。
// 规则：绝不单看缺陷绝对数（无分母无法判退化/改善）；每期月度窗口必须显式给出有效分母（commits / merged runs）、
// 分子（按 P0/P1/P2 严重级与失效归因拆解）、并与盘上 _backlog 缺陷卡实名样本对齐。
import { readdirSync as fsReaddirSync } from 'node:fs'
import { join } from 'node:path'

const SEVERITIES = ['P0', 'P1', 'P2']
const DRIFT_BUCKETS = ['runtime-boundary-gap', 'self-referential-or-mock', 'stale-sync-or-wiring', 'parser-or-edge-case']

function bugCardExists(root, bugId, readdirFn) {
  for (const rel of ['_backlog/bugs', '_backlog/_archived/fixed_bugs', '_backlog/_archived/suspended_bugs']) {
    try {
      const files = readdirFn(join(root, rel))
      if (files.some((name) => name.startsWith(`${bugId}-`) && name.endsWith('.md'))) return true
    } catch { /* ignore absent pool directory during custom unit injection */ }
  }
  return false
}

function sumBucket(obj, keys) {
  if (!obj || typeof obj !== 'object') return null
  let total = 0
  for (const k of keys) {
    const v = obj[k]
    if (!Number.isInteger(v) || v < 0) return null
    total += v
  }
  return total
}

/**
 * 校验逃逸率台账 JSON（fail-closed：零分母、负数、求和失配、非递增月份或悬空 BUG 号必红）。
 * @param {any} ledger
 * @param {{ root: string, readdirSync?: typeof fsReaddirSync }} opts
 * @returns {string[]}
 */
export function validateEscapeLedger(ledger, { root, readdirSync = fsReaddirSync }) {
  /** @type {string[]} */
  const problems = []
  if (!ledger || typeof ledger !== 'object' || ledger.version !== 1) {
    return ['escape-ledger version 必须为 1']
  }
  if (!Array.isArray(ledger.months) || ledger.months.length === 0) {
    return ['escape-ledger months 必须是非空数组']
  }
  let prevMonth = ''
  for (const row of ledger.months) {
    const month = String(row?.month ?? '')
    if (!/^\d{4}-\d{2}$/.test(month)) {
      problems.push(`month 格式非法：${JSON.stringify(row?.month)}`)
      continue
    }
    if (prevMonth !== '' && month <= prevMonth) {
      problems.push(`months 必须按 YYYY-MM 严格递增：${month} 出现在 ${prevMonth} 之后`)
    }
    prevMonth = month
    if (!Number.isInteger(row?.denominator) || row.denominator <= 0) {
      problems.push(`${month}: denominator 必须为正整数（禁止无分母逃逸统计），实得 ${JSON.stringify(row?.denominator)}`)
    }
    if (!Number.isInteger(row?.escapedBugs) || row.escapedBugs < 0) {
      problems.push(`${month}: escapedBugs 必须为非负整数，实得 ${JSON.stringify(row?.escapedBugs)}`)
      continue
    }
    const sevSum = sumBucket(row?.bySeverity, SEVERITIES)
    if (sevSum === null || sevSum !== row.escapedBugs) {
      problems.push(`${month}: bySeverity 求和（${String(sevSum)}）必须等于 escapedBugs（${String(row.escapedBugs)}）`)
    }
    const driftSum = sumBucket(row?.byFailureClass, DRIFT_BUCKETS)
    if (driftSum === null || driftSum !== row.escapedBugs) {
      problems.push(`${month}: byFailureClass 求和（${String(driftSum)}）必须等于 escapedBugs（${String(row.escapedBugs)}）`)
    }
    if (!Array.isArray(row?.sampleBugIds) || (row.escapedBugs > 0 && row.sampleBugIds.length === 0)) {
      problems.push(`${month}: escapedBugs > 0 时 sampleBugIds 不得为空`)
    } else {
      for (const id of row.sampleBugIds) {
        if (!/^BUG-\d{3,4}$/.test(String(id)) || !bugCardExists(root, String(id), readdirSync)) {
          problems.push(`${month}: sampleBugIds 含不存在的缺陷卡号 ${String(id)}`)
        }
      }
    }
  }
  return problems
}

/**
 * 汇总各月与累计逃逸率。
 * @param {{ denominatorKind?: string, months: Array<any> }} ledger
 */
export function summarizeEscapeLedger(ledger) {
  let totalDenominator = 0
  let totalEscaped = 0
  const months = ledger.months.map((row) => {
    const rate = row.escapedBugs / row.denominator
    totalDenominator += row.denominator
    totalEscaped += row.escapedBugs
    return {
      ...row,
      escapeRate: Number(rate.toFixed(4)),
      escapePct: `${(rate * 100).toFixed(1)}%`,
    }
  })
  return {
    denominatorKind: ledger.denominatorKind ?? 'commits',
    months,
    totalDenominator,
    totalEscaped,
    overallRate: totalDenominator > 0 ? Number((totalEscaped / totalDenominator).toFixed(4)) : 0,
  }
}

/**
 * 渲染与 JSON 台账逐字节同步的人读 Markdown 视图（遵守 count-free 与 doc-now-only）。
 * @param {{ denominatorKind?: string, notes?: string, months: Array<any> }} ledger
 * @returns {string}
 */
export function renderEscapeLedgerMarkdown(ledger) {
  const s = summarizeEscapeLedger(ledger)
  const lines = [
    '# 月度缺陷逃逸率台账（带分母指标）',
    '',
    '> 权威 JSON 数据源：[tests/fixtures/escape-ledger/ledger.json](../../tests/fixtures/escape-ledger/ledger.json)，校验回归：[escape-ledger.test.mjs](../../tests/checks/repo/escape-ledger.test.mjs)。本页随 JSON 同步更新，禁止无分母汇报绝对 BUG 数。',
    '',
    `- **分母口径**：\`${s.denominatorKind}\`（对应月度仓内 git 提交总量）`,
    `- **分子口径**：\`_backlog/bugs/\` + \`_backlog/_archived/fixed_bugs/\` 按建卡月份统计的有效缺陷卡数`,
    `- **累计比值**：\`${s.totalEscaped} / ${s.totalDenominator} = ${(s.overallRate * 100).toFixed(1)}%\``,
    '',
    '| 月份 | 分母（commits） | 逃逸总数 | 逃逸率（分子/分母） | P0 / P1 / P2 | 归因拆解（boundary / mock / sync / parser） | 溯源样本 |',
    '|---|---|---|---|---|---|---|',
  ]
  for (const m of s.months) {
    const sev = `${m.bySeverity.P0} / ${m.bySeverity.P1} / ${m.bySeverity.P2}`
    const fc = `${m.byFailureClass['runtime-boundary-gap']} / ${m.byFailureClass['self-referential-or-mock']} / ${m.byFailureClass['stale-sync-or-wiring']} / ${m.byFailureClass['parser-or-edge-case']}`
    const samples = m.sampleBugIds.join(', ')
    lines.push(`| ${m.month} | ${m.denominator} | ${m.escapedBugs} | ${m.escapePct} | ${sev} | ${fc} | ${samples} |`)
  }
  lines.push('', '## 观察备注', '', String(ledger.notes ?? '').trim(), '')
  return lines.join('\n')
}
