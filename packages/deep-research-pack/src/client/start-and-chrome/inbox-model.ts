/**
 * inbox-model.ts —— V6.0 S2 首屏收件台的纯分区（回来先看「你不在的这几天」）。
 *
 * 唯一权威输入 = DSH 会话快照（useSessions）里的 `researchRun` 投影 + 本地「已读」标记
 * （会话 → 交付路径）。严守「判据不猜、投影不编」：投影缺、空会话、subagent、内部方法
 * 会话一律不进收件台，绝不冒充正式研究。三组：等你决定（hitl_pending）/ 新报告（未读
 * 交付）/ 还在跑（进行中或重开）。组内按 updatedAt 新的在前。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { selectSessionResearchProjection, type ResearchSessionsSnapshotLike } from '../../lib/events/research-projection.ts'
import { parseStrictJson } from '../../lib/shared/json-strict.ts'
import { isRecord } from '../../lib/shared/text-fold.ts'

/** 本地「已读」标记：会话 id → 最后看过的交付路径；路径变了（新版本）自动重新算新报告。 */
export interface InboxSeenMarks {
  readonly [sessionId: string]: string
}

export const INBOX_SEEN_STORAGE_KEY = 'drp.inbox.seen.v1'

export type InboxItemKind = 'wait' | 'fresh' | 'running'

export interface InboxItem {
  readonly kind: InboxItemKind
  readonly sessionId: SessionId
  readonly title: string | null
  readonly slug: string | null
  readonly deliveredPath: string | null
  readonly updatedAt: number
}

/** 可选过滤上下文：归档集合与终稿已删盘会话（UI 层查完后传入）。 */
export interface InboxPartitionOptions {
  readonly archivedIds?: ReadonlySet<string> | undefined
  readonly missingFinalIds?: ReadonlySet<string> | undefined
}

export interface InboxPartition {
  readonly wait: readonly InboxItem[]
  readonly fresh: readonly InboxItem[]
  readonly running: readonly InboxItem[]
}

/** 从 localStorage 读已读标记（不可用/坏 JSON → 空表：宁可重当新报告，不丢不冒充）。 */
export function loadInboxSeenMarks(storage: Storage | undefined): InboxSeenMarks {
  if (storage === undefined) return {}
  try {
    const raw = storage.getItem(INBOX_SEEN_STORAGE_KEY)
    if (raw === null || raw.trim() === '') return {}
    const result = parseStrictJson(raw)
    if (!result.ok || !isRecord(result.value)) return {}
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(result.value)) {
      if (typeof k === 'string' && k !== '' && typeof v === 'string' && v !== '') out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

/** 追加一条已读标记（纯：返回新对象；落盘由调用方做，localStorage 不可用则静默跳过）。 */
export function markInboxSeen(marks: InboxSeenMarks, sessionId: SessionId, deliveredPath: string): InboxSeenMarks {
  return { ...marks, [String(sessionId)]: deliveredPath }
}

/** 把已读标记写回 localStorage（fail-soft：不可用即跳过）。 */
export function persistInboxSeenMarks(storage: Storage | undefined, marks: InboxSeenMarks): void {
  if (storage === undefined) return
  try { storage.setItem(INBOX_SEEN_STORAGE_KEY, JSON.stringify(marks)) } catch { /* @silent-catch: 存储不可用（隐私模式/配额）——已读只是体验优化，不阻塞 */ }
}

/** 单条会话 → 收件台条目（null = 不进收件台）。 */
function inboxItemOf(
  sessions: ResearchSessionsSnapshotLike,
  id: SessionId,
  marks: InboxSeenMarks,
  options: InboxPartitionOptions = {},
): InboxItem | null {
  const row = sessions.byId[id]
  if (row === undefined || row.origin === 'subagent' || row.origin === 'side') return null
  // BUG-887：归档会话 / fork 继承的 seeded / rewind 副本不是首屏的新研究，由上一层集合过滤。
  if (options.archivedIds?.has(String(id)) === true || row.origin === 'rewind') return null
  const projection = selectSessionResearchProjection(sessions, id)
  if (projection === null) return null
  if (projection.isSeeded === true) return null
  // BUG-938：有非 idle researchRun 的会话已迁入正式研究（与侧栏 isInternalMethodCoach 的豁免同判）；
  // 纯 method-coach / method-editor 会话没有 researchRun，会落在下面 idle 分支被排除。
  if (projection.slug === null && projection.phase === 'idle') return null

  const rawTitle: unknown = (row as Record<string, unknown>).title
  const title = typeof rawTitle === 'string' && rawTitle.trim() !== '' ? rawTitle : null
  const updatedAt = Math.max(projection.updatedAt, row.updatedAt ?? 0)
  const base = { sessionId: id, title, slug: projection.slug, updatedAt }

  if (projection.phase === 'hitl_pending') return { kind: 'wait', ...base, deliveredPath: null }

  if (projection.phase === 'delivered' && (projection.reopenedAt ?? null) === null && projection.deliveredPath !== null) {
    // 已读判定：同会话最后看过的是同一条交付路径；路径变了（新版本交付）→ 重新算新报告。
    if (marks[String(id)] === projection.deliveredPath) return null
    // BUG-887：已删盘（finalAvailability=missing）的旧交付不得继续冒充新报告；UI 探测后传入。
    if (options.missingFinalIds?.has(String(id)) === true) return null
    return { kind: 'fresh', ...base, deliveredPath: projection.deliveredPath }
  }

  if ((projection.reopenedAt ?? null) !== null || projection.phase === 'running' || projection.phase === 'intake') {
    return { kind: 'running', ...base, deliveredPath: projection.deliveredPath }
  }
  return null
}

/**
 * 收件台分区。三组各自按 updatedAt 降序；三组全空 = 回来没有新东西（组件据此不渲染）。
 */
export function partitionInbox(
  sessions: ResearchSessionsSnapshotLike,
  marks: InboxSeenMarks,
  options: InboxPartitionOptions = {},
): InboxPartition {
  const wait: InboxItem[] = []
  const fresh: InboxItem[] = []
  const running: InboxItem[] = []
  for (const id of sessions.ids) {
    const item = inboxItemOf(sessions, id, marks, options)
    if (item === null) continue
    if (item.kind === 'wait') wait.push(item)
    else if (item.kind === 'fresh') fresh.push(item)
    else running.push(item)
  }
  const byNew = (a: InboxItem, b: InboxItem): number => b.updatedAt - a.updatedAt
  wait.sort(byNew)
  fresh.sort(byNew)
  running.sort(byNew)
  return { wait, fresh, running }
}

/** 从收件台分区提取真正渲染为可点击卡片的会话 id（`wait` 全集 + `fresh[0]`；不含仅显示计数的 `running` 行）。 */
export function inboxClickableSessionIdsOf(partition: InboxPartition): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const item of partition.wait) ids.add(String(item.sessionId))
  if (partition.fresh[0] !== undefined) ids.add(String(partition.fresh[0].sessionId))
  return ids
}

/** 扫描终稿已删盘的会话集合（收件台与起步卡共用，避免重复遍历）。 */
export function missingFinalSessionIdsOf(
  sessions: ResearchSessionsSnapshotLike,
  isMissing: (sessionId: SessionId, deliveredPath: string) => boolean,
): ReadonlySet<string> {
  const missing = new Set<string>()
  for (const id of sessions.ids) {
    const projection = selectSessionResearchProjection(sessions, id)
    if (projection?.deliveredPath !== null && projection?.deliveredPath !== undefined
      && isMissing(id, projection.deliveredPath)) {
      missing.add(String(id))
    }
  }
  return missing
}
