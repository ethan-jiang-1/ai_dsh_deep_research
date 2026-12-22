/**
 * citation-linkify.ts —— 内存预处理终稿 Markdown 中的证据引用为可点 Markdown 链接（纯函数）。
 *
 * 规则：
 *   - 绝不修改磁盘 `final*.md`；只做呈现层内存转换。
 *   - 围栏代码块（``` / ~~~）与行内反引号跨度内的文本原样保留，不转换。
 *   - 支持 `[来源: evidence/foo.md]` / `[来源：evidence/foo.md]` / `[Source: evidence/foo.md]`
 *     以及 `[evidence/foo.md]`（后面未紧跟 `(` 避免重复链接）。
 */

import { scanMarkdownFences } from '../shared/markdown-mask.ts'

const CITATION_RE = /\[(?:来源|Source)\s*[:：]\s*(evidence\/[^\]\s)]+\.[mM][dD])\](?!\()|\[(evidence\/[^\]\s)]+\.[mM][dD])\](?!\()/g

function isEscapedAt(str: string, pos: number): boolean {
  let slashes = 0
  for (let idx = pos - 1; idx >= 0 && str[idx] === '\\'; idx -= 1) {
    slashes += 1
  }
  return slashes % 2 === 1
}

function replaceCitationsAvoidingLinks(plain: string): string {
  // 跳过已有 [label](...) 链接区间并尊重反斜杠转义（\[ 不作链接/引用起点），避免切碎转义前缀。
  let out = ''
  let plainStart = 0
  let i = 0
  const flushPlain = (chunk: string): string =>
    chunk.replace(CITATION_RE, (full, p1?: string, p2?: string, offset?: number) => {
      if (typeof offset === 'number' && isEscapedAt(chunk, offset)) return full
      const target = p1 ?? p2
      if (target === undefined || target.split('/').includes('..')) return full
      return `${full}(${target})`
    })
  if (!plain.includes('](')) return flushPlain(plain)
  while (i < plain.length) {
    if (plain[i] === '[' && !isEscapedAt(plain, i)) {
      if (plain.indexOf('](', i) === -1) break
      let depth = 1
      let j = i + 1
      while (j < plain.length && depth > 0) {
        if (plain[j] === '\\') { j += 2; continue }
        if (plain[j] === '[') depth += 1
        else if (plain[j] === ']') depth -= 1
        j += 1
      }
      if (depth === 0 && plain[j] === '(') {
        // 跳过完整 URL 目的地（支持成对括号与转义字符）
        let k = j + 1
        let parenDepth = 1
        while (k < plain.length && parenDepth > 0) {
          if (plain[k] === '\\') { k += 2; continue }
          if (plain[k] === '(') parenDepth += 1
          else if (plain[k] === ')') parenDepth -= 1
          k += 1
        }
        const skipEnd = parenDepth === 0 ? k : j + 1
        out += flushPlain(plain.slice(plainStart, i))
        out += plain.slice(i, skipEnd)
        plainStart = skipEnd
        i = skipEnd
        continue
      }
    }
    i += 1
  }
  if (plainStart < plain.length) out += flushPlain(plain.slice(plainStart))
  return out
}

function linkifyInlineSegment(segment: string): string {
  // 按 CommonMark 规则跳过多反引号内联代码跨度（开闭反引号个数严格相等）。
  let out = ''
  let plainStart = 0
  let i = 0
  while (i < segment.length) {
    if (segment[i] !== '`') {
      i += 1
      continue
    }
    let openEnd = i
    while (openEnd < segment.length && segment[openEnd] === '`') openEnd += 1
    const tickLen = openEnd - i
    let search = openEnd
    let closeEnd = -1
    while (search < segment.length) {
      const idx = segment.indexOf('`', search)
      if (idx === -1) break
      let runEnd = idx
      while (runEnd < segment.length && segment[runEnd] === '`') runEnd += 1
      if (runEnd - idx === tickLen) {
        closeEnd = runEnd
        break
      }
      search = runEnd
    }
    if (closeEnd !== -1) {
      out += replaceCitationsAvoidingLinks(segment.slice(plainStart, i))
      out += segment.slice(i, closeEnd)
      plainStart = closeEnd
      i = closeEnd
    } else {
      i = openEnd
    }
  }
  out += replaceCitationsAvoidingLinks(segment.slice(plainStart))
  return out
}

/**
 * 将终稿文本中的 `[来源: evidence/xx.md]` 转为可点击 Markdown 链接，跳过代码块与行内代码。
 */
export function linkifyEvidenceCitations(markdown: string): string {
  if (typeof markdown !== 'string' || markdown === '') return ''
  const normalized = markdown.replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const fences = scanMarkdownFences(normalized)
  let inIndentedCode = false
  return lines
    .map((line, idx) => {
      if (fences[idx]?.inFence || fences[idx]?.isFenceBoundary) {
        inIndentedCode = false
        return line
      }
      const isIndented = /^(?: {4}|\t)/.test(line)
      const prevLine = idx > 0 ? (lines[idx - 1] ?? '') : ''
      if (isIndented && (inIndentedCode || prevLine.trim() === '')) {
        inIndentedCode = true
        return line
      }
      if (line.trim() !== '') inIndentedCode = false
      return linkifyInlineSegment(line)
    })
    .join('\n')
}
