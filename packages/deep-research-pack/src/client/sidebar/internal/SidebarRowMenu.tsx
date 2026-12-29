/**
 * SidebarRowMenu.tsx —— 左侧栏参谋台行级原生操作菜单与弹窗（100% 复用 DSH `Menu` / `Modal` / `Button`）。
 */
import { useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  Button,
  IconArchiveOutlineRegular,
  IconBrowseOutlineRegular,
  IconChevronDownOutlineRegular,
  IconCloseFillRegular,
  IconCopyOutlineRegular,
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
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { distinguishingWorkspaceLabels } from '../../../lib/workspace/sidebar-partition.ts'
import css from '../ResearchSidebarBrowser.module.css'

export interface SidebarRowMenuProps {
  readonly pinned: boolean
  readonly section: 'active' | 'delivered' | 'other'
  readonly open?: boolean | undefined
  readonly anchorPoint?: { readonly x: number; readonly y: number } | undefined
  readonly onOpenChange?: ((open: boolean) => void) | undefined
  readonly promoteDisabled?: boolean | undefined
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly onOpenChat: () => void
  readonly onOpenFinal?: (() => void) | undefined
  readonly onPromote?: (() => void) | undefined
  readonly onTogglePin: () => void
  readonly onStartRename: () => void
  readonly onCopySessionId?: (() => void) | undefined
  readonly onArchive: () => void
}

/** 单行「…」/右键操作菜单：直接驱动原生置顶、重命名、复制会话 ID、归档、阅读简报或零弹窗深挖。 */
export function SidebarRowMenu({
  pinned,
  section,
  open: controlledOpen,
  anchorPoint,
  onOpenChange,
  promoteDisabled = false,
  t,
  onOpenChat,
  onOpenFinal,
  onPromote,
  onTogglePin,
  onStartRename,
  onCopySessionId,
  onArchive,
}: SidebarRowMenuProps): ReactNode {
  const [localOpen, setLocalOpen] = useState(false)
  const open = controlledOpen ?? localOpen
  const setOpen = (next: boolean): void => {
    if (onOpenChange !== undefined) onOpenChange(next)
    else setLocalOpen(next)
  }
  const items: MenuEntry[] = []
  if (section === 'delivered' && onOpenFinal !== undefined) {
    items.push({ id: 'open-final', label: t('sidebarMenuOpenBrief'), icon: <IconBrowseOutlineRegular size={14} /> })
    items.push({ id: 'open-chat', label: t('sidebarMenuViewChat'), icon: <IconNewChatOutlineRegular size={14} /> })
    items.push({ type: 'separator', id: 'sep-1' })
  } else if (section === 'other' && onPromote !== undefined) {
    items.push({
      id: 'promote',
      label: t('sidebarMenuStartResearch'),
      icon: <IconSparkleRegular size={14} />,
      disabled: promoteDisabled,
    })
    items.push({ type: 'separator', id: 'sep-1' })
  }
  items.push({
    id: 'pin',
    label: pinned ? t('sidebarMenuUnpin') : t('sidebarMenuPin'),
    icon: pinned ? <IconPinFillRegular size={14} /> : <IconPinOutlineRegular size={14} />,
  })
  items.push({ id: 'rename', label: t('sidebarMenuRename'), icon: <IconEditOutlineRegular size={14} /> })
  if (onCopySessionId !== undefined) {
    items.push({ id: 'copy-id', label: t('sidebarMenuCopyId'), icon: <IconCopyOutlineRegular size={14} /> })
  }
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
        else if (id === 'copy-id') onCopySessionId?.()
        else if (id === 'archive') onArchive()
      }}
      align="end"
      dense
      portal
      autoFocus
      contextual={anchorPoint !== undefined}
      anchorPoint={anchorPoint}
      anchor={(
        <button
          type="button"
          className={css.tinyIconBtn}
          aria-label={t('sidebarMenuMoreAria')}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={(event) => {
            event.stopPropagation()
            setOpen(!open)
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
  readonly error?: string | null | undefined
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly onChange: (next: string) => void
  readonly onClose: () => void
  readonly onConfirm: () => void
}

interface SidebarModalActionsProps {
  readonly busy: boolean
  readonly cancelLabel: string
  readonly confirmLabel: string
  readonly confirmDisabled?: boolean
  readonly confirmTestId?: string
  readonly onClose: () => void
  readonly onConfirm: () => void
}

function SidebarModalActions({
  busy, cancelLabel, confirmLabel, confirmDisabled = false, confirmTestId, onClose, onConfirm,
}: SidebarModalActionsProps): ReactNode {
  return (
    <div className={css.renameActions}>
      <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>
        {cancelLabel}
      </Button>
      <Button
        variant="primary"
        size="sm"
        {...(confirmTestId !== undefined ? { 'data-testid': confirmTestId } : {})}
        disabled={busy || confirmDisabled}
        onClick={onConfirm}
      >
        {confirmLabel}
      </Button>
    </div>
  )
}

/** 重命名弹窗：100% 复用 DSH 原生 Modal 与 Button，含 CJK IME 防护与弹窗内报错。 */
export function SidebarRenameModal({
  open,
  value,
  busy,
  error = null,
  t,
  onChange,
  onClose,
  onConfirm,
}: SidebarRenameModalProps): ReactNode {
  const composingRef = useRef(false)
  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose() }}
      title={t('sidebarRenameTitle')}
      closeLabel={t('cancel')}
      footer={(
        <SidebarModalActions
          busy={busy}
          cancelLabel={t('cancel')}
          confirmLabel={t('sidebarRenameConfirm')}
          confirmDisabled={value.trim() === ''}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      )}
    >
      <div className={css.renameBody}>
        <input
          type="text"
          className={css.renameInput}
          aria-label={t('sidebarRenameInputAria')}
          data-modal-autofocus
          disabled={busy}
          value={value}
          onChange={(event) => { onChange(event.target.value) }}
          onCompositionStart={() => { composingRef.current = true }}
          onCompositionEnd={() => { composingRef.current = false }}
          onKeyDown={(event) => {
            const composing = composingRef.current
              || event.nativeEvent.isComposing
              || Reflect.get(event.nativeEvent, 'keyCode') === 229
            if (event.key === 'Enter' && !composing) {
              event.preventDefault()
              onConfirm()
            }
          }}
        />
        {error !== null && <div className={css.modalError} role="alert">{error}</div>}
      </div>
    </Modal>
  )
}

export interface SidebarArchiveConfirmModalProps {
  readonly open: boolean
  readonly title: string
  readonly busy: boolean
  readonly error: string | null
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly onClose: () => void
  readonly onConfirm: () => void
}

/** 在途会话「停止并归档」确认弹窗（BUG-515）。 */
export function SidebarArchiveConfirmModal({
  open,
  title,
  busy,
  error,
  t,
  onClose,
  onConfirm,
}: SidebarArchiveConfirmModalProps): ReactNode {
  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose() }}
      title={t('sidebarArchiveConfirmTitle')}
      description={t('sidebarArchiveConfirmDesc', { title })}
      closeLabel={t('cancel')}
      footer={(
        <SidebarModalActions
          busy={busy}
          cancelLabel={t('cancel')}
          confirmLabel={t('sidebarArchiveConfirmAction')}
          confirmTestId="research-sidebar-archive-confirm"
          onClose={onClose}
          onConfirm={onConfirm}
        />
      )}
    >
      <div className={css.renameBody}>
        {busy && <div className={css.modalStatus} role="status">{t('sidebarArchiveConfirmPending')}</div>}
        {error !== null && <div className={css.modalError} role="alert">{error}</div>}
      </div>
    </Modal>
  )
}

export interface SidebarSweepConfirmModalProps {
  readonly open: boolean
  readonly count: number
  readonly busy: boolean
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly onClose: () => void
  readonly onConfirm: () => void
}

/** 批量整理旧对话二次确认弹窗（BUG-520）。 */
export function SidebarSweepConfirmModal({
  open,
  count,
  busy,
  t,
  onClose,
  onConfirm,
}: SidebarSweepConfirmModalProps): ReactNode {
  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose() }}
      title={t('sidebarSweepConfirmTitle')}
      description={t('sidebarSweepConfirmDesc', { count: String(count) })}
      closeLabel={t('cancel')}
      footer={(
        <SidebarModalActions
          busy={busy}
          cancelLabel={t('cancel')}
          confirmLabel={t('sidebarSweepConfirmAction', { count: String(count) })}
          confirmDisabled={count <= 0}
          confirmTestId="research-sidebar-sweep-confirm"
          onClose={onClose}
          onConfirm={onConfirm}
        />
      )}
    >
      <div />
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

/** 多工作区轻量切换条（单工作区时不渲染；同名工作区展示最短区分路径后缀，BUG-704）。 */
export function SidebarWorkspaceBar({
  workspaces,
  selectedPath,
  searchToggle,
  t,
  onSelect,
  onAdd,
}: SidebarWorkspaceBarProps): ReactNode {
  const [open, setOpen] = useState(false)
  const displayLabels = distinguishingWorkspaceLabels(workspaces)
  const selectedWs = selectedPath === null ? undefined : workspaces.find(ws => ws.path === selectedPath)
  const label = selectedWs === undefined
    ? t('sidebarWorkspaceAll')
    : (displayLabels.get(selectedWs.path) ?? selectedWs.title)
  return (
    <div className={css.wsBar}>
      <Menu
        className={css.wsPickerRoot}
        open={open}
        onClose={() => { setOpen(false) }}
        items={[
          { id: '__all__', label: t('sidebarWorkspaceAll'), icon: <IconFolderCloseRegular size={14} /> },
          ...workspaces.map(ws => ({
            id: ws.path,
            label: displayLabels.get(ws.path) ?? ws.title,
            icon: <IconFolderCloseRegular size={14} />,
          })),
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
          <button
            type="button"
            className={css.wsPickerBtn}
            data-testid="research-sidebar-ws-picker"
            title={selectedWs?.path ?? label}
            onClick={() => { setOpen(prev => !prev) }}
          >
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
  readonly inputRef: RefObject<HTMLInputElement | null>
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
        aria-label={placeholder}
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
        <button
          type="button"
          className={css.searchClear}
          aria-label={clearLabel}
          onClick={() => {
            onClear()
            inputRef.current?.focus()
          }}
        >
          <IconCloseFillRegular size={12} />
        </button>
      )}
    </div>
  )
}
