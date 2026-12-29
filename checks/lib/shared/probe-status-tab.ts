// checks/lib/shared/probe-status-tab.ts —— 「点哪个按钮才算打开研究状态页签」的纯判据（cdp-probe 的 DOM 规则核心）。
//
// 页面侧只读 DOM（evaluate 取按钮签名与 data 钩子），选谁/判绿的决定留在本纯函数里——BUG-021
import { fieldOf } from './unknown-readers.ts'
const TITLE_SPAN_CHARS = 80
export interface StatusTabButton {
  tag?: string
  label: string
  title: string
  guideEntry: string | null
  testId?: string | null
}
function stringListOf(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : [value]
  const out: string[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item !== '') out.push(item)
  }
  return out
}
function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}
interface ButtonView {
  i: number
  title: unknown
  guideEntry: unknown
  testId: unknown
}
function titlesOf(views: readonly ButtonView[]): string[] {
  const out: string[] = []
  for (const view of views) {
    if (typeof view.title === 'string' && view.title !== '') out.push(view.title)
  }
  return out
}
export interface PickStatusTabInput {
  buttons?: readonly unknown[] | undefined
  title?: unknown
  entry?: unknown
  testId?: unknown
}
export interface PickStatusTabResult {
  pickedIndex: number | null
  reason: 'guide-entry-id' | 'guide-testid' | 'guide-entry' | 'title-span' | 'not-found'
  title?: string | undefined
  candidateTitles: string[]
}
export function pickStatusTab({ buttons, title, entry, testId }: PickStatusTabInput): PickStatusTabResult {
  const list: readonly unknown[] = Array.isArray(buttons) ? buttons : []
  const titles = stringListOf(title)
  const testIds = stringListOf(testId)
  const views: ButtonView[] = list.map((b, i) => ({
    i,
    title: fieldOf(b, 'title'),
    guideEntry: fieldOf(b, 'guideEntry'),
    testId: fieldOf(b, 'testId'),
  }))
  const withGuide = views.filter(b => b.guideEntry !== null && b.guideEntry !== undefined)
  if (typeof entry === 'string' && entry !== '') {
    const idHit = withGuide.find(b => b.guideEntry === entry)
    if (idHit !== undefined) {
      return {
        pickedIndex: idHit.i,
        reason: 'guide-entry-id',
        title: stringOrUndefined(idHit.title),
        candidateTitles: titlesOf(withGuide),
      }
    }
  }
  if (testIds.length > 0) {
    const testIdHit = views.find(b => typeof b.testId === 'string' && testIds.includes(b.testId))
    if (testIdHit !== undefined) {
      return {
        pickedIndex: testIdHit.i,
        reason: 'guide-testid',
        title: stringOrUndefined(testIdHit.title),
        candidateTitles: titlesOf(views),
      }
    }
  }
  const guideHit = withGuide.find(b => titles.some(t => exactTitle(b.title, t)))
  if (guideHit !== undefined) {
    return {
      pickedIndex: guideHit.i,
      reason: 'guide-entry',
      title: stringOrUndefined(guideHit.title),
      candidateTitles: titlesOf(withGuide),
    }
  }
  const anyHit = views.find(b => titles.some(t => exactTitle(b.title, t)))
  if (anyHit !== undefined) {
    return {
      pickedIndex: anyHit.i,
      reason: 'title-span',
      title: stringOrUndefined(anyHit.title),
      candidateTitles: titlesOf(views),
    }
  }
  return { pickedIndex: null, reason: 'not-found', candidateTitles: titlesOf(withGuide) }
}
function exactTitle(spanText: unknown, title: unknown): boolean {
  if (typeof spanText !== 'string') return false
  if (spanText.length === 0 || spanText.length > TITLE_SPAN_CHARS) return false
  return spanText === title
}
export interface StatusPaneDom {
  tabBodies?: readonly unknown[]
}
export function statusPaneOpened({ tabBodies }: StatusPaneDom): boolean {
  return Array.isArray(tabBodies) && tabBodies.some(t => typeof t === 'string' && t.length > 0)
}
/** `nextStatusPaneAction` 入参（BUG-441 可重入状态机的单步输入）。 */
export interface NextStatusPaneActionInput {
  expanded: unknown
  currentSession: unknown
  clickedSession: unknown
  buttons?: readonly unknown[] | undefined
  tabBodies?: readonly unknown[] | undefined
  title?: unknown
  entry?: unknown
  testId?: unknown
}
export type StatusPaneAction =
  | { action: 'done' }
  | { action: 'expand' }
  | { action: 'click-tab'; index: number; reason: string; title?: string | undefined }
  | { action: 'wait' }
/**
 * 右栏状态页签打开状态机的单步决策（BUG-441：可重入）。
 * 启动期 `ensureProductWorkspace` 会异步切换会话，新会话右栏恢复折叠态；
 * 将「未展开→展开」「同会话未点胶囊→点胶囊」「页签体出现目标标题→完成」收进同一个
 * 状态转移，避免双阶段循环退出展开阶段后被 mid-boot 切会话打成 statusPaneOpen=false。
 * @param input 状态机输入
 */
export function nextStatusPaneAction({
  expanded,
  currentSession,
  clickedSession,
  buttons,
  tabBodies,
  title,
  entry,
  testId,
}: NextStatusPaneActionInput): StatusPaneAction {
  const titles = stringListOf(title)
  if (Array.isArray(tabBodies) && tabBodies.some(t => typeof t === 'string' && titles.some(item => t.includes(item)))) {
    return { action: 'done' }
  }
  if (typeof expanded !== 'boolean' || !expanded) {
    return { action: 'expand' }
  }
  const pick = pickStatusTab({ buttons, title: titles, entry, testId })
  if (pick.pickedIndex !== null && (clickedSession === null || clickedSession !== currentSession)) {
    return {
      action: 'click-tab',
      index: pick.pickedIndex,
      reason: pick.reason,
      ...(pick.title === undefined ? {} : { title: pick.title }),
    }
  }
  return { action: 'wait' }
}
