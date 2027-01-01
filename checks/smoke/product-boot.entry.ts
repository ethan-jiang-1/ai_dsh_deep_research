#!/usr/bin/env node
// product-boot.entry — T3 首启面：真 launcher + 真 Web + 浏览器，证明 Host 注册 → 首屏
// blank Lead Session（cwd = 工作区）→ 首屏元素。
//
// 前置：真 dsh/pnpm/团队层 registry/缓存（同 lifecycle.entry）+ Playwright chromium。
// 缺前置 exit 2；断言失败 exit 1；全绿 exit 0。
//
// 用法：node checks/smoke/product-boot.entry.ts
import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcessByStdio } from 'node:child_process'
import type { Readable } from 'node:stream'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadChromium, launchChromium, attachConsoleTripwire, isBrowserPrerequisiteError } from '../lib/harness/playwright.ts'
import { isBenignBrowserHttpNoise } from '../lib/harness/browser-tripwire.ts'
import { reclaimPort, listenersOn } from '../lib/harness/port-reclaim.ts'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { readSessionText } from '../lib/shared/session-log.ts'
import type { PageEventSource } from '../lib/harness/playwright.ts'
import type { SmokeLocator, SmokePage } from './client-load-seed.support.ts'
import { assertBlankHeroBrand } from './client-load-seed.support.ts'
import { createSmokeChecks } from '../lib/harness/smoke-checks.ts'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const PROFILE = 'product-boot'
const TEMP_ROOT = join(ROOT, 'runtime', 'smoke-workspace', `product-boot.entry-${process.pid}`)
const PORT = Number(process.env.PRODUCT_BOOT_PORT ?? '3137')

const { failures, check } = createSmokeChecks({ label: 'product-boot.entry', order: 'name-first' })
/** JSON.parse 返回 any：先收口到 unknown，再按顶层对象形态收窄（字段消费处逐个判类型）。 */
const isWorkspaceStorage = (value: unknown): value is WorkspaceStorage =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const readJson = (path: string): WorkspaceStorage => {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isWorkspaceStorage(parsed)) throw new Error(`product-boot.entry: ${path} 顶层不是 JSON 对象`)
  return parsed
}
// `storages/workspace.json` 目标形态是 v3：workspaces 表 → defaultEnvironmentId → environments.resources。
interface WorkspaceRecord {
  title?: string
  defaultEnvironmentId?: string
  sessionIds?: string[]
}
interface WorkspaceEnvironment {
  resources?: readonly { readonly kind?: unknown; readonly path?: unknown }[]
}

/** 首屏页面的最小消费面（真 Playwright Page 满足；`SmokePage` + 事件订阅 + 导航）。 */
interface BootPage extends SmokePage, PageEventSource {
  goto(url: string, options: { waitUntil: string }): Promise<unknown>
  locator(selector: string): BootLocator
}

/** locator 最小面（`SmokeLocator` + 等待显式状态用的 `waitFor`）。 */
interface BootLocator extends SmokeLocator {
  first(): BootLocator
  waitFor(options: { timeout: number }): Promise<void>
}

/** 浏览器最小面（`launchChromium<BootBrowser>` 的返回类型）。 */
interface BootBrowser {
  newPage(options?: { locale?: string }): Promise<BootPage>
  close(): Promise<void>
}

interface WorkspaceStorage {
  unit?: { version?: unknown }
  global?: { workspaceIds?: readonly string[] }
  tables?: {
    workspaces?: Record<string, WorkspaceRecord>
    environments?: Record<string, WorkspaceEnvironment>
  }
}
const canonical = (path: string): string => {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}
function notRun(reason: string): never {
  console.error(`product-boot.entry: NOT-RUN — ${reason}`)
  process.exit(2)
}

/** product-boot 的一次性沙箱（仓外 home + bin 壳 + 工作区）。 */
interface BootSandbox {
  root: string
  home: string
  ws: string
  bin: string
  dsh: string
  env: Record<string, string | undefined>
}

function makeSandbox(): BootSandbox {
  const root = join(TEMP_ROOT, 'main')
  const home = join(root, 'home')
  const ws = join(root, 'ws')
  const bin = join(root, 'bin')
  for (const dir of [home, ws, bin]) mkdirSync(dir, { recursive: true })
  const provided = process.env.PRODUCT_SMOKE_DSH
  let dsh: string
  if (typeof provided === 'string' && provided !== '') {
    dsh = resolve(provided)
    if (!existsSync(dsh)) notRun(`PRODUCT_SMOKE_DSH 不存在：${dsh}`)
    writeFileSync(join(bin, 'dsh'), `#!/bin/sh\nexec ${dsh} "$@"\n`)
  } else {
    const binTs = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
    const tsx = join(ROOT, 'node_modules', 'tsx', 'dist', 'loader.mjs')
    if (!existsSync(binTs) || !existsSync(tsx)) notRun('vendor/dsh 源码或 tsx 不在位')
    dsh = join(bin, 'dsh')
    writeFileSync(dsh, `#!/bin/sh\nexport TSX_TSCONFIG_PATH=${JSON.stringify(join(ROOT, 'tsconfig.json'))}\nexec ${JSON.stringify(process.execPath)} --import ${JSON.stringify(tsx)} ${JSON.stringify(binTs)} "$@"\n`)
  }
  chmodSync(join(bin, 'dsh'), 0o755)
  mkdirSync(join(home, 'deep-research'), { recursive: true })
  writeFileSync(join(home, 'deep-research', 'settings.json'), JSON.stringify({
    schemaVersion: 2, workspace: ws, updatedAt: new Date().toISOString(),
  }))
  // 升级演练：以 v2 store + 无 workspaceId 的旧设置起步，验证目标迁移保留身份并由本轮 pack 续用。
  mkdirSync(join(home, 'storages'), { recursive: true })
  writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({
    unit: { name: 'workspace', version: 2 },
    global: { initialized: true, workspaceIds: ['ws-legacy'], archivedSessionIds: [], pinnedSessionIds: [] },
    tables: {
      workspaces: {
        'ws-legacy': {
          path: ws,
          title: 'Deep Research — ws',
          sessionIds: [],
          createdAt: '2026-12-28T00:00:00.000Z',
          updatedAt: '2026-12-28T00:00:00.000Z',
        },
      },
    },
  }))
  return {
    root, home, ws, bin, dsh,
    env: { ...scrubbedEnv(), DSH_HOME: home, DSH_BIN: dsh, PATH: `${bin}:${process.env.PATH ?? ''}`, npm_config_cache: join(root, 'npm-cache') },
  }
}

/** spawnSync 的 stdout/stderr 在 spawn 失败时实为 null（TS 声明不含该形态）：按可空面外传。 */
const nullableOutputOf = (value: string | null): string | null => value

function runSetup(sandbox: BootSandbox): { status: number; stdout: string | null; stderr: string | null } {
  const init = spawnSync(sandbox.dsh, ['--profile', PROFILE, '--from-default-profile', 'web', '--dump-default-config'], { cwd: sandbox.ws, env: sandbox.env, encoding: 'utf8', timeout: 300_000 })
  const add = spawnSync(sandbox.dsh, ['plugin', '--profile', PROFILE, 'add', `file:${PACK}`], { cwd: sandbox.ws, env: sandbox.env, encoding: 'utf8', timeout: 300_000 })
  const status = init.status === 0 && add.status === 0 ? 0 : 1
  // spawnSync 的 TS 声明不含 error 态的 null（spawn 失败时 stdout/stderr 实为 null）：按可空面收口。
  const initStdout = nullableOutputOf(init.stdout)
  const addStdout = nullableOutputOf(add.stdout)
  const initStderr = nullableOutputOf(init.stderr)
  const addStderr = nullableOutputOf(add.stderr)
  return {
    status,
    stdout: initStdout === null || addStdout === null ? null : initStdout + addStdout,
    stderr: initStderr === null || addStderr === null ? null : initStderr + addStderr,
  }
}

/** 首个会话头事件（shape 由会话日志 schema 决定；本冒烟只读 `cwd` / `agentPreset`）。 */
interface SessionHeader {
  type?: unknown
  cwd?: string
  agentPreset?: string
}

/** 顶层对象形态守卫（session header 的字段消费处逐个判类型；JSON.parse 的 any 先收口）。 */
const isSessionHeader = (value: unknown): value is SessionHeader =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function firstSessionHeader(home: string): SessionHeader | null {
  const sessionsRoot = join(home, 'sessions')
  if (!existsSync(sessionsRoot)) return null
  for (const group of readdirSync(sessionsRoot)) {
    const groupDir = join(sessionsRoot, group)
    for (const session of readdirSync(groupDir)) {
      const sessionDir = join(groupDir, session)
      for (const name of readdirSync(sessionDir)) {
        // live 会话的日志可能是 `session.v4.jsonl.zstd.<rand>.tmp`；readSessionText 能解完整首帧。
        if (!/^session\.v[34]\.jsonl/.test(name)) continue
        const text = readSessionText(join(sessionDir, name))
        if (text === null) continue
        const line = text.split('\n').find(value => value.trim() !== '')
        if (line === undefined) continue
        try {
          const event: unknown = JSON.parse(line)
          if (isSessionHeader(event) && event.type === 'session') return event
        } catch {
          // 下一份
        }
      }
    }
  }
  return null
}

let child: ChildProcessByStdio<null, Readable, Readable> | null = null
let browser: BootBrowser | null = null
let exitCode = 0
try {
  rmSync(TEMP_ROOT, { recursive: true, force: true })
  if (typeof process.env.PRODUCT_SMOKE_DSH !== 'string' || process.env.PRODUCT_SMOKE_DSH === '') {
    requireVendorArtifacts(ROOT)
  }
  const existing = listenersOn(PORT)
  if (existing !== null && existing.length > 0) notRun(`端口 ${PORT} 已被占用（pid ${existing.join(',')}）；换 PRODUCT_BOOT_PORT`)
  browser = await launchChromium<BootBrowser>(await loadChromium(ROOT))
  const sandbox = makeSandbox()
  const setup = runSetup(sandbox)
  if (setup.status !== 0) {
    const text = `${setup.stdout ?? ''}${setup.stderr ?? ''}`
    if (/EAI_AGAIN|ENOTFOUND|ERR_PNPM|ECONNREFUSED|registry|offline/i.test(text)) notRun(`安装前置不可用：${text.trim().split('\n').slice(-4).join(' ')}`)
    check('setup exit 0', false, text.slice(-800))
    throw new Error('setup failed')
  }
  check('setup exit 0', true)

  const spawned = spawn(sandbox.dsh, ['--profile', PROFILE, '--no-open', '--port', String(PORT)], {
    cwd: sandbox.ws,
    env: sandbox.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  child = spawned
  let output = ''
  // setEncoding：管道 chunk 可落在多字节字符中间，不先解码会撕成 U+FFFD（首屏文案匹配假红）。
  spawned.stdout.setEncoding('utf8')
  spawned.stderr.setEncoding('utf8')
  // setEncoding 后 data 事件恒为字符串（Node 类型面标 any，这里显式收窄）。
  spawned.stdout.on('data', (chunk: string) => { output = (output + chunk).slice(-64_000) })
  spawned.stderr.on('data', (chunk: string) => { output = (output + chunk).slice(-64_000) })

  const urlMatch = await new Promise<string>((resolveUrl, rejectUrl) => {
    const timer = setTimeout(() => { rejectUrl(new Error(`等待 dsh web URL 超时；输出尾部：\n${output.slice(-2000)}`)) }, 120_000)
    const tick = setInterval(() => {
      const match = /http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/.exec(output)
      if (match !== null) {
        clearInterval(tick)
        clearTimeout(timer)
        resolveUrl(match[0])
      }
    }, 200)
    spawned.once('exit', (code) => {
      clearInterval(tick)
      clearTimeout(timer)
      rejectUrl(new Error(`dsh 提前退出 code=${code}\n${output.slice(-2000)}`))
    })
  })
  check('Web URL 出现', true)

  let body = ''
  let heroCheck: { ok: boolean; detail: string } = { ok: false, detail: 'not-checked' }
  const pageErrors: string[] = []
  let tripwireWarnings: string[] = []
  let httpFailures: ReturnType<typeof attachConsoleTripwire>['httpFailures'] = []
  try {
    const page = await browser.newPage({ locale: 'zh-CN' })
    const tripwire = attachConsoleTripwire(page, { ignoreHttpFailure: isBenignBrowserHttpNoise })
    page.on('pageerror', (error: unknown) => pageErrors.push(String(error)))
    await page.goto(urlMatch, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-composer-input][contenteditable="true"]').first().waitFor({ timeout: 60_000 })
    // 起步卡判据是异步的（hasUserMessage）；等显式 testid，不抢读 body。
    await page.locator('[data-testid="deep-research-start"]').waitFor({ timeout: 30_000 })
    // 0.4 首启仍可能弹出 Preview Notice；它不是 Hero 品牌的一部分，先显式关闭再读 body。
    const previewDialog = page.locator('[role="dialog"]').first()
    if (await previewDialog.isVisible({ timeout: 2_000 }).catch(() => false)) {
      const continueButton = previewDialog.getByRole('button', { name: /^(Continue|继续)$/ }).first()
      if (await continueButton.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await continueButton.click({ timeout: 5_000 }).catch(() => {})
      }
      for (let i = 0; i < 20 && await previewDialog.isVisible().catch(() => false); i += 1) await page.waitForTimeout(200)
    }
    const heroOptionsCount = await page.locator('[data-testid="deep-research-hero-options"]').count().catch(() => 0)
    const templateCount = await page.locator('[data-testid^="deep-research-start-template-"]').count().catch(() => 0)
    const outcomeCount = await page.locator('[data-testid^="start-card-outcome-"]').count().catch(() => 0)
    const redundantWsPrompt = await page.locator('[data-testid="deep-research-workspace-prompt"]').count().catch(() => 0)
    const heroPresetText = await page.locator('[data-slot="conversation.hero.agentPreset"]').innerText().catch(() => '')
    const goalBarCount = await page.locator('[data-goal-bar]').count().catch(() => 0)
    const defaultsBtnCount = await page.locator('[data-testid="deep-research-defaults"]').count().catch(() => 0)
    heroCheck = await assertBlankHeroBrand(page, { title: 'Sousa 深度研究', badge: '研究助手' })
    body = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
    check('首屏零旧版 Hero 选配条（V7 已彻底移除 conversation.hero.options）', heroOptionsCount === 0, `heroOptions=${heroOptionsCount}`)
    check('首屏零角色选择器与零 GoalBar 且纯自动态隐藏开题默认胶囊（V5.1/V7）', heroPresetText.trim() === '' && goalBarCount === 0 && defaultsBtnCount === 0, `preset=${JSON.stringify(heroPresetText)} goal=${goalBarCount} defaults=${defaultsBtnCount}`)
    check('首屏意图起步卡展示 4 张带预期产出微标的灵感卡且已绑定工作区无冗余路径框', templateCount >= 4 && outcomeCount === 4 && redundantWsPrompt === 0, `templates=${templateCount} outcomes=${outcomeCount} redundantWs=${redundantWsPrompt}`)
    tripwireWarnings = [...tripwire.warnings]
    httpFailures = [...tripwire.httpFailures]
  } finally {
    await browser.close()
  }
  check('首屏无 pageerror 与四重 console.warn 绊线', pageErrors.length === 0 && tripwireWarnings.length === 0, [...pageErrors, ...tripwireWarnings].slice(0, 2).join('; '))
  check('首屏零非预期 HTTP 4xx/5xx', httpFailures.length === 0, httpFailures.slice(0, 3).map(f => `${String(f.status)} ${f.url}${f.error === undefined ? '' : ` (${f.error})`}`).join(' | ').slice(0, 200))
  check('首屏有 Sousa 品牌（且隐藏原生探索未至之境/预览版）', heroCheck.ok, heroCheck.detail)
  check('首屏有工作区标题', body.includes('Deep Research — ws'))
  check('首屏有起步卡（意图副标题在场且无重复外框大标题）', body.includes('告诉我你想弄清的问题') && !body.includes('一支多角色研究团队'))

  const storagePath = join(sandbox.home, 'storages', 'workspace.json')
  check('workspace.json 在场', existsSync(storagePath))
  const storage: WorkspaceStorage | null = existsSync(storagePath) ? readJson(storagePath) : null
  const entries = storage === null ? [] : Object.entries(storage.tables?.workspaces ?? {})
  const legacyEntry = entries.length === 1 ? entries[0] : undefined
  const workspaces = entries.map(([, ws]) => ws)
  const environments = storage?.tables?.environments ?? {}
  const mainPathOf = (ws: WorkspaceRecord): string | undefined => {
    const environment = typeof ws.defaultEnvironmentId === 'string' ? environments[ws.defaultEnvironmentId] : undefined
    const main = environment?.resources?.[0]
    return main !== undefined && main.kind === 'dir' && typeof main.path === 'string' ? main.path : undefined
  }
  check('workspace store 已升 v3（unit.version=3）', storage?.unit?.version === 3, String(storage?.unit?.version))
  check('host 已登记工作区（v3 环境主目录 canonical path 一致）', workspaces.some((ws) => {
    const mainPath = mainPathOf(ws)
    return mainPath !== undefined && canonical(mainPath) === canonical(sandbox.ws)
  }), JSON.stringify(workspaces).slice(0, 400))
  check('v2 身份保留：原 workspaceId/title/order 未变且无重复', legacyEntry !== undefined && legacyEntry[0] === 'ws-legacy'
    && legacyEntry[1].title === 'Deep Research — ws'
    && JSON.stringify(storage?.global?.workspaceIds) === JSON.stringify(['ws-legacy']), JSON.stringify(entries).slice(0, 400))
  check('工作区有 session', workspaces.some(ws => (ws.sessionIds ?? []).length > 0))
  const settingsRaw: unknown = JSON.parse(readFileSync(join(sandbox.home, 'deep-research', 'settings.json'), 'utf8'))
  const settings = settingsRaw !== null && typeof settingsRaw === 'object' && !Array.isArray(settingsRaw) ? settingsRaw : {}
  const savedWorkspace: unknown = Reflect.get(settings, 'workspace')
  check('启动设置已持久化 workspaceId 并沿用旧路径', Reflect.get(settings, 'workspaceId') === 'ws-legacy'
    && typeof savedWorkspace === 'string'
    && canonical(savedWorkspace) === canonical(sandbox.ws), JSON.stringify(settings).slice(0, 300))
  const wsEntries = readdirSync(sandbox.ws).filter(name => !name.startsWith('.'))
  const productContent = ['AGENTS.md', 'NODES.md', 'question-patterns.md', 'templates', 'seed.json', '.gitignore', '.dsh-research-seed.json']
  check('工作区无包内容文件（D40）', !wsEntries.some(name => productContent.includes(name)), JSON.stringify(wsEntries))

  const header = firstSessionHeader(sandbox.home)
  check('session header 在场', header !== null)
  check('session cwd = 工作区', header !== null && typeof header.cwd === 'string' && canonical(header.cwd) === canonical(sandbox.ws), String(header?.cwd))
  check('session preset = lead', header?.agentPreset === 'lead', String(header?.agentPreset))

  if (failures.length > 0) {
    console.error(`\nproduct-boot.entry: RED（${failures.length} 处失败；现场保留 = ${TEMP_ROOT}）`)
    console.error(`  web 输出尾部：\n${output.slice(-3000)}`)
    exitCode = 1
  } else {
    console.log('\nproduct-boot.entry: GREEN（注册 → 首屏 Lead Session，cwd = 工作区）')
  }
} catch (error) {
  if (isBrowserPrerequisiteError(error)) {
    console.error(`product-boot.entry: NOT-RUN — ${error.message}`)
    exitCode = 2
  } else {
    console.error(`product-boot.entry: RED — ${error instanceof Error ? error.message : String(error)}`)
    console.error(`  现场保留 = ${TEMP_ROOT}`)
    exitCode = 1
  }
} finally {
  if (browser !== null) await browser.close().catch(() => {})
  const startedChild = child
  if (startedChild !== null) {
    try { if (startedChild.pid !== undefined) process.kill(-startedChild.pid, 'SIGTERM'); else startedChild.kill('SIGTERM') } catch { /* already gone */ }
    if (startedChild.exitCode === null) {
      await new Promise<void>((resolveExit) => {
        const timer = setTimeout(() => { resolveExit(undefined) }, 3000)
        startedChild.once('exit', () => { clearTimeout(timer); resolveExit(undefined) })
      })
    }
  }
  const leak = await reclaimPort(PORT)
  if (leak !== null) {
    console.error(`product-boot.entry: ${leak}`)
    exitCode = 1
  }
  if (exitCode === 0 || exitCode === 2) rmSync(TEMP_ROOT, { recursive: true, force: true })
}
process.exit(exitCode)
