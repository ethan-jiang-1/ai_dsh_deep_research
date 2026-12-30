/**
 * readiness-declaration.ts — `review/readiness.json` v2/v3 严格解析、终稿/审查哈希绑定与共享五态判定（零 Node I/O）。
 *
 * 使用 `parseStrictJson`（BOM 剥离 + 重复键 fail-closed），消除本文件内的裸 `JSON.parse`。
 * v3 支持可选 `reviewSha256` 绑定 `review.md` 原始字节：匹配时跳过冻结散文解析；失配立即降级 `mismatch`（防 BUG-1254 裂脑）。
 */
import { parseStrictJson } from '../../shared/json-strict.ts'
import { isRecord } from '../../shared/text-fold.ts'
import { verdictAnalysisOf, type Readiness } from './legacy-prose-verdict.ts'

/** 结构化声明（`review/readiness.json` v2 历史兼容 / v3 现行内容绑定）的计数结构。 */
export interface ReadinessCounts {
  readonly critical: number
  readonly major: number
  readonly minor: number
  readonly unverified: number
  readonly rechecked_urls: number
}

export interface ReadinessDeclaration {
  readonly version: 2 | 3
  readonly readiness: Readiness
  readonly conditional: boolean
  readonly round?: number
  readonly at?: string
  readonly counts: ReadinessCounts
  /** v3 绑定过审终稿 `final.md` 的原始字节 SHA-256（64 位小写 hex；PASS 必填）。 */
  readonly finalSha256?: string
  /** v3 可选绑定签发时 `review.md` 的原始字节 SHA-256（64 位小写 hex；防 BUG-1254 裂脑）。 */
  readonly reviewSha256?: string
  /** v3 绑定过审版本引用（与 `review/claims.json` 的 `finalRef` 对齐，缺省可省略或为 null）。 */
  readonly finalRef?: number | null
}

/** `verifyReadinessFinalBinding` 的结构化核验结论。 */
export type ReadinessFinalBindingResult =
  | { readonly ok: true; readonly status: 'bound' | 'not_applicable' }
  | {
    readonly ok: false
    readonly reason: 'legacy_unbound' | 'final_unreadable' | 'hash_mismatch' | 'version_mismatch'
    readonly detail: string
  }

const DECLARATION_KEYS_V2 = ['version', 'readiness', 'conditional', 'round', 'at', 'counts']
const DECLARATION_KEYS_V3 = ['version', 'readiness', 'conditional', 'round', 'at', 'counts', 'finalSha256', 'reviewSha256', 'finalRef']
const COUNT_KEYS = ['critical', 'major', 'minor', 'unverified', 'rechecked_urls']
const SHA256_HEX_RE = /^[0-9a-f]{64}$/

const MAX_REVIEW_ROUND = 999_999
const READINESS_AT_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):(\d{2}))?)?$/

function isReadinessTimestamp(value: string): boolean {
  const match = READINESS_AT_RE.exec(value)
  if (match === null) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31
  if (day > daysInMonth) return false
  if (match[4] !== undefined && (Number(match[4]) > 23 || Number(match[5]) > 59)) return false
  if (match[6] !== undefined && Number(match[6]) > 59) return false
  if (match[7] !== undefined && (Number(match[7]) > 23 || Number(match[8]) > 59)) return false
  return true
}

function isSafeBoundedInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

/**
 * 解析 `review/readiness.json`（D51 v2 历史兼容 + M1.1 v3 内容哈希绑定 + 可选 `reviewSha256`）。
 */
export function parseReadinessDeclaration(
  text: string,
): { readonly ok: true; readonly value: ReadinessDeclaration } | { readonly ok: false; readonly detail: string } {
  const strict = parseStrictJson(text)
  if (!strict.ok) {
    if (strict.reason === 'duplicate_key') {
      const dup = strict.detail.replace(/^duplicate JSON key:\s*/, '')
      return { ok: false, detail: `review/readiness.json 重复键 ${dup}（拒绝取末值）` }
    }
    return { ok: false, detail: 'review/readiness.json 不是合法 JSON' }
  }
  const raw = strict.value
  if (!isRecord(raw)) return { ok: false, detail: 'review/readiness.json 顶层必须是对象' }
  const record = raw
  const problems: string[] = []
  const version: 2 | 3 | null = record.version === 2 ? 2 : record.version === 3 ? 3 : null
  if (version === null) problems.push('version 必须为 2 或 3')
  const allowedKeys = version === 3 ? DECLARATION_KEYS_V3 : DECLARATION_KEYS_V2
  for (const key of Object.keys(record)) {
    if (!allowedKeys.includes(key)) problems.push(`未知键 ${key}`)
  }
  const readiness: Readiness | null = record.readiness === 'PASS' ? 'PASS' : record.readiness === 'FAIL' ? 'FAIL' : null
  if (readiness === null) problems.push('readiness 必须为 PASS/FAIL')
  if ('conditional' in record && typeof record.conditional !== 'boolean') problems.push('conditional 必须是布尔')
  if (version === 3 && !('round' in record)) {
    problems.push('v3 宣言必填 round')
  } else if ('round' in record && !isSafeBoundedInt(record.round, 1, MAX_REVIEW_ROUND)) {
    problems.push(`round 必须是 1–${MAX_REVIEW_ROUND} 的安全整数`)
  }
  if (version === 3 && !('at' in record)) {
    problems.push('v3 宣言必填 at（写入时刻）')
  } else if ('at' in record && (typeof record.at !== 'string' || !isReadinessTimestamp(record.at.trim()))) {
    problems.push('at 必须是真实 ISO 8601 时刻（写入时刻）')
  }
  let finalSha256: string | undefined
  let reviewSha256: string | undefined
  let finalRef: number | null | undefined
  if (version === 3) {
    if ('finalSha256' in record) {
      if (typeof record.finalSha256 !== 'string' || !SHA256_HEX_RE.test(record.finalSha256)) {
        problems.push('finalSha256 必须是 64 位小写十六进制 SHA-256 摘要')
      } else {
        finalSha256 = record.finalSha256
      }
    } else if (readiness === 'PASS') {
      problems.push('v3 readiness=PASS 必填 finalSha256（由 review_submit_readiness 计算）')
    }
    if ('reviewSha256' in record) {
      if (typeof record.reviewSha256 !== 'string' || !SHA256_HEX_RE.test(record.reviewSha256)) {
        problems.push('reviewSha256 必须是 64 位小写十六进制 SHA-256 摘要')
      } else {
        reviewSha256 = record.reviewSha256
      }
    }
    if ('finalRef' in record) {
      if (record.finalRef === null) {
        finalRef = null
      } else if (!isSafeBoundedInt(record.finalRef, 1, MAX_REVIEW_ROUND)) {
        problems.push(`finalRef 必须是 1–${MAX_REVIEW_ROUND} 的安全整数或 null`)
      } else {
        finalRef = record.finalRef
      }
    }
  }
  let counts: ReadinessCounts | null = null
  if (!('counts' in record)) {
    problems.push('counts 必填（critical/major/minor/unverified/rechecked_urls）')
  } else if (!isRecord(record.counts)) {
    problems.push('counts 必须是对象')
  } else {
    const rawCounts = record.counts
    for (const key of Object.keys(rawCounts)) if (!COUNT_KEYS.includes(key)) problems.push(`counts 未知键 ${key}`)
    const normalized: Record<string, number> = {}
    for (const key of COUNT_KEYS) {
      if (!(key in rawCounts)) { problems.push(`counts 缺 ${key}`); continue }
      const value = rawCounts[key]
      if (!isSafeBoundedInt(value, 0, MAX_REVIEW_ROUND)) {
        problems.push(`counts.${key} 必须是 0–${MAX_REVIEW_ROUND} 的安全整数`)
        continue
      }
      normalized[key] = value
    }
    if (problems.length === 0) {
      counts = {
        critical: normalized.critical ?? 0,
        major: normalized.major ?? 0,
        minor: normalized.minor ?? 0,
        unverified: normalized.unverified ?? 0,
        rechecked_urls: normalized.rechecked_urls ?? 0,
      }
      if (readiness === 'PASS' && (counts.critical !== 0 || counts.unverified !== 0)) {
        problems.push(`readiness=PASS 要求 counts.critical=0 且 counts.unverified=0（当前 critical=${counts.critical}, unverified=${counts.unverified}）`)
      }
    }
  }
  if (problems.length > 0 || counts === null || version === null || readiness === null) {
    return { ok: false, detail: `review/readiness.json 不合法：${problems.join('；')}` }
  }
  const round = typeof record.round === 'number' ? record.round : undefined
  const at = typeof record.at === 'string' ? record.at.trim() : undefined
  return {
    ok: true,
    value: {
      version,
      readiness,
      conditional: record.conditional === true,
      ...(round === undefined ? {} : { round }),
      ...(at === undefined || at === '' ? {} : { at }),
      counts,
      ...(finalSha256 === undefined ? {} : { finalSha256 }),
      ...(reviewSha256 === undefined ? {} : { reviewSha256 }),
      ...(finalRef === undefined ? {} : { finalRef }),
    },
  }
}

/**
 * 核验 `review/readiness.json` 的 PASS 声明与盘上终稿原始字节 SHA-256（及可选版本号）是否绑定一致。
 */
export function verifyReadinessFinalBinding(input: {
  readonly declaration: ReadinessDeclaration
  readonly actualFinalSha256: string | null | undefined
  readonly targetLabel?: string
  readonly targetVersion?: number | null
}): ReadinessFinalBindingResult {
  const target = input.targetLabel ?? 'final.md'
  if (input.declaration.readiness !== 'PASS') {
    return { ok: true, status: 'not_applicable' }
  }
  if (input.declaration.version < 3 || typeof input.declaration.finalSha256 !== 'string') {
    return {
      ok: false,
      reason: 'legacy_unbound',
      detail: `review/readiness.json 为未绑定内容哈希的 v${input.declaration.version} 声明——新 run 须由 Critic 调用 review_submit_readiness 签发 v3 声明以绑定 ${target} SHA-256`,
    }
  }
  if (typeof input.actualFinalSha256 !== 'string' || !SHA256_HEX_RE.test(input.actualFinalSha256)) {
    return {
      ok: false,
      reason: 'final_unreadable',
      detail: `无法计算 ${target} 的 SHA-256 摘要以核验 review/readiness.json 内容绑定`,
    }
  }
  if (input.declaration.finalSha256 !== input.actualFinalSha256) {
    return {
      ok: false,
      reason: 'hash_mismatch',
      detail: `${target} 内容哈希（${input.actualFinalSha256.slice(0, 12)}…）与 review/readiness.json 过审签名（${input.declaration.finalSha256.slice(0, 12)}…）不一致——终稿在 Critic PASS 后被改动或副本失配，须 Critic 重审并重新调用 review_submit_readiness`,
    }
  }
  if (
    typeof input.targetVersion === 'number'
    && typeof input.declaration.finalRef === 'number'
    && input.declaration.finalRef !== input.targetVersion
  ) {
    return {
      ok: false,
      reason: 'version_mismatch',
      detail: `review/readiness.json 绑定版本 finalRef=v${input.declaration.finalRef} 与目标交付版本 v${input.targetVersion} 不一致——rerun 新版本须 Critic 重审并重新调用 review_submit_readiness`,
    }
  }
  return { ok: true, status: 'bound' }
}

/**
 * 核验 bundle 内 `review/readiness.json` v3 声明与冻结稿 `final/v<finalRef>.md` 及工作稿 `final.md` 的绑定。
 */
export function verifyReadinessBundleBinding(input: {
  readonly declaration: ReadinessDeclaration
  readonly readSha256: (
    relPath: string,
    skipIfMissing: boolean,
  ) => { readonly targetLabel: string; readonly actualSha256: string | null } | null
  readonly isLegacyUnbound?: boolean
}): ReadinessFinalBindingResult {
  if (input.declaration.readiness !== 'PASS') {
    return { ok: true, status: 'not_applicable' }
  }
  if (input.declaration.version < 3) {
    if (input.isLegacyUnbound === true) return { ok: true, status: 'not_applicable' }
    return verifyReadinessFinalBinding({
      declaration: input.declaration,
      actualFinalSha256: null,
      targetLabel: 'final.md',
    })
  }
  const frozenRef = typeof input.declaration.finalRef === 'number'
    ? `final/v${input.declaration.finalRef}.md`
    : null
  const checks: Array<{ readonly targetLabel: string; readonly actualSha256: string | null }> = []
  if (frozenRef !== null) {
    const frozenCheck = input.readSha256(frozenRef, true)
    if (frozenCheck !== null) checks.push(frozenCheck)
  }
  const draftCheck = input.readSha256('final.md', checks.length > 0)
  if (draftCheck !== null) checks.push(draftCheck)
  for (const check of checks) {
    const binding = verifyReadinessFinalBinding({
      declaration: input.declaration,
      actualFinalSha256: check.actualSha256,
      targetLabel: check.targetLabel,
      targetVersion: input.declaration.finalRef ?? null,
    })
    if (!binding.ok) return binding
  }
  return { ok: true, status: 'bound' }
}

/** 浏览器/Node 共用 SHA-256（原始字节）。 */
export async function sha256HexOfBytes(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/** 测试/纯文本辅助：UTF-8 文本的字节摘要。 */
export async function sha256HexOfText(text: string): Promise<string> {
  return sha256HexOfBytes(new TextEncoder().encode(text))
}

/** 终局 readiness 的判据来源。 */
export interface ReadinessReading {
  readonly pass: boolean | null
  readonly conditional: boolean
  readonly source: 'declaration' | 'prose' | 'missing' | 'invalid' | 'mismatch' | 'ambiguous' | 'absent'
  readonly detail?: string
}

/**
 * 由（review.md 文本 + 声明文本 + 是否有 review/ 目录 + 可选 review.md 字节哈希）判终局 readiness。
 * - 当 v3 声明携带 `reviewSha256` 且调用方传入 `actualReviewSha256` 时：
 *   - 哈希一致 → 直接信任声明，跳过冻结散文解析；
 *   - 哈希失配（含 `null` 缺失/不可读） → 立即判 `mismatch`（根除 BUG-1254 裂脑）。
 * - 否则（历史 v2/v3 未签发 `reviewSha256` 或调用方未传摘要） → 回退冻结散文解析对账。
 */
export function readinessOfSources(input: {
  readonly reviewText: string | null | undefined
  readonly declarationText: string | null | undefined
  readonly declarationState?: 'ok' | 'absent' | 'unreadable' | 'empty' | 'invalid' | undefined
  readonly declarationDetail?: string | null | undefined
  readonly hasReviewDir: boolean
  readonly actualReviewSha256?: string | null | undefined
}): ReadinessReading {
  if (typeof input.declarationText !== 'string') {
    if (input.declarationState === 'invalid') {
      return {
        pass: false,
        conditional: false,
        source: 'invalid',
        detail: input.declarationDetail !== null && input.declarationDetail !== undefined && input.declarationDetail.trim() !== ''
          ? input.declarationDetail
          : 'review/readiness.json 校验未通过',
      }
    }
    if (input.declarationState === 'empty') {
      return {
        pass: false,
        conditional: false,
        source: 'invalid',
        detail: 'review/readiness.json 为空',
      }
    }
    if (input.declarationState === 'unreadable') {
      return {
        pass: false,
        conditional: false,
        source: 'invalid',
        detail: 'review/readiness.json 读取失败',
      }
    }
  }
  if (typeof input.declarationText === 'string') {
    const parsed = parseReadinessDeclaration(input.declarationText)
    if (!parsed.ok) return { pass: false, conditional: false, source: 'invalid', detail: parsed.detail }
    if (
      parsed.value.version === 3
      && typeof parsed.value.reviewSha256 === 'string'
      && input.actualReviewSha256 !== undefined
    ) {
      if (input.actualReviewSha256 !== parsed.value.reviewSha256) {
        return {
          pass: false,
          conditional: false,
          source: 'mismatch',
          detail: 'review.md 内容哈希与 review/readiness.json reviewSha256 不一致——review.md 在签发后被修改或缺失，请重新审查后确认',
        }
      }
      return { pass: parsed.value.readiness === 'PASS', conditional: parsed.value.conditional, source: 'declaration' }
    }
    const analysis = verdictAnalysisOf(input.reviewText)
    if (analysis.ambiguous) return AMBIGUOUS_REVIEW_READING
    if (analysis.value !== null && analysis.value !== parsed.value.readiness) {
      return {
        pass: false,
        conditional: false,
        source: 'mismatch',
        detail: `声明 ${parsed.value.readiness} 与 review.md 判定行 ${analysis.value} 不一致——两份审查记录结论冲突，请复核后重试`,
      }
    }
    return { pass: parsed.value.readiness === 'PASS', conditional: parsed.value.conditional, source: 'declaration' }
  }

  const analysis = verdictAnalysisOf(input.reviewText)
  if (analysis.ambiguous) return AMBIGUOUS_REVIEW_READING
  const terminal = analysis.value === null ? null : { value: analysis.value, line: analysis.line ?? '' }
  if (!input.hasReviewDir) {
    if (terminal === null && (input.reviewText === undefined || input.reviewText === null || input.reviewText.trim() === '')) {
      return { pass: null, conditional: false, source: 'absent', detail: '无 review 面（未审查）——不是审查未过' }
    }
    return { pass: terminal?.value === 'PASS', conditional: terminal !== null && /附条件|条件\s*[=＝：:]/.test(terminal.line), source: 'prose' }
  }
  return {
    pass: false,
    conditional: false,
    source: 'missing',
    detail: 'review/ 在场但 review/readiness.json 缺席——结构化审查尚未声明终局',
  }
}

/** 观察面共享审查判定：pass/fail/conflict/unconfirmed/absent。 */
export type ReviewVerdict = 'pass' | 'fail' | 'conflict' | 'unconfirmed' | 'absent'

/** 读取态的最小形状。 */
export interface ReviewVerdictStates {
  readonly review?: 'ok' | 'absent' | 'unreadable' | 'empty' | 'invalid'
  readonly readiness?: 'ok' | 'absent' | 'unreadable' | 'empty' | 'invalid'
}

const AMBIGUOUS_REVIEW_READING: ReadinessReading = {
  pass: false,
  conditional: false,
  source: 'ambiguous',
  detail: 'review.md 的判定行互斥（同一行包含相反结论），无法确认审查结果',
}

/**
 * 由 readiness reading + 读取态判共享审查结论。
 */
export function reviewVerdictOf(reading: ReadinessReading, states: ReviewVerdictStates = {}): ReviewVerdict {
  const reviewBad = states.review === 'empty' || states.review === 'unreadable' || states.review === 'invalid'
  const readinessBad = states.readiness === 'empty' || states.readiness === 'unreadable' || states.readiness === 'invalid'
  if (reviewBad || readinessBad) return 'unconfirmed'
  if (reading.source === 'mismatch' || reading.source === 'ambiguous') return 'conflict'
  if (reading.source === 'absent') return 'absent'
  if (reading.source === 'missing' || reading.source === 'invalid') return 'unconfirmed'
  if (typeof reading.pass !== 'boolean') return 'unconfirmed'
  return reading.pass ? 'pass' : 'fail'
}

/**
 * 把 v3 内容哈希绑定折进共享 ReviewVerdict。
 */
export function withReadinessFinalBinding(input: {
  readonly reading: ReadinessReading
  readonly declaration: ReadinessDeclaration | null | undefined
  readonly actualFinalSha256: string | null | undefined
}): ReadinessReading {
  if (
    input.reading.pass !== true
    || input.declaration === null
    || input.declaration === undefined
    || input.declaration.version !== 3
  ) return input.reading
  const binding = verifyReadinessFinalBinding({
    declaration: input.declaration,
    actualFinalSha256: input.actualFinalSha256,
    targetLabel: 'final.md',
  })
  if (binding.ok) return input.reading
  return { ...input.reading, pass: false, source: 'mismatch', detail: binding.detail }
}

/** bundle 原始字节读取结果。 */
export type ReadinessBytesReadResult =
  | { readonly ok: true; readonly value: Uint8Array }
  | { readonly ok: false; readonly reason: 'missing' | 'unreadable' }

/**
 * 单源解析审查就绪态并按需核验 v3 `reviewSha256` 与终稿 SHA-256 绑定。
 */
export async function resolveReadinessWithFinalBinding(input: {
  readonly reviewText: string | null | undefined
  readonly declarationText: string | null | undefined
  readonly declaration?: ReadinessDeclaration | null | undefined
  readonly declarationState?: 'ok' | 'absent' | 'unreadable' | 'empty' | 'invalid' | undefined
  readonly declarationDetail?: string | null | undefined
  readonly hasReviewDir: boolean
  readonly readBundleBytes?: ((relPath: string) => Promise<ReadinessBytesReadResult>) | undefined
  readonly readFinalBytes?: (() => Promise<Uint8Array | null>) | undefined
}): Promise<ReadinessReading> {
  const declaration = input.declaration ?? (typeof input.declarationText === 'string'
    ? (() => {
      const parsed = parseReadinessDeclaration(input.declarationText)
      return parsed.ok ? parsed.value : null
    })()
    : null)
  let actualReviewSha256: string | null | undefined
  if (
    declaration !== null
    && declaration.version === 3
    && typeof declaration.reviewSha256 === 'string'
    && input.readBundleBytes !== undefined
  ) {
    const revRes = await input.readBundleBytes('review.md')
    actualReviewSha256 = revRes.ok ? await sha256HexOfBytes(revRes.value) : null
  }
  const reading = readinessOfSources({
    reviewText: input.reviewText,
    declarationText: input.declarationText,
    ...(input.declarationState === undefined ? {} : { declarationState: input.declarationState }),
    ...(input.declarationDetail === undefined ? {} : { declarationDetail: input.declarationDetail }),
    hasReviewDir: input.hasReviewDir,
    ...(actualReviewSha256 === undefined ? {} : { actualReviewSha256 }),
  })
  if (reading.pass !== true) return reading
  if (declaration === null || declaration.version !== 3) return reading

  if (input.readBundleBytes !== undefined) {
    const targetVersion = declaration.finalRef ?? null
    const frozenRel = typeof declaration.finalRef === 'number' ? `final/v${declaration.finalRef}.md` : null
    let frozenVerified = false
    if (frozenRel !== null) {
      const frozenRes = await input.readBundleBytes(frozenRel)
      if (frozenRes.ok) {
        const frozenSha = await sha256HexOfBytes(frozenRes.value)
        const binding = verifyReadinessFinalBinding({
          declaration,
          actualFinalSha256: frozenSha,
          targetLabel: frozenRel,
          targetVersion,
        })
        if (!binding.ok) return { ...reading, pass: false, source: 'mismatch', detail: binding.detail }
        frozenVerified = true
      } else if (frozenRes.reason === 'unreadable') {
        const binding = verifyReadinessFinalBinding({
          declaration,
          actualFinalSha256: null,
          targetLabel: frozenRel,
          targetVersion,
        })
        if (!binding.ok) return { ...reading, pass: false, source: 'mismatch', detail: binding.detail }
      }
    }

    const draftRes = await input.readBundleBytes('final.md')
    if (draftRes.ok) {
      const draftSha = await sha256HexOfBytes(draftRes.value)
      const binding = verifyReadinessFinalBinding({
        declaration,
        actualFinalSha256: draftSha,
        targetLabel: 'final.md',
        targetVersion,
      })
      if (!binding.ok) return { ...reading, pass: false, source: 'mismatch', detail: binding.detail }
    } else if (draftRes.reason === 'unreadable' || !frozenVerified) {
      const binding = verifyReadinessFinalBinding({
        declaration,
        actualFinalSha256: null,
        targetLabel: 'final.md',
        targetVersion,
      })
      if (!binding.ok) return { ...reading, pass: false, source: 'mismatch', detail: binding.detail }
    }
    return reading
  }

  const bytes = input.readFinalBytes === undefined ? null : await input.readFinalBytes()
  const actualFinalSha256 = bytes === null ? null : await sha256HexOfBytes(bytes)
  return withReadinessFinalBinding({ reading, declaration, actualFinalSha256 })
}
