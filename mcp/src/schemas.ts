/**
 * schemas.ts — V2 MCP 工具输入/输出单一事实源（Zod 4 强校验 + 自动派生纯 DSH-PTC 合法子集 Wire JSON Schema）。
 *
 * 设计保障（D1/N16/C4.2）：
 *   1. 所有 5 个工具的输入与输出均以 Zod 4 Schema 为唯一正本，`zodToDshWireSchema()` 自动将其规约为
 *      `vendor/dsh` `assertSupportedJsonSchema` 8+4 白名单子集（零手抄双份漂移）：
 *      - 顶层一律为扁平 `{ type: 'object', properties: {...}, required?: [...], additionalProperties: false }`（零根级 `oneOf`）；
 *      - 剥离 `$schema`、`minLength`/`maxLength`/`minimum`/`maximum` 等超集约束；
 *      - 将 `type: [T, 'null']` 与 `anyOf` 统一规约为 `{ oneOf: [...] }` 且注解留在外层；
 *   2. 运行时参数校验继续由 Zod 4（含 `.superRefine()`）把守；
 *   3. 内置方法名说明动态派生自 `dsh-deep-research-pack/domain` 的 `BUILTIN_METHODS`（零影子列表）。
 */
import { fromJsonSchema, type JsonSchemaType } from '@modelcontextprotocol/server'
import { BUILTIN_METHODS } from 'dsh-deep-research-pack/domain'
import { z } from 'zod'

/** 动态生成的内置研究方法说明（直读包内单一事实源）。 */
export const BUILTIN_METHODS_HINT: string = BUILTIN_METHODS
  .map(m => `${m.id} (${m.name}: ${m.summary})`)
  .join('; ')

/** `StandardSchemaWithJSON` 最小兼容接口（供 `McpServer.registerTool` 自动推导 `args` 类型）。 */
export interface DshWireStandardSchema<TOutput> {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    readonly types?: {
      readonly input: TOutput
      readonly output: TOutput
    }
    readonly validate: (value: unknown) =>
      | { readonly value: TOutput }
      | { readonly issues: ReadonlyArray<{ readonly message: string; readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> }> }
    readonly jsonSchema: {
      readonly input: (options: { readonly target: string }) => Record<string, unknown>
      readonly output: (options: { readonly target: string }) => Record<string, unknown>
    }
  }
}

const DSH_ANNOTATIONS = ['description', 'title', 'default', 'examples'] as const
const DSH_ANNOTATION_SET: ReadonlySet<string> = new Set(DSH_ANNOTATIONS)

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function copyAnnotations(src: Record<string, unknown>, dst: Record<string, unknown>): void {
  for (const key of DSH_ANNOTATIONS) {
    if (src[key] !== undefined) dst[key] = src[key]
  }
}

function normalizeToDshSchemaNode(raw: unknown): Record<string, unknown> {
  if (!isPlainRecord(raw)) return {}
  const out: Record<string, unknown> = {}
  copyAnnotations(raw, out)

  // 1. 规约 anyOf / oneOf（Zod 4 nullable 常吐出 anyOf: [T, { type: 'null' }]）
  const rawUnion = Array.isArray(raw.oneOf) ? raw.oneOf : (Array.isArray(raw.anyOf) ? raw.anyOf : null)
  if (rawUnion !== null) {
    out.oneOf = rawUnion.map(normalizeToDshSchemaNode)
    return out
  }

  // 2. 规约 type: ['string', 'null'] 联合数组形式为 oneOf
  if (Array.isArray(raw.type)) {
    const rest: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(raw)) {
      if (k === 'type' || DSH_ANNOTATION_SET.has(k)) continue
      rest[k] = v
    }
    out.oneOf = raw.type
      .filter((t): t is string => typeof t === 'string')
      .map(t => (t === 'null' ? { type: 'null' } : normalizeToDshSchemaNode({ ...rest, type: t })))
    return out
  }

  if (typeof raw.type === 'string') out.type = raw.type
  if (raw.const !== undefined) out.const = raw.const
  if (Array.isArray(raw.enum)) out.enum = raw.enum
  if (raw.type === 'object' || isPlainRecord(raw.properties)) {
    if (isPlainRecord(raw.properties)) {
      const props: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(raw.properties)) {
        props[k] = normalizeToDshSchemaNode(v)
      }
      out.properties = props
    }
    if (Array.isArray(raw.required) && raw.required.length > 0) {
      out.required = raw.required.filter((item): item is string => typeof item === 'string')
    }
    if (typeof raw.additionalProperties === 'boolean') {
      out.additionalProperties = raw.additionalProperties
    }
  }
  if (raw.items !== undefined) {
    out.items = normalizeToDshSchemaNode(raw.items)
  }
  return out
}

/**
 * 将任意 Zod 4 Schema 自动投影为严格满足 `vendor/dsh` `assertSupportedJsonSchema` 的 8+4 白名单 JSON Schema。
 */
export function zodToDshWireSchema(zodSchema: z.ZodType): JsonSchemaType {
  const rawJson = z.toJSONSchema(zodSchema)
  return normalizeToDshSchemaNode(rawJson)
}

/** 将 Zod 4 运行时校验器包装为线协议输出干净 DSH 合法子集 JSON Schema 的 StandardSchema。 */
export function wrapDshInputSchema<TSchema extends z.ZodType>(
  zodSchema: TSchema,
  wireJsonSchema: Readonly<Record<string, unknown>> = zodToDshWireSchema(zodSchema),
): DshWireStandardSchema<z.infer<TSchema>> {
  const clone = (): Record<string, unknown> => JSON.parse(JSON.stringify(wireJsonSchema)) as Record<string, unknown>
  return {
    '~standard': {
      version: 1,
      vendor: 'dsh-deep-research-mcp',
      validate(value: unknown) {
        const parsed = zodSchema.safeParse(value)
        if (parsed.success) return { value: parsed.data }
        return {
          issues: parsed.error.issues.map(issue => ({
            message: issue.message,
            path: issue.path,
          })),
        }
      },
      jsonSchema: {
        input: clone,
        output: clone,
      },
    },
  }
}

/** 构造经 `@modelcontextprotocol/server` `fromJsonSchema` 包装的纯 DSH 合法子集输出 Schema。 */
export function buildDshOutputSchema(wireJsonSchema: JsonSchemaType): ReturnType<typeof fromJsonSchema> {
  return fromJsonSchema(wireJsonSchema)
}

// ── 1. 共享枚举 Zod 正本 ─────────────────────────────────────────────────────

export const JobStatusSchema = z.enum([
  'queued',
  'running',
  'suspended_waiting_caller',
  'delivered',
  'partial_unverified',
  'failed',
  'aborted',
])

export const HitlModeSchema = z.enum(['auto_all', 'auto_hitl1_only', 'interactive_bridge'])

export const ReportViewModeSchema = z.enum(['brief', 'full', 'artifact'])

export const ReportArtifactKindSchema = z.enum([
  'readable',
  'final',
  'findings',
  'review',
  'readiness',
  'evidence_list',
  'evidence',
])

const LegacyReadinessSchema = z.enum(['PASS', 'FAIL', 'UNKNOWN'])
const ArtifactStateSchema = z.enum(['ok', 'absent', 'unreadable', 'empty', 'invalid'])
const BundleStageSchema = z.enum([
  'initializing', 'intake', 'planning', 'scouting', 'evidence_mining',
  'synthesis', 'review', 'reader_prep', 'hitl2_pending', 'delivered',
])

// ── 2. 5 个输入 Zod 4 运行时强校验 Schema（唯一正本，带完整 `.describe()`）────

export const PreferencesSchema = z.object({
  method: z.string().min(1).max(120).optional()
    .describe(`Preferred research method id or Chinese name. Built-in methods: ${BUILTIN_METHODS_HINT}.`),
  depth: z.string().min(1).max(64).optional()
    .describe('Effort band: quick, standard, or deep (also accepts Chinese equivalents such as 快速/标准/深度).'),
  language: z.string().min(1).max(32).optional()
    .describe('Output language preference, e.g. zh, en, 中文, English.'),
  audience: z.string().min(1).max(120).optional()
    .describe('Target audience, e.g. executive, engineering, business owner.'),
  maxAutoReruns: z.number().int().min(0).max(3).optional()
    .describe('Maximum automatic Critic-triggered rerun rounds when readiness=FAIL (0-3; default 1).'),
  maxDurationMs: z.number().int().min(1_000).max(3_600_000).optional()
    .describe('Cumulative wall-clock budget across suspend/resume in milliseconds (1000-3600000).'),
}).strict().describe('Optional caller preferences applied to workspace research-defaults.json and HITL1 matching.')

export const InquireInputSchema = z.object({
  topic: z.string().min(1).max(2_000)
    .describe('Research question or topic to investigate (1-2000 chars). Be specific about entities, timeframe, and decision goal.'),
  context: z.string().max(16_000).optional()
    .describe('Optional business background, constraints, known facts, or scope exclusions (up to 16000 chars).'),
  hitlMode: HitlModeSchema.optional()
    .describe('HITL handling strategy. auto_all (default): auto-answer structured HITL1/HITL2 cards, pause only on ambiguous clarifications. auto_hitl1_only: pause before final delivery. interactive_bridge: pause on every HITL card.'),
  preferences: PreferencesSchema.optional(),
  idempotencyKey: z.string().min(1).max(128).optional()
    .describe('Optional idempotency key (1-128 chars) for safe retries. Reusing the same key with a different topic/context/mode returns IDEMPOTENCY_CONFLICT.'),
}).strict()

export const StatusInputSchema = z.object({
  jobId: z.string().min(1).max(80)
    .describe('Job ID returned by research_inquire (drj_*).'),
  waitSeconds: z.number().int().min(0).max(25).optional()
    .describe('Bounded long-poll duration in seconds (0-25, default 15). Returns immediately on status/stage transition, suspension, completion, or cancellation. Pass 0 for instant non-blocking snapshot.'),
}).strict()

export const MultiAnswerItemSchema = z.object({
  id: z.string().min(1).max(128).describe('Exact QuestionItem.id.'),
  selected: z.array(z.string().min(1)).optional().describe('Selected option label(s) for this question.'),
  custom: z.string().max(4_000).optional().describe('Optional free-text instruction or answer for this question.'),
}).strict()

/**
 * 扁平对象 `research_answer` 运行时校验（D1/D3）：
 *   - 消除顶层 `oneOf`，保证跨厂商与 DSH PTC 强类型；
 *   - `reply_question` / `use_recommended` 必填 `questionId`；
 *   - `reply_question` 支持多题 `answers[]` 与单题简写 `selected`/`custom`。
 */
export const AnswerInputSchema = z.object({
  jobId: z.string().min(1).max(80)
    .describe('Target research job ID (drj_*).'),
  action: z.enum(['reply_question', 'use_recommended', 'abort'])
    .describe('reply_question: answer a suspended question (requires questionId + answers/selected/custom). use_recommended: confirm explicit recommendedAnswers on structured cards (requires questionId; rejected if recommendedAnswers is empty). abort: cancel the job immediately without affecting sibling jobs.'),
  questionId: z.string().min(1).max(128).optional()
    .describe('Exact pendingQuestion.questionId from research_status. Required for reply_question and use_recommended.'),
  answers: z.array(MultiAnswerItemSchema).optional()
    .describe('Structured multi-question answers mapped by question item id (preferred when pendingQuestion.questions has multiple items).'),
  selected: z.array(z.string().min(1)).optional()
    .describe('Shorthand selected option label(s) for single-question cards.'),
  custom: z.string().max(4_000).optional()
    .describe('Shorthand custom answer or guidance for single-question cards.'),
  reason: z.string().max(500).optional()
    .describe('Optional human-readable abort reason when action="abort".'),
}).strict().superRefine((val, ctx) => {
  if ((val.action === 'reply_question' || val.action === 'use_recommended') && (val.questionId === undefined || val.questionId.trim() === '')) {
    ctx.addIssue({
      code: 'custom',
      path: ['questionId'],
      message: `questionId is required when action is "${val.action}"`,
    })
  }
})

/** 将扁平 `AnswerInputSchema` 解析值收窄为判别联合输入（保留多余字段供 service BUG-1220 守卫拦截）。 */
export function narrowAnswerInput(
  raw: z.infer<typeof AnswerInputSchema>,
  onMissingQuestionId: (action: 'reply_question' | 'use_recommended') => Error,
): (
  | { readonly jobId: string; readonly action: 'abort'; readonly questionId?: string; readonly reason?: string }
  | { readonly jobId: string; readonly action: 'use_recommended'; readonly questionId: string }
  | {
    readonly jobId: string
    readonly action: 'reply_question'
    readonly questionId: string
    readonly answers?: ReadonlyArray<{ readonly id: string; readonly selected?: readonly string[]; readonly custom?: string }>
    readonly selected?: readonly string[]
    readonly custom?: string
  }
) & Record<string, unknown> {
  const extras: Record<string, unknown> = {
    ...(raw.reason !== undefined ? { reason: raw.reason } : {}),
    ...(raw.answers !== undefined
      ? {
        answers: raw.answers.map(item => ({
          id: item.id,
          ...(item.selected !== undefined ? { selected: item.selected } : {}),
          ...(item.custom !== undefined ? { custom: item.custom } : {}),
        })),
      }
      : {}),
    ...(raw.selected !== undefined ? { selected: raw.selected } : {}),
    ...(raw.custom !== undefined ? { custom: raw.custom } : {}),
  }
  if (raw.action === 'abort') {
    return {
      ...extras,
      jobId: raw.jobId,
      action: 'abort',
      ...(raw.questionId !== undefined ? { questionId: raw.questionId } : {}),
    }
  }
  if (typeof raw.questionId !== 'string' || raw.questionId.trim() === '') {
    throw onMissingQuestionId(raw.action)
  }
  if (raw.action === 'use_recommended') {
    return { ...extras, jobId: raw.jobId, action: 'use_recommended', questionId: raw.questionId }
  }
  return { ...extras, jobId: raw.jobId, action: 'reply_question', questionId: raw.questionId }
}

export const ReportInputSchema = z.object({
  jobId: z.string().min(1).max(80)
    .describe('Job ID whose report or supporting artifact should be retrieved.'),
  view: ReportViewModeSchema.optional()
    .describe('brief (default): executive summary + Critic quality badge + markdown outline + first 6000 chars preview (protects context window). full: paginated report prose (default 12000 chars). artifact: inspect supporting artifacts (findings, review, readiness, evidence_list, evidence).'),
  section: z.string().min(1).max(200).optional()
    .describe('Optional heading keyword to extract a single markdown section from the report or artifact.'),
  artifact: ReportArtifactKindSchema.optional()
    .describe('Target artifact to read (defaults to readable for brief/full, or evidence_list for view="artifact").'),
  evidenceId: z.string().min(1).max(128).optional()
    .describe('Required when artifact="evidence". Exact evidenceId from artifact="evidence_list" (alphanumeric/._- only; no path traversal).'),
  offset: z.number().int().min(0).optional()
    .describe('Character offset for pagination when continuing truncated content (default 0).'),
  maxChars: z.number().int().min(256).max(60_000).optional()
    .describe('Maximum characters to return per call (256-60000; defaults to 6000 for brief and 12000 for full/artifact).'),
}).strict()

export const ListInputSchema = z.object({
  status: JobStatusSchema.optional()
    .describe('Optional lifecycle status filter.'),
  limit: z.number().int().min(1).max(50).optional()
    .describe('Maximum number of recent jobs to return (1-50, default 10).'),
}).strict()

// ── 3. 5 个输出 Zod 4 Schema（唯一正本，供线协议导出与单测双向校验）────────

const ReadinessCountsOutputSchema = z.object({
  critical: z.number().int(),
  major: z.number().int(),
  minor: z.number().int(),
  unverified: z.number().int(),
  rechecked_urls: z.number().int(),
}).strict()

export const ReadinessDetailsOutputSchema = z.object({
  status: z.enum(['PASS', 'FAIL', 'CONFLICT', 'UNCONFIRMED', 'ABSENT']),
  verdict: z.enum(['pass', 'fail', 'conflict', 'unconfirmed', 'absent']),
  conditional: z.boolean(),
  round: z.number().int().optional(),
  finalRef: z.number().int().optional(),
  at: z.string().optional(),
  counts: ReadinessCountsOutputSchema.nullable(),
  summary: z.string(),
}).strict()

export const ClaimsSummaryOutputSchema = z.object({
  claimsState: ArtifactStateSchema,
  verdictsState: ArtifactStateSchema,
  counts: z.object({
    total: z.number().int(),
    supported: z.number().int(),
    partial: z.number().int(),
    unsupported: z.number().int(),
    insufficient: z.number().int(),
    unverified: z.number().int(),
    critical: z.number().int(),
  }).strict(),
}).strict()

export const PendingQuestionOutputSchema = z.object({
  questionId: z.string(),
  cardKind: z.enum(['hitl1_intake', 'hitl1_plan', 'hitl2_delivery', 'clarification']),
  askedAt: z.string(),
  mustAskUser: z.boolean(),
  questions: z.array(z.object({
    id: z.string(),
    header: z.string().optional(),
    question: z.string(),
    multiSelect: z.boolean().optional(),
    options: z.array(z.object({
      label: z.string(),
      description: z.string().optional(),
    }).strict()).optional(),
  }).strict()),
  recommendedAnswers: z.array(z.object({
    id: z.string(),
    selected: z.array(z.string()),
    custom: z.string().optional(),
  }).strict()),
}).strict()

export const InquireOutputSchema = z.object({
  jobId: z.string(),
  topic: z.string(),
  status: JobStatusSchema,
  hitlMode: HitlModeSchema,
  deduplicated: z.boolean(),
  createdAt: z.string(),
  nextAction: z.string(),
}).strict()

export const StatusOutputSchema = z.object({
  jobId: z.string(),
  topic: z.string(),
  status: JobStatusSchema,
  hitlMode: HitlModeSchema,
  autoReruns: z.number().int(),
  maxAutoReruns: z.number().int(),
  progress: z.object({
    stage: BundleStageSchema,
    slug: z.string().nullable(),
    runType: z.enum(['quick_factual', 'other']).nullable(),
    method: z.string().nullable(),
    elapsedSec: z.number().int(),
    evidenceCount: z.number().int(),
    gapCount: z.number().int(),
    hitlStepsCompleted: z.number().int(),
    autoReruns: z.number().int(),
    maxAutoReruns: z.number().int(),
    guardBlock: z.enum(['circuit_open', 'present_prereq']).nullable(),
    guardMessage: z.string().nullable(),
  }).strict(),
  createdAt: z.string(),
  updatedAt: z.string(),
  reportReady: z.boolean(),
  verified: z.boolean(),
  readiness: LegacyReadinessSchema.optional(),
  readinessDetails: ReadinessDetailsOutputSchema.optional(),
  claimsSummary: ClaimsSummaryOutputSchema.optional(),
  summary: z.string().optional(),
  pendingQuestion: PendingQuestionOutputSchema.optional(),
  recommendedNextPollSec: z.number().int().optional(),
  nextAction: z.string(),
  error: z.object({
    code: z.string(),
    message: z.string(),
  }).strict().optional(),
}).strict()

export const AnswerOutputSchema = z.object({
  jobId: z.string(),
  status: JobStatusSchema,
  updatedAt: z.string(),
  nextAction: z.string(),
}).strict()

export const ReportOutputSchema = z.object({
  jobId: z.string(),
  status: z.enum(['delivered', 'partial_unverified']),
  verified: z.boolean(),
  readiness: LegacyReadinessSchema,
  readinessDetails: ReadinessDetailsOutputSchema,
  claimsSummary: ClaimsSummaryOutputSchema.optional(),
  verificationWarning: z.string().optional(),
  view: ReportViewModeSchema,
  artifact: ReportArtifactKindSchema,
  summary: z.string(),
  outline: z.array(z.string()).optional(),
  content: z.string(),
  offset: z.number().int(),
  returnedChars: z.number().int(),
  totalChars: z.number().int(),
  truncated: z.boolean(),
  hasMore: z.boolean(),
  nextOffset: z.number().int().nullable(),
  availableArtifacts: z.array(ReportArtifactKindSchema),
  resourceUri: z.string(),
  localPaths: z.object({
    bundleDir: z.string().nullable(),
    finalPath: z.string().nullable(),
    readablePath: z.string().nullable(),
    readinessPath: z.string().nullable(),
  }).strict().optional(),
  nextAction: z.string(),
}).strict()

export const ListOutputSchema = z.object({
  jobs: z.array(z.object({
    jobId: z.string(),
    topic: z.string(),
    status: JobStatusSchema,
    verified: z.boolean(),
    readiness: LegacyReadinessSchema,
    createdAt: z.string(),
    updatedAt: z.string(),
  }).strict()),
  total: z.number().int(),
}).strict()

// ── 4. 派生的纯 DSH 合法子集 Wire Input / Output JSON Schemas ─────────────────

export const INQUIRE_INPUT_WIRE_SCHEMA: Record<string, unknown> = zodToDshWireSchema(InquireInputSchema)
export const STATUS_INPUT_WIRE_SCHEMA: Record<string, unknown> = zodToDshWireSchema(StatusInputSchema)
export const ANSWER_INPUT_WIRE_SCHEMA: Record<string, unknown> = zodToDshWireSchema(AnswerInputSchema)
export const REPORT_INPUT_WIRE_SCHEMA: Record<string, unknown> = zodToDshWireSchema(ReportInputSchema)
export const LIST_INPUT_WIRE_SCHEMA: Record<string, unknown> = zodToDshWireSchema(ListInputSchema)

export const INQUIRE_OUTPUT_WIRE_SCHEMA: JsonSchemaType = zodToDshWireSchema(InquireOutputSchema)
export const STATUS_OUTPUT_WIRE_SCHEMA: JsonSchemaType = zodToDshWireSchema(StatusOutputSchema)
export const ANSWER_OUTPUT_WIRE_SCHEMA: JsonSchemaType = zodToDshWireSchema(AnswerOutputSchema)
export const REPORT_OUTPUT_WIRE_SCHEMA: JsonSchemaType = zodToDshWireSchema(ReportOutputSchema)
export const LIST_OUTPUT_WIRE_SCHEMA: JsonSchemaType = zodToDshWireSchema(ListOutputSchema)
