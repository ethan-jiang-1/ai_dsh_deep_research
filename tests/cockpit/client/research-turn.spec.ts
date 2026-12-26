// research-turn.spec.ts — Turn 级里程碑 fold 与 ResearchMilestoneCard 组件回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types'
import type { SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { ConversationLocationDataSource, ConversationTurnDataMap, TurnLocation } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { researchTurnDefinition, type ResearchMilestone } from '../../../packages/deep-research-pack/src/client/research-status/research-turn.ts'
import { ResearchMilestoneCard, type ResearchMilestoneCardProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchMilestoneCard.tsx'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

const zhDict: Readonly<Record<string, string>> = zh
const tZh = (key: string, params: Record<string, unknown> = {}): string =>
  String(zhDict[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

type SessionEventArg = Parameters<typeof researchTurnDefinition.match>[0]
type StartCtx = Parameters<typeof researchTurnDefinition.start>[0]
type StartMatch = Parameters<typeof researchTurnDefinition.start>[1]
type StartReader = Parameters<typeof researchTurnDefinition.start>[2]
type UpdateCtx = Parameters<typeof researchTurnDefinition.update>[0]
type UpdateMatch = Parameters<typeof researchTurnDefinition.update>[1]
type BuildCtx = Parameters<NonNullable<typeof researchTurnDefinition.buildLocationData>>[0]
type TurnDataStore = TurnLocation['data']

function asEvent(raw: { readonly type: string; readonly seq: number; readonly time?: number; readonly data: unknown }): SessionEventArg {
  const val: unknown = { time: 0, ...raw }
  return val as SessionEventArg
}

const sessionLoc: StartMatch['location'] = { kind: 'session' }
const emptyReader: StartReader = { previous: () => undefined }

function makeTurnData(
  milestones?: readonly ResearchMilestone[],
  deliverables?: {
    readonly produced: readonly unknown[]
    readonly presented: readonly { readonly seq: number; readonly index: number; readonly path: string }[]
  },
): TurnDataStore {
  return {
    get<Key extends keyof ConversationTurnDataMap>(key: Key): Readonly<ConversationTurnDataMap[Key]> | undefined {
      const k: string = key
      if (k === 'deep-research-milestone') {
        const val: unknown = milestones !== undefined ? { milestones } : undefined
        return val as Readonly<ConversationTurnDataMap[Key]> | undefined
      }
      if (k === 'deliverables') {
        const val: unknown = deliverables
        return val as Readonly<ConversationTurnDataMap[Key]> | undefined
      }
      return undefined
    },
    source<Key extends keyof ConversationTurnDataMap>(
      _key: Key,
    ): ConversationLocationDataSource<Readonly<ConversationTurnDataMap[Key]> | undefined> {
      return {
        getSnapshot: () => undefined,
        subscribe: () => () => {},
      }
    },
  }
}

function turnLocationOf(
  turn: number,
  endSeq: number,
  milestones?: readonly ResearchMilestone[],
  deliverables?: {
    readonly produced: readonly unknown[]
    readonly presented: readonly { readonly seq: number; readonly index: number; readonly path: string }[]
  },
): TurnLocation {
  return stubAs<TurnLocation>({
    turn,
    end: stubAs<NonNullable<TurnLocation['end']>>({ seq: endSeq as SessionSeq }),
    data: makeTurnData(milestones, deliverables),
  })
}

test('researchTurnDefinition：捕获 protocol.json / review.md 与 deliverables/presented 终稿里程碑', () => {
  const turnStart = asEvent({ type: 'turn/start', seq: 1, data: { turn: 2 } })
  assert.deepEqual(researchTurnDefinition.match(turnStart), { id: '2', role: 'start' })
  let state = researchTurnDefinition.start(stubAs<StartCtx>({}), stubAs<StartMatch>({ event: turnStart, role: 'start', location: sessionLoc }), emptyReader)

  const protoCall = asEvent({ type: 'tool/call', seq: 2, data: { turn: 2, name: 'write', arguments: JSON.stringify({ file_path: 'drt_x/protocol.json' }) } })
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: protoCall, role: 'update', location: sessionLoc }))

  const presentEv = asEvent({ type: 'deliverables/presented', seq: 5, data: { turn: 2, files: [{ path: 'drt_x/final/v1.md' }] } })
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: presentEv, role: 'update', location: sessionLoc }))

  const data = researchTurnDefinition.buildLocationData!(stubAs<BuildCtx>({ state }), 'turn', null)
  assert.ok(data !== null && data.key === 'deep-research-milestone')
  assert.equal(data.value.milestones.length, 2)
  assert.equal(data.value.milestones[0]?.kind, 'protocol')
  assert.equal(data.value.milestones[1]?.kind, 'delivered')
})

// 负例留证 2026-11-28：BUG-474——research-turn.ts 硬编码了非 DSH 工具名 write_file/edit_file，
// 且漏掉 filePath/file 字段与对象形态 arguments，导致真实 write/edit/multiedit 永不触发 protocol/review 里程碑。
// 红配方：把 WRITE_TOOLS 改回只认 write_file/edit_file → 本例红（milestones.length=0）。
test('BUG-474 researchTurnDefinition：识别真实 DSH write/edit/multiedit 与 filePath/对象参数，并拒绝 read 与非 drt_ 路径', () => {
  const turnStart = asEvent({ type: 'turn/start', seq: 1, data: { turn: 5 } })
  let state = researchTurnDefinition.start(stubAs<StartCtx>({}), stubAs<StartMatch>({ event: turnStart, role: 'start', location: sessionLoc }), emptyReader)

  // 真实 wire：write + 对象参数 + filePath
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({
    event: asEvent({ type: 'tool/call', seq: 2, data: { turn: 5, name: 'write', arguments: { filePath: 'drt_demo/protocol.json' } } }),
    role: 'update',
    location: sessionLoc,
  }))
  // 真实 wire：multiedit + JSON 字符串 + file_path
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({
    event: asEvent({ type: 'tool/call', seq: 3, data: { turn: 5, name: 'multiedit', arguments: JSON.stringify({ file_path: 'archive/drt_demo/review.md' }) } }),
    role: 'update',
    location: sessionLoc,
  }))
  // 负控：read 工具与非 drt_ 目录下的无关文件不得触发里程碑
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({
    event: asEvent({ type: 'tool/call', seq: 4, data: { turn: 5, name: 'read', arguments: { file_path: 'drt_other/protocol.json' } } }),
    role: 'update',
    location: sessionLoc,
  }))
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({
    event: asEvent({ type: 'tool/call', seq: 5, data: { turn: 5, name: 'edit', arguments: { path: 'notes/review.md' } } }),
    role: 'update',
    location: sessionLoc,
  }))

  const data = researchTurnDefinition.buildLocationData!(stubAs<BuildCtx>({ state }), 'turn', null)
  assert.ok(data !== null && data.key === 'deep-research-milestone')
  assert.deepEqual(
    data.value.milestones.map(m => [m.kind, m.path]),
    [['protocol', 'drt_demo/protocol.json'], ['review', 'archive/drt_demo/review.md']],
  )
})

test('ResearchMilestoneCard：无里程碑返回 null；有交付里程碑渲染阅读终稿按钮', () => {
  const empty = renderToStaticMarkup(createElement(ResearchMilestoneCard, stubAs<ResearchMilestoneCardProps>({
    sessionId: 's1' as SessionId,
    turn: turnLocationOf(1, 10),
    seq: 10,
    openFile: () => {},
    openStatus: () => {},
    openFinal: () => {},
    t: tZh,
  })))
  assert.equal(empty, '')

  const html = renderToStaticMarkup(createElement(ResearchMilestoneCard, stubAs<ResearchMilestoneCardProps>({
    sessionId: 's1' as SessionId,
    turn: turnLocationOf(2, 10, [{ kind: 'delivered', path: 'drt_x/final/v1.md', seq: 5 }]),
    seq: 10,
    openFile: () => {},
    openStatus: () => {},
    openFinal: () => {},
    t: tZh,
  })))
  assert.match(html, /研究报告已正式交付/)
  assert.match(html, /阅读终稿/)
  assert.match(html, /已交付/, '里程碑标签必须使用本地化中文，不得裸露 delivered')
  assert.doesNotMatch(html, />delivered</, '中文界面不得裸露内部英文枚举 delivered')
})

test('ResearchMilestoneCard：同回合已有原生 ui-deliverables 终稿交付卡时自动去重 delivered 行，但保留 protocol/review', () => {
  const onlyDelivered = renderToStaticMarkup(createElement(ResearchMilestoneCard, stubAs<ResearchMilestoneCardProps>({
    sessionId: 's1' as SessionId,
    turn: turnLocationOf(
      4,
      12,
      [{ kind: 'delivered', path: 'drt_x/final/readable-v1.md', seq: 8 }],
      { produced: [], presented: [{ seq: 8, index: 0, path: 'drt_x/final/readable-v1.md' }] },
    ),
    seq: 12,
    openFile: () => {},
    openStatus: () => {},
    openFinal: () => {},
    t: tZh,
  })))
  assert.equal(onlyDelivered, '', '已有原生 ui-deliverables 交付卡时不再重复渲染 delivered 横条')

  const withReview = renderToStaticMarkup(createElement(ResearchMilestoneCard, stubAs<ResearchMilestoneCardProps>({
    sessionId: 's1' as SessionId,
    turn: turnLocationOf(
      4,
      12,
      [
        { kind: 'review', path: 'drt_x/review.md', seq: 6 },
        { kind: 'delivered', path: 'drt_x/final/readable-v1.md', seq: 8 },
      ],
      { produced: [], presented: [{ seq: 8, index: 0, path: 'drt_x/final/readable-v1.md' }] },
    ),
    seq: 12,
    openFile: () => {},
    openStatus: () => {},
    openFinal: () => {},
    t: tZh,
  })))
  assert.match(withReview, /已完成对抗审查/)
  assert.match(withReview, /审查/)
  assert.doesNotMatch(withReview, /研究报告已正式交付/)
  assert.doesNotMatch(withReview, />review</)
})

// 负例留证 2026-11-27：BUG-440——deliverables/presented 同时包含主本与读者版多文件时，
// researchTurnDefinition 把每个文件都拆成一条 delivered 里程碑，导致回合尾出现两张重复交付卡片。
// 红配方：恢复 update 里对 rec.data.files 逐项 addMilestone → 本例红（length=2）。
test('BUG-440 researchTurnDefinition：单次多文件 deliverables/presented 只产出一张交付里程碑（优先读者版）', () => {
  const turnStart = asEvent({ type: 'turn/start', seq: 1, data: { turn: 3 } })
  let state = researchTurnDefinition.start(stubAs<StartCtx>({}), stubAs<StartMatch>({ event: turnStart, role: 'start', location: sessionLoc }), emptyReader)
  const multiPresent = asEvent({
    type: 'deliverables/presented',
    seq: 8,
    data: {
      turn: 3,
      files: [{ path: 'drt_x/final/v1.md' }, { path: 'drt_x/final/readable-v1.md' }],
    },
  })
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: multiPresent, role: 'update', location: sessionLoc }))
  const data = researchTurnDefinition.buildLocationData!(stubAs<BuildCtx>({ state }), 'turn', null)
  assert.ok(data !== null && data.key === 'deep-research-milestone')
  assert.equal(data.value.milestones.length, 1, '同一次多文件交付不得重复渲染多条 delivered 行')
  assert.equal(data.value.milestones[0]?.kind, 'delivered')
  assert.equal(data.value.milestones[0]?.path, 'drt_x/final/readable-v1.md')
})

// 负例留证 2026-12-05：BUG-621——researchTurnDefinition 忽略 tool/result isError 失败写入、
// 允许 tests/fixtures/drt_fake/ 等非研究束容器路径触发里程碑，且 deliverables/presented 先选草稿 final.md 于 vN.md 之前。
// 红配方：去掉 tool/result 撤回、去掉非束容器剔除或回落 candidates[0] → 三条断言全红。
test('BUG-621 researchTurnDefinition：失败 tool/result 不发射完成里程碑、排除 tests/fixtures 路径且 delivered 优先 final/vN.md', () => {
  let state = researchTurnDefinition.start(stubAs<StartCtx>({}), stubAs<StartMatch>({ event: asEvent({ type: 'turn/start', seq: 1, data: { turn: 2 } }), role: 'start', location: sessionLoc }), emptyReader)

  const reviewCall = asEvent({ type: 'tool/call', seq: 2, data: { turn: 2, callId: 'c1', name: 'write', arguments: { file_path: 'drt_x/review.md' } } })
  const reviewFail = asEvent({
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
  })
  assert.ok(researchTurnDefinition.match(reviewFail) !== null, 'tool/result 必须纳入 match 流以撤回失败写入里程碑')
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: reviewCall, role: 'update', location: sessionLoc }))
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: reviewFail, role: 'update', location: sessionLoc }))
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({
    event: asEvent({ type: 'tool/call', seq: 4, data: { turn: 2, callId: 'c2', name: 'write', arguments: { file_path: 'tests/fixtures/drt_fake/protocol.json' } } }),
    role: 'update',
    location: sessionLoc,
  }))
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({
    event: asEvent({ type: 'deliverables/presented', seq: 5, data: { turn: 2, files: [{ path: 'drt_x/final.md' }, { path: 'drt_x/final/v1.md' }] } }),
    role: 'update',
    location: sessionLoc,
  }))
  const data = researchTurnDefinition.buildLocationData!(stubAs<BuildCtx>({ state }), 'turn', null)
  assert.ok(data !== null && data.key === 'deep-research-milestone')
  assert.deepEqual(data.value.milestones.map(m => [m.kind, m.path]), [['delivered', 'drt_x/final/v1.md']])
})

// 负例留证 2026-12-07：BUG-726——ResearchMilestoneCard 直接传 props.sessionId 给 openFinal，在队员子会话点击「阅读终稿」时把裸子会话 ID
// 发往 Host 触发地址拒收；红配方：去掉 useObservedSessionId 直接传 props.sessionId → BUG-726 用例红。
test('BUG-726 ResearchMilestoneCard：队员子会话点击「阅读终稿」回溯父 Lead 会话并透传 childSessionId 作 expectedSessionId', async () => {
  const { loadRtl } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const calls: Array<[SessionId, string, SessionId | undefined]> = []
  const deliveredTurn = turnLocationOf(2, 10, [{ kind: 'delivered', path: 'drt_x/final/v1.md', seq: 5 }])
  try {
    // 1. 队员子会话：useSession 携带 parentSessionId
    const childView = rtl.render(createElement(ResearchMilestoneCard, stubAs<ResearchMilestoneCardProps>({
      sessionId: 'child-scout-1' as SessionId,
      useSession: selectorHookOf(stubAs<SessionSnapshot>({
        subagent: stubAs<NonNullable<SessionSnapshot['subagent']>>({
          address: stubAs<NonNullable<SessionSnapshot['subagent']>['address']>({ parentSessionId: 'lead-root-1' as SessionId }),
        }),
      })),
      turn: deliveredTurn,
      seq: 10,
      openFile: () => {},
      openStatus: () => {},
      openFinal: (sid, path, expectedSid) => { calls.push([sid, path, expectedSid]) },
      t: tZh,
    })))
    rtl.fireEvent.click(childView.getByRole('button', { name: zh.milestoneOpenFinal }))
    assert.deepEqual(calls[0], ['lead-root-1' as SessionId, 'drt_x/final/v1.md', 'child-scout-1' as SessionId], 'BUG-726：队员子会话点击阅读终稿必须以父 Lead ID 为资源归属，并以子会话 ID 为 expectedSessionId')
    rtl.cleanup()

    // 2. 普通 Lead 会话：沿用自身 sessionId
    const leadView = rtl.render(createElement(ResearchMilestoneCard, stubAs<ResearchMilestoneCardProps>({
      sessionId: 'lead-root-1' as SessionId,
      useSession: selectorHookOf(stubAs<SessionSnapshot>({})),
      turn: deliveredTurn,
      seq: 10,
      openFile: () => {},
      openStatus: () => {},
      openFinal: (sid, path, expectedSid) => { calls.push([sid, path, expectedSid]) },
      t: tZh,
    })))
    rtl.fireEvent.click(leadView.getByRole('button', { name: zh.milestoneOpenFinal }))
    assert.deepEqual(calls[1], ['lead-root-1' as SessionId, 'drt_x/final/v1.md', 'lead-root-1' as SessionId])
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-13：BUG-774——researchTurnDefinition 只看 WRITE_TOOLS(不含 apply_patch) 且只取单路径 primaryPathOfToolArgs，
// 导致 apply_patch 写入 protocol.json / review.md 时漏发 Turn 里程碑卡片。
// 红配方：research-turn.ts 退回单数 primaryPathOfToolArgs 或 WRITE_TOOLS 缺 apply_patch → 下方 protocol+review 里程碑缺席变红。
test('BUG-774 researchTurnDefinition：单次多文件 apply_patch 同时修改 protocol.json 与 review.md 产生双里程碑', () => {
  const turnStart = asEvent({ type: 'turn/start', seq: 1, data: { turn: 2 } })
  let state = researchTurnDefinition.start(stubAs<StartCtx>({}), stubAs<StartMatch>({ event: turnStart, role: 'start', location: sessionLoc }), emptyReader)
  const patchCall = asEvent({
    type: 'tool/call',
    seq: 3,
    data: {
      turn: 2,
      callId: 'ap-1',
      name: 'apply_patch',
      arguments: JSON.stringify({
        input: [
          '*** Begin Patch',
          '*** Add File: drt_x/protocol.json',
          '+{}',
          ' *** Update File: drt_x/old-review.md',
          '*** Move to: drt_x/review.md',
          '@@',
          '-a',
          '+b',
          '*** End Patch',
        ].join('\n'),
      }),
    },
  })
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: patchCall, role: 'update', location: sessionLoc }))
  const data = researchTurnDefinition.buildLocationData!(stubAs<BuildCtx>({ state }), 'turn', null)
  assert.ok(data !== null && data.key === 'deep-research-milestone')
  assert.deepEqual(
    data.value.milestones.map(m => [m.kind, m.path]),
    [
      ['protocol', 'drt_x/protocol.json'],
      ['review', 'drt_x/review.md'],
    ],
  )
})

// 负例留证 2026-12-13：BUG-803——DSH v4 tool/result 把 callId/isError 放在 message.toolCallId /
// message.isError，旧实现只读 data.callId/source.callId 与块级 isError，失败写入不回撤；同时
// apply_patch `*** Delete File:` 被 toolWritePathsOf 算成产物写，删除 protocol.json 反而点亮里程碑。
// 红配方：去掉 message.toolCallId/isError 读取或恢复全量 toolWritePathsOf → 下例三断言红。
test('BUG-803：v4 message.toolCallId/isError 撤回里程碑；apply_patch Delete 不发射里程碑', () => {
  const startTurn = asEvent({ type: 'turn/start', seq: 1, data: { turn: 2 } })
  let state = researchTurnDefinition.start(stubAs<StartCtx>({}), stubAs<StartMatch>({ event: startTurn, role: 'start', location: sessionLoc }), emptyReader)

  const protocolCall = asEvent({ type: 'tool/call', seq: 2, data: { turn: 2, callId: 'c1', name: 'write', arguments: { file_path: 'drt_x/protocol.json' } } })
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: protocolCall, role: 'update', location: sessionLoc }))
  const v4Fail = asEvent({
    type: 'tool/result',
    seq: 3,
    data: { turn: 2, step: 1, message: { id: 'm1', toolCallId: 'c1', isError: true, content: [{ type: 'text', text: 'Permission denied' }] } },
  })
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: v4Fail, role: 'update', location: sessionLoc }))
  let data = researchTurnDefinition.buildLocationData!(stubAs<BuildCtx>({ state }), 'turn', null)
  assert.ok(data !== null && data.key === 'deep-research-milestone')
  assert.deepEqual(data.value.milestones, [], 'v4 失败回执必须撤回对应里程碑')

  const deleteCall = asEvent({
    type: 'tool/call',
    seq: 4,
    data: { turn: 2, callId: 'c2', name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Delete File: drt_x/protocol.json\n*** End Patch' } },
  })
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: deleteCall, role: 'update', location: sessionLoc }))
  data = researchTurnDefinition.buildLocationData!(stubAs<BuildCtx>({ state }), 'turn', null)
  assert.ok(data !== null && data.key === 'deep-research-milestone')
  assert.deepEqual(data.value.milestones, [], 'Delete File 不是产物里程碑')

  const moveCall = asEvent({
    type: 'tool/call',
    seq: 5,
    data: { turn: 2, callId: 'c3', name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Update File: drt_x/old-review.md\n*** Move to: drt_x/review.md\n@@\n-a\n+b\n*** End Patch' } },
  })
  state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), stubAs<UpdateMatch>({ event: moveCall, role: 'update', location: sessionLoc }))
  data = researchTurnDefinition.buildLocationData!(stubAs<BuildCtx>({ state }), 'turn', null)
  assert.ok(data !== null && data.key === 'deep-research-milestone')
  assert.deepEqual(data.value.milestones.map(m => [m.kind, m.path]), [['review', 'drt_x/review.md']], 'Move to 目标仍发射里程碑')
})

// 负例留证 2026-12-06：BUG-652 / BUG-675 — 里程碑卡「查看状态」零参调用 + 同回合 write 失败后重试仍发射里程碑。
test('BUG-652 里程碑卡「查看状态」：回调按 DOM 事件绑定也只用零参调用', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const { flushUi, loadRtl, makeTranslator } = await import('../client-dom-helpers.ts')
  const { RESEARCH_TURN_DATA_KEY } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const rtl = await loadRtl()
  const calls: unknown[][] = []
  try {
    const view = rtl.render(createElement(ResearchMilestoneCard, {
      t: makeTranslator(zh), sessionId: 's-1', seq: 3,
      turn: { data: { get: (k: string) => k === RESEARCH_TURN_DATA_KEY ? { milestones: [{ seq: 1, kind: 'protocol', path: 'drt_demo/protocol.json' }] } : undefined }, end: { seq: 2 } },
      openStatus: (...args: unknown[]) => { calls.push(args) },
      openFinal: () => {},
    } as never))
    await flushUi(rtl.act)
    const button = view.container.querySelector('button')
    assert.ok(button !== null)
    rtl.fireEvent.click(button)
    assert.deepEqual(calls, [[]], 'openStatus 不得收到 DOM 事件对象')
  } finally { rtl.cleanup() }
  const applySrc = readFileSync(fileURLToPath(new URL('../../../packages/deep-research-pack/src/client/apply.ts', import.meta.url)), 'utf8')
  assert.doesNotMatch(applySrc, /openStatus: revealStatusTab/)
})

test('BUG-675 research-turn：同一回合先 write protocol.json / review.md 失败后，重试同一路径仍正常显示里程碑', () => {
  const replay = (rawEvents: ReadonlyArray<{ type: string; seq: number; data: object }>) => {
    type MatchEv = Parameters<typeof researchTurnDefinition.match>[0]
    const events = rawEvents.map(ev => ev as MatchEv)
    let state = researchTurnDefinition.start(stubAs<StartCtx>({}), { event: events[0]!, role: 'start', location: sessionLoc }, emptyReader)
    for (const ev of events.slice(1)) {
      const m = researchTurnDefinition.match(ev)
      if (m === null) continue
      state = researchTurnDefinition.update(stubAs<UpdateCtx>({ state }), { event: ev, role: m.role, location: sessionLoc } as UpdateMatch)
    }
    return state
  }
  const protoRetry = replay([
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { turn: 1, callId: 'c1', name: 'write', arguments: { path: 'drt_x/protocol.json' } } },
    { type: 'tool/result', seq: 3, data: { turn: 1, callId: 'c1', isError: true } },
    { type: 'tool/call', seq: 4, data: { turn: 1, callId: 'c2', name: 'write', arguments: { path: 'drt_x/protocol.json' } } },
    { type: 'tool/result', seq: 5, data: { turn: 1, callId: 'c2', isError: false } },
  ])
  assert.equal(protoRetry.milestones.length, 1)
  assert.equal(protoRetry.milestones[0]?.seq, 4)

  const reviewRetry = replay([
    { type: 'turn/start', seq: 10, data: { turn: 2 } },
    { type: 'tool/call', seq: 11, data: { turn: 2, callId: 'r1', name: 'write', arguments: { path: 'drt_x/review.md' } } },
    { type: 'tool/result', seq: 12, data: { turn: 2, callId: 'r1', isError: true } },
    { type: 'tool/call', seq: 13, data: { turn: 2, callId: 'r2', name: 'write', arguments: { path: 'drt_x/review.md' } } },
    { type: 'tool/result', seq: 14, data: { turn: 2, callId: 'r2', isError: false } },
  ])
  assert.equal(reviewRetry.milestones.length, 1)
  assert.equal(reviewRetry.milestones[0]?.kind, 'review')

  const dup = replay([
    { type: 'turn/start', seq: 20, data: { turn: 3 } },
    { type: 'tool/call', seq: 21, data: { turn: 3, callId: 'ok1', name: 'write', arguments: { path: 'drt_x/protocol.json' } } },
    { type: 'tool/call', seq: 22, data: { turn: 3, callId: 'ok2', name: 'edit', arguments: { path: 'drt_x/protocol.json' } } },
  ])
  assert.equal(dup.milestones.length, 1)
})
