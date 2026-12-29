/**
 * Host 半：Wave 3.2 研究控制索引窄工具插件入口（`config.mode: 'lead' | 'scout'`）。
 *
 * - `mode: 'lead'`（默认）：`review_record_verdicts`、`bundle_freeze_delivery`、
 *   `protocol_commit`、`claims_submit`、`findings_commit_index`；
 * - `mode: 'scout'`：仅 `leads_commit_index`。
 *
 * 只在 preset 行挂载（绝不进根 `cordis.patch.yml`，防跨 preset 泄漏）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { registerVerdictsTool } from './host/research-tools/verdicts-tool.ts'
import { registerFreezeTool } from './host/research-tools/freeze-tool.ts'
import { registerProtocolTool } from './host/research-tools/protocol-tool.ts'
import { registerClaimsSubmitTool, registerFindingsIndexTool, registerLeadsIndexTool } from './host/research-tools/index-tools.ts'

/** Cordis 插件名。 */
export const name = 'research-tools'

/** Top-level inject 仅声明 tools 服务；`sessionQuery` 与 `subagents` 按需从 Host 读取。 */
export const inject = ['tools'] as const

/** `research-tools` 挂载模式：按角色收窄可见窄工具面。 */
export type ResearchToolsMode = 'lead' | 'scout' | 'worker'

/** Cordis 插件配置（缺省 = lead，保持既有 lead.patch.yml 零改动仍可用）。 */
export interface ResearchToolsConfig {
  readonly mode?: ResearchToolsMode
}

/**
 * 按 `config.mode` 注册研究控制索引窄工具。
 * @param ctx - host context。
 * @param config - `{ mode?: 'lead' | 'scout' | 'worker' }`；缺省 `lead`。
 */
export function apply(ctx: Context, config: ResearchToolsConfig = {}): void {
  const mode: string = config.mode ?? 'lead'
  if (mode !== 'lead' && mode !== 'scout' && mode !== 'worker') {
    throw new Error(`[RT_INVALID_MODE] research-tools config.mode 只允许 lead | scout | worker（实际 ${JSON.stringify(mode)}）`)
  }
  if (mode === 'lead') {
    registerVerdictsTool(ctx, defineTool)
    registerFreezeTool(ctx, defineTool)
    registerProtocolTool(ctx, defineTool)
    registerClaimsSubmitTool(ctx, defineTool)
    registerFindingsIndexTool(ctx, defineTool)
  } else {
    registerLeadsIndexTool(ctx, defineTool)
  }
}
