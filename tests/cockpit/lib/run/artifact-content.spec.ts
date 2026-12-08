// artifact-content 回归 — G25/G26 内容谓词与 BOM/CRLF 归一 PBT（R4 升级为 canonical）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { linesOf } from '../../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
import {
  hasBodyText, hasPlanBody, hasQuestionBody, isEvidenceCard, isEvidenceCardName, questionBodyLineOf,
} from '../../../../packages/deep-research-pack/src/lib/run/artifact-content.ts'

test('hasBodyText：0 字节/空白/仅标题/仅 frontmatter/仅分隔线都不算正文', () => {
  assert.equal(hasBodyText(''), false)
  assert.equal(hasBodyText('  \n\t'), false)
  assert.equal(hasBodyText('# Scope\n## Notes\n### Decisions\n'), false)
  assert.equal(hasBodyText('---\nsource_url: x\n---\n'), false)
  assert.equal(hasBodyText('---\n---\n'), false)
  assert.equal(hasBodyText('调查要求：核对官方来源\n'), true)
  assert.equal(hasBodyText('- RQ1: 核验名单\n'), true)
})

test('questionBodyLineOf / hasPlanBody / isEvidenceCard：sentinel 排除与正文抽取', () => {
  assert.equal(questionBodyLineOf('# Question\n\n## Scope\n\n## Notes\n'), null)
  assert.equal(questionBodyLineOf('---\ntype: q\n---\n# Question\n'), null)
  assert.equal(questionBodyLineOf('# Question\n\n截至 2026 年，五常是哪五个国家？\n'), '截至 2026 年，五常是哪五个国家？')
  assert.equal(questionBodyLineOf('# Question\n\n**问题是**：五常名单\n'), '问题是：五常名单')
  assert.equal(hasQuestionBody('# Question\n\n## Notes\n'), false)
  assert.equal(hasQuestionBody('# Question\n\n五常名单\n'), true)
  assert.equal(hasPlanBody(''), false)
  assert.equal(hasPlanBody('# Plan\n'), false)
  assert.equal(hasPlanBody('| id | title |\n|---|---|\n| W1 | x |\n'), true)
  assert.equal(hasPlanBody('- W1: 任务\n'), true)
  assert.equal(isEvidenceCardName('_failed.md'), false)
  assert.equal(isEvidenceCardName('_notes.md'), false)
  assert.equal(isEvidenceCardName('un-sc.md'), true)
  assert.equal(isEvidenceCardName('un-sc.txt'), false)
  assert.equal(isEvidenceCard(''), false)
  assert.equal(isEvidenceCard('---\nsource_url: x\n---\n'), false)
  assert.equal(isEvidenceCard('---\nsource_url: x\n---\n正文\n'), true)
})

test('PBT 跨模块不变量：任意 BOM/CRLF 标题与分隔线序列永不误判有正文，实质行与 linesOf 一致', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom('# H1', '## Scope', '---', '***', '   '), { minLength: 1, maxLength: 6 }),
      fc.boolean(),
      fc.constantFrom('\n', '\r\n'),
      (skeleton, withBom, eol) => {
        const doc = `${withBom ? '\uFEFF' : ''}${skeleton.join(eol)}`
        assert.equal(hasBodyText(doc), false)
        assert.equal(linesOf(doc).length, skeleton.length)
      },
    ),
    { numRuns: 50 },
  )
})

test('EXP-035 isEvidenceCardName：拒绝 ../ 与子目录斜杠，放行 foo..bar.md', () => {
  assert.equal(isEvidenceCardName('foo..bar.md'), true)
  assert.equal(isEvidenceCardName('UPPER.MD'), true)
  assert.equal(isEvidenceCardName('../x.md'), false)
  assert.equal(isEvidenceCardName('sub/x.md'), false)
  assert.equal(isEvidenceCardName('sub\\x.md'), false)
  assert.equal(isEvidenceCardName('_failed.md'), false)
})
