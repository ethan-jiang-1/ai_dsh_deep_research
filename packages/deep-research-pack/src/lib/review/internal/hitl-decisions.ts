/**
 * hitl-decisions.ts — `question.md` 的 §Decisions 拍板行、HITL2 肯定式标签与研究类型纯核（零 Node I/O）。
 */
import { maskMarkdownLines } from '../../shared/markdown-mask.ts'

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
 * §Decisions 节解析：返回该节全部非空行（到下一个 `## ` 或文件尾）。
 */
export function decisionsLines(questionText: string): string[] {
  const out: string[] = []
  let inSec = false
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
 * 判断一行 `§Decisions` 是否是 HITL2 拍板记录行。
 */
export function isHitl2Mention(line: string): boolean {
  return /HITL2/i.test(line) || (/交付审阅/.test(line) && /代理模拟|hitl-answer/.test(line))
}

/**
 * BUG-873：能当「HITL2 拍板记录」用的行（排除明确的「尚未完成/未拍板」否定式）。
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
 * 从 `question.md` 解析研究类型（`quick_factual` vs `other`）。
 */
export function runTypeFromQuestionText(questionText: string | null | undefined): 'quick_factual' | 'other' | null {
  if (typeof questionText !== 'string' || questionText.trim() === '') return null
  const stripMd = (s: string) => s.replace(/\*\*|__|`/g, '').trim()
  const quickValue = (value: string): boolean => {
    const cleaned = stripMd(value).replace(/^[-*]\s*/, '').trim()
    if (cleaned === '' || cleaned.includes('|')) return false
    const head = cleaned.replace(/[（(].*$/u, '').trim().toLowerCase()
    return head === 'quick_factual' || head === '快速事实核查'
  }
  const lines = maskMarkdownLines(questionText)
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
    if (value === '' || value.startsWith('#')) return 'other'
    return quickValue(value) ? 'quick_factual' : 'other'
  }
  return 'other'
}
