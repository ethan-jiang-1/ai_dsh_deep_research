#!/usr/bin/env node
// runtime-clean.ts — 运行区清理与审计 CLI：默认 dry-run，只有显式 --yes 才删除。
//
// 为什么有它：runtime/ 是 gitignored 运行态，没有自动 GC。纯判据住 checks/lib/channel/runtime-clean-core.ts；
// 本壳只做三件事：
//   ① 收集白名单候选（smoke-workspace 子项/缓存/滚动归档、instances/<name>、独立实验根），
//      读取锁与 PID 判定在飞状态（不跟随 symlink）；
//   ② --audit 审计顶层越界、harness-home 留尸与 scenes 散件；--prune-home 纳入 harness-home 垃圾候选；
//   ③ 打印计划；--yes 时逐条复核路径仍在 runtime 内且目标自身非 symlink 再删。
//
// 永不自动候选：harness-home 核心（.credentials.yaml / deep-research profile / 正常会话 / storages/workspace.json）、
// research-workspace、_dist、vendor、packages/*/lib、scenes 场景包、未知名、symlink。
//
// 用法：node tools/clean/runtime-clean.ts [--older-than <days>] [--keep-latest <n>] [--cache] [--prune-home] [--audit] [--yes]
// 退出码：0 = 成功（含无事可做 / dry-run / audit）；1 = 删除失败；2 = 用法/前置错。
import { localDateStr } from '../../checks/lib/shared/local-date.ts'
import { projectKey } from '../../checks/lib/shared/workspace-root.ts'
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync, type Dirent } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  auditRuntimeLayout,
  classifyHomeDebris,
  classifyRuntimePath,
  homeCandidateHasLiveLock,
  isUntitledEmptyProjcache,
  planHomeCleanup,
  planRuntimeCleanup,
  pruneDanglingWorkspaces,
  pruneOrphanSessionIds,
} from '../../checks/lib/channel/runtime-clean-core.ts'
import { fieldOf, isRecord } from '../../checks/lib/shared/unknown-readers.ts'
import { scanLiveSessionLocks } from '../../checks/lib/harness/session-lock-probe.ts'

/** 清理规划行（remove/keep 同形：路径 + 尺寸 + 最近 mtime + 判定理由）。 */
type PlannedEntry = ReturnType<typeof planRuntimeCleanup>['remove'][number]
/** `--prune-home` 规划结果。 */
type HomeCleanupPlan = ReturnType<typeof planHomeCleanup>
/** workspace.json 的悬空工作区记录。 */
type DanglingWorkspace = ReturnType<typeof pruneDanglingWorkspaces>['removed'][number]
/** runtime/ 扫描出的一条候选（collectEntries 的盘上事实）。 */
interface RuntimeCandidate {
  relPath: string
  activeLock?: boolean
  newestMtimeMs: number
  sizeBytes: number
  symlink: boolean
  rootSymlink: boolean
}
/** harness-home 垃圾候选（collectHomeDebris 的盘上事实）。 */
interface HomeCandidate {
  relPath: string
  sizeBytes: number
  newestMtimeMs: number
  symlink: boolean
  reason: string
}
/** 子树扫描事实（递归 mtime + 大小 + symlink 形态）。 */
interface TreeScan {
  newestMtimeMs: number
  sizeBytes: number
  symlink: boolean
  rootSymlink: boolean
}
/** CLI 选项。 */
interface CleanOptions {
  yes: boolean
  olderThanDays: number
  keepLatest: number
  cache: boolean
  pruneHome: boolean
  audit: boolean
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const RUNTIME = join(ROOT, 'runtime')
const HARNESS_HOME = join(RUNTIME, 'harness-home')
const REPO_ROOT_GROUP = projectKey(ROOT)

/** projcache 的 live-blank 标记：`record.rows.sessionListMetadata.val.blank === true`（逐层判类型，不 cast）。 */
function isLiveBlankProjcache(parsed: unknown): boolean {
  const record = fieldOf(parsed, 'record')
  const rows = fieldOf(record, 'rows')
  const metadata = fieldOf(rows, 'sessionListMetadata')
  return fieldOf(fieldOf(metadata, 'val'), 'blank') === true
}

/**
 * 一次枚举所有会话组里的会话目录；v3 归属只认 sessionId，不再由 workspace 路径反推 group。
 * @param excluded - 本轮将被清掉/已缺席的会话相对路径（避免把即将删除的目录当活会话）。
 * @returns 已存在会话 id 集合；任一层不可完整枚举返回 null（调用方 fail-closed 不裁剪）。
 */
function collectExistingSessionIds(excluded: ReadonlySet<string>): Set<string> | null {
  const sessionsRoot = join(HARNESS_HOME, 'sessions')
  let groups: Dirent[]
  try {
    groups = readdirSync(sessionsRoot, { withFileTypes: true })
  } catch {
    return null
  }
  const ids = new Set<string>()
  for (const group of groups) {
    if (!group.isDirectory()) continue
    const groupRel = `harness-home/sessions/${group.name}`
    if (excluded.has(groupRel)) continue
    let entries: Dirent[]
    try {
      entries = readdirSync(join(sessionsRoot, group.name), { withFileTypes: true })
    } catch {
      return null
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (excluded.has(`${groupRel}/${entry.name}`)) continue
      ids.add(entry.name)
      if (entry.name.startsWith('session-') && entry.name.length > 'session-'.length) {
        ids.add(entry.name.slice('session-'.length))
      }
    }
  }
  return ids
}

function liveChannelBootMs() {
  for (const name of ['run-driver.pid', 'web.log']) {
    const p = join(RUNTIME, 'smoke-workspace', name)
    if (existsSync(p)) {
      try { return statSync(p).mtimeMs - 5000 } catch { /* ignore */ }
    }
  }
  return Number.POSITIVE_INFINITY
}

function scanHomeHygiene({ liveChannelActive = false }: { liveChannelActive?: boolean } = {}): {
  repoRootSessionGroups: string[]
  untitledEmptySessions: Array<{ sessionRel: string, projRel: string }>
  orphanProjcache: string[]
} {
  const sessionsRoot = join(HARNESS_HOME, 'sessions')
  const projDir = join(HARNESS_HOME, 'storages', 'session_projcache', 'sessions')
  const repoRootSessionGroups: string[] = []
  const untitledEmptySessions: Array<{ sessionRel: string, projRel: string }> = []
  const orphanProjcache: string[] = []
  const survivingIds = new Set<string>()
  const bootCutoff = liveChannelActive ? liveChannelBootMs() : Number.POSITIVE_INFINITY
  for (const group of safeListNames(sessionsRoot)) {
    const groupDropped = group === REPO_ROOT_GROUP || classifyHomeDebris(`sessions/${group}`) !== null
    if (group === REPO_ROOT_GROUP) repoRootSessionGroups.push(group)
    const groupPath = join(sessionsRoot, group)
    for (const dirName of safeListNames(groupPath)) {
      const id = dirName
      const bare = dirName.startsWith('session-') ? dirName.slice('session-'.length) : dirName
      const projPath = join(projDir, `${id}.json`)
      const bareProjPath = join(projDir, `${bare}.json`)
      const hitProj = existsSync(projPath) ? projPath : (existsSync(bareProjPath) ? bareProjPath : null)
      if (groupDropped) continue
      if (hitProj !== null) {
        try {
          const parsed: unknown = JSON.parse(readFileSync(hitProj, 'utf8'))
          const dirMtime = statSync(join(groupPath, dirName)).mtimeMs
          const isLiveBlank = liveChannelActive && dirMtime >= bootCutoff && isLiveBlankProjcache(parsed)
          if (!isLiveBlank && isUntitledEmptyProjcache(parsed)) {
            untitledEmptySessions.push({ sessionRel: `sessions/${group}/${dirName}`, projRel: `storages/session_projcache/sessions/${hitProj.split('/').pop() ?? ''}` })
            continue
          }
        } catch { /* ignore unreadable projcache json */ }
      }
      survivingIds.add(id)
      survivingIds.add(bare)
    }
  }
  for (const file of safeListNames(projDir)) {
    if (!file.endsWith('.json')) continue
    const id = file.slice(0, -'.json'.length)
    if (!survivingIds.has(id) && !untitledEmptySessions.some(u => u.projRel.endsWith(`/${file}`))) {
      orphanProjcache.push(`storages/session_projcache/sessions/${file}`)
    }
  }
  return { repoRootSessionGroups, untitledEmptySessions, orphanProjcache }
}

function usage() {
  console.log(`用法：node tools/clean/runtime-clean.ts [选项]

默认 dry-run，只列白名单内、整棵子树都早于保留期的条目。
  --older-than <days>   保留期，缺省 14 天
  --keep-latest <n>     滚动归档（run-verdicts/*）保留最新条数，缺省 5
  --cache               一并清理可重建工具缓存（smoke-workspace/npm-cache、pnpm-store）
  --prune-home          纳入 harness-home 历史垃圾（_archive-*/_removed-*/_quarantine-*、*.bak*、弃用 profile、smoke 污染会话组）
  --audit               打印 runtime/ 结构审计与分桶体积，不删除任何文件
  --yes                 真正删除；没有它只打印计划
  --help                本说明

永不触碰：harness-home 凭据与活跃会话、research-workspace/drt_*、_dist、vendor、
packages/*/lib、未知顶层名、目标自身为 symlink、scenes（证据，人工处理）。`)
}

function fail(message: string): never {
  console.error(`runtime-clean: ${message}`)
  process.exit(2)
}

function parseNonNegativeNum(raw: string | undefined, flagName: string, { integer = false }: { integer?: boolean } = {}): number {
  const num = raw !== undefined && raw.trim() !== '' ? Number(raw) : Number.NaN
  if (raw === undefined || !Number.isFinite(num) || num < 0 || (integer && !Number.isInteger(num))) {
    fail(`${flagName} 需要非负${integer ? '整数' : '数'}，收到 ${raw ?? '<缺失>'}`)
  }
  return num
}

function parseArgs(argv: string[]): CleanOptions {
  const options: CleanOptions = { yes: false, olderThanDays: 14, keepLatest: 5, cache: false, pruneHome: false, audit: false }
  for (let i = 0; i < argv.length; i++) {
    const arg: string = argv[i] ?? ''
    if (arg === '--help') { usage(); process.exit(0) }
    else if (arg === '--yes') options.yes = true
    else if (arg === '--cache') options.cache = true
    else if (arg === '--prune-home') options.pruneHome = true
    else if (arg === '--audit') options.audit = true
    else if (arg === '--older-than') options.olderThanDays = parseNonNegativeNum(argv[++i], '--older-than')
    else if (arg.startsWith('--older-than=')) options.olderThanDays = parseNonNegativeNum(arg.slice('--older-than='.length), '--older-than')
    else if (arg === '--keep-latest') options.keepLatest = parseNonNegativeNum(argv[++i], '--keep-latest', { integer: true })
    else if (arg.startsWith('--keep-latest=')) options.keepLatest = parseNonNegativeNum(arg.slice('--keep-latest='.length), '--keep-latest', { integer: true })
    else fail(`未知参数 ${arg}（--help 看用法）`)
  }
  return options
}

function isPidAlive(pidFile: string): boolean {
  if (!existsSync(pidFile)) return false
  try {
    const pid = Number(readFileSync(pidFile, 'utf8').trim())
    if (!Number.isInteger(pid) || pid <= 0) return false
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function isLiveChannelActive() {
  return (
    existsSync(join(RUNTIME, 'smoke-workspace', 'channel-start.lock'))
    || existsSync(join(HARNESS_HOME, 'channel-start.lock'))
    || isPidAlive(join(RUNTIME, 'smoke-workspace', 'run-driver.pid'))
  )
}

function isInstanceActive(instDir: string): boolean {
  return (
    existsSync(join(instDir, 'state', 'channel-start.lock'))
    || existsSync(join(instDir, 'home', 'channel-start.lock'))
    || isPidAlive(join(instDir, 'state', 'run-driver.pid'))
  )
}

/** 递归求子树最新 mtime + 大小；记录 rootSymlink 与内部 symlink（不跟随、不删链接指向）。 */
function scanTree(path: string): TreeScan {
  let stat
  try { stat = lstatSync(path) } catch { return { newestMtimeMs: Number.NaN, sizeBytes: 0, symlink: false, rootSymlink: false } }
  if (stat.isSymbolicLink()) return { newestMtimeMs: stat.mtimeMs, sizeBytes: 0, symlink: true, rootSymlink: true }
  const out: TreeScan = { newestMtimeMs: stat.mtimeMs, sizeBytes: stat.isFile() ? stat.size : 0, symlink: false, rootSymlink: false }
  if (stat.isDirectory()) {
    let children: string[]
    try { children = readdirSync(path) } catch { out.newestMtimeMs = Number.NaN; return out }
    for (const name of children) {
      const child = scanTree(join(path, name))
      if (child.symlink) out.symlink = true
      if (Number.isFinite(child.newestMtimeMs)) out.newestMtimeMs = Math.max(out.newestMtimeMs, child.newestMtimeMs)
      out.sizeBytes += child.sizeBytes
    }
  }
  return out
}

/**
 * 列白名单目录下的条目名（不跟随 symlink；缺目录/读失败 = 空表）。
 * @param dir 目标目录
 * @param filterFn 目录项谓词（Dirent 级，默认全收）
 */
function safeListNames(dir: string, filterFn: (entry: Dirent) => boolean = () => true): string[] {
  if (!existsSync(dir)) return []
  try {
    return readdirSync(dir, { withFileTypes: true }).filter(filterFn).map(ent => ent.name).sort()
  } catch {
    return []
  }
}

/** 只枚举白名单根；不遍历未知目录，避免把活跃数据卷进扫描。 */
function collectEntries(): RuntimeCandidate[] {
  if (!existsSync(RUNTIME)) return []
  const entries: RuntimeCandidate[] = []
  for (const top of readdirSync(RUNTIME, { withFileTypes: true })) {
    const kind = classifyRuntimePath(top.name)
    if (kind === 'standalone') {
      entries.push({ relPath: top.name, ...scanTree(join(RUNTIME, top.name)) })
      continue
    }
    if (top.name === 'instances' && top.isDirectory()) {
      for (const inst of safeListNames(join(RUNTIME, 'instances'), e => !e.name.startsWith('.'))) {
        const relPath = `instances/${inst}`
        if (classifyRuntimePath(relPath) !== 'instance') continue
        const abs = join(RUNTIME, 'instances', inst)
        entries.push({ relPath, activeLock: isInstanceActive(abs), ...scanTree(abs) })
      }
      continue
    }
    if (top.name === 'smoke-workspace' && top.isDirectory()) {
      for (const child of safeListNames(join(RUNTIME, 'smoke-workspace'))) {
        if (child === 'run-verdicts') {
          for (const item of safeListNames(join(RUNTIME, 'smoke-workspace', 'run-verdicts'), e => !e.name.startsWith('.'))) {
            const relPath = `smoke-workspace/run-verdicts/${item}`
            if (classifyRuntimePath(relPath) !== 'rolling-child') continue
            entries.push({ relPath, ...scanTree(join(RUNTIME, 'smoke-workspace', 'run-verdicts', item)) })
          }
          continue
        }
        const relPath = `smoke-workspace/${child}`
        if (classifyRuntimePath(relPath) === null) continue
        entries.push({ relPath, ...scanTree(join(RUNTIME, 'smoke-workspace', child)) })
      }
    }
  }
  return entries
}

function collectHomeDebris(): HomeCandidate[] {
  if (!existsSync(HARNESS_HOME)) return []
  const candidates: HomeCandidate[] = []
  // BUG-871：hasActiveLock 以前只有消费没有生产 → --prune-home --yes 能删活会话组。lsof 读活
  // session.lock 持锁者并映射到候选祖先；lsof 不可用（unverified）时对 session 候选保守全保留。
  const locks = scanLiveSessionLocks(HARNESS_HOME, { ignorePids: [process.pid], portsByPid: new Map() })
  const lockPaths = locks.holders.map(holder => holder.lockPath)
  const addCandidate = (homeRel: string, reason: string): void => {
    const abs = join(HARNESS_HOME, ...homeRel.split('/'))
    const tree = scanTree(abs)
    const relPath = `harness-home/${homeRel}`
    const hasActiveLock = locks.status === 'unverified'
      ? homeRel.startsWith('sessions/')
      : homeCandidateHasLiveLock(relPath, lockPaths)
    candidates.push({
      relPath,
      sizeBytes: tree.sizeBytes,
      newestMtimeMs: tree.newestMtimeMs,
      symlink: tree.rootSymlink,
      reason,
      ...(hasActiveLock ? { hasActiveLock: true } : {}),
    })
  }
  for (const name of safeListNames(HARNESS_HOME)) {
    const kind = classifyHomeDebris(name)
    if (kind !== null) addCandidate(name, kind)
  }
  for (const [sub, prefix] of [
    ['profiles', 'profiles/'],
    ['storages', 'storages/'],
    ['runs', 'runs/'],
    ['sessions', 'sessions/'],
  ] as const) {
    for (const name of safeListNames(join(HARNESS_HOME, sub))) {
      const rel = `${prefix}${name}`
      const kind = classifyHomeDebris(rel)
      if (kind !== null) addCandidate(rel, kind)
    }
  }
  const hygiene = scanHomeHygiene({ liveChannelActive: isLiveChannelActive() })
  for (const group of hygiene.repoRootSessionGroups) {
    addCandidate(`sessions/${group}`, 'repo-root-session-group')
  }
  for (const item of hygiene.untitledEmptySessions) {
    addCandidate(item.sessionRel, 'untitled-empty-session')
    addCandidate(item.projRel, 'orphan-projcache')
  }
  for (const projRel of hygiene.orphanProjcache) {
    addCandidate(projRel, 'orphan-projcache')
  }
  return candidates.sort((a, b) => a.relPath.localeCompare(b.relPath))
}

function mb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function localDate(ms: number): string {
  if (!Number.isFinite(ms)) return 'unknown   '
  // 人读日期 = 本地日（BUG-416）：清理清单是给人看的，UTC 切片在本地 00:00–08:00 差一天。
  return localDateStr(new Date(ms))
}

function insideRuntime(path: string): boolean {
  // BUG-871：仅词法 relative 会被「runtime/harness-home 是仓外 symlink」绕过（子项非 symlink，
  // rmSync 递归跟进去跨出 runtime 删盘）。root 与目标都 realpath 后再判归属；realpath 失败退回词法。
  let rootReal = RUNTIME
  let targetReal = path
  try { rootReal = realpathSync(RUNTIME) } catch { /* RUNTIME 缺席时按原路径 */ }
  try { targetReal = realpathSync(path) } catch { /* 目标缺席/悬空链接：退回词法 candidate */ }
  const rel = relative(rootReal, targetReal)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !rel.startsWith('/')
}

function readWorkspaceRegistry(): { wsPath: string, data: Record<string, unknown> } | null {
  const wsPath = join(HARNESS_HOME, 'storages', 'workspace.json')
  if (!existsSync(wsPath)) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(wsPath, 'utf8'))
  } catch {
    return null
  }
  if (!isRecord(parsed)) throw new TypeError('runtime-clean: storages/workspace.json 必须是对象')
  return { wsPath, data: parsed }
}

function isPersistentWorkspacePath(wsPath: string): boolean {
  return existsSync(wsPath) && !insideRuntime(resolve(wsPath))
}

function runAudit(): void {
  const topNames = safeListNames(RUNTIME)
  const reg = readWorkspaceRegistry()
  const wsPruned: { next: Record<string, unknown> | null, removed: DanglingWorkspace[], deferred?: string } = reg === null
    ? { next: null, removed: [] }
    : pruneDanglingWorkspaces(reg.data, isPersistentWorkspacePath)
  const existingSessionIds = collectExistingSessionIds(new Set())
  const orphanPruned: { removedSessionIds: string[] } = wsPruned.next === null
    ? { removedSessionIds: [] }
    : existingSessionIds === null
      ? { removedSessionIds: [] }
      : pruneOrphanSessionIds(wsPruned.next, sessionId => existingSessionIds.has(sessionId))
  const hygiene = scanHomeHygiene({ liveChannelActive: isLiveChannelActive() })
  const issues = auditRuntimeLayout({
    topNames,
    homeChildren: safeListNames(HARNESS_HOME),
    profileNames: safeListNames(join(HARNESS_HOME, 'profiles')),
    storageFiles: safeListNames(join(HARNESS_HOME, 'storages')),
    runNames: safeListNames(join(HARNESS_HOME, 'runs')),
    sessionGroups: safeListNames(join(HARNESS_HOME, 'sessions')),
    sceneFiles: safeListNames(join(RUNTIME, 'scenes'), ent => !ent.isDirectory() && !ent.name.startsWith('.')),
    danglingWorkspaces: wsPruned.removed,
    repoRootSessionGroups: hygiene.repoRootSessionGroups,
    untitledEmptySessions: hygiene.untitledEmptySessions.map(u => u.sessionRel),
    orphanSessionIdsCount: orphanPruned.removedSessionIds.length,
  })
  console.log('runtime-clean: 结构审计（只读）')
  if (wsPruned.deferred !== undefined) console.log(`  KEEP  workspace.json  — ${wsPruned.deferred}`)
  if (existingSessionIds === null) console.log('  KEEP  workspace.json#sessionIds  — sessions/ 无法完整枚举，未做裁剪')
  for (const name of topNames) {
    const size = scanTree(join(RUNTIME, name)).sizeBytes
    console.log(`  BUCKET  ${mb(size).padStart(9)}  runtime/${name}`)
  }
  if (issues.length === 0) {
    console.log('AUDIT OK：顶层桶、harness-home 与 scenes/ 无结构异常。')
    return
  }
  console.log(`AUDIT 发现 ${issues.length} 项：`)
  for (const item of issues) {
    console.log(`  WARN  [${item.area}/${item.kind}]  ${item.path}  —— ${item.detail}`)
  }
}

const options = parseArgs(process.argv.slice(2))
if (options.audit) {
  runAudit()
  process.exit(0)
}

const liveChannelActive = isLiveChannelActive()
const entries = collectEntries()
const plan = planRuntimeCleanup(entries, {
  olderThanDays: options.olderThanDays,
  includeCache: options.cache,
  keepLatest: options.keepLatest,
  liveChannelActive,
})
const homeDebris = options.pruneHome ? collectHomeDebris() : []
const homePlan: HomeCleanupPlan = planHomeCleanup(homeDebris, { liveChannelActive })
const homeRemove = homePlan.remove
const homeKept = homePlan.keep
const reg = options.pruneHome ? readWorkspaceRegistry() : null
const wsPrunePlan: { next: Record<string, unknown> | null, removed: DanglingWorkspace[], deferred?: string } = reg === null
  ? { next: null, removed: [] }
  : pruneDanglingWorkspaces(reg.data, isPersistentWorkspacePath)
const homeRemoveSet = new Set(homeRemove.map(e => e.relPath))
const existingSessionIdsToKeep = collectExistingSessionIds(homeRemoveSet)
const orphanPrunePlan: { next: Record<string, unknown> | null, removedSessionIds: string[], deferred?: string } = wsPrunePlan.next === null
  ? { next: null, removedSessionIds: [] }
  : existingSessionIdsToKeep === null
    ? { next: wsPrunePlan.next, removedSessionIds: [], deferred: 'sessions/ 无法完整枚举，跳过 sessionId 裁剪' }
    : pruneOrphanSessionIds(wsPrunePlan.next, sid => existingSessionIdsToKeep.has(sid))
const danglingWsToPrune: DanglingWorkspace[] = liveChannelActive ? [] : wsPrunePlan.removed
const danglingWsKept: DanglingWorkspace[] = liveChannelActive ? wsPrunePlan.removed : []
const orphanSidsToPrune: string[] = liveChannelActive ? [] : orphanPrunePlan.removedSessionIds
const allRemove: PlannedEntry[] = [...plan.remove, ...homeRemove]
const totalRemoveBytes = allRemove.reduce((sum, entry) => sum + entry.sizeBytes, 0)
const cutoff = new Date(plan.cutoff).toISOString()

function printPlan(): void {
  console.log(
    `runtime-clean: ${options.yes ? '执行' : 'dry-run'}（保留期 ${options.olderThanDays} 天；rolling=${options.keepLatest}；`
    + `cache=${options.cache ? 'on' : 'off'}；prune-home=${options.pruneHome ? 'on' : 'off'}；`
    + `live-channel=${liveChannelActive ? 'active' : 'idle'}；cutoff ${cutoff}）`,
  )
  for (const entry of allRemove) {
    console.log(`REMOVE  ${mb(entry.sizeBytes).padStart(9)}  ${localDate(entry.newestMtimeMs)}  ${entry.relPath}  (${entry.reason})`)
  }
  for (const ws of danglingWsToPrune) {
    console.log(`PRUNE   workspace.json#${ws.id}  (${ws.path})`)
  }
  for (const entry of [...plan.keep, ...homeKept]) {
    console.log(`KEEP    ${mb(entry.sizeBytes).padStart(9)}  ${localDate(entry.newestMtimeMs)}  ${entry.relPath}  (${entry.reason})`)
  }
  for (const ws of danglingWsKept) {
    console.log(`KEEP    workspace.json#${ws.id}  (${ws.path})  (live-channel)`)
  }
  if (wsPrunePlan.deferred !== undefined) console.log(`KEEP    workspace.json  (${wsPrunePlan.deferred})`)
  if (orphanPrunePlan.deferred !== undefined) console.log(`KEEP    workspace.json#sessionIds  (${orphanPrunePlan.deferred})`)
  console.log(`合计：remove ${allRemove.length} 项 / ${mb(totalRemoveBytes)}；prune-ws ${danglingWsToPrune.length} 项；keep ${plan.keep.length + homeKept.length + danglingWsKept.length} 项`)
  if (!options.yes) console.log('dry-run：没有删除任何文件。确认后加 --yes 执行（仍只限上方 REMOVE 清单）。')
}

printPlan()
if (!options.yes) process.exit(0)

let failed = 0
let removed = 0
for (const entry of allRemove) {
  const path = join(RUNTIME, ...entry.relPath.split('/'))
  if (!insideRuntime(path)) {
    console.error(`runtime-clean: 拒绝越界路径 ${entry.relPath}`)
    failed++
    continue
  }
  try {
    const stat = lstatSync(path)
    if (stat.isSymbolicLink()) {
      console.error(`runtime-clean: 拒绝删除 symlink ${entry.relPath}`)
      failed++
      continue
    }
    rmSync(path, { recursive: true, force: true })
    removed++
    console.log(`DELETED ${entry.relPath}`)
  } catch (error) {
    console.error(`runtime-clean: 删除失败 ${entry.relPath}：${error instanceof Error ? error.message : String(error)}`)
    failed++
  }
}
if ((danglingWsToPrune.length > 0 || orphanSidsToPrune.length > 0) && reg !== null && orphanPrunePlan.next !== null) {
  try {
    const tmpWs = `${reg.wsPath}.tmp.${process.pid}`
    writeFileSync(tmpWs, `${JSON.stringify(orphanPrunePlan.next, null, 2)}\n`)
    renameSync(tmpWs, reg.wsPath)
    console.log(`PRUNED ${danglingWsToPrune.length} workspace(s) and ${orphanSidsToPrune.length} orphan sessionId(s) from storages/workspace.json`)
  } catch (error) {
    console.error(`runtime-clean: 裁剪 storages/workspace.json 失败：${error instanceof Error ? error.message : String(error)}`)
    failed++
  }
}
console.log(`完成：删除 ${removed} 项；失败 ${failed} 项。`)
process.exit(failed === 0 ? 0 : 1)
