/**
 * ResearchHeaderPill — 会话顶栏研究状态胶囊（conversation.session.header.actions）。
 * 共享 SessionStreamStore 单条 journal 流；仅在会话有研究活动/绑定时渲染，普通闲聊零干扰。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { HoverCard, StateDot, TextShimmer, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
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
import { followMonotonicEvents, type Follow } from '../contract/session-follow.ts'
import { reportClientSoftError } from '../contract/dsh-seam.ts'
import { sessionRunningOf, useObservedSessionId, type SessionSnapshotHook } from '../contract/session-observation.ts'
import { deliveredPathOf } from '../contract/cross-panel-state.ts'
import {
  finalAvailabilityOf,
  useFinalAvailability,
  type FinalAvailabilityStore,
} from '../contract/final-availability-store.ts'
import css from './ResearchHeaderPill.module.css'

export interface ResearchHeaderPillInjected {
  readonly follow: Follow
  readonly openStatus: () => void
  readonly openFinal: (sessionId: SessionId, path: string, expectedSessionId?: SessionId) => void
  readonly runSource?: (sessionId: SessionId) => RunSource
  /** 终稿可用性单一事实（BUG-772）：绿点只在终稿此刻真的在盘时亮。 */
  readonly finalAvailability?: FinalAvailabilityStore | undefined
}

export type ResearchHeaderPillProps = PropsRuntime<'conversation.session.header.actions'>
  & PropsLocale<'deepResearchPack'>
  & ResearchHeaderPillInjected

function eventTypeOf(raw: unknown): unknown {
  return typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'type') : undefined
}

function hasOpenTurn(events: readonly unknown[]): boolean {
  let open = false
  for (const raw of events) {
    const type = eventTypeOf(raw)
    if (type === 'turn/start') open = true
    else if (type === 'turn/end') open = false
  }
  return open
}

export function ResearchHeaderPill(props: ResearchHeaderPillProps): ReactNode {
  const { sessionId: ownSessionId, follow, openStatus, openFinal, runSource, finalAvailability, t } = props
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
        for await (const { events: current } of followMonotonicEvents(follow, sessionId, controller.signal)) {
          if (isStopped()) break
          setEvents(current)
        }
      } catch (error) {
        if (!controller.signal.aborted) reportClientSoftError('header-pill.follow', error)
      }
    })()
    return () => { active = false; controller.abort() }
  }, [sessionId, follow])

  const cwd = sessionId === undefined ? undefined : runSource?.(sessionId).root
  const trust = bindingTrust(events, cwd)
  const hitl = foldHitlPending(events)
  const slug = trust.kind === 'bound' ? trust.slug : null
  // BUG-1228：latestFinalDeliveryForSlug 每次返回新对象；放进 effect 依赖会每渲染重跑 reset→
  // read question.md→setState→再渲染→新对象→无限循环。按输入 memo，只有真实事件/身份变化才换身份。
  const delivery = useMemo(
    () => (slug === null ? null : latestFinalDeliveryForSlug(events, cwd, slug)),
    [events, cwd, slug],
  )
  const journalDeliveredVersion = slug === null
    ? null
    : (latestPresentedFinalVersionForSlug(events, cwd, slug) ?? finalVersionOfPath(delivery?.path))
  const failure = streamFailureOf(events)
  const scanTrigger = useMemo(() => {
    let presentedOrTurns = 0
    for (const raw of events) {
      const type = eventTypeOf(raw)
      if (type === 'deliverables/presented' || type === 'turn/start' || type === 'turn/end' || type === 'tool/result') presentedOrTurns += 1
    }
    return `${presentedOrTurns}:${String(sessionRunning)}`
  }, [events, sessionRunning])

  useEffect(() => {
    setQuestionText(null)
    setDiskDelivered(null)
    setDiskDeliveredVersion(null)
  }, [sessionId, slug, delivery, runSource])

  useEffect(() => {
    if (sessionId === undefined || slug === null || runSource === undefined) return undefined
    const controller = new AbortController()
    const isAborted = (): boolean => controller.signal.aborted
    const clearDisk = (): void => {
      setDiskDelivered(null)
      setDiskDeliveredVersion(null)
    }
    void (async () => {
      try {
        const opened = await openRun(runSource(sessionId), slug, { signal: controller.signal })
        if (isAborted()) return
        if (!opened.ok) { clearDisk(); return }
        const qArt = await readArtifact(opened.value, 'question.md', { signal: controller.signal })
        if (isAborted()) return
        if (qArt.state === 'ok') setQuestionText(qArt.text)
        else if (qArt.state === 'absent') setQuestionText(null)
        if (delivery !== null) { clearDisk(); return }
        const hasReceipt = opened.value.entries.some(e => e.name === 'delivered.json' && e.type === 'file')
        if (!hasReceipt) { clearDisk(); return }
        const art = await readArtifact(opened.value, 'delivered.json', { signal: controller.signal, decoder: decodeDeliveredReceipt })
        if (isAborted()) return
        if (art.state !== 'ok') { clearDisk(); return }
        const fromReceipt = deliveryFromReceipt(art.value, slug)
        if (fromReceipt === null) { clearDisk(); return }
        // 回执声明的终稿版本文件必须在 final/ 中真实存在，悬空回执不得亮绿色已就绪（BUG-600 / BUG-1164）。
        const bundlePrefix = `drt_${slug}/`
        const receiptRelIdx = fromReceipt.path.lastIndexOf(bundlePrefix)
        const receiptRel = receiptRelIdx >= 0 ? fromReceipt.path.slice(receiptRelIdx + bundlePrefix.length) : fromReceipt.path
        const isRootFinal = receiptRel === 'final.md'
        if (isRootFinal) {
          const hasRootFinal = opened.value.entries.some(e => e.name === 'final.md' && e.type === 'file')
          if (!hasRootFinal) { clearDisk(); return }
          setDiskDelivered(fromReceipt.path)
          setDiskDeliveredVersion(receiptDeclaredVersionOf(art.value) ?? finalVersionOfPath(fromReceipt.path))
          return
        }
        if (!opened.value.names.has('final')) { clearDisk(); return }
        const finalDir = await opened.value.list('final', { signal: controller.signal })
        if (isAborted()) return
        if (!finalDir.ok) { clearDisk(); return }
        const finalNames = new Set(finalDir.value.filter(e => e.type === 'file').map(e => e.name))
        const declaredVersion = receiptDeclaredVersionOf(art.value)
        if (declaredVersion !== null && !finalNames.has(`v${declaredVersion}.md`)) { clearDisk(); return }
        const targetIdx = fromReceipt.path.lastIndexOf('/final/')
        if (targetIdx !== -1 && !finalNames.has(fromReceipt.path.slice(targetIdx + '/final/'.length))) { clearDisk(); return }
        setDiskDelivered(fromReceipt.path)
        setDiskDeliveredVersion(declaredVersion ?? finalVersionOfPath(fromReceipt.path))
      } catch (error) {
        if (!controller.signal.aborted) {
          clearDisk()
          reportClientSoftError('header-pill.diskReceipt', error)
        }
      }
    })()
    return () => { controller.abort() }
  }, [sessionId, slug, delivery, scanTrigger, runSource])

  const deliveredVersion = journalDeliveredVersion ?? diskDeliveredVersion
  const rerunPending = isRerunPendingDelivery(questionText, deliveredVersion)
  // BUG-771：交付后同一 bundle 在更晚回合又被写 = 重跑中。宿主投影与侧栏/圆点共用同一事实；
  // 这里折叠同一条 journal 流取 `reopenedAt`，不再让"交付过"短路正在进行的重跑。
  // BUG-885：绝对 present 路径必须带 cwd 归一，否则 deliveredPath/reopenedAt 恒 null（重开态失效）。
  const projection = useMemo(() => foldResearchRunEvents(events, { cwd }), [events, cwd])
  const reopened = slug !== null && (projection.reopenedAt ?? null) !== null && projection.slug === slug

  // BUG-772：交付声明只说明「present 那一刻文件在场」。绿点是此刻的承诺，必须先问宿主的
  // 终稿可用性事实（三值，唯一探测点住 contract store）——查不到 = unknown，保持现状；
  // 只有宿主明确回答 missing 才降级，绝不把一次读失败说成「文件没了」。
  const deliveredPath = rerunPending
    ? null
    : deliveredPathOf(delivery !== null ? { deliveredPath: delivery.path } : null, diskDelivered)
  const facts = useFinalAvailability(finalAvailability)
  const availability = finalAvailabilityOf(facts, sessionId ?? '', deliveredPath)
  useEffect(() => {
    if (finalAvailability === undefined || sessionId === undefined || deliveredPath === null) return
    finalAvailability.ensure({ sessionId, deliveredPath })
  }, [finalAvailability, sessionId, deliveredPath])

  if (trust.kind === 'unbound' && !hitl.pending && delivery === null && diskDelivered === null && !failure.dead) {
    return null
  }

  const finalMissing = deliveredPath !== null && availability === 'missing'
  const isOngoing = !hitl.pending && !failure.dead
    && (reopened || (deliveredPath === null && (sessionRunning || hasOpenTurn(events))))

  const dotState: StateDotState = hitl.pending || failure.dead
    ? 'warning'
    : finalMissing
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
      : finalMissing
        ? t('pillFinalMissing')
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
      : finalMissing
        ? t('pillHoverFinalMissing')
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
            if (!hitl.pending && !failure.dead && !reopened && !finalMissing && deliveredPath !== null && sessionId !== undefined) {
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
