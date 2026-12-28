// silent-zone-core.ts — 静默区播报审计判据核（keyless 纯逻辑，tests 消费；CLI 壳 = checks/run-gates/silent-zone-audit.ts）。
//
// 为什么存在（BUG-491）：研究手册「两点交互」纪律（content/manual.md §交互纪律：两点之间不问、
// 不汇报进度、不等确认）自始对 lead 生效，但 2026-11-30 真实 run `drt_gaming-gpu-flagship-pick`
// 取证：静默区内**每个**回合末尾都带一条用户可见进度播报（wait_agent 有界等待耗尽后回合必须
// 收尾，模型默认以播报收尾；每个后台 subagent 完成通知唤醒的新回合同样以播报收尾）。存量标定
// （runtime/bug491-calibrate.mjs，2026-12-01）= 13/260 个 lead 会话带静默区可见文本——纪律只住
// 散文时没有任何机械面。本核把卡上红谓词升格为常驻审计：
//
//   静默区   = 末次 HITL1 签名卡（research_type 判型）或计划确认卡（按计划开跑标记）ask 之后、
//              首次 HITL2 ask（或日志尾）之前——两段卡谁后谁定起点（quick_factual 无计划卡，
//              三问卡即起点；HITL1 问答期文本在区外）；
//   违约     = 区间内 assistant 用户可见文本块（message.content.type='text'，剥 Unicode Cf
//              格式符〔零宽空格/ZWJ/软连字符/bidi 控制等〕后仍非空白；reasoning/tool-call 不算）；
//              只含不可见占位符的 text 块如实计数为「零宽占位」但不算可见播报（BUG-511）。
//   豁免     = 消费真人消息的回合内的文本——手册「用户主动发消息时直接回答」。豁免基准
//              （真实边界校准：两例假绿形态均在 BUG-491 会话实抓）：
//              ① 消息须在**区内**（静默区起点之后）——kickoff 问题在区外、由 HITL 卡作答，
//                同回合区内段的播报不因它豁免（实抓：turn 1 的 23:19 播报被误豁免）；
//              ② 排除 `[guard:` 前缀的机器护栏注入（pack src/guards 注册格式，非用户发言，
//                source.kind 也是 'user'）——它不作答话豁免（实抓：turn 4 播报被 guard 注入吞掉）；
//              ③ 豁免按**整回合**计（直接答完同回合的后续文本不再逐块语义区分——误放行方向）。
//   断代     = 会话创建日早于 SILENT_ZONE_CONTRACT_DATE → PRE-CONTRACT 如实报告不计红
//              （run bundle / 会话日志是交付记录，不追改历史；存量 13 会话标定即此断代依据
//              ——先标定后立门）。contract:null（--require）= 不断代全判。
//
// 判据单一正本（不另立第二套语义）：HITL1/HITL2 判型 = pack `askKindOf`（结构化 id 优先）；
// 计划确认卡 = `plan-card.ts` 的 `isPlanCardQuestion`（委托 `classifyHitlCard === 'hitl1_plan'`）；绑定会话 =
// `node-gate-session-gates.scanWitnessLogs` 的 boundSessions（bundle 不记会话 id，反查唯一谓词；
// 跨 run 会话不为本 run 作证）。
//
// 已知边界（v1 不发明口径，收紧留待新证据开新卡引用本卡）：
//   · 首次 HITL2 ask 之后的 rerun（补研究）阶段不在区内——卡上红谓词即止于 HITL2；
//   · 豁免整回合计：同回合「答用户 + 顺带播报」不逐块区分（误放行方向，非误拦方向）；
//   · 会话头部 createdAt 缺席/非法 = 不断代直接判（可定日期而不定 = 逃逸口）。
import { askKindOf } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { argsObjectOf } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import type { SessionLogReader } from '../shared/node-gate-session-gates.ts'
import { emptyOnUnreadableLogReader, scanWitnessLogs } from '../shared/node-gate-session-gates.ts'
import { isPlanCardQuestion } from '../shared/plan-card.ts'
import { findSessionDir, resolveSessionLog } from '../shared/session-log.ts'
import { toDateStr } from './schema-scan-core.ts'
import { isRecord } from '../shared/unknown-readers.ts'

/** 契约纪元：本判据机械化落地日（此前纪律是散文，此后 lead skill 同日改写为可执行禁令）。 */
export const SILENT_ZONE_CONTRACT_DATE = '2026-12-01'

/** 事件 data 面（会话日志 JSON 不可信：只声明本判据读到的字段，全部可选）。 */
interface LogEventData {
  name?: string
  arguments?: unknown
  turn?: number
  source?: { kind?: string }
  content?: unknown[]
  message?: { content?: unknown[] }
}

/** 一条会话日志事件（数组序 = 事件序）。 */
interface LogEvent {
  type?: string
  seq?: number
  time?: number
  createdAt?: number
  data?: LogEventData
}

/** assistant text 块（形状守卫；非对象一律不算块）。 */
interface TextBlock {
  type?: string
  text?: string
}

function isTextBlock(value: unknown): value is TextBlock {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** JSON 行 → 事件：`JSON.parse` 的 any 在边界收成 `unknown`，验形后才交出 `LogEvent`
 *  （只验本判据消费的标量字段；`data` 内部字段在各使用点各自验形）。 */
function isLogEvent(value: unknown): value is LogEvent {
  if (!isRecord(value)) return false
  if (value.type !== undefined && typeof value.type !== 'string') return false
  if (value.seq !== undefined && typeof value.seq !== 'number') return false
  if (value.time !== undefined && typeof value.time !== 'number') return false
  if (value.createdAt !== undefined && typeof value.createdAt !== 'number') return false
  if (value.data !== undefined && !isRecord(value.data)) return false
  return true
}

/** 静默区违约条目（一条可见文本块）。 */
export interface SilentZoneViolation {
  seq: number | null
  turn: unknown
  time: number | null
  chars: number
  excerpt: string
  kind: 'interactive' | 'narration'
}

/** 单会话静默区判据结果。 */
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

/** 解析日志全文为事件数组（坏行跳过不炸；单遍）。 */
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

/** ask_user_question 的 questions 载荷（畸形 → 空数组，判型哨兵自会兜底）。 */
function askQuestionsOf(data: LogEventData | undefined): unknown[] {
  const obj = argsObjectOf(data?.arguments)
  const questions = obj?.questions
  return Array.isArray(questions) ? questions : []
}

/** pack src/guards 的机器护栏注入（`[guard:<name>]` 前缀 = 注册格式合同；source.kind 也是 'user'，
 *  但不是用户发言——不构成「直接回答」豁免基准）。 */
function isGuardInjection(e: LogEvent | undefined): boolean {
  const content = e?.data?.content
  return (Array.isArray(content) ? content : [])
    .some(b => isTextBlock(b) && b.type === 'text' && typeof b.text === 'string' && b.text.replace(/^\uFEFF/, '').trimStart().startsWith('[guard:'))
}

/** Unicode Cf（格式）与零宽/不可见控制：不产生任何可见字形，但 JS `trim()` 不剥它们
 *  （U+200B 不是 White_Space）——真模型按「零对话文本」收尾时会用 U+200B 占位（BUG-511 实测）。 */
const INVISIBLE_FORMAT = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g

/** 去掉不可见格式符后的可见文本（ZWJ/ZWSP 剥掉后 emoji 主体与正文仍在）。 */
function visibleTextOf(text: unknown): string {
  return String(text).replace(INVISIBLE_FORMAT, '').trim()
}

/** 静默区文本的两类（BUG-508 项目裁定 2026-12-01：narration 与 interactive 分开判）。
 *  interactive = 向用户提问/要许可/等确认（继续阻断）；narration = 状态叙述（交付前必须为零的 MAJOR）。
 *  判型是**保守启发式**：拿不准时偏向 interactive（拦下来比放过去安全）；排除词只认明确的
 *  「等你的答复/请确认」类句式，不把「等待 subagent」这类状态句误判成交互。 */
const INTERACTIVE_RE = /[?？]|要不要|要不要我|是否(?:需要|要|可以|同意)|请确认|确认一下|请选择|需要我|等你(?:的|回复|答复|确认|决定|意见)|等您(?:的|回复|答复|确认|决定|意见)|您的(?:意见|决定|指示)|你的(?:意见|决定|指示)|许可|授权我|我可以(?:开始|继续|停|暂停)?吗|批准|同意吗|approve|shall i|do you want|would you like|please confirm|let me know/i

/** 按是否向用户提问/要许可给可见文本分类（interactive 继续阻断；narration 记 MAJOR）。 */
export function classifySilentText(text: string): 'interactive' | 'narration' {
  return INTERACTIVE_RE.test(text) ? 'interactive' : 'narration'
}

/** assistant 文本块分两类：可见（剥 Cf 后非空）与仅零宽占位（原始非空但剥完为空）。 */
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
  // 断代：会话头部 createdAt（无头部/非法 → 不断代直接判，见头注）。
  const header = events.find(e => e.type === 'session')
  const headerCreatedAt = header?.createdAt
  const createdMs = typeof headerCreatedAt === 'number' && Number.isFinite(headerCreatedAt) ? headerCreatedAt : null
  const created = createdMs === null ? null : toDateStr(new Date(createdMs))
  if (contract !== null && created !== null && created < contract) {
    return { status: 'PRE-CONTRACT', zoneStart: null, hitl2At: null, violations: [], interactive: 0, narration: 0, invisibleOnly: 0, exemptTurns: 0, created, detail: `会话创建于 ${created}（早于契约纪元 ${contract}）` }
  }
  // 静默区起点：末次 HITL1 签名卡或计划确认卡 ask（事件序 = 数组序；两段卡谁后谁定）。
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
  // 终点：起点之后首次 HITL2 ask（无则日志尾）。
  let hitl2At: number | null = null
  for (let i = zoneStart + 1; i < events.length; i++) {
    const e = events[i]
    const data = e?.data
    if (e?.type !== 'tool/call' || data?.name !== 'ask_user_question') continue
    if (askKindOf(argsObjectOf(data.arguments)) === 'hitl2') { hitl2At = i; break }
  }
  // 首个 worker/subagent 派工点（严格在静默区起点之后、HITL2 之前）：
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
  // 豁免：区内真人消息（source.kind='user' 且非 [guard: 机器注入）所在回合——「直接回答」；
  // 区外消息（kickoff 由 HITL 卡作答）不豁免（见头注豁免基准①②）。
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

/** 按会话 id 取日志全文（`scannedLogPath` = scanWitnessLogs 扫到的路径，单层目录回落用）。 */
type SessionLogLookup = (sessionsRoot: string, sessionId: string, scannedLogPath?: string) => string | null

/** `auditSilentZone` 的注入项：readLog = 走查 reader（zstd 解压由壳注入）；readLogOf = 按会话 id 取日志。 */
interface SilentZoneAuditOptions {
  readLog?: SessionLogReader | undefined
  contract?: string | null | undefined
  readLogOf?: SessionLogLookup | undefined
  workspaceRoot?: string | null | undefined
}

/** 单会话审计明细（聚合结果的一行）。 */
export interface SilentZoneSessionAudit {
  sessionId: string
  status: SilentZoneResult['status']
  violations: SilentZoneViolation[]
  detail: string
  readable: boolean
}

/** 聚合审计结果。 */
export interface SilentZoneAuditResult {
  status: 'PASS' | 'RED' | 'MAJOR' | 'N/A' | 'PRE-CONTRACT' | 'UNATTESTED'
  detail: string
  sessions: SilentZoneSessionAudit[]
}

/**
 * 聚合审计：绑定本 bundle 的全部 lead 会话逐个过静默区判据。
 * @param sessionsRoot 会话根（$DSH_HOME/sessions）
 * @param slug bundle 名（drt_<slug> 或裸 slug）
 * @param opts readLogOf 缺省用 session-log 正本。
 * @returns `{ status, detail, sessions }`（status 含 PASS/RED/MAJOR/N/A/PRE-CONTRACT/UNATTESTED）。
 */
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
  // 聚合口径：日志不可读 → UNATTESTED（无证据 ≠ 通过）；有判据会话 → 违约计红；
  // 全部断代 → PRE-CONTRACT；仅无对象 → N/A（锚点缺席归 node-gate 门①，不越界双判）。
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
    // 记 MAJOR——仍是「交付前必须为零」，CLI 同 exit 1，只是严重级可分辨。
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

/** 缺省 readLogOf：session-log 正本（findSessionDir + resolveSessionLog）定位，
 *  单层 --sessions 目录（<sessionsRoot>/<sessionId>/session.jsonl）回落 scanWitnessLogs 扫到的 logPath，readLog 读内容。 */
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
