#!/usr/bin/env node
// checks/smoke/snapshot-replay.entry.ts — keyless 场景回放冒烟（发现式：`snapshots/replay/*/snapshot.json`）。
// 四层判据：A 回放通路（哨兵 + turn/end completed）· A·spine 回环脊柱（事件类型序 + tool/call name+callId +
// turn/end reason 与录制逐位一致）· A·world 终态世界树（声明 workspaceFinal 的 case；隔离 cwd vs workspace.expected/）
// · B 组装请求 diff（persona / request/header / 四处 user/message 注入；两侧先经 shared/replay-project 投影再逐字比）
// · C 渲染金标准（声明 renderExpected 的场景走 Playwright）。
// 录制：`node --import tsx/esm tools/record/record-role-fixture.ts --role <r>`（写盘前投影 + 写侧车）。
// 刷新（都须 --why <载体>）：--update-expected（ui 金标准）· --update-workspace-expected（终态世界树，独立 oracle）
//   · --refresh-sidecars（persona / 工具表侧车，keyless；fixture 不动）。
// 用法：source tools/env.sh && node checks/smoke/snapshot-replay.entry.ts [--port <free>] [--read-only] [--layers a,b,c] [--update-expected | --update-workspace-expected | --refresh-sidecars --why <载体>] [--scenario <id>] [--face <name>]
import { execSync, type ChildProcess } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { fieldOf, isRecord, textOfString } from '../lib/shared/unknown-readers.ts'
import { authenticate, bootWeb, postClientRequest } from '../lib/shared/web-harness.ts'
import { presetRoles } from '../lib/shared/roles.ts'
import { loadReplayScene, discoverReplayFaces } from '../lib/harness/replay-scene.ts'
import { projectKey } from '../lib/shared/session-log.ts'
import { compareWorkspaceTrees, isolatedCwd, prepareIsolatedCwd, readExpectedTree, snapshotTree, writeExpectedTree } from '../lib/harness/replay-workspace.ts'
import { captureReadyOf, compareLoopSpine, compareReplayRequests, compareReplaySettlements, unjudgedInjectionKinds, unexpectedInjectionKinds, sentinelInAssistantText, turnCompleted } from '../lib/shared/replay-request.ts'
import { PIN_FILES, pinEvents, pinLog, restoreEvents, serializeEvents, serializeSystemPin, serializeToolsPin } from '../lib/shared/replay-pins.ts'
import { positionRoots, projectLog } from '../lib/shared/replay-project.ts'
import { SMOKE_LOCALE, attachConsoleTripwire, isBrowserPrerequisiteError, loadChromium, launchChromium } from '../lib/harness/playwright.ts'
import { isBenignBrowserHttpNoise } from '../lib/harness/browser-tripwire.ts'
import { dismissPreviewNotice, openSessionById } from '../lib/shared/web-ui-nav.ts'
import { profileLayerIssues, runtimeVersionOf } from '../lib/shared/profile-health.ts'
import { acquireRunLock, exitCodeAfterLockRelease, formatRunLockBusy, reportRunLockRelease } from '../lib/harness/run-lock.ts'
import { resolveSnapshotMode } from '../lib/harness/snapshot-mode.ts'
import { listenersOn, pickFreePort, reclaimPort } from '../lib/harness/port-reclaim.ts'
import { stopProcessGroup } from '../lib/harness/process-group.ts'
import { processStartMsOf, processTreeContains } from '../lib/harness/process-tree.ts'
import { createReplayLifecycle } from '../lib/harness/replay-lifecycle.ts'
import { bootOnFreePort, type PortRetryInfo } from '../lib/shared/boot-port.ts'
import { parsePort } from '../lib/shared/port.ts'
import { argvValue } from '../lib/shared/cli-entry.ts'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'

/** fixture/live 事件行（JSON 行；读入口只认对象，字段按需收窄）。 */
type FixtureLine = Record<string, unknown>

/** 错误文案（catch 变量是 unknown；只认 Error.message，其余 String()）。 */
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** 真浏览器最小结构（本仓消费面；真实 Playwright `Browser` 满足）。 */
interface BrowserLike {
  newPage(options: Record<string, unknown>): Promise<PageLike>
  close(): Promise<void>
}

/** 页面元素最小结构（真实 Playwright `Locator` 满足；与 web-ui-nav.NavLocator 同面）。 */
interface LocatorLike {
  first(): LocatorLike
  nth(index: number): LocatorLike
  locator(selector: string): LocatorLike
  or(other: LocatorLike): LocatorLike
  filter(options: { hasText: string | RegExp }): LocatorLike
  isVisible(options?: { timeout?: number }): Promise<boolean>
  count(): Promise<number>
  click(options?: { force?: boolean, timeout?: number }): Promise<void>
  getAttribute(name: string): Promise<string | null>
  boundingBox(): Promise<{ x: number, y: number, width: number, height: number } | null>
  textContent(): Promise<string | null>
}

/** console 消息最小结构（真实 Playwright `ConsoleMessage` 满足）。 */
interface ConsoleMessageLike {
  type(): string
  text(): string
}

/** 内容块数组里的 text 段拼接（非数组 = 空串；只认 `{type:'text', text:string}` 块）。 */
const textBlocksOf = (blocks: unknown): string => {
  if (!Array.isArray(blocks)) return ''
  const parts: string[] = []
  for (const block of blocks) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue
    parts.push(block.text)
  }
  return parts.join('')
}

/** console 消息守卫（页面事件载荷不可信：只判 `type`/`text` 是否可调用）。 */
function isConsoleMessage(value: unknown): value is ConsoleMessageLike {
  if (!isRecord(value)) return false
  return typeof value.type === 'function' && typeof value.text === 'function'
}

/** 页面最小结构（真实 Playwright `Page` 满足；`evaluate` 的返回形状由调用点声明）。 */
interface PageLike {
  on(event: string, handler: (payload: never) => void): void
  goto(url: string, options?: Record<string, unknown>): Promise<unknown>
  reload(options?: Record<string, unknown>): Promise<unknown>
  waitForFunction(pageFunction: unknown, arg?: unknown, options?: Record<string, unknown>): Promise<unknown>
  getByRole(role: string, options?: { name?: string | RegExp }): LocatorLike
  getByText(text: string | RegExp, options?: Record<string, unknown>): LocatorLike
  locator(selector: string): LocatorLike
  waitForTimeout(ms: number): Promise<void>
  evaluate<R>(pageFunction: unknown, arg?: unknown): Promise<R>
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PORT_ARG = argvValue('port', null)
const parsedPort = PORT_ARG === null ? null : parsePort(PORT_ARG)
if (parsedPort !== null && !parsedPort.ok) { console.error(`snapshot-replay.entry: --port ${parsedPort.error}`); process.exit(2) }
const EXPLICIT_PORT = parsedPort === null ? null : parsedPort.port
let PORT = EXPLICIT_PORT === null ? await pickFreePort() : EXPLICIT_PORT
if (PORT === null) { console.error('snapshot-replay.entry: 找不到空闲端口'); process.exit(2) }
let portOwned = false
const pidOf = (child: ChildProcess | null): number | undefined => child?.pid
const claimPortIfOwnedBy = (pid: number | undefined): void => {
  if (portOwned || PORT === null || pid === undefined || !Number.isSafeInteger(pid) || pid <= 1) return
  const listeners = listenersOn(PORT)
  if (listeners === null) {
    lifecycle.markUnconfirmed()
    return
  }
  if (listeners.length === 0) return
  let unknown = false
  for (const listener of listeners) {
    const owned = processTreeContains(pid, Number(listener))
    if (owned === true) {
      portOwned = true
      return
    }
    if (owned === null) unknown = true
  }
  if (unknown) lifecycle.markUnconfirmed()
}
const ONLY = argvValue('scenario') // --scenario <id> 单场景跑（红证定向/迭代用；缺省全场景）
const FACE_ONLY = argvValue('face') // --face <name> 定向单场景集（全名）；缺省 = 发现全部场景集逐场景跑
let snapshotMode
try { snapshotMode = resolveSnapshotMode({ argv: process.argv, env: process.env }) }
catch (error) { console.error(`snapshot-replay.entry: ${errorMessageOf(error)}`); process.exit(2) }
const { updateExpected: UPDATE_EXPECTED, updateWorkspaceExpected: UPDATE_WORKSPACE, refreshSidecars: REFRESH_SIDECARS, why: WHY }: { updateExpected: boolean, updateWorkspaceExpected: boolean, refreshSidecars: boolean, why: string | null } = snapshotMode
const LAYERS = argvValue('layers', 'a,b,c').split(',').map(item => item.trim().toLowerCase()).filter(item => item !== '')
if (LAYERS.length === 0 || LAYERS.some(layer => !['a', 'b', 'c'].includes(layer))) {
  console.error('snapshot-replay.entry: --layers 只接受 a,b,c 的非空子集（CI 用 a,b 砍掉 chromium 渲染层）')
  process.exit(2)
}
const RUN_B = LAYERS.includes('b'), RUN_C = LAYERS.includes('c')
const BOOT_TIMEOUT_MS = 120_000
const TURN_TIMEOUT_MS = 240_000, RENDER_TIMEOUT_MS = 60_000
const REPLAY_ROOT = join(ROOT, 'snapshots', 'replay')
const UNIQUE_TITLE = '快照回放冒烟·渲染面探针'
const SENTINEL = '探针完成'
const SOURCE_HOME = process.env.DSH_HOME ?? join(ROOT, 'runtime', 'harness-home')
let REPLAY_HOME = ''
let SESSIONS = ''
const OFFLINE_PRELOAD = join(ROOT, 'checks', 'lib', 'harness', 'replay-network-offline.cjs')
const PROFILE = 'deep-research'
// 传给子进程的 preload 是**分段字面量**，不在 import 图上：搬家未跟时 `--require` 会让 node 在
// 加载任何用户代码前 MODULE_NOT_FOUND 退出 1，boot 只会以 banner 超时收场（BUG-192）。前置断言
// 把「未跑」显式化（exit 2），并点名常量——不让未来同类以断言红/超时误诊。
if (!existsSync(OFFLINE_PRELOAD)) {
  console.error(`snapshot-replay.entry: 离线预载缺席（OFFLINE_PRELOAD=${OFFLINE_PRELOAD}）——路径搬家未跟；本次未跑（exit 2）`)
  process.exit(2)
}

// manifest 是实际驱动的输入；完整角色集、全部判据与文件引用由 consumer 校验。
// 场景角色集 = snapshot.json 的 roleFace（缺省 = 研究四角色；方法编辑按 W1-3 显式加入）——
// 不能拿盘上全部 preset 做对账面，否则第 5 个 preset 会让 research-face 场景在加载期假红。
// 发现 + 全部场景集声明先校验后跑（坏声明 = 前置缺席 = exit 2，不在半路上才爆）。
// exactOptionalPropertyTypes：缺省值不进对象字面量（`{ only: undefined }` 不等于"未指定"）。
const faceOptions: { only?: string } = {}
if (FACE_ONLY !== undefined) faceOptions.only = FACE_ONLY
const sceneOptions: { only?: string } = {}
if (ONLY !== undefined) sceneOptions.only = ONLY
let SCENES: Array<{ face: string, scene: ReturnType<typeof loadReplayScene> }>
try {
  const faces = discoverReplayFaces(REPLAY_ROOT, faceOptions)
  SCENES = faces.map(face => ({ face, scene: loadReplayScene(join(REPLAY_ROOT, face), presetRoles(ROOT), sceneOptions) }))
}
catch (error) { console.error(`snapshot-replay.entry: ${errorMessageOf(error)}`); process.exit(2) }
if (!process.env.DSH_HOME) {
  console.error('snapshot-replay.entry: 未 source tools/env.sh（DSH_HOME 缺席）——与 L1/L2 同档自拒')
  process.exit(2)
}
requireVendorArtifacts(ROOT)
// profile 版本面：团队层未随 pin 重钉时 dsh 只拒绝服务，banner 只会超时（BUG-066）。
{
  const issues = profileLayerIssues({
    profileDir: join(SOURCE_HOME, 'profiles', PROFILE),
    runtimeVersion: runtimeVersionOf(ROOT) ?? '',
    packDir: join(ROOT, 'packages', 'deep-research-pack'),
  })
  if (issues.length > 0) {
    console.error(`snapshot-replay.entry: ${issues.join('；')}——本次未跑（exit 2）`)
    process.exit(2)
  }
}
// 端口预检（verdict 契约：未跑 = exit 2）：端口已被占用时 boot 会以 EADDRINUSE 死掉，
// 若按断言红（exit 1）上报就是把"未跑"谎报成"跑了但失败"（实测：占用时报 3 FAILURE）。
{
  const [busy] = execSync(`lsof -nP -iTCP:${PORT} -sTCP:LISTEN -t 2>/dev/null || true`, { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  if (busy) {
    console.error(`snapshot-replay.entry: 端口 ${PORT} 已被 pid ${busy} 占用——本次未跑（exit 2）；换端口用 --port，或先释放该端口`)
    process.exit(2)
  }
}

// 运行锁（共享 DSH_HOME / research-workspace；两实例并发会抢会话与真实检索 API）。
const LOCK_DIR = join(ROOT, 'runtime', 'smoke-workspace', 'snapshot-replay.lock')
if (!acquireRunLock({
  lockDir: LOCK_DIR,
  reclaimStale: false,
  processStartMsOf,
  onBusy: (pid, reason) => {
    console.error(`snapshot-replay.entry: ${formatRunLockBusy(pid, reason)}——本次未跑（exit 2）`)
    process.exit(2)
  },
})) process.exit(2)
const failures: string[] = []
let prerequisiteMissing = false
let lockReleaseResult: boolean | null = null
const lifecycle = createReplayLifecycle<ChildProcess>()
let signalHandling = false
let runRoot = ''
const releaseReplayLock = (): boolean => {
  if (lockReleaseResult !== null) return lockReleaseResult
  if (lifecycle.mustRetainLock()) {
    console.error(`snapshot-replay.entry: 子进程组未确认静默；保留运行锁与回放现场 ${runRoot}`)
    lockReleaseResult = false
    return false
  }
  if (runRoot !== '' && failures.length === 0 && !prerequisiteMissing && !lifecycle.interrupted) {
    try {
      rmSync(runRoot, { recursive: true, force: true })
      runRoot = ''
    } catch (error) {
      console.error(`snapshot-replay.entry: 回放目录清理失败：${errorMessageOf(error)}`)
      lockReleaseResult = false
      return false
    }
  }
  if (runRoot !== '') console.error(`snapshot-replay.entry: 回放现场保留：${runRoot}`)
  lockReleaseResult = reportRunLockRelease(LOCK_DIR, message => { console.error(`snapshot-replay.entry: ${message}`) })
  return lockReleaseResult
}
process.on('exit', (code) => {
  process.exitCode = exitCodeAfterLockRelease(code, releaseReplayLock())
});
const handleSignal = (signal: 'SIGINT' | 'SIGTERM', code: number): void => {
  if (signalHandling) process.exit(code)
  signalHandling = true
  lifecycle.markInterrupted()
  console.error(`snapshot-replay.entry: 收到 ${signal}，正在停止回放子进程`)
  void (async () => {
    claimPortIfOwnedBy(lifecycle.active()?.pid)
    const stopped = await lifecycle.stopOwned(child => stopProcessGroup(child))
    if (stopped !== null) console.error(`snapshot-replay.entry: ${stopped}`)
    else if (portOwned && REPLAY_HOME !== '' && PORT !== null) {
      const leaked = await reclaimPort(PORT, { repoRoot: ROOT, homeDir: REPLAY_HOME })
      if (leaked !== null) {
        lifecycle.markUnconfirmed()
        console.error(`snapshot-replay.entry: 端口释放未确认：${leaked}`)
      }
    }
    releaseReplayLock()
    process.exit(code)
  })()
}
process.on('SIGINT', () => { handleSignal('SIGINT', 130) })
process.on('SIGTERM', () => { handleSignal('SIGTERM', 143) })
// 隔离 DSH_HOME：复制 SOURCE_HOME/profiles/<PROFILE>，不把回放会话/workspace.json 写进持久 runtime/harness-home，
// 防止与在飞通道并发时在侧栏生成「未分组 / 未命名」污染项（不用 symlink 以免 realpath 漂出 REPLAY_HOME）。
runRoot = mkdtempSync(join(ROOT, 'runtime', 'smoke-workspace', 'snapshot-replay-run-'))
REPLAY_HOME = join(runRoot, 'home')
SESSIONS = join(REPLAY_HOME, 'sessions')
mkdirSync(join(REPLAY_HOME, 'profiles'), { recursive: true })
cpSync(join(SOURCE_HOME, 'profiles', PROFILE), join(REPLAY_HOME, 'profiles', PROFILE), { recursive: true, verbatimSymlinks: true })

// ── B 层共享：组装请求面提取 + 挥发性 tokenize（双侧同规——录制/回放身份差异不构成红）──
const parseLines = (text: string): FixtureLine[] => text.split('\n').filter(line => line !== '')
  .flatMap((line): FixtureLine[] => {
    try {
      const parsed: unknown = JSON.parse(line)
      return isRecord(parsed) ? [parsed] : []
    } catch { return [] }
  })

/** A 层超时归因：最后事件 = 什么；停在 tool/call 时点名工具（区分「工具未回」与「回放未喂到」）。 */
function stallOf(text: string | null): string {
  if (text === null) return '无本次日志'
  const events = parseLines(text)
  const last = events.at(-1)
  if (last === undefined) return '本次日志为空'
  const type = typeof last.type === 'string' ? last.type : '(无 type)'
  const seq = typeof last.seq === 'number' ? `${last.seq}` : '?'
  const data = isRecord(last.data) ? last.data : null
  const toolName = data !== null && typeof data.name === 'string' ? data.name : '?'
  if (type === 'tool/call') return `stalled at tool/call ${toolName}（最后 seq ${seq}）`
  return `最后事件 ${type}（seq ${seq}）`
}
const diffExcerpt = (a: string, b: string): string => {
  let i = 0
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i += 1
  const lo = Math.max(0, i - 60)
  return `首个差异 @${i}：\n  期望：…${a.slice(lo, i + 80)}\n  实得：…${b.slice(lo, i + 80)}`
};

const step = (ok: boolean, label: string, info = '') => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${info ? `（${info}）` : ''}`)
  if (!ok) failures.push(label)
};
const sleep = (ms: number) => new Promise<void>(done => { setTimeout(done, ms) })
// 重写理由随场景声明落盘（D52）：staged-change-pairing 门禁据此判「expected 变更有没有理由」——
// ui.expected 与 workspace.expected 两种重写共用同一 lastRewrite 槽（同一 diff 同一理由）。
const recordRewrite = (face: string): void => {
  try {
    const sceneJson = join(REPLAY_ROOT, face, 'snapshot.json')
    const manifest: unknown = JSON.parse(readFileSync(sceneJson, 'utf8'))
    if (!isRecord(manifest)) throw new Error(`snapshot.json 不是 JSON 对象：${sceneJson}`)
    writeFileSync(sceneJson, `${JSON.stringify({ ...manifest, lastRewrite: { why: WHY, at: new Date().toISOString() } }, null, 2)}\n`)
  } catch { /* 场景声明缺席：scene loader 已校验主文件，这里不阻塞重写 */ }
}

let haltScenes = false
for (const { face, scene } of SCENES) {
  for (const sc of scene.cases) {
    if (!lifecycle.canStartScene()) {
      haltScenes = true
      if (!lifecycle.interrupted) failures.push(`[${face}/${sc.id}] 清理未确认，停止后续场景`)
      break
    }
    if (ONLY !== undefined && ONLY !== '' && sc.id !== ONLY) continue
    console.log(`\n── 场景 ${face}/${sc.id} ──`)
  const FIXTURE = sc.fixture
  const fixtureLines = parseLines(readFileSync(FIXTURE, 'utf8'))
  // 请求面 pin 还原（形态 = shared/replay-pins）：fixture 里 `{{tools}}`/`{{system}}` 只是存储形状，
  // B 层比的是还原后的全文——比对面同等、不减。声明缺失/侧车陈旧在**开跑前** fail-loud（exit 2 =
  // 未跑，不是断言红）：抱着半份基线跑回放只会得到一次昂贵的假绿/假红。
  let expectedEvents
  try { expectedEvents = restoreEvents(fixtureLines, sc.pins) }
    catch (error) {
      prerequisiteMissing = true
      console.error(`snapshot-replay.entry: [${face}/${sc.id}] ${errorMessageOf(error)}——本场未跑`)
      if (failures.length > 0) console.error(`snapshot-replay.entry: 前序 ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
      process.exit(failures.length > 0 ? 1 : 2)
    }
    const userTexts = fixtureLines.filter(j => j.type === 'user/message')
      .map(j => textBlocksOf(fieldOf(j.data, 'content')))
      .filter(t => !t.startsWith('<system-reminder>'))
  const firstPrompt = userTexts[0]
  const assistantTexts = fixtureLines.filter(j => j.type === 'assistant/message')
      .map(j => textBlocksOf(fieldOf(fieldOf(j.data, 'message'), 'content')))
      .filter(Boolean)
  // 客户端历史就绪的期望值取自录制夹具本身（盘侧真值；回放保留录制 callId——实测锚逐字命中）。
  // 不取自渲染金标准：就绪谓词只决定"何时捕获"，不参与"捕获得对不对"（比对器与断言不变）。
  const replayCallIds = fixtureLines.filter(j => j.type === 'tool/call')
      .map(j => fieldOf(j.data, 'callId')).filter(id => typeof id === 'string' && id !== '')
  if (!firstPrompt || assistantTexts.length === 0) {
      failures.push(`[${face}/${sc.id}] fixture 折算失败（缺用户 prompt 或 assistant 文本）`)
    continue;
    }

    // ── 回放 cwd：所有场景一律跑在**隔离目录**（runtime/smoke-workspace/…，锁内确定性路径，开跑前清空；
    //    <caseDir>/workspace/ 在场则作种子——vendor「scenario-local seed」），避免开发者本地
    //    research-workspace/ 残留的 research-defaults.json 或 method-library.md 污染回放；
    //    仅当 sc.workspaceFinal 非空时在回合后比对完整树 workspace.expected/。
    //    cwd 对 B 层透明：两侧都投影成 `{{cwd}}`（shared/replay-project）。
    const WS = sc.workspaceFinal
  const CWD = prepareIsolatedCwd(isolatedCwd({ repoRoot: runRoot, face, caseId: sc.id }), WS?.seedDir ?? null)

  // ── 回放 patch：禁真 LLM → 插 llm-replay（接线模板 = vendor web-search-endpoint-guidance）──
  const tmp = mkdtempSync(join(runRoot, 'patch-'))
  const patchPath = join(tmp, 'replay.patch.yml')
  writeFileSync(patchPath, [
      '- id: llm-deepseek',
      '  disabled: true',
      // title LLM 也是一条 llm/stream 调用——不禁用会与用户回合交错、按 first-call 序偷吃一个
      // 脚本位（实测：title 拿走第 2 个 settlement，3 次搜索只回放 2 次——vendor 场景用 headless
      // 档无 title LLM 故从未踩过；本档 research 必须显式禁用，title 走 fallback）
      '- id: session-title-llm',
      '  disabled: true',
      '- insert:',
      '    - id: llm-replay',
      "      name: '@deepseek-ai/dsh-llm-replay'",
      '      config:',
      `        file: ${FIXTURE}`,
      '        providers:',
      '          - id: deepseek-official',
      '            name: DeepSeek',
      '            models:',
      '              - id: deepseek-flash',
      '                contextWindow: 1000000',
      '                defaultMaxTokens: 256000',
      "                reasoningEfforts: ['off', 'low', 'high', 'max']",
    ].join('\n'))

  // ── boot（形状照 preset.e2e：vendor 源码 + tsx + research 档 + 回放 patch）──
  const VENDOR = join(ROOT, 'vendor', 'dsh')
  const bin = join(VENDOR, 'apps', 'cli', 'src', 'bin.ts')
  const BOOT_START = Date.now()
  const dshSrc = VENDOR
  // 启停与横幅等待正本 = lib/web-harness.bootWeb（原值：detached 组长、scrubbedEnv(含 PATH)、
  // 超时 BOOT_TIMEOUT_MS、尾部 600 字符）；**内层 rpc 刻意不收敛**——它是闭包形态
  // （`rpc(endpoint, args)` 捕获 base/cookie），与 makeRpc 的 `(base, cookie, endpoint, args)`
  // 不同形，硬收敛即行为改写（round3 卡「输掉的方案」）。
  const bootOptions: {
    explicitPort?: number | null
    pick: () => Promise<number | null>
    boot: (port: number) => ReturnType<typeof bootWeb>
    onRetry: (info: PortRetryInfo) => void
  } = {
      pick: pickFreePort,
      boot: async port => {
        if (!lifecycle.canStartScene()) throw new Error('回放已中断或清理未确认，拒绝启动子进程')
        PORT = port
        portOwned = false
        const spawnedRef: { current: ChildProcess | null } = { current: null }
        try {
          return await bootWeb({
            bin, cwd: dshSrc, profile: PROFILE, patchPath, port,
            env: scrubbedEnv({
              DSH_HOME: REPLAY_HOME,
              // 0.2.2 web-search-credential-modes：有占位凭据才注册 web_search 工具，与实录装配面对齐；
              // REPLAY_NETWORK_OFFLINE=1 在进程内阻断全部出网，回放全程保持零真实凭据、零网络。
              DEEPSEEK_API_KEY: 'sk-replay-offline-placeholder',
              PATH: process.env.PATH,
              REPLAY_NETWORK_OFFLINE: '1',
              NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require ${OFFLINE_PRELOAD}`].filter(Boolean).join(' '),
            }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 600,
            onSpawn: child => { spawnedRef.current = child; lifecycle.attach(child) },
            onFailure: child => { claimPortIfOwnedBy(child.pid) },
          })
        } catch (error) {
          const spawnedChild = spawnedRef.current
          if (spawnedChild !== null) lifecycle.attach(spawnedChild)
          claimPortIfOwnedBy(pidOf(spawnedRef.current))
          const stopped = await lifecycle.stopOwned(child => stopProcessGroup(child))
          if (/EADDRINUSE|address already in use/i.test(errorMessageOf(error))) portOwned = false
          if (stopped === null) {
            throw error
          }
          const detail = errorMessageOf(error).replace(/EADDRINUSE|address already in use/gi, 'port-in-use')
          throw new Error(`启动失败且无法确认子进程组静默：${stopped}（原始错误：${detail}）`)
        }
      },
      onRetry: ({ port, attempt, attempts }) => { console.error(`snapshot-replay.entry: 端口 ${port} 被抢占，重选（${attempt}/${attempts}）`) },
    }
  // exactOptionalPropertyTypes：缺省值不进对象字面量（`explicitPort: null` 是"自动选"语义）。
  if (EXPLICIT_PORT !== null) bootOptions.explicitPort = EXPLICIT_PORT
  let replayLogText: string | null = null
  let child: ChildProcess | null = null
  try {
    const boot = await bootOnFreePort(bootOptions)
    PORT = boot.port
    portOwned = true
    const booted = boot.value
    child = booted.child
    lifecycle.attach(child)
    const { token } = booted
    const base = `http://127.0.0.1:${PORT}`
    const cookie = await authenticate(base, token)
    let rpcId = 0
    const rpc = async (endpoint: string, args: unknown) => {
      const body = await postClientRequest({ base, cookie, rpcId: ++rpcId, idPrefix: 'snap', endpoint, args })
      const result = fieldOf(body, 'result')
      if (fieldOf(result, 'ok') !== true) {
        const message = textOfString(fieldOf(fieldOf(result, 'error'), 'message')) ?? JSON.stringify(body).slice(0, 200)
        throw new Error(`${endpoint} 失败: ${message}`)
      }
      return fieldOf(result, 'value')
    };

      // 建研究会话（workspaceId 形态——手册注入与侧栏可见同正式 run；agentPreset = 场景角色）
      const ws = await rpc('workspace/create', { request: { path: CWD } })
    const workspaceId = fieldOf(fieldOf(ws, 'workspace'), 'workspaceId') ?? fieldOf(ws, 'workspaceId')
    const created = await rpc('session/create', { request: { workspaceId, agentPreset: sc.id } })
    const sessionId = fieldOf(created, 'id') ?? fieldOf(created, 'sessionId')
    if (typeof sessionId !== 'string' || sessionId === '') throw new Error('session/create 未返回 session id（回放无法定位本次会话日志）')

    // 送录制的同一条 prompt（回放按 first-call 序绑定脚本）
    await rpc('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: firstPrompt }] } })

    // ── A 层：轮询**本场景本次创建的会话 id** 的日志（mtime ≥ BOOT_START——旧回放会话不算数）──
    // 不扫同组其他会话目录：四角色共用同一 session 组，跨目录扫描会把上一场景的日志当成本场景的
    // （实测假红：某场景比到了前一场景的 persona 与 skill catalog）。
    const group = projectKey(CWD)
    const ownLog = join(SESSIONS, group, sessionId, 'session.v4.jsonl.zstd')
    const readLog = (log: string): string | null => {
        try { return execSync(`zstd -dc "${log}" 2>/dev/null`, { maxBuffer: 64 * 1024 * 1024 }).toString('utf8') }
        catch { return null }
      };
      let finalOk = false
    let lastLogText: string | null = null
    const deadline = Date.now() + TURN_TIMEOUT_MS
    while (Date.now() < deadline) {
        await sleep(4000)
      const fresh = existsSync(ownLog) && statSync(ownLog).mtimeMs >= BOOT_START
      if (fresh) {
          const text = readLog(ownLog)
        lastLogText = text
        // 回合落定判据正本 = lib/replay-request（BUG-030 正修）：哨兵**只认 assistant 文本**
        // ——哨兵字样写在录制 prompt 里，旧的全日志 includes 会在 user/message 一落盘就放行，
        // 后续层于是在回合在飞时执行（实测 = C5 金标准缺末行，4 红 / 6 跑）。另要求 turn/end
        // 显式 completed：把"推断回合走完"换成"等显式状态"，非 completed 即判未走通（fail-loud）。
        if (text !== null && sentinelInAssistantText(text, SENTINEL)) {
            if (turnCompleted(text)) { finalOk = true; replayLogText = text; break }
          }
        }
        if (child.exitCode !== null || child.signalCode !== null) { failures.push(`[${face}/${sc.id}] web 进程在回合结束前退出`); break }
      }
      step(finalOk, `[${face}/${sc.id}] A 回放通路（零真模型调用完整回放；收尾文本逐字命中；只认本次新写日志）`,
        finalOk ? '' : `回放回合未在 ${TURN_TIMEOUT_MS / 1000}s 内以 completed 走完并让收尾文本（"${SENTINEL}"）落进 assistant 消息——canned 回放未走通；${stallOf(lastLogText)}`)

    // ── A·spine 层：回环脊柱（vendor「录制会话既是输入也是输出」的结构半边）。live 日志在此投影**一次**
    //    （shared/replay-project：剥包络 / 身份令牌 / 位置根 / time-context 结构），A·spine 与 B 层共用。
    //    脊柱 = 事件类型序 + tool/call name+callId + turn/end reason；掉了 tool/call、step/end 缺席、
    //    turn/end 变 reason、多一次注入都红。A 层哨兵只证"走完"，这里证"走得和录制一样"。
    const liveRoots = positionRoots({ cwd: CWD, dshHome: REPLAY_HOME, repoRoot: ROOT, guiPort: PORT })
    const liveLines = finalOk ? parseLines(projectLog(replayLogText ?? '', liveRoots).log) : []
    if (finalOk) {
        const spine = compareLoopSpine(expectedEvents, liveLines)
      step(spine.ok, `[${face}/${sc.id}] A·spine 回环脊柱逐位一致（类型序 + tool/call name+callId + turn/end reason）`, spine.detail)
      // 脚本位全消费（DSH `assertConsumed` 等价物，随 --layers A 也必须跑）：录制多少次模型结算，live 就必须消费多少次。
      const settlements = compareReplaySettlements(expectedEvents, liveLines)
      step(settlements.ok, `[${face}/${sc.id}] A·settlements 脚本位全消费`, settlements.detail)
    }

      // ── A·world 层：终态世界树（仅声明 workspaceFinal 的 case）。vendor 规则：模型散文与工具结果文本**不**证明
      //    外部效果；比对 cwd 的完整树（文件集 + 相对路径 + 字节数）vs <caseDir>/workspace.expected/。
      //    期望树是独立 oracle：--update-expected 不碰它；只有显式 --update-workspace-expected --why 才重写。
      if (WS !== null && finalOk) {
        if (UPDATE_WORKSPACE) {
          const written = writeExpectedTree(CWD, WS.expectedDir)
        recordRewrite(face)
        step(true, `[${face}/${sc.id}] A·world workspace.expected 已重写（--update-workspace-expected --why ${WHY}）`,
            written.empty ? '.empty（回放未写任何文件）——内容需人审后提交' : `${written.files} 文件——内容需人审后提交`)
      } else {
          let expectedTree = null
        try { expectedTree = readExpectedTree(WS.expectedDir) }
          catch (error) { step(false, `[${face}/${sc.id}] A·world 期望树不可读`, `${errorMessageOf(error)}——首份 oracle：--update-workspace-expected --why <载体> 后人审`) }
          if (expectedTree !== null) {
            const world = compareWorkspaceTrees(expectedTree, snapshotTree(CWD))
          step(world.ok, `[${face}/${sc.id}] A·world 终态世界树逐项一致（文件集 + 相对路径 + 字节数 vs workspace.expected）`,
              world.detail)
        }
        }
      }

      // ── B 层：组装请求 diff（persona + 全序列 request/header + 四处 user/message 注入）──
      //    两侧都是**投影态**再逐字比（shared/replay-project）：fixture 由录制器写成归一化不动点，live 日志在此
      //    用**同一函数**投影（剥包络 / 身份令牌 / 位置根 → 带类型令牌 / time-context 结构化）。位置根表 =
      //    本次回放的真实 cwd / DSH_HOME / 仓根 / 端口（录制/回放异机也归到同一令牌）。句式正则已退役。
      if (RUN_B && finalOk) {
        for (const verdict of compareReplayRequests(expectedEvents, liveLines)) {
          step(verdict.ok, `[${face}/${sc.id}] B·${verdict.id}`, verdict.ok ? verdict.detail.replace(`${verdict.id}: `, '') : verdict.detail)
      }
        // 覆盖面自守（BUG-018 的失败类 = 声明的覆盖 > 实际的覆盖）：两个方向都要响——
        // ① 基线（人审过的录制）不得携带未被比对面覆盖的注入种类：重录把新面静默吸进基线 = 盲区复长；
        // ② 回放里出现基线没有的种类 = 新的模型可见注入面，须先入比对面再重录基线。
        const uncovered = unjudgedInjectionKinds(expectedEvents)
      step(uncovered.length === 0, `[${face}/${sc.id}] B·coverage 基线注入种类均在比对面内`,
          uncovered.length === 0 ? '' : `基线携带未登记注入种类：${uncovered.join(', ')}——先加入 replay-request 的 JUDGED_KINDS 与对应判据，再重录`)
      const drifted = unexpectedInjectionKinds(expectedEvents, liveLines)
      step(drifted.length === 0, `[${face}/${sc.id}] B·coverage 回放无基线外注入种类`,
          drifted.length === 0 ? '' : `回放新增基线未记录的注入种类：${drifted.join(', ')}——重录基线并把该面加入比对面`)
    }

      // ── refresh（`--refresh-sidecars --why`，vendor refresh 的本仓落地）：keyless 重放已提交脚本后，
      //    从 **live 组装出的请求**回写 persona / 工具表侧车。fixture 正文（assistant 文本、tool/call 脚本）与录制身份
      //    **不动**——persona/工具 schema 改动不需要花 Key 重录：回放本来就观察不到模型行为，重录只会让哨兵/脊柱/C
      //    随机漂移。守卫：回写后 restore→pin 必须逐字节等于 fixture（header 的 reason/config 形状变了 = fixture
      //    不再是当前请求的脚本 → fail-loud，那只能重录）。B 层此刻的红是预期信号，不是失败。
      if (REFRESH_SIDECARS && finalOk) {
        try {
          const refreshed = pinEvents(liveLines)
        const rePinned = pinLog(serializeEvents(restoreEvents(fixtureLines, refreshed.pins))).log
        if (rePinned !== readFileSync(FIXTURE, 'utf8')) {
            throw new Error('live 请求头的 reason/config 形状与 fixture 不同——fixture 不再是当前请求的回放脚本，refresh 不能改 fixture；改为重录（tools/record/record-role-fixture.ts）')
        }
          const caseDir = dirname(FIXTURE)
        writeFileSync(join(caseDir, PIN_FILES.system), serializeSystemPin(refreshed.pins.system))
        writeFileSync(join(caseDir, PIN_FILES.tools), serializeToolsPin(refreshed.pins.tools))
        recordRewrite(face)
        step(true, `[${face}/${sc.id}] refresh 侧车已回写（--refresh-sidecars --why ${WHY}）`,
            `${PIN_FILES.system} + ${PIN_FILES.tools}——diff 须人审（persona 逐行 / 工具表逐字段）后提交`)
      } catch (error) {
          step(false, `[${face}/${sc.id}] refresh 侧车回写被拒`, errorMessageOf(error))
      }
      }

      // ── C 层：渲染金标准（仅声明了 renderExpected 的场景；Playwright 文本捕获：研究语义卡 + 研究状态页签活动行）──
      if (RUN_C && sc.renderExpected !== null && finalOk) {
        await rpc('session/rename', { request: { sessionId, title: UNIQUE_TITLE } })
      const chromium = await loadChromium(ROOT)
      const browser = await launchChromium<BrowserLike>(chromium)
      try {
          const page = await browser.newPage({ locale: SMOKE_LOCALE })
        const pageErrors: string[] = []
        const tripwire = attachConsoleTripwire(page, { ignoreHttpFailure: isBenignBrowserHttpNoise })
        page.on('pageerror', (err: unknown) => { pageErrors.push(String(err)) });
          await page.goto(`${base}/?token=${token}`, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => document.body.innerText.includes('New Session'), null, { timeout: RENDER_TIMEOUT_MS }).catch(() => {})
        const cont = page.getByRole('button', { name: /continue/i }).first()
        if (await cont.isVisible().catch(() => false)) {
          await cont.click({ timeout: 6000 }).catch(() => {})
          await page.waitForFunction(
            () => !Array.from(document.querySelectorAll('button')).some(b => /continue/i.test(b.textContent) && b.getClientRects().length > 0),
            null,
            { timeout: 5_000 },
          ).catch(() => {})
        }
        // reload 回干净列表态（改名后侧栏重排，直接找行会点到 stale 元素——client-load.entry 同款教训）。
        // ⚠ reload 会带回首访模态（全屏 _mask_ 盖住一切控件，不关则行点击全打在遮罩上静默失效）——
        //   关模态必须在 reload **之后**（首跑没 reload 才侥幸过）。
        const reloadWarnStart = tripwire.warnings.length
        await page.reload({ waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => document.body.innerText.includes('New Session'), null, { timeout: RENDER_TIMEOUT_MS }).catch(() => {})
        tripwire.acknowledgeReloadConnectionLoss(reloadWarnStart)
        await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 }).catch(() => {})
        const cont2 = page.getByRole('button', { name: /continue/i }).first()
        if (await cont2.isVisible({ timeout: 10_000 }).catch(() => false)) await cont2.click({ timeout: 6000 }).catch(() => {})
        // 首访预览说明遮罩（`_mask_`）会拦截侧栏点击；统一用 web-ui-nav 的关闭正本（中英 Continue/继续/Got it）。
        await dismissPreviewNotice(page).catch(() => {})
        await page.waitForFunction(() => document.querySelector('[class*="_mask_"]') === null, null, { timeout: 5_000 }).catch(() => {})
        // 工作区选择态兜底（实测竞态：reload 后 app 可能停在 "Choose a workspace to start"，
        // 此时侧栏会话行尚未存在，C0 必然误红）。等的是显式状态消失，不是固定 sleep。
        const chooserVisible = () => page.evaluate<boolean>(() => document.body.innerText.includes('Choose a workspace to start'))
        const chooserCleared = async () => {
            if (!(await chooserVisible().catch(() => false))) return true
          // 工作区行按**本次 cwd 的 basename**找（隔离 cwd 的 case 不叫 research-workspace；硬编码会在 C0a 误红）。
          const wsRow = page.getByText(basename(CWD), { exact: true }).first()
          if (await wsRow.isVisible({ timeout: 10_000 }).catch(() => false)) await wsRow.click({ timeout: 8000 }).catch(() => {})
          else {
              const choose = page.getByRole('button', { name: /choose workspace/i }).first()
            if (await choose.isVisible().catch(() => false)) await choose.click({ timeout: 8000 }).catch(() => {})
          }
            return page.waitForFunction(() => !document.body.innerText.includes('Choose a workspace to start'), null, { timeout: 30_000 })
              .then(() => true).catch(() => false)
        };
          const workspaceOpen = await chooserCleared()
        step(workspaceOpen, `[${face}/${sc.id}] C0a 回放工作区已打开（非工作区选择态）`,
            workspaceOpen ? '' : '工作区选择态未消失——侧栏会话行不会出现')
        // 侧栏找本次会话（唯一标题；只认左栏可见行——client-load.entry 同款配方）。点击后验证
        // 对话区真渲染（录制 prompt 文本在场），未开成则试下一个同命行（重排竞态兜底）。
        // W3-5/C 层修复：按 data-row-key 精定位（openSessionById 唯一正本），不再点侧栏 title span。
        // title 重排/同名探针会话会让「点第一个同命行」打开空白新会话（2026-11-13 实测 C0 假红）。
        const chatOpened = async () => page.evaluate<boolean>(() => document.body.innerText.includes('观察面录制探针'))
        const nav = await openSessionById(page, sessionId, UNIQUE_TITLE)
        let opened = false
        if (nav.found) {
          await page.waitForFunction(
            () => document.body.innerText.includes('观察面录制探针')
              || Array.from(document.querySelectorAll('button')).some(b => /^Chat$/.test(b.textContent.trim())),
            null,
            { timeout: 10_000 },
          ).catch(() => {})
          // Completed 会话可能默认落 Trajectory 页签（Chat 内容不进 DOM）——显式切 Chat
          const chatTab = page.getByRole('button', { name: /^Chat$/ }).first()
          if (await chatTab.isVisible().catch(() => false)) {
            await chatTab.click({ timeout: 5_000 }).catch(() => {})
            await page.waitForFunction(() => document.body.innerText.includes('观察面录制探针'), null, { timeout: 10_000 }).catch(() => {})
          }
          opened = await chatOpened().catch(() => false)
        }
          const openDiag = opened ? '' : await page.evaluate<string>((navInfo: string) => {
            const buttons = Array.from(document.querySelectorAll('button'))
              .filter(b => b.offsetParent !== null)
              .map(b => (b.textContent || '').trim()).filter(t => t !== '' && t.length < 24).slice(0, 24)
          return `openSessionById=${navInfo}；可见按钮：${buttons.join(' | ')}；正文：${document.body.innerText.replace(/\n+/g, ' ⏎ ').slice(0, 500)}`
        }, JSON.stringify(nav))
        step(opened, `[${face}/${sc.id}] C0 回放会话在侧栏可开且对话区真渲染（data-row-key 定位 + Chat 页签 + 录制 prompt 在场）`, openDiag)
        if (opened) {
          // 等 chat 历史真渲染（工具调用锚点在场——ToolCall 的 DOM 锚 data-chat-call-id）
            await page.waitForFunction(
              () => document.querySelectorAll('[data-chat-call-id]').length >= 3,
              null,
              { timeout: 30_000 },
            ).catch(() => {})
          // 虚拟化窗口兜底：chat 长列表虚拟化时窗口外节点不在 DOM（实测：3 次搜索只挂载 2 张卡）。
          // 扫掠 = 所有可滚动容器滚到顶 → 提取 → 滚到底 → 提取，按首见序合并去重。
          const scrollTo = async (where: string) => page.evaluate<void>((w: string) => {
              for (const el of document.querySelectorAll('*')) {
                if (el.scrollHeight > el.clientHeight + 40 && el.clientHeight > 0) el.scrollTop = w === 'top' ? 0 : el.scrollHeight
            }
            }, where)
          const collectCards = () => page.evaluate<string[]>(() => {
              const cards = []
            for (const div of document.querySelectorAll('div')) {
                const spans = Array.from(div.children).filter(el => el.tagName === 'SPAN')
              if (spans.length !== 2) continue
              const b = (spans[1]?.textContent ?? '').trim()
              if (b.startsWith('检索：')) cards.push(b)
            }
              return cards
          });
            // C0 客户端历史就绪：录制夹具的 tool/call 全数挂上 chat 后才捕获（BUG-027 正修）。
            // 失败场实录：捕获时 4 个录制调用只挂上 1 个（会话历史仍在流式加载），卡片与「研究
            // 状态」活动行同缺末条 → C5 假红；固定 sleep 与"行稳定窗"都会在"部分数据已稳定"时
            // 放行，故用盘侧真值（夹具 callId）作显式就绪谓词。期望值 0 个调用的场景视为就绪。
            let mountedCalls: Array<string | null> = []
          let callsReady = captureReadyOf(replayCallIds, mountedCalls)
          const callsDeadline = Date.now() + 30000
          while (!callsReady && Date.now() < callsDeadline) {
              mountedCalls = await page.evaluate<Array<string | null>>(() =>
                Array.from(document.querySelectorAll('[data-chat-call-id]')).map(el => el.getAttribute('data-chat-call-id')))
            callsReady = captureReadyOf(replayCallIds, mountedCalls)
            if (!callsReady) await sleep(300)
          }
            step(callsReady, `[${face}/${sc.id}] C0b 客户端历史就绪（夹具 tool/call 全挂后才捕获）`,
              replayCallIds.length === 0 ? '夹具零 tool/call——就绪无对象' : `挂载 ${mountedCalls.filter(id => typeof id === 'string' && replayCallIds.includes(id)).length}/${replayCallIds.length}`)
          const waitScrollFrames = async () => page.evaluate<void>(() => new Promise<void>((done) => {
            requestAnimationFrame(() => { requestAnimationFrame(() => { done() }) })
          }))
          const collectStableCards = async (): Promise<string[]> => {
            const settleDeadline = Date.now() + 2_000
            let prevSig = ''
            let latest: string[] = []
            while (Date.now() < settleDeadline) {
              await waitScrollFrames()
              latest = await collectCards()
              const sig = latest.join('\n')
              if (sig !== '' && sig === prevSig) break
              prevSig = sig
              await sleep(100)
            }
            return latest
          }
          await scrollTo('top')
          const seen = new Set(await collectStableCards())
          await scrollTo('bottom')
          for (const c of await collectStableCards()) seen.add(c)
          const cardList = [...seen]
          // console 错误捕获（诊断面：卡片不渲染时先看有没有 apply/渲染抛错）
          const consoleErrors: string[] = []
          page.on('console', (msg: unknown) => {
            if (!isConsoleMessage(msg) || msg.type() !== 'error') return
            consoleErrors.push(msg.text())
          })
          // 调用锚倾印（诊断：卡片缺时看 chat 到底挂载了哪些工具调用节点）
          const anchors = await page.evaluate<string[]>(() =>
              Array.from(document.querySelectorAll('[data-chat-call-id]'))
                .map(el => `${(el.getAttribute('data-chat-call-id') ?? '').slice(0, 14)}:${(el.textContent || '').trim().slice(0, 40)}`))
          step(cardList.length > 0, `[${face}/${sc.id}] C1 对话流研究语义卡提取非空（防空语料——空提取 = 假绿）`,
              `${cardList.length} 卡；chat 调用锚 ${anchors.length} 个${anchors.length > 0 ? `：${anchors.slice(0, 4).join(' / ')}` : ''}`)
          step(pageErrors.length === 0 && tripwire.warnings.length === 0, `[${face}/${sc.id}] 页面无未捕获 pageerror 与四重 console.warn 绊线`, [...pageErrors, ...tripwire.warnings].slice(0, 2).join(' | ').slice(0, 200))
          step(tripwire.httpFailures.length === 0, `[${face}/${sc.id}] 零非预期 HTTP 4xx/5xx`, tripwire.httpFailures.slice(0, 3).map(f => `${String(f.status)} ${f.url}${f.error === undefined ? '' : ` (${f.error})`}`).join(' | ').slice(0, 200))
          // 「研究状态」页签：展开右栏 + 点 guide 胶囊（client-load.entry 同款配方）
          const expand = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i })
          if (await expand.count() > 0) {
            await expand.first().click({ timeout: 8000 }).catch(() => {})
            await page.waitForFunction(
              () => document.querySelector('[data-testid="guide-open-status"], [role="tab"], [data-research-face]') !== null,
              null,
              { timeout: 8_000 },
            ).catch(() => {})
          }
          const capsule = page.locator('[data-testid="guide-open-status"]').or(page.getByRole('button', { name: /研究状态|Research Status|Status|查看当前研究进度/i })).first()
          const capOk = await capsule.isVisible({ timeout: 12000 }).catch(() => false)
          const capDiag = capOk ? '' : await page.evaluate<string>(() => {
              const buttons = Array.from(document.querySelectorAll('button'))
                .filter(b => b.offsetParent !== null)
                .map(b => (b.textContent || '').trim()).filter(t => t !== '' && t.length < 24).slice(0, 24)
            // 区分「交互配方过时」与「页签注册缺失」：给出 role=tab 的 id/label 与 guide 容器在场性。
            const tabs = Array.from(document.querySelectorAll('[role="tab"]'))
                .map(el => ({ id: el.id, label: (el.textContent || '').trim() })).slice(0, 12)
            const guide = document.querySelector('[data-guide-page]') !== null
            return `可见按钮：${buttons.join(' | ')}；role=tab=${JSON.stringify(tabs)}；guide 容器=${guide ? '在场' : '缺席'}；正文：${document.body.innerText.replace(/\n+/g, ' ⏎ ').slice(0, 300)}`
          });
            const collectPaneRows = () => page.evaluate<string[]>(() => {
            // UX v2 活动行改用矢量 SVG 图标（textContent 为空）+ data-activity-row / data-activity-icon 锚点；
            // 读 data-activity-icon 保留语义图标（🔍/👥/💬/📦）并与文本 span 拼接，对齐渲染金标准。
              const rows = []
            for (const row of document.querySelectorAll('[data-activity-row]')) {
                const icon = (row.getAttribute('data-activity-icon') ?? '').trim()
              const spans = Array.from(row.children).filter(el => el.tagName === 'SPAN')
              const text = (spans[spans.length - 1]?.textContent ?? '').trim()
              if (text !== '') rows.push(icon !== '' ? `${icon} ${text}` : text)
            }
              return rows
          });
            let paneRows: string[] = []
          if (capOk) {
              await capsule.click({ timeout: 5000 }).catch(() => {})
            // V5.5 活动流默认折叠于 ResearchStatusTab（[data-research-face]）内的 DisclosureRow：限定右栏作用域展开后再采样 [data-activity-row]。
            const activityToggle = page.locator('[data-research-face] [data-disclosure-row][aria-expanded="false"]').first()
            if (await activityToggle.isVisible({ timeout: 8000 }).catch(() => false)) {
                await activityToggle.click({ timeout: 5000 }).catch(() => {})
            }
              // 活动流异步到齐（会话 follow/history）：固定 sleep 在负载下会漏抓末行 → 金标准假红
              // （实测同一输入两次运行一次 2 行一次 1 行）。等待显式稳定态：连续两次采样一致且非空；
              // 20s 死线后按当时实得捕获，C5 仍以逐字比对判红（等待不放宽断言）。
              const panelDeadline = Date.now() + 20000
            let previous = null
            let stableSamples = 0
            while (Date.now() < panelDeadline) {
                paneRows = await collectPaneRows()
              const signature = paneRows.join('\n')
              if (signature !== '' && signature === previous) {
                  stableSamples += 1
                if (stableSamples >= 2) break
              } else {
                  stableSamples = 0
              }
                previous = signature
              await sleep(400)
            }
            }
            step(capOk, `[${face}/${sc.id}] C2 「研究状态」页签在场（右栏展开 + guide 胶囊可点）`, capDiag)
          step(paneRows.length > 0, `[${face}/${sc.id}] C3 页签活动行提取非空（防空语料）`, `${paneRows.length} 行`)
          step(consoleErrors.filter(t => t.includes('research-status') || t.includes('deep-research')).length === 0,
              `[${face}/${sc.id}] C4 本包 client 无 console 报错`, consoleErrors.slice(0, 2).join(' | ').slice(0, 200))
          const EXPECTED = sc.renderExpected
          const projection = [
              `# ui.expected —— 渲染金标准（scenario: ${scene.scenario}）`,
              '',
              '> 生成物：`node checks/smoke/snapshot-replay.entry.ts --update-expected` 从真实回放渲染捕获；',
              '> locale: zh-CN（浏览器上下文显式钉住；文案随 locale，本金标准不是 en-US 转录）；',
              '> 比较 = 逐字。窄带：只钉录制流驱动的确定性面（卡片标题行 + 人性化活动行）；',
              '> 不钉工具结果体/时间戳/bundle 渐进面（后者依赖工作区态，非录制流）。',
              '',
              '## 对话流 · 研究语义卡（web_search 卡标题，状态符不钉）',
              '',
              ...cardList,
              '',
              '## 研究状态页签 · 人性化活动行（icon + 文本）',
              '',
              ...paneRows,
              '',
            ].join('\n')
          if (UPDATE_EXPECTED) {
              writeFileSync(EXPECTED, projection)
            recordRewrite(face)
            step(true, `[${face}/${sc.id}] C5 金标准已重写（--update-expected --why ${WHY}）`, `卡片 ${cardList.length} · 活动行 ${paneRows.length}——内容需人审后提交`)
          } else if (existsSync(EXPECTED)) {
              const expected = readFileSync(EXPECTED, 'utf8')
            const ok = expected === projection
            step(ok, `[${face}/${sc.id}] C5 渲染金标准逐字一致（卡片 + 活动行）`, ok ? `${cardList.length} 卡 · ${paneRows.length} 行` : diffExcerpt(expected, projection))
          } else {
              step(false, `[${face}/${sc.id}] C5 渲染金标准缺席`, `先跑 --update-expected 生成（${EXPECTED}）`)
          }
          }
        } finally {
          try { await browser.close() } catch (error) { failures.push(`[${face}/${sc.id}] 浏览器关闭失败：${errorMessageOf(error)}`) }
      }
      }
    } catch (error) {
      if (isBrowserPrerequisiteError(error)) {
        prerequisiteMissing = true
        console.error(`snapshot-replay.entry: [${face}/${sc.id}] NOT-RUN — ${errorMessageOf(error)}`)
      } else {
        failures.push(`[${face}/${sc.id}] ${errorMessageOf(error)}`)
      }
  } finally {
    if (child !== null) lifecycle.attach(child)
    if (!portOwned) claimPortIfOwnedBy(child?.pid ?? lifecycle.active()?.pid)
    const stopProblem = await lifecycle.stopOwned(item => stopProcessGroup(item))
    if (stopProblem !== null) {
      failures.push(`[${face}/${sc.id}] ${stopProblem}`)
      haltScenes = true
    } else if (portOwned) {
      const leaked = await reclaimPort(PORT, { repoRoot: ROOT, homeDir: REPLAY_HOME })
      if (leaked !== null) {
        lifecycle.markUnconfirmed()
        failures.push(`[${face}/${sc.id}] 端口释放未确认：${leaked}`)
        haltScenes = true
      } else {
        portOwned = false
      }
    }
    if (lifecycle.interrupted || lifecycle.unconfirmed) haltScenes = true
  }
    if (haltScenes) break
  }
  if (haltScenes) break
}

const ranCount = SCENES.reduce((n, { scene }) => n + scene.cases.length, 0)
if (lifecycle.interrupted) {
  console.error('snapshot-replay.entry: 回放被中断')
  const released = releaseReplayLock()
  process.exit(exitCodeAfterLockRelease(1, released))
}
const initialExitCode = failures.length > 0 ? 1 : prerequisiteMissing ? 2 : 0
const released = releaseReplayLock()
const exitCode = exitCodeAfterLockRelease(initialExitCode, released)
if (!released) failures.push('运行锁未能释放')
console.log(failures.length === 0
  ? prerequisiteMissing
    ? `\nsnapshot-replay.entry: NOT-RUN（缺少 Playwright/Chromium，未完成真浏览器 C 层——未跑 ≠ 通过）`
    : `\nsnapshot-replay.entry: ALL PASS（${ranCount} 场景 A 回放通路 + B 组装请求 diff + 声明的渲染金标准${UPDATE_EXPECTED ? '——金标准已重写待人审' : ''}）`
  : `\nsnapshot-replay.entry: ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
process.exit(exitCode)
