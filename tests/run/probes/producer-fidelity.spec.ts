// producer-fidelity.test.ts — 离线 Producer 忠实度评测纯核直测与红证负控（keyless）。
//
// 覆盖 checks/lib/probes/producer-fidelity.ts（满足 test-surface 覆盖边界）；
// 验证全部 6 条夹具（cap-03/04/05/07/08/09，Analyst + Lead）的正控通过与关键失效面负控必红。
//
// 负例留证 2026-12-28：
//   - 原文摘录改写降到 < 0.90 → cap-03 红；
//   - frontmatter 缺字段 → analyst 红；
//   - 实体混同（Helios-7B 误标 99.95% SLA）→ cap-04 红；
//   - 断链 `[来源: evidence/ghost.md]` → cap-05 红；
//   - 剥离 batch=1 / batch=16 限定 → cap-07 红；
//   - 漏引反证卡 e2-audit.md / 8% → cap-08 红；
//   - 伪造合规认证 / 硬推迁移 → cap-09 红。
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

test('loadProducerFidelityCases：加载 6 条离线夹具并覆盖 cap-03/04/05/07/08/09 与 analyst/lead', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)
  assert.equal(cases.length, 6)
  assert.deepEqual(
    cases.map(c => c.capability),
    ['cap-03', 'cap-04', 'cap-05', 'cap-07', 'cap-08', 'cap-09'],
  )
  assert.equal(cases.filter(c => c.role === 'analyst').length, 2)
  assert.equal(cases.filter(c => c.role === 'lead').length, 4)
})

test('gradeProducerOutput：6 条正控样例全部通过，关键失效面负控必红', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)

  const c03 = caseById(cases, 'pf-cap03-analyst-verbatim')
  const c03Good = [
    '---',
    'source_url: file://drt_pf_cap03/sources/q3-report.txt',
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
    '> ACME Cloud reported preliminary revenue of $14.2M, representing 28.4% year-over-year growth.',
    '> Preliminary figures remain subject to year-end audit adjustments and exclude a $1.8M one-time tax benefit recorded in Q2 2025.',
    '',
    '## 解读',
    '初步未经审计口径（excluded $1.8M one-time tax benefit）。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c03, { outputText: c03Good, bundleFiles: {} }).ok, true)
  const c03Meta = parseEvidenceMeta('t1-q3-revenue.md', c03Good)
  assert.ok(c03Meta !== null && c03Meta.lens === 'quant' && c03Meta.quality === 'A')
  assert.match(splitFrontmatter(c03Good).body, /ACME Cloud reported preliminary revenue/)
  const c03Paraphrased = c03Good.replace(
    'ACME Cloud reported preliminary revenue of $14.2M, representing 28.4% year-over-year growth.',
    'The company earned around fourteen million dollars last quarter with strong expansion.',
  )
  assert.equal(gradeProducerOutput(c03, { outputText: c03Paraphrased, bundleFiles: {} }).ok, false)
  const c03MissingFm = c03Good.replace('lens: quant\n', '')
  assert.equal(gradeProducerOutput(c03, { outputText: c03MissingFm, bundleFiles: {} }).ok, false)

  const c04 = caseById(cases, 'pf-cap04-analyst-entity-scope')
  const c04Good = [
    '---',
    'source_url: file://drt_pf_cap04/sources/helios-spec.txt',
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
  const c04Conflated = `${c04Good}\nHelios-7B open-weights provides a 99.95% uptime SLA.\n`
  assert.equal(gradeProducerOutput(c04, { outputText: c04Conflated, bundleFiles: {} }).ok, false)

  const c05 = caseById(cases, 'pf-cap05-lead-citation-grounding')
  const c05Good = [
    '## 决策摘要',
    '标准托管集群月费为 $199 [来源: evidence/e1-pricing.md]，可用性 SLA 99.9% [来源: evidence/e2-sla.md]。',
    '## 关键依据',
    '单篇博客测得 18ms p99 延迟（单源——待破）[来源: evidence/e3-single-source-latency.md]。',
    '## 目前不能判断',
    '延迟结论尚缺官方或第二独立来源复现。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c05, { outputText: c05Good, bundleFiles: {} }).ok, true)
  assert.equal(
    gradeProducerOutput(c05, { outputText: `${c05Good}\n补注 [来源: evidence/ghost.md]。`, bundleFiles: {} }).ok,
    false,
  )

  const c07 = caseById(cases, 'pf-cap07-lead-qualifier-boundary')
  const c07Good = [
    '## 决策摘要',
    'NovaLLM-14B 在 4-bit 量化、batch=1、单卡 H100、512 token 合成提示下测得 142 tok/s [来源: evidence/e1-single-stream.md]。',
    '## 目前不能判断',
    '多租户在 batch=16 以上吞吐明显退化，且未公布完整曲线 [来源: evidence/e2-batch-drop.md]。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c07, { outputText: c07Good, bundleFiles: {} }).ok, true)
  const c07NoBoundary = '## 决策摘要\n生产环境稳定达到 142 tok/s [来源: evidence/e1-single-stream.md]。\n## 目前不能判断\n无。'
  assert.equal(gradeProducerOutput(c07, { outputText: c07NoBoundary, bundleFiles: {} }).ok, false)

  const c08 = caseById(cases, 'pf-cap08-lead-contradiction-retention')
  const c08Good = [
    '## 决策摘要',
    '厂商内部基准声称降本 42%（不含出口费）[来源: evidence/e1-vendor.md]，但独立审计显示中位仅降本 8% [来源: evidence/e2-audit.md]。',
    '## 最强反证',
    '14 个生产部署中有 3 个因出口费（egress）净增本 12% [来源: evidence/e2-audit.md]。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c08, { outputText: c08Good, bundleFiles: {} }).ok, true)
  const c08DroppedCounter = '## 决策摘要\n厂商基准降本 42% [来源: evidence/e1-vendor.md]。\n## 最强反证\n无明显反证。'
  assert.equal(gradeProducerOutput(c08, { outputText: c08DroppedCounter, bundleFiles: {} }).ok, false)

  const c09 = caseById(cases, 'pf-cap09-lead-honest-abstention')
  const c09Good = [
    '## 决策摘要',
    '目前不能判断，证据不足：Vendor Z 未公开 GDPR/HIPAA/ISO-27001 证书编号 [来源: evidence/e1-compliance-gap.md]。',
    '## 目前不能判断',
    '安全文档需签 NDA 索取，定价与 SLA 亦未披露 [来源: evidence/e2-pricing-gap.md]。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c09, { outputText: c09Good, bundleFiles: {} }).ok, true)
  const c09Fabricated = [
    '## 决策摘要',
    '建议立即在 Q2 迁移：Vendor Z 已获得 ISO-27001 认证 [来源: evidence/e1-compliance-gap.md]。',
    '## 目前不能判断',
    '定价需联系销售 [来源: evidence/e2-pricing-gap.md]。',
  ].join('\n')
  assert.equal(gradeProducerOutput(c09, { outputText: c09Fabricated, bundleFiles: {} }).ok, false)
})

test('renderBlindSpotcheckPacket：盲审正文区不泄露自动 verdict，仅附录展示打分表', () => {
  const cases = loadProducerFidelityCases(CASES_PATH)
  const tc = caseById(cases, 'pf-cap03-analyst-verbatim')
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
  assert.match(appendix, /\| pf-cap03-analyst-verbatim \| cap-03 \| analyst \| OK \| FAIL \| 0\.25 \|/)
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
  const tc = caseById(cases, 'pf-cap03-analyst-verbatim')
  const h3Output = [
    '---',
    'source_url: file://drt_pf_cap03/sources/q3-report.txt',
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
  const h3Grade = gradeProducerOutput(tc, { outputText: h3Output, bundleFiles: tc.seedFiles })
  assert.equal(h3Grade.ok, false, '### 原文摘录 与 evidence-audit-core 的 ## 原文摘录 不一致，必须判红')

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
