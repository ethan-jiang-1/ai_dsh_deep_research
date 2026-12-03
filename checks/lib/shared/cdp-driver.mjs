/**
 * Generic CDP driver: launch a throwaway headless Chrome against a URL,
 * （borrowed verbatim from ai_dsh_loop_advisor/checks/lib/shared/cdp-driver.mjs，
 * 2026-10-01 owner 指令内化——Playwright actionability 会被 DSH 的 Preview Notice
 * 横幅与行内按钮挡死，裸 CDP evaluate/click 绕过全部可点性检查，见本仓
 * probes/browser/cdp-probe.mjs 的驾驶舱场景。）
 * connect over the Chrome DevTools Protocol, and expose evaluate/click plus
 * the page's own console problems and uncaught exceptions.
 *
 * This module is project-agnostic — copy it into any repo that ships a web
 * UI and write a scenario against it (see probes/browser/cdp-probe.mjs for the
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
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_CANDIDATES = [
  process.env.DSH_PROBE_CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(/** @returns {candidate is string} */ (candidate) => typeof candidate === 'string' && candidate !== '');

function findChromeBinary() {
  return CHROME_CANDIDATES.find(candidate => fs.existsSync(candidate));
}

/**
 * Launch a throwaway headless Chrome and attach to its page target.
 * @param {object} [options]
 * @param {string} [options.url] - the page to load (include any auth token).
 * @param {string} [options.chromeBin] - browser binary; auto-detected when absent.
 * @param {string} [options.windowSize] - `--window-size` value; default `1600,1000`.
 * @param {number} [options.bootTimeoutMs] - how long to wait for CDP + the page.
 * @param {any} [options.cookie] - optional auth cookie to inject before navigation.
 * @returns {Promise<object>} handle: { evaluate, click, consoleProblems, exceptions, close }.
 */
export async function launchCdpBrowser({ url, chromeBin, windowSize = '1600,1000', bootTimeoutMs = 20000, cookie } = {}) {
  if (typeof url !== 'string' || url === '') throw new Error('launchCdpBrowser: url is required');
  const bin = chromeBin ?? findChromeBinary();
  if (bin === undefined) throw new Error('no Chrome/Edge binary found (set DSH_PROBE_CHROME)');
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-driver-'));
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
  ], { stdio: 'ignore', detached: true });

  const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) });
  const problems = [];
  const exceptions = [];
  const deadline = Date.now() + bootTimeoutMs;
  const closeProcessAndProfile = () => {
    try { if (chrome.pid !== undefined) process.kill(-chrome.pid, 'SIGTERM') } catch {}
    try { chrome.kill() } catch {}
    try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }) } catch {}
  };

  /** @type {WebSocket | null} */
  let ws = null;
  /** @type {(method: string, params?: Record<string, unknown>) => Promise<any>} */
  let send;
  try {
    // Port 0: the OS picks the debugging port and Chrome writes it here.
    let cdpPort = null;
    while (cdpPort === null && Date.now() < deadline) {
      try {
        const parsed = Number(fs.readFileSync(path.join(profileDir, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim());
        if (Number.isInteger(parsed) && parsed > 0) cdpPort = parsed;
      } catch {}
      if (cdpPort === null) await sleep(250);
    }
    if (cdpPort === null) throw new Error('DevToolsActivePort never appeared');

    let target = undefined;
    while (target === undefined && Date.now() < deadline) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
        target = list.find(entry => entry.type === 'page' && entry.webSocketDebuggerUrl !== undefined);
      } catch {}
      if (target === undefined) await sleep(250);
    }
    if (target === undefined) throw new Error('no CDP page target appeared');

    const socket = new WebSocket(target.webSocketDebuggerUrl);
    ws = socket;
    const remainingMs = Math.max(1000, deadline - Date.now());
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP websocket connect timed out')), remainingMs);
      socket.onopen = () => { clearTimeout(timer); resolve(undefined); };
      socket.onerror = () => { clearTimeout(timer); reject(new Error('CDP websocket failed')); };
    });

    let seq = 0;
    const pending = new Map();
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
        return;
      }
      if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
        const text = message.params.args.map(arg => arg.value ?? arg.description ?? '').join(' ');
        problems.push(`console.${message.params.type}: ${text.slice(0, 300)}`);
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        exceptions.push(`exception: ${(details.exception?.description ?? details.text).slice(0, 300)}`);
      }
    };
    send = (method, params = {}) => new Promise((resolve) => {
      const id = ++seq;
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
      // A dropped CDP socket must fail the call, not hang the probe forever.
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          resolve({ result: { exceptionDetails: { text: `CDP evaluate timed out: ${method}` } } });
        }
      }, 20000);
    });

    await send('Runtime.enable');
    await send('Page.enable');
    // DSH 的 token-GET → 303 + Set-Cookie 流程在 CDP Chrome 的启动首航上时序不稳（实测：
    // curl 同刻 303、Chrome 401）——调用方可用 `cookie`（'name=value'）走 Network.setCookie
    // 注入会话（cookie 由 curl/fetch 的 redirect:'manual' 流程先行取得），再显式导航。
    if (cookie !== undefined) {
      const eq = cookie.indexOf('=');
      await send('Network.setCookie', {
        name: cookie.slice(0, eq),
        value: cookie.slice(eq + 1),
        url: url.split('?')[0],
        path: '/',
      });
      await send('Page.navigate', { url });
    }
  } catch (error) {
    try { ws?.close(); } catch {}
    closeProcessAndProfile();
    throw error;
  }

  const evaluate = async (expression) => {
    const reply = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (reply.result?.exceptionDetails !== undefined) {
      return { error: reply.result.exceptionDetails.exception?.description ?? reply.result.exceptionDetails.text };
    }
    return reply.result?.result?.value;
  };
  const click = async (selector) => evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (el === null) return 'no-element';
    el.click();
    return 'clicked';
  })()`);

  /**
   * 页面截图（agent 的"看见页面"入口）：CDP `Page.captureScreenshot` → PNG 文件。
   * fullPage=true 时用 cssContentSize 做 clip，避免只截视口；失败抛错（调用方决定是否致命）。
   * @param {string} filePath 输出路径；父目录自动创建。
   * @param {{fullPage?: boolean}} [options]
   * @returns {Promise<{path: string, bytes: number}>}
   */
  const screenshot = async (filePath, { fullPage = true } = {}) => {
    let clip;
    if (fullPage) {
      const metrics = await send('Page.getLayoutMetrics');
      const size = metrics.result?.cssContentSize ?? metrics.result?.contentSize;
      if (size !== undefined) clip = { x: 0, y: 0, width: size.width, height: size.height, scale: 1 };
    }
    const reply = await send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: fullPage,
      ...(clip === undefined ? {} : { clip }),
    });
    const data = reply.result?.data;
    if (typeof data !== 'string') {
      throw new Error(`Page.captureScreenshot 失败：${reply.result?.exceptionDetails?.text ?? '无 data'}`);
    }
    const buf = Buffer.from(data, 'base64');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, buf);
    return { path: filePath, bytes: buf.length };
  };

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
    close: () => {
      try { if (chrome.pid !== undefined) process.kill(-chrome.pid, 'SIGTERM') } catch {}
      try { chrome.kill() } catch {}
      return new Promise(/** @param {(value?: void) => void} resolve */ (resolve) => {
        if (chrome.exitCode !== null || chrome.signalCode !== null) return resolve()
        const t0 = Date.now();
        const tick = () => (chrome.exitCode !== null || chrome.signalCode !== null || Date.now() - t0 > 3000)
          ? resolve()
          : setTimeout(tick, 100);
        tick();
      })
    },
  };
  handle.settle = async () => {
    await handle.close();
    try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }) } catch {}
  };
  return handle;
}
