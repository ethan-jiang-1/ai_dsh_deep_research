#!/usr/bin/env node
// 探针：cdp-probe
// 状态：常驻
// 一句话：驾驶舱显示/点击/会话回复在真实浏览器成立（--ask 以日志落盘为判据）
// 何时跑：改驾驶舱渲染/交互/页签；run-driver 浏览器判据；BUG-021 回归
// 档位：连已起 GUI（--ask 按会话档）
// 判据：C1 页面断言（--expect-face/--expect-no-leak）；C2 --ask 消息在会话日志落盘；C3 无 console 异常
// 不证明：模型内容质量；跨主题视觉；截图之外的布局问题
// 为什么存在：Playwright actionability 被 DSH UI 挡死；执行冒烟与人工目验之间的交互驱动环
// cdp-probe —— DSH deep-research 驾驶舱的真浏览器场景（裸 CDP，见 checks/lib/shared/cdp-driver.ts）。
//
// 为什么存在：执行冒烟（client-load.entry，Playwright）断言面是"能渲染"，但**交互驱动**在
// Playwright 里会被 DSH 自身的 UI 挡死——Preview Notice 横幅盖住右栏开关、会话行内嵌
// Answer 按钮抢点击（actionability 检查不过 = 超时）。裸 CDP 的 evaluate/click 走 JS 派发，
// 绕开全部可点性检查——本脚本是"执行冒烟"和"owner 亲眼看"之间的那一环（模式与场景层
// 借鉴自 ai_dsh_loop_advisor，2026-10-01 owner 指令内化）。
//
// 用法：
//   node probes/browser/cdp-probe.ts '<gui-url>' [--open-session '<标题>'] [--open-status]
//        [--expect-face '<文本>'] [--expect-no-leak '<文本>'] [--ask '<消息>']
//        [--session '<会话 id>'] [--sessions '<会话根>'] [--screenshot <png>] [--html <html>] [--keep-browser]
//
//   '<gui-url>'  boot 好的 GUI URL（含 ?token=，boot-run 横幅给出的那条）
//   --open-session '<标题>'  按标题点开侧栏会话行（最深层元素 JS 派发——行内嵌按钮不抢）
//   --open-status            展开右栏并点「研究状态」胶囊（JS 派发，绕过遮挡）
//   --open-graph             同上，点「研究图谱」胶囊（图谱版本轨/覆盖率症状的现场）
//   --expect-face '<文本>'   断言页面文本含该串（如本场 bundle 的问题行片段）
//   --expect-no-leak '<文本>' 断言页面文本**不含**该串（如旧 run 的问题行——BUG-001 回归哨）
//   --ask '<消息>'           向当前会话的输入框输入并发送；**判据 = 会话日志落盘对账**（BUG-021
//                            修复：日志里出现本条 user/message 才算送达），UI 回复等待只作次信号
//   --session '<会话 id>'    覆盖自动探测（缺省从页面 `[data-conversation-session]` 读前台会话）
//   --sessions '<会话根>'     会话根覆盖（缺省 $DSH_HOME/sessions，再退本仓 runtime/harness-home）
//   --keep-browser           保留无头浏览器（打印调试端口供手工检查）
//
// stdout 输出一个 JSON verdict；全部期望成立 exit 0，否则 1，用法/环境错 2。
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { launchCdpBrowser } from '../../checks/lib/shared/cdp-driver.ts'
import { readSessionEvents, resolveSessionLog } from '../../checks/lib/shared/session-log.ts'
import { PREVIEW_NOTICE_PROBE_JS, SHOW_MORE_SESSIONS_PATTERN } from '../../checks/lib/shared/web-ui-nav.ts'
import { reconcileInjectedMessage } from '../../checks/lib/channel/inject-reconcile.ts'
import { pickSendTarget } from '../../checks/lib/probes/probe-send-target.ts'
import { nextStatusPaneAction } from '../../checks/lib/shared/probe-status-tab.ts'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '../..')

/** 收窄到可按键读取的对象（数组也算；null/原始值不算）。非 shared isRecord/recordOf：shared 版排除数组。 */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const recordOf = (value: unknown): Record<string, unknown> | null => (isRecord(value) ? value : null)

/** `evaluate` 结果的布尔面：仅 boolean true 判真（页面异常对象/undefined 一律 false）。 */
const isTrue = (value: unknown): boolean => typeof value === 'boolean' && value

/** `evaluate` 结果的字符串面（非字符串 → ''；页面异常对象不塞进文本判据）。 */
const strOf = (value: unknown): string => (typeof value === 'string' ? value : '')

/** catch 到的任意 throw 值 → 诊断文本（非 Error 走 JSON 序列化，不做 `[object Object]` 隐式转换）。 */
const errorTextOf = (error: unknown): string =>
  error instanceof Error ? error.message : (typeof error === 'string' ? error : JSON.stringify(error) || '')

const args = process.argv.slice(2)
const guiUrl = args.find(a => !a.startsWith('--'))
const flag = (name: string): boolean => args.includes(name)
const openSessionTitle = argvValue('--open-session')
const openStatus = flag('--open-status') || flag('--open-graph')
// 打开哪一页：默认研究状态；--open-graph 切到研究图谱（同一套展开/选取/判据）。
// 选谁按 `data-sidebar-right-guide-entry` 的稳定 id（与界面语言无关）；标题只用于判"页签
// 开没开"，因此带 zh/en 两个候选（headless 浏览器 locale = en-US 时标题是英文）。
const paneEntry = flag('--open-graph') ? 'research-graph' : 'research-status'
const paneTitles = flag('--open-graph') ? ['研究图谱', 'Research Graph'] : ['研究状态', 'Research Status', 'Status', 'Info']
const paneTestId = flag('--open-graph') ? undefined : 'guide-open-status'
const expectFace = argvValue('--expect-face')
const expectNoLeak = argvValue('--expect-no-leak')
const ask = argvValue('--ask')
const sessionOverride = argvValue('--session')
const keepBrowser = flag('--keep-browser')
const screenshotPath = argvValue('--screenshot')
const htmlPath = argvValue('--html')
// 会话根：显式 > 环境（source tools/env.sh 后 = 本仓 dev home）> 本仓缺省。用哪个根进 verdict
// （不复刻 evidence-audit 的"外来 DSH_HOME 自拒"：那儿误审会判出假 CRITICAL；这儿错根只会
//  报 session-log-not-found，可见、fail-loud，不静默给绿）。
const sessionsRoot = argvValue('--sessions') ?? join(process.env.DSH_HOME ?? join(ROOT, 'runtime', 'harness-home'), 'sessions')

/** 会话 id → 物理日志路径（会话按 cwd 分组存放：<根>/<组>/<会话 id>/<log>）。 */
const sessionLogOf = (sessionId: string): string | null => {
  if (!existsSync(sessionsRoot)) return null
  for (const group of readdirSync(sessionsRoot)) {
    const dir = join(sessionsRoot, group, sessionId)
    if (!existsSync(dir)) continue
    const log = resolveSessionLog(dir)
    if (log !== null) return log
  }
  return null
};

if (guiUrl === undefined || !/^https?:\/\//.test(guiUrl) || !guiUrl.includes('token=')) {
  console.error("cdp-probe: PASS a booted GUI URL like 'http://127.0.0.1:<port>/?token=<t>'")
  process.exit(2)
}

/** Preview Notice 探测器的返回面（`{ present, clicked }`；非布尔值 = 该字段读不到）。 */
interface PreviewNoticeState {
  present: boolean | undefined
  clicked: boolean | undefined
}

/** 把 `evaluate(PREVIEW_NOTICE_PROBE_JS)` 的结果收窄成布尔面；非对象 → null（调用方 break）。 */
const previewNoticeOf = (value: unknown): PreviewNoticeState | null => {
  const rec = recordOf(value)
  if (rec === null) return null
  return {
    present: typeof rec.present === 'boolean' ? rec.present : undefined,
    clicked: typeof rec.clicked === 'boolean' ? rec.clicked : undefined,
  }
}

/** 会话日志落盘对账结果（BUG-021：判据 = 日志里出现本条 user/message）。 */
interface CdpReconcile {
  sessionId: string | null
  root: string
  status: string
  scanned: number
  seq: number | null
  domSessionId: string | null
  logPath?: string
}

/** 发送按钮选择面的页面只读观测（判据在 checks/lib/probes/probe-send-target.ts）。 */
interface CdpSendProbe {
  composerY: number | null
  picked: string | null
  reason: string
  candidateLabels: string[]
  stopLabelsNear: string[]
  ariaLabelsNearComposer: string[]
}

/** 探针 verdict：stdout 的 JSON 判据面（--ask 档按会话档判）。 */
interface CdpVerdict {
  booted: boolean
  frameMounted: boolean
  overlayPresent: boolean
  overlayCleared: boolean | null
  sessionOpened: boolean
  statusPaneOpen: boolean
  statusPaneText: string
  dataFaceMarker: string
  expectFaceHeld: boolean | null
  expectNoLeakHeld: boolean | null
  asked: boolean
  answered: boolean | null
  consoleProblems: string[]
  exceptions: string[]
  error?: string
  failed?: string
  askQuestion?: string
  typed?: unknown
  sent?: string
  sentBy?: string | null
  sendProbe?: CdpSendProbe
  reconcile?: CdpReconcile
  landed?: boolean
  transcriptTail?: string
  screenshot?: string
  screenshotError?: string
  html?: string
  htmlError?: string
}
const verdict: CdpVerdict = {
  booted: false,
  frameMounted: false,
  overlayPresent: false,
  overlayCleared: null,
  sessionOpened: false,
  statusPaneOpen: false,
  statusPaneText: '',
  dataFaceMarker: '',
  expectFaceHeld: null,
  expectNoLeakHeld: null,
  asked: false,
  answered: null,
  consoleProblems: [],
  exceptions: [],
}

// 会话 cookie 先行取得（token-GET 的 303+Set-Cookie 在 curl/fetch 流程里时序确定），
// 再注入 CDP Chrome——auth 不依赖浏览器首航时序（BUG：CDP 首航 401 实测）。
let authCookie: string | undefined
for (let attempt = 0; attempt < 3 && authCookie === undefined; attempt++) {
  try {
    const res0 = await fetch(guiUrl, { redirect: 'manual' })
    authCookie = (res0.headers.get('set-cookie') ?? '').split(';')[0] || undefined
  } catch {}
  if (authCookie === undefined) await new Promise((r) => { setTimeout(r, 1500) })
}
const handle = await launchCdpBrowser(authCookie === undefined ? { url: guiUrl } : { url: guiUrl, cookie: authCookie })
  .catch((error: unknown) => ({ failed: errorTextOf(error) }))
if ('failed' in handle) {
  verdict.error = handle.failed
  console.log(JSON.stringify(verdict, null, 2))
  process.exit(1)
}
verdict.booted = true
const { evaluate, screenshot, consoleProblems, exceptions } = handle
verdict.consoleProblems = consoleProblems
verdict.exceptions = exceptions

try {
  // boot 等待：应用框体（侧栏列）挂载即算就位
  let frameMounted = false
  for (let i = 0; i < 40 && !frameMounted; i++) {
    frameMounted = isTrue(await evaluate('document.querySelector(\'[class*="sidebarCol"], [class*="listArea"]\') !== null'))
    if (!frameMounted) await new Promise((done) => { setTimeout(done, 500) })
  }
  verdict.frameMounted = frameMounted

  // 首屏遮罩（Preview Notice）：DSH 版本升级后首次访问必现，全屏 _mask_ 盖住侧栏与输入框。
  // 不关它，本探针的 JS 派发**照常成功**（绕过 hit-testing），于是 verdict 可以全绿而人打开
  // URL 正对着一屏 Continue——"绿"证的是 DOM 在，不是人看得见（2026-10-27 卫生轮实测：
  // run-driver GREEN 同刻截图仍被遮罩盖住）。故：先关，关不掉即红，结果写进 verdict。
  //
  // 两条实测约束：① **遮罩晚于侧栏挂载**（frameMounted 之后才渲染），不能"一次没看到"就当清场；
  // ② 关闭是异步持久化（DSH 的 WelcomeNotice 走 durable acknowledgment RPC，ack 后同一 host
  // 不再出现），故点击后要给足收敛时间并允许重试，否则把"正在 ack"误判成"关不掉"。
  {
    let absentStreak = 0
    for (let i = 0; i < 30 && absentStreak < 4; i++) {
      const notice = previewNoticeOf(await evaluate(PREVIEW_NOTICE_PROBE_JS).catch(() => null))
      if (notice === null) break
      verdict.overlayPresent = verdict.overlayPresent || isTrue(notice.present)
      if (notice.present !== true && notice.present !== undefined) absentStreak += 1
      else if (notice.clicked !== true && notice.clicked !== undefined) break // 标题在但按钮找不到：留给下方判红，不空转
      else absentStreak = 0
      await new Promise((resolve) => { setTimeout(resolve, 700) })
    }
    const after = previewNoticeOf(await evaluate(PREVIEW_NOTICE_PROBE_JS).catch(() => null))
    verdict.overlayPresent = verdict.overlayPresent || isTrue(after?.present)
    // 遮罩从未出现也算清场成功；出现且已消失同理。判红在下面统一给出（failed 点名）。
    verdict.overlayCleared = after !== null && after.present !== true && after.present !== undefined
  }

  // 场景助手（全部走 JS 派发——本工具存在的理由）
  const clickRowByText = async (text: string): Promise<boolean> => {
    const tryClickRow = async (): Promise<boolean> => (isTrue(await evaluate(`(() => {
      const t = ${JSON.stringify(text)};
      const byKey = Array.from(document.querySelectorAll('[data-row-key^="session:"]')).filter(el => {
        const r = el.getBoundingClientRect();
        return r.x < 256 && r.width > 0 && (el.textContent ?? '').trim().includes(t)
      });
      if (byKey.length > 0) {
        byKey[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return true
      }
      const all = Array.from(document.querySelectorAll('span,div')).filter(el => {
        const r = el.getBoundingClientRect();
        return r.x < 256 && r.width > 0 && (el.textContent ?? '').trim().includes(t)
      });
      let target = null;
      for (const el of all) { if (target === null || el.querySelectorAll('*').length < target.querySelectorAll('*').length) target = el }
      if (target === null) return false;
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return true
    })()`)))
    if (await tryClickRow()) return true
    // V5.5 侧栏「其他对话」(overflow:other-chats) 或折叠工作区组 (workspace:*) 先展开重试。
    const expandedSections = await evaluate(`(() => {
      const btns = Array.from(document.querySelectorAll('[data-row-key^="overflow:"][aria-expanded="false"], [data-row-key^="workspace:"][aria-expanded="false"]')).filter(el => {
        const r = el.getBoundingClientRect();
        return r.x < 256 && r.width > 0
      });
      for (const b of btns) b.click();
      return btns.length > 0
    })()`)
    if (isTrue(expandedSections)) {
      await new Promise((resolve) => { setTimeout(resolve, 800) })
      if (await tryClickRow()) return true
    }
    // 另一常见原因 = 「Show N more sessions」折叠（组内 65+ 会话）→ 点开重试。
    const expanded = await evaluate(`(() => { const m = Array.from(document.querySelectorAll('button,span')).find(x => new RegExp(${JSON.stringify(SHOW_MORE_SESSIONS_PATTERN)}).test(x.textContent ?? '')); if (m) { m.click(); return true } return false })()`)
    if (!isTrue(expanded) && !isTrue(expandedSections)) console.error('cdp-probe: 「展开更多会话」未命中（expand=not-found）——目标行可能仍在折叠组里')
    await new Promise((resolve) => { setTimeout(resolve, 2500) })
    return await tryClickRow()
  };
  // 页签选择/打开判据 = checks/lib/shared/probe-status-tab.ts（纯函数，keyless 钉住）。页面只读 DOM，
  // 选谁与判绿归纯函数——旧版有两个缺陷（2026-10-19 run-driver 落地时实测）：①点右栏后只等
  // 1.5s 就查按钮（右栏未挂载完 → 假红）；②paneText 取 body.innerText 里「研究状态」首现处
  // （会话正文提到这四个字 → 假阳）。现在：等页签**体**出现（`[data-sidebar-right-tab]` data
  // 钩子，不是会话正文）、按标题 span 精确匹配胶囊。
  const readStatusDom = async (): Promise<Record<string, unknown> | null> => recordOf(await evaluate(`(() => {
    // 标题 span 取按钮里最深的叶子（**不用 class*= 匹配**：哈希类名会连带容器，把描述串进来
    // ——2026-10-19 实测 [class*="entryTitle"] 命中的是含描述的容器，页签因此永远"找不到"）。
    const titleOf = (b) => {
      const leaves = Array.from(b.querySelectorAll('span,div')).filter(e => e.children.length === 0 && (e.textContent ?? '').length > 0);
      return leaves.length > 0 ? (leaves[0].textContent ?? '') : ''
    }
    return {
      expanded: document.querySelector('[data-sidebar-right-open]') !== null,
      currentSession: document.querySelector('[data-conversation-session]')?.getAttribute('data-conversation-session') ?? '',
      buttons: [...document.querySelectorAll('button')].map(b => ({
        label: (b.getAttribute('aria-label') ?? '').trim(),
        title: titleOf(b),
        guideEntry: b.getAttribute('data-sidebar-right-guide-entry'),
        testId: b.getAttribute('data-testid'),
      })),
      tabBodies: [...document.querySelectorAll('[data-sidebar-right-tab]')].map(e => e.textContent ?? ''),
    }
  })()`))
  const openStatusPane = async (): Promise<boolean> => {
    // 统一可重入状态机（BUG-441）：启动期 ensureProductWorkspace 异步切会话会让右栏回到
    // 折叠态；把「展开 → 点胶囊 → 等页签体」收在同一个循环里，切会话后会自动重展再点。
    let clickedSession = null
    for (let i = 0; i < 24; i++) {
      const dom = await readStatusDom()
      const currentSession = typeof dom?.currentSession === 'string' ? dom.currentSession : ''
      const step = nextStatusPaneAction({
        expanded: isTrue(dom?.expanded),
        currentSession,
        clickedSession,
        buttons: Array.isArray(dom?.buttons) ? dom.buttons : [],
        tabBodies: Array.isArray(dom?.tabBodies) ? dom.tabBodies : [],
        title: paneTitles,
        entry: paneEntry,
        testId: paneTestId,
      })
      if (step.action === 'done') return true
      if (step.action === 'expand') {
        clickedSession = null
        await evaluate(`(() => {
          const labelled = [...document.querySelectorAll('button')].find((b) =>
            /^(Open|打开).*(right sidebar|右侧边栏)$/i.test((b.getAttribute('aria-label') ?? '').trim()));
          const b = document.querySelector('[data-sidebar-right-expand]') ?? labelled;
          if (b === null || b === undefined) return false;
          b.click();
          return true;
        })()`)
        await new Promise((resolve) => { setTimeout(resolve, 1000) })
        continue;
      }
      if (step.action === 'click-tab' && 'index' in step) {
        const clicked = isTrue(await evaluate(`(() => { const b = [...document.querySelectorAll('button')][${step.index}]; if (b === undefined) return false; b.click(); return true })()`))
        if (clicked) clickedSession = currentSession
        await new Promise((resolve) => { setTimeout(resolve, 1500) })
        continue;
      }
      await new Promise((resolve) => { setTimeout(resolve, 1000) })
    }
    return false
  };
  const paneText = async (): Promise<string> => strOf(await evaluate(`(() => {
    // 页签体优先（不拿会话正文当观察面——那会把对话里提到的词读成页签内容）。多条命中时取
    // **最长**的一条：页签标题 span 与面板 body 共享同一 data 钩子，标题那条只有四个字。
    const bodies = [...document.querySelectorAll('[data-sidebar-right-tab]')].map(e => e.textContent ?? '');
    const titles = ${JSON.stringify(paneTitles)};
    const hit = bodies.filter(t => titles.some(title => t.includes(title))).sort((a, b) => b.length - a.length)[0];
    if (hit !== undefined) return hit.slice(0, 4000);
    return (document.body?.innerText ?? '').slice(0, 300)
  })()`))

  if (openSessionTitle !== undefined) {
    verdict.sessionOpened = await clickRowByText(openSessionTitle)
    // 会话激活 + journal 装载需要一拍（固定延时后单次检查——高频轮询下同断言会抖）
    await new Promise((resolve) => { setTimeout(resolve, 5000) })
  }
  if (openStatus) {
    verdict.statusPaneOpen = await openStatusPane()
    if (verdict.statusPaneOpen) {
      await new Promise((resolve) => { setTimeout(resolve, 3000) })
      verdict.statusPaneText = await paneText()
      const marker = await evaluate(`(() => {
        const el = document.querySelector('[data-research-face]');
        return el === null ? '' : (el.getAttribute('data-research-face') ?? '');
      })()`)
      verdict.dataFaceMarker = typeof marker === 'string' ? marker : ''
    }
  }

  // 断言面：开了状态页签 → 判 **pane 域**（泄漏哨兵不能拿对话区文本当误报源——会话正文
  // 天然会提到研究主题）；没开页签 → 退化为全文判。
  const scopeText = async () => {
    if (verdict.statusPaneOpen) return verdict.statusPaneText
    // evaluate 在页面异常时返回 {error} 对象——别把非字符串塞进 includes（探针自身崩溃）。
    const body = await evaluate('document.body?.innerText ?? \'\'');
    return typeof body === 'string' ? body : ''
  };
  if (expectFace !== undefined) {
    verdict.expectFaceHeld = (await scopeText()).includes(expectFace)
  }
  if (expectNoLeak !== undefined) {
    verdict.expectNoLeakHeld = !(await scopeText()).includes(expectNoLeak)
  }

  // 完整产品环：向当前会话输入框输入 → 发送 → 等回复出现。
  // 选择器依据（2026-10-11 实测定源，BUG-021）：composer = 页内唯一 [contenteditable] 且带
  // 稳定钩子 `data-composer-input`（勿依赖哈希类名）；提交按钮的 aria-label 是**状态机**
  // （vendor ui-conversation locales 'input.send*'）：空闲 'Send message'／在飞 'Queue message'／
  // 插话 'Steer message'，中文对应 '发送消息'／'排队发送'／'插话发送'。**陷阱**：running + 空草稿
  // 时同一位置的主按钮是 'Stop generating'（'停止生成'）——盲点"composer 区最后一个按钮"会掐断
  // 在飞 turn，故这里显式匹配 send 家族并对 stop 设防。
  // ask 不再以 sessionOpened 为门（会话可能已在前台，标题行点不中≠没有输入面）——改为以
  // composer 在场为门，缺席时 fail-loud 报 no-composer，不再落进"未见模型回复"的误导分支。
  if (ask !== undefined && !(openSessionTitle !== undefined && !verdict.sessionOpened)) {
    verdict.askQuestion = ask
    const before = strOf(await evaluate('document.body?.innerText ?? \'\''))
    verdict.typed = await evaluate(`(() => {
      const editable = document.querySelector('[data-composer-input]')
        ?? document.querySelector('[contenteditable="true"]') ?? document.querySelector('textarea');
      if (editable === null || editable === undefined) return 'no-editable';
      editable.focus();
      const ok = document.execCommand('insertText', false, ${JSON.stringify(ask)});
      return ok === true ? 'typed' : 'insert-failed';
    })()`)
    if (verdict.typed === 'no-editable') verdict.sent = 'no-composer'
    else {
      const sendAtMs = Date.now()
      // 判定与 DOM 访问分工：**页面只读按钮表与 composer 坐标**，选谁/拒点住
      // `checks/lib/probes/probe-send-target.ts`（纯函数，keyless 钉住状态机与 stop 陷阱），
      // 再由页面按索引点击——BUG-021 的两条现场规则因此有常驻资产，而不是只活在 evaluate 字符串里。
      const dom = recordOf(await evaluate(`(() => {
        const composer = document.querySelector('[data-composer-input]')
          ?? document.querySelector('[contenteditable="true"]') ?? document.querySelector('textarea');
        const cy = composer === null ? null : composer.getBoundingClientRect().y;
        return {
          composerY: cy === null ? null : Math.round(cy),
          buttons: [...document.querySelectorAll('button')].map((b) => ({
            label: (b.getAttribute('aria-label') ?? '').trim(),
            y: Math.round(b.getBoundingClientRect().y),
          })),
        };
      })()`))
      const domComposerYValue = dom?.composerY
      const domComposerY = typeof domComposerYValue === 'number' ? domComposerYValue : null
      const domButtons = Array.isArray(dom?.buttons) ? dom.buttons : []
      const target = pickSendTarget({ buttons: domButtons, composerY: domComposerY })
      verdict.sendProbe = {
        composerY: domComposerY,
        picked: target.picked,
        reason: target.reason,
        candidateLabels: target.candidateLabels,
        stopLabelsNear: target.stopLabelsNear,
        ariaLabelsNearComposer: target.labelsNear,
      }
      if (target.pickedIndex !== null) {
        await evaluate(`(() => {
          const b = [...document.querySelectorAll('button')][${target.pickedIndex}];
          if (b === undefined) return false;
          b.click();
          return true;
        })()`)
      }
      verdict.sent = target.picked === null ? (target.reason === 'stop-only' ? 'stop-only' : 'no-send-button') : 'sent'
      verdict.sentBy = target.picked
      if (verdict.sent === 'sent') {
        // ── 落盘对账（BUG-021 修复核心）────────────────────────────────────────────
        // 「点了发送」≠「消息进了会话」。判据 = 会话日志里出现本条 user/message（时间下界 =
        // 点击时刻，防上一次同文注入假阳）。会话 id 优先取显式 --session，缺省从页面稳定钩子
        // `[data-conversation-session]` 读前台会话。三种"没落盘"必须分开报，不含糊：
        //   log-unreadable（在飞写入时尾帧可能不完整——fail-closed，重试后仍不可读就如实报）
        //   session-log-not-found（会话 id 没对上物理日志——多半是会话根不对）
        //   not-landed（日志可读、时间窗内就是没有这条消息 = 真没进去）
        const sessionIdFromDomValue = await evaluate(`(() => {
          const el = document.querySelector('[data-conversation-session]');
          return el === null ? null : el.getAttribute('data-conversation-session');
        })()`)
        const sessionIdFromDom = typeof sessionIdFromDomValue === 'string' ? sessionIdFromDomValue : null
        const sessionId = sessionOverride ?? sessionIdFromDom ?? null
        const reconcile: CdpReconcile = { sessionId, root: sessionsRoot, status: 'skipped', scanned: 0, seq: null, domSessionId: sessionIdFromDom }
        // 显式 --session 与页面前台会话不一致 = 注入进的是**另一个会话**，而对账盯的是它——
        // 两者不同源时必须显式报错（实测教训：同 workspace 里存在同名/同题会话时，按标题点开会话
        // 行可能落到别的会话上，于是"对账说没落盘"而"UI 显示有回复"，两头都不算错但结论会被误读）。
        if (sessionOverride !== undefined && sessionIdFromDom !== null && sessionIdFromDom !== sessionOverride) {
          reconcile.status = 'session-mismatch'
          verdict.reconcile = reconcile
          verdict.landed = false
        } else if (sessionId === null) reconcile.status = 'no-session-id'
        else {
          const logPath = sessionLogOf(sessionId)
          if (logPath === null) reconcile.status = 'session-log-not-found'
          else {
            reconcile.logPath = logPath
            for (let i = 0; i < 6; i++) {
              const { readable, events } = readSessionEvents(logPath)
              if (!readable) reconcile.status = 'log-unreadable'
              else {
                const r = reconcileInjectedMessage({ events, text: ask, sinceMs: sendAtMs })
                reconcile.scanned = r.scanned
                if (r.landed) { reconcile.status = 'landed'; reconcile.seq = r.seq; break }
                reconcile.status = 'not-landed'
              }
              await new Promise((res) => { setTimeout(res, 3000) })
            }
          }
        }
        verdict.reconcile = reconcile
        verdict.landed = reconcile.status === 'landed'
      }
    }
    if (verdict.sent === 'sent') {
      // 次信号：模型已回复且正文可见。优先按会话日志中 `reconcile.seq` 之后的 assistant 文本对账
      // （避免硬编码「探针收到」及 `+40` 字符阈值把严格四字回复判假红）；无日志时退化为长度增长判据。
      let answered = false
      const logPath = verdict.reconcile?.logPath
      const reconcileSeq = verdict.reconcile?.seq
      const afterSeq = typeof reconcileSeq === 'number' ? reconcileSeq : -1
      for (let i = 0; i < 40 && !answered; i++) {
        await new Promise((resolve) => { setTimeout(resolve, 4000) })
        const now = strOf(await evaluate('document.body?.innerText ?? \'\''))
        if (typeof logPath === 'string' && afterSeq >= 0) {
          const { readable, events } = readSessionEvents(logPath)
          if (readable) {
            const texts: string[] = []
            for (const ev of events) {
              const rec = recordOf(ev)
              if (rec === null) continue
              const seqValue = rec.seq
              if ((typeof seqValue === 'number' ? seqValue : -1) <= afterSeq || rec.type !== 'assistant/message') continue
              const data = recordOf(rec.data)
              const message = recordOf(data?.message)
              const content = Array.isArray(message?.content) ? message.content : []
              for (const blk of content) {
                const block = recordOf(blk)
                const blockText = block?.text
                if (block?.type === 'text' && typeof blockText === 'string' && blockText.trim() !== '') {
                  texts.push(blockText.trim())
                }
              }
            }
            const replyText = texts.join('\n').trim()
            if (replyText !== '') {
              const snippet = replyText.slice(0, 24)
              // 首条消息发出后 StartCard 会自动卸载（正文字符数反而净减），故不比对 before.length；
              // 若 ask 本身已包含回复片段（如「探针收到」），要求页面出现 ≥2 次以确认助理回复已渲染。
              const askCount = ask.includes(snippet) ? (ask.split(snippet).length - 1) : 0
              const nowCount = now.split(snippet).length - 1
              if (nowCount > askCount) answered = true
            }
          }
        } else {
          answered = now.length > before.length + ask.length + 2
        }
      }
      verdict.answered = answered
      verdict.transcriptTail = strOf(await evaluate('document.body?.innerText ?? \'\'')).slice(-300)
    }
  }

  if (!verdict.overlayCleared) {
    verdict.failed = verdict.overlayPresent
      ? '首屏 Preview Notice 遮罩关不掉（Continue 未命中或未消失）——人打开 URL 会撞上全屏遮罩，DOM 在位不等于页面可用'
      : '首屏遮罩状态未取证（overlayCleared 非 true）——未跑 ≠ 通过'
  }
  if (openSessionTitle !== undefined && !verdict.sessionOpened) {
    verdict.failed = `--open-session 未命中目标会话行「${openSessionTitle}」（sessionOpened=false）——拒绝向未知前台会话继续操作`
  }
  if (expectFace !== undefined && verdict.expectFaceHeld !== true) verdict.failed = `expect-face 未命中: ${expectFace}`
  if (expectNoLeak !== undefined && verdict.expectNoLeakHeld !== true) verdict.failed = `expect-no-leak 失守: ${expectNoLeak}`
  if (verdict.failed === undefined && ask !== undefined && verdict.answered !== true) {
    // fail-loud：区分「没发出去」「发出去了没落盘」「落了盘但没等到回复」——旧版一律报最后一种，
    // 把真因盖掉，是 BUG-021 症状"静默失效"的直接来源。
    const rc: Partial<CdpReconcile> = verdict.reconcile ?? {}
    if (verdict.sent !== 'sent') {
      // stop-only 是**危险态**（该位置只有"停止生成"）：探针按设计拒点——盲点会掐断在飞 turn。
      // 与"压根没有 send 家族按钮"分开报，免得把危险态读成普通缺按钮。
      verdict.failed = (verdict.sendProbe?.reason === 'stop-only'
        ? 'ask 未发出：该位置只有 stop 家族按钮（拒点，未掐断在飞 turn）'
        : `ask 未发出（sent=${verdict.sent}，sentBy=${verdict.sentBy ?? 'null'}）`)
        + `: send 家族候选=${JSON.stringify(verdict.sendProbe?.candidateLabels ?? [])} `
        + `composer 带 aria-label 按钮=${JSON.stringify(verdict.sendProbe?.ariaLabelsNearComposer ?? [])} `
        + `stop 家族在场=${JSON.stringify(verdict.sendProbe?.stopLabelsNear ?? [])}`
    } else if (verdict.landed) {
      verdict.failed = `消息已落盘（journal 对账命中 seq=${rc.seq ?? 'null'}）但等待窗口内未见模型回复`
    } else if (rc.status === 'session-mismatch') {
      verdict.failed = `注入目标与对账目标不一致：页面前台会话 = ${rc.domSessionId}，--session 指定 = ${rc.sessionId}`
        + '——消息可能进了另一个会话。请按标题确认点开的是哪个会话（同 workspace 同名会话会撞），'
        + '或去掉 --session 让探针按页面前台会话对账'
    } else if (rc.status === 'not-landed') {
      verdict.failed = `消息未落盘：journal 对账在时间窗内未命中（会话 ${rc.sessionId}，扫描 ${rc.scanned} 条用户事件）——`
        + '点击未生效或服务端未接受'
    } else {
      verdict.failed = `已点击发送但**无法对账**（reconcile=${rc.status ?? 'missing'}，会话=${rc.sessionId ?? 'null'}，`
        + `根=${rc.root ?? 'null'}${rc.logPath !== undefined ? `，日志=${rc.logPath}` : ''}）——`
        + '送达与否未知，按未证送达处理'
    }
  }
} finally {
  verdict.consoleProblems = consoleProblems.slice(0, 10)
  verdict.exceptions = exceptions.slice(0, 10)
  // 截图必须在 settle 前：agent 的可见证据（失败也留）——路径由调用方给，父目录自动建。
  if (screenshotPath !== undefined) {
    try {
      verdict.screenshot = (await screenshot(screenshotPath, { fullPage: true })).path
    } catch (error) {
      verdict.screenshotError = String(error instanceof Error ? error.message : error).slice(0, 300)
    }
  }
  // DOM 快照（npm 用户/agent 排障用）：失败也落——比截图更能看出"哪个节点没渲染"。
  if (htmlPath !== undefined) {
    try {
      mkdirSync(join(htmlPath, '..'), { recursive: true })
      const html = await evaluate('document.documentElement.outerHTML')
      writeFileSync(htmlPath, typeof html === 'string' ? html : JSON.stringify(html) || '')
      verdict.html = htmlPath
    } catch (error) {
      verdict.htmlError = String(error instanceof Error ? error.message : error).slice(0, 300)
    }
  }
  if (!keepBrowser) await handle.settle()
}

console.log(JSON.stringify(verdict, null, 2))
let exitCode = 0
if (verdict.error !== undefined || verdict.failed !== undefined) exitCode = 1
process.exit(exitCode)
