/**
 * member-activity.ts —— 队员 journal 事件 → 队员动作行（纯函数，keyless 单测）。
 *
 * 分工（member-activity-stream 卡定夺，2026-10-10）：activity-fold 折 lead 流（观察主面，
 * 四类行）；本件折**队员**流，只出检索/抓取/出错三类行——文件读写不入流（实测 read 最高
 * 64 次/人是噪音大头，用户定夺）。行截尾部（与 activity-fold 同窗），计数全量（折叠区
 * 摘要行用）。永不 throw。
 *
 * 事件形状 = 真实归档 journal 实证（2026-10-10 挖掘）：web_search 参数 = `queries` 数组
 * （wire 权威形状，activity-fold 快照 lane 同源）；web_fetch 参数 = `url`；失败 result =
 * `data.message.isError === true` + "Error: " 文本前缀（WebError/WEB_BLOCKED_URL 实例）。
 */

import { argValueOf, contentTextParts, readJournalToolEnvelope } from './journal-wire.ts'
import { translateZh, type PackTranslate } from '../shared/i18n.ts'

/** 一条队员动作行。 */
interface MemberActionRow {
  readonly icon: '🔍' | '🌐' | '⚠️'
  readonly text: string
  readonly time: string | undefined
}

/** 队员动作摘要：尾部动作行 + 全量计数（折叠区摘要行用）。 */
export interface MemberActivitySummary {
  readonly rows: readonly MemberActionRow[]
  readonly searchCount: number
  readonly fetchCount: number
  readonly errorCount: number
}

/** 尾部保留行数（与 activity-fold 同窗——一屏能扫完）。 */
const MAX_ROWS = 30

/** 失败 result 字段读取。 */

/** 从 call 的 arguments 取字符串字段；截断 JSON / 非字符串 / 空串 → undefined。
 *  解析核 = journal-wire.argValueOf（共享正本）；本包装保留本件的哨兵语义（空串拒收——
 *  与 activity-fold 的 argOf 分叉点，实测行为差异钉在各自测试里）。 */
function argOf(args: unknown, key: string): string | undefined {
  const value = argValueOf(args, key)
  return typeof value === 'string' && value !== '' ? value : undefined
}

/** 失败 result 的正文（content 数组 text 项拼接，剥 "Error: " 工程前缀）。 */
function errorTextOf(content: unknown, t: PackTranslate): string {
  const parts = contentTextParts(content)
  const joined = parts.join(' ').replace(/^Error:\s*/, '').trim()
  return joined === '' ? t('activityToolFailure') : joined
}

/**
 * 折算：队员 journal 事件序列 → 动作摘要（尾部行 + 全量计数）。
 * @param events - 按 wire 顺序的事件（follow 的 snapshot 历史或实时流）。
 * @param t - UI 翻译器（缺省 = 中文；组件必须传 `props.t`）。
 * @returns 摘要（永不 throw；空事件 = 空区）。
 */
export function foldMemberActivity(events: readonly unknown[], t: PackTranslate = translateZh): MemberActivitySummary {
  const rows: MemberActionRow[] = []
  let searchCount = 0
  let fetchCount = 0
  let errorCount = 0
  for (const event of events) {
    const entry = readJournalToolEnvelope(event)
    if (entry === null) continue
    if (entry.kind === 'tool/call' && entry.name === 'web_search' && entry.searchQueries !== null) {
      searchCount++
      rows.push({ icon: '🔍', text: t('activitySearch', { queries: entry.searchQueries }), time: entry.time })
    } else if (entry.kind === 'tool/call' && entry.name === 'web_fetch') {
      const url = argOf(entry.args, 'url')
      if (url !== undefined) {
        fetchCount++
        rows.push({ icon: '🌐', text: t('activityFetch', { url: url.slice(0, 60) }), time: entry.time })
      }
    } else if (entry.kind === 'tool/result' && entry.message?.isError === true) {
      errorCount++
      rows.push({ icon: '⚠️', text: t('activityFailed', { text: errorTextOf(entry.message.content, t).slice(0, 70) }), time: entry.time })
    }
  }
  return { rows: rows.slice(-MAX_ROWS), searchCount, fetchCount, errorCount }
}
