// hitl-resolver.spec.ts — T0 单元与 fast-check 属性测试：三级 HitlResolver + N3/N4 负控。
//
// 负例留证 2026-12-21（N3）：将 resolveHitlQuestion 中 cardKind === 'clarification' 改为自动回复首项
//   → 下方 N3 单测与 fast-check 属性测试立即报红；还原 → 绿。
// 负例留证 2026-12-21（N4）：将 readiness=FAIL 且 autoReruns>=maxAutoReruns 改为自动放行定稿
//   → 下方 N4 负控用例立即报红；还原 → 绿。
import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import fc from 'fast-check'
import { resolveHitlQuestion, type ReadinessSnapshot } from '../../src/hitl-resolver.ts'
import type { HitlMode, QuestionItem } from '../../src/types.ts'

const HITL1_INTAKE_Q: QuestionItem[] = [
  {
    id: 'research_type',
    header: '研究类型',
    question: '请选择研究类型',
    options: [{ label: 'comparison（对比调研）' }, { label: 'quick_factual（快查）' }],
  },
  {
    id: 'depth',
    header: '深度',
    question: '选择深度',
    options: [{ label: '标准调研（推荐）' }, { label: '深度调研' }],
  },
]

const HITL1_PLAN_Q: QuestionItem[] = [
  {
    id: 'hitl1_plan',
    header: '计划确认',
    question: '请确认执行计划',
    options: [{ label: '按计划开跑' }, { label: '修订计划' }],
  },
]

const HITL2_DELIVERY_Q: QuestionItem[] = [
  {
    id: 'hitl2_delivery',
    header: '交付确认',
    question: '请确认交付方式',
    options: [{ label: '定稿（按现稿交付）' }, { label: '补研究' }, { label: '改说法' }],
  },
]

const PASS_READINESS: ReadinessSnapshot = {
  status: 'PASS',
  path: '/tmp/readiness.json',
  critical: 0,
  major: 0,
  summary: 'readiness=PASS',
}

const FAIL_READINESS: ReadinessSnapshot = {
  status: 'FAIL',
  path: '/tmp/readiness.json',
  critical: 2,
  major: 1,
  summary: 'readiness=FAIL (critical=2, major=1)',
}

describe('HitlResolver 三级决策矩阵（T0 + N3/N4）', () => {
  test('auto_all 模式：HITL1-A / HITL1-B / HITL2(PASS) 全部 L1 自动代答并尊重偏好', () => {
    const d1a = resolveHitlQuestion({
      questions: HITL1_INTAKE_Q,
      hitlMode: 'auto_all',
      preferences: { method: 'quick_factual', depth: '深度调研' },
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d1a.action, 'reply')
    assert.equal(d1a.cardKind, 'hitl1_intake')
    assert.deepEqual(d1a.answers[0]?.selected, ['quick_factual（快查）'])
    assert.deepEqual(d1a.answers[1]?.selected, ['深度调研'])

    const d1b = resolveHitlQuestion({
      questions: HITL1_PLAN_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d1b.action, 'reply')
    assert.equal(d1b.cardKind, 'hitl1_plan')
    assert.deepEqual(d1b.answers[0]?.selected, ['按计划开跑'])

    const d2 = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: PASS_READINESS,
    })
    assert.equal(d2.action, 'reply')
    assert.equal(d2.cardKind, 'hitl2_delivery')
    assert.deepEqual(d2.answers[0]?.selected, ['定稿（按现稿交付）'])
  })

  test('N3：未知/歧义 clarification 卡片在所有模式下绝不猜答，强制 L2 suspend', () => {
    const clarify: QuestionItem[] = [{
      id: 'ambiguous_region',
      header: '市场范围',
      question: '您是指北美还是东南亚客户群体？',
      options: [{ label: '北美' }, { label: '东南亚' }],
    }]
    for (const hitlMode of ['auto_all', 'auto_hitl1_only', 'interactive_bridge'] as const) {
      const decision = resolveHitlQuestion({
        questions: clarify,
        hitlMode,
        preferences: {},
        autoReruns: 0,
        maxAutoReruns: 1,
      })
      assert.equal(decision.action, 'suspend', `mode=${hitlMode} 遇未知澄清问题必须挂起，绝不猜答`)
      assert.equal(decision.cardKind, 'clarification')
    }
  })

  test('N4：HITL2 遇 readiness=FAIL 有界补研（autoReruns < max），耗尽后强制 finalize_partial 绝不放行 present', () => {
    // 第 1 次 FAIL（0 < 1）：允许触发 1 次带显式 custom 授权的补研究
    const first = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: FAIL_READINESS,
    })
    assert.equal(first.action, 'reply')
    assert.equal(first.nextAutoReruns, 1)
    assert.deepEqual(first.answers[0]?.selected, ['补研究'])
    assert.ok((first.answers[0]?.custom ?? '').includes('rerun-triage'))

    // 第 2 次 FAIL（1 >= 1）：达到上限，必须 finalize_partial，绝不返回定稿 reply
    const second = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 1,
      maxAutoReruns: 1,
      readiness: FAIL_READINESS,
    })
    assert.equal(second.action, 'finalize_partial')
    assert.equal(second.readiness.status, 'FAIL')
  })

  test('auto_hitl1_only 与 interactive_bridge 挂起边界', () => {
    const d1 = resolveHitlQuestion({
      questions: HITL1_INTAKE_Q,
      hitlMode: 'auto_hitl1_only',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d1.action, 'reply')

    const d2 = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_hitl1_only',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: PASS_READINESS,
    })
    assert.equal(d2.action, 'suspend')

    for (const q of [HITL1_INTAKE_Q, HITL1_PLAN_Q, HITL2_DELIVERY_Q]) {
      const db = resolveHitlQuestion({
        questions: q,
        hitlMode: 'interactive_bridge',
        preferences: {},
        autoReruns: 0,
        maxAutoReruns: 1,
        readiness: PASS_READINESS,
      })
      assert.equal(db.action, 'suspend')
    }
  })

  test('PBT（fast-check）：随机非锚定问询永不误判自动代答；FAIL 达上限永不放行定稿', () => {
    const safeTextArb = fc.string({ minLength: 1, maxLength: 40 }).filter(
      s => !/研究类型|research type|按计划开跑|修订计划|run as planned|revise plan|定稿|finalize|deliver as[- ]is/i.test(s),
    )
    const safeIdArb = fc.stringMatching(/^[a-z][a-z0-9_]{1,15}$/).filter(
      id => id !== 'research_type' && id !== 'hitl1_plan' && id !== 'hitl2_delivery',
    )
    const modeArb = fc.constantFrom<HitlMode>('auto_all', 'auto_hitl1_only', 'interactive_bridge')

    fc.assert(
      fc.property(safeIdArb, safeTextArb, safeTextArb, modeArb, (id, qText, optText, hitlMode) => {
        const decision = resolveHitlQuestion({
          questions: [{ id, question: qText, options: [{ label: optText }] }],
          hitlMode,
          preferences: {},
          autoReruns: 0,
          maxAutoReruns: 1,
        })
        assert.equal(decision.cardKind, 'clarification')
        assert.equal(decision.action, 'suspend')
      }),
      { numRuns: 100 },
    )

    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3 }), (maxAutoReruns) => {
        const decision = resolveHitlQuestion({
          questions: HITL2_DELIVERY_Q,
          hitlMode: 'auto_all',
          preferences: {},
          autoReruns: maxAutoReruns,
          maxAutoReruns,
          readiness: FAIL_READINESS,
        })
        assert.equal(decision.action, 'finalize_partial')
      }),
      { numRuns: 20 },
    )
  })
})
