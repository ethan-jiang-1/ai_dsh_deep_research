// redirect-ledger.ts — 搬家账本的链式解析（2026-11-17 维护层对齐）。
//
// 为什么：账本改为 append-only 后，旧条目的 `to` 可能又被下一次搬家登记为 `from`；解析必须
// 走到**最终落点**，否则每次搬家都要重写全部历史条目（537 条的税），且漏改一条就假红。
// 环 / 过深 / 重复 from 一律 fail-loud——账本腐烂比断链更难查。
// 纯函数：不读盘；from/to 的存在性与 git 跟踪由消费门禁注入。
import { fieldOf } from '../shared/unknown-readers.ts'

export const MAX_REDIRECT_DEPTH = 10

/** 登记簿条目收窄：`JSON.parse` 的结果按对象读（数组也算——条目形状由 `indexRedirects` 逐条 fail-loud）。 */
const isRedirectEntry = (entry: unknown): entry is { from?: unknown; to?: unknown } =>
  entry !== null && typeof entry === 'object'

/**
 * `JSON.parse` 的返回面不可信：先收口到 unknown，再只认 `redirects` 数组
 * （条目形状由 indexRedirects 逐条 fail-loud）。
 * @param parsed - `JSON.parse` 的结果（外部数据，形状不可信）
 * @returns 条目数组；非对象 / 缺 `redirects` / 非数组 → 空表
 */
export function redirectEntriesOf(parsed: unknown): Array<{ from?: unknown; to?: unknown }> {
  if (parsed === null || typeof parsed !== 'object' || !('redirects' in parsed)) return []
  const redirects = parsed.redirects
  return Array.isArray(redirects) ? redirects.filter(isRedirectEntry) : []
}

/**
 * @param entries 账本条目（外部 JSON：只认 `{from, to}` 字符串；null/标量/缺字段逐条 fail-loud）
 * @returns {{map: Map<string,string>, problems: string[]}}
 */
export function indexRedirects(
  entries: readonly unknown[] | null | undefined,
): { map: Map<string, string>; problems: string[] } {
  const map = new Map<string, string>()
  const problems: string[] = []
  for (const entry of entries ?? []) {
    const from = fieldOf(entry, 'from')
    const to = fieldOf(entry, 'to')
    if (typeof from !== 'string' || typeof to !== 'string') {
      problems.push('重定向登记簿条目缺 from/to 字符串')
      continue
    }
    if (map.has(from)) {
      problems.push(`重定向登记簿重复 from：${from}（每条旧路径只许一条）`)
      continue
    }
    map.set(from, to)
  }
  return { map, problems }
}

/**
 * 从 rel 起沿账本走到最终落点。`to` 不再被登记时即终点。
 * @returns {{final: string, depth: number, cycle: boolean, tooDeep: boolean}}
 */
export function resolveRedirect(
  map: ReadonlyMap<string, string>,
  rel: string,
): { final: string; depth: number; cycle: boolean; tooDeep: boolean } {
  let cur = rel
  const seen = new Set<string>()
  for (let depth = 1; depth <= MAX_REDIRECT_DEPTH; depth++) {
    if (!map.has(cur)) return { final: cur, depth: depth - 1, cycle: false, tooDeep: false }
    if (seen.has(cur)) return { final: cur, depth: depth - 1, cycle: true, tooDeep: false }
    seen.add(cur)
    const next = map.get(cur)
    if (next === undefined) return { final: cur, depth: depth - 1, cycle: false, tooDeep: false }
    cur = next
  }
  return { final: cur, depth: MAX_REDIRECT_DEPTH, cycle: false, tooDeep: true }
}
