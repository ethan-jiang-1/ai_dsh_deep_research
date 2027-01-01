// web-ui-nav.ts — 观察面侧栏 UI 导航共享件——**唯一正本**（冒烟/驱动/探针脚本的浏览器侧栏会话定位）。
//
// 正本地位与策略裁决（2026-10-21 收拢，六维卫生评审维度2 M2）：侧栏会话定位此前跨 6 文件
// 3 风格——本 lib 只被部分采用：client-load.entry import 的同时自持 clickRowByText /
// openSessionByRowKey 私有版；hitl-answer 自持行键扫描/折叠展开/搜索兜底一套；
// 明写分叉理由改走 data-row-key；cdp-probe 另有 CDP evaluate 版「Show N more」点击；
// client-hitl.entry 还在 class 扫行。两套选择器策略各有实红教训，裁决如下：
//   · 类名锚（span[class*='_root_'] + 左栏 x<256 版面约束）：2026-10-13 从两份逐字副本收敛
//     而来，但 vendor 换版类名漂移即**静默失效**（ 分叉实录：0.2.1-rc.2 上按类名
//     找分组行够不着，data-row-key 契约才稳）——例外正是本 lib 旧 expandGroup 的实现。
//   · data-row-key 锚（session:<id> / workspace:<name> 行键）：UI 的权威行标识（BUG-034 行键
//     直开、hitl-answer 行键复核 分叉三处实证）；盲点 = **搜索结果不带行键**
//     （2026-10-18 实测），搜索兜底必须按文本点。
// 裁决：**data-row-key 主锚**；类名扫描降级为兜底（vendor 行键缺席的旧形态）；「Show N more」
// 逐层与「Search sessions」搜索为懒渲染/深列表的标准兜底层。全部消费方从本件取策略。
//
// CDP 边界：cdp-probe 走裸 CDP evaluate（handle.evaluate 字符串形态，无法共用 Playwright
// Page 鸭子类型接口）——保留薄 CDP 适配层，但选择器策略从本 lib 取：纯常量
// SHOW_MORE_SESSIONS_PATTERN（regex source 字符串）供其 evaluate 字符串插值消费。
//
import { basename } from 'node:path'

// 零依赖：page 按 Playwright Page 鸭子类型使用，不 import playwright——lib 面保持
// keyless-闭包友好（tests/layering 闭包图不因本模块引入浏览器依赖）；真浏览器证据
// 仍归消费方冒烟档（client-load.entry / ）。

/** 侧栏候选分组名（折叠态逐组展开的目标序；组随会话 cwd 走——BUG-002 清扫轮实证：
 *  老 ad-hoc 会话在 harness-home 组，不在 research-workspace）。两消费方共用同一份。 */
const productWorkspace = process.env.DEEP_RESEARCH_WORKSPACE
const productGroupTitle = typeof productWorkspace === 'string' && productWorkspace !== '' ? `Deep Research — ${basename(productWorkspace)}` : null
const DEFAULT_GROUP_TITLE = productGroupTitle ?? 'research-workspace'
export const SIDEBAR_GROUP_CANDIDATES = [
  ...(productGroupTitle === null ? [] : [productGroupTitle]),
  'research-workspace', 'harness-home', 'Ungrouped', 'rehearsal-workspace',
]

/** 「Show N more sessions」按钮文本模式（regex source 字符串，**不是 RegExp 实例**：
 *  CDP 消费方要把这个模式插进 evaluate 字符串，JSON.stringify(RegExp) 会丢 source；
 *  Playwright 消费方 new RegExp(SHOW_MORE_SESSIONS_PATTERN) 等价。唯一正本——vendor 换
 *  文案只改这一处，各消费方一起跟。keyless 钉 = tests/cockpit/lib/method-library/library-fold.spec.ts。 */
export const SHOW_MORE_SESSIONS_PATTERN = 'Show \\d+ more sessions|展开其余 \\d+ 个会话'

/** catch 到的任意 throw 值 → 诊断文本。 */
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** Playwright Locator 的最小结构面（本件只用到这些成员；真实 Locator 满足）。 */
export interface NavLocator {
  first(): NavLocator
  nth(index: number): NavLocator
  locator(selector: string): NavLocator
  count(): Promise<number>
  isVisible(options?: { timeout?: number }): Promise<boolean>
  getAttribute(name: string): Promise<string | null>
  boundingBox(): Promise<{ x: number, y: number, width: number, height: number } | null>
  click(options?: { force?: boolean, timeout?: number }): Promise<void>
  textContent(): Promise<string | null>
  filter(options: { hasText: string | RegExp }): NavLocator
}

/** Playwright Page 的最小结构面（本件只用到这些成员；真实 Page 满足）。 */
export interface NavPage {
  locator(selector: string): NavLocator
  getByText(text: string | RegExp): NavLocator
  getByRole(role: string, options?: { name?: string | RegExp }): NavLocator
  evaluate<Arg, Result>(pageFunction: (arg: Arg) => Result, arg: Arg): Promise<Result>
  evaluate<Result>(pageFunction: () => Result): Promise<Result>
  waitForTimeout(ms: number): Promise<void>
}

/** 同名候选里取最短文本者（并列保持原序——稳定排序）；无候选 → null。 */
function shortestOf(partial: Array<{ el: NavLocator, len: number }>): NavLocator | null {
  const first = partial.sort((a, b) => a.len - b.len)[0]
  return first === undefined ? null : first.el
}

// ── 行键定位原语（data-row-key 主锚）──────────────────────────────────────────────

/** 会话行定位器（主锚：`data-row-key="session:<id>"` 是 UI 的权威行标识——按 id 直达，
 *  不经文本启发式；标题重名/子串撞车的实红教训见 openSessionById 头注）。 */
export function sessionRowById(page: Pick<NavPage, 'locator'>, sessionId: string): NavLocator {
  return page.locator(`[data-row-key="session:${sessionId}"]`)
}

async function visibleSessionRow(page: Pick<NavPage, 'locator'>, sessionId: string): Promise<NavLocator | null> {
  const row = sessionRowById(page, sessionId)
  return (await row.count().catch(() => 0)) > 0 && await row.first().isVisible().catch(() => false) ? row.first() : null
}

/** 会话行就绪等待的选项（默认给浏览器冷启动留出余量，不用固定 sleep 猜）。 */
export interface SessionRowWaitOptions {
  readonly timeoutMs?: number
  readonly pollMs?: number
}

/**
 * 等目标会话行真正可见；行键主锚，不走类名启发式。超时返回 null，由调用方继续走
 * 具名组展开/搜索兜底与诊断，不把「还没渲染」直接判成「会话不在范围」。
 */
export async function waitForSessionRow(
  page: Pick<NavPage, 'locator' | 'waitForTimeout'>,
  sessionId: string,
  { timeoutMs = 15_000, pollMs = 250 }: SessionRowWaitOptions = {},
): Promise<NavLocator | null> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const visible = await visibleSessionRow(page, sessionId)
    if (visible !== null) return visible
    if (Date.now() >= deadline) return null
    await page.waitForTimeout(pollMs)
  }
}

/** 侧栏当前是否有任一可见 session 行；用于区分「列表未就绪」与「目标不在范围」。 */
export async function anySessionRowVisible(page: Pick<NavPage, 'locator'>): Promise<boolean> {
  const rows = page.locator('[data-row-key^="session:"]')
  const count = await rows.count().catch(() => 0)
  for (let i = 0; i < Math.min(count, 300); i += 1) {
    if (await rows.nth(i).isVisible().catch(() => false)) return true
  }
  return false
}

/** 按文本找会话行（主锚：`[data-row-key^="session:"]` + hasText；text 可以是剥掉 markdown
 *  强调符的标题片段——run 标题常带反引号，原文喂匹配会失效， 实证）。 */
export function sessionRowsByLabel(page: Pick<NavPage, 'locator'>, text: string | RegExp): NavLocator {
  return page.locator('[data-row-key^="session:"]').filter({ hasText: text })
}

/** 逐个展开仍折叠的组行（workspace/overflow 行 `aria-expanded="false"`，只认左栏 x<256）——
 *  目标组名未知时的通用扫展（hitl-answer 原语义）；只点收起的组，无手风琴误伤。
 *  @returns 是否又展开了一组。 */
async function expandOneCollapsedSection(page: NavPage): Promise<boolean> {
  for (const prefix of ['workspace:', 'overflow:']) {
    const rows = page.locator(`[data-row-key^="${prefix}"]`)
    const n = await rows.count().catch(() => 0)
    for (let i = 0; i < Math.min(n, 300); i++) {
      const el = rows.nth(i)
      if (!(await el.isVisible().catch(() => false))) continue
      if (await el.getAttribute('aria-expanded') !== 'false') continue
      const box = await el.boundingBox().catch(() => null)
      if (box === null || box.x >= 256) continue
      await el.click({ timeout: 10_000 }).catch(() => {})
      await page.waitForTimeout(120)
      return true
    }
  }
  return false
}

/** 点一层「Show N more sessions」（深列表分页：dev home 累积 250+ 会话、目标可埋 8 层——
 *  2026-10-10 实测）。按钮在 → 点 + 稳定窗 → true；不在 → false。 */
async function showMoreOnce(page: NavPage, { clickTimeoutMs = 4_000, settleMs = 1_500 }: { clickTimeoutMs?: number, settleMs?: number } = {}): Promise<boolean> {
  const more = page.getByText(new RegExp(SHOW_MORE_SESSIONS_PATTERN)).first()
  if (!(await more.isVisible({ timeout: 1_500 }).catch(() => false))) return false
  await more.click({ timeout: clickTimeoutMs }).catch(() => {})
  await page.waitForTimeout(settleMs)
  return true
}

/**
 * 展开侧栏指定折叠组：**data-row-key 主锚**（`[data-row-key^="workspace:"]` 行 hasText 组名
 * → 点，点击后等稳定窗； 的 expandWorkspace 分叉实现升正本）；行键扫不到时降级
 * 类名扫描（`span[class*="_root_"]` 前缀匹配——2026-10-13 收敛版，vendor 行键缺席的旧形态
 * 兜底）。找不到返回 false。点击落空容忍（catch 吞）与原两份一致——调用方靠后续断言/谓词
 * 判成败，不靠本函数报错。
 * @param page Playwright Page（鸭子类型）。
 * @param groupTitle 目标组名。
 * @param opts.settleMs 点击后稳定窗（默认 2s = client-load.entry 原值；→ 3s）。
 */
export async function expandGroup(page: NavPage, groupTitle: string, { settleMs = 2_000 }: { settleMs?: number } = {}): Promise<boolean> {
  const wsRows = page.locator('[data-row-key^="workspace:"]')
  const n = await wsRows.count().catch(() => 0)
  for (let i = 0; i < n; i++) {
    const el = wsRows.nth(i)
    const text = (await el.textContent().catch(() => null)) ?? ''
    if (!text.includes(groupTitle)) continue
    if (!(await el.isVisible().catch(() => false))) continue
    await el.click({ timeout: 8_000 }).catch(() => {})
    await page.waitForTimeout(settleMs)
    return true
  }
  const rows = page.locator('span[class*="_root_"]')
  const m = await rows.count().catch(() => 0)
  for (let i = 0; i < Math.min(m, 300); i++) {
    const el = rows.nth(i)
    if (!(await el.isVisible().catch(() => false))) continue
    const box = await el.boundingBox().catch(() => null)
    if (box === null || box.x >= 256) continue
    const text = ((await el.textContent().catch(() => null)) ?? '').trim()
    if (text.startsWith(groupTitle) && !text.includes('New Session')) {
      await el.click({ timeout: 6_000 }).catch(() => {})
      await page.waitForTimeout(settleMs)
      return true
    }
  }
  return false
}

// ── 搜索路径（懒渲染兜底——BUG-035 的权威路径）────────────────────────────────────

/**
 * 向**已打开**的搜索面板输入（受控输入用 native setter + input 事件——execCommand 不触发
 * 受控更新）；输入后等稳定窗。与 searchSessionByTitle 的分工：本函数只打字不开面板——
 * 多关键词逐个试的消费方（ 的 frag 轮）开一次面板后反复调用，避免重复点开
 * 面板按钮（该按钮疑似开关，重复点击可能把面板收起）。
 */
export async function typeIntoSessionSearch(page: NavPage, text: string, { settleMs = 2500 }: { settleMs?: number } = {}): Promise<void> {
  await page.evaluate((t) => {
    const i = Array.from(document.querySelectorAll('input')).find(x => x.getBoundingClientRect().width > 0)
    if (i === undefined) return
    const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
    descriptor?.set?.call(i, t)
    i.dispatchEvent(new Event('input', { bubbles: true }))
  }, text)
  await page.waitForTimeout(settleMs)
}

/**
 * 按标题走侧栏**搜索**路径定位会话（2026-10-18 BUG-035 修复的正本）：
 * 侧栏列表是懒渲染的——实测 `research-workspace` 分组行在场，但该组的会话行**根本不在 DOM**
 * （`document.documentElement.outerHTML` 里搜不到目标标题），扫行与逐组展开都够不着；而
 * `Search sessions` 能搜到同一条会话。故搜索是"列表够不着"时的权威路径。
 * @param page - Playwright Page（鸭子类型）。
 * @param title - 目标会话标题（盘侧日志给出的 title）。
 * @param settleMs - 输入后的稳定窗。
 * @returns 搜索面板是否成功打开并输入（不代表一定命中）。
 */
export async function searchSessionByTitle(page: NavPage, title: string, { settleMs = 2500 }: { settleMs?: number } = {}): Promise<boolean> {
  const opened = await page.evaluate(() => {
    const b = document.querySelector('[aria-label="Search sessions"]')
    if (!(b instanceof HTMLElement)) return false
    b.click()
    return true
  })
  if (!opened) return false
  await page.waitForTimeout(1500)
  await typeIntoSessionSearch(page, title, { settleMs })
  return true
}

/**
 * 点搜索结果（**搜索结果不带 `data-row-key`**——2026-10-18 实测：搜索后 `[data-row-key]` 计数 0，
 * 而搜索前列表里是有行键的；故只能按文本点最具体的那个匹配行）。点完由调用方复核
 * "主视图 session id 是否切到目标"（hitl-answer 已有该复核，点错也不代答）。
 * @param page - Playwright Page（鸭子类型）。
 * @param title - 目标会话标题。
 * @param opts.settleMs - 输入后的稳定窗。
 * @returns 是否点到（不代表切换成功）。
 */
export async function clickSearchResultByTitle(page: NavPage, title: string, { settleMs = 2500 }: { settleMs?: number } = {}): Promise<boolean> {
  const clicked = await page.evaluate((t) => {
    const nodes = [...document.querySelectorAll('button,a,div,li,span')]
      .filter(n => n instanceof HTMLElement && n.getClientRects().length > 0 && n.getBoundingClientRect().x < 320)
      .filter(n => n.textContent.trim().includes(t))
      .sort((a, b) => a.textContent.length - b.textContent.length)
    const target = nodes[0]
    if (!(target instanceof HTMLElement)) return false
    target.click()
    return true
  }, title)
  await page.waitForTimeout(settleMs)
  return clicked
}

/**
 * 「扫不到就走搜索」的**策略**判定（纯函数，keyless 可测——浏览器 I/O 无 seam，但这条策略有）。
 * BUG-035 的教训：单路径扫行会把"侧栏懒渲染没列出目标行"误判成"会话不在/实例老化"，
 * 于是重启通道（实测无效）。策略 = 只要还没试过搜索且手上有标题，就必须试。
 * @param obs - foundByScan / foundByExpand / triedSearch / title。
 * @returns 'accept' | 'search' | 'give-up'。
 */
/** `locateSessionStrategy` 的观测入参（各步结果；缺省 = 未做）。 */
export interface SessionLocateObservations {
  foundByScan?: boolean
  foundByExpand?: boolean
  triedSearch?: boolean
  title?: string | null
}

export function locateSessionStrategy(obs: SessionLocateObservations | null | undefined): 'accept' | 'search' | 'give-up' {
  const { foundByScan = false, foundByExpand = false, triedSearch = false, title = null } = obs ?? {}
  if (foundByScan || foundByExpand) return 'accept'
  if (!triedSearch && typeof title === 'string' && title.trim() !== '') return 'search'
  return 'give-up'
}

// ── 定位总入口（消费方收敛面）────────────────────────────────────────────────────

/**
 * 会话定位三入口共享的可选调参（同一 `opts` 对象在入口间透传，各入口只读自己认识的键）。
 * `groups`/`timeoutMs` 是早期签名的遗留键：本模块不读，只为既有调用点保形而留在类型里。
 */
export interface SessionNavOptions {
  /** 具名组展开步的组名（null = 跳过该步）。 */
  groupTitle?: string | null
  /** 通用扫展轮上限。 */
  sweepAttempts?: number
  /** 「Show N more」逐层上限。 */
  showMoreRounds?: number
  /** 点击超时（ms）。 */
  clickTimeoutMs?: number
  /** 搜索输入后的稳定窗（ms）。 */
  searchSettleMs?: number
  /** 选中态复核预算（ms）。 */
  activateTimeoutMs?: number
  /** 早期签名遗留：组候选（本模块不读）。 */
  groups?: readonly string[]
  /** 早期签名遗留：总超时（本模块不读）。 */
  timeoutMs?: number
}

/**
 * 会话行定位核心（**data-row-key 主锚**；只定位不点击不搜索——点击与搜索兜底归
 * openSessionById 与消费方自带复核）：
 *   ① 行键直达：目标行已在 DOM 且可见；
 *   ② 具名组展开：点含 groupTitle（默认 research-workspace——本仓 run 会话的家）的
 *      workspace 行；手风琴回正（点后行数不增反减 = 把已展开的组点收了 → 再点一次）；
 *   ③ 通用扫展：逐个展开仍折叠的组行（aria-expanded，无具名假设——hitl-answer 语义）；
 *   ④ 「Show N more」逐层（openSessionByRowKey 原语义：40 层上限）。
 * @param page - Playwright Page。
 * @param sessionId - 目标会话 id（行键 = `session:<id>`）。
 * @param opts - 见 {@link SessionNavOptions}。
 * @returns `{ row, via }`（via = 'direct'|'named-group'|'sweep'|'show-more'）或 null。
 */
/** `openSessionById` 的结果（`found` = 找到并点了行；`opened` = 选中态已切换）。 */
export interface OpenSessionResult {
  found: boolean
  opened: boolean
  via: string
  reason?: string
  tried: string[]
}

/** 行键定位的命中方式（revealSessionRow / openSessionById 的 `via`）。 */
export type SessionRevealVia = 'direct' | 'named-group' | 'sweep' | 'show-more'

/** `revealSessionRow` 的命中结果：行句柄 + 命中方式。 */
export interface SessionRevealResult {
  row: NavLocator
  via: SessionRevealVia
}

export async function revealSessionRow(page: NavPage, sessionId: string, opts: SessionNavOptions = {}): Promise<SessionRevealResult | null> {
  const { groupTitle = DEFAULT_GROUP_TITLE, sweepAttempts = 300, showMoreRounds = 40 } = opts
  const row = page.locator(`[data-row-key="session:${sessionId}"]`)
  const visible = async () => (await visibleSessionRow(page, sessionId)) !== null
  if (await visible()) return { row: row.first(), via: 'direct' }
  // ② 具名组（手风琴回正——原 openSessionByRowKey 逐字语义：2s 稳定窗 ×2）
  if (groupTitle !== null) {
    const wsRows = page.locator('[data-row-key^="workspace:"]')
    const n = await wsRows.count().catch(() => 0)
    for (let i = 0; i < n; i++) {
      const el = wsRows.nth(i)
      if (!((await el.textContent().catch(() => null)) ?? '').includes(groupTitle)) continue
      const before = await page.locator('[data-row-key^="session:"]').count().catch(() => 0)
      await el.click({ timeout: 8_000 }).catch(() => {})
      await page.waitForTimeout(2_000)
      const after = await page.locator('[data-row-key^="session:"]').count().catch(() => 0)
      // 手风琴：本来展开着的组被点成收起（行数掉）→ 再点一次展开回来
      if (before > 0 && after < before) { await el.click({ timeout: 8_000 }).catch(() => {}); await page.waitForTimeout(2_000) }
      break
    }
    if (await visible()) return { row: row.first(), via: 'named-group' }
  }
  // ③ 通用扫展（aria-expanded——只点收起的组）
  for (let attempt = 0; attempt < sweepAttempts; attempt++) {
    if (await visible()) return { row: row.first(), via: 'sweep' }
    if (!(await expandOneCollapsedSection(page))) break
  }
  // ④ Show N more 逐层
  for (let round = 0; round < showMoreRounds; round++) {
    if (await visible()) return { row: row.first(), via: 'show-more' }
    if (!(await showMoreOnce(page))) break
  }
  return await visible() ? { row: row.first(), via: 'show-more' } : null
}

/**
 * 同名行择取的标题点击（原 client-load.entry 私有 clickRowByText 升正本，2026-10-21 收拢；
 * 返回布尔，签名不变）：扫行 → 「Show N more」逐层 → 搜索后再扫。
 * 扫行 = **行键主锚**（`[data-row-key^="session:"]` 会话行）+ 类名兜底（`span[class*="_root_"]`
 * + 左栏 x<256——vendor 行键缺席的旧形态），同一择取规则：
 *   同名行择取（2026-10-19 实红）：绑定标题「Claude 模型发布线追踪」是「Anthropic Claude
 *   模型发布线追踪」的子串，先撞上后者——点开的是另一场 run。取法 = 全遍历后择一：
 *   完全等优先，否则取最短含子串行，仍并列才按侧栏顺序（新→旧）取首个。
 * 搜索后扫行靠类名兜底命中——**搜索结果不带行键**（2026-10-18 实测）。
 * @returns 是否点到（不代表切换成功——切换复核归调用方）。
 */
export async function clickRowByText(page: NavPage, text: string, opts: SessionNavOptions = {}): Promise<boolean> {
  const { showMoreRounds = 60, searchSettleMs = 2500 } = opts
  const scan = async (): Promise<boolean> => {
    let exact: NavLocator | null = null
    const partial: Array<{ el: NavLocator, len: number }> = []
    // 主锚：会话行（行键）——exact 优先 / 最短含子串；行键行天然只在侧栏（无 x 约束）
    const keyed = page.locator('[data-row-key^="session:"]')
    const kn = await keyed.count().catch(() => 0)
    for (let i = 0; i < Math.min(kn, 300); i++) {
      const el = keyed.nth(i)
      if (!(await el.isVisible().catch(() => false))) continue
      const rowText = ((await el.textContent().catch(() => null)) ?? '').trim()
      if (rowText === text) { exact = el; break }
      if (rowText.includes(text)) partial.push({ el, len: rowText.length })
    }
    let pick = exact ?? shortestOf(partial)
    if (pick !== null) { await pick.click({ timeout: 10_000 }).catch(() => {}); return true }
    // 兜底：类名扫描（旧形态 + 左栏 x<256——中央区同名 class 会抢匹配）
    const rows = page.locator('span[class*="_root_"]')
    const n = await rows.count().catch(() => 0)
    exact = null
    partial.length = 0
    for (let i = 0; i < Math.min(n, 300); i++) {
      const el = rows.nth(i)
      if (!(await el.isVisible().catch(() => false))) continue
      const box = await el.boundingBox().catch(() => null)
      if (box === null || box.x >= 256) continue
      const rowText = ((await el.textContent().catch(() => null)) ?? '').trim()
      if (rowText === text) { exact = el; break }
      if (rowText.includes(text)) partial.push({ el, len: rowText.length })
    }
    pick = exact ?? shortestOf(partial)
    if (pick !== null) { await pick.click({ timeout: 10_000 }).catch(() => {}); return true }
    return false
  }
  if (await scan()) return true
  // 深列表循环展开（2026-10-10 实测：dev home 累积 250+ 会话，目标会话可埋 8 层
  // "Show N more sessions"——单次展开够不着。逐层点开直到目标在场/按钮消失/轮上限；
  // 每层揭示数个会话，1.8s 稳定窗）。探针会话污染的定期清理正本 = 录制器头注。
  for (let round = 0; round < showMoreRounds; round++) {
    if (!(await showMoreOnce(page, { settleMs: 1_800 }))) break
    if (await scan()) return true
  }
  // 仍不可见 → 走「Search sessions」按名字定位（深列表的权威路径；搜索结果不带行键，
  // 由上面的类名兜底扫描命中）
  if (await searchSessionByTitle(page, text, { settleMs: searchSettleMs })) {
    if (await scan()) return true
  }
  return false
}

/**
 * 目标会话定位总入口（**行键主锚**；吸收原 client-load.entry 私有 openSessionByRowKey、
 * hitl-answer 私有 revealTargetRow、旧 openSessionById 三套，2026-10-21 收拢）：
 *   ① revealSessionRow（行键直达 → 具名组展开(手风琴回正) → 通用扫展 → Show N more 逐层）
 *      → 点行 → **复核选中态**；
 *   ② 搜索兜底（title 在手时；懒渲染权威路径——BUG-035）：Search sessions 输入标题 →
 *      行键重试 → 搜索结果按文本点（结果不带行键）；是否真切到目标由调用方复核
 *      （hitl-answer 的 activated() 同款，点错也不代答）。
 * 搜索层门槛 = locateSessionStrategy（纯函数 seam，tests/cockpit/library-fold 钉住）。
 * 为什么行键优先：标题在 dev home 里会重名（「…发布线跟踪」多份），按标题点会打开另一条
 * ——期望侧绑的却是参考对象选的那条，对账因此假红（2026-10-20 实测）；会话 id 是权威标识，
 * `[data-row-key]` 定位不经文本。
 *
 * **点击后复核（fail-loud，2026-11-03 seed spike 实红教训）**：`.click()` 被遮罩拦截时
 * Playwright 抛错，旧实现 `.catch(() => {})` 吞掉后照旧返回 `found: true`——调用方以为会话
 * 打开了，断言却按"上一条会话"判（现场 = 干净 home 的凭据 onboarding 模态盖住主视图：行键点了
 * 但 `aria-selected` 仍停在空会话，marker 全部未命中）。现在点完在 `activateTimeoutMs` 内
 * **等本轮行键真的 `aria-selected="true"`**（与 client-load 的 activeSessionRowKey 同源）；
 * 不成立 → `{ found: true, opened: false, reason }`。`found` 语义保持向后兼容（找到并点了行），
 * 新判据是 `opened`；旧调用方不读它也不改变行为。
 * 展开组/深列表后重试。
 * @param page - Playwright Page。
 * @param sessionId - 目标会话 id（行键 = `session:<id>`）。
 * @param title - 目标标题（给了才走搜索兜底）。
 * @param opts - 见 {@link SessionNavOptions}。
 * @returns `{ found, opened, reason?, via, tried }`（`found` = 找到并点了行；`opened` = 选中态已切换）。
 */
export async function openSessionById(page: NavPage, sessionId: string, title: string | null = null, opts: SessionNavOptions = {}): Promise<OpenSessionResult> {
  const { clickTimeoutMs = 8_000, searchSettleMs = 2500, activateTimeoutMs = 5_000 } = opts
  const tried: string[] = []
  const rowKey = `session:${sessionId}`
  const selected = async () => (await page.locator(`[data-row-key="${rowKey}"][aria-selected="true"]`).count().catch(() => 0)) > 0
  const settle = async (via: string, clickError: unknown): Promise<OpenSessionResult> => {
    if (await selected()) return { found: true, opened: true, via, tried: [...tried, via] }
    for (let waited = 0; waited < activateTimeoutMs; waited += 250) {
      await page.waitForTimeout(250)
      if (await selected()) return { found: true, opened: true, via, tried: [...tried, via] }
    }
    return {
      found: true,
      opened: false,
      via,
      reason: clickError === null ? 'row-click-did-not-select-target' : `row-click-failed: ${messageOf(clickError)}`,
      tried: [...tried, via],
    }
  }
  const reveal = await revealSessionRow(page, sessionId, opts)
  if (reveal !== null) {
    let clickError: unknown = null
    await reveal.row.click({ timeout: clickTimeoutMs }).catch((error: unknown) => { clickError = error })
    return settle(reveal.via, clickError)
  }
  tried.push('reveal')
  if (locateSessionStrategy({ triedSearch: false, title }) === 'search') {
    tried.push('search')
    if (title !== null && await searchSessionByTitle(page, title, { settleMs: searchSettleMs })) {
      const row = page.locator(`[data-row-key="${rowKey}"]`)
      if (await row.count().catch(() => 0) > 0 && await row.first().isVisible().catch(() => false)) {
        let clickError: unknown = null
        await row.first().click({ timeout: clickTimeoutMs }).catch((error: unknown) => { clickError = error })
        return settle('search', clickError)
      }
      // 不再回退“按标题点搜索结果”：标题重名会点到别家（2026-10-21 实红：绑定会话无团队，
      // 却打开 Rerun8 团队会话）。搜索层只认精确 data-row-key；找不到就 miss，由调用方
      // 展开组/深列表后重试。
    }
  }
  return { found: false, opened: false, via: 'miss', tried }
}

// ── 首屏遮罩（Preview Notice）────────────────────────────────────────────────

/** 首屏预告遮罩的标题文本。DSH 版本升级后首次访问必现：全屏 `_mask_` 盖住侧栏与输入框，
 *  不点 Continue 则后续点击全被吞（compat-client-smoke 2026-10 实测注释）。 */
export const PREVIEW_NOTICE_HEADING = 'Preview Notice|预览版说明'

/** 遮罩关闭按钮文案（中英三形态；Continue 同时也是问询卡提交按钮——只在遮罩标题在场时点它，
 *  避免误点 HITL 卡片，见 tools/channel/hitl-answer.ts 的同名教训）。 */
export const PREVIEW_NOTICE_CONTINUE = ['Continue', '继续', '我知道了', 'Got it']

/** CDP evaluate 用的探测器源码（cdp-probe 字符串插值消费；Playwright 消费方下方函数）。
 *  返回 { present, clicked }：present = 遮罩标题在场；clicked = 本次是否点到关闭按钮。 */
export const PREVIEW_NOTICE_PROBE_JS = `(() => {
  const heading = new RegExp(${JSON.stringify(PREVIEW_NOTICE_HEADING)});
  const labels = ${JSON.stringify(PREVIEW_NOTICE_CONTINUE)};
  // 只认**可见**的标题：关闭后的模态节点仍留在 DOM（display:none）——按 DOM 在场判会把
  // 已关闭的遮罩报成 stuck（2026-11-03 本地 seed 实测假报，后续点击其实全部成功）。
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
  };
  const leaves = Array.from(document.querySelectorAll('div,span,h1,h2,strong'));
  const headingLeaf = leaves.some((el) => el.children.length === 0 && heading.test((el.textContent ?? '').trim()) && visible(el));
  // 0.3.0 / OBS-01：Preview Notice 走共享 Modal，中文标题常是带子 span 的非叶子 h2（预览版说明（0.2 版本）），
  // 且对话框可能用 aria-labelledby 而非 aria-label；仅在模态容器内查非叶子 h1/h2/h3、aria-label 与 aria-labelledby。
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).filter(visible);
  const matchedDialog = dialogs.find((el) => {
    const label = el.getAttribute?.('aria-label') ?? '';
    if (heading.test(label)) return true;
    const labelledBy = el.getAttribute?.('aria-labelledby') ?? '';
    if (labelledBy !== '' && typeof document.getElementById === 'function') {
      const refText = labelledBy.split(/\\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
      if (heading.test(refText)) return true;
    }
    if (typeof el.querySelectorAll === 'function') {
      return Array.from(el.querySelectorAll('h1,h2,h3')).some((h) => heading.test((h.textContent ?? '').trim()));
    }
    return false;
  });
  const present = headingLeaf || matchedDialog !== undefined;
  if (!present) return { present: false, clicked: false };
  const pickBtn = (root) => Array.from(root.querySelectorAll('button')).find((b) => labels.includes((b.textContent ?? '').trim()) && visible(b));
  // 命中对话框时仅在其内部找关闭钮，禁止越界点到对话流里的 HITL 同名 Continue/继续 按钮。
  const btn = matchedDialog !== undefined
    ? (typeof matchedDialog.querySelectorAll === 'function' ? pickBtn(matchedDialog) : undefined)
    : pickBtn(document);
  if (btn === undefined) return { present: true, clicked: false };
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  return { present: true, clicked: true };
})()`

/** Playwright 版：关闭首屏遮罩并判定结果。返回 'absent' | 'unknown' | 'dismissed' | 'stuck'。
 *  调用方把 'stuck' 当红（页面被人挡住 = 人看不到交付面）。 */
export type PreviewNoticePage = Pick<NavPage, 'evaluate' | 'locator' | 'waitForTimeout'>

/** 找到含 Preview Notice 标题的可见 dialog/mask；页面级同名按钮不在候选内。 */
export async function previewDialogOf(
  page: Pick<NavPage, 'locator'>,
  headingSource: string = PREVIEW_NOTICE_HEADING,
): Promise<NavLocator | null> {
  const heading = new RegExp(headingSource)
  for (const selector of ['[role="dialog"]', '[aria-modal="true"]', '[class*="_dialog_"]', '[class*="_mask_"]']) {
    const candidates = page.locator(selector).filter({ hasText: heading })
    const count = await candidates.count().catch(() => 0)
    for (let i = 0; i < Math.min(count, 8); i += 1) {
      const candidate = candidates.nth(i)
      if (await candidate.isVisible().catch(() => false)) return candidate
    }
  }
  return null
}

export async function dismissPreviewNotice(page: PreviewNoticePage): Promise<'absent' | 'unknown' | 'dismissed' | 'stuck'> {
  // 注意：page.evaluate 的回调会被 Playwright 按函数源码序列化到浏览器。tsx/esbuild 的
  // keepNames 会给回调内的具名箭头注入 `__name(...)`，浏览器里没有这个 helper → ReferenceError
  // 被下面的 catch 吞成「无模态」。所以可见性判定必须**内联**（不要定义 const visible = ...）。
  const present = () => page.evaluate((headingSource) => {
    const heading = new RegExp(headingSource)
    if (Array.from(document.querySelectorAll('div,span,h1,h2,strong')).some((el) => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'
        && el.children.length === 0 && heading.test(el.textContent.trim())
    })) return true
    return Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).some((el) => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      if (!(r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden')) return false
      if (heading.test(el.getAttribute('aria-label') ?? '')) return true
      const labelledBy = el.getAttribute('aria-labelledby') ?? ''
      if (labelledBy !== '') {
        const refText = labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' ').trim()
        if (heading.test(refText)) return true
      }
      return Array.from(el.querySelectorAll('h1,h2,h3')).some(h => heading.test(h.textContent.trim()))
    })
  }, PREVIEW_NOTICE_HEADING).catch(() => false)
  const labels = new RegExp(`^(${PREVIEW_NOTICE_CONTINUE.join('|')})$`)
  let visible = await present()
  if (!visible) {
    // 宿主在壳层首屏之后才挂 Preview Notice；高负载下它可能晚于调用方到达。给显式标题/Continue
    // 一个有界等待窗口，避免把“还没出现”当成 absent，随后它弹出的 mask 拦截所有点击（2026-12-14
    // 高负载 client-load 实录）。认出 Continue 但标题不在场仍返回 unknown，不猜点击。
    const deadline = Date.now() + 5_000
    // 标题先于按钮可见是常态；高负载下相反（按钮已可点、标题尚未挂上）也已实测。
    // 因此按钮可见只作为最终兜底信号，不能中断等待——否则会提前返回 unknown，
    // 留给后续所有点击一个未被关闭的 mask（2026-12-15 client-load 实测）。
    while (!visible && Date.now() < deadline) {
      await page.waitForTimeout(100)
      visible = await present()
    }
    if (!visible) return await page.locator('button').filter({ hasText: labels }).first().isVisible().catch(() => false) ? 'unknown' : 'absent'
  }
  let dialog = await previewDialogOf(page)
  if (dialog === null) {
    // 标题已出现但 dialog/mask 容器尚未挂上：短暂等容器，不退回页面级按钮（HITL 卡同名按钮）。
    for (let i = 0; i < 10 && dialog === null; i += 1) {
      await page.waitForTimeout(100)
      dialog = await previewDialogOf(page)
    }
  }
  if (dialog === null) return 'unknown'
  const cont = dialog.locator('button').filter({ hasText: labels }).first()
  if (await cont.isVisible().catch(() => false)) {
    await cont.click({ timeout: 6_000 }).catch(() => {})
    await page.waitForTimeout(1_500)
  }
  return (await present()) ? 'stuck' : 'dismissed'
}

// ── 页签标题的中英双语判据（2026-11-03：驾驶舱 chrome 走 locale 后的冒烟基线）──
// 产品标题随 locale 变（zh 是主语言，en 是默认浏览器语言）；冒烟断言不能只认中文，
// 否则 i18n 一改就假红。正文内容不在本表内（研究面板文案仍以中文为主）。
export const TAB_TEXT: { [K in 'status' | 'statusPending' | 'config' | 'graph' | 'final']: RegExp } & Record<string, RegExp | undefined> = {
  status: /研究状态|Research Status|Status/,
  statusPending: /(?:研究)?状态 · (?:⏳ 等你拍板|待拍板)|(?:Research Status · ⏳ Waiting for you|Status · (?:Needs input|Input))/,
  config: /研究配置|Research Config/,
  graph: /研究图谱|Research Graph/,
  final: /终稿|Final report|Report/,
}

/** 文本里页签标题/正文起点（中英任一）；找不到 = -1（调用方决定回落语义）。 */
export function tabTitleIndex(text: string, key: string): number {
  const pattern = TAB_TEXT[key]
  if (pattern === undefined) throw new Error(`tabTitleIndex: 未知页签 ${key}`)
  const match = pattern.exec(text)
  return match === null ? -1 : match.index
}
