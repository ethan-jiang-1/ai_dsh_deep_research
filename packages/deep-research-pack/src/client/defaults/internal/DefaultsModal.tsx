/**
 * client/defaults/DefaultsModal — `shell.overlay` 轻量开题默认弹窗（V7 换面不换页）。
 *
 * 与「方法与档案 › 开题默认」共用同一份 `DefaultsPanel` 与 `DefaultsStore`，严格绑定触发会话的
 * `sessionId` 所属工作区；经 `onOpenMethodLibrary(sessionId)` 跳去方法库前按 D7 同步对齐工作区。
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

export interface DefaultsModalInjected {
  readonly modalStore: DefaultsModalStore
  readonly defaultsStore: DefaultsStore
  readonly sessions?: HostObservable<ResearchSessionsSnapshotLike>
  readonly onOpenMethodLibrary: (sessionId: SessionId) => void
}

export type DefaultsModalProps =
  PropsRuntime<'shell.overlay'>
  & PropsLocale<'deepResearchPack'>
  & DefaultsModalInjected

/** 协议未锁期原生覆盖层开题默认编辑器；协议锁定后自动关闭，避免对运行中会话误写入。 */
export function DefaultsModal(props: DefaultsModalProps): ReactNode {
  const { modalStore, defaultsStore, sessions, onOpenMethodLibrary, t } = props
  const state = useDefaultsModal(modalStore)
  const activeSessionId = state.sessionId
  const editable = useSessionDefaultsEditable(sessions, activeSessionId)
  useEffect(() => {
    if (state.open && !editable) modalStore.close()
  }, [state.open, editable, modalStore])
  if (!state.open || activeSessionId === null || !editable) return null
  return (
    <Modal
      open
      onClose={() => { modalStore.close() }}
      title={t('defaultsTitle')}
      description={t('defaultsSubtitle')}
      closeLabel={t('close')}
      footer={(
        <Button variant="outline" size="sm" data-testid="defaults-modal-close" onClick={() => { modalStore.close() }}>
          {t('close')}
        </Button>
      )}
    >
      <div data-testid="defaults-modal">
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
      </div>
    </Modal>
  )
}
