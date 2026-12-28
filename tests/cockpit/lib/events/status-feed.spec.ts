// 状态页数据装配：HITL2 锚点的交付事实 = present 见证，不是 final.md 在场（BUG-094）；
// 切会话清空旧 journal 投影（BUG-087）。
// 负例留证 2026-11-12：BUG-094——修复前 deriveAnchors 收 final.md 在场即判 HITL2 passed；
// BUG-087——修复前 useStatusFeed 切会话不重置 journalEvents/journalSeen。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { deriveAnchors } from '../../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import {
  ABSENT_READS,
  collectStatusNotices,
  INITIAL_STATUS_FEED_STATE,
  reduceStatusFeed,
  type StatusFeedState,
} from '../../../../packages/deep-research-pack/src/client/research-status/status-state.ts'
import {
  ResearchStatusTab,
  type FollowTarget,
  type JournalFrame,
  type ResearchStatusTabProps,
} from '../../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import { useStatusFeed, type StatusFeed } from '../../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { toolCall } from '../../../fixtures/events.ts'
import { flushMicrotasks, flushUi, loadRtl, makeMaliciousRunSource } from '../../client-dom-helpers.ts'

const { render, act, cleanup } = await loadRtl()
function stubAs<T>(partial: Partial<T>): T { return partial as T }
const ZH_DICT: Readonly<Record<string, string>> = zh
const tZh: TranslateNS<'deepResearchPack'> = (key, params) => {
  const raw = ZH_DICT[key] ?? key
  if (params === undefined) return raw
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => {
    const val = params[k]
    return typeof val === 'string' || typeof val === 'number' ? String(val) : `{${k}}`
  })
}

afterEach(() => {
  cleanup()
})

function makeFollow(eventsBySession: Readonly<Record<string, readonly unknown[]>>) {
  return async function* (target: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> {
    const sid = typeof target === 'string' ? target : target.childSessionId
    yield { kind: 'history', events: eventsBySession[sid] ?? [] }
    await new Promise<void>((resolve) => {
      if (signal.aborted) { resolve(); return }
      signal.addEventListener('abort', () => { resolve() }, { once: true })
    })
  }
}

const EMPTY_SESSIONS = stubAs<SessionListState>({ ids: [], byId: {}, phase: 'ready', projectionsBySession: {} })
const EMPTY_STATUSES: SessionStatusSnapshot = new Map()

function makeStatusProps(overrides: {
  readonly sessionId: SessionId
  readonly follow: ResearchStatusTabProps['follow']
  readonly runSource: ResearchStatusTabProps['runSource']
}): ResearchStatusTabProps {
  return stubAs<ResearchStatusTabProps>({
    sessionId: overrides.sessionId,
    t: tZh,
    useSession: sel => sel(stubAs<SessionSnapshot>({})),
    useSessions: sel => sel(EMPTY_SESSIONS),
    useSessionStatus: sel => sel(EMPTY_STATUSES),
    follow: overrides.follow,
    runSource: overrides.runSource,
    revealStatusTab: () => {},
    openFinal: () => {},
    useTabInfo: () => stubAs<SidebarRightTabInfo>({ tab: stubAs<SidebarRightTabInfo['tab']>({ visible: true }) }),
  })
}

function makeFeedHarness(runSource: ResearchStatusTabProps['runSource']) {
  const ref: { current: StatusFeed | undefined } = { current: undefined }
  function Harness(props: { readonly sessionId: SessionId; readonly follow: ResearchStatusTabProps['follow'] }) {
    ref.current = useStatusFeed(makeStatusProps({ sessionId: props.sessionId, follow: props.follow, runSource }))
    return null
  }
  return { ref, Harness }
}

test('BUG-094 HITL2 锚点：final.md 在场但 present 缺席 → 不是 passed', () => {
  const anchors = deriveAnchors([], { question: true, delivered: false })
  assert.equal(anchors.find(a => a.key === 'anchor-2')?.state, 'upcoming')
  const presented = deriveAnchors([], { question: true, delivered: true })
  assert.equal(presented.find(a => a.key === 'anchor-2')?.state, 'passed')
})

test('BUG-087 接线：切会话清空 journalEvents/rows/journalSeen', async () => {
  const dirty: StatusFeedState = {
    ...INITIAL_STATUS_FEED_STATE,
    journalEvents: [{ type: 'e' }],
    journalSeen: true,
    hitl: { pending: true, since: '1' },
  }
  const reset = reduceStatusFeed(dirty, { kind: 'reset-session' })
  assert.deepEqual(reset.journalEvents, [])
  assert.equal(reset.journalSeen, false)
  assert.deepEqual(reset.hitl, { pending: false, since: undefined })

  const run = makeMaliciousRunSource({
    tree: { drt_a: { 'question.md': '# Q\n\nBody\n', 'final.md': '# Draft\n\nBody\n' } },
  })
  const getRunSource = () => run.source
  const { ref, Harness } = makeFeedHarness(getRunSource)
  const follow = makeFollow({
    s1: [toolCall({ name: 'write', arguments: { file_path: 'drt_a/question.md' } })],
    s2: [],
  })
  const view = render(createElement(Harness, { sessionId: SessionId('s1'), follow }))
  try {
    await flushUi(act, 4)
    assert.equal(ref.current?.journalSeen, true)
    assert.equal(ref.current?.face?.delivered, false, 'final.md 在盘无 present 时不得视为 delivered')
    view.rerender(createElement(Harness, { sessionId: SessionId('s2'), follow }))
    assert.equal(ref.current?.trust.kind, 'unbound', '切会话首帧必须清旧绑定')
    assert.deepEqual(ref.current?.journalEvents, [])
  } finally {
    view.unmount()
  }
})

// 负例留证 2026-11-13：BUG-117——切会话只清 journal，旧 trust/face 继续驱动扫描；
// BUG-118——leads/findings 仍用 names.has。还原法 = 删 policy reset / 改回 names.has。
test('BUG-117/118 切会话清 trust/face/unbound；leads/findings 读入工件而非 hasFile', async () => {
  const dirty: StatusFeedState = {
    ...INITIAL_STATUS_FEED_STATE,
    trust: { kind: 'bound', slug: 'old', boundBy: 'write' },
    face: null,
    unbound: true,
    kickoffHold: true,
    memberSummaries: { a: { rows: [], searchCount: 1, fetchCount: 0, errorCount: 0 } },
  }
  const reset = reduceStatusFeed(dirty, { kind: 'reset-session' })
  assert.deepEqual(reset.trust, { kind: 'unbound' })
  assert.equal(reset.face, null)
  assert.equal(reset.unbound, false)
  assert.equal(reset.kickoffHold, false)
  assert.deepEqual(reset.memberSummaries, {})

  const emptyRun = makeMaliciousRunSource({
    tree: { drt_empty: { 'question.md': '# Q\n\nBody\n', 'leads.md': '# Leads\n', 'findings.md': '' } },
  })
  const getRunSource = () => emptyRun.source
  const { ref, Harness } = makeFeedHarness(getRunSource)
  const follow = makeFollow({
    s1: [toolCall({ name: 'write', arguments: { file_path: 'drt_empty/question.md' } })],
  })
  const view = render(createElement(Harness, { sessionId: SessionId('s1'), follow }))
  try {
    await flushUi(act, 4)
    assert.equal(ref.current?.reads.leads, 'ok')
    assert.equal(ref.current?.reads.findings, 'empty', '空 findings.md 必须判 empty 而非按文件存在判 ok')
    assert.equal(ref.current?.face?.leadsIssue, 'body-empty', '仅标题的 leads.md 经 hasBodyText 判 body-empty')
    assert.equal(ref.current?.face?.findingsIssue, 'empty')
  } finally {
    view.unmount()
  }
})

// 负例留证 2026-11-13：D51——状态页 readiness 曾只读 review.md 散文，与门禁（读声明件）分叉。
// 红配方：把 useStatusFeed 的声明读取删掉、退回 terminalReadiness → 本组断言红。
test('D51 接线：状态页读 review/readiness.json，并与门禁共用 readinessOfSources', async () => {
  const mismatchRun = makeMaliciousRunSource({
    tree: {
      drt_d51: {
        'question.md': '# Q\n\nBody\n',
        'review.md': '# Review\n\nreadiness: PASS\n',
        review: {
          'readiness.json': JSON.stringify({
            version: 2, readiness: 'FAIL', conditional: false, round: 1, at: '2026-12-20T00:00:00Z',
            counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
          }),
        },
      },
    },
  })
  const getRunSource = () => mismatchRun.source
  const { ref, Harness } = makeFeedHarness(getRunSource)
  const follow = makeFollow({
    s1: [toolCall({ name: 'write', arguments: { file_path: 'drt_d51/question.md' } })],
  })
  const view = render(createElement(Harness, { sessionId: SessionId('s1'), follow }))
  try {
    await flushUi(act, 4)
    assert.equal(ref.current?.reads.readiness, 'ok')
    assert.equal(ref.current?.reviewVerdict, 'conflict', 'review.md PASS 与 readiness.json FAIL 冲突必须判 conflict')
  } finally {
    view.unmount()
  }
})

// 负例留证 2026-11-22：BUG-358/359/360——旧实现把 openRun/read/list 的 Outcome 折成 null/0，
// 视图无法区分读失败与缺席/空/进度。红配方：把 readArtifact/readStateOf 换回 `ok ? ... : null/0` → 本组断言红。
test('BUG-358/359/360 接线：bundle/review/evidence 的 Outcome 进 reads 三态，不折平', async () => {
  const failedBundle = reduceStatusFeed(INITIAL_STATUS_FEED_STATE, {
    kind: 'scan-bundle-failed',
    reads: { ...ABSENT_READS, bundle: 'unreadable' },
  })
  assert.equal(failedBundle.reads.bundle, 'unreadable')
  assert.equal(failedBundle.scanSettled, true)

  const faultRun = makeMaliciousRunSource({
    tree: {
      drt_fault: {
        'question.md': '# Q\n\nBody\n',
        'review.md': '# Review\n',
        'delivered.json': '{bad',
        'final.md': '# Final\n',
        evidence: { 'e1.md': '# e1\n' },
      },
    },
    fileFaults: { 'drt_fault/review.md': 'unreadable' },
    dirFaults: { 'drt_fault/evidence': 'unreadable' },
  })
  const getRunSource = () => faultRun.source
  const { ref, Harness } = makeFeedHarness(getRunSource)
  const follow = makeFollow({
    s1: [toolCall({ name: 'write', arguments: { file_path: 'drt_fault/question.md' } })],
  })
  const view = render(createElement(Harness, { sessionId: SessionId('s1'), follow }))
  try {
    await act(async () => { await flushMicrotasks(30) })
    assert.equal(ref.current?.reads.bundle, 'ok')
    assert.equal(ref.current?.reads.review, 'unreadable')
    assert.equal(ref.current?.reads.evidence, 'unreadable')
    assert.equal(ref.current?.reads.receipt, 'invalid')
    assert.equal(ref.current?.reviewVerdict, 'unconfirmed')
    assert.equal(ref.current?.scanSettled, true)
    assert.equal(typeof ref.current?.retry, 'function')
  } finally {
    view.unmount()
  }
})

test('BUG-358/359/360/361…368 视图：失败/未定/空 keys 与数据驱动 notice 列表', async () => {
  const notices = collectStatusNotices({
    face: null,
    reads: { ...ABSENT_READS, bundle: 'ok', question: 'unreadable', review: 'unreadable', evidence: 'unreadable', plan: 'unreadable', final: 'unreadable' },
    reviewVerdict: 'unconfirmed',
  })
  assert.ok(notices.some(n => n.key === 'statusReviewReadFailed'))
  assert.ok(notices.some(n => n.key === 'statusPlanReadFailed'))

  const badRun = makeMaliciousRunSource({
    tree: {
      drt_bad: {
        'question.md': '   ',
        'plan.md': '# Plan\nnot a table\n',
        'delivered.json': '{broken',
        'leads.md': '',
        'findings.md': '',
        'review.md': '   ',
        evidence: { 'e1.md': '# e1\n' },
      },
    },
    dirFaults: { 'drt_bad/evidence': 'unreadable' },
  })
  const getRunSource = () => badRun.source
  const follow = makeFollow({
    s1: [toolCall({ name: 'write', arguments: { file_path: 'drt_bad/question.md' } })],
  })
  const view = render(createElement(ResearchStatusTab, makeStatusProps({
    sessionId: SessionId('s1'),
    follow,
    runSource: getRunSource,
  })))
  try {
    await flushUi(act, 6)
    const text = view.container.textContent ?? ''
    assert.ok(text.includes(zh.statusQuestionEmpty), '视图应显示 question 空提示')
    assert.ok(text.includes(zh.statusLeadsEmpty), '视图应显示 leads 空提示')
    assert.ok(text.includes(zh.statusFindingsEmpty), '视图应显示 findings 空提示')
    assert.ok(text.includes(zh.statusReviewEmpty), '视图应显示 review 空提示')
    assert.ok(text.includes(zh.statusPlanInvalid), '视图应显示 plan 非法提示')
    assert.ok(text.includes(zh.statusPlanInvalidDetail), '视图应显示 plan 非法明细')
    assert.ok(text.includes(zh.statusReceiptInvalid), '视图应显示回执非法提示')
    assert.ok(text.includes(zh.statusEvidenceReadFailed), '视图应显示 evidence 读失败提示')
    assert.ok(text.includes(zh.retry), '视图应提供重试入口')
  } finally {
    view.unmount()
  }
})
