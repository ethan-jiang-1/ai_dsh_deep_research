// redirect-ledger.ts — 搬家账本的链式解析（2026-11-17 维护层对齐）。
//
import { fieldOf } from '../shared/unknown-readers.ts'
export const MAX_REDIRECT_DEPTH = 10
const isRedirectEntry = (entry: unknown): entry is { from?: unknown; to?: unknown } =>
  entry !== null && typeof entry === 'object'
export function redirectEntriesOf(parsed: unknown): Array<{ from?: unknown; to?: unknown }> {
  if (parsed === null || typeof parsed !== 'object' || !('redirects' in parsed)) return []
  const redirects = parsed.redirects
  return Array.isArray(redirects) ? redirects.filter(isRedirectEntry) : []
}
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
