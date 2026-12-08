// escape-ledger — 带分母的月度逃逸率台账校验与渲染核（R4）。
//
// 反证（先红后绿 R4）：实现 checks/lib/repo/escape-ledger.mjs 前运行本文件必红（ERR_MODULE_NOT_FOUND）；
// 若接受 denominator<=0、bySeverity 总和失配、或悬空 BUG 号 → 下方边界用例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderEscapeLedgerMarkdown, summarizeEscapeLedger, validateEscapeLedger } from '../../../checks/lib/repo/escape-ledger.mjs'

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

test('validateEscapeLedger：盘上月度逃逸率台账与渲染视图逐字节同源且分母 > 0', () => {
  const ledger = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'escape-ledger', 'ledger.json'), 'utf8')) as EscapeLedger
  const problems = validateEscapeLedger(ledger, { root: ROOT })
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
  assert.deepEqual(validateEscapeLedger(base, { root: ROOT }), [])

  const zeroDenom = { ...base, months: [{ ...base.months[0], denominator: 0 }] }
  assert.ok(validateEscapeLedger(zeroDenom, { root: ROOT }).some(p => p.includes('denominator')))

  const badSum = { ...base, months: [{ ...base.months[0], bySeverity: { P0: 0, P1: 1, P2: 0 } }] }
  assert.ok(validateEscapeLedger(badSum, { root: ROOT }).some(p => p.includes('bySeverity')))

  const badBug = { ...base, months: [{ ...base.months[0], sampleBugIds: ['BUG-9999'] }] }
  assert.ok(validateEscapeLedger(badBug, { root: ROOT }).some(p => p.includes('BUG-9999')))

  const badRate = { ...base, months: [{ ...base.months[0], escapedBugs: -1 }] }
  assert.ok(validateEscapeLedger(badRate, { root: ROOT }).some(p => p.includes('escapedBugs')))
})
