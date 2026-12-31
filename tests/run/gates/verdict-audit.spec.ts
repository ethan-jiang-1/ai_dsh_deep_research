// 负例留证 2026-11-13：BUG-157（session-missing 只 warning）
// 负例留证 2026-11-13：BUG-158（review-missing 只 warning）
// 负例留证 2026-11-13：BUG-159（claims evidence/topics 不盘上对账）
// verdict-audit —— claim 级裁决判据的 keyless 回归（契约 = `_backlog/_archived/research/quality-loop/
// 2026-11-10-verdict-contract.md` §5；实现 = `checks/lib/gates/verdict-audit-core.ts`）。
//
// 覆盖形状：绿基线 + 每条红判据各一例（负例即反证：删掉对应断言/放宽判据，这些用例会变绿）。
// 另外把 `content/templates/run/claims.json|verdicts.json`（写者契约）钉到解析面——模板键集合
// 与 core 的接受键漂移即红（模板不是第三份规格，是同一 schema 的编码）。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'vitest'
import { researchRoles } from '../../../checks/lib/shared/roles.ts'
import { fileURLToPath } from 'node:url'
import {
  auditClaimVerdicts,
  CLAIMS_CONTRACT_DATE,
  lightClaimsProblems,
  MAX_ROUNDS,
  normalizeVerbatim,
  parseClaims,
  parseSessionFacts,
  parseVerdicts,
  sha256Text,
  stripCitations,
  requiresClaimCoverage,
} from '../../../checks/lib/gates/verdict-audit-core.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const TEMPLATES = join(ROOT, 'packages', 'deep-research-pack', 'content', 'templates', 'run')

const CLAIM_TEXT = 'X 在 2026 年降到 0.28 美元'
const FINAL = `# 报告\n\n${CLAIM_TEXT}。[来源: evidence/a.md]\n\nY 的份额是 40%。\n`
const C1 = { id: 'C1', text: CLAIM_TEXT, critical: true, urls: ['https://a.example/x'] }
const C2 = { id: 'C2', text: 'Y 的份额是 40%', critical: false }
const ITEM = { claim_id: 'C1', verdict: 'supported', quote: '0.28 美元', reason: '原文一致', rechecked_urls: ['https://a.example/x'], source_tier_ok: true }

const rawOf = (items: ReadonlyArray<Record<string, unknown>>): string => JSON.stringify(items)
const withBatch = (item: Record<string, unknown>, batch = 0): Record<string, unknown> => ({ ...item, batch })
const claimsTextOf = (claims: ReadonlyArray<Record<string, unknown>> = [C1, C2], finalRef = 1): string =>
  JSON.stringify({ version: 2, finalRef, claims })

interface VerdictsTextOptions {
  round?: number
  raw?: string
  verdicts?: ReadonlyArray<Record<string, unknown>> | undefined
  session?: string
  preset?: string
  depth?: number
}

const verdictsTextOf = ({ round = 1, raw = rawOf([ITEM]), verdicts = [withBatch(ITEM)], session = 's1', preset = 'critic', depth = 1 }: VerdictsTextOptions = {}): string => JSON.stringify({
  version: 1,
  round,
  batches: [{ session, preset, depth, raw }],
  verdicts,
})

type AuditInput = NonNullable<Parameters<typeof auditClaimVerdicts>[0]>
type SessionFact = NonNullable<AuditInput['sessions']>[string]

interface AuditProblem {
  code: string
  detail: string
}

interface AuditStats {
  applicable: boolean
  claims: number
  critical: number
  rounds: number
  verdicts: number
  covered: number
  unverified: number
  unsupported: number
  claimsSha256: string | null
  verdictsSha256: Array<{ round: number; sha256: string }>
}

interface AuditResult {
  problems: AuditProblem[]
  warnings: AuditProblem[]
  stats: AuditStats
}

interface ParsedVerdictsResult {
  value: {
    round: number
    batches: Array<{ session: string; preset: string; depth: number; raw: string }>
    verdicts: Array<{
      claim_id: string
      batch: number
      verdict: string
      quote: string
      reason: string
      rechecked_urls: string[]
      source_tier_ok: boolean | undefined
    }>
  } | null
  problems: AuditProblem[]
}

interface ClaimFixture {
  id: string
  text: string
  critical?: boolean
  topics?: string[]
  evidence?: string[]
  urls?: string[]
}

interface ClaimsDocFixture {
  version: number
  finalRef: number
  claims: ClaimFixture[]
  critical_exemption?: string
}

const runAudit = auditClaimVerdicts as (input: AuditInput) => AuditResult
const parseVerdictsTyped = parseVerdicts as (text: string) => ParsedVerdictsResult

interface FixtureOverrides {
  raw?: string
  round?: number
  session?: string
  preset?: string
  depth?: number
  claims?: ReadonlyArray<Record<string, unknown>>
  claimsText?: string | null
  rounds?: Array<{ round: number; text: string }>
  verdicts?: ReadonlyArray<Record<string, unknown>>
  finalVersion?: number | null
  finalText?: string | null
  reviewText?: string | null
  readinessPass?: boolean | null
  required?: boolean
  sessions?: Record<string, SessionFact>
  assistantTexts?: string[]
  toolNames?: string[]
}

/**
 * @param overrides 覆盖项：raw/verdicts/assistantTexts/rounds/required 等。
 */
function fixture(overrides: FixtureOverrides = {}): AuditInput {
  const raw = overrides.raw ?? rawOf([ITEM])
  const round = overrides.round ?? 1
  const session = overrides.session ?? 's1'
  const preset = overrides.preset ?? 'critic'
  const depth = overrides.depth ?? 1
  const claimsText = 'claimsText' in overrides && overrides.claimsText !== undefined
    ? overrides.claimsText
    : claimsTextOf(overrides.claims)
  const rounds = overrides.rounds ?? [{
    round,
    text: verdictsTextOf({ round, raw, verdicts: overrides.verdicts, session, preset, depth }),
  }]
  return {
    required: overrides.required ?? true,
    claimsText,
    rounds,
    finalVersion: 'finalVersion' in overrides && overrides.finalVersion !== undefined ? overrides.finalVersion : 1,
    finalText: 'finalText' in overrides && overrides.finalText !== undefined ? overrides.finalText : FINAL,
    reviewText: 'reviewText' in overrides && overrides.reviewText !== undefined
      ? overrides.reviewText
      : `## readiness: PASS\n\n当前裁决 = verdicts-r${round}.json\n`,
    readinessPass: 'readinessPass' in overrides && overrides.readinessPass !== undefined ? overrides.readinessPass : null,
    sessions: overrides.sessions ?? {
      [session]: {
        preset,
        depth,
        parentSession: 'lead-session',
        assistantTexts: overrides.assistantTexts ?? [raw],
        toolNames: overrides.toolNames ?? ['read', 'web_fetch'],
      },
    },
  }
}

const codes = (result: AuditResult): string[] => result.problems.map(p => p.code)
const warnCodes = (result: AuditResult): string[] => result.warnings.map(w => w.code)

test('绿基线：claim 表在 final 里、critical 有结论性裁决、child 原文逐字一致、验证者没写盘', () => {
  const result = runAudit(fixture())
  assert.deepEqual(result.problems, [], JSON.stringify(result.problems))
  assert.equal(result.stats.claims, 2)
  assert.equal(result.stats.critical, 1)
  assert.equal(result.stats.covered, 1)
  assert.equal(result.stats.claimsSha256, sha256Text(claimsTextOf()))
})

test('旧 bundle / quick_factual：缺工件不判红，只打 legacy-not-applicable', () => {
  const result = runAudit({ required: false, claimsText: null, rounds: [] })
  assert.deepEqual(result.problems, [])
  assert.ok(warnCodes(result).includes('legacy-not-applicable'))
  assert.equal(result.stats.applicable, false)
})

test('新契约 run 缺 claims.json → no-claims', () => {
  const result = auditClaimVerdicts(fixture({ claimsText: null }))
  assert.ok(codes(result).includes('no-claims'))
})

test('有 claims 没裁决 → no-verdicts', () => {
  const result = auditClaimVerdicts(fixture({ rounds: [] }))
  assert.ok(codes(result).includes('no-verdicts'))
})

test('claim 不是 final 原句 → claim-not-in-final', () => {
  const result = auditClaimVerdicts(fixture({ claims: [C1, { ...C2, text: 'Y 的份额是 41%' }] }))
  assert.ok(codes(result).includes('claim-not-in-final'))
})

test('claim 表对的是旧稿 → claims-stale', () => {
  const result = auditClaimVerdicts(fixture({ finalVersion: 2 }))
  assert.ok(codes(result).includes('claims-stale'))
})

test('critical 没有裁决 → coverage-gap', () => {
  const raw = rawOf([])
  const result = auditClaimVerdicts(fixture({ raw, verdicts: [] }))
  assert.ok(codes(result).includes('coverage-gap'))
})

test('critical 判 unverifiable 而 review 写 PASS → pass-with-unverified（不能写成带缺口的 PASS）', () => {
  const item = { ...ITEM, verdict: 'unverifiable', quote: undefined, rechecked_urls: [] }
  const raw = rawOf([item])
  const result = auditClaimVerdicts(fixture({ raw, verdicts: [withBatch(item)] }))
  const found = codes(result)
  assert.ok(found.includes('pass-with-unverified'))
  assert.ok(warnCodes(result).includes('unverified-critical'))
})

test('critical 判 unsupported 而 review 写 PASS → pass-with-unsupported', () => {
  const item = { ...ITEM, verdict: 'unsupported', quote: undefined, reason: '原文只说了 0.30', rechecked_urls: [] }
  const raw = rawOf([item])
  const result = auditClaimVerdicts(fixture({ raw, verdicts: [withBatch(item)] }))
  assert.ok(codes(result).includes('pass-with-unsupported'))
})

test('verdict 值不是四值（含尾空格）→ verdict-invalid', () => {
  const item = { ...ITEM, verdict: 'supported ' }
  const raw = rawOf([item])
  const result = auditClaimVerdicts(fixture({ raw, verdicts: [withBatch(item)] }))
  assert.ok(codes(result).includes('verdict-invalid'))
})

test('supported 缺 quote → verdict-invalid', () => {
  const item = { ...ITEM, quote: '' }
  const raw = rawOf([item])
  const result = auditClaimVerdicts(fixture({ raw, verdicts: [withBatch(item)] }))
  assert.ok(codes(result).includes('verdict-invalid'))
})

test('claim 带 URL 而 supported 没记 rechecked_urls → verdict-invalid', () => {
  const item = { ...ITEM, rechecked_urls: [] }
  const raw = rawOf([item])
  const result = auditClaimVerdicts(fixture({ raw, verdicts: [withBatch(item)] }))
  assert.ok(codes(result).includes('verdict-invalid'))
})

test('空 raw 批次 → empty-batch（与 review_record_verdicts 同源）', () => {
  const result = auditClaimVerdicts(fixture({ raw: '[]', verdicts: [] }))
  assert.ok(codes(result).includes('empty-batch'))
})

test('解析投影与 raw 原文不一致（手改表）→ raw-reparse', () => {
  const result = auditClaimVerdicts(fixture({ verdicts: [{ ...withBatch(ITEM), quote: '改过的引文' }] }))
  assert.ok(codes(result).includes('raw-reparse'))
})

// 2026-11-11 P4 实测：critic child 常把 JSON 数组包在 ```json 围栏里。raw 仍是逐字原文，
// 解析只剥一层围栏；不能因为围栏把「原文一致」放宽——raw 与 child 正文仍逐字比。
test('raw 带 ```json 围栏：剥围栏解析、raw 仍按原文与 child 正文比对（绿）', () => {
  const fenced = `\`\`\`json\n${rawOf([ITEM])}\n\`\`\``
  const result = auditClaimVerdicts(fixture({ raw: fenced, assistantTexts: [fenced] }))
  assert.deepEqual(result.problems, [], JSON.stringify(result.problems))
})

// 负例留证 2026-12-01：BUG-493——lead 汇编把 child 终文的 pretty JSON 重排成单行（not-verbatim）、
// 再把 reason 缩写改写进投影（raw-reparse）：真实 run drt_gaming-gpu-flagship-pick 两轮实抓形态。
// 红配方：verbatimMatches 改成「解析等价即算逐字」或 projectVerdict 删 reason 字段 → 本例变绿即放宽。
// 负例留证 2026-12-01：BUG-501——声明件 invalid 使 readinessPass=false 而 review.md 终局行可读时，
// 旧实现打出「判定行不被认」误诊 warn（把人引去改判定行写法）。红配方：把 terminalReadable 判据
// 去掉（回到只看 passClaimed）→ 本例红。
test('BUG-501：声明 invalid（readinessPass=false）但终局判定行可读 → 不打 readiness-unparsed 误诊', () => {
  const result = auditClaimVerdicts(fixture({
    readinessPass: false,
    reviewText: '## readiness（终局）: PASS\n',
  }))
  const warns = result.warnings.map(w => w.code)
  assert.ok(!warns.includes('readiness-unparsed'), '终局行可读时不得指错方向')
})

test('BUG-501 负控：终局判定行确实读不出（散文里提 PASS 但不成行）→ 仍打 readiness-unparsed', () => {
  const result = auditClaimVerdicts(fixture({
    readinessPass: null,
    reviewText: '## 结论\n\n正文提了一句 readiness: PASS（历史轮引用），但没有行首终局判定行。\n',
  }))
  assert.ok(result.warnings.map(w => w.code).includes('readiness-unparsed'))
})

test('BUG-493：child 原文 / raw / 投影三向漂移（raw 改写 + 投影再缩写）→ not-verbatim + raw-reparse 双红', () => {
  // 真实 r1 形态：child 终文（pretty，reason=原判）→ 落盘 raw 被改写重排（reason=改写一）→
  // 投影再缩写（reason=改写二）。注意：纯重排（解析等价）是合同允许形态（normalizeVerbatim 家族），
  // 只有内容改写才咬。
  const childText = JSON.stringify([ITEM], null, 2)
  const editedRaw = rawOf([{ ...ITEM, reason: '数值链成立（改写一）' }])
  const result = auditClaimVerdicts(fixture({
    raw: editedRaw,
    assistantTexts: [childText],
    verdicts: [{ ...withBatch(ITEM), reason: '数值链成立（缩写二）' }],
  }))
  assert.ok(codes(result).includes('not-verbatim'), 'raw 与 child 内容不一致——原文落盘不许改写')
  assert.ok(codes(result).includes('raw-reparse'), '投影与 raw 不一致——六字段须从 raw 重解析')
})

test('raw 带围栏但投影被改 → raw-reparse（围栏不是放宽投影的借口）', () => {
  const fenced = `\`\`\`json\n${rawOf([ITEM])}\n\`\`\``
  const result = auditClaimVerdicts(fixture({
    raw: fenced,
    assistantTexts: [fenced],
    verdicts: [{ ...withBatch(ITEM), reason: '改过的理由' }],
  }))
  assert.ok(codes(result).includes('raw-reparse'))
})

test('raw 带围栏而 child 正文没有围栏 → not-verbatim（原文比对不吃围栏归一）', () => {
  const fenced = `\`\`\`json\n${rawOf([ITEM])}\n\`\`\``
  const result = auditClaimVerdicts(fixture({ raw: fenced, assistantTexts: [rawOf([ITEM])] }))
  assert.ok(codes(result).includes('not-verbatim'))
  assert.ok(!codes(result).includes('raw-reparse'), '围栏本身可解析，不该误报 raw-reparse')
})

test('围栏内不是可解析 JSON → raw-reparse', () => {
  const bad = '```json\n[not json]\n```'
  const result = auditClaimVerdicts(fixture({ raw: bad, assistantTexts: [bad] }))
  assert.ok(codes(result).includes('raw-reparse'))
})

test('裁决指向不存在的 claim → verdict-orphan；batch 越界 → batch-orphan', () => {
  const item = { ...ITEM, claim_id: 'C9' }
  const raw = rawOf([item])
  const orphan = auditClaimVerdicts(fixture({ raw, verdicts: [withBatch(item)] }))
  assert.ok(codes(orphan).includes('verdict-orphan'))
  const batch = auditClaimVerdicts(fixture({ raw: rawOf([ITEM]), verdicts: [withBatch(ITEM, 5)] }))
  assert.ok(codes(batch).includes('batch-orphan'))
})

test('review.md 没引用最新一轮 → review-round-ref', () => {
  const result = auditClaimVerdicts(fixture({ reviewText: 'readiness: PASS\n' }))
  assert.ok(codes(result).includes('review-round-ref'))
})

test('轮次超上限 → rounds-exceeded；缺 r1 → no-round-1；重复轮 → duplicate-round', () => {
  const third = auditClaimVerdicts(fixture({ rounds: [{ round: 3, text: verdictsTextOf({ round: 3 }) }] }))
  assert.ok(codes(third).includes('rounds-exceeded'))
  assert.ok(codes(third).includes('no-round-1'))
  const dup = auditClaimVerdicts(fixture({ rounds: [{ round: 1, text: verdictsTextOf() }, { round: 1, text: verdictsTextOf() }] }))
  assert.ok(codes(dup).includes('duplicate-round'))
  assert.equal(MAX_ROUNDS, 2)
})

test('child 会话 preset 不符 → session-preset；不是独立 child → session-depth', () => {
  const preset = auditClaimVerdicts(fixture({
    sessions: { s1: { preset: 'scout', depth: 1, parentSession: 'lead-session', assistantTexts: [rawOf([ITEM])], toolNames: [] } },
  }))
  assert.ok(codes(preset).includes('session-preset'))
  const depth = auditClaimVerdicts(fixture({ depth: 0 }))
  assert.ok(codes(depth).includes('session-depth'))
  const noParent = auditClaimVerdicts(fixture({ sessions: { s1: { preset: 'critic', depth: 1, parentSession: null, assistantTexts: [rawOf([ITEM])], toolNames: [] } } }))
  assert.ok(codes(noParent).includes('session-depth'))
})

test('验证者调过 multiedit → verifier-wrote（与 pack WRITE_TOOLS 单一正本）', () => {
  const result = auditClaimVerdicts(fixture({ toolNames: ['read', 'multiedit'] }))
  assert.ok((result.problems as readonly AuditProblem[]).some(problem => problem.code === 'verifier-wrote'), JSON.stringify(result.problems))
})

test('验证者调过 write/edit/apply_patch/bash/pwsh → verifier-wrote', () => {
  for (const tool of ['write', 'edit', 'apply_patch', 'bash', 'pwsh']) {
    const result = auditClaimVerdicts(fixture({ toolNames: ['read', tool] }))
    assert.ok(codes(result).includes('verifier-wrote'), `tool=${tool} 必须命中 verifier-wrote`)
  }
})

test('裁决正文不是 child 原文 → not-verbatim', () => {
  const raw = rawOf([{ ...ITEM, reason: '另一份正文' }])
  const result = auditClaimVerdicts(fixture({ raw, verdicts: [withBatch({ ...ITEM, reason: '另一份正文' })], assistantTexts: [rawOf([ITEM])] }))
  assert.ok(codes(result).includes('not-verbatim'))
})

test('复验轮拿早期正文冒充后一轮 → not-verbatim（原文一致跨轮单调向后）', () => {
  const round1 = rawOf([ITEM])
  const round2 = rawOf([{ ...ITEM, reason: '复验后的正文' }])
  const result = auditClaimVerdicts(fixture({
    rounds: [
      { round: 1, text: verdictsTextOf({ round: 1, raw: round1 }) },
      { round: 2, text: verdictsTextOf({ round: 2, raw: round1 }) },
    ],
    assistantTexts: [round1, round2],
    reviewText: 'readiness: PASS\n\n见 verdicts-r2.json\n',
  }))
  assert.ok(codes(result).includes('not-verbatim'))
})

test('BUG-157 交付期会话日志不可读 → session-missing 红（不假装核过原文）', () => {
  const result = auditClaimVerdicts(fixture({ sessions: {} }))
  assert.ok(codes(result).includes('session-missing'))
})

test('claim 表没有 critical → no-critical 红；带 critical_exemption 才降为警告（BUG-275）', () => {
  const noCritical = [{ ...C1, critical: false }, C2]
  const result = runAudit(fixture({ claims: noCritical }))
  assert.ok(codes(result).includes('no-critical'))
  const exempt = JSON.parse(claimsTextOf(noCritical)) as ClaimsDocFixture
  exempt.critical_exemption = '本 run 全部为事实性核对，无 critical 结论'
  const waived = runAudit(fixture({ claimsText: JSON.stringify(exempt) }))
  assert.ok(!codes(waived).includes('no-critical'))
  assert.ok(warnCodes(waived).includes('no-critical'))
})

test('final 不可读：交付态 required=true → final-missing 红；非交付态 → 警告', () => {
  const delivery = auditClaimVerdicts(fixture({ finalText: null }))
  assert.ok(codes(delivery).includes('final-missing'), 'required=true 时缺终稿必须红（BUG-808）')
  const light = auditClaimVerdicts(fixture({ finalText: null, required: false }))
  assert.deepEqual(light.problems, [])
  assert.ok(warnCodes(light).includes('final-missing'))
})

test('claims 形状错误：未知字段 / 重复 id / 非对象顶层 → claims-invalid', () => {
  assert.ok(parseClaims(JSON.stringify({ version: 2, finalRef: 1, claims: [{ ...C1, extra: 1 }] })).problems.some(p => p.code === 'claims-invalid'))
  assert.ok(parseClaims(claimsTextOf([C1, { ...C2, id: 'C1' }])).problems.some(p => p.code === 'claims-invalid'))
  assert.ok(parseClaims('[]').problems.some(p => p.code === 'claims-invalid'))
  assert.ok(parseClaims('{').problems.some(p => p.code === 'claims-invalid'))
  // BUG-350 的现场形态：rich ledger 字段必须红（裁决只住 verdicts-rN.json）。
  assert.ok(parseClaims(claimsTextOf([{ ...C1, must_answer: 'RQ1' }])).problems.some(p => p.code === 'claims-invalid'))
  assert.ok(parseClaims(claimsTextOf([{ ...C1, verdict: 'supported' }])).problems.some(p => p.code === 'claims-invalid'))
  assert.ok(parseClaims(claimsTextOf([{ ...C1, verdict_file: 'review/verdicts-r1.json' }])).problems.some(p => p.code === 'claims-invalid'))
  // critical 必填；v1 不兼容。
  assert.ok(parseClaims(claimsTextOf([{ id: 'C9', text: CLAIM_TEXT }])).problems.some(p => p.code === 'claims-invalid'))
  assert.ok(parseClaims(JSON.stringify({ version: 1, finalRef: 1, claims: [C1] })).problems.some(p => p.code === 'claims-invalid'))
})

test('verdicts 形状错误：未知字段 / 空 batches / raw 非字符串 → verdicts-invalid', () => {
  assert.ok(
    parseVerdictsTyped(JSON.stringify({
      version: 1,
      round: 1,
      batches: [{ session: 's', preset: 'critic', depth: 1, raw: 'x', extra: 1 }],
      verdicts: [],
    })).problems.some(p => p.code === 'verdicts-invalid'),
  )
  assert.ok(
    parseVerdictsTyped(JSON.stringify({ version: 1, round: 1, batches: [], verdicts: [] }))
      .problems.some(p => p.code === 'verdicts-invalid'),
  )
  assert.ok(
    parseVerdictsTyped(JSON.stringify({
      version: 1,
      round: 1,
      batches: [{ session: 's', preset: 'critic', depth: 1, raw: 1 }],
      verdicts: [],
    })).problems.some(p => p.code === 'verdicts-invalid'),
  )
})

test('归一化口径：去 [来源:] 与空白；逐字只去尾空白', () => {
  assert.equal(stripCitations('甲 乙。[来源: evidence/a.md]'), '甲 乙。')
  assert.equal(normalizeVerbatim('正文\n\n'), '正文')
  assert.equal(normalizeVerbatim('正文 \n 尾'), '正文 \n 尾')
})

test('写者契约：templates/run/claims.json 与 verdicts.json 必须能被 core 原样解析', () => {
  const claims = parseClaims(readFileSync(join(TEMPLATES, 'claims.json'), 'utf8'))
  assert.deepEqual(claims.problems, [], JSON.stringify(claims.problems))
  assert.ok(claims.value !== null)
  assert.ok(claims.value.claims.length > 0)
  const verdicts = parseVerdicts(readFileSync(join(TEMPLATES, 'verdicts.json'), 'utf8'))
  assert.deepEqual(verdicts.problems, [], JSON.stringify(verdicts.problems))
  assert.ok(verdicts.value !== null)
  const firstBatch = verdicts.value.batches[0]
  assert.ok(firstBatch !== undefined && 'raw' in firstBatch && typeof firstBatch.raw === 'string')
  // raw 里的条目键 = verdicts 行的键（模板不能示范一个 core 不认的形状）
  const rawItems: unknown = JSON.parse(firstBatch.raw)
  assert.ok(Array.isArray(rawItems))
  const rawFirst: unknown = rawItems[0]
  assert.ok(rawFirst !== null && rawFirst !== undefined && typeof rawFirst === 'object')
  const fileItem = verdicts.value.verdicts[0]
  assert.ok(fileItem !== undefined)
  assert.deepEqual(Object.keys(rawFirst).sort(), Object.keys(fileItem).filter(k => k !== 'batch').sort())
})

test('契约日常量在场（epoch 豁免的唯一依据）', () => {
  assert.match(CLAIMS_CONTRACT_DATE, /^\d{4}-\d{2}-\d{2}$/)
})


// 负例留证 2026-11-13：BUG-158——review.md 整缺只 warning；BUG-159——claims 的 evidence/topics 不盘上对账。
test('BUG-158 review.md 缺席 → required 下 RED', () => {
  const result = auditClaimVerdicts(fixture({ reviewText: '' }))
  assert.ok(codes(result).includes('review-missing'))
})

test('BUG-159 claims evidence/topics：不存在/绝对路径/不存在 topic → RED', () => {
  const claim = { ...C1, evidence: ['evidence/nope.md'], topics: ['T9'] }
  const result = auditClaimVerdicts({ ...fixture({ claims: [claim] }), bundleFiles: [], topicsText: '## T1\n' })
  assert.ok(codes(result).includes('claim-evidence'))
  assert.ok(codes(result).includes('claim-topic'))
  const absolute = auditClaimVerdicts({ ...fixture({ claims: [{ ...C1, evidence: ['/Users/me/secret.md'] }] }), bundleFiles: [], topicsText: '## T1\n' })
  assert.ok(codes(absolute).includes('claim-evidence'))
})

// 负例留证 2026-11-18：BUG-270 / BUG-274 / BUG-275 / BUG-286——非 http(s)/重复 URL、冲突裁决、zero-critical 无豁免各自红。
// ── BUG-270 / 274 / 275：URL / 冲突 / zero-critical（2026-11-18）──────────────
test('URL 字段只认 http(s)、去重（BUG-270）', () => {
  const bad = JSON.parse(claimsTextOf([C1])) as ClaimsDocFixture
  const firstClaim = bad.claims[0]
  assert.ok(firstClaim !== undefined)
  firstClaim.urls = ['javascript:alert(1)', 'not-a-url', 'https://example.com/a', 'https://example.com/a']
  const result = runAudit(fixture({ claimsText: JSON.stringify(bad) }))
  assert.ok(codes(result).includes('claims-invalid'))
  assert.ok(result.problems.some(p => /非 http\(s\)|重复/.test(p.detail)))
})

test('同 claim 不同裁决 → verdict-conflict 红；同值重复只警告（BUG-274）', () => {
  const base = { claim_id: 'C1', batch: 0, quote: 'q', reason: 'r', rechecked_urls: ['https://example.com/a'] }
  const conflict = auditClaimVerdicts(fixture({ verdicts: [{ ...base, verdict: 'supported' }, { ...base, verdict: 'unsupported' }] }))
  assert.ok(codes(conflict).includes('verdict-conflict'))
  const same = auditClaimVerdicts(fixture({ verdicts: [{ ...base, verdict: 'supported' }, { ...base, verdict: 'supported' }] }))
  assert.ok(!codes(same).includes('verdict-conflict'))
  assert.ok(warnCodes(same).includes('verdict-duplicate'))
})

test('BUG-286：critical_exemption 太短/不提 critical → claims-invalid；合规理由绿', () => {
  const base = JSON.parse(claimsTextOf([C1])) as ClaimsDocFixture
  base.critical_exemption = 'x'
  assert.ok(codes(runAudit(fixture({ claimsText: JSON.stringify(base) }))).includes('claims-invalid'))
  base.critical_exemption = '本 run 全部为事实性核对，没有需要 claim 级裁决的关键结论（理由见 review）'
  assert.ok(!codes(runAudit(fixture({ claimsText: JSON.stringify(base) }))).includes('claims-invalid'))
})

// 负例留证 2026-11-28：BUG-463——verdicts.json 模板仅示单批、verdict-audit-core 对 r1/r2 不相交
// 拆文件只报泛化 coverage-gap 无批/轮歧义提示；删模板第二批或删诊断提示 → 本例红。
test('BUG-463：verdicts.json 模板示范单轮多批 batches[]，且 r1/r2 拆批时 audit 明确提示轮次与批号歧义', () => {
  const tpl = parseVerdicts(readFileSync(join(TEMPLATES, 'verdicts.json'), 'utf8'))
  assert.deepEqual(tpl.problems, [], JSON.stringify(tpl.problems))
  assert.ok(tpl.value !== null)
  assert.equal(tpl.value.round, 1)
  assert.ok(tpl.value.batches.length >= 2, '模板必须示范同一轮多批合写进 batches[]')
  assert.ok(new Set(tpl.value.verdicts.map(v => ('batch' in v ? v.batch : undefined))).size >= 2, '模板 verdicts 必须示范 batch 0 与 batch 1')

  const c2Crit = { ...C2, critical: true }
  const item2 = { claim_id: 'C2', verdict: 'supported', quote: 'Y 的份额是 40%', reason: '原文一致', rechecked_urls: [], source_tier_ok: true }
  const r1Raw = rawOf([ITEM])
  const r2Raw = rawOf([item2])
  const split = auditClaimVerdicts(fixture({
    claims: [C1, c2Crit],
    rounds: [
      { round: 1, text: verdictsTextOf({ round: 1, raw: r1Raw, verdicts: [withBatch(ITEM)], session: 's1' }) },
      { round: 2, text: verdictsTextOf({ round: 2, raw: r2Raw, verdicts: [withBatch(item2)], session: 's2' }) },
    ],
    reviewText: 'readiness: PASS\n\n见 verdicts-r2.json\n',
    sessions: {
      s1: { preset: 'critic', depth: 1, parentSession: 'lead', assistantTexts: [r1Raw], toolNames: ['web_fetch'] },
      s2: { preset: 'critic', depth: 1, parentSession: 'lead', assistantTexts: [r2Raw], toolNames: ['web_fetch'] },
    },
  }))
  const gap = split.problems.find(p => p.code === 'coverage-gap' && p.detail.includes('C1'))
  assert.ok(gap !== undefined, 'r1/r2 拆批仍须报 coverage-gap（不放松审计合同）')
  assert.match(gap.detail, /同轮多批|batches\[\]/, 'coverage-gap 应点名疑似把同轮多批拆成 verdicts-r<N>.json')
})

// 负例留证 2026-11-28：BUG-485——child 带 ```json 围栏或 pretty-printed / 含网页零宽空格 \u200b 时，
// Lead 按单行 JSON 落盘触发假 not-verbatim；篡改字段值（如改 reason）仍必须 not-verbatim。
// 红配方：把 verbatim 比对退回仅做尾部空白修剪 → 前两例红。
test('BUG-485：child 带围栏/缩进/\u200b 且 raw 为等价未篡改 JSON 时不误报 not-verbatim；改值仍判 not-verbatim', () => {
  const itemWithZws = { ...ITEM, quote: '0.28 \u200b美元' }
  const childPretty = JSON.stringify([itemWithZws], null, 2)
  const childFenced = `\`\`\`json\n${childPretty}\n\`\`\``
  const rawCompact = JSON.stringify([ITEM])

  const resPretty = auditClaimVerdicts(fixture({ raw: rawCompact, assistantTexts: [childPretty] }))
  assert.ok(!codes(resPretty).includes('not-verbatim'), `pretty-printed + \\u200b 等价 JSON 不应误报 not-verbatim：${JSON.stringify(resPretty.problems)}`)

  const resFenced = auditClaimVerdicts(fixture({ raw: rawCompact, assistantTexts: [childFenced] }))
  assert.ok(!codes(resFenced).includes('not-verbatim'), `child 外层围栏剥离后的等价 JSON 不应误报 not-verbatim：${JSON.stringify(resFenced.problems)}`)

  // 负控：只要任意字段值被改（哪怕只改了 reason 里的强调符或措辞）→ 必须仍报 not-verbatim
  const tampered = JSON.stringify([{ ...ITEM, reason: '原文一致（手改）' }])
  const resTampered = auditClaimVerdicts(fixture({ raw: tampered, verdicts: [withBatch({ ...ITEM, reason: '原文一致（手改）' })], assistantTexts: [childFenced] }))
  assert.ok(codes(resTampered).includes('not-verbatim'), '篡改任意字段值仍必须报 not-verbatim')
})

test('EXP-043/047 verdict-audit：U+2060 WORD JOINER 不误报 not-verbatim，且空 final/v1.md 判 claim-not-in-final 红', () => {
  const withWordJoiner = rawOf([{ ...ITEM, quote: '0.28\u2060 美元' }])
  const resJoiner = auditClaimVerdicts(fixture({ raw: rawOf([ITEM]), assistantTexts: [withWordJoiner] }))
  assert.ok(!codes(resJoiner).includes('not-verbatim'), `U+2060 格式字符不得触发 not-verbatim: ${JSON.stringify(resJoiner.problems)}`)

  const resEmptyFinal = auditClaimVerdicts(fixture({ finalText: '' }))
  assert.ok(codes(resEmptyFinal).includes('claim-not-in-final'), 'final/v1.md 为空串时必须报 claim-not-in-final 红，不得只给 final-missing 警告')
})

// 负例留证 2026-12-05：BUG-612——protocol.gates.critic='light' 且 claim_verification='on' 时，
// run-accept 只用 existsSync 检查 review/claims.json，对损坏 JSON 仍 exit 0。
// 红配方：删除 lightClaimsProblems 对 parseClaims/parseVerdicts 的结构校验 → 本例与 run-accept.e2e 红。
test('BUG-612 lightClaimsProblems：critic=light 下缺失、损坏 claims.json 或损坏 verdicts-r1.json 必须判红', () => {
  assert.ok(lightClaimsProblems({ claimsText: null }).length > 0, '缺失 claims.json 必须判红')
  assert.ok(lightClaimsProblems({ claimsText: '{NOT VALID JSON!!!' }).length > 0, '损坏 claims.json 必须判红')
  assert.ok(lightClaimsProblems({ claimsText: JSON.stringify({ version: 2, finalRef: 1, claims: [] }) }).length > 0, '空 claims[] 必须判红')
  const validClaims = JSON.stringify({ version: 2, finalRef: 1, claims: [{ id: 'C1', text: 'x', critical: true }] })
  assert.deepEqual(lightClaimsProblems({ claimsText: validClaims, roundTexts: [] }), [], '合法 claims.json 无 verdicts 时必须绿')
  assert.ok(lightClaimsProblems({ claimsText: validClaims, roundTexts: [{ round: 1, text: '{bad json' }] }).length > 0, '若存在损坏 verdicts-r1.json 必须判红')
})

// 负例留证 2026-12-13：BUG-808——claim 去引用后为空串时 `haystack.includes('')` 恒真；batch/facts
// 同报 lead 也放行；required=true 的 final 缺失只 warning。红配方：恢复空串包含/只比 facts.preset/
// final-missing 只 warn → 下方三组断言转绿。
test('BUG-808：空壳 claim、非 critic 验证批、交付态缺终稿都必须红', () => {
  const emptyClaim = auditClaimVerdicts(fixture({
    claims: [{ ...C1, text: '[来源: evidence/e1.md]' }],
  }))
  assert.ok(codes(emptyClaim).includes('claim-not-in-final'), '纯引用空壳 claim 必须红')

  for (const preset of researchRoles(ROOT).filter(role => role !== 'critic')) {
    const result = auditClaimVerdicts(fixture({ preset }))
    assert.ok(codes(result).includes('session-preset'), `${preset} 不能充当独立验证者`)
  }

  const missingFinal = auditClaimVerdicts(fixture({ finalText: null }))
  assert.ok(codes(missingFinal).includes('final-missing'), 'required=true 时 final 缺失必须是 problem')

  const valid = auditClaimVerdicts(fixture())
  assert.deepEqual(codes(valid), [], 'critic + 实质 claim + 终稿在场仍为绿')
})


// 2026-12-14 复盘：created 回拨到 claim 契约日前，不能让 schema 新 run 退化成「不适用」。
test('覆盖强制：schema 在场即现行契约，created 回拨无效；quick_factual/legacy 仍豁免', () => {
  assert.equal(requiresClaimCoverage({ legacy: false, schemaPresent: true, type: 'other', epoch: '2026-11-01' }), true)
  assert.equal(requiresClaimCoverage({ legacy: false, schemaPresent: true, type: 'other', epoch: null }), true)
  assert.equal(requiresClaimCoverage({ legacy: false, schemaPresent: false, type: 'other', epoch: '2026-11-01' }), false)
  assert.equal(requiresClaimCoverage({ legacy: false, schemaPresent: false, type: 'other', epoch: '2026-12-01' }), true)
  assert.equal(requiresClaimCoverage({ legacy: false, schemaPresent: true, type: 'quick_factual', epoch: '2026-12-01' }), false)
  assert.equal(requiresClaimCoverage({ legacy: false, schemaPresent: true, type: 'quick_factual', epoch: '2026-12-01', quickClaimFull: true }), true, 'quick 的协议 claimPolicy=full 不得被类型豁免')
  assert.equal(requiresClaimCoverage({ legacy: true, schemaPresent: true, type: 'other', epoch: null }), false)
})

// 负例留证 2026-12-20：BUG-876——stripCitations 只认 ASCII `[来源:]`（全角 `[来源：]` / 英文
// `[Source:]` 残留→合法终稿 claim 误红）；parseSessionFacts 不读 agent-preset/selected（preset null）；
// 会话归属只验 parentSession 非空 → 跨 run 的旧 Critic 会话可被重放作本 run 的裁决。
test('BUG-876：stripCitations 中英全角引用同剥 + parseSessionFacts 读 selected/preset 与写绑 slug', () => {
  assert.equal(stripCitations('AI grew 20% [来源：evidence/e1.md] in 2025'), 'AI grew 20% in 2025')
  assert.equal(stripCitations('AI grew 20% [Source: evidence/e1.md] in 2025'), 'AI grew 20% in 2025')
  const text = [
    JSON.stringify({ type: 'session', version: 4, id: 'c1', cwd: '/w', parentSession: 'lead-1', delegationDepth: 1 }),
    JSON.stringify({ type: 'agent-preset/selected', seq: 0, data: { agentPreset: 'critic' } }),
    JSON.stringify({ type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ file_path: '/w/drt_demo/run.md', content: 'x' }) } }),
  ].join('\n')
  const facts = parseSessionFacts(text)
  assert.equal(facts.preset, 'critic', 'durable header 缺 agentPreset 时读 selected 事件')
  assert.deepEqual(facts.boundSlugs, ['demo'], 'write 路径里的 bundle slug 必须可读作写绑归属')
})

// 负例留证 2026-12-27：BUG-1242 —— parseSessionFacts 的 boundSlugs 也必须用 session cwd 锚定，
// 否则绝对路径写会绑定到祖先 drt_projects，session-owner 判据错杀本 bundle 的 Lead。
test('BUG-1242 parseSessionFacts：绝对路径写绑按 session cwd 锚定', () => {
  const text = [
    JSON.stringify({ type: 'session', version: 4, id: 'c1', cwd: '/Users/alice/drt_projects', delegationDepth: 1, agentPreset: 'lead' }),
    JSON.stringify({ type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ file_path: '/Users/alice/drt_projects/drt_demo/topics.md' }) } }),
  ].join('\n')
  assert.deepEqual(parseSessionFacts(text).boundSlugs, ['demo'])
})

test('BUG-876：critic 的 parentSession 必须是本 bundle 的 Lead（写绑 slug），跨 run 重放红', () => {
  const raw = rawOf([ITEM])
  const child = { preset: 'critic', depth: 1, parentSession: 'lead-1', assistantTexts: [raw], toolNames: ['read'] }
  const parent = { preset: 'lead', depth: 0, parentSession: null, assistantTexts: [], toolNames: ['write'], boundSlugs: ['demo'] }
  const ok = auditClaimVerdicts({ ...fixture({ sessions: { s1: child } }), bundleSlug: 'demo', parentSessions: { 'lead-1': parent } })
  assert.ok(!codes(ok).includes('session-owner'), JSON.stringify(ok.problems))
  const replay = auditClaimVerdicts({ ...fixture({ sessions: { s1: child } }), bundleSlug: 'demo', parentSessions: { 'lead-1': { ...parent, boundSlugs: ['old-run'] } } })
  assert.ok(codes(replay).includes('session-owner'), '旧 run 的 Lead 没写过本 bundle → 必须拒')
  const missing = auditClaimVerdicts({ ...fixture({ sessions: { s1: child } }), bundleSlug: 'demo' })
  assert.ok(codes(missing).includes('session-owner'), 'parent 会话事实缺席不得默认通过')
})

// 负例留证 2026-12-21：BUG-891——parseSessionFacts 在 header 非空时忽略后续 agent-preset/selected；
// vendor 投影是 init header + 逐条 selected apply（last wins）。
test('BUG-891 parseSessionFacts：agent-preset/selected 覆盖 header（last selected wins）', () => {
  const header = JSON.stringify({ type: 'session', version: 4, id: 'c1', cwd: '/w', delegationDepth: 1, agentPreset: 'lead' })
  const selected = JSON.stringify({ type: 'agent-preset/selected', seq: 0, data: { agentPreset: 'critic' } })
  assert.equal(parseSessionFacts([header, selected].join('\n')).preset, 'critic', 'header 非空时 selected 仍必须覆盖')
  assert.equal(parseSessionFacts(header).preset, 'lead', '负控：无 selected 时 header 仍生效')
  const back = JSON.stringify({ type: 'agent-preset/selected', seq: 1, data: { agentPreset: 'lead' } })
  assert.equal(parseSessionFacts([header, selected, back].join('\n')).preset, 'lead', '最后一条 selected 生效')
})

// 负例留证 2026-12-21：BUG-910——verdict-audit 的 topicIds 裸扫 topicsText（未走 maskMarkdownLines），
// 围栏里的 `## T9` 冒充真实 topic，claim-topic 判据整体放行。红配方：topicIds 改回
// `topicsText.matchAll(/^##\s*(T\d+)/gm)` → 围栏支的 claim-topic 消失。
test('BUG-910：topics.md 围栏内的 ## T9 不得冒充真实 topic', () => {
  const claim = { ...C1, topics: ['T9'], evidence: ['evidence/a.md'] }
  const base = { ...fixture({ claims: [claim] }), bundleFiles: ['evidence/a.md'] }
  const clean = auditClaimVerdicts({ ...base, topicsText: '## T1\n\n真实主题。\n' })
  assert.ok(codes(clean).includes('claim-topic'), `T9 不在干净 topics → claim-topic：${JSON.stringify(clean.problems)}`)
  const fenced = auditClaimVerdicts({ ...base, topicsText: '## T1\n\n真实主题。\n\n```md\n## T9\n这是文档示例，不是真实主题\n```\n' })
  assert.ok(codes(fenced).includes('claim-topic'), '围栏内 ## T9 不得让 claim-topic 消失（fail-open）')
  const real = auditClaimVerdicts({ ...base, topicsText: '## T1\n\n真实主题。\n\n## T9\n\n真实主题。\n' })
  assert.ok(!codes(real).includes('claim-topic'), '负控：真实 ## T9 仍放行')
})

// 负例留证 2026-12-23：BUG-1114 — verdict-audit 拒收重复键 JSON、反斜杠越界 evidence 路径及 batch.raw 重复 claim_id。
test('BUG-1114 verdict-audit：拒重复键 JSON、反斜杠越界 evidence 路径及 raw 重复 claim_id', () => {
  const dupClaimsJson = '{"version":2,"finalRef":1,"finalRef":2,"claims":[]}'
  const dupRes = auditClaimVerdicts({ ...fixture(), claimsText: dupClaimsJson })
  assert.ok(codes(dupRes).includes('claims-invalid'), 'BUG-1114：重复键 claims.json 必须报红')

  const badEvClaim = { ...C1, evidence: ['..\\question.md'] }
  const evRes = auditClaimVerdicts({ ...fixture({ claims: [badEvClaim] }), bundleFiles: ['evidence/a.md'] })
  assert.ok(codes(evRes).includes('claim-evidence'), 'BUG-1114：反斜杠越界 evidence 路径必须报红')

  const dupRaw = JSON.stringify([ITEM, { ...ITEM, verdict: 'unsupported', reason: 'override' }])
  const rawRes = auditClaimVerdicts(fixture({ raw: dupRaw, verdicts: [withBatch(ITEM)] }))
  assert.ok(codes(rawRes).includes('raw-reparse'), 'BUG-1114：batch.raw 含重复 claim_id 必须报 raw-reparse')
})

test('parseSessionFacts：失败写不入 boundSlugs、非首行 sessionHeader 仍裁继承前缀、toolNames 保留被拒写尝试', () => {
  const text = [
    JSON.stringify({ type: 'log/meta', note: 'leading non-session record' }),
    JSON.stringify({ type: 'session', version: 4, id: 'c1', cwd: '/w', delegationDepth: 1, agentPreset: 'critic', isSeeded: true }),
    JSON.stringify({ type: 'tool/call', data: { callId: 'w-seed', name: 'write', arguments: JSON.stringify({ file_path: '/w/drt_inherited/run.md' }) } }),
    JSON.stringify({ type: 'tool/result', data: { message: { toolCallId: 'w-seed', isError: false, content: [{ type: 'text', text: 'ok' }] } } }),
    JSON.stringify({ type: 'session/end-seed', data: { inherited: true } }),
    JSON.stringify({ type: 'tool/call', data: { callId: 'w-fail', name: 'write', arguments: JSON.stringify({ file_path: '/w/drt_failed/run.md' }) } }),
    JSON.stringify({ type: 'tool/result', data: { message: { toolCallId: 'w-fail', isError: true, content: [{ type: 'text', text: 'denied' }] } } }),
    JSON.stringify({ type: 'tool/call', data: { callId: 'w-ok', name: 'edit', arguments: JSON.stringify({ file_path: '/w/drt_owned/run.md' }) } }),
    JSON.stringify({ type: 'tool/result', data: { message: { toolCallId: 'w-ok', isError: false, content: [{ type: 'text', text: 'ok' }] } } }),
  ].join('\n')
  const facts = parseSessionFacts(text)
  assert.deepEqual(facts.boundSlugs, ['owned'])
  assert.deepEqual(facts.toolNames, ['write', 'write', 'edit'])
})
