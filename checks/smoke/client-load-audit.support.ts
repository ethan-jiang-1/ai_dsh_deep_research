// client-load-audit.support.ts — client-load 真浏览器的物理几何、活 DOM 选择器命中、移动端抽屉、活 DOM 对比度与焦点环可达性审计。
import { renderDeckHtml } from '../../packages/deep-research-pack/src/lib/run/deck-html.ts'
import type { BriefDocument } from '../../packages/deep-research-pack/src/lib/run/brief-schema.ts'
import {
  evaluateContrastIssues,
  evaluateInteractiveReachability,
  evaluateLiveDomContrastSamples,
  evaluateOverflowIssues,
  evaluatePopoverInViewport,
  evaluateSelectorHits,
} from '../lib/harness/viewport-geometry.ts'
import {
  auditFocusRingReachability,
  auditMobileSidebarDrawerWith,
  type SupportPage,
} from './client-load-resilience.support.ts'
import { fieldOf } from '../lib/shared/unknown-readers.ts'

/** 步骤记账回调（ok = 断言通过；info = 补充证据）。 */
export type AuditStep = (ok: boolean, label: string, info?: string) => void

/** 等待钩子（显式时序信号；不是固定 sleep 判据）。 */
export type AuditWait = (ms: number) => Promise<void>

/** Playwright Locator 的最小结构（本件只用到这些成员；真实 Locator 结构满足）。 */
export interface AuditLocator {
  first(): AuditLocator
  isVisible(options?: { timeout?: number }): Promise<boolean>
  click(options?: { timeout?: number }): Promise<unknown>
  waitFor(options?: { state?: 'attached' | 'detached' | 'visible' | 'hidden'; timeout?: number }): Promise<unknown>
  count(): Promise<number>
  innerText(): Promise<string>
  getAttribute(name: string): Promise<string | null>
  locator(selector: string): AuditLocator
}

/** Playwright Page 的最小结构（本件只用到这些成员；真实 Page 结构满足）。 */
export interface AuditPage {
  addInitScript(script: string): Promise<unknown>
  evaluate<Arg, Result>(pageFunction: (arg: Arg) => Result, arg: Arg): Promise<Result>
  evaluate<Result>(pageFunction: () => Result): Promise<Result>
  locator(selector: string): AuditLocator
  getByRole(role: string, options?: { name?: string | RegExp }): AuditLocator
  getByTestId(testId: string): AuditLocator
  keyboard: { press(key: string): Promise<unknown> }
  setViewportSize(size: { width: number; height: number }): Promise<void>
  viewportSize(): { width: number; height: number } | null
  setContent(html: string, options?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle' }): Promise<void>
  emulateMedia(options: { media?: 'screen' | 'print' | null; colorScheme?: 'light' | 'dark' | 'no-preference' | null }): Promise<void>
  close(): Promise<void>
}

/** 只做浏览器内采集（`evaluate`）的页面面：SupportPage / AuditPage 均结构满足。 */
export interface EvaluatePage {
  evaluate<Arg, Result>(pageFunction: (arg: Arg) => Result, arg: Arg): Promise<Result>
}

/** Playwright Browser 的最小结构（本件只用到 newPage）。 */
export interface AuditBrowser {
  newPage(): Promise<AuditPage>
}

/** 取对象列表字段（非数组 → 空表）。 */
function listFieldOf(value: unknown, key: string): readonly unknown[] {
  const raw = fieldOf(value, key)
  return Array.isArray(raw) ? raw : []
}

/**
 * 审计宿主 CSS 覆盖选择器在当前活 DOM 中至少命中 1 个节点，拦截上游包裹层变更造成的静默失效。
 */
export async function auditSelectorHits(
  page: EvaluatePage,
  sceneName: string,
  selectors: readonly string[],
  step: AuditStep,
): Promise<void> {
  const counts = await page.evaluate((sels: readonly string[]) => {
    const out: Record<string, number> = {}
    for (const s of sels) out[s] = document.querySelectorAll(s).length
    return out
  }, [...selectors])
  const issues = evaluateSelectorHits(selectors, counts)
  step(issues.length === 0, `${sceneName} 宿主覆盖选择器活 DOM 命中（>=1 节点）`, issues[0] ?? `${selectors.length}/${selectors.length} 命中`)
}

/**
 * 审计容器内的通用水平溢出、窄视口右缘裁切、压扁控件与 elementFromPoint 点击可达性。
 */
export async function auditDomGeometry(
  page: EvaluatePage,
  scopeSelector: string,
  label: string,
  step: AuditStep,
): Promise<void> {
  const raw = await page.evaluate((sel: string) => {
    const classNameText = (n: Element): string => {
      const c = n.getAttribute('class')
      return c === null ? '' : c.split(/\s+/)[0] ?? ''
    }
    const root = document.querySelector(sel)
    if (root === null) return null
    const rootRect = root.getBoundingClientRect()
    const containers = []
    const rootCs = getComputedStyle(root)
    containers.push({
      label: sel,
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      overflowX: rootCs.overflowX,
      textOverflow: rootCs.textOverflow,
      rectRight: rootRect.right,
      containerRight: Math.max(rootRect.right, window.innerWidth),
    })
    for (const nodeEl of root.querySelectorAll('*')) {
      const cs = getComputedStyle(nodeEl)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      if (nodeEl.clientWidth === 0 && nodeEl.clientHeight === 0) continue
      const r = nodeEl.getBoundingClientRect()
      if (r.width <= 0) continue
      const tag = nodeEl.tagName.toLowerCase()
      const desc = nodeEl.getAttribute('data-testid') ?? `${tag}${nodeEl.className && typeof nodeEl.className === 'string' ? `.${nodeEl.className.split(/\s+/)[0]}` : ''}`
      if (nodeEl.scrollWidth > nodeEl.clientWidth + 2 || r.right > rootRect.right + 2) {
        containers.push({
          label: `${sel}>${desc}`,
          scrollWidth: nodeEl.scrollWidth,
          clientWidth: nodeEl.clientWidth,
          overflowX: cs.overflowX,
          textOverflow: cs.textOverflow,
          rectRight: r.right,
          containerRight: rootRect.right,
        })
      }
    }
    // 被滚动容器裁掉一半的控件（如列表末行）中心点天然落在滚动视口外，不能算「被遮挡」；
    // 只对完整落在各滚动祖先视口内的控件做中心 hit-test（tsx keepNames 门禁误红：移动抽屉末行被 footer 盖住中心）。
    const clippedByScroller = (el: Element): boolean => {
      let p = el.parentElement
      while (p !== null && p !== root) {
        const s = getComputedStyle(p)
        if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && p.clientHeight > 0) {
          const pr = p.getBoundingClientRect()
          const er = el.getBoundingClientRect()
          if (er.top < pr.top - 1 || er.bottom > pr.bottom + 1) return true
        }
        p = p.parentElement
      }
      return false
    }
    const interactive = []
    for (const el of root.querySelectorAll('button, input:not([type="hidden"]), textarea, [role="tab"], [role="menuitem"], [role="treeitem"]')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue
      if (el.getClientRects().length === 0) continue
      if (clippedByScroller(el)) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) continue
      if (r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth) continue
      const cx = Math.min(window.innerWidth - 1, Math.max(0, r.left + r.width / 2))
      const cy = Math.min(window.innerHeight - 1, Math.max(0, r.top + r.height / 2))
      const hit = document.elementFromPoint(cx, cy)
      const hitTestOk = hit !== null && (el.contains(hit) || hit.contains(el))
      const tag = el.tagName.toLowerCase()
      const name = (el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.textContent || tag).replace(/\s+/g, ' ').trim().slice(0, 32)
      interactive.push({
        label: `${tag}[${name}]`,
        tag,
        role: el.getAttribute('role') ?? undefined,
        width: r.width,
        height: r.height,
        hitTestOk,
        hitTargetDesc: hit === null ? 'null' : `${hit.tagName.toLowerCase()}.${classNameText(hit)}`,
        disabled: el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true',
      })
    }
    return { containers, interactive }
  }, scopeSelector)
  if (raw === null) {
    step(false, `${label} 几何巡检容器存在`, `missing ${scopeSelector}`)
    return
  }
  const issues = [...evaluateOverflowIssues(raw.containers), ...evaluateInteractiveReachability(raw.interactive)]
  step(issues.length === 0, `${label} 通用物理几何与可达性（溢出/压扁/遮挡）`, issues[0] ?? `${raw.interactive.length} controls ok`)
}

/**
 * 审计独立导出 HTML 简报在暗色系统主题 + `@media print` 下的白纸对比度底线（BUG-671）。
 */
export async function auditDeckPrintContrast(activeBrowser: AuditBrowser, step: AuditStep): Promise<void> {
  const printPage = await activeBrowser.newPage()
  try {
    // tsx keepNames 垫片：printPage 是新页面，没有 pinBrowserClock 的 init script（BUG-727）。
    await printPage.addInitScript('globalThis.__name = globalThis.__name || ((fn) => fn)')
    const sampleBrief: BriefDocument = {
      schemaVersion: 1,
      title: 'Print Contrast Smoke',
      subtitle: 'Dark mode print verification (BUG-671)',
      thesis: { headline: 'Verdict', verdict: 'Print must stay high-contrast on white paper.', stance: 'positive' },
      kpis: [{ label: 'Coverage', value: '100%', context: 'verified' }],
      tensions: [{ title: 'Theme', myth: 'Dark root tokens print well', reality: 'Paper is white', impact: 'Must override @media print' }],
      comparisons: [{ title: 'Compare', kind: 'entities', columns: ['Item', 'Score'], rows: [{ name: 'A', metricValue: '99%', barPct: 99, cells: ['A', '99%'] }] }],
      decisions: [{ action: 'Verify print', rationale: 'Readability', triggerToFlip: 'Contrast < 3' }],
      boundaries: { verifiedCount: 1, blindspots: [] },
    }
    await printPage.setContent(renderDeckHtml(sampleBrief), { waitUntil: 'domcontentloaded' })
    // `addInitScript` 不覆盖 `setContent` 的当前文档；在文档里先落一次恒等垫片，避免 tsx keepNames
    // 注入的 `__name(...)` 在 printPage.evaluate 里 ReferenceError（2026-12-09 client-load 红例）。
    await printPage.evaluate(() => {
      if (Reflect.get(globalThis, '__name') === undefined) {
        Reflect.set(globalThis, '__name', (fn: unknown) => fn)
      }
    })
    await printPage.emulateMedia({ media: 'print', colorScheme: 'dark' })
    const colorSamples = await printPage.evaluate(() => {
      const isTransparent = (bg: string): boolean => !bg || bg === 'transparent'
        || /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*0(?:\.0+)?\s*\)$/i.test(bg)
        || /^color\(\s*srgb\b[^)]*\/\s*0(?:\.0+)?%?\s*\)$/i.test(bg)
      const effectiveBg = (node: Element | null): string => {
        let cur = node
        while (cur) {
          const bg = getComputedStyle(cur).backgroundColor
          if (!isTransparent(bg)) return bg
          cur = cur.parentElement
        }
        return 'rgb(255, 255, 255)'
      }
      const out: Array<{ label: string; color: string; backgroundColor: string }> = []
      for (const el of document.querySelectorAll('h1, h2, p, td, th')) {
        if ((el.textContent || '').trim() === '') continue
        const cs = getComputedStyle(el)
        out.push({
          label: `${el.tagName.toLowerCase()}[${(el.textContent || '').trim().slice(0, 18)}]`,
          color: cs.color,
          backgroundColor: effectiveBg(el),
        })
        if (out.length >= 24) break
      }
      return out
    })
    const contrastIssues = evaluateContrastIssues(colorSamples)
    step(contrastIssues.length === 0, '独立 HTML 简报暗色模式 @media print 对比度底线（BUG-671）', contrastIssues[0] ?? `${colorSamples.length} samples ok`)
  } finally {
    await printPage.close().catch(() => {})
  }
}

/**
 * 审计空白首屏在 390px 与 350px 窄视口下的 V7 退场（零混合偏好条）与 Hero/起题卡物理几何可达性（V7 / BUG-642/657）。
 */
export async function auditBlankHeroNarrowViewports(page: AuditPage, step: AuditStep, wait: AuditWait): Promise<void> {
  const initBlankVp = page.viewportSize() ?? { width: 1280, height: 720 }
  try {
    for (const narrowVp of [{ width: 390, height: 844 }, { width: 350, height: 844 }]) {
      await page.setViewportSize(narrowVp)
      await wait(300)
      const heroNarrow = await page.evaluate(() => {
        if (document.querySelector('[data-testid="deep-research-hero-options"]') !== null) {
          return { ok: false, why: 'retired hero-options leaked' }
        }
        if (document.querySelector('[data-testid="research-inbox"]') !== null) {
          return { ok: false, why: 'retired research-inbox leaked' }
        }
        if (document.querySelector('[data-testid="deep-research-start-recent"]') !== null) {
          return { ok: false, why: 'retired start-recent leaked' }
        }
        if (document.querySelector('[data-testid="deep-research-start-workspace-runs"]') !== null) {
          return { ok: false, why: 'retired start-workspace-runs leaked' }
        }
        if (document.documentElement.scrollWidth > window.innerWidth + 2) {
          return { ok: false, why: `docOverflow=${Math.round(document.documentElement.scrollWidth)}/${window.innerWidth}` }
        }
        const brandEl = document.querySelector('[data-testid="deep-research-hero-brand"]')
        const startEl = document.querySelector('[data-testid="deep-research-start"]')
        const firstTplBtn = document.querySelector('[data-testid^="deep-research-start-template-"]')
        if (brandEl === null || startEl === null || firstTplBtn === null) {
          return {
            ok: false,
            why: `missing hero elements (brand=${brandEl !== null}, start=${startEl !== null}, tpl=${firstTplBtn !== null})`,
          }
        }
        for (const [label, el] of [['brand', brandEl], ['start', startEl]] as const) {
          const r = el.getBoundingClientRect()
          if (r.width <= 0 || r.right > window.innerWidth + 2) {
            return { ok: false, why: `${label} clipped right=${Math.round(r.right)}/${window.innerWidth} w=${Math.round(r.width)}` }
          }
        }
        const tplRect = firstTplBtn.getBoundingClientRect()
        const cx = Math.min(window.innerWidth - 1, Math.max(0, tplRect.left + tplRect.width / 2))
        const cy = Math.min(window.innerHeight - 1, Math.max(0, tplRect.top + tplRect.height / 2))
        const hit = document.elementFromPoint(cx, cy)
        const hitOk = hit !== null && (firstTplBtn.contains(hit) || hit.contains(firstTplBtn))
        const hitDesc = hit === null ? 'null' : `${hit.tagName.toLowerCase()}.${hit.className.slice(0, 24)}`
        const dialog = document.querySelector('[role="dialog"]')
        const dialogText = dialog === null ? 'none' : dialog.textContent.replace(/\s+/g, ' ').slice(0, 60)
        return {
          ok: tplRect.width > 20 && tplRect.right <= window.innerWidth + 2 && hitOk,
          why: `startRight=${Math.round(startEl.getBoundingClientRect().right)}/${window.innerWidth} tplHit=${hitOk} hit=${hitDesc} dialog=${dialogText}`,
        }
      })
      step(heroNarrow.ok, `空白首屏 ${narrowVp.width}×${narrowVp.height} 窄视口 Hero 洁净无右裁切且已退役混合菜单（V7/BUG-642/657）`, heroNarrow.why)
    }
  } finally {
    await page.setViewportSize(initBlankVp)
    await wait(200)
  }
}

/**
 * 审计终稿页签滚动后展开 TOC 目录仍在当前视口内可达（BUG-670）。
 */
export async function auditFinalTocInViewport(page: AuditPage, step: AuditStep, wait: AuditWait): Promise<void> {
  const tocToggle = page.locator('[data-testid="final-toc-toggle"]').first()
  if (!(await tocToggle.isVisible().catch(() => false))) return
  await tocToggle.click({ timeout: 5_000 }).catch(() => {})
  await wait(250)
  const tocEval = await page.evaluate(() => {
    const det = document.querySelector('details[open]')
    if (det === null) return { found: false } as const
    const r = det.getBoundingClientRect()
    return {
      found: true as const,
      rect: { label: 'final-toc', top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height },
      vp: { width: window.innerWidth, height: window.innerHeight },
    }
  })
  const tocIssues = tocEval.found ? evaluatePopoverInViewport(tocEval.rect, tocEval.vp) : ['final-toc 未打开']
  step(tocIssues.length === 0, '终稿滚动后展开目录位于当前视口内（BUG-670）', tocIssues[0] ?? 'in-viewport')
  await tocToggle.click({ timeout: 5_000 }).catch(() => {})
  await wait(150)
}

/**
 * 终稿页签在 `@media print` 下只剩正文：宿主 chrome/工具栏隐藏、右栏占满纸宽。
 * 只靠样式节点计数或源码正则会漏掉「CSS 在、选择器已死」，所以这里用活 DOM 的真实
 * computed style 与几何断言（BUG-733）。
 */
export async function auditFinalPagePrint(page: AuditPage, step: AuditStep, wait: AuditWait): Promise<void> {
  await page.emulateMedia({ media: 'print' })
  try {
    await wait(200)
    const facts = await page.evaluate(() => {
      const stateOf = (selector: string) => {
        const el = document.querySelector(selector)
        if (el === null) return null
        const cs = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return { display: cs.display, visibility: cs.visibility, width: r.width, height: r.height }
      }
      return {
        viewportWidth: window.innerWidth,
        bodyScrollWidth: document.body.scrollWidth,
        textLength: document.body.innerText.trim().length,
        hasFinalRoot: document.querySelector('[data-final-layout]') !== null,
        tabBody: (() => {
          const el = document.querySelector('[data-sidebar-right-panel] div[data-sidebar-right-tab]')
          if (el === null) return null
          const cs = getComputedStyle(el)
          return { overflow: cs.overflow, height: cs.height }
        })(),
        rightPanel: stateOf('[data-sidebar-right-panel]'),
        center: stateOf('[data-conversation-session]'),
        sidebar: stateOf('[data-testid="research-sidebar-shell"]'),
        toolbar: stateOf('[data-testid="final-toolbar"]'),
      }
    })
    const gone = (state: { display: string; visibility: string; width: number; height: number } | null): boolean =>
      state === null || state.display === 'none' || state.visibility === 'hidden' || (state.width === 0 && state.height === 0)
    const issues: string[] = []
    if (!facts.hasFinalRoot) issues.push('终稿根 [data-final-layout] 缺席')
    if (facts.rightPanel === null || gone(facts.rightPanel)) issues.push('右栏 panel 在 print 下不可见')
    else if (facts.rightPanel.width < facts.viewportWidth * 0.95) {
      issues.push(`右栏未占满打印宽度：${Math.round(facts.rightPanel.width)}/${facts.viewportWidth}`)
    }
    if (!gone(facts.toolbar)) issues.push('终稿工具栏未隐藏')
    if (!gone(facts.sidebar)) issues.push('研究侧栏未隐藏')
    if (!gone(facts.center)) issues.push('宿主对话区未隐藏')
    if (facts.bodyScrollWidth > facts.viewportWidth + 2) issues.push(`打印正文横向溢出 ${facts.bodyScrollWidth}/${facts.viewportWidth}`)
    if (facts.textLength < 80) issues.push(`打印正文过短：${facts.textLength}`)
    step(
      issues.length === 0,
      '终稿打印媒体只留正文：宿主 chrome 隐藏且右栏占满打印宽度（BUG-733）',
      issues[0] ?? `panel=${Math.round(facts.rightPanel?.width ?? 0)}/${facts.viewportWidth}`,
    )
    step(
      facts.tabBody !== null && facts.tabBody.overflow === 'visible',
      '终稿 tab body 在 print 下 overflow=visible（BUG-1259）',
      facts.tabBody === null ? 'tab body 缺席' : `overflow=${facts.tabBody.overflow} height=${facts.tabBody.height}`,
    )
  } finally {
    await page.emulateMedia({ media: 'screen' })
    await wait(150)
  }
}

/**
 * 首屏空白会话总审计：宿主覆盖选择器活 DOM 命中 + 390px/350px 窄视口 Hero 偏好入口可达性。
 */
export async function auditBlankHeroScene(
  page: AuditPage,
  selectors: readonly string[],
  step: AuditStep,
  wait: AuditWait,
): Promise<void> {
  const whaleCount = await page.locator('canvas[data-home-whale]').count().catch(() => -1)
  step(whaleCount === 0, '空白首屏无 ui-brand-official PixelWhale 泄漏画布（BUG-690）', `whale=${whaleCount}`)
  await auditSelectorHits(page, 'blank-hero', selectors, step)
  await auditBlankHeroNarrowViewports(page, step, wait)

  // BUG-1258：全局 print 规则只能挂在终稿页签；空白首屏打印必须仍是非空页面且不横向溢出。
  await page.emulateMedia({ media: 'print' })
  try {
    await wait(200)
    const facts = await page.evaluate(() => ({
      textLength: document.body.innerText.trim().length,
      bodyScrollWidth: document.body.scrollWidth,
      viewportWidth: window.innerWidth,
    }))
    step(
      facts.textLength > 0 && facts.bodyScrollWidth <= facts.viewportWidth + 2,
      '非终稿空白首屏打印非空且无横向溢出（BUG-1258）',
      `text=${facts.textLength} scroll=${facts.bodyScrollWidth}/${facts.viewportWidth}`,
    )
  } finally {
    await page.emulateMedia({ media: 'screen' })
    await wait(150)
  }
}

/**
 * 终稿页签物理扩展审计：TOC 视口可达性（BUG-670）与暗色 `@media print` 对比度（BUG-671）。
 */
export async function auditFinalTocAndPrint(
  page: AuditPage,
  activeBrowser: AuditBrowser,
  step: AuditStep,
  wait: AuditWait,
): Promise<void> {
  await auditFinalTocInViewport(page, step, wait)
  await auditFinalPagePrint(page, step, wait)
  await auditDeckPrintContrast(activeBrowser, step)
}

/**
 * 审计方法库页面覆盖选择器命中率及 1280×720 / 1024×600 / 480×800 三视口物理几何。
 */
export async function auditMethodLibraryViewports(
  page: AuditPage,
  selectors: readonly string[],
  step: AuditStep,
  wait: AuditWait,
): Promise<void> {
  await page.locator('[data-method-library-row]').first().waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {})
  await auditSelectorHits(page, 'method-library', selectors, step)
  const hubHeaderAudit = await page.evaluate(() => {
    const scope = document.querySelector<HTMLElement>('[data-testid="hub-workspace-scope"]')
    const switchBtn = scope?.querySelector<HTMLButtonElement>('button') ?? null
    const whiteSpace = switchBtn === null ? '' : getComputedStyle(switchBtn).whiteSpace
    let lineRects = -1
    if (switchBtn !== null) {
      const textNode = [...switchBtn.childNodes].find(n => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '')
      if (textNode !== undefined) {
        const range = document.createRange()
        range.selectNodeContents(textNode)
        lineRects = range.getClientRects().length
      }
    }
    const innerTitleDup = [...document.querySelectorAll('[data-method-library] strong')]
      .some(el => /^(方法库|Method Library)$/.test(el.textContent.trim()))
    return {
      hasScope: scope !== null,
      hasSwitchBtn: switchBtn !== null,
      whiteSpace,
      lineRects,
      innerTitleDup,
    }
  })
  step(
    hubHeaderAudit.hasScope
      && hubHeaderAudit.hasSwitchBtn
      && hubHeaderAudit.whiteSpace === 'nowrap'
      && hubHeaderAudit.lineRects === 1
      && !hubHeaderAudit.innerTitleDup,
    'Wave 1 #04：方法库顶栏「切换工作区」单行不折行且内层不重复渲染「方法库」标题',
    `ws=${hubHeaderAudit.whiteSpace} rects=${hubHeaderAudit.lineRects} dup=${hubHeaderAudit.innerTitleDup}`,
  )
  const initVp = page.viewportSize() ?? { width: 1280, height: 720 }
  try {
    await auditDomGeometry(page, '[data-method-library]', 'method-library-1280x720', step)
    await page.setViewportSize({ width: 1024, height: 600 })
    await wait(250)
    await auditDomGeometry(page, '[data-method-library]', 'method-library-1024x600', step)
    await page.setViewportSize({ width: 480, height: 800 })
    await wait(250)
    await auditDomGeometry(page, '[data-method-library]', 'method-library-480x800', step)
  } finally {
    await page.setViewportSize(initVp)
  }
}

/** Settings 弹窗打开结果（`dialog` = 弹窗 locator，供后续收尾断言用）。 */
export interface SettingsDialogHandle {
  opened: boolean
  dialog: AuditLocator
  text: string
}

/**
 * 打开 Settings 弹窗（兼容直开 dialog 钮、账户 menu 下拉项与兜底按钮）。
 */
export async function openSettingsDialog(page: AuditPage): Promise<SettingsDialogHandle> {
  const directSettingsBtn = page.locator('[data-slot="sidebar.settings"] button[aria-haspopup="dialog"]').first()
  const accountMenuBtn = page.locator('[data-slot="sidebar.settings"] button[aria-haspopup="menu"]').first()
  if (await directSettingsBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await directSettingsBtn.click({ timeout: 5_000 }).catch(() => {})
  } else if (await accountMenuBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await accountMenuBtn.click({ timeout: 5_000 }).catch(() => {})
    const menuSettingsItem = page.getByRole('menuitem', { name: /^(设置|Settings)/i }).first()
    if (await menuSettingsItem.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await menuSettingsItem.click({ timeout: 5_000 }).catch(() => {})
    }
  } else {
    const fallbackBtn = page.getByRole('button', { name: /^(设置|Settings)$/i }).first()
    if (await fallbackBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await fallbackBtn.click({ timeout: 5_000 }).catch(() => {})
    }
  }
  const dialog = page.locator('[data-shortcut-modal="settings"]').first()
  const opened = await dialog.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false)
  const text = opened ? await dialog.innerText().catch(() => '') : ''
  return { opened, dialog, text }
}

/** Host preset 名册条目（零选择器巡检只读这些字段）。 */
export interface HostPresetLike {
  id?: string | undefined
  name?: string | undefined
  broken?: unknown
  isDefault?: boolean | undefined
}

/** 零选择器产品面巡检入参（wait 为可选时序钩子，本巡检不消费）。 */
export interface ZeroPresetAuditOptions {
  hostPresets: readonly HostPresetLike[]
  rolePickerIssues: (names: readonly unknown[]) => string[]
  rpc?: ((base: string, cookie: string, endpoint: string, args: unknown) => Promise<unknown>) | undefined
  base?: string | undefined
  cookie?: string | undefined
  step: AuditStep
  wait?: AuditWait | undefined
}

/**
 * 零选择器产品面巡检：Host preset 名册健康、全新未污染零写入、Hero 零角色选择器、Settings 移除「Agent 预设」且「插件列表」无裸 key。
 */
export async function auditZeroPresetSurface(page: AuditPage, opts: ZeroPresetAuditOptions): Promise<void> {
  // opts 形状见函数注释：wait 为可选时序钩子，本巡检不依赖固定 sleep，故不消费。
  const { hostPresets, rolePickerIssues, rpc, base, cookie, step } = opts
  const roleIssues = rolePickerIssues(hostPresets.map(p => p.name ?? p.id))
  const brokenPresets = hostPresets.filter(p => p.broken !== undefined)
    .map(p => `${p.id}:${typeof p.broken === 'string' ? p.broken : JSON.stringify(p.broken) || ''}`)
  const defaultPreset = hostPresets.find(p => p.isDefault)?.id ?? null
  step(
    roleIssues.length === 0 && brokenPresets.length === 0 && defaultPreset === 'lead',
    'Host preset 名册健康（4 研究角色 + Method Editor 零 broken，default=lead）',
    roleIssues.concat(brokenPresets).join('；') || `count=${hostPresets.length} default=${defaultPreset}`,
  )

  if (rpc && base && cookie) {
    const desc0 = await rpc(base, cookie, 'settings/describe', {})
    const ns0 = listFieldOf(desc0, 'namespaces').find(n => fieldOf(n, 'ns') === 'agent-preset-registry')
    const initialSelected = fieldOf(fieldOf(ns0, 'user'), 'selectedDefault') ?? fieldOf(fieldOf(ns0, 'value'), 'selectedDefault')
    step(
      ns0 !== undefined && initialSelected === undefined,
      '全新态 agent-preset-registry selectedDefault 保持缺席（零额外写盘）',
      `selectedDefault=${String(initialSelected)}`,
    )
  }

  const seatCount = await page.locator('[class*="seatLabel"]').count().catch(() => -1)
  const heroPresetText = await page.locator('[data-slot="conversation.hero.agentPreset"]').innerText().catch(() => '')
  step(
    seatCount === 0 && heroPresetText.trim() === '',
    '首页空白会话零角色选择器（Hero 行不渲染 AgentPresetSeat）',
    `seatCount=${seatCount} text=${JSON.stringify(heroPresetText)}`,
  )
  const goalBarCount = await page.locator('[data-goal-bar], [data-testid="goal-bar"]').count().catch(() => -1)
  const openInAppCount = await page.getByRole('button', { name: /Open in|在.*打开/i }).count().catch(() => -1)
  step(
    goalBarCount === 0 && openInAppCount === 0,
    'V5.5 出厂面收口：首页零 GoalBar、零 Open-in-App 工程入口',
    `goal=${goalBarCount} openInApp=${openInAppCount}`,
  )

  const modelTrigger = page.locator('button[aria-haspopup="menu"][aria-label*="选择模型"], button[aria-haspopup="menu"][aria-label*="Select model"]').first()
  const modelTriggerVisible = await modelTrigger.isVisible({ timeout: 3_000 }).catch(() => false)
  if (modelTriggerVisible) {
    await modelTrigger.click({ timeout: 5_000 }).catch(() => {})
    const modelMenu = page.locator('[aria-label="模型与推理等级"], [aria-label="Model and reasoning effort"]').first()
    const modelMenuOpen = await modelMenu.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false)
    const modelMenuRole = modelMenuOpen ? await modelMenu.getAttribute('role').catch(() => '') : ''
    const modelMenuText = modelMenuOpen ? await modelMenu.innerText().catch(() => '') : ''
    const teamToggleCount = modelMenuOpen ? await modelMenu.locator('[role="switch"]').count().catch(() => -1) : -1
    const hasTeamCopy = /智能体团队协作|agent teamwork/i.test(modelMenuText)
    step(
      modelMenuOpen && !hasTeamCopy && teamToggleCount === 0,
      'DSH 0.3.0 模型菜单零智能体团队协作开关暴露（SlotCore priority:-1 遮蔽生效）',
      `open=${modelMenuOpen} role=${modelMenuRole} hasTeamCopy=${hasTeamCopy} switches=${teamToggleCount}`,
    )
    if (modelMenuOpen) {
      await page.keyboard.press('Escape').catch(() => {})
      await modelMenu.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
    }
  } else {
    step(false, 'DSH 0.3.0 模型菜单触发器可见（验证 Team 开关遮蔽）', 'model selector trigger not visible')
  }

  const sessionPanelCount = await page.evaluate(() => ({
    toggles: document.querySelectorAll('[data-session-panel-toggle]').length,
    panels: document.querySelectorAll('[data-session-panel]').length,
  }))
  step(
    sessionPanelCount.toggles === 0 && sessionPanelCount.panels === 0,
    'Wave 1 #02：对话顶栏「隐藏会话面板」（ui-session-panel）已禁用且活 DOM 零残留',
    `toggles=${sessionPanelCount.toggles} panels=${sessionPanelCount.panels}`,
  )

  const { opened: settingsOpen, dialog: settingsDialog, text: settingsText } = await openSettingsDialog(page)
  step(settingsOpen, 'Settings 弹窗可打开（验证 V5.5 消费级双项设置与开发者条目遮蔽）')
  if (!settingsOpen) return
  // 0.3.0：快捷键编辑并入通用设置的「交互与快捷键」分组，ui-shortcuts 禁用后该分组标题仍由
  // ui-settings-general 渲染。标题不是设置页/遮蔽条目：先从文案里剔除这个已知分组标题，
  // 仍禁止任何残留的快捷键设置页或快捷键编辑控件（如 Restore all defaults / Edit shortcut for）。
  const settingsTextForLeak = settingsText
    .replace(/交互与快捷键/g, '')
    .replace(/Interaction and shortcuts/gi, '')
  const forbiddenNavs = [
    /Agent 预设|Agent presets/i,
    /内置插件|Built-in plugins/i,
    /个性化推荐|Personalized recommendations/i,
    /快捷键|Shortcuts/i,
    /Edit shortcut for|修改.*快捷键|Restore all defaults|恢复全部默认/i,
    /Session Log|会话日志/i,
    /打开配置文件|Open configuration/i,
    /显示代码工作视图|Show coding view|Developer tools/i,
  ].filter(re => re.test(settingsTextForLeak))
  const hasGeneral = /通用设置|General/i.test(settingsText)
  const hasModels = /模型|Models/i.test(settingsText)
  step(
    hasGeneral && hasModels && forbiddenNavs.length === 0,
    'Settings 仅保留消费级设置（通用设置 + 模型），零开发者/工程页签与遮蔽条目',
    `general=${hasGeneral} models=${hasModels} leaked=${forbiddenNavs.map(String).join(',') || 'none'}`,
  )
  await page.keyboard.press('Escape').catch(() => {})
  await settingsDialog.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
}

/**
 * 审计 V5.5 决策 C1（ContextMeter 零可见暴露）与纯默认自动态 composer 胶囊静默隐藏。
 * @param requireMatch 有真实轮次统计的种子会话必须实际命中活 DOM 节点（防选择器漂移假绿）。
 */
export async function auditContextMeterAndAutoDefaults(
  page: AuditPage,
  contextMeterSelectors: readonly string[],
  step: AuditStep,
  requireMatch = false,
): Promise<void> {
  const cmAudit = await page.evaluate((sels: readonly string[]) => {
    const matched = sels.reduce((n, s) => n + document.querySelectorAll(s).length, 0)
    const visibleMeters = [...document.querySelectorAll('button[aria-haspopup="dialog"][aria-label*="上下文已用"], button[aria-haspopup="dialog"][aria-label*="of context used"]')]
      .filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0).length
    return { matched, visibleMeters }
  }, [...contextMeterSelectors])
  step(
    cmAudit.visibleMeters === 0 && (!requireMatch || cmAudit.matched >= 1),
    'V5.5 决策 C1：输入框下方 ContextMeter 零可见暴露（且活 DOM 命中非零）',
    `matched=${cmAudit.matched} visible=${cmAudit.visibleMeters} requireMatch=${requireMatch}`,
  )
  const autoDefaultsCount = await page.getByTestId('deep-research-defaults').count().catch(() => -1)
  step(autoDefaultsCount === 0, 'V5.5 纯默认自动态下 composer 项目默认胶囊保持静默隐藏', `count=${autoDefaultsCount}`)
}

/** 工作台「研究打法与偏好」巡检入参。 */
export interface HubMethodsAuditOptions {
  workspacePath: string
  seed: string | null
  methodSelectors: readonly string[]
  waitForJsonFile: (path: string, predicate: (value: Record<string, unknown>) => boolean) => Promise<unknown>
  step: AuditStep
  wait: AuditWait
}

/**
 * 审计方案 A 全幅「方法库」三视口几何 + 红框全局「开题默认」弹窗写盘往返。
 */
export async function auditHubMethodsTab(
  page: AuditPage,
  { workspacePath, seed, methodSelectors, waitForJsonFile, step, wait }: HubMethodsAuditOptions,
): Promise<void> {
  const nodePath = await import('node:path')
  const libRoot = page.locator('[data-method-library]').first()
  const libVisible = await libRoot.waitFor({ state: 'visible', timeout: 6_000 }).then(() => true).catch(() => false)
  const builtinTab = page.locator('#method-library-segment-builtin').first()
  const builtinVisible = await builtinTab.waitFor({ state: 'visible', timeout: 6_000 }).then(() => true).catch(() => false)
  step(libVisible && builtinVisible, '全幅「方法库」主面板直达并渲染内置参考（无二级 Tab）')
  if (libVisible) await auditMethodLibraryViewports(page, methodSelectors, step, wait)

  // 从左栏红框全局「开题默认」按钮拉起唯一 DefaultsModal 并验写盘往返
  const sidebarDefaultsBtn = page.locator('[data-testid="research-sidebar-defaults"]').first()
  const defaultsBtnOk = await sidebarDefaultsBtn.isVisible({ timeout: 5_000 }).catch(() => false)
  step(defaultsBtnOk, '左栏红框「开题默认」入口按钮在场')
  if (defaultsBtnOk) {
    await sidebarDefaultsBtn.click({ timeout: 5_000 }).catch(() => {})
    const defaultsModal = await page.locator('[data-testid="defaults-modal"]').first().waitFor({ state: 'visible', timeout: 6_000 }).then(() => true).catch(() => false)
    step(defaultsModal, '左栏「开题默认」弹出全局 DefaultsModal 面板')
    if (defaultsModal) {
      await auditDomGeometry(page, '[data-testid="defaults-panel"]', 'defaults-panel', step)
      if (seed !== null) {
        const defaultsFile = nodePath.join(workspacePath, 'research-defaults.json')
        const depth = page.getByTestId('defaults-depth').first()
        const deepTab = depth.locator('#defaults-depth-deep').first()
        await deepTab.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {})
        await deepTab.click({ timeout: 5_000 }).catch(() => {})
        step((await waitForJsonFile(defaultsFile, v => v.effort === 'deep' && v.revision === 1)) !== null, '开题默认 UI → Host /research-defaults 真实写盘（effort=deep）')
        const autoTab = depth.locator('#defaults-depth-auto').first()
        await autoTab.click({ timeout: 5_000 }).catch(() => {})
        const cleared = await waitForJsonFile(defaultsFile, v => v.effort === undefined && v.revision === 2)
        step(cleared !== null && !JSON.stringify(cleared).includes('"auto"'), '开题默认 unset 恢复自动且无 auto sentinel')
      }
      await page.locator('[data-testid="defaults-modal-close"]').first().click({ timeout: 5_000 }).catch(() => {})
      await page.locator('[data-testid="defaults-modal"]').first().waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
    }
  }
}

/**
 * 审计 390×844 移动端窄屏下研究侧栏抽屉的物理溢出与控件可达性（BUG-720）。
 */
export async function auditMobileSidebarDrawer(page: SupportPage, step: AuditStep, wait: AuditWait): Promise<void> {
  await auditMobileSidebarDrawerWith(page, '[data-testid="research-sidebar-shell"]', auditDomGeometry, step, wait)
}

/**
 * 审计活 DOM 容器在当前皮肤下的真实文字前景/背景对比度（防 BUG-724 主题/混色崩溃）。
 * 沿祖先链合成半透明背景（保证 `color-mix` / tint 卡片读到真实底色）。
 */
export async function auditLiveDomContrast(
  page: EvaluatePage,
  scopeSelector: string,
  label: string,
  step: AuditStep,
): Promise<void> {
  const raw = await page.evaluate((sel: string) => {
    const scope = document.querySelector(sel)
    if (scope === null) return null
    const bodyBg = getComputedStyle(document.body).backgroundColor || 'rgb(255, 255, 255)'
    const out: Array<{ label: string; color: string; bgLayers: string[]; bodyBg: string }> = []
    for (const el of scope.querySelectorAll('*')) {
      const hasDirectText = [...el.childNodes].some(n => n.nodeType === 3 && (n.nodeValue ?? '').trim().length > 0)
      if (!hasDirectText) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.5) continue
      if (el.closest('button[disabled], [aria-disabled="true"]')) continue
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= window.innerHeight) continue
      const bgLayers: string[] = []
      let cur: Element | null = el
      while (cur !== null) {
        const bg = getComputedStyle(cur).backgroundColor
        // 透明/无色背景不参与合成。谓词内联：本回调在浏览器上下文执行，无法复用模块级助手。
        const transparent = bg === '' || bg === 'transparent'
          || /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*0(?:\.0+)?\s*\)$/i.test(bg)
          || /^color\(\s*srgb\b[^)]*\/\s*0(?:\.0+)?%?\s*\)$/i.test(bg)
        if (!transparent) {
          bgLayers.push(bg)
        }
        cur = cur.parentElement
      }
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20)
      out.push({ label: `${el.tagName.toLowerCase()}[${txt}]`, color: cs.color, bgLayers, bodyBg })
      if (out.length >= 28) break
    }
    return out
  }, scopeSelector)

  if (raw === null) {
    step(false, `${label} 活 DOM 对比度采样容器存在`, `missing ${scopeSelector}`)
    return
  }
  if (raw.length === 0) {
    step(false, `${label} 活 DOM 对比度底线（≥3.0）`, `0 text samples found inside ${scopeSelector}`)
    return
  }
  const { sampleCount, issues } = evaluateLiveDomContrastSamples(raw)
  step(issues.length === 0, `${label} 活 DOM 对比度底线（≥3.0）`, issues[0] ?? `${sampleCount} samples ok`)
}

/**
 * 组合审计活跃驾驶舱面板的通用物理几何、活 DOM 对比度与焦点可达性（BUG-723/724）。
 */
export async function auditActiveCockpitGeometry(
  page: SupportPage,
  scopeSelector: string,
  label: string,
  step: AuditStep,
): Promise<void> {
  await auditDomGeometry(page, scopeSelector, label, step)
  await auditLiveDomContrast(page, scopeSelector, label, step)
  await auditFocusRingReachability(page, scopeSelector, label, step)
}
