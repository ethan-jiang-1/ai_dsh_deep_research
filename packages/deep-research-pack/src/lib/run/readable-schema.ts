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

/** 读者版硬顶：1–3 页目标下的机械上限（中文字符 + 行）。 */
export const READER_CHAR_CAP = 4500
export const READER_LINE_CAP = 180

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** CRITICAL 驳回全称/绝对断言时需回查的限定突破词闭集（BUG-468）。 */
const ABSOLUTE_MARKERS = ['唯一', '从未', '绝无', '全部采用', '100%']
const NEGATED_PREFIX_RE = /(?:并非|不是|不再是|并不是|远非|绝非|并不|从未说|未称|不构成)$/
const normPhrase = (s: string): string => s.replace(/[\s*_`「」『』“”"']+/gu, '').toLowerCase()

/** 提取 markdown 中某个 `## <heading>` 节正文（到下一个 `## ` 为止）。 */
function sectionBodyOf(text: string, heading: string): string {
  const lines = maskMarkdownLines(text)
  const re = new RegExp(`^##\\s*${escapeRe(heading)}\\s*$`)
  const at = lines.findIndex(line => re.test(line))
  if (at === -1) return ''
  const out: string[] = []
  for (let i = at + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (line === undefined || /^##\s+/.test(line)) break
    out.push(line)
  }
  return out.join('\n')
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
  const readerConclusion = sectionBodyOf(readerText, '结论')
  const issues: string[] = []
  const flaggedPhrases = new Set<string>()
  const flaggedMarkers = new Set<string>()

  for (const item of critItems) {
    const quotes = [...item.matchAll(/[「“]([^」”]{4,120})[」”]/g)].map(m => (m[1] ?? '').trim())
    for (const phrase of quotes) {
      const pNorm = normPhrase(phrase)
      if (pNorm.length < 6 || canonicalNorm.includes(pNorm)) continue
      if (readerNorm.includes(pNorm) && !flaggedPhrases.has(pNorm)) {
        flaggedPhrases.add(pNorm)
        issues.push(`${rel} 复现了 review.md CRITICAL 已驳回且 canonical 已删去的表述「${phrase.slice(0, 40)}」`)
      }
      for (const marker of ABSOLUTE_MARKERS) {
        if (!phrase.includes(marker) || flaggedMarkers.has(marker)) continue
        if (canonicalOpening.includes(marker)) continue
        let idx = readerConclusion.indexOf(marker)
        while (idx !== -1) {
          const before = readerConclusion.slice(Math.max(0, idx - 6), idx)
          if (!NEGATED_PREFIX_RE.test(before)) {
            flaggedMarkers.add(marker)
            issues.push(`${rel} 的「## 结论」复现了 review.md CRITICAL 已驳回且 canonical 首屏已删去的限定突破词「${marker}」（读者版不得退回被驳回的全称断言）`)
            break
          }
          idx = readerConclusion.indexOf(marker, idx + marker.length)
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
 * 校验读者版 Markdown 的纯文本机械合同：
 *   - 首段唯一 `对应 canonical: <expectedCanonical>` 指针 + `以 canonical 为准` 声明；
 *   - 六个必需二级标题（忽略代码围栏/注释，BUG-892）；
 *   - 字符数 ≤ 4500、行数 ≤ 180；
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
  const pointerCount = (maskedText.match(/对应\s*canonical\s*[:：]/g) ?? []).length
  const canonicalRe = new RegExp(`对应\\s*canonical\\s*[:：]\\s*${escapeRe(expectedCanonical)}(?![\\w.-])`)
  if (pointerCount === 0) {
    problems.push(`${rel} 缺「对应 canonical: ${expectedCanonical}」头`)
  } else {
    if (pointerCount > 1) problems.push(`${rel} 的 canonical 指针出现 ${pointerCount} 次——只能出现在首段一处`)
    if (!canonicalRe.test(firstBlock)) {
      problems.push(`${rel} 首段缺「对应 canonical: ${expectedCanonical}」头`)
    }
  }
  if (!firstBlock.includes('以 canonical 为准')) {
    problems.push(`${rel} 首段缺「以 canonical 为准」声明`)
  }
  for (const section of READER_SECTIONS) {
    if (!new RegExp(`^##\\s*${escapeRe(section)}\\s*$`, 'm').test(maskedText)) {
      problems.push(`${rel} 缺节「## ${section}」`)
    }
  }
  const compact = text.replace(/\s/g, '')
  const lineCount = text.split('\n').length
  if (compact.length > READER_CHAR_CAP) {
    problems.push(`${rel} 超长：${compact.length} 字 > ${READER_CHAR_CAP}（读者版目标 1–3 页）`)
  }
  if (lineCount > READER_LINE_CAP) {
    problems.push(`${rel} 超长：${lineCount} 行 > ${READER_LINE_CAP}`)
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
