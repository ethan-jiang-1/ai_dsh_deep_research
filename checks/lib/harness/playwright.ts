// playwright/chromium 定位的共享工具（本仓所有"真浏览器"检查的唯一实现）。
// 来源：company checks/lib/harness/playwright.ts 原样引入（它也是我们 client-load.entry 机制的范本）；
// 根 .pnpm store 有 playwright@1.63.x（vendor 全树 install 的传递产物），chromium 走 ms-playwright 缓存；
// 安装入口 = `pnpm run browser:install`（同源 resolver：tools/build/install-browser.ts）。
//
// 为什么抽出来：从 .pnpm store 里找 playwright、并在 playwright 期望的 chromium 版本缺席时
// 回退到缓存里最新一份可执行文件——这段逻辑有真实的坑（`Executable doesn't exist` 的形态、
// macOS app bundle 与 headless shell 的路径差异），复制第二份必然漂移。
// 出处：client-load.entry.ts（postmortem 0003 起的既有实现）。
import { existsSync, readdirSync, statSync, type Dirent } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { browserCacheDirs, sortVersionsDesc } from './browser-cache.ts'
import {
  BROWSER_CONSOLE_TRIPWIRE_RE,
  DEFAULT_BROWSER_CLOCK_EPOCH_MS,
  createConsoleTripwire,
  createHttpFailureWatch,
  pinnedDateProxyScript,
  isExpectedNonGitChanges404,
} from './browser-tripwire.ts'
import type { HttpFailure } from './browser-tripwire.ts'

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
  addInitScript(script: string): Promise<unknown>
  evaluate(script: string): Promise<unknown>
}

/** Chromium API 的最小结构（本仓只用到 `launch`；真实 playwright 的 `chromium` 导出满足）。 */
export interface ChromiumLauncher<TBrowser> {
  launch(options?: { executablePath?: string }): Promise<TBrowser>
}

/** 递归找 chromium 可执行文件（headless shell / macOS app bundle / chrome）。 */
function findExecutable(dir: string): string | undefined {
  let entries: Dirent[] = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return undefined }
  for (const entry of entries) {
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

/** 动态 import 的模块面（`import()` 的返回是 any，按 `chromium.launch` 可调用收窄）。
 *  `never` = 具体浏览器面由调用方的最小接口 `ChromiumLauncher<TBrowser>` 收窄
 *  （`Promise<never>` 对任意 TBrowser 可赋）。 */
type ChromiumModule = { chromium: ChromiumLauncher<never> }

const isChromiumModule = (value: unknown): value is ChromiumModule => {
  if (value === null || typeof value !== 'object' || !('chromium' in value)) return false
  const chromium = value.chromium
  return chromium !== null && typeof chromium === 'object' && 'launch' in chromium && typeof chromium.launch === 'function'
}

export const BROWSER_PREREQUISITE_ERROR_CODE = 'BROWSER_PREREQUISITE_MISSING' as const

/** Playwright / Chromium 前置缺失错误：供浏览器入口识别后干净退出码 2（NOT-RUN），不得误报断言红（BUG-788）。 */
export class BrowserPrerequisiteError extends Error {
  readonly code = BROWSER_PREREQUISITE_ERROR_CODE

  constructor(message: string) {
    super(message)
    this.name = 'BrowserPrerequisiteError'
  }
}

export function isBrowserPrerequisiteError(error: unknown): error is BrowserPrerequisiteError {
  if (error instanceof BrowserPrerequisiteError) return true
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && error.code === BROWSER_PREREQUISITE_ERROR_CODE
}

const MISSING_BROWSER_RE = /Executable doesn't exist|Please run the following command to download new browsers/i
const CHROMIUM_INSTALL_HINT = 'Chromium 未安装：先 `pnpm run browser:install`（与 harness 同版本的 Playwright CLI），或设置 `PLAYWRIGHT_BROWSERS_PATH` 指向已有缓存（guides/dev-loop §2）'

/**
 * Playwright 包目录候选，按 harness 的解析优先级排序：根 node_modules → .pnpm store（版本降序）。
 * 只保证顺序，不过滤存在性；调用方按自己的入口（index.mjs / cli.js）再判。安装脚本与 import
 * 共用这一个单源，避免“浏览器按 A 版本装、harness 按 B 版本起”的假绿。
 * @param root - 仓库根（含 node_modules）。
 * @returns 候选包目录（含不存在的候选）。
 */
export function playwrightPackageDirs(root: string): string[] {
  const candidates = [join(root, 'node_modules', 'playwright')]
  const pnpmDir = join(root, 'node_modules', '.pnpm')
  if (existsSync(pnpmDir)) {
    for (const name of sortVersionsDesc(readdirSync(pnpmDir))) {
      if (name.startsWith('playwright@')) candidates.push(join(pnpmDir, name, 'node_modules', 'playwright'))
    }
  }
  return candidates
}

/**
 * 定位 playwright 的 chromium API：根 node_modules → .pnpm store（vendor 全树安装后存在）。
 * @param root - 仓库根（含 node_modules）。
 * @returns playwright 的 `chromium` 导出。
 */
export async function loadChromium(root: string): Promise<ChromiumLauncher<never>> {
  for (const packageDir of playwrightPackageDirs(root)) {
    const candidate = join(packageDir, 'index.mjs')
    if (!existsSync(candidate)) continue
    const mod: unknown = await import(pathToFileURL(candidate).href)
    if (isChromiumModule(mod)) return mod.chromium
  }
  throw new BrowserPrerequisiteError('找不到 playwright（先 `pnpm install`，guides/dev-loop §2）')
}

/** 启动 chromium：默认解析失败（缓存里没有期望版本）时，回退缓存里最新一份可执行文件；全缺失时抛 BrowserPrerequisiteError。 */
export async function launchChromium<TBrowser>(chromiumApi: ChromiumLauncher<TBrowser>): Promise<TBrowser> {
  try {
    return await chromiumApi.launch()
  } catch (error) {
    if (!MISSING_BROWSER_RE.test(String(error))) throw error
    // 缓存目录里可能有损坏的下载残留普通文件（如 `chromium-9999` 占位/锁文件）——
    // 只把真实目录当候选，否则 findExecutable 的 readdirSync 会抛裸 ENOTDIR 击穿 exit 2 契约（BUG-812）。
    const caches = browserCacheDirs().filter(dir => {
      try { return statSync(dir).isDirectory() } catch { return false }
    })
    for (const cache of caches) {
      const roots = sortVersionsDesc(readdirSync(cache, { withFileTypes: true })
        .filter(entry => entry.isDirectory()
          && (entry.name.startsWith('chromium_headless_shell-') || entry.name.startsWith('chromium-')))
        .map(entry => entry.name))
      for (const root of roots) {
        const executable = findExecutable(join(cache, root))
        if (executable !== undefined) return await chromiumApi.launch({ executablePath: executable })
      }
    }
    throw new BrowserPrerequisiteError(`${CHROMIUM_INSTALL_HINT}。原始错误：${String(error)}`)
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
  options: {
    ignoreConsoleError?: (entry: { text: string; url: string }) => boolean
    ignoreHttpFailure?: (failure: HttpFailure) => boolean
  } = {},
) {
  const tripwire = createConsoleTripwire(options)
  const http = createHttpFailureWatch(options.ignoreHttpFailure === undefined ? {} : { ignore: options.ignoreHttpFailure })
  page.on('console', msg => { tripwire.recordConsole(msg) })
  page.on('pageerror', err => { tripwire.recordPageError(err) })
  page.on('response', response => { http.recordResponse(response) })
  page.on('requestfailed', request => { http.recordRequestFailed(request) })
  return { ...tripwire, httpFailures: http.failures, ignoredHttpFailures: http.ignored }
}

/**
 * 固定浏览器页面日历时间而不影响真实定时器与 rAF（对标 vendor/dsh `pinBrowserClock`）。
 * @param page - Playwright Page（只用到 `addInitScript` / `evaluate`）
 * @param fixedEpochMs - 固定日历基准（epoch ms）
 */
export async function pinBrowserClock(page: PageScriptTarget, fixedEpochMs = DEFAULT_BROWSER_CLOCK_EPOCH_MS) {
  const offset = fixedEpochMs - Date.now()
  // tsx/esbuild keepNames 的兼容垫片：页面里没有 `__name`，任何经转译的回调都会 ReferenceError。
  // 注入一个恒等 helper，后续 `page.evaluate(fn)` 即使带 `__name(...)` 也能运行（BUG-727）。
  await page.addInitScript('globalThis.__name = globalThis.__name || ((fn) => fn)')
  // `addInitScript` 只对后续导航生效；若调用方已导航到当前文档，必须再落一次。
  await page.evaluate('globalThis.__name = globalThis.__name || ((fn) => fn)')
  const script = pinnedDateProxyScript(offset)
  await page.addInitScript(script)
  await page.evaluate(script)
}
