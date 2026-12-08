/**
 * activity-fold.ts —— journal 事件 → 人性化活动行（观察面 UI 优先；纯函数，keyless 单测）。
 *
 * 设计（RFC research-status-ui）：页签正文只出**人能读的行**——原始事件类型名
 * （step/end、tool/call、assistant/message…）是工程噪音，不出行。四类出行事件：
 *   🔍 检索（web_search 的 query）· 👥 派出（spawn_teammate 的成员与职责）·
 *   💬 成员正文（assistant 消息前 50 字）· 📦 交付（present 声明）。
 * 其余全部过滤。行模型 = { icon, text, time }——组件薄渲染。
 */

import { argsObjectOf, argValueOf, contentTextParts, readJournalToolEnvelope } from './journal-wire.ts'
import { translateZh, type PackTranslate } from '../shared/i18n.ts'
import { stripInlineMarkdown } from '../shared/text-fold.ts'

/** 一条人性化活动行。 */
export interface ActivityRow {
  readonly icon: string
  readonly text: string
  readonly time: string | undefined
}

/** 活动行：文本前 50 字（含工具参数取词）。 */

/** 从 call 的 arguments（JSON 字符串或对象）取一个字符串字段；截断 JSON → null。
 *  解析核 = journal-wire.argValueOf（共享正本）；本包装保留本件的哨兵语义（空串放行——
 *  spawn_teammate 的 description 空串与缺席同待遇）。 */
function argOf(args: unknown, key: string): string | undefined {
  const v = argValueOf(args, key)
  return typeof v === 'string' ? v : undefined
}

/** 从 assistant 消息事件取正文文本（content 数组的 text 项拼接，截前 50 字）。 */
function messageTextOf(data: Record<string, unknown> | undefined): string | undefined {
  const msg = typeof data?.message === 'object' && data.message !== null
    ? argsObjectOf(data.message)
    : null
  const content = msg?.content ?? data?.content
  const parts = contentTextParts(content)
  // G3 同款（RFC cockpit-flow-face）：活动行是"人能读的行"——markdown 源标记（**/`）不出正文。
  const joined = stripInlineMarkdown(parts.join(' ')).trim()
  return joined === '' ? undefined : joined.slice(0, 50)
}

/** 从 `present` 参数取一个可读目标（路径/标题），取不到返回 null——不伪造对象。 */
function presentTargetOf(args: unknown): string | null {
  const direct = argOf(args, 'path') ?? argOf(args, 'file') ?? argOf(args, 'title')
  if (direct !== undefined && direct.trim() !== '') return direct.trim().slice(-48)
  const obj = argsObjectOf(args)
  const list = obj?.deliverables ?? obj?.files ?? obj?.items
  if (Array.isArray(list)) {
    for (const item of list) {
      const rec = argsObjectOf(item)
      const value = rec?.path ?? rec?.file ?? rec?.title ?? rec?.label
      if (typeof value === 'string' && value.trim() !== '') return value.trim().slice(-48)
    }
  }
  return null
}

/** 尾部保留行数（一屏能扫完）。 */
const MAX_ROWS = 30

/**
 * 折算：journal 事件序列 → 人性化活动行（尾部保留；噪音过滤）。
 * @param events - 按 wire 顺序的事件（follow 的 snapshot 历史或实时流）。
 * @param t - UI 翻译器（缺省 = 中文；组件必须传 `props.t`）。
 * @returns 活动行（永不 throw）。
 */
export function foldActivityRows(events: readonly unknown[], t: PackTranslate = translateZh): readonly ActivityRow[] {
  const rows: ActivityRow[] = []
  for (const event of events) {
    const entry = readJournalToolEnvelope(event)
    if (entry === null) continue
    if (entry.kind === 'tool/call') {
      if (entry.name === 'web_search') {
        if (entry.searchQueries !== null) {
          rows.push({ icon: '🔍', text: t('activitySearch', { queries: entry.searchQueries.trim() }), time: entry.time })
        }
      } else if (entry.name === 'spawn_teammate' || entry.name === 'subagent') {
        const n = argOf(entry.args, 'name')
          ?? argOf(entry.args, 'agent_preset')
          ?? t('activitySpawnUnnamed')
        const d = argOf(entry.args, 'description') ?? ''
        const text = d === '' ? t('activitySpawn', { name: n }) : t('activitySpawnDetail', { name: n, detail: d.slice(0, 30) })
        rows.push({ icon: '👥', text, time: entry.time })
      } else if (entry.name === 'present') {
        const target = presentTargetOf(entry.args)
        rows.push({
          icon: '📦',
          text: target === null ? t('activityPresent') : t('activityPresentDetail', { target }),
          time: entry.time,
        })
      } else if (entry.name === 'wait_agent') {
        const waiting = t('activityWaiting')
        if (rows.at(-1)?.text !== waiting) rows.push({ icon: '👥', text: waiting, time: entry.time })
      }
    } else if (entry.kind === 'assistant/message') {
      const text = messageTextOf(entry.data)
      if (text !== undefined) rows.push({ icon: '💬', text, time: entry.time })
    }
  }
  return rows.slice(-MAX_ROWS)
}
