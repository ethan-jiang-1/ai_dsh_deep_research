/**
 * plan-core.ts —— `plan.md` 节点表的无 i18n 纯解析与结构图核（shared 编译面，Host / Client / Checks 共用）。
 *
 * 从 `plan-index.ts` 拆离 `i18n.ts` 依赖后，运行期守卫（`guards/policy.ts`）、离线门禁（`plan-gate.ts`）
 * 与驾驶舱（`plan-index.ts`）共享同一份解析器与环/悬空依赖/层级检测核，消除双份代码。
 */
import { maskMarkdownLines } from '../shared/markdown-mask.ts'

/** 研究流程 stage（由根 W 的 kind 派生；不是独立列）。 */
export type PlanStage = 'scan' | 'dive' | 'check' | 'synthesis' | 'review' | 'gate' | 'unknown'

export const PLAN_COLUMNS = [
  'id',
  'parent',
  'lifecycle',
  'kind',
  'question',
  'ownerrole',
  'deps',
  'output',
  'acceptance',
  'budget',
  'depth',
  'taskid',
] as const
export type PlanColumn = typeof PLAN_COLUMNS[number]

/** 单元格的存在性与显式无值不折叠；位置为源行号 + 表内列序号（从 1 开始）。 */
export interface PlanCell {
  readonly state: 'missing-column' | 'missing-cell' | 'empty' | 'explicit-placeholder' | 'value'
  readonly raw?: string
  readonly value?: string
  readonly line: number
  readonly column?: number
}

export type PlanTableProblem =
  | 'empty-source'
  | 'table-missing'
  | 'empty-table'
  | 'duplicate-column'
  | 'ambiguous-table'
  | 'row-arity'
  | 'missing-id'

export interface PlanTableDiagnostic {
  readonly code: PlanTableProblem
  readonly line: number
  readonly column?: number
}

/** 解析事实不是 gate verdict；invalid 保留行事实供诊断，但不投影权威节点。 */
export interface PlanTable {
  readonly source: 'absent' | 'present'
  readonly status: 'absent' | 'invalid' | 'decoded'
  readonly rows: readonly Readonly<Record<PlanColumn, PlanCell>>[]
  readonly diagnostics: readonly PlanTableDiagnostic[]
}

/** `plan.md` 节点表的一行：W<wave>.<index> 节点（W2 是 Wave 2，W2.1 是其节点）。 */
export interface PlanNode {
  readonly id: string
  readonly cells: Readonly<Record<PlanColumn, PlanCell>>
  readonly parent?: string
  readonly lifecycle?: string
  readonly stage?: PlanStage
  readonly taskId?: string
  readonly kind?: string
  readonly question?: string
  readonly ownerRole?: string
  readonly deps: readonly string[]
  readonly output?: string
  readonly acceptance?: string
  readonly depth?: string
}

const STAGE_BY_KIND: Readonly<Record<string, PlanStage>> = {
  'broad-scan': 'scan',
  'deep-dive': 'dive',
  'cross-check': 'check',
  synthesis: 'synthesis',
  review: 'review',
  gate: 'gate',
}

/** 根 W 的 kind → stage；未知回落 unknown。子 W 继承父 stage（见 planIndex）。 */
export function stageOfKind(kind: string | undefined): PlanStage {
  return kind !== undefined ? STAGE_BY_KIND[kind] ?? 'unknown' : 'unknown'
}

/** 节点是否 active（缺省 = active）；墓碑不画图但保留 byId。 */
export function isActivePlanNode(node: PlanNode): boolean {
  const lifecycle = (node.lifecycle ?? 'active').trim().toLowerCase()
  return lifecycle === '' || lifecycle === 'active'
}

/** `plan.md` 的查询面（节点表缺席时为空索引，不是错误）。 */
export interface PlanIndex {
  readonly table: PlanTable
  readonly nodes: readonly PlanNode[]
  readonly byId: ReadonlyMap<string, PlanNode>
  readonly byTaskId: ReadonlyMap<string, PlanNode>
  readonly version?: string
  readonly topLevel: readonly PlanNode[]
  readonly childrenByParent: ReadonlyMap<string, readonly PlanNode[]>
}

/** plan 结构稳定性问题类别。 */
export type PlanIssueKind =
  | 'duplicate-id'
  | 'missing-parent'
  | 'dangling-dep'
  | 'self-dependency'
  | 'cycle'
  | 'mixed-family'
  | 'child-prefix'
  | 'too-deep'
  | 'cross-group-child-dep'
  | 'retired-dep'
  | 'tombstone-without-successor'
  | 'wave-prefix'
  | 'legacy-flat-w'
  | 'table-invalid'

export interface PlanIssue {
  readonly kind: PlanIssueKind
  readonly nodeId: string
  readonly message: string
}

export interface PlanIssueMessageFormat {
  (kind: PlanIssueKind, params: Readonly<Record<string, string>>): string
}

const DEFAULT_PLAN_ISSUE_FORMAT: PlanIssueMessageFormat = (kind, params) => {
  switch (kind) {
    case 'table-invalid': return `节点表无法解码（${params.detail ?? ''}）`
    case 'duplicate-id': return `节点 id 重复：${params.id ?? ''}`
    case 'mixed-family': return '节点表混用 W* 与 N* 两套编号家族'
    case 'cycle': return `依赖成环：${params.cycle ?? ''}`
    case 'legacy-flat-w': return '检测到旧式扁平 W 编号（无 .index）'
    case 'wave-prefix': return `${params.id ?? ''} 的 Wave 前缀与最长依赖层级 W${params.wave ?? ''} 不符`
    case 'missing-parent': return `${params.id ?? ''} 的 parent「${params.parent ?? ''}」不在节点表`
    case 'child-prefix': return `${params.id ?? ''} 未以父节点 ${params.parent ?? ''}. 为前缀`
    case 'too-deep': return `${params.id ?? ''} 层级超过 3 级`
    case 'tombstone-without-successor': return `${params.id ?? ''} 为非 active 墓碑但未注明 merged_into/superseded_by/derived_from`
    case 'self-dependency': return `${params.id ?? ''} 的 deps 指向自身`
    case 'dangling-dep': return `${params.id ?? ''} 的 deps「${params.dep ?? ''}」不存在`
    case 'retired-dep': return `${params.id ?? ''} 依赖了非 active 墓碑节点 ${params.dep ?? ''}`
    case 'cross-group-child-dep': return `${params.id ?? ''} 跨组依赖了 ${params.dep ?? ''}`
  }
}

function emptyPlanIndex(table: PlanTable, version?: string): PlanIndex {
  return {
    table,
    nodes: [],
    byId: new Map(),
    byTaskId: new Map(),
    ...(version !== undefined ? { version } : {}),
    topLevel: [],
    childrenByParent: new Map(),
  }
}

function splitRow(line: string): readonly string[] {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return []
  let body = trimmed.slice(1)
  if (/(?:^|[^\\])(?:\\\\)*\|$/.test(trimmed)) body = body.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < body.length; i += 1) {
    const ch = body.charAt(i)
    if (ch === '\\' && body[i + 1] === '|') {
      cur += '|'
      i += 1
      continue
    }
    if (ch === '|') {
      cells.push(cur.trim())
      cur = ''
      continue
    }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}

function normalizeHeader(cell: string): string {
  return cell.replace(/`/g, '').replace(/\*\*/g, '').trim().toLowerCase().replace(/[\s_-]+/g, '')
}

function isCandidatePlanHeader(cells: readonly string[]): boolean {
  const normalized = cells.map(normalizeHeader)
  if (!normalized.includes('id')) return false
  return normalized.filter(name => (PLAN_COLUMNS as readonly string[]).includes(name)).length >= 2
}

function isSeparator(cells: readonly string[]): boolean {
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell.trim()))
}

function buildRowCells(
  headerCells: readonly string[],
  cells: readonly string[],
  columns: ReadonlyMap<string, number>,
  lineNumber: number,
): Readonly<Record<PlanColumn, PlanCell>> {
  const cellOf = (name: PlanColumn): PlanCell => {
    const column = columns.get(name)
    const raw = column === undefined ? undefined : cells[column]
    const normalized = raw?.replace(/`/g, '').replace(/\*\*/g, '').trim()
    const state: PlanCell['state'] = column === undefined ? 'missing-column'
      : raw === undefined ? 'missing-cell'
        : normalized === '' ? 'empty'
          : normalized === '-' || normalized === '—' || normalized === '–' ? 'explicit-placeholder' : 'value'
    return {
      state,
      ...(raw !== undefined ? { raw } : {}),
      ...(normalized !== undefined ? { value: normalized } : {}),
      line: lineNumber,
      ...(column !== undefined ? { column: column + 1 } : {}),
    }
  }
  void headerCells
  return {
    id: cellOf('id'),
    parent: cellOf('parent'),
    lifecycle: cellOf('lifecycle'),
    kind: cellOf('kind'),
    question: cellOf('question'),
    ownerrole: cellOf('ownerrole'),
    deps: cellOf('deps'),
    output: cellOf('output'),
    acceptance: cellOf('acceptance'),
    budget: cellOf('budget'),
    depth: cellOf('depth'),
    taskid: cellOf('taskid'),
  }
}

function tableOf(text: string | null | undefined): PlanTable {
  if (text === null || text === undefined) return { source: 'absent', status: 'absent', rows: [], diagnostics: [] }
  const diagnostics: PlanTableDiagnostic[] = []
  const rows: Readonly<Record<PlanColumn, PlanCell>>[] = []
  if (text.trim() === '') return { source: 'present', status: 'invalid', rows, diagnostics: [{ code: 'empty-source', line: 1 }] }
  const lines = maskMarkdownLines(text.replace(/^\uFEFF/, ''))
  let start = -1
  for (let at = 0; at < lines.length; at += 1) {
    if (isCandidatePlanHeader(splitRow(lines[at] ?? ''))) {
      start = at
      break
    }
  }
  if (start === -1) return { source: 'present', status: 'invalid', rows, diagnostics: [{ code: 'table-missing', line: 1 }] }
  let end = start + 1
  for (; end < lines.length; end += 1) if (splitRow(lines[end] ?? '').length === 0) break
  const stray = (lines[end] ?? '').trim()
  if (stray !== '' && stray.includes('|') && !stray.startsWith('|')) {
    diagnostics.push({ code: 'row-arity', line: end + 1 })
  }
  for (let at = end + 1; at < lines.length; at += 1) {
    if (isCandidatePlanHeader(splitRow(lines[at] ?? ''))) {
      return {
        source: 'present',
        status: 'invalid',
        rows,
        diagnostics: [
          { code: 'ambiguous-table', line: start + 1 },
          { code: 'ambiguous-table', line: at + 1 },
        ],
      }
    }
  }
  const header = { at: start, cells: splitRow(lines[start] ?? '') }
  const columns = new Map<string, number>()
  header.cells.forEach((cell, at) => {
    const name = normalizeHeader(cell)
    if (!(PLAN_COLUMNS as readonly string[]).includes(name)) return
    if (columns.has(name)) diagnostics.push({ code: 'duplicate-column', line: header.at + 1, column: at + 1 })
    else columns.set(name, at)
  })
  for (let at = header.at + 1; at < end; at += 1) {
    const line = lines[at] ?? ''
    const cells = splitRow(line)
    if (isSeparator(cells)) continue
    if (cells.length !== header.cells.length) diagnostics.push({ code: 'row-arity', line: at + 1 })
    const facts = buildRowCells(header.cells, cells, columns, at + 1)
    rows.push(facts)
    if (facts.id.state !== 'value') diagnostics.push({ code: 'missing-id', line: at + 1, column: (columns.get('id') ?? 0) + 1 })
    const recognized = cells.map(normalizeHeader).filter(name => (PLAN_COLUMNS as readonly string[]).includes(name))
    if (facts.id.value === 'id' && recognized.length >= 2) diagnostics.push({ code: 'ambiguous-table', line: at + 1 })
  }
  if (rows.length === 0) diagnostics.push({ code: 'empty-table', line: header.at + 1 })
  return { source: 'present', status: diagnostics.length === 0 ? 'decoded' : 'invalid', rows, diagnostics }
}

/** 提取 `plan.md` 头部块（首 `##` 之前，剥 HTML 注释）以读取版本声明。 */
export function extractPlanHeaderBlock(text: string): {
  readonly hasHeading: boolean
  readonly headerBlock: string
  readonly withoutComments: string
} {
  const withoutComments = maskMarkdownLines(text).join('\n')
  const hasHeading = /^##\s/m.test(withoutComments)
  const headerBlock = hasHeading
    ? (withoutComments.split(/^##\s/m)[0] ?? '')
    : withoutComments.split('\n').filter(line => !/^\s*>/.test(line)).join('\n')
  return { hasHeading, headerBlock, withoutComments }
}

/** 解析 `plan.md` 节点表与版本头。 */
export function planIndex(text: string | null | undefined): PlanIndex {
  const table = tableOf(text)
  if (typeof text !== 'string' || text.trim() === '') return emptyPlanIndex(table)
  const { hasHeading, headerBlock } = extractPlanHeaderBlock(text)
  const headerMatches = [...headerBlock.matchAll(/(?:图版本|plan_version)\s*[：:]\s*([A-Za-z0-9._-]+)/g)]
  const version = headerMatches.length === 0
    ? undefined
    : (hasHeading ? headerMatches.at(-1)?.[1] : headerMatches[0]?.[1])
  if (table.status !== 'decoded') return emptyPlanIndex(table, version)
  const nodes: PlanNode[] = []
  for (const cells of table.rows) {
    const read = (name: PlanColumn): string | undefined => (cells[name].state === 'value' ? cells[name].value : undefined)
    const id = read('id')
    if (id === undefined) continue
    const deps = (read('deps') ?? '').split(/[,，;；]/).map(dep => dep.trim()).filter(dep => dep !== '')
    const parent = read('parent')
    const lifecycle = read('lifecycle')
    const taskId = read('taskid')
    const kind = read('kind')
    const question = read('question')
    const ownerRole = read('ownerrole')
    const output = read('output')
    const acceptance = read('acceptance')
    const depth = read('depth')
    nodes.push({
      id,
      cells,
      deps,
      ...(parent !== undefined ? { parent } : {}),
      ...(lifecycle !== undefined ? { lifecycle } : {}),
      ...(taskId !== undefined ? { taskId } : {}),
      ...(kind !== undefined ? { kind } : {}),
      ...(question !== undefined ? { question } : {}),
      ...(ownerRole !== undefined ? { ownerRole } : {}),
      ...(output !== undefined ? { output } : {}),
      ...(acceptance !== undefined ? { acceptance } : {}),
      ...(depth !== undefined ? { depth } : {}),
    })
  }
  if (nodes.length === 0) return emptyPlanIndex(table, version)
  const rawById = new Map<string, PlanNode>()
  for (const node of nodes) if (!rawById.has(node.id)) rawById.set(node.id, node)
  const rootOf = (node: PlanNode): PlanNode => {
    let current = node
    const seen = new Set<string>()
    while (current.parent !== undefined && !seen.has(current.parent)) {
      const nextParent = rawById.get(current.parent)
      if (nextParent === undefined) break
      seen.add(current.parent)
      current = nextParent
    }
    return current
  }
  const staged: PlanNode[] = nodes.map(node => ({ ...node, stage: stageOfKind(rootOf(node).kind) }))
  const byId = new Map<string, PlanNode>()
  const byTaskId = new Map<string, PlanNode>()
  for (const node of staged) {
    if (!byId.has(node.id)) byId.set(node.id, node)
    if (node.taskId !== undefined && isActivePlanNode(node) && !byTaskId.has(node.taskId)) {
      byTaskId.set(node.taskId, node)
    }
  }
  const topLevel = staged.filter(node => node.parent === undefined && isActivePlanNode(node))
  const childrenByParent = new Map<string, PlanNode[]>()
  for (const node of staged) {
    if (node.parent === undefined || !isActivePlanNode(node)) continue
    const bucket = childrenByParent.get(node.parent)
    if (bucket === undefined) childrenByParent.set(node.parent, [node])
    else bucket.push(node)
  }
  return {
    table,
    nodes: staged,
    byId,
    byTaskId,
    ...(version !== undefined ? { version } : {}),
    topLevel,
    childrenByParent,
  }
}

/**
 * 无 i18n 依赖的 plan 结构稳定性检测（供 host/checks 与 client `planIssuesOf` 共享）。
 */
export function planIssuesWithFormatter(
  index: PlanIndex | null | undefined,
  format: PlanIssueMessageFormat = DEFAULT_PLAN_ISSUE_FORMAT,
): readonly PlanIssue[] {
  if (index === null || index === undefined) return []
  const issues: PlanIssue[] = []
  if (index.table.status === 'invalid') {
    const detail = index.table.diagnostics.map(item => `${item.code}@${item.line}`).join(', ')
    issues.push({ kind: 'table-invalid', nodeId: '*', message: format('table-invalid', { detail }) })
  }
  const seen = new Set<string>()
  const duplicated = new Set<string>()
  for (const node of index.nodes) {
    if (seen.has(node.id)) duplicated.add(node.id)
    else seen.add(node.id)
  }
  for (const id of duplicated) {
    issues.push({ kind: 'duplicate-id', nodeId: id, message: format('duplicate-id', { id }) })
  }
  const hasW = index.nodes.some(node => /^W(?:[0-9]|$)/.test(node.id))
  const hasN = index.nodes.some(node => /^N(?:[0-9]|$)/.test(node.id))
  if (hasW && hasN) {
    issues.push({ kind: 'mixed-family', nodeId: '*', message: format('mixed-family', {}) })
  }
  const rootOf = (node: PlanNode): PlanNode => {
    let current = node
    const visited = new Set<string>()
    while (current.parent !== undefined && !visited.has(current.parent)) {
      const nextParent = index.byId.get(current.parent)
      if (nextParent === undefined) break
      visited.add(current.parent)
      current = nextParent
    }
    return current
  }
  const activeById = new Map(index.nodes.filter(isActivePlanNode).map(node => [node.id, node]))
  const cycle = (() => {
    const state = new Map<string, 1 | 2>()
    const stack: string[] = []
    const visit = (id: string): readonly string[] | null => {
      const mark = state.get(id)
      if (mark === 1) return [...stack.slice(stack.indexOf(id)), id]
      if (mark === 2) return null
      const node = activeById.get(id)
      if (node === undefined) return null
      state.set(id, 1)
      stack.push(id)
      for (const dep of node.deps) {
        if (dep === id) continue
        const found = visit(dep)
        if (found !== null) return found
      }
      stack.pop()
      state.set(id, 2)
      return null
    }
    for (const node of activeById.values()) {
      const found = visit(node.id)
      if (found !== null) return found
    }
    return null
  })()
  const cycleHead = cycle?.[0]
  if (cycle !== null && cycleHead !== undefined) {
    issues.push({ kind: 'cycle', nodeId: cycleHead, message: format('cycle', { cycle: cycle.join(' → ') }) })
  }
  const firstFlatW = index.topLevel.find(node => /^W\d+$/.test(node.id))
  if (firstFlatW !== undefined) {
    issues.push({ kind: 'legacy-flat-w', nodeId: firstFlatW.id, message: format('legacy-flat-w', {}) })
  }
  const waveLevel = new Map<string, number>()
  const waveOf = (node: PlanNode, visiting = new Set<string>()): number => {
    const known = waveLevel.get(node.id)
    if (known !== undefined) return known
    if (visiting.has(node.id)) return 1
    visiting.add(node.id)
    let max = 0
    for (const dep of node.deps) {
      if (dep === node.id) continue
      const depNode = index.byId.get(dep)
      if (depNode !== undefined && depNode.parent === undefined && isActivePlanNode(depNode)) {
        max = Math.max(max, waveOf(depNode, visiting))
      }
    }
    const level = max + 1
    waveLevel.set(node.id, level)
    return level
  }
  if (cycle === null) {
    for (const node of index.topLevel) {
      if (!/^W\d+\./.test(node.id)) continue
      const prefix = Number(/^W(\d+)\./.exec(node.id)?.[1])
      const expected = waveOf(node)
      if (Number.isFinite(prefix) && prefix !== expected) {
        issues.push({
          kind: 'wave-prefix',
          nodeId: node.id,
          message: format('wave-prefix', { id: node.id, wave: String(expected) }),
        })
      }
    }
  }
  for (const node of index.nodes) {
    if (node.parent !== undefined && !index.byId.has(node.parent)) {
      issues.push({ kind: 'missing-parent', nodeId: node.id, message: format('missing-parent', { id: node.id, parent: node.parent }) })
    }
    if (node.parent !== undefined && !node.id.startsWith(`${node.parent}.`)) {
      issues.push({ kind: 'child-prefix', nodeId: node.id, message: format('child-prefix', { id: node.id, parent: node.parent }) })
    }
    if (node.id.split('.').length > 3) {
      issues.push({ kind: 'too-deep', nodeId: node.id, message: format('too-deep', { id: node.id }) })
    }
    if (!isActivePlanNode(node) && !/(?:merged_into|superseded_by|derived_from)/i.test(node.lifecycle ?? '')) {
      issues.push({ kind: 'tombstone-without-successor', nodeId: node.id, message: format('tombstone-without-successor', { id: node.id }) })
    }
    for (const dep of node.deps) {
      if (dep === node.id) {
        issues.push({ kind: 'self-dependency', nodeId: node.id, message: format('self-dependency', { id: node.id }) })
        continue
      }
      const depNode = index.byId.get(dep)
      if (depNode === undefined) {
        issues.push({ kind: 'dangling-dep', nodeId: node.id, message: format('dangling-dep', { id: node.id, dep }) })
        continue
      }
      if (isActivePlanNode(node) && !isActivePlanNode(depNode)) {
        issues.push({ kind: 'retired-dep', nodeId: node.id, message: format('retired-dep', { id: node.id, dep }) })
      }
      if (node.parent !== undefined && rootOf(node).id !== rootOf(depNode).id) {
        issues.push({ kind: 'cross-group-child-dep', nodeId: node.id, message: format('cross-group-child-dep', { id: node.id, dep }) })
      }
    }
  }
  return issues
}

/** 任务 → plan 节点：`task_id` 精确命中优先，其次按 plan id 精确命中。 */
export function planNodeOf(index: PlanIndex | null | undefined, taskId: string): PlanNode | undefined {
  if (index === null || index === undefined || typeof taskId !== 'string' || taskId === '') return undefined
  return index.byTaskId.get(taskId) ?? index.byId.get(taskId)
}
