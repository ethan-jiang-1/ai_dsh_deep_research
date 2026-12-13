// escape-ledger — 带分母的月度逃逸率台账校验与渲染核（R4）。
//
// 反证（先红后绿 R4）：实现 checks/lib/repo/escape-ledger.ts 前运行本文件必红（ERR_MODULE_NOT_FOUND）；
// 若接受 denominator<=0、bySeverity 总和失配、或悬空 BUG 号 → 下方边界用例红。
// 负例留证 2026-12-09：台账新鲜度——把最新窗口改成两个月前（或以 now=2027-02-01 判读）→
// 「过期分母会骗人」红；换回真实窗口或放宽 maxAgeDays 到 90 → 绿。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type BacklogArchiveLedger } from '../../../checks/lib/repo/backlog-archive-ledger.ts'
import { ESCAPE_LEDGER_MAX_AGE_DAYS, renderEscapeLedgerMarkdown, summarizeEscapeLedger, validateEscapeLedger } from '../../../checks/lib/repo/escape-ledger.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

interface EscapeLedgerMonth {
  month: string
  denominator: number
  escapedBugs: number
  bySeverity: { P0: number; P1: number; P2: number }
  byFailureClass: {
    'runtime-boundary-gap': number
    'self-referential-or-mock': number
    'stale-sync-or-wiring': number
    'parser-or-edge-case': number
  }
  sampleBugIds: string[]
}

interface EscapeLedger {
  version: number
  denominatorKind?: string
  notes?: string
  months: EscapeLedgerMonth[]
}

/** 台账最新窗口的固定判读日（2026-11 月末 + 9 天：落在 45 天上限内；真实时钟另由下方新鲜度用例承担）。 */
const FROZEN_NOW = new Date('2026-12-09T00:00:00Z')

test('validateEscapeLedger：盘上月度逃逸率台账与渲染视图逐字节同源且分母 > 0', () => {
  const ledger = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'escape-ledger', 'ledger.json'), 'utf8')) as EscapeLedger
  const problems = validateEscapeLedger(ledger, { root: ROOT, now: FROZEN_NOW })
  assert.deepEqual(problems, [])
  const summary = summarizeEscapeLedger(ledger)
  assert.ok(summary.months.length >= 2, '防空语料：至少登记 2 个月度窗口')
  assert.ok(summary.totalDenominator > 0 && summary.totalEscaped > 0)

  const doc = readFileSync(join(ROOT, 'docs', 'reference', 'escape-rate-ledger.md'), 'utf8')
  assert.equal(doc, renderEscapeLedgerMarkdown(ledger), 'docs/reference/escape-rate-ledger.md 必须与 ledger.json 严格一致')
})

test('validateEscapeLedger：零分母 / 分类求和失配 / 负数 / 悬空 BUG 号全部 fail-closed 拦红', () => {
  const base = {
    version: 1,
    denominatorKind: 'commits',
    months: [{
      month: '2026-11',
      denominator: 10,
      escapedBugs: 2,
      bySeverity: { P0: 0, P1: 2, P2: 0 },
      byFailureClass: {
        'runtime-boundary-gap': 1,
        'self-referential-or-mock': 1,
        'stale-sync-or-wiring': 0,
        'parser-or-edge-case': 0,
      },
      sampleBugIds: ['BUG-412', 'BUG-414'],
    }],
  }
  assert.deepEqual(validateEscapeLedger(base, { root: ROOT, now: FROZEN_NOW }), [])

  const zeroDenom = { ...base, months: [{ ...base.months[0], denominator: 0 }] }
  assert.ok(validateEscapeLedger(zeroDenom, { root: ROOT, now: FROZEN_NOW }).some(p => p.includes('denominator')))

  const badSum = { ...base, months: [{ ...base.months[0], bySeverity: { P0: 0, P1: 1, P2: 0 } }] }
  assert.ok(validateEscapeLedger(badSum, { root: ROOT, now: FROZEN_NOW }).some(p => p.includes('bySeverity')))

  const badBug = { ...base, months: [{ ...base.months[0], sampleBugIds: ['BUG-9999'] }] }
  assert.ok(validateEscapeLedger(badBug, { root: ROOT, now: FROZEN_NOW }).some(p => p.includes('BUG-9999')))

  const badRate = { ...base, months: [{ ...base.months[0], escapedBugs: -1 }] }
  assert.ok(validateEscapeLedger(badRate, { root: ROOT, now: FROZEN_NOW }).some(p => p.includes('escapedBugs')))
})

test('validateEscapeLedger：过期窗口必须红（分母过期和没有分母一样会骗人）', () => {
  const ledger = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'escape-ledger', 'ledger.json'), 'utf8')) as EscapeLedger
  // 月末起算：2026-11-30 + 45 天 = 2027-01-14 仍绿；再往后必须红。
  assert.deepEqual(validateEscapeLedger(ledger, { root: ROOT, now: new Date('2027-01-14T00:00:00Z') }), [])
  const stale = validateEscapeLedger(ledger, { root: ROOT, now: new Date('2027-02-01T00:00:00Z') })
  assert.ok(stale.some(problem => problem.includes('过期分母')), `过期窗口应点名报红，实得 ${JSON.stringify(stale)}`)
  // 上限可注入：把上限放大到 90 天，同一台账即回绿（证明判据不是写死的）
  assert.deepEqual(validateEscapeLedger(ledger, { root: ROOT, now: new Date('2027-02-01T00:00:00Z'), maxAgeDays: 90 }), [])
})

test('validateEscapeLedger：真仓台账按真实时钟仍新鲜（这条会随月末变红——红即「本月窗口该补了」）', () => {
  const ledger = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'escape-ledger', 'ledger.json'), 'utf8')) as EscapeLedger
  const problems = validateEscapeLedger(ledger, { root: ROOT })
  assert.deepEqual(
    problems,
    [],
    `逃逸率台账的月度窗口必须按月续记（上限 ${ESCAPE_LEDGER_MAX_AGE_DAYS} 天，自最新窗口月末起算）。`
    + '处理：往 tests/fixtures/escape-ledger/ledger.json 追加当月窗口（分母 = 当月提交量，分子按 P0/P1/P2 与四类归因拆分，样本卡号必须真实存在），'
    + '再按 renderEscapeLedgerMarkdown 的渲染结果同步 docs/reference/escape-rate-ledger.md。',
  )
})

test('validateEscapeLedger：瘦身冷账本放行已出树 BUG 样本号；损坏磁盘 ledger.json 必 fail-loud', () => {
  const archiveLedger: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 10 },
    permanentGuards: [],
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 10]],
      settled_issues: [],
      research: [],
    }],
  }
  const monthBase = {
    month: '2026-12',
    denominator: 10,
    escapedBugs: 1,
    bySeverity: { P0: 0, P1: 1, P2: 0 },
    byFailureClass: {
      'runtime-boundary-gap': 1,
      'self-referential-or-mock': 0,
      'stale-sync-or-wiring': 0,
      'parser-or-edge-case': 0,
    },
  }
  const readdirSync: typeof import('node:fs').readdirSync = () => []
  const ok = validateEscapeLedger(
    { version: 1, months: [{ ...monthBase, sampleBugIds: ['BUG-001'] }] },
    { root: ROOT, now: new Date('2026-12-13T00:00:00Z'), readdirSync, archiveLedger },
  )
  assert.deepEqual(ok, [])

  const bad = validateEscapeLedger(
    { version: 1, months: [{ ...monthBase, sampleBugIds: ['BUG-9999'] }] },
    { root: ROOT, now: new Date('2026-12-13T00:00:00Z'), readdirSync, archiveLedger },
  )
  assert.ok(bad.some(p => p.includes('BUG-9999')))

  const scratch = mkdtempSync(join(tmpdir(), 'escape-corrupt-ledger-'))
  onTestFinished(() => { rmSync(scratch, { recursive: true, force: true }) })
  mkdirSync(join(scratch, '_backlog', '_archived'), { recursive: true })
  writeFileSync(join(scratch, '_backlog', '_archived', 'ledger.json'), '{broken')
  const corrupt = validateEscapeLedger(
    { version: 1, months: [{ ...monthBase, sampleBugIds: ['BUG-001'] }] },
    { root: scratch, now: new Date('2026-12-13T00:00:00Z'), readdirSync },
  )
  assert.ok(corrupt.some(p => p.includes('不是合法 JSON')))
})
