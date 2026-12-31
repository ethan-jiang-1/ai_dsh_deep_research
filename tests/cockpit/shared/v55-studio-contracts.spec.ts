// v55-studio-contracts.spec.ts — V5.5 零困惑原生研究 UX（四幕决策可信度工作室 + 退役不变量）确定性合同回归。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import fc from 'fast-check'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh, en } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type {} from '../../../packages/deep-research-pack/src/client/index.ts'
import { toolCall } from '../../fixtures/events.ts'
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.ts'
import * as evidenceMatrix from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import * as evidencePreview from '../../../packages/deep-research-pack/src/lib/run/evidence-preview.ts'
import * as statusState from '../../../packages/deep-research-pack/src/client/research-status/status-state.ts'
import type { EvidenceMatrix } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import type { ProtocolFace } from '../../../packages/deep-research-pack/src/lib/run/protocol-fold.ts'
import { shouldShowDefaultsButton } from '../../../packages/deep-research-pack/src/client/defaults/index.ts'
import type { DefaultsSnapshot, DefaultsStore } from '../../../packages/deep-research-pack/src/client/defaults/store.ts'
import { createRightbarNav } from '../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts'
import type { SidebarRightResourceHost } from '../../../packages/deep-research-pack/src/client/contract/startup.ts'
import type {
  EmbeddedGraphTabSlotProps,
  FollowTarget,
  JournalFrame,
  ResearchStatusTabProps,
} from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'
import { ProtocolCard } from '../../../packages/deep-research-pack/src/client/research-status/index.ts'
import { InheritedBaselineCard, inheritedBaselineItemsOf } from '../../../packages/deep-research-pack/src/client/research-status/index.ts'
import { QualityRadar } from '../../../packages/deep-research-pack/src/client/research-status/index.ts'
import { StatusRecoveryBanners } from '../../../packages/deep-research-pack/src/client/research-status/index.ts'
import { ClaimsAuditView } from '../../../packages/deep-research-pack/src/client/research-final/index.ts'
import { FinalToolbar } from '../../../packages/deep-research-pack/src/client/research-final/index.ts'
import {
  makeInputActions,
  makePackTranslator,
  makeResearchEvidenceTabProps,
  makeResearchFinalTabProps,
  makeResearchGraphTabProps,
  makeResearchGuideTabProps,
  makeResearchStatusTabProps,
  makeSelectorHook,
  makeSessionListState,
  makeSessionSnapshot,
  makeSessionStatusSnapshot,
  makeSessionSummary,
  makeSidebarRightTabInfo,
} from '../client-fixture-helpers.ts'
import type { ResearchRunProjection } from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const { render, fireEvent, cleanup, act, waitFor } = await loadRtl()
const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/index.ts')
const { ResearchGraphTab } = await import('../../../packages/deep-research-pack/src/client/research-graph/index.ts')
const { ResearchStatusTab } = await import('../../../packages/deep-research-pack/src/client/research-status/index.ts')
const { ResearchGuideTab } = await import('../../../packages/deep-research-pack/src/client/research-status/index.ts')

function wrapTranslator(table: Record<string, string>): TranslateNS<'deepResearchPack'> {
  const base = makeTranslator(table)
  return (key, params) => {
    if (params === undefined) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

const tZh: TranslateNS<'deepResearchPack'> = wrapTranslator(zh)
const tEn: TranslateNS<'deepResearchPack'> = wrapTranslator(en)
const tUiZh: TranslateNS<'deepResearchPack'> = tZh

afterEach(() => {
  cleanup()
})

// 负例留证 2026-12-23：BUG-1097 — sourceTierBreakdownOf 曾剔除 unknown 致 90% 未分级时虚报 100% 一手源；红配方：剔除 unknown 分母 → mixed.total=10 / primaryPct=50 红。
test('S2 判据①：sourceTierBreakdownOf 精确计算含 unknown 分母的一手占比并忽略 0 计数分段（BUG-1097）', () => {
  const zero = evidenceMatrix.sourceTierBreakdownOf({ primary: 0, secondary: 0, tertiary: 0, weak: 0, unknown: 3 })
  assert.equal(zero.total, 3)
  assert.equal(zero.knownTotal, 0)
  assert.equal(zero.unknownCount, 3)
  assert.equal(zero.ungradedPct, 100)
  assert.equal(zero.primaryPct, 0)
  assert.deepEqual(zero.segments, [{ tier: 'unknown', count: 3, pct: 100 }])

  const empty = evidenceMatrix.sourceTierBreakdownOf({ primary: 0, secondary: 0, tertiary: 0, weak: 0, unknown: 0 })
  assert.equal(empty.total, 0)
  assert.deepEqual(empty.segments, [])

  const mixed = evidenceMatrix.sourceTierBreakdownOf({ primary: 5, secondary: 3, tertiary: 1, weak: 1, unknown: 2 })
  assert.equal(mixed.total, 12)
  assert.equal(mixed.knownTotal, 10)
  assert.equal(mixed.unknownCount, 2)
  assert.equal(mixed.primaryPct, 42)
  assert.equal(mixed.ungradedPct, 17)
  assert.deepEqual(mixed.segments.map(s => [s.tier, s.count, s.pct]), [
    ['primary', 5, 42],
    ['secondary', 3, 25],
    ['tertiary', 1, 8],
    ['weak', 1, 8],
    ['unknown', 2, 17],
  ])

  const onlyPrimary = evidenceMatrix.sourceTierBreakdownOf({ primary: 4, secondary: 0, tertiary: 0, weak: 0, unknown: 0 })
  assert.equal(onlyPrimary.primaryPct, 100)
  assert.equal(onlyPrimary.segments.length, 1)
})

test('S2 判据②：criticHealingStateOf 仅在推进期未交付且 reviewVerdict=fail 时返回 healing（其余互斥与坏输入均为 none）', () => {
  assert.equal(statusState.criticHealingStateOf({ focusPhase: 'running', reviewVerdict: 'fail', delivered: false }), 'healing')
  assert.equal(statusState.criticHealingStateOf({ focusPhase: 'running', reviewVerdict: 'fail', delivered: false, sessionRunning: true, activeMembers: 0 }), 'healing')
  assert.equal(statusState.criticHealingStateOf({ focusPhase: 'running', reviewVerdict: 'fail', delivered: false, sessionRunning: false, activeMembers: 0 }), 'none', 'V7 M9：主会话与队员均静止时必须退回 pausedIdle 恢复卡，不得假报自愈中')
  assert.equal(statusState.criticHealingStateOf({ focusPhase: 'running', reviewVerdict: 'fail', delivered: false, sessionRunning: false, activeMembers: 1 }), 'healing')
  const badCases: readonly Parameters<typeof statusState.criticHealingStateOf>[0][] = [
    { focusPhase: 'hitl2', reviewVerdict: 'fail', delivered: false },
    { focusPhase: 'delivered', reviewVerdict: 'fail', delivered: true },
    { focusPhase: 'running', reviewVerdict: 'fail', delivered: true },
    { focusPhase: 'running', reviewVerdict: 'conflict', delivered: false },
    { focusPhase: 'running', reviewVerdict: 'unconfirmed', delivered: false },
    { focusPhase: 'running', reviewVerdict: 'absent', delivered: false },
    { focusPhase: 'running', reviewVerdict: 'pass', delivered: false },
    { focusPhase: 'running', reviewVerdict: 'fail', delivered: false, streamDead: true },
    { focusPhase: 'running', reviewVerdict: 'fail', delivered: false, finalMissing: true },
    { focusPhase: 'hitl1', reviewVerdict: 'fail', delivered: false },
    { focusPhase: 'idle', reviewVerdict: 'fail', delivered: false },
  ]
  for (const bad of badCases) {
    assert.equal(statusState.criticHealingStateOf(bad), 'none', `非推进期或非 fail verdict 不得误判为 healing: ${JSON.stringify(bad)}`)
  }
})

test('S2 判据③：blueprintTracksOf 从真实 plan.md 顶层调研节点提取中文支线，坏输入回退 topics 或空数组不虚构', () => {
  assert.deepEqual(statusState.blueprintTracksOf(null, undefined), [])
  assert.deepEqual(statusState.blueprintTracksOf('', []), [])
  assert.deepEqual(statusState.blueprintTracksOf('corrupted prose without table', []), [])

  const planMd = [
    '图版本：v1',
    '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| W1.1 | — | active | broad-scan | 头部厂商官方定价与条款实测 | scout | — | evidence/e1.md | 3源 | 1 | standard | t1 |',
    '| W1.2 | — | active | deep-dive | 一线工程团队迁移成本与隐性坑点 | analyst | — | evidence/e2.md | 3源 | 1 | deep | t2 |',
    '| W1.3 | — | retired | broad-scan | 已淘汰分支不应出现 | scout | — | evidence/e3.md | 1源 | 1 | quick | t3 |',
    '| W2.1 | — | active | synthesis | 综合成稿 | analyst | W1.1,W1.2 | findings.md | 汇总 | 1 | standard | t4 |',
    '| W2.2 | — | active | review | 独立复核 | critic | W2.1 | review.md | PASS | 1 | standard | t5 |',
  ].join('\n')
  const fromPlan = statusState.blueprintTracksOf(planMd, [{ id: 'T1', title: '回退主题', scopeRole: 'primary', lenses: [] }])
  assert.deepEqual(fromPlan.map(item => [item.id, item.label]), [
    ['W1.1', '头部厂商官方定价与条款实测'],
    ['W1.2', '一线工程团队迁移成本与隐性坑点'],
  ])

  const fromTopics = statusState.blueprintTracksOf(null, [
    { id: 'T1', title: '官方定价口径', scopeRole: 'primary', lenses: ['official'] },
    { id: 'T2', title: '真实迁移阻力', scopeRole: 'primary', lenses: ['practitioner'] },
  ])
  assert.deepEqual(fromTopics.map(item => [item.id, item.label]), [
    ['T1', '官方定价口径'],
    ['T2', '真实迁移阻力'],
  ])
})

test('S2 判据④：defaultClaimFilterOf / endorsementSummaryOf / formatClaimFollowupDraft 风险前置、坏 verdicts 不伪造背书、双语补查草稿', () => {
  assert.equal(evidencePreview.defaultClaimFilterOf(null), 'all')
  assert.equal(evidencePreview.defaultClaimFilterOf({
    claimsState: 'unreadable',
    verdictsState: 'ok',
    counts: { total: 2, supported: 1, partial: 1, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
    rows: [],
  }), 'all')
  assert.equal(evidencePreview.defaultClaimFilterOf({
    claimsState: 'ok',
    verdictsState: 'ok',
    counts: { total: 3, supported: 3, partial: 0, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
    rows: [],
  }), 'all')
  assert.equal(evidencePreview.defaultClaimFilterOf({
    claimsState: 'ok',
    verdictsState: 'ok',
    counts: { total: 3, supported: 2, partial: 0, unsupported: 0, insufficient: 1, unverified: 0, critical: 1 },
    rows: [],
  }), 'risk')

  assert.equal(evidencePreview.endorsementSummaryOf(null), null)
  const badVerdicts: readonly ('absent' | 'empty' | 'unreadable' | 'invalid')[] = ['absent', 'empty', 'unreadable', 'invalid']
  for (const badVerdict of badVerdicts) {
    assert.equal(evidencePreview.endorsementSummaryOf({
      claimsState: 'ok',
      verdictsState: badVerdict,
      counts: { total: 2, supported: 2, partial: 0, unsupported: 0, insufficient: 0, unverified: 0, critical: 0 },
      rows: [],
    }), null, `verdictsState=${badVerdict} 不得生成核查背书`)
  }
  assert.deepEqual(evidencePreview.endorsementSummaryOf({
    claimsState: 'ok',
    verdictsState: 'ok',
    counts: { total: 18, supported: 17, partial: 1, unsupported: 0, insufficient: 0, unverified: 0, critical: 5 },
    rows: [],
  }), { supported: 17, total: 18, risk: 1 })

  const zhDraft = evidencePreview.formatClaimFollowupDraft(
    { claimId: 'C03', text: '2026 Q2 价格下调 30%', status: 'insufficient', critical: true, topics: [], evidence: [], reason: '缺少官方价目表', quote: null, recheckedUrls: [], sourceTierOk: null },
    tZh,
  )
  assert.match(zhDraft, /2026 Q2 价格下调 30%/)
  assert.match(zhDraft, /缺少官方价目表/)
  assert.doesNotMatch(zhDraft, /C03/, '表层补查草稿不应裸露内部编号 C03')

  const enDraft = evidencePreview.formatClaimFollowupDraft(
    { claimId: 'C03', text: 'Price cut 30% in Q2', status: 'UNVERIFIED', critical: true, topics: [], evidence: [], reason: null, quote: null, recheckedUrls: [], sourceTierOk: null },
    tEn,
  )
  assert.match(enDraft, /Price cut 30% in Q2/)
  assert.doesNotMatch(enDraft, /[\u4e00-\u9fff]/, '英文补查草稿零中文泄漏')
})

test('S2 渲染合同：ProtocolCard 2B 承诺、QualityRadar 一手比例条、StatusRecoveryBanners 自愈与双键自救', () => {
  const protocolFace: ProtocolFace = {
    state: 'ok',
    contract: {
      schema: 1,
      version: 1,
      status: 'approved',
      created: null,
      approvedAt: null,
      method: { id: '领域地图', kind: 'builtin', libraryName: null, adjustments: [] },
      sourceScope: { families: ['official'], recency: '12m', authority: 'primary', language: ['zh'] },
      effort: { band: 'deep', nodesMax: 12, cellsMax: null, wavesMax: null },
      output: { shape: 'full_report', audience: '决策层', sections: [], lengthMin: null, lengthMax: null, lengthUnit: null },
      gates: { hitl1: 'required', hitl2: 'required', evidenceThreshold: '3', critic: 'both', claimVerification: 'on' },
      deviations: [],
    },
  }
  const protoView = render(createElement(ProtocolCard, {
    protocol: protocolFace,
    hitlPending: false,
    questionLine: '企业级大模型选型与成本边界',
    tracks: [{ id: 'W1.1', label: '官方定价实测' }, { id: 'W1.2', label: '一线迁移成本' }],
    onRetry: () => {},
    t: tUiZh,
  }))
  assert.ok(protoView.container.querySelector('[data-testid="protocol-promises"]') !== null)
  assert.ok(protoView.container.querySelector('[data-testid="protocol-tracks"]') !== null)
  assert.match(protoView.container.textContent ?? '', /官方定价实测/)
  cleanup()

  const radarMatrix: EvidenceMatrix = {
    state: 'ok',
    topicsState: 'ok',
    evidenceState: 'ok',
    topics: [{ id: 'T1', title: '官方定价口径', scopeRole: 'primary', lenses: ['official'] }],
    lenses: ['official'],
    cells: { T1: { official: 2 } },
    cellCards: {},
    validCards: 2,
    emptyCards: 0,
    uniquePublishers: 3,
    byQuality: { A: 2, B: 0, C: 0, D: 0, unknown: 0 },
    byTier: { primary: 2, secondary: 0, tertiary: 0, weak: 0, unknown: 0 },
    unreadableCards: 0,
    gapCards: 0,
    invalidCards: 0,
  }
  const radarView = render(createElement(QualityRadar, {
    matrix: radarMatrix,
    onRetry: () => {},
    t: tUiZh,
  }))
  assert.ok(radarView.container.querySelector('[data-testid="radar-tier-bar"]') !== null)
  assert.match(radarView.container.textContent ?? '', /100%/)
  assert.match(radarView.container.textContent ?? '', /官方定价口径/)
  cleanup()

  let retried = 0
  let asked = 0
  const bannerView = render(createElement(StatusRecoveryBanners, {
    hitlPending: false,
    pendingLabel: '',
    pendingQuestions: 0,
    isFullscreen: false,
    criticHealing: 'healing',
    streamDead: true,
    stalledBanner: null,
    bundleReadFailed: false,
    retrying: false,
    retryLabel: zh.retry,
    retryFeedbackText: null,
    onRetry: () => { retried += 1 },
    onAskLead: () => { asked += 1 },
    t: tUiZh,
  }))
  assert.ok(bannerView.container.querySelector('[data-testid="status-critic-healing"]') !== null)
  assert.ok(bannerView.container.querySelector('[data-testid="status-calm-recovery"]') !== null)
  const resyncBtn = bannerView.container.querySelector('[data-testid="status-recovery-resync"]')
  const askBtn = bannerView.container.querySelector('[data-testid="status-recovery-ask-lead"]')
  assert.ok(resyncBtn !== null && askBtn !== null)
  fireEvent.click(resyncBtn)
  fireEvent.click(askBtn)
  assert.equal(retried, 1)
  assert.equal(asked, 1)
})

test('S2 终稿闭环：ClaimsAuditView 隐藏原始 ID + 缺口补查按钮；FinalToolbar 版本切换与全屏返回分屏', () => {
  const followups: string[] = []
  const claimsView = render(createElement(ClaimsAuditView, {
    docKey: 's1:drt_x',
    summary: {
      claimsState: 'ok',
      verdictsState: 'ok',
      counts: { total: 2, supported: 1, partial: 1, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
      rows: [
        { claimId: 'C01', text: '已核实指标', status: 'supported', critical: false, topics: [], evidence: ['evidence/e1.md'], reason: null, quote: null, recheckedUrls: [], sourceTierOk: true },
        { claimId: 'C02', text: '延迟降低 40%', status: 'partial', critical: true, topics: [], evidence: ['evidence/e2.md'], reason: '缺独立实测', quote: null, recheckedUrls: [], sourceTierOk: false },
      ],
    },
    onOpenEvidence: () => {},
    onFollowupClaim: (draft) => { followups.push(draft) },
    onRetry: () => {},
    t: tUiZh,
  }))
  assert.doesNotMatch(claimsView.container.textContent ?? '', /\bC02\b/, '核查表表面不应裸露内部编号 C02')
  const followupBtn = claimsView.container.querySelector('[data-testid="claim-followup-btn"]')
  assert.ok(followupBtn !== null, '风险主张必须提供发起 v2 补查按钮')
  fireEvent.click(followupBtn)
  assert.equal(followups.length, 1)
  assert.match(followups[0] ?? '', /延迟降低 40%/)
  cleanup()

  const pickedVersions: number[] = []
  let exitedFs = 0
  const tbView = render(createElement(FinalToolbar, {
    displayedPath: 'drt_x/final/v2.md',
    view: 'audit',
    showingBrief: false,
    showingReader: false,
    hasBrief: true,
    hasReader: true,
    hasAudit: true,
    claimsCount: 2,
    stateText: 'v2',
    stateWarn: false,
    draftToggleLabel: null,
    isFullscreen: true,
    versions: 2,
    shownVersion: 2,
    onSelectVersion: (v) => { pickedVersions.push(v) },
    onChangeView: () => {},
    onToggleDraft: () => {},
    onToggleToc: () => {},
    onOpenSplitStatus: () => {},
    onOpenProcess: () => {},
    onToggleFullscreen: () => { exitedFs += 1 },
    t: tUiZh,
  }))
  const v1Btn = tbView.container.querySelector('[data-version-option="1"]')
  const backBtn = tbView.container.querySelector('[data-testid="final-back-to-chat"]')
  assert.ok(v1Btn !== null && backBtn !== null)
  assert.match(backBtn.textContent ?? '', /返回对话分屏/)
  fireEvent.click(v1Btn)
  fireEvent.click(backBtn)
  assert.deepEqual(pickedVersions, [1])
  assert.equal(exitedFs, 1)
})

test('S3 判据：DefaultsButton 纯自动静默判定与 createRightbarNav 单次宽幕全屏主权守卫', () => {
  assert.equal(shouldShowDefaultsButton({ phase: 'ready', buttonKind: 'auto', invalid: false }), false)
  assert.equal(shouldShowDefaultsButton({ phase: 'loading', buttonKind: 'auto', invalid: false }), false)
  assert.equal(shouldShowDefaultsButton({ phase: 'ready', buttonKind: 'count', invalid: false }), true)
  assert.equal(shouldShowDefaultsButton({ phase: 'unreadable', buttonKind: 'auto', invalid: true }), true)

  let fsToggled = 0
  const resources: string[] = []
  const origInnerWidth = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  try {
    const host: SidebarRightResourceHost & { commandTarget: () => { pane: string }; toggleFullscreen: () => void } = {
      mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
      isExpanded: () => true,
      toggleExpanded: () => {},
      openResource: (addr: string) => { resources.push(addr) },
      commandTarget: () => ({ pane: 'p1' }),
      toggleFullscreen: () => { fsToggled += 1 },
    }
    const nav = createRightbarNav(host, { openSession: () => {} }, () => {})
    nav.openSessionFinal(SessionId('s1'), 'drt_a/final/v1.md')
    nav.openSessionFinal(SessionId('s1'), 'drt_a/final/v1.md')
    nav.openSessionFinal(SessionId('s1'), 'drt_b/final/v1.md')
    assert.equal(fsToggled, 0, 'V6.0：打开报告从不自动整屏（点报告只选中并显示，布局不动）')
    assert.equal(resources.length, 3)
    nav.dispose()
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth })
  }
})

// 负例留证 2026-12-06：BUG-108 / BUG-392 / BUG-454 / BUG-570 / BUG-623——ResearchConfigTab 与 research-config/
// 已于 V5.5 退役，偏好与方法管理收归 ResearchHubPanel「研究打法与偏好」+ DefaultsStore。
// 等价 portal（BUG-454）/ 写队列 / 读错守卫已由 defaults-panel-confirm / defaults-store / status-feed-behavior 行为回归覆盖；此处保留退役存在性断言。
test('V5.5 退役不变量（BUG-108 / BUG-392 / BUG-454 / BUG-570 / BUG-623）：ResearchConfigTab 彻底退役', () => {
  assert.equal(existsSync(join(ROOT, 'packages/deep-research-pack/src/client/ResearchConfigTab.tsx')), false, 'ResearchConfigTab 已于 V5.5 彻底退役')
  assert.equal(existsSync(join(ROOT, 'packages/deep-research-pack/src/client/research-config')), false, 'research-config 目录已于 V5.5 彻底退役')
})

test('S2 真组件集成：ResearchFinalTab 稀疏版本账（v1/v3）切换零双斜杠静默失效且不渲染缺席版本 v2', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_ver: {
        'final.md': '# 工作稿正文\n',
        final: {
          'v1.md': '# 终稿 V1 正文\n\n第一版独有内容 ALPHA_V1\n',
          'readable-v1.md': '# 读者版 V1\n\n第一版读者摘要 ALPHA_READER_V1\n',
          'v3.md': '# 终稿 V3 正文\n\n第三版独有内容 GAMMA_V3\n',
          'readable-v3.md': '# 读者版 V3\n\n第三版读者摘要 GAMMA_READER_V3\n',
        },
      },
    },
  })
  const props = makeResearchFinalTabProps({
    sessionId: SessionId('s-ver'),
    t: tUiZh,
    useTabInfo: () => makeSidebarRightTabInfo({
      sidebar: { fullscreen: false },
      tab: {
        navigation: { address: 'dsh-resource://file/session/s-ver/drt_ver/final/v3.md' },
        visible: true,
        actions: { openTab: () => {}, openResource: () => {} },
      },
    }),
    runSource: () => run.source,
  })
  const { container } = render(createElement(ResearchFinalTab, props))
  await flushUi(act)

  assert.match(container.textContent ?? '', /GAMMA_READER_V3/, '初始应加载并显示 v3 读者版正文')
  const switcher = container.querySelector('[data-testid="final-version-switcher"]')
  assert.ok(switcher !== null, '存在多个已落盘版本时应渲染版本切换器')
  assert.ok(switcher.querySelector('[data-version-option="1"]') !== null, '应展示已存在的 v1 按钮')
  assert.equal(switcher.querySelector('[data-version-option="2"]') === null, true, '稀疏版本账不得渲染不存在的 v2 按钮')
  const v1Btn = switcher.querySelector('[data-version-option="1"]')
  assert.ok(v1Btn !== null)
  fireEvent.click(v1Btn)
  await flushUi(act)
  assert.match(container.textContent ?? '', /ALPHA_READER_V1/, '点击 v1 必须真正切到 v1 正文，不得因 dir 尾斜杠拼出双斜杠静默失效')
})

test('S2 真组件集成：ResearchStatusTab 嵌入推理脉络切回后不丢失 refresh 命令绑定，且父重渲染不撕毁 follow 流', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_embed: {
        'question.md': '# 研究主题\n\n嵌入式推理脉络稳定性检验\n',
        'plan.md': '图版本：v1\n| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n| W1.1 | — | active | broad-scan | 调研子题一 | scout | — | evidence/e1.md | 1源 | 1 | standard | t1 |\n',
      },
    },
  })
  let followCalls = 0
  let boundRefresh: (() => void) | null = null
  const bindCommands = (cmds: { refresh: () => void }): (() => void) => {
    boundRefresh = cmds.refresh
    return () => { boundRefresh = null }
  }
  const tabInfo = makeSidebarRightTabInfo({
    sidebar: { fullscreen: false },
    tab: { actions: { bindCommands } },
  })
  async function* follow(_sid: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> {
    followCalls += 1
    if (followCalls > 20) return
    yield {
      kind: 'history',
      events: [toolCall({ name: 'write', callId: 'c1', arguments: { path: 'drt_embed/question.md' } })],
    }
    await new Promise<void>((resolve) => {
      if (signal.aborted) resolve()
      else signal.addEventListener('abort', () =>{  resolve() }, { once: true })
    })
  }
  const stableRunSource = () => run.source
  const renderGraphTab = (
    { runtimeProps, onRegisterRefresh, focusNodeId, focusRevision }: EmbeddedGraphTabSlotProps,
  ) => createElement(ResearchGraphTab, makeResearchGraphTabProps({
    ...runtimeProps,
    runSource: stableRunSource,
    follow,
    embedded: true,
    onRegisterRefresh,
    focusNodeId,
    focusRevision,
  }))
  const makeProps = (tick: number): ResearchStatusTabProps & { readonly 'data-tick'?: number } => ({
    ...makeResearchStatusTabProps({
      sessionId: SessionId('s-embed'),
      t: tUiZh,
      follow,
      runSource: stableRunSource,
      renderGraphTab,
      openFinal: () => {},
      useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: SessionId('s-embed') })),
      useSessions: makeSelectorHook(makeSessionListState()),
      useSessionStatus: makeSelectorHook(makeSessionStatusSnapshot()),
      useTabInfo: () => tabInfo,
    }),
    'data-tick': tick,
  })
  const view = render(createElement(ResearchStatusTab, makeProps(1)))
  await flushUi(act)
  assert.ok(boundRefresh !== null, '初始挂载时应绑定 refresh 命令')

  const switchBtns = view.container.querySelectorAll('[data-testid="status-view-switch"] button')
  const overviewTabBtn = switchBtns[0] ?? null
  const graphTabBtn = switchBtns[1] ?? null
  assert.ok(graphTabBtn !== null && overviewTabBtn !== null, '态势台应渲染进度与覆盖 / 推理脉络切换控件')

  fireEvent.click(graphTabBtn)
  await flushUi(act)
  const callsAfterEnterGraph = followCalls
  // 触发父组件重渲染：嵌入 ResearchGraphTab 必须复用稳定 props.follow，不得反复 abort + 重新订阅 follow 流
  view.rerender(createElement(ResearchStatusTab, makeProps(2)))
  await flushUi(act)
  assert.equal(followCalls, callsAfterEnterGraph, '父重渲染时嵌入 ResearchGraphTab 不得重新触发 follow 订阅风暴')
  assert.ok(boundRefresh !== null, '进入推理脉络视图时 refresh 命令绑定必须保持有效')

  fireEvent.click(overviewTabBtn)
  await flushUi(act)
  assert.ok(boundRefresh !== null, '切回进度与覆盖视图后，子组件卸载不得清空父页签的 refresh 命令绑定')
})

const makeBaselineDefaultsStore = (snap: DefaultsSnapshot): DefaultsStore => ({
  subscribe: () => () => {},
  getSnapshot: () => snap,
  cachedSessionIds: () => [],
  refresh: async () => {},
  setPatch: async () => {},
  unset: async () => {},
  clear: async () => {},
  dispose: () => {},
})

test('S2 Act 2A 继承研究基线：纯自动态静默返回 null，有生效默认/方法时淡雅展示真实基线', () => {
  const autoSnap: DefaultsSnapshot = {
    phase: 'ready', value: { schema: 1, revision: 0 }, problems: [], warnings: [],
    methodDefault: null, methodConflict: false, methodRead: 'absent', revision: 0, pending: false, outcome: null,
  }
  assert.deepEqual(inheritedBaselineItemsOf(null, tUiZh), [])
  assert.deepEqual(inheritedBaselineItemsOf(autoSnap, tUiZh), [])

  const configuredSnap: DefaultsSnapshot = {
    ...autoSnap,
    methodDefault: '方案比较',
    methodRead: 'ok',
    value: { schema: 1, revision: 1, effort: 'deep', output: { shape: 'full_report', audience: '管理层' }, source: { families: ['official'], recency: '12m' } },
  }
  const items = inheritedBaselineItemsOf(configuredSnap, tUiZh)
  assert.ok(items.includes('方案比较') && items.includes('深度档') && items.includes('管理层'))

  const quietView = render(createElement(InheritedBaselineCard, {
    store: makeBaselineDefaultsStore(autoSnap),
    sessionId: SessionId('s-2a-auto'),
    t: tUiZh,
  }))
  assert.equal(quietView.container.querySelector('[data-testid="status-inherited-baseline"]') === null, true, '纯自动态 2A 右栏保持静默')
  cleanup()

  const activeView = render(createElement(InheritedBaselineCard, {
    store: makeBaselineDefaultsStore(configuredSnap),
    sessionId: SessionId('s-2a-active'),
    t: tUiZh,
  }))
  const card = activeView.container.querySelector('[data-testid="status-inherited-baseline"]')
  assert.ok(card !== null, '有生效项目默认/方法时 2A 必须淡雅呈现继承研究基线')
  assert.match(card.textContent ?? '', /本次将继承的研究基线/)
  assert.match(card.textContent ?? '', /方法：方案比较/)
  assert.match(card.textContent ?? '', /深度：深度档/)
  cleanup()

  const idleView = render(createElement(InheritedBaselineCard, {
    store: makeBaselineDefaultsStore(autoSnap),
    sessionId: SessionId('s-2a-idle'),
    hasQuestion: false,
    t: tUiZh,
  }))
  const idleHint = idleView.container.querySelector('[data-testid="status-method-index-hint"]')
  assert.ok(idleHint !== null)
  assert.match(idleHint.textContent ?? '', /发问后将自动为你推荐/)
  assert.doesNotMatch(idleHint.textContent ?? '', /已按本题在左卡推荐/)
})

test('S2 Act 4A HITL2 单次自动直达预审终稿：历史回放不反抢、实时跃迁自动开一次、窄屏 <768px 让路、v2 重跑可再触发', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_hitl2: {
        'question.md': '# 研究主题\n\nAct 4A 审阅自动跃迁验证\n',
        'final.md': '# 预审终稿草案\n\n等待审阅。\n',
      },
    },
  })
  const origInnerWidth = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  try {
    // ① 历史会话一挂载即处于 HITL2：绝不反抢用户主动打开的状态页签
    const openedHistorical: string[] = []
    async function* historicalHitl2Follow(): AsyncGenerator<JournalFrame> {
      yield {
        kind: 'history',
        events: [
          toolCall({ name: 'write', callId: 'w1', arguments: { path: 'drt_hitl2/question.md' } }),
          toolCall({ name: 'ask_user_question', callId: 'ask-hist', arguments: { questions: [{ header: '交付审阅', question: '请审阅终稿', options: [{ label: '按现稿定稿' }] }] }, time: 1000 }),
        ],
      }
      await new Promise<never>(() => {})
    }
    render(createElement(ResearchStatusTab, makeResearchStatusTabProps({
      sessionId: SessionId('s-hist'),
      t: tUiZh,
      follow: historicalHitl2Follow,
      runSource: () => run.source,
      openFinal: (_sid, path) => { openedHistorical.push(path) },
      revealStatusTab: () => {},
      useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: SessionId('s-hist') })),
      useSessions: makeSelectorHook(makeSessionListState()),
      useSessionStatus: makeSelectorHook(makeSessionStatusSnapshot()),
    })))
    await flushUi(act)
    assert.deepEqual(openedHistorical, [], '历史会话打开处于 HITL2 时不得反抢状态页签')
    cleanup()

    // ② 实时推进：先处于非 HITL2 稳态 → 实时跃迁进入 HITL2 自动开 1 次 → 回落后再进入 v2 HITL2 可再触发 1 次
    const openedLive: string[] = []
    const pushers: Array<(frame: JournalFrame) => void> = []
    async function* liveFollow(_sid: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> {
      yield {
        kind: 'history',
        events: [toolCall({ name: 'write', callId: 'w2', arguments: { path: 'drt_hitl2/question.md' } })],
      }
      while (!signal.aborted) {
        const nextFrame = await new Promise<JournalFrame | null>((resolve) => {
          const onAbort = () =>{  resolve(null) }
          signal.addEventListener('abort', onAbort, { once: true })
          pushers.push((frame) => {
            signal.removeEventListener('abort', onAbort)
            resolve(frame)
          })
        })
        if (nextFrame === null) return
        yield nextFrame
      }
    }
    const pushEvent = async (event: unknown): Promise<void> => {
      const fn = pushers.shift()
      assert.ok(fn !== undefined, 'liveFollow 应等待下一帧')
      fn({ kind: 'event', event })
      await flushUi(act)
    }
    render(createElement(ResearchStatusTab, makeResearchStatusTabProps({
      sessionId: SessionId('s-live'),
      t: tUiZh,
      follow: liveFollow,
      runSource: () => run.source,
      openFinal: (_sid, path) => { openedLive.push(path) },
      revealStatusTab: () => {},
      useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: SessionId('s-live') })),
      useSessions: makeSelectorHook(makeSessionListState()),
      useSessionStatus: makeSelectorHook(makeSessionStatusSnapshot()),
    })))
    await flushUi(act)
    assert.deepEqual(openedLive, [])

    await pushEvent(toolCall({ name: 'ask_user_question', callId: 'ask-v1', arguments: { questions: [{ header: '交付审阅', question: '请审阅 v1', options: [{ label: '按现稿定稿' }] }] }, time: 2000 }))
    assert.deepEqual(openedLive, ['drt_hitl2/final.md'], '实时跃迁至 HITL2 必须单次自动展开预审终稿')

    // 回答 v1 后再进入 v2 审阅（不同 since 时间戳），应可再次自动展开
    await pushEvent({ type: 'tool/result', data: { message: { role: 'tool', toolCallId: 'ask-v1', content: [{ type: 'text', text: '补查 v2' }] } } })
    await pushEvent(toolCall({ name: 'ask_user_question', callId: 'ask-v2', arguments: { questions: [{ header: '交付审阅', question: '请审阅 v2', options: [{ label: '按现稿定稿' }] }] }, time: 3000 }))
    assert.equal(openedLive.length, 2, 'v2 重跑的新一轮 HITL2 跃迁应再次自动直达预审终稿')
    cleanup()

    // ③ 窄屏 <768px：即使实时跃迁进入 HITL2 也必须让路不抢占决策卡
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 640 })
    const openedNarrow: string[] = []
    pushers.length = 0
    render(createElement(ResearchStatusTab, makeResearchStatusTabProps({
      sessionId: SessionId('s-narrow'),
      t: tUiZh,
      follow: liveFollow,
      runSource: () => run.source,
      openFinal: (_sid, path) => { openedNarrow.push(path) },
      revealStatusTab: () => {},
      useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: SessionId('s-narrow') })),
      useSessions: makeSelectorHook(makeSessionListState()),
      useSessionStatus: makeSelectorHook(makeSessionStatusSnapshot()),
    })))
    await flushUi(act)
    await pushEvent(toolCall({ name: 'ask_user_question', callId: 'ask-narrow', arguments: { questions: [{ header: '交付审阅', question: '窄屏审阅', options: [{ label: '按现稿定稿' }] }] }, time: 4000 }))
    assert.deepEqual(openedNarrow, [], '窄屏 <768px 不得自动打开右栏抢占原生决策卡')
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth })
  }
})

test('S3 空间主权属性测试（fast-check）：随机交错报告打开/问卡挂起/视口缩放/全屏状态恒守主权铁律 1 & 2', () => {
  const origInnerWidth = window.innerWidth
  type NavOp = 'openA' | 'openB' | 'toggleQuestion' | 'wide' | 'narrow' | 'toggleFsDom' | 'revealGraph'
  const opArb = fc.constantFrom<NavOp>(
    'openA',
    'openB',
    'toggleQuestion',
    'wide',
    'narrow',
    'toggleFsDom',
    'revealGraph',
  )
  try {
    fc.assert(
      fc.property(fc.array(opArb, { minLength: 6, maxLength: 25 }), (ops) => {
        let viewport = 1280
        let questionVisible = false
        let alreadyFs = false
        let toggleCount = 0

        const qEl = document.createElement('div')
        qEl.setAttribute('data-question-key', 'q1')
        const fsEl = document.createElement('div')
        fsEl.setAttribute('data-sidebar-right-panel', 'fullscreen')

        const host: SidebarRightResourceHost & { commandTarget: () => { pane: string }; toggleFullscreen: () => void } = {
          mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
          isExpanded: () => true,
          toggleExpanded: () => {},
          openResource: () => {},
          openTab: () => {},
          commandTarget: () => ({ pane: 'p1' }),
          toggleFullscreen: () => { toggleCount += 1 },
        }
        const nav = createRightbarNav(host, { openSession: () => {} }, () => {})
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: viewport })

        try {
          for (const op of ops) {
            if (op === 'wide') {
              viewport = 1280
              Object.defineProperty(window, 'innerWidth', { configurable: true, value: viewport })
            } else if (op === 'narrow') {
              viewport = 900
              Object.defineProperty(window, 'innerWidth', { configurable: true, value: viewport })
            } else if (op === 'toggleQuestion') {
              questionVisible = !questionVisible
              if (questionVisible) document.body.appendChild(qEl)
              else qEl.remove()
            } else if (op === 'toggleFsDom') {
              alreadyFs = !alreadyFs
              if (alreadyFs) document.body.appendChild(fsEl)
              else fsEl.remove()
            } else if (op === 'revealGraph') {
              nav.revealGraphTab('W1.1')
              const req = nav.requestedStatusView.get()
              assert.equal(req?.view, 'graph')
              assert.equal(req?.nodeId, 'W1.1')
            } else {
              const path = op === 'openA' ? 'drt_a/final/v1.md' : 'drt_b/final/v1.md'
              const before = toggleCount
              nav.openSessionFinal(SessionId('s1'), path)
              assert.equal(toggleCount - before, 0, `V6.0：任何交错下打开报告都不得自动整屏 op=${op} vp=${viewport} q=${questionVisible} fs=${alreadyFs}`)
            }
          }
        } finally {
          nav.dispose()
          qEl.remove()
          fsEl.remove()
        }
      }),
      { numRuns: 40 },
    )
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth })
  }
})

test('S3 官方引导页替代组件：ResearchGuideTab 渲染三步研究节奏并通过 openGuideReplacementTab 以 replaceTab 切换状态与底层文件', () => {
  const calls: Array<{ kind: string; opts: unknown }> = []
  const view = render(createElement(ResearchGuideTab, makeResearchGuideTabProps({
    t: tUiZh,
    useTabInfo: () => makeSidebarRightTabInfo({
      tab: {
        actions: {
          openTab: (kind, opts) => { calls.push({ kind, opts }) },
        },
      },
    }),
  })))
  assert.ok(view.container.querySelector('[data-testid="deep-research-guide"]') !== null)
  assert.match(view.container.textContent ?? '', /三步节奏/)
  const statusBtn = view.container.querySelector('[data-testid="guide-open-status"]')
  const filesBtn = view.container.querySelector('[data-testid="guide-open-files"]')
  assert.ok(statusBtn !== null && filesBtn !== null)
  fireEvent.click(statusBtn)
  fireEvent.click(filesBtn)
  assert.deepEqual(calls, [
    { kind: 'research-status', opts: { replaceTab: true } },
    { kind: 'files', opts: { replaceTab: true } },
  ])
})

test('Wave 1 #01 方案 B：ResearchGuideTab 上下文感知全态（已交付/终稿缺失/读失败 unknown/进行中/HITL/重跑/队友子会话）', async () => {
  const { createFinalAvailabilityStore } = await import('../../../packages/deep-research-pack/src/client/contract/final-availability-store.ts')
  const sid = SessionId('sess-guide-ctx')
  const memberSid = SessionId('sess-guide-member')
  const deliveredPath = 'drt_demo/final/v1.md'

  const makeSessions = (proj: ResearchRunProjection, title = '芯片格局调研') =>
    makeSessionListState({
      ids: [sid, memberSid],
      byId: {
        [sid]: makeSessionSummary({ id: sid, title }),
        [memberSid]: makeSessionSummary({ id: memberSid, title: 'Scout-1', origin: 'subagent' }),
      },
      projectionsBySession: {
        [sid]: { state: 'ready', error: null, values: { researchRun: proj } },
      },
    })

  // 1. 已交付且终稿可用 → 撤掉三步教学，主按钮 guide-open-final 直达终稿，次按钮保留 guide-open-status
  const resourceCalls: Array<{ addr: string; opts: unknown }> = []
  const tabCalls: Array<{ kind: string; opts: unknown }> = []
  const availableStore = createFinalAvailabilityStore({
    runSource: () => makeMaliciousRunSource({ tree: { drt_demo: { final: { 'v1.md': '# 终稿' } } } }).source,
  })
  try {
    const deliveredView = render(createElement(ResearchGuideTab, makeResearchGuideTabProps({
      sessionId: sid,
      t: tUiZh,
      finalAvailability: availableStore,
      useSessions: makeSelectorHook(makeSessions({
        schemaVersion: 1, slug: 'demo', phase: 'delivered', hitlKind: null, deliveredPath, updatedAt: 1000,
      })),
      useTabInfo: () => makeSidebarRightTabInfo({
        tab: {
          actions: {
            openResource: (addr, opts) => { resourceCalls.push({ addr, opts }) },
            openTab: (kind, opts) => { tabCalls.push({ kind, opts }) },
          },
        },
      }),
    })))
    await waitFor(() => {
      assert.equal(availableStore.peek({ sessionId: sid, deliveredPath }), 'available')
    })
    assert.equal(deliveredView.container.querySelector('[data-testid="deep-research-guide"]')?.getAttribute('data-guide-mode'), 'delivered')
    assert.doesNotMatch(deliveredView.container.textContent ?? '', /三步节奏/, '已交付态不得再展示“去左侧提问”的三步说明书')
    assert.match(deliveredView.container.textContent ?? '', /芯片格局调研/)
    const openFinalBtn = deliveredView.container.querySelector('[data-testid="guide-open-final"]')
    const openStatusBtn = deliveredView.container.querySelector('[data-testid="guide-open-status"]')
    assert.ok(openFinalBtn !== null && openStatusBtn !== null, '已交付态主入口打开报告、次入口保留 guide-open-status')
    fireEvent.click(openFinalBtn)
    fireEvent.click(openStatusBtn)
    assert.deepEqual(resourceCalls, [
      { addr: `dsh-resource://file/session/${sid}/${deliveredPath}`, opts: { replaceTab: true } },
    ])
    assert.deepEqual(tabCalls, [{ kind: 'research-status', opts: { replaceTab: true } }])
    deliveredView.unmount()
  } finally {
    availableStore.dispose()
  }

  // 2. 已交付但终稿缺失（未预热 store：证明 ResearchGuideTab 自身 useEffect 触发 ensure 并翻转到 final_missing）
  const missingStore = createFinalAvailabilityStore({
    runSource: () => makeMaliciousRunSource({ tree: { drt_demo: { 'question.md': '# q' } } }).source,
  })
  try {
    const missingView = render(createElement(ResearchGuideTab, makeResearchGuideTabProps({
      sessionId: sid,
      t: tUiZh,
      finalAvailability: missingStore,
      useSessions: makeSelectorHook(makeSessions({
        schemaVersion: 1, slug: 'demo', phase: 'delivered', hitlKind: null, deliveredPath, updatedAt: 1000,
      })),
    })))
    await waitFor(() => {
      assert.equal(
        missingView.container.querySelector('[data-testid="deep-research-guide"]')?.getAttribute('data-guide-mode'),
        'final_missing',
      )
    })
    assert.equal(missingView.container.querySelector('[data-testid="guide-open-final"]'), null, '终稿缺失时不得给出打不开的打开报告按钮')
    assert.ok(missingView.container.querySelector('[data-testid="guide-open-status"]') !== null)
    missingView.unmount()
  } finally {
    missingStore.dispose()
  }

  // 3. 已交付但探测通道报错（unknown）→ 按 BUG-772 不得把读失败冒充缺失，保持 delivered
  const unknownStore = createFinalAvailabilityStore({
    runSource: () => makeMaliciousRunSource({
      tree: { drt_demo: { final: { 'v1.md': '# 终稿' } } },
      fileFaults: { [deliveredPath]: 'unreadable' },
    }).source,
  })
  try {
    const unknownView = render(createElement(ResearchGuideTab, makeResearchGuideTabProps({
      sessionId: sid,
      t: tUiZh,
      finalAvailability: unknownStore,
      useSessions: makeSelectorHook(makeSessions({
        schemaVersion: 1, slug: 'demo', phase: 'delivered', hitlKind: null, deliveredPath, updatedAt: 1000,
      })),
    })))
    await waitFor(() => {
      assert.equal(unknownStore.peek({ sessionId: sid, deliveredPath }), 'unknown')
    })
    assert.equal(unknownView.container.querySelector('[data-testid="deep-research-guide"]')?.getAttribute('data-guide-mode'), 'delivered')
    assert.ok(unknownView.container.querySelector('[data-testid="guide-open-final"]') !== null)
    unknownView.unmount()
  } finally {
    unknownStore.dispose()
  }

  // 4. 队友子智能体会话（BUG-653 同源观测）→ 解算父 Lead 的 delivered 态并用父 Lead ID 打开终稿，不误退回三步教学
  const subagentResourceCalls: Array<{ addr: string; opts: unknown }> = []
  const subagentView = render(createElement(ResearchGuideTab, makeResearchGuideTabProps({
    sessionId: memberSid,
    t: tUiZh,
    useSession: makeSelectorHook(makeSessionSnapshot({
      subagent: { address: { parentSessionId: sid, childSessionId: memberSid, mode: 'one-shot' } },
    })),
    useSessions: makeSelectorHook(makeSessions({
      schemaVersion: 1, slug: 'demo', phase: 'delivered', hitlKind: null, deliveredPath, updatedAt: 1000,
    })),
    useTabInfo: () => makeSidebarRightTabInfo({
      tab: {
        actions: {
          openResource: (addr, opts) => { subagentResourceCalls.push({ addr, opts }) },
        },
      },
    }),
  })))
  assert.equal(subagentView.container.querySelector('[data-testid="deep-research-guide"]')?.getAttribute('data-guide-mode'), 'delivered')
  assert.doesNotMatch(subagentView.container.textContent ?? '', /三步节奏/)
  const subFinalBtn = subagentView.container.querySelector('[data-testid="guide-open-final"]')
  assert.ok(subFinalBtn !== null)
  fireEvent.click(subFinalBtn)
  assert.deepEqual(subagentResourceCalls, [
    { addr: `dsh-resource://file/session/${sid}/${deliveredPath}`, opts: { replaceTab: true } },
  ])
  subagentView.unmount()

  // 5. HITL 待确认 → mode=hitl，无三步说明书，英文同样零 CJK
  const hitlView = render(createElement(ResearchGuideTab, makeResearchGuideTabProps({
    sessionId: sid,
    t: tEn,
    useSessions: makeSelectorHook(makeSessions({
      schemaVersion: 1, slug: 'demo', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 1000,
    }, 'Chip landscape')),
  })))
  assert.equal(hitlView.container.querySelector('[data-testid="deep-research-guide"]')?.getAttribute('data-guide-mode'), 'hitl')
  assert.match(hitlView.container.textContent ?? '', /Decision Needed/)
  assert.doesNotMatch(hitlView.container.textContent ?? '', /[\u4e00-\u9fff]/, 'EN 渲染不得漏出中文')
  hitlView.unmount()

  // 6. 常规 running 与重跑中 → mode=active，无三步说明书、无 guide-open-final
  for (const proj of [
    { schemaVersion: 1 as const, slug: 'demo', phase: 'running' as const, hitlKind: null, deliveredPath: null, updatedAt: 1500 },
    { schemaVersion: 1 as const, slug: 'demo', phase: 'delivered' as const, hitlKind: null, deliveredPath, reopenedAt: 2000, updatedAt: 2000 },
  ]) {
    const activeView = render(createElement(ResearchGuideTab, makeResearchGuideTabProps({
      sessionId: sid,
      t: tUiZh,
      useSessions: makeSelectorHook(makeSessions(proj)),
    })))
    assert.equal(activeView.container.querySelector('[data-testid="deep-research-guide"]')?.getAttribute('data-guide-mode'), 'active')
    assert.equal(activeView.container.querySelector('[data-testid="guide-open-final"]'), null)
    activeView.unmount()
  }
})

// 负例留证 2026-12-07：BUG-716——DockKit 浮动窗误把 tab.sidebar.fullscreen 当自身全屏态，渲染停靠返回按钮并在预填草稿时误切换停靠侧栏全屏；红配方：状态/证据页签改回裸读 sidebar.fullscreen → 本例红。
test('BUG-716 DockKit 浮动窗：状态与证据页签均不受 tab.sidebar.fullscreen 劫持，浮窗内隐藏停靠返回对话钮与 toggleFullscreen', async () => {
  const { ResearchEvidenceTab } = await import('../../../packages/deep-research-pack/src/client/research-evidence/index.ts')
  const run = makeMaliciousRunSource({
    tree: {
      drt_float: {
        evidence: {
          'e1.md': '---\nsource_url: https://example.org/e1\nquality: A\nsource_tier: primary\n---\n\n# 证据卡\n',
        },
      },
    },
  })
  let toggleCalls = 0
  try {
    const evView = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
      sessionId: SessionId('s1'),
      t: makePackTranslator(zh),
      useTabInfo: () => makeSidebarRightTabInfo({
        sidebar: { fullscreen: true },
        panel: { isFloating: true },
        tab: {
          navigation: { address: 'dsh-resource://file/session/s1/drt_float/evidence/e1.md' },
          visible: true,
          actions: { openTab: () => {}, bindCommands: () => () => {} },
        },
      }),
      runSource: () => run.source,
      inputActions: makeInputActions({
        captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
        insertText: () => true,
        setDraft: () => {},
      }),
      toggleFullscreen: () => { toggleCalls += 1 },
    })))
    await flushUi(act)
    await flushUi(act)
    const insertBtn = evView.container.querySelector('[data-testid="evidence-insert-ref"]')
    assert.ok(insertBtn, '证据卡浮窗应渲染引用插入按钮')
    await act(async () => { fireEvent.click(insertBtn) })
    assert.equal(toggleCalls, 0, 'BUG-716：浮动证据窗插入引用不得误调底层停靠侧栏 toggleFullscreen')
    cleanup()

    const emptyFollow = async function* (): AsyncGenerator<JournalFrame> {
      yield {
        kind: 'history',
        events: [{ type: 'tool/call', seq: 1, data: { name: 'ask_user_question', arguments: '{}' } }],
      }
    }
    const statusView = render(createElement(ResearchStatusTab, makeResearchStatusTabProps({
      sessionId: SessionId('s1'),
      t: makePackTranslator(zh),
      follow: emptyFollow,
      useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: SessionId('s1') })),
      useSessions: makeSelectorHook(makeSessionListState()),
      useTabInfo: () => makeSidebarRightTabInfo({
        sidebar: { fullscreen: true },
        panel: { isFloating: true },
        tab: {
          actions: { bindCommands: () => () => {} },
        },
      }),
      runSource: () => run.source,
      toggleFullscreen: () => { toggleCalls += 1 },
    })))
    await flushUi(act)
    await flushUi(act)
    assert.equal(statusView.container.querySelector('[data-testid="status-hitl-back-to-chat"]'), null, 'BUG-716：浮动状态窗不得显示停靠侧栏「返回对话」钮')
    assert.equal(toggleCalls, 0)
  } finally {
    cleanup()
  }
})

test('V7 M7/M8 InheritedBaselineCard 与 ProtocolCard：异常告警+索引提示、表层方法+点击展开视角与读错重试', async () => {
  const brokenSnap: DefaultsSnapshot = {
    phase: 'unreadable',
    value: { schema: 1, revision: 0 },
    problems: [{ field: 'file', code: 'parse', detail: 'defaults parse failed' }],
    warnings: [],
    methodDefault: null,
    methodConflict: true,
    methodRead: 'error',
    methodCount: 2,
    revision: 0,
    pending: false,
    outcome: null,
  }
  let fixClicked = 0
  const alertView = render(createElement(InheritedBaselineCard, {
    store: makeBaselineDefaultsStore(brokenSnap),
    sessionId: SessionId('s-broken'),
    onOpenDefaults: () => { fixClicked += 1 },
    t: wrapTranslator(zh),
  }))
  const alertEl = alertView.container.querySelector('[data-testid="status-inherited-baseline-alert"]')
  assert.ok(alertEl !== null, '损坏默认或方法库异常时 2A 必须显性展示告警')
  const fixBtn = alertView.container.querySelector('[data-testid="status-baseline-fix-btn"]')
  assert.ok(fixBtn !== null)
  await act(async () => { fireEvent.click(fixBtn) })
  assert.equal(fixClicked, 1)
  cleanup()

  const healthyView = render(createElement(InheritedBaselineCard, {
    store: makeBaselineDefaultsStore({
      phase: 'ready',
      value: { schema: 1, revision: 0 },
      problems: [],
      warnings: [],
      methodDefault: null,
      methodConflict: false,
      methodRead: 'ok',
      methodCount: 3,
      revision: 0,
      pending: false,
      outcome: null,
    }),
    sessionId: SessionId('s-healthy'),
    t: wrapTranslator(zh),
  }))
  const hint = healthyView.container.querySelector('[data-testid="status-method-index-hint"]')
  assert.ok(hint !== null)
  assert.match(hint.textContent ?? '', /共 8 条/)
  cleanup()

  let retryCalls = 0
  const protoView = render(createElement(ProtocolCard, {
    protocol: {
      state: 'ok',
      contract: {
        schema: 1,
        version: 1,
        status: 'draft',
        created: null,
        approvedAt: null,
        method: { id: 'custom-pricing', kind: 'custom', libraryName: '云定价对比', adjustments: ['加盲区'] },
        sourceScope: null,
        effort: { band: 'standard', nodesMax: 6, cellsMax: null, wavesMax: null },
        output: null,
        gates: null,
        deviations: [],
      },
    },
    hitlPending: true,
    questionLine: '对比三家公有云报价',
    resolvedLenses: { state: 'fallback_question', source: 'question', lenses: ['official', 'quant'] },
    onRetry: () => { retryCalls += 1 },
    t: wrapTranslator(zh),
  }))
  const surfaceMethod = protoView.container.querySelector('[data-testid="protocol-method-surface"]')
  assert.match(surfaceMethod?.textContent ?? '', /云定价对比/)
  const lensChip = protoView.container.querySelector('[data-testid="protocol-lenses"] button[data-lens-id="official"]')
  assert.ok(lensChip !== null)
  await act(async () => { fireEvent.click(lensChip) })
  const detail = protoView.container.querySelector('[data-testid="protocol-lens-detail"]')
  assert.match(detail?.textContent ?? '', /官方口径/)
  assert.match(detail?.textContent ?? '', /盲区边界/)
  cleanup()

  const unreadableLensesView = render(createElement(ProtocolCard, {
    protocol: {
      state: 'ok',
      contract: {
        schema: 1,
        version: 1,
        status: 'draft',
        created: null,
        approvedAt: null,
        method: null,
        sourceScope: null,
        effort: null,
        output: null,
        gates: null,
        deviations: [],
      },
    },
    hitlPending: false,
    resolvedLenses: { state: 'unreadable', source: 'none', lenses: [] },
    onRetry: () => { retryCalls += 1 },
    t: wrapTranslator(zh),
  }))
  const unreadableBtn = unreadableLensesView.container.querySelector('[data-testid="protocol-lenses-unreadable"] button')
  assert.ok(unreadableBtn !== null)
  await act(async () => { fireEvent.click(unreadableBtn) })
  assert.equal(retryCalls, 1)
  cleanup()
})

// ── 自 final-studio-r2.spec.ts 归位（跨 status/final/pill 域）──
test('BUG-672 队员子会话打开终稿/证据卡/顶栏胶囊：分离 resourceSessionId 与 expectedSessionId，且 ResearchFinalTab 读地址 sessionId', async () => {
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/index.ts')
  const { makeResearchHeaderPillProps } = await import('../client-fixture-helpers.ts')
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
      useTabInfo: () => makeSidebarRightTabInfo({ sidebar: { fullscreen: false }, tab: { navigation: { address: 'dsh-resource://file/session/lead-1/drt_demo/final/v1.md' }, visible: true, actions: { openTab: () => {}, bindCommands: () => () => {} } } }),
      runSource: (sid: SessionId) => { finalSids.push(sid); return source },
    })))
    await flushUi(act, 6)
    assert.ok(fv.container.textContent?.includes('正文'))
    assert.ok(finalSids.length > 0 && finalSids.every(s => s === 'lead-1'))
  } finally { cleanup() }
})
