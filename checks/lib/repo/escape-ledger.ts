// escape-ledger.ts — 带分母的月度逃逸率台账校验与渲染纯核（R4）。
//
// 消费方：tests/checks/repo/escape-ledger.test.ts。
// 规则：绝不单看缺陷绝对数（无分母无法判退化/改善）；每期月度窗口必须显式给出有效分母（commits / merged runs）、
// 分子（按 P0/P1/P2 严重级与失效归因拆解）、并与盘上 _backlog 缺陷卡实名样本对齐。
import { readdirSync as fsReaddirSync } from 'node:fs'
import { join } from 'node:path'
import { isRecord } from '../shared/unknown-readers.ts'
import { type BacklogArchiveLedger, BUG_ID_EXACT_RE, isBugIdPruned, loadBacklogLedger } from './backlog-archive-ledger.ts'

const SEVERITIES = ['P0', 'P1', 'P2']
const DRIFT_BUCKETS = ['runtime-boundary-gap', 'self-referential-or-mock', 'stale-sync-or-wiring', 'parser-or-edge-case']

/** 月度窗口（台账 JSON 的一行）：分母 + 分子 + 两个必须与分子对齐的拆解桶。 */
export interface EscapeLedgerMonth {
  month: string
  denominator: number
  escapedBugs: number
  bySeverity: Record<string, number>
  byFailureClass: Record<string, number>
  sampleBugIds: string[]
}

/** 逃逸率台账 JSON（形状 = `tests/fixtures/escape-ledger/ledger.json`）。 */
export interface EscapeLedgerData {
  version: number
  denominatorKind?: string | undefined
  notes?: string | undefined
  months: EscapeLedgerMonth[]
}

/** 校验注入项：仓根 + 可替身 readdir（单测注入缺席目录/定制池）+ 时钟（单测注入固定日，避免依赖真实时间）。 */
export interface EscapeLedgerIo {
  root: string
  readdirSync?: typeof fsReaddirSync | undefined
  /** 判新鲜度的「今天」（缺省 = 真实时钟；单测注入固定值保持确定性）。 */
  now?: Date | undefined
  /** 最新窗口月末距今允许的最大天数（缺省 = 45：给一个月补记余量，又不至于烂到季度）。 */
  maxAgeDays?: number | undefined
  /** 可选冷归档账本（缺省自动读取 `_backlog/_archived/ledger.json`；单测可显式注入）。 */
  archiveLedger?: BacklogArchiveLedger | null | undefined
}

/** 新鲜度上限（天）：自最新月度窗口的**月末**起算。45 而非 31 —— 月中写半月窗口是合法形态。 */
export const ESCAPE_LEDGER_MAX_AGE_DAYS = 45

/**
 * `YYYY-MM` 的月末瞬间（UTC 当月最后一天 23:59:59.999）；格式或月份非法 → null（由格式用例另行报红）。
 */
function monthEndOf(month: string): Date | null {
  const matched = /^(\d{4})-(\d{2})$/.exec(month)
  if (matched === null) return null
  const year = Number(matched[1])
  const monthIndex = Number(matched[2])
  if (monthIndex < 1 || monthIndex > 12) return null
  return new Date(Date.UTC(year, monthIndex, 1) - 1)
}

/** 汇总后的月度行（原样字段 + 逃逸率/百分比）。 */
export interface EscapeLedgerMonthSummary extends EscapeLedgerMonth {
  escapeRate: number
  escapePct: string
}

/** 汇总结果（月度 + 累计；累计分母 > 0 才有 rate，否则 0）。 */
export interface EscapeLedgerSummary {
  denominatorKind: string
  months: EscapeLedgerMonthSummary[]
  totalDenominator: number
  totalEscaped: number
  overallRate: number
}

/** 本轮缺陷卡是否盘上在场或已在冷账本登记（`<id>-*.md` ∪ `ledger.prunedIds.fixed_bugs`）。 */
function bugCardExists(
  root: string,
  bugId: string,
  readdirFn: typeof fsReaddirSync,
  archiveLedger: BacklogArchiveLedger | null,
): boolean {
  for (const rel of ['_backlog/bugs', '_backlog/_archived/fixed_bugs', '_backlog/_archived/suspended_bugs']) {
    try {
      const files = readdirFn(join(root, rel))
      if (files.some(name => name.startsWith(`${bugId}-`) && name.endsWith('.md'))) return true
    } catch { /* ignore absent pool directory during custom unit injection */ }
  }
  return isBugIdPruned(archiveLedger, bugId)
}

/** 拆解桶求和（任一键缺失/非整数/负数 = null：fail-closed，不把缺桶当 0）。 */
function sumBucket(obj: unknown, keys: readonly string[]): number | null {
  if (!isRecord(obj)) return null
  let total = 0
  for (const k of keys) {
    const v = obj[k]
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return null
    total += v
  }
  return total
}

/**
 * 校验逃逸率台账 JSON（fail-closed：零分母、负数、求和失配、非递增月份或悬空 BUG 号必红）。
 * @param ledger 待校验台账（不可信 JSON，逐字段判类型）
 * @param io root + readdir 注入 + 时钟/时效上限（缺省 = 真实时钟与 45 天）
 * @returns 问题清单（空 = 通过）
 */
export function validateEscapeLedger(ledger: unknown, io: EscapeLedgerIo): string[] {
  const { root, readdirSync = fsReaddirSync } = io
  let archiveLedger = io.archiveLedger ?? null
  if (io.archiveLedger === undefined) {
    const ledgerState = loadBacklogLedger(root)
    if (ledgerState.exists && ledgerState.problems.length > 0) return [...ledgerState.problems]
    archiveLedger = ledgerState.ledger
  }
  const problems: string[] = []
  if (!isRecord(ledger) || ledger.version !== 1) {
    return ['escape-ledger version 必须为 1']
  }
  if (!Array.isArray(ledger.months) || ledger.months.length === 0) {
    return ['escape-ledger months 必须是非空数组']
  }
  // `Array.isArray` 收窄成 any[]；落成 unknown[] 再逐行 isRecord 收窄，避免 any 顺流到后续判断。
  const months: readonly unknown[] = ledger.months
  let prevMonth = ''
  for (const row of months) {
    const r: Record<string, unknown> = isRecord(row) ? row : {}
    // 字段读：非字符串月份按空串进格式判据（对象不落 `[object Object]`）。
    const month = typeof r.month === 'string' ? r.month : ''
    if (!/^\d{4}-\d{2}$/.test(month)) {
      problems.push(`month 格式非法：${JSON.stringify(r.month)}`)
      continue
    }
    if (prevMonth !== '' && month <= prevMonth) {
      problems.push(`months 必须按 YYYY-MM 严格递增：${month} 出现在 ${prevMonth} 之后`)
    }
    prevMonth = month
    const denominator = r.denominator
    if (typeof denominator !== 'number' || !Number.isInteger(denominator) || denominator <= 0) {
      problems.push(`${month}: denominator 必须为正整数（禁止无分母逃逸统计），实得 ${JSON.stringify(r.denominator)}`)
    }
    const escapedBugs = r.escapedBugs
    if (typeof escapedBugs !== 'number' || !Number.isInteger(escapedBugs) || escapedBugs < 0) {
      problems.push(`${month}: escapedBugs 必须为非负整数，实得 ${JSON.stringify(r.escapedBugs)}`)
      continue
    }
    const sevSum = sumBucket(r.bySeverity, SEVERITIES)
    if (sevSum === null || sevSum !== escapedBugs) {
      problems.push(`${month}: bySeverity 求和（${String(sevSum)}）必须等于 escapedBugs（${String(escapedBugs)}）`)
    }
    const driftSum = sumBucket(r.byFailureClass, DRIFT_BUCKETS)
    if (driftSum === null || driftSum !== escapedBugs) {
      problems.push(`${month}: byFailureClass 求和（${String(driftSum)}）必须等于 escapedBugs（${String(escapedBugs)}）`)
    }
    const sampleBugIds = r.sampleBugIds
    if (!Array.isArray(sampleBugIds) || (escapedBugs > 0 && sampleBugIds.length === 0)) {
      problems.push(`${month}: escapedBugs > 0 时 sampleBugIds 不得为空`)
    } else {
      for (const id of sampleBugIds) {
        if (!BUG_ID_EXACT_RE.test(String(id)) || !bugCardExists(root, String(id), readdirSync, archiveLedger)) {
          problems.push(`${month}: sampleBugIds 含不存在的缺陷卡号 ${String(id)}`)
        }
      }
    }
  }
  // 新鲜度（2026-12-09）：无分母的统计会骗人，**过期的分母同样会**——半年前的窗口会被读成当前逃逸率。
  // 只在月份格式全部合法时判（`continue` 掉的行已单独报红，避免一个坏行同时炸两条报因）。
  const latest = months.length > 0 ? months[months.length - 1] : undefined
  const latestMonth = (latest !== undefined && isRecord(latest) && typeof latest.month === 'string') ? latest.month : ''
  const monthEnd = latestMonth === '' ? null : monthEndOf(latestMonth)
  if (monthEnd !== null && problems.length === 0) {
    const now = (io.now ?? new Date()).getTime()
    const maxAgeDays = io.maxAgeDays ?? ESCAPE_LEDGER_MAX_AGE_DAYS
    const ageDays = Math.floor((now - monthEnd.getTime()) / 86_400_000)
    if (ageDays > maxAgeDays) {
      problems.push(
        `最新窗口 ${latestMonth} 的月末距今 ${String(ageDays)} 天（上限 ${String(maxAgeDays)}）——过期分母会骗人：`
        + '追加当月窗口后按 `renderEscapeLedgerMarkdown` 同步 docs/reference/escape-rate-ledger.md',
      )
    }
  }
  return problems
}

/** 汇总各月与累计逃逸率（不做掩盖：分母为 0 的累计率记 0 并如实回传分母）。 */
export function summarizeEscapeLedger(ledger: EscapeLedgerData): EscapeLedgerSummary {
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

/** 渲染与 JSON 台账逐字节同步的人读 Markdown 视图（遵守 count-free 与 doc-now-only）。 */
export function renderEscapeLedgerMarkdown(ledger: EscapeLedgerData): string {
  const s = summarizeEscapeLedger(ledger)
  const lines = [
    '# 月度缺陷逃逸率台账（带分母指标）',
    '',
    '> 权威 JSON 数据源：[tests/fixtures/escape-ledger/ledger.json](../../tests/fixtures/escape-ledger/ledger.json)，校验回归：[escape-ledger.test.ts](../../tests/checks/repo/escape-ledger.test.ts)。本页随 JSON 同步更新，禁止无分母汇报绝对 BUG 数。',
    '',
    `- **分母口径**：\`${s.denominatorKind}\`（对应月度仓内 git 提交总量）`,
    '- **分子口径**：`_backlog/bugs/` + `_backlog/_archived/fixed_bugs/` 按建卡月份统计的有效缺陷卡数',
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
  lines.push('', '## 观察备注', '', (ledger.notes ?? '').trim(), '')
  return lines.join('\n')
}
