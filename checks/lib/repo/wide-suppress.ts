// wide-suppress.ts — 静态检测 JS/TS 源码中的文件级/宽抑制注释（no-wide-suppress 门禁核）。
// 只扫真实词法注释（跳过字符串、模板字面量与正则字面量），避免文档字符串或测试构造自咬；
// 拦截：/* eslint-disable ... / /* oxlint-disable ...（非 next-line/line 或无具名规则）、@ts-nocheck、@ts-ignore，
export const MIN_SUPPRESS_REASON_CHARS = 12
const nonSpaceLength = (text: string): number => text.replace(/\s+/g, '').length
export const WIDE_SUPPRESS_EXT_RE = /\.(?:[cm]?[jt]s|tsx|jsx)$/
const REGEX_PREV_KEYWORDS = new Set([
  'return', 'throw', 'case', 'delete', 'void', 'typeof',
  'instanceof', 'in', 'of', 'await', 'yield', 'new', 'else', 'do',
])
function scanTemplateBody(text: string, from: number, line: number): { kind: 'interpolation' | 'closed' | 'eof', i: number, line: number } {
  const n = text.length
  let i = from
  let currentLine = line
  while (i < n) {
    const tc = text[i]
    if (tc === '\\') {
      if (text[i + 1] === '\n') currentLine++
      i += 2
      continue
    }
    if (tc === '$' && text[i + 1] === '{') return { kind: 'interpolation', i: i + 2, line: currentLine }
    if (tc === '`') return { kind: 'closed', i: i + 1, line: currentLine }
    if (tc === '\n') currentLine++
    i++
  }
  return { kind: 'eof', i, line: currentLine }
}
/**
 * 提取源码中的真实注释（跳过字符串、模板字符串与正则字面量）。
 * @param {string} text
 * @returns {Array<{ line: number, kind: 'line' | 'block', body: string }>}
 */
export interface JsComment {
  line: number
  kind: 'line' | 'block'
  body: string
}
export function extractJsComments(text: string): JsComment[] {
  const comments: JsComment[] = []
  const n = text.length
  let i = 0
  let line = 1
  let canStartRegex = true
  const stack: Array<{ kind: 'template' | 'brace', depth: number }> = []
  const peekWordBack = (pos: number): string => {
    let end = pos - 1
    while (end >= 0 && /[ \t]/.test(text[end] ?? '')) end--
    let start = end
    while (start >= 0 && /[A-Za-z0-9_$]/.test(text[start] ?? '')) start--
    return start < end ? text.slice(start + 1, end + 1) : ''
  };
  while (i < n) {
    const ch = text[i]
    if (ch === undefined) break
    const next = i + 1 < n ? text[i + 1] : ''
    if (ch === '\n') {
      line++
      i++;
      continue
    }
    if (ch === '/' && next === '/') {
      const startLine = line
      const start = i + 2
      i += 2
      while (i < n && text[i] !== '\n') i++
      comments.push({ line: startLine, kind: 'line', body: text.slice(start, i) })
      continue;
    }
    if (ch === '/' && next === '*') {
      const startLine = line
      const start = i + 2
      i += 2
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') line++
        i++;
      }
      const body = text.slice(start, i)
      if (i < n) i += 2
      comments.push({ line: startLine, kind: 'block', body })
      continue;
    }
    if (ch === '\'' || ch === '"') {
      const quote = ch
      i++;
      while (i < n) {
        if (text[i] === '\\') {
          if (text[i + 1] === '\n') line++
          i += 2
          continue;
        }
        if (text[i] === '\n') {
          line++
          i++;
          break
        }
        if (text[i] === quote) {
          i++
          break;
        }
        i++
      }
      canStartRegex = false
      continue;
    }
    if (ch === '`') {
      stack.push({ kind: 'template', depth: 0 })
      const scanned = scanTemplateBody(text, i + 1, line)
      i = scanned.i
      line = scanned.line
      if (scanned.kind === 'interpolation') {
        stack.push({ kind: 'brace', depth: 0 })
        canStartRegex = true
      } else if (scanned.kind === 'closed') {
        stack.pop()
        canStartRegex = false
      }
      continue
    }
    if (stack.length > 0) {
      const top = stack[stack.length - 1]
      if (top === undefined) { i++; continue }
      if (ch === '{') {
        top.depth++
        i++;
        canStartRegex = true
        continue;
      }
      if (ch === '}') {
        if (top.depth > 0) {
          top.depth--
          i++;
          canStartRegex = false
          continue;
        }
        if (top.kind === 'brace') {
          stack.pop()
          i++;
          const resumed = scanTemplateBody(text, i, line)
          i = resumed.i
          line = resumed.line
          if (resumed.kind === 'interpolation') {
            stack.push({ kind: 'brace', depth: 0 })
            canStartRegex = true
          } else if (resumed.kind === 'closed') {
            if (stack[stack.length - 1]?.kind === 'template') stack.pop()
            canStartRegex = false
          }
          continue
        }
      }
    }
    if (ch === '/' && canStartRegex && next !== '/' && next !== '*') {
      i++
      let inClass = false
      while (i < n) {
        const rc = text[i]
        if (rc === '\\') {
          i += 2
          continue;
        }
        if (rc === '[') inClass = true
        else if (rc === ']') inClass = false
        else if (rc === '/' && !inClass) {
          i++
          while (i < n && /[a-z]/i.test(text[i] ?? '')) i++
          break;
        } else if (rc === '\n') {
          line++
          i++;
          break
        }
        i++
      }
      canStartRegex = false
      continue;
    }
    if (/[ \t\r]/.test(ch)) {
      i++
      continue;
    }
    if ('([{:;,=!&|?+-*%^~<>'.includes(ch)) {
      canStartRegex = true
    } else if (/[A-Za-z_$]/.test(ch)) {
      const start = i
      while (i < n && /[A-Za-z0-9_$]/.test(text[i] ?? '')) i++
      const word = text.slice(start, i)
      canStartRegex = REGEX_PREV_KEYWORDS.has(word)
      continue;
    } else if (/[0-9]/.test(ch) || ch === ')' || ch === ']' || ch === '}') {
      canStartRegex = false
    } else {
      const w = peekWordBack(i)
      canStartRegex = REGEX_PREV_KEYWORDS.has(w)
    }
    i++
  }
  return comments
}
function matchWideSuppressLine(rawText: string, kind: 'line' | 'block'): string | null {
  const trimmed = rawText.replace(/^\s*\*+\s?/, '').trim()
  if (!trimmed) return null
  if (/^@ts-nocheck(?:\b|$)/.test(trimmed)) return '@ts-nocheck（文件级关闭类型检查）'
  if (/^@ts-ignore(?:\b|$)/.test(trimmed)) return '@ts-ignore（无理由吞掉 TS 错误——需极窄场景请用带原因的 @ts-expect-error）'
  const lintMatch = /^(eslint|oxlint)-disable(?:-(next-line|line))?(?:\s+(.*))?$/.exec(trimmed)
  if (!lintMatch) return null
  const tool = lintMatch[1] ?? ''
  const scope = lintMatch[2] ?? ''
  const rest = lintMatch[3] ?? ''
  if (!scope) {
    return `${kind === 'block' ? '/*' : '//'} ${tool}-disable（作用域过宽，禁止块/文件级关闭 lint）`
  }
  const parts = rest.split(/(?:^|\s)--(?:\s|$)/)
  const rulesPart = (parts[0] ?? '').trim()
  if (!rulesPart) {
    return `${tool}-disable-${scope} 未指定具体规则名（禁止全规则静音）`
  }
  const reasonPart = parts.slice(1).join(' -- ').trim()
  if (nonSpaceLength(reasonPart) < MIN_SUPPRESS_REASON_CHARS) {
    return `${tool}-disable-${scope} 缺「-- <理由>」（≥${MIN_SUPPRESS_REASON_CHARS} 字）——具名只说明停用哪条规则，理由才说明为什么这里能合法`
  }
  return null
}
export interface WideSuppressHit {
  line: number
  reason: string
}
export function scanWideSuppressions(text: string): WideSuppressHit[] {
  const hits: WideSuppressHit[] = []
  for (const comment of extractJsComments(text)) {
    const subLines = comment.body.split('\n')
    for (let offset = 0; offset < subLines.length; offset++) {
      const reason = matchWideSuppressLine(subLines[offset] ?? '', comment.kind)
      if (reason) {
        hits.push({ line: comment.line + offset, reason })
        break;
      }
    }
  }
  return hits
}
