// receipt-repair.ts — 交付回执「已知旧形」修复的客户端契约与命令结果解析。
//
// 用户出口：红错面的「修回执」按钮 → `/research-repair-receipt` host command →
// host 的 repairBundleDeliveryReceipt 同一修复核。命令回文本是 JSON；本模块只做边界收窄，
// 不信任任意形状（坏 JSON → kind='failed'，不给假成功）。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { asRecord } from '../../lib/shared/text-fold.ts'
import { parseStrictJson } from '../../lib/shared/json-strict.ts'
import type { DeepResearchPackLocaleKey } from '../locales.ts'

/** 修回执结果：host 三种 + 客户端请求失败一种。 */
export type ReceiptRepairOutcome =
  | { readonly kind: 'repaired'; readonly bundle: string; readonly from: string; readonly to: string; readonly version: number }
  | { readonly kind: 'already-valid'; readonly bundle: string }
  | { readonly kind: 'unrepairable'; readonly bundle: string; readonly detail: string }
  | { readonly kind: 'failed'; readonly detail: string }

/** 客户端的修回执动作（apply.ts 注入；UI 只依赖这个形状）。 */
export type ReceiptRepairFn = (sessionId: SessionId, bundleRel: string) => Promise<ReceiptRepairOutcome>

/** UI 文案翻译函数的最小面（PropsLocale 的 t 可赋给它）。 */
export type ReceiptRepairTranslate = (key: DeepResearchPackLocaleKey, params?: Record<string, string>) => string

// 同页多个观察面（研究状态页签 + 左侧「研究档案」）各有自己的扫描器；任一入口修好后
// 必须让两面一起重扫，否则用户会看到一个已好、另一个还红着。单页内存事件即可。
const receiptRepairListeners = new Set<() => void>()
/** 订阅「回执已修好」；返回取消订阅。 */
export function subscribeReceiptRepaired(listener: () => void): () => void {
  receiptRepairListeners.add(listener)
  return () => { receiptRepairListeners.delete(listener) }
}
/** 修好一处后通知所有观察面重扫自己（调用方只发信号，不直接摸对方的扫描器）。 */
export function notifyReceiptRepaired(): void {
  for (const listener of [...receiptRepairListeners]) listener()
}

/**
 * 研究档案条目 → 发送 `/research-repair-receipt` 的载体会话。
 * 拥有者直接用其 session；orphan 必须用该档案自己的 anchorSessionId（它按所属 workspace 选），
 * 不能回退到全局 currentSessionId——后者可能属于别的工作区，会把相对 rootPath 解析错。
 */
export function receiptRepairCarrierOf(item: {
  readonly match?: { readonly kind: string; readonly sessionId?: SessionId } | undefined
  readonly run: { readonly anchorSessionId: SessionId }
}): SessionId {
  return item.match?.kind === 'owned' && item.match.sessionId !== undefined
    ? item.match.sessionId
    : item.run.anchorSessionId
}

/** parse host command JSON text → 契约结果；不是已知形状 → null。 */
export function parseReceiptRepairOutcome(text: string): ReceiptRepairOutcome | null {
  const parsedText = parseStrictJson(text)
  if (!parsedText.ok) return null
  const parsed: unknown = parsedText.value
  const rec = asRecord(parsed)
  if (rec === null || typeof rec.kind !== 'string' || typeof rec.bundle !== 'string') return null
  if (rec.kind === 'already-valid') return { kind: 'already-valid', bundle: rec.bundle }
  if (rec.kind === 'unrepairable' && typeof rec.detail === 'string') {
    return { kind: 'unrepairable', bundle: rec.bundle, detail: rec.detail }
  }
  if (
    rec.kind === 'repaired'
    && typeof rec.from === 'string'
    && typeof rec.to === 'string'
    && typeof rec.version === 'number'
    && Number.isSafeInteger(rec.version)
    && rec.version > 0
  ) {
    return { kind: 'repaired', bundle: rec.bundle, from: rec.from, to: rec.to, version: rec.version }
  }
  return null
}

/** 把 `remote.commands.execute` 的最小结构收窄为 ReceiptRepairOutcome（网络失败也显性 failed）。 */
export function receiptRepairOutcomeOfResult(result: {
  readonly ok: boolean
  readonly value?: unknown
  readonly error?: unknown
}): ReceiptRepairOutcome {
  if (!result.ok) {
    return { kind: 'failed', detail: typeof result.error === 'string' ? result.error : JSON.stringify(result.error ?? '') }
  }
  const value = asRecord(result.value)
  const inner = value === null ? null : asRecord(value.result)
  const text = inner !== null && typeof inner.text === 'string' ? inner.text : ''
  return parseReceiptRepairOutcome(text) ?? { kind: 'failed', detail: text.slice(0, 300) }
}

/** 把结果翻成用户话（成功说改了什么；失败给原因与下一步）。 */
export function receiptRepairFeedbackOf(t: ReceiptRepairTranslate, outcome: ReceiptRepairOutcome): string {
  if (outcome.kind === 'repaired') return t('statusRepairReceiptDone', { to: outcome.to })
  if (outcome.kind === 'already-valid') return t('statusRepairReceiptAlreadyValid')
  if (outcome.kind === 'unrepairable') {
    return `${t('statusRepairReceiptUnrepairable', { detail: outcome.detail })} ${t('statusRepairReceiptNext')}`
  }
  return `${t('statusRepairReceiptFailed', { detail: outcome.detail })} ${t('statusRepairReceiptNext')}`
}
