// client-load-audit.support.mjs — client-load 真浏览器的物理几何、活 DOM 选择器命中与打印对比度审计支撑件（smoke 层，keyless）。
import { renderDeckHtml } from '../../packages/deep-research-pack/src/lib/run/deck-html.ts'
import {
  evaluateContrastIssues,
  evaluateInteractiveReachability,
  evaluateOverflowIssues,
  evaluatePopoverInViewport,
  evaluateSelectorHits,
} from '../lib/harness/viewport-geometry.mjs'

/**
 * 审计宿主 CSS 覆盖选择器在当前活 DOM 中至少命中 1 个节点，拦截上游包裹层变更造成的静默失效。
 * @param {any} page
 * @param {string} sceneName
 * @param {readonly string[]} selectors
 * @param {(ok: boolean, label: string, info?: string) => void} step
 */
export async function auditSelectorHits(page, sceneName, selectors, step) {
  const counts = await page.evaluate((/** @type {readonly string[]} */ sels) => {
    /** @type {Record<string, number>} */
    const out = {}
    for (const s of sels) out[s] = document.querySelectorAll(s).length
    return out
  }, [...selectors])
  const issues = evaluateSelectorHits(selectors, counts)
  step(issues.length === 0, `${sceneName} 宿主覆盖选择器活 DOM 命中（>=1 节点）`, issues[0] ?? `${selectors.length}/${selectors.length} 命中`)
}

/**
 * 审计容器内的通用水平溢出、窄视口右缘裁切、压扁控件与 elementFromPoint 点击可达性。
 * @param {any} page
 * @param {string} scopeSelector
 * @param {string} label
 * @param {(ok: boolean, label: string, info?: string) => void} step
 */
export async function auditDomGeometry(page, scopeSelector, label, step) {
  const raw = await page.evaluate((/** @type {string} */ sel) => {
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
    const interactive = []
    for (const el of root.querySelectorAll('button, input:not([type="hidden"]), textarea, [role="tab"], [role="menuitem"], [role="treeitem"]')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue
      if (el.getClientRects().length === 0) continue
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
        hitTargetDesc: hit === null ? 'null' : `${hit.tagName.toLowerCase()}.${String(hit.className ?? '').split(/\s+/)[0]}`,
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
 * @param {any} activeBrowser
 * @param {(ok: boolean, label: string, info?: string) => void} step
 */
export async function auditDeckPrintContrast(activeBrowser, step) {
  const printPage = await activeBrowser.newPage()
  try {
    /** @type {any} */
    const sampleBrief = {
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
    await printPage.emulateMedia({ media: 'print', colorScheme: 'dark' })
    const colorSamples = await printPage.evaluate(() => {
      /** @param {Element | null} node */
      const effectiveBg = (node) => {
        let cur = node
        while (cur) {
          const bg = getComputedStyle(cur).backgroundColor
          if (bg && bg !== 'transparent' && !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)/.test(bg)) return bg
          cur = cur.parentElement
        }
        return 'rgb(255, 255, 255)'
      }
      const out = []
      for (const el of document.querySelectorAll('h1, h2, p, td, th')) {
        if ((el.textContent ?? '').trim() === '') continue
        const cs = getComputedStyle(el)
        out.push({
          label: `${el.tagName.toLowerCase()}[${(el.textContent ?? '').trim().slice(0, 18)}]`,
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
 * 审计空白首屏 Hero 偏好入口在 390px 与 350px 窄视口下的无右裁切与点击可达性（BUG-642/657）。
 * @param {any} page
 * @param {(ok: boolean, label: string, info?: string) => void} step
 * @param {(ms: number) => Promise<void>} wait
 */
export async function auditBlankHeroNarrowViewports(page, step, wait) {
  const initBlankVp = page.viewportSize() ?? { width: 1280, height: 720 }
  try {
    for (const narrowVp of [{ width: 390, height: 844 }, { width: 350, height: 844 }]) {
      await page.setViewportSize(narrowVp)
      await wait(300)
      const heroNarrow = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="deep-research-hero-options"]')
        if (el === null) return { ok: false, why: 'hero-options missing' }
        const r = el.getBoundingClientRect()
        const cx = Math.min(window.innerWidth - 1, Math.max(0, r.left + r.width / 2))
        const cy = Math.min(window.innerHeight - 1, Math.max(0, r.top + r.height / 2))
        const hit = document.elementFromPoint(cx, cy)
        const hitOk = hit !== null && (el.contains(hit) || hit.contains(el))
        return { ok: r.width > 20 && r.right <= window.innerWidth + 2 && hitOk, why: `right=${Math.round(r.right)}/${window.innerWidth} hit=${hitOk}` }
      })
      step(heroNarrow.ok, `空白首屏 ${narrowVp.width}×${narrowVp.height} 窄视口 Hero 偏好入口无右裁切且可达（BUG-642/657）`, heroNarrow.why)
    }
  } finally {
    await page.setViewportSize(initBlankVp)
    await wait(200)
  }
}

/**
 * 审计终稿页签滚动后展开 TOC 目录仍在当前视口内可达（BUG-670）。
 * @param {any} page
 * @param {(ok: boolean, label: string, info?: string) => void} step
 * @param {(ms: number) => Promise<void>} wait
 */
export async function auditFinalTocInViewport(page, step, wait) {
  const tocToggle = page.locator('[data-testid="final-toc-toggle"]').first()
  if (!(await tocToggle.isVisible().catch(() => false))) return
  await tocToggle.click({ timeout: 5_000 }).catch(() => {})
  await wait(250)
  const tocEval = await page.evaluate(() => {
    const det = document.querySelector('details[open]')
    if (det === null) return { found: /** @type {const} */ (false) }
    const r = det.getBoundingClientRect()
    return {
      found: /** @type {const} */ (true),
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
 * 首屏空白会话总审计：宿主覆盖选择器活 DOM 命中 + 390px/350px 窄视口 Hero 偏好入口可达性。
 * @param {any} page
 * @param {readonly string[]} selectors
 * @param {(ok: boolean, label: string, info?: string) => void} step
 * @param {(ms: number) => Promise<void>} wait
 */
export async function auditBlankHeroScene(page, selectors, step, wait) {
  await auditSelectorHits(page, 'blank-hero', selectors, step)
  await auditBlankHeroNarrowViewports(page, step, wait)
}

/**
 * 终稿页签物理扩展审计：TOC 视口可达性（BUG-670）与暗色 `@media print` 对比度（BUG-671）。
 * @param {any} page
 * @param {any} activeBrowser
 * @param {(ok: boolean, label: string, info?: string) => void} step
 * @param {(ms: number) => Promise<void>} wait
 */
export async function auditFinalTocAndPrint(page, activeBrowser, step, wait) {
  await auditFinalTocInViewport(page, step, wait)
  await auditDeckPrintContrast(activeBrowser, step)
}

/**
 * 审计方法库页面覆盖选择器命中率及 1280×720 / 1024×600 / 480×800 三视口物理几何。
 * @param {any} page
 * @param {readonly string[]} selectors
 * @param {(ok: boolean, label: string, info?: string) => void} step
 * @param {(ms: number) => Promise<void>} wait
 */
export async function auditMethodLibraryViewports(page, selectors, step, wait) {
  await page.locator('[data-method-library-row]').first().waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {})
  await auditSelectorHits(page, 'method-library', selectors, step)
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
