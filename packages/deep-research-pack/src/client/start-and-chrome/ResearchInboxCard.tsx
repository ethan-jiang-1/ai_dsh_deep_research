/**
 * ResearchInboxCard.tsx —— V6.0 S2 首屏收件台：「你不在的这几天」。
 *
 * 回来先看该看的：等你决定（HITL 挂起）/ 新报告（未读交付，带 brief 一句话结论）/
 * 还在跑（进行中或重开）。三组全空 → 不渲染（首屏回到起题卡，零空盒）。
 * 点击行为：等决定 → 进会话；新报告 → 并排打开终稿（V6.0 S1 语义）并落已读；
 * 还在跑 → 切会话并直达推理脉络（S3）。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ResearchSessionsSnapshotLike } from '../../lib/events/research-projection.ts'
import { FINAL_BRIEF_NAME, parseBriefDocument } from '../../lib/run/brief-schema.ts'
import { openRun, type RunSource } from '../../lib/run/run-context.ts'
import { readArtifact } from '../../lib/run/artifact-read.ts'
import {
  loadInboxSeenMarks, markInboxSeen, partitionInbox, persistInboxSeenMarks,
  type InboxSeenMarks,
} from './inbox-model.ts'
import css from './ResearchInboxCard.module.css'
import { reportClientSoftError } from '../contract/dsh-seam.ts'

export interface ResearchInboxCardInjected {
  readonly runSource?: (sessionId: SessionId) => RunSource
  readonly openSession?: (sessionId: SessionId) => void
  readonly openSessionFinal?: (sessionId: SessionId, path: string) => void
  /** 测试注入；缺省 = window.localStorage。 */
  readonly storage?: Storage
}

export type ResearchInboxCardProps = PropsRuntime<'conversation.input.dock'>
  & PropsLocale<'deepResearchPack'>
  & ResearchInboxCardInjected

interface InboxRowProps {
  readonly kind: 'wait' | 'fresh' | 'running'
  readonly title: string
  readonly headline: string | null
  readonly badge: string
  readonly actionLabel: string | null
  readonly onClick: () => void
}

function InboxRow({ kind, title, headline, badge, actionLabel, onClick }: InboxRowProps): ReactNode {
  return (
    <div
      className={css.card}
      data-inbox-kind={kind}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
    >
      <span className={css.badge}>{badge}</span>
      <b className={css.rowTitle}>{title}</b>
      {headline !== null && <p className={css.headline}>{headline}</p>}
      {actionLabel !== null && <span className={css.action}>{actionLabel}</span>}
    </div>
  )
}

export function ResearchInboxCard(props: ResearchInboxCardProps): ReactNode {
  const { t, sessionId, useSessions: useSessionsProp, runSource, openSession, openSessionFinal, storage } = props
  const [marks, setMarks] = useState<InboxSeenMarks>(() => loadInboxSeenMarks(
    storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined),
  ))
  const [headlines, setHeadlines] = useState<Readonly<Record<string, string>>>({})
  const useSessionsHook = useSessionsProp ?? ((state: ResearchSessionsSnapshotLike) => state)
  const sessions = useSessionsHook((state: ResearchSessionsSnapshotLike) => state)

  const partition = useMemo(() => partitionInbox(sessions, marks), [sessions, marks])
  const { wait, fresh, running } = partition

  const freshKey = fresh.map(i => `${String(i.sessionId)}:${i.deliveredPath ?? ''}`).join('|')
  useEffect(() => {
    if (runSource === undefined || fresh.length === 0) return
    const controller = new AbortController()
    void (async () => {
      for (const item of fresh) {
        if (controller.signal.aborted || item.slug === null) continue
        try {
          const opened = await openRun(runSource(item.sessionId), item.slug, { signal: controller.signal })
          if (!opened.ok || controller.signal.aborted) continue
          if (!opened.value.names.has('final')) continue
          const finalDir = await opened.value.list('final', { signal: controller.signal })
          if (!finalDir.ok || controller.signal.aborted) continue
          const briefNames = finalDir.value
            .filter(e => e.type === 'file' && e.name.startsWith('brief') && e.name.endsWith('.json'))
            .map(e => e.name)
            .sort((a, b) => b.length - a.length)
          const briefName = briefNames[0] ?? FINAL_BRIEF_NAME
          // 与终稿页签同一条读取合同：brief 用 parseBriefDocument 作 decoder（invalid 不冒充结论）
          const art = await readArtifact(opened.value, `final/${briefName}`, {
            signal: controller.signal,
            decoder: (_raw, rawText) => parseBriefDocument(rawText),
          })
          if (art.state !== 'ok' || art.value === null || controller.signal.aborted) continue
          const headline: string = art.value.thesis.headline
          setHeadlines(prev => ({ ...prev, [String(item.sessionId)]: headline }))
        } catch (error) {
          if (!controller.signal.aborted) reportClientSoftError('research-inbox.headline', error)
        }
      }
    })()
    return () => { controller.abort() }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- freshKey 是条目集合的内容指纹（路径集合变化即变化）；fresh 数组每轮重建，入 deps 会每轮重拉
  }, [runSource, freshKey])

  if (wait.length === 0 && fresh.length === 0 && running.length === 0) return null
  // 收件台只住起题首屏：真会话（非空白）上不盖聊天——dock 槽对每个会话渲染，须自行让位。
  const dockRow = sessions.byId[String(sessionId ?? '')] as
    | { readonly blank?: boolean }
    | undefined
  if (dockRow !== undefined && dockRow.blank === false) return null

  const titleOf = (item: { title: string | null; slug: string | null }): string =>
    item.title ?? (item.slug !== null ? `drt_${item.slug}` : t('inboxUntitled'))

  const onFreshClick = (item: (typeof fresh)[number]): void => {
    if (item.deliveredPath === null) return
    const next = markInboxSeen(marks, item.sessionId, item.deliveredPath)
    setMarks(next)
    persistInboxSeenMarks(storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined), next)
    openSessionFinal?.(item.sessionId, item.deliveredPath)
  }

  // V6.0 S2 收敛（用户评审 2026-12-10）：左栏已完整承载三组清单，主列只留摘要——
  // 等你决定全保留（需要行动）；新报告只展示最新 1 张（带一句话结论）；还在跑一行计数。
  const latestFresh = fresh[0]
  return (
    <div className={css.root} data-testid="research-inbox">
      <h2 className={css.heading}>{t('inboxTitle')}</h2>
      {wait.map(item => (
        <InboxRow
          key={String(item.sessionId)}
          kind="wait"
          title={titleOf(item)}
          headline={null}
          badge={t('inboxWait')}
          actionLabel={t('inboxGoChat')}
          onClick={() => { openSession?.(item.sessionId) }}
        />
      ))}
      {latestFresh !== undefined && (
        <InboxRow
          kind="fresh"
          title={titleOf(latestFresh)}
          headline={headlines[String(latestFresh.sessionId)] ?? null}
          badge={t('inboxFresh')}
          actionLabel={t('inboxReadReport')}
          onClick={() => { onFreshClick(latestFresh) }}
        />
      )}
      {fresh.length > 1 && (
        <p className={css.moreLine} data-testid="inbox-fresh-more">
          {t('inboxFreshMore', { n: fresh.length - 1 })}
        </p>
      )}
      {running.length > 0 && (
        <p className={css.moreLine} data-testid="inbox-running-line">
          {t('inboxRunningLine', { n: running.length })}
        </p>
      )}
    </div>
  )
}
