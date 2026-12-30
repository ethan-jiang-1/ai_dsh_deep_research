/**
 * ResearchInputPlaceholder.tsx —— DSH 0.3.0 公开槽位 `conversation.input.placeholder` 的研究语境占位语。
 *
 * 零 DOM / CSS hack：空白会话提示起题与指令，已有消息会话提示追问、补充信源与引用。
 */
import type { ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'

export type ResearchInputPlaceholderProps =
  PropsRuntime<'conversation.input.placeholder'>
  & PropsLocale<'deepResearchPack'>

/** 返回面向研究语境的输入框占位引导文本。 */
export function ResearchInputPlaceholder(props: ResearchInputPlaceholderProps): ReactNode {
  const isBlank = props.useSessions(state => state.byId[props.sessionId]?.blank !== false)
  return isBlank ? props.t('composerPlaceholderBlank') : props.t('composerPlaceholderActive')
}
