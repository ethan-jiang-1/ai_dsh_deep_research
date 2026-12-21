/**
 * schemas.ts — V2 MCP 工具输入/输出 Schema（纯 DSH-PTC 合法子集 + 跨厂商扁平对象 + Zod 4 运行时强校验）。
 *
 * 设计保障（D1/N16）：
 *   1. 所有 5 个工具的 wire `inputSchema` 与 `outputSchema` 严格落在 `vendor/dsh` `assertSupportedJsonSchema` 白名单子集内：
 *      - 顶层一律为扁平 `{ type: 'object', properties: {...}, required?: [...], additionalProperties: false }`（零根级 `oneOf`）；
 *      - 绝不输出 `$schema`、`anyOf`、`allOf`、`not`、`$defs`、`$ref`、`minLength`、`maxLength`、`minimum`、`maximum`、`pattern`、`format`、`["string","null"]`；
 *      - nullable 字段一律使用 `{ oneOf: [T, { type: 'null' }] }`；
 *   2. 运行时参数校验继续由 Zod 4（含 `.superRefine()`）把守，既保证精确范围/交叉字段检查，又让 DSH PTC 模式与 OpenAI/Anthropic/Gemini/Cursor 全量强类型通过；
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

/** 将 Zod 4 运行时校验器包装为线协议输出干净 DSH 合法子集 JSON Schema 的 StandardSchema。 */
export function wrapDshInputSchema<TSchema extends z.ZodType>(
  zodSchema: TSchema,
  wireJsonSchema: Readonly<Record<string, unknown>>,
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

const nullable = (schema: Record<string, unknown>): Record<string, unknown> => ({
  oneOf: [schema, { type: 'null' }],
})

// ── 1. Zod 4 运行时强校验 Schema（含 `.superRefine()`）────────────────────────

const PreferencesZod = z.object({
  method: z.string().min(1).max(120).optional(),
  depth: z.string().min(1).max(64).optional(),
  language: z.string().min(1).max(32).optional(),
  audience: z.string().min(1).max(120).optional(),
  maxAutoReruns: z.number().int().min(0).max(3).optional(),
  maxDurationMs: z.number().int().min(1_000).max(3_600_000).optional(),
}).strict()

export const InquireInputSchema = z.object({
  topic: z.string().min(1).max(2_000),
  context: z.string().max(16_000).optional(),
  hitlMode: z.enum(['auto_all', 'auto_hitl1_only', 'interactive_bridge']).optional(),
  preferences: PreferencesZod.optional(),
  idempotencyKey: z.string().min(1).max(128).optional(),
}).strict()

export const StatusInputSchema = z.object({
  jobId: z.string().min(1).max(80),
  waitSeconds: z.number().int().min(0).max(25).optional(),
}).strict()

const MultiAnswerItemZod = z.object({
  id: z.string().min(1).max(128),
  selected: z.array(z.string().min(1)).optional(),
  custom: z.string().max(4_000).optional(),
}).strict()

/**
 * 扁平对象 `research_answer` 运行时校验（D1/D3）：
 *   - 消除顶层 `oneOf`，保证跨厂商与 DSH PTC 强类型；
 *   - `reply_question` / `use_recommended` 必填 `questionId`；
 *   - `reply_question` 支持多题 `answers[]` 与单题简写 `selected`/`custom`。
 */
export const AnswerInputSchema = z.object({
  jobId: z.string().min(1).max(80),
  action: z.enum(['reply_question', 'use_recommended', 'abort']),
  questionId: z.string().min(1).max(128).optional(),
  answers: z.array(MultiAnswerItemZod).optional(),
  selected: z.array(z.string().min(1)).optional(),
  custom: z.string().max(4_000).optional(),
  reason: z.string().max(500).optional(),
}).strict().superRefine((val, ctx) => {
  if ((val.action === 'reply_question' || val.action === 'use_recommended') && (val.questionId === undefined || val.questionId.trim() === '')) {
    ctx.addIssue({
      code: 'custom',
      path: ['questionId'],
      message: `questionId is required when action is "${val.action}"`,
    })
  }
})

export const ReportInputSchema = z.object({
  jobId: z.string().min(1).max(80),
  view: z.enum(['brief', 'full', 'artifact']).optional(),
  section: z.string().min(1).max(200).optional(),
  artifact: z.enum(['readable', 'final', 'findings', 'review', 'readiness', 'evidence_list', 'evidence']).optional(),
  evidenceId: z.string().min(1).max(128).optional(),
  offset: z.number().int().min(0).optional(),
  maxChars: z.number().int().min(256).max(60_000).optional(),
}).strict()

export const ListInputSchema = z.object({
  status: z.enum([
    'queued',
    'running',
    'suspended_waiting_caller',
    'delivered',
    'partial_unverified',
    'failed',
    'aborted',
  ]).optional(),
  limit: z.number().int().min(1).max(50).optional(),
}).strict()

// ── 2. 纯 DSH 合法子集 Wire Input JSON Schemas ───────────────────────────────

export const INQUIRE_INPUT_WIRE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    topic: {
      type: 'string',
      description: 'Research question or topic to investigate (1-2000 chars). Be specific about entities, timeframe, and decision goal.',
    },
    context: {
      type: 'string',
      description: 'Optional business background, constraints, known facts, or scope exclusions (up to 16000 chars).',
    },
    hitlMode: {
      type: 'string',
      enum: ['auto_all', 'auto_hitl1_only', 'interactive_bridge'],
      description: 'HITL handling strategy. auto_all (default): auto-answer structured HITL1/HITL2 cards, pause only on ambiguous clarifications. auto_hitl1_only: pause before final delivery. interactive_bridge: pause on every HITL card.',
    },
    preferences: {
      type: 'object',
      description: 'Optional caller preferences applied to workspace research-defaults.json and HITL1 matching.',
      properties: {
        method: {
          type: 'string',
          description: `Preferred research method id or Chinese name. Built-in methods: ${BUILTIN_METHODS_HINT}.`,
        },
        depth: {
          type: 'string',
          description: 'Effort band: quick, standard, or deep (also accepts Chinese equivalents such as 快速/标准/深度).',
        },
        language: {
          type: 'string',
          description: 'Output language preference, e.g. zh, en, 中文, English.',
        },
        audience: {
          type: 'string',
          description: 'Target audience, e.g. executive, engineering, business owner.',
        },
        maxAutoReruns: {
          type: 'integer',
          description: 'Maximum automatic Critic-triggered rerun rounds when readiness=FAIL (0-3; default 1).',
        },
        maxDurationMs: {
          type: 'integer',
          description: 'Cumulative wall-clock budget across suspend/resume in milliseconds (1000-3600000).',
        },
      },
      additionalProperties: false,
    },
    idempotencyKey: {
      type: 'string',
      description: 'Optional idempotency key (1-128 chars) for safe retries. Reusing the same key with a different topic/context/mode returns IDEMPOTENCY_CONFLICT.',
    },
  },
  required: ['topic'],
  additionalProperties: false,
}

export const STATUS_INPUT_WIRE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    jobId: {
      type: 'string',
      description: 'Job ID returned by research_inquire (drj_*).',
    },
    waitSeconds: {
      type: 'integer',
      description: 'Bounded long-poll duration in seconds (0-25, default 15). Returns immediately on status/stage transition, suspension, completion, or cancellation. Pass 0 for instant non-blocking snapshot.',
    },
  },
  required: ['jobId'],
  additionalProperties: false,
}

export const ANSWER_INPUT_WIRE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    jobId: {
      type: 'string',
      description: 'Target research job ID (drj_*).',
    },
    action: {
      type: 'string',
      enum: ['reply_question', 'use_recommended', 'abort'],
      description: 'reply_question: answer a suspended question (requires questionId + answers/selected/custom). use_recommended: confirm explicit recommendedAnswers on structured cards (requires questionId; rejected if recommendedAnswers is empty). abort: cancel the job immediately without affecting sibling jobs.',
    },
    questionId: {
      type: 'string',
      description: 'Exact pendingQuestion.questionId from research_status. Required for reply_question and use_recommended.',
    },
    answers: {
      type: 'array',
      description: 'Structured multi-question answers mapped by question item id (preferred when pendingQuestion.questions has multiple items).',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Exact QuestionItem.id.' },
          selected: {
            type: 'array',
            items: { type: 'string' },
            description: 'Selected option label(s) for this question.',
          },
          custom: { type: 'string', description: 'Optional free-text instruction or answer for this question.' },
        },
        required: ['id'],
        additionalProperties: false,
      },
    },
    selected: {
      type: 'array',
      items: { type: 'string' },
      description: 'Shorthand selected option label(s) for single-question cards.',
    },
    custom: {
      type: 'string',
      description: 'Shorthand custom answer or guidance for single-question cards.',
    },
    reason: {
      type: 'string',
      description: 'Optional human-readable abort reason when action="abort".',
    },
  },
  required: ['jobId', 'action'],
  additionalProperties: false,
}

export const REPORT_INPUT_WIRE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    jobId: {
      type: 'string',
      description: 'Job ID whose report or supporting artifact should be retrieved.',
    },
    view: {
      type: 'string',
      enum: ['brief', 'full', 'artifact'],
      description: 'brief (default): executive summary + Critic quality badge + markdown outline + first 6000 chars preview (protects context window). full: paginated report prose (default 12000 chars). artifact: inspect supporting artifacts (findings, review, readiness, evidence_list, evidence).',
    },
    section: {
      type: 'string',
      description: 'Optional heading keyword to extract a single markdown section from the report or artifact.',
    },
    artifact: {
      type: 'string',
      enum: ['readable', 'final', 'findings', 'review', 'readiness', 'evidence_list', 'evidence'],
      description: 'Target artifact to read (defaults to readable for brief/full, or evidence_list for view="artifact").',
    },
    evidenceId: {
      type: 'string',
      description: 'Required when artifact="evidence". Exact evidenceId from artifact="evidence_list" (alphanumeric/._- only; no path traversal).',
    },
    offset: {
      type: 'integer',
      description: 'Character offset for pagination when continuing truncated content (default 0).',
    },
    maxChars: {
      type: 'integer',
      description: 'Maximum characters to return per call (256-60000; defaults to 6000 for brief and 12000 for full/artifact).',
    },
  },
  required: ['jobId'],
  additionalProperties: false,
}

export const LIST_INPUT_WIRE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    status: {
      type: 'string',
      enum: [
        'queued',
        'running',
        'suspended_waiting_caller',
        'delivered',
        'partial_unverified',
        'failed',
        'aborted',
      ],
      description: 'Optional lifecycle status filter.',
    },
    limit: {
      type: 'integer',
      description: 'Maximum number of recent jobs to return (1-50, default 10).',
    },
  },
  additionalProperties: false,
}

// ── 3. 纯 DSH 合法子集 Wire Output JSON Schemas ──────────────────────────────

const READINESS_COUNTS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    critical: { type: 'integer' },
    major: { type: 'integer' },
    minor: { type: 'integer' },
    unverified: { type: 'integer' },
    rechecked_urls: { type: 'integer' },
  },
  required: ['critical', 'major', 'minor', 'unverified', 'rechecked_urls'],
  additionalProperties: false,
}

const READINESS_DETAILS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['PASS', 'FAIL', 'CONFLICT', 'UNCONFIRMED', 'ABSENT'] },
    verdict: { type: 'string', enum: ['pass', 'fail', 'conflict', 'unconfirmed', 'absent'] },
    conditional: { type: 'boolean' },
    round: { type: 'integer' },
    at: { type: 'string' },
    counts: nullable(READINESS_COUNTS_SCHEMA),
    summary: { type: 'string' },
  },
  required: ['status', 'verdict', 'conditional', 'counts', 'summary'],
  additionalProperties: false,
}

const CLAIMS_SUMMARY_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    claimsState: { type: 'string', enum: ['ok', 'absent', 'unreadable', 'empty', 'invalid'] },
    verdictsState: { type: 'string', enum: ['ok', 'absent', 'unreadable', 'empty', 'invalid'] },
    counts: {
      type: 'object',
      properties: {
        total: { type: 'integer' },
        supported: { type: 'integer' },
        partial: { type: 'integer' },
        unsupported: { type: 'integer' },
        insufficient: { type: 'integer' },
        unverified: { type: 'integer' },
        critical: { type: 'integer' },
      },
      required: ['total', 'supported', 'partial', 'unsupported', 'insufficient', 'unverified', 'critical'],
      additionalProperties: false,
    },
  },
  required: ['claimsState', 'verdictsState', 'counts'],
  additionalProperties: false,
}

const PENDING_QUESTION_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    questionId: { type: 'string' },
    cardKind: { type: 'string', enum: ['hitl1_intake', 'hitl1_plan', 'hitl2_delivery', 'clarification'] },
    askedAt: { type: 'string' },
    mustAskUser: { type: 'boolean' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          header: { type: 'string' },
          question: { type: 'string' },
          multiSelect: { type: 'boolean' },
          options: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                description: { type: 'string' },
              },
              required: ['label'],
              additionalProperties: false,
            },
          },
        },
        required: ['id', 'question'],
        additionalProperties: false,
      },
    },
    recommendedAnswers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          selected: { type: 'array', items: { type: 'string' } },
          custom: { type: 'string' },
        },
        required: ['id', 'selected'],
        additionalProperties: false,
      },
    },
  },
  required: ['questionId', 'cardKind', 'askedAt', 'mustAskUser', 'questions', 'recommendedAnswers'],
  additionalProperties: false,
}

export const INQUIRE_OUTPUT_WIRE_SCHEMA: JsonSchemaType = {
  type: 'object',
  properties: {
    jobId: { type: 'string' },
    topic: { type: 'string' },
    status: {
      type: 'string',
      enum: ['queued', 'running', 'suspended_waiting_caller', 'delivered', 'partial_unverified', 'failed', 'aborted'],
    },
    hitlMode: { type: 'string', enum: ['auto_all', 'auto_hitl1_only', 'interactive_bridge'] },
    deduplicated: { type: 'boolean' },
    createdAt: { type: 'string' },
    nextAction: { type: 'string' },
  },
  required: ['jobId', 'topic', 'status', 'hitlMode', 'deduplicated', 'createdAt', 'nextAction'],
  additionalProperties: false,
}

export const STATUS_OUTPUT_WIRE_SCHEMA: JsonSchemaType = {
  type: 'object',
  properties: {
    jobId: { type: 'string' },
    topic: { type: 'string' },
    status: {
      type: 'string',
      enum: ['queued', 'running', 'suspended_waiting_caller', 'delivered', 'partial_unverified', 'failed', 'aborted'],
    },
    hitlMode: { type: 'string', enum: ['auto_all', 'auto_hitl1_only', 'interactive_bridge'] },
    autoReruns: { type: 'integer' },
    maxAutoReruns: { type: 'integer' },
    progress: {
      type: 'object',
      properties: {
        stage: {
          type: 'string',
          enum: [
            'initializing', 'intake', 'planning', 'scouting', 'evidence_mining',
            'synthesis', 'review', 'reader_prep', 'hitl2_pending', 'delivered',
          ],
        },
        slug: nullable({ type: 'string' }),
        runType: nullable({ type: 'string', enum: ['quick_factual', 'other'] }),
        method: nullable({ type: 'string' }),
        elapsedSec: { type: 'integer' },
        evidenceCount: { type: 'integer' },
        gapCount: { type: 'integer' },
        hitlStepsCompleted: { type: 'integer' },
        autoReruns: { type: 'integer' },
        maxAutoReruns: { type: 'integer' },
        guardBlock: nullable({ type: 'string', enum: ['circuit_open', 'present_prereq'] }),
        guardMessage: nullable({ type: 'string' }),
      },
      required: [
        'stage', 'slug', 'runType', 'method', 'elapsedSec',
        'evidenceCount', 'gapCount', 'hitlStepsCompleted',
        'autoReruns', 'maxAutoReruns', 'guardBlock', 'guardMessage',
      ],
      additionalProperties: false,
    },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
    reportReady: { type: 'boolean' },
    verified: { type: 'boolean' },
    readiness: { type: 'string', enum: ['PASS', 'FAIL', 'UNKNOWN'] },
    readinessDetails: READINESS_DETAILS_SCHEMA,
    claimsSummary: CLAIMS_SUMMARY_SCHEMA,
    summary: { type: 'string' },
    pendingQuestion: PENDING_QUESTION_SCHEMA,
    recommendedNextPollSec: { type: 'integer' },
    nextAction: { type: 'string' },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        message: { type: 'string' },
      },
      required: ['code', 'message'],
      additionalProperties: false,
    },
  },
  required: [
    'jobId', 'topic', 'status', 'hitlMode', 'autoReruns', 'maxAutoReruns',
    'progress', 'createdAt', 'updatedAt', 'reportReady', 'verified', 'nextAction',
  ],
  additionalProperties: false,
}

export const ANSWER_OUTPUT_WIRE_SCHEMA: JsonSchemaType = {
  type: 'object',
  properties: {
    jobId: { type: 'string' },
    status: {
      type: 'string',
      enum: ['queued', 'running', 'suspended_waiting_caller', 'delivered', 'partial_unverified', 'failed', 'aborted'],
    },
    updatedAt: { type: 'string' },
    nextAction: { type: 'string' },
  },
  required: ['jobId', 'status', 'updatedAt', 'nextAction'],
  additionalProperties: false,
}

export const REPORT_OUTPUT_WIRE_SCHEMA: JsonSchemaType = {
  type: 'object',
  properties: {
    jobId: { type: 'string' },
    status: { type: 'string', enum: ['delivered', 'partial_unverified'] },
    verified: { type: 'boolean' },
    readiness: { type: 'string', enum: ['PASS', 'FAIL', 'UNKNOWN'] },
    readinessDetails: READINESS_DETAILS_SCHEMA,
    claimsSummary: CLAIMS_SUMMARY_SCHEMA,
    verificationWarning: { type: 'string' },
    view: { type: 'string', enum: ['brief', 'full', 'artifact'] },
    artifact: {
      type: 'string',
      enum: ['readable', 'final', 'findings', 'review', 'readiness', 'evidence_list', 'evidence'],
    },
    summary: { type: 'string' },
    outline: { type: 'array', items: { type: 'string' } },
    content: { type: 'string' },
    offset: { type: 'integer' },
    returnedChars: { type: 'integer' },
    totalChars: { type: 'integer' },
    truncated: { type: 'boolean' },
    hasMore: { type: 'boolean' },
    nextOffset: nullable({ type: 'integer' }),
    availableArtifacts: {
      type: 'array',
      items: {
        type: 'string',
        enum: ['readable', 'final', 'findings', 'review', 'readiness', 'evidence_list', 'evidence'],
      },
    },
    resourceUri: { type: 'string' },
    localPaths: {
      type: 'object',
      properties: {
        bundleDir: nullable({ type: 'string' }),
        finalPath: nullable({ type: 'string' }),
        readablePath: nullable({ type: 'string' }),
        readinessPath: nullable({ type: 'string' }),
      },
      required: ['bundleDir', 'finalPath', 'readablePath', 'readinessPath'],
      additionalProperties: false,
    },
    nextAction: { type: 'string' },
  },
  required: [
    'jobId', 'status', 'verified', 'readiness', 'readinessDetails',
    'view', 'artifact', 'summary', 'content', 'offset', 'returnedChars',
    'totalChars', 'truncated', 'hasMore', 'nextOffset', 'availableArtifacts',
    'resourceUri', 'nextAction',
  ],
  additionalProperties: false,
}

export const LIST_OUTPUT_WIRE_SCHEMA: JsonSchemaType = {
  type: 'object',
  properties: {
    jobs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          topic: { type: 'string' },
          status: {
            type: 'string',
            enum: ['queued', 'running', 'suspended_waiting_caller', 'delivered', 'partial_unverified', 'failed', 'aborted'],
          },
          verified: { type: 'boolean' },
          readiness: { type: 'string', enum: ['PASS', 'FAIL', 'UNKNOWN'] },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        required: ['jobId', 'topic', 'status', 'verified', 'readiness', 'createdAt', 'updatedAt'],
        additionalProperties: false,
      },
    },
    total: { type: 'integer' },
  },
  required: ['jobs', 'total'],
  additionalProperties: false,
}
