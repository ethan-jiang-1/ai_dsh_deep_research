import { describe, expect, it } from 'vitest'
import { extractFencedBlocks, maskMarkdownLines, scanMarkdownFences } from '../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { readinessOfSources, terminalVerdictLine } from '../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { planIndex } from '../../packages/deep-research-pack/src/lib/plan/plan-index.ts'
import { parseMethodDraft } from '../../packages/deep-research-pack/src/lib/method-library/method-draft.ts'

const PLAN_WITH_INLINE_COMMENT = [
  '## 图版本：v1', '',
  '| id | kind | question | owner_role | output | acceptance | deps | depth |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  '| W1 | research | Q1 | analyst | a.md | ok | - | 0 |',
  '| W2 | research | Q2 | analyst | b.md | *<!-- note -->* | W1 | 0 |',
  '| W3 | research | Q3 | analyst | c.md | ok | W2 | 0 |',
].join('\n')

describe('round8 Wave 1 markdown-mask P1 guards', () => {
  // 负例留证 2026-12-25：BUG-1197 修复前红（Round 8 回归守卫）；回退 inInlineScope 传播 → 本用例红。
  it('BUG-1197: inline HTML comment inside emphasis is stripped, not whole-line masked', () => {
    const doc = '**readiness: PASS <!-- note -->**'
    expect(maskMarkdownLines(doc)).toEqual(['**readiness: PASS **'])
    expect(terminalVerdictLine(doc)?.value).toBe('PASS')
    expect(readinessOfSources({ reviewText: doc, declarationText: undefined, hasReviewDir: false }).pass).toBe(true)

    const idx = planIndex(PLAN_WITH_INLINE_COMMENT)
    expect(idx.table?.status).toBe('decoded')
    expect(idx.table?.rows).toHaveLength(3)
    expect(idx.nodes.map(node => node.id)).toEqual(['W1', 'W2', 'W3'])
    expect(idx.table?.diagnostics).toEqual([])
  })

  // 负例留证 2026-12-25：BUG-1198 修复前红（Round 8 回归守卫）；回退 closing 结构判定 → 本用例红。
  it('BUG-1198: an unclosed fence whose last content line ends with fence chars is closed:false and keeps its body', () => {
    expect(extractFencedBlocks('```\nx ```')).toEqual([
      { info: '', body: 'x ```', closed: false, topLevel: true },
    ])
    expect(extractFencedBlocks('> ```\n> x ```\n\nafter\n')).toEqual([
      { info: '', body: '> x ```', closed: false, topLevel: false },
    ])
    const states = scanMarkdownFences('> ```\n> x ```\n\nafter\n')
    expect(states[1]?.inFence).toBe(true)
    expect(states[1]?.isFenceBoundary).toBe(false)

    const draft = ['```method-draft', '## Demo', '- 一句话：valid body', 'suffix: x ```'].join('\n')
    expect(parseMethodDraft(draft)).toBeNull()

    // 真正闭合的围栏仍是 closed:true（正控）。
    expect(extractFencedBlocks('```\nx\n```')).toEqual([
      { info: '', body: 'x', closed: true, topLevel: true },
    ])
  })
})
