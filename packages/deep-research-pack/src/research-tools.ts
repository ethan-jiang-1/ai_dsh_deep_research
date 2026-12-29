/**
 * Host 半：Wave 3.2 研究控制索引窄工具（`config.mode: 'lead' | 'scout'`）。
 *
 * - `mode: 'lead'`（默认，向下兼容）：`review_record_verdicts`、`bundle_freeze_delivery`、
 *   `protocol_commit`、`claims_submit`、`findings_commit_index`；
 * - `mode: 'scout'`：仅 `leads_commit_index`（Scout 的 leads 状态索引）。
 *
 * 只在 preset 行挂载（绝不进根 `cordis.patch.yml`，防跨 preset 泄漏）。
 * 全部执严格的调用方鉴权与写前全验（零半成品脏盘）：
 *   1. `review_record_verdicts`：经 `ctx.sessionQuery.observeSession` 直读多个 Critic child 会话，
 *      核验 preset=critic、depth>=1、parentSession=当前 Lead、零写工具调用，无损提取 `batches[].raw`
 *      并经 `verdicts-schema` 机械投影与校验，原子写入不可覆写的 `review/verdicts-r<round>.json`；
 *   2. `bundle_freeze_delivery`：按与 `present` 守卫同口径的前置验盘（含 v3 内容哈希绑定），
 *      原子冻结 `final/vN.md`、自动修正首段 canonical 指针并过门 C 写 `final/readable-vN.md`、
 *      校验并复制 `final/brief-vN.json`，返回按读者版首位排好序的 `presentFiles`；
 *   3. `protocol_commit`：自动填 `BAND_TABLE`、时间戳与真实 `library_fields_sha256`，校验完整 Schema，
 *      禁止已批准协议原地回退或修改设计正文，升版前归档 `protocol/v<old>.json`，并带回滚保护同步
 *      `protocol.json` 与 `question.md §Protocol` / 可选 `§Decisions`。
 *   4. `claims_submit`：经既有 `parseClaims`（v2 严格 Schema）与 final/v<N>.md 原句对照后
 *      原子写入 `review/claims.json`（critical 豁免、topic、evidence 指针同源校验）；
 *   5. `findings_commit_index`：校验 F<n> / gap 四态 / evidence 指针 / lenses 后原子写入
 *      `findings.md`（长段分析走 note / 手写散文）；
 *   6. `leads_commit_index`（仅 Scout）：校验方向单元与状态词白名单后原子写入 `leads.md`。
 */
import type { Context } from '@deepseek-ai/cordis'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { ensureSafeBundleSubdir, resolveBundleTarget, validateSafeInt } from './host/bundle-target.ts'
import { getOptionalHostService } from './host/dsh-seam.ts'
import { readLibraryFile, safeWorkspaceFilePath, writeWorkspaceFileAtomic } from './method-library-io.ts'
import {
  commitFrozenFiles,
  logHostTool,
  requireAuthorizedToolCaller,
  type FreezeTransactionFile,
} from './host/tool-tx.ts'
import { readerGateCandidateProblemsOf } from './host/reader-gate-core.ts'
import type { ClaimCoverageIo } from './host/claim-coverage.ts'
import { evaluateDeliveryPrereqs, type DeliveryPrereqCode } from './host/delivery-prereq.ts'
import { durableAgentPresetOf, OwnSessionJournal, writeBundleSlugsOf, WRITE_TOOLS } from './lib/events/journal-wire.ts'
import { foldLibrary } from './lib/method-library/library-fold.ts'
import { runTypeFromQuestionText } from './lib/review/review-readiness.ts'
import { parseBriefDocument } from './lib/run/brief-schema.ts'
import { finalVersionOf } from './lib/run/run-delivery.ts'
import {
  DEVIATION_AUTHORITIES,
  OUTPUT_SHAPES,
  PROTOCOL_SCHEMA,
  bandOf,
  canonicalJsonString,
  decisionsProtocolVersionOf,
  designBodyOf,
  formatProtocolProjectionSection,
  syncQuestionProtocolSection,
  validateProtocol,
  type ProtocolProjectionAdjustment,
} from './lib/run/protocol-schema.ts'
import { parseEvidenceMeta, isGapCardText } from './lib/run/evidence-matrix.ts'
import { isEvidenceCardName, RUN_SLUG } from './lib/run/run-bundle.ts'
import { parseStrictJson } from './lib/shared/json-strict.ts'
import { validateFindingsDocument, validateLeadsDocument } from './lib/run/artifact-codec.ts'
import { GAP_STATES, LENS_IDS, parseTopicsReport } from './lib/run/topics-schema.ts'
import {
  MAX_ROUNDS,
  nextVerbatimTextIndex,
  parseClaims,
  parseRawVerdicts,
  parseVerdicts,
  projectVerdict,
  verdictClaimRuleProblems,
  validateVerdictsFile,
  isHttpUrl,
  type VerdictBatch,
  type VerdictRow,
} from './lib/run/verdicts-schema.ts'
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

const LEAD_PRESETS: ReadonlySet<string> = new Set(['lead'])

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

interface ProtocolCommitOutcome {
  readonly bundle: string
  readonly version: number
  readonly status: 'draft' | 'approved'
  readonly path: string
  readonly archivedSnapshot?: string
  readonly questionSynced: boolean
  readonly librarySha256?: string
}

const PROTOCOL_METHOD_FIELD_KEYS = ['source', 'verify', 'report', 'limit'] as const
const DECISION_NOTE_ABS_PATH_RE = new RegExp(
  '(?:^|[\\s(`"\'[]|file://(?:localhost)?/?)'
  + '(?:/(?:Users|home|tmp|private|var|Volumes|opt|mnt|root|usr|Library|etc|bin|sbin|dev|proc|sys|run|boot|srv|data)/'
  + '|[A-Z]:[\\\\/]|~/|\\.\\./drt_)',
  'i',
)

function formatDecisionBulletForProtocol(rawNote: string, version: number): string {
  if (/[\r\n\0\u0085\u2028\u2029]/.test(rawNote)) {
    throw new Error('[RT_PROTOCOL_INVALID] decision_note 不得包含换行或控制字符')
  }
  const trimmed = rawNote.trim()
  const verMatch = /protocol\s*[:：]\s*v(\d+)/i.exec(trimmed)
  if (verMatch !== null && Number(verMatch[1]) !== version) {
    throw new Error(`[RT_PROTOCOL_INVALID] decision_note 标注的 protocol: v${verMatch[1]} 与当前提交版本 v${version} 不一致`)
  }
  const withVersion = verMatch !== null
    ? trimmed
    : `${trimmed}（protocol: v${version}）`
  return withVersion.startsWith('- ') ? withVersion : `- ${withVersion}`
}

function normalizeMethodFields(raw: unknown): Record<(typeof PROTOCOL_METHOD_FIELD_KEYS)[number], string> | null {
  const rec = asRecord(raw)
  if (rec === null) return null
  const out = { source: '', verify: '', report: '', limit: '' }
  for (const key of PROTOCOL_METHOD_FIELD_KEYS) {
    const val = rec[key]
    if (typeof val !== 'string' || val.trim() === '') return null
    out[key] = val.trim()
  }
  return out
}

function requireTopLevelLeadSession(
  ctx: Context,
  exec: ToolRunContext,
  toolName: string,
): { readonly cwd: string; readonly sessionId: string } {
  const { cwd, sessionId } = requireAuthorizedToolCaller(ctx, exec, {
    allowedPresets: LEAD_PRESETS,
    codePrefix: 'RT',
    toolName,
    requireTopLevel: true,
    unauthorizedMessage: `[RT_UNAUTHORIZED_PRESET] ${toolName} 只允许顶层 Lead 会话调用`,
    missingCwdMessage: `[RT_MISSING_CWD] ${toolName} 需要带有效 cwd 的顶层 Lead 会话`,
  })
  return { cwd, sessionId }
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

function relWithinCwd(cwd: string, absPath: string): string {
  const rel = relative(cwd, absPath).replaceAll('\\', '/')
  if (rel === '' || rel === '..' || rel.startsWith('../') || isAbsolute(rel)) {
    throw new Error(`${absPath} 解析到工作区外，拒绝读写`)
  }
  return rel
}

function assertParentSegmentsNoSymlink(cwd: string, rel: string): void {
  let cursor = cwd
  for (const seg of rel.split('/').slice(0, -1)) {
    if (seg === '' || seg === '.') continue
    cursor = join(cursor, seg)
    try {
      if (lstatSync(cursor).isSymbolicLink()) {
        throw new Error(`${rel} 父目录含 symlink，拒绝读写`)
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') break
      throw err
    }
  }
}

function safeClaimCoverageIo(cwd: string): ClaimCoverageIo {
  return {
    existsSync(absPath: string): boolean {
      const rel = relWithinCwd(cwd, absPath)
      assertParentSegmentsNoSymlink(cwd, rel)
      let st
      try {
        st = lstatSync(absPath)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          safeWorkspaceFilePath(cwd, rel, { createDir: false })
          return false
        }
        throw err
      }
      if (st.isSymbolicLink()) {
        throw new Error(`${rel} 是 symlink，拒绝读写（工作区文件必须是普通文件）`)
      }
      if (st.isDirectory()) {
        const base = realpathSync(cwd)
        const real = realpathSync(absPath)
        if (real !== base && !real.startsWith(`${base}${sep}`)) {
          throw new Error(`${rel} 解析到工作区外，拒绝读写`)
        }
        return true
      }
      if (st.isFile()) {
        safeWorkspaceFilePath(cwd, rel, { createDir: false })
        return true
      }
      throw new Error(`${rel} 不是普通文件，拒绝读写`)
    },
    readTextSync(absPath: string): string | null {
      const rel = relWithinCwd(cwd, absPath)
      assertParentSegmentsNoSymlink(cwd, rel)
      const safe = safeWorkspaceFilePath(cwd, rel, { createDir: false })
      if (!existsSync(safe)) return null
      return readFileSync(safe, 'utf8')
    },
  }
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

async function readObservedSession(
  sessionQuery: SessionQueryLike,
  sessionId: string,
): Promise<{ readonly header: Readonly<Record<string, unknown>>; readonly events: readonly unknown[] }> {
  const observation = await sessionQuery.observeSession(sessionId, { projectionMode: 'none' })
  try {
    return {
      header: observation.header,
      events: await observation.data.readEvents(),
    }
  } finally {
    observation[Symbol.dispose]()
  }
}

const FREEZE_ERROR_TAG: Readonly<Record<DeliveryPrereqCode, string>> = {
  missing_question: 'RT_MISSING_QUESTION',
  missing_hitl2: 'RT_MISSING_HITL2',
  missing_review: 'RT_MISSING_REVIEW',
  readiness_unmet: 'RT_READINESS_UNMET',
  invalid_claims: 'RT_INVALID_CLAIMS',
  claim_verdicts_unmet: 'RT_CLAIM_VERDICTS_UNMET',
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

const PROTOCOL_COMMIT_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    version: { type: 'number', required: true },
    status: { type: 'string', required: true, enum: ['draft', 'approved'] },
    path: { type: 'string', required: true },
    archivedSnapshot: { type: 'string' },
    questionSynced: { type: 'boolean', required: true },
    librarySha256: { type: 'string' },
  },
} as const

/** `research-tools` 挂载模式：Lead 面与 Scout 面互斥注册（详见各 preset 行）。 */
export type ResearchToolsMode = 'lead' | 'scout'

/** Cordis 插件配置（缺省 = lead，保持既有 lead.patch.yml 零改动仍可用）。 */
export interface ResearchToolsConfig {
  readonly mode?: ResearchToolsMode
}

const CLAIMS_SUBMIT_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    path: { type: 'string', required: true },
    finalRef: { type: 'number', required: true },
    claims: { type: 'number', required: true },
    critical: { type: 'number', required: true },
    replaced: { type: 'boolean', required: true },
  },
} as const

const FINDINGS_INDEX_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    path: { type: 'string', required: true },
    findings: { type: 'number', required: true },
    gaps: {
      type: 'object',
      required: true,
      additionalProperties: false,
      properties: {
        supported: { type: 'number', required: true },
        needs_search: { type: 'number', required: true },
        contradicted: { type: 'number', required: true },
        insufficient: { type: 'number', required: true },
      },
    },
  },
} as const

const LEADS_INDEX_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    path: { type: 'string', required: true },
    leads: { type: 'number', required: true },
    dig: { type: 'number', required: true },
    excluded: { type: 'number', required: true },
  },
} as const

/** claim 与 final 的包含判据（同 verdict-audit 口径：去 [来源:] + 空白归一）。 */
function normalizeClaimForContains(raw: string): string {
  return raw.replace(/\[(?:来源|source)\s*[:：][^\]]*\]/giu, ' ').replace(/\s+/gu, ' ').trim()
}

function singleLineText(raw: string): string {
  return raw.replace(/\s+/gu, ' ').trim()
}

function lensIdListOf(raw: readonly string[] | undefined, field: string, where: string): string[] {
  const out: string[] = []
  for (const item of raw ?? []) {
    const id = item.trim()
    if (id === '') continue
    if (!LENS_IDS.includes(id)) {
      throw new Error(`[RT_INVALID_LENS] ${where}.${field} 的 lens「${id}」不是真实 lens id（${LENS_IDS.join('/')}）`)
    }
    if (!out.includes(id)) out.push(id)
  }
  return out
}

interface ClaimsSubmitOutcome {
  readonly bundle: string
  readonly path: string
  readonly finalRef: number
  readonly claims: number
  readonly critical: number
  readonly replaced: boolean
}

interface FindingsIndexOutcome {
  readonly bundle: string
  readonly path: string
  readonly findings: number
  readonly gaps: { readonly supported: number; readonly needs_search: number; readonly contradicted: number; readonly insufficient: number }
}

interface LeadsIndexOutcome {
  readonly bundle: string
  readonly path: string
  readonly leads: number
  readonly dig: number
  readonly excluded: number
}

/**
 * 按 `config.mode` 注册：lead = 三支既有 Lead 窄工具 + `claims_submit` + `findings_commit_index`；
 * scout = 仅 `leads_commit_index`。
 * @param ctx - host context。
 * @param config - `{ mode?: 'lead' | 'scout' }`；缺省 `lead`。
 */
export function apply(ctx: Context, config: ResearchToolsConfig = {}): void {
  const mode: string = config.mode ?? 'lead'
  if (mode !== 'lead' && mode !== 'scout') {
    throw new Error(`[RT_INVALID_MODE] research-tools config.mode 只允许 lead | scout（实际 ${JSON.stringify(mode)}）`)
  }
  if (mode === 'lead') {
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
          const leadObs = await readObservedSession(sessionQuery, leadSessionId)
          const leadJournal = OwnSessionJournal.of(leadObs.events, leadObs.header)
          const leadSlugs = writeBundleSlugsOf(leadJournal, RUN_SLUG, { workspaceRoot: cwd })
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

          logHostTool(ctx, 'research-tools', 'info', `event=record_verdicts_ok bundle=${bundleLabel} round=${round} batches=${batches.length} total=${verdicts.length}`)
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
          logHostTool(ctx, 'research-tools', 'warn', `event=record_verdicts_error reason=${reason}`)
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

          // 1. 核验 question.md 存在
          const qText = readSafeExistingText(cwd, `${bundleRelPrefix}question.md`)
          if (qText === null || qText.trim() === '') {
            throw new Error(`[RT_MISSING_QUESTION] 缺少非空 ${bundleLabel}/question.md`)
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

          // 3. 可选 brief.json 校验 + 共享交付前置核验（与 present 同源，含断代豁免）+ 读者版门 C
          let normalizedReadable: string | null = null
          const briefText = readSafeExistingUtf8(cwd, `${bundleRelPrefix}final/brief.json`, `${bundleLabel}/final/brief.json`)
          if (briefText !== null) {
            const parsedBrief = parseBriefDocument(briefText.charCodeAt(0) === 0xfeff ? briefText.slice(1) : briefText)
            if (!parsedBrief.ok) {
              throw new Error(`[RT_INVALID_BRIEF] final/brief.json 校验失败：${parsedBrief.error}`)
            }
          }
          const prereq = evaluateDeliveryPrereqs({
            bundleAbs,
            targetVersion: version,
            targetLabel: `final/v${version}.md`,
            qText,
            resolveTargetSha256: () => finalSha256,
            io: safeClaimCoverageIo(cwd),
          })
          const firstProblem = prereq.problems[0]
          if (firstProblem !== undefined) {
            const tag = FREEZE_ERROR_TAG[firstProblem.code]
            const detail = firstProblem.code === 'claim_verdicts_unmet'
              ? `交付前 claim 覆盖未通过（verdict-audit）：${firstProblem.detail}；请先调用 review_record_verdicts 补齐当前轮 verdicts`
              : firstProblem.detail
            throw new Error(`[${tag}] ${detail}`)
          }
          if (!prereq.isQuick) {
            const reviewText = readSafeExistingText(cwd, `${bundleRelPrefix}review.md`) ?? ''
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
            description: prereq.isQuick ? '快答终稿（canonical）' : '审计源（canonical）',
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

          logHostTool(ctx, 'research-tools', 'info', `event=freeze_delivery_ok bundle=${bundleLabel} version=${version} files=${frozenFiles.length}`)
          return Promise.resolve({
            bundle: bundleLabel,
            version,
            finalSha256,
            frozenFiles,
            presentFiles,
          })
        } catch (error) {
          const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
          logHostTool(ctx, 'research-tools', 'warn', `event=freeze_delivery_error reason=${reason}`)
          return Promise.reject(error instanceof Error ? error : new Error(String(error)))
        }
      },
      presentCall: () => ({ card: 'generic', title: 'Freeze delivery copies', kind: 'other' }),
    }))

    ctx.tools.register(defineTool({
      name: 'protocol_commit',
      description: '由顶层 Lead 提交或升版 drt_<slug>/protocol.json：自动填充 BAND_TABLE 边界、UTC 时间戳与真实 library_fields_sha256，校验完整 Schema 与审批门，升版前归档 protocol/v<old>.json，并幂等同步 question.md §Protocol 与可选 §Decisions。',
      parameters: {
        bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 或 cwd 即 bundle 时可省略' },
        status: { type: 'string', required: true, enum: ['draft', 'approved'], description: '协议状态：draft（草稿）或 approved（已批准）' },
        approval_basis: { type: 'string', enum: ['card', 'revision', 'auto'], description: 'approved 时必填：card / revision / auto' },
        bump_version: { type: 'boolean', description: '已存在 protocol.json 时是否归档旧版至 protocol/v<old>.json 并升版' },
        decision_note: { type: 'string', description: '可选：approved 且非 quick 时向 question.md §Decisions 尾部追加的拍板行' },
        method: {
          type: 'object',
          required: true,
          additionalProperties: false,
          properties: {
            id: { type: 'string', required: true },
            kind: { type: 'string', required: true, enum: ['preset', 'library', 'custom'] },
            library_name: { type: 'string' },
            fields: {
              type: 'object',
              additionalProperties: false,
              properties: {
                source: { type: 'string', required: true },
                verify: { type: 'string', required: true },
                report: { type: 'string', required: true },
                limit: { type: 'string', required: true },
              },
            },
            adjustments: {
              type: 'array',
              items: {
                oneOf: [
                  { type: 'string' },
                  {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      what: { type: 'string', required: true },
                      owner: { type: 'string' },
                      role: { type: 'string' },
                      lens: { type: 'string' },
                    },
                  },
                ],
              },
            },
          },
        },
        source_scope: {
          type: 'object',
          required: true,
          additionalProperties: false,
          properties: {
            families: { type: 'array', required: true, items: { type: 'string' } },
            domains: { type: 'array', items: { type: 'string' } },
            exclude_domains: { type: 'array', items: { type: 'string' } },
            recency: { type: 'string' },
            language: { type: 'array', required: true, items: { type: 'string' } },
            authority: { type: 'string', required: true, enum: ['primary', 'secondary', 'any'] },
          },
        },
        effort: {
          type: 'object',
          required: true,
          additionalProperties: false,
          properties: {
            band: { type: 'string', required: true, enum: ['quick', 'standard', 'deep'] },
            nodes_max: { type: 'number' },
            cells_max: { type: 'number' },
            waves_max: { type: 'number' },
            allowed_depths: { type: 'array', items: { type: 'string' } },
          },
        },
        output: {
          type: 'object',
          required: true,
          additionalProperties: false,
          properties: {
            shape: { type: 'string', required: true, enum: [...OUTPUT_SHAPES] },
            sections: { type: 'array', required: true, items: { type: 'string' } },
            length: {
              type: 'object',
              additionalProperties: false,
              properties: {
                min: { type: 'number', required: true },
                max: { type: 'number', required: true },
                unit: { type: 'string', required: true, enum: ['words', 'pages'] },
              },
            },
            format: { type: 'string', enum: ['md'] },
            audience: { type: 'string', required: true },
          },
        },
        gates: {
          type: 'object',
          required: true,
          additionalProperties: false,
          properties: {
            hitl1: { type: 'string', required: true, enum: ['protocol_projection', 'none'] },
            hitl2: { type: 'string', required: true, enum: ['review', 'none'] },
            evidence_threshold: { type: 'string', required: true, enum: ['A', 'B', 'C'] },
            critic: { type: 'string', required: true, enum: ['report', 'claim', 'both', 'none', 'light'] },
            claim_verification: { type: 'string', required: true, enum: ['on', 'off'] },
          },
        },
        deviations: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              dimension: { type: 'string', required: true },
              from: { type: 'string', required: true },
              to: { type: 'string', required: true },
              why: { type: 'string', required: true },
              authority: { type: 'string', required: true, enum: [...DEVIATION_AUTHORITIES] },
            },
          },
        },
      },
      output: {
        schema: PROTOCOL_COMMIT_OUTPUT_SCHEMA,
        render: (_args, value) => [{
          type: 'text',
          text: `已提交 ${value.path}（v${value.version}, status=${value.status}${value.archivedSnapshot === undefined ? '' : `, archived=${value.archivedSnapshot}`}, questionSynced=${String(value.questionSynced)}）`,
        }],
        presentationMeta: (_args, value) => ({ ...value }),
      },
      execute(args, exec): Promise<ProtocolCommitOutcome> {
        try {
          const { cwd } = requireTopLevelLeadSession(ctx, exec, 'protocol_commit')
          const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')
          const protocolRel = `${bundleRelPrefix}protocol.json`
          const existingRaw = readSafeExistingText(cwd, protocolRel)
          let existing: Record<string, unknown> | null = null
          if (existingRaw !== null) {
            const parsedExisting = parseStrictJson(existingRaw)
            if (!parsedExisting.ok) {
              throw new Error(`[RT_PROTOCOL_CORRUPT] 现有 ${protocolRel} 无法严格解析：${parsedExisting.detail}`)
            }
            const rec = asRecord(parsedExisting.value)
            if (rec === null) throw new Error(`[RT_PROTOCOL_CORRUPT] 现有 ${protocolRel} 不是 JSON 对象`)
            existing = rec
          }

          const bandSpec = bandOf(args.effort.band)
          if (bandSpec === undefined) {
            throw new Error(`[RT_INVALID_BAND] 未知 effort.band：${args.effort.band}`)
          }

          let libraryName: string | null = null
          let librarySha256: string | null = null
          let resolvedFields: Record<(typeof PROTOCOL_METHOD_FIELD_KEYS)[number], string>
          if (args.method.kind === 'library') {
            const candidateName = (args.method.library_name?.trim() || args.method.id.trim())
            if (candidateName === '') {
              throw new Error('[RT_LIBRARY_ENTRY_NOT_FOUND] method.kind=library 必须提供 library_name 或 method.id')
            }
            const libText = readLibraryFile(cwd)
            const entry = foldLibrary(libText).find(item => item.name === candidateName)
            if (entry === undefined) {
              throw new Error(`[RT_LIBRARY_ENTRY_NOT_FOUND] 工作区 method-library.md 中找不到条目「${candidateName}」`)
            }
            const libFields = normalizeMethodFields(entry.sections)
            if (libFields === null) {
              throw new Error(`[RT_LIBRARY_FIELDS_INCOMPLETE] 方法库条目「${candidateName}」四字段不完整`)
            }
            libraryName = candidateName
            librarySha256 = createHash('sha256').update(canonicalJsonString(libFields), 'utf8').digest('hex')
            if (args.method.fields !== undefined) {
              const passedFields = normalizeMethodFields(args.method.fields)
              if (passedFields === null || canonicalJsonString(passedFields) !== canonicalJsonString(libFields)) {
                throw new Error(`[RT_LIBRARY_FIELDS_MISMATCH] 传入 method.fields 与工作区方法库条目「${candidateName}」不一致`)
              }
            }
            resolvedFields = libFields
          } else {
            const passedFields = normalizeMethodFields(args.method.fields)
            if (passedFields === null) {
              throw new Error('[RT_INVALID_METHOD_FIELDS] preset/custom 方法必须提供非空四字段（source/verify/report/limit）')
            }
            resolvedFields = passedFields
          }

          const existingVersion = existing !== null && typeof existing.version === 'number' && Number.isSafeInteger(existing.version) && existing.version >= 1
            ? existing.version
            : null
          const bumpVersion = args.bump_version === true
          const willArchive = bumpVersion && existing !== null
          if (bumpVersion && existing !== null && existingVersion === null) {
            throw new Error(`[RT_PROTOCOL_CORRUPT] 现有 ${protocolRel} 缺有效正整数 version，无法归档升版`)
          }
          const version = existing === null
            ? 1
            : willArchive
              ? (existingVersion ?? 1) + 1
              : (existingVersion ?? 1)
          const archivedSnapshot = willArchive ? `${bundleRelPrefix}protocol/v${existingVersion ?? 1}.json` : undefined
          if (archivedSnapshot !== undefined) {
            if (existsSync(safeWorkspaceFilePath(cwd, archivedSnapshot, { createDir: false }))) {
              throw new Error(`[RT_SNAPSHOT_EXISTS] ${archivedSnapshot} 已存在，禁止覆写历史协议快照`)
            }
          }

          const nowIso = new Date().toISOString()
          const existingCreated = typeof existing?.created === 'string' && existing.created.trim() !== '' ? existing.created : nowIso
          const existingApprovedAt = typeof existing?.approved_at === 'string' && existing.approved_at.trim() !== ''
            ? existing.approved_at
            : null
          const approvedAt = args.status === 'draft'
            ? null
            : (willArchive ? nowIso : (existingApprovedAt ?? nowIso))
          const approvalBasis = args.status === 'draft'
            ? null
            : (args.approval_basis ?? null)

          const normalizedAdjustments: ProtocolProjectionAdjustment[] = []
          for (const item of args.method.adjustments ?? []) {
            if (typeof item === 'string') {
              const trimmed = item.trim()
              if (trimmed !== '') normalizedAdjustments.push(trimmed)
              continue
            }
            const what = item.what.trim()
            if (what === '') continue
            const owner = item.owner?.trim()
            const role = item.role?.trim()
            const lens = item.lens?.trim()
            normalizedAdjustments.push({
              what,
              ...(owner ? { owner } : {}),
              ...(role ? { role } : {}),
              ...(lens ? { lens } : {}),
            })
          }

          const methodObj = {
            id: args.method.id.trim(),
            kind: args.method.kind,
            library_name: libraryName,
            library_fields_sha256: librarySha256,
            fields: resolvedFields,
            adjustments: normalizedAdjustments,
          }
          const sourceScopeObj = {
            families: args.source_scope.families.map(item => item.trim()).filter(Boolean),
            domains: (args.source_scope.domains ?? []).map(item => item.trim()).filter(Boolean),
            exclude_domains: (args.source_scope.exclude_domains ?? []).map(item => item.trim()).filter(Boolean),
            recency: args.source_scope.recency === undefined || args.source_scope.recency.trim() === ''
              ? null
              : args.source_scope.recency.trim(),
            language: args.source_scope.language.map(item => item.trim()).filter(Boolean),
            authority: args.source_scope.authority,
          }
          const effortObj = {
            band: args.effort.band,
            band_v: bandSpec.band_v,
            nodes_max: args.effort.nodes_max ?? bandSpec.nodes_max,
            cells_max: args.effort.cells_max ?? bandSpec.cells_max,
            waves_max: args.effort.waves_max ?? bandSpec.waves_max,
            allowed_depths: args.effort.allowed_depths === undefined
              ? [...bandSpec.allowed_depths]
              : args.effort.allowed_depths.map(item => item.trim()).filter(Boolean),
          }
          const outputObj = {
            shape: args.output.shape,
            sections: args.output.sections.map(item => item.trim()).filter(Boolean),
            length: args.output.length ?? null,
            format: args.output.format ?? 'md',
            audience: args.output.audience.trim(),
          }
          const payload = {
            schema: PROTOCOL_SCHEMA,
            version,
            status: args.status,
            created: existingCreated,
            approved_at: approvedAt,
            approval_basis: approvalBasis,
            method: methodObj,
            source_scope: sourceScopeObj,
            effort: effortObj,
            output: outputObj,
            gates: { ...args.gates },
            deviations: (args.deviations ?? []).map(item => ({
              dimension: item.dimension.trim(),
              from: item.from.trim(),
              to: item.to.trim(),
              why: item.why.trim(),
              authority: item.authority,
            })),
          }

          if (existing !== null && existing.status === 'superseded' && !willArchive) {
            throw new Error(
              `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 superseded 状态，不可原地覆写；请传 bump_version: true 升版`,
            )
          }
          if (existing !== null && existing.status === 'approved' && !willArchive) {
            if (args.status !== 'approved') {
              throw new Error(
                `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 approved 状态，不可原地回退为 ${args.status}；请传 bump_version: true 升版`,
              )
            }
            if (approvalBasis !== existing.approval_basis) {
              throw new Error(
                `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 approved 状态，不可原地篡改 approval_basis；请传 bump_version: true 升版`,
              )
            }
            if (canonicalJsonString(designBodyOf(existing)) !== canonicalJsonString(designBodyOf(payload))) {
              throw new Error(
                `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 approved 状态；修改设计正文必须传 bump_version: true 归档旧快照`,
              )
            }
            const existingDeviations: readonly unknown[] = Array.isArray(existing.deviations) ? existing.deviations : []
            const nextDeviations: readonly unknown[] = Array.isArray(payload.deviations) ? payload.deviations : []
            const prefixPreserved = nextDeviations.length >= existingDeviations.length
              && existingDeviations.every((entry, idx) => canonicalJsonString(entry) === canonicalJsonString(nextDeviations[idx]))
            if (!prefixPreserved) {
              throw new Error(
                `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 approved 状态，deviations 只允许追加，不得删改既有记录`,
              )
            }
          }

          const rawDecisionNote = args.decision_note?.trim() ?? ''
          if (rawDecisionNote !== '' && DECISION_NOTE_ABS_PATH_RE.test(rawDecisionNote)) {
            throw new Error('[RT_PROTOCOL_INVALID] decision_note 不得包含本机绝对路径或跨 bundle ../drt_ 引用')
          }

          const qRel = `${bundleRelPrefix}question.md`
          const qText = readSafeExistingText(cwd, qRel)
          const runKind = qText === null ? '' : (runTypeFromQuestionText(qText) ?? '')
          const findings = validateProtocol(payload, runKind)
          const reds = findings.filter(f => f.level === 'red')
          if (reds.length > 0) {
            throw new Error(`[RT_PROTOCOL_INVALID] ${reds.map(f => f.message).join('；')}`)
          }
          if (
            args.status === 'approved'
            && args.gates.hitl1 !== 'none'
            && rawDecisionNote === ''
            && (qText === null || decisionsProtocolVersionOf(qText) !== version)
          ) {
            throw new Error(
              `[RT_PROTOCOL_MISSING_DECISION] approved 协议须提供 decision_note（或在 question.md §Decisions 预先记录 protocol: v${version}）`,
            )
          }

          const nextQuestion = qText === null
            ? null
            : syncQuestionProtocolSection(
              qText,
              formatProtocolProjectionSection(payload),
              args.status === 'approved' && args.gates.hitl1 !== 'none' && rawDecisionNote !== ''
                ? formatDecisionBulletForProtocol(rawDecisionNote, version)
                : null,
            )
          const questionSynced = qText !== null

          let wroteSnapshot = false
          let wroteProtocol = false
          let wroteQuestion = false
          try {
            if (archivedSnapshot !== undefined && existingRaw !== null) {
              ensureSafeBundleSubdir(cwd, bundleAbs, 'protocol', 'RT_INVALID_PROTOCOL_DIR', true)
              writeWorkspaceFileAtomic(cwd, archivedSnapshot, existingRaw, { createDir: false })
              wroteSnapshot = true
            }
            writeWorkspaceFileAtomic(cwd, protocolRel, `${JSON.stringify(payload, null, 2)}\n`, { createDir: false })
            wroteProtocol = true
            if (nextQuestion !== null && nextQuestion !== qText) {
              writeWorkspaceFileAtomic(cwd, qRel, nextQuestion, { createDir: false })
              wroteQuestion = true
            }
          } catch (writeError) {
            const rollbackAttempt = (label: string, fn: () => void): void => {
              try {
                fn()
              } catch (rbErr) {
                const rbMsg = (rbErr instanceof Error ? rbErr.message : String(rbErr)).replace(/\s+/g, ' ').slice(0, 120)
                logHostTool(ctx, 'research-tools', 'warn', `event=protocol_rollback_error step=${label} reason=${rbMsg}`)
              }
            }
            if (wroteQuestion && qText !== null) {
              rollbackAttempt('question', () => { writeWorkspaceFileAtomic(cwd, qRel, qText, { createDir: false }) })
            }
            if (wroteProtocol) {
              rollbackAttempt('protocol', () => {
                if (existingRaw !== null) {
                  writeWorkspaceFileAtomic(cwd, protocolRel, existingRaw, { createDir: false })
                } else {
                  rmSync(safeWorkspaceFilePath(cwd, protocolRel, { createDir: false }), { force: true })
                }
              })
            }
            if (wroteSnapshot && archivedSnapshot !== undefined) {
              rollbackAttempt('snapshot', () => {
                rmSync(safeWorkspaceFilePath(cwd, archivedSnapshot, { createDir: false }), { force: true })
              })
            }
            throw writeError
          }

          logHostTool(
            ctx,
            'research-tools',
            'info',
            `event=protocol_commit_ok bundle=${bundleLabel} version=${version} status=${args.status} questionSynced=${String(questionSynced)}`,
          )
          return Promise.resolve({
            bundle: bundleLabel,
            version,
            status: args.status,
            path: protocolRel,
            ...(archivedSnapshot === undefined ? {} : { archivedSnapshot }),
            questionSynced,
            ...(librarySha256 === null ? {} : { librarySha256 }),
          })
        } catch (error) {
          const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
          logHostTool(ctx, 'research-tools', 'warn', `event=protocol_commit_error reason=${reason}`)
          return Promise.reject(error instanceof Error ? error : new Error(String(error)))
        }
      },
      presentCall: () => ({ card: 'generic', title: 'Commit research protocol', kind: 'other' }),
    }))

    ctx.tools.register(defineTool({
      name: 'claims_submit',
      description: '由顶层 Lead 调用：提交 claim 表并原子写入 review/claims.json。按 v2 严格 Schema（version=2、finalRef、id 唯一、critical、critical_exemption、http(s) urls）校验；若 final/v<N>.md 已冻结则核对该副本，否则校验未冻结工作稿 final.md（且 finalRef === maxFrozen + 1）；并核对 evidence 仅指真实证据卡、claim URL 逐字见于所引证据卡 source_url、topic 在 topics.md 中；finalRef 升版时原子归档旧 review/claims.json 与 verdicts-r*.json 至 review/v<old>/。',
      parameters: {
        bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
        finalRef: { type: 'number', required: true, description: 'claim 表对应的 final 版本号 N（已冻结时核对 final/v<N>.md，未冻结时须等于 maxFrozen + 1 并核对工作稿 final.md）' },
        critical_exemption: { type: 'string', description: '可选：claim 表零 critical 时的 ≥20 字显式理由（为何没有 critical 结论）' },
        claims: {
          type: 'array',
          required: true,
          description: 'claim 条目（至少一条）：id/text/critical 必填；topics/evidence/urls 可选',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', required: true },
              text: { type: 'string', required: true, description: 'final/v<N>.md（或未冻结工作稿 final.md）里的一句原话（[来源: …] 可带可省略）' },
              critical: { type: 'boolean', required: true },
              topics: { type: 'array', items: { type: 'string' } },
              evidence: { type: 'array', items: { type: 'string' } },
              urls: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
      output: {
        schema: CLAIMS_SUBMIT_OUTPUT_SCHEMA,
        render: (_args, value) => [{
          type: 'text',
          text: `已提交 ${value.path}（finalRef=v${value.finalRef}, claims=${value.claims}, critical=${value.critical}, replaced=${String(value.replaced)}）`,
        }],
        presentationMeta: (_args, value) => ({ ...value }),
      },
      execute(args, exec): Promise<ClaimsSubmitOutcome> {
        try {
          const { cwd } = requireTopLevelLeadSession(ctx, exec, 'claims_submit')
          const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')
          const finalRef = validateSafeInt(args.finalRef, 'finalRef', 1, 999, 'RT')
          const claimsRel = `${bundleRelPrefix}review/claims.json`

          const claimRows: Record<string, unknown>[] = []
          for (const item of args.claims) {
            const row: Record<string, unknown> = { id: item.id, text: item.text, critical: item.critical }
            if (item.topics !== undefined) row.topics = [...item.topics]
            if (item.evidence !== undefined) row.evidence = [...item.evidence]
            if (item.urls !== undefined) row.urls = [...item.urls]
            claimRows.push(row)
          }
          const payload: Record<string, unknown> = { version: 2, finalRef, claims: claimRows }
          if (args.critical_exemption !== undefined) payload.critical_exemption = args.critical_exemption
          const serialized = `${JSON.stringify(payload, null, 2)}\n`

          const parsed = parseClaims(serialized)
          if (parsed.value === null || parsed.problems.length > 0) {
            throw new Error(`[RT_INVALID_CLAIMS] claims 表未通过 v2 Schema：${parsed.problems.map(p => p.detail).join('；')}`)
          }
          const parsedClaims = parsed.value
          if (!parsedClaims.claims.some(claim => claim.critical) && parsedClaims.criticalExemption === null) {
            throw new Error('[RT_CLAIMS_NO_CRITICAL] claim 表没有一条 critical 且无 critical_exemption——「全都不关键」通常是表做漏了（覆盖判据只看 critical）')
          }

          const finalDirAbs = join(bundleAbs, 'final')
          const maxFrozenVersion = existsSync(finalDirAbs)
            ? readdirSync(finalDirAbs)
              .map(fileName => finalVersionOf(fileName))
              .filter((v): v is number => v !== null)
              .reduce((max, v) => Math.max(max, v), 0)
            : 0
          const frozenRel = `${bundleRelPrefix}final/v${finalRef}.md`
          const draftRel = `${bundleRelPrefix}final.md`
          const frozenText = readSafeExistingText(cwd, frozenRel)
          let finalRel = frozenRel
          let finalText: string | null
          if (frozenText !== null && frozenText.trim() !== '') {
            finalText = frozenText
          } else {
            if (finalRef !== maxFrozenVersion + 1) {
              throw new Error(
                `[RT_CLAIMS_FINAL_REF_MISMATCH] ${frozenRel} 未冻结时，finalRef 必须等于 maxFrozen + 1（期望 v${maxFrozenVersion + 1}，实际 v${finalRef}）`,
              )
            }
            finalRel = draftRel
            finalText = readSafeExistingText(cwd, draftRel)
          }
          if (finalText === null || finalText.trim() === '') {
            throw new Error(`[RT_CLAIMS_FINAL_MISSING] 缺少非空 ${finalRel}——claim 必须逐字抄自终稿或未冻结工作稿 final.md，不能先提交空壳表`)
          }
          const haystack = normalizeClaimForContains(finalText)
          for (const claim of parsedClaims.claims) {
            const clean = normalizeClaimForContains(claim.text)
            if (clean === '') {
              throw new Error(`[RT_CLAIMS_TEXT_EMPTY] ${claim.id} 的 text 去掉 [来源:] 后为空——空壳 claim 没有可核对的结论`)
            }
            if (!haystack.includes(clean)) {
              throw new Error(`[RT_CLAIMS_NOT_IN_FINAL] ${claim.id} 的 text 不是 ${finalRel} 里的原句（去 [来源:] 与空白归一后仍不匹配）——claim 必须是抄来的，不是编的`)
            }
          }

          const topicsText = readSafeExistingText(cwd, `${bundleRelPrefix}topics.md`)
          const topicIds = topicsText === null ? new Set<string>() : new Set(parseTopicsReport(topicsText).topics.keys())
          for (const claim of parsedClaims.claims) {
            if (claim.evidence.length === 0) {
              throw new Error(`[RT_CLAIMS_EVIDENCE_MISSING] ${claim.id} 缺 evidence/*.md 证据卡引用路径（不允许空数组）`)
            }
            const cardSourceUrls = new Set<string>()
            for (const evidence of claim.evidence) {
              const evMatch = /^evidence\/([^/\\]+)$/i.exec(evidence)
              const evFile = evMatch?.[1]
              if (evFile === undefined || !isEvidenceCardName(evFile)) {
                throw new Error(`[RT_CLAIMS_EVIDENCE_MISSING] ${claim.id} 的 evidence 只允许真实证据卡 evidence/<card>.md（拒绝 ${evidence}）`)
              }
              const abs = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}${evidence}`, { createDir: false })
              if (!existsSync(abs)) {
                throw new Error(`[RT_CLAIMS_EVIDENCE_MISSING] ${claim.id} 的 evidence 指向不存在的证据卡：${evidence}`)
              }
              const cardText = readSafeExistingText(cwd, `${bundleRelPrefix}${evidence}`)
              if (isGapCardText(cardText)) {
                throw new Error(`[RT_CLAIMS_EVIDENCE_MISSING] ${claim.id} 引用了缺口卡 ${evidence}（只允许真实证据卡）`)
              }
              const meta = parseEvidenceMeta(evFile, cardText)
              if (meta?.sourceUrl !== null && meta?.sourceUrl !== undefined && meta.sourceUrl.trim() !== '') {
                cardSourceUrls.add(meta.sourceUrl.trim())
              }
            }
            for (const url of claim.urls) {
              const trimmedUrl = url.trim()
              if (!cardSourceUrls.has(trimmedUrl)) {
                throw new Error(`[RT_CLAIMS_URL_NOT_IN_EVIDENCE] ${claim.id} 的 URL「${trimmedUrl}」未逐字见于所引证据卡的 source_url`)
              }
            }
            if (topicIds.size > 0) {
              for (const topic of claim.topics) {
                if (!topicIds.has(topic)) {
                  throw new Error(`[RT_CLAIMS_UNKNOWN_TOPIC] ${claim.id} 的 topic ${topic} 不在 topics.md 中`)
                }
              }
            }
          }

          const reviewDirAbs = join(bundleAbs, 'review')
          const existingClaimsRaw = readSafeExistingText(cwd, claimsRel)
          const existingClaimsParsed = existingClaimsRaw === null ? null : parseClaims(existingClaimsRaw)
          if (existingClaimsRaw !== null && existingClaimsParsed?.value === null) {
            throw new Error(`[RT_INVALID_CLAIMS] 现有 ${claimsRel} 无法解析，拒绝盲覆盖；请先修复或归档损坏文件`)
          }
          const existingFinalRef = existingClaimsParsed?.value?.finalRef ?? null
          const activeVerdictFiles = existsSync(reviewDirAbs)
            ? readdirSync(reviewDirAbs).filter(f => /^verdicts-r[1-9]\d*\.json$/i.test(f)).sort()
            : []

          if (existingFinalRef === null && activeVerdictFiles.length > 0 && finalRef > 1) {
            throw new Error(`[RT_INVALID_CLAIMS] 存在旧 verdicts (${activeVerdictFiles.join(', ')}) 但缺失可读 ${claimsRel}，拒绝跳过归档直接写 v${finalRef}`)
          }
          if (existingFinalRef !== null && finalRef < existingFinalRef) {
            throw new Error(`[RT_CLAIMS_VERSION_REGRESSION] claims finalRef=v${finalRef} 低于现行 v${existingFinalRef}，禁止版本回退`)
          }
          if (
            frozenText !== null
            && frozenText.trim() !== ''
            && existingClaimsRaw !== null
            && existingFinalRef === finalRef
            && activeVerdictFiles.length > 0
          ) {
            throw new Error(
              `[RT_CLAIMS_FROZEN_IMMUTABLE] final/v${finalRef}.md 已冻结且存在 verdicts，禁止原地改写同版 claims.json；请升版至 v${maxFrozenVersion + 1}`,
            )
          }
          if (existingFinalRef !== null && finalRef === existingFinalRef && activeVerdictFiles.length > 0) {
            const newClaimIds = new Set(parsedClaims.claims.map(c => c.id))
            const orphaned = new Set<string>()
            for (const vFile of activeVerdictFiles) {
              const vRaw = readSafeExistingText(cwd, `${bundleRelPrefix}review/${vFile}`)
              const vParsed = vRaw === null ? null : parseVerdicts(vRaw)
              if (vRaw !== null && vParsed?.value === null) {
                throw new Error(`[RT_INVALID_VERDICTS] 现有 review/${vFile} 无法解析，拒绝盲改同版 claims.json`)
              }
              for (const row of vParsed?.value?.verdicts ?? []) {
                if (!newClaimIds.has(row.claim_id)) orphaned.add(row.claim_id)
              }
            }
            if (orphaned.size > 0) {
              throw new Error(
                `[RT_CLAIMS_VERDICT_ORPHAN] 同版 v${finalRef} 已有 verdicts 引用下列 claim_id，禁止静默删改：${[...orphaned].sort().join(', ')}`,
              )
            }
          }

          const priorVersionToArchive = existingFinalRef !== null && finalRef > existingFinalRef ? existingFinalRef : null
          if (priorVersionToArchive !== null) {
            const priorFrozen = readSafeExistingText(cwd, `${bundleRelPrefix}final/v${priorVersionToArchive}.md`)
            if (priorFrozen === null || priorFrozen.trim() === '') {
              throw new Error(
                `[RT_CLAIMS_PRIOR_NOT_FROZEN] 升版至 v${finalRef} 前，旧版 final/v${priorVersionToArchive}.md 必须已冻结`,
              )
            }
            if (finalRef !== priorVersionToArchive + 1) {
              throw new Error(
                `[RT_CLAIMS_FINAL_REF_MISMATCH] claims 升版须逐版递增（当前 v${priorVersionToArchive}，期望 v${priorVersionToArchive + 1}，实际 v${finalRef}）`,
              )
            }
          }

          const replaced = existingClaimsRaw !== null
          ensureSafeBundleSubdir(cwd, bundleAbs, 'review', 'RT_INVALID_REVIEW_DIR', true)
          const movedPairs: Array<{ from: string; to: string }> = []
          let createdArchiveDir: string | null = null
          try {
            if (priorVersionToArchive !== null) {
              const archiveSub = `v${priorVersionToArchive}`
              const archiveRelDir = `${bundleRelPrefix}review/${archiveSub}`
              const archiveDirAbs = join(reviewDirAbs, archiveSub)
              const existedBefore = existsSync(archiveDirAbs)
              ensureSafeBundleSubdir(cwd, reviewDirAbs, archiveSub, 'RT_INVALID_REVIEW_DIR', true)
              if (!existedBefore) createdArchiveDir = archiveDirAbs
              const toArchive = ['claims.json', ...activeVerdictFiles].filter(entryName => existsSync(join(reviewDirAbs, entryName)))
              for (const entryName of toArchive) {
                const dst = safeWorkspaceFilePath(cwd, `${archiveRelDir}/${entryName}`, { createDir: false })
                if (existsSync(dst)) {
                  throw new Error(`[RT_CLAIMS_ARCHIVE_EXISTS] 归档目标 ${archiveRelDir}/${entryName} 已存在，拒绝覆写历史审查谱系`)
                }
              }
              for (const entryName of toArchive) {
                const src = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}review/${entryName}`, { createDir: false })
                const dst = safeWorkspaceFilePath(cwd, `${archiveRelDir}/${entryName}`, { createDir: false })
                renameSync(src, dst)
                movedPairs.push({ from: src, to: dst })
              }
            }
            writeWorkspaceFileAtomic(cwd, claimsRel, serialized, { createDir: false })
          } catch (writeError) {
            for (const pair of movedPairs.reverse()) {
              try {
                if (existsSync(pair.to) && !existsSync(pair.from)) renameSync(pair.to, pair.from)
              } catch (rbErr) {
                const rbMsg = (rbErr instanceof Error ? rbErr.message : String(rbErr)).replace(/\s+/g, ' ').slice(0, 120)
                logHostTool(ctx, 'research-tools', 'warn', `event=claims_rollback_error reason=${rbMsg}`)
              }
            }
            if (createdArchiveDir !== null) {
              try {
                if (existsSync(createdArchiveDir) && readdirSync(createdArchiveDir).length === 0) {
                  rmdirSync(createdArchiveDir)
                }
              } catch (rmErr) {
                const rmMsg = (rmErr instanceof Error ? rmErr.message : String(rmErr)).replace(/\s+/g, ' ').slice(0, 120)
                logHostTool(ctx, 'research-tools', 'warn', `event=claims_rollback_rmdir_error reason=${rmMsg}`)
              }
            }
            throw writeError
          }

          const critical = parsedClaims.claims.filter(claim => claim.critical).length
          logHostTool(ctx, 'research-tools', 'info', `event=claims_submit_ok bundle=${bundleLabel} finalRef=${finalRef} claims=${parsedClaims.claims.length} critical=${critical}`)
          return Promise.resolve({
            bundle: bundleLabel,
            path: claimsRel,
            finalRef,
            claims: parsedClaims.claims.length,
            critical,
            replaced,
          })
        } catch (error) {
          const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
          logHostTool(ctx, 'research-tools', 'warn', `event=claims_submit_error reason=${reason}`)
          return Promise.reject(error instanceof Error ? error : new Error(String(error)))
        }
      },
      presentCall: () => ({ card: 'generic', title: 'Submit claim table', kind: 'other' }),
    }))

    ctx.tools.register(defineTool({
      name: 'findings_commit_index',
      description: '由顶层 Lead 调用：提交 findings 控制索引并原子写入 findings.md。每条含 id(F<n>)、title、gap（supported|needs_search|contradicted|insufficient）、evidence（evidence/<id>.md 指针）与可选 lenses/lens_gaps/note；按模板渲染并复用 findings 校验器，拒写非法 gap / 不存在证据 / 未知 lens。',
      parameters: {
        bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
        findings: {
          type: 'array',
          required: true,
          description: 'findings 索引条目（非空）：每个 F<n> 一条；分析正文写 note 或 findings.md 的 freeform 段',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', required: true },
              title: { type: 'string', required: true },
              gap: { type: 'string', required: true, enum: [...GAP_STATES] },
              evidence: { type: 'array', required: true, items: { type: 'string' } },
              lenses: { type: 'array', items: { type: 'string' } },
              lens_gaps: { type: 'array', items: { type: 'string' } },
              note: { type: 'string' },
            },
          },
        },
      },
      output: {
        schema: FINDINGS_INDEX_OUTPUT_SCHEMA,
        render: (_args, value) => [{
          type: 'text',
          text: `已提交 ${value.path}（findings=${value.findings}, gap: supported=${value.gaps.supported}, needs_search=${value.gaps.needs_search}, contradicted=${value.gaps.contradicted}, insufficient=${value.gaps.insufficient}）`,
        }],
        presentationMeta: (_args, value) => ({ ...value }),
      },
      execute(args, exec): Promise<FindingsIndexOutcome> {
        try {
          const { cwd } = requireTopLevelLeadSession(ctx, exec, 'findings_commit_index')
          const { bundleRelPrefix, bundleLabel } = resolveBundleTarget(cwd, args.bundle, 'RT')
          const findingsRel = `${bundleRelPrefix}findings.md`
          if (args.findings.length === 0) {
            throw new Error('[RT_INVALID_FINDINGS] findings 必须是非空数组（每个 F<n> 一条）')
          }
          const topicsText = readSafeExistingText(cwd, `${bundleRelPrefix}topics.md`)
          const topicLenses = topicsText === null
            ? new Set<string>()
            : new Set([...parseTopicsReport(topicsText).topics.values()].flatMap(topic => topic.lenses))

          const gaps = { supported: 0, needs_search: 0, contradicted: 0, insufficient: 0 }
          const seenIds = new Set<string>()
          const blocks: string[] = []
          for (const [i, item] of args.findings.entries()) {
            const where = `findings[${i}]`
            const id = item.id.trim()
            if (!/^F[1-9]\d*$/.test(id)) {
              throw new Error(`[RT_INVALID_FINDINGS] ${where}.id 必须形如 F1（实际 ${JSON.stringify(item.id)}）`)
            }
            if (seenIds.has(id)) throw new Error(`[RT_INVALID_FINDINGS] ${where}.id 重复：${id}`)
            seenIds.add(id)
            const title = singleLineText(item.title)
            if (title === '') throw new Error(`[RT_INVALID_FINDINGS] ${where}.title 必须是非空单行结论`)
            if (!(GAP_STATES).includes(item.gap)) {
              throw new Error(`[RT_INVALID_FINDINGS] ${where}.gap 只允许 ${GAP_STATES.join(' | ')}（实际 ${JSON.stringify(item.gap)}）`)
            }
            const evidence: string[] = []
            for (const rawRef of item.evidence) {
              const ref = rawRef.trim()
              if (ref === '') continue
              const evMatch = /^evidence\/([^/\s\\]+)$/i.exec(ref)
              const evFile = evMatch?.[1]
              if (evFile === undefined || !isEvidenceCardName(evFile)) {
                throw new Error(`[RT_INVALID_FINDINGS] ${where}.evidence 只允许真实证据卡 evidence/<card>.md（拒绝 ${rawRef}）`)
              }
              const abs = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}${ref}`, { createDir: false })
              if (!existsSync(abs)) throw new Error(`[RT_FINDINGS_EVIDENCE_MISSING] ${where} 的支撑证据 ${ref} 不存在`)
              if (item.gap === 'supported') {
                const cardText = readSafeExistingText(cwd, `${bundleRelPrefix}${ref}`)
                if (isGapCardText(cardText)) {
                  throw new Error(`[RT_FINDINGS_GAP_CARD_AS_SUPPORTED] ${id} 判 gap: supported 但引用了缺口卡 ${ref}`)
                }
              }
              if (!evidence.includes(ref)) evidence.push(ref)
            }
            if (item.gap === 'supported' && evidence.length === 0) {
              throw new Error(`[RT_FINDINGS_SUPPORTED_NO_EVIDENCE] ${id} 判 gap: supported 但没有任何支撑证据（supported 必须有 ≥1 条 evidence 指针）`)
            }
            const lenses = lensIdListOf(item.lenses, 'lenses', where)
            const lensGaps = lensIdListOf(item.lens_gaps, 'lens_gaps', where)
            const overlap = lenses.filter(lens => lensGaps.includes(lens))
            if (overlap.length > 0) {
              throw new Error(`[RT_FINDINGS_LENS_OVERLAP] ${where} 的 lenses 与 lens_gaps 重叠：${overlap.join(', ')}`)
            }
            if (topicLenses.size > 0) {
              for (const lens of lensGaps) {
                if (!topicLenses.has(lens)) {
                  throw new Error(`[RT_FINDINGS_UNKNOWN_LENS_GAP] ${where}.lens_gaps「${lens}」不在 topics.md 的 lenses 集合`)
                }
              }
            }
            gaps[item.gap as keyof typeof gaps] += 1
            blocks.push([
              `## ${id}: ${title}`,
              '',
              `- 支撑证据: ${evidence.length > 0 ? evidence.join(', ') : '无'}`,
              `- lenses: ${lenses.length > 0 ? `[${lenses.join(', ')}]` : '无'}`,
              `- lens_gaps: ${lensGaps.length > 0 ? lensGaps.join(', ') : '无'}`,
              `- gap: ${item.gap}`,
            ].join('\n'))
            const note = item.note === undefined ? '' : singleLineText(item.note)
            if (note !== '') blocks[blocks.length - 1] = `${blocks[blocks.length - 1] ?? ''}\n- 备注: ${note}`
          }
          const rendered = `# Findings — ${bundleLabel}\n\n${blocks.join('\n\n')}\n`
          const problems = validateFindingsDocument(rendered)
          if (problems.length > 0) {
            throw new Error(`[RT_FINDINGS_SCHEMA_FAILED] 生成的 findings.md 未通过既有校验：${problems.join('；')}`)
          }
          writeWorkspaceFileAtomic(cwd, findingsRel, rendered, { createDir: false })
          logHostTool(ctx, 'research-tools', 'info', `event=findings_commit_index_ok bundle=${bundleLabel} findings=${args.findings.length}`)
          return Promise.resolve({ bundle: bundleLabel, path: findingsRel, findings: args.findings.length, gaps })
        } catch (error) {
          const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
          logHostTool(ctx, 'research-tools', 'warn', `event=findings_commit_index_error reason=${reason}`)
          return Promise.reject(error instanceof Error ? error : new Error(String(error)))
        }
      },
      presentCall: () => ({ card: 'generic', title: 'Commit findings index', kind: 'other' }),
    }))
  } else {
    ctx.tools.register(defineTool({
      name: 'leads_commit_index',
      description: '由 Scout 调用：提交 leads 方向索引并原子写入 leads.md。每条含 direction、status（建议挖深|已排除）、支持来源（url + A–D grade）、关键线索、建议 owner 与可选 retriever/topic/exclusion_reason；按模板渲染并复用 leads 校验器，拒写状态词漂移/缺字段/非法 URL。',
      parameters: {
        bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
        leads: {
          type: 'array',
          required: true,
          description: 'lead 方向单元（非空）：每个方向一条；建议挖深须有支持来源/关键线索/建议 owner',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              direction: { type: 'string', required: true },
              status: { type: 'string', required: true, enum: ['建议挖深', '已排除'] },
              exclusion_reason: { type: 'string', description: 'status=已排除 时必填' },
              sources: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    url: { type: 'string', required: true },
                    grade: { type: 'string', required: true, enum: ['A', 'B', 'C', 'D'] },
                  },
                },
              },
              retriever: { type: 'string' },
              clue: { type: 'string' },
              owner: { type: 'string' },
              topic: { type: 'string' },
            },
          },
        },
      },
      output: {
        schema: LEADS_INDEX_OUTPUT_SCHEMA,
        render: (_args, value) => [{
          type: 'text',
          text: `已提交 ${value.path}（leads=${value.leads}, 建议挖深=${value.dig}, 已排除=${value.excluded}）`,
        }],
        presentationMeta: (_args, value) => ({ ...value }),
      },
      execute(args, exec): Promise<LeadsIndexOutcome> {
        try {
          const { cwd } = requireAuthorizedToolCaller(ctx, exec, {
            allowedPresets: new Set(['scout']),
            codePrefix: 'RT',
            toolName: 'leads_commit_index',
            unauthorizedMessage: '[RT_UNAUTHORIZED_PRESET] leads_commit_index 只允许 Scout 会话调用',
            missingCwdMessage: '[RT_MISSING_CWD] leads_commit_index 需要带有效 cwd 的 Scout 会话',
          })
          const { bundleRelPrefix, bundleLabel } = resolveBundleTarget(cwd, args.bundle, 'RT')
          const leadsRel = `${bundleRelPrefix}leads.md`
          if (args.leads.length === 0) {
            throw new Error('[RT_INVALID_LEADS] leads 必须是非空数组（每个方向一条）')
          }
          let dig = 0
          let excluded = 0
          const blocks: string[] = []
          for (const [i, item] of args.leads.entries()) {
            const where = `leads[${i}]`
            const status: string = item.status
            const direction = singleLineText(item.direction)
            if (direction === '') throw new Error(`[RT_INVALID_LEADS] ${where}.direction 必须是非空一句话假设`)
            if (status !== '建议挖深' && status !== '已排除') {
              throw new Error(`[RT_INVALID_LEADS] ${where}.status 只允许「建议挖深」或「已排除」（实际 ${JSON.stringify(status)}）`)
            }
            const sources = item.sources ?? []
            for (const source of sources) {
              if (!isHttpUrl(source.url)) throw new Error(`[RT_INVALID_LEADS] ${where}.sources 含非 http(s) URL：${source.url}`)
              if (!/^[ABCD]$/.test(source.grade)) throw new Error(`[RT_INVALID_LEADS] ${where}.sources 的 grade 只允许 A–D`)
            }
            const fields: string[] = []
            if (status === '已排除') {
              const reason = singleLineText(item.exclusion_reason ?? '')
              if (reason === '') throw new Error(`[RT_INVALID_LEADS] ${where} status=已排除 时 exclusion_reason 必填`)
              excluded += 1
              fields.push(`- 状态: 已排除（${reason}）`)
            } else {
              dig += 1
              fields.push('- 状态: 建议挖深')
              if (sources.length === 0) throw new Error(`[RT_INVALID_LEADS] ${where} status=建议挖深 时 sources 至少一条（url + A–D grade）`)
              const clue = singleLineText(item.clue ?? '')
              if (clue === '') throw new Error(`[RT_INVALID_LEADS] ${where} status=建议挖深 时 clue 必填`)
              const owner = singleLineText(item.owner ?? '')
              if (owner === '') throw new Error(`[RT_INVALID_LEADS] ${where} status=建议挖深 时 owner 必填`)
              fields.push(`- 支持来源: ${sources.map(source => `${source.url}（${source.grade}）`).join('，')}`)
              const retriever = singleLineText(item.retriever ?? '')
              if (retriever !== '') fields.push(`- 检索器: ${retriever}`)
              fields.push(`- 关键线索: ${clue}`)
              fields.push(`- 建议 owner: ${owner}${item.topic === undefined || item.topic.trim() === '' ? '' : `（对应 topic: ${item.topic.trim()}）`}`)
            }
            if (status === '已排除') {
              if (sources.length > 0) fields.push(`- 支持来源: ${sources.map(source => `${source.url}（${source.grade}）`).join('，')}`)
              const retriever = singleLineText(item.retriever ?? '')
              if (retriever !== '') fields.push(`- 检索器: ${retriever}`)
              const clue = singleLineText(item.clue ?? '')
              if (clue !== '') fields.push(`- 关键线索: ${clue}`)
              const owner = singleLineText(item.owner ?? '')
              if (owner !== '') fields.push(`- 建议 owner: ${owner}`)
            }
            blocks.push([`## 方向: ${direction}`, '', ...fields].join('\n'))
          }
          const rendered = `# Leads — ${bundleLabel}\n\n${blocks.join('\n\n')}\n`
          const problems = validateLeadsDocument(rendered)
          if (problems.length > 0) {
            throw new Error(`[RT_LEADS_SCHEMA_FAILED] 生成的 leads.md 未通过既有校验：${problems.join('；')}`)
          }
          writeWorkspaceFileAtomic(cwd, leadsRel, rendered, { createDir: false })
          logHostTool(ctx, 'research-tools', 'info', `event=leads_commit_index_ok bundle=${bundleLabel} leads=${args.leads.length}`)
          return Promise.resolve({ bundle: bundleLabel, path: leadsRel, leads: args.leads.length, dig, excluded })
        } catch (error) {
          const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
          logHostTool(ctx, 'research-tools', 'warn', `event=leads_commit_index_error reason=${reason}`)
          return Promise.reject(error instanceof Error ? error : new Error(String(error)))
        }
      },
      presentCall: () => ({ card: 'generic', title: 'Commit leads index', kind: 'other' }),
    }))
  }
}
