/**
 * domain.ts — 深研领域纯数据、判据与投影辅助入口（非 Cordis 插件，零 React / 零 Node I/O）。
 *
 * 专供外部无头服务与 MCP 层复用本包单一事实源：
 *   - 内置研究方法与默认轴；
 *   - Critic `review/readiness.json`、`review.md`、`claims.json`、`verdicts.json` 裁决真源；
 *   - 证据矩阵与信源分级；
 *   - 终稿版本编号选择（数值排序，杜绝 `v10 < v2` 与旧读者版遮盖新审计版）；
 *   - 实时会话事件投影与健康检查；
 *   - 盘面进度投影与真实执行摘要提取。
 *
 * 所有公开类型均在本文件内自包含声明，确保公开类型闭包仅含单文件且不泄露宿主内部类型。
 */
import {
  applyResearchRunEvent,
  initialResearchRunState,
  projectResearchRunView,
  type ResearchRunProjectionState,
} from './lib/events/research-projection.ts'
import { builtinWhenToUse } from './lib/method-library/method-index.ts'
import {
  approvalLabelOf as approvalLabelOfInternal,
  parseReadinessDeclaration as parseReadinessInternal,
  readinessOfSources as readinessOfSourcesInternal,
  reviewVerdictOf as reviewVerdictOfInternal,
  runTypeFromQuestionText as runTypeFromQuestionInternal,
  verifyReadinessBundleBinding as verifyReadinessBundleBindingInternal,
  verifyReadinessFinalBinding as verifyReadinessFinalBindingInternal,
} from './lib/review/review-readiness.ts'
import {
  briefVersionOf as briefVersionInternal,
  parseBriefDocument as parseBriefInternal,
} from './lib/run/brief-schema.ts'
import {
  decodeClaims as decodeClaimsInternal,
  decodeVerdicts as decodeVerdictsInternal,
  joinClaimsVerdicts as joinClaimsVerdictsInternal,
  type VerdictRecord,
} from './lib/run/claims-verdicts.ts'
import {
  foldEvidenceMatrix as foldEvidenceMatrixInternal,
  parseEvidenceMeta as parseEvidenceMetaInternal,
  sourceTierBreakdownOf as sourceTierBreakdownInternal,
} from './lib/run/evidence-matrix.ts'
import { isEvidenceCardName as isEvidenceCardNameInternal } from './lib/run/run-bundle.ts'
import {
  finalVersionOf as finalVersionInternal,
  readableVersionOf as readableVersionInternal,
} from './lib/run/run-delivery.ts'
import {
  advanceRunHealthState,
  finalizeRunHealthState,
  initialRunHealthState,
  runHealthOf as runHealthInternal,
  type RunHealth,
  type RunHealthState,
} from './lib/run/health.ts'
import {
  BASELINE_DISCIPLINES as BASELINE_DISCIPLINES_RAW,
  BUILTIN_PREFERENCES as BUILTIN_PREFERENCES_RAW,
} from './lib/shared/config-tables.ts'
import { maskMarkdownLines as maskMarkdownLinesInternal } from './lib/shared/markdown-mask.ts'
import {
  CREDENTIALS_FILENAME as CREDENTIALS_FILENAME_RAW,
  credentialValueProblem as credentialValueProblemInternal,
  evaluateCredentialStatus as evaluateCredentialStatusInternal,
  extractEnvValue as extractEnvValueInternal,
} from './lib/shared/credentials-parse.ts'
import {
  parseStrictJson as parseStrictJsonInternal,
  duplicateJsonKeyOf as duplicateJsonKeyOfInternal,
} from './lib/shared/json-strict.ts'
import {
  requiredInstalledFilesOf as requiredInstalledFilesOfInternal,
  requiredPackCopyRootsOf as requiredPackCopyRootsOfInternal,
} from './lib/shared/pack-manifest.ts'
import { satisfiesVersion as satisfiesVersionInternal } from './lib/shared/version-range.ts'

/** DSH 存储凭据文件名（唯一字面量）。 */
export const CREDENTIALS_FILENAME: string = CREDENTIALS_FILENAME_RAW

/** `.credentials.yaml` 键校验结果（与 `credentials-parse.ts` 同形，保持 `domain.d.ts` 单文件自包含闭包）。 */
export interface DomainCredentialValueCheck {
  readonly value: string | null
  readonly invalid?: string
}

/** 单个 `.credentials.yaml` 读取样本（纯数据，零 Node I/O）。 */
export interface DomainCredentialFileProbe {
  readonly exists: boolean
  readonly mode?: number
  readonly text?: string
  readonly error?: string
}

/** 单个 `.env` 读取样本（纯数据，零 Node I/O）。 */
export interface DomainEnvFileProbe {
  readonly path: string
  readonly source: 'cwd-env' | 'user-env'
  readonly text?: string
}

/** 凭据可用性检测结果。 */
export interface DomainCredentialEvaluationResult {
  readonly ok: boolean
  readonly source: string | null
  readonly detail: string
  readonly path?: string
}

/**
 * 从 `.env` 文本中读取指定键的首个非空值（支持 `export ` 前缀、行内注释与成对引号）。
 * @param text - `.env` 文件全文。
 * @param key - 环境变量名。
 * @returns 非空值字符串，未找到或为空返回 `null`。
 */
export function extractEnvValue(text: string, key: string): string | null {
  return extractEnvValueInternal(text, key)
}

/**
 * 按 vendor `credentials-local` 严格子集校验 `.credentials.yaml` 并提取指定键（拒绝重复键、非法版本、非字符串标量与畸形 flow map）。
 * @param text - `.credentials.yaml` 文件全文。
 * @param key - 待读取的凭据引用名（例如 `DEEPSEEK_API_KEY`）。
 * @returns `{ value, invalid? }` 校验结论（`value` 仅用于判非空，调用方不得日志外泄）。
 */
export function credentialValueProblem(text: string, key: string): DomainCredentialValueCheck {
  return credentialValueProblemInternal(text, key)
}

/**
 * 纯状态机：按 DSH 0.3.0 凭据优先级判定 `DEEPSEEK_API_KEY` 是否可用（绝不返回密钥值）。
 * @param input - 已采集的凭据文件、环境变量与 `.env` 样本。
 * @returns 可用性结论与命中来源说明。
 */
export function evaluateCredentialStatus(input: {
  readonly key?: string
  readonly credentialsPath: string
  readonly credentialsFile: DomainCredentialFileProbe
  readonly envValue?: string | undefined
  readonly platform: string
  readonly envFiles: readonly DomainEnvFileProbe[]
}): DomainCredentialEvaluationResult {
  return evaluateCredentialStatusInternal(input)
}

/** 严格 JSON 解析结果（与 `json-strict.ts` 同形，保持 `domain.d.ts` 单文件自包含闭包）。 */
export type DomainStrictJsonResult =
  | { readonly ok: true; readonly value: unknown; readonly source: string }
  | { readonly ok: false; readonly reason: 'duplicate_key' | 'syntax'; readonly detail: string }

/**
 * 扫描 JSON 文本中同一对象内是否存在重复键（含 Unicode 转义键）。
 * @param text - 待扫描的 JSON 原文。
 * @returns 首个重复键名（已解码），无重复或畸形输入返回 `null`。
 */
export function duplicateJsonKeyOf(text: string): string | null {
  return duplicateJsonKeyOfInternal(text)
}

/**
 * 剥除前导 UTF-8 BOM 并拒绝任意层级重复键的严格 JSON 解析入口。
 * @param text - 待解析的 JSON 原文。
 * @returns 成功返回 `{ ok: true, value, source }`，失败返回 `{ ok: false, reason, detail }`。
 */
export function parseStrictJson(text: string): DomainStrictJsonResult {
  return parseStrictJsonInternal(text)
}

/**
 * 判断版本号是否满足 SemVer 子集约束范围（exact / `>=` / `>` / `<=` / `<` / `^` / `||`）；非法输入 fail-closed 返回 `false`。
 * @param version - 待检测版本号。
 * @param range - SemVer 子集约束表达式。
 * @returns 是否满足范围约束。
 */
export function satisfiesVersion(version: string, range: string): boolean {
  return satisfiesVersionInternal(version, range)
}
import {
  DEFAULTS_FILE as DEFAULTS_FILE_RAW,
  DEFAULTS_SCHEMA,
  EFFORT_BANDS as EFFORT_BANDS_RAW,
  OUTPUT_SHAPES as OUTPUT_SHAPES_RAW,
  SOURCE_FAMILIES as SOURCE_FAMILIES_RAW,
  serializeDefaults as serializeDefaultsInternal,
} from './lib/workspace/research-defaults.ts'

/** 内置研究方法目录条目（派生自方法预设正本）。 */
export interface BuiltinMethodEntry {
  readonly id: string
  readonly name: string
  readonly summary: string
  readonly whenToUse: string | null
  readonly aliases: readonly string[]
  readonly sections: {
    readonly source: string
    readonly verify: string
    readonly report: string
    readonly limit: string
  }
}

/** 研究投入档位闭集（`quick` / `standard` / `deep`）。 */
export type DomainEffortBand = 'quick' | 'standard' | 'deep'

/** 面向用户的输出形态闭集。 */
export type DomainOutputShape = 'quick_answer' | 'full_report' | 'one_page_memo' | 'comparison_table' | 'timeline' | 'landscape_map'

/** 信源家族闭集。 */
export type DomainSourceFamily = 'official' | 'web' | 'academic' | 'regulatory' | 'practitioner' | 'local'

/** 工件五态读取结果。 */
export type DomainArtifactState = 'ok' | 'absent' | 'unreadable' | 'empty' | 'invalid'

/** 目录级来源读取态。 */
export type DomainSourceRead = 'ok' | 'absent' | 'unreadable'

/** 观察面与外部服务共用的审查裁决五态。 */
export type DomainReviewVerdict = 'pass' | 'fail' | 'conflict' | 'unconfirmed' | 'absent'

/** 从 `question.md` 解析出的研究类型分类。 */
export type DomainRunType = 'quick_factual' | 'other' | null

/** 单条证据卡的信源层级。 */
export type DomainEvidenceTier = 'primary' | 'secondary' | 'tertiary' | 'weak' | 'unknown'

/** 单条证据卡的质量分级。 */
export type DomainEvidenceQuality = 'A' | 'B' | 'C' | 'D' | 'unknown'

/** Critic `review/readiness.json` v2 计数结构。 */
export interface DomainReadinessCounts {
  readonly critical: number
  readonly major: number
  readonly minor: number
  readonly unverified: number
  readonly rechecked_urls: number
}

/** 解析后的 `review/readiness.json` 声明（兼容历史 v2 与现行内容绑定 v3）。 */
export interface DomainReadinessDeclaration {
  readonly version: 2 | 3
  readonly readiness: 'PASS' | 'FAIL'
  readonly conditional: boolean
  readonly round?: number
  readonly at?: string
  readonly counts: DomainReadinessCounts
  readonly finalSha256?: string
  readonly reviewSha256?: string
  readonly finalRef?: number | null
}

/** `verifyReadinessFinalBinding` 的结构化核验结论。 */
export type DomainReadinessFinalBindingResult =
  | { readonly ok: true; readonly status: 'bound' | 'not_applicable' }
  | {
    readonly ok: false
    readonly reason: 'legacy_unbound' | 'final_unreadable' | 'hash_mismatch' | 'version_mismatch'
    readonly detail: string
  }

/** `review/readiness.json` 与 `review.md` 联合对账结果。 */
export interface DomainReadinessReading {
  readonly pass: boolean | null
  readonly conditional: boolean
  readonly source: 'declaration' | 'prose' | 'missing' | 'invalid' | 'mismatch' | 'ambiguous' | 'absent'
  readonly detail?: string
}

/** Claims 与 Verdicts 联合核查统计计数。 */
export interface DomainClaimsAuditCounts {
  readonly total: number
  readonly supported: number
  readonly partial: number
  readonly unsupported: number
  readonly insufficient: number
  readonly unverified: number
  readonly critical: number
}

/** Claims 与 Verdicts 联合核查摘要。 */
export interface DomainClaimsAuditSummary {
  readonly claimsState: DomainArtifactState
  readonly verdictsState: DomainArtifactState
  readonly counts: DomainClaimsAuditCounts
}

/** 单张 `evidence/*.md` 的 8 字段 frontmatter 元数据。 */
export interface DomainEvidenceMeta {
  readonly file: string
  readonly title: string | null
  readonly sourceUrl: string | null
  readonly retrievedAt: string | null
  readonly quality: DomainEvidenceQuality
  readonly foundBy: string | null
  readonly supports: readonly string[]
  readonly lens: string | null
  readonly sourceTier: DomainEvidenceTier
  readonly publisher: string | null
}

/** 传给 `foldEvidenceSummary` 的单张证据卡读取样本。 */
export interface DomainEvidenceCardSample {
  readonly name: string
  readonly state: DomainArtifactState
  readonly text: string | null
}

/** 证据矩阵汇总与信源含金量统计。 */
export interface DomainEvidenceMatrixSummary {
  readonly state: 'ok' | 'partial' | 'unreadable' | 'absent'
  readonly validCards: number
  readonly invalidCards: number
  readonly emptyCards: number
  readonly unreadableCards: number
  readonly gapCards: number
  readonly uniquePublishers: number
  readonly byTier: Readonly<Record<DomainEvidenceTier, number>>
  readonly byQuality: Readonly<Record<DomainEvidenceQuality, number>>
  readonly primaryPct: number
  readonly cards: readonly DomainEvidenceMeta[]
}

/** `final/brief(-vN).json` 的核心论点摘要视图。 */
export interface DomainBriefSummary {
  readonly title: string
  readonly subtitle: string
  readonly headline: string
  readonly verdict: string
  readonly stance: 'split' | 'positive' | 'negative' | 'mixed' | 'inconclusive'
  readonly confidenceNote?: string
}

/** 终稿版本目录中按数值版本挑出的权威相对路径集合。 */
export interface PreferredFinalFiles {
  readonly preferred: string | null
  readonly audit: string | null
  readonly reader: string | null
  readonly brief: string | null
  readonly latestFinalVersion: number | null
  readonly latestReaderVersion: number | null
}

/** 会话级研究运行粗阶段。 */
export type DomainRunPhase = 'idle' | 'intake' | 'running' | 'hitl_pending' | 'delivered'

/** 会话级 HITL 卡片粗分类。 */
export type DomainRunHitlKind = 'hitl1' | 'hitl2' | 'other'

/** 单会话研究态势投影视图。 */
export interface DomainRunProjection {
  readonly schemaVersion: 1
  readonly slug: string | null
  readonly phase: DomainRunPhase
  readonly hitlKind: DomainRunHitlKind | null
  readonly deliveredPath: string | null
  readonly reopenedAt?: number | null
  readonly isSeeded?: boolean
  readonly updatedAt: number
}

/** 会话事件流健康与守卫阻断状态。 */
export interface DomainRunHealth {
  readonly lastActivityAt: number | null
  readonly lastTurnError: string | null
  readonly quietMs: number | null
  readonly stalled: boolean
  readonly blockedByGuard: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage: string | null
}

/** 基于盘面产物与实时事件折算的细粒度研究流水线阶段。 */
export type DomainBundleStage =
  | 'initializing'
  | 'intake'
  | 'planning'
  | 'scouting'
  | 'evidence_mining'
  | 'synthesis'
  | 'review'
  | 'reader_prep'
  | 'hitl2_pending'
  | 'delivered'

/** 盘面进度投影快照。 */
export interface DomainBundleProgress {
  readonly stage: DomainBundleStage
  readonly slug: string | null
  readonly runType: DomainRunType
  readonly evidenceCount: number
  readonly gapCount: number
  readonly reviewVerdict: DomainReviewVerdict
  readonly guardBlock: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage: string | null
}

const METHOD_META_BY_NAME: Readonly<Record<string, { readonly id: string; readonly aliases: readonly string[] }>> = {
  事实核查: { id: 'quick_factual', aliases: ['quick_factual', 'fact_check', 'factual', 'quick', '事实核查', '快速事实核查', '快查'] },
  领域地图: { id: 'landscape', aliases: ['landscape', 'exploratory_map', 'landscape_map', 'survey', '领域地图', '全景梳理', '生态图谱'] },
  主张核查: { id: 'claim_verification', aliases: ['claim_verification', 'claim_check', 'verification', '主张核查', '断言验证', '真伪核查'] },
  方案比较: { id: 'comparison', aliases: ['comparison', 'compare', 'due_diligence', 'evaluation', '方案比较', '对比调研', '选型对比', '尽调评估'] },
  时间线与信号: { id: 'timeline', aliases: ['timeline', 'signals', 'tracking', '事态跟踪', '时间线与信号', '时间线', '进展跟踪'] },
}

/** 工作区开题默认文件名（`research-defaults.json`）。 */
export const RESEARCH_DEFAULTS_FILE: string = DEFAULTS_FILE_RAW

/** 允许的研究投入档列表。 */
export const EFFORT_BANDS: readonly DomainEffortBand[] = EFFORT_BANDS_RAW

/** 允许的输出形态列表。 */
export const OUTPUT_SHAPES: readonly DomainOutputShape[] = OUTPUT_SHAPES_RAW

/** 允许的信源家族列表。 */
export const SOURCE_FAMILIES: readonly DomainSourceFamily[] = SOURCE_FAMILIES_RAW

/** 任意研究方法均不可违背的六条共同核验底线。 */
export const BASELINE_DISCIPLINES: readonly string[] = BASELINE_DISCIPLINES_RAW

/** 内置研究方法目录（直接由包内方法表与判型映射派生，零影子副本）。 */
export const BUILTIN_METHODS: readonly BuiltinMethodEntry[] = BUILTIN_PREFERENCES_RAW.map((pref) => {
  const meta = METHOD_META_BY_NAME[pref.name]
  return {
    id: meta?.id ?? pref.name,
    name: pref.name,
    summary: pref.summary,
    whenToUse: builtinWhenToUse(pref.name),
    aliases: meta?.aliases ?? [pref.name],
    sections: {
      source: pref.sections.source ?? '',
      verify: pref.sections.verify ?? '',
      report: pref.sections.report ?? '',
      limit: pref.sections.limit ?? '',
    },
  }
})

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 将外部传入的方法偏好（中/英文名或别名）展开为用于匹配 HITL1 选项的正则序列。
 * @param preference - 调用方传入的方法名或别名。
 * @returns 用于匹配选项标签与说明的正则数组。
 */
export function buildMethodOptionMatchers(preference: string): readonly RegExp[] {
  const trimmed = preference.trim()
  if (trimmed === '') return []
  const lowered = trimmed.toLowerCase()
  const out: RegExp[] = [new RegExp(escapeRegex(trimmed), 'i')]
  for (const method of BUILTIN_METHODS) {
    const matched = method.id.toLowerCase() === lowered
      || method.name.toLowerCase() === lowered
      || method.aliases.some(alias => alias.toLowerCase() === lowered || lowered.includes(alias.toLowerCase()))
    if (!matched) continue
    for (const token of [method.name, method.id, ...method.aliases]) {
      out.push(new RegExp(escapeRegex(token), 'i'))
    }
  }
  return out
}

/**
 * 规范化外部 `depth` 偏好为研究投入档（`quick` / `standard` / `deep`）。
 * @param depth - 调用方传入的中英文深度词。
 * @returns 规范化投入档，无法归类时返回 `undefined`。
 */
export function normalizeEffortBand(depth: string | undefined): DomainEffortBand | undefined {
  if (typeof depth !== 'string') return undefined
  const lowered = depth.trim().toLowerCase()
  if (lowered === '') return undefined
  if (/^(?:quick|fast|brief|light|rapid|快|快速|快查|轻度|速览)/.test(lowered) || lowered.includes('快速')) return 'quick'
  if (/^(?:deep|thorough|exhaustive|comprehensive|深|深度|详尽|全面)/.test(lowered) || lowered.includes('深度')) return 'deep'
  if (/^(?:standard|normal|balanced|medium|标|标准|常规|均衡)/.test(lowered) || lowered.includes('标准')) return 'standard'
  return undefined
}

/**
 * 将外部 `depth` 偏好展开为中英双语选项匹配正则。
 * @param depth - 调用方传入的深度偏好文本。
 * @returns 匹配正则列表。
 */
export function buildDepthOptionMatchers(depth: string): readonly RegExp[] {
  const trimmed = depth.trim()
  if (trimmed === '') return []
  const out: RegExp[] = [new RegExp(escapeRegex(trimmed), 'i')]
  const band = normalizeEffortBand(trimmed)
  if (band === 'quick') out.push(/quick|fast|brief|快速|快查|轻度/i)
  else if (band === 'standard') out.push(/standard|balanced|medium|标准|常规/i)
  else if (band === 'deep') out.push(/deep|thorough|comprehensive|深度|详尽/i)
  return out
}

/**
 * 将外部 `language` 偏好展开为中英双语选项匹配正则。
 * @param language - 调用方传入的语言偏好文本。
 * @returns 匹配正则列表。
 */
export function buildLanguageOptionMatchers(language: string): readonly RegExp[] {
  const trimmed = language.trim()
  if (trimmed === '') return []
  const lowered = trimmed.toLowerCase()
  const out: RegExp[] = [new RegExp(escapeRegex(trimmed), 'i')]
  if (/^(?:zh|zh-cn|zh-hans|cn|chinese|中文|简体中文|汉语)$/i.test(lowered)) {
    out.push(/中文|汉语|chinese|\bzh\b/i)
  } else if (/^(?:en|en-us|en-gb|english|英文|英语)$/i.test(lowered)) {
    out.push(/english|英文|英语|\ben\b/i)
  } else if (/^(?:bilingual|zh-en|中英|双语)$/i.test(lowered)) {
    out.push(/双语|中英|bilingual/i)
  }
  return out
}

/**
 * 将外部 `audience` 偏好展开为中英双语选项匹配正则。
 * @param audience - 调用方传入的目标读者文本。
 * @returns 匹配正则列表。
 */
export function buildAudienceOptionMatchers(audience: string): readonly RegExp[] {
  const trimmed = audience.trim()
  if (trimmed === '') return []
  const out: RegExp[] = [new RegExp(escapeRegex(trimmed), 'i')]
  const lowered = trimmed.toLowerCase()
  if (/exec|boss|ceo|leader|决策|管理层|高管|老板/.test(lowered)) {
    out.push(/决策|管理层|高管|老板|executive|leadership/i)
  } else if (/eng|tech|dev|architect|工程|技术|研发|架构/.test(lowered)) {
    out.push(/工程|技术|研发|架构|engineer|technical/i)
  }
  return out
}

/**
 * 按包内 `research-defaults.json` 规范序列化开题默认（无有效轴时返回 `null`，不写空约束）。
 * @param input - 期望写入的投入档、读者与输出形态参数。
 * @returns 规范 JSON 文本或 `null`。
 */
export function serializeResearchDefaults(input: {
  readonly effort?: DomainEffortBand
  readonly audience?: string
  readonly shape?: DomainOutputShape
  readonly updatedAt?: string
}): string | null {
  const audience = typeof input.audience === 'string' && input.audience.trim() !== ''
    ? input.audience.replace(/[\r\n]+/g, ' ').trim().slice(0, 200)
    : undefined
  const hasOutput = input.shape !== undefined || audience !== undefined
  if (input.effort === undefined && !hasOutput) return null
  return serializeDefaultsInternal({
    schema: DEFAULTS_SCHEMA,
    revision: 1,
    ...(input.updatedAt !== undefined ? { updatedAt: input.updatedAt } : {}),
    ...(input.effort !== undefined ? { effort: input.effort } : {}),
    ...(hasOutput
      ? {
        output: {
          ...(input.shape !== undefined ? { shape: input.shape } : {}),
          ...(audience !== undefined ? { audience } : {}),
        },
      }
      : {}),
  })
}

/**
 * 严格解析 `review/readiness.json` 声明（支持历史 v2 与内容绑定 v3；校验重复键、未知键、计数类型与 PASS 一致性）。
 * @param text - `review/readiness.json` 原始文本。
 * @returns 成功返回声明对象，失败返回显式错误明细。
 */
export function parseReadinessDeclaration(
  text: string,
): { readonly ok: true; readonly value: DomainReadinessDeclaration } | { readonly ok: false; readonly detail: string } {
  return parseReadinessInternal(text)
}

/**
 * 核验 `review/readiness.json` PASS 声明与盘上终稿原始字节 SHA-256（及可选版本号）是否一致。
 * @param input - 已解析声明、盘上终稿 SHA-256 摘要与可选目标标签/版本号。
 * @returns 绑定核验结果（`bound`/`not_applicable` 或四种显式失败原因）。
 */
export function verifyReadinessFinalBinding(input: {
  readonly declaration: DomainReadinessDeclaration
  readonly actualFinalSha256: string | null | undefined
  readonly targetLabel?: string
  readonly targetVersion?: number | null
}): DomainReadinessFinalBindingResult {
  return verifyReadinessFinalBindingInternal(input)
}

/**
 * 联合 `review.md` 与 `review/readiness.json` 裁定终局 readiness（声明优先并执行散文冲突对账）。
 * @param input - `review.md` 原文、声明原文与 `review/` 目录是否存在。
 * @returns 终局 readiness 读数。
 */
export function readinessOfSources(input: {
  readonly reviewText: string | null | undefined
  readonly declarationText: string | null | undefined
  readonly hasReviewDir: boolean
  readonly actualReviewSha256?: string | null | undefined
}): DomainReadinessReading {
  return readinessOfSourcesInternal(input)
}

/**
 * 将 `readinessOfSources` 读数与文件读取态折叠为共享五态审查裁决。
 * @param reading - `readinessOfSources` 返回的读数。
 * @param states - 可选的 `review.md` 与 `readiness.json` 读取态。
 * @returns 五态审查裁决（`pass` / `fail` / `conflict` / `unconfirmed` / `absent`）。
 */
export function reviewVerdictOf(
  reading: DomainReadinessReading,
  states?: { readonly review?: DomainArtifactState; readonly readiness?: DomainArtifactState },
): DomainReviewVerdict {
  return reviewVerdictOfInternal(reading, states)
}

/**
 * 从 `question.md` 结构化字段解析研究类型（`quick_factual` vs `other`）。
 * @param questionText - `question.md` 全文。
 * @returns 研究类型，空文本返回 `null`。
 */
export function runTypeFromQuestionText(questionText: string | null | undefined): DomainRunType {
  return runTypeFromQuestionInternal(questionText)
}

/**
 * 纯同步解码 `claims.json` 与按轮次升序排列的 `verdicts-rN.json` 文本列表。
 * @param input - `claims.json` 原文与按轮次升序排列的 `verdicts` 文本数组。
 * @returns 合并后的核查状态与计数摘要。
 */
export function decodeClaimsAndVerdicts(input: {
  readonly claimsText: string | null | undefined
  readonly verdictsTexts: readonly string[]
}): DomainClaimsAuditSummary {
  const parseJson = (text: string | null | undefined): { readonly state: DomainArtifactState; readonly parsed: unknown } => {
    if (text === null || text === undefined) return { state: 'absent', parsed: null }
    const clean = text.replace(/^\uFEFF/, '')
    if (clean.trim() === '') return { state: 'empty', parsed: null }
    const strict = parseStrictJson(text)
    if (!strict.ok) return { state: 'invalid', parsed: null }
    return { state: 'ok', parsed: strict.value }
  }

  const rawClaims = parseJson(input.claimsText)
  let claimsArt: Parameters<typeof joinClaimsVerdictsInternal>[0]
  if (rawClaims.state !== 'ok') {
    claimsArt = { state: rawClaims.state, text: input.claimsText ?? null, value: null }
  } else {
    const decoded = decodeClaimsInternal(rawClaims.parsed)
    claimsArt = decoded.ok
      ? { state: 'ok', text: input.claimsText ?? null, value: decoded.value }
      : { state: 'invalid', text: input.claimsText ?? null, value: null }
  }

  let verdictsArt: Parameters<typeof joinClaimsVerdictsInternal>[1]
  if (input.verdictsTexts.length === 0) {
    verdictsArt = { state: 'absent', text: null, value: null }
  } else {
    const merged = new Map<string, VerdictRecord>()
    let badState: DomainArtifactState | null = null
    let latestVersion: number | null = null
    let latestRound: number | null = null
    let latestText: string | null = null
    for (const rawText of input.verdictsTexts) {
      const rawV = parseJson(rawText)
      if (rawV.state !== 'ok') {
        badState ??= rawV.state
        continue
      }
      const decoded = decodeVerdictsInternal(rawV.parsed)
      if (!decoded.ok) {
        badState ??= 'invalid'
        continue
      }
      latestVersion = decoded.value.version ?? latestVersion
      latestRound = decoded.value.round ?? latestRound
      latestText = rawText
      for (const item of decoded.value.verdicts) merged.set(item.claimId, item)
    }
    verdictsArt = badState !== null
      ? { state: badState, text: latestText, value: null }
      : { state: 'ok', text: latestText, value: { version: latestVersion, round: latestRound, verdicts: [...merged.values()] } }
  }

  const joined = joinClaimsVerdictsInternal(claimsArt, verdictsArt)
  return {
    claimsState: joined.claimsState,
    verdictsState: joined.verdictsState,
    counts: { ...joined.counts },
  }
}

/**
 * 解析单张 `evidence/*.md` 的 8 字段 YAML frontmatter。
 * @param filename - 证据文件名。
 * @param raw - Markdown 原文。
 * @returns 解析出的元数据，缺失合法 frontmatter 时返回 `null`。
 */
export function parseEvidenceMeta(filename: string, raw: string | null | undefined): DomainEvidenceMeta | null {
  return parseEvidenceMetaInternal(filename, raw)
}

/**
 * 是否是 `evidence/` 下的证据卡文件名（canonical 唯一谓词：排除 `_` 前缀 sentinel、`.`/`..`、
 * 路径分隔符，只认 `.md`）。供 mcp 的证据枚举/读取复用，禁止另写第二份 ASCII 正则。
 * @param name - `evidence/` 下的文件名。
 * @returns 是否可能是证据卡。
 */
export function isEvidenceCardName(name: string): boolean {
  return isEvidenceCardNameInternal(name)
}

/**
 * 汇总 `topics.md` 与 `evidence/*.md` 样本为证据质量与信源分层统计。
 * @param input - `topics.md` 读取态、证据目录态与各证据卡样本。
 * @returns 证据矩阵统计与已解析元数据列表。
 */
export function foldEvidenceSummary(input: {
  readonly topicsState: DomainArtifactState
  readonly topicsText: string | null
  readonly evidenceState: DomainSourceRead
  readonly cards: readonly DomainEvidenceCardSample[]
}): DomainEvidenceMatrixSummary {
  const matrix = foldEvidenceMatrixInternal(input)
  const tierBreakdown = sourceTierBreakdownInternal(matrix.byTier)
  return {
    state: matrix.state,
    validCards: matrix.validCards,
    invalidCards: matrix.invalidCards,
    emptyCards: matrix.emptyCards,
    unreadableCards: matrix.unreadableCards,
    gapCards: matrix.gapCards,
    uniquePublishers: matrix.uniquePublishers,
    byTier: { ...matrix.byTier },
    byQuality: { ...matrix.byQuality },
    primaryPct: tierBreakdown.primaryPct,
    cards: matrix.cards ?? [],
  }
}

/**
 * 严格解码 `final/brief(-vN).json` 并提取核心论点摘要。
 * @param rawText - 简报 JSON 原文。
 * @returns 成功返回摘要视图，失败返回错误原因。
 */
export function parseBriefSummary(
  rawText: string,
): { readonly ok: true; readonly value: DomainBriefSummary } | { readonly ok: false; readonly error: string } {
  const parsed = parseBriefInternal(rawText)
  if (!parsed.ok) return parsed
  return {
    ok: true,
    value: {
      title: parsed.value.title,
      subtitle: parsed.value.subtitle,
      headline: parsed.value.thesis.headline,
      verdict: parsed.value.thesis.verdict,
      stance: parsed.value.thesis.stance,
      ...(parsed.value.thesis.confidenceNote !== undefined ? { confidenceNote: parsed.value.thesis.confidenceNote } : {}),
    },
  }
}

/**
 * 解析审计版终稿文件名（`vN.md`）中的正整数版本号。
 * @param name - `final/` 目录下的文件名。
 * @returns 正整数版本号或 `null`。
 */
export function finalVersionOf(name: string): number | null {
  return finalVersionInternal(name)
}

/**
 * 解析读者版终稿文件名（`readable-vN.md`）中的正整数版本号。
 * @param name - `final/` 目录下的文件名。
 * @returns 正整数版本号或 `null`。
 */
export function readableVersionOf(name: string): number | null {
  return readableVersionInternal(name)
}

/**
 * 解析视觉简报文件名（`brief-vN.json`）中的正整数版本号。
 * @param name - `final/` 目录下的文件名。
 * @returns 正整数版本号或 `null`。
 */
export function briefVersionOf(name: string): number | null {
  return briefVersionInternal(name)
}

/**
 * 按真实数值版本与同版优先规则挑选终稿相对路径（`final/readable-vN.md` / `final/vN.md` / `final.md`）：
 * 数值比较确保 `v10.md > v2.md`；以最新 `vN.md` 为版本锚（canonical `finalTargetOf` 同判），
 * 仅当 `readable-vN.md` 与它同版（`latestReaderVersion === latestFinalVersion`）时才优先读者版。
 * 无 `vN.md` 的 legacy 路径保持原行为（BUG-992）。
 * @param finalDirFiles - `final/` 目录内的文件名数组。
 * @param hasRootFinalMd - bundle 根目录下是否存在可读 `final.md`。
 * @returns 权威首选、审计版、读者版、简报相对路径与最新版本号。
 */
export function selectPreferredFinalFiles(
  finalDirFiles: readonly string[],
  hasRootFinalMd: boolean,
): PreferredFinalFiles {
  let latestFinalVersion: number | null = null
  let latestReaderVersion: number | null = null
  let latestBriefVersion: number | null = null
  let hasUnversionedReadable = false
  let hasUnversionedBrief = false

  for (const name of finalDirFiles) {
    const fv = finalVersionInternal(name)
    if (fv !== null && (latestFinalVersion === null || fv > latestFinalVersion)) latestFinalVersion = fv
    const rv = readableVersionInternal(name)
    if (rv !== null && (latestReaderVersion === null || rv > latestReaderVersion)) latestReaderVersion = rv
    const bv = briefVersionInternal(name)
    if (bv !== null && (latestBriefVersion === null || bv > latestBriefVersion)) latestBriefVersion = bv
    if (name === 'readable.md') hasUnversionedReadable = true
    if (name === 'brief.json') hasUnversionedBrief = true
  }

  const audit = latestFinalVersion !== null
    ? `final/v${latestFinalVersion}.md`
    : (hasRootFinalMd ? 'final.md' : null)
  // BUG-992 / BUG-1036：以 latestFinalVersion 为锚，直接核对同版 `readable-vN.md` / `brief-vN.json` 是否在盘，
  // 不再用 `latestReaderVersion === latestFinalVersion` 丢弃合法 readable-v2，也不再允许孤儿更高版 brief-v3 冒充。
  const sameVersionReader = latestFinalVersion !== null && finalDirFiles.includes(`readable-v${latestFinalVersion}.md`)
    ? `final/readable-v${latestFinalVersion}.md`
    : null
  const reader = latestFinalVersion !== null
    ? (sameVersionReader ?? (hasUnversionedReadable ? 'final/readable.md' : null))
    : (latestReaderVersion !== null
      ? `final/readable-v${latestReaderVersion}.md`
      : (hasUnversionedReadable ? 'final/readable.md' : null))

  let brief: string | null = null
  if (latestFinalVersion !== null) {
    if (finalDirFiles.includes(`brief-v${latestFinalVersion}.json`)) {
      brief = `final/brief-v${latestFinalVersion}.json`
    } else if (hasUnversionedBrief) {
      brief = 'final/brief.json'
    }
  } else if (latestBriefVersion !== null) {
    brief = `final/brief-v${latestBriefVersion}.json`
  } else if (hasUnversionedBrief) {
    brief = 'final/brief.json'
  }

  let preferred: string | null = null
  if (latestFinalVersion !== null) {
    preferred = sameVersionReader ?? `final/v${latestFinalVersion}.md`
  } else if (latestReaderVersion !== null) {
    preferred = `final/readable-v${latestReaderVersion}.md`
  } else if (hasUnversionedReadable) {
    preferred = 'final/readable.md'
  } else if (hasRootFinalMd) {
    preferred = 'final.md'
  }

  return {
    preferred,
    audit,
    reader,
    brief,
    latestFinalVersion,
    latestReaderVersion,
  }
}

/** 轻量无外部类型泄露的会话投影状态容器（封装底层态势与健康折叠）。 */
export interface DomainRunTracker {
  push(event: unknown): DomainRunProjection
  view(): DomainRunProjection
  health(now?: number): DomainRunHealth
}

/**
 * 创建单次会话的纯内存态势投影与健康跟踪器。
 * @param header - 可选会话头信息（`createdAt` 与工作区根 `cwd`）。
 * @returns 可增量推送会话事件的跟踪器实例。
 */
export function createRunTracker(header?: {
  readonly createdAt?: number
  readonly cwd?: string
}): DomainRunTracker {
  let state: ResearchRunProjectionState = initialResearchRunState(header)
  let healthState: RunHealthState = initialRunHealthState()
  return {
    push(event: unknown): DomainRunProjection {
      state = applyResearchRunEvent(state, event)
      healthState = advanceRunHealthState(healthState, event)
      return projectResearchRunView(state)
    },
    view(): DomainRunProjection {
      return projectResearchRunView(state)
    },
    health(now?: number): DomainRunHealth {
      return domainRunHealthOf(finalizeRunHealthState(healthState, now === undefined ? {} : { now }))
    },
  }
}

/** 把 health.ts 的 `RunHealth` 规范化为对外的 `DomainRunHealth`（可选字段补 null）。 */
function domainRunHealthOf(health: RunHealth): DomainRunHealth {
  return {
    lastActivityAt: health.lastActivityAt,
    lastTurnError: health.lastTurnError,
    quietMs: health.quietMs,
    stalled: health.stalled,
    blockedByGuard: health.blockedByGuard ?? null,
    guardMessage: health.guardMessage ?? null,
  }
}

/**
 * 纯事件流健康评估（无状态一次性折叠）。
 * @param events - 会话事件数组。
 * @param now - 可选当前时间戳（毫秒）。
 * @returns 会话健康与守卫阻塞状态。
 */
export function evaluateRunHealth(events: readonly unknown[], now?: number): DomainRunHealth {
  return domainRunHealthOf(runHealthInternal(events, now === undefined ? {} : { now }))
}

/**
 * 根据盘面产物与实时投影折算细粒度研究阶段（无 locale 硬编码，确定性可测）。
 * @param input - 盘上工件存在态、证据计数、审查裁决与可选实时会话态势。
 * @returns 结构化进度快照。
 */
export function projectBundleProgress(input: {
  readonly slug: string | null
  readonly runType: DomainRunType
  readonly hasQuestion: boolean
  readonly hasPlanOrTopics: boolean
  readonly hasFindings: boolean
  readonly hasFinalDraft: boolean
  readonly hasReadable: boolean
  readonly hasReviewArtifact: boolean
  readonly evidenceCount: number
  readonly gapCount: number
  readonly reviewVerdict: DomainReviewVerdict
  readonly livePhase?: DomainRunPhase | null
  readonly liveHitlKind?: DomainRunHitlKind | null
  readonly delivered?: boolean
  readonly guardBlock?: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage?: string | null
}): DomainBundleProgress {
  let stage: DomainBundleStage = 'initializing'
  if (input.delivered === true || input.livePhase === 'delivered') {
    stage = 'delivered'
  } else if (input.livePhase === 'hitl_pending' && input.liveHitlKind === 'hitl2') {
    stage = 'hitl2_pending'
  } else if (input.hasReadable && (input.reviewVerdict === 'pass' || input.runType === 'quick_factual')) {
    stage = 'reader_prep'
  } else if (input.hasReviewArtifact || input.reviewVerdict !== 'absent') {
    stage = 'review'
  } else if (input.hasFinalDraft || input.hasFindings) {
    stage = 'synthesis'
  } else if (input.evidenceCount > 0 || input.gapCount > 0) {
    stage = input.evidenceCount >= 3 ? 'evidence_mining' : 'scouting'
  } else if (input.hasPlanOrTopics) {
    stage = 'planning'
  } else if (input.hasQuestion || input.livePhase === 'intake' || (input.livePhase === 'hitl_pending' && input.liveHitlKind === 'hitl1')) {
    stage = 'intake'
  } else if (input.slug !== null) {
    stage = 'planning'
  }

  return {
    stage,
    slug: input.slug,
    runType: input.runType,
    evidenceCount: input.evidenceCount,
    gapCount: input.gapCount,
    reviewVerdict: input.reviewVerdict,
    guardBlock: input.guardBlock ?? null,
    guardMessage: input.guardMessage ?? null,
  }
}

/**
 * CJK 可用的词尾边界：JS 的 `\b` 只认 ASCII `\w`，对「结论」这类 CJK 词尾永远不成立
 * （`结论` 后接行尾/冒号时 `\b` 为 false）。改用「行尾或下一个字符不是 Unicode 字母/数字/下划线」
 * 的前瞻，保留英文 `\b` 的词尾语义（`SummaryX` 仍不命中），同时放行空格/中英冒号/标点。
 */
const CJK_TITLE_BOUNDARY = '(?=$|[^\\p{L}\\p{N}_])'

const SUMMARY_SECTION_RE = new RegExp(
  '^#{2,3}\\s*(?:一句话结论|核心结论|直接结论|结论|决策摘要|执行摘要|摘要|概要|直接回答|答案|关键结论|总结'
  + `|Executive\\s+Summary|Summary|Conclusion|Key\\s+Takeaways|Direct\\s+Answer|Bottom\\s+Line|TL;?DR|Answer|Verdict)${CJK_TITLE_BOUNDARY}`,
  'iu',
)

const READER_META_LINE_RE = new RegExp(
  '^(?:>\\s*)?(?:\\*+)?(?:读者版|Reader(?:\\s+edition|\\s+version)?)\\s*[·•:|：]'
  + '|对应\\s*canonical\\s*[:：]|以\\s*canonical\\s*为准',
  'i',
)

const SUMMARY_META_LINE_RE = new RegExp(
  '^>\\s*(?:设计|研究类型|方法|口径|时点|状态|版本|生成|读者版|来源'
  + `|Scope|Method|Status|Version|Generated|Reader)${CJK_TITLE_BOUNDARY}`,
  'iu',
)

function cleanParagraph(text: string, maxChars = 420): string {
  const compact = text
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[>\-*+]+\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (compact.length <= maxChars) return compact
  return `${compact.slice(0, maxChars - 1).trimEnd()}…`
}

function extractSectionSummary(markdown: string | null | undefined, maxChars = 420): string | null {
  if (typeof markdown !== 'string' || markdown.trim() === '') return null
  const lines = maskMarkdownLinesInternal(markdown.replace(/^\uFEFF/, ''))
  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').trim()
    if (!SUMMARY_SECTION_RE.test(line)) continue
    const collected: string[] = []
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = (lines[j] ?? '').trim()
      if (/^#{1,3}\s/.test(next)) break
      if (next === '' || next === '---') {
        if (collected.length > 0 && collected.join(' ').length >= 60) break
        continue
      }
      if (/^\|.*\|$/.test(next)) continue
      collected.push(next)
      if (collected.join(' ').length >= maxChars) break
    }
    const candidate = cleanParagraph(collected.join(' '), maxChars)
    if (candidate.length >= 16) return candidate
  }

  let startLine = 0
  if ((lines[0] ?? '').trim() === '---') {
    const endFm = lines.findIndex((l, idx) => idx > 0 && l.trim() === '---')
    if (endFm > 0) startLine = endFm + 1
  }
  const paragraphs: string[] = []
  let current: string[] = []
  for (let i = startLine; i < lines.length; i += 1) {
    const trimmed = (lines[i] ?? '').trim()
    if (trimmed === '' || trimmed === '---') {
      if (current.length > 0) {
        paragraphs.push(current.join(' '))
        current = []
      }
      continue
    }
    if (/^#\s+/.test(trimmed)) continue
    if (/^#{2,6}\s+/.test(trimmed)) {
      if (current.length > 0) {
        paragraphs.push(current.join(' '))
        current = []
      }
      continue
    }
    if (SUMMARY_META_LINE_RE.test(trimmed)) continue
    if (READER_META_LINE_RE.test(trimmed)) continue
    if (/^\|.*\|$/.test(trimmed)) continue
    current.push(trimmed)
    if (current.join(' ').length >= maxChars) {
      paragraphs.push(current.join(' '))
      break
    }
  }
  if (current.length > 0) paragraphs.push(current.join(' '))
  for (const para of paragraphs) {
    const cleaned = cleanParagraph(para, maxChars)
    if (cleaned.length >= 16) return cleaned
  }
  return null
}

/**
 * 提取高信噪比执行摘要（彻底告别 `# Final — drt_xxx` 标题行伪摘要）：
 * 依次尝试 `final/brief-vN.json`、`final/readable-vN.md`、`final/vN.md`、`findings.md` 与兜底文本。
 * @param input - 各候选产物的文本内容及最大输出字符数。
 * @returns 清理后的执行摘要单段文本。
 */
export function extractExecutiveSummary(input: {
  readonly briefText?: string | null
  readonly readableText?: string | null
  readonly finalText?: string | null
  readonly findingsText?: string | null
  readonly fallbackText?: string | null
  readonly maxChars?: number
}): string {
  const maxChars = Math.max(80, input.maxChars ?? 420)
  if (typeof input.briefText === 'string' && input.briefText.trim() !== '') {
    const brief = parseBriefInternal(input.briefText)
    if (brief.ok) {
      const combined = brief.value.thesis.verdict && brief.value.thesis.verdict !== brief.value.thesis.headline
        ? `${brief.value.thesis.headline} — ${brief.value.thesis.verdict}`
        : brief.value.thesis.headline
      return cleanParagraph(combined, maxChars)
    }
  }
  const fromReadable = extractSectionSummary(input.readableText, maxChars)
  if (fromReadable !== null) return fromReadable
  const fromFinal = extractSectionSummary(input.finalText, maxChars)
  if (fromFinal !== null) return fromFinal
  const fromFindings = extractSectionSummary(input.findingsText, maxChars)
  if (fromFindings !== null) return fromFindings
  if (typeof input.fallbackText === 'string' && input.fallbackText.trim() !== '') {
    const cleaned = cleanParagraph(input.fallbackText, maxChars)
    if (cleaned.length > 0) return cleaned
  }
  return 'Research report available.'
}

/**
 * 对外暴露 canonical 的 Markdown 结构遮罩（唯一正本 = `lib/shared/markdown-mask.ts`），
 * 供 mcp 的 outline/section 等外部结构读者复用，禁止另写第二份围栏状态机。
 *
 * @param text - Markdown 原文。
 * @returns 等长遮罩行数组（代码块/HTML 注释行置空）。
 */
export function maskMarkdownLines(text: string): string[] {
  return maskMarkdownLinesInternal(text)
}

/**
 * 从 pack `package.json` 对象派生安装副本必须齐全的相对文件清单（唯一正本 = `lib/shared/pack-manifest.ts`）。
 * @param pkg - pack 清单对象。
 * @returns 去重后的相对文件路径列表。
 */
export function requiredInstalledFilesOf(pkg: Record<string, unknown> | null | undefined): string[] {
  return requiredInstalledFilesOfInternal(pkg)
}

/**
 * 权威 `drt_<slug>` 目录名正则（供 MCP 与宿主发现层单源复用）。
 */
export const DRT_BUNDLE_DIR_RE = /^drt_[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

/**
 * HITL2 选项标签 → 是否构成「批准定稿」（唯一正本 = `lib/review/review-readiness.ts`）。
 * @param label - 用户实际选中的选项标签。
 * @returns 原标签（通过）或 null（不构成批准）。
 */
export function approvalLabelOf(label: string): string | null {
  return approvalLabelOfInternal(label)
}

/**
 * 核验 bundle 内 `review/readiness.json` v3 声明与冻结稿 `final/v<finalRef>.md` 及工作稿 `final.md` 的绑定。
 * @param input - 已解析的声明与 SHA-256 读取回调。
 * @returns 绑定核验结果（ok / reason / detail）。
 */
export function verifyReadinessBundleBinding(input: {
  readonly declaration: DomainReadinessDeclaration
  readonly readSha256: (
    relPath: string,
    skipIfMissing: boolean,
  ) => { readonly targetLabel: string; readonly actualSha256: string | null } | null
  readonly isLegacyUnbound?: boolean
}):
  | { readonly ok: true; readonly status: 'bound' | 'not_applicable' }
  | {
    readonly ok: false
    readonly reason: 'legacy_unbound' | 'final_unreadable' | 'hash_mismatch' | 'version_mismatch'
    readonly detail: string
  } {
  return verifyReadinessBundleBindingInternal(input)
}

/**
 * 从 pack `package.json` 对象派生无头 profile 物化时必须复制与校验内容戳的顶层条目列表。
 * @param pkg - pack 清单对象。
 * @returns 去重并排序的顶层条目列表。
 */
export function requiredPackCopyRootsOf(pkg: Record<string, unknown> | null | undefined): string[] {
  return requiredPackCopyRootsOfInternal(pkg)
}
