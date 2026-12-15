// research-bugs-772.spec.ts — BUG-772：终稿文件已不在盘的交付仍亮「报告已就绪」并占「研究报告」书架。
//
// 症状（2026-12-09 现场）：会话的 bundle 被删/移走后，顶栏胶囊绿点「报告已就绪」、左栏书架
// 仍陈列该报告，点开终稿页签却是「读不到终稿文件」。根因 = 每个面各自把 DSH 的
// `deliverables/presented`（历史声明）当成「现在还能打开」的承诺，谁都没问宿主文件面。
//
// 本守卫钉住的判据：
//   ① 胶囊：交付记录在、记录的那份终稿已不在盘 → 「终稿缺失」+ 警示点，点击进状态页（不是坏页签）；
//   ② 书架：同一行退出「研究报告」落「其他对话」并带警示标，点击进会话（不直开终稿页签）；
//   ③ 负控：终稿在场 → 仍是「报告已就绪」+ 书架直达终稿；读面失败 → unknown 保持现状（不误报缺失）。
//
// 负例留证 2026-12-09：BUG-772 —— 把 `final-availability-store` 的探测结果恒定为 `available`
// （等价于回到「有 present 就亮绿」的旧实现）→ ① ② ③ 三例红（胶囊仍绿、行仍占书架、最近 Run 仍给「打开终稿」）；还原 → 全绿。
// 负例留证 2026-12-09：BUG-772 —— 把 stat 故障从 `unreadable` 改判成 `missing` → unknown 负控例红
// （读失败被说成文件没了 = 另一头撒谎）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionProjectionSnapshot, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { StartCardProps } from '../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import { loadRtl, makeMaliciousRunSource, makeTranslator, type TreeDir } from '../client-dom-helpers.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { createFinalAvailabilityStore } from '../../../packages/deep-research-pack/src/client/contract/final-availability-store.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import type { ResearchHeaderPillProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx'
import type {
  ResearchSidebarBrowserInjected,
  ResearchSidebarBrowserProps,
} from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx'

const stubAs = <T>(value: Partial<T>): T => value as T
const tZh = makeTranslator(zh) as ResearchHeaderPillProps['t']
const tEn = makeTranslator(en) as ResearchHeaderPillProps['t']

const T = 1_800_000_000_000

function makeFollow(events: readonly unknown[]): ResearchHeaderPillProps['follow'] {
  return stubAs<ResearchHeaderPillProps['follow']>(async function* () {
    yield { kind: 'history', events }
  })
}

const deliveredEvents = [
  { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
  { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_gone/question.md' } } },
  { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: 'drt_gone/final/readable-v1.md' }] } },
  { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
]

const DELIVERED_PATH = 'drt_gone/final/readable-v1.md'

async function renderPill(input: {
  readonly events?: readonly unknown[]
  readonly tree?: TreeDir
  readonly fileFaults?: Record<string, 'missing' | 'unreadable'>
  readonly t?: ResearchHeaderPillProps['t']
}) {
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
  const rtl = await loadRtl()
  const { source } = makeMaliciousRunSource({
    tree: input.tree ?? { drt_gone: { 'question.md': '# Q\n', final: { 'v1.md': '# V1\n' } } },
    ...(input.fileFaults !== undefined ? { fileFaults: input.fileFaults } : {}),
  })
  const finalAvailability = createFinalAvailabilityStore({ runSource: () => source })
  const counters = { openFinal: [] as (readonly unknown[])[], openStatus: 0 }
  const view = rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
    sessionId: SessionId('s1'),
    t: input.t ?? tZh,
    follow: makeFollow(input.events ?? deliveredEvents),
    openStatus: () => { counters.openStatus += 1 },
    openFinal: (...args: unknown[]) => { counters.openFinal.push(args) },
    runSource: () => source,
    finalAvailability,
  })))
  return { view, counters, rtl, source, finalAvailability }
}

function pillButton(container: HTMLElement): HTMLElement {
  const btn = container.querySelector('[data-testid="research-header-pill"]')
  if (btn === null) throw new Error('research-header-pill 未渲染')
  return btn as HTMLElement
}

test('BUG-772 胶囊：终稿文件已不在盘 → 「终稿缺失」+ 警示点，点击进状态页而非坏页签', async () => {
  const { view, counters, rtl } = await renderPill({})
  const { container } = view
  try {
    await rtl.waitFor(() => {
      if (!(pillButton(container).textContent ?? '').includes(zh.pillFinalMissing)) throw new Error('wait missing pill')
    })
    assert.doesNotMatch(container.textContent ?? '', new RegExp(zh.pillDelivered), '终稿不在盘不得再亮「报告已就绪」')
    const button = pillButton(container)
    assert.equal(button.querySelector('[data-state="warning"]') !== null, true, '终稿缺失必须是警示点，不是绿点')
    rtl.fireEvent.click(button)
    assert.equal(counters.openStatus, 1, '终稿缺失点击胶囊必须进状态页')
    assert.equal(counters.openFinal.length, 0, '终稿缺失不得把打不开的终稿页签递给用户')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-772 负控：终稿在场 → 仍「报告已就绪」，点击直达终稿（英文档）', async () => {
  const { view, counters, rtl } = await renderPill({
    tree: { drt_gone: { 'question.md': '# Q\n', final: { 'readable-v1.md': '# R1\n', 'v1.md': '# V1\n' } } },
    t: tEn,
  })
  const { container } = view
  try {
    await rtl.waitFor(() => {
      if (!(pillButton(container).textContent ?? '').includes(en.pillDelivered)) throw new Error('wait delivered pill')
    })
    assert.doesNotMatch(container.textContent ?? '', new RegExp(en.pillFinalMissing), '终稿在场不得报缺失')
    rtl.fireEvent.click(pillButton(container))
    assert.equal(counters.openFinal.length, 1, '在盘的报告点击胶囊必须打开终稿')
    assert.deepEqual(counters.openFinal[0], ['s1', DELIVERED_PATH, SessionId('s1')])
  } finally {
    rtl.cleanup()
  }
})

test('BUG-772 负控：读面失败（unknown）保持现状——不报缺失、也不新增假绿（判据仍是交付记录）', async () => {
  const { view, counters, rtl } = await renderPill({
    tree: { drt_gone: { 'question.md': '# Q\n', final: { 'readable-v1.md': '# R1\n' } } },
    fileFaults: { [DELIVERED_PATH]: 'unreadable' },
  })
  const { container } = view
  try {
    await rtl.waitFor(() => {
      if (!(pillButton(container).textContent ?? '').includes(zh.pillDelivered)) throw new Error('wait delivered pill')
    })
    assert.doesNotMatch(container.textContent ?? '', new RegExp(zh.pillFinalMissing), '读失败不是缺失，不得误报')
    rtl.fireEvent.click(pillButton(container))
    assert.equal(counters.openFinal.length, 1, 'unknown 不得改变既有交互（保持现状）')
  } finally {
    rtl.cleanup()
  }
})

const NOW = T

function sessionSummary(partial: Partial<SessionSummary> & { readonly id: SessionId }): SessionSummary {
  return {
    displayTitle: partial.title ?? '',
    running: false,
    retainedBy: {},
    blank: false,
    updatedAt: NOW,
    ...partial,
  }
}

function projectionOf(slug: string, deliveredPath: string): SessionProjectionSnapshot {
  return stubAs<SessionProjectionSnapshot>({
    values: { researchRun: { schemaVersion: 1, slug, phase: 'delivered', hitlKind: null, deliveredPath, updatedAt: NOW } },
  })
}

const selectorHookOf = <V>(value: V): SnapshotSelectorHook<V> => <S>(sel: (s: V) => S): S => sel(value)

const sessionRows: readonly SessionSummary[] = [
  sessionSummary({ id: SessionId('s-ok'), title: '在盘的报告', cwd: '/ws/a' }),
  sessionSummary({ id: SessionId('s-gone'), title: '终稿被删的报告', cwd: '/ws/a' }),
  sessionSummary({ id: SessionId('s-unknown'), title: '读面故障的报告', cwd: '/ws/a' }),
]
const sessionRowsById: Record<string, SessionSummary> = {}
for (const row of sessionRows) sessionRowsById[row.id] = row
const projectionsBySession: Record<string, SessionProjectionSnapshot> = {
  's-ok': projectionOf('ok', 'drt_ok/final/v1.md'),
  's-gone': projectionOf('gone', 'drt_gone/final/v1.md'),
  's-unknown': projectionOf('unknown', 'drt_unknown/final/v1.md'),
}
const sessionsState: SessionListState = stubAs<SessionListState>({
  phase: 'ready',
  ids: sessionRows.map(row => row.id),
  byId: sessionRowsById,
  projectionsBySession,
})

const startCardRow = sessionSummary({
  id: SessionId('s-gone'),
  title: '终稿被删的报告',
  cwd: '/ws/a',
  projectionValues: { researchRun: { schemaVersion: 1, slug: 'gone', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_gone/final/v1.md', updatedAt: NOW } },
})
const startCardRowsById: Record<string, SessionSummary> = { 's-gone': startCardRow }
const startCardSessions: SessionListState = stubAs<SessionListState>({
  phase: 'ready',
  ids: [SessionId('s-gone')],
  byId: startCardRowsById,
  projectionsBySession: {},
})

const workspacesState = stubAs<WorkspaceSnapshot>({
  archivedSessionIds: [],
  pinnedSessionIds: [],
  state: 'idle',
  phase: 'ready',
  error: null,
  items: [],
})

function makeBrowserProps(overrides: Partial<ResearchSidebarBrowserProps> = {}): ResearchSidebarBrowserProps {
  const ok = makeMaliciousRunSource({ tree: { drt_ok: { final: { 'v1.md': '# OK\n' } } } })
  const gone = makeMaliciousRunSource({ tree: { drt_gone: { 'final.md': '# 工作稿\n' } } })
  const broken = makeMaliciousRunSource({ tree: {}, dirFaults: { drt_unknown: 'unreadable' } })
  const byId: Record<string, RunSource> = {
    's-ok': ok.source,
    's-gone': gone.source,
    's-unknown': broken.source,
  }
  const finalAvailability = createFinalAvailabilityStore({
    runSource: sessionId => byId[sessionId] ?? broken.source,
  })
  return stubAs<ResearchSidebarBrowserProps>({
    wide: true,
    expandSidebar: () => {},
    useSessions: selectorHookOf(sessionsState),
    useWorkspaces: selectorHookOf(workspacesState),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
    openSession: () => {},
    openSessionFinal: () => {},
    backToChat: () => {},
    pinSession: async () => {},
    unpinSession: async () => {},
    archiveSession: async () => {},
    renameSession: async () => {},
    promoteSession: async () => {},
    chooseWorkspace: async () => {},
    finalAvailability,
    t: tZh,
    ...overrides,
  })
}

function rowIn(container: HTMLElement, section: string, id: string): Element | null {
  return container.querySelector(`[data-sidebar-section="${section}"] [data-row-key="session:${id}"]`)
}

test('BUG-772 书架：终稿缺失的行退出「研究报告」，落「其他对话」带警示标，点击进会话', async () => {
  const rtl = await loadRtl()
  const { ResearchSidebarBrowser } = await import('../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx')
  const opened: string[] = []
  const finalized: (readonly unknown[])[] = []
  const props = makeBrowserProps(stubAs<Partial<ResearchSidebarBrowserInjected>>({
    openSession: (id: SessionId) => { opened.push(id) },
    openSessionFinal: (id: SessionId, path: string) => { finalized.push([id, path]) },
  }))
  const view = rtl.render(createElement(ResearchSidebarBrowser, props))
  const { container } = view
  try {
    await rtl.waitFor(() => {
      if (rowIn(container, 'delivered', 's-gone') !== null) throw new Error('终稿缺失的行仍在报告书架')
    })
    assert.ok(rowIn(container, 'delivered', 's-ok') !== null, '在盘的报告必须留在书架（负控）')
    // 读面故障 = unknown：保持现状，仍按交付记录陈列（不误报缺失）
    assert.ok(rowIn(container, 'delivered', 's-unknown') !== null, 'unknown 不得从书架摘下（负控）')

    const toggle = container.querySelector('[data-row-key="overflow:other-chats"]')
    assert.ok(toggle !== null, '其他对话抽屉必须存在')
    rtl.fireEvent.click(toggle)
    const goneRow = container.querySelector('[data-row-key="session:s-gone"]')
    assert.ok(goneRow !== null, '终稿缺失的行必须落进「其他对话」')
    assert.equal(goneRow.getAttribute('data-research-final'), 'missing', '必须带缺失标')
    assert.ok(
      container.querySelector('[data-research-final="missing"] [data-state="warning"]') !== null,
      '缺失行必须是警示点，不是普通对话图标',
    )
    rtl.fireEvent.click(goneRow)
    assert.deepEqual(opened, ['s-gone'], '点击缺失行必须进会话')
    assert.equal(finalized.length, 0, '缺失行不得直开打不开的终稿页签')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-772 负控：在盘报告留在书架且点击直达终稿（不误伤正常交付）', async () => {
  const rtl = await loadRtl()
  const { ResearchSidebarBrowser } = await import('../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx')
  const finalized: (readonly unknown[])[] = []
  const props = makeBrowserProps(stubAs<Partial<ResearchSidebarBrowserInjected>>({
    openSessionFinal: (id: SessionId, path: string) => { finalized.push([id, path]) },
  }))
  const view = rtl.render(createElement(ResearchSidebarBrowser, props))
  const { container } = view
  try {
    await rtl.waitFor(() => {
      if (rowIn(container, 'delivered', 's-ok') === null) throw new Error('wait delivered shelf')
    })
    rtl.fireEvent.click(rowIn(container, 'delivered', 's-ok') ?? container)
    assert.deepEqual(finalized, [['s-ok', 'drt_ok/final/v1.md']], '在盘报告点击书架必须直达终稿')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-772 首屏最近 Run 条：终稿缺失的行不提供「打开终稿」，点击进会话', async () => {
  const rtl = await loadRtl()
  const { StartCard } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx')
  const source = makeMaliciousRunSource({ tree: { drt_gone: { 'final.md': '# 工作稿\n' } } })
  const finalAvailability = createFinalAvailabilityStore({ runSource: () => source.source })
  const opened: string[] = []
  const finalized: (readonly unknown[])[] = []
  const props = stubAs<StartCardProps>({
    sessionId: SessionId('s-home'),
    workspaceTitle: 'WS',
    workspacePath: '/ws/a',
    listDir: async () => [],
    hasUserMessage: async () => false,
    chooseWorkspace: async () => {},
    useSessions: selector => selector(startCardSessions),
    openSession: (id: SessionId) => { opened.push(id) },
    openSessionFinal: (id: SessionId, path: string) => { finalized.push([id, path]) },
    finalAvailability,
    t: tZh,
  })
  const view = rtl.render(createElement(StartCard, props))
  const { container } = view
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-recent-slug="gone"]') === null) throw new Error('wait recent run chip')
    })
    const chip = container.querySelector('[data-recent-slug="gone"]') as HTMLElement
    await rtl.waitFor(() => {
      if (chip.getAttribute('data-recent-final') !== 'missing') throw new Error('wait missing mark')
    })
    assert.match(chip.textContent ?? '', new RegExp(zh.startRecentFinalMissing), '终稿缺失必须显式说明')
    rtl.fireEvent.click(chip)
    assert.deepEqual(opened, ['s-gone'], '终稿缺失的最近 Run 点击必须进会话')
    assert.equal(finalized.length, 0, '终稿缺失不得提供「打开终稿」')
  } finally {
    rtl.cleanup()
  }
})
