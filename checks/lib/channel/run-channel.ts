// checks/lib/channel/run-channel.ts —— run 通道驱动入口的纯判据（keyless 可钉住的部分）。
//
import { createHash } from 'node:crypto'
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
export interface MirrorDriftResult {
  clean: boolean
  detail?: string
}
export interface VerdictCheck {
  id: string
  ok: boolean
  detail: string
}
export interface RunDriverVerdict {
  exit: 0 | 1 | 2
  level: 'GREEN' | 'RED' | 'NOT-RUN'
  checks: VerdictCheck[]
  dataFace?: 'bound' | 'unbound' | 'unknown'
  dataFaceMarker?: string
  reason: string
}
export interface BootGraphEntry {
  id?: string
  rev?: string
}
export interface BootGraph {
  rev?: string
  entries?: BootGraphEntry[]
}
export function guiUrlFromWebLog(text: string): string | null {
  const hits = [...text.matchAll(/dsh web: (https?:\/\/\S+)/g)]
  if (hits.length === 0) return null
  const url = hits[hits.length - 1]?.[1]
  if (url === undefined) return null
  return url.includes('token=') ? url : null
}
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
    { id: 'overlay-clear', ok: p.overlayCleared === true, detail: `overlayPresent=${p.overlayPresent} overlayCleared=${p.overlayCleared}` },
    { id: 'status-pane-open', ok: p.statusPaneOpen === true, detail: `statusPaneOpen=${p.statusPaneOpen}` },
    {
      id: 'console-clean',
      ok: (p.consoleProblems?.length ?? 0) === 0 && (p.exceptions?.length ?? 0) === 0,
      detail: `consoleProblems=${p.consoleProblems?.length ?? 0} exceptions=${p.exceptions?.length ?? 0}`,
    },
  ]
  if (expectFace !== undefined) checks.push({ id: 'expect-face', ok: p.expectFaceHeld === true, detail: `${expectFace}=${p.expectFaceHeld}` })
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
export function expectedArtifactRev({ mtimeMs, ctimeMs, size }: { mtimeMs: number; ctimeMs: number; size: number }): string {
  const hash = createHash('sha1').update('plugin-artifact').update('\0')
  for (const part of [String(mtimeMs), String(ctimeMs), String(size)]) {
    hash.update(`${String(Buffer.byteLength(part))}:`).update(part)
  }
  return hash.digest('hex').slice(0, 12)
}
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
