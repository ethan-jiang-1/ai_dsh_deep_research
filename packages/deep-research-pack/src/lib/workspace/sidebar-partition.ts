/**
 * sidebar-partition.ts —— 面向管理者的左侧栏「参谋台」纯分区与排序折算层。
 *
 * 唯一权威输入 = DSH 原生会话快照（`blank` / `archived` / `origin` / `updatedAt` / `cwd`）
 * + Host `sessionProjections` 下发的 `ResearchRunProjection`。
 * 严守「判据不猜、投影不编」（D51）：缺省或非法投影永不伪装成正式研究。
 */
import type { ResearchRunPhase, ResearchRunProjection } from '../events/research-projection.ts'
import type { FinalAvailabilityProbe } from '../run/final-availability.ts'

export type SidebarSessionKind = 'draft' | 'active' | 'delivered' | 'pending' | 'other'

export interface SidebarSessionItem {
  readonly id: string
  readonly title: string
  readonly blank: boolean
  readonly updatedAt: number
  readonly cwd?: string | undefined
  readonly origin?: string | undefined
  readonly formatStatus?: 'current' | 'migration-required' | undefined
  readonly isSeeded?: boolean | undefined
  readonly pinned?: boolean | undefined
  readonly archived?: boolean | undefined
  readonly running?: boolean | undefined
  readonly agentPreset?: string | undefined
  readonly projection: ResearchRunProjection | null
  /** 终稿可用性（客户端单一事实；`pending`/`unknown` 都不降级，只有宿主明确 `missing` 才降级）。 */
  readonly finalAvailability?: FinalAvailabilityProbe | undefined
}

export interface PartitionSidebarOptions {
  readonly query?: string | undefined
  readonly workspaceCwd?: string | null | undefined
  /** 已登记工作区路径集合：与用户下拉筛选解耦，未归组外部非研究对话不混入且禁被批量归档（D1）。 */
  readonly registeredWorkspaceCwds?: ReadonlySet<string> | undefined
  readonly archivedIds?: ReadonlySet<string> | undefined
  readonly pinnedIds?: ReadonlySet<string> | undefined
  readonly nowMs?: number | undefined
  readonly staleDays?: number | undefined
}

export interface PartitionedSidebarSessions<T extends SidebarSessionItem = SidebarSessionItem> {
  readonly drafts: readonly T[]
  readonly active: readonly T[]
  readonly delivered: readonly T[]
  /** 尚无 researchRun 投影的 lead 会话：识别中，不冒充普通对话（BUG-743）。 */
  readonly pending: readonly T[]
  readonly other: readonly T[]
  readonly archived: readonly T[]
  readonly staleOtherIds: readonly string[]
}

export interface RelativeTimeLabels {
  readonly justNow: string
  readonly minutes: string
  readonly hours: string
  readonly days: string
}

const DEFAULT_STALE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const MINUTE_MS = 60 * 1000

function normalizePath(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  return trimmed === '' ? null : trimmed
}

function safeTimestamp(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function activePhaseRank(phase: ResearchRunPhase | undefined): number {
  switch (phase) {
    case 'hitl_pending': return 0
    case 'running': return 1
    case 'intake': return 2
    case 'idle': return 3
    case 'delivered': return 4
    default: return 9
  }
}

/**
 * 内部方法编辑会话（`method-editor` 预设或 `method-coach-*` id）：**不得**充当研究工作台锚点。
 * 与 `isInternalMethodCoach` 的区别：这里不做 run 投影豁免——锚点选择没有「先当教练再用作研究」的
 * 过渡态，任何命中都直接排除（BUG-648）。
 */
export function isInternalMethodSession(row: {
  readonly id: string
  readonly agentPreset?: string
  readonly projectionValues?: Readonly<Record<string, unknown>>
}): boolean {
  const projected = row.projectionValues?.agentPreset
  const preset = row.agentPreset ?? (typeof projected === 'string' ? projected : undefined)
  return preset === 'method-editor' || row.id.startsWith('method-coach-')
}

function isInternalMethodCoach(item: SidebarSessionItem): boolean {
  const proj = item.projection
  if (proj !== null && (proj.phase !== 'idle' || proj.slug !== null)) return false
  return item.agentPreset === 'method-editor' || item.id.startsWith('method-coach-')
}

/**
 * 确定性分类单个顶层会话：
 * - `blank === true` → `draft`
 * - `projection.phase === 'delivered'` 且 `reopenedAt == null` 且终稿在场（`finalAvailability !== 'missing'`）→ `delivered`
 * - 交付记录在但终稿文件已不在盘（`finalAvailability === 'missing'`）→ `other`（BUG-772：书架不得
 *   陈列打不开的成品；`pending`/`unknown` 保持现状——读不到答案不等于缺失）
 * - `projection.phase === 'delivered'` 但已重开（`reopenedAt != null`）→ `active`（BUG-771：
 *   交付后重跑不是"已完成"，工作区不该出现在成品书架）
 * - `projection !== null && (phase !== 'idle' || slug !== null)` → `active`
 * - 其余（含 `projection === null`）→ `other`
 */
export function classifySidebarSession(item: SidebarSessionItem): SidebarSessionKind {
  if (item.blank) return 'draft'
  const proj = item.projection
  if (proj === null) {
    return item.agentPreset === 'lead' && item.formatStatus !== 'migration-required' ? 'pending' : 'other'
  }
  if (proj.phase === 'delivered') {
    if ((proj.reopenedAt ?? null) !== null) return 'active'
    return item.finalAvailability === 'missing' ? 'other' : 'delivered'
  }
  if (proj.phase !== 'idle' || proj.slug !== null) return 'active'
  return 'other'
}

/**
 * 将工作区会话折算为参谋台四组（草稿 / 进行中 / 研究报告 / 其他对话）与可归档的旧其他对话 ID。
 */
export function partitionSidebarSessions<T extends SidebarSessionItem>(
  items: readonly T[],
  options: PartitionSidebarOptions = {},
): PartitionedSidebarSessions<T> {
  const query = (options.query ?? '').trim().toLowerCase()
  const targetCwd = normalizePath(options.workspaceCwd)
  let normalizedRegisteredCwds: Set<string> | null = null
  if (options.registeredWorkspaceCwds !== undefined && options.registeredWorkspaceCwds.size > 0) {
    normalizedRegisteredCwds = new Set<string>()
    for (const raw of options.registeredWorkspaceCwds) {
      const norm = normalizePath(raw)
      if (norm !== null) normalizedRegisteredCwds.add(norm)
    }
    if (normalizedRegisteredCwds.size === 0) normalizedRegisteredCwds = null
  }
  const archivedIds = options.archivedIds
  const pinnedIds = options.pinnedIds
  const nowMs = safeTimestamp(options.nowMs ?? Date.now())
  const staleDays = options.staleDays ?? DEFAULT_STALE_DAYS
  const staleThresholdMs = staleDays > 0 ? staleDays * DAY_MS : 0

  const drafts: T[] = []
  const active: T[] = []
  const delivered: T[] = []
  const pending: T[] = []
  const other: T[] = []
  const archived: T[] = []

  const isPinned = (item: T): boolean => item.pinned === true || (pinnedIds?.has(item.id) ?? false)

  for (const item of items) {
    if (item.origin === 'subagent' || item.origin === 'side') continue
    if (isInternalMethodCoach(item)) continue

    const kind = classifySidebarSession(item)
    const rowCwd = normalizePath(item.cwd)
    if (targetCwd !== null) {
      if (rowCwd !== null && rowCwd !== targetCwd) continue
    } else if (normalizedRegisteredCwds !== null) {
      // 未归组外部目录的非研究会话不混入研究侧栏；若携带真实 active/delivered researchRun 仍保留可见（D1）。
      if (rowCwd !== null && !normalizedRegisteredCwds.has(rowCwd) && kind !== 'active' && kind !== 'delivered') {
        continue
      }
    }
    const isArchived = item.archived === true || (archivedIds?.has(item.id) ?? false)
    if (query !== '') {
      if (kind === 'draft') continue
      const titleMatch = item.title.toLowerCase().includes(query)
      const slugMatch = (item.projection?.slug ?? '').toLowerCase().includes(query)
      const idMatch = item.id.toLowerCase().includes(query)
      if (!titleMatch && !slugMatch && !idMatch) continue
    }

    if (isArchived) {
      if (kind !== 'draft') archived.push(item)
      continue
    }

    if (kind === 'draft') drafts.push(item)
    else if (kind === 'active') active.push(item)
    else if (kind === 'delivered') {
      if (item.isSeeded === true || item.projection?.isSeeded === true) {
        other.push(item)
      } else {
        delivered.push(item)
      }
    }
    else if (kind === 'pending') pending.push(item)
    else other.push(item)
  }

  // BUG-852：同一 drt_<slug> 书架最多保留 1 条已交付报告（非 rewind 优先，再按置顶与时间）；多余继承副本退入 other。
  // BUG-887：同一 slug 只在同一 cwd 内去重；不同工作区同名 slug 各自保留，不能互相驱逐并自动归档。
  const dedupeKeyOf = (item: T): string | null => {
    const slug = item.projection?.slug
    if (typeof slug !== 'string' || slug === '') return null
    return `${normalizePath(item.cwd) ?? ''}\u0000${slug}`
  }
  const winnerBySlug = new Map<string, T>()
  for (const item of delivered) {
    const dedupeKey = dedupeKeyOf(item)
    if (dedupeKey === null) continue
    const current = winnerBySlug.get(dedupeKey)
    if (current === undefined) {
      winnerBySlug.set(dedupeKey, item)
      continue
    }
    const itemRewind = item.origin === 'rewind'
    const currentRewind = current.origin === 'rewind'
    const beats = (!itemRewind && currentRewind)
      || (itemRewind === currentRewind && (
        (isPinned(item) && !isPinned(current))
        || (isPinned(item) === isPinned(current) && safeTimestamp(item.updatedAt) > safeTimestamp(current.updatedAt))
      ))
    if (beats) winnerBySlug.set(dedupeKey, item)
  }
  if (winnerBySlug.size > 0) {
    const dedupedDelivered: T[] = []
    for (const item of delivered) {
      const dedupeKey = dedupeKeyOf(item)
      if (dedupeKey !== null && winnerBySlug.get(dedupeKey) !== item) {
        other.push(item)
      } else {
        dedupedDelivered.push(item)
      }
    }
    delivered.splice(0, delivered.length, ...dedupedDelivered)
  }

  active.sort((a, b) => {
    const rankDiff = activePhaseRank(a.projection?.phase) - activePhaseRank(b.projection?.phase)
    if (rankDiff !== 0) return rankDiff
    const pinDiff = Number(isPinned(b)) - Number(isPinned(a))
    if (pinDiff !== 0) return pinDiff
    return safeTimestamp(b.updatedAt) - safeTimestamp(a.updatedAt)
  })

  const compareRecencyPinned = (a: T, b: T): number => {
    const pinDiff = Number(isPinned(b)) - Number(isPinned(a))
    if (pinDiff !== 0) return pinDiff
    return safeTimestamp(b.updatedAt) - safeTimestamp(a.updatedAt)
  }
  delivered.sort(compareRecencyPinned)
  pending.sort(compareRecencyPinned)
  other.sort(compareRecencyPinned)
  archived.sort((a, b) => safeTimestamp(b.updatedAt) - safeTimestamp(a.updatedAt))

  const staleOtherIds: string[] = []
  const allowSweep = targetCwd !== null || normalizedRegisteredCwds === null || normalizedRegisteredCwds.size <= 1
  if (allowSweep && nowMs > 0 && staleThresholdMs > 0) {
    for (const item of other) {
      if (isPinned(item)) continue
      const rowCwd = normalizePath(item.cwd)
      if (rowCwd !== null && normalizedRegisteredCwds !== null && !normalizedRegisteredCwds.has(rowCwd)) continue
      // BUG-772：终稿缺失而降级的研究行不进「旧对话整理」——它只是从成品书架退场，不该被清扫
      // 顺手归档（归档是另一个决定，得由用户显式做）。
      if (item.finalAvailability === 'missing') continue
      const ts = safeTimestamp(item.updatedAt)
      if (ts > 0 && nowMs - ts >= staleThresholdMs) staleOtherIds.push(item.id)
    }
  }

  return { drafts, active, delivered, pending, other, archived, staleOtherIds }
}

/** 当前选中项落在「其他对话」内或搜索命中「其他对话」时自动展开抽屉。 */
export function shouldAutoExpandOtherDrawer(
  other: readonly SidebarSessionItem[],
  activeSessionId: string | null | undefined,
  query: string,
): boolean {
  if (other.length === 0) return false
  if (query.trim() !== '') return true
  if (activeSessionId === null || activeSessionId === undefined || activeSessionId === '') return false
  return other.some(item => item.id === activeSessionId)
}

/** 轻量相对时间格式化（用于侧栏单行报告书架）。 */
export function formatRelativeTime(
  updatedAt: number,
  nowMs: number,
  labels: RelativeTimeLabels,
): string {
  const ts = safeTimestamp(updatedAt)
  const now = safeTimestamp(nowMs)
  if (ts === 0 || now === 0) return ''
  const diff = Math.max(0, now - ts)
  if (diff < MINUTE_MS) return labels.justNow
  if (diff < HOUR_MS) return labels.minutes.replace('{n}', String(Math.floor(diff / MINUTE_MS)))
  if (diff < DAY_MS) return labels.hours.replace('{n}', String(Math.floor(diff / HOUR_MS)))
  return labels.days.replace('{n}', String(Math.floor(diff / DAY_MS)))
}

/**
 * 对齐 DSH 0.2.2 `ui-workspace` 路径消歧算法（BUG-704）：
 * 当多个工作区共享相同标题时，为每个重名项计算最短可区分尾部路径段（保留原生分隔符）；
 * 标题唯一的工作区保持原样不附加后缀。
 */
export function distinguishingWorkspaceLabels(
  workspaces: readonly { readonly path: string; readonly title: string }[],
): ReadonlyMap<string, string> {
  const rows = workspaces.map(ws => ({ ...ws, parts: ws.path.split(/([\\/])/) }))
  const suffixOf = (parts: readonly string[], count: number): string => parts.slice(-(2 * count - 1)).join('')
  const result = new Map<string, string>()
  for (const row of rows) {
    const peers = rows.filter(other => other !== row && other.title === row.title)
    if (peers.length === 0) {
      result.set(row.path, row.title)
      continue
    }
    let count = 1
    while (
      2 * count - 1 < row.parts.length
      && (suffixOf(row.parts, count) === '' || peers.some(peer => suffixOf(peer.parts, count) === suffixOf(row.parts, count)))
    ) {
      count += 1
    }
    const suffix = suffixOf(row.parts, count)
    result.set(row.path, suffix === '' ? row.title : suffix)
  }
  return result
}
