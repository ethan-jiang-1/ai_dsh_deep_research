/**
 * tools.ts — `dsh-deep-research-mcp` MCP Server 工厂与 4 个只读安全动词工具契约。
 *
 * 铁律（N9）：
 *   1. 工具名固定闭集：`research_inquire`、`research_status`、`research_answer`、`research_report`
 *      （全部避开下游只读防火墙 `WRITE_VERB_LIST`）；
 *   2. `McpServer` 绝不设置 `instructions`（0 字节，兼容 `maxInstructionBytes: 1`）；
 *   3. `research_answer` 采用严格判别联合（`reply_question` / `use_recommended` 必填 `questionId`；`abort` 免填）；
 *   4. 所有工具返回均剥离潜在密钥片段并输出稳定 JSON 载荷。
 */
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { McpServer, type CallToolResult } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { ResearchService, ResearchServiceError } from './service.ts'
import type { AnswerInput, CallerPreferences, InquireInput } from './types.ts'

const packageVersion = (createRequire(import.meta.url)('../package.json') as { version?: unknown }).version
if (typeof packageVersion !== 'string' || packageVersion === '') {
  throw new Error('dsh-deep-research-mcp package.json missing string version')
}

/** Server identity version 的唯一来源：包自身 package.json。 */
export const MCP_PACKAGE_VERSION = packageVersion

/** 公开暴露的 4 个 MCP 工具名闭集（单一正本）。 */
export const MCP_TOOL_NAMES = [
  'research_inquire',
  'research_status',
  'research_answer',
  'research_report',
] as const

const SECRET_LIKE_RE = /(?:sk-[A-Za-z0-9_-]{8,}|Bearer\s+[A-Za-z0-9._-]{8,}|ghp_[A-Za-z0-9]{10,})/g

/** 对错误或异常文本脱敏（N11：绝不回显凭据原文）。 */
export function sanitizePublicError(message: string): string {
  return message.replace(SECRET_LIKE_RE, '[REDACTED]')
}

const PreferencesSchema = z.object({
  method: z.string().min(1).max(120).optional(),
  depth: z.string().min(1).max(64).optional(),
  language: z.string().min(1).max(32).optional(),
  audience: z.string().min(1).max(120).optional(),
  maxAutoReruns: z.number().int().min(0).max(3).optional(),
  maxDurationMs: z.number().int().min(1_000).max(3_600_000).optional(),
})

export const InquireInputSchema = z.object({
  topic: z.string().min(1).max(2_000).describe('Research question or topic to investigate.'),
  context: z.string().max(16_000).optional().describe('Optional background context or constraints.'),
  hitlMode: z.enum(['auto_all', 'auto_hitl1_only', 'interactive_bridge']).optional()
    .describe('HITL resolution strategy: auto_all (default), auto_hitl1_only, or interactive_bridge.'),
  preferences: PreferencesSchema.optional().describe('Optional caller preferences for HITL1 defaults.'),
  idempotencyKey: z.string().min(1).max(128).optional().describe('Optional idempotency key for safe retries.'),
})

export const StatusInputSchema = z.object({
  jobId: z.string().min(1).max(80).describe('Job ID returned by research_inquire.'),
})

export const AnswerInputSchema = z.discriminatedUnion('action', [
  z.object({
    jobId: z.string().min(1).max(80).describe('Target suspended research job ID.'),
    action: z.literal('reply_question').describe('Provide explicit answer to the pending question.'),
    questionId: z.string().min(1).max(128).describe('Exact pendingQuestion.questionId to answer.'),
    selected: z.array(z.string().min(1)).optional().describe('Selected option label(s).'),
    custom: z.string().max(4_000).optional().describe('Optional custom answer or instruction.'),
  }),
  z.object({
    jobId: z.string().min(1).max(80).describe('Target suspended research job ID.'),
    action: z.literal('use_recommended').describe('Confirm the recommended options on the pending question.'),
    questionId: z.string().min(1).max(128).describe('Exact pendingQuestion.questionId to confirm.'),
  }),
  z.object({
    jobId: z.string().min(1).max(80).describe('Target research job ID to abort.'),
    action: z.literal('abort').describe('Abort the research job and terminate its worker.'),
    questionId: z.string().max(128).optional().describe('Optional ignored questionId when aborting.'),
    reason: z.string().max(500).optional().describe('Optional abort reason.'),
  }),
])

export const ReportInputSchema = z.object({
  jobId: z.string().min(1).max(80).describe('Job ID whose report should be retrieved.'),
  maxChars: z.number().int().min(256).max(200_000).optional().describe('Maximum characters of report markdown to return.'),
})

/** 4 个工具静态 Schema 规范化描述（用于 SHA-256 稳定性快照断言）。 */
export const CANONICAL_TOOL_DEFINITIONS = [
  { name: 'research_inquire', inputSchema: z.toJSONSchema(InquireInputSchema) },
  { name: 'research_status', inputSchema: z.toJSONSchema(StatusInputSchema) },
  { name: 'research_answer', inputSchema: z.toJSONSchema(AnswerInputSchema) },
  { name: 'research_report', inputSchema: z.toJSONSchema(ReportInputSchema) },
] as const

/** 4 个工具 Schema 的确定性 SHA-256 指纹（零变化保护）。 */
export const TOOL_SCHEMA_DIGEST: string = createHash('sha256')
  .update(JSON.stringify(CANONICAL_TOOL_DEFINITIONS))
  .digest('hex')

function okJson(payload: unknown): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  }
}

function errJson(error: unknown): CallToolResult {
  const code = error instanceof ResearchServiceError ? error.code : 'INTERNAL_ERROR'
  const rawMessage = error instanceof Error ? error.message : String(error)
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify({ error: { code, message: sanitizePublicError(rawMessage) } }) }],
  }
}

function cleanPreferences(raw: z.infer<typeof PreferencesSchema> | undefined): CallerPreferences | undefined {
  if (raw === undefined) return undefined
  return {
    ...(raw.method !== undefined ? { method: raw.method } : {}),
    ...(raw.depth !== undefined ? { depth: raw.depth } : {}),
    ...(raw.language !== undefined ? { language: raw.language } : {}),
    ...(raw.audience !== undefined ? { audience: raw.audience } : {}),
    ...(raw.maxAutoReruns !== undefined ? { maxAutoReruns: raw.maxAutoReruns } : {}),
    ...(raw.maxDurationMs !== undefined ? { maxDurationMs: raw.maxDurationMs } : {}),
  }
}

/** 构造绑定到指定 `ResearchService` 的 MCP Server（0 字节 `instructions`）。 */
export function createResearchMcpServer(
  service: ResearchService,
  options: { readonly version?: string } = {},
): McpServer {
  // 严格不设 `instructions` 字段，确保 initialize serverInfo.instructions 为空（0 字节，过 maxInstructionBytes: 1）
  const server = new McpServer(
    { name: 'dsh-deep-research-mcp', version: options.version ?? MCP_PACKAGE_VERSION },
    { capabilities: { tools: {} } },
  )

  server.registerTool(
    'research_inquire',
    {
      title: 'Inquire Deep Research',
      description: 'Start an asynchronous deep-research investigation and return its jobId.',
      inputSchema: InquireInputSchema,
    },
    (args): CallToolResult => {
      try {
        const prefs = cleanPreferences(args.preferences)
        const inquireInput: InquireInput = {
          topic: args.topic,
          ...(args.context !== undefined ? { context: args.context } : {}),
          ...(args.hitlMode !== undefined ? { hitlMode: args.hitlMode } : {}),
          ...(prefs !== undefined ? { preferences: prefs } : {}),
          ...(args.idempotencyKey !== undefined ? { idempotencyKey: args.idempotencyKey } : {}),
        }
        const { job, deduplicated } = service.inquire(inquireInput)
        return okJson({
          jobId: job.jobId,
          status: job.status,
          hitlMode: job.hitlMode,
          deduplicated,
          createdAt: job.createdAt,
        })
      } catch (error) {
        return errJson(error)
      }
    },
  )

  server.registerTool(
    'research_status',
    {
      title: 'Deep Research Status',
      description: 'Query current lifecycle status and any pending clarification question of a deep-research job.',
      inputSchema: StatusInputSchema,
    },
    (args): CallToolResult => {
      try {
        const job = service.getStatus(args.jobId)
        return okJson({
          jobId: job.jobId,
          status: job.status,
          hitlMode: job.hitlMode,
          autoReruns: job.autoReruns,
          maxAutoReruns: job.maxAutoReruns,
          updatedAt: job.updatedAt,
          ...(job.pendingQuestion !== undefined ? { pendingQuestion: job.pendingQuestion } : {}),
          ...(job.report !== undefined ? { reportReady: true, readiness: job.report.readiness, summary: job.report.summary } : { reportReady: false }),
          ...(job.error !== undefined ? { error: { code: job.error.code, message: sanitizePublicError(job.error.message) } } : {}),
        })
      } catch (error) {
        return errJson(error)
      }
    },
  )

  server.registerTool(
    'research_answer',
    {
      title: 'Answer or Abort Deep Research',
      description: 'Answer a suspended clarification question (reply_question / use_recommended with questionId) or abort the job.',
      inputSchema: AnswerInputSchema,
    },
    async (args): Promise<CallToolResult> => {
      try {
        let input: AnswerInput
        if (args.action === 'abort') {
          input = {
            jobId: args.jobId,
            action: 'abort',
            ...(args.reason !== undefined ? { reason: args.reason } : {}),
          }
        } else if (args.action === 'use_recommended') {
          input = {
            jobId: args.jobId,
            action: 'use_recommended',
            questionId: args.questionId,
          }
        } else {
          input = {
            jobId: args.jobId,
            action: 'reply_question',
            questionId: args.questionId,
            ...(args.selected !== undefined ? { selected: args.selected } : {}),
            ...(args.custom !== undefined ? { custom: args.custom } : {}),
          }
        }
        const job = await service.answer(input)
        return okJson({
          jobId: job.jobId,
          status: job.status,
          updatedAt: job.updatedAt,
        })
      } catch (error) {
        return errJson(error)
      }
    },
  )

  server.registerTool(
    'research_report',
    {
      title: 'Get Deep Research Report',
      description: 'Retrieve the final or partial_unverified research report and artifact paths.',
      inputSchema: ReportInputSchema,
    },
    (args): CallToolResult => {
      try {
        const result = service.getReport(args.jobId, args.maxChars)
        return okJson(result)
      } catch (error) {
        return errJson(error)
      }
    },
  )

  return server
}
