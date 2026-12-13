// backlog-archive-ledger 回归 — `_backlog/_archived/ledger.json` 冷账本契约、区间压缩、盘面一致性与冷指针校验。
// 判据核心 = checks/lib/repo/backlog-archive-ledger.ts。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type BacklogArchiveLedger,
  coldBacklogPointerProblems,
  emptyBacklogLedger,
  expandBugRangesToSet,
  extractBugNumber,
  inlineCodeSpansOf,
  isBugIdInRanges,
  isBugIdPruned,
  isPrunedArchivePath,
  loadBacklogLedger,
  maxBugIdInRanges,
  mergeBugRanges,
  parseBacklogLedger,
  scanInlineCodeSpanAt,
  validateBacklogLedger,
} from '../../../checks/lib/repo/backlog-archive-ledger.ts'

test('BUG 区间压缩 / 展开 / 查询函数对齐一致', () => {
  assert.deepEqual(mergeBugRanges([5, 1, 2, 3, 7, 7, 0, -2, 8]), [[1, 3], [5, 5], [7, 8]])
  assert.deepEqual(expandBugRangesToSet([[1, 2], [5, 6]]), new Set([1, 2, 5, 6]))
  assert.equal(maxBugIdInRanges([[1, 3], [10, 12]]), 12)
  assert.equal(maxBugIdInRanges([]), 0)
  assert.equal(isBugIdInRanges([[1, 3], [10, 12]], 2), true)
  assert.equal(isBugIdInRanges([[1, 3], [10, 12]], 4), false)
  assert.equal(extractBugNumber('BUG-042'), 42)
  assert.equal(extractBugNumber('_backlog/_archived/fixed_bugs/BUG-123-demo.md'), 123)
  assert.equal(extractBugNumber('not-a-bug'), null)

  const ledger: BacklogArchiveLedger = {
    ...emptyBacklogLedger(),
    watermark: { nextBugIdFloor: 15 },
    prunedIds: {
      fixed_bugs: [[1, 10], [15, 15]],
      settled_issues: ['2026-10-18-old-issue'],
      research: ['old-topic'],
    },
  }
  assert.equal(isBugIdPruned(ledger, 'BUG-005'), true)
  assert.equal(isBugIdPruned(ledger, 11), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/BUG-005-a.md#sec'), true)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/README.md'), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/settled_issues/2026-10-18-old-issue.md'), true)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/settled_issues/2026-12-01-hot.md'), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/research/old-topic/report.md'), true)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/research/hot-topic/report.md'), false)
})

test('parseBacklogLedger：合法 schema 1 通过；未知字段/错版本/区间重叠/水位倒挂/坏守卫/坏 epoch 必红', () => {
  const valid: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 20 },
    prunedIds: {
      fixed_bugs: [[1, 10], [20, 20]],
      settled_issues: ['2026-10-01-a', '2026-10-02-b'],
      research: ['topic-a'],
    },
    permanentGuards: { 'tests/checks/guard.test.ts': ['BUG-001'] },
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      counts: { fixed_bugs: 11, settled_issues: 2, research_topics: 1, research_files: 3 },
      fixedBugRanges: [[1, 10], [20, 20]],
      settledIssueStems: ['2026-10-01-a', '2026-10-02-b'],
      researchSummaries: [{ slug: 'topic-a', summary: 'done', archivedDate: '2026-10-05', files: 3 }],
    }],
  }
  const ok = parseBacklogLedger(valid)
  assert.deepEqual(ok.problems, [])
  assert.ok(ok.ledger !== null)

  assert.ok(parseBacklogLedger({ ...valid, extra: true }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, schema: 2 }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, watermark: { nextBugIdFloor: 19 } }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, prunedIds: { ...valid.prunedIds, fixed_bugs: [[1, 10], [10, 12]] } }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, prunedIds: { ...valid.prunedIds, settled_issues: ['b', 'a'] } }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, permanentGuards: { '/abs/bad.ts': ['BUG-001'] } }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, permanentGuards: { 'tests/a.ts': ['NOTBUG'] } }).problems.length > 0)
  assert.ok(parseBacklogLedger({
    ...valid,
    epochs: [{ ...valid.epochs[0], parentSha: 'short-sha' }],
  }).problems.length > 0)
})

test('validateBacklogLedger & loadBacklogLedger：永久守卫缺失或工作树与 prunedIds 重叠 → 红； bersih 态 → 绿', () => {
  const dir = mkdtempSync(join(tmpdir(), 'backlog-ledger-'))
  onTestFinished(() => { rmSync(dir, { recursive: true, force: true }) })

  assert.equal(loadBacklogLedger(dir).exists, false)
  mkdirSync(join(dir, '_backlog', '_archived'), { recursive: true })
  writeFileSync(join(dir, '_backlog/_archived/ledger.json'), '{not-json')
  const badJson = loadBacklogLedger(dir)
  assert.equal(badJson.exists, true)
  assert.ok(badJson.problems.some(p => p.includes('不是合法 JSON')))

  const ledger: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 10 },
    prunedIds: {
      fixed_bugs: [[1, 5]],
      settled_issues: ['2026-10-01-x'],
      research: ['res-a'],
    },
    permanentGuards: { 'tests/checks/perm.test.ts': ['BUG-002'] },
    epochs: [],
  }
  const existing = new Set(['tests/checks/perm.test.ts'])
  assert.deepEqual(validateBacklogLedger(ledger, {
    trackedFiles: ['_backlog/_archived/fixed_bugs/BUG-060-keep.md'],
    guardExists: p => existing.has(p),
  }), [])

  // 永久守卫被删 → 红
  const missingGuard = validateBacklogLedger(ledger, {
    trackedFiles: [],
    guardExists: () => false,
  })
  assert.ok(missingGuard.some(p => p.includes('tests/checks/perm.test.ts')))

  // 三池各自与工作树重叠 → 均红
  const overlaps = validateBacklogLedger(ledger, {
    trackedFiles: [
      '_backlog/_archived/fixed_bugs/BUG-003-resurrect.md',
      '_backlog/_archived/settled_issues/2026-10-01-x.md',
      '_backlog/_archived/research/res-a/report.md',
    ],
    guardExists: p => existing.has(p),
  })
  assert.equal(overlaps.length, 3)
})

test('scanInlineCodeSpanAt & coldBacklogPointerProblems：放行在盘与已出树，拦截错拼/未知池，忽略围栏与占位', () => {
  assert.deepEqual(scanInlineCodeSpanAt('``a ` b`` rest', 0), { openEnd: 2, closeStart: 7, closeEnd: 9 })
  assert.deepEqual(inlineCodeSpansOf('`foo` text [lnk](a.md) `bar`'), ['foo', 'bar'])

  const ledger: BacklogArchiveLedger = {
    ...emptyBacklogLedger(),
    watermark: { nextBugIdFloor: 50 },
    prunedIds: {
      fixed_bugs: [[1, 50]],
      settled_issues: ['2026-10-01-old'],
      research: ['old-res'],
    },
  }
  const onDisk = new Set(['_backlog/_archived/fixed_bugs/BUG-060-live.md'])
  const check = (text: string) => coldBacklogPointerProblems(
    [{ rel: 'notes/implemented/process/n.md', text }],
    { existsOnDisk: rel => onDisk.has(rel), ledger },
  )

  // 正例：已出树、在盘、相对路径、占位符、围栏内均放行；同一行两段反引号之间的散文链接不被吞并
  const okText = [
    '- 已出树 BUG：`_backlog/_archived/fixed_bugs/BUG-012-demo.md`',
    '- 在盘热窗：`../../../_backlog/_archived/fixed_bugs/BUG-060-live.md#sec`',
    '- 占位跳过：`_backlog/_archived/research/<slug>/`',
    '- 归档宪章：`_backlog/_archived/AGENTS.md` 与 `_backlog/_archived/ledger.json`',
    '- 同行双段：`foo` 见 [文档](../../docs/policy.md) 再见 `_backlog/_archived/settled_issues/2026-10-01-old.md`',
    '```markdown',
    '`_backlog/_archived/fixed_bugs/BUG-9999-in-fence.md`',
    '```',
  ].join('\n')
  assert.deepEqual(check(okText), [])

  // 反例：拼写错编号 & 未知归档池均判红
  assert.ok(check('- `_backlog/_archived/fixed_bugs/BUG-999-missing.md`').some(p => p.includes('BUG-999-missing')))
  assert.ok(check('- `_backlog/_archived/unknown_pool/x.md`').some(p => p.includes('未知归档池')))
})
