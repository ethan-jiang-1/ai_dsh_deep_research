// client-load-audit.support.mjs — client-load 真浏览器的物理几何、活 DOM 选择器命中、移动端抽屉、活 DOM 对比度与焦点环可达性审计。
import { renderDeckHtml } from '../../packages/deep-research-pack/src/lib/run/deck-html.ts'
import {
  contrastRatio,
  evaluateContrastIssues,
  evaluateInteractiveReachability,
  evaluateOverflowIssues,
  evaluatePopoverInViewport,
  evaluateSelectorHits,
  parseRgbColor,
} from '../lib/harness/viewport-geometry.mjs'
import {
  auditFocusRingReachability,
  auditMobileSidebarDrawerWith,
} from './client-load-resilience.support.mjs'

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
  const whaleCount = await page.locator('canvas[data-home-whale]').count().catch(() => -1)
  step(whaleCount === 0, '空白首屏无 ui-brand-official PixelWhale 泄漏画布（BUG-690）', `whale=${whaleCount}`)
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

/**
 * 打开 Settings 弹窗（兼容直开 dialog 钮、账户 menu 下拉项与兜底按钮）。
 * @param {any} page
 * @returns {Promise<{ opened: boolean; dialog: any; text: string }>}
 */
export async function openSettingsDialog(page) {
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

/**
 * 零选择器产品面巡检：Host preset 名册健康、全新未污染零写入、Hero 零角色选择器、Settings 移除「Agent 预设」且「插件列表」无裸 key。
 * @param {any} page
 * @param {{ hostPresets: readonly any[]; rolePickerIssues: (names: readonly string[]) => string[]; rpc?: (base: string, cookie: string, endpoint: string, args: any) => Promise<any>; base?: string; cookie?: string; step: (ok: boolean, label: string, info?: string) => void; wait?: (ms: number) => Promise<void> }} opts
 */
export async function auditZeroPresetSurface(page, { hostPresets, rolePickerIssues, rpc, base, cookie, step }) {
  const roleIssues = rolePickerIssues(hostPresets.map((p) => p.name ?? p.id))
  const brokenPresets = hostPresets.filter((p) => p.broken !== undefined).map((p) => `${p.id}:${p.broken}`)
  const defaultPreset = hostPresets.find((p) => p.isDefault)?.id ?? null
  step(
    roleIssues.length === 0 && brokenPresets.length === 0 && defaultPreset === 'lead',
    'Host preset 名册健康（4 研究角色 + Method Editor 零 broken，default=lead）',
    roleIssues.concat(brokenPresets).join('；') || `count=${hostPresets.length} default=${defaultPreset}`,
  )

  if (rpc && base && cookie) {
    const desc0 = await rpc(base, cookie, 'settings/describe', {})
    const ns0 = (desc0?.namespaces ?? []).find((n) => n.ns === 'agent-preset-registry')
    const initialSelected = ns0?.user?.selectedDefault ?? ns0?.value?.selectedDefault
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
      'DSH 0.2.2 模型菜单零智能体团队协作开关暴露（SlotCore priority:-1 遮蔽生效）',
      `open=${modelMenuOpen} role=${modelMenuRole} hasTeamCopy=${hasTeamCopy} switches=${teamToggleCount}`,
    )
    if (modelMenuOpen) {
      await page.keyboard.press('Escape').catch(() => {})
      await modelMenu.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
    }
  } else {
    step(false, 'DSH 0.2.2 模型菜单触发器可见（验证 Team 开关遮蔽）', 'model selector trigger not visible')
  }

  const { opened: settingsOpen, dialog: settingsDialog, text: settingsText } = await openSettingsDialog(page)
  step(settingsOpen, 'Settings 弹窗可打开（验证 V5.5 消费级双项设置与开发者条目遮蔽）')
  if (!settingsOpen) return
  const forbiddenNavs = [
    /Agent 预设|Agent presets/i,
    /内置插件|Built-in plugins/i,
    /快捷键|Shortcuts/i,
    /Session Log|会话日志/i,
    /打开配置文件|Open configuration/i,
    /显示代码工作视图|Show coding view|Developer tools/i,
  ].filter((re) => re.test(settingsText))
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
 * @param {any} page
 * @param {readonly string[]} contextMeterSelectors
 * @param {(ok: boolean, label: string, info?: string) => void} step
 * @param {boolean} [requireMatch=false] - 有真实轮次统计的种子会话必须实际命中活 DOM 节点（防选择器漂移假绿）。
 */
export async function auditContextMeterAndAutoDefaults(page, contextMeterSelectors, step, requireMatch = false) {
  const cmAudit = await page.evaluate((/** @type {readonly string[]} */ sels) => {
    const matched = sels.reduce((n, s) => n + document.querySelectorAll(s).length, 0)
    const visibleMeters = [...document.querySelectorAll('button[aria-haspopup="dialog"][aria-label*="上下文已用"], button[aria-haspopup="dialog"][aria-label*="of context used"]')]
      .filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0).length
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

/**
 * 审计 V5.5 两段式工作台「研究打法与偏好」内的项目默认真实写盘往返、方法库三视口几何与 8 视角抽屉。
 * @param {any} page
 * @param {{ workspacePath: string; seed: string | null; methodSelectors: readonly string[]; waitForJsonFile: (p: string, pred: (v: any) => boolean) => Promise<any>; step: (ok: boolean, label: string, info?: string) => void; wait: (ms: number) => Promise<void> }} opts
 */
export async function auditHubMethodsTab(page, { workspacePath, seed, methodSelectors, waitForJsonFile, step, wait }) {
  const { join } = await import('node:path')
  await page.getByRole('tab', { name: /研究打法与偏好|Methods & Preferences/ }).first().click({ timeout: 5_000 }).catch(() => {})
  const methodsDefaults = await page.locator('[data-testid="hub-methods-defaults"]').first().waitFor({ state: 'visible', timeout: 6_000 }).then(() => true).catch(() => false)
  step(methodsDefaults, '工作台「研究打法与偏好」顶部展示工作区项目默认面板')
  if (methodsDefaults) {
    await auditDomGeometry(page, '[data-testid="defaults-panel"]', 'defaults-panel', step)
    if (seed !== null) {
      const defaultsFile = join(workspacePath, 'research-defaults.json')
      /** @param {any} trigger @param {RegExp} pattern */
      const pickOpt = async (trigger, pattern) => {
        await trigger.click({ timeout: 5_000 }).catch(() => {})
        const item = page.getByRole('menuitem', { name: pattern }).first()
        await item.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {})
        await item.click({ timeout: 5_000 }).catch(() => {})
      }
      const depth = page.getByTestId('defaults-depth').first()
      await pickOpt(depth, /^深度档$|^Deep$/)
      step((await waitForJsonFile(defaultsFile, (v) => v.effort === 'deep' && v.revision === 1)) !== null, '项目默认 UI → Host /research-defaults 真实写盘（effort=deep）')
      await pickOpt(depth, /^自动|^Auto/)
      const cleared = await waitForJsonFile(defaultsFile, (v) => v.effort === undefined && v.revision === 2)
      step(cleared !== null && !JSON.stringify(cleared).includes('"auto"'), '项目默认 unset 恢复自动且无 auto sentinel')
    }
  }
  const libRoot = page.locator('[data-method-library]').first()
  const libVisible = await libRoot.waitFor({ state: 'visible', timeout: 6_000 }).then(() => true).catch(() => false)
  const builtinVisible = await page.getByRole('button', { name: /^(内置参考|Built-in references)$/ }).first().isVisible().catch(() => false)
  step(libVisible && builtinVisible, '工作台「研究打法与偏好」内嵌方法库并渲染内置参考')
  if (libVisible) await auditMethodLibraryViewports(page, methodSelectors, step, wait)
  const lensesSummary = page.locator('[data-testid="hub-lenses-drawer-summary"]').first()
  if (await lensesSummary.isVisible().catch(() => false)) {
    await lensesSummary.click({ timeout: 4_000 }).catch(() => {})
    const lensArticles = await page.locator('[data-testid="hub-lenses-drawer"] article').count().catch(() => 0)
    step(lensArticles === 8, '工作台折叠抽屉展开 8 种专业分析视角参考', `count=${lensArticles}`)
  }
}

/**
 * 审计 390×844 移动端窄屏下研究侧栏抽屉的物理溢出与控件可达性（BUG-720）。
 * @param {any} page
 * @param {(ok: boolean, label: string, info?: string) => void} step
 * @param {(ms: number) => Promise<void>} wait
 */
export async function auditMobileSidebarDrawer(page, step, wait) {
  await auditMobileSidebarDrawerWith(page, '[data-testid="research-sidebar-shell"]', auditDomGeometry, step, wait)
}

/**
 * 审计活 DOM 容器在当前皮肤下的真实文字前景/背景对比度（防 BUG-724 主题/混色崩溃）。
 * 沿祖先链合成半透明背景（保证 `color-mix` / tint 卡片读到真实底色）。
 * @param {any} page
 * @param {string} scopeSelector
 * @param {string} label
 * @param {(ok: boolean, label: string, info?: string) => void} step
 */
export async function auditLiveDomContrast(page, scopeSelector, label, step) {
  const raw = await page.evaluate((/** @type {string} */ sel) => {
    const scope = document.querySelector(sel)
    if (scope === null) return null
    const bodyBg = getComputedStyle(document.body).backgroundColor || 'rgb(255, 255, 255)'
    /** @type {Array<{ label: string, color: string, bgLayers: string[], bodyBg: string }>} */
    const out = []
    for (const el of scope.querySelectorAll('*')) {
      const hasDirectText = [...el.childNodes].some((n) => n.nodeType === 3 && String(n.nodeValue ?? '').trim().length > 0)
      if (!hasDirectText) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.5) continue
      if (el.closest('button[disabled], [aria-disabled="true"]')) continue
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= window.innerHeight) continue
      /** @type {string[]} */
      const bgLayers = []
      /** @type {Element | null} */
      let cur = el
      while (cur !== null) {
        const bg = getComputedStyle(cur).backgroundColor
        if (bg && bg !== 'transparent' && !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)/.test(bg)) {
          bgLayers.push(bg)
        }
        cur = cur.parentElement
      }
      const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 20)
      out.push({ label: `${el.tagName.toLowerCase()}[${txt}]`, color: cs.color, bgLayers, bodyBg })
      if (out.length >= 28) break
    }
    return out
  }, scopeSelector)

  if (raw === null) {
    step(false, `${label} 活 DOM 对比度采样容器存在`, `missing ${scopeSelector}`)
    return
  }
  const resolved = raw.map((item) => {
    const base = parseRgbColor(item.bodyBg) ?? { r: 255, g: 255, b: 255, a: 1 }
    let bg = { r: base.r, g: base.g, b: base.b, a: 1 }
    for (let i = item.bgLayers.length - 1; i >= 0; i -= 1) {
      const layer = parseRgbColor(item.bgLayers[i] ?? '')
      if (layer === null) continue
      bg = {
        r: layer.r * layer.a + bg.r * (1 - layer.a),
        g: layer.g * layer.a + bg.g * (1 - layer.a),
        b: layer.b * layer.a + bg.b * (1 - layer.a),
        a: 1,
      }
    }
    return {
      label: item.label,
      color: item.color,
      backgroundColor: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
      ratio: (() => {
        const fg = parseRgbColor(item.color)
        return fg === null ? 99 : contrastRatio(fg, bg)
      })(),
    }
  })
  const issues = evaluateContrastIssues(resolved)
  step(issues.length === 0, `${label} 活 DOM 对比度底线（≥3.0）`, issues[0] ?? `${resolved.length} samples ok`)
}

/**
 * 组合审计活跃驾驶舱面板的通用物理几何、活 DOM 对比度与焦点可达性（BUG-723/724）。
 * @param {any} page
 * @param {string} scopeSelector
 * @param {string} label
 * @param {(ok: boolean, label: string, info?: string) => void} step
 */
export async function auditActiveCockpitGeometry(page, scopeSelector, label, step) {
  await auditDomGeometry(page, scopeSelector, label, step)
  await auditLiveDomContrast(page, scopeSelector, label, step)
  await auditFocusRingReachability(page, scopeSelector, label, step)
}
