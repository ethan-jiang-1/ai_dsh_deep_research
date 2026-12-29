// node-gate-reader 回归 — 门C（读者版合同）的判据与反证（keyless）。
// 反证口径：缺 reader / 错版本 / 缺节 / 超长 / 来源路径都必红；quick_factual、旧场、
// 未到交付段显式 N/A；pre-contract 不追溯；数字子集只 WARN 不红。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { READER_CHAR_CAP, readerGate } from '../../../checks/lib/gates/node-gate-reader-gate.ts'

const makeBundle = ({ contract = '2026-10-23', type = 'exploratory_map', versions = [1] }: { contract?: string; type?: string; versions?: number[] } = {}): string => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'node-gate-reader-'))
  onTestFinished(() => {
    if (dirname(dir) !== base || !basename(dir).startsWith('node-gate-reader-')) throw new Error(`refusing cleanup: ${dir}`)
    rmSync(dir, { recursive: true, force: true })
  })
  mkdirSync(join(dir, 'final'), { recursive: true })
  writeFileSync(join(dir, 'run.md'), `# Run\n- contract: ${contract}\n- phase: delivery\n- next: none\n`)
  writeFileSync(join(dir, 'question.md'), `# Q\n- 研究类型: ${type}\n- contract: ${contract}\n`)
  writeFileSync(join(dir, 'final.md'), '# Final current\n')
  for (const v of versions) {
    writeFileSync(join(dir, 'final', `v${v}.md`), `# Canonical v${v}\n\n8 分；4 个月；2026-10-22。\n`)
  }
  return dir
}

const validReader = (version = 1, extra = '') => `# 读者版 — 测试

> 读者版 · 对应 canonical: final/v${version}.md · 以 canonical 为准。

## 结论

8 分，4 个月。

## 为什么

同一把尺子。

## 这对你意味着什么

按场景选。

## 什么会改变这个结论

阈值变化。

## 目前不能判断

有些项取不到。

## 依据与延伸

见 canonical。
${extra}`

const writeReader = (dir: string, text: string, version = 1) =>{  writeFileSync(join(dir, 'final', `readable-v${version}.md`), text) }

test('门C 合规：同版 + 六节 + canonical 指针 + 长度内 → PASS', () => {
  const dir = makeBundle()
  writeReader(dir, validReader(1))
  const r = readerGate(dir)
  assert.equal(r.status, 'PASS', r.detail)
  assert.match(r.detail, /readable-v1\.md/)
})

test('门C 反证：缺同版 reader → RED（并点名修正路径）', () => {
  const dir = makeBundle()
  const r = readerGate(dir)
  assert.equal(r.status, 'RED')
  assert.match(r.detail, /readable-v1\.md 缺席/)
})

test('门C 反证：reader 指向旧版本 / 最新 vN 无同版 → RED', () => {
  const dir = makeBundle({ versions: [1, 2] })
  writeReader(dir, validReader(1), 1)
  const r = readerGate(dir)
  assert.equal(r.status, 'RED')
  assert.match(r.detail, /readable-v2\.md 缺席/)
})

test('门C 反证：canonical 版本与最高 vN 不符 → RED', () => {
  const dir = makeBundle()
  writeReader(dir, validReader(2))
  const r = readerGate(dir)
  assert.equal(r.status, 'RED')
  assert.match(r.detail, /对应 canonical: final\/v1\.md/)
})

test('门C：自定义中文标题与英文读者版合规（软模板 + 双语指针 + 语言区分长度上限）→ PASS；英文超长与空正文 → RED', () => {
  const dir = makeBundle()
  // 自定义中文 H2 标题（不含硬锁六节）
  const customZh = `# 读者版 — 自定义结构

> 读者版 · 对应 canonical: final/v1.md · 以 canonical 为准。

## 先给结论

8 分，4 个月。

## 关键风险

无额外风险。
`
  writeReader(dir, customZh)
  assert.equal(readerGate(dir).status, 'PASS', readerGate(dir).detail)

  // 英文报告 > 4500 非空白字符（约 1,000+ 词）在非 CJK 12,000 上限内必须 PASS
  const enParagraph = 'Evidence supports eight points over four months with bounded assumptions. '.repeat(90)
  const enReader = `# Executive Brief

> Canonical: final/v1.md — canonical prevails in case of any discrepancy.

## Executive Summary

${enParagraph}
`
  writeReader(dir, enReader)
  assert.ok(enReader.replace(/\s/g, '').length > READER_CHAR_CAP, 'English brief test must exceed old 4,500 char cap')
  assert.equal(readerGate(dir).status, 'PASS', readerGate(dir).detail)

  // 负控：英文超 12,000 非空白字符 → RED
  const enTooLong = `# Executive Brief\n\n> Canonical: final/v1.md — canonical prevails.\n\n## Summary\n\n${'word'.repeat(3200)}\n`
  writeReader(dir, enTooLong)
  assert.equal(readerGate(dir).status, 'RED')
  assert.match(readerGate(dir).detail, /超长/)

  // 负控：首段之外无实质正文 → RED
  writeReader(dir, '# 读者版\n\n> 读者版 · 对应 canonical: final/v1.md · 以 canonical 为准。\n')
  assert.equal(readerGate(dir).status, 'RED')
  assert.match(readerGate(dir).detail, /实质正文/)
})

test('BUG-468 双语强化：自定义中文标题与英文 ASCII 引号/绝对词复发 → RED；否定语境 → PASS', () => {
  const dir = makeBundle()
  // 1) 自定义中文标题 ## 先给结论 下复发「唯一」
  writeFileSync(join(dir, 'final', 'v1.md'), '# Canonical v1\n\n## 决策摘要\n\n昇腾是出货规模最大的一家。\n')
  writeFileSync(join(dir, 'review.md'), '# 第 1 轮\n\n### CRITICAL\n\n- **C1（已闭合）** 原句「昇腾是唯一能规模交付的全国产选项」已删。\n')
  writeReader(dir, '# 读者版\n\n> 读者版 · 对应 canonical: final/v1.md · 以 canonical 为准。\n\n## 先给结论\n\n昇腾是唯一已经形成规模交付的选项。\n')
  const zhRed = readerGate(dir)
  assert.equal(zhRed.status, 'RED', zhRed.detail)
  assert.match(zhRed.detail, /唯一/)

  // 2) 英文 report 复发 ASCII "..." 原句或英文绝对词 "only"
  writeFileSync(join(dir, 'final', 'v1.md'), '# Canonical v1\n\n## Summary\n\nVendor A leads shipments in the domestic tier.\n')
  writeFileSync(join(dir, 'review.md'), '# Round 1\n\n### CRITICAL\n\n- **C1 (resolved)** Removed unsupported claim "Vendor A is the only viable domestic option".\n')
  writeReader(dir, '# Brief\n\n> Canonical: final/v1.md — canonical prevails.\n\n## Executive Summary\n\nVendor A is the only viable choice for teams.\n')
  const enRed = readerGate(dir)
  assert.equal(enRed.status, 'RED', enRed.detail)
  assert.match(enRed.detail, /only/i)

  // 负控：英文否定语境 "not the only" → PASS
  writeReader(dir, '# Brief\n\n> Canonical: final/v1.md — canonical prevails.\n\n## Executive Summary\n\nVendor A leads shipments, though it is not the only viable choice.\n')
  assert.equal(readerGate(dir).status, 'PASS', readerGate(dir).detail)
})

test('门C 反证：超长（字符 / 行）→ RED', () => {
  const dir = makeBundle()
  writeReader(dir, validReader(1, `\n${'长'.repeat(READER_CHAR_CAP + 10)}\n`))
  const r = readerGate(dir)
  assert.equal(r.status, 'RED')
  assert.match(r.detail, /超长/)
})

test('门C 反证：行内 [来源:] / evidence/ / drt_ 路径 → RED', () => {
  for (const [label, extra] of [
    ['[来源:]', '\n[来源: evidence/e1.md]\n'],
    ['evidence/', '\n见 evidence/e1.md\n'],
    ['drt_', '\n见 drt_x/final.md\n'],
  ]) {
    const dir = makeBundle()
    writeReader(dir, validReader(1, extra))
    const r = readerGate(dir)
    assert.equal(r.status, 'RED', label)
    assert.match(r.detail, new RegExp(label === '[来源:]' ? '含行内 \\[来源:\\]' : label === 'evidence/' ? '含 evidence/ 路径' : '含 drt_ bundle 路径'), label)
  }
})

test('门C：quick_factual / 旧场 / 未到交付段 → N/A（显式，不静默）', () => {
  const quick = makeBundle({ type: 'quick_factual' })
  assert.equal(readerGate(quick).status, 'N/A')
  assert.match(readerGate(quick).detail, /quick_factual/)

  const old = makeBundle()
  rmSync(join(old, 'run.md'))
  assert.equal(readerGate(old).status, 'N/A')
  assert.match(readerGate(old).detail, /旧契约/)

  const early = makeBundle({ versions: [] })
  assert.equal(readerGate(early).status, 'N/A')
  assert.match(readerGate(early).detail, /final\/vN 不在场/)
})

test('门C：契约日前的交付 → PRE-CONTRACT（如实报告不计红）', () => {
  const dir = makeBundle({ contract: '2026-10-22' })
  const r = readerGate(dir)
  assert.equal(r.status, 'PRE-CONTRACT')
  assert.match(r.detail, /契约日 2026-10-23/)
})

test('门C：读者版量化数字超集硬红（D3a）；日期/版本/序号/T#/§ 与等价写法不误红', () => {
  const dir = makeBundle()
  writeReader(dir, validReader(1, '\n99 分是读者版新写的数字。\n'))
  const bad = readerGate(dir)
  assert.equal(bad.status, 'RED', `读者版编造 canonical 不存在的 99 必须硬红：${bad.detail}`)
  assert.match(bad.detail, /canonical 未出现的量化数字：99/)

  // 负控：日期、版本号（含中文括号内）、序号、T#/§/16:9 及 canonical 已有数字（含 1,200 ↔ 1200 等价格式）不得误红
  writeFileSync(join(dir, 'final', 'v1.md'), '# Canonical v1\n\n口径：8 分，4 个月，成本 1200 美元，占比 12.50%。\n')
  writeReader(dir, validReader(1, '\n2026-12-29 2026年12月29日 2026 年 2026 Q4（v2.1）第 2 版 §10.2 T1 r1 16:9：1,200 美元、12.5%（见上文 1. 条目）。\n'))
  const ok = readerGate(dir)
  assert.equal(ok.status, 'PASS', `合法等价写法与非量化标记不得误红：${ok.detail}`)

  // 审查补强负控：链接锚文本、1900–2099 伪造金额与围栏代码块内新增数字均必须硬红
  writeReader(dir, validReader(1, '\n详见 [降本 99%](v1.md)。\n'))
  assert.equal(readerGate(dir).status, 'RED', '链接锚文本里的未证实数字 99 必须被门 C 拦截')
  writeReader(dir, validReader(1, '\n成本约 $1999。\n'))
  assert.equal(readerGate(dir).status, 'RED', '独立伪造金额 $1999 不得按年份豁免')
  writeReader(dir, validReader(1, '\n```text\n隐藏指标：999\n```\n'))
  assert.equal(readerGate(dir).status, 'RED', '围栏代码块内未证实数字 999 必须被门 C 拦截')
})

test('门C 反证：reader 的相对链接按 final/ 解析；错写成 final.md / final/v1.md → RED', () => {
  const dir = makeBundle()
  writeReader(dir, validReader(1, '\n## 依据与延伸\n\n[v1](v1.md) [final](../final.md)\n'))
  assert.equal(readerGate(dir).status, 'PASS', readerGate(dir).detail)

  writeReader(dir, validReader(1, '\n## 依据与延伸\n\n[final](final.md) [wrong](final/v1.md)\n'))
  const r = readerGate(dir)
  assert.equal(r.status, 'RED')
  assert.match(r.detail, /链接不可解析/)
})

// 负例留证 2026-11-28：BUG-468——reader-final 位于 critic PASS 之后且门C 不核查 review.md 已闭合
// CRITICAL 的驳回表述/限定突破词，导致已被驳回的「唯一…」全称断言在读者版首句死灰复燃。
// 红配方：删去 readerGate 的 CRITICAL 驳回词/原句回查 → 前两例复发用例变 PASS。
test('BUG-468 门C：读者版复现 review.md CRITICAL 已驳回且 canonical 已删去的全称断言/原句 → RED；收口合规或否定语境 → PASS', () => {
  const dir = makeBundle()
  writeFileSync(join(dir, 'final', 'v1.md'), [
    '# Canonical v1',
    '',
    '## 决策摘要',
    '',
    '一句话：昇腾是国产阵营里出货规模最大的一家（28% 份额）。',
  ].join('\n'))
  writeFileSync(join(dir, 'review.md'), [
    '# 第 2 轮终局块',
    '',
    '## readiness（终局）: PASS',
    '',
    '# 第 1 轮终局块（历史）',
    '',
    '### CRITICAL',
    '',
    '- **C1（已闭合）** 首屏原为无来源链全称断言「昇腾是唯一能规模交付的全国产 AI 算力选项」，现已改写为出货规模最大。',
  ].join('\n'))

  // 报告例：读者版在 ## 结论 重新塞入被 C1 驳回的「唯一」全称断言 → RED
  const relapsed = validReader(1).replace(
    '8 分，4 个月。',
    '昇腾是国产阵营里唯一已经形成规模交付的 AI 算力体系。',
  )
  writeReader(dir, relapsed)
  const redQualifier = readerGate(dir)
  assert.equal(redQualifier.status, 'RED', `复现被驳回的「唯一」全称断言必须判 RED：${redQualifier.detail}`)
  assert.match(redQualifier.detail, /唯一/)

  // 邻接变体：读者版逐字复现 CRITICAL 驳回原句 → RED
  const verbatimRelapse = validReader(1).replace(
    '同一把尺子。',
    '昇腾是唯一能规模交付的全国产 AI 算力选项。',
  )
  writeReader(dir, verbatimRelapse)
  const redVerbatim = readerGate(dir)
  assert.equal(redVerbatim.status, 'RED', `逐字复现 CRITICAL 驳回原句必须判 RED：${redVerbatim.detail}`)
  assert.match(redVerbatim.detail, /CRITICAL/)

  // 负控1：读者版与 canonical 同步收口（不含被驳回词）→ PASS
  const aligned = validReader(1).replace(
    '8 分，4 个月。',
    '昇腾是国产阵营里出货规模最大的一家（28% 份额）。',
  )
  writeReader(dir, aligned)
  const passAligned = readerGate(dir)
  assert.equal(passAligned.status, 'PASS', `收口一致的读者版应 PASS：${passAligned.detail}`)

  // 负控2：否定语境「并非唯一」不误判为全称断言复发 → PASS
  const negated = validReader(1).replace(
    '8 分，4 个月。',
    '昇腾是出货规模最大的一家，但并非唯一选择。',
  )
  writeReader(dir, negated)
  const passNegated = readerGate(dir)
  assert.equal(passNegated.status, 'PASS', `显式否定语境「并非唯一」不得误红：${passNegated.detail}`)
})

test('门C（可选简报 brief-vN.json）：合法且 evidenceRef 在盘 → PASS；Schema 非法或断链 → RED', () => {
  const dir = makeBundle()
  writeReader(dir, validReader(1))
  mkdirSync(join(dir, 'evidence'), { recursive: true })
  writeFileSync(join(dir, 'evidence', 'e1.md'), '# e1\n')

  const validBrief = {
    schemaVersion: 1,
    title: '样本简报',
    subtitle: '仅测门C',
    thesis: { headline: '核心判断', verdict: '定性结论', stance: 'mixed' },
    kpis: [{ label: '指标', value: '10%', context: '口径', evidenceRef: 'evidence/e1.md' }],
    tensions: [],
    comparisons: [],
    decisions: [],
    boundaries: { verifiedCount: 1, blindspots: [] },
  }
  writeFileSync(join(dir, 'final', 'brief-v1.json'), JSON.stringify(validBrief))
  assert.equal(readerGate(dir).status, 'PASS')

  // 断链 evidenceRef -> RED
  assert.ok(validBrief.kpis[0] !== undefined)
  validBrief.kpis[0].evidenceRef = 'evidence/missing.md'
  writeFileSync(join(dir, 'final', 'brief-v1.json'), JSON.stringify(validBrief))
  const broken = readerGate(dir)
  assert.equal(broken.status, 'RED')
  assert.match(broken.detail, /证据文件不在盘/)

  // 非法 JSON -> RED
  writeFileSync(join(dir, 'final', 'brief-v1.json'), '{bad json')
  const malformed = readerGate(dir)
  assert.equal(malformed.status, 'RED')
  assert.match(malformed.detail, /Schema 非法/)
})

// 负例留证 2026-12-20：BUG-867——修复前 reader 的 `[...](../../outside)` 链接与 brief evidenceRef
// 直接 join(final/ or bundleDir, txt) 后 existsSync 可解析 bundle 外文件；修复后 resolveContainedPath 逐条 RED。
test('BUG-867 readerGate：链接与 brief 引用不得 ../ 越出 bundle', () => {
  const dir = makeBundle()
  const outside = join(dir, '..', 'outside-867-reader.txt')
  writeFileSync(outside, 'outside')
  try {
    writeReader(dir, validReader(1, '\n[leak](../../outside-867-reader.txt)\n'))
    const link = readerGate(dir)
    assert.equal(link.status, 'RED')
    assert.match(link.detail, /链接不可解析或越出 bundle/)

    writeReader(dir, validReader(1))
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'evidence', 'e1.md'), '# e1\n')
    writeFileSync(join(dir, 'final', 'brief-v1.json'), JSON.stringify({
      schemaVersion: 1, title: '样本', subtitle: '越界测试',
      thesis: { headline: '核心判断', verdict: '定性结论', stance: 'mixed' },
      kpis: [{ label: '指标', value: '1', context: '口径', evidenceRef: '../../outside-867-reader.txt' }],
      tensions: [], comparisons: [], decisions: [], boundaries: { verifiedCount: 1, blindspots: [] },
    }))
    const brief = readerGate(dir)
    assert.equal(brief.status, 'RED')
    assert.match(brief.detail, /证据文件不在盘或越出 bundle/)
  } finally { rmSync(outside, { force: true }) }
})
