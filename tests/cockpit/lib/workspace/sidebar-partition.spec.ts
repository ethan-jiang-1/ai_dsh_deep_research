// sidebar-partition.spec.ts — 左侧栏参谋台纯分区与排序状态机回归（先红后绿）。
//
// 覆盖判据形状与坏输入反证矩阵：
//   - blank → draft（不占正式区，搜索时隐藏）
//   - delivered（含 deliveredPath 为 null 的安全降级）→ delivered
//   - hitl_pending / running / intake / idle-with-slug → active（hitl_pending 严格置顶）
//   - idle-without-slug / null projection → other（绝不伪装正式研究）
//   - subagent 与 archived 过滤、单/多工作区 cwd 过滤、非法 updatedAt 容错、7 天旧对话识别与自动展开谓词。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import type { ResearchRunProjection } from '../../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import {
  classifySidebarSession,
  formatRelativeTime,
  partitionSidebarSessions,
  shouldAutoExpandOtherDrawer,
  type SidebarSessionItem,
} from '../../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts'
import { resolveSessionDotState } from '../../../../packages/deep-research-pack/src/lib/events/research-projection.ts'

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
const MIN = 60 * 1000
const NOW = 1_800_000_000_000

const proj = (overrides: Partial<ResearchRunProjection> = {}): ResearchRunProjection => ({
  schemaVersion: 1,
  slug: null,
  phase: 'idle',
  hitlKind: null,
  deliveredPath: null,
  updatedAt: NOW,
  ...overrides,
})

test('classifySidebarSession：严格区分 draft / active / delivered / other，坏输入绝不伪装正式研究', () => {
  assert.equal(classifySidebarSession({ id: 's-blank', title: '', blank: true, updatedAt: NOW, projection: null }), 'draft')
  assert.equal(classifySidebarSession({
    id: 's-blank-with-proj',
    title: '',
    blank: true,
    updatedAt: NOW,
    projection: proj({ phase: 'running', slug: 'x' }),
  }), 'draft')
  assert.equal(classifySidebarSession({
    id: 's-hitl1',
    title: '芯片尽调',
    blank: false,
    updatedAt: NOW,
    projection: proj({ phase: 'hitl_pending', hitlKind: 'hitl1', slug: null }),
  }), 'active')
  assert.equal(classifySidebarSession({
    id: 's-running',
    title: '灵巧手 BOM',
    blank: false,
    updatedAt: NOW,
    projection: proj({ phase: 'running', slug: 'hand-bom' }),
  }), 'active')
  assert.equal(classifySidebarSession({
    id: 's-intake',
    title: '立项中',
    blank: false,
    updatedAt: NOW,
    projection: proj({ phase: 'intake', slug: null }),
  }), 'active')
  assert.equal(classifySidebarSession({
    id: 's-idle-slug',
    title: '已绑定档案但回落 idle',
    blank: false,
    updatedAt: NOW,
    projection: proj({ phase: 'idle', slug: 'bound-slug' }),
  }), 'active')
  assert.equal(classifySidebarSession({
    id: 's-delivered',
    title: '工业自动化',
    blank: false,
    updatedAt: NOW,
    projection: proj({ phase: 'delivered', slug: 'ind-auto', deliveredPath: 'drt_ind-auto/final/readable-v1.md' }),
  }), 'delivered')
  assert.equal(classifySidebarSession({
    id: 's-delivered-nopath',
    title: '已交付缺路径',
    blank: false,
    updatedAt: NOW,
    projection: proj({ phase: 'delivered', slug: 'ind-auto', deliveredPath: null }),
  }), 'delivered')
  assert.equal(classifySidebarSession({
    id: 's-casual-idle',
    title: '随便问问显卡',
    blank: false,
    updatedAt: NOW,
    projection: proj({ phase: 'idle', slug: null }),
  }), 'other')
  assert.equal(classifySidebarSession({
    id: 's-null-proj',
    title: '冷会话无投影',
    blank: false,
    updatedAt: NOW,
    projection: null,
  }), 'other')
})

test('partitionSidebarSessions：attention-first 排序、subagent/archived 过滤、坏 updatedAt 容错与 7 天旧对话识别', () => {
  const items: SidebarSessionItem[] = [
    { id: 'draft-1', title: '', blank: true, updatedAt: NOW, cwd: '/ws/a', projection: null },
    { id: 'sub-1', title: 'Scout', blank: false, updatedAt: NOW, cwd: '/ws/a', origin: 'subagent', projection: proj({ phase: 'running', slug: 'x' }) },
    { id: 'arch-1', title: '已归档', blank: false, updatedAt: NOW, cwd: '/ws/a', projection: proj({ phase: 'delivered', slug: 'arch' }) },
    { id: 'run-newer', title: '调研中较新', blank: false, updatedAt: NOW - 10 * MIN, cwd: '/ws/a', projection: proj({ phase: 'running', slug: 'run-a' }) },
    { id: 'hitl-older', title: '待确认较旧', blank: false, updatedAt: NOW - 2 * HOUR, cwd: '/ws/a', projection: proj({ phase: 'hitl_pending', hitlKind: 'hitl1', slug: null }) },
    { id: 'intake-1', title: '立项中', blank: false, updatedAt: NOW - 5 * MIN, cwd: '/ws/a', projection: proj({ phase: 'intake', slug: null }) },
    { id: 'deliv-old', title: '报告旧', blank: false, updatedAt: NOW - 5 * DAY, cwd: '/ws/a', projection: proj({ phase: 'delivered', slug: 'old-rep', deliveredPath: 'drt_old-rep/final.md' }) },
    { id: 'deliv-new', title: '报告新', blank: false, updatedAt: NOW - 1 * HOUR, cwd: '/ws/a', projection: proj({ phase: 'delivered', slug: 'new-rep', deliveredPath: 'drt_new-rep/final.md' }) },
    { id: 'deliv-pinned', title: '报告置顶', blank: false, updatedAt: NOW - 10 * DAY, cwd: '/ws/a', projection: proj({ phase: 'delivered', slug: 'pin-rep', deliveredPath: 'drt_pin-rep/final.md' }) },
    { id: 'other-fresh', title: '刚刚聊了句', blank: false, updatedAt: NOW - 2 * DAY, cwd: '/ws/a', projection: proj({ phase: 'idle', slug: null }) },
    { id: 'other-stale', title: '十天前闲聊', blank: false, updatedAt: NOW - 10 * DAY, cwd: '/ws/a', projection: null },
    { id: 'other-nan', title: '坏时间戳闲聊', blank: false, updatedAt: Number.NaN, cwd: '/ws/a', projection: null },
    { id: 'other-ws', title: '别的工作区', blank: false, updatedAt: NOW, cwd: '/ws/b', projection: proj({ phase: 'delivered', slug: 'other-ws' }) },
  ]

  const result = partitionSidebarSessions(items, {
    workspaceCwd: '/ws/a/',
    archivedIds: new Set(['arch-1']),
    pinnedIds: new Set(['deliv-pinned']),
    nowMs: NOW,
    staleDays: 7,
  })

  assert.deepEqual(result.drafts.map(x => x.id), ['draft-1'])
  assert.deepEqual(
    result.active.map(x => x.id),
    ['hitl-older', 'run-newer', 'intake-1'],
    'hitl_pending 必须严格排在 running 和 intake 之前',
  )
  assert.deepEqual(
    result.delivered.map(x => x.id),
    ['deliv-pinned', 'deliv-new', 'deliv-old'],
    'delivered 区置顶优先，其次按 updatedAt 倒序',
  )
  assert.deepEqual(
    result.other.map(x => x.id),
    ['other-fresh', 'other-stale', 'other-nan'],
    '坏时间戳（NaN）折算为 0 排在末尾而不破坏排序',
  )
  assert.deepEqual(
    result.staleOtherIds,
    ['other-stale'],
    '仅合法正时间戳且超过 7 天的 other 对话进入待整理清单；坏时间戳（0）不得误判为旧对话被批量归档',
  )
})

test('partitionSidebarSessions：搜索词按标题或 slug 匹配并隐藏空白草稿', () => {
  const items: SidebarSessionItem[] = [
    { id: 'draft-1', title: '', blank: true, updatedAt: NOW, projection: null },
    { id: 'r1', title: '国产算力芯片尽调', blank: false, updatedAt: NOW, projection: proj({ phase: 'delivered', slug: 'ai-chip-supply' }) },
    { id: 'o1', title: '显卡游戏对比', blank: false, updatedAt: NOW, projection: null },
  ]
  const bySlug = partitionSidebarSessions(items, { query: 'chip-supply', nowMs: NOW })
  assert.equal(bySlug.drafts.length, 0)
  assert.deepEqual(bySlug.delivered.map(x => x.id), ['r1'])
  assert.equal(bySlug.other.length, 0)

  const byTitle = partitionSidebarSessions(items, { query: '显卡', nowMs: NOW })
  assert.equal(byTitle.delivered.length, 0)
  assert.deepEqual(byTitle.other.map(x => x.id), ['o1'])
})

test('partitionSidebarSessions：隐藏内部方法编辑（method-coach-* / method-editor）会话，但保留已迁入正式研究的报告', () => {
  const items: SidebarSessionItem[] = [
    { id: 'method-coach-1', title: '方法编辑', blank: false, updatedAt: NOW - 10 * DAY, projection: null },
    { id: 'method-coach-2', title: 'Method Editor', blank: false, updatedAt: NOW - 1 * HOUR, agentPreset: 'method-editor', projection: proj({ phase: 'idle', slug: null }) },
    { id: 'method-coach-legacy-lead', title: '方法编辑', blank: false, updatedAt: NOW - 22 * DAY, agentPreset: 'lead', projection: null },
    { id: 'custom-editor', title: '方法编辑', blank: false, updatedAt: NOW - 1 * HOUR, agentPreset: 'method-editor', projection: null },
    {
      id: 'method-coach-migrated',
      title: '工业自动化行业格局',
      blank: false,
      updatedAt: NOW - 2 * HOUR,
      agentPreset: 'method-editor',
      projection: proj({ phase: 'delivered', slug: 'ind-auto', deliveredPath: 'drt_ind-auto/final/readable-v1.md' }),
    },
    { id: 'normal-chat', title: '普通闲聊', blank: false, updatedAt: NOW - 1 * DAY, projection: null },
  ]
  const res = partitionSidebarSessions(items, { nowMs: NOW })
  assert.deepEqual(res.delivered.map(x => x.id), ['method-coach-migrated'], '已迁入正式研究的 method-coach 会话必须保留在研究报告区')
  assert.deepEqual(res.other.map(x => x.id), ['normal-chat'], '纯内部方法编辑会话不得漏进其他对话区')
  assert.deepEqual(res.staleOtherIds, [], '纯内部方法编辑会话不得混入待整理旧对话清单')
})

test('shouldAutoExpandOtherDrawer 与 formatRelativeTime', () => {
  const other = [{ id: 'o1', title: '闲聊', blank: false, updatedAt: NOW, projection: null }]
  assert.equal(shouldAutoExpandOtherDrawer(other, 'r1', ''), false)
  assert.equal(shouldAutoExpandOtherDrawer(other, 'o1', ''), true)
  assert.equal(shouldAutoExpandOtherDrawer(other, 'r1', '闲'), true)
  assert.equal(shouldAutoExpandOtherDrawer([], 'r1', '闲'), false)

  const zhLabels = { justNow: '刚刚', minutes: '{n}分钟', hours: '{n}小时', days: '{n}天' }
  assert.equal(formatRelativeTime(NOW - 20_000, NOW, zhLabels), '刚刚')
  assert.equal(formatRelativeTime(NOW - 12 * MIN, NOW, zhLabels), '12分钟')
  assert.equal(formatRelativeTime(NOW - 7 * HOUR, NOW, zhLabels), '7小时')
  assert.equal(formatRelativeTime(NOW - 5 * DAY, NOW, zhLabels), '5天')
  assert.equal(formatRelativeTime(Number.NaN, NOW, zhLabels), '')
})

// 负例留证 2026-12-04：BUG-520——staleOtherIds 未排除已置顶（pinned / pinnedIds）旧对话；
// BUG-515——partitionSidebarSessions 需同步导出过滤工作区与搜索词后的 archived 列表供恢复入口消费。
test('BUG-520 & BUG-515 partitionSidebarSessions：pinned 旧对话绝不进入 staleOtherIds，且产出 archived 可恢复列表', () => {
  const items: SidebarSessionItem[] = [
    { id: 'o-stale-pin-prop', title: '置顶旧闲聊(属性)', blank: false, pinned: true, updatedAt: NOW - 10 * DAY, cwd: '/ws/a', projection: null },
    { id: 'o-stale-pin-set', title: '置顶旧闲聊(集合)', blank: false, updatedAt: NOW - 12 * DAY, cwd: '/ws/a', projection: null },
    { id: 'o-stale-free', title: '未置顶旧闲聊', blank: false, updatedAt: NOW - 8 * DAY, cwd: '/ws/a', projection: null },
    { id: 'arch-ws-a', title: '已归档研究', blank: false, updatedAt: NOW - 1 * HOUR, cwd: '/ws/a', projection: proj({ phase: 'delivered', slug: 'arch-a' }) },
    { id: 'arch-ws-b', title: '他区归档', blank: false, updatedAt: NOW - 1 * HOUR, cwd: '/ws/b', projection: null },
    { id: 'arch-blank', title: '', blank: true, updatedAt: NOW, cwd: '/ws/a', projection: null },
    { id: 'arch-sub', title: 'Scout', blank: false, origin: 'subagent', updatedAt: NOW, cwd: '/ws/a', projection: null },
  ]
  const res = partitionSidebarSessions(items, {
    workspaceCwd: '/ws/a',
    archivedIds: new Set(['arch-ws-a', 'arch-ws-b', 'arch-blank', 'arch-sub']),
    pinnedIds: new Set(['o-stale-pin-set']),
    nowMs: NOW,
    staleDays: 7,
  })
  assert.deepEqual(res.staleOtherIds, ['o-stale-free'], '已置顶（无论 item.pinned 还是 pinnedIds）绝不可进入 staleOtherIds')
  assert.deepEqual(res.archived.map(x => x.id), ['arch-ws-a'], 'archived 列表应保留同工作区非空白非子代理已归档会话')

  const searched = partitionSidebarSessions(items, {
    workspaceCwd: '/ws/a',
    archivedIds: new Set(['arch-ws-a']),
    query: 'arch-a',
    nowMs: NOW,
  })
  assert.deepEqual(searched.archived.map(x => x.id), ['arch-ws-a'], 'archived 列表同步响应搜索词')
})

// 负例留证 2026-12-09：BUG-771 —— 分区层把 phase='delivered' 当终态，忽略 reopenedAt：
// 交付过的报告被重跑时仍留在「研究报告」书架且圆点绿「完成」，用户看不出它正在被改写。
// 红配方：classifySidebarSession 的 delivered 分支不判 reopenedAt；resolveSessionDotState 仍先判 delivered。
// 负例留证 2026-12-20：BUG-884——reopenedAt 先于 isLiveRunning 让已停止的「重开」会话永久转圈；
// 红配方：resolveSessionDotState 把 reopenedAt 分支放回 isLiveRunning 之前 → 本例 idle 断言转红。
test('BUG-771 BUG-884 已交付但重开的 run 归「进行中」；圆点按 isLiveRunning 区分 ongoing/idle；未重开保持书架与 done', () => {
  const reopenedProj = proj({ phase: 'delivered', slug: 'x', deliveredPath: 'drt_x/final/v1.md', reopenedAt: NOW - 1 })
  assert.equal(classifySidebarSession({
    id: 's-reopened',
    title: '重跑中的报告',
    blank: false,
    updatedAt: NOW,
    projection: reopenedProj,
  }), 'active', '交付后重跑不得继续占「研究报告」书架')
  assert.equal(resolveSessionDotState(reopenedProj, false), 'idle', 'BUG-884：重开但已停止不得永久 ongoing 转圈')

  const settled = proj({ phase: 'delivered', slug: 'x', deliveredPath: 'drt_x/final/v1.md' })
  assert.equal(classifySidebarSession({
    id: 's-settled',
    title: '已交付报告',
    blank: false,
    updatedAt: NOW,
    projection: settled,
  }), 'delivered')
  assert.equal(resolveSessionDotState(settled, true), 'done', '未重开的已完成报告保持 done（负控）')

  // 邻接变体：重开行在分区结果里必须落在 active，delivered 组只剩真正完结的场
  const partitioned = partitionSidebarSessions([
    { id: 'a', title: '重跑', blank: false, updatedAt: NOW, projection: reopenedProj },
    { id: 'd', title: '已交付', blank: false, updatedAt: NOW, projection: settled },
  ], { nowMs: NOW })
  assert.deepEqual(partitioned.active.map(i => i.id), ['a'])
  assert.deepEqual(partitioned.delivered.map(i => i.id), ['d'])
})

// 负例留证 2026-12-09：BUG-772 —— 把 classifySidebarSession 里的 `finalAvailability === 'missing'`
// 分支退回「phase === 'delivered' 直接 delivered」→ 本例 missing 断言红；把 staleOtherIds 的
// `finalAvailability === 'missing'` 豁免删掉 → 「终稿缺失行不得被旧对话整理扫走」红。还原 → 绿。
test('BUG-772 终稿缺失的交付退出「研究报告」；available/pending/unknown 保持书架（读不到答案 ≠ 缺失）', () => {
  const deliveredProj = proj({ phase: 'delivered', slug: 'gone', deliveredPath: 'drt_gone/final/v1.md' })
  const row = (finalAvailability: SidebarSessionItem['finalAvailability']) => ({
    id: 's-gone',
    title: '终稿被删的报告',
    blank: false,
    updatedAt: NOW - 10 * DAY,
    projection: deliveredProj,
    finalAvailability,
  })
  assert.equal(classifySidebarSession(row('missing')), 'other', '终稿不在盘不得再占成品书架')
  for (const state of ['available', 'pending', 'unknown'] as const) {
    assert.equal(classifySidebarSession(row(state)), 'delivered', `${state} 不是缺失，必须保持书架（负控）`)
  }
  assert.equal(classifySidebarSession(row(undefined)), 'delivered', '未接事实的调用方保持旧语义（降级不误伤）')

  // BUG-771 判据优先：交付后被重开的行仍是「进行中」，不被缺失判定覆盖
  const reopened = proj({ phase: 'delivered', slug: 'gone', deliveredPath: 'drt_gone/final/v1.md', reopenedAt: NOW - 1 })
  assert.equal(classifySidebarSession({ ...row('missing'), projection: reopened }), 'active')

  const partitioned = partitionSidebarSessions([
    { ...row('missing'), id: 'gone' },
    { ...row('available'), id: 'ok' },
    { id: 'chat-old', title: '十天前随手问答', blank: false, updatedAt: NOW - 10 * DAY, projection: null },
  ], { nowMs: NOW })
  assert.deepEqual(partitioned.delivered.map(item => item.id), ['ok'])
  assert.deepEqual(partitioned.other.map(item => item.id).sort(), ['chat-old', 'gone'])
  assert.deepEqual(partitioned.staleOtherIds, ['chat-old'], '终稿缺失的研究行不得被「旧对话整理」扫走（只有真旧对话可扫）')
})

// 负例留证 2026-12-16：BUG-852——把 partitionSidebarSessions 里 isSeeded fork 退回 other 与 delivered 按 slug
// 去重删掉 → s-fork 与 s-parent 双双进入 delivered 折成两行（红）；还原 → 绿。
test('BUG-852：fork 子会话继承交付事件后不把同一 drt_<slug> 折成两行研究报告（保主会话在 delivered，fork 退回 other）', () => {
  const parentProj = proj({ phase: 'delivered', slug: 'probe', deliveredPath: 'drt_probe/final/v1.md', isSeeded: false })
  const forkProj = proj({ phase: 'delivered', slug: 'probe', deliveredPath: 'drt_probe/final/v1.md', isSeeded: true })
  const partitioned = partitionSidebarSessions([
    { id: 's-parent', title: '原研究', blank: false, updatedAt: 2000, cwd: '/ws', projection: parentProj, finalAvailability: 'available' },
    { id: 's-fork', title: '原研究 (分支)', blank: false, updatedAt: 9000, cwd: '/ws', projection: forkProj, finalAvailability: 'available' },
  ], { workspaceCwd: '/ws', nowMs: NOW })
  assert.deepEqual(partitioned.delivered.map(i => i.id), ['s-parent'], '书架对同一 drt_probe 只能折出一行原研究')
  assert.deepEqual(partitioned.other.map(i => i.id), ['s-fork'], '继承交付的 fork 子会话应退入其他对话')
})

// 负例留证 2026-12-20：BUG-887——winnerBySlug 只按 slug 不拼 cwd，多工作区同名 slug 互逐进 other，
// 超过 7 天后进 staleOtherIds 被自动归档。修复：dedupe key = normalized cwd + slug。
test('BUG-887 多工作区同名 slug：各自保留在 delivered，不互相驱逐/进 staleOtherIds', () => {
  const old = NOW - 10 * DAY
  const projA = proj({ phase: 'delivered', slug: 'shared', deliveredPath: 'drt_shared/final/v1.md', updatedAt: old })
  const projB = proj({ phase: 'delivered', slug: 'shared', deliveredPath: 'drt_shared/final/v1.md', updatedAt: NOW })
  const partitioned = partitionSidebarSessions([
    { id: 'sA', title: 'A 报告', blank: false, updatedAt: old, cwd: '/ws/a', projection: projA, finalAvailability: 'available' },
    { id: 'sB', title: 'B 报告', blank: false, updatedAt: NOW, cwd: '/ws/b', projection: projB, finalAvailability: 'available' },
  ], { nowMs: NOW })
  assert.deepEqual(partitioned.delivered.map(i => i.id), ['sB', 'sA'], '两个工作区的同名 slug 都是各自的有效成品')
  assert.deepEqual(partitioned.other, [], '不得互逐进 other')
  assert.deepEqual(partitioned.staleOtherIds, [], '不得把正常报告当 7 天旧对话自动归档')
})

test('pending 矩阵与跨 profile 隔离：migration-required 落 other、排除 side、未归组外部非研究会话隐藏且禁扫旧对话', () => {
  assert.equal(classifySidebarSession({
    id: 'p-current', title: '当前格式无投影 lead', blank: false, updatedAt: NOW, agentPreset: 'lead', formatStatus: 'current', projection: null,
  }), 'pending')
  assert.equal(classifySidebarSession({
    id: 'p-migration', title: '旧格式无投影 lead', blank: false, updatedAt: NOW, agentPreset: 'lead', formatStatus: 'migration-required', projection: null,
  }), 'other')

  const items: SidebarSessionItem[] = [
    { id: 'ws-a-old', title: '工作区 A 旧闲聊', blank: false, updatedAt: NOW - 10 * DAY, cwd: '/ws/a', projection: null },
    { id: 'ws-b-old', title: '工作区 B 旧闲聊', blank: false, updatedAt: NOW - 10 * DAY, cwd: '/ws/b', projection: null },
    { id: 'ext-old', title: '外部工程旧代码会话', blank: false, updatedAt: NOW - 10 * DAY, cwd: '/ext/coding', projection: null },
    { id: 'ext-research', title: '未归组真报告', blank: false, updatedAt: NOW - 1 * HOUR, cwd: '/ext/moved-research', projection: proj({ phase: 'delivered', slug: 'ext-rep', deliveredPath: 'drt_ext-rep/final.md' }) },
    { id: 'side-1', title: '侧聊', blank: false, updatedAt: NOW, cwd: '/ws/a', origin: 'side', projection: proj({ phase: 'running', slug: 'side' }) },
  ]
  const single = partitionSidebarSessions(items, {
    workspaceCwd: null,
    registeredWorkspaceCwds: new Set(['/ws/a']),
    nowMs: NOW,
    staleDays: 7,
  })
  assert.deepEqual(single.delivered.map(x => x.id), ['ext-research'], '携带真实 researchRun 的未归组报告仍保可见')
  assert.deepEqual(single.other.map(x => x.id).sort(), ['ws-a-old', 'ws-b-old'].filter(id => id === 'ws-a-old'), '单工作区必须隐藏未登记外部非研究对话')
  assert.deepEqual(single.staleOtherIds, ['ws-a-old'], '整理旧对话只能扫已登记研究工作区')

  const multiAll = partitionSidebarSessions(items, {
    workspaceCwd: null,
    registeredWorkspaceCwds: new Set(['/ws/a', '/ws/b']),
    nowMs: NOW,
    staleDays: 7,
  })
  assert.deepEqual(multiAll.other.map(x => x.id).sort(), ['ws-a-old', 'ws-b-old'], '多工作区全部空间隐藏外部工程普通对话')
  assert.deepEqual(multiAll.staleOtherIds, [], '多工作区全部空间视图下 staleOtherIds 必须为空')
})
