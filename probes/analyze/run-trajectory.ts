#!/usr/bin/env node
// 维护面：show（只读投影/诊断/取证；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：多角色研究轨迹一键体检：展开 Lead→子会话树、成本总账、深研域 Smells 与 web.log 留痕关联
// 何时跑：研究 run 跑完复盘或跑中卡顿时，排查技能漏载、抓取异常、协作漂移与计数失真
// 档位：keyless（读本地会话日志或原生 /export 解压目录）
// 判据：不适用（show；不替代 run-accept 裁决）
// 不证明：交付合格与证据实质正确；只投影会话日志、bundle 盘上文件与 web.log 已有事实
// run-trajectory.ts — 多角色研究轨迹体检 CLI 壳（只读）。
//
// 用法：
//   source tools/env.sh && node probes/analyze/run-trajectory.ts <bundle|leadSessionId> [--web-log <path>] [--sessions <dir>] [--group <子串>] [--json|--markdown]
//   node probes/analyze/run-trajectory.ts --dir <unzipped-export-dir> [--bundle <dir>] [--web-log <path>] [--json|--markdown]
// 退出码：0 = 输出报告 / 2 = 入参、目标会话或目录不可读（fail-loud）。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sessionsOfBundleCached } from '../../checks/lib/analyze/bundle-sessions.ts'
import {
  analyzeTrajectory,
  discoverExplicitChildSessionIds,
  discoverReferencedSessionIds,
  formatTrajectoryReport,
  normalizeSessionId,
  type TrajectoryEvent,
  type TrajectorySessionInput,
} from '../../checks/lib/analyze/run-trajectory-core.ts'
import { findGroup, readSessionEvents, resolveSessionLog, sessionLogsInGroup } from '../../checks/lib/shared/session-log.ts'
import { defaultGroupSubstring } from '../../checks/lib/shared/workspace-root.ts'
import { readZstdText } from '../../checks/lib/shared/zstd-read.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const argv = process.argv.slice(2)
/** 取 `--name <value>` 的下一个 argv；缺席 → undefined。 */
const opt = (name: string): string | undefined => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}
/** 同 `opt`，但缺席时用 fallback（**空串** `<value>` 仍算给定——与旧重载行为逐字一致）。 */
const optOr = (name: string, fallback: string): string => {
  const i = argv.indexOf(name)
  const value = i >= 0 ? argv[i + 1] : undefined
  return value !== undefined ? value : fallback
}
const flag = (name: string): boolean => argv.includes(name)
/** 会话日志事件 → 类型化视图（只保留对象行；解码面已保证非对象即整体 unreadable）。 */
const trajectoryEventsOf = (events: readonly unknown[]): TrajectoryEvent[] =>
  events.filter((e): e is TrajectoryEvent => e !== null && typeof e === 'object' && !Array.isArray(e))
/** 盘上 JSON 的形状边界（`JSON.parse` 的 any 只在本层出现，逐键验形后才放进消费面）。 */
const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const isUnknownArray = (value: unknown): value is unknown[] => Array.isArray(value)
/** 动态加载的 vendor `session-log-export` 只消费这一个导出（模块形状不可信，验形后才调）。 */
const isSessionMarkdownFn = (value: unknown): value is (events: readonly TrajectoryEvent[], sourcePath?: string) => string =>
  typeof value === 'function'

const VALUE_FLAGS = new Set(['--dir', '--bundle', '--web-log', '--sessions', '--group'])
const positional = argv.find((a, idx) => !a.startsWith('--') && !VALUE_FLAGS.has(argv[idx - 1] ?? ''))

const dirArg = opt('--dir')

if (flag('--help') || (positional === undefined && dirArg === undefined)) {
  console.error('run-trajectory: 用法 node probes/analyze/run-trajectory.ts <bundle|leadSessionId> [--web-log <path>] [--sessions <dir>] [--group <子串>] [--json|--markdown] | --dir <export-dir> [--bundle <dir>] [--json|--markdown]')
  process.exit(2)
}

function readBundleFacts(bundleDir: string) {
  const evDir = join(bundleDir, 'evidence')
  const evidenceCount = existsSync(evDir)
    ? readdirSync(evDir).filter(f => f.endsWith('.md')).length
    : null
  const reviewDir = join(bundleDir, 'review')
  let verdictCounts = null
  let r1VerdictCounts = null
  const tally = (entries: readonly string[]) => {
    const c = { supported: 0, partially_supported: 0, unsupported: 0, unverifiable: 0, total: entries.length }
    for (const v of entries) {
      if (v === 'supported') c.supported += 1
      else if (v === 'partially_supported') c.partially_supported += 1
      else if (v === 'unsupported') c.unsupported += 1
      else c.unverifiable += 1
    }
    return c
  }
  if (existsSync(reviewDir)) {
    const files = readdirSync(reviewDir)
      .filter(f => /^verdicts-r\d+\.json$/.test(f))
      .sort((a, b) => Number(a.match(/\d+/)?.[0] ?? 0) - Number(b.match(/\d+/)?.[0] ?? 0))
    if (files.length > 0) {
      const merged = new Map<string, string>()
      for (const f of files) {
        try {
          const parsed: unknown = JSON.parse(readFileSync(join(reviewDir, f), 'utf8'))
          const rows = isPlainRecord(parsed) && isUnknownArray(parsed.verdicts) ? parsed.verdicts : []
          const roundList: string[] = []
          for (const row of rows) {
            if (!isPlainRecord(row) || typeof row.claim_id !== 'string') continue
            // 非字符串 verdict 落 'unverifiable' 桶（tally 只认四个标签），不做隐式 toString。
            const label = typeof row.verdict === 'string' ? row.verdict : ''
            merged.set(row.claim_id, label)
            roundList.push(label)
          }
          if (/^verdicts-r1\.json$/.test(f) && roundList.length > 0) r1VerdictCounts = tally(roundList)
        } catch { /* unreadable verdict file ignored in show mode */ }
      }
      if (merged.size > 0) verdictCounts = tally([...merged.values()])
    }
  }
  return { slug: basename(bundleDir), evidenceCount, verdictCounts, r1VerdictCounts }
}

/** 扫描本地目录或原生 `/export` 解压目录内的所有会话日志。 */
function collectLogsInDir(dir: string): Array<{ sessionId: string; logPath: string }> {
  const out: Array<{ sessionId: string; logPath: string }> = []
  const walk = (cur: string, depth: number): void => {
    if (depth > 4 || !existsSync(cur)) return
    const direct = resolveSessionLog(cur)
    if (direct !== null) {
      out.push({ sessionId: basename(cur), logPath: direct })
    }
    for (const ent of readdirSync(cur, { withFileTypes: true })) {
      if (ent.isDirectory()) walk(join(cur, ent.name), depth + 1)
    }
  }
  walk(dir, 0)
  return out
}

const bundleArg = opt('--bundle')
let bundleDir = bundleArg ? resolve(bundleArg) : null
let rootSessionId = null
let candidateLogs: Array<{ sessionId: string; logPath: string }> = []
let extraCandidateIds: string[] = []
const isDirMode = dirArg !== undefined

if (dirArg !== undefined) {
  const exportDir = resolve(dirArg)
  if (!existsSync(exportDir) || !statSync(exportDir).isDirectory()) {
    console.error(`run-trajectory: --dir 不存在或不是目录：${exportDir}`)
    process.exit(2)
  }
  candidateLogs = collectLogsInDir(exportDir)
  if (candidateLogs.length === 0) {
    console.error(`run-trajectory: 目录内未找到可读会话日志（session.v*.jsonl[.zstd]）：${exportDir}`)
    process.exit(2)
  }
} else {
  if (positional === undefined) process.exit(2)
  const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : join(ROOT, 'runtime', 'harness-home')
  const sessionsRoot = resolve(optOr('--sessions', join(home, 'sessions')))
  const groupSub = optOr('--group', defaultGroupSubstring() ?? 'research-workspace')
  const group = findGroup(sessionsRoot, groupSub)
  if (group === undefined) {
    console.error(`run-trajectory: --group ${groupSub} 无命中会话组（根 ${sessionsRoot}）`)
    process.exit(2)
  }
  const groupDir = join(sessionsRoot, group)
  candidateLogs = sessionLogsInGroup(groupDir).map(e => ({ sessionId: e.sessionId, logPath: e.logPath }))
  if (candidateLogs.length === 0) {
    console.error(`run-trajectory: 会话组无可读日志：${groupDir}`)
    process.exit(2)
  }
  const maybeDir = resolve(positional)
  if (existsSync(maybeDir) && statSync(maybeDir).isDirectory() && basename(maybeDir).startsWith('drt_')) {
    bundleDir = maybeDir
    const cachePath = join(
      process.env.DSH_RUN_STATE_DIR ?? join(ROOT, 'runtime', 'smoke-workspace'),
      'bundle-sessions-cache.json',
    )
    const bound = sessionsOfBundleCached(sessionsRoot, basename(maybeDir), {
      roots: [groupDir],
      readLog: (p) => { const r = readZstdText(p); return r.ok ? r.text : '' },
      cachePath,
      useCache: !flag('--no-cache'),
    })
    if (bound.sessions.length === 0) {
      console.error(`run-trajectory: 未找到写过 ${basename(maybeDir)} 的见证会话`)
      process.exit(2)
    }
    extraCandidateIds = bound.sessions.map(s => normalizeSessionId(s.sessionId))
    const byId = new Map(candidateLogs.map(c => [normalizeSessionId(c.sessionId), c]))
    // 选无 parentSession 的 Lead 根会话（优先 presented > 0 且 session-* 前缀）
    const ordered = [...bound.sessions].sort((a, b) =>
      (b.presented - a.presented) || (Number(b.sessionId.startsWith('session-')) - Number(a.sessionId.startsWith('session-'))))
    for (const s of ordered) {
      const entry = byId.get(normalizeSessionId(s.sessionId))
      if (!entry) continue
      const parsed = readSessionEvents(entry.logPath)
      if (!parsed.readable) continue
      const header = trajectoryEventsOf(parsed.events).find(e => e.type === 'session')
      if (!header?.parentSession) {
        rootSessionId = entry.sessionId
        break
      }
    }
    const firstOrdered = ordered[0]
    if (firstOrdered !== undefined) rootSessionId = rootSessionId ?? firstOrdered.sessionId
  } else {
    const matched = candidateLogs.find(c => c.sessionId === positional || normalizeSessionId(c.sessionId) === normalizeSessionId(positional))
    if (matched === undefined) {
      console.error(`run-trajectory: 找不到会话 ${positional}`)
      process.exit(2)
    }
    rootSessionId = matched.sessionId
  }
}

const byNormId = new Map<string, { sessionId: string, logPath: string }>()
for (const entry of candidateLogs) {
  byNormId.set(normalizeSessionId(entry.sessionId), entry)
}

if (rootSessionId === null) {
  // --dir 模式：选无 parentSession 的根会话
  for (const entry of candidateLogs) {
    const parsed = readSessionEvents(entry.logPath)
    if (!parsed.readable) continue
    const header = trajectoryEventsOf(parsed.events).find(e => e.type === 'session')
    if (!header?.parentSession) {
      rootSessionId = entry.sessionId
      break
    }
  }
  const firstCandidate = candidateLogs[0]
  if (firstCandidate !== undefined) rootSessionId = rootSessionId ?? firstCandidate.sessionId
}

const rootEntry = byNormId.get(normalizeSessionId(rootSessionId))
if (!rootEntry) {
  console.error(`run-trajectory: 根会话日志不存在：${rootSessionId}`)
  process.exit(2)
}
const rootParsed = readSessionEvents(rootEntry.logPath)
if (!rootParsed.readable) {
  console.error(`run-trajectory: 根会话日志不可读：${rootEntry.logPath}`)
  process.exit(2)
}

const treeSessions: TrajectorySessionInput[] = [{ sessionId: rootEntry.sessionId, events: trajectoryEventsOf(rootParsed.events) }]
const visited = new Set([normalizeSessionId(rootEntry.sessionId)])
const queue: TrajectoryEvent[][] = [trajectoryEventsOf(rootParsed.events)]
const parsedCache = new Map([[normalizeSessionId(rootEntry.sessionId), rootParsed]])

function tryAttachChild(normId: string): boolean {
  if (visited.has(normId)) return false
  const childEntry = byNormId.get(normId)
  if (!childEntry) return false
  let childParsed = parsedCache.get(normId)
  if (childParsed === undefined) {
    childParsed = readSessionEvents(childEntry.logPath)
    parsedCache.set(normId, childParsed)
  }
  if (!childParsed.readable) {
    visited.add(normId)
    treeSessions.push({ sessionId: childEntry.sessionId, events: [], missing: true })
    return false
  }
  const childEvents = trajectoryEventsOf(childParsed.events)
  const header = childEvents.find(e => e.type === 'session')
  const pNorm = typeof header?.parentSession === 'string' ? normalizeSessionId(header.parentSession) : null
  if (pNorm === null || !visited.has(pNorm)) return false
  visited.add(normId)
  treeSessions.push({ sessionId: childEntry.sessionId, events: childEvents })
  queue.push(childEvents)
  return true
}

// 按事件引用的 UUID 精准展开；bundle 见证会话集与 --dir 全量候选做固定点兜底，保证零漏子会话。
const fallbackPool = isDirMode
  ? candidateLogs.map(c => normalizeSessionId(c.sessionId))
  : extraCandidateIds

while (queue.length > 0) {
  const curEvents = queue.shift()
  if (curEvents === undefined) continue
  for (const childId of discoverExplicitChildSessionIds(curEvents, rootEntry.sessionId)) {
    // 提取器契约 = 规范化会话 id 字符串；非字符串值守门（零漏子会话不变）。
    if (typeof childId !== 'string') continue
    if (visited.has(childId)) continue
    if (!byNormId.has(childId)) {
      visited.add(childId)
      treeSessions.push({ sessionId: childId, events: [], missing: true })
      continue
    }
    tryAttachChild(childId)
  }
  for (const refId of discoverReferencedSessionIds(curEvents, rootEntry.sessionId)) {
    tryAttachChild(refId)
  }
  let attached = true
  while (attached) {
    attached = false
    for (const candId of fallbackPool) {
      if (tryAttachChild(candId)) attached = true
    }
  }
}

const webLogPath = opt('--web-log')
const webLog = webLogPath === undefined
  ? { status: 'not-requested' } as const
  : existsSync(resolve(webLogPath))
    ? { status: 'ok', text: readFileSync(resolve(webLogPath), 'utf8') } as const
    : { status: 'absent' } as const

const report = analyzeTrajectory({
  rootSessionId: rootEntry.sessionId,
  sessions: treeSessions,
  bundleFacts: bundleDir ? readBundleFacts(bundleDir) : null,
  webLog,
})

if (flag('--markdown')) {
  const { pathToFileURL } = await import('node:url')
  const builtPath = join(ROOT, 'vendor', 'dsh', 'packages', 'session-query', 'session-log-export', 'lib', 'index.js')
  const srcPath = join(ROOT, 'vendor', 'dsh', 'packages', 'session-query', 'session-log-export', 'src', 'markdown.ts')
  const modPath = existsSync(builtPath) ? builtPath : srcPath
  const loaded: unknown = await import(pathToFileURL(modPath).href)
  const formatSessionMarkdown = isPlainRecord(loaded) ? loaded.formatSessionMarkdown : undefined
  if (!isSessionMarkdownFn(formatSessionMarkdown)) {
    console.error(`run-trajectory: vendor session-log-export 未导出 formatSessionMarkdown：${modPath}`)
    process.exit(2)
  }
  const logicalEvents = trajectoryEventsOf(rootParsed.events).filter(e => e.type !== 'session')
  process.stdout.write(formatSessionMarkdown(logicalEvents, rootEntry.logPath))
} else if (flag('--json')) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(formatTrajectoryReport(report))
}
