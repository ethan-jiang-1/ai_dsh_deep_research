// playwright/chromium 定位的共享工具（本仓所有"真浏览器"检查的唯一实现）。
// 来源：company checks/lib/harness/playwright.ts 原样引入（它也是我们 client-load.entry 机制的范本）；
// 根 .pnpm store 有 playwright@1.63.x（vendor 全树 install 的传递产物），chromium 走 ms-playwright 缓存。
//
// 为什么抽出来：从 .pnpm store 里找 playwright、并在 playwright 期望的 chromium 版本缺席时
// 回退到缓存里最新一份可执行文件——这段逻辑有真实的坑（`Executable doesn't exist` 的形态、
// macOS app bundle 与 headless shell 的路径差异），复制第二份必然漂移。
// 出处：client-load.entry.ts（postmortem 0003 起的既有实现）。
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { browserCacheDirs, sortVersionsDesc } from './browser-cache.ts'
import {
  BROWSER_CONSOLE_TRIPWIRE_RE,
  DEFAULT_BROWSER_CLOCK_EPOCH_MS,
  createConsoleTripwire,
  installPinnedDateProxy,
  isExpectedNonGitChanges404,
} from './browser-tripwire.ts'

export {
  BROWSER_CONSOLE_TRIPWIRE_RE,
  DEFAULT_BROWSER_CLOCK_EPOCH_MS,
  createConsoleTripwire,
  isExpectedNonGitChanges404,
}

/** 真浏览器冒烟的产品口径 locale：定位器与金标准按中文录制，显式钉住而不是依赖
 *  Playwright 默认 en-US（BUG-059：文案随 locale 后中文单语定位器会整片失配）。
 *  需要英文面证据的档位应另建自己的上下文，不要改这个默认。 */
export const SMOKE_LOCALE = 'zh-CN'

/** 页面事件订阅的最小结构（真实 Playwright `Page` 满足；本仓只用 `on`）。
 *  handler 形参用 `never`：payload 的具体形状由消费方（`recordConsole`/`recordPageError`）收口。 */
export interface PageEventSource {
  on(event: string, handler: (payload: never) => void): void
}

/** 浏览器上下文内注入脚本的最小结构（真实 Playwright `Page` 满足；`pinBrowserClock` 用）。 */
export interface PageScriptTarget {
  addInitScript(script: (offsetMs: number) => void, arg: number): Promise<unknown>
  evaluate(script: (offsetMs: number) => void, arg: number): Promise<unknown>
}

/** Chromium API 的最小结构（本仓只用到 `launch`；真实 playwright 的 `chromium` 导出满足）。 */
export interface ChromiumLauncher<TBrowser> {
  launch(options?: { executablePath?: string }): Promise<TBrowser>
}

/** 递归找 chromium 可执行文件（headless shell / macOS app bundle / chrome）。 */
function findExecutable(dir: string): string | undefined {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      const hit = findExecutable(path)
      if (hit !== undefined) return hit
    } else if (entry.name === 'chrome-headless-shell' || entry.name === 'Chromium' || entry.name === 'chrome') {
      return path
    }
  }
  return undefined
}

/**
 * 定位 playwright 的 chromium API：根 node_modules → .pnpm store（vendor 全树安装后存在）。
 * @param root - 仓库根（含 node_modules）。
 * @returns playwright 的 `chromium` 导出。
 */
export async function loadChromium(root: string) {
  const candidates = [join(root, 'node_modules/playwright/index.mjs')]
  const pnpmDir = join(root, 'node_modules/.pnpm')
  if (existsSync(pnpmDir)) {
    for (const name of sortVersionsDesc(readdirSync(pnpmDir))) {
      if (name.startsWith('playwright@')) candidates.push(join(pnpmDir, name, 'node_modules/playwright/index.mjs'))
    }
  }
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue
    const mod = await import(pathToFileURL(candidate).href)
    if (mod.chromium !== undefined) return mod.chromium
  }
  throw new Error('找不到 playwright（先 `pnpm install`，guides/dev-loop §7）')
}

/** 启动 chromium：默认解析失败（缓存里没有期望版本）时，回退缓存里最新一份可执行文件。 */
export async function launchChromium<TBrowser>(chromiumApi: ChromiumLauncher<TBrowser>): Promise<TBrowser> {
  try {
    return await chromiumApi.launch()
  } catch (error) {
    if (!String(error).includes("Executable doesn't exist")) throw error
    const caches = browserCacheDirs().filter(dir => existsSync(dir))
    for (const cache of caches) {
      const roots = sortVersionsDesc(readdirSync(cache)
        .filter(name => name.startsWith('chromium_headless_shell-') || name.startsWith('chromium-')))
      for (const root of roots) {
        const executable = findExecutable(join(cache, root))
        if (executable !== undefined) return await chromiumApi.launch({ executablePath: executable })
      }
    }
    throw error
  }
}

/**
 * 为 Playwright Page 挂载 DSH 0.2.2 四重控制台绊线（`web boot: warning` / `connection lost` /
 * `gap repair` / `discontinuous`）与 `console.error` / `pageerror` 捕获。
 * @param page - Playwright Page（只用到 `on`）。
 * @param options.ignoreConsoleError - 具名可审计的 console.error 豁免谓词（缺省 = 全部计红）。
 */
export function attachConsoleTripwire(
  page: PageEventSource,
  options: { ignoreConsoleError?: (entry: { text: string; url: string }) => boolean } = {},
) {
  const tripwire = createConsoleTripwire(options)
  page.on('console', msg => { tripwire.recordConsole(msg) })
  page.on('pageerror', err => { tripwire.recordPageError(err) })
  return tripwire
}

/**
 * 固定浏览器页面日历时间而不影响真实定时器与 rAF（对标 vendor/dsh `pinBrowserClock`）。
 * @param page - Playwright Page（只用到 `addInitScript` / `evaluate`）
 * @param fixedEpochMs - 固定日历基准（epoch ms）
 */
export async function pinBrowserClock(page: PageScriptTarget, fixedEpochMs = DEFAULT_BROWSER_CLOCK_EPOCH_MS) {
  const offset = fixedEpochMs - Date.now()
  await page.addInitScript(installPinnedDateProxy, offset)
  await page.evaluate(installPinnedDateProxy, offset)
}
