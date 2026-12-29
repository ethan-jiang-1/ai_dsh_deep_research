// delivery-watch.ts — 交付监听：live present 指向终稿 → 打开终稿页签。
//
// 从 client/index.ts 拆出（2026-11-03 审计 P4）。规则（issue 2026-10-19 §时机）：
//   · 只认 **live 帧**——follow 开场快照是回合窗口，拿回放触发 = 每次重载都弹一次；
//   · 按 callId 去重——同一次交付只开一次，用户关掉后不再弹（ui-plan 同规则）；
//   · 焦点在可编辑元素时不打断——正在写下一条消息的人，眼前的回合尾卡与⑤的门仍在；
//   · 只对**在屏会话**动作——切会话弹右栏是既有裁决否决过的打扰
//     （维护者复盘 §输掉的方案，不随包）。
// 这是本包唯一一处"替用户打开东西"：出现时机就是交付本身，别处不再自动弹面。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { followWithCleanEndRetry, type Follow } from './session-follow.ts'
import { latestFinalDelivery, shouldOpenFinal } from '../../lib/run/bundle.ts'

/**
 * 焦点所在的元素里是否**真有一份草稿**（决定自动打开要不要让路）。
 * 只看"焦点在输入框"不够：DSH 打开会话即自动聚焦 composer，空输入框也被判成"正在写"，
 * 自动打开会被永久压住（2026-10-20 真 run 实测：focused=true 把交付弹面吃掉）。
 * @param active - 当前焦点元素的形态（DOM 元素或其结构子集）。
 * @returns 是否有未发送的草稿。
 */
export function draftInProgress(active: {
  readonly tagName?: unknown
  readonly value?: unknown
  readonly isContentEditable?: unknown
  readonly textContent?: unknown
} | null | undefined): boolean {
  if (active === null || active === undefined) return false
  const tag = typeof active.tagName === 'string' ? active.tagName.toUpperCase() : ''
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  if (tag === 'TEXTAREA' || tag === 'INPUT') return text(active.value) !== ''
  return active.isContentEditable === true && text(active.textContent) !== ''
}

export interface DeliveryWatchDeps {
  readonly follow: Follow
  readonly openFinal: (sessionId: SessionId, path: string) => void
  /** 右栏当前挂载的会话（sidebarRight.mounted）。 */
  readonly mounted: {
    getSnapshot(): SessionId | undefined
    subscribe(listener: () => void): () => void
  }
  /** 焦点元素（测试注入；缺省 = document.activeElement）。 */
  readonly activeElement?: () => Element | null
  /** 会话工作区根路径（用于绝对路径 present 校验，防跨工作区串台）。 */
  readonly cwdOf?: (sessionId: SessionId) => string | undefined
  /**
   * 是否为「只读观察对象」（队员子会话，BUG-653）：裸子会话 id 会被 host 地址守卫拒
   * （subagent Sessions require their durable parent address），故不为其开流。
   */
  readonly isObserverOnly?: (sessionId: SessionId) => boolean
  /** 失败日志出口（缺省 console.error）。 */
  readonly onError?: (message: string) => void
}

/** 建监听并启动；返回 disposer（退订 + abort 当前流）。 */
export function watchDelivery({
  follow,
  openFinal,
  mounted,
  activeElement,
  cwdOf,
  isObserverOnly,
  onError,
}: DeliveryWatchDeps): () => void {
  const opened = new Set<string>()
  let followed: SessionId | undefined
  let controller: AbortController | undefined
  // 让路判据 = "焦点里有真草稿"（不是"焦点在输入框"）：会话打开即聚焦 composer，
  // 空输入框不算在写——见本模块 draftInProgress 的实测来由。
  const focusedInEditor = () => draftInProgress(activeElement === undefined ? document.activeElement : activeElement())
  const stop = () => { controller?.abort(); controller = undefined; followed = undefined }
  const watch = (sessionId: SessionId) => {
    if (followed === sessionId) return
    stop()
    followed = sessionId
    const next = new AbortController()
    controller = next
    void (async () => {
      try {
        for await (const frame of followWithCleanEndRetry(follow, sessionId, next.signal)) {
          if (frame.kind !== 'event') continue
          const delivery = latestFinalDelivery([frame.event], cwdOf?.(sessionId))
          if (delivery === null) continue
          if (!shouldOpenFinal(delivery, opened, sessionId, focusedInEditor())) continue
          opened.add(`${sessionId}:${delivery.callId}`)
          openFinal(sessionId, delivery.path)
        }
      } catch (cause) {
        if (!next.signal.aborted) (onError ?? console.error)('[research-final] 交付监听流失败', String(cause))
      } finally {
        // 流正常结束/报错后释放占用；否则同会话再 sync 会命中 followed 永不重订（BUG-795 同族）。
        if (controller === next) {
          controller = undefined
          followed = undefined
        }
      }
    })()
  }
  const sync = () => {
    const sessionId = mounted.getSnapshot()
    if (sessionId === undefined || isObserverOnly?.(sessionId) === true) stop()
    else watch(sessionId)
  }
  const unsubscribe = mounted.subscribe(sync)
  sync()
  return () => { unsubscribe(); stop() }
}
