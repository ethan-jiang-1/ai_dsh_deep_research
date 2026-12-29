// bundle-sessions.ts —— run bundle → 见证会话反查（keyless 纯函数面）。
//
import { scanWitnessLogs } from '../shared/node-gate-session-gates.ts'
interface WitnessScanSlice {
  logs?: number | undefined
  boundSessions?: ReadonlyArray<{ sessionId?: unknown, group?: unknown }> | undefined
  presented?: ReadonlyArray<{ sessionId?: unknown }> | undefined
}
interface BoundSessionRow {
  sessionId: string
  group: string | null
  presented: number
}
export function sessionsOfBundle(
  sessionsRoot: string,
  slug: string,
  opts: Parameters<typeof scanWitnessLogs>[2] = {},
): { slug: string, logs: number, sessions: BoundSessionRow[] } {
  const scan: WitnessScanSlice = scanWitnessLogs(sessionsRoot, slug, opts)
  const byId = new Map<string, BoundSessionRow>()
  for (const entry of scan.boundSessions ?? []) {
    if (typeof entry.sessionId !== 'string') continue
    if (!byId.has(entry.sessionId)) {
      byId.set(entry.sessionId, {
        sessionId: entry.sessionId,
        group: typeof entry.group === 'string' ? entry.group : null,
        presented: 0,
      })
    }
  }
  for (const event of scan.presented ?? []) {
    if (typeof event.sessionId !== 'string') continue
    const cur = byId.get(event.sessionId) ?? { sessionId: event.sessionId, group: null, presented: 0 }
    cur.presented += 1
    byId.set(event.sessionId, cur)
  }
  const sessions = [...byId.values()]
    .sort((a, b) => (b.presented - a.presented) || a.sessionId.localeCompare(b.sessionId))
  return { slug: slug.replace(/^drt_/, ''), logs: scan.logs ?? 0, sessions }
}
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { witnessFactsOfLog } from '../shared/node-gate-session-gates.ts'
const CACHE_VERSION = 2
function walkLogs(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name)
    if (ent.isDirectory()) { walkLogs(p, out); continue }
    if (/\.jsonl(\.zstd)?$/.test(ent.name)) out.push(p)
  }
  return out
}
interface BundleSessionsCachedOptions {
  readLog?: ((path: string) => string) | undefined
  cachePath?: string | undefined
  useCache?: boolean | undefined
  roots?: string[] | undefined
}
interface WitnessFactsSlice {
  slugs: unknown[]
  presented: Array<{ path: string, callId?: unknown, turn?: unknown, time?: number | null }>
}
interface CachedLogEntry {
  mtimeMs: number
  size: number
  facts: WitnessFactsSlice | null
}
interface BundleSessionsCache {
  version: number
  logs: Record<string, CachedLogEntry | undefined>
}
const isCacheShape = (value: unknown): value is BundleSessionsCache => {
  if (typeof value !== 'object' || value === null) return false
  if (!('version' in value) || value.version !== CACHE_VERSION) return false
  if (!('logs' in value) || value.logs === null || typeof value.logs !== 'object') return false
  return true
}
export function sessionsOfBundleCached(sessionsRoot: string, slug: string, opts: BundleSessionsCachedOptions = {}) {
  const { readLog, cachePath, useCache = true, roots } = opts
  if (typeof readLog !== 'function') throw new Error('sessionsOfBundleCached 需要 readLog（解压失败策略归调用方）')
  const bare = slug.replace(/^drt_/, '')
  const logs = (Array.isArray(roots) && roots.length > 0 ? roots : [sessionsRoot]).flatMap(r => walkLogs(r))
  let cache: BundleSessionsCache = { version: CACHE_VERSION, logs: {} }
  if (useCache && cachePath !== undefined && existsSync(cachePath)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(cachePath, 'utf8'))
      if (isCacheShape(parsed)) cache = parsed
    } catch { /* 坏缓存按空处理（不阻塞反查） */ }
  }
  const pathRe = new RegExp(`(?:^|/)(?:archive/|_abandoned/)?drt_${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/final(?:/v\\d+)?\\.md$`)
  const byId = new Map<string, BoundSessionRow>()
  let cacheHits = 0
  let cacheMisses = 0
  let dirty = false
  for (const path of logs) {
    let st: ReturnType<typeof statSync>
    try { st = statSync(path) } catch { continue }
    const prev = cache.logs[path]
    let facts: WitnessFactsSlice | null
    if (useCache && prev !== undefined && prev.mtimeMs === st.mtimeMs && prev.size === st.size) {
      facts = prev.facts
      cacheHits += 1
    } else {
      const text = readLog(path)
      facts = text ? witnessFactsOfLog(text) : null
      cache.logs[path] = { mtimeMs: st.mtimeMs, size: st.size, facts: facts ?? null }
      cacheMisses += 1
      dirty = true
    }
    if (facts === null) continue
    if (!Array.isArray(facts.slugs) || !facts.slugs.includes(bare)) continue
    const sessionId = basename(dirname(path))
    const group = basename(dirname(dirname(path)))
    const presented = facts.presented.filter(p => pathRe.test(p.path)).length
    const cur = byId.get(sessionId) ?? { sessionId, group, presented: 0 }
    cur.presented += presented
    byId.set(sessionId, cur)
  }
  if (useCache && cachePath !== undefined && (dirty || !existsSync(cachePath))) {
    try { writeFileSync(cachePath, JSON.stringify(cache)) } catch { /* 缓存写失败不影响反查 */ }
  }
  const sessions = [...byId.values()].sort((a, b) => (b.presented - a.presented) || a.sessionId.localeCompare(b.sessionId))
  return { slug: bare, logs: logs.length, sessions, cacheHits, cacheMisses }
}
