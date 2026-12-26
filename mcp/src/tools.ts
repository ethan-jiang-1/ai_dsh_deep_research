/**
 * tools.ts — V2 `dsh-deep-research-mcp` MCP Server 工厂：5 个纯安全动词工具 + 只读 MCP Resources 镜像。
 *
 * 铁律（N9/N16/N17/N19/N20/N21）：
 *   1. 工具名固定闭集：`research_inquire`、`research_status`、`research_answer`、`research_report`、`research_list`
 *      （全部避开下游只读防火墙 `WRITE_VERB_LIST`）；
 *   2. `McpServer` 绝不设置 `instructions`（0 字节，兼容 `maxInstructionBytes: 1`），`capabilities.tools.listChanged = false`；
 *   3. 全部 5 工具使用扁平纯 DSH-PTC 合法子集 `inputSchema` / `outputSchema`（`fromJsonSchema`），成功同时发 `structuredContent` + `content` 文本，失败（`isError: true`）不发 `structuredContent`；
 *   4. 全部 5 工具填齐 MCP `ToolAnnotations` 与可操作 `description`（0 字节 `instructions` 下提供完整调用规程）；
 *   5. 暴露只读 MCP Resources 镜像（`deep-research://methods`、`deep-research://jobs`、`deep-research://jobs/{jobId}/{report,final,readiness,review,findings,evidence,evidence/{evidenceId}}`），共用硬化文件读取器。
 */
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import {
  McpServer,
  ResourceNotFoundError,
  ResourceTemplate,
  type CallToolResult,
} from '@modelcontextprotocol/server'
import {
  BASELINE_DISCIPLINES,
  BUILTIN_METHODS,
  EFFORT_BANDS,
  OUTPUT_SHAPES,
} from 'dsh-deep-research-pack/domain'
import {
  ANSWER_INPUT_WIRE_SCHEMA,
  ANSWER_OUTPUT_WIRE_SCHEMA,
  AnswerInputSchema,
  buildDshOutputSchema,
  BUILTIN_METHODS_HINT,
  INQUIRE_INPUT_WIRE_SCHEMA,
  INQUIRE_OUTPUT_WIRE_SCHEMA,
  InquireInputSchema,
  LIST_INPUT_WIRE_SCHEMA,
  LIST_OUTPUT_WIRE_SCHEMA,
  ListInputSchema,
  REPORT_INPUT_WIRE_SCHEMA,
  REPORT_OUTPUT_WIRE_SCHEMA,
  ReportInputSchema,
  STATUS_INPUT_WIRE_SCHEMA,
  STATUS_OUTPUT_WIRE_SCHEMA,
  StatusInputSchema,
  wrapDshInputSchema,
} from './schemas.ts'
import { withPartialUnverifiedBanner } from './artifacts.ts'
import { ResearchService, ResearchServiceError, sanitizeHostPaths } from './service.ts'
import type { AnswerInput, CallerPreferences, InquireInput, ReportArtifactKind } from './types.ts'

export {
  ANSWER_INPUT_WIRE_SCHEMA,
  ANSWER_OUTPUT_WIRE_SCHEMA,
  AnswerInputSchema,
  INQUIRE_INPUT_WIRE_SCHEMA,
  INQUIRE_OUTPUT_WIRE_SCHEMA,
  InquireInputSchema,
  LIST_INPUT_WIRE_SCHEMA,
  LIST_OUTPUT_WIRE_SCHEMA,
  ListInputSchema,
  REPORT_INPUT_WIRE_SCHEMA,
  REPORT_OUTPUT_WIRE_SCHEMA,
  ReportInputSchema,
  STATUS_INPUT_WIRE_SCHEMA,
  STATUS_OUTPUT_WIRE_SCHEMA,
  StatusInputSchema,
} from './schemas.ts'

const rawPackageJson: unknown = createRequire(import.meta.url)('../package.json')
const packageVersion: unknown = typeof rawPackageJson === 'object' && rawPackageJson !== null
  ? Object.getOwnPropertyDescriptor(rawPackageJson, 'version')?.value
  : undefined
if (typeof packageVersion !== 'string' || packageVersion === '') {
  throw new Error('dsh-deep-research-mcp package.json missing string version')
}

/** Server identity version 的唯一来源：包自身 package.json。 */
export const MCP_PACKAGE_VERSION = packageVersion

/** 公开暴露的 5 个 MCP 工具名闭集（单一正本，全部避开写动词防火墙）。 */
export const MCP_TOOL_NAMES = [
  'research_inquire',
  'research_status',
  'research_answer',
  'research_report',
  'research_list',
] as const

/** 默认有界长轮询时长（秒）：彻底抑制盲 LLM 轮询风暴，远低于 30s/60s 调用超时。 */
export const DEFAULT_STATUS_WAIT_SECONDS = 15

const SECRET_LIKE_RE = new RegExp(
  [
    'sk-[A-Za-z0-9_-]{8,}',
    'Bearer\\s+[A-Za-z0-9._~+/-]{8,}=*',
    'Basic\\s+[A-Za-z0-9+/=]{8,}',
    'ghp_[A-Za-z0-9]{10,}',
    '(?:DEEPSEEK_API_KEY|api[_-]?key|x-api-key)\\s*[:=]\\s*["\']?[A-Za-z0-9._-]{6,}["\']?',
    '([?&](?:token|api_key|key|secret)=)[^&\\s"\']+',
  ].join('|'),
  'gi',
)

/** 对错误或异常文本脱敏（N11/D8：绝不回显凭据原文）。 */
export function sanitizePublicError(message: string): string {
  const withoutSecrets = message.replace(SECRET_LIKE_RE, (_match, queryPrefix?: string) => {
    if (typeof queryPrefix === 'string' && queryPrefix.length > 0) {
      return `${queryPrefix}[REDACTED]`
    }
    return '[REDACTED]'
  })
  // BUG-985：公开 error 文本不得含宿主绝对路径（/Users/...、~、C:\... 等）。
  return sanitizeHostPaths(withoutSecrets)
}

/** 5 个工具静态 Wire Schema 规范化描述（用于 SHA-256 稳定性快照与 DSH PTC 契约断言）。 */
export const CANONICAL_TOOL_DEFINITIONS = [
  { name: 'research_inquire', inputSchema: INQUIRE_INPUT_WIRE_SCHEMA, outputSchema: INQUIRE_OUTPUT_WIRE_SCHEMA },
  { name: 'research_status', inputSchema: STATUS_INPUT_WIRE_SCHEMA, outputSchema: STATUS_OUTPUT_WIRE_SCHEMA },
  { name: 'research_answer', inputSchema: ANSWER_INPUT_WIRE_SCHEMA, outputSchema: ANSWER_OUTPUT_WIRE_SCHEMA },
  { name: 'research_report', inputSchema: REPORT_INPUT_WIRE_SCHEMA, outputSchema: REPORT_OUTPUT_WIRE_SCHEMA },
  { name: 'research_list', inputSchema: LIST_INPUT_WIRE_SCHEMA, outputSchema: LIST_OUTPUT_WIRE_SCHEMA },
] as const

/** 5 个工具 Schema 的确定性 SHA-256 指纹（零意外漂移保护）。 */
export const TOOL_SCHEMA_DIGEST: string = createHash('sha256')
  .update(JSON.stringify(CANONICAL_TOOL_DEFINITIONS))
  .digest('hex')

function okStructured(payload: Record<string, unknown>, extraContent?: CallToolResult['content']): CallToolResult {
  return {
    content: [
      { type: 'text', text: JSON.stringify(payload) },
      ...(extraContent ?? []),
    ],
    structuredContent: payload,
  }
}

function errJson(error: unknown): CallToolResult {
  const code = error instanceof ResearchServiceError ? error.code : 'INTERNAL_ERROR'
  const rawMessage = error instanceof Error ? error.message : String(error)
  // isError: true 时绝不发 structuredContent（对齐 MCP 2025-06-18 / DSH mcp-client 契约）
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify({ error: { code, message: sanitizePublicError(rawMessage) } }) }],
  }
}

function cleanPreferences(raw: {
  readonly method?: string | undefined
  readonly depth?: string | undefined
  readonly language?: string | undefined
  readonly audience?: string | undefined
  readonly maxAutoReruns?: number | undefined
  readonly maxDurationMs?: number | undefined
} | undefined): CallerPreferences | undefined {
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

function readResourceSafe(
  service: ResearchService,
  jobId: string,
  artifact: ReportArtifactKind,
  uri: URL,
  evidenceId?: string,
) {
  try {
    // BUG-1072 / BUG-1124：全部 7 类 MCP Resources 统一复用 getReportView 的 REPORT_NOT_READY 交付状态门。
    const status = service.getStatusView(jobId)
    if ((status.status !== 'delivered' && status.status !== 'partial_unverified') || !status.reportReady) {
      throw new ResearchServiceError(
        'REPORT_NOT_READY',
        `Report is not available while job ${jobId} is in status "${status.status}"`,
      )
    }
    const res = service.readJobArtifactRaw(jobId, artifact, evidenceId)
    // BUG-960：与 getReportView 共用同一 banner 判据（所有 text/markdown 工件，含 findings/review/evidence）。
    const text = withPartialUnverifiedBanner(res.text, { status: res.job.status, mimeType: res.mimeType })
    return {
      contents: [{
        uri: uri.href,
        mimeType: res.mimeType,
        text,
      }],
    }
  } catch (error) {
    if (error instanceof ResearchServiceError && (error.code === 'JOB_NOT_FOUND' || error.code === 'ARTIFACT_NOT_FOUND')) {
      throw new ResourceNotFoundError(uri.href)
    }
    throw new Error(sanitizePublicError(error instanceof Error ? error.message : String(error)))
  }
}

const TERMINAL_JOB_STATUSES = new Set(['delivered', 'partial_unverified', 'failed', 'aborted'])

/** BUG-984：abort 的 nextAction 按真实结果陈述——终态 job 是 no-op，绝不谎称 resumed。 */
function abortNextAction(jobId: string, status: string, wasTerminal: boolean): string {
  if (status === 'aborted' && !wasTerminal) return 'Job aborted cleanly.'
  switch (status) {
    case 'delivered':
      return `Job is already delivered; abort is a no-op. Call research_report(jobId=${JSON.stringify(jobId)}, view="brief") to read the delivered report.`
    case 'partial_unverified':
      return `Job is already partial_unverified; abort is a no-op. Call research_report(jobId=${JSON.stringify(jobId)}, view="brief") to read the unverified report.`
    case 'failed':
      return 'Job is already failed; abort is a no-op. Inspect error details before retrying with a new idempotencyKey.'
    case 'aborted':
      return 'Job is already aborted; abort is a no-op. Start a new research_inquire call if investigation is still needed.'
    default:
      return `Job is already ${status}; abort is a no-op.`
  }
}

/** 构造绑定到指定 `ResearchService` 的 V2 MCP Server（0 字节 `instructions` + 5 安全工具 + 只读 Resources）。 */
export function createResearchMcpServer(
  service: ResearchService,
  options: { readonly version?: string } = {},
): McpServer {
  // 严格不设 `instructions` 字段，确保 initialize.instructions 严格为 0 字节（过 maxInstructionBytes: 1）
  const server = new McpServer(
    { name: 'dsh-deep-research-mcp', version: options.version ?? MCP_PACKAGE_VERSION },
    {
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
      },
    },
  )

  const inquireInput = wrapDshInputSchema(InquireInputSchema, INQUIRE_INPUT_WIRE_SCHEMA)
  const statusInput = wrapDshInputSchema(StatusInputSchema, STATUS_INPUT_WIRE_SCHEMA)
  const answerInput = wrapDshInputSchema(AnswerInputSchema, ANSWER_INPUT_WIRE_SCHEMA)
  const reportInput = wrapDshInputSchema(ReportInputSchema, REPORT_INPUT_WIRE_SCHEMA)
  const listInput = wrapDshInputSchema(ListInputSchema, LIST_INPUT_WIRE_SCHEMA)

  const inquireOutput = buildDshOutputSchema(INQUIRE_OUTPUT_WIRE_SCHEMA)
  const statusOutput = buildDshOutputSchema(STATUS_OUTPUT_WIRE_SCHEMA)
  const answerOutput = buildDshOutputSchema(ANSWER_OUTPUT_WIRE_SCHEMA)
  const reportOutput = buildDshOutputSchema(REPORT_OUTPUT_WIRE_SCHEMA)
  const listOutput = buildDshOutputSchema(LIST_OUTPUT_WIRE_SCHEMA)

  // ── Tool 1: research_inquire ───────────────────────────────────────────────
  server.registerTool(
    'research_inquire',
    {
      title: 'Inquire Deep Research',
      description: [
        'Start an asynchronous multi-agent deep-research investigation (typical duration: 3-12 minutes for full research, 1-3 minutes for quick_factual) and immediately return a jobId.',
        'Use this when a question needs primary-source web evidence, cross-source verification, and adversarial Critic review rather than a single quick lookup.',
        `Built-in methods (preferences.method): ${BUILTIN_METHODS_HINT}.`,
        'After calling this tool, monitor progress with research_status(jobId, waitSeconds=20) instead of tight-looping; pass an idempotencyKey when retrying.',
      ].join(' '),
      inputSchema: inquireInput,
      outputSchema: inquireOutput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        // BUG-981：无 idempotencyKey 的同参重复调用会新建 job，不能宣称幂等；带 key 的去重走 service 指纹。
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    (args): CallToolResult => {
      try {
        const prefs = cleanPreferences(args.preferences)
        const inquireParams: InquireInput = {
          topic: args.topic,
          ...(args.context !== undefined ? { context: args.context } : {}),
          ...(args.hitlMode !== undefined ? { hitlMode: args.hitlMode } : {}),
          ...(prefs !== undefined ? { preferences: prefs } : {}),
          ...(args.idempotencyKey !== undefined ? { idempotencyKey: args.idempotencyKey } : {}),
        }
        const { job, deduplicated } = service.inquire(inquireParams)
        return okStructured({
          jobId: job.jobId,
          topic: job.topic,
          status: job.status,
          hitlMode: job.hitlMode,
          deduplicated,
          createdAt: job.createdAt,
          nextAction: `Job ${job.jobId} is ${job.status}. Call research_status(jobId=${JSON.stringify(job.jobId)}, waitSeconds=20) to wait for stage transitions, clarification questions, or completion.`,
        })
      } catch (error) {
        return errJson(error)
      }
    },
  )

  // ── Tool 2: research_status ────────────────────────────────────────────────
  server.registerTool(
    'research_status',
    {
      title: 'Deep Research Status',
      description: [
        'Query lifecycle status, real-time pipeline stage, evidence count, Critic readiness, and any pending clarification question of a deep-research job.',
        'Supports bounded long-polling via waitSeconds (0-25, default 15): returns immediately if the job is already suspended/terminal or transitions stage; pass waitSeconds=0 for an instant snapshot.',
        'If status is suspended_waiting_caller and pendingQuestion.mustAskUser is true (or recommendedAnswers is empty), DO NOT guess or call use_recommended—ask the end user unless you already hold explicit business context.',
        'If status is partial_unverified, Critic verification did NOT pass; inspect the report and disclose unverified caveats to the end user.',
      ].join(' '),
      inputSchema: statusInput,
      outputSchema: statusOutput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args, ctx): Promise<CallToolResult> => {
      try {
        const waitSec = args.waitSeconds ?? DEFAULT_STATUS_WAIT_SECONDS
        const signal = ctx.mcpReq.signal
        const progressToken = ctx.mcpReq._meta?.progressToken
        let tick = 0
        const view = await service.waitForStatusChange(
          args.jobId,
          waitSec,
          signal,
          progressToken !== undefined
            ? async (snap) => {
                tick += 1
                await ctx.mcpReq.notify({
                  method: 'notifications/progress',
                  params: {
                    progressToken,
                    progress: tick,
                    message: `stage=${snap.progress.stage}, evidence=${snap.progress.evidenceCount}, elapsed=${snap.progress.elapsedSec}s`,
                  },
                })
              }
            : undefined,
        )
        const payload: Record<string, unknown> = {
          ...view,
          ...(view.error !== undefined
            ? { error: { code: view.error.code, message: sanitizePublicError(view.error.message) } }
            : {}),
        }
        return okStructured(payload)
      } catch (error) {
        return errJson(error)
      }
    },
  )

  // ── Tool 3: research_answer ────────────────────────────────────────────────
  server.registerTool(
    'research_answer',
    {
      title: 'Answer or Abort Deep Research',
      description: [
        'Respond to a suspended deep-research job (action="reply_question" or "use_recommended" with exact pendingQuestion.questionId) or terminate a running/queued job (action="abort").',
        'For multi-question cards, pass answers=[{ id, selected?, custom? }] matching each QuestionItem.id. Never call use_recommended on clarification cards without explicit recommendedAnswers (rejected with NO_RECOMMENDED_ANSWER).',
        'Aborting a job isolates termination strictly to the target jobId and never affects concurrent sibling jobs.',
      ].join(' '),
      inputSchema: answerInput,
      outputSchema: answerOutput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args): Promise<CallToolResult> => {
      try {
        // BUG-1220：工具层不得把 action 不允许的冲突字段静默丢掉——完整透传给 service，
        // 让 service 的 INVALID_ARGUMENT 守卫（BUG-1125 / BUG-1181）在 MCP 入口也真正生效。
        let input: AnswerInput & Record<string, unknown>
        if (args.action === 'abort') {
          input = {
            jobId: args.jobId,
            action: 'abort',
            ...(args.questionId !== undefined ? { questionId: args.questionId } : {}),
            ...(args.reason !== undefined ? { reason: args.reason } : {}),
            ...(args.answers !== undefined ? { answers: args.answers } : {}),
            ...(args.selected !== undefined ? { selected: args.selected } : {}),
            ...(args.custom !== undefined ? { custom: args.custom } : {}),
          }
        } else if (args.action === 'use_recommended') {
          if (typeof args.questionId !== 'string' || args.questionId.trim() === '') {
            throw new ResearchServiceError('MISSING_QUESTION_ID', 'questionId is required for use_recommended')
          }
          input = {
            jobId: args.jobId,
            action: 'use_recommended',
            questionId: args.questionId,
            ...(args.reason !== undefined ? { reason: args.reason } : {}),
            ...(args.answers !== undefined ? { answers: args.answers } : {}),
            ...(args.selected !== undefined ? { selected: args.selected } : {}),
            ...(args.custom !== undefined ? { custom: args.custom } : {}),
          }
        } else {
          if (typeof args.questionId !== 'string' || args.questionId.trim() === '') {
            throw new ResearchServiceError('MISSING_QUESTION_ID', 'questionId is required for reply_question')
          }
          const cleanedAnswers = args.answers?.map(item => ({
            id: item.id,
            ...(item.selected !== undefined ? { selected: item.selected } : {}),
            ...(item.custom !== undefined ? { custom: item.custom } : {}),
          }))
          input = {
            jobId: args.jobId,
            action: 'reply_question',
            questionId: args.questionId,
            ...(cleanedAnswers !== undefined ? { answers: cleanedAnswers } : {}),
            ...(args.selected !== undefined ? { selected: args.selected } : {}),
            ...(args.custom !== undefined ? { custom: args.custom } : {}),
            ...(args.reason !== undefined ? { reason: args.reason } : {}),
          }
        }
        const wasTerminal = args.action === 'abort'
          ? TERMINAL_JOB_STATUSES.has(service.getStatus(args.jobId).status)
          : false
        const job = await service.answer(input)
        return okStructured({
          jobId: job.jobId,
          status: job.status,
          updatedAt: job.updatedAt,
          nextAction: args.action === 'abort'
            ? abortNextAction(job.jobId, job.status, wasTerminal)
            : `Answer accepted and job ${job.jobId} resumed. Call research_status(jobId=${JSON.stringify(job.jobId)}, waitSeconds=20) to track progress.`,
        })
      } catch (error) {
        return errJson(error)
      }
    },
  )

  // ── Tool 4: research_report ────────────────────────────────────────────────
  server.registerTool(
    'research_report',
    {
      title: 'Get Deep Research Report',
      description: [
        'Retrieve a completed (delivered) or unverified draft (partial_unverified) research report, section, Critic audit, or supporting evidence card.',
        'Defaults to view="brief" (executive summary + Critic readiness counts + heading outline + 6000-char preview) to protect caller context windows.',
        'Pass view="full" with offset/maxChars (or section="<heading>") to paginate full prose; pass view="artifact" with artifact="evidence_list"|"evidence"|"review"|"readiness"|"findings" to inspect provenance. Never try to read local host paths directly.',
        'When status="partial_unverified" or verified=false, explicitly inform the end user that Critic verification did not pass.',
      ].join(' '),
      inputSchema: reportInput,
      outputSchema: reportOutput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args): CallToolResult => {
      try {
        const view = service.getReportView(args.jobId, {
          ...(args.view !== undefined ? { view: args.view } : {}),
          ...(args.section !== undefined ? { section: args.section } : {}),
          ...(args.artifact !== undefined ? { artifact: args.artifact } : {}),
          ...(args.evidenceId !== undefined ? { evidenceId: args.evidenceId } : {}),
          ...(args.offset !== undefined ? { offset: args.offset } : {}),
          ...(args.maxChars !== undefined ? { maxChars: args.maxChars } : {}),
        })
        const resourceLinkBlock = {
          type: 'resource_link' as const,
          uri: view.resourceUri,
          name: `${view.jobId}/${view.artifact}`,
          mimeType: view.artifact === 'readiness' || view.artifact === 'evidence_list' ? 'application/json' : 'text/markdown',
          description: `Deep Research ${view.artifact} artifact for job ${view.jobId}`,
        }
        return okStructured({ ...view }, [resourceLinkBlock])
      } catch (error) {
        return errJson(error)
      }
    },
  )

  // ── Tool 5: research_list ──────────────────────────────────────────────────
  server.registerTool(
    'research_list',
    {
      title: 'List Deep Research Jobs',
      description: 'List recent and active deep-research jobs (newest first) with status, verified flag, and Critic readiness. Use this after conversation compaction or reconnect to recover a jobId.',
      inputSchema: listInput,
      outputSchema: listOutput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args): CallToolResult => {
      try {
        const listed = service.listJobs({
          ...(args.status !== undefined ? { status: args.status } : {}),
          ...(args.limit !== undefined ? { limit: args.limit } : {}),
        })
        return okStructured({ jobs: listed.jobs, total: listed.total })
      } catch (error) {
        return errJson(error)
      }
    },
  )

  // ── Read-Only MCP Resources Mirror ─────────────────────────────────────────
  server.registerResource(
    'methods-catalog',
    'deep-research://methods',
    {
      title: 'Deep Research Built-In Methods',
      description: 'Canonical catalog of built-in research methods, effort bands, output shapes, and baseline verification disciplines.',
      mimeType: 'application/json',
    },
    (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify({
          methods: BUILTIN_METHODS,
          effortBands: EFFORT_BANDS,
          outputShapes: OUTPUT_SHAPES,
          baselineDisciplines: BASELINE_DISCIPLINES,
        }, null, 2),
      }],
    }),
  )

  server.registerResource(
    'jobs-catalog',
    'deep-research://jobs',
    {
      title: 'Deep Research Jobs List',
      description: 'Recent and active deep-research jobs managed by this MCP server.',
      mimeType: 'application/json',
    },
    (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(service.listJobs({ limit: 50 }), null, 2),
      }],
    }),
  )

  const registerJobResource = (
    name: string,
    suffix: string,
    artifact: Exclude<ReportArtifactKind, 'evidence'>,
    title: string,
    mimeType: string,
  ): void => {
    server.registerResource(
      name,
      new ResourceTemplate(`deep-research://jobs/{jobId}/${suffix}`, { list: undefined }),
      { title, mimeType },
      (uri, variables) => {
        const jobId = Array.isArray(variables.jobId) ? (variables.jobId[0] ?? '') : (variables.jobId ?? '')
        return readResourceSafe(service, jobId, artifact, uri)
      },
    )
  }

  registerJobResource('job-report', 'report', 'readable', 'Deep Research Final Report', 'text/markdown')
  // BUG-982：final 审计终稿有独立 URI（/report 服务 readable，两者不得共用同一资源）。
  registerJobResource('job-final', 'final', 'final', 'Deep Research Final Audit Report', 'text/markdown')
  registerJobResource('job-readiness', 'readiness', 'readiness', 'Critic Readiness Verdict (JSON)', 'application/json')
  registerJobResource('job-review', 'review', 'review', 'Critic Review Markdown', 'text/markdown')
  registerJobResource('job-findings', 'findings', 'findings', 'Intermediate Findings Markdown', 'text/markdown')
  registerJobResource('job-evidence-list', 'evidence', 'evidence_list', 'Evidence Cards Catalog (JSON)', 'application/json')

  server.registerResource(
    'job-evidence-card',
    new ResourceTemplate('deep-research://jobs/{jobId}/evidence/{evidenceId}', { list: undefined }),
    { title: 'Deep Research Evidence Card', mimeType: 'text/markdown' },
    (uri, variables) => {
      const jobId = Array.isArray(variables.jobId) ? (variables.jobId[0] ?? '') : (variables.jobId ?? '')
      const rawEvidenceId = Array.isArray(variables.evidenceId) ? (variables.evidenceId[0] ?? '') : (variables.evidenceId ?? '')
      // BUG-1068：与 service.ts resourceUri 拼装的 encodeURIComponent 对称解码并拦截穿越字符。
      let evidenceId: string
      try {
        evidenceId = decodeURIComponent(rawEvidenceId)
      } catch {
        throw new Error('INVALID_EVIDENCE_ID: malformed percent-encoding in evidence resource URI')
      }
      if (evidenceId.includes('/') || evidenceId.includes('\\') || evidenceId.includes('..')) {
        throw new Error('INVALID_EVIDENCE_ID: evidence resource identifier must not contain path separators or traversal')
      }
      return readResourceSafe(service, jobId, 'evidence', uri, evidenceId)
    },
  )

  return server
}
