#!/usr/bin/env node
// cockpit-locale.entry.ts — 观察面「英文计数/导航」二场景（BUG-379/380，keyless 真浏览器）。
// 批 Note = notes/implemented/bug-fix/2026-11-23-observation-substance.md（2026-11-23 收口；en singular/nav）。
//
// 本入口专守 en（boot-level locale overlay）真浏览器几何面：
//   S29 en 单数 evidence（及原 S1–S28 事实矩阵）已下沉至 tests/cockpit/client/cockpit-truth-matrix.spec.ts；
//   S30 en 主 tab 真实 CSS 宽度/截断（scrollWidth ≤ clientWidth）仍由本真浏览器入口把守。
//
// 契约：exit 0 = 全部通过且零 pageerror；1 = 断言红；2 = 前置缺席（未 build / 无浏览器 / 无端口）。
// 运行：`node --import tsx/esm checks/smoke/cockpit-locale.entry.ts`（先 pnpm build）。
// 边界：只读观察面；seed 工件在运行区生成，退出在 finally 还原。
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { assertBlankHeroBrand, materializeSeedHome, resolveSeedFixture } from './client-load-seed.support.ts'
import { auditContextMeterAndAutoDefaults, openSettingsDialog } from './client-load-audit.support.ts'
import { COCKPIT_HOST_OVERRIDE_SELECTORS } from '../../packages/deep-research-pack/src/client/contract/styles.ts'
import { projectKey } from '../lib/shared/session-log.ts'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { pickFreePort, reclaimPort } from '../lib/harness/port-reclaim.ts'
import { bootOnFreePort, type PortRetryInfo } from '../lib/shared/boot-port.ts'
import { authenticate, bootWeb } from '../lib/shared/web-harness.ts'
import { loadChromium, launchChromium, isBrowserPrerequisiteError, SMOKE_LOCALE, attachConsoleTripwire } from '../lib/harness/playwright.ts'
import { isBenignBrowserHttpNoise } from '../lib/harness/browser-tripwire.ts'
import type { ChromiumLauncher } from '../lib/harness/playwright.ts'
import { dismissPreviewNotice, openSessionById } from '../lib/shared/web-ui-nav.ts'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'

/** 本入口用到的定位器面（同时满足 SmokeLocator 与 AuditLocator 的结构面）。 */
interface CockpitLocator {
  first(): CockpitLocator
  nth(index: number): CockpitLocator
  last(): CockpitLocator
  filter(options: { hasText: string | RegExp }): CockpitLocator
  count(): Promise<number>
  boundingBox(): Promise<{ x: number, y: number, width: number, height: number } | null>
  isVisible(options?: { timeout?: number }): Promise<boolean>
  innerText(): Promise<string>
  textContent(): Promise<string | null>
  getAttribute(name: string): Promise<string | null>
  click(options?: { force?: boolean, timeout?: number }): Promise<void>
  getByRole(role: string, options?: { name?: RegExp }): CockpitLocator
  locator(selector: string): CockpitLocator
  waitFor(options: { state?: 'attached' | 'detached' | 'visible' | 'hidden', timeout?: number }): Promise<unknown>
}

/** 本入口用到的 Page 面（= SmokePage ∪ AuditPage 的结构面 + 导航/事件/关闭 + 两款私有观测字段）。 */
interface CockpitPage {
  addInitScript(script: string): Promise<unknown>
  evaluate<Arg, Result>(pageFunction: (arg: Arg) => Result, arg: Arg): Promise<Result>
  evaluate<Result>(pageFunction: () => Result): Promise<Result>
  locator(selector: string): CockpitLocator
  getByText(text: string | RegExp): CockpitLocator
  getByRole(role: string, options?: { name?: RegExp | string }): CockpitLocator
  getByTestId(testId: string): CockpitLocator
  keyboard: { press(key: string): Promise<void> }
  setViewportSize(size: { width: number, height: number }): Promise<void>
  viewportSize(): { width: number, height: number } | null
  setContent(html: string, options?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle' }): Promise<void>
  emulateMedia(options: { media?: 'screen' | 'print' | null, colorScheme?: 'light' | 'dark' | 'no-preference' | null }): Promise<void>
  close(): Promise<void>
  on(event: string, handler: (payload: never) => void): void
  goto(url: string, options: { waitUntil?: 'domcontentloaded', timeout?: number }): Promise<unknown>
  reload(options: { waitUntil?: 'domcontentloaded' }): Promise<unknown>
  waitForTimeout(ms: number): Promise<void>
  waitForSelector(selector: string, options: { timeout: number }): Promise<unknown>
  context(): { close(): Promise<unknown> }
  _pageErrors: string[]
  _tripwire?: ReturnType<typeof attachConsoleTripwire>
}

/** 本入口用到的 Browser 面（newContext 的 locale/viewport 即产品口径）。 */
interface CockpitBrowser {
  newContext(options: { locale: string, viewport: { width: number, height: number } }): Promise<{ on(event: string, handler: (payload: never) => void): void, newPage(): Promise<CockpitPage>, close(): Promise<unknown> }>
  close(): Promise<unknown>
}

/** 判读整形结果（openGuide 的面文本快照）。 */
interface PaneSnapshot {
  face: string | null
  paneText: string
}

const ROOT = resolve(process.cwd())
const BIN = join(ROOT, 'vendor/dsh/apps/cli/src/bin.ts')
const PACK = join(ROOT, 'packages/deep-research-pack')
const BUNDLE = 'drt_unsc-p5-members'
const SESSION_ID = 'session-2473b678-4838-496f-b592-5d7600b8a87e'
const SESSION_TITLE = '联合国安理会五常国家'
const RUN_DIR = join(ROOT, 'runtime', 'smoke-workspace', 'cockpit-locale')
const HOME = join(RUN_DIR, 'home')
const WORKSPACE_ROOT = join(RUN_DIR, 'root')
const PATCH = join(RUN_DIR, 'cockpit-locale.overlay.yml')

const results: Array<{ id: string, ok: boolean, detail: string }> = []
const SCENARIO_ARG: string[] | null = (() => {
  const index = process.argv.indexOf('--scenario')
  if (index === -1) return null
  const raw = process.argv[index + 1]
  if (raw === undefined || raw.startsWith('--')) { console.error('cockpit-locale: --scenario 需要 S29..S30'); process.exit(2) }
  const ids = raw.split(',').map(x => x.trim()).filter(Boolean)
  const known = new Set(['S29', 'S30'])
  const unknown = ids.filter(id => !known.has(id))
  if (unknown.length > 0) { console.error(`cockpit-locale: 未知场景 ${unknown.join(',')}`); process.exit(2) }
  return ids
})()
const selected = (id: string): boolean => SCENARIO_ARG === null || SCENARIO_ARG.includes(id)

function check(id: string, ok: boolean, detail = ''): void {
  results.push({ id, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail === '' ? '' : ` — ${detail}`}`)
}

function reachable(id: string, text: string): void {
  check(`${id} 页面可达`, text.length > 40, `len=${text.length}`)
}

function assertPrereqs(): void {
  if (!existsSync(BIN)) { console.error(`cockpit-locale: 缺少 vendor 源码基线 ${BIN}`); process.exit(2) }
  requireVendorArtifacts(ROOT)
  const clientBundle = join(PACK, 'lib', 'client.js')
  if (!existsSync(clientBundle)) { console.error('cockpit-locale: 缺少 packages/deep-research-pack/lib/client.js——先 pnpm build'); process.exit(2) }
  const newest = (dir: string): number => {
    let latest = 0
    const walk = (d: string): void => {
      for (const ent of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, ent.name)
        if (ent.isDirectory()) walk(p)
        else if (/\.(ts|tsx)$/.test(ent.name)) latest = Math.max(latest, statSync(p).mtimeMs)
      }
    }
    walk(dir)
    return latest
  }
  const srcNewest = Math.max(newest(join(PACK, 'src', 'client')), newest(join(PACK, 'src', 'lib')))
  if (srcNewest > statSync(clientBundle).mtimeMs) {
    console.error('cockpit-locale: lib/client.js 旧于 src/client|src/lib——先 pnpm build')
    process.exit(2)
  }
}

const LOCALE_ROW = `
    - id: locale
      name: '@deepseek-ai/dsh-client-locale'
      config:
        preference: en
`

function writePatch(): void {
  mkdirSync(dirname(PATCH), { recursive: true })
  writeFileSync(PATCH, readFileSync(join(ROOT, 'tools', 'record', 'research.overlay.yml'), 'utf8') + LOCALE_ROW, 'utf8')
}

async function dismissOnboarding(page: CockpitPage, budget = 12): Promise<void> {
  for (let i = 0; i < budget; i++) {
    const dialogs = page.locator('[role="dialog"]')
    const count = await dialogs.count().catch(() => 0)
    let dialog: CockpitLocator | null = null
    for (let j = 0; j < count; j++) {
      const d = dialogs.nth(j)
      const t = (await d.textContent().catch(() => '')) ?? ''
      if (/Get started|Add API Key|Sign in to your DeepSeek account|开始设置|添加 API Key|登录 DeepSeek/.test(t)) { dialog = d; break }
    }
    if (dialog !== null) {
      const close = dialog.getByRole('button', { name: /^(Close|关闭)$/ }).first()
      if (await close.isVisible().catch(() => false)) await close.click({ force: true }).catch(() => {})
      else await page.keyboard.press('Escape').catch(() => {})
      await page.waitForTimeout(1_200)
      return
    }
    await page.waitForTimeout(200)
  }
}

async function freshPage(browser: CockpitBrowser, base: string, token: string): Promise<CockpitPage> {
  const context = await browser.newContext({ locale: SMOKE_LOCALE, viewport: { width: 1600, height: 1000 } })
  const pageErrors: string[] = []
  context.on('page', (p: CockpitPage) => {
    p.on('pageerror', (err: Error) => { pageErrors.push(String(err)) })
    p.on('response', (r: { status(): number, url(): string }) => {
      if (r.status() >= 400) console.log(`  note  HTTP ${String(r.status())} ${r.url().replace(/token=[^&]+/, 'token=REDACTED').slice(0, 160)}`)
    })
  })
  const page = await context.newPage()
  await page.addInitScript('globalThis.__name = globalThis.__name || ((fn) => fn)')
  page._pageErrors = pageErrors
  page._tripwire = attachConsoleTripwire(page, { ignoreHttpFailure: isBenignBrowserHttpNoise })
  await page.goto(`${base}/?token=${token}`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await page.waitForTimeout(3_000)
  await dismissPreviewNotice(page)
  await dismissOnboarding(page)
  return page
}

async function exitFullscreenIfNeeded(page: CockpitPage): Promise<void> {
  const backBtn = page.locator('[data-testid="final-back-to-chat"]').first()
  if (await backBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await backBtn.click({ force: true }).catch(() => {})
    await page.waitForTimeout(400)
  }
}

async function openGuide(page: CockpitPage, guide: string): Promise<PaneSnapshot> {
  await openSessionById(page, SESSION_ID, SESSION_TITLE)
  await page.waitForTimeout(1_800)
  await exitFullscreenIfNeeded(page)
  for (let i = 0; i < 12; i++) {
    if (await page.locator('[data-sidebar-right-open]').count().catch(() => 0) === 0) {
      const b = page.locator('[data-sidebar-right-expand]').first()
      if (await b.count().catch(() => 0) > 0) await b.click({ force: true }).catch(() => {})
    }
    const targetMounted = guide === 'research-status' && await page.locator('[data-research-face="bound"], [data-research-face="unbound"]').count().catch(() => 0) > 0
    if (targetMounted) {
      await page.waitForTimeout(1_500)
      await page.evaluate(() => {
        for (const el of document.querySelectorAll('[data-sidebar-right-tab]')) {
          el.scrollTop = el.scrollHeight
          for (const child of el.querySelectorAll('*')) child.scrollTop = child.scrollHeight
        }
      })
      break
    }
    const statusTabBtn = page.locator('[data-sidebar-right-tab-bar] [role="tab"]').filter({ hasText: /Research Status|Status|研究状态/ }).first()
    const guideStatusBtn = page.locator('[data-testid="guide-open-status"]').first()
    const legacyGuide = page.locator(`[data-sidebar-right-guide-entry="${guide}"]`).first()
    if (guide === 'research-status' && await statusTabBtn.isVisible().catch(() => false)) {
      await statusTabBtn.click({ force: true }).catch(() => {})
    } else if (guide === 'research-status' && await guideStatusBtn.isVisible().catch(() => false)) {
      await guideStatusBtn.click({ force: true }).catch(() => {})
    } else if (await legacyGuide.count().catch(() => 0) > 0) {
      await legacyGuide.click({ force: true }).catch(() => {})
    } else {
      const addTab = page.locator('[data-dockkit-add-tab]').first()
      if (await addTab.count().catch(() => 0) > 0) await addTab.click({ force: true }).catch(() => {})
    }
    await page.waitForTimeout(1_200)
  }
  await page.waitForTimeout(1_000)
  return page.evaluate(() => {
    const face = document.querySelector('[data-research-face]')
    const pane = face?.closest('[data-sidebar-right-tab]') ?? face
    const text = (pane?.textContent ?? '').replace(/\s+/g, ' ').trim()
    return {
      face: face?.getAttribute('data-research-face') ?? null,
      paneText: text.slice(0, 6_000),
    }
  })
}


async function main(): Promise<void> {
  assertPrereqs()
  rmSync(HOME, { recursive: true, force: true })
  rmSync(WORKSPACE_ROOT, { recursive: true, force: true })
  mkdirSync(RUN_DIR, { recursive: true })
  writePatch()
  const fixture = resolveSeedFixture('tests/fixtures/client-load-home', { root: ROOT })
  const materialized = materializeSeedHome({ fixtureDir: fixture.dir, homeDir: HOME, workspaceRoot: WORKSPACE_ROOT, repoRoot: ROOT, projectKey })
  const bundleDir = join(materialized.workspace, BUNDLE)
  const evidenceDir = join(bundleDir, 'evidence')
  if (!existsSync(bundleDir)) { console.error('cockpit-locale: seed 缺 bundle'); process.exit(2) }
  let port = 0
  let booted: Awaited<ReturnType<typeof bootWeb>> | null = null
  let browser: CockpitBrowser | null = null
  let prerequisiteMissing = false
  let portUnavailable = false
  try {
    const chromiumApi: ChromiumLauncher<CockpitBrowser> = await loadChromium(ROOT)
    const activeBrowser = await launchChromium(chromiumApi)
    browser = activeBrowser
    try {
      const allocated = await bootOnFreePort({
        pick: pickFreePort,
        attempts: 3,
        boot: candidate => bootWeb({ bin: BIN, cwd: ROOT, profile: 'web', patchPath: PATCH, port: candidate, env: scrubbedEnv({ DSH_HOME: materialized.home, DEEP_RESEARCH_WORKSPACE: materialized.workspace }), timeoutMs: 120_000, tailChars: 800, detached: false }),
        onRetry: (info: PortRetryInfo) => { console.error(`cockpit-locale: 端口 ${info.port} 被抢占（${info.attempt}/${info.attempts}），重选空闲端口`) },
      })
      port = allocated.port
      booted = allocated.value
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      if (/找不到空闲端口/.test(msg)) { console.error('cockpit-locale: 无空闲端口'); portUnavailable = true; return }
      throw error
    }
    const base = `http://127.0.0.1:${port}`
    await authenticate(base, booted.token)
    const activeServer = booted
    const evidenceFiles = () => existsSync(evidenceDir) ? readdirSync(evidenceDir).filter(n => n.endsWith('.md')) : []
    const backupEvidence = () => {
      const map = new Map(evidenceFiles().map(n => [n, readFileSync(join(evidenceDir, n), 'utf8')]))
      return () => { for (const n of evidenceFiles()) rmSync(join(evidenceDir, n), { force: true }); for (const [n, text] of map) writeFileSync(join(evidenceDir, n), text) }
    }
    const clearEvidence = () => { for (const n of evidenceFiles()) rmSync(join(evidenceDir, n), { force: true }) }
    const withStatus = async (label: string, fn: (page: CockpitPage, pane: PaneSnapshot) => void | Promise<void>): Promise<void> => {
      const page = await freshPage(activeBrowser, base, activeServer.token)
      try {
        const pane = await openGuide(page, 'research-status')
        reachable(label, pane.paneText)
        await fn(page, pane)
      } finally { await page.context().close().catch(() => {}) }
    }

    if (selected('S29')) {
      const restore = backupEvidence()
      try {
        clearEvidence()
        writeFileSync(join(evidenceDir, 'one-card.md'), '---\nsource_url: https://example.test/\n---\n唯一证据正文。\n', 'utf8')
        await withStatus('S29', (_page: CockpitPage, status: PaneSnapshot) => {
          check('S29 en 1 evidence file 单数', /1\s+evidence file\b/.test(status.paneText) && !/1\s+evidence files/.test(status.paneText), status.paneText.slice(0, 240))
        })
      } finally { restore() }
    }

    if (selected('S30')) {
      const page = await freshPage(activeBrowser, base, activeServer.token)
      try {
        const heroCheck = await assertBlankHeroBrand(page, { title: 'Orca Deep Research', badge: 'Research Assistant' })
        check('S30 en 空白首屏 Hero 显示 Orca Deep Research · Research Assistant 且隐藏原生 Into the Unknown', heroCheck.ok, heroCheck.detail)

        // V5.5 EN Consumer Settings 实检：仅留 General + Models，零 Show coding view / Open configuration / 工程页签
        const { opened, dialog, text: st } = await openSettingsDialog(page)
        if (opened) {
          await page.keyboard.press('Escape').catch(() => {})
          await dialog.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
        }
        const leaked = [/Agent presets/i, /Built-in plugins/i, /Shortcuts/i, /Session Log/i, /Open configuration/i, /Show coding view|Developer tools/i].filter(re => re.test(st))
        check(
          'S30 en Settings 仅保留 General + Models 且零 Show coding view / 工程条目',
          opened && /General/i.test(st) && /Models/i.test(st) && leaked.length === 0,
          !opened ? 'dialog-not-opened' : (leaked.map(String).join(',') || 'clean'),
        )

        await openSessionById(page, SESSION_ID, SESSION_TITLE)
        await page.waitForTimeout(1_500)
        await exitFullscreenIfNeeded(page)
        await auditContextMeterAndAutoDefaults(page, COCKPIT_HOST_OVERRIDE_SELECTORS['context-meter'], (ok: boolean, label: string, info = '') => { check(`S30 en ${label}`, ok, info) }, true)

        const hubBtn = page.getByRole('button', { name: /Methods & Archive|方法与档案/ }).first()
        if (await hubBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
          await hubBtn.click({ force: true }).catch(() => {})
          await page.waitForTimeout(1_200)
        }
        const data = await page.evaluate(() => [...document.querySelectorAll('[role="tab"], button, span, div')]
          .filter(el => el.getClientRects().length > 0)
          .map((el) => {
            const text = el.textContent.replace(/\s+/g, ' ').trim()
            const cs = getComputedStyle(el)
            return { text, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflow: cs.overflow, textOverflow: cs.textOverflow, title: el.getAttribute('title') ?? '' }
          })
          .filter(x => /^(Method library|Methods & Archive|Method Library|Methods|方法库)$/i.test(x.text)))
        const full = data.some(x => /^(Method library|Methods & Archive|Method Library|Methods|方法库)$/i.test(x.text))
        const clipped = data.some(x => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1 && /hidden|clip/.test(x.overflow + x.textOverflow))
        check('S30 en 方法与档案 Method library tab 完整可读', full && !clipped, JSON.stringify(data.slice(0, 3)))
        check('S30 无未捕获 pageerror 与四重 console.warn 绊线', page._pageErrors.length === 0 && (page._tripwire?.warnings.length ?? 0) === 0, [...page._pageErrors, ...(page._tripwire?.warnings ?? [])].join(' | ').slice(0, 200))
        check('S30 零非预期 HTTP 4xx/5xx', (page._tripwire?.httpFailures.length ?? 0) === 0, (page._tripwire?.httpFailures ?? []).slice(0, 3).map(f => `${String(f.status)} ${f.url}${f.error === undefined ? '' : ` (${f.error})`}`).join(' | ').slice(0, 200))
      } finally { await page.context().close().catch(() => {}) }
    }
  } catch (error) {
    if (isBrowserPrerequisiteError(error)) {
      prerequisiteMissing = true
      console.error(`cockpit-locale: NOT-RUN — ${error.message}`)
    } else {
      throw error
    }
  } finally {
    await browser?.close().catch(() => {})
    booted?.child.kill()
    if (port > 0) await reclaimPort(port).catch(() => {})
    const failed = results.filter(r => !r.ok)
    if (!prerequisiteMissing && !portUnavailable) {
      console.log(`\ncockpit-locale: ${results.length - failed.length}/${results.length} PASS`)
      for (const f of failed) console.log(`  FAIL  ${f.id}`)
    }
    process.exitCode = prerequisiteMissing || portUnavailable ? 2 : failed.length === 0 ? 0 : 1
  }
}

await main()
