// 终局 readiness 判定回归（review-readiness）——驾驶舱/仪表盘/冒烟的共用语义源。
//
// 负例留证 2026-10-18：BUG-036——文末旧轮附录独立成行或固定行窗截断导致旧轮 FAIL 盖过真实终局 PASS；
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readinessOf } from '../../../checks/lib/shared/node-gate-contracts.ts'
import { reviewVerdictOf, terminalReadiness } from '../../../packages/deep-research-pack/src/public-api.ts'
test('终局判定：首行 frontmatter 形态（readiness: PASS）→ PASS', () => {
  assert.equal(terminalReadiness('readiness: PASS\n\n## 定义\n...\n'), 'PASS')
})
test('终局判定：两相 review——中段首审 FAIL、文末复核 `## readiness: PASS` → PASS（末位为准）', () => {
  const text = ['## CRITICAL', '- C1: 引用链断裂', '', '## readiness: FAIL', '', '---', '', '## 复核（第 2 轮）', '未决项已闭环。', '', '## readiness: PASS', ''].join('\n')
  assert.equal(terminalReadiness(text), 'PASS')
})
test('终局判定：终局 PASS + 文末附录保留首轮 FAIL 血统（行内引用）→ 仍 PASS（真实形态回归）', () => {
  const text = [
    'readiness: PASS',
    '',
    '## 定义',
    '...',
    '**readiness: PASS**（零 CRITICAL；唯一 MAJOR 已处置）',
    '',
    '---',
    '',
    '## 附录 A：第 1 轮判级历史（血统，保留不改）',
    '',
    '- **第 1 轮（首次审查）**：`readiness: FAIL` —— **CRITICAL 1**（...）',
    '',
  ].join('\n')
  assert.equal(terminalReadiness(text), 'PASS', '附录里的行内历史引用不得夺权')
})
test('终局判定：终局=「第 2 轮」标题行 PASS、附录=「第 1 轮」标题行 FAIL → PASS（轮次高者胜，独立成行形态，BUG-036）', () => {
  const text = [
    '# 第 2 轮（复审）—— readiness: **PASS**',
    '',
    '> 本 PASS 即为终局 readiness。',
    '',
    '---',
    '',
    '# 附：第 1 轮审查记录（原文保留，当时 readiness = FAIL）',
    '',
    '## 第 1 轮 readiness: FAIL',
    '',
  ].join('\n')
  assert.equal(terminalReadiness(text), 'PASS', '带轮次标注时轮次高者才是终局；附录旧轮不得夺权')
})
test('终局判定：无轮次标注的判定行仍是终局（不被带轮次的附录盖过）', () => {
  const text = ['## readiness: PASS', '', '## 第 1 轮 readiness: FAIL', ''].join('\n')
  assert.equal(terminalReadiness(text), 'PASS', '无标注 = 终局形态，优先于带轮次的历史记录')
})
test('终局判定：只有 FAIL → FAIL', () => {
  const text = ['## CRITICAL', '- C1: x', '', '## readiness: FAIL', ''].join('\n')
  assert.equal(terminalReadiness(text), 'FAIL')
})
test('终局判定：中文冒号与 markdown 强调符形态都认', () => {
  assert.equal(terminalReadiness('## readiness：FAIL\n'), 'FAIL')
  assert.equal(terminalReadiness('- **readiness: PASS**（附条件）\n'), 'PASS')
})
test('终局判定：无判定行 → null（不猜）', () => {
  assert.equal(terminalReadiness('## 定义\n没有任何判定\n'), null)
})
test('终局判定：fail-soft（null / undefined / 空串 / 空白）→ null，不 throw', () => {
  assert.equal(terminalReadiness(null), null)
  assert.equal(terminalReadiness(undefined), null)
  assert.equal(terminalReadiness(''), null)
  assert.equal(terminalReadiness('   \n\n'), null)
})
test('终局判定：通篇只有行内引用（无行首判定行）→ null（防空语料，不把引用当判定）', () => {
  const text = ['## 说明', '上一场 review 的结论是（第 1 轮 readiness: FAIL），本场尚未审查。', ''].join('\n')
  assert.equal(terminalReadiness(text), null)
})
test('终局判定：PASS 注记引用已修复的历史 FAIL 仍为有效终局 → PASS', () => {
  const text = '## readiness: FAIL\n\n## readiness: PASS (prior FAIL fixed)\n'
  assert.equal(terminalReadiness(text), 'PASS')
})
test('终局判定：空模板 `## readiness: PASS | FAIL` 两词并存 → null（未判定，不把模板当结论）', () => {
  assert.equal(terminalReadiness('## readiness: PASS | FAIL\n判据清单：\n'), null)
})
// 负例留证 2026-11-13：D51——「短标签 ≤10 字」「标题文字 ≤9 字」两步把散文前缀当装饰，正是历史引用
test('终局判定（判据形状）：行首只认 Markdown 装饰，散文前缀不构成判定行', () => {
  const readable = [
    ['## readiness: **PASS**', 'PASS'],
    ['> readiness: PASS', 'PASS'],
    ['- readiness: FAIL', 'FAIL'],
    ['**readiness: PASS**（附条件）', 'PASS'],
    ['`readiness: FAIL`', 'FAIL'],
    ['### readiness（终局）: PASS', 'PASS'],
  ]
  for (const [line, want] of readable) assert.equal(terminalReadiness(`${line}\n`), want, line)
  const proseOnly = [
    '## 终验 readiness: **PASS**',
    '**结论行：`readiness: PASS`**',
    '**⇒ 复核结论：`readiness: PASS`**（零 CRITICAL）',
    '→ **`readiness: PASS`**（放行至 HITL2）',
    '## 结论先行：**readiness: PASS**（第四轮复核收口）',
    '**第 2 轮结论**：**`readiness: PASS`（维持）**',
  ]
  for (const line of proseOnly) assert.equal(terminalReadiness(`${line}\n`), null, line)
})
test('终局判定（窄放宽）：不夺权负例逐条钉住（真实语料 + 边界形态）', () => {
  const promise = ['**readiness: FAIL**（首轮）', '', '**复评判据**：第 1、2 项落地后（第 3 项选定一种并落地），我将重新抓取受影响 URL 复核并给出 `readiness: PASS`。**在第 1、2 项修复前，本 critic 明确行使 veto：证据尚不足以按现稿交付。**'].join('\n')
  assert.equal(terminalReadiness(promise), 'FAIL', '承诺句不得夺权')
  assert.equal(terminalReadiness('## readiness: FAIL\n\n| —— **结论** —— | **readiness: PASS** |\n'), 'FAIL', '表格单元不得夺权')
  assert.equal(terminalReadiness('## readiness: FAIL\n\n# 复核轮（Round 2，2026-09-27）——**readiness: PASS**\n'), 'FAIL', '长前缀历史标题不得夺权')
  assert.equal(terminalReadiness('## 第二轮 复审 结论 说明 readiness: PASS\n'), null, '标题散文堆叠不构成判定行')
  assert.equal(terminalReadiness('## 一审：二审：readiness: PASS\n'), null, '标签链不构成判定行')
  assert.equal(terminalReadiness('findings.md 已一致）**够得上交付**；`readiness: PASS` 是我基于文件事实的判定。\n'), null, 'prose 行内提及不构成判定行')
  assert.equal(terminalReadiness(['readiness: PASS', '', '## 附录 A：第 1 轮判级历史', '', '- **第 1 轮（首次审查）**：`readiness: FAIL` —— **CRITICAL 1**（…）'].join('\n')), 'PASS', '轮次血统引用不得夺权')
  assert.equal(terminalReadiness('> **`readiness: PASS | FAIL`**\n'), null, '装饰后的空模板仍是空模板')
})
// 负例留证 2026-11-10：BUG-046（手册固定形态 `## readiness（终局）: PASS|FAIL` 的括号写在判定词后，
test('终局判定（BUG-046）：判定词后的短括号标签（手册形态 `## readiness（终局）`）读得出', () => {
  assert.equal(terminalReadiness('## readiness（终局）: PASS\n'), 'PASS')
  assert.equal(terminalReadiness('readiness（终局）：FAIL\n'), 'FAIL')
  assert.equal(terminalReadiness('## readiness(最终): **PASS**（零 CRITICAL）\n'), 'PASS')
  assert.equal(readinessOf('## readiness（终局）: PASS\n').pass, true)
})
test('终局判定（BUG-046）：括号形态的空模板 / 行内提及 / 超长标签不夺权', () => {
  assert.equal(terminalReadiness('## readiness（终局）: PASS | FAIL\n'), null)
  assert.equal(terminalReadiness('本文的 readiness（终局）: PASS 不是判定\n'), null)
  assert.equal(terminalReadiness('## readiness（这一整段标签太长不该被认作判定）: PASS\n'), null)
  assert.equal(terminalReadiness('## readiness（终局）: FAIL\n\n## readiness（终局）: PASS\n'), 'PASS')
})
// 负例留证 2026-10-18：BUG-040（终局 readiness 两版实现漂移：pack 加了轮次仲裁、门的 readinessOf 未跟随，
test('跨实现一致（BUG-040）：门 readinessOf.pass 必须等于 pack 终局判定为 PASS', () => {
  const cases = [
    'readiness: PASS',
    ['# 第 2 轮（复审）—— readiness: **PASS**', '', '---', '', '## 第 1 轮 readiness: FAIL', ''].join('\n'),
    '## readiness: FAIL',
    '## readiness: PASS（附条件：补两条来源后放行）',
    '## readiness（终局）: PASS',
    '## readiness（终局）: FAIL',
    '## readiness（终局）: PASS | FAIL',
    ['- **第 1 轮**：`readiness: FAIL`（血统）', '', '## readiness: PASS', ''].join('\n'),
    '没有任何判定行',
  ]
  for (const text of cases) {
    assert.equal(readinessOf(text).pass, terminalReadiness(text) === 'PASS', `两版判据必须同判：${JSON.stringify(text.slice(0, 40))}`)
  }
})
test('跨实现一致（BUG-040）：附条件 PASS 仍算 pass（门独有语义不得被委托丢掉）', () => {
  const t = '## readiness: PASS（附条件：补两条来源后放行）'
  assert.equal(readinessOf(t).pass, true)
  assert.equal(readinessOf(t).conditional, true, '附条件标记必须保留')
  assert.equal(readinessOf('## readiness: PASS').conditional, false)
})
// 负例留证 2026-11-12：BUG-074——同一行先引用旧 readiness、再写真实终局时，旧实现取首个匹配
test('BUG-074 同行散文前缀不构成判定：互斥提及 → 无法判定（不取最晚/最像）', () => {
  const cases = [
    '旧轮记录：`readiness: PASS`；本轮真实终局：readiness: FAIL',
    '`readiness: PASS`；本轮 readiness: FAIL',
    '备注：**readiness: PASS**；本轮 readiness: FAIL',
    '- **第 1 轮**：`readiness: FAIL` 血统；本轮 readiness: PASS',
    '- 上轮 `readiness: PASS`；本轮 readiness: FAIL',
  ]
  for (const line of cases) assert.equal(terminalReadiness(`${line}\n`), null, line)
  assert.equal(terminalReadiness('## readiness: PASS\n'), 'PASS')
  assert.equal(terminalReadiness('## readiness: FAIL\n\n| —— 结论 —— | **readiness: PASS** |\n'), 'FAIL')
  assert.equal(terminalReadiness('## readiness: PASS | FAIL\n'), null)
})
// 负例留证 2026-11-13：BUG-141——旧引用带关键词、真实判定裸写时旧值劫持。
test('BUG-141 判定只认结构位置：散文提及不参与仲裁', () => {
  const cases = [
    '旧轮真实记录：`readiness: PASS`；现在 readiness: FAIL',
    '旧轮真实记录：`readiness: FAIL`；现在 readiness: PASS',
    '见最终结论：旧记录 `readiness: PASS`；新判定 readiness: FAIL',
    '上轮 readiness: PASS；本轮 readiness: FAIL',
    '本轮 readiness: FAIL；旧轮 readiness: PASS',
  ]
  for (const line of cases) assert.equal(terminalReadiness(`${line}\n`), null, line)
  assert.equal(terminalReadiness('上一场 review 的结论是（第 1 轮 readiness: FAIL），本场尚未审查。\n'), null)
})
// 负例留证 2026-11-13：BUG-150——随后/复核后/结论/本 run 的裸写 FAIL 仍被旧 PASS 劫持。
test('BUG-150 散文前缀不夺权：随后/复核后/结论/本 run 一律不构成判定', () => {
  for (const lead of ['随后', '复核后', '结论', '本 run']) {
    assert.equal(terminalReadiness(`旧轮真实记录：\`readiness: PASS\`；${lead} readiness: FAIL\n`), null, lead)
  }
  assert.equal(terminalReadiness('旧轮真实记录：`readiness: PASS`\n\n## readiness: FAIL\n'), 'FAIL')
})
// 负例留证 2026-11-23：BUG-369/374——mismatch/ambiguous 被状态页折 unconfirmed、终稿只看 prose。
test('BUG-369 reviewVerdictOf：冲突/未定/缺席/通过/未过五态', () => {
  const base: Parameters<typeof reviewVerdictOf>[0] = { pass: true, conditional: false, source: 'declaration' }
  assert.equal(reviewVerdictOf(base), 'pass')
  assert.equal(reviewVerdictOf({ ...base, pass: false }), 'fail')
  assert.equal(reviewVerdictOf({ ...base, pass: false, source: 'mismatch' }), 'conflict')
  assert.equal(reviewVerdictOf({ ...base, pass: false, source: 'ambiguous' }), 'conflict')
  assert.equal(reviewVerdictOf({ ...base, pass: false, source: 'missing' }), 'unconfirmed')
  assert.equal(reviewVerdictOf({ ...base, pass: false, source: 'invalid' }), 'unconfirmed')
  assert.equal(reviewVerdictOf({ ...base, pass: null, source: 'absent' }), 'absent')
  assert.equal(reviewVerdictOf(base, { review: 'unreadable' }), 'unconfirmed')
  assert.equal(reviewVerdictOf(base, { review: 'empty' }), 'unconfirmed')
  assert.equal(reviewVerdictOf(base, { readiness: 'unreadable' }), 'unconfirmed')
  assert.equal(reviewVerdictOf(base, { readiness: 'invalid' }), 'unconfirmed')
  for (const source of ['mismatch', 'ambiguous', 'missing', 'invalid', 'absent'] as const) {
    const v = reviewVerdictOf({ pass: false, conditional: false, source })
    assert.notEqual(v, 'pass', source)
  }
})
// 负例留证 2026-12-23：BUG-1153 / BUG-1208 / BUG-1214 — 双反引号引用排除与线性反引号扫描。
test('BUG-1153: double-backtick inline code does not leak readiness verdicts', async () => {
  const { verdictAnalysisOf } = await import('../../../packages/deep-research-pack/src/public-api.ts')
  assert.equal(verdictAnalysisOf('``readiness: FAIL``').value, null)
  assert.equal(verdictAnalysisOf('readiness: PASS; ``readiness: FAIL``').ambiguous, false)
  assert.equal(verdictAnalysisOf('readiness: PASS; ``readiness: FAIL``').value, 'PASS')
  assert.equal(verdictAnalysisOf('readiness: PASS').value, 'PASS')
})
test('BUG-1208: a double-backtick quote with a trailing short parenthetical is not a verdict', async () => {
  const { verdictAnalysisOf } = await import('../../../packages/deep-research-pack/src/public-api.ts')
  assert.equal(verdictAnalysisOf('``readiness: FAIL``（引用）').value, null)
  assert.equal(verdictAnalysisOf('``readiness: FAIL``（旧轮）').value, null)
  assert.equal(verdictAnalysisOf('``readiness: FAIL``').value, null)
  assert.equal(verdictAnalysisOf('**readiness: PASS**').value, 'PASS')
  assert.equal(verdictAnalysisOf('`readiness: PASS`').value, 'PASS')
})
test('BUG-1214: distinct backtick-run lengths do not make verdictAnalysisOf quadratic', async () => {
  const { backtickCodeRanges } = await import('../../../packages/deep-research-pack/src/public-api.ts')
  const parts: string[] = []
  for (let n = 1; n <= 800; n += 1) parts.push(`${'`'.repeat(n)}a`)
  const started = performance.now()
  assert.deepEqual(backtickCodeRanges(parts.join('')), [])
  assert.ok(performance.now() - started < 250)
})
test('resolveReadinessWithFinalBinding：v2 跳过哈希、v3 核对 SHA-256、缺读面 fail-closed、非 PASS 跳过读盘', async () => {
  const { resolveReadinessWithFinalBinding, sha256HexOfText } = await import('../../../packages/deep-research-pack/src/public-api.ts')
  const finalText = '# Final\n\nBody.\n'
  const sha = await sha256HexOfText(finalText)
  let readCalls = 0
  const readFinalBytes = async () => {
    readCalls += 1
    return new TextEncoder().encode(finalText)
  }
  const v2 = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: JSON.stringify({
      version: 2, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-20T00:00:00Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    }),
    hasReviewDir: true,
    readFinalBytes,
  })
  assert.equal(v2.pass, true)
  assert.equal(readCalls, 0, 'v2 不得触发 final.md 哈希读盘')
  const v3Decl = JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-27T00:00:00Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: sha, finalRef: 1,
  })
  const v3Ok = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: v3Decl,
    hasReviewDir: true,
    readFinalBytes,
  })
  assert.equal(v3Ok.pass, true)
  assert.equal(readCalls, 1)
  const v3Mismatch = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: v3Decl,
    hasReviewDir: true,
    readFinalBytes: async () => new TextEncoder().encode('# Tampered\n'),
  })
  assert.equal(v3Mismatch.pass, false)
  assert.equal(v3Mismatch.source, 'mismatch')
  const v3NoReader = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: v3Decl,
    hasReviewDir: true,
  })
  assert.equal(v3NoReader.pass, false)
  assert.equal(v3NoReader.source, 'mismatch')
  const v3NullPreparsed = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: v3Decl,
    declaration: null,
    hasReviewDir: true,
    readFinalBytes: async () => new TextEncoder().encode('# Tampered\n'),
  })
  assert.equal(v3NullPreparsed.pass, false)
  assert.equal(v3NullPreparsed.source, 'mismatch', '显式传 declaration: null 不得跳过 v3 SHA-256 绑定')
  readCalls = 0
  const v3Fail = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: FAIL',
    declarationText: JSON.stringify({
      version: 3, readiness: 'FAIL', conditional: false, round: 1, at: '2026-12-27T00:00:00Z',
      counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    }),
    hasReviewDir: true,
    readFinalBytes,
  })
  assert.equal(v3Fail.pass, false)
  assert.equal(readCalls, 0, '非 PASS 不得读取 final.md 字节')
})
test('resolveReadinessWithFinalBinding：readBundleBytes 校验冻结副本 final/vN.md 与 final.md（对齐 MCP）', async () => {
  const { resolveReadinessWithFinalBinding, sha256HexOfText } = await import('../../../packages/deep-research-pack/src/public-api.ts')
  const finalText = '# Final\n\nBody.\n'
  const sha = await sha256HexOfText(finalText)
  const v3Decl = (finalRef: number) => JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-27T00:00:00Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: sha, finalRef,
  })
  const UNREADABLE = Symbol('unreadable')
  const makeReader = (files: Record<string, string | typeof UNREADABLE>) => async (relPath: string) => {
    const val = files[relPath]
    if (val === undefined) return { ok: false as const, reason: 'missing' as const }
    if (val === UNREADABLE) return { ok: false as const, reason: 'unreadable' as const }
    return { ok: true as const, value: new TextEncoder().encode(val) }
  }
  const tamperedFrozen = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: v3Decl(1),
    hasReviewDir: true,
    readBundleBytes: makeReader({ 'final/v1.md': '# Tampered v1\n', 'final.md': finalText }),
  })
  assert.equal(tamperedFrozen.pass, false, '冻结副本 final/v1.md 被篡改时即使 final.md 未变也须拒判 PASS')
  assert.equal(tamperedFrozen.source, 'mismatch')
  assert.match(tamperedFrozen.detail ?? '', /final\/v1\.md/)
  const unreadableFrozen = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: v3Decl(1),
    hasReviewDir: true,
    readBundleBytes: makeReader({ 'final/v1.md': UNREADABLE, 'final.md': finalText }),
  })
  assert.equal(unreadableFrozen.pass, false)
  assert.equal(unreadableFrozen.source, 'mismatch')
  const preFreezeRerun = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: v3Decl(2),
    hasReviewDir: true,
    readBundleBytes: makeReader({ 'final/v1.md': '# Old v1\n', 'final.md': finalText }),
  })
  assert.equal(preFreezeRerun.pass, true, '预冻结 final/v2.md 缺席而 final.md 匹配时须放行')
  const frozenOnly = await resolveReadinessWithFinalBinding({
    reviewText: 'readiness: PASS',
    declarationText: v3Decl(1),
    hasReviewDir: true,
    readBundleBytes: makeReader({ 'final/v1.md': finalText }),
  })
  assert.equal(frozenOnly.pass, true, 'final/v1.md 匹配且 final.md 缺席时须放行')
})
