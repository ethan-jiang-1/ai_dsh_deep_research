/**
 * Host 工具：`repair_delivered_receipt`（Lead 窄修工具，复用 host 的同一修复核）。
 *
 * 只在 `delivered.json` 已存在、且唯一缺陷是 `present.path` 不在终稿族（旧形）时，把 path
 * 归一为实际存在的 `final/vN.md`。不创建回执、不改 gate / acceptedAt / version；其余坏形仍红。
 */
import type { Context } from '@deepseek-ai/cordis'
import { logHostTool } from '../tool-tx.ts'
import { repairBundleDeliveryReceipt, type BundleReceiptRepairOutcome } from '../delivery-receipt-repair.ts'
import { formatToolErrorReason, requireTopLevelLeadSession, type DefineToolFn } from './shared.ts'

const REPAIR_RECEIPT_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    kind: { type: 'string', required: true, enum: ['repaired', 'already-valid', 'unrepairable'] },
    bundle: { type: 'string', required: true },
    detail: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    version: { type: 'number' },
  },
} as const

/** 注册 Lead 专属 `repair_delivered_receipt` 工具。 */
export function registerRepairReceiptTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'repair_delivered_receipt',
    description:
      '修复交付回执旧形：仅当 delivered.json 已存在、唯一缺陷是 present.path 不在终稿族、且对应 final/vN.md 实际在盘时，'
      + '只把 path 归一为 drt_<slug>/final/vN.md 并复验；不改 gate/acceptedAt/version，不创建回执，其他坏形仍报错。'
      + '只给顶层 Lead；bundle 必须在当前会话工作区内（合法 drt_<slug> 目录）。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录时可省略' },
    },
    output: {
      schema: REPAIR_RECEIPT_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: value.kind === 'repaired'
          ? `已修好交付回执 ${value.bundle}：present.path → ${value.to ?? ''}`
          : value.kind === 'already-valid'
            ? `交付回执 ${value.bundle} 已合法，无需修复`
            : `无法自动修复交付回执 ${value.bundle}：${value.detail ?? '未知原因'}`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<BundleReceiptRepairOutcome> {
      try {
        const { cwd } = requireTopLevelLeadSession(ctx, exec, 'repair_delivered_receipt')
        const outcome = repairBundleDeliveryReceipt(cwd, args.bundle)
        logHostTool(ctx, 'research-tools', outcome.kind === 'repaired' ? 'info' : 'warn',
          `event=repair_receipt_${outcome.kind} bundle=${outcome.bundle}`)
        return Promise.resolve(outcome)
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=repair_receipt_error reason=${formatToolErrorReason(error)}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
  }))
}
