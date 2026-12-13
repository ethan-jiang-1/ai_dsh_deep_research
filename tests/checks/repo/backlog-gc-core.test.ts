// backlog-gc-core 回归 — 三池热窗淘汰、挂起池免疫、Fail-Closed 入链保护、溯源降级、永久守卫抽取与幂等性。
// 判据核心 = checks/lib/repo/backlog-gc-core.ts。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { emptyBacklogLedger } from '../../../checks/lib/repo/backlog-archive-ledger.ts'
import { computeNextBugId, demoteLinksInMarkdown, planBacklogGc } from '../../../checks/lib/repo/backlog-gc-core.ts'

const PARENT_SHA = '1'.repeat(40)
const BUG_BODY = (id: string, guardPath: string) =>
  `---\nstatus: 已修\nseverity: P1\nopened: 2026-10-01\n---\n\n# ${id}\n\n## 修复落地\n\n\`\`\`json fix-evidence\n${JSON.stringify({
    changes: ['packages/a.ts'],
    red: { command: `node --test ${guardPath}`, exit: 1, output: 'fail' },
    green: { command: `node --test ${guardPath}`, exit: 0, output: 'pass' },
    guard: { path: guardPath },
  })}\n\`\`\`\n`

test('demoteLinksInMarkdown：仅降级命中目标的 Markdown 链接，保留围栏与内联代码', () => {
  const src = 'notes/implemented/process/a.md'
  const text = [
    '见 [BUG-001](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md#s1) 与 [BUG-060](../../../_backlog/_archived/fixed_bugs/BUG-060-keep.md)。',
    '代码 `_backlog/_archived/fixed_bugs/BUG-001-a.md` 与 [fake](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md) 分开；`[` 不吞 [BUG-001-a.md](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md)。',
    '```markdown',
    '[fenced](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md)',
    '```',
  ].join('\n')
  const res = demoteLinksInMarkdown(src, text, rel => rel.includes('BUG-001'))
  assert.equal(res.demotedCount, 3)
  assert.ok(res.nextText.includes('BUG-001（`_backlog/_archived/fixed_bugs/BUG-001-a.md#s1`）'))
  assert.ok(res.nextText.includes('[BUG-060](../../../_backlog/_archived/fixed_bugs/BUG-060-keep.md)'))
  assert.equal(res.nextText.includes('`_backlog/_archived/fixed_bugs/BUG-001-a.md`（`_backlog/_archived/fixed_bugs/BUG-001-a.md`）'), false)
  assert.ok(res.nextText.includes('`_backlog/_archived/fixed_bugs/BUG-001-a.md` 与 fake（`_backlog/_archived/fixed_bugs/BUG-001-a.md`） 分开'))
  assert.ok(res.nextText.includes('[fenced](../../../_backlog/_archived/fixed_bugs/BUG-001-a.md)'))
})

test('planBacklogGc：分池热窗、挂起池免疫、Fail-Closed 硬链跳过、--demote-provenance 降级、指针裁剪与幂等性', () => {
  const files = new Map<string, string>([
    ['_backlog/_archived/fixed_bugs/BUG-001-pruned.md', BUG_BODY('BUG-001', 'tests/g1.test.ts')],
    ['_backlog/_archived/fixed_bugs/BUG-002-prov.md', BUG_BODY('BUG-002', 'tests/g2.test.ts')],
    ['_backlog/_archived/fixed_bugs/BUG-003-hard.md', BUG_BODY('BUG-003', 'tests/g3.test.ts')],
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
    ['_backlog/_archived/research/old-topic/README.md', '# Old Topic\n\n> 问题：x\n> 消费者：y\n> 产出的卡：[old](../../settled_issues/2026-10-01-old-issue.md)\n> 归档：2026-10-10\n> 结论：已吸收。\n'],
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
    ['docs/policy.md', '硬保护：[BUG-003](../_backlog/_archived/fixed_bugs/BUG-003-hard.md)\n'],
    ['notes/implemented/process/p.md', '溯源：[BUG-002](../../../_backlog/_archived/fixed_bugs/BUG-002-prov.md)\n'],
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
  const readFile = (rel: string): string | null => files.get(rel) ?? null

  // 1. 默认安全档（无 --include-research、无 --demote-provenance）：research 与 provenance 被跳过
  const safePlan = planBacklogGc({
    trackedFiles: [...files.keys()],
    readFile,
    ledger: emptyBacklogLedger(),
    archivedPointersDoc: pointersDoc,
    options: {
      pool: 'all',
      keepBugs: 1,
      keepIssues: 1,
      keepResearchDays: 30,
      includeResearch: false,
      demoteProvenance: false,
      today: '2026-12-13',
      parentSha: PARENT_SHA,
    },
  })
  assert.equal(safePlan.researchSkippedWithoutFlag, true)
  assert.deepEqual(safePlan.prunedFixedBugs, [1])
  assert.deepEqual(safePlan.prunedSettledIssues, [])
  assert.ok(safePlan.skipped.some(s => s.id === 'BUG-002' && s.reason === 'provenance-linked'))
  assert.ok(safePlan.skipped.some(s => s.id === 'BUG-003' && s.reason === 'hard-linked'))
  assert.ok(safePlan.skipped.some(s => s.id === '2026-10-01-old-issue' && s.reason === 'provenance-linked'))

  // 2. 全量代谢（--include-research --demote-provenance）：BUG-003 硬链仍跳过，其余出树
  const fullPlan = planBacklogGc({
    trackedFiles: [...files.keys()],
    readFile,
    ledger: emptyBacklogLedger(),
    archivedPointersDoc: pointersDoc,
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
  assert.deepEqual(fullPlan.prunedSettledIssues, ['2026-10-01-old-issue'])
  assert.equal(fullPlan.prunedResearch.map(r => r.slug).join(','), 'old-topic')
  assert.equal(fullPlan.keptCounts.suspended_bugs, 1)
  assert.equal(fullPlan.keptCounts.suspended_issues, 1)
  assert.equal(fullPlan.keptCounts.research_topics, 1)
  assert.ok(fullPlan.skipped.some(s => s.id === 'BUG-003' && s.reason === 'hard-linked'))
  assert.deepEqual(fullPlan.nextLedger.permanentGuards, {
    'tests/g1.test.ts': ['BUG-001'],
    'tests/g2.test.ts': ['BUG-002'],
  })
  assert.equal(fullPlan.nextLedger.watermark.nextBugIdFloor, 2)
  assert.equal(fullPlan.demotedFileCount, 2)
  assert.equal(fullPlan.removedPointerCount, 2)
  assert.deepEqual(fullPlan.nextArchivedPointersDoc.pointers.map(p => `${p.source}->${p.target}`), [
    '_backlog/_archived/settled_issues/README.md->notes/archived/readme-old.md',
    '_backlog/bugs/README.md->notes/archived/keep.md',
  ])

  const researchReadme = fullPlan.rewrittenFiles.find(r => r.rel === '_backlog/_archived/research/README.md')?.content ?? ''
  assert.ok(researchReadme.includes('## 冷史摘要（L1/L2）'))
  assert.ok(researchReadme.includes('| `old-topic/` | 已吸收。 | 2 | 2026-10-10 |'))
  assert.ok(researchReadme.includes('[hot-topic](./hot-topic/README.md)'))
  const suspendedReadme = fullPlan.rewrittenFiles.find(r => r.rel === '_backlog/_archived/suspended_bugs/README.md')?.content ?? ''
  assert.ok(suspendedReadme.includes('`_backlog/_archived/fixed_bugs/BUG-001-pruned.md`'))

  // 3. 应用计划后的二次运行必须 100% 幂等，且 computeNextBugId 单调不回退
  const nextFiles = new Map(files)
  for (const rel of fullPlan.prunedFiles) nextFiles.delete(rel)
  for (const rw of fullPlan.rewrittenFiles) nextFiles.set(rw.rel, rw.content)

  const secondPlan = planBacklogGc({
    trackedFiles: [...nextFiles.keys()],
    readFile: rel => nextFiles.get(rel) ?? null,
    ledger: fullPlan.nextLedger,
    archivedPointersDoc: fullPlan.nextArchivedPointersDoc,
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
  assert.deepEqual(secondPlan.prunedFiles, [])
  assert.deepEqual(secondPlan.rewrittenFiles, [])
  assert.equal(secondPlan.epochAdded, false)
  assert.equal(computeNextBugId(['_backlog/bugs/BUG-002-x.md'], fullPlan.nextLedger), 3)
  assert.equal(computeNextBugId([], { ...fullPlan.nextLedger, watermark: { nextBugIdFloor: 711 } }), 712)
})
