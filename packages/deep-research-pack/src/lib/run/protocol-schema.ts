/**
 * protocol-schema.ts — `protocol.json` 严格 Schema 校验与枚举单源（Host 独占，零 Node I/O）。
 *
 * 单源校验逻辑同时服务运行期写后纠偏（仅红项触发 `[guard:protocol-schema]`）与离线门禁。
 * 驾驶舱宽读兼容面仍保留在 `protocol-fold.ts#decodeProtocol`。
 */
import { z } from 'zod'
import { asRecord } from '../shared/text-fold.ts'
import { maskMarkdownLines } from '../shared/markdown-mask.ts'

/** 本工具的 Protocol schema 版本（整数契约）。 */
export const PROTOCOL_SCHEMA = 1

/** 方法预设闭集（D25/D37 的五条；自定义/库条目走 kind=custom|library）。 */
export const METHOD_PRESETS = ['事实核查', '领域地图', '主张核查', '方案比较', '时间线与信号']

/** 方法来源：内置预设 / 用户方法库 / 用户自定义。 */
export const METHOD_KINDS = ['preset', 'library', 'custom']

/** 输出形状闭集（不是文件模板目录）。 */
export const OUTPUT_SHAPES = [
  'quick_answer',
  'full_report',
  'one_page_memo',
  'comparison_table',
  'timeline',
  'literature_review',
  'landscape_map',
]

/** 来源家族闭集；新增 family = 改本表 + 测试（值级增长，不是 schema 版本）。 */
export const SOURCE_FAMILIES = ['official', 'web', 'academic', 'regulatory', 'practitioner', 'local']

/** 权威度偏好；`primary` = 一手优先，`secondary` = 权威二手可接受，`any` = 不设门槛。 */
export const AUTHORITIES = ['primary', 'secondary', 'any']

/** Protocol 生命周期。 */
export const STATUSES = ['draft', 'approved', 'superseded']

/** 批准类型：卡上开跑 / 用户修订后直接开工 / quick 自动采用；draft 时为 null。 */
export const APPROVAL_BASES = ['card', 'revision', 'auto']

/** effort band 表的一行（v1 写死；`band_v` pin 住这张表）。 */
export interface BandSpec {
  band_v: number
  nodes_max: number
  cells_max: number
  waves_max: number
  allowed_depths: readonly string[]
}

/** effort band 表（v1 写死；`band_v` pin 住这张表）。 */
export const BAND_TABLE = Object.freeze({
  quick: Object.freeze({
    band_v: 1,
    nodes_max: 6,
    cells_max: 2,
    waves_max: 5,
    allowed_depths: Object.freeze(['L0', 'L1']),
  }),
  standard: Object.freeze({
    band_v: 1,
    nodes_max: 12,
    cells_max: 8,
    waves_max: 6,
    allowed_depths: Object.freeze(['L1', 'L2']),
  }),
  deep: Object.freeze({
    band_v: 1,
    nodes_max: 12,
    cells_max: 12,
    waves_max: 7,
    allowed_depths: Object.freeze(['L1', 'L2', 'L3']),
  }),
})

export function bandOf(name: unknown): BandSpec | undefined {
  if (name === 'quick') return BAND_TABLE.quick
  if (name === 'standard') return BAND_TABLE.standard
  if (name === 'deep') return BAND_TABLE.deep
  return undefined
}

/** 档位的中文投影（卡 / §Protocol 用；gate 做字符串包含判断）。 */
export const BAND_LABELS = Object.freeze({ quick: '快答', standard: '标准', deep: '深度' })

/** 输出形状的中文短标签（卡用；§Protocol 仍写枚举值）。 */
export const SHAPE_LABELS = Object.freeze({
  quick_answer: '快答',
  full_report: '完整报告',
  one_page_memo: '一页备忘',
  comparison_table: '对比表',
  timeline: '时间线',
  literature_review: '文献综述',
  landscape_map: '全景地图',
})

/** 门的 policy 枚举（不作为用户偏好开放）。 */
export const GATE_ENUMS = Object.freeze({
  hitl1: Object.freeze(['protocol_projection', 'none']),
  hitl2: Object.freeze(['review', 'none']),
  evidence_threshold: Object.freeze(['A', 'B', 'C']),
  critic: Object.freeze(['report', 'claim', 'both', 'none', 'light']),
  claim_verification: Object.freeze(['on', 'off']),
})

/** 协议中决定验收策略的两个字段；父进程只提取强审返回对象中的这项策略。 */
export function protocolGatePolicyOf(
  protocol: Record<string, unknown>,
): { critic: string; claim_verification: string } | null {
  const gates = asRecord(protocol.gates)
  if (gates === null) return null
  const critic = gates.critic
  const claim = gates.claim_verification
  if (typeof critic !== 'string' || typeof claim !== 'string') return null
  if (
    !GATE_ENUMS.critic.includes(critic)
    || !GATE_ENUMS.claim_verification.includes(claim)
  ) {
    return null
  }
  return { critic, claim_verification: claim }
}

/** 偏离维度与 authority。 */
export const DEVIATION_DIMENSIONS = ['method', 'source_scope', 'effort', 'output', 'gates']
export const DEVIATION_DIMENSION_PATTERN = /^(?:method|source_scope|effort|output|gates)(?:\.[a-z_]+)?$/
export const DEVIATION_AUTHORITIES = ['user', 'library', 'method', 'type_default', 'system', 'lead']
export const DEPTHS = ['L0', 'L1', 'L2', 'L3']

const CAP_KEYS = ['nodes_max', 'cells_max'] as const
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
const HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i
const RECENCY = /^\d+(?:d|w|m|y)$/
const RECENCY_RANGE = /^\d{4}-\d{2}(?:-\d{2})?\/\d{4}-\d{2}(?:-\d{2})?$/
const LANGUAGE = /^[a-z]{2}(?:-[A-Za-z]{2,})?$/
const SHA256 = /^[0-9a-f]{64}$/

/** 一条 schema / 合同发现；`level` = red 拦交付、warning 只提示。 */
export interface ProtocolFinding {
  code: string
  level: 'red' | 'warning'
  message: string
}

const isString = (value: unknown): value is string => typeof value === 'string'
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const textOfStrict = (value: unknown): string => (typeof value === 'string' ? value : '')

const red = (code: string, message: string): ProtocolFinding => ({ code, level: 'red', message })
const warn = (code: string, message: string): ProtocolFinding => ({ code, level: 'warning', message })

const nonEmptyStringSchema = z.string().refine(text => text.trim() !== '', { message: '不能为空' })
const sha256Schema = z.string().regex(SHA256)
const isoDateSchema = z.string().regex(ISO_DATE)

const MethodFieldsSchema = z.object({
  source: nonEmptyStringSchema,
  verify: nonEmptyStringSchema,
  report: nonEmptyStringSchema,
  limit: nonEmptyStringSchema,
}).strict()

const MethodAdjustmentObjectSchema = z.object({
  what: nonEmptyStringSchema,
  owner: nonEmptyStringSchema.optional(),
  role: nonEmptyStringSchema.optional(),
  lens: nonEmptyStringSchema.optional(),
}).strict()

const MethodAdjustmentSchema = z.union([nonEmptyStringSchema, MethodAdjustmentObjectSchema])

const MethodSchema = z.object({
  id: nonEmptyStringSchema,
  kind: z.enum(['preset', 'library', 'custom']),
  library_name: nonEmptyStringSchema.nullable(),
  library_fields_sha256: sha256Schema.nullable(),
  fields: MethodFieldsSchema,
  adjustments: z.array(MethodAdjustmentSchema),
}).strict()

const SourceScopeSchema = z.object({
  families: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).min(1),
  domains: z.array(z.string().regex(HOST)),
  exclude_domains: z.array(z.string().regex(HOST)),
  recency: z.union([z.null(), z.literal('as-of-capture'), z.string().regex(RECENCY), z.string().regex(RECENCY_RANGE)]),
  language: z.array(z.string().regex(LANGUAGE)).min(1),
  authority: z.enum(['primary', 'secondary', 'any']),
}).strict()

const EffortSchema = z.object({
  band: z.enum(['quick', 'standard', 'deep']),
  band_v: z.number().int(),
  nodes_max: z.number().int().min(1),
  cells_max: z.number().int().min(0),
  waves_max: z.number().int().min(0),
  allowed_depths: z.array(z.enum(['L0', 'L1', 'L2', 'L3'])).min(1),
}).strict()

const OutputLengthSchema = z.object({
  min: z.number().int().min(0),
  max: z.number().int().min(0),
  unit: z.enum(['words', 'pages']),
}).strict()

const OutputSchema = z.object({
  shape: z.enum(['quick_answer', 'full_report', 'one_page_memo', 'comparison_table', 'timeline', 'literature_review', 'landscape_map']),
  sections: z.array(nonEmptyStringSchema).min(1),
  length: OutputLengthSchema.nullable(),
  format: z.literal('md'),
  audience: nonEmptyStringSchema,
}).strict()

const GatesSchema = z.object({
  hitl1: z.enum(['protocol_projection', 'none']),
  hitl2: z.enum(['review', 'none']),
  evidence_threshold: z.enum(['A', 'B', 'C']),
  critic: z.enum(['report', 'claim', 'both', 'none', 'light']),
  claim_verification: z.enum(['on', 'off']),
}).strict()

const DeviationSchema = z.object({
  dimension: z.string().regex(DEVIATION_DIMENSION_PATTERN),
  from: nonEmptyStringSchema,
  to: nonEmptyStringSchema,
  why: nonEmptyStringSchema,
  authority: z.enum(['user', 'library', 'method', 'type_default', 'system', 'lead']),
}).strict()

const ProtocolSchema = z.object({
  schema: z.literal(PROTOCOL_SCHEMA),
  version: z.number().int().min(1),
  status: z.enum(['draft', 'approved', 'superseded']),
  created: isoDateSchema,
  approved_at: isoDateSchema.nullable(),
  approval_basis: z.enum(['card', 'revision', 'auto']).nullable(),
  method: MethodSchema,
  source_scope: SourceScopeSchema,
  effort: EffortSchema,
  output: OutputSchema,
  gates: GatesSchema,
  deviations: z.array(DeviationSchema),
}).strict()

function protocolIssueCode(path: readonly PropertyKey[]): string {
  const head = path[0]
  const second = path[1]
  if (head === 'method') {
    if (second === 'fields') return 'method-fields'
    return 'protocol-schema'
  }
  if (head === 'source_scope') return 'source-scope'
  if (head === 'effort') return 'effort-band'
  if (head === 'output') {
    if (second === 'shape') return 'unknown-ref'
    return 'output-shape'
  }
  if (head === 'deviations') return 'deviation-shape'
  return 'protocol-schema'
}

function formatProtocolZodIssue(issue: z.core.$ZodIssue, root: Record<string, unknown>): ProtocolFinding {
  const pathText = issue.path.map(String).join('.')
  if (issue.code === 'unrecognized_keys') {
    const keys = issue.keys.join(', ')
    const code = protocolIssueCode(issue.path)
    return red(code, `${pathText === '' ? '顶层' : `${pathText} `}有未知字段：${keys}`)
  }
  // 顶层缺失必填子对象（如缺 output / method / effort）归属顶层 protocol-schema。
  if (issue.path.length === 1 && !(String(issue.path[0]) in root)) {
    return red('protocol-schema', `顶层缺字段：${String(issue.path[0])}`)
  }
  if (issue.path.length === 2 && issue.path[0] === 'output' && issue.path[1] === 'shape') {
    const outRec = asRecord(root.output)
    return red('unknown-ref', `未知 output.shape：${String(outRec?.shape)}`)
  }
  const code = protocolIssueCode(issue.path)
  const label = pathText === '' ? 'protocol.json' : pathText
  return red(code, `${label} 不合法：${issue.message}`)
}

function collectProtocolSemanticFindings(
  out: ProtocolFinding[],
  rec: Record<string, unknown>,
  runKind: string | null,
): void {
  const method = asRecord(rec.method)
  if (method !== null) {
    if (method.kind === 'preset' && typeof method.id === 'string' && !METHOD_PRESETS.includes(method.id)) {
      out.push(red('unknown-ref', `method.id 不是内置五条：${method.id}`))
    }
    if (method.kind === 'library' && !isNonEmptyString(method.library_name)) {
      out.push(red('method-fields', 'kind=library 时必须写 library_name'))
    }
  }
  const scope = asRecord(rec.source_scope)
  if (scope !== null && Array.isArray(scope.families)) {
    for (const family of scope.families) {
      if (isString(family) && /^[a-z][a-z0-9-]*$/.test(family) && !SOURCE_FAMILIES.includes(family)) {
        out.push(warn('source-family-unknown', `source family 不在推荐集（可接受，提示）：${family}`))
      }
    }
    if (new Set(scope.families).size !== scope.families.length) out.push(red('source-scope', 'families 有重复'))
  }
  const effort = asRecord(rec.effort)
  if (effort !== null) {
    const band = bandOf(effort.band)
    if (band !== undefined) {
      if (effort.band_v !== band.band_v) out.push(red('effort-band', `band_v 与 band 表不一致（期望 ${band.band_v}）`))
      for (const key of CAP_KEYS) {
        const value = effort[key]
        if (typeof value === 'number' && Number.isInteger(value) && value > band[key]) {
          out.push(warn('effort-band', `${key} 声明高于 band（${String(band[key])}）——实际 plan/topics 仍按 band 校验`))
        }
      }
      if (typeof effort.waves_max === 'number' && Number.isInteger(effort.waves_max) && effort.waves_max > band.waves_max) {
        out.push(warn('effort-band', `waves_max 超过 band 参考（${band.waves_max}）——warning，不拦`))
      }
    }
    if (Array.isArray(effort.allowed_depths) && new Set(effort.allowed_depths).size !== effort.allowed_depths.length) {
      out.push(red('effort-band', 'allowed_depths 有重复'))
    }
  }
  const output = asRecord(rec.output)
  if (output !== null) {
    if (Array.isArray(output.sections) && new Set(output.sections).size !== output.sections.length) {
      out.push(red('output-shape', 'sections 有重复'))
    }
    const len = asRecord(output.length)
    if (len !== null && typeof len.min === 'number' && typeof len.max === 'number' && len.min > len.max) {
      out.push(red('output-shape', 'length.min 不能大于 max'))
    }
  }
  validateApproval(out, rec, runKind)
}

function validateApproval(
  out: ProtocolFinding[],
  protocol: Record<string, unknown>,
  runKind: string | null = '',
): void {
  const status = protocol.status
  const approved = status === 'approved' || status === 'superseded'
  if (status === 'draft') {
    if (protocol.approved_at !== null) out.push(red('approval-basis', 'draft 的 approved_at 必须是 null'))
    if (protocol.approval_basis !== null) out.push(red('approval-basis', 'draft 的 approval_basis 必须是 null'))
    return
  }
  if (!approved) return
  if (protocol.approved_at === null) out.push(red('protocol-status', 'approved 必须有 approved_at'))
  if (protocol.approval_basis === null) out.push(red('approval-basis', 'approved 必须有 approval_basis'))
  const gates = asRecord(protocol.gates)
  const gateSaysQuick = gates !== null && gates.hitl1 === 'none'
  // 单文件写后纠偏传入 runKind=null 时不跨文件猜测 question.md 类型；离线审计传 '' 或实际类型仍严格核查 BUG-862。
  if (runKind === null) {
    if (gateSaysQuick && protocol.approval_basis !== 'auto') {
      out.push(red('approval-basis', 'quick（hitl1=none）必须 approval_basis=auto'))
    }
    if (!gateSaysQuick && protocol.approval_basis === 'auto') {
      out.push(red('approval-basis', '非 quick 不能 approval_basis=auto'))
    }
    return
  }
  const quick = gateSaysQuick && runKind === 'quick_factual'
  if (gateSaysQuick && !quick) {
    out.push(red(
      'approval-basis',
      `gates.hitl1=none 只允许 quick_factual run（当前 runKind=${runKind || '未知'}）——非 quick 的批准门不得被 protocol.json 自关`,
    ))
  }
  if (quick && protocol.approval_basis !== 'auto') out.push(red('approval-basis', 'quick（hitl1=none）必须 approval_basis=auto'))
  if (!quick && protocol.approval_basis === 'auto') out.push(red('approval-basis', '非 quick 不能 approval_basis=auto'))
}

/**
 * 严格 schema 校验（声明式 Zod + 跨字段语义校验；返回 findings，不抛）。
 * @param protocol - 已解析的 JSON 值。
 * @param runKind - 可选研究类型（离线审计传 `''` 或 `question.md` 类型；单文件写后检视传 `null` 跳过跨文件判型）。
 */
export function validateProtocol(protocol: unknown, runKind: string | null = ''): ProtocolFinding[] {
  const out: ProtocolFinding[] = []
  const rec = asRecord(protocol)
  if (rec === null) return [red('protocol-schema', 'protocol.json 不是对象')]
  const parsed = ProtocolSchema.safeParse(rec)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) out.push(formatProtocolZodIssue(issue, rec))
  }
  collectProtocolSemanticFindings(out, rec, runKind)
  return out
}

/** claim 级裁决是否必须跑（BUG-273）：claim_verification=off 或 critic ∉ {claim,both} → 不跑。 */
export function claimVerificationRequired(gates: unknown): boolean {
  const rec = asRecord(gates)
  if (rec === null) return false
  if (rec.claim_verification === 'off') return false
  return rec.critic === 'claim' || rec.critic === 'both'
}

/** claim 裁决策略（BUG-287）：full = claims+verdict；claims = 只要求 claims 表；none = 不要求。 */
export function claimPolicyOf(gates: unknown): 'none' | 'claims' | 'full' {
  const rec = asRecord(gates)
  if (rec !== null) {
    if (rec.claim_verification === 'off') return 'none'
    if (rec.critic === 'none' || rec.critic === 'report') return 'none'
    if (rec.critic === 'light') return 'claims'
  }
  return 'full'
}

/** 文本中最高 `protocol: vN` 的 N；缺席 → null（§Decisions 兼容最新在上/oldest-first）。 */
export function protocolVersionIn(text: unknown): number | null {
  const matches = [...textOfStrict(text).matchAll(/protocol\s*[:：]\s*v(\d+)/gi)]
  let latest: number | null = null
  for (const match of matches) {
    const value = Number(match[1])
    if (Number.isSafeInteger(value) && (latest === null || value > latest)) latest = value
  }
  return latest
}

/** 取一个 markdown 二级节（从标题行到下一个 `## `）；围栏/注释里的标题不算节。 */
export function sectionOf(text: unknown, heading: RegExp): string | null {
  const lines = maskMarkdownLines(textOfStrict(text))
  const start = lines.findIndex(line => heading.test(line))
  if (start === -1) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(line => /^##\s/.test(line))
  return (end === -1 ? rest : rest.slice(0, end)).join('\n')
}

/** 从 question.md 抽「§Decisions」里的 protocol 版本号；缺席 → null。 */
export function decisionsProtocolVersionOf(questionText: unknown): number | null {
  const section = sectionOf(questionText, /^##\s*Decisions/m)
  if (section === null) return null
  return protocolVersionIn(section)
}

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJsonValue)
  const rec = asRecord(value)
  if (rec !== null) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(rec).sort()) out[key] = sortJsonValue(rec[key])
    return out
  }
  return value
}

/** canonical JSON：key 递归排序、2 空格缩进、UTF-8、结尾一个换行、无尾随空白。 */
export function canonicalJsonString(value: unknown): string {
  return `${JSON.stringify(sortJsonValue(value), null, 2)}\n`
}

/**
 * 提取参与设计体指纹（`design_sha256`）与原地不可变判定的唯一正本字段集合。
 * 刻意将 `deviations` 置于设计体之外（支持 approved 后原地追记偏离而不触发 `[protocol-changed]`），
 * 同时保留 `version` 以绑定版本快照身份。
 */
export function designBodyOf(protocol: unknown): Record<string, unknown> | null {
  const rec = asRecord(protocol)
  if (rec === null) return null
  return {
    schema: rec.schema,
    version: rec.version,
    method: rec.method,
    source_scope: rec.source_scope,
    effort: rec.effort,
    output: rec.output,
    gates: rec.gates,
  }
}

/** 深度集合 → 投影文本（连续集合写端点区间 `L1–L3`，非连续写显式集合 `L0 / L2`，单值原样）。 */
export function depthsTextOfBand(depths: unknown): string {
  const values = new Set((Array.isArray(depths) ? depths : [])
    .map(depth => String(depth).trim().toUpperCase()))
  const ordered = DEPTHS.filter(depth => values.has(depth))
  if (ordered.length === 0) return ''
  if (ordered.length === 1) return ordered[0] ?? ''
  const indices = ordered.map(depth => DEPTHS.indexOf(depth))
  const contiguous = indices.every((value, index) => index === 0 || value === (indices[index - 1] ?? 0) + 1)
  return contiguous ? `${ordered[0] ?? ''}–${ordered.at(-1) ?? ''}` : ordered.join(' / ')
}

export type ProtocolProjectionAdjustment =
  | string
  | { readonly what: string; readonly owner?: string; readonly role?: string; readonly lens?: string }

export interface ProtocolProjectionInput {
  readonly version: number
  readonly status: string
  readonly created: string
  readonly approved_at?: string | null
  readonly method: {
    readonly id: string
    readonly adjustments?: readonly ProtocolProjectionAdjustment[]
  }
  readonly source_scope: {
    readonly families: readonly string[]
    readonly recency?: string | null
    readonly language: readonly string[]
    readonly authority: string
  }
  readonly effort: {
    readonly band: string
    readonly nodes_max: number
    readonly cells_max: number
    readonly allowed_depths: readonly string[]
  }
  readonly output: {
    readonly shape: string
    readonly sections: readonly string[]
    readonly audience: string
    readonly format: string
  }
}

const BAND_LABEL_LOOKUP: ReadonlyMap<string, string> = new Map(Object.entries(BAND_LABELS))

function projectionAdjustmentText(item: ProtocolProjectionAdjustment): string {
  return isNonEmptyString(item) ? item : `${item.what}${item.owner ? `（${item.owner}）` : ''}`
}

/** 渲染 `question.md` 的标准 5 行 `## Protocol（本次研究设计，vN）` 投影节（单一正本）。 */
export function formatProtocolProjectionSection(protocol: ProtocolProjectionInput): string {
  const adjustments = protocol.method.adjustments ?? []
  const method = adjustments.length > 0
    ? `${protocol.method.id}（主）+ ${adjustments.map(projectionAdjustmentText).join('；')}`
    : protocol.method.id
  const families = protocol.source_scope.families.join(' + ')
  const recency = protocol.source_scope.recency ?? '不限'
  const language = protocol.source_scope.language.join('/')
  const bandLabel = BAND_LABEL_LOOKUP.get(protocol.effort.band) ?? protocol.effort.band
  const band = `${bandLabel}（≤${protocol.effort.nodes_max} 节点 / ≤${protocol.effort.cells_max} cells / ${depthsTextOfBand(protocol.effort.allowed_depths)}）`
  const output = `${protocol.output.shape}；sections = ${protocol.output.sections.join(' / ')}；audience = ${protocol.output.audience}；${protocol.output.format}`
  const when = protocol.approved_at ?? protocol.created
  return [
    `## Protocol（本次研究设计，v${protocol.version}）`,
    '',
    `- 方法：${method}；四字段见 §研究方法`,
    `- 来源：${families}；${recency}；${language}；${protocol.source_scope.authority}`,
    `- 投入：${band}`,
    `- 输出：${output}`,
    `- 版本：protocol: v${protocol.version}（${protocol.status} ${when}）；全文 = protocol.json / plan.md`,
  ].join('\n')
}

function findRealHeadingRange(lines: readonly string[], headingRe: RegExp): { start: number; end: number } | null {
  const masked = maskMarkdownLines(lines.join('\n'))
  const start = masked.findIndex(line => headingRe.test(line))
  if (start === -1) return null
  let end = lines.length
  for (let i = start + 1; i < masked.length; i += 1) {
    if (/^##\s/.test(masked[i] ?? '')) {
      end = i
      break
    }
  }
  return { start, end }
}

/**
 * 幂等同步 `question.md` 的 `## Protocol` 投影节，并按需向 `## Decisions` 尾部追加一条拍板记录。
 * 标题识别基于 `maskMarkdownLines`，不会把代码围栏示例误认为真实章节边界。
 */
export function syncQuestionProtocolSection(
  questionText: string,
  projectionMarkdown: string,
  decisionBullet?: string | null,
): string {
  const eol = questionText.includes('\r\n') ? '\r\n' : '\n'
  const lines = questionText.replace(/\r\n/g, '\n').split('\n')
  const projLines = projectionMarkdown.replace(/\r\n/g, '\n').trimEnd().split('\n')

  const existing = findRealHeadingRange(lines, /^##\s*Protocol\b/i)
  if (existing !== null) {
    lines.splice(existing.start, existing.end - existing.start, ...projLines, '')
  } else {
    const insertBefore = findRealHeadingRange(lines, /^##\s*HITL1\s+Alignment\s+Snapshot\b/i)
      ?? findRealHeadingRange(lines, /^##\s*Decisions\b/i)
    if (insertBefore !== null) {
      lines.splice(insertBefore.start, 0, ...projLines, '')
    } else {
      while (lines.length > 0 && lines.at(-1)?.trim() === '') lines.pop()
      lines.push('', ...projLines, '')
    }
  }

  const bullet = typeof decisionBullet === 'string' ? decisionBullet.trim() : ''
  if (bullet !== '') {
    const decRange = findRealHeadingRange(lines, /^##\s*Decisions\b/i)
    if (decRange !== null) {
      const sectionLines = lines.slice(decRange.start + 1, decRange.end)
      if (!sectionLines.some(line => line.trim() === bullet)) {
        let insertAt = decRange.end
        while (insertAt > decRange.start + 1 && (lines[insertAt - 1] ?? '').trim() === '') insertAt -= 1
        lines.splice(insertAt, 0, bullet)
      }
    } else {
      while (lines.length > 0 && lines.at(-1)?.trim() === '') lines.pop()
      lines.push('', '## Decisions（append-only，尾部追加）', '', bullet, '')
    }
  }

  const out = `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`
  return eol === '\r\n' ? out.replace(/\n/g, '\r\n') : out
}
