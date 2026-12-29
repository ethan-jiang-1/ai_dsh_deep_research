// 负例留证 2026-12-09：BUG-732——缺口卡被计入证据/占比；红配方：删 isGapCardText 过滤 → 本例红。
// evidence-matrix 回归 — topics.md × evidence/*.md 解析、矩阵统计与五态降级。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { foldEvidenceMatrix, isGapCardText, normalizeEvidenceSourceUrl, parseEvidenceMeta, parseTopicsLenses, resolveRunLenses, sourceTierBreakdownOf } from '../../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'

const SAMPLE_TOPICS = `# Topics — demo

## T1: 核心技术路线
- must_answer:
  - Q1
- scope_role: primary
- lenses: [arch, benchmark]

## T2: 合规与安全
- scope_role: supporting
- lenses: [policy, benchmark]
`

const CARD_A = `---
source_url: https://example.org/spec
retrieved_at: 2026-11-26
quality: A
found_by: scout-1
supports: T1
lens: arch
source_tier: primary   # inline comment stripped
publisher: example.org
---

# 官方架构白皮书

## 原文摘录
> 支持零信任架构
`

const CARD_B = `---
source_url: https://bench.dev/run1
retrieved_at: 2026-11-26
quality: B
found_by: analyst-1
supports: [T1, T2]
lens: benchmark
source_tier: secondary
publisher: bench.dev
---

# 基准测试
`

test('parseTopicsLenses：提取 topic id/标题/role/lenses', () => {
  const topics = parseTopicsLenses(SAMPLE_TOPICS)
  assert.equal(topics.length, 2)
  assert.equal(topics[0]?.id, 'T1')
  assert.equal(topics[0]?.title, '核心技术路线')
  assert.deepEqual(topics[0]?.lenses, ['arch', 'benchmark'])
  assert.deepEqual(topics[1]?.lenses, ['policy', 'benchmark'])
})

const CARD_GAP = `---
source_url: https://example.org/gap
retrieved_at: 2026-11-26
quality: D
found_by: analyst-1
supports: T1
lens: arch
source_tier: primary
publisher: example.org
---

# 缺口卡：T1 学术面

> **本卡不承载任何结论。** 它存在的唯一目的是把缺口显式记账。
`

test('parseEvidenceMeta：提取 8 字段并剥离行尾注释；无 frontmatter 返回 null', () => {
  const meta = parseEvidenceMeta('e1.md', CARD_A)
  assert.ok(meta !== null)
  assert.equal(meta.quality, 'A')
  assert.equal(meta.sourceTier, 'primary')
  assert.equal(meta.lens, 'arch')
  assert.deepEqual(meta.supports, ['T1'])
  assert.equal(meta.publisher, 'example.org')
  assert.equal(meta.title, '官方架构白皮书')
  assert.equal(parseEvidenceMeta('plain.md', '# No frontmatter\n\nBody\n'), null)
})

test('foldEvidenceMatrix：正常统计覆盖矩阵/质量/信源分布；unreadable/invalid 不折成正常 0', () => {
  const okMatrix = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: SAMPLE_TOPICS,
    evidenceState: 'ok',
    cards: [
      { name: 'e1.md', state: 'ok', text: CARD_A },
      { name: 'e2.md', state: 'ok', text: CARD_B },
    ],
  })
  assert.equal(okMatrix.state, 'ok')
  assert.equal(okMatrix.validCards, 2)
  assert.equal(okMatrix.uniquePublishers, 2)
  assert.equal(okMatrix.byQuality.A, 1)
  assert.equal(okMatrix.byQuality.B, 1)
  assert.equal(okMatrix.byTier.primary, 1)
  assert.equal(okMatrix.byTier.secondary, 1)
  assert.equal(okMatrix.cells.T1?.arch, 1)
  assert.equal(okMatrix.cells.T1?.benchmark, 1)
  assert.equal(okMatrix.cells.T2?.benchmark, 1)
  assert.equal(okMatrix.cells.T2?.policy, 0)

  const degraded = foldEvidenceMatrix({
    topicsState: 'absent',
    topicsText: null,
    evidenceState: 'unreadable',
    cards: [{ name: 'bad.md', state: 'unreadable', text: null }],
  })
  assert.equal(degraded.state, 'unreadable')
  assert.equal(degraded.unreadableCards, 1)

  const partial = foldEvidenceMatrix({
    topicsState: 'empty',
    topicsText: null,
    evidenceState: 'ok',
    cards: [
      { name: 'e1.md', state: 'ok', text: CARD_A },
      { name: 'e3.md', state: 'invalid', text: null },
    ],
  })
  assert.equal(partial.state, 'partial')
  assert.equal(partial.invalidCards, 1)
})

test('BUG-732 缺口卡：不计入 validCards/byTier/cells/占比，显式记 gapCards', () => {
  assert.equal(isGapCardText(CARD_GAP), true)
  assert.equal(isGapCardText(CARD_A), false)
  const matrix = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: SAMPLE_TOPICS,
    evidenceState: 'ok',
    cards: [
      { name: 'e1.md', state: 'ok', text: CARD_A },
      { name: 'gap.md', state: 'ok', text: CARD_GAP },
    ],
  })
  assert.equal(matrix.validCards, 1, '缺口卡不得冒充有效证据')
  assert.equal(matrix.gapCards, 1)
  assert.equal(matrix.invalidCards, 0)
  assert.equal(matrix.byTier.primary, 1, '缺口卡不得抬高 primary 计数')
  assert.equal(matrix.byQuality.D, 0, '缺口卡不得抬高质量分布')
  assert.equal(matrix.cells.T1?.arch, 1, '缺口卡不得计入矩阵命中')
  assert.deepEqual(matrix.cards?.map(c => c.file), ['e1.md'])
})

test('EXP-032/033 evidence-matrix：支持 */+ 列表/大写 Lenses/HTML 注释遮罩，引号内 # 不截断 URL，缺 frontmatter 卡不计 validCards', () => {
  const topics = parseTopicsLenses([
    '## T1: Demo',
    '* scope_role: primary',
    '+ **Lenses**: [arch, policy]',
    '<!--',
    '- lenses: [ignored_in_comment]',
    '-->',
  ].join('\n'))
  assert.equal(topics[0]?.scopeRole, 'primary')
  assert.deepEqual(topics[0]?.lenses, ['arch', 'policy'])

  const quotedUrlCard = [
    '---',
    'source_url: "https://example.org/doc #section"  # yaml comment',
    'retrieved_at: 2026-12-01',
    'quality: A',
    'found_by: scout',
    'supports: T1',
    'lens: arch',
    'source_tier: primary',
    'publisher: example.org',
    '---',
    '',
    '# Title',
    '',
    'Body text.',
  ].join('\n')
  const meta = parseEvidenceMeta('e1.md', quotedUrlCard)
  assert.equal(meta?.sourceUrl, 'https://example.org/doc #section')

  const matrix = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: SAMPLE_TOPICS,
    evidenceState: 'ok',
    cards: [
      { name: 'bad-no-fm.md', state: 'ok', text: '# Just title\n' },
      { name: 'bad-unknown-fm.md', state: 'ok', text: '---\nfoo: bar\n---\nBody.\n' },
      { name: 'good.md', state: 'ok', text: quotedUrlCard },
    ],
  })
  assert.equal(matrix.validCards, 1, '无 frontmatter / 无合法键的损坏卡不得计入 validCards')
  assert.equal(matrix.invalidCards, 2, '损坏卡必须计入 invalidCards')
})

// 负例留证 2026-12-04：BUG-565 / BUG-591——evidence-matrix 未将 lens 归一为小写（Official 与 official 拆两列），
// 且 parseEvidenceMeta 不支持 YAML 多行缩进 `- item` supports 列表。
test('BUG-565 / BUG-591 evidence-matrix：lens 大小写归一与 YAML 多行 supports 列表解析', () => {
  const topicsMd = [
    '## T1: Theme One',
    '- lenses: [Official, Quant]',
    '## T2: Theme Two',
    '- lenses: [official]',
  ].join('\n')
  const cardMultiline = [
    '---',
    'source_url: https://example.org/a',
    'retrieved_at: 2026-12-04',
    'quality: A',
    'found_by: scout-1',
    'supports:',
    '  - T1',
    '  - T2',
    'lens: Official',
    'source_tier: primary',
    'publisher: example.org',
    '---',
    '',
    '# Multiline supports',
  ].join('\n')
  const cardLower = [
    '---',
    'source_url: https://example.org/b',
    'retrieved_at: 2026-12-04',
    'quality: B',
    'found_by: scout-2',
    'supports: [T1]',
    'lens: official',
    'source_tier: secondary',
    'publisher: example.com',
    '---',
    '',
    '# Lowercase lens',
  ].join('\n')

  const parsedMulti = parseEvidenceMeta('e-multi.md', cardMultiline)
  assert.deepEqual(parsedMulti?.supports, ['T1', 'T2'], 'BUG-591：多行 YAML 列表 supports 必须解析为数组')
  assert.equal(parsedMulti?.lens, 'official', 'BUG-565：lens 必须归一为小写')

  const matrix = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: topicsMd,
    evidenceState: 'ok',
    cards: [
      { name: 'e-multi.md', state: 'ok', text: cardMultiline },
      { name: 'e-lower.md', state: 'ok', text: cardLower },
    ],
  })
  assert.deepEqual(matrix.lenses, ['official', 'quant'], 'BUG-565：Official 与 official 必须合并为单个 official 列')
  assert.equal(matrix.cells.T1?.official, 2, 'BUG-565/591：T1×official 应累计两张卡')
  assert.equal(matrix.cells.T2?.official, 1, 'BUG-591：T2×official 应计入多行 supports 卡')
})

test('V7 M8 resolveRunLenses：topics.md 优先，缺席回退 question.md，不可读 fail-loud', () => {
  const fromTopics = resolveRunLenses({
    topicsState: 'ok',
    topicsText: '## T1: 核心\n- lenses: [官方口径, quant]\n## T2: 风险\n- lenses: [adversarial, quant]\n',
    questionState: 'ok',
    questionText: '- 本次视角: [historical]\n',
  })
  assert.deepEqual(fromTopics, { state: 'ok', source: 'topics', lenses: ['official', 'quant', 'adversarial'] })

  const unreadableTopics = resolveRunLenses({
    topicsState: 'unreadable',
    topicsText: null,
    questionState: 'ok',
    questionText: '- 本次视角: [official]\n',
  })
  assert.deepEqual(unreadableTopics, { state: 'unreadable', source: 'none', lenses: [] })

  const fromQuestion = resolveRunLenses({
    topicsState: 'absent',
    topicsText: null,
    questionState: 'ok',
    questionText: '# Snapshot\n- 本次视角: 官方口径、反例与证伪、时间与演化\n',
  })
  assert.deepEqual(fromQuestion, { state: 'fallback_question', source: 'question', lenses: ['official', 'adversarial', 'historical'] })

  const absentBoth = resolveRunLenses({
    topicsState: 'absent',
    topicsText: null,
    questionState: 'absent',
    questionText: null,
  })
  assert.deepEqual(absentBoth, { state: 'absent', source: 'none', lenses: [] })
})

// 负例留证 2026-12-21：BUG-915——foldEvidenceMatrix 按 supports 逐项累加不去重，[T1, T1] 被计为 2 张（cellCards 也重复）。
// 红配方：把 fold 的 supports 迭代改回逐项 meta.supports → 本例 cell 计数=2 红。
test('BUG-915 foldEvidenceMatrix：同一证据卡重复写 supports 不得重复计数', () => {
  const topics = '## T1: Demo\n- scope_role: primary\n- lenses: [official]\n\n## T2: Other\n- scope_role: supporting\n- lenses: [official]\n'
  const dupCard = [
    '---',
    'source_url: https://example.org/x',
    'retrieved_at: 2026-12-01',
    'quality: A',
    'found_by: scout-1',
    'supports: [T1, T1]',
    'lens: official',
    'source_tier: primary',
    'publisher: example.org',
    '---',
    '',
    '# Card',
    '',
    'Body.',
  ].join('\n')
  const matrix = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: topics,
    evidenceState: 'ok',
    cards: [{ name: 'e1.md', state: 'ok', text: dupCard }],
  })
  assert.equal(matrix.validCards, 1)
  assert.equal(matrix.cells.T1?.official, 1, '重复 supports 只计 1 张卡')
  assert.deepEqual(matrix.cellCards?.T1?.official?.map(meta => meta.file), ['e1.md'], '钻取列表不得重复同一张卡')

  const twoTopics = dupCard.replace('supports: [T1, T1]', 'supports: [T1, T2]')
  const both = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: topics,
    evidenceState: 'ok',
    cards: [{ name: 'e1.md', state: 'ok', text: twoTopics }],
  })
  assert.equal(both.cells.T1?.official, 1, '负控：distinct topic 各计 1')
  assert.equal(both.cells.T2?.official, 1)
})

// 负例留证 2026-12-22：BUG-1043 — 代码围栏内 # 缺口卡 不得误删合法证据卡；supports 支持零缩进 YAML 列表。
test('BUG-1043 evidence-matrix：围栏内 # 缺口卡 不误判缺口卡，且支持零缩进 YAML supports 列表', () => {
  const card = [
    '---',
    'source_url: https://example.org/doc',
    'retrieved_at: 2026-12-22',
    'quality: A',
    'found_by: scout-1',
    'supports:',
    '- T1',
    '- T2',
    'lens: official',
    'source_tier: primary',
    'publisher: example.org',
    '---',
    '',
    '## 原文摘录',
    '```md',
    '# 缺口卡',
    '```',
  ].join('\n')
  const meta = parseEvidenceMeta('e1.md', card)
  assert.deepEqual(meta?.supports, ['T1', 'T2'], '零缩进 YAML supports 列表须正常解析')
  const matrix = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: '## T1: One\n- lenses: [official]\n## T2: Two\n- lenses: [official]\n',
    evidenceState: 'ok',
    cards: [{ name: 'e1.md', state: 'ok', text: card }],
  })
  assert.equal(matrix.validCards, 1, '围栏内 # 缺口卡 不得把合法卡排除')
  assert.equal(matrix.gapCards, 0)
  // 正控：正文非围栏真实 # 缺口卡 仍被排除
  const realGap = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: '## T1: One\n- lenses: [official]\n',
    evidenceState: 'ok',
    cards: [{ name: 'gap.md', state: 'ok', text: '---\nsource_url: x\n---\n# 缺口卡\n' }],
  })
  assert.equal(realGap.gapCards, 1)
  assert.equal(realGap.validCards, 0)
})

// 负例留证 2026-12-23：BUG-1079 — supports 原型键（toString/constructor/valueOf/hasOwnProperty/__proto__）不得污染内建对象或崩溃。
test('BUG-1079 foldEvidenceMatrix：原型键 supports 不污染 Object.prototype 且不崩溃', () => {
  const protoKeys = ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']
  for (const key of protoKeys) {
    const card = [
      '---',
      'source_url: https://example.org/proto',
      'retrieved_at: 2026-12-23',
      'quality: A',
      'found_by: scout-1',
      `supports: [${key}]`,
      'lens: official',
      'source_tier: primary',
      'publisher: example.org',
      '---',
      '',
      '## 原文摘录',
      'proto test',
    ].join('\n')
    const matrix = foldEvidenceMatrix({
      topicsState: 'ok',
      topicsText: '## T1: One\n- lenses: [official]\n',
      evidenceState: 'ok',
      cards: [{ name: 'e-proto.md', state: 'ok', text: card }],
    })
    assert.equal(matrix.validCards, 1)
    const protoToString: unknown = Object.getOwnPropertyDescriptor(Object.prototype, 'toString')?.value
    assert.equal(typeof protoToString === 'function' && Object.hasOwn(protoToString, 'official'), false, 'Object.prototype.toString 不得被污染')
    assert.equal(Reflect.get(Object, 'official'), undefined, 'Object 构造函数不得被污染')
  }
})

// 负例留证 2026-12-23：BUG-1097 — sourceTierBreakdownOf 必须将 unknown 纳入分母，不得把 1/10 虚报为 100% 一手源。
test('BUG-1097 sourceTierBreakdownOf：90% unknown 时不得虚报 primaryPct=100', () => {
  const b = sourceTierBreakdownOf({ primary: 1, secondary: 0, tertiary: 0, weak: 0, unknown: 9 })
  assert.equal(b.total, 10)
  assert.equal(b.primaryPct, 10)
  assert.ok(b.segments.some(s => s.tier === 'unknown' && s.count === 9 && s.pct === 90))
})

// 负例留证 2026-12-23：BUG-1098 — emptyCards > 0 或 topicsState='empty' 时 foldEvidenceMatrix 不得报 state: ok。
test('BUG-1098 foldEvidenceMatrix：存在 0 字节损坏空卡时不得返回 state=ok', () => {
  const m = foldEvidenceMatrix({
    topicsState: 'ok',
    topicsText: SAMPLE_TOPICS,
    evidenceState: 'ok',
    cards: [{ name: 'e1.md', state: 'empty', text: '' }],
  })
  assert.equal(m.emptyCards, 1)
  assert.equal(m.state, 'partial')
})

test('盘面正本：随包模板 topics.md 与 evidence-entry.md 可被 parseTopicsLenses / isGapCardText 正常消费', () => {
  const tmplDir = join(import.meta.dirname, '../../../../packages/deep-research-pack/content/templates/run')
  const topicsText = readFileSync(join(tmplDir, 'topics.md'), 'utf8')
  const evText = readFileSync(join(tmplDir, 'evidence-entry.md'), 'utf8')
  assert.ok(parseTopicsLenses(topicsText).length > 0, '随包 topics.md 模板须含可解析议题')
  assert.equal(isGapCardText(evText), false, '标准证据卡模板不得被误判为缺口卡')
})

test('normalizeEvidenceSourceUrl：统一去空白、#fragment、尾斜杠与大小写归一化', () => {
  assert.equal(normalizeEvidenceSourceUrl('  HTTPS://Example.ORG/Report/Path///#section-2  '), 'https://example.org/report/path')
  assert.equal(normalizeEvidenceSourceUrl('https://example.org/doc?a=1#frag'), 'https://example.org/doc?a=1')
  assert.equal(normalizeEvidenceSourceUrl('   '), '')
  assert.equal(normalizeEvidenceSourceUrl(''), '')
})
