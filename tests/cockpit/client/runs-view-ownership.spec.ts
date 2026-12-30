// runs-view-ownership.spec.ts — ResearchHubPanel 会话归属联动端到端回归：进会话、切所属会话开终稿与孤立归档不串台。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { loadRtl } from '../client-dom-helpers.ts'
import { interpolate } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import type { Follow } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchHubPanel } from '../../../packages/deep-research-pack/src/client/research-hub/index.ts'

import {
  makeResearchHeaderPillProps,
  makeResearchHubPanelProps,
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

test('ResearchHubPanel：进行中归属 Run 切会话开状态；已交付归属 Run 先切所属会话再开终稿；孤立归档标只读且不伪造会话归属', async () => {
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
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s-current'), SessionId('s-active-owner'), SessionId('s-hitl-owner'), SessionId('s-done-owner')],
    byId,
  })
  const source = makeRunSource({
    'drt_active-topic': {
      'question.md': '# Q\n正在推进的课题\n',
    },
    'drt_hitl-topic': {
      'question.md': '# Q\n等待立项拍板的课题\n',
    },
    'drt_done-topic': {
      'question.md': '# Q\n已交付的课题\n',
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_done-topic', acceptedAt: '2026-11-28T00:00:00Z', gate: { status: 'PASS' }, present: { path: 'drt_done-topic/final/readable-v1.md', version: 1 } }),
      final: { 'v1.md': '# V1', 'readable-v1.md': '# R1' },
    },
    archive: {
      'drt_orphan-topic': {
        'question.md': '# Q\n磁盘孤立归档\n',
        final: { 'v1.md': '# Orphan V1' },
      },
    },
  })

  try {
    const { container } = rtl.render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t,
      useSessions: selector => selector(sessionsState),
      runSource: () => source,
      openSession: (sid) => { trace.push(['openSession', sid]) },
      openStatus: () => { trace.push(['openStatus']) },
      openFinal: (sid, p) => { trace.push(['openFinal', sid, p]) },
      backToChat: () => { trace.push(['backToChat']) },
      startResearch: () => {},
      readStoredSessionId: () => 's-current',
    })))

    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="active-topic"]') === null) throw new Error('wait runs')
    }, { timeout: 5000 })

    const activeCard = container.querySelector('[data-hub-run-slug="active-topic"]')
    assert.equal(activeCard?.getAttribute('data-hub-run-ownership'), 'owned')
    const activeEnterBtn = activeCard?.querySelector('[data-testid="hub-enter-session"]') ?? null
    assert.ok(activeEnterBtn !== null)
    rtl.fireEvent.click(activeEnterBtn)
    assert.deepEqual(trace.splice(0), [
      ['openSession', 's-active-owner'],
      ['backToChat'],
      ['openStatus'],
    ])

    const hitlCard = container.querySelector('[data-hub-run-slug="hitl-topic"]')
    assert.equal(hitlCard?.getAttribute('data-hub-run-phase'), 'hitl_pending')
    assert.match(hitlCard?.textContent ?? '', /立项待拍板/, 'HITL1 挂起 Run 卡片应升级为琥珀立项待拍板标签')

    const doneCard = container.querySelector('[data-hub-run-slug="done-topic"]')
    assert.equal(doneCard?.getAttribute('data-hub-run-ownership'), 'owned')
    const doneFinalBtn = doneCard?.querySelector('[data-testid="hub-open-final"]') ?? null
    assert.equal(doneFinalBtn?.textContent, '打开终稿')
    assert.ok(doneFinalBtn !== null)
    rtl.fireEvent.click(doneFinalBtn)
    assert.deepEqual(trace.splice(0), [
      ['openSession', 's-done-owner'],
      ['backToChat'],
      ['openFinal', 's-done-owner', 'drt_done-topic/final/readable-v1.md'],
    ], '打开已交付终稿必须先切换到归属会话 s-done-owner，绝不留在 s-current 串台')

    const orphanCard = container.querySelector('[data-hub-run-slug="orphan-topic"]')
    assert.equal(orphanCard?.getAttribute('data-hub-run-ownership'), 'orphan')
    assert.ok(orphanCard?.querySelector('[data-testid="hub-orphan-badge"]'), '无本地归属会话的磁盘归档必须显性标为只读归档')
    const orphanFinalBtn = orphanCard?.querySelector('[data-testid="hub-open-final"]') ?? null
    assert.equal(orphanFinalBtn?.textContent, zh.hubOpenArchiveFinal)
    assert.ok(orphanFinalBtn !== null)
    rtl.fireEvent.click(orphanFinalBtn)
    assert.deepEqual(trace.splice(0), [
      ['backToChat'],
      ['openFinal', 's-current', 'archive/drt_orphan-topic/final/v1.md'],
    ], '孤立归档不得伪造 openSession 归属')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-28：BUG-482——RunsView 把 isHitlPending 门禁在 in_progress 上，导致盘上已写 review.md
// 进入 reviewed_pass/reviewed_fail 但活态在 HITL2 的 run 错显「审查通过」并降级「进入研究会话」；
// ResearchHeaderPill 盘侧兜底硬编码 final.md 忽略 delivered.json 真实路径。
// 红配方：恢复 `isActiveRun && matchedProj?.phase === 'hitl_pending'` 或恢复 ResearchHeaderPill 硬编码 `${dir}/final.md`。
test('BUG-482 RunsView HITL2 不被 reviewed_pass 门禁锁死；ResearchHeaderPill 优先读 delivered.json 真路径', async () => {
  const rtl = await loadRtl()
  const trace: unknown[][] = []
  const byId: Record<string, SessionSummary> = {
    's-hitl2': makeSessionSummary({
      id: SessionId('s-hitl2'),
      cwd: '/ws/research',
      updatedAt: 500,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'hitl2-topic', phase: 'hitl_pending', hitlKind: 'hitl2', deliveredPath: null, updatedAt: 500 },
      },
    }),
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s-hitl2')],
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
  })

  try {
    const { container } = rtl.render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t,
      useSessions: selector => selector(sessionsState),
      runSource: () => source,
      openSession: (sid) => { trace.push(['openSession', sid]) },
      openStatus: (sid) => { trace.push(['openStatus', sid]) },
      openFinal: (sid, p) => { trace.push(['openFinal', sid, p]) },
      backToChat: () => { trace.push(['backToChat']) },
      startResearch: () => {},
      readStoredSessionId: () => 's-hitl2',
    })))

    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="hitl2-topic"]') === null) throw new Error('wait hitl2 card')
    }, { timeout: 5000 })

    const hitl2Card = container.querySelector('[data-hub-run-slug="hitl2-topic"]')
    assert.match(hitl2Card?.textContent ?? '', /待你审阅/, 'reviewed_pass + hitl2 必须渲染「待你审阅」徽章')
    assert.doesNotMatch(hitl2Card?.textContent ?? '', /审查通过/, 'HITL2 挂起时不得错显「审查通过」')
    const enterBtn = hitl2Card?.querySelector('[data-testid="hub-enter-session"]') ?? null
    assert.ok(enterBtn !== null, 'HITL2 挂起时必须升格「进入研究会话」为主按钮')
    rtl.fireEvent.click(enterBtn)
    assert.deepEqual(trace.splice(0), [
      ['openSession', 's-hitl2'],
      ['backToChat'],
      ['openStatus', 's-hitl2'],
    ])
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
    const pillBtn = container.querySelector('[data-testid="research-header-pill"]')
    assert.ok(pillBtn !== null)
    rtl.fireEvent.click(pillBtn)
    assert.deepEqual(opened, [['s-pill', 'drt_pill-run/final/readable-v2.md']], 'HeaderPill 盘侧回执必须读 delivered.json 真实路径而非硬编码 final.md')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-582——delivered.json 损坏或 gate=FAIL 时 ResearchHeaderPill 兜底 setDiskDelivered(final.md)，伪报已交付。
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

// 负例留证 2026-12-05：BUG-615——多工作区过滤下 mainView 停留于 s-b，Hub 按 selectedWorkspacePath 扫描 /ws/a（activeSessionId=s-a），
// 点击无本地会话归属（orphan, ownerSessionId=null）的 archive 终稿时漏调 openSession('s-a')，导致把 s-b 误切到 s-a 的终稿。
test('BUG-615 ResearchHubPanel：跨工作区 orphan 终稿当 mainView 停留他会话时先切 openSession(targetSessionId)', async () => {
  const rtl = await loadRtl()
  const trace: unknown[][] = []
  const byId: Record<string, SessionSummary> = {
    's-b': makeSessionSummary({ id: SessionId('s-b'), cwd: '/ws/b', retainedBy: { mainView: 1 } }),
    's-a': makeSessionSummary({ id: SessionId('s-a'), cwd: '/ws/a', retainedBy: { mainView: 0 } }),
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s-b'), SessionId('s-a')],
    byId,
  })
  const sourceA = makeRunSource({
    archive: {
      'drt_orphan-a': {
        'question.md': '# Orphan A',
        'delivered.json': JSON.stringify({
          version: 1,
          slug: 'drt_orphan-a',
          acceptedAt: '2026-12-05T00:00:00Z',
          gate: { status: 'PASS' },
          present: { path: 'archive/drt_orphan-a/final/v1.md', version: 1 },
        }),
        final: { 'v1.md': '# Final V1' },
      },
    },
  })
  const selectedWorkspacePath = {
    getSnapshot: () => '/ws/a',
    subscribe: () => () => {},
  }
  try {
    const { container } = rtl.render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t,
      useSessions: sel => sel(sessionsState),
      runSource: (sid) => {
        if (sid !== 's-a') throw new Error(`unexpected runSource sid=${sid}`)
        return sourceA
      },
      openSession: (sid) => { trace.push(['openSession', sid]) },
      openStatus: () => {},
      openFinal: (sid, p) => { trace.push(['openFinal', sid, p]) },
      backToChat: () => { trace.push(['backToChat']) },
      startResearch: () => {},
      selectedWorkspacePath,
      useWorkspaces: makeSelectorHook(makeWorkspaceSnapshot({
        items: [
          makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-a'), path: '/ws/a' }),
          makeWorkspaceView({ workspaceId: makeWorkspaceId('ws-b'), path: '/ws/b' }),
        ],
      })),
    })))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="orphan-a"]') === null) throw new Error('wait orphan-a')
    })
    const card = container.querySelector('[data-hub-run-slug="orphan-a"]')
    const orphanOpenBtn = card?.querySelector('[data-testid="hub-open-final"]') ?? null
    assert.ok(orphanOpenBtn !== null)
    rtl.fireEvent.click(orphanOpenBtn)
    assert.deepEqual(trace, [
      ['openSession', 's-a'],
      ['backToChat'],
      ['openFinal', 's-a', 'archive/drt_orphan-a/final/v1.md'],
    ], 'BUG-615：mainView 停留 s-b 时打开 /ws/a 的 orphan 终稿必须先 openSession(s-a)')
  } finally {
    rtl.cleanup()
  }
})

test('V7 M10 ResearchHubPanel / RunsView：未完成活跃孤儿 Run 显性提供「基于此工作区继续研究」，仅通过 startResearch 预填续研草稿（D18 不自动发送）', async () => {
  const rtl = await loadRtl()
  const drafts: Array<{ readonly prompt: string | undefined; readonly cwd: string | undefined }> = []
  const byId: Record<string, SessionSummary> = {
    's-cur': makeSessionSummary({ id: SessionId('s-cur'), cwd: '/ws/research', updatedAt: 500 }),
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s-cur')],
    byId,
  })
  const orphanSource = makeRunSource({
    'drt_orphan-wip': {
      'question.md': '# Orphan WIP\n\n未完成的活跃孤儿课题\n',
    },
  })
  try {
    const { container } = rtl.render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t,
      useSessions: sel => sel(sessionsState),
      runSource: () => orphanSource,
      openSession: () => {},
      openStatus: () => {},
      openFinal: () => {},
      backToChat: () => {},
      startResearch: (prompt, cwd) => {
        drafts.push({ prompt, cwd })
      },
      readStoredSessionId: () => 's-cur',
    })))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="orphan-wip"]') === null) throw new Error('wait orphan-wip')
    })
    const card = container.querySelector('[data-hub-run-slug="orphan-wip"]')
    assert.ok(card !== null)
    const resumeBtn = card.querySelector('[data-testid="run-resume-orphan-btn"]')
    assert.ok(resumeBtn !== null, '活跃未交付孤儿 Run 必须渲染继续研究按钮')
    rtl.fireEvent.click(resumeBtn)
    assert.equal(drafts.length, 1)
    assert.equal(drafts[0]?.cwd, '/ws/research')
    assert.match(drafts[0]?.prompt ?? '', /drt_orphan-wip/)
  } finally {
    rtl.cleanup()
  }
})

test('V7 M10 RunsView：activeWorkspaceCwd 缺失时续跑孤儿 Run 仍安全预填草稿且 cwd 透传 undefined 不抛错', async () => {
  const rtl = await loadRtl()
  const drafts: Array<{ readonly prompt: string | undefined; readonly cwd: string | undefined }> = []
  const byId: Record<string, SessionSummary> = {
    's-no-cwd': makeSessionSummary({ id: SessionId('s-no-cwd'), updatedAt: 500 }),
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s-no-cwd')],
    byId,
  })
  const orphanSource = makeRunSource({
    'drt_orphan-nocwd': {
      'question.md': '# Orphan No CWD\n\n缺 cwd 的孤儿课题\n',
    },
  })
  try {
    const { container } = rtl.render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t,
      useSessions: sel => sel(sessionsState),
      runSource: () => orphanSource,
      openSession: () => {},
      openStatus: () => {},
      openFinal: () => {},
      backToChat: () => {},
      startResearch: (prompt, cwd) => {
        drafts.push({ prompt, cwd })
      },
      readStoredSessionId: () => 's-no-cwd',
    })))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="orphan-nocwd"]') === null) throw new Error('wait orphan-nocwd')
    })
    const resumeBtn = container.querySelector('[data-hub-run-slug="orphan-nocwd"] [data-testid="run-resume-orphan-btn"]')
    assert.ok(resumeBtn !== null)
    assert.doesNotThrow(() => { rtl.fireEvent.click(resumeBtn) })
    assert.equal(drafts.length, 1)
    assert.equal(drafts[0]?.cwd, undefined)
    assert.match(drafts[0]?.prompt ?? '', /drt_orphan-nocwd/)
  } finally {
    rtl.cleanup()
  }
})

test('UI-31 / UI-08 RunsView：按 archive/abandoned/孤儿 active 区分打开按钮文案，并本地化 delivered.json invalid', async () => {
  const rtl = await loadRtl()
  const curId = SessionId('s-cur')
  const sessionsState = makeSessionListState({
    ids: [curId],
    byId: { [curId]: makeSessionSummary({ id: curId, cwd: '/ws/research', updatedAt: 100 }) },
  })
  const src = makeRunSource({
    'drt_live-orphan': { 'question.md': '# Q\nLive orphan', final: { 'v1.md': '# V1' } },
    archive: {
      'drt_arch': { 'question.md': '# Q\nArch', final: { 'v1.md': '# V1' } },
      'drt_legacy-v2': {
        'question.md': '# Q\nLegacy v2',
        'delivered.json': JSON.stringify({ bundle: 'drt_legacy-v2', version: 'v2', files: ['final/v2.md'] }),
        final: { 'v2.md': '# V2' },
      },
      'drt_gate-fail': {
        'question.md': '# Q\nGate fail',
        'delivered.json': JSON.stringify({ bundle: 'drt_gate-fail', version: 'v2', files: ['final/v2.md'], gate: { status: 'FAIL' } }),
        final: { 'v2.md': '# V2' },
      },
    },
    _abandoned: { 'drt_ab': { 'question.md': '# Q\nAbandoned', 'delivered.json': '{bad', final: { 'v1.md': '# V1' } } },
  })
  try {
    const { container } = rtl.render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t,
      useSessions: sel => sel(sessionsState),
      runSource: () => src,
      openSession: () => {},
      openStatus: () => {},
      openFinal: () => {},
      backToChat: () => {},
      startResearch: () => {},
      readStoredSessionId: () => 's-cur',
    })))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="arch"]') === null) throw new Error('wait runs')
    })
    assert.equal(container.querySelector('[data-hub-run-slug="live-orphan"] [data-testid="hub-open-final"]')?.textContent, zh.hubOpenOrphanFinal)
    assert.equal(container.querySelector('[data-hub-run-slug="arch"] [data-testid="hub-open-final"]')?.textContent, zh.hubOpenArchiveFinal)
    assert.equal(container.querySelector('[data-hub-run-slug="ab"] [data-testid="hub-open-final"]')?.textContent, zh.hubOpenAbandonedDraft)
    assert.doesNotMatch(container.querySelector('[data-hub-run-slug="ab"]')?.textContent ?? '', /delivered\.json invalid/)
    assert.doesNotMatch(container.querySelector('[data-hub-run-slug="legacy-v2"]')?.textContent ?? '', /回执|损坏|invalid/)
    assert.match(container.querySelector('[data-hub-run-slug="gate-fail"]')?.textContent ?? '', /交付回执格式不兼容或已损坏|invalid/)
  } finally {
    rtl.cleanup()
  }
})
