// status-scan.spec.ts — status-scan 纯扫描、控制文件追踪与派生投影单测（零 stubAs、零 React/JSDOM）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  createControlWriteTracker,
  deriveStatusFeedProjection,
  isControlFilePath,
  scanRunBundle,
} from '../../../../packages/deep-research-pack/src/client/research-status/status-scan.ts'
import { sha256HexOfText } from '../../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { translateZh } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { toolCall, toolResult } from '../../../fixtures/events.ts'
import { makeMemoryRunSource } from '../../client-fixture-helpers.ts'

test('isControlFilePath 与 createControlWriteTracker 精准匹配控制文件写入与落定结果', () => {
  assert.equal(isControlFilePath('drt_demo/protocol.json'), true)
  assert.equal(isControlFilePath('drt_demo\\review\\readiness.json'), true)
  assert.equal(isControlFilePath('drt_demo/final/v2.md'), true)
  assert.equal(isControlFilePath('drt_demo/evidence/e1.md'), false)

  const tracker = createControlWriteTracker()
  const call1 = toolCall({ callId: 'c1', name: 'write', arguments: { file_path: 'drt_demo/plan.md' }, time: 1 })
  const res1 = toolResult({ callId: 'c1', text: 'ok', time: 2 })
  const call2 = toolCall({ callId: 'c2', name: 'write', arguments: { file_path: 'drt_demo/evidence/e1.md' }, time: 3 })
  const res2 = toolResult({ callId: 'c2', text: 'ok', time: 4 })

  // 历史帧重建不触发 rescan
  tracker.observeHistory([call1])
  assert.equal(tracker.pendingCount(), 1)
  assert.equal(tracker.observeEvent(res1), true)
  assert.equal(tracker.pendingCount(), 0)

  // 非控制文件写入不触发 rescan
  assert.equal(tracker.observeEvent(call2), false)
  assert.equal(tracker.observeEvent(res2), false)
  assert.equal(tracker.pendingCount(), 0)

  // 无 callId 控制文件写直接触发 rescan
  assert.equal(
    tracker.observeEvent({ type: 'tool/call', data: { name: 'write', arguments: { file_path: 'drt_demo/topics.md' } } }),
    true,
  )
})

test('scanRunBundle：bundle 缺失、中途 abort 与完整工件/证据卡混合统计', async () => {
  const controller = new AbortController()
  const missing = await scanRunBundle(makeMemoryRunSource(), 'nope', controller.signal)
  assert.equal(missing.kind, 'bundle-failed')
  assert.equal(missing.reads.bundle, 'absent')

  const abortedCtrl = new AbortController()
  abortedCtrl.abort()
  const aborted = await scanRunBundle(makeMemoryRunSource(), 'demo', abortedCtrl.signal)
  assert.equal(aborted.kind, 'aborted')

  const finalBody = '# Final\n\nVerified answer.\n'
  const reviewBody = '# Review\n\nReadiness: PASS\n'
  const claimsBody = JSON.stringify({
    version: 2,
    finalRef: 1,
    claims: [{ id: 'C1', text: 'Claim', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'] }],
  })
  const rawItem = { claim_id: 'C1', verdict: 'supported', quote: 'q', reason: 'r', rechecked_urls: ['https://a.example/1'], source_tier_ok: true }
  const verdictsBody = JSON.stringify({
    version: 1,
    round: 1,
    batches: [{ session: 'kid-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
    verdicts: [{ ...rawItem, batch: 0 }],
  })
  const evCard = [
    '---',
    'source_url: https://a.example/1',
    'retrieved_at: 2026-12-28',
    'quality: A',
    'found_by: analyst',
    'supports: [F1]',
    'source_tier: primary',
    'publisher: a.example',
    'lens: official',
    '---',
    '## 原文摘录',
    '> q',
    '## 解读',
    'ok',
  ].join('\n')
  const gapCard = '---\nsource_url: https://a.example/2\n---\n# 缺口卡\n本卡不承载任何结论\n'
  const readinessBody = JSON.stringify({
    version: 3,
    readiness: 'PASS',
    round: 1,
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    final_path: 'final/v1.md',
    final_sha256: sha256HexOfText(finalBody),
    review_sha256: sha256HexOfText(reviewBody),
    claims_sha256: sha256HexOfText(claimsBody),
    verdicts_sha256: sha256HexOfText(verdictsBody),
    evidence_count: 1,
  })
  const src = makeMemoryRunSource({
    'drt_demo/question.md': '# Q\n\nWhat changed?\n',
    'drt_demo/leads.md': '## Lead\n- 状态: 建议挖深\n',
    'drt_demo/findings.md': '## F1: Finding\n- gap: supported\n- 支撑证据: evidence/e1.md\n',
    'drt_demo/final.md': finalBody,
    'drt_demo/final/v1.md': finalBody,
    'drt_demo/review.md': reviewBody,
    'drt_demo/review/claims.json': claimsBody,
    'drt_demo/review/verdicts-r1.json': verdictsBody,
    'drt_demo/review/readiness.json': readinessBody,
    'drt_demo/delivered.json': JSON.stringify({
      version: 1,
      slug: 'demo',
      acceptedAt: '2026-12-28T00:00:00Z',
      gate: { status: 'PASS' },
      present: { path: 'drt_demo/final/v1.md', version: 1 },
    }),
    'drt_demo/evidence/e1.md': evCard,
    'drt_demo/evidence/e2.md': gapCard,
    'drt_demo/evidence/e3.md': '   ',
    'drt_demo/evidence/e4.md': 'unreadable',
  }, {
    unreadablePaths: new Set(['drt_demo/evidence/e4.md']),
  })
  const ok = await scanRunBundle(src, 'demo', new AbortController().signal)
  assert.equal(ok.kind, 'succeeded')
  assert.equal(ok.face.evidenceCount, 1)
  assert.equal(ok.face.evidenceUnreadable, 1)
  assert.equal(ok.receiptDangling, false)
  assert.equal(ok.receiptDelivery?.path, 'drt_demo/final/v1.md')
  assert.equal(ok.reads.bundle, 'ok')
  assert.equal(ok.reads.question, 'ok')

  // 悬空回执：final/ 可读但缺 v2.md → receiptDangling = true
  const danglingSrc = makeMemoryRunSource({
    'drt_demo/question.md': '# Q\n\nBody\n',
    'drt_demo/final/v1.md': finalBody,
    'drt_demo/delivered.json': JSON.stringify({
      version: 1,
      slug: 'demo',
      acceptedAt: '2026-12-28T00:00:00Z',
      gate: { status: 'PASS' },
      present: { path: 'drt_demo/final/v2.md', version: 2 },
    }),
  })
  const dangling = await scanRunBundle(danglingSrc, 'demo', new AbortController().signal)
  assert.equal(dangling.kind, 'succeeded')
  assert.equal(dangling.receiptDangling, true)
  assert.equal(dangling.receiptDelivery, null)

  // final/ 目录不可读 → 既不误报悬空，也不把未核验回执当已交付（BUG-475）
  const unknownFinalSrc = makeMemoryRunSource({
    'drt_demo/question.md': '# Q\n\nBody\n',
    'drt_demo/final/v1.md': finalBody,
    'drt_demo/delivered.json': JSON.stringify({
      version: 1,
      slug: 'demo',
      acceptedAt: '2026-12-28T00:00:00Z',
      gate: { status: 'PASS' },
      present: { path: 'drt_demo/final/v1.md', version: 1 },
    }),
  }, {
    unreadableDirs: new Set(['drt_demo/final']),
  })
  const unknownFinal = await scanRunBundle(unknownFinalSrc, 'demo', new AbortController().signal)
  assert.equal(unknownFinal.kind, 'succeeded')
  assert.equal(unknownFinal.receiptDangling, false)
  assert.equal(unknownFinal.receiptDelivery, null)
})

test('deriveStatusFeedProjection：finalMissing 与 projectionReopened 均抑制 delivered', async () => {
  const sid = SessionId('sess-scan')
  const receipt = { path: 'drt_demo/final/v1.md', turn: 1, callId: 'c-receipt' }
  const scanned = await scanRunBundle(
    makeMemoryRunSource({
      'drt_demo/question.md': '# Q\n\nBody\n',
      'drt_demo/final/v1.md': '# Final\n\nText\n',
    }),
    'demo',
    new AbortController().signal,
  )
  assert.equal(scanned.kind, 'succeeded')

  const normal = deriveStatusFeedProjection({
    activeBoundSlug: 'demo',
    journalEvents: [],
    cwd: '/ws',
    rawFace: scanned.face,
    receiptDelivery: receipt,
    availabilityFacts: {},
    sessionId: sid,
    t: translateZh,
  })
  assert.equal(normal.delivered, true)
  assert.equal(normal.accepted, true)
  assert.equal(normal.finalMissing, false)

  const missingFinal = deriveStatusFeedProjection({
    activeBoundSlug: 'demo',
    journalEvents: [],
    cwd: '/ws',
    rawFace: scanned.face,
    receiptDelivery: receipt,
    availabilityFacts: { [`${sid}\u0000drt_demo/final/v1.md`]: 'missing' },
    sessionId: sid,
    t: translateZh,
  })
  assert.equal(missingFinal.finalMissing, true)
  assert.equal(missingFinal.delivered, false)
  assert.equal(missingFinal.accepted, false)
  assert.equal(missingFinal.face?.delivered, false)

  // present 只证明“交付过”，没有 delivered.json 就不能冒充验收完成。
  const presentOnly = deriveStatusFeedProjection({
    activeBoundSlug: 'demo',
    journalEvents: [{
      type: 'deliverables/presented',
      seq: 1,
      time: 1,
      data: { turn: 1, callId: 'c-present', files: [{ path: 'drt_demo/final/v1.md' }] },
    }],
    cwd: '/ws',
    rawFace: scanned.face,
    receiptDelivery: null,
    availabilityFacts: {},
    sessionId: sid,
    t: translateZh,
  })
  assert.equal(presentOnly.delivered, true)
  assert.equal(presentOnly.accepted, false, '只有 present、无 delivered.json 时不得算已验收')

  // Rerun / 重开态：question.md 声明 rerun v2 但已交付仍停在 v1 → delivery 抑制
  const rerunScanned = await scanRunBundle(
    makeMemoryRunSource({
      'drt_demo/question.md': '# Q\n> rerun: v2 · evidence-expansion · 2026-12-28\n\nFollow-up\n',
      'drt_demo/final/v1.md': '# Final\n\nOld\n',
    }),
    'demo',
    new AbortController().signal,
  )
  assert.equal(rerunScanned.kind, 'succeeded')
  const reopened = deriveStatusFeedProjection({
    activeBoundSlug: 'demo',
    journalEvents: [],
    cwd: '/ws',
    rawFace: rerunScanned.face,
    receiptDelivery: receipt,
    availabilityFacts: {},
    sessionId: sid,
    t: translateZh,
  })
  assert.equal(reopened.delivered, false)
  assert.equal(reopened.delivery, null)
})
