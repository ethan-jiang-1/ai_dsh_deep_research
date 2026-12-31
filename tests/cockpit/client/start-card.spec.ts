// 起步卡的会话级瞬态、失败详情与已绑定工作区瘦身（BUG-409 / BUG-410 / X5 / 方案 3A）。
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
  workspacePath: null,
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

test('X5 / 方案 3A：已绑定有效工作区时聚焦 4 张紧凑起题卡，不再渲染大号工作区框、最近研究或档案兜底条', async () => {
  const rtl = await loadRtl()
  const inserted: string[] = []
  let submitted = 0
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
    workspacePath: '/tmp/ws1',
    inputActions,
    useSessions: selector => selector(sessionsState),
  })))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start-template-landscape]') === null) throw new Error('wait template')
    })
    assert.equal(chooseButton(container), null, '已绑定工作区时不应重复显示选择工作区按钮')
    assert.ok(container.querySelector('[data-testid=deep-research-start-template-diligence]'), '应包含尽调灵感卡')
    assert.ok(container.querySelector('[data-testid=deep-research-start-template-compare]'), '应包含对比灵感卡')
    assert.equal(container.querySelectorAll('[data-testid^="deep-research-start-template-"]').length, 4, '首屏减负后应收敛为 4 张高频场景卡')
    assert.equal(container.querySelectorAll('[data-testid^="start-card-outcome-"]').length, 4, '4 张卡片应保留预期产出微标')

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

    assert.equal(container.querySelector('[data-testid=deep-research-start-recent]'), null, '方案 3A：主列空白首屏不再重复渲染最近研究条')
    assert.equal(container.querySelector('[data-testid=deep-research-start-workspace-runs]'), null, '方案 3A：主列空白首屏不再渲染档案兜底条')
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

// 负例留证 2026-12-04：BUG-522（点过模板并手改后再次点选模板静默覆盖手打内容）。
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

// 负例留证 2026-12-05：BUG-616——client/index.ts:280 对同一 (entry,sessionId) 只跑一次 inject()，
// 当 workspaces 处于 pending 时 workspacePath=null 被永久缓存，导致就绪后仍误显目录选择框。
test('BUG-616 StartCard：workspaces 从 pending 就绪后响应更新工作区并立即隐藏选择目录提示', async () => {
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
  }
  const sessionsState = makeSessionListState({
    ids: [SessionId('s1')],
    byId: liveById,
    projectionsBySession: {},
  })

  // 模拟 DSH sessionInjectCache：props.workspacePath 首次被冻结为 null
  const { container } = rtl.render(createElement(StartCard, propsOf({
    workspacePath: null,
    useSessions: sel => sel(sessionsState),
    useWorkspaces,
  })))

  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid=deep-research-start]') === null) throw new Error('wait start')
    })
    assert.ok(chooseButton(container) !== null, '未绑定工作区时应先显示选择目录提示')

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
    })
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
