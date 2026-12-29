/**
 * legacy-prose-verdict.ts — 冻结的 `review.md` 散文终局判定解析器（D51，纯函数，零 Node I/O）。
 *
 * 仅服务两处：
 *   1. `review_submit_readiness` 提交期与 `review.md` 交叉校验并签发 `reviewSha256`；
 *   2. 无 `reviewSha256` 的历史 v2/v3 bundle 读路径兼容。
 * 新签发带 `reviewSha256` 的 v3 bundle 在哈希匹配时直接跳过本模块。
 */
import { maskMarkdownLines } from '../../shared/markdown-mask.ts'

export type Readiness = 'PASS' | 'FAIL'
/** 同一行出现互斥裸写判定 = 无法判定（D51：不取最后一个冒充）。 */
const AMBIGUOUS = 'ambiguous' as const

/**
 * 把非正文行（fence / HTML 注释 / indented code）替换为空行（BUG-169/178/179/183/185）：
 * 委托全仓唯一实现 `markdown-mask.ts`。
 */
export function maskReadinessLines(text: string): string[] {
  return maskMarkdownLines(text)
}

/**
 * 剥去**行首 Markdown 装饰**，返回以 `readiness` 开头的剩余文本；未到判定词返回 null。
 */
function stripVerdictDecor(line: string): string | null {
  let s = line
  const normalizeLabelDecor = (value: string): string => {
    const tail = value.replace(/^(readiness(?:[（(][^）)\n]{1,8}[）)])?)(?:\*\*|__|`{1,2})(?=\s*[:：])/i, '$1')
    return tail.replace(/^readiness(?:\*\*|__|`{1,2})(?=\s*(?:[（(][^）)\n]{1,8}[）)])?\s*[:：])/i, 'readiness')
  }
  for (let i = 0; i < 12; i++) {
    s = normalizeLabelDecor(s)
    if (/^readiness\b/i.test(s)) return s
    const next = s
      .replace(/^[\s>]+/, '')
      .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
      .replace(/^#{1,6}\s*/, '')
      .replace(/^(?:\*\*|__|`{1,2})\s*/, '')
    if (next === s) break
    s = next
  }
  s = normalizeLabelDecor(s)
  return /^readiness\b/i.test(s) ? s : null
}

/** 判定行：`readiness` + 可选短括号标签 + 冒号 + 可选包裹 + 值。 */
const VERDICT_LINE = /^readiness(?:\s*[（(][^）)\n|]{1,8}[）)])?\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*(PASS|FAIL)\b/i
/** 空模板 `readiness（终局）: PASS | FAIL` 是完整占位行。 */
const EMPTY_TEMPLATE = /^readiness(?:\s*[（(][^）)\n|]{1,8}[）)])?\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*PASS\s*\|\s*FAIL[\s`*_]*$/i
/** 同一行内、未被反引号/加粗/括号包裹的 `readiness:` 判定（裸写）。 */
const INLINE_VERDICT = /readiness(?:\s*[（(][^）)\n|]{1,8}[）)])?\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*(PASS|FAIL)\b/gi

/**
 * 一行里的 CommonMark 反引号代码跨度区间（[start, end)，线性实现，BUG-1214）。
 */
export function backtickCodeRanges(line: string): Array<[number, number]> {
  const runs: Array<{ start: number; end: number }> = []
  for (let i = 0; i < line.length;) {
    if (line[i] !== '`') { i += 1; continue }
    let end = i + 1
    while (end < line.length && line[end] === '`') end += 1
    runs.push({ start: i, end })
    i = end
  }
  if (runs.length < 2) return []
  const byLength = new Map<number, number[]>()
  for (let i = 0; i < runs.length; i += 1) {
    const run = runs[i]
    if (run === undefined) continue
    const length = run.end - run.start
    const list = byLength.get(length) ?? []
    list.push(i)
    byLength.set(length, list)
  }
  const ranges: Array<[number, number]> = []
  for (let i = 0; i < runs.length; i += 1) {
    const run = runs[i]
    if (run === undefined) continue
    const sameLength = byLength.get(run.end - run.start) ?? []
    let lo = 0
    let hi = sameLength.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if ((sameLength[mid] ?? 0) <= i) lo = mid + 1
      else hi = mid
    }
    const closeIndex = sameLength[lo]
    if (closeIndex === undefined) continue
    const close = runs[closeIndex]
    if (close === undefined) continue
    ranges.push([run.start, close.end])
    i = closeIndex
  }
  return ranges
}

function lastInlineVerdict(line: string): Readiness | typeof AMBIGUOUS | null {
  if (/^\s*\|/.test(line)) return null
  const ranges: Array<[number, number]> = backtickCodeRanges(line)
  for (const m of line.matchAll(/(\*\*|__)[\s\S]*?\1/g)) ranges.push([m.index, m.index + m[0].length])
  for (const m of line.matchAll(/[（(][^）)]*[）)]/g)) ranges.push([m.index, m.index + m[0].length])
  let bare: Readiness | null = null
  const prose: Readiness[] = []
  for (const match of line.matchAll(INLINE_VERDICT)) {
    const index = match.index
    if (ranges.some(([start, end]) => index >= start && index < end)) continue
    const before = line.slice(0, index)
    const segment = before.split(/[；;。]/).pop() ?? before
    const matchedVerdict = match[1]
    if (matchedVerdict === undefined) continue
    const value = matchedVerdict.toUpperCase() as Readiness
    if (segment.replace(/[\s>*#\-+`]/g, '') !== '') { prose.push(value); continue }
    if (bare !== null && bare !== value) return AMBIGUOUS
    bare = value
  }
  if (bare === null) return null
  if (prose.some(value => value !== bare)) return AMBIGUOUS
  return bare
}

/**
 * 判定分析：值 + 命中行 + 是否互斥。互斥时 value=null。
 */
export interface VerdictAnalysis {
  readonly value: Readiness | null
  readonly line: string | null
  readonly ambiguous: boolean
}

export function verdictAnalysisOf(reviewText: string | null | undefined): VerdictAnalysis {
  if (typeof reviewText !== 'string' || reviewText.trim() === '') return { value: null, line: null, ambiguous: false }
  const ROUND_HEADING = /^\s*(?:[>#\-+]\s*)*第\s*([0-9]+)\s*轮[^\n]{0,24}?readiness\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*(PASS|FAIL)\b/i
  interface Candidate { readonly value: Readiness; readonly round: number | null; readonly index: number }
  const candidates: Candidate[] = []
  const lines = maskMarkdownLines(reviewText)
  let ambiguous = false
  for (const [index, line] of lines.entries()) {
    const rest = stripVerdictDecor(line)
    const template = (rest !== null && EMPTY_TEMPLATE.test(rest)) || EMPTY_TEMPLATE.test(line)
    const inline = template ? null : lastInlineVerdict(line)
    if (inline === AMBIGUOUS) { ambiguous = true; continue }
    if (inline !== null) {
      const round = /第\s*([0-9]+)\s*轮|轮次\s*[:：]?\s*([0-9]+)|\bround\s*([0-9]+)\b/i.exec(line)
      const roundText = round?.[1] ?? round?.[2] ?? round?.[3]
      candidates.push({ value: inline, round: roundText === undefined ? null : Number(roundText), index })
      continue
    }
    const isMultiBacktickQuote = backtickCodeRanges(line).some(([start, end]) => {
      let ticks = 0
      while (line[start + ticks] === '`') ticks += 1
      return ticks >= 2 && /readiness/i.test(line.slice(start, end))
    })
    if (isMultiBacktickQuote) continue
    const trimmedLine = line.trim()
    const isCodeQuotedLine = /^(`{2,})[\s\S]*?\1$/.test(trimmedLine)
    if (rest !== null && !template && !isCodeQuotedLine) {
      const match = VERDICT_LINE.exec(rest)
      const tail = match === null ? '' : rest.slice(match[0].length)
      const verdictWord = match?.[1]
      if (match !== null && verdictWord !== undefined && /^\s*(?:\*\*|__|`{1,2})?\s*(?:[（(][^）)\n]*[）)])?\s*$/.test(tail)) {
        const round = /第\s*([0-9]+)\s*轮|轮次\s*[:：]?\s*([0-9]+)|\bround\s*([0-9]+)\b/i.exec(line)
        const roundText = round?.[1] ?? round?.[2] ?? round?.[3]
        candidates.push({ value: verdictWord.toUpperCase() as Readiness, round: roundText === undefined ? null : Number(roundText), index })
        continue
      }
    }
    const roundMatch = ROUND_HEADING.exec(line)
    const roundValue = roundMatch?.[2]
    const roundNo = roundMatch?.[1]
    const roundTemplate = /readiness(?:\s*[（(][^）)\n|]{1,8}[）)])?\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*PASS\s*\|\s*FAIL[\s`*_]*$/i.test(line)
    if (roundValue !== undefined && roundNo !== undefined && !template && !roundTemplate) {
      candidates.push({ value: roundValue.toUpperCase() as Readiness, round: Number(roundNo), index })
    }
  }
  if (ambiguous) return { value: null, line: null, ambiguous: true }
  if (candidates.length === 0) return { value: null, line: null, ambiguous: false }
  const unlabeled = candidates.filter(c => c.round === null)
  const winner = unlabeled.at(-1)
    ?? (() => {
      let best = candidates[0]
      if (best === undefined) return undefined
      for (const candidate of candidates) {
        const rank = candidate.round ?? 0
        const bestRank = best.round ?? 0
        if (rank > bestRank || (rank === bestRank && candidate.index > best.index)) best = candidate
      }
      return best
    })()
  if (winner === undefined) return { value: null, line: null, ambiguous: false }
  return { value: winner.value, line: lines[winner.index] ?? '', ambiguous: false }
}

/** 终局 readiness 值与命中行；无判定行/输入缺席或互斥时返回 `null`。 */
export function terminalVerdictLine(reviewText: string | null | undefined): { value: Readiness; line: string } | null {
  const analysis = verdictAnalysisOf(reviewText)
  return analysis.value === null ? null : { value: analysis.value, line: analysis.line ?? '' }
}

/** 终局 readiness 值（`terminalVerdictLine` 的薄壳）。 */
export function terminalReadiness(reviewText: string | null | undefined): Readiness | null {
  return terminalVerdictLine(reviewText)?.value ?? null
}
