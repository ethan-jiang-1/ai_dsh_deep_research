/**
 * StatusActivitySection.tsx —— 「研究状态」折叠态动态流与队员动态折叠区（从 ResearchStatusTab 拆出）。
 */
import { useEffect, useState, type ReactNode } from 'react'
import {
  DisclosureRow,
  IconBrowseOutlineRegular,
  IconGlobeOutlineRegular,
  IconInfoOutlineRegular,
  IconRightUpOutlineRegular,
  IconSearchOutlineRegular,
  IconUsersOutlineRegular,
  IconWarningOutlineRegular,
  StateDot,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ActivityRow } from '../../../lib/events/activity-fold.ts'
import type { MemberActivitySummary } from '../../../lib/events/member-activity.ts'
import { canOpenMemberSession, type DerivedTeamMember } from '../../../lib/events/team-members.ts'
import css from '../status.module.css'

function renderActivityGlyph(rawIcon: string): ReactNode {
  if (rawIcon.includes('🔍')) return <IconSearchOutlineRegular size={13} />
  if (rawIcon.includes('🌐')) return <IconGlobeOutlineRegular size={13} />
  if (rawIcon.includes('👥')) return <IconUsersOutlineRegular size={13} />
  if (rawIcon.includes('⚠')) return <IconWarningOutlineRegular size={13} />
  if (rawIcon.includes('📦') || rawIcon.includes('📄')) return <IconBrowseOutlineRegular size={13} />
  return <IconInfoOutlineRegular size={13} />
}

export interface StatusActivitySectionProps {
  readonly observedSessionId: SessionId | undefined
  readonly rows: readonly ActivityRow[]
  readonly activityDotState: 'done' | 'warning' | 'ongoing' | 'idle'
  readonly activityRunning: boolean
  readonly members: readonly DerivedTeamMember[]
  readonly memberSummaries: Readonly<Record<string, MemberActivitySummary>>
  readonly openMember?: ((leadSessionId: SessionId, memberId: SessionId) => void) | undefined
  /** 未绑定/立项前：空态写「尚未开始」，不写「研究中」（BUG-751）。 */
  readonly idle?: boolean
  /** 首帧读盘未落定：不写「研究中」也不写「尚未开始」（两者都替用户猜了还没读到的事实）。 */
  readonly loading?: boolean
  readonly t: TranslateNS<'deepResearchPack'>
}

export function StatusActivitySection(props: StatusActivitySectionProps): ReactNode {
  const {
    observedSessionId, rows, activityDotState, activityRunning, members, memberSummaries,
    openMember, idle = false, loading = false, t,
  } = props
  const [activityOpen, setActivityOpen] = useState(false)
  const [openMembers, setOpenMembers] = useState<Readonly<Record<string, boolean>>>({})
  useEffect(() => {
    setActivityOpen(false)
    setOpenMembers({})
  }, [observedSessionId])

  return (
    <>
      <div className={css.activityList}>
        {rows.length === 0 && observedSessionId !== undefined && !loading && <span className={css.activityEmpty}>{t(idle ? 'statusNoActivityIdle' : 'statusNoActivity')}</span>}
        {rows.length > 0 && (
          <DisclosureRow
            icon={<StateDot state={activityDotState} />}
            title={t('statusActivityStream', { count: String(rows.length) })}
            open={activityOpen}
            expandable
            running={activityRunning}
            expandOnRowClick
            onToggle={() => { setActivityOpen(current => !current) }}
          >
            <div className={css.activityRows}>
              {rows.map((r, i) => (
                <div key={i} className={css.activityRow} data-activity-row="" data-activity-icon={r.icon}>
                  <span className={css.activityGlyph} aria-hidden="true">{renderActivityGlyph(r.icon)}</span>
                  <span className={css.activityText}>{r.text}</span>
                </div>
              ))}
            </div>
          </DisclosureRow>
        )}
      </div>

      {members.length > 0 && (() => {
        const shouldCollapseInactive = members.length > 6
        const isMemberActiveOrUsed = (m: DerivedTeamMember): boolean => {
          if (m.running) return true
          const s = memberSummaries[m.id]
          return (s?.searchCount ?? 0) + (s?.fetchCount ?? 0) + (s?.errorCount ?? 0) + (s?.rows.length ?? 0) > 0
        }
        const primaryMembers = shouldCollapseInactive ? members.filter(isMemberActiveOrUsed) : members
        const inactiveMembers = shouldCollapseInactive ? members.filter(m => !isMemberActiveOrUsed(m)) : []
        const renderMemberRow = (m: DerivedTeamMember): ReactNode => {
          const summary = memberSummaries[m.id]
          const isOpen = openMembers[m.id] === true
          const running = m.running
          const dotState = m.running ? 'ongoing' : 'idle'
          return (
            <div key={m.id} className={css.memberItem}>
              <DisclosureRow
                icon={<StateDot state={dotState} />}
                title={m.name}
                collapsedContent={(
                  <span className={css.memberCounters}>
                    <span className={css.memberCounterGroup}>
                      <span className={css.memberCounter}><IconSearchOutlineRegular size={11} />{summary?.searchCount ?? 0}</span>
                      <span className={css.memberCounter}><IconGlobeOutlineRegular size={11} />{summary?.fetchCount ?? 0}</span>
                      {(summary?.errorCount ?? 0) > 0 && (
                        <span className={`${css.memberCounter} ${css.memberCounterWarn}`}>
                          <IconWarningOutlineRegular size={11} />{summary?.errorCount ?? 0}
                        </span>
                      )}
                    </span>
                  </span>
                )}
                headerAccessory={observedSessionId !== undefined && openMember !== undefined && canOpenMemberSession(m) ? (
                  <button
                    type="button"
                    className={css.memberJumpBtn}
                    data-testid="status-open-member"
                    title={t('statusOpenMemberSession', { name: m.name })}
                    aria-label={t('statusOpenMemberSession', { name: m.name })}
                    onClick={() => { openMember(observedSessionId, m.id as SessionId) }}
                  >
                    <IconRightUpOutlineRegular size={12} />
                  </button>
                ) : undefined}
                keepContentWhenOpen
                open={isOpen}
                expandable
                running={running}
                expandOnRowClick
                onToggle={() => { setOpenMembers(prev => ({ ...prev, [m.id]: !isOpen })) }}
              >
                <div className={css.memberRows}>
                  {(summary?.rows ?? []).map((r, i) => (
                    <div key={i} className={css.activityRow}>
                      <span className={css.activityGlyph} aria-hidden="true">{renderActivityGlyph(r.icon)}</span>
                      <span className={css.activityText}>{r.text}</span>
                    </div>
                  ))}
                  {(summary?.rows ?? []).length === 0 && <span className={css.activityEmpty}>{t('statusNoMemberActivity')}</span>}
                </div>
              </DisclosureRow>
            </div>
          )
        }
        return (
          <div className={css.membersSection}>
            <div className={css.membersTitle}>{t('statusMembersTitle')}</div>
            {primaryMembers.map(renderMemberRow)}
            {inactiveMembers.length > 0 && (
              <details className={css.membersInactiveDetails} data-testid="status-members-inactive">
                <summary className={css.membersInactiveSummary}>
                  {t('statusMembersInactiveToggle', { count: String(inactiveMembers.length) })}
                </summary>
                <div className={css.membersInactiveList}>
                  {inactiveMembers.map(renderMemberRow)}
                </div>
              </details>
            )}
          </div>
        )
      })()}
    </>
  )
}
