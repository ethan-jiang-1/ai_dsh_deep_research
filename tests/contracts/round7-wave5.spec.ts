// round7-wave5.spec.ts — Round 7 Wave 5 regression guards (BUG-1182–1188, keyless pure tests).
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkEvidenceThreshold,
  checkFinalSections,
  evaluateBundle,
  type ProtocolDoc,
} from '../../checks/lib/gates/protocol-audit-core.ts'
import { auditHashOf, BAND_TABLE, designSha256, PROTOCOL_SCHEMA } from '../../checks/lib/gates/protocol-core.ts'
import { deliveryGate } from '../../checks/lib/gates/node-gate-delivery-gate.ts'
import { futureDateFindings } from '../../checks/lib/gates/bundle-date-sanity.ts'
import { coverageIssues, coverageTableOf, severityIssues } from '../../checks/lib/gates/review-contract.ts'
import { findingsContractIssues, parseFindingsOf } from '../../checks/lib/gates/findings-core.ts'

const tempDirs: string[] = []
function makeTemp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

function baseProtocol(overrides: Partial<ProtocolDoc> = {}): ProtocolDoc & { schema: number } {
  return {
    schema: PROTOCOL_SCHEMA,
    version: 1,
    status: 'approved',
    created: '2026-10-01T00:00:00Z',
    approved_at: '2026-10-01T01:00:00Z',
    approval_basis: 'card',
    method: {
      id: '方案比较',
      kind: 'preset',
      library_name: null,
      library_fields_sha256: null,
      fields: { source: '官方页优先', verify: '交叉校验', report: '结论+依据', limit: '范围边界' },
      adjustments: [],
    },
    source_scope: { families: ['official'], domains: [], exclude_domains: [], recency: '12m', language: ['zh'], authority: 'primary' },
    effort: {
      band: 'standard',
      band_v: BAND_TABLE.standard.band_v,
      nodes_max: BAND_TABLE.standard.nodes_max,
      cells_max: BAND_TABLE.standard.cells_max,
      waves_max: BAND_TABLE.standard.waves_max,
      allowed_depths: [...BAND_TABLE.standard.allowed_depths],
    },
    output: { shape: 'comparison_table', sections: ['decision', 'criteria'], length: { min: 800, max: 1600, unit: 'words' }, audience: 'eng', format: 'md' },
    gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'on' },
    deviations: [],
    ...overrides,
  }
}

describe('round7 Wave 5 gates/verify P1 guards', () => {
  // 负例留证 2026-12-23：BUG-1182 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1182: negated deviations.why does not waive evidence_threshold red', () => {
    const protocol = baseProtocol({
      deviations: [
        {
          dimension: 'gates.evidence_threshold',
          from: 'B',
          to: 'C',
          why: '禁止豁免 evidence/e1.md，仅作记录说明',
          authority: 'user',
        },
      ],
    })
    const findings = checkEvidenceThreshold(
      protocol,
      [{ file: 'evidence/e1.md', quality: 'D' }],
      'standard',
      ['evidence/e1.md'],
    )
    expect(findings.some(f => f.level === 'red' && f.code === 'evidence-threshold')).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1183 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1183: checkFinalSections matches distinct sections one-to-one, rejects negated headings, and flags whitespace-only finalText', () => {
    const protocol = baseProtocol({
      output: { shape: 'report', sections: ['decision', 'criteria'], audience: 'eng', format: 'markdown' },
    })
    // One combined heading matching two distinct sections must NOT satisfy both
    const oneHeading = checkFinalSections(protocol, '## 决策摘要与关键依据\n\n内容\n')
    expect(oneHeading.some(f => f.level === 'red')).toBe(true)
    // Negated heading must NOT satisfy section
    const negated = checkFinalSections(
      baseProtocol({ output: { shape: 'report', sections: ['decision'], audience: 'eng', format: 'markdown' } }),
      '## 暂不包含决策摘要\n\n内容\n',
    )
    expect(negated.some(f => f.level === 'red')).toBe(true)
    // Whitespace-only finalText must NOT pass silently
    const empty = checkFinalSections(
      baseProtocol({ output: { shape: 'report', sections: ['decision'], audience: 'eng', format: 'markdown' } }),
      '   \n\n  ',
    )
    expect(empty.some(f => f.level === 'red')).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1184 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1184: auditHashOf anchors line start and rejects prev1 / duplicate conflict; missing audit with vN snapshot fails red', () => {
    const h1 = 'a'.repeat(64)
    const h2 = 'b'.repeat(64)
    // Must not match "prev1 design_sha256=..."
    expect(auditHashOf(`prev1 design_sha256=${h1}`, 1)).toBeNull()
    // Duplicate conflicting entries for same version must return null
    expect(auditHashOf(`v1 design_sha256=${h1}\nv1 design_sha256=${h2}`, 1)).toBeNull()
    // Valid line-anchored match still works
    expect(auditHashOf(`- v1 design_sha256=${h1}`, 1)).toBe(h1)

    const v1 = baseProtocol({ version: 1 })
    const v2 = baseProtocol({ version: 2 })
    const findings = evaluateBundle({
      protocol: v2,
      questionText: '',
      planText: '',
      topicsText: '',
      auditText: '',
      hasSnapshot: true,
      snapshot: v1,
      snapshots: [{ version: 1, present: true, value: v1 }],
    })
    expect(findings.some(f => f.level === 'red' && f.code === 'audit-missing')).toBe(true)
    // Also check real hash matches
    expect(auditHashOf(`v1 design_sha256=${designSha256(v1)}`, 1)).toBe(designSha256(v1))
  })

  // 负例留证 2026-12-23：BUG-1185 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1185: deliveryGate escalationNoted checks final round only and rejects 不要/不按上限升级', () => {
    const dir = makeTemp('r7-1185-')
    const name = dir.split('/').pop() ?? 'drt_test'
    mkdirSync(join(dir, 'final'), { recursive: true })
    writeFileSync(join(dir, 'final.md'), '# Final\n')
    writeFileSync(join(dir, 'final', 'v1.md'), '# v1\n')
    writeFileSync(join(dir, 'audit.md'), [
      `# Evidence Audit — ${name}`,
      '## 概要',
      '| 检查 | 结果 |',
      '| --- | --- |',
      '| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |',
      '## CRITICAL',
      '（无）',
    ].join('\n'))
    writeFileSync(join(dir, 'question.md'), '# Q\n\n## Decisions\n- HITL2：用户拍板继续\n')
    writeFileSync(join(dir, 'review.md'), [
      '# 第 1 轮审查',
      '审查未决项已按上限升级到本次审阅',
      'readiness: FAIL',
      '',
      '# 第 2 轮审查',
      '本轮不要按上限升级到审阅，请先补证据。',
      'readiness: FAIL',
    ].join('\n'))
    const res = deliveryGate(dir)
    expect(res.status).toBe('RED')
    expect(res.detail).toContain('越过审查前置')
  })

  // 负例留证 2026-12-23：BUG-1186 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1186: futureDateFindings accepts ISO timestamps, strips BOM, checks * bullets, and flags symlinked evidence cards', () => {
    const dir = makeTemp('r7-1186-')
    const evDir = join(dir, 'evidence')
    mkdirSync(evDir, { recursive: true })
    const now = Date.parse('2026-10-20T00:00:00Z')
    writeFileSync(join(evDir, 'e1.md'), '\uFEFF---\nretrieved_at: 2026-12-01T12:30:00Z\n---\nbody\n')
    const outside = join(makeTemp('r7-1186-out-'), 'secret.md')
    writeFileSync(outside, '---\nretrieved_at: 2026-10-19\n---\n')
    symlinkSync(outside, join(evDir, 'e2-link.md'))
    writeFileSync(join(dir, 'journal.md'), '* 2026-12-05 log entry\n')
    const findings = futureDateFindings(dir, { now, toleranceDays: 1 })
    expect(findings.some(f => f.file.includes('e1.md') && f.date.startsWith('2026-12-01'))).toBe(true)
    expect(findings.some(f => f.file.includes('journal.md') && f.date === '2026-12-05')).toBe(true)
    expect(findings.some(f => f.file.includes('e2-link.md'))).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1187 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1187: review-contract parses suffixed round headings, rejects gap cards in coverage, and keeps deferral parentheticals in resolved-critical', () => {
    const multiRound = [
      '## 第 1 轮审查',
      '### 覆盖表',
      '| topic | official |',
      '| --- | --- |',
      '| T1 | 1 卡 |',
      '',
      '## 第 2 轮审查 — 终局',
      '### 覆盖表',
      '| topic | official |',
      '| --- | --- |',
      '| T1 | 2 卡 |',
    ].join('\n')
    const table = coverageTableOf(multiRound)
    expect(table?.[1]?.[1]).toBe('2 卡')

    const dir = makeTemp('r7-1187-')
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'topics.md'), '## T1：主题\n- lenses: [official]\n- must_answer:\n  - q1\n  - q2\n')
    writeFileSync(join(dir, 'evidence', 'e1.md'), '---\nlens: official\nsupports: T1\nquality: D\n---\n# 缺口卡\n本卡不承载任何结论\n')
    writeFileSync(join(dir, 'review.md'), [
      '## 覆盖表',
      '| topic | official |',
      '| --- | --- |',
      '| T1 | evidence/e1.md |',
      '',
      '## CRITICAL',
      '- C1: 缺一手证据',
      '',
      'resolved-critical: C1（待下轮修复）',
    ].join('\n'))
    expect(coverageIssues(dir).length).toBeGreaterThan(0)
    expect(severityIssues(dir, { readinessPass: true }).length).toBeGreaterThan(0)
  })

  // 负例留证 2026-12-23：BUG-1188 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1188: findings-core accumulates multiple 支撑证据 lines, catches F1/F01 duplicates, and rejects gap cards backing supported', () => {
    const parsed = parseFindingsOf([
      '## F1：结论',
      '- 支撑证据：evidence/e1.md',
      '- 支撑证据：evidence/e2.md',
      '- gap: supported',
    ].join('\n'))
    expect(parsed[0]?.evidence).toEqual(['evidence/e1.md', 'evidence/e2.md'])

    const dir = makeTemp('r7-1188-')
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'evidence', 'e1.md'), '---\nlens: official\nsupports: T1\nquality: D\n---\n# 缺口卡\n本卡不承载任何结论\n')
    writeFileSync(join(dir, 'findings.md'), [
      '## F1：结论一',
      '- 支撑证据：evidence/e1.md',
      '- gap: supported',
      '',
      '## F01：重复结论',
      '- 支撑证据：evidence/e1.md',
      '- gap: insufficient',
    ].join('\n'))
    const issues = findingsContractIssues(dir) ?? []
    expect(issues.some(i => i.includes('重复'))).toBe(true)
    expect(issues.some(i => i.toLowerCase().includes('gap'))).toBe(true)
  })
})
