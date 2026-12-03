/**
 * SidebarRowMenu.tsx —— 左侧栏参谋台行级原生操作菜单与重命名弹窗（100% 复用 DSH `Menu` / `Modal` / `Button`）。
 */
import { useState, type ReactNode } from 'react'
import {
  Button,
  IconArchiveOutlineRegular,
  IconBrowseOutlineRegular,
  IconChevronDownOutlineRegular,
  IconCloseFillRegular,
  IconEditOutlineRegular,
  IconEllipsisOutlineRegular,
  IconFolderCloseRegular,
  IconNewChatOutlineRegular,
  IconPinFillRegular,
  IconPinOutlineRegular,
  IconSearchOutlineRegular,
  IconSparkleRegular,
  Menu,
  Modal,
  Tooltip,
  type MenuEntry,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { RefObject } from 'react'
import css from './ResearchSidebarBrowser.module.css'

export interface SidebarRowMenuProps {
  readonly pinned: boolean
  readonly section: 'active' | 'delivered' | 'other'
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly onOpenChat: () => void
  readonly onOpenFinal?: (() => void) | undefined
  readonly onPromote?: (() => void) | undefined
  readonly onTogglePin: () => void
  readonly onStartRename: () => void
  readonly onArchive: () => void
}

/** 单行「…」菜单：直接驱动原生置顶、重命名、归档、阅读简报或零弹窗深挖。 */
export function SidebarRowMenu({
  pinned,
  section,
  t,
  onOpenChat,
  onOpenFinal,
  onPromote,
  onTogglePin,
  onStartRename,
  onArchive,
}: SidebarRowMenuProps): ReactNode {
  const [open, setOpen] = useState(false)
  const items: MenuEntry[] = []
  if (section === 'delivered' && onOpenFinal !== undefined) {
    items.push({ id: 'open-final', label: t('sidebarMenuOpenBrief'), icon: <IconBrowseOutlineRegular size={14} /> })
    items.push({ id: 'open-chat', label: t('sidebarMenuViewChat'), icon: <IconNewChatOutlineRegular size={14} /> })
    items.push({ type: 'separator', id: 'sep-1' })
  } else if (section === 'other' && onPromote !== undefined) {
    items.push({ id: 'promote', label: t('sidebarMenuStartResearch'), icon: <IconSparkleRegular size={14} /> })
    items.push({ type: 'separator', id: 'sep-1' })
  }
  items.push({
    id: 'pin',
    label: pinned ? t('sidebarMenuUnpin') : t('sidebarMenuPin'),
    icon: pinned ? <IconPinFillRegular size={14} /> : <IconPinOutlineRegular size={14} />,
  })
  items.push({ id: 'rename', label: t('sidebarMenuRename'), icon: <IconEditOutlineRegular size={14} /> })
  items.push({ type: 'separator', id: 'sep-2' })
  items.push({ id: 'archive', label: t('sidebarMenuArchive'), icon: <IconArchiveOutlineRegular size={14} /> })

  return (
    <Menu
      open={open}
      onClose={() => { setOpen(false) }}
      items={items}
      onSelect={(id) => {
        setOpen(false)
        if (id === 'open-final') onOpenFinal?.()
        else if (id === 'open-chat') onOpenChat()
        else if (id === 'promote') onPromote?.()
        else if (id === 'pin') onTogglePin()
        else if (id === 'rename') onStartRename()
        else if (id === 'archive') onArchive()
      }}
      align="end"
      dense
      portal
      anchor={(
        <button
          type="button"
          className={css.tinyIconBtn}
          aria-label={t('sidebarMenuMoreAria')}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={(event) => {
            event.stopPropagation()
            setOpen((prev) => !prev)
          }}
        >
          <IconEllipsisOutlineRegular size={14} />
        </button>
      )}
    />
  )
}

export interface SidebarRenameModalProps {
  readonly open: boolean
  readonly value: string
  readonly busy: boolean
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly onChange: (next: string) => void
  readonly onClose: () => void
  readonly onConfirm: () => void
}

/** 重命名弹窗：100% 复用 DSH 原生 Modal 与 Button。 */
export function SidebarRenameModal({
  open,
  value,
  busy,
  t,
  onChange,
  onClose,
  onConfirm,
}: SidebarRenameModalProps): ReactNode {
  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose() }}
      title={t('sidebarRenameTitle')}
      closeLabel={t('cancel')}
      footer={(
        <div className={css.renameActions}>
          <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button variant="primary" size="sm" disabled={busy || value.trim() === ''} onClick={onConfirm}>
            {t('sidebarRenameConfirm')}
          </Button>
        </div>
      )}
    >
      <div className={css.renameBody}>
        <input
          type="text"
          className={css.renameInput}
          data-modal-autofocus
          value={value}
          onChange={(event) => { onChange(event.target.value) }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onConfirm()
          }}
        />
      </div>
    </Modal>
  )
}

export interface SidebarWorkspaceBarProps {
  readonly workspaces: readonly { readonly path: string; readonly title: string }[]
  readonly selectedPath: string | null
  readonly searchToggle: ReactNode
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly onSelect: (path: string | null) => void
  readonly onAdd: () => void
}

/** 多工作区轻量切换条（单工作区时不渲染）。 */
export function SidebarWorkspaceBar({
  workspaces,
  selectedPath,
  searchToggle,
  t,
  onSelect,
  onAdd,
}: SidebarWorkspaceBarProps): ReactNode {
  const [open, setOpen] = useState(false)
  const label = selectedPath === null
    ? t('sidebarWorkspaceAll')
    : (workspaces.find((ws) => ws.path === selectedPath)?.title ?? selectedPath)
  return (
    <div className={css.wsBar}>
      <Menu
        open={open}
        onClose={() => { setOpen(false) }}
        items={[
          { id: '__all__', label: t('sidebarWorkspaceAll'), icon: <IconFolderCloseRegular size={14} /> },
          ...workspaces.map((ws) => ({ id: ws.path, label: ws.title, icon: <IconFolderCloseRegular size={14} /> })),
          { type: 'separator', id: 'sep-ws' },
          { id: '__add__', label: t('sidebarWorkspaceAdd'), icon: <IconSparkleRegular size={14} /> },
        ]}
        selectedIds={[selectedPath ?? '__all__']}
        onSelect={(id) => {
          setOpen(false)
          if (id === '__all__') onSelect(null)
          else if (id === '__add__') onAdd()
          else onSelect(id)
        }}
        align="start"
        dense
        portal
        anchor={(
          <button type="button" className={css.wsPickerBtn} onClick={() => { setOpen((prev) => !prev) }}>
            <IconFolderCloseRegular size={13} />
            <span className={css.wsName}>{label}</span>
            <IconChevronDownOutlineRegular size={12} />
          </button>
        )}
      />
      {searchToggle}
    </div>
  )
}

/** 折叠态 56px rail 搜索入口。 */
export function SidebarRailSearch({
  label,
  onClick,
}: {
  readonly label: string
  readonly onClick: () => void
}): ReactNode {
  return (
    <div className={css.railRoot} data-testid="research-sidebar-rail">
      <Tooltip label={label} side="right" delayMs={500}>
        <button type="button" className={css.railIconBtn} aria-label={label} onClick={onClick}>
          <IconSearchOutlineRegular size={18} />
        </button>
      </Tooltip>
    </div>
  )
}

/** 侧栏内联搜索框。 */
export function SidebarSearchBox({
  inputRef,
  value,
  placeholder,
  clearLabel,
  onChange,
  onClear,
  onClose,
}: {
  readonly inputRef: RefObject<HTMLInputElement>
  readonly value: string
  readonly placeholder: string
  readonly clearLabel: string
  readonly onChange: (next: string) => void
  readonly onClear: () => void
  readonly onClose?: (() => void) | undefined
}): ReactNode {
  return (
    <div className={css.searchBox}>
      <span className={css.searchIcon} aria-hidden="true"><IconSearchOutlineRegular size={13} /></span>
      <input
        ref={inputRef}
        type="text"
        className={css.searchInput}
        data-testid="research-sidebar-search-input"
        placeholder={placeholder}
        value={value}
        onChange={(event) => { onChange(event.target.value) }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onClear()
            onClose?.()
          }
        }}
      />
      {value !== '' && (
        <button type="button" className={css.searchClear} aria-label={clearLabel} onClick={onClear}>
          <IconCloseFillRegular size={12} />
        </button>
      )}
    </div>
  )
}
