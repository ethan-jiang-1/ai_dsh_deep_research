/**
 * hitl.ts — 深研 HITL 细粒度分类纯辅助入口（非 Cordis 插件，专供外部服务/MCP HitlResolver 复用单一事实源）。
 *
 * 刻意不直接 `export type` 复杂内部会话类型，保持公开发布类型闭包最小（仅 `lib/types/hitl.d.ts`）。
 */
import { classifyHitlCard as classifyFromProjection } from './lib/events/research-projection.ts'
import { approvalLabelOf as approvalLabelOfInternal } from './lib/review/review-readiness.ts'

/** 标准 HITL1 问询 ID（供 Lead 问卡守卫与外部 MCP HitlResolver 共用唯一正本）。 */
export const STANDARD_HITL1_INTAKE_IDS = Object.freeze(['research_type'] as const)
/** 标准 HITL1 计划拍板问询 ID。 */
export const STANDARD_HITL1_PLAN_ID = 'hitl1_plan' as const
/** 标准 HITL2 交付定稿问询 ID。 */
export const STANDARD_HITL2_DELIVERY_ID = 'hitl2_delivery' as const

/** 深研 HITL 四态卡片分类。 */
export type HitlCardKind = 'hitl1_intake' | 'hitl1_plan' | 'hitl2_delivery' | 'clarification'

/**
 * 细粒度判定 `ask_user_question` 参数（或 SDK `questions` 数组）所属的深研 HITL 卡片类型。
 * @param input - 工具参数对象或问题数组。
 * @returns 四态枚举之一；无法归类时显式返回 `'clarification'`。
 */
export function classifyHitlCard(input: unknown): HitlCardKind {
  return classifyFromProjection(input)
}

/**
 * HITL2 选项标签 → 是否构成「批准定稿」（肯定式且不含否定/暂缓/疑问）。
 * @param label - 用户实际选中的标签。
 * @returns 原标签（通过）或 null（不构成批准）。
 */
export function approvalLabelOf(label: string): string | null {
  return approvalLabelOfInternal(label)
}
