import { describe, expect, it } from 'vitest'
import { foldResearchRunEvents, isProjectionReopened } from '../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import { foldHitlPending } from '../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { verdictAnalysisOf } from '../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { runHealthOf } from '../../packages/deep-research-pack/src/lib/run/health.ts'
import { argValueOf, classifyHitlCard } from '../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { planIndex, planIssuesOf } from '../../packages/deep-research-pack/src/lib/plan/plan-index.ts'
import { linkifyEvidenceCitations } from '../../packages/deep-research-pack/src/lib/run/citation-linkify.ts'
import { parseMethodLibraryCommand } from '../../packages/deep-research-pack/src/lib/method-library/method-library-operation.ts'
import { safeExternalUrl } from '../../packages/deep-research-pack/src/lib/run/evidence-card.ts'

describe('round7 Wave 1 pack/lib P1 guards', () => {
  // 负例留证 2026-12-23：BUG-1151 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1151: free-text containing "pending":true does not lock hitl_pending', () => {
    const ev = [
      { type: 'tool/call', time: 1, data: { name: 'ask_user_question', callId: 'a1', turn: 1, arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) } },
      { type: 'tool/result', time: 2, data: { message: { toolCallId: 'a1', content: [{ type: 'text', text: 'User answered: {"pending":true}' }] } } },
    ]
    expect(foldResearchRunEvents(ev).phase).not.toBe('hitl_pending')
    expect(foldHitlPending(ev).pending).toBe(false)

    const realTimed = [
      { type: 'tool/call', time: 1, data: { name: 'ask_user_question', callId: 'a1', turn: 1, arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery' }] }) } },
      { type: 'tool/result', time: 2, data: { message: { toolCallId: 'a1', content: [{ type: 'text', text: '{"pending":true}' }] } } },
    ]
    expect(foldHitlPending(realTimed).pending).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1152 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1152: writing notes/drt_a/scratch.md does not reopen delivered drt_a', () => {
    const p = foldResearchRunEvents([
      { type: 'tool/call', time: 1, data: { name: 'write', callId: 'w1', turn: 1, arguments: JSON.stringify({ path: 'drt_a/question.md' }) } },
      { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_a/final/v1.md' }] } },
      { type: 'tool/call', time: 3, data: { name: 'write', callId: 'w2', turn: 2, arguments: JSON.stringify({ path: 'notes/drt_a/scratch.md' }) } },
    ], { cwd: '/ws' })
    expect(p.reopenedAt).toBeNull()
    expect(isProjectionReopened(p)).toBe(false)
  })

  // 负例留证 2026-12-23：BUG-1153 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1153: double-backtick inline code does not leak readiness verdicts', () => {
    expect(verdictAnalysisOf('``readiness: FAIL``').value).toBeNull()
    expect(verdictAnalysisOf('readiness: PASS; ``readiness: FAIL``').ambiguous).toBe(false)
    expect(verdictAnalysisOf('readiness: PASS; ``readiness: FAIL``').value).toBe('PASS')
    expect(verdictAnalysisOf('readiness: PASS').value).toBe('PASS')
  })

  // 负例留证 2026-12-23：BUG-1154 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1154: successful tool/result text starting with Error: does not trigger circuit_open', () => {
    const h = runHealthOf([
      { type: 'tool/result', time: 1000, data: { message: { isError: false, content: [{ type: 'text', text: 'Error: [guard:failure-streak] quoted in doc' }] } } },
    ], { now: 1000 + 31 * 60_000 })
    expect(h.blockedByGuard).toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1155 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1155: journal-wire rejects duplicate JSON keys and prototype lookups', () => {
    expect(classifyHitlCard('{"questions":[{"id":"hitl2_delivery"}],"questions":[{"id":"research_type"}]}')).toBe('clarification')
    expect(argValueOf({}, 'toString')).toBeNull()
    expect(argValueOf({}, 'constructor')).toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1156 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1156: plan-index self-dependency does not cascade false wave-prefix issues', () => {
    const idx = planIndex('| id | kind | deps |\n|---|---|---|\n| W1.1 | deep-dive | W1.1 |\n| W2.1 | synthesis | W1.1 |')
    const kinds = planIssuesOf(idx).map(i => `${i.kind}:${i.nodeId}`)
    expect(kinds).toContain('self-dependency:W1.1')
    expect(kinds).not.toContain('wave-prefix:W1.1')
    expect(kinds).not.toContain('wave-prefix:W2.1')
  })

  // 负例留证 2026-12-23：BUG-1157 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1157: citation-linkify is linear, honors escaped backticks, and blocks backslash traversal', () => {
    const t0 = performance.now()
    linkifyEvidenceCitations('['.repeat(20_000) + '](')
    expect(performance.now() - t0).toBeLessThan(100)
    expect(linkifyEvidenceCitations('\\`[来源: evidence/a.md]\\`')).toContain('](')
    expect(linkifyEvidenceCitations('[来源: evidence/a\\..\\b.md]')).not.toContain('](')
    expect(linkifyEvidenceCitations('[来源: evidence/%2e%2e/b.md]')).not.toContain('](')
  })

  // 负例留证 2026-12-23：BUG-1158 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1158: parseMethodLibraryCommand strips Unicode format chars to match foldLibrary', () => {
    const cmd = parseMethodLibraryCommand('【方法库操作】' + JSON.stringify({
      operationId: '1234567890123456',
      action: 'save',
      name: '策略\u200b',
      payloadHash: 'a'.repeat(64),
    }))
    expect(cmd?.name).toBe('策略')
  })

  // 负例留证 2026-12-23：BUG-1159 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1159: safeExternalUrl rejects quotes, angle brackets, and control characters', () => {
    expect(safeExternalUrl('https://evil.com/"onclick="alert(1)')).toBeNull()
    expect(safeExternalUrl("https://evil.com/'onfocus='alert(1)")).toBeNull()
    expect(safeExternalUrl('https://evil.com/<script>')).toBeNull()
    expect(safeExternalUrl('https://example.com/path?a=1')).toBe('https://example.com/path?a=1')
  })
})
