// checks/lib/shared/probe-status-tab.ts —— 「点哪个按钮才算打开研究状态页签」的纯判据（cdp-probe 的 DOM 规则核心）。
//
// 为什么抽出来（2026-10-19，run-driver 落地时实测的**假阳**）：cdp-probe 旧版这样找页签——
//   Array.from(document.querySelectorAll('button')).find(x => (x.textContent ?? '').includes('研究状态'))
// vendor 右栏页签胶囊的 DOM 是「标题 span + 描述 span」（ui-sidebar-right GuideBody 的
// `<span data-title>研究状态</span><span data-description>研究 run 的步骤…</span>`），按钮的
// textContent = 「研究状态研究 run 的步骤、等待与证据状态」——`includes('研究状态')` 本该命中。
// 真正的缺陷在**时序**：`openStatusPane` 点完「Open right sidebar」只等 1.5s 就查按钮，右栏
// 未完成挂载时查不到 → `statusPaneOpen=false`；而**不开会话时**右栏仍是 Guide 空态（页签胶囊
// 在场）与开过会话时**右栏已被会话页占位**（页签胶囊不在顶层按钮表里）两种形态不同——
// 旧判据把后者读成"页签坏了"，把前者里的**会话正文**里出现的「研究状态」字样读成"页签开了"
// （探针 `paneText()` 取 `body.innerText.indexOf('研究状态')`——会话正文提到这个词就假阳）。
//
// 判据拆两半，本文件管"该点谁 + 怎么判开没开"：
//   · 页签身份 = 带 `data-sidebar-right-guide-entry` 的按钮上的**稳定 id**（research-status /
//     research-graph）；界面语言只改变标题文本，不改变 id——选谁按 id，标题只做断言；
//   · 页签体 = `[data-sidebar-right-tab]` 元素的文本（vendor 稳定的 data 钩子，不用哈希类名）。
// 页面侧只读 DOM（evaluate 取按钮签名与 data 钩子），选谁/判绿的决定留在本纯函数里——BUG-021
// 的 `probe-send-target` 同款分层：判据可被 keyless 测试常驻钉住。
//
// 消费方 = probes/browser/cdp-probe.ts（`--open-status`）、tools/channel/run-driver.ts（浏览器面 verdict）。

/** 页签按钮签名里允许出现的最长子串：标题 span 的精确文本。 */
const TITLE_SPAN_CHARS = 80

/** 页面读到的按钮签名（页面 evaluate 的只读投影；字段按运行时形态防御读取）。 */
export interface StatusTabButton {
  tag?: string
  label: string
  title: string
  guideEntry: string | null
  testId?: string | null
}

/** 宽松记录视图：页面只读表是 evaluate 产物，按对象形态防御取字段。 */
type LooseRecord = { readonly [key: string]: unknown }

/** unknown → 可读记录；非对象（含数组）→ null。 */
function asLooseRecord(value: unknown): LooseRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as LooseRecord : null
}

/** 取记录字段；非对象或字段缺席 → undefined（不抛）。 */
function fieldOf(value: unknown, key: string): unknown {
  const record = asLooseRecord(value)
  return record === null ? undefined : record[key]
}

/** 字符串候选归一：单串或数组 → 去空串/非字符串后的列表。 */
function stringListOf(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : [value]
  const out: string[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item !== '') out.push(item)
  }
  return out
}

/** 可选字符串：非字符串 → undefined（保留原值形态给 title 断言）。 */
function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

/** 按钮表的标准化视图（保留原始下标：页面按同一下标点击）。 */
interface ButtonView {
  i: number
  title: unknown
  guideEntry: unknown
  testId: unknown
}

/** 候选标题列表（只保留字符串形态；DOM 里标题 span 就是文本）。 */
function titlesOf(views: readonly ButtonView[]): string[] {
  const out: string[] = []
  for (const view of views) {
    if (typeof view.title === 'string' && view.title !== '') out.push(view.title)
  }
  return out
}

/** `pickStatusTab` 入参：`buttons` 是页面只读表，`title` 为本地化候选，`entry` 为稳定 guide-entry id。 */
export interface PickStatusTabInput {
  buttons?: readonly unknown[] | undefined
  title?: unknown
  entry?: unknown
  testId?: unknown
}

/** `pickStatusTab` 结论：`pickedIndex` = 按钮表下标（页面按同一下标点击）；null 时 reason 说明为什么没点。 */
export interface PickStatusTabResult {
  pickedIndex: number | null
  reason: 'guide-entry-id' | 'guide-testid' | 'guide-entry' | 'title-span' | 'not-found'
  title?: string | undefined
  candidateTitles: string[]
}

/**
 * 从页面读到的按钮表里选页签胶囊（含 V5.5 ResearchGuideTab 替换槽主按钮）。
 * @param input 页面只读表与目标页签参数（title 本地化候选；entry 为稳定 guide-entry id；testId 为引导页替换按钮的 data-testid）。
 */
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
  // 身份优先：guide-entry id 与界面语言无关（2026-11-05 实测：headless 浏览器 locale = en-US，
  // 标题变 'Research Status'，按中文标题选会假红）。标题只用于断言，不用于选谁。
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
  // V5.5 ResearchGuideTab（sidebar.right.tab.guide 替换槽）用稳定 data-testid 主按钮打开状态页签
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
  // 次选：带 vendor guide-entry 钩子的胶囊按本地化标题精确命中（右栏 Guide 空态的标准形态）
  const guideHit = withGuide.find(b => titles.some(t => exactTitle(b.title, t)))
  if (guideHit !== undefined) {
    return {
      pickedIndex: guideHit.i,
      reason: 'guide-entry',
      title: stringOrUndefined(guideHit.title),
      candidateTitles: titlesOf(withGuide),
    }
  }
  // 退化：页签胶囊已渲染在别处（右栏已被会话页占位）——在**所有**按钮里按标题 span 精确匹配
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

/** 标题精确匹配：按钮内**标题 span** 逐字等于目标（不拿 textContent 整串 includes——描述串入即漂移）。 */
function exactTitle(spanText: unknown, title: unknown): boolean {
  if (typeof spanText !== 'string') return false
  // 逐字相等（不 trim：标题 span 的前后空白本身就是"不是同一个标题"的信号——trim 会让
  // '研究状态 ' 命中 '研究状态'，那正是本判据要拒绝的近似形态）
  if (spanText.length === 0 || spanText.length > TITLE_SPAN_CHARS) return false
  return spanText === title
}

/** `statusPaneOpened` 入参：页面只读表（页签体文本来自 `[data-sidebar-right-tab]`）。 */
export interface StatusPaneDom {
  tabBodies?: readonly unknown[]
}

/**
 * 页签是否真的打开了（正文来自 `[data-sidebar-right-tab]` 的文本，不来自会话正文）。
 * 只认「页签体在场」这一条：页签体文本可以是空占位（"本会话尚未绑定研究 run"也是合法面），
 * 内容断言归调用方（`--expect-face` / run-driver 的 verdict）。
 * @param dom 页面只读表
 */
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

/** 单步决策：done / expand / click-tab / wait。 */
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
