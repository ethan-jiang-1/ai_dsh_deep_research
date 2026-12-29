// session-replay.ts — 历史会话定位与判读整形（纯函数；2026-10-21 反馈通路事后半边）。
//
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readSessionEvents, resolveSessionLog } from '../shared/session-log.ts'
import { sessionTitleOf } from '../shared/run-state.ts'
import { durableAgentPresetOf } from '../shared/agent-preset.ts'
export interface SessionDirEntry {
  group: string
  sessionId: string
  dir: string
  logPath: string
}
export type SessionQueryResult =
  | { status: 'found'; match: SessionDirEntry; scanned: number }
  | { status: 'ambiguous'; candidates: Array<SessionDirEntry & { title: string }>; scanned: number }
  | { status: 'not-found'; scanned: number }
export interface SessionMeta {
  readable: boolean
  cwd: string | null
  title: string | null
  agentPreset: string | null
  origin: string | null
  createdAt: number | null
}
export interface ReplaySummaryFacts {
  sessionId: string
  group?: string
  cwd?: string | null
  title?: string | null
  logPath: string
  sceneDir?: string | null
  openedVia?: string | null
  statusPane?: string | null
}
export function listSessionDirs(
  sessionsRoot: string,
  { groupSubstring = null }: { groupSubstring?: string | null } = {},
): SessionDirEntry[] {
  if (!existsSync(sessionsRoot)) return []
  const out: SessionDirEntry[] = []
  for (const g of readdirSync(sessionsRoot, { withFileTypes: true })) {
    if (!g.isDirectory()) continue
    if (groupSubstring !== null && !g.name.includes(groupSubstring)) continue
    const groupDir = join(sessionsRoot, g.name)
    for (const s of readdirSync(groupDir, { withFileTypes: true })) {
      if (!s.isDirectory()) continue
      const dir = join(groupDir, s.name)
      const logPath = resolveSessionLog(dir)
      if (logPath === null) continue
      out.push({ group: g.name, sessionId: s.name, dir, logPath })
    }
  }
  return out.sort((a, b) => (a.group + a.sessionId).localeCompare(b.group + b.sessionId))
}
/**
 * 解析查询：**全名 id 优先**（跨组直取，不做标题扫描）；否则按标题子串匹配。
 * 歧义必须如实报候选——静默取第一个会把"复看错了那场"变成新的假现场。
 * @param {{sessionsRoot: string, query: string, groupSubstring?: string|null, maxCandidates?: number}} p
 * @returns {{status:'found', match: object, scanned: number}
 *   | {status:'ambiguous', candidates: Array<object>, scanned: number}
 *   | {status:'not-found', scanned: number}}
 */
export function resolveSessionQuery({
  sessionsRoot,
  query,
  groupSubstring = null,
  maxCandidates = 8,
}: {
  sessionsRoot: string
  query: string
  groupSubstring?: string | null
  maxCandidates?: number
}): SessionQueryResult {
  const all = listSessionDirs(sessionsRoot, { groupSubstring })
  const q = query.trim()
  const exact = all.find(s => s.sessionId === q)
  if (exact !== undefined) return { status: 'found', match: exact, scanned: all.length }
  const hits: Array<SessionDirEntry & { title: string }> = []
  for (const entry of all) {
    const { readable, events } = readSessionEvents(entry.logPath)
    if (!readable) continue // 坏日志不参与标题匹配（先被 listSessionDirs 纳入是为了 id 直取仍可用）
    const title = sessionTitleOf(events)
    if (title !== null && title.includes(q)) hits.push({ ...entry, title })
  }
  if (hits.length === 1) {
    const [only] = hits
    if (only !== undefined) return { status: 'found', match: only, scanned: all.length }
  }
  if (hits.length > 1) return { status: 'ambiguous', candidates: hits.slice(0, maxCandidates), scanned: all.length }
  return { status: 'not-found', scanned: all.length }
}
type SessionEvent = { cwd?: unknown; agentPreset?: unknown; origin?: unknown; createdAt?: unknown }
const isSessionEvent = (e: unknown): e is SessionEvent =>
  e !== null && typeof e === 'object' && 'type' in e && e.type === 'session'
export function sessionMetaOf(events: unknown): SessionMeta {
  const list: unknown[] = Array.isArray(events) ? events : []
  const head: SessionEvent | null = list.find(isSessionEvent) ?? null
  const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)
  return {
    readable: head !== null,
    cwd: str(head?.cwd),
    title: sessionTitleOf(list),
    agentPreset: durableAgentPresetOf(list),
    origin: str(head?.origin),
    createdAt: typeof head?.createdAt === 'number' ? head.createdAt : null,
  }
}
export function formatReplaySummary(facts: ReplaySummaryFacts): string[] {
  const lines: string[] = []
  lines.push(`会话 ${facts.sessionId}${facts.title ? `（${facts.title}）` : ''}${facts.group ? ` @ ${facts.group}` : ''}`)
  lines.push(`  工作区 cwd: ${facts.cwd ?? '(未知——日志缺 session 事件)'}`)
  lines.push(`  日志: ${facts.logPath}`)
  lines.push(facts.sceneDir
    ? `  场景包: ${facts.sceneDir}（读回 = scene-capture --show <name>）`
    : '  场景包: （未捕获）')
  if (facts.openedVia) lines.push(`  打开方式: ${facts.openedVia}`)
  if (facts.statusPane) lines.push(`  右栏页签: 研究状态（命中方式 = ${facts.statusPane}）`)
  lines.push('  边界: 渲染的是「现在的客户端代码 + 当年的会话数据」，不是像素级复现；当年的浏览器 console 已不可得。')
  return lines
}
