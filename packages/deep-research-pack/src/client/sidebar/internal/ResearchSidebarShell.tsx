/**
 * ResearchSidebarShell.tsx —— 替代通用 `ui-sidebar` 的极薄研究侧栏壳（`sidebar` + `shell.leading`）。
 *
 * 100% 复用 DSH 原生能力：
 *   - 原样声明全部 8 个标准子槽（`sidebar.brand.*` / `sidebar.panellist*` / `sidebar.workspaces` / `sidebar.settings` / `sidebar.footer.action`），
 *     不破坏宿主任何下游插件挂载；
 *   - 顶栏主入口改为「新研究」（`sidebarNewResearch`），直连 `startResearch`（底层 = `uiWorkspace.startSession`）；
 *   - 保留宽/窄收折过渡、macOS 桌面端 `shell.leading` 窗口控件、指针悬停滚动条显隐与快捷键提示。
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  FishLogo, focusWithoutRing, IconAppsAddOutlineRegular, IconPanelLeftOutlineRegular,
  IconSlidersTwoOutlineRegular, IconSparkleMedium, IconSparkleRegular, isBehindModal, isDarwinDesktop, Menu,
  ShortcutKeys, StateDot, Tooltip, useModalLayer,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  FactoryComponentPropsOf, HostObservable, InjectFace, PropsLocale,
  PropsRenderFactories, PropsRenderSlots, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SidebarPanelActionEntry, SidebarPanelMetadata } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { SidebarDefaultsIndicator } from '../../contract/defaults-contract.ts'
import { EMPTY_SIDEBAR_HITL_SUMMARY, type SidebarHitlSummary } from '../../contract/cross-panel-state.ts'
import { countText } from '../../../lib/shared/i18n.ts'
import { createSidebarScrollHandoff } from '../sidebar-scroll-handoff.ts'
import {
  RESEARCH_BRAND_MARK_SLOT,
  RESEARCH_BRAND_NAME_SLOT,
  RESEARCH_HUB_PANEL_ID,
  RESEARCH_HUB_PANEL_SLOT,
  RESEARCH_HUB_PANEL_TRAILING_SLOT,
  RESEARCH_SIDEBAR_FOOTER_ACTION_SLOT,
  RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT,
  RESEARCH_SIDEBAR_PANEL_ICON_SLOT,
  RESEARCH_SIDEBAR_PANEL_TRAILING_SLOT,
  RESEARCH_SIDEBAR_SESSION_ACTION_SLOT,
  RESEARCH_SIDEBAR_SETTINGS_SLOT,
  RESEARCH_SIDEBAR_TOGGLE_BADGE_SLOT,
  RESEARCH_SIDEBAR_WORKSPACES_SLOT,
} from '../../contract/keys.ts'
import css from '../ResearchSidebarShell.module.css'

const COLLAPSE_SETTLE_MS = 150
const SCROLLBAR_LINGER_MS = 2000

export interface ResearchSidebarShellInjected {
  readonly startResearch: () => void
  readonly toggleSidebar: () => void
  readonly selectPanel: (id: MainPanelId) => void
  readonly setPinned: (id: string, pinned: boolean) => void
  readonly openDefaults?: () => void
  readonly hooks: {
    readonly panels: HostObservable<readonly SidebarPanelMetadata[]>
    readonly shortcuts: HostObservable<readonly ShortcutCatalogEntry[]>
    readonly entryPins: HostObservable<readonly string[]>
    readonly entryActions: HostObservable<boolean>
  }
}

/** 复用 `sidebar.panel.icon` 工厂槽按需渲染已注册的全局面板图标（对齐 DSH 0.2.2 PanelIcon）。 */
export function ResearchSidebarPanelIcon({ id, size, active, renderSlot }: FactoryComponentPropsOf<'sidebar.panel.icon'>): ReactNode {
  return renderSlot(RESEARCH_HUB_PANEL_SLOT, { size, active }, { only: id })
}

/** 复用 `sidebar.panel.trailing` 工厂槽按需渲染面板行尾随内容（对齐 DSH 0.3.0 PanelTrailing）。 */
export function ResearchSidebarPanelTrailing({ id, wide, active, renderSlot }: FactoryComponentPropsOf<'sidebar.panel.trailing'>): ReactNode {
  return renderSlot(RESEARCH_HUB_PANEL_TRAILING_SLOT, { wide, active }, { only: id })
}

export type ResearchSidebarShellProps =
  PropsRuntime<'sidebar'>
  & PropsRenderSlots<
    | 'sidebar.brand.mark'
    | 'sidebar.brand.name'
    | 'sidebar.toggle.badge'
    | 'sidebar.panellist.actions'
    | 'sidebar.workspaces'
    | 'sidebar.settings'
    | 'sidebar.footer.action'
    | 'sidebar.session.action'
  >
  & Partial<PropsRenderFactories>
  & InjectFace<ResearchSidebarShellInjected>
  & {
    readonly useDefaultsSummary?: (<T>(selector: (info: SidebarDefaultsIndicator) => T) => T) | undefined
    readonly useHitlSummary?: (<T>(selector: (info: SidebarHitlSummary) => T) => T) | undefined
  }
  & PropsLocale<'deepResearchPack'>

export type ResearchHeaderLeadingProps =
  PropsRuntime<'shell.leading'>
  & InjectFace<Pick<ResearchSidebarShellInjected, 'startResearch' | 'toggleSidebar'> & {
    readonly hooks: { readonly shortcuts: HostObservable<readonly ShortcutCatalogEntry[]> }
  }>
  & {
    readonly useHitlSummary?: (<T>(selector: (info: SidebarHitlSummary) => T) => T) | undefined
  }
  & PropsLocale<'deepResearchPack'>

function cx(...parts: readonly (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

function PanelRow({
  id,
  label,
  wide,
  usePanelInfo,
  selectPanel,
  renderFactorySlot,
}: Pick<SidebarPanelMetadata, 'id' | 'label'> & {
  readonly wide: boolean
  readonly usePanelInfo: ResearchSidebarShellProps['usePanelInfo']
  readonly selectPanel: (id: MainPanelId) => void
  readonly renderFactorySlot?: ResearchSidebarShellProps['renderFactorySlot']
}): ReactNode {
  const active = usePanelInfo(info => info.activePanelId === id)
  const trailingId = useId()
  return (
    <Tooltip label={label} delayMs={500} disabled={wide}>
      <button
        type="button"
        className={cx(css.panelRow, active && css.panelActive)}
        aria-label={label}
        aria-describedby={trailingId}
        aria-current={active ? 'page' : undefined}
        onClick={() => { selectPanel(id) }}
      >
        <span className={css.panelGlyph} aria-hidden="true">
          {renderFactorySlot?.(RESEARCH_SIDEBAR_PANEL_ICON_SLOT, { id, size: wide ? 16 : 18, active }) ?? null}
        </span>
        {wide && <span className={cx(css.panelTitle, css.wide)}>{label}</span>}
        <span id={trailingId} className={css.panelTrailing}>
          {renderFactorySlot?.(RESEARCH_SIDEBAR_PANEL_TRAILING_SLOT, { id, wide, active }) ?? null}
        </span>
      </button>
    </Tooltip>
  )
}

function PanelMoreMenu({
  wide,
  label,
  entries,
  onOpen,
  onPinnedChange,
  renderSlot,
}: {
  readonly wide: boolean
  readonly label: string
  readonly entries: readonly SidebarPanelActionEntry[]
  readonly onOpen: (id: string) => void
  readonly onPinnedChange: (id: string, pinned: boolean) => void
  readonly renderSlot: ResearchSidebarShellProps['renderSlot']
}): ReactNode {
  const [open, setOpen] = useState(false)
  const onDismiss = (): void => { setOpen(false) }
  return (
    <Menu
      open={open}
      onClose={onDismiss}
      portal
      autoFocus
      anchor={(
        <Tooltip label={label} delayMs={500} disabled={wide}>
          <button
            type="button"
            className={css.panelRow}
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => { setOpen(prev => !prev) }}
          >
            <span className={css.panelGlyph} aria-hidden="true">
              <IconAppsAddOutlineRegular size={wide ? 16 : 18} />
            </span>
            {wide && <span className={cx(css.panelTitle, css.wide)}>{label}</span>}
          </button>
        </Tooltip>
      )}
    >
      {renderSlot(RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT, { entries, onOpen, onPinnedChange, onDismiss })}
    </Menu>
  )
}

const useNoEntryPins = <T,>(sel: (ids: readonly string[]) => T): T => sel([])
const useNoEntryActions = <T,>(sel: (has: boolean) => T): T => sel(false)
const DEFAULT_SIDEBAR_DEFAULTS: SidebarDefaultsIndicator = { kind: 'auto', count: 0, modalOpen: false }
const useNoDefaultsSummary = <T,>(sel: (info: SidebarDefaultsIndicator) => T): T => sel(DEFAULT_SIDEBAR_DEFAULTS)
const useNoHitlSummary = <T,>(sel: (info: SidebarHitlSummary) => T): T => sel(EMPTY_SIDEBAR_HITL_SUMMARY)

function formatCollapsedToggleLabel(
  t: ResearchSidebarShellProps['t'],
  baseLabel: string,
  hitl: SidebarHitlSummary,
): string {
  if (hitl.count <= 0) return baseLabel
  if (hitl.count === 1 && hitl.latestTitle !== null) {
    return t('sidebarToggleOpenHitlOne', { title: hitl.latestTitle })
  }
  return countText(t, hitl.count, 'sidebarToggleOpenHitlCountOne', 'sidebarToggleOpenHitlCountOther')
}

function withFallback<T>(value: T | undefined, fallback: T): T {
  return value ?? fallback
}

function canStartRemote(fn: ((cap: 'session/create') => boolean) | undefined): boolean {
  return fn?.('session/create') ?? true
}

/** 左栏极薄研究壳：复用 DSH 原生槽位树与布局几何，主入口 = 「新研究」。 */
export function ResearchSidebarShell({
  collapsed,
  width,
  drawer: drawerProp,
  startResearch,
  toggleSidebar,
  selectPanel,
  setPinned,
  openDefaults,
  usePanels,
  useShortcuts,
  usePanelInfo,
  useRemoteAccess,
  useEntryPins: useEntryPinsProp,
  useEntryActions: useEntryActionsProp,
  useDefaultsSummary: useDefaultsSummaryProp,
  useHitlSummary: useHitlSummaryProp,
  t,
  renderSlot,
  renderFactorySlot,
}: ResearchSidebarShellProps): ReactNode {
  const drawer = withFallback<boolean>(drawerProp, false)
  const useEntryPins = withFallback(useEntryPinsProp, useNoEntryPins)
  const useEntryActions = withFallback(useEntryActionsProp, useNoEntryActions)
  const useDefaultsSummary = withFallback(useDefaultsSummaryProp, useNoDefaultsSummary)
  const useHitlSummary = withFallback(useHitlSummaryProp, useNoHitlSummary)
  const canStartSession = canStartRemote(useRemoteAccess)
  const panels = usePanels(snapshot => snapshot)
  const unpinned = useEntryPins(ids => ids)
  const activePanelId = usePanelInfo(info => info.activePanelId)
  const hasEntryActions = useEntryActions(registered => registered)
  const defaultsSummary = useDefaultsSummary(info => info)
  const hitlSummary = useHitlSummary(info => info)
  const toggleShortcut = useShortcuts(rows => rows.find(row => row.id === 'sidebar.left.toggle'))
  const newShortcut = useShortcuts(rows => rows.find(row => row.id === 'session.new'))
  const toggleLabel = collapsed
    ? formatCollapsedToggleLabel(t, t('sidebarToggleOpen'), hitlSummary)
    : t('sidebarToggleCollapse')
  const newResearchLabel = t('sidebarNewResearch')
  const defaultsLabel = t('hubTabDefaults')

  const [settled, setSettled] = useState(collapsed)
  useEffect(() => {
    if (drawer || !collapsed) {
      setSettled(collapsed)
      return
    }
    const timer = window.setTimeout(() => { setSettled(true) }, COLLAPSE_SETTLE_MS)
    return () => { window.clearTimeout(timer) }
  }, [collapsed, drawer])

  const windowsTitlebar = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-windows-titlebar')
  const wide = drawer || (windowsTitlebar ? !collapsed : !collapsed || !settled)
  const captionTooltipSide = windowsTitlebar ? 'bottom' : 'right'

  const lastWideWidth = useRef(width)
  if (drawer || !collapsed) lastWideWidth.current = width
  const animateRail = useRef(!collapsed)
  if (drawer || !collapsed) animateRail.current = !collapsed

  const column = useRef<HTMLDivElement | null>(null)
  const scrollHandoffRef = useRef<ReturnType<typeof createSidebarScrollHandoff> | null>(null)
  if (scrollHandoffRef.current === null) scrollHandoffRef.current = createSidebarScrollHandoff()
  const scrollHandoff = scrollHandoffRef.current
  const bindColumnRef = (el: HTMLDivElement | null): void => {
    column.current = el
    scrollHandoff.bindViewportRef(el)
  }
  const sidebarFocus = useRef<Element | null>(null)
  useModalLayer(column, drawer && !collapsed, toggleSidebar)
  useLayoutEffect(() => {
    if (!collapsed) return
    const controlled = sidebarFocus.current?.getAttribute('aria-controls')?.split(/\s+/) ?? []
    const ownsMenuFocus = controlled.some(id => document.getElementById(id)?.contains(document.activeElement))
    if (sidebarFocus.current !== document.activeElement && !ownsMenuFocus) return
    const opener = drawer
      ? column.current?.ownerDocument.querySelector<HTMLElement>('[data-sidebar-opener]')
      : column.current?.querySelector<HTMLElement>('[data-sidebar-toggle]')
    if (opener !== null && opener !== undefined && !isBehindModal(opener)) {
      focusWithoutRing(opener, { preventScroll: true })
    }
  }, [drawer, collapsed])
  const [pointerInside, setPointerInside] = useState(false)
  const lingerTimer = useRef<number | undefined>(undefined)

  const armLinger = (): void => {
    if (lingerTimer.current !== undefined) return
    lingerTimer.current = window.setTimeout(() => {
      lingerTimer.current = undefined
      setPointerInside(false)
    }, SCROLLBAR_LINGER_MS)
  }
  const cancelLinger = (): void => {
    window.clearTimeout(lingerTimer.current)
    lingerTimer.current = undefined
  }

  useEffect(() => {
    if (!pointerInside) return
    const onMove = (event: PointerEvent): void => {
      const rect = column.current?.getBoundingClientRect()
      if (rect === undefined) return
      const inside = event.clientX >= rect.left && event.clientX < rect.right
        && event.clientY >= rect.top && event.clientY < rect.bottom
      if (inside) cancelLinger()
      else armLinger()
    }
    document.addEventListener('pointermove', onMove)
    return () => {
      document.removeEventListener('pointermove', onMove)
      cancelLinger()
    }
  }, [pointerInside])

  const darwinDesktop = isDarwinDesktop()

  const toggle = (
    <Tooltip label={toggleLabel} shortcutKeys={toggleShortcut?.keys} delayMs={500} side={captionTooltipSide} portal={drawer}>
      <button
        data-sidebar-toggle
        data-modal-autofocus={drawer || undefined}
        type="button"
        className={cx(css.iconButton, css.toggle)}
        aria-label={toggleLabel}
        aria-keyshortcuts={toggleShortcut?.aria}
        onClick={() => { toggleSidebar() }}
      >
        {!wide && !windowsTitlebar && (
          <span className={css.railMark} aria-hidden="true">
            {renderSlot(RESEARCH_BRAND_MARK_SLOT, { size: 24 }, { fallback: <FishLogo size={24} /> })}
          </span>
        )}
        <IconPanelLeftOutlineRegular className={css.panelIcon} size={wide || windowsTitlebar ? 16 : 18} />
        {!wide && renderSlot(RESEARCH_SIDEBAR_TOGGLE_BADGE_SLOT, {})}
        {!wide && hitlSummary.count > 0 && (
          <span className={css.hitlDot} data-testid="research-sidebar-hitl-dot" aria-hidden="true">
            <StateDot state="warning" size={7} />
          </span>
        )}
      </button>
    </Tooltip>
  )

  return (
    <div
      ref={bindColumnRef}
      data-testid="research-sidebar-shell"
      onFocusCapture={(event) => { sidebarFocus.current = event.target }}
      role={drawer ? 'dialog' : undefined}
      data-shortcut-modal={drawer ? 'sidebar' : undefined}
      aria-modal={drawer && !collapsed ? true : undefined}
      aria-label={drawer ? t('sidebarPanelsAria') : undefined}
      tabIndex={drawer ? -1 : undefined}
      className={cx(
        css.root,
        !wide && css.collapsed,
        !wide && animateRail.current && css.railIn,
        !drawer && collapsed && wide && css.fading,
        !pointerInside && css.quietBars,
      )}
      style={wide ? { width: !drawer && collapsed ? lastWideWidth.current : width } : undefined}
      onPointerEnter={() => {
        cancelLinger()
        setPointerInside(true)
      }}
      onPointerLeave={() => { armLinger() }}
    >
      {darwinDesktop && <div className={css.topStrip} data-window-drag>{toggle}</div>}
      <div className={css.logoRow} data-window-drag>
        {wide && (() => {
          const identity = (
            <span className={css.brandIdentity} aria-hidden="true">
              <span className={css.brandMark}>
                {renderSlot(RESEARCH_BRAND_MARK_SLOT, { size: 24 }, { fallback: <FishLogo size={24} /> })}
              </span>
              <span className={css.brandName}>
                {renderSlot(RESEARCH_BRAND_NAME_SLOT, {}, {
                  fallback: <span>{t('brandName')}</span>,
                })}
              </span>
            </span>
          )
          return darwinDesktop || !canStartSession
            ? <span className={cx(css.brand, css.wide)}>{identity}</span>
            : (
              <button
                type="button"
                className={cx(css.brand, css.wide)}
                aria-label={t('sidebarBrandHomeAria')}
                aria-keyshortcuts={newShortcut?.aria}
                onClick={() => { startResearch() }}
              >
                {identity}
              </button>
            )
        })()}
        {!darwinDesktop && toggle}
      </div>

      {canStartSession && (
        <div className={css.newResearchRow}>
          {renderSlot(RESEARCH_SIDEBAR_SESSION_ACTION_SLOT, { wide }, {
            children: (
              <Tooltip label={newResearchLabel} shortcutKeys={newShortcut?.keys} delayMs={500} side={captionTooltipSide} disabled={wide}>
                <button
                  type="button"
                  className={css.newResearch}
                  data-testid="research-sidebar-new"
                  aria-label={newResearchLabel}
                  aria-keyshortcuts={newShortcut?.aria}
                  onClick={() => { startResearch() }}
                >
                  <span className={css.newResearchLabelMask}>
                    <span className={css.newResearchContent}>
                      {wide
                        ? <IconSparkleMedium size={14} />
                        : <IconSparkleRegular size={windowsTitlebar ? 16 : 18} />}
                      {wide && <span className={cx(css.newResearchLabel, css.wide)}>{newResearchLabel}</span>}
                    </span>
                  </span>
                  {wide && newShortcut !== undefined && newShortcut.keys.length > 0 && (
                    <span className={css.newResearchShortcut} aria-hidden="true">
                      <ShortcutKeys keys={newShortcut.keys} />
                    </span>
                  )}
                </button>
              </Tooltip>
            ),
          })}
        </div>
      )}

      {(panels.length > 0 || openDefaults !== undefined || hasEntryActions) && (
        <nav className={css.panelList} aria-label={t('sidebarPanelsAria')}>
          {panels.filter(({ id }) => id === RESEARCH_HUB_PANEL_ID || !unpinned.includes(id)).map(({ id, label }) => (
            <PanelRow
              key={id}
              id={id}
              label={label}
              wide={wide}
              usePanelInfo={usePanelInfo}
              selectPanel={selectPanel}
              renderFactorySlot={renderFactorySlot}
            />
          ))}
          {openDefaults !== undefined && (
            <Tooltip label={defaultsLabel} delayMs={500} disabled={wide}>
              <button
                type="button"
                data-testid="research-sidebar-defaults"
                className={cx(css.panelRow, defaultsSummary.modalOpen && css.panelActive)}
                aria-label={defaultsLabel}
                aria-haspopup="dialog"
                aria-expanded={defaultsSummary.modalOpen}
                onClick={() => { openDefaults() }}
              >
                <span className={css.panelGlyph} aria-hidden="true">
                  <IconSlidersTwoOutlineRegular size={wide ? 16 : 18} />
                </span>
                {wide && <span className={cx(css.panelTitle, css.wide)}>{defaultsLabel}</span>}
                {defaultsSummary.kind === 'invalid' ? (
                  <span className={cx(css.panelTrailing, css.panelTrailingWarn)} data-testid="research-sidebar-defaults-badge">
                    <StateDot state="warning" size={7} />
                    {wide && <span>{t('sidebarDefaultsCheck')}</span>}
                  </span>
                ) : wide && defaultsSummary.kind === 'active' && defaultsSummary.count > 0 ? (
                  <span className={cx(css.panelTrailing, css.panelTrailingActive)} data-testid="research-sidebar-defaults-badge">
                    {t('sidebarDefaultsCount', { count: String(defaultsSummary.count) })}
                  </span>
                ) : null}
              </button>
            </Tooltip>
          )}
          {hasEntryActions && (
            <PanelMoreMenu
              wide={wide}
              label={t('sidebarMorePanels')}
              entries={panels.filter(({ id }) => id !== RESEARCH_HUB_PANEL_ID)
                .map(({ id, label }) => ({ id, label, pinned: !unpinned.includes(id), active: id === activePanelId }))}
              onOpen={(id) => {
                const panel = panels.find(cand => cand.id === id)
                if (panel !== undefined) selectPanel(panel.id)
              }}
              onPinnedChange={(id, pinned) => { setPinned(id, pinned) }}
              renderSlot={renderSlot}
            />
          )}
        </nav>
      )}

      <div className={css.regionArea}>
        {renderSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT, {
          wide,
          collapsed,
          expandSidebar: () => { if (collapsed) toggleSidebar() },
        }, { hookContext: scrollHandoff.hookContext })}
      </div>

      <div className={css.footArea}>
        <div className={css.footerActions}>
          {renderSlot(RESEARCH_SIDEBAR_FOOTER_ACTION_SLOT, { wide })}
        </div>
        <div className={css.settingsArea}>
          {renderSlot(RESEARCH_SIDEBAR_SETTINGS_SLOT, { wide })}
        </div>
      </div>
    </div>
  )
}

/** 侧栏完全隐藏时的顶栏重开控件（`shell.leading` 槽位）：Web 仅留展开钮（契合 48px clearance），Desktop 保留新研究钮。 */
export function ResearchHeaderLeading({
  toggleSidebar,
  startResearch,
  useRemoteAccess,
  useShortcuts,
  useHitlSummary: useHitlSummaryProp,
  t,
}: ResearchHeaderLeadingProps): ReactNode {
  const desktop = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-platform')
  const canStartSession = canStartRemote(useRemoteAccess)
  const useHitlSummary = withFallback(useHitlSummaryProp, useNoHitlSummary)
  const hitlSummary = useHitlSummary(info => info)
  const toggleShortcut = useShortcuts(rows => rows.find(row => row.id === 'sidebar.left.toggle'))
  const newShortcut = useShortcuts(rows => rows.find(row => row.id === 'session.new'))
  const openLabel = formatCollapsedToggleLabel(t, t('sidebarToggleOpen'), hitlSummary)
  const newLabel = t('sidebarNewResearch')

  return (
    <div className={css.leadingControls}>
      <Tooltip label={openLabel} shortcutKeys={toggleShortcut?.keys} delayMs={500}>
        <button
          data-sidebar-opener
          type="button"
          className={css.iconButton}
          aria-label={openLabel}
          aria-keyshortcuts={toggleShortcut?.aria}
          onClick={() => { toggleSidebar() }}
        >
          <IconPanelLeftOutlineRegular size={16} />
          {hitlSummary.count > 0 && (
            <span className={css.hitlDot} data-testid="research-header-hitl-dot" aria-hidden="true">
              <StateDot state="warning" size={7} />
            </span>
          )}
        </button>
      </Tooltip>
      {desktop && canStartSession && (
        <Tooltip label={newLabel} shortcutKeys={newShortcut?.keys} delayMs={500}>
          <button
            type="button"
            className={css.iconButton}
            aria-label={newLabel}
            aria-keyshortcuts={newShortcut?.aria}
            onClick={() => { startResearch() }}
          >
            <IconSparkleRegular size={16} />
          </button>
        </Tooltip>
      )}
    </div>
  )
}
