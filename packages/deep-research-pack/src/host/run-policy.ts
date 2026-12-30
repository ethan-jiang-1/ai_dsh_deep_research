/**
 * Host 共享：以不可篡改的 `protocol.json` 锚定运行期 `quick_factual` 判定（零环叶子适配器）。
 *
 * 纯判据正本住 `../lib/run/run-policy.ts`（同步经 `dsh-deep-research-pack/domain` 导出给 MCP / 离线门禁）。
 */
import { join } from 'node:path'
import { evaluateRunPolicyFromTexts, type EffectiveRunPolicy } from '../lib/run/run-policy.ts'

export type { EffectiveRunPolicy }

/** 极简只读文件面；`ClaimCoverageIo` 与 `GuardDiskIo` 均天然兼容。 */
export interface RunPolicyIo {
  existsSync(path: string): boolean
  readTextSync(path: string): string | null
}

export interface ResolveEffectiveRunPolicyInput {
  readonly bundleAbs: string
  readonly qText: string | null | undefined
  readonly io: RunPolicyIo
}

/** 读盘并委托纯判据 `evaluateRunPolicyFromTexts` 解析 bundle 的有效快答/审查策略。 */
export function resolveEffectiveRunPolicy(input: ResolveEffectiveRunPolicyInput): EffectiveRunPolicy {
  const protocolPath = join(input.bundleAbs, 'protocol.json')
  const protocolPresent = input.io.existsSync(protocolPath)
  const protocolText = protocolPresent ? input.io.readTextSync(protocolPath) : null
  return evaluateRunPolicyFromTexts({ qText: input.qText, protocolPresent, protocolText })
}
