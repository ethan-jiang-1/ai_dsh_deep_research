/**
 * markdown-slice.ts — Markdown 大纲/章节抽取、UNVERIFIED 横幅与纯协议内分层分页引擎。
 *
 * 所有截断尾注零本机绝对路径泄露，只通过 `offset` 与 `resourceUri` 引导续读。
 */
import { maskMarkdownLines } from 'dsh-deep-research-pack/domain'
import type { ReportArtifactKind } from '../../types.ts'

export const PARTIAL_UNVERIFIED_BANNER =
  '> [!WARNING] UNVERIFIED PARTIAL DRAFT — Critic verification did NOT pass. Treat every claim below as provisional and disclose verification gaps to the end user.'

/** 提取 Markdown 一至三级标题目录大纲（供 `view: "brief"` 导航；围栏/注释经 canonical 遮罩）。 */
export function extractMarkdownOutline(markdown: string): string[] {
  const out: string[] = []
  for (const line of maskMarkdownLines(markdown.replace(/^\uFEFF/, ''))) {
    const m = /^(#{1,3})\s+(.+)$/.exec(line.trim())
    if (m?.[1] !== undefined && m[2] !== undefined) {
      out.push(`${m[1]} ${m[2].trim()}`)
      if (out.length >= 40) break
    }
  }
  return out
}

/** 按标题关键词抽取单个章节内容（不区分大小写子串匹配；未命中返回 null；围栏/注释经 canonical 遮罩）。 */
export function extractMarkdownSection(markdown: string, sectionQuery: string): string | null {
  const needle = sectionQuery.trim().toLowerCase()
  if (needle === '') return null
  const lines = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  const maskedLines = maskMarkdownLines(markdown.replace(/^\uFEFF/, ''))
  let matchStart = -1
  let matchLevel = 0
  for (let i = 0; i < maskedLines.length; i += 1) {
    const line = maskedLines[i] ?? ''
    const m = /^(#{1,6})\s+(.+)$/.exec(line.trim())
    if (m?.[1] === undefined || m[2] === undefined) continue
    const level = m[1].length
    const title = m[2].trim().toLowerCase()
    if (matchStart === -1) {
      if (title.includes(needle)) {
        matchStart = i
        matchLevel = level
      }
    } else if (level <= matchLevel) {
      return lines.slice(matchStart, i).join('\n').trim()
    }
  }
  if (matchStart >= 0) {
    return lines.slice(matchStart).join('\n').trim()
  }
  return null
}

/**
 * BUG-960：partial_unverified 的 UNVERIFIED 横幅唯一判据（tool 的 report 视图与 MCP Resources 镜像共用）。
 * 仅 text/markdown 工件加横幅；已带横幅不重复；delivered 等其它状态原样返回。
 */
export function withPartialUnverifiedBanner(
  text: string,
  input: { readonly status: string; readonly mimeType: string },
): string {
  if (
    input.status !== 'partial_unverified'
    || input.mimeType !== 'text/markdown'
    || text.startsWith(PARTIAL_UNVERIFIED_BANNER)
  ) {
    return text
  }
  return `${PARTIAL_UNVERIFIED_BANNER}\n\n${text}`
}

/** 续读调用参数（nextAction 与分页尾注共用的事实源）。 */
export interface ContinuationCall {
  readonly jobId: string
  readonly view: 'brief' | 'full' | 'artifact'
  readonly artifact: ReportArtifactKind
  readonly section?: string
  readonly evidenceId?: string
}

/**
 * BUG-949：构造续读 `research_report(...)` 的实参串——nextAction 与正文截断尾注共用，
 * 保留 `section` / `evidenceId` 等全部收窄参数；brief 续读自动升为 full。
 */
export function nextCallArgs(input: ContinuationCall, offset: number): string {
  const args = [
    `jobId=${JSON.stringify(input.jobId)}`,
    `view=${JSON.stringify(input.view === 'brief' ? 'full' : input.view)}`,
    `artifact=${JSON.stringify(input.artifact)}`,
  ]
  if (input.section !== undefined) args.push(`section=${JSON.stringify(input.section)}`)
  if (input.evidenceId !== undefined) args.push(`evidenceId=${JSON.stringify(input.evidenceId)}`)
  args.push(`offset=${String(offset)}`)
  return args.join(', ')
}

function isHighSurrogateCodeUnit(code: number): boolean {
  return code >= 0xD800 && code <= 0xDBFF
}

function isLowSurrogateCodeUnit(code: number): boolean {
  return code >= 0xDC00 && code <= 0xDFFF
}

/**
 * 纯协议内分页切片（零本机路径泄露，给出清晰 `offset` 与 `resourceUri` 续读指引）。
 *
 * BUG-958：切片端点回退到 UTF-16 code point 边界（每页都是合法文本；调用方 offset 落在
 * 代理对中间时起点推进到下一个 code point 边界）。
 * BUG-983：`maxChars` 是 content 的总预算——截断尾注也计入，必要时缩短 slice 让位。
 */
export function paginateArtifactText(input: {
  readonly fullText: string
  readonly offset: number
  readonly maxChars: number
  readonly jobId: string
  readonly view: 'brief' | 'full' | 'artifact'
  readonly artifact: ReportArtifactKind
  readonly resourceUri: string
  readonly section?: string
  readonly evidenceId?: string
}): {
  readonly content: string
  readonly offset: number
  readonly returnedChars: number
  readonly totalChars: number
  readonly hasMore: boolean
  readonly nextOffset: number | null
} {
  const totalChars = input.fullText.length
  const requestedOffset = Math.max(0, Math.min(totalChars, Math.trunc(input.offset)))
  const safeMax = Math.max(256, Math.min(60_000, Math.trunc(input.maxChars)))
  let safeOffset = requestedOffset
  if (
    safeOffset > 0
    && safeOffset < totalChars
    && isLowSurrogateCodeUnit(input.fullText.charCodeAt(safeOffset))
    && isHighSurrogateCodeUnit(input.fullText.charCodeAt(safeOffset - 1))
  ) {
    safeOffset += 1
  }

  const boundaryEnd = (proposedEnd: number): number => {
    let end = Math.max(safeOffset, Math.min(totalChars, proposedEnd))
    if (
      end > safeOffset
      && end < totalChars
      && isHighSurrogateCodeUnit(input.fullText.charCodeAt(end - 1))
      && isLowSurrogateCodeUnit(input.fullText.charCodeAt(end))
    ) {
      end -= 1
    }
    return end
  }

  const fullNote = (endOffset: number): string =>
    `\n\n...[truncated at ${endOffset}/${totalChars} chars; call research_report(${nextCallArgs(input, endOffset)}) or read MCP resource ${input.resourceUri}]`
  const compactNote = (endOffset: number): string =>
    `\n\n...[truncated at ${endOffset}/${totalChars} chars; call research_report with the same arguments and offset=${String(endOffset)} (see nextAction) or read MCP resource ${input.resourceUri}]`

  const fit = (noteFor: (end: number) => string): { end: number; note: string; hasMore: boolean } => {
    let end = boundaryEnd(safeOffset + safeMax)
    let hasMore = end < totalChars
    let note = hasMore ? noteFor(end) : ''
    for (let attempt = 0; attempt < 16 && hasMore; attempt += 1) {
      const overflow = (end - safeOffset) + note.length - safeMax
      if (overflow <= 0) break
      const nextEnd = boundaryEnd(end - overflow)
      if (nextEnd >= end) break
      end = nextEnd
      hasMore = end < totalChars
      note = hasMore ? noteFor(end) : ''
    }
    return { end, note, hasMore }
  }

  let page = fit(fullNote)
  if (page.hasMore && (page.end - safeOffset) + page.note.length > safeMax) {
    // 极长 section/evidenceId 让完整尾注塞不进 maxChars：退到不依赖参数的紧凑尾注。
    page = fit(compactNote)
  }
  if (page.hasMore && (page.end - safeOffset) + page.note.length > safeMax) {
    // 病态长尾注（超长 resourceUri 等）：宁可不带尾注也必须让 content 落在 maxChars 内并保证前进。
    const end = boundaryEnd(safeOffset + safeMax)
    page = { end, note: '', hasMore: end < totalChars }
  }
  if (page.hasMore && page.end <= safeOffset) {
    let end = safeOffset + 1
    if (end < totalChars && isHighSurrogateCodeUnit(input.fullText.charCodeAt(safeOffset))) end += 1
    end = Math.min(totalChars, end)
    page = { end, note: '', hasMore: end < totalChars }
  }

  const slice = input.fullText.slice(safeOffset, page.end)
  const content = page.hasMore ? `${slice}${page.note}` : slice
  const nextOffset = page.hasMore ? page.end : null
  return {
    content,
    offset: safeOffset,
    returnedChars: slice.length,
    totalChars,
    hasMore: page.hasMore,
    nextOffset,
  }
}
