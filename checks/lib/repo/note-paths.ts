// note-paths.ts — Agent Note **现在时段**的路径合同判据（doc-paths 的 notes 子块，2026-11-30）。
//
// 为什么单列：`a-docs.mjs` 已到 550 行上限，而本判据是一个独立面——它有自己的节过滤器、
// 自己的两条放行、要查搬家簿。住在 lib 里门禁只留「trackedFiles + 调用 + 防空语料」，
// 与 `note-tree.ts` / `backlog-liveness.ts` 同形（纯函数，违规以字符串数组返回，由门禁判红）。
// 规则正本 = notes/implemented/process/2026-11-30-notes-present-tense-path-contract.md；
// 边界形态的测试 = tests/checks/shared/doc-surface-shapes.test.ts（presentTenseLines）。
//
// 判据：notes/implemented 的 Problem / Decision / bespoke 决策节 / Consequences / 残余风险是
// **现在时主张**，每条内联路径必须在「盘面 ∪ 搬家簿终点」解析。两条原理性放行，各有 owner：
//   ① 历史证据节不读（presentTenseLines）——owner = rule/surface Note「Evidence 允许保留当时路径」；
//   ② 负知识句的宾语不判——宾语就是「不在」这件事本身，改准即篡改。
// 「文件主张」的判法只有一条：带扩展名。裸目录 / `…` / 运行区前缀 / 无扩展名且父目录在的 token
// 都不是文件主张。冻结层 notes/archived/ 不在调用方传入的文件集里。
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isRetiredRoot, presentTenseLines, retiredRootHint, scanDocument } from './doc-surface.ts'
import { indexRedirects, resolveRedirect } from './redirect-ledger.ts'

const EXTS = ['.md', '.mjs', '.sh', '.cjs', '.ts']
const FORM_LABEL = {
  backtick: '反引号路径', prose: '散文路径', table: '表格路径', 'fence-path': '围栏路径', 'html-href': 'HTML href 路径',
}
const FORM_LABELS: Readonly<Record<string, string>> = FORM_LABEL
const formLabelOf = (form: unknown): string => (typeof form === 'string' ? FORM_LABELS[form] ?? '路径' : '路径')
const BUILD_OUTPUT = /^packages\/[^/]+\/lib(\/|$)/
const RUNTIME_PREFIX = /^(?:research-workspace|runtime|workspace|final|tests\/\.tmp)\//
// 放行 ② 的词表：每一项都对应真实语料里现形的负知识句形态（不是预设）；加词须先有真实句子。
const NEGATION = /废除|删除|删去|不再|已不存在|已删|退役|旧形态|旧后缀|原 |老的|老 clone|反例|故意|示意|保留两处|→ 红|= 红|registry 红|\bcompany\b/
const hasExt = (p: string) => /\.[A-Za-z0-9]+$/.test(p)

/**
 * 文档内路径的盘面解析（live 文档与 Note 现在时段共用同一个解析器）：仓根 → vendor/dsh 前缀 → 补常见
 * 扩展名 → 文档所在目录相对解析。`exempt` 是调用方的显式豁免集（live 文档的 company 仓路径等）。
 */
export function pathExistsForDoc(root: string, p: string, rel: string, exempt: ReadonlySet<string> = new Set()) {
  if (BUILD_OUTPUT.test(p) || exempt.has(p)) return true
  const candidates = [p, 'vendor/dsh/' + p, ...EXTS.map(e => p + e)]
  const fromDoc = join(dirname(rel), p)
  candidates.push(fromDoc, ...EXTS.map(e => fromDoc + e))
  return candidates.some(c => existsSync(join(root, c)))
}

/** JSON.parse 返回 any：收口到 unknown 后只认 `redirects` 数组（条目形状由 indexRedirects 逐条 fail-loud）。 */
const isRedirectEntry = (entry: unknown): entry is { from?: unknown; to?: unknown } =>
  entry !== null && typeof entry === 'object'

const redirectEntriesOf = (parsed: unknown): Array<{ from?: unknown; to?: unknown }> => {
  if (parsed === null || typeof parsed !== 'object' || !('redirects' in parsed)) return []
  const redirects = parsed.redirects
  return Array.isArray(redirects) ? redirects.filter(isRedirectEntry) : []
}

/** 读搬家簿（损坏账本由 redirect-ledger 门禁单独判红；此处退回空表 = fail-closed）。 */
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

/** notePathProblems 的输入：仓根 + Note 文件集 + 搬家簿。 */
export interface NotePathInput {
  /** 仓根绝对路径 */
  root: string
  /** notes/implemented 下的 Note（不含 AGENTS.md） */
  files: ReadonlyArray<{ rel: string, text: string }>
  /** 搬家簿（loadRedirectMap） */
  redirectMap: ReadonlyMap<string, string>
}

/** notePathProblems 的产出：违规项 + 统计（门禁判红用）。 */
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
