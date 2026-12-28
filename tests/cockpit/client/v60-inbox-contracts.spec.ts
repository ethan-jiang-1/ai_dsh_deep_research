// v60-inbox-contracts.spec.ts — V6.0 S2「回来先看该看的」：首屏收件台契约（摘要形态）。
//
// 负例留证 2026-12-09：回来是一张起题白纸，上次的东西要在长列表里翻（研究题
// calm-report-reading 走查第 1 站；issue 2026-12-09-v60-calm-return-experience）。
// 2026-12-10 用户评审收敛：左栏已完整承载三组清单，主列只留摘要——
// 等你决定全保留（需要行动）；新报告只展示最新 1 张（带一句话结论）+ 计数行；
// 还在跑一行计数。红配方：恢复 inbox-model 缺席 / 组件整墙铺开（fresh 全渲染、running 出卡）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { loadRtl, type TreeDir } from '../client-dom-helpers.ts'
import {
  makeGlobalStandardProps,
  makeInputState,
  makeMemoryStorage,
  makeSessionId,
  makeSessionSnapshot,
  makeSessionStandardProps,
  makeWorkspaceSnapshot,
} from '../client-fixture-helpers.ts'

/** 测试注入的会话快照只带收件台会用到的键；`byId` 行是简化形状（非 SessionSummary），故走单次断言收口。 */
const asSessionListState = (value: unknown): SessionListState => value as SessionListState
const makeUiTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => interpolate(String(table[key]), params)
const tZh = makeUiTranslator(zh)

type Projection = {
  readonly schemaVersion: 1
  readonly slug: string | null
  readonly phase: 'idle' | 'intake' | 'running' | 'hitl_pending' | 'delivered'
  readonly hitlKind: 'hitl1' | 'hitl2' | 'other' | null
  readonly deliveredPath: string | null
  readonly reopenedAt?: number | null
  readonly isSeeded?: boolean
  readonly updatedAt: number
}
const proj = (over: Partial<Projection>): Projection => ({
  schemaVersion: 1, slug: null, phase: 'idle', hitlKind: null, deliveredPath: null, updatedAt: 0, ...over,
})
type ByIdRow = { id: SessionId; title?: string; origin?: string; updatedAt?: number; projectionValues?: { researchRun?: Projection } }
function sessionsOf(rows: readonly { id: string; title?: string; origin?: string; updatedAt?: number; proj?: Projection }[]) {
  const byId: Record<string, ByIdRow> = {}
  const projectionsBySession: Record<string, { values: { researchRun?: Projection } } | undefined> = {}
  for (const r of rows) {
    // exactOptionalPropertyTypes：可选键不显式落 undefined（缺席即缺席）。
    byId[r.id] = {
      id: SessionId(r.id),
      ...(r.title !== undefined ? { title: r.title } : {}),
      ...(r.origin !== undefined ? { origin: r.origin } : {}),
      ...(r.updatedAt !== undefined ? { updatedAt: r.updatedAt } : {}),
    }
    if (r.proj !== undefined) projectionsBySession[r.id] = { values: { researchRun: r.proj } }
  }
  return { ids: rows.map(r => SessionId(r.id)), byId, projectionsBySession }
}

test('V6.0 S2 分区：等决定 / 新报告 / 还在跑；已读的新报告不再出现；坏输入不冒充', async () => {
  const { partitionInbox } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts')
  const sessions = sessionsOf([
    { id: 's-wait', title: '中美乒乓球的差异', updatedAt: 500, proj: proj({ slug: 'tt', phase: 'hitl_pending', hitlKind: 'hitl2', updatedAt: 500 }) },
    { id: 's-fresh', title: '华为 GPU 风险与落地尽调', updatedAt: 400, proj: proj({ slug: 'hw', phase: 'delivered', deliveredPath: 'drt_hw/final/readable-v1.md', updatedAt: 400 }) },
    { id: 's-seen', title: '已读过的报告', updatedAt: 300, proj: proj({ slug: 'seen', phase: 'delivered', deliveredPath: 'drt_seen/final/readable-v1.md', updatedAt: 300 }) },
    { id: 's-rerun', title: '薄装配探针会话', updatedAt: 600, proj: proj({ slug: 'probe', phase: 'delivered', deliveredPath: 'drt_probe/final/v1.md', reopenedAt: 900, updatedAt: 600 }) },
    { id: 's-run', title: '只在跑的', updatedAt: 200, proj: proj({ slug: 'run', phase: 'running', updatedAt: 200 }) },
    { id: 's-sub', origin: 'subagent', updatedAt: 990, proj: proj({ slug: 'x', phase: 'running', updatedAt: 990 }) },
    { id: 'method-coach-abc', updatedAt: 980, proj: proj({ slug: null, phase: 'idle', updatedAt: 980 }) },
    { id: 's-blank', updatedAt: 970 },
  ])
  const marks = { 's-seen': 'drt_seen/final/readable-v1.md', 's-x': 'x' }
  const { wait, fresh, running } = partitionInbox(sessions, marks)
  assert.deepEqual(wait.map(i => i.sessionId), [SessionId('s-wait')], '挂起 → 等你决定')
  assert.deepEqual(fresh.map(i => i.sessionId), [SessionId('s-fresh')], '未读交付 → 新报告；已读（marks 命中同路径）不出现')
  assert.deepEqual(running.map(i => i.sessionId), [SessionId('s-rerun'), SessionId('s-run')], '重开/进行中 → 还在跑；subagent / 内部会话 / 空会话排除')
  assert.equal(fresh[0]!.deliveredPath, 'drt_hw/final/readable-v1.md')
})

test('V6.0 S2 分区排序：组内按 updatedAt 新的在前；同会话版本升级（路径变化）重新算新报告', async () => {
  const { partitionInbox } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts')
  const sessions = sessionsOf([
    { id: 'a', title: 'A', updatedAt: 100, proj: proj({ slug: 'a', phase: 'delivered', deliveredPath: 'drt_a/final/v1.md', updatedAt: 100 }) },
    { id: 'b', title: 'B', updatedAt: 200, proj: proj({ slug: 'b', phase: 'delivered', deliveredPath: 'drt_b/final/v1.md', updatedAt: 200 }) },
    { id: 'c', title: 'C', updatedAt: 150, proj: proj({ slug: 'c', phase: 'delivered', deliveredPath: 'drt_c/final/v2.md', updatedAt: 150 }) },
  ])
  const { fresh } = partitionInbox(sessions, { c: 'drt_c/final/v1.md', a: 'drt_a/final/v1.md' })
  assert.deepEqual(fresh.map(i => i.sessionId), [SessionId('b'), SessionId('c')], 'B 新在前；C 出了 v2（已读记录的是 v1 路径）→ 重新算新报告')
})

async function renderInbox(
  sessions: ReturnType<typeof sessionsOf>, runTree: TreeDir, store: Map<string, string>, overrides: Record<string, unknown> = {},
) {
  const { ResearchInboxCard } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/ResearchInboxCard.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const { createElement } = await import('react')
  const run = makeMaliciousRunSource({ tree: runTree })
  const opened: Array<readonly [string, string]> = []
  const emptyFacts = {}
  const sid = makeSessionId('s-inbox')
  const view = rtl.render(createElement(ResearchInboxCard, {
    ...makeGlobalStandardProps({
      useSessions: sel => sel(asSessionListState(sessions)),
      useWorkspaces: sel => sel(makeWorkspaceSnapshot({ archivedSessionIds: [] })),
    }),
    ...makeSessionStandardProps(sid),
    session: makeSessionSnapshot({ sessionId: sid }),
    input: makeInputState(),
    t: tZh,
    finalAvailability: {
      getSnapshot: () => emptyFacts,
      subscribe: () => () => {},
      ensure: () => {},
      refresh: () => {},
      peek: () => 'unknown' as const,
      dispose: () => {},
    },
    runSource: () => run.source,
    openSession: (targetId) => { opened.push([String(targetId), 'session']) },
    openSessionFinal: (targetId, path) => { opened.push([String(targetId), path]) },
    storage: makeMemoryStorage(store),
    ...overrides,
  }))
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i += 1) await rtl.act(async () => { await new Promise(r => setTimeout(r, 15)) })
  }
  return { view, opened, flush, rtl }
}

test('V6.0 S2 组件（摘要形态）：等你决定全保留；新报告只展示最新 1 张 + 计数行；还在跑一行计数', async () => {
  const sessions = sessionsOf([
    { id: 's-wait', title: '中美乒乓球的差异', updatedAt: 500, proj: proj({ slug: 'tt', phase: 'hitl_pending', hitlKind: 'hitl2', updatedAt: 500 }) },
    { id: 's-fresh', title: '华为 GPU 风险与落地尽调', updatedAt: 400, proj: proj({ slug: 'hw', phase: 'delivered', deliveredPath: 'drt_hw/final/readable-v1.md', updatedAt: 400 }) },
    { id: 's-run', title: '薄装配探针会话', updatedAt: 600, proj: proj({ slug: 'probe', phase: 'running', updatedAt: 600 }) },
  ])
  const store = new Map<string, string>()
  const { view, opened, flush, rtl } = await renderInbox(sessions, {
    drt_hw: { final: { 'readable-v1.md': '# 读者版\n', 'brief.json': JSON.stringify({
      schemaVersion: 1, title: '华为 GPU 风险与落地尽调',
      thesis: { headline: '一句话：华为昇腾撑份额但撑不住对标英伟达。', verdict: 'supported' },
      kpis: [], boundaries: { verifiedCount: 7, blindspots: [] },
    }) } },
  }, store)
  try {
    await flush()
    assert.match(view.container.textContent ?? '', new RegExp(zh.inboxTitle.slice(0, 5)), '收件台标题在场')
    assert.match(view.container.textContent ?? '', new RegExp(zh.inboxWait))
    assert.match(view.container.textContent ?? '', new RegExp(zh.inboxFresh))
    assert.match(view.container.textContent ?? '', /一句话：华为昇腾/, '新报告卡带 brief 的一句话结论')
    // 等你决定 → 进会话
    const waitCard = view.container.querySelector('[data-inbox-kind="wait"]')
    assert.ok(waitCard !== null)
    rtl.fireEvent.click(waitCard)
    assert.deepEqual(opened.at(-1), [String(SessionId('s-wait')), 'session'])
    // V6.0 收敛：还在跑以计数行提示（不再出卡）
    assert.equal(view.container.querySelectorAll('[data-inbox-kind="running"]').length, 0, '还在跑不再出卡')
    assert.match(view.container.textContent ?? '', /还在跑/, '仍以计数行提示在跑')
    // 新报告 → 并排打开终稿 + 已读落盘
    const freshCard = view.container.querySelector('[data-inbox-kind="fresh"]')
    assert.ok(freshCard !== null)
    rtl.fireEvent.click(freshCard)
    assert.deepEqual(opened.at(-1), [String(SessionId('s-fresh')), 'drt_hw/final/readable-v1.md'])
    const raw = store.get('drp.inbox.seen.v1')
    assert.ok(raw !== undefined && raw.includes('drt_hw/final/readable-v1.md'), '已读标记落盘')
  } finally { rtl.cleanup() }
})

test('V6.0 S2 组件：多份新报告 → 最新 1 张 + 计数行（其余住左栏，不再整墙铺开）', async () => {
  const sessions = sessionsOf([
    { id: 'f1', title: 'F1', updatedAt: 100, proj: proj({ slug: 'f1', phase: 'delivered', deliveredPath: 'drt_f1/final/v1.md', updatedAt: 100 }) },
    { id: 'f2', title: 'F2', updatedAt: 200, proj: proj({ slug: 'f2', phase: 'delivered', deliveredPath: 'drt_f2/final/v1.md', updatedAt: 200 }) },
    { id: 'f3', title: 'F3', updatedAt: 300, proj: proj({ slug: 'f3', phase: 'delivered', deliveredPath: 'drt_f3/final/v1.md', updatedAt: 300 }) },
  ])
  const store = new Map<string, string>()
  const { view, flush, rtl } = await renderInbox(sessions, {}, store)
  try {
    await flush()
    assert.equal(view.container.querySelectorAll('[data-inbox-kind="fresh"]').length, 1, 'V6.0 收敛：新报告只展示最新 1 张')
    assert.match(view.container.textContent ?? '', /还有 2 份新报告/, '计数行告知其余新报告住左栏')
  } finally { rtl.cleanup() }
})

test('V6.0 S2 组件：三组全空 → 不渲染（首屏回到起题卡，零空盒）', async () => {
  const sessions = sessionsOf([{ id: 's-blank', updatedAt: 10 }])
  const store = new Map<string, string>()
  const { view, flush, rtl } = await renderInbox(sessions, {}, store)
  try {
    await flush()
    assert.equal(view.container.querySelector('[data-testid="research-inbox"]'), null, '零状态不渲染')
  } finally { rtl.cleanup() }
})

// 负例留证 2026-12-20：BUG-887——收件台不排除 archived / seeded / rewind / 已删盘 run；
// 归档的旧报告跑进首屏新报告组。过滤上下文由工作区归档集合与 finalAvailability 事实提供。
test('BUG-887 partitionInbox：归档、seeded、rewind、已删盘 run 都不得进首屏', async () => {
  const { partitionInbox } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts')
  const sessions = sessionsOf([
    { id: 's-ok', title: '正常新报告', updatedAt: 900, proj: proj({ slug: 'ok', phase: 'delivered', deliveredPath: 'drt_ok/final/v1.md', updatedAt: 900 }) },
    { id: 's-arch', title: '已归档', updatedAt: 800, proj: proj({ slug: 'arch', phase: 'delivered', deliveredPath: 'drt_arch/final/v1.md', updatedAt: 800 }) },
    { id: 's-seeded', title: 'fork 副本', updatedAt: 700, proj: proj({ slug: 'seed', phase: 'delivered', deliveredPath: 'drt_seed/final/v1.md', isSeeded: true, updatedAt: 700 }) },
    { id: 's-rewind', title: 'rewind 副本', origin: 'rewind', updatedAt: 600, proj: proj({ slug: 'rw', phase: 'delivered', deliveredPath: 'drt_rw/final/v1.md', updatedAt: 600 }) },
    { id: 's-gone', title: '已删盘', updatedAt: 500, proj: proj({ slug: 'gone', phase: 'delivered', deliveredPath: 'drt_gone/final/v1.md', updatedAt: 500 }) },
  ])
  const { fresh } = partitionInbox(sessions, {}, {
    archivedIds: new Set(['s-arch']),
    missingFinalIds: new Set(['s-gone']),
  })
  assert.deepEqual(fresh.map(i => i.sessionId), [SessionId('s-ok')])
})

// 负例留证 2026-12-20：BUG-887——brief 文件按长度排序；brief-v1.json 与 brief-v2.json 同长时 v1 胜出。
test('BUG-887 收件台：同长 brief-v1/v2 选版本更高的 v2 读一句话结论', async () => {
  const sessions = sessionsOf([
    { id: 's-brief', title: '版本选择', updatedAt: 400, proj: proj({ slug: 'brief', phase: 'delivered', deliveredPath: 'drt_brief/final/readable-v2.md', updatedAt: 400 }) },
  ])
  const brief = (headline: string) => JSON.stringify({
    schemaVersion: 1, title: '版本选择', thesis: { headline, verdict: 'supported' }, kpis: [], boundaries: { verifiedCount: 1, blindspots: [] },
  })
  const store = new Map<string, string>()
  const { view, flush, rtl } = await renderInbox(sessions, {
    drt_brief: { final: {
      'readable-v2.md': '# reader',
      'brief-v1.json': brief('旧版结论-v1'),
      'brief-v2.json': brief('新版结论-v2'),
    } },
  }, store)
  try {
    await flush()
    const text = view.container.textContent ?? ''
    assert.match(text, /新版结论-v2/, 'brief-v2 必须优先（同长度不字母序）')
    assert.doesNotMatch(text, /旧版结论-v1/)
  } finally { rtl.cleanup() }
})

// 负例留证 2026-12-20：BUG-887——收件台组件未接 finalAvailability，已删盘 run 仍出现在“新报告”。
test('BUG-887 收件台组件：finalAvailability=missing 的交付被过滤', async () => {
  const sessions = sessionsOf([
    { id: 's-gone', title: '已删盘', updatedAt: 500, proj: proj({ slug: 'gone', phase: 'delivered', deliveredPath: 'drt_gone/final/readable-v1.md', updatedAt: 500 }) },
    { id: 's-ok', title: '在场', updatedAt: 400, proj: proj({ slug: 'ok', phase: 'delivered', deliveredPath: 'drt_ok/final/readable-v1.md', updatedAt: 400 }) },
  ])
  const key = 's-gone\u0000drt_gone/final/readable-v1.md'
  const facts = { [key]: 'missing' as const }
  const finalAvailability = {
    getSnapshot: () => facts,
    subscribe: () => () => {},
    ensure: () => {},
    refresh: () => {},
    peek: () => 'missing',
    dispose: () => {},
  }
  const store = new Map<string, string>()
  const { view, flush, rtl } = await renderInbox(sessions, {
    drt_gone: { final: { 'readable-v1.md': '# gone' } },
    drt_ok: { final: { 'readable-v1.md': '# ok' } },
  }, store, { finalAvailability })
  try {
    await flush()
    assert.equal(view.container.textContent?.includes('已删盘') ?? false, false, 'final 已删盘的 run 不得继续出现在收件台')
  } finally { rtl.cleanup() }
})

// 负例留证 2026-12-20：BUG-887——ResearchInboxCard 没把 useWorkspaces.archivedSessionIds 传给
// partitionInbox，已归档的旧报告仍出现在首屏新报告。
test('BUG-887 收件台组件：归档会话不入首屏（useWorkspaces -> partitionInbox）', async () => {
  const sessions = sessionsOf([
    { id: 's-arch', title: '已归档', updatedAt: 500, proj: proj({ slug: 'arch', phase: 'delivered', deliveredPath: 'drt_arch/final/readable-v1.md', updatedAt: 500 }) },
    { id: 's-ok', title: '正常', updatedAt: 400, proj: proj({ slug: 'ok', phase: 'delivered', deliveredPath: 'drt_ok/final/readable-v1.md', updatedAt: 400 }) },
  ])
  const useWorkspaces = <T>(selector: (state: { readonly archivedSessionIds: readonly string[] }) => T): T =>
    selector({ archivedSessionIds: ['s-arch'] })
  const store = new Map<string, string>()
  const { view, flush, rtl } = await renderInbox(sessions, {
    drt_arch: { final: { 'readable-v1.md': '# arch' } },
    drt_ok: { final: { 'readable-v1.md': '# ok' } },
  }, store, { useWorkspaces })
  try {
    await flush()
    assert.equal(view.container.textContent?.includes('已归档') ?? false, false, '归档会话不得进收件台')
  } finally { rtl.cleanup() }
})

// 负例留证 2026-12-21：BUG-938——收件台用锚点专用 isInternalMethodSession（id 前缀即内部），
// 把已承载正式 delivered researchRun 的 method-coach-* 会话整条丢掉；侧栏的 isInternalMethodCoach
// 有 run 投影豁免，仍把它放在「研究报告」。红配方：收件台退回 isInternalMethodSession。
test('BUG-938 partitionInbox：已迁入正式研究的 method-coach-* 交付进 fresh；纯 coach 仍不进', async () => {
  const { partitionInbox } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts')
  const sessions = sessionsOf([
    {
      id: 'method-coach-migrated',
      title: '已迁入的教练报告',
      updatedAt: 900,
      proj: proj({ slug: 'migrated', phase: 'delivered', deliveredPath: 'drt_migrated/final/readable-v1.md', updatedAt: 900 }),
    },
    { id: 'method-coach-pure', title: '纯教练', updatedAt: 800, proj: proj({ slug: null, phase: 'idle', updatedAt: 800 }) },
  ])
  const { wait, fresh, running } = partitionInbox(sessions, {})
  assert.deepEqual(fresh.map(i => i.sessionId), [SessionId('method-coach-migrated')], '已交付的 migrated coach 必须在首屏新报告里')
  assert.deepEqual(wait, [])
  assert.deepEqual(running, [], '纯 coach（无 researchRun）仍不得进收件台')
})
