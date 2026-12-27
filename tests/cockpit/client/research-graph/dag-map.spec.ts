// dag-map.spec.ts — DagMap SVG 作用域/中文裁剪与 ResearchGraphTab 交互/子节点投影测试（BUG-477 / BUG-478）。
//
// 归属：住 client/research-graph/，测试 DagMap 与 ResearchGraphTab 交互边界。
// 负例留证 2026-11-28：BUG-477——DagMap 曾写死全局 marker id、无 clipPath、按字数截断中文溢出邻卡且碰撞 +N、
// ResearchGraphTab 保留过期 expandedId 压暗全图边、使用重复全局 DOM id、diff 视图点异常不切回 current、
// 窄屏自动全屏反切 wide 模式。红配方：回退任一修法 → 本文件对应断言即红。
// 负例留证 2026-11-28：BUG-478——childStateOf 曾传 undefined/undefined 丢失子节点 running 与 attention、
// 缺图时 diff 视图残留 vnull 死锁。红配方：改回 childStateOf 传 undefined 或删 latestSnapshot 守卫 → 本文件红。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { TeamProjection, TeamTaskView } from '@deepseek-ai/dsh-agent-team/client'
import { DagMap } from '../../../../packages/deep-research-pack/src/client/research-graph/DagMap.tsx'
import { ResearchGraphTab, type ResearchGraphTabProps } from '../../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx'
import type { GraphJournalFrame, GraphNodeView } from '../../../../packages/deep-research-pack/src/client/research-graph/types.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { toolCall } from '../../../fixtures/events.ts'
import { flushMicrotasks, loadRtl, makeMaliciousRunSource } from '../../client-dom-helpers.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

const { render, fireEvent, act, cleanup } = await loadRtl()
const zhDict: Readonly<Record<string, string>> = zh
const tZh = (key: string, params: Record<string, unknown> = {}): string =>
  String(zhDict[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

afterEach(() => {
  cleanup()
})

const sampleNodes: GraphNodeView[] = [
  {
    id: 'W1.1',
    label: 'broad-scan',
    subject: '比较不同向量数据库在亿级规模下的查询延迟与内存开销',
    ownerName: '侦察员甲乙丙丁戊',
    status: 'completed',
    blockedBy: [],
    state: { text: '已完成', icon: '✓', color: 'var(--dsw-alias-state-success-primary)' },
  },
  {
    id: 'W2.1',
    label: 'deep-dive',
    subject: '比较不同向量数据库在亿级规模下的查询延迟与内存开销',
    ownerName: '分析师一二三四五',
    status: 'in_progress',
    blockedBy: ['W1.1'],
    state: { text: '进行中', icon: '●', color: 'var(--dsw-alias-state-business-primary)' },
  },
]

test('BUG-477：双实例 DagMap 生成唯一 marker/clipPath ID，中文按宽字形截断且避让 +N 徽标', () => {
  const counts = new Map([['W2.1', 3]])
  const { container } = render(createElement('div', null,
    createElement(DagMap, { nodes: sampleNodes, selectedId: null, childCounts: counts, onSelect: () => {}, t: tZh }),
    createElement(DagMap, { nodes: sampleNodes, selectedId: null, childCounts: counts, onSelect: () => {}, t: tZh }),
  ))
  const svgs = [...container.querySelectorAll('svg')]
  assert.equal(svgs.length, 2)

  const allMarkerIds = new Set<string>()
  for (const svg of svgs) {
    const markers = [...svg.querySelectorAll('defs marker')]
    assert.equal(markers.length, 2)
    const localIds = new Set(markers.map(m => m.getAttribute('id')))
    for (const id of localIds) {
      assert.ok(id && id !== 'research-graph-arrow' && id !== 'research-graph-arrow-active', `marker id 不得全局硬编码: ${id}`)
      assert.ok(!allMarkerIds.has(id), `双实例 marker id 不得冲突: ${id}`)
      allMarkerIds.add(id)
    }
    const edge = svg.querySelector('path[marker-end]')
    assert.ok(edge !== null)
    const refMatch = /^url\(#([^)]+)\)$/.exec(edge.getAttribute('marker-end') ?? '')
    assert.ok(refMatch?.[1] !== undefined && localIds.has(refMatch[1]), 'edge marker-end 必须指向本实例 marker')

    const clips = [...svg.querySelectorAll('defs clipPath')]
    assert.equal(clips.length, sampleNodes.length, '每个节点必须有专属 clipPath')
    const clipIds = new Set(clips.map(c => c.getAttribute('id')))
    const clippedGroups = [...svg.querySelectorAll('g[clip-path]')]
    assert.equal(clippedGroups.length, sampleNodes.length, '每个节点文本必须包裹在 clip-path 组内')
    for (const group of clippedGroups) {
      const m = /^url\(#([^)]+)\)$/.exec(group.getAttribute('clip-path') ?? '')
      assert.ok(m?.[1] !== undefined && clipIds.has(m[1]))
    }
  }

  // 紧凑模式中文截断：无 +N 节点 <= 11 CJK（含省略号），有 +3 徽标节点比无徽标节点更短以避让 +3
  const firstSvg = svgs[0]
  assert.ok(firstSvg !== undefined)
  const nodeGroups = [...firstSvg.querySelectorAll('g[role="button"]')]
  const group0 = nodeGroups[0]
  const group1 = nodeGroups[1]
  assert.ok(group0 !== undefined && group1 !== undefined)
  const w1Texts = [...group0.querySelectorAll('text')].map(el => el.textContent ?? '')
  const w2Texts = [...group1.querySelectorAll('text')].map(el => el.textContent ?? '')
  const w1Summary = w1Texts.find(txt => txt.startsWith('比较')) ?? ''
  const w2Summary = w2Texts.find(txt => txt.startsWith('比较')) ?? ''
  assert.ok(w1Summary.length > 0 && w1Summary.length <= 12, `紧凑模式中文摘要应按显示宽度截断，实际: ${w1Summary}`)
  assert.ok(w2Summary.length > 0 && w2Summary.length < w1Summary.length, `带 +3 徽标节点摘要须预留横宽更短，无徽标=${w1Summary} 带徽标=${w2Summary}`)
})

const EDGE_PLAN = [
  '图版本：v2',
  '| id | parent | lifecycle | kind | question | owner_role | deps | output | task_id |',
  '|---|---|---|---|---|---|---|---|---|',
  '| W1 | — | active | broad-scan | 初始侦察 | Scout-1 | — | leads.md | task-1 |',
  '| W2 | — | active | deep-dive | 深度分析 | Analyst-1 | W1 | evidence/a.md | task-2 |',
  '| W2.1 | W2 | active | deep-dive | 子任务活跃 | Scout-1 | — | evidence/a1.md | task-2-1 |',
  '| W2.2 | W2 | active | review | 子任务失败 | Critic-1 | — | evidence/a2.md | task-2-2 |',
  '| W2.3 | W2 | active | deep-dive | 子任务卡住 | Analyst-1 | — | evidence/a3.md | task-2-3 |',
].join('\n')

interface TabHarnessOptions {
  readonly sessionId?: SessionId
  readonly slug?: string | null
  readonly run: ReturnType<typeof makeMaliciousRunSource>
  readonly fullscreen?: boolean
  readonly teamOverride?: TeamProjection
  readonly statusesMap?: SessionStatusSnapshot
}

type GraphTabInfo = ReturnType<ResearchGraphTabProps['useTabInfo']>

function makeTabHarness({
  sessionId = 'lead-1' as SessionId,
  slug = 'demo',
  run,
  fullscreen = false,
  teamOverride,
  statusesMap,
}: TabHarnessOptions): ResearchGraphTabProps {
  type TaskId = TeamTaskView['id']
  const defaultTeam: TeamProjection = teamOverride ?? {
    enabled: true,
    tasks: [
      stubAs<TeamTaskView>({ id: 'task-1' as TaskId, subject: 'W1 侦察', status: 'completed', ownerName: 'Scout-1', blockedBy: [], revision: 1, ready: false }),
      stubAs<TeamTaskView>({ id: 'task-2' as TaskId, subject: 'W2 深度分析', status: 'in_progress', ownerName: 'Analyst-1', blockedBy: ['task-1' as TaskId], revision: 1, ready: false }),
      stubAs<TeamTaskView>({ id: 'task-2-1' as TaskId, subject: '子任务活跃', status: 'in_progress', ownerName: 'Scout-1', blockedBy: [], revision: 1, ready: false }),
      stubAs<TeamTaskView>({ id: 'task-2-2' as TaskId, subject: '子任务失败', status: 'in_progress', ownerName: 'Critic-1', blockedBy: [], revision: 1, ready: false }),
      stubAs<TeamTaskView>({ id: 'task-2-3' as TaskId, subject: '子任务卡住', status: 'in_progress', ownerName: 'Analyst-1', blockedBy: [], revision: 1, ready: false }),
    ],
  }
  const defaultCatalog = [
    { id: 'm-scout' as SessionId, createdAt: 1000, mode: 'continuable' as const, name: 'Scout-1', label: '侦察' },
    { id: 'm-critic' as SessionId, createdAt: 2000, mode: 'continuable' as const, name: 'Critic-1', label: '复核' },
    { id: 'm-analyst' as SessionId, createdAt: 3000, mode: 'continuable' as const, name: 'Analyst-1', label: '深挖' },
  ]
  const defaultSummaries = stubAs<SessionListState['byId']>({
    ['m-scout' as SessionId]: stubAs<SessionListState['byId'][SessionId]>({ running: true }),
    ['m-critic' as SessionId]: stubAs<SessionListState['byId'][SessionId]>({ running: false, projectionValues: { subagentTiming: { settledMs: 0, lastTurnCompleted: false } } }),
    ['m-analyst' as SessionId]: stubAs<SessionListState['byId'][SessionId]>({ running: false, projectionValues: { subagentTiming: { settledMs: 0, lastTurnCompleted: true } } }),
  })
  const statuses: SessionStatusSnapshot = statusesMap ?? new Map([
    ['m-scout' as SessionId, stubAs<NonNullable<ReturnType<SessionStatusSnapshot['get']>>>({ running: true })],
    ['m-critic' as SessionId, stubAs<NonNullable<ReturnType<SessionStatusSnapshot['get']>>>({ running: false })],
    ['m-analyst' as SessionId, stubAs<NonNullable<ReturnType<SessionStatusSnapshot['get']>>>({ running: false })],
  ])
  const follow = (_sid: SessionId, signal: AbortSignal): AsyncIterable<GraphJournalFrame> => ({
    async *[Symbol.asyncIterator](): AsyncIterator<GraphJournalFrame> {
      if (slug !== null) {
        yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: `drt_${slug}/plan.md` } })] }
      }
      await new Promise<void>((resolve) =>{  signal.addEventListener('abort', () =>{  resolve() }, { once: true }) })
    },
  })
  const sessionsState = stubAs<SessionListState>({
    byId: defaultSummaries,
    projectionsBySession: {
      [sessionId]: stubAs<SessionListState['projectionsBySession'][SessionId]>({
        values: { agentTeam: defaultTeam, subagentCatalog: defaultCatalog },
      }),
    },
  })
  return stubAs<ResearchGraphTabProps>({
    sessionId,
    t: tZh,
    useSession: selectorHookOf(stubAs<SessionSnapshot>({})),
    useSessions: selectorHookOf(sessionsState),
    useSessionStatus: selectorHookOf(statuses),
    useTabInfo: () => stubAs<GraphTabInfo>({ sidebar: { expanded: true, fullscreen } }),
    follow,
    runSource: () => run.source,
  })
}

test('BUG-477：ResearchGraphTab 再点取消选中、切会话不压暗边、无重复 DOM id、diff 点异常切回 current、窄屏自动全屏保 compact', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'plan.md': EDGE_PLAN,
        plan: { 'v1.md': EDGE_PLAN },
      },
      drt_other: {
        'plan.md': EDGE_PLAN.replace('W2', 'W9').replace(/W2\./g, 'W9.'),
      },
    },
  })

  // 窄屏 (<768px) 自动 fullscreen 必须保持 compact 模式
  const origClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 420 })
  try {
    const props = makeTabHarness({ run, fullscreen: true })
    const view = render(createElement(ResearchGraphTab, props))
    await act(async () => { await flushMicrotasks(15) })

    const dagWrap = view.container.querySelector('[data-dag-mode]')
    assert.ok(dagWrap !== null)
    assert.equal(dagWrap.getAttribute('data-dag-mode'), 'compact', '视口 <768px 自动全屏时 DagMap 必须保持 compact 模式')

    // 点击 W2 选中；无全局重复 id="research-graph-W2"；再点 W2 取消选中
    const w2Node = [...view.container.querySelectorAll('g[role="button"]')].find(el => (el.getAttribute('aria-label') ?? '').startsWith('W2 '))
    assert.ok(w2Node !== undefined)
    fireEvent.click(w2Node)
    assert.ok(view.container.querySelector('[data-testid="graph-selected-node"]') !== null)
    assert.equal(view.container.querySelectorAll('[id="research-graph-W2"]').length, 0, 'NodeCard 不得写入全局重复 DOM id')

    // 再点同一节点取消选中
    fireEvent.click(w2Node)
    assert.equal(view.container.querySelector('[data-testid="graph-selected-node"]'), null, '再次点击已选中节点应取消选中')

    // 选中 W2 后切到另一会话 → expandedId 复位，边不再压暗到 0.28
    fireEvent.click(w2Node)
    assert.ok(view.container.querySelector('[data-testid="graph-selected-node"]') !== null)
    const props2 = makeTabHarness({ sessionId: 'lead-2' as SessionId, slug: 'other', run, fullscreen: false })
    await act(async () => {
      view.rerender(createElement(ResearchGraphTab, props2))
      await flushMicrotasks(15)
    })
    assert.equal(view.container.querySelector('[data-testid="graph-selected-node"]'), null, '切会话后选中态必须复位')
    const edgeOpacities = [...view.container.querySelectorAll('svg path[marker-end]')].map(el => el.getAttribute('opacity'))
    assert.ok(edgeOpacities.every(op => op === '1'), `切会话后所有边 opacity 必须为 1，实际: ${edgeOpacities.join(',')}`)

    // 切回带快照会话，进入 diff 视图后点击 GraphNotices 异常按钮 → 必须切回 current 并展开对应节点
    const propsBack = makeTabHarness({ sessionId: 'lead-1' as SessionId, slug: 'demo', run, fullscreen: false })
    await act(async () => {
      view.rerender(createElement(ResearchGraphTab, propsBack))
      await flushMicrotasks(15)
    })
    const diffBtn = [...view.container.querySelectorAll('button')].find(b => b.textContent === zh.graphShowDiff)
    assert.ok(diffBtn !== undefined)
    fireEvent.click(diffBtn)
    await act(async () => { await flushMicrotasks(15) })
    assert.equal(view.container.querySelector('[data-dag-mode]'), null, 'diff 视图下不渲染当前 DAG')

    const attentionBtn = [...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes('task-2 ·'))
    assert.ok(attentionBtn !== undefined, '应存在 task-2 异常提示按钮')
    fireEvent.click(attentionBtn)
    assert.ok(view.container.querySelector('[data-dag-mode]') !== null, 'diff 视图点击异常节点必须切回 current 视图')
    assert.ok(view.container.querySelector('[data-testid="graph-selected-node"]') !== null, '点击异常节点应展开详情卡')
  } finally {
    if (origClientWidth !== undefined) Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientWidth)
    else Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
  }
})

test('BUG-478：复合子节点准确投影活跃/失败/卡住态（不误报 owner 未知），且缺图时不陷 vnull 死锁', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'plan.md': EDGE_PLAN,
        plan: { 'v1.md': EDGE_PLAN },
      },
    },
  })
  const props = makeTabHarness({ run })
  const view = render(createElement(ResearchGraphTab, props))
  await act(async () => { await flushMicrotasks(15) })

  // 选中复合节点 W2，检查其三个子节点 W2.1 / W2.2 / W2.3 的真实状态投影
  const w2Node = [...view.container.querySelectorAll('g[role="button"]')].find(el => (el.getAttribute('aria-label') ?? '').startsWith('W2 '))
  assert.ok(w2Node !== undefined)
  fireEvent.click(w2Node)

  const selected = view.container.querySelector('[data-testid="graph-selected-node"]')
  assert.ok(selected !== null)
  const selectedText = selected.textContent ?? ''
  assert.doesNotMatch(selectedText, /owner 未知/, '活跃/失败/卡住子节点不得再被误报为 owner 未知')
  assert.match(selectedText, /W2\.1[\s\S]*进行中/, '活跃子节点 W2.1 应显示进行中')
  assert.match(selectedText, /W2\.2[\s\S]*owner 失败/, '失败负责人子节点 W2.2 应显示 owner 失败')
  assert.match(selectedText, /W2\.3[\s\S]*可能卡住/, '卡住子节点 W2.3 应显示可能卡住')

  // 进入 diff 视图后 plan.md 缺失 → 自动退回 current，绝不渲染 vnull
  const diffBtn = [...view.container.querySelectorAll('button')].find(b => b.textContent === zh.graphShowDiff)
  assert.ok(diffBtn !== undefined)
  fireEvent.click(diffBtn)
  await act(async () => { await flushMicrotasks(15) })
  assert.match(view.container.textContent ?? '', /结构差异/)

  run.update({ fileFaults: { 'drt_demo/plan.md': 'missing' } })
  // 触发一次会话内重新读取（通过重新挂载或等待定时器不依赖假时钟：直接切到另一次 retry 或绑定事件）
  // 这里用 fake timers 或 rerender？直接在上面启用 setInterval 太重，改为通过 bindCommands 拿到的 refresh 回调触发！
  cleanup()

  const refreshHolder: { fn: (() => void) | undefined } = { fn: undefined }
  const propsWithCmd: ResearchGraphTabProps = {
    ...props,
    useTabInfo: () => stubAs<GraphTabInfo>({
      sidebar: { expanded: true, fullscreen: false },
      tab: stubAs<GraphTabInfo['tab']>({
        actions: stubAs<GraphTabInfo['tab']['actions']>({
          bindCommands: (cmds) => { refreshHolder.fn = cmds.refresh; return () => {} },
        }),
      }),
    }),
  }
  run.update({ fileFaults: {} })
  const view2 = render(createElement(ResearchGraphTab, propsWithCmd))
  await act(async () => { await flushMicrotasks(15) })
  const diffBtn2 = [...view2.container.querySelectorAll('button')].find(b => b.textContent === zh.graphShowDiff)
  assert.ok(diffBtn2 !== undefined)
  fireEvent.click(diffBtn2)
  await act(async () => { await flushMicrotasks(15) })
  assert.match(view2.container.textContent ?? '', /结构差异/)

  run.update({ fileFaults: { 'drt_demo/plan.md': 'missing' } })
  assert.ok(typeof refreshHolder.fn === 'function')
  const triggerRefresh = refreshHolder.fn
  await act(async () => {
    triggerRefresh()
    await flushMicrotasks(15)
  })
  assert.doesNotMatch(view2.container.textContent ?? '', /vnull/, 'plan 缺失后绝不能残留 vnull 差异视图')
  assert.doesNotMatch(view2.container.textContent ?? '', /结构差异/, 'plan 缺失后应退回 current 视图退出差异卡')
})

// 负例留证 2026-12-07：BUG-683——修复前 `ResearchGraphTab.resolveExec` 只查 ownerName 且未回退
// summaries.byId[id].running，本用例先红报 `W1.1 ... ● 进行中（owner 未知） owner：未指派`；
// 红配方：移除 memberById / summaries 回退 → 本用例红。
test('BUG-683：0.2.2 仅带 ownerId 的 TeamTaskView 也能解析 subagentCatalog 成员、复用 summaries.running 并提供打开负责人入口', async () => {
  const opened: Array<[SessionId, SessionId]> = []
  const snapshot = stubAs<SessionListState>({
    byId: { ['child-scout' as SessionId]: stubAs<SessionListState['byId'][SessionId]>({ id: 'child-scout' as SessionId, running: true }) },
    projectionsBySession: {
      ['lead-683' as SessionId]: stubAs<SessionListState['projectionsBySession'][SessionId]>({
        values: {
          subagentCatalog: [{ id: 'child-scout' as SessionId, createdAt: 1000, name: 'scout-1', label: '侦察', mode: 'continuable' }],
          agentTeam: {
            enabled: true,
            tasks: [
              {
                id: 'W1.1' as TeamTaskView['id'],
                revision: 1,
                subject: '宽搜核心赛道',
                description: '',
                status: 'in_progress',
                blockedBy: [],
                writeScopes: [],
                ownerId: 'child-scout' as SessionId,
                ready: true,
                writeScopeWarnings: [],
              },
              {
                id: 'W1.2' as TeamTaskView['id'],
                revision: 1,
                subject: '待认领任务',
                description: '',
                status: 'pending',
                blockedBy: [],
                writeScopes: [],
                ready: true,
                writeScopeWarnings: [],
              },
            ],
          },
        },
      }),
    },
  })
  const emptySource = makeMaliciousRunSource().source
  const props683 = stubAs<ResearchGraphTabProps>({
    sessionId: 'lead-683' as SessionId,
    useSession: selectorHookOf(stubAs<SessionSnapshot>({ subagent: null })),
    useSessions: selectorHookOf(snapshot),
    useSessionStatus: selectorHookOf(new Map() as SessionStatusSnapshot),
    follow: async function* () {},
    runSource: () => emptySource,
    openOwner: (leadId, memberId) => { opened.push([leadId, memberId]) },
    t: tZh,
  })
  const view = render(createElement(ResearchGraphTab, props683))
  await act(async () => { await flushMicrotasks(10) })

  const text = view.container.textContent ?? ''
  assert.match(text, /scout-1/, '仅带 ownerId 的任务必须解析并展示目录成员名 scout-1')
  assert.doesNotMatch(text, /W1\.1[\s\S]*未分配/, '有 ownerId 的任务不得误标未分配')
  assert.match(text, /进行中/, 'useSessionStatus 为空时必须回退 summaries.byId[id].running 显示进行中')

  // 展开 W1.1 卡片，点击打开负责人按钮应直达 child-scout；W1.2 无 owner 不应有打开负责人按钮
  const w11Btn = [...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes('W1.1'))
  assert.ok(w11Btn !== undefined, '应渲染 W1.1 节点展开钮')
  fireEvent.click(w11Btn)
  const openOwnerBtn = [...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes(zh.graphOpenOwner))
  assert.ok(openOwnerBtn !== undefined, 'BUG-683：仅带 ownerId 的任务必须提供打开负责人入口')
  fireEvent.click(openOwnerBtn)
  assert.deepEqual(opened, [['lead-683', 'child-scout']])
})

// 负例留证 2026-12-21：BUG-936——已绑定 slug 后流断，graphStateNote 返回 null → 无横幅无重试入口。
// 红配方：把 state-note 的 followError 分支放回 boundSlug 之后（有 plan 有边即 return null）→ 本例红。
test('BUG-936 ResearchGraphTab：已绑定后流断仍渲染错误横幅与重试入口，点击可重连', async () => {
  const run = makeMaliciousRunSource({ tree: { drt_demo: { 'plan.md': EDGE_PLAN } } })
  let followCalls = 0
  const follow: ResearchGraphTabProps['follow'] = () => ({
    async *[Symbol.asyncIterator]() {
      followCalls += 1
      yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: 'drt_demo/plan.md' } })] }
      throw new Error('Remote stream WebSocket closed')
    },
  })
  const view = render(createElement(ResearchGraphTab, { ...makeTabHarness({ run }), follow }))
  try {
    await act(async () => { await flushMicrotasks(20) })
    const text = view.container.textContent ?? ''
    assert.match(text, /图谱流已断开/, 'bound + followError 必须出错误横幅')
    assert.match(text, /WebSocket closed/, '横幅必须带上流错误详情')
    const retryBtn = [...view.container.querySelectorAll('button')].find(btn => btn.textContent === zh.graphRetryRead)
    assert.ok(retryBtn !== undefined, 'followError 横幅必须带 retry 入口')

    const before = followCalls
    fireEvent.click(retryBtn)
    await act(async () => { await flushMicrotasks(20) })
    assert.ok(followCalls > before, '点击重试必须重新发起 follow')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-06：BUG-651 — 复合子节点引用（W1.1）解析到顶层父节点卡片并展开。
test('BUG-651 研究图谱：复合子节点引用（W1.1）解析到顶层父节点卡片并展开', async () => {
  const { flushUi, makeTranslator } = await import('../../client-dom-helpers.ts')
  const PLAN = [
    '图版本：v1',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | task_id |',
    '|---|---|---|---|---|---|---|---|---|',
    '| W1 | — | active | broad-scan | 初始侦察 | Scout-1 | — | leads.md | task-1 |',
    '| W1.1 | W1 | active | deep-read | 子节点细读 | Scout-1 | — | evidence/e1.md | task-1-1 |',
    '| W2 | — | active | synthesis | 汇总 | Analyst-1 | W1 | final.md | task-2 |',
  ].join('\n')
  const run = makeMaliciousRunSource({ tree: { drt_demo: { 'plan.md': PLAN, plan: { 'v1.md': PLAN } } } })
  const follow = (_sid: unknown, signal: AbortSignal) => ({
    async *[Symbol.asyncIterator]() {
      yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: 'drt_demo/plan.md' } })] }
      await new Promise<void>((r) => { signal.addEventListener('abort', () => { r() }, { once: true }) })
    },
  })
  const makeProps = (nodeId: string) => ({
    sessionId: 's-graph', t: makeTranslator(zh),
    useSession: (sel: (s: object) => unknown) => sel({}),
    useSessions: (sel: (s: object) => unknown) => sel({ projectionsBySession: {} }),
    useSessionStatus: (sel: (s: Map<string, unknown>) => unknown) => sel(new Map()),
    useTabInfo: () => ({ sidebar: { fullscreen: false }, tab: { navigation: { params: { nodeId } } } }),
    follow, runSource: () => run.source,
  }) as never
  try {
    const view = render(createElement(ResearchGraphTab, makeProps('W1.1')))
    await flushUi(act, 6)
    const selected = view.container.querySelector('[data-testid="graph-selected-node"]')
    assert.ok(selected !== null)
    assert.match(selected.textContent ?? '', /W1/)
    assert.match(selected.textContent ?? '', /W1\.1/)
    cleanup()
    const top = render(createElement(ResearchGraphTab, makeProps('W1')))
    await flushUi(act, 6)
    assert.match(top.container.querySelector('[data-testid="graph-selected-node"]')?.textContent ?? '', /W1/)
  } finally { cleanup() }
})
