/**
 * plan-index.ts —— `plan.md` 节点表的驾驶舱 i18n 包装层（薄壳委托 `plan-core.ts` 单源解析核）。
 *
 * 历史与契约不变：
 * - `planIndex` / `planNodeOf` / `extractPlanHeaderBlock` / `isActivePlanNode` / `stageOfKind` 与全部类型
 *   直接 re-export 自 `plan-core.ts`（shared 编译面，Host/Checks/Client 单源共用）；
 * - `planIssuesOf(index, t)` 仅负责把结构化 `PlanIssueKind` 映射到驾驶舱 `i18n` 文案键。
 */
import { translateZh, type PackTranslate } from '../shared/i18n.ts'
import {
  planIssuesWithFormatter,
  type PlanIndex,
  type PlanIssue,
  type PlanIssueKind,
} from './plan-core.ts'

export {
  extractPlanHeaderBlock,
  isActivePlanNode,
  planIndex,
  planNodeOf,
  stageOfKind,
  type PlanCell,
  type PlanColumn,
  type PlanIndex,
  type PlanIssue,
  type PlanIssueKind,
  type PlanNode,
  type PlanStage,
  type PlanTable,
  type PlanTableDiagnostic,
  type PlanTableProblem,
} from './plan-core.ts'

const ISSUE_I18N_KEY: Readonly<Record<PlanIssueKind, Parameters<PackTranslate>[0]>> = {
  'table-invalid': 'planIssueTableInvalid',
  'duplicate-id': 'planIssueDuplicateId',
  'mixed-family': 'planIssueMixedFamily',
  cycle: 'planIssueCycle',
  'legacy-flat-w': 'planIssueLegacyFlatW',
  'wave-prefix': 'planIssueWavePrefix',
  'missing-parent': 'planIssueMissingParent',
  'child-prefix': 'planIssueChildPrefix',
  'too-deep': 'planIssueTooDeep',
  'tombstone-without-successor': 'planIssueTombstone',
  'self-dependency': 'planIssueSelfDependency',
  'dangling-dep': 'planIssueDanglingDep',
  'retired-dep': 'planIssueRetiredDep',
  'cross-group-child-dep': 'planIssueCrossGroup',
}

/**
 * plan 结构稳定性提示（只读；不是 node-gate、不阻断 run）。
 * 底层图检测完全委托 `plan-core.ts#planIssuesWithFormatter`，此处仅注入 UI 翻译器。
 * @param index - {@link planIndex} 的结果（可为 null）。
 * @param t - UI 翻译器（缺省 = 中文；组件必须传 `props.t`）。
 * @returns 稳定性问题列表（空 = 未发现）。
 */
export function planIssuesOf(index: PlanIndex | null | undefined, t: PackTranslate = translateZh): readonly PlanIssue[] {
  return planIssuesWithFormatter(index, (kind, params) => t(ISSUE_I18N_KEY[kind], params))
}
