// sidebar-cross-panel.spec.ts — 跨客户端业务域协同回归（sidebar ↔ hub / status / start-and-chrome；自 research-sidebar.spec.ts 归位）。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useSyncExternalStore } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionProjectionSnapshot, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { loadRtl } from '../client-dom-helpers.ts'
import { zh, en } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchSidebarBrowser, type ResearchSidebarBrowserProps } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import type { JournalFrame } from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'
import {
  makePackTranslator,
  makeResearchHeaderPillProps,
  makeResearchHubPanelProps,
  makeSessionListState,
  makeSessionProjectionSnapshot,
  makeStartCardProps,
} from '../client-fixture-helpers.ts'
import {
  makeBrowserProps,
  makeSessionsState,
  makeSessionSummary,
  makeWorkspaceItem,
  makeWorkspacesSnapshot,
  NOW,
  selectorHookOf,
  tZh,
} from '../client/sidebar/sidebar-test-helpers.ts'

const rtl = await loadRtl()
afterEach(() => {
  rtl.cleanup()
})


// 负例留证 2026-12-05：BUG-614——选中工作区被移除或退化为单工作区后，shared selectedWorkspacePath 卡死已删路径，
// 导致 ResearchHubPanel 继续用幽灵路径过滤而无法恢复剩余工作区。
test('BUG-614 ResearchSidebarBrowser & ResearchHubPanel：工作区被删除或退化单工作区后共享 selectedWorkspacePath 复位且 Hub 恢复扫描', async () => {
  const { ResearchHubPanel } = await import('../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx')

  let selectedPath: string | null = '/ws/b'
  const pathListeners = new Set<() => void>()
  const selectedObs = {
    getSnapshot: (): string | null => selectedPath,
    subscribe: (fn: () => void): (() => void) => {
      pathListeners.add(fn)
      return () => { pathListeners.delete(fn) }
    },
    set: (next: string | null): void => {
      selectedPath = next
      for (const fn of pathListeners) fn()
    },
  }

  let wsSnap: WorkspaceSnapshot = makeWorkspacesSnapshot({
    items: [
      makeWorkspaceItem({ workspaceId: 'ws-a', title: 'WS-A', path: '/ws/a', sessionIds: [SessionId('s-a')] }),
      makeWorkspaceItem({ workspaceId: 'ws-b', title: 'WS-B', path: '/ws/b', sessionIds: [SessionId('s-b')] }),
    ],
  })
  const wsListeners = new Set<() => void>()
  const useWorkspaces: ResearchSidebarBrowserProps['useWorkspaces'] = (sel) => {
    const snap = useSyncExternalStore(
      (fn) => { wsListeners.add(fn); return () => { wsListeners.delete(fn) } },
      () => wsSnap,
    )
    return sel(snap)
  }
  const sessionsSnap = makeSessionsState([
    makeSessionSummary({
      id: SessionId('s-a'),
      title: 'A 研究',
      updatedAt: NOW - 1000,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'run-a', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 1000 } },
    }),
    makeSessionSummary({
      id: SessionId('s-b'),
      title: 'B 研究',
      updatedAt: NOW - 500,
      cwd: '/ws/b',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'run-b', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 500 } },
    }),
  ])
  const useSessions: ResearchSidebarBrowserProps['useSessions'] = selectorHookOf(sessionsSnap)

  type WsDirMap = Readonly<Record<string, Readonly<Record<string, string>> | undefined>>
  function makeWsSource(dirMap: WsDirMap): RunSource {
    return {
      async list(p) {
        if (p === '.' || p === '') {
          return { ok: true as const, value: Object.keys(dirMap).map(name => ({ name, type: 'directory' as const })) }
        }
        const node = dirMap[p]
        if (node === undefined) return { ok: false as const, reason: 'missing' as const }
        return { ok: true as const, value: Object.keys(node).map(name => ({ name, type: 'file' as const })) }
      },
      async read(p) {
        const [dir = '', file = ''] = p.split('/')
        const txt = dirMap[dir]?.[file]
        return txt === undefined
          ? { ok: false as const, reason: 'missing' as const }
          : { ok: true as const, value: { text: txt, lines: 1, eof: true } }
      },
      async version() {
        return { ok: false as const, reason: 'missing' as const }
      },
    }
  }
  const sourceA = makeWsSource({ drt_a: { 'question.md': '# Q-A' } })
  const sourceB = makeWsSource({ drt_b: { 'question.md': '# Q-B' } })

  try {
    rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useWorkspaces,
      useSessions,
      useSelectedWorkspacePath: sel => sel(useSyncExternalStore(selectedObs.subscribe, selectedObs.getSnapshot)),
      onSelectWorkspacePath: (next) => { selectedObs.set(next) },
    })))
    const hubView = rtl.render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions,
      useWorkspaces,
      runSource: sid => (sid === SessionId('s-b') ? sourceB : sourceA),
      openSession: () => {},
      openFinal: () => {},
      backToChat: () => {},
      startResearch: () => {},
      selectedWorkspacePath: selectedObs,
    })))

    // 当前选中 /ws/b 时，Hub 展示 drt_b
    await rtl.waitFor(() => {
      if (hubView.container.querySelector('[data-hub-run-slug="b"]') === null) throw new Error('wait hub drt_b')
    })

    // 删除 /ws/b，工作区列表收缩为单工作区 /ws/a
    await rtl.act(async () => {
      wsSnap = {
        ...wsSnap,
        items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'WS-A', path: '/ws/a', sessionIds: [SessionId('s-a')] })],
      }
      for (const fn of wsListeners) fn()
    })

    await rtl.waitFor(() => {
      assert.equal(selectedObs.getSnapshot(), null, 'BUG-614：被删工作区移出后共享 selectedWorkspacePath 必须复位为 null')
      if (hubView.container.querySelector('[data-hub-run-slug="a"]') === null) {
        throw new Error('BUG-614：Hub 必须立即恢复扫描剩余工作区 drt_a')
      }
    })
  } finally {
    rtl.cleanup()
  }
})


// 负例留证 2026-12-09：BUG-772 — 终稿不在盘时顶栏胶囊显「终稿缺失」、书架退回其他对话、首屏最近 Run 不提供打开终稿；读失败 unknown 保持现状。
test('BUG-772 终稿缺失三面一致：顶栏胶囊、书架与首屏最近 Run 条不给死链，在盘/unknown 负控保原样', async () => {
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
  const { StartCard } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx')
  const { createFinalAvailabilityStore } = await import('../../../packages/deep-research-pack/src/client/contract/final-availability-store.ts')

  const T = 1_800_000_000_000
  const mkRow = (p: Partial<SessionSummary> & { readonly id: SessionId }): SessionSummary => ({
    displayTitle: p.title ?? '', running: false, retainedBy: {}, blank: false, updatedAt: T, ...p,
  })
  const deliveredEvents = [
    { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_gone/question.md' } } },
    { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: 'drt_gone/final/readable-v1.md' }] } },
    { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
  ]
  const follow = async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: deliveredEvents }
  }

  try {
    // 1) 胶囊：缺失 → 警示 + 进状态页；在盘 → 绿点直开；unreadable → unknown 保原样
    for (const [mode, tree, fileFaults, dict, expectLabel, expectStatus] of [
      ['missing', { drt_gone: { 'question.md': '# Q\n', final: { 'v1.md': '# V1\n' } } }, undefined, zh, zh.pillFinalMissing, 1],
      ['present', { drt_gone: { 'question.md': '# Q\n', final: { 'readable-v1.md': '# R1\n', 'v1.md': '# V1\n' } } }, undefined, en, en.pillDelivered, 0],
      ['unknown', { drt_gone: { 'question.md': '# Q\n', final: { 'readable-v1.md': '# R1\n' } } }, { 'drt_gone/final/readable-v1.md': 'unreadable' as const }, zh, zh.pillDelivered, 0],
    ] as const) {
      const { source } = makeMaliciousRunSource({ tree, ...(fileFaults !== undefined ? { fileFaults } : {}) })
      const finalAvailability = createFinalAvailabilityStore({ runSource: () => source })
      let statusClicks = 0
      const finalClicks: unknown[] = []
      const v = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
        sessionId: SessionId('s1'), t: makePackTranslator(dict), follow,
        openStatus: () => { statusClicks += 1 }, openFinal: (...a: unknown[]) => { finalClicks.push(a) },
        runSource: () => source, finalAvailability,
      })))
      await rtl.waitFor(() => {
        if (!(v.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(expectLabel)) throw new Error(`wait ${mode}`)
      })
      rtl.fireEvent.click(v.container.querySelector('[data-testid="research-header-pill"]')!)
      assert.equal(statusClicks, expectStatus, mode)
      assert.equal(finalClicks.length, expectStatus === 1 ? 0 : 1, mode)
      v.unmount()
    }

    // 2) 书架：s-gone 退回其他对话带 missing/warning，s-ok 与 s-unknown 留书架
    const okSrc = makeMaliciousRunSource({ tree: { drt_ok: { final: { 'v1.md': '# OK\n' } } } }).source
    const goneSrc = makeMaliciousRunSource({ tree: { drt_gone: { 'final.md': '# W\n' } } }).source
    const brokenSrc = makeMaliciousRunSource({ tree: {}, dirFaults: { drt_unknown: 'unreadable' } }).source
    const byId: Record<string, RunSource> = { 's-ok': okSrc, 's-gone': goneSrc, 's-unknown': brokenSrc }
    const avail = createFinalAvailabilityStore({ runSource: sid => byId[sid] ?? brokenSrc })
    const proj = (slug: string, deliveredPath: string): SessionProjectionSnapshot => makeSessionProjectionSnapshot({
      values: { researchRun: { schemaVersion: 1, slug, phase: 'delivered', hitlKind: null, deliveredPath, updatedAt: T } },
    })
    const rows = [
      mkRow({ id: SessionId('s-ok'), title: '在盘报告', cwd: '/ws/a' }),
      mkRow({ id: SessionId('s-gone'), title: '缺失报告', cwd: '/ws/a' }),
      mkRow({ id: SessionId('s-unknown'), title: '未知报告', cwd: '/ws/a' }),
    ]
    const opened: string[] = []
    const finalized: unknown[] = []
    const sb = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: selectorHookOf(makeSessionListState({
        ids: rows.map(r => r.id),
        byId: { [SessionId('s-ok')]: rows[0]!, [SessionId('s-gone')]: rows[1]!, [SessionId('s-unknown')]: rows[2]! },
        projectionsBySession: {
          [SessionId('s-ok')]: proj('ok', 'drt_ok/final/v1.md'),
          [SessionId('s-gone')]: proj('gone', 'drt_gone/final/v1.md'),
          [SessionId('s-unknown')]: proj('unknown', 'drt_unknown/final/v1.md'),
        },
      })),
      finalAvailability: avail,
      openSession: (id: SessionId) => { opened.push(id) },
      openSessionFinal: (id: SessionId, p: string) => { finalized.push([id, p]) },
    })))
    await rtl.waitFor(() => {
      if (sb.container.querySelector('[data-sidebar-section="delivered"] [data-row-key="session:s-gone"]') !== null) throw new Error('wait gone exit')
    })
    assert.ok(sb.container.querySelector('[data-sidebar-section="delivered"] [data-row-key="session:s-ok"]') !== null)
    assert.ok(sb.container.querySelector('[data-sidebar-section="delivered"] [data-row-key="session:s-unknown"]') !== null)
    rtl.fireEvent.click(sb.container.querySelector('[data-row-key="overflow:other-chats"]')!)
    const goneRow = sb.container.querySelector('[data-row-key="session:s-gone"]')!
    assert.equal(goneRow.getAttribute('data-research-final'), 'missing')
    rtl.fireEvent.click(goneRow)
    assert.deepEqual(opened, ['s-gone'])
    rtl.fireEvent.click(sb.container.querySelector('[data-sidebar-section="delivered"] [data-row-key="session:s-ok"]')!)
    assert.deepEqual(finalized, [['s-ok', 'drt_ok/final/v1.md']])
    sb.unmount()

    // 3) 首屏最近 Run 条：缺失不给打开终稿，点击进会话
    const scOpened: string[] = []
    const scFinal: unknown[] = []
    const scRow = mkRow({
      id: SessionId('s-gone'), title: '缺失报告', cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'gone', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_gone/final/v1.md', updatedAt: T } },
    })
    const sc = rtl.render(createElement(StartCard, makeStartCardProps({
      sessionId: SessionId('s-home'), workspaceTitle: 'WS', workspacePath: '/ws/a',
      listDir: async () => [], hasUserMessage: async () => false, chooseWorkspace: async () => {},
      useSessions: selectorHookOf(makeSessionListState({
        ids: [SessionId('s-gone')], byId: { [SessionId('s-gone')]: scRow },
      })),
      openSession: (id: SessionId) => { scOpened.push(id) }, openSessionFinal: (id: SessionId, p: string) => { scFinal.push([id, p]) },
      finalAvailability: createFinalAvailabilityStore({ runSource: () => goneSrc }), t: makePackTranslator(zh),
    })))
    await rtl.waitFor(() => {
      if (sc.container.querySelector('[data-recent-slug="gone"]')?.getAttribute('data-recent-final') !== 'missing') throw new Error('wait start missing')
    })
    rtl.fireEvent.click(sc.container.querySelector('[data-recent-slug="gone"]')!)
    assert.deepEqual(scOpened, ['s-gone'])
    assert.equal(scFinal.length, 0)
    sc.unmount()
  } finally {
    rtl.cleanup()
  }
})
