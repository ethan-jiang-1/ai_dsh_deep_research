// protocol-pbt.spec.ts — 4 类确定性 seed fast-check 属性测试（Codecs / Path & Ownership / Folds / MCP Bounds）。
// 全部使用显式 seed + 纯函数/公开门面导入（零 internal/、零网络、零子进程、零 as any/as unknown 强转）。
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'vitest'
import { researchRoles } from '../../../checks/lib/shared/roles.ts'
import {
  extractMarkdownOutline,
  extractMarkdownSection,
  paginateArtifactText,
} from '../../../mcp/src/bundle/index.ts'
import {
  computeRequestFingerprint,
  isContainedPath,
  parsePersistedJobRecord,
  sanitizeHostPaths,
} from '../../../mcp/src/jobs/index.ts'
import {
  artifactOwnerRestriction,
  isReadinessDeclarationTarget,
  validatePresentGuard,
  validateTeamToolGuard,
} from '../../../packages/deep-research-pack/src/guards/policy.ts'
import { planIndex, planIssuesOf } from '../../../packages/deep-research-pack/src/lib/plan/plan-index.ts'
import { finalPathOfWithin } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import {
  foldEvidenceMatrix,
  sourceTierBreakdownOf,
  type EvidenceCardSample,
} from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { parseFindingsOf, validateFindingsDocument } from '../../../packages/deep-research-pack/src/lib/run/findings-schema.ts'
import { parseLeadSections, validateLeadsDocument } from '../../../packages/deep-research-pack/src/lib/run/leads-schema.ts'
import {
  canonicalJsonString,
  designBodyOf,
  validateProtocol,
} from '../../../packages/deep-research-pack/src/lib/run/protocol-schema.ts'
import {
  parseClaims,
  parseVerdicts,
  validateVerdictsFile,
} from '../../../packages/deep-research-pack/src/lib/run/verdicts-schema.ts'
import {
  credentialValueProblem,
  evaluateCredentialStatus,
  extractEnvValue,
} from '../../../packages/deep-research-pack/src/lib/shared/credentials-parse.ts'
import { parseStrictJson } from '../../../packages/deep-research-pack/src/lib/shared/json-strict.ts'

const BASE_PROTOCOL = {
  schema: 1,
  version: 1,
  status: 'approved',
  created: '2026-12-29T00:00:00.000Z',
  approved_at: '2026-12-29T00:05:00.000Z',
  approval_basis: 'card',
  method: {
    id: '方案比较',
    kind: 'preset',
    library_name: null,
    library_fields_sha256: null,
    fields: { source: '官方文档', verify: '双源核验', report: '维度对比', limit: '范围有限' },
    adjustments: [],
  },
  source_scope: {
    families: ['official'],
    domains: [],
    exclude_domains: [],
    recency: '12m',
    language: ['zh'],
    authority: 'primary',
  },
  effort: {
    band: 'standard',
    band_v: 1,
    nodes_max: 12,
    cells_max: 8,
    waves_max: 6,
    allowed_depths: ['L1', 'L2'],
  },
  output: {
    shape: 'full_report',
    sections: ['decision'],
    length: null,
    format: 'md',
    audience: 'dev',
  },
  gates: {
    hitl1: 'protocol_projection',
    hitl2: 'review',
    evidence_threshold: 'B',
    critic: 'both',
    claim_verification: 'on',
  },
  deviations: [],
}

const escapeFirstCharAsUnicode = (key: string): string => {
  const first = key.charCodeAt(0)
  return `\\u${first.toString(16).padStart(4, '0')}${JSON.stringify(key.slice(1)).slice(1, -1)}`
}

const hasUnpairedSurrogate = (text: string): boolean => {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1)
      if (Number.isNaN(next) || next < 0xdc00 || next > 0xdfff) return true
      i += 1
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true
    }
  }
  return false
}

// =============================================================================
// Class 1: Codecs（json-strict / protocol-schema / verdicts-schema / credentials-parse）
// =============================================================================

test('PBT Class 1a: parseStrictJson roundtrips JSON values, accepts BOM, rejects duplicate & escaped duplicate keys, never throws', () => {
  fc.assert(
    fc.property(fc.jsonValue(), (value) => {
      const encoded = JSON.stringify(value)
      const roundtrip = parseStrictJson(encoded)
      const withBom = parseStrictJson(`\uFEFF${encoded}`)
      assert.equal(roundtrip.ok, true)
      assert.equal(withBom.ok, true)
      if (roundtrip.ok && withBom.ok) {
        assert.deepEqual(roundtrip.value, JSON.parse(encoded))
        assert.deepEqual(withBom.value, roundtrip.value)
      }
    }),
    { seed: 2026122901, numRuns: 100 },
  )

  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 16 }).filter(s => /^[A-Za-z][A-Za-z0-9_]*$/.test(s)),
      fc.jsonValue(),
      fc.jsonValue(),
      (key, first, second) => {
        const dupRaw = `{${JSON.stringify(key)}:${JSON.stringify(first)},${JSON.stringify(key)}:${JSON.stringify(second)}}`
        const dupRes = parseStrictJson(dupRaw)
        assert.equal(dupRes.ok, false)
        if (!dupRes.ok) assert.equal(dupRes.reason, 'duplicate_key')

        const escapedKey = `"${escapeFirstCharAsUnicode(key)}"`
        const nestedDup = `{"outer":{${JSON.stringify(key)}:${JSON.stringify(first)},${escapedKey}:${JSON.stringify(second)}}}`
        const nestedRes = parseStrictJson(nestedDup)
        assert.equal(nestedRes.ok, false)
        if (!nestedRes.ok) assert.equal(nestedRes.reason, 'duplicate_key')
      },
    ),
    { seed: 2026122902, numRuns: 80 },
  )

  fc.assert(
    fc.property(fc.string({ maxLength: 200 }), (raw) => {
      const res = parseStrictJson(raw)
      assert.ok(res.ok === true || res.reason === 'duplicate_key' || res.reason === 'syntax')
    }),
    { seed: 2026122903, numRuns: 100 },
  )
})

test('PBT Class 1b: protocol-schema canonical JSON idempotency, designBodyOf deviation invariance & invalid enum rejection', () => {
  assert.deepEqual(validateProtocol(BASE_PROTOCOL, 'exploratory_map').filter(f => f.level === 'red'), [])

  fc.assert(
    fc.property(
      fc.array(
        fc.record({
          dimension: fc.constantFrom('method', 'source_scope.recency', 'effort.band', 'output.shape'),
          from: fc.string({ minLength: 1, maxLength: 16 }).filter(s => s.trim() !== ''),
          to: fc.string({ minLength: 1, maxLength: 16 }).filter(s => s.trim() !== ''),
          why: fc.string({ minLength: 1, maxLength: 24 }).filter(s => s.trim() !== ''),
          authority: fc.constantFrom('user', 'library', 'method', 'type_default', 'system', 'lead'),
        }),
        { maxLength: 5 },
      ),
      (deviations) => {
        const mutated = { ...BASE_PROTOCOL, deviations }
        assert.deepEqual(designBodyOf(mutated), designBodyOf(BASE_PROTOCOL))
        const once = canonicalJsonString(mutated)
        const twice = canonicalJsonString(JSON.parse(once))
        assert.equal(twice, once)
        assert.equal(once.endsWith('\n'), true)
      },
    ),
    { seed: 2026122904, numRuns: 60 },
  )

  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 20 }).filter(s => !['draft', 'approved', 'superseded'].includes(s)),
      fc.string({ minLength: 1, maxLength: 20 }).filter(s => !['quick', 'standard', 'deep'].includes(s)),
      fc.string({ minLength: 1, maxLength: 20 }).filter(s => !['report', 'claim', 'both', 'none', 'light'].includes(s)),
      (badStatus, badBand, badCritic) => {
        const doc = {
          ...BASE_PROTOCOL,
          status: badStatus,
          effort: { ...BASE_PROTOCOL.effort, band: badBand },
          gates: { ...BASE_PROTOCOL.gates, critic: badCritic },
        }
        const reds = validateProtocol(doc, 'exploratory_map').filter(f => f.level === 'red')
        assert.ok(reds.length >= 1)
      },
    ),
    { seed: 2026122905, numRuns: 60 },
  )

  fc.assert(
    fc.property(fc.anything(), (noise) => {
      const findings = validateProtocol(noise, 'exploratory_map')
      assert.equal(Array.isArray(findings), true)
    }),
    { seed: 2026122906, numRuns: 80 },
  )
})

test('PBT Class 1c: verdicts-schema parseClaims/parseVerdicts/validateVerdictsFile reject malformed/invalid enums and roundtrip valid docs', () => {
  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 12 }).filter(s => /^[A-Z][A-Z0-9_-]*$/.test(s)),
      fc.string({ minLength: 1, maxLength: 40 }).filter(s => s.trim() !== ''),
      fc.constantFrom('supported', 'partially_supported', 'unsupported', 'unverifiable'),
      (claimId, claimText, verdict) => {
        const claimsText = JSON.stringify({
          version: 2,
          finalRef: 1,
          claims: [{ id: claimId, text: claimText, critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
        })
        const parsedClaims = parseClaims(claimsText)
        assert.equal(parsedClaims.problems.length, 0)
        assert.equal(parsedClaims.value?.claims[0]?.id, claimId)

        const rawItem = {
          claim_id: claimId,
          verdict,
          quote: 'supporting quote',
          reason: 'matches excerpt',
          rechecked_urls: [],
          source_tier_ok: true,
        }
        const verdictsText = JSON.stringify({
          version: 1,
          round: 1,
          batches: [{ session: 'child-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
          verdicts: [{ ...rawItem, batch: 0 }],
        })
        assert.equal(parseVerdicts(verdictsText).problems.length, 0)
        assert.equal(validateVerdictsFile(verdictsText, 1).length, 0)
      },
    ),
    { seed: 2026122907, numRuns: 60 },
  )

  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 20 }).filter(s => !['supported', 'partially_supported', 'unsupported', 'unverifiable'].includes(s)),
      (badVerdict) => {
        const rawItem = { claim_id: 'C1', verdict: badVerdict, quote: 'q', reason: 'r', rechecked_urls: [], source_tier_ok: true }
        const text = JSON.stringify({
          version: 1,
          round: 1,
          batches: [{ session: 'child-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
          verdicts: [{ ...rawItem, batch: 0 }],
        })
        assert.ok(validateVerdictsFile(text, 1).some(p => p.code === 'verdict-invalid'))
      },
    ),
    { seed: 2026122908, numRuns: 60 },
  )

  fc.assert(
    fc.property(fc.string({ maxLength: 200 }), (raw) => {
      assert.equal(Array.isArray(parseClaims(raw).problems), true)
      assert.equal(Array.isArray(parseVerdicts(raw).problems), true)
      assert.equal(Array.isArray(validateVerdictsFile(raw, 1)), true)
    }),
    { seed: 2026122909, numRuns: 80 },
  )
})

test('PBT Class 1d: credentials-parse roundtrips valid POSIX keys, rejects duplicate keys, never leaks secret values or throws', () => {
  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 18 }).filter(s => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s)),
      fc.string({ minLength: 8, maxLength: 28 }).filter(s => /^[A-Za-z0-9_-]+$/.test(s)),
      (key, secret) => {
        const yaml = `version: 1\nrefs:\n  ${key}: "${secret}"\n`
        const checked = credentialValueProblem(yaml, key)
        assert.equal(checked.invalid, undefined)
        assert.equal(checked.value, secret)

        const dupYaml = `version: 1\nrefs:\n  ${key}: "${secret}"\n  ${key}: "${secret}2"\n`
        assert.ok(credentialValueProblem(dupYaml, key).invalid !== undefined)

        const env = `export ${key}="${secret}" # inline comment\n`
        assert.equal(extractEnvValue(env, key), secret)

        const wideMode = evaluateCredentialStatus({
          key,
          credentialsPath: '/sandbox/.credentials.yaml',
          credentialsFile: { exists: true, mode: 0o644, text: yaml },
          envValue: secret,
          platform: 'darwin',
          envFiles: [],
        })
        assert.equal(wideMode.ok, false)
        assert.equal(wideMode.detail.includes(secret), false)
      },
    ),
    { seed: 2026122910, numRuns: 60 },
  )

  fc.assert(
    fc.property(fc.string({ maxLength: 180 }), (noise) => {
      const checked = credentialValueProblem(noise, 'DEEPSEEK_API_KEY')
      assert.ok(checked.value === null || typeof checked.value === 'string')
    }),
    { seed: 2026122911, numRuns: 80 },
  )
})

// =============================================================================
// Class 2: Path & Ownership（guards/policy.ts + finalPathOfWithin）
// =============================================================================

test('PBT Class 2: traversal paths (incl. spaced dirs & null bytes) and cross-role writes are always denied', () => {
  const safeSlugArb = fc.string({ minLength: 1, maxLength: 12 }).filter(s => /^[a-z0-9][a-z0-9_-]*$/.test(s))
  const evilDirArb = fc.constantFrom('../', '../evil dir/', '../../outside/', 'sub/../../evil dir/', '../a b c/')
  const cwd = '/workspace/research'
  const emptyIo = { existsSync: () => false, readTextSync: () => null }

  fc.assert(
    fc.property(evilDirArb, safeSlugArb, (prefix, slug) => {
      const escaped = `${prefix}drt_${slug}/final/v1.md`
      assert.equal(finalPathOfWithin(escaped, cwd), null)
      assert.equal(finalPathOfWithin(`${cwd}/${prefix}drt_${slug}/final/v1.md`, cwd), null)
      assert.equal(finalPathOfWithin(`drt_${slug}/final/v1.md\0.md`, cwd), null)

      const presentErr = validatePresentGuard({
        args: { files: [escaped] },
        cwd,
        workspaceRoot: cwd,
        io: emptyIo,
      })
      assert.ok(presentErr !== null)

      // Direct working draft final.md must never pass present guard.
      const draftErr = validatePresentGuard({
        args: { files: [`drt_${slug}/final.md`] },
        cwd,
        workspaceRoot: cwd,
        io: emptyIo,
      })
      assert.ok(draftErr !== null)
    }),
    { seed: 2026122912, numRuns: 80 },
  )

  fc.assert(
    fc.property(
      safeSlugArb,
      fc.constantFrom('final.md', 'final/v1.md', 'review/claims.json', 'review/verdicts-r1.json'),
      fc.constantFrom('review.md', 'review/readiness.json'),
      (slug, leadFile, criticFile) => {
        const leadPath = `drt_${slug}/${leadFile}`
        const criticPath = `drt_${slug}/${criticFile}`
        assert.ok(artifactOwnerRestriction(leadPath, cwd, { isCritic: true, isTopLevelLead: false }, cwd) !== null)
        assert.equal(artifactOwnerRestriction(leadPath, cwd, { isCritic: false, isTopLevelLead: true }, cwd), null)
        assert.ok(artifactOwnerRestriction(criticPath, cwd, { isCritic: false, isTopLevelLead: true }, cwd) !== null)
        assert.equal(artifactOwnerRestriction(criticPath, cwd, { isCritic: true, isTopLevelLead: false }, cwd), null)
        assert.equal(isReadinessDeclarationTarget(`drt_${slug}/review/readiness.json`, cwd, cwd), true)
      },
    ),
    { seed: 2026122913, numRuns: 60 },
  )

  fc.assert(
    fc.property(
      fc.constantFrom('research-worker', 'research-wave', 'method-editor'),
      fc.constantFrom('team_task_create', 'team_task_update', 'wait_agent'),
      fc.boolean(),
      (preset, toolName, isSubagent) => {
        assert.ok(validateTeamToolGuard({ toolName, preset, isSubagent }) !== null)
      },
    ),
    { seed: 2026122914, numRuns: 40 },
  )

  const roles = researchRoles(resolve(dirname(fileURLToPath(import.meta.url)), '../../..'))
  const [firstRole, ...restRoles] = roles
  assert.ok(firstRole !== undefined && roles.length >= 4, '防空语料：researchRoles 不应为空')
  fc.assert(
    fc.property(
      fc.constantFrom(firstRole, ...restRoles),
      fc.constantFrom('ask_user_question', 'create_goal', 'present', 'wait_agent'),
      (preset, toolName) => {
        assert.ok(validateTeamToolGuard({ toolName, preset, isSubagent: true }) !== null)
      },
    ),
    { seed: 2026122915, numRuns: 40 },
  )
})

// =============================================================================
// Class 3: Folds（evidence-matrix / leads-schema / findings-schema / plan-index）
// =============================================================================

test('PBT Class 3a: foldEvidenceMatrix is idempotent, CRLF/LF invariant, prototype-safe, and preserves accounting totals', () => {
  const topicIds = ['T1', 'T2', 'constructor', 'toString', '__proto__']
  const cardArb = fc.record({
    name: fc.string({ minLength: 1, maxLength: 10 }).filter(s => /^[a-z0-9]+$/.test(s)).map(s => `${s}.md`),
    quality: fc.constantFrom('A', 'B', 'C', 'D'),
    tier: fc.constantFrom('primary', 'secondary', 'tertiary', 'weak'),
    lens: fc.constantFrom('official', 'quant', 'academic'),
    supports: fc.constantFrom(...topicIds),
  })
  const topicsTextLf = '## T1: Alpha\n- scope_role: primary\n- lenses: [official, quant]\n## T2: Beta\n- scope_role: secondary\n- lenses: [academic]\n'
  const topicsTextCrlf = topicsTextLf.replaceAll('\n', '\r\n')

  fc.assert(
    fc.property(fc.array(cardArb, { maxLength: 10 }), (specs) => {
      const toCards = (eol: '\n' | '\r\n'): EvidenceCardSample[] => specs.map(spec => ({
        name: spec.name,
        state: 'ok',
        text: [
          '---',
          'source_url: https://example.org/doc',
          'retrieved_at: 2026-12-29',
          `quality: ${spec.quality}`,
          'found_by: analyst',
          `supports: ${spec.supports}`,
          `lens: ${spec.lens}`,
          `source_tier: ${spec.tier}`,
          'publisher: example.org',
          '---',
          '',
          '# Card Title',
          '',
          '## 原文摘录',
          '> Quote line.',
          '',
        ].join(eol),
      }))
      const lfFirst = foldEvidenceMatrix({ topicsState: 'ok', topicsText: topicsTextLf, evidenceState: 'ok', cards: toCards('\n') })
      const lfSecond = foldEvidenceMatrix({ topicsState: 'ok', topicsText: topicsTextLf, evidenceState: 'ok', cards: toCards('\n') })
      const crlf = foldEvidenceMatrix({ topicsState: 'ok', topicsText: topicsTextCrlf, evidenceState: 'ok', cards: toCards('\r\n') })

      assert.deepEqual(lfFirst, lfSecond)
      assert.deepEqual(crlf, lfFirst)
      const countedCards = lfFirst.validCards + lfFirst.invalidCards
        + lfFirst.emptyCards + lfFirst.unreadableCards + lfFirst.gapCards
      assert.equal(countedCards, specs.length)
      const tierSum = Object.values(lfFirst.byTier).reduce((sum, n) => sum + n, 0)
      const qualitySum = Object.values(lfFirst.byQuality).reduce((sum, n) => sum + n, 0)
      assert.equal(tierSum, lfFirst.validCards)
      assert.equal(qualitySum, lfFirst.validCards)
      assert.equal(sourceTierBreakdownOf(lfFirst.byTier).total, lfFirst.validCards)
    }),
    { seed: 2026122916, numRuns: 60 },
  )
})

test('PBT Class 3b: leads, findings, and planIndex folds are CRLF/LF invariant, idempotent, and total on arbitrary text', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 5 }),
      fc.constantFrom('建议挖深', '已排除（范围外）', '建议深挖'),
      (count, status) => {
        const blocks = Array.from({ length: count }, (_, idx) => [
          `## 方向 ${idx + 1}`,
          `- 状态: ${status}`,
          '- 支持来源: example.org（A）',
          '- 关键线索: 官方披露',
          `- 建议 owner: analyst (T${idx + 1})`,
        ].join('\n'))
        const lf = `${blocks.join('\n\n')}\n`
        const crlf = lf.replaceAll('\n', '\r\n')
        assert.deepEqual(parseLeadSections(crlf), parseLeadSections(lf))
        assert.deepEqual(validateLeadsDocument(crlf), validateLeadsDocument(lf))
        assert.deepEqual(validateLeadsDocument(lf), validateLeadsDocument(lf))
      },
    ),
    { seed: 2026122917, numRuns: 50 },
  )

  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 4 }),
      fc.constantFrom('supported', 'insufficient', 'needs_search'),
      (count, gap) => {
        const blocks = Array.from({ length: count }, (_, idx) => [
          `## F${idx + 1}: 结论 ${idx + 1}`,
          `- gap: ${gap}`,
          `- 支撑证据: ${gap === 'supported' ? 'evidence/e1.md' : '无'}`,
          '- lenses: [official]',
          '- lens_gaps: [quant]',
        ].join('\n'))
        const lf = `${blocks.join('\n\n')}\n`
        const crlf = lf.replaceAll('\n', '\r\n')
        assert.deepEqual(parseFindingsOf(crlf), parseFindingsOf(lf))
        assert.deepEqual(validateFindingsDocument(crlf), validateFindingsDocument(lf))
      },
    ),
    { seed: 2026122918, numRuns: 50 },
  )

  fc.assert(
    fc.property(fc.integer({ min: 1, max: 5 }), (count) => {
      const rows = Array.from({ length: count }, (_, idx) => {
        const id = `W${idx + 1}.1`
        const dep = idx === 0 ? '—' : `W${idx}.1`
        return `| ${id} | — | active | broad-scan | q${idx + 1} | scout | ${dep} | out | acc | 1 | L1 | t${idx + 1} |`
      })
      const lf = [
        '# Plan（v1）',
        '| id | parent | lifecycle | kind | question | ownerRole | deps | output | acceptance | budget | depth | taskId |',
        '|---|---|---|---|---|---|---|---|---|---|---|---|',
        ...rows,
        '',
      ].join('\n')
      const crlf = lf.replaceAll('\n', '\r\n')
      const a = planIndex(lf)
      const b = planIndex(crlf)
      assert.equal(a.nodes.length, count)
      assert.equal(b.nodes.length, a.nodes.length)
      assert.deepEqual(planIssuesOf(b), planIssuesOf(a))
      assert.deepEqual(planIssuesOf(a), [])
    }),
    { seed: 2026122919, numRuns: 40 },
  )

  fc.assert(
    fc.property(fc.string({ maxLength: 240 }), (noise) => {
      const idx = planIndex(noise)
      assert.equal(Array.isArray(idx.nodes), true)
      assert.equal(Array.isArray(planIssuesOf(idx)), true)
    }),
    { seed: 2026122920, numRuns: 80 },
  )
})

// =============================================================================
// Class 4: MCP Bounds（fingerprint / sanitizeHostPaths / paginate / outline / job-persistence）
// =============================================================================

test('PBT Class 4a: MCP fingerprint is deterministic, trimmed, key-order invariant, and sanitizeHostPaths preserves https URLs', () => {
  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 60 }).filter(s => s.trim() !== ''),
      fc.string({ maxLength: 60 }),
      fc.constantFrom('auto_all', 'auto_hitl1_only', 'interactive_bridge'),
      fc.string({ minLength: 1, maxLength: 12 }).filter(s => /^[a-z]+$/.test(s)),
      fc.string({ minLength: 1, maxLength: 12 }).filter(s => /^[a-z]+$/.test(s)),
      (topic, context, hitlMode, method, language) => {
        const fp1 = computeRequestFingerprint({
          topic,
          context,
          hitlMode,
          preferences: { method, language },
        })
        const fp2 = computeRequestFingerprint({
          topic: `  ${topic}  `,
          context: `\t${context}\n`,
          hitlMode,
          preferences: { language, method },
        })
        assert.equal(fp1, fp2)
        assert.match(fp1, /^[0-9a-f]{64}$/)
      },
    ),
    { seed: 2026122921, numRuns: 80 },
  )

  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 16 }).filter(s => /^[a-z0-9-]+$/.test(s)),
      fc.string({ minLength: 1, maxLength: 16 }).filter(s => /^[a-z0-9-]+$/.test(s)),
      (hostSeg, userSeg) => {
        const url = `https://${hostSeg}.example.org/report`
        const raw = `failed reading /private/${userSeg}/secret.md while fetching ${url}`
        const scrubbed = sanitizeHostPaths(raw)
        assert.equal(scrubbed.includes(`/private/${userSeg}/secret.md`), false)
        assert.equal(scrubbed.includes('<path>'), true)
        assert.equal(scrubbed.includes(url), true)
      },
    ),
    { seed: 2026122922, numRuns: 60 },
  )
})

test('PBT Class 4b: paginateArtifactText enforces bounds, forward progress, UTF-16 surrogate integrity, and lossless reconstruction', () => {
  const unicodeChunkArb = fc.constantFrom(
    'a', '中', '研', '🚀', '🧪', '\n', '# 标题\n', '😀👍', 'é',
  )
  const textArb = fc.array(unicodeChunkArb, { minLength: 0, maxLength: 400 }).map(parts => parts.join(''))

  fc.assert(
    fc.property(
      textArb,
      fc.integer({ min: -50, max: 500 }),
      fc.integer({ min: 1, max: 1200 }),
      (fullText, offset, maxChars) => {
        const safeMax = Math.max(256, Math.min(60_000, Math.trunc(maxChars)))
        const page = paginateArtifactText({
          fullText,
          offset,
          maxChars,
          jobId: 'drj_pbt_01',
          view: 'full',
          artifact: 'final',
          resourceUri: 'dr://jobs/drj_pbt_01/final',
        })
        assert.ok(page.offset >= 0 && page.offset <= page.totalChars)
        assert.equal(page.totalChars, fullText.length)
        assert.ok(page.returnedChars >= 0 && page.returnedChars <= page.totalChars - page.offset)
        assert.ok(page.content.length <= safeMax)
        if (page.hasMore) {
          assert.ok(page.nextOffset !== null && page.nextOffset > page.offset && page.nextOffset < page.totalChars)
        } else {
          assert.equal(page.nextOffset, null)
        }
        const slice = fullText.slice(page.offset, page.offset + page.returnedChars)
        assert.equal(hasUnpairedSurrogate(slice), false)
      },
    ),
    { seed: 2026122923, numRuns: 100 },
  )

  // Sequential pagination walk must reconstruct exact fullText without dropping or duplicating characters.
  fc.assert(
    fc.property(
      fc.array(unicodeChunkArb, { minLength: 100, maxLength: 600 }).map(parts => parts.join('')),
      fc.integer({ min: 256, max: 512 }),
      (fullText, maxChars) => {
        let cursor = 0
        let reconstructed = ''
        for (let step = 0; step < 30; step += 1) {
          const page = paginateArtifactText({
            fullText,
            offset: cursor,
            maxChars,
            jobId: 'drj_walk_01',
            view: 'full',
            artifact: 'final',
            resourceUri: 'dr://jobs/drj_walk_01/final',
          })
          reconstructed += fullText.slice(page.offset, page.offset + page.returnedChars)
          if (!page.hasMore || page.nextOffset === null) break
          cursor = page.nextOffset
        }
        assert.equal(reconstructed, fullText)
      },
    ),
    { seed: 2026122924, numRuns: 40 },
  )
})

test('PBT Class 4c: extractMarkdownOutline/Section and parsePersistedJobRecord/isContainedPath are bounded and fail-closed', () => {
  fc.assert(
    fc.property(fc.string({ maxLength: 400 }), fc.string({ maxLength: 24 }), (markdown, query) => {
      const outlineLf = extractMarkdownOutline(markdown.replaceAll('\r\n', '\n'))
      const outlineCrlf = extractMarkdownOutline(markdown.replaceAll('\r\n', '\n').replaceAll('\n', '\r\n'))
      assert.ok(outlineLf.length <= 40)
      assert.deepEqual(outlineCrlf, outlineLf)
      const section = extractMarkdownSection(markdown, query)
      assert.ok(section === null || typeof section === 'string')
      if (query.trim() === '') assert.equal(section, null)
    }),
    { seed: 2026122925, numRuns: 80 },
  )

  const root = mkdtempSync(join(tmpdir(), 'dr-pbt-job-'))
  try {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const parsed = parsePersistedJobRecord(raw, 'drj_valid_01', root)
        if (parsed !== null) {
          assert.equal(parsed.jobId, 'drj_valid_01')
          assert.equal(isContainedPath(root, parsed.workspaceDir), true)
        }
      }),
      { seed: 2026122926, numRuns: 80 },
    )
    assert.equal(isContainedPath(root, join(root, '..', 'escape')), false)
    assert.equal(isContainedPath(root, `${root}\0bad`), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
