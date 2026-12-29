// verdict-conformance.spec.ts — 判据形状的不变量（D51）：结构位置决定判定，措辞不决定。
//
// 负例留证 2026-11-13：BUG-074 / BUG-141 / BUG-150——旧实现按语境关键词挑「最像的」。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { terminalReadiness } from '../../packages/deep-research-pack/src/public-api.ts'
import { readinessOf } from '../../checks/lib/shared/node-gate-contracts.ts'
import { fromMarkdown } from '../../checks/lib/test-infra/workspace-parsers.ts'
interface MdastTextNode {
  value?: string
  children?: MdastTextNode[]
}
const parseMarkdown = fromMarkdown as (src: string) => MdastTextNode
const mdastInlineText = (line: string) => {
  const tree = parseMarkdown(line)
  const visit = (node: MdastTextNode): string => {
    if (typeof node.value === 'string') return node.value
    if (Array.isArray(node.children)) return node.children.map(visit).join('')
    return ''
  }
  return visit(tree).trim()
}
test('不变量①：行首 Markdown 装饰与分隔符后的裸写 → 采用该值', () => {
  for (const value of ['PASS', 'FAIL']) {
    for (const prefix of ['', '## ', '### ', '> ', '- ', '* ', '> - ', '  - ', '1. ']) {
      assert.equal(terminalReadiness(`${prefix}readiness: ${value}\n`), value, `${prefix}readiness: ${value}`)
    }
    assert.equal(terminalReadiness(`readiness: ${value}；readiness: ${value}\n`), value, '同值重复不构成歧义')
  }
  assert.equal(terminalReadiness('## readiness（终局）: PASS\n'), 'PASS')
})
test('不变量②：散文前缀与整行包裹 → 不构成判定', () => {
  for (const lead of ['本轮 ', '随后 ', '旧轮记录：', '结论行：', '复核结论：', '⇒ ', '→ ', '见最终结论：']) {
    assert.equal(terminalReadiness(`${lead}readiness: PASS\n`), null, `${lead}readiness: PASS`)
  }
  const wrappedProse = [
    '**结论行：`readiness: PASS`**',
    '**⇒ 复核结论：`readiness: PASS`**（零 CRITICAL）',
    '**`readiness: PASS` 维持不变，且效力范围已复核。**',
  ]
  for (const line of wrappedProse) assert.equal(terminalReadiness(`${line}\n`), null, line)
  assert.equal(terminalReadiness('**readiness: PASS**\n'), 'PASS')
  assert.equal(terminalReadiness('`readiness: FAIL`\n'), 'FAIL')
  assert.equal(terminalReadiness('**readiness: PASS**（附条件）\n'), 'PASS')
})
test('不变量③：互斥读法 → 无法判定（不猜）', () => {
  const ambiguous = [
    'readiness: PASS；readiness: FAIL',
    'readiness: PASS。readiness: FAIL',
    'readiness: PASS；随后 readiness: FAIL',
    '旧轮记录：`readiness: PASS`；本轮真实终局：readiness: FAIL',
    '本轮 readiness: FAIL；旧轮 readiness: PASS',
  ]
  for (const line of ambiguous) assert.equal(terminalReadiness(`${line}\n`), null, line)
  assert.equal(terminalReadiness('readiness: PASS\n\n- **第 1 轮**：`readiness: FAIL` 血统\n'), 'PASS')
  assert.equal(terminalReadiness('## readiness: PASS | FAIL\n'), null)
  assert.equal(terminalReadiness('## readiness: FAIL\n\n| —— 结论 —— | **readiness: PASS** |\n'), 'FAIL')
})
test('不变量④：跨行次序按成文规则（末位 / 轮次）', () => {
  assert.equal(terminalReadiness('readiness: PASS\n\nreadiness: FAIL\n'), 'FAIL')
  assert.equal(terminalReadiness('# 第 2 轮（复审）—— readiness: PASS\n\n## 第 1 轮 readiness: FAIL\n'), 'PASS')
  assert.equal(terminalReadiness('## 第 1 轮 readiness: FAIL\n\n## 第 2 轮 readiness: FAIL\n'), 'FAIL')
})
test('不变量⑤：生成矩阵——单一结构判定采用；结构 + 相反散文 → null', () => {
  const positions = ['', '## ', '> ', '- ']
  const values = ['PASS', 'FAIL']
  const leads = ['', '随后 ', '本轮 ', '旧轮记录：']
  for (const position of positions) {
    for (const value of values) {
      for (const lead of leads) {
        const line = `${position}${lead}readiness: ${value}`
        const expected = lead === '' ? value : null
        assert.equal(terminalReadiness(`${line}\n`), expected, line)
      }
    }
  }
  for (const position of positions) {
    for (const value of values) {
      for (const lead of ['随后 ', '本轮 ']) {
        const line = `${position}readiness: ${value}；${lead}readiness: ${value === 'PASS' ? 'FAIL' : 'PASS'}`
        assert.equal(terminalReadiness(`${line}\n`), null, line)
      }
    }
  }
})
// 负例留证 2026-11-14：BUG-169（fenced code 里的判定被当正文）、BUG-170（`**readiness**:`
test('不变量⑥：fenced code 与标签加粗是结构，不是判定（BUG-169 / BUG-170）', () => {
  assert.equal(terminalReadiness('readiness: PASS\n\n```\nreadiness: FAIL\n```\n'), 'PASS', '真 PASS + 后置围栏 FAIL')
  assert.equal(terminalReadiness('readiness: FAIL\n\n```\nreadiness: PASS\n```\n'), 'FAIL', '真 FAIL + 后置围栏 PASS')
  assert.equal(terminalReadiness('```md\nreadiness: FAIL\n```\n\nreadiness: PASS\n'), 'PASS', '前置围栏 FAIL + 真 PASS')
  assert.equal(terminalReadiness('readiness: PASS\n\n~~~\nreadiness: FAIL\n~~~\n'), 'PASS', '~~~ 围栏同判')
  assert.equal(terminalReadiness('readiness: PASS\n\n```\nreadiness: FAIL\n'), 'PASS', '未闭合围栏按剩余全文处理')
  assert.equal(terminalReadiness('```\nreadiness: FAIL\n```\n'), null, '全文只有围栏示例 = 无判定')
  for (const line of [
    '**readiness**: FAIL',
    '- **readiness**: FAIL',
    '### **readiness**: FAIL',
    '__readiness__: FAIL',
    '`readiness`: FAIL',
    '## **readiness**：FAIL',
    '- __readiness__: **FAIL**',
  ]) {
    assert.match(mdastInlineText(line), /^readiness[：:]\s*FAIL$/, `${line} 在 mdast 下的纯文本应为 readiness: FAIL`)
    assert.equal(terminalReadiness(`${line}\n`), 'FAIL', line)
    assert.equal(readinessOf(`${line}\n`).pass, false, `${line} ↔ node-gate readinessOf (FAIL)`)
    const passLine = line.replace('FAIL', 'PASS')
    assert.equal(terminalReadiness(`${passLine}\n`), 'PASS', passLine)
    assert.equal(readinessOf(`${passLine}\n`).pass, true, `${passLine} ↔ node-gate readinessOf (PASS)`)
  }
  assert.equal(terminalReadiness('**结论**：**readiness: FAIL**\n'), null, '散文标签不夺权')
  assert.equal(terminalReadiness('**readiness**: PASS | FAIL\n'), null, '加粗标签的空模板仍是模板')
})
// 负例留证 2026-11-14：BUG-178/179——readiness 的块 mask 只认顶层 fence；blockquote fence、
test('不变量⑦：容器 / indented code / HTML 注释 / 标签加粗+短括号', () => {
  const F = '```'
  assert.equal(terminalReadiness(`readiness: PASS\n\n> ${F}\n> readiness: FAIL\n> ${F}\n`), 'PASS', 'blockquote fence 后置')
  assert.equal(terminalReadiness(`> ${F}\n> readiness: FAIL\n> ${F}\n\nreadiness: PASS\n`), 'PASS', 'blockquote fence 前置')
  assert.equal(terminalReadiness('readiness: PASS\n\n    readiness: FAIL\n'), 'PASS', 'indented code')
  assert.equal(terminalReadiness('readiness: PASS\n\n<!--\nreadiness: FAIL\n-->\n'), 'PASS', 'HTML 注释后置')
  assert.equal(terminalReadiness('readiness: FAIL\n\n<!--\nreadiness: PASS\n-->\n'), 'FAIL', 'HTML 注释不翻转')
  assert.equal(terminalReadiness('**readiness**（终局）：FAIL\n'), 'FAIL', '标签加粗 + 短括号')
  assert.equal(terminalReadiness('**readiness（终局）**：FAIL\n'), 'FAIL', '括号整体加粗')
  assert.equal(terminalReadiness('**结论**：readiness: FAIL\n'), null, '散文标签仍不夺权')
})
// 负例留证 2026-11-14：BUG-185——mask 先剥 HTML 注释再剥 fence，围栏里的 `<!--` 会吞掉
test('不变量⑧：围栏里的 <!-- 是代码内容，不开注释', () => {
  const F = '```'
  assert.equal(terminalReadiness(`${F}html\n<!--\n${F}\n\nreadiness: PASS\n`), 'PASS')
  assert.equal(terminalReadiness(`${F}html\n<!-- x -->\n${F}\n\nreadiness: FAIL\n`), 'FAIL')
  assert.equal(terminalReadiness('<!--\nreadiness: PASS\n-->\n\nreadiness: FAIL\n'), 'FAIL', '围栏外未闭合注释仍按剩余全文处理')
})
