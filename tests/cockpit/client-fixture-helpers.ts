/**
 * client-fixture-helpers.ts — 零强转（zero cast）客户端类型化测试夹具构造器。
 *
 * 目标：替代散落在 40+ 份客户端测试里的本地局部类型强转助手，
 * 用完整合法的对象字面量与真实 vendor brand 构造器（`brandString`）装配夹具，
 * 零 `as any` / `as unknown` / `as { ... }` / `as never`。
 */
import { brandString } from '@deepseek-ai/dsh-brand'
import type {
  SessionListState,
  SessionProjectionSnapshot,
  SessionSnapshot,
  SessionSummary,
} from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionProjectionMap } from '@deepseek-ai/dsh-session-projection/types'
import type { WorkspaceSnapshot, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import {
  EMPTY_CONVERSATION_SNAPSHOT,
  type InputActions,
  type InputState,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PaneId, TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type {
  SidebarRightTabActions,
  SidebarRightTabInfo,
  SidebarRightTabNavigation,
} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {
  GlobalStandardProps,
  SessionStandardProps,
  SnapshotSelectorHook,
  TranslateNS,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import { zh } from '../../packages/deep-research-pack/src/client/locales.ts'
import type { JournalFrame, ResearchStatusTabProps } from '../../packages/deep-research-pack/src/client/contract/status-types.ts'
import type { ILayout, MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { TeamProjection, TeamTaskId, TeamTaskView } from '@deepseek-ai/dsh-agent-team/client'
import type { ResearchHeaderPillProps } from '../../packages/deep-research-pack/src/client/research-status/index.ts'
import type { ResearchEvidenceTabProps } from '../../packages/deep-research-pack/src/client/research-evidence/index.ts'
import type { ResearchFinalTabProps } from '../../packages/deep-research-pack/src/client/research-final/index.ts'
import type { ResearchGraphTabProps } from '../../packages/deep-research-pack/src/client/research-graph/types.ts'
import type { ResearchHubPanelProps } from '../../packages/deep-research-pack/src/client/research-hub/index.ts'
import type { ResearchGuideTabProps } from '../../packages/deep-research-pack/src/client/research-status/index.ts'
import type { ResearchSidebarBrowserProps } from '../../packages/deep-research-pack/src/client/sidebar/index.ts'
import type { StartCardProps } from '../../packages/deep-research-pack/src/client/start-and-chrome/index.ts'
import type { DefaultsSnapshot, DefaultsStore } from '../../packages/deep-research-pack/src/client/contract/defaults-contract.ts'
import type { FinalAvailabilityFacts, FinalAvailabilityStore } from '../../packages/deep-research-pack/src/client/contract/final-availability-store.ts'
import type { Entry, Outcome, Page, RunSource } from '../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { interpolate } from '../../packages/deep-research-pack/src/lib/shared/i18n.ts'

/** 构造合法 branded `PaneId`（零强转）。 */
function makePaneId(id = 'pane-1'): PaneId {
  return brandString<PaneId>(id)
}

/** 构造合法 branded `TabId`（零强转）。 */
export function makeTabId(id = 'tab-1'): TabId {
  return brandString<TabId>(id)
}

/** 构造合法 branded `WorkspaceId`（零强转）。 */
export function makeWorkspaceId(id = 'ws-1'): WorkspaceId {
  return brandString<WorkspaceId>(id)
}

/** 构造合法 `SessionId` 别名（复用 vendor 导出）。 */
export function makeSessionId(id = 'sess-1'): SessionId {
  return SessionId(id)
}

/** 构造最小合法 `SnapshotSelectorHook<T>`。 */
export function makeSelectorHook<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(selector: (state: T) => S): S => selector(value)
}

/** 构造与 DSH `TranslateNS<'deepResearchPack'>` 同形的翻译函数。 */
export function makePackTranslator(
  table: Readonly<Record<string, string>> = zh,
): TranslateNS<'deepResearchPack'> {
  return (key, params) => interpolate(table[key] ?? key, params)
}

/** 构造合法客户端 `SessionSummary`（默认值对应普通空闲会话）。 */
export function makeSessionSummary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  const id = overrides.id ?? makeSessionId('sess-1')
  return {
    id,
    displayTitle: overrides.displayTitle ?? String(id),
    running: overrides.running ?? false,
    retainedBy: overrides.retainedBy ?? {},
    blank: overrides.blank ?? false,
    updatedAt: overrides.updatedAt ?? 1_700_000_000_000,
    ...(overrides.title !== undefined ? { title: overrides.title } : {}),
    ...(overrides.cwd !== undefined ? { cwd: overrides.cwd } : {}),
    ...(overrides.parentId !== undefined ? { parentId: overrides.parentId } : {}),
    ...(overrides.origin !== undefined ? { origin: overrides.origin } : {}),
    ...(overrides.formatStatus !== undefined ? { formatStatus: overrides.formatStatus } : {}),
    ...(overrides.projectionValues !== undefined ? { projectionValues: overrides.projectionValues } : {}),
  }
}

/** 构造合法 `SessionProjectionSnapshot`。 */
export function makeSessionProjectionSnapshot(
  overrides: Partial<SessionProjectionSnapshot> = {},
): SessionProjectionSnapshot {
  return {
    values: {},
    state: 'ready',
    error: null,
    ...overrides,
  }
}

/** 构造合法 `SessionListState`。 */
export function makeSessionListState(
  overrides: Partial<SessionListState> = {},
): SessionListState {
  return {
    ids: [],
    byId: {},
    phase: 'ready',
    projectionsBySession: {},
    ...overrides,
  }
}

/** 构造合法 `SessionSnapshot`。 */
export function makeSessionSnapshot(
  overrides: Partial<SessionSnapshot> = {},
): SessionSnapshot {
  return {
    sessionId: makeSessionId('sess-1'),
    pendingSubmissions: [],
    running: false,
    subagent: null,
    removed: false,
    openState: 'open',
    openError: null,
    hasMore: false,
    historyWasPartial: false,
    loadingOlder: false,
    historyLoadStatus: 'idle',
    promptError: null,
    blank: false,
    lastAgentError: null,
    promptAttempted: false,
    awaitingFirstTurn: false,
    ...overrides,
  }
}

/** 构造合法 `SessionStatus`。 */
export function makeSessionStatus(overrides: Partial<SessionStatus> = {}): SessionStatus {
  return {
    running: false,
    pendingInteraction: undefined,
    completionUnread: false,
    completionFailed: false,
    ...overrides,
  }
}

/** 构造合法 `SessionStatusSnapshot`。 */
export function makeSessionStatusSnapshot(
  entries: ReadonlyArray<readonly [SessionId, Partial<SessionStatus>]> = [],
): SessionStatusSnapshot {
  return new Map(entries.map(([id, status]) => [id, makeSessionStatus(status)]))
}

/** 构造合法 `SidebarRightTabNavigation`。 */
function makeSidebarRightTabNavigation(
  overrides: Partial<SidebarRightTabNavigation> = {},
): SidebarRightTabNavigation {
  return {
    address: 'dsh-resource://deep-research/status',
    params: undefined,
    revision: 1,
    ...overrides,
  }
}

/** 构造合法 `SidebarRightTabActions`。 */
function makeSidebarRightTabActions(
  overrides: Partial<SidebarRightTabActions> = {},
): SidebarRightTabActions {
  return {
    bindCommands: () => () => {},
    openResource: () => {},
    openTab: () => {},
    close: () => {},
    ...overrides,
  }
}

/** 构造合法 `SidebarRightTabInfo`（支持按需覆盖 `sidebar` / `panel` / `tab` 子结构）。 */
interface SidebarRightTabInfoOverrides {
  readonly sidebar?: Partial<SidebarRightTabInfo['sidebar']>
  readonly panel?: Partial<SidebarRightTabInfo['panel']>
  readonly tab?: Partial<Omit<SidebarRightTabInfo['tab'], 'navigation' | 'actions'>> & {
    readonly navigation?: Partial<SidebarRightTabNavigation>
    readonly actions?: Partial<SidebarRightTabActions>
  }
}

/** 构造完整合法的 `SidebarRightTabInfo`。 */
export function makeSidebarRightTabInfo(
  overrides: SidebarRightTabInfoOverrides = {},
): SidebarRightTabInfo {
  const signal = overrides.tab?.signal ?? new AbortController().signal
  return {
    sidebar: {
      expanded: true,
      fullscreen: false,
      ...overrides.sidebar,
    },
    panel: {
      id: makePaneId('pane-1'),
      isFloating: false,
      ...overrides.panel,
    },
    tab: {
      id: makeTabId('tab-1'),
      kind: 'deep-research-status',
      contentId: 'deep-research-status',
      title: 'Research Status',
      visible: true,
      ...overrides.tab,
      signal,
      navigation: makeSidebarRightTabNavigation(overrides.tab?.navigation),
      actions: makeSidebarRightTabActions(overrides.tab?.actions),
    },
  }
}

/** 构造合法 `WorkspaceView`。 */
export function makeWorkspaceView(overrides: Partial<WorkspaceView> = {}): WorkspaceView {
  return {
    workspaceId: makeWorkspaceId('ws-1'),
    path: '/ws',
    title: 'Workspace',
    sessionIds: [],
    createdAt: '2026-12-28T00:00:00.000Z',
    updatedAt: '2026-12-28T00:00:00.000Z',
    ...overrides,
  }
}

/** 构造合法 `WorkspaceSnapshot`。 */
export function makeWorkspaceSnapshot(
  overrides: Partial<WorkspaceSnapshot> = {},
): WorkspaceSnapshot {
  return {
    items: [],
    archivedSessionIds: [],
    pinnedSessionIds: [],
    state: 'idle',
    phase: 'ready',
    error: null,
    ...overrides,
  }
}

/** 构造合法 `DOMRect`（纯对象实现 `toJSON`，零强转）。 */
export function makeDomRect(
  overrides: Partial<Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>> = {},
): DOMRect {
  const x = overrides.x ?? 0
  const y = overrides.y ?? 0
  const width = overrides.width ?? 100
  const height = overrides.height ?? 40
  const rect = {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
  }
  return {
    ...rect,
    toJSON: () => rect,
  }
}

/** 构造合法 `InputActions`（默认值全部为无副作用空实现）。 */
export function makeInputActions(overrides: Partial<InputActions> = {}): InputActions {
  return {
    insertQuote: () => true,
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
    insertText: () => true,
    setDraft: () => {},
    persistDraft: () => {},
    addAttachments: () => true,
    removeAttachment: () => {},
    pruneAttachments: () => {},
    submit: () => {},
    ...overrides,
  }
}

/** 构造完整合法的 `Storage` 内存替身（零强转）。 */
export function makeMemoryStorage(initial: Map<string, string> = new Map()): Storage {
  return {
    get length(): number {
      return initial.size
    },
    clear(): void {
      initial.clear()
    },
    getItem(key: string): string | null {
      return initial.get(key) ?? null
    },
    key(index: number): string | null {
      return [...initial.keys()][index] ?? null
    },
    removeItem(key: string): void {
      initial.delete(key)
    },
    setItem(key: string, value: string): void {
      initial.set(key, value)
    },
  }
}

/** 构造基于内存文件表的类型化 `RunSource`。 */
export function makeMemoryRunSource(
  files: Readonly<Record<string, string>> = {},
  options: {
    readonly root?: string
    readonly unreadablePaths?: ReadonlySet<string>
    readonly unreadableDirs?: ReadonlySet<string>
  } = {},
): RunSource {
  const unreadablePaths = options.unreadablePaths ?? new Set<string>()
  const unreadableDirs = options.unreadableDirs ?? new Set<string>()
  const listDir = (dir: string): Outcome<readonly Entry[]> => {
    const clean = dir.replace(/\/+$/, '')
    if (unreadableDirs.has(clean)) return { ok: false, reason: 'unreadable', detail: 'simulated' }
    const prefix = clean === '' ? '' : `${clean}/`
    const children = new Map<string, 'file' | 'directory'>()
    for (const full of Object.keys(files)) {
      if (!full.startsWith(prefix)) continue
      const rest = full.slice(prefix.length)
      const slash = rest.indexOf('/')
      if (slash === -1) children.set(rest, 'file')
      else children.set(rest.slice(0, slash), 'directory')
    }
    if (children.size === 0) return { ok: false, reason: 'missing' }
    const items: Entry[] = [...children.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, type]) => ({ name, type }))
    return { ok: true, value: items }
  }
  return {
    root: options.root ?? '/ws',
    list: async (dir: string) => listDir(dir),
    read: async (path: string): Promise<Outcome<Page>> => {
      if (unreadablePaths.has(path)) return { ok: false, reason: 'unreadable', detail: 'io error' }
      const content = files[path]
      if (content === undefined) return { ok: false, reason: 'missing' }
      return { ok: true, value: { text: content, lines: content.split(/\r?\n/).length, eof: true, version: 'v1' } }
    },
    readBytes: async (path: string) => {
      if (unreadablePaths.has(path)) return { ok: false, reason: 'unreadable', detail: 'io error' }
      const content = files[path]
      if (content === undefined) return { ok: false, reason: 'missing' }
      return { ok: true, value: new TextEncoder().encode(content) }
    },
    version: async (path: string) => {
      if (unreadablePaths.has(path)) return { ok: false, reason: 'unreadable', detail: 'io error' }
      if (files[path] === undefined) return { ok: false, reason: 'missing' }
      return { ok: true, value: 'v1' }
    },
  }
}

function useEmptyProjection<K extends Extract<keyof SessionProjectionMap, string>>(
  key: K,
): SessionProjectionMap[K] | undefined
function useEmptyProjection<K extends Extract<keyof SessionProjectionMap, string>, S>(
  key: K,
  selector: (value: SessionProjectionMap[K] | undefined) => S,
): S
function useEmptyProjection<K extends Extract<keyof SessionProjectionMap, string>, S>(
  _key: K,
  selector?: (value: SessionProjectionMap[K] | undefined) => S,
): SessionProjectionMap[K] | S | undefined {
  return selector === undefined ? undefined : selector(undefined)
}

function makeEmptyChatSnapshot(): ChatSnapshot {
  const emptyNodeSource = {
    getSnapshot: () => undefined,
    subscribe: () => () => {},
  }
  const emptyBoolSource = {
    getSnapshot: () => false,
    subscribe: () => () => {},
  }
  const emptyArrSource = {
    getSnapshot: () => [],
    subscribe: () => () => {},
  }
  const emptyProcessSource = {
    getSnapshot: () => undefined,
    subscribe: () => () => {},
  }
  return {
    order: [],
    nodes: {
      get: () => undefined,
      source: () => emptyNodeSource,
      bottomSource: () => emptyBoolSource,
      turnDataSource: () => emptyArrSource,
      processSource: () => emptyProcessSource,
      values: () => [],
    },
    locations: {
      getTurn: () => [],
      getStep: () => [],
    },
    navigation: {
      items: () => [],
    },
    timeline: {
      turnOrder: [],
      turns: new Map(),
    },
    legacy: {
      nodes: [],
      turnTimings: new Map(),
      turnEnds: new Map(),
      partial: null,
      runningCalls: [],
    },
  }
}

const EMPTY_DOC_PORTAL = () => null

/** 构造完整合法的 `GlobalStandardProps`（零强转）。 */
export function makeGlobalStandardProps(
  overrides: Partial<GlobalStandardProps> = {},
): GlobalStandardProps {
  const defaultSessions = makeSelectorHook(makeSessionListState())
  const defaultWorkspaces = makeSelectorHook(makeWorkspaceSnapshot())
  const defaultStatus = makeSelectorHook(makeSessionStatusSnapshot())
  const defaultPanelInfo = makeSelectorHook({ activePanelId: null })
  return {
    useSessions: overrides.useSessions ?? defaultSessions,
    useSessionRetainInfo: overrides.useSessionRetainInfo ?? (() => ({ referenceCount: 0, retainedBy: {} })),
    useSessionAccess: overrides.useSessionAccess ?? (() => true),
    useRemoteAccess: overrides.useRemoteAccess ?? (() => true),
    useWorkspaces: overrides.useWorkspaces ?? defaultWorkspaces,
    useWorkspaceAccess: overrides.useWorkspaceAccess ?? (() => true),
    useSessionStatus: overrides.useSessionStatus ?? defaultStatus,
    usePanelInfo: overrides.usePanelInfo ?? defaultPanelInfo,
    useContextMenu: overrides.useContextMenu ?? (() => ({ getTriggerProps: (_target, handlers) => handlers ?? {} })),
    useDocumentPortal: overrides.useDocumentPortal ?? (() => EMPTY_DOC_PORTAL),
    useDocumentViewport: overrides.useDocumentViewport ?? (() => ({ width: 1280, height: 800 })),
  }
}

/** 构造完整合法的 `InputState`（默认值对应空草稿普通态）。 */
export function makeInputState(overrides: Partial<InputState> = {}): InputState {
  return {
    draft: overrides.draft ?? '',
    attachmentIds: overrides.attachmentIds ?? [],
    draftRev: overrides.draftRev ?? 0,
    phase: overrides.phase ?? 'plain',
    occurrences: overrides.occurrences ?? [],
    queue: overrides.queue ?? [],
    ...(overrides.claim !== undefined ? { claim: overrides.claim } : {}),
  }
}

/** 构造完整合法的 `SessionStandardProps`（零强转）。 */
export function makeSessionStandardProps(
  sessionId: SessionId,
  overrides: Partial<SessionStandardProps> = {},
): SessionStandardProps {
  const defaultSession = makeSelectorHook(makeSessionSnapshot({ sessionId }))
  const defaultChat = makeSelectorHook(makeEmptyChatSnapshot())
  const defaultConversation = makeSelectorHook(EMPTY_CONVERSATION_SNAPSHOT)
  const defaultInput = makeSelectorHook(makeInputState())
  return {
    sessionId: overrides.sessionId ?? sessionId,
    useSession: overrides.useSession ?? defaultSession,
    useProjection: overrides.useProjection ?? useEmptyProjection,
    useChat: overrides.useChat ?? defaultChat,
    useAccess: overrides.useAccess ?? (() => true),
    useConversation: overrides.useConversation ?? defaultConversation,
    useInput: overrides.useInput ?? defaultInput,
    inputActions: overrides.inputActions ?? makeInputActions(),
  }
}

/** 构造立即结束的空 journal follow 生成器。 */
async function* makeEmptyJournalFollow(): AsyncGenerator<JournalFrame> {
  // 无事件；测试通过 overrides 注入自定义流。
}

/** 构造合法 `ResearchStatusTabProps`。 */
export function makeResearchStatusTabProps(
  overrides: Partial<ResearchStatusTabProps> = {},
): ResearchStatusTabProps {
  const sessionId = overrides.sessionId ?? makeSessionId('sess-status')
  const tabInfo = makeSidebarRightTabInfo()
  return {
    ...makeGlobalStandardProps(overrides),
    ...makeSessionStandardProps(sessionId, overrides),
    useTabInfo: overrides.useTabInfo ?? (() => tabInfo),
    t: overrides.t ?? makePackTranslator(),
    follow: overrides.follow ?? (() => makeEmptyJournalFollow()),
    runSource: overrides.runSource ?? (() => makeMemoryRunSource()),
    revealStatusTab: overrides.revealStatusTab ?? (() => {}),
    openFinal: overrides.openFinal ?? (() => {}),
    ...(overrides.openEvidence !== undefined ? { openEvidence: overrides.openEvidence } : {}),
    ...(overrides.openMember !== undefined ? { openMember: overrides.openMember } : {}),
    ...(overrides.toggleFullscreen !== undefined ? { toggleFullscreen: overrides.toggleFullscreen } : {}),
    ...(overrides.requestedView !== undefined ? { requestedView: overrides.requestedView } : {}),
    ...(overrides.inputActions !== undefined ? { inputActions: overrides.inputActions } : {}),
    ...(overrides.defaultsStore !== undefined ? { defaultsStore: overrides.defaultsStore } : {}),
    ...(overrides.renderGraphTab !== undefined ? { renderGraphTab: overrides.renderGraphTab } : {}),
    ...(overrides.finalAvailability !== undefined ? { finalAvailability: overrides.finalAvailability } : {}),
    ...(overrides.openDefaults !== undefined ? { openDefaults: overrides.openDefaults } : {}),
  }
}

/** 构造合法 `ResearchFinalTabProps`。 */
export function makeResearchFinalTabProps(
  overrides: Partial<ResearchFinalTabProps> = {},
): ResearchFinalTabProps {
  const sessionId = overrides.sessionId ?? makeSessionId('sess-final')
  const tabInfo = makeSidebarRightTabInfo({ tab: { kind: 'deep-research-final', contentId: 'deep-research-final' } })
  return {
    ...makeGlobalStandardProps(overrides),
    ...makeSessionStandardProps(sessionId, overrides),
    useTabInfo: overrides.useTabInfo ?? (() => tabInfo),
    t: overrides.t ?? makePackTranslator(),
    follow: overrides.follow ?? (() => makeEmptyJournalFollow()),
    runSource: overrides.runSource ?? (() => makeMemoryRunSource()),
    ...(overrides.openStatus !== undefined ? { openStatus: overrides.openStatus } : {}),
    ...(overrides.openProcess !== undefined ? { openProcess: overrides.openProcess } : {}),
    ...(overrides.toggleFullscreen !== undefined ? { toggleFullscreen: overrides.toggleFullscreen } : {}),
    ...(overrides.backToChat !== undefined ? { backToChat: overrides.backToChat } : {}),
  }
}

/** 构造合法 `ResearchGraphTabProps`。 */
export function makeResearchGraphTabProps(
  overrides: Partial<ResearchGraphTabProps> = {},
): ResearchGraphTabProps {
  const sessionId = overrides.sessionId ?? makeSessionId('sess-graph')
  const tabInfo = makeSidebarRightTabInfo({ tab: { kind: 'deep-research-graph', contentId: 'deep-research-graph' } })
  return {
    ...makeGlobalStandardProps(overrides),
    ...makeSessionStandardProps(sessionId, overrides),
    useTabInfo: overrides.useTabInfo ?? (() => tabInfo),
    t: overrides.t ?? makePackTranslator(),
    follow: overrides.follow ?? (() => makeEmptyJournalFollow()),
    runSource: overrides.runSource ?? (() => makeMemoryRunSource()),
    ...(overrides.openOwner !== undefined ? { openOwner: overrides.openOwner } : {}),
    ...(overrides.toggleFullscreen !== undefined ? { toggleFullscreen: overrides.toggleFullscreen } : {}),
    ...(overrides.focusNodeId !== undefined ? { focusNodeId: overrides.focusNodeId } : {}),
    ...(overrides.focusRevision !== undefined ? { focusRevision: overrides.focusRevision } : {}),
    ...(overrides.embedded !== undefined ? { embedded: overrides.embedded } : {}),
    ...(overrides.onRegisterRefresh !== undefined ? { onRegisterRefresh: overrides.onRegisterRefresh } : {}),
    ...(overrides.delivered !== undefined ? { delivered: overrides.delivered } : {}),
  }
}

/** 构造合法 `ResearchEvidenceTabProps`。 */
export function makeResearchEvidenceTabProps(
  overrides: Partial<ResearchEvidenceTabProps> = {},
): ResearchEvidenceTabProps {
  const sessionId = overrides.sessionId ?? makeSessionId('sess-evidence')
  const tabInfo = makeSidebarRightTabInfo({ tab: { kind: 'deep-research-evidence', contentId: 'deep-research-evidence' } })
  return {
    ...makeGlobalStandardProps(overrides),
    ...makeSessionStandardProps(sessionId, overrides),
    useTabInfo: overrides.useTabInfo ?? (() => tabInfo),
    t: overrides.t ?? makePackTranslator(),
    runSource: overrides.runSource ?? (() => makeMemoryRunSource()),
    ...(overrides.toggleFullscreen !== undefined ? { toggleFullscreen: overrides.toggleFullscreen } : {}),
  }
}

/** 构造最小合法 `ILayout`（零强转）。 */
export function makeLayout(activePanelId: MainPanelId | null = null): ILayout {
  return {
    panelInfo: {
      getSnapshot: () => ({ activePanelId }),
      subscribe: () => () => {},
    },
    selectPanel: () => {},
    beginNavigation: () => new AbortController().signal,
    toggleSidebar: () => {},
    openRightbar: () => {},
    closeRightbar: () => {},
  }
}

/** 构造合法 `TeamTaskView`（零强转）。 */
export function makeTeamTaskView(overrides: Partial<TeamTaskView> = {}): TeamTaskView {
  return {
    id: overrides.id ?? brandString<TeamTaskId>('T1'),
    revision: overrides.revision ?? 1,
    subject: overrides.subject ?? 'Task',
    description: overrides.description ?? '',
    status: overrides.status ?? 'pending',
    blockedBy: overrides.blockedBy ?? [],
    writeScopes: overrides.writeScopes ?? [],
    ready: overrides.ready ?? true,
    writeScopeWarnings: overrides.writeScopeWarnings ?? [],
    ...(overrides.ownerId !== undefined ? { ownerId: overrides.ownerId } : {}),
    ...(overrides.ownerName !== undefined ? { ownerName: overrides.ownerName } : {}),
  }
}

/** 构造合法 `TeamProjection`（零强转）。 */
export function makeTeamProjection(overrides: Partial<TeamProjection> = {}): TeamProjection {
  return {
    enabled: overrides.enabled ?? true,
    tasks: overrides.tasks ?? [],
    ...(overrides.failure !== undefined ? { failure: overrides.failure } : {}),
  }
}

/** 构造合法 `ResearchHeaderPillProps`（零强转）。 */
export function makeResearchHeaderPillProps(
  overrides: Partial<ResearchHeaderPillProps> = {},
): ResearchHeaderPillProps {
  const sessionId = overrides.sessionId ?? makeSessionId('sess-pill')
  return {
    ...makeGlobalStandardProps(overrides),
    ...makeSessionStandardProps(sessionId, overrides),
    t: overrides.t ?? makePackTranslator(),
    follow: overrides.follow ?? (() => makeEmptyJournalFollow()),
    runSource: overrides.runSource ?? (() => makeMemoryRunSource()),
    openStatus: overrides.openStatus ?? (() => {}),
    openFinal: overrides.openFinal ?? (() => {}),
    ...(overrides.finalAvailability !== undefined ? { finalAvailability: overrides.finalAvailability } : {}),
  }
}

/** 构造合法 `ResearchHubPanelProps`。 */
export function makeResearchHubPanelProps(
  overrides: Partial<ResearchHubPanelProps> = {},
): ResearchHubPanelProps {
  return {
    ...makeGlobalStandardProps(overrides),
    t: overrides.t ?? makePackTranslator(),
    backToChat: overrides.backToChat ?? (() => {}),
    startResearch: overrides.startResearch ?? (() => {}),
    ...(overrides.renderMethodLibrary !== undefined ? { renderMethodLibrary: overrides.renderMethodLibrary } : {}),
    ...(overrides.chooseWorkspace !== undefined ? { chooseWorkspace: overrides.chooseWorkspace } : {}),
    ...(overrides.readStoredSessionId !== undefined ? { readStoredSessionId: overrides.readStoredSessionId } : {}),
    ...(overrides.registerLeaveGuard !== undefined ? { registerLeaveGuard: overrides.registerLeaveGuard } : {}),
    ...(overrides.selectedWorkspacePath !== undefined ? { selectedWorkspacePath: overrides.selectedWorkspacePath } : {}),
  }
}

/** 构造合法 `ResearchGuideTabProps`（零强转）。 */
export function makeResearchGuideTabProps(
  overrides: Partial<ResearchGuideTabProps> = {},
): ResearchGuideTabProps {
  const sessionId = overrides.sessionId ?? makeSessionId('sess-guide')
  const tabInfo = makeSidebarRightTabInfo({ tab: { kind: 'guide', contentId: 'guide' } })
  return {
    ...makeGlobalStandardProps(overrides),
    ...makeSessionStandardProps(sessionId, overrides),
    useTabInfo: overrides.useTabInfo ?? (() => tabInfo),
    t: overrides.t ?? makePackTranslator(),
    ...(overrides.finalAvailability !== undefined ? { finalAvailability: overrides.finalAvailability } : {}),
  }
}

/** 构造合法 `DefaultsSnapshot`（零强转）。 */
export function makeDefaultsSnapshot(overrides: Partial<DefaultsSnapshot> = {}): DefaultsSnapshot {
  return {
    phase: 'ready',
    value: { schema: 1, revision: 0 },
    problems: [],
    warnings: [],
    methodDefault: null,
    methodConflict: false,
    methodRead: 'absent',
    revision: 0,
    pending: false,
    outcome: null,
    ...overrides,
  }
}

/** 构造最小合法 `DefaultsStore`（零强转）。 */
export function makeDefaultsStore(overrides: Partial<DefaultsStore> = {}): DefaultsStore {
  const fallback = makeDefaultsSnapshot()
  return {
    subscribe: overrides.subscribe ?? (() => () => {}),
    getSnapshot: overrides.getSnapshot ?? (() => fallback),
    refresh: overrides.refresh ?? (async () => {}),
    cachedSessionIds: overrides.cachedSessionIds ?? (() => []),
    setPatch: overrides.setPatch ?? (async () => {}),
    unset: overrides.unset ?? (async () => {}),
    clear: overrides.clear ?? (async () => {}),
    dispose: overrides.dispose ?? (() => {}),
  }
}

/** 构造最小合法 `FinalAvailabilityStore`（零强转）。 */
export function makeFinalAvailabilityStore(
  overrides: Partial<FinalAvailabilityStore> = {},
): FinalAvailabilityStore {
  const empty: FinalAvailabilityFacts = {}
  return {
    getSnapshot: overrides.getSnapshot ?? (() => empty),
    subscribe: overrides.subscribe ?? (() => () => {}),
    ensure: overrides.ensure ?? (() => {}),
    refresh: overrides.refresh ?? (() => {}),
    peek: overrides.peek ?? (() => 'pending'),
    dispose: overrides.dispose ?? (() => {}),
  }
}

/** 构造合法 `ResearchSidebarBrowserProps`（零强转）。 */
export function makeResearchSidebarBrowserProps(
  overrides: Partial<ResearchSidebarBrowserProps> = {},
): ResearchSidebarBrowserProps {
  return {
    ...makeGlobalStandardProps(overrides),
    wide: overrides.wide ?? true,
    expandSidebar: overrides.expandSidebar ?? (() => {}),
    useSessions: overrides.useSessions ?? makeSelectorHook(makeSessionListState()),
    useWorkspaces: overrides.useWorkspaces ?? makeSelectorHook(makeWorkspaceSnapshot()),
    usePanelInfo: overrides.usePanelInfo ?? makeSelectorHook({ activePanelId: null }),
    openSession: overrides.openSession ?? (() => {}),
    openSessionFinal: overrides.openSessionFinal ?? (() => {}),
    backToChat: overrides.backToChat ?? (() => true),
    pinSession: overrides.pinSession ?? (async () => {}),
    unpinSession: overrides.unpinSession ?? (async () => {}),
    archiveSession: overrides.archiveSession ?? (async () => {}),
    renameSession: overrides.renameSession ?? (async () => {}),
    promoteSession: overrides.promoteSession ?? (async () => {}),
    chooseWorkspace: overrides.chooseWorkspace ?? (async () => {}),
    t: overrides.t ?? makePackTranslator(),
    ...(overrides.useSearchRequests !== undefined ? { useSearchRequests: overrides.useSearchRequests } : {}),
    ...(overrides.useRenameRequests !== undefined ? { useRenameRequests: overrides.useRenameRequests } : {}),
    ...(overrides.useArchiveRequests !== undefined ? { useArchiveRequests: overrides.useArchiveRequests } : {}),
    ...(overrides.useActionNotices !== undefined ? { useActionNotices: overrides.useActionNotices } : {}),
    ...(overrides.useSelectedWorkspacePath !== undefined ? { useSelectedWorkspacePath: overrides.useSelectedWorkspacePath } : {}),
    ...(overrides.onSelectWorkspacePath !== undefined ? { onSelectWorkspacePath: overrides.onSelectWorkspacePath } : {}),
    ...(overrides.unarchiveSession !== undefined ? { unarchiveSession: overrides.unarchiveSession } : {}),
    ...(overrides.runSource !== undefined ? { runSource: overrides.runSource } : {}),
    ...(overrides.openStatus !== undefined ? { openStatus: overrides.openStatus } : {}),
    ...(overrides.onResumeOrphan !== undefined ? { onResumeOrphan: overrides.onResumeOrphan } : {}),
    ...(overrides.readStoredSessionId !== undefined ? { readStoredSessionId: overrides.readStoredSessionId } : {}),
    ...(overrides.useFocusArchivesRequests !== undefined ? { useFocusArchivesRequests: overrides.useFocusArchivesRequests } : {}),
  }
}

/** 构造合法 `StartCardProps`（零强转）。 */
export function makeStartCardProps(
  overrides: Partial<StartCardProps> = {},
): StartCardProps {
  const sessionId = overrides.sessionId ?? makeSessionId('sess-start')
  const session = overrides.session ?? makeSessionSnapshot({ sessionId, blank: true })
  const input = overrides.input ?? makeInputState()
  return {
    ...makeGlobalStandardProps(overrides),
    ...makeSessionStandardProps(sessionId, {
      useSession: makeSelectorHook(session),
      useInput: makeSelectorHook(input),
      ...overrides,
    }),
    sessionId,
    session,
    input,
    workspaceTitle: overrides.workspaceTitle ?? null,
    workspacePath: overrides.workspacePath ?? null,
    listDir: overrides.listDir ?? (async () => []),
    hasUserMessage: overrides.hasUserMessage ?? (async () => false),
    chooseWorkspace: overrides.chooseWorkspace ?? (async () => {}),
    t: overrides.t ?? makePackTranslator(),
    ...(overrides.openSession !== undefined ? { openSession: overrides.openSession } : {}),
    ...(overrides.openSessionFinal !== undefined ? { openSessionFinal: overrides.openSessionFinal } : {}),
    ...(overrides.openHub !== undefined ? { openHub: overrides.openHub } : {}),
    ...(overrides.finalAvailability !== undefined ? { finalAvailability: overrides.finalAvailability } : {}),
    ...(overrides.excludeInboxShown !== undefined ? { excludeInboxShown: overrides.excludeInboxShown } : {}),
    ...(overrides.storage !== undefined ? { storage: overrides.storage } : {}),
  }
}
