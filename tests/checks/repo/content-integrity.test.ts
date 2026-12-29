// content-integrity.test.ts — 随包内容/模板/技能完整性守卫正反控回归（RS7 反 Goodhart，Pass → Fail → Pass）。
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'vitest'
import {
  checkContentIntegrity,
  checkMarkdownIntegrity,
  checkTemplateIntegrity,
} from '../../../checks/lib/repo/content-integrity.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')

test('真包 packages/deep-research-pack 全部随包内容与技能通过 content-integrity（防空语料 >= 20）', () => {
  const report = checkContentIntegrity(PACK)
  assert.ok(report.scanned >= 20, `扫描文件数过少：${report.scanned}`)
  assert.deepEqual(report.issues, [], `真包检出完整性缺陷：\n${report.issues.map(i => i.detail).join('\n')}`)
})

test('悬挂截断与多行续行：断句「、」「——」「=」必红，正常折行续句必绿', () => {
  const goodWrapped = [
    '---',
    'id: official',
    '---',
    '- **when**：状态、价目、规则、',
    '  主体信息；不含主观预测。',
    '- **seek**：官网与文档。',
    '```md',
    '- **example**：故意截断、',
    '```',
  ].join('\n')
  assert.deepEqual(checkMarkdownIntegrity('content/lenses/official.md', goodWrapped), [])

  for (const [label, line] of [
    ['comma', '- **when**：状态、价目、'],
    ['em-dash', '- **seek**：主体官方域清单——'],
    ['equals', '- **bias**：高估「写下来的规则 =」'],
  ] as const) {
    const text = label === 'equals' ? '- **bias**：高估「写下来的规则 =' : line
    const issues = checkMarkdownIntegrity('content/lenses/official.md', text)
    assert.ok(issues.some(i => i.rule === 'dangling-truncation'), `${label} 必须触发 dangling-truncation`)
  }
})

test('中文成对标点失衡必红，行内代码与闭合对必绿', () => {
  assert.deepEqual(
    checkMarkdownIntegrity('presets/lead/skills/x/SKILL.md', '使用「官方口径」（含 `「` 示例）核验。'),
    [],
  )
  const issues = checkMarkdownIntegrity('content/lenses/adversarial.md', '- **bias**：不把「没搜到反例当成已证伪。')
  assert.ok(issues.some(i => i.rule === 'unbalanced-cjk-brackets'))
})

test('有序列表跳号 1→2→3→5 必红，连续 1→2→3→4 与分节重起必绿', () => {
  const bad = [
    '## 流程',
    '1. 第一步',
    '2. 第二步',
    '3. 第三步',
    '5. 第五步',
  ].join('\n')
  assert.ok(checkMarkdownIntegrity('presets/lead/skills/synthesis/SKILL.md', bad).some(i => i.rule === 'skipped-step-number'))

  const good = [
    '## 流程',
    '1. 第一步',
    '   说明续行',
    '2. 第二步',
    '3. 第三步',
    '## 下一节',
    '1. 新节第一步',
  ].join('\n')
  assert.deepEqual(checkMarkdownIntegrity('presets/lead/skills/synthesis/SKILL.md', good), [])
})

test('模板压缩/单行 JS 与 delivered.json 自相矛盾必红，多行合规模板必绿', () => {
  assert.ok(
    checkTemplateIntegrity('content/templates/run/claims.json', '{"version":2,"finalRef":1}').some(i => i.rule === 'minified-template'),
  )
  assert.ok(
    checkTemplateIntegrity('content/templates/run/claims.json', '{\n  "version": 2\n}').some(i => i.detail.includes('结尾换行符')),
  )
  assert.ok(
    checkTemplateIntegrity('content/waves/lens-fanout.js', 'const a=1;\nconst b=2;\nconst c=3;\n').some(i => i.rule === 'minified-template'),
  )
  const minifiedJsLine = Array.from({ length: 12 }, (_, idx) => (idx === 5 ? 'const a = 1; '.repeat(25) : `const v${idx} = ${idx};`)).join('\n') + '\n'
  assert.ok(
    checkTemplateIntegrity('content/waves/lens-fanout.js', minifiedJsLine).some(i => i.rule === 'minified-template'),
    '12 行 JS 中 >240 字符压缩代码行仍须触发 minified-template',
  )
  const longPromptJs = Array.from({ length: 12 }, (_, idx) => (
    idx === 5 ? `  \`Boundaries: ${'gather evidence from web_search and web_fetch only; '.repeat(8)}\`,` : `const v${idx} = ${idx};`
  )).join('\n') + '\n'
  assert.deepEqual(
    checkTemplateIntegrity('content/waves/lens-fanout.js', longPromptJs),
    [],
    '12 行 JS 中的纯模板字面量提示行应放行',
  )
  const contradictory = JSON.stringify({
    version: 1,
    slug: 'drt_x',
    audit: { critical: 0, sha256: 'no machine audit (install-only)' },
  }, null, 2) + '\n'
  assert.ok(
    checkTemplateIntegrity('content/templates/run/delivered.json', contradictory).some(i => i.rule === 'contradictory-delivered-template'),
  )
  const validDelivered = JSON.stringify({
    version: 1,
    slug: 'drt_x',
    audit: { critical: 0, sha256: '<由 run-accept 在机审后写入>' },
  }, null, 2) + '\n'
  assert.deepEqual(checkTemplateIntegrity('content/templates/run/delivered.json', validDelivered), [])

  // RS7 补强负控：JSON 含 URL 的压缩超长行、JS 模板插值塞多语句、引用块截断、URL 后紧接中文右括号
  const urlBypassJson = `{\n  "a": "${'x'.repeat(420)}", "u": "https://example.com"\n}\n`
  assert.ok(checkTemplateIntegrity('content/templates/run/claims.json', urlBypassJson).some(i => i.rule === 'minified-template'))
  const jsInterpBypass = Array.from({ length: 12 }, (_, idx) => (
    idx === 5 ? `  \`hi \${${'a=1;'.repeat(80)}}\`,` : `const v${idx} = ${idx};`
  )).join('\n') + '\n'
  assert.ok(checkTemplateIntegrity('content/waves/lens-fanout.js', jsInterpBypass).some(i => i.rule === 'minified-template'))
  assert.ok(checkMarkdownIntegrity('content/lenses/historical.md', '- **when**：变更历史，').some(i => i.rule === 'dangling-truncation'))
  assert.ok(checkMarkdownIntegrity('content/lenses/historical.md', '- **when**：版本 +').some(i => i.rule === 'dangling-truncation'))
  assert.ok(checkMarkdownIntegrity('content/lenses/structural.md', '- **when**：忽略长尾/').some(i => i.rule === 'dangling-truncation'))
  assert.ok(checkMarkdownIntegrity('content/lenses/official.md', '> 状态、价目、\n>\n> 不把「没搜到反例').length >= 2)
  assert.deepEqual(checkMarkdownIntegrity('content/lenses/official.md', '参见（https://example.com/doc）说明。'), [])
})
