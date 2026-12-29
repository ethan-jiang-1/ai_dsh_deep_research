/**
 * Generic CDP driver: launch a throwaway headless Chrome against a URL,
 * （borrowed verbatim from ai_dsh_loop_advisor/checks/lib/shared/cdp-driver.ts，
 * 2026-10-01 owner 指令内化——Playwright actionability 会被 DSH 的 Preview Notice
 * 横幅与行内按钮挡死，裸 CDP evaluate/click 绕过全部可点性检查，见本仓
 * probes/browser/cdp-probe.ts 的驾驶舱场景。）
 * connect over the Chrome DevTools Protocol, and expose evaluate/click plus
 * the page's own console problems and uncaught exceptions.
 *
 * This module is project-agnostic — copy it into any repo that ships a web
 * UI and write a scenario against it (see probes/browser/cdp-probe.ts for the
 * loop-advisor scenario and docs/cdp-probe.md for the pattern and the
 * environment gotchas this driver already handles).
 *
 * Hard-won rules encoded here (break them and the probe lies or hangs):
 * 1. `--remote-debugging-port=0` + read the real port from DevToolsActivePort
 *    in the profile dir. A fixed port collides with an orphaned previous
 *    probe's Chrome, and the probe then silently inspects that zombie's stale
 *    page instead of the fresh one it launched.
 * 2. `--no-sandbox` and the GPU/crashpad disable flags: restricted
 *    environments (CI, agent sandboxes) cannot initialize Chrome's internal
 *    sandbox, and the GPU process dies with "GPU process isn't usable".
 * 3. A desktop `--window-size`: headless defaults to 800x600, and responsive
 *    UIs present completely different layouts on narrow frames — the probe
 *    would test a product no real user sits on.
 * 4. Never use --virtual-time-budget on a page with a live websocket: page
 *    events keep resetting virtual time and the dump never happens. Use a
 *    real-time budget and poll.
 * 5. Every CDP evaluate races a timeout: a dropped socket must fail the call,
 *    not hang the probe forever.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CHROME_CANDIDATES = [
  process.env.DSH_PROBE_CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter((candidate): candidate is string => typeof candidate === 'string' && candidate !== '')

/** 本机 Chrome/Edge 可执行文件（缺席 → undefined，由 `launchCdpBrowser` fail-loud）。 */
function findChromeBinary(): string | undefined {
  return CHROME_CANDIDATES.find(candidate => fs.existsSync(candidate))
}

/** CDP 消息的取值面（回复与事件同一条线：本驱动只读这些字段，其余原样忽略）。 */
interface CdpMessage {
  id?: number
  method?: string
  params?: {
    type?: string
    args?: Array<{ value?: unknown, description?: string }>
    exceptionDetails?: { text?: string, exception?: { description?: string } }
  }
  result?: {
    exceptionDetails?: { text?: string, exception?: { description?: string } }
    result?: { value?: unknown }
    data?: string
    cssContentSize?: { width: number, height: number }
    contentSize?: { width: number, height: number }
  }
}

/** CDP 消息形态判定（只读 id/method/params；非对象或字段类型漂移 → false，该帧丢弃）。 */
function isCdpMessage(value: unknown): value is CdpMessage {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const id: unknown = Reflect.get(value, 'id')
  const method: unknown = Reflect.get(value, 'method')
  const params: unknown = Reflect.get(value, 'params')
  return (id === undefined || typeof id === 'number')
    && (method === undefined || typeof method === 'string')
    && (params === undefined || (params !== null && typeof params === 'object' && !Array.isArray(params)))
}

/** `/json/list` 里第一个 page target（带 webSocketDebuggerUrl 的那一条；不猜）。 */
function pageTargetOf(value: unknown): { webSocketDebuggerUrl: string } | undefined {
  if (!Array.isArray(value)) return undefined
  const rows: readonly unknown[] = value
  for (const entry of rows) {
    if (entry === null || typeof entry !== 'object') continue
    if (!('type' in entry) || entry.type !== 'page') continue
    if (!('webSocketDebuggerUrl' in entry) || typeof entry.webSocketDebuggerUrl !== 'string') continue
    return { webSocketDebuggerUrl: entry.webSocketDebuggerUrl }
  }
  return undefined
}

/** 关卡头一行声明的调试端口；非整数 → null（调用方继续轮询）。 */
function cdpPortOf(profileDir: string): number | null {
  try {
    const firstLine = fs.readFileSync(path.join(profileDir, 'DevToolsActivePort'), 'utf8').split('\n')[0] ?? ''
    const parsed = Number(firstLine.trim())
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null
  } catch {
    return null
  }
}

/** `launchCdpBrowser` 的入参（全部可选字段在调用点按需给；`url` 缺省由入口 fail-loud）。 */
export interface CdpBrowserOptions {
  /** the page to load (include any auth token). */
  url?: string
  /** browser binary; auto-detected when absent. */
  chromeBin?: string
  /** `--window-size` value; default `1600,1000`. */
  windowSize?: string
  /** how long to wait for CDP + the page. */
  bootTimeoutMs?: number
  /** optional auth cookie (`name=value`) to inject before navigation. */
  cookie?: string
}

/**
 * Launch a throwaway headless Chrome and attach to its page target.
 * @param options - see {@link CdpBrowserOptions}.
 * @returns handle: { evaluate, click, screenshot, consoleProblems, exceptions, profileDir, close, settle }.
 */
export async function launchCdpBrowser({
  url,
  chromeBin,
  windowSize = '1600,1000',
  bootTimeoutMs = 20000,
  cookie,
}: CdpBrowserOptions = {}) {
  if (typeof url !== 'string' || url === '') throw new Error('launchCdpBrowser: url is required')
  const bin = chromeBin ?? findChromeBinary()
  if (bin === undefined) throw new Error('no Chrome/Edge binary found (set DSH_PROBE_CHROME)')
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-driver-'))
  const chrome = spawn(bin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-software-rasterizer',
    '--disable-dev-shm-usage',
    '--disable-crash-reporter',
    `--crash-dumps-dir=${profileDir}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--remote-debugging-port=0',
    `--window-size=${windowSize}`,
    url,
  ], { stdio: 'ignore', detached: true })

  const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })
  const problems: string[] = []
  const exceptions: string[] = []
  const deadline = Date.now() + bootTimeoutMs
  const closeProcessAndProfile = () => {
    try { if (chrome.pid !== undefined) process.kill(-chrome.pid, 'SIGTERM') } catch {}
    try { chrome.kill() } catch {}
    try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }) } catch {}
  }

  let ws: WebSocket | null = null
  let send: (method: string, params?: Record<string, unknown>) => Promise<CdpMessage>
  try {
    // Port 0: the OS picks the debugging port and Chrome writes it here.
    let cdpPort: number | null = null
    while (cdpPort === null && Date.now() < deadline) {
      cdpPort = cdpPortOf(profileDir)
      if (cdpPort === null) await sleep(250)
    }
    if (cdpPort === null) throw new Error('DevToolsActivePort never appeared')

    let target: { webSocketDebuggerUrl: string } | undefined = undefined
    while (target === undefined && Date.now() < deadline) {
      try {
        const list: unknown = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json()
        target = pageTargetOf(list)
      } catch {}
      if (target === undefined) await sleep(250)
    }
    if (target === undefined) throw new Error('no CDP page target appeared')

    const socket = new WebSocket(target.webSocketDebuggerUrl)
    ws = socket
    const remainingMs = Math.max(1000, deadline - Date.now())
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error('CDP websocket connect timed out')) }, remainingMs)
      socket.onopen = () => { clearTimeout(timer); resolve(undefined) };
      socket.onerror = () => { clearTimeout(timer); reject(new Error('CDP websocket failed')) };
    })

    let seq = 0
    const pending = new Map<number, (reply: CdpMessage) => void>()
    socket.onmessage = (event: MessageEvent) => {
      const frame: unknown = JSON.parse(String(event.data))
      if (!isCdpMessage(frame)) return
      const message = frame
      if (message.id !== undefined && pending.has(message.id)) {
        const settle = pending.get(message.id)
        if (settle !== undefined) settle(message)
        pending.delete(message.id)
        return;
      }
      if (message.method === 'Runtime.consoleAPICalled') {
        const params = message.params
        if (params?.type === 'error' || params?.type === 'warning') {
          const text = (params.args ?? []).map((arg) => {
            if (typeof arg.value === 'string') return arg.value
            if (arg.value === undefined || arg.value === null) return arg.description ?? ''
            return JSON.stringify(arg.value)
          }).join(' ')
          problems.push(`console.${params.type}: ${text.slice(0, 300)}`)
        }
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params?.exceptionDetails
        if (details !== undefined) exceptions.push(`exception: ${String(details.exception?.description ?? details.text).slice(0, 300)}`)
      }
    }
    send = (method, params = {}) => new Promise((resolve) => {
      const id = ++seq
      pending.set(id, resolve)
      socket.send(JSON.stringify({ id, method, params }))
      // A dropped CDP socket must fail the call, not hang the probe forever.
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id)
          resolve({ result: { exceptionDetails: { text: `CDP evaluate timed out: ${method}` } } })
        }
      }, 20000)
    });

    await send('Runtime.enable')
    await send('Page.enable')
    // DSH 的 token-GET → 303 + Set-Cookie 流程在 CDP Chrome 的启动首航上时序不稳（实测：
    // curl 同刻 303、Chrome 401）——调用方可用 `cookie`（'name=value'）走 Network.setCookie
    // 注入会话（cookie 由 curl/fetch 的 redirect:'manual' 流程先行取得），再显式导航。
    if (cookie !== undefined) {
      const eq = cookie.indexOf('=')
      await send('Network.setCookie', {
        name: cookie.slice(0, eq),
        value: cookie.slice(eq + 1),
        url: url.split('?')[0],
        path: '/',
      })
      await send('Page.navigate', { url })
    }
  } catch (error) {
    try { ws?.close() } catch {}
    closeProcessAndProfile()
    throw error
  }

  const evaluate = async (expression: string): Promise<unknown> => {
    const reply = await send('Runtime.evaluate', { expression, returnByValue: true })
    if (reply.result?.exceptionDetails !== undefined) {
      return { error: reply.result.exceptionDetails.exception?.description ?? reply.result.exceptionDetails.text }
    }
    return reply.result?.result?.value
  };
  const click = async (selector: string): Promise<unknown> => evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (el === null) return 'no-element';
    el.click();
    return 'clicked';
  })()`)

  /**
   * 页面截图（agent 的"看见页面"入口）：CDP `Page.captureScreenshot` → PNG 文件。
   * fullPage=true 时用 cssContentSize 做 clip，避免只截视口；失败抛错（调用方决定是否致命）。
   * @param filePath 输出路径；父目录自动创建。
   * @param options.fullPage 是否按整页内容尺寸裁切（缺省 true）。
   */
  const screenshot = async (filePath: string, { fullPage = true }: { fullPage?: boolean } = {}): Promise<{ path: string, bytes: number }> => {
    let clip: { x: number, y: number, width: number, height: number, scale: number } | undefined
    if (fullPage) {
      const metrics = await send('Page.getLayoutMetrics')
      const size = metrics.result?.cssContentSize ?? metrics.result?.contentSize
      if (size !== undefined) clip = { x: 0, y: 0, width: size.width, height: size.height, scale: 1 }
    }
    const reply = await send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: fullPage,
      ...(clip === undefined ? {} : { clip }),
    })
    const data = reply.result?.data
    if (typeof data !== 'string') {
      throw new Error(`Page.captureScreenshot 失败：${reply.result?.exceptionDetails?.text ?? '无 data'}`)
    }
    const buf = Buffer.from(data, 'base64')
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, buf)
    return { path: filePath, bytes: buf.length }
  };

  const close = () => {
    try { if (chrome.pid !== undefined) process.kill(-chrome.pid, 'SIGTERM') } catch {}
    try { chrome.kill() } catch {}
    return new Promise<void>((resolve) => {
      if (chrome.exitCode !== null || chrome.signalCode !== null) {
        resolve()
        return
      }
      const t0 = Date.now()
      const tick = (): void => {
        if (chrome.exitCode !== null || chrome.signalCode !== null || Date.now() - t0 > 3000) {
          resolve()
          return
        }
        setTimeout(tick, 100)
      }
      tick()
    })
  }

  const handle = {
    evaluate,
    click,
    screenshot,
    consoleProblems: problems,
    exceptions,
    profileDir,
    // 进程收割（BUG-004 第 5 例放大器加固）：裸 spawn 的 chrome.kill() 只 SIGTERM 主进程，
    // Helper 可能存活并持有与通道的 websocket——僵尸 client 会把宿主侧 ask 等待孤儿化。
    // detached + 进程组负 pid 收割全树；kill 后 await 退出（释放到静默，孤儿 = 脚本缺陷）。
    close,
    /** 收尾：关浏览器 + 删临时 profile（同一处定义，调用方拿到的 handle 类型含 settle）。 */
    settle: async () => {
      await close()
      try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }) } catch {}
    },
  }
  return handle
}
