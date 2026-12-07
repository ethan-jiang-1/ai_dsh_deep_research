// exploratory-session.mjs — 探索测试真浏览器会话一键壳（收口 ~80 行重复启动/清理样板；SMOKE_ONLY）。
//
// 为什么存在（Batch 2 探索工具链顺滑度，2026-12-07）：
//   此前每写一段 UI/UX 探索脚本都要复制 materializeSeedHome → research.overlay.yml 拼装 →
//   pickFreePort/bootWeb(scrubbedEnv) → authenticate → workspace/create → launchChromium →
//   pinBrowserClock/attachConsoleTripwire/installWebSocketRecoveryHarness → 关弹窗 → finally 清理。
//   本壳将其收口为 `withExploratorySession(options, fn)`，让探索脚本专注在页面交互与断言本身；
//   纯 overlay 组装与 finally 清理状态机沉在 `exploratory-overlay.mjs`（keyless 直测），本件只做薄接线。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../shared/env.mjs'
import { projectKey, researchWorkspaceGroup } from '../shared/session-log.mjs'
import { authenticate, bootWeb, makeRpc } from '../shared/web-harness.mjs'
import { SIDEBAR_GROUP_CANDIDATES, dismissPreviewNotice, expandGroup, openSessionById } from '../shared/web-ui-nav.mjs'
import { buildExploratoryOverlay, runExploratoryLifecycle } from './exploratory-overlay.mjs'
import {
  SMOKE_LOCALE,
  attachConsoleTripwire,
  isExpectedNonGitChanges404,
  launchChromium,
  loadChromium,
  pinBrowserClock,
} from './playwright.mjs'
import { pickFreePort, reclaimPort } from './port-reclaim.mjs'
import { ARTIFACT_REMEDY, assertVendorArtifacts } from './vendor-artifacts.mjs'
import { dismissCredentialOnboarding, materializeSeedHome, resolveSeedFixture } from '../../smoke/client-load-seed.support.mjs'
import { prepareClientLoadReference } from '../../smoke/client-load-reference.support.mjs'
import { installWebSocketRecoveryHarness } from '../../smoke/client-load-resilience.support.mjs'

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/**
 * 优雅终止 bootWeb 子进程组（先 SIGTERM，等待 2.5s 未退则 SIGKILL）。
 * @param {any} child
 */
async function stopChildProcess(child) {
  if (!child || typeof child.pid !== 'number') return
  const pid = child.pid
  const exited = new Promise((done) => {
    if (child.exitCode !== null || child.signalCode !== null) { done(undefined); return }
    child.once('exit', () => done(undefined))
  })
  try { process.kill(-pid, 'SIGTERM') } catch { /* 进程组可能已退 */ }
  try { child.kill('SIGTERM') } catch { /* 已退 */ }
  await Promise.race([exited, new Promise((r) => setTimeout(r, 2_500))])
  if (child.exitCode === null && child.signalCode === null) {
    try { process.kill(-pid, 'SIGKILL') } catch { /* 已退 */ }
    try { child.kill('SIGKILL') } catch { /* 已退 */ }
    await Promise.race([exited, new Promise((r) => setTimeout(r, 1_000))])
  }
}

/**
 * 启动一轮完全隔离的 DSH Web + 真 Chromium 探索会话，并在 `finally` 中保证关闭浏览器、终止子进程与回收端口。
 *
 * @template TResult
 * @param {{
 *   root?: string,
 *   seed?: string,
 *   scratchName?: string,
 *   allowMutableLocale?: boolean,
 *   inspector?: boolean,
 *   ignoreExpectedNonGit404?: boolean,
 *   ignoreConsoleError?: (entry: { text: string, url: string }) => boolean,
 *   locale?: string,
 *   viewport?: { width: number, height: number },
 *   bootTimeoutMs?: number,
 *   renderTimeoutMs?: number,
 *   dismissModals?: boolean,
 *   pinClock?: boolean,
 *   wsHarness?: boolean,
 *   fixedEpochMs?: number,
 * }} options
 * @param {(ctx: {
 *   page: any,
 *   context: any,
 *   browser: any,
 *   base: string,
 *   port: number,
 *   token: string,
 *   cookie: string,
 *   rpc: (endpoint: string, args?: any) => Promise<any>,
 *   tripwire: ReturnType<typeof attachConsoleTripwire>,
 *   wsHarness: Awaited<ReturnType<typeof installWebSocketRecoveryHarness>> | null,
 *   materialized: ReturnType<typeof materializeSeedHome>,
 *   overlayPath: string,
 *   boundSession: any,
 *   unboundCandidates: Array<{ sessionId: string, title: string }>,
 *   setSetting: (ns: string, patch: Record<string, any>) => Promise<any>,
 *   setLocale: (preference: string) => Promise<any>,
 *   setTheme: (preference: 'light' | 'dark' | 'system') => Promise<any>,
 *   openSession: (sessionId: string, title?: string) => Promise<boolean>,
 * }) => Promise<TResult>} fn
 * @returns {Promise<TResult>}
 */
export async function withExploratorySession(options, fn) {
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
  } = options ?? {}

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
    errorOf: (ep, body) => `${ep} 失败：${JSON.stringify(body?.result?.error ?? body).slice(0, 240)}`,
  })

  const effectiveIgnore = ignoreConsoleError ?? (ignoreExpectedNonGit404 ? isExpectedNonGitChanges404 : undefined)

  return runExploratoryLifecycle(
    {
      pickPort: async () => {
        const picked = await pickFreePort()
        if (picked === null) throw new Error('exploratory-session: 找不到空闲端口')
        const stale = await reclaimPort(picked)
        if (stale !== null) throw new Error(`exploratory-session: 端口 ${picked} 预收割失败：${stale}`)
        return picked
      },
      bootServer: async (port) => {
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
        const cookie = await authenticate(base, booted.token)
        await rawRpc(base, cookie, 'workspace/create', { path: materialized.workspace }).catch(() => {})
        return { child: booted.child, token: booted.token, base, port, cookie }
      },
      launchBrowser: async (server) => {
        const chromiumApi = await loadChromium(repoRoot)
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

        /** @param {string} endpoint @param {Record<string, any>} [args] */
        const rpc = (endpoint, args = {}) => rawRpc(server.base, server.cookie, endpoint, args)

        /** @param {string} ns @param {Record<string, any>} patch */
        const setSetting = async (ns, patch) => {
          const res = await rpc('settings/update', { ns, patch })
          await page.waitForTimeout(500)
          return res
        }

        /** @param {string} preference */
        const setLocale = (preference) => setSetting('locale', { preference })

        /** @param {'light' | 'dark' | 'system'} preference */
        const setTheme = (preference) => setSetting('ui-theme', { preference })

        /** @param {string} sessionId @param {string} [title] */
        const openSession = async (sessionId, title = '') => {
          const first = await openSessionById(page, sessionId, title, {
            groups: SIDEBAR_GROUP_CANDIDATES,
            timeoutMs: 12_000,
          })
          if (first?.opened === true) return true
          for (const g of SIDEBAR_GROUP_CANDIDATES) await expandGroup(page, g, { settleMs: 1_000 })
          const second = await openSessionById(page, sessionId, title, {
            groups: SIDEBAR_GROUP_CANDIDATES,
            timeoutMs: 12_000,
          })
          return second?.opened === true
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
      closeBrowser: async (browser) => {
        await browser.close()
      },
      stopServer: async (server) => {
        await stopChildProcess(server.child)
      },
      reclaimPort: async (port) => {
        await reclaimPort(port)
      },
    },
    fn,
  )
}
