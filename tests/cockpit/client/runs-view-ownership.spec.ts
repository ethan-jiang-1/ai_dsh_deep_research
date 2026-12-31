// runs-view-ownership.spec.ts — 左栏底部「研究档案」抽屉（方案 A）与纯折算 partitionSidebarArchives 归属联动回归：
// 覆盖 4 条补位铁律、空/干净工作区边缘态、搜索全量自动展开、进会话/切所属会话开终稿、孤儿续跑、损坏回执本地化、
// reopenedAt 重跑态与 ResearchHeaderPill 回执路径回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { loadRtl } from '../client-dom-helpers.ts'
import { interpolate } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { partitionSidebarArchives, type RunCatalogEntry } from '../../../packages/deep-research-pack/src/lib/workspace/runs-catalog.ts'
import type { Follow } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchSidebarBrowser, SidebarArchiveSection } from '../../../packages/deep-research-pack/src/client/sidebar/index.ts'
import {
  makeResearchHeaderPillProps,
  makeResearchSidebarBrowserProps,
  makeSelectorHook,
  makeSessionListState,
  makeSessionSummary,
  makeWorkspaceId,
  makeWorkspaceSnapshot,
  makeWorkspaceView,
} from '../client-fixture-helpers.ts'

const zhDict: Readonly<Record<string, string>> = zh
const t: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String(zhDict[key]), params)

type RunTree = string | { readonly [name: string]: RunTree }

function makeRunSource(tree: RunTree): RunSource {
  const walk = (path: string): RunTree | undefined => {
    const parts = path === '.' || path === '' ? [] : path.replace(/^\/+|\/+$/g, '').split('/')
    let node: RunTree | undefined = tree
    for (const part of parts) {
      if (typeof node !== 'object' || node === null || !(part in node)) return undefined
      node = node[part]
    }
    return node
  }
  return {
    root: '/ws/research',
    async list(path: string) {
      const node = walk(path)
      if (node === undefined || typeof node === 'string') return { ok: false as const, reason: 'missing' as const }
      return {
        ok: true as const,
        value: Object.entries(node).map(([name, val]) => ({
          name,
          type: typeof val === 'string' ? ('file' as const) : ('directory' as const),
        })),
      }
    },
    async read(path: string) {
      const node = walk(path)
      if (typeof node !== 'string') return { ok: false as const, reason: 'missing' as const }
      return { ok: true as const, value: { text: node, lines: node.split('\n').length, eof: true } }
    },
    async version() { return { ok: false as const, reason: 'missing' as const } },
  }
}

function makeCatalogEntry(overrides: Partial<RunCatalogEntry> & { readonly slug: string }): RunCatalogEntry {
  const location = overrides.location ?? 'active'
  const dirName = overrides.dirName ?? `drt_${overrides.slug}`
  const rootPath = overrides.rootPath ?? (location === 'active' ? dirName : `${location === 'archive' ? 'archive' : '_abandoned'}/${dirName}`)
  return {
    slug: overrides.slug,
    dirName,
    rootPath,
    location,
    title: overrides.title ?? overrides.slug,
    status: overrides.status ?? 'delivered',
    delivered: overrides.delivered ?? true,
    hasFinalMd: overrides.hasFinalMd ?? true,
    latestFinalVersion: overrides.latestFinalVersion ?? 1,
    latestReaderVersion: overrides.latestReaderVersion ?? 1,
    evidenceCount: overrides.evidenceCount ?? 5,
    reviewVerdict: overrides.reviewVerdict ?? 'pass',
    ...(overrides.error !== undefined ? { error: overrides.error } : {}),
  }
}

test('方案 A partitionSidebarArchives：4 条补位铁律 + 紧急度稳定排序 + 搜索全量过滤', () => {
  const runs = [
    makeCatalogEntry({ slug: 'healthy-covered', status: 'delivered' }),
    makeCatalogEntry({ slug: 'broken-covered', status: 'unreadable', error: 'delivered.json invalid' }),
    makeCatalogEntry({ slug: 'orphan-active', status: 'in_progress', delivered: false }),
    makeCatalogEntry({ slug: 'archived-item', location: 'archive', status: 'archived' }),
    makeCatalogEntry({ slug: 'abandoned-item', location: 'abandoned', status: 'abandoned', delivered: false }),
    makeCatalogEntry({ slug: 'hidden-owner', status: 'delivered' }),
  ]
  const matches = {
    drt_healthy_covered: undefined,
    'drt_healthy-covered': { kind: 'owned', sessionId: 's-visible' },
    'drt_broken-covered': { kind: 'owned', sessionId: 's-visible' },
    'drt_orphan-active': { kind: 'orphan' },
    'archive/drt_archived-item': { kind: 'orphan' },
    '_abandoned/drt_abandoned-item': { kind: 'orphan' },
    'drt_hidden-owner': { kind: 'owned', sessionId: 's-in-other' },
  }
  const res = partitionSidebarArchives(runs, {
    sessionMatches: matches,
    coveredSessionIds: new Set(['s-visible']),
  })
  assert.equal(res.all.length, 6)
  // 补位铁律：健康且已被上方 s-visible 覆盖的 healthy-covered 排除；异常/孤儿/归档/停放/未覆盖全部进入 delta
  assert.deepEqual(
    res.delta.map(item => item.run.slug),
    ['broken-covered', 'orphan-active', 'hidden-owner', 'archived-item', 'abandoned-item'],
    '补位列表必须按紧急度排序并排除上方已覆盖的健康档案',
  )

  const searched = partitionSidebarArchives(runs, {
    sessionMatches: matches,
    coveredSessionIds: new Set(['s-visible']),
    query: 'healthy',
  })
  assert.deepEqual(searched.all.map(i => i.run.slug), ['healthy-covered'])
})

test('方案 A 左栏研究档案：补位默认露头异常与归档，切「全部」后进会话/切所属会话开终稿，归档不被活投影覆写', async () => {
  const rtl = await loadRtl()
  const trace: unknown[][] = []
  const byId: Record<string, SessionSummary> = {
    's-current': makeSessionSummary({ id: SessionId('s-current'), cwd: '/ws/research', updatedAt: 500 }),
    's-active-owner': makeSessionSummary({
      id: SessionId('s-active-owner'),
      cwd: '/ws/research',
      updatedAt: 400,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'active-topic', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 400 },
      },
    }),
    's-hitl-owner': makeSessionSummary({
      id: SessionId('s-hitl-owner'),
      cwd: '/ws/research',
      updatedAt: 350,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'hitl-topic', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 350 },
      },
    }),
    's-done-owner': makeSessionSummary({
      id: SessionId('s-done-owner'),
      cwd: '/ws/research',
      updatedAt: 300,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'done-topic', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_done-topic/final/readable-v1.md', updatedAt: 300 },
      },
    }),
    's-arch-live': makeSessionSummary({
      id: SessionId('s-arch-live'),
      cwd: '/ws/research',
      updatedAt: 250,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'orphan-topic', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 250 },
      },
    }),
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s-current'), SessionId('s-active-owner'), SessionId('s-hitl-owner'), SessionId('s-done-owner'), SessionId('s-arch-live')],
    byId,
  })
  const source = makeRunSource({
    'drt_active-topic': { 'question.md': '# Q\n正在推进的课题\n' },
    'drt_hitl-topic': { 'question.md': '# Q\n等待立项拍板的课题\n' },
    'drt_done-topic': {
      'question.md': '# Q\n已交付的课题\n',
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_done-topic', acceptedAt: '2026-11-28T00:00:00Z', gate: { status: 'PASS' }, present: { path: 'drt_done-topic/final/readable-v1.md', version: 1 } }),
      final: { 'v1.md': '# V1', 'readable-v1.md': '# R1' },
    },
    'drt_corrupt-topic': {
      'question.md': '# Q\n回执损坏的课题\n',
      'delivered.json': '{broken',
      final: { 'v1.md': '# V1' },
    },
    archive: {
      'drt_orphan-topic': {
        'question.md': '# Q\n磁盘孤立归档\n',
        final: { 'v1.md': '# Orphan V1' },
      },
    },
  })

  try {
    const { container } = rtl.render(createElement(ResearchSidebarBrowser, makeResearchSidebarBrowserProps({
      t,
      useSessions: selector => selector(sessionsState),
      runSource: () => source,
      openSession: (sid) => { trace.push(['openSession', sid]) },
      openStatus: (sid) => { trace.push(['openStatus', sid]) },
      openSessionFinal: (sid, p) => { trace.push(['openSessionFinal', sid, p]) },
      backToChat: () => { trace.push(['backToChat']); return true },
      readStoredSessionId: () => 's-current',
    })))

    // 默认补位模式：只露出异常与归档，不重复列上方健康活研究
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="corrupt-topic"]') === null) throw new Error('wait corrupt delta row')
    }, { timeout: 5000 })
    assert.ok(container.querySelector('[data-hub-run-slug="orphan-topic"]') !== null, 'archive/ 归档必须在补位中显露')
    assert.equal(container.querySelector('[data-hub-run-slug="done-topic"]'), null, '已被上方研究报告覆盖的健康档案默认不在补位重复出现')
    // UI-08：损坏回执本地化不泄裸英文
    const corruptTitle = container.querySelector('[data-hub-run-slug="corrupt-topic"] [title]')?.getAttribute('title') ?? ''
    assert.doesNotMatch(corruptTitle, /delivered\.json invalid/)
    assert.match(corruptTitle, /交付回执格式不兼容或已损坏/)

    // BUG-661：archive/ 归档不被同 slug 活投影覆写为 hitl_pending
    const archRow = container.querySelector('[data-hub-run-slug="orphan-topic"]')!
    assert.equal(archRow.getAttribute('data-hub-run-phase'), 'archived')
    rtl.fireEvent.click(archRow)
    assert.deepEqual(trace.splice(0), [
      ['openSessionFinal', 's-arch-live', 'archive/drt_orphan-topic/final/v1.md'],
    ])

    // 切换「全部」模式后，全部 5 条目录均出现
    rtl.fireEvent.click(container.querySelector('[data-testid="sidebar-archives-mode-all"]')!)
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="active-topic"]') === null) throw new Error('wait all mode rows')
    })

    const activeRow = container.querySelector('[data-hub-run-slug="active-topic"]')!
    assert.equal(activeRow.getAttribute('data-hub-run-ownership'), 'owned')
    rtl.fireEvent.click(activeRow)
    assert.deepEqual(trace.splice(0), [
      ['backToChat'],
      ['openSession', 's-active-owner'],
      ['openStatus', 's-active-owner'],
    ])

    const hitlRow = container.querySelector('[data-hub-run-slug="hitl-topic"]')!
    assert.equal(hitlRow.getAttribute('data-hub-run-phase'), 'hitl_pending')
    assert.match(hitlRow.textContent ?? '', new RegExp(zh.sidebarArchiveBadgeWait))

    const doneRow = container.querySelector('[data-hub-run-slug="done-topic"]')!
    assert.equal(doneRow.getAttribute('data-hub-run-ownership'), 'owned')
    rtl.fireEvent.click(doneRow)
    assert.deepEqual(trace.splice(0), [
      ['openSessionFinal', 's-done-owner', 'drt_done-topic/final/readable-v1.md'],
    ], '打开已交付终稿必须直接交由归属会话 s-done-owner，不串台')
  } finally {
    rtl.cleanup()
  }
})

test('方案 A 左栏研究档案：损坏回执的菜单有「修回执」并回传对应档案', async () => {
  const rtl = await loadRtl()
  const entry = {
    run: {
      ...makeCatalogEntry({
        slug: 'corrupt',
        status: 'unreadable',
        error: 'delivered.json invalid',
        delivered: false,
        latestReaderVersion: null,
      }),
      anchorSessionId: SessionId('s-corrupt'),
    },
    match: undefined,
    isDelta: true,
    isOrphan: true,
  }
  const repaired: unknown[] = []
  rtl.render(createElement(SidebarArchiveSection, {
    partitioned: { all: [entry], delta: [entry] },
    mode: 'delta',
    expanded: true,
    isSearching: false,
    loading: false,
    dirErrors: [],
    unscannedWorkspaces: [],
    openMenuKey: '\u0000drt_corrupt',
    hoverDisabled: true,
    t,
    onToggleExpanded: () => {},
    onModeChange: () => {},
    onRefresh: () => {},
    onMenuOpenChange: () => {},
    onEnterSession: () => {},
    onOpenFinal: () => {},
    onResumeOrphan: () => {},
    onCopyPath: () => {},
    onRepairReceipt: (item) => { repaired.push(item) },
  }))
  const repairItem = [...document.querySelectorAll('[role="menuitem"]')]
    .find(el => el.textContent?.includes('修回执'))
  assert.ok(repairItem !== undefined, '损坏回执的档案菜单里必须有「修回执」')
  rtl.fireEvent.click(repairItem)
  assert.equal(repaired.length, 1)
  assert.equal(repaired[0], entry)
  rtl.cleanup()
})

// 负例留证 2026-12-03：BUG-482 & BUG-1054 & V7 M10——HITL2 / reopenedAt / 孤儿续跑与 ResearchHeaderPill 优先读 delivered.json 真路径。
test('BUG-482 / BUG-1054 / V7 M10：左栏研究档案 HITL2/重跑/孤儿续跑正确路由，且 ResearchHeaderPill 读真路径', async () => {
  const rtl = await loadRtl()
  const trace: unknown[][] = []
  const resumed: string[] = []
  const byId: Record<string, SessionSummary> = {
    's-hitl2': makeSessionSummary({
      id: SessionId('s-hitl2'),
      cwd: '/ws/research',
      updatedAt: 500,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'hitl2-topic', phase: 'hitl_pending', hitlKind: 'hitl2', deliveredPath: null, updatedAt: 500 },
      },
    }),
    's-reopen': makeSessionSummary({
      id: SessionId('s-reopen'),
      cwd: '/ws/research',
      updatedAt: 450,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'reopen-topic', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_reopen-topic/final/v1.md', reopenedAt: 460, updatedAt: 460 },
      },
    }),
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s-hitl2'), SessionId('s-reopen')],
    byId,
  })
  const source = makeRunSource({
    'drt_hitl2-topic': {
      'question.md': '# Q\n等待终稿审阅的课题\n',
      'review.md': '# Review\nreadiness: PASS\n',
      review: {
        'readiness.json': JSON.stringify({
          version: 2,
          readiness: 'PASS',
          conditional: false,
          round: 1,
          at: '2026-11-28T00:00:00Z',
          counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
        }),
      },
      'final.md': '# Working Draft\n',
    },
    'drt_reopen-topic': {
      'question.md': '# Q\n已重开补查的课题\n',
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_reopen-topic', acceptedAt: '2026-11-28T00:00:00Z', gate: { status: 'PASS' }, present: { path: 'drt_reopen-topic/final/v1.md', version: 1 } }),
      final: { 'v1.md': '# V1' },
    },
    'drt_orphan-wip': {
      'question.md': '# Q\n半截活跃孤儿课题\n',
    },
  })

  try {
    const { container } = rtl.render(createElement(ResearchSidebarBrowser, makeResearchSidebarBrowserProps({
      t,
      useSessions: selector => selector(sessionsState),
      runSource: () => source,
      openSession: (sid) => { trace.push(['openSession', sid]) },
      openStatus: (sid) => { trace.push(['openStatus', sid]) },
      openSessionFinal: (sid, p) => { trace.push(['openSessionFinal', sid, p]) },
      onResumeOrphan: (run) => { resumed.push(`${run.rootPath}|${run.title}`) },
      backToChat: () => { trace.push(['backToChat']); return true },
      readStoredSessionId: () => 's-hitl2',
    })))

    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="orphan-wip"]') === null) throw new Error('wait orphan wip')
    }, { timeout: 5000 })

    // 点击半截孤儿直接触发 onResumeOrphan（D18 预填续跑，不直接发送）
    rtl.fireEvent.click(container.querySelector('[data-hub-run-slug="orphan-wip"]')!)
    assert.deepEqual(resumed, ['drt_orphan-wip|半截活跃孤儿课题'])

    // 切全部模式，验证 HITL2 与 reopenedAt 重跑均直达会话状态而非误判为纯已交付
    rtl.fireEvent.click(container.querySelector('[data-testid="sidebar-archives-mode-all"]')!)
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="hitl2-topic"]') === null) throw new Error('wait hitl2')
    })
    const hitl2Row = container.querySelector('[data-hub-run-slug="hitl2-topic"]')!
    assert.equal(hitl2Row.getAttribute('data-hub-run-phase'), 'hitl_pending')
    rtl.fireEvent.click(hitl2Row)
    assert.deepEqual(trace.splice(0), [['backToChat'], ['openSession', 's-hitl2'], ['openStatus', 's-hitl2']])

    const reopenRow = container.querySelector('[data-hub-run-slug="reopen-topic"]')!
    assert.equal(reopenRow.getAttribute('data-hub-run-phase'), 'running', 'BUG-1054：reopenedAt !== null 必须视为重跑进行态')
    rtl.fireEvent.click(reopenRow)
    assert.deepEqual(trace.splice(0), [['backToChat'], ['openSession', 's-reopen'], ['openStatus', 's-reopen']])
  } finally {
    rtl.cleanup()
  }

  // 验证 ResearchHeaderPill 盘侧兜底优先读 delivered.json 的 present.path 而非硬编码 final.md
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/index.ts')
  const pillSource = makeRunSource({
    'drt_pill-run': {
      'delivered.json': JSON.stringify({
        version: 1,
        slug: 'drt_pill-run',
        acceptedAt: '2026-11-28T00:00:00Z',
        gate: { status: 'PASS' },
        present: { path: 'drt_pill-run/final/readable-v2.md', version: 2 },
      }),
      final: { 'v2.md': '# V2', 'readable-v2.md': '# R2' },
    },
  })
  const opened: Array<[SessionId, string]> = []
  const follow: Follow = async function* () {
    yield {
      kind: 'history' as const,
      events: [
        { type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_pill-run/question.md' }) } },
      ],
    }
  }
  try {
    const { container } = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
      sessionId: SessionId('s-pill'),
      follow,
      openStatus: () => {},
      openFinal: (sid, p) => { opened.push([sid, p]) },
      runSource: () => pillSource,
      t,
    })))
    await rtl.waitFor(() => {
      const btn = container.querySelector('[data-testid="research-header-pill"]')
      if (btn === null || !(btn.textContent ?? '').includes(zh.pillDelivered)) throw new Error('wait delivered pill')
    }, { timeout: 5000 })
    rtl.fireEvent.click(container.querySelector('[data-testid="research-header-pill"]')!)
    assert.deepEqual(opened, [['s-pill', 'drt_pill-run/final/readable-v2.md']])
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-582——delivered.json 损坏或 gate=FAIL 时 ResearchHeaderPill 不得伪报已交付。
test('BUG-582 ResearchHeaderPill：损坏或 gate=FAIL 的 delivered.json 不得回退 final.md 伪报已交付', async () => {
  const rtl = await loadRtl()
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/index.ts')
  for (const [label, receiptBody] of [
    ['corrupt-json', '{broken'],
    ['fail-gate', JSON.stringify({ version: 1, slug: 'drt_bad-pill', acceptedAt: '2026-12-04T00:00:00Z', gate: { status: 'FAIL' }, present: { path: 'drt_bad-pill/final/v1.md', version: 1 } })],
  ] as const) {
    const badSource = makeRunSource({ 'drt_bad-pill': { 'delivered.json': receiptBody, 'final.md': '# draft' } })
    const badFollow: Follow = async function* () {
      yield {
        kind: 'history' as const,
        events: [{ type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ file_path: 'drt_bad-pill/question.md' }) } }],
      }
    }
    try {
      const { container } = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
        sessionId: SessionId(`s-bad-${label}`),
        follow: badFollow,
        openStatus: () => {},
        openFinal: () => {},
        runSource: () => badSource,
        t,
      })))
      await new Promise(r => setTimeout(r, 40))
      const text = container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? ''
      assert.doesNotMatch(text, new RegExp(zh.pillDelivered), `BUG-582：${label} 回执不得伪报「${zh.pillDelivered}」`)
    } finally {
      rtl.cleanup()
    }
  }
})

// 负例留证 2026-12-05：BUG-615——多工作区下点击 /ws/a 的 orphan 归档终稿必须使用 s-a 锚点会话打开，不与 s-b 串台。
test('BUG-615 左栏研究档案：跨工作区 orphan 终稿绑定其所在工作区锚点会话 s-a', async () => {
  const rtl = await loadRtl()
  const openedFinals: Array<[SessionId, string]> = []
  const byId: Record<string, SessionSummary> = {
    's-b': makeSessionSummary({ id: SessionId('s-b'), cwd: '/ws/b', retainedBy: { mainView: 1 } }),
    's-a': makeSessionSummary({ id: SessionId('s-a'), cwd: '/ws/a', retainedBy: { mainView: 0 } }),
  }
  const sessionsState = makeSessionListState({ ids: [SessionId('s-b'), SessionId('s-a')], byId })
  const wsSnap = makeWorkspaceSnapshot({
    items: [
      makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-a'), title: 'WS-A', path: '/ws/a', sessionIds: [SessionId('s-a')] }),
      makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-b'), title: 'WS-B', path: '/ws/b', sessionIds: [SessionId('s-b')] }),
    ],
  })
  const sourceA = makeRunSource({
    archive: {
      'drt_ws-a-orphan': { 'question.md': '# Q\n跨工作区孤立归档\n', final: { 'v1.md': '# A V1' } },
    },
  })
  const sourceB = makeRunSource({})

  try {
    const { container } = rtl.render(createElement(ResearchSidebarBrowser, makeResearchSidebarBrowserProps({
      t,
      useSessions: selector => selector(sessionsState),
      useWorkspaces: makeSelectorHook(wsSnap),
      useSelectedWorkspacePath: sel => sel('/ws/a'),
      runSource: sid => (sid === SessionId('s-a') ? sourceA : sourceB),
      openSessionFinal: (sid, p) => { openedFinals.push([sid, p]) },
    })))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="ws-a-orphan"]') === null) throw new Error('wait ws-a-orphan')
    }, { timeout: 5000 })
    rtl.fireEvent.click(container.querySelector('[data-hub-run-slug="ws-a-orphan"]')!)
    assert.deepEqual(openedFinals, [[SessionId('s-a'), 'archive/drt_ws-a-orphan/final/v1.md']])
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-03/12-30：BUG-461 / BUG-516 / UI-08 / UI-31——
//   1) 已归档会话不参与档案归属，磁盘归档必须诚实标为 data-hub-run-ownership="orphan"；
//   2) legacy-v2 历史交付不误报损坏、gate=FAIL 本地化中文、archive/abandoned 语义区分；
//   3) 无终稿且不可续跑的停放目录点击主操作触发复制路径，剪贴板失败必须诚实提示 hubCopyFailed；
//   4) 干净工作区默认折叠，点击展开自动切「全部」；dirErrors 显性告警带重试；无会话工作区诚实显示 unscannedWorkspaces。
test('BUG-461 / BUG-516 / UI-08 / UI-31：归档排除、legacy-v2/gate-FAIL、复制失败诚实提示、干净折叠与目录错误重试', async () => {
  const rtl = await loadRtl()
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => { throw new Error('clipboard denied') } },
  })
  const sArchived = SessionId('s-archived-owner')
  const sCurrent = SessionId('s-live-anchor')
  const sessionsState = makeSessionListState({
    ids: [sCurrent, sArchived],
    byId: {
      [sCurrent]: makeSessionSummary({ id: sCurrent, cwd: '/ws/research', updatedAt: 500 }),
      [sArchived]: makeSessionSummary({
        id: sArchived,
        cwd: '/ws/research',
        updatedAt: 400,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: 'archived-orphan', phase: 'delivered', hitlKind: null, deliveredPath: 'archive/drt_archived-orphan/final/v1.md', updatedAt: 400 },
        },
      }),
    },
  })
  const wsSnap = makeWorkspaceSnapshot({
    items: [makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-1'), title: 'Research', path: '/ws/research', sessionIds: [sCurrent] })],
    archivedSessionIds: [sArchived],
  })
  const source = makeRunSource({
    'drt_legacy-v2': {
      'question.md': '# Q\n历史 v2 交付课题\n',
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_legacy-v2', acceptedAt: '2026-10-01T00:00:00Z', gate: { status: 'PASS' }, present: { path: 'drt_legacy-v2/final/v1.md', version: 1 } }),
      final: { 'v1.md': '# V1' },
    },
    'drt_gate-fail': {
      'question.md': '# Q\n复核未过课题\n',
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_gate-fail', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'FAIL' }, present: { path: 'drt_gate-fail/final/v1.md', version: 1 } }),
      final: { 'v1.md': '# V1' },
    },
    archive: {
      'drt_archived-orphan': {
        'question.md': '# Q\n已归档会话的磁盘归档\n',
        final: { 'v1.md': '# Arch V1' },
      },
    },
    _abandoned: {
      'drt_stopped-no-final': {
        'question.md': '# Q\n已停放无终稿目录\n',
      },
    },
  })

  try {
    const { container } = rtl.render(createElement(ResearchSidebarBrowser, makeResearchSidebarBrowserProps({
      t,
      useSessions: selector => selector(sessionsState),
      useWorkspaces: makeSelectorHook(wsSnap),
      runSource: () => source,
      readStoredSessionId: () => sCurrent,
    })))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="stopped-no-final"]') === null) throw new Error('wait abandoned row')
    }, { timeout: 5000 })

    // BUG-516：sArchived 在 archivedSessionIds 中，不能认领 drt_archived-orphan
    const archRow = container.querySelector('[data-hub-run-slug="archived-orphan"]')!
    assert.equal(archRow.getAttribute('data-hub-run-ownership'), 'orphan', 'BUG-516：已归档会话不得作为档案归属会话')
    assert.equal(archRow.getAttribute('data-hub-run-phase'), 'archived')
    assert.match(archRow.textContent ?? '', new RegExp(zh.sidebarArchiveBadgeArchived))

    // UI-31：停放目录与归档目录 badge 语义严格区分，且无终稿停放目录点击主操作触发复制路径（BUG-461 失败诚实提示）
    const abndRow = container.querySelector('[data-hub-run-slug="stopped-no-final"]')!
    assert.equal(abndRow.getAttribute('data-hub-run-ownership'), 'orphan')
    assert.equal(abndRow.getAttribute('data-hub-run-phase'), 'abandoned')
    assert.match(abndRow.textContent ?? '', new RegExp(zh.sidebarArchiveBadgeAbandoned))
    rtl.fireEvent.click(abndRow)
    await rtl.waitFor(() => {
      const alertText = container.querySelector('[role="alert"]')?.textContent ?? ''
      if (!alertText.includes(zh.hubCopyFailed)) throw new Error('wait copy failed notice')
    })

    // UI-08：legacy-v2 不误报损坏，gate-fail 显露在补位且有异常微标
    const legacyRow = container.querySelector('[data-hub-run-slug="legacy-v2"]')!
    assert.equal(legacyRow.getAttribute('data-hub-run-phase'), 'delivered')
    const failRow = container.querySelector('[data-hub-run-slug="gate-fail"]')!
    assert.equal(failRow.getAttribute('data-hub-run-phase'), 'unreadable')
  } finally {
    if (origClipboard !== undefined) Object.defineProperty(navigator, 'clipboard', origClipboard)
    rtl.cleanup()
  }

  // 边缘态：干净工作区（delta=0）默认折叠，点击展开自动切「全部」；目录读取错误带重试；多工作区无会话工作区显露 unscanned
  let failOnce = true
  let listCalls = 0
  const sClean = SessionId('s-clean')
  const cleanSessions = makeSessionListState({
    ids: [sClean],
    byId: {
      [sClean]: makeSessionSummary({
        id: sClean,
        cwd: '/ws/clean',
        updatedAt: 500,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: 'clean-run', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_clean-run/final/v1.md', updatedAt: 500 },
        },
      }),
    },
  })
  const cleanWs = makeWorkspaceSnapshot({
    items: [
      makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-clean'), title: 'CleanWS', path: '/ws/clean', sessionIds: [sClean] }),
      makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-empty'), title: 'EmptyWS', path: '/ws/empty', sessionIds: [] }),
    ],
  })
  const cleanBase = makeRunSource({
    'drt_clean-run': {
      'question.md': '# Q\n干净健康交付\n',
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_clean-run', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS' }, present: { path: 'drt_clean-run/final/v1.md', version: 1 } }),
      final: { 'v1.md': '# V1' },
    },
  })
  const flakySource: RunSource = {
    ...cleanBase,
    async list(path: string, opts?: { readonly signal?: AbortSignal }) {
      if (path === '.') {
        listCalls += 1
        if (failOnce) {
          failOnce = false
          return { ok: false as const, reason: 'unreadable' as const, detail: 'EACCES' }
        }
      }
      return cleanBase.list(path, opts)
    },
  }
  try {
    const { container } = rtl.render(createElement(ResearchSidebarBrowser, makeResearchSidebarBrowserProps({
      t,
      useSessions: selector => selector(cleanSessions),
      useWorkspaces: makeSelectorHook(cleanWs),
      runSource: () => flakySource,
      readStoredSessionId: () => sClean,
    })))
    // 首扫 EACCES → dirErrors 展开并展示重试按钮 + EmptyWS unscanned 提示
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid="sidebar-archives-unscanned"]') === null) throw new Error('wait unscanned')
      const retry = [...container.querySelectorAll('button')].find(b => b.textContent === zh.retry)
      if (retry === undefined) throw new Error('wait retry')
    }, { timeout: 5000 })
    assert.match(container.querySelector('[data-testid="sidebar-archives-unscanned"]')?.textContent ?? '', /EmptyWS/)

    // 点击重试后恢复干净态（delta=0 → 默认折叠）
    const retryBtn = [...container.querySelectorAll('button')].find(b => b.textContent === zh.retry)!
    rtl.fireEvent.click(retryBtn)
    await rtl.waitFor(() => {
      const toggle = container.querySelector('[data-testid="sidebar-archives-toggle"]')
      if (toggle === null || toggle.getAttribute('aria-expanded') !== 'false') throw new Error('wait clean collapsed')
    }, { timeout: 5000 })
    assert.ok(listCalls >= 2)

    // 用户手动展开干净工作区 → 自动切换至「全部」并露出 drt_clean-run（含带工作区前缀的唯一 data-row-key）
    rtl.fireEvent.click(container.querySelector('[data-testid="sidebar-archives-toggle"]')!)
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="clean-run"]') === null) throw new Error('wait auto-all row')
    })
    assert.equal(
      container.querySelector('[data-hub-run-slug="clean-run"]')?.getAttribute('data-row-key'),
      'archive:/ws/clean\u0000drt_clean-run',
      '多工作区下 data-row-key 必须含 workspacePath 防止同名 drt_<slug> 键碰撞',
    )
  } finally {
    rtl.cleanup()
  }
})
