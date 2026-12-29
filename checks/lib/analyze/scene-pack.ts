// scene-pack.ts — 场景包（scene-capture 产物）的读取与列示纯函数（2026-10-21 卫生轮）。
//
// 为什么存在（六维卫生评审维度6 高项）：scene-capture 只管「抓」——抓完的场景包此前全仓
// 零消费者（grep 实证；runtime/README 目录表也没登记 scenes/），「看见当时页面」的闭环缺
// 读取半边（抓了只能人肉逐文件开；"三天前页面坏了"零存量可看）。本模块收读取半边：
// CLI 壳 = scene-capture 的 --list / --show 子命令；keyless 契约测试钉住
// （tests/run/analyze/scene-pack.spec.ts——缺件与坏 meta 不静默）。
// 场景包形态（写盘正本 = scene-capture.ts）：page.png / page.html / body.txt /
// console.txt / meta.json（url 已脱敏 / at / screenshot / consoleProblems / exceptions）。
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

/** 场景包五件套（与 scene-capture 写盘契约同清单；测试消费防漂移）。 */
export const PACK_FILES = ['page.png', 'page.html', 'body.txt', 'console.txt', 'meta.json']

/** 单个场景包文件的在场/体积（缺件 = `present:false`，不装在场）。 */
export interface ScenePackFileEntry {
  present: boolean
  bytes?: number
}

/** 场景包概要（meta 原样给消费方；这里只数 console/exceptions 条数）。 */
export interface ScenePackSummary {
  name: string
  mtime: number
  files: Record<string, ScenePackFileEntry>
  sessionExportZip: ScenePackFileEntry
  meta: unknown
  metaError: string | null
  consoleProblems: number | null
  exceptions: number | null
}

/** 控制面响应面（真 `fetch` 满足；回归层注入的假响应也只需这些成员）。 */
export interface SceneHttpResponse {
  ok: boolean
  status: number
  body?: { cancel?: () => Promise<unknown> } | null
  json?: () => Promise<unknown>
  arrayBuffer?: () => Promise<ArrayBuffer>
}

/** `exportSessionZip` 的依赖注入入参（无网络闭包，回归层可直测）。 */
export interface ExportSessionZipOptions {
  targetUrl: string
  explicitSessionId?: string | null
  outDir: string
  httpRequest: (url: string, init?: RequestInit) => Promise<SceneHttpResponse>
  authenticateUrl?: (origin: string, token: string) => Promise<string>
}

/** `exportSessionZip` 的三态结果（成功带写盘字节；失败带原因与可选会话/状态）。 */
export type ExportSessionZipResult =
  | { ok: true, file: string, sessionId: string, bytes: number }
  | { ok: false, reason: string, sessionId?: string, status?: number }

/** 未知值的对象视图（JSON 载荷收窄只此一处）。
 *  保留本件实现（不复用 canonical `isRecord`）：这里数组也按对象视图返回，canonical 把数组判为 false。 */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null

/** catch 到的任意 throw 值 → 诊断文本。 */
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** 未知 JSON 值 → 诊断文本（string 原样；其余 JSON 序列化，不可序列化退空串）。
 *  保留本件实现（不复用 canonical `textOf`）：`null` 这里得到 `"null"`、不可序列化形态直接抛，
 *  canonical 分别退空串与吞掉。 */
const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  const serialized: unknown = JSON.stringify(value)
  return typeof serialized === 'string' ? serialized : ''
}

/**
 * 读单个场景包 → 概要。
 * 缺件如实标记 `present:false`（不装在场）；meta.json 不可解析 = `meta:null` + `metaError`
 * 带原因（不静默吞）；目录缺席 = null（CLI 壳负责 fail-loud 提示，纯函数不猜）。
 */
export function readScenePack(dir: string): ScenePackSummary | null {
  if (!existsSync(dir)) return null
  const files: Record<string, ScenePackFileEntry> = {}
  for (const f of PACK_FILES) {
    const p = join(dir, f)
    files[f] = existsSync(p) ? { present: true, bytes: statSync(p).size } : { present: false }
  }
  let meta: unknown = null
  let metaError: string | null = null
  if (files['meta.json']?.present === true) {
    try {
      meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
    } catch (error) {
      metaError = messageOf(error)
    }
  }
  const zipPath = join(dir, 'session-export.zip')
  const sessionExportZip: ScenePackFileEntry = existsSync(zipPath)
    ? { present: true, bytes: statSync(zipPath).size }
    : { present: false }
  const metaRecord = asRecord(meta)
  return {
    name: basename(dir),
    mtime: statSync(dir).mtimeMs,
    files,
    sessionExportZip,
    meta,
    metaError,
    consoleProblems: Array.isArray(metaRecord?.consoleProblems) ? metaRecord.consoleProblems.length : null,
    exceptions: Array.isArray(metaRecord?.exceptions) ? metaRecord.exceptions.length : null,
  }
}

/**
 * 扫描场景包根目录 → 概要列表（mtime 降序——最新现场先看；散件与点目录跳过）。
 * 根目录缺席 = 空数组（调用方区分「没抓过」与「抓了但空」由 CLI 壳提示承担）。
 */
export function listScenePacks(root: string): ScenePackSummary[] {
  if (!existsSync(root)) return []
  const out: ScenePackSummary[] = []
  for (const ent of readdirSync(root, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith('.')) continue
    const pack = readScenePack(join(root, ent.name))
    if (pack !== null) out.push(pack)
  }
  return out.sort((a, b) => b.mtime - a.mtime)
}

/**
 * 调用控制面 `session/list`（DSH 0.2.2 `{ _request: {} }` + `items[0].sessionId` 线协议）
 * 与 `GET /api/session.export`，将目标会话（含子代）导包写为 `session-export.zip`。
 * 纯 IO 依赖注入（由调用方传 `httpRequest`/`authenticateUrl`，使回归层无网络闭包直测）。
 * @param opts 目标 URL / 输出目录 / HTTP 与鉴权依赖。
 */
export async function exportSessionZip({ targetUrl, explicitSessionId = null, outDir, httpRequest, authenticateUrl }: ExportSessionZipOptions): Promise<ExportSessionZipResult> {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(targetUrl)
  } catch (err) {
    return { ok: false, reason: `invalid url: ${String(err)}` }
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { ok: false, reason: `unsupported protocol: ${parsedUrl.protocol}` }
  }
  const trimmedExplicit = typeof explicitSessionId === 'string' ? explicitSessionId.trim() : ''
  try {
    const origin = parsedUrl.origin
    const tok = parsedUrl.searchParams.get('token')
    const cookie = tok && typeof authenticateUrl === 'function' ? await authenticateUrl(origin, tok) : ''
    let sessionId = trimmedExplicit
    if (!sessionId) {
      const listRes = await httpRequest(`${origin}/api/session/list`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: JSON.stringify({
          type: 'client-request',
          rpcId: 'sc-list-1',
          method: 'session/list',
          payload: { args: { _request: {} } },
        }),
        signal: AbortSignal.timeout(8_000),
      })
      if (!listRes.ok) {
        await listRes.body?.cancel?.().catch(() => {})
        return { ok: false, status: listRes.status, reason: `session/list HTTP ${listRes.status}` }
      }
      const listBody: unknown = listRes.json === undefined ? null : await listRes.json().catch(() => null)
      const listResult = asRecord(asRecord(listBody)?.result)
      if (listResult?.ok === false) {
        const rpcError = asRecord(listResult.error)
        return { ok: false, reason: `session/list RPC error: ${textOf(rpcError?.message ?? rpcError ?? 'unknown')}` }
      }
      const value = asRecord(listResult?.value)
      const items: unknown[] = Array.isArray(value?.items) ? value.items : []
      const preferred = items.find(isNonBlankSession) ?? items.find(isActiveSession)
      const firstId = asRecord(preferred)?.sessionId
      if (typeof firstId !== 'string' || firstId === '') {
        return { ok: false, reason: 'session/list returned no active session to export' }
      }
      sessionId = firstId
    }
    const exportUrl = `${origin}/api/session.export?sessionId=${encodeURIComponent(sessionId)}&includeDescendants=true`
    const res = await httpRequest(exportUrl, {
      headers: cookie ? { cookie } : {},
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {})
      const reason = res.status === 404
        ? 'HTTP 404 (session missing or session-log-download disabled; boot with --inspector to enable /api/session.export)'
        : `HTTP ${res.status}`
      return { ok: false, sessionId, status: res.status, reason }
    }
    if (res.arrayBuffer === undefined) return { ok: false, sessionId, status: res.status, reason: `session/export HTTP ${res.status} 无 arrayBuffer` }
    const buf = Buffer.from(await res.arrayBuffer())
    writeFileSync(join(outDir, 'session-export.zip'), buf)
    return { ok: true, file: 'session-export.zip', sessionId, bytes: buf.byteLength }
  } catch (err) {
    return { ok: false, ...(trimmedExplicit ? { sessionId: trimmedExplicit } : {}), reason: messageOf(err) }
  }
}

/** `session/list` 条目是否是已落盘会话（`blank !== true` 且带非空 sessionId）。 */
function isNonBlankSession(item: unknown): boolean {
  const record = asRecord(item)
  return record?.blank !== true && typeof record?.sessionId === 'string' && record.sessionId !== ''
}

/** `session/list` 条目是否是活动会话（带非空 sessionId）。 */
function isActiveSession(item: unknown): boolean {
  const record = asRecord(item)
  return typeof record?.sessionId === 'string' && record.sessionId !== ''
}
