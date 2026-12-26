/**
 * verdicts-schema.ts — `review/claims.json` 与 `review/verdicts-r<N>.json` 纯无 IO 校验核（零 `node:*`）。
 *
 * 单源校验逻辑同时服务运行期写后纠偏（`[guard:verdicts-schema]`）与离线裁决审计。
 */
import { parseStrictJson } from '../shared/json-strict.ts'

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
