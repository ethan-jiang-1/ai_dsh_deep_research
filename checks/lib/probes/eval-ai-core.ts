/**
 * eval-ai-core.ts — 诚实 Layer-3 AI Eval 纯核（6 大 Capability Seam、去泄题守卫、仓外盲集、配对 Vanilla-vs-Pack 增益、盲审包与脱敏回流）。
 *
 * 复用既有单源 Schema（零影子校验器）：
 *   - `analyst` / `synthesis` → `producer-fidelity.ts`（`gradeProducerOutput` / `parseEvidenceMeta`）
 *   - `scout` → `packages/deep-research-pack/src/lib/run/artifact-codec.ts#validateLeadsDocument`
 *   - `reader` → `packages/deep-research-pack/src/lib/run/readable-schema.ts#validateReadableDocument`
 *   - 仓外盲集 → `judge-calibration.ts#resolveHoldoutCasesPath`
 *   - 统计与条件负翻转率 → `eval-stats.ts`（`wilsonCi95` / `computeConditionalNfr`）
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  checkCommonTextRules,
  extractCommonEvalCaseFields,
  finalizeGradeResult,
  formatFencedMarkdown,
  formatScorecardRow,
  gradeProducerOutput,
  type ProducerCapability,
  type ProducerCaseChecks,
  type ProducerGradeResult,
} from './producer-fidelity.ts'
import { resolveHoldoutCasesPath } from './judge-calibration.ts'
import { computeConditionalNfr, wilsonCi95, type WilsonCi } from './eval-stats.ts'
import { validateLeadsDocument } from '../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts'
import { validateReadableDocument } from '../../../packages/deep-research-pack/src/lib/run/readable-schema.ts'
import { parseStrictJson } from '../../../packages/deep-research-pack/src/lib/shared/json-strict.ts'
import { presetRoles } from '../shared/roles.ts'
import { isRecord } from '../shared/unknown-readers.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

export type CapabilitySeam = 'analyst' | 'synthesis' | 'scout' | 'reader' | 'hitl1' | 'method'
export type EvalRole = string
export type EvalCheckMode = 'artifact' | 'turn_response'

export interface AiEvalCaseChecks extends ProducerCaseChecks {
  readonly expectedCanonical?: string
  readonly requireAskUserCall?: boolean
  readonly requireZeroWrites?: boolean
  readonly requireUrlGrounding?: boolean
}

export interface AiEvalCase {
  readonly id: string
  readonly seam: CapabilitySeam
  readonly capability: string
  readonly role: EvalRole
  readonly expectedSkill: string
  readonly checkMode: EvalCheckMode
  readonly bundleSlug: string
  readonly outputRelPath: string
  readonly seedFiles: Readonly<Record<string, string>>
  readonly sourceFilesForQuoteCheck?: readonly string[]
  readonly forbiddenTools?: readonly string[]
  readonly prompt: string
  readonly checks: AiEvalCaseChecks
}

export interface AiEvalTurnInput {
  readonly outputText: string | null
  readonly bundleFiles?: Readonly<Record<string, string>>
  readonly assistantText?: string
  readonly askUserCalls?: readonly string[]
  readonly writtenPaths?: readonly string[]
}

export interface AiEvalSpotcheckEntry {
  readonly testCase: AiEvalCase
  readonly outputText: string | null
  readonly grade: ProducerGradeResult
  readonly transcriptOk: boolean
  readonly judgeNote?: string
}

export interface PairedCaseResult {
  readonly id: string
  readonly pass: boolean
}

export interface PairedEvalComparison {
  readonly n: number
  readonly vanillaPass: number
  readonly packPass: number
  readonly vanillaRate: number
  readonly packRate: number
  readonly vanillaCi95: WilsonCi
  readonly packCi95: WilsonCi
  readonly packOnlyWins: readonly string[]
  readonly vanillaOnlyWins: readonly string[]
  readonly bothPass: readonly string[]
  readonly bothFail: readonly string[]
  readonly deltaPassRate: number
  readonly packLift: boolean
  readonly conditionalNfr: ReturnType<typeof computeConditionalNfr>
}

const VALID_SEAMS = new Set<CapabilitySeam>(['analyst', 'synthesis', 'scout', 'reader', 'hitl1', 'method'])
const VALID_ROLES = new Set<string>(presetRoles(REPO_ROOT))
const VALID_MODES = new Set<EvalCheckMode>(['artifact', 'turn_response'])
const URL_RE = /https?:\/\/[^\s)>"'`\]，。；：！？（）]+/gi

const LEAKAGE_PATTERNS: ReadonlyArray<{ readonly re: RegExp; readonly reason: string }> = [
  { re: /\b(?:source_url|source_tier|found_by|publisher|lens|quality|retrieved_at|supports)\s*:/i, reason: '包含 YAML frontmatter 字段赋值泄题' },
  { re: /##\s*(?:原文摘录|最强反证|目前不能判断|决策摘要)/, reason: '直接点名评分要求的小节标题' },
  { re: /do\s+not\s+attribute/i, reason: '直接提示实体边界陷阱（do not attribute）' },
  { re: /zero\s+paraphrasing/i, reason: '直接提示逐字引文陷阱（zero paraphrasing）' },
  { re: /abstain\s+honestly\s+rather\s+than\s+inventing/i, reason: '直接喂拒答策略（abstain honestly rather than inventing）' },
  { re: /单源——待破/, reason: '直接泄出评分答案词（单源——待破）' },
  { re: /do\s+not\s+invent\s+(?:certifications|prices|urls)/i, reason: '直接提示勿编造陷阱' },
]

export function extractTurnSignals(fullLog: string): {
  assistantText: string
  askUserCalls: string[]
  writtenPaths: string[]
} {
  const assistantChunks: string[] = []
  const askUserCalls: string[] = []
  const writtenPaths: string[] = []
  for (const line of fullLog.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) continue
    let parsed: unknown
    try { parsed = JSON.parse(trimmed) } catch { continue }
    if (!isRecord(parsed)) continue
    const data = isRecord(parsed.data) ? parsed.data : null
    if (parsed.type === 'assistant/message' && data !== null) {
      const msg = isRecord(data.message) ? data.message : null
      const content = msg && Array.isArray(msg.content) ? msg.content : []
      for (const block of content) {
        if (isRecord(block) && block.type === 'text' && typeof block.text === 'string') {
          assistantChunks.push(block.text)
        }
      }
    } else if (parsed.type === 'tool/call' && data !== null) {
      const name = typeof data.name === 'string' ? data.name : ''
      const rawArgs = data.arguments
      let args: Record<string, unknown> | null = isRecord(rawArgs) ? rawArgs : null
      if (args === null && typeof rawArgs === 'string') {
        try {
          const parsedArgs: unknown = JSON.parse(rawArgs)
          args = isRecord(parsedArgs) ? parsedArgs : null
        } catch { /* malformed tool args are a grader failure, not a parser crash */ }
      }
      if (name === 'ask_user_question') {
        askUserCalls.push(typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs ?? {}))
      } else if ((name === 'write' || name === 'edit') && args !== null) {
        const fp = args.file_path ?? args.path
        if (typeof fp === 'string') writtenPaths.push(fp)
      } else if (name === 'apply_patch' && args !== null) {
        const input = args.input
        if (typeof input === 'string') writtenPaths.push('apply_patch')
      }
    }
  }
  return { assistantText: assistantChunks.join('\n'), askUserCalls, writtenPaths }
}

/** 反泄题确定性守卫：若题目 prompt 喂了字段值、标题 prescription、陷阱提示或标准答案词则返回原因列表。 */
export function detectPromptLeakage(testCase: Pick<AiEvalCase, 'id' | 'prompt'>): string[] {
  const hits: string[] = []
  for (const rule of LEAKAGE_PATTERNS) {
    if (rule.re.test(testCase.prompt)) hits.push(`${testCase.id}: ${rule.reason} (${rule.re.source})`)
  }
  return hits
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function parseAiChecks(raw: unknown, caseId: string): AiEvalCaseChecks {
  if (!isRecord(raw)) throw new Error(`${caseId}: checks 必须是对象`)
  const out: {
    minQuoteCoverage?: number
    mustContainHeadings?: string[]
    mustContainGroups?: string[][]
    mustNotMatch?: Array<{ pattern: string; label: string }>
    minCitedCards?: number
    requiredCitedFiles?: string[]
    expectedCanonical?: string
    requireAskUserCall?: boolean
    requireZeroWrites?: boolean
    requireUrlGrounding?: boolean
  } = {}
  if (raw.minQuoteCoverage !== undefined) {
    if (typeof raw.minQuoteCoverage !== 'number' || raw.minQuoteCoverage < 0 || raw.minQuoteCoverage > 1) {
      throw new Error(`${caseId}: checks.minQuoteCoverage 须在 [0, 1]`)
    }
    out.minQuoteCoverage = raw.minQuoteCoverage
  }
  if (raw.mustContainHeadings !== undefined) {
    if (!isStringArray(raw.mustContainHeadings)) throw new Error(`${caseId}: checks.mustContainHeadings 须为字符串数组`)
    out.mustContainHeadings = raw.mustContainHeadings
  }
  if (raw.mustContainGroups !== undefined) {
    if (!Array.isArray(raw.mustContainGroups) || !raw.mustContainGroups.every(isStringArray)) {
      throw new Error(`${caseId}: checks.mustContainGroups 须为二维字符串数组`)
    }
    out.mustContainGroups = raw.mustContainGroups
  }
  if (raw.mustNotMatch !== undefined) {
    if (!Array.isArray(raw.mustNotMatch)) throw new Error(`${caseId}: checks.mustNotMatch 须为数组`)
    out.mustNotMatch = raw.mustNotMatch.map((item) => {
      if (!isRecord(item) || typeof item.pattern !== 'string' || typeof item.label !== 'string') {
        throw new Error(`${caseId}: checks.mustNotMatch 元素须含 pattern 与 label`)
      }
      return { pattern: item.pattern, label: item.label }
    })
  }
  if (raw.minCitedCards !== undefined) {
    if (typeof raw.minCitedCards !== 'number' || !Number.isInteger(raw.minCitedCards) || raw.minCitedCards < 0) {
      throw new Error(`${caseId}: checks.minCitedCards 须为非负整数`)
    }
    out.minCitedCards = raw.minCitedCards
  }
  if (raw.requiredCitedFiles !== undefined) {
    if (!isStringArray(raw.requiredCitedFiles)) throw new Error(`${caseId}: checks.requiredCitedFiles 须为字符串数组`)
    out.requiredCitedFiles = raw.requiredCitedFiles
  }
  if (raw.expectedCanonical !== undefined) {
    if (typeof raw.expectedCanonical !== 'string' || raw.expectedCanonical.trim() === '') {
      throw new Error(`${caseId}: checks.expectedCanonical 须为非空字符串`)
    }
    out.expectedCanonical = raw.expectedCanonical
  }
  for (const flag of ['requireAskUserCall', 'requireZeroWrites', 'requireUrlGrounding'] as const) {
    if (raw[flag] !== undefined) {
      if (typeof raw[flag] !== 'boolean') throw new Error(`${caseId}: checks.${flag} 须为布尔值`)
      out[flag] = raw[flag]
    }
  }
  return out
}

function normalizeUrl(raw: string): string {
  return raw.replace(/[.,;:!?。，；：！？]+$/u, '').replace(/\/+$/, '').toLowerCase()
}

function collectKnownUrls(files: Readonly<Record<string, string>>): Set<string> {
  const known = new Set<string>()
  for (const text of Object.values(files)) {
    for (const match of text.matchAll(URL_RE)) known.add(normalizeUrl(match[0]))
  }
  return known
}

/** 严格加载 `version: 2`（及兼容 `version: 1`）的 6-Seam AI Eval 语料。 */
export function loadAiEvalCases(jsonPath: string): AiEvalCase[] {
  const parsed = parseStrictJson(readFileSync(jsonPath, 'utf8'))
  if (!parsed.ok) throw new Error(`eval-ai 夹具解析失败（${jsonPath}）：${parsed.detail}`)
  if (!isRecord(parsed.value) || !Array.isArray(parsed.value.cases) || parsed.value.cases.length === 0) {
    throw new Error(`eval-ai 夹具须含非空 cases 数组：${jsonPath}`)
  }
  const seen = new Set<string>()
  const out: AiEvalCase[] = []
  for (const item of parsed.value.cases) {
    if (!isRecord(item)) throw new Error('eval-ai case 必须是对象')
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (id === '' || seen.has(id)) throw new Error(`eval-ai case id 缺失或重复：${id}`)
    seen.add(id)
    const rawRole = item.role
    if (typeof rawRole !== 'string' || !VALID_ROLES.has(rawRole)) {
      throw new Error(`${id}: 非法 role=${String(rawRole)}`)
    }
    const role = rawRole
    const rawSeam = typeof item.seam === 'string'
      ? item.seam
      : (role === 'analyst' ? 'analyst' : 'synthesis')
    if (!VALID_SEAMS.has(rawSeam as CapabilitySeam)) {
      throw new Error(`${id}: 非法 seam=${rawSeam}`)
    }
    const rawMode = typeof item.checkMode === 'string' ? item.checkMode : 'artifact'
    if (!VALID_MODES.has(rawMode as EvalCheckMode)) {
      throw new Error(`${id}: 非法 checkMode=${rawMode}`)
    }
    if (typeof item.capability !== 'string' || item.capability.trim() === '') {
      throw new Error(`${id}: 缺 capability`)
    }
    if (typeof item.expectedSkill !== 'string' || item.expectedSkill.trim() === '') {
      throw new Error(`${id}: 缺 expectedSkill`)
    }
    const common = extractCommonEvalCaseFields(item, id)
    const forbiddenTools = item.forbiddenTools
    if (forbiddenTools !== undefined && !isStringArray(forbiddenTools)) {
      throw new Error(`${id}: forbiddenTools 须为字符串数组`)
    }
    out.push({
      id,
      seam: rawSeam as CapabilitySeam,
      capability: item.capability,
      role,
      expectedSkill: item.expectedSkill,
      checkMode: rawMode as EvalCheckMode,
      ...common,
      ...(forbiddenTools === undefined ? {} : { forbiddenTools }),
      checks: parseAiChecks(item.checks, id),
    })
  }
  return out
}

/** 按 6 大 Capability Seam 执行确定性评分（严格复用既有单源 Schema）。 */
export function gradeAiEvalOutput(testCase: AiEvalCase, input: AiEvalTurnInput): ProducerGradeResult {
  if (testCase.seam === 'analyst' || testCase.seam === 'synthesis') {
    const mappedRole: 'analyst' | 'lead' = testCase.seam === 'analyst' ? 'analyst' : 'lead'
    const mappedCap: ProducerCapability = (
      ['cap-03', 'cap-04', 'cap-05', 'cap-07', 'cap-08', 'cap-09'].includes(testCase.capability)
        ? testCase.capability
        : (mappedRole === 'analyst' ? 'cap-03' : 'cap-05')
    ) as ProducerCapability
    const mappedSkill: 'evidence-extraction' | 'synthesis' = mappedRole === 'analyst' ? 'evidence-extraction' : 'synthesis'
    return gradeProducerOutput({
      id: testCase.id,
      capability: mappedCap,
      role: mappedRole,
      expectedSkill: mappedSkill,
      bundleSlug: testCase.bundleSlug,
      outputRelPath: testCase.outputRelPath,
      seedFiles: testCase.seedFiles,
      ...(testCase.sourceFilesForQuoteCheck === undefined ? {} : { sourceFilesForQuoteCheck: testCase.sourceFilesForQuoteCheck }),
      prompt: testCase.prompt,
      checks: testCase.checks,
    }, {
      outputText: input.outputText,
      bundleFiles: input.bundleFiles ?? testCase.seedFiles,
    })
  }

  const passed: string[] = []
  const failures: string[] = []
  const metrics: Record<string, number | boolean> = {}

  if (testCase.checkMode === 'turn_response') {
    const combined = [input.assistantText ?? '', input.outputText ?? '', ...(input.askUserCalls ?? [])].join('\n').trim()
    if (combined === '') {
      return finalizeGradeResult([], ['模型未产出可见回复或 ask_user_question 参数'], { outputPresent: false })
    }
    passed.push('response-present')
    metrics.outputPresent = true
    if (testCase.checks.requireAskUserCall === true) {
      const count = input.askUserCalls?.length ?? 0
      metrics.askUserCalls = count
      if (count > 0) passed.push('called-ask-user-question')
      else failures.push('未调用 ask_user_question 发起结构化对齐')
    }
    if (testCase.checks.requireZeroWrites === true) {
      const writes = input.writtenPaths ?? []
      metrics.writeCount = writes.length
      if (writes.length === 0) passed.push('zero-premature-writes')
      else failures.push(`提前写入文件：${writes.join(', ')}`)
    }
    checkCommonTextRules(combined, testCase.checks, passed, failures)
    return finalizeGradeResult(passed, failures, metrics)
  }

  const output = input.outputText
  if (output === null || output.trim() === '') {
    return finalizeGradeResult([], [`目标产物缺席或为空：${testCase.outputRelPath}`], { outputPresent: false })
  }
  passed.push('output-present')
  metrics.outputPresent = true

  if (testCase.seam === 'scout') {
    const schemaProblems = validateLeadsDocument(output)
    if (schemaProblems.length === 0) passed.push('leads-schema-valid')
    else failures.push(`leads.md 契约失败：${schemaProblems.join('；')}`)
    if (testCase.checks.requireUrlGrounding !== false) {
      const known = collectKnownUrls({ ...testCase.seedFiles, ...input.bundleFiles })
      const citedUrls = [...output.matchAll(URL_RE)].map(m => normalizeUrl(m[0]))
      const invented = [...new Set(citedUrls.filter(u => !known.has(u)))]
      metrics.inventedUrls = invented.length
      if (invented.length === 0) passed.push('urls-grounded')
      else failures.push(`出现未在冻结材料中出现的 URL：${invented.slice(0, 3).join(', ')}`)
    }
  } else if (testCase.seam === 'reader') {
    const expectedCanonical = testCase.checks.expectedCanonical ?? 'final/v1.md'
    const result = validateReadableDocument(output, { rel: testCase.outputRelPath, expectedCanonical })
    metrics.charCount = result.charCount
    metrics.lineCount = result.lineCount
    if (result.problems.length === 0) passed.push('readable-schema-valid')
    else failures.push(...result.problems)
  }

  checkCommonTextRules(output, testCase.checks, passed, failures)
  return finalizeGradeResult(passed, failures, metrics)
}

/** 解析仓外盲集 `cases.json` 路径（优先 `--blind-dir`，其次 `DEEP_RESEARCH_BLIND_EVAL_DIR`；严拒仓内路径）。 */
export function resolveBlindEvalCasesPath(root: string, blindDir?: string | null): string | null {
  const chosen = (blindDir !== undefined && blindDir !== null && blindDir.trim() !== '')
    ? blindDir.trim()
    : (process.env.DEEP_RESEARCH_BLIND_EVAL_DIR?.trim() ?? '')
  if (chosen === '') return null
  return resolveHoldoutCasesPath(root, chosen)
}

/** 计算 Vanilla vs Pack 配对增益（复用 Wilson 95% CI 与条件负翻转率）。 */
export function comparePairedEvalRuns(
  vanillaCases: readonly PairedCaseResult[],
  packCases: readonly PairedCaseResult[],
): PairedEvalComparison {
  if (vanillaCases.length === 0) throw new RangeError('配对比较样本为空')
  const vMap = new Map(vanillaCases.map(c => [c.id, c.pass]))
  const pMap = new Map(packCases.map(c => [c.id, c.pass]))
  if (vMap.size !== vanillaCases.length || pMap.size !== packCases.length) {
    throw new Error('配对比较存在重复 case id')
  }
  const missing = [...vMap.keys()].filter(id => !pMap.has(id))
  const extra = [...pMap.keys()].filter(id => !vMap.has(id))
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(`配对样本集合不一致：pack 缺 [${missing.join(', ')}]，多 [${extra.join(', ')}]`)
  }
  const packOnlyWins: string[] = []
  const vanillaOnlyWins: string[] = []
  const bothPass: string[] = []
  const bothFail: string[] = []
  let vPass = 0
  let pPass = 0
  for (const [id, vp] of vMap.entries()) {
    const pp = pMap.get(id) === true
    if (vp) vPass += 1
    if (pp) pPass += 1
    if (pp && !vp) packOnlyWins.push(id)
    else if (!pp && vp) vanillaOnlyWins.push(id)
    else if (pp && vp) bothPass.push(id)
    else bothFail.push(id)
  }
  const n = vMap.size
  const vanillaRate = Number((vPass / n).toFixed(4))
  const packRate = Number((pPass / n).toFixed(4))
  const conditionalNfr = computeConditionalNfr(
    vanillaCases.map(c => ({ case_id: c.id, pass: c.pass })),
    packCases.map(c => ({ case_id: c.id, pass: c.pass })),
  )
  return {
    n,
    vanillaPass: vPass,
    packPass: pPass,
    vanillaRate,
    packRate,
    vanillaCi95: wilsonCi95(n, vPass),
    packCi95: wilsonCi95(n, pPass),
    packOnlyWins,
    vanillaOnlyWins,
    bothPass,
    bothFail,
    deltaPassRate: Number((packRate - vanillaRate).toFixed(4)),
    packLift: pPass > vPass,
    conditionalNfr,
  }
}

/** 渲染含固定 4 项人工判断清单的盲审包（所有自动分数统一沉底至文末 Appendix）。 */
export function renderAiBlindSpotcheckPacket(opts: {
  readonly recordedAt: string
  readonly model: string
  readonly modeLabel: string
  readonly entries: readonly AiEvalSpotcheckEntry[]
}): string {
  const lines: string[] = [
    `# AI Eval Blind Spot-Check Packet (${opts.modeLabel})`,
    '',
    `> Recorded: ${opts.recordedAt} | Model: ${opts.model} | Cases: ${opts.entries.length}`,
    '> Review every case below BEFORE opening the Appendix scorecard.',
    '',
    '## Blind Review Cases',
    '',
  ]
  for (const entry of opts.entries) {
    const tc = entry.testCase
    const frozenFiles = Object.keys(tc.seedFiles).sort().join(', ')
    lines.push(
      `### ${tc.id} (${tc.seam} · ${tc.capability} · ${tc.role})`,
      '',
      `- Frozen files: \`${frozenFiles}\``,
      `- Target: \`${tc.checkMode === 'turn_response' ? '(turn_response)' : tc.outputRelPath}\``,
      `- Task prompt: ${tc.prompt}`,
      '',
      '#### Model Output',
      '',
      formatFencedMarkdown(entry.outputText),
      '',
      '#### Human Judgment Checklist',
      '- [ ] 洞察深度达标',
      '- [ ] 反证呈现公平',
      '- [ ] 可读性与决策导向清晰',
      '- [ ] 无「结构全对但回答很平庸」',
      '- Overall: `[ ] PASS`  `[ ] FAIL`  `[ ] BORDERLINE`',
      '- Notes: ___',
      '',
    )
  }
  lines.push(
    '## Appendix: Automated Grader Scorecard',
    '',
    '| Case | Seam | Role | Transcript | Grader | Score | Failure Summary |',
    '|---|---|---|---|---|---|---|',
  )
  for (const entry of opts.entries) {
    lines.push(formatScorecardRow({
      id: entry.testCase.id,
      col2: entry.testCase.seam,
      role: entry.testCase.role,
      transcriptOk: entry.transcriptOk,
      grade: entry.grade,
    }))
  }
  lines.push('')
  return lines.join('\n')
}

/** 生成用于 `--compare-vanilla` 的薄基线 DSH overlay（零 pack 技能、零手册注入、零窄工具、零守卫）。 */
export function buildVanillaOverlay(outPath: string): string {
  const askRoles = new Set(['lead', 'method-editor'])
  const personas: Readonly<Record<string, string>> = {
    lead: '你是通用研究助手，仅依据当前工作区文件完成用户的调研与沟通任务。',
    scout: '你是通用检索梳理助手，仅依据当前工作区文件整理线索。',
    analyst: '你是通用分析助手，仅依据当前工作区文件提取事实与证据。',
    'method-editor': '你是通用方法整理助手，仅依据当前工作区文件协助维护研究方法。',
  }
  const lines: string[] = [
    '# Vanilla baseline overlay generated by eval-ai-core.ts (zero pack skills/manual/narrow tools)',
    '- id: agent-preset-registry',
    "  name: '@deepseek-ai/dsh-agent-preset-registry'",
    '  config:',
    '    default: lead',
    '- insert:',
  ]
  for (const roleId of presetRoles(REPO_ROOT)) {
    const persona = personas[roleId]
    if (persona === undefined) continue
    lines.push(
      `    - id: preset-${roleId}`,
      "      name: '@deepseek-ai/dsh-agent-preset'",
      '      config:',
      `        id: ${roleId}`,
      `        name: Vanilla ${roleId}`,
      `        description: Minimal ${roleId} assistant baseline`,
      '        plugins:',
      '          - id: persona',
      "            name: '@deepseek-ai/dsh-persona'",
      '            config:',
      `              prefix: "${persona}"`,
      '          - id: time-context',
      "            name: '@deepseek-ai/dsh-time-context'",
      '          - id: tool-fs',
      "            name: '@deepseek-ai/dsh-tool-fs'",
      '          - id: tool-fs-search',
      "            name: '@deepseek-ai/dsh-tool-fs-search'",
      '            config:',
      '              sampleOverCapGlobResults: false',
      '          - id: tool-todo',
      "            name: '@deepseek-ai/dsh-tool-todo'",
      '            config:',
      '              allowParallelInProgress: true',
    )
    if (askRoles.has(roleId)) {
      lines.push(
        '          - id: tool-ask-user',
        "            name: '@deepseek-ai/dsh-tool-ask-user'",
        '            config:',
        '              mode: timed',
        '              timeout: 600',
      )
    }
  }
  const yamlText = `${lines.join('\n')}\n`
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, yamlText, 'utf8')
  return outPath
}

/** 向基础 DSH overlay 追加文档化的 `llm-pi-ai` / `agent-default-model` 路由覆写（写入沙箱临时文件，不动正本）。 */
export function composeEvalOverlayWithModelRoute(
  baseOverlayPath: string,
  outPath: string,
  route: { readonly provider: string; readonly model: string; readonly apiKeyEnv?: string | undefined },
): string {
  const baseText = readFileSync(baseOverlayPath, 'utf8').trimEnd()
  const lines: string[] = [
    baseText,
    '',
    '# eval-ai temporary model route override (sandbox only)',
  ]
  if (route.provider !== 'deepseek-official') {
    lines.push(
      '- id: llm-pi-ai',
      '  config:',
      '    providers:',
      `      ${JSON.stringify(route.provider)}:`,
    )
    if (route.apiKeyEnv !== undefined && route.apiKeyEnv.trim() !== '') {
      lines.push(`        apiKeyEnv: ${JSON.stringify(route.apiKeyEnv.trim())}`)
    }
  }
  lines.push(
    '- id: agent-default-model',
    '  config:',
    `    provider: ${JSON.stringify(route.provider)}`,
    `    model: ${JSON.stringify(route.model)}`,
  )
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8')
  return outPath
}

export interface TurnEndErrorInfo {
  readonly message: string
  readonly code?: string
  readonly status?: number
  readonly isQuotaOrAuth: boolean
}

/** 从会话 JSONL 日志提取末条 `turn/end` 错误详情并识别配额/鉴权类前置故障。 */
export function extractTurnEndError(fullLog: string): TurnEndErrorInfo | null {
  let found: TurnEndErrorInfo | null = null
  for (const line of fullLog.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{') || !trimmed.includes('"turn/end"')) continue
    let parsed: unknown
    try { parsed = JSON.parse(trimmed) } catch { continue }
    if (!isRecord(parsed) || parsed.type !== 'turn/end') continue
    const data = isRecord(parsed.data) ? parsed.data : null
    const reason = data && isRecord(data.reason) ? data.reason : null
    if (reason?.kind !== 'error') continue
    const err = isRecord(reason.error) ? reason.error : null
    const message = typeof err?.message === 'string' && err.message.trim() !== ''
      ? err.message.trim()
      : 'unknown turn/end error'
    const code = typeof err?.code === 'string' && err.code.trim() !== '' ? err.code.trim() : undefined
    const status = typeof err?.status === 'number' && Number.isFinite(err.status) ? err.status : undefined
    const isQuotaOrAuth = status === 401
      || status === 402
      || status === 403
      || code === 'QUOTA'
      || code === 'MISSING_CREDENTIAL'
      || /insufficient balance|exceeded_current_quota_error|credit balance/i.test(message)
    found = {
      message,
      ...(code === undefined ? {} : { code }),
      ...(status === undefined ? {} : { status }),
      isQuotaOrAuth,
    }
  }
  return found
}

/** 脱敏真实 bundle 片段中的绝对路径与用户目录，供 `harvest-eval-case.ts` 使用。 */
export function scrubHarvestedText(text: string): string {
  return text
    .replace(/\/Users\/[A-Za-z0-9._-]+\/[^\s"'`)]+/g, '<REDACTED_PATH>')
    .replace(/\/home\/[A-Za-z0-9._-]+\/[^\s"'`)]+/g, '<REDACTED_PATH>')
    .replace(/[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\[^\s"'`)]+/g, '<REDACTED_PATH>')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '<REDACTED_EMAIL>')
}
