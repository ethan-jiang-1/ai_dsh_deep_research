/**
 * review-readiness.ts —— review.md **终局** readiness 判定（纯函数，keyless 单测面）。
 *
 * 为什么存在（2026-10-11，③-a 新断言当场抓出）：终局 readiness 的读法曾在 node-gate、run-dashboard、
 * 客户端和浏览器冒烟间分叉。`drt_deepseek-default-upgrade` 已交付且终局 `readiness: PASS`，但
 * review.md 文末附录按 critic skill 契约保留了首轮 `readiness: FAIL` 血统记录；未锚行首的末位匹配把
 * 历史 FAIL 读成终局，仪表盘/镜像遂报「审查修复中」。node-gate 的 `readinessOf` 现直接委托本模块
 * （BUG-040 后不再有本地 mirror）；门契约的测试边界由交付门回归钉住。
 *
 * 本模块把**终局**语义收成一处（D51，判据不猜）：判定只认结构化位置——**行首**（仅 Markdown 装饰）
 * 或 `；;。` 分隔符之后的**裸写** `readiness: PASS|FAIL`；正文/附录里的行内引用（反引号、加粗、括号包裹）
 * 与散文前缀（`旧轮记录：`、`结论行：`、`本轮 `）都不构成判定。空模板 `PASS | FAIL` 两词并存按未判定处理。
 *
 * 歧义即无法判定：同一行出现互斥裸写判定、或行首判定与同行裸写判定不一致 → 返回 `null`（不取最后一个
 * 冒充、不按关键词挑「最像的」）。轮次标题（`# 第 2 轮（复审）—— readiness: PASS`）作为轮次信号保留：
 * 无轮次标注者为终局；全带轮次时轮次高者胜（文末附录的旧轮记录因此不夺权）。
 *
 * 残留边界：轮次标题的「第 N 轮」与判定之间允许至多 24 字插入语；这一段是下一片声明件要替代的形态，
 * 不在本函数里再加宽容。
 *
 * 消费方：驾驶舱 `ResearchStatusTab.tsx`、真机装载冒烟与只读投影核心直接调用本函数；门禁的
 * `readinessOf` 直接委托本函数的 `terminalVerdictLine`（BUG-040 后不再有第二份 mirror），由门级回归
 * 与产品级裁决一致性回归（变异矩阵 + 不变量）覆盖。
 */

import { maskMarkdownLines } from '../shared/markdown-mask.ts'
import { duplicateJsonKeyOf } from '../shared/json-strict.ts'

type Readiness = 'PASS' | 'FAIL'
/** 同一行出现互斥裸写判定 = 无法判定（D51：不取最后一个冒充）。 */
const AMBIGUOUS = 'ambiguous' as const

/**
 * 把非正文行（fence / HTML 注释 / indented code）替换为空行（BUG-169/178/179/183/185）：
 * 委托全仓唯一实现 `markdown-mask.ts`（与 L0 文档扫描同源，由 Markdown 掩码一致性回归
 * 直接对照 `mdast-util-from-markdown` 守卫）。
 */
export function maskReadinessLines(text: string): string[] {
  return maskMarkdownLines(text)
}

function maskFencedLines(text: string): string[] {
  return maskMarkdownLines(text)
}

/**
 * 剥去**行首 Markdown 装饰**，返回以 `readiness` 开头的剩余文本；未到判定词返回 null。
 *
 * 只认 Markdown 结构（空白/引用/列表符/标题/加粗/反引号），不认散文：`结论行：`、`本轮 `、`旧轮记录：`
 * 都是文字，不是装饰——把任意短标签当装饰正是历史引用夺权的入口（D51，BUG-150 的类）。
 * 判定行要独立成行；写入纪律见研究手册。
 */
function stripVerdictDecor(line: string): string | null {
  let s = line
  // 标签本身的加粗/反引号也是装饰（BUG-170/178）：`**readiness**：FAIL`、
  // `**readiness**（终局）：FAIL`、`**readiness（终局）**：FAIL` 都归一后再匹配。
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

/** 判定行：`readiness` + 可选**判定词后的短括号标签**（手册形态 `readiness（终局）:`）+ 冒号 +
 *  可选包裹 + 值（大小写不敏感）。括号段 ≤8 字、不许含 `|`/换行——行首锚定不变，长标签仍不夺权。 */
const VERDICT_LINE = /^readiness(?:\s*[（(][^）)\n|]{1,8}[）)])?\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*(PASS|FAIL)\b/i
/** 空模板 `readiness（终局）: PASS | FAIL` 是完整占位行（装饰形态同样豁免）；带额外说明的是判定，不是模板。 */
const EMPTY_TEMPLATE = /^readiness(?:\s*[（(][^）)\n|]{1,8}[）)])?\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*PASS\s*\|\s*FAIL[\s`*_]*$/i

/** 同一行内、未被反引号/加粗/括号包裹的 `readiness:` 判定（裸写）。包裹内的是引用，不夺权。 */
const INLINE_VERDICT = /readiness(?:\s*[（(][^）)\n|]{1,8}[）)])?\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*(PASS|FAIL)\b/gi

/**
 * 一行里的判定候选（D51）：只有「行首（仅 Markdown 装饰）」或「分隔符之后**立即**是判定词」的裸写才算；
 * 散文前缀（`旧轮记录：`、`本轮 `、`随后 `）一律不算——措辞不是结构，位置才是。
 *
 * 反证：`readiness: PASS；随后 readiness: FAIL` 里，第一个是裸写、第二个是散文前缀；两者值互斥时返回
 * `ambiguous`（拒绝在两种读法里挑一个），不是取最后一个。
 */
/**
 * 一行里的 CommonMark 反引号代码跨度区间（[start, end)）。
 * 线性：先建 backtick run 索引（长度 → run 下标），每个 opener 二分找同长度闭合；
 * 不再是「每个未匹配 opener 都从头 indexOf 扫到尾」的 O(N²)（BUG-1214）。
 * @param line - 单行 Markdown 文本。
 * @returns 按起点升序的 [start, end) 区间（end 为闭合反引号串之后）。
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
  if (/^\s*\|/.test(line)) return null // 表格单元不夺权
  const ranges: Array<[number, number]> = backtickCodeRanges(line)
  for (const m of line.matchAll(/(\*\*|__)[\s\S]*?\1/g)) ranges.push([m.index, m.index + m[0].length])
  // 括号内的判定是历史引用（`（第 1 轮 readiness: FAIL）`），不夺权。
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
    // 分隔符到判定词之间只许有 Markdown 装饰；有文字 = 散文提及。
    if (segment.replace(/[\s>*#\-+`]/g, '') !== '') { prose.push(value); continue }
    if (bare !== null && bare !== value) return AMBIGUOUS
    bare = value
  }
  if (bare === null) return null
  // 裸写判定与同一行的散文提及互斥 = 两种读法，拒绝挑一个（不取「更晚/更像」的）。
  if (prose.some(value => value !== bare)) return AMBIGUOUS
  return bare
}

/**
 * 判定分析：值 + 命中行 + **是否互斥**。互斥时 value=null——调用方不得把它当「无判定」
 * （否则「声明 PASS + 散文互斥」会被当成散文缺席而放行，D51 的 fail-open 复现）。
 */
export interface VerdictAnalysis {
  readonly value: Readiness | null
  readonly line: string | null
  readonly ambiguous: boolean
}

export function verdictAnalysisOf(reviewText: string | null | undefined): VerdictAnalysis {
  if (typeof reviewText !== 'string' || reviewText.trim() === '') return { value: null, line: null, ambiguous: false }
  // 两条候选路径 + 一种仲裁（BUG-036，2026-10-18 实测）：
  //  · 规范路径 = 装饰剥离后行首即 `readiness:`（现状，含 `## readiness:` 等）；
  //  · 轮次路径 = **行首标记之后直接是「第 N 轮」**的标题行（`# 第 2 轮（复审）—— readiness: PASS`）
  //    ——规范路径的前缀预算吃不下这种插入语，而它恰恰是**最新一轮**最自然的写法；
  //  · 仲裁：**无轮次标注者视为终局**（canonical 形态优先，取最后一条）；**全带轮次时轮次高者胜**
  //    （文末附录保留的旧轮记录因此不再夺权——BUG-036 的现场形态）。
  // 行内引用（`- **第 1 轮**：\`readiness: FAIL\` 血统`）两条路径都不认：轮次路径要求标记后**紧接**「第」，
  // 加粗/散文前缀即落空。
  const ROUND_HEADING = /^\s*(?:[>#\-+]\s*)*第\s*([0-9]+)\s*轮[^\n]{0,24}?readiness\s*[:：]\s*(?:\*\*|__|`{1,2})?\s*(PASS|FAIL)\b/i
  interface Candidate { readonly value: Readiness; readonly round: number | null; readonly index: number }
  const candidates: Candidate[] = []
  const lines = maskFencedLines(reviewText)
  let ambiguous = false
  for (const [index, line] of lines.entries()) {
    const rest = stripVerdictDecor(line)
    // 空模板 `readiness: PASS | FAIL` 不是判定（含装饰形态）——任何路径都要先排除。
    const template = (rest !== null && EMPTY_TEMPLATE.test(rest)) || EMPTY_TEMPLATE.test(line)
    const inline = template ? null : lastInlineVerdict(line)
    if (inline === AMBIGUOUS) { ambiguous = true; continue }
    if (inline !== null) {
      const round = /第\s*([0-9]+)\s*轮|轮次\s*[:：]?\s*([0-9]+)|\bround\s*([0-9]+)\b/i.exec(line)
      const roundText = round?.[1] ?? round?.[2] ?? round?.[3]
      candidates.push({ value: inline, round: roundText === undefined ? null : Number(roundText), index })
      continue
    }
    // BUG-1208：双/三反引号代码引用即使带短括注（``readiness: FAIL``（引用））仍是引用，
    // 不因行尾多了一个括注就落进下面的「整行包裹判定」路径。
    const isMultiBacktickQuote = backtickCodeRanges(line).some(([start, end]) => {
      let ticks = 0
      while (line[start + ticks] === '`') ticks += 1
      return ticks >= 2 && /readiness/i.test(line.slice(start, end))
    })
    if (isMultiBacktickQuote) continue
    // 无裸写时，只接受「整行就是判定」的包裹形态（`**readiness: PASS**（附条件）`）：
    // 纯反引号代码引用（`` ``readiness: FAIL`` `` / `` `readiness: FAIL` ``）是引用而非判定（BUG-1153）；
    // 判定词之后只许收尾包裹与短括号，后面还有正文 = 引用，不夺权。
    const trimmedLine = line.trim()
    // 单反引号整行判定（`` `readiness: FAIL` ``）为既有契约兼容形态；仅多反引号代码块引用（`` ``readiness: FAIL`` ``）拒夺权（BUG-1153）。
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
      // 全带轮次：轮次最大者胜；同轮次取更靠后的一条（末位为准）。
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

/** 终局 readiness 值与命中行；无判定行/输入缺席 **或互斥** 时返回 `null`（不猜、不 throw）。 */
export function terminalVerdictLine(reviewText: string | null | undefined): { value: Readiness; line: string } | null {
  const analysis = verdictAnalysisOf(reviewText)
  return analysis.value === null ? null : { value: analysis.value, line: analysis.line ?? '' }
}

/** 终局 readiness 值（`terminalVerdictLine` 的薄壳——**判据单一正本**，消费方别各写一份）。 */
export function terminalReadiness(reviewText: string | null | undefined): Readiness | null {
  return terminalVerdictLine(reviewText)?.value ?? null
}

/** 结构化声明（`review/readiness.json` v2 历史兼容 / v3 现行内容绑定）的解析结果。 */
export interface ReadinessCounts {
  readonly critical: number
  readonly major: number
  readonly minor: number
  readonly unverified: number
  readonly rechecked_urls: number
}
export interface ReadinessDeclaration {
  readonly version: 2 | 3
  readonly readiness: Readiness
  readonly conditional: boolean
  readonly round?: number
  readonly at?: string
  readonly counts: ReadinessCounts
  /** v3 绑定过审终稿 `final.md` 的原始字节 SHA-256（64 位小写 hex；PASS 必填）。 */
  readonly finalSha256?: string
  /** v3 绑定过审版本引用（与 `review/claims.json` 的 `finalRef` 对齐，缺省可省略或为 null）。 */
  readonly finalRef?: number | null
}

/** `verifyReadinessFinalBinding` 的结构化核验结论。 */
export type ReadinessFinalBindingResult =
  | { readonly ok: true; readonly status: 'bound' | 'not_applicable' }
  | {
    readonly ok: false
    readonly reason: 'legacy_unbound' | 'final_unreadable' | 'hash_mismatch' | 'version_mismatch'
    readonly detail: string
  }

/**
 * 轻量 JSON **成员键**扫描器（BUG-394）：不解值、不校验语法，只回答「有没有同一对象里出现两次的
 * 解码后键名」。为什么要它：`JSON.parse` 对重复键静默取末值，而字面正则看不见 `"\u0072eadiness"`
 * 这类合法转义写法——两种读法就是 fail-open 通道。
 *
 * 口径：
 * - 只有「字符串字面量 + 其后（跳过空白）为 `:`」才算成员键；字符串值不会误判；
 * - `\"`/`\\`/`\/`/`\b`/`\f`/`\n`/`\r`/`\t`/`\uXXXX` 全部解码（代理对按码元拼接，与 JSON.parse 取值同形）；
 * - 畸形输入不 throw：扫描中断即返回「没发现重复键」，把语法判定留给 `JSON.parse` 的既有报错。
 * @returns 首个重复键名（已解码）；无重复 / 无法扫描 → null。
 */
const duplicateKeyOf = duplicateJsonKeyOf

const DECLARATION_KEYS_V2 = ['version', 'readiness', 'conditional', 'round', 'at', 'counts']
const DECLARATION_KEYS_V3 = ['version', 'readiness', 'conditional', 'round', 'at', 'counts', 'finalSha256', 'finalRef']
const COUNT_KEYS = ['critical', 'major', 'minor', 'unverified', 'rechecked_urls']
const SHA256_HEX_RE = /^[0-9a-f]{64}$/

/** 审查轮次上限（与 final/ 版本号同为六位正整数，防 1e100 / 2^53 一类非安全整数）。 */
const MAX_REVIEW_ROUND = 999_999
/** `at` = 写入时刻：ISO 8601 日期或日期时间（date 读数可为仅日期；允许省略秒与 Z/±hh:mm 偏移）。 */
const READINESS_AT_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):(\d{2}))?)?$/

/**
 * 真实 ISO 8601 时刻校验（BUG-991）：只看形状不够——还要拒掉 2 月 30 日 / 99 月 / 25 时。
 * 纯算术日历校验（不依赖 Date.parse 的宽容滚动）。
 */
function isReadinessTimestamp(value: string): boolean {
  const match = READINESS_AT_RE.exec(value)
  if (match === null) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31
  if (day > daysInMonth) return false
  if (match[4] !== undefined && (Number(match[4]) > 23 || Number(match[5]) > 59)) return false
  if (match[6] !== undefined && Number(match[6]) > 59) return false
  if (match[7] !== undefined && (Number(match[7]) > 23 || Number(match[8]) > 59)) return false
  return true
}

/**
 * 解析 `review/readiness.json`（D51 v2 历史兼容 + M1.1 v3 内容哈希绑定）：只认闭集键，坏 JSON/未知键/错值 = 非法。
 * - v2：历史归档只读兼容（禁带 `finalSha256`/`finalRef`）；
 * - v3：现行形态（由 Critic 专属 Host 工具 `review_submit_readiness` 原子落盘），必填 `round`/`at`，
 *   `readiness === 'PASS'` 时必填 64 位小写 hex `finalSha256`。
 * 门禁、运行态守卫、MCP、代答闸与驾驶舱共用本函数——同一份声明在全仓必须同判。
 */
export function parseReadinessDeclaration(
  text: string,
): { readonly ok: true; readonly value: ReadinessDeclaration } | { readonly ok: false; readonly detail: string } {
  // BOM 不是内容（RFC 8259 §8.1）：带 BOM 的声明与不带同判（BUG-415）。
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  // 重复键 = 两种读法（JSON.parse 静默取末值）——任意层级按**解码后**的键名判重，fail-closed。
  // 键名可能写成 JSON 合法 Unicode 转义（"\u0072eadiness"），字面正则看不见 → 用轻量 key scanner（BUG-394）。
  const duplicate = duplicateKeyOf(source)
  if (duplicate !== null) return { ok: false, detail: `review/readiness.json 重复键 ${duplicate}（拒绝取末值）` }
  let raw: unknown
  try { raw = JSON.parse(source) } catch { return { ok: false, detail: 'review/readiness.json 不是合法 JSON' } }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, detail: 'review/readiness.json 顶层必须是对象' }
  const record = raw as Record<string, unknown>
  const problems: string[] = []
  const version: 2 | 3 | null = record.version === 2 ? 2 : record.version === 3 ? 3 : null
  if (version === null) problems.push('version 必须为 2 或 3')
  const allowedKeys = version === 3 ? DECLARATION_KEYS_V3 : DECLARATION_KEYS_V2
  for (const key of Object.keys(record)) {
    if (!allowedKeys.includes(key)) problems.push(`未知键 ${key}`)
  }
  if (record.readiness !== 'PASS' && record.readiness !== 'FAIL') problems.push('readiness 必须为 PASS/FAIL')
  if ('conditional' in record && typeof record.conditional !== 'boolean') problems.push('conditional 必须是布尔')
  // BUG-991：Number.isInteger 放行 1e100 / 2^53（非安全整数）；at 只查非空会放行 'banana' / '2026-99-99'。
  if (version === 3 && !('round' in record)) {
    problems.push('v3 宣言必填 round')
  } else if ('round' in record
    && (!Number.isSafeInteger(record.round) || (record.round as number) < 1 || (record.round as number) > MAX_REVIEW_ROUND)) {
    problems.push(`round 必须是 1–${MAX_REVIEW_ROUND} 的安全整数`)
  }
  if (version === 3 && !('at' in record)) {
    problems.push('v3 宣言必填 at（写入时刻）')
  } else if ('at' in record && (typeof record.at !== 'string' || !isReadinessTimestamp(record.at.trim()))) {
    problems.push('at 必须是真实 ISO 8601 时刻（写入时刻）')
  }
  let finalSha256: string | undefined
  let finalRef: number | null | undefined
  if (version === 3) {
    if ('finalSha256' in record) {
      if (typeof record.finalSha256 !== 'string' || !SHA256_HEX_RE.test(record.finalSha256)) {
        problems.push('finalSha256 必须是 64 位小写十六进制 SHA-256 摘要')
      } else {
        finalSha256 = record.finalSha256
      }
    } else if (record.readiness === 'PASS') {
      problems.push('v3 readiness=PASS 必填 finalSha256（由 review_submit_readiness 计算）')
    }
    if ('finalRef' in record) {
      if (record.finalRef === null) {
        finalRef = null
      } else if (
        !Number.isSafeInteger(record.finalRef)
        || (record.finalRef as number) < 1
        || (record.finalRef as number) > MAX_REVIEW_ROUND
      ) {
        problems.push(`finalRef 必须是 1–${MAX_REVIEW_ROUND} 的安全整数或 null`)
      } else {
        finalRef = record.finalRef as number
      }
    }
  }
  let counts: ReadinessCounts | null = null
  if (!('counts' in record)) {
    problems.push('counts 必填（critical/major/minor/unverified/rechecked_urls）')
  } else if (typeof record.counts !== 'object' || record.counts === null || Array.isArray(record.counts)) {
    problems.push('counts 必须是对象')
  } else {
    const rawCounts = record.counts as Record<string, unknown>
    for (const key of Object.keys(rawCounts)) if (!COUNT_KEYS.includes(key)) problems.push(`counts 未知键 ${key}`)
    const normalized: Record<string, number> = {}
    for (const key of COUNT_KEYS) {
      if (!(key in rawCounts)) { problems.push(`counts 缺 ${key}`); continue }
      const value = rawCounts[key]
      if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > MAX_REVIEW_ROUND) {
        problems.push(`counts.${key} 必须是 0–${MAX_REVIEW_ROUND} 的安全整数`)
        continue
      }
      normalized[key] = value as number
    }
    if (problems.length === 0) {
      counts = {
        critical: normalized.critical ?? 0,
        major: normalized.major ?? 0,
        minor: normalized.minor ?? 0,
        unverified: normalized.unverified ?? 0,
        rechecked_urls: normalized.rechecked_urls ?? 0,
      }
      // BUG-872：PASS 是终局判定（present / deliveryGate 的前置）——带 critical 或 unverified 的
      // counts 不是 PASS。形状校验与值间一致性都必须在这里拒绝，不能等下游另判。
      if (record.readiness === 'PASS' && (counts.critical !== 0 || counts.unverified !== 0)) {
        problems.push(`readiness=PASS 要求 counts.critical=0 且 counts.unverified=0（当前 critical=${counts.critical}, unverified=${counts.unverified}）`)
      }
    }
  }
  if (problems.length > 0 || counts === null || version === null) return { ok: false, detail: `review/readiness.json 不合法：${problems.join('；')}` }
  const round = typeof record.round === 'number' ? record.round : undefined
  const at = typeof record.at === 'string' ? record.at.trim() : undefined
  return {
    ok: true,
    value: {
      version,
      readiness: record.readiness as Readiness,
      conditional: record.conditional === true,
      ...(round === undefined ? {} : { round }),
      ...(at === undefined || at === '' ? {} : { at }),
      counts,
      ...(finalSha256 === undefined ? {} : { finalSha256 }),
      ...(finalRef === undefined ? {} : { finalRef }),
    },
  }
}

/**
 * 核验 `review/readiness.json` 的 PASS 声明与盘上终稿原始字节 SHA-256（及可选版本号）是否绑定一致。
 * 全仓唯一纯核（零 `node:*` 导入）：`guards` / `node-gate` / `mcp` / `hitl-answer` 共用本函数。
 */
export function verifyReadinessFinalBinding(input: {
  readonly declaration: ReadinessDeclaration
  readonly actualFinalSha256: string | null | undefined
  readonly targetLabel?: string
  readonly targetVersion?: number | null
}): ReadinessFinalBindingResult {
  const target = input.targetLabel ?? 'final.md'
  if (input.declaration.readiness !== 'PASS') {
    return { ok: true, status: 'not_applicable' }
  }
  if (input.declaration.version < 3 || typeof input.declaration.finalSha256 !== 'string') {
    return {
      ok: false,
      reason: 'legacy_unbound',
      detail: `review/readiness.json 为未绑定内容哈希的 v${input.declaration.version} 声明——新 run 须由 Critic 调用 review_submit_readiness 签发 v3 声明以绑定 ${target} SHA-256`,
    }
  }
  if (typeof input.actualFinalSha256 !== 'string' || !SHA256_HEX_RE.test(input.actualFinalSha256)) {
    return {
      ok: false,
      reason: 'final_unreadable',
      detail: `无法计算 ${target} 的 SHA-256 摘要以核验 review/readiness.json 内容绑定`,
    }
  }
  if (input.declaration.finalSha256 !== input.actualFinalSha256) {
    return {
      ok: false,
      reason: 'hash_mismatch',
      detail: `${target} 内容哈希（${input.actualFinalSha256.slice(0, 12)}…）与 review/readiness.json 过审签名（${input.declaration.finalSha256.slice(0, 12)}…）不一致——终稿在 Critic PASS 后被改动或副本失配，须 Critic 重审并重新调用 review_submit_readiness`,
    }
  }
  if (
    typeof input.targetVersion === 'number'
    && typeof input.declaration.finalRef === 'number'
    && input.declaration.finalRef !== input.targetVersion
  ) {
    return {
      ok: false,
      reason: 'version_mismatch',
      detail: `review/readiness.json 绑定版本 finalRef=v${input.declaration.finalRef} 与目标交付版本 v${input.targetVersion} 不一致——rerun 新版本须 Critic 重审并重新调用 review_submit_readiness`,
    }
  }
  return { ok: true, status: 'bound' }
}

/** 批准标签的正向词表（HITL2 选项的肯定式；全仓唯一正本）。 */
const APPROVAL_LABEL_RE = /定稿|finalize|deliver as[- ]is/i
/** 否定/继续调研的前缀与整句标记（英文否定词带单词边界，防误杀 note: finalize，BUG-1112）。 */
const APPROVAL_NEGATION_PREFIX_RE = new RegExp([
  '不', '未', '没', '别', '勿', '暂', '暂缓', '推迟', '先不', '待', '稍后', '是否', '继续', '重新', '再', '取消', '停止', '拒绝', '反对', '否决',
  "\\b(?:do not|don't|dont|never|not|no|defer|postpone|without|cancel|stop|hold|pending|reject|decline|refuse|later)\\b",
].join('|'), 'i')
const APPROVAL_CONTINUE_RE = /(?:继续调研|继续研究|再调研|重新调研|暂不|先不|暂缓|稍后|待定|是否|pending|hold off|on hold|\blater\b)/i

/**
 * HITL2 选项标签 → 是否构成「批准定稿」。
 * 只认肯定式：`按现稿定稿（Recommended）` 通过；`不定稿（继续调研）`、`do not finalize`、
 * `finalize? no`、`定稿吗？`、`finalize later`、裸 `确认`/`交付` 一律不通过。
 * @param label - 用户实际选中的标签（可为空串）。
 * @returns 原标签（通过）或 null（不构成批准）。
 */
export function approvalLabelOf(label: string): string | null {
  const text = label.trim()
  if (text === '') return null
  if (/[?？]|吗|是否/.test(text)) return null
  const match = APPROVAL_LABEL_RE.exec(text)
  if (match === null) return null
  const prefix = text.slice(0, match.index)
  const suffix = text.slice(match.index + match[0].length)
  if (APPROVAL_NEGATION_PREFIX_RE.test(prefix)) return null
  if (APPROVAL_CONTINUE_RE.test(text)) return null
  if (/\b(?:no|not|never|reject|decline|refuse|false|deferred|postponed|later)\b|不行|不可以|不可行|拒绝|反对|否决|不同意|暂缓|稍后/i.test(suffix)) return null
  return label
}

/**
 * 核验 bundle 内 `review/readiness.json` v3 声明与冻结稿 `final/v<finalRef>.md` 及工作稿 `final.md` 的绑定。
 * 纯函数 + I/O 注入（供无头服务与离线判据复用，消除跨树影子循环）。
 */
export function verifyReadinessBundleBinding(input: {
  readonly declaration: ReadinessDeclaration
  readonly readSha256: (
    relPath: string,
    skipIfMissing: boolean,
  ) => { readonly targetLabel: string; readonly actualSha256: string | null } | null
  readonly isLegacyUnbound?: boolean
}): ReadinessFinalBindingResult {
  if (input.declaration.readiness !== 'PASS') {
    return { ok: true, status: 'not_applicable' }
  }
  if (input.declaration.version < 3) {
    if (input.isLegacyUnbound === true) return { ok: true, status: 'not_applicable' }
    return verifyReadinessFinalBinding({
      declaration: input.declaration,
      actualFinalSha256: null,
      targetLabel: 'final.md',
    })
  }
  const frozenRef = typeof input.declaration.finalRef === 'number'
    ? `final/v${input.declaration.finalRef}.md`
    : null
  const checks: Array<{ readonly targetLabel: string; readonly actualSha256: string | null }> = []
  if (frozenRef !== null) {
    const frozenCheck = input.readSha256(frozenRef, true)
    if (frozenCheck !== null) checks.push(frozenCheck)
  }
  const draftCheck = input.readSha256('final.md', checks.length > 0)
  if (draftCheck !== null) checks.push(draftCheck)
  for (const check of checks) {
    const binding = verifyReadinessFinalBinding({
      declaration: input.declaration,
      actualFinalSha256: check.actualSha256,
      targetLabel: check.targetLabel,
      targetVersion: input.declaration.finalRef ?? null,
    })
    if (!binding.ok) return binding
  }
  return { ok: true, status: 'bound' }
}

/** 浏览器/Node 共用 SHA-256（原始字节）：客户端核验 v3 终稿内容绑定的唯一摘要口径。 */
export async function sha256HexOfBytes(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/** 测试/纯文本辅助：UTF-8 文本的字节摘要（客户端入口必须走 readBytes，不能走行分页文本）。 */
export async function sha256HexOfText(text: string): Promise<string> {
  return sha256HexOfBytes(new TextEncoder().encode(text))
}

/** 终局 readiness 的判据来源（声明件优先；散文只做副本；无 review/ 的旧场回退散文）。 */
export interface ReadinessReading {
  readonly pass: boolean | null
  readonly conditional: boolean
  readonly source: 'declaration' | 'prose' | 'missing' | 'invalid' | 'mismatch' | 'ambiguous' | 'absent'
  readonly detail?: string
}

/**
 * 由（review.md 文本 + 声明文本 + 是否有 review/ 目录）判终局 readiness。
 * 门禁 `readinessOfBundle` 与驾驶舱状态页共用——**同一事实一个判据**。
 */
export function readinessOfSources(input: {
  readonly reviewText: string | null | undefined
  readonly declarationText: string | null | undefined
  readonly hasReviewDir: boolean
}): ReadinessReading {
  const analysis = verdictAnalysisOf(input.reviewText)
  if (analysis.ambiguous) {
    return {
      pass: false,
      conditional: false,
      source: 'ambiguous',
      detail: 'review.md 的判定行互斥（同一行两个相反的裸写判定）——无法与声明对账（修正 = 保留一条终局判定）',
    }
  }
  const terminal = analysis.value === null ? null : { value: analysis.value, line: analysis.line ?? '' }
  const proseValue = analysis.value
  if (typeof input.declarationText !== 'string') {
    if (!input.hasReviewDir) {
      // BUG-347：没有 review/ 目录、也没有 review.md 文本 = 没审过（absent）；pass=null 不得折成 FAIL。
      // review.md 存在但没有终局判定行 = 审查未给结论，仍是 FAIL（pass=false）。
      if (terminal === null && (input.reviewText === undefined || input.reviewText === null || input.reviewText.trim() === '')) {
        return { pass: null, conditional: false, source: 'absent', detail: '无 review 面（未审查）——不是审查未过' }
      }
      return { pass: terminal?.value === 'PASS', conditional: terminal !== null && /附条件|条件\s*[=＝：:]/.test(terminal.line), source: 'prose' }
    }
    return {
      pass: false,
      conditional: false,
      source: 'missing',
      detail: 'review/ 在场但 review/readiness.json 缺席——结构化审查必须声明终局（修正 = critic 按 adversarial-review skill 写声明）',
    }
  }
  const parsed = parseReadinessDeclaration(input.declarationText)
  if (!parsed.ok) return { pass: false, conditional: false, source: 'invalid', detail: parsed.detail }
  if (proseValue !== null && proseValue !== parsed.value.readiness) {
    return {
      pass: false,
      conditional: false,
      source: 'mismatch',
      detail: `声明 ${parsed.value.readiness} 与 review.md 判定行 ${proseValue} 不一致——散文与声明必须同判（修正 = 改一处或删旧行）`,
    }
  }
  return { pass: parsed.value.readiness === 'PASS', conditional: parsed.value.conditional, source: 'declaration' }
}

/** 观察面共享审查判定：pass/fail/conflict/unconfirmed/absent（BUG-369/374）。 */
export type ReviewVerdict = 'pass' | 'fail' | 'conflict' | 'unconfirmed' | 'absent'

/** 读取态的最小形状（与 ArtifactState 同形；本模块不依赖 run/artifact-read）。 */
export interface ReviewVerdictStates {
  readonly review?: 'ok' | 'absent' | 'unreadable' | 'empty' | 'invalid'
  readonly readiness?: 'ok' | 'absent' | 'unreadable' | 'empty' | 'invalid'
}

/**
 * 由 readiness reading + 读取态判共享审查结论。
 *
 * 规则：mismatch/ambiguous = conflict（声明与散文冲突，不能单边取 PASS/FAIL）；
 * review/readiness 空/不可读/非法 = unconfirmed；无 review 面 = absent；其余按 pass/fail。
 * 状态页、brief、终稿页签共用本函数，禁止各自把 source 折成 unconfirmed。
 * @param reading - readinessOfSources 的判据。
 * @param states - review.md / readiness.json 的 ArtifactState（可选）。
 * @returns 共享判定。
 */
export function reviewVerdictOf(reading: ReadinessReading, states: ReviewVerdictStates = {}): ReviewVerdict {
  const reviewBad = states.review === 'empty' || states.review === 'unreadable' || states.review === 'invalid'
  const readinessBad = states.readiness === 'empty' || states.readiness === 'unreadable' || states.readiness === 'invalid'
  if (reviewBad || readinessBad) return 'unconfirmed'
  if (reading.source === 'mismatch' || reading.source === 'ambiguous') return 'conflict'
  if (reading.source === 'absent') return 'absent'
  if (reading.source === 'missing' || reading.source === 'invalid') return 'unconfirmed'
  if (typeof reading.pass !== 'boolean') return 'unconfirmed'
  return reading.pass ? 'pass' : 'fail'
}

/**
 * 把 v3 内容哈希绑定折进共享 ReviewVerdict：PASS 声明必须对 final.md 原始字节摘要成立，
 * 失配/不可读降级 conflict（与 guards / MCP 同判）；v2 历史声明保持原判据。
 */
export function withReadinessFinalBinding(input: {
  readonly reading: ReadinessReading
  readonly declaration: ReadinessDeclaration | null | undefined
  readonly actualFinalSha256: string | null | undefined
}): ReadinessReading {
  if (
    input.reading.pass !== true
    || input.declaration === null
    || input.declaration === undefined
    || input.declaration.version !== 3
  ) return input.reading
  const binding = verifyReadinessFinalBinding({
    declaration: input.declaration,
    actualFinalSha256: input.actualFinalSha256,
    targetLabel: 'final.md',
  })
  if (binding.ok) return input.reading
  return { ...input.reading, pass: false, source: 'mismatch', detail: binding.detail }
}

/** bundle 原始字节读取结果（与 `RunView.readBytes` 的 `Outcome<Uint8Array>` 结构兼容）。 */
export type ReadinessBytesReadResult =
  | { readonly ok: true; readonly value: Uint8Array }
  | { readonly ok: false; readonly reason: 'missing' | 'unreadable' }

/**
 * 单源解析审查就绪态并按需核验 v3 终稿（冻结副本 `final/v<finalRef>.md` 与工作稿 `final.md`）SHA-256 绑定：
 * 仅在 `reading.pass === true` 且宣言版本为 3 时读取原始字节计算摘要（与 MCP 同判）；
 * v2 宣言、非 PASS 结论不触盘；缺少读面、读取失败或摘要失配均降级 `mismatch`。
 */
export async function resolveReadinessWithFinalBinding(input: {
  readonly reviewText: string | null | undefined
  readonly declarationText: string | null | undefined
  readonly declaration?: ReadinessDeclaration | null | undefined
  readonly hasReviewDir: boolean
  readonly readBundleBytes?: ((relPath: string) => Promise<ReadinessBytesReadResult>) | undefined
  readonly readFinalBytes?: (() => Promise<Uint8Array | null>) | undefined
}): Promise<ReadinessReading> {
  const reading = readinessOfSources({
    reviewText: input.reviewText,
    declarationText: input.declarationText,
    hasReviewDir: input.hasReviewDir,
  })
  if (reading.pass !== true) return reading
  const declaration = input.declaration ?? (typeof input.declarationText === 'string'
    ? (() => {
      const parsed = parseReadinessDeclaration(input.declarationText)
      return parsed.ok ? parsed.value : null
    })()
    : null)
  if (declaration === null || declaration.version !== 3) return reading

  if (input.readBundleBytes !== undefined) {
    const targetVersion = declaration.finalRef ?? null
    const frozenRel = typeof declaration.finalRef === 'number' ? `final/v${declaration.finalRef}.md` : null
    let frozenVerified = false
    if (frozenRel !== null) {
      const frozenRes = await input.readBundleBytes(frozenRel)
      if (frozenRes.ok) {
        const frozenSha = await sha256HexOfBytes(frozenRes.value)
        const binding = verifyReadinessFinalBinding({
          declaration,
          actualFinalSha256: frozenSha,
          targetLabel: frozenRel,
          targetVersion,
        })
        if (!binding.ok) return { ...reading, pass: false, source: 'mismatch', detail: binding.detail }
        frozenVerified = true
      } else if (frozenRes.reason === 'unreadable') {
        const binding = verifyReadinessFinalBinding({
          declaration,
          actualFinalSha256: null,
          targetLabel: frozenRel,
          targetVersion,
        })
        if (!binding.ok) return { ...reading, pass: false, source: 'mismatch', detail: binding.detail }
      }
    }

    const draftRes = await input.readBundleBytes('final.md')
    if (draftRes.ok) {
      const draftSha = await sha256HexOfBytes(draftRes.value)
      const binding = verifyReadinessFinalBinding({
        declaration,
        actualFinalSha256: draftSha,
        targetLabel: 'final.md',
        targetVersion,
      })
      if (!binding.ok) return { ...reading, pass: false, source: 'mismatch', detail: binding.detail }
    } else if (draftRes.reason === 'unreadable' || !frozenVerified) {
      const binding = verifyReadinessFinalBinding({
        declaration,
        actualFinalSha256: null,
        targetLabel: 'final.md',
        targetVersion,
      })
      if (!binding.ok) return { ...reading, pass: false, source: 'mismatch', detail: binding.detail }
    }
    return reading
  }

  const bytes = input.readFinalBytes === undefined ? null : await input.readFinalBytes()
  const actualFinalSha256 = bytes === null ? null : await sha256HexOfBytes(bytes)
  return withReadinessFinalBinding({ reading, declaration, actualFinalSha256 })
}

/**
 * §Decisions 节解析：返回该节全部非空行（到下一个 `## ` 或文件尾）。
 * 门禁 `node-gate` 与运行态守卫 `guards` 共用单一正本。
 * @param questionText - `question.md` 原文。
 * @returns `## Decisions` 节内的非空行数组。
 */
export function decisionsLines(questionText: string): string[] {
  const out: string[] = []
  let inSec = false
  // BUG-892：围栏里的 `- HITL2 定稿` 不是 §Decisions 的拍板记录。
  for (const line of maskMarkdownLines(questionText)) {
    if (/^##\s/.test(line)) {
      inSec = /^##\s*Decisions/.test(line)
      continue
    }
    if (inSec && line.trim().length > 0) out.push(line)
  }
  return out
}

/**
 * 判断一行 `§Decisions` 是否是 HITL2 拍板记录行（字面 `HITL2` 或 `交付审阅` + `代理模拟/hitl-answer`）。
 * @param line - `§Decisions` 单行文本。
 * @returns 是否为 HITL2 记录行。
 */
export function isHitl2Mention(line: string): boolean {
  // 记录行只判在场（措辞不参与决策；决策由门③事件链判——BUG-075/BUG-140 钉住）。
  return /HITL2/i.test(line) || (/交付审阅/.test(line) && /代理模拟|hitl-answer/.test(line))
}

/**
 * BUG-873：能当「HITL2 拍板记录」用的行（给没有事件链可读的 present 前置 / escalation 豁免用）。
 * 在 isHitl2Mention 的在场判据上排除明确的「尚未完成/未拍板」否定式；门③的 mention 判据不变。
 */
export function isHitl2DecisionMention(line: string): boolean {
  if (!isHitl2Mention(line)) return false
  const negated = new RegExp(
    '(?:尚未|还未|还没|没有)\\s*(?:完成|拍板|确认|通过)'
    + '|(?:未完成|未拍板|未确认|未通过)'
    + '|(?:not|never|no)\\s+(?:yet\\s+)?(?:completed|finished|approved|finalized|decided)',
    'i',
  )
  return !negated.test(line)
}

/**
 * 从 `question.md` 解析研究类型（`quick_factual` vs `other`）；
 * 优先读 HITL1 Snapshot 的 `- 研究类型:` 字段或 `## 研究类型` 节，缺省时排除否定句后再查子串。
 * @param questionText - `question.md` 原文。
 * @returns `'quick_factual' | 'other' | null`（空文本返回 null）。
 */
export function runTypeFromQuestionText(questionText: string | null | undefined): 'quick_factual' | 'other' | null {
  if (typeof questionText !== 'string' || questionText.trim() === '') return null
  const stripMd = (s: string) => s.replace(/\*\*|__|`/g, '').trim()
  // BUG-889：只认完整枚举值（模板占位 `quick_factual | exploratory_map | …` 不得被前缀命中）。
  const quickValue = (value: string): boolean => {
    const cleaned = stripMd(value).replace(/^[-*]\s*/, '').trim()
    if (cleaned === '' || cleaned.includes('|')) return false
    const head = cleaned.replace(/[（(].*$/u, '').trim().toLowerCase()
    return head === 'quick_factual' || head === '快速事实核查'
  }
  // BUG-889：先过全仓唯一的 Markdown 结构掩码——代码围栏里的字段/节不是结构化字段。
  const lines = maskMarkdownLines(questionText)
  // BUG-874：只认结构化字段（中英文键）；字段说了话就照它判，不再回退到全文子串——否定的
  // 「无需快速事实核查」/代码块里的 quick_factual 都不是研究类型。
  for (const line of lines) {
    const cleanLine = stripMd(line)
    const field = /^\s*[-*]?\s*(?:研究类型|research[ _-]?type)\s*[:：]\s*(.+)$/i.exec(cleanLine)
    if (field?.[1] !== undefined) return quickValue(field[1]) ? 'quick_factual' : 'other'
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line === undefined || !/^#{1,6}\s*(?:研究类型|research[ _-]?type)\s*$/i.test(stripMd(line))) continue
    let j = i + 1
    while (j < lines.length && (lines[j] ?? '').trim() === '') j += 1
    const value = lines[j]?.trim() ?? ''
    // 空章节 / 遇下一标题 = 没有类型声明，按 other 处理（不回落全文猜）。
    if (value === '' || value.startsWith('#')) return 'other'
    return quickValue(value) ? 'quick_factual' : 'other'
  }
  return 'other'
}
