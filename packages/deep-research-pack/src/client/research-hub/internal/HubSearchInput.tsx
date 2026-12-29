import type { ReactNode } from 'react'
import { IconSearchOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from '../hub.module.css'

export interface HubSearchInputProps {
  readonly value: string
  readonly placeholder: string
  readonly onChange: (value: string) => void
}

/** 工作台页内共用搜索框，消除 RunsView / LensesView 重复输入栏。 */
export function HubSearchInput({ value, placeholder, onChange }: HubSearchInputProps): ReactNode {
  return (
    <div className={css.searchWrap}>
      <Input
        className={css.searchInput ?? ''}
        icon={<IconSearchOutlineRegular size={14} />}
        value={value}
        onChange={(event) => { onChange(event.target.value) }}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </div>
  )
}
