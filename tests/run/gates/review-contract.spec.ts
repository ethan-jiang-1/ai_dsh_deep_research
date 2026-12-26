// review-contract.spec.ts — review 覆盖表与 severity 交叉（BUG-254 / 257）。
//
// 负例留证 2026-11-19：BUG-311——A/B 分档与盘上 quality 不符红。
// 负例留证 2026-11-18：BUG-254 / BUG-257 / BUG-288——删覆盖表 → 红；表里引用不存在/不匹配的 evidence → 红；— 格无 gap/n-a → 红；
// review 有 C1 且 readiness PASS → 红；加 `resolved-critical: C1` → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { activeReviewScope, coverageIssues, coverageTableOf, severityIssues } from '../../../checks/lib/gates/review-contract.ts'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'review-contract-'))
  mkdirSync(join(dir, 'evidence'), { recursive: true })
  writeFileSync(join(dir, 'topics.md'), '# Topics\n\n## T1: x\n\n- scope_role: primary\n- lenses: [official, academic]\n')
  writeFileSync(join(dir, 'evidence/ev-a.md'), '---\nsource_url: https://example.com/a\nretrieved_at: 2026-11-18\nquality: A\nfound_by: scout\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n')
  writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | 1 卡（A1/B0） evidence/ev-a.md | —（gap: 无社区源） |\n\n## readiness\n\nPASS\n')
  return dir
}

test('合法覆盖表：每 topic 行 + evidence 引用匹配 lens + — 有 gap 解释（BUG-254）', () => {
  const dir = fixture()
  try { assert.deepEqual(coverageIssues(dir), []) } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-01：BUG-494——真实 run 把「本 topic 未选该 lens」写成内联格 `n/a：<理由>`
// （带理由、非静默），旧判据只认「空格 + 行内注」，合规形态被误判「无法核」。红配方：删掉
// /^(?:n\/a|不适用)/ 放行分支 → 本例红。
test('BUG-494：内联「n/a：理由」格是合法无卡形态 → 不判无法核', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | n/a：T1 lenses=[official]，已覆盖 | n/a：本 run 未选 academic |\n\n## readiness\n\nPASS\n')
    const issues = coverageIssues(dir)
    assert.deepEqual(issues.filter(i => i.includes('无法核')), [], JSON.stringify(issues))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('缺表 / 假引用 / lens 不匹配 / 空—格无解释 → 红（BUG-254）', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## readiness\n\nPASS\n')
    assert.ok(coverageIssues(dir).some(i => i.includes('缺 topic × lens 覆盖表')))

    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | evidence/missing.md | —（gap: x） |\n')
    assert.ok(coverageIssues(dir).some(i => i.includes('不存在')))

    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | evidence/ev-a.md | — |\n')
    assert.ok(coverageIssues(dir).some(i => i.includes('没有 gap/n-a')))

    writeFileSync(join(dir, 'evidence/ev-a.md'), '---\nsource_url: https://example.com/a\nretrieved_at: 2026-11-18\nquality: A\nfound_by: scout\nsupports: T1\nlens: academic\nsource_tier: primary\npublisher: example.com\n---\n')
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | evidence/ev-a.md | —（gap: x） |\n')
    assert.ok(coverageIssues(dir).some(i => i.includes('与该列')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('readiness PASS 且有未解释 C1 → 红；resolved-critical 或 readiness FAIL 放行（BUG-257）', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 2. CRITICAL\n\n- **C1（x）** — 说明\n\n## readiness\n\nPASS\n')
    const red = severityIssues(dir, { readinessPass: true })
    assert.equal(red.length, 1)
    assert.ok(red[0] !== undefined)
    assert.match(red[0], /C1/)
    assert.deepEqual(severityIssues(dir, { readinessPass: false }), [], 'readiness 非 PASS 时不交叉（本来就未交付）')
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 2. CRITICAL\n\n- **C1（x）** — 说明\n\nresolved-critical: C1\n\n## readiness\n\nPASS\n')
    assert.deepEqual(severityIssues(dir, { readinessPass: true }), [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-288：格内声明卡数与盘上 evidence 数不一致 → 红；无计数/引用 → 红', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | 2 卡（A2/B0） evidence/ev-a.md | —（gap: x） |\n')
    assert.ok(coverageIssues(dir).some(i => i.includes('声明 2 卡') && i.includes('实际 1 卡')))
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | 有卡 | —（gap: x） |\n')
    assert.ok(coverageIssues(dir).some(i => i.includes('既无「N 卡」计数也无 evidence 引用')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-311：格内 A/B 分档与盘上 quality 不符 → 红', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | 1 卡（A0/B1） evidence/ev-a.md | —（gap: x） |\n')
    assert.ok(coverageIssues(dir).some(i => i.includes('声明 A0/B1') && i.includes('实际 A1/B0')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-28：BUG-464——覆盖表首列带标题文本 `| T1 产品与变化 |`、MAJOR 节内 `- C4`、历史轮
// CRITICAL 及 `**resolved-critical: all（...）**` 在旧解析下全部误红。
// 红配方：把 cells[0] 匹配退回 `=== id`、severityIssues 退回全文扫 `- C#`、或去掉加粗/括注剥离 → 对应断言红。
test('BUG-464：覆盖表首列带标题 + 多轮终局块作用域 + MAJOR 下 C# 不误判 + 加粗/括注 resolved-critical', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), [
      '# Review — demo',
      '',
      '# 第 2 轮终局块（复审 round 2 · 当前生效）',
      '',
      '## CRITICAL',
      '',
      '**第 2 轮新开：0 条。** `resolved-critical: all`（第 1 轮 C1 已闭合）。',
      '',
      '## MAJOR',
      '',
      '- **N1**：claims.json 差异：',
      '  - C4 文本未同步',
      '  - C8 文本未同步',
      '',
      '## 覆盖表（topic × lens，第 2 轮）',
      '',
      '| topic | official | academic |',
      '|---|---|---|',
      '| **T1 产品与变化** | 1 卡（A1/B0） evidence/ev-a.md | — n/a：非本 topic lens |',
      '',
      '## readiness（终局）: PASS',
      '',
      '**resolved-critical: all（第 1 轮 C1；本轮无新开 CRITICAL）**',
      '',
      '# 第 1 轮终局块（历史，原样保留；当前不生效）',
      '',
      '### CRITICAL',
      '',
      '- **C1（已闭合）** 历史问题',
      '',
      '### 覆盖表（topic × lens）',
      '',
      '| topic | official | academic |',
      '|---|---|---|',
      '| T1 | 99 卡 | — |',
      '',
    ].join('\n'))
    assert.deepEqual(coverageIssues(dir), [], '首列带标题应命中 T1，且应读第 2 轮终局覆盖表而非历史轮')
    assert.deepEqual(severityIssues(dir, { readinessPass: true }), [], 'MAJOR 下的 - C4 与历史轮 C1 不得误红')

    // 邻接变体：当前终局块 CRITICAL 节有 - C1，靠 **resolved-critical: all（说明）** 合法豁免
    writeFileSync(join(dir, 'review.md'), [
      '# Review',
      '',
      '## CRITICAL',
      '',
      '- **C1（已闭合）** 说明',
      '',
      '**resolved-critical: all（第 1 轮闭合）**',
      '',
      '## readiness: PASS',
    ].join('\n'))
    assert.deepEqual(severityIssues(dir, { readinessPass: true }), [], '加粗+括注 resolved-critical: all 必须生效')

    // 负控：当前终局块 CRITICAL 节有未解释的 - C1 且 readiness=PASS → 仍稳定判 RED
    writeFileSync(join(dir, 'review.md'), [
      '# Review',
      '',
      '# 第 2 轮终局块',
      '',
      '## CRITICAL',
      '',
      '- **C1** 未解决的高危缺陷',
      '',
      '## readiness（终局）: PASS',
      '',
      '# 第 1 轮终局块（历史）',
      '',
      'resolved-critical: all',
    ].join('\n'))
    const red = severityIssues(dir, { readinessPass: true })
    assert.equal(red.length, 1, '第 2 轮未解释 C1 不得被历史轮 resolved-critical: all 放行')
    assert.ok(red[0] !== undefined)
    assert.match(red[0], /C1/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-28：BUG-487——跨 topic 对账卡（supports: T1, T2）被 review-contract 强行复计进
// T1/T2 每行，与 critic 表下注脚单列记法冲突；未写注脚静默漏卡仍须红。
// 红配方：去掉 coverageIssues 对已注脚声明跨行卡的 exclusiveCounts 校验分支 → 正例红。
test('BUG-487：跨 topic 对账卡表下注脚显式说明「跨行/不落格」时按单行卡数通过；静默漏卡无注脚仍判 RED', () => {
  const dir = fixture()
  try {
    writeFileSync(
      join(dir, 'topics.md'),
      '# Topics\n\n## T1: a\n\n- scope_role: primary\n- lenses: [official]\n\n## T2: b\n\n- scope_role: primary\n- lenses: [official]\n',
    )
    writeFileSync(
      join(dir, 'evidence/ev-b.md'),
      '---\nsource_url: https://example.com/b\nretrieved_at: 2026-11-28\nquality: A\nfound_by: analyst\nsupports: T2\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n',
    )
    writeFileSync(
      join(dir, 'evidence/xcheck-01.md'),
      '---\nsource_url: https://example.com/x\nretrieved_at: 2026-11-28\nquality: B\nfound_by: analyst\nsupports: T1, T2\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n',
    )
    // 正例1：注脚显式说明 xcheck-01 跨行不落格，表内只计单 topic 卡 → PASS
    writeFileSync(join(dir, 'review.md'), [
      '# Review',
      '',
      '## 覆盖表（topic × lens）',
      '',
      '| topic | official |',
      '|---|---|',
      '| T1 | 1 卡（A1/B0） evidence/ev-a.md |',
      '| T2 | 1 卡（A1/B0） evidence/ev-b.md |',
      '',
      '- **脚注**：`xcheck-01`（lens=official，supports T1–T2，quality B）跨行不落格。',
    ].join('\n'))
    assert.deepEqual(coverageIssues(dir), [], '跨行卡已在脚注显式说明不落格时不得误红')

    // 正例2：把 xcheck-01 复计进两行 → 同样 PASS
    writeFileSync(join(dir, 'review.md'), [
      '# Review',
      '',
      '## 覆盖表（topic × lens）',
      '',
      '| topic | official |',
      '|---|---|',
      '| T1 | 2 卡（A1/B1） evidence/ev-a.md |',
      '| T2 | 2 卡（A1/B1） evidence/ev-b.md |',
    ].join('\n'))
    assert.deepEqual(coverageIssues(dir), [], '跨行卡复计进各行同样合法')

    // 负控：未在脚注提及 xcheck-01 却少算 1 卡 → 仍必须 RED
    writeFileSync(join(dir, 'review.md'), [
      '# Review',
      '',
      '## 覆盖表（topic × lens）',
      '',
      '| topic | official |',
      '|---|---|',
      '| T1 | 1 卡（A1/B0） evidence/ev-a.md |',
      '| T2 | 1 卡（A1/B0） evidence/ev-b.md |',
    ].join('\n'))
    assert.ok(coverageIssues(dir).some(i => i.includes('声明 1 卡') && i.includes('实际 2 卡')), '静默漏掉跨行卡无脚注必须仍判 RED')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('EXP-041/045/073 coverageIssues：漏必需 lens 列必红，HTML 注释/围栏/转义管道/装饰列头正确解析，且接受内联 gap：<reason>', () => {
  const dir = fixture()
  try {
    // EXP-041: topics 声明 [official, academic]，覆盖表只画 official（漏 academic 列）→ 必红
    writeFileSync(join(dir, 'review.md'), [
      '# Review', '',
      '## 覆盖表（topic × lens）', '',
      '| topic | official |',
      '|---|---|',
      '| T1 | 1 卡（A1/B0） evidence/ev-a.md |',
    ].join('\n'))
    assert.ok(coverageIssues(dir).some(i => i.includes('academic')), '漏画必需 lens 列必须判 RED')

    // EXP-045 + EXP-073: 注释/围栏里的假覆盖表不得干扰，真表支持装饰列头 `**official**`、`\|` 与内联 `gap：缺乏公开数据`
    writeFileSync(join(dir, 'review.md'), [
      '# Review', '',
      '## 覆盖表（topic × lens）', '',
      '<!-- | topic | official |\n|---|---|\n| T1 | bad | -->',
      '```md',
      '| topic | official |',
      '|---|---|',
      '| T1 | 0 卡 |',
      '```',
      '',
      '| topic | `official` | **academic** |',
      '|---|---|---|',
      '| T1 | 1 卡（A1/B0） evidence/ev-a.md \\| 主卡 | gap：缺乏学术一手样本 |',
    ].join('\n'))
    assert.deepEqual(coverageIssues(dir), [], '修饰列头/注释围栏跳过/\\| 与内联 gap：reason 均应合法通过')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-05：BUG-639——coverageIssues 对整行 row.join(' ') 做 /gap|n\/a|不适用/i，
// 导致议题标题含 gap 或同行的另一列含 gap 时直接放行未解释的空/— lens 格。
// 红配方：把单元格检测改回 row.join(' ') → 两例假绿。
test('BUG-639 coverageIssues：仅当前单元格本身的 gap/n-a 说明有效，议题名或邻列含 gap 不得豁免空/—格', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'topics.md'), '# Topics\n\n## T1：能力覆盖\n\n- scope_role: primary\n- lenses: [official, academic]\n')
    writeFileSync(join(dir, 'review.md'), [
      '# Review',
      '',
      '## 覆盖表',
      '',
      '| topic | official | academic |',
      '|---|---|---|',
      '| T1 (gap analysis) | 1 卡（A1/B0） evidence/ev-a.md | — |',
    ].join('\n'))
    assert.ok(
      coverageIssues(dir).some(i => i.includes('没有 gap/n-a')),
      '第 0 列议题标题含 gap 不得豁免 academic 的 — 空格',
    )

    writeFileSync(join(dir, 'review.md'), [
      '# Review',
      '',
      '## 覆盖表',
      '',
      '| topic | official | academic |',
      '|---|---|---|',
      '| T1 | gap: no docs |  |',
    ].join('\n'))
    assert.ok(
      coverageIssues(dir).some(i => i.includes('没有 gap/n-a')),
      '邻列 official 写 gap: no docs 不得豁免 academic 的空白格',
    )
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-20：BUG-873——修复前 resolved-critical 的拆词把散文中的 all 当集合豁免：
// `resolved-critical: none resolved at all` 返回 []（CRITICAL 全部洗白）；修复后 all 必须整个值就是 all。
test('BUG-873 resolved-critical：all 必须是整值；散文 token all 不豁免 CRITICAL', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## CRITICAL\n\n- **C1** 未闭合\n\nresolved-critical: none resolved at all\n\n## readiness\n\nPASS\n')
    const red = severityIssues(dir, { readinessPass: true })
    assert.equal(red.length, 1, 'none resolved at all 不得豁免 C1')
    assert.match(String(red[0]), /C1/)
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## CRITICAL\n\n- **C1** 未闭合\n\nresolved-critical: all（第 1 轮闭合）\n\n## readiness\n\nPASS\n')
    assert.deepEqual(severityIssues(dir, { readinessPass: true }), [], '整值 all（带括注）负控仍豁免')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-21：BUG-916——review coverage 统计直接 bump 每张 isEvidenceCardName 卡，
// 没走 evidence-matrix 的 isGapCardText 过滤：盘面只有一张 gap 卡，覆盖门却接受「1 卡」。
// 红配方：从 coverage 计数循环删掉 isGapCardText(raw) 跳过分支。
test('BUG-916：gap 卡不得计入 review 覆盖卡数（只有 gap 卡 + 声明 1 卡 → 红；真有效卡 1 张仍通过）', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'evidence/ev-a.md'), [
      '---',
      'source_url: https://example.com/gap',
      'retrieved_at: 2026-12-01',
      'quality: D',
      'found_by: analyst-1',
      'supports: T1',
      'lens: official',
      'source_tier: primary',
      'publisher: example.com',
      '---',
      '',
      '# 缺口卡',
      '',
      '本卡不承载任何结论——缺口记录。',
      '',
    ].join('\n'))
    // 声明与 gap 卡自身 quality D 的 A0/B0 对齐：修复前 total=1 全部对上 → coverageIssues 空（假绿）。
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | 1 卡（A0/B0） evidence/ev-a.md | —（gap: 无社区源） |\n\n## readiness\n\nPASS\n')
    const issues = coverageIssues(dir)
    assert.ok(issues.some(i => i.includes('声明 1 卡') && i.includes('实际 0 卡')),
      `gap 卡不得充当有效证据：${JSON.stringify(issues)}`)

    // 负控：同一张盘面换成真有效卡 → 覆盖仍通过（声明与 A 级计数同步改成 A1/B0）。
    writeFileSync(join(dir, 'evidence/ev-a.md'), '---\nsource_url: https://example.com/a\nretrieved_at: 2026-11-18\nquality: A\nfound_by: scout\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n')
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | 1 卡（A1/B0） evidence/ev-a.md | —（gap: 无社区源） |\n\n## readiness\n\nPASS\n')
    assert.deepEqual(coverageIssues(dir), [], '真有效卡 1 张的负控必须仍通过')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-22：BUG-1064 — review-contract 用 ASCII 小写正则跳过 Unicode/大写 .MD 证据引用。
test('BUG-1064 review-contract：识别并校验中文与大写 .MD 证据卡引用', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 覆盖表（topic × lens）\n\n| topic | official | academic |\n|---|---|---|\n| T1 | 1 卡 evidence/缺失证据.md | 1 卡 evidence/MISSING.MD |\n\n## readiness\n\nPASS\n')
    const issues = coverageIssues(dir)
    assert.ok(issues.some(i => i.includes('evidence/缺失证据.md') && i.includes('不存在')), `BUG-1064：必须校验中文卡名（${JSON.stringify(issues)}）`)
    assert.ok(issues.some(i => i.includes('evidence/MISSING.MD') && i.includes('不存在')), `BUG-1064：必须校验大写 .MD 卡名（${JSON.stringify(issues)}）`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-22：BUG-1065 — 散文 "- 尚未 resolved-critical: all（待修）" 清零全部 CRITICAL，
// 且非规范轮次标题遮蔽旧 CRITICAL。
test('BUG-1065 review-contract：散文否定 resolved-critical 不豁免 CRITICAL；非规范轮次标题不遮蔽未决 CRITICAL', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), [
      '# 第 2 轮审查',
      '',
      '## CRITICAL',
      '- **C1**: unsupported claim',
      '- 尚未 resolved-critical: all（待修）',
      '',
      '## 第 5 轮对比摘要',
      '无新问题。',
      '',
    ].join('\n'))
    const issues = severityIssues(dir, { readinessPass: true })
    assert.ok(issues.length > 0, `BUG-1065：散文否定与对比摘要标题不得清空 C1（实得 ${JSON.stringify(issues)}）`)
    assert.ok(issues[0]?.includes('C1'))

    // 正控：行首锚定的 resolved-critical: C1 仍正常豁免
    writeFileSync(join(dir, 'review.md'), [
      '# 第 2 轮审查',
      '',
      '## CRITICAL',
      '- **C1**: unsupported claim',
      '- resolved-critical: C1',
      '',
    ].join('\n'))
    assert.deepEqual(severityIssues(dir, { readinessPass: true }), [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-23：BUG-1113 — 最新轮缺覆盖表时不得静默回退 r1 旧表。
test('BUG-1113 coverageTableOf：最新轮无覆盖表时不得回退 r1 旧表', () => {
  const multiRound = [
    '# 第 1 轮审查',
    '| topic | official |',
    '|---|---|',
    '| T1 | 1 |',
    '',
    '# 第 2 轮审查',
    'readiness: PASS',
    '本轮未重写覆盖表。',
  ].join('\n')
  assert.equal(coverageTableOf(multiRound), null, 'BUG-1113：第 2 轮缺覆盖表时不得回退第 1 轮旧表')
})

// 负例留证 2026-12-23：BUG-1187 / BUG-1209 / BUG-1210 — 多轮标题变体、缺口卡覆盖拒收与部分修复 CRITICAL 拒豁免。
test('BUG-1187: review-contract parses suffixed round headings, rejects gap cards in coverage, and keeps deferral parentheticals in resolved-critical', () => {
  const multiRound = [
    '## 第 1 轮审查', '### 覆盖表', '| topic | official |', '| --- | --- |', '| T1 | 1 卡 |', '',
    '## 第 2 轮审查 — 终局', '### 覆盖表', '| topic | official |', '| --- | --- |', '| T1 | 2 卡 |',
  ].join('\n')
  assert.equal(coverageTableOf(multiRound)?.[1]?.[1], '2 卡')

  const dir = fixture()
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'topics.md'), '## T1：主题\n- lenses: [official]\n- must_answer:\n  - q1\n  - q2\n')
    writeFileSync(join(dir, 'evidence', 'e1.md'), '---\nlens: official\nsupports: T1\nquality: D\n---\n# 缺口卡\n本卡不承载任何结论\n')
    writeFileSync(join(dir, 'review.md'), [
      '## 覆盖表', '| topic | official |', '| --- | --- |', '| T1 | evidence/e1.md |', '',
      '## CRITICAL', '- C1: 缺一手证据', '', 'resolved-critical: C1（待下轮修复）',
    ].join('\n'))
    assert.ok(coverageIssues(dir).length > 0)
    assert.ok(severityIssues(dir, { readinessPass: true }).length > 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('BUG-1209: round-heading variants select the current-round coverage table', () => {
  for (const heading of ['## 第 2 轮（复审）', '## 第 2 轮：终局', '## 第 2 轮 终局审查']) {
    const text = `## 第 1 轮审查\n| topic | official |\n|---|---|\n| T1 | 1 卡 |\n\n${heading}\n| topic | official |\n|---|---|\n| T1 | — |\n`
    assert.equal(activeReviewScope(text).includes('1 卡'), false, heading)
    assert.deepEqual(coverageTableOf(text)?.at(-1), ['T1', '—'], heading)
  }
})

test('BUG-1210: partially-fixed critical waivers still leave unresolved CRITICAL red', () => {
  const dir = fixture()
  try {
    writeFileSync(join(dir, 'review.md'), '## CRITICAL\n- C1: bad\n\n## 终局\n- resolved-critical: all（部分已修）\n')
    assert.ok(severityIssues(dir, { readinessPass: true }).length > 0)
    writeFileSync(join(dir, 'review.md'), '## CRITICAL\n- C1: bad\n\n## 终局\n- resolved-critical: C1（部分修复）\n')
    assert.ok(severityIssues(dir, { readinessPass: true }).length > 0)
    writeFileSync(join(dir, 'review.md'), '## CRITICAL\n- C1: bad\n\n## 终局\n- resolved-critical: C1\n')
    assert.deepEqual(severityIssues(dir, { readinessPass: true }), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
