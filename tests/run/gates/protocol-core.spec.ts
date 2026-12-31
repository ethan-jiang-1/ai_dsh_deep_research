// protocol-core —— Protocol 纯判据的 keyless 回归（契约 = 核验 §6 + 表达层补篇 §4–§7）。
//
// 覆盖形状：绿基线 + 每条红判据各一例（负例即反证：删掉对应判据/放宽枚举，这些用例会变绿）。
// 另外钉三件写者契约：protocol.json 模板可被 core 解析（占位符下只报 schema 红，不抛）、
// §Protocol 投影的四要素、卡文在真实题面上 ≤200 字。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync as makeTempDir, readFileSync, rmSync as removeDir, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir as osTmpdir } from 'node:os'
import { test } from 'vitest'
import { fileURLToPath } from 'node:url'
import {
  BAND_TABLE,
  PROTOCOL_SCHEMA,
  auditFingerprintLinePresent,
  auditHashOf,
  canonicalize,
  countCellsOf,
  decisionsProtocolVersionOf,
  designSha256,
  lensScanOf,
  methodAdoptedOf,
  methodNameMatches,
  preContractByDelivery,
  validateProtocol,
} from '../../../checks/lib/gates/protocol-core.ts'
import { cardTextOf, checkEvidenceThreshold, declaresLibraryMethodOf, evaluateBundle, projectionOf, requiredByProtocolContract } from '../../../checks/lib/gates/protocol-audit-core.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const TEMPLATE = join(ROOT, 'packages', 'deep-research-pack', 'content', 'templates', 'run', 'protocol.json')

const clone = <T>(value: T): T => structuredClone(value)

interface ProtocolAdjustmentObj {
  what: string
  owner?: string
  role?: string
  lens?: string
}

interface ProtocolDeviation {
  dimension: string
  from: string | number
  to: string | number
  why: string
  authority: string
}

interface ProtocolFinding {
  code: string
  level: string
  message: string
}

interface ProtocolDoc {
  schema: number
  version: number
  status: string
  created: string
  approved_at: string | null
  approval_basis: string | null
  method: {
    id: string
    kind: string
    library_name: string | null
    library_fields_sha256: string | null
    fields: { source: string; verify: string; report: string; limit: string }
    adjustments: Array<string | ProtocolAdjustmentObj>
  }
  source_scope: {
    families: string[]
    domains: string[]
    exclude_domains: string[]
    recency: string | null
    language: string[]
    authority: string
  }
  effort: {
    band: string
    band_v: number
    nodes_max: number
    cells_max: number
    waves_max: number
    allowed_depths: string[]
  }
  output: {
    shape: string
    sections: string[]
    length: { min: number; max: number; unit: string } | null
    format: string
    audience: string
  }
  gates: {
    hitl1: string
    hitl2: string
    evidence_threshold: string
    critic: string
    claim_verification: string
  }
  deviations: Array<string | ProtocolDeviation>
  extra?: boolean
}

function baseProtocol(overrides: Partial<ProtocolDoc> = {}): ProtocolDoc {
  const protocol: ProtocolDoc = {
    schema: PROTOCOL_SCHEMA,
    version: 1,
    status: 'approved',
    created: '2026-11-11T07:00:00+08:00',
    approved_at: '2026-11-11T07:10:00+08:00',
    approval_basis: 'card',
    method: {
      id: '方案比较',
      kind: 'preset',
      library_name: null,
      library_fields_sha256: null,
      fields: { source: '官方页优先', verify: '同维度对齐', report: '对比表+取舍', limit: '不替用户决定偏好' },
      adjustments: [],
    },
    source_scope: {
      families: ['official', 'web'],
      domains: [],
      exclude_domains: [],
      recency: '12m',
      language: ['zh', 'en'],
      authority: 'primary',
    },
    effort: {
      band: 'standard',
      band_v: BAND_TABLE.standard.band_v,
      nodes_max: BAND_TABLE.standard.nodes_max,
      cells_max: BAND_TABLE.standard.cells_max,
      waves_max: BAND_TABLE.standard.waves_max,
      allowed_depths: [...BAND_TABLE.standard.allowed_depths],
    },
    output: {
      shape: 'comparison_table',
      sections: ['decision', 'options', 'criteria', 'tradeoffs', 'risks'],
      length: { min: 1200, max: 1600, unit: 'words' },
      format: 'md',
      audience: 'CTO',
    },
    gates: {
      hitl1: 'protocol_projection',
      hitl2: 'review',
      evidence_threshold: 'B',
      critic: 'both',
      claim_verification: 'on',
    },
    deviations: [],
  }
  return { ...protocol, ...overrides }
}

const QUESTION_HEAD = `# Question — fixture

## 研究方法（本次实际采用）

- 采用: 方案比较（P5 分派）
- 来源: 推荐接受
- 本次视角: official + quant
- 调查要求: 同维度查证；口径对齐才可比
- 明确不承诺: 不替用户决定偏好
`

function questionOf(
  protocol: ProtocolDoc,
  {
    methodLine = '- 方法: 方案比较（主）；四字段见 §研究方法',
    bandLine = '- 投入: 标准（≤12 节点 / ≤8 cells / L1–L2）',
    decisions = true,
    protocolSection = null,
  }: {
    methodLine?: string
    bandLine?: string
    decisions?: boolean
    protocolSection?: string | null
  } = {},
) {
  const lines = [
    QUESTION_HEAD,
    protocolSection ?? `## Protocol（本次研究设计，v${protocol.version}）`,
    '',
  ]
  if (protocolSection === null) {
    lines.push(
      methodLine,
      '- 来源: official + web；近 12 月；zh/en；primary',
      bandLine,
      `- 输出: ${protocol.output.shape}；sections = ${protocol.output.sections.join(' / ')}；audience = ${protocol.output.audience}；md`,
      `- 版本: protocol: v${protocol.version}（approved 2026-11-11T07:10:00+08:00）；全文 = protocol.json / plan.md`,
    )
  }
  lines.push('', '## HITL1 Alignment Snapshot', '', '- 研究类型: exploratory_map')
  if (decisions) {
    lines.push('', '## Decisions（append-only，最新在上）', '', `- 2026-11-11 HITL1 定稿（protocol: v${protocol.version}；按计划开跑）`)
  }
  return lines.join('\n')
}

function planOf(count = 6, { version = 1, depth = 'L1' } = {}) {
  const rows = []
  for (let i = 1; i <= count; i += 1) {
    rows.push(`| W${i}.1 | — | active | deep-dive | q${i} | analyst | — | evidence/t${i}.md | ok | 2 轮 | ${depth} | |`)
  }
  return [
    '# Plan — fixture',
    '',
    `> protocol: v${version}`,
    '',
    '## 节点表',
    '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows,
  ].join('\n')
}

function topicsOf(cellCount: number) {
  const cells = Array.from({ length: cellCount }, (_, index) => `lens${index}`)
  return [
    '# Topics — fixture',
    '',
    '## T1: 主问题',
    '',
    '- must_answer:',
    '  - 答什么',
    '- scope_role: primary',
    `- lenses: [${cells.join(', ')}]`,
  ].join('\n')
}

const noRed = (findings: ProtocolFinding[]) => findings.filter(item => item.level === 'red')
const codes = (findings: ProtocolFinding[]) => findings.map(item => item.code)
const has = (findings: ProtocolFinding[], code: string) => findings.some(item => item.code === code && item.level === 'red')

function asFindings(raw: unknown): ProtocolFinding[] {
  if (!Array.isArray(raw)) assert.fail('findings must be an array')
  const out: ProtocolFinding[] = []
  for (const item of raw) {
    const entry: unknown = item
    if (
      typeof entry !== 'object'
      || entry === null
      || !('code' in entry) || typeof entry.code !== 'string'
      || !('level' in entry) || typeof entry.level !== 'string'
      || !('message' in entry) || typeof entry.message !== 'string'
    ) {
      assert.fail(`unexpected finding entry: ${JSON.stringify(entry)}`)
    }
    out.push({ code: entry.code, level: entry.level, message: entry.message })
  }
  return out
}

test('绿基线：valid protocol + 投影 + plan 头 + Decisions + audit 行 → 无红', () => {
  const protocol = baseProtocol()
  const findings = evaluateBundle({
    protocol,
    questionText: questionOf(protocol),
    planText: planOf(6),
    topicsText: topicsOf(6),
    auditText: `# protocol-audit\n\nv1 design_sha256=${designSha256(protocol)}\n`,
    hasSnapshot: false,
  })
  assert.deepEqual(noRed(findings), [], codes(findings).join(','))
})


// 负例留证 2026-11-12：BUG-077——protocol-audit 的 renderReport 引用 PROTOCOL_CONTRACT_DATE，
// 但 CLI 的 import 被删 → --write 阶段 ReferenceError。还原法 = 删 import 里的该常量。
test('BUG-077 protocol-audit --write：renderReport 引用的契约日常量必须在 import 内', () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
  const source = readFileSync(resolve(root, 'checks/run-gates/protocol-audit.ts'), 'utf8')
  assert.match(source, /PROTOCOL_CONTRACT_DATE/ , 'renderReport 仍引用契约日')
  assert.match(source, /import \{[^}]*PROTOCOL_CONTRACT_DATE[^}]*\} from '\.\.\/lib\/gates\/protocol-core\.ts'/,
    'protocol-audit CLI 必须 import PROTOCOL_CONTRACT_DATE（否则 --write ReferenceError）')
})

test('schema：未知顶层字段 / 缺 output → 红', () => {
  const unknown = baseProtocol()
  unknown.extra = true
  assert.ok(has(validateProtocol(unknown), 'protocol-schema'))
  const missing: Omit<ProtocolDoc, 'output'> & { output?: ProtocolDoc['output'] } = baseProtocol()
  delete missing.output
  assert.ok(has(validateProtocol(missing), 'protocol-schema'))
})

test('unknown-ref：未知 shape / preset 五条外的方法 → 红', () => {
  const badShape = baseProtocol()
  badShape.output.shape = 'pdf_report'
  assert.ok(has(validateProtocol(badShape), 'unknown-ref'))
  const badMethod = baseProtocol()
  badMethod.method.id = '神秘方法'
  assert.ok(has(validateProtocol(badMethod), 'unknown-ref'))
})

test('method-fields：四字段任一为空 → 红', () => {
  const protocol = baseProtocol()
  protocol.method.fields.verify = '   '
  assert.ok(has(validateProtocol(protocol), 'method-fields'))
})

test('effort-band：band_v 漂移 → 红；声明 cap 高于 band → warning（实际由 effort-contract 卡）', () => {
  const drift = baseProtocol()
  drift.effort.band_v = 99
  assert.ok(has(validateProtocol(drift), 'effort-band'))
  const cap = baseProtocol()
  cap.effort.nodes_max = 28
  const findings = validateProtocol(cap)
  assert.equal(has(findings, 'effort-band'), false, JSON.stringify(findings))
  assert.ok(findings.some(item => item.code === 'effort-band' && item.level === 'warning'))
})

test('pilot 修订：effort 数字是上限（≤band）、depth 是子集；as-of-capture / adjustments 对象 / critic light 合法', () => {
  const protocol = baseProtocol()
  protocol.effort = { band: 'standard', band_v: 1, nodes_max: 6, cells_max: 4, waves_max: 3, allowed_depths: ['L1', 'L2', 'L3'] }
  protocol.source_scope.recency = 'as-of-capture'
  protocol.method.adjustments = [{ what: '官方域 403 时登记降级', owner: 'analyst' }]
  protocol.gates.critic = 'light'
  const findings = validateProtocol(protocol)
  assert.equal(has(findings, 'effort-band'), false, JSON.stringify(findings))
  assert.equal(has(findings, 'protocol-schema'), false, JSON.stringify(findings))
  assert.equal(has(findings, 'source-scope'), false, JSON.stringify(findings))
  const over = baseProtocol()
  over.effort.nodes_max = 13
  assert.ok(validateProtocol(over).some(item => item.code === 'effort-band' && item.level === 'warning'))
  assert.ok(has(evaluateBundle({ protocol: over, questionText: questionOf(over), planText: planOf(13), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }), 'effort-contract'))
  const unknownDepth = baseProtocol()
  unknownDepth.effort.allowed_depths = ['L1', 'L9']
  assert.ok(has(validateProtocol(unknownDepth), 'effort-band'))
  const badAdjustment = baseProtocol()
  badAdjustment.method.adjustments = [{ what: '', owner: 'analyst' }]
  assert.ok(has(validateProtocol(badAdjustment), 'protocol-schema'))
})

test('pilot 2 修订：landscape_map / 日期区间 / 学术 family / waves warning', () => {
  const protocol = baseProtocol()
  protocol.effort = { band: 'deep', band_v: 1, nodes_max: 12, cells_max: 12, waves_max: 8, allowed_depths: ['L1', 'L2', 'L3'] }
  protocol.output.shape = 'landscape_map'
  protocol.source_scope.families = ['paper', 'conference', 'benchmark-official']
  protocol.source_scope.recency = '2024-01/2026-11'
  protocol.method.adjustments = [{ what: '条文级摘录', role: 'analyst', lens: 'regulatory' }]
  const findings = validateProtocol(protocol)
  assert.equal(has(findings, 'protocol-schema'), false, JSON.stringify(findings))
  assert.equal(has(findings, 'unknown-ref'), false, JSON.stringify(findings))
  assert.equal(has(findings, 'source-scope'), false, JSON.stringify(findings))
  assert.equal(has(findings, 'effort-band'), false, JSON.stringify(findings))
  assert.ok(findings.some(item => item.code === 'source-family-unknown' && item.level === 'warning'))
  assert.ok(findings.some(item => item.code === 'effort-band' && item.level === 'warning'))
})

test('effort-contract：顶层节点超限 / cells 超限 / depth 越带 → 红', () => {
  const protocol = baseProtocol()
  assert.ok(has(evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(13), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }), 'effort-contract'))
  assert.ok(has(evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(9), auditText: '', hasSnapshot: false }), 'effort-contract'))
  assert.ok(has(evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6, { depth: 'L3' }), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }), 'effort-contract'))
})

test('output-shape：length 倒挂 / format 非 md → 红', () => {
  const inverted = baseProtocol()
  inverted.output.length = { min: 2000, max: 1000, unit: 'words' }
  assert.ok(has(validateProtocol(inverted), 'output-shape'))
  const pdf = baseProtocol()
  pdf.output.format = 'pdf'
  assert.ok(has(validateProtocol(pdf), 'output-shape'))
})

test('protocol-status：approved 缺 approved_at / Decisions 版本不一致 → 红', () => {
  const noApprovedAt = baseProtocol()
  noApprovedAt.approved_at = null
  assert.ok(has(validateProtocol(noApprovedAt), 'protocol-status'))
  const protocol = baseProtocol()
  assert.ok(has(evaluateBundle({
    protocol,
    questionText: questionOf(protocol, { decisions: false }),
    planText: planOf(6),
    topicsText: topicsOf(6),
    auditText: '',
    hasSnapshot: false,
  }), 'protocol-status'))
})

test('quick：basis=auto + hitl1=none + 无 Decisions → 绿；basis=card → 红', () => {
  const quick = baseProtocol({ effort: { band: 'quick', band_v: 1, nodes_max: 6, cells_max: 2, waves_max: 5, allowed_depths: ['L0', 'L1'] } })
  quick.gates.hitl1 = 'none'
  quick.output = { shape: 'quick_answer', sections: ['answer', 'basis', 'limits'], length: { min: 300, max: 600, unit: 'words' }, format: 'md', audience: '采购' }
  quick.approval_basis = 'auto'
  const ok = evaluateBundle({ protocol: quick, questionText: questionOf(quick, { bandLine: '- 投入: 快答（≤6 节点 / ≤2 cells / L0–L1）', decisions: false }), planText: planOf(2, { depth: 'L1' }), topicsText: topicsOf(2), auditText: '', hasSnapshot: false, runKind: 'quick_factual' })
  assert.deepEqual(noRed(ok), [], codes(ok).join(','))
  const bad = clone(quick)
  bad.approval_basis = 'card'
  assert.ok(has(validateProtocol(bad), 'approval-basis'))
})

test('quick_factual 必须使用 effort.band=quick：与 run-policy 的 anchor 对齐，deep band 不得声明 quick 豁免', () => {
  const wrongBand = baseProtocol({ effort: { band: 'deep', ...BAND_TABLE.deep, allowed_depths: [...BAND_TABLE.deep.allowed_depths] } })
  wrongBand.gates.hitl1 = 'none'
  wrongBand.approval_basis = 'auto'
  assert.ok(has(validateProtocol(wrongBand, 'quick_factual'), 'effort-band'), 'quick_factual + deep band 必须 schema red')
})

test('claim_verification=on 只允许 claim-capable critic（light/claim/both）；none/report 必须 schema red', () => {
  for (const critic of ['none', 'report'] as const) {
    const protocol = baseProtocol()
    protocol.gates = { ...protocol.gates, claim_verification: 'on', critic }
    assert.ok(
      has(validateProtocol(protocol, 'other'), 'gates'),
      `claim_verification=on + critic=${critic} 必须红（无 claim 执行面）`,
    )
  }
  for (const critic of ['light', 'claim', 'both'] as const) {
    const protocol = baseProtocol()
    protocol.gates = { ...protocol.gates, claim_verification: 'on', critic }
    assert.equal(has(validateProtocol(protocol, 'other'), 'gates'), false, `claim_verification=on + critic=${critic} 应可选`)
  }
})

// 负例留证 2026-12-20：BUG-862——修复前 deep_dive（runKind=other）把 gates.hitl1 改 none + approval_basis auto
// 即可过 validateProtocol 的 quick 分支；修复后按 question 的 runKind 核，须红 approval-basis。
test('BUG-862：非 quick_factual 的 run 不能靠 protocol.gates.hitl1=none + approval_basis=auto 自豁免', () => {
  const w = baseProtocol()
  w.gates = { hitl1: 'none', hitl2: 'none', evidence_threshold: 'B', critic: 'none', claim_verification: 'off' }
  w.approval_basis = 'auto'
  const findings = evaluateBundle({
    protocol: w,
    questionText: questionOf(w, { decisions: false }),
    planText: planOf(6),
    topicsText: topicsOf(6),
    auditText: '',
    hasSnapshot: false,
    runKind: 'other',
  })
  assert.ok(findings.some(f => f.level === 'red' && f.code === 'approval-basis'), JSON.stringify(findings))
  assert.equal(has(findings, 'approval-basis'), true)
})

test('BUG-862：protocol-audit 的 declaresLibraryMethodOf 对 {} 安全返回 false，evaluateBundle 给结构红', () => {
  assert.equal(declaresLibraryMethodOf({}), false)
  assert.equal(declaresLibraryMethodOf(null), false)
  assert.equal(declaresLibraryMethodOf({ method: null }), false)
  assert.equal(declaresLibraryMethodOf({ method: { kind: 'library' } }), true)
  const findings = evaluateBundle({ protocol: {} as never, questionText: '', planText: '', topicsText: '', auditText: '', hasSnapshot: false })
  assert.ok(findings.some(f => f.level === 'red' && f.code === 'protocol-schema'), JSON.stringify(findings))
  const source = readFileSync(resolve(ROOT, 'checks/run-gates/protocol-audit.ts'), 'utf8')
  assert.match(source, /declaresLibraryMethodOf/, 'protocol-audit CLI 必须使用安全 helper，不得再直接解引用 protocol.method.kind')
})

test('版本与快照：v2 无快照 → 红；audit 行不匹配 → 红', () => {
  const protocol = baseProtocol({ version: 2 })
  assert.ok(has(evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6, { version: 2 }), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }), 'protocol-snapshot'))
  const changed = evaluateBundle({
    protocol,
    questionText: questionOf(protocol),
    planText: planOf(6, { version: 2 }),
    topicsText: topicsOf(6),
    auditText: 'v2 design_sha256=' + '0'.repeat(64),
    hasSnapshot: true,
  })
  assert.ok(has(changed, 'protocol-changed'))
})

test('projection：缺档位 / 缺 shape → 红', () => {
  const protocol = baseProtocol()
  assert.ok(has(evaluateBundle({ protocol, questionText: questionOf(protocol, { bandLine: '- 投入: 见 plan' }), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }), 'projection'))
  const noShape = questionOf(protocol).replace(protocol.output.shape, 'full_report')
  assert.ok(has(evaluateBundle({ protocol, questionText: noShape, planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }), 'projection'))
})

test('projection-number / source / output：§Protocol 的数字与枚举必须与 JSON 一致', () => {
  const protocol = baseProtocol()
  const base = { planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const nodes = evaluateBundle({ protocol, questionText: questionOf(protocol, { bandLine: '- 投入: 标准（≤18 节点 / ≤8 cells / L1–L2）' }), ...base })
  assert.ok(has(nodes, 'projection-number'), '节点数漂移（≤18 vs 12）必须红')
  const cells = evaluateBundle({ protocol, questionText: questionOf(protocol, { bandLine: '- 投入: 标准（≤12 节点 / ≤9 cells / L1–L2）' }), ...base })
  assert.ok(has(cells, 'projection-number'), 'cells 漂移必须红')
  const depth = evaluateBundle({ protocol, questionText: questionOf(protocol, { bandLine: '- 投入: 标准（≤12 节点 / ≤8 cells / L1–L3）' }), ...base })
  assert.ok(has(depth, 'projection-number'), '深度带漂移必须红')
  const source = evaluateBundle({ protocol, questionText: questionOf(protocol).replace('- 来源: official + web', '- 来源: official'), ...base })
  assert.ok(has(source, 'projection-source'), '缺 source family 必须红')
  const output = evaluateBundle({ protocol, questionText: questionOf(protocol).replace('sections = decision / options / criteria / tradeoffs / risks', 'sections = decision / options'), ...base })
  assert.ok(has(output, 'projection-output'), '缺 output section 必须红')
})

test('strategy：缺派生行 → warning；在场但与派生值不一致 → 红', () => {
  const protocol = baseProtocol()
  const base = { protocol, questionText: questionOf(protocol), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const missing = evaluateBundle({ ...base, planText: planOf(6) })
  assert.ok(missing.some(item => item.code === 'strategy-missing'), '旧 plan 缺策略行应只 warning')
  const okLine = planOf(6).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=spawn；worker=research-worker；预算=12/8')
  assert.deepEqual(noRed(evaluateBundle({ ...base, planText: okLine })), [])
  const roleLine = planOf(6).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=spawn；worker=analyst；预算=12/8')
  assert.deepEqual(noRed(evaluateBundle({ ...base, planText: roleLine })), [], '角色 worker 是合法显式选择')
  const badWorker = planOf(6).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=spawn；worker=research-wave；预算=12/8')
  assert.ok(has(evaluateBundle({ ...base, planText: badWorker }), 'strategy-mismatch'), 'spawn 写 research-wave 必须红')
  const badBudget = planOf(6).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=spawn；worker=research-worker；预算=18/8')
  assert.ok(has(evaluateBundle({ ...base, planText: badBudget }), 'strategy-mismatch'), '预算漂移必须红')
  const badChannel = planOf(6).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=bogus；worker=research-worker；预算=12/8')
  assert.ok(has(evaluateBundle({ ...base, planText: badChannel }), 'strategy-mismatch'), '非法通道必须红')
  const proseBudget = planOf(6).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=spawn；worker=research-worker；预算=6 节点 / 11 cells / L1–L2')
  assert.ok(has(evaluateBundle({ ...base, planText: proseBudget }), 'strategy-mismatch'), '带单位的散文预算须解析后对账（6/11 ≠ 12/8）')
  const unreadableBudget = planOf(6).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=spawn；worker=research-worker；预算=很多/很少')
  assert.ok(has(evaluateBundle({ ...base, planText: unreadableBudget }), 'strategy-budget-unparseable'), '读不出的预算必须红（不可静默跳过）')
})

// 负例留证 2026-11-11：BUG-048——修复前 deep 档 + projectionOf() 只解析首对（L1–L2）→ 假红；
// allowed_depths 单值 / 非连续时正则不命中 → 深度段整段跳过（写错也绿）。还原法 = 把
// depthsOfText 去掉、投影检查换回 `/L([0-3])\s*[–-]\s*L([0-3])/` 单捕获对。
test('BUG-048 深度投影：生成器写法 / 端点写法 / 单深度 / 非连续都要真正对账', () => {
  const deep = baseProtocol()
  deep.effort = { band: 'deep', band_v: 1, nodes_max: 12, cells_max: 12, waves_max: 7, allowed_depths: ['L1', 'L2', 'L3'] }
  const base = { protocol: deep, planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const generated = evaluateBundle({ ...base, questionText: questionOf(deep, { protocolSection: projectionOf(deep) }) })
  assert.equal(has(generated, 'projection-number'), false, `生成器投影应绿：${JSON.stringify(generated)}`)
  const endpoint = evaluateBundle({ ...base, questionText: questionOf(deep, { bandLine: '- 投入: 深度（≤12 节点 / ≤12 cells / L1–L3）' }) })
  assert.equal(has(endpoint, 'projection-number'), false, '端点写法必须继续绿')

  // 单深度 = 生产 archive 两个 bundle 的真实形状（quick / L0 或 L1）
  const quick = baseProtocol({ effort: { band: 'quick', band_v: 1, nodes_max: 4, cells_max: 2, waves_max: 5, allowed_depths: ['L0'] } })
  quick.gates.hitl1 = 'none'
  quick.approval_basis = 'auto'
  quick.output = { shape: 'quick_answer', sections: ['answer', 'basis', 'limits'], length: { min: 300, max: 600, unit: 'words' }, format: 'md', audience: '采购' }
  const quickBase = { protocol: quick, planText: planOf(2, { depth: 'L0' }), topicsText: topicsOf(2), auditText: '', hasSnapshot: false, runKind: 'quick_factual' as const }
  const singleGreen = evaluateBundle({
    ...quickBase,
    questionText: questionOf(quick, { protocolSection: projectionOf(quick), decisions: false }),
  })
  assert.equal(has(singleGreen, 'projection-number'), false, `单深度 L0 生成器投影应绿：${JSON.stringify(singleGreen)}`)
  const singleRed = evaluateBundle({ ...quickBase, questionText: questionOf(quick, { bandLine: '- 投入: 快答（≤4 节点 / ≤2 cells / L1）', decisions: false }) })
  assert.ok(has(singleRed, 'projection-number'), '单深度 L0 写成 L1 必须红（旧实现整段跳过）')

  // 非连续：L0 + L2 生成器写法绿；写成区间 L0–L2（= L0/L1/L2）必须红
  const nonContig = baseProtocol({ effort: { band: 'deep', band_v: 1, nodes_max: 12, cells_max: 12, waves_max: 7, allowed_depths: ['L0', 'L2'] } })
  const nonBase = { protocol: nonContig, planText: planOf(6, { depth: 'L0' }), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const nonGreen = evaluateBundle({ ...nonBase, questionText: questionOf(nonContig, { protocolSection: projectionOf(nonContig) }) })
  assert.equal(has(nonGreen, 'projection-number'), false, `非连续生成器投影应绿：${JSON.stringify(nonGreen)}`)
  const nonRed = evaluateBundle({ ...nonBase, questionText: questionOf(nonContig, { bandLine: '- 投入: 深度（≤12 节点 / ≤12 cells / L0–L2）' }) })
  assert.ok(has(nonRed, 'projection-number'), '非连续写区间（含未允许的 L1）必须红')
})

// 负例留证 2026-11-11：BUG-049——修复前把「- 来源 / - 投入 / - 输出」任一行删掉，审计零 finding
// （`?? ''` + `if (line !== '')` 把缺席折叠成通过）。还原法 = 删掉投影缺失 warn 三支。
test('BUG-049 §Protocol 的 来源/投入/输出 行缺席 → 至少 warn（不得静默通过）', () => {
  const protocol = baseProtocol()
  const base = { protocol, planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const projectionMissing = (findings: ProtocolFinding[]) => findings.filter(item => [
    'projection-source-missing', 'projection-effort-missing', 'projection-output-missing',
  ].includes(item.code))
  const full = evaluateBundle({ ...base, questionText: questionOf(protocol) })
  assert.deepEqual(projectionMissing(full), [], `完整投影不应报缺席：${JSON.stringify(full)}`)
  const lines = questionOf(protocol).split('\n')
  const omit = (label: string) => lines.filter(line => !new RegExp(`^-\\s*${label}\\s*[:：]`).test(line)).join('\n')
  const cases: Array<[string, string]> = [
    ['来源', 'projection-source-missing'],
    ['投入', 'projection-effort-missing'],
    ['输出', 'projection-output-missing'],
  ]
  for (const [label, code] of cases) {
    const findings = evaluateBundle({ ...base, questionText: omit(label) })
    assert.ok(findings.some(item => item.code === code && item.level === 'warning'), `${label} 行缺席必须 warn：${JSON.stringify(findings)}`)
  }
})

// 负例留证 2026-11-11：BUG-050——修复前策略行缺「通道=」零 finding；声明 workflow 但 plan 无
// Wave 拓扑时派生 workers.wave=null，被当作「无需对账」哨兵 → worker 写什么都绿。还原法 = 删掉
// 通道缺席支与 strategy-workflow-without-wave 支，并把 expectedWorker 改回 null 即跳过。
test('BUG-050 策略行：通道缺席 warn；声明 workflow 但无 Wave 拓扑 red', () => {
  const protocol = baseProtocol()
  const base = { protocol, questionText: questionOf(protocol), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const withLine = (line: string) => planOf(6).replace('> protocol: v1', `> protocol: v1\n> - 策略: ${line}`)
  const noChannel = evaluateBundle({ ...base, planText: withLine('worker=research-worker；预算=12/8') })
  assert.ok(noChannel.some(item => item.code === 'strategy-channel-missing' && item.level === 'warning'),
    `通道缺席必须 warn（与 worker/预算缺席对称）：${JSON.stringify(noChannel)}`)
  for (const worker of ['research-worker', 'research-wave']) {
    const findings = evaluateBundle({ ...base, planText: withLine(`通道=workflow；worker=${worker}；预算=12/8`) })
    assert.ok(has(findings, 'strategy-workflow-without-wave'), `workflow 无 Wave（worker=${worker}）必须红：${JSON.stringify(findings)}`)
  }
  // 负对照：有 Wave 拓扑时 research-wave 绿、research-worker 仍红（既有判据不许被新分支绕过）
  const wave = '\n\n## Wave 执行\n\nW2：lens-fanout ×2；executor = research-wave。'
  const waveReady = withLine('通道=workflow；worker=research-wave；预算=12/8') + wave
  assert.deepEqual(noRed(evaluateBundle({ ...base, planText: waveReady })), [], '有 Wave 拓扑 + research-wave 应绿')
  const waveWrongWorker = withLine('通道=workflow；worker=research-worker；预算=12/8') + wave
  assert.ok(has(evaluateBundle({ ...base, planText: waveWrongWorker }), 'strategy-mismatch'), '既有负对照仍须咬人')
})

// 负例留证 2026-11-11：BUG-052——修复前协议审计只看 run.md 的日粒度 created，同日 01:10 交付的
// bundle 被按 10:01 才落地的 D46 契约判红。还原法 = requiredByProtocolContract 去掉 acceptedAt 分支。
test('BUG-052 同日早场：交付回执早于契约落地时刻 → 不判 Protocol；无回执仍从严', () => {
  assert.equal(preContractByDelivery({ acceptedAt: '2026-11-10T17:10:51.321Z' }), true, '01:10 +08 早于 10:01 +08')
  assert.equal(preContractByDelivery({ acceptedAt: '2026-11-11T03:00:00.000Z' }), false, '11:00 +08 晚于契约时刻')
  assert.equal(preContractByDelivery({ acceptedAt: null }), null, '无交付证据 = 不可判定')
  assert.equal(preContractByDelivery({ acceptedAt: 'not-a-date' }), null, '坏时间不猜')
  assert.equal(requiredByProtocolContract({ hasRunMd: true, epoch: '2026-11-11', acceptedAt: '2026-11-10T17:10:51.321Z' }), false,
    '同日早场交付按 legacy：不要求 protocol.json')
  assert.equal(requiredByProtocolContract({ hasRunMd: true, epoch: '2026-11-11', acceptedAt: '2026-11-11T03:00:00.000Z' }), true,
    '契约时刻之后交付仍须 protocol.json')
  assert.equal(requiredByProtocolContract({ hasRunMd: true, epoch: '2026-11-11', acceptedAt: null }), true,
    '无 acceptedAt 可依 → 从严（不许同日全豁免）')
  assert.equal(requiredByProtocolContract({ hasRunMd: true, epoch: '2026-11-01', acceptedAt: null, schemaPresent: true }), true,
    'schema 在场即现行契约——created 回拨不得降级为不适用')
  assert.equal(requiredByProtocolContract({ hasRunMd: true, epoch: '2026-11-11', acceptedAt: '2026-11-10T17:10:51.321Z', schemaPresent: true }), true,
    'schema 在场优先于 acceptedAt 的契约前判定')
  assert.equal(requiredByProtocolContract({ hasRunMd: false, epoch: null, acceptedAt: null }), false, '旧 bundle 无 run.md 仍豁免')
})

// 负例留证 2026-11-11：BUG-053——修复前 protocolVersionIn / 策略行正则扫全文，正文提及可冒充 plan 头
// （缺头 protocol 判绿、正文策略行让审计零 finding）。还原法 = 两处改回全文匹配。
test('BUG-053 plan 头：正文提及不能冒充头部 protocol 版本行 / 策略行', () => {
  const protocol = baseProtocol()
  const base = { protocol, questionText: questionOf(protocol), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const bodyVersion = `${planOf(6).replace('> protocol: v1\n', '')}\n\n## 备注\n\n- 修订记录：protocol: v1 仍适用\n`
  assert.ok(has(evaluateBundle({ ...base, planText: bodyVersion }), 'plan-ref'),
    '头部缺 protocol 版本行、正文提及 → 必须 red（旧实现绿）')
  const bodyStrategy = `${planOf(6)}\n\n## 备注\n\n- 策略: 通道=spawn；worker=research-worker；预算=12/8\n`
  const bodyFindings = evaluateBundle({ ...base, planText: bodyStrategy })
  assert.ok(bodyFindings.some(item => item.code === 'strategy-missing'),
    `正文策略行不能冒充头部（至少 warn）：${JSON.stringify(bodyFindings)}`)
  const bareHeader = planOf(6).replace('> protocol: v1', 'protocol: v1')
  assert.deepEqual(noRed(evaluateBundle({ ...base, planText: bareHeader })), [], '头部无 > 前缀的旧写法仍兼容')
})

// 负例留证 2026-11-11：BUG-054——修复前 cells 计数只认行首小写 `- lenses:`；`*`/`+`/缩进/大写均计 0，
// 超 cap 静默通过，且没有「读不出」的红。还原法 = countCellsOf 改回单条 `^-` 正则且删 cells-unparseable。
test('BUG-054 cells：lens 行变体计数一致；读不出 → red（不得计 0 静默放行）', () => {
  const quick = baseProtocol({ effort: { band: 'quick', band_v: 1, nodes_max: 6, cells_max: 2, waves_max: 5, allowed_depths: ['L0', 'L1'] } })
  quick.gates.hitl1 = 'none'
  quick.approval_basis = 'auto'
  quick.output = { shape: 'quick_answer', sections: ['answer', 'basis', 'limits'], length: { min: 300, max: 600, unit: 'words' }, format: 'md', audience: '采购' }
  const base = {
    protocol: quick,
    questionText: questionOf(quick, { protocolSection: projectionOf(quick), decisions: false }),
    planText: planOf(2, { depth: 'L0' }),
    auditText: '',
    hasSnapshot: false,
    runKind: 'quick_factual' as const,
  }
  const topics = (line: string) => ['# Topics — fixture', '', '## T1: 主问题', '', line].join('\n')
  for (const [label, line] of [
    ['模板写法', '- lenses: [a, b, c, d]'],
    ['星号清单', '* lenses: [a, b, c, d]'],
    ['加号清单', '+ lenses: [a, b, c, d]'],
    ['缩进清单', '  - lenses: [a, b, c, d]'],
    ['大写字段', '- Lenses: [a, b, c, d]'],
    ['无括号逗号', '- lenses: a, b, c, d'],
  ] as const) {
    const findings = evaluateBundle({ ...base, topicsText: topics(line) })
    assert.ok(has(findings, 'effort-contract'), `${label} 的 4 lens 超过 quick cap 2 必须红：${JSON.stringify(findings)}`)
  }
  const unparseable = evaluateBundle({ ...base, topicsText: topics('- lenses: [a, b, c, d') })
  assert.ok(has(unparseable, 'cells-unparseable'), `括号不成对的 lens 行必须红（不可计 0）：${JSON.stringify(unparseable)}`)
  assert.deepEqual(lensScanOf('* lenses: [a, b, a]').ids, ['a', 'b'], 'lensIds 与 countCells 同源解析')
})

// 负例留证 2026-11-11：BUG-056——修复前 nodes/cells 正则把 `≤` 写成必要条件、sections 只认
// `sections =`；行在场但读不出时静默跳过。还原法 = 恢复旧正则与 `!== undefined` 守卫。
test('BUG-056 §Protocol 行在场但数值 / 分节读不出 → red（不得跳过）', () => {
  const protocol = baseProtocol()
  const base = { protocol, planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const over = evaluateBundle({ ...base, questionText: questionOf(protocol, { bandLine: '- 投入: 18 节点 / 18 cells / L1–L2' }) })
  assert.ok(has(over, 'projection-number'), `无 ≤ 的上限也要解析并对账：${JSON.stringify(over)}`)
  const english = evaluateBundle({ ...base, questionText: questionOf(protocol, { bandLine: '- 投入: 12 nodes / 8 cells / L1–L2' }) })
  assert.equal(has(english, 'projection-number'), false, '英文单位 + 等值上限应绿')
  const bare = evaluateBundle({ ...base, questionText: questionOf(protocol, { bandLine: '- 投入: 12 / 8 / L1–L2' }) })
  assert.ok(has(bare, 'projection-number-unparseable'), `读不出节点/cells 必须红：${JSON.stringify(bare)}`)
  const colon = evaluateBundle({
    ...base,
    questionText: questionOf(protocol).replace('sections = decision / options / criteria / tradeoffs / risks', 'sections: decision'),
  })
  assert.ok(has(colon, 'projection-output'), `sections: 写法要解析并比对（缺 risks）必须红：${JSON.stringify(colon)}`)
  const alias = evaluateBundle({
    ...base,
    questionText: questionOf(protocol).replace('sections = decision / options / criteria / tradeoffs / risks', '分节 = decision'),
  })
  assert.ok(has(alias, 'projection-output-unparseable'), `读不出 sections 必须红：${JSON.stringify(alias)}`)
})

// 负例留证 2026-11-11：BUG-058——修复前 waveCountOf 返回 null（有环）被 checkEffortContract 当作
// 「无需检查」，有环 plan 零 finding。还原法 = 把 waves === null 分支改回 `waves !== null && …`。
test('BUG-058 有环 plan：交付审计 red plan-cycle（不可执行图不得给绿）', () => {
  const protocol = baseProtocol()
  const cyclic = [
    '# Plan — fixture', '', '> protocol: v1', '',
    '## 节点表', '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| W1.1 | — | active | deep-dive | q1 | analyst | W2.1 | evidence/t1.md | ok | 2 轮 | L1 | |',
    '| W2.1 | — | active | deep-dive | q2 | analyst | W1.1 | evidence/t2.md | ok | 2 轮 | L1 | |',
  ].join('\n')
  const base = { protocol, questionText: questionOf(protocol), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  assert.ok(has(evaluateBundle({ ...base, planText: cyclic }), 'plan-cycle'), '有环 plan 必须 red')
  assert.equal(has(evaluateBundle({ ...base, planText: planOf(6) }), 'plan-cycle'), false, '无环对照不得误报')
})

test('复合方法：method.id = 主方法，§研究方法 原文包含即通过', () => {
  const protocol = baseProtocol()
  protocol.method.id = '方案比较'
  protocol.method.adjustments = ['领域地图：铺底']
  const question = questionOf(protocol, { methodLine: '- 方法: 方案比较（主）+ 领域地图（铺底）；四字段见 §研究方法' })
    .replace('- 采用: 方案比较（P5 分派）', '- 采用: **方案比较 + 领域地图（维度化对比）合并**')
  const findings = evaluateBundle({ protocol, questionText: question, planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false })
  assert.deepEqual(noRed(findings), [], codes(findings).join(','))
  assert.equal(methodNameMatches('**方案比较 + 领域地图（维度化对比）合并**', '方案比较'), true)
  assert.equal(methodNameMatches('领域地图 + 方案比较', '方案比较'), true)
  assert.equal(methodNameMatches('领域地图', '方案比较'), false)
  // 盘上 4 个真实复合方法（表达层补篇 §4.1）：主方法 + 补法 → id 用主方法，原文包含即通过。
  const real = [
    ['领域地图 + 方案比较（维度化对比）合并', '领域地图'],
    ['方案比较（P5 分派）为主 + 领域地图铺底', '方案比较'],
    ['方案比较（主）+ 领域地图 + 主张核查', '方案比较'],
    ['领域地图（主）+ 方案比较 + 时间线与信号', '领域地图'],
  ]
  for (const [raw, id] of real) assert.equal(methodNameMatches(raw, id), true, `${raw} → ${id}`)
})

test('canonical / hash：稳定且改一字节即变；元数据不进 design body', () => {
  const protocol = baseProtocol()
  assert.equal(canonicalize({ b: 1, a: 2 }), '{\n  "a": 2,\n  "b": 1\n}\n')
  assert.equal(designSha256(protocol), designSha256({ ...protocol, status: 'draft', approved_at: null, approval_basis: null }))
  assert.equal(designSha256(protocol), designSha256({ ...protocol, created: '2026-01-01T00:00:00+08:00' }))
  assert.notEqual(designSha256(protocol), designSha256({ ...protocol, output: { ...protocol.output, audience: 'CFO' } }))
  assert.equal(typeof designSha256(protocol), 'string')
})

test('卡文：三场真实题面 ≤200 字（含脚本层授权时不删授权）', () => {
  const cases = [
    {
      protocol: baseProtocol(),
      question: 'DeepSeek vs OpenAI API 选型：上下文窗口、价格、限流',
      decision: '主调用供应商；预算未定',
      authorizedWave: 'W2 扇出 ×4',
    },
    {
      protocol: baseProtocol({ effort: { band: 'deep', band_v: 1, nodes_max: 12, cells_max: 12, waves_max: 7, allowed_depths: ['L1', 'L2', 'L3'] }, output: { shape: 'literature_review', sections: ['scope', 'corpus', 'threads', 'gaps', 'refs'], length: { min: 6000, max: 12000, unit: 'words' }, format: 'md', audience: '研究者' } }),
      question: 'LLM 长期记忆的学术图景（2024–2026）',
      decision: '是否立项；语料边界未定',
      authorizedWave: null,
    },
    {
      protocol: baseProtocol({ effort: { band: 'deep', band_v: 1, nodes_max: 12, cells_max: 12, waves_max: 7, allowed_depths: ['L1', 'L2', 'L3'] }, source_scope: { families: ['regulatory', 'official'], domains: ['eur-lex.europa.eu'], exclude_domains: [], recency: '18m', language: ['zh', 'en'], authority: 'primary' } }),
      question: '中欧美 AI 监管对模型提供者的义务对比',
      decision: '合规选型；法域范围待定',
      authorizedWave: 'W3 扇出 ×6',
    },
  ]
  for (const item of cases) {
    const text = cardTextOf(item)
    assert.ok(text.length <= 200, `${item.question} → ${text.length} 字\n${text}`)
  }
})

test('模板：protocol.json 可解析；占位符只报 schema 红、不抛', () => {
  const text = readFileSync(TEMPLATE, 'utf8')
  let parsed: unknown
  assert.doesNotThrow(() => { parsed = JSON.parse(text) })
  if (
    typeof parsed !== 'object'
    || parsed === null
    || !('schema' in parsed)
    || !('method' in parsed)
    || typeof parsed.method !== 'object'
    || parsed.method === null
    || !('fields' in parsed.method)
    || typeof parsed.method.fields !== 'object'
    || parsed.method.fields === null
    || !('source' in parsed.method.fields)
  ) {
    assert.fail('protocol.json template missing expected structure')
  }
  assert.equal(parsed.schema, PROTOCOL_SCHEMA)
  const findings = validateProtocol(parsed)
  assert.ok(findings.length > 0, '模板占位符应至少报一条 schema 红（提醒填写）')
  assert.equal(typeof parsed.method.fields.source, 'string')
})

test('§Protocol 投影：projectionOf 含 gate 要查的四要素', () => {
  const protocol = baseProtocol()
  const text = projectionOf(protocol)
  assert.ok(text.includes(`protocol: v${protocol.version}`))
  assert.ok(text.includes(protocol.method.id))
  assert.ok(text.includes('标准'))
  assert.ok(text.includes(protocol.output.shape))
  assert.ok(text.includes('protocol.json'))
})

test('辅助解析：methodAdoptedOf / decisionsProtocolVersionOf / countCellsOf / auditHashOf', () => {
  const protocol = baseProtocol()
  assert.equal(methodAdoptedOf(questionOf(protocol)), '方案比较（P5 分派）')
  assert.equal(decisionsProtocolVersionOf(questionOf(protocol)), 1)
  assert.equal(countCellsOf(topicsOf(6)), 6)
  assert.equal(countCellsOf('## T1\n- lenses: [a, b, a]\n## T2\n- lenses: []'), 2)
  assert.equal(auditHashOf('v1 design_sha256=' + 'a'.repeat(64), 1), 'a'.repeat(64))
  assert.equal(auditHashOf('v1 design_sha256 = ' + 'a'.repeat(64), 1), 'a'.repeat(64), '等号两侧空白仍可解析')
  assert.equal(auditHashOf('v1 design_sha256 =\u200B' + 'a'.repeat(64), 1), null, 'hash 内 ZWSP 不可解析')
  assert.equal(auditFingerprintLinePresent('v1 design_sha256 =\u200B' + 'a'.repeat(64), 1), true, '行在场（格式坏）必须可被识别为「在场但不可解析」')
  assert.equal(auditFingerprintLinePresent('no fingerprint here', 1), false, '真正缺席走首次 --write 的 warn')
})

test('legacy / no-protocol：旧 bundle warning 退出，新 bundle 红', () => {
  const legacy = asFindings(evaluateBundle({ protocol: null, legacy: true }))
  assert.deepEqual(legacy.map(item => item.code), ['legacy-not-applicable'])
  assert.ok(legacy[0] !== undefined)
  assert.equal(legacy[0].level, 'warning')
  assert.ok(has(evaluateBundle({ protocol: null }), 'no-protocol'))
})

test('deviations：未知维度 / 空 why → 红', () => {
  const protocol = baseProtocol()
  protocol.deviations = [{ dimension: 'style', from: 'a', to: 'b', why: '', authority: 'user' }]
  assert.ok(has(validateProtocol(protocol), 'deviation-shape'))
})

// 负例留证 2026-11-13：BUG-153——protocol/v1.json = {} 也 PASS；历史快照需合法 schema/version/指纹。
test('BUG-153 协议快照内容：空对象/错版 RED，合法 v1 快照 PASS', () => {
  const protocol = baseProtocol({ version: 2 })
  const base = { protocol, questionText: questionOf(protocol), planText: planOf(6, { version: 2 }), topicsText: topicsOf(6), auditText: '', hasSnapshot: true }
  assert.ok(has(evaluateBundle({ ...base, snapshot: {} }), 'protocol-snapshot'))
  const wrong = baseProtocol({ version: 99 })
  assert.ok(has(evaluateBundle({ ...base, snapshot: wrong }), 'protocol-snapshot'))
  const good = evaluateBundle({ ...base, snapshot: baseProtocol() })
  assert.equal(has(good, 'protocol-snapshot'), false, JSON.stringify(good.filter(f => f.level === 'red')))
})

// 负例留证 2026-11-14：BUG-171——v3 只查 v2，protocol/v1.json={} 仍 PASS。红配方：把
// checkAudit 的 chain 退回单值 `snapshot`（只看 v-1）→ 下方 bad/missing 两例变绿。
test('BUG-171 协议版本链：v3 逐份校验 v1/v2；v1={} / 缺 v1 → 红', () => {
  const protocol = baseProtocol({ version: 3 })
  const base = { protocol, questionText: questionOf(protocol), planText: planOf(6, { version: 3 }), topicsText: topicsOf(6), auditText: '', hasSnapshot: true }
  const bad = evaluateBundle({ ...base, snapshots: [
    { version: 1, present: true, value: {} },
    { version: 2, present: true, value: baseProtocol({ version: 2 }) },
  ] })
  assert.ok(has(bad, 'protocol-snapshot'), 'v1={} 必须红')
  const missing = evaluateBundle({ ...base, snapshots: [
    { version: 2, present: true, value: baseProtocol({ version: 2 }) },
  ] })
  assert.ok(has(missing, 'protocol-snapshot'), '缺 v1 必须红')
  const missingV2 = evaluateBundle({ ...base, snapshots: [
    { version: 1, present: true, value: baseProtocol() },
  ] })
  assert.ok(has(missingV2, 'protocol-snapshot'), 'v3 缺上一版 v2 快照同样必须红')
  const good = evaluateBundle({ ...base, snapshots: [
    { version: 1, present: true, value: baseProtocol() },
    { version: 2, present: true, value: baseProtocol({ version: 2 }) },
  ] })
  assert.equal(has(good, 'protocol-snapshot'), false, JSON.stringify(good.filter(f => f.level === 'red')))
})

// 负例留证 2026-11-18：BUG-255——删映射检查或把 final 映射节删掉 → 用例红；还原 → 绿。
// ── BUG-255：protocol.output.sections → final H2（2026-11-18）────────────────────
test('final 覆盖 protocol.output.sections 的映射节；缺节红（BUG-255）', async () => {
  const { checkFinalSections } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const protocol = baseProtocol({ output: { ...baseProtocol().output, sections: ['decision', 'options', 'criteria', 'tradeoffs', 'risks'] } })
  const good = '# Final\n\n## 决策摘要\n\n## 备选与取舍\n\n## 关键依据\n\n## 目前不能判断\n'
  assert.deepEqual(checkFinalSections(protocol, good), [])
  const bad = good.replace('## 决策摘要\n', '')
  const red = asFindings(checkFinalSections(protocol, bad))
  assert.equal(red.length, 1)
  assert.ok(red[0] !== undefined)
  assert.match(red[0].message, /decision/)
  const custom = asFindings(checkFinalSections(baseProtocol({ output: { ...baseProtocol().output, sections: ['foo'] } }), '# Final\n\n## 决策摘要\n'))
  assert.equal(custom.length, 1)
  assert.ok(custom[0] !== undefined)
  assert.match(custom[0].message, /foo/)
  assert.deepEqual(checkFinalSections(protocol, ''), [], 'final 缺席不在此判（交付门管）')
})

// 负例留证 2026-11-19：BUG-307 / BUG-312 / BUG-313——缺库红、threshold 只查 critical、长度剔除代码/URL/表格。
// 负例留证 2026-11-18：BUG-271 / BUG-272 / BUG-273 / BUG-276 / BUG-278 / BUG-287 / BUG-289——低质证据、过短 final、sha 漂移、waves 超预算各自红。
// ── BUG-271 / 272 / 276 / 278：protocol 承诺的下游消费 ────────────────────────
test('evidence_threshold：evidence quality 低于门槛 → 红（BUG-271）', () => {
  const protocol = baseProtocol({ gates: { ...baseProtocol().gates, evidence_threshold: 'A' } })
  const findings = evaluateBundle({
    protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false,
    evidences: [{ file: 'evidence/e.md', quality: 'C' }], criticalEvidence: ['evidence/e.md'],
  })
  assert.ok(has(findings, 'evidence-threshold'))
  const ok = evaluateBundle({
    protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false,
    evidences: [{ file: 'evidence/e.md', quality: 'A' }], criticalEvidence: ['evidence/e.md'],
  })
  assert.ok(!has(ok, 'evidence-threshold'))
})

test('evidence_threshold：非 A-D 的非法质量等级必须点名（不得被当成低质静默）', () => {
  const protocol = baseProtocol({ gates: { ...baseProtocol().gates, evidence_threshold: 'A' } })
  const findings = evaluateBundle({
    protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false,
    evidences: [{ file: 'evidence/e.md', quality: 'Z' }], criticalEvidence: ['evidence/e.md'],
  })
  assert.ok(findings.some(f => f.code === 'evidence-threshold' && f.message.includes('不是 A-D')), JSON.stringify(findings))
})

test('output.length：final 低于 min → 红；区间内 → 绿（BUG-272）', () => {
  const protocol = baseProtocol({ output: { ...baseProtocol().output, length: { min: 50, max: 120, unit: 'words' } } })
  const short = '# Final\n\n## 决策摘要\n\n## 备选与取舍\n\n## 关键依据\n\n## 目前不能判断\n\n短。\n'
  const findings = evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false, finalText: short })
  assert.ok(has(findings, 'output-length'))
  const long = short + '\n' + Array.from({ length: 70 }, () => '词').join(' ')
  const ok = evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false, finalText: long })
  assert.ok(!has(ok, 'output-length'))
})

test('method.library_fields_sha256：从方法库字段重算；漂移 → 红（BUG-276）', async () => {
  const { libraryFieldsSha } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const fields = { source: '官方页', verify: '交叉', report: '对比表', limit: '不替用户决定' }
  const sha = libraryFieldsSha(fields)
  const protocol = baseProtocol({ method: { ...baseProtocol().method, kind: 'library', library_name: '格局调研', library_fields_sha256: sha, fields } })
  const ok = evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false, methodLibraryEntry: { name: '格局调研', fields } })
  assert.ok(!has(ok, 'method-library'))
  const drift = evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false, methodLibraryEntry: { name: '格局调研', fields: { ...fields, source: '改过' } } })
  assert.ok(has(drift, 'method-library'))

  // V7 硬边界：6 字段路由头（一句话/何时用）加入 method-library.md 后，4 字段 sha256 必须保持逐比特相同
  const { methodLibraryEntryOf } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const lib4 = '## 格局调研\n- 找来源: 官方页\n- 怎么核实: 交叉\n- 报告怎么写: 对比表\n- 不承诺: 不替用户决定\n'
  const lib6 = '## 格局调研\n- 一句话: 定位竞争格局\n- 何时用: 赛道扫描\n- 找来源: 官方页\n- 怎么核实: 交叉\n- 报告怎么写: 对比表\n- 不承诺: 不替用户决定\n'
  const e4 = methodLibraryEntryOf({ protocol, libraryText: lib4, found: true })
  const e6 = methodLibraryEntryOf({ protocol, libraryText: lib6, found: true })
  assert.ok(e4 !== null && e4 !== undefined && e6 !== null && e6 !== undefined)
  assert.equal(libraryFieldsSha(e6.fields), sha)
  assert.equal(libraryFieldsSha(e6.fields), libraryFieldsSha(e4.fields))
})

test('waves 超预算 → 红；deviations 显式批准 → 不拦（BUG-278）', () => {
  const protocol = baseProtocol({ effort: { ...baseProtocol().effort, waves_max: 0 } })
  const red = evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(1), topicsText: topicsOf(1), auditText: '', hasSnapshot: false })
  assert.ok(has(red, 'effort-contract'))
  const waived = baseProtocol({
    effort: { ...baseProtocol().effort, waves_max: 0 },
    deviations: [{ dimension: 'effort.waves_max', from: 6, to: 1, why: '用户批准扩 wave', authority: 'user' }],
  })
  const ok = evaluateBundle({ protocol: waived, questionText: questionOf(waived), planText: planOf(1), topicsText: topicsOf(1), auditText: '', hasSnapshot: false })
  assert.ok(!has(ok, 'effort-contract'))
})

// 负例留证 2026-11-18：BUG-273——claim_verification=off / critic=report|none|light 时 claim 裁决豁免（需 approval_basis）。
test('gates.claim_verification/critic → claim 裁决是否必需（BUG-273）', async () => {
  const { claimVerificationRequired } = await import('../../../checks/lib/gates/protocol-core.ts')
  assert.equal(claimVerificationRequired({ claim_verification: 'on', critic: 'both' }), true)
  assert.equal(claimVerificationRequired({ claim_verification: 'on', critic: 'claim' }), true)
  assert.equal(claimVerificationRequired({ claim_verification: 'off', critic: 'both' }), false)
  assert.equal(claimVerificationRequired({ claim_verification: 'on', critic: 'report' }), false)
  assert.equal(claimVerificationRequired({ claim_verification: 'on', critic: 'none' }), false)
})

test('gates.critic light/report/none/claim/both → claim 政策（BUG-287）', async () => {
  const { claimPolicyOf } = await import('../../../checks/lib/gates/protocol-core.ts')
  assert.equal(claimPolicyOf({ claim_verification: 'off', critic: 'both' }), 'none')
  assert.equal(claimPolicyOf({ claim_verification: 'on', critic: 'none' }), 'none')
  assert.equal(claimPolicyOf({ claim_verification: 'on', critic: 'report' }), 'none')
  assert.equal(claimPolicyOf({ claim_verification: 'on', critic: 'light' }), 'claims')
  assert.equal(claimPolicyOf({ claim_verification: 'on', critic: 'claim' }), 'full')
  assert.equal(claimPolicyOf({ claim_verification: 'on', critic: 'both' }), 'full')
})

// 负例留证 2026-12-13：BUG-786——method.kind='library' 且 library_fields_sha256=null 时 checkMethodLibrary 整段跳过核对，
// 导致缺库、幻觉 library_name、method.fields 篡改与非 library 误填 library_name/sha256 全数 fail-open PASS。
// 红配方：把 checkMethodLibrary 退回 `if (!method.library_fields_sha256) return []` → 下方 BUG-289/307/786 用例全红。
test('BUG-289 / BUG-307 / BUG-786：kind=library（含 sha256=null）必核库与四字段；非 library 禁带库字段', async () => {
  const { checkMethodLibrary, libraryFieldsSha } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const fields = { source: '官方页优先', verify: '同维度对齐', report: '对比表+取舍', limit: '不替用户决定偏好' }
  const protocol = baseProtocol({ method: { ...baseProtocol().method, kind: 'library', library_name: '格局调研', library_fields_sha256: '0'.repeat(64) } })
  assert.equal(checkMethodLibrary(protocol, undefined).length, 1, '声明 sha 但缺库 → 红（307）')
  assert.equal(checkMethodLibrary(protocol, null).length, 1)

  // BUG-786 ①：Goal A 口径（kind='library', library_fields_sha256=null）缺库 / 缺条目 / 缺 library_name 必红
  const noSha = baseProtocol({ method: { ...baseProtocol().method, kind: 'library', library_name: '格局调研', library_fields_sha256: null, fields } })
  assert.equal(checkMethodLibrary(noSha, undefined).length, 1, 'kind=library 且 sha=null 时缺 method-library.md 必红')
  assert.equal(checkMethodLibrary(noSha, null).length, 1, 'kind=library 且 sha=null 时条目不存在必红')
  const noLibName = baseProtocol({ method: { ...baseProtocol().method, kind: 'library', library_name: null, library_fields_sha256: null, fields } })
  assert.equal(checkMethodLibrary(noLibName, null).length, 1, 'kind=library 缺 library_name 必红')

  // BUG-786 ②：kind='library' 且 sha=null 时条目四字段一致 → PASS；四字段任一漂移或缺失 → 红
  assert.deepEqual(checkMethodLibrary(noSha, { name: '格局调研', fields }), [], 'kind=library + sha=null + 四字段一致 → PASS')
  assert.equal(
    checkMethodLibrary(noSha, { name: '格局调研', fields: { ...fields, verify: '篡改过的核实' } }).length,
    1,
    'kind=library + sha=null 时四字段漂移必红',
  )
  const shaMatch = {
    ...baseProtocol(),
    method: { id: '方案比较', kind: 'library', library_name: '格局调研', library_fields_sha256: libraryFieldsSha(fields), adjustments: [] },
  }
  assert.deepEqual(checkMethodLibrary(shaMatch, { name: '格局调研', fields }), [], 'sha 非 null 且匹配库条目 → PASS')

  // BUG-786 ③：非 library（preset/custom）携带非空 library_name 或非空 library_fields_sha256 → 红
  const badPresetName = baseProtocol({ method: { ...baseProtocol().method, kind: 'preset', library_name: '格局调研', library_fields_sha256: null } })
  assert.equal(checkMethodLibrary(badPresetName, null).length, 1, 'kind=preset 不得携带非空 library_name')
  const badPresetSha = baseProtocol({ method: { ...baseProtocol().method, kind: 'preset', library_name: null, library_fields_sha256: '0'.repeat(64) } })
  assert.equal(checkMethodLibrary(badPresetSha, null).length, 1, 'kind=preset 不得携带非空 library_fields_sha256')
  assert.deepEqual(checkMethodLibrary(baseProtocol(), null), [], '正常 preset 且两字段皆 null → PASS')
})

// 负例留证 2026-12-13：BUG-806——checkMethodLibrary 缺 method 直接 TypeError；有 sha 时早退跳过明文 fields；
// checkEvidenceThreshold 把 undefined 评级 continue 掉且 deviations 用子串匹配（e10 豁免 e1）。
// 红配方：恢复 `method.library_fields_sha256` 直读 / hasSha 早退 / `devs.includes(stem)` → 下方四组断言转绿。
test('BUG-806：method 缺失不崩、哈希真时明文仍须一致、空白评级必红、deviations 边界精确', async () => {
  const { checkMethodLibrary, libraryFieldsSha } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const fields = { source: '官方页优先', verify: '同维度对齐', report: '对比表+取舍', limit: '不替用户决定偏好' }

  const protocol = baseProtocol()
  delete (protocol as { method?: unknown }).method
  const crash = checkMethodLibrary(protocol, null)
  assert.equal(crash.length, 1)
  assert.equal(crash[0]?.level, 'red')
  assert.match(crash[0]?.message ?? '', /method/)

  const tampered = baseProtocol({
    method: {
      ...baseProtocol().method,
      kind: 'library',
      library_name: '格局调研',
      library_fields_sha256: libraryFieldsSha(fields),
      fields: { ...fields, verify: 'TAMPERED' },
    },
  })
  const tamperedFindings = checkMethodLibrary(tampered, { name: '格局调研', fields })
  assert.equal(tamperedFindings.length, 1, '哈希正确但明文 fields 被篡改必须红')
  assert.equal(tamperedFindings[0]?.level, 'red')

  const ok = baseProtocol({
    method: {
      ...baseProtocol().method,
      kind: 'library',
      library_name: '格局调研',
      library_fields_sha256: libraryFieldsSha(fields),
      fields,
    },
  })
  assert.deepEqual(checkMethodLibrary(ok, { name: '格局调研', fields }), [], '哈希与明文均一致 → 绿')

  const threshold = baseProtocol({ gates: { ...baseProtocol().gates, evidence_threshold: 'B' } })
  const blank = asFindings(checkEvidenceThreshold(
    threshold,
    [{ file: 'evidence/e2.md', quality: '' }, { file: 'evidence/e3.md', quality: 'garbage' }],
    'deep',
    ['evidence/e2.md', 'evidence/e3.md'],
  ))
  assert.equal(blank.length, 2, '空白/乱填 quality 的关键证据必须红，不得静默跳过')
  assert.ok(blank.every(f => f.level === 'red'))

  const e10 = asFindings(checkEvidenceThreshold(
    { ...threshold, deviations: ['evidence/e10.md'] },
    [{ file: 'evidence/e1.md', quality: 'D' }],
    'deep',
    ['evidence/e1.md'],
  ))
  assert.equal(e10.length, 1)
  assert.equal(e10[0]?.level, 'red', 'e10 的 deviations 不得豁免 e1')
  const e1 = asFindings(checkEvidenceThreshold(
    { ...threshold, deviations: ['evidence/e1.md'] },
    [{ file: 'evidence/e1.md', quality: 'D' }],
    'deep',
    ['evidence/e1.md'],
  ))
  assert.equal(e1.length, 1)
  assert.equal(e1[0]?.level, 'warning', '精确 e1 deviations 降为 warning')
})

test('BUG-312：threshold 只查 critical claims 的证据；非关键低质不误红', () => {
  const protocol = baseProtocol({ gates: { ...baseProtocol().gates, evidence_threshold: 'A' } })
  const evidences = [{ file: 'evidence/critical.md', quality: 'C' }, { file: 'evidence/background.md', quality: 'C' }]
  const scoped = evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false, evidences, criticalEvidence: ['evidence/critical.md'] })
  assert.equal(scoped.filter(f => f.code === 'evidence-threshold').length, 1)
  const all = evaluateBundle({ protocol, questionText: questionOf(protocol), planText: planOf(6), topicsText: topicsOf(6), auditText: '', hasSnapshot: false, evidences, criticalEvidence: null })
  assert.equal(all.filter(f => f.code === 'evidence-threshold').length, 0, '未知 critical 范围不得逐卡比')
  assert.equal(all.filter(f => f.code === 'evidence-threshold-unscoped').length, 1)
})

test('BUG-313：长度只计散文，代码/URL/表格不计', async () => {
  const { countLength } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const prose = '这是 一段 中文 散文'
  const noisy = prose + '\n\n```\nconst x = 1\n```\n\nhttps://example.com/very/long/path\n\n| a | b |\n|---|---|\n| 1 | 2 |\n'
  assert.equal(countLength(prose, 'words'), countLength(noisy, 'words'))
})


// 负例留证 2026-11-21：BUG-329——critical 范围未知（claims 不可读/缺席）时不得把全部 evidence 当关键证据逐卡比。
test('BUG-329：critical 范围未知 → 只给 notice，不逐卡比 quality', () => {
  const protocol = baseProtocol({ gates: { ...baseProtocol().gates, evidence_threshold: 'A' } })
  const unknown = checkEvidenceThreshold(protocol, [{ file: 'background.md', quality: 'C' }], 'deep', null)
  assert.equal(unknown.length, 1)
  assert.ok(unknown[0] !== undefined)
  assert.equal(unknown[0].code, 'evidence-threshold-unscoped')
  assert.equal(unknown[0].level, 'warning')
  const scoped = asFindings(checkEvidenceThreshold(
    protocol,
    [{ file: 'background.md', quality: 'C' }, { file: 'crit.md', quality: 'C' }],
    'deep',
    ['crit.md'],
  ))
  assert.equal(scoped.length, 1)
  assert.ok(scoped[0] !== undefined)
  assert.match(scoped[0].message, /crit\.md/)
  assert.deepEqual(checkEvidenceThreshold(protocol, [{ file: 'background.md', quality: 'C' }], 'deep', []), [])
})

// 负例留证 2026-11-23：BUG-403——protocol-audit CLI 自带方法库影子解析：
//   ① 用 startsWith('## ' + name) 命中前缀同名条目（「方案比较」抢走「方案」的字段）；
//   ② candidates.find() 的 undefined 落进 `!== null` 分支被吞成 null，使 checkMethodLibrary 的
//      「找不到方法库文件」(BUG-307) 分支成为死代码。
// 红配方：把 methodLibraryEntryOf 退回前缀 startsWith 匹配，或让 evaluateBundle 吞掉显式 undefined。
test('BUG-403 方法库条目解析：精确名称匹配（前缀同名不抢）+ 文件缺失保持 undefined', async () => {
  const { methodLibraryEntryOf } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const libraryText = [
    '## 方案比较（2026-11-20，用户）',
    '- 找来源: source-long',
    '- 怎么核实: verify-long',
    '- 报告怎么写: report-long',
    '- 不承诺: limit-long',
    '',
    '## 方案（2026-11-21，用户）',
    '- 找来源：source-short',
    '- 怎么核实: verify-short',
    '- 报告怎么写: report-short',
    '- 不承诺: limit-short',
    '',
  ].join('\n')
  const fields = { source: 'source-short', verify: 'verify-short', report: 'report-short', limit: 'limit-short' }
  const protocol = baseProtocol({ method: { ...baseProtocol().method, library_name: '方案', fields, library_fields_sha256: 'a'.repeat(64) } })

  const found = methodLibraryEntryOf({ protocol, libraryText, found: true })
  assert.ok(found !== null && found !== undefined)
  assert.equal(found.name, '方案')
  assert.deepEqual(found.fields, fields)

  // 文件不在场：必须保留 undefined（= core 的「找不到方法库文件」，BUG-307），不是 null。
  assert.equal(methodLibraryEntryOf({ protocol, libraryText: '', found: false }), undefined)
  // 文件在场但无此条目：null（= 「方法库里找不到」）。
  assert.equal(methodLibraryEntryOf({ protocol, libraryText: '## 别的（2026-11-20）\n- 找来源: x\n', found: true }), null)
  // 协议没声明库 → 不解析条目（null）且不去看文件。
  const noLibrary = baseProtocol()
  assert.equal(methodLibraryEntryOf({ protocol: noLibrary, libraryText, found: false }), null)
})

// 负例留证 2026-11-23：BUG-403——CLI 壳不得再留一份影子字段解析（单事实源 = foldLibrary /
// methodLibraryEntryOf）。红配方：在 protocol-audit.mjs 里重新写 `startsWith('## ' + name)`。
test('BUG-403 protocol-audit CLI 复用 core 的条目解析，不再内联影子 parser', () => {
  const source = readFileSync(resolve(ROOT, 'checks/run-gates/protocol-audit.ts'), 'utf8')
  assert.doesNotMatch(source, /startsWith\('## ' \+ name\)/, '仍保留前缀撞库的影子解析')
  assert.match(source, /methodLibraryEntryOf/, 'CLI 必须调用 core 的条目解析')
  assert.doesNotMatch(source, /if \(foundLibrary !== null\)/, 'undefined 仍被折成 null（BUG-307 分支死代码）')
})

// 负例留证 2026-11-28：BUG-484——checkFinalSections 仅精确匹配 5 键 H2（带序号/括注的 `## 1. 判决（首屏）`、
// `## 8. 覆盖与不可判` 误红），且已记入 deviations 的 C 级例外仍被 evidence-threshold 硬红。
// 红配方：把 checkFinalSections 改回精确 `headings.has(expected)` 或去掉 deviations 例外降级 → 本例红。
test('BUG-484：checkFinalSections 支持编号/括注与语义别名对齐，且已记 deviations 的证据门槛例外降级为 warning', async () => {
  const { checkFinalSections } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const protocol = baseProtocol({
    output: {
      ...baseProtocol().output,
      sections: ['decision', '产品线与变化', 'risks', 'coverage'],
    },
  })
  const numberedFinal = [
    '# 报告',
    '',
    '## 1. 判决（首屏）',
    '',
    '## 2. 产品线与变化（近 12 个月）',
    '',
    '## 3. 落地条件与风险',
    '',
    '## 8. 覆盖与不可判',
  ].join('\n')
  assert.deepEqual(checkFinalSections(protocol, numberedFinal), [], '编号+括注+语义别名 H2 应匹配通过')

  // 负控：确实缺失章节仍必须 RED
  const missingFinal = '# 报告\n\n## 1. 判决（首屏）\n'
  const missingRes = asFindings(checkFinalSections(protocol, missingFinal))
  assert.ok(missingRes.some(f => f.code === 'final-sections' && f.message.includes('产品线与变化')))

  // deviations 显式记录接受 C 级例外 → 降为 warning；未记 deviations → 仍 RED
  const protoWithDev = baseProtocol({
    gates: { ...baseProtocol().gates, evidence_threshold: 'B' },
    deviations: ['接受 evidence/t3-d.md（quality=C）作为 C9 唯一源，已标单源待破'],
  })
  const waived = checkEvidenceThreshold(protoWithDev, [{ file: 'evidence/t3-d.md', quality: 'C' }], 'other', ['evidence/t3-d.md'])
  assert.equal(waived.some(f => f.level === 'red'), false, 'deviations 已记例外不应硬红')
  assert.ok(waived.some(f => f.level === 'warning' && f.code === 'evidence-threshold'))

  const unwaived = checkEvidenceThreshold(
    baseProtocol({ gates: { ...baseProtocol().gates, evidence_threshold: 'B' }, deviations: [] }),
    [{ file: 'evidence/t3-d.md', quality: 'C' }],
    'other',
    ['evidence/t3-d.md'],
  )
  assert.ok(unwaived.some(f => f.level === 'red' && f.code === 'evidence-threshold'), '未记 deviations 仍必须 RED')
})

// 负例留证 2026-11-28：BUG-489——中文 full_report 的 protocol.output.sections 使用自定义英文 slug 时，
// checkFinalSections 按原样字面匹配中文 H2 必红 6 条。
// 红配方：去掉 checkFinalSections 对中文报告自定义英文 slug 的 `final-sections-unmapped` warning 分支 → 本例红。
test('BUG-489：中文 full_report 自定义英文 slug 在剩余中文 H2 数足够时降级为 final-sections-unmapped warning，缺节/英文报告/中文节缺失仍 RED', async () => {
  const { checkFinalSections } = await import('../../../checks/lib/gates/protocol-audit-core.ts')

  // 1) drt_huawei-ascend-dd 同构：8 节（decision + 6 自定义英文 slug + coverage）配 8 个中文 H2 → 0 RED + 6 warning
  const protocol = baseProtocol({
    output: {
      ...baseProtocol().output,
      shape: 'full_report',
      sections: [
        'decision',
        'product-and-changes',
        'landscape',
        'business-model',
        'dependency-boundaries',
        'frontline-negative',
        'landing-and-risks',
        'coverage',
      ],
    },
  })
  const fullCnFinal = [
    '# 华为昇腾调研报告',
    '## 1. 判决（首屏）',
    '## 2. 产品与近 12 个月变化',
    '## 3. 生态与竞争格局',
    '## 4. 商业模式与定价结构',
    '## 5. 依赖边界与替代约束',
    '## 6. 一线负面反馈与痛点',
    '## 7. 落地条件与风险',
    '## 8. 覆盖与不可判',
  ].join('\n\n')
  const findings = checkFinalSections(protocol, fullCnFinal)
  assert.equal(findings.filter(f => f.level === 'red').length, 0, '自定义英文 slug 配齐中文 H2 不应硬红')
  const warns = findings.filter(f => f.level === 'warning' && f.code === 'final-sections-unmapped')
  assert.equal(warns.length, 6, '6 个自定义英文 slug 应显式降级为 final-sections-unmapped warning 交由 critic 核验')

  // 2) 负控 1：真正漏写节（剩余中文 H2 数不足以覆盖自定义英文 slug 数）→ 必须 RED
  const truncatedFinal = [
    '# 报告',
    '## 1. 判决（首屏）',
    '## 2. 产品与变化',
    '## 8. 覆盖与不可判',
  ].join('\n\n')
  const truncatedRes = checkFinalSections(protocol, truncatedFinal)
  assert.ok(truncatedRes.some(f => f.level === 'red' && f.code === 'final-sections'), '漏节时必须维持 RED')

  // 3) 负控 2：纯英文报告缺自定义英文 slug → 必须 RED
  const enProto = baseProtocol({ output: { ...baseProtocol().output, sections: ['summary', 'landscape'] } })
  const enFinal = '# Report\n\n## Summary\n\n## Appendix\n'
  const enRes = asFindings(checkFinalSections(enProto, enFinal))
  assert.ok(enRes.some(f => f.level === 'red' && f.code === 'final-sections' && f.message.includes('landscape')), '英文报告缺英文 slug 必须 RED')

  // 4) 负控 3：中文报告写的是中文自定义节名但正文缺失，或缺失内置标准键 decision → 必须 RED
  const cnCustomProto = baseProtocol({ output: { ...baseProtocol().output, sections: ['decision', '商业模式', 'coverage'] } })
  const missingCnCustom = '# 报告\n\n## 1. 判决\n\n## 2. 别的话题\n\n## 3. 覆盖与不可判\n'
  const cnCustomRes = asFindings(checkFinalSections(cnCustomProto, missingCnCustom))
  assert.ok(cnCustomRes.some(f => f.level === 'red' && f.code === 'final-sections' && f.message.includes('商业模式')), '中文自定义节缺失必须 RED')

  const missingBuiltin = asFindings(checkFinalSections(protocol, fullCnFinal.replace('## 1. 判决（首屏）', '## 1. 引言')))
  assert.ok(missingBuiltin.some(f => f.level === 'red' && f.code === 'final-sections' && f.message.includes('decision')), '内置标准键缺失必须 RED')
})

test('EXP-049 protocol-audit BOM：UTF-8 BOM 开头的 protocol.json 与 claims.json 正常解析不失败', async () => {
  const { readProtocol } = await import('../../../checks/run-gates/protocol-audit.ts')
  const { parseJsonNoBom } = await import('../../../checks/lib/shared/frontmatter.ts')
  const dir = makeTempDir(join(osTmpdir(), 'proto-bom-'))
  try {
    mkdirSync(join(dir, 'review'), { recursive: true })
    writeFileSync(join(dir, 'protocol.json'), `\uFEFF${JSON.stringify(baseProtocol())}`)
    const parsed = readProtocol(dir)
    assert.equal(parsed.error, undefined)
    const proto: unknown = parsed.protocol
    if (typeof proto !== 'object' || proto === null || !('version' in proto)) {
      assert.fail('readProtocol should return protocol object')
    }
    assert.equal(proto.version, 1)
    const claimsBom: unknown = parseJsonNoBom('\uFEFF{"version":2,"finalRef":1,"claims":[{"id":"C1","text":"x","critical":true,"evidence":["evidence/e1.md"]}]}')
    if (typeof claimsBom !== 'object' || claimsBom === null || !('claims' in claimsBom) || !Array.isArray(claimsBom.claims)) {
      assert.fail('parseJsonNoBom should return claims array')
    }
    const claims = claimsBom.claims.filter((_item): _item is unknown => true)
    assert.equal(claims.length, 1)
  } finally {
    removeDir(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-20：BUG-875——validateDeviations 只允许 deviation 对象，checkEvidenceThreshold
// 却只 filter `typeof d === 'string'` → 合法结构化偏差永远不豁免（死代码），合法 run 被假红卡。
test('BUG-875：结构化 gates 偏差对象可豁免 evidence-threshold（warning）；无偏差/异维仍红', () => {
  const gates = { ...baseProtocol().gates, evidence_threshold: 'A' }
  const deviation = { dimension: 'gates.evidence_threshold', from: 'A', to: 'B', why: '接受 evidence/e1.md 的 B 级作为关键证据（用户批准）', authority: 'user' }
  const withDev = baseProtocol({ gates, deviations: [deviation] })
  assert.deepEqual(validateProtocol(withDev).filter(f => f.level === 'red'), [], '合法结构化 deviation 不得有 shape 红')
  const waived = checkEvidenceThreshold(withDev, [{ file: 'evidence/e1.md', quality: 'B' }], 'other', ['evidence/e1.md'])
  assert.equal(waived.length, 1)
  assert.equal(waived[0]?.level, 'warning', '结构化偏差必须把低质关键证据降为 warning')
  assert.match(waived[0]?.message ?? '', /deviations/)

  const noDev = baseProtocol({ gates })
  const red = checkEvidenceThreshold(noDev, [{ file: 'evidence/e1.md', quality: 'B' }], 'other', ['evidence/e1.md'])
  assert.equal(red[0]?.level, 'red', '无偏差负控必须红')

  const unrelated = baseProtocol({ gates, deviations: [{ dimension: 'effort.waves_max', from: 6, to: 1, why: '点名 evidence/e1.md 但维度不是 gates', authority: 'user' }] })
  const stillRed = checkEvidenceThreshold(unrelated, [{ file: 'evidence/e1.md', quality: 'B' }], 'other', ['evidence/e1.md'])
  assert.equal(stillRed[0]?.level, 'red', '非 gates 维度偏差不得豁免阈值门')
})

// 负例留证 2026-12-21：BUG-892——checkFinalSections / sectionOf / decisionsLines 直接读原始行，
// 代码围栏里的 `## 决策摘要` / `## Protocol` / `- HITL2 定稿` 能冒充真实结构。
// 红配方：去掉任一处的 maskMarkdownLines → 本用例红。
test('BUG-892 Markdown 结构判据先 mask：围栏里的标题/决策行不算', async () => {
  const { checkFinalSections } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const { sectionOf } = await import('../../../checks/lib/gates/protocol-core.ts')
  const { decisionsLines, isHitl2DecisionMention } = await import('../../../packages/deep-research-pack/src/lib/review/review-readiness.ts')

  const protocol = baseProtocol({ output: { ...baseProtocol().output, sections: ['decision', 'criteria'] } })
  const fenced = '# F\n\n```markdown\n## 决策摘要\n## 关键依据\n```\n'
  assert.equal(checkFinalSections(protocol, fenced).filter(f => f.level === 'red').length, 2, '围栏内标题不得满足 final 节')
  assert.deepEqual(checkFinalSections(protocol, '# F\n\n## 决策摘要\n\nx\n\n## 关键依据\n\ny\n'), [], '正控：真实 H2 满足')

  assert.equal(sectionOf('# Q\n\n```markdown\n## Protocol（v1）\n```\n\n## HITL1\n', /^##\s*Protocol/m), null, '围栏里的 Protocol 不是节')
  assert.ok(sectionOf('# Q\n\n## Protocol（v1）\n- 方法: x\n', /^##\s*Protocol/m) !== null, '正控：真实 Protocol 节')

  const fencedDec = decisionsLines('# Q\n\n## Decisions\n\n```markdown\n- 2026-12-21 HITL2 定稿\n```\n')
  assert.equal(fencedDec.some(isHitl2DecisionMention), false, '围栏里的 HITL2 行不是拍板记录')
  assert.equal(decisionsLines('# Q\n\n## Decisions\n\n- 2026-12-21 HITL2 定稿\n').some(isHitl2DecisionMention), true, '正控：真实 HITL2 行')
})

// 负例留证 2026-12-21：BUG-911——围栏示例 `## Wave 执行` + `research-wave` 让 hasWave 派生
// workers.wave=research-wave，checkStrategy 的 workflow-without-wave 判据因此放行。红配方：
// hasWave 改回未掩码 planText → 本例不再有 strategy-workflow-without-wave。
test('BUG-911：声明 workflow 但 Wave 只在围栏示例里 → strategy-workflow-without-wave red', () => {
  const protocol = baseProtocol()
  const base = { protocol, questionText: questionOf(protocol), topicsText: topicsOf(6), auditText: '', hasSnapshot: false }
  const withLine = (line: string) => planOf(6).replace('> protocol: v1', `> protocol: v1\n> - 策略: ${line}`)
  const fencedWave = '\n\n```md\n## Wave 执行\n\nW2：lens-fanout ×2；executor = research-wave。\n```'
  const findings = evaluateBundle({
    ...base,
    planText: withLine('通道=workflow；worker=research-wave；预算=12/8') + fencedWave,
  })
  assert.ok(has(findings, 'strategy-workflow-without-wave'),
    `围栏里的 Wave 示例不构成拓扑，声明 workflow 必须红：${JSON.stringify(findings)}`)

  // 负控：真实 ## Wave 执行 节仍绿（不得把真 Wave 也判红）
  const realWave = '\n\n## Wave 执行\n\nW2：lens-fanout ×2；executor = research-wave。'
  const real = evaluateBundle({
    ...base,
    planText: withLine('通道=workflow；worker=research-wave；预算=12/8') + realWave,
  })
  assert.deepEqual(noRed(real), [], '负控：真实 Wave 拓扑 + research-wave 仍绿')
})

// 负例留证 2026-12-22：BUG-1067 — lensScanOf 未遮罩围栏代码；decisionsProtocolVersionOf 取首匹配而非最新；
// run-accept 未剥 BOM 且在 protocol-audit 前采信 gates.critic==='none' 自免。
test('BUG-1067 protocol-core：围栏内 lenses 不计入 cells；decisionsProtocolVersionOf 取最新批准版本号', () => {
  const scan = lensScanOf([
    '### T1',
    '- lenses: [official]',
    '```markdown',
    '- lenses: [academic, regulatory]',
    '```',
  ].join('\n'))
  assert.equal(scan.cells, 1, `BUG-1067：围栏内 lenses 不得计入 cells（实得 ${scan.cells}）`)
  assert.deepEqual(scan.ids, ['official'])

  const q = [
    '# Q',
    '## Decisions',
    '- 2026-12-01 protocol: v1',
    '- 2026-12-02 protocol: v2',
  ].join('\n')
  assert.equal(decisionsProtocolVersionOf(q), 2, 'BUG-1067：§Decisions 同时含 v1 与 v2 时应取最新 v2')
})

// 负例留证 2026-12-23：BUG-1147 / BUG-1182 / BUG-1183 / BUG-1184 / BUG-1211 / BUG-1215 — protocol 审计与阈值/豁免/版本守卫。
test('BUG-1147: checkEvidenceThreshold fails closed on unscoped (when required) or case-mismatched/missing critical card', () => {
  const proto = {
    version: 1, status: 'approved', created: '2026-10-01T00:00:00Z', approved_at: '2026-10-01T01:00:00Z',
    approval_basis: 'card', method: { id: '方案比较', adjustments: [] },
    source_scope: { families: ['official'], recency: '12m', language: ['zh'], authority: 'primary' },
    effort: { band: 'standard', nodes_max: 10, cells_max: 10, waves_max: 1, allowed_depths: ['1'] },
    output: { shape: 'comparison_table', sections: ['decision', 'criteria'], audience: 'eng', format: 'md' },
    gates: { evidence_threshold: 'A', critic: 'both', claim_verification: 'on' },
    deviations: [],
  }
  assert.equal(checkEvidenceThreshold(proto, [{ file: 'evidence/e1.md', quality: 'D' }], 'deep_dive', null, { failOnUnscoped: true }).some(x => x.level === 'red'), true)
  assert.equal(checkEvidenceThreshold(proto, [{ file: 'evidence/e1.md', quality: 'D' }], 'deep_dive', ['evidence/E1.MD']).some(x => x.level === 'red'), true)
  assert.equal(checkEvidenceThreshold(proto, [], 'deep_dive', ['evidence/missing.md']).some(x => x.level === 'red'), true)
})

test('BUG-1182: negated deviations.why does not waive evidence_threshold red', () => {
  const proto = {
    version: 1, status: 'approved', created: '2026-10-01T00:00:00Z', approved_at: '2026-10-01T01:00:00Z',
    approval_basis: 'card', method: { id: '方案比较', adjustments: [] },
    source_scope: { families: ['official'], recency: '12m', language: ['zh'], authority: 'primary' },
    effort: { band: 'standard', nodes_max: 10, cells_max: 10, waves_max: 1, allowed_depths: ['1'] },
    output: { shape: 'comparison_table', sections: ['decision', 'criteria'], audience: 'eng', format: 'md' },
    gates: { evidence_threshold: 'B', critic: 'both', claim_verification: 'on' },
    deviations: [{ dimension: 'gates.evidence_threshold', from: 'B', to: 'C', why: '禁止豁免 evidence/e1.md，仅作记录说明', authority: 'user' }],
  }
  const findings = checkEvidenceThreshold(proto, [{ file: 'evidence/e1.md', quality: 'D' }], 'standard', ['evidence/e1.md'])
  assert.equal(findings.some(f => f.level === 'red' && f.code === 'evidence-threshold'), true)
})

test('BUG-1183: checkFinalSections matches distinct sections one-to-one, rejects negated headings, and flags whitespace-only finalText', async () => {
  const { checkFinalSections } = await import('../../../checks/lib/gates/protocol-audit-core.ts')
  const makeProto = (sections: string[]) => ({
    version: 1, status: 'approved', created: '2026-10-01T00:00:00Z', approved_at: '2026-10-01T01:00:00Z',
    approval_basis: 'card', method: { id: '方案比较', adjustments: [] },
    source_scope: { families: ['official'], recency: '12m', language: ['zh'], authority: 'primary' },
    effort: { band: 'standard', nodes_max: 10, cells_max: 10, waves_max: 1, allowed_depths: ['1'] },
    output: { shape: 'report', sections, audience: 'eng', format: 'markdown' },
    gates: { evidence_threshold: 'B', critic: 'both', claim_verification: 'on' }, deviations: [],
  })
  assert.equal(checkFinalSections(makeProto(['decision', 'criteria']) as never, '## 决策摘要与关键依据\n\n内容\n').some(f => f.level === 'red'), true)
  assert.equal(checkFinalSections(makeProto(['decision']) as never, '## 暂不包含决策摘要\n\n内容\n').some(f => f.level === 'red'), true)
  assert.equal(checkFinalSections(makeProto(['decision']) as never, '   \n\n  ').some(f => f.level === 'red'), true)
})

test('BUG-1184: auditHashOf anchors line start and rejects prev1 / duplicate conflict; missing audit with vN snapshot fails red', () => {
  const h1 = 'a'.repeat(64)
  const h2 = 'b'.repeat(64)
  assert.equal(auditHashOf(`prev1 design_sha256=${h1}`, 1), null)
  assert.equal(auditHashOf(`v1 design_sha256=${h1}\nv1 design_sha256=${h2}`, 1), null)
  assert.equal(auditHashOf(`- v1 design_sha256=${h1}`, 1), h1)

  const makeV = (version: number) => ({
    schema: PROTOCOL_SCHEMA, version, status: 'approved', created: '2026-10-01T00:00:00Z', approved_at: '2026-10-01T01:00:00Z',
    approval_basis: 'card',
    method: { id: '方案比较', kind: 'preset', library_name: null, library_fields_sha256: null, fields: { source: '官方页优先', verify: '交叉校验', report: '结论+依据', limit: '范围边界' }, adjustments: [] },
    source_scope: { families: ['official'], domains: [], exclude_domains: [], recency: '12m', language: ['zh'], authority: 'primary' },
    effort: { band: 'standard', band_v: BAND_TABLE.standard.band_v, nodes_max: BAND_TABLE.standard.nodes_max, cells_max: BAND_TABLE.standard.cells_max, waves_max: BAND_TABLE.standard.waves_max, allowed_depths: [...BAND_TABLE.standard.allowed_depths] },
    output: { shape: 'comparison_table', sections: ['decision', 'criteria'], length: { min: 800, max: 1600, unit: 'words' }, audience: 'eng', format: 'md' },
    gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'on' },
    deviations: [],
  })
  const v1 = makeV(1)
  const v2 = makeV(2)
  const findings = evaluateBundle({
    protocol: v2, questionText: '', planText: '', topicsText: '', auditText: '',
    hasSnapshot: true, snapshot: v1, snapshots: [{ version: 1, present: true, value: v1 }],
  })
  assert.equal(findings.some(f => f.level === 'red' && f.code === 'audit-missing'), true)
  assert.equal(auditHashOf(`v1 design_sha256=${designSha256(v1 as never)}`, 1), designSha256(v1 as never))
})

test('BUG-1211: evidence_threshold only waives on a positive waiver cue, never on a mere mention or negation', () => {
  const base = {
    version: 1, status: 'approved', created: '2026-10-01T00:00:00Z', approved_at: '2026-10-01T01:00:00Z',
    approval_basis: 'card', method: { id: '方案比较', adjustments: [] },
    source_scope: { families: ['official'], recency: '不限', language: ['zh'], authority: 'primary' },
    effort: { band: 'standard', nodes_max: 10, cells_max: 10, waves_max: 1, allowed_depths: ['1'] },
    output: { shape: 'report', sections: ['decision'], audience: 'eng', format: 'markdown' },
    gates: { evidence_threshold: 'A', critic: 'both', claim_verification: 'on' },
  }
  const protocolOf = (why: string) => ({ ...base, deviations: [{ dimension: 'gates.evidence_threshold', from: 'A', to: 'D', why, authority: 'user' }] })
  for (const why of ['仅引用 evidence/e1.md', '不允许豁免 evidence/e1.md', '禁止对 evidence/e1.md 豁免']) {
    const findings = checkEvidenceThreshold(protocolOf(why), [{ file: 'evidence/e1.md', quality: 'D' }], 'standard', ['evidence/e1.md'])
    assert.equal(findings.some(f => f.level === 'red' && f.code === 'evidence-threshold'), true, why)
  }
  const accepted = checkEvidenceThreshold(protocolOf('接受 evidence/e1.md 的 B 级作为关键证据（用户批准）'), [{ file: 'evidence/e1.md', quality: 'B' }], 'standard', ['evidence/e1.md'])
  assert.equal(accepted.some(f => f.level === 'warning' && f.code === 'evidence-threshold'), true)
})

test('BUG-1215: §Decisions newest-on-top protocol revision is read as the highest version', () => {
  assert.equal(decisionsProtocolVersionOf(['# Q', '## Decisions', '- 2026-12-02 protocol: v2', '- 2026-12-01 protocol: v1'].join('\n')), 2)
  assert.equal(decisionsProtocolVersionOf(['# Q', '## Decisions', '- 2026-12-01 protocol: v1', '- 2026-12-02 protocol: v2'].join('\n')), 2)
})
