/**
 * hitl.ts — 深研 HITL 细粒度分类纯辅助入口（非 Cordis 插件，专供外部服务/MCP HitlResolver 复用单一事实源）。
 *
 * 刻意不直接 `export type` 复杂内部会话类型，保持公开发布类型闭包最小（仅 `lib/types/hitl.d.ts`）。
 */
import { classifyHitlCard as classifyFromProjection } from './lib/events/research-projection.ts'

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
