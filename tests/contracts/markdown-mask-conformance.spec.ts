// 负例留证 2026-11-14：BUG-169 / BUG-175 / BUG-178 / BUG-179 / BUG-183 / BUG-185——
// Markdown 结构遮罩必须全仓单一实现，并与真实 CommonMark 解析器的 token-stream 独立 oracle 一致。
// 红配方：① 把行内反引号跨度扫描删掉 → `a \`<!--\` b\n## Heading` 例红；
// ② 把容器退出自动闭合围栏删掉 → `> \`\`\`\n> x\n## Heading` 与 `- \`\`\`\n  x\n## Heading` 例红；
// ③ 把跨行注释闭合后的同行续扫删掉 → `a <!-- x\ny --> <!-- z --> keep` 例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { fromMarkdown } from '../../checks/lib/test-infra/workspace-parsers.ts'
import { maskFencedCode } from '../../checks/lib/repo/note-scan.ts'
import { extractFencedBlocks, maskMarkdownLines, scanMarkdownFences } from '../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { maskReadinessLines, readinessOfSources, terminalVerdictLine } from '../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { planIndex } from '../../packages/deep-research-pack/src/lib/plan/plan-index.ts'
import { parseMethodDraft } from '../../packages/deep-research-pack/src/lib/method-library/method-draft.ts'

/**
 * 独立 CommonMark token-stream oracle：只消费 micromark 的 code/html token 跨度，
 * 不再遍历 mdast 节点并复算实现里的 inline-scope 规则。
 *   - `htmlFlow` / code token：按 token 的 UTF-16 跨度覆盖整行；
 *   - `htmlText`：按 token 的 UTF-16 跨度剥除，保留换行。
 */
interface MarkdownTokenLike {
  readonly type: string
  readonly start: { readonly offset?: number }
  readonly end: { readonly offset?: number }
}

function tokenMaskedLines(markdown: string): string[] {
  const src = markdown.replace(/\r\n?/g, '\n')
  const spans: Array<{ readonly type: string; readonly start: number; readonly end: number }> = []
  fromMarkdown(src, {
    mdastExtensions: [{
      afterExit(token: MarkdownTokenLike) {
        const start = token.start.offset
        const end = token.end.offset
        if (start === undefined || end === undefined) return
        if (token.type !== 'htmlFlow' && token.type !== 'htmlText' && token.type !== 'codeFenced' && token.type !== 'codeIndented') return
        spans.push({ type: token.type, start, end })
      },
    }],
  })
  const lineStarts = [0]
  for (let index = 0; index < src.length; index += 1) {
    if (src.charCodeAt(index) === 10) lineStarts.push(index + 1)
  }
  const lineAt = (offset: number): number => {
    let low = 0
    let high = lineStarts.length - 1
    while (low < high) {
      const mid = Math.floor((low + high + 1) / 2)
      if ((lineStarts[mid] ?? 0) <= offset) low = mid
      else high = mid - 1
    }
    return low + 1
  }
  const blockMaskedLines = new Set<number>()
  const inlineCommentRanges: Array<[number, number]> = []
  for (const span of spans) {
    if (span.type === 'htmlText') {
      if (!src.slice(span.start, span.end).trimStart().startsWith('<!--')) continue
      inlineCommentRanges.push([span.start, span.end])
      continue
    }
    if (span.type === 'htmlFlow' && !src.slice(span.start, span.end).trimStart().startsWith('<!--')) continue
    const startLine = lineAt(span.start)
    const endLine = lineAt(span.end) - (
      (span.type === 'codeFenced' || span.type === 'codeIndented')
      && span.end > 0
      && src.charCodeAt(span.end - 1) === 10
        ? 1
        : 0
    )
    for (let line = startLine; line <= endLine; line += 1) blockMaskedLines.add(line)
  }

  const keep = new Uint8Array(src.length).fill(1)
  for (const [start, end] of inlineCommentRanges) {
    for (let i = start; i < end; i += 1) {
      if (src[i] !== '\n') keep[i] = 0
    }
  }
  let stripped = ''
  for (let i = 0; i < src.length; i += 1) {
    if (keep[i]) stripped += src.charAt(i)
  }
  const lines = stripped.split('\n')
  for (const line of blockMaskedLines) {
    if (lines[line - 1] !== undefined) lines[line - 1] = ''
  }
  return lines
}

const CORPUS: ReadonlyArray<readonly [string, string]> = [
  ['plain', 'a\nb'],
  ['top fence (BUG-169 / BUG-175)', 'a\n```md\nx\n```\nb'],
  ['tilde fence', 'a\n~~~\nx\n~~~\nb'],
  ['blockquote fence (BUG-178)', 'a\n> ```\n> x\n> ```\nb'],
  ['list fence (BUG-178)', 'a\n- ```\n  x\n- ```\nb'],
  ['indented continuation in paragraph', 'a\n    x\nb'],
  ['tab continuation in paragraph', 'a\n\tx\nb'],
  ['html block comment (BUG-179)', 'a\n<!--\nx\n-->\nb'],
  ['inline html comment (BUG-179)', 'a <!-- x --> b'],
  ['fence with unclosed comment marker (BUG-185)', 'a\n```html\n<!--\n```\n\nb'],
  ['fence with closed comment (BUG-185)', 'a\n```html\n<!-- x -->\n```\n\nb'],
  ['inline comment before fence on same line (BUG-185)', 'a\n<!-- c --> ```\nx\n```\n\nb'],
  ['unclosed top fence', 'a\n```\nx\n'],
  ['unclosed block comment', 'a\n<!--\nx\n'],
  ['0-3 spaces heading (BUG-183)', 'a\n   ## x\n  ## y\nb'],
  ['nested blockquote fence', '> > ```\n> > x\n> > ```\nafter'],
  ['list 3-space fence', '- item\n   ```\n   x\n   ```\nafter'],
  ['html block div passthrough', 'a\n<div>\nx\n</div>\nb'],
  ['inline code basic', 'a `x` b'],
  ['two consecutive fences', 'a\n```\nx\n```\nb\n~~~\ny\n~~~\nc'],
  ['comment between fences', 'a\n```\nx\n```\n<!-- c -->\n```\ny\n```\nb'],
  ['crlf normalization', 'a\r\n```\r\nx\r\n```\r\nb'],
  ['indented code after comment', '<!-- x -->\n    y\n'],
  ['indented code after heading (BUG-183)', '# h\n    y\n'],
  ['list continuation 4-space paragraph', '- item\n    y\n'],
  ['indented code after fence', '```\nx\n```\n    y\n'],
  ['indented code after blank line (BUG-183)', 'a\n\n    y\n'],
  ['lazy blockquote paragraph', '> a\nb\n'],
  ['list 2-space continuation', '- a\n  b\n'],
  ['fence in list 4-space', '- item\n    ```\n    x\n    ```\nafter'],
  ['escaped backtick fence', '\\```\nx\n\\```\n'],
  ['inline comment spanning lines', 'a <!-- x\ny --> b\n'],
  ['inline comment inside emphasis', 'a **<!-- c -->** b'],
  ['inline comment inside link label', 'a [<!-- c -->](x) b'],
  ['setext heading', 'a\n---\nb\n'],
  ['fence info with backtick is not fence', '``` a`b\nx\n```\n'],
  ['nested list fence', '- a\n  - b\n    ```\n    x\n    ```\n'],
  // ── D55 补强新增相邻边界用例（首轮手写状态机全部失真的 8 类输入）──
  ['inline code span containing <!--', 'a `<!--` b\n## Real Heading'],
  ['double-backtick code span containing <!--', 'a `` ` <!-- `` b\n## Real Heading'],
  ['unmatched backtick does not shield comment', 'a `unmatched <!-- hidden --> tail'],
  ['backslash escaped comment open', '\\<!-- literal -->\n## Real Heading'],
  ['blockquote unclosed fence exits on container end', '> ```\n> inside\n## Real Heading'],
  ['list unclosed fence exits on container end', '- ```\n  inside\n## Real Heading'],
  ['list fence survives blank line inside list', '- ```\n  x\n\n  y\n  ```\nafter'],
  ['two comments on closing line of multiline comment', 'a <!-- x\ny --> <!-- hidden --> keep'],
  ['astral emoji before inline comment (UTF-16 offset)', '🎯 prefix <!-- hidden --> tail'],
  ['blockquote block comment exits on container end', '> <!--\n> hidden\n## Real Heading'],
  ['unclosed inline comment does not swallow next heading', 'a <!-- unclosed inline\n## Real Heading'],
]

test('CommonMark 具名边界语料与独立 token-stream oracle 逐行全等（BUG-169 / BUG-175 / BUG-178 / BUG-179 / BUG-183 / BUG-185）', () => {
  for (const [label, markdown] of CORPUS) {
    const expected = tokenMaskedLines(markdown)
    assert.deepEqual(maskMarkdownLines(markdown), expected, `markdown-mask mismatch on [${label}]`)
    assert.deepEqual(maskFencedCode(markdown), expected, `note-scan mismatch on [${label}]`)
    assert.deepEqual(maskReadinessLines(markdown), expected, `readiness mismatch on [${label}]`)
  }
})

test('结构组合矩阵（容器 × 围栏字符 × 闭合态 × 行内反引号/注释）与 token-stream oracle 全等', () => {
  const containers = [
    { name: 'top', prefix: '', cont: '' },
    { name: 'quote', prefix: '> ', cont: '> ' },
    { name: 'list', prefix: '- ', cont: '  ' },
  ]
  const fences = ['```', '````', '~~~']
  const payloads = ['readiness: PASS', '<!-- inner -->', '## Fake Heading']
  let checked = 0
  for (const c of containers) {
    for (const f of fences) {
      for (const closed of [true, false]) {
        for (const p of payloads) {
          const lines = [
            `${c.prefix}intro \`<!--\` text <!-- inline --> ok`,
            `${c.prefix}${f}md`,
            `${c.cont}${p}`,
            ...(closed ? [`${c.cont}${f}`] : []),
            '## Tail Heading',
          ]
          const doc = lines.join('\n')
          const expected = tokenMaskedLines(doc)
          assert.deepEqual(maskFencedCode(doc), expected, `matrix ${c.name}/${f}/closed=${closed}/${p}`)
          assert.deepEqual(maskReadinessLines(doc), expected, `readiness matrix ${c.name}/${f}/closed=${closed}/${p}`)
          checked += 1
        }
      }
    }
  }
  assert.ok(checked >= 54, '防空矩阵')
})

// 负例留证 2026-12-23：BUG-1086 — 列表内嵌套引用 `- > ``` ` 与 `\t` 缩进续行围栏不得泄漏未遮罩内容。
test('BUG-1086 maskMarkdownLines：遮罩列表内嵌套引用围栏与 tab 缩进续行围栏', () => {
  const nestedQuote = '- > ```\n  > readiness: PASS\n  > ```'
  assert.equal(maskReadinessLines(nestedQuote).some(l => l.includes('readiness: PASS')), false, '列表内引用围栏不得泄漏 PASS')
  const tabbedFence = '- item\n\t```\n\treadiness: PASS\n\t```'
  assert.equal(maskReadinessLines(tabbedFence).some(l => l.includes('readiness: PASS')), false, 'tab 缩进续行围栏不得泄漏 PASS')
})

test('引用列表的 tab 围栏与递归 mdast 代码范围一致', () => {
  const doc = '> -\t```\n>   payload\n>   ```\n# tail'
  assert.deepEqual(tokenMaskedLines(doc), ['', '', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc))
})

test('引用列表中的完整 tab 围栏提取为一个闭合块', () => {
  const doc = '> -\t```\n>   payload\n>   ```\n# tail'
  assert.deepEqual(extractFencedBlocks(doc), [
    { info: '', body: '>   payload', closed: true, topLevel: false },
  ])
})

test('真实裁决不读取引用列表围栏内的 readiness', () => {
  const doc = '> -\t```\n>   readiness: PASS\n>   ```\n# tail'
  assert.equal(terminalVerdictLine(doc), null)
})

test('引用编号列表的 tab 续行保持在围栏内', () => {
  const doc = '> 1.\t```\n>   \treadiness: PASS\n>   \t```\n# tail'
  assert.deepEqual(tokenMaskedLines(doc), ['', '', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc))
  assert.deepEqual(extractFencedBlocks(doc), [
    { info: '', body: '>   \treadiness: PASS', closed: true, topLevel: false },
  ])
  assert.equal(terminalVerdictLine(doc), null)
})

test('列表退出后的 tab 正文与新围栏遵循 mdast 的块归属', () => {
  for (const indent of ['\t', ' \t']) {
    const doc = `> 1.\t\`\`\`\n> ${indent}readiness: PASS\n> ${indent}\`\`\`\n# tail`
    assert.deepEqual(tokenMaskedLines(doc), ['', `> ${indent}readiness: PASS`, '', '# tail'])
    assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc), JSON.stringify(indent))
    assert.equal(terminalVerdictLine(doc)?.value, 'PASS')
  }
})

test('引用列表围栏组合的代码行遮罩、闭合状态与正文保持一致', () => {
  const containers = [
    { open: '> 1.\t', continuation: '>       ' },
    { open: '> 1.\t', continuation: '>   \t' },
    { open: '> > -\t', continuation: '> >     ' },
    { open: '> -\t', continuation: '>   ' },
    { open: '> - ', continuation: '>   ' },
  ]
  for (const container of containers) {
    for (const fence of ['~~~', '```']) {
      for (const closed of [true, false]) {
        const doc = [
          `${container.open}${fence}`,
          `${container.continuation}readiness: PASS`,
          ...(closed ? [`${container.continuation}${fence}`] : []),
          '# tail',
        ].join('\n')
        const label = `${JSON.stringify(container.open)}/${fence}/closed=${closed}`
        assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc), label)
        assert.equal(extractFencedBlocks(doc).length, 1, label)
        assert.equal(extractFencedBlocks(doc)[0]?.closed, closed, label)
        assert.equal(terminalVerdictLine(doc), null, label)
      }
    }
  }
})

test('引用标记后的 tab 不得把已退出的列表正文吞入围栏', () => {
  const doc = '>\t-\t```\n>\t payload\n>\t ```\n# tail'
  assert.deepEqual(tokenMaskedLines(doc), ['', '>\t payload', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc))
})

test('围栏信息和内容中的 tab 原样保留', () => {
  const doc = '>\t-\t```lang\toptions\n>       a\tb\n>       ```\n# tail'
  assert.deepEqual(tokenMaskedLines(doc), ['', '', '', '# tail'])
  assert.deepEqual(extractFencedBlocks(doc), [
    { info: 'lang\toptions', body: '>       a\tb', closed: true, topLevel: false },
  ])
})

test('围栏 info 与代码正文中的 tab 保持原样', () => {
  const doc = '```foo\tbar\nvalue\tinside\n```'
  assert.deepEqual(extractFencedBlocks(doc), [
    { info: 'foo\tbar', body: 'value\tinside', closed: true, topLevel: true },
  ])
  assert.equal(scanMarkdownFences(doc)[1]?.info, 'foo\tbar')
})

test('列表内引用退出后不吞新引用的正文，真正续行仍遮罩', () => {
  const exited = '- >\t```\n> readiness: PASS\n> ```\n# tail'
  assert.deepEqual(tokenMaskedLines(exited), ['', '> readiness: PASS', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(exited), tokenMaskedLines(exited))
  const continued = '- >\t```\n  > readiness: PASS\n  > ```\n# tail'
  assert.deepEqual(tokenMaskedLines(continued), ['', '', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(continued), tokenMaskedLines(continued))
})

test('列表内引用的四空格与 tab 续行保持围栏归属', () => {
  for (const indent of ['    ', '\t']) {
    const doc = `- > \`\`\`\n${indent}> payload\n${indent}> \`\`\`\n# Tail`
    assert.deepEqual(tokenMaskedLines(doc), ['', '', '', '# Tail'])
    assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc), JSON.stringify(indent))
    assert.equal(extractFencedBlocks(doc)[0]?.closed, true)
  }
})

test('同一行嵌套列表围栏与退出后正文按 CommonMark 分界', () => {
  const doc = '- - ```\n    readiness: PASS\n    ```\n# tail'
  assert.deepEqual(tokenMaskedLines(doc), ['', '', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc))
  assert.equal(terminalVerdictLine(doc), null)
  assert.equal(extractFencedBlocks(doc)[0]?.closed, true)
  const exited = '- - ```\nreadiness: PASS'
  assert.deepEqual(tokenMaskedLines(exited), ['', 'readiness: PASS'])
  assert.deepEqual(maskMarkdownLines(exited), tokenMaskedLines(exited))
  assert.equal(terminalVerdictLine(exited)?.value, 'PASS')
})

test('列表内引用再嵌列表的围栏不泄漏裁决', () => {
  const doc = '- > - ```\n  >   readiness: PASS\n  >   ```\n# tail'
  assert.deepEqual(tokenMaskedLines(doc), ['', '', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc))
  assert.equal(terminalVerdictLine(doc), null)
  assert.equal(extractFencedBlocks(doc)[0]?.closed, true)
  const plain = '- > - ordinary\n  >   readiness: PASS\n# tail'
  assert.deepEqual(maskMarkdownLines(plain), tokenMaskedLines(plain))
  assert.equal(terminalVerdictLine(plain)?.value, 'PASS')
})

test('嵌套列表引用的额外缩进不能使内部围栏失去归属', () => {
  const doc = '- > - ```\n    >   readiness: PASS\n    >   ```\n# tail'
  assert.deepEqual(tokenMaskedLines(doc), ['', '', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc))
  assert.equal(terminalVerdictLine(doc), null)
  assert.equal(extractFencedBlocks(doc)[0]?.closed, true)
})

test('编号列表缩进不足时引用正文不可被旧围栏吞掉', () => {
  const doc = '1. > - ```\n  >   readiness: PASS\n  >   ```\n# tail'
  assert.deepEqual(tokenMaskedLines(doc), ['', '  >   readiness: PASS', '', '# tail'])
  assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc))
  assert.equal(terminalVerdictLine(doc)?.value, 'PASS')
})

test('混合列表与引用容器的围栏及正文边界与 token-stream oracle 一致', () => {
  let checked = 0
  for (const outer of ['- ', '1. ', '* ']) {
    for (const quote of ['> ', '>\t', '> > ']) {
      for (const inner of ['- ', '1. ', '-\t']) {
        for (const continuation of ['  >   ', '    >   ', '\t>   ', '  > \t']) {
          for (const fence of ['```', '~~~']) {
            for (const closed of [true, false]) {
              const doc = `${outer}${quote}${inner}${fence}\n${continuation}readiness: PASS\n${closed ? `${continuation}${fence}\n` : ''}# tail`
              assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc), JSON.stringify(doc))
              checked += 1
            }
          }
        }
      }
    }
  }
  assert.equal(checked, 432)
})

// 负例留证 2026-12-24：门禁审计 witness——blockquote 内 4 空格缩进代码块不是正文。
// 红配方：退回手写状态机时 `>     readiness: PASS` 漏遮，旧场 readiness 被代码块里的 PASS 夺权。
test('CommonMark 引用内缩进代码不泄漏旧场 readiness（审计 witness）', () => {
  const doc = '# 第 1 轮\nreadiness: FAIL\n>     readiness: PASS'
  assert.deepEqual(tokenMaskedLines(doc), ['# 第 1 轮', 'readiness: FAIL', ''])
  assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc))
  assert.equal(terminalVerdictLine(doc)?.value, 'FAIL')
  assert.equal(readinessOfSources({ reviewText: doc, declarationText: undefined, hasReviewDir: false }).pass, false)
})

// 生成式差分（审计后补）：固定 seed 覆盖容器/列表/tab/fence/缩进代码组合，不只靠具名样例。
// 2026-12-24 的手写状态机在这个种子下 20,000 例失配 3,323 例；mdast 重切后为 0。
test('生成式容器/缩进/围栏差分：固定 seed 5,000 例与 token-stream oracle 逐行全等', () => {
  let state = 0x12345678
  const random = (): number => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
  const pick = (values: readonly string[]): string => values[Math.floor(random() * values.length)] ?? ''
  const prefixes = [
    '', '', '', '  ', '   ', '    ', '\t', '> ', '> > ', '>  ', '- ', '-  ', '-   ', '-\t', '1. ', '1.\t',
    '  - ', '  > ', '- > ', '> - ', '>   ', '    > ', '  \t', '- [ ] ', '--- ', '* ',
  ] as const
  const contents = [
    '```', '~~~', '```md', '````', 'x', 'readiness: PASS', '<!--', '-->', '<!-- x -->', '', '## H',
    '    code', '\tcode', '> code', '- x', '`<!--`', '``x``', '\\```', '---', '===', '<div>', '</div>',
    'a', 'b', '    ', '\t', '> ', '- ', '1. ',
  ] as const
  for (let trial = 0; trial < 5_000; trial += 1) {
    const lines = Array.from({ length: 1 + Math.floor(random() * 12) }, () => pick(prefixes) + pick(contents))
    const doc = lines.join('\n')
    assert.deepEqual(maskMarkdownLines(doc), tokenMaskedLines(doc), JSON.stringify(doc))
  }
}, 120_000)

// 负例留证 2026-12-23：BUG-1136 / BUG-1137 / BUG-1197 / BUG-1198 — 嵌套围栏、制表位宽度、行内注释与未闭合围栏守卫。
test('BUG-1136: markdown-mask closes fenced code block inside list-nested blockquote', () => {
  const out = maskMarkdownLines('- > ```\n  > code\n  > ```\n  readiness: PASS')
  assert.equal(out[3], '  readiness: PASS')
  assert.equal(extractFencedBlocks('- > ```\n  > code\n  > ```\n  readiness: PASS')[0]?.closed, true)
})

test('BUG-1137: markdown-mask computes CommonMark tab-stop width after list marker', () => {
  assert.equal(extractFencedBlocks('-\t```\n    code\n    ```')[0]?.closed, true)
  assert.equal(extractFencedBlocks('1.\t```\n    code\n    ```')[0]?.closed, true)
})

test('BUG-1197: inline HTML comment inside emphasis is stripped, not whole-line masked', () => {
  const doc = '**readiness: PASS <!-- note -->**'
  assert.deepEqual(maskMarkdownLines(doc), ['**readiness: PASS **'])
  assert.equal(terminalVerdictLine(doc)?.value, 'PASS')
  assert.equal(readinessOfSources({ reviewText: doc, declarationText: undefined, hasReviewDir: false }).pass, true)

  const plan = [
    '## 图版本：v1', '',
    '| id | kind | question | owner_role | output | acceptance | deps | depth |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    '| W1 | research | Q1 | analyst | a.md | ok | - | 0 |',
    '| W2 | research | Q2 | analyst | b.md | *<!-- note -->* | W1 | 0 |',
    '| W3 | research | Q3 | analyst | c.md | ok | W2 | 0 |',
  ].join('\n')
  const idx = planIndex(plan)
  assert.equal(idx.table?.status, 'decoded')
  assert.equal(idx.table?.rows.length, 3)
  assert.deepEqual(idx.nodes.map(node => node.id), ['W1', 'W2', 'W3'])
  assert.deepEqual(idx.table?.diagnostics, [])
})

test('BUG-1198: an unclosed fence whose last content line ends with fence chars is closed:false and keeps its body', () => {
  assert.deepEqual(extractFencedBlocks('```\nx ```'), [{ info: '', body: 'x ```', closed: false, topLevel: true }])
  assert.deepEqual(extractFencedBlocks('> ```\n> x ```\n\nafter\n'), [{ info: '', body: '> x ```', closed: false, topLevel: false }])
  const states = scanMarkdownFences('> ```\n> x ```\n\nafter\n')
  assert.equal(states[1]?.inFence, true)
  assert.equal(states[1]?.isFenceBoundary, false)
  assert.equal(parseMethodDraft(['```method-draft', '## Demo', '- 一句话：valid body', 'suffix: x ```'].join('\n')), null)
  assert.deepEqual(extractFencedBlocks('```\nx\n```'), [{ info: '', body: 'x', closed: true, topLevel: true }])
})
