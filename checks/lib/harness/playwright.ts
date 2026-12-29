// playwright/chromium 定位的共享工具（本仓所有"真浏览器"检查的唯一实现）。
// 来源：company checks/lib/harness/playwright.ts 原样引入（它也是我们 client-load.entry 机制的范本）；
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
export interface PageEventSource {
  on(event: string, handler: (payload: never) => void): void
}
export interface PageScriptTarget {
  addInitScript(script: string): Promise<unknown>
  evaluate(script: string): Promise<unknown>
}
export interface ChromiumLauncher<TBrowser> {
  launch(options?: { executablePath?: string }): Promise<TBrowser>
}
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
export async function loadChromium(root: string): Promise<ChromiumLauncher<never>> {
  for (const packageDir of playwrightPackageDirs(root)) {
    const candidate = join(packageDir, 'index.mjs')
    if (!existsSync(candidate)) continue
    const mod: unknown = await import(pathToFileURL(candidate).href)
    if (isChromiumModule(mod)) return mod.chromium
  }
  throw new BrowserPrerequisiteError('找不到 playwright（先 `pnpm install`，guides/dev-loop §2）')
}
export async function launchChromium<TBrowser>(chromiumApi: ChromiumLauncher<TBrowser>): Promise<TBrowser> {
  try {
    return await chromiumApi.launch()
  } catch (error) {
    if (!MISSING_BROWSER_RE.test(String(error))) throw error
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
export async function pinBrowserClock(page: PageScriptTarget, fixedEpochMs = DEFAULT_BROWSER_CLOCK_EPOCH_MS) {
  const offset = fixedEpochMs - Date.now()
  // 注入一个恒等 helper，后续 `page.evaluate(fn)` 即使带 `__name(...)` 也能运行（BUG-727）。
  await page.addInitScript('globalThis.__name = globalThis.__name || ((fn) => fn)')
  await page.evaluate('globalThis.__name = globalThis.__name || ((fn) => fn)')
  const script = pinnedDateProxyScript(offset)
  await page.addInitScript(script)
  await page.evaluate(script)
}
