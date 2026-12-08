#!/usr/bin/env node
// 维护面：show（只读投影/诊断/取证；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：流失败归因诊断：模型尝试时间线 / 失败密度 / provider 与重试策略实名
// 何时跑：回合被流错误终结、重试风暴、上游错误归因
// 档位：keyless（读会话日志）
// 判据：不适用（show）
// 不证明：上游修复；也不判 run 交付
// stream-diagnostics —— 流失败归因诊断（"把诊断埋进去"的落点；分析观察工具）。
//
// 一条命令回答三个问题：①模型尝试时间线（成功/失败/码/间隔）；②失败密度与分布；
// ③重试策略与 provider 实名（策略串来自 llm/retry 事件）。
//
// 用法：
//   node probes/analyze/stream-diagnostics.ts --session <id|标题子串>
//   node probes/analyze/stream-diagnostics.ts --recent 3        # 最近 3 个有模型活动的会话
//   追加 --json 输出机器可读结果。
import { readSessionEvents, resolveSessionLog } from '../../checks/lib/shared/session-log.ts'
import { analyzeModelAttempts, selectRecentActiveSessions } from '../../checks/lib/analyze/stream-diagnostics-core.ts'
import type { SessionEventsReadResult, StreamEventLike } from '../../checks/lib/analyze/stream-diagnostics-core.ts'
import { readdirSync, statSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
/** `--<name> <value>` 的值（缺席/无值 → fallback）。 */
function flag(name: string): string | undefined
function flag(name: string, fallback: string): string
function flag(name: string, fallback: null): string | null
function flag(name: string, fallback?: string | null): string | null | undefined {
  const i = process.argv.indexOf(name)
  if (i === -1) return fallback
  const value = process.argv[i + 1]
  return value === undefined ? fallback : value
}

/** JSON 事件 → 本核消费的最小字段面（非对象项按空对象处理；字段都走可选读取）。 */
const streamEventsOf = (values: readonly unknown[]): StreamEventLike[] =>
  values.map(value => (value !== null && typeof value === 'object' ? value as StreamEventLike : {}))

/** `readSessionEvents` 读数 → 本核的选择器入参形状。 */
const streamReadOf = (result: { readable: boolean, events: unknown[] }): SessionEventsReadResult => ({
  readable: result.readable,
  events: streamEventsOf(result.events),
})

/** 事件 `data` 的字段（非对象/缺席 → undefined）。 */
const dataFieldOf = (event: StreamEventLike | undefined, field: string): unknown => {
  const data = event?.data
  if (data === null || typeof data !== 'object' || !(field in data)) return undefined
  return (data as Record<string, unknown>)[field]
}

/** 时间戳 → `HH:MM:SS`（null 按 epoch，保持旧 `new Date(null)` 的输出形态）。 */
const clockOf = (time: number | null): string => new Date(time ?? 0).toISOString().slice(11, 19)

/** 任意 JSON 值 → 可解析文本（string 原样；其余 JSON 序列化，不可序列化退 `{}`）。 */
const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  const serialized: unknown = JSON.stringify(value)
  return typeof serialized === 'string' ? serialized : '{}'
}

/** 最近一条 `session/title` 事件里的标题（缺省 → undefined）。 */
const sessionTitleOf = (events: readonly StreamEventLike[]): string | undefined => {
  const last = events.filter(e => e.type === 'session/title').at(-1)
  const title = dataFieldOf(last, 'title')
  return typeof title === 'string' ? title : undefined
}
const HOME = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : join(ROOT, 'runtime', 'harness-home')
const JSON_OUT = process.argv.includes('--json')

/** 会话根下的一场会话（会话按 cwd 分组存放：<根>/<组>/<会话 id>/<log>）。 */
interface SessionEntry {
  id: string
  logPath: string
  mtime: number
}

const sessionsOf = (): SessionEntry[] => {
  const out: SessionEntry[] = []
  const root = join(HOME, 'sessions')
  if (!existsSync(root)) return out
  for (const g of readdirSync(root)) {
    const gd = join(root, g)
    let dirs; try { dirs = readdirSync(gd) } catch { continue }
    for (const d of dirs) {
      let lp = null; try { lp = resolveSessionLog(join(gd, d)) } catch { /* 跳过 */ }
      if (lp === null) continue
      let m = 0; try { m = statSync(lp).mtimeMs } catch { continue }
      out.push({ id: d, logPath: lp, mtime: m })
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime)
};

const analyze = (entry: SessionEntry & { events?: readonly StreamEventLike[] }) => {
  let events: readonly StreamEventLike[]
  if (Array.isArray(entry.events)) events = entry.events
  else {
    try { const r = readSessionEvents(entry.logPath); if (!r.readable) return null; events = streamEventsOf(r.events) } catch { return null }
  }
  const title = (sessionTitleOf(events) ?? entry.id).slice(0, 40)
  const { attempts, fails, firstFail, lastFail, spanMin, ratePerMin, gaps, endState } = analyzeModelAttempts(events)
  let policyKey: string | null = null; let provider: string | null = null
  const retryDelays: number[] = []
  let lastRetryAt: number | null = null
  for (const e of events) {
    if (e.type === 'llm/retry') {
      const retryProvider = dataFieldOf(e, 'provider')
      if (typeof retryProvider === 'string') provider = retryProvider
      const retryPolicyKey = dataFieldOf(e, 'policyKey')
      if (typeof retryPolicyKey === 'string') policyKey = retryPolicyKey
      if (lastRetryAt !== null && e.time !== undefined) retryDelays.push(e.time - lastRetryAt)
      lastRetryAt = e.time ?? null
    }
  }
  // 搜索过程视角：工具调用计数 + 检索查询/抓取 URL（"这个话题到底搜了什么"）
  const toolCalls: Record<string, number> = {}; const queries: string[] = []; const urls: string[] = []
  for (const e of events) {
    if (e.type !== 'tool/call') continue
    const rawName = dataFieldOf(e, 'name')
    const name = typeof rawName === 'string' ? rawName : 'unknown'
    toolCalls[name] = (toolCalls[name] ?? 0) + 1
    const rawArgs = dataFieldOf(e, 'arguments')
    let args: Record<string, unknown> | null = null
    try {
      const parsed: unknown = JSON.parse(textOf(rawArgs))
      args = parsed !== null && typeof parsed === 'object' ? parsed as Record<string, unknown> : null
    } catch { /* 参数非 JSON */ }
    if (name === 'web_search' && args !== null) {
      const qs = Array.isArray(args.queries) ? args.queries : (typeof args.query === 'string' ? [args.query] : [])
      for (const q of qs) queries.push(String(q).slice(0, 60))
    }
    if (name === 'web_fetch' && args !== null && typeof (args.url ?? args.urls) !== 'undefined') {
      const u = args.url ?? args.urls
      for (const one of (Array.isArray(u) ? u : [u])) urls.push(String(one).slice(0, 70))
    }
  }
  return { id: entry.id, title, attempts, fails, firstFail, lastFail, spanMin, ratePerMin, gaps, provider, policyKey, toolCalls, queries: queries.slice(-6), urls: urls.slice(-4), endState }
};

const wanted = flag('--session', null)
const recent = Number(flag('--recent', '0'))
let targets: SessionEntry[]
if (wanted !== null) {
  const all = sessionsOf()
  targets = all.filter(({ id, logPath }) => {
    if (id.includes(wanted)) return true
    try {
      const { readable, events } = readSessionEvents(logPath)
      if (!readable) return false
      return (sessionTitleOf(streamEventsOf(events)) ?? '').includes(wanted)
    } catch { return false }
  }).slice(0, 3)
} else {
  const candidates = selectRecentActiveSessions(sessionsOf(), Math.max(1, recent), path => streamReadOf(readSessionEvents(path)))
  targets = candidates
}
const reports = targets.map(analyze).filter(r => r !== null)
if (JSON_OUT) { console.log(JSON.stringify({ reports }, null, 1)); process.exit(0) }
console.log('# 流失败诊断\n')
for (const r of reports) {
  console.log(`## ${r.title}（${r.id.slice(0, 18)}…）`)
  console.log(`- 模型尝试 ${r.attempts.length} 次，失败 ${r.fails} 次；终态 = ${r.endState}`)
  console.log(`- provider=${r.provider ?? '未知'} ｜ 重试策略=${r.policyKey === null ? '未知' : r.policyKey}`)
  console.log(`- 失败窗口：${r.firstFail === null || r.lastFail === null ? '无' : `${clockOf(r.firstFail.time)} → ${clockOf(r.lastFail.time)}（${r.spanMin} 分钟，密度 ${r.ratePerMin ?? '—'}/分）`}`)
  console.log(`- 尝试间隔（秒，末 8 个）：${r.gaps.join(', ') || '—'}`)
  for (const attempt of r.attempts) {
    const time = attempt.time === null ? '时间未知' : clockOf(attempt.time)
    console.log(`  - ${time} ${attempt.status === 'success' ? '成功' : `失败${attempt.code === null ? '' : ` (${attempt.code})`}`} (turn ${attempt.turn ?? '未知'}, step ${attempt.step ?? '未知'})`)
  }
  const tc = Object.entries(r.toolCalls).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}×${v}`).join(' ')
  console.log(`- 工具调用：${tc === '' ? '无' : tc}`)
  if (r.queries.length > 0) console.log(`- 检索查询（末 ${r.queries.length} 条）：${r.queries.map(q => `「${q}」`).join(' ')}`)
  if (r.urls.length > 0) console.log(`- 抓取 URL（末 ${r.urls.length} 条）：${r.urls.join(' ')}`)
  console.log(`- 判定：${r.ratePerMin !== null && r.ratePerMin >= 5 ? '高密度持续失败 = 链路/上游态（非瞬时抖动）' : r.fails > 0 ? '存在失败但密度不高 = 间歇性' : '无失败'}\n`)
}
