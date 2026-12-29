// frontmatter 拆分契约——`checks/lib/shared/frontmatter.ts` 对照外部 yaml 解析器与 PBT 差分（R4 升级为 external）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import yaml from 'yaml'
import fc from 'fast-check'
import { parseJsonNoBom, splitFrontmatter } from '../../../checks/lib/shared/frontmatter.ts'

const splitFm = splitFrontmatter

test('基本形态：首个 --- 块拆成扁平映射，body 保留其后全文', () => {
  const { fm, body } = splitFm('---\nslug: drt_demo\nstatus: 交付\n---\n\n# 标题\n正文\n')
  assert.deepEqual(fm, { slug: 'drt_demo', status: '交付' })
  assert.equal(body, '\n# 标题\n正文\n', 'body = 收尾 --- 之后的全部内容（含其后的空行）')
})

test('无 frontmatter：fm=null 且 body 原样返回', () => {
  const text = '# 只有正文\n---\n不是头部的分隔线\n'
  const { fm, body } = splitFm(text)
  assert.equal(fm, null, '首行不是 --- 就不算 frontmatter（不许中途截取）')
  assert.equal(body, text, '未拆分时 body 必须逐字等于输入')
})

test('重复键后者覆盖（键值表不是多值容器）', () => {
  const { fm } = splitFm('---\nk: first\nk: second\n---\nx\n')
  assert.deepEqual(fm, { k: 'second' })
})

test('认单行标量与缩进块列表：顶层列表项/缩进子行/注释行不伪造值，"裸键"按空串值收下', () => {
  const { fm } = splitFm('---\nvalid: v\n- 列表项\nnested:\n  child: c\n  \n# 注释\n---\nbody\n')
  assert.deepEqual(fm, { valid: 'v', nested: '' })
})

test('CRLF / 只有开界 / 空头块边界保持兼容', () => {
  const { fm: crlfFm, body: crlfBody } = splitFm('---\r\nslug: drt_win\r\n---\r\nbody\r\n')
  assert.deepEqual(crlfFm, { slug: 'drt_win' })
  assert.equal(crlfBody, 'body\r\n')

  const openOnly = '---\nslug: drt_x\n没有收尾分隔线\n'
  assert.deepEqual(splitFm(openOnly), { fm: null, body: openOnly })

  const emptyBlock = '---\n---\nbody\n'
  assert.deepEqual(splitFm(emptyBlock), { fm: null, body: emptyBlock })
})

test('PBT + yaml 外部解析器差分：单行标量键/值集合在 splitFrontmatter 与 yaml.parse 间同值', () => {
  const keyArb = fc.stringMatching(/^[a-z][a-z0-9_]{1,10}$/)
  // 非纯数字/非布尔字面量：splitFrontmatter 只收字符串，与 yaml 字符串标量语义精确一致
  const valArb = fc.stringMatching(/^[A-Za-z][A-Za-z0-9_-]{3,12}$/)
  fc.assert(
    fc.property(
      fc.uniqueArray(fc.tuple(keyArb, valArb), { minLength: 1, maxLength: 6, selector: ([k]) => k }),
      fc.constantFrom('\n', '\r\n'),
      fc.stringMatching(/^[#A-Za-z0-9 \n]{0,40}$/),
      (pairs, nl, bodyText) => {
        const block = pairs.map(([k, v]) => `${k}: ${v}`).join(nl)
        const doc = `---${nl}${block}${nl}---${nl}${bodyText}`
        const { fm, body } = splitFm(doc)
        const ref = yaml.parse(block.replaceAll('\r\n', '\n')) as Record<string, string>
        assert.deepEqual(fm, ref)
        assert.equal(body, bodyText)
      },
    ),
    { numRuns: 50 },
  )
})

// 负例留证 2026-12-13：BUG-807——旧 splitFrontmatter 只解析同行 `key: value`，标准 YAML
// `supports:\n  - T1\n  - T2` 的 supports 被写成空串，下游 evidence-audit 判缺字段。
// 红配方：删掉缩进 `- item` 归属分支 → 下方 blockList.supports 变空串。
test('BUG-807：多行 YAML 块列表折叠为逗号标量；单行/空列表语义不变', () => {
  const block = splitFm([
    '---',
    'source_url: https://example.com',
    'quality: A',
    'supports:',
    '  - T1',
    '  - T2',
    'lens: factual',
    '---',
    'body',
    '',
  ].join('\n'))
  assert.equal(block.fm?.supports, 'T1, T2')
  assert.equal(block.fm?.quality, 'A')
  assert.equal(splitFm(['---', 'supports: T1, T2', '---', ''].join('\n')).fm?.supports, 'T1, T2', '单行标量保持原样')
  assert.equal(splitFm(['---', 'supports:', '---', ''].join('\n')).fm?.supports, '', '空列表仍为空串')
  assert.equal(splitFm(['---', 'valid: v', '- top-level item', '---', ''].join('\n')).fm?.valid, 'v', '顶层列表项不得拼到旧键')
})

// 负例留证 2026-12-23：BUG-1148 — parseJsonNoBom 拒收重复 JSON 键并剥除 UTF-8 BOM。
test('BUG-1148: parseJsonNoBom rejects duplicate JSON keys', () => {
  assert.throws(() => parseJsonNoBom('{"gates":{"critic":"both","critic":"none"}}'), /duplicate/i)
  assert.deepEqual(parseJsonNoBom('\uFEFF{"a":1}'), { a: 1 })
})
