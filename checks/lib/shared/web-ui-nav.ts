// web-ui-nav.ts — 观察面侧栏 UI 导航共享件——**唯一正本**（冒烟/驱动/探针脚本的浏览器侧栏会话定位）。
//
//   · data-row-key 锚（session:<id> / workspace:<name> 行键）：UI 的权威行标识（BUG-034 行键
import { basename } from 'node:path'
/** 侧栏候选分组名（折叠态逐组展开的目标序；组随会话 cwd 走——BUG-002 清扫轮实证：
 *  老 ad-hoc 会话在 harness-home 组，不在 research-workspace）。两消费方共用同一份。 */
const productWorkspace = process.env.DEEP_RESEARCH_WORKSPACE
const productGroupTitle = typeof productWorkspace === 'string' && productWorkspace !== '' ? `Deep Research — ${basename(productWorkspace)}` : null
const DEFAULT_GROUP_TITLE = productGroupTitle ?? 'research-workspace'
export const SIDEBAR_GROUP_CANDIDATES = [
  ...(productGroupTitle === null ? [] : [productGroupTitle]),
  'research-workspace', 'harness-home', 'Ungrouped', 'rehearsal-workspace',
]
export const SHOW_MORE_SESSIONS_PATTERN = 'Show \\d+ more sessions|展开其余 \\d+ 个会话'
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
export interface NavLocator {
  first(): NavLocator
  nth(index: number): NavLocator
  count(): Promise<number>
  isVisible(options?: { timeout?: number }): Promise<boolean>
  getAttribute(name: string): Promise<string | null>
  boundingBox(): Promise<{ x: number, y: number, width: number, height: number } | null>
  click(options?: { force?: boolean, timeout?: number }): Promise<void>
  textContent(): Promise<string | null>
  filter(options: { hasText: string | RegExp }): NavLocator
}
export interface NavPage {
  locator(selector: string): NavLocator
  getByText(text: string | RegExp): NavLocator
  getByRole(role: string, options?: { name?: string | RegExp }): NavLocator
  evaluate<Arg, Result>(pageFunction: (arg: Arg) => Result, arg: Arg): Promise<Result>
  evaluate<Result>(pageFunction: () => Result): Promise<Result>
  waitForTimeout(ms: number): Promise<void>
}
function shortestOf(partial: Array<{ el: NavLocator, len: number }>): NavLocator | null {
  const first = partial.sort((a, b) => a.len - b.len)[0]
  return first === undefined ? null : first.el
}
export function sessionRowById(page: Pick<NavPage, 'locator'>, sessionId: string): NavLocator {
  return page.locator(`[data-row-key="session:${sessionId}"]`)
}
export function sessionRowsByLabel(page: Pick<NavPage, 'locator'>, text: string | RegExp): NavLocator {
  return page.locator('[data-row-key^="session:"]').filter({ hasText: text })
}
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
async function showMoreOnce(page: NavPage, { clickTimeoutMs = 4_000, settleMs = 1_500 }: { clickTimeoutMs?: number, settleMs?: number } = {}): Promise<boolean> {
  const more = page.getByText(new RegExp(SHOW_MORE_SESSIONS_PATTERN)).first()
  if (!(await more.isVisible({ timeout: 1_500 }).catch(() => false))) return false
  await more.click({ timeout: clickTimeoutMs }).catch(() => {})
  await page.waitForTimeout(settleMs)
  return true
}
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
export interface SessionNavOptions {
  groupTitle?: string | null
  sweepAttempts?: number
  showMoreRounds?: number
  clickTimeoutMs?: number
  searchSettleMs?: number
  activateTimeoutMs?: number
  groups?: readonly string[]
  timeoutMs?: number
}
export interface OpenSessionResult {
  found: boolean
  opened: boolean
  via: string
  reason?: string
  tried: string[]
}
export type SessionRevealVia = 'direct' | 'named-group' | 'sweep' | 'show-more'
export interface SessionRevealResult {
  row: NavLocator
  via: SessionRevealVia
}
export async function revealSessionRow(page: NavPage, sessionId: string, opts: SessionNavOptions = {}): Promise<SessionRevealResult | null> {
  const { groupTitle = DEFAULT_GROUP_TITLE, sweepAttempts = 300, showMoreRounds = 40 } = opts
  const row = page.locator(`[data-row-key="session:${sessionId}"]`)
  const visible = async () => (await row.count().catch(() => 0)) > 0
    && await row.first().isVisible().catch(() => false)
  if (await visible()) return { row: row.first(), via: 'direct' }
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
      if (before > 0 && after < before) { await el.click({ timeout: 8_000 }).catch(() => {}); await page.waitForTimeout(2_000) }
      break
    }
    if (await visible()) return { row: row.first(), via: 'named-group' }
  }
  for (let attempt = 0; attempt < sweepAttempts; attempt++) {
    if (await visible()) return { row: row.first(), via: 'sweep' }
    if (!(await expandOneCollapsedSection(page))) break
  }
  for (let round = 0; round < showMoreRounds; round++) {
    if (await visible()) return { row: row.first(), via: 'show-more' }
    if (!(await showMoreOnce(page))) break
  }
  return await visible() ? { row: row.first(), via: 'show-more' } : null
}
export async function clickRowByText(page: NavPage, text: string, opts: SessionNavOptions = {}): Promise<boolean> {
  const { showMoreRounds = 60, searchSettleMs = 2500 } = opts
  const scan = async (): Promise<boolean> => {
    let exact: NavLocator | null = null
    const partial: Array<{ el: NavLocator, len: number }> = []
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
  for (let round = 0; round < showMoreRounds; round++) {
    if (!(await showMoreOnce(page, { settleMs: 1_800 }))) break
    if (await scan()) return true
  }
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
    }
  }
  return { found: false, opened: false, via: 'miss', tried }
}
export const PREVIEW_NOTICE_HEADING = 'Preview Notice|预览版说明'
export const PREVIEW_NOTICE_CONTINUE = ['Continue', '继续', '我知道了', 'Got it']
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
  // 0.3.0：Preview Notice 走共享 Modal，标题是带装饰子节点的 h2；只认「叶子文本」会漏，
  // 但 role=dialog 的 aria-label 仍精确等于标题（zh: 预览版说明 / en: Preview Notice）。
  const headingDialog = Array.from(document.querySelectorAll('[role="dialog"][aria-label]'))
    .some((el) => heading.test(el.getAttribute('aria-label') ?? '') && visible(el));
  const present = headingLeaf || headingDialog;
  if (!present) return { present: false, clicked: false };
  const btn = Array.from(document.querySelectorAll('button')).find((b) => labels.includes((b.textContent ?? '').trim()));
  if (btn === undefined) return { present: true, clicked: false };
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  return { present: true, clicked: true };
})()`
export async function dismissPreviewNotice(page: NavPage): Promise<'absent' | 'unknown' | 'dismissed' | 'stuck'> {
  const present = () => page.evaluate((headingSource) => {
    const heading = new RegExp(headingSource)
    const leaves = Array.from(document.querySelectorAll('div,span,h1,h2,strong'))
    return leaves.some((el) => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'
        && el.children.length === 0 && heading.test(el.textContent.trim())
    }) || Array.from(document.querySelectorAll('[role="dialog"][aria-label]')).some((el) => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'
        && heading.test(el.getAttribute('aria-label') ?? '')
    })
  }, PREVIEW_NOTICE_HEADING).catch(() => false)
  const cont = page.getByRole('button', { name: new RegExp(`^(${PREVIEW_NOTICE_CONTINUE.join('|')})$`) }).first()
  let visible = await present()
  if (!visible) {
    const deadline = Date.now() + 5_000
    while (!visible && Date.now() < deadline) {
      await page.waitForTimeout(100)
      visible = await present()
    }
    if (!visible) return await cont.isVisible().catch(() => false) ? 'unknown' : 'absent'
  }
  if (await cont.isVisible().catch(() => false)) {
    await cont.click({ timeout: 6_000 }).catch(() => {})
    await page.waitForTimeout(1_500)
  }
  return (await present()) ? 'stuck' : 'dismissed'
}
export const TAB_TEXT: { [K in 'status' | 'statusPending' | 'config' | 'graph' | 'final']: RegExp } & Record<string, RegExp | undefined> = {
  status: /研究状态|Research Status|Status/,
  statusPending: /(?:研究)?状态 · (?:⏳ 等你拍板|待拍板)|(?:Research Status · ⏳ Waiting for you|Status · (?:Needs input|Input))/,
  config: /研究配置|Research Config/,
  graph: /研究图谱|Research Graph/,
  final: /终稿|Final report|Report/,
}
export function tabTitleIndex(text: string, key: string): number {
  const pattern = TAB_TEXT[key]
  if (pattern === undefined) throw new Error(`tabTitleIndex: 未知页签 ${key}`)
  const match = pattern.exec(text)
  return match === null ? -1 : match.index
}
