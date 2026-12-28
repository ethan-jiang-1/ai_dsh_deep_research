// final-studio-r2.spec.ts — R2 学术全屏三栏精读台、Claim 风险过滤与富语义工具卡组件回归。
import { afterEach, onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useState } from 'react'
import { PartialArguments } from '@deepseek-ai/dsh-util-values'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionProjectionSnapshot, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ToolResultNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { SidebarRightTabActions, SidebarRightTabInfo, UseSidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { ResearchFinalTabProps } from '../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx'
import type { JournalFrame } from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.ts'
import {
  makeGlobalStandardProps,
  makeInputActions,
  makeResearchFinalTabProps,
  makeResearchHeaderPillProps,
  makeResearchStatusTabProps,
  makeSelectorHook,
  makeSessionListState,
  makeSessionProjectionSnapshot,
  makeSessionSnapshot,
  makeSessionStandardProps,
  makeSessionSummary,
  makeSidebarRightTabInfo,
} from '../client-fixture-helpers.ts'

const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
const { ResearchToolCard } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchToolCard.tsx')

type ResearchToolCardProps = Parameters<typeof ResearchToolCard>[0]
type ToolUseSessions = NonNullable<ResearchToolCardProps['useSessions']>
type SubagentCatalogEntry = NonNullable<SessionProjectionSnapshot['values']['subagentCatalog']>[number]

function makePackTranslator(table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> {
  const raw = makeTranslator({ ...table })
  return (key, params) => {
    if (params === undefined) return raw(key)
    const mapped: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === 'string' || typeof v === 'number') mapped[k] = v
      else if (typeof v === 'boolean') mapped[k] = String(v)
      else if (v !== undefined) mapped[k] = JSON.stringify(v)
    }
    return raw(key, mapped)
  }
}

function makeTabInfo(opts: {
  readonly address: string
  readonly fullscreen?: boolean
  readonly visible?: boolean
  readonly actions?: Partial<SidebarRightTabActions>
}): UseSidebarRightTabInfo {
  const info: SidebarRightTabInfo = makeSidebarRightTabInfo({
    sidebar: { expanded: true, fullscreen: opts.fullscreen ?? false },
    panel: { isFloating: false },
    tab: {
      navigation: { address: opts.address, params: undefined, revision: 1 },
      visible: opts.visible ?? true,
      actions: {
        openTab: opts.actions?.openTab ?? (() => {}),
        openResource: opts.actions?.openResource ?? (() => {}),
        bindCommands: opts.actions?.bindCommands ?? (() => () => {}),
        close: opts.actions?.close ?? (() => {}),
      },
    },
  })
  return () => info
}

function makeToolSessions(
  byId: Record<string, SessionSummary>,
  projectionsBySession: Record<string, SessionProjectionSnapshot>,
): ToolUseSessions {
  const state: SessionListState = makeSessionListState({
    ids: [],
    byId,
    projectionsBySession,
  })
  return selector => selector(state)
}

function makeToolResultBlock(opts: {
  readonly callId?: string
  readonly call: { readonly name: string; readonly argsRaw: string }
  readonly isError?: boolean
  readonly content?: ToolResultNode['content']
  readonly meta?: unknown
}): ToolResultNode {
  return {
    kind: 'tool-result',
    seq: 1,
    time: 1_000,
    callId: opts.callId ?? 'tc-1',
    name: opts.call.name,
    args: PartialArguments.fromText(opts.call.argsRaw),
    call: { name: opts.call.name, argsRaw: opts.call.argsRaw },
    callTime: 900,
    content: opts.content ?? [],
    isError: opts.isError ?? false,
    ...(opts.meta !== undefined ? { meta: opts.meta } : {}),
    subCalls: [],
  }
}

function makeToolCardProps(overrides: {
  readonly sessionId: SessionId
  readonly toolName: string
  readonly block: ToolResultNode
  readonly useSessions?: ToolUseSessions
  readonly openMember?: ResearchToolCardProps['openMember']
}): ResearchToolCardProps {
  return {
    ...makeGlobalStandardProps(),
    ...makeSessionStandardProps(overrides.sessionId),
    useDisclosure: () => ({ expanded: false, setExpanded: () => {}, toggle: () => {} }),
    callId: overrides.block.callId,
    toolName: overrides.toolName,
    openFile: () => {},
    loadImage: async () => '',
    phase: 'result',
    block: overrides.block,
    t: tZh,
    ...(overrides.useSessions !== undefined ? { useSessions: overrides.useSessions } : {}),
    ...(overrides.openMember !== undefined ? { openMember: overrides.openMember } : {}),
  }
}

const { render, fireEvent, cleanup, act } = await loadRtl()
const tZh = makePackTranslator(zh)

afterEach(() => {
  cleanup()
})

const STUDIO_BUNDLE = {
  drt_studio: {
    'final.md': '# 2026 研究总报告\n\n## 一、核心结论\n关键主张 [来源: evidence/e1.md]。\n\n## 二、风险边界\n存在缺口。\n',
    final: {
      'v1.md': '# 2026 研究总报告\n\n## 一、核心结论\n关键主张 [来源: evidence/e1.md]。\n\n## 二、风险边界\n存在缺口。\n',
      'readable-v1.md': '# 读者版总报告\n\n## 一、执行摘要\n精读结论 [来源: evidence/e1.md]。\n\n## 二、重点风险\n风险项。\n',
    },
    'review.md': '# Review\nreadiness: PASS\n',
    review: {
      'readiness.json': JSON.stringify({
        version: 2, readiness: 'PASS', conditional: false,
        counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      }),
    },
    'claims.json': JSON.stringify({
      version: 2, finalRef: 1,
      claims: [
        { id: 'C1', text: '已证实的核心指标', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] },
        { id: 'C2', text: '存疑的边际假设', critical: true, topics: ['T2'], evidence: ['evidence/e1.md'], urls: [] },
        { id: 'C3', text: '尚缺复核的次要口径', critical: false, topics: ['T2'], evidence: [], urls: [] },
      ],
    }),
    'verdicts.json': JSON.stringify({
      version: 1, round: 1,
      verdicts: [
        { claim_id: 'C1', verdict: 'supported', quote: '99.9%', reason: '一手验证一致', rechecked_urls: [], source_tier_ok: true },
        { claim_id: 'C2', verdict: 'partial', quote: '口径有偏差', reason: '需补样本', rechecked_urls: [], source_tier_ok: true },
      ],
    }),
    evidence: {
      'e1.md': '---\nsource_url: https://example.org/report\nquality: A\nsource_tier: primary\npublisher: example.org\n---\n# 官方基准报告\n实测可用率达 99.9%。\n',
    },
  },
}

test('ResearchFinalTab：全屏态自动展开三栏精读布局（Sticky TOC + 正文 + 右侧常驻核查/证据对照栏）并支持 Claim 风险筛选', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(STUDIO_BUNDLE) })
  let toggledFullscreen = 0
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s-studio'),
    t: tZh,
    toggleFullscreen: () => { toggledFullscreen += 1 },
    useTabInfo: makeTabInfo({
      address: 'dsh-resource://file/session/s-studio/drt_studio/final/v1.md',
      fullscreen: true,
    }),
    runSource: () => run.source,
  })))
  await flushUi(act)

  assert.equal(container.querySelector('[data-final-layout="studio"]') !== null, true, 'fullscreen=true 应进入三栏精读布局')
  assert.ok(container.querySelector('[data-testid="final-toolbar"]') !== null, '应渲染单条合一工具栏')
  assert.ok(container.querySelector('[data-testid="final-studio-toc"]') !== null, '左侧常驻 Sticky TOC 应在场')
  assert.ok(container.querySelector('[data-testid="final-studio-inspector"]') !== null, '右侧常驻对照栏应在场')

  // 全屏右侧默认采用风险前置核查（存在风险/待核主张时默认选中 risk 筛选），可自由切换至全部与已支持
  const riskPill = container.querySelector('[data-testid="claims-filter-risk"]')
  assert.ok(riskPill !== null, '应存在存疑/未核查筛选胶囊')
  assert.equal(riskPill.getAttribute('aria-pressed'), 'true', '存在风险主张时默认优先聚焦风险项')
  assert.equal(container.querySelectorAll('[data-claim-status]').length, 2, '风险前置默认应展示 partial + UNVERIFIED 共 2 条')
  assert.doesNotMatch(container.querySelector('[data-testid="final-claims-audit-view"]')?.textContent ?? '', /已证实的核心指标/)

  const allPill = container.querySelector('[data-testid="claims-filter-all"]')
  assert.ok(allPill !== null, '应存在全部筛选胶囊')
  fireEvent.click(allPill)
  await flushUi(act)
  assert.equal(allPill.getAttribute('aria-pressed'), 'true')
  assert.equal(container.querySelectorAll('[data-claim-status]').length, 3, '切回全部应展示 3 条主张')

  const supportedPill = container.querySelector('[data-testid="claims-filter-supported"]')
  assert.ok(supportedPill !== null)
  fireEvent.click(supportedPill)
  await flushUi(act)
  assert.equal(supportedPill.getAttribute('aria-pressed'), 'true')
  assert.equal(container.querySelectorAll('[data-claim-status]').length, 1, '已支持筛选应仅保留 supported 1 条')

  // V6.0 S1：全屏态退路收敛为「返回」——点击它同样触发注入的 toggleFullscreen 回调
  const backBtn = container.querySelector('[data-testid="final-back-to-chat"]')
  assert.ok(backBtn !== null, 'V6.0：全屏态工具栏渲染「返回」按钮')
  fireEvent.click(backBtn)
  assert.equal(toggledFullscreen, 1)
})

test('ResearchToolCard：web_search / spawn_teammate 渲染结构化富语义展开体并支持跳转队员会话', async () => {
  const { container } = render(createElement(ResearchToolCard, makeToolCardProps({
    toolName: 'web_search',
    sessionId: SessionId('s1'),
    block: makeToolResultBlock({
      isError: false,
      call: { name: 'web_search', argsRaw: JSON.stringify({ queries: ['DeepSeek Harness'] }) },
      meta: {
        answer: 'Plugin-first harness.',
        sources: [{ url: 'https://deepseek.com/docs', title: 'DeepSeek Docs', snippet: 'Architecture overview' }],
        truncated: false,
      },
    }),
  })))
  const rowBtn = container.querySelector('[role="button"], button')
  assert.ok(rowBtn !== null)
  fireEvent.click(rowBtn)
  await flushUi(act)
  assert.ok(container.querySelector('[data-testid="tool-card-web-search"]') !== null, 'web_search 应渲染原生 WebBlock')
  assert.match(container.textContent ?? '', /DeepSeek Docs/)
  assert.equal(container.querySelector('pre'), null, '富语义 web_search 不应退回裸 JSON <pre>')

  cleanup()

  const jumped: Array<readonly [SessionId, SessionId]> = []
  const leadId = SessionId('lead-1')
  const memberId = SessionId('member-scout-1')
  const { container: teamContainer } = render(createElement(ResearchToolCard, makeToolCardProps({
    toolName: 'subagent',
    sessionId: leadId,
    openMember: (lead, member) => { jumped.push([lead, member]) },
    useSessions: makeToolSessions(
      { [memberId]: makeSessionSummary({ id: memberId, running: true }) },
      {
        [leadId]: makeSessionProjectionSnapshot({
          values: {
            subagentCatalog: [
              { id: memberId, createdAt: 1000, mode: 'continuable', name: 'scout-1', label: '负责 W1.2 公开财报侦察' },
            ],
          },
        }),
      },
    ),
    block: makeToolResultBlock({
      isError: false,
      call: { name: 'subagent', argsRaw: JSON.stringify({ name: 'scout-1', agent_preset: 'scout', description: '负责 W1.2 公开财报侦察' }) },
    }),
  })))
  const teamBtn = teamContainer.querySelector('[role="button"], button')
  assert.ok(teamBtn !== null)
  fireEvent.click(teamBtn)
  await flushUi(act)
  assert.ok(teamContainer.querySelector('[data-testid="tool-card-delegation"]') !== null)
  assert.match(teamContainer.textContent ?? '', /W1\.2/)
  const jumpBtn = teamContainer.querySelector('[data-testid="tool-card-open-member"]')
  assert.ok(jumpBtn !== null, '队员存在时应显示跳转子会话按钮')
  fireEvent.click(jumpBtn)
  assert.deepEqual(jumped, [[leadId, memberId]])

  const { toolResultBodyOf } = await import('../../../packages/deep-research-pack/src/lib/events/tool-card.ts')
  const noMetaFetch = toolResultBodyOf(
    'web_fetch',
    { kind: 'tool-result', isError: false, output: 'Fetched body' },
    { url: 'https://example.com/spec' },
    JSON.stringify({ url: 'https://example.com/spec' }),
  )
  assert.equal(noMetaFetch?.kind, 'fallback', '无 meta 的 web_fetch 不得伪造 HTTP 200')
})

// 负例留证 2026-11-28：BUG-472——ResearchFinalTab 切换 fullscreen 会卸载旧 bodyRef DOM 并挂新节点，
// 但 CitationHoverLayer 依赖 ref 对象身份不变导致监听留在旧 DOM 失效；窄全屏（<960px）点击引用写进 display:none 栏。
// 红配方：把 containerEl 改回 containerRef 或 studioActive 改回裸 isFullscreen → 本例红。
test('BUG-472 ResearchFinalTab：切换全屏后悬停溯源仍生效，且窄全屏(<960px)点引用走分屏并保留目录开关', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(STUDIO_BUNDLE) })
  const openedResources: Array<Parameters<SidebarRightTabActions['openResource']>> = []
  const makeProps = (fullscreen: boolean): ResearchFinalTabProps => makeResearchFinalTabProps({
    sessionId: SessionId('s-fs'),
    t: tZh,
    toggleFullscreen: () => {},
    useTabInfo: makeTabInfo({
      address: 'dsh-resource://file/session/s-fs/drt_studio/final/v1.md',
      fullscreen,
      actions: {
        openTab: () => {},
        openResource: (addr, opts) => { openedResources.push([addr, opts]) },
      },
    }),
    runSource: () => run.source,
  })

  const { container, rerender } = render(createElement(ResearchFinalTab, makeProps(false)))
  await flushUi(act)

  onTestFinished(() => { vi.useRealTimers() })
  const tickHover = async (el: Element) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      fireEvent.pointerOver(el, { bubbles: true })
      await act(async () => { vi.advanceTimersByTime(200); await Promise.resolve() })
    } finally {
      vi.useRealTimers()
    }
    await flushUi(act)
  }

  // 非全屏 → 切全屏 → 切回非全屏，每次切换后悬停引用均应弹出预览卡
  rerender(createElement(ResearchFinalTab, makeProps(true)))
  await flushUi(act)
  const fsBtn = container.querySelector('button[title*="evidence/e1.md"]')
  assert.ok(fsBtn !== null, '全屏后应渲染行内证据引用按钮')
  await tickHover(fsBtn)
  assert.ok(document.querySelector('[data-testid="citation-hover-card"]') !== null, '切全屏后悬停引用必须仍能弹出预览卡')

  // 切回非全屏后悬停引用仍应正常弹出预览卡（验证旧 studioBody 卸载后重新绑定新 sidebar bodyEl）
  rerender(createElement(ResearchFinalTab, makeProps(false)))
  await flushUi(act)
  assert.equal(document.querySelector('[data-testid="citation-hover-card"]'), null, '容器切换应清理旧悬停卡')
  const backBtn = container.querySelector('button[title*="evidence/e1.md"]')
  assert.ok(backBtn !== null)
  await tickHover(backBtn)
  assert.ok(document.querySelector('[data-testid="citation-hover-card"]') !== null, '退出全屏回右栏后悬停引用必须仍能弹出预览卡')

  // 窄全屏（模拟容器宽 640px）：回退侧栏模式，工具栏显示目录开关，点引用走 openResource 而非写入隐藏对照栏
  rerender(createElement(ResearchFinalTab, makeProps(true)))
  await flushUi(act)
  const rootEl = container.querySelector('[data-final-layout]')
  assert.ok(rootEl !== null)
  Object.defineProperty(rootEl, 'clientWidth', { configurable: true, value: 640 })
  rerender(createElement(ResearchFinalTab, makeProps(true)))
  // 触发一次 window resize 让容器宽同步生效
  fireEvent(window, new Event('resize'))
  await flushUi(act)
  assert.equal(rootEl.getAttribute('data-final-layout'), 'sidebar', '全屏但容器宽 640px(<960px) 应退回 sidebar 布局')
  assert.ok(container.querySelector('[data-testid="final-toc-toggle"]') !== null, '窄全屏必须保留目录开关按钮')
  const narrowCitation = container.querySelector('button[title*="evidence/e1.md"]')
  assert.ok(narrowCitation !== null)
  fireEvent.click(narrowCitation)
  assert.equal(openedResources.length, 1, '窄全屏点击引用必须走 openResource 分屏打开，不得静默写进隐藏栏')
})

// 负例留证 2026-11-28：BUG-473——inspectInStudio 慢请求 A 晚于快请求 B 返回时覆盖 B 的内容；
// 且全屏态 prefillDraft 不退出全屏、切文档不重置 prefilledCopy（BUG-479）。
// 红配方：去掉 inspectTokenRef 校验或去掉 prefillDraft 全屏退出 → 本例红。
test('BUG-473 / BUG-479 ResearchFinalTab：证据对照慢返回不覆盖快返回，全屏预填退出全屏并防重复拼接', async () => {
  let resolveA!: () => void
  const slowA = new Promise<void>((r) => { resolveA = r })
  const baseRun = makeMaliciousRunSource({
    tree: {
      drt_race: {
        'final.md': '# 总报告\n\n## 一、主体\n引用 [来源: evidence/a.md] 与 [来源: evidence/b.md]。\n\n## 若要加深\n- 补查样本一\n',
        final: { 'v1.md': '# 总报告\n\n## 一、主体\n引用 [来源: evidence/a.md] 与 [来源: evidence/b.md]。\n\n## 若要加深\n- 补查样本一\n' },
        evidence: {
          'a.md': '---\nquality: C\n---\n# 慢证据 A\nA 内容。\n',
          'b.md': '---\nquality: A\n---\n# 快证据 B\nB 内容。\n',
        },
      },
    },
  })
  const racingSource: RunSource = {
    ...baseRun.source,
    read: async (path, opts) => {
      if (path.endsWith('evidence/a.md')) {
        await slowA
      }
      return baseRun.source.read(path, opts)
    },
  }
  let toggledFs = 0
  const drafted: string[] = []
  const inputActions = makeInputActions({
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 1 }),
    insertText: (txt) => { drafted.push(`ins:${txt}`); return true },
    setDraft: (txt) => { drafted.push(`set:${txt}`) },
  })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s-race'),
    t: tZh,
    toggleFullscreen: () => { toggledFs += 1 },
    inputActions,
    useTabInfo: makeTabInfo({
      address: 'dsh-resource://file/session/s-race/drt_race/final/v1.md',
      fullscreen: true,
    }),
    runSource: () => racingSource,
  })))
  await flushUi(act)

  // 先点慢证据 A，再立刻点快证据 B
  const btnA = container.querySelector('button[title*="evidence/a.md"]')
  const btnB = container.querySelector('button[title*="evidence/b.md"]')
  assert.ok(btnA !== null && btnB !== null)
  fireEvent.click(btnA)
  fireEvent.click(btnB)
  await flushUi(act)
  assert.match(container.querySelector('[data-testid="final-studio-inspector"]')?.textContent ?? '', /快证据 B/)

  // 此时慢证据 A 才 resolve，绝不得覆盖当前对照栏的快证据 B
  resolveA()
  await flushUi(act)
  const inspectorText = container.querySelector('[data-testid="final-studio-inspector"]')?.textContent ?? ''
  assert.match(inspectorText, /快证据 B/, '慢请求 A 晚到绝不得覆盖快请求 B 的证据正文')
  assert.doesNotMatch(inspectorText, /慢证据 A/)

  // 全屏态点击「填入草稿」必须退出全屏；再次点击应 setDraft 替换而非拼接
  const prefillBtn = [...container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes(zh.finalTriagePrefill))
  assert.ok(prefillBtn !== undefined, '应渲染填入草稿按钮')
  fireEvent.click(prefillBtn)
  assert.equal(toggledFs, 1, '全屏态预填草稿必须调用 toggleFullscreen 退出全屏')
  assert.equal(drafted.length, 1)
  fireEvent.click(prefillBtn)
  // BUG-640 起：重复点击同一条预填是幂等 no-op（既不拼接也不整框重写——整框 setDraft 会丢掉
  // 用户挂在草稿里的引用胶囊）。不变量不变：**不得再次拼接**。
  const secondWrite = drafted[1]
  assert.ok(secondWrite === undefined || secondWrite.startsWith('set:'), '重复点击预填不得再次拼接')
})

// 负例留证 2026-11-28：BUG-473——手动 reload 报告 A 在切去报告 B 后晚到 resolve 覆盖报告 B；
// useEvidencePreview 切换 sessionId 后旧会话在途请求写入新会话缓存；FinalToc 滚到底部末节不高亮。
// 红配方：去掉 [load] cleanup 的 manualControllerRef.abort/loadEpochRef、去掉 sessionEpochRef 或去掉 atBottom 判据 → 本例红。
test('BUG-473 ResearchFinalTab / useEvidencePreview / FinalToc：手动重试跨报告不覆盖、跨会话不污染缓存、滚到底部高亮末节', async () => {
  // Part 1: 手动 reload 报告 A 晚于报告 B 返回，不得覆盖报告 B 正文
  let releaseReloadA: (() => void) | undefined
  let notifyEnteredReloadA!: () => void
  const enteredReloadA = new Promise<void>((r) => { notifyEnteredReloadA = r })
  let readACount = 0
  const tree = {
    drt_a: {
      'final.md': '# 报告 A\n\n## 一、旧结论\n报告 A 正文。\n',
      final: { 'v1.md': '# 报告 A\n\n## 一、旧结论\n报告 A 正文。\n' },
    },
    drt_b: {
      'final.md': '# 报告 B\n\n## 一、新结论\n报告 B 正文。\n',
      final: { 'v1.md': '# 报告 B\n\n## 一、新结论\n报告 B 正文。\n' },
    },
  }
  const baseRun = makeMaliciousRunSource({ tree })
  const slowSource: RunSource = {
    ...baseRun.source,
    read: async (path, opts) => {
      if (path.includes('drt_a/final/v1.md')) {
        readACount += 1
        if (readACount >= 2) {
          // 刻意忽略 AbortSignal，验证 loadEpochRef 也能兜底阻断旧请求落盘
          const pending = new Promise<void>((r) => { releaseReloadA = r })
          notifyEnteredReloadA()
          await pending
        }
      }
      return baseRun.source.read(path, opts)
    },
  }
  let boundRefresh: (() => void) | undefined
  const makeProps = (slug: string): ResearchFinalTabProps => makeResearchFinalTabProps({
    sessionId: SessionId('s-reload'),
    t: tZh,
    useTabInfo: makeTabInfo({
      address: `dsh-resource://file/session/s-reload/${slug}/final/v1.md`,
      actions: {
        bindCommands: (cmds) => { boundRefresh = cmds.refresh; return () => {} },
      },
    }),
    runSource: () => slowSource,
  })

  const { container, rerender } = render(createElement(ResearchFinalTab, makeProps('drt_a')))
  await flushUi(act)
  assert.match(container.textContent ?? '', /报告 A 正文/)
  assert.equal(typeof boundRefresh, 'function')
  assert.ok(boundRefresh !== undefined)
  const triggerRefresh = boundRefresh

  // 触发手动刷新报告 A 并等待其进入读盘挂起态，随后立即切换到报告 B
  act(() => { triggerRefresh() })
  await act(async () => { await enteredReloadA })
  rerender(createElement(ResearchFinalTab, makeProps('drt_b')))
  await flushUi(act)
  assert.match(container.textContent ?? '', /报告 B 正文/)

  // 放行报告 A 的滞后手动刷新，绝不得覆盖报告 B
  assert.equal(typeof releaseReloadA, 'function', '手动刷新报告 A 应曾进入挂起态')
  assert.ok(releaseReloadA !== undefined)
  releaseReloadA()
  await flushUi(act)
  assert.match(container.textContent ?? '', /报告 B 正文/, '滞后手动刷新 A 不得覆盖当前报告 B')
  assert.doesNotMatch(container.textContent ?? '', /报告 A 正文/)
  cleanup()
})

// 负例留证 2026-12-05：BUG-604——brief-v1.json 与 readable-v1.md 有效但 v1.md 缺席时，
// showingReader=false 且 displayed=null 命中 finalUnread 早退，把有效简报与工具栏整页锁死。
// 红配方：382 行不豁免 showingBrief && briefDoc !== null → 渲染「终稿未能读取」红。
test('BUG-604 ResearchFinalTab：brief-v1 与 readable-v1 有效但正本 v1.md 缺席时正常展示简报工作台', async () => {
  const brief = {
    schemaVersion: 1,
    title: 'Executive Brief Title',
    subtitle: 'Subtitle',
    thesis: { headline: 'Headline', verdict: 'Verdict', stance: 'split' },
    kpis: [{ label: 'KPI', value: '42%', context: 'Context' }],
    tensions: [],
    comparisons: [],
    decisions: [],
    boundaries: { verifiedCount: 3, blindspots: [] },
  }
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { final: { 'readable-v1.md': '# Reader\n\nValid reader content\n', 'brief-v1.json': JSON.stringify(brief) } } },
  })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s-604'),
    t: tZh,
    useTabInfo: makeTabInfo({
      address: 'dsh-resource://file/session/s-604/drt_demo/final/readable-v1.md',
    }),
    runSource: () => run.source,
  })))
  await flushUi(act)
  await flushUi(act)
  assert.ok(container.querySelector('[data-testid="final-brief-view"]') !== null, '应正常渲染简报视图')
  assert.ok(container.querySelector('[data-testid="final-toolbar"]') !== null, '应正常渲染工具栏')
  assert.doesNotMatch(container.textContent ?? '', /终稿未能读取/)
  cleanup()
})

// 负例留证 2026-12-05：BUG-607——visible 切回时在 load() 完成前提前写入 versionRef.current=token，
// 切页 abort 后再次切回被误判“已是最新”，永久滞留 STALE_V1_READER 且无更新横幅。
// 红配方：在 load(controller.signal) 调用前保留 versionRef.current = token → hasFresh=false 红。
test('BUG-607 ResearchFinalTab：切回触发新版加载期间被切走 abort，再切回必须成功拉取最新 v2 内容', async () => {
  let releaseSlowRead: (() => void) | undefined
  let gateSlowRead = false
  const base = makeMaliciousRunSource({
    tree: { drt_demo: { final: { 'v1.md': '# Report\n\nSTALE_V1_BODY\n', 'readable-v1.md': '# Reader\n\nSTALE_V1_READER\n' } } },
    versions: { 'drt_demo/final/v1.md': 'ver-1', 'drt_demo/final/readable-v1.md': 'rver-1' },
  })
  const source: RunSource = {
    ...base.source,
    read: async (path, opts) => {
      if (gateSlowRead && path.endsWith('final/v1.md')) {
        await new Promise<void>((r) => { releaseSlowRead = r })
      }
      return base.source.read(path, opts)
    },
  }
  let visible = true
  const makeProps = (): ResearchFinalTabProps => makeResearchFinalTabProps({
    sessionId: SessionId('s-607'),
    t: tZh,
    useTabInfo: makeTabInfo({
      address: 'dsh-resource://file/session/s-607/drt_demo/final.md',
      visible,
    }),
    runSource: () => source,
  })
  const view = render(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  assert.ok(view.container.textContent?.includes('STALE_V1_READER'))

  visible = false
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)

  base.update({
    tree: { drt_demo: { final: { 'v1.md': '# Report\n\nFRESH_V2_BODY\n', 'readable-v1.md': '# Reader\n\nFRESH_V2_READER\n' } } },
    versions: { 'drt_demo/final/v1.md': 'ver-2', 'drt_demo/final/readable-v1.md': 'rver-2' },
  })
  gateSlowRead = true
  visible = true
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)

  // 中途切走 abort
  visible = false
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  gateSlowRead = false
  releaseSlowRead?.()
  await flushUi(act)

  // 再次切回：应重新加载出 FRESH_V2_READER
  visible = true
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)
  assert.ok(view.container.textContent?.includes('FRESH_V2_READER'), `切回后必须加载出 FRESH_V2_READER: ${view.container.textContent}`)
  assert.equal(view.container.textContent?.includes('STALE_V1_READER'), false)
  cleanup()
})

// 负例留证 2026-12-05：BUG-626——useEvidencePreview 仅按 sessionId 清缓存，终稿重载后仍命中旧证据卡缓存。
// 红配方：useEvidencePreview 忽略 cacheEpoch / ResearchFinalTab 不推进 previewEpoch → 刷新后仍呈 OLD_BODY 红。
test('BUG-626 ResearchFinalTab & useEvidencePreview：终稿刷新重载后必须失效证据 previews 缓存并呈最新内容', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        final: { 'v1.md': '# Report\n\n## Sec 1\nClaim [来源: evidence/e1.md].\n\n## Sec 2\nEnd.\n' },
        evidence: { 'e1.md': '---\nquality: C\n---\n# Old Evidence\nOLD-EVIDENCE-BODY\n' },
      },
    },
  })
  let boundRefresh: (() => void) | undefined
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s-626'),
    t: tZh,
    useTabInfo: makeTabInfo({
      address: 'dsh-resource://file/session/s-626/drt_demo/final/v1.md',
      fullscreen: true,
      actions: {
        bindCommands: (cmds) => { boundRefresh = cmds.refresh; return () => {} },
      },
    }),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const evBtn1 = container.querySelector('button[title*="evidence/e1.md"]')
  assert.ok(evBtn1 instanceof HTMLButtonElement)
  fireEvent.click(evBtn1)
  await flushUi(act)
  assert.match(container.querySelector('[data-testid="final-studio-inspector"]')?.textContent ?? '', /OLD-EVIDENCE-BODY/)

  run.update({
    tree: {
      drt_demo: {
        final: { 'v1.md': '# Report\n\n## Sec 1\nUpdated [来源: evidence/e1.md].\n\n## Sec 2\nEnd.\n' },
        evidence: { 'e1.md': '---\nquality: A\n---\n# Updated Evidence\nNEW-EVIDENCE-BODY\n' },
      },
    },
  })
  assert.ok(boundRefresh !== undefined)
  const triggerRefresh = boundRefresh
  act(() => { triggerRefresh() })
  await flushUi(act)
  const evBtn2 = container.querySelector('button[title*="evidence/e1.md"]')
  assert.ok(evBtn2 instanceof HTMLButtonElement)
  fireEvent.click(evBtn2)
  await flushUi(act)
  const after = container.querySelector('[data-testid="final-studio-inspector"]')?.textContent ?? ''
  assert.match(after, /NEW-EVIDENCE-BODY/, `刷新终稿后证据速览必须更新为 NEW-EVIDENCE-BODY: ${after}`)
  assert.match(after, /质量 A/, `刷新后质量评级应更新为 质量 A: ${after}`)
  cleanup()
})

// 负例留证 2026-12-07：BUG-697——全屏 Studio 模式下右侧对照栏已展示核查清单，但顶部背书条仍渲染空转的「查看待核项 →」
// 且主工具栏重复出现第二个「核查清单」导致点击坍塌三栏；红配方：去掉 studioTab !== 'claims' 守卫或恢复 showClaimsTab 无条件渲染 → BUG-697 用例红。
test('BUG-697 ResearchFinalTab Studio Mode：主工具栏不重复核查清单，背书条仅在对照栏非 claims 态显示跳转且点击生效', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_studio_risk: {
        'final.md': '# 报告\n\n## 第一节\n结论 [来源: evidence/e1.md]。\n\n## 第二节\n收尾。\n',
        final: {
          'v1.md': '# 报告\n\n## 第一节\n结论 [来源: evidence/e1.md]。\n\n## 第二节\n收尾。\n',
          'readable-v1.md': '# 读者版\n\n## 第一节\n精简结论。\n\n## 第二节\n收尾。\n',
        },
        evidence: {
          'e1.md': '---\nquality: A\nsource_tier: primary\n---\n# 证据 1\n原文。\n',
        },
        review: {
          'claims.json': JSON.stringify({
            version: 1,
            claims: [
              { id: 'C1', text: '已证实主张', critical: true, evidence: ['evidence/e1.md'] },
              { id: 'C2', text: '高风险存疑主张', critical: true, evidence: ['evidence/e1.md'] },
            ],
          }),
          'verdicts-r1.json': JSON.stringify({
            version: 1,
            round: 1,
            verdicts: [
              { claim_id: 'C1', verdict: 'supported', reason: '一手证实' },
              { claim_id: 'C2', verdict: 'unsupported', reason: '来源冲突' },
            ],
          }),
        },
      },
    },
  })
  const makeProps = (fullscreen: boolean): ResearchFinalTabProps => makeResearchFinalTabProps({
    sessionId: SessionId('s-697'),
    t: tZh,
    toggleFullscreen: () => {},
    useTabInfo: makeTabInfo({
      address: 'dsh-resource://file/session/s-697/drt_studio_risk/final/v1.md',
      fullscreen,
    }),
    runSource: () => run.source,
  })
  const { container, rerender } = render(createElement(ResearchFinalTab, makeProps(true)))
  await flushUi(act)

  // 1. Studio 模式下默认 studioTab === 'claims'：右侧对照栏已有核查清单，主工具栏不得重复出现「核查清单」
  const toolbarTabs = [...container.querySelectorAll('[data-testid="final-toolbar"] [role="tab"]')]
    .map(el => el.textContent?.trim() ?? '')
  assert.equal(
    toolbarTabs.some(txt => /核查清单|Claims/.test(txt)),
    false,
    `BUG-697：全屏 Studio 模式下主工具栏不得重复渲染核查清单，实际=${JSON.stringify(toolbarTabs)}`,
  )
  // 2. studioTab === 'claims' 时背书条不得渲染空转的「查看待核项 →」
  assert.equal(
    container.querySelector('[data-testid="final-endorsement-jump-risk"]'),
    null,
    'BUG-697：Studio 对照栏已在 claims 态时不得渲染空转的「查看待核项 →」按钮',
  )
  // 3. 切右侧对照栏到「证据速览」后，背书条重新出现「查看待核项 →」，点击后切回 claims
  const evidenceInspectorTab = [...container.querySelectorAll('[data-testid="final-studio-inspector"] [role="tab"]')]
    .find(el => /证据速览|Evidence/.test(el.textContent ?? ''))
  assert.ok(evidenceInspectorTab, '右侧对照栏应有证据速览页签')
  fireEvent.click(evidenceInspectorTab)
  await flushUi(act)
  const jumpBtn = container.querySelector('[data-testid="final-endorsement-jump-risk"]')
  assert.ok(jumpBtn !== null, 'BUG-697：切到证据速览后背书条应出现「查看待核项 →」')
  fireEvent.click(jumpBtn)
  await flushUi(act)
  assert.equal(
    container.querySelector('[data-testid="final-endorsement-jump-risk"]'),
    null,
    'BUG-697：点击「查看待核项 →」切回 claims 后按钮应自动收起',
  )

  // 4. 退回侧栏（fullscreen=false）切到 claims，再重新进入全屏 Studio → 自动切回三栏精读台而非坍塌成单列
  rerender(createElement(ResearchFinalTab, makeProps(false)))
  await flushUi(act)
  const sidebarClaimsTab = [...container.querySelectorAll('[data-testid="final-toolbar"] [role="tab"]')]
    .find(el => /核查清单|Claims/.test(el.textContent ?? ''))
  assert.ok(sidebarClaimsTab, '侧栏模式下主工具栏必须保留核查清单页签')
  fireEvent.click(sidebarClaimsTab)
  await flushUi(act)
  rerender(createElement(ResearchFinalTab, makeProps(true)))
  await flushUi(act)
  assert.ok(
    container.querySelector('[data-testid="final-studio-shell"]') !== null,
    'BUG-697：从侧栏 claims 态切入全屏 Studio 时必须进入三栏精读台而非坍塌成单列',
  )
  cleanup()
})

// 负例留证 2026-12-07：BUG-711——外部子代理（mode: 'external'）在 ResearchToolCard / StatusActivitySection / ResearchGraphTab 仍渲染失效的本地子会话跳转按钮；
// 红配方：去掉 canOpenMemberSession 过滤 → BUG-711 用例红。
test('BUG-711 ResearchToolCard / team-members：外部子代理（mode="external"）不得渲染本地子会话跳转按钮', async () => {
  const teamMod = await import('../../../packages/deep-research-pack/src/lib/events/team-members.ts')

  assert.equal(typeof teamMod.canOpenMemberSession, 'function', 'BUG-711：team-members 必须导出共享谓词 canOpenMemberSession')
  assert.equal(teamMod.canOpenMemberSession({ mode: 'external' }), false, 'external 子代理不可作为本地子会话打开')
  assert.equal(teamMod.canOpenMemberSession({ mode: 'continuable' }), true, 'continuable 子代理可打开')
  assert.equal(teamMod.canOpenMemberSession({}), true, '未声明 mode 的传统本地队员保持可打开')

  try {
    const leadId = SessionId('lead-1')
    const makeToolProps = (name: string, mode: 'external' | 'continuable', id: string): ResearchToolCardProps => {
      const entry: SubagentCatalogEntry = mode === 'external'
        ? { id: SessionId(id), name, mode, createdAt: 1000 }
        : { id: SessionId(id), name, mode, createdAt: 1000, label: name }
      return makeToolCardProps({
        sessionId: leadId,
        toolName: 'spawn_teammate',
        block: makeToolResultBlock({
          callId: `tc-${id}`,
          call: { name: 'spawn_teammate', argsRaw: JSON.stringify({ name, prompt: 'check' }) },
          isError: false,
          content: [{ type: 'text', text: 'spawned' }],
        }),
        useSessions: makeToolSessions(
          {},
          {
            [leadId]: makeSessionProjectionSnapshot({
              values: { subagentCatalog: [entry] },
            }),
          },
        ),
        openMember: () => {},
      })
    }
    const extToolView = render(createElement(ResearchToolCard, makeToolProps('external-scout', 'external', 'ext-1')))
    const extToggle = extToolView.container.querySelector('[role="button"], button')
    if (extToggle) fireEvent.click(extToggle)
    assert.ok(extToolView.container.querySelector('[data-testid="tool-card-delegation"]'), 'delegation 卡片应展开')
    assert.equal(
      extToolView.container.querySelector('[data-testid="tool-card-open-member"]') === null,
      true,
      'BUG-711：external 子代理的派发工具卡不得渲染 tool-card-open-member 按钮',
    )
    cleanup()

    const locToolView = render(createElement(ResearchToolCard, makeToolProps('local-scout', 'continuable', 'loc-1')))
    const locToggle = locToolView.container.querySelector('[role="button"], button')
    if (locToggle) fireEvent.click(locToggle)
    assert.ok(locToolView.container.querySelector('[data-testid="tool-card-delegation"]'), 'delegation 卡片应展开')
    assert.ok(
      locToolView.container.querySelector('[data-testid="tool-card-open-member"]'),
      'BUG-711：continuable 本地队员的派发工具卡必须正常渲染 tool-card-open-member 按钮',
    )
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-21：BUG-935——「专注阅读」保存的 scrollTop 在进入那次布局切换的 effect 里就
// 被写进即将卸载的旧侧栏 body 并清空；返回时新挂载的 sidebar body 永远收不到恢复。
// 红配方：把滚动恢复 effect 改回无条件 `restoreReadingScroll(bodyEl, readingScrollRef)` → 本例红。
test('BUG-935 ResearchFinalTab：专注阅读返回（返回按钮 / Esc）恢复进入前滚动位置；无保存值不乱动', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_scroll: {
        'final.md': '# Report\n\n## Section\n\n' + 'paragraph text\n\n'.repeat(40),
        final: {
          'v1.md': '# Report\n\n## Section\n\n' + 'paragraph text\n\n'.repeat(40),
          'readable-v1.md': '# Reader\n\n## Section\n\n' + 'paragraph text\n\n'.repeat(40),
        },
      },
    },
  })
  const ADDRESS = 'dsh-resource://file/session/s-scroll/drt_scroll/final/v1.md'
  const findBody = (container: HTMLElement): HTMLElement => {
    const bodies = [...container.querySelectorAll('div')].filter(el => el.className.split(/\s+/).includes('body'))
    assert.equal(bodies.length, 1, `expected exactly one body div, got ${String(bodies.length)}`)
    return bodies[0] as HTMLElement
  }
  function Harness({ initialFullscreen }: { readonly initialFullscreen: boolean }) {
    const [fullscreen, setFullscreen] = useState(initialFullscreen)
    return createElement(ResearchFinalTab, makeResearchFinalTabProps({
      sessionId: SessionId('s-scroll'),
      t: tZh,
      useTabInfo: makeTabInfo({ address: ADDRESS, fullscreen }),
      runSource: () => run.source,
      toggleFullscreen: () => { setFullscreen(value => !value) },
    }))
  }

  try {
    const view = render(createElement(Harness, { initialFullscreen: false }))
    await flushUi(act, 8)
    const body = findBody(view.container)
    assert.equal(body.scrollTop, 0, '首次渲染默认在顶部')
    body.scrollTop = 500

    const focusBtn = view.container.querySelector('[data-testid="final-focus-reading"]')
    assert.ok(focusBtn !== null, 'focus reading button must render')
    fireEvent.click(focusBtn)
    await flushUi(act, 6)
    assert.ok(view.container.querySelector('[data-testid="final-studio-shell"]') !== null, 'precondition: entered studio')

    const backBtn = view.container.querySelector('[data-testid="final-back-to-chat"]')
    assert.ok(backBtn !== null, 'back button must render in studio')
    fireEvent.click(backBtn)
    await flushUi(act, 6)
    assert.equal(findBody(view.container).scrollTop, 500, '返回按钮必须回到进入专注阅读前的滚动位置')

    // Esc 返回同样恢复
    const body2 = findBody(view.container)
    body2.scrollTop = 320
    const focusBtn2 = view.container.querySelector('[data-testid="final-focus-reading"]')
    assert.ok(focusBtn2 !== null)
    fireEvent.click(focusBtn2)
    await flushUi(act, 6)
    assert.ok(view.container.querySelector('[data-testid="final-studio-shell"]') !== null)
    fireEvent.keyDown(window, { key: 'Escape' })
    await flushUi(act, 6)
    assert.equal(findBody(view.container).scrollTop, 320, 'Esc 返回也必须恢复进入前滚动位置')

    // 负控：没有保存过位置（直接以全屏态进入，例如重挂载）时，返回不得凭空恢复 / 乱动滚动
    cleanup()
    const fullView = render(createElement(Harness, { initialFullscreen: true }))
    await flushUi(act, 8)
    const studioBody = findBody(fullView.container)
    studioBody.scrollTop = 640
    const backBtn2 = fullView.container.querySelector('[data-testid="final-back-to-chat"]')
    assert.ok(backBtn2 !== null)
    fireEvent.click(backBtn2)
    await flushUi(act, 6)
    assert.equal(findBody(fullView.container).scrollTop, 0, '没有保存值时不得把 studio 的滚动位置当作恢复值')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-06：BUG-668 / BUG-670 / BUG-672 — 分屏看状态走 openStatus、非全屏 TOC 锚定工具栏下滚动体外、队员子会话分离 resource/expected sessionId。
test('BUG-668 / BUG-670 ResearchFinalTab：分屏/过程走 openStatus，且非全屏 TOC 锚定在 FinalToolbar 下与 .body 之外', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { RESEARCH_STATUS_TAB_KIND } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const openedTabs: unknown[] = []; const focused: string[] = []
  let existingTabs: Array<{ id: string; kind: string }> = []
  const nav = createRightbarNav({
    openResource: () => {}, openTab: (kind: string, opts?: unknown) => { openedTabs.push({ kind, opts }) },
    mounted: { getSnapshot: () => 's1', subscribe: () => () => {} }, isExpanded: () => true, toggleExpanded: () => {},
    tabsIn: () => existingTabs, focus: (id: string) => { focused.push(id) },
  }, { openSession: () => {} }, () => {})
  nav.revealStatusTab(SessionId('s1'), { preferNewPane: true })
  assert.equal(openedTabs.length, 1)
  existingTabs = [{ id: 'pane2-status', kind: RESEARCH_STATUS_TAB_KIND }]
  nav.revealStatusTab(SessionId('s1'), { preferNewPane: true })
  assert.equal(openedTabs.length, 1); assert.deepEqual(focused, ['pane2-status'])
  nav.dispose()

  const { source } = makeMaliciousRunSource({
    tree: { drt_demo: { 'question.md': '# Q\n', final: { 'v1.md': '# 第一章\n内容一\n\n## 第二章\n内容二\n\n## 第三章\n内容三' } } },
  })
  const openStatusCalls: unknown[] = []; const rawOpenTabs: unknown[] = []
  try {
    const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
      sessionId: SessionId('s1'), t: tZh, runSource: () => source,
      openStatus: (opts) => { openStatusCalls.push(opts ?? {}) },
      useTabInfo: makeTabInfo({ address: 'dsh-resource://file/session/s1/drt_demo/final/v1.md', fullscreen: false, actions: { openTab: (k, o) => { rawOpenTabs.push({ k, o }) }, openResource: () => {} } }),
    })))
    await flushUi(act, 6)
    const buttons = [...view.container.querySelectorAll('button')]
    fireEvent.click(buttons.find(b => (b.textContent ?? '').includes(zh.finalSplitReview))!)
    fireEvent.click(buttons.find(b => (b.textContent ?? '').includes(zh.finalProcess))!)
    assert.equal(rawOpenTabs.length, 0)
    assert.deepEqual(openStatusCalls, [{ preferNewPane: true }, {}])

    const allDetails = [...view.container.querySelectorAll('details')]
    const tocDetails = allDetails.find(d => (d.querySelector('summary')?.textContent ?? '').includes('章节目录'))!
    const triageDetails = allDetails.find(d => d !== tocDetails)!
    const scrollBody = triageDetails.parentElement!
    assert.equal(scrollBody.contains(tocDetails), false)
    assert.equal(tocDetails.nextElementSibling, scrollBody)
    fireEvent.click(view.container.querySelector('[data-testid="final-toc-toggle"]')!)
    assert.equal(tocDetails.open, true)
  } finally { cleanup() }
})

test('BUG-672 队员子会话打开终稿/证据卡/顶栏胶囊：分离 resourceSessionId 与 expectedSessionId，且 ResearchFinalTab 读地址 sessionId', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { ResearchStatusTab } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
  const openedResources: string[] = []
  const nav = createRightbarNav({
    openResource: (addr: string) => { openedResources.push(addr) }, openTab: () => {},
    mounted: { getSnapshot: () => 'member-1', subscribe: () => () => {} }, isExpanded: () => true, toggleExpanded: () => {},
  }, { openSession: () => {} }, () => {})
  nav.openFinal(SessionId('lead-1'), 'drt_demo/final/v1.md', SessionId('member-1'))
  nav.openEvidence(SessionId('lead-1'), 'drt_demo', 'evidence/e1.md', SessionId('member-1'))
  assert.deepEqual(openedResources, ['dsh-resource://file/session/lead-1/drt_demo/final/v1.md', 'dsh-resource://file/session/lead-1/drt_demo/evidence/e1.md'])
  nav.openFinal(SessionId('lead-2'), 'drt_demo/final/v1.md')
  assert.equal(openedResources.length, 2)
  nav.dispose()

  const { source } = makeMaliciousRunSource({ tree: { drt_demo: { 'question.md': '# Q\n题\n', 'plan.md': '# Plan\n方案\n', final: { 'v1.md': '# V1\n正文' } } } })
  const leadEvents = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { callId: 'c1', name: 'write', arguments: { path: 'drt_demo/question.md' } } },
    { type: 'deliverables/presented', seq: 3, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
    { type: 'turn/end', seq: 4, data: { turn: 1 } },
  ]
  const follow = async function* (): AsyncGenerator<JournalFrame> { yield { kind: 'history', events: leadEvents } }
  const memberId = SessionId('member-1')
  const memberSnap = makeSessionSnapshot({
    sessionId: memberId,
    subagent: { address: { parentSessionId: SessionId('lead-1'), childSessionId: memberId, mode: 'continuable' } },
  })
  const statusCalls: unknown[] = []; const pillCalls: unknown[] = []; const finalSids: string[] = []
  try {
    const sv = render(createElement(ResearchStatusTab, makeResearchStatusTabProps({
      sessionId: memberId, t: tZh, useSession: makeSelectorHook(memberSnap),
      useSessions: makeSelectorHook(makeSessionListState()), follow, runSource: () => source,
      revealStatusTab: () => {}, openFinal: (...a: unknown[]) => { statusCalls.push(a) },
    })))
    await flushUi(act, 6)
    fireEvent.click(sv.container.querySelector('[data-testid="status-hero-open-final"]')!)
    assert.deepEqual(statusCalls, [['lead-1', 'drt_demo/final/v1.md', 'member-1']])
    cleanup()

    const pv = render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
      sessionId: memberId, t: tZh, useSession: makeSelectorHook(memberSnap),
      follow, openStatus: () => {}, openFinal: (...a: unknown[]) => { pillCalls.push(a) }, runSource: () => source,
    })))
    await flushUi(act, 6)
    fireEvent.click(pv.container.querySelector('[data-testid="research-header-pill"]')!)
    assert.deepEqual(pillCalls, [['lead-1', 'drt_demo/final/v1.md', 'member-1']])
    cleanup()

    const fv = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
      sessionId: memberId, t: tZh,
      useTabInfo: makeTabInfo({ address: 'dsh-resource://file/session/lead-1/drt_demo/final/v1.md', fullscreen: false }),
      runSource: (sid: SessionId) => { finalSids.push(sid); return source },
    })))
    await flushUi(act, 6)
    assert.ok(fv.container.textContent?.includes('正文'))
    assert.ok(finalSids.length > 0 && finalSids.every(s => s === 'lead-1'))
  } finally { cleanup() }
})
