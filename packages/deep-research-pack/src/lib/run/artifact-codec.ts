/**
 * artifact-codec.ts —— 4 类允许裸写的研究工件统一校验注册表（ArtifactCodec 深模块，shared 面）。
 *
 * Wave E2 真删重复写后正则警察：`evidence/*.md`、`leads.md`、`findings.md` 已在执行前硬封禁裸写并改由
 * `evidence_write_card` / `leads_commit_index` / `findings_commit_index` 严格校验落盘；
 * 本表仅保留仍允许通用写工具写入的 4 类工作工件（`readable` / `topics` / `plan` / `brief`）。
 */
import { validateFindingsDocument } from './findings-schema.ts'
import { validateLeadsDocument } from './leads-schema.ts'
import { parseBriefDocument } from './brief-schema.ts'
import { validateReadableDocument } from './readable-schema.ts'
import { parseTopicsReport } from './topics-schema.ts'
import { validatePlanDocument } from '../plan/plan-validate.ts'

export { validateFindingsDocument, validateLeadsDocument }

/** 受统一注册表纳管的 4 类允许裸写研究工件 ID 闭集。 */
export type ArtifactCodecId =
  | 'readable'
  | 'topics'
  | 'plan'
  | 'brief'

/** 校验上下文（由宿主或测试注入包级角色集合）。 */
export interface ArtifactCodecContext {
  /** 允许在 `plan.md` 中出现的角色 preset ID 集合。 */
  readonly roles: ReadonlySet<string>
}

/** 单个工件校验的结构化结果。 */
export interface ArtifactValidationResult {
  readonly ok: boolean
  readonly issues: readonly string[]
  readonly message: string | null
}

/** 单个工件编解码校验规格。 */
export interface ArtifactCodecSpec {
  readonly id: ArtifactCodecId
  readonly tag: string
  readonly match: (normalizedPath: string) => RegExpExecArray | null
  readonly validate: (content: string, match: RegExpExecArray, ctx: ArtifactCodecContext) => ArtifactValidationResult
}

/** `inspectRunArtifact` 的命中记录。 */
export interface ArtifactInspection {
  readonly codecId: ArtifactCodecId
  readonly tag: string
  readonly result: ArtifactValidationResult
}

const READABLE_RE = /(?:^|\/)final\/(readable\.md)$/i
const TOPICS_RE = /(?:^|\/)topics\.md$/i
const PLAN_RE = /(?:^|\/)plan\.md$/i
const BRIEF_RE = /(?:^|\/)final\/brief\.json$/i

const OK_RESULT: ArtifactValidationResult = { ok: true, issues: [], message: null }

function failResult(message: string, issues: readonly string[] = [message]): ArtifactValidationResult {
  return { ok: false, issues, message }
}

/** 4 类允许裸写工件的校验注册表（顺序即匹配优先级）。 */
export const ARTIFACT_CODECS: readonly ArtifactCodecSpec[] = [
  {
    id: 'readable',
    tag: 'readable-format',
    match: norm => READABLE_RE.exec(norm),
    validate: (content, match) => {
      const fileBase = match[1] ?? 'readable.md'
      const checked = validateReadableDocument(content, { rel: `final/${fileBase}`, expectedCanonical: 'final.md' })
      if (checked.problems.length === 0) return OK_RESULT
      const issues = checked.problems.slice(0, 6)
      return failResult(
        `[guard:readable-format] 读者版 ${fileBase} 未通过门 C 校验（${issues.join('；')}）；请按 reader-final skill 修正。`,
        issues,
      )
    },
  },
  {
    id: 'topics',
    tag: 'topics-format',
    match: norm => TOPICS_RE.exec(norm),
    validate: (content) => {
      const report = parseTopicsReport(content)
      const problems = report.topics.size === 0
        ? ['topics.md 未解析出任何 `## T<n>` 主题节']
        : report.issues
      if (problems.length === 0) return OK_RESULT
      const issues = problems.slice(0, 6)
      return failResult(
        `[guard:topics-format] topics.md 结构/字段校验失败（${issues.join('；')}）；请按 content/templates/run/topics.md 用 edit 修正。`,
        issues,
      )
    },
  },
  {
    id: 'plan',
    tag: 'plan-format',
    match: norm => PLAN_RE.exec(norm),
    validate: (content, _match, ctx) => {
      const checked = validatePlanDocument(content, { roles: ctx.roles })
      if (checked.issues.length === 0) return OK_RESULT
      const issues = checked.issues.slice(0, 6)
      return failResult(
        `[guard:plan-format] plan.md 执行图校验失败（${issues.join('；')}）；请按 content/templates/run/plan.md 用 edit 修正。`,
        issues,
      )
    },
  },
  {
    id: 'brief',
    tag: 'brief-schema',
    match: norm => BRIEF_RE.exec(norm),
    validate: (content) => {
      const parsed = parseBriefDocument(content.charCodeAt(0) === 0xfeff ? content.slice(1) : content)
      if (parsed.ok) return OK_RESULT
      return failResult(
        `[guard:brief-schema] 视觉简报 JSON 校验失败（${parsed.error}）；请对照 content/templates/run/ 与 brief-schema 必填字段修齐。`,
        [parsed.error],
      )
    },
  },
]

/**
 * 按注册表顺序匹配归一化路径并执行对应工件校验。
 * @param normalizedPath - 已归一化的相对路径。
 * @param content - 工件全文。
 * @param ctx - 校验上下文（含允许的 preset roles）。
 * @returns 命中编解码器时的校验结果；未命中任何已知工件时返回 `null`。
 */
export function inspectRunArtifact(
  normalizedPath: string,
  content: string,
  ctx: ArtifactCodecContext,
): ArtifactInspection | null {
  for (const codec of ARTIFACT_CODECS) {
    const match = codec.match(normalizedPath)
    if (match === null) continue
    return {
      codecId: codec.id,
      tag: codec.tag,
      result: codec.validate(content, match, ctx),
    }
  }
  return null
}

/**
 * 格式化写后即时纠偏提示（兼容 `guards/policy.ts#inspectWrittenArtifact` 既有契约）。
 * @param normalizedPath - 已归一化的相对路径。
 * @param content - 工件全文。
 * @param ctx - 校验上下文（含允许的 preset roles）。
 * @returns 失败时的 `[guard:...]` 纠偏文案；通过或未命中时返回 `null`。
 */
export function formatArtifactGuardHint(
  normalizedPath: string,
  content: string,
  ctx: ArtifactCodecContext,
): string | null {
  return inspectRunArtifact(normalizedPath, content, ctx)?.result.message ?? null
}
