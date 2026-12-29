// note-scan.ts — notes 门禁的 Markdown 结构扫描（BUG-175/179/183/185/188；纯函数，keyless）。
//
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
export function maskFencedCode(text: string): string[] {
  return maskMarkdownLines(text)
}
export function linesOutsideFences(text: string): Array<{ index: number, line: string }> {
  return maskFencedCode(text).map((line, index) => ({ index, line })).filter(({ line }) => line !== '')
}
export function h2Titles(text: string): Array<{ line: number, title: string }> {
  const masked = maskFencedCode(text)
  const out: Array<{ line: number, title: string }> = []
  for (const [index, line] of masked.entries()) {
    const match = /^ {0,3}##(?!#)\s*(.*)$/.exec(line)
    if (match !== null) out.push({ line: index + 1, title: (match[1] ?? '').trim() })
  }
  return out
}
/** 状态行的值面：状态标签本身的 `**`/`__`/反引号也是装饰（BUG-188）。 */
const statusValueOf = (line: string): string | null => {
  const rest = line.replace(/^ {0,3}> /, '')
  const decorated = /^(\*\*|__|`{1,2})(状态)[：:]\1\s*([\s\S]*)$/.exec(rest)
    ?? /^(\*\*|__|`{1,2})(状态)\1\s*[：:]\s*([\s\S]*)$/.exec(rest)
  if (decorated !== null) return (decorated[3] ?? '').replaceAll('**', '').trim()
  const plain = /^状态：\s*([\s\S]*)$/.exec(rest)
  return plain === null ? null : (plain[1] ?? '').replaceAll('**', '').trim()
}
export function statusLines(text: string): Array<{ line: number, value: string }> {
  const masked = maskFencedCode(text)
  const out: Array<{ line: number, value: string }> = []
  for (const [index, line] of masked.entries()) {
    const value = statusValueOf(line)
    if (value === null) continue
    out.push({ line: index + 1, value })
  }
  return out
}
