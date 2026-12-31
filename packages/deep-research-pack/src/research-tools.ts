/**
 * Host 半：研究控制索引与确定性认知工具插件入口（`config.mode: 'lead' | 'scout' | 'analyst' | 'critic' | 'worker'`）。
 *
 * - `mode: 'lead'`（默认）：`review_record_verdicts`、`bundle_freeze_delivery`、
 *   `protocol_commit`、`claims_submit`、`findings_commit_index`、
 *   `research_calc`、`bundle_preflight`、`render_report_html`、`repair_delivered_receipt`；
 * - `mode: 'scout' | 'worker'`：`leads_commit_index`、`research_calc`；
 * - `mode: 'analyst'`：`research_calc`；
 * - `mode: 'critic'`：`research_calc`、`bundle_preflight`。
 *
 * 只在 preset / worker 行挂载（绝不进根 `cordis.patch.yml`，防跨 preset 泄漏）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { registerVerdictsTool } from './host/research-tools/verdicts-tool.ts'
import { registerFreezeTool } from './host/research-tools/freeze-tool.ts'
import { registerProtocolTool } from './host/research-tools/protocol-tool.ts'
import { registerClaimsSubmitTool, registerFindingsIndexTool, registerLeadsIndexTool } from './host/research-tools/index-tools.ts'
import { registerCalcTool } from './host/research-tools/calc-tool.ts'
import { registerPreflightTool } from './host/research-tools/preflight-tool.ts'
import { registerHtmlExportTool } from './host/research-tools/html-export-tool.ts'
import { registerRepairReceiptTool } from './host/research-tools/repair-receipt-tool.ts'

/** Cordis 插件名。 */
export const name = 'research-tools'

/** Top-level inject 仅声明 tools 服务；`sessionQuery` 与 `subagents` 按需从 Host 读取。 */
export const inject = ['tools'] as const

/** `research-tools` 挂载模式：按角色收窄可见窄工具面。 */
export type ResearchToolsMode =
  | 'lead'
  | 'scout'
  | 'analyst'
  | 'critic'
  | 'worker'

/** Cordis 插件配置（缺省 = lead，保持既有 lead.patch.yml 零改动仍可用）。 */
export interface ResearchToolsConfig {
  readonly mode?: ResearchToolsMode
}

/**
 * 按 `config.mode` 注册研究控制索引与确定性认知工具。
 * @param ctx - host context。
 * @param config - 插件模式配置；缺省 `lead`。
 */
export function apply(ctx: Context, config: ResearchToolsConfig = {}): void {
  const mode: string = config.mode ?? 'lead'
  if (mode === 'lead') {
    registerVerdictsTool(ctx, defineTool)
    registerFreezeTool(ctx, defineTool)
    registerProtocolTool(ctx, defineTool)
    registerClaimsSubmitTool(ctx, defineTool)
    registerFindingsIndexTool(ctx, defineTool)
    registerCalcTool(ctx, defineTool)
    registerPreflightTool(ctx, defineTool)
    registerHtmlExportTool(ctx, defineTool)
    registerRepairReceiptTool(ctx, defineTool)
    return
  }
  if (mode === 'scout' || mode === 'worker') {
    registerLeadsIndexTool(ctx, defineTool)
    registerCalcTool(ctx, defineTool)
    return
  }
  if (mode === 'analyst') {
    registerCalcTool(ctx, defineTool)
    return
  }
  if (mode === 'critic') {
    registerCalcTool(ctx, defineTool)
    registerPreflightTool(ctx, defineTool)
    return
  }
  throw new Error(`[RT_INVALID_MODE] research-tools config.mode 不受支持（实际 ${JSON.stringify(mode)}）`)
}
