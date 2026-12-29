// bundle-conformance.spec.ts — 跨面端到端差分一致性 Oracle（补齐 cross-surface-conformance.spec.ts 1..7）。
// 覆盖链路：Guards（policy）→ Offline Gate（deliveryGate/gateBundle）→ Review Readiness（含 reviewSha256 裂脑与
// 无 reviewSha256 历史兼容）→ MCP Bundle Inspector（inspectBundleState/readBundleFileSafe/extractMarkdownSection）
// → Client 折算（openRun/finalReadPlan/finalTargetOf/finalViewOf/deriveSteps/foldEvidenceMatrix）。
//
// 负控配方：injectSyntheticDivergence / tamper reviewSha256 / tamper finalSha256 / illegal path traversal 均触发
// assertCrossSurfaceAgreement 断言红灯；零 stubAs、零 internal/ 导入、零绝对宿主路径。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { gateBundle } from '../../../checks/lib/gates/node-gate-core.ts'
import { deliveryGate } from '../../../checks/lib/gates/node-gate-delivery-gate.ts'
import {
  ArtifactReadError,
  MAX_ARTIFACT_READ_BYTES,
  extractMarkdownSection,
  inspectBundleState,
  readBundleFileSafe,
} from '../../../mcp/src/bundle/index.ts'
import {
  validateAskUserGuard,
  validateDerivedViewWriteGuard,
  validatePresentGuard,
  type GuardDiskIo,
} from '../../../packages/deep-research-pack/src/guards/policy.ts'
import {
  parseReadinessDeclaration,
  readinessOfSources,
  resolveReadinessWithFinalBinding,
  reviewVerdictOf,
} from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import {
  finalReadPlan,
  finalTargetOf,
  finalViewOf,
  openRun,
  type ArtifactState,
  type Entry,
  type Outcome,
  type Page,
  type RunSource,
} from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { deriveSteps } from '../../../packages/deep-research-pack/src/lib/run/client-run.ts'
import { foldEvidenceMatrix, type EvidenceCardSample } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'

const sha256 = (data: string | Buffer): string =>
  createHash('sha256').update(typeof data === 'string' ? Buffer.from(data, 'utf8') : data).digest('hex')

const readableMarkdown = (canonicalRef: string): string => [
  '# 读者版摘要',
  '',
  `> 读者版 · 对应 canonical: ${canonicalRef} · 以 canonical 为准。`,
  '',
  '## 结论',
  '核心指标在官方披露口径下成立。',
  '',
  '## 为什么',
  '官方一手来源与验证摘录一致。',
  '',
  '## 这对你意味着什么',
  '可依据当前结论推进方案评估。',
  '',
  '## 什么会改变这个结论',
  '若官方修订披露口径或新规落地，结论需要重评。',
  '',
  '## 目前不能判断',
  '定量横向基准数据尚未补齐。',
  '',
  '## 依据与延伸',
  '完整论证见 [canonical](v1.md) 与 [review](../review.md)。',
  '',
].join('\n')

const VALID_FINAL = [
  '# 研究终稿',
  '',
  '## 核心结论',
  '核心指标在官方披露口径下成立。',
  '',
  '## 局限与后续',
  '定量横向基准待后续补齐。',
  '',
].join('\n')

const VALID_REVIEW_PASS = [
  '# Review',
  '',
  '## 覆盖表（topic × lens）',
  '',
  '| topic | official |',
  '|---|---|',
  '| T1 | 1 卡 (A1/B0) evidence/e1.md |',
  '',
  '## readiness（终局）: PASS',
  '',
].join('\n')

const VALID_EVIDENCE = [
  '---',
  'source_url: https://example.org/official-report',
  'retrieved_at: 2026-12-29',
  'quality: A',
  'found_by: analyst',
  'supports: T1',
  'lens: official',
  'source_tier: primary',
  'publisher: example.org',
  '---',
  '',
  '# 官方披露报告',
  '',
  '## 原文摘录',
  '> 核心指标在官方披露口径下成立。',
  '',
  '## 解读',
  '一手来源直接支持主题 T1。',
  '',
].join('\n')

const VALID_BRIEF = JSON.stringify({
  schemaVersion: 1,
  title: '核心指标核查简报',
  subtitle: '官方口径单轮验证',
  thesis: {
    headline: '官方口径支持核心指标结论',
    verdict: '已验证成立',
    stance: 'positive',
  },
  kpis: [
    {
      label: '有效证据',
      value: '1 卡',
      context: '一手官方披露',
      tier: 'A',
      evidenceRef: 'evidence/e1.md',
    },
  ],
  tensions: [],
  comparisons: [],
  decisions: [
    {
      action: '进入方案评估',
      rationale: '官方一手口径清晰',
      priority: 'high',
      triggerToFlip: '官方发布修订公告',
      evidenceRef: 'evidence/e1.md',
    },
  ],
  boundaries: {
    verifiedCount: 1,
    reviewRounds: 1,
    blindspots: [
      {
        topic: '定量横向基准',
        status: 'unavailable',
        reason: '尚无同口径公开数据',
        detail: '留作后续补搜',
      },
    ],
  },
}, null, 2) + '\n'

const VALID_PLAN = [
  '# Plan',
  '',
  '- 图版本：v1',
  '',
  '| id | parent | lifecycle | kind | question | ownerRole | deps | output | acceptance | budget | depth | taskId |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|',
  '| W1.1 | — | active | broad-scan | 检索官方口径披露 | scout | — | evidence/e1.md | 至少 1 张 A 级一手卡 | 1 轮 | L1 | task-1 |',
  '| W2.1 | — | active | synthesis | 汇总结论并交审 | lead | W1.1 | final.md | 形成终稿与读者版 | 1 轮 | L1 | task-2 |',
  '',
].join('\n')

const VALID_LEADS = [
  '## 方向一：官方口径披露',
  '- 状态: 建议挖深',
  '- 支持来源: example.org（A）',
  '- 关键线索: 官方报告直接给出核心指标定义',
  '- 建议 owner: analyst (T1)',
  '',
].join('\n')

const VALID_TOPICS = [
  '# Topics',
  '',
  '## T1: 核心指标',
  '- scope_role: primary',
  '- lenses: [official]',
  '- must_answer:',
  '  - 核心指标在官方口径下是否成立？',
  '  - 官方披露与摘录范围有哪些限制？',
  '',
].join('\n')

const VALID_FINDINGS = [
  '## F1: 核心指标在官方披露口径下成立',
  '- gap: supported',
  '- 支撑证据: evidence/e1.md',
  '- lenses: [official]',
  '- lens_gaps: 无',
  '',
].join('\n')

function auditMdFor(slug: string): string {
  return [
    `# Evidence Audit — drt_${slug}`,
    '',
    '## 概要',
    '',
    '| 检查 | 结果 |',
    '|---|---|',
    '| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |',
    '',
    '## CRITICAL',
    '（无）',
    '',
  ].join('\n')
}

function makeGuardIo(): GuardDiskIo {
  return {
    existsSync: path => existsSync(path),
    readTextSync: (path) => {
      try {
        return readFileSync(path, 'utf8')
      } catch {
        return null
      }
    },
    sha256Sync: (path) => {
      try {
        return sha256(readFileSync(path))
      } catch {
        return null
      }
    },
    listDrtBundlesSync: (dirPath) => {
      try {
        return readdirSync(dirPath).filter(name => name.startsWith('drt_'))
      } catch {
        return null
      }
    },
  }
}

function makeFsRunSource(wsRoot: string): RunSource {
  return {
    root: wsRoot,
    list: async (dir): Promise<Outcome<readonly Entry[]>> => {
      const target = dir === '' ? wsRoot : join(wsRoot, dir)
      if (!existsSync(target)) return { ok: false, reason: 'missing' }
      try {
        const entries: Entry[] = readdirSync(target, { withFileTypes: true }).map((ent) => {
          const full = join(target, ent.name)
          const st = statSync(full)
          return {
            name: ent.name,
            type: ent.isFile() ? 'file' : ent.isDirectory() ? 'directory' : 'other',
            mtimeMs: st.mtimeMs,
          }
        })
        return { ok: true, value: entries }
      } catch (error) {
        return { ok: false, reason: 'unreadable', detail: error instanceof Error ? error.message : String(error) }
      }
    },
    read: async (relPath, opts): Promise<Outcome<Page>> => {
      const target = join(wsRoot, relPath)
      if (!existsSync(target)) return { ok: false, reason: 'missing' }
      try {
        const lines = readFileSync(target, 'utf8').split(/\r?\n/)
        const start = Math.max(0, opts.offset - 1)
        const slice = lines.slice(start, start + opts.limit)
        return {
          ok: true,
          value: {
            text: slice.join('\n'),
            lines: slice.length,
            eof: start + opts.limit >= lines.length,
          },
        }
      } catch (error) {
        return { ok: false, reason: 'unreadable', detail: error instanceof Error ? error.message : String(error) }
      }
    },
    readBytes: async (relPath): Promise<Outcome<Uint8Array>> => {
      const target = join(wsRoot, relPath)
      if (!existsSync(target)) return { ok: false, reason: 'missing' }
      try {
        return { ok: true, value: new Uint8Array(readFileSync(target)) }
      } catch (error) {
        return { ok: false, reason: 'unreadable', detail: error instanceof Error ? error.message : String(error) }
      }
    },
    version: async (relPath): Promise<Outcome<string>> => {
      const target = join(wsRoot, relPath)
      if (!existsSync(target)) return { ok: false, reason: 'missing' }
      try {
        return { ok: true, value: String(statSync(target).mtimeMs) }
      } catch (error) {
        return { ok: false, reason: 'unreadable', detail: error instanceof Error ? error.message : String(error) }
      }
    },
  }
}

function writeDeliveredBundle(
  ws: string,
  slug: string,
  opts: {
    readonly includeReviewSha256?: boolean
    readonly finalText?: string
    readonly reviewText?: string
    readonly includeFinalDir?: boolean
    readonly v1Text?: string
    readonly includeClaims?: boolean
  } = {},
): { readonly bundle: string; readonly finalSha: string; readonly reviewSha: string } {
  const bundle = join(ws, `drt_${slug}`)
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  mkdirSync(join(bundle, 'review'), { recursive: true })
  const finalText = opts.finalText ?? VALID_FINAL
  const reviewText = opts.reviewText ?? VALID_REVIEW_PASS
  const finalSha = sha256(finalText)
  const reviewSha = sha256(reviewText)

  writeFileSync(join(bundle, 'run.md'), 'schema: 2\ncreated: 2026-12-29\nphase: delivery\n')
  writeFileSync(join(bundle, 'question.md'), [
    '# Question',
    '- 研究类型: exploratory_map',
    '',
    '## Decisions',
    '- 2026-12-29 HITL2 定稿（按现稿交付）',
    '',
  ].join('\n'))
  writeFileSync(join(bundle, 'topics.md'), VALID_TOPICS)
  writeFileSync(join(bundle, 'plan.md'), VALID_PLAN)
  writeFileSync(join(bundle, 'leads.md'), VALID_LEADS)
  writeFileSync(join(bundle, 'findings.md'), VALID_FINDINGS)
  writeFileSync(join(bundle, 'evidence', 'e1.md'), VALID_EVIDENCE)
  writeFileSync(join(bundle, 'final.md'), finalText)
  writeFileSync(join(bundle, 'review.md'), reviewText)
  writeFileSync(join(bundle, 'audit.md'), auditMdFor(slug))

  const readinessDoc: {
    version: 3
    readiness: 'PASS'
    conditional: boolean
    round: number
    at: string
    counts: { critical: number; major: number; minor: number; unverified: number; rechecked_urls: number }
    finalSha256: string
    finalRef: number
    reviewSha256?: string
  } = {
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 1,
    at: '2026-12-29T00:00:00.000Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: finalSha,
    finalRef: 1,
    ...(opts.includeReviewSha256 === false ? {} : { reviewSha256: reviewSha }),
  }
  writeFileSync(join(bundle, 'review', 'readiness.json'), `${JSON.stringify(readinessDoc, null, 2)}\n`)

  if (opts.includeClaims !== false) {
    writeFileSync(join(bundle, 'review', 'claims.json'), `${JSON.stringify({
      version: 2,
      finalRef: 1,
      claims: [{
        id: 'C1',
        text: '核心指标在官方披露口径下成立',
        critical: true,
        topics: ['T1'],
        evidence: ['evidence/e1.md'],
        urls: [],
      }],
    }, null, 2)}\n`)
    const rawItem = {
      claim_id: 'C1',
      verdict: 'supported',
      quote: '核心指标在官方披露口径下成立',
      reason: '与官方一手摘录一致',
      rechecked_urls: [],
      source_tier_ok: true,
    }
    writeFileSync(join(bundle, 'review', 'verdicts-r1.json'), `${JSON.stringify({
      version: 1,
      round: 1,
      batches: [{ session: 'critic-child-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
      verdicts: [{ ...rawItem, batch: 0 }],
    }, null, 2)}\n`)
  }

  if (opts.includeFinalDir !== false) {
    mkdirSync(join(bundle, 'final'), { recursive: true })
    writeFileSync(join(bundle, 'final', 'v1.md'), opts.v1Text ?? finalText)
    writeFileSync(join(bundle, 'final', 'readable.md'), readableMarkdown('final.md'))
    writeFileSync(join(bundle, 'final', 'readable-v1.md'), readableMarkdown('final/v1.md'))
    writeFileSync(join(bundle, 'final', 'brief.json'), VALID_BRIEF)
    writeFileSync(join(bundle, 'final', 'brief-v1.json'), VALID_BRIEF)
  }

  return { bundle, finalSha, reviewSha }
}

interface SurfaceDecisionVector {
  readonly label: string
  readonly guardPresentAllows: boolean
  readonly guardAskAllows: boolean
  readonly offlineGatePass: boolean
  readonly readinessPass: boolean
  readonly mcpPass: boolean
  readonly mcpVerified: boolean
}

function assertCrossSurfaceAgreement(vector: SurfaceDecisionVector, expectedPass: boolean): void {
  const entries: ReadonlyArray<readonly [string, boolean]> = [
    ['guard.present', vector.guardPresentAllows],
    ['guard.askUser', vector.guardAskAllows],
    ['offlineGate.delivery', vector.offlineGatePass],
    ['reviewReadiness.bound', vector.readinessPass],
    ['mcp.readinessPass', vector.mcpPass],
    ['mcp.verified', vector.mcpVerified],
  ]
  for (const [surface, actual] of entries) {
    assert.equal(actual, expectedPass, `[${vector.label}] surface ${surface}=${String(actual)} diverged from expected=${String(expectedPass)}`)
  }
}

async function evaluateSurfaces(ws: string, slug: string): Promise<SurfaceDecisionVector & {
  readonly derivedViewErr: string | null
  readonly readinessSource: string
  readonly mcpStatus: string
  readonly mcpVerdict: string
  readonly mcpEvidenceCount: number
  readonly mcpLatestVersion: number | null
  readonly offlineStatus: string
}> {
  const bundle = join(ws, `drt_${slug}`)
  const io = makeGuardIo()
  const presentErr = validatePresentGuard({
    args: { files: [`drt_${slug}/final/readable-v1.md`, `drt_${slug}/final/v1.md`] },
    cwd: ws,
    workspaceRoot: ws,
    io,
  })
  const askErr = validateAskUserGuard({
    args: {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', question: '是否按现稿定稿？', options: [{ label: '定稿（按现稿交付）' }] }],
    },
    cwd: ws,
    workspaceRoot: ws,
    sessionBundleSlug: slug,
    io,
  })
  const derivedViewErr = validateDerivedViewWriteGuard(`drt_${slug}/final/readable.md`, ws, ws, io)

  const offline = deliveryGate(bundle, '2026-12-29', { requireReview: true })

  const source = makeFsRunSource(ws)
  const opened = await openRun(source, slug)
  assert.equal(opened.ok, true, `openRun failed for ${slug}`)
  const view = opened.value
  const revOut = await view.read('review.md')
  const declOut = await view.read('review/readiness.json')
  const reading = await resolveReadinessWithFinalBinding({
    reviewText: revOut.ok ? revOut.value.text : null,
    declarationText: declOut.ok ? declOut.value.text : null,
    hasReviewDir: view.names.has('review'),
    readBundleBytes: async (rel) => {
      if (view.readBytes === undefined) return { ok: false, reason: 'unreadable' }
      const res = await view.readBytes(rel)
      return res.ok ? { ok: true, value: res.value } : { ok: false, reason: res.reason }
    },
  })
  const verdict = reviewVerdictOf(reading)

  const mcp = inspectBundleState(ws, { preferredSlug: slug, delivered: true })
  return {
    label: slug,
    guardPresentAllows: presentErr === null,
    guardAskAllows: askErr === null,
    offlineGatePass: offline.status === 'PASS',
    readinessPass: verdict === 'pass',
    mcpPass: mcp.readinessDetails.verdict === 'pass',
    mcpVerified: mcp.verified,
    derivedViewErr,
    readinessSource: reading.source,
    mcpStatus: mcp.readinessDetails.status,
    mcpVerdict: mcp.readinessDetails.verdict,
    mcpEvidenceCount: mcp.evidenceCount,
    mcpLatestVersion: mcp.finalFiles.latestFinalVersion,
    offlineStatus: offline.status,
  }
}

test('bundle-conformance 1: clean delivered v3 bundle agrees across Guards, Offline Gate, Readiness, MCP, and Client fold', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-bconf-clean-'))
  try {
    const slug = 'clean'
    const { bundle } = writeDeliveredBundle(ws, slug, { includeReviewSha256: true })
    const result = await evaluateSurfaces(ws, slug)
    assertCrossSurfaceAgreement(result, true)
    assert.equal(result.derivedViewErr, null)
    assert.equal(result.readinessSource, 'declaration')
    assert.equal(result.mcpStatus, 'PASS')
    assert.equal(result.mcpEvidenceCount, 1)
    assert.equal(result.mcpLatestVersion, 1)

    // Verify full offline gate bundle agrees on every content gate.
    const sessionsDir = join(ws, 'sessions')
    mkdirSync(sessionsDir, { recursive: true })
    const full = gateBundle(bundle, sessionsDir, {
      leadsDate: '2026-12-29',
      findingsDate: '2026-12-29',
      topicsDate: '2026-12-29',
      planDate: '2026-12-29',
      versionDate: '2026-12-29',
      headingDate: '2026-12-29',
      auditDate: '2026-12-29',
      readerDate: '2026-12-29',
    })
    assert.equal(full.gates.delivery.status, 'PASS', full.gates.delivery.detail)
    assert.equal(full.gates.leads.status, 'PASS', full.gates.leads.detail)
    assert.equal(full.gates.findings.status, 'PASS', full.gates.findings.detail)
    assert.equal(full.gates.topics.status, 'PASS', full.gates.topics.detail)
    assert.equal(full.gates.plan.status, 'PASS', full.gates.plan.detail)
    assert.equal(full.gates.reader.status, 'PASS', full.gates.reader.detail)

    // Verify MCP safe reader & section slicer match canonical bytes.
    const v1Safe = readBundleFileSafe(bundle, 'final/v1.md')
    assert.equal(v1Safe.exists, true)
    if (v1Safe.exists) {
      assert.equal(v1Safe.content, VALID_FINAL)
      assert.match(extractMarkdownSection(v1Safe.content, '核心结论') ?? '', /官方披露口径下成立/)
    }

    // Verify Client fold (openRun -> finalReadPlan -> finalTargetOf -> finalViewOf -> foldEvidenceMatrix -> deriveSteps).
    const opened = await openRun(makeFsRunSource(ws), slug)
    assert.equal(opened.ok, true)
    const view = opened.value
    const plan = finalReadPlan(`drt_${slug}/final/v1.md`)
    assert.ok(plan !== null)
    const finalList = await view.list('final')
    assert.equal(finalList.ok, true)
    const target = finalTargetOf(plan, finalList.value.map(entry => entry.name))
    assert.deepEqual(target, {
      version: 1,
      audit: 'final/v1.md',
      reader: 'final/readable-v1.md',
      fallback: false,
    })
    const finalView = finalViewOf({ body: 'ok', reader: 'ok', requested: 'reader' })
    assert.deepEqual(finalView, { view: 'reader', notice: null, failure: null })

    const topicsOut = await view.read('topics.md')
    const evList = await view.list('evidence')
    assert.equal(topicsOut.ok, true)
    assert.equal(evList.ok, true)
    const samples: EvidenceCardSample[] = []
    for (const entry of evList.value) {
      const cardOut = await view.read(`evidence/${entry.name}`)
      const cardState: ArtifactState = cardOut.ok ? 'ok' : 'unreadable'
      samples.push({ name: entry.name, state: cardState, text: cardOut.ok ? cardOut.value.text : null })
    }
    const matrix = foldEvidenceMatrix({
      topicsState: 'ok',
      topicsText: topicsOut.value.text,
      evidenceState: 'ok',
      cards: samples,
    })
    assert.equal(matrix.validCards, result.mcpEvidenceCount)

    const steps = deriveSteps(
      {
        question: 'present',
        team: 'present',
        leads: 'present',
        evidence: matrix.validCards,
        findings: 'present',
        review: 'present',
        final: 'present',
      },
      undefined,
      { delivered: true },
    )
    assert.equal(steps.every(step => step.state === 'done'), true)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle-conformance 2: split-brain reviewSha256 mismatch is rejected across all surfaces even when prose still says PASS', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-bconf-split-'))
  try {
    const slug = 'splitbrain'
    const { bundle } = writeDeliveredBundle(ws, slug, { includeReviewSha256: true })
    // Tamper review.md while preserving PASS text so only reviewSha256 detects split-brain.
    writeFileSync(join(bundle, 'review.md'), `${VALID_REVIEW_PASS}\n<!-- tampered after signing -->\n`)
    const result = await evaluateSurfaces(ws, slug)
    assertCrossSurfaceAgreement(result, false)
    assert.ok(result.derivedViewErr !== null && result.derivedViewErr.includes('derived-view-before-pass'))
    assert.equal(result.readinessSource, 'mismatch')
    assert.equal(result.mcpStatus, 'CONFLICT')
    assert.equal(result.mcpVerdict, 'conflict')
    assert.equal(result.offlineStatus, 'RED')

    // Missing review.md when reviewSha256 is pinned must also fail closed across all surfaces.
    rmSync(join(bundle, 'review.md'))
    const missingReview = await evaluateSurfaces(ws, slug)
    assertCrossSurfaceAgreement(missingReview, false)
    assert.ok(missingReview.derivedViewErr !== null && missingReview.derivedViewErr.includes('derived-view-before-pass'))
    assert.equal(missingReview.readinessSource, 'mismatch')
    assert.equal(missingReview.mcpVerdict, 'conflict')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle-conformance 3: corrupted finalSha256 after signing fails across Guards, Gate, Readiness, and MCP', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-bconf-final-'))
  try {
    const slug = 'tampered'
    const { bundle } = writeDeliveredBundle(ws, slug, { includeReviewSha256: true })
    const tamperedFinal = `${VALID_FINAL}\n新增未过审断言。\n`
    writeFileSync(join(bundle, 'final.md'), tamperedFinal)
    writeFileSync(join(bundle, 'final', 'v1.md'), tamperedFinal)

    const result = await evaluateSurfaces(ws, slug)
    assertCrossSurfaceAgreement(result, false)
    assert.ok(result.derivedViewErr !== null && result.derivedViewErr.includes('derived-view-before-pass'))
    assert.equal(result.readinessSource, 'mismatch')
    assert.equal(result.mcpVerdict, 'conflict')
    assert.equal(result.offlineStatus, 'RED')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle-conformance 4: missing final/, blank final/v1.md, oversized read, and path-traversal attempts fail closed', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-bconf-edges-'))
  try {
    // 4a: missing final/ directory
    writeDeliveredBundle(ws, 'nofinal', { includeFinalDir: false })
    const noFinalBundle = join(ws, 'drt_nofinal')
    const io = makeGuardIo()
    assert.equal(deliveryGate(noFinalBundle, '2026-12-29').status, 'RED')
    assert.ok(validatePresentGuard({
      args: { files: ['drt_nofinal/final/readable-v1.md', 'drt_nofinal/final/v1.md'] },
      cwd: ws,
      workspaceRoot: ws,
      io,
    }) !== null)
    assert.equal(inspectBundleState(ws, { preferredSlug: 'nofinal' }).finalFiles.latestFinalVersion, null)

    // 4b: blank final/v1.md
    writeDeliveredBundle(ws, 'blankv1', { v1Text: '   \n\t\n' })
    assert.ok(validatePresentGuard({
      args: { files: ['drt_blankv1/final/readable-v1.md', 'drt_blankv1/final/v1.md'] },
      cwd: ws,
      workspaceRoot: ws,
      io,
    }) !== null)
    assert.equal(inspectBundleState(ws, { preferredSlug: 'blankv1' }).finalFiles.latestFinalVersion, null)
    assert.equal(deliveryGate(join(ws, 'drt_blankv1'), '2026-12-29').status, 'RED')

    // 4c: oversized artifact & path-traversal rejection
    const { bundle: edgeBundle } = writeDeliveredBundle(ws, 'edges')
    writeFileSync(join(edgeBundle, 'oversized.md'), 'x'.repeat(MAX_ARTIFACT_READ_BYTES + 1))
    assert.throws(
      () => readBundleFileSafe(edgeBundle, 'oversized.md'),
      (error: unknown) => error instanceof ArtifactReadError && error.code === 'ARTIFACT_TOO_LARGE',
    )
    for (const badPath of ['../secret.md', 'final/../../etc/passwd', 'final/v1.md\0.txt', '/etc/passwd']) {
      assert.throws(
        () => readBundleFileSafe(edgeBundle, badPath),
        (error: unknown) => error instanceof ArtifactReadError && error.code === 'PATH_TRAVERSAL_BLOCKED',
      )
    }
    const opened = await openRun(makeFsRunSource(ws), 'edges')
    assert.equal(opened.ok, true)
    const traversalRead = await opened.value.read('../secret.md')
    assert.equal(traversalRead.ok, false)
    assert.equal(traversalRead.reason, 'unreadable')
    assert.ok(validatePresentGuard({
      args: { files: ['../evil dir/drt_edges/final/readable-v1.md', '../evil dir/drt_edges/final/v1.md'] },
      cwd: ws,
      workspaceRoot: ws,
      io,
    }) !== null)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle-conformance 5: legacy pre-reviewSha256 bundle falls back to prose reconciliation cleanly', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-bconf-legacy-'))
  try {
    const slug = 'legacy'
    const { bundle } = writeDeliveredBundle(ws, slug, { includeReviewSha256: false })
    const rawDecl = readFileSync(join(bundle, 'review', 'readiness.json'), 'utf8')
    const parsed = parseReadinessDeclaration(rawDecl)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.value.reviewSha256, undefined)

    const matching = await evaluateSurfaces(ws, slug)
    assertCrossSurfaceAgreement(matching, true)
    assert.equal(matching.readinessSource, 'declaration')

    // Flipping prose verdict to FAIL in a legacy bundle (no reviewSha256) must trip all surfaces.
    writeFileSync(join(bundle, 'review.md'), '# Review\n\n## readiness（终局）: FAIL\n')
    const mismatched = await evaluateSurfaces(ws, slug)
    assertCrossSurfaceAgreement(mismatched, false)
    assert.equal(mismatched.readinessSource, 'mismatch')
    assert.equal(mismatched.mcpVerdict, 'conflict')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle-conformance 6 (negative control): synthetic surface divergence fails conformance oracle loudly', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-bconf-neg-'))
  try {
    const slug = 'negctrl'
    const { bundle } = writeDeliveredBundle(ws, slug, { includeReviewSha256: true })
    writeFileSync(join(bundle, 'review.md'), `${VALID_REVIEW_PASS}\n<!-- drifted -->\n`)
    const actual = await evaluateSurfaces(ws, slug)

    // Real surfaces agree on false; injecting a stale comparator claiming true must throw red.
    assert.throws(
      () => { assertCrossSurfaceAgreement({ ...actual, mcpPass: true }, false) },
      /surface mcp\.readinessPass=true diverged from expected=false/,
    )
    // Injecting an outdated prose-only readiness reader (omitting actualReviewSha256) diverges from bound surfaces.
    const declText = readFileSync(join(bundle, 'review', 'readiness.json'), 'utf8')
    const unboundProseOnly = readinessOfSources({
      reviewText: readFileSync(join(bundle, 'review.md'), 'utf8'),
      declarationText: declText,
      hasReviewDir: true,
    })
    assert.equal(unboundProseOnly.pass, true)
    assert.throws(
      () => { assertCrossSurfaceAgreement({ ...actual, readinessPass: unboundProseOnly.pass === true }, false) },
      /surface reviewReadiness\.bound=true diverged from expected=false/,
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('bundle-conformance 7: symlinked review.md fails closed without crashing inspectBundleState', () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-bconf-sym-'))
  try {
    const slug = 'symreview'
    const { bundle } = writeDeliveredBundle(ws, slug, { includeReviewSha256: true })
    const outside = join(ws, 'outside-review.md')
    writeFileSync(outside, VALID_REVIEW_PASS)
    rmSync(join(bundle, 'review.md'))
    symlinkSync(outside, join(bundle, 'review.md'))
    const inspection = inspectBundleState(ws, { preferredSlug: slug })
    assert.equal(inspection.verified, false)
    assert.equal(inspection.readinessDetails.verdict, 'unconfirmed')
    assert.equal(inspection.readinessDetails.status, 'UNCONFIRMED')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
