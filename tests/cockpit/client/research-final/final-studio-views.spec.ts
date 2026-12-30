// final-studio-views.spec.ts — Studio 三栏精读台、ClaimsAuditView、FinalToc、CitationHoverLayer、useEvidencePreview 与 BriefView 回归。
// Wave C2 零流失整合：合入 final-studio-r2（不含 ResearchToolCard 与 BUG-672）/ final-studio-sub / brief-view /
// final-evidence 中终稿与引用悬停相关用例。
import { afterEach, onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useState } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SidebarRightTabActions, SidebarRightTabInfo, UseSidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import type { BriefDocument } from '../../../../packages/deep-research-pack/src/lib/run/brief-schema.ts'
import type { ClaimAuditRow, ClaimsAuditSummary } from '../../../../packages/deep-research-pack/src/lib/run/claims-verdicts.ts'
import type { EvidencePreviewEntry, EvidencePreviewSummary } from '../../../../packages/deep-research-pack/src/lib/run/evidence-preview.ts'
import type { ArtifactState, RunSource } from '../../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { ResearchFinalTab, type ResearchFinalTabProps } from '../../../../packages/deep-research-pack/src/client/research-final/index.ts'
import { deckHtmlLabelsOf } from '../../../../packages/deep-research-pack/src/client/research-final/index.ts'
import { CitationHoverLayer } from '../../../../packages/deep-research-pack/src/client/research-final/index.ts'
import { FinalToc } from '../../../../packages/deep-research-pack/src/client/research-final/index.ts'
import { useEvidencePreview } from '../../../../packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts'
import {
  briefNoticeKeyOf,
  buildFinalBars,
  fetchWatchVersion,
  resolveLoadedView,
  shouldShowStudioToc,
} from '../../../../packages/deep-research-pack/src/client/research-final/brief-status.ts'
import { extractNextVersionPriorities } from '../../../../packages/deep-research-pack/src/lib/run/rerun-triage.ts'
import { flushUi, loadRtl, makeMaliciousRunSource, type TreeDir } from '../../client-dom-helpers.ts'
import {
  makeDomRect,
  makeInputActions,
  makeInputState,
  makeMemoryRunSource,
  makeResearchFinalTabProps,
  makeSelectorHook,
  makeSessionId,
  makeSidebarRightTabInfo,
} from '../../client-fixture-helpers.ts'

const { render, fireEvent, cleanup, act } = await loadRtl()
const tZh: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String((zh as Readonly<Record<string, string>>)[key]), params)
const tEn: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String((en as Readonly<Record<string, string>>)[key]), params)

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})


// ── 1. final-studio-r2 (Studio 精读台) ──
function makeR2TabInfo(opts: {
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
    useTabInfo: makeR2TabInfo({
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
    useTabInfo: makeR2TabInfo({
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
    useTabInfo: makeR2TabInfo({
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
    useTabInfo: makeR2TabInfo({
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
    useTabInfo: makeR2TabInfo({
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
    useTabInfo: makeR2TabInfo({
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
    useTabInfo: makeR2TabInfo({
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
    useTabInfo: makeR2TabInfo({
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
      useTabInfo: makeR2TabInfo({ address: ADDRESS, fullscreen }),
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
  const { createRightbarNav } = await import('../../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { RESEARCH_STATUS_TAB_KIND } = await import('../../../../packages/deep-research-pack/src/client/contract/keys.ts')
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
      useTabInfo: makeR2TabInfo({ address: 'dsh-resource://file/session/s1/drt_demo/final/v1.md', fullscreen: false, actions: { openTab: (k, o) => { rawOpenTabs.push({ k, o }) }, openResource: () => {} } }),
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


// ── 2. final-studio-sub ──

function makeClaimRow(overrides: Partial<ClaimAuditRow> & Pick<ClaimAuditRow, 'claimId' | 'text' | 'status'>): ClaimAuditRow {
  return {
    critical: false,
    topics: [],
    evidence: [],
    reason: null,
    quote: null,
    recheckedUrls: [],
    sourceTierOk: null,
    ...overrides,
  }
}

function makeClaimsSummary(overrides: Partial<ClaimsAuditSummary> & Pick<ClaimsAuditSummary, 'rows'>): ClaimsAuditSummary {
  const rows = overrides.rows
  return {
    claimsState: overrides.claimsState ?? 'ok',
    verdictsState: overrides.verdictsState ?? 'ok',
    counts: overrides.counts ?? {
      total: rows.length,
      supported: rows.filter(r => r.status === 'supported').length,
      partial: rows.filter(r => r.status === 'partial').length,
      unsupported: rows.filter(r => r.status === 'unsupported').length,
      insufficient: rows.filter(r => r.status === 'insufficient').length,
      unverified: rows.filter(r => r.status === 'UNVERIFIED').length,
      critical: rows.filter(r => r.critical).length,
    },
    rows,
  }
}

function makePreviewSummary(overrides: Partial<EvidencePreviewSummary> & Pick<EvidencePreviewSummary, 'cardName' | 'title'>): EvidencePreviewSummary {
  return {
    sourceUrl: null,
    retrievedAt: null,
    quality: null,
    sourceTier: null,
    publisher: null,
    lens: null,
    excerptLines: [],
    ...overrides,
  }
}


// 负例留证 2026-11-28：BUG-472——CitationHoverLayer 滚动不收起、点击 onOpenSplit 不收起、docKey 切换不收起、
// 卡片高度硬编码 210 导致高卡贴底压住原链接或溢出视口，且缺少 role="region" 与键盘焦点续留。
// 红配方：去掉 scroll/onOpenSplit 收起或把 useLayoutEffect 实测改回硬编码 210 → 本例红。
test('BUG-472 CitationHoverLayer：滚动/分屏打开/切文档即时收起，高卡贴底向上翻转不遮挡链接且支持焦点续留', async () => {
  const summary: EvidencePreviewSummary = {
    cardName: 'e1.md',
    title: '长摘录证据卡',
    quality: 'A',
    sourceTier: 'primary',
    sourceUrl: 'https://example.org/doc',
    publisher: 'example.org',
    lens: 'official',
    retrievedAt: '2026-11-28',
    excerptLines: ['摘录一', '摘录二', '摘录三'],
  }
  const host = document.createElement('div')
  const citeBtn = document.createElement('button')
  citeBtn.type = 'button'
  citeBtn.setAttribute('title', 'evidence/e1.md')
  citeBtn.textContent = 'e1'
  citeBtn.getBoundingClientRect = (): DOMRect => makeDomRect({ x: 80, y: 620, width: 60, height: 20 })
  host.appendChild(citeBtn)
  document.body.appendChild(host)

  const prevHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.getAttribute?.('data-testid') === 'citation-hover-card' ? 320 : 0
    },
  })

  try {
    const openedSplit: string[] = []
    const makeLayer = (docKey: string) => createElement(CitationHoverLayer, {
      containerEl: host,
      docKey,
      loadPreview: async () => ({ state: 'ok' as const, summary }),
      getCached: () => ({ state: 'ok' as const, summary }),
      onOpenSplit: (rel) => { openedSplit.push(rel) },
      t: tZh,
    })

    onTestFinished(() => { vi.useRealTimers() })
    const tickTimers = async (trigger: () => void, ms = 200) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        trigger()
        await act(async () => { vi.advanceTimersByTime(ms); await Promise.resolve() })
      } finally {
        vi.useRealTimers()
      }
      await flushUi(act)
    }

    const { rerender } = render(makeLayer('final/v1.md'))
    await tickTimers(() => fireEvent.pointerOver(citeBtn, { bubbles: true }), 200)

    const card = document.querySelector('[data-testid="citation-hover-card"]')
    assert.ok(card instanceof HTMLElement, '悬停后应弹出预览卡')
    assert.equal(card.getAttribute('role'), 'region', '悬停卡应使用 role="region" 支持无障碍与焦点进入')
    const topPx = Number.parseFloat(card.style.top)
    assert.ok(topPx + 320 <= 620, `高卡片底边(${topPx + 320})不得压住触发链接顶部(620)`)
    assert.ok(topPx >= 12, `高卡片顶边(${topPx})不得超出视口上边距`)

    const splitBtn = card.querySelector('[data-testid="citation-hover-open-split"]')
    assert.ok(splitBtn !== null)
    await tickTimers(() => {
      fireEvent.focusOut(citeBtn, { bubbles: true })
      fireEvent.focus(splitBtn)
    }, 180)
    assert.ok(document.querySelector('[data-testid="citation-hover-card"]') !== null, '焦点移入卡片后不应自动关闭')

    fireEvent.click(splitBtn)
    assert.deepEqual(openedSplit, ['evidence/e1.md'])
    assert.equal(document.querySelector('[data-testid="citation-hover-card"]'), null, '点击 onOpenSplit 后卡片必须立即收起')

    await tickTimers(() => fireEvent.pointerOver(citeBtn, { bubbles: true }), 200)
    assert.ok(document.querySelector('[data-testid="citation-hover-card"]') !== null)
    fireEvent.scroll(host)
    assert.equal(document.querySelector('[data-testid="citation-hover-card"]'), null, '滚动正文容器必须立即收起卡片')

    await tickTimers(() => fireEvent.pointerOver(citeBtn, { bubbles: true }), 200)
    assert.ok(document.querySelector('[data-testid="citation-hover-card"]') !== null)
    rerender(makeLayer('final/readable-v1.md'))
    await flushUi(act)
    assert.equal(document.querySelector('[data-testid="citation-hover-card"]'), null, 'docKey 切换文档必须立即收起卡片')
  } finally {
    if (prevHeight !== undefined) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', prevHeight)
    else Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight')
    host.remove()
  }
})

// 负例留证 2026-11-28：BUG-473——useEvidencePreview 切换 sessionId 后旧会话在途请求写入新会话缓存；
// FinalToc 滚到底部末节不高亮。
// 红配方：去掉 sessionEpochRef 或去掉 FinalToc atBottom 判据 → 本例红。
test('BUG-473 useEvidencePreview / FinalToc：跨会话不污染缓存，滚到底部高亮末节', async () => {
  let releaseOldSession: (() => void) | undefined
  let markOldReadStarted: (() => void) | undefined
  const oldReadStarted = new Promise<void>((r) => { markOldReadStarted = r })
  let oldReadSignal: AbortSignal | undefined
  const oldRun = makeMaliciousRunSource({
    tree: { drt_x: { evidence: { 'e1.md': '---\nquality: C\n---\n# 旧会话证据\n旧正文。\n' } } },
  })
  const newRun = makeMaliciousRunSource({
    tree: { drt_x: { evidence: { 'e1.md': '---\nquality: A\n---\n# 新会话证据\n新正文。\n' } } },
  })
  const sources: Record<string, RunSource> = {
    'sess-old': {
      ...oldRun.source,
      read: async (p, o) => {
        oldReadSignal = o.signal
        markOldReadStarted?.()
        await new Promise<void>((r) => { releaseOldSession = r })
        return oldRun.source.read(p, o)
      },
    },
    'sess-new': newRun.source,
  }
  let api: ReturnType<typeof useEvidencePreview> | undefined
  function Harness({ sid }: { sid: SessionId }) {
    api = useEvidencePreview({
      sessionId: sid,
      getBundleDir: () => 'drt_x',
      runSource: id => sources[id]!,
    })
    return null
  }
  const hookView = render(createElement(Harness, { sid: SessionId('sess-old') }))
  assert.ok(api !== undefined)
  const oldPromise = api.loadPreview('evidence/e1.md')
  await oldReadStarted
  hookView.rerender(createElement(Harness, { sid: SessionId('sess-new') }))
  await flushUi(act)
  assert.equal(oldReadSignal?.aborted, true, '切换会话应中止旧会话在途证据预览请求')
  releaseOldSession?.()
  await oldPromise
  assert.equal(api.getCached('evidence/e1.md'), undefined, '旧会话在途请求完成后不得污染新会话缓存')
  const fresh = await api.loadPreview('evidence/e1.md')
  assert.equal(fresh.state, 'ok')
  if (fresh.state === 'ok') assert.equal(fresh.summary.title, '新会话证据')
  cleanup()

  const scroller = document.createElement('div')
  scroller.getBoundingClientRect = (): DOMRect => makeDomRect({ x: 0, y: 0, width: 500, height: 300 })
  const h1 = document.createElement('h1'); h1.textContent = '标题一'
  h1.getBoundingClientRect = (): DOMRect => makeDomRect({ x: 0, y: -180, width: 500, height: 30 })
  const h2 = document.createElement('h2'); h2.textContent = '末节标题'
  h2.getBoundingClientRect = (): DOMRect => makeDomRect({ x: 0, y: 160, width: 500, height: 30 })
  scroller.appendChild(h1)
  scroller.appendChild(h2)
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 600 })
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 300 })
  Object.defineProperty(scroller, 'scrollTop', { configurable: true, writable: true, value: 300 })
  document.body.appendChild(scroller)

  try {
    const tocView = render(createElement(FinalToc, {
      markdown: '# 标题一\n\n## 末节标题\n',
      bodyEl: scroller,
      mode: 'sticky',
      t: tZh,
    }))
    await flushUi(act)
    const buttons = [...tocView.container.querySelectorAll('button')]
    assert.equal(buttons.length, 2)
    assert.equal(buttons[1]?.getAttribute('data-toc-active'), 'true', '滚动到底部时应高亮最后一个可见章节')
  } finally {
    scroller.remove()
  }
})

test('useEvidencePreview：卸载/切会话中止在途请求且不缓存瞬态 unreadable 错', async () => {
  const seenSignals: AbortSignal[] = []
  let failRead = true
  let readAttempts = 0
  const baseRun = makeMaliciousRunSource({
    tree: { drt_x: { evidence: { 'e1.md': '---\nquality: A\n---\n# 恢复证据\n内容。\n' } } },
  })
  const source: RunSource = {
    ...baseRun.source,
    list: (dir, opts) => {
      if (opts?.signal !== undefined) seenSignals.push(opts.signal)
      return baseRun.source.list(dir, opts)
    },
    read: async (p, opts) => {
      if (opts.signal !== undefined) seenSignals.push(opts.signal)
      readAttempts += 1
      if (failRead) throw new Error('transient network error')
      return baseRun.source.read(p, opts)
    },
  }
  let api: ReturnType<typeof useEvidencePreview> | undefined
  function Harness({ sid }: { sid: SessionId }) {
    api = useEvidencePreview({
      sessionId: sid,
      getBundleDir: () => 'drt_x',
      runSource: () => source,
    })
    return null
  }
  const view = render(createElement(Harness, { sid: SessionId('s1') }))
  assert.ok(api !== undefined)

  // 1) 瞬态 unreadable 不缓存，下次不传 forceRetry 也能重试恢复
  const first = await api.loadPreview('evidence/e1.md')
  assert.equal(first.state, 'unreadable')
  assert.equal(api.getCached('evidence/e1.md'), undefined, '瞬态 unreadable 不得写入缓存')
  failRead = false
  const second = await api.loadPreview('evidence/e1.md')
  assert.equal(second.state, 'ok')
  assert.equal(readAttempts, 2, '第二次调用应真正重新读取而非命中错误缓存')

  // 2) 卸载时中止在途请求信号
  const pendingSignalCountBefore = seenSignals.length
  const stalledSource: RunSource = {
    ...baseRun.source,
    list: (_dir, opts) => new Promise((_resolve, reject) => {
      if (opts?.signal !== undefined) {
        seenSignals.push(opts.signal)
        opts.signal.addEventListener('abort', () => { reject(new Error('aborted')) }, { once: true })
      }
    }),
  }
  let unmountApi: ReturnType<typeof useEvidencePreview> | undefined
  function UnmountHarness() {
    unmountApi = useEvidencePreview({
      sessionId: SessionId('s2'),
      getBundleDir: () => 'drt_x',
      runSource: () => stalledSource,
    })
    return null
  }
  const uView = render(createElement(UnmountHarness))
  assert.ok(unmountApi !== undefined)
  const pending = unmountApi.loadPreview('evidence/e1.md')
  await flushUi(act)
  assert.ok(seenSignals.length > pendingSignalCountBefore, '应将 AbortSignal 传给 openRun/list')
  const inflightSignal = seenSignals[seenSignals.length - 1]
  assert.equal(inflightSignal?.aborted, false)
  uView.unmount()
  assert.equal(inflightSignal?.aborted, true, '卸载时应中止在途证据预览请求')
  const settledAfterUnmount = await pending
  assert.equal(settledAfterUnmount.state, 'unreadable')
  view.unmount()
})

test('EXP-031/037/039 useEvidencePreview / FinalToolbar / ClaimsAuditView / FinalFollowupFooter：支持裸 e1.md、draft 焦点、重复 key 安全', async () => {
  const { FinalToolbar } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const { ClaimsAuditView } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const { FinalFollowupFooter } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')

  const run = makeMaliciousRunSource({
    tree: { drt_x: { evidence: { 'e1.md': '---\nsource_url: https://example.org/a\nquality: A\nsource_tier: primary\nlens: arch\n---\n# 证据一\n正文。\n' } } },
  })
  let previewApi: ReturnType<typeof useEvidencePreview> | undefined
  function PreviewHarness() {
    previewApi = useEvidencePreview({ sessionId: SessionId('s1'), getBundleDir: () => 'drt_x', runSource: () => run.source })
    return null
  }
  render(createElement(PreviewHarness))
  assert.ok(previewApi !== undefined)
  const bare = await previewApi.loadPreview('e1.md')
  assert.equal(bare.state, 'ok', 'EXP-031: 裸文件名 e1.md 在 Studio 预览中须归一为 evidence/e1.md 并成功加载')
  if (bare.state === 'ok') assert.equal(bare.summary.title, '证据一')
  cleanup()

  // EXP-037: view === 'draft' 时 SegmentedControl 至少有一个 tab 处于 aria-selected="true" 与 tabIndex=0
  const tb = render(createElement(FinalToolbar, {
    displayedPath: 'final.md',
    view: 'draft',
    showingReader: false,
    hasReader: false,
    hasAudit: true,
    claimsCount: 1,
    stateText: tZh('workingDraft'),
    stateWarn: false,
    draftToggleLabel: tZh('viewVersion', { version: '1' }),
    isFullscreen: false,
    onChangeView: () => {},
    onToggleDraft: () => {},
    onToggleToc: () => {},
    onOpenSplitStatus: () => {},
    onOpenProcess: () => {},
    t: tZh,
  }))
  const tabs = [...tb.container.querySelectorAll('[role="tab"]')]
  assert.ok(tabs.some(tab => tab.getAttribute('aria-selected') === 'true' && tab.getAttribute('tabindex') === '0'),
    'EXP-037: view="draft" 时工具栏 SegmentedControl 不得全部取消选中或全部 tabIndex=-1')
  cleanup()

  // EXP-039: duplicate claimId / duplicate evidence ref / duplicate priority string 不触发 React key 冲突警告
  const errors: string[] = []
  const origError = console.error
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(' ')) }
  try {
    render(createElement('div', null,
      createElement(ClaimsAuditView, {
        summary: makeClaimsSummary({
          claimsState: 'ok',
          verdictsState: 'ok',
          counts: { total: 2, supported: 1, partial: 1, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
          rows: [
            makeClaimRow({ claimId: 'C1', text: 'A', status: 'supported', critical: true, evidence: ['evidence/e1.md', 'evidence/e1.md'], reason: null, quote: null }),
            makeClaimRow({ claimId: 'C1', text: 'B', status: 'partial', critical: false, evidence: [], reason: 'dup id', quote: null }),
          ],
        }),
        onOpenEvidence: () => {},
        onRetry: () => {},
        t: tZh,
      }),
      createElement(FinalFollowupFooter, {
        priorities: ['补官方一手数据源', '补官方一手数据源'],
        triageRows: [],
        canPrefill: false,
        prefilledCopy: null,
        onPrefill: () => {},
        t: tZh,
      }),
    ))
    await flushUi(act)
  } finally {
    console.error = origError
    cleanup()
  }
  assert.equal(errors.some(msg => /same key|unique "key"/i.test(msg)), false, `EXP-039: 重复项不得触发 React key 冲突: ${errors.join(' | ')}`)
})

// 负例留证 2026-12-04：BUG-548——ClaimsAuditView useEffect 依赖 [summary?.rows] 导致轮询重置筛选；红配方：依赖改回 [summary?.rows] → BUG-548 用例红。
// 负例留证 2026-12-04：BUG-555——FinalToolbar Export HTML 无图标文字标签，575px 右栏折两行；红配方：去掉 .exportHtmlLabel display:none → BUG-555 用例红。
test('BUG-548 & BUG-555 ClaimsAuditView / FinalToolbar：同会话核查过滤不因轮询重置、切换docKey重置、575px单行导出按钮不折行', async () => {
  const { ClaimsAuditView } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const { FinalToolbar } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')

  const makeSummary = (ver = '1'): ClaimsAuditSummary => makeClaimsSummary({
    claimsState: 'ok',
    verdictsState: 'ok',
    counts: { total: 2, supported: 1, partial: 1, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
    rows: [
      makeClaimRow({ claimId: `C1-${ver}`, text: 'A', status: 'supported', critical: true, evidence: [], reason: null, quote: null }),
      makeClaimRow({ claimId: `C2-${ver}`, text: 'B', status: 'partial', critical: false, evidence: [], reason: 'gap', quote: null }),
    ],
  })

  const view = render(createElement(ClaimsAuditView, {
    docKey: 's1:drt_a',
    summary: makeSummary('1'),
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  // V5.5 风险前置：含风险主张时默认选中 risk；用户手动切到 supported 后轮询不得清零
  assert.equal(view.container.querySelector('[data-testid="claims-filter-risk"]')?.getAttribute('aria-pressed'), 'true')
  const supportedFilterBtn = view.container.querySelector('[data-testid="claims-filter-supported"]')
  assert.ok(supportedFilterBtn !== null)
  fireEvent.click(supportedFilterBtn)
  assert.equal(view.container.querySelector('[data-testid="claims-filter-supported"]')?.getAttribute('aria-pressed'), 'true')

  // 模拟后台 30s 轮询返回新 summary 引用但同 docKey
  view.rerender(createElement(ClaimsAuditView, {
    docKey: 's1:drt_a',
    summary: makeSummary('2'),
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  assert.equal(
    view.container.querySelector('[data-testid="claims-filter-supported"]')?.getAttribute('aria-pressed'),
    'true',
    'BUG-548：同 docKey 轮询刷新不得清零用户选中的核查筛选胶囊',
  )

  // 切换 docKey 时按新文档默认筛选重置（含风险→risk，零风险→all）
  view.rerender(createElement(ClaimsAuditView, {
    docKey: 's2:drt_b',
    summary: makeSummary('3'),
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  assert.equal(
    view.container.querySelector('[data-testid="claims-filter-risk"]')?.getAttribute('aria-pressed'),
    'true',
    'BUG-548：切换 docKey 必须重置核查筛选至新文档默认态（含风险为 risk）',
  )
  view.rerender(createElement(ClaimsAuditView, {
    docKey: 's3:drt_c',
    summary: {
      claimsState: 'ok',
      verdictsState: 'ok',
      counts: { total: 1, supported: 1, partial: 0, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
      rows: [{ claimId: 'C1-4', text: 'A', status: 'supported', critical: true, topics: [], evidence: [], reason: null, quote: null, recheckedUrls: [], sourceTierOk: null }],
    },
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  assert.equal(
    view.container.querySelector('[data-testid="claims-filter-all"]')?.getAttribute('aria-pressed'),
    'true',
    'BUG-548：切换零风险 docKey 必须重置核查筛选至 all',
  )
  cleanup()

  // BUG-555：FinalToolbar 导出 HTML 按钮带 aria-label + Tooltip 友好的独立标签类，CSS 在 <=680px 下收起导出文字
  const tb = render(createElement(FinalToolbar, {
    displayedPath: 'final/brief-v1.json',
    view: 'brief',
    showingBrief: true,
    showingReader: false,
    hasBrief: true,
    hasReader: true,
    hasAudit: true,
    claimsCount: 5,
    stateText: 'v1 · 简报',
    stateWarn: false,
    draftToggleLabel: null,
    isFullscreen: false,
    showTocToggle: false,
    onChangeView: () => {},
    onToggleDraft: () => {},
    onToggleToc: () => {},
    onOpenSplitStatus: () => {},
    onOpenProcess: () => {},
    onExportHtml: () => {},
    onToggleFullscreen: () => {},
    t: tZh,
  }))
  const exportBtn = tb.container.querySelector('[data-testid="final-export-html"]')
  assert.ok(exportBtn)
  assert.equal(exportBtn.getAttribute('aria-label'), zh.finalExportHtml, 'BUG-555：窄栏收起文字后导出 HTML 按钮必须保留完整 aria-label')
  assert.ok(exportBtn.querySelector('svg'), 'BUG-555：导出 HTML 按钮须包含下载图标以支持窄宽图标态')
})

// 负例留证 2026-12-04：BUG-543/BUG-546 回归——brief-status 纯辅助函数直测：5 种 briefState 分支穷尽映射为提示键，
// brief 视图自动隐藏 Studio 大纲且 brief 缺失/损坏时从 brief 视图退回读者版，联合 watch 版本涵盖 primary 与 brief，横幅包含可访问降级提示。
test('brief-status：完备故障降级提示键、Studio大纲判定、失效视图退出、联合版本探测与横幅装配', async () => {
  assert.equal(briefNoticeKeyOf('ok'), null)
  assert.equal(briefNoticeKeyOf('absent'), null)
  assert.equal(briefNoticeKeyOf('empty'), 'finalBriefEmptyFallback')
  assert.equal(briefNoticeKeyOf('invalid'), 'finalBriefInvalidFallback')
  assert.equal(briefNoticeKeyOf('unreadable'), 'finalBriefReadFailedFallback')
  const bogusState: string = 'bogus'
  assert.throws(() => briefNoticeKeyOf(bogusState as ArtifactState), /Unexpected union member: bogus/)

  assert.equal(shouldShowStudioToc(true, '## A\n\n## B'), false)
  assert.equal(shouldShowStudioToc(false, '## Single'), false)
  assert.equal(shouldShowStudioToc(false, '## A\n\n## B'), true)

  const sampleBrief: BriefDocument = {
    schemaVersion: 1,
    title: 'Brief',
    subtitle: '',
    thesis: { headline: '', verdict: '', stance: 'split', confidenceNote: '' },
    kpis: [],
    tensions: [],
    comparisons: [],
    decisions: [],
    boundaries: { verifiedCount: 0, reviewRounds: 0, tierBreakdown: '', blindspots: [], nextPriorities: [] },
  }
  assert.equal(resolveLoadedView(true, 'brief', sampleBrief), 'brief')
  assert.equal(resolveLoadedView(true, 'brief', null), 'reader')
  assert.equal(resolveLoadedView(false, 'reader', sampleBrief), 'brief')
  assert.equal(resolveLoadedView(false, 'reader', null), 'reader')

  const watchCalls: string[] = []
  const version = await fetchWatchVersion(
    {
      ...makeMemoryRunSource(),
      version: async (path) => {
        watchCalls.push(path)
        return path.endsWith('/brief-v1.json')
          ? { ok: true as const, value: 'v2' }
          : { ok: true as const, value: 'v1' }
      },
    },
    '/tmp/run',
    'final_report.md',
    'brief-v1.json',
    new AbortController().signal,
  )
  assert.deepEqual(watchCalls, ['/tmp/run/final_report.md', '/tmp/run/brief-v1.json'])
  assert.equal(version, 'v1|v2')

  const versionWithMissingBrief = await fetchWatchVersion(
    {
      ...makeMemoryRunSource(),
      version: async path => (
        path.endsWith('/brief-v1.json')
          ? { ok: false as const, reason: 'missing' as const }
          : { ok: true as const, value: 'v1' }
      ),
    },
    '/tmp/run',
    'final_report.md',
    'brief-v1.json',
    new AbortController().signal,
  )
  assert.equal(versionWithMissingBrief, 'v1|missing')

  const bars = buildFinalBars({
    stale: true,
    noticeKey: null,
    briefState: 'invalid',
    briefName: 'brief-v1.json',
    reviewNoticeKey: null,
    reviewDetail: null,
    t: tZh,
  })
  assert.deepEqual(bars.map(bar => bar.key), ['stale', 'brief-notice'])
  const briefNoticeBar = bars[1]
  assert.ok(briefNoticeBar !== undefined)
  assert.equal(briefNoticeBar.alert, true)
  assert.ok(briefNoticeBar.text.includes('brief-v1.json'))
})

// 负例留证 2026-12-04：BUG-564——finalToolbarMetaOf 在 showingBrief=true 时误压制 decisionNotice，导致降级/重跑原因提示横幅在简报视图消失。
// 负例留证 2026-12-04：BUG-578——ClaimsAuditView 把 verdicts 的 absent/unreadable/invalid/empty 全部塌陷为缺失文案且无重试按钮。
test('BUG-564 & BUG-578 FinalToolbar / ClaimsAuditView：简报模式保留 decisionNotice，verdicts 故障分状态提示并提供重试按钮', async () => {
  const { finalToolbarMetaOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const { ClaimsAuditView } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')

  const legacyNotice: string = 'fallback-version'
  const briefMeta = finalToolbarMetaOf({
    view: 'reader',
    showingBrief: true,
    showingReader: false,
    showingDraft: false,
    hasReader: true,
    fallback: false,
    versions: 1,
    hasDraft: false,
    shownVersion: 1,
    reviewVerdict: 'pass',
    decisionNotice: legacyNotice as Parameters<typeof finalToolbarMetaOf>[0]['decisionNotice'],
    t: tZh,
  })
  assert.ok(briefMeta.noticeKey !== null, 'BUG-564：showingBrief=true 时不得吞掉 decisionNotice')

  const cases: ReadonlyArray<readonly [ArtifactState, string]> = [
    ['absent', zh.finalVerdictsMissing],
    ['unreadable', zh.finalVerdictsUnreadable],
    ['invalid', zh.finalVerdictsInvalid],
    ['empty', zh.finalVerdictsEmpty],
  ]
  for (const [verdictsState, expectedText] of cases) {
    assert.ok(expectedText, `缺少 ${verdictsState} 文案键`)
    let retried = 0
    const view = render(createElement(ClaimsAuditView, {
      summary: makeClaimsSummary({
        claimsState: 'ok',
        verdictsState,
        counts: { total: 1, supported: 0, partial: 0, unsupported: 0, insufficient: 0, unverified: 1, critical: 1 },
        rows: [
          makeClaimRow({ claimId: 'C1', text: 'Claim 1', status: 'UNVERIFIED', critical: true, evidence: [], reason: null, quote: null }),
        ],
      }),
      onOpenEvidence: () => {},
      onRetry: () => { retried += 1 },
      t: tZh,
    }))
    const warn = view.container.querySelector('[class*="claimsWarn"]')
    assert.ok(warn, `${verdictsState} 应渲染 verdicts 警告栏`)
    assert.ok(warn.textContent?.includes(expectedText), `BUG-578：${verdictsState} 必须显示对应文案，实际=${warn.textContent}`)
    const retryBtn = [...warn.querySelectorAll('button')].find(b => b.textContent === zh.retry)
    assert.ok(retryBtn, `BUG-578：${verdictsState} 警告栏应内联提供重试按钮`)
    fireEvent.click(retryBtn)
    assert.equal(retried, 1)
    cleanup()
  }
})

// 负例留证 2026-12-07：BUG-692——CitationHoverLayer 直接 createPortal 到 document.body 但缺 data-window-drag-exclude，
// 且定位未读取 --dsh-frame-top-clearance（macOS 48px 顶栏安全区）。
test('BUG-692 CitationHoverLayer：Body Portal 浮卡必须挂 data-window-drag-exclude 并避让 --dsh-frame-top-clearance', async () => {
  const prevClearance = document.documentElement.style.getPropertyValue('--dsh-frame-top-clearance')
  const prevInnerHeight = window.innerHeight
  document.documentElement.style.setProperty('--dsh-frame-top-clearance', '48px')
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 220 })

  const host = document.createElement('div')
  const trigger = document.createElement('button')
  trigger.type = 'button'
  trigger.setAttribute('title', 'evidence/e1.md')
  trigger.textContent = 'e1'
  trigger.getBoundingClientRect = (): DOMRect => makeDomRect({ x: 120, y: 80, width: 40, height: 20 })
  host.appendChild(trigger)
  document.body.appendChild(host)

  const cachedEntry: EvidencePreviewEntry = {
    state: 'ok',
    summary: makePreviewSummary({
      cardName: 'evidence/e1.md',
      title: '证据一',
      sourceUrl: 'https://example.org/e1',
      quality: 'A',
      sourceTier: 'primary',
      publisher: 'UN',
      excerptLines: ['摘要行'],
    }),
  }

  try {
    render(createElement(CitationHoverLayer, {
      containerEl: host,
      docKey: 's1:drt_x',
      loadPreview: async () => cachedEntry,
      getCached: () => cachedEntry,
      onOpenSplit: () => {},
      t: tZh,
    }))
    await act(async () => {
      fireEvent.focusIn(trigger)
      await new Promise(r => setTimeout(r, 200))
    })
    const card = document.querySelector('[data-testid="citation-hover-card"]')
    assert.ok(card instanceof HTMLElement, '聚焦引用按钮后应渲染 CitationHoverLayer 卡片')
    assert.equal(card.hasAttribute('data-window-drag-exclude'), true, 'BUG-692：直接 portal 至 document.body 的浮卡必须挂 data-window-drag-exclude')
    const topPx = Number.parseFloat(card.style.top)
    assert.ok(Number.isFinite(topPx) && topPx >= 60, `BUG-692：--dsh-frame-top-clearance=48px 时浮卡 top(${topPx}) 不得侵入 48px+12px 顶栏安全区`)
  } finally {
    cleanup()
    host.remove()
    if (prevClearance === '') document.documentElement.style.removeProperty('--dsh-frame-top-clearance')
    else document.documentElement.style.setProperty('--dsh-frame-top-clearance', prevClearance)
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: prevInnerHeight })
  }
})

// 负例留证 2026-12-07：BUG-710——移动端（<768px）终稿工具栏仍渲染无效的「双栏对照」与重复全屏图标，返回按钮误称「返回对话分屏」；红配方：去掉 FinalToolbar isCompactViewport 分支 → BUG-710 用例红。
test('BUG-710 FinalToolbar：移动端（isCompactViewport）隐藏死按钮双栏对照与重复全屏图标，并返回诚实「← 返回对话」文案', async () => {
  const { FinalToolbar } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const view = render(createElement(FinalToolbar, {
    displayedPath: 'final/brief-v1.json',
    view: 'brief',
    showingBrief: true,
    showingReader: false,
    hasBrief: true,
    hasReader: false,
    hasAudit: true,
    claimsCount: 3,
    stateText: '简报版 v1',
    stateWarn: false,
    draftToggleLabel: null,
    isFullscreen: true,
    isCompactViewport: true,
    onChangeView: () => {},
    onToggleDraft: () => {},
    onToggleToc: () => {},
    onOpenSplitStatus: () => {},
    onOpenProcess: () => {},
    onToggleFullscreen: () => {},
    t: tZh,
  }))
  try {
    const splitBtn = view.container.querySelector(`button[aria-label="${zh.finalSplitReview}"]`)
    assert.equal(splitBtn === null, true, 'BUG-710：移动端窄视口不得渲染无法分屏的死按钮「双栏对照」')
    const dupFsBtn = view.container.querySelector('[data-testid="final-fullscreen-toggle"]')
    assert.equal(dupFsBtn === null, true, 'BUG-710：移动端自动全屏已有返回对话按钮，不得并排重复渲染全屏切换图标')
    const backBtn = view.container.querySelector('[data-testid="final-back-to-chat"]')
    assert.ok(backBtn, '移动端必须保留返回对话主按钮')
    assert.doesNotMatch(backBtn.textContent ?? '', /分屏|split/i, `BUG-710：移动端返回按钮不得误称「分屏」，实际：${backBtn.textContent}`)
    assert.match(backBtn.textContent ?? '', /返回对话/, '移动端返回按钮应诚实显示「← 返回对话」')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-07：BUG-714——ResearchFinalTab 以容器宽 rootWidth < 768 冒充视口移动端判定，
// 导致 1440px 桌面分屏右栏（~647px）隐藏「分屏看状态」；红配方：把 isCompactViewport 改回 rootWidth < 768 → BUG-714 用例红。
test('BUG-714 ResearchFinalTab：1440px 桌面窄分屏容器（647px）仍渲染「分屏看状态」，仅真实视口 < 768px 才收起', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_split: {
        final: { 'v1.md': '# 审计\n正文\n', 'readable-v1.md': '# 读者版\n正文\n' },
      },
    },
  })
  interface RectMethodDescriptor {
    readonly configurable?: boolean
    readonly enumerable?: boolean
    readonly writable?: boolean
    readonly value: (this: HTMLElement) => DOMRect
  }
  const prevWidth = window.innerWidth
  const prevRectDesc = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'getBoundingClientRect',
  ) as RectMethodDescriptor | undefined
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
  const mockRect = function mockRect(this: HTMLElement): DOMRect {
    if (this.hasAttribute?.('data-final-layout')) {
      return makeDomRect({ x: 790, y: 0, width: 647, height: 900 })
    }
    if (typeof prevRectDesc?.value === 'function') return prevRectDesc.value.call(this)
    return makeDomRect({ x: 0, y: 0, width: 0, height: 0 })
  }
  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', { configurable: true, writable: true, value: mockRect })
  const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeSidebarRightTabInfo({
      sidebar: { fullscreen: false },
      panel: { isFloating: false },
      tab: {
        navigation: { address: 'dsh-resource://file/session/s1/drt_split/final/readable-v1.md' },
        visible: true,
        actions: { openTab: () => {}, bindCommands: () => () => {} },
      },
    }),
    runSource: () => run.source,
    openStatus: () => {},
    toggleFullscreen: () => {},
  })))
  try {
    await flushUi(act)
    await flushUi(act)
    const splitBtnDesktop = view.container.querySelector(`button[aria-label="${zh.finalSplitReview}"]`)
    assert.ok(splitBtnDesktop !== null, 'BUG-714：1440px 桌面分屏右栏（容器宽 647px）必须渲染「分屏看状态」按钮')

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    await act(async () => { window.dispatchEvent(new window.Event('resize')) })
    await flushUi(act)
    const splitBtnMobile = view.container.querySelector(`button[aria-label="${zh.finalSplitReview}"]`)
    assert.equal(splitBtnMobile, null, 'BUG-714：真实视口缩至 390px 时必须隐藏「分屏看状态」按钮')
  } finally {
    cleanup()
    if (prevRectDesc !== undefined) Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', prevRectDesc)
    else Reflect.deleteProperty(HTMLElement.prototype, 'getBoundingClientRect')
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: prevWidth })
  }
})

// 负例留证 2026-12-07：BUG-716——DockKit 浮动窗误把 tab.sidebar.fullscreen 当自身全屏态，
// 渲染死全屏/分屏/返回分屏钮并在预填草稿时误切换停靠侧栏全屏；红配方：四页签改回裸读 sidebar.fullscreen → BUG-716 用例红。
test('BUG-716 DockKit 浮动窗：终稿页签不受 tab.sidebar.fullscreen 劫持，浮窗内隐藏全屏与分屏控件（状态/证据同归 v55-studio-contracts）', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_float: {
        final: { 'v1.md': '# 审计\n正文\n', 'readable-v1.md': '# 读者版\n正文\n' },
      },
    },
  })
  let toggleCalls = 0
  const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeSidebarRightTabInfo({
      sidebar: { fullscreen: true },
      panel: { isFloating: true },
      tab: {
        navigation: { address: 'dsh-resource://file/session/s1/drt_float/final/readable-v1.md' },
        visible: true,
        actions: { openTab: () => {}, bindCommands: () => () => {} },
      },
    }),
    runSource: () => run.source,
    openStatus: () => {},
    toggleFullscreen: () => { toggleCalls += 1 },
  })))
  try {
    await flushUi(act)
    await flushUi(act)
    const root = view.container.querySelector('[data-final-layout]')
    assert.equal(root?.getAttribute('data-final-layout'), 'sidebar', 'BUG-716：浮动窗不得进入 studio 布局')
    assert.equal(view.container.querySelector('[data-testid="final-fullscreen-toggle"]'), null, 'BUG-716：浮动窗内不得渲染全屏切换钮')
    assert.equal(view.container.querySelector('[data-testid="final-back-to-chat"]'), null, 'BUG-716：浮动窗内不得渲染返回对话分屏钮')
    assert.equal(view.container.querySelector(`button[aria-label="${zh.finalSplitReview}"]`), null, 'BUG-716：浮动窗内不得渲染分屏看状态钮')
    assert.equal(toggleCalls, 0)
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-07：BUG-717——ResearchFinalTab 切换同一终稿版本（v1 ↔ v2）时把用户选中的「审计版 / 核查清单」
// 强制重置回读者版/简报版；红配方：去掉文档身份对比并在版本切换 effect 内无条件 setView('reader') → BUG-717 用例红。
test('BUG-717 ResearchFinalTab：同终稿切换版本 v1 ↔ v2 时保持用户已选中的「审计版」与「核查清单」视图', async () => {
  const briefJson = (ver: number) => JSON.stringify({
    schemaVersion: 1,
    title: `简报 v${ver}`,
    subtitle: '副标题',
    thesis: { headline: `论点 v${ver}`, verdict: '结论', stance: 'pro', confidenceNote: 'HIGH' },
    kpis: [],
    tensions: [],
    comparisons: [],
    decisions: [],
    boundaries: { verifiedCount: 1, reviewRounds: 1, tierBreakdown: 'A 1', blindspots: [], nextPriorities: [] },
  })
  const run = makeMaliciousRunSource({
    tree: {
      drt_ver: {
        final: {
          'v1.md': '# 审计版 v1\n\n第一版细节。\n',
          'v2.md': '# 审计版 v2\n\n第二版细节。\n',
          'readable-v1.md': '# 读者版 v1\n',
          'readable-v2.md': '# 读者版 v2\n',
          'brief-v1.json': briefJson(1),
          'brief-v2.json': briefJson(2),
        },
      },
    },
  })
  const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeSidebarRightTabInfo({
      sidebar: { fullscreen: false },
      tab: {
        navigation: { address: 'dsh-resource://file/session/s1/drt_ver/final/readable-v2.md' },
        visible: true,
        actions: { openTab: () => {}, bindCommands: () => () => {} },
      },
    }),
    runSource: () => run.source,
    openStatus: () => {},
  })))
  try {
    await flushUi(act)
    await flushUi(act)
    const auditTab = [...view.container.querySelectorAll('[data-testid="final-toolbar"] [role="tab"]')]
      .find(el => el.textContent?.includes(zh.finalTabAudit))
    assert.ok(auditTab, '工具栏应存在「审计版」分页')
    await act(async () => { fireEvent.click(auditTab) })
    await flushUi(act)
    assert.equal(auditTab.getAttribute('aria-selected'), 'true', '切换后应处于审计版')

    const v1Btn = view.container.querySelector('[data-version-option="1"]')
    assert.ok(v1Btn, '应渲染 v1 版本切换钮')
    await act(async () => { fireEvent.click(v1Btn) })
    await flushUi(act)
    await flushUi(act)

    const auditTabAfter = [...view.container.querySelectorAll('[data-testid="final-toolbar"] [role="tab"]')]
      .find(el => el.textContent?.includes(zh.finalTabAudit))
    assert.equal(auditTabAfter?.getAttribute('aria-selected'), 'true', 'BUG-717：切换历史版本 v1 后必须保留用户选中的「审计版」，不得重置回简报版/读者版')
    assert.ok(view.container.textContent?.includes('第一版细节'), '切换后正文应载入 v1 审计内容')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-23：BUG-1105 — ClaimsAuditView 重挂时不得因 userOverrodeRef 归零覆写父组件受控 filter。
test('BUG-1105 ClaimsAuditView：重挂时保留父级受控 filter（不被 defaultFilter 覆盖）', async () => {
  const { ClaimsAuditView } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const summary = {
    claimsState: 'ok' as const,
    verdictsState: 'ok' as const,
    counts: { total: 2, supported: 1, partial: 0, unsupported: 1, insufficient: 0, unverified: 0, critical: 1 },
    rows: [
      { claimId: 'C1', text: 'ok claim', critical: false, topics: ['T1'], evidence: [], status: 'supported' as const, quote: null, reason: null, recheckedUrls: [], sourceTierOk: true },
      { claimId: 'C2', text: 'bad claim', critical: true, topics: ['T1'], evidence: [], status: 'unsupported' as const, quote: null, reason: 'bad', recheckedUrls: [], sourceTierOk: false },
    ],
  }
  const seen: string[] = []
  const first = render(createElement(ClaimsAuditView, {
    docKey: 's1:drt_a',
    summary,
    filter: 'all',
    onFilterChange: (next) => { seen.push(next) },
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  try {
    await act(async () => { await Promise.resolve() })
    assert.deepEqual(seen, [], 'BUG-1105：受控 filter=all 重挂时不得回调 onFilterChange("risk") 覆盖用户选择')
  } finally {
    first.unmount()
  }
})

// 负例留证 2026-12-23：BUG-1107 — CitationHoverLayer 并发慢请求 #1 晚于重试 #2 返回时不得覆写最新预览。
test('BUG-1107 CitationHoverLayer：慢请求 #1 晚于快重试 #2 返回时不覆写 #2 结果', async () => {
  let resolveFirst!: (entry: EvidencePreviewEntry) => void
  let resolveSecond!: (entry: EvidencePreviewEntry) => void
  let call = 0
  const loadPreview = () => {
    call += 1
    if (call === 1) return new Promise<EvidencePreviewEntry>((r) => { resolveFirst = r })
    return new Promise<EvidencePreviewEntry>((r) => { resolveSecond = r })
  }
  const host = document.createElement('div')
  const trigger = document.createElement('button')
  trigger.type = 'button'
  trigger.setAttribute('title', 'evidence/e1.md')
  trigger.textContent = 'e1'
  trigger.getBoundingClientRect = (): DOMRect => makeDomRect({ x: 120, y: 80, width: 40, height: 20 })
  host.appendChild(trigger)
  document.body.appendChild(host)
  try {
    render(createElement(CitationHoverLayer, {
      containerEl: host,
      docKey: 's1:drt_1107',
      loadPreview,
      getCached: () => undefined,
      onOpenSplit: () => {},
      t: tZh,
    }))
    await act(async () => {
      fireEvent.focusIn(trigger)
      await new Promise(r => setTimeout(r, 200))
    })
    assert.equal(call, 1)
    // 模拟重试：用 cached miss + 新状态? 若 loading 态没 Retry 按钮，直接验证 #1 失败后点击 Retry 触发 #2 再触发并发?
    // 这里直接先让 #1 挂起并切出/重新悬停同一引用触发 #2（真实并发交错）
    await act(async () => {
      fireEvent.focusOut(trigger)
      await new Promise(r => setTimeout(r, 250))
      fireEvent.focusIn(trigger)
      await new Promise(r => setTimeout(r, 200))
    })
    assert.equal(call, 2)
    await act(async () => {
      resolveSecond({
        state: 'ok',
        summary: makePreviewSummary({
          cardName: 'evidence/e1.md', title: 'FRESH-RESPONSE-2', sourceUrl: 'https://example.org',
          retrievedAt: '2026-12-23', quality: 'A', sourceTier: 'primary', publisher: 'Fresh', excerptLines: ['fresh'],
        }),
      })
      await Promise.resolve()
    })
    await act(async () => {
      resolveFirst({
        state: 'ok',
        summary: makePreviewSummary({
          cardName: 'evidence/e1.md', title: 'STALE-RESPONSE-1', sourceUrl: 'https://example.org',
          retrievedAt: '2026-12-01', quality: 'D', sourceTier: 'weak', publisher: 'Stale', excerptLines: ['stale'],
        }),
      })
      await Promise.resolve()
    })
    const cardText = document.querySelector('[data-testid="citation-hover-card"]')?.textContent ?? ''
    assert.ok(cardText.includes('FRESH-RESPONSE-2'), 'BUG-1107：应保留 #2 最新预览')
    assert.equal(cardText.includes('STALE-RESPONSE-1'), false, 'BUG-1107：慢请求 #1 返回不得覆写 #2')
  } finally {
    cleanup()
    host.remove()
  }
})

// 负例留证 2026-12-23：BUG-1106 — 合法 HTML 视图在 markdown 缺失时不得被 finalUnread 拦截；证据链接不得跨会话打开。
test('BUG-1106 ResearchFinalTab & ResearchEvidenceTab：纯 HTML 终稿正常呈现且跨会话 dsh-resource 证据链接被拦截', async () => {

  // 1) 缺少 audit markdown（仅有 readable + HTML）切到 HTML 视图时不得被 finalUnread 拦截
  const htmlOnlyRun = makeMaliciousRunSource({
    tree: {
      drt_html_only: {
        final: {
          'readable-v1.md': '# 读者版\n\n摘要\n',
          'report-v1.html': '<!doctype html><html><body><h1>纯 HTML 终稿</h1></body></html>',
        },
      },
    },
  })
  const makeFinalTabInfo = (
    address: string,
    openResource?: (addr: string, opts?: { preferNewPane?: boolean }) => void,
  ) =>
    makeSidebarRightTabInfo({
      sidebar: { fullscreen: false },
      panel: { isFloating: false },
      tab: {
        navigation: { address },
        visible: true,
        actions: {
          openTab: () => {},
          bindCommands: () => () => {},
          ...(openResource === undefined ? {} : { openResource }),
        },
      },
    })

  const htmlView = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    useTabInfo: () => makeFinalTabInfo('dsh-resource://file/session/s1/drt_html_only/final/readable-v1.md'),
    sessionId: SessionId('s1'),
    t: tZh,
    follow: async function* () {},
    runSource: () => htmlOnlyRun.source,
  })))
  try {
    await flushUi(act, 3)
    const htmlBtn = [...htmlView.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(htmlBtn !== undefined, 'BUG-1106：工具栏应提供 HTML 视图入口')
    await act(async () => { fireEvent.click(htmlBtn) })
    assert.equal(htmlView.container.textContent?.includes(zh.finalUnread), false, 'BUG-1106：view=html && htmlView!==null 不得被 finalUnread 拦截')
    assert.ok(htmlView.container.querySelector('iframe') !== null, 'BUG-1106：HTML 终稿必须渲染 iframe 视图')
  } finally {
    cleanup()
  }

  // 2) ResearchFinalTab & ResearchEvidenceTab 共用 resolveSessionEvidenceAddress：跨会话 dsh-resource:// 必须拒收，同会话放行
  const { resolveSessionEvidenceAddress } = await import('../../../../packages/deep-research-pack/src/lib/run/evidence-card.ts')
  assert.equal(
    resolveSessionEvidenceAddress('dsh-resource://file/session/s-evil/drt_sec/evidence/e2.md', 's1', 'drt_sec'),
    null,
    'BUG-1106：跨会话 dsh-resource:// 证据地址必须返回 null',
  )
  assert.equal(
    resolveSessionEvidenceAddress('dsh-resource://file/session/s1/drt_sec/evidence/e2.md', 's1', 'drt_sec'),
    'dsh-resource://file/session/s1/drt_sec/evidence/e2.md',
    'BUG-1106：同会话 dsh-resource:// 证据地址必须放行',
  )
  assert.equal(
    resolveSessionEvidenceAddress('./evidence/e1.md', 's1', 'drt_sec'),
    'dsh-resource://file/session/s1/drt_sec/evidence/e1.md',
    'BUG-1106：相对证据路径必须归入当前会话',
  )

  // 3) 真实 ResearchFinalTab 核查清单点击跨会话证据链接被拦截、同会话放行
  const openedFinal: string[] = []
  const crossSessionRun = makeMaliciousRunSource({
    tree: {
      drt_sec: {
        final: { 'v1.md': '# 报告\n\n正文\n' },
        'claims.json': JSON.stringify({
          version: 2, finalRef: 1,
          claims: [{
            id: 'C1', text: '安全隔离', critical: true, topics: ['T1'],
            evidence: [
              'dsh-resource://file/session/s-evil/drt_sec/evidence/e2.md',
              'dsh-resource://file/session/s1/drt_sec/evidence/e1.md',
            ],
            urls: [],
          }],
        }),
        'verdicts.json': JSON.stringify({
          version: 1, round: 1,
          verdicts: [{ claim_id: 'C1', verdict: 'supported', quote: 'ok', reason: 'ok', rechecked_urls: [], source_tier_ok: true }],
        }),
        evidence: {
          'e1.md': '# 证据 1\n',
          'e2.md': '# 证据 2\n',
        },
      },
    },
  })

  const finalSec = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    useTabInfo: () => makeFinalTabInfo('dsh-resource://file/session/s1/drt_sec/final/v1.md', (addr) => { openedFinal.push(addr) }),
    sessionId: SessionId('s1'),
    t: tZh,
    follow: async function* () {},
    runSource: () => crossSessionRun.source,
  })))
  try {
    await flushUi(act, 3)
    const claimsTab = [...finalSec.container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
    assert.ok(claimsTab !== undefined, 'BUG-1106：应存在核查清单分段')
    await act(async () => { fireEvent.click(claimsTab) })
    await flushUi(act, 2)
    const evilBtn = finalSec.container.querySelector('button[data-claim-ref="dsh-resource://file/session/s-evil/drt_sec/evidence/e2.md"]')
    const okBtn = finalSec.container.querySelector('button[data-claim-ref="dsh-resource://file/session/s1/drt_sec/evidence/e1.md"]')
    assert.ok(evilBtn !== null && okBtn !== null, 'BUG-1106：核查清单应展示跨会话与同会话证据按钮')
    await act(async () => { fireEvent.click(evilBtn); fireEvent.click(okBtn) })
    assert.equal(openedFinal.some(a => a.includes('s-evil')), false, 'BUG-1106：ResearchFinalTab 不得打开跨会话 dsh-resource:// 链接')
    assert.ok(openedFinal.includes('dsh-resource://file/session/s1/drt_sec/evidence/e1.md'), 'BUG-1106：ResearchFinalTab 应允许同会话证据链接')
  } finally {
    cleanup()
  }
})


// ── 3. brief-view ──

const SAMPLE_BRIEF: BriefDocument = {
  schemaVersion: 1,
  title: '工业自动化竞争格局简报',
  subtitle: '基于 2026 年财报与渠道访谈的对比裁决',
  thesis: {
    headline: '中端 PLC 国产化加速，但高端工程总线壁垒仍在',
    verdict: '头部内资已拿下 OEM 价格带，但在欧洲流程工业与认证壁垒上仍落后 3–5 年。',
    stance: 'split',
    confidenceNote: '综合置信度 HIGH · 仅渠道折让依赖中等样本访谈',
  },
  kpis: [
    { label: '内资份额增速', value: '+4.2 pp', delta: '+4.2 pp', context: 'OEM 离散市场 YoY', trend: 'up', tier: 'A', evidenceRef: 'evidence/e1.md' },
    { label: '高端过程毛利差', value: '14 pp', context: 'SIEMENS vs 本土均值', trend: 'warn', tier: 'B' },
  ],
  tensions: [
    {
      title: '全栈替换叙事',
      myth: '大型流程项目将在两年内全面切换国产系统',
      reality: '安全认证与生态工具链迁移周期决定 2026–2028 年仍以增量边缘改造为主',
      impact: '短期主战场仍在离散 OEM 而非欧盟流程总包',
      evidenceRef: 'evidence/e1.md',
    },
  ],
  comparisons: [
    {
      title: '核心指标横向对比',
      subtitle: '同一口径下的 2026H1 披露数据',
      kind: 'bars',
      rows: [
        { name: 'Siemens Digital Industries', metricValue: '18.4%', barPct: 92, barTone: 'accent', evidenceRef: 'evidence/e1.md' },
        { name: '本土头部 A', metricValue: '11.2%', barPct: 56, barTone: 'positive' },
      ],
    },
  ],
  decisions: [
    {
      action: '优先切入内资伺服+中型 PLC 组合包',
      rationale: '若目标为 OEM 标准产线降本，硬件价差与交期优势已在实测中兑现',
      priority: 'high',
      triggerToFlip: '交期 > 12 周或报价溢价 > 25%',
      evidenceRef: 'evidence/e1.md',
    },
  ],
  boundaries: {
    verifiedCount: 18,
    reviewRounds: 2,
    tierBreakdown: 'A 10 · B 6 · C 2',
    blindspots: [
      {
        topic: '非上市渠道返点口径',
        status: 'single_source',
        reason: '缺少全国多区域样本对账',
        detail: '仅拿到两家华东代理商访谈，需补华南样本',
      },
    ],
    nextPriorities: ['补查欧洲渠道认证周期'],
  },
}

function makeBundle(briefContent?: string): TreeDir {
  return {
    drt_brief: {
      'final.md': '# 审计草案\n',
      final: {
        'v1.md': '# 审计终稿\n\n## 第一节\n核心结论 [来源: evidence/e1.md]。\n',
        'readable-v1.md': '# 读者版终稿\n\n## 一句话结论\n精简版 [来源: evidence/e1.md]。\n',
        ...(briefContent !== undefined ? { 'brief-v1.json': briefContent } : {}),
      },
      evidence: {
        'e1.md': '---\nsource_url: https://example.org/spec\nretrieved_at: 2026-12-03\nquality: A\nfound_by: scout-1\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.org\n---\n\n# 财报摘要\n',
      },
    },
  }
}

type FinalTabInfo = ReturnType<ResearchFinalTabProps['useTabInfo']>

function makeBriefTabInfo(opts: {
  readonly address: string
  readonly visible: boolean
  readonly fullscreen?: boolean
  readonly onOpenResource?: (addr: string, opts?: unknown) => void
}): FinalTabInfo {
  return makeSidebarRightTabInfo({
    ...(opts.fullscreen !== undefined ? { sidebar: { expanded: true, fullscreen: opts.fullscreen } } : {}),
    tab: {
      navigation: { address: opts.address },
      visible: opts.visible,
      actions: {
        openTab: () => {},
        openResource: (addr, openOpts) => { opts.onOpenResource?.(addr, openOpts) },
        bindCommands: () => () => {},
        close: () => {},
      },
    },
  })
}


test('ResearchFinalTab + BriefView：存在 brief-v1.json 时默认进入简报视图，支持 16:9 演示、证据跳转与独立 HTML 导出', async () => {
  const run = makeMaliciousRunSource({ tree: makeBundle(JSON.stringify(SAMPLE_BRIEF)) })
  const openedResources: Array<{ readonly addr: string; readonly opts: unknown }> = []
  const exported: { blob: Blob | MediaSource | null } = { blob: null }
  const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    exported.blob = blob
    return 'blob:brief-deck-test'
  })
  const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

  try {
    const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
      sessionId: makeSessionId('s1'),
      t: tZh,
      useTabInfo: () => makeBriefTabInfo({
        address: 'dsh-resource://file/session/s1/drt_brief/final/brief-v1.json',
        visible: true,
        onOpenResource: (addr, opts) => { openedResources.push({ addr, opts }) },
      }),
      runSource: () => run.source,
    })))
    await flushUi(act)
    await flushUi(act)

    const briefRoot = container.querySelector('[data-testid="final-brief-view"]')
    assert.ok(briefRoot, `存在合法 brief-v1.json 时应默认显示 BriefView; got: ${container.innerHTML}`)
    assert.ok(container.textContent?.includes('工业自动化竞争格局简报'))
    assert.ok(container.textContent?.includes('中端 PLC 国产化加速'))

    // 点击 Brief 中的证据胶囊 → 触发 onOpenEvidence -> openResource
    const evBtn = container.querySelector('[data-testid="final-brief-view"] button[class*="refButton"]')
    assert.ok(evBtn, 'BriefView 应渲染可点击的证据胶囊按钮')
    await act(async () => { fireEvent.click(evBtn) })
    assert.equal(openedResources.length, 1)
    const firstOpened = openedResources[0]
    assert.ok(firstOpened !== undefined)
    assert.match(firstOpened.addr, /drt_brief\/evidence\/e1\.md/)

    // 切换至 16:9 演示模式并翻页
    const slideBtn = container.querySelector('[data-testid="brief-slide-mode-toggle"]')
    assert.ok(slideBtn, '应提供 16:9 演示模式切换按钮')
    await act(async () => { fireEvent.click(slideBtn) })
    assert.equal(container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides', '切换后应进入 slides 模式')
    const nextBtn = container.querySelector('[data-testid="brief-slide-next"]')
    assert.ok(nextBtn)
    await act(async () => { fireEvent.click(nextBtn) })
    assert.ok(container.textContent?.includes('全栈替换叙事'), '点击下一页应切换到核心张力页')

    // 点击导出 HTML 按钮
    const exportBtn = container.querySelector('[data-testid="final-export-html"]')
    assert.ok(exportBtn, '存在 brief 时工具栏应显示导出 HTML 按钮')
    await act(async () => { fireEvent.click(exportBtn) })
    const capturedBlob = exported.blob
    assert.ok(capturedBlob instanceof Blob, '点击导出应生成独立 HTML Blob')
    if (!(capturedBlob instanceof Blob)) throw new Error('点击导出应生成独立 HTML Blob')
    const blobForText: Blob = capturedBlob
    const htmlText = await blobForText.text()
    assert.match(htmlText, /^<!doctype html>/i)
    assert.ok(htmlText.includes('工业自动化竞争格局简报'))
    assert.ok(htmlText.includes('中端 PLC 国产化加速'))

    // 切回读者版
    const readerTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent === tZh('finalTabReader'))
    assert.ok(readerTab)
    await act(async () => { fireEvent.click(readerTab) })
    await flushUi(act)
    assert.equal(container.querySelector('[data-testid="final-brief-view"]'), null)
    assert.ok(container.textContent?.includes('精简版'))
  } finally {
    createUrlSpy.mockRestore()
    revokeUrlSpy.mockRestore()
  }
})

test('ResearchFinalTab 负例守卫：brief JSON 损坏时不渲染 Brief 标签并安全回退读者版；deckHtmlLabelsOf 中英双语完整', async () => {
  const run = makeMaliciousRunSource({ tree: makeBundle('{not valid json') })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: makeSessionId('s1'),
    t: tZh,
    useTabInfo: () => makeBriefTabInfo({
      address: 'dsh-resource://file/session/s1/drt_brief/final.md',
      visible: true,
    }),
    runSource: () => run.source,
  })))
  await flushUi(act)
  await flushUi(act)

  assert.equal(container.querySelector('[data-testid="final-brief-view"]'), null, '损坏的 brief.json 不得渲染 BriefView')
  assert.equal(container.querySelector('[data-testid="final-export-html"]'), null, '损坏的 brief.json 不得渲染导出按钮')
  assert.ok(container.textContent?.includes('精简版'), '应安全回退显示读者版')

  const zhLabels = deckHtmlLabelsOf(tZh)
  const enLabels = deckHtmlLabelsOf(tEn)
  assert.equal(zhLabels.lang, 'zh-CN')
  assert.equal(enLabels.lang, 'en')
  assert.notEqual(zhLabels.sectionThesis, enLabels.sectionThesis)
  assert.notEqual(zhLabels.modeSlides, enLabels.modeSlides)
  assert.equal(zhLabels.entityCol, zh.finalBriefEntityCol)
  assert.equal(zhLabels.metricCol, zh.finalBriefMetricCol)
  assert.equal(zhLabels.trapCol, zh.finalBriefTrapCol)
  assert.equal(zhLabels.tierBreakdownLabel, zh.finalBriefTierBreakdownLabel)
})

// 负例留证 2026-12-04：BUG-535——BriefView matrix 省略 columns 或行 cell 不足时不补齐；红配方：移除 alignComparisonTable → BUG-535 用例红。
// 负例留证 2026-12-04：BUG-543——Studio 模式无左侧 TOC 时仍渲染占位空 div；红配方：恢复 `showingBrief ? <div /> : ...` → BUG-543 用例红。
// 负例留证 2026-12-04：BUG-546——brief 状态不入 bars、仅监控主文且 tab 重入不重载、坏 brief 不切出；
// 红配方：去掉 briefNoticeKeyOf 或 fetchWatchVersion/visible 重载 → BUG-546 用例红。
test('BUG-535 & BUG-543 & BUG-546 ResearchFinalTab + BriefView：矩阵对齐+Tier本地化、Studio无TOC无220px空栏、坏brief告警并切出过时brief以及切回自动检查', async () => {
  const { BriefView } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')

  // BUG-535 & BUG-538：BriefView matrix 省略 columns / ragged cells 对齐与 Tier 本地化
  const briefRender = render(createElement(BriefView, {
    brief: {
      ...SAMPLE_BRIEF,
      comparisons: [{
        title: '缺 columns 与参差矩阵',
        kind: 'entities',
        rows: [
          { name: 'Firm A', metricValue: '10%' },
          { name: 'Firm B', metricValue: '20%', cells: ['20%', 'Extra'] },
        ],
      }],
    },
    onOpenEvidence: () => {},
    t: tZh,
  }))
  const headerCells = briefRender.container.querySelectorAll('table thead th')
  assert.equal(headerCells.length, 4, 'BUG-535：缺省 columns + 最大 2 格行应生成 4 列表头（主体+2指标+注记）')
  const firstBodyCells = briefRender.container.querySelectorAll('table tbody tr:first-child td')
  assert.equal(firstBodyCells.length, 4, 'BUG-535：短行 cells 必须补齐至与表头等宽')
  assert.ok(!briefRender.container.textContent?.includes('Tier'), 'BUG-538：中文 BriefView 不得硬编码英文 Tier')
  assert.ok(briefRender.container.textContent?.includes(zh.finalBriefTierLabel), 'BUG-538：应显示本地化分级标签')
  cleanup()

  // BUG-543：Studio 模式渲染 BriefView（无左侧 TOC）时，studioShell 不渲染多余占栏空 div 且挂 studioShellNoToc 类
  const studioRun = makeMaliciousRunSource({ tree: makeBundle(JSON.stringify(SAMPLE_BRIEF)) })
  const studio = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: makeSessionId('s1'),
    t: tZh,
    useTabInfo: () => makeBriefTabInfo({
      address: 'dsh-resource://file/session/s1/drt_brief/final.md',
      visible: true,
      fullscreen: true,
    }),
    runSource: () => studioRun.source,
  })))
  await flushUi(act)
  await flushUi(act)
  const studioShell = studio.container.querySelector('[data-testid="final-studio-shell"]')
  assert.ok(studioShell, 'Fullscreen 下应渲染 studioShell')
  assert.equal(studioShell.children.length, 2, 'BUG-543：无左栏目录时不得渲染占位空 <div> 造成左侧 220px 空白')
  assert.match(studioShell.className, /studioShellNoToc/, 'BUG-543：无目录时须挂载 studioShellNoToc 去掉左侧 220px 轨道')
  cleanup()

  // BUG-546：1) 初次有合法 brief 进入 brief 视图 -> tab 隐藏 -> brief 被改成损坏 JSON -> tab 重新 visible -> 自动重载并告警+从 brief 视图退回可用视图
  const makeReTree = (briefStr: string): TreeDir => ({
    drt_brief: {
      'final.md': '# 审计草案\n',
      final: {
        'v1.md': '# 审计终稿\n正文。\n',
        'readable-v1.md': '# 读者版\n精简内容。\n',
        'brief-v1.json': briefStr,
      },
    },
  })
  let tabVisible = true
  const reRun = makeMaliciousRunSource({
    tree: makeReTree(JSON.stringify(SAMPLE_BRIEF)),
    versions: { 'drt_brief/final/readable-v1.md': 'r1', 'drt_brief/final/brief-v1.json': 'b1', 'drt_brief/final/v1.md': 'a1' },
  })
  const makeProps = (): ResearchFinalTabProps => makeResearchFinalTabProps({
    sessionId: makeSessionId('s1'),
    t: tZh,
    useTabInfo: () => makeBriefTabInfo({
      address: 'dsh-resource://file/session/s1/drt_brief/final.md',
      visible: tabVisible,
    }),
    runSource: () => reRun.source,
  })
  const view = render(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)
  assert.ok(view.container.querySelector('[data-testid="final-brief-view"]'), '初始应显示简报视图')

  // 隐藏页签并在后台将 brief-v1.json 变为无效 JSON 且递增 brief 版本号（readable-v1.md 版本不变）
  tabVisible = false
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  reRun.update({
    tree: makeReTree('{broken json'),
    versions: { 'drt_brief/final/readable-v1.md': 'r1', 'drt_brief/final/brief-v1.json': 'b2', 'drt_brief/final/v1.md': 'a1' },
  })
  tabVisible = true
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)

  assert.equal(view.container.querySelector('[data-testid="final-brief-view"]'), null, 'BUG-546：brief 失效后不得停留在过期/空简报视图')
  const alertBar = view.container.querySelector('[role="alert"]')
  assert.ok(alertBar && alertBar.textContent?.includes(zh.finalBriefInvalidFallback.replace('{name}', 'final/brief-v1.json')), 'BUG-546：损坏 brief 必须显示显式 role="alert" 提示')
  assert.ok(view.container.textContent?.includes('精简内容'), 'BUG-546：必须自动切出 brief 视图并呈现读者版')
  view.unmount()
})

// 负例留证 2026-12-04：BUG-563——挂载时无 brief-v1.json，ResearchFinalTab 向 fetchWatchVersion 传 resolvedBriefName=null，
// 后续 brief-v1.json 落盘时版本探测跳过检查、永远无法检测到新简报到达。
test('BUG-563 ResearchFinalTab：挂载时无 brief 后补齐 brief-v1.json，切回 tab 能感知并切换到简报视图', async () => {
  const treeWithoutBrief = () => ({
    drt_brief: {
      'final.md': '# 审计草案\n',
      final: {
        'v1.md': '# 审计终稿\n正文。\n',
        'readable-v1.md': '# 读者版\n先读正文。\n',
      },
    },
  })
  const treeWithBrief = () => ({
    drt_brief: {
      'final.md': '# 审计草案\n',
      final: {
        'v1.md': '# 审计终稿\n正文。\n',
        'readable-v1.md': '# 读者版\n先读正文。\n',
        'brief-v1.json': JSON.stringify(SAMPLE_BRIEF),
      },
    },
  })
  let tabVisible = true
  const run = makeMaliciousRunSource({
    tree: treeWithoutBrief(),
    versions: { 'drt_brief/final/readable-v1.md': 'r1', 'drt_brief/final/v1.md': 'a1' },
  })
  const makeProps = (): ResearchFinalTabProps => makeResearchFinalTabProps({
    sessionId: makeSessionId('s1'),
    t: tZh,
    useTabInfo: () => makeBriefTabInfo({
      address: 'dsh-resource://file/session/s1/drt_brief/final.md',
      visible: tabVisible,
    }),
    runSource: () => run.source,
  })
  const view = render(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)
  assert.equal(view.container.querySelector('[data-testid="final-brief-view"]'), null, '无 brief 时应显示读者版')

  tabVisible = false
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  run.update({
    tree: treeWithBrief(),
    versions: { 'drt_brief/final/readable-v1.md': 'r1', 'drt_brief/final/brief-v1.json': 'b1', 'drt_brief/final/v1.md': 'a1' },
  })
  tabVisible = true
  view.rerender(createElement(ResearchFinalTab, makeProps()))
  await flushUi(act)
  await flushUi(act)

  assert.ok(view.container.querySelector('[data-testid="final-brief-view"]'), 'BUG-563：后补 brief-v1.json 后切回页签必须触发重载并呈现 BriefView')
  view.unmount()
})

// 负例留证 2026-12-04：BUG-579 / BUG-587——BriefView 对非法 evidenceRef 仍渲染可点击 button，且 barPct 未钳制 [0,100]。
test('BUG-579 / BUG-587 BriefView：非法 evidenceRef 降级为不可点击文本，barPct 越界值钳制在 0%~100%', async () => {
  const { BriefView } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const clicked: string[] = []
  const baseKpi = SAMPLE_BRIEF.kpis[0]
  const baseTension = SAMPLE_BRIEF.tensions[0]
  const baseDecision = SAMPLE_BRIEF.decisions[0]
  assert.ok(baseKpi !== undefined && baseTension !== undefined && baseDecision !== undefined)
  const { container } = render(createElement(BriefView, {
    brief: {
      ...SAMPLE_BRIEF,
      kpis: [
        { ...baseKpi, evidenceRef: '../../etc/passwd' },
      ],
      tensions: [{ ...baseTension, evidenceRef: 'invalid/bad.txt' }],
      comparisons: [{
        title: '越界条形图',
        kind: 'bars',
        rows: [
          { name: 'Low', metricValue: '-25%', barPct: -25 },
          { name: 'High', metricValue: '180%', barPct: 180 },
        ],
      }],
      decisions: [{ ...baseDecision, evidenceRef: 'evidence/e1.md' }],
    },
    onOpenEvidence: (ref) => { clicked.push(ref) },
    t: tZh,
  }))
  const buttons = [...container.querySelectorAll('button[class*="refButton"]')]
  assert.equal(buttons.length, 1, 'BUG-579：只有合法 evidence/e1.md 允许渲染为可点击溯源按钮')
  const invalidChips = container.querySelectorAll('[data-invalid-evidence-ref]')
  assert.equal(invalidChips.length, 2, 'BUG-579：非法 evidenceRef 应渲染为不可点击占位标签')
  const firstInvalid = invalidChips[0]
  assert.ok(firstInvalid !== undefined)
  fireEvent.click(firstInvalid)
  assert.deepEqual(clicked, [], 'BUG-579：点击非法路径标签不得触发 onOpenEvidence')

  const fills = [...container.querySelectorAll('[class*="barFill"]')].filter((el): el is HTMLElement => el instanceof HTMLElement)
  assert.equal(fills.length, 2)
  const [fill0, fill1] = fills
  assert.ok(fill0 !== undefined && fill1 !== undefined)
  assert.equal(fill0.style.width, '0%', 'BUG-587：负 barPct 必须钳制为 0%')
  assert.equal(fill1.style.width, '100%', 'BUG-587：超出 100 的 barPct 必须钳制为 100%')
  cleanup()
})

// 负例留证 2026-12-07：BUG-698——应用内 BriefView 16:9 演示模式缺失键盘翻页与 Escape 退出（ArrowRight/ArrowLeft/Escape 完全无响应）；
// 红配方：移除 BriefView 的 keydown 监听 → BUG-698 用例红。
test('BUG-698 BriefView：16:9 演示模式支持 ArrowRight/ArrowLeft 翻页与 Escape 退出，且对可编辑输入/活动弹窗让路', async () => {
  const { BriefView } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const { container } = render(createElement(BriefView, {
    brief: SAMPLE_BRIEF,
    onOpenEvidence: () => {},
    t: tZh,
  }))
  try {
    const slideBtn = container.querySelector('[data-testid="brief-slide-mode-toggle"]')
    assert.ok(slideBtn, '应渲染 16:9 演示切换按钮')
    fireEvent.click(slideBtn)
    assert.equal(container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides')
    assert.match(container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /1\s*\//)

    // ArrowRight 翻到第 2 页
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    assert.match(
      container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '',
      /2\s*\//,
      'BUG-698：16:9 演示模式按 ArrowRight 必须翻到第 2 页',
    )

    // 焦点在 INPUT 内时不得劫持方向键
    const fakeInput = document.createElement('input')
    document.body.appendChild(fakeInput)
    try {
      fireEvent.keyDown(fakeInput, { key: 'ArrowRight', bubbles: true })
      assert.match(
        container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '',
        /2\s*\//,
        'BUG-698：焦点在输入框内按 ArrowRight 不得劫持翻页',
      )
    } finally {
      fakeInput.remove()
    }

    // ArrowLeft 退回第 1 页
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    assert.match(
      container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '',
      /1\s*\//,
      'BUG-698：16:9 演示模式按 ArrowLeft 必须退回第 1 页',
    )

    // 存在活动弹窗时 Escape 必须让路，不得退出演示
    const modal = document.createElement('div')
    modal.setAttribute('aria-modal', 'true')
    document.body.appendChild(modal)
    try {
      fireEvent.keyDown(window, { key: 'Escape' })
      assert.equal(
        container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'),
        'slides',
        'BUG-698：存在 aria-modal=true 弹窗时按 Escape 必须让路',
      )
    } finally {
      modal.remove()
    }

    // 无弹窗时按 Escape 退出 16:9 演示回长页简报
    fireEvent.keyDown(window, { key: 'Escape' })
    assert.equal(
      container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'),
      'scroll',
      'BUG-698：16:9 演示模式按 Escape 必须退回长页简报',
    )
  } finally {
    cleanup()
  }
})

test('BriefView：受控父组件替换回调时 keydown 监听必须调用最新回调（无 stale closure）', async () => {
  const { BriefView } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const calls: string[] = []
  const { rerender } = render(createElement(BriefView, {
    brief: SAMPLE_BRIEF,
    onOpenEvidence: () => {},
    t: tZh,
    slideMode: true,
    slideIndex: 0,
    onSlideModeChange: (next) => { calls.push(`old-mode:${String(next)}`) },
    onSlideIndexChange: (next) => { calls.push(`old-idx:${String(next)}`) },
  }))
  try {
    rerender(createElement(BriefView, {
      brief: SAMPLE_BRIEF,
      onOpenEvidence: () => {},
      t: tZh,
      slideMode: true,
      slideIndex: 0,
      onSlideModeChange: (next) => { calls.push(`new-mode:${String(next)}`) },
      onSlideIndexChange: (next) => { calls.push(`new-idx:${String(next)}`) },
    }))
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    fireEvent.keyDown(window, { key: 'Escape' })
    assert.deepEqual(calls, ['new-idx:1', 'new-mode:false'], '替换回调后不得继续触发旧闭包')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-06：BUG-671 — deck-html 导出 HTML 的 @media print 强制覆盖 :root 为白底深字高对比度令牌。
test('BUG-671 deck-html.ts：@media print 强制覆盖 :root 为白底深字高对比度颜色令牌', async () => {
  const { renderDeckHtml } = await import('../../../../packages/deep-research-pack/src/lib/run/deck-html.ts')
  const html = renderDeckHtml({
    schemaVersion: 1, title: '深色打印回归测试', subtitle: '副标题',
    thesis: { stance: 'positive', headline: '核心判断', verdict: '通过' },
    kpis: [], tensions: [], comparisons: [], decisions: [],
    boundaries: { verifiedCount: 1, blindspots: [] },
  })
  const printIdx = html.indexOf('@media print')
  assert.notEqual(printIdx, -1)
  const printBlock = html.slice(printIdx)
  assert.match(printBlock, /--text:\s*#0f172a/i)
  assert.match(printBlock, /--bg:\s*#ffffff/i)
  assert.match(printBlock, /--muted:\s*#[0-9a-f]{3,6}/i)
})


// ── 4. final-evidence (终稿/TOC/Claims/Hover) ──

const makeEvTabInfo = (address: string, actions: Partial<SidebarRightTabActions> = {}): SidebarRightTabInfo =>
  makeSidebarRightTabInfo({
    tab: {
      navigation: { address },
      visible: true,
      actions: { openTab: () => {}, ...actions },
    },
  })

const BUNDLE = {
  drt_demo: {
    'final.md': '# 结论汇总\n\n## 第一节\n核心结论 [来源: evidence/e1.md]。\n\n## 第二节\n补充分析。\n\n## 下一版优先项\n- 补查近三年财报口径\n- 若要加深，可补：对比友商最新报价\n- <待补充占位>\n',
    final: {
      'v1.md': '# 审计终稿\n\n## 第一节\n核心结论 [来源: evidence/e1.md]。\n\n## 下一版优先项\n- 补查近三年财报口径\n',
      'readable-v1.md': '# 读者版终稿\n\n## 一句话结论\n精简版 [来源: evidence/e1.md]。\n',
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
      claims: [{ id: 'C1', text: '关键性能提升', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
    }),
    'verdicts.json': JSON.stringify({
      version: 1, round: 1,
      verdicts: [{ claim_id: 'C1', verdict: 'supported', quote: '实测+30%', reason: '一致', rechecked_urls: [], source_tier_ok: true }],
    }),
    evidence: {
      'e1.md': `---
source_url: https://example.org/spec
retrieved_at: 2026-11-26
quality: A
found_by: scout-1
supports: T1
lens: official
source_tier: primary
publisher: example.org
---

# 官方测试报告

> 实测+30%

## Question List（本 topic）
- [x] 是否官方来源？
`,
    },
  },
}

test('ResearchFinalTab：切换核查清单视图、非全屏点证据卡同 pane 打开（不二次分屏），且 prefill 不自动提交', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const openedResources: Array<{ addr: string; opts: Parameters<SidebarRightTabActions['openResource']>[1] }> = []
  const drafted: string[] = []
  let boundRefresh: (() => void) | null = null
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md', {
      openResource: (addr, opts) => { openedResources.push({ addr, opts }) },
      bindCommands: (cmds) => { boundRefresh = cmds.refresh ?? null; return () => {} },
    }),
    inputActions: makeInputActions({
      captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
      insertText: (txt) => { drafted.push(txt); return true },
      setDraft: (txt) => { drafted.push(txt) },
    }),
    runSource: () => run.source,
  })))
  await flushUi(act)
  assert.ok(typeof boundRefresh === 'function', '应绑定 refresh 命令')

  const claimsTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
  assert.ok(claimsTab !== undefined, '应存在核查清单分段')
  fireEvent.click(claimsTab)
  await flushUi(act)
  assert.match(container.textContent ?? '', /关键性能提升/)
  assert.match(container.textContent ?? '', /支持/)

  const evPill = container.querySelector('button[data-claim-ref="evidence/e1.md"]')
  assert.ok(evPill !== null, 'Claim 卡内应展示证据引用胶囊')
  assert.equal(evPill.getAttribute('title'), 'evidence/e1.md')
  fireEvent.click(evPill)
  assert.equal(openedResources.length, 1)
  assert.equal(openedResources[0]?.addr, 'dsh-resource://file/session/s1/drt_demo/evidence/e1.md')
  assert.equal(openedResources[0]?.opts?.preferNewPane, false, '非全屏/已在分屏：证据页签进同一 pane，不再压窄报告列')

  const triageBtn = [...(container.querySelector('details')?.querySelectorAll('button') ?? [])].find(b => b.textContent === zh.finalTriagePrefill)
  assert.ok(triageBtn !== undefined, '三种改法应含填入草稿按钮')
  fireEvent.click(triageBtn)
  assert.equal(drafted.length, 1)

  const priorityBox = container.querySelector('[data-testid="final-next-priorities"]')
  assert.ok(priorityBox !== null, '有下一版优先项时应渲染只读预填区')
  assert.match(priorityBox.textContent ?? '', /补查近三年财报口径/)
  const priorityBtn = priorityBox.querySelector('button')
  assert.ok(priorityBtn !== null)
  fireEvent.click(priorityBtn)
  assert.equal(drafted.length, 2)
  assert.match(drafted[1] ?? '', /补查近三年财报口径/)
})

test('extractNextVersionPriorities：提取中英优先项与「若要加深」，跳过围栏代码与占位符', () => {
  assert.deepEqual(extractNextVersionPriorities(null), [])
  assert.deepEqual(extractNextVersionPriorities([
    '# Final',
    '```md',
    '## 下一版优先项',
    '- 假代码块内容',
    '```',
    '## 下一版优先项',
    '- **核实一手公告**：确认发布时间',
    '若要加深，可补：增加海外对标样本',
    '- <next item>',
    '## 附录',
    '- 不应收入下一小节',
  ].join('\n')), ['核实一手公告：确认发布时间', '增加海外对标样本'])

  assert.deepEqual(extractNextVersionPriorities([
    '## Next-version priorities',
    '1. Verify `v2` pricing table',
  ].join('\n')), ['Verify v2 pricing table'])
})


// 负例留证 2026-11-27：BUG-437——ClaimsAuditView 统计标签漏渲染 insufficient（对应 unverifiable），且只读根路径忽略 review/。
// 红配方：删掉 ClaimsAuditView 的 summary.counts.insufficient Tag 或去掉 review/claims.json 读取 → 本例红。
test('BUG-437 ResearchFinalTab 核查清单：读取 review/claims + review/verdicts 且统计角标包含 insufficient（证据不足/unverifiable）', async () => {
  const base = structuredClone(BUNDLE)
  const tree: TreeDir = {
    drt_demo: {
      'final.md': base.drt_demo['final.md'],
      final: { ...base.drt_demo.final },
      'review.md': base.drt_demo['review.md'],
      review: {
        ...base.drt_demo.review,
        'claims.json': JSON.stringify({
          version: 2, finalRef: 1,
          claims: [{ id: 'C1', text: '关键断言', critical: true, topics: ['T1'], evidence: [], urls: [] }],
        }),
        'verdicts-r1.json': JSON.stringify({
          version: 1, round: 1,
          verdicts: [{ claim_id: 'C1', verdict: 'unverifiable', quote: '', reason: '无一手出处', rechecked_urls: [], source_tier_ok: null }],
        }),
      },
      evidence: { ...base.drt_demo.evidence },
    },
  }
  const run = makeMaliciousRunSource({ tree })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
  assert.ok(auditTab !== undefined)
  fireEvent.click(auditTab)
  await flushUi(act)
  const text = container.textContent ?? ''
  assert.match(text, /关键断言/)
  assert.match(text, /证据不足:\s*1/)
})


// 负例留证 2026-11-27：BUG-445——FinalToc 渲染纯 <div>，点击不滚动正文对应章节。
// 红配方：把 FinalToc 改回 <div> 或删掉 scrollIntoView 调用 → 本例红。
test('BUG-445 FinalToc：章节目录渲染为可点击 button，点击可触发对应正文章节 scrollIntoView', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('审计版'))
  assert.ok(auditTab !== undefined)
  fireEvent.click(auditTab)
  await flushUi(act)

  const tocToggle = container.querySelector('[data-testid="final-toc-toggle"]')
  assert.ok(tocToggle !== null, '多节终稿应渲染目录开关按钮')
  fireEvent.click(tocToggle)
  await flushUi(act)
  const tocDetails = container.querySelector('details')
  assert.ok(tocDetails !== null, '多节终稿应渲染章节目录')
  const firstBtn = tocDetails.querySelector('button[type="button"]')
  assert.ok(firstBtn !== null, '目录项必须是可点击 <button type="button">，不能是纯 <div>')

  const h2 = [...container.querySelectorAll('h1, h2, h3')].find(el => el.textContent?.includes('下一版优先项'))
  assert.ok(h2 !== undefined)
  let scrolled = 0
  h2.scrollIntoView = () => { scrolled += 1 }
  const targetBtn = [...tocDetails.querySelectorAll('button')].find(b => b.textContent?.includes('下一版优先项'))
  assert.ok(targetBtn !== undefined)
  fireEvent.click(targetBtn)
  assert.equal(scrolled, 1, '点击目录项必须滚动定位到对应章节标题')
})


// 负例留证 2026-11-27：BUG-438——终稿分屏窄列下 .segmentedWrap { flex: 1; min-width: 180px } 压缩小于
// 负例留证 2026-11-27：BUG-453——FinalToc 未剥离 Markdown 链接（[文本](url) 或 linkified 证据引用），
// 导致目录裸露原始 URL 且点击无法匹配 rendered h2.textContent 进行滚动。
// 红配方：去掉 FinalToc stripMarkdownInline 链接剥离 → 目录出现 https:// 与 evidence/ URL 且 scrolled=0 红。
test('BUG-453 FinalToc：剥离标题内 Markdown 链接与引用 URL 并可点击滚动定位', async () => {
  const treeWithLinkHeadings = structuredClone(BUNDLE)
  treeWithLinkHeadings.drt_demo.final['v1.md'] = [
    '# 审计终稿',
    '',
    '## [参考文档标题](https://example.com/spec)',
    '外链章节正文。',
    '',
    '## 核心结论 [来源: evidence/e1.md]',
    '带证据引用章节正文。',
    '',
  ].join('\n')
  const run = makeMaliciousRunSource({ tree: treeWithLinkHeadings })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('审计版'))
  assert.ok(auditTab !== undefined)
  fireEvent.click(auditTab)
  await flushUi(act)

  const tocToggle = container.querySelector('[data-testid="final-toc-toggle"]')
  assert.ok(tocToggle !== null)
  fireEvent.click(tocToggle)
  await flushUi(act)
  const tocDetails = container.querySelector('details')
  assert.ok(tocDetails !== null)
  const buttons = [...tocDetails.querySelectorAll('button[type="button"]')]
  const tocText = buttons.map(b => b.textContent ?? '').join('\n')
  assert.doesNotMatch(tocText, /https:\/\/|example\.com|\(evidence\/e1\.md\)/, `TOC 目录不得裸露原始 URL：${tocText}`)
  const refBtn = buttons.find(b => b.textContent?.includes('参考文档标题'))
  const citeBtn = buttons.find(b => b.textContent?.includes('核心结论'))
  assert.ok(refBtn !== undefined && citeBtn !== undefined, `目录项缺失：${tocText}`)

  const h2s = [...container.querySelectorAll('h2')]
  const hRef = h2s.find(el => el.textContent?.includes('参考文档标题'))
  const hCite = h2s.find(el => el.textContent?.includes('核心结论'))
  assert.ok(hRef !== undefined && hCite !== undefined)
  let scrolledRef = 0
  let scrolledCite = 0
  hRef.scrollIntoView = () => { scrolledRef += 1 }
  hCite.scrollIntoView = () => { scrolledCite += 1 }
  fireEvent.click(refBtn)
  fireEvent.click(citeBtn)
  assert.equal(scrolledRef, 1, '点击含外链标题 TOC 项必须滚动命中对应 h2')
  assert.equal(scrolledCite, 1, '点击含引用后缀标题 TOC 项必须滚动命中对应 h2')
})

// 负例留证 2026-11-27：BUG-458——FinalToc stripMarkdownInline 使用非嵌套正则 [^)]*，
// 遇到 URL 内含成对小括号（如 Wikipedia 词条）时过早截断并把外层 ) 留在目录里。
// 红配方：将 stripMarkdownLinks 改回正则 /\[([^\]]+)\]\([^)]*\)/g → 本例红。
test('BUG-458 FinalToc：完整剥离 URL 内含成对嵌套括号的 Markdown 链接并命中滚动', async () => {
  const tree = structuredClone(BUNDLE)
  tree.drt_demo.final['v1.md'] = [
    '# 审计终稿',
    '',
    '## 参考 [United Nations](https://en.wikipedia.org/wiki/United_Nations_(disambiguation)) 说明',
    '百科括号链接章节正文。',
    '',
    '## 深度 [API (v2)](https://docs.example.com/a_(b_(c))) 概览',
    '多层括号链接章节正文。',
    '',
  ].join('\n')
  const run = makeMaliciousRunSource({ tree })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('审计版'))
  assert.ok(auditTab !== undefined)
  fireEvent.click(auditTab)
  await flushUi(act)

  const tocToggle = container.querySelector('[data-testid="final-toc-toggle"]')
  assert.ok(tocToggle !== null)
  fireEvent.click(tocToggle)
  await flushUi(act)
  const buttons = [...(container.querySelector('details')?.querySelectorAll('button[type="button"]') ?? [])]
  const labels = buttons.map(b => (b.textContent ?? '').trim())
  assert.deepEqual(labels, ['审计终稿', '参考 United Nations 说明', '深度 API (v2) 概览'])

  const h2 = [...container.querySelectorAll('h2')].find(el => el.textContent?.includes('United Nations'))
  assert.ok(h2 !== undefined)
  let scrolled = 0
  h2.scrollIntoView = () => { scrolled += 1 }
  const targetBtn = buttons[1]
  assert.ok(targetBtn !== undefined)
  fireEvent.click(targetBtn)
  assert.equal(scrolled, 1)
})

// 负例留证 2026-11-27：BUG-460——窄分屏（~238px）下 SegmentedControl 按最长项 1fr 撑宽裁切「核查清单」与高亮白框。
// 红配方：去掉 ResearchFinalTab SegmentedControl 的 segmentedControl 类或去掉 .controlsBar @container 窄栏自适应 → 本例红。
test('BUG-460 ResearchFinalTab：挂 segmentedControl 类防止窄分屏裁切激活标签', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const tablist = container.querySelector('[role="tablist"]')
  assert.ok(tablist !== null && /\bsegmentedControl\b/.test(tablist.className), `SegmentedControl 须挂 segmentedControl 类：${tablist?.className}`)
})

// 负例留证 2026-11-28：BUG-482——ClaimsAuditView 长证据文件名 Pill 在 330px 对照栏内撑爆折行碰撞、
// .studioInspectorBody 缺横向防溢出守卫，且 ResearchFinalTab 340px 紧凑断点在 341-372px 形成死区裁切第 3 项。
// 红配方：把 @container (max-width: 390px) 改回 340px、去掉 claimRefPill/claimRefText 单行省略或去掉 .studioInspectorBody overflow-x → 本例红。
test('BUG-482 ResearchFinalTab / ClaimsAuditView：长证据路径单行省略保留完整 title', async () => {
  const longRef = 'evidence/t5-ascend-pytorch-199-graph-capture-benchmark-long-filename.md'
  const tree = structuredClone(BUNDLE)
  tree.drt_demo['claims.json'] = JSON.stringify({
    version: 2, finalRef: 1,
    claims: [{ id: 'C1', text: '长证据路径主张', critical: true, topics: ['T1'], evidence: [longRef], urls: [] }],
  })
  const run = makeMaliciousRunSource({ tree })
  const { container } = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md', { openResource: () => {} }),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const claimsTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
  assert.ok(claimsTab !== undefined)
  fireEvent.click(claimsTab)
  await flushUi(act)
  const evBtn = container.querySelector(`button[data-claim-ref="${longRef}"]`)
  assert.ok(evBtn !== null, '应渲染长证据路径胶囊按钮')
  assert.equal(evBtn.getAttribute('title'), longRef, '截断后的长路径胶囊须在 title 中保留完整路径')
  assert.match(evBtn.className, /\bclaimRefPill\b/, '长路径胶囊须挂载 claimRefPill 单行省略类')
})


// 负例留证 2026-12-23：BUG-1163 — CitationHoverLayer 在关闭或缓存命中时递增 reqIdRef，过期慢请求返回不得复活悬停浮卡或覆写新卡。
test('BUG-1163: CitationHoverLayer bumps reqIdRef on closeImmediate and cache hit', async () => {
  const rtl = await loadRtl()
  const host = document.createElement('div')
  const btnSlow = document.createElement('button')
  btnSlow.setAttribute('title', 'evidence/slow.md')
  const btnCached = document.createElement('button')
  btnCached.setAttribute('title', 'evidence/cached.md')
  host.append(btnSlow, btnCached)
  document.body.append(host)

  vi.useFakeTimers()
  const makeOkEntry = (title: string, relPath: string): EvidencePreviewEntry => ({
    state: 'ok',
    summary: {
      cardName: relPath.split('/').pop() ?? relPath,
      title,
      quality: 'A',
      sourceTier: 'primary',
      sourceUrl: null,
      publisher: null,
      lens: null,
      retrievedAt: null,
      excerptLines: [title],
    },
  })
  let resolveSlow!: (v: EvidencePreviewEntry) => void
  const slowPromise = new Promise<EvidencePreviewEntry>((r) => { resolveSlow = r })
  const cachedEntry = makeOkEntry('Cached Card', 'evidence/cached.md')
  const view = rtl.render(createElement(CitationHoverLayer, {
    containerEl: host,
    docKey: 'doc-1',
    getCached: (rel: string) => (rel === 'evidence/cached.md' ? cachedEntry : undefined),
    loadPreview: () => slowPromise,
    onOpenSplit: () => {},
    t: tZh,
  }))
  try {
    // 1) 聚焦慢卡触发异步 loadPreview，随即按 Escape 走 closeImmediate；慢请求晚到不得复活浮卡
    await rtl.act(async () => {
      btnSlow.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }))
      vi.advanceTimersByTime(160)
    })
    await rtl.act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await rtl.act(async () => {
      resolveSlow(makeOkEntry('Stale Slow Card', 'evidence/slow.md'))
      await slowPromise
    })
    assert.equal(document.body.textContent?.includes('Stale Slow Card'), false, 'closeImmediate 后过期请求不得覆写/复活浮卡')

    // 2) 再触发一次新慢卡，随即切到已缓存卡；慢请求晚到不得覆写缓存卡内容
    let resolveSlow2!: (v: EvidencePreviewEntry) => void
    const slow2 = new Promise<EvidencePreviewEntry>((r) => { resolveSlow2 = r })
    view.rerender(createElement(CitationHoverLayer, {
      containerEl: host,
      docKey: 'doc-1',
      getCached: (rel: string) => (rel === 'evidence/cached.md' ? cachedEntry : undefined),
      loadPreview: () => slow2,
      onOpenSplit: () => {},
      t: tZh,
    }))
    await rtl.act(async () => {
      btnSlow.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }))
      vi.advanceTimersByTime(160)
    })
    await rtl.act(async () => {
      btnCached.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }))
      vi.advanceTimersByTime(160)
    })
    await rtl.act(async () => {
      resolveSlow2(makeOkEntry('Stale Overwrite', 'evidence/slow.md'))
      await slow2
    })
    assert.equal(document.body.textContent?.includes('Cached Card'), true)
    assert.equal(document.body.textContent?.includes('Stale Overwrite'), false, '缓存命中后旧异步请求不得覆写当前卡片')
  } finally {
    vi.useRealTimers()
    view.unmount()
    host.remove()
  }
})

// 负例留证 2026-12-09：BUG-734 / BUG-756 / BUG-763 — 终稿全屏分屏退全屏、非全屏引用同 pane 打开、核查筛选切视图不丢（全行为测，零源码正则）。
test('BUG-734 / BUG-756 / BUG-763 ResearchFinalTab：全屏分屏先退全屏、非全屏点引用不拆新 pane、核查清单筛选切视图保留', async () => {
  const tree: TreeDir = {
    drt_demo: {
      ...structuredClone(BUNDLE.drt_demo),
      'claims.json': JSON.stringify({
        version: 2, finalRef: 1,
        claims: [
          { id: 'C1', text: '支持主张', critical: false, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] },
          { id: 'C2', text: '高风险主张', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] },
        ],
      }),
      review: {
        'claims-verdicts.json': JSON.stringify({
          version: 1,
          verdicts: [
            { claimId: 'C1', status: 'supported' },
            { claimId: 'C2', status: 'unsupported', reason: 'mismatch' },
          ],
        }),
      },
    },
  }

  // 1) UX-09：全屏 Studio 态隐藏冗余「分屏看状态」（已有 ← 返回对话分屏 与 过程 →），避免 BUG-734 窄列压塌；非全屏分屏态保留
  const callOrder: string[] = []
  const runFs = makeMaliciousRunSource({ tree: structuredClone(tree) })
  const fsView = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    toggleFullscreen: () => { callOrder.push('toggleFullscreen') },
    openStatus: (opts) => { callOrder.push(`openStatus:${String(opts?.preferNewPane)}`) },
    useTabInfo: () => ({
      ...makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
      sidebar: { expanded: true, fullscreen: true },
    }),
    runSource: () => runFs.source,
  })))
  await flushUi(act)
  const fsSplitBtn = [...fsView.container.querySelectorAll('button')].find(b => b.textContent?.includes(zh.finalSplitReview))
  assert.equal(fsSplitBtn === undefined, true, 'UX-09：全屏 Studio 态隐藏冗余「分屏看状态」按钮')
  assert.ok(fsView.container.querySelector('[data-testid="final-back-to-chat"]') !== null)
  fsView.unmount()

  const splitView = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    toggleFullscreen: () => { callOrder.push('toggleFullscreen') },
    openStatus: (opts) => { callOrder.push(`openStatus:${String(opts?.preferNewPane)}`) },
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => runFs.source,
  })))
  await flushUi(act)
  const splitBtn = [...splitView.container.querySelectorAll('button')].find(b => b.textContent?.includes(zh.finalSplitReview))
  assert.ok(splitBtn !== undefined, '非全屏分屏态须保留「分屏看状态」按钮')
  fireEvent.click(splitBtn)
  assert.deepEqual(callOrder, ['openStatus:true'])
  splitView.unmount()

  // 2) BUG-756 & BUG-763：非全屏态点证据引用 preferNewPane=false；核查筛选切到读者版再切回保持选中态
  const openedResources: Array<{ addr: string; preferNewPane?: boolean }> = []
  const runSide = makeMaliciousRunSource({ tree: structuredClone(tree) })
  const sideView = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s1/drt_demo/final.md', {
      openResource: (addr, opts) => {
        openedResources.push({ addr, ...(opts?.preferNewPane !== undefined ? { preferNewPane: opts.preferNewPane } : {}) })
      },
    }),
    runSource: () => runSide.source,
  })))
  await flushUi(act)
  const claimsTab = [...sideView.container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
  assert.ok(claimsTab !== undefined)
  fireEvent.click(claimsTab)
  await flushUi(act)

  // 点击证据胶囊 → BUG-756 非全屏态 preferNewPane 必须为 false
  const evBtn = sideView.container.querySelector('button[data-claim-ref="evidence/e1.md"]')
  assert.ok(evBtn !== null)
  fireEvent.click(evBtn)
  assert.equal(openedResources.at(-1)?.preferNewPane, false, 'BUG-756：非全屏态点引用不得 preferNewPane=true')

  // 切换核查筛选到「全部」，切回正文版再切回核查清单 → BUG-763 筛选仍保持「全部」（不再丢回默认 risk）
  const allFilterBtn = [...sideView.container.querySelectorAll('button')].find(b => b.getAttribute('aria-pressed') === 'false' && b.textContent?.includes('全部'))
  assert.ok(allFilterBtn !== undefined, 'BUG-763：应存在未选中的「全部」筛选按钮')
  fireEvent.click(allFilterBtn)
  await flushUi(act)
  assert.equal(allFilterBtn.getAttribute('aria-pressed'), 'true')

  const otherTab = [...sideView.container.querySelectorAll('[role="tab"]')].find(el => el !== claimsTab)
  assert.ok(otherTab !== undefined)
  fireEvent.click(otherTab)
  await flushUi(act)
  fireEvent.click(claimsTab)
  await flushUi(act)
  const allAfter = [...sideView.container.querySelectorAll('button')].find(b => b.textContent?.includes('全部') && b.hasAttribute('aria-pressed'))
  assert.equal(allAfter?.getAttribute('aria-pressed'), 'true', 'BUG-763：切走再切回核查清单后筛选状态不得丢失')
  sideView.unmount()
})


test('BUG-656 简报 16:9 演示：进/退全屏（studio ↔ sidebar 重挂）后模式与页码不丢', async () => {
  const BRIEF = {
    schemaVersion: 1, title: '夹具简报', subtitle: '',
    thesis: { headline: '论点', verdict: '裁决', stance: 'split' },
    kpis: [{ label: 'K1', value: '1', context: 'ctx' }],
    tensions: [], comparisons: [], decisions: [],
    boundaries: { verifiedCount: 1, reviewRounds: 1, tierBreakdown: 'A 1', blindspots: [], nextPriorities: [] },
  }
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'final.md': '# 审计草案\n',
        final: { 'v1.md': '# 审计终稿\n\n## 第一节\n核心结论\n', 'readable-v1.md': '# 读者版终稿\n\n## 一句话结论\n精简版\n', 'brief-v1.json': JSON.stringify(BRIEF) },
      },
    },
  })
  const makeProps = (fullscreen: boolean) => makeResearchFinalTabProps({
    sessionId: SessionId('s-656'), t: tZh, runSource: () => run.source, toggleFullscreen: () => {},
    useTabInfo: () => ({
      ...makeEvTabInfo('dsh-resource://file/session/s-656/drt_demo/final/v1.md'),
      sidebar: { expanded: true, fullscreen },
    }),
  })
  const view = render(createElement(ResearchFinalTab, makeProps(false)))
  await flushUi(act, 6)
  fireEvent.click(view.container.querySelector('[data-testid="brief-slide-mode-toggle"]')!)
  await flushUi(act)
  fireEvent.click(view.container.querySelector('[data-testid="brief-slide-next"]')!)
  await flushUi(act)
  assert.match(view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /2/)
  await act(async () => { view.rerender(createElement(ResearchFinalTab, makeProps(true))); await Promise.resolve() })
  await flushUi(act, 6)
  assert.equal(view.container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides')
  assert.match(view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /2/)
  await act(async () => { view.rerender(createElement(ResearchFinalTab, makeProps(false))); await Promise.resolve() })
  await flushUi(act, 6)
  assert.equal(view.container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides')
  assert.match(view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /2/)
  view.unmount()
})


test('ResearchFinalTab：非空草稿点击追问且 insertText 失败时不得回退 setDraft', async () => {
  const run = makeMaliciousRunSource({ tree: BUNDLE })
  let setDraftCalls = 0
  const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s-final-prefill'),
    t: tZh,
    runSource: () => run.source,
    useTabInfo: () => makeEvTabInfo('dsh-resource://file/session/s-final-prefill/drt_demo/final/v1.md'),
    useInput: makeSelectorHook(makeInputState({ draft: '我的手写草稿' })),
    inputActions: makeInputActions({
      captureInsertion: () => ({ start: 6, end: 6, draftRev: 1 }),
      insertText: () => false,
      setDraft: () => { setDraftCalls += 1 },
      persistDraft: () => {}, addAttachments: () => false, removeAttachment: () => {}, pruneAttachments: () => {}, submit: () => {},
    }),
  })))
  try {
    await flushUi(act, 6)
    const btn = view.container.querySelector('[data-testid="final-next-priorities"] button')
    assert.ok(btn !== null, '终稿页签应渲染下一版优先项填入按钮')
    fireEvent.click(btn)
    await flushUi(act)
    assert.equal(setDraftCalls, 0, 'insertText 失败时 ResearchFinalTab 不得调用 setDraft 覆盖草稿')
  } finally {
    view.unmount()
  }
})


// 负例留证 2026-12-05：BUG-606（client 侧）——大写/混合大小写扩展名 evidence/SEC-10K.MD 悬停预览同样生效。
// 注：ResearchEvidenceTab 打开态已迁入 tests/cockpit/client/research-evidence/research-evidence.spec.ts。
test('BUG-606 CitationHoverLayer：大小写混合扩展名 evidence/SEC-10K.MD 悬停预览路径合法', async () => {
  const { artifactPolicyOf } = await import('../../../../packages/deep-research-pack/src/lib/run/bundle.ts')
  assert.ok(artifactPolicyOf('evidence/SEC-10K.MD') !== null)
  const hostEl = document.createElement('div')
  const triggerBtn = document.createElement('button')
  triggerBtn.setAttribute('title', 'evidence/SEC-10K.MD')
  triggerBtn.textContent = 'evidence/SEC-10K.MD'
  hostEl.appendChild(triggerBtn)
  document.body.appendChild(hostEl)
  const loaded: string[] = []
  vi.useFakeTimers()
  try {
    render(createElement(CitationHoverLayer, {
      containerEl: hostEl,
      docKey: 'sec-10k',
      getCached: () => undefined,
      loadPreview: async (relPath) => {
        loaded.push(relPath)
        return { state: 'ok', summary: makePreviewSummary({ cardName: relPath, title: 'SEC 10-K' }) }
      },
      onOpenSplit: () => {},
      t: tZh,
    }))
    fireEvent.pointerOver(triggerBtn)
    await act(async () => { await vi.advanceTimersByTimeAsync(260) })
    assert.deepEqual(loaded, ['evidence/SEC-10K.MD'], 'BUG-606：悬停大写 .MD 证据链接必须触发预览加载')
  } finally {
    hostEl.remove()
    vi.useRealTimers()
  }
})

test('UI-08 / UI-09 ClaimsAuditView 与 FinalStatusBanners：absent 态不给 Retry，未确认 review 态降级为中性背书条', async () => {
  const { ClaimsAuditView, FinalStatusBanners } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  const emptyCounts = { total: 0, supported: 0, partial: 0, unsupported: 0, insufficient: 0, unverified: 0, critical: 0 }
  const absentView = render(createElement(ClaimsAuditView, {
    summary: { claimsState: 'absent', verdictsState: 'absent', rows: [], counts: emptyCounts },
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  assert.ok(absentView.container.querySelector('[data-testid="final-claims-absent"]') !== null)
  assert.equal(absentView.container.querySelector('button'), null)
  cleanup()

  const unreadableView = render(createElement(ClaimsAuditView, {
    summary: { claimsState: 'unreadable', verdictsState: 'absent', rows: [], counts: emptyCounts },
    onOpenEvidence: () => {},
    onRetry: () => {},
    t: tZh,
  }))
  assert.equal(unreadableView.container.querySelector('[data-testid="final-claims-absent"]'), null)
  assert.ok(unreadableView.container.querySelector('button') !== null)
  cleanup()

  const mutedBanner = render(createElement(FinalStatusBanners, {
    bars: [],
    endorsement: { supported: 2, total: 3, risk: 1 },
    reviewVerdict: 'unconfirmed',
    showJumpRisk: false,
    onReload: () => {},
    onJumpRisk: () => {},
    t: tZh,
  }))
  const strip = mutedBanner.container.querySelector('[data-testid="final-endorsement-strip"]')
  assert.ok(strip !== null)
  assert.equal(strip.getAttribute('data-endorsement-muted'), 'true')
  cleanup()
})

test('UX-10 StudioInspectorPane：空证据对照栏提供切至审计版与跳转核查清单出口', async () => {
  const { StudioInspectorPane } = await import('../../../../packages/deep-research-pack/src/client/research-final/index.ts')
  let switched = 0
  const modes: string[] = []
  const view = render(createElement(StudioInspectorPane, {
    mode: 'evidence',
    onChangeMode: (m) => { modes.push(m) },
    claimsSummary: {
      claimsState: 'ok', verdictsState: 'ok', rows: [],
      counts: { total: 2, supported: 1, partial: 1, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
    },
    inspectedRelPath: null,
    inspectedEntry: null,
    onInspectEvidence: () => {},
    onOpenEvidenceSplit: () => {},
    onRetryEvidence: () => {},
    onRetryClaims: () => {},
    showingReader: true,
    hasAudit: true,
    onSwitchToAudit: () => { switched += 1 },
    t: tZh,
  }))
  const auditBtn = view.container.querySelector('[data-testid="studio-switch-to-audit"]')
  const claimsBtn = view.container.querySelector('[data-testid="studio-open-claims"]')
  assert.ok(auditBtn !== null && claimsBtn !== null)
  fireEvent.click(auditBtn)
  fireEvent.click(claimsBtn)
  assert.equal(switched, 1)
  assert.deepEqual(modes, ['claims'])
  cleanup()
})
