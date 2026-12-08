#!/usr/bin/env node
// 维护面：show（只读投影/诊断/取证；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：上游流错误（回合被终结）的跨场分布投影
// 何时跑：BUG-022 类复发时数它；需要跨场而非单场分布
// 档位：keyless（须先 source tools/env.sh）
// 判据：不适用（show：有无错误不是本工具判据）
// 不证明：单场归因（= stream-diagnostics）
// provider-error-stats —— 上游流错误（回合被终结）的**跨场分布投影**（只读；观察层）。
//
// 为什么存在：BUG-022 的缺陷在上游（vendor 只读、本仓修不了），本仓能做的三件里两件是"可复跑"——
// ①数它（本件）②恢复它（`tools/channel/run-kickoff.ts --session`）。没有本件，复发时又得从零写正则猜
// （作者第一版就把 JSON 键序写死 → 全库零命中，白查一轮）。
//
// 判据（"一次事故 = 一个被错误终结的回合"）与抽取**不在这里**：唯一语义源 =
// `checks/lib/analyze/provider-errors.ts`（消费方 = 本件与 keyless 契约测试）。缺陷记录 = BUG-022。
//
// 用法：source tools/env.sh && node probes/analyze/provider-error-stats.ts [--days 30] [--group <子串>] [--json]
// 退出码：0 = 正常输出（有没有错不是本工具的判据）/ 2 = 用法或前置错
import { join, resolve } from 'node:path'
import { readSessionText, sessionLogsSince } from '../../checks/lib/shared/session-log.ts'
import { defaultGroupSubstring } from '../../checks/lib/shared/workspace-root.ts'
import { turnEndErrorsOf, tallyTurnEndErrors, retryEventsOf, type TurnEndError, type RetryEvent } from '../../checks/lib/analyze/provider-errors.ts'

const arg = (name: string, fallback: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
};
const DAYS = Number(arg('days', '30'))
const GROUP = arg('group', defaultGroupSubstring() ?? 'research-workspace')
const JSON_OUT = process.argv.includes('--json')

const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (home === null) {
  console.error('provider-error-stats: 未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑')
  process.exit(2)
}
const sessionsRoot = join(home, 'sessions')

const perSession: Array<{ sessionId: string, when: string, errors: TurnEndError[] }> = []
const unreadable: string[] = []
const allRetries: Array<RetryEvent & { sessionId: string, when: string }> = []
// exactOptionalPropertyTypes：`group` 缺省（flag 无值）时按“不筛”处理，与旧行为一致。
const sinceOpts: { days?: number, group?: string } = { days: DAYS }
if (GROUP !== undefined) sinceOpts.group = GROUP
for (const { sessionId, logPath, mtimeMs } of sessionLogsSince(sessionsRoot, sinceOpts)) {
  const text = readSessionText(logPath)
  // 不可读 ≠ 无错误：坏帧显式记档（偏"数据缺失"方向，不静默当 0 次）
  if (text === null) { unreadable.push(sessionId); continue }
  const errors = turnEndErrorsOf(text)
  const when = new Date(mtimeMs).toISOString().slice(0, 16).replace('T', ' ')
  if (errors.length > 0) perSession.push({ sessionId, when, errors })
  // 重试事件 = "缓解是否真在拦截"的直接证据（某码出现在这里 = 它被重试了）
  allRetries.push(...retryEventsOf(text).map(r => ({ ...r, sessionId, when })))
}
const all = perSession.flatMap(s => s.errors)
const tally = tallyTurnEndErrors(all)
const retryTally = tallyTurnEndErrors(allRetries)

if (JSON_OUT) {
  console.log(JSON.stringify({ root: sessionsRoot, sessions: perSession.length, total: all.length, tally, retries: { total: allRetries.length, tally: retryTally }, perSession, unreadable }, null, 1))
} else {
  console.log(`provider-error-stats: 近 ${DAYS} 天 · 组含 "${GROUP}" → 命中 ${perSession.length} 个会话 / ${all.length} 次「回合被错误终结」（root=${sessionsRoot}）`)
  for (const s of perSession.sort((a, b) => (a.when < b.when ? 1 : -1))) {
    console.log(`  ${s.when}  ${s.sessionId.slice(0, 26)}  错误 ${s.errors.length} 次  首因=${s.errors[0]?.code ?? '?'}`)
  }
  if (tally.length > 0) {
    console.log('终局（turn/end error；code: message → 次数）：')
    for (const t of tally) console.log(`  ×${String(t.count).padStart(3)}  ${t.key.slice(0, 110)}`)
  } else {
    console.log('（窗口内无终局命中——防空语料，显式报出而非静默 0）')
  }
  console.log(`请求重试（llm/retry）：共 ${allRetries.length} 次`)
  for (const t of retryTally) console.log(`  ×${String(t.count).padStart(3)}  ${t.key.slice(0, 110)}`)
  // 判读行：把"重试 vs 终局"两者并列，直接回答"缓解有没有在拦截"
  const retriedCodes = new Set(retryTally.map(t => t.key.split(':')[0]))
  const terminalOnly = tally.map(t => t.key.split(':')[0]).filter(c => !retriedCodes.has(c))
  console.log(terminalOnly.length > 0
    ? `判读：**只有终局、从未出现重试**的码 = ${[...new Set(terminalOnly)].join('、')}——不在可重试集（或重试耗尽）`
    : '判读：窗口内每个终局码都出现过重试——没有"一次即死"的码')
  console.log('（某码出现在"请求重试"里 = 它已被拦截；这就是 MALFORMED_RESPONSE 缓解生效的判据）')
  if (unreadable.length > 0) console.log(`⚠ 日志不可读 ${unreadable.length} 份（坏帧/读失败，已排除在统计外）：${unreadable.slice(0, 5).join('、')}`)
  console.log('恢复程序与缺陷记录 = _backlog/_archived/suspended_bugs/BUG-022-provider-stream-malformed-turn-kill.md'
    + '（恢复工具 = tools/channel/run-kickoff.ts --session，自带送达对账）。')
}
process.exit(0)
