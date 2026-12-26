// citation-linkify 回归 — 内存中转写 [来源: evidence/xx.md] 为可点链接且跳过代码块与行内代码（外源 mdast 校验）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { fromMarkdown } from '../../../../checks/lib/test-infra/workspace-parsers.ts'
import { linkifyEvidenceCitations } from '../../../../packages/deep-research-pack/src/lib/run/citation-linkify.ts'

test('linkifyEvidenceCitations：正文转换 [来源: evidence/xx.md]，已有链接不重复，代码块与行内代码免疫', () => {
  const md = [
    '# 结论',
    '',
    '实测性能提升 30% [来源: evidence/bench-1.md]。',
    '英文写法 [Source: evidence/en-2.md] 与直接引用 [evidence/e3.md] 及已链接 [来源: evidence/e4.md](evidence/e4.md)。',
    '行内代码 `[来源: evidence/ignored-inline.md]` 不得转换。',
    '',
    '```md',
    '示例代码 [来源: evidence/ignored-fence.md]',
    '```',
  ].join('\n')

  const out = linkifyEvidenceCitations(md)
  assert.match(out, /\[来源: evidence\/bench-1\.md\]\(evidence\/bench-1\.md\)/)
  assert.match(out, /\[Source: evidence\/en-2\.md\]\(evidence\/en-2\.md\)/)
  assert.match(out, /\[evidence\/e3\.md\]\(evidence\/e3\.md\)/)
  assert.match(out, /\[来源: evidence\/e4\.md\]\(evidence\/e4\.md\)(?!\()/)
  assert.match(out, /`\[来源: evidence\/ignored-inline\.md\]`/)
  assert.match(out, /示例代码 \[来源: evidence\/ignored-fence\.md\]\n```/)
})

test('EXP-034 citation-linkify：多反引号代码跨度内含单反引号不破坏遮罩，已有外链括号内不生成嵌套链接', () => {
  const md = [
    '多反引号 ``示例 `code` [来源: evidence/inside-double.md]`` 与 [见 [来源: evidence/nested.md]](https://example.org)。',
    '~~~',
    '[来源: evidence/tilde-fence.md]',
    '~~~',
    '正文 [来源: evidence/real.md]。',
  ].join('\n')
  const out = linkifyEvidenceCitations(md)
  assert.ok(out.includes('``示例 `code` [来源: evidence/inside-double.md]``'), '多反引号代码跨度内不得被 linkify')
  assert.ok(out.includes('[见 [来源: evidence/nested.md]](https://example.org)'), '已有 Markdown 链接内不得嵌套改写')
  assert.ok(out.includes('~~~\n[来源: evidence/tilde-fence.md]\n~~~'), '~~~ 围栏内不得被 linkify')
  assert.ok(out.includes('[来源: evidence/real.md](evidence/real.md)'), '真实正文 citation 正常转换')
})

// 负例留证 2026-12-04：BUG-542——replaceCitationsAvoidingLinks 在未链接 [ 处切片丢弃前置反斜杠导致 \[ 被误转成链接；红配方：恢复 plain.indexOf('[') 切片 → BUG-542 用例红。
test('BUG-542 citation-linkify：反斜杠转义 \\[ 不被视为引用或链接边界，双反斜杠 \\\\[ 正常转换', () => {
  const md = [
    '转义方括号示例 \\[来源: evidence/escaped.md]。',
    '偶数反斜杠示例 \\\\[来源: evidence/real.md]。',
    '单独转义左括号 \\[注] 后方的正常引用 [来源: evidence/after.md]。',
  ].join('\n')
  const out = linkifyEvidenceCitations(md)
  assert.equal(out.includes('(evidence/escaped.md)'), false, `BUG-542：转义 \\[ 不得被 linkify，实际=${out}`)
  assert.ok(out.includes('\\[来源: evidence/escaped.md]'), `BUG-542：转义文本须原样保留，实际=${out}`)
  assert.ok(out.includes('\\\\[来源: evidence/real.md](evidence/real.md)'), `BUG-542：双反斜杠转义反斜杠本身后应正常 linkify，实际=${out}`)
  assert.ok(out.includes('\\[注] 后方的正常引用 [来源: evidence/after.md](evidence/after.md)'), `BUG-542：前置转义方括号不得破坏后续引用，实际=${out}`)
})

// 负例留证 2026-12-04：BUG-586——citation-linkify.ts 正则仅认小写 `.md`，大写 `.MD` / `.Md` 退化为纯文本。
test('BUG-586 citation-linkify：支持大小写混合的 .MD/.Md 证据卡扩展名', () => {
  const md = '详见报告 [来源: evidence/SEC-10K.MD] 与补充 [evidence/BENCH.Md]。'
  const out = linkifyEvidenceCitations(md)
  assert.ok(out.includes('[来源: evidence/SEC-10K.MD](evidence/SEC-10K.MD)'), `BUG-586：.MD 应被 linkify，实际=${out}`)
  assert.ok(out.includes('[evidence/BENCH.Md](evidence/BENCH.Md)'), `BUG-586：.Md 应被 linkify，实际=${out}`)
})

// 负例留证 2026-12-22：BUG-1045 — linkify 不得破坏 URL 目的地与 4 空格缩进代码，且须允许合法 foo..bar.md。
test('BUG-1045 citation-linkify：跳过完整 [label](dest) 与缩进代码，允许 foo..bar.md，拒 ../ 穿越', () => {
  const md = [
    '[see](https://example.com/[evidence/e1.md])',
    '',
    '    [evidence/indented.md]',
    '',
    '合法双点 [evidence/foo..bar.md] 与越界 [evidence/../secret.md] 及正文 [evidence/ok.md]。',
  ].join('\n')
  const out = linkifyEvidenceCitations(md)
  assert.ok(out.includes('[see](https://example.com/[evidence/e1.md])'), `URL 内方括号不得被改写：${out}`)
  assert.ok(out.includes('    [evidence/indented.md]'), `缩进代码块不得被改写：${out}`)
  assert.ok(out.includes('[evidence/foo..bar.md](evidence/foo..bar.md)'), `合法 foo..bar.md 须可链接化：${out}`)
  assert.equal(out.includes('(evidence/../secret.md)'), false, '真实 ../ 穿越必须拒绝')
  assert.ok(out.includes('[evidence/ok.md](evidence/ok.md)'))
})

// 负例留证 2026-12-23：BUG-1157 — 线性时间、转义反引号与反斜杠/编码穿越防护，并用外部 mdast 校验产出链接节点。
test('BUG-1157: citation-linkify is linear, honors escaped backticks, and blocks backslash traversal', () => {
  const t0 = performance.now()
  linkifyEvidenceCitations('['.repeat(20_000) + '](')
  assert.ok(performance.now() - t0 < 100)
  const escaped = linkifyEvidenceCitations('\\`[来源: evidence/a.md]\\`')
  assert.ok(escaped.includes(']('))
  const links: string[] = []
  const visit = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return
    const rec = node as { type?: unknown; url?: unknown; children?: unknown }
    if (rec.type === 'link' && typeof rec.url === 'string') links.push(rec.url)
    if (Array.isArray(rec.children)) for (const c of rec.children) visit(c)
  }
  visit(fromMarkdown(escaped))
  assert.deepEqual(links, ['evidence/a.md'])
  assert.equal(linkifyEvidenceCitations('[来源: evidence/a\\..\\b.md]').includes(']('), false)
  assert.equal(linkifyEvidenceCitations('[来源: evidence/%2e%2e/b.md]').includes(']('), false)
})
