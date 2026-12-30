// evidence-card 回归 — 证据卡地址认领、URL 安全过滤、Question List 裁剪与外部 yaml 对账（R4 升级为 external）。
// 负例留证 2026-11-27：BUG-447——parseEvidenceCard 保留正文里的 `## Question List` 小节，
// 导致 ResearchEvidenceTab 在正文与 .questionsBox 渲染两份重复的勾选列表。
// 红配方：移除 parseEvidenceCard 对 Question List 原节的剥离 → bodyMarkdown 仍含 Question List 红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import yaml from 'yaml'
import {
  evidenceAddressOf, isEvidenceAddress, parseEvidenceAddress, parseEvidenceCard, safeExternalUrl, stripLeadingDuplicateH1,
} from '../../../../packages/deep-research-pack/src/lib/run/evidence-card.ts'

test('isEvidenceAddress / evidenceAddressOf：三位置合法证据卡认领，drafts/_failed/穿越全拒', () => {
  const a1 = evidenceAddressOf('s1', 'drt_demo', 'evidence/e1.md')
  assert.equal(a1, 'dsh-resource://file/session/s1/drt_demo/evidence/e1.md')
  assert.equal(isEvidenceAddress(a1), true)
  assert.equal(isEvidenceAddress('dsh-resource://file/session/s1/archive/drt_demo/evidence/sub.md'), true)
  assert.equal(isEvidenceAddress('dsh-resource://file/session/s1/_abandoned/drt_demo/evidence/sub.md'), true)
  assert.equal(isEvidenceAddress('dsh-resource://file/session/s1/drt_demo/evidence/_failed.md'), false)
  assert.equal(isEvidenceAddress('dsh-resource://file/session/s1/drafts/drt_demo/evidence/e1.md'), false)
  assert.equal(isEvidenceAddress('dsh-resource://file/session/s1/drt_demo/evidence/../secret.md'), false)
  assert.equal(parseEvidenceAddress(a1)?.cardName, 'e1.md')
  assert.equal(parseEvidenceAddress(`${a1}?view=raw#quote`)?.cardName, 'e1.md')
})

test('parseEvidenceCard + safeExternalUrl：外部 yaml 对齐 metadata + 协议白名单拒危险 scheme', () => {
  const fmText = [
    'source_url: https://example.com/report',
    'retrieved_at: "2026-11-26"',
    'quality: A',
    'found_by: scout',
    'supports: T1',
    'lens: official',
    'source_tier: primary',
    'publisher: example.com',
  ].join('\n')
  const card = parseEvidenceCard('e1.md', `---\n${fmText}\n---\n\n# 官方声明\n\n## 原文摘录\n> 2026 年发布。\n\n## Question List（本 topic）\n- [x] 发布时间？\n- [ ] 定价细节？\n`)
  const refRaw: unknown = yaml.parse(fmText)
  if (
    typeof refRaw !== 'object'
    || refRaw === null
    || !('source_url' in refRaw)
    || !('retrieved_at' in refRaw)
    || !('quality' in refRaw)
    || !('found_by' in refRaw)
    || !('supports' in refRaw)
    || !('lens' in refRaw)
    || !('source_tier' in refRaw)
    || !('publisher' in refRaw)
  ) {
    assert.fail('yaml.parse(fmText) missing expected frontmatter fields')
  }
  assert.equal(card.title, '官方声明')
  assert.equal(card.meta?.sourceUrl, refRaw.source_url)
  assert.equal(card.meta?.retrievedAt, refRaw.retrieved_at)
  assert.equal(card.meta?.quality, refRaw.quality)
  assert.equal(card.meta?.foundBy, refRaw.found_by)
  assert.deepEqual(card.meta?.supports, [refRaw.supports])
  assert.equal(card.meta?.lens, refRaw.lens)
  assert.equal(card.meta?.sourceTier, refRaw.source_tier)
  assert.equal(card.meta?.publisher, refRaw.publisher)
  assert.deepEqual(card.questions, [
    { checked: true, text: '发布时间？' },
    { checked: false, text: '定价细节？' },
  ])
  for (const good of ['https://example.com/a', 'http://localhost:8080/p']) {
    assert.equal(safeExternalUrl(good), good)
  }
  for (const bad of ['javascript:alert(1)', 'data:text/html,<script>', 'vbscript:msgbox(1)', 'file:///etc/passwd']) {
    assert.equal(safeExternalUrl(bad), null, `危险协议 ${bad} 必须被拒`)
  }
})

test('BUG-447 parseEvidenceCard：提取结构化 questions 后从 bodyMarkdown 裁剪原 Question List 节，保留前后文', () => {
  const card = parseEvidenceCard('e2.md', `---
source_url: https://example.com/doc
retrieved_at: 2026-11-26
quality: A
found_by: scout
supports: T1
lens: official
source_tier: primary
publisher: example.com
---

# 核心发现

## 原文摘录
> 关键数据 123。

## Question List（本 topic）
- [x] 一手出处？
- [ ] 口径边界？

## 局限说明
仅覆盖 2026 年。
`)
  assert.equal(card.questions.length, 2)
  assert.match(card.bodyMarkdown, /关键数据 123/)
  assert.match(card.bodyMarkdown, /仅覆盖 2026 年/)
  assert.doesNotMatch(card.bodyMarkdown, /## Question List/)
  assert.doesNotMatch(card.bodyMarkdown, /一手出处？/)
})

test('EXP-035 parseEvidenceAddress：合法双点文件名 foo..bar.md 须认领，路径段 .. 穿越仍拒绝', () => {
  const validAddr = 'dsh-resource://file/session/s1/drt_demo/evidence/foo..bar.md'
  assert.equal(isEvidenceAddress(validAddr), true, '文件名含 .. 的 foo..bar.md 是合法证据卡')
  assert.equal(parseEvidenceAddress(validAddr)?.cardName, 'foo..bar.md')
  assert.equal(isEvidenceAddress('dsh-resource://file/session/s1/drt_demo/evidence/../secret.md'), false)
  assert.equal(isEvidenceAddress('dsh-resource://file/session/s1/drt_demo/evidence/%2e%2e/secret.md'), false)
})

// 负例留证 2026-12-23：BUG-1159 — safeExternalUrl 拒收引号、尖括号与控制字符。
test('BUG-1159: safeExternalUrl rejects quotes, angle brackets, and control characters', () => {
  assert.equal(safeExternalUrl('https://evil.com/"onclick="alert(1)'), null)
  assert.equal(safeExternalUrl("https://evil.com/'onfocus='alert(1)"), null)
  assert.equal(safeExternalUrl('https://evil.com/<script>'), null)
  assert.equal(safeExternalUrl('https://example.com/path?a=1'), 'https://example.com/path?a=1')
})

test('UI-19 stripLeadingDuplicateH1：剥离与标题栏重复的首行 H1，保留不同标题', () => {
  assert.equal(stripLeadingDuplicateH1('# 核心结论\n\n正文段落。', '核心结论'), '正文段落。')
  assert.equal(stripLeadingDuplicateH1('# 其他标题\n\n正文段落。', '核心结论'), '# 其他标题\n\n正文段落。')
  assert.equal(stripLeadingDuplicateH1('# **核心结论**\n\n正文段落。', '核心结论'), '正文段落。')
})
