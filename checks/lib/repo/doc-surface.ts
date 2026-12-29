// doc-surface.ts — live 文档可读面的唯一枚举器（BUG-210/211/212/214 类级）。
//
import { scanMarkdownFences } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { textOfStrict } from '../shared/unknown-readers.ts'
export interface DocToken {
  line: number
  form: string
  kind: 'path' | 'command' | 'label'
  text: string
  path?: string
  paths?: string[]
  command?: string
}
export const ROOTS = [
  'packages', 'checks', 'tools', 'docs', 'tests', 'snapshots', 'probes', '_dist',
  'research-workspace', '.agents', 'dev', 'scripts',
]
const ROOT_ALT = ROOTS.map(r => r.replace(/\./g, '\\.')).join('|')
const EXT = '(?:json|yaml|yml|tsx|mjs|cjs|txt|md|js|ts|sh)'
export const SHAPES = Object.freeze([
  { form: 'backtick', producer: 'document', owner: 'doc-paths', case: 'doc-paths-dangling', note: '反引号内联代码里的路径' },
  { form: 'prose', producer: 'document', owner: 'doc-paths', case: 'doc-paths-prose-dangling', note: '散文里带扩展名的裸路径' },
  { form: 'table', producer: 'document', owner: 'doc-paths', case: 'doc-paths-table-retired-root', note: '表格单元里的裸路径（散文的表格位置）' },
  { form: 'fence-path', producer: 'document', owner: 'doc-paths', case: 'doc-paths-fenced-path-line', note: 'shell 围栏里的纯路径行' },
  { form: 'html-href', producer: 'document', owner: 'doc-paths', case: 'doc-paths-html-href', note: '<a href> 里的路径' },
  { form: 'link-label', producer: 'document', owner: 'doc-paths', case: 'doc-paths-retired-label', note: 'Markdown 链接文字里的入口名' },
  { form: 'fence-command', producer: 'document', owner: 'call-surface', case: 'call-surface-fenced-command', note: 'shell 围栏里的可执行行' },
  { form: 'indented-command', producer: 'document', owner: 'call-surface', case: 'call-surface-indented-command', note: '缩进代码块里的可执行行' },
  { form: 'ci-run', producer: 'ci', owner: 'call-surface', case: 'call-surface-ci-run', note: 'CI 工作流 run: 面' },
  { form: 'probe-header', producer: 'comment', owner: 'call-surface', case: 'call-surface-probe-header', note: '探针头注「何时跑」' },
])
export const ASSERTION_CASES = Object.freeze([
  { case: 'doc-paths-retired-root', owner: 'doc-paths', note: '退役根在反引号面判红 + vendor shorthand 放行对照' },
  { case: 'doc-paths-live-methods', owner: 'doc-paths', note: '活指令面（_backlog/methods + triggers.md）在扫描范围内' },
  { case: 'doc-paths-brace-expansion', owner: 'doc-paths', note: '花括号展开路径 `{a,b}` 逐项校验存在性（单占位 `{x}` 与含 `*` glob 放行）' },
  { case: 'doc-paths-note-present-tense', owner: 'doc-paths', note: 'Agent Note 现在时段（Problem/Decision/Consequences）的内联路径是合同：盘面 ∪ 搬家簿均未命中即红' },
  { case: 'doc-paths-note-retired-unregistered', owner: 'doc-paths', note: 'Note 现在时段引用退役根文件且簿未登记 → 红（搬家未登记与引用失效同一条红灯）' },
])
function leadingIndentOf(line: string): number {
  const m = line.match(/^\s*/)
  return m === null ? 0 : m[0].length
}
const HISTORY_HEADING = /^(?:Alternatives considered|Testing|Verification|Deferred|Related)$/
const HISTORY_DATELIKE = /\d{4}-\d{2}-\d{2}|实施记录|毕业记录|执行记录|复核轮|体检|验收判据/
export function presentTenseLines(text: unknown): Set<number> {
  const keep = new Set<number>()
  const raw = textOfStrict(text).replace(/\r\n?/g, '\n')
  const fences = scanMarkdownFences(raw)
  let inHistory = false
  for (const [i, line] of raw.split('\n').entries()) {
    const fence = fences[i]
    if (fence?.inFence || fence?.isFenceBoundary) continue
    if (line.startsWith('## ')) {
      const heading = line.slice(3).trim()
      inHistory = HISTORY_HEADING.test(heading) || HISTORY_DATELIKE.test(heading)
      continue
    }
    if (!inHistory) keep.add(i + 1)
  }
  return keep
}
export const COMMAND_FORMS = Object.freeze([
  { form: 'env-prefix', case: 'call-surface-env-prefix', note: 'FOO=1 node …' },
  { form: 'dot-slash', case: 'call-surface-dot-slash', note: 'node ./checks/…' },
  { form: 'wrapper', case: 'call-surface-wrapper', note: 'sudo / env / time 前缀' },
  { form: 'and-chain', case: 'call-surface-and-chain', note: 'echo x && node …' },
  { form: 'require-qualifier', case: 'call-surface-require-qualifier', note: '--require=checks/… 或 NODE_OPTIONS=' },
  { form: 'heredoc', case: 'call-surface-heredoc', note: 'bash -s <<EOF 的 body' },
  { form: 'indented', case: 'call-surface-indented-command', note: '四空格缩进的可执行行' },
  { form: 'yaml-folded', case: 'call-surface-ci-folded-run', note: 'run: >- / |+ 折叠块' },
])
const COMMAND_WORDS = 'node|bash|sh|source|pnpm|npx|npm|cd'
const SEGMENT_SPLIT = /\s*(?:&&|\|\||;)\s*/
const ENV_PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/
const WRAPPERS = /^(?:(?:sudo|time|env|command|nohup)\s+)+/
const PATH_IN_TEXT = new RegExp(`(?:^|[\\s"'\`(=])((?:\\./)?(?:${ROOT_ALT})/[A-Za-z0-9_./-]+)`, 'g')
const BRACE_PATH_IN_TEXT = new RegExp(`(?:^|[\\s"'\`(=])((?:\\./)?(?:${ROOT_ALT})/[A-Za-z0-9_./-]*\\{[A-Za-z0-9_./-]+(?:,[A-Za-z0-9_./-]+)+\\}[A-Za-z0-9_./-]*)`, 'g')
const PROSE_PATH = new RegExp(`(?<![A-Za-z0-9_./-])(?:${ROOT_ALT})/[A-Za-z0-9_./-]+\\.${EXT}`, 'g')
const ROOTED = new RegExp(`^(?:\\./)?(?:${ROOT_ALT})/`)
export function expandBracePath(raw: unknown): string[] {
  const s = cleanPath(raw)
  if (/[<>*?$…[\]]/.test(s)) return []
  const m = /^([^{}]*)\{([^{}]+)\}([^{}]*)$/.exec(s)
  if (!m) return []
  const items = (m[2] ?? '').split(',').map(part => part.trim())
  if (items.length < 2 || items.some(part => part === '')) return []
  return items.map(part => cleanPath(`${m[1] ?? ''}${part}${m[3] ?? ''}`))
}
export function cleanPath(raw: unknown): string {
  return String(raw)
    .trim()
    .replace(/^\.\//, '')
    .replace(/#L\d+(?:-L?\d+)?$/, '')
    .replace(/:\d+(?:-\d+)?$/, '')
    .replace(/[.,;:）)】]+$/, '')
}
export function isRetiredRoot(path: string): boolean {
  return /^(?:dev|scripts)\//.test(path) || path.startsWith('probes/run/')
}
export function retiredRootHint(path: string): string {
  if (path.startsWith('scripts/')) return 'checks/'
  if (path.startsWith('dev/')) return 'tools/'
  if (path.startsWith('probes/run/')) return 'probes/analyze/'
  return ''
}
export function isShellFence(info: unknown): boolean {
  const lang = textOfStrict(info).trim().toLowerCase().split(/\s+/)[0] ?? ''
  return lang === '' || ['sh', 'bash', 'shell', 'zsh', 'console', 'shell-session', 'fish'].includes(lang)
}
export function normalizeCommand(line: unknown): string {
  let s = String(line).trim().replace(/^\$\s+/, '').replace(/^>\s+/, '')
  if (s.startsWith('#') || s === '') return ''
  s = s.replace(/\s+#.*$/, '')
  const segments = s.split(SEGMENT_SPLIT).map((seg) => {
    const out = seg.trim().replace(ENV_PREFIX, '').replace(WRAPPERS, '')
    return out
  })
  return segments.find(seg => new RegExp(`^(?:${COMMAND_WORDS})\\b`).test(seg)) ?? ''
}
export function commandPathsOf(line: unknown): { command: string, paths: string[] } {
  const command = normalizeCommand(line)
  if (command === '') return { command: '', paths: [] }
  const cleaned = String(line).trim().replace(/^\$\s+/, '').replace(/\s+#.*$/, '')
  const paths = [...cleaned.matchAll(PATH_IN_TEXT)].map(m => cleanPath(m[1] ?? ''))
  return { command, paths }
}
export function commandPathsAnywhere(text: unknown): string[] {
  const line = textOfStrict(text)
  const hasCommand = new RegExp(`(?:^|[\\s：:，,（(\\x60])(?:${COMMAND_WORDS})\\s+`).test(line)
  if (!hasCommand) return []
  return [...line.matchAll(PATH_IN_TEXT)].map(m => cleanPath(m[1] ?? ''))
}
const isPlaceholderAt = (line: string, end: number): boolean => /[<{*?$…[\]]/.test(line.slice(end, end + 1))
const isPurePathLine = (line: string): string | null => {
  const s = line.trim()
  if (s === '' || /\s/.test(s) || /[<{*?$…[\]]/.test(s)) return null
  return ROOTED.test(s) ? cleanPath(s) : null
}
export function scanDocument(text: unknown): DocToken[] {
  const out: DocToken[] = []
  const raw = textOfStrict(text).replace(/\r\n?/g, '\n')
  const lines = raw.split('\n')
  const fences = scanMarkdownFences(raw)
  for (const [index, line] of lines.entries()) {
    const at = index + 1
    const fence = fences[index]
    if (fence?.isFenceBoundary) continue
    if (fence?.inFence) {
      const { command, paths } = commandPathsOf(line)
      if (command !== '') {
        out.push({ line: at, form: 'fence-command', kind: 'command', text: line.trim(), command, paths })
        continue
      }
      if (isShellFence(fence.info)) {
        const path = isPurePathLine(line)
        if (path !== null) out.push({ line: at, form: 'fence-path', kind: 'path', text: line.trim(), path })
      }
      continue
    }
    if (/^(?: {4}|\t)\S/.test(line)) {
      const { command, paths } = commandPathsOf(line)
      if (command !== '') {
        out.push({ line: at, form: 'indented-command', kind: 'command', text: line.trim(), command, paths })
        continue
      }
    }
    for (const m of line.matchAll(/`([^`\n]+)`/g)) {
      const inner = m[1] ?? ''
      const braceSpans: Array<[number, number]> = []
      for (const bm of inner.matchAll(BRACE_PATH_IN_TEXT)) {
        const start = bm.index
        const end = start + bm[0].length
        if (/[<>*?$…[\]]/.test(inner.slice(end, end + 1))) continue
        const expanded = expandBracePath(bm[1] ?? '')
        if (expanded.length === 0) continue
        braceSpans.push([start, end])
        for (const path of expanded) out.push({ line: at, form: 'backtick', kind: 'path', text: inner.trim(), path })
      }
      for (const pm of inner.matchAll(PATH_IN_TEXT)) {
        const pos = pm.index
        if (braceSpans.some(([s, e]) => pos >= s && pos < e)) continue
        if (isPlaceholderAt(inner, pos + pm[0].length)) continue
        out.push({ line: at, form: 'backtick', kind: 'path', text: inner.trim(), path: cleanPath(pm[1] ?? '') })
      }
    }
    for (const m of line.matchAll(/\bhref\s*=\s*["']([^"']+)["']/g)) {
      const target = (m[1] ?? '').trim()
      if (!ROOTED.test(target) || isPlaceholderAt(target, target.length)) continue
      out.push({ line: at, form: 'html-href', kind: 'path', text: target, path: cleanPath(target) })
    }
    for (const m of line.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
      out.push({ line: at, form: 'link-label', kind: 'label', text: (m[1] ?? '').trim() })
    }
    const form = /^\s*\|/.test(line) ? 'table' : 'prose'
    const bare = line.replace(/`[^`\n]*`/g, '')
    for (const m of bare.matchAll(PROSE_PATH)) {
      if (isPlaceholderAt(bare, m.index + m[0].length)) continue
      out.push({ line: at, form, kind: 'path', text: m[0], path: cleanPath(m[0]) })
    }
  }
  return out
}
export function scanCiCommands(text: unknown): DocToken[] {
  const out: DocToken[] = []
  const lines = textOfStrict(text).split('\n')
  let blockIndent = null
  for (const [index, line] of lines.entries()) {
    const at = index + 1
    if (blockIndent !== null) {
      if (line.trim() === '') continue
      const indent = leadingIndentOf(line)
      if (indent > blockIndent) {
        const { command, paths } = commandPathsOf(line)
        out.push({ line: at, form: 'ci-run', kind: 'command', text: line.trim(), command: command || line.trim(), paths })
        continue
      }
      blockIndent = null
    }
    const m = line.match(/^\s*(?:-\s*)?run:\s*(.*)$/)
    if (!m) continue
    const value = (m[1] ?? '').trim()
    if (/^[|>][+-]?\d*$/.test(value)) { blockIndent = leadingIndentOf(line); continue }
    const { command, paths } = commandPathsOf(value)
    out.push({ line: at, form: 'ci-run', kind: 'command', text: value, command: command || value, paths })
  }
  return out
}
