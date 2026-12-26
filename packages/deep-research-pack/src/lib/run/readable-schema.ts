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

export interface ReadableValidationResult {
  readonly problems: string[]
  readonly charCount: number
  readonly lineCount: number
}

/**
 * 校验读者版 Markdown 的纯文本机械合同：
 *   - 首段 `对应 canonical: <expectedCanonical>` 指针 + `以 canonical 为准` 声明；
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
  const canonicalRe = new RegExp(`对应\\s*canonical\\s*[:：]\\s*${escapeRe(expectedCanonical)}`)
  if (!canonicalRe.test(text)) {
    problems.push(`${rel} 缺「对应 canonical: ${expectedCanonical}」头`)
  }
  if (!text.includes('以 canonical 为准')) {
    problems.push(`${rel} 缺「以 canonical 为准」声明`)
  }
  const maskedText = maskMarkdownLines(text).join('\n')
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
