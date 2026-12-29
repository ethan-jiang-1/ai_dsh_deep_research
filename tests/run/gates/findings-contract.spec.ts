// findings-contract.spec.ts — findings gap 四态 / lens_gaps 消费者 / scope_role 闭集（BUG-252 / 256 / 253）。
//
// 负例留证 2026-11-18：BUG-252 / BUG-253 / BUG-256——把 gap 改成 maybe → 红；删 lens_gaps → 红；lens_gaps 写 [] → 红；
// 把 scope_role 写成 Primary → 门 L 红；各自还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findingsContractIssues, parseFindingsOf, parseTopicsOf } from '../../../checks/lib/gates/findings-core.ts'
import { validateFindingsDocument } from '../../../packages/deep-research-pack/src/lib/run/findings-schema.ts'
import { findingsGate } from '../../../checks/lib/gates/node-gate-run-gates.ts'
import { leadsGate } from '../../../checks/lib/gates/node-gate-run-gates.ts'

const makeBundle = () => mkdtempSync(join(tmpdir(), 'findings-contract-'))
const write = (dir: string, rel: string, text: string) => { writeFileSync(join(dir, rel), text) }
const issuesOf = (dir: string): string[] => {
  const res = findingsContractIssues(dir)
  assert.ok(res !== null)
  return res
}

function fixture() {
  const dir = makeBundle()
  mkdirSync(join(dir, 'evidence'), { recursive: true })
  write(dir, 'topics.md', '# Topics\n\n## T1: x\n\n- scope_role: primary\n- lenses: [official, academic]\n')
  write(dir, 'evidence/ev-a.md', '---\nsource_url: https://example.com/a\nretrieved_at: 2026-11-18\nquality: A\nfound_by: scout\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n\n# A\n')
  write(dir, 'findings.md', '# Findings\n\n## F1: x\n\n- 支撑证据: evidence/ev-a.md\n- lenses: [official]\n- lens_gaps: [academic]\n- gap: supported\n')
  return dir
}

test('合法 findings：gap 四态 + lens_gaps 差集一致（BUG-252 / BUG-256）', () => {
  const dir = fixture()
  try {
    assert.deepEqual(findingsContractIssues(dir), [])
    assert.deepEqual(parseFindingsOf('# F\n## F1: x\n- gap: supported\n').map(f => f.gap), ['supported'])
    const topics = parseTopicsOf('## T1: x\n- scope_role: primary\n- lenses: [a]\n') as ReadonlyMap<string, { readonly lenses: readonly string[] }>
    assert.equal(topics.get('T1')?.lenses[0], 'a')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('gap: maybe / 缺 lens_gaps / lens_gaps: [] / 假 gap id 都红', () => {
  const dir = fixture()
  try {
    write(dir, 'findings.md', '# Findings\n\n## F1: x\n\n- 支撑证据: evidence/ev-a.md\n- lenses: [official]\n- lens_gaps: [academic]\n- gap: maybe\n')
    assert.ok(issuesOf(dir).some(i => i.includes('gap「maybe」')))

    write(dir, 'findings.md', '# Findings\n\n## F1: x\n\n- 支撑证据: evidence/ev-a.md\n- lenses: [official]\n- gap: supported\n')
    assert.ok(issuesOf(dir).some(i => i.includes('缺 lens_gaps')))

    write(dir, 'findings.md', '# Findings\n\n## F1: x\n\n- 支撑证据: evidence/ev-a.md\n- lenses: [official]\n- lens_gaps: []\n- gap: supported\n')
    assert.ok(issuesOf(dir).some(i => i.includes('空列表')))

    write(dir, 'findings.md', '# Findings\n\n## F1: x\n\n- 支撑证据: evidence/ev-a.md\n- lenses: [official]\n- lens_gaps: [bogus]\n- gap: supported\n')
    assert.ok(issuesOf(dir).some(i => i.includes('不在 topics.lenses')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('lens_gaps 与 topics − evidence 差集不一致 → 红（256 的差集对账）', () => {
  const dir = fixture()
  try {
    write(dir, 'findings.md', '# Findings\n\n## F1: x\n\n- 支撑证据: evidence/ev-a.md\n- lenses: [official]\n- lens_gaps: 无\n- gap: supported\n')
    assert.ok(issuesOf(dir).some(i => i.includes('差集不一致') && i.includes('academic')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('scope_role 非法/大小写错 → 门 L 红；合法四值放行（BUG-253）', () => {
  const dir = makeBundle()
  try {
    write(dir, 'topics.md', '# Topics\n\n## T1: x\n\n- scope_role: Primary\n- lenses: [official]\n')
    write(dir, 'leads.md', '# Leads\n\n## 方向: x\n\n- 状态: 建议挖深\n- 支持来源: （A）\n- 关键线索: y\n- 建议 owner: T1\n')
    const red = leadsGate(dir)
    assert.equal(red.status, 'RED')
    assert.match(red.detail, /scope_role「Primary」非法/)
    for (const role of ['primary', 'synthesis', 'comparison', 'supporting']) {
      write(dir, 'topics.md', `# Topics\n\n## T1: x\n\n- scope_role: ${role}\n- lenses: [official]\n`)
      assert.notEqual(leadsGate(dir).status, 'RED', `${role} 是合法值，不得红`)
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-18：BUG-260 / BUG-261 / BUG-262 / BUG-263——无 lens+missing evidence、F2 缺 lens_gaps、[] 误伤、重复 F1 各自红。
// ── 260–266 / 277 / 279：块级 / ID / 图 / 外键（2026-11-18）────────────────────
interface FindingBlockInput {
  id: string
  evidence?: string
  lenses?: string[]
  lensGaps?: string
  gap?: string
}
function writeTopic(_dir: string, id: string, role = 'primary', lenses = ['official'], must = ['q1', 'q2'], deps: string[] = []) {
  const lines = [`## ${id}: x`, '', '- must_answer:', ...must.map(q => `  - ${q}`), `- scope_role: ${role}`]
  if (deps.length > 0) lines.push(`- depends_on: ${deps.join(', ')}`)
  lines.push(`- lenses: [${lenses.join(', ')}]`, '')
  return lines.join('\n')
}
function writeFindings(dir: string, blocks: FindingBlockInput[]) {
  const text = ['# Findings', '']
  for (const b of blocks) {
    text.push(`## ${b.id}: x`, '', `- 支撑证据: ${b.evidence ?? 'evidence/ev-a.md'}`)
    if (b.lenses !== undefined) text.push(`- lenses: [${b.lenses.join(', ')}]`)
    if (b.lensGaps !== undefined) text.push(`- lens_gaps: ${b.lensGaps}`)
    text.push(`- gap: ${b.gap ?? 'supported'}`, '')
  }
  writeFileSync(join(dir, 'findings.md'), text.join('\n'))
}

test('BUG-260：无 lens 时支撑证据不存在也红（存在性不再被 lens 条件吞掉）', () => {
  const dir = makeBundle()
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    write(dir, 'topics.md', `# Topics\n\n${writeTopic(dir, 'T1', 'primary', [])}`)
    write(dir, 'evidence/ev-a.md', '---\nsource_url: https://example.com/a\nretrieved_at: 2026-11-18\nquality: A\nfound_by: scout\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n')
    writeFindings(dir, [{ id: 'F1', evidence: 'evidence/missing.md' }])
    assert.ok(issuesOf(dir).some(i => i.includes('支撑证据 evidence/missing.md 不存在')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-261 / BUG-262：lens_gaps 按块——缺行只报该块；[] 不误伤「无」块', () => {
  const dir = fixture()
  try {
    writeFindings(dir, [
      { id: 'F1', evidence: 'evidence/ev-a.md', lenses: ['official'], lensGaps: '无' },
      { id: 'F2', evidence: 'evidence/ev-a.md', lenses: ['official'] },
    ])
    let issues = issuesOf(dir)
    assert.ok(issues.some(i => i.includes('F2 有 lenses 但缺 lens_gaps')), 'F2 缺行必须报')
    assert.ok(!issues.some(i => i.includes('F1 有 lenses 但缺 lens_gaps')), 'F1 有行不得被报')

    writeFindings(dir, [
      { id: 'F1', evidence: 'evidence/ev-a.md', lenses: ['official'], lensGaps: '[]' },
      { id: 'F2', evidence: 'evidence/ev-a.md', lenses: ['official'], lensGaps: '无' },
    ])
    issues = issuesOf(dir)
    assert.equal(issues.filter(i => i.includes('空列表')).length, 1, '只有 F1 的 [] 该报')
    const emptyListIssue = issues.find(i => i.includes('空列表'))
    assert.ok(emptyListIssue !== undefined)
    assert.match(emptyListIssue, /F1/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-263：重复 F# 红（引用主键唯一）', () => {
  const dir = fixture()
  try {
    writeFindings(dir, [
      { id: 'F1', evidence: 'evidence/ev-a.md', lenses: ['official'], lensGaps: '无' },
      { id: 'F1', evidence: 'evidence/ev-a.md', lenses: ['official'], lensGaps: '无' },
    ])
    assert.ok(issuesOf(dir).some(i => i.includes('重复 F#')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-21：BUG-341——一行式 findings / 无冒号标题必须在报错里点名修正形态，
// 而不是笼统的「无 F# 块」（现场 = A 的 `- F1｜…` 与 B 的 `## F1 `）。
test('BUG-341：一行式 F# 与无冒号标题 → 报错点名正确形态', () => {
  const dir = fixture()
  try {
    write(dir, 'findings.md', '# Findings\n\n- F1｜版本号：19。支撑：evidence/ev-a.md。lenses: official｜gap: supported\n')
    assert.ok(issuesOf(dir).some(i => i.includes('一行式')))
    write(dir, 'findings.md', '# Findings\n\n## F1 版本号：19\n\n- 支撑证据: evidence/ev-a.md\n- gap: supported\n')
    assert.ok(issuesOf(dir).some(i => i.includes('缺冒号')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-24：BUG-422——`gap: supported` 的定义是「有支撑证据」，但门只查「写了指针
// 但文件不存在」。删掉 `- 支撑证据：` 行后，无证据的 supported 与有证据完全同判 → 交付门漏洞。
// 红配方：删掉 supported 的「必须有 ≥1 指针」判据。
test('BUG-422：gap: supported 但没有任何支撑证据 → RED（无证据不得判 supported）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'findings-422-'))
  try {
    writeFileSync(join(dir, 'findings.md'), [
      '## F1：核心结论', '', '- gap：supported', '',
    ].join('\n'), 'utf8')
    const gate = findingsGate(dir)
    assert.equal(gate.status, 'RED', `无证据的 supported 必须红（实际 ${gate.status}：${gate.detail}）`)
    assert.match(gate.detail, /支撑证据/)
    assert.ok(findingsContractIssues(dir)?.some(issue => /支撑证据/.test(issue)), '契约核也要报同一条')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负控：其它 gap 态（needs_search/contradicted/insufficient）本就没有证据，不得被这条误伤。
test('BUG-422 负控：needs_search/insufficient 无证据仍合规', () => {
  const dir = mkdtempSync(join(tmpdir(), 'findings-422b-'))
  try {
    writeFileSync(join(dir, 'findings.md'), [
      '## F1：待查', '', '- gap：needs_search', '',
      '## F2：证据不足', '', '- gap：insufficient', '',
    ].join('\n'), 'utf8')
    assert.deepEqual(findingsContractIssues(dir), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('EXP-048 findingsContractIssues：findings.md 内反引号/加粗修饰的 lens id 不得误报非法', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'findings.md'), [
      '# Findings',
      '',
      '## F1：装饰列表与 lens',
      '',
      '- 支撑证据: evidence/ev-a.md',
      '- lenses: [`official`]',
      '- lens_gaps: academic',
      '- gap: supported',
    ].join('\n'))
    assert.deepEqual(findingsContractIssues(dir), [], '反引号修饰的 [`official`] 与 topics 同口径合法')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-22：BUG-1064 — parseFindingsOf 用 ASCII 小写正则丢弃中文与大写 .MD 证据引用。
test('BUG-1064 findings-core：支撑证据提取保留中文与大写 .MD 证据卡名', () => {
  const blocks = parseFindingsOf([
    '## F1：Unicode 与大写扩展名',
    '- 支撑证据: evidence/证据-1.md, evidence/E1.MD',
    '- gap: supported',
  ].join('\n'))
  assert.deepEqual(blocks[0]?.evidence, ['evidence/证据-1.md', 'evidence/E1.MD'])
})

// 负例留证 2026-12-23：BUG-1188 — 多行支撑证据累加、F1/F01 重号与缺口卡支撑 supported 拦截。
test('BUG-1188: findings-core accumulates multiple 支撑证据 lines, catches F1/F01 duplicates, and rejects gap cards backing supported', () => {
  const parsed = parseFindingsOf([
    '## F1：结论', '- 支撑证据：evidence/e1.md', '- 支撑证据：evidence/e2.md', '- gap: supported',
  ].join('\n'))
  assert.deepEqual(parsed[0]?.evidence, ['evidence/e1.md', 'evidence/e2.md'])

  const dir = makeBundle()
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'evidence', 'e1.md'), '---\nlens: official\nsupports: T1\nquality: D\n---\n# 缺口卡\n本卡不承载任何结论\n')
    writeFileSync(join(dir, 'findings.md'), [
      '## F1：结论一', '- 支撑证据：evidence/e1.md', '- gap: supported', '',
      '## F01：重复结论', '- 支撑证据：evidence/e1.md', '- gap: insufficient',
    ].join('\n'))
    const issues = findingsContractIssues(dir) ?? []
    assert.equal(issues.some(i => i.includes('重复')), true)
    assert.equal(issues.some(i => i.toLowerCase().includes('gap')), true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Wave B1a 单源 validateFindingsDocument：拒 ### F1: / 重复 F#，允非 supported 空 evidence: []，忽略围栏示例', () => {
  assert.ok(validateFindingsDocument('### F1: x\n- gap: supported\n- 支撑证据: evidence/e1.md\n').some(i => i.includes('### F')))
  assert.ok(validateFindingsDocument('## F1: a\n- gap: supported\n- 支撑证据: evidence/e1.md\n## F01: b\n- gap: insufficient\n').some(i => i.includes('重复')))
  assert.deepEqual(
    validateFindingsDocument('```md\n### F9: 围栏示例\n```\n## F1: 待补搜\n- gap: needs_search\n- 支撑证据: 无\n- lenses: [official]\n- lens_gaps: [quant]\n'),
    [],
  )
  assert.ok(validateFindingsDocument('## F1: x\n- gap: supported\n- 支撑证据: 无\n').some(i => i.includes('evidence/')))
})
