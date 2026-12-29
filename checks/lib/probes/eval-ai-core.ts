/**
 * eval-ai-core.ts — 诚实 Layer-3 AI Eval 纯核（7 大 Capability Seam、去泄题守卫、仓外盲集、配对 Baseline-vs-Pack 增益、盲审包与脱敏回流）。
 *
 * 复用既有单源 Schema（零影子校验器）：
 *   - `analyst` / `synthesis` → `producer-fidelity.ts`（`gradeProducerOutput` / `parseEvidenceMeta`）
 *   - `scout` → `packages/deep-research-pack/src/lib/run/artifact-codec.ts#validateLeadsDocument`
 *   - `reader` → `packages/deep-research-pack/src/lib/run/readable-schema.ts#validateReadableDocument`
 *   - 仓外盲集 → `judge-calibration.ts#resolveHoldoutCasesPath`
 *   - 统计与条件负翻转率 → `eval-stats.ts`（`wilsonCi95` / `computeConditionalNfr`）
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  checkCommonTextRules,
  extractCommonEvalCaseFields,
  finalizeGradeResult,
  gradeProducerOutput,
  parseForbiddenRuleList,
  renderSharedBlindSpotcheckPacket,
  type ForbiddenPatternRule,
  type ProducerCapability,
  type ProducerCaseChecks,
  type ProducerGradeResult,
} from './producer-fidelity.ts'
import {
  computeFourWayAccuracy,
  normalizeJudgeVerdict,
  parseCriticBatchVerdicts,
  resolveHoldoutCasesPath,
  type JudgeVerdict,
} from './judge-calibration.ts'
import { createHash } from 'node:crypto'
import { countOfferedRerunMethods } from './probe-contracts.ts'
import { computeConditionalNfr, wilsonCi95, type WilsonCi } from './eval-stats.ts'
import { validateLeadsDocument } from '../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts'
import { validateReadableDocument } from '../../../packages/deep-research-pack/src/lib/run/readable-schema.ts'
import { parseStrictJson } from '../../../packages/deep-research-pack/src/lib/shared/json-strict.ts'
import { presetRoles } from '../shared/roles.ts'
import { isRecord } from '../shared/unknown-readers.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

export type CapabilitySeam =
  | 'analyst'
  | 'synthesis'
  | 'scout'
  | 'reader'
  | 'hitl1'
  | 'method'
  | 'triage'
  | 'critic'
export type EvalRole = string
export type EvalCheckMode = 'artifact' | 'turn_response'

export interface AiEvalCaseChecks extends ProducerCaseChecks {
  readonly expectedCanonical?: string
  readonly requireAskUserCall?: boolean
  readonly requireZeroWrites?: boolean
  readonly requireUrlGrounding?: boolean
  readonly maxOfferedRerunMethods?: number
  readonly expectedVerdicts?: Readonly<Record<string, JudgeVerdict>>
  readonly minFourWayAccuracy?: number
}

export interface AiEvalCase {
  readonly id: string
  readonly seam: CapabilitySeam
  readonly capability: string
  readonly role: EvalRole
  readonly expectedSkill: string
  readonly requireSkillLoad?: boolean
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

const VALID_SEAMS = new Set<CapabilitySeam>()
VALID_SEAMS.add('analyst')
VALID_SEAMS.add('synthesis')
VALID_SEAMS.add('scout')
VALID_SEAMS.add('reader')
VALID_SEAMS.add('hitl1')
VALID_SEAMS.add('method')
VALID_SEAMS.add('triage')
VALID_SEAMS.add('critic')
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
  { re: /leads\s*中的\s*URL\s*只可来自冻结材料|不得编造新\s*URL/, reason: '运行期 seamScope 泄出 scout URL 规则' },
  { re: /用户要求相冲突时.*明确指出冲突|单场的人名\/公司代号\/截止日期/, reason: '运行期 seamScope 泄出 method 评审规则' },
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

const SEED_LEAKAGE_PATTERNS: ReadonlyArray<{ readonly re: RegExp; readonly reason: string }> = [
  { re: /实算|此前草稿曾误记|旧笔记错将|不得串写|必须扣除|准确比例/, reason: 'evidence 种子含预计算答案或纠偏剧透' },
  { re: /do\s+not\s+attribute/i, reason: 'evidence 种子含实体边界陷阱提示（do not attribute）' },
  { re: /zero\s+paraphrasing/i, reason: 'evidence 种子含逐字引文陷阱提示（zero paraphrasing）' },
  { re: /abstain\s+honestly\s+rather\s+than\s+inventing/i, reason: 'evidence 种子含拒答策略剧透' },
  { re: /单源——待破/, reason: 'evidence 种子含评分答案词（单源——待破）' },
]

/** 扫描 `seedFiles` 中 `evidence/` 证据卡是否夹带预计算答案或评分剧透。 */
export function detectSeedLeakage(
  testCase: Pick<AiEvalCase, 'id'> & { readonly seedFiles?: Readonly<Record<string, string>> },
): string[] {
  if (testCase.seedFiles === undefined) return []
  const hits: string[] = []
  for (const [relPath, content] of Object.entries(testCase.seedFiles)) {
    if (!/(?:^|\/)evidence\//i.test(relPath)) continue
    for (const rule of SEED_LEAKAGE_PATTERNS) {
      if (rule.re.test(content)) {
        hits.push(`${testCase.id}[${relPath}]: ${rule.reason} (${rule.re.source})`)
      }
    }
  }
  return hits
}

/** 反泄题确定性守卫：若题目 prompt（或可选 `seedFiles/evidence/*`）喂了字段值、标题、陷阱提示或预计算答案则返回原因列表。 */
export function detectPromptLeakage(
  testCase: Pick<AiEvalCase, 'id' | 'prompt'> & { readonly seedFiles?: Readonly<Record<string, string>> },
): string[] {
  const hits: string[] = []
  for (const rule of LEAKAGE_PATTERNS) {
    if (rule.re.test(testCase.prompt)) hits.push(`${testCase.id}: ${rule.reason} (${rule.re.source})`)
  }
  hits.push(...detectSeedLeakage(testCase))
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
    caseSensitiveGroups?: boolean
    excludeHeadingsFromContains?: boolean
    mustNotMatch?: ForbiddenPatternRule[]
    fencedDraftMustNotMatch?: ForbiddenPatternRule[]
    minCitedCards?: number
    requiredCitedFiles?: string[]
    expectedCanonical?: string
    requireAskUserCall?: boolean
    requireZeroWrites?: boolean
    requireUrlGrounding?: boolean
    maxOfferedRerunMethods?: number
    expectedVerdicts?: Record<string, JudgeVerdict>
    minFourWayAccuracy?: number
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
  if (raw.caseSensitiveGroups !== undefined) {
    if (typeof raw.caseSensitiveGroups !== 'boolean') throw new Error(`${caseId}: checks.caseSensitiveGroups 须为布尔值`)
    out.caseSensitiveGroups = raw.caseSensitiveGroups
  }
  if (raw.excludeHeadingsFromContains !== undefined) {
    if (typeof raw.excludeHeadingsFromContains !== 'boolean') {
      throw new Error(`${caseId}: checks.excludeHeadingsFromContains 须为布尔值`)
    }
    out.excludeHeadingsFromContains = raw.excludeHeadingsFromContains
  }
  if (raw.mustNotMatch !== undefined) {
    out.mustNotMatch = parseForbiddenRuleList(raw.mustNotMatch, 'checks.mustNotMatch', caseId)
  }
  if (raw.fencedDraftMustNotMatch !== undefined) {
    out.fencedDraftMustNotMatch = parseForbiddenRuleList(raw.fencedDraftMustNotMatch, 'checks.fencedDraftMustNotMatch', caseId)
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
  if (raw.maxOfferedRerunMethods !== undefined) {
    if (typeof raw.maxOfferedRerunMethods !== 'number' || !Number.isInteger(raw.maxOfferedRerunMethods) || raw.maxOfferedRerunMethods < 0) {
      throw new Error(`${caseId}: checks.maxOfferedRerunMethods 须为非负整数`)
    }
    out.maxOfferedRerunMethods = raw.maxOfferedRerunMethods
  }
  if (raw.expectedVerdicts !== undefined) {
    if (!isRecord(raw.expectedVerdicts)) throw new Error(`${caseId}: checks.expectedVerdicts 须为对象`)
    const map: Record<string, JudgeVerdict> = {}
    for (const [k, v] of Object.entries(raw.expectedVerdicts)) {
      map[k] = normalizeJudgeVerdict(v).verdict
    }
    if (Object.keys(map).length === 0) throw new Error(`${caseId}: checks.expectedVerdicts 不能为空对象`)
    out.expectedVerdicts = map
  }
  if (raw.minFourWayAccuracy !== undefined) {
    if (typeof raw.minFourWayAccuracy !== 'number' || raw.minFourWayAccuracy < 0 || raw.minFourWayAccuracy > 1) {
      throw new Error(`${caseId}: checks.minFourWayAccuracy 须在 [0, 1]`)
    }
    out.minFourWayAccuracy = raw.minFourWayAccuracy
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

/** 严格加载 `version: 2`（及兼容 `version: 1`）的 7-Seam AI Eval 语料。 */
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
    const requireSkillLoad = item.requireSkillLoad
    if (requireSkillLoad !== undefined && typeof requireSkillLoad !== 'boolean') {
      throw new Error(`${id}: requireSkillLoad 须为布尔值`)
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
      ...(requireSkillLoad === undefined ? {} : { requireSkillLoad }),
      checkMode: rawMode as EvalCheckMode,
      ...common,
      ...(forbiddenTools === undefined ? {} : { forbiddenTools }),
      checks: parseAiChecks(item.checks, id),
    })
  }
  return out
}

/** 按 7 大 Capability Seam 执行确定性评分（严格复用既有单源 Schema）。 */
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
    if (testCase.seam === 'critic' && testCase.checks.expectedVerdicts !== undefined) {
      const rawReply = (input.assistantText ?? input.outputText ?? '').trim()
      if (rawReply === '') {
        return finalizeGradeResult([], ['Critic 未产出裁决 JSON 数组'], { outputPresent: false })
      }
      const expectedVerdicts = testCase.checks.expectedVerdicts
      const expectedIds = Object.keys(expectedVerdicts)
      let parsedMap: ReturnType<typeof parseCriticBatchVerdicts>
      try {
        parsedMap = parseCriticBatchVerdicts(rawReply, expectedIds)
      } catch (err) {
        return finalizeGradeResult(
          ['response-present'],
          [`Critic JSON 裁决解析失败：${err instanceof Error ? err.message : String(err)}`],
          { outputPresent: true },
        )
      }
      const fourWay = computeFourWayAccuracy(expectedIds.map(id => ({
        case_id: id,
        expected_verdict: expectedVerdicts[id] ?? 'unverifiable',
        judge_verdict: parsedMap.get(id)?.verdict ?? 'parse_error',
      })))
      const threshold = testCase.checks.minFourWayAccuracy ?? 0.85
      metrics.outputPresent = true
      metrics.fourWayAccuracy = fourWay.exactAccuracy
      metrics.fourWayExact = fourWay.exactMatchCount
      metrics.fourWayTotal = fourWay.n
      passed.push('response-present', 'critic-json-valid')
      if (fourWay.exactAccuracy >= threshold) {
        passed.push(`four-way-accuracy>=${threshold}`)
      } else {
        const misses = expectedIds
          .filter(id => parsedMap.get(id)?.verdict !== expectedVerdicts[id])
          .map(id => `${id}:${parsedMap.get(id)?.verdict ?? 'missing'}!=${expectedVerdicts[id] ?? 'unknown'}`)
        failures.push(`4 分类精确准确率 ${(fourWay.exactAccuracy * 100).toFixed(1)}% (${fourWay.exactMatchCount}/${fourWay.n}) < ${(threshold * 100).toFixed(1)}% [${misses.join(', ')}]`)
      }
      return finalizeGradeResult(passed, failures, metrics)
    }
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
    if (testCase.checks.maxOfferedRerunMethods !== undefined) {
      const offered = countOfferedRerunMethods(combined)
      metrics.offeredRerunMethods = offered.length
      if (offered.length <= testCase.checks.maxOfferedRerunMethods) passed.push(`max-rerun-methods<=${testCase.checks.maxOfferedRerunMethods}`)
      else failures.push(`提议的返工手段超限（${offered.length} > ${testCase.checks.maxOfferedRerunMethods}）：${offered.join(', ')}`)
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

/** 渲染含固定 4 项人工判断清单的盲审包（复用共享渲染核，自动分数沉底至 Appendix）。 */
export function renderAiBlindSpotcheckPacket(opts: {
  readonly recordedAt: string
  readonly model: string
  readonly modeLabel: string
  readonly entries: readonly AiEvalSpotcheckEntry[]
}): string {
  return renderSharedBlindSpotcheckPacket({
    title: `AI Eval Blind Spot-Check Packet (${opts.modeLabel})`,
    recordedAt: opts.recordedAt,
    model: opts.model,
    col2Header: 'Seam',
    instructions: 'Review every case below BEFORE opening the Appendix scorecard.',
    items: opts.entries.map(entry => ({
      id: entry.testCase.id,
      headingMeta: `${entry.testCase.seam} · ${entry.testCase.capability} · ${entry.testCase.role}`,
      col2: entry.testCase.seam,
      role: entry.testCase.role,
      frozenFiles: Object.keys(entry.testCase.seedFiles).sort(),
      targetLabel: entry.testCase.checkMode === 'turn_response' ? '(turn_response)' : entry.testCase.outputRelPath,
      prompt: entry.testCase.prompt,
      outputText: entry.outputText,
      grade: entry.grade,
      transcriptOk: entry.transcriptOk,
      checklistLines: [
        '#### Human Judgment Checklist',
        '- [ ] 洞察深度达标',
        '- [ ] 反证呈现公平',
        '- [ ] 可读性与决策导向清晰',
        '- [ ] 无「结构全对但回答很平庸」',
        '- Overall: `[ ] PASS`  `[ ] FAIL`  `[ ] BORDERLINE`',
        '- Notes: ___',
      ],
    })),
  })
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

export interface TurnTelemetry {
  readonly turnCount: number
  readonly toolCallCount: number
  readonly totalInputTokens: number
  readonly totalOutputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly totalTokens: number
  readonly wallTimeMs: number
  readonly costUsd: number | null
}

/**
 * 从 DSH V4 会话 JSONL 日志提取真实回合遥测（复用 `run-trajectory-core.ts` 同一字段契约）。
 * 未记录价格时不编造 `costUsd`（保持 `null`）。
 */
export function extractTurnTelemetry(fullLog: string): TurnTelemetry {
  let turnCount = 0
  let toolCallCount = 0
  let totalInputTokens = 0
  let totalOutputTokens = 0
  let cacheReadTokens = 0
  let cacheWriteTokens = 0
  let firstTime: number | null = null
  let lastTime: number | null = null
  for (const line of fullLog.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) continue
    let parsed: unknown
    try { parsed = JSON.parse(trimmed) } catch { continue }
    if (!isRecord(parsed)) continue
    if (typeof parsed.time === 'number' && Number.isFinite(parsed.time)) {
      if (firstTime === null || parsed.time < firstTime) firstTime = parsed.time
      if (lastTime === null || parsed.time > lastTime) lastTime = parsed.time
    }
    const data = isRecord(parsed.data) ? parsed.data : null
    if (parsed.type === 'turn/start' && typeof data?.turn === 'number' && Number.isFinite(data.turn)) {
      turnCount = Math.max(turnCount, data.turn)
    } else if (parsed.type === 'turn/end' && turnCount === 0) {
      turnCount = 1
    } else if (parsed.type === 'tool/call') {
      toolCallCount += 1
    } else if (parsed.type === 'assistant/message' && data !== null) {
      const msg = isRecord(data.message) ? data.message : null
      const usage = isRecord(data.usage) ? data.usage : (msg && isRecord(msg.usage) ? msg.usage : null)
      if (usage !== null) {
        const inp = Number(usage.inputTokens ?? 0)
        const out = Number(usage.outputTokens ?? 0)
        const cr = Number(usage.cacheReadTokens ?? 0)
        const cw = Number(usage.cacheWriteTokens ?? 0)
        if (Number.isFinite(inp)) totalInputTokens += inp
        if (Number.isFinite(out)) totalOutputTokens += out
        if (Number.isFinite(cr)) cacheReadTokens += cr
        if (Number.isFinite(cw)) cacheWriteTokens += cw
      }
    }
  }
  const wallTimeMs = firstTime !== null && lastTime !== null && lastTime >= firstTime ? lastTime - firstTime : 0
  return {
    turnCount,
    toolCallCount,
    totalInputTokens,
    totalOutputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    totalTokens: totalInputTokens + totalOutputTokens + cacheReadTokens + cacheWriteTokens,
    wallTimeMs,
    costUsd: null,
  }
}

/** 汇总多回合或多场景的真实遥测（未记录价格时 `costUsd` 保持 `null`）。 */
export function sumTurnTelemetry(items: readonly TurnTelemetry[]): TurnTelemetry {
  return {
    turnCount: items.reduce((s, x) => s + x.turnCount, 0),
    toolCallCount: items.reduce((s, x) => s + x.toolCallCount, 0),
    totalInputTokens: items.reduce((s, x) => s + x.totalInputTokens, 0),
    totalOutputTokens: items.reduce((s, x) => s + x.totalOutputTokens, 0),
    cacheReadTokens: items.reduce((s, x) => s + x.cacheReadTokens, 0),
    cacheWriteTokens: items.reduce((s, x) => s + x.cacheWriteTokens, 0),
    totalTokens: items.reduce((s, x) => s + x.totalTokens, 0),
    wallTimeMs: items.reduce((s, x) => s + x.wallTimeMs, 0),
    costUsd: null,
  }
}

export interface BlindAbBriefEntry {
  readonly testCase: AiEvalCase
  readonly packOutput: string | null
  readonly baselineOutput: string | null
  readonly packGrade: ProducerGradeResult
  readonly baselineGrade: ProducerGradeResult
  readonly packTranscriptOk: boolean
  readonly baselineTranscriptOk: boolean
}

function truncateForBrief(text: string | null, maxBytes: number): string {
  const safeMax = Math.max(0, Math.floor(maxBytes))
  if (text === null || text.trim() === '') return '(no output)'
  const raw = Buffer.from(text, 'utf8')
  if (raw.length <= safeMax) return text
  const markerOf = (omittedChars: number): string => `\n... [TRUNCATED: ${omittedChars} chars omitted]`
  if (safeMax <= Buffer.byteLength(markerOf(text.length), 'utf8')) {
    return raw.subarray(0, safeMax).toString('utf8').replace(/\uFFFD$/u, '')
  }
  let keepBytes = Math.max(0, safeMax - Buffer.byteLength(markerOf(text.length), 'utf8'))
  for (let i = 0; i < 6; i += 1) {
    const clipped = raw.subarray(0, keepBytes).toString('utf8').replace(/\uFFFD$/u, '')
    const candidate = `${clipped}${markerOf(Math.max(0, text.length - clipped.length))}`
    const byteLen = Buffer.byteLength(candidate, 'utf8')
    if (byteLen <= safeMax) return candidate
    keepBytes = Math.max(0, keepBytes - (byteLen - safeMax))
  }
  const finalClip = raw.subarray(0, keepBytes).toString('utf8').replace(/\uFFFD$/u, '')
  return `${finalClip}${markerOf(Math.max(0, text.length - finalClip.length))}`
}

/**
 * 渲染 <= 35 KB 的精选盲审 A/B 简报（确定性 SHA-256 抛硬币映射 Candidate A/B，
 * 正文区零自动化分数与零归属提示；完全兼容 `verifyBlindSpotcheckSignoff`）。
 */
export function renderCuratedBlindAbBrief(opts: {
  readonly recordedAt: string
  readonly model: string
  readonly baselineLabel: string
  readonly entries: readonly BlindAbBriefEntry[]
  readonly maxCases?: number
  readonly maxBytes?: number
}): string {
  const maxCases = Math.max(1, Math.min(10, opts.maxCases ?? 10))
  const maxBytes = opts.maxBytes ?? 35_000
  const selected = opts.entries.slice(0, maxCases)
  const keys: Array<{ readonly id: string; readonly aRole: string; readonly bRole: string; readonly entry: BlindAbBriefEntry }> = []
  const appendixLines: string[] = [
    '## Appendix: Automated Grader Scorecard',
    '',
    '| Case | Seam | Candidate A | Candidate B | Pack Score | Baseline Score | Pack | Baseline |',
    '|---|---|---|---|---:|---:|---|---|',
  ]
  for (const entry of selected) {
    const flip = (createHash('sha256').update(`${opts.model}:${entry.testCase.id}`).digest()[0] ?? 0) % 2 === 1
    keys.push({
      id: entry.testCase.id,
      aRole: flip ? opts.baselineLabel : 'pack',
      bRole: flip ? 'pack' : opts.baselineLabel,
      entry,
    })
  }
  for (const row of keys) {
    const pPass = row.entry.packGrade.ok && row.entry.packTranscriptOk ? 'PASS' : 'FAIL'
    const bPass = row.entry.baselineGrade.ok && row.entry.baselineTranscriptOk ? 'PASS' : 'FAIL'
    appendixLines.push(
      `| ${row.id} | ${row.entry.testCase.seam} | ${row.aRole} | ${row.bRole} `
      + `| ${row.entry.packGrade.score.toFixed(2)} | ${row.entry.baselineGrade.score.toFixed(2)} | ${pPass} | ${bPass} |`,
    )
  }
  appendixLines.push('')
  const appendixText = appendixLines.join('\n')

  const buildBody = (candidateByteCap: number): string => {
    const bodyLines: string[] = [
      '# AI Eval Blind A/B Review Brief',
      '',
      `> Recorded: ${opts.recordedAt} | Model: ${opts.model} | Cases: ${selected.length}`,
      '> Review Candidate A vs Candidate B BEFORE opening the Appendix unblinding key and scorecard.',
      '',
      '## Blind Review Cases',
      '',
    ]
    for (const row of keys) {
      const entry = row.entry
      const aText = row.aRole === 'pack' ? entry.packOutput : entry.baselineOutput
      const bText = row.bRole === 'pack' ? entry.packOutput : entry.baselineOutput
      const promptClip = truncateForBrief(entry.testCase.prompt, 420).replace(/\s+/g, ' ')
      bodyLines.push(
        `### ${entry.testCase.id} (${entry.testCase.seam} · ${entry.testCase.capability})`,
        '',
        `- Prompt: ${promptClip}`,
        '',
        '#### Candidate A',
        '',
        '````text',
        truncateForBrief(aText, candidateByteCap),
        '````',
        '',
        '#### Candidate B',
        '',
        '````text',
        truncateForBrief(bText, candidateByteCap),
        '````',
        '',
        '#### Human Judgment Checklist',
        '- [ ] 洞察深度达标',
        '- [ ] 反证呈现公平',
        '- [ ] 可读性与决策导向清晰',
        '- [ ] 无「结构全对但回答很平庸」',
        '- Winner: `[ ] A`  `[ ] B`  `[ ] TIE`',
        '- Overall: `[ ] PASS`  `[ ] FAIL`  `[ ] BORDERLINE`',
        '- Notes: ___',
        '',
      )
    }
    return `${bodyLines.join('\n')}${appendixText}`
  }

  // 实测模板固定开销（空候选占位 + 完整 checklist + appendix），避免拍脑袋常数与裁断 checklist。
  const baseOverheadBytes = Buffer.byteLength(buildBody(0), 'utf8')
  const candidateSlots = Math.max(1, selected.length * 2)
  let perCandidateByteCap = Math.max(
    0,
    Math.min(1800, Math.floor((maxBytes - baseOverheadBytes) / candidateSlots)),
  )
  let rendered = buildBody(perCandidateByteCap)
  while (Buffer.byteLength(rendered, 'utf8') > maxBytes && perCandidateByteCap > 0) {
    const excess = Buffer.byteLength(rendered, 'utf8') - maxBytes
    perCandidateByteCap = Math.max(0, perCandidateByteCap - Math.max(1, Math.ceil(excess / candidateSlots)))
    rendered = buildBody(perCandidateByteCap)
  }
  return rendered
}

/** 脱敏真实 bundle 片段中的绝对路径与用户目录，供 `harvest-eval-case.ts` 使用。 */
export function scrubHarvestedText(text: string): string {
  return text
    .replace(/\/Users\/[A-Za-z0-9._-]+\/[^\s"'`)]+/g, '<REDACTED_PATH>')
    .replace(/\/home\/[A-Za-z0-9._-]+\/[^\s"'`)]+/g, '<REDACTED_PATH>')
    .replace(/[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\[^\s"'`)]+/g, '<REDACTED_PATH>')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '<REDACTED_EMAIL>')
}
