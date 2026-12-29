/**
 * readable-schema.ts — 读者版（`final/readable.md` / `final/readable-vN.md`）门 C 纯无 IO 校验核。
 *
 * 单源校验逻辑同时服务运行期写后纠偏（`[guard:readable-format]`）与离线门 C 验收。
 */
import { maskMarkdownLines } from '../shared/markdown-mask.ts'

/** 读者版六节（顺序即阅读顺序；机械判据只认这六个二级标题）。 */
export const READER_SECTIONS = [
  '结论',
  '为什么',
  '这对你意味着什么',
  '什么会改变这个结论',
  '目前不能判断',
  '依据与延伸',
] as const

/** 读者版硬顶：1–3 页目标下的机械上限（中文按字符，非中文按字符/行放宽以容纳 ~1,500–2,000 英文词）。 */
export const READER_CHAR_CAP = 4500
export const READER_LINE_CAP = 180
export const READER_NON_CJK_CHAR_CAP = 12000
export const READER_NON_CJK_LINE_CAP = 260

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 判定文本是否为 CJK 为主（CJK 字符占非空白字符 >= 20%）。 */
export function isCjkDominant(text: string): boolean {
  const compact = text.replace(/\s/g, '')
  if (compact.length === 0) return true
  const cjkCount = (compact.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length
  return cjkCount / compact.length >= 0.2
}

/** CRITICAL 驳回全称/绝对断言时需回查的限定突破词闭集（BUG-468，双语）。 */
const CJK_ABSOLUTE_MARKERS = ['唯一', '从未', '绝无', '全部采用', '100%'] as const
const EN_ABSOLUTE_MARKERS = ['only', 'never', 'exclusively', 'sole'] as const
const CJK_NEGATED_PREFIX_RE = /(?:并非|不是|不再是|并不是|远非|绝非|并不|从未说|未称|不构成)$/
const EN_NEGATED_PREFIX_RE = /\b(?:not|never|no\s+longer|far\s+from|hardly|neither|without)(?:\s+(?:the|a|an))?\s+$/i
const normPhrase = (s: string): string => s.replace(/[\s*_`「」『』“”"']+/gu, '').toLowerCase()

function hasUnnegatedMarker(text: string, marker: string, lang: 'cjk' | 'en'): boolean {
  if (lang === 'cjk') {
    let idx = text.indexOf(marker)
    while (idx !== -1) {
      const before = text.slice(Math.max(0, idx - 8), idx)
      if (!CJK_NEGATED_PREFIX_RE.test(before) && !EN_NEGATED_PREFIX_RE.test(before)) return true
      idx = text.indexOf(marker, idx + marker.length)
    }
    return false
  }
  const markerRe = new RegExp(`\\b${escapeRe(marker)}\\b`, 'gi')
  for (const hit of text.matchAll(markerRe)) {
    const before = text.slice(Math.max(0, hit.index - 28), hit.index)
    if (!EN_NEGATED_PREFIX_RE.test(before)) return true
  }
  return false
}

const SUMMARY_H2_RE = /^##\s*(?:结论|先给结论|核心结论|执行摘要|总结|Conclusion|Conclusions|Executive Summary|Summary|Key Takeaways|TL;?DR)\b/i
const CANONICAL_POINTER_COUNT_RE = /(?:对应\s*canonical\s*[:：]|(?<![\w-])canonical\s*[:：])/gi
const CANONICAL_EN_DISCLAIMER_RE = new RegExp(
  '\\b(?:canonical\\s+(?:prevails|is\\s+authoritative|takes\\s+precedence)'
  + '|authoritative\\s+(?:version|source|report)|defers?\\s+to\\s+canonical|see\\s+canonical\\s+for\\s+full)\\b',
  'i',
)

/** 提取 markdown 中某个 H2 节正文（到下一个 `## ` 为止）。 */
function h2SectionBodyFrom(lines: readonly string[], startIdx: number): string {
  const out: string[] = []
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (line === undefined || /^##\s+/.test(line)) break
    out.push(line)
  }
  return out.join('\n')
}

/**
 * 读者版开头回查窗口（修复自定义中文标题与英文报告上 `## 结论` 返回空串导致的 BUG-468 静默失灵）：
 * 合并 ① 匹配中英摘要标题的 H2 节正文；② 首个 H2 节正文；③ 前 40 非空正文行。
 */
function readerOpeningWindow(text: string): string {
  const lines = maskMarkdownLines(text)
  const parts: string[] = []
  const firstH2 = lines.findIndex(line => /^##\s+/.test(line))
  if (firstH2 !== -1) parts.push(h2SectionBodyFrom(lines, firstH2))
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    if (SUMMARY_H2_RE.test(line)) parts.push(h2SectionBodyFrom(lines, i))
  }
  parts.push(lines.filter(l => l.trim() !== '').slice(0, 40).join('\n'))
  return parts.join('\n')
}

/** 从文本中抽取中英文引用原句（「...」、“...” 与 ASCII "..."，长度 4–120）。 */
function extractCriticalQuotes(item: string): string[] {
  const quotes: string[] = []
  for (const m of item.matchAll(/[「“]([^」”]{4,120})[」”]/g)) {
    const q = (m[1] ?? '').trim()
    if (q !== '') quotes.push(q)
  }
  for (const m of item.matchAll(/"([^"\r\n]{4,120})"/g)) {
    const q = (m[1] ?? '').trim()
    if (q !== '') quotes.push(q)
  }
  return quotes
}

/**
 * 从 review.md 所有轮次的 CRITICAL 节提取「已被驳回且 canonical 已删去」的原句与限定突破词（BUG-468）。
 * 仅对 review.md 点名且 canonical 确实已删去的表述生效，避免对合法限定语误报。
 */
export function criticalRelapseIssues(
  reviewText: string,
  readerText: string,
  canonicalText: string,
  rel: string,
): string[] {
  const masked = maskMarkdownLines(reviewText)
  const critItems: string[] = []
  let activeLevel = 0
  let curItem: string | null = null
  for (const line of masked) {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    if (heading !== null) {
      if (curItem !== null) { critItems.push(curItem); curItem = null }
      const level = (heading[1] ?? '').length
      const title = (heading[2] ?? '').replace(/\*\*|__|`/g, '').trim()
      if (level >= 2 && level <= 4 && /^(?:\d+\.\s*)?CRITICAL\b/i.test(title)) {
        activeLevel = level
        continue
      }
      if (activeLevel > 0 && level <= activeLevel) activeLevel = 0
      continue
    }
    if (activeLevel === 0) continue
    if (/^\s*[-*]\s*(?:\*\*)?C\d+\b/.test(line)) {
      if (curItem !== null) critItems.push(curItem)
      curItem = line
    } else if (curItem !== null && line.trim() !== '') {
      curItem += ` ${line.trim()}`
    }
  }
  if (curItem !== null) critItems.push(curItem)
  if (critItems.length === 0) return []

  const canonicalNorm = normPhrase(canonicalText)
  const canonicalOpening = canonicalText.split('\n').filter(l => l.trim() !== '').slice(0, 40).join('\n')
  const readerNorm = normPhrase(readerText)
  const openingWindow = readerOpeningWindow(readerText)
  const issues: string[] = []
  const flaggedPhrases = new Set<string>()
  const flaggedMarkers = new Set<string>()

  for (const item of critItems) {
    const quotes = extractCriticalQuotes(item)
    for (const phrase of quotes) {
      const pNorm = normPhrase(phrase)
      if (pNorm.length < 6 || canonicalNorm.includes(pNorm)) continue
      if (readerNorm.includes(pNorm) && !flaggedPhrases.has(pNorm)) {
        flaggedPhrases.add(pNorm)
        issues.push(`${rel} 复现了 review.md CRITICAL 已驳回且 canonical 已删去的表述「${phrase.slice(0, 40)}」`)
      }
      for (const marker of CJK_ABSOLUTE_MARKERS) {
        if (!phrase.includes(marker) || flaggedMarkers.has(marker)) continue
        if (hasUnnegatedMarker(canonicalOpening, marker, 'cjk')) continue
        if (hasUnnegatedMarker(openingWindow, marker, 'cjk')) {
          flaggedMarkers.add(marker)
          issues.push(`${rel} 的开篇摘要窗口复现了 review.md CRITICAL 已驳回且 canonical 首屏已删去的限定突破词「${marker}」（读者版不得退回被驳回的全称断言）`)
        }
      }
      for (const marker of EN_ABSOLUTE_MARKERS) {
        const markerRe = new RegExp(`\\b${escapeRe(marker)}\\b`, 'gi')
        if (!markerRe.test(phrase) || flaggedMarkers.has(marker)) continue
        if (hasUnnegatedMarker(canonicalOpening, marker, 'en')) continue
        if (hasUnnegatedMarker(openingWindow, marker, 'en')) {
          flaggedMarkers.add(marker)
          issues.push(`${rel} 的开篇摘要窗口复现了 review.md CRITICAL 已驳回且 canonical 首屏已删去的英文限定突破词「${marker}」（reader brief must not relapse to rejected absolute claim）`)
        }
      }
    }
  }
  return issues
}

export interface ReadableValidationResult {
  readonly problems: string[]
  readonly charCount: number
  readonly lineCount: number
}

/** 跳过前导标题/空行后的第一段正文块（canonical 指针只允许在这里）。 */
function firstBodyBlockOf(lines: readonly string[]): string {
  let i = 0
  while (i < lines.length) {
    const trimmed = (lines[i] ?? '').trim()
    if (trimmed === '' || /^#{1,6}\s/.test(trimmed)) {
      i += 1
      continue
    }
    break
  }
  const block: string[] = []
  while (i < lines.length) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()
    if (trimmed === '' || /^#{1,6}\s/.test(trimmed)) break
    block.push(line)
    i += 1
  }
  return block.join('\n')
}

/**
 * 校验读者版 Markdown 的纯文本机械合同（双语不变量；六节退化为软模板，不再硬锁中文 H2）：
 *   - 首段唯一双语 canonical 指针（`对应 canonical: <expectedCanonical>` 或 `Canonical: <expectedCanonical>`）+ 权威声明；
 *   - 首段外须有实质正文（至少一个非空正文行或二级标题）；
 *   - 按语言区分篇幅上限：CJK 主文本 ≤ 4500 字 / 180 行，非 CJK 文本 ≤ 12000 字符 / 260 行；
 *   - 禁带行内 `[来源:`、`evidence/` 路径与 `drt_<slug>/` 路径。
 */
export function validateReadableDocument(
  text: string,
  options: { readonly rel: string; readonly expectedCanonical: string },
): ReadableValidationResult {
  const { rel, expectedCanonical } = options
  const problems: string[] = []
  const maskedLines = maskMarkdownLines(text)
  const maskedText = maskedLines.join('\n')
  const firstBlock = firstBodyBlockOf(maskedLines)
  const pointerCount = (maskedText.match(CANONICAL_POINTER_COUNT_RE) ?? []).length
  const canonicalRe = new RegExp(`(?:对应\\s*canonical\\s*[:：]|(?<![\\w-])canonical\\s*[:：])\\s*${escapeRe(expectedCanonical)}(?![\\w.-])`, 'i')
  if (pointerCount === 0) {
    problems.push(`${rel} 缺「对应 canonical: ${expectedCanonical}」（或「Canonical: ${expectedCanonical}」）头`)
  } else {
    if (pointerCount > 1) problems.push(`${rel} 的 canonical 指针出现 ${pointerCount} 次——只能出现在首段一处`)
    if (!canonicalRe.test(firstBlock)) {
      problems.push(`${rel} 首段缺「对应 canonical: ${expectedCanonical}」（或「Canonical: ${expectedCanonical}」）头`)
    }
  }
  if (!firstBlock.includes('以 canonical 为准') && !CANONICAL_EN_DISCLAIMER_RE.test(firstBlock)) {
    problems.push(`${rel} 首段缺「以 canonical 为准」（或英文 canonical prevails / is authoritative）声明`)
  }
  // 软模板：不再硬锁六个中文字面 H2，只要求首段之外确有实质正文或章节标题。
  const afterFirst = (() => {
    const firstTrimmed = firstBlock.trim()
    if (firstTrimmed === '') return maskedText
    const idx = maskedText.indexOf(firstTrimmed)
    return idx === -1 ? maskedText : maskedText.slice(idx + firstTrimmed.length)
  })()
  const hasSubstantiveBody = afterFirst
    .split('\n')
    .some(line => line.trim() !== '')
  if (!hasSubstantiveBody) {
    problems.push(`${rel} 缺实质正文内容（首段 canonical 头之后为空）`)
  }
  const compact = text.replace(/\s/g, '')
  const lineCount = text.split('\n').length
  const cjk = isCjkDominant(text)
  const charCap = cjk ? READER_CHAR_CAP : READER_NON_CJK_CHAR_CAP
  const lineCap = cjk ? READER_LINE_CAP : READER_NON_CJK_LINE_CAP
  if (compact.length > charCap) {
    problems.push(`${rel} 超长：${compact.length} 字符 > ${charCap}（读者版目标 1–3 页）`)
  }
  if (lineCount > lineCap) {
    problems.push(`${rel} 超长：${lineCount} 行 > ${lineCap}`)
  }
  if (text.includes('[来源:')) {
    problems.push(`${rel} 含行内 [来源:]——依据应链回 canonical，不复制来源链`)
  }
  if (/evidence\//.test(text)) {
    problems.push(`${rel} 含 evidence/ 路径——依据应链回 canonical`)
  }
  if (/drt_[A-Za-z0-9][A-Za-z0-9._-]*\//.test(text)) {
    problems.push(`${rel} 含 drt_ bundle 路径——对读者只链 canonical`)
  }
  return { problems, charCount: compact.length, lineCount }
}
