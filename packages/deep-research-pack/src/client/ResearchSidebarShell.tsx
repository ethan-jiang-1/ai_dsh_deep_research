/**
 * ResearchSidebarShell.tsx —— 替代通用 `ui-sidebar` 的极薄研究侧栏壳（`sidebar` + `shell.leading`）。
 *
 * 100% 复用 DSH 原生能力：
 *   - 原样声明全部 8 个标准子槽（`sidebar.brand.*` / `sidebar.panellist*` / `sidebar.workspaces` / `sidebar.settings` / `sidebar.footer.action`），
 *     不破坏宿主任何下游插件挂载；
 *   - 顶栏主入口改为「新研究」（`sidebarNewResearch`），直连 `startResearch`（底层 = `uiWorkspace.startSession`）；
 *   - 保留宽/窄收折过渡、macOS 桌面端 `shell.leading` 窗口控件、指针悬停滚动条显隐与快捷键提示。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  FishLogo,
  IconAppsAddOutlineRegular,
  IconPanelLeftOutlineRegular,
  IconSparkleMedium,
  IconSparkleRegular,
  isDarwinDesktop,
  Menu,
  ShortcutKeys,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SectionScroller, SidebarPanelActionEntry, SidebarPanelMetadata, SidebarSectionHookContext } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import {
  RESEARCH_BRAND_MARK_SLOT,
  RESEARCH_BRAND_NAME_SLOT,
  RESEARCH_HUB_PANEL_ID,
  RESEARCH_HUB_PANEL_SLOT,
  RESEARCH_SIDEBAR_FOOTER_ACTION_SLOT,
  RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT,
  RESEARCH_SIDEBAR_SETTINGS_SLOT,
  RESEARCH_SIDEBAR_TOGGLE_BADGE_SLOT,
  RESEARCH_SIDEBAR_WORKSPACES_SLOT,
} from './keys.ts'
import css from './ResearchSidebarShell.module.css'

const COLLAPSE_SETTLE_MS = 150
const SCROLLBAR_LINGER_MS = 2000
const NOOP_SECTION_SCROLLER: SectionScroller = { bindScrollerRef: () => {} }
const SECTION_HOOK_CONTEXT: SidebarSectionHookContext = { useSectionScroller: () => NOOP_SECTION_SCROLLER }

export interface ResearchSidebarShellInjected {
  readonly startResearch: () => void
  readonly toggleSidebar: () => void
  readonly selectPanel: (id: MainPanelId) => void
  readonly setPinned: (id: string, pinned: boolean) => void
  readonly hooks: {
    readonly panels: HostObservable<readonly SidebarPanelMetadata[]>
    readonly shortcuts: HostObservable<readonly ShortcutCatalogEntry[]>
    readonly entryPins: HostObservable<readonly string[]>
    readonly entryActions: HostObservable<boolean>
  }
}

export type ResearchSidebarShellProps =
  PropsRuntime<'sidebar'>
  & PropsRenderSlots<
    | 'sidebar.brand.mark'
    | 'sidebar.brand.name'
    | 'sidebar.toggle.badge'
    | 'sidebar.panellist'
    | 'sidebar.panellist.actions'
    | 'sidebar.workspaces'
    | 'sidebar.settings'
    | 'sidebar.footer.action'
  >
  & InjectFace<ResearchSidebarShellInjected>
  & PropsLocale<'deepResearchPack'>

export type ResearchHeaderLeadingProps =
  PropsRuntime<'shell.leading'>
  & InjectFace<Pick<ResearchSidebarShellInjected, 'startResearch' | 'toggleSidebar'> & {
    readonly hooks: { readonly shortcuts: HostObservable<readonly ShortcutCatalogEntry[]> }
  }>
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
  renderSlot,
}: Pick<SidebarPanelMetadata, 'id' | 'label'> & {
  readonly wide: boolean
  readonly usePanelInfo: ResearchSidebarShellProps['usePanelInfo']
  readonly selectPanel: (id: MainPanelId) => void
  readonly renderSlot: ResearchSidebarShellProps['renderSlot']
}): ReactNode {
  const active = usePanelInfo((info) => info.activePanelId === id)
  return (
    <Tooltip label={label} delayMs={500} disabled={wide}>
      <button
        type="button"
        className={cx(css.panelRow, active && css.panelActive)}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        onClick={() => { selectPanel(id) }}
      >
        <span className={css.panelGlyph} aria-hidden="true">
          {renderSlot(RESEARCH_HUB_PANEL_SLOT, { size: wide ? 16 : 18, active }, { only: id })}
        </span>
        {wide && <span className={cx(css.panelTitle, css.wide)}>{label}</span>}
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
            onClick={() => { setOpen((prev) => !prev) }}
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

/** 左栏极薄研究壳：复用 DSH 原生槽位树与布局几何，主入口 = 「新研究」。 */
export function ResearchSidebarShell({
  collapsed,
  width,
  startResearch,
  toggleSidebar,
  selectPanel,
  setPinned,
  usePanels,
  useShortcuts,
  usePanelInfo,
  useEntryPins = useNoEntryPins,
  useEntryActions = useNoEntryActions,
  t,
  renderSlot,
}: ResearchSidebarShellProps): ReactNode {
  const panels = usePanels((snapshot) => snapshot)
  const unpinned = useEntryPins((ids) => ids)
  const activePanelId = usePanelInfo((info) => info.activePanelId)
  const hasEntryActions = useEntryActions((registered) => registered)
  const toggleShortcut = useShortcuts((rows) => rows.find((row) => row.id === 'sidebar.left.toggle'))
  const newShortcut = useShortcuts((rows) => rows.find((row) => row.id === 'session.new'))
  const toggleLabel = collapsed ? t('sidebarToggleOpen') : t('sidebarToggleCollapse')
  const newResearchLabel = t('sidebarNewResearch')

  const [settled, setSettled] = useState(collapsed)
  useEffect(() => {
    if (!collapsed) {
      setSettled(false)
      return
    }
    const timer = window.setTimeout(() => { setSettled(true) }, COLLAPSE_SETTLE_MS)
    return () => { window.clearTimeout(timer) }
  }, [collapsed])

  const windowsTitlebar = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-windows-titlebar')
  const wide = windowsTitlebar ? !collapsed : !collapsed || !settled
  const captionTooltipSide = windowsTitlebar ? 'bottom' : 'right'

  const lastWideWidth = useRef(width)
  if (!collapsed) lastWideWidth.current = width
  const everWide = useRef(!collapsed)
  if (!collapsed) everWide.current = true

  const column = useRef<HTMLDivElement>(null)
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
    <Tooltip label={toggleLabel} shortcutKeys={toggleShortcut?.keys} delayMs={500} side={captionTooltipSide}>
      <button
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
      </button>
    </Tooltip>
  )

  return (
    <div
      ref={column}
      data-testid="research-sidebar-shell"
      className={cx(
        css.root,
        !wide && css.collapsed,
        !wide && everWide.current && css.railIn,
        collapsed && wide && css.fading,
        !pointerInside && css.quietBars,
      )}
      style={wide ? { width: collapsed ? lastWideWidth.current : width } : undefined}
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
          return darwinDesktop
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

      {(panels.length > 0 || hasEntryActions) && (
        <nav className={css.panelList} aria-label={t('sidebarPanelsAria')}>
          {panels.filter(({ id }) => id === RESEARCH_HUB_PANEL_ID || !unpinned.includes(id)).map(({ id, label }) => (
            <PanelRow
              key={id}
              id={id}
              label={label}
              wide={wide}
              usePanelInfo={usePanelInfo}
              selectPanel={selectPanel}
              renderSlot={renderSlot}
            />
          ))}
          {hasEntryActions && (
            <PanelMoreMenu
              wide={wide}
              label={t('sidebarMorePanels')}
              entries={panels.filter(({ id }) => id !== RESEARCH_HUB_PANEL_ID)
                .map(({ id, label }) => ({ id, label, pinned: !unpinned.includes(id), active: id === activePanelId }))}
              onOpen={(id) => {
                const panel = panels.find((cand) => cand.id === id)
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
          expandSidebar: () => { if (collapsed) toggleSidebar() },
        }, { hookContext: SECTION_HOOK_CONTEXT })}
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

/** macOS 桌面端侧栏完全折叠时的窗口顶栏控件（`shell.leading` 槽位）。 */
export function ResearchHeaderLeading({
  toggleSidebar,
  startResearch,
  useShortcuts,
  t,
}: ResearchHeaderLeadingProps): ReactNode {
  const toggleShortcut = useShortcuts((rows) => rows.find((row) => row.id === 'sidebar.left.toggle'))
  const newShortcut = useShortcuts((rows) => rows.find((row) => row.id === 'session.new'))
  const openLabel = t('sidebarToggleOpen')
  const newLabel = t('sidebarNewResearch')

  return (
    <div className={css.leadingControls}>
      <Tooltip label={openLabel} shortcutKeys={toggleShortcut?.keys} delayMs={500}>
        <button
          type="button"
          className={css.iconButton}
          aria-label={openLabel}
          aria-keyshortcuts={toggleShortcut?.aria}
          onClick={() => { toggleSidebar() }}
        >
          <IconPanelLeftOutlineRegular size={16} />
        </button>
      </Tooltip>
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
    </div>
  )
}
