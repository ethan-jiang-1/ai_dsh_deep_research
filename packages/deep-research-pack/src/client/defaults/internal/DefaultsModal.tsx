/**
 * client/defaults/DefaultsModal — `shell.overlay` 轻量开题默认弹窗（全产品唯一开题默认编辑面）。
 *
 * 两种作用域：
 *   - `kickoff-capsule`（空白会话输入框胶囊触发）：会话协议锁定后自动关闭，避免误以为改动当前运行；
 *   - `workspace-global`（左栏红框「开题默认」/ 已锁会话 `/research-defaults` 触发）：任意阶段可打开，
 *     若当前会话已锁协议则显性提示「仅作用于本工作区后续新研究」；若工作区尚无会话则给出发起新研究引导。
 */
import { useEffect, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ResearchSessionsSnapshotLike } from '../../../lib/events/research-projection.ts'
import {
  useDefaultsModal,
  useSessionDefaultsEditable,
  type DefaultsModalStore,
  type DefaultsStore,
} from '../../contract/defaults-contract.ts'
import { DefaultsPanel } from './DefaultsPanel.tsx'
import css from '../defaults.module.css'

export interface DefaultsModalInjected {
  readonly modalStore: DefaultsModalStore
  readonly defaultsStore: DefaultsStore
  readonly sessions?: HostObservable<ResearchSessionsSnapshotLike>
  readonly onOpenMethodLibrary: (sessionId?: SessionId) => void
  readonly onStartResearch?: () => void
}

export type DefaultsModalProps =
  PropsRuntime<'shell.overlay'>
  & PropsLocale<'deepResearchPack'>
  & DefaultsModalInjected

/** 原生覆盖层开题默认编辑器。 */
export function DefaultsModal(props: DefaultsModalProps): ReactNode {
  const { modalStore, defaultsStore, sessions, onOpenMethodLibrary, onStartResearch, t } = props
  const state = useDefaultsModal(modalStore)
  const activeSessionId = state.sessionId
  const editable = useSessionDefaultsEditable(sessions, activeSessionId)
  const isGlobalScope = state.scope === 'workspace-global'

  useEffect(() => {
    if (state.open && !isGlobalScope && (activeSessionId === null || !editable)) modalStore.close()
  }, [state.open, isGlobalScope, activeSessionId, editable, modalStore])

  if (!state.open) return null
  if (!isGlobalScope && (activeSessionId === null || !editable)) return null

  return (
    <Modal
      open
      onClose={() => { modalStore.close() }}
      title={t('defaultsTitle')}
      description={t('defaultsSubtitle')}
      closeLabel={t('close')}
      className={css.modalDialog ?? ''}
      contentClassName={css.modalContent ?? ''}
      footer={(
        <Button variant="outline" size="sm" data-testid="defaults-modal-close" onClick={() => { modalStore.close() }}>
          {t('close')}
        </Button>
      )}
    >
      <div data-testid="defaults-modal" data-defaults-modal-scope={state.scope}>
        {activeSessionId === null ? (
          <div className={css.modalEmpty} data-testid="defaults-modal-no-session">
            <div>{t('defaultsModalNoSession')}</div>
            {onStartResearch !== undefined && (
              <Button
                variant="primary"
                size="sm"
                data-testid="defaults-modal-start-research"
                onClick={() => {
                  modalStore.close()
                  onStartResearch()
                }}
              >
                {t('hubNewResearch')}
              </Button>
            )}
          </div>
        ) : (
          <>
            {isGlobalScope && !editable && (
              <div role="status" data-testid="defaults-modal-locked-notice" className={css.bannerWarn}>
                {t('defaultsModalLockedScopeNotice')}
              </div>
            )}
            <DefaultsPanel
              sessionId={activeSessionId}
              store={defaultsStore}
              layout="vertical"
              hideHeader
              t={t}
              onOpenMethodLibrary={() => {
                modalStore.close()
                onOpenMethodLibrary(activeSessionId)
              }}
            />
          </>
        )}
      </div>
    </Modal>
  )
}
