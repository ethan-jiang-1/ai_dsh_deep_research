#!/usr/bin/env node
// client-load.entry.ts — 驾驶舱真浏览器**薄装配冒烟**（keyless，D60 宪章）。
// 逻辑/状态机/坏回执/活流已下沉至秒级进程内回归；本入口只守真 Chromium + DSH Web 组装边界：
//   ① boot/四重 warn 绊线/pageerror/console/HTTP + lib/client.js 实载；② Preview Notice + 零选择器 + 拖拽区神谕；
//   ③ 绑定会话/状态轨/终稿宽幕精读/核查清单/ContextMeter C1；④ 未绑定负例/研究工作台/WS 断连保草稿。
// 用法：node --import tsx/esm checks/smoke/client-load.entry.ts [--port <free>] [--session <标题>] [--seed <dir|name>]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpus, freemem, loadavg } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { rolePickerIssues } from '../lib/harness/cockpit-smoke-predicates.ts'
import { pickFreePort, reclaimPort } from '../lib/harness/port-reclaim.ts'
import { bootOnFreePort } from '../lib/shared/boot-port.ts'
import { parsePort } from '../lib/shared/port.ts'
import { authenticate, bootWeb, makeRpc } from '../lib/shared/web-harness.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../lib/harness/vendor-artifacts.ts'
import { isBenignBrowserHttpNoise } from '../lib/harness/browser-tripwire.ts'
import { SMOKE_LOCALE, attachConsoleTripwire, isBrowserPrerequisiteError, launchChromium, loadChromium, pinBrowserClock } from '../lib/harness/playwright.ts'
import { clientHistoryWindow, projectKey, readSessionEvents, researchWorkspaceGroup } from '../lib/shared/session-log.ts'
import { availableMemoryMBFromMeminfo, availableMemoryMBFromVmStat, classifyHostHealth, HOST_HEALTH_HINT, isHostUnhealthyVerdict, shouldSkipClientLoadStartup } from '../lib/harness/host-health.ts'
import type { HostHealthMetrics, HostHealthVerdict } from '../lib/harness/host-health.ts'
import { acquireRunLock, exitCodeAfterLockRelease, formatRunLockBusy, reportRunLockRelease } from '../lib/harness/run-lock.ts'
import { processStartMsOf } from '../lib/harness/process-tree.ts'
import { assertBlankHeroBrand, dismissCredentialOnboarding, materializeSeedHome, resolveSeedFixture, seedFixtureSize, type MaterializedSeedHome } from './client-load-seed.support.ts'
import { prepareClientLoadReference } from './client-load-reference.support.ts'
import { auditActiveCockpitGeometry, auditBlankHeroScene, auditContextMeterAndAutoDefaults, auditFinalTocAndPrint, auditHubMethodsTab, auditMobileSidebarDrawer, auditZeroPresetSurface } from './client-load-audit.support.ts'
import { auditWindowDragRegions, installStartupRpcBudget, installWebSocketRecoveryHarness, waitAnimationsSettled } from './client-load-resilience.support.ts'
import { dismissPreviewNotice, expandGroup, openSessionById, SIDEBAR_GROUP_CANDIDATES, TAB_TEXT, tabTitleIndex } from '../lib/shared/web-ui-nav.ts'
import { deriveAnchors } from '../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { deliveryFromReceipt, latestFinalDelivery } from '../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { COCKPIT_HOST_OVERRIDE_SELECTORS } from '../../packages/deep-research-pack/src/client/contract/styles.ts'
import type { ChromiumLauncher } from '../lib/harness/playwright.ts'
import type { NavPage } from '../lib/shared/web-ui-nav.ts'
import type { AuditBrowser, AuditPage, HostPresetLike } from './client-load-audit.support.ts'
import type { ElementHandleLike, RequestLike, RouteWebSocketLike, SupportPage } from './client-load-resilience.support.ts'
import type { SmokePage } from './client-load-seed.support.ts'
import { argvValue } from '../lib/shared/cli-entry.ts'
import { errorMessageOf, objectOf } from '../lib/shared/unknown-readers.ts'
import { gitEnv } from '../lib/repo/git-env.ts'
import { sourceIdentityOf } from '../lib/harness/baseline-preflight.ts'

/** 本入口用到的定位器面（同时满足 AuditLocator / SmokeLocator / NavLocator / LocatorLike）。 */
interface ClientLoadLocator {
  first(): ClientLoadLocator
  nth(index: number): ClientLoadLocator
  last(): ClientLoadLocator
  filter(options: { hasText: string | RegExp }): ClientLoadLocator
  locator(selector: string): ClientLoadLocator
  getByRole(role: string, options?: { name?: string | RegExp }): ClientLoadLocator
  getByTestId(testId: string): ClientLoadLocator
  count(): Promise<number>
  isVisible(options?: { timeout?: number }): Promise<boolean>
  innerText(): Promise<string>
  textContent(): Promise<string | null>
  getAttribute(name: string): Promise<string | null>
  boundingBox(): Promise<{ x: number, y: number, width: number, height: number } | null>
  elementHandle(): Promise<ElementHandleLike | null>
  click(options?: { force?: boolean, timeout?: number }): Promise<void>
  waitFor(options: { state: string, timeout?: number }): Promise<void>
  waitFor(options?: { state?: 'attached' | 'detached' | 'visible' | 'hidden', timeout?: number }): Promise<void>
}

/** 本入口用到的 Page 面（AuditPage ∪ SmokePage ∪ NavPage ∪ SupportPage + 导航/采集/事件）。 */
interface ClientLoadPage {
  on(event: 'pageerror', handler: (error: unknown) => void): void
  on(event: 'console', handler: (message: { type(): string, text(): string }) => void): void
  on(event: 'response', handler: (response: { url(): string, status(): number }) => void): void
  on(event: 'requestfailed', handler: (request: { url(): string, failure(): { errorText?: string } | null }) => void): void
  on(event: 'request', handler: (request: RequestLike) => void): void
  off(event: 'request', handler: (request: RequestLike) => void): void
  on(event: 'framenavigated', handler: () => void): void
  on(event: string, handler: (payload: never) => void): void
  evaluate<Arg, Result>(pageFunction: (arg: Arg) => Result | Promise<Result>, arg: Arg): Promise<Result>
  evaluate<Result>(pageFunction: () => Result | Promise<Result>): Promise<Result>
  evaluate(script: string): Promise<unknown>
  locator(selector: string): ClientLoadLocator
  getByRole(role: string, options?: { name?: string | RegExp }): ClientLoadLocator
  getByTestId(testId: string): ClientLoadLocator
  getByText(text: string | RegExp): ClientLoadLocator
  keyboard: { press(key: string): Promise<void>, type(text: string): Promise<void> }
  routeWebSocket(url: string, handler: (socket: RouteWebSocketLike) => void): Promise<void>
  viewportSize(): { width: number, height: number } | null
  setViewportSize(size: { width: number, height: number }): Promise<void>
  setContent(html: string, options?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle' }): Promise<void>
  emulateMedia(options: { media?: 'screen' | 'print' | null, colorScheme?: 'light' | 'dark' | 'no-preference' | null }): Promise<void>
  waitForFunction(fn: (arg: string) => boolean, arg: string, options: { timeout: number }): Promise<unknown>
  waitForFunction(fn: () => boolean, arg: string | null, options: { timeout: number }): Promise<unknown>
  waitForTimeout(ms: number): Promise<void>
  goto(url: string, options: { waitUntil?: 'domcontentloaded' }): Promise<unknown>
  waitForSelector(selector: string, options: { timeout: number }): Promise<unknown>
  screenshot(options: { path: string, fullPage: boolean }): Promise<{ length: number }>
  content(): Promise<string>
  url(): string
  close(): Promise<void>
  addInitScript(script: string): Promise<unknown>
}

/** 本入口用到的 Browser 面（newPage 的 locale 选项；无参调用也满足 AuditBrowser）。 */
interface ClientLoadBrowser {
  newPage(options?: { locale?: string }): Promise<ClientLoadPage>
  close(): Promise<unknown>
}

/** 控制台/HTTP 失败记录（断言收口与落盘 meta 共用）。 */
interface HttpFailure {
  status: number | 'failed'
  url: string
  step?: string
  error?: string | null
}


const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const parsedPort = argvValue('port', null) === null ? null : parsePort(argvValue('port', null))
if (parsedPort !== null && !parsedPort.ok) { console.error(`client-load.entry: --port ${parsedPort.error}`); process.exit(2) }
const EXPLICIT_PORT = parsedPort === null ? null : parsedPort.port
let PORT = EXPLICIT_PORT === null ? await pickFreePort() : EXPLICIT_PORT
if (PORT === null) { console.error('client-load.entry: 找不到空闲端口'); process.exit(2) }

const BOOT_TIMEOUT_MS = 120_000
const RENDER_TIMEOUT_MS = 60_000
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
const LATEST = join(ROOT, 'runtime', 'smoke-workspace', 'client-load-latest.json')
const LOCK_DIR = join(ROOT, 'runtime', 'smoke-workspace', 'client-load.lock')

/** 证据绑定的源码身份：每次运行开头读一次，写入 latest 与失败现场 meta.json。 */
const sourceIdentity = sourceIdentityOf((args) => {
  const result = spawnSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', env: gitEnv('worktree') })
  return result.status === 0 && typeof result.stdout === 'string' ? result.stdout : null
})

const SEED_ARG = argvValue('seed', null)
const seed = SEED_ARG === null ? null : (() => {
  try {
    const fixture = resolveSeedFixture(SEED_ARG, { root: ROOT })
    const materialized = materializeSeedHome({
      fixtureDir: fixture.dir,
      homeDir: join(ROOT, 'runtime', 'smoke-workspace', 'seed-home'),
      workspaceRoot: join(ROOT, 'runtime', 'smoke-workspace', 'seed'),
      repoRoot: ROOT,
      projectKey,
    })
    const { files, bytes } = seedFixtureSize(fixture.dir)
    console.log(`client-load.entry: seed ${fixture.dir}（${files} 文件 / ${(bytes / 1024).toFixed(1)} KB）→ ${materialized.home}`)
    return materialized
  } catch (error) {
    console.error(`client-load.entry: ${errorMessageOf(error)}`)
    process.exit(2)
  }
})()

const home = seed !== null ? seed.home : (process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null)
if (home === null) {
  console.error('client-load.entry: 未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑（或用 --seed 自建 home）')
  process.exit(2)
}
const referenceRoot = seed !== null ? seed.root : ROOT
const workspacePath = seed !== null ? seed.workspace : join(ROOT, 'research-workspace')
const bin = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
if (!existsSync(bin)) { console.error(`client-load.entry: 机制基线源码不在位（${bin}）`); process.exit(2) }

// boot 前自检：vendor 产物 + lib/client.js 新鲜度
{
  const va = assertVendorArtifacts(ROOT)
  if (!va.ok) { console.error(`boot 前自检红：vendor 构建产物缺失（${va.missing.join('、')}）\n${ARTIFACT_REMEDY}`); process.exit(2) }
  const PACK = join(ROOT, 'packages', 'deep-research-pack')
  const bundle = join(PACK, 'lib', 'client.js')
  if (!existsSync(bundle)) { console.error('boot 前自检红：pack 的 lib/client.js 不在——先 pnpm build'); process.exit(2) }
  const newestTs = (dir: string): number => {
    let latest = 0
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      const m = ent.isDirectory() ? newestTs(p) : (/\.(ts|tsx)$/.test(ent.name) ? statSync(p).mtimeMs : 0)
      if (m > latest) latest = m
    }
    return latest
  }
  const srcNewest = Math.max(newestTs(join(PACK, 'src', 'client')), newestTs(join(PACK, 'src', 'lib')))
  if (srcNewest > statSync(bundle).mtimeMs) {
    console.error('boot 前自检红：lib/client.js 旧于 src/client|src/lib——先 pnpm build')
    process.exit(2)
  }
}

function hostFreeMB(): number | null {
  try {
    if (process.platform === 'darwin') return availableMemoryMBFromVmStat(execFileSync('vm_stat', { encoding: 'utf8' }))
    if (process.platform === 'linux') return availableMemoryMBFromMeminfo(readFileSync('/proc/meminfo', 'utf8'))
  } catch { return null }
  return Math.round(freemem() / 1024 / 1024)
}

{
  const startupHost = { load1: Number((loadavg()[0] ?? 0).toFixed(2)), freeMB: hostFreeMB() ?? undefined, cpuCount: cpus().length }
  const startupHealth = classifyHostHealth(startupHost)
  if (shouldSkipClientLoadStartup(startupHealth) && process.env.DSH_CLIENT_LOAD_ALLOW_UNHEALTHY !== '1') {
    console.error(`client-load.entry: NOT-RUN — 主机内存不足或未知（${startupHealth.reasons.join('；')}）\n${HOST_HEALTH_HINT}`)
    try {
      mkdirSync(dirname(LATEST), { recursive: true })
      writeFileSync(LATEST, JSON.stringify({ at: new Date().toISOString(), status: 'NOT-RUN', dir: null, failures: [], skipped: [], commit: sourceIdentity.commit, dirty: sourceIdentity.dirty, host: { ...startupHost, ...startupHealth } }, null, 2))
    } catch { /* ignore */ }
    process.exit(2)
  }
  if (startupHealth.unhealthy) {
    console.warn(`client-load.entry: WARN — 主机高负载（${startupHealth.reasons.join('；')}），内存充足（${startupHealth.freeMB}MB），继续实跑真浏览器`)
  }
}

const sessionsRoot = join(home, 'sessions')
const sessionGroup = researchWorkspaceGroup(sessionsRoot, workspacePath)
if (sessionGroup === undefined) {
  console.error(`client-load.entry: ${sessionsRoot} 下没有含 "research-workspace" 的会话组`)
  process.exit(2)
}
const { boundSession, unboundCandidates, fileFaceOf } = prepareClientLoadReference({ root: referenceRoot, sessionsRoot, sessionGroup })
const expectedFace = boundSession !== null ? fileFaceOf(boundSession.slug) : null

const isolatedHome = seed !== null ? null : join(ROOT, 'runtime', 'smoke-workspace', `client-load-home-${process.pid}`)
const bootHome = isolatedHome ?? home
if (isolatedHome !== null) {
  rmSync(isolatedHome, { recursive: true, force: true })
  mkdirSync(isolatedHome, { recursive: true })
  for (const sub of ['profiles', 'sessions', 'storages']) {
    const src = join(home, sub)
    if (existsSync(src)) {
      cpSync(src, join(isolatedHome, sub), {
        recursive: true,
        filter: p => !p.endsWith('/session.lock') && !p.endsWith('/channel-start.lock'),
      })
    }
  }
}

// agent-team / ui-agent-team 由 dsh-base 与 dsh-web-app 原生内置，无需再手拼 TEAM_ROW。
const teamPatchPath = join(ROOT, 'runtime', 'smoke-workspace', 'client-load-team.overlay.yml')
mkdirSync(dirname(teamPatchPath), { recursive: true })
writeFileSync(teamPatchPath, readFileSync(join(ROOT, 'tools', 'record', 'research.overlay.yml'), 'utf8'), 'utf8')

/** `workspace/create` 返回的 workspace id（两种既有形态：`workspace.workspaceId` / 顶层 `workspaceId`）。 */
const workspaceIdOf = (value: unknown): string | null => {
  const nested = objectOf(objectOf(value)?.workspace)
  const nestedId = nested?.workspaceId
  if (typeof nestedId === 'string') return nestedId
  const directId = objectOf(value)?.workspaceId
  return typeof directId === 'string' ? directId : null
}

/** `session/create` 返回的会话 id（两种既有形态：`sessionId` / `id`）。 */
const sessionIdOf = (value: unknown): string | null => {
  const sessionId = objectOf(value)?.sessionId
  if (typeof sessionId === 'string') return sessionId
  const id = objectOf(value)?.id
  return typeof id === 'string' ? id : null
}

/** `agentPresets/list` 的 presets 列表（非该形状 → 空表）。 */
const presetsOf = (value: unknown): HostPresetLike[] => {
  const presets = objectOf(value)?.presets
  if (!Array.isArray(presets)) return []
  return presets.map(p => (p !== null && typeof p === 'object' ? p as HostPresetLike : {}))
}

/** 结构兼容自检（编译期）：页面面必须同时满足各 support 件的鸭子类型。 */
function pageFacesOf(page: ClientLoadPage): { audit: AuditPage, support: SupportPage, smoke: SmokePage, nav: NavPage } {
  return { audit: page, support: page, smoke: page, nav: page }
}

/** 主机不健康原因（null = 无主机健康记录）。 */
const hostReasonsOf = (health: (HostHealthVerdict & HostHealthMetrics) | null): string[] => health?.reasons ?? []

/** 结构兼容自检（编译期）：浏览器面必须满足 AuditBrowser。 */
function auditBrowserOf(browser: ClientLoadBrowser): AuditBrowser {
  return browser
}

/** RPC 失败体：优先 `result.error`，否则整份 body（失败文案的既有取法）。 */
const rpcFailureDetailOf = (body: unknown): unknown => {
  const result = objectOf(objectOf(body)?.result)
  if (result === null || !('error' in result)) return body
  return result.error ?? body
}

const rpc = makeRpc({ prefix: 'cls-', errorOf: (ep: string, body: unknown) => `${ep} 失败：${JSON.stringify(rpcFailureDetailOf(body)).slice(0, 200)}` })
async function boot(port: number) {
  // 自动端口时 bootOnFreePort 会再次 pick；外层 catch 的 reclaimPort(PORT) 必须针对
  // 真正尝试过的端口，而不是初始 pick（BUG-1206）。
  PORT = port
  const stale = await reclaimPort(port)
  if (stale !== null) {
    console.error(`client-load.entry: 端口 ${port} 预收割失败：${stale}`)
    releaseLock()
    process.exit(2)
  }
  try {
    const { child: c, token: t } = await bootWeb({ bin, cwd: ROOT, profile: 'web', patchPath: teamPatchPath, port, env: scrubbedEnv({ DSH_HOME: bootHome }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 800, detached: false })
    return { child: c, token: t }
  } catch (error) {
    const leak = await reclaimPort(port)
    if (leak !== null) console.error(`client-load.entry: ${leak}`)
    throw error
  }
}

const failures: string[] = []
let lockHeld = false
const releaseLock = (): boolean => {
  if (!lockHeld) return true
  const released = reportRunLockRelease(LOCK_DIR, message => { console.error(`client-load.entry: ${message}`) })
  if (released) lockHeld = false
  return released
}
const skipped: string[] = []
let lastStep = ''
const step = (ok: boolean, label: string, info = ''): void => { lastStep = label; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${info ? `（${info}）` : ''}`); if (!ok) failures.push(info ? `${label}（${info}）` : label) }

/** 确认真浏览器加载后的旧 seed 会话仍归在 v3 workspace 身份里（不是把 cwd 当归属）。 */
async function auditSeedWorkspaceMembership(
  homeDir: string,
  workspaceId: string,
  seeded: MaterializedSeedHome,
  check: typeof step,
): Promise<void> {
  const file = join(homeDir, 'storages', 'workspace.json')
  let version: unknown
  let memberIds: unknown[] | null = null
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
      const root = objectOf(parsed)
      version = objectOf(root?.unit)?.version
      const workspaces = objectOf(objectOf(root?.tables)?.workspaces)
      memberIds = workspaces?.[workspaceId] === undefined
        ? null
        : (() => {
          const ids = objectOf(workspaces[workspaceId])?.sessionIds
          return Array.isArray(ids) ? ids : null
        })()
    } catch {
      /* wait for registry persistence after startup */
    }
    if (version === 3 && memberIds !== null) break
    await wait(100)
  }
  check(version === 3, 'client-load seed：DSH Workspace store 已升 v3', `version=${String(version)}`)
  const expectedIds = seeded.sessions.map(session => session.sessionId)
  const missing = memberIds === null ? expectedIds : expectedIds.filter(id => !memberIds.includes(id))
  check(memberIds !== null && missing.length === 0, 'client-load seed：显式 workspace/create 后旧会话仍在 v3 sessionIds', `workspace=${workspaceId.slice(0, 8)} members=${String(memberIds?.length)} missing=${missing.join(',') || 'none'}`)
}

/** 在真实 composer 里按 `/` / `@`，验证拆包后的命令与候选服务、本地化过滤和 /lens 执行。 */
async function auditResearchComposer(page: ClientLoadPage, check: typeof step): Promise<void> {
  const composer = page.locator('[data-composer-input]').first()
  const visible = await composer.isVisible({ timeout: 5_000 }).catch(() => false)
  check(visible, 'composer 对目标会话可见（供 / 与 @ 真交互）')
  if (!visible) return
  const clear = async (): Promise<void> => {
    await composer.click({ timeout: 3_000 }).catch(() => {})
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
    await wait(100)
  }
  const menuName = /触发候选建议|Trigger suggestions/
  const waitMenu = (): Promise<boolean> =>
    page.getByRole('listbox', { name: menuName }).first().waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
  const waitMenuText = (text: string): Promise<boolean> =>
    page.waitForFunction((needle: string) => {
      const menus = [...document.querySelectorAll('[role="listbox"]')]
      return menus.some(menu => menu.textContent.includes(needle))
    }, text, { timeout: 15_000 }).then(() => true).catch(() => false)

  await clear()
  await page.keyboard.type('/')
  const slashVisible = await waitMenu()
  const slashText = slashVisible ? await page.getByRole('listbox', { name: menuName }).first().innerText().catch(() => '') : ''
  check(slashVisible && slashText.includes('分析视角') && slashText.includes('研究方法') && !/permission|权限/i.test(slashText),
    '真实 composer 输入 /：研究指令在场且 /permission 被过滤', `menu=${slashVisible} bytes=${slashText.length}`)
  await clear()
  await page.keyboard.type('/研究')
  const localizedHit = await page.waitForFunction(() => {
    const menu = [...document.querySelectorAll('[role="listbox"]')]
      .find(el => /触发候选建议|Trigger suggestions/.test(el.getAttribute('aria-label') ?? ''))
    const text = menu?.textContent ?? ''
    return text.includes('研究方法') && !text.includes('分析视角')
  }, null, { timeout: 10_000 }).then(() => true).catch(() => false)
  check(localizedHit, '真实 composer 以中文“研究”检索仍命中“研究方法”（命令候选反射补丁有效）')

  await clear()
  await page.keyboard.type('/lens')
  const lensCommand = await waitMenu().then(async (open) => {
    if (!open) return false
    const option = page.getByRole('listbox', { name: menuName }).first().getByRole('option', { name: /分析视角|Analysis lens/ }).first()
    const optionVisible = await option.isVisible({ timeout: 8_000 }).catch(() => false)
    if (optionVisible) await option.click({ timeout: 5_000 }).catch(() => {})
    return optionVisible
  })
  const popup = page.getByRole('listbox', { name: /\/lens 匹配项|\/lens matches/ }).first()
  const popupVisible = lensCommand && await popup.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
  let lensExecuted = false
  if (popupVisible) {
    const lens = popup.getByRole('option', { name: /官方口径|Official/ }).first()
    const pick = await lens.isVisible({ timeout: 5_000 }).catch(() => false)
    if (pick) await lens.click({ timeout: 5_000 }).catch(() => {})
    lensExecuted = pick && await page.waitForFunction(() => {
      const el = document.querySelector('[data-composer-input]')
      return (el?.textContent ?? '').includes('分析视角')
    }, null, { timeout: 8_000 }).then(() => true).catch(() => false)
  }
  check(lensExecuted, '真实 composer 选中 /lens → 选“官方口径”后草稿出现分析视角指令')
  await clear()

  await page.keyboard.type('@')
  const evidence = await waitMenuText('研究证据卡')
  const plan = await waitMenuText('研究计划节点')
  check(evidence && plan, '真实 composer 输入 @：研究证据卡/研究计划节点候选分区在场', `evidence=${evidence} plan=${plan}`)
  await clear()
}

let page: ClientLoadPage | null = null
let browser: ClientLoadBrowser | null = null
const consoleErrors: string[] = []
const pageErrors: string[] = []
const httpFailures: HttpFailure[] = []
let artifactsSaved: string | null = null
let lastHostHealth: (HostHealthVerdict & HostHealthMetrics) | null = null

const writeLatest = (status: string, dir: string | null = null): void => {
  try { mkdirSync(dirname(LATEST), { recursive: true }); writeFileSync(LATEST, JSON.stringify({ at: new Date().toISOString(), status, dir, failures: failures.slice(0, 8), skipped: skipped.slice(0, 8), commit: sourceIdentity.commit, dirty: sourceIdentity.dirty }, null, 2)) } catch { /* ignore */ }
}

if (!acquireRunLock({ lockDir: LOCK_DIR, processStartMsOf, onBusy: (pid, reason) => { console.error(`client-load.entry: ${formatRunLockBusy(pid, reason)}`); process.exit(2) } })) process.exit(2)
lockHeld = true
let lockAlreadyFailed = false
process.on('exit', (code) => {
  process.exitCode = lockAlreadyFailed ? 1 : exitCodeAfterLockRelease(code, releaseLock())
})

// 先核对 Chromium 可用性，缺失时直接 exit 2（NOT-RUN），不必白起一整套 DSH Web（BUG-788）。
let preBrowser: ClientLoadBrowser | null = null
try {
  const chromiumApi: ChromiumLauncher<ClientLoadBrowser> = await loadChromium(ROOT)
  preBrowser = await launchChromium(chromiumApi)
} catch (error) {
  const released = releaseLock()
  if (isBrowserPrerequisiteError(error)) {
    writeLatest('NOT-RUN')
    console.error(`client-load.entry: NOT-RUN — ${error.message}`)
    process.exit(exitCodeAfterLockRelease(2, released))
  }
  throw error
}

let child: Awaited<ReturnType<typeof boot>>['child']
let token: string
try {
  const booted = await bootOnFreePort({ explicitPort: EXPLICIT_PORT, pick: pickFreePort, boot, onRetry: ({ port, attempt, attempts }) => { console.error(`client-load.entry: 端口 ${port} 被抢占，重选（${attempt}/${attempts}）`) } })
  PORT = booted.port
  ;({ child, token } = booted.value)
} catch (error) {
  await preBrowser.close().catch(() => {})
  const leaked = await reclaimPort(PORT)
  failures.push(`启动失败，未进入浏览器验收${leaked === null ? '' : `；${leaked}`}`)
  releaseLock()
  throw error
}

/** 通道子进程此刻是否仍存活（每次调用重读——wait 之后必须复查，不复用旧收窄结果）。 */
const stillAlive = (): boolean => child.exitCode === null && child.signalCode === null

const saveArtifacts = async (reason: string, extra: Record<string, unknown> = {}): Promise<string | null> => {
  if (page === null || artifactsSaved !== null) return artifactsSaved
  const dir = join(ROOT, 'runtime', 'smoke-workspace', `client-load-${new Date().toISOString().replace(/[:.]/g, '-')}`)
  try {
    mkdirSync(dir, { recursive: true })
    await page.screenshot({ path: join(dir, 'page.png'), fullPage: true }).catch(() => {})
    writeFileSync(join(dir, 'page.html'), await page.content().catch(() => ''))
    writeFileSync(join(dir, 'console.txt'), consoleErrors.join('\n'))
    const host = { load1: Number((loadavg()[0] ?? 0).toFixed(2)), freeMB: hostFreeMB() ?? undefined, cpuCount: cpus().length }
    lastHostHealth = { ...host, ...classifyHostHealth(host) }
    writeFileSync(join(dir, 'meta.json'), JSON.stringify({ reason, at: new Date().toISOString(), failures, skipped, commit: sourceIdentity.commit, dirty: sourceIdentity.dirty, url: page.url(), lastStep, httpFailures, extra, consoleErrors, pageErrors, host: lastHostHealth }, null, 2))
    artifactsSaved = dir
    writeLatest('FAIL', dir)
    console.error(`client-load.entry: 失败现场 ${dir}`)
    return dir
  } catch { return null }
}

const bodyTextOf = (p: ClientLoadPage): Promise<string> => p.evaluate(() => document.body.innerText)
const segFrom = (text: string, key: Parameters<typeof tabTitleIndex>[1]): string => { const i = tabTitleIndex(text, key); return text.slice(i < 0 ? 0 : i) }

async function openRightTab(p: ClientLoadPage, tabPattern: RegExp): Promise<boolean> {
  const expand = p.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i }).first()
  if (await expand.isVisible().catch(() => false)) { await expand.click({ timeout: 6_000 }).catch(() => {}); await wait(800) }
  const existingTab = p.getByRole('tab', { name: tabPattern }).first()
  if (await existingTab.isVisible().catch(() => false)) { await existingTab.click({ timeout: 5_000 }).catch(() => {}); await wait(600); return true }
  const tryGuideStatus = async () => {
    if (tabPattern !== TAB_TEXT.status) return false
    const guideBtn = p.locator('[data-testid="guide-open-status"]').first()
    if (await guideBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await guideBtn.click({ timeout: 5_000 }).catch(() => {})
      await wait(1_000)
      return true
    }
    return false
  }
  if (await tryGuideStatus()) return true
  const capsule = p.getByRole('button', { name: tabPattern }).first()
  if (await capsule.isVisible({ timeout: 2_000 }).catch(() => false)) { await capsule.click({ timeout: 5_000 }).catch(() => {}); await wait(1_000); return true }
  const addTab = p.getByRole('button', { name: /New tab|新标签页/i }).first()
  if (await addTab.isVisible().catch(() => false)) {
    await addTab.click({ timeout: 5_000 }).catch(() => {})
    await wait(1_000)
    if (await tryGuideStatus()) return true
    if (await capsule.isVisible({ timeout: 4_000 }).catch(() => false)) { await capsule.click({ timeout: 5_000 }).catch(() => {}); await wait(1_000); return true }
  }
  return false
}

async function selectSession(p: ClientLoadPage, sessionId: string, title: string | null): Promise<boolean> {
  const first = await openSessionById(p, sessionId, title)
  if (first.found && first.opened) return true
  for (const group of SIDEBAR_GROUP_CANDIDATES) {
    await expandGroup(p, group)
    const retry = await openSessionById(p, sessionId, title)
    if (retry.found && retry.opened) return true
  }
  return false
}

async function waitForJsonFile(file: string, predicate: (value: Record<string, unknown>) => boolean, timeoutMs = 8_000): Promise<Record<string, unknown> | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
      const record = objectOf(parsed)
      if (record !== null && predicate(record)) return record
    } catch { /* wait */ }
    await wait(150)
  }
  return null
}

let prerequisiteMissing = false
try {
  // ── ① 启动 RPC + 真浏览器加载装配 ─────────────────────────────────────────────
  const base = `http://127.0.0.1:${PORT}`
  const cookie = await authenticate(base, token)
  const ws = await rpc(base, cookie, 'workspace/create', { request: { path: workspacePath } })
  const workspaceId = workspaceIdOf(ws)
  step(typeof workspaceId === 'string', '研究工作区已注册（workspace/create 幂等）', String(workspaceId).slice(0, 8))
  if (seed !== null && typeof workspaceId === 'string') {
    await auditSeedWorkspaceMembership(seed.home, workspaceId, seed, step)
  }
  const created = await rpc(base, cookie, 'session/create', { request: { workspaceId, agentPreset: 'lead' } })
  const probeSessionId = sessionIdOf(created)
  step(typeof probeSessionId === 'string', '探针会话已建在 research-workspace', String(probeSessionId).slice(8, 16))
  await rpc(base, cookie, 'session/rename', { request: { sessionId: probeSessionId, title: '薄装配探针会话' } })

  const launchedBrowser = preBrowser
  browser = launchedBrowser
  const loadedPage = await launchedBrowser.newPage({ locale: SMOKE_LOCALE })
  page = loadedPage
  pageFacesOf(loadedPage)
  auditBrowserOf(launchedBrowser)
  const urls: string[] = []
  const tripwire = attachConsoleTripwire(page)
  const rpcBudget = installStartupRpcBudget(page)
  const wsHarness = await installWebSocketRecoveryHarness(page)
  page.on('pageerror', err => pageErrors.push(String(err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()) })
  await pinBrowserClock(page)
  page.on('response', (r) => { urls.push(r.url()); if (r.status() >= 400 && httpFailures.length < 50) httpFailures.push({ status: r.status(), url: r.url(), step: lastStep }) })
  page.on('requestfailed', (req) => { if (httpFailures.length < 50) httpFailures.push({ status: 'failed', url: req.url(), error: req.failure()?.errorText ?? null, step: lastStep }) })

  await page.goto(`${base}/?token=${token}`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => /New Research|新研究|New Session|新会话/.test(document.body.innerText), null, { timeout: RENDER_TIMEOUT_MS }).catch(() => {})
  await waitAnimationsSettled(page)
  rpcBudget.audit(step)
  const bootBody = await bodyTextOf(page)
  step(!bootBody.includes('Failed to load plugins'), '页面无 "Failed to load plugins" 横幅')
  step(urls.some(u => u.includes('/plugins/??') && u.includes('dsh-deep-research-pack/client.js')), '/plugins/ 批次实载 dsh-deep-research-pack/client.js')

  let overlay = await dismissPreviewNotice(page)
  if (overlay === 'unknown' || overlay === 'stuck') { await wait(1_000); overlay = await dismissPreviewNotice(page) }
  step(overlay === 'dismissed' || overlay === 'absent', '首屏 Preview Notice 可关闭（未见或已关闭）', `overlay=${overlay}`)
  // 凭据引导与 seed 无关：无凭据的新 home 也会弹「开始使用」；不关掉它的 mask 会拦截后续所有点击（BUG-757）。
  await dismissCredentialOnboarding(page, 2_000)

  // 空白新会话 Hero 品牌标题：SousaHeroBrand 在场，且原生「探索未至之境 / 预览版」已被契约锚点样式隐藏
  const heroCheck = await assertBlankHeroBrand(page, { title: 'Sousa 深度研究', badge: '研究助手' })
  step(heroCheck.ok, '空白首屏 Hero 显示 Sousa 深度研究 · 研究助手且隐藏原生探索未至之境/预览版', heroCheck.detail)
  // 0.4 的 Preview Notice 可能在首轮 5s 窗口之后才挂出（高负载下实测）；Hero 读完后、窄屏点击前再收一次。
  await dismissPreviewNotice(page)
  await auditBlankHeroScene(page, COCKPIT_HOST_OVERRIDE_SELECTORS['blank-hero'], step, wait)
  await auditWindowDragRegions(page, 'blank-hero', step)
  await dismissPreviewNotice(page)
  await auditMobileSidebarDrawer(page, step, wait)

  // ── ② 零选择器装配 + Host 全量注册健康检查 ─────────────────────────────────────────
  const hostRoster = await rpc(base, cookie, 'agentPresets/list', {})
  await auditZeroPresetSurface(page, { hostPresets: presetsOf(hostRoster), rolePickerIssues, rpc, base, cookie, step, wait })

  // ── ③ 绑定会话：Host 投影标 + 顶栏胶囊 + 右栏「研究状态」真 CSS 轨道与磁盘对账 ──
  const boundOk = boundSession !== null && expectedFace !== null
  step(boundOk, '磁盘侧找到绑定 run 的带历史会话', boundOk ? `drt_${boundSession.slug}` : '缺')
  if (boundOk) {
    // 2026-12-28：点击前必须先验证冷启动已自愈过期 ver:1 缓存——不得靠点击后现场重算掩盖 pending 与跨区跳动。
    const preDeliveredRow = page.locator(
      `[data-sidebar-section="delivered"] [data-row-key="session:${boundSession.sessionId}"][data-research-row-phase="delivered"]`,
    ).first()
    const preDeliveredReady = await preDeliveredRow.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
    const prePendingSections = await page.locator('[data-sidebar-section="pending"]').count().catch(() => -1)
    const prePendingRows = await page.locator('[data-research-row-pending]').count().catch(() => -1)
    step(prePendingSections === 0 && prePendingRows === 0, '点击前启动态无残留「研究档案识别中」', `sections=${prePendingSections} rows=${prePendingRows}`)
    step(preDeliveredReady, '点击前目标报告已凭冷对账位于「研究报告」', `session=${boundSession.sessionId}`)
    const activePage = page
    const snapshotSidebar = async (): Promise<{ sections: Record<string, string>; otherExpanded: string | null }> => activePage.evaluate(() => {
      const sections: Record<string, string> = {}
      document.querySelectorAll('[data-sidebar-section] [data-row-key^="session:"]').forEach((el) => {
        const key = el.getAttribute('data-row-key')
        const sec = el.closest('[data-sidebar-section]')?.getAttribute('data-sidebar-section')
        if (key !== null && sec !== null && sec !== undefined) sections[key] = sec
      })
      const otherExpanded = document.querySelector('[data-row-key="overflow:other-chats"]')?.getAttribute('aria-expanded') ?? null
      return { sections, otherExpanded }
    })
    const beforeClick = await snapshotSidebar()

    const opened = await selectSession(page, boundSession.sessionId, boundSession.title)
    step(opened, '绑定会话经 openSessionById 可开', boundSession.title)
    if (opened) {
      await wait(2_000)
      const afterClick = await snapshotSidebar()
      const shiftedRows = Object.entries(beforeClick.sections)
        .filter(([key, sec]) => afterClick.sections[key] !== sec)
        .map(([key, sec]) => `${key}:${sec}->${afterClick.sections[key] ?? 'unmounted/collapsed'}`)
      const otherFlippedOpen = beforeClick.otherExpanded === 'false' && afterClick.otherExpanded === 'true'
      step(shiftedRows.length === 0 && !otherFlippedOpen, '点击报告后左栏零跨组跳动且不意外展开「其他对话」', `shifted=${shiftedRows.join(',') || 'none'} other=${beforeClick.otherExpanded}->${afterClick.otherExpanded}`)
      // V5.5 Act 4B：左栏点击已交付报告自动进入全屏三栏精读台，点「返回对话分屏」单次退出回分屏对话。
      const autoBackBtn = page.locator('[data-testid="final-back-to-chat"]').first()
      if (await autoBackBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
        const autoLayout = await page.locator('[data-final-layout]').first().getAttribute('data-final-layout').catch(() => null)
        step(autoLayout === 'studio', 'V5.5 Act 4B：点击已交付报告自动进入宽幕精读台并展示「返回对话分屏」', `layout=${autoLayout}`)
        await autoBackBtn.click({ timeout: 5_000 }).catch(() => {})
        await wait(500)
      }
      await auditResearchComposer(page, step)
      const rowPhase = await page.locator('[data-research-row-phase]').first().getAttribute('data-research-row-phase').catch(() => null)
      step(Boolean(rowPhase), '左栏 Host researchRun 投影状态标在场', `phase=${rowPhase ?? '缺'}`)
      const pill = page.locator('[data-testid="research-header-pill"]').first()
      step(await pill.isVisible().catch(() => false), '顶栏研究进度胶囊在场')

      const statusOpened = await openRightTab(page, TAB_TEXT.status)
      step(statusOpened, '「研究状态」页签可打开')
      if (statusOpened) {
        const hero = page.locator('[data-testid="research-focus-hero"]').first()
        const boundFace = page.locator('[data-research-face="bound"]').first()
        const [statusBoundOk, heroVisible] = await Promise.all([
          boundFace.waitFor({ state: 'attached', timeout: 20_000 }).then(() => true).catch(() => false),
          hero.waitFor({ state: 'visible', timeout: 20_000 }).then(() => true).catch(() => false),
        ])
        const faceMarker = await page.evaluate(() => document.querySelector('[data-research-face]')?.getAttribute('data-research-face') ?? '')
        step(statusBoundOk && faceMarker === 'bound' && heroVisible, '状态页正向绑定 + Focus Hero 在场', `face=${faceMarker}`)
        if (heroVisible) await auditActiveCockpitGeometry(page, '[data-research-face]', 'status-tab', step)

        const { events } = readSessionEvents(boundSession.logPath)
        const windowed = clientHistoryWindow(events)
        const receiptPath = join(expectedFace.base, 'delivered.json')
        const receipt: unknown = existsSync(receiptPath) ? JSON.parse(readFileSync(receiptPath, 'utf8')) : null
        const delivery = latestFinalDelivery(windowed, workspacePath) ?? deliveryFromReceipt(receipt, boundSession.slug)
        const delivered = delivery !== null
        const anchors = deriveAnchors(windowed, { question: expectedFace.hasQuestion, delivered })
        const loopExpected = anchors[1] !== undefined && anchors[1].state !== 'upcoming'

        const rail = await page.evaluate(() => {
          const pills = [...document.querySelectorAll('[data-step-key]')]
          const ev = pills.find(n => n.getAttribute('data-step-key') === 'evidence')
          return {
            cur: pills.filter(n => n.getAttribute('data-step-state') === 'current').length,
            done: pills.filter(n => n.getAttribute('data-step-state') === 'done').length,
            reentry: ev === undefined ? null : getComputedStyle(ev).outlineStyle,
          }
        })
        const actualFace = fileFaceOf(boundSession.slug, { delivered }) ?? expectedFace
        const expectedCur = actualFace.steps.filter(s => s.state === 'current').length
        const expectedDone = actualFace.steps.filter(s => s.state === 'done').length
        step(rail.cur === expectedCur && rail.done === expectedDone, '轨道真 CSS 步态与磁盘 deriveSteps 对账', `cur=${rail.cur}/${expectedCur} done=${rail.done}/${expectedDone}`)
        const reentryExpected = loopExpected && actualFace.versions >= 2
        step(reentryExpected ? rail.reentry === 'dashed' : (rail.reentry === null || rail.reentry === 'none'), '重入点虚线描边与 deriveAnchors 同源（仅真实 rerun 版本）', `outline=${rail.reentry} versions=${String(actualFace.versions)}`)
        const evMatch = segFrom(await bodyTextOf(page), 'status').match(/证据 (\d+) 份/)
        step(Number(evMatch?.[1]) === expectedFace.evidenceCount, '证据计数与磁盘真值一致', `UI=${evMatch?.[1] ?? '缺'} disk=${expectedFace.evidenceCount}`)

        // ── ④ 「终稿」页签：交付门 → 真 CSS 滚动口 + 全屏三栏精读台 ──────────
        if (delivered) {
          const door = page.getByRole('button', { name: /读终稿|Open final/ }).first()
          const doorOk = await door.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false)
          step(doorOk, '已交付态「读终稿」交付门在场')
          if (doorOk) {
            await door.click({ timeout: 5_000 }).catch(() => {})
            const toolbar = page.locator('[data-testid="final-toolbar"]').first()
            const tbOk = await toolbar.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false)
            step(tbOk, '交付门打开「终稿」页签且合一工具栏在场')
            if (tbOk) {
              const scrollProbe = await page.evaluate(() => {
                const tb = document.querySelector('[data-testid="final-toolbar"]')
                const root = tb?.parentElement
                const scroller = root === null || root === undefined
                  ? null
                  : [...root.children].find(c => getComputedStyle(c).overflowY === 'auto')
                if (scroller === null || scroller === undefined) return { ok: false, why: 'no scroller' }
                const overflows = scroller.scrollHeight > scroller.clientHeight + 4
                scroller.scrollTop = 200
                return { ok: overflows && scroller.scrollTop > 0, why: `sh=${scroller.scrollHeight} ch=${scroller.clientHeight} top=${scroller.scrollTop}` }
              })
              step(scrollProbe.ok, '终稿页签真 CSS 滚动口可滚不被裁', scrollProbe.why)
              await auditFinalTocAndPrint(page, browser, step, wait)
              const fsToggle = page.locator('[data-testid="final-fullscreen-toggle"]').first()
              if (await fsToggle.isVisible().catch(() => false)) {
                await fsToggle.click({ timeout: 5_000 }).catch(() => {})
                await wait(500)
                const layout = await page.locator('[data-final-layout]').first().getAttribute('data-final-layout').catch(() => null)
                const backToChatBtn = page.locator('[data-testid="final-back-to-chat"]').first()
                const backVisible = await backToChatBtn.isVisible().catch(() => false)
                step(layout === 'studio' && backVisible, '终稿全屏切换为三栏精读台（studio）并显示「返回对话分屏」', `layout=${layout} back=${backVisible}`)
                if (layout === 'studio') {
                  await auditActiveCockpitGeometry(page, '[data-final-layout]', 'final-studio', step)
                  await auditWindowDragRegions(page, 'final-studio', step)
                }
                await (backVisible ? backToChatBtn : fsToggle).click({ timeout: 5_000 }).catch(() => {})
                await wait(300)
              }
            }
          }
        }
      }

      // ── ⑤ ContextMeter C1 语义隐藏 + 纯自动态默认胶囊隐身 ──────────
      await auditContextMeterAndAutoDefaults(page, COCKPIT_HOST_OVERRIDE_SELECTORS['context-meter'], step, seed !== null)
    }
  }

  // ── ⑥ 未绑定会话负例：无跨会话串台 ──────────────────────────────────────────────
  const negId = unboundCandidates[0]?.sessionId ?? probeSessionId
  const negTitle = unboundCandidates[0]?.title ?? '薄装配探针会话'
  const negOpened = await selectSession(page, String(negId), negTitle)
  step(negOpened, '未绑定负例会话可开', negTitle)
  if (negOpened) {
    await openRightTab(page, TAB_TEXT.status)
    await wait(1_200)
    const negFace = await page.evaluate(() => document.querySelector('[data-research-face]')?.getAttribute('data-research-face') ?? '')
    const negText = segFrom(await bodyTextOf(page), 'status')
    step(negFace !== 'bound' && /未绑定|not bound/i.test(negText), '未绑定会话如实展示未绑定态（零跨会话串台）', `face=${negFace}`)
  }

  // ── ⑦ 左栏底部「研究档案」抽屉（方案 A 绿框）+ 全局全幅「方法库」与红框「开题默认」弹窗 ──
  const archivesSection = page.locator('[data-testid="sidebar-archives-section"]').first()
  const archivesVisible = await archivesSection.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false)
  step(archivesVisible, '左栏底部「研究档案」抽屉在场')
  if (archivesVisible) {
    const modeAllBtn = archivesSection.locator('[data-testid="sidebar-archives-mode-all"]').first()
    if (await modeAllBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await modeAllBtn.click({ timeout: 5_000 }).catch(() => {})
    }
    const toggleBtn = archivesSection.locator('[data-testid="sidebar-archives-toggle"]').first()
    const isExpanded = (await toggleBtn.getAttribute('aria-expanded').catch(() => 'false')) === 'true'
    if (!isExpanded) await toggleBtn.click({ timeout: 5_000 }).catch(() => {})
    await archivesSection.locator('[data-hub-run-ownership="owned"]').first().waitFor({ state: 'visible', timeout: 8_000 }).catch(() => {})
    const ownedRows = await archivesSection.locator('[data-hub-run-ownership="owned"]').count().catch(() => 0)
    step(ownedRows >= 1, '左栏「研究档案」条目经 Host researchRun 精确归属', `owned=${ownedRows}`)

    if (seed !== null) {
      const multiRow = archivesSection.locator('[data-hub-run-slug="obs02-multi-variant"]').first()
      const quickRow = archivesSection.locator('[data-hub-run-slug="obs02-single-brief-quick"]').first()
      const multiOk = await multiRow.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
      const quickOk = await quickRow.isVisible().catch(() => false)
      const multiTitleAttr = multiOk ? ((await multiRow.locator('[title]').first().getAttribute('title').catch(() => '')) ?? '') : ''
      step(multiOk && quickOk, 'OBS-02 左栏研究档案渲染多版本/多 HTML 与单版简报归档夹具', `multi=${multiOk} quick=${quickOk}`)
      step(multiOk && !multiTitleAttr.includes('delivered.json invalid'), 'OBS-02 UI-08 delivered.json invalid 本地化不泄裸英文', multiTitleAttr.slice(0, 120))

      if (quickOk) {
        await quickRow.click({ timeout: 5_000 }).catch(() => {})
        const roBanner = page.locator('[data-testid="final-readonly-context-banner"]').first()
        const roOk = await roBanner.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
        const briefOpt = page.locator('[data-testid="final-toolbar"]').getByRole('radio', { name: /^(简报|Brief)$/ }).first()
        const briefVisible = await briefOpt.isVisible().catch(() => false)
        const briefBtnFallback = await page.locator('[data-testid="final-toolbar"] button, [data-testid="final-toolbar"] [role="tab"]').filter({ hasText: /^(简报|Brief)$/ }).first().isVisible().catch(() => false)
        step(roOk, 'OBS-02 UI-13 归档终稿显示只读隔离警示带', `roBanner=${roOk}`)
        step(briefVisible || briefBtnFallback, 'OBS-02 UI-15 单版 v1 回退展示 final/brief.json 简报入口', `radio=${briefVisible} btn=${briefBtnFallback}`)
        const claimsOpt = page.locator('[data-testid="final-toolbar"] button, [data-testid="final-toolbar"] [role="radio"], [data-testid="final-toolbar"] [role="tab"]').filter({ hasText: /核查清单|Claims|Claim/ }).first()
        if (await claimsOpt.isVisible().catch(() => false)) {
          await claimsOpt.click({ timeout: 5_000 }).catch(() => {})
          const absentBox = page.locator('[data-testid="final-claims-absent"]').first()
          const absentOk = await absentBox.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false)
          const retryCnt = await absentBox.locator('button').count().catch(() => 0)
          step(absentOk && retryCnt === 0, 'OBS-02 UI-09 豁免 claims.json 报告展示空说明且无重试钮', `absent=${absentOk} retry=${retryCnt}`)
        } else {
          step(false, 'OBS-02 UI-09 豁免 claims.json 报告展示空说明且无重试钮', 'claims tab missing')
        }
      } else {
        step(false, 'OBS-02 单版简报归档夹具', 'obs02-single-brief-quick row missing')
      }

      const multiRow2 = archivesSection.locator('[data-hub-run-slug="obs02-multi-variant"]').first()
      if (await multiRow2.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)) {
        await multiRow2.click({ timeout: 5_000 }).catch(() => {})
        const verSwitcher = page.locator('[data-testid="final-version-switcher"]').first()
        const verOk = await verSwitcher.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
        const hasV1 = verOk && await verSwitcher.locator('[data-version-option="1"]').count().catch(() => 0) > 0
        const hasV2 = verOk && await verSwitcher.locator('[data-version-option="2"]').count().catch(() => 0) > 0
        step(verOk && hasV1 && hasV2, 'OBS-02 多版本终稿展示 v1/v2 版本切换器', `sw=${verOk} v1=${hasV1} v2=${hasV2}`)
        const htmlOpt = page.locator('[data-testid="final-toolbar"] button, [data-testid="final-toolbar"] [role="radio"], [data-testid="final-toolbar"] [role="tab"]').filter({ hasText: /^HTML$/ }).first()
        const htmlOk = await htmlOpt.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
        if (htmlOk) {
          await htmlOpt.click({ timeout: 5_000 }).catch(() => {})
          const switcher = page.locator('[data-testid="final-html-switcher"]').first()
          const swOk = await switcher.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false)
          const activeFile = swOk
            ? await switcher.locator('button[aria-pressed="true"]').first().textContent().catch(() => '')
            : ''
          step(swOk && (activeFile ?? '').includes('report-v2.html'), 'OBS-02 UI-04 多 HTML 切换器默认优先静态 report-v2.html', `sw=${swOk} active=${activeFile ?? ''}`)
        } else {
          step(false, 'OBS-02 UI-04 多 HTML 切换器默认优先静态 report-v2.html', 'HTML tab missing')
        }
      } else {
        step(false, 'OBS-02 多版本终稿与多 HTML 切换器', 'obs02-multi-variant row missing')
      }
    }
  }

  const hubBtn = page.getByRole('button', { name: /^(方法库|Method Library)$/i }).first()
  const hubBtnOk = await hubBtn.isVisible({ timeout: 6_000 }).catch(() => false)
  step(hubBtnOk, '左栏全局「方法库」入口按钮在场')
  if (hubBtnOk) {
    await hubBtn.click({ timeout: 5_000 }).catch(() => {})
    const hub = page.locator('[data-testid="deep-research-hub"]').first()
    const hubVisible = await hub.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
    step(hubVisible, '全局全幅「方法库」主面板打开')
    if (hubVisible) {
      await auditHubMethodsTab(page, {
        workspacePath,
        seed: seed !== null ? seed.fixtureDir : null,
        methodSelectors: COCKPIT_HOST_OVERRIDE_SELECTORS['method-library'],
        waitForJsonFile,
        step,
        wait,
      })
      await auditWindowDragRegions(page, 'research-hub', step)
      const backBtn = hub.getByRole('button', { name: /返回对话|Back to chat/i }).first()
      const backBtnVisible = await backBtn.isVisible({ timeout: 5_000 }).catch(() => false)
      step(backBtnVisible, '方法库「返回对话」按钮在场')
      if (backBtnVisible) {
        await backBtn.click({ timeout: 5_000 }).catch(() => {})
        const hubClosed = await hub.waitFor({ state: 'hidden', timeout: 5_000 }).then(() => true).catch(() => false)
        step(hubClosed, '方法库「返回对话」正常退出主面板返回会话视图')
      }
    }
  }

  await wsHarness.verifyDropAndRecover(step, tripwire)
  // ── 收口卫生门：全程零 pageerror / 零四重 warn 绊线 / 零 loader·非资源 console / 零非预期 HTTP 错 ──
  step(pageErrors.length === 0 && tripwire.warnings.length === 0, '全程零未捕获 pageerror 与四重 console.warn 绊线', [...pageErrors, ...tripwire.warnings].slice(0, 2).join(' | ').slice(0, 200))
  const loaderErrs = consoleErrors.filter(t => t.includes('failed to apply loader entry'))
  const otherConsole = consoleErrors.filter(t => !t.includes('failed to apply loader entry') && !t.startsWith('Failed to load resource:'))
  const badHttp = httpFailures.filter(f => !isBenignBrowserHttpNoise({
    status: f.status,
    url: f.url,
    ...(typeof f.error === 'string' ? { error: f.error } : {}),
  }))
  step(loaderErrs.length === 0 && otherConsole.length === 0, '全程零 loader 或运行时 console.error', [...loaderErrs, ...otherConsole].slice(0, 2).join(' | ').slice(0, 200))
  step(badHttp.length === 0, '全程零非预期 HTTP 4xx/5xx', badHttp.slice(0, 3).map(f => `${f.status} ${f.url}`).join(' | ').slice(0, 200))
} catch (error) {
  if (isBrowserPrerequisiteError(error)) {
    prerequisiteMissing = true
    console.error(`client-load.entry: NOT-RUN — ${error.message}`)
  } else {
    failures.push(`浏览器断言异常: ${errorMessageOf(error)}`)
    console.error(`  FAIL 浏览器断言异常: ${errorMessageOf(error)}`)
    await saveArtifacts('exception', { error: errorMessageOf(error) })
  }
} finally {
  if (failures.length > 0) await saveArtifacts('assertions')
  if (browser !== null) await browser.close().catch(() => {})
  else await preBrowser.close().catch(() => {})
  child.kill('SIGTERM')
  if (stillAlive()) {
    await Promise.race([new Promise(r => child.once('exit', r)), wait(3_000)])
    if (stillAlive()) { child.kill('SIGKILL'); await Promise.race([new Promise(r => child.once('exit', r)), wait(500)]) }
  }
  const leak = await reclaimPort(PORT)
  if (leak !== null) { failures.push(leak); console.error(`  FAIL ${leak}`) }
  if (isolatedHome !== null) rmSync(isolatedHome, { recursive: true, force: true })
  if (!releaseLock()) {
    failures.push('运行锁未能释放')
    lockAlreadyFailed = true
    process.exit(1)
  }
}

const connectionDeath = httpFailures.some(f => f.status === 'failed' && /ERR_CONNECTION_REFUSED|ERR_INCOMPLETE_CHUNKED_ENCODING/.test(f.error ?? ''))
const pageLost = (() => { try { return page !== null && page.url().startsWith('chrome-error:') } catch { return false } })()
const hostNotRun = isHostUnhealthyVerdict({ hasFailures: failures.length > 0, hostHealth: lastHostHealth, connectionDeath, pageLost })

writeLatest(prerequisiteMissing ? 'NOT-RUN' : hostNotRun ? 'NOT-RUN' : failures.length === 0 ? skipped.length === 0 ? 'PASS' : 'SKIP' : 'FAIL')
if (prerequisiteMissing) console.log('\nclient-load.entry: NOT-RUN（未跑 ≠ 通过）')
else if (failures.length === 0) console.log(`\nclient-load.entry: ${skipped.length === 0 ? 'ALL PASS（驾驶舱薄装配真浏览器加载绿）' : 'SKIP'}`)
else if (hostNotRun) console.log(`\nclient-load.entry: NOT-RUN — 主机不健康（${hostReasonsOf(lastHostHealth).join('；')}）\n${HOST_HEALTH_HINT}`)
else console.log(`\nclient-load.entry: ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
process.exit(releaseLock() ? prerequisiteMissing || hostNotRun ? 2 : failures.length > 0 ? 1 : skipped.length > 0 ? 2 : 0 : 1)
