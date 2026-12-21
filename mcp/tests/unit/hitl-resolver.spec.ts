// hitl-resolver.spec.ts — T0 单元与 fast-check 属性测试：三级零影子 HitlResolver + N3/N4/N15/N18 负控。
//
// 负例留证 2026-12-21（N3）：将 resolveHitlQuestion 中 cardKind === 'clarification' 改为自动回复首项
//   → 下方 N3 单测与 fast-check 属性测试立即报红；还原 → 绿。
// 负例留证 2026-12-21（N4）：将 readiness=FAIL 且 autoReruns>=maxAutoReruns 改为自动放行定稿
//   → 下方 N4 负控用例立即报红；还原 → 绿。
// 负例留证 2026-12-22（N15）：恢复影子 readiness.json 解析或放行 UNKNOWN/BUG-872 矛盾 PASS 进入定稿
//   → 下方 N15 负控用例立即报红；还原 → 绿。
// 负例留证 2026-12-22（N18）：clarification 恢复 fallbackToFirst=true 伪造推荐项
//   → 下方 N18 负控用例立即报红；还原 → 绿。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, test } from 'vitest'
import fc from 'fast-check'
import { inspectWorkspaceReadiness, resolveHitlQuestion, type ReadinessSnapshot } from '../../src/hitl-resolver.ts'
import type { HitlMode, QuestionItem } from '../../src/types.ts'

const HITL1_INTAKE_Q: QuestionItem[] = [
  {
    id: 'research_type',
    header: '研究类型',
    question: '请选择研究类型',
    options: [{ label: '方案比较（对比调研）' }, { label: '事实核查（快查）' }],
  },
  {
    id: 'depth',
    header: '深度',
    question: '选择深度',
    options: [{ label: '标准调研（推荐）' }, { label: '深度调研' }],
  },
  {
    id: 'language',
    header: '语言',
    question: '选择语言',
    options: [{ label: '中文' }, { label: 'English' }],
  },
  {
    id: 'audience',
    header: '受众',
    question: '选择目标读者',
    options: [{ label: '工程技术团队' }, { label: '管理层决策者' }],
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
  verdict: 'pass',
  runType: 'other',
  path: '/tmp/readiness.json',
  critical: 0,
  major: 0,
  minor: 0,
  unverified: 0,
  recheckedUrls: 2,
  summary: 'readiness=PASS',
  details: {
    status: 'PASS',
    verdict: 'pass',
    conditional: false,
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 2 },
    summary: 'readiness=PASS',
  },
}

const FAIL_READINESS: ReadinessSnapshot = {
  status: 'FAIL',
  verdict: 'fail',
  runType: 'other',
  path: '/tmp/readiness.json',
  critical: 2,
  major: 1,
  minor: 0,
  unverified: 1,
  recheckedUrls: 0,
  summary: 'readiness=FAIL (critical=2, major=1)',
  details: {
    status: 'FAIL',
    verdict: 'fail',
    conditional: false,
    counts: { critical: 2, major: 1, minor: 0, unverified: 1, rechecked_urls: 0 },
    summary: 'readiness=FAIL (critical=2, major=1)',
  },
}

describe('HitlResolver V2 三级零影子决策矩阵（T0 + N3/N4/N15/N18）', () => {
  test('auto_all 模式：HITL1-A 双语偏好匹配（含 audience）/ HITL1-B / HITL2(PASS) 全部 L1 自动代答', () => {
    const d1a = resolveHitlQuestion({
      questions: HITL1_INTAKE_Q,
      hitlMode: 'auto_all',
      preferences: { method: 'quick_factual', depth: 'deep', language: 'en', audience: 'executive' },
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d1a.action, 'reply')
    assert.equal(d1a.cardKind, 'hitl1_intake')
    assert.deepEqual(d1a.answers[0]?.selected, ['事实核查（快查）'])
    assert.deepEqual(d1a.answers[1]?.selected, ['深度调研'])
    assert.deepEqual(d1a.answers[2]?.selected, ['English'])
    assert.deepEqual(d1a.answers[3]?.selected, ['管理层决策者'])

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

  test('N3/N18：未知/歧义 clarification 卡片强制 L2 suspend、mustAskUser=true 且禁止伪造 recommendedAnswers', () => {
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
      assert.equal(decision.mustAskUser, true, 'N18：clarification 必须标注 mustAskUser=true')
      assert.deepEqual(decision.recommendedAnswers, [], 'N18：无显式推荐标记时绝不得伪造 recommendedAnswers')
    }
  })

  test('N15：零影子 inspectWorkspaceReadiness 拒 BUG-872 矛盾 PASS 与重复键，非 quick_factual 缺失/损坏 readiness 必须 fail-closed', () => {
    const ws = mkdtempSync(join(tmpdir(), 'dsh-mcp-n15-'))
    try {
      const bundle = join(ws, 'drt_bug872')
      mkdirSync(join(bundle, 'review'), { recursive: true })
      writeFileSync(join(bundle, 'question.md'), '# Q\n- 研究类型: comparison\n')
      // BUG-872：readiness=PASS 但 critical=1 必须被 dsh-deep-research-pack/domain 判为非法（unconfirmed），绝不放行定稿！
      writeFileSync(
        join(bundle, 'review', 'readiness.json'),
        JSON.stringify({ version: 2, readiness: 'PASS', counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }),
      )
      const snap = inspectWorkspaceReadiness(ws, 'bug872')
      assert.equal(snap.verdict, 'unconfirmed')
      assert.notEqual(snap.status, 'PASS')

      const d2 = resolveHitlQuestion({
        questions: HITL2_DELIVERY_Q,
        hitlMode: 'auto_all',
        preferences: {},
        autoReruns: 0,
        maxAutoReruns: 1,
        readiness: snap,
      })
      assert.equal(d2.action, 'finalize_partial', 'N15：BUG-872 矛盾 PASS 绝不得放行定稿')

      // 重复 JSON 键同样必须 fail-closed
      writeFileSync(
        join(bundle, 'review', 'readiness.json'),
        '{"version":2,"readiness":"FAIL","readiness":"PASS","counts":{"critical":0,"major":0,"minor":0,"unverified":0,"rechecked_urls":0}}',
      )
      const dupSnap = inspectWorkspaceReadiness(ws, 'bug872')
      assert.equal(dupSnap.verdict, 'unconfirmed')

      // quick_factual 明确无 review 目录时允许豁免自动定稿
      const quickBundle = join(ws, 'drt_quick1')
      mkdirSync(quickBundle, { recursive: true })
      writeFileSync(join(quickBundle, 'question.md'), '# Q\n- 研究类型: quick_factual\n')
      const quickSnap = inspectWorkspaceReadiness(ws, 'quick1')
      assert.equal(quickSnap.verdict, 'absent')
      assert.equal(quickSnap.runType, 'quick_factual')
      const d2Quick = resolveHitlQuestion({
        questions: HITL2_DELIVERY_Q,
        hitlMode: 'auto_all',
        preferences: {},
        autoReruns: 0,
        maxAutoReruns: 1,
        readiness: quickSnap,
      })
      assert.equal(d2Quick.action, 'reply')
      assert.equal(d2Quick.detail, 'auto_hitl2_finalize_quick_factual')
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  test('N4：HITL2 遇 readiness=FAIL 有界补研（autoReruns < max），耗尽后强制 finalize_partial 绝不放行 present', () => {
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
    assert.equal(d2.mustAskUser, false)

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

  test('PBT（fast-check）：随机非锚定问询永不误判自动代答且不伪造推荐项；FAIL 达上限永不放行定稿', () => {
    const safeTextArb = fc.string({ minLength: 1, maxLength: 40 }).filter(
      s => !/研究类型|research type|按计划开跑|修订计划|run as planned|revise plan|定稿|finalize|deliver as[- ]is|推荐|recommended|默认|default/i.test(s),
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
        assert.equal(decision.mustAskUser, true)
        assert.deepEqual(decision.recommendedAnswers, [])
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
