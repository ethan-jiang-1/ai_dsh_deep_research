// backlog-archive-ledger 回归 — `_backlog/_archived/ledger.json` 瘦身冷账本契约、查询解析、CLI 容错与冷指针校验。
// 判据核心 = checks/lib/repo/backlog-archive-ledger.ts；CLI 壳 = probes/analyze/backlog-history.ts。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type BacklogArchiveLedger,
  coldBacklogPointerProblems,
  emptyBacklogLedger,
  expandBugRangesToSet,
  extractBugNumber,
  formatBacklogLedger,
  inlineCodeSpansOf,
  isBugIdInRanges,
  isBugIdPruned,
  isPrunedArchivePath,
  loadBacklogLedger,
  maxBugIdInRanges,
  mergeBugRanges,
  parseBacklogHistoryArgs,
  parseBacklogLedger,
  parseHistoryQuery,
  prunedFixedBugsOf,
  prunedResearchOf,
  prunedSettledIssuesOf,
  scanInlineCodeSpanAt,
  validateBacklogLedger,
} from '../../../checks/lib/repo/backlog-archive-ledger.ts'

test('BUG 区间压缩 / 展开 / 查询与瘦身账本派生读取一致', () => {
  assert.deepEqual(mergeBugRanges([5, 1, 2, 3, 7, 7, 0, -2, 8]), [[1, 3], [5, 5], [7, 8]])
  assert.deepEqual(expandBugRangesToSet([[1, 2], [5, 6]]), new Set([1, 2, 5, 6]))
  assert.equal(maxBugIdInRanges([[1, 3], [10, 12]]), 12)
  assert.equal(maxBugIdInRanges([]), 0)
  assert.equal(isBugIdInRanges([[1, 3], [10, 12]], 2), true)
  assert.equal(isBugIdInRanges([[1, 3], [10, 12]], 4), false)
  assert.equal(extractBugNumber('BUG-042'), 42)
  assert.equal(extractBugNumber('BUG-1000'), 1000)
  assert.equal(extractBugNumber('BUG-000'), null)
  assert.equal(extractBugNumber(0), null)
  assert.equal(extractBugNumber('_backlog/_archived/fixed_bugs/BUG-123-demo.md'), 123)
  assert.equal(extractBugNumber('not-a-bug'), null)

  const hashes1To10: Record<string, string> = {}
  for (let n = 1; n <= 10; n += 1) hashes1To10[String(n)] = hashBugFile(`BUG-${String(n).padStart(3, '0')}-a.md`)
  const ledger: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 15 },
    permanentGuards: ['tests/a.test.ts'],
    epochs: [
      {
        id: 'epoch-001-2026-12-13',
        date: '2026-12-13',
        parentSha: 'a'.repeat(40),
        fixed_bugs: [[1, 10]],
        fixed_bug_hashes: hashes1To10,
        settled_issues: ['2026-10-18-old-issue'],
        research: ['old-topic'],
      },
      {
        id: 'epoch-002-2026-12-14',
        date: '2026-12-14',
        parentSha: 'b'.repeat(40),
        fixed_bugs: [[11, 11], [15, 15]],
        fixed_bug_hashes: { '11': hashBugFile('BUG-011-a.md'), '15': hashBugFile('BUG-015-a.md') },
        settled_issues: ['2026-10-19-older'],
        research: ['topic-2'],
      },
    ],
  }
  assert.deepEqual(prunedFixedBugsOf(ledger), [[1, 11], [15, 15]])
  assert.deepEqual(prunedSettledIssuesOf(ledger), ['2026-10-18-old-issue', '2026-10-19-older'])
  assert.deepEqual(prunedResearchOf(ledger), ['old-topic', 'topic-2'])
  assert.equal(isBugIdPruned(ledger, 'BUG-005'), true)
  assert.equal(isBugIdPruned(ledger, 12), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/BUG-005-a.md#sec'), true)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/../settled_issues/2026-10-18-old-issue.md'), true)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/README.md'), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/settled_issues/2026-12-01-hot.md'), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/research/old-topic/report.md'), true)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/research/hot-topic/report.md'), false)
  assert.ok(formatBacklogLedger(ledger).includes('[1,10]'))
  // 体积形状（2026-12-14）：每个 epoch 恰好一行——逐 hash 缩进会把 700+ 条指纹铺成 700+ 行，
  // 实测占文件的 ~28%。回归 = 「批」不再成行（读者要 grep 一批出树了什么时会退化成翻千行）。
  const formatted = formatBacklogLedger(ledger)
  const lines = formatted.split('\n')
  assert.equal(lines.filter(l => l.startsWith('    {"id":"epoch-')).length, ledger.epochs.length,
    'formatBacklogLedger 必须一个 epoch 一行（批量出树记录仍可一行读完）')
  assert.ok(formatted.split('\n').length <= ledger.epochs.length + ledger.permanentGuards.length + 10,
    'formatBacklogLedger 行数爆炸——不得按 hash/slug 逐条换行')
  assert.deepEqual(parseBacklogLedger(JSON.parse(formatted)).ledger, ledger, 'format → parse 必须无损往返')
})

test('parseBacklogLedger：瘦身 schema 1 合法；未知字段/错版本/跨批重复/非有序守卫/水位倒挂/坏 epoch 必红', () => {
  const valid: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 20 },
    permanentGuards: ['tests/checks/guard.test.ts'],
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 10], [20, 20]],
      settled_issues: ['2026-10-01-a', '2026-10-02-b'],
      research: ['topic-a'],
    }],
  }
  const okEmpty = parseBacklogLedger(emptyBacklogLedger())
  assert.deepEqual(okEmpty.problems, [])
  const ok = parseBacklogLedger(valid)
  assert.deepEqual(ok.problems, [])
  assert.ok(ok.ledger !== null)

  assert.ok(parseBacklogLedger({ ...valid, extra: true }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, schema: 2 }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, watermark: { nextBugIdFloor: 19 } }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, watermark: { nextBugIdFloor: 20, extra: 1 } }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, permanentGuards: ['/abs/bad.ts'] }).problems.length > 0)
  assert.ok(parseBacklogLedger({ ...valid, permanentGuards: ['b.ts', 'a.ts'] }).problems.length > 0)
  assert.ok(parseBacklogLedger({
    ...valid,
    epochs: [{ ...valid.epochs[0], fixed_bugs: [[1, 10], [10, 12]] }],
  }).problems.length > 0)
  assert.ok(parseBacklogLedger({
    ...valid,
    epochs: [{ ...valid.epochs[0], settled_issues: ['b', 'a'] }],
  }).problems.length > 0)
  assert.ok(parseBacklogLedger({
    ...valid,
    epochs: [{ ...valid.epochs[0], parentSha: 'short-sha' }],
  }).problems.length > 0)
  // 跨 epoch 重复 id / BUG / issue / research 必红
  assert.ok(parseBacklogLedger({
    ...valid,
    epochs: [
      valid.epochs[0],
      { ...valid.epochs[0], id: 'epoch-002-2026-12-14', date: '2026-12-14' },
    ],
  }).problems.some(p => p.includes('跨批次重复')))
  // fixed_bug_hashes 越界键 / 非 8 hex / 缺项均必红
  assert.ok(parseBacklogLedger({
    ...valid,
    epochs: [{ ...valid.epochs[0], fixed_bug_hashes: { '1': 'abcd1234', '999': 'abcd1234' } }],
  }).problems.length > 0)
  assert.ok(parseBacklogLedger({
    ...valid,
    epochs: [{ ...valid.epochs[0], fixed_bug_hashes: { '1': 'bad' } }],
  }).problems.length > 0)
})

test('validateBacklogLedger & loadBacklogLedger：永久守卫缺失或任意池与工作树重叠 → 红；干净态 → 绿', () => {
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
    permanentGuards: ['tests/checks/perm.test.ts'],
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 5]],
      settled_issues: ['2026-10-01-x'],
      research: ['res-a'],
    }],
  }
  const existing = new Set(['tests/checks/perm.test.ts'])
  assert.deepEqual(validateBacklogLedger(ledger, {
    trackedFiles: ['_backlog/_archived/fixed_bugs/BUG-060-keep.md'],
    guardExists: p => existing.has(p),
  }), [])

  assert.ok(validateBacklogLedger(ledger, {
    trackedFiles: [],
    guardExists: () => false,
  }).some(p => p.includes('tests/checks/perm.test.ts')))

  // 活跃与暂停池同样不可与已出树记录重叠
  const overlaps = validateBacklogLedger(ledger, {
    trackedFiles: [
      '_backlog/bugs/BUG-003-resurrect.md',
      '_backlog/_archived/suspended_bugs/BUG-004-hold.md',
      '_backlog/_archived/settled_issues/2026-10-01-x.md',
      '_backlog/research/res-a/report.md',
    ],
    guardExists: p => existing.has(p),
  })
  assert.equal(overlaps.length, 4)
})

test('scanInlineCodeSpanAt & coldBacklogPointerProblems：含相对写法、行号区间与 ledger:null 校验', () => {
  assert.deepEqual(scanInlineCodeSpanAt('``a ` b`` rest', 0), { openEnd: 2, closeStart: 7, closeEnd: 9 })
  assert.deepEqual(inlineCodeSpansOf('`foo` text [lnk](a.md) `bar`'), ['foo', 'bar'])

  const hashes1To50: Record<string, string> = {}
  for (let n = 1; n <= 50; n += 1) hashes1To50[String(n)] = hashBugFile(`BUG-${String(n).padStart(3, '0')}-demo.md`)
  const ledger: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 50 },
    permanentGuards: [],
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 50]],
      fixed_bug_hashes: hashes1To50,
      settled_issues: ['2026-10-01-old'],
      research: ['old-res'],
    }],
  }
  const onDisk = new Set(['_backlog/_archived/fixed_bugs/BUG-060-live.md'])
  const check = (rel: string, text: string, useLedger: BacklogArchiveLedger | null = ledger) =>
    coldBacklogPointerProblems([{ rel, text }], { existsOnDisk: p => onDisk.has(p), ledger: useLedger })

  const okText = [
    '- 已出树 BUG：`_backlog/_archived/fixed_bugs/BUG-012-demo.md:12-20`',
    '- 宪章：`./_backlog/_archived/AGENTS.md` 与 `_backlog/_archived/ledger.json`',
    '- 在盘热窗：`../../../_backlog/_archived/fixed_bugs/BUG-060-live.md#sec`',
    '- 占位跳过：`_backlog/_archived/research/<slug>/`',
    '- 未闭合反引号：`not closed',
    '- 同行双段：`foo` 见 [文档](../../docs/policy.md) 再见 `_backlog/_archived/settled_issues/2026-10-01-old.md`',
    '```markdown',
    '`_backlog/_archived/fixed_bugs/BUG-9999-in-fence.md`',
    '```',
  ].join('\n')
  assert.deepEqual(check('notes/implemented/process/n.md', okText), [])
  // _backlog 内部相对冷指针写法（_archived/...）也能精确识别
  assert.deepEqual(check('_backlog/triggers.md', '`_archived/fixed_bugs/BUG-012-demo.md`'), [])
  assert.ok(check('_backlog/triggers.md', '`_archived/fixed_bugs/BUG-999-typo.md`').some(p => p.includes('BUG-999-typo')))
  // ledger === null 时，已出树引用也会报缺席
  assert.ok(check('notes/implemented/process/n.md', '`_backlog/_archived/fixed_bugs/BUG-012-demo.md`', null).length > 0)
  assert.ok(check('notes/implemented/process/n.md', '`_backlog/_archived/unknown_pool/x.md`').some(p => p.includes('未知归档池')))
})

test('parseHistoryQuery & parseBacklogHistoryArgs：冷路径/子文件/尾斜杠识别、布尔赋值与目录穿越拦截', () => {
  assert.deepEqual(parseHistoryQuery('`BUG-1`'), { kind: 'bug', bugNum: 1 })
  assert.deepEqual(parseHistoryQuery('bug-042#sec'), { kind: 'bug', bugNum: 42 })
  assert.deepEqual(parseHistoryQuery('_backlog/_archived/fixed_bugs/BUG-123-demo.md'), { kind: 'bug', bugNum: 123 })
  assert.equal(parseHistoryQuery('BUG-000').kind, 'invalid')
  assert.equal(parseHistoryQuery('../../README').kind, 'invalid')
  assert.equal(parseHistoryQuery('/etc/passwd').kind, 'invalid')
  assert.deepEqual(
    parseHistoryQuery('_backlog/_archived/settled_issues/2026-10-18-x.md#h1'),
    { kind: 'issue', stem: '2026-10-18-x' },
  )
  assert.deepEqual(
    parseHistoryQuery('_backlog/_archived/research/run-bundle-charter/2026-10-23-red-team.md:10-20'),
    { kind: 'research', slug: 'run-bundle-charter', subfile: '2026-10-23-red-team.md' },
  )
  assert.deepEqual(parseHistoryQuery('run-bundle-charter/'), { kind: 'stemOrSlug', name: 'run-bundle-charter' })
  assert.deepEqual(parseHistoryQuery('run-bundle-charter/notes.md'), {
    kind: 'stemOrSlug',
    name: 'run-bundle-charter',
    subfile: 'notes.md',
  })

  assert.equal(parseBacklogHistoryArgs(['--unknown']).ok, false)
  assert.equal(parseBacklogHistoryArgs(['--list', '--pool', 'bad_pool']).ok, false)
  assert.equal(parseBacklogHistoryArgs(['--list', '--json=false']).ok, false)
  assert.equal(parseBacklogHistoryArgs(['foo', '--file', '../etc']).ok, false)
  assert.equal(parseBacklogHistoryArgs(['--list', 'foo']).ok, false)
  assert.equal(parseBacklogHistoryArgs(['--help']).ok, true)
  assert.deepEqual(parseBacklogHistoryArgs(['--list', '--pool', 'fixed_bugs', '--json']), {
    ok: true,
    value: { help: false, list: true, json: true, pool: 'fixed_bugs', file: undefined, query: undefined },
  })
  assert.deepEqual(parseBacklogHistoryArgs(['calm-report-reading', '--file', 'data.md']), {
    ok: true,
    value: { help: false, list: false, json: false, pool: undefined, file: 'data.md', query: 'calm-report-reading' },
  })
})

const hashBugFile = (name: string): string => createHash('sha256').update(name, 'utf8').digest('hex').slice(0, 8)

// 负例留证 2026-12-13：BUG-778——isPrunedArchivePath 只核编号区间忽略 slug，伪造或错拼冷指针可过 verify。
// 红配方：去掉 fixed_bug_hashes 比对（仅查 isBugIdInRanges）→ 下方伪造 slug 与大小写错误均被误放行。
test('BUG-778：isPrunedArchivePath 与 coldBacklogPointerProblems 必须精确核对 fixed_bugs slug 哈希', () => {
  const real1 = 'BUG-001-new-session-stale-run-face.md'
  const real5 = 'BUG-005-hitl1-indefinite-wait-no-floor.md'
  const ledger = {
    schema: 1 as const,
    watermark: { nextBugIdFloor: 5 },
    permanentGuards: [],
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 1], [5, 5]] as Array<[number, number]>,
      fixed_bug_hashes: {
        '1': hashBugFile(real1),
        '5': hashBugFile(real5),
      },
      settled_issues: [],
      research: [],
    }],
  } as BacklogArchiveLedger

  assert.equal(isPrunedArchivePath(ledger, `_backlog/_archived/fixed_bugs/${real1}`), true)
  assert.equal(isPrunedArchivePath(ledger, `_backlog/_archived/fixed_bugs/${real5}#sec`), true)
  // 伪造 / 错拼 / 大小写错 / 缺失扩展名一律拒收
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/BUG-001-totally-fabricated-slug-does-not-exist.md'), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/BUG-001-new-session-stale-run-fac.md'), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/BUG-001-New-Session-stale-run-face.md'), false)
  assert.equal(isPrunedArchivePath(ledger, '_backlog/_archived/fixed_bugs/BUG-001-new-session-stale-run-face'), false)
  // 无 fixed_bug_hashes 的旧形 epoch 也必须 fail-closed 拒绝 slug 路径
  const withoutHashes: BacklogArchiveLedger = {
    ...ledger,
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 1]],
      settled_issues: [],
      research: [],
    }],
  }
  assert.equal(isPrunedArchivePath(withoutHashes, `_backlog/_archived/fixed_bugs/${real1}`), false)

  const problems = coldBacklogPointerProblems(
    [{ rel: '_backlog/triggers.md', text: '`_backlog/_archived/fixed_bugs/BUG-001-totally-fabricated-slug-does-not-exist.md`' }],
    { existsOnDisk: () => false, ledger },
  )
  assert.equal(problems.length, 1, '伪造 slug 冷指针必须在 coldBacklogPointerProblems 报红')
})
