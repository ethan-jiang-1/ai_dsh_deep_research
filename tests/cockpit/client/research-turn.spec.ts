// research-turn.spec.mjs — Turn 级里程碑 fold 与 ResearchMilestoneCard 组件回归。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../css-module-helpers.mjs'
import { researchTurnDefinition } from '../../../packages/deep-research-pack/src/client/research-status/research-turn.ts'
import { ResearchMilestoneCard } from '../../../packages/deep-research-pack/src/client/research-status/ResearchMilestoneCard.tsx'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { makeTranslator } from '../client-dom-helpers.mjs'

const tZh = makeTranslator(zh)

test('researchTurnDefinition：捕获 protocol.json / review.md 与 deliverables/presented 终稿里程碑', () => {
  const turnStart = { type: 'turn/start', seq: 1, data: { turn: 2 } }
  assert.deepEqual(researchTurnDefinition.match(turnStart), { id: '2', role: 'start' })
  let state = researchTurnDefinition.start({}, { event: turnStart, role: 'start', location: { kind: 'session' } }, { previous: () => undefined })

  const protoCall = { type: 'tool/call', seq: 2, data: { turn: 2, name: 'write', arguments: JSON.stringify({ file_path: 'drt_x/protocol.json' }) } }
  state = researchTurnDefinition.update({ state }, { event: protoCall, role: 'update', location: { kind: 'session' } })

  const presentEv = { type: 'deliverables/presented', seq: 5, data: { turn: 2, files: [{ path: 'drt_x/final/v1.md' }] } }
  state = researchTurnDefinition.update({ state }, { event: presentEv, role: 'update', location: { kind: 'session' } })

  const data = researchTurnDefinition.buildLocationData({ state }, 'turn', null)
  assert.ok(data !== null)
  assert.equal(data.value.milestones.length, 2)
  assert.equal(data.value.milestones[0]?.kind, 'protocol')
  assert.equal(data.value.milestones[1]?.kind, 'delivered')
})

// 负例留证 2026-11-28：BUG-474——research-turn.ts 硬编码了非 DSH 工具名 write_file/edit_file，
// 且漏掉 filePath/file 字段与对象形态 arguments，导致真实 write/edit/multiedit 永不触发 protocol/review 里程碑。
// 红配方：把 WRITE_TOOLS 改回只认 write_file/edit_file → 本例红（milestones.length=0）。
test('BUG-474 researchTurnDefinition：识别真实 DSH write/edit/multiedit 与 filePath/对象参数，并拒绝 read 与非 drt_ 路径', () => {
  const turnStart = { type: 'turn/start', seq: 1, data: { turn: 5 } }
  let state = researchTurnDefinition.start({}, { event: turnStart, role: 'start', location: { kind: 'session' } }, { previous: () => undefined })

  // 真实 wire：write + 对象参数 + filePath
  state = researchTurnDefinition.update({ state }, {
    event: { type: 'tool/call', seq: 2, data: { turn: 5, name: 'write', arguments: { filePath: 'drt_demo/protocol.json' } } },
    role: 'update',
    location: { kind: 'session' },
  })
  // 真实 wire：multiedit + JSON 字符串 + file_path
  state = researchTurnDefinition.update({ state }, {
    event: { type: 'tool/call', seq: 3, data: { turn: 5, name: 'multiedit', arguments: JSON.stringify({ file_path: 'archive/drt_demo/review.md' }) } },
    role: 'update',
    location: { kind: 'session' },
  })
  // 负控：read 工具与非 drt_ 目录下的无关文件不得触发里程碑
  state = researchTurnDefinition.update({ state }, {
    event: { type: 'tool/call', seq: 4, data: { turn: 5, name: 'read', arguments: { file_path: 'drt_other/protocol.json' } } },
    role: 'update',
    location: { kind: 'session' },
  })
  state = researchTurnDefinition.update({ state }, {
    event: { type: 'tool/call', seq: 5, data: { turn: 5, name: 'edit', arguments: { path: 'notes/review.md' } } },
    role: 'update',
    location: { kind: 'session' },
  })

  const data = researchTurnDefinition.buildLocationData({ state }, 'turn', null)
  assert.ok(data !== null)
  assert.deepEqual(
    data.value.milestones.map((m) => [m.kind, m.path]),
    [['protocol', 'drt_demo/protocol.json'], ['review', 'archive/drt_demo/review.md']],
  )
})

test('ResearchMilestoneCard：无里程碑返回 null；有交付里程碑渲染阅读终稿按钮', () => {
  const empty = renderToStaticMarkup(createElement(ResearchMilestoneCard, {
    sessionId: 's1',
    turn: { turn: 1, end: { seq: 10 }, data: { get: () => undefined } },
    seq: 10,
    openFile: () => {},
    openStatus: () => {},
    openFinal: () => {},
    t: tZh,
  }))
  assert.equal(empty, '')

  const html = renderToStaticMarkup(createElement(ResearchMilestoneCard, {
    sessionId: 's1',
    turn: {
      turn: 2,
      end: { seq: 10 },
      data: {
        get: (key) => (key === 'deep-research-milestone' ? { milestones: [{ kind: 'delivered', path: 'drt_x/final/v1.md', seq: 5 }] } : undefined),
      },
    },
    seq: 10,
    openFile: () => {},
    openStatus: () => {},
    openFinal: () => {},
    t: tZh,
  }))
  assert.match(html, /研究报告已正式交付/)
  assert.match(html, /阅读终稿/)
  assert.match(html, /已交付/, '里程碑标签必须使用本地化中文，不得裸露 delivered')
  assert.doesNotMatch(html, />delivered</, '中文界面不得裸露内部英文枚举 delivered')
})

test('ResearchMilestoneCard：同回合已有原生 ui-deliverables 终稿交付卡时自动去重 delivered 行，但保留 protocol/review', () => {
  const onlyDelivered = renderToStaticMarkup(createElement(ResearchMilestoneCard, {
    sessionId: 's1',
    turn: {
      turn: 4,
      end: { seq: 12 },
      data: {
        get: (key) => {
          if (key === 'deep-research-milestone') {
            return { milestones: [{ kind: 'delivered', path: 'drt_x/final/readable-v1.md', seq: 8 }] }
          }
          if (key === 'deliverables') {
            return { produced: [], presented: [{ seq: 8, index: 0, path: 'drt_x/final/readable-v1.md' }] }
          }
          return undefined
        },
      },
    },
    seq: 12,
    openFile: () => {},
    openStatus: () => {},
    openFinal: () => {},
    t: tZh,
  }))
  assert.equal(onlyDelivered, '', '已有原生 ui-deliverables 交付卡时不再重复渲染 delivered 横条')

  const withReview = renderToStaticMarkup(createElement(ResearchMilestoneCard, {
    sessionId: 's1',
    turn: {
      turn: 4,
      end: { seq: 12 },
      data: {
        get: (key) => {
          if (key === 'deep-research-milestone') {
            return {
              milestones: [
                { kind: 'review', path: 'drt_x/review.md', seq: 6 },
                { kind: 'delivered', path: 'drt_x/final/readable-v1.md', seq: 8 },
              ],
            }
          }
          if (key === 'deliverables') {
            return { produced: [], presented: [{ seq: 8, index: 0, path: 'drt_x/final/readable-v1.md' }] }
          }
          return undefined
        },
      },
    },
    seq: 12,
    openFile: () => {},
    openStatus: () => {},
    openFinal: () => {},
    t: tZh,
  }))
  assert.match(withReview, /已完成对抗审查/)
  assert.match(withReview, /审查/)
  assert.doesNotMatch(withReview, /研究报告已正式交付/)
  assert.doesNotMatch(withReview, />review</)
})

// 负例留证 2026-11-27：BUG-440——deliverables/presented 同时包含主本与读者版多文件时，
// researchTurnDefinition 把每个文件都拆成一条 delivered 里程碑，导致回合尾出现两张重复交付卡片。
// 红配方：恢复 update 里对 rec.data.files 逐项 addMilestone → 本例红（length=2）。
test('BUG-440 researchTurnDefinition：单次多文件 deliverables/presented 只产出一张交付里程碑（优先读者版）', () => {
  const turnStart = { type: 'turn/start', seq: 1, data: { turn: 3 } }
  let state = researchTurnDefinition.start({}, { event: turnStart, role: 'start', location: { kind: 'session' } }, { previous: () => undefined })
  const multiPresent = {
    type: 'deliverables/presented',
    seq: 8,
    data: {
      turn: 3,
      files: [{ path: 'drt_x/final/v1.md' }, { path: 'drt_x/final/readable-v1.md' }],
    },
  }
  state = researchTurnDefinition.update({ state }, { event: multiPresent, role: 'update', location: { kind: 'session' } })
  const data = researchTurnDefinition.buildLocationData({ state }, 'turn', null)
  assert.ok(data !== null)
  assert.equal(data.value.milestones.length, 1, '同一次多文件交付不得重复渲染多条 delivered 行')
  assert.equal(data.value.milestones[0]?.kind, 'delivered')
  assert.equal(data.value.milestones[0]?.path, 'drt_x/final/readable-v1.md')
})

// 负例留证 2026-12-05：BUG-621——researchTurnDefinition 忽略 tool/result isError 失败写入、
// 允许 tests/fixtures/drt_fake/ 等非研究束容器路径触发里程碑，且 deliverables/presented 先选草稿 final.md 于 vN.md 之前。
// 红配方：去掉 tool/result 撤回、去掉非束容器剔除或回落 candidates[0] → 三条断言全红。
test('BUG-621 researchTurnDefinition：失败 tool/result 不发射完成里程碑、排除 tests/fixtures 路径且 delivered 优先 final/vN.md', () => {
  let state = researchTurnDefinition.start({}, { event: { type: 'turn/start', seq: 1, data: { turn: 2 } }, role: 'start', location: { kind: 'session' } }, { previous: () => undefined })

  const reviewCall = { type: 'tool/call', seq: 2, data: { turn: 2, callId: 'c1', name: 'write', arguments: { file_path: 'drt_x/review.md' } } }
  const reviewFail = {
    type: 'tool/result',
    seq: 3,
    data: {
      turn: 2,
      step: 1,
      message: {
        id: 'm1',
        role: 'user',
        content: [{ type: 'tool-result', toolCallId: 'c1', isError: true, content: [{ type: 'text', text: 'Error: blocked by gate' }] }],
        source: { kind: 'tool', callId: 'c1', name: 'write' },
      },
    },
  }
  assert.ok(researchTurnDefinition.match(reviewFail) !== null, 'tool/result 必须纳入 match 流以撤回失败写入里程碑')
  state = researchTurnDefinition.update({ state }, { event: reviewCall, role: 'update', location: { kind: 'session' } })
  state = researchTurnDefinition.update({ state }, { event: reviewFail, role: 'update', location: { kind: 'session' } })
  state = researchTurnDefinition.update({ state }, {
    event: { type: 'tool/call', seq: 4, data: { turn: 2, callId: 'c2', name: 'write', arguments: { file_path: 'tests/fixtures/drt_fake/protocol.json' } } },
    role: 'update',
    location: { kind: 'session' },
  })
  state = researchTurnDefinition.update({ state }, {
    event: { type: 'deliverables/presented', seq: 5, data: { turn: 2, files: [{ path: 'drt_x/final.md' }, { path: 'drt_x/final/v1.md' }] } },
    role: 'update',
    location: { kind: 'session' },
  })
  const data = researchTurnDefinition.buildLocationData({ state }, 'turn', null)
  assert.deepEqual(data?.value.milestones.map((m) => [m.kind, m.path]), [['delivered', 'drt_x/final/v1.md']])
})

// 负例留证 2026-12-07：BUG-726——ResearchMilestoneCard 直接传 props.sessionId 给 openFinal，在队员子会话点击「阅读终稿」时把裸子会话 ID 发往 Host 触发地址拒收；红配方：去掉 useObservedSessionId 直接传 props.sessionId → BUG-726 用例红。
test('BUG-726 ResearchMilestoneCard：队员子会话点击「阅读终稿」回溯父 Lead 会话并透传 childSessionId 作 expectedSessionId', async () => {
  const { loadRtl } = await import('../client-dom-helpers.mjs')
  const rtl = await loadRtl()
  const calls = []
  const deliveredTurn = {
    turn: 2,
    end: { seq: 10 },
    data: {
      get: (key) => (key === 'deep-research-milestone' ? { milestones: [{ kind: 'delivered', path: 'drt_x/final/v1.md', seq: 5 }] } : undefined),
    },
  }
  try {
    // 1. 队员子会话：useSession 携带 parentSessionId
    const childView = rtl.render(createElement(ResearchMilestoneCard, /** @type {any} */ ({
      sessionId: 'child-scout-1',
      useSession: (sel) => sel({ subagent: { address: { parentSessionId: 'lead-root-1' } } }),
      turn: deliveredTurn,
      seq: 10,
      openFile: () => {},
      openStatus: () => {},
      openFinal: (sid, path, expectedSid) => { calls.push([sid, path, expectedSid]) },
      t: tZh,
    })))
    rtl.fireEvent.click(childView.getByRole('button', { name: zh.milestoneOpenFinal }))
    assert.deepEqual(calls[0], ['lead-root-1', 'drt_x/final/v1.md', 'child-scout-1'], 'BUG-726：队员子会话点击阅读终稿必须以父 Lead ID 为资源归属，并以子会话 ID 为 expectedSessionId')
    rtl.cleanup()

    // 2. 普通 Lead 会话：沿用自身 sessionId
    const leadView = rtl.render(createElement(ResearchMilestoneCard, /** @type {any} */ ({
      sessionId: 'lead-root-1',
      useSession: (sel) => sel({}),
      turn: deliveredTurn,
      seq: 10,
      openFile: () => {},
      openStatus: () => {},
      openFinal: (sid, path, expectedSid) => { calls.push([sid, path, expectedSid]) },
      t: tZh,
    })))
    rtl.fireEvent.click(leadView.getByRole('button', { name: zh.milestoneOpenFinal }))
    assert.deepEqual(calls[1], ['lead-root-1', 'drt_x/final/v1.md', 'lead-root-1'])
  } finally {
    rtl.cleanup()
  }
})
