// 起步卡的会话级瞬态、失败详情、已绑定工作区瘦身与最近研究续接（BUG-409 / BUG-410 / X5）。
//
// 负例留证 2026-11-24：
//   BUG-409——`choosing` / `chooseError` 不随 `sessionId` 复位：挂起的目录选择器把新会话的按钮
//   永久禁用；旧会话的失败提示在新会话继续显示。
//   BUG-410——非 `Error` 拒绝值走 `(error as Error).message`，详情退化成字面量 `undefined`。
// 红配方：删掉 `[sessionId]` 复位效应与代次守卫；把 `errorDetailOf` 换回 `(error as Error).message`。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useSyncExternalStore, type ComponentProps } from 'react'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { EMPTY_CONVERSATION_SNAPSHOT, type ConversationSnapshot } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId, WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { loadRtl } from '../client-dom-helpers.ts'
import { interpolate } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { StartCard } from '../../../packages/deep-research-pack/src/client/start-and-chrome/index.ts'
import type { DirectoryBrowseFace, DirectoryListingLike } from '../../../packages/deep-research-pack/src/client/contract/directory-browse.ts'
import {
  makeGlobalStandardProps,
  makeInputActions,
  makeInputState,
  makePackTranslator,
  makeSelectorHook,
  makeSessionListState,
  makeSessionSnapshot,
  makeSessionSummary,
  makeStartCardProps,
  makeWorkspaceSnapshot,
  makeWorkspaceView,
} from '../client-fixture-helpers.ts'

type StartCardProps = ComponentProps<typeof StartCard>
type StartSession = NonNullable<StartCardProps['session']>

const zhDict: Readonly<Record<string, string>> = zh
const t: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String(zhDict[key]), params)

const propsOf = (overrides: Partial<StartCardProps> = {}): StartCardProps => makeStartCardProps({
  sessionId: SessionId('s1'),
  workspaceTitle: null,
  workspacePath: null,
  listDir: async () => [],
  hasUserMessage: async () => false,
  chooseWorkspace: async () => {},
  t,
  ...overrides,
})

const chooseButton = (container: HTMLElement): HTMLButtonElement | null => {
  const el = container.querySelector('[data-testid=deep-research-choose-workspace]')
  return el instanceof HTMLButtonElement ? el : null
}

test('BUG-409 挂起的目录选择器不跨会话禁用按钮（旧 promise 不得改写新会话状态）', async () => {
  const rtl = await loadRtl()
  const never = new Promise<void>(() => {})
  const { container, rerender } = rtl.render(createElement(StartCard, propsOf({ chooseWorkspace: () => never })))
  try {
    await rtl.waitFor(() => { if (chooseButton(container) === null) throw new Error('wait') })
    const btn = chooseButton(container)
    assert.ok(btn !== null)
    rtl.fireEvent.click(btn)
    await rtl.act(async () => {})
    assert.equal(chooseButton(container)?.disabled, true, '前置：本会话内选择中应禁用')

    rerender(createElement(StartCard, propsOf({ sessionId: SessionId('s2'), chooseWorkspace: () => never })))
    await rtl.waitFor(() => { if (chooseButton(container)?.disabled !== false) throw new Error('wait enabled') })
    assert.equal(chooseButton(container)?.disabled, false, '切会话后按钮必须恢复可用')
    assert.doesNotMatch(container.textContent ?? '', /正在打开目录选择器/, '新会话不得显示旧会话的进行态')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-409 旧会话的失败提示不残留到新会话', async () => {
  const rtl = await loadRtl()
  const { container, rerender } = rtl.render(createElement(StartCard, propsOf({
    chooseWorkspace: async () => { throw new Error('user cancelled') },
  })))
  try {
    await rtl.waitFor(() => { if (chooseButton(container) === null) throw new Error('wait') })
    const btn = chooseButton(container)
    assert.ok(btn !== null)
    rtl.fireEvent.click(btn)
    await rtl.waitFor(() => { if (container.querySelector('[role=alert]') === null) throw new Error('wait alert') })

    rerender(createElement(StartCard, propsOf({ sessionId: SessionId('s2'), chooseWorkspace: async () => {} })))
    await rtl.waitFor(() => { if (container.querySelector('[role=alert]') !== null) throw new Error('alert leaked') })
    assert.equal(container.querySelector('[role=alert]'), null, '切会话后错误条必须清空')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-410 非 Error 拒绝值：错误详情携带真实原因，不是字面量 undefined', async () => {
  const rtl = await loadRtl()
  for (const rejection of ['EACCES: permission denied', { code: 'EACCES', message: 'permission denied' }, 42]) {
    const { container, unmount } = rtl.render(createElement(StartCard, propsOf({
      chooseWorkspace: async () => { throw rejection },
    })))
    try {
      await rtl.waitFor(() => { if (chooseButton(container) === null) throw new Error('wait') })
      const btn = chooseButton(container)
      assert.ok(btn !== null)
      rtl.fireEvent.click(btn)
      await rtl.waitFor(() => { if (container.querySelector('[role=alert]') === null) throw new Error('wait alert') })
      const alert = container.querySelector('[role=alert]')?.textContent ?? ''
      assert.doesNotMatch(alert, /undefined/, `拒绝值 ${JSON.stringify(rejection)} 的详情退化成 undefined`)
      assert.match(alert, /失败/)
    } finally {
      unmount()
    }
  }
  rtl.cleanup()
})

test('X5 已绑定有效工作区时不再渲染冗余大号工作区选择框，且展示 4 张核心管理起题灵感卡与最近 Run 续接', async () => {
  const rtl = await loadRtl()
  const inserted: string[] = []
  let submitted = 0
  const openedSessions: SessionId[] = []
  const openedFinals: Array<[SessionId, string]> = []
  const inputActions = makeInputActions({
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
    insertText: (text) => { inserted.push(text); return true },
    setDraft: (text) => { inserted.push(`draft:${text}`) },
    submit: () => { submitted += 1 },
  })
  const byId: Record<string, SessionSummary> = {
    s1: makeSessionSummary({ id: SessionId('s1'), cwd: '/tmp/ws1', blank: true }),
    's-active': makeSessionSummary({
      id: SessionId('s-active'),
      cwd: '/tmp/ws1',
      title: 'AI 芯片格局研究',
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'ai-chips', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 200 },
      },
    }),
    's-delivered': makeSessionSummary({
      id: SessionId('s-delivered'),
      cwd: '/tmp/ws1',
      title: '安理会五常研究',
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'un-sc', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_un-sc/final/readable-v1.md', updatedAt: 150 },
      },
    }),
  }
  const sessionsState: SessionListState = makeSessionListState({
    ids: [SessionId('s1'), SessionId('s-active'), SessionId('s-delivered')],
    byId,
    projectionsBySession: {},
  })
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: 'WS1',
    workspacePath: '/tmp/ws1',
    inputActions,
    useSessions: selector => selector(sessionsState),
    openSession: (sid) => { openedSessions.push(sid) },
    openSessionFinal: (sid, p) => { openedFinals.push([sid, p]) },
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start-template-landscape]') === null) throw new Error('wait template')
    })
    assert.equal(chooseButton(container), null, '已绑定工作区时不应重复显示选择工作区按钮')
    assert.ok(container.querySelector('[data-testid=deep-research-start-template-diligence]'), '应包含尽调灵感卡')
    assert.ok(container.querySelector('[data-testid=deep-research-start-template-compare]'), '应包含对比灵感卡')
    assert.equal(container.querySelectorAll('[data-testid^="deep-research-start-template-"]').length, 4, '首屏减负后应收敛为 4 张高频场景卡')

    const landscapeBtn = container.querySelector('[data-testid=deep-research-start-template-landscape]')
    assert.ok(landscapeBtn !== null)
    rtl.fireEvent.click(landscapeBtn)
    assert.equal(inserted.length, 1, '点击模板按钮必须写入草稿')
    assert.equal(inserted[0], `draft:${zh.startTplLandscapePrompt}`)
    assert.equal(submitted, 0, '点击模板按钮绝不得自动提交')

    // BUG-479：连续点击第二张灵感卡应替换草稿，避免两条完整模板被无分隔拼在一起
    const diligenceBtn = container.querySelector('[data-testid=deep-research-start-template-diligence]')
    assert.ok(diligenceBtn !== null)
    rtl.fireEvent.click(diligenceBtn)
    assert.equal(inserted[1], `draft:${zh.startTplDiligencePrompt}`, '连续点击不同起题模板卡应通过 setDraft 替换而非拼接')

    const recent = container.querySelector('[data-testid=deep-research-start-recent]')
    assert.ok(recent, '应渲染最近研究快捷续接条')
    const recentChipsBtn = recent.querySelector('[data-recent-slug="ai-chips"]')
    const recentUnscBtn = recent.querySelector('[data-recent-slug="un-sc"]')
    assert.ok(recentChipsBtn !== null && recentUnscBtn !== null)
    rtl.fireEvent.click(recentChipsBtn)
    rtl.fireEvent.click(recentUnscBtn)
    assert.deepEqual(openedSessions, ['s-active'])
    assert.deepEqual(openedFinals, [['s-delivered', 'drt_un-sc/final/readable-v1.md']])
  } finally {
    rtl.cleanup()
  }
})

test('StartCard 缺失 useInput 时的 fallback 分支仍经 insertDraftText 插入模板（零静默丢覆盖）', async () => {
  const rtl = await loadRtl()
  const inserted: string[] = []
  const inputActions = makeInputActions({
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
    insertText: (text) => { inserted.push(text); return true },
    setDraft: (text) => { inserted.push(`draft:${text}`) },
  })
  const baseProps = propsOf({
    workspaceTitle: 'WS1',
    workspacePath: '/tmp/ws1',
    inputActions,
  })
  const { useInput: _dropUseInput, ...withoutUseInput } = baseProps
  // StartCard 运行期兼容缺失 useInput（withOptionalFallback），而 PropsRuntime 类型将其标为必填。
  type StartCardWithoutUseInput = (props: Omit<StartCardProps, 'useInput'>) => ReturnType<typeof StartCard>
  const StartCardNoInput = StartCard as StartCardWithoutUseInput
  const { container } = rtl.render(createElement(StartCardNoInput, withoutUseInput))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start-template-landscape]') === null) throw new Error('wait template')
    })
    const landscapeBtn = container.querySelector('[data-testid=deep-research-start-template-landscape]')
    assert.ok(landscapeBtn !== null)
    rtl.fireEvent.click(landscapeBtn)
    assert.equal(inserted[0], zh.startTplLandscapePrompt, '缺失 useInput 时应回退到 insertDraftText')
  } finally {
    rtl.cleanup()
  }
})

test('R4 回访工作区已有 drt_* 且冷启动投影未水合时，StartCard 保持可见并提供工作台档案直达条', async () => {
  const rtl = await loadRtl()
  let hubOpened = 0
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: 'WS-Return',
    workspacePath: '/tmp/ws-return',
    listDir: async () => [
      { name: 'drt_a', type: 'directory' },
      { name: 'drt_b', type: 'directory' },
      { name: 'method-library.md', type: 'file' },
    ],
    openHub: () => { hubOpened += 1 },
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start-workspace-runs]') === null) throw new Error('wait workspace runs')
    })
    assert.ok(container.querySelector('[data-testid=deep-research-start-template-landscape]'), '回访工作区空白新会话也应展示意图起题卡')
    const strip = container.querySelector('[data-testid=deep-research-start-workspace-runs]')
    assert.match(strip?.textContent ?? '', /2/)
    const stripBtn = strip?.querySelector('button') ?? null
    assert.ok(stripBtn !== null)
    rtl.fireEvent.click(stripBtn)
    assert.equal(hubOpened, 1)
  } finally {
    rtl.cleanup()
  }
})

test('同会话启动对话后（sessionId 不变）：StartCard 随 DSH session/conversation 态同步收起', async () => {
  const rtl = await loadRtl()
  let hasUserCalls = 0
  const blankSession: StartSession = makeSessionSnapshot({
    sessionId: SessionId('s-live'),
    blank: true,
    promptAttempted: false,
    running: false,
    awaitingFirstTurn: false,
    pendingSubmissions: [],
    openState: 'open',
    subagent: null,
  })
  const makeConversationHook = (active: boolean): NonNullable<StartCardProps['useConversation']> => {
    const snap: ConversationSnapshot = {
      ...EMPTY_CONVERSATION_SNAPSHOT,
      activeTargets: active ? new Set(['chat']) : new Set(),
    }
    return makeSelectorHook(snap)
  }
  const { container, rerender } = rtl.render(createElement(StartCard, propsOf({
    sessionId: SessionId('s-live'),
    workspacePath: '/tmp/ws1',
    session: blankSession,
    useConversation: makeConversationHook(false),
    hasUserMessage: async () => { hasUserCalls += 1; return false },
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start]') === null) throw new Error('wait visible')
    })
    assert.equal(hasUserCalls, 1)

    // 1. 用户在当前空白会话发送首条消息：promptAttempted 同步翻 true，sessionId 保持 s-live
    rerender(createElement(StartCard, propsOf({
      sessionId: SessionId('s-live'),
      workspacePath: '/tmp/ws1',
      session: {
        ...blankSession,
        promptAttempted: true,
        pendingSubmissions: [{
          requestId: brandString<StartSession['pendingSubmissions'][number]['requestId']>('r1'),
          placement: 'transcript',
          time: 1_000,
          text: '',
          attachments: [],
        }],
      },
      useConversation: makeConversationHook(false),
      hasUserMessage: async () => false,
    })))
    assert.equal(container.querySelector('[data-testid=deep-research-start]') === null, true, '首条发送后 StartCard 必须同步消失')

    // 2. Agent 运行中且会话非空白、已有对话目标
    rerender(createElement(StartCard, propsOf({
      sessionId: SessionId('s-live'),
      workspacePath: '/tmp/ws1',
      session: { ...blankSession, blank: false, promptAttempted: true, running: true },
      useConversation: makeConversationHook(true),
      hasUserMessage: async () => false,
    })))
    assert.equal(container.querySelector('[data-testid=deep-research-start]') === null, true, '运行中对话不得残留 StartCard')
  } finally {
    rtl.cleanup()
  }
})

test('切到非空白会话或子会话时：即使 hasUserMessage 挂起/异常也不得闪现 StartCard', async () => {
  const rtl = await loadRtl()
  const never = new Promise<boolean>(() => {})
  const blankSession: StartSession = makeSessionSnapshot({
    sessionId: SessionId('s-blank'),
    blank: true,
    promptAttempted: false,
    running: false,
    awaitingFirstTurn: false,
    pendingSubmissions: [],
    openState: 'open',
    subagent: null,
  })
  const { container, rerender } = rtl.render(createElement(StartCard, propsOf({
    sessionId: SessionId('s-blank'),
    workspacePath: '/tmp/ws1',
    session: blankSession,
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start]') === null) throw new Error('wait blank')
    })

    // 切到仍在 loading 的非空白会话，且 hasUserMessage 永不结算 → 不得残留上一会话的 StartCard
    rerender(createElement(StartCard, propsOf({
      sessionId: SessionId('s-active'),
      workspacePath: '/tmp/ws1',
      session: { ...blankSession, sessionId: SessionId('s-active'), blank: false, openState: 'loading' },
      hasUserMessage: () => never,
      listDir: () => Promise.reject(new Error('network down')),
    })))
    assert.equal(container.querySelector('[data-testid=deep-research-start]') === null, true, '切到非空白会话不得残留上一会话 StartCard')

    // 切到 subagent 子会话 → 永远不显示 StartCard
    rerender(createElement(StartCard, propsOf({
      sessionId: SessionId('s-sub'),
      workspacePath: '/tmp/ws1',
      session: {
        ...blankSession,
        sessionId: SessionId('s-sub'),
        subagent: {
          address: {
            parentSessionId: SessionId('s-parent'),
            childSessionId: SessionId('s-sub'),
            mode: 'continuable',
          },
        },
      },
      hasUserMessage: async () => false,
    })))
    await rtl.act(async () => {})
    assert.equal(container.querySelector('[data-testid=deep-research-start]') === null, true, '子会话不得显示 StartCard')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-516（StartCard 最近研究未过滤 archivedSessionIds）、
// BUG-527（非 running 历史会话误绘 ongoing 旋转蓝点）、BUG-522（点过模板并手改后再次点选模板静默覆盖手打内容）。
test('BUG-516 & BUG-527：StartCard 过滤已归档最近研究，且对非 running 的历史课题画 idle 静默圆点', async () => {
  const rtl = await loadRtl()
  const byId: Record<string, SessionSummary> = {
    s1: makeSessionSummary({ id: SessionId('s1'), cwd: '/tmp/ws1', blank: true }),
    's-archived': makeSessionSummary({
      id: SessionId('s-archived'),
      cwd: '/tmp/ws1',
      title: '已归档显卡对比',
      running: false,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'archived-gpu', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 500 },
      },
    }),
    's-paused': makeSessionSummary({
      id: SessionId('s-paused'),
      cwd: '/tmp/ws1',
      title: '暂停的历史研究',
      running: false,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'paused-run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 400 },
      },
    }),
    's-live': makeSessionSummary({
      id: SessionId('s-live'),
      cwd: '/tmp/ws1',
      title: '正在运行的课题',
      running: true,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'live-run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 300 },
      },
    }),
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s1'), SessionId('s-archived'), SessionId('s-paused'), SessionId('s-live')],
    byId,
    projectionsBySession: {},
  })
  const workspacesState = makeWorkspaceSnapshot({
    items: [makeWorkspaceView({
      workspaceId: brandString<WorkspaceId>('ws-1'),
      title: 'ws1',
      path: '/tmp/ws1',
      sessionIds: [SessionId('s1'), SessionId('s-archived'), SessionId('s-paused'), SessionId('s-live')],
    })],
    archivedSessionIds: [SessionId('s-archived')],
    pinnedSessionIds: [],
  })
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: 'WS1',
    workspacePath: '/tmp/ws1',
    useSessions: selector => selector(sessionsState),
    useWorkspaces: selector => selector(workspacesState),
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start-recent]') === null) throw new Error('wait recent')
    })
    assert.equal(container.querySelector('[data-recent-slug="archived-gpu"]'), null, '已归档会话绝不能出现在继续最近研究')
    const pausedBtn = container.querySelector('[data-recent-slug="paused-run"]')
    const liveBtn = container.querySelector('[data-recent-slug="live-run"]')
    assert.ok(pausedBtn && liveBtn)
    assert.equal(pausedBtn.querySelector('[data-state]')?.getAttribute('data-state'), 'idle', '非 running 的历史会话必须呈 idle 静默点')
    assert.equal(liveBtn.querySelector('[data-state]')?.getAttribute('data-state'), 'ongoing', '真正运行中会话保留 ongoing 状态点')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-522：StartCard 点过模板后再经用户手动编辑，再次点选模板不得静默覆盖手打文本', async () => {
  const rtl = await loadRtl()
  let currentDraft = ''
  const inputActions = makeInputActions({
    captureInsertion: () => ({ start: currentDraft.length, end: currentDraft.length, draftRev: 1 }),
    insertText: (text) => { currentDraft += text; return true },
    setDraft: (text) => { currentDraft = text },
    submit: () => {},
  })
  const renderCard = () => createElement(StartCard, propsOf({
    workspaceTitle: 'WS1',
    workspacePath: '/tmp/ws1',
    inputActions,
    useInput: makeSelectorHook(makeInputState({
      draft: currentDraft, attachmentIds: [], draftRev: 1, phase: 'plain', occurrences: [], queue: [],
    })),
  }))
  const view = rtl.render(renderCard())
  const rerenderFn = view.rerender
  try {
    await rtl.waitFor(() => {
      if (view.container.querySelector('[data-testid=deep-research-start-template-landscape]') === null) throw new Error('wait tpl')
    })
    const tplLandscape = view.container.querySelector('[data-testid=deep-research-start-template-landscape]')
    assert.ok(tplLandscape !== null)
    rtl.fireEvent.click(tplLandscape)
    assert.equal(currentDraft, zh.startTplLandscapePrompt)
    rerenderFn(renderCard())

    // 未手动编辑时点第二张模板 → 干净替换
    const tplCompare = view.container.querySelector('[data-testid=deep-research-start-template-compare]')
    assert.ok(tplCompare !== null)
    rtl.fireEvent.click(tplCompare)
    assert.equal(currentDraft, zh.startTplComparePrompt, '未编辑时应干净替换')
    rerenderFn(renderCard())

    // 用户手打追加内容后点第三张模板 → 保留手打内容
    currentDraft = `${currentDraft}【我手打的补充需求】`
    rerenderFn(renderCard())
    const tplDiligence = view.container.querySelector('[data-testid=deep-research-start-template-diligence]')
    assert.ok(tplDiligence !== null)
    rtl.fireEvent.click(tplDiligence)
    assert.match(currentDraft, /【我手打的补充需求】/, '不得覆盖用户手写补充内容')
    assert.ok(currentDraft.includes(zh.startTplDiligencePrompt), '应在保留手写内容前提下填入所选模板')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-567——StartCard 用 `row.title ?? row.displayTitle ?? slug` 处理最近研究标题，
// 当 row.title 为 "" 或空白串时跳过回退，直接渲染空链接标题。
test('BUG-567 StartCard：recentRuns 遇到空串或纯空白 title 时回退到 displayTitle 或 drt_<slug>', async () => {
  const rtl = await loadRtl()
  const blankById: Record<string, SessionSummary> = {
    s1: makeSessionSummary({ id: SessionId('s1'), cwd: '/tmp/ws1', blank: true }),
    's-empty-title': makeSessionSummary({
      id: SessionId('s-empty-title'),
      cwd: '/tmp/ws1',
      title: '',
      displayTitle: '',
      running: false,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'fallback-slug', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 500 },
      },
    }),
    's-ws-title': makeSessionSummary({
      id: SessionId('s-ws-title'),
      cwd: '/tmp/ws1',
      title: '   ',
      displayTitle: '来自 displayTitle 的课题',
      running: false,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'disp-slug', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 400 },
      },
    }),
  }
  const sessionsBlank = makeSessionListState({
    ids: [SessionId('s1'), SessionId('s-empty-title'), SessionId('s-ws-title')],
    byId: blankById,
    projectionsBySession: {},
  })
  const workspacesBlank = makeWorkspaceSnapshot({
    items: [makeWorkspaceView({
      workspaceId: brandString<WorkspaceId>('ws-1'),
      title: 'ws1',
      path: '/tmp/ws1',
      sessionIds: [SessionId('s1'), SessionId('s-empty-title'), SessionId('s-ws-title')],
    })],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  })
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: 'WS1',
    workspacePath: '/tmp/ws1',
    useSessions: sel => sel(sessionsBlank),
    useWorkspaces: sel => sel(workspacesBlank),
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-recent-slug="fallback-slug"]') === null) throw new Error('wait recent')
    })
    assert.ok(
      container.querySelector('[data-recent-slug="fallback-slug"]')?.textContent?.includes('drt_fallback-slug'),
      'BUG-567：title 与 displayTitle 均为空白时须回退到 drt_fallback-slug',
    )
    assert.ok(
      container.querySelector('[data-recent-slug="disp-slug"]')?.textContent?.includes('来自 displayTitle 的课题'),
      'BUG-567：title 为空白串时须回退到非空 displayTitle',
    )
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-616——client/index.ts:280 对同一 (entry,sessionId) 只跑一次 inject()，
// 当 workspaces 处于 pending 时 workspacePath=null 被永久缓存：既误显目录选择框，又因 targetCwd=null
// 跳过跨工作区过滤泄漏其他工作区 recentRuns。
test('BUG-616 StartCard：workspaces 从 pending 就绪后响应更新工作区且 targetCwd=null 绝不泄漏他区 recentRuns', async () => {
  const rtl = await loadRtl()
  let workspacesState: WorkspaceSnapshot = makeWorkspaceSnapshot({
    phase: 'pending',
    items: [],
    archivedSessionIds: [],
  })
  const wsListeners = new Set<() => void>()
  const useWorkspaces: NonNullable<StartCardProps['useWorkspaces']> = (sel) => {
    const snap = useSyncExternalStore(
      (fn) => { wsListeners.add(fn); return () => { wsListeners.delete(fn) } },
      () => workspacesState,
    )
    return sel(snap)
  }
  const liveById: Record<string, SessionSummary> = {
    s1: makeSessionSummary({ id: SessionId('s1'), blank: true }),
    's-other': makeSessionSummary({
      id: SessionId('s-other'),
      cwd: '/tmp/ws-other',
      title: '他区研究',
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'other-run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 500 },
      },
    }),
    's-mine': makeSessionSummary({
      id: SessionId('s-mine'),
      cwd: '/tmp/ws1',
      title: '本区研究',
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'mine-run', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_mine-run/final/v1.md', updatedAt: 400 },
      },
    }),
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s1'), SessionId('s-other'), SessionId('s-mine')],
    byId: liveById,
    projectionsBySession: {},
  })

  // 模拟 DSH sessionInjectCache：props.workspacePath / props.workspaceTitle 首次被冻结为 null
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: null,
    workspacePath: null,
    useSessions: sel => sel(sessionsState),
    useWorkspaces,
  })))

  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start]') === null) throw new Error('wait start')
    })
    assert.equal(
      container.querySelector('[data-recent-slug="other-run"]') === null,
      true,
      'BUG-616：workspacePath 未知时绝不得跳过 cwd 过滤泄漏他区 recentRuns',
    )

    // workspaces 从 pending 就绪且绑定 s1 -> /tmp/ws1（props.workspacePath 依然为旧 null）
    await rtl.act(async () => {
      workspacesState = makeWorkspaceSnapshot({
        phase: 'ready',
        items: [makeWorkspaceView({
          workspaceId: brandString<WorkspaceId>('ws1'),
          title: 'WS1',
          path: '/tmp/ws1',
          sessionIds: [SessionId('s1')],
        })],
        archivedSessionIds: [],
      })
      for (const fn of wsListeners) fn()
    })

    await rtl.waitFor(() => {
      if (chooseButton(container) !== null) throw new Error('BUG-616：workspaces 就绪后应立即隐藏选择目录提示')
      if (container.querySelector('[data-recent-slug="mine-run"]') === null) throw new Error('BUG-616：就绪后应展示本区 recentRuns')
    })
    assert.equal(container.querySelector('[data-recent-slug="other-run"]') === null, true, '他区 run 仍不得泄漏')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-21：BUG-940——selectRecentRuns 只排 subagent，不读 projection.isSeeded /
// origin=rewind，也不按 (cwd, slug) 去重：同一 drt_<slug> 两行、fork 在前（BUG-852 修复漏掉的消费面）。
// 红配方：删掉 isSeeded/rewind 过滤或 (cwd,slug) 去重 → 本例红。
test('BUG-940 StartCard 最近研究：seeded fork / rewind 不进，同 (cwd,slug) 只留 parent 一行', async () => {
  const rtl = await loadRtl()
  const opened: string[] = []
  const byId: Record<string, SessionSummary> = {
    s1: makeSessionSummary({ id: SessionId('s1'), cwd: '/tmp/ws1', blank: true }),
    's-parent': makeSessionSummary({
      id: SessionId('s-parent'),
      cwd: '/tmp/ws1',
      title: '原研究',
      running: false,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'probe', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_probe/final/v1.md', updatedAt: 500 },
      },
    }),
    's-fork': makeSessionSummary({
      id: SessionId('s-fork'),
      cwd: '/tmp/ws1',
      title: 'fork 副本',
      running: false,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'probe', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_probe/final/v1.md', isSeeded: true, updatedAt: 900 },
      },
    }),
    's-rewind': makeSessionSummary({
      id: SessionId('s-rewind'),
      cwd: '/tmp/ws1',
      origin: 'rewind',
      title: 'rewind 副本',
      running: false,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'rewind-slug', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_rewind-slug/final/v1.md', updatedAt: 950 },
      },
    }),
    's-normal': makeSessionSummary({
      id: SessionId('s-normal'),
      cwd: '/tmp/ws1',
      title: '另一份研究',
      running: false,
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'normal', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_normal/final/v1.md', updatedAt: 300 },
      },
    }),
  }
  const ids = [SessionId('s1'), SessionId('s-parent'), SessionId('s-fork'), SessionId('s-rewind'), SessionId('s-normal')]
  const sessionsState = makeSessionListState({ ids, byId, projectionsBySession: {} })
  const workspacesState = makeWorkspaceSnapshot({
    items: [makeWorkspaceView({
      workspaceId: brandString<WorkspaceId>('ws-1'),
      title: 'ws1',
      path: '/tmp/ws1',
      sessionIds: ids,
    })],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  })
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: 'WS1',
    workspacePath: '/tmp/ws1',
    useSessions: sel => sel(sessionsState),
    useWorkspaces: sel => sel(workspacesState),
    openSessionFinal: (sid) => { opened.push(String(sid)) },
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start-recent]') === null) throw new Error('wait recent')
    })
    const probeButtons = container.querySelectorAll('[data-recent-slug="probe"]')
    assert.equal(probeButtons.length, 1, '同一 (cwd,slug) 只留一行（fork 副本不得占名额）')
    assert.equal(container.querySelector('[data-recent-slug="rewind-slug"]'), null, 'rewind 副本不得进最近研究')
    assert.ok(container.querySelector('[data-recent-slug="normal"]') !== null, '普通非继承新会话不受影响')
    rtl.fireEvent.click(probeButtons[0]!)
    assert.deepEqual(opened, ['s-parent'], '唯一一行必须打开 parent 而非 fork')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-21：BUG-940 负控——(cwd, slug) 去重不得退化成按 slug 去重：不同 cwd 的同名
// 研究各自保留（live 无 cwd 行按 liveSessionIds 归属本区）。
test('BUG-940 负控：不同 cwd 的同 slug 研究都保留（去重键必须含 cwd）', async () => {
  const rtl = await loadRtl()
  const byId: Record<string, SessionSummary> = {
    s1: makeSessionSummary({ id: SessionId('s1'), cwd: '/tmp/ws1', blank: true }),
    's-parent': makeSessionSummary({
      id: SessionId('s-parent'),
      cwd: '/tmp/ws1',
      title: '本区研究',
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'shared', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_shared/final/v1.md', updatedAt: 500 },
      },
    }),
    's-live-null': makeSessionSummary({
      id: SessionId('s-live-null'),
      title: '无 cwd 的活会话',
      projectionValues: {
        researchRun: { schemaVersion: 1, slug: 'shared', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_shared/final/v1.md', updatedAt: 400 },
      },
    }),
  }
  const ids = [SessionId('s1'), SessionId('s-parent'), SessionId('s-live-null')]
  const sessionsState = makeSessionListState({ ids, byId, projectionsBySession: {} })
  const workspacesState = makeWorkspaceSnapshot({
    items: [makeWorkspaceView({
      workspaceId: brandString<WorkspaceId>('ws-1'),
      title: 'ws1',
      path: '/tmp/ws1',
      sessionIds: ids,
    })],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  })
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: 'WS1',
    workspacePath: '/tmp/ws1',
    useSessions: sel => sel(sessionsState),
    useWorkspaces: sel => sel(workspacesState),
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start-recent]') === null) throw new Error('wait recent')
    })
    assert.equal(container.querySelectorAll('[data-recent-slug="shared"]').length, 2,
      'cwd 不同的同名 slug 不得互相驱逐')
  } finally {
    rtl.cleanup()
  }
})

test('UX-01 StartCard excludeInboxShown：剔除收件台可点击 wait / fresh[0]，保留仅计数的 running 与 fresh[1]', async () => {
  const rtl = await loadRtl()
  const byId = {
    s1: makeSessionSummary({ id: SessionId('s1'), blank: true, cwd: '/tmp/ws1', updatedAt: 100 }),
    's-wait': makeSessionSummary({
      id: SessionId('s-wait'), cwd: '/tmp/ws1', updatedAt: 1000,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'wait-1', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 1000 } },
    }),
    's-running': makeSessionSummary({
      id: SessionId('s-running'), cwd: '/tmp/ws1', updatedAt: 950, running: true,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'run-1', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 950 } },
    }),
    's-fresh-1': makeSessionSummary({
      id: SessionId('s-fresh-1'), cwd: '/tmp/ws1', updatedAt: 900,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'fresh-1', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_fresh-1/final/v1.md', updatedAt: 900 } },
    }),
    's-fresh-2': makeSessionSummary({
      id: SessionId('s-fresh-2'), cwd: '/tmp/ws1', updatedAt: 800,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'fresh-2', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_fresh-2/final/v1.md', updatedAt: 800 } },
    }),
  }
  const ids = [SessionId('s1'), SessionId('s-wait'), SessionId('s-running'), SessionId('s-fresh-1'), SessionId('s-fresh-2')]
  const sessionsState = makeSessionListState({ ids, byId, projectionsBySession: {} })
  const workspacesState = makeWorkspaceSnapshot({
    items: [makeWorkspaceView({ workspaceId: brandString<WorkspaceId>('ws-1'), title: 'ws1', path: '/tmp/ws1', sessionIds: ids })],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  })
  const emptyStorage: Storage = {
    length: 0, clear: () => {}, getItem: () => null, key: () => null, removeItem: () => {}, setItem: () => {},
  }
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: 'WS1',
    workspacePath: '/tmp/ws1',
    excludeInboxShown: true,
    storage: emptyStorage,
    useSessions: sel => sel(sessionsState),
    useWorkspaces: sel => sel(workspacesState),
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start-recent]') === null) throw new Error('wait recent')
    })
    assert.equal(container.querySelector('[data-recent-slug="wait-1"]') === null, true, 'wait-1 已在收件台展示可点击卡，不得重复')
    assert.equal(container.querySelector('[data-recent-slug="fresh-1"]') === null, true, 'fresh[0] 已在 ResearchInboxCard 展示，不得重复出现')
    assert.equal(container.querySelector('[data-recent-slug="run-1"]') !== null, true, 'running 在收件台仅显示计数行，StartCard 须保留可点击入口')
    assert.equal(container.querySelector('[data-recent-slug="fresh-2"]') !== null, true, '未在收件台展示的 fresh[1] 仍应保留')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-06：BUG-644 / BUG-665 / BUG-701 — browse 回退宿主、DirectoryBrowseDialog 面包屑与加载无障碍语义。
test('BUG-644 browse 宿主：pick 能力不可用才退回包内目录浏览，其它失败原样上抛', async () => {
  const { isNativePickUnavailable, createDirectoryBrowseStore } = await import('../../../packages/deep-research-pack/src/client/contract/directory-browse.ts')
  const { createWorkspaceBoot } = await import('../../../packages/deep-research-pack/src/client/contract/workspace-boot.ts')
  assert.equal(isNativePickUnavailable(new Error('directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves "browse"')), true)
  assert.equal(isNativePickUnavailable(new Error('directory-picker/unavailable: nope')), true)
  assert.equal(isNativePickUnavailable(new Error('network down')), false)

  const store = createDirectoryBrowseStore()
  const first = store.open()
  const second = store.open()
  assert.equal(await first, null)
  store.pick('/ws/browse')
  assert.equal(await second, '/ws/browse')

  const created: string[] = []; const started: unknown[] = []
  const deps = {
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready' as const, items: [] }) }, create: async ({ path }: { path: string }) => { created.push(path); return { workspaceId: `ws-${created.length}` } } },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready' as const, byId: {} }) } },
    uiWorkspace: {
      startSession: (id: string, options?: { agentPreset?: string }) => { started.push({ id, options }) },
      openSession: () => {},
      pickDirectory: async (): Promise<string | null> => { throw new Error('directoryPicker.pick needs the native capability; the composed picker serves "browse"') },
    },
    storage: { getItem: () => null, setItem: () => {} },
    browse: { pick: async () => '/ws/browse' },
  }
  await createWorkspaceBoot(deps).chooseWorkspace()
  assert.deepEqual(created, ['/ws/browse'])
  assert.equal(started.length, 1)

  let browseCalls = 0
  await assert.rejects(createWorkspaceBoot({
    ...deps,
    uiWorkspace: { ...deps.uiWorkspace, pickDirectory: async () => { throw new Error('EACCES: permission denied') } },
    browse: { pick: async () => { browseCalls += 1; return '/ws/x' } },
  }).chooseWorkspace(), /permission denied/)
  assert.equal(browseCalls, 0)

  let nativeBrowse = 0
  await createWorkspaceBoot({
    ...deps,
    uiWorkspace: { ...deps.uiWorkspace, pickDirectory: async () => '/ws/native' },
    browse: { pick: async () => { nativeBrowse += 1; return null } },
  }).chooseWorkspace()
  assert.equal(nativeBrowse, 0)
  assert.equal(created.at(-1), '/ws/native')
})

test('BUG-665 / BUG-701 DirectoryBrowseDialog：首载失败重试、crumbs 导航脱离 $HOME，无非法 role="listbox" 且加载态禁用行按钮并置顶', async () => {
  const { createDirectoryBrowseStore } = await import('../../../packages/deep-research-pack/src/client/contract/directory-browse.ts')
  const { DirectoryBrowseDialog } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/index.ts')
  const { flushUi } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const store = createDirectoryBrowseStore()
  const calls: Array<string | undefined> = []
  let failFirst = true
  let holdNext = false
  const hold: { release: (() => void) | null } = { release: null }
  const face: DirectoryBrowseFace = {
    async listDirectory(path?: string): Promise<DirectoryListingLike> {
      calls.push(path)
      if (failFirst) throw new Error('network down')
      if (holdNext) {
        return await new Promise<DirectoryListingLike>((resolve) => {
          hold.release = () => { resolve({ path: path ?? '/data', home: '/Users/dev', crumbs: [{ name: '/', path: '/', hidden: false }], entries: [{ name: 'research', path: '/data/research', hidden: false }], truncated: false }) }
        })
      }
      if (path === '/') return { path: '/', home: '/Users/dev', crumbs: [{ name: '/', path: '/', hidden: false }], entries: [{ name: 'Users', path: '/Users', hidden: false }, { name: 'data', path: '/data', hidden: false }], truncated: false }
      return { path: '/Users/dev', home: '/Users/dev', crumbs: [{ name: '/', path: '/', hidden: false }, { name: 'Users', path: '/Users', hidden: false }, { name: 'dev', path: '/Users/dev', hidden: false }], entries: [{ name: 'projects', path: '/Users/dev/projects', hidden: false }], truncated: false }
    },
  }
  try {
    rtl.render(createElement(DirectoryBrowseDialog, {
      ...makeGlobalStandardProps(),
      store,
      face,
      t: makePackTranslator(zh),
    }))
    await rtl.act(async () => { void store.open() })
    await flushUi(rtl.act, 4)
    assert.doesNotMatch(document.body.querySelector('[data-testid="directory-browse-dialog"]')?.textContent ?? '', /正在读取…/)
    const retryBtn = document.body.querySelector('[data-testid="directory-browse-retry"]')!
    failFirst = false
    await rtl.act(async () => { rtl.fireEvent.click(retryBtn) })
    await flushUi(rtl.act, 4)

    const list = document.querySelector('[data-testid="directory-browse-dialog"] ul')!
    assert.notEqual(list.getAttribute('role'), 'listbox')
    assert.equal(list.getAttribute('aria-busy'), 'false')

    const rootCrumb = [...document.body.querySelectorAll('[data-testid="directory-browse-crumb"]')].find(el => el.textContent === '/')!
    await rtl.act(async () => { rtl.fireEvent.click(rootCrumb) })
    await flushUi(rtl.act, 4)
    const dataRow = [...document.body.querySelectorAll('button')].find(b => b.textContent === 'data')!
    holdNext = true
    rtl.fireEvent.click(dataRow)
    await flushUi(rtl.act, 2)
    assert.equal(list.getAttribute('aria-busy'), 'true')
    assert.equal(list.querySelector('li')?.getAttribute('role'), 'status')
    for (const btn of list.querySelectorAll('li button')) assert.equal((btn as HTMLButtonElement).disabled, true)
    hold.release?.()
    await flushUi(rtl.act, 4)
    assert.equal(calls.at(-1), '/data')
  } finally { store.cancel(); rtl.cleanup() }
})

// 自 tests/cockpit/lib/workspace/start-card.spec.ts 迁入：真实 listDir spy 验证根目录请求为 '.' 而非 ''。
test('StartCard 挂载列工作区根时传入 "."（空路径会被 workspaceFiles 拒绝）', async () => {
  const { flushUi } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const listedPaths: string[] = []
  try {
    rtl.render(createElement(StartCard, propsOf({
      listDir: async (_sid, path) => {
        listedPaths.push(path)
        return []
      },
    })))
    await flushUi(rtl.act, 4)
    assert.ok(listedPaths.length >= 1, 'StartCard 挂载后应调用 listDir 探测工作区')
    assert.ok(listedPaths.every(p => p !== ''), `不得传空路径列根目录：${JSON.stringify(listedPaths)}`)
    assert.ok(listedPaths.includes('.'), `应传 "." 列根目录：${JSON.stringify(listedPaths)}`)
  } finally {
    rtl.cleanup()
  }
})

test('StartCard 空白首屏渲染 4 张产出微标签起题卡（data-testid=start-card-outcome-*）', async () => {
  const rtl = await loadRtl()
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspaceTitle: 'WS',
    workspacePath: '/ws/a',
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelectorAll('[data-testid^="start-card-outcome-"]').length !== 4) throw new Error('wait outcomes')
    })
    assert.equal(container.querySelectorAll('[data-testid^="start-card-outcome-"]').length, 4, '应渲染 4 张产出微标签起题卡')
  } finally {
    rtl.cleanup()
  }
})
