// client-load-resilience.support.mjs — client-load 真浏览器的 Electron 拖拽区 5 点透射几何神谕（isDraggableAt）、
// Lexical 安全草稿输入、remote.mux WebSocket 连断恢复（readyFrames + sessionBaselines）、动画收敛与冷启 RPC 预算。
import {
  DRAG_MARK,
  INTERACTIVE_SELECTOR,
  isDraggableAt,
} from '../../vendor/dsh/packages/client/web/src/window-drag/regions.ts'

const CONTAINERS_WITH_DRAG_ROWS = '[data-dockkit-pane][tabindex="-1"], [data-shortcut-modal="sidebar"][role="dialog"]'

/**
 * 等页面当前在播 CSS/WAAPI 动画收敛（上限 timeoutMs，取代脆弱固定 sleep）。
 * @param {any} page
 * @param {number} [timeoutMs=2000]
 */
export async function waitAnimationsSettled(page, timeoutMs = 2_000) {
  await page.evaluate((/** @type {number} */ limit) => new Promise((resolve) => {
    const timer = setTimeout(resolve, limit)
    const animations = typeof document.getAnimations === 'function' ? document.getAnimations() : []
    Promise.allSettled(animations.map((a) => a.finished)).finally(() => {
      clearTimeout(timer)
      resolve(undefined)
    })
  }), timeoutMs).catch(() => {})
}

/**
 * 统计冷启动阶段 `/api/*` RPC 请求数，防范未控循环轮询或重挂载爆炸（startup-rpc-budget）。
 * @param {any} page
 * @param {number} [maxCalls=45]
 */
export function installStartupRpcBudget(page, maxCalls = 45) {
  let calls = 0
  let frozenCalls = null
  /** @param {any} req */
  const onRequest = (req) => {
    if (frozenCalls !== null) return
    try {
      const url = new URL(req.url())
      if (url.pathname.includes('/api/')) calls += 1
    } catch { /* ignore malformed URL */ }
  }
  page.on('request', onRequest)
  return {
    /** @param {(ok: boolean, label: string, info?: string) => void} step */
    audit(step) {
      if (frozenCalls === null) {
        frozenCalls = calls
        page.off('request', onRequest)
      }
      step(
        frozenCalls > 0 && frozenCalls <= maxCalls,
        `冷启动 /api/* RPC 请求预算（1..${maxCalls}）`,
        `count=${frozenCalls}`,
      )
    },
  }
}

/**
 * 审计 macOS Electron 窗口拖拽区几何神谕（对齐 `vendor/dsh/apps/web/tests/support.ts`）：
 * 对全视口每个可见交互控件取 5 点（中心 + 四角内缩），先经 `document.elementFromPoint` 透射过滤
 * （及 `containersWithDragRows` 内置拖拽条保护），再用上游 `isDraggableAt` 断言零可点像素落在拖拽带内。
 * @param {any} page
 * @param {string} label
 * @param {(ok: boolean, label: string, info?: string) => void} step
 */
export async function auditWindowDragRegions(page, label, step) {
  /** @type {{ regions: Array<{ x: number, y: number, width: number, height: number, draggable: boolean }>, controls: Array<{ label: string, hits: Array<[number, number]> }> }} */
  const sample = await page.evaluate(
    (/** @type {{ dragMark: string, interactiveSel: string, containersSel: string }} */ cfg) => {
      /** @type {any} */
      const g = globalThis
      const doc = g.document
      const win = g.window
      const html = doc.documentElement
      const prevPlatform = html.getAttribute('data-platform')
      const prevOs = html.getAttribute('data-dsh-platform')
      html.setAttribute('data-platform', 'darwin')
      html.setAttribute('data-dsh-platform', 'darwin')
      try {
        /** @type {Array<{ x: number, y: number, width: number, height: number, draggable: boolean }>} */
        const regions = []
        /** @type {Array<{ label: string, hits: Array<[number, number]> }>} */
        const controls = []
        for (const el of doc.querySelectorAll('*')) {
          const cs = win.getComputedStyle(el)
          if (cs.display === 'none' || cs.visibility === 'hidden') continue
          const raw = cs.getPropertyValue('-webkit-app-region').trim()
          const isMark = el.hasAttribute(cfg.dragMark)
          const r = el.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          if (raw === 'drag' || raw === 'no-drag' || isMark) {
            regions.push({
              x: r.left,
              y: r.top,
              width: r.width,
              height: r.height,
              draggable: raw === 'drag' || (raw === '' && isMark),
            })
          }
          if (!el.matches(cfg.interactiveSel)) continue
          if (parseFloat(cs.opacity) === 0) continue
          if (r.bottom <= 0 || r.top >= win.innerHeight || r.right <= 0 || r.left >= win.innerWidth) continue
          const insetX = Math.min(2, r.width / 4)
          const insetY = Math.min(2, r.height / 4)
          /** @type {Array<[number, number]>} */
          const points = [
            [r.left + r.width / 2, r.top + r.height / 2],
            [r.left + insetX, r.top + insetY],
            [r.right - insetX, r.top + insetY],
            [r.left + insetX, r.bottom - insetY],
            [r.right - insetX, r.bottom - insetY],
          ]
          /** @type {Array<[number, number]>} */
          const hits = points.filter(([x, y]) => {
            if (x < 0 || x >= win.innerWidth || y < 0 || y >= win.innerHeight) return false
            const top = doc.elementFromPoint(x, y)
            if (top === null) return false
            const strip = top.closest(`[${cfg.dragMark}]`)
            if (el.matches(cfg.containersSel) && strip !== null && el.contains(strip)) return false
            return top === el || el.contains(top) || top.contains(el)
          })
          if (hits.length > 0) {
            controls.push({
              label: `${el.tagName.toLowerCase()}[${(el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32)}]`,
              hits,
            })
          }
        }
        return { regions, controls }
      } finally {
        if (prevPlatform === null) html.removeAttribute('data-platform')
        else html.setAttribute('data-platform', prevPlatform)
        if (prevOs === null) html.removeAttribute('data-dsh-platform')
        else html.setAttribute('data-dsh-platform', prevOs)
      }
    },
    { dragMark: DRAG_MARK, interactiveSel: INTERACTIVE_SELECTOR, containersSel: CONTAINERS_WITH_DRAG_ROWS },
  )

  const swallowed = sample.controls
    .map((c) => {
      const badPt = c.hits.find(([x, y]) => isDraggableAt(sample.regions, x, y))
      return badPt === undefined ? null : `${c.label}@(${Math.round(badPt[0])},${Math.round(badPt[1])})`
    })
    .filter((item) => item !== null)
  step(
    swallowed.length === 0,
    `${label} Electron 拖拽区 5 点透射几何神谕（零可点控件被 drag 带吞噬）`,
    swallowed.length === 0
      ? `${sample.controls.length} controls (5-pt) / ${sample.regions.length} regions ok`
      : swallowed.slice(0, 3).join(', '),
  )
}

/**
 * Lexical 安全输入（对齐 `vendor/dsh/apps/web/tests/support.ts:writeComposerDraft`）：
 * `fill()` 在 Lexical 富文本选区未吸收时会被静默吞编辑，必须走逐键真实敲入。
 * @param {any} page
 * @param {any} composer
 * @param {string} text
 */
export async function writeComposerDraft(page, composer, text) {
  await composer.waitFor({ state: 'visible', timeout: 10_000 })
  await composer.click({ timeout: 5_000 })
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  if (text !== '') await page.keyboard.type(text)
}

/**
 * 安装 remote.mux WebSocket 拦截器（对齐 `connection-recovery.e2e.ts`）：
 * 追踪 `open` streamId→endpoint、`readyFrames` 与 `session/follow` `snapshot` 基线重同步，
 * 连续注入两次 `1012` 断连并验证零导航、DOM 未卸载、草稿完好与基线恢复。
 * @param {any} page
 */
export async function installWebSocketRecoveryHarness(page) {
  /** @type {Array<{ client: any, server: any }>} */
  const sockets = []
  let readyFrames = 0
  let sessionBaselines = 0
  let navigations = 0
  page.on('framenavigated', () => { navigations += 1 })
  await page.routeWebSocket('**/api/remote.mux', (/** @type {any} */ client) => {
    const server = client.connectToServer()
    sockets.push({ client, server })
    /** @type {Map<string, string>} */
    const endpoints = new Map()
    client.onMessage((/** @type {any} */ message) => {
      if (typeof message === 'string') {
        try {
          const frame = JSON.parse(message)
          if (frame?.type === 'open' && typeof frame.streamId === 'string' && typeof frame.endpoint === 'string') {
            endpoints.set(frame.streamId, frame.endpoint)
          }
        } catch { /* non-JSON frame ignored */ }
      }
      server.send(message)
    })
    server.onMessage((/** @type {any} */ message) => {
      if (typeof message === 'string') {
        try {
          const frame = JSON.parse(message)
          if (frame?.type === 'item' && frame?.value?.type === 'ready') readyFrames += 1
          if (frame?.type === 'item' && endpoints.get(frame?.streamId) === 'session/follow' && frame?.value?.type === 'snapshot') {
            sessionBaselines += 1
          }
        } catch { /* non-JSON frame ignored */ }
      }
      client.send(message)
    })
  })
  return {
    /**
     * 连续两次注入真实 WS 断连（code 1012），验证自动重连、follow 基线重同步、根节点未卸载、零导航且草稿完好。
     * @param {(ok: boolean, label: string, info?: string) => void} step
     * @param {any} tripwire
     */
    async verifyDropAndRecover(step, tripwire) {
      if (sockets.length === 0) {
        step(false, 'remote.mux WebSocket 断连恢复（捕获到活连接）', 'sockets=0')
        return
      }
      const composer = page.locator('[data-composer-input][contenteditable="true"]').first()
      const hasComposer = await composer.isVisible({ timeout: 3_000 }).catch(() => false)
      if (!hasComposer) {
        step(false, 'remote.mux WebSocket 断连恢复（输入框在场以验证草稿保活）', 'composer [data-composer-input][contenteditable="true"] not visible')
        return
      }
      const draft = 'WS 断连草稿保活探针'
      await writeComposerDraft(page, composer, draft)
      const rootHandle = await page.locator('#root').elementHandle()
      const hadFollowBaseline = sessionBaselines > 0
      const startReady = readyFrames
      const startBaselines = sessionBaselines
      const prevNav = navigations
      let rootConnected = false
      let draftPreserved = true

      for (let attempt = 1; attempt <= 2; attempt += 1) {
        const prevReady = readyFrames
        const prevBaselines = sessionBaselines
        const warnStart = tripwire ? tripwire.warnings.length : 0
        const active = sockets.at(-1)
        if (active === undefined) {
          step(false, `remote.mux WebSocket 第 ${attempt} 次断连恢复（活跃连接在场）`, 'active=undefined')
          return
        }
        await Promise.all([
          active.client.close({ code: 1012, reason: `client-load ws recovery probe #${attempt}` }),
          active.server.close({ code: 1012, reason: `client-load ws recovery probe #${attempt}` }),
        ])
        const deadline = Date.now() + 15_000
        while (
          Date.now() < deadline
          && (readyFrames <= prevReady || (hadFollowBaseline && sessionBaselines <= prevBaselines))
        ) {
          await new Promise((r) => setTimeout(r, 150))
        }
        if (tripwire) tripwire.acknowledgeReloadConnectionLoss(warnStart)
        await page.evaluate(() => new Promise((r) => {
          requestAnimationFrame(() => { requestAnimationFrame(() => { r(undefined) }) })
        })).catch(() => {})
        rootConnected = rootHandle !== null && await rootHandle.evaluate((/** @type {any} */ el) => el.isConnected === true).catch(() => false)
        const textNow = (await composer.textContent().catch(() => '')) ?? ''
        if (!textNow.includes(draft)) draftPreserved = false
        if (readyFrames <= prevReady || (hadFollowBaseline && sessionBaselines <= prevBaselines) || !rootConnected) break
      }

      await writeComposerDraft(page, composer, '').catch(() => {})
      const baselineOk = !hadFollowBaseline || sessionBaselines >= startBaselines + 2
      step(
        readyFrames >= startReady + 2 && baselineOk && rootConnected && navigations === prevNav && draftPreserved,
        'remote.mux WebSocket 连续两次 1012 断连恢复（ready + follow baseline 重同步、零导航、草稿完好）',
        `ready=${startReady}->${readyFrames} baselines=${startBaselines}->${sessionBaselines} root=${rootConnected} nav=${navigations - prevNav} draft=${draftPreserved}`,
      )
    },
  }
}

/**
 * 审计可见交互控件焦点环可达性与无 `overflow: hidden` 贴边截断（focus-rings 模式）。
 * @param {any} page
 * @param {string} scopeSelector
 * @param {string} label
 * @param {(ok: boolean, label: string, info?: string) => void} step
 */
export async function auditFocusRingReachability(page, scopeSelector, label, step) {
  const res = await page.evaluate((/** @type {string} */ sel) => {
    const scope = document.querySelector(sel)
    if (scope === null) return null
    /** @type {string[]} */
    const issues = []
    let checked = 0
    for (const el of scope.querySelectorAll('button, [role="tab"]')) {
      if (!(el instanceof HTMLElement)) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue
      if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') continue
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= window.innerHeight) continue
      el.focus()
      if (document.activeElement !== el) {
        issues.push(`${el.tagName.toLowerCase()}: focus() 未获焦`)
        continue
      }
      checked += 1
      let anc = el.parentElement
      while (anc !== null && anc !== scope && anc !== document.body) {
        const acs = getComputedStyle(anc)
        if ((acs.overflowX === 'hidden' || acs.overflowX === 'clip') && acs.overflowY === 'hidden') {
          const ar = anc.getBoundingClientRect()
          if (ar.width > 0 && ar.height > 0 && (r.left < ar.left - 1 || r.right > ar.right + 1 || r.top < ar.top - 1 || r.bottom > ar.bottom + 1)) {
            const desc = el.getAttribute('data-testid') || el.textContent?.trim().slice(0, 20) || 'button'
            issues.push(`${desc}: 焦点框被 overflow:hidden 祖先裁切`)
            break
          }
        }
        anc = anc.parentElement
      }
      if (checked >= 6) break
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    return { checked, issues }
  }, scopeSelector)

  if (res === null) {
    step(false, `${label} 焦点环可达性容器存在`, `missing ${scopeSelector}`)
    return
  }
  step(res.issues.length === 0, `${label} 焦点可达性与无 overflow 裁切`, res.issues[0] ?? `${res.checked} focusable controls ok`)
}

/**
 * 审计 390×844 移动端窄屏下研究侧栏抽屉的物理溢出与控件可达性（BUG-720）。
 * @param {any} page
 * @param {string} scopeSelector
 * @param {(p: any, s: string, l: string, st: any) => Promise<void>} runDomAudit
 * @param {(ok: boolean, label: string, info?: string) => void} step
 * @param {(ms: number) => Promise<void>} wait
 */
export async function auditMobileSidebarDrawerWith(page, scopeSelector, runDomAudit, step, wait) {
  const initVp = page.viewportSize() ?? { width: 1280, height: 720 }
  let toggledDrawer = false
  const openerBtn = page.locator('[data-sidebar-opener]').first()
  const collapseBtn = page.locator(`${scopeSelector} [data-sidebar-toggle]`).first()
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('[data-sidebar-drawer]').first().waitFor({ state: 'attached', timeout: 3_000 }).catch(() => {})
    await waitAnimationsSettled(page)
    const isCollapsed = await page.locator('[data-sidebar-drawer][data-sidebar-collapsed]').count().then((n) => n > 0).catch(() => false)
    if (isCollapsed) {
      const openerVisible = await openerBtn.isVisible({ timeout: 2_000 }).catch(() => false)
      if (!openerVisible) {
        step(false, 'mobile-sidebar-390x844 移动端侧栏展开钮可达', 'missing [data-sidebar-opener]')
        return
      }
      await openerBtn.click({ timeout: 4_000 })
      toggledDrawer = true
      await page.locator(`${scopeSelector}[aria-modal="true"]`).first().waitFor({ state: 'visible', timeout: 4_000 }).catch(() => {})
      await page.waitForFunction((/** @type {string} */ sel) => {
        const el = document.querySelector(sel)
        if (!el) return false
        const r = el.getBoundingClientRect()
        return Math.abs(r.left) < 1 && r.width > 100
      }, scopeSelector, { timeout: 3_000 }).catch(() => {})
      await waitAnimationsSettled(page)
    }
    await runDomAudit(page, scopeSelector, 'mobile-sidebar-390x844', step)
  } finally {
    if (toggledDrawer && await collapseBtn.isVisible().catch(() => false)) {
      await collapseBtn.click({ timeout: 3_000 }).catch(() => {})
      await waitAnimationsSettled(page)
    }
    await page.setViewportSize(initVp)
    await waitAnimationsSettled(page)
    await wait(200)
  }
}
