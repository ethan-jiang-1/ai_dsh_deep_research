/**
 * Host 半：Lead 专属确定性双窄工具 `review_record_verdicts` 与 `bundle_freeze_delivery`（M1.3）。
 *
 * 仅挂载于 `presets/lead.patch.yml`（绝不进根 `cordis.patch.yml`，防跨 preset 泄漏）。
 * 两工具均执行严格的顶层 Lead 鉴权与写前全验（零半成品脏盘）：
 *   1. `review_record_verdicts`：经 `ctx.sessionQuery.observeSession` 直读多个 Critic child 会话，
 *      核验 preset=critic、depth>=1、parentSession=当前 Lead、零写工具调用，无损提取 `batches[].raw`
 *      并经 `verdicts-schema` 机械投影与校验，原子写入不可覆写的 `review/verdicts-r<round>.json`；
 *   2. `bundle_freeze_delivery`：按与 `present` 守卫同口径的前置验盘（含 v3 内容哈希绑定），
 *      原子冻结 `final/vN.md`、自动修正首段 canonical 指针并过门 C 写 `final/readable-vN.md`、
 *      校验并复制 `final/brief-vN.json`，返回按读者版首位排好序的 `presentFiles`。
 */
import type { Context } from '@deepseek-ai/cordis'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { resolveAssemblyCaller } from './host/assembly-preset.ts'
import { ensureSafeBundleSubdir, resolveBundleTarget, validateSafeInt } from './host/bundle-target.ts'
import { getOptionalHostService } from './host/dsh-seam.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from './method-library-io.ts'
import { commitFrozenFiles, type FreezeTransactionFile } from './host/freeze-transaction.ts'
import { readerGateCandidateProblemsOf } from './host/reader-gate-core.ts'
import { claimCoverageProblemsForBundle, NODE_CLAIM_COVERAGE_IO } from './host/claim-coverage.ts'
import { durableAgentPresetOf, writeBundleSlugsOf, WRITE_TOOLS } from './lib/events/journal-wire.ts'
import {
  decisionsLines,
  isHitl2DecisionMention,
  parseReadinessDeclaration,
  readinessOfSources,
  runTypeFromQuestionText,
  verifyReadinessFinalBinding,
} from './lib/review/review-readiness.ts'
import { parseBriefDocument } from './lib/run/brief-schema.ts'
import { decodeClaims } from './lib/run/claims-verdicts.ts'
import { finalVersionOf } from './lib/run/final-target.ts'
import { RUN_SLUG } from './lib/run/run-context.ts'
import {
  MAX_ROUNDS,
  nextVerbatimTextIndex,
  parseClaims,
  parseRawVerdicts,
  parseVerdicts,
  projectVerdict,
  verdictClaimRuleProblems,
  validateVerdictsFile,
  type VerdictBatch,
  type VerdictRow,
} from './lib/run/verdicts-schema.ts'
import { parseStrictJson } from './lib/shared/json-strict.ts'
import { asRecord } from './lib/shared/text-fold.ts'

/** Cordis 插件名。 */
export const name = 'research-tools'

/** Top-level inject 仅声明 tools 服务；`sessionQuery` 与 `subagents` 按需从 Host 读取。 */
export const inject = ['tools'] as const

const VERIFIER_WRITE_TOOLS: ReadonlySet<string> = new Set([...WRITE_TOOLS, 'bash', 'pwsh'])
const CANONICAL_HEADER_POINTER_RE = /(对应\s*canonical\s*[:：]\s*)final\.md\b/i

interface SessionObservationLike {
  readonly header: Readonly<Record<string, unknown>>
  readonly data: { readEvents(): Promise<readonly unknown[]> }
  [Symbol.dispose](): void
}

interface SessionQueryLike {
  observeSession(
    sessionId: string,
    options?: { readonly projectionMode?: 'none' | 'full'; readonly signal?: AbortSignal },
  ): Promise<SessionObservationLike>
}

interface SubagentsLike {
  rootOf?(agent: unknown): unknown
}

interface VerdictCounts {
  readonly supported: number
  readonly partially_supported: number
  readonly unsupported: number
  readonly unverifiable: number
}

interface RecordVerdictsOutcome {
  readonly bundle: string
  readonly round: number
  readonly path: string
  readonly batches: number
  readonly total: number
  readonly counts: VerdictCounts
  missingCritical: string[]
}

interface PresentFileSpec {
  path: string
  description: string
}

interface FreezeDeliveryOutcome {
  readonly bundle: string
  readonly version: number
  readonly finalSha256: string
  frozenFiles: string[]
  presentFiles: PresentFileSpec[]
}

function logResearchTool(ctx: Context, level: 'info' | 'warn', message: string): void {
  const rawLogger: unknown = Reflect.get(ctx, 'logger')
  if (typeof rawLogger !== 'object' || rawLogger === null) return
  const line = `[deep-research:research-tools] ${message}`
  const method: unknown = Reflect.get(rawLogger, level)
  if (typeof method === 'function') Reflect.apply(method, rawLogger, [line])
}

function requireTopLevelLeadSession(
  ctx: Context,
  exec: ToolRunContext,
  toolName: string,
): { readonly cwd: string; readonly sessionId: string } {
  const agent = exec.agent
  const session = agent?.session
  const caller = session === undefined ? undefined : resolveAssemblyCaller(ctx, exec)
  const subagents = getOptionalHostService(ctx, 'subagents') as SubagentsLike | undefined
  let isSubagent = session?.header.origin === 'subagent'
  if (!isSubagent && agent !== undefined && typeof subagents?.rootOf === 'function') {
    try {
      const root = subagents.rootOf(agent)
      if (root !== undefined && root !== agent) isSubagent = true
    } catch {
      /* @silent-catch: 无活跃根会话时回退 header.origin 判定 */
    }
  }
  if (session === undefined || caller?.preset !== 'lead' || isSubagent) {
    throw new Error(`[RT_UNAUTHORIZED_PRESET] ${toolName} 只允许顶层 Lead 会话调用`)
  }
  const cwd = session.header.cwd
  if (typeof cwd !== 'string' || cwd.trim() === '') {
    throw new Error(`[RT_MISSING_CWD] ${toolName} 需要带有效 cwd 的顶层 Lead 会话`)
  }
  return { cwd, sessionId: String(session.id) }
}

function extractChildFacts(
  header: Readonly<Record<string, unknown>>,
  events: readonly unknown[],
): {
  readonly preset: string | null
  readonly depth: number | null
  readonly parentSession: string | null
  readonly writeToolsUsed: readonly string[]
  readonly assistantTexts: readonly string[]
  readonly finalAssistantText: string | null
} {
  const syntheticSessionEvent: Record<string, unknown> = { type: 'session', ...header }
  const preset = durableAgentPresetOf([syntheticSessionEvent, ...events])
  const depth = typeof header.delegationDepth === 'number' && Number.isSafeInteger(header.delegationDepth)
    ? header.delegationDepth
    : null
  const parentSession = typeof header.parentSession === 'string' && header.parentSession.trim() !== ''
    ? header.parentSession
    : null

  const writeToolsUsed: string[] = []
  const assistantTexts: string[] = []
  let finalAssistantText: string | null = null
  for (const rawEv of events) {
    const ev = asRecord(rawEv)
    if (ev === null) continue
    const data = asRecord(ev.data)
    if (ev.type === 'tool/call') {
      const toolName = data?.name
      if (typeof toolName === 'string' && VERIFIER_WRITE_TOOLS.has(toolName)) {
        writeToolsUsed.push(toolName)
      }
    } else if (ev.type === 'assistant/message') {
      const message = asRecord(data?.message)
      const content = message?.content
      if (!Array.isArray(content)) continue
      const parts: string[] = []
      for (const block of content) {
        const rec = asRecord(block)
        if (rec?.type === 'text' && typeof rec.text === 'string') parts.push(rec.text)
      }
      const joined = parts.join('\n')
      if (joined.trim() !== '') {
        assistantTexts.push(joined)
        finalAssistantText = joined
      }
    }
  }
  return { preset, depth, parentSession, writeToolsUsed, assistantTexts, finalAssistantText }
}

function readSafeExistingText(cwd: string, relPath: string): string | null {
  const abs = safeWorkspaceFilePath(cwd, relPath, { createDir: false })
  if (!existsSync(abs)) return null
  return readFileSync(abs, 'utf8')
}

function readSafeExistingUtf8(cwd: string, relPath: string, label: string): string | null {
  const abs = safeWorkspaceFilePath(cwd, relPath, { createDir: false })
  if (!existsSync(abs)) return null
  const bytes = readFileSync(abs)
  const text = bytes.toString('utf8')
  if (!Buffer.from(text, 'utf8').equals(bytes)) {
    throw new Error(`[RT_INVALID_ENCODING] ${label} 不是合法 UTF-8；拒绝把字节与字符串重编码混用后冻结`)
  }
  return text
}

interface PriorVerdictRound {
  readonly round: number
  readonly batches: readonly VerdictBatch[]
}

async function readObservedEvents(
  sessionQuery: SessionQueryLike,
  sessionId: string,
): Promise<readonly unknown[]> {
  const observation = await sessionQuery.observeSession(sessionId, { projectionMode: 'none' })
  try {
    return await observation.data.readEvents()
  } finally {
    observation[Symbol.dispose]()
  }
}

function readPriorVerdictRounds(cwd: string, bundleRelPrefix: string, round: number): PriorVerdictRound[] {
  const prior: PriorVerdictRound[] = []
  for (let r = 1; r < round; r += 1) {
    const rel = `${bundleRelPrefix}review/verdicts-r${r}.json`
    const text = readSafeExistingText(cwd, rel)
    if (text === null) {
      throw new Error(`[RT_MISSING_PRIOR_ROUND] 第 ${round} 轮之前缺少 ${rel}——不得跳过前轮直接记录`)
    }
    const problems = validateVerdictsFile(text, r)
    const parsed = parseVerdicts(text)
    if (problems.length > 0 || parsed.value === null) {
      throw new Error(`[RT_PRIOR_VERDICTS_INVALID] ${rel} 不合法：${problems.map(p => p.detail).join('；') || parsed.problems.map(p => p.detail).join('；')}`)
    }
    prior.push({ round: r, batches: parsed.value.batches })
  }
  return prior
}

function priorCursorForSession(
  priorRounds: readonly PriorVerdictRound[],
  sessionId: string,
  assistantTexts: readonly string[],
): { readonly cursor: number; readonly problem: string | null } {
  let cursor = -1
  for (const round of priorRounds) {
    for (const batch of round.batches) {
      if (batch.session !== sessionId) continue
      const matched = nextVerbatimTextIndex(batch.raw, assistantTexts, cursor)
      if (matched < 0) {
        return {
          cursor,
          problem: `sessions ${sessionId} 的前轮 r${round.round} 原文无法在当前助手正文序列中复核（cursor=${cursor}）——禁止跨轮复用已消费的 child 会话`,
        }
      }
      cursor = matched
    }
  }
  return { cursor, problem: null }
}

function normalizeReadableCanonicalPointer(text: string, version: number): string {
  return text.replace(CANONICAL_HEADER_POINTER_RE, `$1final/v${version}.md`)
}

const RECORD_VERDICTS_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    round: { type: 'number', required: true },
    path: { type: 'string', required: true },
    batches: { type: 'number', required: true },
    total: { type: 'number', required: true },
    counts: {
      type: 'object',
      required: true,
      additionalProperties: false,
      properties: {
        supported: { type: 'number', required: true },
        partially_supported: { type: 'number', required: true },
        unsupported: { type: 'number', required: true },
        unverifiable: { type: 'number', required: true },
      },
    },
    missingCritical: { type: 'array', required: true, items: { type: 'string' } },
  },
} as const

const FREEZE_DELIVERY_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    version: { type: 'number', required: true },
    finalSha256: { type: 'string', required: true },
    frozenFiles: { type: 'array', required: true, items: { type: 'string' } },
    presentFiles: {
      type: 'array',
      required: true,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          path: { type: 'string', required: true },
          description: { type: 'string', required: true },
        },
      },
    },
  },
} as const

/**
 * 注册 Lead 专属双窄工具：`review_record_verdicts` 与 `bundle_freeze_delivery`。
 * @param ctx - host context。
 */
export function apply(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'review_record_verdicts',
    description: '由顶层 Lead 在本轮 Critic claim-verdict 子会话全部返回后调用：直接从宿主会话日志无损读取各批 Critic 原文、核验身份/父会话归属/只读纪律与 critical 覆盖，自动投影并原子写入 review/verdicts-r<round>.json，返回精确四值计数。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
      round: { type: 'number', required: true, description: '审查轮次（1 或 2，不可覆写已存在轮次）' },
      sessions: {
        type: 'array',
        required: true,
        items: { type: 'string' },
        description: '本轮各批 Critic child 会话 ID 列表（按批次顺序，每批至少一条裁决）',
      },
    },
    output: {
      schema: RECORD_VERDICTS_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已落盘 ${value.path}（round=${value.round}, batches=${value.batches}, total=${value.total}, supported=${value.counts.supported}, partially_supported=${value.counts.partially_supported}, unsupported=${value.counts.unsupported}, unverifiable=${value.counts.unverifiable}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    async execute(args, exec): Promise<RecordVerdictsOutcome> {
      try {
        const { cwd, sessionId: leadSessionId } = requireTopLevelLeadSession(ctx, exec, 'review_record_verdicts')
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')
        const round = validateSafeInt(args.round, 'round', 1, MAX_ROUNDS, 'RT')

        if (!Array.isArray(args.sessions) || args.sessions.length === 0) {
          throw new Error('[RT_INVALID_SESSIONS] sessions 必须是非空 child 会话 ID 数组')
        }
        const sessionIds: string[] = []
        const seenSessions = new Set<string>()
        for (const rawId of args.sessions) {
          const id = typeof rawId === 'string' ? rawId.trim() : ''
          if (id === '') throw new Error('[RT_INVALID_SESSIONS] sessions 含空会话 ID')
          if (seenSessions.has(id)) throw new Error(`[RT_INVALID_SESSIONS] sessions 含重复会话 ID：${id}`)
          seenSessions.add(id)
          sessionIds.push(id)
        }

        const verdictsRel = `${bundleRelPrefix}review/verdicts-r${round}.json`
        const verdictsAbs = safeWorkspaceFilePath(cwd, verdictsRel, { createDir: false })
        if (existsSync(verdictsAbs)) {
          throw new Error(`[RT_VERDICTS_EXISTS] ${verdictsRel} 已存在，禁止覆写历史轮次裁决`)
        }

        const claimsText = readSafeExistingText(cwd, `${bundleRelPrefix}review/claims.json`)
        if (claimsText === null) {
          throw new Error(`[RT_MISSING_CLAIMS] 缺少 ${bundleLabel}/review/claims.json，请先落盘 claim 表`)
        }
        const parsedClaims = parseClaims(claimsText)
        if (parsedClaims.value === null || parsedClaims.problems.length > 0) {
          throw new Error(`[RT_INVALID_CLAIMS] review/claims.json 不合法：${parsedClaims.problems.map(p => p.detail).join('；')}`)
        }
        const knownClaimIds = new Set(parsedClaims.value.claims.map(c => c.id))
        const criticalClaimIds = parsedClaims.value.claims.filter(c => c.critical).map(c => c.id)
        const claimsById = new Map(parsedClaims.value.claims.map(c => [c.id, c]))
        const priorRounds = readPriorVerdictRounds(cwd, bundleRelPrefix, round)

        const sessionQuery = getOptionalHostService(ctx, 'sessionQuery') as SessionQueryLike | undefined
        if (sessionQuery === undefined || typeof sessionQuery.observeSession !== 'function') {
          throw new Error('[RT_NO_SESSION_QUERY] 宿主未提供 sessionQuery.observeSession，无法无损读取 Critic child 会话')
        }
        const leadEvents = await readObservedEvents(sessionQuery, leadSessionId)
        const leadSlugs = writeBundleSlugsOf(leadEvents, RUN_SLUG, { workspaceRoot: cwd })
        const bundleSlug = (bundleLabel.split(/[\\/]/).pop() ?? bundleLabel).replace(/^drt_/i, '')
        if (!leadSlugs.has(bundleSlug)) {
          throw new Error(`[RT_NOT_BUNDLE_LEAD] 当前 Lead 会话没有写过 ${bundleLabel}（write 绑定=${JSON.stringify([...leadSlugs])}）；不得记录非本 bundle Lead 的 Critic 裁决`)
        }

        const batches: VerdictBatch[] = []
        const verdicts: VerdictRow[] = []
        const seenClaimIds = new Set<string>()
        for (const [i, childId] of sessionIds.entries()) {
          const observation = await sessionQuery.observeSession(childId, { projectionMode: 'none' })
          let facts: ReturnType<typeof extractChildFacts>
          try {
            const events = await observation.data.readEvents()
            facts = extractChildFacts(observation.header, events)
          } finally {
            observation[Symbol.dispose]()
          }

          if (facts.preset !== 'critic') {
            throw new Error(`[RT_NON_CRITIC_SESSION] sessions[${i}] (${childId}) 预设为 ${facts.preset ?? 'unknown'}，必须是 critic`)
          }
          if (facts.depth === null || facts.depth < 1) {
            throw new Error(`[RT_INVALID_DEPTH] sessions[${i}] (${childId}) delegationDepth=${String(facts.depth)}，必须是独立 child（>=1）`)
          }
          if (facts.parentSession !== leadSessionId) {
            throw new Error(`[RT_PARENT_MISMATCH] sessions[${i}] (${childId}) 的 parentSession=${facts.parentSession ?? 'null'} 与当前 Lead 会话 ${leadSessionId} 不一致（禁止跨 run 重放）`)
          }
          if (facts.writeToolsUsed.length > 0) {
            throw new Error(`[RT_VERIFIER_WROTE] sessions[${i}] (${childId}) 违规调用了写/执行工具：${[...new Set(facts.writeToolsUsed)].join(', ')}`)
          }
          if (facts.finalAssistantText === null) {
            throw new Error(`[RT_EMPTY_CHILD_OUTPUT] sessions[${i}] (${childId}) 未产出有效文本裁决正文`)
          }
          const priorCursor = priorCursorForSession(priorRounds, childId, facts.assistantTexts)
          if (priorCursor.problem !== null) {
            throw new Error(`[RT_STALE_CHILD_SESSION] sessions[${i}] (${childId}) ${priorCursor.problem}`)
          }
          if (nextVerbatimTextIndex(facts.finalAssistantText, facts.assistantTexts, priorCursor.cursor) < 0) {
            throw new Error(`[RT_STALE_CHILD_SESSION] sessions[${i}] (${childId}) 的本轮最终正文未出现在前轮 cursor 之后——同一 child 会话不得跨轮复用已消费正文`)
          }
          const parsedRaw = parseRawVerdicts(facts.finalAssistantText)
          if (!parsedRaw.ok || !Array.isArray(parsedRaw.value)) {
            throw new Error(`[RT_INVALID_CHILD_JSON] sessions[${i}] (${childId}) 正文不是合法 JSON 裁决数组`)
          }
          if (parsedRaw.value.length === 0) {
            throw new Error(`[RT_EMPTY_CHILD_BATCH] sessions[${i}] (${childId}) 的裁决数组为空——每批至少一条裁决`)
          }
          batches.push({ session: childId, preset: 'critic', depth: facts.depth, raw: facts.finalAssistantText })
          for (const rawItem of parsedRaw.value) {
            const rec = asRecord(rawItem)
            if (rec === null || typeof rec.claim_id !== 'string' || rec.claim_id.trim() === '') {
              throw new Error(`[RT_INVALID_CHILD_JSON] sessions[${i}] (${childId}) 含缺 claim_id 或非对象裁决条目`)
            }
            const projected = projectVerdict(rec)
            const rawUrls = projected.rechecked_urls
            if (!Array.isArray(rawUrls) || !rawUrls.every((u): u is string => typeof u === 'string')) {
              throw new Error(`[RT_INVALID_CHILD_JSON] sessions[${i}] (${childId}) 含非法 rechecked_urls`)
            }
            const row: VerdictRow = {
              claim_id: rec.claim_id,
              batch: i,
              verdict: projected.verdict,
              quote: projected.quote,
              reason: projected.reason,
              rechecked_urls: [...rawUrls],
              source_tier_ok: projected.source_tier_ok,
            }
            if (!knownClaimIds.has(row.claim_id)) {
              throw new Error(`[RT_UNKNOWN_CLAIM] sessions[${i}] (${childId}) 裁决了不在 claims.json 中的 claim_id：${row.claim_id}`)
            }
            if (seenClaimIds.has(row.claim_id)) {
              throw new Error(`[RT_DUPLICATE_CLAIM] 同一 claim ${row.claim_id} 在本轮出现重复裁决——每个 claim 每轮只能有一条裁决`)
            }
            seenClaimIds.add(row.claim_id)
            verdicts.push(row)
          }
        }

        const coveredIds = new Set(verdicts.map(v => v.claim_id))
        const missingCritical = criticalClaimIds.filter(id => !coveredIds.has(id))
        if (missingCritical.length > 0) {
          throw new Error(`[RT_MISSING_CRITICAL] 本轮裁决漏覆盖 critical claim：${missingCritical.join(', ')}（必须补齐全部 critical 后再落盘）`)
        }

        const payload = { version: 1, round, batches, verdicts }
        const serialized = `${JSON.stringify(payload, null, 2)}\n`
        const selfProblems = [
          ...validateVerdictsFile(serialized, round),
          ...verdictClaimRuleProblems({
            claimsById,
            verdicts,
            where: `review/verdicts-r${round}.json`,
          }),
        ]
        if (selfProblems.length > 0) {
          throw new Error(`[RT_VERDICTS_SCHEMA_FAILED] 生成的 verdicts-r${round}.json 未通过自检：${selfProblems.map(p => p.detail).join('；')}`)
        }

        const counts: VerdictCounts = {
          supported: verdicts.filter(v => v.verdict === 'supported').length,
          partially_supported: verdicts.filter(v => v.verdict === 'partially_supported').length,
          unsupported: verdicts.filter(v => v.verdict === 'unsupported').length,
          unverifiable: verdicts.filter(v => v.verdict === 'unverifiable').length,
        }

        ensureSafeBundleSubdir(cwd, bundleAbs, 'review', 'RT_INVALID_REVIEW_DIR', true)
        writeWorkspaceFileAtomic(cwd, verdictsRel, serialized, { createDir: false })

        logResearchTool(ctx, 'info', `event=record_verdicts_ok bundle=${bundleLabel} round=${round} batches=${batches.length} total=${verdicts.length}`)
        return {
          bundle: bundleLabel,
          round,
          path: verdictsRel,
          batches: batches.length,
          total: verdicts.length,
          counts,
          missingCritical: [],
        }
      } catch (error) {
        const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
        logResearchTool(ctx, 'warn', `event=record_verdicts_error reason=${reason}`)
        throw error instanceof Error ? error : new Error(String(error))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Record claim verdicts', kind: 'other' }),
  }))

  ctx.tools.register(defineTool({
    name: 'bundle_freeze_delivery',
    description: '由顶层 Lead 在用户 HITL2 定稿并回写 question.md §Decisions 后调用：核验交付前置（含 v3 内容哈希绑定与门 C），原子冻结复制 final/vN.md、自动修正首段指针写 final/readable-vN.md 及可选 final/brief-vN.json，返回读者版首位的 presentFiles。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
      version: { type: 'number', description: '可选目标版本号 N（正整数）；省略时自动取现有最高 final/v*.md + 1（无则 1）' },
    },
    output: {
      schema: FREEZE_DELIVERY_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已冻结 ${value.bundle} v${value.version}（sha256=${value.finalSha256.slice(0, 12)}…，files=${value.frozenFiles.join(', ')}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<FreezeDeliveryOutcome> {
      try {
        const { cwd } = requireTopLevelLeadSession(ctx, exec, 'bundle_freeze_delivery')
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')

        const finalDirAbs = ensureSafeBundleSubdir(cwd, bundleAbs, 'final', 'RT_INVALID_FINAL_DIR', false)
        const existingVersions = existsSync(finalDirAbs)
          ? readdirSync(finalDirAbs)
            .map(entryName => finalVersionOf(entryName))
            .filter((v): v is number => v !== null)
          : []
        const version = args.version === undefined
          ? (existingVersions.length > 0 ? Math.max(...existingVersions) + 1 : 1)
          : validateSafeInt(args.version, 'version', 1, 999, 'RT')

        const targetFinalRel = `${bundleRelPrefix}final/v${version}.md`
        const targetReadableRel = `${bundleRelPrefix}final/readable-v${version}.md`
        const targetBriefRel = `${bundleRelPrefix}final/brief-v${version}.json`
        for (const rel of [targetFinalRel, targetReadableRel, targetBriefRel]) {
          if (existsSync(safeWorkspaceFilePath(cwd, rel, { createDir: false }))) {
            throw new Error(`[RT_VERSION_EXISTS] ${rel} 已存在，禁止覆写已冻结的不可变交付版本 v${version}`)
          }
        }

        // 1. 核验 question.md 与 HITL2 拍板记录
        const qText = readSafeExistingText(cwd, `${bundleRelPrefix}question.md`)
        if (qText === null || qText.trim() === '') {
          throw new Error(`[RT_MISSING_QUESTION] 缺少非空 ${bundleLabel}/question.md`)
        }
        const isQuick = runTypeFromQuestionText(qText) === 'quick_factual'
        if (!decisionsLines(qText).some(line => isHitl2DecisionMention(line))) {
          throw new Error('[RT_MISSING_HITL2] question.md §Decisions 缺 HITL2 拍板记录行，请先回写拍板再冻结交付副本')
        }

        // 2. 核验工作稿 final.md 并计算原始字节 SHA-256
        const finalPath = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}final.md`, { createDir: false })
        if (!existsSync(finalPath)) {
          throw new Error(`[RT_MISSING_FINAL] 缺少工作稿 ${bundleLabel}/final.md`)
        }
        const finalBytes = readFileSync(finalPath)
        const finalText = finalBytes.toString('utf8')
        if (!Buffer.from(finalText, 'utf8').equals(finalBytes)) {
          throw new Error(`[RT_INVALID_ENCODING] ${bundleLabel}/final.md 不是合法 UTF-8；拒绝把字节哈希与字符串重编码混用后冻结`)
        }
        if (finalText.trim() === '') {
          throw new Error(`[RT_MISSING_FINAL] 工作稿 ${bundleLabel}/final.md 为空`)
        }
        const finalSha256 = createHash('sha256').update(finalBytes).digest('hex')

        // 3. 非 quick_factual 核验 review.md + v3 readiness 绑定 + claims finalRef + readable.md 门 C
        const readinessText = readSafeExistingText(cwd, `${bundleRelPrefix}review/readiness.json`)
        let normalizedReadable: string | null = null
        const briefText = readSafeExistingUtf8(cwd, `${bundleRelPrefix}final/brief.json`, `${bundleLabel}/final/brief.json`)
        if (briefText !== null) {
          const parsedBrief = parseBriefDocument(briefText.charCodeAt(0) === 0xfeff ? briefText.slice(1) : briefText)
          if (!parsedBrief.ok) {
            throw new Error(`[RT_INVALID_BRIEF] final/brief.json 校验失败：${parsedBrief.error}`)
          }
        }
        if (!isQuick) {
          const reviewText = readSafeExistingText(cwd, `${bundleRelPrefix}review.md`)
          if (reviewText === null || reviewText.trim() === '') {
            throw new Error(`[RT_MISSING_REVIEW] 非 quick_factual 交付缺少非空 ${bundleLabel}/review.md`)
          }
          if (readinessText === null) {
            throw new Error('[RT_READINESS_UNMET] 缺少 review/readiness.json（须 Critic 调用 review_submit_readiness 提交 PASS）')
          }
          const reading = readinessOfSources({ reviewText, declarationText: readinessText, hasReviewDir: true })
          if (reading.pass !== true) {
            throw new Error(`[RT_READINESS_UNMET] Critic 审查未通过 PASS（${reading.detail ?? reading.source}）`)
          }
          const parsedDecl = parseReadinessDeclaration(readinessText)
          if (!parsedDecl.ok) {
            throw new Error(`[RT_READINESS_UNMET] review/readiness.json 非法：${parsedDecl.detail}`)
          }
          const binding = verifyReadinessFinalBinding({
            declaration: parsedDecl.value,
            actualFinalSha256: finalSha256,
            targetLabel: `final/v${version}.md`,
            targetVersion: version,
          })
          if (!binding.ok) {
            throw new Error(`[RT_READINESS_UNMET] ${binding.detail}`)
          }

          const claimsText = readSafeExistingText(cwd, `${bundleRelPrefix}review/claims.json`)
          if (claimsText !== null) {
            const strict = parseStrictJson(claimsText)
            if (!strict.ok) throw new Error(`[RT_INVALID_CLAIMS] review/claims.json 不是合法 JSON（${strict.detail}）`)
            const decoded = decodeClaims(strict.value)
            if (!decoded.ok) throw new Error(`[RT_INVALID_CLAIMS] review/claims.json 非法（${decoded.detail}）`)
            if (decoded.value.finalRef !== version) {
              throw new Error(`[RT_INVALID_CLAIMS] review/claims.json 的 finalRef=v${String(decoded.value.finalRef)} 与目标版本 v${version} 不一致`)
            }
          }
          const claimCoverage = claimCoverageProblemsForBundle({
            bundleAbs,
            qText,
            readinessPass: true,
            io: NODE_CLAIM_COVERAGE_IO,
          })
          if (claimCoverage.required && claimCoverage.problems.length > 0) {
            throw new Error(
              `[RT_CLAIM_VERDICTS_UNMET] 交付前 claim 覆盖未通过（verdict-audit）：${claimCoverage.problems.map(problem => problem.detail).join('；')}；请先调用 review_record_verdicts 补齐当前轮 verdicts`,
            )
          }

          const readableText = readSafeExistingUtf8(cwd, `${bundleRelPrefix}final/readable.md`, `${bundleLabel}/final/readable.md`)
          if (readableText === null || readableText.trim() === '') {
            throw new Error(`[RT_MISSING_READABLE] 非 quick_factual 交付缺少非空 ${bundleLabel}/final/readable.md`)
          }
          normalizedReadable = normalizeReadableCanonicalPointer(readableText, version)
          const gateC = readerGateCandidateProblemsOf({
            bundleDir: bundleAbs,
            version,
            readableText: normalizedReadable,
            canonicalText: finalText,
            briefText,
            reviewText,
          })
          if (gateC.problems.length > 0) {
            throw new Error(`[RT_READABLE_GATE_FAILED] 读者版未通过门 C 校验：${gateC.problems.join('；')}`)
          }
        } else if (readinessText !== null) {
          const parsedDecl = parseReadinessDeclaration(readinessText)
          if (parsedDecl.ok && parsedDecl.value.version === 3 && parsedDecl.value.readiness === 'PASS') {
            const binding = verifyReadinessFinalBinding({
              declaration: parsedDecl.value,
              actualFinalSha256: finalSha256,
              targetLabel: `final/v${version}.md`,
              targetVersion: version,
            })
            if (!binding.ok) throw new Error(`[RT_READINESS_UNMET] ${binding.detail}`)
          }
        }

        // 4. 全检通过后成组写入冻结件
        ensureSafeBundleSubdir(cwd, bundleAbs, 'final', 'RT_INVALID_FINAL_DIR', true)
        const frozenFiles: string[] = []
        const presentFiles: PresentFileSpec[] = []
        const freezeFiles: FreezeTransactionFile[] = []
        const freezeNonce = randomUUID()
        const tempRelFor = (targetRel: string): string =>
          `${dirname(targetRel)}/.${basename(targetRel)}.freeze-${freezeNonce}.tmp`

        if (normalizedReadable !== null) {
          frozenFiles.push(targetReadableRel)
          presentFiles.push({ path: targetReadableRel, description: '读者版（先读）' })
          freezeFiles.push({
            targetRel: targetReadableRel,
            tempRel: tempRelFor(targetReadableRel),
            content: normalizedReadable,
          })
        }

        frozenFiles.push(targetFinalRel)
        presentFiles.push({
          path: targetFinalRel,
          description: isQuick ? '快答终稿（canonical）' : '审计源（canonical）',
        })
        freezeFiles.push({ targetRel: targetFinalRel, tempRel: tempRelFor(targetFinalRel), content: finalText })

        if (briefText !== null) {
          frozenFiles.push(targetBriefRel)
          presentFiles.push({ path: targetBriefRel, description: '视觉简报与 16:9 演示（可选）' })
          freezeFiles.push({ targetRel: targetBriefRel, tempRel: tempRelFor(targetBriefRel), content: briefText })
        }

        const absOf = (rel: string): string => safeWorkspaceFilePath(cwd, rel, { createDir: false })
        commitFrozenFiles(freezeFiles, {
          writeTemp: (rel, content) => { writeWorkspaceFileAtomic(cwd, rel, content, { createDir: false }) },
          rename: (from, to) => { renameSync(absOf(from), absOf(to)) },
          remove: (rel) => { rmSync(absOf(rel), { force: true }) },
        })

        logResearchTool(ctx, 'info', `event=freeze_delivery_ok bundle=${bundleLabel} version=${version} files=${frozenFiles.length}`)
        return Promise.resolve({
          bundle: bundleLabel,
          version,
          finalSha256,
          frozenFiles,
          presentFiles,
        })
      } catch (error) {
        const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
        logResearchTool(ctx, 'warn', `event=freeze_delivery_error reason=${reason}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Freeze delivery copies', kind: 'other' }),
  }))
}
