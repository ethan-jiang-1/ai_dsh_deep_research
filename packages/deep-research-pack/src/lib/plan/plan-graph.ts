/**
 * plan-graph.ts —— 「研究图谱」的 Team 任务图纯折算（fail-soft，永不 throw；keyless 单测面）。
 *
 * 数据面全部是既有 DSH 投影的**结构性子集**（不 import React、不 import vendor 类型）：
 * - `levelsOf` / `wavesOf`：Team 任务板（`agentTeam` 投影）→ 最长路径分层 + 波次；
 * - `attentionOf` / `countsOf`：任务 + 队员状态（roster phase + `useSessionStatus.running`）→
 *   「需要你注意」条与头部计数；
 * - `workerChipsOf`：队员会话的 `subagentCatalog` 投影 → 二层 worker chip；
 * - `plan.md` 节点表解析 / 查询 / 稳定性提示已拆到 `plan-index.ts`（2026-10-28 卫生轮）：
 *   本件只算 Team 任务图（分层/波次/注意力/计数/worker chips），不读文件文本。
 *
 * 诚实纪律（页签定位 = 依赖形状 + worker 层 + 异常注意力，不是第二个任务板）：
 * - Team 任务状态只有 `pending | in_progress | completed | deleted`——**没有 failed**。本模块
 *   从不发明 failed：失败只以「owner 会话 failed」（roster phase）的事实出现；
 * - 卡住是**启发式**（in_progress + owner 当前不在运行）：文案必须写「可能卡住」，不是事实；
 * - 不猜年龄：没有 `since` 时间戳就不编造「已经 N 分钟」，只如实说状态；
 * - 缺 blocker 忽略、成环钳在节点数 - 1（company `dag.ts` 同款），畸形输入退化为空结果。
 */
import { translateZh, type PackTranslate } from '../shared/i18n.ts'
import { asRecord } from '../shared/text-fold.ts'

/** 图谱任务的最小结构（`agentTeam` 的 `TeamTaskView` 可直接传入）。 */
interface GraphTask {
  readonly id: string
  readonly subject?: string
  readonly description?: string
  /** Team 任务状态：`pending` / `in_progress` / `completed` / `deleted`（没有 failed）。 */
  readonly status?: string
  readonly blockedBy?: readonly string[]
  readonly ownerName?: string
  /** 可选的 owner 会话 id（`TeamTaskView` 只有 ownerName；留作更强 join 的接入位）。 */
  readonly ownerId?: string
  readonly ready?: boolean
  readonly revision?: number
  /** 当前状态被首次观察到的时刻（epoch ms）；缺失时不猜年龄。 */
  readonly since?: number
}

/** 一层波次（level = 最长路径深度，根 = 0）。 */
export interface Wave<T extends GraphTask = GraphTask> {
  readonly level: number
  readonly tasks: readonly T[]
}

/** 头部计数（running / ready / stalled 三数是页签标题行的事实源）。 */
interface GraphCounts {
  readonly total: number
  readonly running: number
  readonly ready: number
  readonly stalled: number
  readonly done: number
}

/** 注意力条目的原因（结构性判据；不含「任务失败」——Team 没有这个状态）。 */
type AttentionReason = 'unassigned' | 'stalled' | 'owner-failed' | 'blocked-too-long'

/** 注意力条目的严重度：critical = owner 会话失败；warning = 待派/可能卡住；info = 阻塞偏久。 */
type AttentionSeverity = 'critical' | 'warning' | 'info'

/** 一条「需要你注意」（task id + 原因 + 严重度 + 人话说明；不冒充事实）。 */
export interface AttentionItem {
  readonly taskId: string
  readonly reason: AttentionReason
  readonly severity: AttentionSeverity
  readonly message: string
  readonly ownerName?: string
  /** 观察到的持续时长（仅当 `since` 已知）。 */
  readonly ageMs?: number
  /** 年龄已知且超过对应阈值。 */
  readonly overdue: boolean
}

/** 注意力阈值（毫秒）；只用于「超时」标注与 blocked 的入场门。 */
interface AttentionThresholds {
  readonly unassignedMs?: number
  readonly stalledMs?: number
  readonly blockedMs?: number
}

/** 默认阈值：待派 5 分钟、可能卡住 5 分钟、阻塞 15 分钟（设计 = 只提示不裁判）。 */
export const DEFAULT_ATTENTION_THRESHOLDS: AttentionThresholds = {
  unassignedMs: 5 * 60_000,
  stalledMs: 5 * 60_000,
  blockedMs: 15 * 60_000,
}

/** 一个队员的观察状态（roster phase + 会话 running + 可选观察起点）。 */
export interface MemberStatus {
  /** roster phase：`active` / `inactive` / `provisioning` / `failed`。 */
  readonly phase?: string | undefined
  /** `useSessionStatus.get(id)?.running`；`undefined` = 尚未观测到基线。 */
  readonly running?: boolean | undefined
  /** 当前状态被首次观察到的时刻（epoch ms）；缺失时不猜年龄。 */
  readonly since?: number | undefined
}

/** 队员状态查询面：按 owner 名（或 ownerId）索引的记录或 Map。 */
type MemberStatusLookup =
  | Readonly<Record<string, MemberStatus | undefined>>
  | ReadonlyMap<string, MemberStatus>

/** 一层 worker 目录条目（`subagentCatalog` 投影的结构性子集）。 */
interface WorkerCatalogEntry {
  readonly id: string
  readonly mode?: string
  readonly label?: string
  readonly createdAt?: number
}

/** worker 生命周期模式（未知值归一为 `unknown`）。 */
type WorkerMode = 'one-shot' | 'external' | 'continuable' | 'unknown'

/** worker 忙闲（会话状态投影；`unknown` = 尚未观测）。 */
type WorkerRunStatus = 'running' | 'inactive' | 'unknown'

/** 一个 worker chip。 */
export interface WorkerChip {
  readonly memberId: string
  readonly id: string
  readonly mode: WorkerMode
  readonly label: string
  /** label 是否真实存在（为空时 label = `worker`，不编造名字）。 */
  readonly named: boolean
  readonly status: WorkerRunStatus
  readonly createdAt?: number
}

const SEVERITY_RANK: Record<AttentionSeverity, number> = { critical: 0, warning: 1, info: 2 }
const KNOWN_MODES = new Set<string>(['one-shot', 'external', 'continuable', 'unknown'])

/** 列表护栏：非数组/畸形条目退化为空，保证纯函数不 throw。 */
function asTasks(tasks: readonly GraphTask[] | null | undefined): readonly GraphTask[] {
  const rawTasks: unknown = tasks
  if (!Array.isArray(rawTasks) || tasks === null || tasks === undefined) return []
  const out: GraphTask[] = []
  for (const item of tasks) {
    const rec = asRecord(item)
    if (rec === null || typeof rec.id !== 'string' || rec.id === '') continue
    out.push(item)
  }
  return out
}

/** task id 的数字尾巴（`task-12` → 12、`N3` → 3）；没有则 undefined。 */
function numericSuffix(id: string): number | undefined {
  const match = /(\d+)\s*$/.exec(id)
  const digits = match?.[1]
  if (digits === undefined) return undefined
  const value = Number(digits)
  return Number.isSafeInteger(value) ? value : undefined
}

/**
 * 最长路径分层：`level(n) = max(level(blocker) + 1)`，根 = 0。
 * 缺失的 blocker 忽略（悬空依赖不是本模块能裁的事）；自环忽略；成环不挂——层级钳在
 * `节点数 - 1`，松弛轮数上限 = 节点数（company `dag.ts` 同款，画布/波次数因此有界）。
 * @param tasks - 任务行（`agentTeam` 的 `TeamTaskView` 可直接传入）。
 * @returns 任务 id → 层级。
 */
export function levelsOf(tasks: readonly GraphTask[] | null | undefined): Map<string, number> {
  const list = asTasks(tasks)
  const levels = new Map<string, number>()
  for (const task of list) levels.set(task.id, 0)
  const ceiling = Math.max(0, levels.size - 1)
  for (let round = 0; round < Math.max(1, levels.size); round += 1) {
    let changed = false
    for (const task of list) {
      const own = levels.get(task.id) ?? 0
      for (const blocker of task.blockedBy ?? []) {
        if (blocker === task.id || !levels.has(blocker)) continue
        const candidate = Math.min((levels.get(blocker) ?? 0) + 1, ceiling)
        if (candidate > own) {
          levels.set(task.id, candidate)
          changed = true
        }
      }
    }
    if (!changed) break
  }
  return levels
}

/**
 * 按层级分组为波次：level 升序；组内稳定序 = 数字 id 升序，数字 id 排在非数字 id 前，
 * 同键回落到输入序（Team 板顺序）。
 * @param tasks - 任务行。
 * @returns 波次列表（空输入 → 空数组）。
 */
export function wavesOf<T extends GraphTask>(tasks: readonly T[] | null | undefined): readonly Wave<T>[] {
  const rawTasks: unknown = tasks
  const list: readonly T[] = Array.isArray(rawTasks) && tasks !== null && tasks !== undefined
    ? tasks.filter((task): task is T => {
      const rec = asRecord(task)
      return rec !== null && typeof rec.id === 'string' && rec.id !== ''
    })
    : []
  const levels = levelsOf(list)
  const buckets = new Map<number, { task: T; index: number }[]>()
  list.forEach((task, index) => {
    const level = levels.get(task.id) ?? 0
    const bucket = buckets.get(level)
    if (bucket === undefined) buckets.set(level, [{ task, index }])
    else bucket.push({ task, index })
  })
  return [...buckets.entries()]
    .sort(([left], [right]) => left - right)
    .map(([level, entries]) => {
      entries.sort((left, right) => {
        const leftNumber = numericSuffix(left.task.id)
        const rightNumber = numericSuffix(right.task.id)
        if (leftNumber !== undefined && rightNumber !== undefined && leftNumber !== rightNumber) return leftNumber - rightNumber
        if (leftNumber !== undefined && rightNumber === undefined) return -1
        if (leftNumber === undefined && rightNumber !== undefined) return 1
        return left.index - right.index
      })
      return { level, tasks: entries.map(entry => entry.task) }
    })
}

function isMemberMap(value: MemberStatusLookup): value is ReadonlyMap<string, MemberStatus> {
  return value instanceof Map
}

/** 队员状态查询（记录或 Map；owner 名优先，ownerId 兜底）。 */
function lookupMember(
  memberStatus: MemberStatusLookup | null | undefined,
  ownerName: string | undefined,
  ownerId: string | undefined,
): MemberStatus | undefined {
  if (memberStatus === null || memberStatus === undefined) return undefined
  const keys = [ownerName, ownerId].filter((key): key is string => key !== undefined && key !== '')
  if (keys.length === 0) return undefined
  if (isMemberMap(memberStatus)) {
    for (const key of keys) {
      const status = memberStatus.get(key)
      if (status !== undefined) return status
    }
    return undefined
  }
  for (const key of keys) {
    const status = memberStatus[key]
    if (status !== undefined) return status
  }
  return undefined
}

/** owner 是否「当前不在运行」（failed 单独处理，不算 inactive）。 */
function isInactiveOwner(member: MemberStatus | undefined): boolean {
  if (member === undefined) return false
  if (member.phase === 'failed') return false
  if (member.running === true) return false
  if (member.running === false) return true
  return member.phase === 'inactive'
}

/** 时长（毫秒）；`since`/`now` 不可用或负值 → undefined（不猜）。 */
function ageOf(since: number | undefined, now: number): number | undefined {
  if (since === undefined || !Number.isFinite(since) || !Number.isFinite(now)) return undefined
  const age = now - since
  return age >= 0 ? age : undefined
}

/** 分钟的圆整文案（至少 1 分钟；只在年龄已知时使用）。 */
function minutesOf(ageMs: number): number {
  return Math.max(1, Math.round(ageMs / 60_000))
}

/**
 * 「需要你注意」折算：只读事实 + 启发式，不发明任务状态。
 * 判据：
 * - `owner-failed`：owner 的 roster phase = failed（critical）；
 * - `stalled`：`in_progress` 且 owner 当前不在运行（warning，文案写「可能卡住」）；
 * - `unassigned`：`pending + ready` 且无人领取（warning）；
 * - `blocked-too-long`：`pending + !ready` 且有 blocker，**年龄已知**且超过 blockedMs（info；
 *   不知道年龄就不报「超久」）。
 * 阈值只负责 `overdue` 标注与 blocked 的入场门——不知道年龄时如实不标超时。
 * @param tasks - 任务行。
 * @param memberStatus - 按 owner 名/indexed 的队员状态（记录或 Map）。
 * @param now - 当前时刻（epoch ms；不可用时不猜年龄）。
 * @param thresholds - 阈值覆盖（缺省 = {@link DEFAULT_ATTENTION_THRESHOLDS}）。
 * @param t - UI 翻译器（缺省 = 中文；组件必须传 `props.t`）。
 * @returns 按严重度排序的注意力条目（同级保持任务输入序）。
 */
export function attentionOf(
  tasks: readonly GraphTask[] | null | undefined,
  memberStatus: MemberStatusLookup | null | undefined,
  now: number,
  thresholds: AttentionThresholds = DEFAULT_ATTENTION_THRESHOLDS,
  t: PackTranslate = translateZh,
  options?: { readonly delivered?: boolean },
): readonly AttentionItem[] {
  const list = asTasks(tasks)
  const unassignedMs = thresholds.unassignedMs ?? DEFAULT_ATTENTION_THRESHOLDS.unassignedMs ?? 0
  const stalledMs = thresholds.stalledMs ?? DEFAULT_ATTENTION_THRESHOLDS.stalledMs ?? 0
  const blockedMs = thresholds.blockedMs ?? DEFAULT_ATTENTION_THRESHOLDS.blockedMs ?? 0
  const items: AttentionItem[] = []

  for (const task of list) {
    const status = task.status ?? 'pending'
    if (status === 'completed' || status === 'deleted') continue
    const owner = task.ownerName !== undefined && task.ownerName.trim() !== '' ? task.ownerName.trim() : undefined
    const member = lookupMember(memberStatus, owner, task.ownerId)
    const taskAge = ageOf(task.since, now)

    if (member?.phase === 'failed') {
      items.push({
        taskId: task.id,
        reason: 'owner-failed',
        severity: 'critical',
        message: owner !== undefined ? t('attentionOwnerFailed', { owner }) : t('attentionOwnerFailedBare'),
        ...(owner !== undefined ? { ownerName: owner } : {}),
        overdue: false,
      })
      continue
    }

    if (status === 'in_progress' && isInactiveOwner(member)) {
      const age = ageOf(member?.since, now) ?? taskAge
      items.push({
        taskId: task.id,
        reason: 'stalled',
        severity: 'warning',
        message: owner !== undefined
          ? age !== undefined
            ? t('attentionStalledAged', { owner, minutes: String(minutesOf(age)) })
            : t('attentionStalled', { owner })
          : age !== undefined
            ? t('attentionStalledBareAged', { minutes: String(minutesOf(age)) })
            : t('attentionStalledBare'),
        ...(owner !== undefined ? { ownerName: owner } : {}),
        ...(age !== undefined ? { ageMs: age } : {}),
        overdue: age !== undefined && age >= stalledMs,
      })
      continue
    }

    if (status === 'pending') {
      const blockedBy = task.blockedBy ?? []
      const hasOwner = owner !== undefined || (typeof task.ownerId === 'string' && task.ownerId.trim() !== '')
      if (task.ready === true && !hasOwner) {
        items.push({
          taskId: task.id,
          reason: 'unassigned',
          severity: 'warning',
          message: taskAge !== undefined
            ? t('attentionUnassignedAged', { minutes: String(minutesOf(taskAge)) })
            : t('attentionUnassigned'),
          ...(taskAge !== undefined ? { ageMs: taskAge } : {}),
          overdue: taskAge !== undefined && taskAge >= unassignedMs,
        })
        continue
      }
      if (task.ready !== true && blockedBy.length > 0 && taskAge !== undefined && blockedMs > 0 && taskAge >= blockedMs) {
        items.push({
          taskId: task.id,
          reason: 'blocked-too-long',
          severity: 'info',
          message: t('attentionBlocked', { deps: blockedBy.join(', '), minutes: String(minutesOf(taskAge)) }),
          ageMs: taskAge,
          overdue: true,
        })
      }
    }
  }

  items.sort((left, right) => SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity])
  // 已交付 run 的 Team task 遗留 in_progress 不是「当前阻塞」：不得继续弹「需要你注意」（BUG-729）。
  return options?.delivered === true ? [] : items
}

/**
 * 头部计数：running = `in_progress` 且 owner 会话在跑；ready = `pending + ready`；
 * stalled = `in_progress` 且 owner 当前不在运行（与 attention 的 stalled 同判据）；
 * done = completed；total = 非 deleted 的任务数。
 * @param tasks - 任务行。
 * @param memberStatus - 队员状态查询面。
 * @returns 计数。
 */
export function countsOf(
  tasks: readonly GraphTask[] | null | undefined,
  memberStatus: MemberStatusLookup | null | undefined,
): GraphCounts {
  let running = 0
  let ready = 0
  let stalled = 0
  let done = 0
  let total = 0
  for (const task of asTasks(tasks)) {
    const status = task.status ?? 'pending'
    if (status === 'deleted') continue
    total += 1
    const owner = task.ownerName !== undefined && task.ownerName.trim() !== '' ? task.ownerName.trim() : undefined
    const member = lookupMember(memberStatus, owner, task.ownerId)
    if (status === 'completed') done += 1
    else if (status === 'pending' && task.ready === true) ready += 1
    else if (status === 'in_progress') {
      if (member?.running === true) running += 1
      else if (isInactiveOwner(member)) stalled += 1
    }
  }
  return { total, running, ready, stalled, done }
}

/** 一个 worker 条目的落定观察（phases 归一 + 忙闲查询，查询抛错按 unknown 降级）。 */
function chipOf(
  memberId: string,
  entry: WorkerCatalogEntry,
  statusOf: ((sessionId: string) => boolean | undefined) | undefined,
): WorkerChip | undefined {
  if (typeof entry.id !== 'string' || entry.id === '') return undefined
  const rawLabel = typeof entry.label === 'string' ? entry.label.trim() : ''
  const named = rawLabel !== ''
  const mode = typeof entry.mode === 'string' && KNOWN_MODES.has(entry.mode) ? (entry.mode as WorkerMode) : 'unknown'
  let status: WorkerRunStatus = 'unknown'
  if (typeof statusOf === 'function') {
    try {
      const running = statusOf(entry.id)
      if (running === true) status = 'running'
      else if (running === false) status = 'inactive'
    } catch { status = 'unknown' }
  }
  return {
    memberId,
    id: entry.id,
    mode,
    label: named ? rawLabel : 'worker',
    named,
    status,
    ...(typeof entry.createdAt === 'number' ? { createdAt: entry.createdAt } : {}),
  }
}

/**
 * worker chip 摊平：每个队员会话的 `subagentCatalog`（其直接子会话）→ chip。
 * 缺失/空目录、畸形条目、状态查询抛错全部降级（空数组 / unknown），永不 throw；
 * label 为空时显示 `worker` 且 `named: false`——不编造名字（one-shot 常态）。
 * @param catalogs - 队员 id → 子会话目录（`subagentCatalog` 投影）。
 * @param statusOf - worker 会话 id → running（`useSessionStatus` 的查询闭包）。
 * @returns 按输入顺序摊平的 chip 列表。
 */
export function workerChipsOf(
  catalogs: Readonly<Record<string, readonly WorkerCatalogEntry[] | null | undefined>> | null | undefined,
  statusOf: ((sessionId: string) => boolean | undefined) | undefined,
): readonly WorkerChip[] {
  if (catalogs === null || catalogs === undefined || typeof catalogs !== 'object') return []
  const chips: WorkerChip[] = []
  for (const [memberId, entries] of Object.entries(catalogs)) {
    const rawEntries: unknown = entries
    if (!Array.isArray(rawEntries) || entries === null || entries === undefined) continue
    for (const item of entries) {
      if (asRecord(item) === null) continue
      const chip = chipOf(memberId, item, statusOf)
      if (chip !== undefined) chips.push(chip)
    }
  }
  return chips
}
