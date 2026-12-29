// strategy-core.ts — Strategy（行动配置）的纯派生：Protocol + plan + topics → K/O/G/B。
// 不是 canonical 存储；gate/HITL1 卡只读它，不写第二份真相。
// 边界：不读会话/驾驶舱，不调用模型，不判断策略好坏；解析失败退化为空值，不 throw。

import { planIndex, isActivePlanNode } from '../../../packages/deep-research-pack/src/lib/plan/plan-index.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { headerBlockOf, lensScanOf, waveCountOf } from './protocol-core.ts'

const unique = (values: string[]): string[] => [...new Set(values.filter(value => value !== ''))]

/** Protocol 中本模块消费的字段子集（protocol.json 的动态形状按需收窄；缺省 = 空值）。 */
export interface StrategyProtocolInput {
  method?: { id?: string | null, kind?: string | null } | null
  /** 来源面：现行 protocol 里是对象形态（只做透传投影，不在本模块判定形状）。 */
  source_scope?: unknown
  output?: { shape?: string | null } | null
  effort?: {
    allowed_depths?: readonly string[]
    nodes_max?: number | null
    cells_max?: number | null
    waves_max?: number | null
  } | null
  gates?: Record<string, unknown>
}

/** `strategyOf` 的输入：protocol 缺席 / plan / topics 文本都可缺省（缺省 = 空投影）。 */
export interface StrategyInput {
  protocol?: StrategyProtocolInput | null
  planText?: string
  topicsText?: string
}

/** plan 的通道形态：显式策略行 > 显式脚本层 > Team 协作 > 一次性 spawn。
 *  策略行只在 plan 头（首个 `##` 之前）里认——正文提及不能冒充头部（BUG-053）。 */
function channelOf(planText: string, hasWave: boolean): 'team' | 'spawn' | 'workflow' {
  const declared = /^>?\s*-\s*策略\s*[:：][^\n]*?通道\s*=\s*([a-z]+)/im.exec(headerBlockOf(planText))?.[1]?.toLowerCase()
  if (declared === 'team' || declared === 'spawn' || declared === 'workflow') return declared
  if (hasWave) return 'workflow'
  return /spawn_teammate|team_task_|Team 任务|Team task|teammate/i.test(planText) ? 'team' : 'spawn'
}

/** 派生一次 run 的 Strategy 投影：K/O/G/B；protocol 缺席时 null。 */
export function strategyOf(input: StrategyInput | null | undefined) {
  const { protocol = null, planText = '', topicsText = '' } = input ?? {}
  if (protocol === null || typeof protocol !== 'object') return null
  const index = planIndex(planText)
  const active = index.nodes.filter(isActivePlanNode)
  // BUG-911：结构判据只认真实正文——围栏示例里的 `## Wave 执行` / `research-wave` 不算。
  const maskedPlan = maskMarkdownLines(planText).join('\n')
  const hasWave = /^##\s*Wave 执行/m.test(maskedPlan) && /research-wave|wave-executor|lens-fanout/i.test(maskedPlan)
  const lensScan = lensScanOf(topicsText)
  const roles = unique(active
    .map(node => (node.ownerRole ?? '').trim().toLowerCase())
    .filter(role => role !== '' && role !== 'lead'))
  const version = Number((index.version ?? '1').replace(/^v/i, '')) || 1
  const effort = protocol.effort ?? null
  return {
    schema: 1,
    knowledge: {
      method: protocol.method?.id ?? null,
      methodKind: protocol.method?.kind ?? null,
      source: protocol.source_scope ?? null,
      output: protocol.output?.shape ?? null,
      lenses: lensScan.ids,
    },
    orchestration: {
      channel: channelOf(maskedPlan, hasWave),
      workers: { oneShot: 'research-worker', wave: hasWave ? 'research-wave' : null },
      roles,
      topology: {
        nodes: index.topLevel.length,
        cells: lensScan.cells,
        waves: waveCountOf(index),
        depths: effort?.allowed_depths ?? [],
      },
      replan: version > 1 ? 'back-edge' : 'fixed',
    },
    gates: { ...protocol.gates },
    budget: {
      nodesMax: effort?.nodes_max ?? null,
      cellsMax: effort?.cells_max ?? null,
      wavesMax: effort?.waves_max ?? null,
      allowedDepths: effort?.allowed_depths ?? [],
    },
  }
}
