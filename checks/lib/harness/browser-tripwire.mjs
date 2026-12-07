// browser-tripwire.mjs — DSH 0.2.2 浏览器四重控制台绊线与确定性日历时钟纯核（keyless；零 playwright/IO 依赖）。
//
// 权威来源：
//   - 四重绊线：`vendor/dsh/apps/web/tests/scaffold.ts` (`watchConsole` + `acknowledgeReloadConnectionLoss`)
//   - 确定性时钟：`vendor/dsh/apps/web/tests/support.ts` (`pinBrowserClock`；用 Proxy(NativeDate) 固定日历，
//     保留原生 setTimeout/rAF，规避 Playwright page.clock 与宿主机时钟混用时的 32 位负延迟死锁)

/** DSH Web 控制台四重绊线：重连/断层/序号不连续/可选插件启动失败均判红。 */
export const BROWSER_CONSOLE_TRIPWIRE_RE = /connection lost|gap repair|discontinuous|web boot: warning/i

/** 仅用于有意 `page.reload()` 窗口豁免的断连提示。 */
export const RELOAD_CONNECTION_LOSS_RE = /connection lost/i

/** 共享默认固定日历基准（2026-07-15T04:00:00Z = Asia/Shanghai 12:00，远离午夜翻转）。 */
export const DEFAULT_BROWSER_CLOCK_EPOCH_MS = Date.UTC(2026, 6, 15, 4, 0, 0)

/**
 * 判断一条浏览器 console 文本是否命中四重绊线。
 * @param {string} text
 * @returns {boolean}
 */
export function isConsoleTripwireWarning(text) {
  return BROWSER_CONSOLE_TRIPWIRE_RE.test(String(text ?? ''))
}

/**
 * 具名可审计过滤器：非 git 工作区（如 seed 夹具）启动后，DSH 0.2.2 宿主会发
 * `GET /api/changes.summary?... -> 404`；仅在显式 opt-in 时把该条 404 归入 `ignoredConsoleErrors`。
 * @param {{ text: string, url: string }} entry
 * @returns {boolean}
 */
export function isExpectedNonGitChanges404(entry) {
  const text = String(entry?.text ?? '')
  const url = String(entry?.url ?? '')
  return /status of 404\b/i.test(text) && url.includes('/api/changes.summary?')
}

/**
 * 创建可观测的控制台绊线状态机（与真实 Playwright `page` 解耦，可毫秒级单测）。
 * @param {{ ignoreConsoleError?: (entry: { text: string, url: string }) => boolean }} [options]
 */
export function createConsoleTripwire(options = {}) {
  const ignoreConsoleError = typeof options?.ignoreConsoleError === 'function' ? options.ignoreConsoleError : null
  /** @type {string[]} */
  const warnings = []
  /** @type {string[]} */
  const pageErrors = []
  /** @type {string[]} */
  const consoleErrors = []
  /** @type {Array<{ text: string, url: string }>} */
  const ignoredConsoleErrors = []

  return {
    warnings,
    pageErrors,
    consoleErrors,
    ignoredConsoleErrors,
    /**
     * 记录一条 console 消息（支持 Playwright ConsoleMessage 或纯 `{ type, text, location }` 对象）。
     * @param {{ type: (() => string) | string, text: (() => string) | string, location?: (() => { url?: string }) | { url?: string } }} message
     */
    recordConsole(message) {
      const kind = typeof message?.type === 'function' ? message.type() : String(message?.type ?? '')
      const text = typeof message?.text === 'function' ? message.text() : String(message?.text ?? '')
      const loc = typeof message?.location === 'function' ? message.location() : message?.location
      const url = typeof loc?.url === 'string' ? loc.url : ''
      if (kind === 'error') {
        if (ignoreConsoleError !== null && ignoreConsoleError({ text, url })) {
          ignoredConsoleErrors.push({ text, url })
        } else {
          consoleErrors.push(text)
        }
      }
      if (isConsoleTripwireWarning(text)) warnings.push(text)
    },
    /** @param {unknown} error */
    recordPageError(error) {
      pageErrors.push(String(error))
    },
    /**
     * 仅豁免有意 `page.reload()` 之后产生的 `connection lost`；早先告警以及全部
     * `gap repair` / `discontinuous` / `web boot: warning` 仍保持致命。
     * @param {number} warningStart - reload 前记录的 `warnings.length`。
     */
    acknowledgeReloadConnectionLoss(warningStart) {
      const start = Math.max(0, Math.min(warnings.length, Number(warningStart) || 0))
      const reloadWarnings = warnings.splice(start)
      warnings.push(...reloadWarnings.filter((text) => !RELOAD_CONNECTION_LOSS_RE.test(text)))
    },
  }
}

/**
 * 在浏览器上下文内安装 `Date` 代理：仅平移日历时间，原生 `setTimeout` 与 `requestAnimationFrame`
 * 保持真实推进（与 `vendor/dsh/apps/web/tests/support.ts` `pinBrowserClock` 同构）。
 * @param {number} offsetMs
 */
export function installPinnedDateProxy(offsetMs) {
  const NativeDate = globalThis.Date
  const now = () => NativeDate.now() + offsetMs
  globalThis.Date = new Proxy(NativeDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [now()] : args, newTarget)
    },
    apply() {
      return new NativeDate(now()).toString()
    },
    get(target, property, receiver) {
      return property === 'now' ? now : Reflect.get(target, property, receiver)
    },
  })
}
