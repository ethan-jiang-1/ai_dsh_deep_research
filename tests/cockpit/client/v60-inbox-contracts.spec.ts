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

const stubAs = <T>(value: Partial<T>): T => value as T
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

async function renderInbox(sessions: ReturnType<typeof sessionsOf>, runTree: TreeDir, store: Map<string, string>) {
  const { ResearchInboxCard } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/ResearchInboxCard.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const { createElement } = await import('react')
  const run = makeMaliciousRunSource({ tree: runTree })
  const opened: Array<readonly [string, string]> = []
  const view = rtl.render(createElement(ResearchInboxCard, stubAs<Parameters<typeof ResearchInboxCard>[0]>({
    t: tZh,
    useSessions: sel => sel(asSessionListState(sessions)),
    runSource: () => run.source,
    openSession: (sid) => { opened.push([String(sid), 'session']) },
    openSessionFinal: (sid, path) => { opened.push([String(sid), path]) },
    storage: stubAs<Storage>({
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => { store.set(k, v) },
    }),
  })))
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
