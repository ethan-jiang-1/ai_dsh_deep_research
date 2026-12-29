/**
 * research-final/prefill.ts —— 「填入草稿」的**非破坏性**预填决策（BUG-640）。
 *
 * 事故形态：`ResearchFinalTab` 用组件局部 `prefilledCopy !== null` 判断「输入框整框等于上次预填」，
 * 二次点击或后续回合直接 `setDraft`（vendor 内部 `$getRoot().clear()` + 整段替换），
 * 静默抹掉用户正在编写的草稿。这里的决策只看**三件可以被观察到的事实**：
 * 当前草稿文本、上次预填的副本、这次要填的文案——不再假设整框内容。
 *
 * 三种动作：
 *   - `replace`：框里什么都没有 / 框里恰好就是上次预填的那一份 → 整框替换是安全的（也是无缝切换的唯一情形）；
 *   - `append`：框里有用户自己的内容 → 只在光标处插入，绝不整框覆盖；
 *   - `skip`：同一条文案已经填过且仍是当前形态 → 不重复叠加。
 */
import { useCallback, useState } from 'react'

export type PrefillAction = 'replace' | 'append' | 'skip'

export interface PrefillInput {
  /** 输入框当前草稿（投影文本）；读不到时传 null（此时一律走 append）。 */
  readonly currentDraft: string | null
  /** 上一次「填入草稿」写入的整段文案；从未填过 = null。 */
  readonly prefilledCopy: string | null
  /** 本次要填入的文案。 */
  readonly copyText: string
}

/** 决定这次「填入草稿」该替换、追加还是跳过。 */
export function prefillActionOf({ currentDraft, prefilledCopy, copyText }: PrefillInput): PrefillAction {
  if (copyText === '') return 'skip'
  if (currentDraft === null) {
    // 读不到草稿 = 不能判断整框内容：替换有丢失风险，只能追加。
    return copyText === prefilledCopy ? 'skip' : 'append'
  }
  const current = currentDraft.trimEnd()
  // 空框说明已发送或清空：必须优先整框填入，不能被陈旧 prefilledCopy 锁死（BUG-669）。
  if (current === '') return 'replace'
  if (copyText === prefilledCopy && current.includes(copyText.trimEnd())) return 'skip'
  if (prefilledCopy !== null && current === prefilledCopy.trimEnd()) return 'replace'
  return 'append'
}

/** 向已有非空且非换行结尾草稿追加时前置换行，避免与用户正文粘连成一行（BUG-699）。 */
export function appendPayloadOf(currentDraft: string | null, copyText: string): string {
  if (currentDraft === null || currentDraft.length === 0 || currentDraft.endsWith('\n')) return copyText
  return `\n${copyText}`
}

/**
 * 向草稿行内插入 `@drt_...` 研究引用时补齐前导与尾随空格（BUG-712）：
 * 若当前草稿非空且末尾不是空白字符，前置一个 `' '` 避免与前文粘连破坏 `@` 引用边界。
 */
export function inlineMentionPayloadOf(currentDraft: string | null, mentionToken: string): string {
  const lead = currentDraft !== null && currentDraft.length > 0 && !/\s$/.test(currentDraft) ? ' ' : ''
  return `${lead}${mentionToken} `
}

/** 草稿投影选择器（Session 标准 props 的 `useInput` 结构子集）。 */
export type DraftSelectorHook = (selector: (state: { readonly draft: string }) => string) => string | null

/** 宿主没给 `useInput` 时的兜底：读不到草稿 = 决策层只会追加，永不整框替换。 */
const EMPTY_DRAFT_HOOK: DraftSelectorHook = () => null

/** 从会话页签 props 安全订阅可选 `useInput` 的当前草稿文本（零强转，供状态/图谱/证据页共用）。 */
export function useOptionalDraft(props: { readonly useInput?: DraftSelectorHook | undefined }): string | null {
  const hook = typeof props.useInput === 'function' ? props.useInput : EMPTY_DRAFT_HOOK
  return hook(state => state.draft)
}

/** 「填入草稿」需要的最小输入面（从页签体注入，便于单测）。 */
export interface DraftPrefillOptions<Span = never> {
  readonly inputActions: {
    captureInsertion(): Span
    insertText(text: string, span: Span): boolean
    setDraft(text: string): void
  } | undefined
  readonly useInput: DraftSelectorHook | undefined
  readonly isFullscreen: boolean
  readonly toggleFullscreen: (() => void) | undefined
}

/** 预填状态与动作（非受控：本 hook 自持 `prefilledCopy`）。 */
export interface DraftPrefill {
  readonly prefilledCopy: string | null
  readonly prefillDraft: (copyText: string) => void
  /** 文档重新载入时忘掉上次副本（否则会误判「整框等于上次预填」）。 */
  readonly resetPrefill: () => void
}

/**
 * 通过唯一经审查草稿插入咽喉写入输入框（`captureInsertion + insertText`），避免各页签绕过 prefill 直接裸调 `.insertText()`（BUG-712）。
 */
export function insertDraftText<Span>(
  inputActions: {
    captureInsertion(): Span
    insertText(text: string, span: Span): boolean
  } | undefined,
  text: string,
): boolean {
  if (inputActions === undefined) return false
  const span = inputActions.captureInsertion()
  return inputActions.insertText(text, span)
}

/**
 * 「填入草稿」的非破坏性执行器（BUG-640 的组件侧）。
 * 决策归 `prefillActionOf`；这里只做「替换 / 追加 / 跳过」的落地与状态回报。
 * @param options - 输入动作、草稿读取、全屏态与退全屏动作。
 * @returns 上次预填副本（供 UI 判断按钮态）与执行器。
 */
export function useDraftPrefill<Span = never>(options: DraftPrefillOptions<Span>): DraftPrefill {
  const [prefilledCopy, setPrefilledCopy] = useState<string | null>(null)
  const draftHook = options.useInput ?? EMPTY_DRAFT_HOOK
  const currentDraft = draftHook(state => state.draft)
  const effectivePrefilledCopy = currentDraft !== null
    && (currentDraft.trimEnd() === '' || (prefilledCopy !== null && !currentDraft.includes(prefilledCopy.trimEnd())))
    ? null
    : prefilledCopy
  const { inputActions, isFullscreen, toggleFullscreen } = options
  const resetPrefill = useCallback((): void => { setPrefilledCopy(null) }, [])
  const prefillDraft = useCallback((copyText: string): void => {
    if (inputActions === undefined) return
    const action = prefillActionOf({ currentDraft, prefilledCopy, copyText })
    if (action === 'skip') return
    if (action === 'replace') {
      inputActions.setDraft(copyText)
      if (isFullscreen) toggleFullscreen?.()
      setPrefilledCopy(copyText)
      return
    }
    // 追加失败 = 草稿已被改动或提交锁；什么都不做，**不得**回退成 setDraft 抹掉用户全文，且不得提前退出全屏（BUG-699）。
    if (!insertDraftText(inputActions, appendPayloadOf(currentDraft, copyText))) return
    if (isFullscreen) toggleFullscreen?.()
    setPrefilledCopy(copyText)
  }, [inputActions, isFullscreen, toggleFullscreen, currentDraft, prefilledCopy])
  return { prefilledCopy: effectivePrefilledCopy, prefillDraft, resetPrefill }
}
