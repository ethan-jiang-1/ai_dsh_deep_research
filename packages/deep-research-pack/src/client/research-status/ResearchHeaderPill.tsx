/**
 * ResearchHeaderPill — 会话顶栏研究状态胶囊（conversation.session.header.actions）。
 * 共享 SessionStreamStore 单条 journal 流；仅在会话有研究活动/绑定时渲染，普通闲聊零干扰。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { HoverCard, StateDot, TextShimmer, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { foldHitlPending } from '../../lib/events/hitl-fold.ts'
import { bindingTrust } from '../../lib/run/binding-trust.ts'
import {
  decodeDeliveredReceipt, deliveryFromReceipt, finalVersionOfPath,
  latestFinalDeliveryForSlug, latestPresentedFinalVersionForSlug, receiptDeclaredVersionOf,
} from '../../lib/run/final-target.ts'
import { openRun, type RunSource } from '../../lib/run/run-context.ts'
import { readArtifact } from '../../lib/run/artifact-read.ts'
import { foldResearchRunEvents } from '../../lib/events/research-projection.ts'
import { isRerunPendingDelivery } from '../../lib/run/run-version.ts'
import { streamFailureOf } from '../../lib/events/stream-failure.ts'
import type { Follow } from '../contract/session-follow.ts'
import { reportClientSoftError } from '../contract/dsh-seam.ts'
import { sessionRunningOf, useObservedSessionId, type SessionSnapshotHook } from '../contract/session-observation.ts'
import { deliveredPathOf } from '../contract/cross-panel-state.ts'
import css from './ResearchHeaderPill.module.css'

export interface ResearchHeaderPillInjected {
  readonly follow: Follow
  readonly openStatus: () => void
  readonly openFinal: (sessionId: SessionId, path: string, expectedSessionId?: SessionId) => void
  readonly runSource?: (sessionId: SessionId) => RunSource
}

export type ResearchHeaderPillProps = PropsRuntime<'conversation.session.header.actions'>
  & PropsLocale<'deepResearchPack'>
  & ResearchHeaderPillInjected

function hasOpenTurn(events: readonly unknown[]): boolean {
  let open = false
  for (const raw of events) {
    const type = (raw as { readonly type?: unknown } | null)?.type
    if (type === 'turn/start') open = true
    else if (type === 'turn/end') open = false
  }
  return open
}

export function ResearchHeaderPill(props: ResearchHeaderPillProps): ReactNode {
  const { sessionId: ownSessionId, follow, openStatus, openFinal, runSource, t } = props
  const [events, setEvents] = useState<readonly unknown[]>([])
  const [diskDelivered, setDiskDelivered] = useState<string | null>(null)
  const [diskDeliveredVersion, setDiskDeliveredVersion] = useState<number | null>(null)
  const [questionText, setQuestionText] = useState<string | null>(null)
  // BUG-653：队员子会话观察其父 Lead 会话（裸子会话 id 会被 host 地址守卫拒）。
  // 会话标准 props 只在部分槽位有静态类型：本件用一处结构化读取收口（映射逻辑住 session-observation）。
  const sessionHook = (props as { readonly useSession?: SessionSnapshotHook }).useSession
  const sessionId = useObservedSessionId(sessionHook, ownSessionId)
  const sessionRunning = sessionHook?.(snapshot => sessionRunningOf(snapshot)) ?? false

  useEffect(() => {
    setEvents([])
    setDiskDelivered(null)
    setDiskDeliveredVersion(null)
    setQuestionText(null)
    if (sessionId === undefined) return
    const controller = new AbortController()
    let active = true
    const isStopped = (): boolean => !active || controller.signal.aborted
    void (async () => {
      try {
        let current: unknown[] = []
        for await (const frame of follow(sessionId, controller.signal)) {
          if (isStopped()) break
          if (frame.kind === 'history') current = [...frame.events]
          else current = [...current, frame.event]
          setEvents(current)
        }
      } catch (error) {
        if (!controller.signal.aborted) reportClientSoftError('header-pill.follow', error)
      }
    })()
    return () => { active = false; controller.abort() }
  }, [sessionId, follow])

  const trust = bindingTrust(events)
  const hitl = foldHitlPending(events)
  const cwd = sessionId === undefined ? undefined : runSource?.(sessionId).root
  const slug = trust.kind === 'bound' ? trust.slug : null
  const delivery = slug === null ? null : latestFinalDeliveryForSlug(events, cwd, slug)
  const journalDeliveredVersion = slug === null
    ? null
    : (latestPresentedFinalVersionForSlug(events, cwd, slug) ?? finalVersionOfPath(delivery?.path))
  const failure = streamFailureOf(events)
  const scanTrigger = useMemo(() => {
    let presentedOrTurns = 0
    for (const raw of events) {
      const type = (raw as { readonly type?: unknown } | null)?.type
      if (type === 'deliverables/presented' || type === 'turn/start' || type === 'turn/end' || type === 'tool/result') presentedOrTurns += 1
    }
    return `${presentedOrTurns}:${String(sessionRunning)}`
  }, [events, sessionRunning])

  useEffect(() => {
    setQuestionText(null)
  }, [sessionId, slug])

  useEffect(() => {
    if (delivery !== null) {
      setDiskDelivered(null)
      setDiskDeliveredVersion(null)
    }
    if (sessionId === undefined || slug === null || runSource === undefined) return undefined
    const controller = new AbortController()
    const isAborted = (): boolean => controller.signal.aborted
    void (async () => {
      try {
        const opened = await openRun(runSource(sessionId), slug, { signal: controller.signal })
        if (isAborted() || !opened.ok) return
        const qArt = await readArtifact(opened.value, 'question.md', { signal: controller.signal })
        if (isAborted()) return
        if (qArt.state === 'ok') setQuestionText(qArt.text)
        else if (qArt.state === 'absent') setQuestionText(null)
        if (delivery !== null) return
        const hasReceipt = opened.value.entries.some(e => e.name === 'delivered.json' && e.type === 'file')
        if (!hasReceipt) { setDiskDelivered(null); setDiskDeliveredVersion(null); return }
        const art = await readArtifact(opened.value, 'delivered.json', { signal: controller.signal, decoder: decodeDeliveredReceipt })
        if (isAborted()) return
        if (art.state === 'ok') {
          const fromReceipt = deliveryFromReceipt(art.value, slug)
          if (fromReceipt === null) return
          // 回执声明的终稿版本文件必须在 final/ 中真实存在，悬空回执不得亮绿色已就绪（BUG-600）。
          if (!opened.value.names.has('final')) return
          const finalDir = await opened.value.list('final', { signal: controller.signal })
          if (isAborted() || !finalDir.ok) return
          const finalNames = new Set(finalDir.value.filter(e => e.type === 'file').map(e => e.name))
          const declaredVersion = receiptDeclaredVersionOf(art.value)
          if (declaredVersion !== null && !finalNames.has(`v${declaredVersion}.md`)) return
          const targetIdx = fromReceipt.path.lastIndexOf('/final/')
          if (targetIdx !== -1 && !finalNames.has(fromReceipt.path.slice(targetIdx + '/final/'.length))) return
          setDiskDelivered(fromReceipt.path)
          setDiskDeliveredVersion(declaredVersion ?? finalVersionOfPath(fromReceipt.path))
        }
      } catch (error) {
        if (!controller.signal.aborted) reportClientSoftError('header-pill.diskReceipt', error)
      }
    })()
    return () => { controller.abort() }
  }, [sessionId, slug, delivery, scanTrigger, runSource])

  const deliveredVersion = journalDeliveredVersion ?? diskDeliveredVersion
  const rerunPending = isRerunPendingDelivery(questionText, deliveredVersion)
  // BUG-771：交付后同一 bundle 在更晚回合又被写 = 重跑中。宿主投影与侧栏/圆点共用同一事实；
  // 这里折叠同一条 journal 流取 `reopenedAt`，不再让"交付过"短路正在进行的重跑。
  const projection = useMemo(() => foldResearchRunEvents(events), [events])
  const reopened = slug !== null && (projection.reopenedAt ?? null) !== null && projection.slug === slug

  if (trust.kind === 'unbound' && !hitl.pending && delivery === null && diskDelivered === null && !failure.dead) {
    return null
  }

  const deliveredPath = rerunPending
    ? null
    : deliveredPathOf(delivery !== null ? { deliveredPath: delivery.path } : null, diskDelivered)
  const isOngoing = !hitl.pending && !failure.dead
    && (reopened || (deliveredPath === null && (sessionRunning || hasOpenTurn(events))))

  const dotState: StateDotState = hitl.pending || failure.dead
    ? 'warning'
    : reopened
      ? 'ongoing'
      : deliveredPath !== null
        ? 'done'
        : isOngoing
          ? 'ongoing'
          : 'idle'
  const label = hitl.pending
    ? t('pillHitlPending')
    : failure.dead
      ? t('pillStreamIssue')
      : reopened
        ? t('pillRerunning')
        : deliveredPath !== null
          ? t('pillDelivered')
          : isOngoing
            ? t('pillResearching')
            : t('pillSettled')
  const hint = hitl.pending
    ? t('pillHoverHitl')
    : failure.dead
      ? t('pillHoverStreamIssue')
      : reopened
        ? t('pillHoverRerunning')
        : deliveredPath !== null
          ? t('pillHoverDelivered')
          : isOngoing
            ? t('pillHoverActive')
            : t('pillHoverSettled')
  const pillClass = `${css.trigger}${dotState === 'warning' ? ` ${css.triggerWarn}` : dotState === 'done' ? ` ${css.triggerDone}` : ''}`

  return (
    <HoverCard
      inline
      openDelayMs={300}
      anchor={(
        <button
          type="button"
          data-testid="research-header-pill"
          className={pillClass}
          onClick={() => {
            if (!hitl.pending && !failure.dead && !reopened && deliveredPath !== null && sessionId !== undefined) {
              openFinal(sessionId, deliveredPath, ownSessionId)
            } else openStatus()
          }}
        >
          <StateDot state={dotState} size={9} />
          <TextShimmer active={isOngoing}>{label}</TextShimmer>
        </button>
      )}
      content={(
        <div className={css.hoverCardBody}>
          <strong>{label}</strong>
          {slug !== null && <div className={css.hoverMeta}>{t('pillHoverBundle', { slug })}</div>}
          <div className={css.hoverMeta}>{hint}</div>
        </div>
      )}
    />
  )
}
