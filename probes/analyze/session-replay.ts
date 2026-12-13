#!/usr/bin/env node
// 维护面：show（只读投影/诊断/取证；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：任意历史会话在真实 UI 重开并抓场景包（现在的客户端 + 当年的数据）
// 何时跑：复看历史会话当时/现在的页面；症状还原
// 档位：keyless（真实浏览器；须先 source）
// 判据：不适用（show）
// 不证明：像素级复现；当年的 console 已不可得
// session-replay.ts — 把**任意历史会话**在真实 UI 里打开并抓成场景包（2026-10-21，反馈通路事后半边）。
//
// 为什么存在：`scene-capture` 只能抓"当场"；`snapshot-replay` 回放的是录制好的固定语料。
// "三天前那场 run 的驾驶舱当时显示的到底是什么"此前没有一条命令能回答——本工具补这一角：
//   解析会话（跨组；id 全名或标题唯一子串）→ 起/复用通道 → 登记该会话的 cwd 工作区
//   → 按会话 id 在侧栏定位并打开 → 抓五件套场景包（与 scene-capture 同形，可被 --list/--show 读回）
//   → 打印判读（会话/工作区/日志/场景包/打开方式）。
//
// **诚实边界**（别让下一个 agent 误解）：
// - 渲染 = 「现在的客户端代码 + 当年的会话数据」，**不是像素级复现**；客户端代码改过，
//   当年那个渲染 bug 不会因此重现（那要靠当时抓包或 snapshot-replay 金标准）。
// - 当年的浏览器 console 已不可得（console 不进会话日志）；场景包里的是**现在**打开时的 console。
// - 会话 → 工作区的可靠依据是日志首事件的 `cwd`（v4 实测），不靠目录名编码。
//
// 档位：keyless（本地通道 + 真浏览器，无模型调用）。verdict 契约：
//   0 = 已捕获并落盘；1 = 打开或捕获失败；2 = 前置缺席（未 source / 无会话根 / 会话不存在 / 歧义 / 通道起不来）。
// 端口自持有：3117。
// 用法：
//   source tools/env.sh && node probes/analyze/session-replay.ts <session-id|标题子串> [--group <子串>] [--port 3117]
//     [--url <已起 GUI 的带 token URL>] [--out runtime/scenes/replay-<name>] [--wait-ms 2500]
//     [--open-status]（展开右栏并打开「研究状态」页签——驾驶舱观察面入镜）
//     [--open-graph]（同上，打开「研究图谱」页签——plan↔Team 映射/覆盖率症状的现场） [--json]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../../checks/lib/shared/env.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../../checks/lib/harness/vendor-artifacts.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { isBrowserPrerequisiteError, launchChromium, loadChromium } from '../../checks/lib/harness/playwright.ts'
import type { ChromiumLauncher } from '../../checks/lib/harness/playwright.ts'
import { openSessionById } from '../../checks/lib/shared/web-ui-nav.ts'
import type { NavPage } from '../../checks/lib/shared/web-ui-nav.ts'
import { pickStatusTab } from '../../checks/lib/shared/probe-status-tab.ts'
import { readSessionEvents } from '../../checks/lib/shared/session-log.ts'
import { resolveSessionQuery, sessionMetaOf, formatReplaySummary } from '../../checks/lib/analyze/session-replay.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const argv = process.argv.slice(2)

/** 取 `--<name> <value>` 的值；缺席或下一个 token 是另一个 flag → 回落 fallback。 */
function opt(name: string): string | undefined
function opt(name: string, fallback: string): string
function opt(name: string, fallback: null): string | null
function opt(name: string, fallback?: string | null): string | null | undefined {
  const i = argv.indexOf(`--${name}`)
  const value = i >= 0 ? argv[i + 1] : undefined
  return value !== undefined && !value.startsWith('--') ? value : fallback
}
const flag = (name: string): boolean => argv.includes(`--${name}`)
const VALUE_FLAGS = new Set(['--group', '--port', '--url', '--out', '--wait-ms'])
const positional = argv.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.has(argv[i - 1] ?? ''))
const query = positional[0]
const PORT = Number(opt('port', '3117'))
const HOME = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
const WAIT_MS = Number(opt('wait-ms', '2500'))
const AS_JSON = flag('json')

const fail: (code: number, msg: string) => never = (code, msg) => {
  console.error(`session-replay: ${msg}`)
  process.exit(code)
}

/** 运行期失败的诊断文本（Error → message，其它 → 字符串化）。 */
function detailOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

if (query === undefined) fail(2, '用法：session-replay <session-id|标题子串> [--group <子串>] [--port 3117] [--url <GUI URL>] [--out <dir>] [--json]');
if (HOME === null) fail(2, '未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑（未跑 ≠ 通过）')
const sessionsRoot = join(HOME, 'sessions')
if (!existsSync(sessionsRoot)) fail(2, `会话根不在场：${sessionsRoot}——该 home 没有任何会话`)

// ── ① 解析会话（纯函数：id 全名优先；标题唯一子串否则如实报歧义）──
const resolved = resolveSessionQuery({ sessionsRoot, query, groupSubstring: opt('group', null) })
if (resolved.status === 'not-found') {
  fail(2, `找不到会话「${query}」（扫描 ${resolved.scanned} 场）——用完整 id 或更短/更长的标题子串；组过滤太窄时去掉 --group`)
}
if (resolved.status === 'ambiguous') {
  console.error(`session-replay: 「${query}」命中 ${resolved.candidates.length} 场，不静默选第一个——改传完整 id：`)
  for (const c of resolved.candidates) console.error(`  ${c.sessionId}  ${c.title}  @ ${c.group}`)
  process.exit(2)
}
const target = resolved.match
const { readable, events } = readSessionEvents(target.logPath)
const meta = sessionMetaOf(events)
if (!readable || meta.cwd === null) {
  fail(2, `会话 ${target.sessionId} 的日志不可读或无 cwd——无法确定要登记的工作区（日志：${target.logPath}）`)
}

// ── ② 场景包目录 ──
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const sceneDir = resolve(opt('out', join(ROOT, 'runtime', 'scenes', `replay-${stamp}`)))
mkdirSync(sceneDir, { recursive: true })

/** 本工具用到的 Page 面（导航共享件的 NavPage 结构 + 会话重放需要的导航/采集成员）。 */
type ReplayPage = NavPage & {
  on(event: string, handler: (payload: never) => void): void
  goto(url: string, options: { waitUntil?: 'domcontentloaded', timeout?: number }): Promise<unknown>
  waitForSelector(selector: string, options: { timeout: number }): Promise<unknown>
  reload(options: { waitUntil?: 'domcontentloaded' }): Promise<unknown>
  screenshot(options: { path: string, fullPage: boolean }): Promise<{ length: number }>
  content(): Promise<string>
}
/** Playwright Browser 的最小结构（本工具只用到 newPage / close）。 */
interface ReplayBrowser {
  newPage(): Promise<ReplayPage>
  close(): Promise<unknown>
}
let child: Awaited<ReturnType<typeof bootWeb>>['child'] | undefined
let browser: ReplayBrowser | undefined
let exitCode = 0
const consoleProblems: string[] = []
const exceptions: string[] = []
try {
  // ── ③ 通道：复用 --url，或起一次性 web（源码域 overlay = 当前 dev 客户端代码）──
  let base: string
  let token: string
  const given = opt('url', null)
  if (given !== null) {
    const u = new URL(given)
    base = `${u.protocol}//${u.host}`
    const givenToken = u.searchParams.get('token')
    if (!givenToken) fail(2, `--url 缺 token 参数：${given}`)
    token = givenToken
  } else {
    const va = assertVendorArtifacts(ROOT)
    if (!va.ok) fail(2, `vendor 构建产物缺失（${va.missing.join('、')}）——${ARTIFACT_REMEDY}`)
    const booted = await bootWeb({
      bin: join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts'),
      cwd: ROOT,
      profile: 'web',
      patchPath: join(ROOT, 'tools', 'record', 'research.overlay.yml'),
      port: PORT,
      env: scrubbedEnv({ DSH_HOME: HOME }),
      timeoutMs: 90_000,
      tailChars: 800,
      detached: false,
    })
    child = booted.child
    token = booted.token
    base = `http://127.0.0.1:${PORT}`
    console.log(`session-replay: 一次性通道已起（port ${PORT}，源码域 overlay）`)
  }

  // ── ④ 登记该会话的 cwd 工作区（未登记则侧栏不列它，按 id 也就点不到）──
  const cookie = await authenticate(base, token)
  const rpc = makeRpc({
    prefix: 'srep-',
    errorOf: (endpoint: string, body: unknown) => `${endpoint} 失败：${JSON.stringify(failureDetailOf(body)).slice(0, 200)}`,
  })
  const ws = await rpc(base, cookie, 'workspace/create', { request: { path: meta.cwd } })
  const workspaceId = workspaceIdOf(ws)
  if (workspaceId === null) throw new Error('workspace/create 未返回 workspaceId')

  // ── ⑤ 真浏览器：打开 → 定位会话行 → 打开会话 ──
  const chromium: ChromiumLauncher<ReplayBrowser> = await loadChromium(ROOT)
  browser = await launchChromium(chromium)
  const page = await browser.newPage()
  page.on('console', (m: { type(): string, text(): string }) => { if (m.type() === 'error' || m.type() === 'warning') consoleProblems.push(`${m.type()}: ${m.text()}`) });
  page.on('pageerror', (e: Error) => exceptions.push(e.message))
  await page.goto(`${base}/?token=${token}`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForSelector('[data-row-key^="workspace:"], [data-row-key^="session:"]', { timeout: 30_000 }).catch(() => {})

  let opened = await openSessionById(page, target.sessionId, meta.title)
  if (!opened.found) {
    // 工作区刚登记时侧栏可能尚未刷新——reload 一次再试（不是重试风暴：确定性动作，最多一轮）
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-row-key^="workspace:"], [data-row-key^="session:"]', { timeout: 30_000 }).catch(() => {})
    opened = await openSessionById(page, target.sessionId, meta.title)
  }
  // ── ⑤b 可选：展开右栏并打开驾驶舱页签（观察面——"页签显示错了"类症状的现场）──
  // 打开方式与判据 = checks/lib/shared/probe-status-tab.ts（标题精确匹配，描述串不参与）。
  let statusPaneOpened: string | null = null
  let graphPaneOpened: string | null = null
  const openCockpitPane = async (title: string, entry: string, testId?: string): Promise<string | null> => {
    const collect = () => page.evaluate(() => {
      const titleOf = (b: Element) => {
        const leaves = Array.from(b.querySelectorAll('span,div')).filter((e: Element) => e.children.length === 0 && (e.textContent || '').length > 0)
        const first = leaves[0]
        return first !== undefined ? (first.textContent || '') : ''
      };
      return [...document.querySelectorAll('button')].map(b => ({
        title: titleOf(b),
        guideEntry: b.getAttribute('data-sidebar-right-guide-entry'),
        testId: b.getAttribute('data-testid'),
      }))
    });
    // 展开右栏（幂等；首屏可能尚未挂载，按状态重试而非固定 sleep）
    for (let i = 0; i < 12; i++) {
      const done = await page.evaluate(() => {
        if (document.querySelector('[data-sidebar-right-open]') !== null) return true
        const b = document.querySelector<HTMLElement>('[aria-label="Open right sidebar"]')
        if (b === null) return false
        b.click()
        return false
      });
      if (done) break
      await page.waitForTimeout(1000)
    }
    for (let i = 0; i < 12; i++) {
      const pick = pickStatusTab({ buttons: await collect(), title, entry, testId })
      if (pick.pickedIndex !== null) {
        await page.locator('button').nth(pick.pickedIndex).click({ timeout: 5000 }).catch(() => {})
        await page.waitForTimeout(1200)
        return pick.reason
      }
      await page.waitForTimeout(1000)
    }
    return null
  };
  if (flag('open-status')) statusPaneOpened = await openCockpitPane('研究状态', 'research-status', 'guide-open-status')
  if (flag('open-graph')) graphPaneOpened = await openCockpitPane('研究图谱', 'research-graph')
  await page.waitForTimeout(Number.isFinite(WAIT_MS) ? WAIT_MS : 2500)

  // ── ⑥ 抓五件套（与 scene-capture 同形，可被 scene-capture --list/--show 读回）──
  const shot = await page.screenshot({ path: join(sceneDir, 'page.png'), fullPage: true })
  const html = await page.content()
  const body = await page.evaluate(() => document.body.innerText)
  writeFileSync(join(sceneDir, 'page.html'), html)
  writeFileSync(join(sceneDir, 'body.txt'), body)
  writeFileSync(join(sceneDir, 'console.txt'), [...consoleProblems, ...exceptions].join('\n'))
  writeFileSync(join(sceneDir, 'meta.json'), JSON.stringify({
    url: `${base}/?token=REDACTED`,
    at: new Date().toISOString(),
    screenshot: 'page.png',
    sessionId: target.sessionId,
    group: target.group,
    cwd: meta.cwd,
    title: meta.title,
    openedVia: opened.via,
    found: opened.found,
    statusPaneOpened,
    graphPaneOpened,
    consoleProblems,
    exceptions,
  }, null, 2))

  // ── ⑦ 判读 ──
  const summary = formatReplaySummary({
    sessionId: target.sessionId,
    group: target.group,
    cwd: meta.cwd,
    title: meta.title,
    logPath: target.logPath,
    sceneDir,
    openedVia: opened.found ? opened.via : 'MISS（侧栏未定位到该会话）',
    statusPane: statusPaneOpened,
  })
  if (flag('open-graph')) summary.push(`  研究图谱页签: ${graphPaneOpened ?? 'MISS（胶囊未找到）'}`)
  if (!opened.found) {
    exitCode = 1
    summary.push('  结果: 失败——会话未能在侧栏定位（工作区已登记但仍不可见？页面仍已抓取，见场景包）')
  } else {
    summary.push(`  结果: 已捕获（page.png ${shot.length}B）`)
  }
  if (AS_JSON) {
    console.log(JSON.stringify({ ok: opened.found, sessionId: target.sessionId, cwd: meta.cwd, sceneDir, openedVia: opened.via, consoleProblems: consoleProblems.length, exceptions: exceptions.length }, null, 2))
  }
  for (const line of summary) console.log(line)
} catch (error) {
  if (isBrowserPrerequisiteError(error)) {
    exitCode = 2
    console.error(`session-replay: NOT-RUN — ${detailOf(error)}`)
  } else {
    exitCode = 1
    console.error(`session-replay: 运行期失败——${detailOf(error)}`)
  }
} finally {
  if (browser !== undefined) await browser.close().catch(() => {})
  if (child !== undefined) {
    const proc = child
    proc.kill('SIGTERM')
    await new Promise<void>((resolveExit) => { proc.once('exit', () => { resolveExit() }); setTimeout(resolveExit, 8000) });
    if (proc.exitCode === null) proc.kill('SIGKILL')
  }
}
process.exit(exitCode)

/** RPC 失败体：优先 `result.error`，否则整份 body（`errorOf` 文案的既有取法）。 */
function failureDetailOf(body: unknown): unknown {
  if (body === null || typeof body !== 'object') return body
  if (!('result' in body)) return body
  const result = body.result
  if (result === null || typeof result !== 'object' || !('error' in result)) return body
  return result.error ?? body
}

/** `workspace/create` 返回的 workspace id（两种既有形态：`workspace.workspaceId` / 顶层 `workspaceId`）。 */
function workspaceIdOf(value: unknown): string | null {
  if (value === null || typeof value !== 'object') return null
  if ('workspace' in value) {
    const workspace = value.workspace
    if (workspace !== null && typeof workspace === 'object' && 'workspaceId' in workspace && typeof workspace.workspaceId === 'string') return workspace.workspaceId
  }
  if ('workspaceId' in value && typeof value.workspaceId === 'string') return value.workspaceId
  return null
}
