// runtime-clean-core 回归：白名单/保留期/缓存/滚动/在飞锁保护/harness-home 审计 + 真实临时目录树与 symlink 验证。
// 反证：把 classifyRuntimePath 的 standalone 正则放宽到任意顶层名 → “未知顶层目录”用例红；
// 把 cutoff 比较改成 <= → “恰在 cutoff 当天”用例红；把 cache 的 rootSymlink 检查删掉 → “cache 根自身为 symlink”用例红；还原后绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { lstatSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
  RUNTIME_TOP_LEVEL_BUCKETS,
} from '../../../checks/lib/channel/runtime-clean-core.ts'

interface HomeCandidateInput {
  relPath: string
  sizeBytes?: number
  newestMtimeMs: number
  symlink?: boolean
  hasActiveLock?: boolean
  reason?: string
}

interface PlannedHomeEntry {
  relPath: string
  sizeBytes: number
  newestMtimeMs: number
  reason: string
}

interface HomeCleanupPlan {
  remove: PlannedHomeEntry[]
  keep: PlannedHomeEntry[]
  removeBytes: number
}

interface WorkspaceEntry {
  path: string
  sessionIds: string[]
}

function toPlannedEntries(items: readonly unknown[]): PlannedHomeEntry[] {
  return items.map((item) => {
    assert.ok(item !== null && typeof item === 'object')
    assert.ok('relPath' in item && typeof item.relPath === 'string')
    assert.ok('sizeBytes' in item && typeof item.sizeBytes === 'number')
    assert.ok('newestMtimeMs' in item && typeof item.newestMtimeMs === 'number')
    assert.ok('reason' in item && typeof item.reason === 'string')
    return {
      relPath: item.relPath,
      sizeBytes: item.sizeBytes,
      newestMtimeMs: item.newestMtimeMs,
      reason: item.reason,
    }
  })
}

function planHome(
  candidates: readonly HomeCandidateInput[],
  options?: { liveChannelActive?: boolean },
): HomeCleanupPlan {
  const raw = planHomeCleanup(candidates, options)
  const rawRemove: readonly unknown[] = raw.remove
  const rawKeep: readonly unknown[] = raw.keep
  return {
    remove: toPlannedEntries(rawRemove),
    keep: toPlannedEntries(rawKeep),
    removeBytes: raw.removeBytes,
  }
}

function parseWorkspacesMap(raw: unknown): Record<string, WorkspaceEntry> {
  assert.ok(raw !== null && typeof raw === 'object' && !Array.isArray(raw))
  const out: Record<string, WorkspaceEntry> = {}
  for (const id of Object.keys(raw)) {
    const entry: unknown = Object.getOwnPropertyDescriptor(raw, id)?.value
    assert.ok(entry !== null && typeof entry === 'object')
    assert.ok('path' in entry && typeof entry.path === 'string')
    assert.ok('sessionIds' in entry && Array.isArray(entry.sessionIds))
    const sessionIds: string[] = []
    for (const sid of entry.sessionIds) {
      assert.equal(typeof sid, 'string')
      if (typeof sid === 'string') sessionIds.push(sid)
    }
    out[id] = { path: entry.path, sessionIds }
  }
  return out
}

function readNextRegistry(g: unknown, t: unknown): {
  global: { workspaceIds: string[]; archivedSessionIds: string[]; pinnedSessionIds: string[] }
  tables: { workspaces: Record<string, WorkspaceEntry> }
} {
  assert.ok(g !== null && typeof g === 'object')
  assert.ok(t !== null && typeof t === 'object')
  const gEntries = new Map<string, unknown>(Object.entries(g))
  const readIdList = (key: string): string[] => {
    const val = gEntries.get(key)
    if (!Array.isArray(val)) return []
    return val.filter((x): x is string => typeof x === 'string')
  }
  assert.ok('workspaces' in t)
  return {
    global: {
      workspaceIds: readIdList('workspaceIds'),
      archivedSessionIds: readIdList('archivedSessionIds'),
      pinnedSessionIds: readIdList('pinnedSessionIds'),
    },
    tables: { workspaces: parseWorkspacesMap(t.workspaces) },
  }
}

function pruneWorkspaces(
  registry: Record<string, unknown>,
  pathExists: (workspacePath: string) => boolean,
) {
  const res = pruneDanglingWorkspaces(registry, pathExists)
  const nextGlobal: unknown = res.next.global
  const nextTables: unknown = res.next.tables
  return { removed: res.removed, next: readNextRegistry(nextGlobal, nextTables) }
}

function pruneOrphans(
  registry: Record<string, unknown>,
  sessionExists: (sessionId: string) => boolean,
) {
  const res = pruneOrphanSessionIds(registry, sessionExists)
  const nextGlobal: unknown = res.next.global
  const nextTables: unknown = res.next.tables
  return { removedSessionIds: res.removedSessionIds, next: readNextRegistry(nextGlobal, nextTables) }
}

const DAY = 86_400_000
const NOW = Date.UTC(2026, 10, 4, 0, 0, 0)
const old = (days = 30) => NOW - days * DAY
const fresh = (days = 1) => NOW - days * DAY

test('classifyRuntimePath：只认白名单桶/实例/缓存/滚动/实验根，永不认 harness-home / scenes / 未知 / 穿越', () => {
  assert.equal(classifyRuntimePath('field-sim'), 'standalone')
  assert.equal(classifyRuntimePath('field-sim2'), 'standalone')
  assert.equal(classifyRuntimePath('probe-sessions-2026-10-18'), 'standalone')
  assert.equal(classifyRuntimePath('explore-20261026'), 'standalone')
  assert.equal(classifyRuntimePath('tmp-scratch'), 'standalone')
  assert.equal(classifyRuntimePath('research-tmp'), 'standalone')
  assert.equal(classifyRuntimePath('smoke-workspace/old-run'), 'container-child')
  assert.equal(classifyRuntimePath('smoke-workspace/npm-cache'), 'cache')
  assert.equal(classifyRuntimePath('smoke-workspace/pnpm-store'), 'cache')
  assert.equal(classifyRuntimePath('smoke-workspace/run-verdicts'), null, '滚动目录根本身不是整棵删除目标')
  assert.equal(classifyRuntimePath('smoke-workspace/run-verdicts/2026-12-03-up'), 'rolling-child')
  assert.equal(classifyRuntimePath('instances/agent'), 'instance')
  assert.equal(classifyRuntimePath('instances'), null, 'instances 容器根本身不是候选')
  assert.equal(classifyRuntimePath('instances/agent/home'), null, '实例按整包清理，不拆删内层子项')
  assert.equal(classifyRuntimePath('scenes/case-a'), null, 'scenes 是运行证据，不在工具范围')
  assert.equal(classifyRuntimePath('smoke-workspace'), null, '容器根本身不是候选')
  assert.equal(classifyRuntimePath('harness-home'), null)
  assert.equal(classifyRuntimePath('harness-home/sessions'), null)
  assert.equal(classifyRuntimePath('unknown-dir'), null)
  assert.equal(classifyRuntimePath('smoke-workspace/a/b'), null, '只清直接子项或已登记滚动子项，不递归猜')
  assert.equal(classifyRuntimePath('smoke-workspace/.gitkeep'), null, '点文件（目录占位）不是清理目标')
  assert.equal(classifyRuntimePath('../escape'), null)
  assert.equal(classifyRuntimePath('/tmp/escape'), null)
})

test('planRuntimeCleanup：整棵子树过期才删；新子树、symlink、未知根保留；临界当天保留', () => {
  const entries = [
    { relPath: 'field-sim', sizeBytes: 39 * 1024 * 1024, newestMtimeMs: old(30) },
    { relPath: 'probe-save', sizeBytes: 36 * 1024 * 1024, newestMtimeMs: old(20) },
    { relPath: 'smoke-workspace/old-run', sizeBytes: 10 * 1024 * 1024, newestMtimeMs: old(40) },
    { relPath: 'smoke-workspace/fresh-run', sizeBytes: 20 * 1024 * 1024, newestMtimeMs: fresh(1) },
    { relPath: 'harness-home', sizeBytes: 386 * 1024 * 1024, newestMtimeMs: old(90) },
    { relPath: 'unknown-dir', sizeBytes: 1, newestMtimeMs: old(90) },
    { relPath: 'smoke-workspace/linked', sizeBytes: 1, newestMtimeMs: old(90), symlink: true },
    { relPath: 'probe-odd', sizeBytes: 1, newestMtimeMs: Number.NaN },
  ]
  const plan = planRuntimeCleanup(entries, { now: NOW, olderThanDays: 14 })
  assert.deepEqual(plan.remove.map(entry => entry.relPath), ['field-sim', 'probe-save', 'smoke-workspace/old-run'])
  assert.equal(plan.removeBytes, (39 + 36 + 10) * 1024 * 1024)
  const kept = new Map(plan.keep.map(entry => [entry.relPath, entry.reason]))
  assert.equal(kept.get('smoke-workspace/fresh-run'), 'newer-than-cutoff')
  assert.equal(kept.get('harness-home'), 'not-allowlisted')
  assert.equal(kept.get('unknown-dir'), 'not-allowlisted')
  assert.equal(kept.get('smoke-workspace/linked'), 'symlink')
  assert.equal(kept.get('probe-odd'), 'unknown-mtime')

  const cutoff = NOW - 14 * DAY
  const eq = planRuntimeCleanup([
    { relPath: 'field-sim', sizeBytes: 1, newestMtimeMs: cutoff },
    { relPath: 'field-sim2', sizeBytes: 1, newestMtimeMs: cutoff - 1 },
  ], { now: NOW, olderThanDays: 14 })
  assert.deepEqual(eq.remove.map(entry => entry.relPath), ['field-sim2'])
})

test('planRuntimeCleanup：缓存内部 symlink 不阻断清理（rootSymlink 仍拒绝）；活通道/活实例锁保护；滚动上限裁剪', () => {
  const entries = [
    { relPath: 'smoke-workspace/npm-cache', sizeBytes: 113 * 1024 * 1024, newestMtimeMs: fresh(1), symlink: true, rootSymlink: false },
    { relPath: 'smoke-workspace/pnpm-store', sizeBytes: 10 * 1024 * 1024, newestMtimeMs: old(30), symlink: true, rootSymlink: true },
    { relPath: 'smoke-workspace/web.log', sizeBytes: 4096, newestMtimeMs: old(30) },
    { relPath: 'smoke-workspace/channel-meta.json', sizeBytes: 512, newestMtimeMs: old(30) },
    { relPath: 'smoke-workspace/cdp-ask-old', sizeBytes: 4096, newestMtimeMs: old(30) },
    { relPath: 'instances/busy', sizeBytes: 1024, newestMtimeMs: old(30), activeLock: true },
    { relPath: 'instances/idle', sizeBytes: 2048, newestMtimeMs: old(30), activeLock: false },
    { relPath: 'smoke-workspace/run-verdicts/2026-12-03-up', sizeBytes: 100, newestMtimeMs: fresh(1) },
    { relPath: 'smoke-workspace/run-verdicts/2026-12-02-up', sizeBytes: 100, newestMtimeMs: fresh(2) },
    { relPath: 'smoke-workspace/run-verdicts/2026-12-01-up', sizeBytes: 100, newestMtimeMs: fresh(3) },
  ]
  const plan = planRuntimeCleanup(entries, {
    now: NOW,
    olderThanDays: 0,
    includeCache: true,
    keepLatest: 2,
    liveChannelActive: true,
  })
  assert.deepEqual(
    plan.remove.map(e => e.relPath),
    ['instances/idle', 'smoke-workspace/cdp-ask-old', 'smoke-workspace/npm-cache', 'smoke-workspace/run-verdicts/2026-12-01-up'],
  )
  const kept = new Map(plan.keep.map(e => [e.relPath, e.reason]))
  assert.equal(kept.get('smoke-workspace/pnpm-store'), 'symlink', 'cache 根自身是 symlink 时仍拒绝')
  assert.equal(kept.get('smoke-workspace/web.log'), 'live-channel', '通道在飞时即使 olderThanDays=0 也不删控制面')
  assert.equal(kept.get('smoke-workspace/channel-meta.json'), 'live-channel', 'channel-meta.json 是已知控制面，活通道不按未知残留删')
  assert.equal(kept.get('instances/busy'), 'live-instance', '活跃锁实例不可删')
  assert.equal(kept.get('smoke-workspace/run-verdicts/2026-12-03-up'), 'rolling-keep')
  assert.equal(kept.get('smoke-workspace/run-verdicts/2026-12-02-up'), 'rolling-keep')
})

test('classifyHomeDebris & auditRuntimeLayout：识别历史留尸/弃用 profile/smoke 污染会话与 scenes 裸件，不误伤活跃核心', () => {
  assert.equal(classifyHomeDebris('_archive-2026-11-04'), 'home-debris')
  assert.equal(classifyHomeDebris('_removed-smoke-sessions-20261028'), 'home-debris')
  assert.equal(classifyHomeDebris('_quarantine-2026-11-04'), 'home-debris')
  assert.equal(classifyHomeDebris('storages/workspace.json.bak-20261104'), 'home-backup')
  assert.equal(classifyHomeDebris('profiles/research'), 'deprecated-profile')
  assert.equal(classifyHomeDebris('profiles/deep-research'), null, '当前主线 profile 永不标为垃圾')
  assert.equal(classifyHomeDebris('runs/cn-ai-chip-adoption'), 'legacy-home-run')
  assert.equal(classifyHomeDebris('sessions/--Users-x-runtime-smoke-workspace-cdp-ask-1--'), 'smoke-session-group')
  assert.equal(classifyHomeDebris('sessions/--Users-x-research-workspace--'), null, '主工作区会话永不误判')
  assert.equal(classifyHomeDebris('settings.json'), null)

  assert.deepEqual(
    auditRuntimeLayout({
      topNames: [...RUNTIME_TOP_LEVEL_BUCKETS, '.DS_Store'],
      homeChildren: ['settings.json', 'profiles', 'sessions', 'storages'],
      profileNames: ['deep-research'],
      storageFiles: ['workspace.json'],
      runNames: [],
      sessionGroups: ['--Users-x-research-workspace--'],
      sceneFiles: [],
    }),
    [],
  )

  const issues = auditRuntimeLayout({
    topNames: ['harness-home', 'rogue-dir'],
    homeChildren: ['_archive-2026-11-04'],
    profileNames: ['deep-research', 'research'],
    storageFiles: ['workspace.json', 'workspace.json.bak2'],
    runNames: ['old-run'],
    sessionGroups: ['--Users-x-runtime-smoke-workspace--'],
    sceneFiles: ['loose.png'],
  })
  assert.deepEqual(
    issues.map(i => i.kind),
    ['unregistered-top', 'home-debris', 'deprecated-profile', 'home-backup', 'legacy-home-run', 'smoke-session-group', 'loose-scene-file'],
  )
})

test('planRuntimeCleanup：真实临时 filesystem（symlink + utimes 回拨 mtime）保护软链与未到期树；非法参数 fail-loud', () => {
  const dir = mkdtempSync(join(tmpdir(), 'runtime-clean-spec-'))
  try {
    const oldFile = join(dir, 'old-file.log')
    const linkTarget = join(dir, 'outside.txt')
    const sym = join(dir, 'sym')
    writeFileSync(oldFile, 'stale')
    writeFileSync(linkTarget, 'keep')
    symlinkSync(linkTarget, sym)
    const thirtyDaysAgo = new Date(NOW - 30 * DAY)
    utimesSync(oldFile, thirtyDaysAgo, thirtyDaysAgo)

    const entries = [
      { relPath: 'field-sim', sizeBytes: statSync(oldFile).size, newestMtimeMs: statSync(oldFile).mtimeMs },
      { relPath: 'smoke-workspace/linked', sizeBytes: 0, newestMtimeMs: statSync(oldFile).mtimeMs, symlink: lstatSync(sym).isSymbolicLink() },
    ]
    const fsPlan = planRuntimeCleanup(entries, { now: NOW, olderThanDays: 14 })
    assert.deepEqual(fsPlan.remove.map(e => e.relPath), ['field-sim'])
    assert.equal(fsPlan.keep.find(e => e.relPath === 'smoke-workspace/linked')?.reason, 'symlink')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  assert.deepEqual(planRuntimeCleanup([], { now: NOW }).remove, [])
  assert.throws(() => Reflect.apply(planRuntimeCleanup, undefined, [null]), /entries 必须是数组/)
  assert.throws(() => planRuntimeCleanup([], { now: Number.NaN }), /now 必须是有限数/)
  assert.throws(() => planRuntimeCleanup([], { olderThanDays: -1 }), /olderThanDays/)
  assert.throws(() => planRuntimeCleanup([], { keepLatest: -1 }), /keepLatest/)
})

test('planHomeCleanup & pruneDanglingWorkspaces：活通道/活锁时保护 smoke 会话组，空闲时可清并同步裁掉悬空 workspace.json', () => {
  const candidates = [
    { relPath: 'harness-home/_archive-old', sizeBytes: 10, newestMtimeMs: old(30), symlink: false, reason: 'home-debris' },
    { relPath: 'harness-home/sessions/--Users-x-runtime-smoke-workspace-cdp-ask-1--', sizeBytes: 20, newestMtimeMs: fresh(1), symlink: false, reason: 'smoke-session-group' },
    { relPath: 'harness-home/sessions/--Users-x-runtime-smoke-workspace-cdp-ask-2--', sizeBytes: 30, newestMtimeMs: old(30), symlink: false, reason: 'smoke-session-group', hasActiveLock: true },
  ]
  const livePlan = planHome(candidates, { liveChannelActive: true })
  assert.deepEqual(livePlan.remove.map(c => c.relPath), ['harness-home/_archive-old'])
  const liveKept = new Map(livePlan.keep.map(c => [c.relPath, c.reason]))
  assert.equal(liveKept.get('harness-home/sessions/--Users-x-runtime-smoke-workspace-cdp-ask-1--'), 'live-channel')
  assert.equal(liveKept.get('harness-home/sessions/--Users-x-runtime-smoke-workspace-cdp-ask-2--'), 'active-lock')

  const idlePlan = planHome(candidates, { liveChannelActive: false })
  assert.deepEqual(
    idlePlan.remove.map(c => c.relPath),
    ['harness-home/_archive-old', 'harness-home/sessions/--Users-x-runtime-smoke-workspace-cdp-ask-1--'],
  )
  assert.equal(idlePlan.keep.find(c => c.relPath.endsWith('cdp-ask-2--'))?.reason, 'active-lock')

  const registry = {
    unit: { name: 'workspace', version: 2 },
    global: { initialized: true, workspaceIds: ['ws-ok', 'ws-dead'] },
    tables: {
      workspaces: {
        'ws-ok': { path: '/repo/research-workspace', sessionIds: ['s1'] },
        'ws-dead': { path: '/repo/runtime/smoke-workspace/cdp-ask-1', sessionIds: ['s2'] },
      },
    },
  }
  const pruned = pruneWorkspaces(registry, p => p === '/repo/research-workspace')
  assert.deepEqual(pruned.removed.map(r => r.id), ['ws-dead'])
  assert.deepEqual(pruned.next.global.workspaceIds, ['ws-ok'])
  assert.deepEqual(Object.keys(pruned.next.tables.workspaces), ['ws-ok'])
})

test('isUntitledEmptyProjcache & pruneOrphanSessionIds & auditRuntimeLayout：识别零回合未命名空壳并剔除悬空会话绑定', () => {
  assert.equal(isUntitledEmptyProjcache({
    record: { rows: { title: { seq: 3, val: null }, sessionListMetadata: { val: { blank: true, lastPromptAt: null } } } },
  }), true)
  assert.equal(isUntitledEmptyProjcache({
    record: { rows: { title: { seq: 18, val: null }, sessionListMetadata: { val: { blank: false, lastPromptAt: 1700000000 } } } },
  }), false)
  assert.equal(isUntitledEmptyProjcache({
    record: { rows: { title: { seq: 18, val: '头部GPU显卡游戏选购对比' }, sessionListMetadata: { val: { blank: false, lastPromptAt: 1700000000 } } } },
  }), false)

  const liveProtected = planHome([
    { relPath: 'harness-home/sessions/grp/session-empty', sizeBytes: 10, newestMtimeMs: old(1), reason: 'untitled-empty-session' },
    { relPath: 'harness-home/sessions/repo-root', sizeBytes: 10, newestMtimeMs: old(1), reason: 'repo-root-session-group' },
  ], { liveChannelActive: true })
  assert.equal(liveProtected.remove.length, 0)
  assert.deepEqual(liveProtected.keep.map(x => x.reason), ['live-channel', 'live-channel'])

  const orphanPruned = pruneOrphans({
    unit: { name: 'workspace', version: 2 },
    global: { initialized: true, workspaceIds: ['ws1'], archivedSessionIds: ['s1', 's-gone'], pinnedSessionIds: ['s1', 's-gone'] },
    tables: { workspaces: { ws1: { path: '/repo/research-workspace', sessionIds: ['s1', 's-gone'] } } },
  }, sid => sid === 's1')
  assert.deepEqual(orphanPruned.removedSessionIds, ['s-gone'])
  assert.deepEqual(orphanPruned.next.tables.workspaces.ws1?.sessionIds, ['s1'])
  assert.deepEqual(orphanPruned.next.global.archivedSessionIds, ['s1'])
  assert.deepEqual(orphanPruned.next.global.pinnedSessionIds, ['s1'])

  const issues = auditRuntimeLayout({
    repoRootSessionGroups: ['--Users-x-repo--'],
    untitledEmptySessions: ['sessions/grp/s-empty'],
    orphanSessionIdsCount: 2,
  })
  assert.deepEqual(issues.map(i => i.kind), ['repo-root-session-group', 'untitled-empty-session', 'orphan-session-ids'])
})

test('Workspace v3：按 environments 主目录判悬空，未知环境/版本 fail-closed；sessionId 按全局存在性裁剪', () => {
  const v3 = {
    unit: { name: 'workspace', version: 3 },
    global: { initialized: true, workspaceIds: ['ws-ok', 'ws-dead', 'ws-unresolved'], archivedSessionIds: ['s1', 's-gone'], pinnedSessionIds: ['s2'] },
    tables: {
      workspaces: {
        'ws-ok': { title: 'ok', defaultEnvironmentId: 'env-ok', sessionIds: ['s1', 's-gone'] },
        'ws-dead': { title: 'dead', defaultEnvironmentId: 'env-dead', sessionIds: ['s3'] },
        'ws-unresolved': { title: 'unresolved', defaultEnvironmentId: 'env-missing', sessionIds: ['s2'] },
      },
      environments: {
        'env-ok': { resources: [{ kind: 'dir', path: '/repo/ok' }] },
        'env-dead': { resources: [{ kind: 'dir', path: '/repo/dead' }] },
      },
    },
  }
  const pruned = pruneDanglingWorkspaces(v3, p => p === '/repo/ok')
  assert.deepEqual(pruned.removed, [{ id: 'ws-dead', path: '/repo/dead' }])
  const keptTables = pruned.next.tables
  assert.ok(typeof keptTables === 'object' && keptTables !== null)
  const keptWorkspaces: unknown = Reflect.get(keptTables, 'workspaces')
  assert.ok(typeof keptWorkspaces === 'object' && keptWorkspaces !== null)
  assert.deepEqual(Object.keys(keptWorkspaces).sort(), ['ws-ok', 'ws-unresolved'], '缺环境/无法解析主目录的记录必须保留')

  const orphans = pruneOrphanSessionIds(pruned.next, sid => sid === 's1' || sid === 's2')
  assert.deepEqual(orphans.removedSessionIds, ['s-gone'])
  const orphanTables = orphans.next.tables
  assert.ok(typeof orphanTables === 'object' && orphanTables !== null)
  const afterWorkspaces: unknown = Reflect.get(orphanTables, 'workspaces')
  assert.ok(typeof afterWorkspaces === 'object' && afterWorkspaces !== null)
  const okRecord: unknown = Reflect.get(afterWorkspaces, 'ws-ok')
  const unresolvedRecord: unknown = Reflect.get(afterWorkspaces, 'ws-unresolved')
  assert.ok(typeof okRecord === 'object' && okRecord !== null)
  assert.ok(typeof unresolvedRecord === 'object' && unresolvedRecord !== null)
  assert.deepEqual(Reflect.get(okRecord, 'sessionIds'), ['s1'])
  assert.deepEqual(Reflect.get(unresolvedRecord, 'sessionIds'), ['s2'])
  const globalAfter = orphans.next.global
  assert.ok(typeof globalAfter === 'object' && globalAfter !== null)
  assert.deepEqual(Reflect.get(globalAfter, 'archivedSessionIds'), ['s1'])
  assert.deepEqual(Reflect.get(globalAfter, 'pinnedSessionIds'), ['s2'])

  const unknownVersion = { ...v3, unit: { name: 'workspace', version: 4 } }
  const unknownDangling = pruneDanglingWorkspaces(unknownVersion, () => false)
  assert.deepEqual(unknownDangling.removed, [])
  assert.equal(unknownDangling.next, unknownVersion, '未知版本必须原样返回，不猜也不改')
  assert.match(unknownDangling.deferred ?? '', /version/)
  const unknownOrphans = pruneOrphanSessionIds(unknownVersion, () => false)
  assert.deepEqual(unknownOrphans.removedSessionIds, [])
  assert.equal(unknownOrphans.next, unknownVersion)
  assert.match(unknownOrphans.deferred ?? '', /version/)

  const brokenTables = { ...v3, tables: { workspaces: v3.tables.workspaces } }
  assert.equal(pruneDanglingWorkspaces(brokenTables, () => false).deferred !== undefined, true, 'v3 缺 environments 表必须 fail-closed')
})

// 负例留证 2026-12-20：BUG-871——runtime-clean 的 `insideRuntime` 只用词法 relative：runtime/harness-home
// 是指向外部的 symlink 时子项（非 symlink）被 rmSync 递归跨出 runtime 删盘；collectHomeDebris 也从不填
// hasActiveLock（planHomeCleanup 的 active-lock 支路成死代码）→ --prune-home --yes 能删活会话。
test('BUG-871 runtime-clean：hasActiveLock 由活锁路径映射；insideRuntime 用 realpath 双边界', () => {
  const lock = '/repo/runtime/harness-home/sessions/--x--/s1/session.lock'
  assert.equal(homeCandidateHasLiveLock('harness-home/sessions/--x--', [lock]), true, '祖先会话组含活锁必须保')
  assert.equal(homeCandidateHasLiveLock('harness-home/sessions/--x--/s1', [lock]), true, '会话目录本身含活锁必须保')
  assert.equal(homeCandidateHasLiveLock('harness-home/sessions/--y--', [lock]), false)
  const src = readFileSync(join(process.cwd(), 'tools/clean/runtime-clean.ts'), 'utf8')
  assert.match(src, /rootReal = realpathSync\(RUNTIME\)/, 'insideRuntime 必须 realpath RUNTIME')
  assert.match(src, /targetReal = realpathSync\(path\)/, 'insideRuntime 必须 realpath 目标（拦 symlink 外逃）')
  assert.match(src, /scanLiveSessionLocks\(HARNESS_HOME/, 'collectHomeDebris 必须用活锁扫描填充 hasActiveLock')
  assert.match(src, /hasActiveLock/, 'HomeCandidate 必须带 hasActiveLock')
})

// 负例留证 2026-12-23：BUG-1191 — isUntitledEmptyProjcache 缺失 sessionListMetadata 或 blank!==true 时 fail-closed。
test('BUG-1191: isUntitledEmptyProjcache fails closed when sessionListMetadata is absent or blank !== true', () => {
  assert.equal(isUntitledEmptyProjcache({ record: { rows: {} } }), false)
  assert.equal(isUntitledEmptyProjcache({ record: { rows: { title: { val: '', seq: 1 } } } }), false)
  assert.equal(isUntitledEmptyProjcache({ record: { rows: { title: { val: '', seq: 1 }, sessionListMetadata: { val: { blank: true, lastPromptAt: null } } } } }), true)
})
