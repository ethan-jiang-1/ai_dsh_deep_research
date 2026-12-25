import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { backtickCodeRanges, verdictAnalysisOf } from '../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { activeReviewScope, coverageTableOf, severityIssues } from '../../checks/lib/gates/review-contract.ts'
import { checkEvidenceThreshold } from '../../checks/lib/gates/protocol-audit-core.ts'
import { deliveryGate } from '../../checks/lib/gates/node-gate-delivery-gate.ts'
import { decisionsProtocolVersionOf } from '../../checks/lib/gates/protocol-core.ts'
import { futureDateFindings } from '../../checks/lib/gates/bundle-date-sanity.ts'

const ROOT = resolve(import.meta.dirname, '../..')
const RUN_ACCEPT = join(ROOT, 'checks', 'run-gates', 'run-accept.ts')

function withTempDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'r8w2-'))
  try { return fn(dir) } finally { rmSync(dir, { recursive: true, force: true }) }
}

describe('round8 Wave 2 gate/readiness P1 guards', () => {
  // 负例留证 2026-12-25：BUG-1208 修复前红；回退 multi-backtick 引用排除 → 本用例红。
  it('BUG-1208: a double-backtick quote with a trailing short parenthetical is not a verdict', () => {
    expect(verdictAnalysisOf('``readiness: FAIL``（引用）').value).toBeNull()
    expect(verdictAnalysisOf('``readiness: FAIL``（旧轮）').value).toBeNull()
    expect(verdictAnalysisOf('``readiness: FAIL``').value).toBeNull()
    expect(verdictAnalysisOf('**readiness: PASS**').value).toBe('PASS')
    expect(verdictAnalysisOf('`readiness: PASS`').value).toBe('PASS')
  })

  // 负例留证 2026-12-25：BUG-1209 修复前红；回退 roundRe 的括注/分隔符/尾词 → 本用例红。
  it('BUG-1209: round-heading variants select the current-round coverage table', () => {
    for (const heading of ['## 第 2 轮（复审）', '## 第 2 轮：终局', '## 第 2 轮 终局审查']) {
      const text = `## 第 1 轮审查\n| topic | official |\n|---|---|\n| T1 | 1 卡 |\n\n${heading}\n| topic | official |\n|---|---|\n| T1 | — |\n`
      expect(activeReviewScope(text).includes('1 卡'), heading).toBe(false)
      expect(coverageTableOf(text)?.at(-1), heading).toEqual(['T1', '—'])
    }
  })

  // 负例留证 2026-12-25：BUG-1210 修复前红；回退「部分/拟」否定词 → 本用例红。
  it('BUG-1210: partially-fixed critical waivers still leave unresolved CRITICAL red', () => {
    withTempDir((dir) => {
      writeFileSync(join(dir, 'review.md'), '## CRITICAL\n- C1: bad\n\n## 终局\n- resolved-critical: all（部分已修）\n')
      expect(severityIssues(dir, { readinessPass: true }).length).toBeGreaterThan(0)
      writeFileSync(join(dir, 'review.md'), '## CRITICAL\n- C1: bad\n\n## 终局\n- resolved-critical: C1（部分修复）\n')
      expect(severityIssues(dir, { readinessPass: true }).length).toBeGreaterThan(0)
      writeFileSync(join(dir, 'review.md'), '## CRITICAL\n- C1: bad\n\n## 终局\n- resolved-critical: C1\n')
      expect(severityIssues(dir, { readinessPass: true })).toEqual([])
    })
  })

  // 负例留证 2026-12-25：BUG-1211 修复前红；回退肯定 cue/否定窗口 → 本用例红。
  it('BUG-1211: evidence_threshold only waives on a positive waiver cue, never on a mere mention or negation', () => {
    const base = {
      schema: 1, version: 1, status: 'approved', created: '2026-10-01T00:00:00Z', approved_at: '2026-10-01T01:00:00Z',
      approval_basis: 'card', method: { id: '方案比较', adjustments: [] },
      source_scope: { families: ['official'], recency: '不限', language: ['zh'], authority: 'primary' },
      effort: { band: 'standard', nodes_max: 10, cells_max: 10, allowed_depths: [1] },
      output: { shape: 'report', sections: ['decision'], audience: 'eng', format: 'markdown' },
      gates: { evidence_threshold: 'A', critic: 'both', claim_verification: 'on' },
    }
    const protocolOf = (why: string) => ({ ...base, deviations: [{ dimension: 'gates.evidence_threshold', from: 'A', to: 'D', why, authority: 'user' }] }) as unknown as Parameters<typeof checkEvidenceThreshold>[0]
    for (const why of ['仅引用 evidence/e1.md', '不允许豁免 evidence/e1.md', '禁止对 evidence/e1.md 豁免']) {
      const findings = checkEvidenceThreshold(protocolOf(why), [{ file: 'evidence/e1.md', quality: 'D' }], 'standard', ['evidence/e1.md'])
      expect(findings.some(f => f.level === 'red' && f.code === 'evidence-threshold'), why).toBe(true)
    }
    const accepted = checkEvidenceThreshold(protocolOf('接受 evidence/e1.md 的 B 级作为关键证据（用户批准）'), [{ file: 'evidence/e1.md', quality: 'B' }], 'standard', ['evidence/e1.md'])
    expect(accepted.some(f => f.level === 'warning' && f.code === 'evidence-threshold')).toBe(true)
  })

  // 负例留证 2026-12-25：BUG-1212 修复前红；回退紧邻否定正则 → 本用例红。
  it('BUG-1212: a genuine escalation sentence with 尚未解决/未经确认/不得不 stays escalation-adjudicated', () => {
    const makeBundle = (reviewLine: string): string => {
      const dir = mkdtempSync(join(tmpdir(), 'r8w2-del-'))
      mkdirSync(join(dir, 'final'), { recursive: true }); mkdirSync(join(dir, 'review'), { recursive: true })
      writeFileSync(join(dir, 'run.md'), '# Run\n- schema: 2\n- created: 2026-12-01\n- phase: delivery\n- delivered: v1\n')
      writeFileSync(join(dir, 'question.md'), '# Q\n- 研究类型: comparison\n\n## Decisions\n- HITL2：用户拍板交付\n')
      writeFileSync(join(dir, 'audit.md'), `# Evidence Audit — ${basename(dir)}（2026-10-08T00:00:00.000Z）\n\n## 概要\n\n| 检查 | 结果 |\n|---|---|\n| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |\n\n## CRITICAL（伪造链接 / 溯源断链）\n\n（无）\n\n## MAJOR（契约不符 / 转写不符）\n\n（无）\n`)
      writeFileSync(join(dir, 'final.md'), '# Final\n'); writeFileSync(join(dir, 'final', 'v1.md'), '# v1\n'); writeFileSync(join(dir, 'final', 'readable-v1.md'), '# r1\n')
      writeFileSync(join(dir, 'review.md'), `# Review\n- ${reviewLine}\n## readiness: FAIL\n`)
      writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify({ version: 2, round: 1, readiness: 'FAIL', conditional: false, counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }))
      return dir
    }
    for (const line of [
      '未决项 1 条按上限升级到本次审阅，由用户裁决。',
      '未决项 1 条，尚未解决，按上限升级到本次审阅，由用户裁决。',
      '未决项 1 条，未经确认，按上限升级到本次审阅，由用户裁决。',
      '未决项 1 条，不得不按上限升级到本次审阅，由用户裁决。',
    ]) {
      const dir = makeBundle(line)
      try {
        const g = deliveryGate(dir, undefined, { requireReview: true })
        expect(g.detail.includes('越过审查前置'), line).toBe(false)
      } finally { rmSync(dir, { recursive: true, force: true }) }
    }
    const dir = makeBundle('未决项 1 条按上限升级到本次审阅，由用户裁决。')
    try {
      const g = deliveryGate(dir, undefined, { requireReview: true })
      expect(g.detail.includes('越过审查前置')).toBe(false)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  // 负例留证 2026-12-25：BUG-1215 修复前红；回退为 at(-1) → newest-on-top 用例红。
  it('BUG-1215: §Decisions newest-on-top protocol revision is read as the highest version', () => {
    const newestFirst = ['# Q', '## Decisions', '- 2026-12-02 protocol: v2', '- 2026-12-01 protocol: v1'].join('\n')
    expect(decisionsProtocolVersionOf(newestFirst)).toBe(2)
    const oldestFirst = ['# Q', '## Decisions', '- 2026-12-01 protocol: v1', '- 2026-12-02 protocol: v2'].join('\n')
    expect(decisionsProtocolVersionOf(oldestFirst)).toBe(2)
  })

  // 负例留证 2026-12-25：BUG-1201 修复前红；回退 symlink 子项捕获 → 本用例红。
  it('BUG-1201: symlinked evidence subdirectory is reported, not silently skipped', () => {
    withTempDir((dir) => {
      const bundle = join(dir, 'drt_x'); mkdirSync(join(bundle, 'evidence'), { recursive: true })
      const outside = join(dir, 'outside'); mkdirSync(outside)
      writeFileSync(join(outside, 'e1.md'), '---\nretrieved_at: 2099-12-31T12:00:00Z\n---\nbody\n')
      symlinkSync(outside, join(bundle, 'evidence', 'sub'), 'dir')
      const findings = futureDateFindings(bundle)
      expect(findings.some(f => f.field === 'symlink')).toBe(true)

      const bundle2 = join(dir, 'drt_y'); mkdirSync(bundle2)
      symlinkSync(outside, join(bundle2, 'evidence'), 'dir')
      expect(futureDateFindings(bundle2).some(f => f.field === 'symlink')).toBe(true)
    })
  })

  // 负例留证 2026-12-25：BUG-1214 修复前红；回退 O(N²) 扫描 → 本用例在 2s 阈值上红。
  it('BUG-1214: distinct backtick-run lengths do not make verdictAnalysisOf quadratic', () => {
    const parts: string[] = []
    for (let n = 1; n <= 800; n += 1) parts.push(`${'`'.repeat(n)}a`)
    const line = parts.join('')
    const started = performance.now()
    const ranges = backtickCodeRanges(line)
    expect(ranges).toEqual([])
    expect(performance.now() - started).toBeLessThan(250)
  })

  // 负例留证 2026-12-25：BUG-1216 修复前红；回退缺值检查 → 本用例红。
  it('BUG-1216: run-accept --sessions without a value exits 2 as usage error', () => {
    withTempDir((dir) => {
      const bundle = join(dir, 'drt_x'); mkdirSync(bundle)
      const r = spawnSync(process.execPath, [RUN_ACCEPT, bundle, '--sessions'], {
        cwd: ROOT, encoding: 'utf8', env: { ...process.env, DSH_HOME: join(dir, 'home') },
      })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('需要一个值')
    })
  })

  // 负例留证 2026-12-25：BUG-1217 修复前红；回退互斥拒绝 → 本用例红（并会改文件）。
  it('BUG-1217: run-accept --repair --no-write rejects without mutating the bundle', () => {
    withTempDir((dir) => {
      const bundle = join(dir, 'drt_repairnowrite'); mkdirSync(bundle)
      const delivered = '{"version":1,"slug":"drt_repairnowrite","present":{"path":"/Users/me/ws/drt_repairnowrite/final/v1.md"}}\n'
      writeFileSync(join(bundle, 'delivered.json'), delivered)
      writeFileSync(join(bundle, 'acceptance.md'), '# Acceptance\n')
      const r = spawnSync(process.execPath, [RUN_ACCEPT, bundle, '--repair', '--no-write'], {
        cwd: ROOT, encoding: 'utf8', env: { ...process.env, DSH_HOME: join(dir, 'home') },
      })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('互斥')
      expect(readFileSync(join(bundle, 'delivered.json'), 'utf8')).toBe(delivered)
      expect(readFileSync(join(bundle, 'acceptance.md'), 'utf8')).toBe('# Acceptance\n')
    })
  })
})
