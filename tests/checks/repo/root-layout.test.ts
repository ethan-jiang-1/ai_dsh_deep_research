// root-layout.test.ts — 根目录 tracked 顶层白名单判据的边界形态负控（keyless 纯 fs）。
//
// 被测 = checks/lib/repo/root-layout.ts（门禁 `root-layout` 的判据本体）。真入口反证住
// gates.e2e 的 root-layout-* 案例；本文件补"喂坏输入 → 点名报因"的每类边界形态，避免
// 只靠副本注入才能发现判据分支空转。负例留证 2026-12-09：删掉未登记分支的 push → 本文件
//   `未登记` 断言红；把 Note 点名检查改成恒 true → `未点名` 断言红（还原 → 绿）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isCalendarDate, rootLayoutProblems, rootUntrackedProblems, topLevelShape } from '../../../checks/lib/repo/root-layout.ts'

const FREEZE = '2026-12-09'
const NOTE = 'notes/implemented/process/2026-12-09-probe.md'
const NOTE_TEXT = '# Agent Note: probe\n\nStatus: implemented\n\n路径：`AGENTS.md` / `README.md` / `docs/`\n'

interface RegistryEntry {
  path: string
  kind: string
  role: string
  approved?: string
  note?: string
}

interface Registry {
  freeze: string
  note: string
  entries: RegistryEntry[]
}

const validRegistry = (): Registry => ({
  freeze: FREEZE,
  note: NOTE,
  entries: [
    { path: 'AGENTS.md', kind: 'file', role: '常驻指令' },
    { path: 'README.md', kind: 'file', role: '人类门面' },
    { path: 'docs', kind: 'dir', role: '现行合同' },
  ],
})

const TRACKED = ['AGENTS.md', 'README.md', 'docs/README.md']

const problemsOf = (
  registry: unknown,
  tracked: readonly string[] = TRACKED,
  readNote: (rel: string) => string | null = rel => (rel === NOTE ? NOTE_TEXT : null),
): string[] => rootLayoutProblems({ registry, tracked, readNote, minTrackedTopLevel: 1, minEntries: 1 })

const expectProblem = (problems: string[], needle: string): void => {
  assert.ok(problems.some(p => p.includes(needle)), `缺报因「${needle}」；实际：\n${problems.join('\n')}`)
}

test('root-layout: 合法登记零问题（下限注入 1，避开默认防空阈值）', () => {
  assert.deepEqual(problemsOf(validRegistry()), [])
})

test('root-layout: 未登记 tracked 顶层（目录 / 根文件）点名红', () => {
  expectProblem(problemsOf(validRegistry(), [...TRACKED, 'website/AGENTS.md']), '根目录出现未登记 tracked 目录「website/」')
  expectProblem(problemsOf(validRegistry(), [...TRACKED, 'NOTES.md']), '根目录出现未登记 tracked 文件「NOTES.md」')
})

test('root-layout: untracked 根 scratch 目录/文件点名红，已登记路径不误伤', () => {
  const registry = validRegistry()
  assert.deepEqual(rootUntrackedProblems({ untracked: [], registry }), [])
  expectProblem(rootUntrackedProblems({ untracked: ['$OUT/'], registry }), '根目录出现未登记 untracked 目录「$OUT/」')
  expectProblem(rootUntrackedProblems({ untracked: ['NOTES.md'], registry }), '根目录出现未登记 untracked 文件「NOTES.md」')
  assert.deepEqual(rootUntrackedProblems({ untracked: ['docs/README.md'], registry }), [], '已登记 docs/ 不得误伤')
})

test('root-layout: 幽灵条目（登记了但 tracked 面不存在）红', () => {
  const registry = validRegistry()
  registry.entries.push({ path: 'website', kind: 'dir', role: '幽灵' })
  expectProblem(problemsOf(registry), '登记了「website」但 tracked 面不存在')
})

test('root-layout: 批准 Note 不存在 / 未点名该路径 → 红（不能借别的 Note 的批文）', () => {
  const missing = validRegistry()
  const first = missing.entries[0]
  assert.ok(first !== undefined)
  first.note = 'notes/implemented/process/2099-01-01-missing.md'
  expectProblem(problemsOf(missing), '「AGENTS.md」的批准 Note 不在暂存面或不可读')

  const unrelated = validRegistry()
  const second = unrelated.entries[1]
  assert.ok(second !== undefined)
  second.note = NOTE
  // 同一篇 Note 点名了 AGENTS.md / README.md / docs/，但不点名 checks/ → 换一个未点名的路径。
  unrelated.entries.push({ path: 'checks', kind: 'dir', role: 'judge 面' })
  expectProblem(problemsOf(unrelated, [...TRACKED, 'checks/README.md']), '「checks」的批准 Note 未用反引号点名该路径')
})

test('root-layout: note 的 `..` 穿越被拒（不能借冻结层批文）', () => {
  const traversal = validRegistry()
  const first = traversal.entries[0]
  assert.ok(first !== undefined)
  first.note = 'notes/implemented/../archived/2026-09-30-old.md'
  const problems = problemsOf(traversal)
  expectProblem(problems, '不含 .. 的 .md 决策 Note')
  assert.ok(!problems.some(p => p.includes('未用反引号点名')), '穿越路径不得被当作可读 Note 继续做点名检查')
})

test('root-layout: kind 与盘上形态不一致 / approved 早于 freeze / 未知键 → 红', () => {
  const kind = validRegistry()
  const docs = kind.entries[2]
  assert.ok(docs !== undefined)
  docs.kind = 'file'
  expectProblem(problemsOf(kind), '「docs」登记为 file，但 tracked 面是目录')

  const early = validRegistry()
  const readme = early.entries[1]
  assert.ok(readme !== undefined)
  readme.approved = '2026-01-01'
  expectProblem(problemsOf(early), '的 approved（2026-01-01）早于 freeze')

  const typo = {
    freeze: FREEZE,
    note: NOTE,
    entries: [
      { path: 'AGENTS.md', kind: 'file', role: '常驻指令', approval: FREEZE },
      { path: 'README.md', kind: 'file', role: '人类门面' },
      { path: 'docs', kind: 'dir', role: '现行合同' },
    ],
  }
  expectProblem(problemsOf(typo), 'entries[0] 出现未知键「approval」')

  const topTypo = { ...validRegistry(), entries_typo: [] }
  expectProblem(problemsOf(topTypo), 'checks/root-layout.json 出现未知键「entries_typo」')
})

test('root-layout: 防空语料——默认阈值下顶层或登记簿过少即红', () => {
  const problems = rootLayoutProblems({
    tracked: ['AGENTS.md', 'README.md'],
    registry: { freeze: FREEZE, note: NOTE, entries: [{ path: 'AGENTS.md', kind: 'file', role: '常驻指令' }] },
    readNote: () => NOTE_TEXT,
  })
  expectProblem(problems, '防空语料：git ls-files 只解析到 2 个顶层条目')
  expectProblem(problems, '防空语料：根目录白名单只有 1 条')
})

test('root-layout: 顶层形态派生（目录 = 首段、根文件 = 整名、反斜杠归一）', () => {
  const shape = topLevelShape(['docs/README.md', 'AGENTS.md', 'checks\\verify\\verify.ts', ''])
  assert.deepEqual(shape.top, ['AGENTS.md', 'checks', 'docs'])
  assert.deepEqual([...shape.dirs].sort(), ['checks', 'docs'])
  assert.deepEqual([...shape.files], ['AGENTS.md'])
})

test('root-layout: 日历日校验拒绝"格式对、日期不存在"', () => {
  assert.equal(isCalendarDate('2026-12-09'), true)
  assert.equal(isCalendarDate('2026-02-31'), false)
  assert.equal(isCalendarDate('2026-13-01'), false)
  assert.equal(isCalendarDate('2026-1-1'), false)
  assert.equal(isCalendarDate(20261209), false)
})

test('盘面正本：checks/root-layout.json 条目形状与日期均合法', () => {
  const raw = JSON.parse(readFileSync(join(import.meta.dirname, '../../../checks/root-layout.json'), 'utf8')) as { freeze?: string; entries?: Array<{ approved?: string }> }
  assert.equal(isCalendarDate(raw.freeze), true)
  assert.ok(Array.isArray(raw.entries) && raw.entries.length >= 10)
  for (const e of raw.entries) assert.equal(isCalendarDate(e.approved ?? raw.freeze), true)
})
