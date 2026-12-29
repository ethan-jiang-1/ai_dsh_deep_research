// silent-zone-core.ts — 静默区播报审计判据核（keyless 纯逻辑，tests 消费；CLI 壳 = checks/run-gates/silent-zone-audit.ts）。
//
// 为什么存在（BUG-491）：研究手册「两点交互」纪律（content/manual.md §交互纪律：两点之间不问、
//              只含不可见占位符的 text 块如实计数为「零宽占位」但不算可见播报（BUG-511）。
//              （真实边界校准：两例假绿形态均在 BUG-491 会话实抓）：
import { askKindOf } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { argsObjectOf } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import type { SessionLogReader } from '../shared/node-gate-session-gates.ts'
import { emptyOnUnreadableLogReader, scanWitnessLogs } from '../shared/node-gate-session-gates.ts'
import { isPlanCardQuestion } from '../shared/plan-card.ts'
import { findSessionDir, resolveSessionLog } from '../shared/session-log.ts'
import { toDateStr } from './schema-scan-core.ts'
import { isRecord } from '../shared/unknown-readers.ts'
export const SILENT_ZONE_CONTRACT_DATE = '2026-12-01'
interface LogEventData {
  name?: string
  arguments?: unknown
  turn?: number
  source?: { kind?: string }
  content?: unknown[]
  message?: { content?: unknown[] }
}
interface LogEvent {
  type?: string
  seq?: number
  time?: number
  createdAt?: number
  data?: LogEventData
}
interface TextBlock {
  type?: string
  text?: string
}
function isTextBlock(value: unknown): value is TextBlock {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function isLogEvent(value: unknown): value is LogEvent {
  if (!isRecord(value)) return false
  if (value.type !== undefined && typeof value.type !== 'string') return false
  if (value.seq !== undefined && typeof value.seq !== 'number') return false
  if (value.time !== undefined && typeof value.time !== 'number') return false
  if (value.createdAt !== undefined && typeof value.createdAt !== 'number') return false
  if (value.data !== undefined && !isRecord(value.data)) return false
  return true
}
export interface SilentZoneViolation {
  seq: number | null
  turn: unknown
  time: number | null
  chars: number
  excerpt: string
  kind: 'interactive' | 'narration'
}
export interface SilentZoneResult {
  status: 'JUDGED' | 'PRE-CONTRACT' | 'N/A'
  zoneStart: number | null
  hitl2At: number | null
  violations: SilentZoneViolation[]
  interactive: number
  narration: number
  invisibleOnly: number
  exemptTurns: number
  created: string | null
  detail: string
}
const eventTime = (e: LogEvent | undefined): number | null => {
  const time = e?.time
  return typeof time === 'number' && Number.isFinite(time) ? time : null
}
function eventsOfLog(logText: unknown): LogEvent[] {
  if (typeof logText !== 'string' || logText === '') return []
  const out: LogEvent[] = []
  for (const line of logText.split('\n')) {
    if (!line.includes('"type"')) continue
    try {
      const parsed: unknown = JSON.parse(line)
      if (isLogEvent(parsed)) out.push(parsed)
    } catch { /* 坏行跳过 */ }
  }
  return out
}
function askQuestionsOf(data: LogEventData | undefined): unknown[] {
  const obj = argsObjectOf(data?.arguments)
  const questions = obj?.questions
  return Array.isArray(questions) ? questions : []
}
function isGuardInjection(e: LogEvent | undefined): boolean {
  const content = e?.data?.content
  return (Array.isArray(content) ? content : [])
    .some(b => isTextBlock(b) && b.type === 'text' && typeof b.text === 'string' && b.text.replace(/^\uFEFF/, '').trimStart().startsWith('[guard:'))
}
/** Unicode Cf（格式）与零宽/不可见控制：不产生任何可见字形，但 JS `trim()` 不剥它们
 *  （U+200B 不是 White_Space）——真模型按「零对话文本」收尾时会用 U+200B 占位（BUG-511 实测）。 */
const INVISIBLE_FORMAT = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g
function visibleTextOf(text: unknown): string {
  return String(text).replace(INVISIBLE_FORMAT, '').trim()
}
/** 静默区文本的两类（BUG-508 项目裁定 2026-12-01：narration 与 interactive 分开判）。
 *  interactive = 向用户提问/要许可/等确认（继续阻断）；narration = 状态叙述（交付前必须为零的 MAJOR）。
 *  判型是**保守启发式**：拿不准时偏向 interactive（拦下来比放过去安全）；排除词只认明确的
 *  「等你的答复/请确认」类句式，不把「等待 subagent」这类状态句误判成交互。 */
const INTERACTIVE_RE = /[?？]|要不要|要不要我|是否(?:需要|要|可以|同意)|请确认|确认一下|请选择|需要我|等你(?:的|回复|答复|确认|决定|意见)|等您(?:的|回复|答复|确认|决定|意见)|您的(?:意见|决定|指示)|你的(?:意见|决定|指示)|许可|授权我|我可以(?:开始|继续|停|暂停)?吗|批准|同意吗|approve|shall i|do you want|would you like|please confirm|let me know/i
export function classifySilentText(text: string): 'interactive' | 'narration' {
  return INTERACTIVE_RE.test(text) ? 'interactive' : 'narration'
}
function textBlocksOf(e: LogEvent | undefined): { visible: string[]; invisibleOnly: number } {
  const messageContent = e?.data?.message?.content
  const content = Array.isArray(messageContent) ? messageContent : []
  const visible: string[] = []
  let invisibleOnly = 0
  for (const b of content) {
    if (!isTextBlock(b)) continue
    if (b.type !== 'text' || typeof b.text !== 'string' || b.text === '') continue
    const text = visibleTextOf(b.text)
    if (text === '') invisibleOnly += 1
    else visible.push(text)
  }
  return { visible, invisibleOnly }
}
/**
 * 单个 lead 会话日志的静默区判据。
 * @param {string} logText 会话日志全文（已解压）
 * @param {{ contract?: string | null }} [opts] 契约纪元（YYYY-MM-DD）；null = 不断代全判
 * @returns {{ status: 'JUDGED'|'PRE-CONTRACT'|'N/A', zoneStart: number|null, hitl2At: number|null,
 *            violations: Array<{ seq: number|null, turn: unknown, time: number|null, chars: number, excerpt: string, kind: 'interactive'|'narration' }>,
 *            interactive: number, narration: number,
 *            invisibleOnly: number, exemptTurns: number, created: string|null, detail: string }}
 */
export function silentZoneOfLog(
  logText: unknown,
  { contract = SILENT_ZONE_CONTRACT_DATE }: { contract?: string | null } = {},
): SilentZoneResult {
  const events = eventsOfLog(logText)
  if (events.length === 0) {
    return { status: 'N/A', zoneStart: null, hitl2At: null, violations: [], interactive: 0, narration: 0, invisibleOnly: 0, exemptTurns: 0, created: null, detail: '日志不可读或零事件' }
  }
  const header = events.find(e => e.type === 'session')
  const headerCreatedAt = header?.createdAt
  const createdMs = typeof headerCreatedAt === 'number' && Number.isFinite(headerCreatedAt) ? headerCreatedAt : null
  const created = createdMs === null ? null : toDateStr(new Date(createdMs))
  if (contract !== null && created !== null && created < contract) {
    return { status: 'PRE-CONTRACT', zoneStart: null, hitl2At: null, violations: [], interactive: 0, narration: 0, invisibleOnly: 0, exemptTurns: 0, created, detail: `会话创建于 ${created}（早于契约纪元 ${contract}）` }
  }
  let zoneStart: number | null = null
  let hasPlanCard = false
  for (let i = 0; i < events.length; i++) {
    const e = events[i]
    const data = e?.data
    if (e?.type !== 'tool/call' || data?.name !== 'ask_user_question') continue
    const questions = askQuestionsOf(data)
    if (questions.some(isPlanCardQuestion)) hasPlanCard = true
    if (askKindOf(argsObjectOf(data.arguments)) === 'hitl1' || questions.some(isPlanCardQuestion)) zoneStart = i
  }
  if (zoneStart === null) {
    return { status: 'N/A', zoneStart: null, hitl2At: null, violations: [], interactive: 0, narration: 0, invisibleOnly: 0, exemptTurns: 0, created: null, detail: '无 HITL1 签名卡 / 计划确认卡——静默区无对象（锚点缺席归 node-gate 门①，不越界双判）' }
  }
  let hitl2At: number | null = null
  for (let i = zoneStart + 1; i < events.length; i++) {
    const e = events[i]
    const data = e?.data
    if (e?.type !== 'tool/call' || data?.name !== 'ask_user_question') continue
    if (askKindOf(argsObjectOf(data.arguments)) === 'hitl2') { hitl2At = i; break }
  }
  // Goal A quick_factual（无计划卡）允许在此之前输出至多 1 条 ≤6 行 / ≤360 字的约束回读 narration（BUG-779）。
  let firstDispatchAt: number | null = null
  const dispatchEnd = hitl2At ?? events.length
  for (let i = zoneStart + 1; i < dispatchEnd; i++) {
    const e = events[i]
    if (e?.type === 'tool/call' && (e.data?.name === 'subagent' || e.data?.name === 'spawn_teammate')) {
      firstDispatchAt = i
      break
    }
  }
  const violations: SilentZoneViolation[] = []
  let interactive = 0
  let narration = 0
  let invisibleOnly = 0
  let currentTurn: number | null = null
  let preDispatchReadbackUsed = false
  const exemptTurns = new Set<number>()
  const isBoundedQuickFactualReadback = (visible: readonly string[], eventIndex: number): boolean => {
    if (hasPlanCard || firstDispatchAt === null || eventIndex >= firstDispatchAt || preDispatchReadbackUsed) return false
    if (visible.length !== 1) return false
    const single = visible[0] ?? ''
    if (classifySilentText(single) !== 'narration') return false
    const trimmed = single.trim()
    if (trimmed.length > 360) return false
    return trimmed.split(/\r?\n/).filter(line => line.trim() !== '').length <= 6
  }
  for (let i = 0; i < events.length; i++) {
    const e = events[i]
    const data = e?.data
    if (e?.type === 'turn/start' && data !== undefined && typeof data.turn === 'number') currentTurn = data.turn
    if (i > zoneStart
      && e?.type === 'user/message' && data?.source?.kind === 'user' && currentTurn !== null
      && !isGuardInjection(e)) exemptTurns.add(currentTurn)
    if (i <= zoneStart) continue
    if (hitl2At !== null && i >= hitl2At) break
    if (e?.type !== 'assistant/message') continue
    const turn = currentTurn
    const { visible, invisibleOnly: hidden } = textBlocksOf(e)
    if (turn !== null && exemptTurns.has(turn)) { invisibleOnly += hidden; continue }
    if (visible.length > 0 && isBoundedQuickFactualReadback(visible, i)) {
      preDispatchReadbackUsed = true
      invisibleOnly += hidden
      continue
    }
    invisibleOnly += hidden
    for (const text of visible) {
      violations.push({
        seq: typeof e.seq === 'number' ? e.seq : null,
        turn: data?.turn ?? null,
        time: eventTime(e),
        chars: text.length,
        excerpt: text.slice(0, 80),
        kind: classifySilentText(text),
      })
      if (violations.at(-1)?.kind === 'interactive') interactive += 1
      else narration += 1
    }
  }
  return {
    status: 'JUDGED',
    zoneStart,
    hitl2At,
    violations,
    interactive,
    narration,
    invisibleOnly,
    exemptTurns: exemptTurns.size,
    created,
    detail: `静默区 = 事件 ${zoneStart}→${hitl2At === null ? '日志尾' : String(hitl2At)}；真人消息豁免回合 ${exemptTurns.size} 个`
      + (invisibleOnly > 0 ? `；零宽占位 ${invisibleOnly} 条（不计可见文本）` : ''),
  }
}
type SessionLogLookup = (sessionsRoot: string, sessionId: string, scannedLogPath?: string) => string | null
interface SilentZoneAuditOptions {
  readLog?: SessionLogReader | undefined
  contract?: string | null | undefined
  readLogOf?: SessionLogLookup | undefined
  workspaceRoot?: string | null | undefined
}
export interface SilentZoneSessionAudit {
  sessionId: string
  status: SilentZoneResult['status']
  violations: SilentZoneViolation[]
  detail: string
  readable: boolean
}
export interface SilentZoneAuditResult {
  status: 'PASS' | 'RED' | 'MAJOR' | 'N/A' | 'PRE-CONTRACT' | 'UNATTESTED'
  detail: string
  sessions: SilentZoneSessionAudit[]
}
export function auditSilentZone(sessionsRoot: string, slug: string, opts: SilentZoneAuditOptions = {}): SilentZoneAuditResult {
  const { readLog = emptyOnUnreadableLogReader, contract = SILENT_ZONE_CONTRACT_DATE, readLogOf, workspaceRoot = null } = opts
  const bare = slug.replace(/^drt_/, '')
  const scan = scanWitnessLogs(sessionsRoot, bare, { readLog, workspaceRoot })
  if (scan.boundSessions.length === 0) {
    return {
      status: 'UNATTESTED',
      detail: scan.logs === 0
        ? '会话语料缺席——静默区无证据（无证据 ≠ 通过）'
        : `会话语料在场（${scan.logs} 份），但无绑定本 bundle 的 lead 会话——静默区无归属（跨 run 会话不作证）`,
      sessions: [],
    }
  }
  const readOne = readLogOf ?? defaultReadLogOf(readLog)
  const sessions: SilentZoneSessionAudit[] = []
  let judged = 0
  let violations = 0
  let interactive = 0
  let narration = 0
  let invisibleOnly = 0
  let zoneless = 0
  let preContract = 0
  let unreadable = 0
  for (const { sessionId, logPath } of scan.boundSessions) {
    const logText = readOne(sessionsRoot, sessionId, logPath)
    const unread = logText === null || logText === ''
    const r: SilentZoneResult = unread
      ? { status: 'N/A', zoneStart: null, hitl2At: null, violations: [], interactive: 0, narration: 0, invisibleOnly: 0, exemptTurns: 0, created: null, detail: '绑定会话日志不可读——按无证据处理，不静默放行' }
      : silentZoneOfLog(logText, { contract })
    sessions.push({ sessionId, status: r.status, violations: r.violations, detail: r.detail, readable: !unread })
    if (unread) { unreadable++; continue }
    if (r.status === 'JUDGED') {
      judged++
      violations += r.violations.length
      interactive += r.interactive
      narration += r.narration
      invisibleOnly += r.invisibleOnly
    }
    else if (r.status === 'PRE-CONTRACT') preContract++
    else zoneless++
  }
  if (unreadable > 0) return { status: 'UNATTESTED', detail: `绑定 lead 会话 ${unreadable} 个日志不可读——静默区审计无证据（无证据 ≠ 通过）`, sessions }
  if (judged === 0 && preContract > 0) {
    return { status: 'PRE-CONTRACT', detail: `绑定 lead 会话 ${sessions.length} 个，全部创建于契约纪元（${contract}）之前——历史不追改，如实报告不计红`, sessions }
  }
  if (judged === 0 && zoneless > 0) {
    return { status: 'N/A', detail: `绑定 lead 会话 ${sessions.length} 个，均无 HITL1/计划确认卡锚点——静默区无对象（锚点缺席归 node-gate 门①）`, sessions }
  }
  if (judged === 0) {
    return { status: 'UNATTESTED', detail: '绑定 lead 会话无静默区判据对象——不静默放行', sessions }
  }
  if (violations > 0) {
    const first = sessions.find(s => s.violations.length > 0)?.violations[0]
    // BUG-508 项目裁定：interactive（提问/要许可）继续阻断（RED）；纯 narration（状态叙述）
    const status = interactive > 0 ? 'RED' : 'MAJOR'
    return {
      status,
      detail: `静默区可见文本 ${violations} 条（interactive ${interactive} / narration ${narration}；合同要求 0）`
        + `——绑定 lead 会话 ${sessions.length} 个、判据内 ${judged} 个；首例：${first === undefined ? '（见会话明细）' : first.excerpt}`,
      sessions,
    }
  }
  return { status: 'PASS', detail: `绑定 lead 会话 ${sessions.length} 个（判据内 ${judged} 个，断代豁免 ${preContract} 个）——静默区可见文本 0 条`
    + (invisibleOnly > 0 ? `（零宽占位 ${invisibleOnly} 条不计）` : ''), sessions }
}
function defaultReadLogOf(readLog: SessionLogReader): SessionLogLookup {
  return (sessionsRoot: string, sessionId: string, scannedLogPath?: string): string | null => {
    if (typeof readLog !== 'function') return null
    const dir = findSessionDir(sessionsRoot, sessionId)
    const logPath = dir === null
      ? (typeof scannedLogPath === 'string' && scannedLogPath !== '' ? scannedLogPath : null)
      : resolveSessionLog(dir)
    return logPath === null ? null : readLog(logPath)
  }
}
