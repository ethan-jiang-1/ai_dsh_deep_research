// tabs-fault-matrix.spec.ts — 四页签组件在 JSDOM + CSS module loader 下的行为与恶意 RunSource 故障矩阵。
//
// 归属：住 tests/cockpit/client/ 根层，只 import src/client/* 根组件与 locales.ts（遵守 pack-mirror）。
// 覆盖边界：
//   ① ResearchGuideTab / ResearchFinalTab 在不改 `package.json test:spec` 的前提下穿透 primitives `.css` 渲染；
//   ② 通用恶意 RunSource 故障矩阵（bundle / question / leads / findings / evidence / review /
//      review-readiness / plan / final / delivered × {missing, unreadable, truncated, empty,
//      headings-only, invalid-json, conflict}）驱动 ResearchStatusTab，断言「零伪造完成/已交付 + 显性警告 + 可点重试」；
//   ③ ResearchFinalTab 视图切换（读者版/审计版）、缺席降级条、review 冲突徽标与 30s stale 重读条；
//   ④ ResearchGuideTab 空态三步节律与一键打开；ResearchGraphTab 故障提示、版本 diff 与节点展开。
//
// 红证：删任一页签的故障提示、让缺失/冲突工件呈现为「已交付」、或删 retry 点击重扫 → 本文件对应测试红。
import { afterEach, onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { TeamProjection, TeamTaskView } from '@deepseek-ai/dsh-agent-team/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { PaneId, SidebarRightTabInfo, TabId } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { ResearchStatusTab, type JournalFrame, type ResearchStatusTabProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import { useStatusFeed, type StatusFeed } from '../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts'
import { ResearchGraphTab, type ResearchGraphTabProps } from '../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx'
import type { ResearchFinalTabProps } from '../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx'
import type { ResearchGuideTabProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchGuideTab.tsx'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { toolCall } from '../../fixtures/events.ts'
import {
  FAULT_KINDS,
  applyArtifactFault,
  flushUi,
  loadRtl,
  makeMaliciousRunSource,
  makeTranslator,
  type FaultKind,
  type TreeDir,
} from '../client-dom-helpers.ts'

// 在 client-dom-helpers 安装好 .css ESM loader 后再加载依赖 ui-primitives (.css) 的页签
const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
const { ResearchGuideTab } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchGuideTab.tsx')

const { render, fireEvent, cleanup, screen, act } = await loadRtl()

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

function wrapTranslator(table: Record<string, string>): ResearchStatusTabProps['t'] {
  const base = makeTranslator(table)
  return (key: string, params?: Record<string, unknown>): string => {
    if (params === undefined) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

const tZh = wrapTranslator(zh)
const emptySession = stubAs<SessionSnapshot>({})
const emptySessions: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
const emptyStatuses: SessionStatusSnapshot = new Map()

function makeTabInfo(address: string): SidebarRightTabInfo {
  return stubAs<SidebarRightTabInfo>({
    sidebar: { expanded: true, fullscreen: false },
    panel: stubAs<SidebarRightTabInfo['panel']>({ isFloating: false }),
    tab: stubAs<SidebarRightTabInfo['tab']>({
      visible: true,
      navigation: { address, params: undefined, revision: 0 },
      actions: {
        bindCommands: () => () => {},
        openResource: () => {},
        openTab: () => {},
        close: () => {},
      },
    }),
  })
}

afterEach(() => {
  cleanup()
})

const VALID_READINESS_PASS = JSON.stringify({
  version: 2,
  readiness: 'PASS',
  conditional: false,
  counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
})

const VALID_READINESS_FAIL = JSON.stringify({
  version: 2,
  readiness: 'FAIL',
  conditional: false,
  counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
})

const FULL_VALID_BUNDLE = {
  drt_demo: {
    'question.md': '# 研究主题\n\n分析全球 AI 算力定价趋势与约束\n\n## 研究方法（本次实际采用）\n- 采用: 方案比较\n- 来源: 内置\n- 调查要求: 同口径对比\n',
    'leads.md': '# 线索\n\n- 官方云厂商价目表\n',
    'findings.md': '# 综合\n\n已交叉核实三家官网口径\n',
    evidence: {
      'e1.md': '# 证据 e1\n- claim: 云 GPU 小时价\n- url: https://example.com/pricing\n',
    },
    'review.md': '# Review\nreadiness: PASS\n',
    review: {
      'readiness.json': VALID_READINESS_PASS,
    },
    'plan.md': 'version: v1\n| id | kind | owner | deps | output |\n|---|---|---|---|---|\n| W1 | scout | S1 | — | leads |\n',
    plan: {
      'v1.md': 'version: v1\n| id | kind | owner | deps | output |\n|---|---|---|---|---|\n| W0 | scout | S0 | — | old |\n',
    },
    'final.md': '# 终稿工作稿\n\n完整审计正文\n',
    final: {
      'v1.md': '# 终稿 v1 审计版\n\n第一版正式交付审计全文\n',
      'readable-v1.md': '# 终稿 v1 读者版\n\n三分钟看懂核心结论\n',
    },
    'delivered.json': JSON.stringify({
      version: 1,
      slug: 'demo',
      acceptedAt: '2026-11-23T00:00:00Z',
      gate: { status: 'PASS' },
      present: { path: 'drt_demo/final/v1.md', version: 1, callId: 'call-present-1' },
    }),
  },
}

const ARTIFACT_CASES: ReadonlyArray<{ readonly artifact: string; readonly faults: readonly FaultKind[] }> = [
  { artifact: 'bundle', faults: ['missing', 'unreadable'] },
  { artifact: 'question.md', faults: ['missing', 'unreadable', 'truncated', 'empty', 'headings-only'] },
  { artifact: 'leads.md', faults: ['missing', 'unreadable', 'truncated', 'empty', 'headings-only'] },
  { artifact: 'findings.md', faults: ['missing', 'unreadable', 'truncated', 'empty', 'headings-only'] },
  { artifact: 'evidence', faults: ['missing', 'unreadable', 'empty'] },
  { artifact: 'review.md', faults: ['missing', 'unreadable', 'truncated', 'empty', 'conflict'] },
  { artifact: 'review/readiness.json', faults: ['missing', 'unreadable', 'empty', 'invalid-json', 'conflict'] },
  { artifact: 'plan.md', faults: ['missing', 'unreadable', 'truncated', 'empty'] },
  { artifact: 'final', faults: ['missing', 'unreadable'] },
  { artifact: 'delivered.json', faults: ['missing', 'unreadable', 'empty', 'invalid-json'] },
]

function followWithWrite(slug = 'demo'): ResearchStatusTabProps['follow'] {
  return async function* (_target, signal): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: `drt_${slug}/question.md` } })] }
    await new Promise<void>((resolve) => { signal.addEventListener('abort', () =>{  resolve() }, { once: true }) })
  }
}

test('ResearchStatusTab 恶意 RunSource 故障矩阵：全 7 类畸形/缺失不得伪造交付或确认态，且重试钮可重扫', async () => {
  // 校验矩阵确实覆盖 issue 要求的 7 类 FaultKind
  const covered = new Set(ARTIFACT_CASES.flatMap(c => c.faults))
  assert.deepEqual([...covered].sort(), [...FAULT_KINDS].sort())

  for (const { artifact, faults } of ARTIFACT_CASES) {
    for (const fault of faults) {
      cleanup()
      const patched = applyArtifactFault({ slug: 'demo', artifact, fault, baseBundle: FULL_VALID_BUNDLE })
      const run = makeMaliciousRunSource(patched)
      const props = stubAs<ResearchStatusTabProps>({
        sessionId: SessionId('s-matrix'),
        t: tZh,
        useTabInfo: () => makeTabInfo('sidebar://research-status'),
        useSession: selectorHookOf(emptySession),
        useSessions: selectorHookOf(emptySessions),
        useSessionStatus: selectorHookOf(emptyStatuses),
        openFinal: () => {},
        revealStatusTab: () => {},
        follow: followWithWrite('demo'),
        runSource: () => run.source,
      })
      const { container } = render(createElement(ResearchStatusTab, props))
      await flushUi(act)

      const html = container.innerHTML
      const label = `${artifact} × ${fault}`

      if (artifact === 'bundle') {
        assert.match(html, /研究状态读取失败/, `${label}: bundle 故障必须显性报错`)
        assert.equal(container.querySelector('[data-testid="status-delivered-badge"]'), null, `${label}: bundle 故障禁止出现已交付`)
      } else if (artifact === 'question.md' && fault !== 'missing') {
        assert.doesNotMatch(html, /分析全球 AI 算力定价趋势与约束/, `${label}: 问题损坏时不该渲染正常问题正文`)
        assert.match(html, /研究问题为空|研究问题读取失败|研究问题正文为空/, `${label}: 必须提示问题缺陷`)
      } else if (artifact === 'delivered.json' && fault !== 'missing') {
        assert.equal(container.querySelector('[data-testid="status-delivered-badge"]'), null, `${label}: 坏回执不得伪造已交付`)
        assert.match(html, /交付回执不合法|交付回执读取失败/, `${label}: 坏回执必须显性报警`)
      } else if ((artifact === 'review.md' || artifact === 'review/readiness.json') && ['unreadable', 'empty', 'invalid-json', 'conflict'].includes(fault)) {
        assert.match(html, /审查未定|审查未给结论|审查文件读取失败/, `${label}: 审查故障禁止假冒 PASS`)
      } else if (artifact === 'evidence' && fault === 'unreadable') {
        assert.match(html, /证据读取失败/, `${label}: 证据目录不可读必须提示`)
      } else if (artifact === 'leads.md' && fault !== 'missing') {
        assert.match(html, /侦察线索为空|侦察线索读取失败/, `${label}: leads 故障必须显性报警`)
      } else if (artifact === 'findings.md' && fault !== 'missing') {
        assert.match(html, /综合材料为空|综合材料读取失败/, `${label}: findings 故障必须显性报警`)
      } else if (artifact === 'plan.md' && fault !== 'missing') {
        assert.match(html, /计划为空|计划读取失败/, `${label}: plan 故障必须显性报警`)
      } else if (artifact === 'final' && fault === 'unreadable') {
        assert.match(html, /终稿目录读取失败/, `${label}: final 目录不可读必须报警`)
      }

      // 只要页签给出“重试”钮，点击它必须真正再次调用 runSource
      const retryButtons = container.querySelectorAll('button')
      const retryBtn = [...retryButtons].find(btn => btn.textContent === zh.retry)
      if (retryBtn) {
        const before = run.calls.length
        fireEvent.click(retryBtn)
        await flushUi(act)
        assert.ok(run.calls.length > before, `${label}: 点击重试必须重扫 RunSource`)
      }
    }
  }
})

test('ResearchFinalTab（CSS 模块）：读者/审计切换、降级通知条、review 冲突与 stale 重读条', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(FULL_VALID_BUNDLE) })
  const props = stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s-final'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-final/drt_demo/final.md'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    runSource: () => run.source,
  })

  const { container, rerender } = render(createElement(ResearchFinalTab, props))
  await flushUi(act)

  // 默认读者版（MarkdownText 已在 CSS loader 下真渲染）
  assert.match(container.textContent ?? '', /三分钟看懂核心结论/)
  assert.match(container.textContent ?? '', /读者版 · v1/)

  // 切换到审计版（合一单工具栏通过 SegmentedControl role="tab" 切换）
  const toAudit = screen.getByRole('tab', { name: /审计版/ })
  fireEvent.click(toAudit)
  await flushUi(act)
  assert.match(container.textContent ?? '', /第一版正式交付审计全文/)

  // 审查冲突 + 读者版为空降级审计版
  run.update({
    tree: {
      drt_demo: {
        ...FULL_VALID_BUNDLE.drt_demo,
        review: { 'readiness.json': VALID_READINESS_FAIL },
        final: { 'v1.md': '# 审计正文\n\n仅有审计正文\n', 'readable-v1.md': '' },
      },
    },
  })
  rerender(createElement(ResearchFinalTab, { ...props, sessionId: SessionId('s-final-2') }))
  await flushUi(act)
  assert.match(container.textContent ?? '', /读者版为空——已显示审计版/)
  assert.match(container.textContent ?? '', /审查结论冲突/)

  // 整包缺失时渲染 finalUnreadable + 点击重试恢复
  run.update({ dirFaults: { drt_demo: 'missing', 'archive/drt_demo': 'missing', '_abandoned/drt_demo': 'missing' } })
  rerender(createElement(ResearchFinalTab, { ...props, sessionId: SessionId('s-final-3') }))
  await flushUi(act)
  assert.match(container.textContent ?? '', /读不到终稿文件/)
  const retryBtn = screen.getByRole('button', { name: zh.retry })
  run.update({ dirFaults: {} })
  fireEvent.click(retryBtn)
  await flushUi(act)
  assert.match(container.textContent ?? '', /仅有审计正文/)
})

test('ResearchGuideTab（V5.5 替代指南针）：渲染三步研究节奏并把主入口/底层文件回退路由到 openTab replaceTab', async () => {
  const opened: Array<{ readonly kind: string; readonly opts: unknown }> = []
  const { container } = render(createElement(ResearchGuideTab, stubAs<ResearchGuideTabProps>({
    t: tZh,
    useTabInfo: () => stubAs<ReturnType<ResearchGuideTabProps['useTabInfo']>>({
      sidebar: { expanded: true, fullscreen: false },
      panel: stubAs<ReturnType<ResearchGuideTabProps['useTabInfo']>['panel']>({ id: brandString<PaneId>('p1') }),
      tab: stubAs<ReturnType<ResearchGuideTabProps['useTabInfo']>['tab']>({
        id: brandString<TabId>('t-guide'),
        kind: 'guide',
        contentId: 'guide',
        title: 'Guide',
        visible: true,
        navigation: { address: 'guide', params: undefined, revision: 0 },
        signal: new AbortController().signal,
        actions: {
          bindCommands: () => () => {},
          openResource: () => {},
          openTab: (kind: string, opts?: unknown) => { opened.push({ kind, opts }) },
          close: () => {},
        },
      }),
    }),
  })))
  assert.ok(container.querySelector('[data-testid="deep-research-guide"]') !== null)
  assert.match(container.textContent ?? '', /三步节奏/)
  const statusBtn = container.querySelector('[data-testid="guide-open-status"]')
  const filesBtn = container.querySelector('[data-testid="guide-open-files"]')
  assert.ok(statusBtn !== null && filesBtn !== null)
  fireEvent.click(statusBtn)
  fireEvent.click(filesBtn)
  assert.deepEqual(opened, [
    { kind: 'research-status', opts: { replaceTab: true } },
    { kind: 'files', opts: { replaceTab: true } },
  ])
})

test('ResearchGraphTab：followError 如实报警、版本轨看差异与节点展开', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(FULL_VALID_BUNDLE) })
  const graphSessions = stubAs<SessionListState>({
    ids: [SessionId('s-graph')],
    byId: {},
    phase: 'ready',
    projectionsBySession: {
      [SessionId('s-graph')]: {
        state: 'ready',
        error: null,
        values: {
          agentTeam: stubAs<TeamProjection>({
            enabled: true,
            tasks: [
              stubAs<TeamTaskView>({
                id: brandString<TeamTaskView['id']>('W1'),
                subject: 'W1 侦察',
                status: 'in_progress',
                ownerName: 'Scout-1',
                blockedBy: [],
              }),
            ],
          }),
        },
      },
    },
  })
  const props = stubAs<ResearchGraphTabProps>({
    sessionId: SessionId('s-graph'),
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-graph'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(graphSessions),
    useSessionStatus: selectorHookOf<SessionStatusSnapshot>(new Map([[SessionId('m1'), stubAs<SessionStatus>({ running: true })]])),
    follow: followWithWrite('demo'),
    runSource: () => run.source,
  })

  const { container } = render(createElement(ResearchGraphTab, props))
  await flushUi(act)
  assert.match(container.textContent ?? '', /研究图谱/)
  assert.match(container.textContent ?? '', /W1/)

  const diffBtn = screen.getByRole('button', { name: zh.graphShowDiff })
  fireEvent.click(diffBtn)
  await flushUi(act)
  assert.match(container.textContent ?? '', /结构差异/)
})

// 负例留证 2026-11-23：BUG-385 / BUG-395——真实 >100 行工件（含 >80 行 question.md 与 >40 行 leads/findings/evidence/readable-v1）
// 与含 LaTeX 公式（$...$）报告在 StatusTab 与 FinalTab 均应正常读取并渲染；去掉 EOF_NAME 扩展或删掉 DOMParser 绑定即红。
test('BUG-385 BUG-395 真实规模 >100 行研究束与含 TeX 公式报告在状态/终稿页签正常读取与渲染', async () => {
  const pad = (head: string, n: number): string => `${head}\n${Array.from({ length: n }, (_, i) => `- 明细行 ${String(i + 1)}`).join('\n')}\n`
  const realLengthBundle = {
    drt_real: {
      'question.md': pad('# 研究主题\n\n分析真实长度研究束与公式渲染', 110),
      'leads.md': pad('# 线索', 140),
      'findings.md': pad('# 综合', 140),
      evidence: { 'e1.md': pad('---\nsource_url: https://example.org/e1\nretrieved_at: 2026-11-23\nquality: A\nlens: arch\n---\n\n# 证据 e1', 140) },
      'review.md': pad('# Review\n\nreadiness: PASS', 100),
      review: { 'readiness.json': VALID_READINESS_PASS },
      'plan.md': '图版本：v1\n| id | kind | owner | deps | output |\n|---|---|---|---|---|\n| W1 | scout | S1 | — | leads |\n',
      'final.md': pad('# 终稿工作稿\n\n完整审计正文', 120),
      final: {
        'v1.md': pad('# 终稿 v1 审计版\n\n审计正文公式 $E = mc^2$', 120),
        'readable-v1.md': pad('# 终稿 v1 读者版\n\n核心公式：$a + b = c$\n\n$$\n\\sum_{i=1}^n x_i\n$$', 120),
      },
      'delivered.json': JSON.stringify({
        version: 1,
        slug: 'real',
        acceptedAt: '2026-11-23T00:00:00Z',
        gate: { status: 'PASS' },
        present: { path: 'drt_real/final/v1.md', version: 1, callId: 'call-real-1' },
      }),
    },
  }
  const run = makeMaliciousRunSource({ tree: realLengthBundle })
  const statusRender = render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
    sessionId: SessionId('s-real-len'),
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-status'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    openFinal: () => {},
    revealStatusTab: () => {},
    follow: followWithWrite('real'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const statusText = statusRender.container.textContent ?? ''
  assert.doesNotMatch(statusText, /读取失败/)
  assert.match(statusText, /分析真实长度研究束与公式渲染/)
  assert.match(statusText, /1\s*份/)

  cleanup()
  const finalRender = render(createElement(ResearchFinalTab, stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s-real-len'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-real-len/drt_real/final.md'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const finalText = finalRender.container.textContent ?? ''
  assert.doesNotMatch(finalText, /读者版读取失败/)
  assert.match(finalText, /读者版 · v1/)
  assert.match(finalText, /核心公式/)
})

// 负例留证 2026-11-23：BUG-386——final/ 目录不可读被 `listed.ok ? … : []` 折成空版本账，
// 页面静默回落成「当前工作稿 final.md」并隐藏同版读者版。红配方：把 readStateOf 判定删回三元式。
test('BUG-386 终稿：final/ 目录不可读 → 显式失败 + 重试，不得拿工作稿冒充终稿', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { 'final.md': '# 工作稿\n\n完整审计正文（工作稿）\n', final: { 'v1.md': '# v1\n\nv1\n' } } },
    dirFaults: { 'drt_demo/final': 'unreadable' },
  })
  const props = stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s-386'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-386/drt_demo/final.md'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    runSource: () => run.source,
  })
  const { container } = render(createElement(ResearchFinalTab, props))
  await flushUi(act)
  const text = container.textContent ?? ''
  assert.doesNotMatch(text, /完整审计正文（工作稿）/, '目录不可读时不得静默展示工作稿')
  assert.match(text, /终稿目录|final\//, '必须显式提示终稿目录读取失败')
  assert.ok([...container.querySelectorAll('button')].some(b => b.textContent === zh.retry), '必须给重试入口')
})

// 负控：final/ 缺席（合法旧形态）仍回落 final.md 工作稿。
test('BUG-386 负控：final/ 目录缺席 → 照常回落工作稿', async () => {
  const run = makeMaliciousRunSource({ tree: { drt_demo: { 'final.md': '# 工作稿\n\n只有工作稿正文\n' } } })
  const { container } = render(createElement(ResearchFinalTab, stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s-386b'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-386b/drt_demo/final.md'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    runSource: () => run.source,
  })))
  await flushUi(act)
  assert.match(container.textContent ?? '', /只有工作稿正文/)
})

// 负例留证 2026-11-23：BUG-387——重读失败不清旧正文，`failure !== null && text === null` 守卫被绕过。
// 红配方：失败分支改回只 setFailure/setLoading（不清 text/readerText/draftText/stale）。
test('BUG-387 终稿：重读失败原子清旧正文与降级条，切回带重试的失败界面', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { 'final.md': '# Draft\n\nBody\n', final: { 'v1.md': '# Audit\n\n旧审计正文\n', 'readable-v1.md': '' } } },
  })
  const { container } = render(createElement(ResearchFinalTab, stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s-387'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-387/drt_demo/final/v1.md'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    runSource: () => run.source,
  })))
  await flushUi(act)
  assert.match(container.textContent ?? '', /旧审计正文/, '前置：首读成功')
  run.update({ fileFaults: { 'drt_demo/final/v1.md': 'unreadable' } })
  fireEvent.click(screen.getByRole('button', { name: zh.retry }))
  await flushUi(act)
  assert.doesNotMatch(container.textContent ?? '', /旧审计正文/, '失败后不得残留旧正文')
  assert.match(container.textContent ?? '', /读取失败|读不到/, '必须切回失败界面')
})

// 负例留证 2026-11-23：BUG-388——evidence 目录可读且有可读卡时，另一张卡的读失败被静默吞掉。
// 红配方：删掉 face.evidenceUnreadable 与通知里的 partial 分支 → 本例红。
test('BUG-388 状态：部分证据卡不可读时计数照给 + 显性告警（不冒充全集）', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { 'question.md': '# Q\n\nBody\n', evidence: { 'e1.md': '# E1\nbody\n', 'e2.md': '# E2\nbody\n' } } },
    fileFaults: { 'drt_demo/evidence/e2.md': 'unreadable' },
  })
  const { container } = render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
    sessionId: SessionId('s-388'),
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-status'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    openFinal: () => {},
    revealStatusTab: () => {},
    follow: followWithWrite('demo'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const text = container.textContent ?? ''
  assert.match(text, /证据 1 份/, '可读卡的计数照给')
  assert.match(text, /部分证据卡读取失败/, '部分读失败必须显性提示')
})

// 负例留证 2026-11-23：BUG-389——工作稿 final.md 的 unreadable 只被折成 finalBody=false。
// 红配方：删掉 face.finalBodyIssue 与 statusFinalReadFailed 通知 → 本例红。
test('BUG-389 状态：工作稿 final.md 不可读 → 显性告警 + 重试入口', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { 'question.md': '# Q\n\nBody\n', 'final.md': '# Final\n\nBody\n' } },
    fileFaults: { 'drt_demo/final.md': 'unreadable' },
  })
  const { container } = render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
    sessionId: SessionId('s-389'),
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-status'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    openFinal: () => {},
    revealStatusTab: () => {},
    follow: followWithWrite('demo'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const text = container.textContent ?? ''
  assert.match(text, /final\.md 读取失败/, '工作稿读失败必须显性')
  assert.ok([...container.querySelectorAll('button')].some(b => b.textContent === zh.retry), '必须给重试入口')
})

// 负例留证 2026-11-23：BUG-390——`list('plan')` 的 unreadable/抛错被折成空快照数组，
// 版本轨显示「无旧图快照，不能 diff」。红配方：删掉 snapshotsState 与 rail 的 unreadable 分支。
test('BUG-390 图谱：plan/ 快照目录不可读 → 显性提示，不伪装「无旧图快照」', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'plan.md': '图版本：v2\n| id | kind |\n|---|---|\n| W1.1 | broad-scan |\n',
        plan: { 'v1.md': '| id | kind |\n|---|---|\n| W1.1 | broad-scan |\n' },
      },
    },
    dirFaults: { 'drt_demo/plan': 'unreadable' },
  })
  const { container } = render(createElement(ResearchGraphTab, stubAs<ResearchGraphTabProps>({
    sessionId: SessionId('s-390'),
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-graph'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    follow: followWithWrite('demo'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const text = container.textContent ?? ''
  assert.doesNotMatch(text, /无旧图快照/, '读失败不得显示成「没有快照」')
  assert.match(text, /快照目录/, '必须显性提示快照目录读取失败')
})

// 负例留证 2026-11-23：BUG-391——差异视图把 missing 之外的状态全折成「读取中」且无重试。
// 红配方：把 snapshotDiffMessage 的穷举改回 `missing ? unread : loading`，或删掉重试按钮。
test('BUG-391 图谱：旧图快照 unreadable → 差异卡报错并可重试（不卡在读取中）', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'plan.md': '图版本：v3\n| id | kind |\n|---|---|\n| W1.1 | broad-scan |\n',
        plan: { 'v1.md': '| id | kind |\n|---|---|\n| W1.1 | broad-scan |\n', 'v2.md': '| id | kind |\n|---|---|\n| W1.1 | broad-scan |\n| W1.2 | broad-scan |\n' },
      },
    },
    fileFaults: { 'drt_demo/plan/v2.md': 'unreadable' },
  })
  const { container } = render(createElement(ResearchGraphTab, stubAs<ResearchGraphTabProps>({
    sessionId: SessionId('s-391'),
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-graph'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    follow: followWithWrite('demo'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  fireEvent.click(screen.getByRole('button', { name: zh.graphShowDiff }))
  await flushUi(act)
  const text = container.textContent ?? ''
  assert.doesNotMatch(text, /旧图快照读取中/, '不得永久显示读取中')
  assert.match(text, /读取失败/, '要如实说明快照读取失败')
  assert.ok([...container.querySelectorAll('button')].some(b => b.textContent === zh.graphRetryRead), '必须给重试入口')
})

// 负例留证 2026-11-24：BUG-404——`load()` 里写死 `view: 'reader'` 计算 watcher 基线：切到审计版
// 后重读一次，watcher 就永久改盯阅读版（审计版不再提示更新）。红配方：把 load 里传的
// `view: viewRef.current` 改回 `'reader'`。
test('BUG-404 终稿：审计版重读后 watcher 仍盯审计版（不被硬编码 reader 抢回）', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: Date.parse('2026-11-24T00:00:00Z') })
  onTestFinished(() => { vi.useRealTimers() })
  const versions = {
    'drt_rft/final/v1.md': 'audit-1',
    'drt_rft/final/readable-v1.md': 'reader-1',
    'drt_rft/final.md': 'draft-1',
  }
  const run = makeMaliciousRunSource({
    tree: {
      drt_rft: {
        'final.md': '# 工作稿\n\n审计正文 v-a1\n',
        final: { 'v1.md': '# 审计 v1\n\n审计正文 v-a1\n', 'readable-v1.md': '# 读者版\n\n读者版正文 r1\n' },
      },
    },
    versions,
  })
  const { container } = render(createElement(ResearchFinalTab, stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s-404'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-404/drt_rft/final.md'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    runSource: () => run.source,
  })))
  await flushUi(act)
  // 前置：有读者版时默认看读者版（通用地址回退到最高版读者版）。
  assert.match(container.textContent ?? '', /读者版正文 r1/)
  // 切到审计版（合一单工具栏 SegmentedControl role="tab"）。
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(b => (b.textContent ?? '').includes(zh.finalTabAudit))
  assert.ok(auditTab !== undefined, '必须存在审计版切换页签')
  fireEvent.click(auditTab)
  await flushUi(act)
  assert.match(container.textContent ?? '', /审计正文 v-a1/)
  assert.doesNotMatch(container.textContent ?? '', /读者版正文 r1/)

  // 审计版文件更新 → 一次 watcher 轮询后应出现「重新读取」。
  run.update({ versions: { ...versions, 'drt_rft/final/v1.md': 'audit-2' } })
  await act(async () => { vi.advanceTimersByTime(30_000) })
  await flushUi(act)
  const reloadButton = [...container.querySelectorAll('button')].find(b => b.textContent === zh.finalReload)
  assert.ok(reloadButton !== undefined, '审计版更新后必须提示重新读取（watcher 还在盯审计版）')

  // 重读：watcher 基线必须重设为审计版，而不是被硬编码的 reader 抢回。
  run.calls.length = 0
  fireEvent.click(reloadButton)
  await flushUi(act)
  const versionPaths = run.calls.filter(call => call[0] === 'version').map(call => call[1])
  assert.ok(versionPaths.some(path => path.endsWith('final/v1.md')), `重读必须重设审计版 watcher 基线，实际：${versionPaths.join(', ')}`)
  assert.equal(versionPaths.some(path => path.includes('readable')), false, `watcher 基线不得被 reader 抢回，实际：${versionPaths.join(', ')}`)
})

// 负例留证 2026-11-24：BUG-408——question.md 读失败/空横幅的「重试」错调库文件 reload()。
// 红配方：把两处 onClick 改回 `reload(sessionId)`（adoption 不再重读）。
test('BUG-408 配置：question.md 读失败横幅的重试真正重读 question.md', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_cfg: { 'question.md': '# 恢复后的研究课题\n\n## 研究方法（本次实际采用）\n- 采用：事实核查\n' } },
    fileFaults: { 'drt_cfg/question.md': 'unreadable' },
  })
  const props = stubAs<ResearchStatusTabProps>({
    sessionId: SessionId('s-408'),
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-status'),
    runSource: () => run.source,
    follow: followWithWrite('cfg'),
    revealStatusTab: () => {},
    openFinal: () => {},
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
  })
  const { container } = render(createElement(ResearchStatusTab, props))
  await flushUi(act)
  assert.match(container.textContent ?? '', /读取失败/, '前置：question.md 读失败横幅在路上')

  // 文件恢复：点横幅里的重试（ResearchConfigTab 已于 V5.5 退役，同一不变量由 ResearchStatusTab 守卫）
  run.update({ fileFaults: {} })
  run.calls.length = 0
  const retryButtons = [...container.querySelectorAll('button')].filter(b => b.textContent === zh.retry)
  assert.ok(retryButtons.length > 0, '横幅必须给重试按钮')
  const firstRetry = retryButtons[0]
  assert.ok(firstRetry !== undefined)
  fireEvent.click(firstRetry)
  await flushUi(act)
  assert.ok(run.calls.some(c => c[0] === 'read' && c[1] === 'drt_cfg/question.md'), `重试必须重读 question.md，实际读：${JSON.stringify(run.calls.map(c => c[1]))}`)
  assert.match(container.textContent ?? '', /事实核查/, '重读成功后应显示恢复后的研究问题')
  assert.doesNotMatch(container.textContent ?? '', /读取失败/)
})

// 负例留证 2026-11-24：BUG-424——回执声明 `final.version: 9` 但 final/v9.md 不在场时，状态页
// 仍宣布「报告已交付」（回执只验 schema 不验盘上在场）。红配方：把 receiptDangling 判定删回
// 「receiptArt.state === 'ok' → delivery = deliveryFromReceipt(...)」。
test('BUG-424 状态：回执声明的终稿版本不在场 → 不宣布已交付 + 显性告警', async () => {
  const READINESS = JSON.stringify({ version: 2, readiness: 'PASS', conditional: false, counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } })
  const treeWith = (version: number): TreeDir => ({
    drt_alpha: {
      'question.md': '# Topic\n\nbody\n',
      'leads.md': '# Leads\n\n- lead\n',
      'findings.md': '# Findings\n\n- f\n',
      evidence: { 'e1.md': '# E1\n- claim: x\n' },
      'review.md': '# Review\nreadiness: PASS\n',
      review: { 'readiness.json': READINESS },
      'final.md': '# Draft\n\nbody\n',
      final: { 'v1.md': '# Audit v1\n\nbody\n' },
      'delivered.json': JSON.stringify({
        version: 1,
        slug: 'drt_alpha',
        acceptedAt: '2026-11-24T00:00:00Z',
        gate: { status: 'PASS', exit: 0 },
        final: { version, sha256: 'x' },
        present: { path: `drt_alpha/final/v${version}.md`, version, callId: 'c1' },
      }),
    },
  })
  const renderStatus = (version: number) => {
    const run = makeMaliciousRunSource({ tree: treeWith(version) })
    return render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
      sessionId: SessionId(`s-424-${version}`),
      t: tZh,
      useTabInfo: () => makeTabInfo('sidebar://research-status'),
      useSession: selectorHookOf(emptySession),
      useSessions: selectorHookOf(emptySessions),
      useSessionStatus: selectorHookOf(emptyStatuses),
      openFinal: () => {},
      revealStatusTab: () => {},
      follow: followWithWrite('alpha'),
      runSource: () => run.source,
    })))
  }
  // 正控：版本在场 → 宣布已交付
  const ok = renderStatus(1)
  await flushUi(act)
  assert.ok(ok.container.querySelector('[data-testid="status-delivered-badge"]'), '版本在场时应宣布已交付')
  assert.match(ok.container.querySelector('[data-testid="status-delivered-badge"]')?.textContent ?? '', new RegExp(zh.statusDelivered))
  ok.unmount()
  // 反控：声明版本缺席 → 不得宣布已交付，且要显性告警
  const dangling = renderStatus(9)
  await flushUi(act)
  const text = dangling.container.textContent ?? ''
  assert.equal(dangling.container.querySelector('[data-testid="status-delivered-badge"]'), null, '声明版本不在场时不得宣布已交付')
  assert.match(text, /回执|交付回执/, '必须显性说明回执与盘上不符')
})

// 负例留证 2026-12-05：BUG-622——GraphVersionRail 仅判断 snapshots.length > 0 而非 latestSnapshot !== null，
// 当 plan/v1.md 与 plan.md(v1) 同版本时渲染坏标签「看 vnull 旧图」与空转「看差异」钮。
// 红配方：GraphVersionRail 改回判断 snapshots.length > 0 → 按钮出现「vnull」红。
test('BUG-622 ResearchGraphTab / GraphVersionRail：仅有同版本或超前快照（latestSnapshot=null）时不得渲染「看 vnull 旧图」或空转差异钮', async () => {
  const planV1 = [
    '# Plan — demo',
    '',
    '图版本：v1',
    '',
    '## 节点表',
    '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| W1.1 | — | active | broad-scan | q1 | scout | — | leads.md | ok | 1 | L1 | task-1 |',
  ].join('\n')
  const run = makeMaliciousRunSource({ tree: { drt_g: { 'plan.md': planV1, plan: { 'v1.md': planV1 } } } })
  const { container } = render(createElement(ResearchGraphTab, stubAs<ResearchGraphTabProps>({
    sessionId: SessionId('s-622'),
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-graph'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    openOwner: () => {},
    follow: async function* (_sid, signal): AsyncGenerator<JournalFrame> {
      yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_g/plan.md' } } }] }
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () =>{  resolve() }, { once: true }) })
    },
    runSource: () => run.source,
  })))
  await flushUi(act)
  const buttons = [...container.querySelectorAll('button')].map(b => b.textContent ?? '')
  assert.equal(buttons.some(b => b.includes('vnull')), false, `不得渲染「vnull」按钮: ${JSON.stringify(buttons)}`)
  assert.equal(buttons.includes(zh.graphShowDiff), false, 'latestSnapshot=null 时不得渲染空转「看差异」按钮')
})

test('V7 M9 ResearchStatusTab：静止未交付隐藏脉冲绿点并显性给续跑横幅；恢复 running 恢复安心指示；熔断守卫跨 turn/end 提供一键解锁（D18 只填草稿）', async () => {
  const inserted: string[] = []
  const inputActions = stubAs<NonNullable<ResearchStatusTabProps['inputActions']>>({
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
    insertText: (text: string) => {
      inserted.push(text)
      return true
    },
    setDraft: () => {},
  })
  const makeStatusRun = (sid: string, events: readonly unknown[], running: boolean) => {
    const run = makeMaliciousRunSource({
      tree: {
        drt_m9: {
          'question.md': '# M9 课题\n\n研究运行状态收口\n',
        },
      },
    })
    const statuses: SessionStatusSnapshot = running
      ? new Map([[SessionId(sid), stubAs<SessionStatus>({ running: true })]])
      : new Map()
    return render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
      sessionId: SessionId(sid),
      t: tZh,
      useTabInfo: () => makeTabInfo('sidebar://research-status'),
      useSession: selectorHookOf(emptySession),
      useSessions: selectorHookOf(emptySessions),
      useSessionStatus: selectorHookOf(statuses),
      inputActions,
      openFinal: () => {},
      revealStatusTab: () => {},
      follow: async function* (_target, signal): AsyncGenerator<JournalFrame> {
        yield { kind: 'history', events }
        await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
      },
      runSource: () => run.source,
    })))
  }

  // ① 主会话与队员都静止且未交付：关掉 quietReassurance，渲染 status-paused-banner，点按只预填草稿
  const idleView = makeStatusRun(
    's-m9-idle',
    [toolCall({ name: 'write', callId: 'w-idle', arguments: { file_path: 'drt_m9/question.md' } })],
    false,
  )
  try {
    await flushUi(act)
    assert.equal(idleView.container.querySelector('[data-testid="status-quiet-reassurance"]'), null)
    assert.ok(idleView.container.querySelector('[data-testid="status-paused-banner"]') !== null)
    const continueBtn = idleView.container.querySelector('[data-testid="status-paused-continue-btn"]')
    assert.ok(continueBtn !== null)
    fireEvent.click(continueBtn)
    assert.equal(inserted.length, 1)
    assert.equal(inserted[0], zh.statusPausedContinuePrompt)
  } finally {
    idleView.unmount()
  }

  // ② 主会话恢复 running：恢复 status-quiet-reassurance 并撤掉 paused-banner
  const liveView = makeStatusRun(
    's-m9-live',
    [toolCall({ name: 'write', callId: 'w-live', arguments: { file_path: 'drt_m9/question.md' } })],
    true,
  )
  try {
    await flushUi(act)
    assert.ok(liveView.container.querySelector('[data-testid="status-quiet-reassurance"]') !== null)
    assert.equal(liveView.container.querySelector('[data-testid="status-paused-banner"]'), null)
  } finally {
    liveView.unmount()
  }

  // ③ TOOL_FAILURE_CIRCUIT_OPEN 跨正常 turn/end：保持阻断条并给一键解锁恢复钮（D18 只填草稿）
  inserted.length = 0
  const guardView = makeStatusRun(
    's-m9-guard',
    [
      toolCall({ name: 'write', callId: 'w-guard', arguments: { file_path: 'drt_m9/question.md' } }),
      { type: 'turn/start', seq: 2, time: 1_000, data: { turn: 1 } },
      {
        type: 'tool/result',
        seq: 3,
        time: 2_000,
        data: {
          callId: 'c-fail',
          isError: true,
          message: { role: 'tool', isError: true, content: [{ type: 'text', text: '[TOOL_FAILURE_CIRCUIT_OPEN] web_fetch blocked' }] },
        },
      },
      { type: 'turn/end', seq: 4, time: 3_000, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
    false,
  )
  try {
    await flushUi(act)
    assert.equal(guardView.container.querySelector('[data-testid="status-quiet-reassurance"]'), null)
    assert.ok(guardView.container.querySelector('[data-testid="status-guard-recovery"]') !== null)
    const unlockBtn = guardView.container.querySelector('[data-testid="status-guard-continue-btn"]')
    assert.ok(unlockBtn !== null)
    assert.equal(unlockBtn?.textContent, zh.statusGuardUnlockBtn)
    fireEvent.click(unlockBtn)
    assert.equal(inserted.length, 1)
    assert.equal(inserted[0], zh.statusGuardUnlockPrompt)
  } finally {
    guardView.unmount()
  }

  // ④ PRESENT_PREREQ_UNMET：提交前置未齐应显示专门文案与「补齐后继续推进 →」按钮
  inserted.length = 0
  const prereqView = makeStatusRun(
    's-m9-prereq',
    [
      toolCall({ name: 'write', callId: 'w-prereq', arguments: { file_path: 'drt_m9/question.md' } }),
      {
        type: 'tool/result',
        seq: 2,
        time: 2_000,
        data: {
          callId: 'c-present',
          isError: true,
          message: { role: 'tool', isError: true, content: [{ type: 'text', text: '[PRESENT_PREREQ_UNMET] missing review PASS' }] },
        },
      },
    ],
    false,
  )
  try {
    await flushUi(act)
    const guardEl = prereqView.container.querySelector('[data-testid="status-guard-recovery"]')
    assert.ok(guardEl !== null)
    assert.match(guardEl?.textContent ?? '', new RegExp(zh.statusGuardPresentTitle))
    const continueBtn = prereqView.container.querySelector('[data-testid="status-guard-continue-btn"]')
    assert.ok(continueBtn !== null)
    assert.equal(continueBtn?.textContent, zh.statusGuardPresentBtn)
    fireEvent.click(continueBtn)
    assert.equal(inserted.length, 1)
    assert.equal(inserted[0], zh.statusGuardPresentPrompt)
  } finally {
    prereqView.unmount()
  }
})

// 负例留证 2026-12-20：BUG-887——useStatusFeed 的 danglingReceipt 只在 finalState==='ok' 且
// receiptDeclaredVersionOf 有 version 时检查：缺 final/ 目录、仅 present.path 的回执绕过检查。
test('BUG-887 状态：缺 final/ 目录 / 仅路径回执都算悬空回执，不得宣布已交付', async () => {
  const receipt = (present: Record<string, unknown>) => JSON.stringify({
    version: 1, slug: 'drt_alpha', acceptedAt: '2026-12-01T00:00:00Z',
    gate: { status: 'PASS' }, present: { callId: 'c1', ...present },
  })
  const renderStatus = (tree: TreeDir) => {
    const run = makeMaliciousRunSource({ tree })
    return render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
      sessionId: SessionId('s-887-dangling'),
      t: tZh,
      useTabInfo: () => makeTabInfo('sidebar://research-status'),
      useSession: selectorHookOf(emptySession),
      useSessions: selectorHookOf(emptySessions),
      useSessionStatus: selectorHookOf(emptyStatuses),
      openFinal: () => {},
      revealStatusTab: () => {},
      follow: followWithWrite('alpha'),
      runSource: () => run.source,
    })))
  }
  const noFinalDir = renderStatus({
    drt_alpha: { 'question.md': '# Topic\n\nbody\n', 'delivered.json': receipt({ path: 'drt_alpha/final/v1.md', version: 1 }) },
  })
  await flushUi(act)
  assert.equal(noFinalDir.container.querySelector('[data-testid="status-delivered-badge"]'), null, '缺 final/ 目录不得宣布已交付')
  assert.match(noFinalDir.container.textContent ?? '', /回执|终稿/, '必须显性提示回执/终稿问题')
  noFinalDir.unmount()

  const pathOnly = renderStatus({
    drt_alpha: {
      'question.md': '# Topic\n\nbody\n',
      final: { 'v1.md': '# v1\n' },
      'delivered.json': receipt({ path: 'drt_alpha/final/v9.md' }),
    },
  })
  await flushUi(act)
  assert.equal(pathOnly.container.querySelector('[data-testid="status-delivered-badge"]'), null, '仅路径回执声明 v9 缺席不得宣布交付')
  assert.match(pathOnly.container.textContent ?? '', /回执|终稿/, '路径回执悬空必须显性提示')
  pathOnly.unmount()
})

// 负例留证 2026-12-20：BUG-887——ResearchStatusTab 的 delivered 徽章/hero success/brief 未查
// finalMissing：终稿可用性 store 明确 missing 时仍亮绿。修后徽章消失且显示缺失警告。
test('BUG-887 状态：finalAvailability=missing 时不得亮绿（delivered badge/brief 同判据）', async () => {
  const run = makeMaliciousRunSource({ tree: FULL_VALID_BUNDLE })
  const sid = SessionId('s-887-final-missing')
  const facts = {
    [`${String(sid)}\u0000drt_demo/final/v1.md`]: 'missing' as const,
  }
  const finalAvailability = stubAs<ResearchStatusTabProps['finalAvailability']>({
    getSnapshot: () => facts,
    subscribe: () => () => {},
    ensure: () => {},
    refresh: () => {},
    peek: () => 'missing',
    dispose: () => {},
  })
  const view = render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
    sessionId: sid,
    t: tZh,
    useTabInfo: () => makeTabInfo('sidebar://research-status'),
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    openFinal: () => {},
    revealStatusTab: () => {},
    follow: followWithWrite('demo'),
    runSource: () => run.source,
    finalAvailability,
  })))
  await flushUi(act)
  const text = view.container.textContent ?? ''
  assert.equal(view.container.querySelector('[data-testid="status-delivered-badge"]'), null, '终稿缺失时不得出现绿色已交付徽章')
  assert.match(text, /终稿缺失|盘上的终稿/, '终稿缺失提示必须仍在')
  assert.doesNotMatch(text, /报告已交付成功|研究已完成/, '不得用 packaged 成功文案')
})


// 负例留证 2026-12-21：BUG-906——finalMissing 门控只补了 4 处；useStatusFeed 的 anchors / versionFace /
// deriveSteps 仍以 delivery !== null 为 delivered → 终稿已删盘时步骤条/版本面/anchor 仍说已交付。
test('BUG-906 finalAvailability=missing：useStatusFeed 的 anchors/versionFace/steps 也不得当已交付', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(FULL_VALID_BUNDLE) })
  const sid = SessionId('s-906-final-missing')
  const facts = { [`${String(sid)}\u0000drt_demo/final/v1.md`]: 'missing' as const }
  const finalAvailability = stubAs<ResearchStatusTabProps['finalAvailability']>({
    getSnapshot: () => facts, subscribe: () => () => {}, ensure: () => {}, refresh: () => {}, peek: () => 'missing', dispose: () => {},
  })
  let feed: StatusFeed | null = null
  const getFeed = (): StatusFeed => { assert.ok(feed !== null); return feed }
  function Probe(props: ResearchStatusTabProps): null { feed = useStatusFeed(props); return null }
  const view = render(createElement(Probe, stubAs<ResearchStatusTabProps>({
    sessionId: sid, t: tZh, useTabInfo: () => makeTabInfo('sidebar://research-status'),
    useSession: selectorHookOf(emptySession), useSessions: selectorHookOf(emptySessions), useSessionStatus: selectorHookOf(emptyStatuses),
    openFinal: () => {}, revealStatusTab: () => {}, follow: followWithWrite('demo'), runSource: () => run.source, finalAvailability,
  })))
  await flushUi(act)
  assert.equal(getFeed().delivery?.path, 'drt_demo/final/v1.md', '负控：交付事实仍在（缺失横幅要显示）')
  assert.equal(getFeed().finalMissing, true)
  assert.notEqual(getFeed().anchors.find(a => a.key === 'anchor-2')?.state, 'passed')
  assert.notEqual(getFeed().versionFace?.state, 'delivered')
  assert.notEqual(getFeed().face?.steps.find(s => s.key === 'final')?.state, 'done')
  view.unmount()
})
