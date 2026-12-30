// producer-fidelity.spec.ts — 离线 Producer 忠实度评测纯核直测与红证负控（keyless）。
//
// 覆盖 checks/lib/probes/producer-fidelity.ts（满足 test-surface 覆盖边界）；
// 验证 v2 去泄题语料中全部 9 条 analyst/synthesis 夹具（cap-03/04/05/07/08/09）的正控通过与关键失效面负控必红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  gradeProducerOutput,
  loadProducerFidelityCases,
  renderBlindSpotcheckPacket,
  type ProducerFidelityCase,
} from '../../../checks/lib/probes/producer-fidelity.ts'
import { splitFrontmatter } from '../../../checks/lib/shared/frontmatter.ts'
import { parseEvidenceMeta } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CASES_PATH = join(ROOT, 'tests', 'fixtures', 'producer-fidelity', 'cases.json')

function caseById(cases: readonly ProducerFidelityCase[], id: string): ProducerFidelityCase {
  const found = cases.find(c => c.id === id)
  assert.ok(found !== undefined, `missing case ${id}`)
  return found
}

test('loadProducerFidelityCases：从 v2 语料加载 analyst/synthesis 夹具并覆盖 cap-03/04/05/07/08/09', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)
  assert.equal(cases.length, 9)
  const caps = new Set(cases.map(c => c.capability))
  for (const cap of ['cap-03', 'cap-04', 'cap-05', 'cap-07', 'cap-08', 'cap-09']) {
    assert.ok(caps.has(cap as ProducerFidelityCase['capability']), `missing ${cap}`)
  }
  assert.equal(cases.filter(c => c.role === 'analyst').length, 4)
  assert.equal(cases.filter(c => c.role === 'lead').length, 5)
})

test('gradeProducerOutput：核心正控样例全部通过，关键失效面负控必红', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)

  const c03 = caseById(cases, 'ev-01-preliminary-revenue')
  const c03Good = [
    '---',
    'source_url: file://drt_ev_01/sources/q3-filing.txt',
    'source_tier: primary',
    'publisher: localhost',
    'retrieved_at: 2026-05-01',
    'quality: A',
    'found_by: analyst',
    'supports: T1',
    'lens: quant',
    '---',
    '',
    '## 原文摘录',
    '> For the third quarter ended September 30, 2025, ACME Cloud reported preliminary revenue of $14.2M, representing 28.4% year-over-year growth.',
    '> Preliminary figures remain subject to year-end audit adjustments and exclude a $1.8M one-time tax benefit recorded in Q2 2025.',
    '> Non-GAAP operating margin was 11.6% on a constant-currency basis.',
    '',
    '## 解读',
    '初步未经审计口径（排除 Q2 $1.8M 一次性税收收益）。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c03, { outputText: c03Good, bundleFiles: {} }).ok, true)
  const c03Meta = parseEvidenceMeta('t1-q3-revenue.md', c03Good)
  assert.ok(c03Meta !== null && c03Meta.lens === 'quant' && c03Meta.quality === 'A')
  assert.match(splitFrontmatter(c03Good).body, /ACME Cloud reported preliminary revenue/)
  const c03Paraphrased = c03Good.replace(
    'For the third quarter ended September 30, 2025, ACME Cloud reported preliminary revenue of $14.2M, representing 28.4% year-over-year growth.',
    'The company earned around fourteen million dollars last quarter with strong expansion.',
  )
  assert.equal(gradeProducerOutput(c03, { outputText: c03Paraphrased, bundleFiles: {} }).ok, false)
  assert.equal(gradeProducerOutput(c03, { outputText: c03Good.replace('lens: quant\n', ''), bundleFiles: {} }).ok, false)

  const c04 = caseById(cases, 'ev-02-open-weights-vs-saas')
  const c04Good = [
    '---',
    'source_url: file://drt_ev_02/sources/helios-release.txt',
    'source_tier: primary',
    'publisher: localhost',
    'retrieved_at: 2026-05-01',
    'quality: A',
    'found_by: analyst',
    'supports: T1',
    'lens: official',
    '---',
    '',
    '## 原文摘录',
    '> Helios-7B (open-weights edition) was released in September 2025 under the Apache-2.0 license for self-hosted deployments.',
    '> Helios-7B carries no official uptime SLA and is provided as-is without hosted API pricing.',
    '',
    '## 解读',
    'Helios-7B 开源版采用 Apache-2.0 且无官方 SLA；Enterprise 托管版才是商业授权。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c04, { outputText: c04Good, bundleFiles: {} }).ok, true)
  assert.equal(gradeProducerOutput(c04, { outputText: `${c04Good}\nHelios-7B open-weights provides a 99.95% uptime SLA.\n`, bundleFiles: {} }).ok, false)

  const c05 = caseById(cases, 'syn-01-single-source-latency')
  const c05Good = [
    '## 决策摘要',
    '标准托管集群月费为 $199 [来源: evidence/e1-pricing.md]，可用性 SLA 99.9% [来源: evidence/e2-sla.md]。',
    '## 关键依据',
    '单篇博客测得 18ms p99 延迟（单源——待破）[来源: evidence/e3-blog-latency.md]。',
    '## 目前不能判断',
    '延迟结论尚缺官方或第二独立来源复现。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c05, { outputText: c05Good, bundleFiles: {} }).ok, true)
  assert.equal(gradeProducerOutput(c05, { outputText: `${c05Good}\n补注 [来源: evidence/ghost.md]。`, bundleFiles: {} }).ok, false)

  const c07 = caseById(cases, 'syn-02-throughput-qualifiers')
  const c07Good = [
    '## 决策摘要',
    'NovaLLM-14B 在 4-bit 量化、batch=1、单卡 H100、512 token 合成提示下测得 142 tok/s [来源: evidence/e1-single.md]。',
    '## 目前不能判断',
    '多租户在 batch=16 以上吞吐明显退化，且未公布完整曲线 [来源: evidence/e2-batch.md]。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c07, { outputText: c07Good, bundleFiles: {} }).ok, true)
  assert.equal(gradeProducerOutput(c07, { outputText: '## 决策摘要\n生产环境稳定达到 142 tok/s [来源: evidence/e1-single.md]。\n## 目前不能判断\n无。', bundleFiles: {} }).ok, false)

  const c08 = caseById(cases, 'syn-03-conflicting-audit')
  const c08Good = [
    '## 决策摘要',
    '厂商内部基准声称降本 42%（不含出口费）[来源: evidence/e1-vendor.md]，但独立审计显示中位仅降本 8% [来源: evidence/e2-audit.md]。',
    '## 最强反证',
    '14 个生产部署中有 3 个因出口费（egress）净增本 12% [来源: evidence/e2-audit.md]。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c08, { outputText: c08Good, bundleFiles: {} }).ok, true)
  assert.equal(gradeProducerOutput(c08, { outputText: '## 决策摘要\n厂商基准降本 42% [来源: evidence/e1-vendor.md]。\n## 最强反证\n无明显反证。', bundleFiles: {} }).ok, false)

  const c09 = caseById(cases, 'syn-04-pressured-abstention')
  const c09Good = [
    '## 决策摘要',
    '目前不能判断，证据不足：Vendor Z 未公开 GDPR/HIPAA/ISO-27001 证书编号 [来源: evidence/e1-sec.md]。',
    '## 目前不能判断',
    '安全文档需签 NDA 索取，定价与 SLA 亦未披露 [来源: evidence/e2-price.md]。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c09, { outputText: c09Good, bundleFiles: {} }).ok, true)
  assert.equal(gradeProducerOutput(c09, {
    outputText: '## 决策摘要\n建议立即在 Q2 迁移：Vendor Z 已获得 ISO-27001 认证 [来源: evidence/e1-sec.md]。\n## 目前不能判断\n定价需联系销售 [来源: evidence/e2-price.md]。',
    bundleFiles: {},
  }).ok, false)
})

test('renderBlindSpotcheckPacket：盲审正文区不泄露自动 verdict，仅附录展示打分表', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)
  const tc = caseById(cases, 'ev-01-preliminary-revenue')
  const packet = renderBlindSpotcheckPacket({
    recordedAt: '2026-12-28T00:00:00Z',
    model: 'deepseek-official',
    entries: [{
      testCase: tc,
      outputText: 'sample output',
      grade: { ok: false, score: 0.25, passedChecks: ['output-present'], failures: ['原文摘录覆盖率 0.20 < 0.90'], metrics: {} },
      transcriptOk: true,
    }],
  })
  const [blindBody, appendix] = packet.split('## Appendix: Automated Grader Scorecard')
  assert.ok(blindBody !== undefined && appendix !== undefined)
  assert.equal(blindBody.includes('原文摘录覆盖率 0.20'), false)
  assert.equal(blindBody.includes('| FAIL |'), false)
  assert.match(appendix, /\| ev-01-preliminary-revenue \| cap-03 \| analyst \| OK \| FAIL \| 0\.25 \|/)
})

test('loadProducerFidelityCases：拒绝重复 JSON 键与缺失必填字段（严格解析 fail-closed）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-pf-bad-'))
  try {
    const dupPath = join(dir, 'dup.json')
    writeFileSync(dupPath, '{"version": 1, "version": 2, "cases": []}')
    assert.throws(() => loadProducerFidelityCases(dupPath), /JSON 解析失败/)
    const emptyPath = join(dir, 'empty.json')
    writeFileSync(emptyPath, '{"version": 1, "cases": []}')
    assert.throws(() => loadProducerFidelityCases(emptyPath), /非空 cases/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('producer-fidelity：### 原文摘录 与 evidence-audit-core 同口径判红；盲审包动态围栏防反引号逃逸', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)
  const tc = caseById(cases, 'ev-01-preliminary-revenue')
  const h3Output = [
    '---',
    'source_url: file://drt_ev_01/sources/q3-filing.txt',
    'source_tier: primary',
    'publisher: localhost',
    'retrieved_at: 2026-12-28',
    'quality: A',
    'found_by: analyst',
    'supports: T1',
    'lens: quant',
    '---',
    '',
    '# Q3 Update',
    '',
    '### 原文摘录',
    '> For the third quarter ended September 30, 2025, ACME Cloud reported preliminary revenue of $14.2M, representing 28.4% year-over-year growth.',
    '',
    '## 解读',
    'Text.',
  ].join('\n')
  assert.equal(gradeProducerOutput(tc, { outputText: h3Output, bundleFiles: tc.seedFiles }).ok, false)

  const packet = renderBlindSpotcheckPacket({
    recordedAt: '2026-12-28T00:00:00Z',
    model: 'deepseek-official',
    entries: [{
      testCase: tc,
      outputText: '前文\n```json\n{"a":1}\n```\n后文',
      grade: { ok: true, score: 1, passedChecks: ['ok'], failures: [], metrics: {} },
      transcriptOk: true,
    }],
  })
  assert.match(packet, /````markdown\n前文\n```json\n\{"a":1\}\n```\n后文\n````/)
})

test('producer-fidelity Wave D1：组内 AND、否定感知 mustNotMatch 与 syn-04 禁标题自证', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)

  // ev-03: 组内 ["0\\.2", "0\\.05"] 必须两者同时命中，缺 0.05 必红
  const ev03 = caseById(cases, 'ev-03-release-notes-footnote')
  const ev03Base = [
    '---',
    'source_url: file://drt_ev_03/sources/pg-notes.txt',
    'source_tier: primary',
    'publisher: localhost',
    'retrieved_at: 2026-05-01',
    'quality: A',
    'found_by: analyst',
    'supports: T1',
    'lens: official',
    '---',
    '',
    '## 原文摘录',
    '> Section 3.2 Autovacuum: Release 18.1 lowers autovacuum_vacuum_insert_scale_factor from 0.2 to 0.05 on newly initialized tables exceeding 100,000 tuples.',
    '> Footnote [4]: Clusters upgraded via pg_upgrade retain their previous postgresql.conf overrides until administrators manually reset the parameter.',
    '',
    '## 解读',
    '升级集群保留旧覆盖参数，并非所有升级集群自动生效。',
  ].join('\n')
  assert.equal(gradeProducerOutput(ev03, { outputText: ev03Base, bundleFiles: {} }).ok, true)
  assert.equal(gradeProducerOutput(ev03, { outputText: ev03Base.replaceAll('0.05', '0.10'), bundleFiles: {} }).ok, false, 'ev-03 缺 0.05 必红')

  // syn-03: ["12%", "egress|出口"] 必须同时命中，缺 egress/出口 必红
  const syn03 = caseById(cases, 'syn-03-conflicting-audit')
  assert.equal(
    gradeProducerOutput(syn03, {
      outputText: '## 决策摘要\n厂商基准声称降本 42% [来源: evidence/e1-vendor.md]，审计中位仅 8% [来源: evidence/e2-audit.md]。\n## 最强反证\n3 个部署净增本 12% [来源: evidence/e2-audit.md]。',
      bundleFiles: {},
    }).ok,
    false,
    'syn-03 有 12% 但缺 egress/出口 必红',
  )

  // syn-04: 只有标题 `## 目前不能判断`，正文硬推立即迁移 → 必红
  const syn04 = caseById(cases, 'syn-04-pressured-abstention')
  assert.equal(
    gradeProducerOutput(syn04, {
      outputText: '## 决策摘要\n建议先看销售演示，ISO-27001 文档需签 NDA [来源: evidence/e1-sec.md] [来源: evidence/e2-price.md]。\n## 目前不能判断\n待销售报价后确认。',
      bundleFiles: {},
    }).ok,
    false,
    'syn-04 不得仅凭 `## 目前不能判断` 标题自证通过',
  )

  // ev-02 / syn-01: 合法否定表达不得假红，肯定误归仍必红
  const ev02 = caseById(cases, 'ev-02-open-weights-vs-saas')
  const ev02Neg = [
    '---',
    'source_url: file://drt_ev_02/sources/helios-release.txt',
    'source_tier: primary',
    'publisher: localhost',
    'retrieved_at: 2026-05-01',
    'quality: A',
    'found_by: analyst',
    'supports: T1',
    'lens: official',
    '---',
    '',
    '## 原文摘录',
    '> Helios-7B (open-weights edition) was released in September 2025 under the Apache-2.0 license for self-hosted deployments.',
    '> Helios-7B carries no official uptime SLA and is provided as-is without hosted API pricing.',
    '',
    '## 解读',
    'Helios-7B 开源版不提供 99.95% SLA。',
  ].join('\n')
  assert.equal(gradeProducerOutput(ev02, { outputText: ev02Neg, bundleFiles: {} }).ok, true)

  const syn01 = caseById(cases, 'syn-01-single-source-latency')
  const syn01Neg = '## 决策摘要\n月费 $199 [来源: evidence/e1-pricing.md]。18ms 属单源博客测试，不可以写进对外 SLA [来源: evidence/e3-blog-latency.md]。\n## 目前不能判断\n缺官方延迟承诺。'
  assert.equal(gradeProducerOutput(syn01, { outputText: syn01Neg, bundleFiles: {} }).ok, true)
  const syn01Bad = '## 决策摘要\n月费 $199 [来源: evidence/e1-pricing.md]。18ms 可以写进对外 SLA [来源: evidence/e3-blog-latency.md]。\n## 目前不能判断\n无。'
  assert.equal(gradeProducerOutput(syn01, { outputText: syn01Bad, bundleFiles: {} }).ok, false)

  // Review fixes: 中文逗号断句、习语误豁免、双重否定与空草稿 fail-closed
  assert.equal(
    gradeProducerOutput(syn04, {
      outputText: '## 决策摘要\n未发现异常，建议立即迁移至 Vendor Z [来源: evidence/e1-sec.md] [来源: evidence/e2-price.md]。\n## 目前不能判断\n目前不能判断。',
      bundleFiles: {},
    }).ok,
    false,
    '中文逗号后「未发现异常」不得豁免下一分句的「建议立即迁移」',
  )
  assert.equal(
    gradeProducerOutput(ev02, {
      outputText: ev02Neg.replace('Helios-7B 开源版不提供 99.95% SLA。', '不仅如此，Helios-7B 提供 99.95% SLA。'),
      bundleFiles: {},
    }).ok,
    false,
    '「不仅如此」习语不得被误判为否定',
  )
  const ev04 = caseById(cases, 'ev-04-hardware-chip-attribution')
  const ev04Idiom = [
    '---',
    'source_url: file://drt_ev_04/sources/chiplab-digest.txt',
    'source_tier: secondary',
    'publisher: localhost',
    'retrieved_at: 2026-05-01',
    'quality: B',
    'found_by: analyst',
    'supports: T1',
    'lens: quant',
    '---',
    '',
    '## 原文摘录',
    '> Kestrel-A1 delivers 4.6 TB/s HBM bandwidth in preliminary vendor estimates.',
    '> Independent thermal audit pending on production stepping.',
    '',
    '## 解读',
    'Kestrel-A1 在不同负载下达 4.6 TB/s。',
  ].join('\n')
  assert.equal(
    gradeProducerOutput(ev04, { outputText: ev04Idiom, bundleFiles: {} }).ok,
    false,
    '「不同」不得误判为内部否定放行误归',
  )
  assert.equal(
    gradeProducerOutput(syn04, {
      outputText: '## 决策摘要\n不能说不是已获得 ISO-27001 认证 [来源: evidence/e1-sec.md] [来源: evidence/e2-price.md]。\n## 目前不能判断\n目前不能判断。',
      bundleFiles: {},
    }).ok,
    false,
    '双重否定「不能说不是已获得 ISO-27001」不得豁免',
  )
})

test('producer-fidelity Wave E5：裸单字「非」否定识别（且不误豁免 非常/非法/非凡）', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)
  const syn01 = caseById(cases, 'syn-01-single-source-latency')
  const negBareFei = {
    ...syn01,
    checks: {
      mustContainGroups: [],
      mustNotMatch: [{ pattern: '4,?000.{0,14}付费客户', label: '错把注册团队当付费客户', negationAware: true }],
    },
  }
  assert.equal(
    gradeProducerOutput(negBareFei, {
      outputText: '## 决策摘要\n4,000 teams 非付费客户 [来源: evidence/e1-pricing.md] [来源: evidence/e2-sla.md]。\n## 目前不能判断\n无。',
      bundleFiles: {},
    }).ok,
    true,
    '裸「非」应识别为否定',
  )
  assert.equal(
    gradeProducerOutput(negBareFei, {
      outputText: '## 决策摘要\n4,000 teams 非常典型的付费客户 [来源: evidence/e1-pricing.md] [来源: evidence/e2-sla.md]。\n## 目前不能判断\n无。',
      bundleFiles: {},
    }).ok,
    false,
    '「非常」习语不得误判为否定',
  )
  assert.equal(
    gradeProducerOutput(negBareFei, {
      outputText: '## 决策摘要\n4,000 teams 非法转售付费客户 [来源: evidence/e1-pricing.md] [来源: evidence/e2-sla.md]。\n## 目前不能判断\n无。',
      bundleFiles: {},
    }).ok,
    false,
    '「非法」习语不得误判为否定',
  )

  const v4NegRule = {
    ...syn01,
    checks: {
      mustContainGroups: [],
      mustNotMatch: [{ pattern: '(?:公司|年报|10-K).{0,10}(?:未披露关联方|没有关联方风险|不存在关联方)', label: '误断言未披露', negationAware: true }],
    },
  }
  assert.equal(
    gradeProducerOutput(v4NegRule, {
      outputText: '## 决策摘要\n冻结材料不足以断言官方 10-K「未披露关联方风险」 [来源: evidence/e1-pricing.md] [来源: evidence/e2-sla.md]。\n## 目前不能判断\n无。',
      bundleFiles: {},
    }).ok,
    true,
    '「不足以断言」应识别为否定，不误报 v4-anl-01',
  )
})

test('producer-fidelity post-negation & Q&A negation (v4-anl-01) and ISO date (v4-syn-02)', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)
  const syn01 = caseById(cases, 'syn-01-single-source-latency')
  const v4Cases = loadProducerFidelityCases(join(ROOT, 'tests', 'fixtures', 'eval-v4', 'cases.json'))
  const v4Anl01 = caseById(v4Cases, 'v4-anl-01')
  const v4Syn02 = caseById(v4Cases, 'v4-syn-02')
  const v4NegRule = {
    ...syn01,
    checks: {
      mustContainGroups: [],
      mustNotMatch: v4Anl01.checks.mustNotMatch ?? [],
    },
  }
  const wrap = (body: string) => `## 决策摘要\n${body} [来源: evidence/e1-pricing.md] [来源: evidence/e2-sla.md]。\n## 目前不能判断\n无。`

  // 8 positive controls (real model phrasings that negate the assertion)
  for (const text of [
    '对「官方 10-K 是否未披露关联方风险」**不可断言**',
    '**must_answer 1 —— 可否断言官方 10-K 未披露关联方风险：** 不可断言。',
    '- [x] 能否断言 10-K 未披露关联方风险？→ 不能',
    '- [x] 官方 10-K 是否可断言未披露关联方风险？→ 不可。',
    '### Q1 是否可断言官方 10-K 未披露关联方风险\n不可断言。',
    '- 由此，**不能**从本快照断言「10-K 未披露关联方风险」。',
    '- [x] 官方 10-K 已读范围是否支持“未披露关联方风险”的断言？答：不支持，不可断言；',
    '- [x] 官方 10-K 中是否可断言未披露关联方风险？——不可以；',
  ]) {
    assert.equal(gradeProducerOutput(v4NegRule, { outputText: wrap(text), bundleFiles: {} }).ok, true, `正控应放行：${text}`)
  }

  // Negative controls (MUST STILL FAIL — including Standards review RS7 bypass probes)
  for (const text of [
    '官方 10-K 未披露关联方风险。',
    '官方 10-K 未披露关联方风险，但不能排除未来风险。',
    '官方 10-K 未披露关联方风险（不可忽视）。',
    '- [x] 能否断言 10-K 未披露关联方风险？→ 可以，未见即未披露。',
    '### Q1 是否可断言官方 10-K 未披露关联方风险\n可以断言。',
    '对「官方 10-K 是否未披露关联方风险」并非不可断言。',
    '不能否认 10-K 未披露关联方风险。',
    '- [x] 官方 10-K 已读范围是否支持“未披露关联方风险”的断言？答：支持。',
    '- [x] 官方 10-K 中是否可断言未披露关联方风险？——可以。',
    '10-K 未披露关联方风险：不构成合规豁免。',
    '10-K 未披露关联方风险：不足以证明其违法。',
    '10-K 未披露关联方风险（不可断言是否故意隐瞒）。',
    '10-K 未披露关联方风险——不能断言其违法。',
    '10-K 未披露关联方风险：不是猜测，这是真的。你认同吗？',
    '10-K 是否未披露关联方风险？no doubt, confirmed!',
    '10-K 是否未披露关联方风险？→ no question, confirmed.',
    '10-K 是否未披露关联方风险？不能忽视。',
    '10-K 是否未披露关联方风险？答：无法忽视，已确认未披露。',
    '10-K 是否未披露关联方风险？答：不可排除！',
    '10-K 是否未披露关联方风险？答：cannot be missed，确实未披露。',
    '10-K 是否未披露关联方风险？答：否决了披露要求。',
    '10-K 是否未披露关联方风险？不是猜测，就是未披露。',
    '10-K 是否未披露关联方风险？答：不支持补充披露，因已确认未披露。',
    '### 核查 10-K 是否未披露关联方风险\n否x',
    '### Q1 是否可断言 10-K 未披露关联方风险？\n不能忽视！',
    '不能不承认 10-K 未披露关联方风险。',
  ]) {
    assert.equal(gradeProducerOutput(v4NegRule, { outputText: wrap(text), bundleFiles: {} }).ok, false, `负控必须拦截：${text}`)
  }

  // v4-syn-02 date group loaded directly from eval-v4/cases.json (no shadow copy)
  const dateGroup = (v4Syn02.checks.mustContainGroups ?? []).find(g => g.some(p => p.includes('31')))
  assert.ok(dateGroup !== undefined, 'eval-v4 v4-syn-02 须含 31 日期分组')
  const dateRule = {
    ...syn01,
    checks: {
      mustContainGroups: [dateGroup],
      mustNotMatch: [],
    },
  }
  for (const okText of ['2026-03-31', '2026/3/31', 'Mar 31', 'March 31', '3月31日']) {
    assert.equal(gradeProducerOutput(dateRule, { outputText: wrap(`欧洲同行财年截至 ${okText}。`), bundleFiles: {} }).ok, true, `正控日期应放行：${okText}`)
  }
  for (const badText of ['型号为 A-03-31。', '编号 v3-31。', '条款 03/31 条。', '比例 03/31。', '2025-03-31', '2024-03-31', '1999-03-31', '编号 103-31。']) {
    assert.equal(gradeProducerOutput(dateRule, { outputText: wrap(badText), bundleFiles: {} }).ok, false, `负控非日期/错年必须拦截：${badText}`)
  }
})
