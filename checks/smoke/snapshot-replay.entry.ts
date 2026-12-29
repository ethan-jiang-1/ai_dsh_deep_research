#!/usr/bin/env node
// checks/smoke/snapshot-replay.entry.ts — keyless 场景回放冒烟（发现式：`snapshots/replay/*/snapshot.json`）。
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
type FixtureLine = Record<string, unknown>
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
interface BrowserLike {
  newPage(options: Record<string, unknown>): Promise<PageLike>
  close(): Promise<void>
}
interface LocatorLike {
  first(): LocatorLike
  nth(index: number): LocatorLike
  or(other: LocatorLike): LocatorLike
  filter(options: { hasText: string | RegExp }): LocatorLike
  isVisible(options?: { timeout?: number }): Promise<boolean>
  count(): Promise<number>
  click(options?: { force?: boolean, timeout?: number }): Promise<void>
  getAttribute(name: string): Promise<string | null>
  boundingBox(): Promise<{ x: number, y: number, width: number, height: number } | null>
  textContent(): Promise<string | null>
}
interface ConsoleMessageLike {
  type(): string
  text(): string
}
const textBlocksOf = (blocks: unknown): string => {
  if (!Array.isArray(blocks)) return ''
  const parts: string[] = []
  for (const block of blocks) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue
    parts.push(block.text)
  }
  return parts.join('')
}
function isConsoleMessage(value: unknown): value is ConsoleMessageLike {
  if (!isRecord(value)) return false
  return typeof value.type === 'function' && typeof value.text === 'function'
}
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
// 加载任何用户代码前 MODULE_NOT_FOUND 退出 1，boot 只会以 banner 超时收场（BUG-192）。前置断言
if (!existsSync(OFFLINE_PRELOAD)) {
  console.error(`snapshot-replay.entry: 离线预载缺席（OFFLINE_PRELOAD=${OFFLINE_PRELOAD}）——路径搬家未跟；本次未跑（exit 2）`)
  process.exit(2)
}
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
{
  const [busy] = execSync(`lsof -nP -iTCP:${PORT} -sTCP:LISTEN -t 2>/dev/null || true`, { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  if (busy) {
    console.error(`snapshot-replay.entry: 端口 ${PORT} 已被 pid ${busy} 占用——本次未跑（exit 2）；换端口用 --port，或先释放该端口`)
    process.exit(2)
  }
}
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
runRoot = mkdtempSync(join(ROOT, 'runtime', 'smoke-workspace', 'snapshot-replay-run-'))
REPLAY_HOME = join(runRoot, 'home')
SESSIONS = join(REPLAY_HOME, 'sessions')
mkdirSync(join(REPLAY_HOME, 'profiles'), { recursive: true })
cpSync(join(SOURCE_HOME, 'profiles', PROFILE), join(REPLAY_HOME, 'profiles', PROFILE), { recursive: true, verbatimSymlinks: true })
const parseLines = (text: string): FixtureLine[] => text.split('\n').filter(line => line !== '')
  .flatMap((line): FixtureLine[] => {
    try {
      const parsed: unknown = JSON.parse(line)
      return isRecord(parsed) ? [parsed] : []
    } catch { return [] }
  })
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
  const replayCallIds = fixtureLines.filter(j => j.type === 'tool/call')
      .map(j => fieldOf(j.data, 'callId')).filter(id => typeof id === 'string' && id !== '')
  if (!firstPrompt || assistantTexts.length === 0) {
      failures.push(`[${face}/${sc.id}] fixture 折算失败（缺用户 prompt 或 assistant 文本）`)
    continue;
    }
    const WS = sc.workspaceFinal
  const CWD = prepareIsolatedCwd(isolatedCwd({ repoRoot: runRoot, face, caseId: sc.id }), WS?.seedDir ?? null)
  const tmp = mkdtempSync(join(runRoot, 'patch-'))
  const patchPath = join(tmp, 'replay.patch.yml')
  writeFileSync(patchPath, [
      '- id: llm-deepseek',
      '  disabled: true',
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
  const VENDOR = join(ROOT, 'vendor', 'dsh')
  const bin = join(VENDOR, 'apps', 'cli', 'src', 'bin.ts')
  const BOOT_START = Date.now()
  const dshSrc = VENDOR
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
      const ws = await rpc('workspace/create', { request: { path: CWD } })
    const workspaceId = fieldOf(fieldOf(ws, 'workspace'), 'workspaceId') ?? fieldOf(ws, 'workspaceId')
    const created = await rpc('session/create', { request: { workspaceId, agentPreset: sc.id } })
    const sessionId = fieldOf(created, 'id') ?? fieldOf(created, 'sessionId')
    if (typeof sessionId !== 'string' || sessionId === '') throw new Error('session/create 未返回 session id（回放无法定位本次会话日志）')
    await rpc('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: firstPrompt }] } })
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
        if (text !== null && sentinelInAssistantText(text, SENTINEL)) {
            if (turnCompleted(text)) { finalOk = true; replayLogText = text; break }
          }
        }
        if (child.exitCode !== null || child.signalCode !== null) { failures.push(`[${face}/${sc.id}] web 进程在回合结束前退出`); break }
      }
      step(finalOk, `[${face}/${sc.id}] A 回放通路（零真模型调用完整回放；收尾文本逐字命中；只认本次新写日志）`,
        finalOk ? '' : `回放回合未在 ${TURN_TIMEOUT_MS / 1000}s 内以 completed 走完并让收尾文本（"${SENTINEL}"）落进 assistant 消息——canned 回放未走通；${stallOf(lastLogText)}`)
    const liveRoots = positionRoots({ cwd: CWD, dshHome: REPLAY_HOME, repoRoot: ROOT, guiPort: PORT })
    const liveLines = finalOk ? parseLines(projectLog(replayLogText ?? '', liveRoots).log) : []
    if (finalOk) {
        const spine = compareLoopSpine(expectedEvents, liveLines)
      step(spine.ok, `[${face}/${sc.id}] A·spine 回环脊柱逐位一致（类型序 + tool/call name+callId + turn/end reason）`, spine.detail)
      const settlements = compareReplaySettlements(expectedEvents, liveLines)
      step(settlements.ok, `[${face}/${sc.id}] A·settlements 脚本位全消费`, settlements.detail)
    }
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
      if (RUN_B && finalOk) {
        for (const verdict of compareReplayRequests(expectedEvents, liveLines)) {
          step(verdict.ok, `[${face}/${sc.id}] B·${verdict.id}`, verdict.ok ? verdict.detail.replace(`${verdict.id}: `, '') : verdict.detail)
      }
        // 覆盖面自守（BUG-018 的失败类 = 声明的覆盖 > 实际的覆盖）：两个方向都要响——
        const uncovered = unjudgedInjectionKinds(expectedEvents)
      step(uncovered.length === 0, `[${face}/${sc.id}] B·coverage 基线注入种类均在比对面内`,
          uncovered.length === 0 ? '' : `基线携带未登记注入种类：${uncovered.join(', ')}——先加入 replay-request 的 JUDGED_KINDS 与对应判据，再重录`)
      const drifted = unexpectedInjectionKinds(expectedEvents, liveLines)
      step(drifted.length === 0, `[${face}/${sc.id}] B·coverage 回放无基线外注入种类`,
          drifted.length === 0 ? '' : `回放新增基线未记录的注入种类：${drifted.join(', ')}——重录基线并把该面加入比对面`)
    }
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
        const reloadWarnStart = tripwire.warnings.length
        await page.reload({ waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => document.body.innerText.includes('New Session'), null, { timeout: RENDER_TIMEOUT_MS }).catch(() => {})
        tripwire.acknowledgeReloadConnectionLoss(reloadWarnStart)
        await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 }).catch(() => {})
        const cont2 = page.getByRole('button', { name: /continue/i }).first()
        if (await cont2.isVisible({ timeout: 10_000 }).catch(() => false)) await cont2.click({ timeout: 6000 }).catch(() => {})
        await dismissPreviewNotice(page).catch(() => {})
        await page.waitForFunction(() => document.querySelector('[class*="_mask_"]') === null, null, { timeout: 5_000 }).catch(() => {})
        const chooserVisible = () => page.evaluate<boolean>(() => document.body.innerText.includes('Choose a workspace to start'))
        const chooserCleared = async () => {
            if (!(await chooserVisible().catch(() => false))) return true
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
            await page.waitForFunction(
              () => document.querySelectorAll('[data-chat-call-id]').length >= 3,
              null,
              { timeout: 30_000 },
            ).catch(() => {})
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
          const consoleErrors: string[] = []
          page.on('console', (msg: unknown) => {
            if (!isConsoleMessage(msg) || msg.type() !== 'error') return
            consoleErrors.push(msg.text())
          })
          const anchors = await page.evaluate<string[]>(() =>
              Array.from(document.querySelectorAll('[data-chat-call-id]'))
                .map(el => `${(el.getAttribute('data-chat-call-id') ?? '').slice(0, 14)}:${(el.textContent || '').trim().slice(0, 40)}`))
          step(cardList.length > 0, `[${face}/${sc.id}] C1 对话流研究语义卡提取非空（防空语料——空提取 = 假绿）`,
              `${cardList.length} 卡；chat 调用锚 ${anchors.length} 个${anchors.length > 0 ? `：${anchors.slice(0, 4).join(' / ')}` : ''}`)
          step(pageErrors.length === 0 && tripwire.warnings.length === 0, `[${face}/${sc.id}] 页面无未捕获 pageerror 与四重 console.warn 绊线`, [...pageErrors, ...tripwire.warnings].slice(0, 2).join(' | ').slice(0, 200))
          step(tripwire.httpFailures.length === 0, `[${face}/${sc.id}] 零非预期 HTTP 4xx/5xx`, tripwire.httpFailures.slice(0, 3).map(f => `${String(f.status)} ${f.url}${f.error === undefined ? '' : ` (${f.error})`}`).join(' | ').slice(0, 200))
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
            const tabs = Array.from(document.querySelectorAll('[role="tab"]'))
                .map(el => ({ id: el.id, label: (el.textContent || '').trim() })).slice(0, 12)
            const guide = document.querySelector('[data-guide-page]') !== null
            return `可见按钮：${buttons.join(' | ')}；role=tab=${JSON.stringify(tabs)}；guide 容器=${guide ? '在场' : '缺席'}；正文：${document.body.innerText.replace(/\n+/g, ' ⏎ ').slice(0, 300)}`
          });
            const collectPaneRows = () => page.evaluate<string[]>(() => {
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
            const activityToggle = page.locator('[data-research-face] [data-disclosure-row][aria-expanded="false"]').first()
            if (await activityToggle.isVisible({ timeout: 8000 }).catch(() => false)) {
                await activityToggle.click({ timeout: 5000 }).catch(() => {})
            }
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
