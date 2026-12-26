// protocol-core.ts — Protocol（一次 run 的研究设计）的**schema 半**：枚举 / canonical / hash /
// validateProtocol / §研究方法 与 §Decisions 的解析。无 IO、无会话、无 gate 副作用。
// bundle 级判据（effort 合同 / 投影 / 批准链 / audit / 版本）在 protocol-audit-core.ts。
//
// 为什么单独成模块：同一份合同有多个消费面（CLI gate、keyless 测试、以后驾驶舱/导出工具）——口径只能
// 有一份。纯函数 = keyless 可测；bundle 读取与 legacy 判定归 protocol-audit.mjs。
//
// 口径正本 = _backlog/_archived/research/preference-layer/2026-11-11-preference-protocol-verification.md §6
// + 2026-11-11-preference-protocol-expression.md §4–§7（approval_basis / 复合方法 / 投影与卡）。
//
// 边界：
// - 不写 hash、不写 audit 文件；hash 只在这里算，audit 由 CLI 落。
// - 不核 quote/claim/coverage/output 终稿语义（v2；critic 审）。
// - 不改 plan 形状：effort 只读 plan/topics 的既有字段，不要求 cell 列。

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
  claimPolicyOf,
  claimVerificationRequired,
  protocolGatePolicyOf,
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
  protocolGatePolicyOf,
  validateProtocol,
  type BandSpec,
  type ProtocolFinding,
}

/** 契约日：此日及以后的 bundle 必须带 protocol.json；之前按 epoch 豁免。 */
export const PROTOCOL_CONTRACT_DATE = '2026-11-11'

/** 契约落地时刻（D46 提交 17e866d，2026-11-11T10:01:02+08:00）：同日早于此时刻交付的 bundle
 *  仍是旧 bundle——日期串 `>=` 分不出同日早场/晚场（BUG-052）。 */
export const PROTOCOL_CONTRACT_AT = '2026-11-11T10:01:02+08:00'

/** 交付回执时间是否早于契约落地时刻；返回 true/false，无可用证据 → null（调用方回退日期口径）。 */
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

/** topics.md 的 lens 文件级汇总。 */
export interface LensScan {
  /** 逐行去重后求和（同一 section 内重复不重复计）。 */
  cells: number
  /** 全局去重保序的 lens id（投影的 knowledge.lenses）。 */
  ids: string[]
  /** 看起来像 lens 声明但读不出 `[...]` 的行。 */
  unparsable: string[]
}

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

/** 深排序：key 递归字典序（数组保序）。canonical JSON 的唯一定义。 */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (isRecord(value)) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) out[key] = sorted(value[key])
    return out
  }
  return value
}

/** canonical JSON：key 递归排序、2 空格缩进、UTF-8、结尾一个换行、无尾随空白。 */
export function canonicalize(value: unknown): string {
  return `${JSON.stringify(sorted(value), null, 2)}\n`
}

/** design body = 设计内容（不含 status/approved_at/approval_basis/created 等元数据）。 */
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

/** design_sha256 = sha256(canonical(design body))。 */
export function designSha256(protocol: unknown): string | null {
  const body = designBodyOf(protocol)
  if (body === null) return null
  return createHash('sha256').update(canonicalize(body), 'utf8').digest('hex')
}

/** 方法名一致性：§研究方法 的「采用」原文包含 method.id（复合方法 = 主方法 + 补法）。 */
export function methodNameMatches(adoptedRaw: unknown, methodId: unknown): boolean {
  if (!isNonEmptyString(adoptedRaw) || !isNonEmptyString(methodId)) return false
  const flat = adoptedRaw.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim()
  return flat.includes(methodId.trim())
}

/** 从 question.md 抽「§研究方法」的「采用」行原文；缺席 → null。 */
export function methodAdoptedOf(questionText: unknown): string | null {
  const section = sectionOf(questionText, /^##\s*研究方法/m)
  if (section === null) return null
  const line = /^-\s*采用\s*[:：]\s*(.+)$/m.exec(section)
  return line?.[1]?.trim() ?? null
}

/** 从 question.md 抽「§Decisions」里的 protocol 版本号；缺席 → null。 */
export function decisionsProtocolVersionOf(questionText: unknown): number | null {
  const section = sectionOf(questionText, /^##\s*Decisions/m)
  if (section === null) return null
  return protocolVersionIn(section)
}

/** 文本中最高 `protocol: vN` 的 N；缺席 → null（BUG-1067 / BUG-1215）。
 *  §Decisions 模板是 append-only「最新在上」，旧档也可能按时间正序追加；协议修订版本号只增，
 *  取最大值同时兼容两种顺序，不再用「最后一条」把 oldest-first 以外的合法写法判错。 */
export function protocolVersionIn(text: unknown): number | null {
  const matches = [...textOfStrict(text).matchAll(/protocol\s*[:：]\s*v(\d+)/gi)]
  let latest: number | null = null
  for (const match of matches) {
    const value = Number(match[1])
    if (Number.isSafeInteger(value) && (latest === null || value > latest)) latest = value
  }
  return latest
}

/** 取一个 markdown 二级节（从标题行到下一个 `## `）；缺席 → null。 */
export function sectionOf(text: unknown, heading: RegExp): string | null {
  const source = textOfStrict(text)
  // BUG-892：围栏/缩进代码/HTML 注释里的 `## Protocol` 不是节。
  const lines = maskMarkdownLines(source)
  const start = lines.findIndex(line => heading.test(line))
  if (start === -1) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(line => /^##\s/.test(line))
  return (end === -1 ? rest : rest.slice(0, end)).join('\n')
}

/** plan 的「头」= 首个 `## ` 之前的文本（标题/引用块/头部列表项）；无 `##` → 全文。
 *  「头字段」判据必须走这里：全文搜索会让正文提及冒充头部（BUG-053）。 */
export function headerBlockOf(text: unknown): string {
  // BUG-911：围栏/缩进代码/HTML 注释里的 `## …` 不是节界，plan 头不得被示例标题截断。
  const lines = maskMarkdownLines(textOfStrict(text))
  const end = lines.findIndex(line => /^##\s/.test(line))
  return (end === -1 ? lines : lines.slice(0, end)).join('\n')
}

/** 深度集合 → 投影文本（编码唯一正本；检查器用 depthsOfText 反解）：连续集合写端点区间
 *  `L1–L3`（模板与手写习惯），非连续写显式集合 `L0 / L2`（不能写区间——L0–L2 会读成含 L1），
 *  单值原样。生成器与检查器共用本函数，不再各自拼串/拆串。 */
export function depthsTextOf(depths: unknown): string {
  const values = new Set((Array.isArray(depths) ? depths : [])
    .map(depth => String(depth).trim().toUpperCase()))
  const ordered = DEPTHS.filter(depth => values.has(depth))
  if (ordered.length === 0) return ''
  if (ordered.length === 1) return ordered[0] ?? ''
  const indices = ordered.map(depth => DEPTHS.indexOf(depth))
  const contiguous = indices.every((value, index) => index === 0 || value === (indices[index - 1] ?? 0) + 1)
  return contiguous ? `${ordered[0] ?? ''}–${ordered.at(-1) ?? ''}` : ordered.join(' / ')
}

/** 投影深度段 → 深度集合；读不出 → null。与 depthsTextOf 对称：
 *  单 token = 单值；恰两个 token 以 –/- 连接 = 闭区间（模板端点写法 Lx–Ly）；
 *  其余形态（三 token 生成器写法 L1–L2–L3、显式集合 `L0 / L2`）= token 集合。
 *  非连续集合必须写显式集合；把 L0 / L2 写成 L0–L2 会按区间读成 {L0,L1,L2} → 判红（fail-loud）。 */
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

/** topics.md 的 lens 行扫描（**单一解析正本**，countCellsOf 与 strategyOf 共用）：
 *  - ids：全局去重保序（投影的 knowledge.lenses）；
 *  - cells：逐行去重后求和（同模板口径：同一 section 内重复不重复计）；
 *  - unparsable：看起来像 lens 声明（列表符 + lenses + 冒号）但读不出 `[...]` 的行。
 *  列表符接受 `-` / `*` / `+`、前导缩进、大小写 `Lenses`——Markdown 变体不得静默计 0。 */
export function lensScanOf(topicsText: unknown): LensScan {
  // BUG-1067：复用 maskMarkdownLines 屏蔽围栏/缩进代码与 HTML 注释内的 `- lenses:` 示例行。
  const lines = maskMarkdownLines(textOfStrict(topicsText))
  const ids: string[] = []
  const unparsable: string[] = []
  let cells = 0
  for (const line of lines) {
    // 文法唯一正本 = findings-core 的 lensDeclarationOf（BUG-428）：本函数只做文件级汇总，
    // topic 级归属由 parseTopicsReport 调同一函数。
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

/** topics.md 的 lens 总数（`- lenses: [a, b]` 逐行去重后求和；无该行 = 0）。
 *  读不出的 lens 行不是 0：由 protocol-audit 的 `cells-unparseable` 判红（见 lensScanOf.unparsable）。 */
export function countCellsOf(topicsText: unknown): number {
  return lensScanOf(topicsText).cells
}

/** 由 deps 算 Wave 层数（只用于 waves_max warning）；有环 → null。 */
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
  // 行首锚定（允许列表符与空白），防止 `prev1 design_sha256=...` 误匹配；同版本多值冲突一律判 null。
  const re = new RegExp(`^\\s*(?:[-*]\\s+)?v${v}\\s+design_sha256\\s*=\\s*([0-9a-f]{64})(?:\\s|$)`, 'gim')
  const hashes = new Set<string>()
  for (const match of textOfStrict(auditText).matchAll(re)) {
    const hash = match[1]?.toLowerCase()
    if (hash !== undefined) hashes.add(hash)
  }
  if (hashes.size !== 1) return null
  return [...hashes][0] ?? null
}

/** 是否存在某版本的指纹行（不要求 hash 可解析）。用于区分「首次 --write 的缺席」与「被改坏的在场」。 */
export function auditFingerprintLinePresent(auditText: unknown, version: unknown): boolean {
  const v = Number(version)
  if (!Number.isInteger(v) || v < 1) return false
  return new RegExp(`^\\s*(?:[-*]\\s+)?v${v}\\s+design_sha256\\b`, 'im').test(textOfStrict(auditText))
}
