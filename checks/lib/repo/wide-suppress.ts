// wide-suppress.ts — 静态检测 JS/TS 源码中的文件级/宽抑制注释（no-wide-suppress 门禁核）。
// 只扫真实词法注释（跳过字符串、模板字面量与正则字面量），避免文档字符串或测试构造自咬；
// 拦截：/* eslint-disable ... / /* oxlint-disable ...（非 next-line/line 或无具名规则）、@ts-nocheck、@ts-ignore，
// 以及**具名但不带理由**的单行抑制（2026-12-09：具名只说明「停用哪条规则」，理由才说明「为什么这里能合法」；
// 抑制的实际约束力 ≈ 修复成本 ÷ 绕过成本，缺理由时分母仍是 1 秒——见 notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md）。

/** 单行抑制 `-- <理由>` 的非空白字符下限（不判真伪，只判「有没有、够不够长」）。 */
export const MIN_SUPPRESS_REASON_CHARS = 12

/** 数非空白字符（CJK 计 1；理由太短 = 没交代为什么）。 */
const nonSpaceLength = (text: string): number => text.replace(/\s+/g, '').length

export const WIDE_SUPPRESS_EXT_RE = /\.(?:[cm]?[jt]s|tsx|jsx)$/

const REGEX_PREV_KEYWORDS = new Set([
  'return', 'throw', 'case', 'delete', 'void', 'typeof',
  'instanceof', 'in', 'of', 'await', 'yield', 'new', 'else', 'do',
])

/**
 * 从模板字面量体的当前游标向后扫：跳过转义、累计行号，遇 `${` 或闭合反引号即停。
 * 调用方负责帧栈（`interpolation` 入 brace 帧；`closed` 出 template 帧——扫描起点栈顶必为
 * 当前 template 帧）与 `canStartRegex`，并接管返回的新游标/行号。
 * @param text - 源码
 * @param from - 体起点（开引号之后 / `${...}` 闭合 `}` 之后）
 * @param line - 起点行号
 * @returns kind：`interpolation` = 进入 `${...}`；`closed` = 反引号闭合；`eof` = 未闭合到文件尾
 */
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
/** 一条真实词法注释（跳过字符串/模板/正则后的结果）。 */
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

    // Line comment
    if (ch === '/' && next === '/') {
      const startLine = line
      const start = i + 2
      i += 2
      while (i < n && text[i] !== '\n') i++
      comments.push({ line: startLine, kind: 'line', body: text.slice(start, i) })
      continue;
    }

    // Block comment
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

    // Strings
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

    // Template literal or closing } for `${...}`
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
          // Resume enclosing template literal scanning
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

    // Regex literal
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

/**
 * 判别单条注释中的禁用/宽抑制指令。
 * @param rawText 注释正文（已剥块注释星号前缀）。
 * @param kind 注释形态（行/块）。
 */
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

  // -next-line / -line 必须点名具体规则（剥掉 `-- reason` 说明后不能为空）
  const parts = rest.split(/(?:^|\s)--(?:\s|$)/)
  const rulesPart = (parts[0] ?? '').trim()
  if (!rulesPart) {
    return `${tool}-disable-${scope} 未指定具体规则名（禁止全规则静音）`
  }
  // 理由强制：`-- <理由>` ≥ MIN_SUPPRESS_REASON_CHARS 个非空白字符。理由真伪判不了（这是语义层，
  // 判了只会诱导填充词），只把「贴一行注释」的成本抬到「必须解释为什么这里能合法」。
  const reasonPart = parts.slice(1).join(' -- ').trim()
  if (nonSpaceLength(reasonPart) < MIN_SUPPRESS_REASON_CHARS) {
    return `${tool}-disable-${scope} 缺「-- <理由>」（≥${MIN_SUPPRESS_REASON_CHARS} 字）——具名只说明停用哪条规则，理由才说明为什么这里能合法`
  }
  return null
}

/**
 * 扫描 JS/TS 文件正文中的宽抑制注释。
 * @param {string} text
 * @returns {Array<{ line: number, reason: string }>}
 */
/** 一条宽抑制命中（行号 = 原文真实行号）。 */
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
