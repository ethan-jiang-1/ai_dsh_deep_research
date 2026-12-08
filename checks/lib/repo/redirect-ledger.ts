// redirect-ledger.ts — 搬家账本的链式解析（2026-11-17 维护层对齐）。
//
// 为什么：账本改为 append-only 后，旧条目的 `to` 可能又被下一次搬家登记为 `from`；解析必须
// 走到**最终落点**，否则每次搬家都要重写全部历史条目（537 条的税），且漏改一条就假红。
// 环 / 过深 / 重复 from 一律 fail-loud——账本腐烂比断链更难查。
// 纯函数：不读盘；from/to 的存在性与 git 跟踪由消费门禁注入。
export const MAX_REDIRECT_DEPTH = 10

/** 外部 JSON 边界：只认对象（null/原始值/数组 = 否）。 */
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
/** 账本条目的字段读取（非对象 / 缺键 = undefined；逐条 fail-loud 由本函数拥有）。 */
const fieldOf = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)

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
