// research-bugs-640-656.spec.mjs — BUG-640…656 批修复的类级守卫（每例测试名带卡号，`--test-name-pattern` 可单卡重放）。
//
// 本文件只放**可机械重放**的判据：
//   · 纯函数 / 派生层（预填决策、会话过滤、导航参数解算）用真实导出直测；
//   · 组件面用 JSDOM + 真实 DSH 原语（SlotRegistry / LayoutController / ShortcutRegistry 夹具）；
//   · 布局/样式面用**源码契约扫描**（DSH 客户端 CSS 在 JSDOM 无几何，真机几何证据留在卡上）。
//
// 负例留证 2026-12-05：本批 17 张卡的红证配方（逐条把该处改回旧实现 → 对应用例如实红；
// 实测 exit=1 的输出见各卡 `json fix-evidence.red`）——
// BUG-640（守卫住 tests/cockpit/client/research-final/prefill.spec.ts）删掉 prefillActionOf 的分支退回 `prefilledCopy !== null → setDraft`；
// BUG-641 删掉 .wsPickerRoot 规则与 Menu className；
// BUG-642 删掉 installHeroOptionsNarrowStyles 及 index.ts 的挂载；
// BUG-643 把 archive/rename 的 input.consume() 移回「非空白才消费」；
// BUG-644 把 chooseWorkspace 恢复成无条件 pickDirectory（删 browse 回退）；
// BUG-645 删掉 ResearchSidebarShell 的 [data-windows-titlebar] 规则族；
// BUG-646 删掉 installSessionNewOwnership 接管（裸 startSession 直接透传）；
// BUG-647 把 composing 早退恢复成无条件 return；
// BUG-648 删掉 isInternalMethodSession 过滤；
// BUG-649 删掉侧栏 onSelectWorkspacePath / guardLeave 的离场门；
// BUG-650 把 selectPanel 改回裸 layout.selectPanel、删 rightbar-nav 的门控参数；
// BUG-651 把 navTopId 换回 navNodeId；
// BUG-652 把 onClick 改回 `onClick={props.openStatus}` 且 openStatus 直接透传 revealStatusTab；
// BUG-653 把 useObservedSessionId 换回裸 sessionId；
// BUG-654 删掉 insertRef 里的全屏退出分支；
// BUG-655 把 revealStatusTab 改回无条件 openTabWhenMounted（不查兄弟分屏既有页签）；
// BUG-656 让 BriefView 重新自持 slideMode/slideIndex（删受控 props 分支）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type {
  ConversationTurnDataMap,
  InputActions,
  TurnLocation,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {
  ResearchGraphTabProps,
} from '../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx'
import type {
  ResearchMilestoneCardProps,
} from '../../../packages/deep-research-pack/src/client/research-status/ResearchMilestoneCard.tsx'
import type {
  ResearchEvidenceTabProps,
} from '../../../packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx'
import type {
  ResearchFinalTabProps,
} from '../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx'
import type {
  ResearchHeaderPillProps,
} from '../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx'
import type {
  FollowTarget,
  JournalFrame,
  ResearchStatusTabProps,
} from '../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import type {
  ResearchHubPanelProps,
} from '../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx'
import type { MethodLibraryInjected } from '../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx'
import type {
  DirectoryBrowseDialogProps,
} from '../../../packages/deep-research-pack/src/client/start-and-chrome/DirectoryBrowseDialog.tsx'
import type { DirectoryBrowseFace } from '../../../packages/deep-research-pack/src/client/contract/directory-browse.ts'
import type { WorkspaceBootDeps } from '../../../packages/deep-research-pack/src/client/contract/workspace-boot.ts'
import type { SidebarRightResourceHost } from '../../../packages/deep-research-pack/src/client/contract/startup.ts'
import type { SessionStartTarget } from '../../../packages/deep-research-pack/src/client/contract/session-start-ownership.ts'
import type { HubLayoutLike } from '../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts'
import type { ClientSessionRowSeam } from '../../../packages/deep-research-pack/src/client/contract/dsh-seam.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { RESEARCH_TURN_DATA_KEY } from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import type { SessionsListState, ShortcutModifierName } from '../dsh-client-bench-helpers.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CLIENT = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client')

function readClient(name: string): string {
  return readFileSync(join(CLIENT, name), 'utf8')
}

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

function makePackTranslator(table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> {
  return (key: string, params: Record<string, unknown> = {}): string =>
    String(table[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
}

interface WsSlotInjected {
  readonly onSelectWorkspacePath: (next: string | null) => void
  readonly guardLeave: () => boolean
  readonly hooks: {
    readonly selectedWorkspacePath: {
      readonly getSnapshot: () => string | null
      readonly set?: (next: string | null) => void
    }
    readonly archiveRequests: { readonly getSnapshot: () => number }
    readonly renameRequests: { readonly getSnapshot: () => number }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSnapshotGetter(value: unknown): value is { readonly getSnapshot: () => unknown } {
  return isRecord(value) && typeof value.getSnapshot === 'function'
}

function isWsSlotInjected(value: Record<string, unknown>): value is Record<string, unknown> & WsSlotInjected {
  return typeof value.onSelectWorkspacePath === 'function'
    && typeof value.guardLeave === 'function'
    && isRecord(value.hooks)
    && isSnapshotGetter(value.hooks.selectedWorkspacePath)
    && isSnapshotGetter(value.hooks.archiveRequests)
    && isSnapshotGetter(value.hooks.renameRequests)
}

function expectWsSlotInjected(value: Record<string, unknown>): WsSlotInjected {
  if (!isWsSlotInjected(value)) throw new Error('expected workspace slot injected props')
  return value
}

interface ShellSlotInjected {
  readonly selectPanel: (id: MainPanelId) => void
}

function isShellSlotInjected(value: Record<string, unknown>): value is Record<string, unknown> & ShellSlotInjected {
  return typeof value.selectPanel === 'function'
}

function expectShellSlotInjected(value: Record<string, unknown>): ShellSlotInjected {
  if (!isShellSlotInjected(value)) throw new Error('expected shell slot injected props')
  return value
}

// ── F 簇：布局 / 样式对等（641 / 642 / 645） ────────────────────────────────────────────

test('BUG-641 SidebarWorkspaceBar：Menu 包裹层与工作区名参与 flex 收缩，搜索钮不被挤出 280px 侧栏', () => {
  // 红配方：删掉 `.wsPickerRoot` 规则或 `className={css.wsPickerRoot}`，本例如实红。
  const css = readClient('sidebar/ResearchSidebarBrowser.module.css')
  const menuBlock = /\.wsPickerRoot\s*\{([\s\S]*?)\}/.exec(css)
  assert.ok(menuBlock !== null, '缺少 .wsPickerRoot：Menu 的 <span> 包裹层必须承担收缩约束')
  assert.match(menuBlock?.[1] ?? '', /min-width:\s*0/, '.wsPickerRoot 必须 min-width:0，否则长工作区名按 min-content 撑开整行')
  assert.match(menuBlock?.[1] ?? '', /flex:\s*1 1 auto/, '.wsPickerRoot 必须 flex:1 1 auto 吃掉剩余宽度')
  const btnBlock = /\.wsPickerBtn\s*\{([\s\S]*?)\}/.exec(css)
  assert.ok(btnBlock !== null)
  assert.match(btnBlock?.[1] ?? '', /max-width:\s*100%/, '.wsPickerBtn 必须 max-width:100%')
  const nameBlock = /\.wsName\s*\{([\s\S]*?)\}/.exec(css)
  assert.ok(nameBlock !== null)
  assert.match(nameBlock?.[1] ?? '', /min-width:\s*0/, '.wsName 必须 min-width:0 才能触发省略号')
  assert.match(nameBlock?.[1] ?? '', /text-overflow:\s*ellipsis/)
  const barBlock = /\.wsBar\s*\{([\s\S]*?)\}/.exec(css)
  assert.ok(barBlock !== null)
  assert.match(barBlock?.[1] ?? '', /max-width:\s*100%/, '.wsBar 必须 max-width:100%')
  const rowMenu = readClient('sidebar/SidebarRowMenu.tsx')
  assert.match(rowMenu, /<Menu\s+className=\{css\.wsPickerRoot\}/, 'SidebarWorkspaceBar 必须把收缩类交给 Menu')
})

test('BUG-642 空白首屏 hero 偏好入口：窄视口允许换行 + 槽位可收缩 + 文案省略号', () => {
  // 红配方：删掉 installHeroOptionsNarrowStyles 或 apply.ts 的注册行 → 本例如实红。
  const styles = readClient('contract/styles.ts')
  assert.match(styles, /export function installHeroOptionsNarrowStyles/, '缺少 hero 窄视口收口补丁')
  assert.match(styles, /:has\(> \* > \[data-slot="\$\{RESEARCH_HERO_OPTIONS_SLOT\}"\]\)\{[^}]*flex-wrap:wrap/, '必须允许 hero 控件行换行')
  assert.match(styles, /\[data-slot="\$\{RESEARCH_HERO_OPTIONS_SLOT\}"\]\{[^}]*min-width:0/, 'options 槽位必须可收缩')
  const index = readClient('apply.ts')
  assert.match(index, /installCockpitStylePatches\(\)/, 'apply.ts 必须挂载驾驶舱样式补丁')
  assert.match(styles, /installHeroOptionsNarrowStyles\(\),/, '组合补丁必须包含 hero 窄视口收口')
  const heroCss = readClient('start-and-chrome/HeroResearchOptions.module.css')
  assert.match(heroCss, /\.chipLabel\s*\{[^}]*text-overflow:\s*ellipsis/, '偏好按钮文案必须走省略号裁剪')
  assert.match(heroCss, /\.chip\s*\{[^}]*max-width:\s*100%/, '偏好按钮必须 max-width:100%')
})

test('BUG-645 ResearchSidebarShell：完整继承 ui-sidebar 的 data-windows-titlebar 收起态固定定位规则', () => {
  // 红配方：删掉任一条 [data-windows-titlebar] 规则（尤其 toggle / collapsed .newResearch 的 fixed）→ 本例红。
  const css = readClient('sidebar/ResearchSidebarShell.module.css')
  const required = [
    /:global\(\[data-windows-titlebar\]\) \.root \.logoRow/,
    /:global\(\[data-windows-titlebar\]\) \.iconButton\.toggle\s*\{[^}]*position:\s*fixed[^}]*left:\s*12px/,
    /:global\(\[data-windows-titlebar\]\) \.root\.collapsed \.logoRow\s*\{[^}]*height:\s*0/,
    /:global\(\[data-windows-titlebar\]\) \.root\.collapsed\s*\{[^}]*padding:\s*0/,
    /:global\(\[data-windows-titlebar\]\) \.root:not\(\.collapsed\) \.newResearch\s*\{[^}]*margin-top:\s*8px/,
    new RegExp(
      String.raw`:global\(\[data-windows-titlebar\]\) \.collapsed \.panelList,[\s\S]*?`
      + String.raw`\.collapsed \.regionArea,[\s\S]*?\.collapsed \.footArea\s*\{[^}]*display:\s*none`,
    ),
    /:global\(html\[data-windows-titlebar\]:has\(\[data-sidebar-collapsed='true'\]\)\)\s*\{[^}]*--dsh-windows-menu-start:\s*84px/,
    /:global\(\[data-windows-titlebar\]\) \.collapsed \.newResearch\s*\{[^}]*position:\s*fixed[^}]*left:\s*48px/,
    /:global\(\[data-windows-titlebar\]\) \.railIn \.iconButton/,
    /:global\(\[data-windows-titlebar\]\) \.collapsed \.newResearch\s*\{[\s\S]*?width:\s*28px/,
  ]
  for (const pattern of required) {
    assert.match(css, pattern, `ResearchSidebarShell 缺少 Windows 标题栏对等规则: ${String(pattern)}`)
  }
})

// ── G 簇：能力面 / 引用 / 回调（644 / 651 / 652） ─────────────────────────────────────

test('BUG-651 研究图谱：复合子节点引用（W3.1.1）解析到顶层父节点卡片并展开', async () => {
  // 红配方：把 navTopId 换回 navNodeId（旧实现）→ `graph-selected-node` 缺席，本例红。
  const { createElement } = await import('react')
  const { flushUi, loadRtl, makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const rtl = await loadRtl()
  const tZh = makePackTranslator(zh)
  const { ResearchGraphTab } = await import('../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx')
  const { toolCall } = await import('../../fixtures/events.ts')

  const PLAN = [
    '图版本：v1',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | task_id |',
    '|---|---|---|---|---|---|---|---|---|',
    '| W1 | — | active | broad-scan | 初始侦察 | Scout-1 | — | leads.md | task-1 |',
    '| W1.1 | W1 | active | deep-read | 子节点细读 | Scout-1 | — | evidence/e1.md | task-1-1 |',
    '| W2 | — | active | synthesis | 汇总 | Analyst-1 | W1 | final.md | task-2 |',
  ].join('\n')
  const run = makeMaliciousRunSource({ tree: { drt_demo: { 'plan.md': PLAN, plan: { 'v1.md': PLAN } } } })
  type GraphFollowResult = ReturnType<ResearchGraphTabProps['follow']>
  const follow = (_sid: SessionId, signal: AbortSignal): GraphFollowResult => ({
    async *[Symbol.asyncIterator]() {
      yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: 'drt_demo/plan.md' } })] }
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () =>{  resolve() }, { once: true }) })
    },
  })
  type GraphTabInfo = ReturnType<ResearchGraphTabProps['useTabInfo']>
  const makeProps = (navNodeId: string): ResearchGraphTabProps => stubAs<ResearchGraphTabProps>({
    sessionId: SessionId('s-graph'),
    t: tZh,
    useSession: selectorHookOf(stubAs<SessionSnapshot>({})),
    useSessions: selectorHookOf(stubAs<SessionListState>({ projectionsBySession: {} })),
    useSessionStatus: selectorHookOf(new Map() as SessionStatusSnapshot),
    useTabInfo: () => stubAs<GraphTabInfo>({
      sidebar: stubAs<GraphTabInfo['sidebar']>({ fullscreen: false }),
      tab: stubAs<GraphTabInfo['tab']>({
        navigation: stubAs<GraphTabInfo['tab']['navigation']>({ params: { nodeId: navNodeId } }),
      }),
    }),
    follow,
    runSource: () => run.source,
  })

  try {
    const view = rtl.render(createElement(ResearchGraphTab, makeProps('W1.1')))
    await flushUi(rtl.act, 6)
    const selected = view.container.querySelector('[data-testid="graph-selected-node"]')
    assert.ok(selected !== null, '点击复合子节点引用后必须有节点被选中/展开')
    const text = selected.textContent ?? ''
    assert.match(text, /W1/, '应展开子节点所属的顶层父节点 W1')
    assert.match(text, /W1\.1/, '父节点卡片应展示被引用子节点 W1.1 的明细')
    rtl.cleanup()

    // 顶层节点引用仍直接命中（不得因解算多绕一层）
    const top = rtl.render(createElement(ResearchGraphTab, makeProps('W1')))
    await flushUi(rtl.act, 6)
    const topSelected = top.container.querySelector('[data-testid="graph-selected-node"]')
    assert.ok(topSelected !== null)
    assert.match(topSelected.textContent ?? '', /W1/)
  } finally {
    rtl.cleanup()
  }
})

test('BUG-652 里程碑卡「查看状态」：回调按 DOM 事件绑定也只用零参调用', async () => {
  // 红配方：把 `<Button onClick={() => { props.openStatus() }}>` 改回 `onClick={props.openStatus}` → 本例红。
  const { createElement } = await import('react')
  const { flushUi, loadRtl } = await import('../client-dom-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { ResearchMilestoneCard } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchMilestoneCard.tsx')
  const { researchTurnDefinition } = await import('../../../packages/deep-research-pack/src/client/research-status/research-turn.ts')
  assert.equal(researchTurnDefinition.kind, RESEARCH_TURN_DATA_KEY)
  const rtl = await loadRtl()
  const calls: unknown[][] = []
  const turnData = stubAs<TurnLocation['data']>({
    get: <Key extends keyof ConversationTurnDataMap>(key: Key): Readonly<ConversationTurnDataMap[Key]> | undefined => {
      const table: Partial<ConversationTurnDataMap> = {
        [RESEARCH_TURN_DATA_KEY]: {
          milestones: [{ seq: 1, kind: 'protocol', path: 'drt_demo/protocol.json' }],
        },
      }
      return table[key]
    },
  })
  const view = rtl.render(createElement(ResearchMilestoneCard, stubAs<ResearchMilestoneCardProps>({
    t: makePackTranslator(zh),
    sessionId: SessionId('s-1'),
    seq: SessionSeq(3),
    turn: stubAs<TurnLocation>({ data: turnData, end: stubAs<NonNullable<TurnLocation['end']>>({ seq: SessionSeq(2) }) }),
    openStatus: (...args: unknown[]) => { calls.push(args) },
    openFinal: () => {},
  })))
  await flushUi(rtl.act)
  const button = view.container.querySelector('button')
  assert.ok(button !== null, 'protocol 里程碑必须渲染「查看状态」按钮')
  rtl.fireEvent.click(button)
  assert.equal(calls.length, 1, '点击必须调用一次 openStatus')
  assert.ok(calls[0] !== undefined)
  assert.equal(calls[0].length, 0, 'openStatus 不得收到 DOM 事件对象（BUG-652 的根因）')
  rtl.cleanup()

  const index = readClient('apply.ts')
  assert.doesNotMatch(index, /openStatus: revealStatusTab/, '注入的 openStatus 不得直接透传带可选参数的回调')
})

test('BUG-644 browse 宿主：pick 能力不可用才退回包内目录浏览，其它失败原样上抛', async () => {
  // 红配方：让 chooseWorkspace 恢复无条件 `pickDirectory()`（删掉 browse 分支）→ 本题必红。
  const { isNativePickUnavailable, createDirectoryBrowseStore } = await import('../../../packages/deep-research-pack/src/client/contract/directory-browse.ts')
  const { createWorkspaceBoot } = await import('../../../packages/deep-research-pack/src/client/contract/workspace-boot.ts')

  assert.equal(isNativePickUnavailable(new Error('directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves "browse"')), true)
  assert.equal(isNativePickUnavailable(new Error('directory-picker/unavailable: nope')), true)
  assert.equal(isNativePickUnavailable(new Error('network down')), false)
  assert.equal(isNativePickUnavailable('permission denied'), false)

  // 请求存储：open 挂起 → pick 解析；重复 open 先结掉上一个（不叠弹窗）
  const store = createDirectoryBrowseStore()
  const first = store.open()
  assert.equal(store.getSnapshot().open, true)
  const second = store.open()
  assert.equal(await first, null, '重复打开时上一个请求必须收口为取消')
  store.pick('/ws/browse')
  assert.equal(await second, '/ws/browse')
  assert.equal(store.getSnapshot().open, false)

  const created: string[] = []
  const started: Array<{ readonly id: string; readonly options: { agentPreset?: string } | undefined }> = []
  const made: Array<[string, string]> = []
  const deps: WorkspaceBootDeps = {
    workspaces: {
      list: { getSnapshot: () => ({ phase: 'ready', items: [] }) },
      create: async ({ path }) => { created.push(path); return { workspaceId: `ws-${made.length}` } },
    },
    sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: {} }) } },
    uiWorkspace: {
      startSession: (id, options) => { started.push({ id, options }) },
      openSession: () => {},
      pickDirectory: async () => { throw new Error('directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves "browse"') },
    },
    storage: { getItem: () => null, setItem: (k, v) => { made.push([k, v]) } },
    browse: { pick: async () => '/ws/browse' },
  }
  const boot = createWorkspaceBoot(deps)
  await boot.chooseWorkspace()
  assert.deepEqual([...created], ['/ws/browse'], 'browse 回退必须把浏览弹窗选中的目录登记为工作区')
  assert.equal(started.length, 1, '登记后必须开 Lead 会话')
  assert.ok(started[0] !== undefined)
  assert.deepEqual(started[0].options, { agentPreset: 'lead' })

  // 非能力错误不得伪装成「可以改用浏览」
  let browseCalls = 0
  const failing = createWorkspaceBoot({
    ...deps,
    uiWorkspace: { ...deps.uiWorkspace, pickDirectory: async () => { throw new Error('EACCES: permission denied') } },
    browse: { pick: async () => { browseCalls += 1; return '/ws/x' } },
  })
  await assert.rejects(failing.chooseWorkspace(), /permission denied/)
  assert.equal(browseCalls, 0, '权限/网络失败必须原样上抛，不得静默改走浏览')

  // native 成功路径不碰浏览
  let nativeBrowseCalls = 0
  const native = createWorkspaceBoot({
    ...deps,
    uiWorkspace: { ...deps.uiWorkspace, pickDirectory: async () => '/ws/native' },
    browse: { pick: async () => { nativeBrowseCalls += 1; return null } },
  })
  await native.chooseWorkspace()
  assert.equal(nativeBrowseCalls, 0, 'native 可用时不得打开浏览弹窗')
  assert.equal(created.at(-1), '/ws/native')

  const wiring = readClient('start-and-chrome/directory-browse-wiring.ts')
  assert.match(wiring, /DirectoryBrowseDialog/, '装配件必须把包内目录浏览弹窗挂进覆盖层')
  assert.match(wiring, /clientDirectoryBrowseOf\(scoped\)/, '必须从宿主服务取 browse 原语面')
  const index = readClient('apply.ts')
  assert.match(index, /createDirectoryBrowse\(scoped/, 'apply.ts 必须装配 browse 目录选择')
  assert.match(index, /directoryBrowse\.browse !== undefined \? \{ browse: directoryBrowse\.browse \}/, 'boot 必须只在宿主有 browse 原语时接管 pick 失败')
})

// ── E 簇：草稿非破坏性（640） ────────────────────────────────────────────────────────

// ── D 簇：全屏 / 分屏态（654 / 656） ─────────────────────────────────────────────────

type EvidenceTabInfo = ReturnType<ResearchEvidenceTabProps['useTabInfo']>

function makeEvidenceProps({
  fullscreen,
  toggleFullscreen,
  inputActions,
  t,
  runSource,
}: {
  readonly fullscreen: boolean
  readonly toggleFullscreen: () => void
  readonly inputActions: InputActions
  readonly t: TranslateNS<'deepResearchPack'>
  readonly runSource: () => RunSource
}): ResearchEvidenceTabProps {
  const address = 'dsh-resource://file/session/s-ev/drt_demo/evidence/e1.md'
  return stubAs<ResearchEvidenceTabProps>({
    sessionId: SessionId('s-ev'),
    t,
    useTabInfo: () => stubAs<EvidenceTabInfo>({
      sidebar: stubAs<EvidenceTabInfo['sidebar']>({ fullscreen }),
      tab: stubAs<EvidenceTabInfo['tab']>({
        navigation: stubAs<EvidenceTabInfo['tab']['navigation']>({ address }),
        actions: stubAs<EvidenceTabInfo['tab']['actions']>({ openResource: () => {}, bindCommands: () => () => {} }),
      }),
    }),
    runSource,
    toggleFullscreen,
    inputActions,
  })
}

test('BUG-654 证据卡插入引用：全屏态必须退出全屏，非全屏态不触发切换', async () => {
  // 红配方：删掉 insertRef 里的 `if (tab.sidebar?.fullscreen === true) props.toggleFullscreen?.()` → 本例红。
  const { createElement } = await import('react')
  const { flushUi, loadRtl, makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { ResearchEvidenceTab } = await import('../../../packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx')
  const rtl = await loadRtl()
  const tZh = makePackTranslator(zh)
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        evidence: {
          'e1.md': '---\nsource_url: https://example.com\nretrieved_at: 2026-12-01\nquality: A\n---\n\n证据正文。\n',
        },
      },
    },
  })
  const makeInputActions = (): { readonly inserted: string[]; readonly actions: InputActions } => {
    const inserted: string[] = []
    return {
      inserted,
      actions: stubAs<InputActions>({
        captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
        insertText: (text: string) => { inserted.push(text); return true },
        setDraft: () => { throw new Error('证据卡预填不得整框 setDraft') },
        persistDraft: () => {},
        addAttachments: () => false,
        removeAttachment: () => {},
        pruneAttachments: () => {},
        submit: () => {},
      }),
    }
  }

  try {
    let toggles = 0
    const io = makeInputActions()
    const view = rtl.render(createElement(ResearchEvidenceTab, makeEvidenceProps({
      fullscreen: true,
      toggleFullscreen: () => { toggles += 1 },
      inputActions: io.actions,
      t: tZh,
      runSource: () => run.source,
    })))
    await flushUi(rtl.act, 6)
    const insertButton = view.container.querySelector('[data-testid="evidence-insert-ref"]')
    assert.ok(insertButton !== null, '证据卡必须渲染「插入 @ 引用」')
    rtl.fireEvent.click(insertButton)
    await flushUi(rtl.act)
    assert.equal(io.inserted.length, 1, '插入必须落到草稿')
    assert.equal(toggles, 1, '全屏态插入引用后必须退出全屏')
    rtl.cleanup()

    let plainToggles = 0
    const io2 = makeInputActions()
    const view2 = rtl.render(createElement(ResearchEvidenceTab, makeEvidenceProps({
      fullscreen: false,
      toggleFullscreen: () => { plainToggles += 1 },
      inputActions: io2.actions,
      t: tZh,
      runSource: () => run.source,
    })))
    await flushUi(rtl.act, 6)
    const insertButton2 = view2.container.querySelector('[data-testid="evidence-insert-ref"]')
    assert.ok(insertButton2 !== null)
    rtl.fireEvent.click(insertButton2)
    await flushUi(rtl.act)
    assert.equal(plainToggles, 0, '非全屏态不得切换全屏')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-656 简报 16:9 演示：进/退全屏（studio ↔ sidebar 重挂）后模式与页码不丢', async () => {
  // 红配方：让 BriefView 重新自持 slideMode/slideIndex（删掉受控 props 分支）→ 全屏切换后归零，本例红。
  const { createElement } = await import('react')
  const { flushUi, loadRtl, makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const rtl = await loadRtl()
  const tZh = makePackTranslator(zh)

  const BRIEF = {
    schemaVersion: 1,
    title: '夹具简报',
    subtitle: '',
    thesis: { headline: '论点', verdict: '裁决', stance: 'split' },
    kpis: [{ label: 'K1', value: '1', context: 'ctx' }],
    tensions: [],
    comparisons: [],
    decisions: [],
    boundaries: { verifiedCount: 1, reviewRounds: 1, tierBreakdown: 'A 1', blindspots: [], nextPriorities: [] },
  }
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'final.md': '# 审计草案\n',
        final: {
          'v1.md': '# 审计终稿\n\n## 第一节\n核心结论\n',
          'readable-v1.md': '# 读者版终稿\n\n## 一句话结论\n精简版\n',
          'brief-v1.json': JSON.stringify(BRIEF),
        },
        evidence: { 'e1.md': '---\nsource_url: https://example.org/x\nretrieved_at: 2026-12-01\nquality: A\n---\n\n证据。\n' },
      },
    },
  })
  type FinalTabInfo = ReturnType<ResearchFinalTabProps['useTabInfo']>
  const makeProps = (fullscreen: boolean): ResearchFinalTabProps => stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s-656'),
    t: tZh,
    useTabInfo: () => stubAs<FinalTabInfo>({
      sidebar: stubAs<FinalTabInfo['sidebar']>({ fullscreen }),
      tab: stubAs<FinalTabInfo['tab']>({
        navigation: stubAs<FinalTabInfo['tab']['navigation']>({ address: 'dsh-resource://file/session/s-656/drt_demo/final/v1.md' }),
        visible: true,
        actions: stubAs<FinalTabInfo['tab']['actions']>({ openTab: () => {}, openResource: () => {}, bindCommands: () => () => {} }),
      }),
    }),
    useSession: selectorHookOf(stubAs<SessionSnapshot>({})),
    useSessions: selectorHookOf(stubAs<SessionListState>({})),
    useSessionStatus: selectorHookOf(new Map() as SessionStatusSnapshot),
    runSource: () => run.source,
    toggleFullscreen: () => {},
  })

  try {
    const view = rtl.render(createElement(ResearchFinalTab, makeProps(false)))
    await flushUi(rtl.act, 6)
    const slideToggle = view.container.querySelector('[data-testid="brief-slide-mode-toggle"]')
    assert.ok(slideToggle !== null, '简报视图必须提供 16:9 演示切换')
    rtl.fireEvent.click(slideToggle)
    await flushUi(rtl.act)
    assert.equal(view.container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides')
    const next = view.container.querySelector('[data-testid="brief-slide-next"]')
    assert.ok(next !== null, '演示模式必须有下一页按钮')
    rtl.fireEvent.click(next)
    await flushUi(rtl.act)
    const beforeCounter = view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? ''
    assert.match(beforeCounter, /2/, '翻到第 2 页')

    // 全屏切换：studio↔sidebar 两条分支容器 key 不同 → 子组件重挂
    await rtl.act(async () => {
      view.rerender(createElement(ResearchFinalTab, makeProps(true)))
      await Promise.resolve()
    })
    await flushUi(rtl.act, 6)
    const afterMode = view.container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode')
    assert.equal(afterMode, 'slides', '进入全屏后必须仍停留在 16:9 演示模式（不得被踢回滚动模式）')
    assert.match(view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /2/, '进入全屏后页码必须保持')

    // 退出全屏同样保持
    await rtl.act(async () => {
      view.rerender(createElement(ResearchFinalTab, makeProps(false)))
      await Promise.resolve()
    })
    await flushUi(rtl.act, 6)
    assert.equal(view.container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides', '退出全屏后演示模式必须保持')
    assert.match(view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /2/, '退出全屏后页码必须保持')
  } finally {
    rtl.cleanup()
  }
})

// ── C 簇：subagent 会话 ID 解算（653） ───────────────────────────────────────────────

const SUBAGENT_SNAPSHOT = stubAs<SessionSnapshot>({
  subagent: stubAs<NonNullable<SessionSnapshot['subagent']>>({
    address: stubAs<NonNullable<SessionSnapshot['subagent']>['address']>({ parentSessionId: SessionId('ses_lead') }),
  }),
})

test('BUG-653 队员子会话：观察面回溯父 Lead 会话（顶栏胶囊 / 状态 / 配置 / 交付监听）', async () => {
  // 红配方：把 useObservedSessionId 换回裸 sessionId（旧实现）→ follow 收到子会话 id，本例红。
  const { createElement } = await import('react')
  const { flushUi, loadRtl, makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
  const { ResearchStatusTab } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  const { useObservedSessionId } = await import('../../../packages/deep-research-pack/src/client/contract/session-observation.ts')
  const { watchDelivery } = await import('../../../packages/deep-research-pack/src/client/contract/delivery-watch.ts')
  const rtl = await loadRtl()
  const tZh = makePackTranslator(zh)

  // ① 解算契约
  assert.equal(useObservedSessionId(sel => sel(SUBAGENT_SNAPSHOT), SessionId('ses_child')), 'ses_lead')
  assert.equal(useObservedSessionId(sel => sel({}), SessionId('ses_child')), 'ses_child')
  assert.equal(useObservedSessionId(undefined, SessionId('ses_child')), 'ses_child')

  // ② 顶栏胶囊：follow/runSource 必须打到父会话
  const followed: FollowTarget[] = []
  const runRoots: SessionId[] = []
  const follow = (sid: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> => (async function* () {
    followed.push(sid)
    if (followed.length < 0) yield { kind: 'history', events: [] }
    await new Promise<void>((resolve) => { signal.addEventListener('abort', () =>{  resolve() }, { once: true }) })
  })()
  type StatusTabInfo = ReturnType<ResearchStatusTabProps['useTabInfo']>
  try {
    rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
      sessionId: SessionId('ses_child'),
      t: tZh,
      useSession: selectorHookOf(SUBAGENT_SNAPSHOT),
      follow,
      runSource: (sid: SessionId) => { runRoots.push(sid); return makeMaliciousRunSource({ tree: {} }).source },
      openStatus: () => {},
      openFinal: () => {},
    })))
    await flushUi(rtl.act, 4)
    assert.deepEqual([...followed], ['ses_lead'], '顶栏胶囊必须观察父 Lead 会话（裸子会话 id 会被 host 地址守卫拒）')
    rtl.cleanup()

    followed.length = 0
    rtl.render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
      sessionId: SessionId('ses_child'),
      t: tZh,
      useSession: selectorHookOf(SUBAGENT_SNAPSHOT),
      useSessions: selectorHookOf(stubAs<SessionListState>({ projectionsBySession: {} })),
      useSessionStatus: selectorHookOf(new Map() as SessionStatusSnapshot),
      useTabInfo: () => stubAs<StatusTabInfo>({
        sidebar: stubAs<StatusTabInfo['sidebar']>({ fullscreen: false }),
        tab: stubAs<StatusTabInfo['tab']>({
          navigation: stubAs<StatusTabInfo['tab']['navigation']>({ address: '' }),
          actions: stubAs<StatusTabInfo['tab']['actions']>({ openResource: () => {} }),
        }),
      }),
      follow,
      runSource: () => makeMaliciousRunSource({ tree: {} }).source,
      revealStatusTab: () => {},
      openFinal: () => {},
    })))
    await flushUi(rtl.act, 4)
    assert.ok(followed.length > 0, '研究状态页签必须开流')
    assert.ok(
      followed.every(sid => sid === 'ses_lead'),
      `研究状态页签必须全部观察父会话，实际: ${JSON.stringify(followed)}`,
    )
    rtl.cleanup()
  } finally {
    rtl.cleanup()
  }

  // ③ 交付监听：队员子会话不开流（不是研究锚点）
  const watched: FollowTarget[] = []
  const mounted = { getSnapshot: (): SessionId | undefined => SessionId('ses_child'), subscribe: () => () => {} }
  const dispose = watchDelivery({
    follow: (sid, signal) => {
      watched.push(sid)
      return (async function* () {
        if (watched.length < 0) yield { kind: 'history', events: [] }
        await new Promise<void>((resolve) => { signal.addEventListener('abort', () =>{  resolve() }, { once: true }) })
      })()
    },
    openFinal: () => {},
    mounted,
    isObserverOnly: sid => sid === 'ses_child',
  })
  assert.deepEqual([...watched], [], '队员子会话不得开交付流')
  dispose()

  // ④ 源码契约：活跃观察面均走统一解算（ResearchConfigTab 已于 V5.5 退役）
  for (const file of ['research-status/useStatusFeed.ts', 'research-status/ResearchHeaderPill.tsx', 'research-status/ResearchStatusTab.tsx']) {
    assert.match(readClient(file), /useObservedSessionId/, `${file} 必须用统一父会话解算（BUG-653）`)
  }
})

// ── B 簇：Hub 离场守卫通道覆盖（648 / 649 / 650） ───────────────────────────────────

test('BUG-648 研究工作台锚点：method-coach / method-editor 内部会话不得被选为研究会话', async () => {
  // 红配方：删掉 isInternalMethodSession 过滤 → activeSessionId 命中 method-coach-*，本例红。
  const { createElement } = await import('react')
  const { flushUi, loadRtl, makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { ResearchHubPanel } = await import('../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx')
  const { MethodLibraryView } = await import('../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx')
  const { isInternalMethodSession } = await import('../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts')
  const rtl = await loadRtl()
  const tZh = makePackTranslator(zh)

  assert.equal(isInternalMethodSession({ id: 'method-coach-draft-1' }), true)
  assert.equal(isInternalMethodSession({ id: 's-1', agentPreset: 'method-editor' }), true)
  assert.equal(isInternalMethodSession({ id: 's-1', projectionValues: { agentPreset: 'method-editor' } }), true)
  assert.equal(isInternalMethodSession({ id: 's-1', agentPreset: 'lead' }), false)

  const coachId = SessionId('method-coach-draft-1')
  const sReal = SessionId('s-real')
  const sessionsState = stubAs<SessionListState>({
    ids: [coachId, sReal],
    byId: {
      [coachId]: stubAs<SessionListState['byId'][SessionId] & { readonly agentPreset?: string }>({
        id: coachId,
        cwd: '/ws/a',
        blank: true,
        agentPreset: 'method-editor',
        retainedBy: { mainView: 1 },
      }),
      [sReal]: stubAs<SessionListState['byId'][SessionId] & { readonly agentPreset?: string }>({
        id: sReal,
        cwd: '/ws/a',
        blank: false,
        agentPreset: 'lead',
        retainedBy: { mainView: 1 },
      }),
    },
    projectionsBySession: {},
  })
  const workspacesState = stubAs<WorkspaceSnapshot>({
    phase: 'ready',
    items: [
      stubAs<WorkspaceSnapshot['items'][number]>({
        workspaceId: 'ws-a' as WorkspaceSnapshot['items'][number]['workspaceId'],
        title: 'ws-a',
        path: '/ws/a',
        sessionIds: [sReal],
      }),
    ],
    archivedSessionIds: [],
  })
  const coachCalls: Array<[SessionId, string]> = []
  const run = makeMaliciousRunSource({ tree: {} })
  const methodLibrary: MethodLibraryInjected = {
    readLibrary: async () => ({ kind: 'ok', text: '# Lib\n\n## Alpha〔默认偏好〕\n- 找来源: src\n- 怎么核实: ver\n- 报告怎么写: rep\n- 不承诺: lim\n' }),
    ensureCoach: async (sid, draftKey) => {
      coachCalls.push([sid, draftKey])
      return {
        id: SessionId(`method-coach-${draftKey}`),
        reference: { release: () => {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } },
      }
    },
    sendCoach: async () => ({ ok: true }),
    watchCoach: async () => {},
    listDir: async () => [],
    readPreview: async () => ({ kind: 'absent', path: '' }),
  }
  const props = stubAs<ResearchHubPanelProps>({
    t: tZh,
    useSessions: selectorHookOf(sessionsState),
    useWorkspaces: selectorHookOf(workspacesState),
    runSource: () => run.source,
    renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard }) => createElement(
      MethodLibraryView,
      { sessionId, t: slotT, ...methodLibrary, registerLeaveGuard },
    ),
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
    selectedWorkspacePath: { getSnapshot: () => '/ws/a', subscribe: () => () => {} },
  })
  try {
    const view = rtl.render(createElement(ResearchHubPanel, props))
    await flushUi(rtl.act, 4)
    const methodsTab = view.container.querySelector('#hub-tab-methods')
    assert.ok(methodsTab !== null)
    rtl.fireEvent.click(methodsTab)
    await flushUi(rtl.act, 2)
    const newMethodBtn = view.container.querySelector('[data-method-new]')
    assert.ok(newMethodBtn !== null)
    rtl.fireEvent.click(newMethodBtn)
    await flushUi(rtl.act, 2)
    const fromZero = [...view.container.querySelectorAll('[data-method-source-selection] button')]
      .find(button => /从零开始/.test(button.textContent ?? ''))
    assert.ok(fromZero !== undefined, '方法库必须提供「从零开始」入口')
    await rtl.act(async () => { rtl.fireEvent.click(fromZero) })
    await flushUi(rtl.act, 4)
    assert.ok(coachCalls.length > 0, '新建方法必须创建 coach 会话')
    assert.ok(coachCalls[0] !== undefined)
    assert.equal(coachCalls[0][0], 's-real', '方法库锚点会话必须是真实研究会话，不得是 method-coach-* 内部会话')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-649 离场守卫：方法库脏草稿期切侧栏工作区必须先问过 Hub 守卫', async () => {
  // 红配方：删掉 wiring 的 onSelectWorkspacePath / guardLeave 离场门 → 本例红。
  const { createDshClientBench } = await import('../dsh-client-bench-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { registerResearchSidebar } = await import('../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts')
  const { RESEARCH_SIDEBAR_WORKSPACES_SLOT } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const tZh = makePackTranslator(zh)

  let allowLeave = false
  let guardCalls = 0
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub', 'other-panel'],
    initialPanelId: 'deep-research-hub',
    sessions: {
      phase: 'ready',
      ids: ['s-main'],
      byId: { 's-main': stubAs<ClientSessionRowSeam>({ id: SessionId('s-main'), cwd: '/ws/a', retainedBy: { mainView: 1 } }) },
      projectionsBySession: {},
    },
    workspaces: { phase: 'ready', items: [{ workspaceId: 'wa', title: 'A', path: '/ws/a', sessionIds: [] }] },
  })
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => {},
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      canLeaveActivePanel: () => { guardCalls += 1; return allowLeave },
      t: tZh,
    })
    await Promise.resolve()

    const wsEntry = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]
    assert.ok(wsEntry !== undefined && wsEntry.inject !== undefined)
    const wsInjected = expectWsSlotInjected(wsEntry.inject())
    wsInjected.onSelectWorkspacePath('/ws/other')
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), null, '守卫拒绝时不得切工作区（BUG-649）')
    assert.equal(wsInjected.guardLeave(), false, '侧栏必须向工作区切换条暴露同一守卫（BUG-649）')
    assert.ok(guardCalls > 0)

    // 允许后切工作区放行
    allowLeave = true
    wsInjected.onSelectWorkspacePath('/ws/other')
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), '/ws/other', '守卫放行后切工作区必须生效')
  } finally {
    await bench.dispose()
  }
})

test('BUG-650 离场守卫：侧栏切主面板与右栏打开队员会话都不得绕过 Hub 守卫', async () => {
  // 红配方：把 `selectPanel` 改回裸 `layout.selectPanel(id)`、或删 rightbar-nav 的门控 → 本例红。
  const { createDshClientBench } = await import('../dsh-client-bench-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { registerResearchSidebar } = await import('../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts')
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { RESEARCH_SIDEBAR_SLOT } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')

  let allowLeave = false
  let guardCalls = 0
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub', 'other-panel'],
    initialPanelId: 'deep-research-hub',
    sessions: {
      phase: 'ready',
      ids: ['s-main'],
      byId: { 's-main': stubAs<ClientSessionRowSeam>({ id: SessionId('s-main'), cwd: '/ws/a', retainedBy: { mainView: 1 } }) },
      projectionsBySession: {},
    },
    workspaces: { phase: 'ready', items: [{ workspaceId: 'wa', title: 'A', path: '/ws/a', sessionIds: [] }] },
  })
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => {},
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      canLeaveActivePanel: () => { guardCalls += 1; return allowLeave },
      t: makePackTranslator(zh),
    })
    await Promise.resolve()

    const shellEntry = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0]
    assert.ok(shellEntry !== undefined && shellEntry.inject !== undefined)
    const shellInjected = expectShellSlotInjected(shellEntry.inject())
    shellInjected.selectPanel('other-panel' as MainPanelId)
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, 'deep-research-hub', '守卫拒绝时不得切主面板（BUG-650）')
    assert.ok(guardCalls > 0, '切主面板必须先经过 Hub 离场守卫')

    allowLeave = true
    shellInjected.selectPanel('other-panel' as MainPanelId)
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, 'other-panel', '守卫放行后切主面板必须生效')
  } finally {
    await bench.dispose()
  }

  // openMember 门控
  const opened: Array<Parameters<Parameters<typeof createRightbarNav>[1]['openSession']>[0]> = []
  let allowMember = false
  const nav = createRightbarNav(
    { openResource: () => {}, mounted: { getSnapshot: () => undefined }, isExpanded: () => true, toggleExpanded: () => {} },
    { openSession: (target) => { opened.push(target) } },
    () => {},
    () => allowMember,
  )
  nav.openMember(SessionId('ses_lead'), SessionId('ses_scout'))
  assert.deepEqual([...opened], [], '守卫拒绝时不得打开队员会话（BUG-650）')
  allowMember = true
  nav.openMember(SessionId('ses_lead'), SessionId('ses_scout'))
  assert.equal(opened.length, 1, '守卫放行后必须打开队员会话')
  assert.deepEqual(opened[0], { parentSessionId: 'ses_lead', childSessionId: 'ses_scout', mode: 'continuable' })
})

// ── A 簇：快捷键所有权（643 / 646 / 647） ───────────────────────────────────────────

function makeShortcutRow(
  id: string,
  code: string,
  modifiers: readonly ShortcutModifierName[],
  keys: readonly string[],
  aria: string,
): ShortcutCatalogEntry {
  return {
    id: id as ShortcutCommandId,
    label: id,
    aliases: [],
    binding: { code, modifiers: [...modifiers] },
    modified: false,
    issue: null,
    conflicts: [],
    keys: [...keys],
    aria,
  }
}

const SHORTCUT_ROWS: readonly ShortcutCatalogEntry[] = [
  makeShortcutRow('session.new', 'KeyN', ['alt', 'meta'], ['⌥', '⌘', 'N'], 'Alt+Meta+N'),
  makeShortcutRow('session.search', 'KeyK', ['alt', 'meta'], ['⌥', '⌘', 'K'], 'Alt+Meta+K'),
  makeShortcutRow('session.rename', 'KeyG', ['alt', 'meta'], ['⌥', '⌘', 'G'], 'Alt+Meta+G'),
  makeShortcutRow('session.archive', 'KeyA', ['alt', 'meta'], ['⌥', '⌘', 'A'], 'Alt+Meta+A'),
]

function makeShortcutBenchSessions(blank: boolean): SessionsListState {
  return {
    phase: 'ready',
    ids: ['s-main'],
    byId: { 's-main': stubAs<ClientSessionRowSeam>({ id: SessionId('s-main'), cwd: '/ws/a', blank, retainedBy: { mainView: 1 } }) },
    projectionsBySession: {},
  }
}

test('BUG-643 空白会话归档快捷键：必须先消费手势，绝不回漏给 ui-workspace 的后台归档', async () => {
  // 红配方：把 archive 分支的 `input.consume()` 移回「非空白才消费」（旧实现）→ 本例红。
  const { createDshClientBench } = await import('../dsh-client-bench-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { registerResearchSidebar } = await import('../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts')
  const { RESEARCH_SIDEBAR_WORKSPACES_SLOT } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')

  const bench = await createDshClientBench({
    sessions: makeShortcutBenchSessions(true),
    shortcuts: SHORTCUT_ROWS,
  })
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      t: makePackTranslator(zh),
    })
    await Promise.resolve()
    const wsEntry = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]
    assert.ok(wsEntry !== undefined && wsEntry.inject !== undefined)
    const wsInjected = expectWsSlotInjected(wsEntry.inject())
    assert.ok(bench.shortcuts !== null)
    assert.equal(bench.shortcuts.fireKey('KeyA', ['alt', 'meta']), true, '空白会话下 session.archive 必须被消费（否则 ui-workspace 直接归档空白会话并弹死按钮 Toast）')
    assert.equal(wsInjected.hooks.archiveRequests.getSnapshot(), 0, '空白会话不得请求归档')
    assert.equal(bench.shortcuts.fireKey('KeyG', ['alt', 'meta']), true, '空白会话下 session.rename 同样必须先消费（早期 return 不得漏键）')
    assert.equal(wsInjected.hooks.renameRequests.getSnapshot(), 0)
  } finally {
    await bench.dispose()
  }
})

test('BUG-647 macOS Web Option+Cmd+N（Dead 键）：按命令手势接住并消费，不回漏 ui-workspace', async () => {
  // 红配方：把 composing 早退恢复成无条件 `if (input.gesture.composing) return` → 本例红。
  const { createDshClientBench } = await import('../dsh-client-bench-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { registerResearchSidebar } = await import('../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts')
  const { RESEARCH_SIDEBAR_WORKSPACES_SLOT } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')

  const started: Array<string | undefined> = []
  const bench = await createDshClientBench({ sessions: makeShortcutBenchSessions(false) })
  bench.provideShortcuts(SHORTCUT_ROWS, { runtime: 'web', platform: 'macos' })
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: (cwd) => { started.push(cwd) },
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      t: makePackTranslator(zh),
    })
    await Promise.resolve()
    const wsEntry = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]
    assert.ok(wsEntry !== undefined && wsEntry.inject !== undefined)
    const wsInjected = expectWsSlotInjected(wsEntry.inject())
    wsInjected.hooks.selectedWorkspacePath.set?.('/ws/target')

    assert.ok(bench.shortcuts !== null)
    // vendor dom.ts 给 fixed 通道的 gesture 在 Dead 键上仍是 composing=true
    assert.equal(
      bench.shortcuts.fireKey('KeyN', ['meta', 'alt'], { composing: true }),
      true,
      'macOS Web 的 Option+Cmd+N 必须被研究侧消费（否则回漏 ui-workspace 的 session.new）',
    )
    assert.deepEqual([...started], ['/ws/target'], '新建研究必须使用侧栏选中的工作区')

    // 真正的组合输入（非该组合）仍必须让路
    assert.equal(bench.shortcuts.fireKey('KeyN', ['shift'], { composing: true }), false, '普通组合输入不得被吞')
  } finally {
    await bench.dispose()
  }
})

test('BUG-646 桌面端 session.new：裸 startSession() 归研究侧，显式工作区调用原样透传', async () => {
  // 红配方：删掉 installSessionNewOwnership 接管（回到裸透传）→ 本例红。
  const { installSessionNewOwnership } = await import('../../../packages/deep-research-pack/src/client/contract/session-start-ownership.ts')
  const calls: Array<[string | undefined, unknown]> = []
  const target: SessionStartTarget = { startSession: (workspaceId, options) => { calls.push([workspaceId, options]) } }
  let researchStarts = 0
  const dispose = installSessionNewOwnership(target, () => { researchStarts += 1 })

  // 原生菜单 / 快捷键 `session.new` 的执行体 = 无参 startSession()
  target.startSession()
  assert.equal(researchStarts, 1, '裸 startSession() 必须交给研究侧（选中工作区 + 离场守卫 + Lead 预设）')
  assert.deepEqual([...calls], [], '裸调用不得再落到 ui-workspace 的默认行为')

  // 本包自己的显式调用（chooseWorkspace / 启动恢复 / 研究开跑）必须原样透传
  target.startSession('ws-1', { agentPreset: 'lead' })
  assert.deepEqual([...calls], [['ws-1', { agentPreset: 'lead' }]], '显式 workspaceId 必须透传')

  dispose()
  target.startSession()
  assert.equal(researchStarts, 1, 'dispose 后不再接管')
  assert.deepEqual(calls.at(-1), [undefined, undefined], 'dispose 后回到原始方法')

  // 装配面：入口必须真的装上这个接管（否则桌面端仍旧裸透传）
  const index = readClient('apply.ts')
  assert.match(index, /installSessionNewOwnership\(clientUiWorkspaceOf\(scoped\)/, '入口必须为 uiWorkspace 装上 session.new 接管')
  assert.match(index, /startResearch\(undefined, getSidebarWorkspacePath(?:\?\.)?\(\)/, '裸 session.new 必须按侧栏选中工作区开研究')
})

// ── D 簇（续）：HITL 显性化不得劫持兄弟分屏（655） ──────────────────────────────────

test('BUG-655 状态页签显性化：兄弟分屏已开 research-status 时聚焦既有页签，不再新开第二个', async () => {
  // 红配方：把 revealStatusTab 改回无条件 openTabWhenMounted（不查 tabsIn）→ openTab 被再次调用，本例红。
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { RESEARCH_STATUS_TAB_KIND } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const focused: string[] = []
  let openTabCalls = 0
  const sidebarRight: SidebarRightResourceHost = {
    openResource: () => {},
    openTab: () => { openTabCalls += 1 },
    mounted: { getSnapshot: () => 's-main' },
    isExpanded: () => false,
    toggleExpanded: () => {},
    tabsIn: (sessionId: string) => (sessionId === 's-main'
      ? [
        { id: 'tab-final', kind: 'research-final' },
        { id: 'tab-status-sibling', kind: RESEARCH_STATUS_TAB_KIND },
      ]
      : []),
    focus: (tabId: string) => { focused.push(tabId) },
  }
  const nav = createRightbarNav(sidebarRight, { openSession: () => {} }, () => {})
  nav.revealStatusTab()
  assert.deepEqual([...focused], ['tab-status-sibling'], '必须聚焦兄弟分屏里已有的研究状态页签')
  assert.equal(openTabCalls, 0, '已有状态页签时不得再新开（否则终稿分屏被劫持并出现两个「状态 · 待拍板」）')
  nav.dispose()

  // 没有既有页签时才新开
  const opened: string[] = []
  const sidebarRight2: SidebarRightResourceHost = {
    ...sidebarRight,
    tabsIn: () => [{ id: 'tab-final', kind: 'research-final' }],
    openTab: (kind: string) => { opened.push(kind) },
  }
  const nav2 = createRightbarNav(sidebarRight2, { openSession: () => {} }, () => {})
  nav2.revealStatusTab()
  assert.deepEqual([...opened], [RESEARCH_STATUS_TAB_KIND], '没有既有页签时必须正常新开研究状态')
  nav2.dispose()

  // 目标会话尚未挂载（Hub 运行卡片 openSession 后立刻 openStatus）：即使它在旧布局里
  // 有过状态页签，也不得走 focus（focus 只作用于当前挂载面，会静默吞掉显性化）。
  const opened3: string[] = []
  const focused3: string[] = []
  let mounted3 = 's-other'
  const sidebarRight3: SidebarRightResourceHost = {
    ...sidebarRight,
    mounted: { getSnapshot: () => mounted3 },
    tabsIn: (sessionId: string) => (sessionId === 's-target' ? [{ id: 'tab-stale', kind: RESEARCH_STATUS_TAB_KIND }] : []),
    focus: (tabId: string) => { focused3.push(tabId) },
    openTab: (kind: string) => { opened3.push(kind) },
  }
  const nav3 = createRightbarNav(sidebarRight3, { openSession: () => {} }, () => {})
  nav3.revealStatusTab(SessionId('s-target'))
  assert.deepEqual([...focused3], [], '目标会话未挂载时不得 focus 旧布局里的页签（focus 只作用于当前挂载面）')
  assert.deepEqual([...opened3], [], '未挂载时先等挂载，不得立刻新开')
  mounted3 = 's-target'
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.equal(opened3.length, 1, '目标会话挂载后必须新开研究状态页签')
  nav3.dispose()
})

// 负例留证 2026-12-07：BUG-700——Primary+Shift+D 无法在 Hub 已打开时切换关闭，且从全屏右栏切进 Hub 后点「返回对话」
// 未退出残留全屏右栏；红配方：去掉 toggleHub 或去掉 backToChat 退全屏回调 → BUG-700 用例红。
test('BUG-700 createHubNavControl & index.ts：Primary+Shift+D 双向切换 Hub（受离场守卫），返回对话同步退出残留全屏右栏', async () => {
  const { createHubNavControl } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  let activePanelId: MainPanelId | null = null
  const panelHistory: Array<MainPanelId | null> = []
  let exitFsCalls = 0
  const layout: HubLayoutLike = {
    selectPanel: (id) => { activePanelId = id; panelHistory.push(id) },
    panelInfo: { getSnapshot: () => ({ activePanelId }) },
  }
  const nav = createHubNavControl(layout, 'deep-research-hub' as MainPanelId, { onBackToChat: () => { exitFsCalls += 1 } })
  assert.equal(typeof nav.toggleHub, 'function', 'BUG-700：createHubNavControl 必须导出 toggleHub()')

  // 1. 初始在对话态 → toggleHub 打开 Hub
  nav.toggleHub()
  assert.equal(activePanelId, 'deep-research-hub', 'BUG-700：对话态按切换快捷键应打开 Hub')

  // 2. 已在 Hub 且方法库离场守卫阻断 → toggleHub 不得关闭 Hub
  nav.registerHubLeaveGuard(() => false)
  nav.toggleHub()
  assert.equal(activePanelId, 'deep-research-hub', 'BUG-700：离场守卫阻断时 toggleHub 不得关掉 Hub')

  // 3. 放行离场守卫 → toggleHub 关掉 Hub 并触发退全屏兜底
  nav.registerHubLeaveGuard(() => true)
  nav.toggleHub()
  assert.equal(activePanelId, null, 'BUG-700：Hub 打开态再按 Primary+Shift+D 必须切换回对话')
  assert.equal(exitFsCalls, 1, 'BUG-700：切回对话时必须退出残留全屏右栏')

  // 4. Hub 显式「返回对话」（closePanelUnchecked）也必须退出残留全屏右栏
  nav.openHub()
  nav.closePanelUnchecked()
  assert.equal(activePanelId, null)
  assert.equal(exitFsCalls, 2, 'BUG-700：Hub 返回对话关闭面板时必须退出残留全屏右栏')

  const indexSrc = readClient('apply.ts')
  assert.match(indexSrc, /openHub:\s*\(\)\s*=>\s*\{\s*toggleHub\(\)\s*\}/, 'BUG-700：registerResearchShortcuts 必须绑定 toggleHub')
})

// 负例留证 2026-12-07：BUG-701——DirectoryBrowseDialog 使用无 role="option" 的 role="listbox"，且加载期目录行按钮未禁用、
// 加载态埋在列表底部；红配方：恢复 role="listbox" 或移除目录行 disabled={busy} → BUG-701 用例红。
test('BUG-701 DirectoryBrowseDialog：移除非法 role="listbox" 改用语义列表 + aria-busy，加载中禁用行按钮并将状态置顶', async () => {
  const { createElement } = await import('react')
  const { flushUi, loadRtl } = await import('../client-dom-helpers.ts')
  const { zh } = await import('../../../packages/deep-research-pack/src/client/locales.ts')
  const { createDirectoryBrowseStore } = await import('../../../packages/deep-research-pack/src/client/contract/directory-browse.ts')
  const { DirectoryBrowseDialog } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/DirectoryBrowseDialog.tsx')
  const rtl = await loadRtl()
  const store = createDirectoryBrowseStore()
  const resolveHolder: { fn: (() => void) | null } = { fn: null }
  let calls = 0
  const face: DirectoryBrowseFace = {
    listDirectory: async (target?: string) => {
      calls += 1
      if (calls === 1) {
        return {
          path: '/home/u',
          home: '/home/u',
          crumbs: [{ name: '/', path: '/', hidden: false }, { name: 'home', path: '/home', hidden: false }, { name: 'u', path: '/home/u', hidden: false }],
          entries: [{ name: 'projects', path: '/home/u/projects', hidden: false }],
          truncated: false,
        }
      }
      return await new Promise((resolve) => {
        resolveHolder.fn = () =>{  resolve({ path: target ?? '/home/u/projects', home: '/home/u', crumbs: [], entries: [], truncated: false }) }
      })
    },
  }
  try {
    void store.open()
    rtl.render(createElement(DirectoryBrowseDialog, stubAs<DirectoryBrowseDialogProps>({ store, face, t: makePackTranslator(zh) })))
    await flushUi(rtl.act, 6)

    const list = document.querySelector('[data-testid="directory-browse-dialog"] ul')
    assert.ok(list, '应渲染目录列表 ul')
    assert.notEqual(list.getAttribute('role'), 'listbox', 'BUG-701：含 button 的目录导航列表不得标注无 role="option" 的 role="listbox"')
    assert.equal(list.getAttribute('aria-busy'), 'false', 'BUG-701：加载完成后 ul 应标 aria-busy="false"')

    // 点击子目录触发第二次挂起加载：列表标 aria-busy="true"，所有目录行按钮禁用，且加载提示在列表第一项
    const projBtn = [...list.querySelectorAll('li button')].find(b => b.textContent?.includes('projects'))
    assert.ok(projBtn, '应渲染 projects 目录行')
    rtl.fireEvent.click(projBtn)
    await flushUi(rtl.act, 2)

    assert.equal(list.getAttribute('aria-busy'), 'true', 'BUG-701：加载期间 ul 必须标 aria-busy="true"')
    const rowBtns = [...list.querySelectorAll('li button')]
    assert.ok(rowBtns.length >= 2)
    for (const btn of rowBtns) {
      assert.ok(btn instanceof HTMLButtonElement)
      assert.equal(btn.disabled, true, `BUG-701：加载中目录行按钮必须禁用防竞态点击（${btn.textContent}）`)
    }
    const firstLi = list.querySelector('li')
    assert.equal(firstLi?.getAttribute('role'), 'status', 'BUG-701：加载中提示必须置顶为列表首个 role="status" 项')

    if (typeof resolveHolder.fn === 'function') resolveHolder.fn()
    await flushUi(rtl.act, 4)
    store.cancel()
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-707——revealStatusTab 未发 overview 视图切换信号，导致已挂载且停留在「推理脉络 (graph)」
// 的 ResearchStatusTab 被困在图视图，隐藏 HITL 横幅与态势总览；红配方：删掉 revealStatusTab 的 emitStatusView('overview') → BUG-707 用例红。
test('BUG-707 createRightbarNav：revealStatusTab 必须发出 overview 切回请求，且不得被 revealGraphTab 相互覆盖', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { RESEARCH_STATUS_TAB_KIND } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const sidebarRight: SidebarRightResourceHost = {
    openResource: () => {},
    openTab: () => {},
    mounted: { getSnapshot: () => 's-main' },
    isExpanded: () => true,
    toggleExpanded: () => {},
    tabsIn: () => [{ id: 'tab-status', kind: RESEARCH_STATUS_TAB_KIND }],
    focus: () => {},
  }
  const nav = createRightbarNav(sidebarRight, { openSession: () => {} }, () => {})
  const seen: Array<{ readonly view: 'overview' | 'graph'; readonly nodeId: string | null }> = []
  const unsub = nav.requestedStatusView.subscribe(() => {
    const req = nav.requestedStatusView.get()
    if (req !== null) {
      seen.push({ view: req.view, nodeId: req.nodeId ?? null })
      nav.requestedStatusView.clear()
    }
  })

  // 1. 先切到推理脉络（graph）
  nav.revealGraphTab('W2')
  assert.deepEqual([...seen], [{ view: 'graph', nodeId: 'W2' }], 'revealGraphTab 必须发出 graph 请求且不被内部 revealStatusTab 覆盖')

  // 2. 再触发 revealStatusTab（Primary+Shift+U / Final 过程按钮 / HITL 提醒）→ 必须发回 overview
  nav.revealStatusTab()
  assert.deepEqual(
    [...seen],
    [{ view: 'graph', nodeId: 'W2' }, { view: 'overview', nodeId: null }],
    'BUG-707：revealStatusTab 必须发出 view="overview" 请求，把已停留在 graph 的状态页签切回态势总览与 HITL 告警区',
  )
  unsub()
  nav.dispose()
})

// 负例留证 2026-12-07：BUG-715——同窗格已有「研究状态」时点「分屏看状态」只做 focus 而未真正分屏，反而切走销毁「终稿」视图；
// 红配方：去掉 focusOrOpenStatusTab 在 preferNewPane 下先 split 后迁新窗格关闭旧副本的逻辑 → BUG-715 用例红。
test('BUG-715 createRightbarNav：同窗格已有研究状态时点「分屏看状态（preferNewPane）」真正拆出新窗格并关闭旧副本，无法分屏时回退聚焦', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { RESEARCH_STATUS_TAB_KIND } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')

  type OpRecord =
    | { readonly kind: 'split' }
    | { readonly kind: 'openTab'; readonly tabKind: string; readonly opts: unknown }
    | { readonly kind: 'close'; readonly id: string }
    | { readonly kind: 'focus'; readonly id: string }
  const ops: OpRecord[] = []
  let tabs = [
    { id: 'tab-status-1', kind: RESEARCH_STATUS_TAB_KIND },
    { id: 'tab-final-1', kind: 'research-final' },
  ]
  let allowSplit = true
  const sidebarRight: SidebarRightResourceHost = {
    openResource: () => {},
    openTab: (kind: string, opts?: unknown) => { ops.push({ kind: 'openTab', tabKind: kind, opts }) },
    mounted: { getSnapshot: () => 's-main' },
    isExpanded: () => true,
    toggleExpanded: () => {},
    tabsIn: () => tabs,
    split: () => {
      if (!allowSplit) return undefined
      ops.push({ kind: 'split' })
      tabs = [...tabs, { id: 'tab-guide-2', kind: 'guide' }]
      return 'pane-2'
    },
    close: (id: string) => { ops.push({ kind: 'close', id }) },
    focus: (id: string) => { ops.push({ kind: 'focus', id }) },
  }
  const nav = createRightbarNav(sidebarRight, { openSession: () => {} }, () => {})
  nav.revealStatusTab(undefined, { preferNewPane: true })

  assert.deepEqual([...ops], [
    { kind: 'split' },
    { kind: 'openTab', tabKind: RESEARCH_STATUS_TAB_KIND, opts: { paneId: 'pane-2', replaceTab: 'tab-guide-2' } },
    { kind: 'close', id: 'tab-status-1' },
  ], 'BUG-715：单窗格已有研究状态时 preferNewPane 必须先 split，再把研究状态开到新窗格并关闭原窗格旧副本')

  // 2. 已双分屏/无余量时（split 返回 undefined），安全回退聚焦已有研究状态页签
  ops.length = 0
  allowSplit = false
  nav.revealStatusTab(undefined, { preferNewPane: true })
  assert.deepEqual([...ops], [{ kind: 'focus', id: 'tab-status-1' }], '无法再分屏时应安全回退聚焦既有研究状态页签')
  nav.dispose()
})
