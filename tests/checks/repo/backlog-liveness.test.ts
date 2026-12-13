// backlog-liveness 回归 — 问题/缺陷/调研/方法/归档池结构合同的 keyless 断言；
// 判据核心 = checks/lib/repo/backlog-liveness.ts（本测试即其反证记录）。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { backlogLivenessProblems } from '../../../checks/lib/repo/backlog-liveness.ts'

const METHOD_NAMES = ['requirements-elicitation', 'requirements-probes', 'requirements-synthesis',
  'validation-design', 'validation-evidence', 'validation-judgment', 'issue-to-note']
const ISSUE = '2026-10-08-sample.md'
const ISSUE_TEXT = '---\nstatus: 推敲中\nopened: 2026-10-08\n---\n\n# Sample\n> 状态：推敲中｜结论倾向：未定｜可关闭：否\n'
const BUG = 'BUG-018-sample.md'
const BUG_TEXT = '---\nstatus: 排查中\nseverity: P1\nopened: 2026-10-08\n---\n\n# Bug\n> 严重级别：P1（重要）｜发现：2026-10-08｜状态：排查中\n'
const READY_ISSUE = '2026-10-09-ready.md'
const READY_ISSUE_TEXT = '---\nstatus: 待落地\nopened: 2026-10-08\n---\n\n# Ready\n'
  + '> 立卡：2026-10-08 ｜ 状态：待落地 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否\n'
  + '> 去向：implemented — `notes/implemented/2026-10-08-ready.md`（交付时写）\n\n'
  + '## 验收标准\n1. 行为可观察。\n'
const READY_BUG = 'BUG-019-ready.md'
const PROSE_ONLY_FIX_EVIDENCE = '\n## 修复落地\n\n- **改动**：`checks/lib/fix.mjs`、`tests/checks/fix.test.mjs`\n- **红证**：`node --test tests/checks/fix.test.mjs`\n  ```\n  not ok 1 - old\n  ```\n- **绿证**：`node --test tests/checks/fix.test.mjs`\n  ```\n  ok 1 - new\n  ```\n'
const FIX_EVIDENCE = '\n## 修复落地\n\n```json fix-evidence\n' + JSON.stringify({
  changes: ['checks/lib/fix.mjs', 'tests/checks/fix.test.mjs'],
  red: { command: 'node --test tests/checks/fix.test.mjs', exit: 1, output: 'not ok 1 - old' },
  green: { command: 'node --test tests/checks/fix.test.mjs', exit: 0 },
  guard: { path: 'tests/checks/fix.test.mjs' },
}, null, 2) + '\n```\n'
const REPRO = '\n## 复现\n复现状态：稳定 — 局部测试。\n\n```sh\nnode --test tests/checks/fix.test.mjs\n```\n'
const READY_BUG_TEXT = '---\nstatus: 修复就绪\nseverity: P1\nopened: 2026-10-08\n---\n\n# BUG-019\n'
  + '> 严重级别：P1（重要）｜发现：2026-10-08｜状态：修复就绪\n\n'
  + '## 修复判据\n1. 回归测试通过。\n' + REPRO
const RESEARCH_BANNER = '---\nstatus: 调研中\nopened: 2026-10-08\n---\n\n# Example\n> 状态：调研中\n'
  + '> 问题：Why?\n> 消费者：none\n> 产出的卡：—\n> 结论：—\n\n## 材料\n'
  + '| [2026-10-08-evidence.md](2026-10-08-evidence.md) | evidence |\n'

interface BacklogFixture {
  repo: string
  root: string
  files: string[]
  put: (rel: string, text?: string, tracked?: boolean) => void
  check: () => string[]
}

function fixture(): BacklogFixture {
  const repo = mkdtempSync(join(tmpdir(), 'backlog-shape-'))
  onTestFinished(() => {
    assert.equal(resolve(repo), repo)
    assert.ok(repo.startsWith(join(tmpdir(), 'backlog-shape-')))
    rmSync(repo, { recursive: true, force: true })
  })
  const root = join(repo, '_backlog')
  const files: string[] = []
  const put = (rel: string, text = '# Shelf\n', tracked = true): void => {
    const path = join(root, rel)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
    if (tracked && !files.includes(`_backlog/${rel}`)) files.push(`_backlog/${rel}`)
  }
  put('README.md'); put('triggers.md'); put('_archived/README.md')
  for (const shelf of ['issues', 'bugs', 'research', 'methods', '_archived/settled_issues',
    '_archived/suspended_issues', '_archived/fixed_bugs', '_archived/suspended_bugs', '_archived/research']) put(`${shelf}/README.md`)
  for (const name of METHOD_NAMES) put(`methods/${name}.md`, `---\nname: ${name}\ndescription: Method\nwhenToUse: Need it\n---\n\n# Method\n`)
  put('methods/README.md', METHOD_NAMES.map(n => `${n}.md`).join('\n'))
  mkdirSync(join(repo, 'tests', 'checks'), { recursive: true })
  writeFileSync(join(repo, 'tests', 'checks', 'fix.test.mjs'), "test('probe', () => {})\n")
  return { repo, root, files, put, check: () => backlogLivenessProblems(root, files) }
}

function issue(f: BacklogFixture, text = ISSUE_TEXT, name = ISSUE): void {
  f.put(`issues/${name}`, text)
  f.put('issues/README.md', `${name}\n`)
}

function bug(f: BacklogFixture, text = BUG_TEXT, name = BUG): void {
  f.put(`bugs/${name}`, text)
  f.put('bugs/README.md', `${name}\n`)
}

test('empty shelves and indexed legacy archives remain valid', () => {
  const f = fixture()
  f.put('_archived/settled_issues/legacy.md', '# Frozen legacy decision\n')
  f.put('_archived/settled_issues/README.md', 'legacy.md\n')
  f.put('_archived/research/topic/README.md',
    '# Legacy\n> 问题：What?\n> 消费者：none\n> 产出的卡：—\n\n## 材料\n| [legacy.md](legacy.md) | evidence |\n')
  f.put('_archived/research/topic/legacy.md', '# Frozen evidence\n')
  f.put('_archived/research/README.md', 'topic/\n')
  assert.deepEqual(f.check(), [])
})

test('required tracked shelf cannot silently disappear', () => {
  const f = fixture()
  f.files.splice(f.files.indexOf('_backlog/issues/README.md'), 1)
  assert.ok(f.check().some(p => p.includes('issues/README.md must be tracked')))
})

test('active issue validates date, status, metadata order, mirror and graduation head', () => {
  const f = fixture()
  issue(f)
  assert.deepEqual(f.check(), [])
  const issueCases: ReadonlyArray<[string, string]> = [
    [ISSUE_TEXT.replace('status: 推敲中', 'status: 已结'), 'invalid status'],
    [ISSUE_TEXT.replace('opened: 2026-10-08', 'opened: yesterday'), 'needs opened'],
    [ISSUE_TEXT.replace('status: 推敲中\nopened: 2026-10-08', 'opened: 2026-10-08\nstatus: 推敲中'), 'status as first'],
    [ISSUE_TEXT.replace('可关闭：否', '可关闭：是'), 'closeable but still active'],
    [ISSUE_TEXT.replace('可关闭：否', '可关闭：是否未定'), 'must declare'],
    [ISSUE_TEXT.replace('> 状态：推敲中｜结论倾向：未定｜可关闭：否', ''), 'must declare'],
    [ISSUE_TEXT.replace('状态：推敲中｜', '状态：等人拍板｜'), 'mirror'],
    [ISSUE_TEXT.replace('结论倾向：未定', '结论倾向：尽快给个说法'), '结论倾向'],
  ]
  for (const [replacement, expected] of issueCases) {
    issue(f, replacement)
    assert.ok(f.check().some(p => p.includes(expected)), expected)
  }
})

test('待落地 is a ready gate: 现在做 + non-empty 验收标准 + 去向', () => {
  const f = fixture()
  issue(f, READY_ISSUE_TEXT, READY_ISSUE)
  assert.deepEqual(f.check(), [])
  const readyCases: ReadonlyArray<[string, string]> = [
    [READY_ISSUE_TEXT.replace('## 验收标准\n1. 行为可观察。\n', ''), '待落地'],
    [READY_ISSUE_TEXT.replace('1. 行为可观察。', ''), '待落地'],
    [READY_ISSUE_TEXT.replace('结论倾向：现在做', '结论倾向：以后做'), '待落地'],
    [READY_ISSUE_TEXT.replace('> 去向：implemented — `notes/implemented/2026-10-08-ready.md`（交付时写）\n', ''), '待落地'],
    [READY_ISSUE_TEXT.replace('> 去向：implemented', '> 去向：deferred'), '待落地'],
  ]
  for (const [text, expected] of readyCases) {
    issue(f, text, READY_ISSUE)
    assert.ok(f.check().some(p => p.includes(expected)), expected)
  }
})

test('every closed-set graduation value passes with free prose; archived cards skip the lifecycle checks', () => {
  const f = fixture()
  for (const head of ['未定', '现在做', '以后做', '不做', '并入已有']) {
    issue(f, ISSUE_TEXT.replace('结论倾向：未定', `结论倾向：${head}——附一句说明`))
    assert.deepEqual(f.check(), [], head)
  }
  // 归档卡豁免：退出值只查 CARD_STATES；状态行历史形态（原值 + 追加结论）不参与镜像互查。
  f.put('_archived/settled_issues/2026-10-08-done.md',
    '---\nstatus: 已结\nopened: 2026-10-08\n---\n\n# Done\n> 状态：推敲中 — 已结 2026-10-08：结论落地下文。\n')
  f.put('_archived/settled_issues/README.md', '2026-10-08-done.md\n')
  assert.deepEqual(f.check(), [])
})

test('closure quoted later in discussion does not close an issue', () => {
  const f = fixture()
  issue(f, `${ISSUE_TEXT}${'\n'.repeat(15)}> 状态：过去｜可关闭：是\n`)
  assert.deepEqual(f.check(), [])
})

test('bugs preserve BUG numbers and enforce severity; archive status metadata is checked when present', () => {
  const f = fixture()
  bug(f)
  assert.deepEqual(f.check(), [])
  bug(f, BUG_TEXT.replace('severity: P1', 'severity: P3').replace('严重级别：P1（重要）', '严重级别：P3'))
  assert.ok(f.check().some(p => p.includes('needs severity')))
  f.put('_archived/fixed_bugs/BUG-001-legacy.md', '---\nstatus: 排查中\nseverity: P1\nopened: 2026-10-08\n---\n')
  f.put('_archived/fixed_bugs/README.md', 'BUG-001-legacy.md\n')
  assert.ok(f.check().some(p => p.includes('invalid status for shelf')))
})

test('bug lifecycle enums and status-line mirror are enforced on active cards', () => {
  const f = fixture()
  for (const phase of ['排查中', '修复就绪', '修复落地', '等人拍板']) {
    const text = BUG_TEXT.replace('status: 排查中', `status: ${phase}`).replace('状态：排查中', `状态：${phase}`)
    const criteria = ['修复就绪', '修复落地'].includes(phase) ? `\n## 修复判据\n1. Probe.\n${REPRO}` : ''
    bug(f, `${text}${criteria}${phase === '修复落地' ? FIX_EVIDENCE : ''}`)
    assert.deepEqual(f.check(), [], phase)
  }
  bug(f, BUG_TEXT.replace('status: 排查中', 'status: 修复中').replace('状态：排查中', '状态：修复中'))
  assert.ok(f.check().some(p => p.includes('invalid status')))
  bug(f, BUG_TEXT.replace('状态：排查中', '状态：修复就绪'))
  assert.ok(f.check().some(p => p.includes('mirror')))
  bug(f, '---\nstatus: 排查中\nseverity: P1\nopened: 2026-10-08\n---\n\n# Bug\n')
  assert.ok(f.check().some(p => p.includes('needs a status line')))
  // 🔒 跟在记号后不破坏镜像（owner-only 触发标记的位置约定）。
  bug(f, BUG_TEXT.replace('status: 排查中', 'status: 等人拍板').replace('状态：排查中', '状态：等人拍板🔒'))
  assert.deepEqual(f.check(), [])
})

test('修复就绪/修复落地 need a non-empty 修复判据', () => {
  const f = fixture()
  bug(f, READY_BUG_TEXT, READY_BUG)
  assert.deepEqual(f.check(), [])
  for (const phase of ['修复就绪', '修复落地']) {
    const text = READY_BUG_TEXT.replace('status: 修复就绪', `status: ${phase}`).replace('状态：修复就绪', `状态：${phase}`)
    bug(f, phase === '修复落地' ? `${text}${FIX_EVIDENCE}` : text, READY_BUG)
    assert.deepEqual(f.check(), [], phase)
    bug(f, (phase === '修复落地' ? `${text}${FIX_EVIDENCE}` : text).replace('## 修复判据\n1. 回归测试通过。\n', ''), READY_BUG)
    assert.ok(f.check().some(p => p.includes('修复判据')), phase)
  }
})

test('修复就绪 needs a replayable command in ## 复现 or an explicit 未复现 protocol', () => {
  const f = fixture()
  // 缺整节 = 红；围栏里只有注释 = 红（「读码可证」不是可重放证据）。
  bug(f, READY_BUG_TEXT.replace(REPRO, ''), READY_BUG)
  assert.ok(f.check().some(p => p.includes('## 复现')), 'missing section')
  bug(f, READY_BUG_TEXT.replace('node --test tests/checks/fix.test.mjs', '# 读码结论：见源码分支'), READY_BUG)
  assert.ok(f.check().some(p => p.includes('replayable command')), 'comment-only fence')
  // 未复现必须带读法/协议行；带了就合法。
  bug(f, READY_BUG_TEXT.replace('复现状态：稳定 — 局部测试。', '复现状态：未复现 — 读码定位。'), READY_BUG)
  assert.ok(f.check().some(p => p.includes('读法/协议')), '未复现 without protocol')
  bug(f, READY_BUG_TEXT.replace('复现状态：稳定 — 局部测试。', '复现状态：未复现 — 读码定位；读法协议 = 对照源码分支与真实入口。'), READY_BUG)
  assert.deepEqual(f.check(), [])
})

test('research lives in a thread with a banner; topic/intent stay one-line and status-free', () => {
  const f = fixture()
  f.put('research/topic/README.md', RESEARCH_BANNER)
  f.put('research/topic/2026-10-08-evidence.md', '---\ntopic: Example\nintent: "Support decision"\n---\n\n# Evidence\n')
  f.put('research/README.md', 'topic/\n')
  assert.deepEqual(f.check(), [])
  f.put('research/topic/2026-10-08-evidence.md', '---\ntopic: Example\nintent: "Support decision"\nstatus: active\n---\n')
  assert.ok(f.check().some(p => p.includes('must not contain status')))
  f.put('research/topic/2026-10-08-evidence.md', '---\ntopic: Example\nintent: |\n  multiple lines\n---\n')
  assert.ok(f.check().some(p => p.includes('flat scalar mapping')))
})

test('research topic page carries phase status and a conclusion when 已定性', () => {
  const f = fixture()
  f.put('research/topic/README.md', RESEARCH_BANNER)
  f.put('research/topic/2026-10-08-evidence.md', '---\ntopic: Example\nintent: "Support"\n---\n\n# Evidence\n')
  f.put('research/README.md', 'topic/\n')
  assert.deepEqual(f.check(), [])
  f.put('research/topic/README.md', '# Example\n> 状态：调研中\n> 问题：Why?\n> 消费者：none\n> 产出的卡：—\n\n## 材料\n| [2026-10-08-evidence.md](2026-10-08-evidence.md) | evidence |\n')
  assert.ok(f.check().some(p => p.includes('frontmatter')), 'missing frontmatter')
  f.put('research/topic/README.md', RESEARCH_BANNER.replace('> 状态：调研中\n', ''))
  assert.ok(f.check().some(p => p.includes('status line')), 'missing status line')
  f.put('research/topic/README.md', RESEARCH_BANNER.replace('status: 调研中', 'status: 已定性').replace('状态：调研中', '状态：已定性'))
  assert.ok(f.check().some(p => p.includes('结论')), '已定性 needs conclusion')
  f.put('research/topic/README.md', RESEARCH_BANNER.replace('status: 调研中', 'status: 已定性').replace('状态：调研中', '状态：已定性').replace('> 结论：—', '> 结论：见 [evidence](2026-10-08-evidence.md)'))
  assert.deepEqual(f.check(), [])
})

test('research materials cannot sit flat at the shelf root', () => {
  const f = fixture()
  f.put('research/2026-10-08-flat.md', '---\ntopic: Example\nintent: "Support"\n---\n\n# Flat\n')
  f.put('research/README.md', '2026-10-08-flat.md\n')
  assert.ok(f.check().some(p => p.includes('平铺在 shelf 根')))
})

test('research threads need a banner, an index row and a material list', () => {
  const f = fixture()
  f.put('research/topic/2026-10-08-evidence.md', '---\ntopic: Example\nintent: "Support"\n---\n\n# Evidence\n')
  f.put('research/README.md', 'topic/\n')
  assert.ok(f.check().some(p => p.includes('README.md missing')), 'missing banner')
  f.put('research/topic/README.md', RESEARCH_BANNER.replace('| [2026-10-08-evidence.md](2026-10-08-evidence.md) | evidence |\n', ''))
  assert.ok(f.check().some(p => p.includes('未在题名页')), 'material not listed')
  f.put('research/topic/README.md', RESEARCH_BANNER)
  assert.deepEqual(f.check(), [])
  f.put('research/README.md', '# Empty\n')
  assert.ok(f.check().some(p => p.includes('未登记研究题')), 'thread not indexed')
})

test('research banner must name the question, consumer and spawned cards', () => {
  const f = fixture()
  f.put('research/topic/README.md', RESEARCH_BANNER
    .replace('> 问题：Why?\n', '').replace('> 消费者：none\n', '').replace('> 产出的卡：—\n', ''))
  f.put('research/topic/2026-10-08-evidence.md', '---\ntopic: Example\nintent: "Support"\n---\n\n# Evidence\n')
  f.put('research/README.md', 'topic/\n')
  const problems = f.check()
  for (const field of ['问题', '消费者', '产出的卡']) assert.ok(problems.some(p => p.includes(field)), field)
})

test('archived research also lives in threads, not flat at the shelf root', () => {
  const f = fixture()
  f.put('_archived/research/2026-10-08-flat.md', '# Frozen\n')
  f.put('_archived/research/README.md', '2026-10-08-flat.md\n')
  assert.ok(f.check().some(p => p.includes('平铺在 shelf 根')))
})

test('duplicate or malformed metadata and orphan indexes fail', () => {
  const f = fixture()
  issue(f, ISSUE_TEXT.replace('opened:', 'status: 推敲中\nopened:'))
  assert.ok(f.check().some(p => p.includes('unique flat scalar')))
  issue(f)
  f.put('issues/README.md', '# Empty index\n')
  assert.ok(f.check().some(p => p.includes('missing from issues/README.md index')))
})

test('methods require names and whenToUse, with actual fixed method files', () => {
  const f = fixture()
  f.put('methods/issue-to-note.md', '---\nname: other\ndescription: Method\n---\n')
  assert.ok(f.check().some(p => p.includes('name must match')))
  assert.ok(f.check().some(p => p.includes('needs whenToUse')))
})

test('tracked space-name file is checked; symlinks fail; untracked and runtime files are excluded', () => {
  const f = fixture()
  f.put('issues/invalid draft.md', ISSUE_TEXT)
  f.put('issues/README.md', 'invalid draft.md\n')
  assert.ok(f.check().some(p => p.includes('filename must be')))
  f.files.splice(f.files.indexOf('_backlog/issues/invalid draft.md'), 1)
  f.put('issues/untracked.md', '# Invalid\n', false)
  f.put('issues/runtime/ignored.md', '# Invalid\n', false)
  assert.deepEqual(f.check(), [])
  f.put('issues/link.md', '', false)
  const link = join(f.root, 'issues/link.md')
  assert.equal(resolve(link), link)
  rmSync(link)
  symlinkSync('../README.md', link)
  f.files.push('_backlog/issues/link.md')
  assert.ok(f.check().some(p => p.includes('must be a regular file')))
})

test('活跃清单不得指向已归档卡（2026-10-20 P0-3 反证）', () => {
  const f = fixture()
  f.put('_archived/settled_issues/legacy.md', '# Frozen legacy\n')
  f.put('_archived/settled_issues/README.md', 'legacy.md\n')
  f.put('issues/README.md', '## 活跃清单\n\n（当前无在办。）\n')
  assert.deepEqual(f.check(), [])
  f.put('issues/README.md', '## 活跃清单\n\n| 卡 |\n|---|\n| [legacy](../_archived/settled_issues/legacy.md) | 已归档 |\n')
  assert.ok(f.check().some(p => p.includes('活跃清单指向已归档卡')), '归档卡出现在活跃清单必须红')
})

test('已结/已修归档卡不得保留可关闭：否（2026-10-20 P0-3 反证）', () => {
  const f = fixture()
  f.put('_archived/settled_issues/legacy.md',
    '---\nstatus: 已结\nopened: 2026-10-08\n---\n\n# Frozen legacy\n> 状态：已结｜可关闭：否\n')
  f.put('_archived/settled_issues/README.md', 'legacy.md\n')
  assert.ok(f.check().some(p => p.includes('已归档（已结）仍写可关闭：否')), '归档后仍写否必须红')
  f.put('_archived/settled_issues/legacy.md',
    '---\nstatus: 已结\nopened: 2026-10-08\n---\n\n# Frozen legacy\n> 状态：已结｜可关闭：是\n')
  assert.deepEqual(f.check(), [])
})

// 负例留证 2026-11-13：D52——待落地卡在目标 Note 已存在时仍被当「准备进开发」，Note 早写无门可拦。
// 红配方：删掉 backlogLivenessProblems 的 dispositionTargetOf/existsSync 分支 → 本例变绿。
test('D52：待落地 + 去向 implemented 的目标 Note 已存在 → 红', () => {
  const f = fixture()
  issue(f, READY_ISSUE_TEXT, READY_ISSUE)
  const note = join(f.repo, 'notes', 'implemented', '2026-10-08-ready.md')
  mkdirSync(dirname(note), { recursive: true })
  writeFileSync(note, '# Note\n')
  const problems = f.check()
  assert.ok(problems.some(p => p.includes('Note 与卡关闭同变更')), problems.join('\n'))
})

test('D52：目标 Note 不在场时不误报；前置反引号/#fragment/多目标仍准确拦早写且不误报 docs/', () => {
  const f = fixture()
  issue(f, READY_ISSUE_TEXT, READY_ISSUE)
  const problems = f.check()
  assert.equal(problems.filter(p => p.includes('Note 与卡关闭同变更')).length, 0, problems.join('\n'))

  // 即使去向行前置非路径反引号或附带已存在的 docs/ 路径，也不得遮蔽真实 Note 或误报 docs/
  mkdirSync(join(f.repo, 'docs'), { recursive: true })
  writeFileSync(join(f.repo, 'docs', 'policy.md'), '# Policy\n')
  const notePath = join(f.repo, 'notes', 'implemented', '2026-10-08-ready.md')
  const fancyCard = READY_ISSUE_TEXT.replace(
    /> 去向：[^\n]*/,
    '> 去向：implemented — 先看 `docs/policy.md` 与 `foo`，再落 [Note](../../notes/implemented/2026-10-08-ready.md#decision)',
  )
  issue(f, fancyCard, READY_ISSUE)
  assert.equal(
    f.check().filter(p => p.includes('Note 与卡关闭同变更')).length,
    0,
    '已存在的 docs/policy.md 不应触发 Note 早写误报',
  )
  mkdirSync(dirname(notePath), { recursive: true })
  writeFileSync(notePath, '# Note\n')
  assert.ok(
    f.check().some(p => p.includes('Note 与卡关闭同变更')),
    '带前置反引号与 #fragment 的 Note 已存在时必须被 D52 判红',
  )

  // 三审防回归：相对 ../ 行内代码、带 title / <url> 链接、粗体去向头均不得绕过 D52
  const escapeCases: ReadonlyArray<[string, string]> = [
    ['相对 ../ 行内代码', '> 去向：implemented — `../../notes/implemented/2026-10-08-ready.md`'],
    ['带 title 链接', '> 去向：implemented — [Note](../../notes/implemented/2026-10-08-ready.md "早写")'],
    ['尖括号 <url>', '> 去向：implemented — [Note](<../../notes/implemented/2026-10-08-ready.md>)'],
    ['粗体去向头', '> **去向**：implemented — [Note](../../notes/implemented/2026-10-08-ready.md)'],
  ]
  for (const [label, line] of escapeCases) {
    issue(f, READY_ISSUE_TEXT.replace(/> 去向：[^\n]*/, line), READY_ISSUE)
    assert.ok(f.check().some(p => p.includes('Note 与卡关闭同变更')), `${label} 不得绕过 D52`)
  }

  // 四审防回归：D52 只拦真实 notes/implemented/*.md Note 文件，不误报目录 / README / archived / 待复活 rejected
  mkdirSync(join(f.repo, 'notes', 'implemented', 'process'), { recursive: true })
  writeFileSync(join(f.repo, 'notes', 'README.md'), '# Notes\n')
  mkdirSync(join(f.repo, 'notes', 'archived', 'architecture'), { recursive: true })
  writeFileSync(join(f.repo, 'notes', 'archived', 'architecture', '2026-09-24-old.md'), '# Old\n')
  mkdirSync(join(f.repo, 'notes', 'rejected', 'feature'), { recursive: true })
  writeFileSync(join(f.repo, 'notes', 'rejected', 'feature', '2026-09-24-ui-skin.md'), '# Rej\n')
  const falsePositiveCases: ReadonlyArray<[string, string]> = [
    ['目录路径', '> 去向：implemented — 交付时写进 `notes/implemented/process/`'],
    ['notes/README.md', '> 去向：implemented — `notes/implemented/process/2099-01-01-new.md`（见 [README](../../notes/README.md)）'],
    ['notes/archived/', '> 去向：implemented — `notes/implemented/process/2099-01-01-new.md`（参考 `notes/archived/architecture/2026-09-24-old.md`）'],
    ['待复活 rejected', '> 去向：implemented — `notes/implemented/feature/2099-01-01-skin.md`（同变更核销 [ui-skin](../../notes/rejected/feature/2026-09-24-ui-skin.md)）'],
  ]
  for (const [label, line] of falsePositiveCases) {
    issue(f, READY_ISSUE_TEXT.replace(/> 去向：[^\n]*/, line), READY_ISSUE)
    assert.equal(
      f.check().filter(p => p.includes('Note 与卡关闭同变更')).length,
      0,
      `${label} 不得触发 D52 Note 早写误报`,
    )
  }
})

test('D55 补强：活跃 修复落地 卡禁借旧 opened 日期走散文绕过，且活跃/已归档结构化 guard.path 必须在盘存活', () => {
  const f = fixture()
  const oldDateActiveProse = READY_BUG_TEXT.replace('status: 修复就绪', 'status: 修复落地').replace('状态：修复就绪', '状态：修复落地') + PROSE_ONLY_FIX_EVIDENCE
  bug(f, oldDateActiveProse, READY_BUG)
  assert.ok(f.check().some(p => p.includes('fix-evidence')), '活跃卡即使 opened < 2026-11-15 也必须带 json fix-evidence')

  f.files.splice(f.files.indexOf(`_backlog/bugs/${READY_BUG}`), 1)
  f.put('bugs/README.md', '# Empty\n')

  const archivedWithDeletedGuard = '---\nstatus: 已修\nseverity: P1\nopened: 2026-11-15\n---\n\n# BUG-900\n> 状态：已修｜可关闭：是\n\n## 修复判据\n1. ok\n\n## 修复落地\n\n```json fix-evidence\n' + JSON.stringify({
    changes: ['checks/lib/fix.mjs', 'tests/checks/deleted.test.mjs'],
    red: { command: 'node --test tests/checks/deleted.test.mjs', exit: 1 },
    green: { command: 'node --test tests/checks/deleted.test.mjs', exit: 0 },
    guard: { path: 'tests/checks/deleted.test.mjs' },
  }, null, 2) + '\n```\n'
  f.put('_archived/fixed_bugs/BUG-900-deleted-guard.md', archivedWithDeletedGuard)
  f.put('_archived/fixed_bugs/README.md', 'BUG-900-deleted-guard.md\n')
  assert.ok(f.check().some(p => p.includes('deleted.test.mjs')), '归档后删除 guard.path 必须被 backlog-liveness 判红')

  mkdirSync(join(f.repo, 'tests', 'checks'), { recursive: true })
  writeFileSync(join(f.repo, 'tests', 'checks', 'deleted.test.mjs'), "test('alive', () => {})\n")
  assert.deepEqual(f.check(), [])

  // 归档卡守卫经 test-path-redirects.json 合法迁移到新落点且新落点在盘存活 → 放行；新落点缺失 → 仍红。
  rmSync(join(f.repo, 'tests', 'checks', 'deleted.test.mjs'))
  mkdirSync(join(f.repo, 'checks'), { recursive: true })
  writeFileSync(join(f.repo, 'checks', 'test-path-redirects.json'), JSON.stringify({
    redirects: [{ from: 'tests/checks/deleted.test.mjs', to: 'tests/checks/moved.test.mjs' }],
  }))
  assert.ok(f.check().some(p => p.includes('deleted.test.mjs')), '重定向终点不在盘上时仍必须红')
  writeFileSync(join(f.repo, 'tests', 'checks', 'moved.test.mjs'), "test('moved', () => {})\n")
  assert.deepEqual(f.check(), [])
})

test('backlog-liveness 校验 _backlog/_archived/ledger.json：损坏/未跟踪/缺失守卫/重定向守卫/多池重叠', () => {
  const f = fixture()
  f.put('_archived/ledger.json', '{bad')
  assert.ok(f.check().some(p => p.includes('不是合法 JSON')))

  const validLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 5 },
    permanentGuards: ['tests/checks/absent-perm.test.ts'],
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 5]],
      settled_issues: [],
      research: [],
    }],
  }
  // 未跟踪 → 必须红
  const idx = f.files.indexOf('_backlog/_archived/ledger.json')
  if (idx !== -1) f.files.splice(idx, 1)
  f.put('_archived/ledger.json', JSON.stringify(validLedger), false)
  writeFileSync(join(f.repo, 'tests', 'checks', 'absent-perm.test.ts'), "test('perm', () => {})\n")
  assert.ok(f.check().some(p => p.includes('must be tracked')))

  // 删除守卫文件 → 红；补建守卫文件或经 redirect 迁至存在文件 → 绿
  f.files.push('_backlog/_archived/ledger.json')
  rmSync(join(f.repo, 'tests', 'checks', 'absent-perm.test.ts'))
  assert.ok(f.check().some(p => p.includes('absent-perm.test.ts')))

  mkdirSync(join(f.repo, 'checks'), { recursive: true })
  writeFileSync(join(f.repo, 'checks', 'test-path-redirects.json'), JSON.stringify({
    redirects: [{ from: 'tests/checks/absent-perm.test.ts', to: 'tests/checks/relocated-perm.test.ts' }],
  }))
  writeFileSync(join(f.repo, 'tests', 'checks', 'relocated-perm.test.ts'), "test('perm', () => {})\n")
  assert.deepEqual(f.check(), [])

  // 工作树活跃 pool 或 fixed_bugs 回生与冷账本重叠 → 红
  f.put('bugs/BUG-002-revived.md', '---\nstatus: 排查中\nseverity: P1\nopened: 2026-10-01\n---\n\n# BUG-002\n> 严重级别：P1｜发现：2026-10-01｜状态：排查中\n')
  f.put('bugs/README.md', 'BUG-002-revived.md\n')
  assert.ok(f.check().some(p => p.includes('不得与工作树重叠')))
})

// 负例留证 2026-12-13：BUG-777——backlog-liveness 硬编码三位 BUG-\d{3} 误拒 BUG-1000+ 合法文件名。
// 红配方：把 BUG_CARD_FILENAME_RE 改回 /^BUG-\d{3}-...$/ → BUG-1000 与 BUG-12345 均红。
test('BUG-777：backlog-liveness 接受四位/五位数 1000+ 活跃卡并仍拒两位数', () => {
  const f1000 = fixture()
  f1000.put('bugs/BUG-1000-example.md', BUG_TEXT)
  f1000.put('bugs/BUG-12345-five-digits.md', BUG_TEXT)
  f1000.put('bugs/README.md', '[BUG-1000](BUG-1000-example.md)\n[BUG-12345](BUG-12345-five-digits.md)\n')
  assert.deepEqual(f1000.check(), [])

  const fBad = fixture()
  fBad.put('bugs/BUG-12-too-short.md', BUG_TEXT)
  fBad.put('bugs/README.md', '[BUG-12](BUG-12-too-short.md)\n')
  assert.ok(fBad.check().some(p => p.includes('BUG-12-too-short.md') && p.includes('filename must preserve')))
})
