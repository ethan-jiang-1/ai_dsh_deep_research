#!/usr/bin/env node
// 维护面：show（只读投影/诊断/取证；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：会话事件尾部：按 id/标题看「刚才发生了什么」（tool/call、turn/end 摘要）
// 何时跑：agent 需要会话时间线；诊断第一步（除会话 id 之外的事实）
// 档位：keyless（读会话日志）
// 判据：不适用（show；exit 1 = 标题歧义，不是裁决）
// 不证明：事件语义正确性与交付合格；只投影日志已有事实
// session-events.ts — 会话日志的 agent 观察入口：按 id/标题选中会话，打印尾部事件摘要。
//
// 为什么存在（2026-10-20 审计 P0-4）：日志数据源（zstd 多帧 + session-log.ts）很强，但 agent
// 没有"看这个会话刚才发生了什么"的统一入口——watch-run 只打状态 JSON，stream-diagnostics 只看
// 流失败，run-dashboard 是给人看的 HTML；要按 tool/call、turn/end 看只能临时写 node -e。
// 本壳复用唯一解码正本（session-log.ts）与纯摘要/筛选核（session-events-core.ts）。
//
// 用法：node --import tsx/esm probes/analyze/session-events.ts <session-id|标题子串>
//         [--tail N] [--type <type 子串>] [--grep <原文子串>] [--json] [--sessions <dir>] [--group <组名子串>] [--stuck-after <分钟>]
//   --tail 0 = 全部（默认 30）；--json = 原始事件逐行 JSON（不再摘要）。
//   --group 覆盖缺省 research-workspace 组（组过滤盲区逃生口：冒烟/自测会话组如
//   dev-smoke-workspace 也读得到；无命中 fail-loud 列在场组）。
// 退出码：0 = 打印；1 = 标题歧义（列出候选）；2 = 用法/前置/日志不可读。
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findGroup, sessionLogsInGroup, readSessionEvents } from '../../checks/lib/shared/session-log.ts'
import { defaultGroupSubstring } from '../../checks/lib/shared/workspace-root.ts'
import { sessionTitleOf } from '../../checks/lib/shared/run-state.ts'
import { filterEvents, tailEvents, formatEventLine, readableTitle, stuckOf } from '../../checks/lib/analyze/session-events-core.ts'

/** 原始事件字段的展示面：unknown → 显式序列化（对象走 JSON.stringify，不落 `[object Object]`）。 */
function displayField(value: unknown, fallback: string): string {
  if (value === null || value === undefined) return fallback
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (typeof value === 'object') return JSON.stringify(value)
  return fallback
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const argv = process.argv.slice(2)
/** 组内一条会话日志（`sessionLogsInGroup` 的行：会话 id + 日志绝对路径）。 */
interface SessionLogEntry {
  sessionId: string
  logPath: string
}

/** 取 `--name <value>`；未给或值缺席 → fallback（值缺席不算命中）。 */
function opt(name: string): string | undefined
function opt(name: string, fallback: string): string
function opt(name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback
}
const flag = (name: string): boolean => argv.includes(name)
const target = argv.find(a => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--sessions'
  && argv[argv.indexOf(a) - 1] !== '--tail' && argv[argv.indexOf(a) - 1] !== '--type'
  && argv[argv.indexOf(a) - 1] !== '--grep' && argv[argv.indexOf(a) - 1] !== '--group'
  && argv[argv.indexOf(a) - 1] !== '--stuck-after')

if (target === undefined || flag('--help')) {
  console.error('session-events: 用法 node --import tsx/esm probes/analyze/session-events.ts <session-id|标题子串> [--tail N] [--type <子串>] [--grep <子串>] [--json] [--sessions <dir>] [--group <组名子串>]')
  process.exit(2)
}
const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : join(ROOT, 'runtime', 'harness-home')
const sessionsRoot = resolve(opt('--sessions', join(home, 'sessions')))
const groupSub = opt('--group', defaultGroupSubstring() ?? 'research-workspace')
const group = findGroup(sessionsRoot, groupSub)
if (group === undefined) {
  const groups = existsSync(sessionsRoot) ? readdirSync(sessionsRoot) : []
  console.error(`session-events: --group ${groupSub} 无命中会话组（根 ${sessionsRoot}；在场组：${groups.join('、') || '（空）'}）——换子串（如 dev-smoke-workspace / runtime-smoke-workspace），或 --sessions 指到正确根`)
  process.exit(2)
}
const logs: SessionLogEntry[] = sessionLogsInGroup(join(sessionsRoot, group))
if (logs.length === 0) {
  console.error('session-events: 会话组里没有可读日志')
  process.exit(2)
}

let selected: SessionLogEntry | undefined = logs.find(entry => entry.sessionId === target)
let matchedTitle: string | null = null
if (selected === undefined) {
  const matches: Array<{ entry: SessionLogEntry, title: string | null, events: unknown[] }> = []
  for (const entry of logs) {
    const { readable, events } = readSessionEvents(entry.logPath)
    if (!readable) continue
    const title = sessionTitleOf(events)
    if (title !== null && title.includes(target)) matches.push({ entry, title, events })
  }
  const first = matches[0]
  if (first === undefined) {
    console.error(`session-events: 找不到会话「${target}」（id 或标题子串）——最近 ${logs.length} 个会话可试：${logs.slice(0, 8).map(e => e.sessionId.slice(0, 18)).join(' ')}`)
    process.exit(2)
  }
  if (matches.length > 1) {
    console.error(`session-events: 标题「${target}」匹配 ${matches.length} 个会话——请用 session id 或更长的标题：`)
    for (const m of matches) console.error(`  ${m.entry.sessionId}  ${m.title}`)
    process.exit(1)
  }
  selected = first.entry
  matchedTitle = first.title
}

const { readable, events } = readSessionEvents(selected.logPath)
if (!readable) {
  console.error(`session-events: 日志不可读（坏帧/读失败）：${selected.logPath}`)
  process.exit(2)
}
const title = (() => {
  const raw = matchedTitle ?? sessionTitleOf(events)
  if (raw === null || readableTitle(raw) === '') return '(无标题)'
  return readableTitle(raw)
})()
const type = opt('--type')
const grep = opt('--grep')
const tail = Number(opt('--tail', '30'))
const filters: { type?: string, grep?: string } = {}
if (type !== undefined) filters.type = type
if (grep !== undefined) filters.grep = grep
const filtered = tailEvents(filterEvents(events, filters), tail)
console.log(`session ${selected.sessionId}  「${title}」  events=${events.length}  showing=${filtered.length}${type ? `  type~=${type}` : ''}${grep ? `  grep=${grep}` : ''}`)
if (flag('--json')) {
  for (const event of filtered) console.log(JSON.stringify(event))
} else {
  for (const event of filtered) console.log(formatEventLine(event))
  const stuckAfter = Number(opt('--stuck-after', ''))
  if (Number.isFinite(stuckAfter) && stuckAfter > 0) {
    const verdict = stuckOf(events, Date.now(), stuckAfter * 60_000)
    const idleMin = Math.round(verdict.idleMs / 60_000)
    console.log(verdict.stuck
      ? `STUCK: turn ${displayField(verdict.openTurn, '?')} 静默 ${idleMin} 分钟（末事件 ${displayField(verdict.lastType, '无')}）——HITL 挂起也会是 open turn，先看 ask/pending 再判死`
      : `NOT-STUCK: ${verdict.reason}（静默 ${idleMin} 分钟，末事件 ${displayField(verdict.lastType, '无')}）`)
  }
}
process.exit(0)
