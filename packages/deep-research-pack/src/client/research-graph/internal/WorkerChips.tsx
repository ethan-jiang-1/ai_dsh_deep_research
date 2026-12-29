// WorkerChips.tsx — 一个队员的 worker chips（`subagentCatalog` 投影 → 二层 worker 的 label/mode/忙闲）。
//
// 每个成员实例化一次，hooks 数量恒定（不在父级循环里调 hook）——原注释即这条理由。
// 从 ResearchGraphTab.tsx 原样切出（2026-10-27 卫生轮 维度2）。
import type { ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { UseSessions } from '@deepseek-ai/dsh-client-ui-session/client'
import type { UseSessionStatus } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { workerChipsOf, type WorkerChip } from '../../../lib/plan/plan-graph.ts'
import styles from '../graph.module.css'

/** worker chips 子组件的 props（hooks 从父级透传；每个成员实例化一次，hooks 数量恒定）。 */
interface WorkerChipsProps {
  readonly memberId: SessionId
  readonly useSessions: UseSessions
  readonly useSessionStatus: UseSessionStatus
  readonly t: TranslateNS<'deepResearchPack'>
}

/**
 * 一个队员的 worker chips（`subagentCatalog` 投影 → 二层 worker 的 label/mode/忙闲）。
 * 独立子组件：每个成员实例化一次，hooks 数量恒定（不随 roster 变化在父级循环调 hook）。
 */
export function WorkerChips({ memberId, useSessions, useSessionStatus, t }: WorkerChipsProps): ReactNode {
  const catalog = useSessions(state => state.projectionsBySession[memberId]?.values.subagentCatalog)
  const statuses = useSessionStatus(state => state)
  const chips: readonly WorkerChip[] = workerChipsOf(
    { [memberId]: catalog },
    sessionId => statuses.get(sessionId as SessionId)?.running,
  )
  if (chips.length === 0) return null
  const shown = chips.slice(0, 3)
  const suffix = chips.length > shown.length ? ` +${String(chips.length - shown.length)}` : ''
  const summary = `${shown.map(chip => `${chip.label}${chip.status === 'running' ? '●' : chip.status === 'inactive' ? '○' : '·'}`).join(' · ')}${suffix}`
  return (
    <span className={styles.workerChips}>
      {t('graphWorkerChips', { summary })}
    </span>
  )
}
