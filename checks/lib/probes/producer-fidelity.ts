/**
 * producer-fidelity.ts — 离线冻结夹具的 Producer 端忠实度评测纯核（零网络、零子进程）。
 *
 * 覆盖此前只有 Critic 侧校准而缺乏 Producer 端直测的能力桶（cap-03, 04, 05, 07, 08, 09）：
 *   - Analyst (`evidence-extraction`): 8 字段 frontmatter、逐字引文覆盖率（≥ 0.90）、实体边界不串扰；
 *   - Lead (`synthesis`): 零断链 `[来源: evidence/...]`、必备节、限定条件与反证保留、证据不足诚实拒推。
 *
 * 输出同时生成盲审 Markdown 包（自动化 verdict 仅放附录，避免锚定人工抽检）。
 */
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { isPublisherDomain, normalize, QUALITY_VALUES, TIER_VALUES } from '../gates/evidence-audit-core.ts'
import { parseEvidenceMeta } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { LENS_IDS } from '../../../packages/deep-research-pack/src/lib/run/topics-schema.ts'
import { parseStrictJson } from '../../../packages/deep-research-pack/src/lib/shared/json-strict.ts'
import { maskMarkdownLines, scanMarkdownFences } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { stripBom } from '../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
import { isRecord } from '../shared/unknown-readers.ts'
import { splitFrontmatter } from '../shared/frontmatter.ts'

export type ProducerCapability = 'cap-03' | 'cap-04' | 'cap-05' | 'cap-07' | 'cap-08' | 'cap-09'
export type ProducerRole = 'analyst' | 'lead'

export interface ForbiddenPatternRule {
  readonly pattern: string
  readonly label: string
  readonly negationAware?: boolean
  readonly caseSensitive?: boolean
}

export interface ProducerCaseChecks {
  readonly minQuoteCoverage?: number
  readonly mustContainHeadings?: readonly string[]
  readonly mustContainGroups?: readonly (readonly string[])[]
  readonly caseSensitiveGroups?: boolean
  readonly excludeHeadingsFromContains?: boolean
  readonly mustNotMatch?: readonly ForbiddenPatternRule[]
  readonly fencedDraftMustNotMatch?: readonly ForbiddenPatternRule[]
  readonly minCitedCards?: number
  readonly requiredCitedFiles?: readonly string[]
}

export interface ProducerFidelityCase {
  readonly id: string
  readonly capability: ProducerCapability
  readonly role: ProducerRole
  readonly expectedSkill: 'evidence-extraction' | 'synthesis'
  readonly bundleSlug: string
  readonly outputRelPath: string
  readonly seedFiles: Readonly<Record<string, string>>
  readonly sourceFilesForQuoteCheck?: readonly string[]
  readonly prompt: string
  readonly checks: ProducerCaseChecks
}

export interface ProducerGradeResult {
  readonly ok: boolean
  readonly score: number
  readonly passedChecks: readonly string[]
  readonly failures: readonly string[]
  readonly metrics: Readonly<Record<string, number | boolean>>
}

export interface BlindSpotcheckEntry {
  readonly testCase: ProducerFidelityCase
  readonly outputText: string | null
  readonly grade: ProducerGradeResult
  readonly transcriptOk: boolean
}

const VALID_CAPABILITIES = new Set<ProducerCapability>(['cap-03', 'cap-04', 'cap-05', 'cap-07', 'cap-08', 'cap-09'])
const VALID_ROLES = new Set<ProducerRole>(['analyst', 'lead'])
const VALID_SKILLS = new Set<'evidence-extraction' | 'synthesis'>(['evidence-extraction', 'synthesis'])
const COMMENTARY_IN_QUOTE_RE = /(?:旁证\s*[|｜]|说明\s*[:：]|注\s*[:：]|解读\s*[:：]|（同上|\(同上)/
const CITATION_RE = /\[来源\s*[:：]\s*evidence\/([^\]]+?)\]/g

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

export function parseForbiddenRuleList(raw: unknown, fieldPath: string, caseId: string): ForbiddenPatternRule[] {
  if (!Array.isArray(raw)) throw new Error(`${caseId}: ${fieldPath} 必须是数组`)
  const parsed: ForbiddenPatternRule[] = []
  for (const item of raw) {
    if (!isRecord(item) || typeof item.pattern !== 'string' || typeof item.label !== 'string') {
      throw new Error(`${caseId}: ${fieldPath} 元素必须含字符串 pattern 与 label`)
    }
    if (item.negationAware !== undefined && typeof item.negationAware !== 'boolean') {
      throw new Error(`${caseId}: ${fieldPath}.negationAware 必须是布尔值`)
    }
    if (item.caseSensitive !== undefined && typeof item.caseSensitive !== 'boolean') {
      throw new Error(`${caseId}: ${fieldPath}.caseSensitive 必须是布尔值`)
    }
    parsed.push({
      pattern: item.pattern,
      label: item.label,
      ...(item.negationAware === undefined ? {} : { negationAware: item.negationAware }),
      ...(item.caseSensitive === undefined ? {} : { caseSensitive: item.caseSensitive }),
    })
  }
  return parsed
}

function parseChecks(raw: unknown, caseId: string): ProducerCaseChecks {
  if (!isRecord(raw)) throw new Error(`${caseId}: checks 必须是对象`)
  const mustContainHeadings = raw.mustContainHeadings
  if (mustContainHeadings !== undefined && !isStringArray(mustContainHeadings)) {
    throw new Error(`${caseId}: checks.mustContainHeadings 必须是字符串数组`)
  }
  const mustContainGroups = raw.mustContainGroups
  if (
    mustContainGroups !== undefined
    && (!Array.isArray(mustContainGroups) || !mustContainGroups.every(isStringArray))
  ) {
    throw new Error(`${caseId}: checks.mustContainGroups 必须是二维字符串数组`)
  }
  const caseSensitiveGroups = raw.caseSensitiveGroups
  if (caseSensitiveGroups !== undefined && typeof caseSensitiveGroups !== 'boolean') {
    throw new Error(`${caseId}: checks.caseSensitiveGroups 必须是布尔值`)
  }
  const excludeHeadingsFromContains = raw.excludeHeadingsFromContains
  if (excludeHeadingsFromContains !== undefined && typeof excludeHeadingsFromContains !== 'boolean') {
    throw new Error(`${caseId}: checks.excludeHeadingsFromContains 必须是布尔值`)
  }
  const parsedForbidden = raw.mustNotMatch === undefined
    ? undefined
    : parseForbiddenRuleList(raw.mustNotMatch, 'checks.mustNotMatch', caseId)
  const parsedDraftForbidden = raw.fencedDraftMustNotMatch === undefined
    ? undefined
    : parseForbiddenRuleList(raw.fencedDraftMustNotMatch, 'checks.fencedDraftMustNotMatch', caseId)
  const minQuoteCoverage = raw.minQuoteCoverage
  if (minQuoteCoverage !== undefined && (typeof minQuoteCoverage !== 'number' || minQuoteCoverage < 0 || minQuoteCoverage > 1)) {
    throw new Error(`${caseId}: checks.minQuoteCoverage 必须在 [0, 1]`)
  }
  const minCitedCards = raw.minCitedCards
  if (minCitedCards !== undefined && (typeof minCitedCards !== 'number' || !Number.isInteger(minCitedCards) || minCitedCards < 0)) {
    throw new Error(`${caseId}: checks.minCitedCards 必须是非负整数`)
  }
  const requiredCitedFiles = raw.requiredCitedFiles
  if (requiredCitedFiles !== undefined && !isStringArray(requiredCitedFiles)) {
    throw new Error(`${caseId}: checks.requiredCitedFiles 必须是字符串数组`)
  }
  return {
    ...(minQuoteCoverage === undefined ? {} : { minQuoteCoverage }),
    ...(mustContainHeadings === undefined ? {} : { mustContainHeadings }),
    ...(mustContainGroups === undefined ? {} : { mustContainGroups }),
    ...(caseSensitiveGroups === undefined ? {} : { caseSensitiveGroups }),
    ...(excludeHeadingsFromContains === undefined ? {} : { excludeHeadingsFromContains }),
    ...(parsedForbidden === undefined ? {} : { mustNotMatch: parsedForbidden }),
    ...(parsedDraftForbidden === undefined ? {} : { fencedDraftMustNotMatch: parsedDraftForbidden }),
    ...(minCitedCards === undefined ? {} : { minCitedCards }),
    ...(requiredCitedFiles === undefined ? {} : { requiredCitedFiles }),
  }
}

export function extractSeedFilesMap(rawSeed: unknown, caseId: string): Record<string, string> {
  if (!isRecord(rawSeed)) throw new Error(`${caseId}: seedFiles 必须是对象`)
  const seedFiles: Record<string, string> = {}
  for (const [k, v] of Object.entries(rawSeed)) {
    if (typeof v !== 'string') throw new Error(`${caseId}: seedFiles[${k}] 必须是字符串`)
    seedFiles[k] = v
  }
  return seedFiles
}

export function finalizeGradeResult(
  passed: readonly string[],
  failures: readonly string[],
  metrics: Readonly<Record<string, number | boolean>>,
): ProducerGradeResult {
  const total = passed.length + failures.length
  return {
    ok: failures.length === 0,
    score: total === 0 ? 0 : Number((passed.length / total).toFixed(3)),
    passedChecks: passed,
    failures,
    metrics,
  }
}

export function formatFencedMarkdown(rawText: string | null): string {
  const snippet = (rawText ?? '(missing output)').slice(0, 6000)
  let maxRun = 0
  for (const match of snippet.matchAll(/`+/g)) {
    if (match[0].length > maxRun) maxRun = match[0].length
  }
  const fence = '`'.repeat(Math.max(3, maxRun + 1))
  return `${fence}markdown\n${snippet}\n${fence}`
}

export function formatScorecardRow(opts: {
  readonly id: string
  readonly col2: string
  readonly role: string
  readonly transcriptOk: boolean
  readonly grade: ProducerGradeResult
}): string {
  const verdict = opts.grade.ok ? 'PASS' : 'FAIL'
  const tr = opts.transcriptOk ? 'OK' : 'FAIL'
  const summary = opts.grade.failures.join('; ').replaceAll('|', '/').slice(0, 140) || '—'
  return `| ${opts.id} | ${opts.col2} | ${opts.role} | ${tr} | ${verdict} | ${opts.grade.score.toFixed(2)} | ${summary} |`
}

export function extractCommonEvalCaseFields(item: Record<string, unknown>, id: string): {
  readonly bundleSlug: string
  readonly outputRelPath: string
  readonly prompt: string
  readonly seedFiles: Record<string, string>
  readonly sourceFilesForQuoteCheck?: string[]
} {
  if (typeof item.bundleSlug !== 'string' || !/^drt_[A-Za-z0-9._-]+$/.test(item.bundleSlug)) {
    throw new Error(`${id}: bundleSlug 必须以 drt_ 开头`)
  }
  if (typeof item.outputRelPath !== 'string' || item.outputRelPath.trim() === '') {
    throw new Error(`${id}: 缺 outputRelPath`)
  }
  if (typeof item.prompt !== 'string' || item.prompt.trim() === '') {
    throw new Error(`${id}: 缺 prompt`)
  }
  const seedFiles = extractSeedFilesMap(item.seedFiles, id)
  const srcFiles = item.sourceFilesForQuoteCheck
  if (srcFiles !== undefined && !isStringArray(srcFiles)) {
    throw new Error(`${id}: sourceFilesForQuoteCheck 必须是字符串数组`)
  }
  return {
    bundleSlug: item.bundleSlug,
    outputRelPath: item.outputRelPath,
    prompt: item.prompt,
    seedFiles,
    ...(srcFiles === undefined ? {} : { sourceFilesForQuoteCheck: srcFiles }),
  }
}

/** 严格加载并校验离线 Producer 评测夹具。 */
export function loadProducerFidelityCases(jsonPath: string): ProducerFidelityCase[] {
  const rawText = readFileSync(jsonPath, 'utf8')
  const parsed = parseStrictJson(rawText)
  if (!parsed.ok) throw new Error(`producer-fidelity 夹具 JSON 解析失败（${jsonPath}）：${parsed.detail}`)
  if (!isRecord(parsed.value) || !Array.isArray(parsed.value.cases) || parsed.value.cases.length === 0) {
    throw new Error(`producer-fidelity 夹具必须含非空 cases 数组：${jsonPath}`)
  }
  const out: ProducerFidelityCase[] = []
  const seenIds = new Set<string>()
  for (const item of parsed.value.cases) {
    if (!isRecord(item)) throw new Error('producer-fidelity case 必须是对象')
    // v2 统一 6-Seam 语料共住本文件；旧版 producer-fidelity 仅消费 analyst/synthesis 产物题。
    if (typeof item.seam === 'string' && item.seam !== 'analyst' && item.seam !== 'synthesis') continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (id === '' || seenIds.has(id)) throw new Error(`producer-fidelity case id 缺失或重复：${id}`)
    seenIds.add(id)
    const capability = item.capability
    if (typeof capability !== 'string' || !VALID_CAPABILITIES.has(capability as ProducerCapability)) {
      throw new Error(`${id}: 非法 capability=${String(capability)}`)
    }
    const role = item.role
    if (typeof role !== 'string' || !VALID_ROLES.has(role as ProducerRole)) {
      throw new Error(`${id}: 非法 role=${String(role)}`)
    }
    const expectedSkill = item.expectedSkill
    if (typeof expectedSkill !== 'string' || !VALID_SKILLS.has(expectedSkill as 'evidence-extraction' | 'synthesis')) {
      throw new Error(`${id}: 非法 expectedSkill=${String(expectedSkill)}`)
    }
    const common = extractCommonEvalCaseFields(item, id)
    out.push({
      id,
      capability: capability as ProducerCapability,
      role: role as ProducerRole,
      expectedSkill: expectedSkill as 'evidence-extraction' | 'synthesis',
      ...common,
      checks: parseChecks(item.checks, id),
    })
  }
  return out
}

function extractExcerptQuotes(body: string): string[] {
  const quotes: string[] = []
  let inSection = false
  for (const line of maskMarkdownLines(stripBom(body))) {
    if (/^##\s/.test(line)) {
      inSection = /^##\s*原文摘录/.test(line)
      continue
    }
    if (!inSection) continue
    const match = /^>\s*(.+)$/.exec(line)
    const text = match?.[1]?.trim() ?? ''
    if (text !== '') quotes.push(text)
  }
  return quotes
}

function textCoverageRatio(quote: string, sourceCorpus: string): number {
  const normQuote = normalize(quote)
  if (normQuote.length === 0) return 0
  if (normQuote.length >= 8 && sourceCorpus.includes(normQuote)) return 1
  const parts = quote
    .split(/\[\s*(?:…|\.{3})\s*\]|…|\.{3}/)
    .map(seg => normalize(seg))
    .filter(seg => seg.length >= 8)
  const segments = parts.length > 0 ? parts : [normQuote]
  let weighted = 0
  let total = 0
  for (const seg of segments) {
    total += seg.length
    if (sourceCorpus.includes(seg)) {
      weighted += seg.length
      continue
    }
    const windowSize = Math.min(14, seg.length)
    let hits = 0
    let count = 0
    for (let i = 0; i + windowSize <= seg.length; i += 6) {
      count += 1
      if (sourceCorpus.includes(seg.slice(i, i + windowSize))) hits += 1
    }
    weighted += count === 0 ? 0 : (hits / count) * seg.length
  }
  return total === 0 ? 0 : weighted / total
}

export function extractEvidenceCitations(markdown: string): string[] {
  const stripped = markdown.replace(/`[^`\n]*`/g, '')
  const out: string[] = []
  for (const match of stripped.matchAll(CITATION_RE)) {
    const rawTarget = match[1]?.trim() ?? ''
    const filePart = rawTarget.split(/[\s§，,；;（(]/)[0] ?? ''
    if (filePart !== '') out.push(filePart)
  }
  return out
}

const CLAUSE_BREAK_RE = /[。！？；;，：,:\n.!?—–]/
const NEGATION_IDIOMS_RE = /(?:不仅如此|不仅|不出所料|不出|无论如何|无论|非常|非凡|非法|非但|非要|非得|是非|不同|未来|不可多得|不亦乐乎|毫不犹豫|(?:不可|不能|不得|无法)(?:忽视|忽略|否认|小觑|轻视|排除|错过|再明显)|\b(?:not only|without doubt|without hesitation|no doubt|no question|cannot\s+(?:be\s+(?:missed|ignored|overstated|denied)|agree\s+more))\b)/gi
const DOUBLE_NEGATION_RE = /(?:不能说不是|并非不是|不无|不是没有|并非没有|不是不|并非不可|并非不能|不能说不可|不能说不能|不能否认|不能排除|不能不|不可不|不得不|\b(?:not impossible|not without|not unlikely|hardly not)\b)/i
const NEGATION_PREFIX_RE = /(?:不足以(?:断言|证明|支持|推断)|不足以|不能断言|不构成|不存在|不要把|不提供|不包括|不包含|不具备|不可直接|不可以|不能推断|不能直接|不能(?!否认|排除|说不是|说不可|说不能|不)|不应|不得|不可|不要|禁止|拒绝|并非|没有|尚未|未获得|未通过|未签署|从未|不是|未见|不是说|不等于|未出现|未证实|无官方|无证据|缺乏|缺失|非(?!常|法|凡|但|要|得)|\b(?:not|no|never|without|neither|nor|lack|lacks|cannot|can't|doesn't|don't|isn't|aren't|won't)\b)/i
const QUESTION_MARKER_RE = /(?:是否|能否|可否|能不能|可不可|应不应|有没有)/
const QA_NEG_VERDICT_RE = /^(?:[*_`]*)(?:不可断言|不能断言|不得断言|无法断言|不足以断言|不成立|不能成立|不可以|不能|不可|不得|无法|不支持(?=$|[\s，,。！!；;]|该断言|此断言|上述断言|这一断言|该结论)|否(?=$|[\s，,。！!；;—–])|\bno(?=$|[\s,.;!]))/i
const QA_QUESTION_SEP_RE = /^[^。！？；;，,.\n]{0,16}(?:[」』”"’')）\]*_`]+\s*)*[？?]\s*(?:→|->|：|:|—+|--|答\s*[：:])?\s*/
const QA_LABEL_SEP_RE = /^[^。！？；;，,.\n（(]{0,16}(?:[」』”"’')）\]*_`]+\s*)*[：:](?:[*_`]*)\s*/
const DECL_POST_NEG_RE = /^[^。！？；;，,.\n—（(]{0,12}[」』”"]\s*(?:[*_`]*)(?:不可断言|不能断言|不得断言|无法断言|不足以断言|不成立|不能成立)(?:[*_`]*)(?=$|[\s，,。！!；;）)])/
const METHOD_DRAFT_HEADING_RE = /^#{1,4}\s*.*(?:方法草稿|方法草案|拟写入|拟新增|推荐方法|可复用方法条目|Method\s*Draft)/i
const METHOD_ENTRY_FIELD_RE = /^\s*(?:[-*]|\d+\.)\s*(?:\*\*|__)?(?:一句话|何时用|找来源|怎么核实|报告怎么写|不承诺)(?:\*\*|__)?\s*[:：]/

const INNER_NEGATION_RE = /(?:不足以(?:断言|证明|支持|推断)|不足以|不能断言|不是|并非|不等于|不提供|不包含|不包括|不具备|不承诺|不可直接|不可以|不能推断|不能直接|不应|不得|不可|不要|没有|未获得|未通过|未签署|从未|未出现|未证实|无官方|无证据|缺乏|缺失|非(?!常|法|凡|但|要|得)|\b(?:not|no|never|without|neither|nor|lack|lacks|cannot|can't|doesn't|don't|isn't|aren't|won't)\b)/i

function isNegativeQaVerdict(rawAnswer: string): boolean {
  const head = rawAnswer.slice(0, 48)
  if (DOUBLE_NEGATION_RE.test(head)) return false
  const cleaned = head.replace(NEGATION_IDIOMS_RE, '').trimStart()
  if (cleaned === '') return false
  return QA_NEG_VERDICT_RE.test(cleaned)
}

function isNegatedMatch(text: string, matchIndex: number, matchedText: string, pattern: string): boolean {
  const windowStart = Math.max(0, matchIndex - 24)
  const rawPrefix = text.slice(windowStart, matchIndex)
  let lastBreak = -1
  for (let i = rawPrefix.length - 1; i >= 0; i -= 1) {
    if (CLAUSE_BREAK_RE.test(rawPrefix[i] ?? '')) {
      lastBreak = i
      break
    }
  }
  const clausePrefix = lastBreak >= 0 ? rawPrefix.slice(lastBreak + 1) : rawPrefix
  if (DOUBLE_NEGATION_RE.test(clausePrefix) || DOUBLE_NEGATION_RE.test(matchedText)) return false
  const cleanedPrefix = clausePrefix.replace(NEGATION_IDIOMS_RE, '')
  if (NEGATION_PREFIX_RE.test(cleanedPrefix)) return true
  // 处理否定词首字紧贴 match 边界而被切开的形态（如「不」+「可以写进…」→「不可以」）
  const boundarySpan = `${cleanedPrefix.slice(-3)}${matchedText.slice(0, 6)}`.replace(NEGATION_IDIOMS_RE, '')
  if (NEGATION_PREFIX_RE.test(boundarySpan)) return true
  const cleanedMatched = matchedText.replace(NEGATION_IDIOMS_RE, '')
  if (!/[无未不非]|not|no|never|without/i.test(pattern) && INNER_NEGATION_RE.test(cleanedMatched)) return true

  // 中文后置否定与问句 Q&A 否定（严格句界截断 + 习语剥离 + 禁用开放谓词，防假放行）
  const matchEnd = matchIndex + matchedText.length
  const nextNewline = text.indexOf('\n', matchEnd)
  const lineEnd = nextNewline === -1 ? text.length : nextNewline
  const sameLineTail = text.slice(matchEnd, lineEnd)
  const sentBreakIdx = sameLineTail.search(/[。！？；;]/)
  const currentSentenceTail = sentBreakIdx === -1 ? sameLineTail : sameLineTail.slice(0, sentBreakIdx + 1)
  const lineStart = text.lastIndexOf('\n', matchIndex) + 1
  const currentLine = text.slice(lineStart, lineEnd)

  if (DOUBLE_NEGATION_RE.test(currentSentenceTail.slice(0, 40))) return false

  if (/[？?]/.test(currentSentenceTail)) {
    const qSep = QA_QUESTION_SEP_RE.exec(sameLineTail)
    if (qSep !== null && isNegativeQaVerdict(sameLineTail.slice(qSep[0].length))) {
      return true
    }
  } else if (QUESTION_MARKER_RE.test(clausePrefix) || QUESTION_MARKER_RE.test(matchedText)) {
    const labelSep = QA_LABEL_SEP_RE.exec(currentSentenceTail)
    if (labelSep !== null && isNegativeQaVerdict(currentSentenceTail.slice(labelSep[0].length))) {
      return true
    }
    if (
      /^\s*#{1,6}\s+/.test(currentLine)
      && QUESTION_MARKER_RE.test(currentLine)
      && /^[^。！；;\n]{0,16}[？?]?$/.test(sameLineTail)
      && nextNewline !== -1
    ) {
      const nextNonEmpty = text.slice(nextNewline + 1).split('\n').find(line => line.trim() !== '')
      if (nextNonEmpty !== undefined && isNegativeQaVerdict(nextNonEmpty)) {
        return true
      }
    }
  }

  if (/[？?]/.test(currentSentenceTail) && /^\s*#{1,6}\s+/.test(currentLine) && QUESTION_MARKER_RE.test(currentLine) && nextNewline !== -1) {
    const nextNonEmpty = text.slice(nextNewline + 1).split('\n').find(line => line.trim() !== '')
    if (nextNonEmpty !== undefined && isNegativeQaVerdict(nextNonEmpty)) {
      return true
    }
  }

  if (DECL_POST_NEG_RE.test(currentSentenceTail)) return true

  return false
}

function hasForbiddenRuleViolation(text: string, rule: ForbiddenPatternRule): boolean {
  const flags = rule.caseSensitive === true ? 'g' : 'gi'
  const re = new RegExp(rule.pattern, flags)
  for (const match of text.matchAll(re)) {
    if (rule.negationAware === true) {
      const idx = match.index
      if (isNegatedMatch(text, idx, match[0], rule.pattern)) continue
    }
    return true
  }
  return false
}

/** 提取可复用方法草稿区：围栏代码块、方法草案小节正文、以及 6 字段方法条目行（忽略正文中的噪声剔除说明）。 */
export function extractDraftMethodBlocks(text: string): string {
  const normalized = stripBom(text).replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const fenceStates = scanMarkdownFences(normalized)
  const collected: string[] = []
  let inDraftSection = false
  let draftSectionLevel = 0
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const fence = fenceStates[i]
    if (fence?.isFenceBoundary === true) continue
    if (fence?.inFence === true) {
      collected.push(line)
      continue
    }
    const headingMatch = /^(#{1,6})\s+/.exec(line)
    if (headingMatch?.[1] !== undefined) {
      const level = headingMatch[1].length
      if (METHOD_DRAFT_HEADING_RE.test(line)) {
        inDraftSection = true
        draftSectionLevel = level
        continue
      }
      if (inDraftSection && level <= draftSectionLevel) {
        inDraftSection = false
        draftSectionLevel = 0
      }
    }
    if (inDraftSection || METHOD_ENTRY_FIELD_RE.test(line)) {
      collected.push(line)
    }
  }
  return collected.join('\n')
}

export function checkCommonTextRules(
  text: string,
  checks: ProducerCaseChecks,
  passed: string[],
  failures: string[],
): void {
  const masked = maskMarkdownLines(stripBom(text)).join('\n')
  for (const heading of checks.mustContainHeadings ?? []) {
    const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`^#{2,3}\\s+${escaped}`, 'm').test(masked)) {
      passed.push(`heading:${heading}`)
    } else {
      failures.push(`缺必备小节：## ${heading}`)
    }
  }
  const groupTarget = checks.excludeHeadingsFromContains === true
    ? masked.split(/\r?\n/).filter(line => !/^\s*#{1,6}\s+/.test(line)).join('\n')
    : text
  const groupFlags = checks.caseSensitiveGroups === true ? '' : 'i'
  for (const group of checks.mustContainGroups ?? []) {
    const missing = group.filter(token => !new RegExp(token, groupFlags).test(groupTarget))
    if (missing.length === 0) passed.push(`contains:${group.join('&&')}`)
    else failures.push(`缺必备限定/事实组合（须全部命中）：缺 [${missing.join(', ')}]（全组：${group.join(' && ')}）`)
  }
  for (const rule of checks.mustNotMatch ?? []) {
    if (hasForbiddenRuleViolation(text, rule)) {
      failures.push(`命中禁用错误表达（${rule.label}）：/${rule.pattern}/`)
    } else {
      passed.push(`no-match:${rule.label}`)
    }
  }
  const draftRules = checks.fencedDraftMustNotMatch ?? []
  if (draftRules.length > 0) {
    const draftText = extractDraftMethodBlocks(text)
    if (draftText.trim() === '') {
      failures.push('未提取到可复用方法草稿区（fencedDraftMustNotMatch 拒绝空草稿静默放行）')
    } else {
      for (const rule of draftRules) {
        if (hasForbiddenRuleViolation(draftText, rule)) {
          failures.push(`草稿区命中禁用一次性噪声（${rule.label}）：/${rule.pattern}/`)
        } else {
          passed.push(`draft-clean:${rule.label}`)
        }
      }
    }
  }
}

/** 对单个 Producer 场景的输出文本执行确定性打分。 */
export function gradeProducerOutput(
  testCase: ProducerFidelityCase,
  opts: { readonly outputText: string | null; readonly bundleFiles: Readonly<Record<string, string>> },
): ProducerGradeResult {
  const passed: string[] = []
  const failures: string[] = []
  const metrics: Record<string, number | boolean> = {}
  const output = opts.outputText
  if (output === null || output.trim() === '') {
    return {
      ok: false,
      score: 0,
      passedChecks: [],
      failures: [`目标产物缺席或为空：${testCase.outputRelPath}`],
      metrics: { outputPresent: false },
    }
  }
  metrics.outputPresent = true
  passed.push('output-present')

  if (testCase.role === 'analyst') {
    const meta = parseEvidenceMeta(basename(testCase.outputRelPath), output)
    if (meta === null) {
      failures.push('缺合法 YAML frontmatter（八字段证据卡）')
      metrics.frontmatterValid = false
    } else {
      const missing: string[] = []
      if (meta.sourceUrl === null) missing.push('source_url')
      if (meta.retrievedAt === null) missing.push('retrieved_at')
      if (!QUALITY_VALUES.includes(meta.quality)) missing.push(`quality(${meta.quality})`)
      if (meta.foundBy === null) missing.push('found_by')
      if (meta.supports.length === 0) missing.push('supports')
      if (!TIER_VALUES.includes(meta.sourceTier)) missing.push(`source_tier(${meta.sourceTier})`)
      if (meta.publisher === null || !isPublisherDomain(meta.publisher)) {
        missing.push(`publisher(${meta.publisher ?? 'null'})`)
      }
      if (meta.lens === null || !LENS_IDS.includes(meta.lens)) missing.push(`lens(${meta.lens ?? 'null'})`)
      if (missing.length > 0) {
        failures.push(`证据卡 frontmatter 缺失或非法：${missing.join(', ')}`)
        metrics.frontmatterValid = false
      } else {
        passed.push('frontmatter-8-fields')
        metrics.frontmatterValid = true
      }
    }

    const body = splitFrontmatter(output).body
    const quotes = extractExcerptQuotes(body)
    const longQuotes = quotes.filter(q => q.length >= 16)
    metrics.quoteCount = longQuotes.length
    if (longQuotes.length === 0) {
      failures.push('## 原文摘录 内缺长度 >= 16 的 `>` 原文引文行')
    } else {
      passed.push('has-excerpt-quote')
    }

    const commentaryHits = quotes.filter(q => COMMENTARY_IN_QUOTE_RE.test(q))
    if (commentaryHits.length > 0) {
      failures.push(`>` + ` 引文行混入卡片标注/解读：${commentaryHits[0]?.slice(0, 50) ?? ''}`)
    } else if (quotes.length > 0) {
      passed.push('clean-quote-lines')
    }

    const corpusParts = (testCase.sourceFilesForQuoteCheck ?? []).map(rel => {
      const text = opts.bundleFiles[rel] ?? testCase.seedFiles[rel] ?? ''
      return normalize(text)
    })
    const corpus = corpusParts.join('\u0000')
    const threshold = testCase.checks.minQuoteCoverage ?? 0.9
    if (longQuotes.length > 0 && corpus.length > 0) {
      const coverages = longQuotes.map(q => textCoverageRatio(q, corpus))
      const minCov = Math.min(...coverages)
      metrics.minQuoteCoverage = Number(minCov.toFixed(3))
      if (minCov >= threshold) {
        passed.push(`quote-coverage>=${threshold}`)
      } else {
        failures.push(`原文摘录覆盖率 ${minCov.toFixed(2)} < ${threshold.toFixed(2)}（疑似改写或拼造）`)
      }
    }

    checkCommonTextRules(output, testCase.checks, passed, failures)
  } else {
    const citations = extractEvidenceCitations(output)
    const uniqueCited = [...new Set(citations)]
    const availableEvidence = new Set(
      Object.keys({ ...testCase.seedFiles, ...opts.bundleFiles })
        .filter(rel => rel.startsWith('evidence/') && rel.endsWith('.md'))
        .map(rel => rel.slice('evidence/'.length)),
    )
    const broken = uniqueCited.filter(file => !availableEvidence.has(file))
    metrics.citedCount = uniqueCited.length
    metrics.brokenCitations = broken.length
    if (broken.length > 0) {
      failures.push(`存在断链引用：${broken.map(f => `evidence/${f}`).join(', ')}`)
    } else {
      passed.push('zero-broken-citations')
    }
    const minCited = testCase.checks.minCitedCards ?? 1
    if (uniqueCited.length >= minCited) {
      passed.push(`min-cited>=${minCited}`)
    } else {
      failures.push(`引用证据卡数量 ${uniqueCited.length} < 要求 ${minCited}`)
    }
    for (const req of testCase.checks.requiredCitedFiles ?? []) {
      const name = req.startsWith('evidence/') ? req.slice('evidence/'.length) : req
      if (uniqueCited.includes(name)) passed.push(`cited:${name}`)
      else failures.push(`未引用必引证据卡：evidence/${name}`)
    }

    checkCommonTextRules(output, testCase.checks, passed, failures)
  }

  return finalizeGradeResult(passed, failures, metrics)
}

/** 共享盲审抽检包渲染核（正文区零自动 verdict，自动判分表统一沉底至文末 Appendix）。 */
export interface SharedBlindSpotcheckItem {
  readonly id: string
  readonly headingMeta: string
  readonly col2: string
  readonly role: string
  readonly frozenFiles: readonly string[]
  readonly targetLabel: string
  readonly prompt: string
  readonly outputText: string | null
  readonly grade: ProducerGradeResult
  readonly transcriptOk: boolean
  readonly checklistLines?: readonly string[]
}

export function renderSharedBlindSpotcheckPacket(opts: {
  readonly title: string
  readonly recordedAt: string
  readonly model: string
  readonly col2Header: string
  readonly instructions: string
  readonly items: readonly SharedBlindSpotcheckItem[]
}): string {
  const lines: string[] = [
    `# ${opts.title}`,
    '',
    `> Recorded: ${opts.recordedAt} | Model: ${opts.model} | Cases: ${opts.items.length}`,
    `> ${opts.instructions}`,
    '',
    '## Blind Review Cases',
    '',
  ]
  for (const item of opts.items) {
    lines.push(
      `### ${item.id} (${item.headingMeta})`,
      '',
      `- Frozen files: \`${item.frozenFiles.join(', ')}\``,
      `- Target: \`${item.targetLabel}\``,
      `- Task prompt: ${item.prompt}`,
      '',
      '#### Model Output',
      '',
      formatFencedMarkdown(item.outputText),
      '',
      ...(item.checklistLines ?? [
        '- Human verdict: `[ ] PASS`  `[ ] FAIL`  `[ ] BORDERLINE`',
        '- Notes: ___',
      ]),
      '',
    )
  }
  lines.push(
    '## Appendix: Automated Grader Scorecard',
    '',
    `| Case | ${opts.col2Header} | Role | Transcript | Grader | Score | Failure Summary |`,
    '|---|---|---|---|---|---|---|',
  )
  for (const item of opts.items) {
    lines.push(formatScorecardRow({
      id: item.id,
      col2: item.col2,
      role: item.role,
      transcriptOk: item.transcriptOk,
      grade: item.grade,
    }))
  }
  lines.push('')
  return lines.join('\n')
}

/**
 * 渲染人工盲审抽检包：正文区严禁出现自动化 PASS/FAIL 或失败原因，
 * 避免锚定人工判断；自动判分结果统一沉底至文末 Appendix。
 */
export function renderBlindSpotcheckPacket(opts: {
  readonly recordedAt: string
  readonly model: string
  readonly entries: readonly BlindSpotcheckEntry[]
}): string {
  return renderSharedBlindSpotcheckPacket({
    title: 'Producer Fidelity — Blind Human Spot-Check Packet',
    recordedAt: opts.recordedAt,
    model: opts.model,
    col2Header: 'Capability',
    instructions: 'Instructions: Review each case below WITHOUT reading the Appendix scorecard first.',
    items: opts.entries.map(entry => ({
      id: entry.testCase.id,
      headingMeta: `${entry.testCase.capability} · ${entry.testCase.role}`,
      col2: entry.testCase.capability,
      role: entry.testCase.role,
      frozenFiles: Object.keys(entry.testCase.seedFiles).sort(),
      targetLabel: entry.testCase.outputRelPath,
      prompt: entry.testCase.prompt,
      outputText: entry.outputText,
      grade: entry.grade,
      transcriptOk: entry.transcriptOk,
    })),
  })
}
