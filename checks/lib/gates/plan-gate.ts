// plan-gate.ts — plan 执行图的硬结构/字段门（BUG-267 / 268 / 280–285 / 300–306；keyless）。
//
// 无 IO 校验核已统一下沉至 `packages/deep-research-pack/src/lib/plan/plan-validate.ts`（M1.2d），
// 本模块直接复用单源核，仅叠加磁盘 `plan/v(n-1).md` 历史快照一致性比对与断代判定。
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planIndex, type PlanIndex } from '../../../packages/deep-research-pack/src/lib/plan/plan-core.ts'
import { PLAN_KINDS, validatePlanDocument } from '../../../packages/deep-research-pack/src/lib/plan/plan-validate.ts'
import { presetRoles } from '../shared/roles.ts'
import { PLAN_CONTRACT_DATE, PRE_CONTRACT_NOTE, isPreContract } from '../shared/node-gate-contracts.ts'

export { PLAN_KINDS }

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** 门 P 的判定结果（与同族门同形：status + 人读 detail）。 */
export interface PlanGateResult {
  status: 'N/A' | 'RED' | 'PRE-CONTRACT' | 'PASS'
  detail: string
}

/** 门 P（plan 结构/字段）。plan.md 缺席 = N/A（在场级归 schema-scan）。 */
export function planGate(bundleDir: string, planDate?: string | null): PlanGateResult {
  const p = join(bundleDir, 'plan.md')
  if (!existsSync(p)) return { status: 'N/A', detail: 'plan.md 不在场——门 P 无对象（在场级归 schema-scan）' }
  const text = readFileSync(p, 'utf8')
  const { index, issues, soft, versionNumber } = validatePlanDocument(text, {
    roles: new Set(presetRoles(ROOT)),
  })
  // 图版本快照内容（BUG-285 / 305 / 328）：需读盘比对 plan/v(n-1).md
  if (versionNumber !== null && versionNumber > 1) {
    const prev = join(bundleDir, 'plan', `v${versionNumber - 1}.md`)
    if (!existsSync(prev)) {
      issues.push(`plan.md 图版本 ${index.version ?? `v${versionNumber}`} 但缺前版快照 plan/v${versionNumber - 1}.md`)
    } else {
      const snapText = readFileSync(prev, 'utf8')
      const snap = planIndex(snapText)
      if (snap.nodes.length === 0) issues.push(`plan/v${versionNumber - 1}.md 快照为空/无节点表（BUG-285）`)
      if (snap.version !== undefined && snap.version !== `v${versionNumber - 1}`) {
        issues.push(`plan/v${versionNumber - 1}.md 快照图版本为 ${snap.version}，与链不符`)
      }
      if (snapText === text) {
        issues.push(`plan/v${versionNumber - 1}.md 与当前 plan.md 完全相同——快照必须是旧版（BUG-305）`)
      } else {
        const factsOf = (idx: PlanIndex): string => JSON.stringify(idx.nodes
          .map(node => [
            node.id, node.acceptance ?? '', node.cells.budget.value ?? '', node.lifecycle ?? 'active', node.kind ?? '',
            node.question ?? '', node.output ?? '', node.ownerRole ?? '', node.taskId ?? '', node.depth ?? '',
            node.parent ?? '', [...node.deps].sort(),
          ])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]))))
        if (factsOf(snap) === factsOf(index)) {
          issues.push(`plan/v${versionNumber - 1}.md 与当前图的节点/验收/预算无差异——快照必须是旧图（BUG-328）`)
        }
      }
    }
  }
  if (issues.length > 0) {
    const preContract = isPreContract(bundleDir, planDate, PLAN_CONTRACT_DATE)
    return {
      status: preContract ? 'PRE-CONTRACT' : 'RED',
      detail: issues.slice(0, 8).join('；') + (preContract ? PRE_CONTRACT_NOTE : ''),
    }
  }
  const softNote = soft.length > 0 ? `；迁移提示：${[...new Set(soft)].join('/')}` : ''
  return { status: 'PASS', detail: `节点 ${index.nodes.length}；图无环/无悬空/无重号；字段/剩余工作/版本链齐${softNote}` }
}
