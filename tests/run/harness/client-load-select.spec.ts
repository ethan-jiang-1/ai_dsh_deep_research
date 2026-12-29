// client-load 绑定会话选择：只选 lead 根（BUG-142）。
// 负例留证 2026-11-13：BUG-142——富 method-editor 会话被选为 run 会话 → 状态页假红。
// 还原法 = selectBoundSession 去掉 agentPreset==='lead' 过滤。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { selectBoundSession } from '../../../checks/lib/harness/cockpit-smoke-predicates.ts'

interface BoundSessionCandidate {
  readonly sessionId: string
  readonly agentPreset: string
  readonly eventCount: number
  readonly title: string
}

const candidate = (id: string, preset: string, count: number, title = id): BoundSessionCandidate =>
  ({ sessionId: id, agentPreset: preset, eventCount: count, title })

function pickBoundSession(
  candidates: readonly BoundSessionCandidate[],
  titleCounts: ReadonlyMap<string, number>,
  richFloor?: number,
): BoundSessionCandidate | null {
  const result: unknown = selectBoundSession(candidates, titleCounts, richFloor)
  if (result === null) return null
  if (
    typeof result === 'object'
    && 'sessionId' in result && typeof result.sessionId === 'string'
    && 'agentPreset' in result && typeof result.agentPreset === 'string'
    && 'eventCount' in result && typeof result.eventCount === 'number'
    && 'title' in result && typeof result.title === 'string'
  ) {
    return {
      sessionId: result.sessionId,
      agentPreset: result.agentPreset,
      eventCount: result.eventCount,
      title: result.title,
    }
  }
  throw new Error('unexpected selectBoundSession return shape')
}

test('BUG-142 只选 lead 根；富 coach 会话被排除', () => {
  const titles = new Map([['lead-1', 1], ['coach-1', 1]])
  const picked = pickBoundSession([candidate('coach-1', 'method-editor', 500), candidate('lead-1', 'lead', 80)], titles, 60)
  assert.equal(picked?.sessionId, 'lead-1')
  assert.equal(pickBoundSession([candidate('coach-1', 'method-editor', 500)], titles, 60), null)
  assert.equal(pickBoundSession([candidate('lead-1', 'lead', 10)], titles, 60)?.sessionId, 'lead-1')
})
