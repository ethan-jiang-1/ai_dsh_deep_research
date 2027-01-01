// sidebar-test-helpers.ts — Shared runtime-checked slot readers and typed prop builders for tests/cockpit/client/sidebar/*.spec.ts.
import assert from 'node:assert/strict'
import { createElement, type ReactNode } from 'react'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionProjectionSnapshot, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId, WorkspaceSnapshot, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { MainPanelId, PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { SidebarPanelMetadata } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsLocale, SnapshotSelectorHook, StoredEntry } from '@deepseek-ai/dsh-client-ui-slots/client'
import { makeTranslator } from '../../client-dom-helpers.ts'
import type { ShortcutModifierName } from '../../dsh-client-bench-helpers.ts'
import { zh, en } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import type { ResearchHeaderLeadingProps, ResearchSidebarShellProps } from '../../../../packages/deep-research-pack/src/client/sidebar/index.ts'
import type { ResearchSidebarBrowserProps } from '../../../../packages/deep-research-pack/src/client/sidebar/index.ts'
import { makeGlobalStandardProps } from '../../client-fixture-helpers.ts'

export function readObjectProp(obj: object, key: string): object {
  const value: unknown = Reflect.get(obj, key)
  assert.ok(typeof value === 'object' && value !== null, `slot inject field ${key} must be an object`)
  return value
}

export function readFnProp(obj: object, key: string): (...args: unknown[]) => unknown {
  const value: unknown = Reflect.get(obj, key)
  if (typeof value !== 'function') throw new Error(`slot inject field ${key} must be a function`)
  return (...args: unknown[]) => {
    const out: unknown = Reflect.apply(value, obj, args)
    return out
  }
}

export function readRawSlotInjected(entry: StoredEntry | undefined): object {
  assert.ok(entry !== undefined, 'slot entry must be registered')
  assert.ok(typeof entry.inject === 'function', 'slot entry must declare inject()')
  const injected: unknown = entry.inject()
  assert.ok(typeof injected === 'object' && injected !== null, 'slot entry inject() must return an object')
  return injected
}

export interface ObservableShape {
  getSnapshot(): unknown
  subscribe(listener: () => void): () => void
}

export function readObservableProp(hooks: object, key: string): ObservableShape {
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

export function readNoticeSnapshot(obs: ObservableShape): { readonly seq: number; readonly message: string } | null {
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

export function readNumberSnapshot(obs: ObservableShape): number {
  const value = obs.getSnapshot()
  if (typeof value !== 'number') throw new Error('expected numeric observable snapshot')
  return value
}

export function readNullableStringSnapshot(obs: ObservableShape): string | null {
  const value = obs.getSnapshot()
  assert.ok(value === null || typeof value === 'string')
  return value
}

export function readWorkspaceInjected(entry: StoredEntry | undefined) {
  const raw = readRawSlotInjected(entry)
  const hooks = readObjectProp(raw, 'hooks')
  const promoteSession = readFnProp(raw, 'promoteSession')
  const archiveSession = readFnProp(raw, 'archiveSession')
  const onSelectWorkspacePath = readFnProp(raw, 'onSelectWorkspacePath')
  const onReconcileWorkspacePath = readFnProp(raw, 'onReconcileWorkspacePath')
  const guardLeave = readFnProp(raw, 'guardLeave')
  const noticeObs = readObservableProp(hooks, 'actionNotices')
  const renameObs = readObservableProp(hooks, 'renameRequests')
  const archiveObs = readObservableProp(hooks, 'archiveRequests')
  const selectedObs = readObservableProp(hooks, 'selectedWorkspacePath')
  const focusArchivesObs = readObservableProp(hooks, 'focusArchivesRequests')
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
      focusArchivesRequests: {
        getSnapshot: () => readNumberSnapshot(focusArchivesObs),
        subscribe: (listener: () => void) => focusArchivesObs.subscribe(listener),
      },
    },
  }
}

export function readShellInjected(entry: StoredEntry | undefined) {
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

export function readLeadingInjected(entry: StoredEntry | undefined) {
  const raw = readRawSlotInjected(entry)
  const startResearch = readFnProp(raw, 'startResearch')
  return {
    startResearch: () => { startResearch() },
  }
}

export function wrapTranslator(table: Readonly<Record<string, string>>): PropsLocale<'deepResearchPack'>['t'] {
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

export function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

export interface ShellRenderSlotOpts {
  readonly children?: ReactNode | undefined
  readonly fallback?: ReactNode | undefined
  readonly only?: string | undefined
  readonly entryKey?: string | undefined
  readonly hookContext?: unknown
}

export type ShellRenderSlotFn = (
  name: string,
  owner: { readonly wide?: boolean | undefined },
  opts?: ShellRenderSlotOpts,
) => ReactNode

export interface ShellPropsOverrides extends Omit<Partial<ResearchSidebarShellProps>, 'renderSlot' | 'renderFactorySlot'> {
  readonly renderSlot?: ShellRenderSlotFn | undefined
  readonly renderFactorySlot?: ((name: string, owner: object) => ReactNode) | undefined
}

export function makeShellProps(overrides: ShellPropsOverrides = {}): ResearchSidebarShellProps {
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

export function makeHeaderLeadingProps(overrides: Partial<ResearchHeaderLeadingProps> = {}): ResearchHeaderLeadingProps {
  return {
    ...makeGlobalStandardProps(),
    toggleSidebar: () => {},
    startResearch: () => {},
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    t: tZh,
    ...overrides,
  }
}

export function makeShortcutEntry(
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

export const tZh = wrapTranslator(zh)
export const tEn = wrapTranslator(en)

export const NOW = Date.now()
export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR

export function makeSessionSummary(partial: Partial<SessionSummary> & { readonly id: SessionId }): SessionSummary {
  return {
    displayTitle: partial.title ?? '',
    running: false,
    retainedBy: {},
    blank: false,
    updatedAt: NOW,
    ...partial,
  }
}

export function makeSessionsState(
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

export function makeWorkspaceItem(partial: {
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
    defaultEnvironmentId: brandString<WorkspaceView['defaultEnvironmentId']>('env-1'),
    createdAt: '',
    updatedAt: '',
  }
}

export function makeWorkspacesSnapshot(partial: Partial<WorkspaceSnapshot> & Pick<WorkspaceSnapshot, 'items'>): WorkspaceSnapshot {
  return {
    archivedSessionIds: [],
    pinnedSessionIds: [],
    state: 'idle',
    phase: 'ready',
    error: null,
    ...partial,
  }
}

export function makeBrowserProps(overrides: Partial<ResearchSidebarBrowserProps> = {}): ResearchSidebarBrowserProps {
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
    collapsed: false,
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
