/**
 * useConfigFeed — 「研究配置」页签的取数与折算（2026-11-03 审计 G-13：492 行页签体拆分）。
 *
 * 数据面四块：库读四态（loading/ok/absent/unreadable）、journal 绑定（bindingTrust）、
 * 方法节五态（foldMethodAdoption）、发送/回执三态（receiptOf + 落盘对账轮询）。视图只消费。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { foldLibrary, type LibraryEntry } from '../../lib/method-library/library-fold.ts'
import { bindingTrust } from '../../lib/run/binding-trust.ts'
import { openRun, type RunSource } from '../../lib/run/run-context.ts'
import { readArtifact } from '../../lib/run/artifact-read.ts'
import { foldMethodAdoption, type MethodAdoption } from '../../lib/method-library/method-of-question.ts'
import { assistantReplyAfter, libraryDiff, receiptOf, type LibraryDiff } from '../../lib/run/receipt-fold.ts'
import type { PackTranslate } from '../../lib/shared/i18n.ts'
import { LIBRARY_PATH } from './config-model.ts'
import type { FollowTarget, JournalFrame } from '../ResearchStatusTab.tsx'
import type { DefaultsStore } from '../defaults/store.ts'
import type { MethodLibraryReadResult } from '../../lib/method-library/method-library-read.ts'

/** 页签体注入面：库文件读取 + 目录列举（本次研究区定位 bundle）+ journal 流 + 指令发送闭包
 *  （index.ts 装配，绑定 remote）。 */
export interface ResearchConfigTabInjected {
  /** 读工作区文本文件（limit = 行上限，缺省 40）；不可达 → null。 */
  readonly readFile: (sessionId: SessionId, path: string, signal: AbortSignal, limit?: number) => Promise<string | null>
  /** 完整方法库读面（分页 + eof；配置页签不再用固定 1000 行截断，BUG-088）。 */
  readonly readLibrary: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<MethodLibraryReadResult>
  /** 以当前会话打开的 run bundle 读面（位置/读策略归 lib）。 */
  readonly runSource: (sessionId: SessionId) => RunSource
  /** 列工作区目录（方法库 `.` 等）；run bundle 的三位置发现归 run-context。 */
  readonly listDir: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<readonly { type: string; name: string }[] | null>
  /** journal 流（绑定判定 + 「Lead 已回话」信号；与状态页签同一条通道，各自开流）。 */
  readonly follow: (target: FollowTarget, signal: AbortSignal) => AsyncGenerator<JournalFrame>
  /** 发送指令给当前会话 Lead（steer→queue 降级在闭包内）；ok=false 时 detail = 原因。 */
  readonly sendInstruction: (sessionId: SessionId, text: string) => Promise<{ ok: boolean; detail: string }>
  /** 项目研究默认 store（D50；与 composer 按钮共用）。 */
  readonly defaults: DefaultsStore
  /** 打开工作台「方法库」页签（BUG-452；从 DefaultsPanel「方法库 ›」直达）。 */
  readonly openMethodLibrary?: () => void
}

export type ConfigFeedInput = ResearchConfigTabInjected & { readonly sessionId: SessionId | undefined; readonly t: PackTranslate }

/** session epoch：reload 只允许「当前 session + 当前序号」回写（BUG-086）。 */
export interface FeedEpoch { current: SessionId | undefined; seq: number }
export const isReloadCurrent = (epoch: FeedEpoch, sid: SessionId, seq: number): boolean => epoch.current === sid && epoch.seq === seq

export function useConfigFeed(props: ConfigFeedInput) {
  const [entries, setEntries] = useState<readonly LibraryEntry[] | null>(null)
  const [switchOpen, setSwitchOpen] = useState(false)
  const [sending, setSending] = useState(false)
  // 回执三态：base = 发送结果 + 对账基准；diff / replied 分别由回读与 journal 流补上。
  const [receiptBase, setReceiptBase] = useState<{ ok: boolean; detail: string; target: string | null; expectsChange: boolean } | null>(null)
  const [receiptDiff, setReceiptDiff] = useState<LibraryDiff | null>(null)
  const [replied, setReplied] = useState(false)
  // 本次研究区：journal 绑定 + 方法节五态。
  const [events, setEvents] = useState<readonly unknown[]>([])
  const [eventsOwner, setEventsOwner] = useState<SessionId | undefined>(props.sessionId)
  /** 库读四态：loading（首读中）／ok／absent（文件不在＝新工作区正常空态）／unreadable（在而读不回）。 */
  const [libraryRead, setLibraryRead] = useState<'loading' | 'ok' | 'absent' | 'unreadable'>('loading')

  const { sessionId, readLibrary, follow, runSource } = props
  const repliedMarker = useRef(0)
  const diffBase = useRef<readonly LibraryEntry[] | null>(null)
  /** 卸载闸：落盘对账是有界轮询（20×3s），组件卸载后不该继续发 RPC／setState。 */
  const aliveRef = useRef(true)
  /** 发送后轮询的中止柄（BUG-392）：切会话/卸载时立即停掉旧会话的对账循环。 */
  const sendAbortRef = useRef<AbortController | null>(null)
  useEffect(() => () => { aliveRef.current = false; sendAbortRef.current?.abort(); sendAbortRef.current = null }, [])

  const sessionRef = useRef(sessionId)
  sessionRef.current = sessionId
  const epochRef = useRef<FeedEpoch>({ current: sessionId, seq: 0 })
  const reloadControllerRef = useRef<AbortController | null>(null)
  const abortReload = useCallback((): void => { reloadControllerRef.current?.abort() }, [])

  const reload = useCallback(async (sid: SessionId): Promise<readonly LibraryEntry[]> => {
    const seq = ++epochRef.current.seq
    epochRef.current.current = sid
    reloadControllerRef.current?.abort()
    const controller = new AbortController()
    reloadControllerRef.current = controller
    try {
      // 完整读面（readLibrary 分页到 eof）：固定 1000 行会在 >1000 行时静默短读（BUG-088）。
      const result = await readLibrary(sid, LIBRARY_PATH, controller.signal)
      const folded = result.kind === 'ok' ? foldLibrary(result.text) : []
      if (!isReloadCurrent(epochRef.current, sid, seq) || sessionRef.current !== sid) return folded
      if (result.kind === 'ok') { setEntries(folded); setLibraryRead('ok') }
      else if (result.kind === 'absent') { setEntries([]); setLibraryRead('absent') }
      else { setEntries(null); setLibraryRead('unreadable') }
      return folded
    } catch (cause) {
      if (!controller.signal.aborted) console.error('[research-config] readLibrary 失败', String(cause))
      if (!isReloadCurrent(epochRef.current, sid, seq) || sessionRef.current !== sid) return []
      setEntries(null)
      setLibraryRead('unreadable')
      return []
    }
  }, [readLibrary])

  useEffect(() => {
    // 切会话：取消上一轮读 + 推进 epoch（旧 resolve 不再回写，BUG-086）；交互态归零（BUG-108）。
    const epoch = epochRef.current
    abortReload()
    // 切会话 = 旧会话的发送后轮询立即失效（BUG-392）：先中止再推进 epoch，
    // 旧轮询的 stillMine() 立刻为 false，不会再用旧 sid 调 reload。
    sendAbortRef.current?.abort()
    sendAbortRef.current = null
    epoch.seq += 1
    epoch.current = sessionId
    setReceiptBase(null)
    setReceiptDiff(null)
    setReplied(false)
    setSwitchOpen(false)
    setSending(false)
    setEvents([])
    setEventsOwner(sessionId)
    repliedMarker.current = 0
    diffBase.current = null
    if (sessionId === undefined) { setEntries(null); setLibraryRead('absent'); return }
    void reload(sessionId)
    return () => {
      abortReload()
      epoch.seq += 1
    }
  }, [sessionId, reload, abortReload])

  // journal 流（只为本面板的两件事：会话绑定 → bundle 定位；发送后的 assistant 事件 → 已回话）。
  useEffect(() => {
    if (sessionId === undefined) { setEvents([]); return }
    const controller = new AbortController()
    void (async () => {
      try {
        for await (const frame of follow(sessionId, controller.signal)) {
          setEvents((prev) => (frame.kind === 'history' ? [...frame.events] : [...prev, frame.event]))
        }
      } catch {
        /* @silent-catch: 流失败不打断面板：绑定与回话信号退化为"未知"，其余面照常（fail-soft 同状态页签）。 */
      }
    })()
    return () => controller.abort()
  }, [sessionId, follow])

  // 「Lead 已回话」：只看**本面板发出的那条指令之后**出现的 assistant 事件（发送前的不算）。
  const activeEvents = useMemo(() => (eventsOwner === sessionId ? events : []), [eventsOwner, sessionId, events])
  useEffect(() => {
    if (receiptBase === null || !receiptBase.ok) return
    if (assistantReplyAfter(activeEvents, repliedMarker.current)) setReplied(true)
  }, [activeEvents, receiptBase])

  // 本次研究区：可信绑定 slug → openRun（三位置归 run-context）→ 读 question.md 方法节。
  const trust = useMemo(() => bindingTrust(activeEvents), [activeEvents])
  const boundSlug = trust.kind === 'bound' ? trust.slug : undefined
  const [adoption, setAdoption] = useState<MethodAdoption>({ kind: 'no-run', adopted: null, origin: null, requirements: null })
  /** 「本次研究」区的重试计数：横幅里的重试只该重读 question.md，不是整库 reload（BUG-408）。 */
  const [adoptionTick, setAdoptionTick] = useState(0)
  const retryAdoption = useCallback(() => { setAdoptionTick((n) => n + 1) }, [])
  useEffect(() => {
    // 切会话先清「本次研究」派生面；新 journal 首帧到达后再由绑定 effect 填回（BUG-119）。
    setAdoption({ kind: 'no-run', adopted: null, origin: null, requirements: null })
  }, [sessionId])
  useEffect(() => {
    const sid = sessionId
    if (sid === undefined) { setAdoption({ kind: 'no-run', adopted: null, origin: null, requirements: null }); return }
    const slug = boundSlug
    if (slug === undefined) { setAdoption({ kind: 'no-run', adopted: null, origin: null, requirements: null }); return }
    let stopped = false
    const controller = new AbortController()
    void (async () => {
      try {
        const opened = await openRun(runSource(sid), `drt_${slug}`, { signal: controller.signal })
        if (stopped) return
        if (!opened.ok) {
          const missing = opened.reason === 'missing'
          setAdoption(foldMethodAdoption(null, {
            bundle: !missing,
            question: !missing,
            questionState: missing ? 'absent' : 'unreadable',
          }))
          return
        }
        const view = opened.value
        const art = await readArtifact(view, 'question.md', { signal: controller.signal })
        if (stopped) return
        if (art.state === 'absent') {
          setAdoption(foldMethodAdoption(null, { bundle: true, question: false, questionState: 'absent' }))
          return
        }
        setAdoption(foldMethodAdoption(art.state === 'ok' ? art.text : null, {
          bundle: true, question: true, questionState: art.state,
        }))
      } catch (cause) {
        if (stopped || controller.signal.aborted) return
        console.error('[research-config] adoption 读取失败', String(cause))
        setAdoption(foldMethodAdoption(null, { bundle: true, question: true, questionState: 'unreadable' }))
      }
    })()
    return () => { stopped = true; controller.abort() }
  }, [sessionId, boundSlug, runSource, adoptionTick])

  /** 回执文案（三态优先级 = 失败 > 已落盘 > 已回话 > 已发送）。 */
  const receipt = receiptBase === null
    ? null
    : { ...receiptOf({ ok: receiptBase.ok, detail: receiptBase.detail, replied, diff: receiptBase.expectsChange ? receiptDiff : null }, props.t), expectsChange: receiptBase.expectsChange }

  /**
   * 发送指令 + 起落盘对账轮询。
   * @param text - 指令逐字。
   * @param intent - 对账意图：target = 目标条目名（新建传新名）；expectsChange = 这条指令是否会改库。
   * @param onOk - 发送成功后的收尾（关弹窗等）。
   */
  const send = async (text: string, intent: { target: string | null; expectsChange: boolean }, onOk?: () => void) => {
    if (sessionId === undefined || sending) return
    const sid = sessionId
    // 会话代际（BUG-392）：发送后的后台轮询属于**发起时**的会话。切会话/卸载立即中止，
    // 且旧代次不得再调用共享 reload（reload 会改写 epochRef 并 abort 新会话的在途读）。
    const controller = new AbortController()
    // 注意：不能比 epoch.seq——轮询自身的 reload 每步都会推进 seq（那是「读取代次」，不是「会话代次」）。
    // 归属判据 = 组件存活 + 未被中止 + 当前会话仍是发起会话 + epoch 指向本会话。
    const stillMine = (): boolean => aliveRef.current && !controller.signal.aborted
      && sessionRef.current === sid && epochRef.current.current === sid
    const sleep = (ms: number): Promise<void> => new Promise((resolve) => {
      const timer = setTimeout(done, ms)
      const onAbort = () => { clearTimeout(timer); done() }
      function done() { controller.signal.removeEventListener('abort', onAbort); resolve() }
      controller.signal.addEventListener('abort', onAbort, { once: true })
    })
    sendAbortRef.current?.abort()
    sendAbortRef.current = controller
    setSending(true)
    setReceiptDiff(null)
    setReplied(false)
    try {
      repliedMarker.current = activeEvents.length
      diffBase.current = entries
      const result = await props.sendInstruction(sid, text)
      if (!stillMine()) return
      setReceiptBase({ ok: result.ok, detail: result.detail, target: intent.target, expectsChange: intent.expectsChange })
      if (!result.ok) return
      onOk?.()
      if (!intent.expectsChange) {
        await sleep(2500)
        if (stillMine()) {
          await reload(sid)
          if (stillMine()) retryAdoption()
        }
        return
      }
      // 落盘对账：有界轮询（20 × 3s）。Lead 是模型，落笔时间不可预期——轮询到对账出 diff 即停，
      // 超时停在「已发送／已回话」态（不冒充落地）。每一步都必须仍是本会话的活代次。
      for (let i = 0; i < 20 && stillMine(); i++) {
        await sleep(3000)
        if (!stillMine()) return
        const after = await reload(sid)
        if (!stillMine()) return
        const diff = libraryDiff(diffBase.current ?? [], after, intent.target, props.t)
        if (diff.landed) { setReceiptDiff(diff); return }
      }
    } catch (cause) {
      if (stillMine()) {
        setReceiptBase({ ok: false, detail: String(cause), target: intent.target, expectsChange: intent.expectsChange })
      }
    } finally {
      if (sendAbortRef.current === controller) sendAbortRef.current = null
      if (stillMine()) setSending(false)
    }
  }

  return {
    entries, switchOpen, setSwitchOpen, sending, receipt, send, adoption, retryAdoption, libraryRead, reload,
  }
}
