/**
 * domain.ts — 深研领域纯数据、判据与投影公开门面（非 Cordis 插件，零 React / 零 Node I/O）。
 *
 * 类型正本住 `./domain-types.ts`，投影实现住宿主侧 `./host/domain-projection.ts`；
 * 本文件仅保持自包含公开类型签名委托导出，确保 `lib/types/domain.d.ts` 只引用 `./domain-types.js`。
 */
export type * from './domain-types.ts'
import type {
  BuiltinMethodEntry,
  DomainArtifactState,
  DomainBriefSummary,
  DomainBundleProgress,
  DomainClaimsAuditSummary,
  DomainCredentialEvaluationResult,
  DomainCredentialFileProbe,
  DomainCredentialValueCheck,
  DomainEffortBand,
  DomainEnvFileProbe,
  DomainEvidenceCardSample,
  DomainEvidenceMatrixSummary,
  DomainEvidenceMeta,
  DomainOutputShape,
  DomainReadinessDeclaration,
  DomainReadinessFinalBindingResult,
  DomainReadinessReading,
  DomainReviewVerdict,
  DomainRunHealth,
  DomainRunHitlKind,
  DomainRunPhase,
  DomainRunTracker,
  DomainRunType,
  DomainSourceFamily,
  DomainSourceRead,
  DomainStrictJsonResult,
  PreferredFinalFiles,
} from './domain-types.ts'
import {
  BUILTIN_METHODS_VALUE,
  buildAudienceOptionMatchersImpl,
  buildDepthOptionMatchersImpl,
  buildLanguageOptionMatchersImpl,
  buildMethodOptionMatchersImpl,
  createRunTrackerImpl,
  decodeClaimsAndVerdictsImpl,
  evaluateRunHealthImpl,
  extractExecutiveSummaryImpl,
  foldEvidenceSummaryImpl,
  normalizeEffortBandImpl,
  parseBriefSummaryImpl,
  projectBundleProgressImpl,
  selectPreferredFinalFilesImpl,
  serializeResearchDefaultsImpl,
} from './host/domain-projection.ts'
import {
  approvalLabelOf as approvalLabelOfInternal,
  parseReadinessDeclaration as parseReadinessInternal,
  readinessOfSources as readinessOfSourcesInternal,
  reviewVerdictOf as reviewVerdictOfInternal,
  runTypeFromQuestionText as runTypeFromQuestionInternal,
  verifyReadinessBundleBinding as verifyReadinessBundleBindingInternal,
  verifyReadinessFinalBinding as verifyReadinessFinalBindingInternal,
} from './lib/review/review-readiness.ts'
import { briefVersionOf as briefVersionInternal } from './lib/run/brief-schema.ts'
import {
  finalVersionOf as finalVersionInternal,
  isEvidenceCardName as isEvidenceCardNameInternal,
  readableVersionOf as readableVersionInternal,
} from './lib/run/bundle.ts'
import { parseEvidenceMeta as parseEvidenceMetaInternal } from './lib/run/evidence-matrix.ts'
import { BASELINE_DISCIPLINES as BASELINE_DISCIPLINES_RAW } from './lib/shared/config-tables.ts'
import {
  CREDENTIALS_FILENAME as CREDENTIALS_FILENAME_RAW,
  credentialValueProblem as credentialValueProblemInternal,
  evaluateCredentialStatus as evaluateCredentialStatusInternal,
  extractEnvValue as extractEnvValueInternal,
} from './lib/shared/credentials-parse.ts'
import {
  duplicateJsonKeyOf as duplicateJsonKeyOfInternal,
  parseStrictJson as parseStrictJsonInternal,
} from './lib/shared/json-strict.ts'
import { maskMarkdownLines as maskMarkdownLinesInternal } from './lib/shared/markdown-mask.ts'
import {
  requiredInstalledFilesOf as requiredInstalledFilesOfInternal,
  requiredPackCopyRootsOf as requiredPackCopyRootsOfInternal,
} from './lib/shared/pack-manifest.ts'
import { satisfiesVersion as satisfiesVersionInternal } from './lib/shared/version-range.ts'
import {
  DEFAULTS_FILE as DEFAULTS_FILE_RAW,
  EFFORT_BANDS as EFFORT_BANDS_RAW,
  OUTPUT_SHAPES as OUTPUT_SHAPES_RAW,
  SOURCE_FAMILIES as SOURCE_FAMILIES_RAW,
} from './lib/workspace/research-defaults.ts'

/** DSH 存储凭据文件名（唯一字面量）。 */
export const CREDENTIALS_FILENAME: string = CREDENTIALS_FILENAME_RAW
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
/** 内置研究方法目录。 */
export const BUILTIN_METHODS: readonly BuiltinMethodEntry[] = BUILTIN_METHODS_VALUE
/** 权威 `drt_<slug>` 目录名正则。 */
export const DRT_BUNDLE_DIR_RE = /^drt_[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

/** 从 `.env` 文本读取指定键首个非空值。 */
export const extractEnvValue = (text: string, key: string): string | null => extractEnvValueInternal(text, key)
/** 严格校验 `.credentials.yaml` 并提取指定键。 */
export const credentialValueProblem = (text: string, key: string): DomainCredentialValueCheck => credentialValueProblemInternal(text, key)
/** 判定 `DEEPSEEK_API_KEY` 是否可用（绝不返回密钥值）。 */
export const evaluateCredentialStatus = (input: {
  readonly key?: string
  readonly credentialsPath: string
  readonly credentialsFile: DomainCredentialFileProbe
  readonly envValue?: string | undefined
  readonly platform: string
  readonly envFiles: readonly DomainEnvFileProbe[]
}): DomainCredentialEvaluationResult => evaluateCredentialStatusInternal(input)
/** 扫描 JSON 是否存在重复键。 */
export const duplicateJsonKeyOf = (text: string): string | null => duplicateJsonKeyOfInternal(text)
/** 剥除 BOM 并拒绝重复键的严格 JSON 解析。 */
export const parseStrictJson = (text: string): DomainStrictJsonResult => parseStrictJsonInternal(text)
/** 判断版本号是否满足 SemVer 子集约束。 */
export const satisfiesVersion = (version: string, range: string): boolean => satisfiesVersionInternal(version, range)
/** 将方法偏好展开为 HITL1 选项匹配正则序列。 */
export const buildMethodOptionMatchers = (preference: string): readonly RegExp[] => buildMethodOptionMatchersImpl(preference)
/** 规范化外部 `depth` 偏好为研究投入档。 */
export const normalizeEffortBand = (depth: string | undefined): DomainEffortBand | undefined => normalizeEffortBandImpl(depth)
/** 将深度偏好展开为中英双语匹配正则。 */
export const buildDepthOptionMatchers = (depth: string): readonly RegExp[] => buildDepthOptionMatchersImpl(depth)
/** 将语言偏好展开为中英双语匹配正则。 */
export const buildLanguageOptionMatchers = (language: string): readonly RegExp[] => buildLanguageOptionMatchersImpl(language)
/** 将目标读者偏好展开为中英双语匹配正则。 */
export const buildAudienceOptionMatchers = (audience: string): readonly RegExp[] => buildAudienceOptionMatchersImpl(audience)
/** 按 `research-defaults.json` 规范序列化开题默认。 */
export const serializeResearchDefaults = (input: {
  readonly effort?: DomainEffortBand
  readonly audience?: string
  readonly shape?: DomainOutputShape
  readonly updatedAt?: string
}): string | null => serializeResearchDefaultsImpl(input)
/** 严格解析 `review/readiness.json` 声明。 */
export const parseReadinessDeclaration = (
  text: string,
): { readonly ok: true; readonly value: DomainReadinessDeclaration } | { readonly ok: false; readonly detail: string } =>
  parseReadinessInternal(text)
/** 核验 `review/readiness.json` PASS 声明与终稿 SHA-256 绑定。 */
export const verifyReadinessFinalBinding = (input: {
  readonly declaration: DomainReadinessDeclaration
  readonly actualFinalSha256: string | null | undefined
  readonly targetLabel?: string
  readonly targetVersion?: number | null
}): DomainReadinessFinalBindingResult => verifyReadinessFinalBindingInternal(input)
/** 联合 `review.md` 与 `review/readiness.json` 裁定终局 readiness。 */
export const readinessOfSources = (input: {
  readonly reviewText: string | null | undefined
  readonly declarationText: string | null | undefined
  readonly hasReviewDir: boolean
  readonly actualReviewSha256?: string | null | undefined
}): DomainReadinessReading => readinessOfSourcesInternal(input)
/** 将 readiness 读数折叠为五态审查裁决。 */
export const reviewVerdictOf = (
  reading: DomainReadinessReading,
  states?: { readonly review?: DomainArtifactState; readonly readiness?: DomainArtifactState },
): DomainReviewVerdict => reviewVerdictOfInternal(reading, states)
/** 从 `question.md` 解析研究类型。 */
export const runTypeFromQuestionText = (questionText: string | null | undefined): DomainRunType =>
  runTypeFromQuestionInternal(questionText)
/** 解码 `claims.json` 与 `verdicts-rN.json` 核查摘要。 */
export const decodeClaimsAndVerdicts = (input: {
  readonly claimsText: string | null | undefined
  readonly verdictsTexts: readonly string[]
}): DomainClaimsAuditSummary => decodeClaimsAndVerdictsImpl(input)
/** 解析单张 `evidence/*.md` 的 frontmatter。 */
export const parseEvidenceMeta = (filename: string, raw: string | null | undefined): DomainEvidenceMeta | null =>
  parseEvidenceMetaInternal(filename, raw)
/** 判断是否为证据卡文件名。 */
export const isEvidenceCardName = (name: string): boolean => isEvidenceCardNameInternal(name)
/** 汇总证据质量与信源分层统计。 */
export const foldEvidenceSummary = (input: {
  readonly topicsState: DomainArtifactState
  readonly topicsText: string | null
  readonly evidenceState: DomainSourceRead
  readonly cards: readonly DomainEvidenceCardSample[]
}): DomainEvidenceMatrixSummary => foldEvidenceSummaryImpl(input)
/** 严格解码 `final/brief(-vN).json` 摘要。 */
export const parseBriefSummary = (
  rawText: string,
): { readonly ok: true; readonly value: DomainBriefSummary } | { readonly ok: false; readonly error: string } =>
  parseBriefSummaryImpl(rawText)
/** 解析审计版终稿版本号。 */
export const finalVersionOf = (name: string): number | null => finalVersionInternal(name)
/** 解析读者版终稿版本号。 */
export const readableVersionOf = (name: string): number | null => readableVersionInternal(name)
/** 解析简报版本号。 */
export const briefVersionOf = (name: string): number | null => briefVersionInternal(name)
/** 按数值版本挑选权威终稿相对路径集合。 */
export const selectPreferredFinalFiles = (
  finalDirFiles: readonly string[],
  hasRootFinalMd: boolean,
): PreferredFinalFiles => selectPreferredFinalFilesImpl(finalDirFiles, hasRootFinalMd)
/** 创建会话态势投影与健康跟踪器。 */
export const createRunTracker = (header?: {
  readonly createdAt?: number
  readonly cwd?: string
}): DomainRunTracker => createRunTrackerImpl(header)
/** 纯事件流健康评估。 */
export const evaluateRunHealth = (events: readonly unknown[], now?: number): DomainRunHealth =>
  evaluateRunHealthImpl(events, now)
/** 根据盘面产物与实时投影折算细粒度研究阶段。 */
export const projectBundleProgress = (input: {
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
}): DomainBundleProgress => projectBundleProgressImpl(input)
/** 提取高信噪比执行摘要。 */
export const extractExecutiveSummary = (input: {
  readonly briefText?: string | null
  readonly readableText?: string | null
  readonly finalText?: string | null
  readonly findingsText?: string | null
  readonly fallbackText?: string | null
  readonly maxChars?: number
}): string => extractExecutiveSummaryImpl(input)
/** Markdown 结构遮罩（代码块/HTML 注释置空）。 */
export const maskMarkdownLines = (text: string): string[] => maskMarkdownLinesInternal(text)
/** 派生安装副本必需文件清单。 */
export const requiredInstalledFilesOf = (pkg: Record<string, unknown> | null | undefined): string[] =>
  requiredInstalledFilesOfInternal(pkg)
/** 判定 HITL2 选项标签是否构成批准定稿。 */
export const approvalLabelOf = (label: string): string | null => approvalLabelOfInternal(label)
/** 核验 v3 `review/readiness.json` 与终稿绑定。 */
export const verifyReadinessBundleBinding = (input: {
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
  } => verifyReadinessBundleBindingInternal(input)
/** 派生无头 profile 物化必需顶层条目列表。 */
export const requiredPackCopyRootsOf = (pkg: Record<string, unknown> | null | undefined): string[] =>
  requiredPackCopyRootsOfInternal(pkg)
