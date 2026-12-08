#!/usr/bin/env node
// 维护面：show（只读投影/诊断/取证；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：run 盯场：谓词化状态判定（HITL-PENDING / RUN-SETTLED；超时自报）
// 何时跑：run 挂起/等 HITL/落定不明；要盯某会话状态时
// 档位：keyless（只读会话日志；先 source tools/env.sh 更稳）
// 判据：不适用（show：输出状态投影，不判 PASS/FAIL）
// 不证明：run 内容质量与交付合格；交付门是 judge（run-accept）
// probes/analyze/watch-run.ts — run 盯场件（RFC run-ops-self-diagnosis）。谓词 =
// checks/lib/shared/run-state.ts（事件形状，非字符串 grep）。
//
// 退出码：0 = HITL-PENDING 或 RUN-SETTLED（stdout `STATE:` 行自报是哪个）；1 = 超时；2 = 用法错。
// 用法：node --import tsx/esm probes/analyze/watch-run.ts <session-id> [--interval 20] [--timeout-min 90]
//         [--group <组名子串>]
//   --group 覆盖缺省 research-workspace 组（组过滤盲区逃生口：盯冒烟/自测会话组如
//   dev-smoke-workspace；无命中 fail-loud 列在场组）。
//   （会话根 = $DSH_HOME，缺省回退本仓 runtime/harness-home；显式 source tools/env.sh 更稳）
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runStateOf, eventsRegressed, leadHitlCandidate } from '../../checks/lib/shared/run-state.ts'
import { findGroup, findSessionDir, researchWorkspaceGroup, resolveSessionLog } from '../../checks/lib/shared/session-log.ts'
import { readSessionEvents } from '../../checks/lib/shared/run-state.ts'
import { workspaceRoot } from '../../checks/lib/shared/workspace-root.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const SID = process.argv[2]
const num = (name: string, dflt: number): number => {
  const i = process.argv.indexOf(`--${name}`)
  return i !== -1 ? Number(process.argv[i + 1]) : dflt
}
const INTERVAL_S = num('interval', 20)
const TIMEOUT_MIN = num('timeout-min', 90)
const GROUP_ARG: string | null = (() => {
  const i = process.argv.indexOf('--group')
  const value = i !== -1 ? process.argv[i + 1] : undefined
  return value ?? null
})()
const WORKSPACE = workspaceRoot({ argv: process.argv.slice(2), env: process.env, defaultRoot: join(ROOT, 'research-workspace') })

if (!SID || !/^[\w-]+$/.test(SID)) {
  console.error('watch-run: 用法 node --import tsx/esm probes/analyze/watch-run.ts <session-id> [--interval 20] [--timeout-min 90] [--group <组名子串>]')
  process.exit(2)
}
const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : join(ROOT, 'runtime', 'harness-home')
const sessionsRoot = join(home, 'sessions')
const group = GROUP_ARG === null ? researchWorkspaceGroup(sessionsRoot, WORKSPACE.root) : findGroup(sessionsRoot, GROUP_ARG)
if (group === undefined) {
  const groups = existsSync(sessionsRoot) ? readdirSync(sessionsRoot) : []
  console.error(`watch-run: 无命中会话组（workspace=${WORKSPACE.root}，--group=${GROUP_ARG ?? '(auto)'}；根 ${sessionsRoot}；在场组：${groups.join('、') || '（空）'}）——用 --group 指定子串（如 dev-smoke-workspace / runtime-smoke-workspace），或先 source tools/env.sh`)
  process.exit(2)
}
const logPath = resolveSessionLog(join(sessionsRoot, group, SID))
if (logPath === null) {
  console.error(`watch-run: 找不到会话日志（组 ${group} 下无 ${SID} 的 canonical 日志）——先 source tools/env.sh 并核对 session id`)
  process.exit(2)
}
const wsRoot = WORKSPACE.root
// 子代理活动只住子会话日志（父日志仅有 subagent/catalog）；读不到 = 未知，不判 settled。
const readChildEvents = (childId: string): unknown[] | null => {
  const dir = findSessionDir(sessionsRoot, childId)
  if (dir === null) return null
  const childLog = resolveSessionLog(dir)
  if (childLog === null) return null
  const { readable, events } = readSessionEvents(childLog)
  return readable ? events : null
}

const deadline = Date.now() + TIMEOUT_MIN * 60 * 1000
let last = ''
let prevEvents: number | null = null
while (Date.now() < deadline) {
  await new Promise(r => setTimeout(r, INTERVAL_S * 1000))
  const s = runStateOf({ logPath, wsRoot, readChildEvents })
  if (s.health?.stalled) console.log(`watch-run: STALLED——最后活动 ${Math.round((s.health.quietMs ?? 0) / 60000)} 分钟前；最后回合错误：${s.health.lastTurnError}`)
  // 日志回退检测（BUG-007 自救面）：同会话事件数变小 = 日志丢尾，此后一切盘侧谓词
  // （hitlPending/runSettled）都建立在残缺地基上——fail-loud 退出，不带着假象盯场。
  if (eventsRegressed(prevEvents, s.readable ? s.events : null)) {
    console.log(`STATE: LOG-REGRESSION（事件数 ${prevEvents} → ${s.events}——通道死亡丢尾，盘侧谓词失效；正本 = bugs/BUG-007 卡）`)
    process.exit(1)
  }
  if (s.readable) prevEvents = s.events
  const line = JSON.stringify(s)
  if (line !== last) {
    console.log(`${new Date().toISOString().slice(11, 19)} ${line}`)
    last = line
    // 选卡面纪律（审计 P3 件⑨ + 2026-10-21 维度6 件②）：HITL 挂起谓词只对 lead 有意义——
    // 盯到非 lead 会话或 teammate 会话显性提示一次（不硬退：观察面允许盯任意会话，但操作者
    // 必须知道谓词语义不同）。teammate 判据 = 首事件 origin=subagent（agentPreset 继承
    // "lead" 对 teammate 不表身份，只读 preset 时本提醒对 teammate 永不触发——恒假已修）。
    if (s.teammate === true) {
      console.error('watch-run: ⚠ 盯的是 teammate 会话（首事件 origin=subagent）——agentPreset 继承 lead persona 不表身份，hitlPending 不构成停靠信号（lead 的卡才需要操作侧接手）')
    } else if (s.preset !== undefined && s.preset !== null && s.preset !== 'lead') {
      console.error(`watch-run: ⚠ 盯的是 ${s.preset} 会话——hitlPending 对非 lead 会话不构成 HITL 停靠信号（lead 的卡才需要操作侧接手）`)
    }
  }
  if (leadHitlCandidate(s)) {
    // 等待时长（G-24）：ask 事件自带 time，runStateOf 已算好；给操作侧"卡了多久"的判据，
    // 但 STATE 行保持原样（下游按精确行解析）。
    if (typeof s.hitlAgeMs === 'number') console.log(`STATE-NOTE: HITL 已等待 ${Math.round(s.hitlAgeMs / 60000)} 分钟（hitlAgeMs=${s.hitlAgeMs}）`)
    console.log('STATE: HITL-PENDING')
    process.exit(0)
  }
  if (s.runSettled === true) {
    console.log(`STATE: RUN-SETTLED${s.presentCalls === 0 ? '（⚠ present 声明缺席——偏差，需记档）' : ''}`)
    process.exit(0)
  }
}
// 超时不是"没跑完"的同义词：D28 下 runStateOf 跨三操作桶找绑定 bundle 的 final；
// 若仍超时，先查日志回退/绑定（不再把 archive 当成“final 恒 false”）。
console.log('STATE: TIMEOUT（先查日志回退与会话绑定；归档/停放不再是“final 恒 false”的原因——D28）')
process.exit(1)
