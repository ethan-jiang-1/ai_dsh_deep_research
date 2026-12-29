// exploratory-session.ts — 探索测试真浏览器会话一键壳（收口 ~80 行重复启动/清理样板；SMOKE_ONLY）。
//
// 为什么存在（Batch 2 探索工具链顺滑度，2026-12-07）：
//   此前每写一段 UI/UX 探索脚本都要复制 materializeSeedHome → research.overlay.yml 拼装 →
//   pickFreePort/bootWeb(scrubbedEnv) → authenticate → workspace/create → launchChromium →
//   pinBrowserClock/attachConsoleTripwire/installWebSocketRecoveryHarness → 关弹窗 → finally 清理。
//   本壳将其收口为 `withExploratorySession(options, fn)`，让探索脚本专注在页面交互与断言本身；
//   纯 overlay 组装与 finally 清理状态机沉在 `exploratory-overlay.ts`（keyless 直测），本件只做薄接线。
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordOf } from '../shared/unknown-readers.ts'
import { scrubbedEnv } from '../shared/env.ts'
import { projectKey, researchWorkspaceGroup } from '../shared/session-log.ts'
import { authenticate, bootWeb, makeRpc } from '../shared/web-harness.ts'
import { SIDEBAR_GROUP_CANDIDATES, dismissPreviewNotice, expandGroup, openSessionById } from '../shared/web-ui-nav.ts'
import { buildExploratoryOverlay, runExploratoryLifecycle } from './exploratory-overlay.ts'
import type { ChromiumLauncher } from './playwright.ts'
import {
  SMOKE_LOCALE,
  attachConsoleTripwire,
  isExpectedNonGitChanges404,
  launchChromium,
  loadChromium,
  pinBrowserClock,
} from './playwright.ts'
import { pickFreePort, reclaimPort } from './port-reclaim.ts'
import { ARTIFACT_REMEDY, assertVendorArtifacts } from './vendor-artifacts.ts'
import type { SmokeLocator } from '../../smoke/client-load-seed.support.ts'
import { dismissCredentialOnboarding, materializeSeedHome, resolveSeedFixture } from '../../smoke/client-load-seed.support.ts'
import { prepareClientLoadReference } from '../../smoke/client-load-reference.support.ts'
import type { LocatorLike, SupportPage } from '../../smoke/client-load-resilience.support.ts'
import { installWebSocketRecoveryHarness } from '../../smoke/client-load-resilience.support.ts'
import type { NavLocator, NavPage } from '../shared/web-ui-nav.ts'

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/**
 * 优雅终止 bootWeb 子进程组（先 SIGTERM，等待 2.5s 未退则 SIGKILL）。
 */
async function stopChildProcess(child: ChildProcess | null | undefined): Promise<void> {
  if (!child || typeof child.pid !== 'number') return
  const pid = child.pid
  const exited = new Promise<void>((done) => {
    if (child.exitCode !== null || child.signalCode !== null) { done(); return }
    child.once('exit', () => { done() })
  })
  try { process.kill(-pid, 'SIGTERM') } catch { /* 进程组可能已退 */ }
  try { child.kill('SIGTERM') } catch { /* 已退 */ }
  await Promise.race([exited, new Promise<void>(r => { setTimeout(r, 2_500) })])
  if (child.exitCode === null && child.signalCode === null) {
    try { process.kill(-pid, 'SIGKILL') } catch { /* 已退 */ }
    try { child.kill('SIGKILL') } catch { /* 已退 */ }
    await Promise.race([exited, new Promise<void>(r => { setTimeout(r, 1_000) })])
  }
}

/**
 * 探索页面用到的最小结构（真实 Playwright `Page` 满足）：SupportPage（恢复线束）+ SmokePage（冒烟助手）
 * + 事件订阅 + 注入 + 文本定位的一次性结构面。
 */
/** 探索页面定位器：冒烟 + 恢复线束 + 导航三面交集（真实 Playwright `Locator` 满足）。 */
export interface ExploratoryLocator extends SmokeLocator, LocatorLike, NavLocator {
  first(): ExploratoryLocator
  nth(index: number): ExploratoryLocator
  click(options?: { force?: boolean, timeout?: number }): Promise<void>
  getByRole(role: string, options?: { name?: RegExp }): ExploratoryLocator
}

export interface ExploratoryPage extends SupportPage, NavPage {
  locator(selector: string): ExploratoryLocator
  getByText(text: string | RegExp): ExploratoryLocator
  getByRole(role: string, options?: { name?: string | RegExp }): ExploratoryLocator
  evaluate<Arg, Result>(pageFunction: (arg: Arg) => Result | Promise<Result>, arg: Arg): Promise<Result>
  evaluate<Result>(pageFunction: () => Result | Promise<Result>): Promise<Result>
  evaluate(script: string): Promise<unknown>
  on(event: string, handler: (payload: never) => void): void
  addInitScript(script: string): Promise<unknown>
  waitForTimeout(ms: number): Promise<void>
  goto(url: string, options?: { waitUntil?: 'commit' | 'domcontentloaded' | 'load' | 'networkidle', timeout?: number }): Promise<unknown>
  reload(options?: { waitUntil?: 'commit' | 'domcontentloaded' | 'load' | 'networkidle', timeout?: number }): Promise<unknown>
  screenshot(options?: { path?: string, fullPage?: boolean, type?: 'png' | 'jpeg' }): Promise<unknown>
  emulateMedia(options: {
    media?: 'screen' | 'print' | null
    colorScheme?: 'light' | 'dark' | 'no-preference' | null
    reducedMotion?: 'reduce' | 'no-preference' | null
  }): Promise<void>
  route(url: string | RegExp, handler: (route: unknown, request?: unknown) => unknown): Promise<void>
  content(): Promise<string>
  url(): string
  bringToFront(): Promise<void>
  goBack(options?: { waitUntil?: 'commit' | 'domcontentloaded' | 'load' | 'networkidle', timeout?: number }): Promise<unknown>
  goForward(options?: { waitUntil?: 'commit' | 'domcontentloaded' | 'load' | 'networkidle', timeout?: number }): Promise<unknown>
}

/** 浏览器上下文最小结构（真实 Playwright `BrowserContext` 满足）。 */
export interface ExploratoryBrowserContext {
  newPage(): Promise<ExploratoryPage>
}

/** 浏览器最小结构（真实 Playwright `Browser` 满足）。 */
export interface ExploratoryBrowser {
  newContext(options?: { locale?: string, viewport?: { width: number, height: number } }): Promise<ExploratoryBrowserContext>
  close(): Promise<void>
}

/** 一轮 boot 的服务句柄（`stopServer` 用它整组收割）。 */
export interface ExploratoryServer {
  child: ChildProcess
  token: string
  base: string
  port: number
  cookie: string
}

/** `withExploratorySession` 的选项（全部可选；缺省 = 本仓 fixtures + 真浏览器 + 固定时钟）。 */
export interface ExploratorySessionOptions {
  root?: string
  seed?: string
  scratchName?: string
  allowMutableLocale?: boolean
  inspector?: boolean
  ignoreExpectedNonGit404?: boolean
  ignoreConsoleError?: (entry: { text: string, url: string }) => boolean
  locale?: string
  viewport?: { width: number, height: number }
  bootTimeoutMs?: number
  renderTimeoutMs?: number
  dismissModals?: boolean
  pinClock?: boolean
  wsHarness?: boolean
  fixedEpochMs?: number
}

/** 交给探索脚本的会话上下文（页面/浏览器 + 已认证 RPC + 磁盘落点 + 侧栏导航助手）。 */
export interface ExploratoryCtx {
  page: ExploratoryPage
  context: ExploratoryBrowserContext
  browser: ExploratoryBrowser
  base: string
  port: number
  token: string
  cookie: string
  rpc: (endpoint: string, args?: Record<string, unknown>) => Promise<unknown>
  tripwire: ReturnType<typeof attachConsoleTripwire>
  wsHarness: Awaited<ReturnType<typeof installWebSocketRecoveryHarness>> | null
  materialized: ReturnType<typeof materializeSeedHome>
  overlayPath: string
  boundSession: unknown
  unboundCandidates: Array<{ sessionId: string, title: string }>
  setSetting: (ns: string, patch: Record<string, unknown>) => Promise<unknown>
  setLocale: (preference: string) => Promise<unknown>
  setTheme: (preference: 'light' | 'dark' | 'system') => Promise<unknown>
  openSession: (sessionId: string, title?: string) => Promise<boolean>
}

/**
 * 启动一轮完全隔离的 DSH Web + 真 Chromium 探索会话，并在 `finally` 中保证关闭浏览器、终止子进程与回收端口。
 */
export async function withExploratorySession<TResult>(
  options: ExploratorySessionOptions = {},
  fn: (ctx: ExploratoryCtx) => Promise<TResult>,
): Promise<TResult> {
  const {
    root = DEFAULT_ROOT,
    seed = 'tests/fixtures/client-load-home',
    scratchName = `exploratory-${process.pid}`,
    allowMutableLocale = false,
    inspector = false,
    ignoreExpectedNonGit404 = false,
    ignoreConsoleError,
    locale = SMOKE_LOCALE,
    viewport = { width: 1440, height: 900 },
    bootTimeoutMs = 120_000,
    renderTimeoutMs = 60_000,
    dismissModals = true,
    pinClock = true,
    wsHarness: enableWsHarness = true,
    fixedEpochMs,
  } = options

  const repoRoot = resolve(root)
  const va = assertVendorArtifacts(repoRoot)
  if (!va.ok) {
    throw new Error(`exploratory-session: vendor 构建产物缺失（${va.missing.join('、')}）\n${ARTIFACT_REMEDY}`)
  }
  const bin = join(repoRoot, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
  if (!existsSync(bin)) {
    throw new Error(`exploratory-session: vendor CLI 源码不在位（${bin}）`)
  }
  const bundlePath = join(repoRoot, 'packages', 'deep-research-pack', 'lib', 'client.js')
  if (!existsSync(bundlePath)) {
    throw new Error('exploratory-session: packages/deep-research-pack/lib/client.js 缺席——请先 pnpm build')
  }

  const scratchRoot = join(repoRoot, 'runtime', 'smoke-workspace', `explore-${scratchName}`)
  mkdirSync(scratchRoot, { recursive: true })

  const fixture = resolveSeedFixture(seed, { root: repoRoot })
  const materialized = materializeSeedHome({
    fixtureDir: fixture.dir,
    homeDir: join(scratchRoot, 'home'),
    workspaceRoot: join(scratchRoot, 'root'),
    repoRoot,
    projectKey,
  })

  const sessionsRoot = join(materialized.home, 'sessions')
  const sessionGroup = researchWorkspaceGroup(sessionsRoot, materialized.workspace)
  const reference = sessionGroup !== undefined
    ? prepareClientLoadReference({ root: materialized.root, sessionsRoot, sessionGroup })
    : { boundSession: null, unboundCandidates: [], deliveredSessions: [], fileFaceOf: () => null }

  const baseOverlayRaw = readFileSync(join(repoRoot, 'tools', 'record', 'research.overlay.yml'), 'utf8')
  const overlayContent = buildExploratoryOverlay(baseOverlayRaw, { allowMutableLocale, inspector })
  const overlayPath = join(scratchRoot, 'exploratory.overlay.yml')
  writeFileSync(overlayPath, overlayContent, 'utf8')

  const rawRpc = makeRpc({
    prefix: 'exp-',
    errorOf: (ep: string, body: unknown) => {
      const result = recordOf(recordOf(body)?.result)
      return `${ep} 失败：${JSON.stringify(result?.error ?? body).slice(0, 240)}`
    },
  })

  const effectiveIgnore = ignoreConsoleError ?? (ignoreExpectedNonGit404 ? isExpectedNonGitChanges404 : undefined)

  return runExploratoryLifecycle(
    {
      portAttempts: 3,
      onPortRetry: (info) => {
        console.error(`exploratory-session: 端口 ${info.port} 被抢占（${info.attempt}/${info.attempts}），重选空闲端口`)
      },
      pickPort: async () => {
        const picked = await pickFreePort()
        if (picked === null) throw new Error('exploratory-session: 找不到空闲端口')
        const stale = await reclaimPort(picked)
        if (stale !== null) throw new Error(`exploratory-session: 端口 ${picked} 预收割失败：${stale}`)
        return picked
      },
      bootServer: async (port: number): Promise<ExploratoryServer> => {
        const booted = await bootWeb({
          bin,
          cwd: repoRoot,
          profile: 'web',
          patchPath: overlayPath,
          port,
          env: scrubbedEnv({ DSH_HOME: materialized.home }),
          timeoutMs: bootTimeoutMs,
        })
        const base = `http://127.0.0.1:${port}`
        try {
          const cookie = await authenticate(base, booted.token)
          await rawRpc(base, cookie, 'workspace/create', { path: materialized.workspace }).catch(() => {})
          return { child: booted.child, token: booted.token, base, port, cookie }
        } catch (error) {
          await stopChildProcess(booted.child)
          throw error
        }
      },
      launchBrowser: async (server: ExploratoryServer) => {
        const chromiumApi: ChromiumLauncher<ExploratoryBrowser> = await loadChromium(repoRoot)
        const browser = await launchChromium(chromiumApi)
        const context = await browser.newContext({ locale, viewport })
        const page = await context.newPage()
        const tripwire = attachConsoleTripwire(
          page,
          effectiveIgnore ? { ignoreConsoleError: effectiveIgnore } : undefined,
        )
        const wsHarness = enableWsHarness ? await installWebSocketRecoveryHarness(page) : null
        if (pinClock) await pinBrowserClock(page, fixedEpochMs)

        await page.goto(`${server.base}/?token=${server.token}`, { waitUntil: 'domcontentloaded', timeout: renderTimeoutMs })
        await page.getByText(/New Research|新研究|新しいリサーチ/).first().waitFor({ state: 'visible', timeout: renderTimeoutMs }).catch(() => {})
        await page.waitForTimeout(1_500)
        if (dismissModals) {
          await dismissPreviewNotice(page)
          await dismissCredentialOnboarding(page, 6_000)
        }

        const rpc = (endpoint: string, args: Record<string, unknown> = {}): Promise<unknown> => rawRpc(server.base, server.cookie, endpoint, args)

        const setSetting = async (ns: string, patch: Record<string, unknown>): Promise<unknown> => {
          const res = await rpc('settings/update', { ns, patch })
          await page.waitForTimeout(500)
          return res
        }

        const setLocale = (preference: string): Promise<unknown> => setSetting('locale', { preference })

        const setTheme = (preference: 'light' | 'dark' | 'system'): Promise<unknown> => setSetting('ui-theme', { preference })

        const openSession = async (sessionId: string, title = ''): Promise<boolean> => {
          const first = await openSessionById(page, sessionId, title, {
            groups: SIDEBAR_GROUP_CANDIDATES,
            timeoutMs: 12_000,
          })
          if (first.opened) return true
          for (const g of SIDEBAR_GROUP_CANDIDATES) await expandGroup(page, g, { settleMs: 1_000 })
          const second = await openSessionById(page, sessionId, title, {
            groups: SIDEBAR_GROUP_CANDIDATES,
            timeoutMs: 12_000,
          })
          return second.opened
        }

        return {
          browser,
          ctx: {
            page,
            context,
            browser,
            base: server.base,
            port: server.port,
            token: server.token,
            cookie: server.cookie,
            rpc,
            tripwire,
            wsHarness,
            materialized,
            overlayPath,
            boundSession: reference.boundSession,
            unboundCandidates: reference.unboundCandidates,
            setSetting,
            setLocale,
            setTheme,
            openSession,
          },
        }
      },
      closeBrowser: async (browser: ExploratoryBrowser): Promise<void> => {
        await browser.close()
      },
      stopServer: async (server: ExploratoryServer): Promise<void> => {
        await stopChildProcess(server.child)
      },
      reclaimPort: async (port: number): Promise<void> => {
        await reclaimPort(port)
      },
    },
    fn,
  )
}
