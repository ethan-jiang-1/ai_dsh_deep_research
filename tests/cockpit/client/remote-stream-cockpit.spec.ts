// remote-stream-cockpit.spec.ts — 基于 DSH 原生 `@deepseek-ai/dsh-remote-mock`（W4）的驾驶舱活流集成回归。
//
// 为什么新建本文件（D60 宪章 W1 + W4，下沉原 client-load.entry.mjs pass-3 / pass-3b 活流断言）：
//   此前 `deliverables/presented` 活流推帧、上游流死亡/恢复横幅（BUG-023）、人性化活动流零原始事件名、
//   以及 `session/follow` 断连显性告警只能靠分钟级真浏览器 `client-load.entry.mjs`（甚至需真模型）观察。
//   本文件零手写假适配器：直接把生产 `createFollow(mock.remote)` 与 `browserRunSource(mock.remote.workspaceFiles, sid)`
//   挂在 DSH 原生 `RemoteMock`（`openStream` + `mock.streams.push/drained/fail` + `mock.assertNoUnmatched()`）
//   与 DSH 生产 `LocaleRuntime` 上，在 <200ms 进程内端到端驱动真实 wire 帧 → React 页签 DOM。
import { afterEach, onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { RemoteMock, ok as remoteOk, openStream } from '../../../vendor/dsh/packages/test-support/remote-mock/src/index.ts'
import { ResearchStatusTab, type ResearchStatusTabProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import { ResearchGraphTab, type ResearchGraphTabProps } from '../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx'
import { browserRunSource } from '../../../packages/deep-research-pack/src/client/contract/run-source-browser.ts'
import { createFollow } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { toolCall } from '../../fixtures/events.ts'
import { flushUi, loadRtl } from '../client-dom-helpers.ts'

const { render, fireEvent, cleanup, act } = await loadRtl()

function makeDshTranslator(lang = 'zh') {
  const ctx = new Context()
  const runtime = new LocaleRuntime(ctx)
  runtime.register('deepResearchPack', { zh, en })
  runtime.setLocale(lang)
  return { t: runtime.bind('deepResearchPack'), dispose: () => ctx.fiber.dispose() }
}

const { t: tZh } = makeDshTranslator('zh')

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

const emptySession = stubAs<SessionSnapshot>({})
const emptySessions: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
const emptyStatuses: SessionStatusSnapshot = new Map()
const stubTabInfo = (): ReturnType<ResearchStatusTabProps['useTabInfo']> =>
  stubAs<ReturnType<ResearchStatusTabProps['useTabInfo']>>({
    tab: stubAs<ReturnType<ResearchStatusTabProps['useTabInfo']>['tab']>({ visible: true }),
  })

afterEach(() => {
  cleanup()
})

const BUNDLE_FILES: Readonly<Record<string, string>> = {
  'drt_demo/question.md': '# 研究主题\n\n活流验证主题正文。\n',
  'drt_demo/leads.md': '# 线索\n\n- 线索一\n',
  'drt_demo/findings.md': '# 综合\n\n已交叉核实。\n',
  'drt_demo/evidence/e1.md': '---\nsource_url: https://example.org/a\nretrieved_at: 2026-11-01\nquality: A\nfound_by: analyst\nsupports: T1\n---\n\n有效证据正文。\n',
  'drt_demo/review.md': '# Review\nreadiness: PASS\n',
  'drt_demo/review/readiness.json': JSON.stringify({
    version: 2, readiness: 'PASS', conditional: false, round: 1,
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  }),
  'drt_demo/plan.md': '图版本：v1\n| id | kind | owner | deps | output |\n|---|---|---|---|---|\n| W1.1 | broad-scan | scout | — | leads.md |\n',
  'drt_demo/final/v1.md': '# 终稿 v1\n\n正式交付正文。\n',
  'drt_demo/delivered.json': JSON.stringify({
    version: 1, slug: 'demo', acceptedAt: '2026-11-29T00:00:00Z',
    gate: { status: 'PASS' },
    present: { path: 'drt_demo/final/v1.md', version: 1, callId: 'call-present-live' },
  }),
}

interface MockDirEntry {
  readonly name: string
  readonly type: 'file' | 'directory'
}

const BUNDLE_DIRS: Readonly<Record<string, readonly MockDirEntry[]>> = {
  '': [{ name: 'drt_demo', type: 'directory' }],
  'drt_demo': [
    { name: 'question.md', type: 'file' },
    { name: 'leads.md', type: 'file' },
    { name: 'findings.md', type: 'file' },
    { name: 'evidence', type: 'directory' },
    { name: 'review.md', type: 'file' },
    { name: 'review', type: 'directory' },
    { name: 'plan.md', type: 'file' },
    { name: 'final', type: 'directory' },
    { name: 'delivered.json', type: 'file' },
  ],
  'drt_demo/evidence': [{ name: 'e1.md', type: 'file' }],
  'drt_demo/review': [{ name: 'readiness.json', type: 'file' }],
  'drt_demo/final': [{ name: 'v1.md', type: 'file' }],
}

const notFound = (detail: string) => ({ ok: false, error: { code: 'workspace-file/not-found', message: detail } })
const snapshotFrame = (events: readonly unknown[]) => ({ type: 'snapshot', records: events.map(event => ({ event })) })
const liveEventFrame = (event: unknown) => ({ type: 'event', event })

/**
 * 直接把生产 `browserRunSource` 与 `createFollow` 挂在 DSH `RemoteMock` 真实 wire 协议上（零手写假适配器）。
 */
function wireRemoteBundle(mock: RemoteMock, { withReceipt = true }: { readonly withReceipt?: boolean } = {}) {
  mock.unary('workspaceFiles/list', (_sid: unknown, rel: unknown) => {
    const raw = (typeof rel === 'string' ? rel : '').replace(/^\/+|\/+$/g, '')
    const key = raw === '.' ? '' : raw
    const items = BUNDLE_DIRS[key]
    if (items === undefined) return notFound(`missing dir ${key}`)
    const filtered = withReceipt ? items : items.filter(e => e.name !== 'delivered.json')
    return remoteOk({ entries: filtered })
  })
  mock.unary('workspaceFiles/read', (_sid: unknown, rel: unknown) => {
    const key = (typeof rel === 'string' ? rel : '').replace(/^\/+/, '')
    if (!withReceipt && key === 'drt_demo/delivered.json') return notFound(`missing file ${key}`)
    const text = BUNDLE_FILES[key]
    if (text === undefined) return notFound(`missing file ${key}`)
    return remoteOk({ text, lines: text.split('\n').length, eof: true, version: `${key}:v1` })
  })
  mock.unary('workspaceFiles/stat', (_sid: unknown, rel: unknown) => {
    const key = (typeof rel === 'string' ? rel : '').replace(/^\/+/, '')
    if (!withReceipt && key === 'drt_demo/delivered.json') return notFound(`missing file ${key}`)
    if (BUNDLE_FILES[key] === undefined) return notFound(`missing file ${key}`)
    return remoteOk({ version: `${key}:v1` })
  })

  const runSource = (sid: SessionId) => browserRunSource(mock.remote.workspaceFiles, sid)
  const follow = createFollow(mock.remote)
  return { runSource, follow }
}

test('W4 RemoteMock 活流推帧：deliverables/presented 推送即时点亮已交付态 + 零原始事件名噪音 + assertNoUnmatched', async () => {
  const mock = RemoteMock.create()
  mock.stream('session/follow', openStream([
    snapshotFrame([
      { type: 'session/header', seq: 1, time: 1790522600000, data: {} },
      toolCall({ name: 'write', arguments: { path: 'drt_demo/question.md' } }),
      toolCall({ name: 'web_search', callId: 'c-search', arguments: { queries: ['DSH architecture'] } }),
      { type: 'step/end', seq: 5, time: 1790522607000, data: {} },
    ]),
  ]))
  const { runSource, follow } = wireRemoteBundle(mock, { withReceipt: false })

  const { container } = render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
    sessionId: SessionId('s-live'),
    t: tZh,
    useTabInfo: stubTabInfo,
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    openFinal: () => {},
    revealStatusTab: () => {},
    follow,
    runSource,
  })))

  await mock.streams.opened('session/follow', 1)
  await flushUi(act)

  // 初始尚未收到 deliverables/presented：验证人性化活动行在场且零原始内部事件名泄漏
  const activityToggle = [...container.querySelectorAll('button, [role="button"]')].find(b => /研究活动流/.test(b.textContent ?? ''))
  if (activityToggle !== undefined && container.querySelectorAll('[data-activity-row]').length === 0) {
    fireEvent.click(activityToggle)
    await flushUi(act)
  }
  const rowsBefore = container.querySelectorAll('[data-activity-row]').length
  assert.ok(rowsBefore >= 1, `应渲染至少 1 条人性化活动行（实际 ${rowsBefore}）`)
  const textBefore = container.textContent ?? ''
  for (const raw of ['step/end', 'step/start', 'tool/call', 'assistant/message', 'turn/end', 'turn/start']) {
    assert.equal(textBefore.includes(raw), false, `活动流不得泄漏原始事件名 ${raw}`)
  }
  assert.equal(container.querySelector('[data-testid="status-delivered-badge"]') !== null, false, 'present 事件前不得显示已交付徽标')

  // 通过 DSH RemoteMock 活流推送真实 wire `event` 帧（deliverables/presented）→ 不重挂直接亮交付态
  await act(async () => {
    mock.streams.push('session/follow', liveEventFrame({
      type: 'deliverables/presented',
      seq: 6,
      time: 1790522620000,
      data: { turn: 2, callId: 'call-present-live', files: [{ path: 'drt_demo/final/v1.md', title: '审计版 v1' }] },
    }))
    await mock.streams.drained('session/follow')
  })
  await flushUi(act)

  assert.equal(container.querySelector('[data-testid="status-delivered-badge"]') !== null, true, '活流推入 deliverables/presented 后必须即时亮出已交付徽标')
  assert.match(container.textContent ?? '', /读终稿/, '活流交付后必须出现读终稿入口')
  mock.assertNoUnmatched()
})

test('W4 RemoteMock 活流故障与恢复：上游流死亡即时显示恢复指引，后续成功回合即时清除', async () => {
  const mock = RemoteMock.create()
  mock.stream('session/follow', openStream([
    snapshotFrame([
      toolCall({ name: 'write', arguments: { path: 'drt_demo/question.md' } }),
    ]),
  ]))
  const { runSource, follow } = wireRemoteBundle(mock, { withReceipt: false })

  const { container } = render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
    sessionId: SessionId('s-stream-err'),
    t: tZh,
    useTabInfo: stubTabInfo,
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    openFinal: () => {},
    revealStatusTab: () => {},
    follow,
    runSource,
  })))

  await mock.streams.opened('session/follow', 1)
  await flushUi(act)
  assert.doesNotMatch(container.textContent ?? '', /上游模型流连续异常/, '健康流不得误报上游流异常')

  // 推送末位回合流错误终结 → 立即浮出「上游模型流连续异常」恢复指引
  await act(async () => {
    mock.streams.push('session/follow', liveEventFrame({
      type: 'turn/end',
      seq: 10,
      time: 1790522630000,
      data: { turn: 2, reason: { kind: 'error', error: { code: 'MALFORMED_RESPONSE', message: 'event precedes message_start' } } },
    }))
    await mock.streams.drained('session/follow')
  })
  await flushUi(act)
  assert.match(container.textContent ?? '', /上游模型流连续异常/, '末位回合流错误终结必须即时显示恢复指引')

  // 推送新回合恢复成功 → 恢复指引必须自动撤回
  await act(async () => {
    mock.streams.push('session/follow', liveEventFrame({ type: 'turn/start', seq: 11, time: 1790522640000, data: { turn: 3 } }))
    mock.streams.push('session/follow', liveEventFrame({ type: 'turn/end', seq: 12, time: 1790522650000, data: { turn: 3, reason: { kind: 'stop' } } }))
    await mock.streams.drained('session/follow')
  })
  await flushUi(act)
  assert.doesNotMatch(container.textContent ?? '', /上游模型流连续异常/, '新回合正常结束后必须撤回流异常横幅')
  mock.assertNoUnmatched()
})

test('W4 RemoteMock 活流断连：session/follow fail 时 ResearchGraphTab 显性告警且有界重连（3 次即停）', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  onTestFinished(() => { vi.useRealTimers() })
  const mock = RemoteMock.create()
  let opens = 0
  mock.stream('session/follow', (_args, handle) => {
    opens += 1
    handle.fail(new Error('gateway sse dropped'))
  })
  const { runSource, follow } = wireRemoteBundle(mock, { withReceipt: false })

  const { container } = render(createElement(ResearchGraphTab, stubAs<ResearchGraphTabProps>({
    sessionId: SessionId('s-graph-drop'),
    t: tZh,
    useTabInfo: stubTabInfo,
    useSession: selectorHookOf(emptySession),
    useSessions: selectorHookOf(emptySessions),
    useSessionStatus: selectorHookOf(emptyStatuses),
    runSource,
    follow,
  })))

  const flushMicrotasks = () => act(async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve()
  })

  await flushMicrotasks()
  assert.equal(opens, 1, '首次挂载应打开 1 条 session/follow 流')
  assert.match(
    container.textContent ?? '',
    /绑定状态读取失败/,
    'session/follow 断连后图谱页签必须立即显性报「绑定状态读取失败」，不得假装未绑定/空白',
  )

  // 推进有界重连（2s × 5 次 tick）：最多重试 3 次（总计 4 次 open），不无限打网关
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      vi.advanceTimersByTime(2_000)
      for (let j = 0; j < 6; j += 1) await Promise.resolve()
    })
  }
  assert.equal(opens, 4, '有界重连必须在 3 次重试（总计 4 次 open）后停止，不得死循环重连')
  assert.match(container.textContent ?? '', /绑定状态读取失败/, '重试耗尽后仍须保留错误态')
  mock.assertNoUnmatched()
})
