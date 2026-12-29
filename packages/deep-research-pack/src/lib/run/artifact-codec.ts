/**
 * artifact-codec.ts —— 11 类研究工件的统一校验注册表（ArtifactCodec 深模块，shared 面）。
 *
 * 将原本散落在 `guards/policy.ts#inspectWrittenArtifact` 的 11 路 `if` 分支收敛为单一声明式注册表，
 * 保持匹配优先级与 `[guard:...]` 提示文本字节级一致；各工件底层解析器继续复用既有单源 Schema。
 */
import { hasBodyText, isEvidenceCardName } from './run-bundle.ts'
import { decodeClaims } from './claims-verdicts.ts'
import { parseEvidenceMeta } from './evidence-matrix.ts'
import { parseBriefDocument } from './brief-schema.ts'
import { validateProtocol } from './protocol-schema.ts'
import { validateVerdictsFile } from './verdicts-schema.ts'
import { validateReadableDocument } from './readable-schema.ts'
import { parseTopicsReport } from './topics-schema.ts'
import { validatePlanDocument } from '../plan/plan-validate.ts'
import { parseStrictJson } from '../shared/json-strict.ts'
import { maskMarkdownLines } from '../shared/markdown-mask.ts'
import { parseReadinessDeclaration } from '../review/review-readiness.ts'

/** 受统一注册表纳管的 11 类研究工件 ID 闭集。 */
export type ArtifactCodecId =
  | 'evidence-card'
  | 'leads'
  | 'findings'
  | 'claims'
  | 'protocol'
  | 'verdicts'
  | 'readable'
  | 'topics'
  | 'plan'
  | 'readiness'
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

const GAP_ENUM = new Set(['supported', 'needs_search', 'contradicted', 'insufficient'])
const EVIDENCE_RE = /(?:^|\/)evidence\/([^/]+\.md)$/i
const LEADS_RE = /(?:^|\/)leads\.md$/i
const FINDINGS_RE = /(?:^|\/)findings\.md$/i
const CLAIMS_RE = /(?:^|\/)review\/claims\.json$/i
const PROTOCOL_RE = /(?:^|\/)drt_[^/]+\/protocol\.json$/i
const READINESS_RE = /(?:^|\/)drt_[^/]+\/review\/readiness\.json$/i
const VERDICTS_RE = /(?:^|\/)review\/verdicts-r([1-9]\d*)\.json$/i
const READABLE_RE = /(?:^|\/)final\/(readable(?:-v([1-9]\d*))?\.md)$/i
const TOPICS_RE = /(?:^|\/)topics\.md$/i
const PLAN_RE = /(?:^|\/)plan\.md$/i
const BRIEF_RE = /(?:^|\/)final\/brief(?:-v[1-9]\d{0,5})?\.json$/i

const OK_RESULT: ArtifactValidationResult = { ok: true, issues: [], message: null }

function failResult(message: string, issues: readonly string[] = [message]): ArtifactValidationResult {
  return { ok: false, issues, message }
}

/**
 * 校验 `leads.md` 方向单元结构与状态词白名单。
 * @param content - `leads.md` 文本内容。
 * @returns 问题列表；为空表示通过。
 */
export function validateLeadsDocument(content: string): readonly string[] {
  const lines = content.split(/\r?\n/)
  const hasHeading = lines.some(l => /^#{2,3}\s+/.test(l))
  const problems: string[] = []
  if (!hasHeading) problems.push('缺 ## / ### 方向单元标题')
  if (/^\s*-\s*状态[:：]\s*\*{0,2}建议深挖/m.test(content)) {
    problems.push('状态词漂移为「建议深挖」（白名单词必须是「建议挖深」或「已排除（原因）」）')
  } else if (!/^\s*-\s*状态[:：]\s*\*{0,2}(?:建议挖深|已排除)/m.test(content)) {
    problems.push('缺合法 `- 状态: 建议挖深 | 已排除（原因）` 行')
  }
  if (/^\s*-\s*状态[:：]\s*\*{0,2}建议挖深/m.test(content)) {
    if (!/^\s*-\s*支持来源[:：]/m.test(content)) problems.push('缺 `- 支持来源:`（须带 A–D 分级）')
    if (!/^\s*-\s*关键线索[:：]/m.test(content)) problems.push('缺 `- 关键线索:`')
    if (!/^\s*-\s*建议\s*owner[:：]/m.test(content)) problems.push('缺 `- 建议 owner:`')
  }
  return problems
}

/**
 * 校验 `findings.md` 结论小节、`gap` 枚举与支撑证据完整路径（按 F<n> 块逐块校验；非 `supported` 允许 `- 支撑证据: 无`）。
 * @param content - `findings.md` 文本内容。
 * @returns 问题列表；为空表示通过。
 */
export function validateFindingsDocument(content: string): readonly string[] {
  const maskedLines = maskMarkdownLines(content)
  const headingIndices: number[] = []
  for (let i = 0; i < maskedLines.length; i += 1) {
    if (/^#{2,3}\s+F\d+\s*[:：]/.test(maskedLines[i] ?? '')) headingIndices.push(i)
  }
  if (headingIndices.length === 0) {
    const problems = ['缺 `## F<n>:` 结论小节头']
    const topGapMatches = [...maskedLines.join('\n').matchAll(/^\s*-\s*gap\s*[:：]\s*(\S+)/gm)]
      .map(m => m[1])
      .filter((g): g is string => g !== undefined)
    if (topGapMatches.length === 0) problems.push('缺 `- gap:` 字段')
    else if (topGapMatches.some(g => !GAP_ENUM.has(g))) {
      problems.push('`- gap:` 仅允许 supported | needs_search | contradicted | insufficient')
    }
    return problems
  }
  const problems: string[] = []
  for (let idx = 0; idx < headingIndices.length; idx += 1) {
    const start = headingIndices[idx] ?? 0
    let end = maskedLines.length
    for (let j = start + 1; j < maskedLines.length; j += 1) {
      if (/^#{2,3}\s+/.test(maskedLines[j] ?? '')) { end = j; break }
    }
    const blockLines = maskedLines.slice(start, end)
    const blockText = blockLines.join('\n')
    const headId = /^#{2,3}\s+(F\d+)\s*[:：]/.exec(blockLines[0] ?? '')?.[1] ?? `F#${idx + 1}`
    const gapMatch = /^\s*-\s*gap\s*[:：]\s*(\S+)/m.exec(blockText)
    const gap = gapMatch?.[1]
    if (gap === undefined) {
      problems.push(`${headId} 缺 \`- gap:\` 字段`)
    } else if (!GAP_ENUM.has(gap)) {
      problems.push(`${headId} 的 \`- gap:\` 仅允许 supported | needs_search | contradicted | insufficient`)
    }
    const evidenceMatch = /^\s*-\s*支撑证据\s*[:：]\s*(.*)$/m.exec(blockText)
    const evidenceVal = (evidenceMatch?.[1] ?? '').trim()
    const hasEvidencePath = /evidence\/[^\s/]+\.md/i.test(evidenceVal)
    const isExplicitEmpty = evidenceVal === '' || /^(?:无|none|—|-)$/i.test(evidenceVal)
    if (gap === 'supported') {
      if (!hasEvidencePath) {
        problems.push(`${headId} 判 \`gap: supported\` 时 \`- 支撑证据:\` 必须写完整 \`evidence/<id>.md\` 路径（禁止 bare shorthand）`)
      }
    } else if (!isExplicitEmpty && !hasEvidencePath) {
      problems.push(`${headId} 的 \`- 支撑证据:\` 必须写完整 \`evidence/<id>.md\` 路径或「无」（禁止 bare shorthand）`)
    }
  }
  return problems
}

/** 11 类工件校验注册表（顺序即匹配优先级）。 */
export const ARTIFACT_CODECS: readonly ArtifactCodecSpec[] = [
  {
    id: 'evidence-card',
    tag: 'evidence-format',
    match: (norm) => {
      const m = EVIDENCE_RE.exec(norm)
      return m?.[1] !== undefined && isEvidenceCardName(m[1]) ? m : null
    },
    validate: (content, match) => {
      const filename = match[1] ?? ''
      const meta = parseEvidenceMeta(filename, content)
      const problems: string[] = []
      if (meta === null) {
        problems.push('缺少 YAML frontmatter 头部')
      } else {
        if (meta.sourceUrl === null) problems.push('source_url')
        if (meta.retrievedAt === null) problems.push('retrieved_at')
        if (meta.quality === 'unknown') problems.push('quality(A-D)')
        if (meta.foundBy === null) problems.push('found_by')
        if (meta.supports.length === 0) problems.push('supports')
        if (meta.sourceTier === 'unknown') problems.push('source_tier(primary|secondary|tertiary|weak)')
        if (meta.publisher === null) problems.push('publisher')
        if (meta.lens === null) problems.push('lens')
      }
      if (!/^#{2,3}\s*原文摘录/m.test(content)) problems.push('「## 原文摘录」小节')
      if (!/^#{2,3}\s*解读/m.test(content)) problems.push('「## 解读」小节')
      if (!hasBodyText(content)) problems.push('实质正文内容')
      if (problems.length === 0) return OK_RESULT
      return failResult(
        `[guard:evidence-format] 刚写入的 ${filename} 不符合八字段证据卡契约，缺项：${problems.join('、')}。请立即按 content/templates/run/evidence-entry.md 用 edit 补齐，避免后续 Critic/审计退回。`,
        problems,
      )
    },
  },
  {
    id: 'leads',
    tag: 'leads-format',
    match: norm => LEADS_RE.exec(norm),
    validate: (content) => {
      const problems = validateLeadsDocument(content)
      if (problems.length === 0) return OK_RESULT
      return failResult(
        `[guard:leads-format] leads.md 结构存在偏离：${problems.join('；')}。请调用 leads_commit_index 重建（或按 content/templates/run/leads.md 修正）。`,
        problems,
      )
    },
  },
  {
    id: 'findings',
    tag: 'findings-format',
    match: norm => FINDINGS_RE.exec(norm),
    validate: (content) => {
      const problems = validateFindingsDocument(content)
      if (problems.length === 0) return OK_RESULT
      return failResult(
        `[guard:findings-format] findings.md 格式不符合契约：${problems.join('；')}。请调用 findings_commit_index 重建（或按 content/templates/run/findings.md 修正）。`,
        problems,
      )
    },
  },
  {
    id: 'claims',
    tag: 'claims-schema',
    match: norm => CLAIMS_RE.exec(norm),
    validate: (content) => {
      const strict = parseStrictJson(content)
      if (!strict.ok) {
        return failResult(
          strict.reason === 'duplicate_key'
            ? `[guard:claims-schema] review/claims.json 含重复键（${strict.detail}）；请去重后用 claims_submit 重建（模板 content/templates/run/claims.json）。`
            : '[guard:claims-schema] review/claims.json 不是合法 JSON；请用 claims_submit 重建合法 JSON 对象（模板 content/templates/run/claims.json）。',
          [strict.reason],
        )
      }
      const decoded = decodeClaims(strict.value)
      if (!decoded.ok) {
        return failResult(
          `[guard:claims-schema] review/claims.json 校验失败（${decoded.detail}）；请用 claims_submit 补齐字段（模板 content/templates/run/claims.json）。`,
          [decoded.detail],
        )
      }
      if (decoded.value.version !== 2 || decoded.value.finalRef === null || decoded.value.claims.length === 0) {
        return failResult(
          '[guard:claims-schema] review/claims.json 须设 version=2、整数 finalRef 且 claims 数组非空。',
        )
      }
      const noEvidence = decoded.value.claims.filter(c => c.evidence.length === 0).map(c => c.id)
      if (noEvidence.length > 0) {
        return failResult(
          `[guard:claims-schema] review/claims.json 中 ${noEvidence.join(', ')} 缺 evidence/*.md 引用路径；请补齐后再派发 Critic。`,
          noEvidence,
        )
      }
      return OK_RESULT
    },
  },
  {
    id: 'protocol',
    tag: 'protocol-schema',
    match: norm => PROTOCOL_RE.exec(norm),
    validate: (content) => {
      const strict = parseStrictJson(content)
      if (!strict.ok) {
        return failResult(
          strict.reason === 'duplicate_key'
            ? `[guard:protocol-schema] protocol.json 含重复键（${strict.detail}）；请去重后按 content/templates/run/protocol.json 重写。`
            : '[guard:protocol-schema] protocol.json 不是合法 JSON；请按 content/templates/run/protocol.json 补齐字段后重写。',
          [strict.reason],
        )
      }
      const redFindings = validateProtocol(strict.value, null).filter(f => f.level === 'red')
      if (redFindings.length === 0) return OK_RESULT
      const issues = redFindings.slice(0, 6).map(f => f.message)
      return failResult(
        `[guard:protocol-schema] protocol.json 校验失败（${issues.join('；')}）；请按 content/templates/run/protocol.json 修齐字段。`,
        issues,
      )
    },
  },
  {
    id: 'verdicts',
    tag: 'verdicts-schema',
    match: norm => VERDICTS_RE.exec(norm),
    validate: (content, match) => {
      const expectedRound = Number(match[1])
      const problems = validateVerdictsFile(content, expectedRound)
      if (problems.length === 0) return OK_RESULT
      const issues = problems.slice(0, 6).map(p => p.detail)
      return failResult(
        `[guard:verdicts-schema] review/verdicts-r${expectedRound}.json 校验失败（${issues.join('；')}）；请按 content/templates/run/verdicts.json 修齐结构与 raw 投影。`,
        issues,
      )
    },
  },
  {
    id: 'readable',
    tag: 'readable-format',
    match: norm => READABLE_RE.exec(norm),
    validate: (content, match) => {
      const fileBase = match[1] ?? ''
      const ver = match[2]
      const expectedCanonical = ver !== undefined ? `final/v${ver}.md` : 'final.md'
      const checked = validateReadableDocument(content, { rel: `final/${fileBase}`, expectedCanonical })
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
    id: 'readiness',
    tag: 'readiness-schema',
    match: norm => READINESS_RE.exec(norm),
    validate: (content) => {
      const decoded = parseReadinessDeclaration(content)
      if (decoded.ok) return OK_RESULT
      return failResult(
        `[guard:readiness-schema] ${decoded.detail}；请改由 Critic 调用 review_submit_readiness 提交合法 v3 readiness.json。`,
        [decoded.detail],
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
        `[guard:brief-schema] 视觉简报 JSON 校验失败（${parsed.error}）；请按 reader-final skill 中的 brief.json Schema 修齐必填字段。`,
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
