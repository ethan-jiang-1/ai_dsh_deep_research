// cross-surface-conformance.spec.ts — Wave B1b 跨面差分一致性 Oracle（pack/src ↔ checks/lib/gates ↔ mcp/src，零 stubAs）。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'vitest'
import { presetRoles } from '../../../checks/lib/shared/roles.ts'
import {
  formatArtifactGuardHint,
  validateFindingsDocument,
  validateLeadsDocument,
} from '../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts'
import { isPublisherDomain, parseEvidenceMeta, parseTopicsLenses } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { LENS_IDS, parseTopicsReport } from '../../../packages/deep-research-pack/src/lib/run/topics-schema.ts'
import { designBodyOf } from '../../../packages/deep-research-pack/src/lib/run/protocol-schema.ts'
import { approvalLabelOf as packApprovalLabelOf } from '../../../packages/deep-research-pack/src/hitl.ts'
import { parseFindingsOf, findingsContractIssues } from '../../../checks/lib/gates/findings-core.ts'
import { leadsGate } from '../../../checks/lib/gates/node-gate-run-gates.ts'
import { auditBundle } from '../../../checks/lib/gates/evidence-audit-core.ts'
import { designBodyOf as gateDesignBodyOf, designSha256 } from '../../../checks/lib/gates/protocol-core.ts'
import { readinessBindingOfBundle } from '../../../checks/lib/shared/node-gate-contracts.ts'
import { approvalLabelOf as gateApprovalLabelOf } from '../../../checks/lib/shared/node-gate-session-gates.ts'
import { inspectBundleState } from '../../../mcp/src/artifacts.ts'
import { inspectWorkspaceReadiness, resolveHitlQuestion } from '../../../mcp/src/hitl-resolver.ts'

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex')
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const CODEC_CTX = { roles: new Set(presetRoles(REPO_ROOT)) }

test('conformance 1: findings.md 在 artifact-codec 与 findings-core 同源一致', () => {
  const valid = '## F1: 主结论\n- gap: supported\n- 支撑证据: evidence/e1.md\n- lenses: [official]\n- lens_gaps: [quant]\n'
  assert.deepEqual(validateFindingsDocument(valid), [])
  assert.equal(parseFindingsOf(valid).length, 1)

  const h3Bad = '### F1: 三级标题\n- gap: supported\n- 支撑证据: evidence/e1.md\n'
  assert.ok(validateFindingsDocument(h3Bad).length > 0)
  assert.equal(parseFindingsOf(h3Bad).length, 0)

  const emptyNonSupported = '## F1: 待补搜\n- gap: needs_search\n- 支撑证据: 无\n- lenses: [official]\n- lens_gaps: [quant]\n'
  assert.deepEqual(validateFindingsDocument(emptyNonSupported), [])

  const ws = mkdtempSync(join(tmpdir(), 'dr-conf-findings-'))
  try {
    writeFileSync(join(ws, 'findings.md'), '## F1: A\n- gap: supported\n- 支撑证据: evidence/e1.md\n## F01: B\n- gap: insufficient\n')
    assert.ok(validateFindingsDocument('## F1: A\n- gap: supported\n- 支撑证据: evidence/e1.md\n## F01: B\n- gap: insufficient\n').some(i => i.includes('重复')))
    assert.ok((findingsContractIssues(ws) ?? []).some(i => i.includes('重复')))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('conformance 2: leads.md 在 artifact-codec 与 leadsGate 逐节一致', () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-conf-leads-'))
  try {
    const cases = [
      {
        name: 'valid',
        ok: true,
        text: '```md\n## 假标题\n- 状态: 待定\n```\n## 方向一\n- 状态: 建议挖深\n- 支持来源: 官网（A）\n- 关键线索: 披露\n- 建议 owner: analyst (T1)\n',
      },
      {
        name: 'drift',
        ok: false,
        text: '## 方向一\n- 状态: 建议深挖\n- 支持来源: 官网（A）\n- 关键线索: 披露\n- 建议 owner: analyst (T1)\n',
      },
      {
        name: 'second-missing-grade',
        ok: false,
        text: '## 方向一\n- 状态: 建议挖深\n- 支持来源: 官网（A）\n- 关键线索: 披露\n- 建议 owner: analyst (T1)\n## 方向二\n- 状态: 建议挖深\n- 支持来源: https://example.com\n- 关键线索: 缺等级\n- 建议 owner: analyst (T2)\n',
      },
    ] as const
    for (const c of cases) {
      writeFileSync(join(ws, 'leads.md'), c.text)
      assert.equal(validateLeadsDocument(c.text).length === 0, c.ok, `codec:${c.name}`)
      assert.equal(leadsGate(ws, '2026-12-29').status === 'PASS', c.ok, `leadsGate:${c.name}`)
    }
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('conformance 3: topics.md 在 topics-schema 与 evidence-matrix 同源解析', () => {
  const topics = [
    '# Topics',
    '## T1: 定量分析',
    '- **scope_role**: primary',
    '- **lenses**: [Official, Quant]',
    '- must_answer:',
    '  - 问题一',
    '  - 问题二',
  ].join('\n')
  const report = parseTopicsReport(topics)
  const matrixTopics = parseTopicsLenses(topics)
  assert.equal(report.topics.size, 1)
  assert.equal(matrixTopics.length, 1)
  assert.equal(matrixTopics[0]?.id, 'T1')
  assert.equal(matrixTopics[0]?.scopeRole, 'primary')
  assert.deepEqual(matrixTopics[0]?.lenses, ['official', 'quant'])
})

test('conformance 4: evidence/*.md 域名/视角/平衡括号 URL 在 codec 与 audit 间一致', () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-conf-ev-'))
  const bundle = join(ws, 'drt_conf')
  const sessions = join(ws, 'sessions', 'g', 's1')
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  mkdirSync(sessions, { recursive: true })
  try {
    const wikiUrl = 'https://en.wikipedia.org/wiki/Foo_(bar)'
    writeFileSync(join(bundle, 'topics.md'), '## T1: x\n- scope_role: primary\n- lenses: [official]\n')
    writeFileSync(join(sessions, 'session.v4.jsonl'), [
      JSON.stringify({ type: 'tool/call', data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_conf/question.md', content: '# q' } } }),
      JSON.stringify({ type: 'tool/call', data: { name: 'web_fetch', callId: 'f1', arguments: { url: wikiUrl } } }),
      JSON.stringify({ type: 'tool/result', data: { message: { toolCallId: 'f1', content: [{ type: 'text', text: `Fetched ${wikiUrl}\nSample wiki quote.` }] } } }),
    ].join('\n') + '\n')
    const validCard = `---\nsource_url: ${wikiUrl}\nretrieved_at: 2026-12-29\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: en.wikipedia.org\n---\n\n## 原文摘录\n> Sample wiki quote.\n\n## 解读\nValid.\n`
    const badCard = `---\nsource_url: ${wikiUrl}\nretrieved_at: 2026-12-29\nquality: A\nfound_by: analyst\nsupports: T1\nlens: bogus\nsource_tier: primary\npublisher: NotADomain\n---\n\n## 原文摘录\n> Sample wiki quote.\n\n## 解读\nBad.\n`
    // Wave E2：evidence/*.md 改由 evidence_write_card 独占校验，写后正则表返回 null；
    // 单源字段核（parseEvidenceMeta + isPublisherDomain + LENS_IDS）仍与离线 evidence-audit 同判。
    assert.equal(formatArtifactGuardHint('drt_conf/evidence/ok.md', validCard, CODEC_CTX), null)
    assert.equal(formatArtifactGuardHint('drt_conf/evidence/bad.md', badCard, CODEC_CTX), null)
    const okMeta = parseEvidenceMeta('ok.md', validCard)
    const badMeta = parseEvidenceMeta('bad.md', badCard)
    assert.ok(okMeta !== null && isPublisherDomain(okMeta.publisher) && okMeta.lens !== null && LENS_IDS.includes(okMeta.lens))
    assert.ok(badMeta !== null && !isPublisherDomain(badMeta.publisher) && badMeta.lens !== null && !LENS_IDS.includes(badMeta.lens))

    writeFileSync(join(bundle, 'evidence', 'ok.md'), validCard)
    writeFileSync(join(bundle, 'evidence', 'bad.md'), badCard)
    const audit = auditBundle(bundle, join(ws, 'sessions'))
    assert.equal(audit.findings.some(f => f.file === 'ok.md' && (f.kind === '伪造链接/未溯源' || f.kind === '值域非法' || f.kind === 'lens 越界')), false)
    assert.ok(audit.findings.some(f => f.file === 'bad.md' && f.kind === '值域非法'))
    assert.ok(audit.findings.some(f => f.file === 'bad.md' && f.kind === 'lens 越界'))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('conformance 5: protocol.json designBodyOf 与 designSha256 在 deviations 追加后同源稳定', () => {
  const base = {
    schema: 1,
    version: 1,
    status: 'approved',
    method: { id: '方案比较', kind: 'preset', fields: { source: 'a', verify: 'b', report: 'c', limit: 'd' } },
    source_scope: { families: ['official'], recency: '12m', language: ['zh'], authority: 'primary' },
    effort: { band: 'standard' },
    output: { shape: 'full_report', sections: ['decision'], audience: 'dev' },
    gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'on' },
    deviations: [],
  }
  const withDev = { ...base, deviations: [{ dimension: 'source_scope.recency', from: '12m', to: '24m', why: 'gap', authority: 'lead' }] }
  assert.deepEqual(designBodyOf(base), gateDesignBodyOf(base))
  assert.equal(designSha256(base), designSha256(withDev))
})

test('conformance 6: v3 readiness.json 绑定在 node-gate 与 MCP inspectBundleState 一致', () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-conf-ready-'))
  const bundle = join(ws, 'drt_ready')
  mkdirSync(join(bundle, 'review'), { recursive: true })
  try {
    const finalText = '# Final\n\nConfirmed.\n'
    writeFileSync(join(bundle, 'question.md'), '- 研究类型: exploratory_map\n')
    writeFileSync(join(bundle, 'final.md'), finalText)
    writeFileSync(join(bundle, 'review.md'), '# Review\nreadiness: PASS\n')
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-29T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: sha256(finalText), finalRef: 1,
    }))
    assert.equal(readinessBindingOfBundle(bundle, { targetRel: 'final.md', targetVersion: 1 })?.result.ok, true)
    assert.equal(inspectBundleState(ws, { preferredSlug: 'ready' }).readinessDetails.verdict, 'pass')

    writeFileSync(join(bundle, 'final.md'), '# Final\n\nTampered.\n')
    assert.equal(readinessBindingOfBundle(bundle, { targetRel: 'final.md', targetVersion: 1 })?.result.ok, false)
    assert.equal(inspectBundleState(ws, { preferredSlug: 'ready' }).readinessDetails.verdict, 'conflict')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('conformance 7: HITL2 批准标签在 hitl、node-gate 与 MCP hitl-resolver 完全一致', () => {
  const labels: ReadonlyArray<readonly [string, boolean]> = [
    ['定稿（按现稿交付）', true],
    ['按现稿定稿', true],
    ['finalize', true],
    ['暂不定稿', false],
    ['确认', false],
  ]
  for (const [label, expected] of labels) {
    assert.equal(packApprovalLabelOf(label) !== null, expected, `pack:${label}`)
    assert.equal(gateApprovalLabelOf(label) !== null, expected, `gate:${label}`)
  }

  const ws = mkdtempSync(join(tmpdir(), 'dr-conf-hitl-'))
  const bundle = join(ws, 'drt_hitl')
  mkdirSync(join(bundle, 'review'), { recursive: true })
  try {
    const finalText = '# Final\n\nOk.\n'
    writeFileSync(join(bundle, 'question.md'), '- 研究类型: exploratory_map\n')
    writeFileSync(join(bundle, 'final.md'), finalText)
    writeFileSync(join(bundle, 'review.md'), '# Review\nreadiness: PASS\n')
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-29T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: sha256(finalText), finalRef: 1,
    }))
    const readiness = inspectWorkspaceReadiness(ws, 'hitl')
    const bareConfirm = resolveHitlQuestion({
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness,
      questions: [{ id: 'hitl2_delivery', question: 'Deliver?', options: [{ label: '确认' }] }],
    })
    assert.equal(bareConfirm.action, 'suspend', '裸「确认」不满足 approvalLabelOf，MCP 必须挂起而非误批准')
    const validFinalize = resolveHitlQuestion({
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness,
      questions: [{ id: 'hitl2_delivery', question: 'Deliver?', options: [{ label: '定稿（按现稿交付）' }] }],
    })
    assert.equal(validFinalize.action, 'reply')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
