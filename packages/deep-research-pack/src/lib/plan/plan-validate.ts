/**
 * plan-validate.ts — `plan.md` 纯无 IO 结构/字段校验核（shared 编译面，零 `node:*`）。
 *
 * 单源校验逻辑同时服务运行期写后纠偏（`[guard:plan-format]`）与离线门 P 验收。
 */
import { maskMarkdownLines } from '../shared/markdown-mask.ts'
import { linesOf } from '../shared/text-fold.ts'
import { isActivePlanNode, planIndex, planIssuesWithFormatter, type PlanIndex } from './plan-core.ts'

export const PLAN_KINDS = Object.freeze(['broad-scan', 'deep-dive', 'cross-check', 'synthesis', 'review', 'gate', 'fetch'])
export const PLAN_HARD_ISSUES = new Set([
  'duplicate-id',
  'missing-parent',
  'dangling-dep',
  'self-dependency',
  'cycle',
  'mixed-family',
  'retired-dep',
  'tombstone-without-successor',
])
export const PLAN_LIFECYCLE_RE = /^(?:active|retired|merged_into\s*[:：]\s*\S+|superseded_by\s*[:：]\s*\S+|derived_from\s*[:：]\s*\S+)$/i
export const PLAN_DEPTHS = ['L0', 'L1', 'L2', 'L3'] as const

function sectionOf(text: string, heading: string): string | null {
  const lines = maskMarkdownLines(text)
  const at = lines.findIndex(line => new RegExp(`^##\\s*${heading}`).test(line))
  if (at === -1) return null
  const out: string[] = []
  for (let i = at + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    if (/^##\s/.test(line)) break
    out.push(line)
  }
  return out.join('\n')
}

export interface PlanDocumentValidation {
  readonly index: PlanIndex
  readonly issues: string[]
  readonly soft: string[]
  readonly versionNumber: number | null
}

/**
 * 校验单份 `plan.md` 文本的全部无 IO 硬约束（6 核心列：id/kind/question/owner_role/deps/task_id、环/悬空 dep/图版本/Wave 执行）。
 * `parent`/`lifecycle`/`output`/`acceptance`/`depth` 与旧 `## 剩余工作` 若在场则照常校验，缺席不再报红；
 * 已退役零消费 `budget` 列必填约束与强制 `## 剩余工作` 要求。
 */
export function validatePlanDocument(
  text: string,
  options: { readonly roles?: ReadonlySet<string> } = {},
): PlanDocumentValidation {
  const index = planIndex(text)
  const issues: string[] = []
  const soft: string[] = []
  for (const issue of planIssuesWithFormatter(index)) {
    if (PLAN_HARD_ISSUES.has(issue.kind)) issues.push(`${issue.kind} ${issue.nodeId}：${issue.message}`)
    else soft.push(issue.kind)
  }
  if (index.nodes.length === 0) issues.push('plan.md 节点表为空/畸形——执行图正本不能 0 节点（BUG-280）')
  const taskIds = new Set<string>()
  for (const node of index.nodes) {
    if (node.taskId !== undefined && node.taskId !== '' && node.taskId !== 'plan-only') {
      if (taskIds.has(node.taskId)) issues.push(`task_id 重复：${node.taskId}（BUG-283）`)
      taskIds.add(node.taskId)
    }
  }
  const roles = options.roles
  for (const node of index.nodes) {
    if (node.kind !== undefined && !PLAN_KINDS.includes(node.kind)) {
      issues.push(`${node.id} 的 kind「${node.kind}」不在闭集（${PLAN_KINDS.join('/')}）`)
    }
    if (roles !== undefined && node.ownerRole !== undefined && !roles.has(node.ownerRole)) {
      issues.push(`${node.id} 的 owner_role「${node.ownerRole}」不在角色集（${[...roles].join('/')}）`)
    }
    if (node.lifecycle !== undefined && !PLAN_LIFECYCLE_RE.test(node.lifecycle.trim())) {
      issues.push(`${node.id} 的 lifecycle「${node.lifecycle}」非法`)
    }
  }
  for (const node of index.nodes.filter(isActivePlanNode)) {
    if (node.question === undefined || node.question.trim() === '' || /^<.*>$/.test(node.question.trim())) {
      issues.push(`${node.id} 缺 question（active 节点必填）`)
    }
    // 可选列：若表头声明了对应列则校验其值非空/合规；列缺席（6 列极简表）不再报红。
    for (const [field, cellKey, value] of [
      ['output', 'output', node.output],
      ['acceptance', 'acceptance', node.acceptance],
    ] as const) {
      if (node.cells[cellKey].state !== 'missing-column') {
        if (value === undefined || value.trim() === '' || /^<.*>$/.test(value.trim())) {
          issues.push(`${node.id} 缺 ${field}（已声明 ${field} 列时 active 节点必填）`)
        }
      }
    }
    if (node.cells.depth.state !== 'missing-column') {
      const depth = (node.depth ?? '').trim().toUpperCase()
      if (!(PLAN_DEPTHS as readonly string[]).includes(depth)) issues.push(`${node.id} 的 depth「${node.depth ?? ''}」非法（L0–L3）`)
    }
    if (node.ownerRole === undefined) issues.push(`${node.id} 缺 owner_role（active 节点必填，BUG-300）`)
    if (node.kind === undefined) issues.push(`${node.id} 缺 kind（active 节点必填，BUG-301）`)
    const task = node.cells.taskid.value
    if (task === undefined || task === '') issues.push(`${node.id} 缺 task_id（无映射写 —；BUG-302）`)
  }
  // deps 列必在场（防止依赖图被静默扁平化）；parent 为可选列，缺席合法。
  if (index.nodes.some(node => node.cells.deps.state === 'missing-column')) {
    issues.push('plan.md 节点表缺 deps 列（缺列不得等价于「全空」——依赖图会被静默扁平化）')
  }
  let versionNumber: number | null = null
  if (index.version === undefined) {
    issues.push('plan.md 缺图版本（图版本：vN）——重写无法追溯（BUG-281）')
  } else {
    const raw = index.version.trim()
    const n = raw.toLowerCase().startsWith('v') ? Number(raw.slice(1)) : Number.NaN
    if (!Number.isSafeInteger(n) || n < 1) issues.push(`plan.md 图版本「${index.version}」非法（应为 vN）`)
    else versionNumber = n
  }
  const waveText = sectionOf(text, 'Wave 执行')
  const waves = waveText === null ? [] : [...waveText.matchAll(/^-\s*W(\d+)\s*[:：]/gm)].map(m => m[1])
  // `## 剩余工作` 已退役为非强制节；旧计划若保留该节则仍校验两列表与状态闭集以兼容历史包。
  const remaining = sectionOf(text, '剩余工作')
  if (remaining !== null) {
    const lines = linesOf(remaining).map(line => line.trim()).filter(line => line !== '')
    const cellsOf = (line: string): string[] => line.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim())
    const headerLine = lines.find(line => line.startsWith('|')) ?? ''
    const headerCells = headerLine === '' ? [] : cellsOf(headerLine).map(cell => cell.toLowerCase())
    if (headerCells.length !== 2 || !['node', 'task_id'].includes(headerCells[0] ?? '') || headerCells[1] !== 'state') {
      issues.push('「## 剩余工作」必须是两列表格：| node | state |（历史 task_id 列名兼容；行值 = 节点 id；owner/next 从节点表/deps 派生，不再手写）')
    } else {
      const rows = lines.slice(lines.indexOf(headerLine) + 1)
        .filter(line => line.startsWith('|'))
        .map(cellsOf)
        .filter(cells => !cells.every(cell => /^:?-{3,}:?$/.test(cell)))
      if (rows.length === 0 && index.nodes.some(isActivePlanNode)) {
        issues.push('「## 剩余工作」表为空但图里仍有 active 节点（BUG-303）')
      }
      for (const cells of rows) {
        if (cells.length !== 2) {
          issues.push(`「## 剩余工作」数据行必须恰含两列（实际 ${cells.length} 列：${cells.join(' | ')}）`)
          continue
        }
        const [taskId, state] = cells
        if (taskId === '—' || taskId === '-') {
          if (state !== '完成') issues.push(`「## 剩余工作」的空表行必须是 | — | 完成 |（实际 ${state}）`)
          else if (index.nodes.some(isActivePlanNode)) issues.push('「## 剩余工作」写 | — | 完成 | 但图里仍有 active 节点（BUG-303）')
          continue
        }
        if (!index.nodes.some(node => node.id === taskId)) issues.push(`「## 剩余工作」条目 ${taskId} 不在节点表`)
        if (!['待派发', '进行中', '完成', '阻塞'].includes(state ?? '')) {
          issues.push(`「## 剩余工作」${taskId} 的 state「${state}」非法（待派发/进行中/完成/阻塞）`)
        }
      }
    }
  }
  if (waveText !== null) {
    const header = linesOf(waveText).find(line => /^\s*\|/.test(line)) ?? ''
    if (/\b(engine|channel)\b/i.test(header)) issues.push('「## Wave 执行」表头不得有 engine/channel 列（plan-index 不解析）')
    if (waves.length === 0) issues.push('「## Wave 执行」在场但没有 W 层条目')
    for (const wave of waves) {
      if (!index.nodes.some(node => node.id.startsWith(`W${wave}.`))) {
        issues.push(`「## Wave 执行」声明 W${wave} 但节点表没有 W${wave}.x 节点（BUG-304）`)
      }
    }
    for (const node of index.nodes.filter(isActivePlanNode)) {
      const wave = /^W(\d+)\./.exec(node.id)?.[1]
      if (wave !== undefined && waves.includes(wave) && node.taskId !== 'plan-only') {
        issues.push(`${node.id} 在 Wave 执行层但 task_id 不是 plan-only`)
      }
      if ((wave === undefined || !waves.includes(wave)) && node.taskId === 'plan-only') {
        issues.push(`${node.id} 不在 Wave 执行层却写 plan-only（BUG-306）`)
      }
    }
  } else {
    for (const node of index.nodes.filter(isActivePlanNode)) {
      if (node.taskId === 'plan-only') issues.push(`${node.id} 无 Wave 执行层却写 plan-only（BUG-306）`)
    }
  }
  return { index, issues, soft, versionNumber }
}
