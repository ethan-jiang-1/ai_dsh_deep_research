import { createHash } from 'node:crypto'
// protocol-audit-core.ts — Protocol 的**bundle 级判据**：effort 合同 / §Protocol 投影 / 批准链 /
// plan 引用 / audit hash / 版本快照 + 投影与卡文。无 IO；schema 半在 protocol-core.ts。
//
// 为什么拆：schema 校验与 bundle 审计是两个消费面（校验器 vs gate），同文件会越过 checks/lib 的
// 单文件行数上限；拆开后 protocol-core 只答「JSON 形状对不对」，本件只答「bundle 的设计合同齐不齐」。

import { planIndex, isActivePlanNode } from '../../../packages/deep-research-pack/src/lib/plan/plan-index.ts'
import { foldLibrary } from '../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import { strategyOf } from './strategy-core.ts'
import { isRecord, textOf } from '../shared/unknown-readers.ts'
import {
  BAND_LABELS,
  BAND_TABLE,
  DEPTHS,
  PROTOCOL_CONTRACT_DATE,
  SHAPE_LABELS,
  auditFingerprintLinePresent,
  auditHashOf,
  canonicalize,
  decisionsProtocolVersionOf,
  depthsOfText,
  depthsTextOf,
  designSha256,
  headerBlockOf,
  lensScanOf,
  methodAdoptedOf,
  methodNameMatches,
  preContractByDelivery,
  protocolVersionIn,
  sectionOf,
  validateProtocol,
  waveCountOf,
} from './protocol-core.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'

/** 看起来像 protocol-audit 报告（而非 evidence audit）：缺指纹行才按「被删/被改」判红。 */
const looksLikeProtocolAudit = (text: string): boolean => /design_sha256|protocol[\s-]*audit/i.test(text)

/** 审计发现：`code` 稳定标识、`level` 红/警告、`message` 人读报因。 */
export interface ProtocolFinding {
  code: string
  /** `red` / `warning`（`protocol-core.validateProtocol` 的发现同族，文案面按字符串消费）。 */
  level: string
  message: string
}

/** 一条方法调整：纯字符串或结构化对象（`what` 必填；`owner` 可选）。 */
export type ProtocolAdjustment = string | { readonly what: string; readonly owner?: string }

/** 协议方法段。 */
export interface ProtocolMethodDoc {
  id: string
  kind?: string
  library_name?: string | null
  library_fields_sha256?: string | null
  fields?: Readonly<Record<string, string>>
  adjustments?: readonly ProtocolAdjustment[]
}

/** 协议来源范围段。 */
export interface ProtocolSourceScopeDoc {
  families: readonly string[]
  domains?: readonly string[]
  exclude_domains?: readonly string[]
  recency?: string | null
  language: readonly string[]
  authority: string
}

/** 协议投入段（`band` 只作字符串消费：枚举校验正本在 protocol-core）。 */
export interface ProtocolEffortDoc {
  band: string
  band_v?: number
  nodes_max: number
  cells_max: number
  waves_max: number
  allowed_depths: readonly string[]
}

/** 协议输出段。 */
export interface ProtocolOutputDoc {
  shape: string
  sections: readonly string[]
  length?: { min?: number; max?: number; unit?: string } | null
  format: string
  audience: string
}

/** 协议门禁段（对象字面量类型：可整体透传给只收 `Record<string, unknown>` 的策略派生）。 */
export type ProtocolGatesDoc = {
  hitl1?: string
  hitl2?: string
  evidence_threshold?: string
  critic?: string
  claim_verification?: string
}

/** 协议文档（bundle 内 protocol.json 的消费视图；schema 校验正本 = protocol-core.validateProtocol）。 */
export interface ProtocolDoc {
  version: number
  status: string
  created: string
  approved_at?: string | null
  approval_basis?: string | null
  method: ProtocolMethodDoc
  source_scope: ProtocolSourceScopeDoc
  effort: ProtocolEffortDoc
  output: ProtocolOutputDoc
  gates: ProtocolGatesDoc
  deviations?: readonly unknown[]
}

/** 历史版本快照条目（`present` = protocol/vN.json 在场；`value` = 解析结果）。 */
export interface ProtocolSnapshotEntry {
  version: number
  present?: boolean
  value?: unknown
}

/** 一条证据卡引用（`quality` = frontmatter 的等级字母；空串 = 未标）。 */
export interface EvidenceCardRef {
  file: string
  quality?: string
}

/** 方法库条目（`foldLibrary` 解析产物，四字段非空子集）。 */
export interface MethodLibraryEntry {
  name: string
  fields: Record<string, string>
}

/** `evaluateBundle` 入参（bundle 级判据的全部输入面；缺席字段按「没有」处理）。 */
export interface EvaluateBundleInput {
  protocol?: ProtocolDoc | null
  questionText?: string
  planText?: string
  topicsText?: string
  auditText?: string
  finalText?: string
  evidences?: readonly EvidenceCardRef[]
  criticalEvidence?: readonly string[] | null
  failOnUnscopedThreshold?: boolean
  methodLibraryEntry?: MethodLibraryEntry | null | undefined
  runKind?: string
  hasSnapshot?: boolean
  snapshot?: unknown
  snapshots?: readonly ProtocolSnapshotEntry[] | null
  legacy?: boolean
}

/** `requiredByProtocolContract` 入参。 */
export interface ProtocolContractInput {
  hasRunMd?: boolean
  epoch?: string | null | undefined
  acceptedAt?: string | null | undefined
  forced?: boolean
}

/** `cardLinesOf` / `cardTextOf` 入参。 */
export interface CardLinesInput {
  protocol: ProtocolDoc
  question: string
  decision: string
  authorizedWave?: unknown
}

/** `methodLibraryEntryOf` 入参。 */
export interface MethodLibraryLookupInput {
  protocol: ProtocolDoc | null | undefined
  libraryText: string
  found: boolean
}

const red = (code: string, message: string): ProtocolFinding => ({ code, level: 'red', message })
const warn = (code: string, message: string): ProtocolFinding => ({ code, level: 'warning', message })
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string')

/** 档位 → 预算（schema 已校验 band；未命中 = undefined，由 `?.` 兜底）。 */
interface BandBudget {
  readonly nodes_max: number
  readonly cells_max: number
}
const BAND_BUDGETS = new Map<string, BandBudget>(Object.entries(BAND_TABLE))
const BAND_LABEL_OF = new Map<string, string>(Object.entries(BAND_LABELS))
const SHAPE_LABEL_OF = new Map<string, string>(Object.entries(SHAPE_LABELS))

/** 是否要求本 bundle 带 protocol.json（CLI 与测试共用这一份）：
 *  `forced` 强制；无 run.md = 旧 bundle；交付回执早于契约落地时刻 = legacy（同日早场，BUG-052）；
 *  其余按 epoch 日期；无 acceptedAt 可依 → 从严（不许同日全豁免）。 */
/** protocol.output.sections → final 的中文 H2 映射与语义别名（单一正本；未列出的 section 用原名）。 */
export const FINAL_SECTION_OF: Readonly<Record<string, string>> = Object.freeze({
  decision: '决策摘要',
  options: '备选与取舍',
  criteria: '关键依据',
  tradeoffs: '备选与取舍',
  risks: '目前不能判断',
  coverage: '覆盖与不可判',
})
const FINAL_SECTION_ALIASES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  decision: ['决策摘要', '判决', '核心结论', '结论'],
  options: ['备选与取舍', '方案对比', '方案与取舍'],
  criteria: ['关键依据', '判断依据'],
  tradeoffs: ['备选与取舍', '取舍'],
  risks: ['目前不能判断', '风险', '落地与风险', '落地条件与风险'],
  coverage: ['覆盖与不可判', '覆盖', '覆盖与盲区'],
})
const normHeading = (h: string): string => h.trim()
  .replace(/^(?:§\s*)?\d+(?:\.\d+)*[.、:：\s]+/, '')
  .replace(/[（(][^）)]*[）)]\s*$/, '')
  .trim().toLowerCase()

export function requiredByProtocolContract({
  hasRunMd = true,
  epoch = null,
  acceptedAt = null,
  schemaPresent = false,
  forced = false,
}: ProtocolContractInput & { readonly schemaPresent?: boolean } = {}): boolean {
  if (forced) return true
  if (!hasRunMd) return false
  // 整数契约（schema 在场）即现行契约：created 日期回拨不得把它降级为 legacy（2026-12-14 复盘）。
  if (schemaPresent) return true
  if (preContractByDelivery({ acceptedAt }) === true) return false
  return typeof epoch === 'string' && epoch !== '' && epoch >= PROTOCOL_CONTRACT_DATE
}

/** bundle 级判据：schema + effort 合同 + 投影 + 批准链 + plan 引用 + audit/hash + 快照。 */
export function evaluateBundle(input: EvaluateBundleInput): ProtocolFinding[] {
  const {
    protocol = null,
    questionText = '',
    planText = '',
    topicsText = '',
    auditText = '',
    finalText = '',
    evidences = [],
    criticalEvidence = null,
    failOnUnscopedThreshold = false,
    methodLibraryEntry,
    runKind = '',
    hasSnapshot = false,
    snapshot = null,
    snapshots = null,
    legacy = false,
  } = input
  // `methodLibraryEntry` 的三态是判据本体（BUG-403）：**未提供** = 调用方不判方法库（null）；
  // **显式 undefined** = 候选路径上没有方法库文件（BUG-307 红）；null = 文件在场但无此条目（BUG-276 红）。
  // 解构默认值会把「显式传 undefined」吞成 null——按属性在场性区分。
  const libraryEntry = Object.prototype.hasOwnProperty.call(input, 'methodLibraryEntry') ? methodLibraryEntry : null
  if (legacy) return [warn('legacy-not-applicable', '契约日前 / 旧 bundle：不判 Protocol')]
  if (protocol === null) return [red('no-protocol', '契约日后缺 protocol.json')]
  const shape = validateProtocol(protocol, runKind)
  if (shape.some(item => item.level === 'red')) return shape
  return [
    ...shape,
    ...checkEffortContract(protocol, planText, topicsText),
    ...checkProjection(protocol, questionText),
    ...checkFinalSections(protocol, finalText),
    ...checkEvidenceThreshold(protocol, evidences, runKind, criticalEvidence, { failOnUnscoped: failOnUnscopedThreshold }),
    ...checkOutputLength(protocol, finalText, runKind),
    ...checkMethodLibrary(protocol, libraryEntry),
    ...checkStrategy(protocol, planText, topicsText),
    ...checkProtocolStatus(protocol, questionText, runKind),
    ...checkPlanRef(protocol, planText),
    ...checkAudit(protocol, auditText, hasSnapshot, snapshot, snapshots),
  ]
}

/** BUG-862：协议是否声明按方法库条目解析；对未通过 schema 的 protocol（如 `{}`）安全返回 false，
 *  供 protocol-audit CLI 在 validateProtocol 之前用，避免直接解引用 protocol.method.kind 抛 TypeError。 */
export function declaresLibraryMethodOf(protocol: unknown): boolean {
  if (!isRecord(protocol)) return false
  const method = protocol.method
  if (!isRecord(method)) return false
  return method.kind === 'library' || (method.library_name !== null && method.library_name !== undefined)
}

function checkEffortContract(protocol: ProtocolDoc, planText: string, topicsText: string): ProtocolFinding[] {
  const out: ProtocolFinding[] = []
  const index = planIndex(planText)
  const band = BAND_BUDGETS.get(protocol.effort.band)
  const top = index.topLevel.length
  const nodeCeiling = Math.min(protocol.effort.nodes_max, band?.nodes_max ?? protocol.effort.nodes_max)
  if (top > nodeCeiling) {
    out.push(red('effort-contract', `plan 顶层节点 ${top} > 上限 ${nodeCeiling}（protocol ${protocol.effort.nodes_max} / band ${band?.nodes_max ?? '—'}）`))
  }
  const badDepths: string[] = []
  for (const node of index.nodes.filter(isActivePlanNode)) {
    const depth = (node.depth ?? '').trim().toUpperCase()
    if (depth === '') continue
    if (!DEPTHS.includes(depth) || !protocol.effort.allowed_depths.includes(depth)) badDepths.push(`${node.id}:${node.depth}`)
  }
  if (badDepths.length > 0) {
    out.push(red('effort-contract', `plan depth 越带（${protocol.effort.allowed_depths.join(',')}）：${badDepths.join(', ')}`))
  }
  const lensScan = lensScanOf(topicsText)
  for (const line of lensScan.unparsable) {
    out.push(red('cells-unparseable', `topics lens 行读不出 [ids]：${line.slice(0, 120)}`))
  }
  const cells = lensScan.cells
  const cellCeiling = Math.min(protocol.effort.cells_max, band?.cells_max ?? protocol.effort.cells_max)
  if (cells > cellCeiling) {
    out.push(red('effort-contract', `topics lens 总数 ${cells} > 上限 ${cellCeiling}（protocol ${protocol.effort.cells_max} / band ${band?.cells_max ?? '—'}）`))
  }
  const waves = waveCountOf(index)
  if (waves === null) {
    out.push(red('plan-cycle', 'plan 依赖图有环，不可执行——审查回边用版本化节点（repair-rN / review-rN），重编号不能解环'))
  } else if (waves > protocol.effort.waves_max) {
    const waived = Array.isArray(protocol.deviations) && protocol.deviations.some(d => isRecord(d) && typeof d.dimension === 'string' && /effort\.waves_max/.test(d.dimension))
    if (waived) out.push(warn('effort-contract', `Wave 层数 ${waves} > waves_max ${protocol.effort.waves_max}（deviations 已显式批准）`))
    else out.push(red('effort-contract', `Wave 层数 ${waves} > waves_max ${protocol.effort.waves_max}——超预算需 protocol.deviations 显式批准（BUG-278）`))
  }
  return out
}

/** §Protocol 一行字段的值；行缺席或只有空白 → null（「没有」与「为空」同一判定，不折叠成通过）。 */
function projectionLineOf(section: string, label: string): string | null {
  const value = new RegExp(`^-\\s*${label}\\s*[:：]\\s*(.*)$`, 'm').exec(section)?.[1]?.trim() ?? ''
  return value === '' ? null : value
}

/** §Protocol 里可核的数字/枚举：投入节点/cells/深度、来源 families、输出 sections。
 *  行缺席 = warning（v1 兼容；旧 bundle 不整片变红），行在但值漂移 = red——缺席不再被
 *  `?? ''` + `if (line !== '')` 静默折叠（BUG-049 的失败类）。 */
function checkProjectionDetails(protocol: ProtocolDoc, section: string): ProtocolFinding[] {
  const out: ProtocolFinding[] = []
  const bandLine = projectionLineOf(section, '投入')
  if (bandLine === null) {
    out.push(warn('projection-effort-missing', '§Protocol 缺「- 投入：」行——节点 / cells / 深度无从对账（v1 兼容：warning）'))
  } else {
    // 单位写法宽容（`≤10 顶层节点`、`12 nodes`、`8 cells`），但行在场却读不出 = 红：
    // 解析失败不得退化成「跳过」（BUG-056；与 depthsOfText === null → 红同档）。
    const nodes = /(?:≤\s*)?(\d+)\s*(?:顶层\s*)?(?:节点|nodes?)/i.exec(bandLine)
    const cells = /(?:≤\s*)?(\d+)\s*(?:cells?|格)/i.exec(bandLine)
    if (nodes === null || cells === null) {
      out.push(red('projection-number-unparseable', `§Protocol 投入行读不出节点/cells 上限（行在但不可机检）：${bandLine.slice(0, 80)}`))
    } else {
      // 投入是声明上限：投影低于 JSON = 更紧的承诺，允许；高于 JSON = 假声明，红。
      if (Number(nodes[1]) > protocol.effort.nodes_max) {
        out.push(red('projection-number', `§Protocol 投入节点 ${nodes[1]} > JSON nodes_max ${protocol.effort.nodes_max}`))
      }
      if (Number(cells[1]) > protocol.effort.cells_max) {
        out.push(red('projection-number', `§Protocol 投入 cells ${cells[1]} > JSON cells_max ${protocol.effort.cells_max}`))
      }
    }
    const depths = depthsOfText(bandLine)
    if (depths === null) {
      out.push(red('projection-number', '§Protocol 投入行读不出深度集合（模板要求 Lx–Ly；单值 / 非连续写 Lx / Ly）'))
    } else {
      const expected = new Set<string>(protocol.effort.allowed_depths)
      const mismatch = [...depths].some(depth => !expected.has(depth))
        || [...expected].some(depth => !depths.has(depth))
      if (mismatch) {
        out.push(red('projection-number', `§Protocol 投入深度 ${[...depths].join(',')} ≠ JSON allowed_depths ${protocol.effort.allowed_depths.join(',')}`))
      }
    }
  }
  const sourceLine = projectionLineOf(section, '来源')
  if (sourceLine === null) {
    out.push(warn('projection-source-missing', '§Protocol 缺「- 来源：」行——source families 无从对账（v1 兼容：warning）'))
  } else {
    const lower = sourceLine.toLowerCase()
    for (const family of protocol.source_scope.families) {
      if (!lower.includes(family.toLowerCase())) out.push(red('projection-source', `§Protocol 来源缺 family ${family}`))
    }
  }
  const outputLine = projectionLineOf(section, '输出')
  if (outputLine === null) {
    out.push(warn('projection-output-missing', '§Protocol 缺「- 输出：」行——output.sections 无从对账（v1 兼容：warning）'))
  } else {
    // `sections = …` 与 `sections: …` 都接受；行在场却读不出 sections = 红（BUG-056）。
    const sectionList = /sections\s*[=:：]\s*([^；;\n]+)/i.exec(outputLine)?.[1]
    if (sectionList === undefined) {
      out.push(red('projection-output-unparseable', `§Protocol 输出行读不出 sections（行在但不可机检）：${outputLine.slice(0, 80)}`))
    } else {
      const lower = sectionList.toLowerCase()
      for (const name of protocol.output.sections) {
        if (!lower.includes(name.toLowerCase())) out.push(red('projection-output', `§Protocol 输出缺 section ${name}`))
      }
    }
  }
  return out
}

function checkProjection(protocol: ProtocolDoc, questionText: string): ProtocolFinding[] {
  const out: ProtocolFinding[] = []
  const section = sectionOf(questionText, /^##\s*Protocol/m)
  if (section === null) return [red('projection', 'question.md 缺 §Protocol 投影')]
  if (protocolVersionIn(section) !== protocol.version) out.push(red('projection', '§Protocol 的 protocol: vN 与 JSON 不一致'))
  if (!section.includes(protocol.method.id)) out.push(red('projection', '§Protocol 缺方法名（method.id）'))
  const bandLabel = BAND_LABEL_OF.get(protocol.effort.band) ?? protocol.effort.band
  if (!section.includes(bandLabel)) out.push(red('projection', '§Protocol 缺档位（band 中文标签）'))
  if (!section.includes(protocol.output.shape)) out.push(red('projection', '§Protocol 缺 output.shape'))
  if (!section.includes('protocol.json')) out.push(red('projection', '§Protocol 缺 protocol.json 指针'))
  out.push(...checkProjectionDetails(protocol, section))
  const adopted = methodAdoptedOf(questionText)
  if (adopted === null) out.push(red('method-consistency', 'question.md §研究方法 缺「- 采用:」行'))
  else if (!methodNameMatches(adopted, protocol.method.id)) {
    out.push(red('method-consistency', `§研究方法「采用」与 method.id 不一致：${adopted}`))
  }
  return out
}

/** plan 头的派生策略行：v1 缺 = warning（旧 bundle 兼容），在场但与派生值不一致 = red；
 *  预算字段存在但不可机检 = red（fail-loud：散文预算不得静默跳过）。
 *  通道缺席 = warning（与 worker/预算缺席对称）；声明 workflow 但 plan 无 Wave 拓扑 = red
 *  （null 不得同时被当作「没有拓扑」与「无需对账」，BUG-050 的失败类）。 */
function checkStrategy(protocol: ProtocolDoc, planText: string, topicsText: string): ProtocolFinding[] {
  // 「头」= 首个 `##` 之前；正文 `## 备注` 里的同形列表项不能冒充派生行（BUG-053）。
  const line = /^>?\s*-\s*策略\s*[:：]\s*(.+)$/m.exec(headerBlockOf(planText))?.[1]
  if (line === undefined) return [warn('strategy-missing', 'plan 头缺「- 策略:」派生行（v1 只警告）')]
  const expected = strategyOf({ protocol, planText, topicsText })
  if (expected === null) return []
  const out: ProtocolFinding[] = []
  const channelRaw = /通道\s*=\s*([a-z]+)/i.exec(line)?.[1]?.toLowerCase()
  if (channelRaw === undefined) {
    out.push(warn('strategy-channel-missing', '策略行缺 通道=（team/spawn/workflow；缺席时按 plan 文本猜派生值，读者无从复核）'))
  } else if (!['team', 'spawn', 'workflow'].includes(channelRaw)) {
    out.push(red('strategy-mismatch', `策略行通道 ${channelRaw} 不在 team/spawn/workflow`))
  }
  // 对账用「声明优先、缺席用派生」的通道；派生值仅作缺席时的兜底，且上面已告警。
  const channel = channelRaw ?? expected.orchestration.channel
  if (channel === 'workflow' && expected.orchestration.workers.wave === null) {
    out.push(red('strategy-workflow-without-wave', '策略行声明 workflow 但 plan 无「## Wave 执行」拓扑（不可执行；worker 无从落实）'))
  }
  const workerRaw = /worker\s*=\s*([^；;\n]+)/.exec(line)?.[1]?.trim()
  // workflow 分支的期望值是 research-wave 而不是 workers.wave：拓扑缺席已由上一支判红，
  // 这里不能再用 null 当「跳过对账」的哨兵（否则 worker 写什么都绿）。
  const expectedWorker = channel === 'workflow' ? 'research-wave' : expected.orchestration.workers.oneShot
  // 角色名由 plan 拥有（事实源 = presets/），这里只比较 research-* profile id；非 research-*
  // 视为显式角色选择（策略行模板允许 `<research-worker|research-wave|角色>`）。
  const workerToken = workerRaw === undefined ? undefined : /^([a-z][a-z-]*)/i.exec(workerRaw)?.[1]
  if (workerRaw === undefined) {
    out.push(warn('strategy-worker-missing', '策略行缺 worker=（research-worker / research-wave / 角色）'))
  } else if (workerToken !== undefined && workerToken.toLowerCase().startsWith('research-')
    && workerToken.toLowerCase() !== expectedWorker) {
    out.push(red('strategy-mismatch', `策略行 worker ${workerToken} ≠ 派生 ${expectedWorker}`))
  }
  const budgetRaw = /预算\s*=\s*([^；;\n]+)/.exec(line)?.[1]?.trim()
  if (budgetRaw === undefined) {
    out.push(warn('strategy-budget-missing', '策略行缺 预算=<nodes_max>/<cells_max>/<depths>（投影不完整）'))
  } else {
    // 宽容读取模型常见写法（`≤4 节点 / ≤2 cells`、`nodes 12/cells 12`），但解析不了必须红：
    // 静默跳过 = 投影不可机检（2026-11-11 pilot 实测的 fail-open）。
    const budget = /^\s*(?:≤\s*)?(?:(?:nodes?|节点)\s*)?(\d+)\s*(?:节点|nodes?)?\s*\/\s*(?:≤\s*)?(?:(?:cells?|格)\s*)?(\d+)/.exec(budgetRaw)
    if (budget === null) {
      out.push(red('strategy-budget-unparseable', `策略行预算「${budgetRaw}」读不出 <nodes_max>/<cells_max>（不可静默跳过）`))
    } else if (Number(budget[1]) !== protocol.effort.nodes_max || Number(budget[2]) !== protocol.effort.cells_max) {
      out.push(red('strategy-mismatch', `策略行预算 ${budget[1]}/${budget[2]} ≠ JSON ${protocol.effort.nodes_max}/${protocol.effort.cells_max}`))
    }
  }
  return out
}

function checkProtocolStatus(protocol: ProtocolDoc, questionText: string, runKind = ''): ProtocolFinding[] {
  const out: ProtocolFinding[] = []
  // BUG-862：quick 豁免同样以 question 的 runKind 为准，不以 protocol.gates 的自述为准。
  const quick = protocol.gates.hitl1 === 'none' && runKind === 'quick_factual'
  if (protocol.status !== 'approved') {
    out.push(red('protocol-status', `status 必须是 approved（当前 ${protocol.status}）`))
    return out
  }
  if (quick) {
    if (protocol.approval_basis !== 'auto') out.push(red('approval-basis', 'quick 必须 approval_basis=auto'))
    return out
  }
  if (protocol.approval_basis !== 'card' && protocol.approval_basis !== 'revision') {
    out.push(red('approval-basis', '非 quick 的 approval_basis 必须是 card 或 revision'))
  }
  const decided = decisionsProtocolVersionOf(questionText)
  if (decided !== protocol.version) {
    out.push(red('protocol-status', `§Decisions 的 protocol: vN 与 JSON 不一致（Decisions=${decided ?? '缺'}）`))
  }
  return out
}

function checkPlanRef(protocol: ProtocolDoc, planText: string): ProtocolFinding[] {
  // plan.md 缺席不在这里判：交付件在场门归 schema-scan（必备件清单含 plan.md）——本函数只对
  // 「在场 plan 的版本头」对账；缺席静默是分工，不是漏洞（BUG-049 顺带核对结论）。
  if (planText.trim() === '') return []
  // 「头」= 首个 `##` 之前：正文提及 `protocol: vN` 不能冒充头版本行（BUG-053）。
  const version = protocolVersionIn(headerBlockOf(planText))
  if (version === null) return [red('plan-ref', 'plan.md 缺 protocol: vN 头')]
  if (version !== protocol.version) return [red('plan-ref', `plan.md 的 protocol: v${version} 与 JSON v${protocol.version} 不一致`)]
  return []
}

function checkAudit(
  protocol: ProtocolDoc,
  auditText: string,
  hasSnapshot: boolean,
  snapshot: unknown,
  snapshots: readonly ProtocolSnapshotEntry[] | null = null,
): ProtocolFinding[] {
  const out: ProtocolFinding[] = []
  if (protocol.version > 1) {
    // 版本链 = 1..version-1 的**每一跳**（BUG-171；BUG-153 只补了 v-1 的内容校验）。
    // 新调用方传 snapshots = [{ version, present, value }]；旧的单 snapshot 入参仍可用，
    // 但只会覆盖 v-1——缺的早期版本按 missing 红，不静默跳过。
    const chain: readonly ProtocolSnapshotEntry[] = snapshots !== null && snapshots.length > 0
      ? snapshots.filter(entry => Number.isInteger(entry.version))
      : [{ version: protocol.version - 1, present: hasSnapshot, value: snapshot }]
    const seen = new Set<number>()
    for (const entry of chain) {
      const k = entry.version
      if (k < 1 || k >= protocol.version) continue
      seen.add(k)
      if (entry.present !== true) {
        out.push(red('protocol-snapshot', `version=${protocol.version} 但缺 protocol/v${k}.json 快照`))
        continue
      }
      const value = entry.value
      if (!isRecord(value)) {
        out.push(red('protocol-snapshot', `protocol/v${k}.json 不可解析或不是对象`))
        continue
      }
      // 历史快照的 deviations 等字段可能按旧 schema 自由书写——不套当前严格校验；
      // 只校验「是完整协议文档」的最小结构（BUG-153：{} / 缺字段仍红）。
      const missing = ['schema', 'version', 'status', 'created', 'method', 'source_scope', 'effort', 'output', 'gates', 'deviations']
        .filter(key => value[key] === undefined || value[key] === null)
      if (missing.length > 0) {
        out.push(red('protocol-snapshot', `protocol/v${k}.json 缺协议字段：${missing.join(',')}`))
        continue
      }
      if (value.version !== k) {
        out.push(red('protocol-snapshot', `快照 version=${String(value.version)}，期望 ${k}`))
        continue
      }
      const priorHash = auditHashOf(auditText, k)
      if (priorHash === null) {
        if (auditFingerprintLinePresent(auditText, k)) {
          out.push(red('protocol-fingerprint', `protocol-audit.md 的 v${k} 指纹行不可解析或冲突（hash 形状被改坏或重复）——设计链不可核`))
        } else if (looksLikeProtocolAudit(textOf(auditText))) {
          out.push(red('protocol-fingerprint-missing', `protocol-audit.md 在场但 v${k} 指纹行缺席——删 audit.md 后 --write 重建`))
        } else {
          out.push(red('audit-missing', `protocol/v${k}.json 快照在场但 protocol-audit.md 缺席或无 v${k} 行——设计链指纹丢失（BUG-1184）`))
        }
      } else if (priorHash !== designSha256(value)) {
        out.push(red('protocol-snapshot', `v${k} 的 design_sha256 与快照内容不一致`))
      }
    }
    for (let k = 1; k < protocol.version; k += 1) {
      if (!seen.has(k)) out.push(red('protocol-snapshot', `version=${protocol.version} 但缺 protocol/v${k}.json 快照`))
    }
  }
  const hash = auditHashOf(auditText, protocol.version)
  if (hash === null) {
    if (auditFingerprintLinePresent(auditText, protocol.version)) {
      out.push(red('protocol-fingerprint', `protocol-audit.md 的 v${protocol.version} 指纹行不可解析（hash 形状被改坏）——设计链不可核`))
    } else if (looksLikeProtocolAudit(textOf(auditText))) {
      out.push(red('protocol-fingerprint-missing', `protocol-audit.md 在场但 v${protocol.version} 指纹行缺席——删 audit.md 后 --write 重建`))
    } else {
      out.push(warn('audit-missing', `protocol-audit.md 无 v${protocol.version} 行（首次 --write 可补）`))
    }
  } else if (hash !== designSha256(protocol)) {
    out.push(red('protocol-changed', `v${protocol.version} 的 design_sha256 与当前 body 不一致`))
  }
  return out
}

const adjustmentText = (item: ProtocolAdjustment): string =>
  (isNonEmptyString(item) ? item : `${item.what}${item.owner ? `（${item.owner}）` : ''}`)

/** §Protocol 投影（question.md）：4 字段行 + 版本 + 指针。 */
export function projectionOf(protocol: ProtocolDoc): string {
  const method = isStringArray(protocol.method.adjustments) && protocol.method.adjustments.length > 0
    ? `${protocol.method.id}（主）+ ${protocol.method.adjustments.map(adjustmentText).join('；')}`
    : protocol.method.id
  const families = protocol.source_scope.families.join(' + ')
  const recency = protocol.source_scope.recency ?? '不限'
  const language = protocol.source_scope.language.join('/')
  const bandLabel = BAND_LABEL_OF.get(protocol.effort.band) ?? protocol.effort.band
  const band = `${bandLabel}（≤${protocol.effort.nodes_max} 节点 / ≤${protocol.effort.cells_max} cells / ${depthsTextOf(protocol.effort.allowed_depths)}）`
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

/**
 * 卡文（HITL1，既有文本面；≤200 字的模板证明用）。Lead 按 skill 手写，本函数只供测试/以后投影消费；
 * `question`/`decision` 是 run 语境的自由文本，`authorizedWave` 仅脚本层时传。
 */
export function cardLinesOf({ protocol, question, decision, authorizedWave = null }: CardLinesInput): string[] {
  const adjustments: readonly ProtocolAdjustment[] = protocol.method.adjustments ?? []
  const method = adjustments.length > 0
    ? `${protocol.method.id}+${adjustments.map(item => (isNonEmptyString(item) ? item : item.what).split(/[：:]/)[0]).join('+')}`
    : protocol.method.id
  const recency = protocol.source_scope.recency ?? '不限'
  const lines = [
    `问题：${question}`,
    `方法/来源：${method}；${protocol.source_scope.families.join('+')}，${recency}，${protocol.source_scope.language.join('/')}`,
    `投入/输出：${BAND_LABEL_OF.get(protocol.effort.band) ?? protocol.effort.band} ≤${protocol.effort.nodes_max} 节点；${SHAPE_LABEL_OF.get(protocol.output.shape) ?? protocol.output.shape}（${protocol.output.audience}）`,
    `决定：${decision}`,
  ]
  if (authorizedWave !== null && authorizedWave !== undefined) {
    lines.push(`授权：${typeof authorizedWave === 'string' ? authorizedWave : JSON.stringify(authorizedWave)}`)
  }
  lines.push('全文=protocol.json/plan.md（改哪项在修订里说）')
  return lines
}

/** 卡文全文（\n 连接）。 */
export function cardTextOf(options: CardLinesInput): string {
  return cardLinesOf(options).join('\n')
}

/** final 的 H2 集合必须覆盖 protocol.output.sections（BUG-255 / BUG-484 / BUG-489；中文报告自定义英文 slug 在剩余中文 H2 数足够时降级 warning 交由 critic 核验）。 */
export function checkFinalSections(protocol: ProtocolDoc, finalText: string): ProtocolFinding[] {
  // 空串 = final.md 缺席（由交付门判；见 protocol-core.spec.ts BUG-255）；仅空白字符视为损坏空稿（BUG-1183）。
  if (finalText === '') return []
  const isNegatedHeading = (h: string): boolean =>
    /(?:不包含|不含|暂不包含|暂不含|未包含|缺少|缺失|跳过|无|没有|略去|删除|省略|不涉及|不适用)/u.test(h)
  // BUG-892：围栏/缩进代码里的 `## 决策摘要` 不是 final 的 H2 节；BUG-1183：仅空白 final 不得静默通过。
  const rawHeadings = finalText.trim() === ''
    ? []
    : [...maskMarkdownLines(finalText).join('\n').matchAll(/^##\s+(.+)$/gm)].map(m => (m[1] ?? '').trim())
  const normHeadings = rawHeadings.map(normHeading)
  const matchedIdx = new Set<number>()
  const matchedExpected = new Map<string, number>()
  const missing: Array<{ section: string; expected: string }> = []
  for (const section of protocol.output.sections) {
    const expected = FINAL_SECTION_OF[section] ?? section
    // options 与 tradeoffs 的规范标题同为「备选与取舍」，允许共享同一标题槽位。
    if (matchedExpected.has(expected)) continue
    const candidates = (FINAL_SECTION_ALIASES[section] ?? [expected]).map(normHeading)
    // BUG-1183：不同规范节一对一匹配标题，且排除否定语标题（如「## 暂不包含决策摘要」）。
    const idx = normHeadings.findIndex((h, i) => !matchedIdx.has(i) && !isNegatedHeading(rawHeadings[i] ?? '') && candidates.some(cand => h === cand || h.includes(cand)))
    if (idx >= 0) {
      matchedIdx.add(idx)
      matchedExpected.set(expected, idx)
    } else {
      missing.push({ section, expected })
    }
  }
  const unmatchedCjk = rawHeadings.filter((h, i) => !matchedIdx.has(i) && /[\u4e00-\u9fff]/.test(h)).length
  const unmappedSlugs = new Set(missing.map(m => m.section).filter(s => !(s in FINAL_SECTION_OF) && s.length > 0 && Array.from(s).every(ch => ch.charCodeAt(0) <= 0x7f)))
  const canDowngrade = unmappedSlugs.size > 0 && unmatchedCjk >= unmappedSlugs.size
  return missing.map(({ section, expected }): ProtocolFinding => (canDowngrade && unmappedSlugs.has(section)
    ? warn('final-sections-unmapped', `final 为中文标题，自定义英文 slug「${section}」无法机械映射，交由 critic 核验 Protocol 兑现（新 run 请直接写交付语言 H2 节名）`)
    : red('final-sections', `final 缺 protocol.output.sections「${section}」对应的 H2「${expected}」`)))
}

/** 证据门槛 vs evidence.quality（BUG-271 / BUG-484）；quick_factual 豁免；已记入 deviations 的降为 warning。 */
export function checkEvidenceThreshold(
  protocol: ProtocolDoc,
  evidences: readonly EvidenceCardRef[],
  runKind = '',
  criticalEvidence: readonly string[] | null = null,
  options?: { readonly failOnUnscoped?: boolean },
): ProtocolFinding[] {
  if (runKind === 'quick_factual') return []
  const threshold = protocol.gates.evidence_threshold
  const rank = new Map<string, number>([['A', 4], ['B', 3], ['C', 2], ['D', 1]])
  if (threshold === undefined || !rank.has(threshold)) return []
  const thresholdRank = rank.get(threshold)
  if (thresholdRank === undefined) return []
  if (!Array.isArray(criticalEvidence)) {
    const emitter = options?.failOnUnscoped === true ? red : warn
    return [emitter('evidence-threshold-unscoped', 'critical 范围未知（review/claims.json 不可读或未提供）——未按关键证据逐卡比 quality')]
  }
  // deviations 只接受精确路径/词干（BUG-806：旧 `[e10].includes(e1)` 会把 e10 的豁免扩散到 e1）。
  // BUG-875：validateDeviations 只允许结构化对象（字符串直接 deviation-shape 红）——旧 filter
  // 只看 typeof d === 'string' 是死代码。对象 deviations 的 evidence 路径从 from/to/why 提取；
  // 只有 dimension 属 gates / gates.evidence_threshold 的偏差才允许豁免阈值门（别让 effort 偏差抢权）。
  const deviationTexts: string[] = []
  if (Array.isArray(protocol.deviations)) {
    for (const d of protocol.deviations as readonly unknown[]) {
      if (typeof d === 'string') { deviationTexts.push(d.trim()); continue }
      if (!isRecord(d)) continue
      const dimension = typeof d.dimension === 'string' ? d.dimension : ''
      if (!/^gates(?:\.evidence_threshold)?$/.test(dimension)) continue
      for (const key of ['from', 'to', 'why'] as const) {
        const value = d[key]
        if (typeof value === 'string') deviationTexts.push(value.trim())
      }
    }
  }
  deviationTexts.splice(0, deviationTexts.length, ...deviationTexts.filter(text => text !== ''))
  const isTokenBoundary = (char: string | undefined): boolean =>
    char === undefined || /\s/u.test(char) || '，,；（(、；）)、/'.includes(char)
  // BUG-1211：豁免不能从自由散文的「提到卡号」推断；只有出现接受/豁免/例外等肯定语义，
  // 且窗口内没有「禁止对…豁免」「不允许豁免」「不接受」等否定时才降级。
  const WAIVER_CUE_RE = /(?:接受|豁免|例外|批准|允许|放行|同意|waive|exception|accept|approve|allow)/i
  const NEGATED_WAIVER_RE = /(?:禁止|不得|不予|不能|不应|不可|不要|勿|拒绝|不允许|不准|严禁|未|无|不)\s*(?:对|向|给|把|将)?\s*[^\n]{0,24}?(?:豁免|放行|免除|降级|接受|批准|允许|同意|例外|accept|approve|allow|waive|exception)/iu
  const waiverWindowOf = (text: string, at: number, len: number): string =>
    text.slice(Math.max(0, at - 24), at + len + 24)
  const isNegatedWaiverContext = (text: string, at: number, len: number): boolean =>
    NEGATED_WAIVER_RE.test(waiverWindowOf(text, at, len))
  const hasToken = (token: string): boolean => deviationTexts.some((text) => {
    if (text === token) return true
    let from = 0
    for (;;) {
      const at = text.indexOf(token, from)
      if (at < 0) return false
      const before = at === 0 ? undefined : text[at - 1]
      const after = text[at + token.length]
      if (
        isTokenBoundary(before)
        && isTokenBoundary(after)
        && !isNegatedWaiverContext(text, at, token.length)
        && WAIVER_CUE_RE.test(waiverWindowOf(text, at, token.length))
      ) return true
      from = at + 1
    }
  })
  const out: ProtocolFinding[] = []
  const criticalLower = new Set(criticalEvidence.map(p => p.trim().toLowerCase()))
  const evByLower = new Map(evidences.map(e => [e.file.toLowerCase(), e]))
  for (const crit of criticalEvidence) {
    const ev = evByLower.get(crit.trim().toLowerCase())
    if (ev === undefined) {
      out.push(red('evidence-threshold-missing', `critical 证据 ${crit} 在盘上缺失或路径大小写不符，无法校验 evidence_threshold=${threshold}（BUG-1147）`))
      continue
    }
    const evLower = ev.file.toLowerCase()
    if (!criticalLower.has(evLower)) continue
    const q = (ev.quality ?? '').trim()
    const qRank = rank.get(q)
    const stem = ev.file.replace(/^evidence\//i, '').replace(/\.md$/i, '')
    const waived = hasToken(ev.file) || hasToken(`evidence/${stem}.md`) || hasToken(stem)
    if (qRank === undefined) {
      out.push((waived ? warn : red)('evidence-threshold', `${ev.file} 的 quality=${JSON.stringify(q)} 不是 A-D 有效等级（BUG-806）${waived ? '（已记 deviations 例外）' : '——关键证据必须显式评级'}`))
      continue
    }
    if (qRank >= thresholdRank) continue
    out.push((waived ? warn : red)('evidence-threshold', `${ev.file} 的 quality=${q} 低于 protocol.gates.evidence_threshold=${threshold}${waived ? '（已记 deviations 例外）' : '（BUG-271）'}`))
  }
  return out
}

/** final 长度 vs output.length（BUG-272；words 用 Intl.Segmenter，pages 按非空行/50）。 */
export function countLength(text: unknown, unit: string): number {
  // 只计散文：剔除 fenced code、inline code、URL、markdown 表格（BUG-313）。
  const source = textOf(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .split('\n').filter(line => !/^\s*\|/.test(line)).join('\n')
  if (unit === 'pages') {
    const lines = source.split('\n').filter(line => line.trim() !== '').length
    return Math.max(0, Math.ceil(lines / 50))
  }
  const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
  let count = 0
  for (const part of segmenter.segment(source)) if (part.isWordLike) count += 1
  return count
}

export function checkOutputLength(protocol: ProtocolDoc, finalText: string, runKind = ''): ProtocolFinding[] {
  if (runKind === 'quick_factual') return []
  if (finalText.trim() === '') return []
  const { min, max, unit } = protocol.output.length ?? {}
  if (unit === undefined || !['words', 'pages'].includes(unit)) return []
  const actual = countLength(finalText, unit)
  const out: ProtocolFinding[] = []
  if (typeof min === 'number' && Number.isSafeInteger(min) && actual < min) out.push(red('output-length', `final 长度 ${actual} ${unit} < min ${min}（BUG-272）`))
  if (typeof max === 'number' && Number.isSafeInteger(max) && actual > max) out.push(red('output-length', `final 长度 ${actual} ${unit} > max ${max}（BUG-272）`))
  return out
}

/** 方法库字段 sha 重算（BUG-276）：entry = {name, fields}；null = 无库可核。 */
export function libraryFieldsSha(fields: Readonly<Record<string, string>>): string {
  return createHash('sha256').update(canonicalize(fields), 'utf8').digest('hex')
}

/**
 * 方法库条目解析（BUG-403）：单事实源 = pack `foldLibrary`（标题 grammar 与写路径同一 codec）。
 *
 * 为什么收在这里：CLI 曾内联影子 parser，用 `line.startsWith('## ' + name)` 找条目——前缀同名条目
 * （`## 方案比较` 先于 `## 方案`）会抢走字段，`candidates.find()` 的 `undefined` 又被
 * `!== null` 当成「文件在场」吞成 null，使本文件「找不到方法库文件」(BUG-307) 的红判据成为死代码。
 *
 * `found` = 候选路径上是否真的存在 `method-library.md`（与文本分离，缺席不得折成空文本）。
 * 返回 `undefined` = 文件不在场（BUG-307 红）；`null` = 协议未声明库 / 文件在场但无此条目。
 */
export function methodLibraryEntryOf({
  protocol,
  libraryText,
  found,
}: MethodLibraryLookupInput): MethodLibraryEntry | null | undefined {
  const method = protocol?.method
  const name = method?.library_name
  if (name === null || name === undefined) return null
  if (!found) return undefined
  const entry = foldLibrary(libraryText).find(item => item.name === name)
  if (entry === undefined) return null
  const fields: Record<string, string> = {}
  for (const key of ['source', 'verify', 'report', 'limit'] as const) {
    const value = entry.sections[key]
    if (value !== null) fields[key] = value
  }
  return Object.keys(fields).length > 0 ? { name, fields } : null
}

/** 明文 method.fields 的四字段归一；非对象/缺席 = null（错误文案由调用方按分支给）。 */
function normalizedLibraryFieldsOf(value: unknown): Record<string, string> | null {
  if (!isRecord(value)) return null
  const normalized: Record<string, string> = {}
  for (const key of ['source', 'verify', 'report', 'limit'] as const) {
    const field = value[key]
    if (typeof field === 'string' && field.trim() !== '') normalized[key] = field.trim()
  }
  return normalized
}

export function checkMethodLibrary(
  protocol: ProtocolDoc,
  entry: MethodLibraryEntry | null | undefined,
): ProtocolFinding[] {
  if (!isRecord(protocol.method)) {
    return [red('method-library', 'protocol.method 缺失或不是对象——无法核对方法声明（BUG-806）')]
  }
  const method = protocol.method
  const hasSha = method.library_fields_sha256 !== null && method.library_fields_sha256 !== undefined
  const hasName = method.library_name !== null && method.library_name !== undefined && method.library_name.trim() !== ''
  if (method.kind !== 'library') {
    if (method.library_name !== null && method.library_name !== undefined) {
      return [red('method-library', `method.kind=${method.kind ?? '未声明'} 不得携带非 null library_name（BUG-786）`)]
    }
    if (hasSha) {
      return [red('method-library', `method.kind=${method.kind ?? '未声明'} 不得携带非 null library_fields_sha256（BUG-786）`)]
    }
    return []
  }
  if (!hasName || method.library_name === null || method.library_name === undefined) {
    return [red('method-library', 'method.kind=library 但 library_name 为空或缺失（BUG-276 / BUG-786）')]
  }
  if (entry === undefined) {
    return [red('method-library', `method.kind=library 但候选路径找不到方法库文件（library=${method.library_name}；BUG-307 / BUG-786）`)]
  }
  if (entry === null) {
    return [red('method-library', `方法库里找不到「${method.library_name}」——无法核对（BUG-276 / BUG-786）`)]
  }
  if (hasSha) {
    const actual = libraryFieldsSha(entry.fields)
    if (actual !== method.library_fields_sha256) {
      return [red('method-library', `library_fields_sha256 与工作区方法库「${method.library_name}」不一致（protocol=${method.library_fields_sha256?.slice(0, 12)}… / 实算=${actual.slice(0, 12)}…；BUG-276）`)]
    }
    // BUG-806：有哈希时若同时带明文 method.fields，仍需与库条目四字段一致——哈希真不代表明文未被篡改。
    if (method.fields !== undefined) {
      const normalizedProto = normalizedLibraryFieldsOf(method.fields)
      if (normalizedProto === null) {
        return [red('method-library', `method.fields 必须是对象（library=${method.library_name}；BUG-806）`)]
      }
      if (libraryFieldsSha(normalizedProto) !== actual) {
        return [red('method-library', `method.fields 与工作区方法库「${method.library_name}」不一致（携带哈希时明文仍须一致；BUG-806）`)]
      }
    }
    return []
  }
  // Goal A 口径：kind='library' 且 library_fields_sha256=null 时，直接比对 protocol.method.fields 与方法库条目四字段（BUG-786）。
  const normalizedProto = normalizedLibraryFieldsOf(method.fields)
  if (normalizedProto === null) {
    return [red('method-library', `method.kind=library 且 sha256=null 时缺 method.fields（library=${method.library_name}；BUG-786）`)]
  }
  const actualSha = libraryFieldsSha(entry.fields)
  const protoSha = libraryFieldsSha(normalizedProto)
  if (actualSha !== protoSha) {
    return [red('method-library', `method.fields 与工作区方法库「${method.library_name}」不一致（BUG-786）`)]
  }
  return []
}
