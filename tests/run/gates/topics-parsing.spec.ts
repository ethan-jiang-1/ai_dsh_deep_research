// topics 值解析回归（BUG-428 / BUG-429）：`lenses` 与 `depends_on` 的**值文法**只有一份实现。
//
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseTopicsReport } from '../../../checks/lib/gates/findings-core.ts'
interface ParsedTopicEntry {
  readonly id: string
  readonly role: string
  readonly lenses: readonly string[]
  readonly dependsOn: readonly string[]
  readonly mustAnswer: readonly string[]
}
function isParsedTopicEntry(value: unknown): value is ParsedTopicEntry {
  return typeof value === 'object'
    && value !== null
    && 'lenses' in value && Array.isArray(value.lenses)
    && 'dependsOn' in value && Array.isArray(value.dependsOn)
}
function parseTopicsTyped(text: string): {
  readonly topics: Map<string, ParsedTopicEntry>
  readonly lensUnparsable?: readonly string[]
  readonly issues: readonly string[]
} {
  const raw = parseTopicsReport(text)
  const topics = new Map<string, ParsedTopicEntry>()
  raw.topics.forEach((value: unknown, key: unknown) => {
    if (typeof key === 'string' && isParsedTopicEntry(value)) {
      topics.set(key, value)
    }
  })
  return { topics, lensUnparsable: raw.lensUnparsable, issues: raw.issues }
}
// 负例留证 2026-11-24：BUG-428——`lenses` 有三套读法：lensScanOf 认 `-*+`/大小写/严格括号，
test('BUG-428：lenses 行文法单一正本（等价 bullet/大小写同判；坏括号两侧都判读不出）', async () => {
  const { lensScanOf } = await import('../../../checks/lib/gates/protocol-core.ts')
  const doc = (lensLine: string) => `## T1: t\n\n- must_answer:\n  - a\n  - b\n- scope_role: primary\n${lensLine}\n`
  for (const line of ['- lenses: official', '* lenses: official', '+ lenses: official', '- LENSES: official', '- lenses: [official]', '- lenses：official']) {
    const text = doc(line)
    assert.deepEqual(lensScanOf(text).ids, ['official'], `lensScanOf 未认：${line}`)
    const parsed = [...parseTopicsTyped(text).topics.values()].flatMap(t => t.lenses)
    assert.deepEqual(parsed, ['official'], `parseTopicsReport 未认：${line}`)
  }
  const broken = doc('- lenses: [official')
  assert.ok(lensScanOf(broken).unparsable.length > 0, 'lensScanOf 必须报读不出')
  const report = parseTopicsTyped(broken)
  assert.deepEqual([...report.topics.values()].flatMap(t => t.lenses), [], 'parseTopicsReport 不得静默接受坏括号')
  assert.ok((report.lensUnparsable ?? []).length > 0, 'parseTopicsReport 必须把坏括号行交出来（同一条判据）')
})
// 负例留证 2026-11-24：BUG-429——depends_on 的括注被当成 topic id（`无（说明）` 变悬空依赖、
test('BUG-429：depends_on 剥括注与注记；「无（说明）」= 无依赖', () => {
  const doc = (dep: string) => `## T1: a\n\n- must_answer:\n  - x\n  - y\n- scope_role: primary\n- depends_on: 无\n\n## T2: b\n\n- must_answer:\n  - x\n  - y\n- scope_role: comparison\n- depends_on: ${dep}\n`
  const cases: ReadonlyArray<readonly [string, string[]]> = [
    ['T1', ['T1']],
    ['T1（实体集合）', ['T1']],
    ['无（**下游以此为准**）', []],
    ['T1、T2（**由 lead 纯综合，不派 analyst**）', ['T1', 'T2']],
  ]
  for (const [dep, expected] of cases) {
    const r = parseTopicsTyped(doc(dep))
    assert.deepEqual(r.topics.get('T2')?.dependsOn, expected, `depends_on: ${dep}`)
    assert.deepEqual(r.issues.filter(issue => /不存在/.test(issue)), [], `不得报假悬空：${dep}`)
  }
})
test('盘面正本：随包 templates/run/topics.md 可被 parseTopicsReport 解析且含议题节点', () => {
  const tmpl = readFileSync(join(import.meta.dirname, '../../../packages/deep-research-pack/content/templates/run/topics.md'), 'utf8')
  const r = parseTopicsTyped(tmpl)
  assert.ok(r.topics.size > 0)
})
