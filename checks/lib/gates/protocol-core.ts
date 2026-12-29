// protocol-core.ts — Protocol（一次 run 的研究设计）的**schema 半**：枚举 / canonical / hash /
// validateProtocol / §研究方法 与 §Decisions 的解析。无 IO、无会话、无 gate 副作用。
import { lensDeclarationOf } from './findings-core.ts'
import { createHash } from 'node:crypto'
import { isActivePlanNode, type PlanIndex, type PlanNode } from '../../../packages/deep-research-pack/src/lib/plan/plan-core.ts'
import { isRecord, textOfStrict } from '../shared/unknown-readers.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import {
  APPROVAL_BASES,
  AUTHORITIES,
  BAND_LABELS,
  BAND_TABLE,
  DEPTHS,
  DEVIATION_AUTHORITIES,
  DEVIATION_DIMENSIONS,
  DEVIATION_DIMENSION_PATTERN,
  GATE_ENUMS,
  METHOD_KINDS,
  METHOD_PRESETS,
  OUTPUT_SHAPES,
  PROTOCOL_SCHEMA,
  SHAPE_LABELS,
  SOURCE_FAMILIES,
  STATUSES,
  canonicalJsonString,
  claimPolicyOf,
  claimVerificationRequired,
  decisionsProtocolVersionOf,
  depthsTextOfBand,
  protocolGatePolicyOf,
  protocolVersionIn,
  sectionOf,
  validateProtocol,
  type BandSpec,
  type ProtocolFinding,
} from '../../../packages/deep-research-pack/src/lib/run/protocol-schema.ts'
export {
  APPROVAL_BASES,
  AUTHORITIES,
  BAND_LABELS,
  BAND_TABLE,
  DEPTHS,
  DEVIATION_AUTHORITIES,
  DEVIATION_DIMENSIONS,
  DEVIATION_DIMENSION_PATTERN,
  GATE_ENUMS,
  METHOD_KINDS,
  METHOD_PRESETS,
  OUTPUT_SHAPES,
  PROTOCOL_SCHEMA,
  SHAPE_LABELS,
  SOURCE_FAMILIES,
  STATUSES,
  claimPolicyOf,
  claimVerificationRequired,
  decisionsProtocolVersionOf,
  protocolGatePolicyOf,
  protocolVersionIn,
  sectionOf,
  validateProtocol,
  type BandSpec,
  type ProtocolFinding,
}
export const PROTOCOL_CONTRACT_DATE = '2026-11-11'
/** 契约落地时刻（D46 提交 17e866d，2026-11-11T10:01:02+08:00）：同日早于此时刻交付的 bundle
 *  仍是旧 bundle——日期串 `>=` 分不出同日早场/晚场（BUG-052）。 */
export const PROTOCOL_CONTRACT_AT = '2026-11-11T10:01:02+08:00'
export function preContractByDelivery({ acceptedAt = null, contractAt = PROTOCOL_CONTRACT_AT }: {
  acceptedAt?: string | null | undefined
  contractAt?: string | undefined
} = {}): boolean | null {
  if (typeof acceptedAt !== 'string' || acceptedAt.trim() === '') return null
  const delivered = Date.parse(acceptedAt)
  const contract = Date.parse(contractAt)
  if (!Number.isFinite(delivered) || !Number.isFinite(contract)) return null
  return delivered < contract
}
export interface LensScan {
  cells: number
  ids: string[]
  unparsable: string[]
}
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
export function canonicalize(value: unknown): string {
  return canonicalJsonString(value)
}
export function designBodyOf(protocol: unknown): Record<string, unknown> | null {
  if (!isRecord(protocol)) return null
  return {
    schema: protocol.schema,
    version: protocol.version,
    method: protocol.method,
    source_scope: protocol.source_scope,
    effort: protocol.effort,
    output: protocol.output,
    gates: protocol.gates,
    deviations: protocol.deviations,
  }
}
export function designSha256(protocol: unknown): string | null {
  const body = designBodyOf(protocol)
  if (body === null) return null
  return createHash('sha256').update(canonicalize(body), 'utf8').digest('hex')
}
export function methodNameMatches(adoptedRaw: unknown, methodId: unknown): boolean {
  if (!isNonEmptyString(adoptedRaw) || !isNonEmptyString(methodId)) return false
  const flat = adoptedRaw.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim()
  return flat.includes(methodId.trim())
}
export function methodAdoptedOf(questionText: unknown): string | null {
  const section = sectionOf(questionText, /^##\s*研究方法/m)
  if (section === null) return null
  const line = /^-\s*采用\s*[:：]\s*(.+)$/m.exec(section)
  return line?.[1]?.trim() ?? null
}
/** plan 的「头」= 首个 `## ` 之前的文本（标题/引用块/头部列表项）；无 `##` → 全文。
 *  「头字段」判据必须走这里：全文搜索会让正文提及冒充头部（BUG-053）。 */
export function headerBlockOf(text: unknown): string {
  // BUG-911：围栏/缩进代码/HTML 注释里的 `## …` 不是节界，plan 头不得被示例标题截断。
  const lines = maskMarkdownLines(textOfStrict(text))
  const end = lines.findIndex(line => /^##\s/.test(line))
  return (end === -1 ? lines : lines.slice(0, end)).join('\n')
}
export function depthsTextOf(depths: unknown): string {
  return depthsTextOfBand(depths)
}
export function depthsOfText(text: unknown): Set<string> | null {
  const span = /L[0-3](?:\s*(?:[–-]|\/|、|,|，)\s*L[0-3])*/i.exec(textOfStrict(text))?.[0]
  if (span === undefined) return null
  const tokens = [...new Set([...span.matchAll(/L[0-3]/gi)].map(match => match[0].toUpperCase()))]
  if (tokens.length === 0) return null
  if (tokens.length === 1) return new Set(tokens)
  if (tokens.length === 2 && !/[/、,，]/.test(span) && /[–-]/.test(span)) {
    const bounds = tokens.map(token => DEPTHS.indexOf(token)).sort((a, b) => a - b)
    const start = bounds[0] ?? 0
    const end = bounds[1] ?? start
    return new Set(DEPTHS.slice(start, end + 1))
  }
  return new Set(tokens)
}
export function lensScanOf(topicsText: unknown): LensScan {
  // BUG-1067：复用 maskMarkdownLines 屏蔽围栏/缩进代码与 HTML 注释内的 `- lenses:` 示例行。
  const lines = maskMarkdownLines(textOfStrict(topicsText))
  const ids: string[] = []
  const unparsable: string[] = []
  let cells = 0
  for (const line of lines) {
    // 文法唯一正本 = findings-core 的 lensDeclarationOf（BUG-428）：本函数只做文件级汇总，
    const declaration = lensDeclarationOf(line)
    if (declaration.matched) {
      if (!declaration.ok) {
        unparsable.push(line.trim())
        continue
      }
      for (const id of declaration.ids) if (!ids.includes(id)) ids.push(id)
      cells += declaration.ids.length
      continue
    }
    if (/^\s*[-*+]\s+lenses\b/i.test(line)) unparsable.push(line.trim())
  }
  return { cells, ids, unparsable }
}
export function countCellsOf(topicsText: unknown): number {
  return lensScanOf(topicsText).cells
}
export function waveCountOf(index: PlanIndex | null | undefined): number | null {
  const nodes = (index?.nodes ?? []).filter(isActivePlanNode)
  if (nodes.length === 0) return 0
  const byId = new Map<string, PlanNode>(nodes.map(node => [node.id, node] as const))
  const memo = new Map<string, number>()
  const visiting = new Set<string>()
  const layerOf = (id: string): number | null => {
    const cached = memo.get(id)
    if (cached !== undefined) return cached
    if (visiting.has(id)) return null
    visiting.add(id)
    const node = byId.get(id)
    const deps = (node?.deps ?? []).filter(dep => byId.has(dep))
    let layer = 0
    for (const dep of deps) {
      const value = layerOf(dep)
      if (value === null) { visiting.delete(id); return null }
      layer = Math.max(layer, value + 1)
    }
    visiting.delete(id)
    memo.set(id, layer)
    return layer
  }
  let max = 0
  for (const node of nodes) {
    const layer = layerOf(node.id)
    if (layer === null) return null
    max = Math.max(max, layer)
  }
  return max + 1
}
/** audit 文本中当前版本行的 design_sha256；缺席或同版本多行冲突 → null（BUG-1184）。 */
export function auditHashOf(auditText: unknown, version: unknown): string | null {
  const v = Number(version)
  if (!Number.isInteger(v) || v < 1) return null
  const re = new RegExp(`^\\s*(?:[-*]\\s+)?v${v}\\s+design_sha256\\s*=\\s*([0-9a-f]{64})(?:\\s|$)`, 'gim')
  const hashes = new Set<string>()
  for (const match of textOfStrict(auditText).matchAll(re)) {
    const hash = match[1]?.toLowerCase()
    if (hash !== undefined) hashes.add(hash)
  }
  if (hashes.size !== 1) return null
  return [...hashes][0] ?? null
}
export function auditFingerprintLinePresent(auditText: unknown, version: unknown): boolean {
  const v = Number(version)
  if (!Number.isInteger(v) || v < 1) return false
  return new RegExp(`^\\s*(?:[-*]\\s+)?v${v}\\s+design_sha256\\b`, 'im').test(textOfStrict(auditText))
}
