// browser-plugin.spec.ts — 基于 DSH 生产 SlotRegistry / LocaleRuntime / SidebarRightTabRegistry / Cordis Context 的浏览器插件装配与 HMR-safety 回归。
//
// 范本：vendor/dsh/packages/client/ui-plan/tests/browser-plugin.client.spec.ts & client-ui-agent-team/tests/browser-plugin.client.spec.ts。
// 证明面（毫秒级、零浏览器、零手写假槽）：
//   ① `src/client/index.ts`（13 注入服务 + 19+ 槽位 + 5 右栏页签 + 4 样式表 + 词典 + 命令/触发器/快捷键 + 回合定义）全量挂载；
//   ② DSH 强制 HMR-safety：`fiber.dispose()` 后全部槽位、页签、词典、样式标签与 `<html data-dsh-deep-research>` 归零；
//   ③ Cordis 服务重载（单服务 dispose + 重提供）：`registerResearchCommands/Triggers/Shortcuts` 随 `scoped` 同步卸载与重挂，零重复注册与悬挂闭包；
//   ④ 宿主槽位坍塌再重声明（`slots.inject` 合同）：槽位自动撤回并洁净重挂；
//   ⑤ 真实 `inject()` 工厂与导航闭包（`openHub` / `startResearch` / `defaultsStore.execute` / 快捷键守卫）；
//   ⑥ `LocaleRuntime` 实时切换 `zh ↔ en` 联动页签标题、工作台标签与 `styles.ts` 引用计数。
//
// 红证（2026-11-29 实录，先红后绿）：
//   - 暴露真实缺陷：`src/client/index.ts:414,431,432` 向 `registerResearchCommands/Triggers/Shortcuts` 传外层 `ctx` 而非 `scoped`，
//     导致上游任一依赖服务重载时三组注册不卸载并重复挂载（Test 3 报红）；改为传 `scoped` 后转绿。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { installClientDom } from '../client-dom-helpers.ts'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { SlotRegistry } from '../../../vendor/dsh/packages/client/ui-renderer/src/client/index.ts'
import { SidebarRightTabRegistry } from '../../../vendor/dsh/packages/client/ui-sidebar-right/src/client/tab-registry.ts'
import { RemoteMock, ok as remoteOk, openStream } from '../../../vendor/dsh/packages/test-support/remote-mock/src/index.ts'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { UseMenuOpenState } from '@deepseek-ai/dsh-client-ui-workspace/client'
import { resolveSlotLabel, type ChildrenDecl, type HostObservable, type SlotHookFactory, type StoredEntry } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  SidebarRightTabInjected,
  UseSidebarRightTabInfo,
} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { ShortcutResolution } from '../../../vendor/dsh/packages/client/shortcuts/src/client/types.ts'
import type { WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { apply, inject } from '../../../packages/deep-research-pack/src/client/index.ts'
import { applyClient } from '../../../packages/deep-research-pack/src/client/apply.ts'
import type { ResearchHubInjected } from '../../../packages/deep-research-pack/src/client/research-hub/index.ts'
import type { DefaultsButtonInjected } from '../../../packages/deep-research-pack/src/client/defaults/index.ts'
import type { DefaultsModalInjected } from '../../../packages/deep-research-pack/src/client/defaults/index.ts'
import {
  METHOD_COACH_CHAT, METHOD_COACH_PORTAL, METHOD_COACH_PORTAL_ID,
  METHOD_LIBRARY_TOOL_KEYS,
  RESEARCH_BRAND_MARK_SLOT, RESEARCH_BRAND_NAME_SLOT,
  RESEARCH_CMD_DEFAULTS, RESEARCH_CMD_HUB, RESEARCH_CMD_LENS, RESEARCH_CMD_METHOD,
  RESEARCH_DEFAULTS_BUTTON_ID, RESEARCH_DEFAULTS_MODAL_ID, RESEARCH_DEFAULTS_SLOT,
  RESEARCH_EVIDENCE_KIND, RESEARCH_EVIDENCE_TAB_KEY, RESEARCH_FINAL_KIND, RESEARCH_FINAL_TAB_KEY,
  RESEARCH_GUIDE_SLOT,
  RESEARCH_HEADER_PILL_ID, RESEARCH_HEADER_PILL_SLOT,
  RESEARCH_HERO_BRAND_MARK_SLOT,
  RESEARCH_HUB_MAIN_SLOT, RESEARCH_HUB_PANEL_ID, RESEARCH_HUB_PANEL_SLOT,
  RESEARCH_NON_LEAD_BADGE_ID,
  RESEARCH_PANE_SLOT, RESEARCH_SESSION_MENU_ITEM_SLOT, RESEARCH_SESSION_MENU_OPEN_FINAL_ID,
  RESEARCH_SESSION_ROW_HOVER_ID, RESEARCH_SESSION_ROW_HOVER_SLOT,
  RESEARCH_SESSION_ROW_LEADING_ID, RESEARCH_SESSION_ROW_LEADING_SLOT,
  RESEARCH_SHELL_LEADING_SLOT, RESEARCH_SHELL_OVERLAY_SLOT,
  RESEARCH_SHORTCUT_GRAPH, RESEARCH_SHORTCUT_HUB, RESEARCH_SHORTCUT_STATUS,
  RESEARCH_START_DOCK_SLOT, RESEARCH_STATUS_TAB_KIND, RESEARCH_TAB_KEY, RESEARCH_TAB_MENU_HUB_ID, RESEARCH_TAB_MENU_ITEM_SLOT,
  RESEARCH_TITLE_SLOT, RESEARCH_TOOL_KEYS, RESEARCH_TOOLVIEW_SLOT,
  RESEARCH_TRIGGER_SOURCE, RESEARCH_TURN_TAIL_ID, RESEARCH_TURN_TAIL_SLOT,
  RESEARCH_USER_TEXT_NODE_KEY, RESEARCH_USER_TEXT_NODE_SLOT,
} from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import {
  installHeroHeadlineOverrideStyles,
  installMethodCoachPortalStyles,
  installMethodLibrarySelectionStyles,
  installQuestionCardNarrowFix,
} from '../../../packages/deep-research-pack/src/client/contract/styles.ts'

const dom = installClientDom()
if (typeof globalThis.localStorage === 'undefined') {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: dom.window.localStorage })
}

import { makeSidebarRightTabInfo } from '../client-fixture-helpers.ts'

const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

function callInject(entry: StoredEntry | undefined, ...args: readonly unknown[]): Record<string, unknown> {
  assert.ok(entry !== undefined && entry.inject !== undefined)
  const injectFn = entry.inject as (...params: readonly unknown[]) => Record<string, unknown>
  return injectFn(...args)
}

function isHubInjected(raw: Record<string, unknown>): raw is Record<string, unknown> & ResearchHubInjected {
  return typeof raw['startResearch'] === 'function' && typeof raw['backToChat'] === 'function'
}

function isDefaultsModalInjected(raw: Record<string, unknown>): raw is Record<string, unknown> & DefaultsModalInjected {
  return typeof raw['modalStore'] === 'object' && raw['modalStore'] !== null && typeof raw['onOpenMethodLibrary'] === 'function'
}

function isDefaultsInjected(raw: Record<string, unknown>): raw is Record<string, unknown> & DefaultsButtonInjected {
  return typeof raw['store'] === 'object' && raw['store'] !== null && typeof raw['openConfig'] === 'function'
}

function isSidebarInjected(raw: Record<string, unknown>): raw is Record<string, unknown> & { readonly startResearch: () => void } {
  return typeof raw['startResearch'] === 'function'
}

const paneTabInfoHook: SidebarRightTabInjected['hooks']['tabInfo'] = () => () => makeSidebarRightTabInfo()
const guideTabInfoHook: SlotHookFactory<'sidebar.right.tab.guide', UseSidebarRightTabInfo> = () => () => makeSidebarRightTabInfo()
const sessionMenuOpenStateHook: SlotHookFactory<'sidebar.workspaces.session.menu.item', UseMenuOpenState> =
  (_standard, state) => () => state
const emptyShortcutsObservable: HostObservable<readonly ShortcutCatalogEntry[]> = {
  getSnapshot: () => [],
  subscribe: () => () => {},
}

const HOST_SLOT_CHILDREN = {
  [RESEARCH_BRAND_MARK_SLOT]: { kind: 'single', scope: 'root' },
  [RESEARCH_BRAND_NAME_SLOT]: { kind: 'single', scope: 'root' },
  [RESEARCH_HERO_BRAND_MARK_SLOT]: { kind: 'single', scope: 'root' },
  [RESEARCH_START_DOCK_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_DEFAULTS_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_SESSION_ROW_LEADING_SLOT]: { kind: 'list', scope: 'root' },
  [RESEARCH_SESSION_ROW_HOVER_SLOT]: { kind: 'list', scope: 'root' },
  [RESEARCH_SESSION_MENU_ITEM_SLOT]: {
    kind: 'list',
    scope: 'root',
    inject: { hooks: { menuOpenState: sessionMenuOpenStateHook, shortcuts: emptyShortcutsObservable } },
  },
  [RESEARCH_PANE_SLOT]: { kind: 'keyed', scope: 'session', inject: { hooks: { tabInfo: paneTabInfoHook } } },
  [RESEARCH_TITLE_SLOT]: { kind: 'keyed', scope: 'session', inject: { hooks: { tabInfo: paneTabInfoHook } } },
  [RESEARCH_GUIDE_SLOT]: { kind: 'chain', scope: 'session', inject: { hooks: { tabInfo: guideTabInfoHook } } },
  [RESEARCH_TAB_MENU_ITEM_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_HUB_PANEL_SLOT]: { kind: 'list', scope: 'root' },
  [RESEARCH_HUB_MAIN_SLOT]: { kind: 'keyed', scope: 'root' },
  [METHOD_COACH_PORTAL]: { kind: 'list', scope: 'root' },
  [RESEARCH_TOOLVIEW_SLOT]: { kind: 'keyed', scope: 'session' },
  [RESEARCH_USER_TEXT_NODE_SLOT]: { kind: 'keyed', scope: 'session' },
  [RESEARCH_HEADER_PILL_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_TURN_TAIL_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_SHELL_LEADING_SLOT]: { kind: 'single', scope: 'root' },
} as const satisfies ChildrenDecl

const activeContexts: Context[] = []
afterEach(async () => {
  localStorage.clear()
  while (activeContexts.length > 0) {
    const ctx = activeContexts.pop()
    if (ctx !== undefined) await ctx.fiber.dispose().catch(() => {})
  }
  for (const el of document.head.querySelectorAll('style[data-dsh-deep-research]')) el.remove()
  document.documentElement.removeAttribute('data-dsh-deep-research')
})

interface SnapshotStoreStub<T> {
  getSnapshot: () => T
  subscribe: (fn: () => void) => () => void
  set: (next: T) => void
}

function makeSnapshot<T>(initial: T): SnapshotStoreStub<T> {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => current,
    subscribe: (fn) => {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    set(next) {
      current = next
      for (const fn of listeners) fn()
    },
  }
}

interface WorkspaceStub {
  readonly workspaceId: string
  readonly title: string
  readonly path: string
  readonly sessionIds: readonly string[]
}

interface SessionRowStub {
  readonly cwd: string
  readonly title: string
  readonly blank?: boolean
  readonly updatedAt?: number
  readonly retainedBy?: { readonly mainView?: number }
  readonly projectionValues?: Readonly<Record<string, unknown>>
}

interface WorkspacesListStateStub {
  readonly phase: 'ready' | 'pending'
  readonly items: readonly WorkspaceStub[]
  readonly archivedSessionIds?: readonly string[]
}

interface SessionsListStateStub {
  readonly phase: 'ready' | 'pending'
  readonly ids?: readonly string[]
  readonly byId: Record<string, SessionRowStub>
}

interface CommandExecResultStub {
  readonly ok: boolean
  readonly value?: { readonly result: { readonly kind: string; readonly text: string } } | undefined
}

interface BenchOptions {
  readonly workspaces?: readonly WorkspaceStub[]
  readonly mountedSession?: string | undefined
  readonly sessionCwds?: Readonly<Record<string, string>>
  readonly commandResult?: CommandExecResultStub
  readonly mountBareApply?: boolean
}

interface UserTextRuleStub {
  readonly id: string
}

interface ConvEventDefStub {
  readonly kind?: string
  readonly id?: string
}

interface NamedEntryStub {
  readonly name: string
}

interface TriggerEntryStub {
  readonly id?: string
  readonly name?: string
}

interface ShortcutEntryStub {
  readonly id: string
  resolve(): ShortcutResolution
}

interface StartedSessionRecord {
  readonly wsId: string | undefined
  readonly opts: ({ readonly prompt?: string } & Record<string, unknown>) | undefined
}

interface OpenedTabRecord {
  readonly kind: string
  readonly opts: unknown
}

interface ExecutedCommandRecord {
  readonly sessionId: string
  readonly line: string
  readonly args: unknown
}

async function createBench({
  workspaces = [{ workspaceId: 'ws-1', title: 'research-workspace', path: '/tmp/research-workspace', sessionIds: ['s-lead'] }],
  mountedSession = 's-lead',
  sessionCwds = { 's-lead': '/tmp/research-workspace' },
  commandResult = { ok: true, value: { result: { kind: 'success', text: '{"revision":1}' } } },
  mountBareApply = false,
}: BenchOptions = {}) {
  const ctx = new Context()
  activeContexts.push(ctx)

  const locale = new LocaleRuntime(ctx)
  ctx.provide('locale', locale)
  await ctx.plugin(SlotRegistry).await()
  const slots = ctx.get('slots')
  assert.ok(slots !== undefined)
  const declareRoot = () => slots.register(
    { name: 'root', children: HOST_SLOT_CHILDREN },
    (_props: { renderSlot: unknown; renderSlotChain: unknown }) => null,
  )
  let collapseRoot = declareRoot()

  const tabs = new SidebarRightTabRegistry(ctx)
  ctx.provide('sidebarRightTabs', tabs)

  const mounted = makeSnapshot<string | undefined>(mountedSession)
  const openedTabs: OpenedTabRecord[] = []
  const openedResources: string[] = []
  let rightExpanded = false
  let fullscreenToggled = 0
  ctx.provide('sidebarRight', {
    mounted,
    isExpanded: () => rightExpanded,
    toggleExpanded: () => { rightExpanded = !rightExpanded },
    openTab: (kind: string, opts?: unknown) => { openedTabs.push({ kind, opts }) },
    openResource: (addr: string) => { openedResources.push(addr) },
    openTabs: { getSnapshot: () => [], subscribe: () => () => {} },
    close: () => {},
    toggleFullscreen: () => { fullscreenToggled += 1 },
  })

  const selectedPanels: Array<string | null> = []
  const layoutService = {
    selectPanel: (id: string | null) => { selectedPanels.push(id) },
  }
  let layoutFiber = ctx.plugin({ apply(c) { c.provide('layout', layoutService) } })
  await layoutFiber.await()

  const startedSessions: StartedSessionRecord[] = []
  const openedSessions: unknown[] = []
  ctx.provide('uiWorkspace', {
    startSession: (wsId?: string, opts?: { readonly prompt?: string } & Record<string, unknown>) => {
      startedSessions.push({ wsId, opts })
    },
    openSession: (target: unknown) => { openedSessions.push(target) },
    openDirectoryPicker: async () => null,
  })

  const wsList = makeSnapshot<WorkspacesListStateStub>({ phase: 'ready', items: workspaces })
  ctx.provide('workspaces', { list: wsList, create: async () => ({ workspaceId: 'ws-created' }) })

  const byId: Record<string, SessionRowStub> = Object.fromEntries(
    Object.entries(sessionCwds).map(([sessionId, cwd]) => [sessionId, { cwd, title: 'Session' }]),
  )
  const sessionsList = makeSnapshot<SessionsListStateStub>({ phase: 'ready', byId })
  ctx.provide('sessions', {
    list: sessionsList,
    binding: (id: string) => (sessionCwds[id] === undefined ? undefined : { session: { getSnapshot: () => ({ cwd: sessionCwds[id] }) } }),
  })

  const userTextRules = new Map<string, UserTextRuleStub>()
  const convEventDefs = new Map<string, ConvEventDefStub>()
  ctx.provide('uiConversation', {
    userText: {
      register: (rule: UserTextRuleStub) => {
        userTextRules.set(rule.id, rule)
        return () => { userTextRules.delete(rule.id) }
      },
    },
    events: {
      register: (def: ConvEventDefStub) => {
        convEventDefs.set(def.kind ?? def.id ?? 'research-turn', def)
        return () => { convEventDefs.delete(def.kind ?? def.id ?? 'research-turn') }
      },
    },
  })

  const renamedSessions: unknown[] = []
  const remoteSession = {
    follow: () => ({ async *[Symbol.asyncIterator]() {} }),
    prompt: async () => ({ ok: true, value: {} }),
    rename: async (input: unknown) => { renamedSessions.push(input); return { ok: true, value: {} } },
  }
  const workspaceFiles = {
    list: async () => ({ ok: true, value: { entries: [] } }),
    read: async () => ({ ok: false, error: { code: 'workspace-file/not-found' } }),
    stat: async () => ({ ok: false, error: { code: 'workspace-file/not-found' } }),
  }
  const executedCommands: ExecutedCommandRecord[] = []
  let nextCommandResult: CommandExecResultStub = commandResult
  const remoteCommands = {
    execute: async (sessionId: string, line: string, args: unknown) => {
      executedCommands.push({ sessionId, line, args })
      return nextCommandResult
    },
  }
  ctx.provide('remote', { session: remoteSession, workspaceFiles, commands: remoteCommands })
  ctx.provide('remote:session', remoteSession)
  ctx.provide('remote:workspaceFiles', workspaceFiles)
  ctx.provide('remote:commands', remoteCommands)

  // 可选协作服务：commandUi / inputTrigger / shortcuts（记录活跃列表与注册次数，用于证明重载不泄漏）
  const activeDecorators: NamedEntryStub[] = []
  const activeCommands: NamedEntryStub[] = []
  let commandRegisterCount = 0
  ctx.provide('commandUi', {
    decorate: (entry: NamedEntryStub) => {
      commandRegisterCount += 1
      activeDecorators.push(entry)
      return () => {
        const idx = activeDecorators.indexOf(entry)
        if (idx !== -1) activeDecorators.splice(idx, 1)
      }
    },
    register: (entry: NamedEntryStub) => {
      commandRegisterCount += 1
      activeCommands.push(entry)
      return () => {
        const idx = activeCommands.indexOf(entry)
        if (idx !== -1) activeCommands.splice(idx, 1)
      }
    },
  })

  const activeTriggers: TriggerEntryStub[] = []
  ctx.provide('inputTriggers', {
    registerSource: (source: TriggerEntryStub) => {
      activeTriggers.push(source)
      return () => {
        const idx = activeTriggers.indexOf(source)
        if (idx !== -1) activeTriggers.splice(idx, 1)
      }
    },
  })

  const activeShortcuts: ShortcutEntryStub[] = []
  ctx.provide('shortcuts', {
    register: (entry: ShortcutEntryStub) => {
      activeShortcuts.push(entry)
      return () => {
        const idx = activeShortcuts.indexOf(entry)
        if (idx !== -1) activeShortcuts.splice(idx, 1)
      }
    },
  })

  const fiber = mountBareApply ? ctx.plugin(apply) : ctx.plugin({ inject: [...inject], apply })
  await fiber.await()
  await Promise.resolve()
  await Promise.resolve()

  return {
    ctx, fiber, slots, locale, tabs, mounted, sessionsList, wsList,
    openedTabs, openedResources, selectedPanels, startedSessions, openedSessions,
    renamedSessions, executedCommands, userTextRules, convEventDefs,
    activeDecorators, activeCommands, activeTriggers, activeShortcuts,
    getCommandRegisterCount: () => commandRegisterCount,
    getFullscreenToggled: () => fullscreenToggled,
    setCommandResult: (r: CommandExecResultStub) => { nextCommandResult = r },
    collapseRoot: () => { collapseRoot() },
    redeclareRoot: () => { collapseRoot = declareRoot() },
    dropLayout: async () => {
      await layoutFiber.dispose()
      await Promise.resolve()
    },
    restoreLayout: async () => {
      layoutFiber = ctx.plugin({ apply(c) { c.provide('layout', layoutService) } })
      await layoutFiber.await()
      await Promise.resolve()
      await Promise.resolve()
    },
    reloadLayout: async () => {
      await layoutFiber.dispose()
      layoutFiber = ctx.plugin({ apply(c) { c.provide('layout', layoutService) } })
      await layoutFiber.await()
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

test('browser-plugin ①：在真实 DSH SlotRegistry / LocaleRuntime / SidebarRightTabRegistry 上全量挂载全部贡献', async () => {
  const b = await createBench()

  // 1) 13 个注入声明完整，且暴露 applyClient 装配函数
  assert.equal(typeof applyClient, 'function')
  assert.equal(inject.length, 13)
  assert.ok(inject.includes('slots') && inject.includes('sidebarRightTabs') && inject.includes('locale'))

  // 2) 3 个右栏页签类型注册在真实 SidebarRightTabRegistry 上（V5.5 退役独立配置/图谱页签，注册官方 guide 替代槽）
  for (const kind of [RESEARCH_STATUS_TAB_KIND, RESEARCH_FINAL_KIND, RESEARCH_EVIDENCE_KIND]) {
    assert.ok(b.tabs.get(kind), `缺失右栏页签类型: ${kind}`)
  }
  assert.equal(b.tabs.get('research-config'), undefined, '独立 research-config 页签已退役')
  assert.equal(b.tabs.get('research-graph'), undefined, '独立 research-graph 页签已退役（并入状态页签内部切换）')
  assert.equal(b.slots?.entries(RESEARCH_GUIDE_SLOT).length, 1, '官方 sidebar.right.tab.guide 链槽应注册研究引导页')

  // 3) 全部槽位注册在真实 SlotRegistry 上
  assert.equal(b.slots.entries(RESEARCH_BRAND_MARK_SLOT).length, 1)
  assert.equal(b.slots.entries(RESEARCH_BRAND_NAME_SLOT).length, 1)
  assert.equal(b.slots.entries(RESEARCH_HERO_BRAND_MARK_SLOT).length, 1)
  assert.equal(b.slots.entries(RESEARCH_HERO_BRAND_MARK_SLOT)[0]?.locale, 'deepResearchPack')
  assert.equal(b.slots.entries(RESEARCH_DEFAULTS_SLOT).filter(e => e.options?.id === RESEARCH_DEFAULTS_BUTTON_ID).length, 1)
  // 方案 3A：起题槽收敛为单一起题卡（首屏收件台已退役）
  assert.equal(b.slots.entries(RESEARCH_START_DOCK_SLOT).length, 1)
  assert.equal(b.slots.entries(RESEARCH_SHELL_OVERLAY_SLOT).filter(e => e.options?.id === RESEARCH_DEFAULTS_MODAL_ID).length, 1)
  assert.equal(b.slots.entries(RESEARCH_SESSION_ROW_LEADING_SLOT).filter(e => e.options?.id === RESEARCH_SESSION_ROW_LEADING_ID).length, 1)
  assert.equal(b.slots.entries(RESEARCH_SESSION_ROW_HOVER_SLOT).filter(e => e.options?.id === RESEARCH_SESSION_ROW_HOVER_ID).length, 1)
  assert.equal(
    b.slots.entries(RESEARCH_SESSION_MENU_ITEM_SLOT).filter(e => e.options?.id === RESEARCH_SESSION_MENU_OPEN_FINAL_ID).length,
    1,
  )

  const paneKeys = b.slots.entries(RESEARCH_PANE_SLOT)
    .map(e => e.options?.key)
    .filter((k): k is string => k !== undefined)
    .sort(compareStrings)
  assert.deepEqual(paneKeys, [
    RESEARCH_EVIDENCE_TAB_KEY, RESEARCH_FINAL_TAB_KEY, RESEARCH_TAB_KEY,
  ].sort(compareStrings))
  // BUG-885：终稿页签的生产装配必须注入 follow（V6.0 S4 全屏 HITL 提示条的订阅入口）。
  const finalPaneEntry = b.slots.entries(RESEARCH_PANE_SLOT).find(e => e.options?.key === RESEARCH_FINAL_TAB_KEY)
  assert.ok(finalPaneEntry !== undefined, '终稿页签槽位必须存在')
  assert.equal(typeof finalPaneEntry.inject, 'function', '终稿页签槽位必须声明 inject()')
  assert.ok(finalPaneEntry.inject !== undefined)
  const finalPaneInjected = finalPaneEntry.inject()
  assert.equal(typeof finalPaneInjected.follow, 'function', '终稿页签 inject() 必须传 follow，否则全屏 HITL 条是死代码')
  assert.equal(b.slots.entries(RESEARCH_TITLE_SLOT).filter(e => e.options?.key === RESEARCH_TAB_KEY).length, 1)
  assert.equal(b.slots.entries(RESEARCH_HUB_PANEL_SLOT).filter(e => e.options?.id === RESEARCH_HUB_PANEL_ID).length, 1)
  assert.equal(b.slots.entries(RESEARCH_HUB_MAIN_SLOT).filter(e => e.options?.key === RESEARCH_HUB_PANEL_ID).length, 1)
  assert.equal(b.slots.entries(RESEARCH_TAB_MENU_ITEM_SLOT).filter(e => e.options?.id === RESEARCH_TAB_MENU_HUB_ID).length, 1)
  assert.equal(b.slots.entries(METHOD_COACH_PORTAL).filter(e => e.options?.id === METHOD_COACH_PORTAL_ID).length, 1)
  assert.equal(b.slots.entries(METHOD_COACH_CHAT).length, 1, 'MethodCoachPortal 声明的子槽 method.coach.chat 应被 CoachChat 占满')

  const toolviewKeys = b.slots.entries(RESEARCH_TOOLVIEW_SLOT)
    .map(e => e.options?.key)
    .filter((k): k is string => k !== undefined)
    .sort(compareStrings)
  assert.deepEqual(toolviewKeys, [
    ...METHOD_LIBRARY_TOOL_KEYS,
    ...RESEARCH_TOOL_KEYS,
  ].sort(compareStrings))

  assert.equal(b.slots.entries(RESEARCH_USER_TEXT_NODE_SLOT).filter(e => e.options?.key === RESEARCH_USER_TEXT_NODE_KEY).length, 1)
  const headerEntries = b.slots.entries(RESEARCH_HEADER_PILL_SLOT)
  assert.equal(headerEntries.filter(e => e.options?.id === RESEARCH_HEADER_PILL_ID).length, 1)
  assert.equal(headerEntries.filter(e => e.options?.id === RESEARCH_NON_LEAD_BADGE_ID).length, 1)
  assert.equal(b.slots.entries(RESEARCH_TURN_TAIL_SLOT).filter(e => e.options?.id === RESEARCH_TURN_TAIL_ID).length, 1)
  assert.equal(b.locale.bind('settings.agentPreset')('presetStandardName'), 'Standard mode')
  b.locale.setLocale('zh')
  assert.equal(b.locale.bind('settings.agentPreset')('presetStandardName'), '标准模式')

  // 4) userText / conversation events / 命令 / 触发器 / 快捷键 / 样式表
  assert.ok(b.userTextRules.has(RESEARCH_USER_TEXT_NODE_KEY))
  assert.equal(b.convEventDefs.size, 1)
  assert.deepEqual(b.activeDecorators.map(d => d.name), [RESEARCH_CMD_DEFAULTS])
  assert.deepEqual(b.activeCommands.map(c => c.name).sort(), [RESEARCH_CMD_HUB, RESEARCH_CMD_LENS, RESEARCH_CMD_METHOD].sort())
  assert.deepEqual(b.activeTriggers.map(s => s.id ?? s.name), [RESEARCH_TRIGGER_SOURCE])
  assert.deepEqual(
    b.activeShortcuts.map(s => s.id).sort(compareStrings),
    [RESEARCH_SHORTCUT_GRAPH, RESEARCH_SHORTCUT_HUB, RESEARCH_SHORTCUT_STATUS].sort(compareStrings),
  )
  // 7 = 问卡窄列 / 方法编辑 portal / 方法库行态 / hero 标题组 / ContextMeter（BUG-689）/ 语义文本对比度（BUG-724）/ 窄屏 hero 顶部对齐；终稿 print 由终稿页签挂载
  assert.equal(document.head.querySelectorAll('style[data-dsh-deep-research]').length, 7)
  assert.equal(document.documentElement.hasAttribute('data-dsh-deep-research'), true)

  // 负例留证 2026-12-10：BUG-799——真实 SidebarRightTabRegistry 中 research-final 注册 patterns 必须包含 brief*.json
  const finalTab = b.tabs.get(RESEARCH_FINAL_KIND)
  assert.ok(finalTab !== undefined)
  assert.ok(finalTab.patterns?.includes('brief*.json'), `finalTab patterns 缺 brief*.json: ${JSON.stringify(finalTab.patterns)}`)

  // BUG-475：RESEARCH_TITLE_SLOT 注册必须声明 locale: 'deepResearchPack' 且无静态 labels
  const titleEntry = b.slots.entries(RESEARCH_TITLE_SLOT).find(e => e.options?.key === RESEARCH_TAB_KEY)
  assert.ok(titleEntry !== undefined)
  assert.equal(titleEntry.locale, 'deepResearchPack', 'ResearchStatusTitle 注册必须声明 locale: deepResearchPack')
  assert.equal('labels' in titleEntry.options, false, 'ResearchStatusTitle 不得静态求值 labels')
})

test('browser-plugin ②：DSH HMR-safety — fiber.dispose() 彻底撤回全部槽位、页签、词典、样式、命令与快捷键', async () => {
  const b = await createBench()
  await b.fiber.dispose()

  for (const slotName of Object.keys(HOST_SLOT_CHILDREN) as Array<keyof typeof HOST_SLOT_CHILDREN>) {
    assert.equal(b.slots.entries(slotName).length, 0, `dispose 后槽位残留: ${slotName}`)
  }
  assert.equal(b.slots.entries(METHOD_COACH_CHAT).length, 0)
  for (const kind of [RESEARCH_STATUS_TAB_KIND, RESEARCH_FINAL_KIND, RESEARCH_EVIDENCE_KIND]) {
    assert.equal(b.tabs.get(kind), undefined, `dispose 后右栏页签残留: ${kind}`)
  }
  assert.equal(b.userTextRules.size, 0)
  assert.equal(b.convEventDefs.size, 0)
  assert.equal(b.activeDecorators.length, 0, 'dispose 后 commandUi.decorate 残留')
  assert.equal(b.activeCommands.length, 0, 'dispose 后 commandUi.register 残留')
  assert.equal(b.activeTriggers.length, 0, 'dispose 后 inputTrigger 残留')
  assert.equal(b.activeShortcuts.length, 0, 'dispose 后 shortcuts 残留')
  assert.equal(document.head.querySelectorAll('style[data-dsh-deep-research]').length, 0, 'dispose 后 <style> 残留')
  assert.equal(document.documentElement.hasAttribute('data-dsh-deep-research'), false, 'dispose 后 <html> marker 残留')
  // 词典撤回后回落为原始 key
  assert.equal(b.locale.bind('deepResearchPack')('tabStatus'), 'tabStatus')
  assert.equal(b.locale.bind('settings.agentPreset')('presetStandardName'), 'presetStandardName')
})

test('browser-plugin ③：Cordis 依赖服务重载（含内层 scoped 销毁重建）不得泄漏或重复注册 commands/triggers/shortcuts', async () => {
  // 直接测 apply 内部的 ctx.inject([...], scoped) 边界：外层 ctx 存活、内层 scoped 随依赖服务卸载与重挂
  const b = await createBench({ mountBareApply: true })
  assert.equal(b.activeDecorators.length, 1)
  assert.equal(b.activeCommands.length, 3)
  assert.equal(b.activeTriggers.length, 1)
  assert.equal(b.activeShortcuts.length, 3)

  await b.dropLayout()
  assert.equal(b.activeDecorators.length, 0, '依赖服务下线时 commandUi.decorate 必须随 scoped 同步撤回')
  assert.equal(b.activeCommands.length, 0, '依赖服务下线时 commandUi.register 必须随 scoped 同步撤回')
  assert.equal(b.activeTriggers.length, 0, '依赖服务下线时 inputTriggers 必须随 scoped 同步撤回')
  assert.equal(b.activeShortcuts.length, 0, '依赖服务下线时 shortcuts 必须随 scoped 同步撤回')

  await b.restoreLayout()
  assert.equal(b.activeDecorators.length, 1, 'layout 重载后 commandUi.decorate 必须仍为 1（不可叠加重复）')
  assert.equal(b.activeCommands.length, 3, 'layout 重载后 commandUi.register 必须仍为 3（不可叠加重复）')
  assert.equal(b.activeTriggers.length, 1, 'layout 重载后 inputTriggers 必须仍为 1（不可叠加重复）')
  assert.equal(b.activeShortcuts.length, 3, 'layout 重载后 shortcuts 必须仍为 3（不可叠加重复）')
  assert.equal(document.head.querySelectorAll('style[data-dsh-deep-research]').length, 7, '重载后 <style> 不可叠加')
})

test('browser-plugin ④：宿主槽位坍塌与重声明（slots.inject 合同）自动撤回并洁净重挂', async () => {
  const b = await createBench()
  assert.equal(b.slots.entries(RESEARCH_PANE_SLOT).length, 3)
  assert.equal(b.slots.entries(RESEARCH_HEADER_PILL_SLOT).length, 2)

  b.collapseRoot()
  assert.equal(b.slots.entries(RESEARCH_PANE_SLOT).length, 0)
  assert.equal(b.slots.entries(RESEARCH_HEADER_PILL_SLOT).length, 0)

  b.redeclareRoot()
  await Promise.resolve()
  assert.equal(b.slots.entries(RESEARCH_PANE_SLOT).length, 3, '宿主槽位重声明后 3 个右栏页签应自动重挂')
  assert.equal(b.slots.entries(RESEARCH_HEADER_PILL_SLOT).length, 2, '宿主槽位重声明后顶栏胶囊与异常预设标应自动重挂')
  assert.equal(b.slots.entries(RESEARCH_HUB_MAIN_SLOT).length, 1, '宿主槽位重声明后工作台主面板应自动重挂')
})

test('browser-plugin ⑤：真实 inject() 工厂与导航/默认写盘/快捷键守卫接线', async () => {
  const b = await createBench()

  // ResearchHubPanel 注入面：startResearch 切回对话并传 prompt（非 initialPrompt）；DefaultsModal 跳方法库直达全幅方法库面板
  const hubEntry = b.slots.entries(RESEARCH_HUB_MAIN_SLOT).find(e => e.options?.key === RESEARCH_HUB_PANEL_ID)
  const hubInjected = callInject(hubEntry)
  assert.ok(isHubInjected(hubInjected))
  const modalEntry = b.slots.entries(RESEARCH_SHELL_OVERLAY_SLOT).find(e => e.options?.id === RESEARCH_DEFAULTS_MODAL_ID)
  const modalInjected = callInject(modalEntry)
  assert.ok(isDefaultsModalInjected(modalInjected))

  hubInjected.startResearch('比较三家向量数据库')
  assert.equal(b.selectedPanels.at(-1), null, 'startResearch 必须先切回对话')
  assert.equal(b.startedSessions.length, 1)
  const started = b.startedSessions[0]
  assert.ok(started !== undefined)
  assert.equal(started.wsId, 'ws-1')
  assert.equal(started.opts?.prompt, '比较三家向量数据库')
  assert.equal(started.opts !== undefined && 'initialPrompt' in started.opts, false)

  // DefaultsButton 注入面：openConfig 打开原生 DefaultsModal（不再直接整页跳 Hub）；Modal 内跳方法库才切全幅方法库；命令返回 ok:true 但 value:undefined 须显性报错不崩溃
  const defaultsEntry = b.slots.entries(RESEARCH_DEFAULTS_SLOT).find(e => e.options?.id === RESEARCH_DEFAULTS_BUTTON_ID)
  const defaultsInjected = callInject(defaultsEntry, SessionId('s-lead'))
  assert.ok(isDefaultsInjected(defaultsInjected))
  defaultsInjected.openConfig()
  assert.equal(modalInjected.modalStore.getSnapshot().open, true)
  assert.equal(modalInjected.modalStore.getSnapshot().sessionId, SessionId('s-lead'))
  assert.equal(modalInjected.modalStore.getSnapshot().scope, 'kickoff-capsule')
  assert.notEqual(b.selectedPanels.at(-1), RESEARCH_HUB_PANEL_ID)
  modalInjected.onOpenMethodLibrary(SessionId('s-lead'))
  assert.equal(b.selectedPanels.at(-1), RESEARCH_HUB_PANEL_ID)

  await defaultsInjected.store.refresh(SessionId('s-lead'))
  b.setCommandResult({ ok: true, value: undefined })
  await defaultsInjected.store.setPatch(SessionId('s-lead'), { effort: 'deep' })
  assert.equal(defaultsInjected.store.getSnapshot(SessionId('s-lead')).outcome?.kind, 'error')

  // 快捷键守卫：无活跃会话时 status/graph 阻塞，hub 仍放行
  const statusShortcut = b.activeShortcuts.find(s => s.id === RESEARCH_SHORTCUT_STATUS)
  const graphShortcut = b.activeShortcuts.find(s => s.id === RESEARCH_SHORTCUT_GRAPH)
  const hubShortcut = b.activeShortcuts.find(s => s.id === RESEARCH_SHORTCUT_HUB)
  assert.ok(statusShortcut !== undefined)
  assert.ok(graphShortcut !== undefined)
  assert.ok(hubShortcut !== undefined)
  assert.equal(statusShortcut.resolve().status, 'handled')
  b.mounted.set(undefined)
  assert.equal(statusShortcut.resolve().status, 'blocked')
  assert.equal(hubShortcut.resolve().status, 'handled')

  // BUG-719：Hub 激活态下 mounted 为 undefined，但 sessionsList 仍保留 retained mainView 会话时，status/graph 快捷键必须先 backToChat 再在重挂后开页签
  b.sessionsList.set({ phase: 'ready', ids: ['s-lead'], byId: { 's-lead': { cwd: '/tmp/research-workspace', title: 'Session', retainedBy: { mainView: 1 } } } })
  const hubStatusRes = statusShortcut.resolve()
  assert.equal(hubStatusRes.status, 'handled', 'BUG-719：Hub 期间有 retained mainView 会话时 status 快捷键不得阻塞')
  const prevTabCount = b.openedTabs.length
  b.selectedPanels.push(RESEARCH_HUB_PANEL_ID)
  if (hubStatusRes.status === 'handled') hubStatusRes.run()
  assert.equal(b.selectedPanels.at(-1), null, 'BUG-719：Hub 触发 status 快捷键必须先调用 backToChat 退出 Hub')
  // simulate AppFrame unmounting Hub & remounting retained conversation's sidebarRight
  b.mounted.set('s-lead')
  assert.ok(b.openedTabs.slice(prevTabCount).some(t => t.kind === RESEARCH_STATUS_TAB_KIND), 'BUG-719：退出 Hub 并重挂会话后必须显性打开研究状态页签')
  b.mounted.set(undefined)
  const hubGraphRes = graphShortcut.resolve()
  assert.equal(hubGraphRes.status, 'handled', 'BUG-719：Hub 期间 graph 快捷键同样放行')
  if (hubGraphRes.status === 'handled') hubGraphRes.run()
  b.mounted.set('s-lead')
  assert.equal(b.openedTabs.at(-1)?.kind, RESEARCH_STATUS_TAB_KIND, 'BUG-719：graph 快捷键退出 Hub 并重挂后打开状态/图谱页签')

  // BUG-524：Hub 注册离页守卫后，来自 ResearchSidebarShell/Browser 的 startResearch/backToChat/openSession 均受拦截
  assert.equal(typeof hubInjected.registerLeaveGuard, 'function', 'ResearchHubPanel 必须获注 registerLeaveGuard')
  assert.ok(hubInjected.registerLeaveGuard !== undefined)
  let allowLeave = false
  hubInjected.registerLeaveGuard(() => allowLeave)
  const sidebarEntry = b.slots.entries('sidebar')[0]
  if (sidebarEntry !== undefined) {
    const beforePanels = b.selectedPanels.length
    const beforeStarted = b.startedSessions.length
    const sidebarInjected = callInject(sidebarEntry)
    assert.ok(isSidebarInjected(sidebarInjected))
    sidebarInjected.startResearch()
    assert.equal(b.selectedPanels.length, beforePanels, '离页守卫拦截时 startResearch 不得切换面板')
    assert.equal(b.startedSessions.length, beforeStarted, '离页守卫拦截时 startResearch 不得新建会话')
  }
  allowLeave = true
  hubInjected.registerLeaveGuard(null)
})

test('browser-plugin ⑥：LocaleRuntime 实时切换 zh ↔ en 与 styles.ts 引用计数隔离', async () => {
  const b = await createBench()
  const statusTab = b.tabs.get(RESEARCH_STATUS_TAB_KIND)
  assert.ok(statusTab !== undefined)
  b.locale.setLocale('zh')
  assert.equal(statusTab.title(''), '研究状态')
  b.locale.setLocale('en')
  assert.equal(statusTab.title(''), 'Status')
  const hubPanelEntry = b.slots.entries(RESEARCH_HUB_PANEL_SLOT)[0]
  assert.ok(hubPanelEntry !== undefined)
  assert.equal(resolveSlotLabel(hubPanelEntry.options.label), 'Method Library')

  // 额外挂载一份样式后释放原 fiber：refcount > 0 时 <html data-dsh-deep-research> 仍在，全释后移除
  const extra1 = installQuestionCardNarrowFix()
  const extra2 = installMethodCoachPortalStyles()
  const extra3 = installMethodLibrarySelectionStyles()
  const extra4 = installHeroHeadlineOverrideStyles()
  await b.fiber.dispose()
  assert.equal(document.documentElement.hasAttribute('data-dsh-deep-research'), true)
  extra1()
  extra2()
  extra3()
  assert.equal(document.documentElement.hasAttribute('data-dsh-deep-research'), true)
  extra4()
  assert.equal(document.documentElement.hasAttribute('data-dsh-deep-research'), false)
})

// 负例留证 2026-12-25：BUG-1236——终稿/证据页签的 title 是 vendor 创建时字符串快照，live 切 locale 不跟随。
// 红配方：删掉 apply.ts 里 RESEARCH_FINAL_TAB_KEY / RESEARCH_EVIDENCE_TAB_KEY 的 title slot 注册 → BUG-1236 用例红。
test('BUG-1236：终稿/证据页签也注册响应式 title slot（vendor tab.title 是创建时快照）', async () => {
  const b = await createBench()
  const keys = b.slots.entries(RESEARCH_TITLE_SLOT)
    .map(e => e.options?.key)
    .filter((k): k is string => k !== undefined)
    .sort(compareStrings)
  assert.deepEqual(
    keys,
    [RESEARCH_TAB_KEY, RESEARCH_FINAL_TAB_KEY, RESEARCH_EVIDENCE_TAB_KEY].sort(compareStrings),
    '三个页签都要有 title slot，否则 live 切 locale 标题不跟随（vendor tab.title 是创建时字符串快照）',
  )
  for (const key of [RESEARCH_FINAL_TAB_KEY, RESEARCH_EVIDENCE_TAB_KEY]) {
    const entry = b.slots.entries(RESEARCH_TITLE_SLOT).find(e => e.options?.key === key)
    assert.equal(entry?.locale, 'deepResearchPack', `${key} 的 title slot 必须声明 locale`)
  }
  b.locale.setLocale('en')
  assert.equal(b.locale.bind('deepResearchPack')('tabFinal'), 'Report')
  assert.equal(b.locale.bind('deepResearchPack')('tabEvidence'), 'Evidence')
  b.locale.setLocale('zh')
  assert.equal(b.locale.bind('deepResearchPack')('tabFinal'), '终稿')
})

test('browser-plugin ⑦：DSH 原生 RemoteMock（W4）驱动活流 session/follow 推帧、断连与 assertNoUnmatched', async () => {
  // 证明本仓客户端测试可直接复用 vendor/dsh/packages/test-support/remote-mock（零 Vitest runner、零真 Web 宿主）
  // 驱动一元 RPC + 活流推帧（deliverables/presented）+ 断流故障，并由 assertNoUnmatched() 拦截漏配端点。
  const mock = RemoteMock.create()
  mock.unary('workspaceFiles/read', remoteOk<WorkspaceFileText>({
    absolutePath: '/ws/drt_live/question.md',
    version: 'v1',
    offset: 1,
    text: '# 研究主题\n\nLive stream test\n',
    lines: 3,
    eof: true,
  }))
  mock.stream('session/follow', openStream([
    { kind: 'history', events: [{ type: 'session/header', seq: 1, time: 1790522600000, data: {} }] },
  ]))

  const ac = new AbortController()
  const readRes = await mock.remote.workspaceFiles.read(
    SessionId('s-live'),
    { path: '/ws/drt_live/question.md' },
    {},
    ac.signal,
  )
  assert.equal(readRes.ok, true)
  if (!readRes.ok) assert.fail('expected ok result')
  assert.match(readRes.value.text, /Live stream test/)

  interface ReceivedFrame {
    readonly kind?: string
    readonly event?: { readonly type?: string }
    readonly message?: string
  }
  const asReceivedFrame = (frame: unknown): ReceivedFrame => {
    if (typeof frame !== 'object' || frame === null) return {}
    const kind = 'kind' in frame && typeof frame.kind === 'string' ? frame.kind : undefined
    const rawEvent = 'event' in frame && typeof frame.event === 'object' && frame.event !== null ? frame.event : undefined
    const eventType = rawEvent !== undefined && 'type' in rawEvent && typeof rawEvent.type === 'string' ? rawEvent.type : undefined
    return {
      ...(kind !== undefined ? { kind } : {}),
      ...(eventType !== undefined ? { event: { type: eventType } } : {}),
    }
  }
  const stream = mock.open('session/follow', [{ sessionId: 's-live' }], ac.signal)
  const received: ReceivedFrame[] = []
  const reader = (async () => {
    try {
      for await (const frame of stream) received.push(asReceivedFrame(frame))
    } catch (err) {
      received.push({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  })()

  await mock.streams.opened('session/follow', 1)
  mock.streams.push('session/follow', {
    kind: 'event',
    event: {
      type: 'deliverables/presented',
      seq: 2,
      time: 1790522650000,
      data: { turn: 1, callId: 'c-1', files: [{ path: 'drt_live/final/v1.md' }] },
    },
  })
  await mock.streams.drained('session/follow')
  mock.streams.fail('session/follow', new Error('sse dropped'))
  await reader

  assert.equal(received[0]?.kind, 'history')
  assert.equal(received[1]?.event?.type, 'deliverables/presented')
  assert.equal(received[2]?.kind, 'error')
  assert.match(received[2]?.message ?? '', /sse dropped/)
  mock.assertNoUnmatched()
})

// 负例留证 2026-12-07：BUG-689——CONTEXT_METER_HIDE_RULES 曾仅匹配中英 aria-label，0.2.2 新增 6 种语言（ja/es/fr/de/ru/pt）全部漏显；
// 红配方：把 styles.ts 的 CONTEXT_METER_HIDE_RULES 改回仅匹配中英 aria-label → 本例红（ja/es/fr/de/ru/pt 6 项缺席）。
test('V5.5 决策 C1 / BUG-689：installContextMeterHideStyles 语言无关结构锚点覆盖全部 8 种 0.2.2 语言且不误伤槽位同胞按钮', async () => {
  installClientDom()
  const { COCKPIT_HOST_OVERRIDE_SELECTORS, installContextMeterHideStyles } = await import('../../../packages/deep-research-pack/src/client/contract/styles.ts')
  const selector = COCKPIT_HOST_OVERRIDE_SELECTORS['context-meter'][0]
  assert.ok(typeof selector === 'string' && selector.length > 0)

  const host = document.createElement('div')
  host.innerHTML = [
    '<div data-composer-dock>',
    '  <div data-slot="conversation.composer.dock"><span id="slot-dialog-btn"><button aria-haspopup="dialog" aria-label="偏好">偏好</button></span></div>',
    '  <span id="zh-wrap"><button aria-haspopup="dialog" aria-label="上下文已用 42%">42%</button></span>',
    '  <span id="en-wrap"><button aria-haspopup="dialog" aria-label="42% of context used">42%</button></span>',
    '  <span id="ja-wrap"><button aria-haspopup="dialog" aria-label="コンテキストの42%を使用中">42%</button></span>',
    '  <span id="es-wrap"><button aria-haspopup="dialog" aria-label="42% de contexto utilizado">42%</button></span>',
    '  <span id="fr-wrap"><button aria-haspopup="dialog" aria-label="42% de contexte utilisé">42%</button></span>',
    '  <span id="de-wrap"><button aria-haspopup="dialog" aria-label="42% des verwendeten Kontexts">42%</button></span>',
    '  <span id="ru-wrap"><button aria-haspopup="dialog" aria-label="42% используемого контекста">42%</button></span>',
    '  <span id="pt-wrap"><button aria-haspopup="dialog" aria-label="42% de contexto usado">42%</button></span>',
    '</div>',
    '<span id="safe-wrap"><button aria-haspopup="dialog" aria-label="设置">设置</button></span>',
  ].join('')
  document.body.appendChild(host)
  const dispose = installContextMeterHideStyles()
  try {
    assert.ok(document.documentElement.hasAttribute('data-dsh-deep-research'), '挂载后应标上所有权标记')
    assert.ok(document.head.querySelector('style[data-dsh-deep-research="context-meter-hide"]') !== null)
    const matchedIds = [...document.querySelectorAll(selector)].map(el => el.id).sort()
    assert.deepEqual(
      matchedIds,
      ['de-wrap', 'en-wrap', 'es-wrap', 'fr-wrap', 'ja-wrap', 'pt-wrap', 'ru-wrap', 'zh-wrap'],
      'BUG-689：8 种内置语言 ContextMeter 必须全部命中且不得误伤 conversation.composer.dock 槽内或外部弹窗按钮',
    )
  } finally {
    dispose()
    host.remove()
  }
  assert.equal(document.head.querySelector('style[data-dsh-deep-research="context-meter-hide"]'), null, 'dispose 后必须彻底移除注入 style 节点')
})

// 负例留证 2026-12-07：BUG-724——包内 CSS 前景直接使用浅色对比度 < 3.0 的原生高亮令牌；
// 静态 CSS 扫描已迁入 design-system-contracts.spec.ts，此处保留运行时 <style> 挂载与卸载行为。
test('BUG-724 styles：挂载自适应高对比语义文本变量并在卸载后移除', async () => {
  const stylesMod = await import('../../../packages/deep-research-pack/src/client/contract/styles.ts')
  assert.equal(typeof stylesMod.installSemanticTextTokenStyles, 'function', 'BUG-724：styles.ts 必须导出 installSemanticTextTokenStyles')

  const dispose = stylesMod.installSemanticTextTokenStyles()
  try {
    const tag = document.head.querySelector('style[data-dsh-deep-research="semantic-text-tokens"]')
    assert.ok(tag, '必须挂载 semantic-text-tokens <style>')
    assert.match(tag.textContent ?? '', /html\[data-dsh-deep-research\] body\{/, 'semantic-text-tokens 必须作用在 body（vendor design-platform.css 把 --dsw-* 定义在 body 而非 html）')
    assert.match(tag.textContent ?? '', /--drp-text-success:\s*color-mix\(/, '必须定义高对比自适应 --drp-text-success')
    assert.match(tag.textContent ?? '', /--drp-text-warn:\s*color-mix\(/, '必须定义高对比自适应 --drp-text-warn')
  } finally {
    dispose()
  }
  assert.equal(document.head.querySelector('style[data-dsh-deep-research="semantic-text-tokens"]'), null, '卸载后必须移除 semantic-text-tokens <style>')
})

// prevention assembly wiring：生产装配必须实际调用 slot 的 inject() 并验证关键能力在场。
// 单个页面手传 props 绿，不代表 apply.ts 没漏注入（follow / finalAvailability 曾各自漏过）。
test('prevention 装配 wiring：final / status / header pill / inbox 的 inject() 能力表在场', async () => {
  const b = await createBench()
  try {
    type Entry = ReturnType<typeof b.slots.entries>[number]
    type SlotName = Parameters<typeof b.slots.entries>[0]
    const check = (slot: SlotName, pick: (entry: Entry) => boolean, fields: readonly string[], label: string): void => {
      const entry = b.slots.entries(slot).find(pick)
      assert.ok(entry !== undefined, `${label} 必须注册到真实 slot`)
      assert.equal(typeof entry.inject, 'function', `${label} 必须声明 inject()`)
      assert.ok(entry.inject !== undefined)
      const injected: unknown = entry.inject()
      assert.ok(injected !== null && typeof injected === 'object', `${label} inject() 必须返回对象`)
      for (const field of fields) {
        assert.notEqual(Reflect.get(injected, field), undefined, `${label} inject() 必须提供 ${field}`)
      }
    }

    check(RESEARCH_PANE_SLOT, e => e.options?.key === RESEARCH_FINAL_TAB_KEY, ['runSource', 'follow'], '终稿页签')
    check(RESEARCH_PANE_SLOT, e => e.options?.key === RESEARCH_TAB_KEY, ['runSource', 'follow', 'finalAvailability'], '状态页签')
    check(RESEARCH_HEADER_PILL_SLOT, e => e.options?.id === RESEARCH_HEADER_PILL_ID, ['follow', 'runSource', 'finalAvailability'], '顶栏胶囊')
    assert.equal(
      b.slots.entries(RESEARCH_START_DOCK_SLOT).find(e => e.options?.id === 'deep-research-inbox'),
      undefined,
      '方案 3A：首屏收件台已退役，不得继续挂入 conversation.input.dock',
    )
    assert.equal(
      b.slots.entries(RESEARCH_START_DOCK_SLOT).length,
      1,
      '方案 3A：conversation.input.dock 仅保留起题卡单一槽位',
    )
    check(RESEARCH_START_DOCK_SLOT, e => e.options?.id === 'deep-research-start', ['hasUserMessage', 'chooseWorkspace'], '起题卡')
    check(RESEARCH_TITLE_SLOT, e => e.options?.key === RESEARCH_TAB_KEY, ['follow'], '活标题')
    // 方案 3A：shell.leading 须由真实 applyClient 注入 hitlSummary 观测源，并响应 sessions/workspaces 变更与 dispose 复位
    const shellLeadingEntry = b.slots.entries(RESEARCH_SHELL_LEADING_SLOT)[0]
    assert.ok(shellLeadingEntry?.inject !== undefined, 'ResearchHeaderLeading 必须注册到 shell.leading 并声明 inject()')
    const leadingHooks: unknown = Reflect.get(shellLeadingEntry.inject(), 'hooks')
    assert.ok(leadingHooks !== null && typeof leadingHooks === 'object', 'ResearchHeaderLeading hooks 必须是对象')
    const hitlObs: unknown = Reflect.get(leadingHooks, 'hitlSummary')
    const isHitlObs = (value: unknown): value is HostObservable<unknown> =>
      value !== null && typeof value === 'object'
      && typeof Reflect.get(value, 'getSnapshot') === 'function'
      && typeof Reflect.get(value, 'subscribe') === 'function'
    assert.ok(isHitlObs(hitlObs), 'ResearchHeaderLeading 必须注入 hooks.hitlSummary HostObservable')
    const getHitlSnap = (): unknown => hitlObs.getSnapshot()
    const subscribeHitl = (fn: () => void): (() => void) => hitlObs.subscribe(fn)
    const snapshots: unknown[] = []
    const unsub = subscribeHitl(() => { snapshots.push(getHitlSnap()) })
    try {
      assert.deepEqual(getHitlSnap(), { count: 0, latestTitle: null })
      b.sessionsList.set({
        phase: 'ready',
        ids: ['s-lead', 's-hitl'],
        byId: {
          's-lead': { cwd: '/tmp/research-workspace', title: 'Session' },
          's-hitl': {
            cwd: '/tmp/research-workspace',
            title: 'AI 芯片尽调',
            updatedAt: 500,
            projectionValues: {
              researchRun: { schemaVersion: 1, slug: 'ai-chips', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 500 },
            },
          },
        },
      })
      assert.deepEqual(getHitlSnap(), { count: 1, latestTitle: 'AI 芯片尽调' })
      assert.equal(snapshots.length, 1, 'sessions.list 推入 hitl_pending 必须通知订阅者')

      b.wsList.set({
        phase: 'ready',
        items: [{ workspaceId: 'ws-1', title: 'research-workspace', path: '/tmp/research-workspace', sessionIds: ['s-lead'] }],
        archivedSessionIds: ['s-hitl'],
      })
      assert.deepEqual(getHitlSnap(), { count: 0, latestTitle: null }, 'workspaces.list 归档该会话后 hitlSummary 必须归零')
      assert.equal(snapshots.length, 2, 'workspaces.list 归档变更必须通知订阅者')

      // 再次设为非归档 hitl_pending 后 dispose：必须复位为空且停止推送
      b.wsList.set({
        phase: 'ready',
        items: [{ workspaceId: 'ws-1', title: 'research-workspace', path: '/tmp/research-workspace', sessionIds: ['s-lead', 's-hitl'] }],
        archivedSessionIds: [],
      })
      assert.deepEqual(getHitlSnap(), { count: 1, latestTitle: 'AI 芯片尽调' })
      const beforeDisposeCount = snapshots.length
      await b.fiber.dispose()
      assert.deepEqual(getHitlSnap(), { count: 0, latestTitle: null }, 'dispose 后 hitlSummary 必须复位归零')
      b.sessionsList.set({
        phase: 'ready',
        ids: ['s-hitl'],
        byId: {
          's-hitl': {
            cwd: '/tmp/research-workspace',
            title: 'dispose 后新变更',
            updatedAt: 999,
            projectionValues: {
              researchRun: { schemaVersion: 1, slug: 'after-dispose', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 999 },
            },
          },
        },
      })
      assert.equal(snapshots.length, beforeDisposeCount, 'dispose 后不得再向已清理订阅者推送')
    } finally {
      unsub()
    }
  } finally {
    await b.fiber.dispose()
  }
})

// 负例留证 2026-12-06：BUG-642 / BUG-657 — V7 移除已退役 hero-options 补丁，保留 hero 标题防溢出与窄屏顶部对齐样式。
test('BUG-642 / BUG-657 styles.ts：运行时导出清理退役 hero-options 补丁并挂载 hero 标题防溢出与顶部对齐样式', async () => {
  const stylesMod = await import('../../../packages/deep-research-pack/src/client/contract/styles.ts')
  assert.equal('installHeroOptionsNarrowStyles' in stylesMod, false)
  assert.equal('HERO_OPTIONS_NARROW_RULES' in stylesMod, false)
  const dispose = stylesMod.installCockpitStylePatches()
  try {
    assert.ok(document.head.querySelector('style[data-dsh-deep-research="hero-headline-override"]'))
    assert.ok(document.head.querySelector('style[data-dsh-deep-research="hero-top-align"]'))
    assert.ok(stylesMod.COCKPIT_HOST_OVERRIDE_SELECTORS['blank-hero'].length >= 4)
  } finally {
    dispose()
  }
})
