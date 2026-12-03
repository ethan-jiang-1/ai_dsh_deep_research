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
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { resolveSlotLabel, type HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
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

const EMPTY_SHORTCUTS_SNAPSHOT: HostObservable<readonly ShortcutCatalogEntry[]> = {
  getSnapshot: () => [],
  subscribe: () => () => {},
}

export interface RegisterResearchSidebarDeps {
  readonly startResearch: () => void
  readonly openSession: (sessionId: SessionId) => void
  readonly openSessionFinal: (sessionId: SessionId, path: string) => void
  readonly backToChat: () => void
  readonly renameSession: (sessionId: SessionId, title: string) => Promise<void>
  readonly sendInstruction: (sessionId: SessionId, text: string) => Promise<unknown>
  readonly chooseWorkspace: () => Promise<void>
  readonly t: (key: DeepResearchPackLocaleKey, params?: Record<string, string>) => string
}

/** 挂载研究侧栏薄壳（替代 `ui-sidebar`）与参谋台列表（`sidebar.workspaces` `priority: -1`）。 */
export function registerResearchSidebar(
  scoped: ClientContext,
  deps: RegisterResearchSidebarDeps,
): void {
  const layout = scoped.layout
  const sidebarPanels = createLocalSnapshot<readonly SidebarPanelMetadata[]>([])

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

  scoped.effect(() => scoped.slots.subscribe(RESEARCH_HUB_PANEL_SLOT, syncSidebarPanels), 'deep-research-pack: sidebar panel list sync')
  scoped.effect(() => scoped.locale.subscribe(syncSidebarPanels), 'deep-research-pack: sidebar panel locale sync')

  const shortcutsSnapshot = (): HostObservable<readonly ShortcutCatalogEntry[]> =>
    (scoped.get('shortcuts') as { readonly catalog?: HostObservable<readonly ShortcutCatalogEntry[]> } | undefined)?.catalog
    ?? EMPTY_SHORTCUTS_SNAPSHOT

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
      startResearch: deps.startResearch,
      toggleSidebar: () => { layout.toggleSidebar() },
      selectPanel: (id: MainPanelId) => { layout.selectPanel(id) },
      hooks: { panels: sidebarPanels, shortcuts: shortcutsSnapshot() },
    }),
  }, ResearchSidebarShell)), 'deep-research-pack: research sidebar shell')

  scoped.effect(() => scoped.slots.inject(RESEARCH_SHELL_LEADING_SLOT, () => scoped.slots.register({
    name: RESEARCH_SHELL_LEADING_SLOT,
    locale: 'deepResearchPack',
    inject: () => ({
      startResearch: deps.startResearch,
      toggleSidebar: () => { layout.toggleSidebar() },
      hooks: { shortcuts: shortcutsSnapshot() },
    }),
  }, ResearchHeaderLeading)), 'deep-research-pack: research shell leading controls')

  const uiWorkspaceActions = (scoped as unknown as {
    uiWorkspace: {
      pinSession(sessionId: SessionId): Promise<void>
      unpinSession(sessionId: SessionId): Promise<void>
      archiveSession(sessionId: SessionId, options?: { readonly stopActivity?: boolean }): Promise<void>
    }
  }).uiWorkspace

  scoped.effect(() => scoped.slots.inject(RESEARCH_SIDEBAR_WORKSPACES_SLOT, () => scoped.slots.register({
    name: RESEARCH_SIDEBAR_WORKSPACES_SLOT,
    priority: -1,
    locale: 'deepResearchPack',
    inject: () => ({
      openSession: deps.openSession,
      openSessionFinal: deps.openSessionFinal,
      backToChat: deps.backToChat,
      pinSession: (sessionId: SessionId) => uiWorkspaceActions.pinSession(sessionId),
      unpinSession: (sessionId: SessionId) => uiWorkspaceActions.unpinSession(sessionId),
      archiveSession: (sessionId: SessionId) => uiWorkspaceActions.archiveSession(sessionId),
      renameSession: deps.renameSession,
      promoteSession: async (sessionId: SessionId) => {
        deps.backToChat()
        deps.openSession(sessionId)
        await deps.sendInstruction(sessionId, deps.t('sidebarPromotePrompt'))
      },
      chooseWorkspace: deps.chooseWorkspace,
    }),
  }, ResearchSidebarBrowser)), 'deep-research-pack: research sidebar browser')

  syncSidebarPanels()
}
