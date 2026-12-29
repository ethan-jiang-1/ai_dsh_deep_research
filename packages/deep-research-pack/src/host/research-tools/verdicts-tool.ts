/**
 * Host 工具：`review_record_verdicts`（无损读取 Critic child 会话并原子落盘 `review/verdicts-r<round>.json`）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync } from 'node:fs'
import { ensureSafeBundleSubdir, resolveBundleTarget, validateSafeInt } from '../bundle-target.ts'
import { getOptionalHostService } from '../dsh-seam.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from '../../method-library-io.ts'
import { logHostTool } from '../tool-tx.ts'
import { OwnSessionJournal, writeBundleSlugsOf } from '../../lib/events/journal-wire.ts'
import { RUN_SLUG } from '../../lib/run/bundle.ts'
import {
  MAX_ROUNDS,
  extractChildSessionFacts,
  nextVerbatimTextIndex,
  parseClaims,
  parseRawVerdicts,
  parseVerdicts,
  projectVerdict,
  validateVerdictsFile,
  verdictClaimRuleProblems,
  type VerdictBatch,
  type VerdictRow,
} from '../../lib/run/verdicts-schema.ts'
import { asRecord } from '../../lib/shared/text-fold.ts'
import {
  formatToolErrorReason,
  readObservedSession,
  readSafeExistingText,
  requireTopLevelLeadSession,
  type DefineToolFn,
  type SessionQueryLike,
} from './shared.ts'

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

interface PriorVerdictRound {
  readonly round: number
  readonly batches: readonly VerdictBatch[]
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

function isSessionQueryLike(value: unknown): value is SessionQueryLike {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'observeSession') === 'function'
}

/** 注册 Lead 专属 `review_record_verdicts` 工具。 */
export function registerVerdictsTool(ctx: Context, defineTool: DefineToolFn): void {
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

        const rawSessionQuery = getOptionalHostService(ctx, 'sessionQuery')
        if (!isSessionQueryLike(rawSessionQuery)) {
          throw new Error('[RT_NO_SESSION_QUERY] 宿主未提供 sessionQuery.observeSession，无法无损读取 Critic child 会话')
        }
        const sessionQuery = rawSessionQuery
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
          let facts: ReturnType<typeof extractChildSessionFacts>
          try {
            const events = await observation.data.readEvents()
            facts = extractChildSessionFacts(events, observation.header)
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
        logHostTool(ctx, 'research-tools', 'warn', `event=record_verdicts_error reason=${formatToolErrorReason(error)}`)
        throw error instanceof Error ? error : new Error(String(error))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Record claim verdicts', kind: 'other' }),
  }))
}
