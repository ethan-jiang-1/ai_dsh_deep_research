// verdict-audit-core.ts — claim 级裁决（`review/claims.json` / `review/verdicts-r<N>.json`）的纯判据层。
//
// 为什么存在：交付判据过去只有 `review.md` 的一段 `readiness: PASS`（报告级 prose）。要机械回答
// 「每条关键结论都被独立核过吗、核成什么、裁决有没有被改」，需要 claim 级 typed 工件 + 覆盖门。
// 契约正本 = `_backlog/_archived/research/quality-loop/2026-11-10-verdict-contract.md` §5（本文件是唯一解析/判据实现，
// 改形状 = 同 diff 改契约与测试；模板 `content/templates/run/claims.json|verdicts.json` 与解析键由测试钉死）。
//
// 边界（写进报告页脚，防过度声称）：
//   · 只核**工件完整性**——覆盖、值域、原文一致、表内条目真实（claim 必须是 final 原句）、child 身份；
//   · **不核** quote 是否真支持 claim、claim 表是否漏了关键句、source tier 配不配、readiness 整篇判断；
//   · 会话日志不可读时只核文件自洽并打 warning（`session-missing`），不假装核过原文。
//
// 分层同 evidence-audit-core：本文件**无 fs / 无子进程 / 无网络**——会话事实与文件文本由 CLI 壳注入，
// tests 直调（keyless）。哈希由本层算、由门禁记；模型不填哈希（本仓 Lead 没有 bash）。
import { parseStrictJson } from '../../../packages/deep-research-pack/src/lib/shared/json-strict.ts'
import { createHash } from 'node:crypto'
import { readinessOf } from '../shared/node-gate-contracts.ts'
import { textOfStrict } from '../shared/unknown-readers.ts'
import { durableAgentPresetOf, WRITE_TOOLS as PACK_WRITE_TOOLS } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { slugInArgs } from '../../../packages/deep-research-pack/src/lib/run/bundle-bind.ts'
import { parseTopicsReport } from './findings-core.ts'

/** 四值裁决（contract §4.2）。 */
export const VERDICT_VALUES = ['supported', 'partially_supported', 'unsupported', 'unverifiable']
/** 结论性裁决：有它就算覆盖（`unverifiable` 不算）。 */
export const CONCLUSIVE_VERDICTS = new Set(['supported', 'partially_supported', 'unsupported'])
/** 复核轮次上限：r1 首验、r2 复验；超限升级，不加轮（contract §4.5）。 */
export const MAX_ROUNDS = 2
/** 新契约 run 的 claim 覆盖强制日（epoch 豁免：此日前的 bundle 与 quick_factual 不判）。 */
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

export const CLAIMS_CONTRACT_DATE = '2026-11-11'
/** 验证者不该有的手（critic 有 fs 写能力，靠审计事后核；与 DSH write/edit/apply_patch 对齐）。 */
/** 验证者「写」工具 = pack 单一正本 WRITE_TOOLS + 执行面 bash/pwsh（不另写一份清单）。 */
export const VERIFIER_WRITE_TOOLS: ReadonlySet<string> = new Set([...PACK_WRITE_TOOLS, 'bash', 'pwsh'])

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
  value: { finalRef: number, claims: ClaimRow[], criticalExemption: string | null } | null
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
  value: { round: number, batches: VerdictBatch[], verdicts: VerdictRow[] } | null
  problems: AuditProblem[]
}

/** child 会话事实（durable header 为准；缺字段给 null，不猜）。 */
export interface SessionFacts {
  preset: string | null
  depth: number | null
  parentSession: string | null
  assistantTexts: string[]
  toolNames: string[]
  /** BUG-876：本会话 write/edit 等写工具碰过的 bundle slug（归属校验，CLI/service 会话日志解析）。 */
  boundSlugs?: string[]
  /** 会话 header 的 cwd（旧夹具可缺席）。 */
  cwd?: string | null
}

/** `auditClaimVerdicts` 的统计面（报告与门禁消费）。 */
export interface ClaimVerdictStats {
  applicable: boolean
  claims: number
  critical: number
  rounds: number
  verdicts: number
  covered: number
  unverified: number
  unsupported: number
  claimsSha256: string | null
  verdictsSha256: Array<{ round: number, sha256: string }>
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string')
const nonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
/** 整数判据（`Number.isSafeInteger` 不做类型收窄，先按 number 收口再判下界）。 */
const isSafeInt = (v: unknown, min = Number.MIN_SAFE_INTEGER): boolean => typeof v === 'number' && Number.isSafeInteger(v) && v >= min
/** 严格 true 判据（非 boolean 或 false 一律 false——JSON 里的 "true"/1 不算）。 */
const isTrue = (v: unknown): boolean => typeof v === 'boolean' && v
/** 空白归一（claim↔final 的包含判据）。 */
export const normalizeText = (s: unknown): string => textOfStrict(s).replace(/\s+/gu, ' ').trim()

/** 去掉 `[来源: …]` 标记再归一——claim 是从 final 抄的句子，标记不该影响「表内条目真实」。 */
export const stripCitations = (text: unknown): string => normalizeText(textOfStrict(text).replace(/\[(?:来源|source)\s*[:：][^\]]*\]/giu, ' '))

/** 原文一致口径：去结尾空白与 Unicode 格式控制字符（\p{Cf}，含 \u200b-\u200d/\u2060/\ufeff）；内部字符不许改（BUG-485 / EXP-043）。 */
const stripZws = (s: unknown): string => textOfStrict(s).replace(/\p{Cf}/gu, '')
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

/** 文本 sha256（claims / verdicts 文件哈希的唯一实现；门禁报告消费）。 */
export const sha256Text = (text: unknown): string => createHash('sha256').update(textOfStrict(text), 'utf8').digest('hex')

/** http(s) URL 校验（BUG-270）：非 http(s)/不可解析 = false。 */
export const isHttpUrl = (value: unknown): boolean => {
  if (typeof value !== 'string' || value.trim() === '') return false
  try { const u = new URL(value); return u.protocol === 'http:' || u.protocol === 'https:' } catch { return false }
}

const parseJson = (text: unknown, code: string): { value: unknown, problems: AuditProblem[] } => {
  if (typeof text !== 'string' || text.trim() === '') return { value: null, problems: [{ code, detail: '文件为空' }] }
  // BOM 不是内容（RFC 8259 §8.1）+ 拒重复键与 Unicode 转义重复键（BUG-415 / BUG-1114）。
  const parsed = parseStrictJson(text)
  if (!parsed.ok) return { value: null, problems: [{ code, detail: `JSON 不可解析：${parsed.detail}` }] }
  return { value: parsed.value, problems: [] }
}

/**
 * 解析并校验 claim 表。
 * @param text `review/claims.json`（v2）全文。
 */
export function parseClaims(text: unknown): ClaimsParseResult {
  const { value, problems } = parseJson(text, 'claims-invalid')
  if (value === null) return { value: null, problems }
  if (!isPlainObject(value)) return { value: null, problems: [{ code: 'claims-invalid', detail: '顶层必须是对象' }] }
  for (const key of Object.keys(value)) {
    if (!['version', 'finalRef', 'claims', 'critical_exemption'].includes(key)) problems.push({ code: 'claims-invalid', detail: `未知字段 ${key}（形状 = version/finalRef/claims[/critical_exemption]）` })
  }
  if (value.version !== 2) problems.push({ code: 'claims-invalid', detail: `version 必须是 2（实际 ${JSON.stringify(value.version)}）` })
  if (!isSafeInt(value.finalRef, 1)) problems.push({ code: 'claims-invalid', detail: 'finalRef 必须是 final/v<N> 的正整数 N' })
  if (value.critical_exemption !== undefined && value.critical_exemption !== null) {
    const reason = typeof value.critical_exemption === 'string' ? value.critical_exemption.trim() : ''
    if (reason.length < 20 || !/(critical|关键|无关键|理由)/i.test(reason)) problems.push({ code: 'claims-invalid', detail: 'critical_exemption 必须 ≥20 字且说明“为何没有 critical/关键结论”（不能写 x 绕过）' })
  }
  if (!Array.isArray(value.claims) || value.claims.length === 0) {
    problems.push({ code: 'claims-invalid', detail: 'claims 必须是非空数组' })
    return { value: null, problems }
  }
  const ids = new Set<string>()
  const claims: ClaimRow[] = []
  for (const [i, raw] of value.claims.entries()) {
    const where = `claims[${i}]`
    if (!isPlainObject(raw)) { problems.push({ code: 'claims-invalid', detail: `${where} 必须是对象` }); continue }
    for (const key of Object.keys(raw)) {
      if (!['id', 'text', 'critical', 'topics', 'evidence', 'urls'].includes(key)) problems.push({ code: 'claims-invalid', detail: `${where} 未知字段 ${key}` })
    }
    if (!nonEmptyString(raw.id)) problems.push({ code: 'claims-invalid', detail: `${where}.id 必须是非空字符串` })
    else if (ids.has(raw.id)) problems.push({ code: 'claims-invalid', detail: `${where}.id 重复：${raw.id}` })
    else ids.add(raw.id)
    if (!nonEmptyString(raw.text)) problems.push({ code: 'claims-invalid', detail: `${where}.text 必须是非空字符串` })
    if (typeof raw.critical !== 'boolean') problems.push({ code: 'claims-invalid', detail: `${where}.critical 必填布尔（是否 must-answer 句）` })
    for (const key of ['topics', 'evidence', 'urls']) {
      if (raw[key] !== undefined && !isStringArray(raw[key])) problems.push({ code: 'claims-invalid', detail: `${where}.${key} 必须是字符串数组` })
    }
    if (isStringArray(raw.urls)) {
      for (const url of raw.urls) if (!isHttpUrl(url)) problems.push({ code: 'claims-invalid', detail: `${where}.urls 含非 http(s) URL：${url}` })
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
  // 上面的 problems 门已把非法值挡在门外；此处的收口只为类型面（不可达的兜底值不进结果）。
  const finalRef = typeof value.finalRef === 'number' ? value.finalRef : 0
  const criticalExemption = typeof value.critical_exemption === 'string' ? value.critical_exemption : null
  return { value: { finalRef, claims, criticalExemption }, problems }
}

/**
 * 解析一轮裁决文件。
 * @param text `review/verdicts-r<N>.json` 全文。
 */
export function parseVerdicts(text: unknown): VerdictsParseResult {
  const { value, problems } = parseJson(text, 'verdicts-invalid')
  if (value === null) return { value: null, problems }
  if (!isPlainObject(value)) return { value: null, problems: [{ code: 'verdicts-invalid', detail: '顶层必须是对象' }] }
  for (const key of Object.keys(value)) {
    if (!['version', 'round', 'batches', 'verdicts'].includes(key)) problems.push({ code: 'verdicts-invalid', detail: `未知字段 ${key}（形状 = version/round/batches/verdicts）` })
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
    if (!isPlainObject(raw)) { problems.push({ code: 'verdicts-invalid', detail: `${where} 必须是对象` }); continue }
    for (const key of Object.keys(raw)) {
      if (!['session', 'preset', 'depth', 'raw'].includes(key)) problems.push({ code: 'verdicts-invalid', detail: `${where} 未知字段 ${key}` })
    }
    if (!nonEmptyString(raw.session)) problems.push({ code: 'verdicts-invalid', detail: `${where}.session 必须是非空字符串（child 会话 id）` })
    if (!nonEmptyString(raw.preset)) problems.push({ code: 'verdicts-invalid', detail: `${where}.preset 必须是非空字符串` })
    if (!isSafeInt(raw.depth, 0)) problems.push({ code: 'verdicts-invalid', detail: `${where}.depth 必须是 >=0 的整数` })
    if (typeof raw.raw !== 'string' || raw.raw.trim() === '') problems.push({ code: 'verdicts-invalid', detail: `${where}.raw 必须是 child 最终正文原文` })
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
    if (!isPlainObject(raw)) { problems.push({ code: 'verdicts-invalid', detail: `${where} 必须是对象` }); continue }
    for (const key of Object.keys(raw)) {
      if (!['claim_id', 'batch', 'verdict', 'quote', 'reason', 'rechecked_urls', 'source_tier_ok'].includes(key)) problems.push({ code: 'verdicts-invalid', detail: `${where} 未知字段 ${key}` })
    }
    if (!nonEmptyString(raw.claim_id)) problems.push({ code: 'verdicts-invalid', detail: `${where}.claim_id 必须是非空字符串` })
    if (!isSafeInt(raw.batch)) problems.push({ code: 'verdicts-invalid', detail: `${where}.batch 必须是整数批次下标` })
    if (raw.rechecked_urls !== undefined && !isStringArray(raw.rechecked_urls)) problems.push({ code: 'verdicts-invalid', detail: `${where}.rechecked_urls 必须是字符串数组` })
    if (isStringArray(raw.rechecked_urls)) {
      for (const url of raw.rechecked_urls) if (!isHttpUrl(url)) problems.push({ code: 'verdicts-invalid', detail: `${where}.rechecked_urls 含非 http(s) URL：${url}` })
      if (new Set(raw.rechecked_urls).size !== raw.rechecked_urls.length) problems.push({ code: 'verdicts-invalid', detail: `${where}.rechecked_urls 有重复` })
    }
    if (raw.source_tier_ok !== undefined && typeof raw.source_tier_ok !== 'boolean') problems.push({ code: 'verdicts-invalid', detail: `${where}.source_tier_ok 必须是布尔` })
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
  // 同上：非法 round 已在 problems 门出局；此处的收口只为类型面。
  const round = typeof value.round === 'number' ? value.round : 0
  return { value: { round, batches, verdicts }, problems }
}

/**
 * 会话日志文本 → child 会话事实（durable header 为准）：preset / depth / parentSession / 助手正文 / 工具名。
 *
 * 为什么在这里：`session-preset` / `session-depth` / `not-verbatim` / `verifier-wrote` 四条判据读的是
 * 真实的 DSH v4 会话日志，而不是调用方手搓的对象。CLI 壳只负责定位文件和解压（fs + zstd），
 * 解析留在这里，tests 才能用**真实日志夹具**直测（2026-11-10 补：此前解析内联在 CLI 里，
 * keyless 用例只注入对象，日志线形漂移无人咬）。
 *
 * 失败形：坏行跳过、缺字段给 null（不猜）；同一 child 被续跑时保留**每一轮**助手正文，
 * 供跨轮单调向后比对。本函数无 fs / 无子进程。
 * @param text 会话日志全文（`.jsonl` 行式；zstd 解压由调用方做）。
 */
export function parseSessionFacts(text: string): SessionFacts {
  let depth: number | null = null
  let parentSession: string | null = null
  let cwd: string | null = null
  const presetEvents: unknown[] = []
  const assistantTexts: string[] = []
  const toolNames: string[] = []
  const boundSlugs = new Set<string>()
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    let event: unknown
    try { event = JSON.parse(line) } catch { continue }
    if (!isPlainObject(event)) continue
    const data = isPlainObject(event.data) ? event.data : {}
    if (event.type === 'session') {
      presetEvents.push(event)
      depth = typeof event.delegationDepth === 'number' ? event.delegationDepth : null
      parentSession = typeof event.parentSession === 'string' ? event.parentSession : null
      cwd = typeof event.cwd === 'string' ? event.cwd : null
    } else if (event.type === 'agent-preset/selected') {
      // BUG-876 + BUG-891：统一收集并交给 durableAgentPresetOf 折算。
      presetEvents.push(event)
    } else if (event.type === 'assistant/message') {
      const message = isPlainObject(data.message) ? data.message : {}
      const content = message.content
      if (!Array.isArray(content)) continue
      const saidParts: string[] = []
      for (const block of content) {
        if (!isPlainObject(block) || block.type !== 'text') continue
        saidParts.push(textOfStrict(block.text))
      }
      const said = saidParts.join('\n')
      if (said.trim() !== '') assistantTexts.push(said)
    } else if (event.type === 'tool/call') {
      const name = data.name
      if (typeof name === 'string') {
        toolNames.push(name)
        if (PACK_WRITE_TOOLS.has(name)) {
          const slug = slugInArgs(name, data.arguments)
          if (slug !== undefined) boundSlugs.add(slug)
        }
      }
    }
  }
  return { preset: durableAgentPresetOf(presetEvents), depth, parentSession, assistantTexts, toolNames, boundSlugs: [...boundSlugs], cwd }
}

/**
 * 解析 `batch.raw`。raw 是 child 最终正文原文，可能被模型包在 ```json 围栏里（2026-11-11 P4 实测：
 * 四批里两批带围栏）——解析时只剥**一层**围栏，raw 本身不改；`not-verbatim` 仍按原文与 child 正文
 * 逐字比对，围栏不构成放宽。直连 JSON 优先（围栏内解析失败不回退）。
 * @returns ok=false = 不可解析（含围栏内坏 JSON）。
 */
function parseRawVerdicts(raw: unknown): { ok: boolean, value: unknown } {
  const attempt = (text: string): { ok: boolean, value: unknown } => {
    const parsed = parseStrictJson(text)
    return parsed.ok ? { ok: true, value: parsed.value } : { ok: false, value: null }
  }
  const direct = attempt(textOfStrict(raw))
  if (direct.ok) return direct
  const fenced = /^\s*```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n?```\s*$/iu.exec(textOfStrict(raw))
  if (fenced === null) return direct
  return attempt(fenced[1] ?? '')
}

/** 受核裁决投影（raw 与 verdicts 同形，便于逐字比较）。 */
const projectVerdict = (v: unknown): Record<string, unknown> => {
  const row = isPlainObject(v) ? v : {}
  return {
    claim_id: row.claim_id, verdict: row.verdict, quote: row.quote, reason: row.reason,
    rechecked_urls: row.rechecked_urls ?? [], source_tier_ok: row.source_tier_ok,
  }
}
const projectRawVerdict = projectVerdict
const projectFileVerdict = projectVerdict

/** `auditClaimVerdicts` 的输入面（CLI 壳注入文件文本与会话事实；本层不触盘）。 */
export interface ClaimVerdictAuditInput {
  /** 新契约 run（epoch 内、非 quick_factual）= true；false 时缺工件不判红。 */
  required?: boolean
  /** `review/claims.json` 全文。 */
  claimsText?: string | null
  /** 各轮 `review/verdicts-r<N>.json` 全文（乱序可）。 */
  rounds?: ReadonlyArray<{ round: number, text: string }>
  /** 盘上最高 `final/v<N>`；与 claims.finalRef 比对。 */
  finalVersion?: number | null
  /** `final/v<claims.finalRef>.md` 全文。 */
  finalText?: string | null
  /** `review.md` 全文。 */
  reviewText?: string | null
  /** child 会话事实（CLI 注入）。 */
  sessions?: Record<string, SessionFacts>
  /** BUG-876：本 bundle 的 slug；给出时要求 child.parentSession 是它的 Lead 且写过本 bundle。 */
  bundleSlug?: string | null
  /** BUG-876：parentSession → 会话事实（CLI 注入；用来拒绝跨 run Critic 重放）。 */
  parentSessions?: Record<string, SessionFacts>
  bundleFiles?: readonly string[] | null
  topicsText?: string | null
  readinessPass?: boolean | null
}

/**
 * 审计一个 bundle 的 claim 级裁决。
 */
export function auditClaimVerdicts({
  required = false,
  claimsText = null,
  rounds = [],
  finalVersion = null,
  finalText = null,
  reviewText = null,
  sessions = {},
  bundleSlug = null,
  parentSessions = {},
  bundleFiles = null,
  topicsText = null,
  readinessPass = null,
}: ClaimVerdictAuditInput = {}): { problems: AuditProblem[], warnings: AuditProblem[], stats: ClaimVerdictStats } {
  const problems: AuditProblem[] = []
  const warnings: AuditProblem[] = []
  const stats: ClaimVerdictStats = {
    applicable: false, claims: 0, critical: 0, rounds: 0, verdicts: 0,
    covered: 0, unverified: 0, unsupported: 0, claimsSha256: null, verdictsSha256: [],
  }
  const add = (code: string, detail: string): number => problems.push({ code, detail })
  const warn = (code: string, detail: string): number => warnings.push({ code, detail })

  const claimsPresent = typeof claimsText === 'string' && claimsText.trim() !== ''
  // `Array.isArray` 是给非 TS 调用方的运行时护栏；固定元素形状的别名阻止 `any[]` 收窄泄漏到下游。
  const roundList: ReadonlyArray<{ round: number, text: string }> = Array.isArray(rounds) ? rounds : []
  const verdictsPresent = roundList.length > 0
  if (!required && !claimsPresent && !verdictsPresent) {
    warnings.push({ code: 'legacy-not-applicable', detail: '无 claims/verdicts 且不属新契约 run——claim 覆盖不判（旧 bundle / quick_factual）' })
    return { problems, warnings, stats }
  }
  stats.applicable = true
  if (!claimsPresent) {
    add('no-claims', required
      ? '新契约 run 缺 review/claims.json（claim 表是覆盖判据的唯一事实源）'
      : '有 verdicts 却没有 claims——裁决无处对照')
    return { problems, warnings, stats }
  }
  stats.claimsSha256 = sha256Text(claimsText)
  const claimsParsed = parseClaims(claimsText)
  problems.push(...claimsParsed.problems)
  if (claimsParsed.value === null) return { problems, warnings, stats }
  const { finalRef, claims } = claimsParsed.value
  const byId = new Map<string, ClaimRow>(claims.map((c): [string, ClaimRow] => [c.id, c]))
  stats.claims = claims.length

  // claim 的证据指针与 topic 归属必须与盘上/主题表对账（BUG-159）。
  // BUG-910：topic 集合只认真实 markdown 节——与 findings 同源解析器（围栏里的 `## T9` 不算）。
  const topicIds = new Set<string>(parseTopicsReport(topicsText ?? '').topics.keys())
  for (const claim of claims) {
    for (const evidence of claim.evidence) {
      if (
        typeof evidence !== 'string'
        || evidence.trim() === ''
        || evidence.includes('\\')
        || /^[A-Za-z]:/.test(evidence)
        || evidence.startsWith('/')
        || evidence.split('/').includes('..')
        || !evidence.toLowerCase().endsWith('.md')
      ) {
        problems.push({ code: 'claim-evidence', detail: `${claim.id} 的 evidence 不是安全的 bundle 内 .md 相对路径：${evidence}` })
      } else if (Array.isArray(bundleFiles) && !bundleFiles.includes(evidence)) {
        problems.push({ code: 'claim-evidence', detail: `${claim.id} 的 evidence 指向不存在的文件：${evidence}` })
      }
    }
    if (topicIds.size > 0) {
      for (const topic of claim.topics) {
        if (!topicIds.has(topic)) problems.push({ code: 'claim-topic', detail: `${claim.id} 的 topic ${topic} 不在 topics.md 中` })
      }
    }
  }
  stats.critical = claims.filter(c => c.critical).length
  if (stats.critical === 0) {
    if (claimsParsed.value.criticalExemption !== null) warn('no-critical', `claim 表零 critical，显式豁免：${claimsParsed.value.criticalExemption}`)
    else add('no-critical', 'claim 表没有一条 critical 且无 critical_exemption——「全都不关键」通常是表做漏了（覆盖判据只看 critical）')
  }

  if (Number.isSafeInteger(finalVersion) && finalVersion !== finalRef) {
    add('claims-stale', `claims.finalRef = v${finalRef}，盘上最高 final = v${finalVersion}——claim 表对的是旧稿`)
  }
  if (typeof finalText === 'string' && finalText.trim() !== '') {
    const haystack = stripCitations(finalText)
    for (const claim of claims) {
      const cleanClaim = stripCitations(claim.text)
      if (cleanClaim === '') {
        add('claim-not-in-final', `${claim.id} 的 text 去掉 [来源:] 后为空——空壳 claim 没有可核对的结论（BUG-808）`)
        continue
      }
      if (!haystack.includes(cleanClaim)) {
        add('claim-not-in-final', `${claim.id} 的 text 不是 final/v${finalRef}.md 里的原句（去 [来源:] 与空白后仍不匹配）——claim 必须是抄来的，不是编的`)
      }
    }
  } else if (typeof finalText === 'string') {
    for (const claim of claims) {
      add('claim-not-in-final', `${claim.id}：final/v${finalRef}.md 为空文件——claim 找不到原文载体`)
    }
  } else if (required) {
    add('final-missing', `final/v${finalRef}.md 不可读——交付态必须核对 claim 原文，不得只给警告（BUG-808）`)
  } else {
    warn('final-missing', `final/v${finalRef}.md 不可读——claim 原文核对未做`)
  }

  if (!verdictsPresent) {
    add('no-verdicts', '缺 review/verdicts-r<N>.json（有 claim 表就必须有裁决）')
    return { problems, warnings, stats }
  }

  const parsedRounds: Array<{ round: number, batches: VerdictBatch[], verdicts: VerdictRow[] }> = []
  for (const item of roundList) {
    const parsed = parseVerdicts(item.text)
    problems.push(...parsed.problems)
    if (parsed.value === null) continue
    if (parsed.value.round !== item.round) {
      add('round-mismatch', `文件名轮次 ${item.round} ≠ 头字段 round ${parsed.value.round}`)
    }
    stats.verdictsSha256.push({ round: item.round, sha256: sha256Text(item.text) })
    parsedRounds.push(parsed.value)
  }
  if (parsedRounds.length === 0) return { problems, warnings, stats }
  parsedRounds.sort((a, b) => a.round - b.round)
  const seen = new Set<number>()
  for (const round of parsedRounds) {
    if (seen.has(round.round)) add('duplicate-round', `第 ${round.round} 轮出现两次——裁决 append-only，不许覆盖`)
    seen.add(round.round)
  }
  if (!seen.has(1)) add('no-round-1', '缺第 1 轮裁决（verdicts-r1.json）')
  for (const round of parsedRounds) {
    if (round.round > MAX_ROUNDS) add('rounds-exceeded', `出现第 ${round.round} 轮 > 上限 ${MAX_ROUNDS}——超限要升级，不许自己加轮磨平分歧`)
  }
  stats.rounds = parsedRounds.length
  const latest = parsedRounds.at(-1)
  if (latest === undefined) return { problems, warnings, stats }

  // 逐轮：形状纪律 + batch 对照 + 原文重解析。
  const cursor = new Map<string, number>()
  for (const round of parsedRounds) {
    const where = `verdicts-r${round.round}.json`
    const seenClaims = new Map<string, unknown>()
    for (const verdict of round.verdicts) {
      const claim = byId.get(verdict.claim_id)
      if (claim === undefined) {
        add('verdict-orphan', `${where}：裁决指向不存在的 claim ${verdict.claim_id}`)
      }
      if (seenClaims.has(verdict.claim_id)) {
        if (seenClaims.get(verdict.claim_id) === verdict.verdict) warn('verdict-duplicate', `${where}：${verdict.claim_id} 有重复的同值裁决`)
        else add('verdict-conflict', `${where}：${verdict.claim_id} 有多条互相冲突的裁决（${textOfStrict(seenClaims.get(verdict.claim_id))} vs ${textOfStrict(verdict.verdict)}）`)
      } else seenClaims.set(verdict.claim_id, verdict.verdict)
      if (typeof verdict.verdict !== 'string' || !VERDICT_VALUES.includes(verdict.verdict)) {
        add('verdict-invalid', `${where}：${verdict.claim_id} 的 verdict ${JSON.stringify(verdict.verdict)} 不是 ${VERDICT_VALUES.join('/')}`)
      }
      if ((verdict.verdict === 'supported' || verdict.verdict === 'partially_supported') && !nonEmptyString(verdict.quote)) {
        add('verdict-invalid', `${where}：${verdict.claim_id} 判 ${verdict.verdict} 但没有 quote（原文支持句）`)
      }
      if (verdict.verdict === 'unsupported' && !nonEmptyString(verdict.reason)) {
        add('verdict-invalid', `${where}：${verdict.claim_id} 判 unsupported 但没有 reason`)
      }
      if (claim !== undefined && claim.urls.length > 0 && (verdict.verdict === 'supported' || verdict.verdict === 'partially_supported')
        && verdict.rechecked_urls.length === 0) {
        add('verdict-invalid', `${where}：${verdict.claim_id} 带 URL 却没有任何 rechecked_urls——重抓记录是仲裁的锚`)
      }
      if (!Number.isSafeInteger(verdict.batch) || verdict.batch < 0 || verdict.batch >= round.batches.length) {
        add('batch-orphan', `${where}：${verdict.claim_id} 的 batch=${JSON.stringify(verdict.batch)} 越界（批次 ${round.batches.length} 个）`)
      }
    }
    for (const [bi, batch] of round.batches.entries()) {
      const rawParsed = parseRawVerdicts(batch.raw)
      if (!rawParsed.ok) {
        add('raw-reparse', `${where}：batches[${bi}].raw 不是可解析 JSON——原文必须是 child 逐字正文（代码围栏可剥一层）`)
      }
      if (rawParsed.ok) {
        if (!Array.isArray(rawParsed.value)) {
          add('raw-reparse', `${where}：batches[${bi}].raw 必须是裁决数组`)
        } else {
          const fileItems = round.verdicts.filter(v => v.batch === bi)
          const rawIds = new Set()
          for (const item of rawParsed.value) {
            if (!isPlainObject(item)) { add('raw-reparse', `${where}：batches[${bi}].raw 含非对象条目`); continue }
            if (typeof item.claim_id === 'string' && rawIds.has(item.claim_id)) {
              add('raw-reparse', `${where}：batches[${bi}].raw 含重复 claim_id ${item.claim_id}`)
              continue
            }
            rawIds.add(item.claim_id)
            for (const extraKey of ['caveat', 'retracted', 'retraction']) {
              if (extraKey in item && item[extraKey] !== undefined && item[extraKey] !== false && item[extraKey] !== '') {
                add('raw-reparse', `${where}：${String(item.claim_id)} 的 raw 含未投影撤回/保留字段 ${extraKey}`)
              }
            }
            const fileItem = fileItems.find(v => v.claim_id === item.claim_id)
            if (fileItem === undefined) {
              add('raw-reparse', `${where}：raw 里的 ${String(item.claim_id)} 在 verdicts 里没有对应行（原文与解析投影不一致）`)
              continue
            }
            if (JSON.stringify(projectRawVerdict(item)) !== JSON.stringify(projectFileVerdict(fileItem))) {
              add('raw-reparse', `${where}：${String(item.claim_id)} 的解析投影与 raw 原文不一致——手改解析面即红`)
            }
          }
          for (const v of fileItems) {
            if (!rawIds.has(v.claim_id)) add('raw-reparse', `${where}：verdicts 里的 ${v.claim_id} 在 raw 原文里找不到`)
          }
        }
      }
      // 会话面：身份 / 只读 / 原文一致（跨轮单调向后）。
      const facts = sessions[batch.session]
      if (!facts) {
        if (required) add('session-missing', `${where}：找不到会话 ${batch.session} 的日志——交付期裁决出处不可核（补语料或走存档豁免）`)
        else warn('session-missing', `${where}：找不到会话 ${batch.session} 的日志——只核到文件自洽，原文与身份未核`)
        continue
      }
      if (batch.preset !== 'critic') {
        add('session-preset', `${where}：验证批 preset=${batch.preset}——独立验证者必须是 critic（非 critic 自审不算；BUG-808）`)
      } else if (facts.preset !== batch.preset) {
        add('session-preset', `${where}：会话实际 preset=${String(facts.preset)} ≠ 声称 ${batch.preset}（验的人不是做的人）`)
      }
      if (!(typeof facts.depth === 'number' && facts.depth >= 1) || !nonEmptyString(facts.parentSession)) {
        add('session-depth', `${where}：会话 depth=${String(facts.depth)} / parentSession=${String(facts.parentSession)}——不是一次独立 child activation`)
      }
      if (typeof bundleSlug === 'string' && bundleSlug !== '') {
        // BUG-876：parentSession 非空不够——要证明它是**本 bundle** 的 Lead（写绑 slug），否则
        // 旧 run 的 critic 会话可被重放作本 run 的裁决。lead 必须顶层（preset=lead, depth=0）。
        const parentId = facts.parentSession
        const parent = typeof parentId === 'string' ? parentSessions[parentId] : undefined
        if (parent === undefined) {
          add('session-owner', `${where}：parentSession ${String(parentId)} 的会话事实不在场——无法确认它是本 bundle 的 Lead`)
        } else if (parent.preset !== 'lead' || parent.depth !== 0 || !Array.isArray(parent.boundSlugs) || !parent.boundSlugs.includes(bundleSlug)) {
          add('session-owner', `${where}：parentSession ${String(parentId)} 不是本 bundle（${bundleSlug}）的 Lead（preset=${String(parent.preset)} depth=${String(parent.depth)} boundSlugs=${JSON.stringify(parent.boundSlugs ?? [])}）——跨 run Critic 会话不得重放`)
        }
      }
      for (const tool of facts.toolNames) {
        if (VERIFIER_WRITE_TOOLS.has(tool)) add('verifier-wrote', `${where}：验证者会话调过 ${tool}（只读纪律是任务形状，调用即红）`)
      }
      const texts = Array.isArray(facts.assistantTexts) ? facts.assistantTexts : []
      let matched = -1
      for (let i = (cursor.get(batch.session) ?? -1) + 1; i < texts.length; i += 1) {
        if (verbatimMatches(batch.raw, texts[i])) { matched = i; break }
      }
      if (matched < 0) {
        add('not-verbatim', `${where}：batches[${bi}].raw 与该会话第 ${String((cursor.get(batch.session) ?? -1) + 2)} 条起的助手正文都不逐字相等——裁决必须原文落盘，且按轮次先后对应`)
      } else {
        cursor.set(batch.session, matched)
      }
    }
  }

  // 覆盖：只看**最新一轮**（旧轮是历史，不拿来充数）；若多轮文件间 claim 完全不相交，附批/轮歧义诊断。
  const latestVerdicts = latest.verdicts
  const verdictOf = new Map<string, VerdictRow>()
  for (const verdict of latestVerdicts) if (!verdictOf.has(verdict.claim_id)) verdictOf.set(verdict.claim_id, verdict)
  const earlierClaimIds = new Set<string>()
  for (const round of parsedRounds.slice(0, -1)) {
    for (const verdict of round.verdicts) earlierClaimIds.add(verdict.claim_id)
  }
  const looksLikeBatchSplit = parsedRounds.length >= 2
    && earlierClaimIds.size > 0
    && [...verdictOf.keys()].every(id => !earlierClaimIds.has(id))
  let covered = 0
  let unverified = 0
  let unsupported = 0
  for (const claim of claims) {
    if (!claim.critical) continue
    const verdict = verdictOf.get(claim.id)
    if (verdict === undefined) {
      const hint = looksLikeBatchSplit && earlierClaimIds.has(claim.id)
        ? '（疑似把同轮多批拆写成 verdicts-r<N>.json；<N> 是审查轮次而非批号，同轮多批应合写进同一文件的 batches[]）'
        : ''
      add('coverage-gap', `${claim.id}（critical）在最新一轮 r${latest.round} 没有裁决${hint}`)
      continue
    }
    if (verdict.verdict === 'unverifiable') {
      unverified += 1
      warn('unverified-critical', `${claim.id}（critical）判 unverifiable——可以交付但 readiness 只能 FAIL，且 HITL2 必须显形缺口`)
      continue
    }
    if (typeof verdict.verdict !== 'string' || !CONCLUSIVE_VERDICTS.has(verdict.verdict)) {
      add('coverage-gap', `${claim.id}（critical）的裁决值非法/不是四值之一，不算覆盖`)
      continue
    }
    covered += 1
    if (verdict.verdict === 'unsupported') unsupported += 1
  }
  stats.covered = covered
  stats.unverified = unverified
  stats.unsupported = unsupported
  stats.verdicts = latestVerdicts.length

  // 终局 PASS 判据正本 = node-gate readinessOf（末条行首判定行生效，历史引用不夺权）。
  const passClaimed = readinessPass !== null ? readinessPass : typeof reviewText === 'string' && readinessOf(reviewText).pass
  if (typeof reviewText !== 'string' || reviewText.trim() === '') {
    if (required) add('review-missing', 'review.md 缺席/空——交付需要 readiness 裁决，不能以「无法核」通过')
    else warn('review-missing', 'review.md 不可读——readiness 与轮次引用未核')
  } else {
    if (!new RegExp(`verdicts-r${latest.round}\\b`, 'u').test(reviewText)) add('review-round-ref', `review.md 没有引用最新一轮 verdicts-r${latest.round}——终局块要指向当前裁决`)
    // BUG-501：仅「终局判定行读不出」才 warn；声明件 invalid 时由门② 报红，不误导修判定行写法。
    if (!passClaimed && !readinessOf(reviewText).pass && /readiness[^\n]{0,16}[:：]\s*\*{0,2}PASS/u.test(reviewText)) {
      warn('readiness-unparsed', 'review.md 出现 readiness…PASS，但不是门禁认的终局判定行（末条行首判定行）——pass 相关检查未做（形状口径 = node-gate readinessOf）')
    }
  }
  if (passClaimed && unverified > 0) add('pass-with-unverified', `review.md 写 PASS，但 ${unverified} 条 critical 判 unverifiable——不能把「带缺口的 PASS」写成 PASS（readiness 只能 FAIL）`)
  if (passClaimed && unsupported > 0) add('pass-with-unsupported', `review.md 写 PASS，但 ${unsupported} 条 critical 判 unsupported——报告仍带着验证者判否的结论`)
  return { problems, warnings, stats }
}

/**
 * 轻量 critic（`critic === 'light'` 且 `claim_verification === 'on'`）的最低 claims/verdicts 结构校验。
 */
export function lightClaimsProblems({ claimsText, roundTexts = [] }: {
  claimsText: string | null
  roundTexts?: ReadonlyArray<{ round: number, text: string }>
}): string[] {
  if (typeof claimsText !== 'string') return ['protocol.gates.critic=light 要求 review/claims.json 在场（轻量审查仍要有 claim 清单），但文件缺席']
  const problems = parseClaims(claimsText).problems.map(p => `review/claims.json: ${p.detail}`)
  for (const entry of roundTexts) for (const p of parseVerdicts(entry.text).problems) problems.push(`review/verdicts-r${entry.round}.json: ${p.detail}`)
  return problems
}
