// session-title-fallback.spec.mjs — BUG-514 下游无「未命名」纯折算守卫（title 派生 + 冷态回执判定）。
//
// 负例留证 2026-12-03：BUG-514——删除 user/inbox/preset 兜底或允许 deriveFallbackSessionTitle 返回空/「未命名」时，
// 空事件与 spliced/图片回合用例立即红；删除 shouldRenameColdUntitled 的 !blank 门禁时，零回合 blank 空壳误触发 rename 红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildColdSessionSummary,
  deriveFallbackSessionTitle,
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
})

test('BUG-514 shouldRenameColdUntitled：只认 top-level 非 blank 且无 title 会话，不碰 blank 空壳与 subagent', () => {
  const topHeader = { id: 's-top', createdAt: 100, cwd: '/repo/research-workspace' }
  assert.equal(shouldRenameColdUntitled(topHeader, { asOfSeq: 5, values: { sessionListMetadata: { blank: false, lastPromptAt: 200 } } }), true)
  assert.equal(shouldRenameColdUntitled(topHeader, { asOfSeq: 5, values: { title: '已有标题', sessionListMetadata: { blank: false, lastPromptAt: 200 } } }), false)
  assert.equal(shouldRenameColdUntitled(topHeader, { asOfSeq: 3, values: { sessionListMetadata: { blank: true, lastPromptAt: null } } }), false)
  assert.equal(shouldRenameColdUntitled({ ...topHeader, parentSession: 'p-1' }, { asOfSeq: 5, values: { sessionListMetadata: { blank: false } } }), false)
  assert.equal(shouldRenameColdUntitled({ ...topHeader, origin: 'subagent' }, { asOfSeq: 5, values: { sessionListMetadata: { blank: false } } }), false)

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
