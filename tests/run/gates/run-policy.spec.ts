import { test } from 'vitest'
import assert from 'node:assert/strict'
import { evaluateRunPolicyFromTexts } from '../../../packages/deep-research-pack/src/lib/run/run-policy.ts'

const quickQ = '# Q\n- 研究类型: quick_factual\n'
const otherQ = '# Q\n- 研究类型: exploration\n'

function quickProtocol(gates: Record<string, string>): string {
  return JSON.stringify({
    status: 'approved',
    approval_basis: 'auto',
    effort: { band: 'quick' },
    gates: { hitl1: 'none', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'off', ...gates },
  })
}

test('run-policy：quick 是运行类型，review 义务由 approved gates 单源派生', () => {
  // 历史无 protocol / 纯快答 / 真实 reviewed quick 都必须保留 quick 类型。
  const legacy = evaluateRunPolicyFromTexts({ qText: quickQ, protocolPresent: false, protocolText: null })
  assert.equal(legacy.isQuick, true)
  assert.equal(legacy.review?.reviewExempt, true)
  assert.equal(legacy.conflict, null)

  for (const gates of [
    { critic: 'none', hitl2: 'none', claim_verification: 'off' },
    { critic: 'light', hitl2: 'review', claim_verification: 'off' },
    { critic: 'both', hitl2: 'review', claim_verification: 'off' },
  ]) {
    const policy = evaluateRunPolicyFromTexts({ qText: quickQ, protocolPresent: true, protocolText: quickProtocol(gates) })
    assert.equal(policy.conflict, null, JSON.stringify(gates))
    assert.equal(policy.isQuick, true, JSON.stringify(gates))
    assert.equal(policy.review?.criticReview, gates.critic !== 'none', JSON.stringify(gates))
    assert.equal(policy.review?.reviewExempt, gates.critic === 'none', JSON.stringify(gates))
  }

  // 真实 quick 的 claim_verification=on 也必须生效（critic=both → full；light → claims）。
  const full = evaluateRunPolicyFromTexts({
    qText: quickQ,
    protocolPresent: true,
    protocolText: quickProtocol({ critic: 'both', claim_verification: 'on' }),
  })
  assert.equal(full.review?.claimPolicy, 'full')
  assert.equal(full.review?.reviewExempt, false)
  const claims = evaluateRunPolicyFromTexts({
    qText: quickQ,
    protocolPresent: true,
    protocolText: quickProtocol({ critic: 'light', claim_verification: 'on' }),
  })
  assert.equal(claims.review?.claimPolicy, 'claims')
  // claim_verification=on 但 critic=none 没有 claim 执行面：schema/anchor 都 fail-closed，不允许被 quick 吞掉。
  const noneClaim = evaluateRunPolicyFromTexts({
    qText: quickQ,
    protocolPresent: true,
    protocolText: quickProtocol({ critic: 'none', hitl2: 'none', claim_verification: 'on' }),
  })
  assert.equal(noneClaim.isQuick, false)
  assert.equal(noneClaim.conflict?.code, 'protocol_conflict')
})

test('run-policy：approved quick 的 plan-card/评审变体仍为 quick，但 deep/draft/card/tamper 一律 conflict', () => {
  const planQuick = evaluateRunPolicyFromTexts({
    qText: quickQ,
    protocolPresent: true,
    protocolText: JSON.stringify({
      status: 'approved',
      approval_basis: 'card',
      effort: { band: 'quick' },
      gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic: 'light', claim_verification: 'off' },
    }),
  })
  assert.equal(planQuick.isQuick, true, 'quick band + card/projection 也是合法 quick 变体')
  assert.equal(planQuick.conflict, null)

  const deepProto = JSON.stringify({
    status: 'approved',
    approval_basis: 'auto',
    effort: { band: 'deep' },
    gates: { hitl1: 'none', hitl2: 'review', critic: 'both', claim_verification: 'on' },
  })
  for (const [label, input] of [
    ['deep protocol + quick question', { qText: quickQ, protocolPresent: true, protocolText: deepProto }],
    ['draft quick protocol', { qText: quickQ, protocolPresent: true, protocolText: JSON.stringify({ status: 'draft', approval_basis: null, effort: { band: 'quick' }, gates: { hitl1: 'none', hitl2: 'none', critic: 'none', claim_verification: 'off' } }) }],
    ['card + hitl1 none', { qText: quickQ, protocolPresent: true, protocolText: JSON.stringify({ status: 'approved', approval_basis: 'card', effort: { band: 'quick' }, gates: { hitl1: 'none', hitl2: 'none', critic: 'none', claim_verification: 'off' } }) }],
    ['corrupt protocol', { qText: quickQ, protocolPresent: true, protocolText: '{bad-json' }],
    ['invalid gate', { qText: quickQ, protocolPresent: true, protocolText: quickProtocol({ critic: 'invalid' }) }],
  ] as const) {
    const policy = evaluateRunPolicyFromTexts(input)
    assert.equal(policy.isQuick, false, label)
    assert.equal(policy.review, null, label)
    assert.equal(policy.conflict?.code, 'protocol_conflict', label)
  }

  // 非 quick 的 question 不因 protocol 自述 quick 获得豁免，也不报 conflict（保持 fail-safe）。
  const otherQuestion = evaluateRunPolicyFromTexts({
    qText: otherQ,
    protocolPresent: true,
    protocolText: quickProtocol({ critic: 'light' }),
  })
  assert.equal(otherQuestion.isQuick, false)
  assert.equal(otherQuestion.review, null)
  assert.equal(otherQuestion.conflict, null)
})
