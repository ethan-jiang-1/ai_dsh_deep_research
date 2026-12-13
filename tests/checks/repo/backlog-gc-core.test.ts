// backlog-gc-core 回归 — 三池热窗、挂起池免疫、参数安全、溯源降级、多批次叠加、重定向归一与 CLI 子进程护栏。
// 判据核心 = checks/lib/repo/backlog-gc-core.ts；CLI 壳 = tools/clean/backlog-gc.ts。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  emptyBacklogLedger,
  prunedFixedBugsOf,
  prunedResearchOf,
  prunedSettledIssuesOf,
} from '../../../checks/lib/repo/backlog-archive-ledger.ts'
import {
  computeNextBugId,
  demoteLinksInMarkdown,
  parseBacklogGcArgs,
  parseResearchArchiveDate,
  planBacklogGc,
  summarizeResearchTopic,
} from '../../../checks/lib/repo/backlog-gc-core.ts'

const PARENT_SHA = '1'.repeat(40)
const BUG_BODY = (id: string, guardPath: string) =>
  `---\nstatus: 已修\nseverity: P1\nopened: 2026-10-01\n---\n\n# ${id}\n\n## 修复落地\n\n\`\`\`json fix-evidence\n${JSON.stringify({
    changes: ['packages/a.ts'],
    red: { command: `node --test ${guardPath}`, exit: 1, output: 'fail' },
    green: { command: `node --test ${guardPath}`, exit: 0, output: 'pass' },
    guard: { path: guardPath },
  })}\n\`\`\`\n`

test('demoteLinksInMarkdown：仅降级命中目标的 Markdown 链接，剥除尾斜杠不重复，保留围栏与内联代码', () => {
  const src = 'notes/implemented/process/a.md'
  const text = [
    '见 [BUG-001](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md#s1) 与 [BUG-060](../../../_backlog/_archived/fixed_bugs/BUG-060-keep.md)。',
    '研究目录 [run-bundle-charter/](../../../_backlog/_archived/research/run-bundle-charter/) 不重复路径。',
    '代码 `_backlog/_archived/fixed_bugs/BUG-001-a.md` 与 [fake](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md) 分开；`[` 不吞 [BUG-001-a.md](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md)。',
    '```markdown',
    '[fenced](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md)',
    '```',
  ].join('\n')
  const res = demoteLinksInMarkdown(src, text, rel => rel.includes('BUG-001') || rel.includes('run-bundle-charter'))
  assert.equal(res.demotedCount, 4)
  assert.ok(res.nextText.includes('BUG-001（`_backlog/_archived/fixed_bugs/BUG-001-a.md#s1`）'))
  assert.ok(res.nextText.includes('研究目录 `_backlog/_archived/research/run-bundle-charter/` 不重复路径。'))
  assert.ok(res.nextText.includes('[BUG-060](../../../_backlog/_archived/fixed_bugs/BUG-060-keep.md)'))
  assert.equal(res.nextText.includes('`_backlog/_archived/fixed_bugs/BUG-001-a.md`（`_backlog/_archived/fixed_bugs/BUG-001-a.md`）'), false)
  assert.ok(res.nextText.includes('`_backlog/_archived/fixed_bugs/BUG-001-a.md` 与 fake（`_backlog/_archived/fixed_bugs/BUG-001-a.md`） 分开'))
  assert.ok(res.nextText.includes('[fenced](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md)'))
})

test('parseBacklogGcArgs：空值、=false、互斥、漏值与未知参数必 fail-loud', () => {
  assert.equal(parseBacklogGcArgs(['--help']).ok, true)
  assert.equal(parseBacklogGcArgs(['--keep-bugs=']).ok, false)
  assert.equal(parseBacklogGcArgs(['--keep-bugs', '   ']).ok, false)
  assert.equal(parseBacklogGcArgs(['--keep-bugs', '--apply']).ok, false)
  assert.equal(parseBacklogGcArgs(['--keep-research-days=abc']).ok, false)
  assert.equal(parseBacklogGcArgs(['--apply=false']).ok, false)
  assert.equal(parseBacklogGcArgs(['--dry-run', '--apply']).ok, false)
  assert.equal(parseBacklogGcArgs(['--pool', 'research']).ok, false)
  assert.equal(parseBacklogGcArgs(['--pool=bogus']).ok, false)
  assert.equal(parseBacklogGcArgs(['--aply']).ok, false)
  assert.equal(parseBacklogGcArgs(['extra-pos']).ok, false)
  assert.equal(parseBacklogGcArgs(['--next-bug-id', '--pool', 'research']).ok, true)
  assert.deepEqual(parseBacklogGcArgs(['--pool=all', '--keep-bugs=10', '--include-research', '--demote-provenance', '--json']), {
    ok: true,
    value: {
      help: false,
      nextBugId: false,
      apply: false,
      pool: 'all',
      keepBugs: 10,
      keepIssues: 30,
      keepResearchDays: 30,
      includeResearch: true,
      demoteProvenance: true,
      json: true,
    },
  })
})

test('summarizeResearchTopic & parseResearchArchiveDate：剥除未闭合 Markdown 语法并识别多种归档日期格式', () => {
  const map = new Map<string, string>([
    ['_backlog/_archived/research/bold-cut/README.md', '# Bold\n> 结论：**非常长的加粗文本`code`[链接](a.md) | 管道** ' + '字'.repeat(120) + '\n'],
    ['_backlog/_archived/research/pipe-date/README.md', '# Pipe\n> 状态：已定性 ｜ **归档**：2026-11-01\n'],
    ['_backlog/_archived/research/opened-only/README.md', '---\nstatus: 已定性\nopened: 2026-10-15\n---\n'],
  ])
  const reader = (rel: string) => map.get(rel) ?? null
  const summary = summarizeResearchTopic(reader, 'bold-cut')
  assert.ok(summary.endsWith('…'))
  assert.equal(summary.includes('`'), false)
  assert.equal(summary.includes('*'), false)
  assert.equal(summary.includes('|'), false)
  assert.equal(parseResearchArchiveDate([], reader, 'pipe-date'), '2026-11-01')
  assert.equal(parseResearchArchiveDate([], reader, 'opened-only'), '2026-10-15')
})

test('planBacklogGc：分池热窗、./ 行清理、redirectMap 守卫归一、多轮叠加与幂等性', () => {
  const files = new Map<string, string>([
    ['_backlog/_archived/fixed_bugs/BUG-001-pruned.md', BUG_BODY('BUG-001', 'tests/legacy/g1.test.mjs')],
    ['_backlog/_archived/fixed_bugs/BUG-002-prov.md', BUG_BODY('BUG-002', 'tests/g2.test.ts')],
    ['_backlog/_archived/fixed_bugs/BUG-003-hard.md', BUG_BODY('BUG-003', '/abs/bad-ignored.ts')],
    ['_backlog/_archived/fixed_bugs/BUG-004-keep.md', BUG_BODY('BUG-004', 'tests/g4.test.ts')],
    ['_backlog/_archived/fixed_bugs/README.md', [
      '# fixed_bugs',
      '',
      '| [BUG-001-pruned.md](./BUG-001-pruned.md) | 2026-10-01 |',
      '| [BUG-004-keep.md](./BUG-004-keep.md) | 2026-10-04 |',
    ].join('\n')],
    ['_backlog/_archived/settled_issues/2026-10-01-old-issue.md', '# old\n> 已归档至 [Note](../../../notes/archived/old-note.md)\n'],
    ['_backlog/_archived/settled_issues/2026-12-01-hot-issue.md', '# hot\n'],
    ['_backlog/_archived/settled_issues/README.md', [
      '# settled_issues',
      '',
      '| [2026-10-01-old-issue.md](./2026-10-01-old-issue.md) | [old-row](../../../notes/archived/row-gone.md) |',
      '| [2026-12-01-hot-issue.md](./2026-12-01-hot-issue.md) | note |',
      '',
      '旧说明归档于 [notes/archived/readme-old.md](../../../notes/archived/readme-old.md)。',
    ].join('\n')],
    ['_backlog/_archived/research/old-topic/README.md', '# Old Topic\n\n> 问题：x\n> 消费者：y\n> 产出的卡：[old](../../settled_issues/2026-10-01-old-issue.md)\n> 归档：2026-10-10\n> 结论：**已吸收**。\n'],
    ['_backlog/_archived/research/old-topic/data.md', '---\ntopic: a\nintent: b\n---\n'],
    ['_backlog/_archived/research/hot-topic/README.md', '# Hot Topic\n\n> 问题：x\n> 消费者：y\n> 产出的卡：[old](../../settled_issues/2026-10-01-old-issue.md)\n> 归档：2026-12-01\n> 结论：近30天热窗保留且含冷链。\n'],
    ['_backlog/_archived/research/README.md', [
      '# research',
      '',
      '| [old-topic](./old-topic/README.md) | a |',
      '| [hot-topic](./hot-topic/README.md) | b |',
      '',
      '## 归档规则',
    ].join('\n')],
    ['_backlog/_archived/suspended_bugs/BUG-005-hold.md', '# hold'],
    ['_backlog/_archived/suspended_bugs/README.md', '历史卡曾转出：[BUG-001](../fixed_bugs/BUG-001-pruned.md)\n'],
    ['_backlog/_archived/suspended_issues/2026-10-02-hold.md', '# hold issue'],
    ['_backlog/_archived/AGENTS.md', '硬保护总宪章'],
    ['docs/policy.md', '硬保护：[BUG-003](../_backlog/_archived/fixed_bugs/BUG-003-hard.md)\n'],
    ['notes/implemented/process/p.md', '溯源：[BUG-002](../../../_backlog/_archived/fixed_bugs/BUG-002-prov.md)\n'],
    ['notes/rejected/process/r.md', '否决溯源：[old](../../../_backlog/_archived/settled_issues/2026-10-01-old-issue.md)\n'],
    ['_backlog/triggers.md', '触发器：[old-issue](./_archived/settled_issues/2026-10-01-old-issue.md)\n'],
  ])
  const pointersDoc = {
    pointers: [
      { source: '_backlog/_archived/settled_issues/2026-10-01-old-issue.md', target: 'notes/archived/old-note.md' },
      { source: '_backlog/_archived/settled_issues/README.md', target: 'notes/archived/row-gone.md' },
      { source: '_backlog/_archived/settled_issues/README.md', target: 'notes/archived/readme-old.md' },
      { source: '_backlog/bugs/README.md', target: 'notes/archived/keep.md' },
    ],
  }
  const redirects = new Map([['tests/legacy/g1.test.mjs', 'tests/checks/g1.test.ts']])
  const readFile = (rel: string): string | null => files.get(rel) ?? null

  // 1. 默认安全档 + 单池 fixed_bugs
  const singlePoolPlan = planBacklogGc({
    trackedFiles: [...files.keys()],
    readFile,
    ledger: emptyBacklogLedger(),
    archivedPointersDoc: pointersDoc,
    redirectMap: redirects,
    options: {
      pool: 'fixed_bugs',
      keepBugs: 1,
      keepIssues: 1,
      keepResearchDays: 30,
      includeResearch: false,
      demoteProvenance: false,
      today: '2026-12-13',
      parentSha: PARENT_SHA,
    },
  })
  assert.deepEqual(singlePoolPlan.prunedFixedBugs, [1])
  assert.deepEqual(singlePoolPlan.prunedSettledIssues, [])
  assert.ok(singlePoolPlan.skipped.some(s => s.id === 'BUG-002' && s.reason === 'provenance-linked'))
  assert.ok(singlePoolPlan.skipped.some(s => s.id === 'BUG-003' && s.reason === 'hard-linked'))

  // 2. 全量代谢（--include-research --demote-provenance）
  const fullPlan = planBacklogGc({
    trackedFiles: [...files.keys()],
    readFile,
    ledger: emptyBacklogLedger(),
    archivedPointersDoc: pointersDoc,
    redirectMap: redirects,
    options: {
      pool: 'all',
      keepBugs: 1,
      keepIssues: 1,
      keepResearchDays: 30,
      includeResearch: true,
      demoteProvenance: true,
      today: '2026-12-13',
      parentSha: PARENT_SHA,
    },
  })
  assert.deepEqual(fullPlan.prunedFixedBugs, [1, 2])
  assert.deepEqual(prunedFixedBugsOf(fullPlan.nextLedger), [[1, 2]])
  assert.deepEqual(prunedSettledIssuesOf(fullPlan.nextLedger), ['2026-10-01-old-issue'])
  assert.deepEqual(prunedResearchOf(fullPlan.nextLedger), ['old-topic'])
  assert.equal(fullPlan.keptCounts.suspended_bugs, 1)
  assert.equal(fullPlan.keptCounts.suspended_issues, 1)
  assert.deepEqual(fullPlan.nextLedger.permanentGuards, ['tests/checks/g1.test.ts', 'tests/g2.test.ts'])
  assert.equal(fullPlan.nextLedger.watermark.nextBugIdFloor, 2)
  assert.equal(fullPlan.demotedFileCount, 3)
  assert.equal(fullPlan.removedPointerCount, 2)

  const researchReadme = fullPlan.rewrittenFiles.find(r => r.rel === '_backlog/_archived/research/README.md')?.content ?? ''
  // 关键验证：./old-topic/README.md 原热表行必须真正删除，不得残留在热表里
  assert.equal(researchReadme.includes('[old-topic]'), false)
  assert.equal(researchReadme.includes('| old-topic（'), false)
  assert.ok(researchReadme.includes('## 冷史摘要（L1/L2）'))
  assert.ok(researchReadme.includes('| `old-topic/` | 已吸收。 | 2 | 2026-10-10 |'))
  assert.ok(researchReadme.includes('[hot-topic](./hot-topic/README.md)'))

  // 3. 幂等校验 + 第二轮多批次 epoch-002 叠加
  const nextFiles = new Map(files)
  for (const rel of fullPlan.prunedFiles) nextFiles.delete(rel)
  for (const rw of fullPlan.rewrittenFiles) nextFiles.set(rw.rel, rw.content)

  const idemPlan = planBacklogGc({
    trackedFiles: [...nextFiles.keys()],
    readFile: rel => nextFiles.get(rel) ?? null,
    ledger: fullPlan.nextLedger,
    archivedPointersDoc: fullPlan.nextArchivedPointersDoc,
    redirectMap: redirects,
    options: {
      pool: 'all',
      keepBugs: 1,
      keepIssues: 1,
      keepResearchDays: 30,
      includeResearch: true,
      demoteProvenance: true,
      today: '2026-12-13',
      parentSha: PARENT_SHA,
    },
  })
  assert.deepEqual(idemPlan.prunedFiles, [])
  assert.deepEqual(idemPlan.rewrittenFiles, [])
  assert.equal(idemPlan.epochAdded, false)

  // 新增 BUG-010 与新归档研究题进入第二轮 epoch-002（验证 range 合并与 ## 冷史摘要 追加）
  nextFiles.set('_backlog/_archived/fixed_bugs/BUG-010-new.md', BUG_BODY('BUG-010', 'tests/g10.test.ts'))
  nextFiles.set('_backlog/_archived/fixed_bugs/BUG-020-keep.md', BUG_BODY('BUG-020', 'tests/g20.test.ts'))
  const secondEpoch = planBacklogGc({
    trackedFiles: [...nextFiles.keys()],
    readFile: rel => nextFiles.get(rel) ?? null,
    ledger: fullPlan.nextLedger,
    archivedPointersDoc: fullPlan.nextArchivedPointersDoc,
    redirectMap: redirects,
    options: {
      pool: 'all',
      keepBugs: 1,
      keepIssues: 1,
      keepResearchDays: 30,
      includeResearch: true,
      demoteProvenance: true,
      today: '2027-02-01',
      parentSha: '2'.repeat(40),
    },
  })
  assert.equal(secondEpoch.epochAdded, true)
  assert.equal(secondEpoch.nextLedger.epochs.length, 2)
  assert.deepEqual(prunedFixedBugsOf(secondEpoch.nextLedger), [[1, 2], [4, 4], [10, 10]])
  assert.deepEqual(prunedResearchOf(secondEpoch.nextLedger), ['hot-topic', 'old-topic'])
  const updatedResearchReadme = secondEpoch.rewrittenFiles.find(r => r.rel === '_backlog/_archived/research/README.md')?.content ?? ''
  assert.ok(updatedResearchReadme.includes('| `old-topic/` |') && updatedResearchReadme.includes('| `hot-topic/` |'))
  assert.equal(computeNextBugId(['_backlog/bugs/BUG-002-x.md'], fullPlan.nextLedger), 3)
  assert.equal(computeNextBugId([], { ...fullPlan.nextLedger, watermark: { nextBugIdFloor: 711 } }), 712)
})
