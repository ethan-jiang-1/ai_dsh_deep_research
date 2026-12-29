/**
 * verdicts-schema.ts — `review/claims.json` 与 `review/verdicts-r<N>.json` 纯无 IO 校验核（零 `node:*`）。
 *
 * 单源校验逻辑同时服务运行期写后纠偏（`[guard:verdicts-schema]`）与离线裁决审计。
 */
import { parseStrictJson } from '../shared/json-strict.ts'
import { durableAgentPresetOf, WRITE_TOOLS } from '../events/journal-wire.ts'
import { asRecord } from '../shared/text-fold.ts'

/** 验证者「写」工具闭集（pack 单源 WRITE_TOOLS + bash/pwsh；供 research-tools 与 verdict-audit-core 共用）。 */
export const VERIFIER_WRITE_TOOLS: ReadonlySet<string> = new Set([...WRITE_TOOLS, 'bash', 'pwsh'])

/** claim 与 final 的包含判据（去 `[来源:]` / `[source:]` + 空白归一；供 research-tools 与 verdict-audit-core 共用）。 */
export function normalizeClaimForContains(raw: unknown): string {
  const text = typeof raw === 'string' ? raw : ''
  return text.replace(/\[(?:来源|source)\s*[:：][^\]]*\]/giu, ' ').replace(/\s+/gu, ' ').trim()
}

/** 从 child 会话事件与头部提取 durable 事实（无 fs / 无子进程；供 research-tools 与 verdict-audit-core 共用）。 */
export function extractChildSessionFacts(
  events: readonly unknown[],
  header?: Readonly<Record<string, unknown>> | null,
): {
  readonly preset: string | null
  readonly depth: number | null
  readonly parentSession: string | null
  readonly cwd: string | null
  readonly assistantTexts: string[]
  readonly finalAssistantText: string | null
  readonly toolNames: string[]
  readonly writeToolsUsed: string[]
} {
  let depth: number | null = typeof header?.delegationDepth === 'number' && Number.isSafeInteger(header.delegationDepth)
    ? header.delegationDepth
    : null
  let parentSession: string | null = typeof header?.parentSession === 'string' && header.parentSession.trim() !== ''
    ? header.parentSession
    : null
  let cwd: string | null = typeof header?.cwd === 'string' ? header.cwd : null
  const assistantTexts: string[] = []
  let finalAssistantText: string | null = null
  const toolNames: string[] = []
  const writeToolsUsed: string[] = []

  for (const rawEv of events) {
    const ev = asRecord(rawEv)
    if (ev === null) continue
    const data = asRecord(ev.data)
    if (ev.type === 'session') {
      if (typeof ev.delegationDepth === 'number') depth = ev.delegationDepth
      if (typeof ev.parentSession === 'string') parentSession = ev.parentSession
      if (typeof ev.cwd === 'string') cwd = ev.cwd
    } else if (ev.type === 'tool/call') {
      const toolName = data?.name
      if (typeof toolName === 'string') {
        toolNames.push(toolName)
        if (VERIFIER_WRITE_TOOLS.has(toolName)) writeToolsUsed.push(toolName)
      }
    } else if (ev.type === 'assistant/message') {
      const message = asRecord(data?.message)
      const content = message?.content
      if (!Array.isArray(content)) continue
      const parts: string[] = []
      for (const block of content) {
        const rec = asRecord(block)
        if (rec?.type === 'text' && typeof rec.text === 'string') parts.push(rec.text)
      }
      const joined = parts.join('\n')
      if (joined.trim() !== '') {
        assistantTexts.push(joined)
        finalAssistantText = joined
      }
    }
  }
  return {
    preset: durableAgentPresetOf(header !== undefined && header !== null ? [{ type: 'session', ...header }, ...events] : events),
    depth,
    parentSession,
    cwd,
    assistantTexts,
    finalAssistantText,
    toolNames,
    writeToolsUsed,
  }
}

/** 四值裁决闭集。 */
export const VERDICT_VALUES = ['supported', 'partially_supported', 'unsupported', 'unverifiable']

/** 结论性裁决：有它就算覆盖（`unverifiable` 不算）。 */
export const CONCLUSIVE_VERDICTS = new Set(['supported', 'partially_supported', 'unsupported'])

/** 复核轮次上限：r1 首验、r2 复验；超限升级，不加轮。 */
export const MAX_ROUNDS = 2

/** 一条诊断（code = 机器可判的点名；detail = 人可读原因）。 */
export interface AuditProblem {
  code: string
  detail: string
}

/** 新契约 run 的 claim 覆盖强制日（无 schema 的旧形态才按日期断代）。 */
export const CLAIMS_CONTRACT_DATE = '2026-11-11'

/**
 * 是否强制 claim 覆盖：schema 在场即现行整数契约，**不受 created 日期回拨影响**；
 * 无 schema 的旧形态才按契约日期断代（2026-12-14 复盘：回拨 created 让门「不适用」）。
 */
export function requiresClaimCoverage(input: {
  readonly legacy: boolean
  readonly schemaPresent: boolean
  readonly type: string | null
  readonly epoch: string | null
}): boolean {
  if (input.legacy) return false
  if (input.type === 'quick_factual') return false
  if (input.schemaPresent) return true
  return typeof input.epoch === 'string' && input.epoch !== '' && input.epoch >= CLAIMS_CONTRACT_DATE
}

/** claim 表里的一条 claim（v2 形状）。 */
export interface ClaimRow {
  id: string
  text: string
  critical: boolean
  topics: string[]
  evidence: string[]
  urls: string[]
}

/** claim 表解析结果（`value` = null 时 `problems` 必非空）。 */
export interface ClaimsParseResult {
  value: { finalRef: number; claims: ClaimRow[]; criticalExemption: string | null } | null
  problems: AuditProblem[]
}

/** 一轮裁决里的一个 child 批。 */
export interface VerdictBatch {
  session: string
  preset: string
  depth: number
  raw: string
}

/** 单条裁决（`verdict`/`quote`/`reason`/`source_tier_ok` 保持原始 JSON 形态，值域由审计阶段判）。 */
export interface VerdictRow {
  claim_id: string
  batch: number
  verdict: unknown
  quote: unknown
  reason: unknown
  rechecked_urls: string[]
  source_tier_ok: unknown
}

/** 一轮裁决文件解析结果（`value` = null 时 `problems` 必非空）。 */
export interface VerdictsParseResult {
  value: { round: number; batches: VerdictBatch[]; verdicts: VerdictRow[] } | null
  problems: AuditProblem[]
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string')
const nonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isSafeInt = (v: unknown, min = Number.MIN_SAFE_INTEGER): boolean => typeof v === 'number' && Number.isSafeInteger(v) && v >= min
const isTrue = (v: unknown): boolean => typeof v === 'boolean' && v
const textOfStrict = (value: unknown): string => (typeof value === 'string' ? value : '')

/** http(s) URL 校验（BUG-270）：非 http(s)/不可解析 = false。 */
export const isHttpUrl = (value: unknown): boolean => {
  if (typeof value !== 'string' || value.trim() === '') return false
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

function parseJsonStrict(text: unknown, code: string): { value: unknown; problems: AuditProblem[] } {
  if (typeof text !== 'string' || text.trim() === '') return { value: null, problems: [{ code, detail: '文件为空' }] }
  const parsed = parseStrictJson(text)
  if (!parsed.ok) return { value: null, problems: [{ code, detail: `JSON 不可解析：${parsed.detail}` }] }
  return { value: parsed.value, problems: [] }
}

/** 解析并校验 claim 表（`review/claims.json` v2）。 */
export function parseClaims(text: unknown): ClaimsParseResult {
  const { value, problems } = parseJsonStrict(text, 'claims-invalid')
  if (value === null) return { value: null, problems }
  if (!isPlainObject(value)) return { value: null, problems: [{ code: 'claims-invalid', detail: '顶层必须是对象' }] }
  for (const key of Object.keys(value)) {
    if (!['version', 'finalRef', 'claims', 'critical_exemption'].includes(key)) {
      problems.push({ code: 'claims-invalid', detail: `未知字段 ${key}（形状 = version/finalRef/claims[/critical_exemption]）` })
    }
  }
  if (value.version !== 2) problems.push({ code: 'claims-invalid', detail: `version 必须是 2（实际 ${JSON.stringify(value.version)}）` })
  if (!isSafeInt(value.finalRef, 1)) problems.push({ code: 'claims-invalid', detail: 'finalRef 必须是 final/v<N> 的正整数 N' })
  if (value.critical_exemption !== undefined && value.critical_exemption !== null) {
    const reason = typeof value.critical_exemption === 'string' ? value.critical_exemption.trim() : ''
    if (reason.length < 20 || !/(critical|关键|无关键|理由)/i.test(reason)) {
      problems.push({
        code: 'claims-invalid',
        detail: 'critical_exemption 必须 ≥20 字且说明“为何没有 critical/关键结论”（不能写 x 绕过）',
      })
    }
  }
  if (!Array.isArray(value.claims) || value.claims.length === 0) {
    problems.push({ code: 'claims-invalid', detail: 'claims 必须是非空数组' })
    return { value: null, problems }
  }
  const ids = new Set<string>()
  const claims: ClaimRow[] = []
  for (const [i, raw] of value.claims.entries()) {
    const where = `claims[${i}]`
    if (!isPlainObject(raw)) {
      problems.push({ code: 'claims-invalid', detail: `${where} 必须是对象` })
      continue
    }
    for (const key of Object.keys(raw)) {
      if (!['id', 'text', 'critical', 'topics', 'evidence', 'urls'].includes(key)) {
        problems.push({ code: 'claims-invalid', detail: `${where} 未知字段 ${key}` })
      }
    }
    if (!nonEmptyString(raw.id)) problems.push({ code: 'claims-invalid', detail: `${where}.id 必须是非空字符串` })
    else if (ids.has(raw.id)) problems.push({ code: 'claims-invalid', detail: `${where}.id 重复：${raw.id}` })
    else ids.add(raw.id)
    if (!nonEmptyString(raw.text)) problems.push({ code: 'claims-invalid', detail: `${where}.text 必须是非空字符串` })
    if (typeof raw.critical !== 'boolean') problems.push({ code: 'claims-invalid', detail: `${where}.critical 必填布尔（是否 must-answer 句）` })
    for (const key of ['topics', 'evidence', 'urls']) {
      if (raw[key] !== undefined && !isStringArray(raw[key])) {
        problems.push({ code: 'claims-invalid', detail: `${where}.${key} 必须是字符串数组` })
      }
    }
    if (isStringArray(raw.urls)) {
      for (const url of raw.urls) {
        if (!isHttpUrl(url)) problems.push({ code: 'claims-invalid', detail: `${where}.urls 含非 http(s) URL：${url}` })
      }
      if (new Set(raw.urls).size !== raw.urls.length) problems.push({ code: 'claims-invalid', detail: `${where}.urls 有重复` })
    }
    claims.push({
      id: typeof raw.id === 'string' ? raw.id : '',
      text: typeof raw.text === 'string' ? raw.text : '',
      critical: isTrue(raw.critical),
      topics: isStringArray(raw.topics) ? raw.topics : [],
      evidence: isStringArray(raw.evidence) ? raw.evidence : [],
      urls: isStringArray(raw.urls) ? raw.urls : [],
    })
  }
  if (problems.length > 0) return { value: null, problems }
  const finalRef = typeof value.finalRef === 'number' ? value.finalRef : 0
  const criticalExemption = typeof value.critical_exemption === 'string' ? value.critical_exemption : null
  return { value: { finalRef, claims, criticalExemption }, problems }
}

/** 解析一轮裁决文件（`review/verdicts-r<N>.json`）。 */
export function parseVerdicts(text: unknown): VerdictsParseResult {
  const { value, problems } = parseJsonStrict(text, 'verdicts-invalid')
  if (value === null) return { value: null, problems }
  if (!isPlainObject(value)) return { value: null, problems: [{ code: 'verdicts-invalid', detail: '顶层必须是对象' }] }
  for (const key of Object.keys(value)) {
    if (!['version', 'round', 'batches', 'verdicts'].includes(key)) {
      problems.push({ code: 'verdicts-invalid', detail: `未知字段 ${key}（形状 = version/round/batches/verdicts）` })
    }
  }
  if (value.version !== 1) problems.push({ code: 'verdicts-invalid', detail: `version 必须是 1（实际 ${JSON.stringify(value.version)}）` })
  if (!isSafeInt(value.round, 1)) problems.push({ code: 'verdicts-invalid', detail: 'round 必须是正整数' })
  if (!Array.isArray(value.batches) || value.batches.length === 0) {
    problems.push({ code: 'verdicts-invalid', detail: 'batches 必须是非空数组（一个 child 一批）' })
    return { value: null, problems }
  }
  if (!Array.isArray(value.verdicts)) {
    problems.push({ code: 'verdicts-invalid', detail: 'verdicts 必须是数组' })
    return { value: null, problems }
  }
  const batches: VerdictBatch[] = []
  for (const [i, raw] of value.batches.entries()) {
    const where = `batches[${i}]`
    if (!isPlainObject(raw)) {
      problems.push({ code: 'verdicts-invalid', detail: `${where} 必须是对象` })
      continue
    }
    for (const key of Object.keys(raw)) {
      if (!['session', 'preset', 'depth', 'raw'].includes(key)) {
        problems.push({ code: 'verdicts-invalid', detail: `${where} 未知字段 ${key}` })
      }
    }
    if (!nonEmptyString(raw.session)) problems.push({ code: 'verdicts-invalid', detail: `${where}.session 必须是非空字符串（child 会话 id）` })
    if (!nonEmptyString(raw.preset)) problems.push({ code: 'verdicts-invalid', detail: `${where}.preset 必须是非空字符串` })
    if (!isSafeInt(raw.depth, 0)) problems.push({ code: 'verdicts-invalid', detail: `${where}.depth 必须是 >=0 的整数` })
    if (typeof raw.raw !== 'string' || raw.raw.trim() === '') {
      problems.push({ code: 'verdicts-invalid', detail: `${where}.raw 必须是 child 最终正文原文` })
    }
    batches.push({
      session: typeof raw.session === 'string' ? raw.session : '',
      preset: typeof raw.preset === 'string' ? raw.preset : '',
      depth: typeof raw.depth === 'number' ? raw.depth : -1,
      raw: typeof raw.raw === 'string' ? raw.raw : '',
    })
  }
  const verdicts: VerdictRow[] = []
  for (const [i, raw] of value.verdicts.entries()) {
    const where = `verdicts[${i}]`
    if (!isPlainObject(raw)) {
      problems.push({ code: 'verdicts-invalid', detail: `${where} 必须是对象` })
      continue
    }
    for (const key of Object.keys(raw)) {
      if (!['claim_id', 'batch', 'verdict', 'quote', 'reason', 'rechecked_urls', 'source_tier_ok'].includes(key)) {
        problems.push({ code: 'verdicts-invalid', detail: `${where} 未知字段 ${key}` })
      }
    }
    if (!nonEmptyString(raw.claim_id)) problems.push({ code: 'verdicts-invalid', detail: `${where}.claim_id 必须是非空字符串` })
    if (!isSafeInt(raw.batch)) problems.push({ code: 'verdicts-invalid', detail: `${where}.batch 必须是整数批次下标` })
    if (raw.rechecked_urls !== undefined && !isStringArray(raw.rechecked_urls)) {
      problems.push({ code: 'verdicts-invalid', detail: `${where}.rechecked_urls 必须是字符串数组` })
    }
    if (isStringArray(raw.rechecked_urls)) {
      for (const url of raw.rechecked_urls) {
        if (!isHttpUrl(url)) problems.push({ code: 'verdicts-invalid', detail: `${where}.rechecked_urls 含非 http(s) URL：${url}` })
      }
      if (new Set(raw.rechecked_urls).size !== raw.rechecked_urls.length) {
        problems.push({ code: 'verdicts-invalid', detail: `${where}.rechecked_urls 有重复` })
      }
    }
    if (raw.source_tier_ok !== undefined && typeof raw.source_tier_ok !== 'boolean') {
      problems.push({ code: 'verdicts-invalid', detail: `${where}.source_tier_ok 必须是布尔` })
    }
    verdicts.push({
      claim_id: typeof raw.claim_id === 'string' ? raw.claim_id : '',
      batch: typeof raw.batch === 'number' ? raw.batch : -1,
      verdict: raw.verdict,
      quote: raw.quote,
      reason: raw.reason,
      rechecked_urls: isStringArray(raw.rechecked_urls) ? raw.rechecked_urls : [],
      source_tier_ok: raw.source_tier_ok,
    })
  }
  if (problems.length > 0) return { value: null, problems }
  const round = typeof value.round === 'number' ? value.round : 0
  return { value: { round, batches, verdicts }, problems }
}

/**
 * 解析 `batch.raw`（允许剥一层 ```json 围栏；直连 JSON 优先）。
 */
export function parseRawVerdicts(raw: unknown): { ok: boolean; value: unknown } {
  const attempt = (text: string): { ok: boolean; value: unknown } => {
    const parsed = parseStrictJson(text)
    return parsed.ok ? { ok: true, value: parsed.value } : { ok: false, value: null }
  }
  const direct = attempt(textOfStrict(raw))
  if (direct.ok) return direct
  const fenced = /^\s*```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n?```\s*$/iu.exec(textOfStrict(raw))
  if (fenced === null) return direct
  return attempt(fenced[1] ?? '')
}

const stripZws = (s: unknown): string => textOfStrict(s).replace(/\p{Cf}/gu, '')

/** 原文一致口径：去结尾空白与 Unicode 格式控制字符（\p{Cf}，含 \u200b-\u200d/\u2060/\ufeff）；内部字符不许改。 */
export const normalizeVerbatim = (s: unknown): string => stripZws(s).replace(/\s+$/u, '')
const FENCE_RE = /^\s*```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n?```\s*$/iu
const verbatimMatches = (raw: unknown, childText: unknown): boolean => {
  const key = normalizeVerbatim(raw)
  if (normalizeVerbatim(childText) === key) return true
  if (FENCE_RE.test(textOfStrict(raw))) return false // raw 自己加围栏而 child 无围栏仍判 not-verbatim
  const parsedRaw = parseRawVerdicts(stripZws(raw))
  const parsedChild = parseRawVerdicts(stripZws(childText))
  return parsedRaw.ok && parsedChild.ok && JSON.stringify(parsedRaw.value) === JSON.stringify(parsedChild.value)
}

/** 在助手正文序列里找下一条与 raw 逐字一致的正文（跨轮 cursor 单调，匹配后从 afterIndex+1 起）。 */
export function nextVerbatimTextIndex(
  raw: unknown,
  texts: readonly unknown[],
  afterIndex: number,
): number {
  for (let i = afterIndex + 1; i < texts.length; i += 1) {
    if (verbatimMatches(raw, texts[i])) return i
  }
  return -1
}

/** 受核裁决投影（raw 与 verdicts 同形，便于逐字比较）。 */
export function projectVerdict(v: unknown): Record<string, unknown> {
  const row = isPlainObject(v) ? v : {}
  return {
    claim_id: row.claim_id,
    verdict: row.verdict,
    quote: row.quote,
    reason: row.reason,
    rechecked_urls: row.rechecked_urls ?? [],
    source_tier_ok: row.source_tier_ok,
  }
}

/** 核对单个 batch 的 `raw` 原文与对应 `verdicts[]` 投影是否逐字一致。 */
export function batchRawProjectionProblems(
  where: string,
  batchIndex: number,
  rawText: string,
  fileItems: readonly VerdictRow[],
): AuditProblem[] {
  const problems: AuditProblem[] = []
  const rawParsed = parseRawVerdicts(rawText)
  if (!rawParsed.ok) {
    problems.push({
      code: 'raw-reparse',
      detail: `${where}：batches[${batchIndex}].raw 不是可解析 JSON——原文必须是 child 逐字正文（代码围栏可剥一层）`,
    })
    return problems
  }
  if (!Array.isArray(rawParsed.value)) {
    problems.push({ code: 'raw-reparse', detail: `${where}：batches[${batchIndex}].raw 必须是裁决数组` })
    return problems
  }
  if (rawParsed.value.length === 0) {
    problems.push({ code: 'empty-batch', detail: `${where}：batches[${batchIndex}].raw 是空数组——每批至少一条裁决` })
    return problems
  }
  const rawIds = new Set<string>()
  for (const item of rawParsed.value) {
    if (!isPlainObject(item)) {
      problems.push({ code: 'raw-reparse', detail: `${where}：batches[${batchIndex}].raw 含非对象条目` })
      continue
    }
    if (typeof item.claim_id === 'string') {
      if (rawIds.has(item.claim_id)) {
        problems.push({ code: 'raw-reparse', detail: `${where}：batches[${batchIndex}].raw 含重复 claim_id ${item.claim_id}` })
        continue
      }
      rawIds.add(item.claim_id)
    }
    for (const extraKey of ['caveat', 'retracted', 'retraction']) {
      if (extraKey in item && item[extraKey] !== undefined && item[extraKey] !== false && item[extraKey] !== '') {
        problems.push({ code: 'raw-reparse', detail: `${where}：${String(item.claim_id)} 的 raw 含未投影撤回/保留字段 ${extraKey}` })
      }
    }
    const fileItem = fileItems.find(v => v.claim_id === item.claim_id)
    if (fileItem === undefined) {
      problems.push({
        code: 'raw-reparse',
        detail: `${where}：raw 里的 ${String(item.claim_id)} 在 verdicts 里没有对应行（原文与解析投影不一致）`,
      })
      continue
    }
    if (JSON.stringify(projectVerdict(item)) !== JSON.stringify(projectVerdict(fileItem))) {
      problems.push({
        code: 'raw-reparse',
        detail: `${where}：${String(item.claim_id)} 的解析投影与 raw 原文不一致——手改解析面即红`,
      })
    }
  }
  for (const v of fileItems) {
    if (!rawIds.has(v.claim_id)) {
      problems.push({ code: 'raw-reparse', detail: `${where}：verdicts 里的 ${v.claim_id} 在 raw 原文里找不到` })
    }
  }
  return problems
}

/** 与 claims 表相关的裁决规则（URL claim 的 supported/partially_supported 必须有 rechecked_urls）。 */
export function verdictClaimRuleProblems(input: {
  readonly claimsById: ReadonlyMap<string, ClaimRow>
  readonly verdicts: readonly VerdictRow[]
  readonly where: string
}): AuditProblem[] {
  const problems: AuditProblem[] = []
  for (const verdict of input.verdicts) {
    const claim = input.claimsById.get(verdict.claim_id)
    if (
      claim !== undefined
      && claim.urls.length > 0
      && (verdict.verdict === 'supported' || verdict.verdict === 'partially_supported')
      && verdict.rechecked_urls.length === 0
    ) {
      problems.push({
        code: 'verdict-invalid',
        detail: `${input.where}：${verdict.claim_id} 带 URL 却没有任何 rechecked_urls——重抓记录是仲裁的锚`,
      })
    }
  }
  return problems
}

/** 最新一轮 critical claim 覆盖统计与问题（写后 guard 与离线 verdict-audit 共用同一判据）。 */
export interface ClaimCoverageResult {
  readonly problems: AuditProblem[]
  readonly warnings: AuditProblem[]
  readonly covered: number
  readonly unverified: number
  readonly unsupported: number
  readonly verdicts: number
}

function claimsForCoverage(claimsText: string | null): { claims: ClaimsParseResult['value']; problems: AuditProblem[] } {
  if (typeof claimsText !== 'string' || claimsText.trim() === '') {
    return {
      claims: null,
      problems: [{ code: 'no-claims', detail: '新契约 run 缺 review/claims.json（claim 表是覆盖判据的唯一事实源）' }],
    }
  }
  const parsed = parseClaims(claimsText)
  return { claims: parsed.value, problems: [...parsed.problems] }
}

/** 只看最新一轮：critical claim 必须有结论性裁决；PASS 时 unverifiable/unsupported 必红。 */
export function latestRoundClaimCoverage(input: {
  readonly claims: readonly ClaimRow[]
  readonly rounds: ReadonlyArray<{ readonly round: number; readonly verdicts: readonly VerdictRow[] }>
  readonly readinessPass?: boolean | null
}): ClaimCoverageResult {
  const problems: AuditProblem[] = []
  const warnings: AuditProblem[] = []
  const rounds = [...input.rounds].sort((a, b) => a.round - b.round)
  const latest = rounds.at(-1)
  if (latest === undefined) {
    problems.push({ code: 'no-verdicts', detail: '缺 review/verdicts-r<N>.json（有 claim 表就必须有裁决）' })
    return { problems, warnings, covered: 0, unverified: 0, unsupported: 0, verdicts: 0 }
  }
  const verdictOf = new Map<string, VerdictRow>()
  for (const verdict of latest.verdicts) if (!verdictOf.has(verdict.claim_id)) verdictOf.set(verdict.claim_id, verdict)
  const earlierClaimIds = new Set<string>()
  for (const round of rounds.slice(0, -1)) {
    for (const verdict of round.verdicts) earlierClaimIds.add(verdict.claim_id)
  }
  const looksLikeBatchSplit = rounds.length >= 2
    && earlierClaimIds.size > 0
    && [...verdictOf.keys()].every(id => !earlierClaimIds.has(id))
  let covered = 0
  let unverified = 0
  let unsupported = 0
  for (const claim of input.claims) {
    if (!claim.critical) continue
    const verdict = verdictOf.get(claim.id)
    if (verdict === undefined) {
      const hint = looksLikeBatchSplit && earlierClaimIds.has(claim.id)
        ? '（疑似把同轮多批拆写成 verdicts-r<N>.json；<N> 是审查轮次而非批号，同轮多批应合写进同一文件的 batches[]）'
        : ''
      problems.push({ code: 'coverage-gap', detail: `${claim.id}（critical）在最新一轮 r${latest.round} 没有裁决${hint}` })
      continue
    }
    if (verdict.verdict === 'unverifiable') {
      unverified += 1
      warnings.push({ code: 'unverified-critical', detail: `${claim.id}（critical）判 unverifiable——可以交付但 readiness 只能 FAIL，且 HITL2 必须显形缺口` })
      continue
    }
    if (typeof verdict.verdict !== 'string' || !CONCLUSIVE_VERDICTS.has(verdict.verdict)) {
      problems.push({ code: 'coverage-gap', detail: `${claim.id}（critical）的裁决值非法/不是四值之一，不算覆盖` })
      continue
    }
    covered += 1
    if (verdict.verdict === 'unsupported') unsupported += 1
  }
  if (input.readinessPass === true && unverified > 0) {
    problems.push({ code: 'pass-with-unverified', detail: `review.md 写 PASS，但 ${unverified} 条 critical 判 unverifiable——不能把「带缺口的 PASS」写成 PASS（readiness 只能 FAIL）` })
  }
  if (input.readinessPass === true && unsupported > 0) {
    problems.push({ code: 'pass-with-unsupported', detail: `review.md 写 PASS，但 ${unsupported} 条 critical 判 unsupported——报告仍带着验证者判否的结论` })
  }
  return { problems, warnings, covered, unverified, unsupported, verdicts: latest.verdicts.length }
}

/**
 * 文件级 claim-verdict 覆盖校验（交付 guard 用）：解析 claims 与各轮 verdicts，
 * 复用 `latestRoundClaimCoverage`；不读会话日志（离线 verdict-audit 仍负责会话身份与原文一致性）。
 */
export function claimVerdictCoverageProblems(input: {
  readonly claimsText: string | null
  readonly rounds: ReadonlyArray<{ readonly round: number; readonly text: string }>
  readonly readinessPass?: boolean | null
}): AuditProblem[] {
  const parsedClaims = claimsForCoverage(input.claimsText)
  const problems: AuditProblem[] = [...parsedClaims.problems]
  const claims = parsedClaims.claims
  if (claims === null) return problems
  if (!claims.claims.some(claim => claim.critical) && claims.criticalExemption === null) {
    problems.push({
      code: 'no-critical',
      detail: 'claim 表没有一条 critical 且无 critical_exemption——「全都不关键」通常是表做漏了（覆盖判据只看 critical）',
    })
  }
  if (input.rounds.length === 0) {
    problems.push({ code: 'no-verdicts', detail: '缺 review/verdicts-r<N>.json（有 claim 表就必须有裁决）' })
    return problems
  }
  const parsedRounds: Array<{ round: number; batches: VerdictBatch[]; verdicts: VerdictRow[] }> = []
  const seenRounds = new Set<number>()
  for (const item of input.rounds) {
    problems.push(...validateVerdictsFile(item.text, item.round))
    const parsed = parseVerdicts(item.text)
    if (parsed.value === null) continue
    if (seenRounds.has(parsed.value.round)) {
      problems.push({ code: 'duplicate-round', detail: `第 ${parsed.value.round} 轮出现两次——裁决 append-only，不许覆盖` })
    }
    seenRounds.add(parsed.value.round)
    parsedRounds.push(parsed.value)
  }
  if (!seenRounds.has(1)) problems.push({ code: 'no-round-1', detail: '缺第 1 轮裁决（verdicts-r1.json）' })
  if (parsedRounds.length === 0) return problems
  const claimsById = new Map(claims.claims.map(claim => [claim.id, claim]))
  for (const round of parsedRounds) {
    problems.push(...verdictClaimRuleProblems({
      claimsById,
      verdicts: round.verdicts,
      where: `verdicts-r${round.round}.json`,
    }))
  }
  problems.push(...latestRoundClaimCoverage({
    claims: claims.claims,
    rounds: parsedRounds,
    readinessPass: input.readinessPass ?? null,
  }).problems)
  return problems
}

/** claim 表（`critic: light` 的 claims-only 策略）：只要求 claims 结构，不要求 critical verdict 覆盖。 */
export function claimTableProblems(input: {
  readonly claimsText: string | null
  readonly rounds?: ReadonlyArray<{ readonly round: number; readonly text: string }>
}): AuditProblem[] {
  const parsedClaims = claimsForCoverage(input.claimsText)
  const problems: AuditProblem[] = [...parsedClaims.problems]
  for (const item of input.rounds ?? []) {
    problems.push(...parseVerdicts(item.text).problems)
  }
  return problems
}

/**
 * 单文件 `review/verdicts-r<N>.json` 写后即时校验（零 IO、与离线 `auditClaimVerdicts` 同源）。
 */
export function validateVerdictsFile(text: string, expectedRound?: number): AuditProblem[] {
  const parsed = parseVerdicts(text)
  if (parsed.value === null) return parsed.problems
  const problems: AuditProblem[] = [...parsed.problems]
  const doc = parsed.value
  const where = `verdicts-r${expectedRound ?? doc.round}.json`

  if (expectedRound !== undefined && doc.round !== expectedRound) {
    problems.push({ code: 'round-mismatch', detail: `文件名轮次 ${expectedRound} ≠ 头字段 round ${doc.round}` })
  }
  if (doc.round > MAX_ROUNDS) {
    problems.push({ code: 'rounds-exceeded', detail: `出现第 ${doc.round} 轮 > 上限 ${MAX_ROUNDS}——超限要升级，不许自己加轮` })
  }
  for (const [bi, batch] of doc.batches.entries()) {
    if (batch.preset !== 'critic') {
      problems.push({ code: 'session-preset', detail: `${where}：batches[${bi}].preset=${batch.preset}——独立验证者必须是 critic` })
    }
    if (batch.depth < 1) {
      problems.push({ code: 'session-depth', detail: `${where}：batches[${bi}].depth=${batch.depth}——必须是独立 child（depth >= 1）` })
    }
  }
  const seenClaims = new Map<string, unknown>()
  const seenClaimIds = new Set<string>()
  for (const verdict of doc.verdicts) {
    if (seenClaimIds.has(verdict.claim_id)) {
      problems.push({ code: 'verdict-duplicate', detail: `${where}：${verdict.claim_id} 出现重复裁决——同一轮每个 claim 只能有一条` })
    }
    seenClaimIds.add(verdict.claim_id)
    if (seenClaims.has(verdict.claim_id) && seenClaims.get(verdict.claim_id) !== verdict.verdict) {
      problems.push({
        code: 'verdict-conflict',
        detail: `${where}：${verdict.claim_id} 有多条互相冲突的裁决`,
      })
    } else {
      seenClaims.set(verdict.claim_id, verdict.verdict)
    }
    if (typeof verdict.verdict !== 'string' || !VERDICT_VALUES.includes(verdict.verdict)) {
      problems.push({
        code: 'verdict-invalid',
        detail: `${where}：${verdict.claim_id} 的 verdict ${JSON.stringify(verdict.verdict)} 不是 ${VERDICT_VALUES.join('/')}`,
      })
    }
    if ((verdict.verdict === 'supported' || verdict.verdict === 'partially_supported') && !nonEmptyString(verdict.quote)) {
      problems.push({ code: 'verdict-invalid', detail: `${where}：${verdict.claim_id} 判 ${verdict.verdict} 但没有 quote` })
    }
    if (verdict.verdict === 'unsupported' && !nonEmptyString(verdict.reason)) {
      problems.push({ code: 'verdict-invalid', detail: `${where}：${verdict.claim_id} 判 unsupported 但没有 reason` })
    }
    if (!Number.isSafeInteger(verdict.batch) || verdict.batch < 0 || verdict.batch >= doc.batches.length) {
      problems.push({ code: 'batch-orphan', detail: `${where}：${verdict.claim_id} 的 batch=${verdict.batch} 越界` })
    }
  }
  for (const [bi, batch] of doc.batches.entries()) {
    const fileItems = doc.verdicts.filter(v => v.batch === bi)
    problems.push(...batchRawProjectionProblems(where, bi, batch.raw, fileItems))
  }
  return problems
}
