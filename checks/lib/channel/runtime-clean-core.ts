// runtime-clean-core.ts — 运行区布局闭集与清理/审计纯判据（keyless；不做 I/O、不删任何东西）。
//
// 为什么有它：runtime/ 是 gitignored 运行态，曾出现四处账本漂移与“只扫不动”问题
// （npm-cache 因内部 .bin symlink 被整项豁免、instances/ 缺席白名单、run-verdicts 永不过期、
// harness-home 内积攒 _archive-*/_removed-*/_quarantine-* 手工备份）。本模块把 runtime/ 的
// 顶层桶契约、清理规划与结构审计收敛为单一纯函数源；I/O 与删除边界归 CLI 壳（tools/clean/runtime-clean.ts）。
//
// 顶层桶契约（RUNTIME_TOP_LEVEL_BUCKETS）：
// - harness-home/    持久开发 DSH_HOME（核心会话/凭据/deep-research profile 永不自动删；仅允许显式 --prune-home 清垃圾）
// - smoke-workspace/ 默认通道运行态 + 短寿命验证产物（活通道文件在飞时保护；npm-cache/pnpm-store 按缓存可清；run-verdicts 滚动保留）
// - instances/       独立多实例沙箱（run-e2e.ts 的 <name>/{home,state,workspace,runs}，整实例按保留期可清）
// - scenes/          五件套场景包证据（人工清理；审计仅提示裸散文件）
// - 独立实验根：field-sim* / probe-* / explore-* / spike-* / tmp-* / research-tmp / ab-prompts /
//   gate-out / audit / repair-backup：按保留期可清；其余未知名与 symlink 永不候选。

import { fieldOf, isRecord, textOfStrict } from '../shared/unknown-readers.ts'

const DAY_MS = 86_400_000

/** runtime/ 下长期登记的四个顶层工作桶。 */
export const RUNTIME_TOP_LEVEL_BUCKETS = Object.freeze(['harness-home', 'smoke-workspace', 'instances', 'scenes'])

const CONTAINER_ROOTS = new Set(['smoke-workspace'])
const INSTANCE_ROOTS = new Set(['instances'])
const CACHE_CHILD_NAMES = new Set(['npm-cache', 'pnpm-store'])
const ROLLING_PARENTS = new Set(['run-verdicts'])

/** 默认通道在飞时必须保护的 smoke-workspace 控制面与最新产物。 */
export const LIVE_CHANNEL_CHILD_NAMES = new Set([
  'web.log',
  'dev-blackbox.jsonl',
  'dev-blackbox.jsonl.1',
  'run-driver.pid',
  'channel-start.lock',
  'dev-overlay.yml',
  'pack-shipped.json',
  'probe-cache.json',
  'channel-meta.json',
  'run-pack',
  'dashboard.html',
  'latest-verdict.json',
  'run-driver-verdict.json',
  'run-driver-probe-verdict.json',
  'run-driver-probe.html',
  'run-driver-probe.png',
  'run-driver-status.html',
  'run-driver-status.png',
  'run-driver-boot.log',
])

export const STANDALONE_ROOTS = /^(?:field-sim\d*|probe-[a-z0-9][a-z0-9-]*|explore-[a-z0-9][a-z0-9-]*|spike-[a-z0-9][a-z0-9-]*|tmp-[a-z0-9][a-z0-9-]*|research-tmp|ab-prompts|gate-out|audit|repair-backup)$/

const ACTIVE_PROFILE = 'deep-research'
const DEPRECATED_PROFILES = new Set(['research', 'web', 'headless', 'default', 'release-check', 'node_modules'])
const HOME_DEBRIS_RE = /^_(?:archive|removed|quarantine)(?:-|$)/
const SMOKE_SESSION_GROUP_RE = /^--.*-(?:runtime|dev)-smoke-workspace(?:-[^-].*)?--$/

/**
 * 判断某个 runtime/ 顶层条目名是否属于已登记契约（桶、占位/文档或实验根）。
 * @param {string} name
 * @returns {boolean}
 */
export function isRegisteredRuntimeTop(name: string): boolean {
  if (typeof name !== 'string' || name === '' || name.includes('/') || name.includes('\\')) return false
  return RUNTIME_TOP_LEVEL_BUCKETS.includes(name) || STANDALONE_ROOTS.test(name)
}

/**
 * 分类一个 runtime 相对路径；null = 永不候选。
 * @param {string} relPath
 * @returns {'container-child'|'standalone'|'instance'|'cache'|'rolling-child'|null}
 */
export function classifyRuntimePath(
  relPath: string,
): 'container-child' | 'standalone' | 'instance' | 'cache' | 'rolling-child' | null {
  if (typeof relPath !== 'string' || relPath === '') return null
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (normalized.startsWith('/') || normalized.includes('\0')) return null
  const parts = normalized.split('/')
  if (parts.some(part => part === '' || part === '.' || part === '..')) return null
  const at = (index: number): string => parts[index] ?? ''
  if (parts.length === 1) return STANDALONE_ROOTS.test(at(0)) ? 'standalone' : null
  if (parts.length === 2 && INSTANCE_ROOTS.has(at(0)) && !at(1).startsWith('.')) return 'instance'
  if (parts.length === 2 && CONTAINER_ROOTS.has(at(0)) && !at(1).startsWith('.')) {
    if (CACHE_CHILD_NAMES.has(at(1))) return 'cache'
    if (ROLLING_PARENTS.has(at(1))) return null // 滚动目录本身不整棵删，按直接子项滚动裁剪
    return 'container-child'
  }
  if (parts.length === 3 && CONTAINER_ROOTS.has(at(0)) && ROLLING_PARENTS.has(at(1)) && !at(2).startsWith('.')) {
    return 'rolling-child'
  }
  return null
}

/**
 * 分类 harness-home 内部显式垃圾候选（只用于 --prune-home 与审计，默认清理永不触碰）。
 * @param {string} relPath - 相对 harness-home 的路径
 * @returns {'home-debris'|'home-backup'|'deprecated-profile'|'legacy-home-run'|'smoke-session-group'|null}
 */
export function classifyHomeDebris(
  relPath: string,
): 'home-debris' | 'home-backup' | 'deprecated-profile' | 'legacy-home-run' | 'smoke-session-group' | null {
  if (typeof relPath !== 'string' || relPath === '') return null
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (norm.startsWith('/') || norm.includes('\0')) return null
  const parts = norm.split('/')
  if (parts.some(p => p === '' || p === '.' || p === '..')) return null
  const at = (index: number): string => parts[index] ?? ''
  if (parts.length === 1 && HOME_DEBRIS_RE.test(at(0))) return 'home-debris'
  if (parts.length === 2 && at(0) === 'storages' && at(1).startsWith('workspace.json.bak')) return 'home-backup'
  if (parts.length === 2 && at(0) === 'profiles' && at(1) !== ACTIVE_PROFILE && DEPRECATED_PROFILES.has(at(1))) {
    return 'deprecated-profile'
  }
  if (parts.length === 2 && at(0) === 'runs' && !at(1).startsWith('.')) return 'legacy-home-run'
  if (parts.length === 2 && at(0) === 'sessions' && SMOKE_SESSION_GROUP_RE.test(at(1))) return 'smoke-session-group'
  return null
}

/** 规划行（remove/keep 同形：路径 + 尺寸 + 最近 mtime + 判定理由）。 */
interface PlannedEntry {
  relPath: string
  sizeBytes: number
  newestMtimeMs: number
  reason?: string | undefined
}

/** `planRuntimeCleanup` 选项（保留期/缓存/滚动上限/在飞保护）。 */
interface RuntimeCleanupOptions {
  now?: number | undefined
  olderThanDays?: number | undefined
  includeCache?: boolean | undefined
  keepLatest?: number | undefined
  liveChannelActive?: boolean | undefined
}

/** 清理规划结果（cutoff 一并回传，供 CLI 打印口径）。 */
interface RuntimeCleanupPlan {
  cutoff: number
  remove: PlannedEntry[]
  keep: PlannedEntry[]
  removeBytes: number
}

/** `auditRuntimeLayout` 的只读布局快照；数组缺省 = 该面缺席（不判红）。 */
interface RuntimeLayoutSnapshot {
  topNames?: readonly string[] | undefined
  homeChildren?: readonly string[] | undefined
  profileNames?: readonly string[] | undefined
  storageFiles?: readonly string[] | undefined
  runNames?: readonly string[] | undefined
  sessionGroups?: readonly string[] | undefined
  sceneFiles?: readonly string[] | undefined
  danglingWorkspaces?: readonly DanglingWorkspace[] | undefined
  repoRootSessionGroups?: readonly string[] | undefined
  untitledEmptySessions?: readonly string[] | undefined
  orphanSessionIdsCount?: number | undefined
}

/** 登记工作区已不存在的悬空记录（`workspace.json` 的 id/路径对）。 */
interface DanglingWorkspace {
  id: string
  path: string
}

/** 布局审计问题行（area + 仓库相对路径 + 机器可判别 + 人读详情）。 */
interface RuntimeLayoutIssue {
  area: string
  path: string
  kind: string
  detail: string
}

/** `--prune-home` 选项（通道在飞时保护活会话面）。 */
interface HomeCleanupOptions {
  liveChannelActive?: boolean | undefined
}

/** `--prune-home` 规划结果。 */
interface HomeCleanupPlan {
  remove: PlannedEntry[]
  keep: PlannedEntry[]
  removeBytes: number
}

/** `pruneOrphanSessionIds` 结果：裁剪后的 registry（不改原对象）+ 被移除的会话 id。 */
interface PrunedOrphanSessionIds {
  next: Record<string, unknown>
  removedSessionIds: string[]
  deferred?: string
}

/** `pruneDanglingWorkspaces` 结果：裁剪后的 registry（不改原对象）+ 被移除的工作区记录。 */
interface PrunedDanglingWorkspaces {
  next: Record<string, unknown>
  removed: DanglingWorkspace[]
  deferred?: string
}

/** workspace/schedule 等 storage 域的版本；只接受明确支持的 v2 / v3。 */
function workspaceStoreVersion(registry: Record<string, unknown>): 2 | 3 | null {
  const unit = registry.unit
  if (!isRecord(unit)) return null
  return unit.version === 2 || unit.version === 3 ? unit.version : null
}

/**
 * 纯规划：把候选分为 remove / keep；不触盘。
 * @param {readonly unknown[]} entries
 * @param {{
 *   now?: number,
 *   olderThanDays?: number,
 *   includeCache?: boolean,
 *   keepLatest?: number,
 *   liveChannelActive?: boolean,
 * }} [options]
 * @returns {{ cutoff: number, remove: PlannedEntry[], keep: PlannedEntry[], removeBytes: number }}
 */
export function planRuntimeCleanup(entries: readonly unknown[], {
  now = Date.now(),
  olderThanDays = 14,
  includeCache = false,
  keepLatest = 5,
  liveChannelActive = false,
}: RuntimeCleanupOptions = {}): RuntimeCleanupPlan {
  if (!Array.isArray(entries)) throw new Error('runtime-clean: entries 必须是数组')
  if (!Number.isFinite(now)) throw new Error('runtime-clean: now 必须是有限数')
  if (!Number.isFinite(olderThanDays) || olderThanDays < 0) throw new Error('runtime-clean: olderThanDays 必须是非负有限数')
  if (!Number.isInteger(keepLatest) || keepLatest < 0) throw new Error('runtime-clean: keepLatest 必须是非负整数')
  const cutoff = now - olderThanDays * DAY_MS
  const remove: PlannedEntry[] = []
  const keep: PlannedEntry[] = []
  const rollingGroups = new Map<string, PlannedEntry[]>()

  for (const rawEntry of entries) {
    if (rawEntry === null || typeof rawEntry !== 'object') throw new Error('runtime-clean: entry 必须是对象')
    const relPathRaw = fieldOf(rawEntry, 'relPath')
    const relPath = typeof relPathRaw === 'string' ? relPathRaw : textOfStrict(relPathRaw)
    const sizeRaw = fieldOf(rawEntry, 'sizeBytes')
    const mtimeRaw = fieldOf(rawEntry, 'newestMtimeMs')
    const planned: PlannedEntry = {
      relPath,
      sizeBytes: typeof sizeRaw === 'number' && Number.isFinite(sizeRaw) && sizeRaw > 0 ? sizeRaw : 0,
      newestMtimeMs: typeof mtimeRaw === 'number' ? mtimeRaw : Number.NaN,
    }
    const kind = classifyRuntimePath(relPath)
    if (kind === null) {
      keep.push({ ...planned, reason: 'not-allowlisted' })
      continue
    }
    if (kind === 'cache') {
      const rootSymlink = fieldOf(rawEntry, 'rootSymlink')
      if (rootSymlink === true || (rootSymlink === undefined && fieldOf(rawEntry, 'symlink') === true)) {
        keep.push({ ...planned, reason: 'symlink' })
        continue
      }
      if (!Number.isFinite(planned.newestMtimeMs)) {
        keep.push({ ...planned, reason: 'unknown-mtime' })
        continue
      }
      if (includeCache || planned.newestMtimeMs < cutoff) {
        remove.push({ ...planned, reason: includeCache ? 'cache-clean' : 'older-than-cutoff' })
      } else {
        keep.push({ ...planned, reason: 'newer-than-cutoff' })
      }
      continue
    }
    if (fieldOf(rawEntry, 'symlink') === true) {
      keep.push({ ...planned, reason: 'symlink' })
      continue
    }
    if (!Number.isFinite(planned.newestMtimeMs)) {
      keep.push({ ...planned, reason: 'unknown-mtime' })
      continue
    }
    if (kind === 'rolling-child') {
      const parent = relPath.split('/').slice(0, 2).join('/')
      const bucket = rollingGroups.get(parent) ?? []
      bucket.push(planned)
      rollingGroups.set(parent, bucket)
      continue
    }
    if (kind === 'container-child') {
      const childName = relPath.split('/')[1] ?? ''
      if (liveChannelActive && LIVE_CHANNEL_CHILD_NAMES.has(childName)) {
        keep.push({ ...planned, reason: 'live-channel' })
        continue
      }
    }
    if (kind === 'instance' && fieldOf(rawEntry, 'activeLock') === true) {
      keep.push({ ...planned, reason: 'live-instance' })
      continue
    }
    if (planned.newestMtimeMs >= cutoff) {
      keep.push({ ...planned, reason: 'newer-than-cutoff' })
      continue
    }
    remove.push({ ...planned, reason: 'older-than-cutoff' })
  }

  for (const items of rollingGroups.values()) {
    items.sort((a, b) => (b.newestMtimeMs - a.newestMtimeMs) || b.relPath.localeCompare(a.relPath))
    items.forEach((planned, idx) => {
      if (idx < keepLatest) keep.push({ ...planned, reason: 'rolling-keep' })
      else remove.push({ ...planned, reason: 'rolling-excess' })
    })
  }

  remove.sort((a, b) => a.relPath.localeCompare(b.relPath))
  keep.sort((a, b) => a.relPath.localeCompare(b.relPath))
  return { cutoff, remove, keep, removeBytes: remove.reduce((sum, entry) => sum + entry.sizeBytes, 0) }
}

/**
 * 审计 runtime/ 目录布局与结构卫生（纯函数；发现越界根、harness-home 尸体、scenes 散件）。
 * @param {{
 *   topNames?: readonly string[],
 *   homeChildren?: readonly string[],
 *   profileNames?: readonly string[],
 *   storageFiles?: readonly string[],
 *   runNames?: readonly string[],
 *   sessionGroups?: readonly string[],
 *   sceneFiles?: readonly string[],
 *   danglingWorkspaces?: readonly { id: string, path: string }[],
 *   repoRootSessionGroups?: readonly string[],
 *   untitledEmptySessions?: readonly string[],
 *   orphanSessionIdsCount?: number,
 * }} snapshot
 * @returns {Array<{ area: string, path: string, kind: string, detail: string }>}
 */
export function auditRuntimeLayout({
  topNames = [],
  homeChildren = [],
  profileNames = [],
  storageFiles = [],
  runNames = [],
  sessionGroups = [],
  sceneFiles = [],
  danglingWorkspaces = [],
  repoRootSessionGroups = [],
  untitledEmptySessions = [],
  orphanSessionIdsCount = 0,
}: RuntimeLayoutSnapshot = {}): RuntimeLayoutIssue[] {
  const issues: RuntimeLayoutIssue[] = []
  for (const name of topNames) {
    if (name === '.DS_Store') continue
    if (!isRegisteredRuntimeTop(name)) {
      issues.push({ area: 'top-level', path: `runtime/${name}`, kind: 'unregistered-top', detail: '未登记的顶层条目（应迁入既有桶或清理）' })
    }
  }
  const homeAuditGroups: Array<readonly [readonly string[], string, string]> = [
    [homeChildren, '', '禁止在 harness-home 原地保留归档/隔离/删除留尸'],
    [profileNames, 'profiles/', '历史弃用 profile（dev 统一只用 deep-research）'],
    [storageFiles, 'storages/', 'storages 备份残余'],
    [runNames, 'runs/', '契约前的 ad-hoc run 目录'],
    [sessionGroups, 'sessions/', 'smoke/probe 临时工作区污染进持久 dev home 的会话组'],
  ]
  for (const [areaList, prefix, detail] of homeAuditGroups) {
    for (const name of areaList) {
      const rel = `${prefix}${name}`
      if (classifyHomeDebris(rel) !== null) {
        issues.push({ area: 'harness-home', path: `runtime/harness-home/${rel}`, kind: classifyHomeDebris(rel) ?? 'home-debris', detail })
      }
    }
  }
  for (const ws of danglingWorkspaces) {
    issues.push({
      area: 'harness-home',
      path: `runtime/harness-home/storages/workspace.json#${ws.id}`,
      kind: 'dangling-workspace',
      detail: `登记工作区目录已不存在：${ws.path}`,
    })
  }
  for (const group of repoRootSessionGroups) {
    issues.push({
      area: 'harness-home',
      path: `runtime/harness-home/sessions/${group}`,
      kind: 'repo-root-session-group',
      detail: '仓库根目录的未分组探针会话组（研究运行应落在 research-workspace，而非 repo 根）',
    })
  }
  for (const rel of untitledEmptySessions) {
    issues.push({
      area: 'harness-home',
      path: `runtime/harness-home/${rel}`,
      kind: 'untitled-empty-session',
      detail: '零回合无标题空壳会话（冷加载或缓存重建时会在侧栏显示为「未命名」）',
    })
  }
  if (orphanSessionIdsCount > 0) {
    issues.push({
      area: 'harness-home',
      path: 'runtime/harness-home/storages/workspace.json',
      kind: 'orphan-session-ids',
      detail: `workspace.json 中存在 ${orphanSessionIdsCount} 个磁盘会话目录已不存在的悬空引用`,
    })
  }
  for (const name of sceneFiles) {
    issues.push({ area: 'scenes', path: `runtime/scenes/${name}`, kind: 'loose-scene-file', detail: 'scenes/ 根只应放五件套场景包目录，不应平铺散图/散文件' })
  }
  return issues
}

const LIVE_CHANNEL_HOME_REASONS = new Set([
  'smoke-session-group',
  'repo-root-session-group',
  'untitled-empty-session',
  'orphan-projcache',
])

/**
 * 判定 session_projcache 记录是否属于零回合且无标题的废空壳会话。
 * 只要已有 title、有任意 user prompt（lastPromptAt）、或 seq > 3，均返回 false（绝不误伤）。
 * @param {unknown} projRecord
 */
export function isUntitledEmptyProjcache(projRecord: unknown): boolean {
  if (!isRecord(projRecord)) return false
  const rec = projRecord.record
  if (!isRecord(rec)) return false
  const rows = isRecord(rec.rows) ? rec.rows : {}
  const titleRow = isRecord(rows.title) ? rows.title : {}
  const rawTitle = typeof titleRow.val === 'string' ? titleRow.val.trim() : ''
  if (rawTitle !== '') return false
  const metaRow = isRecord(rows.sessionListMetadata) ? rows.sessionListMetadata.val : null
  // BUG-1191：缺 sessionListMetadata 或未显式标记 blank:true 时 fail-closed 保会话，不得凭空标题误删。
  if (!isRecord(metaRow)) return false
  if (metaRow.lastPromptAt !== null && metaRow.lastPromptAt !== undefined) return false
  return metaRow.blank === true
}

/**
 * 规划 `--prune-home` 清理：活通道或带活锁的会话组/空壳一律保留，防止删盘导致在飞 UI 报异常。
 * @param {readonly unknown[]} candidates
 * @param {{ liveChannelActive?: boolean }} [options]
 */
/** BUG-871：候选 home 目录（含祖先）是否包含任一活 session.lock 的绝对路径。 */
export function homeCandidateHasLiveLock(relPath: string, lockPaths: readonly string[]): boolean {
  const normalized = relPath.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
  if (normalized === '') return false
  const needle = `/${normalized}/`
  return lockPaths.some(lockPath => lockPath.replaceAll('\\', '/').includes(needle))
}

export function planHomeCleanup(
  candidates: readonly unknown[],
  { liveChannelActive = false }: HomeCleanupOptions = {},
): HomeCleanupPlan {
  if (!Array.isArray(candidates)) throw new Error('runtime-clean: candidates 必须是数组')
  const remove: PlannedEntry[] = []
  const keep: PlannedEntry[] = []
  for (const rawItem of candidates) {
    if (rawItem === null || typeof rawItem !== 'object') throw new Error('runtime-clean: candidate 必须是对象')
    // 未类型化候选：逐字段判类型后落 PlannedEntry（字段不可信时不猜，按保守默认）。
    const reasonRaw = fieldOf(rawItem, 'reason')
    const reason = typeof reasonRaw === 'string' ? reasonRaw : 'home-debris'
    const relPathRaw = fieldOf(rawItem, 'relPath')
    const relPath = typeof relPathRaw === 'string' ? relPathRaw : textOfStrict(relPathRaw)
    const sizeRaw = fieldOf(rawItem, 'sizeBytes')
    const mtimeRaw = fieldOf(rawItem, 'newestMtimeMs')
    const entry = {
      relPath,
      sizeBytes: typeof sizeRaw === 'number' && Number.isFinite(sizeRaw) && sizeRaw > 0 ? sizeRaw : 0,
      newestMtimeMs: typeof mtimeRaw === 'number' ? mtimeRaw : Number.NaN,
      reason,
    }
    if (fieldOf(rawItem, 'symlink') === true) {
      keep.push({ ...entry, reason: 'symlink' })
      continue
    }
    if (fieldOf(rawItem, 'hasActiveLock') === true) {
      keep.push({ ...entry, reason: 'active-lock' })
      continue
    }
    if (liveChannelActive && LIVE_CHANNEL_HOME_REASONS.has(reason)) {
      keep.push({ ...entry, reason: 'live-channel' })
      continue
    }
    remove.push(entry)
  }
  remove.sort((a, b) => a.relPath.localeCompare(b.relPath))
  keep.sort((a, b) => a.relPath.localeCompare(b.relPath))
  return { remove, keep, removeBytes: remove.reduce((sum, entry) => sum + entry.sizeBytes, 0) }
}

/**
 * 裁剪 `storages/workspace.json` 中磁盘会话目录已不存在的悬空 sessionIds（纯函数，不改原对象）。
 * @param {Record<string, any>} registry
 * @param {(workspacePath: string, sessionId: string) => boolean} sessionExists
 */
export function pruneOrphanSessionIds(
  registry: unknown,
  sessionExists: (sessionId: string) => boolean,
): PrunedOrphanSessionIds {
  if (!isRecord(registry)) {
    throw new Error('runtime-clean: workspace.json 必须是对象')
  }
  if (typeof sessionExists !== 'function') {
    throw new Error('runtime-clean: sessionExists 必须是函数')
  }
  const version = isRecord(registry) ? workspaceStoreVersion(registry) : null
  if (version === null) {
    return { next: registry, removedSessionIds: [], deferred: 'unit.version 不是受支持的 2/3，跳过裁剪' }
  }
  const tables: Record<string, unknown> = isRecord(registry.tables) ? { ...registry.tables } : {}
  if (!isRecord(tables.workspaces) || (version === 3 && !isRecord(tables.environments))) {
    return { next: registry, removedSessionIds: [], deferred: 'workspace 表结构不完整，跳过裁剪' }
  }
  const srcWorkspaces: Record<string, unknown> = isRecord(tables.workspaces) ? tables.workspaces : {}
  const nextWorkspaces: Record<string, unknown> = {}
  const liveIds = new Set<string>()
  const removedSessionIds: string[] = []
  // 任一条记录不是可判定的字符串 sessionIds 数组时，整个裁剪 fail-closed（不写半份 registry）。
  for (const entry of Object.values(srcWorkspaces)) {
    if (!isRecord(entry) || !Array.isArray(entry.sessionIds) || !entry.sessionIds.every(sid => typeof sid === 'string')) {
      return { next: registry, removedSessionIds: [], deferred: 'workspace 记录的 sessionIds 形状不可判定，跳过裁剪' }
    }
  }
  for (const [wsId, entry] of Object.entries(srcWorkspaces)) {
    const record = entry as Record<string, unknown>
    const ids: unknown[] = Array.isArray(record.sessionIds) ? record.sessionIds : []
    const kept: string[] = []
    for (const sid of ids) {
      if (typeof sid === 'string' && sessionExists(sid)) {
        kept.push(sid)
        liveIds.add(sid)
      } else if (typeof sid === 'string') {
        removedSessionIds.push(sid)
      }
    }
    nextWorkspaces[wsId] = { ...record, sessionIds: kept }
  }
  tables.workspaces = nextWorkspaces
  const globalObj: Record<string, unknown> = isRecord(registry.global) ? { ...registry.global } : {}
  if (Array.isArray(globalObj.archivedSessionIds)) {
    globalObj.archivedSessionIds = globalObj.archivedSessionIds.filter((sid: unknown) => typeof sid === 'string' && liveIds.has(sid))
  }
  if (Array.isArray(globalObj.pinnedSessionIds)) {
    globalObj.pinnedSessionIds = globalObj.pinnedSessionIds.filter((sid: unknown) => typeof sid === 'string' && liveIds.has(sid))
  }
  return {
    next: { ...registry, global: globalObj, tables },
    removedSessionIds,
  }
}

/**
 * 裁剪 `storages/workspace.json` 中磁盘路径已不存在的悬空工作区记录（纯函数，不改原对象）。
 * @param {Record<string, any>} registry
 * @param {(workspacePath: string) => boolean} pathExists
 */
export function pruneDanglingWorkspaces(
  registry: unknown,
  pathExists: (workspacePath: string) => boolean,
): PrunedDanglingWorkspaces {
  if (!isRecord(registry)) {
    throw new Error('runtime-clean: workspace.json 必须是对象')
  }
  if (typeof pathExists !== 'function') {
    throw new Error('runtime-clean: pathExists 必须是函数')
  }
  const version = isRecord(registry) ? workspaceStoreVersion(registry) : null
  if (version === null) {
    return { next: registry, removed: [], deferred: 'unit.version 不是受支持的 2/3，跳过裁剪' }
  }
  const tables: Record<string, unknown> = isRecord(registry.tables) ? { ...registry.tables } : {}
  if (!isRecord(tables.workspaces) || (version === 3 && !isRecord(tables.environments))) {
    return { next: registry, removed: [], deferred: 'workspace 表结构不完整，跳过裁剪' }
  }
  const srcWorkspaces: Record<string, unknown> = isRecord(tables.workspaces) ? tables.workspaces : {}
  const environments: Record<string, unknown> = version === 3 && isRecord(tables.environments) ? tables.environments : {}
  const nextWorkspaces: Record<string, unknown> = {}
  const removed: DanglingWorkspace[] = []
  for (const [id, entry] of Object.entries(srcWorkspaces)) {
    const record = isRecord(entry) ? entry : {}
    let wsPath: string | undefined
    if (version === 2) {
      if (typeof record.path === 'string' && record.path.trim() !== '') wsPath = record.path
    } else {
      const environmentId = record.defaultEnvironmentId
      const environment = typeof environmentId === 'string' ? environments[environmentId] : undefined
      const resources = isRecord(environment) ? environment.resources : undefined
      const main: unknown = Array.isArray(resources) ? resources[0] : undefined
      if (isRecord(main) && main.kind === 'dir' && typeof main.path === 'string' && main.path.trim() !== '') wsPath = main.path
    }
    // 无法从目标形态解析主目录（缺 environment/坏资源/非字符串 path）时保留记录，不猜。
    if (wsPath === undefined) {
      nextWorkspaces[id] = entry
    } else if (!pathExists(wsPath)) {
      removed.push({ id, path: wsPath })
    } else {
      nextWorkspaces[id] = entry
    }
  }
  tables.workspaces = nextWorkspaces
  const globalObj: Record<string, unknown> = isRecord(registry.global) ? { ...registry.global } : {}
  if (Array.isArray(globalObj.workspaceIds)) {
    globalObj.workspaceIds = globalObj.workspaceIds.filter((id: unknown) => typeof id === 'string' && Object.hasOwn(nextWorkspaces, id))
  }
  return {
    next: { ...registry, global: globalObj, tables },
    removed,
  }
}
