/**
 * run-anchor.ts — 研究 run 的离散上下锚点（Issue 4 / R1）。
 *
 * 只从 `researchRun` 投影的离散字段生成稳定文本：绝不包含时间戳、字节数、行号、
 * 文件 mtime 或证据原文。文本不变时 `RuntimeContextProjection` 不重发，保持 KV 前缀。
 */
import type { ResearchRunHitlKind, ResearchRunPhase, ResearchRunProjection } from './research-projection.ts'

/** 非研究角色：方法库共创角色不读 run bundle，run-anchor 对其必须返回空串。 */
const NON_RESEARCH_PRESET_IDS: ReadonlySet<string> = new Set(['method-editor'])

/** 离散锚点渲染所需的投影切片（不含 updatedAt 等易变字段）。 */
export interface RunAnchorView {
  readonly slug: string
  readonly phase: ResearchRunPhase
  readonly hitlKind: ResearchRunHitlKind | null
  readonly deliveredPath: string | null
}

/**
 * 将 `researchRun` 投影渲染成一行离散锚点；`slug` 为 null（未绑定）返回空串。
 * `readiness` 是离散的交付就绪位（delivered/not-delivered），不是 Critic readiness PASS/FAIL。
 * @param view 研究 run 投影（或 null）。
 * @returns 稳定锚点文本；未绑定返回 `''`。
 */
export function runAnchorTextOf(view: ResearchRunProjection | null): string {
  if (view === null || view.slug === null) return ''
  // BUG-861：重开（delivered 后又有实质写）的 run 不能再宣称 delivered——投影的 phase 仍是
  // 历史交付态，锚点侧按 reopenedAt 归一为 running / not-delivered，避免压缩后模型误判已交付。
  const reopened = (view.reopenedAt ?? null) !== null
  const phase: ResearchRunPhase = reopened && view.phase === 'delivered' ? 'running' : view.phase
  const readiness = view.deliveredPath === null || reopened ? 'not-delivered' : 'delivered'
  return `research:run-anchor | slug=${view.slug} | phase=${phase} | hitl=${view.hitlKind ?? 'none'} | delivered=${view.deliveredPath ?? 'none'} | readiness=${readiness}`
}

/**
 * 按调用者 preset 与研究 run 投影决定锚点：非深研 preset/worker（含 method-editor）或未绑定 slug 返回 `''`。
 * @param input preset（可能缺失）、当前盘上深研 preset/worker 集合、researchRun 投影。
 * @returns 稳定锚点文本或空串。
 */
export function runAnchorForCaller(input: {
  readonly preset: string | undefined
  readonly researchPresets: ReadonlySet<string>
  readonly view: ResearchRunProjection | null
}): string {
  if (input.preset === undefined || NON_RESEARCH_PRESET_IDS.has(input.preset) || !input.researchPresets.has(input.preset)) return ''
  return runAnchorTextOf(input.view)
}
