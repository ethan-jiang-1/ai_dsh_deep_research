// note-paths.ts — Agent Note **现在时段**的路径合同判据（doc-paths 的 notes 子块，2026-11-30）。
//
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isRetiredRoot, presentTenseLines, retiredRootHint, scanDocument } from './doc-surface.ts'
import { indexRedirects, redirectEntriesOf, resolveRedirect } from './redirect-ledger.ts'
const EXTS = ['.md', '.mjs', '.sh', '.cjs', '.ts']
const FORM_LABEL = {
  backtick: '反引号路径', prose: '散文路径', table: '表格路径', 'fence-path': '围栏路径', 'html-href': 'HTML href 路径',
}
const FORM_LABELS: Readonly<Record<string, string>> = FORM_LABEL
const formLabelOf = (form: unknown): string => (typeof form === 'string' ? FORM_LABELS[form] ?? '路径' : '路径')
const BUILD_OUTPUT = /^packages\/[^/]+\/lib(\/|$)/
const RUNTIME_PREFIX = /^(?:research-workspace|runtime|workspace|final|tests\/\.tmp)\//
const NEGATION = /废除|删除|删去|不再|已不存在|已删|退役|旧形态|旧后缀|原 |老的|老 clone|反例|故意|示意|保留两处|→ 红|= 红|registry 红|\bcompany\b/
const hasExt = (p: string) => /\.[A-Za-z0-9]+$/.test(p)
export function pathExistsForDoc(root: string, p: string, rel: string, exempt: ReadonlySet<string> = new Set()) {
  if (BUILD_OUTPUT.test(p) || exempt.has(p)) return true
  const candidates = [p, 'vendor/dsh/' + p, ...EXTS.map(e => p + e)]
  const fromDoc = join(dirname(rel), p)
  candidates.push(fromDoc, ...EXTS.map(e => fromDoc + e))
  return candidates.some(c => existsSync(join(root, c)))
}
export function loadRedirectMap(root: string): Map<string, string> {
  const ledgerPath = join(root, 'checks', 'test-path-redirects.json')
  if (!existsSync(ledgerPath)) return new Map<string, string>()
  try {
    const parsed: unknown = JSON.parse(readFileSync(ledgerPath, 'utf8'))
    return indexRedirects(redirectEntriesOf(parsed)).map
  } catch {
    return new Map<string, string>()
  }
}
export interface NotePathInput {
  root: string
  files: ReadonlyArray<{ rel: string, text: string }>
  redirectMap: ReadonlyMap<string, string>
}
export interface NotePathReport {
  problems: string[]
  stats: { noteCount: number, presentChecked: number, ledgerHits: number }
}
export function notePathProblems({ root, files, redirectMap }: NotePathInput): NotePathReport {
  const problems: string[] = []
  const stats = { noteCount: 0, presentChecked: 0, ledgerHits: 0 }
  const viaLedger = (p: string) => {
    const r = resolveRedirect(redirectMap, p)
    return r.depth > 0 && !r.cycle && !r.tooDeep && existsSync(join(root, r.final)) ? r.final : null
  };
  const existsForNote = (p: string, rel: string) => pathExistsForDoc(root, p, rel)
  for (const { rel, text } of files) {
    stats.noteCount++
    const lines = text.split('\n')
    const keep = presentTenseLines(text)
    for (const token of scanDocument(text)) {
      if (token.kind !== 'path' || !keep.has(token.line)) continue
      const p = token.path
      if (p === undefined) continue // 枚举器契约：path token 必带 path；防御性放行不改变判据面
      stats.presentChecked++
      const line = lines[token.line - 1] ?? ''
      if (p.endsWith('/') || p.includes('...') || p.includes('…')) continue // 裸目录 / 省略路径：不是文件主张
      if (RUNTIME_PREFIX.test(p)) continue // 运行区与工作区不进 tracked
      if (NEGATION.test(line)) continue // 放行 ②：负知识句
      if (!hasExt(p) && existsSync(join(root, dirname(p)))) continue // 无扩展名且父目录在：符号/边界讨论
      if (isRetiredRoot(p) && !hasExt(p)) continue // 退役根下的目录级讨论（花括号枚举展开）
      if (existsForNote(p, rel)) continue
      if (viaLedger(p)) { stats.ledgerHits++; continue }
      if (isRetiredRoot(p)) {
        problems.push(`${rel}:${token.line} 退役根名 \`${p}\`——现行根 = ${retiredRootHint(p)}（notes 现在时段是路径合同；历史节不读；搬家簿未登记）`)
        continue;
      }
      problems.push(`${rel}:${token.line} ${formLabelOf(token.form)} ${p} 不存在（notes 现在时段：仓根/文档目录/vendor/搬家簿均未命中）——决定段的内联路径也是合同；修正路径、改用 Markdown 链接，或搬家时同 diff 登记簿`)
    }
  }
  return { problems, stats }
}
