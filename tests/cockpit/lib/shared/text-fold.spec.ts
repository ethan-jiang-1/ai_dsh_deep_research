// text-fold 回归 — pack 折算文本与 BOM/换行契约对照 mdast-util-from-markdown 与 PBT（R4 升级为 external）。
// 负例留证 2026-10-21：把 truncateWithEllipsis 改为原样返回 → 「截断」用例红；
// 把 flattenMarkdownInline 的 `**` 剥除去掉 → 「行内强调」用例红；还原 → 全绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { fromMarkdown } from '../../../../checks/lib/test-infra/workspace-parsers.mjs'
import { flattenMarkdownInline, linesOf, stripBom, truncateWithEllipsis } from '../../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'

interface MdastNodeLike {
  readonly value?: unknown
  readonly children?: readonly MdastNodeLike[]
}

const parseMarkdown = fromMarkdown as (doc: string) => MdastNodeLike

function mdastPlainText(node: MdastNodeLike | null | undefined): string {
  if (typeof node?.value === 'string') return node.value
  if (Array.isArray(node?.children)) return node.children.map(mdastPlainText).join('')
  return ''
}

test('flattenMarkdownInline：剥行内强调与代码标记 / 压空白 / 去首尾空白 / 空串', () => {
  assert.equal(flattenMarkdownInline('**重点**结论'), '重点结论')
  assert.equal(flattenMarkdownInline('`code` 与 **加粗**'), 'code 与 加粗')
  assert.equal(flattenMarkdownInline('混合 **a`b`** 形态'), '混合 ab 形态')
  assert.equal(flattenMarkdownInline('多  个\t空\n白   行'), '多 个 空 白 行')
  assert.equal(flattenMarkdownInline('  前后空白  '), '前后空白')
  assert.equal(flattenMarkdownInline(''), '')
})

test('truncateWithEllipsis：未超原样 / 恰等上限原样 / 超出截断且省略号落在末位', () => {
  assert.equal(truncateWithEllipsis('短文本', 10), '短文本')
  assert.equal(truncateWithEllipsis('12345', 5), '12345')
  assert.equal(truncateWithEllipsis('123456', 5), '12345…')
  assert.equal(truncateWithEllipsis('abcdefghij', 4), 'abcd…')
  assert.equal(truncateWithEllipsis('', 3), '')
})

test('PBT + mdast 外部语法树差分：行内 strong/inlineCode 提取与 BOM/CRLF 切行不变量', () => {
  const tokenArb = fc.stringMatching(/^[A-Za-z0-9]{1,8}$/)
  fc.assert(
    fc.property(tokenArb, tokenArb, (a, b) => {
      const md = `**${a}** \`${b}\``
      const tree = parseMarkdown(md)
      const astText = mdastPlainText(tree).replace(/\s+/g, ' ').trim()
      assert.equal(flattenMarkdownInline(md), astText)
    }),
    { numRuns: 40 },
  )

  fc.assert(
    fc.property(
      fc.array(fc.stringMatching(/^[A-Za-z0-9 ]{1,12}$/), { minLength: 1, maxLength: 6 }),
      fc.boolean(),
      fc.constantFrom('\n', '\r\n', '\r'),
      (rows, withBom, eol) => {
        const joined = rows.join(eol)
        const raw = withBom ? `\uFEFF${joined}` : joined
        assert.equal(stripBom(raw), joined)
        assert.deepEqual(linesOf(raw), rows)
      },
    ),
    { numRuns: 40 },
  )
})
