/**
 * DirectoryBrowseDialog.tsx —— `browse` 能力下的包内目录浏览弹窗（BUG-644，`shell.overlay` 列表槽）。
 *
 * 只在 `pickDirectory()` 以「能力不可用」失败后由 `chooseWorkspace` 打开；列表与新建目录
 * 全走宿主 `listDirectory` / `createDirectory` 公开原语，不猜路径、不拼分隔符。
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Button, IconFolderCloseRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { DirectoryBrowseFace, DirectoryBrowseStore, DirectoryListingLike } from './directory-browse.ts'
import css from './DirectoryBrowseDialog.module.css'

export interface DirectoryBrowseInjected {
  readonly store: DirectoryBrowseStore
  readonly face: DirectoryBrowseFace
}

export type DirectoryBrowseDialogProps =
  PropsRuntime<'shell.overlay'>
  & PropsLocale<'deepResearchPack'>
  & DirectoryBrowseInjected

/** 目录浏览弹窗：面包屑上溯 + 子目录列表 + 「选择此目录」。 */
export function DirectoryBrowseDialog(props: DirectoryBrowseDialogProps): ReactNode {
  const { store, face, t } = props
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const [listing, setListing] = useState<DirectoryListingLike | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)
  const seqRef = useRef(state.seq)

  const load = useCallback((path?: string): void => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setError(null)
    void face.listDirectory(path, controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return
        setListing(next)
        setBusy(false)
      },
      (cause: unknown) => {
        if (controller.signal.aborted) return
        setError(cause instanceof Error ? cause.message : String(cause))
        setBusy(false)
      },
    )
  }, [face])

  // 每次打开都从宿主 home 重新开始（上一次的浏览位置不跨请求复用）。
  useEffect(() => {
    if (!state.open || state.seq === seqRef.current) return
    seqRef.current = state.seq
    setListing(null)
    setError(null)
    setShowHidden(false)
    load(undefined)
  }, [state.open, state.seq, load])

  useEffect(() => () => { controllerRef.current?.abort() }, [])

  const entries = useMemo(
    () => (listing === null ? [] : listing.entries.filter((entry) => showHidden || !entry.hidden)),
    [listing, showHidden],
  )

  if (!state.open) return null

  return (
    <Modal
      open
      onClose={store.cancel}
      title={t('directoryBrowseTitle')}
      description={t('directoryBrowseDesc')}
      closeLabel={t('cancel')}
      footer={(
        <div className={css.actions}>
          <Button variant="outline" size="sm" onClick={store.cancel}>{t('cancel')}</Button>
          <Button
            variant="primary"
            size="sm"
            data-testid="directory-browse-pick"
            disabled={listing === null || busy}
            onClick={() => { if (listing !== null) store.pick(listing.path) }}
          >
            {t('directoryBrowsePick')}
          </Button>
        </div>
      )}
    >
      <div className={css.root} data-testid="directory-browse-dialog">
        <div className={css.pathRow}>
          <span className={css.path} title={listing?.path ?? ''}>{listing?.path ?? t('directoryBrowseLoading')}</span>
          <label className={css.hiddenToggle}>
            <input
              type="checkbox"
              checked={showHidden}
              onChange={(event) => { setShowHidden(event.currentTarget.checked) }}
            />
            <span>{t('directoryBrowseShowHidden')}</span>
          </label>
        </div>
        {error !== null && <div className={css.error} role="alert">{error}</div>}
        <ul className={css.list} role="listbox" aria-label={t('directoryBrowseTitle')}>
          {listing !== null && listing.home !== listing.path && (
            <li>
              <button type="button" className={css.row} onClick={() => { load(listing.home) }}>
                <IconFolderCloseRegular size={14} />
                <span className={css.rowName}>{t('directoryBrowseHome')}</span>
              </button>
            </li>
          )}
          {entries.map((entry) => (
            <li key={entry.path}>
              <button type="button" className={css.row} onClick={() => { load(entry.path) }}>
                <IconFolderCloseRegular size={14} />
                <span className={css.rowName}>{entry.name}</span>
              </button>
            </li>
          ))}
          {busy && <li className={css.muted}>{t('directoryBrowseLoading')}</li>}
          {!busy && listing !== null && entries.length === 0 && <li className={css.muted}>{t('directoryBrowseEmpty')}</li>}
          {!busy && listing?.truncated === true && <li className={css.muted}>{t('directoryBrowseTruncated')}</li>}
        </ul>
      </div>
    </Modal>
  )
}
