/**
 * markdown-mask.ts —— 全仓唯一的 CommonMark 结构遮罩纯函数。
 *
 * 2026-12-24 的审计后从手写状态机重切（L1）：结构判定由 `mdast-util-from-markdown`
 * 负责，本文件只做 AST → 等长行的投影。旧的 `FENCE_RE` / blockquote / list / tab-stop
 * 状态机已删除；以后修 CommonMark 语义应升级 parser 或投影，不再新增容器特例分支。
 *
 * 职责：把非正文结构（fenced code / indented code / 块级 HTML 注释）整行替换为空串 `''`，
 * 把段落与标题内的行内 HTML 注释 `<!-- ... -->` 按字符区间剥除（保留换行与原始行数）。
 * 消费方：`review-readiness.ts`、`domain.ts` 与 L0 文档/证据扫描（门禁）。
 * 外部真值契约 = 真实 mdast 的逐行对账。
 */
import { fromMarkdown, type Extension } from 'mdast-util-from-markdown'

export interface MarkdownFenceLine {
  readonly inFence: boolean
  readonly isFenceBoundary: boolean
  readonly info: string
}

/** 经 CommonMark 围栏解析器提取的单段代码围栏块（含闭合态与顶层归属）。 */
export interface MarkdownFencedBlock {
  readonly info: string
  readonly body: string
  readonly closed: boolean
  readonly topLevel: boolean
}

interface MdPosition {
  readonly start: { readonly line: number; readonly column: number; readonly offset: number }
  readonly end: { readonly line: number; readonly column: number; readonly offset: number }
}

interface MdNode {
  readonly type: string
  readonly value?: string
  readonly position?: MdPosition
  readonly children?: readonly unknown[]
}

function isMdNode(value: unknown): value is MdNode {
  if (typeof value !== 'object' || value === null) return false
  return typeof Reflect.get(value, 'type') === 'string'
}

/** BOM 与 CRLF 归一（与 mdast oracle 及历史遮罩入口一致）。 */
function normalizeMarkdown(text: unknown): string {
  const value = typeof text === 'string' ? text : ''
  const noBom = value.charCodeAt(0) === 0xfeff ? value.slice(1) : value
  return noBom.replace(/\r\n?/g, '\n')
}

interface MdWalkContext {
  readonly parentType: string | null
  readonly inContainer: boolean
  /** 祖先里是否有 paragraph/heading：行内 HTML 注释可出现在其中任意深度的内联容器里。 */
  readonly inInlineScope: boolean
}

function walkMdast(
  node: unknown,
  context: MdWalkContext,
  visit: (node: MdNode, context: MdWalkContext) => void,
): void {
  if (!isMdNode(node)) return
  visit(node, context)
  if (!Array.isArray(node.children)) return
  const inContainer = context.inContainer || node.type === 'blockquote' || node.type === 'list' || node.type === 'listItem'
  const inInlineScope = context.inInlineScope || node.type === 'paragraph' || node.type === 'heading'
  for (const child of node.children) {
    walkMdast(child, { parentType: node.type, inContainer, inInlineScope }, visit)
  }
}

interface FenceTokenSpan {
  readonly type: 'codeFencedFence' | 'codeFencedFenceSequence'
  readonly startOffset: number
  readonly endOffset: number
}

interface ParsedMarkdown {
  readonly root: unknown
  readonly fenceTokens: readonly FenceTokenSpan[]
}

function parseMarkdown(text: string): ParsedMarkdown {
  const fenceTokens: FenceTokenSpan[] = []
  const extension: Extension = {
    afterExit(token) {
      if (token.type !== 'codeFencedFence' && token.type !== 'codeFencedFenceSequence') return
      const { offset: startOffset } = token.start
      const { offset: endOffset } = token.end
      if (startOffset === undefined || endOffset === undefined) return
      fenceTokens.push({ type: token.type, startOffset, endOffset })
    },
  }
  return { root: fromMarkdown(text, { mdastExtensions: [extension] }), fenceTokens }
}

function isCommentHtml(node: MdNode): boolean {
  return node.type === 'html' && typeof node.value === 'string' && node.value.trimStart().startsWith('<!--')
}

function blockMaskedLinesOf(root: unknown): {
  readonly blockMaskedLines: ReadonlySet<number>
  readonly inlineCommentRanges: readonly (readonly [number, number])[]
} {
  const blockMaskedLines = new Set<number>()
  const inlineCommentRanges: Array<readonly [number, number]> = []
  walkMdast(root, { parentType: null, inContainer: false, inInlineScope: false }, (node, context) => {
    if (node.position === undefined) return
    if (node.type === 'code') {
      const endLine = node.position.end.line - (node.position.end.column === 1 ? 1 : 0)
      for (let line = node.position.start.line; line <= endLine; line += 1) blockMaskedLines.add(line)
      return
    }
    if (!isCommentHtml(node)) return
    if (context.inInlineScope) {
      inlineCommentRanges.push([node.position.start.offset, node.position.end.offset])
      return
    }
    for (let line = node.position.start.line; line <= node.position.end.line; line += 1) blockMaskedLines.add(line)
  })
  return { blockMaskedLines, inlineCommentRanges }
}

/**
 * 将 Markdown 文本遮罩为等长行数组：代码块与块级 HTML 注释行置 `''`，行内 HTML 注释剥除。
 */
export function maskMarkdownLines(text: string): string[] {
  const src = normalizeMarkdown(text)
  const { blockMaskedLines, inlineCommentRanges } = blockMaskedLinesOf(parseMarkdown(src).root)
  const keep = new Uint8Array(src.length).fill(1)
  for (const [start, end] of inlineCommentRanges) {
    for (let i = start; i < end; i += 1) {
      if (src.charAt(i) !== '\n') keep[i] = 0
    }
  }
  let stripped = ''
  for (let i = 0; i < src.length; i += 1) {
    if (keep[i] === 1) stripped += src.charAt(i)
  }
  const lines = stripped.split('\n')
  for (const line of blockMaskedLines) {
    if (lines[line - 1] !== undefined) lines[line - 1] = ''
  }
  return lines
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
 * 剥离 UTF-8 BOM 并遮罩为 branded `MaskedMarkdownLines`（编译期防止漏调 mask）。
 */
export function maskMarkdown(text: string): MaskedMarkdownLines {
  return Object.assign(maskMarkdownLines(text), { [MASKED_MARKDOWN_BRAND]: true as const })
}

/**
 * 剥离 UTF-8 BOM 并遮罩为等行数的纯正文 Markdown 字符串（代码块与注释已清空）。
 */
export function maskMarkdownText(text: string): string {
  return maskMarkdown(text).join('\n')
}

interface FenceRecord {
  readonly startLine: number
  readonly endLine: number
  readonly info: string
  readonly body: string
  readonly closed: boolean
  readonly topLevel: boolean
}

function fenceRecordsOf(text: string): {
  readonly rawLines: readonly string[]
  readonly records: readonly FenceRecord[]
} {
  const src = normalizeMarkdown(text)
  const rawLines = src.split('\n')
  const records: FenceRecord[] = []
  const { root, fenceTokens } = parseMarkdown(src)
  walkMdast(root, { parentType: null, inContainer: false, inInlineScope: false }, (node, context) => {
    if (node.type !== 'code' || node.position === undefined) return
    const nodeStart = node.position.start.offset
    const nodeEnd = node.position.end.offset
    const fences = fenceTokens.filter(token =>
      token.type === 'codeFencedFence'
      && token.startOffset >= nodeStart
      && token.startOffset < nodeEnd,
    )
    // mdast 把 fenced code 的 position 覆盖到真实闭合行；只有 parser 产出的
    // codeFencedFence token 才区分闭合态，不能再从末尾字符串反推语法。
    if (fences.length === 0) return
    const opening = fences[0]
    const sequence = fenceTokens.find(token =>
      token.type === 'codeFencedFenceSequence'
      && token.startOffset === opening?.startOffset,
    )
    const info = sequence === undefined || opening === undefined
      ? ''
      : src.slice(sequence.endOffset, opening.endOffset).trim()
    const closed = fences.length >= 2
    const startLine = node.position.start.line
    const endLine = node.position.end.line
    const endColumn = node.position.end.column
    const bodyEnd = closed || endColumn === 1 ? endLine - 1 : endLine
    records.push({
      startLine,
      endLine,
      info,
      body: rawLines.slice(startLine, bodyEnd).join('\n'),
      closed,
      topLevel: !context.inContainer,
    })
  })
  records.sort((a, b) => a.startLine - b.startLine)
  return { rawLines, records }
}

/**
 * 按 CommonMark 围栏规则逐行判定代码围栏归属（支持 ~~~、反引号与嵌套容器）。
 * 缩进代码不是围栏：不进入 fence 状态；遮罩走 `maskMarkdownLines`。
 */
export function scanMarkdownFences(text: string): readonly MarkdownFenceLine[] {
  const { rawLines, records } = fenceRecordsOf(text)
  const states: MarkdownFenceLine[] = Array.from(
    { length: rawLines.length },
    () => ({ inFence: false, isFenceBoundary: false, info: '' }),
  )
  for (const record of records) {
    states[record.startLine - 1] = { inFence: false, isFenceBoundary: true, info: record.info }
    for (let line = record.startLine + 1; line <= record.endLine - (record.closed ? 1 : 0); line += 1) {
      states[line - 1] = { inFence: true, isFenceBoundary: false, info: record.info }
    }
    if (record.closed) states[record.endLine - 1] = { inFence: false, isFenceBoundary: true, info: '' }
  }
  return states
}

/**
 * 按 CommonMark 围栏规则提取全部代码围栏块（唯一正本，供门禁与契约测试共用）。
 */
export function extractFencedBlocks(text: string): readonly MarkdownFencedBlock[] {
  return fenceRecordsOf(text).records.map(({ info, body, closed, topLevel }) => ({ info, body, closed, topLevel }))
}
