/**
 * markdown-mask.ts —— 全仓唯一的零依赖 CommonMark 结构遮罩纯函数（D55 补强）。
 *
 * 职责：把非正文结构（fenced code / indented code / 块级 HTML 注释）整行替换为空串 `''`，
 * 把段落与标题内的行内 HTML 注释 `<!-- ... -->` 按字符区间剥除（保留换行与原始行数），
 * 同时严格遵守 CommonMark 的四条组合规则：
 *   1. 容器退出自动闭合：blockquote（`>`）或列表项（`-` / `1.`）内的未闭合围栏与块级注释，
 *      在容器前缀退出或同级新列表项开始时立即闭合，绝不泄漏吞噬后续顶层标题/判据；
 *   2. 围栏优先于注释：围栏内的 `<!--` 是代码字面量；行首内联注释后的同行 ``` 不是围栏；
 *   3. 行内代码跨度优先于行内注释：匹配闭合的 `` `...` `` / ```` ``...`` ````（含跨行段落内代码跨度）
 *      与反斜杠转义 `\<!--` 内的 `<!--` 均是字面量，不触发注释剥除；
 *   4. 段落/标题作用域隔离：未闭合的行内 `<!--` 不跨空行或新块吞噬后续标题；闭合行后续多个注释逐段剥除。
 *
 * 消费方：`review-readiness.ts`（pack 双半，零外部依赖）与 L0 文档扫描（门禁/证据块）。
 * 外部真值契约 = Markdown 掩码一致性回归直接对照 `mdast-util-from-markdown`。
 */

const FENCE_RE = /^( {0,3})(`{3,}|~{3,})(.*)$/
const ATX_HEADING_RE = /^ {0,3}#{1,6}(?:\s|$)/
const BLOCK_COMMENT_OPEN_RE = /^ {0,3}<!--/
const LIST_MARKER_RE = /^( {0,3})([-*+]|\d{1,9}[.)])( +|\t|$)/
const ASCII_PUNCT_RE = /[!"#$%&'()*+,-./:;<=>?@[\\\]^_`{|}~]/

interface ListFrame {
  readonly id: number
  readonly quoteDepth: number
  readonly contentIndent: number
}

interface ActiveFence {
  readonly char: string
  readonly length: number
  readonly quoteDepth: number
  readonly listItemId: number | null
  readonly info: string
}

export interface MarkdownFenceLine {
  readonly inFence: boolean
  readonly isFenceBoundary: boolean
  readonly info: string
}

/** 经 CommonMark 围栏状态机提取的单段代码围栏块（含闭合态与顶层归属）。 */
export interface MarkdownFencedBlock {
  readonly info: string
  readonly body: string
  readonly closed: boolean
  readonly topLevel: boolean
}

interface ActiveBlockComment {
  readonly quoteDepth: number
  readonly listItemId: number | null
}

type LineKind = 'masked' | 'heading' | 'paragraph' | 'other'

function leadingIndentWidth(text: string, startCol = 0): number {
  let width = 0
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === ' ') width += 1
    else if (ch === '\t') width += 4 - ((startCol + width) % 4)
    else break
  }
  return width
}

/** 按目标缩进列宽剥离行首空白（兼容 CommonMark 制表符 4 列 tab-stop，BUG-1086）。 */
function stripIndentColumns(text: string, targetCols: number, startCol = 0): string {
  let col = 0
  let i = 0
  while (i < text.length && col < targetCols) {
    const ch = text[i]
    if (ch === ' ') { col += 1; i += 1 }
    else if (ch === '\t') {
      const next = col + (4 - ((startCol + col) % 4))
      if (next > targetCols) return `${' '.repeat(next - targetCols)}${text.slice(i + 1)}`
      col = next
      i += 1
    } else break
  }
  return col >= targetCols ? text.slice(i) : text
}

function isIndentedCodeContent(content: string): boolean {
  return content.startsWith('    ') || content.startsWith('\t')
}

/**
 * 在单个行内作用域（单行标题或连续段落行拼接串）内剥除已闭合的 `<!-- ... -->`，
 * 保护反斜杠转义与匹配长度的反引号代码跨度；保留全部 `\n` 使行数不变。
 */
function stripInlineCommentsInScope(scope: string): string {
  let out = ''
  let i = 0
  while (i < scope.length) {
    const ch = scope.charAt(i)
    if (ch === '\\' && i + 1 < scope.length && ASCII_PUNCT_RE.test(scope.charAt(i + 1))) {
      out += scope.slice(i, i + 2)
      i += 2
      continue
    }
    if (ch === '`') {
      let openEnd = i
      while (openEnd < scope.length && scope[openEnd] === '`') openEnd += 1
      const tickLen = openEnd - i
      let search = openEnd
      let closeEnd = -1
      while (search < scope.length) {
        const idx = scope.indexOf('`', search)
        if (idx === -1) break
        let runEnd = idx
        while (runEnd < scope.length && scope[runEnd] === '`') runEnd += 1
        if (runEnd - idx === tickLen) {
          closeEnd = runEnd
          break
        }
        search = runEnd
      }
      if (closeEnd !== -1) {
        out += scope.slice(i, closeEnd)
        i = closeEnd
      } else {
        out += scope.slice(i, openEnd)
        i = openEnd
      }
      continue
    }
    if (scope.startsWith('<!--', i)) {
      const end = scope.indexOf('-->', i + 4)
      if (end !== -1) {
        for (let k = i; k < end + 3; k += 1) {
          if (scope[k] === '\n') out += '\n'
        }
        i = end + 3
        continue
      }
    }
    out += ch
    i += 1
  }
  return out
}

function scanMarkdownStructure(
  text: string,
  mask: boolean,
): {
  readonly lines: string[]
  readonly fenceStates: readonly MarkdownFenceLine[]
  readonly fencedBlocks: readonly MarkdownFencedBlock[]
} {
  const rawText: unknown = text
  const rawSafe = typeof rawText === 'string' ? rawText : ''
  // BUG-996：统一在结构扫描入口剥离前导 UTF-8 BOM，避免第 1 行 ^ {0,3} 锚点（围栏/注释/标题）失效。
  const safeText = rawSafe.charCodeAt(0) === 0xfeff ? rawSafe.slice(1) : rawSafe
  const rawLines = safeText.replace(/\r\n?/g, '\n').split('\n')
  const working = mask ? [...rawLines] : []
  const kinds: LineKind[] = mask ? Array.from<LineKind>({ length: rawLines.length }).fill('other') : []
  const fenceStates: MarkdownFenceLine[] = Array.from(
    { length: rawLines.length },
    () => ({ inFence: false, isFenceBoundary: false, info: '' }),
  )
  const fencedBlocks: MarkdownFencedBlock[] = []
  let fenceLines: string[] = []

  const listStack: ListFrame[] = []
  let nextListId = 1
  let fence: ActiveFence | null = null
  let blockComment: ActiveBlockComment | null = null
  let inIndented = false
  let prevParagraph = false

  const hasListFrame = (id: number | null): boolean =>
    id === null || listStack.some(frame => frame.id === id)

  for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx += 1) {
    const rawLine = rawLines[lineIdx] ?? ''
    let column = 0
    // Structural tab stops matter before a fence; info strings remain byte-preserving.
    const fenceOffset = rawLine.search(/[`~]/)
    const prefix = fenceOffset < 0 ? rawLine : rawLine.slice(0, fenceOffset)
    const suffix = fenceOffset < 0 ? '' : rawLine.slice(fenceOffset)
    const scanLine = prefix.replace(/[^\t]|\t/g, (ch) => {
      if (ch !== '\t') { column += 1; return ch }
      const spaces = 4 - (column % 4)
      column += spaces
      return ' '.repeat(spaces)
    }) + suffix

    // 1. 剥除行首 blockquote 前缀并记录每层剩余文本
    const restAtDepth: string[] = [scanLine]
    let quoteDepth = 0
    let quoteRest = scanLine
    while (true) {
      const m = /^ {0,3}> ?/.exec(quoteRest)
      if (m === null) break
      quoteDepth += 1
      quoteRest = quoteRest.slice(m[0].length)
      restAtDepth.push(quoteRest)
    }
    let quotePrefixWidth = scanLine.length - quoteRest.length

    // A deeper list cannot survive if its outer list was left before a quote marker.
    const exitedOuter = listStack.findIndex(frame => frame.quoteDepth < quoteDepth
      && leadingIndentWidth(restAtDepth[frame.quoteDepth] ?? '',
        scanLine.length - (restAtDepth[frame.quoteDepth] ?? '').length) < frame.contentIndent)
    if (exitedOuter !== -1) listStack.splice(exitedOuter)

    // A nested quote may only become visible after the outer list indentation.
    let continuationList: ListFrame | undefined
    for (let i = listStack.length - 1; i >= 0; i -= 1) {
      const frame = listStack[i]
      if (frame !== undefined && frame.quoteDepth === quoteDepth) {
        continuationList = frame
        break
      }
    }
    if (continuationList !== undefined
      && leadingIndentWidth(quoteRest, quotePrefixWidth) >= continuationList.contentIndent) {
      let nested = stripIndentColumns(quoteRest, continuationList.contentIndent, quotePrefixWidth)
      while (true) {
        const match = /^ {0,3}> ?/.exec(nested)
        if (match === null) break
        nested = nested.slice(match[0].length)
        quoteDepth += 1
        restAtDepth.push(nested)
        quoteRest = nested
        quotePrefixWidth = scanLine.length - nested.length
      }
    }

    // 2. 先弹出因 quote 深度下降、未缩进就新开 '>'、或非空行缩进不足而退出的列表项
    while (listStack.length > 0) {
      const top = listStack[listStack.length - 1]
      if (top === undefined) break
      if (top.quoteDepth > quoteDepth) {
        listStack.pop()
        continue
      }
      if (top.quoteDepth < quoteDepth) {
        const atTop = restAtDepth[top.quoteDepth] ?? ''
        if (leadingIndentWidth(atTop, scanLine.length - atTop.length) < top.contentIndent) {
          listStack.pop()
          continue
        }
        break
      }
      if (quoteRest.trim() !== '' && leadingIndentWidth(quoteRest, quotePrefixWidth) < top.contentIndent) {
        listStack.pop()
        continue
      }
      break
    }

    // 3. 容器退出时自动闭合其内部的未闭合围栏 / 块级注释
    if (fence !== null && (quoteDepth < fence.quoteDepth || !hasListFrame(fence.listItemId))) {
      fencedBlocks.push({
        info: fence.info,
        body: fenceLines.join('\n'),
        closed: false,
        topLevel: fence.quoteDepth === 0 && fence.listItemId === null,
      })
      fenceLines = []
      fence = null
    }
    if (blockComment !== null && (quoteDepth < blockComment.quoteDepth || !hasListFrame(blockComment.listItemId))) {
      blockComment = null
    }

    // 计算当前活跃列表容器剥除缩进后的局部内容（用于围栏闭合与缩进代码判定）
    const activeTop = listStack.length > 0 && listStack[listStack.length - 1]?.quoteDepth === quoteDepth
      ? (listStack[listStack.length - 1] ?? null)
      : null
    let content = activeTop !== null && leadingIndentWidth(quoteRest, quotePrefixWidth) >= activeTop.contentIndent
      ? stripIndentColumns(quoteRest, activeTop.contentIndent, quotePrefixWidth)
      : quoteRest
    if (activeTop === null) {
      const indent = /^[ \t]*/.exec(content)?.[0] ?? ''
      content = ' '.repeat(leadingIndentWidth(indent, quotePrefixWidth)) + content.slice(indent.length)
    }

    // 4. 活跃围栏内：只认同层匹配的闭合围栏行，其余一律遮罩（`<!--` 不开注释）
    if (fence !== null) {
      const closeMatch = quoteDepth === fence.quoteDepth ? FENCE_RE.exec(content) : null
      const marker = closeMatch?.[2] ?? ''
      if (
        closeMatch !== null
        && marker.charAt(0) === fence.char
        && marker.length >= fence.length
        && (closeMatch[3] ?? '').trim() === ''
      ) {
        fenceStates[lineIdx] = { inFence: false, isFenceBoundary: true, info: '' }
        fencedBlocks.push({
          info: fence.info,
          body: fenceLines.join('\n'),
          closed: true,
          topLevel: fence.quoteDepth === 0 && fence.listItemId === null,
        })
        fenceLines = []
        fence = null
      } else {
        fenceStates[lineIdx] = { inFence: true, isFenceBoundary: false, info: fence.info }
        fenceLines.push(rawLine)
      }
      if (mask) {
        working[lineIdx] = ''
        kinds[lineIdx] = 'masked'
      }
      prevParagraph = false
      continue
    }

    // 5. 活跃块级 HTML 注释内：直到包含 `-->` 的行（整行均属 HTML block type 2）
    if (blockComment !== null) {
      if (quoteRest.includes('-->')) blockComment = null
      if (mask) {
        working[lineIdx] = ''
        kinds[lineIdx] = 'masked'
      }
      prevParagraph = false
      continue
    }

    // 6. 识别新开的列表项（支持嵌套列表 `- a\n  - b`）及其内嵌 blockquote（`- > ``` `，BUG-1086）
    let baseIndent = activeTop !== null ? activeTop.contentIndent : 0
    if (!isIndentedCodeContent(content) || !prevParagraph) {
      while (true) {
        const listMatch = LIST_MARKER_RE.exec(content)
        if (listMatch === null || (prevParagraph && content.trim() === listMatch[0].trim() && listMatch[3] === '')) break
        const markerSpaces = (listMatch[1] ?? '').length
        const markerToken = listMatch[2] ?? ''
        const afterMarker = listMatch[3] ?? ''
        // BUG-1137：CommonMark 列表标记后制表符推进到下一个 4 列 tab-stop（`4 - (col % 4)`），而非硬编码 4。
        const afterMarkerCol = baseIndent + markerSpaces + markerToken.length
        const tabStopWidth = 4 - ((quotePrefixWidth + afterMarkerCol) % 4)
        const padWidth = afterMarker === '\t' ? tabStopWidth : (afterMarker === '' ? 1 : afterMarker.length)
        const itemContentIndent = afterMarkerCol + (padWidth > 4 ? 1 : padWidth)
        const id = nextListId
        nextListId += 1
        listStack.push({ id, quoteDepth, contentIndent: itemContentIndent })
        baseIndent = itemContentIndent
        content = afterMarker === '' ? '' : content.slice(markerSpaces + markerToken.length + (padWidth > 4 ? 1 : afterMarker.length))
        while (true) {
          const nestedQuote = /^ {0,3}> ?/.exec(content)
          if (nestedQuote === null) break
          content = content.slice(nestedQuote[0].length)
          quoteDepth += 1
          baseIndent = 0
        }
        inIndented = false
        prevParagraph = false
      }
    }
    // 续行里仍可能位于列表项内嵌 blockquote 下（如 `  > readiness: PASS` / `  > ``` `）。
    if (listStack.length > 0) {
      while (true) {
        const nestedQuote = /^ {0,3}> ?/.exec(content)
        if (nestedQuote === null) break
        content = content.slice(nestedQuote[0].length)
        quoteDepth += 1
      }
    }

    const blank = content.trim() === ''
    const currentListId = listStack[listStack.length - 1]?.id ?? null

    // 7. 块级 HTML 注释起始（CommonMark §4.6 type 2：行首 0–3 空格 `<!--`，整行皆 HTML）
    if (BLOCK_COMMENT_OPEN_RE.test(content)) {
      if (!quoteRest.includes('-->')) {
        blockComment = { quoteDepth, listItemId: currentListId }
      }
      if (mask) {
        working[lineIdx] = ''
        kinds[lineIdx] = 'masked'
      }
      inIndented = false
      prevParagraph = false
      continue
    }

    // 8. Fenced code 起始（原始 content 行首判定；行内注释后的 ``` 不在行首，不触发）
    const openMatch = FENCE_RE.exec(content)
    const openMarker = openMatch?.[2] ?? ''
    if (
      openMatch !== null
      && openMarker !== ''
      && !(openMarker.charAt(0) === '`' && (openMatch[3] ?? '').includes('`'))
    ) {
      const fenceInfo = (openMatch[3] ?? '').trim()
      fence = {
        char: openMarker.charAt(0),
        length: openMarker.length,
        quoteDepth,
        listItemId: currentListId,
        info: fenceInfo,
      }
      fenceStates[lineIdx] = { inFence: false, isFenceBoundary: true, info: fenceInfo }
      fenceLines = []
      if (mask) {
        working[lineIdx] = ''
        kinds[lineIdx] = 'masked'
      }
      inIndented = false
      prevParagraph = false
      continue
    }

    // 9. Indented code（4 空格或 tab，且不能中断活跃段落）
    if (inIndented) {
      if (blank || isIndentedCodeContent(content)) {
        if (mask) {
          working[lineIdx] = ''
          kinds[lineIdx] = 'masked'
        }
        prevParagraph = false
        continue
      }
      inIndented = false
    } else if (!blank && isIndentedCodeContent(content) && !prevParagraph) {
      inIndented = true
      if (mask) {
        working[lineIdx] = ''
        kinds[lineIdx] = 'masked'
      }
      prevParagraph = false
      continue
    }

    // 10. 正文行分类：空行 / ATX 标题（单行行内作用域）/ 段落行（连续行共享行内作用域）
    if (blank) {
      if (mask) kinds[lineIdx] = 'other'
      prevParagraph = false
    } else if (ATX_HEADING_RE.test(content)) {
      if (mask) kinds[lineIdx] = 'heading'
      prevParagraph = false
    } else {
      if (mask) kinds[lineIdx] = 'paragraph'
      prevParagraph = true
    }
  }

  if (fence !== null) {
    fencedBlocks.push({
      info: fence.info,
      body: fenceLines.join('\n'),
      closed: false,
      topLevel: fence.quoteDepth === 0 && fence.listItemId === null,
    })
  }

  if (mask) {
    // Pass 2：按 ATX 单行或连续段落块剥除行内 HTML 注释（保护反引号代码跨度与反斜杠转义）
    let idx = 0
    while (idx < working.length) {
      const kind = kinds[idx]
      if (kind === 'heading') {
        working[idx] = stripInlineCommentsInScope(working[idx] ?? '')
        idx += 1
        continue
      }
      if (kind === 'paragraph') {
        let endIdx = idx + 1
        while (endIdx < working.length && kinds[endIdx] === 'paragraph') endIdx += 1
        const joined = working.slice(idx, endIdx).join('\n')
        const stripped = stripInlineCommentsInScope(joined).split('\n')
        for (let k = 0; k < endIdx - idx; k += 1) {
          working[idx + k] = stripped[k] ?? ''
        }
        idx = endIdx
        continue
      }
      idx += 1
    }
  }

  return { lines: working, fenceStates, fencedBlocks }
}

/** @internal Brand tag for {@link MaskedMarkdownLines}. */
export const MASKED_MARKDOWN_BRAND: unique symbol = Symbol('MaskedMarkdownLines')

/**
 * 经 `maskMarkdown()` 遮罩后的只读等长行数组 branded type。
 * 结构解析辅助函数接收本类型时，TypeScript 编译期即拒绝未遮罩的裸 `string[]`。
 */
export interface MaskedMarkdownLines extends ReadonlyArray<string> {
  readonly [MASKED_MARKDOWN_BRAND]: true
}

/**
 * 将 Markdown 文本遮罩为等长行数组：代码块与块级 HTML 注释行置 `''`，行内 HTML 注释剥除。
 */
export function maskMarkdownLines(text: string): string[] {
  return scanMarkdownStructure(text, true).lines
}

/**
 * 剥离 UTF-8 BOM 并遮罩为 branded `MaskedMarkdownLines`（编译期防止漏调 mask）。
 */
export function maskMarkdown(text: string): MaskedMarkdownLines {
  const safe = typeof text === 'string' && text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  return Object.assign(maskMarkdownLines(safe), { [MASKED_MARKDOWN_BRAND]: true as const })
}

/**
 * 剥离 UTF-8 BOM 并遮罩为等行数的纯正文 Markdown 字符串（代码块与注释已清空）。
 */
export function maskMarkdownText(text: string): string {
  return maskMarkdown(text).join('\n')
}

/**
 * 按 CommonMark 围栏规则逐行判定代码围栏归属（支持 ~~~、反引号行内跨度与列表/引用容器）。
 */
export function scanMarkdownFences(text: string): readonly MarkdownFenceLine[] {
  return scanMarkdownStructure(text, false).fenceStates
}

/**
 * 按 CommonMark 围栏规则提取全部代码围栏块（唯一正本，供门禁与契约测试共用）。
 */
export function extractFencedBlocks(text: string): readonly MarkdownFencedBlock[] {
  return scanMarkdownStructure(text, false).fencedBlocks
}
