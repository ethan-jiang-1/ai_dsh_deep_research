/**
 * dsh-client-bench-helpers.ts — 真 DSH 客户端运行时测试夹具（「成功之坑」M2）。
 *
 * 一步装配真实 `vendor/dsh` 客户端原语：
 *   - Cordis `Context`
 *   - `LocaleRuntime`（真实多语种注册与绑定）
 *   - `SlotRegistry`（真实单槽/列表/keyed 槽与 priority 裁决）
 *   - `LayoutController` + `createLayoutStore`（真实 `panelInfo` Observable 与 `selectPanel` 注册校验——专杀 BUG-613 假 `layout.activePanelId` 替身）
 *   - 可选 `SidebarRightTabRegistry`
 *   - 按 `dsh-seam.ts` 真实接口签名的可控 `sessions` / `workspaces` / `uiWorkspace` / `shortcuts` 替身
 */
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { SlotRegistry } from '../../vendor/dsh/packages/client/ui-renderer/src/client/index.ts'
import { LayoutController } from '../../vendor/dsh/packages/client/ui-layout/src/client/service.ts'
import type { ILayout, MainPanelId, PanelInfo } from '../../vendor/dsh/packages/client/ui-layout/src/client/service.ts'
import { createLayoutStore } from '../../vendor/dsh/packages/client/ui-layout/src/client/stores.ts'
import { SidebarRightTabRegistry } from '../../vendor/dsh/packages/client/ui-sidebar-right/src/client/tab-registry.ts'
import { RemoteMock } from '../../vendor/dsh/packages/test-support/remote-mock/src/index.ts'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  ShortcutCatalogEntry,
  ShortcutFixedInput,
  ShortcutGesture,
} from '../../vendor/dsh/packages/client/shortcuts/src/client/index.ts'
import { applyClient } from '../../packages/deep-research-pack/src/client/apply.ts'
import { inject as COCKPIT_INJECT } from '../../packages/deep-research-pack/src/client/index.ts'

export type ShortcutModifierName = 'control' | 'alt' | 'shift' | 'meta'
import type {
  ClientSessionRowSeam,
  ClientSessionsSeam,
  ClientUiWorkspaceSeam,
} from '../../packages/deep-research-pack/src/client/contract/dsh-seam.ts'

export type { ClientSessionRowSeam }
import type { WorkspacesLike } from '../../packages/deep-research-pack/src/client/contract/workspace-boot.ts'
import {
  METHOD_COACH_PORTAL,
  RESEARCH_DEFAULTS_SLOT,
  RESEARCH_GUIDE_SLOT,
  RESEARCH_HEADER_PILL_SLOT,
  RESEARCH_HERO_BRAND_MARK_SLOT,
  RESEARCH_HUB_MAIN_SLOT,
  RESEARCH_PANE_SLOT,
  RESEARCH_SESSION_MENU_ITEM_SLOT,
  RESEARCH_SESSION_ROW_HOVER_SLOT,
  RESEARCH_SESSION_ROW_LEADING_SLOT,
  RESEARCH_SHELL_LEADING_SLOT,
  RESEARCH_SIDEBAR_SLOT,
  RESEARCH_START_DOCK_SLOT,
  RESEARCH_TAB_MENU_ITEM_SLOT,
  RESEARCH_TITLE_SLOT,
  RESEARCH_TOOLVIEW_SLOT,
  RESEARCH_TURN_TAIL_SLOT,
  RESEARCH_USER_TEXT_NODE_SLOT,
} from '../../packages/deep-research-pack/src/client/contract/keys.ts'

export interface MutableObservable<T> extends HostObservable<T> {
  set(next: T): void
}

/** 创建标准 HostObservable（带 `set` 触发所有订阅者）。 */
export function makeObservable<T>(initial: T): MutableObservable<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next: T): void {
      value = next
      for (const listener of [...listeners]) listener()
    },
  }
}

export interface ShortcutsBenchOptions {
  /** 输入运行时（`dom.ts` 的 native/web 分支事实源；缺省 web）。 */
  readonly runtime?: 'web' | 'desktop'
  /** 平台（macOS Web 的 `Dead` 键判据需要）。 */
  readonly platform?: 'macos' | 'windows' | 'linux'
}

export interface ShortcutsBench {
  readonly catalog: MutableObservable<readonly ShortcutCatalogEntry[]>
  readonly runtime: 'web' | 'desktop'
  readonly platform: 'macos' | 'windows' | 'linux'
  readonly observeFixedInput: (listener: (input: ShortcutFixedInput) => void) => () => void
  fireKey(
    code: string,
    modifiers?: readonly ShortcutModifierName[],
    context?: { readonly modal?: string | null; readonly region?: string; readonly composing?: boolean },
  ): boolean
  hasListeners(): boolean
}

/** 创建可控 shortcuts 服务替身（匹配真实 `Shortcuts` 的 `catalog` + `observeFixedInput` + runtime/platform 契约）。 */
export function makeShortcutsBench(
  initialRows: readonly ShortcutCatalogEntry[] = [],
  options: ShortcutsBenchOptions = {},
): ShortcutsBench {
  const catalog = makeObservable<readonly ShortcutCatalogEntry[]>(initialRows)
  const listeners = new Set<(input: ShortcutFixedInput) => void>()
  return {
    catalog,
    runtime: options.runtime ?? 'web',
    platform: options.platform ?? 'macos',
    observeFixedInput(listener: (input: ShortcutFixedInput) => void): () => void {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    fireKey(
      code: string,
      modifiers: readonly ShortcutModifierName[] = [],
      context: { readonly modal?: string | null; readonly region?: string; readonly composing?: boolean } = {},
    ): boolean {
      let consumed = false
      const gesture: ShortcutGesture = {
        code,
        control: modifiers.includes('control'),
        alt: modifiers.includes('alt'),
        shift: modifiers.includes('shift'),
        meta: modifiers.includes('meta'),
        composing: context.composing === true,
        defaultPrevented: false,
        repeat: false,
      }
      const event = {
        type: 'keydown',
        gesture,
        context: { modal: context.modal ?? null, region: context.region ?? 'page' },
        consume: () => { consumed = true },
      } as unknown as ShortcutFixedInput
      for (const listener of [...listeners]) listener(event)
      return consumed
    },
    hasListeners: () => listeners.size > 0,
  }
}

export interface SessionsListState {
  readonly phase: 'ready' | 'pending'
  readonly ids: readonly string[]
  readonly byId: Readonly<Record<string, ClientSessionRowSeam | undefined>>
  readonly projectionsBySession: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>
}

export interface DshClientBenchOptions {
  /** 预先注册到真实 `main` slot 的面板 id（允许真实 `layout.selectPanel(id)` 校验通过）。 */
  readonly mainPanels?: readonly string[]
  /** 是否注册默认 `root` 槽（声明 `sidebar` / `shell.leading` / `main` / `rightbar` / `shell.bottom` / `shell.overlay`）。默认 true。 */
  readonly registerRootSlots?: boolean
  /** 初始激活主面板 id（经真实 `layout.selectPanel` 切换，必须在 `mainPanels` 中）。 */
  readonly initialPanelId?: string | null
  /** 初始 sessions 列表状态；传入即提供 `ctx.sessions`。 */
  readonly sessions?: SessionsListState
  /** 初始 workspaces 状态；传入即提供 `ctx.workspaces`。 */
  readonly workspaces?: {
    readonly items: ReadonlyArray<{
      readonly workspaceId?: string
      readonly title?: string
      readonly path: string
      readonly sessionIds?: readonly string[]
    }>
    readonly archivedSessionIds?: readonly string[]
    readonly pinnedSessionIds?: readonly string[]
    readonly phase?: 'ready' | 'pending'
    readonly state?: string
    readonly error?: string | null
  }
  /** 可选 `uiWorkspace` 动作覆写；默认提供空 async stub。 */
  readonly uiWorkspace?: Partial<ClientUiWorkspaceSeam>
  /** 初始快捷键目录；传入（即使是 `[]`）即提供 `ctx.shortcuts`，省略时可晚挂载。 */
  readonly shortcuts?: readonly ShortcutCatalogEntry[]
  /** 是否同时挂载真实 `SidebarRightTabRegistry`。 */
  readonly withRightbarTabs?: boolean
  /** 默认视口宽度（无 DOM 环境创建真实 `createLayoutStore` 时使用）。 */
  readonly viewportWidth?: number
}

export interface DshClientBench {
  readonly ctx: Context
  readonly locale: LocaleRuntime
  readonly slots: SlotRegistry
  readonly layout: LayoutController & ILayout
  readonly panelInfo: HostObservable<PanelInfo>
  readonly rightbarTabs: SidebarRightTabRegistry | null
  readonly sessionsList: MutableObservable<SessionsListState> | null
  readonly workspacesState: MutableObservable<NonNullable<DshClientBenchOptions['workspaces']>> | null
  readonly shortcuts: ShortcutsBench | null
  readonly provideShortcuts: (rows?: readonly ShortcutCatalogEntry[], options?: ShortcutsBenchOptions) => ShortcutsBench
  readonly selectMainPanel: (panelId: string | null) => void
  readonly dispose: () => Promise<void>
}

interface RawBenchContext {
  provide(name: string, value: unknown): void
  get(name: string): unknown
  plugin(plugin: unknown, config?: unknown): { await(): Promise<unknown> }
}

interface RawSlotRegistrar {
  register(options: Record<string, unknown>, component: (props: Record<string, unknown>) => null): () => void
  provideRoot(options: Record<string, unknown>): () => void
}

function createRealLayoutStoreInstance(viewportWidth: number) {
  const g = globalThis as { window?: { innerWidth?: number } }
  const hadWindow = 'window' in g && g.window !== undefined
  if (!hadWindow) g.window = { innerWidth: viewportWidth }
  try {
    return createLayoutStore().create()
  } finally {
    if (!hadWindow) delete g.window
  }
}

/**
 * 一步装配真实 `vendor/dsh` 客户端运行态测试台。
 * 保证 `ctx.layout` 是真实 `LayoutController`（提供真实 `panelInfo` Observable，不存在伪造 `layout.activePanelId`）。
 */
export async function createDshClientBench(options: DshClientBenchOptions = {}): Promise<DshClientBench> {
  const ctx = new Context()
  const rawCtx = ctx as unknown as RawBenchContext
  const cordisCtx = ctx
  const disposers: Array<() => void> = []

  const locale = new LocaleRuntime(cordisCtx)
  rawCtx.provide('locale', locale)

  await rawCtx.plugin(SlotRegistry).await()
  const slots = rawCtx.get('slots') as SlotRegistry
  const rawSlots = slots as unknown as RawSlotRegistrar

  if (options.registerRootSlots !== false) {
    const dRoot = rawSlots.register({
      name: 'root',
      children: {
        [RESEARCH_SIDEBAR_SLOT]: { kind: 'single', scope: 'root' },
        [RESEARCH_SHELL_LEADING_SLOT]: { kind: 'single', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
        rightbar: { kind: 'single', scope: 'root' },
        'shell.bottom': { kind: 'single', scope: 'root' },
        'shell.overlay': { kind: 'list', scope: 'root' },
      },
    }, () => null)
    disposers.push(dRoot)
  }

  for (const panelId of options.mainPanels ?? []) {
    const dPanel = rawSlots.register({
      name: 'main',
      key: panelId,
    }, () => null)
    disposers.push(dPanel)
  }

  // 真实 LayoutController + createLayoutStore（同 vendor/dsh/packages/client/ui-layout/src/client/index.ts）
  const layoutInstance = createRealLayoutStoreInstance(options.viewportWidth ?? 1280)
  const panelInfo: HostObservable<PanelInfo> = {
    getSnapshot: () => layoutInstance.getSnapshot().panelInfo,
    subscribe: listener => layoutInstance.subscribe(listener),
  }
  const layout = new LayoutController(
    layoutInstance.actions,
    id => slots.entries('main').some(entry => entry.options.key === id),
    panelInfo,
  )
  disposers.push(() =>{  layout.dispose() })
  rawCtx.provide('layout', layout)
  const dPanelHook = rawSlots.provideRoot({ hooks: { panelInfo: layout.panelInfo } })
  disposers.push(dPanelHook)

  if (options.initialPanelId !== undefined && options.initialPanelId !== null) {
    layout.selectPanel(options.initialPanelId as MainPanelId)
  }

  let rightbarTabs: SidebarRightTabRegistry | null = null
  if (options.withRightbarTabs === true) {
    rightbarTabs = new SidebarRightTabRegistry(cordisCtx)
    rawCtx.provide('sidebarRightTabs', rightbarTabs)
  }

  const uiWorkspace: ClientUiWorkspaceSeam = {
    startSession: options.uiWorkspace?.startSession ?? (() => {}),
    openDirectoryPicker: options.uiWorkspace?.openDirectoryPicker ?? (async () => null),
    openSession: options.uiWorkspace?.openSession ?? (() => {}),
    pinSession: options.uiWorkspace?.pinSession ?? (async () => {}),
    unpinSession: options.uiWorkspace?.unpinSession ?? (async () => {}),
    archiveSession: options.uiWorkspace?.archiveSession ?? (async () => {}),
    unarchiveSession: options.uiWorkspace?.unarchiveSession ?? (async () => {}),
  }
  rawCtx.provide('uiWorkspace', uiWorkspace)

  let sessionsList: MutableObservable<SessionsListState> | null = null
  if (options.sessions !== undefined) {
    sessionsList = makeObservable(options.sessions)
    const sessionsService: ClientSessionsSeam = {
      list: sessionsList as unknown as ClientSessionsSeam['list'],
    }
    rawCtx.provide('sessions', sessionsService)
  }

  let workspacesState: MutableObservable<NonNullable<DshClientBenchOptions['workspaces']>> | null = null
  if (options.workspaces !== undefined) {
    workspacesState = makeObservable(options.workspaces)
    const workspacesService = {
      state: workspacesState,
    } as unknown as WorkspacesLike
    rawCtx.provide('workspaces', workspacesService)
  }

  let shortcuts: ShortcutsBench | null = null
  const provideShortcuts = (rows: readonly ShortcutCatalogEntry[] = [], benchOptions: ShortcutsBenchOptions = {}): ShortcutsBench => {
    shortcuts = makeShortcutsBench(rows, benchOptions)
    rawCtx.provide('shortcuts', {
      catalog: shortcuts.catalog,
      observeFixedInput: shortcuts.observeFixedInput,
      runtime: shortcuts.runtime,
      platform: shortcuts.platform,
    })
    return shortcuts
  }
  if (options.shortcuts !== undefined) {
    provideShortcuts(options.shortcuts)
  }

  return {
    ctx,
    locale,
    slots,
    layout,
    panelInfo,
    rightbarTabs,
    sessionsList,
    workspacesState,
    get shortcuts() { return shortcuts },
    provideShortcuts,
    selectMainPanel: (panelId: string | null) => {
      layout.selectPanel(panelId as MainPanelId | null)
    },
    async dispose(): Promise<void> {
      for (const dispose of disposers.reverse()) {
        try { dispose() } catch { /* ignore teardown noise */ }
      }
      await ctx.fiber.dispose()
    },
  }
}

export interface CockpitBenchOptions {
  readonly mountedSession?: string | undefined
  readonly workspaces?: DshClientBenchOptions['workspaces']
  readonly sessions?: SessionsListState
  readonly remoteTable?: Parameters<RemoteMock['load']>[0]
  readonly viewportWidth?: number
  readonly withOptionalServices?: boolean
}

export interface CockpitBench extends DshClientBench {
  readonly remoteMock: RemoteMock
  readonly rightbarTabs: SidebarRightTabRegistry
  readonly openedTabs: readonly { readonly kind: string; readonly opts: unknown }[]
  readonly openedResources: readonly string[]
  readonly userTextRules: ReadonlyMap<string, unknown>
  readonly conversationEvents: ReadonlyMap<string, unknown>
}

function provideBenchService(target: object, name: string, value: unknown): void {
  const fn: unknown = Reflect.get(target, 'provide')
  if (typeof fn === 'function') fn.call(target, name, value)
}

function registerBenchRootSlot(slots: SlotRegistry, children: Record<string, unknown>): () => void {
  const fn: unknown = Reflect.get(slots, 'register')
  if (typeof fn !== 'function') throw new TypeError('SlotRegistry.register unavailable')
  const dispose: unknown = fn.call(slots, { name: 'root', children }, () => null)
  return typeof dispose === 'function' ? () => { dispose() } : () => {}
}

/**
 * Mount `applyClient` through the real DSH W1 seam (`SlotRegistry` + `LocaleRuntime` +
 * `LayoutController` + `SidebarRightTabRegistry` + `RemoteMock`), while keeping
 * `src/client/index.ts` strictly exporting `{ inject, apply }`.
 */
export async function mountCockpitBench(options: CockpitBenchOptions = {}): Promise<CockpitBench> {
  const hadStorage = Reflect.get(globalThis, 'localStorage') !== undefined
  const mem = new Map<string, string>()
  const tempStorage: Storage = {
    get length() { return mem.size },
    clear: () => { mem.clear() },
    getItem: (key: string) => mem.get(key) ?? null,
    key: (index: number) => [...mem.keys()][index] ?? null,
    removeItem: (key: string) => { mem.delete(key) },
    setItem: (key: string, value: string) => { mem.set(key, value) },
  }
  if (!hadStorage) {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: tempStorage })
  }

  const bench = await createDshClientBench({
    registerRootSlots: false,
    withRightbarTabs: true,
    viewportWidth: options.viewportWidth ?? 1280,
    sessions: options.sessions ?? {
      phase: 'ready',
      ids: [],
      byId: {},
      projectionsBySession: {},
    },
    ...(options.withOptionalServices === true ? { shortcuts: [] } : {}),
  })

  const wsPayload = options.workspaces ?? {
    phase: 'ready',
    items: [{ workspaceId: 'ws-1', title: 'research-workspace', path: '/tmp/research-workspace', sessionIds: [] }],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  }
  const workspacesState = makeObservable(wsPayload)
  provideBenchService(bench.ctx, 'workspaces', {
    list: workspacesState,
    state: workspacesState,
    create: async () => ({ workspaceId: 'ws-created' }),
  })

  const rightbarTabs = bench.rightbarTabs
  if (rightbarTabs === null) throw new Error('mountCockpitBench requires SidebarRightTabRegistry')

  const noopHook = () => () => ({})
  const emptyListObs: HostObservable<readonly ShortcutCatalogEntry[]> = {
    getSnapshot: () => [],
    subscribe: () => () => {},
  }
  const disposeRoot = registerBenchRootSlot(bench.slots, {
    [RESEARCH_SIDEBAR_SLOT]: { kind: 'single', scope: 'root' },
    [RESEARCH_SHELL_LEADING_SLOT]: { kind: 'single', scope: 'root' },
    main: { kind: 'keyed', scope: 'root' },
    rightbar: { kind: 'single', scope: 'root' },
    'shell.bottom': { kind: 'single', scope: 'root' },
    'shell.overlay': { kind: 'list', scope: 'root' },
    [RESEARCH_HERO_BRAND_MARK_SLOT]: { kind: 'single', scope: 'root' },
    [RESEARCH_START_DOCK_SLOT]: { kind: 'list', scope: 'session' },
    [RESEARCH_DEFAULTS_SLOT]: { kind: 'list', scope: 'session' },
    [RESEARCH_SESSION_ROW_LEADING_SLOT]: { kind: 'list', scope: 'root' },
    [RESEARCH_SESSION_ROW_HOVER_SLOT]: { kind: 'list', scope: 'root' },
    [RESEARCH_SESSION_MENU_ITEM_SLOT]: {
      kind: 'list',
      scope: 'root',
      inject: { hooks: { menuOpenState: noopHook, shortcuts: emptyListObs } },
    },
    [RESEARCH_PANE_SLOT]: { kind: 'keyed', scope: 'session', inject: { hooks: { tabInfo: noopHook } } },
    [RESEARCH_TITLE_SLOT]: { kind: 'keyed', scope: 'session', inject: { hooks: { tabInfo: noopHook } } },
    [RESEARCH_GUIDE_SLOT]: { kind: 'chain', scope: 'session', inject: { hooks: { tabInfo: noopHook } } },
    [RESEARCH_TAB_MENU_ITEM_SLOT]: { kind: 'list', scope: 'session' },
    [RESEARCH_HUB_MAIN_SLOT]: { kind: 'keyed', scope: 'root' },
    [METHOD_COACH_PORTAL]: { kind: 'list', scope: 'root' },
    [RESEARCH_TOOLVIEW_SLOT]: { kind: 'keyed', scope: 'session' },
    [RESEARCH_USER_TEXT_NODE_SLOT]: { kind: 'keyed', scope: 'session' },
    [RESEARCH_HEADER_PILL_SLOT]: { kind: 'list', scope: 'session' },
    [RESEARCH_TURN_TAIL_SLOT]: { kind: 'list', scope: 'session' },
  })

  const mounted = makeObservable<string | undefined>(options.mountedSession)
  const openedTabs: Array<{ readonly kind: string; readonly opts: unknown }> = []
  const openedResources: string[] = []
  let rightExpanded = false
  provideBenchService(bench.ctx, 'sidebarRight', {
    mounted,
    isExpanded: () => rightExpanded,
    toggleExpanded: () => { rightExpanded = !rightExpanded },
    openTab: (kind: string, opts?: unknown) => { openedTabs.push({ kind, opts }) },
    openResource: (addr: string) => { openedResources.push(addr) },
    openTabs: { getSnapshot: () => [], subscribe: () => () => {} },
    tabsIn: () => [],
    close: () => {},
    focus: () => {},
    toggleFullscreen: () => {},
  })

  const userTextRules = new Map<string, unknown>()
  const conversationEvents = new Map<string, unknown>()
  provideBenchService(bench.ctx, 'uiConversation', {
    userText: {
      register: (rule: { readonly id: string }) => {
        userTextRules.set(rule.id, rule)
        return () => { userTextRules.delete(rule.id) }
      },
    },
    events: {
      register: (def: { readonly kind?: string; readonly id?: string }) => {
        const key = def.kind ?? def.id ?? 'research-turn'
        conversationEvents.set(key, def)
        return () => { conversationEvents.delete(key) }
      },
    },
  })

  const remoteMock = RemoteMock.create()
  remoteMock.load({
    unary: {
      'session/prompt': { ok: true, value: {} },
      'session/rename': { ok: true, value: {} },
      'session/create': { ok: true, value: { sessionId: 's-created' } },
      'workspaceFiles/list': { ok: true, value: { entries: [] } },
      'workspaceFiles/read': { ok: false, error: { code: 'workspace-file/not-found' } },
      'workspaceFiles/stat': { ok: false, error: { code: 'workspace-file/not-found' } },
      'commands/execute': { ok: true, value: { result: { kind: 'success', text: '{"revision":1}' } } },
    },
    streams: ['session/follow'],
    ...options.remoteTable,
  })
  provideBenchService(bench.ctx, 'remote', remoteMock.remote)
  provideBenchService(bench.ctx, 'remote.session', remoteMock.remote.session)
  provideBenchService(bench.ctx, 'remote.workspaceFiles', remoteMock.remote.workspaceFiles)
  provideBenchService(bench.ctx, 'remote.commands', remoteMock.remote.commands)

  const pluginErrors: unknown[] = []
  const onFn: unknown = Reflect.get(bench.ctx, 'on')
  if (typeof onFn === 'function') {
    onFn.call(bench.ctx, 'internal/error', (err: unknown) => { pluginErrors.push(err) })
  }
  const fiber = bench.ctx.plugin({
    inject: [...COCKPIT_INJECT],
    apply: (scoped: Context) => {
      try {
        applyClient(scoped, COCKPIT_INJECT)
      } catch (err) {
        pluginErrors.push(err)
        throw err
      }
    },
  })
  const origLoggerErr = bench.ctx.logger.error
  bench.ctx.logger.error = (...args: unknown[]) => {
    pluginErrors.push(...args)
    return origLoggerErr.apply(bench.ctx.logger, args as [unknown])
  }
  await fiber.await()
  await Promise.resolve()
  await Promise.resolve()
  bench.ctx.logger.error = origLoggerErr
  if (pluginErrors.length > 0) throw pluginErrors[0]
  return {
    ...bench,
    workspacesState,
    remoteMock,
    rightbarTabs,
    openedTabs,
    openedResources,
    userTextRules,
    conversationEvents,
    async dispose(): Promise<void> {
      try {
        disposeRoot()
      } finally {
        await bench.dispose()
        if (!hadStorage) Reflect.deleteProperty(globalThis, 'localStorage')
      }
    },
  }
}
