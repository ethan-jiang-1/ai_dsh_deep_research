#!/usr/bin/env node
// tools/channel/run-driver.ts — run 通道**驱动入口**（启动 / 验证 / 呈交，一条命令）。
//
// 为什么存在（用户指令 2026-10-19："驱动插件是最常用的命令，内化固定"）：启动通道的三步序
// （boot → 验浏览器面 → 交 URL）此前只活在 guides/run-ops.md §0 散文里，每次启动都要现场拼命令——
// 端口/token 从 web.log 掏、探针用哪面、什么算绿全靠记性。"承诺了动作却没有工具 = 动作不可复跑"
// （tools/channel/run-kickoff.ts 头注同款教训）。本入口把该序固化成可复跑的一步。
//
// 子命令：
//   up    [--port <p>] [--inspector] [--no-probe] [--require-data] [--rebuild]  起通道（或复用/自愈重建）+ 验浏览器面 + 打印呈交块
//   --inspector：仅开发本机 opt-in 挂载 DSH 0.2.2 三合一观测栈（inspector + session-inspector + client-ui-stats）
//   probe [--port <p>] [--expect-face <文本>] [--require-data]   对**已在飞**的通道只做浏览器面验证
//   --require-data：要求驾驶舱已绑定 run bundle（新会话默认未绑定；未绑定在 verdict 里是显式字段）
//   --rebuild：host 漂移自愈的在飞守卫不放行时，显式放行重建（会截断在写回合的日志尾部，BUG-007）
//   url                               打印当前通道 URL（不启动、不验面）
//
// host 漂移自愈（2026-11-30）：镜像漂移分两类，恢复动作不同——client/文档漂移就地原子同步
// 热载（BUG-435）；host 漂移必须停通道重建镜像（host 代码 boot 时装载并缓存，与 vendor/dsh
// `scripts/dev-web.ts` 同一口径）。重建序 = 停 → 等进程退出与所有权交还 → 重建镜像 → 同一条
// 启动面同端口再起（vendor/dsh `apps/web/tests/server-restart.e2e.ts` 同款：SIGTERM → 等退出 →
// 超时才 SIGKILL）。停之前先跑在飞守卫（checks/lib/channel/rebuild-guard.ts）：有正在写的回合
// 就拒绝并给出这条命令本身，不再让人去散文里拼恢复步骤。
//
// 判据（= guides/run-ops.md §0 呈交纪律的机械化）：exit 0 = 可呈交（镜像一致 + 宿主侧 + 浏览器面全绿）、
// 1 = 红了（不得呈交，按 verdict.failed 修）、2 = 未跑（前置缺席，如镜像漂移/未取证 / 无通道）。
// **未跑 ≠ 通过**。复用已在飞的通道时先对 channel-meta.json（profile / inspector / mcp / diag /
// workspace / 活端口）：不一致、缺文件或损坏都不静默复用、不写 probe-cache，转在飞守卫下的重建。
// 然后跑 boot-run --drift-only：通道加载的镜像 ≠ 当前 pack 源
// 时，probe 验的是旧页面——2026-10-28 实测通道 18:47 起、pack client 02:50 重建，旧实现仍报 GREEN。
// 加速（2026-11-05 实测）：boot-run 默认起 vendor **构建产物** lib/bin.js（≈3s；`DSH_RUN_RUNTIME=source`
// 退回 tsx 源码 ≈13s）；`up` 对同一 pack 源 + 同一 runtime 构建的最近 GREEN 在 30 分钟内复用
// （冷启动同样命中，命中前仍做一次 HTTP 就绪检查）；`--force-probe` 强制真验。缓存只存 GREEN。
// 缓存判据 = checks/lib/channel/channel-cache.ts（键 = pack 指纹 + runtime 构建 + 断言参数）。
//
// 通道事实的唯一来源 = runtime/smoke-workspace/web.log 的**最后一条** `dsh web: <url>` 横幅
// （boot-run 每次 boot 以 tee 截断写该文件；旧横幅 = 旧 token，用旧的必 401）。
//
// 不绕漂移门（guides/run-ops.md §0.1）：起通道一律经 `bash tools/channel/boot-run.sh`，从不直起 `dsh --profile
// research`——那会跳过 pack 漂移检测、静默用旧镜像。boot 是前台进程（脚本退出即 web 停），
// 故 `up` 以**托管后台 job** 形态起 boot-run，本驱动的 probe 阶段独立取证。
import { fork, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hasCliFlag, isMain, readCliFlag } from '../../checks/lib/shared/cli-entry.ts'
import { artifactServedVerdict, bootGraphFromHtml, driverSubprocessEnv, expectedArtifactRev, guiUrlFromWebLog, parentPidFromLsofOutput, pidDescendsFrom, probeFailureVerdict, runDriverVerdict } from '../../checks/lib/channel/run-channel.ts'
import type { ProbeSnapshot } from '../../checks/lib/channel/run-channel.ts'
import { profileGuardDecision } from '../../checks/lib/channel/profile-guard.ts'
import { inFlightBlockersOf, rebuildDecision } from '../../checks/lib/channel/rebuild-guard.ts'
import { clientArtifactRel } from '../../checks/lib/channel/mirror-sync.ts'
import { collectPackEntries, packFingerprint, probeCacheHit, probeCacheKeyOf, probeSourceFingerprint, writeJsonAtomic } from '../../checks/lib/channel/channel-cache.ts'
import { channelReuseDecision, devLaunchFlagsOf } from '../../checks/lib/channel/channel-reuse.ts'
import { startupBudgetVerdict, startupTimeoutReason } from '../../checks/lib/channel/startup-budget.ts'
import { authenticate } from '../../checks/lib/shared/web-harness.ts'
import { parsePort } from '../../checks/lib/shared/port.ts'
import { atomicWriteFile } from '../../checks/lib/shared/safe-write.ts'
import { isRecord } from '../../checks/lib/shared/unknown-readers.ts'


export { guiUrlFromWebLog, runDriverVerdict }

const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
/** 依赖返回面的空值收窄（`string | null | undefined` 一网打尽，且不因依赖收紧成 `string | null` 而报无交集）。 */
const isNil = (value: unknown): value is null | undefined => value === null || value === undefined

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '../..')
// 实例状态根：默认 runtime/smoke-workspace；多实例用 DSH_RUN_STATE_DIR 指向各自目录。
const DEFAULT_STATE_DIR = join(ROOT, 'runtime/smoke-workspace')
const STATE_DIR = resolvePath(process.env.DSH_RUN_STATE_DIR ?? DEFAULT_STATE_DIR)
mkdirSync(STATE_DIR, { recursive: true })
const WEB_LOG = join(STATE_DIR, 'web.log')
const BOOT_LOG = join(STATE_DIR, 'run-driver-boot.log')
const DEFAULT_PORT = process.env.DSH_RUN_PORT || '3083'
const DEFAULT_PROFILE = process.env.DSH_RUN_PROFILE || 'deep-research'
// Freeze caller-relative paths before the supervisor forks with cwd ROOT.
const CALLER_CWD = process.cwd()
const DEV_HOME = resolvePath(CALLER_CWD, process.env.DSH_DEV_HOME || join(ROOT, 'runtime/harness-home'))
const RUN_WORKSPACE = resolvePath(CALLER_CWD, process.env.DSH_RUN_WORKSPACE || process.env.DEEP_RESEARCH_WORKSPACE || join(ROOT, 'research-workspace'))
/** 与 boot-run-body.sh 的 `pwd -P` 对齐：符号链接两侧必须写出同一路径，否则每次 up 都判 workspace 不一致。 */
const canonicalDir = (dir: string): string => {
  try { return realpathSync(dir) } catch {
    return dir
  }
}
const PACK_DIR = join(ROOT, 'packages', 'deep-research-pack')
// 验证缓存：只存最近一次 GREEN（键 = pack 指纹 + runtime 构建指纹 + 断言参数）；见 checks/lib/channel/channel-cache.ts。
const PROBE_CACHE = join(STATE_DIR, 'probe-cache.json')
const readProbeCache = (): unknown => {
  try { return JSON.parse(readFileSync(PROBE_CACHE, 'utf8')) } catch { return null }
}
// runtime 构建指纹：boot-run 默认起 vendor 构建产物（lib/bin.js），其 mtime 变 = 二进制变；
// DSH_RUN_RUNTIME=source 时退回 tsx 源码（键里写 source，避免与构建产物互认缓存）。
const BUILT_CLI = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'lib', 'bin.js')
const runtimeFingerprint = () => {
  try {
    if (process.env.DSH_RUN_RUNTIME !== 'source' && existsSync(BUILT_CLI)) {
      return `built@${Math.trunc(statSync(BUILT_CLI).mtimeMs)}`
    }
  } catch {}
  return 'source'
};
// dev 外壳指纹：决定被探测页面内容的 overlay / boot 序列 / 渲染器。pack 没动但外壳变了也必须
// miss（BUG-065：旧键只有 pack+runtime，会拿 30 分钟前的 GREEN 冒充当前页面）。
const DEV_SHELL_FILES = ['tools/record/research.overlay.yml', 'tools/channel/boot-run.sh', 'tools/channel/boot-run-body.sh', 'tools/channel/start-channel.ts', 'tools/channel/check-session-locks.ts', 'tools/channel/dev-tab-diag/index.ts', 'tools/channel/dev-tab-diag/client.js', 'tools/record/render-overlay.ts']
const devShellFingerprint = () => {
  const hash = createHash('sha256')
  for (const rel of DEV_SHELL_FILES) {
    hash.update(rel).update('\0')
    try { hash.update(readFileSync(join(ROOT, rel))) } catch { hash.update('missing') }
  }
  return hash.digest('hex').slice(0, 16)
};
// HTTP 就绪（缓存命中仍要求服务器在、shell 可服务）：token 换 cookie 后只读首页，不代替浏览器探针。
const httpReady = async (url: string): Promise<{ ok: boolean; detail: string }> => {
  try {
    const parsed = new URL(url)
    const token = parsed.searchParams.get('token')
    if (token === null) return { ok: false, detail: 'URL 无 token' }
    const cookie = await authenticate(parsed.origin, token)
    const res = await fetch(`${parsed.origin}/`, { headers: { cookie }, signal: AbortSignal.timeout(3000) })
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` }
    const text = await res.text()
    const ok = text.includes('id="root"') || text.includes('__DSH_BOOT__')
    return { ok, detail: ok ? `HTTP ${res.status}` : `HTTP ${res.status} 无 shell 标记` }
  } catch (error) {
    return { ok: false, detail: errorMessageOf(error) }
  }
}

const portOf = (url: string): number => {
  const u = new URL(url)
  return u.port !== '' ? Number(u.port) : (u.protocol === 'https:' ? 443 : 80)
};

// ── 通道状态 ────────────────────────────────────────────────────────────────

const listenPids = (port: string | number): string[] => {
  const r = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' })
  // BUG-1195：lsof 执行异常或 status=1 带 stderr 时不得误判无监听。
  if (r.error !== undefined || (r.status !== 0 && r.status !== 1) || (r.status === 1 && r.stderr.trim() !== '')) {
    const detail = (r.stderr || (r.error?.message ?? '')).trim()
    throw new Error(`run-driver: lsof 探测端口 ${String(port)} 失败（status=${String(r.status)} ${detail}）`)
  }
  return (r.stdout || '').trim().split('\n').filter(Boolean)
};

/** 读取本通道 supervisor（run-driver 后台子进程）写入的 owner pid；读不到 = 无归属证据。 */
function currentOwnerPid(): number | null {
  const pidFile = join(STATE_DIR, 'run-driver.pid')
  try {
    const pid = Number(readFileSync(pidFile, 'utf8').trim())
    return Number.isInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

/**
 * 进程的 ppid（只用于归属校验，不用于任何破坏性动作）。
 * ps 在代理沙箱里 EPERM（2026-12-31 实测）→ 回退 `lsof -p <pid> -FpR` 的 R 字段；
 * 连 lsof 也读不到才 null。以前 ps EPERM 直接 null → pidDescendsFrom 恒 false → 自家
 * listener 被误判 foreign，host 漂移自愈被自己卡死（BUG-871 新接缝漏了 port-reclaim 的回退）。
 */
function parentPidOf(pid: number): number | null {
  const ps = spawnSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' })
  const fromPs = Number((ps.stdout || '').trim())
  if (Number.isInteger(fromPs) && fromPs > 0) return fromPs
  const lsof = spawnSync('lsof', ['-p', String(pid), '-FpR'], { encoding: 'utf8' })
  if (lsof.error !== undefined) return null
  return parentPidFromLsofOutput(lsof.stdout || '')
}

const currentUrl = () => {
  if (!existsSync(WEB_LOG)) return null
  return guiUrlFromWebLog(readFileSync(WEB_LOG, 'utf8'))
};

/** 通道存活 = web.log 有横幅且该端口真有监听（横幅是旧 boot 残留而进程已死的情况要分开报）。 */
function channelState() {
  const url = currentUrl()
  if (isNil(url)) return { url: null, port: null, pids: [], listening: false, alive: false }
  const port = portOf(url)
  const pids = listenPids(port)
  return { url, port, pids, listening: pids.length > 0, alive: pids.length > 0 }
}

// The supervisor owns locks, log creation and its complete child lifetime. A lost
// parent before handoff cancels startup; after handoff the service is independent.

/** fork IPC 回传消息面（supervisor → driver）：字段只有 runtime 才可信，故逐字段按类型收，收起即丢弃。 */
interface OwnedChannelMessage {
  type?: string
  generation?: string
  reason?: string
  exit?: number
  url?: string
}

function ownedChannelMessageOf(raw: unknown): OwnedChannelMessage {
  const message: OwnedChannelMessage = {}
  if (raw === null || typeof raw !== 'object') return message
  if ('type' in raw && typeof raw.type === 'string') message.type = raw.type
  if ('generation' in raw && typeof raw.generation === 'string') message.generation = raw.generation
  if ('reason' in raw && typeof raw.reason === 'string') message.reason = raw.reason
  if ('exit' in raw && typeof raw.exit === 'number') message.exit = raw.exit
  if ('url' in raw && typeof raw.url === 'string') message.url = raw.url
  return message
}

/** 托管启动的结果：交棒成功 = `{ok:true,url}`；取消/失败/超时 = `{ok:false,reason,exit}`（exit 供调用方直接透传）。 */
type ChannelStartResult = { ok: true; url: string } | { ok: false; reason: string; exit: number }

interface OwnedChannelOptions {
  port: number | string
  profile: string
  inspector?: boolean
  /** 自愈重建：让 boot-run-body 走显式放行（BUG-866：先备份用户层，装好/失败都原样恢复）。 */
  rebuild?: boolean
}

async function startOwnedChannel({ port, profile, inspector = false, rebuild = false }: OwnedChannelOptions): Promise<ChannelStartResult> {
  const child = fork(join(ROOT, 'tools/channel/start-channel.ts'), ['--background'], {
    cwd: ROOT, detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    env: driverSubprocessEnv({ devHome: DEV_HOME, stateDir: STATE_DIR, profile, allowStaleProfile, inspector, workspace: RUN_WORKSPACE, port, rebuild }),
  })
  return new Promise((resolve) => {
    let generation: string | undefined
    let readyUrl: string | undefined
    let failure: { ok: false; reason: string; exit: number } | undefined
    let finished = false
    let escalation: ReturnType<typeof setTimeout> | undefined
    let phase: 'acquire' | 'boot' | 'handoff' = 'acquire'
    const startedAt = Date.now()
    let lastProgressAt = startedAt
    let lastBootSize = -1
    let lastBootMtime = -1
    const startupWatch: { timer?: ReturnType<typeof setInterval> } = {}
    const noteProgress = (): void => { lastProgressAt = Date.now() }
    const finish = (result: ChannelStartResult): void => {
      if (finished) return
      finished = true
      if (startupWatch.timer !== undefined) clearInterval(startupWatch.timer)
      clearTimeout(escalation)
      process.off('SIGINT', interrupt)
      process.off('SIGTERM', terminate)
      resolve(result)
    };
    const cancel = (reason: string, exit = 1): void => {
      if (failure !== undefined) return
      failure = { ok: false, reason, exit }
      // SIGTERM also stops the owned group after handoff, before its ACK reaches us.
      // The supervisor installs this handler before acquiring ownership; IPC can disconnect.
      child.kill('SIGTERM')
      // An unresponsive supervisor keeps its crash lock; never release on its behalf.
      escalation = setTimeout(() => child.kill('SIGKILL'), 15_000)
    };
    const interrupt = (): void => { cancel('启动在交接前被取消', 130) }
    const terminate = (): void => { cancel('启动在交接前被终止', 143) }
    // 旧实现用一个覆盖 profile 重建 + web 启动 + handoff 的 120s 总 deadline；慢机首次重建会在
    // 重建尚未完成时被截断。改为“无进展空闲预算 + 总上限”：启动日志仍有输出就重置空闲计时。
    startupWatch.timer = setInterval(() => {
      try {
        const st = statSync(BOOT_LOG)
        if (st.size !== lastBootSize || st.mtimeMs !== lastBootMtime) {
          lastBootSize = st.size
          lastBootMtime = st.mtimeMs
          noteProgress()
        }
      } catch { /* 启动日志尚未创建：仍按 acquire 阶段计时 */ }
      const verdict = startupBudgetVerdict({ now: Date.now(), startedAt, lastProgressAt })
      if (verdict.timedOut) cancel(startupTimeoutReason(verdict, phase, BOOT_LOG))
    }, 1_000)
    startupWatch.timer.unref()
    process.once('SIGINT', interrupt)
    process.once('SIGTERM', terminate)
    child.on('message', (rawMessage) => {
      const message = ownedChannelMessageOf(rawMessage)
      noteProgress()
      if (message.type === 'acquired') { generation = message.generation; phase = 'boot' }
      if (message.type === 'failed' && failure === undefined) {
        failure = { ok: false, reason: message.reason ?? '启动失败', exit: message.exit ?? 1 }
      }
      if (message.type === 'ready' && message.generation === generation && failure === undefined) {
        phase = 'handoff'
        const parsedReadyUrl = guiUrlFromWebLog(`dsh web: ${message.url ?? ''}`)
        readyUrl = parsedReadyUrl ?? undefined
        if (isNil(parsedReadyUrl) || String(portOf(parsedReadyUrl)) !== String(port)) {
          cancel('本次启动 READY 的 URL/端口不匹配')
        } else child.send({ type: 'handoff', generation })
      }
      if (message.type === 'handed-off' && message.generation === generation && readyUrl !== undefined && failure === undefined) {
        child.unref()
        finish({ ok: true, url: readyUrl })
      }
    })
    child.once('error', (error) => {
      finish({ ok: false, reason: errorMessageOf(error), exit: 1 })
    })
    child.once('exit', (code, signal) => {
      finish(failure ?? {
        ok: false, reason: `启动未交接即退出（${code ?? signal}）；日志 ${BOOT_LOG}`, exit: 1,
      })
    })
  });
}

// ── 自愈重建（host 侧漂移）：停 → 重建镜像 → 同一条启动面同端口再起 ──────────────

const sleep = (ms: number): Promise<void> => new Promise<void>(done => { setTimeout(done, ms) })

/** supervisor 的启动所有权锁（home 级 + state 级）。子进程组静默后才释放；锁在 = 所有权未交还。 */
const channelLockPaths = () => [join(DEV_HOME, 'channel-start.lock'), join(STATE_DIR, 'channel-start.lock')]

async function waitFor(predicate: () => boolean, timeoutMs: number, stepMs = 250): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return true
    await sleep(stepMs)
  }
  return predicate()
}

/**
 * 停本仓通道并等到"端口无人监听 + 所有权锁已释放"。
 * 口径 = vendor/dsh 的重启测试（apps/web/tests/server-restart.e2e.ts）：SIGTERM → 等进程退出 →
 * 超时才 SIGKILL；CLI 侧优雅关闭上限 5s（apps/cli/src/process-shutdown.ts），10s 足够宽裕。
 * 等退出而不是只等端口：优雅关闭会 flush 日志并让 supervisor 交还锁（BUG-007 的尾部风险面）。
 */
async function stopChannelForRebuild(port: number): Promise<{ ok: boolean; detail: string }> {
  const listeners = listenPids(String(port))
  if (listeners.length === 0) return { ok: true, detail: '端口无监听（无需停）' }
  // BUG-871：端口可能被无关进程占用。只允许杀本通道 owner（run-driver.pid）的子孙 pid；
  // 任何 foreign listener 都必须原样保留并拒绝重建（绝不向他人发送 SIGTERM/SIGKILL）。
  const ownerPid = currentOwnerPid()
  const pids = listeners.filter(pid => pidDescendsFrom(Number(pid), ownerPid, parentPidOf))
  const foreign = listeners.filter(pid => !pids.includes(pid))
  if (foreign.length > 0) {
    return {
      ok: false,
      detail: `端口 ${port} 的监听者 ${foreign.join(',')} 不属于本通道 owner（run-driver.pid=${ownerPid ?? '未知'}）——拒绝向无关 PID 发信号；核实 lsof -nP -iTCP:${port} 与 run-ops §0.1 后手工处置`,
    }
  }
  for (const pid of pids) { try { process.kill(Number(pid), 'SIGTERM') } catch { /* 已退出 */ } }
  let free = await waitFor(() => listenPids(String(port)).length === 0, 10_000)
  if (!free) {
    for (const pid of pids) { try { process.kill(Number(pid), 'SIGKILL') } catch { /* 已退出 */ } }
    free = await waitFor(() => listenPids(String(port)).length === 0, 5_000)
  }
  if (!free) return { ok: false, detail: `端口 ${port} 停不下来（pid ${pids.join(',')}）——核实后手工停，再重跑 up` }
  const unlocked = await waitFor(() => channelLockPaths().every(path => !existsSync(path)), 15_000)
  if (!unlocked) {
    return {
      ok: false,
      detail: `supervisor 所有权锁未释放（${channelLockPaths().filter(path => existsSync(path)).join(', ')}）——离线恢复见 guides/run-ops.md §0.1`,
    }
  }
  return { ok: true, detail: `已停 pid ${pids.join(',')}（SIGTERM）` }
}

/**
 * 自愈：重建 profile 镜像后经同一条启动面再起（不直起 dsh，漂移门照跑）。
 * @param opts - 端口 / profile / 是否挂观测栈
 */
async function rebuildChannelFromDrift(
  { port, profile, inspector = false }: { port: number; profile: string; inspector?: boolean },
): Promise<ChannelStartResult> {
  const stopped = await stopChannelForRebuild(port)
  if (!stopped.ok) return { ok: false, reason: `自愈重建中止：${stopped.detail}`, exit: 2 }
  console.log(`run-driver: 自愈重建——${stopped.detail}；重建 profile 镜像 ${profile}（host 漂移必须重启，vendor/dsh dev-web 同口径）…`)
  // BUG-866：绝不能先递归删除 profile 目录。boot-run-body 只有在「profile 还在」时才会看到用户层
  // 并先备份 cordis.patch.yml；提前删目录会把它判成 fresh-install，永久丢掉用户配置。
  // 改由 DSH_RUN_REBUILD=1 让 profile_ok 也让路、走 rebuild 分支的备份→重建→恢复。
  const started = await startOwnedChannel({ port: String(port), profile, inspector, rebuild: true })
  if (!started.ok) return { ok: false, reason: started.reason, exit: started.exit }
  return { ok: true, url: started.url }
}

// ── 浏览器面验证（子进程 = probes/browser/cdp-probe.ts，真值的唯一实现）──────────

/** cdp-probe 子进程输出面（`ProbeSnapshot` + 本驱动落盘用的截图路径）。 */
interface ProbeOutput extends ProbeSnapshot {
  screenshot?: string | undefined
}

/** 不可信 JSON → `ProbeOutput`：只按声明字段逐项验形（坏/缺字段不带键，保持 exactOptionalPropertyTypes 口径）。 */
function probeOutputOf(raw: unknown): ProbeOutput {
  const record: Record<string, unknown> = isRecord(raw) ? raw : {}
  const {
    booted, frameMounted, overlayPresent, overlayCleared, statusPaneOpen, statusPaneText,
    dataFaceMarker, expectFaceHeld, consoleProblems, exceptions, failed, screenshot,
  } = record
  const out: ProbeOutput = {}
  if (typeof booted === 'boolean') out.booted = booted
  if (typeof frameMounted === 'boolean') out.frameMounted = frameMounted
  if (typeof overlayPresent === 'boolean') out.overlayPresent = overlayPresent
  if (typeof overlayCleared === 'boolean' || overlayCleared === null) out.overlayCleared = overlayCleared
  if (typeof statusPaneOpen === 'boolean') out.statusPaneOpen = statusPaneOpen
  if (typeof statusPaneText === 'string') out.statusPaneText = statusPaneText
  if (typeof dataFaceMarker === 'string') out.dataFaceMarker = dataFaceMarker
  if (typeof expectFaceHeld === 'boolean' || expectFaceHeld === null) out.expectFaceHeld = expectFaceHeld
  if (Array.isArray(consoleProblems)) out.consoleProblems = consoleProblems.filter((item): item is string => typeof item === 'string')
  if (Array.isArray(exceptions)) out.exceptions = exceptions.filter((item): item is string => typeof item === 'string')
  if (typeof failed === 'string') out.failed = failed
  if (typeof screenshot === 'string') out.screenshot = screenshot
  return out
}

/** 探针结果：输出可解析 → 视图；不可解析 → 错误文本（`verdict === null` 即探针失败，不猜页面状态）。 */
interface ProbeFaceResult {
  verdict: ProbeOutput | null
  error?: string | undefined
  exit?: number | null
}

function probeFace(
  url: string,
  expectFace: string | undefined,
  screenshotPath?: string,
  htmlPath?: string,
): ProbeFaceResult {
  const args = [
    join(ROOT, 'probes/browser/cdp-probe.ts'),
    url,
    '--open-status',
  ]
  if (expectFace !== undefined) args.push('--expect-face', expectFace)
  if (screenshotPath !== undefined) args.push('--screenshot', screenshotPath)
  if (htmlPath !== undefined) args.push('--html', htmlPath)
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', cwd: ROOT, timeout: 300_000 })
  try {
    const parsed: unknown = JSON.parse(r.stdout)
    return { verdict: probeOutputOf(parsed), exit: r.status }
  } catch {
    return { verdict: null, error: `cdp-probe 输出不可解析（exit=${r.status}）：${(r.stderr || '').slice(-500)}` }
  }
}

/** 镜像一致性取证 = boot-run 的只读模式（不碰端口/不安装/不起 web）。红 = 当前通道加载的
 *  不是当前 pack 源；此时浏览器面再绿也只是旧页面的绿。 */
function mirrorDrift(profile: string = requestedProfile) {
  const r = spawnSync('bash', [join(ROOT, 'tools', 'channel', 'boot-run.sh'), '--drift-only'], {
    encoding: 'utf8', cwd: ROOT, timeout: 180_000,
    env: driverSubprocessEnv({ devHome: DEV_HOME, stateDir: STATE_DIR, profile, allowStaleProfile }),
  })
  // env.sh 的启动提示与自检绿行不是判据；只留 boot-run 的漂移/修复行，避免把 600 字预算
  // 花在每次都会出现的前缀上（实测 detail 曾从半行 "ile 镜像不一致" 开始）。
  const lines = `${r.stderr || ''}\n${r.stdout || ''}`.split('\n')
    .map(line => line.trimEnd())
    .filter(line => line !== '' && !line.startsWith('tools/env.sh:') && !line.startsWith('boot 前自检绿'))
  const driftLines = lines.filter(line => line.includes('漂移——'))
  const remedy = lines.filter(line => line.includes('修复：') || line.includes('检测红')).slice(-2)
  // 摘要把 client.js 这类关键漂移放在前面（npm pack 清单顺序里它在 README 之后）；只取
  // 前三条 + 总数，避免 600 字预算被 20 多个 .d.ts 行吃光。
  const detail = driftLines.length > 0
    ? [`漂移 ${driftLines.length} 个文件：`, ...driftLines.slice(0, 3), ...(driftLines.length > 3 ? ['…'] : []), ...remedy].join('\n')
    : lines.slice(-4).join('\n')
  return {
    clean: r.status === 0,
    status: r.status,
    detail: detail || (r.error === undefined ? `--drift-only exit=${String(r.status)}` : `--drift-only 执行失败：${r.error.message}`),
  }
}

/** BUG-435 恢复快路径：client/文档漂移 → boot-run --sync-mirror 原子同步（不重启、不换 token；
 *  vendor client-hmr stat-poll 热载）。host 漂移由 body 拒绝（exit 1）→ 调用方回退重建处方。
 *  不取启动锁，与活通道并发；显式传 home/state，多实例下同步正确的 profile。 */
function syncMirror(profile: string = requestedProfile) {
  const r = spawnSync('bash', [join(ROOT, 'tools', 'channel', 'boot-run.sh'), '--sync-mirror'], {
    encoding: 'utf8', cwd: ROOT, timeout: 180_000,
    env: driverSubprocessEnv({ devHome: DEV_HOME, stateDir: STATE_DIR, profile, allowStaleProfile }),
  })
  const output = `${r.stderr || ''}\n${r.stdout || ''}`.split('\n')
    .filter(line => line.startsWith('boot-run:')).slice(-8).join('\n')
  return { ok: r.status === 0, output: output || `--sync-mirror exit=${String(r.status)}` }
}

/** 同步后的热载就绪检查：轮询首页 boot graph，直到 pack 条目 rev = 同步后镜像 stat 的期望 rev
 *  （vendor artifactRevision 同公式）。rev 发布 ⟺ registry 已读新 bytes（rebuilt 同步读文件），
 *  此时探针验的才是当前代码。超时/无条目 → fail-loud，不拿旧页面冒充绿。 */
async function waitClientArtifactServed(url: string, profile: string) {
  const packJson: unknown = JSON.parse(readFileSync(join(PACK_DIR, 'package.json'), 'utf8'))
  const packId = isRecord(packJson) && typeof packJson.name === 'string' ? packJson.name : ''
  const mirrorClient = join(DEV_HOME, 'profiles', profile, 'node_modules', 'dsh-deep-research-pack', clientArtifactRel(PACK_DIR))
  const expectedRev = expectedArtifactRev(statSync(mirrorClient))
  const parsed = new URL(url)
  const token = parsed.searchParams.get('token')
  if (token === null) return { ok: false, detail: '通道 URL 无 token' }
  const cookie = await authenticate(parsed.origin, token)
  const deadline = Date.now() + 8_000 // stat-poll 缺省 500ms；8s 足够多个周期，超时即红
  let last = { ok: false, detail: '未取证' }
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${parsed.origin}/`, { headers: { cookie }, signal: AbortSignal.timeout(3000) })
      last = artifactServedVerdict({ graph: bootGraphFromHtml(await res.text()), packId, expectedRev })
      if (last.ok) return last
    } catch (error) {
      last = { ok: false, detail: errorMessageOf(error) }
    }
    await new Promise<void>(resolve => { setTimeout(resolve, 250) })
  }
  return last
}

// ── 判定落盘：每次 up/probe 各留一份现场 ──────────────────────────────────────
// 旧实现只写固定名 run-driver-verdict.json / -probe-verdict.json：下一次 up/probe 直接覆盖，
// **红的现场会被后来的绿抹掉**——agent 复跑一次就再也看不到当时哪条检查红、页面长什么样
// （2026-10-27 卫生轮实证：同一通道 21:14 RED、21:22 GREEN，RED 的截图只剩内存里那份）。
// 现在：run-verdicts/<ts>-<kind>/ 每次一份（verdict.json + page.png），latest-verdict.json
// 指向最近一次；固定名副本继续写（cold-start.entry 与既有消费方按固定名读，不动契约）。
/**
 * 判定落盘（每次 up/probe 各一份现场）。
 * @param kind - 判定种类（决定固定名副本口径）
 * @param payload - 判定主体（原样序列化）
 * @param screenshotPath - 页面截图源（缺省 = 不复制）
 * @param htmlPath - 页面 HTML 源（缺省 = 不复制）
 */
function persistVerdict(kind: 'up' | 'probe', payload: Record<string, unknown>, screenshotPath?: string, htmlPath?: string) {
  const at = new Date()
  const dir = join(STATE_DIR, 'run-verdicts', `${at.toISOString().replace(/[:.]/g, '-')}-${kind}`)
  mkdirSync(dir, { recursive: true })
  let shot = null
  if (screenshotPath !== undefined && existsSync(screenshotPath)) {
    try { copyFileSync(screenshotPath, join(dir, 'page.png')); shot = join(dir, 'page.png') } catch {}
  }
  let html = null
  if (htmlPath !== undefined && existsSync(htmlPath)) {
    try { copyFileSync(htmlPath, join(dir, 'page.html')); html = join(dir, 'page.html') } catch {}
  }
  const file = join(dir, 'verdict.json')
  atomicWriteFile(file, JSON.stringify({ ...payload, at: at.toISOString(), kind, screenshotCopy: shot, htmlCopy: html }, null, 2), { mode: 0o644 })
  atomicWriteFile(join(STATE_DIR, 'latest-verdict.json'), JSON.stringify({ kind, dir, verdict: file, at: at.toISOString() }, null, 2), { mode: 0o644 })
  const legacy = join(STATE_DIR, kind === 'up' ? 'run-driver-verdict.json' : 'run-driver-probe-verdict.json')
  atomicWriteFile(legacy, JSON.stringify(payload, null, 2), { mode: 0o644 })
  return { dir, file, legacy }
}

/**
 * NOT-RUN（漂移自愈未完成）：先落 verdict 现场，再打处方并按统一契约 exit 2。
 * 两个自愈入口共用（复用分支与冷启动分支），文案差异由 head/tail 参数承担。
 */
function exitDriftNotRun(payload: Record<string, unknown>, message: { head: string, tail?: string }): never {
  const saved = persistVerdict('up', payload)
  console.error(`run-driver: NOT-RUN——${message.head}（${saved.dir}）${message.tail ?? ''}`)
  console.log(JSON.stringify(payload, null, 2))
  process.exit(2)
}

// ── 子命令 ─────────────────────────────────────────────────────────────────

const ARGV = process.argv.slice(2)
const arg = (name: string, dflt: string | null | undefined): string | undefined =>
  readCliFlag(ARGV, name, dflt ?? undefined) ?? undefined
const has = (name: string): boolean => hasCliFlag(ARGV, name)
// CLI 守卫：本文件同时被 tests/run-driver-contract.spec.mjs import（纯函数面），import 时不许
// 跑子命令（否则 `pnpm test` 里一 import 就 exit 2）。与 probes/analyze/run-dashboard.ts 同款。
const isCli = isMain(import.meta.url)
const sub = isCli ? process.argv[2] : undefined
const wantBootstrap = isCli && has('--bootstrap')
// 非默认 profile 的漂移检测会被跳过（BUG-237）：boot-run 的指纹门只覆盖当前 profile，而
// dev home 里曾留下停在不同版本的旧 profile 镜像。直起 up/probe 时 fail-loud，除非显式放行。
const allowStaleProfile = isCli && (has('--allow-stale-profile') || process.env.DSH_ALLOW_STALE_PROFILE === '1')
// 判据对象 = 本次实际会用的 profile：env/default（DEFAULT_PROFILE）∪ 显式 --profile（BUG-242）。
const requestedProfile = (isCli ? arg('--profile', DEFAULT_PROFILE) : DEFAULT_PROFILE) ?? DEFAULT_PROFILE
if (isCli && (sub === 'up' || sub === 'probe') && !allowStaleProfile) {
  const message = profileGuardDecision({ profile: requestedProfile })
  if (message !== null) { console.error(message); process.exit(2) }
}

if (sub === 'url') {
  const s = channelState()
  if (!s.alive) {
    console.error(`run-driver: 无存活通道（web.log ${s.url === null ? '无横幅' : `有 ${s.url} 但端口 ${s.port} 无监听`}）——先 \`node tools/channel/run-driver.ts up\``)
    process.exit(2)
  }
  console.log(s.url)
  process.exit(0)
}

if (sub === 'probe') {
  const expectFace = arg('--expect-face', undefined)
  const requireData = has('--require-data')
  if (has('--port') && arg('--port', undefined) === undefined) {
    console.error('run-driver probe: --port 缺少端口值')
    process.exit(2)
  }
  const given = arg('--port', null)
  const s = channelState()
  // BUG-1232：死通道的陈旧 web.log 横幅不是活通道——无监听必须 NOT-RUN exit 2，
  // 不能起浏览器探针后把「未跑」误报为 RED。
  if (!s.alive) {
    console.error(`run-driver probe: 无存活通道（web.log ${s.url === null ? '无横幅' : `有 ${s.url} 但端口 ${s.port} 无监听`}）——先 \`node tools/channel/run-driver.ts up\``)
    process.exit(2)
  }
  const url = given !== undefined ? (s.url !== null && s.port === Number(given) ? s.url : null) : s.url
  if (url === null) {
    console.error(`run-driver probe: 找不到 ${given !== undefined ? `端口 ${given}` : '任何'}通道的横幅 URL（web.log = ${WEB_LOG}）——先 up`)
    process.exit(2)
  }
  const drift = mirrorDrift()
  if (!drift.clean) {
    const v = runDriverVerdict({ probe: {}, expectFace, drift })
    const payload = { url, ...v, driftDetail: drift.detail }
    const saved = persistVerdict('probe', payload)
    console.log(JSON.stringify(payload, null, 2))
    console.error(`run-driver probe: NOT-RUN——通道镜像漂移/未取证（${saved.dir}）；先跑 up（纯 client/文档漂移自动同步）或按 guides/run-ops.md §0.1 重建，再验`)
    process.exit(2)
  }
  const shot = join(STATE_DIR, 'run-driver-probe.png')
  const html = join(STATE_DIR, 'run-driver-probe.html')
  const { verdict, error } = probeFace(url, expectFace, shot, html)
  if (verdict === null) {
    const payload = { url, ...probeFailureVerdict({ error, expectFace, drift, requireData }) }
    const saved = persistVerdict('probe', payload, undefined, html)
    console.error(`run-driver probe: 探针失败（${error}）；已落 ${saved.dir}，latest-verdict 已更新`)
    process.exit(1)
  }
  const v = runDriverVerdict({ probe: verdict, expectFace, drift, requireData })
  const payload = { url, ...v, statusPaneText: verdict.statusPaneText?.slice(0, 600), screenshot: verdict.screenshot ?? null }
  const saved = persistVerdict('probe', payload, verdict.screenshot, html)
  console.log(JSON.stringify(payload, null, 2))
  console.error(`run-driver probe: 现场 ${saved.dir}（page.png + verdict.json）；固定名副本 ${saved.legacy}`)
  process.exit(v.exit)
}

if (isCli && sub !== 'up') {
  console.error('run-driver: 用法 node tools/channel/run-driver.ts up [--port <p>] [--profile <p>] [--bootstrap] [--inspector] [--no-probe] [--force-probe] [--require-data] [--rebuild] | probe [--port <p>] [--expect-face <文本>] [--require-data] | url')
  process.exit(2)
}

// ── up：起通道（或复用）→ 验浏览器面 → 呈交块 ─────────────────────────────────
// 被 import（非 CLI）= 纯函数面：到此为止，不跑主流程（顶层 await 下 return 不合法，用 if 包）。
if (isCli && sub === 'up') {
  if (has('--port') && arg('--port', undefined) === undefined) {
    console.error('run-driver: --port 缺少端口值')
  process.exit(2)
}
  const wantPortArg = arg('--port', DEFAULT_PORT)
const parsedPort = parsePort(wantPortArg)
if (!parsedPort.ok) { console.error(`run-driver: --port ${parsedPort.error}`); process.exit(2) }
  const wantPort = String(parsedPort.port)
const wantProfile = arg('--profile', DEFAULT_PROFILE) ?? DEFAULT_PROFILE
const noProbe = has('--no-probe')
const forceProbe = has('--force-probe')
const expectFace = arg('--expect-face', undefined)
const requireData = has('--require-data')
const rebuildRequested = has('--rebuild')
const wantInspector = has('--inspector') || process.env.DSH_DEV_INSPECTOR === '1'

/**
 * 漂移自愈：在飞守卫放行 → 停 + 重建镜像 + 同一条启动面同端口重跑；不放行 → 打印可直接复制的放行命令。
 * 两个入口共用：复用分支（通道活着）与冷启动分支（通道死了但镜像还是旧的）。
 * @param port - 目标端口
 */
async function selfHealDrift(port: string): Promise<{ ok: true; url: string } | { ok: false; blocked: boolean }> {
    const blockers = inFlightBlockersOf({ sessionsRoot: join(DEV_HOME, 'sessions') })
  const decision = rebuildDecision(blockers, { force: rebuildRequested })
  if (!decision.allowed) {
      console.error('run-driver: 自愈重建被在飞回合挡住（停通道会截断它们的日志尾部，BUG-007）：')
    for (const blocker of blockers.slice(0, 5)) {
        const ageS = Math.round((Date.now() - blocker.mtimeMs) / 1000)
      console.error(`           · ${blocker.sessionId}（${blocker.group}；${ageS}s 前写过；${blocker.reason}）`)
    }
      if (blockers.length > 5) console.error(`           · …共 ${blockers.length} 个`)
    console.error('           确认放弃这些回合并放行这一条：node tools/channel/run-driver.ts up --rebuild')
    return { ok: false, blocked: true }
  }
    if (decision.reason === 'forced') {
      const named = blockers.slice(0, 3).map(blocker => blocker.sessionId).join(', ')
    console.log(`run-driver: --rebuild 显式放行（${blockers.length} 个在写回合的日志尾部会被截断${named === '' ? '' : `：${named}`}）`)
  }
    const rebuilt = await rebuildChannelFromDrift({ port: Number(port), profile: wantProfile, inspector: wantInspector })
  if (!rebuilt.ok) {
      console.error(`run-driver: ${rebuilt.reason}`)
    return { ok: false, blocked: false }
  }
    return { ok: true, url: rebuilt.url }
}

  let state = channelState()
let drift = null
let syncedThisRun = false
let allowProbeCache = false
let trustProbeCache = true
if (state.alive) {
  const launchFlags = devLaunchFlagsOf({
    MCP_PLAYWRIGHT: process.env.MCP_PLAYWRIGHT,
    DSH_DEV_DIAG: process.env.DSH_DEV_DIAG,
    DSH_DEV_INSPECTOR: process.env.DSH_DEV_INSPECTOR,
  }, wantInspector)
  const metaPath = join(STATE_DIR, 'channel-meta.json')
  const readMeta = (): string | null => (existsSync(metaPath) ? readFileSync(metaPath, 'utf8') : null)
  const rawMeta = readMeta()
  const livePort = typeof state.port === 'number' ? state.port : Number.NaN
  const requested = {
    profile: wantProfile,
    workspace: canonicalDir(RUN_WORKSPACE),
    inspector: launchFlags.inspector,
    mcp: launchFlags.mcp,
    diag: launchFlags.diag,
    livePort,
  }
  const reuse = channelReuseDecision(rawMeta, requested)
  const reuseOk = reuse.kind === 'compatible'
  if (!reuseOk) {
    console.error(`run-driver: 拒绝静默复用（${reuse.kind}）：${reuse.reason}`)
    console.error('           不写 probe-cache.json。在飞守卫放行则按本次启动模式停旧重起；有在写回合则 exit 2（显式 --rebuild 才截断，或等回合结束）。')
    const healed = await selfHealDrift(String(livePort))
    if (!healed.ok) {
      const modeDrift = { clean: false, detail: reuse.reason }
      const v = runDriverVerdict({ probe: {}, expectFace, drift: modeDrift })
      const payload = { url: state.url, port: state.port, ...v, driftDetail: reuse.reason, rebuild: healed.blocked ? 'in-flight' : 'failed', channelMeta: reuse.kind }
      exitDriftNotRun(payload, { head: '启动模式与活通道不一致，护栏重建未完成', tail: '；未复用旧实例，也未写 probe-cache.json。' })
    }
    // 重建后回读本次启动写下的元数据：只信盘上事实，不信「我刚才应该是这么起的」。
    const confirmed = channelReuseDecision(readMeta(), { ...requested, livePort: portOf(healed.url) })
    if (confirmed.kind !== 'compatible') {
      const payload = {
        url: healed.url, port: portOf(healed.url),
        checks: [{ id: 'channel-meta', ok: false, detail: confirmed.reason }],
        reason: `重建完成但 channel-meta.json 与本次请求不一致（${confirmed.reason}）——不得呈交`,
      }
      exitDriftNotRun(payload, { head: '重建后的启动模式与本次请求仍不一致', tail: '；未复用旧实例，也未写 probe-cache.json。' })
    }
    state = { url: healed.url, port: portOf(healed.url), pids: [], listening: true, alive: true }
    drift = { clean: true, detail: '启动模式不一致，护栏重建后回读 channel-meta.json 与本次请求一致' }
    syncedThisRun = false
    allowProbeCache = true
    trustProbeCache = false
    console.log(`run-driver: 已按本次启动模式重建（端口 ${state.port}；${reuse.reason}）`)
  }
  if (reuseOk) {
    allowProbeCache = true
    console.log(`run-driver: 通道已存活，复用（端口 ${state.port}，pid ${state.pids.join(',')}）——不另起（guides/run-ops.md §0：在飞通道别另起）`)
  // 复用不是免检：先证明通道加载的镜像 = 当前 pack 源。旧实现直接 probe，把旧页面判成当前绿。
  drift = mirrorDrift()
  if (!drift.clean) {
    // BUG-435 快路径：纯 client/文档漂移 → 原子同步 + client-hmr 热载（不重启、不换 token）。
    // host 漂移由 --sync-mirror 拒绝（运行进程 boot 时缓存 host 代码）→ 走自愈重建。
      console.log('run-driver: 镜像漂移——尝试 --sync-mirror 原子同步（client/文档漂移免重启；host 漂移会被拒绝）…')
    const sync = syncMirror()
    if (sync.ok) {
        console.log(sync.output)
      syncedThisRun = true
      drift = mirrorDrift() // 同一道门复验：同步后镜像必须 = 当前 pack 源
    } else {
        console.error(sync.output)
    }
    }
    if (!drift.clean) {
      const healed = await selfHealDrift(String(state.port))
    if (!healed.ok) {
        const v = runDriverVerdict({ probe: {}, expectFace, drift })
      const payload = { url: state.url, port: state.port, ...v, driftDetail: drift.detail, rebuild: healed.blocked ? 'in-flight' : 'failed' }
      exitDriftNotRun(payload, { head: '通道镜像漂移，自愈未完成', tail: '；当前页面不是当前代码。' })
    }
      state = { url: healed.url, port: portOf(healed.url), pids: [], listening: true, alive: true }
    drift = { clean: true, detail: 'host 漂移自愈重建后 boot 漂移门绿（重建时已验）' }
    syncedThisRun = false
    console.log(`run-driver: 自愈完成——镜像 = 当前 pack 源（端口 ${state.port}）`)
  }
  }
  } else {
    if (wantBootstrap) {
      console.log('run-driver: --bootstrap 检查独立环境前置…')
    const b = spawnSync('bash', [join(ROOT, 'tools', 'build', 'bootstrap.sh')], { cwd: ROOT, stdio: 'inherit', env: process.env })
    if (b.status !== 0) {
        console.error('run-driver: bootstrap 未就绪——按上方 FAIL/todo 修复后重试（未跑 ≠ 通过）')
      process.exit(1)
    }
    }
    const port = wantPort
  const busy = listenPids(port)
  if (busy.length > 0) {
    // 端口被非本仓通道占用：说清是谁，不盲杀（BUG-007：在飞会话日志尾部会丢）
      console.error(`run-driver: 端口 ${port} 已被 pid ${busy.join(',')} 占用（不是本仓 web.log 里的通道）`)
    console.error('           换端口：node tools/channel/run-driver.ts up --port <空闲端口>；或确认后停掉占用者');
      process.exit(1)
  }
    // 通道死了但镜像可能是旧的（上次 boot 后 pack 改过）：同一道漂移门先过，
    // 别让 boot 在深处红——那里只给处方，不给一条能跑的命令。
    const profileDir = join(DEV_HOME, 'profiles', wantProfile)
  if (existsSync(profileDir) && !mirrorDrift().clean) {
      console.log('run-driver: profile 镜像 ≠ 当前 pack 源（通道已死，镜像仍是旧的）——先自愈重建…')
    const healed = await selfHealDrift(port)
    if (!healed.ok) {
        const stale = { clean: false, detail: '通道已死 + 镜像漂移（自愈未完成）' }
      const v = runDriverVerdict({ probe: {}, expectFace, drift: stale })
      const payload = { url: null, port: Number(port), ...v, driftDetail: stale.detail }
      exitDriftNotRun(payload, { head: '镜像漂移，自愈未完成' })
    }
      state = { url: healed.url, port: portOf(healed.url), pids: [], listening: true, alive: true }
    drift = { clean: true, detail: 'host 漂移自愈重建后 boot 漂移门绿（重建时已验）' }
    console.log(`run-driver: 自愈完成（端口 ${state.port}）`)
  }
    if (!state.alive) {
      console.log(`run-driver: 起通道（bash tools/channel/boot-run.sh，端口 ${port}${wantInspector ? '，含 --inspector 三合一观测栈' : ''}；日志 ${BOOT_LOG}）…`)
    const started = await startOwnedChannel({ port, profile: wantProfile, inspector: wantInspector })
    if (!started.ok) {
        console.error(`run-driver: ${started.reason}`)
      process.exit(started.exit)
    }
      // Only the current supervisor's private READY+handoff can establish this generation.
      state = { url: started.url, port: portOf(started.url), pids: [], listening: true, alive: true }
    console.log(`run-driver: 横幅已出（端口 ${state.port}）`)
    // 刚起的通道已经过 boot-run 的漂移门（红则起不来）——此处只记录取证结果。
    drift = { clean: true, detail: 'boot-run 漂移门绿（起通道时已验）' }
  }
  }
  if (state.alive && !allowProbeCache) allowProbeCache = true

  if (isNil(state.url)) {
    console.error('run-driver: 通道状态缺少 URL')
    process.exit(2)
  }

  if (noProbe) {
    console.log(JSON.stringify({ url: state.url, level: 'NOT-RUN', reason: '--no-probe：宿主侧已起，浏览器面未验证（未跑 ≠ 通过）' }, null, 2))
  process.exit(2)
}

  // BUG-435：同步过的通道必须先证明运行进程已热载新 client 产物（boot graph rev = 镜像 stat 期望 rev），
  // 再验浏览器面/复用缓存——否则探针与缓存验的都是旧页面。未同步的通道不查（漂移门已保证镜像一致）。
  if (syncedThisRun) {
    const served = await waitClientArtifactServed(state.url, wantProfile)
  if (!served.ok) {
      const payload = {
        url: state.url, port: state.port, exit: 1, level: 'RED',
        checks: [{ id: 'client-hot-load', ok: false, detail: served.detail }],
        reason: `镜像已同步但运行进程未热载新 client 产物（${served.detail}）——不得呈交旧页面`,
      };
      const saved = persistVerdict('up', payload)
    console.error(`run-driver: 热载就绪检查红（${saved.dir}）——${served.detail}`)
    console.log(JSON.stringify(payload, null, 2))
    process.exit(1)
  }
    console.log(`run-driver: client 产物热载就绪（${served.detail}；不重启、不换 token）`)
}

  // 读写共用的缓存键（BUG-327）：mcp 等身份只在构造器里出现，两处内联已删除。
  const probeCacheKeyNow = () => probeCacheKeyOf({
    packFingerprint: packFingerprint(collectPackEntries(PACK_DIR)),
    runtime: runtimeFingerprint(),
    devShell: devShellFingerprint(),
    probeSource: probeSourceFingerprint(ROOT),
    profile: wantProfile,
    bootstrap: wantBootstrap,
    workspace: RUN_WORKSPACE,
    mcp: process.env.MCP_PLAYWRIGHT ?? '',
    inspector: wantInspector ? '1' : '',
    expectFace: expectFace ?? null,
    requireData,
  })

// 验证缓存（2026-11-05 加速）：同一 pack 源 + 同一 runtime 构建 + TTL（30 分钟）内的最近 GREEN →
// 复用结论，省掉 ~13s 浏览器探针；**冷启动同样可命中**（页面内容由 pack+runtime 决定）。
// 命中前仍要求 boot 出横幅 + 一次 HTTP 就绪检查（服务器在、shell 可服务）；HTTP 不过即转真探针。
// --force-probe 永久绕过；NOT-RUN/红从不入缓存（未跑 ≠ 通过）。
// 启动模式不一致而刚重建的通道不读旧缓存：键里的 inspector 可能是串台时写进去的。
if (!forceProbe && trustProbeCache && drift?.clean === true) {
    const cached = readProbeCache()
  const key = probeCacheKeyNow()
  const hit = probeCacheHit({ entry: cached, key, now: Date.now() })
  if (hit.hit) {
      const ready = await httpReady(state.url)
    if (ready.ok) {
        const ageS = Math.round((hit.ageMs ?? 0) / 1000)
      const cachedPayload = isRecord(cached) && isRecord(cached.payload) ? cached.payload : {}
      const payload = { ...cachedPayload, url: state.url, port: state.port, cached: true, cacheAgeMs: hit.ageMs, reason: `缓存命中（同一 pack 源 + runtime 构建 + dev 外壳 + 探针驱动源；${ageS}s 前 GREEN）——--force-probe 可强制重验` }
      console.log(`run-driver: 验证缓存命中（${ageS}s 前 GREEN，同一 pack 源 + runtime 构建 + dev 外壳 + 探针驱动源；--force-probe 可强制重验）`)
      console.log('──────────────────────────── 呈交块（缓存）────────────────────────────')
      console.log(`通道 URL：${state.url}`)
      console.log(`浏览器面：GREEN（缓存，${ageS}s 前；HTTP 就绪 ${ready.detail}）`)
      console.log('───────────────────────────────────────────────────────────────')
      console.log(JSON.stringify(payload, null, 2))
      process.exit(0)
    }
      console.log(`run-driver: 缓存命中但 HTTP 就绪检查未过（${ready.detail}）——转真探针`)
  }
  }

  const shot = join(STATE_DIR, 'run-driver-status.png')
const html = join(STATE_DIR, 'run-driver-status.html')
const { verdict, error } = probeFace(state.url, expectFace, shot, html)
if (verdict === null) {
    const payload = { url: state.url, port: state.port, ...probeFailureVerdict({ error, expectFace, drift, requireData }) }
  const saved = persistVerdict('up', payload, undefined, html)
  console.error(`run-driver: 探针失败（${error}）；已落 ${saved.dir}，latest-verdict 已更新`)
  process.exit(1)
}
  const v = runDriverVerdict({ probe: verdict, expectFace, drift, requireData })
const submitted = v.exit === 0
const payload = { url: state.url, port: state.port, ...v, statusPaneText: verdict.statusPaneText?.slice(0, 600), screenshot: verdict.screenshot ?? null }
const saved = persistVerdict('up', payload, verdict.screenshot, html)
if (submitted && allowProbeCache) {
  // 只缓存 GREEN，且只有本次进程与请求的启动模式一致才写。模式不一致的拒绝路径在写缓存之前 exit 2。
    try {
      const key = probeCacheKeyNow()
    writeJsonAtomic(PROBE_CACHE, { key, at: new Date().toISOString(), level: v.level, payload })
  } catch {}
  }
  console.log('──────────────────────────── 呈交块 ────────────────────────────')
console.log(`通道 URL：${state.url}`)
console.log(`浏览器面：${v.level}（数据面：${v.dataFace}）${submitted ? '' : `（${v.reason}）`}`)
console.log(`可见证据：${saved.dir}/page.png ｜ 判定：${saved.dir}/verdict.json（固定名副本 ${saved.legacy}；latest = ${join(STATE_DIR, 'latest-verdict.json')}）`)
console.log('自检判据：GUI 里 preset 选单含四个 Deep Research 角色、会话右栏有「研究状态」页签')
console.log('───────────────────────────────────────────────────────────────')
console.log(JSON.stringify(payload, null, 2))
process.exit(submitted ? 0 : 1)
}
