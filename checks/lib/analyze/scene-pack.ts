// scene-pack.ts — 场景包（scene-capture 产物）的读取与列示纯函数（2026-10-21 卫生轮）。
//
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
export const PACK_FILES = ['page.png', 'page.html', 'body.txt', 'console.txt', 'meta.json']
export interface ScenePackFileEntry {
  present: boolean
  bytes?: number
}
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
export interface SceneHttpResponse {
  ok: boolean
  status: number
  body?: { cancel?: () => Promise<unknown> } | null
  json?: () => Promise<unknown>
  arrayBuffer?: () => Promise<ArrayBuffer>
}
export interface ExportSessionZipOptions {
  targetUrl: string
  explicitSessionId?: string | null
  outDir: string
  httpRequest: (url: string, init?: RequestInit) => Promise<SceneHttpResponse>
  authenticateUrl?: (origin: string, token: string) => Promise<string>
}
export type ExportSessionZipResult =
  | { ok: true, file: string, sessionId: string, bytes: number }
  | { ok: false, reason: string, sessionId?: string, status?: number }
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  const serialized: unknown = JSON.stringify(value)
  return typeof serialized === 'string' ? serialized : ''
}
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
function isNonBlankSession(item: unknown): boolean {
  const record = asRecord(item)
  return record?.blank !== true && typeof record?.sessionId === 'string' && record.sessionId !== ''
}
function isActiveSession(item: unknown): boolean {
  const record = asRecord(item)
  return typeof record?.sessionId === 'string' && record.sessionId !== ''
}
