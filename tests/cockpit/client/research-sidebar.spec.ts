// research-sidebar.spec.ts — 研究侧栏薄壳（sidebar + shell.leading）与三段式参谋台（sidebar.workspaces）行为回归。
//
// 验证面：
//   ① ResearchSidebarShell：渲染「新研究」主钮（非「新会话」）、双语切换、折叠态 rail 与面板导航；
//   ② ResearchSidebarBrowser：进行中（待确认置顶、零 HITL1 黑话） / 研究报告（单行书架点击直达 openSessionFinal，
//      缺 deliveredPath 安全回退 openSession） / 其他对话（默认折叠、自动展开、零弹窗一键深挖、7 天旧对话整理不碰正式研究）；
//   ③ 单工作区隐藏目录条，多工作区显示工作区切换器；
//   ④ DSH 真实 SlotRegistry 装配：sidebar 声明 8 子槽 + ui-workspace 并存时 sidebar.workspaces priority -1 零重复子槽报错。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useSyncExternalStore, type ReactNode } from 'react'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type {  } from '@deepseek-ai/dsh-agent-preset-registry/types'
import type { SessionListState, SessionProjectionSnapshot, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId, WorkspaceSnapshot, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { MainPanelId, PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { SidebarPanelMetadata, SidebarSectionHookContext } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { MenuOpenState, UseMenuOpenState } from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { PropsLocale, SnapshotSelectorHook, StoredEntry } from '@deepseek-ai/dsh-client-ui-slots/client'
import { loadRtl, makeTranslator } from '../client-dom-helpers.ts'
import { createDshClientBench, makeObservable, type ClientSessionRowSeam, type SessionsListState, type ShortcutModifierName } from '../dsh-client-bench-helpers.ts'
import { zh, en } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchHeaderLeading, ResearchSidebarShell, type ResearchHeaderLeadingProps, type ResearchSidebarShellProps } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarShell.tsx'
import { ResearchSidebarBrowser, type ResearchSidebarBrowserProps } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { matchesNormalizedBinding, registerResearchSidebar } from '../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts'
import { isActiveSessionRefusal } from '../../../packages/deep-research-pack/src/client/sidebar/useSidebarSessionActions.ts'
import {
  makeGlobalStandardProps,
  makePackTranslator,
  makeResearchHeaderPillProps,
  makeResearchHubPanelProps,
  makeSessionListState,
  makeSessionProjectionSnapshot,
  makeStartCardProps,
  makeWorkspaceId,
  makeWorkspaceSnapshot,
  makeWorkspaceView,
} from '../client-fixture-helpers.ts'
import type { JournalFrame } from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'
import {
  RESEARCH_SHELL_LEADING_SLOT,
  RESEARCH_SIDEBAR_SLOT,
  RESEARCH_SIDEBAR_WORKSPACES_SLOT,
} from '../../../packages/deep-research-pack/src/client/contract/keys.ts'

function readObjectProp(obj: object, key: string): object {
  const value: unknown = Reflect.get(obj, key)
  assert.ok(typeof value === 'object' && value !== null, `slot inject field ${key} must be an object`)
  return value
}

function readFnProp(obj: object, key: string): (...args: unknown[]) => unknown {
  const value: unknown = Reflect.get(obj, key)
  if (typeof value !== 'function') throw new Error(`slot inject field ${key} must be a function`)
  return (...args: unknown[]) => {
    const out: unknown = Reflect.apply(value, obj, args)
    return out
  }
}

function readRawSlotInjected(entry: StoredEntry | undefined): object {
  assert.ok(entry !== undefined, 'slot entry must be registered')
  assert.ok(typeof entry.inject === 'function', 'slot entry must declare inject()')
  const injected: unknown = entry.inject()
  assert.ok(typeof injected === 'object' && injected !== null, 'slot entry inject() must return an object')
  return injected
}

interface ObservableShape {
  getSnapshot(): unknown
  subscribe(listener: () => void): () => void
}

function readObservableProp(hooks: object, key: string): ObservableShape {
  const obs = readObjectProp(hooks, key)
  const getSnap = readFnProp(obs, 'getSnapshot')
  const sub = readFnProp(obs, 'subscribe')
  return {
    getSnapshot: () => getSnap(),
    subscribe: (listener) => {
      const dispose = sub(listener)
      if (typeof dispose !== 'function') throw new Error(`observable ${key}.subscribe must return disposer`)
      return () => { Reflect.apply(dispose, undefined, []) }
    },
  }
}

function readNoticeSnapshot(obs: ObservableShape): { readonly seq: number; readonly message: string } | null {
  const value = obs.getSnapshot()
  if (value === null) return null
  assert.ok(typeof value === 'object', 'actionNotices snapshot must be object or null')
  const seq: unknown = Reflect.get(value, 'seq')
  const message: unknown = Reflect.get(value, 'message')
  if (typeof seq !== 'number' || typeof message !== 'string') {
    throw new Error('actionNotices snapshot must have numeric seq and string message')
  }
  return { seq, message }
}

function readNumberSnapshot(obs: ObservableShape): number {
  const value = obs.getSnapshot()
  if (typeof value !== 'number') throw new Error('expected numeric observable snapshot')
  return value
}

function readNullableStringSnapshot(obs: ObservableShape): string | null {
  const value = obs.getSnapshot()
  assert.ok(value === null || typeof value === 'string')
  return value
}

function readWorkspaceInjected(entry: StoredEntry | undefined) {
  const raw = readRawSlotInjected(entry)
  const hooks = readObjectProp(raw, 'hooks')
  const promoteSession = readFnProp(raw, 'promoteSession')
  const archiveSession = readFnProp(raw, 'archiveSession')
  const onSelectWorkspacePath = readFnProp(raw, 'onSelectWorkspacePath')
  const onReconcileWorkspacePath = readFnProp(raw, 'onReconcileWorkspacePath')
  const guardLeave = readFnProp(raw, 'guardLeave')
  const rawOpenAll: unknown = Reflect.get(raw, 'onOpenAllArchives')
  const onOpenAllArchives = typeof rawOpenAll === 'function'
    ? () => { Reflect.apply(rawOpenAll, raw, []) }
    : undefined
  const noticeObs = readObservableProp(hooks, 'actionNotices')
  const renameObs = readObservableProp(hooks, 'renameRequests')
  const archiveObs = readObservableProp(hooks, 'archiveRequests')
  const selectedObs = readObservableProp(hooks, 'selectedWorkspacePath')
  return {
    promoteSession: async (id: SessionId) => { await promoteSession(id) },
    archiveSession: async (id: SessionId) => { await archiveSession(id) },
    onSelectWorkspacePath: (path: string | null) => { onSelectWorkspacePath(path) },
    onReconcileWorkspacePath: (path: string | null) => { onReconcileWorkspacePath(path) },
    guardLeave: (): boolean => {
      const res = guardLeave()
      if (typeof res !== 'boolean') throw new Error('guardLeave must return boolean')
      return res
    },
    onOpenAllArchives,
    hooks: {
      actionNotices: {
        getSnapshot: () => readNoticeSnapshot(noticeObs),
        subscribe: (listener: () => void) => noticeObs.subscribe(listener),
      },
      renameRequests: {
        getSnapshot: () => readNumberSnapshot(renameObs),
        subscribe: (listener: () => void) => renameObs.subscribe(listener),
      },
      archiveRequests: {
        getSnapshot: () => readNumberSnapshot(archiveObs),
        subscribe: (listener: () => void) => archiveObs.subscribe(listener),
      },
      selectedWorkspacePath: {
        getSnapshot: () => readNullableStringSnapshot(selectedObs),
        subscribe: (listener: () => void) => selectedObs.subscribe(listener),
      },
    },
  }
}

function readShellInjected(entry: StoredEntry | undefined) {
  const raw = readRawSlotInjected(entry)
  const hooks = readObjectProp(raw, 'hooks')
  const startResearch = readFnProp(raw, 'startResearch')
  const toggleSidebar = readFnProp(raw, 'toggleSidebar')
  const selectPanel = readFnProp(raw, 'selectPanel')
  const setPinned = readFnProp(raw, 'setPinned')
  const shortcutsObs = readObservableProp(hooks, 'shortcuts')
  const entryPinsObs = readObservableProp(hooks, 'entryPins')
  const entryActionsObs = readObservableProp(hooks, 'entryActions')
  return {
    startResearch: () => { startResearch() },
    toggleSidebar: () => { toggleSidebar() },
    selectPanel: (id: MainPanelId) => { selectPanel(id) },
    setPinned: (id: string, pinned: boolean) => { setPinned(id, pinned) },
    hooks: {
      shortcuts: {
        getSnapshot: (): readonly ShortcutCatalogEntry[] => {
          const val = shortcutsObs.getSnapshot()
          if (!Array.isArray(val)) throw new Error('shortcuts snapshot must be an array')
          return val.map((item: unknown): ShortcutCatalogEntry => {
            if (typeof item !== 'object' || item === null) throw new Error('shortcut entry must be object')
            const id: unknown = Reflect.get(item, 'id')
            const label: unknown = Reflect.get(item, 'label')
            const aria: unknown = Reflect.get(item, 'aria')
            const keys: unknown = Reflect.get(item, 'keys')
            const modified: unknown = Reflect.get(item, 'modified')
            const aliases: unknown = Reflect.get(item, 'aliases')
            const conflicts: unknown = Reflect.get(item, 'conflicts')
            const binding: unknown = Reflect.get(item, 'binding')
            if (typeof id !== 'string' || typeof label !== 'string' || typeof aria !== 'string' || typeof modified !== 'boolean') {
              throw new Error('shortcut entry missing required string/boolean fields')
            }
            if (!Array.isArray(keys) || !Array.isArray(aliases) || !Array.isArray(conflicts)) {
              throw new Error('shortcut entry missing required array fields')
            }
            const code: unknown = typeof binding === 'object' && binding !== null ? Reflect.get(binding, 'code') : undefined
            const mods: unknown = typeof binding === 'object' && binding !== null ? Reflect.get(binding, 'modifiers') : undefined
            const parsedBinding = typeof code === 'string' && Array.isArray(mods)
              ? { code, modifiers: mods.filter((m: unknown): m is ShortcutModifierName => m === 'meta' || m === 'control' || m === 'alt' || m === 'shift') }
              : null
            return {
              id: brandString<ShortcutCommandId>(id),
              label,
              aliases: [],
              modified,
              binding: parsedBinding,
              issue: null,
              conflicts: [],
              keys: keys.filter((k: unknown): k is string => typeof k === 'string'),
              aria,
            }
          })
        },
        subscribe: (listener: () => void) => shortcutsObs.subscribe(listener),
      },
      entryPins: {
        getSnapshot: (): readonly string[] => {
          const val = entryPinsObs.getSnapshot()
          if (!Array.isArray(val)) throw new Error('entryPins snapshot must be an array')
          return val.map((item: unknown) => {
            if (typeof item !== 'string') throw new Error('entryPins item must be string')
            return item
          })
        },
        subscribe: (listener: () => void) => entryPinsObs.subscribe(listener),
      },
      entryActions: {
        getSnapshot: (): boolean => {
          const val = entryActionsObs.getSnapshot()
          if (typeof val !== 'boolean') throw new Error('entryActions snapshot must be a boolean')
          return val
        },
        subscribe: (listener: () => void) => entryActionsObs.subscribe(listener),
      },
    },
  }
}

function readLeadingInjected(entry: StoredEntry | undefined) {
  const raw = readRawSlotInjected(entry)
  const startResearch = readFnProp(raw, 'startResearch')
  return {
    startResearch: () => { startResearch() },
  }
}

function wrapTranslator(table: Readonly<Record<string, string>>): PropsLocale<'deepResearchPack'>['t'] {
  const base = makeTranslator({ ...table })
  return (key, params) => {
    if (params === undefined) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === 'string' || typeof v === 'number') narrowed[k] = v
      else if (typeof v === 'boolean' || typeof v === 'bigint') narrowed[k] = String(v)
      else if (v !== undefined && v !== null) {
        const serialized = JSON.stringify(v)
        if (serialized !== undefined) narrowed[k] = serialized
      }
    }
    return base(key, narrowed)
  }
}

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

interface ShellRenderSlotOpts {
  readonly children?: ReactNode | undefined
  readonly fallback?: ReactNode | undefined
  readonly only?: string | undefined
  readonly entryKey?: string | undefined
  readonly hookContext?: unknown
}

type ShellRenderSlotFn = (
  name: string,
  owner: { readonly wide?: boolean | undefined },
  opts?: ShellRenderSlotOpts,
) => ReactNode

interface ShellPropsOverrides extends Omit<Partial<ResearchSidebarShellProps>, 'renderSlot' | 'renderFactorySlot'> {
  readonly renderSlot?: ShellRenderSlotFn | undefined
  readonly renderFactorySlot?: ((name: string, owner: object) => ReactNode) | undefined
}

function makeShellProps(overrides: ShellPropsOverrides = {}): ResearchSidebarShellProps {
  const { renderSlot: customRenderSlot, renderFactorySlot: customRenderFactorySlot, ...restOverrides } = overrides
  const fallbackRenderSlot: ShellRenderSlotFn = customRenderSlot
    ?? ((name, _owner, opts) => opts?.children ?? createElement('span', { 'data-mock-slot': name }))
  const renderSlot: ResearchSidebarShellProps['renderSlot'] = (
    name: string,
    owner: object,
    opts?: ShellRenderSlotOpts,
  ) => {
    const wide = 'wide' in owner && typeof owner.wide === 'boolean' ? owner.wide : undefined
    return fallbackRenderSlot(name, { wide }, opts)
  }
  const renderFactorySlot: NonNullable<ResearchSidebarShellProps['renderFactorySlot']> = (name, owner) =>
    customRenderFactorySlot !== undefined ? customRenderFactorySlot(name, owner) : null
  return {
    ...makeGlobalStandardProps(),
    collapsed: false,
    width: 276,
    drawer: false,
    animating: false,
    startResearch: () => {},
    toggleSidebar: () => {},
    selectPanel: () => {},
    setPinned: () => {},
    usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([]),
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
    useEntryPins: selectorHookOf<readonly string[]>([]),
    useEntryActions: selectorHookOf<boolean>(false),
    renderSlot,
    ...(customRenderFactorySlot !== undefined ? { renderFactorySlot } : {}),
    t: tZh,
    ...restOverrides,
  }
}

function makeHeaderLeadingProps(overrides: Partial<ResearchHeaderLeadingProps> = {}): ResearchHeaderLeadingProps {
  return {
    ...makeGlobalStandardProps(),
    toggleSidebar: () => {},
    startResearch: () => {},
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    t: tZh,
    ...overrides,
  }
}

function makeShortcutEntry(
  id: string,
  code: string,
  modifiers: readonly ShortcutModifierName[],
  keys: readonly string[],
  aria: string,
): ShortcutCatalogEntry {
  return {
    id: brandString<ShortcutCommandId>(id),
    label: id,
    aliases: [],
    modified: false,
    binding: { code, modifiers: [...modifiers] },
    issue: null,
    conflicts: [],
    keys,
    aria,
  }
}

const tZh = wrapTranslator(zh)
const tEn = wrapTranslator(en)

const NOW = Date.now()
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function makeSessionSummary(partial: Partial<SessionSummary> & { readonly id: SessionId }): SessionSummary {
  return {
    displayTitle: partial.title ?? '',
    running: false,
    retainedBy: {},
    blank: false,
    updatedAt: NOW,
    ...partial,
  }
}

function makeSessionsState(
  rows: readonly SessionSummary[],
  projectionsBySession: Readonly<Record<string, SessionProjectionSnapshot>> = {},
): SessionListState {
  const byId: Record<string, SessionSummary> = {}
  for (const row of rows) byId[row.id] = row
  return {
    phase: 'ready',
    ids: rows.map(row => row.id),
    byId,
    projectionsBySession,
  }
}

function makeWorkspaceItem(partial: {
  readonly workspaceId: string
  readonly title: string
  readonly path: string
  readonly sessionIds?: readonly SessionId[]
}): WorkspaceView {
  return {
    workspaceId: brandString<WorkspaceId>(partial.workspaceId),
    title: partial.title,
    path: partial.path,
    sessionIds: partial.sessionIds ?? [],
    createdAt: '',
    updatedAt: '',
  }
}

function makeWorkspacesSnapshot(partial: Partial<WorkspaceSnapshot> & Pick<WorkspaceSnapshot, 'items'>): WorkspaceSnapshot {
  return {
    archivedSessionIds: [],
    pinnedSessionIds: [],
    state: 'idle',
    phase: 'ready',
    error: null,
    ...partial,
  }
}

function makeBrowserProps(overrides: Partial<ResearchSidebarBrowserProps> = {}): ResearchSidebarBrowserProps {
  const sessionsState = makeSessionsState([
    makeSessionSummary({
      id: SessionId('s-hitl'),
      title: '国产算力芯片尽调',
      updatedAt: NOW - 10 * 60 * 1000,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: null, phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: NOW - 10 * 60 * 1000 } },
    }),
    makeSessionSummary({
      id: SessionId('s-run'),
      title: '具身智能灵巧手 BOM',
      running: true,
      updatedAt: NOW - 30 * 60 * 1000,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'hand-bom', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 30 * 60 * 1000 } },
    }),
    makeSessionSummary({
      id: SessionId('s-paused'),
      title: '三天前暂停的调研',
      running: false,
      updatedAt: NOW - 3 * DAY,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'paused-run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 3 * DAY } },
    }),
    makeSessionSummary({
      id: SessionId('s-rep-1'),
      title: '工业自动化行业格局',
      updatedAt: NOW - 2 * 60 * 60 * 1000,
      cwd: '/ws/a',
      retainedBy: { mainView: 1 },
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'ind-auto', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_ind-auto/final/readable-v1.md', updatedAt: NOW - 2 * 60 * 60 * 1000 } },
    }),
    makeSessionSummary({
      id: SessionId('s-rep-nopath'),
      title: '缺路径历史报告',
      updatedAt: NOW - 3 * DAY,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'old-rep', phase: 'delivered', hitlKind: null, deliveredPath: null, updatedAt: NOW - 3 * DAY } },
    }),
    makeSessionSummary({
      id: SessionId('s-other-new'),
      title: '头部显卡选购对比',
      updatedAt: NOW - 1 * DAY,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: null, phase: 'idle', hitlKind: null, deliveredPath: null, updatedAt: NOW - 1 * DAY } },
    }),
    makeSessionSummary({
      id: SessionId('s-other-old'),
      title: '十天前随手问答',
      updatedAt: NOW - 10 * DAY,
      cwd: '/ws/a',
    }),
  ])
  const workspacesState = makeWorkspacesSnapshot({
    items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'research-workspace', path: '/ws/a' })],
  })
  return {
    ...makeGlobalStandardProps(),
    wide: true,
    expandSidebar: () => {},
    useSessions: selectorHookOf(sessionsState),
    useWorkspaces: selectorHookOf(workspacesState),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
    openSession: () => {},
    openSessionFinal: () => {},
    backToChat: () => {},
    pinSession: async () => {},
    unpinSession: async () => {},
    archiveSession: async () => {},
    renameSession: async () => {},
    promoteSession: async () => {},
    chooseWorkspace: async () => {},
    t: tZh,
    ...overrides,
  }
}

test('ResearchSidebarShell：主入口渲染「新研究 / New Research」并触发 startResearch，无「新会话」字样', async () => {
  const rtl = await loadRtl()
  let started = 0
  let toggled = 0
  const selectedPanels: MainPanelId[] = []
  const baseProps = makeShellProps({
    collapsed: false,
    width: 276,
    startResearch: () => { started += 1 },
    toggleSidebar: () => { toggled += 1 },
    selectPanel: (id) => { selectedPanels.push(id) },
    setPinned: () => {},
    usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
      { id: brandString<MainPanelId>('deep-research-hub'), order: 15, label: '方法与归档' },
    ]),
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
    useEntryPins: selectorHookOf<readonly string[]>([]),
    useEntryActions: selectorHookOf<boolean>(false),
    renderSlot: (name, _owner, opts) => opts?.children ?? createElement('span', { 'data-mock-slot': name }),
    t: tZh,
  })
  try {
    const rZh = rtl.render(createElement(ResearchSidebarShell, baseProps))
    const newBtn = rZh.container.querySelector('[data-testid="research-sidebar-new"]')
    assert.ok(newBtn, '应渲染新研究主钮')
    assert.match(newBtn.textContent ?? '', /新研究/)
    assert.doesNotMatch(rZh.container.textContent ?? '', /新会话/, '不得残留通用底座「新会话」文案')
    rtl.fireEvent.click(newBtn)
    assert.equal(started, 1)

    const panelBtn = rZh.container.querySelector('button[aria-label="方法与归档"]')
    assert.ok(panelBtn, '应渲染注册到 sidebar.panellist 的导航项')
    rtl.fireEvent.click(panelBtn)
    assert.deepEqual(selectedPanels, ['deep-research-hub'])

    const collapseBtn = rZh.container.querySelector('button[aria-label="收起侧栏"]')
    assert.ok(collapseBtn !== null)
    rtl.fireEvent.click(collapseBtn)
    assert.equal(toggled, 1)
    rZh.unmount()

    const rEn = rtl.render(createElement(ResearchSidebarShell, { ...baseProps, t: tEn }))
    assert.match(rEn.container.querySelector('[data-testid="research-sidebar-new"]')?.textContent ?? '', /New Research/)
    rEn.unmount()
  } finally {
    rtl.cleanup()
  }
})

test('ResearchSidebarBrowser：三段隔离、去黑话、点击报告直达简报、零弹窗深挖与 7 天旧对话整理', async () => {
  const rtl = await loadRtl()
  const openedChats: SessionId[] = []
  const openedFinals: Array<[SessionId, string]> = []
  const promoted: SessionId[] = []
  const archived: SessionId[] = []

  try {
    const { container } = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      openSession: (id) => { openedChats.push(id) },
      openSessionFinal: (id, path) => { openedFinals.push([id, path]) },
      promoteSession: async (id) => { promoted.push(id) },
      archiveSession: async (id) => { archived.push(id) },
    })))

    // 单工作区不显示 research-workspace 文件夹噪音
    assert.doesNotMatch(container.textContent ?? '', /research-workspace/, '单工作区不应暴露英文目录名')
    assert.doesNotMatch(container.textContent ?? '', /HITL1|W2|drt_/, '表层不得暴露 HITL1 / W2 / drt_ 黑话')

    // 第一区：进行中（待确认置顶在调研中之前）
    const activeSec = container.querySelector('[data-sidebar-section="active"]')
    assert.ok(activeSec, '存在活跃课题时应渲染进行中分区')
    const activeRows = [...activeSec.querySelectorAll('[data-row-key^="session:"]')]
    assert.deepEqual(activeRows.map(el => el.getAttribute('data-row-key')), ['session:s-hitl', 'session:s-run', 'session:s-paused'])
    const [row0, row1, row2] = activeRows
    assert.ok(row0 !== undefined && row1 !== undefined && row2 !== undefined)
    assert.match(row0.textContent ?? '', /方案待确认/)
    assert.match(row1.textContent ?? '', /正在收集与核验资料/)
    assert.match(row2.textContent ?? '', /未完成 · 点此继续/, '未在运行的历史未交付会话不得谎称正在收集资料')

    // 第二区：研究报告（点有路径报告直达 openSessionFinal，缺路径安全回退 openSession）
    const repSec = container.querySelector('[data-sidebar-section="delivered"]')
    assert.ok(repSec)
    const rep1Row = repSec.querySelector('[data-row-key="session:s-rep-1"]')
    assert.ok(rep1Row !== null)
    rtl.fireEvent.click(rep1Row)
    assert.deepEqual(openedFinals, [['s-rep-1', 'drt_ind-auto/final/readable-v1.md']])
    const repNoPathRow = repSec.querySelector('[data-row-key="session:s-rep-nopath"]')
    assert.ok(repNoPathRow !== null)
    rtl.fireEvent.click(repNoPathRow)
    assert.deepEqual(openedChats, ['s-rep-nopath'])

    // 第三区：其他对话默认折叠
    const toggleBtn = container.querySelector('[data-row-key="overflow:other-chats"]')
    assert.ok(toggleBtn)
    assert.equal(toggleBtn.getAttribute('aria-expanded'), 'false', '其他对话默认应折叠收纳')
    assert.equal(container.querySelector('[data-row-key="session:s-other-new"]'), null)

    // 展开后可零弹窗一键深挖 & 一键整理 7 天前旧对话（不碰正式研究）
    rtl.fireEvent.click(toggleBtn)
    assert.equal(toggleBtn.getAttribute('aria-expanded'), 'true')
    const promoteBtn = container.querySelector('[data-testid="research-sidebar-promote-s-other-new"]')
    assert.ok(promoteBtn, '其他对话行应提供一键深挖按钮')
    rtl.fireEvent.click(promoteBtn)
    await rtl.act(async () => {})
    assert.deepEqual(promoted, ['s-other-new'], '零弹窗一键深挖应直接调用 promoteSession')

    const sweepBtn = container.querySelector('[data-testid="research-sidebar-sweep-other"]')
    assert.ok(sweepBtn, '存在超过 7 天的其他对话时应显示整理旧对话按钮')
    rtl.fireEvent.click(sweepBtn)
    const sweepConfirmBtn = document.querySelector('[data-testid="research-sidebar-sweep-confirm"]')
    assert.ok(sweepConfirmBtn, '整理旧对话必须先弹确认弹窗')
    rtl.fireEvent.click(sweepConfirmBtn)
    await rtl.act(async () => {})
    assert.deepEqual(archived, ['s-other-old'], '整理旧对话只归档 7 天前的其他对话，绝不触碰正式研究')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-520——直接触发 batchArchive 无弹窗、部分失败抛 uncaught 或 sweepBtn 缺少 sweeping 禁点。
// 红配方：去掉 SidebarSweepConfirmModal 或 partial error notice → 本例红。
test('ResearchSidebarBrowser：行级「…」菜单 aria-expanded、重命名弹窗往返、整理确认与部分归档失败隔离及快捷键唤起搜索（BUG-520）', async () => {
  const rtl = await loadRtl()
  const renamed: Array<[SessionId, string]> = []
  const archived: SessionId[] = []
  let searchTick = 0
  let expandCalls = 0
  const base = makeBrowserProps()
  const baseSessions = base.useSessions(s => s)
  const baseRep1 = baseSessions.byId[SessionId('s-rep-1')]
  assert.ok(baseRep1 !== undefined)
  const multiOldSessions = makeSessionsState([
    baseRep1,
    makeSessionSummary({ id: SessionId('s-old-fail'), title: '十天前会报错的闲聊', updatedAt: NOW - 10 * DAY, cwd: '/ws/a' }),
    makeSessionSummary({ id: SessionId('s-old-ok'), title: '十天前可归档的闲聊', updatedAt: NOW - 11 * DAY, cwd: '/ws/a' }),
    makeSessionSummary({ id: SessionId('method-coach-hidden'), title: '方法编辑', updatedAt: NOW - 1 * DAY, cwd: '/ws/a', projectionValues: { agentPreset: 'method-editor' } }),
  ])

  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: selectorHookOf(multiOldSessions),
      useSearchRequests: selectorHookOf(searchTick),
      expandSidebar: () => { expandCalls += 1 },
      renameSession: async (id, title) => { renamed.push([id, title]) },
      archiveSession: async (id) => {
        if (id === 's-old-fail') throw new Error('session-locked')
        archived.push(id)
      },
    })))

    // 1. 行级「…」菜单保持 aria-expanded=true 且点击「重命名」弹出原生 Modal 并提交 renameSession
    const moreBtn = view.container.querySelector('[data-row-key="session:s-rep-1"] button[aria-label="更多操作"]')
    assert.ok(moreBtn)
    assert.equal(moreBtn.getAttribute('aria-expanded'), 'false')
    rtl.fireEvent.click(moreBtn)
    assert.equal(moreBtn.getAttribute('aria-expanded'), 'true', '菜单展开时触发钮必须标明 aria-expanded=true 以锁住 rowActions 不塌缩')
    const renameItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(el => el.textContent?.includes('重命名'))
    assert.ok(renameItem, '菜单中应出现「重命名」项')
    rtl.fireEvent.click(renameItem)
    const dialog = document.querySelector('[role="dialog"]')
    assert.ok(dialog, '点击「重命名」后必须弹出原生 Modal 对话框')
    const input = dialog.querySelector('input')
    assert.ok(input)
    rtl.fireEvent.change(input, { target: { value: '工业自动化 2026 终版简报' } })
    const confirmBtn = [...dialog.querySelectorAll('button')].find(b => b.textContent?.includes('保存'))
    assert.ok(confirmBtn)
    rtl.fireEvent.click(confirmBtn)
    await rtl.act(async () => {})
    assert.deepEqual(renamed, [['s-rep-1', '工业自动化 2026 终版简报']])
    assert.equal(document.querySelector('[role="dialog"]'), null, '保存成功后弹窗应关闭')

    // 2. 内部 method-coach 会话不得漏进「其他对话」，且批量归档需弹出确认并隔离单条失败
    const otherToggle = view.container.querySelector('[data-row-key="overflow:other-chats"]')
    assert.ok(otherToggle !== null)
    rtl.fireEvent.click(otherToggle)
    assert.equal(view.container.querySelector('[data-row-key="session:method-coach-hidden"]'), null, '内部 method-coach 不得漏进其他对话')
    const sweepBtn = view.container.querySelector('[data-testid="research-sidebar-sweep-other"]')
    assert.ok(sweepBtn !== null)
    rtl.fireEvent.click(sweepBtn)
    const sweepDialog = document.querySelector('[role="dialog"]')
    assert.ok(sweepDialog, 'BUG-520：整理旧对话必须先弹确认弹窗预告数量')
    assert.match(sweepDialog.textContent ?? '', /2/, '确认弹窗须展示待归档数量')
    const sweepConfirmBtn = sweepDialog.querySelector('[data-testid="research-sidebar-sweep-confirm"]')
    assert.ok(sweepConfirmBtn)
    rtl.fireEvent.click(sweepConfirmBtn)
    await rtl.act(async () => {})
    assert.deepEqual(archived, ['s-old-ok'], '第一条归档失败后仍须继续归档其余旧对话')
    assert.match(view.container.querySelector('[role="alert"]')?.textContent ?? '', /session-locked/, '失败原因须诚实呈现到提示条')

    // 3. 搜索快捷键递增 searchRequest 时展开并打开搜索框，按 Escape 清空并收起
    searchTick = 1
    view.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
      wide: false,
      useSessions: selectorHookOf(multiOldSessions),
      useSearchRequests: selectorHookOf(searchTick),
      expandSidebar: () => { expandCalls += 1 },
    })))
    assert.equal(expandCalls, 1, '折叠态触发搜索快捷键应请求展开侧栏')
    view.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
      wide: true,
      useSessions: selectorHookOf(multiOldSessions),
      useSearchRequests: selectorHookOf(searchTick),
      expandSidebar: () => { expandCalls += 1 },
    })))
    const searchInput = view.container.querySelector('[data-testid="research-sidebar-search-input"]')
    assert.ok(searchInput, '触发搜索快捷键后应渲染搜索框')
    rtl.fireEvent.keyDown(searchInput, { key: 'Escape' })
    assert.equal(view.container.querySelector('[data-testid="research-sidebar-search-input"]'), null, '按 Escape 应清空并关闭搜索框')
  } finally {
    rtl.cleanup()
  }
})

test('matchesNormalizedBinding：精确匹配物理键与修饰键组合', () => {
  const webMacSearch = { code: 'KeyK', modifiers: ['alt', 'meta'] }
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: true, shift: false, meta: true }, webMacSearch), true)
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: false, shift: false, meta: true }, webMacSearch), false)
  assert.equal(matchesNormalizedBinding({ code: 'KeyJ', control: false, alt: true, shift: false, meta: true }, webMacSearch), false)
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: true, shift: true, meta: true }, webMacSearch), false)
})

test('registerResearchSidebar 真实 SlotRegistry 装配：sidebar+shell.leading 声明 8 子槽且与 ui-workspace 并存零冲突', async () => {
  const bench = await createDshClientBench()
  try {
    const { ctx, slots } = bench

    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => {},
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      t: tZh,
    })

    // 模拟上游 ui-workspace 以默认 priority 0 注册 sidebar.workspaces 并声明其 5 个子槽
    const dUpstreamWs = slots.register({
      name: RESEARCH_SIDEBAR_WORKSPACES_SLOT,
      children: {
        'sidebar.workspaces.directoryFlow': { kind: 'single', scope: 'root' },
        'sidebar.workspaces.session.menu.item': {
          kind: 'list',
          scope: 'root',
          inject: {
            hooks: {
              menuOpenState: (_standard: unknown, state: MenuOpenState): UseMenuOpenState => () => state,
              shortcuts: makeObservable<readonly ShortcutCatalogEntry[]>([]),
            },
          },
        },
        'sidebar.workspaces.session.row.action': { kind: 'list', scope: 'root' },
        'sidebar.session.row.leading': { kind: 'list', scope: 'root' },
        'sidebar.session.row.hover': { kind: 'list', scope: 'root' },
      },
    }, (_props: { readonly renderSlot?: unknown }) => 'upstream')

    assert.equal(slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT).length, 1, 'sidebar 薄壳必须挂载')
    assert.equal(slots.entriesOfSlot(RESEARCH_SHELL_LEADING_SLOT).length, 1, 'shell.leading 折叠顶栏必须挂载')
    const entries = slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)
    assert.equal(entries.length, 1, 'single 槽仅返回唯一胜出 occupant')
    const firstEntry = entries[0]
    assert.ok(firstEntry !== undefined)
    assert.equal(firstEntry.options.priority, -1, '本包参谋台必须以 priority -1 胜出')

    dUpstreamWs()
  } finally {
    await bench.dispose()
  }
})

// 负例留证 2026-12-04：BUG-515——裸调 uiWorkspace.archiveSession 无确认/无撤销/无恢复且归档当前会话陷死空屏；
// 红配方：去掉 archiveConfirm / archiveToast / onArchivedCurrent 与 archived 恢复抽屉。
test('BUG-515：归档成功带撤销 Toast 与已归档恢复抽屉；在途会话弹停止确认；归档当前会话触发安全落点', async () => {
  const rtl = await loadRtl()
  const archivedCalls: Array<[SessionId, { readonly stopActivity?: boolean } | undefined]> = []
  const unarchivedCalls: SessionId[] = []
  let landedCwd: string | undefined | null = null
  type ArchiveErrorStub = Error & {
    readonly name: string
    readonly rpcError: { readonly code: string; readonly details: { readonly activity: ReadonlyArray<{ readonly kind: string }> } }
  }
  let archiveErrOnce: ArchiveErrorStub | null = Object.assign(new Error('session active'), {
    name: 'WorkspaceArchiveError',
    rpcError: { code: 'workspace/session-active', details: { activity: [{ kind: 'turn' }] } },
  })
  const sessionsState = makeSessionsState([
    makeSessionSummary({
      id: SessionId('s-run'),
      title: '在途研究',
      running: true,
      updatedAt: NOW,
      cwd: '/ws/a',
      retainedBy: { mainView: 1 },
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'run-1', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW } },
    }),
    makeSessionSummary({
      id: SessionId('s-rep-1'),
      title: '已归档历史简报',
      updatedAt: NOW - HOUR,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'rep-1', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_rep-1/final.md', updatedAt: NOW - HOUR } },
    }),
  ])
  const workspacesState = makeWorkspacesSnapshot({
    items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'ws-a', path: '/ws/a', sessionIds: [SessionId('s-run'), SessionId('s-rep-1')] })],
    archivedSessionIds: [SessionId('s-rep-1')],
    pinnedSessionIds: [],
  })

  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: selectorHookOf(sessionsState),
      useWorkspaces: selectorHookOf(workspacesState),
      archiveSession: async (id, opts) => {
        archivedCalls.push([id, opts])
        if (archiveErrOnce !== null && opts?.stopActivity !== true) {
          const err = archiveErrOnce
          archiveErrOnce = null
          throw err
        }
      },
      unarchiveSession: async (id) => { unarchivedCalls.push(id) },
      onArchivedCurrent: (cwd) => { landedCwd = cwd },
    })))

    // 1. 已归档抽屉可见并支持还原
    const archToggle = view.container.querySelector('[data-row-key="overflow:archived-chats"]')
    assert.ok(archToggle, '存在已归档会话时应提供可展开的已归档恢复入口')
    rtl.fireEvent.click(archToggle)
    const restoreBtn = view.container.querySelector('[data-testid="research-sidebar-restore-s-rep-1"]')
    assert.ok(restoreBtn)
    rtl.fireEvent.click(restoreBtn)
    await rtl.act(async () => {})
    assert.deepEqual(unarchivedCalls, ['s-rep-1'])

    // 2. 归档在途当前会话：先弹停止确认，确认后传 stopActivity: true、触发 Toast 撤销与安全落点
    const moreBtn = view.container.querySelector('[data-row-key="session:s-run"] button[aria-label="更多操作"]')
    assert.ok(moreBtn !== null)
    rtl.fireEvent.click(moreBtn)
    const archItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(el => el.textContent?.includes('归档'))
    assert.ok(archItem !== undefined)
    rtl.fireEvent.click(archItem)
    await rtl.act(async () => {})
    const confirmModal = document.querySelector('[role="dialog"]')
    assert.ok(confirmModal, '在途会话归档拒绝时必须弹出停止并归档确认弹窗')
    const stopConfirmBtn = confirmModal.querySelector('[data-testid="research-sidebar-archive-confirm"]')
    assert.ok(stopConfirmBtn)
    rtl.fireEvent.click(stopConfirmBtn)
    await rtl.act(async () => {})
    assert.deepEqual(archivedCalls.at(-1), ['s-run', { stopActivity: true }])
    assert.equal(landedCwd, '/ws/a', '归档当前打开会话后须触发工作区空白新研究落点回调')
    const undoBtn = [...document.querySelectorAll('button')].find(b => b.textContent === zh.sidebarArchiveToastUndo)
    assert.ok(undoBtn, '归档成功后必须呈现可点击「撤销」Toast')
    rtl.fireEvent.click(undoBtn)
    await rtl.act(async () => {})
    assert.deepEqual(unarchivedCalls.at(-1), 's-run')

    // 3. 收起态（!wide）经快捷键请求重命名仍能渲染 Portal 弹窗
    let renameReq = 0
    const collapsed = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      wide: false,
      useSessions: selectorHookOf(sessionsState),
      useWorkspaces: selectorHookOf(workspacesState),
      useRenameRequests: selectorHookOf(renameReq),
    })))
    renameReq = 1
    collapsed.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
      wide: false,
      useSessions: selectorHookOf(sessionsState),
      useWorkspaces: selectorHookOf(workspacesState),
      useRenameRequests: selectorHookOf(renameReq),
    })))
    await rtl.act(async () => {})
    assert.ok(document.querySelector('[role="dialog"]'), '侧栏收起态 (!wide) 经快捷键唤醒重命名时仍须渲染弹窗')

    assert.equal(isActiveSessionRefusal(Object.assign(new Error('active'), { name: 'WorkspaceArchiveError', rpcError: { code: 'workspace/session-active' } })), true)
    assert.equal(isActiveSessionRefusal(Object.assign(new Error('other'), { name: 'WorkspaceArchiveError', rpcError: { code: 'workspace/not-found' } })), false)
    assert.equal(isActiveSessionRefusal(new Error('plain')), false)
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-517 / BUG-518 / BUG-519 / BUG-521 / BUG-525 / BUG-526 / BUG-528 / BUG-531——
// 红配方：去掉 target===currentTarget 守卫、edge-triggered 展开、IME/内显报错、全形态 pinGlyph、
// 回焦/关闭钮、promotingId 锁、总命中过滤或工作区存在性收敛。
test('BUG-517 / BUG-518 / BUG-519 / BUG-521 / BUG-525 / BUG-526 / BUG-528 / BUG-531：键盘隔离、折叠抽屉、IME/报错、图钉、搜索空态、深挖失败与幽灵工作区收敛', async () => {
  const rtl = await loadRtl()
  const openedChats: SessionId[] = []
  const promoted: SessionId[] = []
  let resolvePromote: (() => void) | null = null
  const base = makeBrowserProps()
  const multiWs: WorkspaceView[] = [
    makeWorkspaceItem({ workspaceId: 'ws-a', title: 'SpaceA', path: '/ws/a' }),
    makeWorkspaceItem({ workspaceId: 'ws-b', title: 'SpaceB', path: '/ws/b' }),
  ]
  const baseSessions = base.useSessions(s => s)
  const baseHitl = baseSessions.byId[SessionId('s-hitl')]
  const baseRep1 = baseSessions.byId[SessionId('s-rep-1')]
  const baseOtherNew = baseSessions.byId[SessionId('s-other-new')]
  assert.ok(baseHitl !== undefined && baseRep1 !== undefined && baseOtherNew !== undefined)
  const pinnedWorkspaces = makeWorkspacesSnapshot({
    items: multiWs,
    archivedSessionIds: [],
    pinnedSessionIds: [SessionId('s-run'), SessionId('s-other-new')],
  })

  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: selectorHookOf<SessionListState>({
        ...baseSessions,
        byId: {
          ...baseSessions.byId,
          [SessionId('s-hitl')]: { ...baseHitl, retainedBy: {} },
          [SessionId('s-rep-1')]: { ...baseRep1, retainedBy: {} },
          [SessionId('s-other-new')]: { ...baseOtherNew, retainedBy: { mainView: 1 } },
        },
      }),
      useWorkspaces: selectorHookOf(pinnedWorkspaces),
      openSession: (id) => { openedChats.push(id) },
      renameSession: async () => { throw new Error('rename-rpc-denied') },
      promoteSession: async (id) => {
        promoted.push(id)
        if (resolvePromote !== null) await new Promise<void>((r) => { resolvePromote = r })
        throw new Error('session not ready')
      },
    })))

    // BUG-518：选中「其他对话」内部会话时自动展开，但用户点击标题按钮仍可手动折叠
    const otherToggle = view.container.querySelector('[data-row-key="overflow:other-chats"]')
    assert.ok(otherToggle !== null)
    assert.equal(otherToggle.getAttribute('aria-expanded'), 'true', '进入其他对话应自动展开')
    assert.equal(view.container.querySelector('[data-row-key="session:s-other-new"]')?.getAttribute('aria-selected'), 'true', '当前选中行必须标 aria-selected=true 对齐原生 web-ui-nav 定位契约')
    assert.equal(view.container.querySelector('[data-row-key="session:s-run"]')?.getAttribute('aria-selected'), 'false')
    rtl.fireEvent.click(otherToggle)
    assert.equal(otherToggle.getAttribute('aria-expanded'), 'false', 'BUG-518：手动点击后必须能折叠收起')
    rtl.fireEvent.click(otherToggle)
    assert.equal(otherToggle.getAttribute('aria-expanded'), 'true')

    // BUG-521：「进行中」与「其他对话」置顶行也必须显示图钉图标
    assert.ok(view.container.querySelector('[data-row-key="session:s-run"] [data-testid="research-sidebar-pin-glyph"]'), '进行中置顶行须显示图钉')
    assert.ok(view.container.querySelector('[data-row-key="session:s-other-new"] [data-testid="research-sidebar-pin-glyph"]'), '其他对话置顶行须显示图钉')

    // BUG-517：子按钮（… / 深挖）与菜单项按 Enter/Space 绝不触发父行 openChat
    const activeMore = view.container.querySelector('[data-row-key="session:s-hitl"] button[aria-label="更多操作"]')
    assert.ok(activeMore !== null)
    rtl.fireEvent.keyDown(activeMore, { key: 'Enter' })
    assert.deepEqual(openedChats, [], 'BUG-517：在 … 按钮按 Enter 不得触发父行打开会话')

    // BUG-519：重命名 IME isComposing Enter 不误提交；提交失败时错误显现在 Modal 内部
    rtl.fireEvent.click(activeMore)
    const renameMenuItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(el => el.textContent?.includes('重命名'))
    assert.ok(renameMenuItem !== undefined)
    rtl.fireEvent.click(renameMenuItem)
    const dialog = document.querySelector('[role="dialog"]')
    assert.ok(dialog !== null)
    const renameInput = dialog.querySelector('input')
    assert.ok(renameInput !== null)
    rtl.fireEvent.change(renameInput, { target: { value: '中文草稿' } })
    rtl.fireEvent.keyDown(renameInput, { key: 'Enter', isComposing: true })
    assert.ok(document.querySelector('[role="dialog"]'), 'BUG-519：IME 组合态按 Enter 不得提交关闭弹窗')
    rtl.fireEvent.keyDown(renameInput, { key: 'Enter', isComposing: false, keyCode: 13 })
    await rtl.act(async () => {})
    assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /rename-rpc-denied/, 'BUG-519：失败报错必须在弹窗内可见')
    const cancelBtn = document.querySelector('[role="dialog"] button')
    assert.ok(cancelBtn !== null)
    rtl.fireEvent.click(cancelBtn) // cancel/close

    // BUG-526：「深挖」发送失败显性报错，且在途防重入
    resolvePromote = () => {}
    const promoteBtn = view.container.querySelector('[data-testid="research-sidebar-promote-s-other-new"]')
    assert.ok(promoteBtn !== null)
    rtl.fireEvent.click(promoteBtn)
    rtl.fireEvent.click(promoteBtn)
    assert.equal(promoted.length, 1, 'BUG-526：在途期间重复点击不得重入调用 promoteSession')
    resolvePromote()
    await rtl.act(async () => {})
    const noticeAlert = view.container.querySelector('[role="alert"]')
    assert.match(noticeAlert?.textContent ?? '', /session not ready/, 'BUG-526：深挖失败必须显性报错')

    // BUG-525：noticeBar 可手动关闭，且搜索清空回焦
    const dismissNotice = view.container.querySelector('[data-testid="research-sidebar-notice-dismiss"]')
    assert.ok(dismissNotice, 'BUG-525：报错条必须有可点击关闭按钮')
    rtl.fireEvent.click(dismissNotice)
    assert.equal(view.container.querySelector('[role="alert"]'), null)

    // BUG-528：搜索命中进行中但研究报告 0 条时，不得出现「没有匹配的研究或对话」；全零命中才统一显示一次
    const searchToggleBtn = view.container.querySelector('[data-testid="research-sidebar-search-toggle"]')
    assert.ok(searchToggleBtn !== null)
    rtl.fireEvent.click(searchToggleBtn)
    const searchInput = view.container.querySelector('[data-testid="research-sidebar-search-input"]')
    assert.ok(searchInput !== null)
    rtl.fireEvent.change(searchInput, { target: { value: '具身智能' } })
    assert.doesNotMatch(view.container.textContent ?? '', new RegExp(zh.sidebarNoMatches), 'BUG-528：有分区命中时不得显示全局无匹配文案')
    rtl.fireEvent.change(searchInput, { target: { value: '不存在的关键词xyz' } })
    assert.ok(view.container.querySelector('[data-testid="research-sidebar-no-matches"]'), '全区无命中时应展示统一无匹配空态')
    const clearBtn = view.container.querySelector(`button[aria-label="${zh.sidebarSearchClear}"]`)
    assert.ok(clearBtn !== null)
    rtl.fireEvent.click(clearBtn)
    assert.equal(document.activeElement, searchInput, 'BUG-525：清空搜索后焦点必须回到搜索输入框')
    rtl.fireEvent.keyDown(searchInput, { key: 'Escape' })

    // BUG-531：多工作区选定 SpaceB 后删除 SpaceB，筛选自动回落「全部空间」不露原始路径
    const wsPicker = view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')
    assert.ok(wsPicker !== null)
    rtl.fireEvent.click(wsPicker)
    const wsBItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(el => el.textContent?.includes('SpaceB'))
    assert.ok(wsBItem !== undefined)
    rtl.fireEvent.click(wsBItem)
    assert.match(view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')?.textContent ?? '', /SpaceB/)
    view.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: selectorHookOf(baseSessions),
      useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
        items: [
          makeWorkspaceItem({ workspaceId: 'ws-a', title: 'SpaceA', path: '/ws/a' }),
          makeWorkspaceItem({ workspaceId: 'ws-c', title: 'SpaceC', path: '/ws/c' }),
        ],
      })),
    })))
    assert.match(view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')?.textContent ?? '', new RegExp(zh.sidebarWorkspaceAll), 'BUG-531：删除当前筛选工作区后必须回落全部空间')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-525 / BUG-529 / BUG-530——
// 红配方：品牌按钮复用 newResearchLabel、ResearchSidebarShell 省略 PanelMoreMenu 或 wiring 同步抓拍 shortcuts 且不拦 workspace.add。
test('BUG-525 & BUG-529 & BUG-530：唯一品牌 aria-label、sidebar.panellist.actions 渲染与响应式 shortcuts/workspace.add 接管', async () => {
  const rtl = await loadRtl()
  const bench = await createDshClientBench()
  try {
    const { ctx, slots } = bench
    let chosenWs = 0

    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {
        chosenWs += 1
        if (chosenWs === 2) throw new Error('picker-failed')
      },
      t: tZh,
    })

    // BUG-530：晚挂载提供 shortcuts 服务并动态更新 catalog，随后触发 workspace.add
    const shortcutsBench = bench.provideShortcuts([
      makeShortcutEntry('workspace.add', 'KeyO', ['alt', 'meta'], ['⌥', '⌘', 'O'], 'Alt+Meta+O'),
    ])
    await Promise.resolve()
    assert.equal(shortcutsBench.hasListeners(), true, '晚挂载 shortcuts 后应自动桥接 observeFixedInput')
    assert.equal(shortcutsBench.fireKey('KeyO', ['alt', 'meta']), true, 'BUG-530：workspace.add 快捷键必须被消费')
    assert.equal(chosenWs, 1, 'BUG-530：workspace.add 快捷键必须触发 chooseWorkspace')
    shortcutsBench.fireKey('KeyO', ['alt', 'meta'])
    await Promise.resolve()
    const wsInjected = readWorkspaceInjected(slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0])
    assert.equal(wsInjected.hooks.actionNotices.getSnapshot()?.message, 'picker-failed', 'BUG-530：workspace.add 异步失败必须传入 actionNotices 状态')

    // BUG-529 & BUG-525：注入 sidebar.panellist.actions 测试项后验证 ResearchSidebarShell 渲染入口且品牌/新研究 aria-label 唯一
    const shellEntry = slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0]
    const shellInjected = readShellInjected(shellEntry)
    assert.equal(shellInjected.hooks.shortcuts.getSnapshot().length, 1, 'BUG-530：晚挂载 shortcuts 后注入的 Observable 必须立即同步到最新 catalog')

    const dMoreAction = slots.register({
      name: 'sidebar.panellist.actions',
      id: 'ext-action',
    }, () => createElement('div', { 'data-testid': 'injected-panel-action' }, '自定义扩展'))
    await Promise.resolve()

    const shellRender = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 276,
      startResearch: shellInjected.startResearch,
      toggleSidebar: shellInjected.toggleSidebar,
      selectPanel: shellInjected.selectPanel,
      setPinned: shellInjected.setPinned,
      usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
        { id: brandString<MainPanelId>('deep-research-hub'), order: 15, label: '方法与档案' },
      ]),
      useShortcuts: sel => sel(shellInjected.hooks.shortcuts.getSnapshot()),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
      useEntryPins: sel => sel(shellInjected.hooks.entryPins.getSnapshot()),
      useEntryActions: sel => sel(shellInjected.hooks.entryActions.getSnapshot()),
      renderSlot: (name, _owner, opts) => name === 'sidebar.panellist.actions'
        ? createElement('div', { 'data-testid': 'injected-panel-action' }, '自定义扩展')
        : (opts?.children ?? createElement('span', { 'data-mock-slot': name })),
      t: tZh,
    })))
    assert.equal(shellRender.container.querySelectorAll('button[aria-label="新研究"]').length, 1, 'BUG-525：button[aria-label="新研究"] 只能命中主按钮')
    const moreNavBtn = shellRender.container.querySelector(`button[aria-label="${zh.sidebarMorePanels}"]`)
    assert.ok(moreNavBtn, 'BUG-529：sidebar.panellist.actions 非空时必须渲染「更多」触发入口')
    rtl.fireEvent.click(moreNavBtn)
    assert.ok(document.querySelector('[data-testid="injected-panel-action"]'), 'BUG-529：打开更多菜单后必须渲染注册项')

    dMoreAction()
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})

// 负例留证 2026-12-04：BUG-526 / BUG-531——红配方：promoteSession 丢弃 { ok: false } 或 ResearchSidebarBrowser 去掉 60s 相对时间刷新定时器。
test('BUG-526 & BUG-531：registerResearchSidebar promoteSession 返回 { ok: false } 必抛错，且相对时间随 60s 定时器刷新', async () => {
  const rtl = await loadRtl()
  const bench = await createDshClientBench()
  const origSetInterval = globalThis.setInterval
  const origClearInterval = globalThis.clearInterval
  const origDateNow = Date.now
  try {
    const { ctx, slots } = bench
    const order: string[] = []
    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: (id) => { order.push(`open:${id}`) },
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      ensureSessionReady: async (id) => { order.push(`ready:${id}`) },
      sendInstruction: async (id) => {
        order.push(`send:${id}`)
        return { ok: false, detail: 'remote rejected prompt' }
      },
      chooseWorkspace: async () => {},
      t: tZh,
    })

    const browserInjected = readWorkspaceInjected(
      slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0],
    )
    await assert.rejects(
      () => browserInjected.promoteSession(SessionId('s-cold')),
      /remote rejected prompt/,
      'BUG-526：sendInstruction 返回 { ok: false } 必须转为 reject，严禁静默吞错',
    )
    assert.deepEqual(order, ['open:s-cold', 'ready:s-cold', 'send:s-cold'], 'BUG-526：冷会话必须先 open + ensureSessionReady 再发指令')

    // BUG-531：相对时间 60s 定时器刷新且卸载时清理定时器
    class FakeIntervalToken {
      constructor(readonly fn: () => void, readonly ms: number) {}
    }
    let fakeNow = NOW
    const intervals: FakeIntervalToken[] = []
    const cleared: FakeIntervalToken[] = []
    Date.now = () => fakeNow
    const fakeSetInterval = (fn: (() => void) | string, ms?: number, ...args: unknown[]): FakeIntervalToken | number => {
      if (ms !== 60_000 || typeof fn !== 'function') return origSetInterval(fn, ms, ...args)
      const token = new FakeIntervalToken(fn, ms)
      intervals.push(token)
      return token
    }
    const fakeClearInterval = (token?: FakeIntervalToken | Parameters<typeof origClearInterval>[0]): void => {
      if (token instanceof FakeIntervalToken && intervals.includes(token)) {
        cleared.push(token)
        return
      }
      if (!(token instanceof FakeIntervalToken)) origClearInterval(token)
    }
    Object.defineProperty(globalThis, 'setInterval', { configurable: true, writable: true, value: fakeSetInterval })
    Object.defineProperty(globalThis, 'clearInterval', { configurable: true, writable: true, value: fakeClearInterval })

    const sessionsJustNow = makeSessionsState([
      makeSessionSummary({
        id: SessionId('s-just'),
        title: '刚刚完成的报告',
        updatedAt: NOW - 10_000,
        cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'just', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_just/final.md', updatedAt: NOW - 10_000 } },
      }),
    ])
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: selectorHookOf(sessionsJustNow),
    })))
    assert.equal(intervals.length, 1, 'BUG-531：wide 态必须注册 60s 刷新定时器')
    const firstInterval = intervals[0]
    assert.ok(firstInterval !== undefined)
    assert.equal(firstInterval.ms, 60_000)
    assert.match(view.container.querySelector('[data-row-key="session:s-just"]')?.textContent ?? '', /刚刚/)
    fakeNow = NOW + 65_000
    await rtl.act(async () => { firstInterval.fn() })
    assert.match(view.container.querySelector('[data-row-key="session:s-just"]')?.textContent ?? '', /1分钟/, 'BUG-531：静置超过 1 分钟后相对时间应自动刷新')
    view.unmount()
    assert.ok(cleared.includes(firstInterval), 'BUG-531：卸载后必须清理定时器')
  } finally {
    Date.now = origDateNow
    globalThis.setInterval = origSetInterval
    globalThis.clearInterval = origClearInterval
    rtl.cleanup()
    await bench.dispose()
  }
})

// 负例留证 2026-12-04：BUG-532——observeFixedInput 未拦截 Hub 激活时的 session.new/session.fork 快捷键；红配方：去掉 session.new/session.fork 拦截 → BUG-532 用例红。
// 负例留证 2026-12-04：BUG-533——observeFixedInput 先消费后判 panel/target 导致 Hub 态后台归档或非正文吞键；红配方：无条件 input.consume() → BUG-533 用例红。
// 负例留证 2026-12-04：BUG-544——selectedWorkspacePath 局限于 Browser 组件内部未同步至 wiring；红配方：移除 selectedWorkspacePath observable → BUG-544 用例红。
// 负例留证 2026-12-04：BUG-551——promoteSession 对非 lead 角色直接发 Lead 指令；红配方：移除 preset !== 'lead' 重开分支 → BUG-551 用例红。
test('BUG-532 & BUG-533 & BUG-544 & BUG-551：registerResearchSidebar 快捷键 Hub 护栏、工作区过滤透传、非 Lead 深挖重开 Lead', async () => {
  const rtl = await loadRtl()
  const started: Array<{ readonly cwd: string | undefined; readonly prompt: string | undefined }> = []
  const opened: SessionId[] = []
  const sent: Array<{ readonly id: SessionId; readonly text: string }> = []
  const catalogRows: ShortcutCatalogEntry[] = [
    makeShortcutEntry('session.new', 'KeyN', ['alt', 'meta'], ['⌥', '⌘', 'N'], 'Alt+Meta+N'),
    makeShortcutEntry('session.fork', 'KeyF', ['shift', 'meta'], ['⇧', '⌘', 'F'], 'Shift+Meta+F'),
    makeShortcutEntry('session.rename', 'KeyG', ['alt', 'meta'], ['⌥', '⌘', 'G'], 'Alt+Meta+G'),
    makeShortcutEntry('session.archive', 'KeyA', ['alt', 'meta'], ['⌥', '⌘', 'A'], 'Alt+Meta+A'),
  ]
  const sScoutId = SessionId('s-scout')
  const sLeadId = SessionId('s-lead')
  const sessionsById: Record<string, ClientSessionRowSeam> = {
    [sScoutId]: { id: sScoutId, title: '半导体首轮检索', blank: false, cwd: '/ws/b', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'scout' } },
    [sLeadId]: { id: sLeadId, title: '主研究讨论', blank: false, cwd: '/ws/a', projectionValues: { agentPreset: 'lead' } },
  }
  const sessionsSnap: SessionsListState = {
    phase: 'ready',
    ids: [sScoutId, sLeadId],
    byId: sessionsById,
    projectionsBySession: {},
  }
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub'],
    initialPanelId: 'deep-research-hub',
    sessions: sessionsSnap,
    shortcuts: catalogRows,
  })
  try {
    const { ctx, slots, shortcuts } = bench
    assert.ok(shortcuts !== null)
    let allowLeave = false
    registerResearchSidebar(ctx, {
      startResearch: (cwd, prompt) => { started.push({ cwd, prompt }) },
      openSession: (id) => { opened.push(id) },
      openSessionFinal: () => {},
      backToChat: () => allowLeave,
      renameSession: async () => {},
      sendInstruction: async (id, text) => { sent.push({ id, text }); return { ok: true } },
      chooseWorkspace: async () => {},
      t: tZh,
    })
    await Promise.resolve()

    const wsInjected = readWorkspaceInjected(slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0])
    const fireKey = (code: string, mods: readonly ShortcutModifierName[]): boolean => shortcuts.fireKey(code, mods)

    // BUG-532：Hub 激活（真实 LayoutController.panelInfo）且禁止离页时，session.new 与 session.fork 必须被拦截并消费，不得透传 ui-workspace
    assert.equal(fireKey('KeyN', ['alt', 'meta']), true, 'BUG-532：Hub 态 session.new 必须被消费，阻止透传 ui-workspace')
    assert.equal(started.length, 0, 'BUG-532：backToChat()=false 时 session.new 不得强开新会话')
    assert.equal(fireKey('KeyF', ['shift', 'meta']), true, 'BUG-532：Hub 态 session.fork 必须被消费，阻止绕过离页守卫')

    // BUG-533：Hub 激活时 session.rename / session.archive 必须消费且发显式提示，不能请求重命名/归档或静默吞掉
    assert.equal(fireKey('KeyG', ['alt', 'meta']), true, 'BUG-533：Hub 态 session.rename 必须消费防误触')
    assert.equal(wsInjected.hooks.renameRequests.getSnapshot(), 0, 'BUG-533：Hub 态不得递增 renameRequests')
    assert.equal(wsInjected.hooks.actionNotices.getSnapshot()?.message, zh.sidebarShortcutInPanelNotice)

    assert.equal(fireKey('KeyA', ['alt', 'meta']), true, 'BUG-533：Hub 态 session.archive 必须消费，阻止 ui-workspace 后台静默归档')
    assert.equal(wsInjected.hooks.archiveRequests.getSnapshot(), 0, 'BUG-533：Hub 态不得递增 archiveRequests')
    assert.equal(wsInjected.hooks.actionNotices.getSnapshot()?.message, zh.sidebarShortcutInPanelNotice)

    // BUG-544：在 ResearchSidebarBrowser 选中工作区 /ws/b 后，Shell / HeaderLeading / session.new 均携带 /ws/b
    bench.selectMainPanel(null)
    allowLeave = true
    const browserView = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
        items: [
          makeWorkspaceItem({ workspaceId: 'wa', title: 'Workspace A', path: '/ws/a' }),
          makeWorkspaceItem({ workspaceId: 'wb', title: 'Workspace B', path: '/ws/b' }),
        ],
      })),
      useSelectedWorkspacePath: sel => sel(useSyncExternalStore(
        listener => wsInjected.hooks.selectedWorkspacePath.subscribe(listener),
        () => wsInjected.hooks.selectedWorkspacePath.getSnapshot(),
      )),
      onSelectWorkspacePath: wsInjected.onSelectWorkspacePath,
    })))
    const wsPickerBtn = browserView.container.querySelector('[data-testid="research-sidebar-ws-picker"]')
    assert.ok(wsPickerBtn !== null)
    rtl.fireEvent.click(wsPickerBtn)
    rtl.fireEvent.click(rtl.within(document.body).getByText('Workspace B'))
    readShellInjected(slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0]).startResearch()
    readLeadingInjected(slots.entriesOfSlot(RESEARCH_SHELL_LEADING_SLOT)[0]).startResearch()
    assert.equal(fireKey('KeyN', ['alt', 'meta']), true, 'BUG-532：允许离页时 session.new 由研究壳接管并携带工作区')
    assert.deepEqual(
      started.map(item => item.cwd),
      ['/ws/b', '/ws/b', '/ws/b'],
      'BUG-544：侧栏选中工作区过滤后，Shell、HeaderLeading 与 session.new 必须沿用选中的 /ws/b',
    )

    // BUG-643（行为变更，2026-12-05）：空白会话下 rename / archive 命中后**必须先消费**——
    // 旧断言「不无端消费」正是回漏 ui-workspace 的成因（ui-workspace 的 session.archive 不查 blank，
    // 会直接归档空白会话并弹含死按钮的旧 Toast）。现在：消费但不请求（更好的是不动作）。
    const prevScout = sessionsById[sScoutId]
    assert.ok(prevScout !== undefined)
    sessionsById[sScoutId] = { ...prevScout, blank: true }
    const shortcutHooks = wsInjected.hooks
    assert.equal(fireKey('KeyG', ['alt', 'meta']), true, 'BUG-643：空白会话时 session.rename 也必须消费（不得回漏 ui-workspace）')
    assert.equal(fireKey('KeyA', ['alt', 'meta']), true, 'BUG-643：空白会话时 session.archive 也必须消费（否则 ui-workspace 会归档空白会话）')
    assert.equal(shortcutHooks.renameRequests.getSnapshot(), 0, 'BUG-643：消费不等于请求重命名')
    assert.equal(shortcutHooks.archiveRequests.getSnapshot(), 0, 'BUG-643：消费不等于请求归档')

    // BUG-551：对 scout 非 Lead 会话点「深挖」禁止向原 scout 会话发 Lead 指令，改为在同工作区重开 Lead 并预填来源上下文
    await wsInjected.promoteSession(sScoutId)
    assert.equal(sent.length, 0, 'BUG-551：不得向 scout 角色会话直接发送 Lead 指令')
    assert.equal(started.at(-1)?.cwd, '/ws/b', 'BUG-551：非 Lead 深挖必须在源会话工作区重开 Lead')
    assert.match(started.at(-1)?.prompt ?? '', /半导体首轮检索/, 'BUG-551：重开 Lead 的预填草稿必须携带原会话上下文')

    // 对 Lead 会话仍走原会话直发流程
    await wsInjected.promoteSession(sLeadId)
    assert.deepEqual(sent, [{ id: 's-lead', text: zh.sidebarPromotePrompt }])
    assert.ok(opened.includes(sLeadId))
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})

// 负例留证 2026-12-04：BUG-562——冷非 Lead 会话（打开前 preset === undefined）经 ensureSessionReady 水合出 agentPreset='scout' 后，
// promoteSession 仍沿用开前 preset=undefined 直接向该 scout 会话发送 Lead 指令，污染非 Lead 会话。
test('BUG-562 registerResearchSidebar：冷态非 Lead 会话经 ensureSessionReady 水合后同样重开 Lead 而非错发指令', async () => {
  const rtl = await loadRtl()
  const coldScoutId = SessionId('s-cold-scout')
  const coldProjections: Record<string, { readonly values?: Readonly<Record<string, unknown>> }> = {}
  const sessionsSnap: SessionsListState = {
    phase: 'ready',
    ids: [coldScoutId],
    byId: {
      [coldScoutId]: {
        id: coldScoutId,
        title: '冷态未水合侦察',
        blank: false,
        cwd: '/ws/b',
      },
    },
    projectionsBySession: coldProjections,
  }
  const bench = await createDshClientBench({ sessions: sessionsSnap })
  try {
    const { ctx, slots } = bench
    const coldSent: Array<{ readonly id: SessionId; readonly text: string }> = []
    const coldStarted: Array<{ readonly cwd: string | undefined; readonly prompt: string | undefined }> = []
    registerResearchSidebar(ctx, {
      startResearch: (cwd, prompt) => { coldStarted.push({ cwd, prompt }) },
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      ensureSessionReady: async (sid) => {
        coldProjections[sid] = { values: { agentPreset: 'scout' } }
      },
      sendInstruction: async (id, text) => { coldSent.push({ id, text }); return { ok: true } },
      chooseWorkspace: async () => {},
      t: tZh,
    })
    const coldInjected = readWorkspaceInjected(
      slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0],
    )
    await coldInjected.promoteSession(coldScoutId)
    assert.equal(coldSent.length, 0, 'BUG-562：冷会话水合为 scout 后绝不得向原会话发送 Lead 指令')
    assert.equal(coldStarted.length, 1, 'BUG-562：冷 scout 会话深挖应重开 Lead 会话')
    assert.equal(coldStarted[0]?.cwd, '/ws/b')
    assert.match(coldStarted[0]?.prompt ?? '', /冷态未水合侦察/)
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})

// 负例留证 2026-12-04：BUG-534——SidebarBrowserSections 缺 role="tree" 祖先容器且重命名框无 aria-label；红配方：移除 role="tree" 或 aria-label → BUG-534 用例红。
// 负例留证 2026-12-04：BUG-547——单工作区搜索仅命中已归档时未自动展开且搜索切换钮消失；红配方：移除 searchTogglePlacedInArchived 或 archivedExpanded 自动展开 → BUG-547 用例红。
// 负例留证 2026-12-04：BUG-552——persistedTitle 混用回退显示标题导致不改字保存被跳过；红配方：改回比较 renameTarget.title → BUG-552 用例红。
test('BUG-534 & BUG-547 & BUG-552：侧栏 ARIA tree/输入框无障碍命名、单工作区搜已归档直达与回退标题可持久化重命名', async () => {
  const rtl = await loadRtl()
  try {
    const renamed: Array<{ readonly id: SessionId; readonly title: string }> = []
    const baseProps = makeBrowserProps({
      renameSession: async (id, title) => { renamed.push({ id, title }) },
      useSessions: selectorHookOf(makeSessionsState([
        makeSessionSummary({
          id: SessionId('s-fallback'),
          updatedAt: NOW - 1000,
          cwd: '/ws/a',
          projectionValues: { researchRun: { schemaVersion: 1, slug: 'alpha', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 1000 } },
        }),
        makeSessionSummary({
          id: SessionId('s-rep-1'),
          title: '工业自动化行业格局',
          updatedAt: NOW - 2000,
          cwd: '/ws/a',
          projectionValues: { researchRun: { schemaVersion: 1, slug: 'ind-auto', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_ind-auto/final/readable-v1.md', updatedAt: NOW - 2000 } },
        }),
        makeSessionSummary({
          id: SessionId('s-archived'),
          title: 'secret-archived-note',
          updatedAt: NOW - 5000,
          cwd: '/ws/a',
        }),
      ])),
      useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
        items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'ws-a', path: '/ws/a' })],
        archivedSessionIds: [SessionId('s-archived')],
      })),
    })

    const view = rtl.render(createElement(ResearchSidebarBrowser, baseProps))

    // BUG-534：每个 role="treeitem" 必须拥有 role="tree" 祖先容器
    const items = view.container.querySelectorAll('[role="treeitem"]')
    assert.ok(items.length > 0)
    for (const item of items) {
      assert.ok(item.closest('[role="tree"]'), `BUG-534：treeitem (${item.getAttribute('data-row-key')}) 缺少 role="tree" 祖先容器`)
    }

    // BUG-552：raw.title 缺失时回退展示 drt_alpha，用户不改动直接点保存仍必须调用 renameSession 持久化
    const fallbackMenuBtn = view.container.querySelector('[data-row-key="session:s-fallback"] button[aria-label="更多操作"]')
    assert.ok(fallbackMenuBtn !== null)
    rtl.fireEvent.click(fallbackMenuBtn)
    rtl.fireEvent.click(rtl.within(document.body).getByText(zh.sidebarMenuRename))
    const renameInput = document.querySelector('input[data-modal-autofocus]')
    assert.ok(renameInput, '必须打开重命名输入框')
    assert.equal(renameInput.getAttribute('aria-label'), zh.sidebarRenameInputAria, 'BUG-534：重命名输入框必须声明 aria-label')
    rtl.fireEvent.click(rtl.within(document.body).getByRole('button', { name: zh.sidebarRenameConfirm }))
    await Promise.resolve()
    assert.deepEqual(renamed, [{ id: 's-fallback', title: 'drt_alpha' }], 'BUG-552：回退标题 drt_alpha 尚未持久化，不改字保存必须调用 renameSession')

    // BUG-547：单工作区搜索仅命中已归档条目时，自动展开已归档抽屉并保留搜索触发钮
    const searchToggle = view.container.querySelector('[data-testid="research-sidebar-search-toggle"]')
    assert.ok(searchToggle)
    rtl.fireEvent.click(searchToggle)
    const searchInput = view.container.querySelector('[data-testid="research-sidebar-search-input"]')
    assert.ok(searchInput !== null)
    assert.equal(searchInput.getAttribute('aria-label'), zh.sidebarSearchPlaceholder, 'BUG-534：搜索框应带 aria-label')
    rtl.fireEvent.change(searchInput, { target: { value: 'secret-archived-note' } })
    assert.equal(
      view.container.querySelector('[data-row-key="overflow:archived-chats"]')?.getAttribute('aria-expanded'),
      'true',
      'BUG-547：搜索仅命中已归档会话时，已归档抽屉必须自动展开',
    )
    assert.ok(view.container.querySelector('[data-row-key="archived:s-archived"]'), 'BUG-547：命中的已归档会话必须立即可见')
    assert.ok(
      view.container.querySelector('[data-testid="research-sidebar-search-toggle"]'),
      'BUG-547：单工作区仅命中已归档时，搜索切换按钮不得消失',
    )
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-613——isPanelActive() 读错为 layout.activePanelId，官方 panelInfo.activePanelId 被忽略，
// 导致主面板激活时快捷键误触发侧栏重命名且新研究不先退出面板。
test('BUG-613 registerResearchSidebar：经真实 LayoutController.panelInfo 读取主面板激活态拦截快捷键', async () => {
  const rtl = await loadRtl()
  const s1Id = SessionId('s1')
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub'],
    initialPanelId: 'deep-research-hub',
    sessions: {
      phase: 'ready',
      ids: [s1Id],
      byId: { [s1Id]: { id: s1Id, blank: false, retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    },
    shortcuts: [
      makeShortcutEntry('session.new', 'KeyN', ['control', 'shift'], [], ''),
      makeShortcutEntry('session.rename', 'F2', [], [], ''),
    ],
  })
  const notices: string[] = []
  const renameReqs: number[] = []
  let backCalls = 0
  let startedCount = 0

  try {
    const { ctx, slots, shortcuts } = bench
    registerResearchSidebar(ctx, {
      t: tZh,
      backToChat: () => { backCalls += 1; return true },
      startResearch: () => { startedCount += 1 },
      chooseWorkspace: async () => {},
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      openSession: () => {},
      openSessionFinal: () => {},
    })
    await Promise.resolve()
    const wsSlotInjected = readWorkspaceInjected(
      slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0],
    )

    assert.ok(shortcuts !== null)
    assert.equal(shortcuts.hasListeners(), true, '必须注册 observeFixedInput')
    const offNotice = wsSlotInjected.hooks.actionNotices.subscribe(() => {
      const latest = wsSlotInjected.hooks.actionNotices.getSnapshot()
      if (latest !== null) notices.push(latest.message)
    })
    const offRename = wsSlotInjected.hooks.renameRequests.subscribe(() => {
      renameReqs.push(wsSlotInjected.hooks.renameRequests.getSnapshot())
    })

    assert.equal(shortcuts.fireKey('F2', [], { region: 'sidebar' }), true, 'BUG-613：真实 LayoutController.panelInfo 非空时应拦截 session.rename')
    assert.equal(renameReqs.length, 0, 'BUG-613：主面板激活时不得弹出侧栏重命名')
    assert.equal(notices[0], zh.sidebarShortcutInPanelNotice, 'BUG-613：应提示先回到会话')

    shortcuts.fireKey('KeyN', ['control', 'shift'], { region: 'main' })
    assert.equal(backCalls, 1, 'BUG-613：真实 LayoutController.panelInfo 非空时按下 session.new 必须先退出面板 backToChat')
    assert.equal(startedCount, 1)

    bench.selectMainPanel(null)
    shortcuts.fireKey('F2', [], { region: 'sidebar' })
    assert.equal(renameReqs.length, 1, '当真实 LayoutController.panelInfo.activePanelId === null 时正常放行重命名')
    offNotice()
    offRename()
  } finally {
    await bench.dispose()
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-614——选中工作区被移除或退化为单工作区后，shared selectedWorkspacePath 卡死已删路径，
// 导致 ResearchHubPanel 继续用幽灵路径过滤而无法恢复剩余工作区。
test('BUG-614 ResearchSidebarBrowser & ResearchHubPanel：工作区被删除或退化单工作区后共享 selectedWorkspacePath 复位且 Hub 恢复扫描', async () => {
  const rtl = await loadRtl()
  const { ResearchHubPanel } = await import('../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx')

  let selectedPath: string | null = '/ws/b'
  const pathListeners = new Set<() => void>()
  const selectedObs = {
    getSnapshot: (): string | null => selectedPath,
    subscribe: (fn: () => void): (() => void) => {
      pathListeners.add(fn)
      return () => { pathListeners.delete(fn) }
    },
    set: (next: string | null): void => {
      selectedPath = next
      for (const fn of pathListeners) fn()
    },
  }

  let wsSnap: WorkspaceSnapshot = makeWorkspacesSnapshot({
    items: [
      makeWorkspaceItem({ workspaceId: 'ws-a', title: 'WS-A', path: '/ws/a', sessionIds: [SessionId('s-a')] }),
      makeWorkspaceItem({ workspaceId: 'ws-b', title: 'WS-B', path: '/ws/b', sessionIds: [SessionId('s-b')] }),
    ],
  })
  const wsListeners = new Set<() => void>()
  const useWorkspaces: ResearchSidebarBrowserProps['useWorkspaces'] = (sel) => {
    const snap = useSyncExternalStore(
      (fn) => { wsListeners.add(fn); return () => { wsListeners.delete(fn) } },
      () => wsSnap,
    )
    return sel(snap)
  }
  const sessionsSnap = makeSessionsState([
    makeSessionSummary({
      id: SessionId('s-a'),
      title: 'A 研究',
      updatedAt: NOW - 1000,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'run-a', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 1000 } },
    }),
    makeSessionSummary({
      id: SessionId('s-b'),
      title: 'B 研究',
      updatedAt: NOW - 500,
      cwd: '/ws/b',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'run-b', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 500 } },
    }),
  ])
  const useSessions: ResearchSidebarBrowserProps['useSessions'] = selectorHookOf(sessionsSnap)

  type WsDirMap = Readonly<Record<string, Readonly<Record<string, string>> | undefined>>
  function makeWsSource(dirMap: WsDirMap): RunSource {
    return {
      async list(p) {
        if (p === '.' || p === '') {
          return { ok: true as const, value: Object.keys(dirMap).map(name => ({ name, type: 'directory' as const })) }
        }
        const node = dirMap[p]
        if (node === undefined) return { ok: false as const, reason: 'missing' as const }
        return { ok: true as const, value: Object.keys(node).map(name => ({ name, type: 'file' as const })) }
      },
      async read(p) {
        const [dir = '', file = ''] = p.split('/')
        const txt = dirMap[dir]?.[file]
        return txt === undefined
          ? { ok: false as const, reason: 'missing' as const }
          : { ok: true as const, value: { text: txt, lines: 1, eof: true } }
      },
      async version() {
        return { ok: false as const, reason: 'missing' as const }
      },
    }
  }
  const sourceA = makeWsSource({ drt_a: { 'question.md': '# Q-A' } })
  const sourceB = makeWsSource({ drt_b: { 'question.md': '# Q-B' } })

  try {
    rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useWorkspaces,
      useSessions,
      useSelectedWorkspacePath: sel => sel(useSyncExternalStore(selectedObs.subscribe, selectedObs.getSnapshot)),
      onSelectWorkspacePath: (next) => { selectedObs.set(next) },
    })))
    const hubView = rtl.render(createElement(ResearchHubPanel, makeResearchHubPanelProps({
      t: tZh,
      useSessions,
      useWorkspaces,
      runSource: sid => (sid === SessionId('s-b') ? sourceB : sourceA),
      openSession: () => {},
      openFinal: () => {},
      backToChat: () => {},
      startResearch: () => {},
      selectedWorkspacePath: selectedObs,
    })))

    // 当前选中 /ws/b 时，Hub 展示 drt_b
    await rtl.waitFor(() => {
      if (hubView.container.querySelector('[data-hub-run-slug="b"]') === null) throw new Error('wait hub drt_b')
    })

    // 删除 /ws/b，工作区列表收缩为单工作区 /ws/a
    await rtl.act(async () => {
      wsSnap = {
        ...wsSnap,
        items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'WS-A', path: '/ws/a', sessionIds: [SessionId('s-a')] })],
      }
      for (const fn of wsListeners) fn()
    })

    await rtl.waitFor(() => {
      assert.equal(selectedObs.getSnapshot(), null, 'BUG-614：被删工作区移出后共享 selectedWorkspacePath 必须复位为 null')
      if (hubView.container.querySelector('[data-hub-run-slug="a"]') === null) {
        throw new Error('BUG-614：Hub 必须立即恢复扫描剩余工作区 drt_a')
      }
    })
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-688——ResearchSidebarShell 忽略 0.2.2 drawer prop（Escape 不关/无 dialog 模态/关闭卸载列表）、
// ResearchHeaderLeading Web 端多画新研究钮且缺 data-sidebar-opener、ResearchSidebarBrowser 关闭抽屉 Mod+K 不展开、
// research-sidebar-wiring 屏蔽 drawer 快捷键、CSS macOS 暗色选择器空格缺陷。
test('BUG-688：0.2.2 响应式抽屉模态、Web shell.leading 单按钮、关闭抽屉 Mod+K 展开、抽屉内快捷键放行与 macOS 玻璃令牌', async () => {
  const rtl = await loadRtl()
  let toggled = 0
  let lastWideProp: boolean | null = null

  const baseShellProps = (overrides: ShellPropsOverrides = {}): ResearchSidebarShellProps => makeShellProps({
    collapsed: true,
    width: 280,
    drawer: true,
    startResearch: () => {},
    toggleSidebar: () => { toggled += 1 },
    selectPanel: () => {},
    setPinned: () => {},
    usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([]),
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
    t: tZh,
    renderSlot: (name, props, opts) => {
      if (name === RESEARCH_SIDEBAR_WORKSPACES_SLOT) {
        lastWideProp = props?.wide ?? null
        return createElement('div', { 'data-testid': 'stub-browser' }, String(props?.wide))
      }
      return opts?.children ?? null
    },
    ...overrides,
  })

  try {
    // 1. drawer + collapsed：保留 wide 语义（不落入 56px rail），具 dialog / data-shortcut-modal，无 aria-modal
    const closedDrawer = rtl.render(createElement(ResearchSidebarShell, baseShellProps({ collapsed: true, drawer: true })))
    const closedRoot = closedDrawer.container.querySelector('[data-testid="research-sidebar-shell"]')
    assert.ok(closedRoot)
    assert.equal(closedRoot.getAttribute('role'), 'dialog', 'BUG-688：抽屉模式下侧栏必须声明 role="dialog"')
    assert.equal(closedRoot.getAttribute('data-shortcut-modal'), 'sidebar', 'BUG-688：抽屉模式必须声明 data-shortcut-modal="sidebar"')
    assert.equal(closedRoot.getAttribute('aria-modal'), null, '关闭态抽屉不应标 aria-modal="true"')
    assert.equal(lastWideProp, true, 'BUG-688：关闭态抽屉必须保留 wide=true，不得坍缩为 56px rail 并卸载列表')

    // 2. drawer + expanded：声明 aria-modal="true"、data-sidebar-toggle/data-modal-autofocus，按 Escape 调用 toggleSidebar
    closedDrawer.rerender(createElement(ResearchSidebarShell, baseShellProps({ collapsed: false, drawer: true })))
    assert.equal(closedRoot.getAttribute('aria-modal'), 'true', 'BUG-688：打开态抽屉必须声明 aria-modal="true"')
    const toggleBtn = closedRoot.querySelector('[data-sidebar-toggle]')
    assert.ok(toggleBtn, 'BUG-688：切换按钮必须标 data-sidebar-toggle')
    assert.ok(toggleBtn.hasAttribute('data-modal-autofocus'), 'BUG-688：抽屉内切换按钮必须标 data-modal-autofocus')
    rtl.fireEvent.keyDown(document, { key: 'Escape' })
    assert.equal(toggled, 1, 'BUG-688：打开态抽屉按 Escape 必须关闭抽屉（调 toggleSidebar）')
    rtl.cleanup()

    // 3. ResearchHeaderLeading：Web 仅渲染 1 枚带 data-sidebar-opener 的展开按钮；Desktop 才追加新研究按钮
    document.documentElement.removeAttribute('data-platform')
    const webLeading = rtl.render(createElement(ResearchHeaderLeading, makeHeaderLeadingProps({
      toggleSidebar: () => {},
      startResearch: () => {},
      useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
      t: tZh,
    })))
    const webBtns = [...webLeading.container.querySelectorAll('button')]
    assert.equal(webBtns.length, 1, `BUG-688：Web 端 shell.leading 只能渲染 1 枚展开按钮以契合 48px clearance，实际=${webBtns.length}`)
    assert.ok(webBtns[0]?.hasAttribute('data-sidebar-opener'), 'BUG-688：展开按钮必须标 data-sidebar-opener 供关闭抽屉后还原焦点')
    rtl.cleanup()

    document.documentElement.setAttribute('data-platform', 'darwin')
    try {
      const desktopLeading = rtl.render(createElement(ResearchHeaderLeading, makeHeaderLeadingProps({
        toggleSidebar: () => {},
        startResearch: () => {},
        useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
        t: tZh,
      })))
      const desktopBtns = [...desktopLeading.container.querySelectorAll('button')]
      assert.equal(desktopBtns.length, 2, 'Desktop 端 shell.leading 应保留展开 + 新研究两枚按钮')
      assert.ok(desktopBtns[0]?.hasAttribute('data-sidebar-opener'))
      rtl.cleanup()
    } finally {
      document.documentElement.removeAttribute('data-platform')
    }

    // 4. ResearchSidebarBrowser：抽屉关闭态保留 wide=true（父容器 inert），触发搜索请求时仍须调 expandSidebar()
    let drawerExpandCalls = 0
    let searchTick = 0
    const browserView = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      wide: true,
      useSearchRequests: selectorHookOf(searchTick),
      expandSidebar: () => { drawerExpandCalls += 1 },
    })))
    searchTick = 1
    browserView.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
      wide: true,
      useSearchRequests: selectorHookOf(searchTick),
      expandSidebar: () => { drawerExpandCalls += 1 },
    })))
    assert.equal(drawerExpandCalls, 1, 'BUG-688：关闭抽屉（wide=true）触发 Mod+K 搜索时仍必须调 expandSidebar() 以弹出抽屉')
    rtl.cleanup()

    // 5. research-sidebar-wiring：真实 ShortcutsBench 行为测试——放行 modal === 'sidebar'，拦截其它弹窗（如 'dialog'）。
    const rows = [{
      id: brandString<ShortcutCommandId>('session.new'),
      label: 'session.new',
      aliases: [],
      binding: { code: 'KeyN', modifiers: ['alt', 'meta'] as ShortcutModifierName[] },
      modified: false,
      issue: null,
      conflicts: [],
      keys: [],
      aria: 'session.new',
    }]
    const startedInModal: string[] = []
    const bench = await createDshClientBench({ shortcuts: rows })
    try {
      registerResearchSidebar(bench.ctx, {
        startResearch: () => { startedInModal.push('started') },
        openSession: () => {},
        openSessionFinal: () => {},
        backToChat: () => true,
        renameSession: async () => {},
        sendInstruction: async () => ({ ok: true }),
        chooseWorkspace: async () => {},
        t: tZh,
      })
      await Promise.resolve()
      assert.equal(bench.shortcuts?.fireKey('KeyN', ['alt', 'meta'], { modal: 'dialog' }), false)
      assert.equal(startedInModal.length, 0, 'BUG-688：modal="dialog" 必须拦截固定快捷键')
      assert.equal(bench.shortcuts?.fireKey('KeyN', ['alt', 'meta'], { modal: 'sidebar' }), true)
      assert.equal(startedInModal.length, 1, 'BUG-688：modal="sidebar" 必须放行固定快捷键')
    } finally {
      await bench.dispose()
    }
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-704——多工作区切换器同名目录只显示裸 title，无法分辨；红配方：去掉 SidebarWorkspaceBar 路径消歧后缀 → BUG-704 用例红。
test('BUG-704 SidebarWorkspaceBar：同名工作区在菜单与触发器均展示最短区分路径后缀，唯一标题保持简洁', async () => {
  const rtl = await loadRtl()
  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
        items: [
          makeWorkspaceItem({ workspaceId: 'ws-a', path: '/Users/dev/alpha/research-workspace', title: 'research-workspace' }),
          makeWorkspaceItem({ workspaceId: 'ws-b', path: '/Users/dev/beta/research-workspace', title: 'research-workspace' }),
          makeWorkspaceItem({ workspaceId: 'ws-c', path: '/Users/dev/unique-lab', title: 'unique-lab' }),
        ],
      })),
    })))
    const picker = view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')
    assert.ok(picker, '多工作区应渲染切换按钮')
    rtl.fireEvent.click(picker)
    const menuItems = [...document.querySelectorAll('[role="menuitem"]')].map(el => el.textContent?.trim() ?? '')
    assert.ok(menuItems.some(txt => txt.includes('alpha/research-workspace')), `同名工作区 A 须带区分后缀，实际：${JSON.stringify(menuItems)}`)
    assert.ok(menuItems.some(txt => txt.includes('beta/research-workspace')), `同名工作区 B 须带区分后缀，实际：${JSON.stringify(menuItems)}`)
    const uniqueItem = menuItems.find(txt => txt.includes('unique-lab'))
    assert.equal(uniqueItem, 'unique-lab', '唯一标题工作区不附加多余路径后缀')

    // 选中第一个同名工作区后，触发器文本本身也要可区分
    const alphaItem = [...document.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes('alpha/research-workspace'))
    assert.ok(alphaItem)
    rtl.fireEvent.click(alphaItem)
    assert.match(picker.textContent ?? '', /alpha\/research-workspace/, '已选同名工作区在触发器上同样须展示区分后缀')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-705——侧栏搜索仅匹配 title/slug，搜 Session ID 返回空；红配方：matchesQuery 删掉 item.id → BUG-705 用例红。
test('BUG-705 partitionSidebarSessions：左侧栏搜索支持按完整或前缀 Session ID 命中会话', async () => {
  const { partitionSidebarSessions } = await import('../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts')
  const res = partitionSidebarSessions([
    {
      id: 'session-2473b678-dead-beef',
      title: 'GPU 架构调研',
      blank: false,
      updatedAt: 200,
      projection: { schemaVersion: 1, updatedAt: 200, slug: 'gpu-arch', phase: 'delivered', deliveredPath: 'drt_gpu-arch/final.md', hitlKind: null },
    },
    {
      id: 'session-9999aaaa-cafe-babe',
      title: '新能源估值',
      blank: false,
      updatedAt: 100,
      projection: { schemaVersion: 1, updatedAt: 100, slug: 'ev-val', phase: 'running', deliveredPath: null, hitlKind: null },
    },
  ], { query: 'SESSION-2473' })
  assert.equal(res.delivered.length, 1, 'BUG-705：按大小写不敏感 Session ID 前缀应命中对应已交付报告')
  assert.equal(res.delivered[0]?.id, 'session-2473b678-dead-beef')
  assert.equal(res.active.length, 0)
})

// 负例留证 2026-12-07：BUG-706——会话行右键不弹上下文菜单且缺「复制会话 ID」；红配方：去掉 onContextMenu 或 copy-id 菜单项 → BUG-706 用例红。
test('BUG-706 ResearchSidebarBrowser：会话行右键弹出上下文菜单并支持复制会话 ID', async () => {
  const rtl = await loadRtl()
  let copiedText: string | null = null
  const origClipboard = navigator.clipboard
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string): Promise<void> => { copiedText = text } },
  })
  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps()))
    const row = view.container.querySelector('[data-row-key="session:s-rep-1"]')
    assert.ok(row)
    const prevented = !rtl.fireEvent.contextMenu(row)
    assert.equal(prevented, true, 'BUG-706：右键会话行必须拦截浏览器原生右键菜单')
    const menuItems = [...document.querySelectorAll('[role="menuitem"]')]
    assert.ok(menuItems.length > 0, 'BUG-706：右键会话行必须弹出研究操作菜单')
    const copyItem = menuItems.find(el => /复制会话 ID|Copy session ID/i.test(el.textContent ?? ''))
    assert.ok(copyItem, `BUG-706：菜单必须包含「复制会话 ID」，实际：${JSON.stringify(menuItems.map(el => el.textContent?.trim()))}`)
    rtl.fireEvent.click(copyItem)
    await rtl.act(async () => {})
    assert.equal(copiedText, 's-rep-1', '点击「复制会话 ID」应写入完整 sessionId')
  } finally {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: origClipboard })
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-708——单工作区隐藏切换条导致侧栏完全找不到「添加研究目录」入口；红配方：去掉单工作区添加按钮 → BUG-708 用例红。
test('BUG-708 ResearchSidebarBrowser：单工作区默认态仍提供可见的「添加研究目录」按钮并遵守离场守卫', async () => {
  const rtl = await loadRtl()
  let chooseCalls = 0
  let allowLeave = false
  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
        items: [makeWorkspaceItem({ workspaceId: 'ws-only', path: '/ws/only', title: 'only' })],
      })),
      chooseWorkspace: async () => { chooseCalls += 1 },
      guardLeave: () => allowLeave,
    })))
    const addBtn = view.container.querySelector('[data-testid="research-sidebar-add-workspace"]')
    assert.ok(addBtn, 'BUG-708：单工作区默认态必须提供可见的添加研究目录按钮')
    rtl.fireEvent.click(addBtn)
    await rtl.act(async () => {})
    assert.equal(chooseCalls, 0, '离场守卫拒绝时不得打开目录选择')
    allowLeave = true
    rtl.fireEvent.click(addBtn)
    await rtl.act(async () => {})
    assert.equal(chooseCalls, 1, '离场守卫放行后应调用 chooseWorkspace')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-713——ResearchSidebarShell 硬编码 NOOP_SECTION_SCROLLER 导致顶部导航区滚轮无法接力滚动下方会话列表；红配方：改回 NOOP_SECTION_SCROLLER → BUG-713 用例红。
test('BUG-713 ResearchSidebarShell：实现真实 SectionScroller 滚轮接力，导航区滚轮推动会话列表滚动', async () => {
  const { createSidebarScrollHandoff } = await import('../../../packages/deep-research-pack/src/client/sidebar/sidebar-scroll-handoff.ts')
  assert.equal(typeof createSidebarScrollHandoff, 'function')

  const rtl = await loadRtl()
  try {
    const boundScroller: { current: HTMLElement | null } = { current: null }
    const view = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 260,
      drawer: false,
      startResearch: () => {},
      toggleSidebar: () => {},
      selectPanel: () => {},
      setPinned: () => {},
      usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
        { id: brandString<MainPanelId>('deep-research-hub'), order: 0, label: '方法与归档' },
      ]),
      useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
      t: tZh,
      renderSlot: (name, _props, opts) => {
        if (name !== RESEARCH_SIDEBAR_WORKSPACES_SLOT) return null
        const hookCtx = opts?.hookContext
        const readSectionScroller = (typeof hookCtx === 'object' && hookCtx !== null && 'useSectionScroller' in hookCtx
          && typeof hookCtx.useSectionScroller === 'function')
          ? hookCtx.useSectionScroller as SidebarSectionHookContext['useSectionScroller']
          : undefined
        const scrollerApi = readSectionScroller?.()
        return createElement('div', {
          'data-testid': 'fake-scroller',
          ref: (el: HTMLDivElement | null) => {
            boundScroller.current = el
            scrollerApi?.bindScrollerRef(el)
            if (el !== null) {
              Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 600 })
              Object.defineProperty(el, 'clientHeight', { configurable: true, value: 200 })
              el.scrollTop = 0
            }
          },
        })
      },
    })))
    assert.ok(boundScroller.current !== null, '应绑定真实 section scroller')
    const nav = view.container.querySelector('nav')
    assert.ok(nav, '导航区应存在')
    const wheelEv = new window.WheelEvent('wheel', { deltaY: 80, cancelable: true, bubbles: true })
    nav.dispatchEvent(wheelEv)
    assert.equal(boundScroller.current.scrollTop, 80, 'BUG-713：在导航区滚轮向下应接力滚动下方会话列表')
    assert.equal(wheelEv.defaultPrevented, true, '接力滚轮事件应 preventDefault')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-718——SidebarRowMenu 缺失 autoFocus 与 cursor anchorPoint/contextual，且已归档行缺 role="treeitem"；
// 红配方：去掉 autoFocus/anchorPoint/contextual 或归档行 role="treeitem" → BUG-718 用例红。
test('BUG-718 ResearchSidebarBrowser & SidebarRowMenu：右键菜单按光标坐标弹出并自动聚焦支持 ArrowDown，归档行具 treeitem 语义', async () => {
  const rtl = await loadRtl()
  const { SidebarRowMenu } = await import('../../../packages/deep-research-pack/src/client/sidebar/SidebarRowMenu.tsx')
  assert.equal(typeof SidebarRowMenu, 'function')

  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
        items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'research-workspace', path: '/ws/a' })],
        archivedSessionIds: [SessionId('s-other-old')],
      })),
    })))

    // 1. 展开归档分组，校验归档行具 WAI-ARIA role="treeitem" + tabIndex=0
    const archToggle = view.container.querySelector('[data-row-key="overflow:archived-chats"]')
    assert.ok(archToggle, '存在已归档会话时应显示归档分组开关')
    rtl.fireEvent.click(archToggle)
    const archRow = view.container.querySelector('[data-row-key="archived:s-other-old"]')
    assert.ok(archRow, '展开后应渲染已归档行')
    assert.equal(archRow.getAttribute('role'), 'treeitem', 'BUG-718：role="tree" 内的已归档行必须声明 role="treeitem"')
    assert.equal(archRow.getAttribute('tabindex'), '0', 'BUG-718：已归档行必须可键盘聚焦（tabIndex=0）')

    // 2. 在未悬停行上右键点击，菜单必须 autoFocus 进 [role="menu"] 且支持 ArrowDown 键盘移动
    const row = view.container.querySelector('[data-row-key="session:s-rep-1"]')
    assert.ok(row)
    rtl.fireEvent.contextMenu(row, { clientX: 46, clientY: 223 })
    await rtl.act(async () => {})
    const menu = document.querySelector('[role="menu"]')
    assert.ok(menu, '右键必须弹出上下文菜单')
    assert.equal(menu.hasAttribute('data-context-menu'), true, 'BUG-718：右键菜单必须声明 contextual / anchorPoint 模式（data-context-menu）')
    assert.equal(
      menu.contains(document.activeElement),
      true,
      `BUG-718：右键打开的 SidebarRowMenu 必须自动将焦点移入 [role="menu"]，当前焦点：${document.activeElement?.tagName}:${document.activeElement?.getAttribute('role')}`,
    )
    const firstFocused = document.activeElement
    assert.ok(firstFocused instanceof Element)
    rtl.fireEvent.keyDown(firstFocused, { key: 'ArrowDown' })
    await rtl.act(async () => {})
    assert.notEqual(document.activeElement, firstFocused, 'BUG-718：聚焦进入菜单后按 ArrowDown 必须移动到下一菜单项')
    assert.equal(menu.contains(document.activeElement), true, 'ArrowDown 移动后焦点仍应留在 [role="menu"] 内')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-721——ResearchSidebarShell 缺失 DSH 0.2.2 sidebar.panel.icon 工厂、sidebar.session.action HOC 与 session/create 权限门控；
// 红配方：去掉三者之一 → BUG-721 用例红。
test('BUG-721 registerResearchSidebar & ResearchSidebarShell：对齐 DSH 0.2.2 sidebar.panel.icon 工厂、sidebar.session.action HOC 与 session/create 访问控制', async () => {
  const keys = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const panelIconSlot = keys.RESEARCH_SIDEBAR_PANEL_ICON_SLOT
  const sessionActionSlot = keys.RESEARCH_SIDEBAR_SESSION_ACTION_SLOT
  assert.equal(panelIconSlot, 'sidebar.panel.icon', 'BUG-721：keys.ts 必须导出 RESEARCH_SIDEBAR_PANEL_ICON_SLOT')
  assert.equal(sessionActionSlot, 'sidebar.session.action', 'BUG-721：keys.ts 必须导出 RESEARCH_SIDEBAR_SESSION_ACTION_SLOT')

  const bench = await createDshClientBench()
  const rtl = await loadRtl()
  try {
    const { ctx, slots } = bench
    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => {},
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      t: tZh,
    })

    // 1. Real SlotRegistry specs must match DSH 0.2.2 ui-sidebar
    assert.deepEqual(slots.spec(sessionActionSlot), { kind: 'hoc', scope: 'root' }, 'BUG-721：sidebar 必须声明 sidebar.session.action hoc 槽')
    assert.equal(slots.snapshot(`factory:${panelIconSlot}`).length, 1, 'BUG-721：必须注册 sidebar.panel.icon factory 槽')
    assert.deepEqual(slots.spec('sidebar.panellist'), { kind: 'list', scope: 'root' }, 'BUG-721：sidebar.panel.icon 工厂必须声明 sidebar.panellist 子槽')

    // 2. ResearchSidebarShell consumes renderFactorySlot('sidebar.panel.icon'),
    //    wraps newResearch in sidebar.session.action HOC, and respects session/create=false
    const factoryCalls: Array<{ readonly name: string; readonly owner: { readonly id?: string | undefined } }> = []
    const view = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 276,
      startResearch: () => {},
      toggleSidebar: () => {},
      selectPanel: () => {},
      setPinned: () => {},
      usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
        { id: brandString<MainPanelId>('deep-research-hub'), order: 15, label: '方法与档案' },
      ]),
      useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
      useRemoteAccess: ep => ep === 'session/create',
      renderFactorySlot: (name, owner) => {
        const ownerSummary: { readonly id?: string | undefined } = 'id' in owner && typeof owner.id === 'string'
          ? { id: owner.id }
          : {}
        factoryCalls.push({ name, owner: ownerSummary })
        return createElement('span', { 'data-mock-factory': name })
      },
      renderSlot: (name, _owner, opts) => {
        if (name === sessionActionSlot) {
          return createElement('div', { 'data-testid': 'wrapped-hoc-action' }, opts?.children)
        }
        return opts?.children ?? null
      },
      t: tZh,
    })))
    assert.ok(view.container.querySelector('[data-testid="wrapped-hoc-action"] [data-testid="research-sidebar-new"]'), 'BUG-721：新研究按钮必须经 sidebar.session.action HOC 包裹输出')
    assert.ok(factoryCalls.some(c => c.name === panelIconSlot && c.owner?.id === 'deep-research-hub'), 'BUG-721：面板图标必须经 renderFactorySlot(sidebar.panel.icon) 渲染')

    // 3. 当 session/create 拒绝时隐藏新建入口
    view.rerender(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 276,
      startResearch: () => {},
      toggleSidebar: () => {},
      selectPanel: () => {},
      setPinned: () => {},
      usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
        { id: brandString<MainPanelId>('deep-research-hub'), order: 15, label: '方法与档案' },
      ]),
      useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
      useRemoteAccess: () => false,
      renderSlot: (_name, _owner, opts) => opts?.children ?? null,
      t: tZh,
    })))
    assert.equal(view.container.querySelector('[data-testid="research-sidebar-new"]'), null, 'BUG-721：session/create 被拒绝时不得渲染「新研究」主按钮')
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})

test('V7 ResearchSidebarBrowser：「研究报告」右端渲染「全部档案 ›」，受离场守卫保护且由 registerResearchSidebar 接线', async () => {
  const rtl = await loadRtl()
  let openCalls = 0
  let allowLeave = true
  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    guardLeave: () => allowLeave,
    onOpenAllArchives: () => { openCalls += 1 },
  })))
  try {
    const deliveredSection = view.container.querySelector('[data-sidebar-section="delivered"]')
    assert.ok(deliveredSection !== null)
    const link = deliveredSection.querySelector('[data-testid="sidebar-all-archives-link"]')
    assert.ok(link !== null, '研究报告节标题右端必须渲染全部档案链接')
    assert.equal(link.textContent, zh.sidebarAllArchives)

    allowLeave = false
    rtl.fireEvent.click(link)
    assert.equal(openCalls, 0, '离场守卫拦截时不得触发 onOpenAllArchives')

    allowLeave = true
    rtl.fireEvent.click(link)
    assert.equal(openCalls, 1)
  } finally {
    rtl.cleanup()
  }

  const bench = await createDshClientBench()
  let wiredCalls = 0
  try {
    const { ctx, slots } = bench
    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      onOpenAllArchives: () => { wiredCalls += 1 },
      t: tZh,
    })
    const entry = slots.entries(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]
    const injected = readWorkspaceInjected(entry)
    assert.equal(typeof injected.onOpenAllArchives, 'function')
    injected.onOpenAllArchives?.()
    assert.equal(wiredCalls, 1)
  } finally {
    await bench.dispose()
  }
})

// 负例留证 2026-12-16：BUG-824——ResearchSidebarShell PanelRow 裸渲染 sidebar.panel.trailing，缺 aria-describedby 与 .panelTrailing span（红）；还原 → 绿。
test('BUG-824：ResearchSidebarShell 面板行对齐 vendor sidebar.panel.trailing 行 DOM 契约（aria-describedby + .panelTrailing span）', async () => {
  const rtl = await loadRtl()
  try {
    const panels: SidebarPanelMetadata[] = [
      { id: 'panel-a' as MainPanelId, order: 0, label: 'Alpha panel' },
      { id: 'panel-b' as MainPanelId, order: 1, label: 'Beta panel' },
    ]
    const view = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 280,
      usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>(panels),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: 'panel-a' as MainPanelId }),
      renderFactorySlot: (name, owner) => {
        if (name === 'sidebar.panel.icon') return createElement('span', { 'data-testid': 'panel-icon' })
        if (name === 'sidebar.panel.trailing' && (owner as { id?: string }).id === 'panel-a') {
          return createElement('span', { 'data-testid': 'trailing-badge' }, '66 waiting')
        }
        return null
      },
    })))

    const alpha = view.container.querySelector('button[aria-label="Alpha panel"]')
    const beta = view.container.querySelector('button[aria-label="Beta panel"]')
    assert.ok(alpha !== null && alpha.tagName === 'BUTTON')
    assert.ok(beta !== null && beta.tagName === 'BUTTON')

    const alphaDescId = alpha.getAttribute('aria-describedby')
    const betaDescId = beta.getAttribute('aria-describedby')
    assert.ok(typeof alphaDescId === 'string' && alphaDescId !== '', 'BUG-824：行按钮必须通过 aria-describedby 指向 trailing span')
    assert.ok(typeof betaDescId === 'string' && betaDescId !== '', '无 trailing 内容时行按钮仍保留稳定 describedby id')
    assert.notEqual(alphaDescId, betaDescId)

    const alphaSpan = document.getElementById(alphaDescId)
    const betaSpan = document.getElementById(betaDescId)
    assert.ok(alphaSpan !== null && alphaSpan.tagName === 'SPAN', 'trailing 容器必须是 inline span')
    assert.ok(alpha.contains(alphaSpan), 'trailing span 必须位于行按钮内部')
    assert.match(alphaSpan.className, /panelTrailing/, 'trailing span 必须带 panelTrailing 样式类')
    assert.equal(alphaSpan.textContent, '66 waiting')
    assert.equal(alphaSpan.previousElementSibling?.textContent, 'Alpha panel')
    assert.equal(betaSpan?.textContent ?? '', '', '空态时 trailing span 不得产生多余可访问文本')
    assert.equal(view.container.querySelectorAll('[data-testid="panel-icon"]').length, 2, '负控：sidebar.panel.icon 行为不变')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-09：BUG-736 / BUG-743 — 侧栏行标题保留 title 全文且无投影 lead 会话归入 pending 分组。
test('BUG-736 / BUG-743 SidebarBrowserSections：行标题含 title 且无投影 lead 归入待识别分组', async () => {
  const { partitionSidebarSessions } = await import('../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts')
  const partitioned = partitionSidebarSessions([
    { id: 's1', title: 'delivered report', blank: false, updatedAt: 1, agentPreset: 'lead', projection: null },
    { id: 's2', title: 'plain chat', blank: false, updatedAt: 1, agentPreset: 'analyst', projection: null },
  ])
  assert.deepEqual(partitioned.pending.map(x => x.id), ['s1'])
  assert.deepEqual(partitioned.other.map(x => x.id), ['s2'])

  const rtl = await loadRtl()
  const mkRow = (p: Partial<SessionSummary> & { readonly id: SessionId }): SessionSummary => ({
    displayTitle: p.title ?? '', running: false, retainedBy: {}, blank: false, updatedAt: 1, ...p,
  })
  const rows: readonly SessionSummary[] = [
    mkRow({ id: SessionId('s-pend'), title: '超长待识别研究标题', cwd: '/ws/a', projectionValues: { agentPreset: 'lead' } }),
    mkRow({ id: SessionId('s-chat'), title: '普通对话标题', cwd: '/ws/a', projectionValues: { agentPreset: 'analyst' } }),
  ]
  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: selectorHookOf(makeSessionListState({
      ids: rows.map(r => r.id),
      byId: { [SessionId('s-pend')]: rows[0]!, [SessionId('s-chat')]: rows[1]! },
    })),
  })))
  try {
    const pendingRow = view.container.querySelector('[data-sidebar-section="pending"] [data-row-key="session:s-pend"]')
    assert.ok(pendingRow !== null, 'BUG-743：无投影 lead 必须渲染进 pending 分组')
    assert.ok(pendingRow.querySelector('[title="超长待识别研究标题"]') !== null, 'BUG-736：侧栏行标题必须带 title 属性')
  } finally {
    rtl.cleanup()
  }
})

test('ResearchSidebarBrowser：点击 pending 回填为 idle 跌入 other 不炸开抽屉，F5 异步水合 other 仍展开，且单工作区隔离外部会话', async () => {
  const rtl = await loadRtl()
  const targetId = SessionId('s-pend-click')
  const makeSnap = (withIdleProj: boolean): SessionListState => makeSessionListState({
    ids: [targetId, SessionId('s-ext-smoke')],
    byId: {
      [targetId]: {
        id: targetId,
        title: '待识别变成普通对话',
        displayTitle: '待识别变成普通对话',
        running: false,
        blank: false,
        updatedAt: NOW - 1000,
        cwd: '/ws/a',
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: 'lead' },
      },
      [SessionId('s-ext-smoke')]: {
        id: SessionId('s-ext-smoke'),
        title: '外部 smoke 会话',
        displayTitle: '外部 smoke 会话',
        running: false,
        blank: false,
        updatedAt: NOW - 500,
        cwd: '/ws/smoke-ext',
        retainedBy: {},
        projectionValues: { agentPreset: 'lead' },
      },
    },
    projectionsBySession: withIdleProj
      ? {
        [targetId]: makeSessionProjectionSnapshot({
          values: {
            researchRun: {
              schemaVersion: 1,
              slug: null,
              phase: 'idle',
              hitlKind: null,
              deliveredPath: null,
              updatedAt: NOW,
            },
          },
        }),
      }
      : {},
  })

  let currentSnap = makeSnap(false)
  const listeners = new Set<() => void>()
  const useSessions: ResearchSidebarBrowserProps['useSessions'] = (sel) => {
    const snap = useSyncExternalStore(
      (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
      () => currentSnap,
    )
    return sel(snap)
  }
  const singleWs = makeWorkspacesSnapshot({
    items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'WS-A', path: '/ws/a', sessionIds: [targetId] })],
  })

  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions,
    useWorkspaces: selectorHookOf(singleWs),
  })))
  try {
    assert.equal(view.container.querySelector('[data-row-key="session:s-ext-smoke"]'), null, '单工作区必须隐藏未登记外部目录会话')
    assert.ok(view.container.querySelector('[data-sidebar-section="pending"] [data-row-key="session:s-pend-click"]') !== null)

    // 模拟点击后投影到达，将当前已选中会话从 pending 重分类为 other
    rtl.act(() => {
      currentSnap = makeSnap(true)
      for (const fn of listeners) fn()
    })
    assert.ok(view.container.querySelector('[data-sidebar-section="other"]') !== null)
    const otherToggle = view.container.querySelector('[data-row-key="overflow:other-chats"]')
    assert.equal(otherToggle?.getAttribute('aria-expanded'), 'false', '当前已选会话因重分类跌入 other 时不得突然炸开折叠抽屉')
  } finally {
    rtl.cleanup()
  }

  // F5 异步水合：首帧 sessions 为空（pending），随后加载且主视图选中 other 会话（retainedBy.mainView=1）→ 仍自动展开（守 BUG-518）
  const f5Id = SessionId('s-other-f5')
  let f5Snap: SessionListState = makeSessionListState({ phase: 'pending' })
  const f5Listeners = new Set<() => void>()
  const useF5Sessions: ResearchSidebarBrowserProps['useSessions'] = (sel) => {
    const snap = useSyncExternalStore(
      (fn) => { f5Listeners.add(fn); return () => { f5Listeners.delete(fn) } },
      () => f5Snap,
    )
    return sel(snap)
  }
  const f5View = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: useF5Sessions,
    useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
      items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'WS-A', path: '/ws/a', sessionIds: [f5Id] })],
    })),
  })))
  try {
    rtl.act(() => {
      f5Snap = makeSessionListState({
        ids: [f5Id],
        byId: {
          [f5Id]: {
            id: f5Id,
            title: 'F5 恢复的普通对话',
            displayTitle: 'F5 恢复的普通对话',
            running: false,
            blank: false,
            updatedAt: NOW - 1000,
            cwd: '/ws/a',
            retainedBy: { mainView: 1 },
            projectionValues: { agentPreset: 'analyst' },
          },
        },
      })
      for (const fn of f5Listeners) fn()
    })
    const f5Toggle = f5View.container.querySelector('[data-row-key="overflow:other-chats"]')
    assert.equal(f5Toggle?.getAttribute('aria-expanded'), 'true', 'F5 异步加载恢复选中 other 会话仍应自动展开抽屉（BUG-518）')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-09：BUG-772 — 终稿不在盘时顶栏胶囊显「终稿缺失」、书架退回其他对话、首屏最近 Run 不提供打开终稿；读失败 unknown 保持现状。
test('BUG-772 终稿缺失三面一致：顶栏胶囊、书架与首屏最近 Run 条不给死链，在盘/unknown 负控保原样', async () => {
  const rtl = await loadRtl()
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
  const { StartCard } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx')
  const { createFinalAvailabilityStore } = await import('../../../packages/deep-research-pack/src/client/contract/final-availability-store.ts')

  const T = 1_800_000_000_000
  const mkRow = (p: Partial<SessionSummary> & { readonly id: SessionId }): SessionSummary => ({
    displayTitle: p.title ?? '', running: false, retainedBy: {}, blank: false, updatedAt: T, ...p,
  })
  const deliveredEvents = [
    { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_gone/question.md' } } },
    { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: 'drt_gone/final/readable-v1.md' }] } },
    { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
  ]
  const follow = async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: deliveredEvents }
  }

  try {
    // 1) 胶囊：缺失 → 警示 + 进状态页；在盘 → 绿点直开；unreadable → unknown 保原样
    for (const [mode, tree, fileFaults, dict, expectLabel, expectStatus] of [
      ['missing', { drt_gone: { 'question.md': '# Q\n', final: { 'v1.md': '# V1\n' } } }, undefined, zh, zh.pillFinalMissing, 1],
      ['present', { drt_gone: { 'question.md': '# Q\n', final: { 'readable-v1.md': '# R1\n', 'v1.md': '# V1\n' } } }, undefined, en, en.pillDelivered, 0],
      ['unknown', { drt_gone: { 'question.md': '# Q\n', final: { 'readable-v1.md': '# R1\n' } } }, { 'drt_gone/final/readable-v1.md': 'unreadable' as const }, zh, zh.pillDelivered, 0],
    ] as const) {
      const { source } = makeMaliciousRunSource({ tree, ...(fileFaults !== undefined ? { fileFaults } : {}) })
      const finalAvailability = createFinalAvailabilityStore({ runSource: () => source })
      let statusClicks = 0
      const finalClicks: unknown[] = []
      const v = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
        sessionId: SessionId('s1'), t: makePackTranslator(dict), follow,
        openStatus: () => { statusClicks += 1 }, openFinal: (...a: unknown[]) => { finalClicks.push(a) },
        runSource: () => source, finalAvailability,
      })))
      await rtl.waitFor(() => {
        if (!(v.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(expectLabel)) throw new Error(`wait ${mode}`)
      })
      rtl.fireEvent.click(v.container.querySelector('[data-testid="research-header-pill"]')!)
      assert.equal(statusClicks, expectStatus, mode)
      assert.equal(finalClicks.length, expectStatus === 1 ? 0 : 1, mode)
      v.unmount()
    }

    // 2) 书架：s-gone 退回其他对话带 missing/warning，s-ok 与 s-unknown 留书架
    const okSrc = makeMaliciousRunSource({ tree: { drt_ok: { final: { 'v1.md': '# OK\n' } } } }).source
    const goneSrc = makeMaliciousRunSource({ tree: { drt_gone: { 'final.md': '# W\n' } } }).source
    const brokenSrc = makeMaliciousRunSource({ tree: {}, dirFaults: { drt_unknown: 'unreadable' } }).source
    const byId: Record<string, RunSource> = { 's-ok': okSrc, 's-gone': goneSrc, 's-unknown': brokenSrc }
    const avail = createFinalAvailabilityStore({ runSource: sid => byId[sid] ?? brokenSrc })
    const proj = (slug: string, deliveredPath: string): SessionProjectionSnapshot => makeSessionProjectionSnapshot({
      values: { researchRun: { schemaVersion: 1, slug, phase: 'delivered', hitlKind: null, deliveredPath, updatedAt: T } },
    })
    const rows = [
      mkRow({ id: SessionId('s-ok'), title: '在盘报告', cwd: '/ws/a' }),
      mkRow({ id: SessionId('s-gone'), title: '缺失报告', cwd: '/ws/a' }),
      mkRow({ id: SessionId('s-unknown'), title: '未知报告', cwd: '/ws/a' }),
    ]
    const opened: string[] = []
    const finalized: unknown[] = []
    const sb = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: selectorHookOf(makeSessionListState({
        ids: rows.map(r => r.id),
        byId: { [SessionId('s-ok')]: rows[0]!, [SessionId('s-gone')]: rows[1]!, [SessionId('s-unknown')]: rows[2]! },
        projectionsBySession: {
          [SessionId('s-ok')]: proj('ok', 'drt_ok/final/v1.md'),
          [SessionId('s-gone')]: proj('gone', 'drt_gone/final/v1.md'),
          [SessionId('s-unknown')]: proj('unknown', 'drt_unknown/final/v1.md'),
        },
      })),
      finalAvailability: avail,
      openSession: (id: SessionId) => { opened.push(id) },
      openSessionFinal: (id: SessionId, p: string) => { finalized.push([id, p]) },
    })))
    await rtl.waitFor(() => {
      if (sb.container.querySelector('[data-sidebar-section="delivered"] [data-row-key="session:s-gone"]') !== null) throw new Error('wait gone exit')
    })
    assert.ok(sb.container.querySelector('[data-sidebar-section="delivered"] [data-row-key="session:s-ok"]') !== null)
    assert.ok(sb.container.querySelector('[data-sidebar-section="delivered"] [data-row-key="session:s-unknown"]') !== null)
    rtl.fireEvent.click(sb.container.querySelector('[data-row-key="overflow:other-chats"]')!)
    const goneRow = sb.container.querySelector('[data-row-key="session:s-gone"]')!
    assert.equal(goneRow.getAttribute('data-research-final'), 'missing')
    rtl.fireEvent.click(goneRow)
    assert.deepEqual(opened, ['s-gone'])
    rtl.fireEvent.click(sb.container.querySelector('[data-sidebar-section="delivered"] [data-row-key="session:s-ok"]')!)
    assert.deepEqual(finalized, [['s-ok', 'drt_ok/final/v1.md']])
    sb.unmount()

    // 3) 首屏最近 Run 条：缺失不给打开终稿，点击进会话
    const scOpened: string[] = []
    const scFinal: unknown[] = []
    const scRow = mkRow({
      id: SessionId('s-gone'), title: '缺失报告', cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'gone', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_gone/final/v1.md', updatedAt: T } },
    })
    const sc = rtl.render(createElement(StartCard, makeStartCardProps({
      sessionId: SessionId('s-home'), workspaceTitle: 'WS', workspacePath: '/ws/a',
      listDir: async () => [], hasUserMessage: async () => false, chooseWorkspace: async () => {},
      useSessions: selectorHookOf(makeSessionListState({
        ids: [SessionId('s-gone')], byId: { [SessionId('s-gone')]: scRow },
      })),
      openSession: (id: SessionId) => { scOpened.push(id) }, openSessionFinal: (id: SessionId, p: string) => { scFinal.push([id, p]) },
      finalAvailability: createFinalAvailabilityStore({ runSource: () => goneSrc }), t: makePackTranslator(zh),
    })))
    await rtl.waitFor(() => {
      if (sc.container.querySelector('[data-recent-slug="gone"]')?.getAttribute('data-recent-final') !== 'missing') throw new Error('wait start missing')
    })
    rtl.fireEvent.click(sc.container.querySelector('[data-recent-slug="gone"]')!)
    assert.deepEqual(scOpened, ['s-gone'])
    assert.equal(scFinal.length, 0)
    sc.unmount()
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-06：BUG-646 / BUG-664 — session.new 接管、无参重入防递归与非 LIFO 卸载安全。
test('BUG-646 / BUG-664 installSessionNewOwnership：裸 startSession 归研究侧、undefined 零无限递归且非 LIFO 卸载安全', async () => {
  const { installSessionNewOwnership } = await import('../../../packages/deep-research-pack/src/client/contract/session-start-ownership.ts')
  const { createWorkspaceBoot } = await import('../../../packages/deep-research-pack/src/client/contract/workspace-boot.ts')
  const calls: Array<[string | undefined, unknown]> = []
  const uiWs = { startSession: (wsId?: string, opts?: unknown) => { calls.push([wsId, opts]) } }
  let researchStarts = 0
  createWorkspaceBoot({
    workspaces: { list: { getSnapshot: () => ({ phase: 'ready', items: [] }) }, create: async () => ({ workspaceId: 'w' }) },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: {} }) } },
    uiWorkspace: { ...uiWs, openSession: () => {}, pickDirectory: async () => null },
    storage: { getItem: () => null, setItem: () => {} },
  })
  const dispose = installSessionNewOwnership(uiWs, () => { researchStarts += 1; uiWs.startSession(undefined, { agentPreset: 'lead', prompt: 'hello' }) })
  uiWs.startSession()
  assert.equal(researchStarts, 1)
  assert.deepEqual(calls, [[undefined, { agentPreset: 'lead', prompt: 'hello' }]])
  uiWs.startSession('ws-1', { agentPreset: 'lead' })
  assert.deepEqual(calls.at(-1), ['ws-1', { agentPreset: 'lead' }])

  // 非 LIFO 卸载后不得再拦截
  const wrapped = uiWs.startSession
  const pluginBCalls: unknown[] = []
  uiWs.startSession = (w, o) => { pluginBCalls.push([w, o]); wrapped(w, o) }
  dispose()
  uiWs.startSession(undefined, { source: 'plugin-b' })
  assert.equal(researchStarts, 1)
  assert.equal(pluginBCalls.length, 1)
  assert.deepEqual(calls.at(-1), [undefined, { source: 'plugin-b' }])
})

// 负例留证 2026-12-06：BUG-649 / BUG-650 / BUG-660 / BUG-676 / BUG-677 / BUG-678 — Hub 离场守卫全通道覆盖与折叠侧栏 Toast。
test('BUG-649 / BUG-650 / BUG-660 / BUG-676 / BUG-677 / BUG-678 侧栏与右栏离场守卫全通道及折叠 Toast', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { flushUi } = await import('../client-dom-helpers.ts')

  let allowLeave = false; let guardCalls = 0; let chooseCalls = 0
  const archived: string[] = []
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub', 'other-panel'],
    initialPanelId: 'deep-research-hub',
    sessions: { phase: 'ready', ids: [SessionId('s-main')], byId: { [SessionId('s-main')]: { id: SessionId('s-main'), cwd: '/ws/a', retainedBy: { mainView: 1 } } }, projectionsBySession: {} },
    workspaces: { phase: 'ready', items: [{ workspaceId: 'wa', title: 'A', path: '/ws/a', sessionIds: ['s-main'] }, { workspaceId: 'wb', title: 'B', path: '/ws/b', sessionIds: [] }] },
    uiWorkspace: { archiveSession: async (sid: SessionId) => { archived.push(sid) } },
    shortcuts: [makeShortcutEntry('workspace.add', 'KeyO', ['alt', 'meta'], [], '')],
  })
  const rtl = await loadRtl()
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {}, openSession: () => {}, openSessionFinal: () => {}, backToChat: () => true,
      renameSession: async () => {}, sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => { chooseCalls += 1 },
      canLeaveActivePanel: () => { guardCalls += 1; return allowLeave },
      t: makeTranslator(zh),
    })
    await Promise.resolve()
    const wsInjected = readWorkspaceInjected(bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0])
    const shellInjected = readShellInjected(bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0])

    // BUG-649 / BUG-650 / BUG-660 / BUG-676 拒绝态
    wsInjected.onSelectWorkspacePath('/ws/b')
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), null)
    shellInjected.selectPanel(brandString<MainPanelId>('other-panel'))
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, 'deep-research-hub')
    await assert.rejects(() => wsInjected.archiveSession(SessionId('s-main')), /保存|Method|blocked/i)
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['alt', 'meta']), true)
    assert.equal(chooseCalls, 0)

    // BUG-650 openMember 门控
    const openedMembers: unknown[] = []
    let allowMember = false
    const nav = createRightbarNav(
      { openResource: () => {}, mounted: { getSnapshot: () => undefined }, isExpanded: () => true, toggleExpanded: () => {} },
      { openSession: (t: unknown) => { openedMembers.push(t) } },
      () => {}, () => allowMember,
    )
    nav.openMember(SessionId('ses_lead'), SessionId('ses_scout'))
    assert.equal(openedMembers.length, 0)
    allowMember = true
    nav.openMember(SessionId('ses_lead'), SessionId('ses_scout'))
    assert.equal(openedMembers.length, 1)

    // BUG-677 切工作区只问一次守卫 + 外部删工作区不弹确认并清零
    allowLeave = true; guardCalls = 0
    let wsItems: WorkspaceView[] = [
      makeWorkspaceView({ workspaceId: makeWorkspaceId('wa'), title: 'A', path: '/ws/a', sessionIds: [] }),
      makeWorkspaceView({ workspaceId: makeWorkspaceId('wb'), title: 'B', path: '/ws/b', sessionIds: [] }),
    ]
    let currentNotice: { seq: number; message: string } | null = null
    const mkProps = (wide: boolean) => makeBrowserProps({
      wide,
      useWorkspaces: selectorHookOf(makeWorkspaceSnapshot({ items: wsItems })),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: brandString<MainPanelId>('deep-research-hub') }),
      useSelectedWorkspacePath: <T>(sel: (p: string | null) => T): T => sel(wsInjected.hooks.selectedWorkspacePath.getSnapshot()),
      onSelectWorkspacePath: (...args: Parameters<typeof wsInjected.onSelectWorkspacePath>) => {
        wsInjected.onSelectWorkspacePath(...args)
      },
      onReconcileWorkspacePath: (...args: Parameters<typeof wsInjected.onReconcileWorkspacePath>) => {
        wsInjected.onReconcileWorkspacePath(...args)
      },
      guardLeave: (...args: Parameters<typeof wsInjected.guardLeave>) => wsInjected.guardLeave(...args),
      useActionNotices: <T>(sel: (n: { readonly seq: number; readonly message: string } | null) => T): T => sel(currentNotice),
    })
    const view = rtl.render(createElement(ResearchSidebarBrowser, mkProps(true)))
    rtl.fireEvent.click(view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')!)
    await flushUi(rtl.act, 2)
    rtl.fireEvent.click([...document.body.querySelectorAll('[role="menuitem"]')].find(el => el.textContent === 'B')!)
    await flushUi(rtl.act, 2)
    assert.equal(guardCalls, 1)
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), '/ws/b')

    guardCalls = 0; allowLeave = false
    wsItems = [wsItems[0]!]
    view.rerender(createElement(ResearchSidebarBrowser, mkProps(true)))
    await flushUi(rtl.act, 3)
    assert.equal(guardCalls, 0)
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), null)

    // BUG-678 折叠态 Toast 不回放到展开态 noticeBar
    view.rerender(createElement(ResearchSidebarBrowser, mkProps(false)))
    currentNotice = { seq: 1, message: '请先返回对话再使用该快捷键' }
    view.rerender(createElement(ResearchSidebarBrowser, mkProps(false)))
    await flushUi(rtl.act, 3)
    assert.ok((document.body.querySelector('[role="alert"]')?.textContent ?? '').includes('请先返回对话'))
    view.rerender(createElement(ResearchSidebarBrowser, mkProps(true)))
    await flushUi(rtl.act, 2)
    assert.equal(view.container.querySelector('[data-testid="research-sidebar-notice-dismiss"]'), null)

    // 放行态验证
    allowLeave = true
    shellInjected.selectPanel(brandString<MainPanelId>('other-panel'))
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, 'other-panel')
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['alt', 'meta']), true)
    assert.equal(chooseCalls, 1)
    await wsInjected.archiveSession(SessionId('s-main'))
    assert.deepEqual(archived, ['s-main'])
  } finally { rtl.cleanup(); await bench.dispose() }
})
