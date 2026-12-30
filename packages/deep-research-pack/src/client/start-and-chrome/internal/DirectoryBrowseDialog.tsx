/**
 * DirectoryBrowseDialog.tsx —— `browse` 能力下的包内目录浏览弹窗（BUG-644，`shell.overlay` 列表槽）。
 *
 * 只在 `pickDirectory()` 以「能力不可用」失败后由 `chooseWorkspace` 打开；列表与新建目录
 * 全走宿主 `listDirectory` / `createDirectory` 公开原语，不猜路径、不拼分隔符。
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Button, IconFolderCloseRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DirectoryBrowseFace, DirectoryBrowseStore, DirectoryListingLike } from '../../contract/directory-browse.ts'
import css from '../DirectoryBrowseDialog.module.css'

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
  const subscribeStore = useCallback((listener: () => void) => store.subscribe(listener), [store])
  const snapshotStore = useCallback(() => store.getSnapshot(), [store])
  const state = useSyncExternalStore(subscribeStore, snapshotStore, snapshotStore)
  const [listing, setListing] = useState<DirectoryListingLike | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)
  const seqRef = useRef(-1)
  const lastPathRef = useRef<string | undefined>(undefined)

  const load = useCallback((path?: string): void => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    lastPathRef.current = path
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
    lastPathRef.current = undefined
    setListing(null)
    setError(null)
    setShowHidden(false)
    load(undefined)
  }, [state.open, state.seq, load])

  useEffect(() => () => { controllerRef.current?.abort() }, [])

  useEffect(() => {
    if (!state.open || typeof window === 'undefined') return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      store.cancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [state.open, store])

  const friendlyError = error !== null && /needs the browse capability|directory-picker\/unavailable/.test(error)
    ? t('directoryBrowseNativeOnly')
    : error

  const entries = useMemo(
    () => (listing === null ? [] : listing.entries.filter(entry => showHidden || !entry.hidden)),
    [listing, showHidden],
  )
  const crumbs = listing?.crumbs ?? []
  const parentCrumb = crumbs.length >= 2 ? crumbs[crumbs.length - 2] : undefined
  const pathLabel = listing !== null
    ? listing.path
    : error !== null && !busy
      ? t('directoryBrowseUnavailable')
      : t('directoryBrowseLoading')

  if (!state.open) return null

  return (
    <Modal
      open
      onClose={() => { store.cancel() }}
      title={t('directoryBrowseTitle')}
      description={t('directoryBrowseDesc')}
      closeLabel={t('cancel')}
      footer={(
        <div className={css.actions}>
          <Button variant="outline" size="sm" onClick={() => { store.cancel() }}>{t('cancel')}</Button>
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
          {crumbs.length > 0 ? (
            <nav className={css.crumbs} aria-label={t('directoryBrowseCrumbsAria')}>
              {crumbs.map((crumb, idx) => {
                const isCurrent = idx === crumbs.length - 1
                const sep = idx > 0 && crumbs[idx - 1]?.name !== '/' ? '/' : null
                return (
                  <span key={crumb.path} className={css.crumbItem}>
                    {sep !== null && <span className={css.crumbSep} aria-hidden="true">{sep}</span>}
                    <button
                      type="button"
                      data-testid="directory-browse-crumb"
                      className={css.crumbBtn}
                      disabled={busy || isCurrent}
                      aria-current={isCurrent ? 'location' : undefined}
                      onClick={() => { load(crumb.path) }}
                    >
                      {crumb.name}
                    </button>
                  </span>
                )
              })}
            </nav>
          ) : (
            <span className={css.path} title={listing?.path ?? ''}>{pathLabel}</span>
          )}
          <label className={css.hiddenToggle}>
            <input
              type="checkbox"
              checked={showHidden}
              onChange={(event) => { setShowHidden(event.currentTarget.checked) }}
            />
            <span>{t('directoryBrowseShowHidden')}</span>
          </label>
        </div>
        {friendlyError !== null && (
          <div className={css.errorRow}>
            <div className={css.error} role="alert">{friendlyError}</div>
            <Button
              variant="outline"
              size="sm"
              className={css.retryBtn ?? ''}
              data-testid="directory-browse-retry"
              disabled={busy}
              onClick={() => { load(lastPathRef.current) }}
            >
              {t('retry')}
            </Button>
          </div>
        )}
        <ul className={css.list} aria-label={t('directoryBrowseTitle')} aria-busy={busy}>
          {busy && <li className={css.muted} role="status">{t('directoryBrowseLoading')}</li>}
          {listing !== null && listing.home !== listing.path && (
            <li>
              <button type="button" className={css.row} disabled={busy} onClick={() => { load(listing.home) }}>
                <IconFolderCloseRegular size={14} />
                <span className={css.rowName}>{t('directoryBrowseHome')}</span>
              </button>
            </li>
          )}
          {parentCrumb !== undefined && (
            <li>
              <button type="button" data-testid="directory-browse-parent" className={css.row} disabled={busy} onClick={() => { load(parentCrumb.path) }}>
                <IconFolderCloseRegular size={14} />
                <span className={css.rowName}>..</span>
              </button>
            </li>
          )}
          {entries.map(entry => (
            <li key={entry.path}>
              <button type="button" className={css.row} disabled={busy} onClick={() => { load(entry.path) }}>
                <IconFolderCloseRegular size={14} />
                <span className={css.rowName}>{entry.name}</span>
              </button>
            </li>
          ))}
          {!busy && listing !== null && entries.length === 0 && <li className={css.muted}>{t('directoryBrowseEmpty')}</li>}
          {!busy && listing?.truncated === true && <li className={css.muted}>{t('directoryBrowseTruncated')}</li>}
        </ul>
      </div>
    </Modal>
  )
}
