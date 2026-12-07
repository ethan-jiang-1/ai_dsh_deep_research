// client-load-resilience.support.mjs — client-load 真浏览器的 Electron 拖拽区几何神谕（isDraggableAt）
// 与 remote.mux WebSocket 真实断连恢复支撑件（DSH 0.2.2 五件套 Batch 1；keyless，零 checkJs 诊断）。
import {
  DRAG_MARK,
  INTERACTIVE_SELECTOR,
  isDraggableAt,
} from '../../vendor/dsh/packages/client/web/src/window-drag/regions.ts'

/**
 * 审计 macOS Electron 窗口拖拽区几何神谕（DSH 0.2.2 `window-drag/regions.ts`）：
 * 普通 Chromium CDP 点击无法测出 Electron 原生 `app-region: drag` 吞控件（BUG-692）；
 * 本审计在页面标记 darwin 平台后，按 DOM 顺序收集所有 `drag`/`no-drag` 盒与可见交互控件中心点，
 * 用上游唯一权威 `isDraggableAt` 数学断言没有任何交互控件落在拖拽区内。
 * @param {any} page
 * @param {string} label
 * @param {(ok: boolean, label: string, info?: string) => void} step
 */
export async function auditWindowDragRegions(page, label, step) {
  /** @type {{ regions: Array<{ x: number, y: number, width: number, height: number, draggable: boolean }>, controls: Array<{ label: string, cx: number, cy: number }> }} */
  const sample = await page.evaluate(
    (/** @type {{ dragMark: string, interactiveSel: string }} */ cfg) => {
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
        for (const el of doc.querySelectorAll('*')) {
          const cs = win.getComputedStyle(el)
          if (cs.display === 'none' || cs.visibility === 'hidden') continue
          const raw = cs.getPropertyValue('-webkit-app-region').trim()
          const isMark = el.hasAttribute(cfg.dragMark)
          if (raw !== 'drag' && raw !== 'no-drag' && !isMark) continue
          const r = el.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          regions.push({
            x: r.left,
            y: r.top,
            width: r.width,
            height: r.height,
            draggable: raw === 'drag' || (raw === '' && isMark),
          })
        }
        /** @type {Array<{ label: string, cx: number, cy: number }>} */
        const controls = []
        for (const el of doc.querySelectorAll(cfg.interactiveSel)) {
          const cs = win.getComputedStyle(el)
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue
          const r = el.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          if (r.bottom <= 0 || r.top >= win.innerHeight || r.right <= 0 || r.left >= win.innerWidth) continue
          if (r.top > 120 && !String(el.getAttribute('data-testid') ?? '').startsWith('research-')) continue
          controls.push({
            label: `${el.tagName.toLowerCase()}[${(el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32)}]`,
            cx: r.left + r.width / 2,
            cy: r.top + r.height / 2,
          })
        }
        return { regions, controls }
      } finally {
        if (prevPlatform === null) html.removeAttribute('data-platform')
        else html.setAttribute('data-platform', prevPlatform)
        if (prevOs === null) html.removeAttribute('data-dsh-platform')
        else html.setAttribute('data-dsh-platform', prevOs)
      }
    },
    { dragMark: DRAG_MARK, interactiveSel: INTERACTIVE_SELECTOR },
  )

  const swallowed = sample.controls.filter((c) => isDraggableAt(sample.regions, c.cx, c.cy))
  step(
    swallowed.length === 0,
    `${label} Electron 拖拽区几何神谕（零交互控件被 drag 带吞噬）`,
    swallowed.length === 0
      ? `${sample.controls.length} controls / ${sample.regions.length} regions ok`
      : swallowed.slice(0, 3).map((c) => `${c.label}@(${Math.round(c.cx)},${Math.round(c.cy)})`).join(', '),
  )
}

/**
 * 安装 remote.mux WebSocket 拦截器（DSH 0.2.2 `connection-recovery.e2e.ts` 同款），
 * 支持主动掐断真实 WS 连接并验证零页面重载、自动重连与草稿保留。
 * @param {any} page
 */
export async function installWebSocketRecoveryHarness(page) {
  /** @type {Array<{ client: any, server: any }>} */
  const sockets = []
  let readyFrames = 0
  let navigations = 0
  page.on('framenavigated', () => { navigations += 1 })
  await page.routeWebSocket('**/api/remote.mux', (/** @type {any} */ client) => {
    const server = client.connectToServer()
    sockets.push({ client, server })
    client.onMessage((/** @type {any} */ message) => { server.send(message) })
    server.onMessage((/** @type {any} */ message) => {
      if (typeof message === 'string') {
        try {
          const frame = JSON.parse(message)
          if (frame?.type === 'item' && frame?.value?.type === 'ready') readyFrames += 1
        } catch { /* non-JSON frame ignored */ }
      }
      client.send(message)
    })
  })
  return {
    /**
     * 注入一次真实 WS 断连（code 1012），验证自动重连、根节点未卸载、零导航且输入框草稿完好。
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
      const draft = 'WS 断连草稿保活探针'
      if (hasComposer) {
        await composer.click({ timeout: 3_000 }).catch(() => {})
        await composer.fill(draft).catch(() => {})
      }
      const rootHandle = await page.locator('#root').elementHandle()
      const prevReady = readyFrames
      const prevNav = navigations
      const warnStart = tripwire ? tripwire.warnings.length : 0
      const active = sockets.at(-1)
      if (active === undefined) {
        step(false, 'remote.mux WebSocket 断连恢复（活跃连接在场）', 'active=undefined')
        return
      }
      await Promise.all([
        active.client.close({ code: 1012, reason: 'client-load ws recovery probe' }),
        active.server.close({ code: 1012, reason: 'client-load ws recovery probe' }),
      ])
      const deadline = Date.now() + 15_000
      while (Date.now() < deadline && readyFrames <= prevReady) {
        await new Promise((r) => setTimeout(r, 150))
      }
      if (tripwire) tripwire.acknowledgeReloadConnectionLoss(warnStart)
      const rootConnected = rootHandle !== null && await rootHandle.evaluate((/** @type {any} */ el) => el.isConnected === true).catch(() => false)
      const draftPreserved = !hasComposer || (await composer.textContent().catch(() => ''))?.includes(draft) === true
      if (hasComposer) await composer.fill('').catch(() => {})
      step(
        readyFrames > prevReady && rootConnected && navigations === prevNav && draftPreserved,
        'remote.mux WebSocket 真实断连自动恢复（零导航、DOM 未卸载、草稿完好）',
        `ready=${prevReady}->${readyFrames} root=${rootConnected} nav=${navigations - prevNav} draft=${draftPreserved}`,
      )
    },
  }
}
