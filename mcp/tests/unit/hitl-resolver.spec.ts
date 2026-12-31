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
import { createHash } from 'node:crypto'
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

      // 空 review/readiness.json 必须报非法/未确认而非缺失（UI-14 / RS3 跨包传播）
      writeFileSync(join(bundle, 'review', 'readiness.json'), '   \n')
      const emptySnap = inspectWorkspaceReadiness(ws, 'bug872')
      assert.equal(emptySnap.verdict, 'unconfirmed')
      assert.doesNotMatch(emptySnap.summary, /缺席|missing/i)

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
      assert.equal(d2Quick.detail, 'auto_hitl2_finalize_quick_factual: 定稿（按现稿交付）')
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  test('N15/BUG-994：非 quick_factual 的 absent readiness 必须 finalize_partial（补 N15 标题声称但缺失的负控）', () => {
    const absentOther: ReadinessSnapshot = {
      status: 'UNKNOWN',
      verdict: 'absent',
      runType: 'other',
      path: null,
      critical: 0,
      major: 0,
      minor: 0,
      unverified: 0,
      recheckedUrls: 0,
      summary: 'no readiness.json',
      details: { status: 'ABSENT', verdict: 'absent', conditional: false, counts: null, summary: 'no readiness.json' },
    }
    const d = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: absentOther,
    })
    assert.equal(d.action, 'finalize_partial', 'N15/BUG-994：非 quick_factual 的 absent 不得自动定稿（放行 absent 的变异必须在这里红）')
    if (d.action === 'finalize_partial') assert.equal(d.readiness.verdict, 'absent')
  })

  test('N15b：reviewed quick 不得因 quick 类型自动定稿；纯 quick 历史豁免保留', () => {
    const ws = mkdtempSync(join(tmpdir(), 'dsh-mcp-reviewed-quick-'))
    try {
      const reviewed = join(ws, 'drt_reviewed_quick')
      mkdirSync(reviewed, { recursive: true })
      writeFileSync(join(reviewed, 'question.md'), '# Q\n- 研究类型: quick_factual\n')
      writeFileSync(join(reviewed, 'protocol.json'), JSON.stringify({
        status: 'approved',
        approval_basis: 'auto',
        effort: { band: 'quick' },
        gates: { hitl1: 'none', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'off' },
      }))
      const snap = inspectWorkspaceReadiness(ws, 'reviewed_quick')
      assert.equal(snap.runType, 'quick_factual')
      assert.equal(snap.reviewExempt, false)
      const decision = resolveHitlQuestion({
        questions: HITL2_DELIVERY_Q,
        hitlMode: 'auto_all',
        preferences: {},
        autoReruns: 0,
        maxAutoReruns: 1,
        readiness: snap,
      })
      assert.equal(decision.action, 'finalize_partial', 'critic=both 的 quick 缺 review 不得自动定稿')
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

  test('BUG-962：语义卡锚点不中必须 suspend 而非 fallbackToFirst 选错项；detail 记实际选中标签', () => {
    const planNoAnchor: QuestionItem[] = [{
      id: 'hitl1_plan',
      header: '计划确认',
      question: '是否批准该计划？',
      options: [{ label: '修订计划' }, { label: '批准' }],
    }]
    const plan = resolveHitlQuestion({
      questions: planNoAnchor,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(plan.action, 'suspend', 'BUG-962：无「按计划开跑/确认」锚点时不得把 options[0] 当批准')
    assert.equal(plan.mustAskUser, true)
    assert.ok(plan.recommendedAnswers.every(a => a.selected.length > 0), 'suspend 的推荐项不得是空 selected')

    const rerunNoAnchor: QuestionItem[] = [{
      id: 'hitl2_delivery',
      header: '交付确认',
      question: '请确认交付方式',
      options: [{ label: '定稿（按现稿交付）' }, { label: '重跑' }],
    }]
    const rerun = resolveHitlQuestion({
      questions: rerunNoAnchor,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: FAIL_READINESS,
    })
    assert.equal(rerun.action, 'suspend', 'BUG-962：FAIL 无「补研究」锚点时不得选 定稿 却写自动补研')
    assert.equal(rerun.mustAskUser, true)

    const finalizeNoAnchor: QuestionItem[] = [{
      id: 'hitl2_delivery',
      header: '交付确认',
      question: '请确认交付方式',
      options: [{ label: '继续' }, { label: '取消' }],
    }]
    const finalize = resolveHitlQuestion({
      questions: finalizeNoAnchor,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: PASS_READINESS,
    })
    assert.equal(finalize.action, 'suspend', 'BUG-962：PASS 无「定稿」锚点时不得选 options[0] 冒充定稿')

    const planOk = resolveHitlQuestion({
      questions: HITL1_PLAN_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(planOk.action, 'reply')
    assert.deepEqual(planOk.answers[0]?.selected, ['按计划开跑'])
    assert.ok(planOk.detail.includes('按计划开跑'), 'BUG-962：detail 必须记实际选中的标签')

    const rerunOk = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: FAIL_READINESS,
    })
    assert.equal(rerunOk.action, 'reply')
    assert.deepEqual(rerunOk.answers[0]?.selected, ['补研究'])
    assert.ok(rerunOk.detail.includes('补研究'))

    const finalizeOk = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: PASS_READINESS,
    })
    assert.equal(finalizeOk.action, 'reply')
    assert.deepEqual(finalizeOk.answers[0]?.selected, ['定稿（按现稿交付）'])
    assert.ok(finalizeOk.detail.includes('定稿（按现稿交付）'))
  })

  test('BUG-963：文本锚点不得把普通澄清当 HITL 卡；只有结构化 id 才自动决策', () => {
    const textAnchoredClarifications: QuestionItem[][] = [
      [{ id: 'scope_check', question: 'Should we finalize the scope now?', options: [{ label: 'Finalize now' }] }],
      [{ id: 'scope_check', question: '是否现在修订计划？', options: [{ label: '修订计划' }] }],
      [{ id: 'scope_check', question: '请选择研究类型', options: [{ label: '研究类型' }] }],
    ]
    for (const questions of textAnchoredClarifications) {
      for (const hitlMode of ['auto_all', 'auto_hitl1_only', 'interactive_bridge'] as const) {
        const d = resolveHitlQuestion({
          questions,
          hitlMode,
          preferences: {},
          autoReruns: 0,
          maxAutoReruns: 1,
          readiness: PASS_READINESS,
        })
        assert.equal(d.action, 'suspend')
        assert.equal(d.cardKind, 'clarification', 'BUG-963：无结构化 id 的文本锚点只能算澄清')
        assert.equal(d.mustAskUser, true)
        assert.deepEqual(d.recommendedAnswers, [], 'BUG-963：clarification 不得伪造推荐')
      }
    }

    const intake = resolveHitlQuestion({
      questions: HITL1_INTAKE_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(intake.cardKind, 'hitl1_intake')
    assert.equal(intake.action, 'reply')

    const plan = resolveHitlQuestion({
      questions: HITL1_PLAN_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(plan.cardKind, 'hitl1_plan')
    assert.equal(plan.action, 'reply')

    const delivery = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: PASS_READINESS,
    })
    assert.equal(delivery.cardKind, 'hitl2_delivery')
    assert.equal(delivery.action, 'reply')
  })

  test('BUG-964：无选项问题不得产出 selected:[] 推荐；optionless 自动答必须 suspend，interactive 不提供空推荐', () => {
    const optionless: QuestionItem[] = [
      { id: 'research_type', header: '研究类型', question: '请填写研究类型（无选项）' },
    ]
    for (const hitlMode of ['auto_all', 'auto_hitl1_only'] as const) {
      const d = resolveHitlQuestion({
        questions: optionless,
        hitlMode,
        preferences: {},
        autoReruns: 0,
        maxAutoReruns: 1,
      })
      assert.equal(d.action, 'suspend', 'BUG-964：optionless 不得自动回 selected:[]')
      assert.equal(d.mustAskUser, true)
      assert.deepEqual(d.recommendedAnswers, [])
    }

    const interactive = resolveHitlQuestion({
      questions: optionless,
      hitlMode: 'interactive_bridge',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(interactive.action, 'suspend')
    assert.deepEqual(interactive.recommendedAnswers, [])
    assert.equal(interactive.mustAskUser, true)

    const mixed: QuestionItem[] = [
      {
        id: 'research_type',
        header: '研究类型',
        question: '选择研究类型',
        options: [{ label: '事实核查（推荐）' }, { label: '方案比较' }],
      },
      { id: 'depth', header: '深度', question: '请填写深度（无选项）' },
    ]
    const mixedDecision = resolveHitlQuestion({
      questions: mixed,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(mixedDecision.action, 'suspend', 'BUG-964：有一题无推荐时整卡不得自动回')
    assert.equal(mixedDecision.mustAskUser, true)
    assert.ok(mixedDecision.recommendedAnswers.length > 0)
    assert.ok(mixedDecision.recommendedAnswers.every(a => a.selected.length > 0))
    assert.ok(mixedDecision.recommendedAnswers.every(a => a.id !== 'depth'))
  })

  test('BUG-965：推荐匹配排除「不推荐」描述并选到真正推荐项；中英 recommended/default 正例仍命中', () => {
    const negatedFirst: QuestionItem[] = [{
      id: 'research_type',
      header: '研究类型',
      question: '选择研究类型',
      options: [
        { label: '方案比较', description: '不推荐：资料不足时容易失真' },
        { label: '事实核查', description: '推荐：快而准' },
      ],
    }]
    const d1 = resolveHitlQuestion({
      questions: negatedFirst,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d1.action, 'reply')
    assert.deepEqual(d1.answers[0]?.selected, ['事实核查'], 'BUG-965：「不推荐」描述不得被当推荐')

    const englishNegatedFirst: QuestionItem[] = [{
      id: 'research_type',
      header: '研究类型',
      question: '选择研究类型',
      options: [
        { label: 'Comparison', description: 'Not recommended for this brief' },
        { label: 'Fact check', description: 'Recommended for this brief' },
      ],
    }]
    const d2 = resolveHitlQuestion({
      questions: englishNegatedFirst,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d2.action, 'reply')
    assert.deepEqual(d2.answers[0]?.selected, ['Fact check'], 'BUG-965：Not recommended 不得被当推荐')

    const negatedDefault: QuestionItem[] = [{
      id: 'research_type',
      header: '研究类型',
      question: '选择研究类型',
      options: [
        { label: '方案比较', description: '非默认' },
        { label: '事实核查', description: '默认' },
      ],
    }]
    const d3 = resolveHitlQuestion({
      questions: negatedDefault,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d3.action, 'reply')
    assert.deepEqual(d3.answers[0]?.selected, ['事实核查'], 'BUG-965：非默认不得被当默认')

    const recommendedLabel: QuestionItem[] = [{
      id: 'research_type',
      header: '研究类型',
      question: '选择研究类型',
      options: [{ label: '标准调研（推荐）' }, { label: '深度调研' }],
    }]
    const d4 = resolveHitlQuestion({
      questions: recommendedLabel,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d4.action, 'reply')
    assert.deepEqual(d4.answers[0]?.selected, ['标准调研（推荐）'])

    const englishDefaultLabel: QuestionItem[] = [{
      id: 'research_type',
      header: '研究类型',
      question: '选择研究类型',
      options: [{ label: 'Custom' }, { label: 'Default plan' }],
    }]
    const d5 = resolveHitlQuestion({
      questions: englishDefaultLabel,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d5.action, 'reply')
    assert.deepEqual(d5.answers[0]?.selected, ['Default plan'], 'BUG-965：英文 default 正例仍须命中')
  })

  // 负例留证 2026-12-22：BUG-1070 — HITL2 自动补研正则扫否定 description 错选「定稿（按现稿交付）」。
  test('BUG-1070 resolveHitlQuestion：readiness=FAIL 自动补研不得命中含否定 description 的定稿选项', () => {
    const d = resolveHitlQuestion({
      questions: [{
        id: 'hitl2_delivery',
        question: '交付确认',
        options: [
          { label: '定稿（按现稿交付）', description: '不补研究，直接按现稿交付' },
          { label: '补研究', description: '针对缺口补查' },
        ],
      }],
      hitlMode: 'auto_all',
      preferences: {},
      readiness: FAIL_READINESS,
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d.action, 'reply')
    if (d.action === 'reply') {
      assert.deepEqual(d.answers[0]?.selected, ['补研究'])
    }
  })

  // 负例留证 2026-12-22：BUG-1071 — 混有 research_type 与未知澄清题 scope_region 的卡被整卡自动答 options[0]。
  test('BUG-1071 resolveHitlQuestion：混有未知澄清子题的 HITL1 卡必须 suspend 不得猜选 options[0]', () => {
    const mixed = resolveHitlQuestion({
      questions: [
        { id: 'research_type', question: 'Type', options: [{ label: 'comparison' }] },
        { id: 'scope_region', question: '国内还是海外？', options: [{ label: '国内' }, { label: '海外' }] },
      ],
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(mixed.action, 'suspend')
    assert.equal(mixed.mustAskUser, true)
  })

  // 负例留证 2026-12-22：BUG-1078 — hasRecommendedMarker 被 "not the default" / "不是推荐" / "unrecommended" 绕过。
  test('BUG-1078 hasRecommendedMarker：带冠词/系词/un- 前缀的否定表达不得当成推荐项', () => {
    const d = resolveHitlQuestion({
      questions: [
        { id: 'research_type', question: 'Type', options: [{ label: 'Option A (not the default)' }, { label: 'Option B (推荐)' }] },
        { id: 'effort', question: 'Effort', options: [{ label: '选项A（不是推荐）' }, { label: '选项B（推荐）' }] },
        { id: 'lang', question: 'Lang', options: [{ label: 'Option X (unrecommended)' }, { label: 'Option Y (no longer recommended)' }, { label: 'Option Z (not a recommended option)' }, { label: 'Option W (recommended)' }] },
      ],
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
    })
    assert.equal(d.action, 'reply')
    if (d.action === 'reply') {
      assert.deepEqual(d.answers.find(a => a.id === 'research_type')?.selected, ['Option B (推荐)'])
      assert.deepEqual(d.answers.find(a => a.id === 'effort')?.selected, ['选项B（推荐）'])
      assert.deepEqual(d.answers.find(a => a.id === 'lang')?.selected, ['Option W (recommended)'])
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

// 负例留证 2026-12-23：BUG-1122 — 暂缓/跳过/取消等否定词叠加 description 回退不得误选定稿或补研。
test('BUG-1122 hitl-resolver：拒绝暂缓交付/跳过补研究/先修订稍后再确认', () => {
  const decision = resolveHitlQuestion({
    questions: [{
      id: 'hitl2_delivery',
      header: '交付审阅',
      question: '请选择后续动作',
      options: [
        { label: '暂缓交付并补查数据', description: '先补查后再交付' },
        { label: '先修订范围，稍后再确认', description: '暂不定稿' },
      ],
    }],
    hitlMode: 'auto_all',
    preferences: {},
    autoReruns: 0,
    maxAutoReruns: 1,
    readiness: {
      status: 'PASS',
      verdict: 'pass',
      runType: null,
      path: null,
      critical: 0,
      major: 0,
      minor: 0,
      unverified: 0,
      recheckedUrls: 0,
      summary: 'PASS',
      details: { status: 'PASS', verdict: 'pass', conditional: false, counts: null, summary: 'PASS' },
    },
  })
  assert.equal(decision.action, 'suspend', 'BUG-1122：含暂缓/先修订选项不得误选 auto_hitl2_finalize_pass')

  const rerunDecision = resolveHitlQuestion({
    questions: [{
      id: 'hitl2_delivery',
      header: '交付审阅',
      question: '请选择后续动作',
      options: [
        { label: '定稿（跳过补研究）', description: '直接交付' },
      ],
    }],
    hitlMode: 'auto_all',
    preferences: {},
    autoReruns: 0,
    maxAutoReruns: 1,
    readiness: FAIL_READINESS,
  })
  assert.equal(rerunDecision.action, 'suspend', 'BUG-1122：定稿（跳过补研究）不得误选 auto_hitl2_rerun_1')
})

// 负例留证 2026-12-23：BUG-1123 — 混合卡含非标准澄清子题必须挂起；isn't recommended/not a good default/不建议推荐不得当推荐。
test('BUG-1123 hitl-resolver：混合卡挂起澄清子题并拒绝缩略否定推荐', () => {
  const mixed = resolveHitlQuestion({
    questions: [
      { id: 'research_type', header: '类型', question: '类型', options: [{ label: '全景调研（Recommended）' }] },
      { id: 'data_scope', header: '数据边界', question: '是否允许私域数据', options: [{ label: "isn't recommended - 禁止" }, { label: 'not a good default - 放开' }] },
    ],
    hitlMode: 'auto_all',
    preferences: {},
    autoReruns: 0,
    maxAutoReruns: 1,
  })
  assert.equal(mixed.action, 'suspend', 'BUG-1123：混合卡含非标准澄清子题 data_scope 必须挂起交人工')
  assert.equal(mixed.mustAskUser, true)
  assert.equal(mixed.recommendedAnswers.some(a => a.id === 'data_scope'), false, 'BUG-1123：isn\'t recommended / not a good default 不得标为推荐')

  const zhNeg = resolveHitlQuestion({
    questions: [
      { id: 'custom_q', header: '自定义', question: '选择', options: [{ label: '不建议推荐此方案' }] },
    ],
    hitlMode: 'auto_all',
    preferences: {},
    autoReruns: 0,
    maxAutoReruns: 1,
  })
  assert.equal(zhNeg.action, 'suspend')
  assert.equal(zhNeg.recommendedAnswers.length, 0, 'BUG-1123：不建议推荐 不得被识别为推荐')
})

// 负例留证 2026-12-26：M1.1 路径 β — v3 readiness.json 内容哈希失配降级为 conflict，阻断 HitlResolver 自动定稿。
test('M1.1 inspectWorkspaceReadiness + resolveHitlQuestion：v3 内容哈希失配降级 conflict 并阻断 HITL2 自动定稿', () => {
  const ws = mkdtempSync(join(tmpdir(), 'mcp-m11-'))
  try {
    const bundle = join(ws, 'drt_m11')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    const orig = '# Report\n\nVerified claim.\n'
    const sha = createHash('sha256').update(Buffer.from(orig, 'utf8')).digest('hex')
    writeFileSync(join(bundle, 'question.md'), '# Q\n- 研究类型: comparison\n')
    writeFileSync(join(bundle, 'review.md'), '# Review\n\nreadiness: PASS\n')
    writeFileSync(join(bundle, 'final.md'), orig)
    writeFileSync(join(bundle, 'final', 'v1.md'), orig)
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-26T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: sha,
      finalRef: 1,
    }))

    // 1) 正控：哈希匹配 → PASS → 允许自动定稿
    const okSnap = inspectWorkspaceReadiness(ws, 'm11')
    assert.equal(okSnap.status, 'PASS')
    assert.equal(okSnap.verdict, 'pass')
    const okDecision = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: okSnap,
    })
    assert.equal(okDecision.action, 'reply')

    // 2) 审后改 1 字节 final.md → 降级 conflict → 阻断自动定稿
    writeFileSync(join(bundle, 'final.md'), `${orig} `)
    const badSnap = inspectWorkspaceReadiness(ws, 'm11')
    assert.equal(badSnap.verdict, 'conflict')
    assert.equal(badSnap.status, 'UNKNOWN')
    assert.match(badSnap.summary, /内容哈希/)
    const blockedDecision = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: badSnap,
    })
    assert.notEqual(blockedDecision.action, 'reply', 'v3 哈希失配不得自动定稿')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-27：BUG-1263 —— rerun 时 v3 绑定的是工作稿 final.md，不是最新冻结 final/vN。
test('BUG-1263 MCP rerun：v3 绑定 final.md，不被旧 final/v1 假 conflict 阻断', () => {
  const ws = mkdtempSync(join(tmpdir(), 'mcp-b1263-'))
  try {
    const bundle = join(ws, 'drt_rerun')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    const oldFinal = '# Report v1\n\nOld frozen copy.\n'
    const newDraft = '# Report v2\n\nUpdated draft with a newly verified claim.\n'
    const sha = createHash('sha256').update(Buffer.from(newDraft, 'utf8')).digest('hex')
    writeFileSync(join(bundle, 'question.md'), '# Q\n- 研究类型: comparison\n')
    writeFileSync(join(bundle, 'review.md'), '# Review\n\nreadiness: PASS\n')
    writeFileSync(join(bundle, 'final.md'), newDraft)
    writeFileSync(join(bundle, 'final', 'v1.md'), oldFinal)
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 2,
      at: '2026-12-27T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: sha,
      finalRef: 2,
    }))
    const snap = inspectWorkspaceReadiness(ws, 'rerun')
    assert.equal(snap.verdict, 'pass', snap.summary)
    const decision = resolveHitlQuestion({
      questions: HITL2_DELIVERY_Q,
      hitlMode: 'auto_all',
      preferences: {},
      autoReruns: 0,
      maxAutoReruns: 1,
      readiness: snap,
    })
    assert.equal(decision.action, 'reply', 'rerun 的 v3 绑定应对 final.md 生效')

    writeFileSync(join(bundle, 'final.md'), `${newDraft} `)
    assert.equal(inspectWorkspaceReadiness(ws, 'rerun').verdict, 'conflict', '改 final.md 后仍必须 conflict')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('冻结后篡改 final/v1.md（final.md 未动）时 v3 readiness 校验降级 conflict', () => {
  const ws = mkdtempSync(join(tmpdir(), 'mcp-frozen-tamper-'))
  try {
    const bundle = join(ws, 'drt_frozen')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    const orig = '# Report v1\n\nVerified claim.\n'
    const sha = createHash('sha256').update(Buffer.from(orig, 'utf8')).digest('hex')
    writeFileSync(join(bundle, 'question.md'), '# Q\n- 研究类型: comparison\n')
    writeFileSync(join(bundle, 'review.md'), '# Review\n\nreadiness: PASS\n')
    writeFileSync(join(bundle, 'final.md'), orig)
    writeFileSync(join(bundle, 'final', 'v1.md'), `${orig}X`)
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-28T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: sha,
      finalRef: 1,
    }))
    const snap = inspectWorkspaceReadiness(ws, 'frozen')
    assert.equal(snap.verdict, 'conflict', `已冻结 final/v1.md 被篡改后必须 conflict，实得 ${snap.verdict}: ${snap.summary}`)
    assert.match(snap.summary, /final\/v1\.md/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1143 / BUG-1144 / BUG-1222 / BUG-1224 / BUG-1225 — hitl-resolver 混合卡、否定词与多锚点唯一性守卫。
test('BUG-1143: hitl-resolver suspends mixed hitl1_plan and hitl2_delivery cards', () => {
  const r1 = resolveHitlQuestion({
    questions: [
      { id: 'hitl1_plan', question: 'Plan?', options: [{ label: '按计划开跑' }] },
      { id: 'billing_scope', question: 'Approve paid DB?', options: [{ label: '确认购买付费套餐' }, { label: '仅公开' }] },
    ],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
  })
  assert.equal(r1.action, 'suspend')

  const r2 = resolveHitlQuestion({
    questions: [
      { id: 'hitl2_delivery', question: 'FAIL?', options: [{ label: '定稿（按现稿交付）' }, { label: '补研究' }] },
      { id: 'data_scope', question: 'Source?', options: [{ label: '补研究：购买商业库' }, { label: '补研究：仅公开' }] },
    ],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    readiness: FAIL_READINESS,
  })
  assert.equal(r2.action, 'suspend')
})

test('BUG-1144: hitl-resolver rejects Chinese negation suffixes, post-negations, and fullwidth NOT', () => {
  for (const label of ['不要按计划开跑', '确认不执行', 'ＮＯＴ proceed']) {
    assert.equal(resolveHitlQuestion({
      questions: [{ id: 'hitl1_plan', question: 'Plan?', options: [{ label }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    }).action, 'suspend', label)
  }
  const passSnap: ReadinessSnapshot = {
    status: 'PASS', verdict: 'pass', runType: 'other', path: null,
    critical: 0, major: 0, minor: 0, unverified: 0, recheckedUrls: 1, summary: 'pass',
    details: { status: 'PASS', verdict: 'pass', conditional: false, counts: null, summary: 'pass' },
  }
  assert.equal(resolveHitlQuestion({
    questions: [{ id: 'hitl2_delivery', question: 'Done?', options: [{ label: '不能定稿（按现稿交付）' }] }],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1, readiness: passSnap,
  }).action, 'suspend')
  assert.equal(resolveHitlQuestion({
    questions: [{ id: 'hitl2_delivery', question: 'Fail?', options: [{ label: '无需补研究' }] }],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1, readiness: FAIL_READINESS,
  }).action, 'suspend')
  const rec = resolveHitlQuestion({
    questions: [{ id: 'scope', question: 'Scope?', options: [{ label: 'Risky (ＮＯＴ recommended)' }, { label: 'Safe' }] }],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
  })
  assert.equal(rec.action, 'suspend')
  assert.deepEqual('recommendedAnswers' in rec ? rec.recommendedAnswers : [], [])
})

test('BUG-1222: two anchor-matching finalize/plan options suspend instead of picking the first', () => {
  const passSnap: ReadinessSnapshot = {
    status: 'PASS', verdict: 'pass', runType: 'other', path: null,
    critical: 0, major: 0, minor: 0, unverified: 0, recheckedUrls: 1, summary: 'pass',
    details: { status: 'PASS', verdict: 'pass', conditional: false, counts: null, summary: 'pass' },
  }
  assert.equal(resolveHitlQuestion({
    questions: [{ id: 'hitl2_delivery', question: 'Deliver?', options: [
      { label: '定稿（按现稿交付）' },
      { label: '定稿（按现稿交付）并附保留意见' },
    ] }],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1, readiness: passSnap,
  }).action, 'suspend')
  assert.equal(resolveHitlQuestion({
    questions: [{ id: 'hitl1_plan', question: 'Plan?', options: [
      { label: '按计划开跑（推荐）' },
      { label: '按计划开跑（保守版）' },
    ] }],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
  }).action, 'suspend')
})

test('BUG-1224: negated recommendation labels are never recommended (including mixed default/推荐 tokens)', () => {
  for (const label of ['不推荐（默认项）', 'Not recommended (default)', '默认关闭（不推荐）', 'un-recommended option', 'un recommended option']) {
    const r = resolveHitlQuestion({
      questions: [{ id: 'scope_region', question: 'scope?', options: [{ label }, { label: '其他方案' }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    })
    const rec = r.action === 'suspend' ? r.recommendedAnswers.flatMap(a => a.selected) : []
    assert.equal(rec.includes(label), false, label)
  }
  const positive = resolveHitlQuestion({
    questions: [{ id: 'scope_region', question: 'scope?', options: [{ label: '深度调研（推荐）' }, { label: '其他方案' }] }],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
  })
  assert.ok((positive.action === 'suspend' ? positive.recommendedAnswers.flatMap(a => a.selected) : []).includes('深度调研（推荐）'))
})

test('BUG-1225: a function-matcher recommendation containing 暂缓/稍后 is not auto-selected', () => {
  const r = resolveHitlQuestion({
    questions: [{
      id: 'research_type', question: 'Research type?',
      options: [{ label: 'comparison（推荐，暂缓确认）' }, { label: 'quick_factual' }],
    }],
    hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
  })
  const picked = r.action === 'reply' ? r.answers.flatMap(a => a.selected) : []
  assert.equal(picked.includes('comparison（推荐，暂缓确认）'), false)
})
