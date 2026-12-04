// session-title-fallback.spec.mjs — BUG-514 下游无「未命名」纯折算守卫（title 派生 + 冷态回执判定）。
//
// 负例留证 2026-12-03：BUG-514——删除 user/inbox/preset 兜底或允许 deriveFallbackSessionTitle 返回空/「未命名」时，
// 空事件与 spliced/图片回合用例立即红；删除 shouldRenameColdUntitled 的 !blank 门禁时，零回合 blank 空壳误触发 rename 红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildColdSessionSummary,
  deriveFallbackSessionTitle,
  isPlaceholderCoachTitle,
  isResearchRunActiveInEvents,
  shouldRenameColdUntitled,
} from '../../../packages/deep-research-pack/src/session-title-fallback.ts'

test('BUG-514 deriveFallbackSessionTitle：按 user → inbox → assistant → preset·工作区派生可读非空标题', () => {
  const header = { id: 'session-1', createdAt: 1796263000000, cwd: '/tmp/research-workspace', agentPreset: 'lead' }

  assert.equal(
    deriveFallbackSessionTitle(header, [
      { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: '<system-reminder>meta</system-reminder>' }] } },
      { type: 'user/message', seq: 2, data: { content: [{ type: 'text', text: '  分析 2026 固态电池\n商业化节奏  ' }] } },
    ]),
    '分析 2026 固态电池 商业化节奏',
  )

  assert.equal(
    deriveFallbackSessionTitle(header, [
      { type: 'agent/inbox/spliced', seq: 1, data: { inserted: [{ content: [{ type: 'text', text: '请执行 claim 核查' }] }] } },
    ]),
    '请执行 claim 核查',
  )

  assert.equal(
    deriveFallbackSessionTitle(header, [
      { type: 'assistant/message', seq: 1, data: { message: { content: [{ type: 'text', text: '已完成初步梳理' }] } } },
    ]),
    '已完成初步梳理',
  )

  // 纯空回合 / 图片回合 / 无文本：按 presetLabels 或 preset id + cwd 兜底，绝不返回空或「未命名」
  const noText = deriveFallbackSessionTitle(header, [
    { type: 'user/message', seq: 1, data: { content: [{ type: 'image', mediaId: 'img-1' }] } },
    { type: 'turn/start', seq: 2 },
  ], { presetLabels: { lead: 'Deep Research Lead' } })
  assert.equal(noText, 'Deep Research Lead · research-workspace')
  assert.equal(deriveFallbackSessionTitle(header, []), 'lead · research-workspace')
  assert.notEqual(noText, '未命名')
  assert.notEqual(noText, '')

  // 无 cwd 与未知 preset 也有确定性非空标题
  assert.equal(deriveFallbackSessionTitle({ id: 's-2', createdAt: 1 }, []), '研究会话')

  // goal/change 课题名优先于口语化首句，且忽略 <goal_round> 等系统注入
  assert.equal(
    deriveFallbackSessionTitle(header, [
      { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: '<goal_round>continue</goal_round>' }] } },
      { type: 'user/message', seq: 2, data: { content: [{ type: 'text', text: '录进去那你就帮我看一看工业自动化行业' }] } },
      { type: 'goal/change', seq: 3, data: { goal: { objective: '完成「2026年工业自动化竞争格局」标准深度研究报告' } } },
    ]),
    '2026年工业自动化竞争格局',
  )
  assert.equal(isPlaceholderCoachTitle('方法编辑'), true)
  assert.equal(isPlaceholderCoachTitle('Method Editor'), true)
  assert.equal(isPlaceholderCoachTitle('真实研究标题'), false)
  assert.equal(isResearchRunActiveInEvents({ id: 'method-coach-1', createdAt: 1, agentPreset: 'method-editor' }, [{ type: 'agent-preset/selected', data: { agentPreset: 'lead' } }]), true)
  assert.equal(isResearchRunActiveInEvents({ id: 'method-coach-1', createdAt: 1, agentPreset: 'method-editor' }, [{ type: 'user/message', data: { content: [{ type: 'text', text: '访谈开始' }] } }]), false)
})

test('BUG-514 shouldRenameColdUntitled：只认 top-level 非 blank 且无 title 会话，不碰 blank 空壳与 subagent', () => {
  const topHeader = { id: 's-top', createdAt: 100, cwd: '/repo/research-workspace' }
  assert.equal(shouldRenameColdUntitled(topHeader, { asOfSeq: 5, values: { sessionListMetadata: { blank: false, lastPromptAt: 200 } } }), true)
  assert.equal(shouldRenameColdUntitled(topHeader, { asOfSeq: 5, values: { title: '已有标题', sessionListMetadata: { blank: false, lastPromptAt: 200 } } }), false)
  assert.equal(shouldRenameColdUntitled(topHeader, { asOfSeq: 3, values: { sessionListMetadata: { blank: true, lastPromptAt: null } } }), false)
  assert.equal(shouldRenameColdUntitled({ ...topHeader, parentSession: 'p-1' }, { asOfSeq: 5, values: { sessionListMetadata: { blank: false } } }), false)
  assert.equal(shouldRenameColdUntitled({ ...topHeader, origin: 'subagent' }, { asOfSeq: 5, values: { sessionListMetadata: { blank: false } } }), false)

  // 占位标题「方法编辑」一旦绑定 researchRun 或切为 lead，必须重命名；纯 method-editor 会话保持不动
  assert.equal(
    shouldRenameColdUntitled(
      { id: 'method-coach-1', createdAt: 100, cwd: '/repo/research-workspace', agentPreset: 'method-editor' },
      { asOfSeq: 12, values: { title: '方法编辑', researchRun: { slug: 'industrial-automation' }, sessionListMetadata: { blank: false, lastPromptAt: 200 } } },
    ),
    true,
  )
  assert.equal(
    shouldRenameColdUntitled(
      { id: 'method-coach-1', createdAt: 100, cwd: '/repo/research-workspace', agentPreset: 'method-editor' },
      { asOfSeq: 12, values: { title: '方法编辑', agentPreset: 'method-editor', sessionListMetadata: { blank: false, lastPromptAt: 200 } } },
    ),
    false,
  )

  const summary = buildColdSessionSummary(
    topHeader,
    'current',
    { asOfSeq: 9, values: { title: '恢复标题', sessionListMetadata: { blank: false, lastPromptAt: 500 } } },
  )
  assert.deepEqual(summary, {
    sessionId: 's-top',
    updatedAt: 500,
    agentAvailable: false,
    formatStatus: 'current',
    running: false,
    blank: false,
    cwd: '/repo/research-workspace',
    projections: {
      kind: 'cached',
      asOfSeq: 9,
      values: { title: '恢复标题', sessionListMetadata: { blank: false, lastPromptAt: 500 } },
    },
  })
})

// 负例留证 2026-12-04：BUG-554——deriveFallbackSessionTitle 未剥离 <system_notice> 与 Markdown `# ` 且未把「新研究/未命名研究」纳入占位集合；红配方：移除 INLINE_SYSTEM_TAG_RE/MARKDOWN_HEADING_RE 或缩回 UNUSABLE_SESSION_TITLES → BUG-554 用例红。
test('BUG-554 deriveFallbackSessionTitle & shouldRenameColdUntitled：剥离 system_notice / Markdown # 并识别通用占位标题', () => {
  const header = { id: 's-554', createdAt: 1796263000000, cwd: '/tmp/ws', agentPreset: 'lead' }

  assert.equal(
    deriveFallbackSessionTitle(header, [
      { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: '<system_notice>已切换至深度研究角色</system_notice>' }] } },
      { type: 'user/message', seq: 2, data: { content: [{ type: 'text', text: '# 2026 GPU 推理成本对比' }] } },
    ]),
    '2026 GPU 推理成本对比',
  )

  assert.equal(
    deriveFallbackSessionTitle(header, [
      { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: '<system_notice>mode=lead</system_notice> ## 欧洲电网储能瓶颈调研' }] } },
    ]),
    '欧洲电网储能瓶颈调研',
  )

  for (const placeholder of ['新研究', 'New Research', '未命名研究', 'Untitled research']) {
    assert.equal(
      shouldRenameColdUntitled(header, {
        asOfSeq: 2,
        values: { title: placeholder, sessionListMetadata: { blank: false, lastPromptAt: 100 } },
      }),
      true,
      `BUG-554：冷态占位标题 "${placeholder}" 必须允许重新派生持久化标题`,
    )
  }
})
