// topics-contract.spec.mjs — topics 的 ID/图/数量/lens 闭集（BUG-264 / 265 / 266 / 277；keyless）。
//
// 负例留证 2026-11-18：BUG-264 / BUG-265 / BUG-266 / BUG-277——重复 T1、must_answer 0/6、depends_on 未知/自依赖/环、lenses bogus
// → 各自用例红；合法图 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LENS_IDS, parseTopicsReport, topicsContractIssues } from '../../../checks/lib/gates/findings-core.mjs'

interface ParsedTopic {
  id: string
  role: string
  lenses: string[]
  dependsOn: string[]
  mustAnswer: string[]
}

interface ParsedTopicsReport {
  topics: Map<string, ParsedTopic>
  duplicates: string[]
  issues: string[]
  lensUnparsable: string[]
}

const parseTopics = parseTopicsReport as (text: string) => ParsedTopicsReport

function dirOf(text: string) {
  const dir = mkdtempSync(join(tmpdir(), 'topics-contract-'))
  writeFileSync(join(dir, 'topics.md'), text)
  return dir
}
const topic = (id: string, { role = 'primary', lenses = ['official'], must = ['q1', 'q2'], deps }: { role?: string; lenses?: string[]; must?: string[]; deps?: string } = {}) => [
  `## ${id}: x`, '', '- must_answer:', ...must.map(q => `  - ${q}`), `- scope_role: ${role}`,
  ...(deps === undefined ? [] : [`- depends_on: ${deps}`]), `- lenses: [${lenses.join(', ')}]`, '',
].join('\n')

test('合法 topics：T# 唯一、must_answer 2–5、depends_on 无环、lens id 真实', () => {
  const dir = dirOf(`# Topics\n\n${topic('T1')}${topic('T2', { deps: 'T1', lenses: ['quant'] })}`)
  try { assert.deepEqual(topicsContractIssues(dir), []) } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('重复 T# 红；must_answer 0/6 红；lens bogus 红（BUG-264 / BUG-266 / BUG-277）', () => {
  let dir = dirOf(`# Topics\n\n${topic('T1')}${topic('T1', { role: 'comparison' })}`)
  try {
    const dupIssues = topicsContractIssues(dir)
    assert.ok(dupIssues !== null && dupIssues.some(i => i.includes('重复 T#')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
  for (const must of [[], ['q1'], ['q1','q2','q3','q4','q5','q6']]) {
    dir = dirOf(`# Topics\n\n${topic('T1', { must })}`)
    try {
      const mustIssues = topicsContractIssues(dir)
      assert.ok(mustIssues !== null && mustIssues.some(i => i.includes('must_answer 数量')))
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }
  dir = dirOf(`# Topics\n\n${topic('T1', { lenses: ['bogus'] })}`)
  try {
    const lensIssues = topicsContractIssues(dir)
    assert.ok(lensIssues !== null && lensIssues.some(i => i.includes('不是真实 lens id')))
    assert.deepEqual(LENS_IDS, ['academic', 'adversarial', 'historical', 'official', 'practitioner', 'quant', 'regulatory', 'structural'])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('depends_on 未知/自依赖/环 → 红（BUG-265）', () => {
  for (const text of [
    `# Topics\n\n${topic('T1', { deps: 'T9' })}`,
    `# Topics\n\n${topic('T1', { deps: 'T1' })}`,
    `# Topics\n\n${topic('T1', { deps: 'T2' })}${topic('T2', { deps: 'T1' })}`,
  ]) {
    const dir = dirOf(text)
    try {
      const issues = topicsContractIssues(dir)
      assert.ok(issues !== null && issues.some(i => /不存在|指向自身|成环/.test(i)), JSON.stringify(issues))
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }
})

test('parseTopicsReport 保留 depends_on/must_answer，供图/数量消费', () => {
  const report = parseTopics(`# Topics\n\n${topic('T1', { deps: '无' })}`)
  const t1 = report.topics.get('T1')
  assert.ok(t1 !== undefined)
  assert.deepEqual(t1.dependsOn, [])
  assert.equal(t1.mustAnswer.length, 2)
})

test('EXP-042 topicsContractIssues：非法 scope_role 值与无法解析的 lenses 行必须报红', () => {
  let dir = dirOf(`# Topics\n\n${topic('T1', { role: 'bogus_role' })}`)
  try {
    assert.ok((topicsContractIssues(dir) ?? []).some(i => i.includes('scope_role') || i.includes('bogus_role')), '非法 scope_role 必须红')
  } finally { rmSync(dir, { recursive: true, force: true }) }

  dir = dirOf('# Topics\n\n## T1: x\n\n- must_answer:\n  - q1\n  - q2\n- scope_role: primary\n- lenses: [official\n')
  try {
    assert.ok((topicsContractIssues(dir) ?? []).some(i => /lenses/i.test(i)), '断括号的 lenses 行在 topicsContractIssues 必须报红')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
