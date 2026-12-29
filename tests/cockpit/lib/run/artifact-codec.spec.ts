// artifact-codec.spec.ts — 11 类研究工件统一注册表（ArtifactCodec）契约与负控回归（零 stubAs）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles } from '../../../../checks/lib/shared/roles.ts'
import {
  ARTIFACT_CODECS,
  formatArtifactGuardHint,
  inspectRunArtifact,
  validateFindingsDocument,
  validateLeadsDocument,
} from '../../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const CTX = { roles: new Set(presetRoles(ROOT)) }

const VALID_EVIDENCE = [
  '---',
  'source_url: https://example.com/report',
  'retrieved_at: 2026-12-28',
  'quality: A',
  'found_by: analyst',
  'supports: [F1]',
  'source_tier: primary',
  'publisher: example.com',
  'lens: technical',
  '---',
  '',
  '## 原文摘录',
  '> Exact quoted line from the report.',
  '',
  '## 解读',
  'Direct evidence supporting F1.',
].join('\n')

const VALID_LEADS = [
  '## 方向一',
  '- 状态: 建议挖深',
  '- 支持来源: A 级官网',
  '- 关键线索: 架构文档公布基准',
  '- 建议 owner: analyst',
].join('\n')

const VALID_FINDINGS = [
  '## F1: 主结论',
  '- gap: supported',
  '- 支撑证据: evidence/e1.md',
].join('\n')

const VALID_CLAIMS = JSON.stringify({
  version: 2,
  finalRef: 1,
  claims: [
    { id: 'C1', text: 'Claim one', topics: ['T1'], critical: true, evidence: ['evidence/e1.md'] },
  ],
})

const VALID_PROTOCOL = JSON.stringify({
  schema: 1,
  version: 1,
  status: 'draft',
  created: '2026-12-28T00:00:00Z',
  approved_at: null,
  approval_basis: null,
  method: {
    id: '方案比较',
    kind: 'preset',
    library_name: null,
    library_fields_sha256: null,
    fields: { source: '官方文档', verify: '交叉核验', report: '对比表', limit: '不作投资建议' },
    adjustments: [],
  },
  source_scope: { families: ['official'], domains: [], exclude_domains: [], recency: null, language: ['zh'], authority: 'primary' },
  effort: { band: 'standard', band_v: 1, nodes_max: 12, cells_max: 8, waves_max: 6, allowed_depths: ['L1', 'L2'] },
  output: { shape: 'full_report', sections: ['结论'], length: null, format: 'md', audience: '研发团队' },
  gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'on' },
  deviations: [],
})

const rawVerdictItem = { claim_id: 'C1', verdict: 'supported', quote: '原文', reason: '一致', rechecked_urls: ['https://a.example/1'], source_tier_ok: true }
const VALID_VERDICTS = JSON.stringify({
  version: 1,
  round: 1,
  batches: [{ session: 'kid-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawVerdictItem]) }],
  verdicts: [{ ...rawVerdictItem, batch: 0 }],
})

const VALID_READABLE = [
  '# 读者版',
  '> 对应 canonical: final.md；以 canonical 为准。',
  '## 结论', '要点',
  '## 为什么', '原因',
  '## 这对你意味着什么', '影响',
  '## 什么会改变这个结论', '条件',
  '## 目前不能判断', '未知',
  '## 依据与延伸', '延伸',
].join('\n')

const VALID_TOPICS = [
  '# Topics',
  '## T1 核心能力',
  '- scope_role: primary',
  '- lenses: [official, quant]',
  '- must_answer: Q1, Q2',
  '- depends_on: 无',
].join('\n')

const VALID_PLAN = [
  '# Plan',
  '- 图版本：v1',
  '',
  '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|',
  '| W1.1 | — | active | broad-scan | 找官方来源 | scout | — | leads.md | ≥5 条线索 | — | L1 | — |',
  '',
  '## 剩余工作',
  '| node | state |',
  '|---|---|',
  '| W1.1 | 待派发 |',
].join('\n')

const VALID_READINESS = JSON.stringify({
  version: 2,
  readiness: 'PASS',
  counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
})

const VALID_BRIEF = JSON.stringify({
  schemaVersion: 1,
  title: 'Brief Title',
  subtitle: 'Subtitle',
  thesis: { headline: 'Core Finding', verdict: 'Positive under baseline', stance: 'positive' },
  kpis: [{ label: 'Coverage', value: '100%', context: 'Verified claims' }],
  tensions: [{ title: 'Myth vs Reality', myth: 'All equal', reality: 'Tiered', impact: 'High' }],
  comparisons: [{ title: 'Options', kind: 'entities', rows: [{ name: 'A', metricValue: '1' }] }],
  decisions: [{ action: 'Adopt A', rationale: 'Best fit', triggerToFlip: 'Benchmark regresses' }],
  boundaries: { verifiedCount: 1, blindspots: [] },
})

test('ARTIFACT_CODECS 注册 11 个唯一工件且未知路径/哨兵文件返回 null', () => {
  const ids = ARTIFACT_CODECS.map(c => c.id)
  assert.equal(ids.length, 11)
  assert.equal(new Set(ids).size, 11)
  assert.equal(inspectRunArtifact('drt_demo/notes.md', 'plain', CTX), null)
  assert.equal(inspectRunArtifact('drt_demo/evidence/_failed.md', 'bad', CTX), null)
  assert.equal(formatArtifactGuardHint('drt_demo/random.txt', '{}', CTX), null)
})

test('11 类工件全部命中对应 codecId 且负例返回精确 [guard:<tag>]、正例全部通过', () => {
  const cases: ReadonlyArray<{
    readonly id: string
    readonly tag: string
    readonly path: string
    readonly bad: string
    readonly good: string
  }> = [
    { id: 'evidence-card', tag: 'evidence-format', path: 'drt_demo/evidence/e1.md', bad: '# empty', good: VALID_EVIDENCE },
    { id: 'leads', tag: 'leads-format', path: 'drt_demo/leads.md', bad: '- 状态: 建议深挖', good: VALID_LEADS },
    { id: 'findings', tag: 'findings-format', path: 'drt_demo/findings.md', bad: 'no heading', good: VALID_FINDINGS },
    { id: 'claims', tag: 'claims-schema', path: 'drt_demo/review/claims.json', bad: '{not json', good: VALID_CLAIMS },
    { id: 'protocol', tag: 'protocol-schema', path: 'drt_demo/protocol.json', bad: '{not json', good: VALID_PROTOCOL },
    { id: 'verdicts', tag: 'verdicts-schema', path: 'drt_demo/review/verdicts-r1.json', bad: '{not json', good: VALID_VERDICTS },
    { id: 'readable', tag: 'readable-format', path: 'drt_demo/final/readable.md', bad: '# no canonical', good: VALID_READABLE },
    { id: 'topics', tag: 'topics-format', path: 'drt_demo/topics.md', bad: 'no topics', good: VALID_TOPICS },
    { id: 'plan', tag: 'plan-format', path: 'drt_demo/plan.md', bad: 'no table', good: VALID_PLAN },
    { id: 'readiness', tag: 'readiness-schema', path: 'drt_demo/review/readiness.json', bad: '{"version":1}', good: VALID_READINESS },
    { id: 'brief', tag: 'brief-schema', path: 'drt_demo/final/brief-v1.json', bad: '\uFEFF{"schema":99}', good: VALID_BRIEF },
  ]
  for (const c of cases) {
    const badInspection = inspectRunArtifact(c.path, c.bad, CTX)
    assert.ok(badInspection !== null, `${c.id} 必须命中注册表`)
    assert.equal(badInspection.codecId, c.id)
    assert.equal(badInspection.tag, c.tag)
    assert.equal(badInspection.result.ok, false)
    assert.match(badInspection.result.message ?? '', new RegExp(`^\\[guard:${c.tag}\\]`))
    assert.equal(formatArtifactGuardHint(c.path, c.bad, CTX), badInspection.result.message)

    const goodInspection = inspectRunArtifact(c.path, c.good, CTX)
    assert.ok(goodInspection !== null, `${c.id} 正例必须命中注册表`)
    assert.equal(goodInspection.codecId, c.id)
    assert.equal(goodInspection.result.ok, true, `${c.id} 正例应通过，实得：${goodInspection.result.message}`)
    assert.equal(formatArtifactGuardHint(c.path, c.good, CTX), null)
  }

  // 直接验证独立纯校验核与重复键 JSON 拒绝
  assert.deepEqual(validateLeadsDocument(VALID_LEADS), [])
  assert.ok(validateLeadsDocument('- 状态: 建议深挖').some(p => p.includes('建议深挖')))
  assert.deepEqual(validateFindingsDocument(VALID_FINDINGS), [])
  assert.ok(validateFindingsDocument('## F1: x\n- gap: bad\n- 支撑证据: e1.md').length >= 2)
  assert.match(
    formatArtifactGuardHint('drt_demo/review/claims.json', '{"version":2,"version":2}', CTX) ?? '',
    /^\[guard:claims-schema\].*重复键/,
  )
  assert.match(
    formatArtifactGuardHint('drt_demo/protocol.json', '{"status":"draft","status":"approved"}', CTX) ?? '',
    /^\[guard:protocol-schema\].*重复键/,
  )
})
