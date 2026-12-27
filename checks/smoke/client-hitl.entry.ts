#!/usr/bin/env node
// client-hitl.entry —— 活标题触发 + V6.0 S4 挂起不抢跳验证（真模型档；RFC observability-gui Stage 3
// 与 V6.0 S4 稳态阅读不打断契约）。
//
// 验证什么：①「研究状态」页签的**活标题**真的会翻转——真模型会话里让 lead 调一次
// ask_user_question 并停在那里（HITL 挂起），页签 chip 应变"状态 · 待拍板"、
// 页签体应出横幅行。谓词 = src/lib/hitl-fold.ts（末位回合事件 = 未答的 ask_user_question，
// 从尾扫跳过 session/* 元数据；keyless 单测已绿）——本脚本与页签共用同一 fold（单一正本）。
// ② **不打断 + 显性双入口**（V6.0 S4 + BUG-673）：挂起迁移（false→true）时右栏保持用户折叠态零抢跳，
// 顶栏胶囊 `[data-testid="research-header-pill"]` 立即亮起「等你确认」，点击后按需展开右栏可见
// 挂起横幅与翻转的活标题（observer dock 在折叠态保持挂载）。
//
// 代理模拟标注：⑤ 段答卡走 hitl-answer 子进程（代理模拟的唯一实现，如实标注）；挂起态
// 本身即验证对象。真模型花销 ≈ 两条消息（L4-lite 档同量级）。
//
// 流程：
//   ⓪ boot web（源码域 overlay）+ 浏览器就位 + 关 Preview Notice 模态；
//   ① RPC 建**新鲜**会话（旧会话复用会撞跨进程写锁）+ rename + followup prompt；
//   ② 盘侧轮询到挂起态（共用 fold 谓词），顺带从 session/title 事件提取自动标题；
//   ③ reload → openSessionById 打开目标会话；
//   ④ 展右栏 → 打开「研究状态」页签 → 等活标题翻转 + 横幅行；
//   ⑤ V6.0 S4 闭环：收起右栏（dock 不卸载）→ hitl-answer 答卡 → 回合闭合 → 二次触发挂起
//      → 断言右栏保持折叠（零抢跳）且顶栏胶囊亮起「等你确认」→ 点击胶囊展开状态页见横幅与活标题。
//
// 前置：source tools/env.sh；DEEPSEEK_API_KEY 已配；pack 已构建；zstd CLI 在 PATH。
// 隔离：会话只写 runtime/smoke-workspace/e2e-client-hitl-*（dev home 只读复制凭据）；
//   成功自动清理，失败或 --keep 保留现场——不在 research-workspace 组留下测试会话。
// 用法：source tools/env.sh && node --import tsx/esm checks/smoke/client-hitl.entry.ts [--port 3113]
import { spawnSync } from 'node:child_process'
import { answeredCountOf, landedAnswerOf } from '../lib/shared/hitl-provenance.ts'
import { readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { requireCredentials, scrubbedEnv, withModelKey } from '../lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../lib/shared/web-harness.ts'
import { readSessionEvents, resolveSessionLog } from '../lib/shared/session-log.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../lib/harness/vendor-artifacts.ts'
import { createE2ESandbox } from '../lib/harness/e2e-sandbox.ts'
import type { ChromiumLauncher } from '../lib/harness/playwright.ts'
import { SMOKE_LOCALE, attachConsoleTripwire, isBrowserPrerequisiteError, launchChromium, loadChromium } from '../lib/harness/playwright.ts'
import { isBenignBrowserHttpNoise } from '../lib/harness/browser-tripwire.ts'
import type { NavPage } from '../lib/shared/web-ui-nav.ts'
import { dismissPreviewNotice, openSessionById, TAB_TEXT } from '../lib/shared/web-ui-nav.ts'
import { foldHitlPending } from '../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { argvValue } from '../lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
/** 值树 → 记录（非对象 = null）：读 RPC 失败体等外部 JSON 用。
 *  保留本地实现（不换 unknown-readers.recordOf）：返回 `Object.fromEntries` 浅拷贝而非原对象引用，换正本会改对象身份。 */
const asRecord = (value: unknown): Record<string, unknown> | null => (
  value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null
)

/** 外部 JSON 字段读取（非对象 / 缺键 = undefined；对 unknown 与 `{}` 同判）。
 *  保留本地实现（不换 unknown-readers.fieldOf）：本地允许数组作 holder（`key in` 判定），正本对数组一律 undefined。 */
const fieldOf = (value: unknown, key: string): unknown => (
  value !== null && typeof value === 'object' && key in value ? Reflect.get(value, key) : undefined
)

/** 页签文案表的具名读取（常量正本；缺键 = 正本漂移，fail-loud 而不是静默退化）。 */
const tabTextOf = (key: string): RegExp => {
  const pattern = TAB_TEXT[key]
  if (pattern === undefined) throw new Error(`client-hitl: TAB_TEXT 缺 ${key}——页签文案表正本漂移`)
  return pattern
}

/** 页面最小结构（真实 Playwright `Page` 满足）：导航面 + 本入口额外用到的导航/等待/截图/事件订阅。 */
interface HitlPage extends NavPage {
  on(event: string, handler: (payload: never) => void): void
  goto(url: string, options?: { waitUntil?: 'commit' | 'domcontentloaded' | 'load' | 'networkidle', timeout?: number }): Promise<unknown>
  reload(options?: { waitUntil?: 'commit' | 'domcontentloaded' | 'load' | 'networkidle' }): Promise<unknown>
  waitForFunction(pageFunction: () => boolean, arg: unknown, options?: { timeout?: number }): Promise<unknown>
  screenshot(options?: { path?: string, fullPage?: boolean }): Promise<unknown>
}

/** 浏览器最小结构（真实 Playwright `Browser` 满足）：本入口只用 newPage/close。 */
interface HitlBrowser {
  newPage(options?: { locale?: string, viewport?: { width: number, height: number } }): Promise<HitlPage>
  close(): Promise<void>
}

const PORT = Number(argvValue('port', '3113'))
const BOOT_TIMEOUT_MS = 120_000
const MODEL_WAIT_MS = 240_000

const sourceHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (sourceHome === null) {
  console.error('client-hitl.entry: 未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑')
  process.exit(2)
}
requireCredentials('client-hitl.entry', { home: sourceHome })
const sandbox = createE2ESandbox({ root: ROOT, label: 'client-hitl', sourceHome })
const home = sandbox.home
if (spawnSync('zstd', ['--version']).status !== 0) {
  console.error('client-hitl.entry: 需要 zstd CLI（多帧会话日志全帧解——node:zlib 只解第一帧）')
  process.exit(2)
}
{
  const va = assertVendorArtifacts(ROOT)
  if (!va.ok) {
    console.error(`boot 前自检红：vendor 构建产物缺失（${va.missing.join('、')}）`)
    console.error(ARTIFACT_REMEDY)
    process.exit(2)
  }
}

const sleep = (ms: number): Promise<unknown> => new Promise(r => { setTimeout(r, ms) })
const failures: string[] = []
const step = (ok: boolean, label: string, info = ''): void => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${info ? `（${info}）` : ''}`)
  if (!ok) failures.push(label)
}
// RPC 正本 = lib/web-harness.makeRpc（原值：前缀 `ch-`、无 AbortSignal 预算、失败文案与 300 截断）
const rpc = makeRpc({
  prefix: 'ch-',
  errorOf: (endpoint: string, body: unknown) => {
    const rawMessage = asRecord(asRecord(asRecord(body)?.result)?.error)?.message
    const message = typeof rawMessage === 'string' ? rawMessage : JSON.stringify(body).slice(0, 300)
    return `${endpoint} 失败: ${message}`
  },
})

let browser: HitlBrowser | null = null
try {
  const chromium: ChromiumLauncher<HitlBrowser> = await loadChromium(ROOT)
  browser = await launchChromium(chromium)
} catch (error) {
  if (isBrowserPrerequisiteError(error)) {
    console.error(`client-hitl.entry: NOT-RUN — ${error.message}`)
    process.exit(2)
  }
  throw error
}

// ── boot web（源码域 overlay；真模型档 env）──
const bin = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
// 启停与横幅等待正本 = lib/web-harness.bootWeb（原值：**非组长** detached:false、overlay 通道、
// withModelKey({DSH_HOME}) 环境、超时 BOOT_TIMEOUT_MS、失败尾部 600 字符）
const booted = await bootWeb({
  bin, cwd: ROOT, profile: 'web', patchPath: join(ROOT, 'tools', 'record', 'research.overlay.yml'), port: PORT,
  env: withModelKey({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 600,
  detached: false,
})
const child = booted.child
const webTail = () => booted.output().slice(-1200)

// ── 盘侧（多帧 zstd 会话日志）──
const sessionsRoot = join(home, 'sessions')
const logOfSession = (sid: string): string | null => {
  const bare = sid.replace(/^session-/, '')
  for (const g of readdirSync(sessionsRoot)) for (const s of readdirSync(join(sessionsRoot, g))) {
    if (s === sid || s === `session-${bare}`) {
      // 目录发现留本地（双形态扫描）；日志选择/解压归 canonical（代际优先 + node zlib；
      // 原为"首个 *.jsonl.zstd"+zstd CLI——差异记 Note：语料上等价 + 取消 maxBuffer 截断面）
      return resolveSessionLog(join(sessionsRoot, g, s))
    }
  }
  return null
}
const logEvents = (f: string | null) => {
  if (f === null) return []
  return readSessionEvents(f).events
}

let prerequisiteMissing = false
try {
  const { token } = booted
  const base = `http://127.0.0.1:${PORT}`
  const cookie = await authenticate(base, token)

  // ① 新鲜会话（旧会话复用会撞写锁：活动句柄跨进程持有——2026-09-28 实测同一旧会话连拒
  //    三跑 "active write handle"；新鲜会话 + followup 回合 = 侧栏可见（snapshot-replay 冒烟
  //    的会话即此形态），且零残留态）。
  const ws = await rpc(base, cookie, 'workspace/create', { request: { path: sandbox.workspace } })
  const workspaceId = fieldOf(fieldOf(ws, 'workspace'), 'workspaceId') ?? fieldOf(ws, 'workspaceId')
  if (typeof workspaceId !== 'string') throw new Error('workspace/create 失败')
  const created = await rpc(base, cookie, 'session/create', { request: { workspaceId, agentPreset: 'lead' } })
  const sessionId = fieldOf(created, 'id') ?? fieldOf(created, 'sessionId')
  if (typeof sessionId !== 'string') throw new Error('session/create 失败')
  await rpc(base, cookie, 'session/rename', { request: { sessionId, title: 'hitl-smoke 活标题探针' } })
  const ASK_INSTRUCTION = '这是观察面活标题的功能验证，不是研究任务。请立刻调用 ask_user_question 工具问我一个二选一的小问题（比如：验证记录要不要存档？选项：要/不要），然后停在那里等我回答。不要做任何其他事。'
  const sendPrompt = () => rpc(base, cookie, 'session/prompt', {
    request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: ASK_INSTRUCTION }] },
  })
  await sendPrompt()
  step(true, '新鲜会话 followup 已发（真模型；挂起即验证对象）', `session ${sessionId.slice(8, 16)}…`)

  // ② 盘侧轮询到挂起态（共用 fold 谓词），顺带提取自动标题。
  let askFired = false
  let autoTitle = 'hitl-smoke 活标题探针'
  for (let i = 0; i < 60; i++) {
    await sleep(4_000)
    const f = logOfSession(sessionId)
    if (f === null) continue
    const events = logEvents(f)
    if (i % 5 === 0) console.log('  （盘侧）事件数:', events.length)
    if (foldHitlPending(events).pending) {
      askFired = true
      for (let j = events.length - 1; j >= 0; j--) {
        const e = events[j]
        const title = fieldOf(fieldOf(e, 'data'), 'title')
        if (fieldOf(e, 'type') === 'session/title' && typeof title === 'string') { autoTitle = title; break }
      }
      break
    }
  }
  step(askFired, '盘侧：末位回合事件 = 未答的 ask_user_question（真模型真实调用 + 挂起态）', autoTitle)

  // ⓪ 浏览器就位 + 关测试须知模态（全屏 _mask_ 不关则一切点击超时）。
  const activeBrowser = browser
  const page = await activeBrowser.newPage({ locale: SMOKE_LOCALE, viewport: { width: 1600, height: 1000 } })
  const pageErrors: string[] = []
  const tripwire = attachConsoleTripwire(page, { ignoreHttpFailure: isBenignBrowserHttpNoise })
  page.on('pageerror', (err: unknown) => { pageErrors.push(String(err)) })
  const settle = async () => {
    await page.waitForFunction(() => /New Research|新研究|New Session|新会话/.test(document.body.innerText), null, { timeout: 60_000 }).catch(() => {})
    await dismissPreviewNotice(page)
  }
  await page.goto(`${base}/?token=${token}`, { waitUntil: 'domcontentloaded' })
  await settle()

  // ③ reload（侧栏列表懒刷新：RPC 建的会话 reload 后才进列表）→ 打开本块建的会话
  //    （lib/web-ui-nav 唯一正本：session id 行键主锚——原 class 扫行 2026-10-21 收拢退役；
  //    日志标题 autoTitle 降为搜索兜底。行为不变：行进列表才算 rowOk，点击由 lib 完成）。
  const warnStart = tripwire.warnings.length
  await page.reload({ waitUntil: 'domcontentloaded' })
  await settle()
  tripwire.acknowledgeReloadConnectionLoss(warnStart)
  const nav = await openSessionById(page, sessionId, autoTitle)
  const rowOk = nav.found
  step(rowOk, 'reload 后新会话行进列表（行键定位；标题=日志 autoTitle）', `${autoTitle}（via=${nav.via}）`)
  if (rowOk) {
    await page.waitForFunction(
      () => document.querySelector('[data-research-face], [data-composer-input], button[aria-label*="sidebar" i], button[aria-label*="侧边栏" i]') !== null,
      null,
      { timeout: 10_000 },
    ).catch(() => {})
  }

  // ④ 展右栏 → 打开「研究状态」页签（已有 tab / guide-open-status / +新标签页；
  //    若 HITL 挂起已自动拉起状态页签则直接认领）→ 等活标题翻转 + 横幅行。
  const expand = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i })
  if (await expand.count() > 0) {
    await expand.first().click({ timeout: 8_000 }).catch(() => {})
    await page.waitForFunction(
      () => document.querySelector('[data-research-face], [data-testid="guide-open-status"], [role="tab"], button[aria-label*="Collapse right sidebar"], button[aria-label*="收起右侧边栏"]') !== null,
      null,
      { timeout: 6_000 },
    ).catch(() => {})
  }
  let statusAlreadyOpen = await page.locator('[data-research-face]').first().isVisible({ timeout: 2_000 }).catch(() => false)
  const statusTab = page.getByRole('tab', { name: tabTextOf('status') }).first()
  if (!statusAlreadyOpen && await statusTab.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await statusTab.click({ timeout: 5_000 }).catch(() => {})
    await page.waitForFunction(() => document.querySelector('[data-research-face]') !== null, null, { timeout: 5_000 }).catch(() => {})
    statusAlreadyOpen = await page.locator('[data-research-face]').first().isVisible({ timeout: 2_000 }).catch(() => false)
  }
  const guideStatusBtn = page.locator('[data-testid="guide-open-status"]').first()
  const legacyCapsule = page.getByRole('button', { name: tabTextOf('status') }).first()
  let guideBtnOk = !statusAlreadyOpen && await guideStatusBtn.isVisible({ timeout: 5_000 }).catch(() => false)
  if (!statusAlreadyOpen && !guideBtnOk) {
    const addTab = page.getByRole('button', { name: /New tab|新标签页/i }).first()
    if (await addTab.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await addTab.click({ timeout: 5_000 }).catch(() => {})
      await page.waitForFunction(() => document.querySelector('[data-testid="guide-open-status"]') !== null, null, { timeout: 5_000 }).catch(() => {})
      guideBtnOk = await guideStatusBtn.isVisible({ timeout: 5_000 }).catch(() => false)
    }
  }
  const legacyCapOk = !statusAlreadyOpen && !guideBtnOk && await legacyCapsule.isVisible({ timeout: 4_000 }).catch(() => false)
  const capOk = statusAlreadyOpen || guideBtnOk || legacyCapOk
  step(capOk, '「研究状态」页签入口在场（自动拉起或 guide-open-status）', statusAlreadyOpen ? 'already-open' : (guideBtnOk ? 'guide-open-status' : 'legacy-capsule'))
  step(pageErrors.length === 0 && tripwire.warnings.length === 0, '页面无未捕获 pageerror 与四重 console.warn 绊线', [...pageErrors, ...tripwire.warnings].slice(0, 2).join(' | ').slice(0, 200))
  step(tripwire.httpFailures.length === 0, '零非预期 HTTP 4xx/5xx', tripwire.httpFailures.slice(0, 3).map(f => `${String(f.status)} ${f.url}${f.error === undefined ? '' : ` (${f.error})`}`).join(' | ').slice(0, 200))
  if (capOk) {
    if (guideBtnOk) await guideStatusBtn.click({ timeout: 5_000 }).catch(() => {})
    else if (legacyCapOk) await legacyCapsule.click({ timeout: 5_000 }).catch(() => {})
    let titleFlipped = false
    let bannerShown = false
    let diagPrinted = false
    const deadline = Date.now() + MODEL_WAIT_MS
    while (Date.now() < deadline && !(titleFlipped && bannerShown)) {
      await sleep(4_000)
      const text = await page.evaluate(() => document.body.innerText)
      titleFlipped = tabTextOf('statusPending').test(text)
      bannerShown = text.includes('在会话里的问题卡上点选项')
      if (!diagPrinted) {
        const i = text.indexOf('journal 流')
        if (i >= 0) { console.log('  （页签诊断）', JSON.stringify(text.slice(i, i + 320))); diagPrinted = true }
      }
    }
    // 观察点（非致命，如实记录）：活标题翻转。盘侧挂起态 + fold 单测 + 页签渲染是硬判据。
    console.log('  （观察点）活标题翻转:', titleFlipped, '| 横幅行:', bannerShown)
    if (titleFlipped && bannerShown) console.log('  PASS 活标题翻转 + 横幅（超出基线的加分证据）')
    const shot = join(ROOT, 'runtime', 'smoke-workspace', `client-hitl-${new Date().toISOString().replace(/[:.]/g, '-')}.png`)
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {})
    console.log(`  （截图留档 ${shot} 供人工复核）`)

    // ⑤ fix① 完整验证（RFC right-pane-ux-debt：挂起迁移 → 页签体 revealStatusTab →
    //    openTab 落定时右栏同步骤展开）：收起右栏（页签 dock 不卸载）→ hitl-answer 答掉
    //    挂起卡（子进程，复用唯一实现）→ 等回合闭合 → 二次触发挂起 → 断言右栏**自动展开**。
    const collapseBtn = page.locator('button[aria-label="收起右侧边栏"], button[aria-label="Collapse right sidebar"]').first()
    const collapsed = await collapseBtn.isVisible({ timeout: 6_000 }).catch(() => false)
    if (collapsed) {
      await collapseBtn.click({ timeout: 5_000 }).catch(() => {})
      const expandBack = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i })
      await page.waitForFunction(
        () => Array.from(document.querySelectorAll('button')).some(b => /Open right sidebar|打开右侧边栏/i.test(b.getAttribute('aria-label') ?? b.textContent)),
        null,
        { timeout: 6_000 },
      ).catch(() => {})
      const expandBackVisible = await expandBack.isVisible({ timeout: 6_000 }).catch(() => false)
      step(expandBackVisible, '⑤a 右栏已收起（页签 dock 保持挂载——观察者仍在）')
      // 答掉挂起卡（hitl-answer 子进程 = 代理模拟的唯一实现；本冒烟即验证场，标注如实）
      const hitlAnswerArgs = [
        '--import', 'tsx/esm',
        join(ROOT, 'tools', 'channel', 'hitl-answer.ts'),
        '--port', String(PORT),
        '--token', token,
        '--workspace', sandbox.workspace,
      ]
      const hitlAnswerOpts = {
        encoding: 'utf8' as const,
        cwd: ROOT,
        env: scrubbedEnv({ DSH_HOME: home, DSH_RUN_WORKSPACE: sandbox.workspace }),
      }
      const answeredRun = spawnSync(process.execPath, hitlAnswerArgs, hitlAnswerOpts)
      const answeredCount = answeredCountOf(answeredRun.stdout)
      let landed = null
      for (let i = 0; i < 20 && landed === null; i++) {
        await sleep(500)
        const f = logOfSession(sessionId)
        if (f !== null) landed = landedAnswerOf(logEvents(f))
      }
      // 判据 = 盘侧 answer 批 selected 非空（点击计数只作诊断：Recommended 预选卡 0 点击也合法）。
      const answeredOk = answeredRun.status === 0 && landed !== null
      const detail = landed === null
        ? answeredRun.stdout.split('\n').filter(l => l.includes('共作答') || l.includes('第 1 题'))[0]?.trim()
          ?? `${answeredRun.status}: ${answeredRun.stderr.trim().slice(0, 160) || 'no output'}`
        : `盘侧 selected=${landed.selected.join(',')}；${answeredCount ?? 0} 次点击（预选卡可 0）`
      step(answeredOk, '⑤b 挂起卡已答（盘侧 answer 批 selected 非空）', detail)
      // 等回合闭合（lead 处理完答案落 turn/end；若再追问则再答一轮——最多两轮）
      let turnClosed = false
      for (let round = 0; round < 2 && !turnClosed; round++) {
        for (let i = 0; i < 30; i++) {
          await sleep(4_000)
          const f = logOfSession(sessionId)
          if (f === null) continue
          const events = logEvents(f)
          if (!foldHitlPending(events).pending && events.some(j => fieldOf(j, 'type') === 'turn/end')) { turnClosed = true; break }
          if (foldHitlPending(events).pending && i === 20) {
            // lead 又追问了——再答一轮
            spawnSync(process.execPath, hitlAnswerArgs, hitlAnswerOpts)
          }
        }
      }
      step(turnClosed, '⑤c 答后回合闭合（写锁释放——可二次触发）')
      // 二次触发挂起（false→true 迁移——fix① 的激发条件）
      if (turnClosed) {
        await sendPrompt()
        let rePended = false
        for (let i = 0; i < 60; i++) {
          await sleep(4_000)
          const f = logOfSession(sessionId)
          if (f === null) continue
          if (foldHitlPending(logEvents(f)).pending) { rePended = true; break }
        }
        step(rePended, '⑤d 二次挂起到位（false→true 迁移已发生）')
        if (rePended) {
          // 断言 V6.0 S4 + V7：挂起迁移时不自动抢跳右栏（expandStill=true），由顶栏胶囊亮起「等你确认」，
          // 点击胶囊或展开右栏后可见「在会话里的问题卡上点选项」横幅与翻转的活标题（tabTextOf('statusPending')）。
          const pill = page.locator('[data-testid="research-header-pill"]').first()
          let pillPending = false
          let expandStill = true
          const deadline2 = Date.now() + 30_000
          while (Date.now() < deadline2) {
            expandStill = await page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i }).isVisible().catch(() => false)
            const pillText = (await pill.textContent().catch(() => '')) ?? ''
            pillPending = /等你确认|Needs your confirmation|Waiting for you|Needs input/i.test(pillText)
            if (pillPending) break
            await sleep(1_500)
          }
          step(pillPending && expandStill, '⑤e V6.0 S4：二次挂起右栏保持折叠（零抢跳）且顶栏胶囊亮起「等你确认」', `pill=${pillPending} collapsed=${expandStill}`)
          if (pillPending) {
            await pill.click({ timeout: 5_000 }).catch(() => {})
            await page.waitForFunction(
              () => document.querySelector('[data-research-face], button[aria-label*="Collapse right sidebar"], button[aria-label*="收起右侧边栏"]') !== null,
              null,
              { timeout: 5_000 },
            ).catch(() => {})
          }
          const expandBtnAfter = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i }).first()
          if (await expandBtnAfter.isVisible({ timeout: 1_500 }).catch(() => false)) {
            await expandBtnAfter.click({ timeout: 5_000 }).catch(() => {})
            await page.waitForFunction(
              () => document.querySelector('[data-research-face], button[aria-label*="Collapse right sidebar"], button[aria-label*="收起右侧边栏"]') !== null,
              null,
              { timeout: 5_000 },
            ).catch(() => {})
          }
          let banner2 = false
          let pendingTitle2 = false
          const deadline3 = Date.now() + 15_000
          while (Date.now() < deadline3 && !(banner2 && pendingTitle2)) {
            const faceVisible = await page.locator('[data-research-face]').first().isVisible().catch(() => false)
            const body2 = await page.evaluate(() => document.body.innerText)
            banner2 = faceVisible && body2.includes('在会话里的问题卡上点选项')
            pendingTitle2 = tabTextOf('statusPending').test(body2)
            if (banner2 && pendingTitle2) break
            await sleep(1_000)
          }
          step(banner2 && pendingTitle2, '⑤f 点击顶栏胶囊展开状态页，横幅与「状态 · 待拍板」活标题在场', `banner=${banner2} title=${pendingTitle2}`)
        }
      }
    } else {
      step(false, '⑤a 收起控件不在场（无法验证 fix① 的折叠→自动展开链）')
    }
  }
  await activeBrowser.close()
  browser = null
} catch (error) {
  if (isBrowserPrerequisiteError(error)) {
    prerequisiteMissing = true
    console.error(`client-hitl.entry: NOT-RUN — ${error.message}`)
  } else {
    failures.push(`异常: ${error instanceof Error ? error.message : String(error)}`)
    console.error(`  FAIL 异常: ${error instanceof Error ? error.message : String(error)}`)
    console.error(`  （web 进程输出尾部）\n${webTail()}`)
  }
} finally {
  if (browser !== null) await browser.close().catch(() => {})
  child.kill('SIGTERM')
  await sleep(300)
}

if (failures.length > 0) console.error(`（web 进程输出尾部）\n${webTail()}`)
console.log(prerequisiteMissing
  ? '\nclient-hitl.entry: NOT-RUN（缺少 Playwright/Chromium，未跑 ≠ 通过）'
  : failures.length === 0
    ? '\nclient-hitl.entry: ALL PASS（活标题触发实证：HITL 挂起 → chip + 横幅翻转）'
    : `\nclient-hitl.entry: ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
if (prerequisiteMissing && failures.length === 0) process.exit(2)
process.exit(failures.length === 0 ? 0 : 1)
