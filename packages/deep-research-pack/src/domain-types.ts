/**
 * domain-types.ts — 深研公开领域类型契约（零运行时依赖、零 React / Node I/O）。
 *
 * 与 `domain.ts` 共同构成 `dsh-deep-research-pack/domain` 的自包含公开类型闭包，
 * 严禁引入 `zod`、`yaml` 或任何宿主内部模块。
 */

/** `.credentials.yaml` 键校验结果。 */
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

/** 严格 JSON 解析结果。 */
export type DomainStrictJsonResult =
  | { readonly ok: true; readonly value: unknown; readonly source: string }
  | { readonly ok: false; readonly reason: 'duplicate_key' | 'syntax'; readonly detail: string }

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

/** 盘面进度投影输入参数。 */
export interface DomainBundleProgressInput {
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
}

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

/** 运行期 effective quick 的审查/claim 义务（从 approved protocol.gates 单源派生）。 */
export interface DomainEffectiveReviewPolicy {
  readonly criticReview: boolean
  readonly claimPolicy: 'none' | 'claims' | 'full'
  readonly reviewExempt: boolean
}

/** 运行期有效快答/审查策略判定结果：quick 是 run type；是否免审由 review.reviewExempt 表达。 */
export interface DomainEffectiveRunPolicy {
  readonly isQuick: boolean
  /** 仅有效 quick（含历史无 protocol quick）有值；非 quick / conflict 为 null。 */
  readonly review: DomainEffectiveReviewPolicy | null
  readonly conflict: { readonly code: 'protocol_conflict'; readonly detail: string } | null
}

/** 轻量无外部类型泄露的会话投影状态容器。 */
export interface DomainRunTracker {
  push(event: unknown): DomainRunProjection
  view(): DomainRunProjection
  health(now?: number): DomainRunHealth
}
