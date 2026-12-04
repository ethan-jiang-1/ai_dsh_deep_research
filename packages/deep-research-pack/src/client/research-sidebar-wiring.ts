/**
 * research-sidebar-wiring.ts —— 左侧栏研究薄壳（`sidebar` + `shell.leading`）与参谋台列表（`sidebar.workspaces`）装配器。
 *
 * 从客户端装配入口拆出，保持入口精炼；所有槽位注册与订阅全部包裹在 `scoped.effect` 内，
 * 满足 DSH HMR-safety 与 `client-keys` 单一正本纪律。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SidebarPanelMetadata } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { ShortcutCatalogEntry, ShortcutFixedInput, ShortcutGesture, Shortcuts } from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { resolveSlotLabel, type HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import { errorDetailOf } from '../lib/shared/error-detail.ts'
import {
  RESEARCH_BRAND_MARK_SLOT,
  RESEARCH_BRAND_NAME_SLOT,
  RESEARCH_HUB_PANEL_SLOT,
  RESEARCH_SHELL_LEADING_SLOT,
  RESEARCH_SIDEBAR_FOOTER_ACTION_SLOT,
  RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT,
  RESEARCH_SIDEBAR_SETTINGS_SLOT,
  RESEARCH_SIDEBAR_SLOT,
  RESEARCH_SIDEBAR_TOGGLE_BADGE_SLOT,
  RESEARCH_SIDEBAR_WORKSPACES_SLOT,
} from './keys.ts'
import { ResearchHeaderLeading, ResearchSidebarShell } from './ResearchSidebarShell.tsx'
import { ResearchSidebarBrowser } from './ResearchSidebarBrowser.tsx'
import type { DeepResearchPackLocaleKey } from './locales.ts'

function createLocalSnapshot<T>(initial: T): HostObservable<T> & { set(next: T): void } {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next: T) {
      current = next
      for (const listener of listeners) listener()
    },
  }
}

/** 判定物理键盘手势是否命中已规范化的 DSH 快捷键绑定（复用 `ctx.shortcuts.catalog` 有效键位）。 */
export function matchesNormalizedBinding(
  gesture: Pick<ShortcutGesture, 'code' | 'control' | 'alt' | 'shift' | 'meta'>,
  binding: { readonly code: string; readonly secondCode?: string | undefined; readonly modifiers: readonly string[] },
): boolean {
  if (binding.secondCode !== undefined || gesture.code !== binding.code) return false
  return gesture.control === binding.modifiers.includes('control')
    && gesture.alt === binding.modifiers.includes('alt')
    && gesture.shift === binding.modifiers.includes('shift')
    && gesture.meta === binding.modifiers.includes('meta')
}

function matchCatalogShortcut(
  gesture: Pick<ShortcutGesture, 'code' | 'control' | 'alt' | 'shift' | 'meta'>,
  catalog: readonly ShortcutCatalogEntry[] | undefined,
  commandId: string,
): boolean {
  if (catalog === undefined) return false
  const entry = catalog.find((row) => row.id === commandId)
  if (entry?.binding === null || entry?.binding === undefined) return false
  if (entry.issue !== null || entry.conflicts.length > 0) return false
  return matchesNormalizedBinding(gesture, entry.binding)
}

export interface RegisterResearchSidebarDeps {
  readonly startResearch: (preferredCwd?: string, prompt?: string) => void
  readonly openSession: (sessionId: SessionId) => void
  readonly openSessionFinal: (sessionId: SessionId, path: string) => void
  readonly backToChat: () => boolean | void
  readonly renameSession: (sessionId: SessionId, title: string) => Promise<void>
  readonly ensureSessionReady?: (sessionId: SessionId) => Promise<void>
  readonly sendInstruction: (sessionId: SessionId, text: string) => Promise<{ readonly ok: boolean; readonly detail?: string }>
  readonly chooseWorkspace: () => Promise<void>
  readonly t: (key: DeepResearchPackLocaleKey, params?: Record<string, string>) => string
}

interface SidebarSessionRecordLike {
  readonly id: SessionId
  readonly title?: string
  readonly displayTitle?: string
  readonly blank?: boolean
  readonly cwd?: string
  readonly retainedBy?: { readonly mainView?: number }
  readonly projectionValues?: { readonly agentPreset?: unknown }
}

interface SidebarSessionsServiceLike {
  readonly list?: HostObservable<{
    readonly ids: readonly SessionId[]
    readonly byId: Readonly<Record<string, SidebarSessionRecordLike | undefined>>
    readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly agentPreset?: unknown } } | undefined>>
  }>
}

/** 挂载研究侧栏薄壳（替代 `ui-sidebar`）与参谋台列表（`sidebar.workspaces` `priority: -1`）。 */
export function registerResearchSidebar(
  scoped: ClientContext,
  deps: RegisterResearchSidebarDeps,
): { readonly selectedWorkspacePath: HostObservable<string | null> } {
  const layout = scoped.layout
  const sidebarPanels = createLocalSnapshot<readonly SidebarPanelMetadata[]>([])
  const unpinnedPanels = createLocalSnapshot<readonly string[]>([])
  const entryActions = createLocalSnapshot<boolean>(
    scoped.slots.entriesOfSlot(RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT).length > 0,
  )

  const syncSidebarPanels = (): void => {
    const next = scoped.slots.entriesOfSlot(RESEARCH_HUB_PANEL_SLOT).map(({ options }) => {
      const id = options.id as MainPanelId
      return { id, order: options.order ?? 0, label: resolveSlotLabel(options.label) ?? id }
    }).sort((a, b) => a.order - b.order)
    const prev = sidebarPanels.getSnapshot()
    if (prev.length === next.length && prev.every((panel, idx) => {
      const cand = next[idx]
      return cand !== undefined && panel.id === cand.id && panel.order === cand.order && panel.label === cand.label
    })) return
    sidebarPanels.set(next)
  }

  const syncEntryActions = (): void => {
    const hasActions = scoped.slots.entriesOfSlot(RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT).length > 0
    if (entryActions.getSnapshot() !== hasActions) entryActions.set(hasActions)
  }

  scoped.effect(() => scoped.slots.subscribe(RESEARCH_HUB_PANEL_SLOT, syncSidebarPanels), 'deep-research-pack: sidebar panel list sync')
  scoped.effect(() => scoped.slots.subscribe(RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT, syncEntryActions), 'deep-research-pack: sidebar panel actions sync')
  scoped.effect(() => scoped.locale.subscribe(syncSidebarPanels), 'deep-research-pack: sidebar panel locale sync')

  const shortcutsObservable = createLocalSnapshot<readonly ShortcutCatalogEntry[]>([])
  const searchRequests = createLocalSnapshot(0)
  const renameRequests = createLocalSnapshot(0)
  const archiveRequests = createLocalSnapshot(0)
  const selectedWorkspacePath = createLocalSnapshot<string | null>(null)
  const actionNotices = createLocalSnapshot<{ readonly seq: number; readonly message: string } | null>(null)
  let currentSessions: SidebarSessionsServiceLike | undefined
  ;(scoped as unknown as {
    inject(names: readonly string[], callback: (withSessions: ClientContext & { readonly sessions?: SidebarSessionsServiceLike }) => void): void
  }).inject(['sessions'], (withSessions) => {
    currentSessions = withSessions.sessions
    withSessions.effect(() => () => { currentSessions = undefined }, 'deep-research-pack: sidebar sessions snapshot ref')
  })

  const pushNotice = (message: string): void => {
    const prevSeq = actionNotices.getSnapshot()?.seq ?? 0
    actionNotices.set({ seq: prevSeq + 1, message })
  }
  const currentMainSession = (): SidebarSessionRecordLike | undefined => {
    const snap = currentSessions?.list?.getSnapshot()
    if (snap === undefined) return undefined
    for (const id of snap.ids) {
      const row = snap.byId[id]
      if (row !== undefined && (row.retainedBy?.mainView ?? 0) > 0) return row
    }
    return undefined
  }
  const isPanelActive = (): boolean => {
    const withPanelInfo = layout as {
      readonly panelInfo?: HostObservable<{ readonly activePanelId: MainPanelId | null }>
      readonly activePanelId?: HostObservable<MainPanelId | null>
    }
    const activePanelId = withPanelInfo.panelInfo?.getSnapshot?.()?.activePanelId
      ?? withPanelInfo.activePanelId?.getSnapshot?.()
      ?? null
    return activePanelId !== null && activePanelId !== undefined
  }

  ;(scoped as unknown as {
    inject(names: readonly string[], callback: (withShortcuts: ClientContext & { readonly shortcuts: Shortcuts }) => void): void
  }).inject(['shortcuts'], (withShortcuts) => {
    const svc = withShortcuts.shortcuts
    const catalog = svc.catalog
    if (catalog !== undefined) {
      const syncCatalog = (): void => { shortcutsObservable.set(catalog.getSnapshot()) }
      syncCatalog()
      withShortcuts.effect(() => {
        const off = catalog.subscribe(syncCatalog)
        return () => {
          off()
          shortcutsObservable.set([])
        }
      }, 'deep-research-pack: sidebar shortcuts catalog sync')
    }
    if (typeof svc.observeFixedInput !== 'function') return
    withShortcuts.effect(() => svc.observeFixedInput((input: ShortcutFixedInput) => {
      if (input.type !== 'keydown') return
      if (input.gesture.composing || input.gesture.defaultPrevented || input.gesture.repeat) return
      if (input.context.modal !== null || input.context.region === 'terminal') return
      const rows = svc.catalog?.getSnapshot()
      const panelActive = isPanelActive()
      if (matchCatalogShortcut(input.gesture, rows, 'session.new')) {
        input.consume()
        if (panelActive && deps.backToChat() === false) return
        deps.startResearch(selectedWorkspacePath.getSnapshot() ?? undefined)
        return
      }
      if (matchCatalogShortcut(input.gesture, rows, 'session.fork')) {
        if (panelActive && deps.backToChat() === false) {
          input.consume()
        }
        return
      }
      if (matchCatalogShortcut(input.gesture, rows, 'session.search')) {
        input.consume()
        searchRequests.set(searchRequests.getSnapshot() + 1)
        return
      }
      if (matchCatalogShortcut(input.gesture, rows, 'workspace.add')) {
        input.consume()
        void deps.chooseWorkspace().catch((cause: unknown) => {
          pushNotice(errorDetailOf(cause))
        })
        return
      }
      if (matchCatalogShortcut(input.gesture, rows, 'session.rename')) {
        if (panelActive) {
          input.consume()
          pushNotice(deps.t('sidebarShortcutInPanelNotice'))
          return
        }
        const target = currentMainSession()
        if (currentSessions?.list !== undefined && (target === undefined || target.blank === true)) return
        input.consume()
        renameRequests.set(renameRequests.getSnapshot() + 1)
        return
      }
      if (matchCatalogShortcut(input.gesture, rows, 'session.archive')) {
        if (panelActive) {
          input.consume()
          pushNotice(deps.t('sidebarShortcutInPanelNotice'))
          return
        }
        const target = currentMainSession()
        if (currentSessions?.list !== undefined && (target === undefined || target.blank === true)) return
        input.consume()
        archiveRequests.set(archiveRequests.getSnapshot() + 1)
      }
    }), 'deep-research-pack: sidebar shortcuts handoff')
  })

  const setPinnedPanel = (id: string, pinned: boolean): void => {
    const current = unpinnedPanels.getSnapshot()
    if (pinned) {
      if (current.includes(id)) unpinnedPanels.set(current.filter((item) => item !== id))
    } else if (!current.includes(id)) {
      unpinnedPanels.set([...current, id])
    }
  }

  scoped.effect(() => scoped.slots.inject(RESEARCH_SIDEBAR_SLOT, () => scoped.slots.register({
    name: RESEARCH_SIDEBAR_SLOT,
    locale: 'deepResearchPack',
    children: {
      [RESEARCH_BRAND_MARK_SLOT]: { kind: 'single', scope: 'root' },
      [RESEARCH_BRAND_NAME_SLOT]: { kind: 'single', scope: 'root' },
      [RESEARCH_SIDEBAR_TOGGLE_BADGE_SLOT]: { kind: 'single', scope: 'root' },
      [RESEARCH_HUB_PANEL_SLOT]: { kind: 'list', scope: 'root' },
      [RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT]: { kind: 'list', scope: 'root' },
      [RESEARCH_SIDEBAR_WORKSPACES_SLOT]: { kind: 'single', scope: 'root' },
      [RESEARCH_SIDEBAR_SETTINGS_SLOT]: { kind: 'single', scope: 'root' },
      [RESEARCH_SIDEBAR_FOOTER_ACTION_SLOT]: { kind: 'list', scope: 'root' },
    },
    inject: () => ({
      startResearch: () => { deps.startResearch(selectedWorkspacePath.getSnapshot() ?? undefined) },
      toggleSidebar: () => { layout.toggleSidebar() },
      selectPanel: (id: MainPanelId) => { layout.selectPanel(id) },
      setPinned: setPinnedPanel,
      hooks: {
        panels: sidebarPanels,
        shortcuts: shortcutsObservable,
        entryPins: unpinnedPanels,
        entryActions,
      },
    }),
  }, ResearchSidebarShell)), 'deep-research-pack: research sidebar shell')

  scoped.effect(() => scoped.slots.inject(RESEARCH_SHELL_LEADING_SLOT, () => scoped.slots.register({
    name: RESEARCH_SHELL_LEADING_SLOT,
    locale: 'deepResearchPack',
    inject: () => ({
      startResearch: () => { deps.startResearch(selectedWorkspacePath.getSnapshot() ?? undefined) },
      toggleSidebar: () => { layout.toggleSidebar() },
      hooks: { shortcuts: shortcutsObservable },
    }),
  }, ResearchHeaderLeading)), 'deep-research-pack: research shell leading controls')

  const uiWorkspaceActions = (scoped as unknown as {
    uiWorkspace: {
      pinSession(sessionId: SessionId): Promise<void>
      unpinSession(sessionId: SessionId): Promise<void>
      archiveSession(sessionId: SessionId, options?: { readonly stopActivity?: boolean }): Promise<void>
      unarchiveSession?(sessionId: SessionId): Promise<void>
    }
  }).uiWorkspace

  scoped.effect(() => scoped.slots.inject(RESEARCH_SIDEBAR_WORKSPACES_SLOT, () => scoped.slots.register({
    name: RESEARCH_SIDEBAR_WORKSPACES_SLOT,
    priority: -1,
    locale: 'deepResearchPack',
    inject: () => ({
      openSession: deps.openSession,
      openSessionFinal: deps.openSessionFinal,
      backToChat: () => deps.backToChat() !== false,
      onArchivedCurrent: (preferredCwd?: string) => { deps.startResearch(preferredCwd) },
      pinSession: (sessionId: SessionId) => uiWorkspaceActions.pinSession(sessionId),
      unpinSession: (sessionId: SessionId) => uiWorkspaceActions.unpinSession(sessionId),
      archiveSession: (sessionId: SessionId, options?: { readonly stopActivity?: boolean }) =>
        uiWorkspaceActions.archiveSession(sessionId, options),
      unarchiveSession: (sessionId: SessionId) =>
        typeof uiWorkspaceActions.unarchiveSession === 'function'
          ? uiWorkspaceActions.unarchiveSession(sessionId)
          : Promise.resolve(),
      renameSession: deps.renameSession,
      promoteSession: async (sessionId: SessionId) => {
        if (deps.backToChat() === false) return
        const readMeta = (id: SessionId) => {
          const snap = currentSessions?.list?.getSnapshot()
          const row = snap?.byId[id]
          const livePreset = snap?.projectionsBySession?.[id]?.values?.agentPreset
          const presetRaw = livePreset ?? row?.projectionValues?.agentPreset
          const preset = typeof presetRaw === 'string' ? presetRaw : undefined
          return { row, preset }
        }
        const forkToLead = (row: ReturnType<typeof readMeta>['row'], role: string): void => {
          const title = (row?.title ?? row?.displayTitle ?? '').trim() || sessionId
          deps.startResearch(
            typeof row?.cwd === 'string' ? row.cwd : undefined,
            deps.t('sidebarPromoteFromOtherPrompt', { role, title }),
          )
        }
        const before = readMeta(sessionId)
        if (before.preset !== undefined && before.preset !== 'lead') {
          forkToLead(before.row, before.preset)
          return
        }
        deps.openSession(sessionId)
        if (deps.ensureSessionReady !== undefined) {
          await deps.ensureSessionReady(sessionId)
        }
        // BUG-562：冷会话在 open + ensureSessionReady 后才水合出真实 agentPreset，发送前二次校验防止误向非 Lead 会话投喂 Lead 指令。
        const after = readMeta(sessionId)
        if (after.preset !== undefined && after.preset !== 'lead') {
          forkToLead(after.row ?? before.row, after.preset)
          return
        }
        const res = await deps.sendInstruction(sessionId, deps.t('sidebarPromotePrompt'))
        if (!res.ok) throw new Error(res.detail || deps.t('unknownError'))
      },
      chooseWorkspace: deps.chooseWorkspace,
      onSelectWorkspacePath: (next: string | null) => { selectedWorkspacePath.set(next) },
      hooks: { searchRequests, renameRequests, archiveRequests, actionNotices, selectedWorkspacePath },
    }),
  }, ResearchSidebarBrowser)), 'deep-research-pack: research sidebar browser')

  syncSidebarPanels()
  syncEntryActions()
  return { selectedWorkspacePath }
}
