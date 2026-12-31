// checks/lib/channel/run-channel.ts —— run 通道驱动入口的纯判据（keyless 可钉住的部分）。
//
// 为什么住 lib（2026-10-19 分层实测）：tools/channel/run-driver.ts 是壳（子进程 spawn boot-run、
// 起浏览器探针、读 web.log），而 tests/ 的 import 闭包必须零禁物（spawn/exec/网络）——
// 契约测试若直接 import 壳，layering 守卫当场判红。故判据下沉本模块（无子进程、无网络、
// 纯函数），壳与测试都 import 它：与 probe-send-target / probe-status-tab 同款分层。
//
// 消费方 = tools/channel/run-driver.ts（壳）、tests/run/channel/run-driver-contract.spec.ts（契约）。
import { createHash } from 'node:crypto'

/** 浏览器面探针 verdict 的判据子集（真实探针 = probes/browser/cdp-probe.ts，超集可直接入）。 */
export interface ProbeSnapshot {
  booted?: boolean
  frameMounted?: boolean
  overlayPresent?: boolean
  overlayCleared?: boolean | null
  statusPaneOpen?: boolean
  statusPaneText?: string
  dataFaceMarker?: string
  expectFaceHeld?: boolean | null
  consoleProblems?: string[]
  exceptions?: string[]
  failed?: string
}

/** 镜像一致性取证结果（应跑 = `bash tools/channel/boot-run.sh --drift-only`）。 */
export interface MirrorDriftResult {
  clean: boolean
  detail?: string
}

/** 一条硬检查。 */
export interface VerdictCheck {
  id: string
  ok: boolean
  detail: string
}

/** run-driver verdict payload（exit 契约 + 检查明细 + 数据面）。 */
export interface RunDriverVerdict {
  exit: 0 | 1 | 2
  level: 'GREEN' | 'RED' | 'NOT-RUN'
  checks: VerdictCheck[]
  /** 数据面判定（镜像未取证时整份 verdict 不走到这里，故可选）。 */
  dataFace?: 'bound' | 'unbound' | 'unknown'
  dataFaceMarker?: string
  reason: string
}

/** boot graph 条目（vendor client/modules artifactRegistry）。 */
export interface BootGraphEntry {
  id?: string
  rev?: string
}

/** 首页注入的 boot graph（`globalThis["__DSH_BOOT__"]`）。 */
export interface BootGraph {
  rev?: string
  entries?: BootGraphEntry[]
}

/**
 * web.log 文本 → 最后一条横幅的完整 GUI URL。
 * boot-run 每次 boot 以 `tee` **截断写** web.log，故最后一条即当前通道；旧横幅 = 旧 token
 * （每次启动都是新 token，用旧的必 401）——取 newest，不取 first。
 * @param text - web.log 全文。
 * @returns 无横幅 / 无 token → null（调用方据此 fail-loud，不猜端口）。
 */
export function guiUrlFromWebLog(text: string): string | null {
  const hits = [...text.matchAll(/dsh web: (https?:\/\/\S+)/g)]
  if (hits.length === 0) return null
  const url = hits[hits.length - 1]?.[1]
  if (url === undefined) return null
  return url.includes('token=') ? url : null
}

/**
 * 浏览器面 probe verdict → 呈交判决。
 *
 * 六条硬检查全绿才 exit 0（= 可呈交）：**通道镜像（pack 发布集 ↔ 安装镜像）一致** / 宿主就位
 * （booted + frameMounted）/ 首屏无遮挡（Preview Notice 已清场）/ 右栏页签可开 / expect-face
 * 命中 / 零 console 错误与异常。任何一条不绿 → 1（不得呈交）。首屏遮罩是**人看得见**的判据：
 * 探针的 JS 派发绕过 hit-testing，没有这条时 DOM 在位就能判绿，而人打开 URL 正对着一屏
 * Continue（2026-10-27 实测）。
 *
 * `drift` 是镜像一致性的取证（应跑 = `bash tools/channel/boot-run.sh --drift-only`）。未取证（null /
 * 缺 clean:true）或取证为脏 → 2（**未跑**，不是通过——旧页面验不出当前代码）。2026-10-28
 * 实测：通道 18:47 起、pack `lib/client.js` 02:50 重建，probe 仍报 GREEN——通道加载的是
 * 五天前的镜像。复用通道必须先过镜像门，否则"绿"只是旧页面的绿。
 */
export function runDriverVerdict({ probe, expectFace, drift, requireData = false }: {
  probe: ProbeSnapshot
  expectFace?: string | undefined
  drift: MirrorDriftResult | null | undefined
  requireData?: boolean
}): RunDriverVerdict {
  if (drift === null || drift === undefined || !drift.clean) {
    const detail = drift?.detail === undefined
      ? '镜像一致性未取证'
      : drift.detail.split('\n').slice(-8).join('\n')
    return {
      exit: 2,
      level: 'NOT-RUN',
      checks: [{ id: 'channel-mirror', ok: false, detail }],
      reason: '通道镜像未取证或与当前 pack 源漂移——当前页面不是当前代码；先按 boot-run 处方同步（--sync-mirror）或重建通道再验（未跑，不是通过）',
    }
  }
  const p = probe
  // 数据面（驾驶舱是否真的绑定了 run bundle）：优先读状态页的机器标记；没有标记才回退文本，
  // 且回退必须命中正向证据（“没写未绑定”不是绑定——kickoffHold / error / 空挂载都能绕过负判）。
  const marker = typeof p.dataFaceMarker === 'string' ? p.dataFaceMarker.trim().toLowerCase() : ''
  const pane = (p.statusPaneText ?? '').trim()
  const positive = /证据\s*\d+|已交付|读终稿/.test(pane)
  const dataFace = marker === 'bound' || marker === 'unbound'
    ? marker
    : marker !== ''
      ? 'unknown'
      : pane === '' ? 'unknown' : (/未绑定|not bound/i.test(pane) ? 'unbound' : (positive ? 'bound' : 'unknown'))
  const checks: VerdictCheck[] = [
    { id: 'channel-mirror', ok: true, detail: 'pack 发布集 ↔ 安装镜像一致' },
    { id: 'host-mounted', ok: p.booted === true && p.frameMounted === true, detail: `booted=${p.booted} frameMounted=${p.frameMounted}` },
    // overlayCleared 为 null（probe 没取证）**不许**当绿——未跑 ≠ 通过
    { id: 'overlay-clear', ok: p.overlayCleared === true, detail: `overlayPresent=${p.overlayPresent} overlayCleared=${p.overlayCleared}` },
    { id: 'status-pane-open', ok: p.statusPaneOpen === true, detail: `statusPaneOpen=${p.statusPaneOpen}` },
    {
      id: 'console-clean',
      ok: (p.consoleProblems?.length ?? 0) === 0 && (p.exceptions?.length ?? 0) === 0,
      detail: `consoleProblems=${p.consoleProblems?.length ?? 0} exceptions=${p.exceptions?.length ?? 0}`,
    },
  ]
  // --expect-face 是 opt-in：默认拿页签标题当断言，标题本身就在 paneText 里 = 重言式。
  if (expectFace !== undefined) checks.push({ id: 'expect-face', ok: p.expectFaceHeld === true, detail: `${expectFace}=${p.expectFaceHeld}` })
  // 默认 up 面对新会话（未绑定是正常态），故数据面单列为显式字段；--require-data 才升为硬检查。
  if (requireData) checks.push({ id: 'data-face', ok: dataFace === 'bound', detail: `dataFace=${dataFace}${marker === '' ? '' : ` marker=${marker}`}` })
  const failed = checks.filter(c => !c.ok)
  const dataNote = dataFace === 'bound' ? '已绑定' : dataFace === 'unbound' ? '未绑定（新会话正常）' : '未取证'
  return {
    exit: failed.length === 0 ? 0 : 1,
    level: failed.length === 0 ? 'GREEN' : 'RED',
    checks,
    dataFace,
    dataFaceMarker: marker,
    reason: failed.length === 0
      ? `浏览器面全绿（数据面：${dataNote}）——可呈交`
      : `浏览器面红：${failed.map(c => `${c.id}(${c.detail})`).join(', ')} ｜ probe=${p.failed ?? 'n/a'}`,
  }
}

/**
 * 探针崩溃/输出不可解析时的判定：仍走同一 verdict 契约，但带 probeError 并落盘。
 * 不返回裸错误——否则 latest-verdict 会停在上一次（可能是 GREEN）。
 * @returns verdict payload（exit 1）。
 */
/** 探针错误的展示面：unknown → 显式序列化（Error 取 message；对象走 JSON.stringify，不落 `[object Object]`）。 */
function probeErrorText(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (error === null || error === undefined) return 'probe failed'
  if (typeof error === 'object') return JSON.stringify(error)
  if (typeof error === 'number' || typeof error === 'boolean' || typeof error === 'bigint') return String(error)
  return 'probe failed'
}

export function probeFailureVerdict({ error, expectFace, drift, requireData = false }: {
  error: unknown
  expectFace?: string | undefined
  drift: MirrorDriftResult | null | undefined
  requireData?: boolean | undefined
}): RunDriverVerdict & { probeError: string } {
  const verdict = runDriverVerdict({ probe: {}, expectFace, drift, requireData })
  return { ...verdict, probeError: probeErrorText(error) }
}

// ── BUG-435 快路径：同步后的热载就绪判据 ──────────────────────────────────────
// 机制依据（vendor，只读核对）：client-hmr node 半每 500ms stat-poll 每个 graph 条目的
// client 产物（packages/client/hmr/src/index.ts），stat 变 → clientModules.rebuilt(id)
// 读新 bytes、以新 rev 重组 boot graph（packages/client/modules/src/index.ts）。
// 同步落盘后、探针验面前，必须确认运行进程已发布新 rev——否则探针验的是旧页面（假绿）。

/**
 * 从服务的首页 HTML 解析 boot graph（webserver injections.ts 的 global 行形态：
 * `<script>globalThis["__DSH_BOOT__"] = {…}</script>`，JSON 内 `<` 转义为 \u003c）。
 * @param html - 首页全文。
 * @returns 缺席/不可解析 → null（调用方 fail-loud，不猜）。
 */
/** 非对象值 → false（JSON.parse 返回 any，先收口成 unknown 再按 BootGraph 的可选字段面收窄）。 */
const isBootGraph = (value: unknown): value is BootGraph => value !== null && typeof value === 'object' && !Array.isArray(value)

export function bootGraphFromHtml(html: string): BootGraph | null {
  const match = /globalThis\["__DSH_BOOT__"\]\s*=\s*(\{.*?\})<\/script>/s.exec(html)
  const raw = match?.[1]
  if (raw === undefined) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isBootGraph(parsed) ? parsed : null
  } catch { return null }
}

/**
 * 产物的期望 rev = vendor artifactRevision 同公式：stat 三元组（mtimeMs/ctimeMs/size）
 * 的 framedHash('plugin-artifact', …) sha1 前 12 位。源 = vendor client/modules/src/index.ts
 * artifactRevision + framedHash（契约测试有漂移锁断言；换 pin 须重核）。
 * @param stat - 同步后镜像文件的 statSync 三元组。
 * @returns 12 位 hex rev。
 */
export function expectedArtifactRev({ mtimeMs, ctimeMs, size }: { mtimeMs: number; ctimeMs: number; size: number }): string {
  const hash = createHash('sha1').update('plugin-artifact').update('\0')
  for (const part of [String(mtimeMs), String(ctimeMs), String(size)]) {
    hash.update(`${String(Buffer.byteLength(part))}:`).update(part)
  }
  return hash.digest('hex').slice(0, 12)
}

/**
 * boot graph 里 pack 条目的 rev 是否已达期望 rev（= 运行进程已热载同步后的产物）。
 */
export function artifactServedVerdict({ graph, packId, expectedRev }: {
  graph: BootGraph | null
  packId: string
  expectedRev: string
}): { ok: boolean; detail: string; rev?: string } {
  const row = graph?.entries?.find(entry => entry.id === packId)
  if (row === undefined) return { ok: false, detail: `boot graph 无 ${packId} 条目（graph=${graph === null ? 'null' : 'present'}）` }
  const rev = row.rev === undefined ? {} : { rev: row.rev }
  if (row.rev === expectedRev) return { ok: true, detail: `rev=${row.rev}`, ...rev }
  return { ok: false, detail: `served rev=${row.rev} ≠ 期望 ${expectedRev}（热载尚未发布）`, ...rev }
}

/**
 * 统一构造 run-driver 拉起子进程（start-channel / boot-run.sh）的环境变量，
 * 确保 `--allow-stale-profile` / profile / home / state 在所有子进程间一致透传（BUG-637）。
 * @param input 各覆盖项（缺省 = 继承 baseEnv / 不注入对应变量）。
 * @returns 子进程 env（baseEnv 的副本 + 显式注入项）。
 */
export function driverSubprocessEnv({
  baseEnv = process.env,
  devHome,
  stateDir,
  profile,
  allowStaleProfile = false,
  inspector = false,
  rebuild = false,
  workspace,
  port,
}: {
  baseEnv?: NodeJS.ProcessEnv
  devHome?: string
  stateDir?: string
  profile?: string
  allowStaleProfile?: boolean
  inspector?: boolean
  rebuild?: boolean
  workspace?: string
  port?: number | string
} = {}) {
  const env = { ...baseEnv }
  if (devHome !== undefined) env.DSH_DEV_HOME = devHome
  if (stateDir !== undefined) env.DSH_RUN_STATE_DIR = stateDir
  if (profile !== undefined) env.DSH_RUN_PROFILE = profile
  if (allowStaleProfile) env.DSH_ALLOW_STALE_PROFILE = '1'
  if (inspector) env.DSH_DEV_INSPECTOR = '1'
  if (rebuild) env.DSH_RUN_REBUILD = '1'
  if (workspace !== undefined) {
    env.DSH_RUN_WORKSPACE = workspace
    env.DEEP_RESEARCH_WORKSPACE = workspace
  }
  if (port !== undefined) env.DSH_RUN_PORT = String(port)
  return env
}

/**
 * BUG-871：判断 pid 是否等于 ancestor 或是其子孙（按 parentOf 逐级上朔，最多 64 跳）。
 * 用于 stopChannelForRebuild 只停本通道 owner 的进程；foreign listener 一律拒绝。
 */
export function pidDescendsFrom(pid: number, ancestor: number | null, parentOf: (pid: number) => number | null): boolean {
  if (ancestor === null || !Number.isInteger(pid) || pid <= 0) return false
  let cur = pid
  const seen = new Set<number>()
  for (let depth = 0; depth < 64; depth += 1) {
    if (cur === ancestor) return true
    if (seen.has(cur)) return false
    seen.add(cur)
    const parent = parentOf(cur)
    if (parent === null || parent <= 1 || parent === cur) return false
    cur = parent
  }
  return false
}

/**
 * 从 `lsof -p <pid> -FpR` 的字段输出里取 PPID（`R` 字段）。ps 在本代理沙箱下 EPERM 时
 * 的唯一落点（`spawnSync('ps')` → EPERM → 以前把自家 listener 误判 foreign，2026-12-31 实测）。
 * 只看首行 R<数字>；无 R / 非法 → null（不猜）。
 */
export function parentPidFromLsofOutput(output: string): number | null {
  for (const rawLine of output.split(/\r?\n/)) {
    const match = /^R(\d+)$/.exec(rawLine.trim())
    if (match === null) continue
    const pid = Number(match[1])
    return Number.isInteger(pid) && pid > 0 ? pid : null
  }
  return null
}
