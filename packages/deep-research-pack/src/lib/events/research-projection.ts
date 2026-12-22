/**
 * research-projection.ts —— Host `sessionProjections` 与 Browser 消费方共用的纯增量研究态势投影。
 *
 * 唯一权威输入 = DSH 已提交会话日志（`SessionEvent`），零额外磁盘写入、零静默默认值。
 * Host 侧 `sessionProjections` 驱动 `initialResearchRunState` / `applyResearchRunEvent` /
 * `projectResearchRunView`，并在事件无关时严格返回原状态引用（`Object.is` 零下游开销）；
 * Browser 侧 `useSessions` 经 `selectSessionResearchProjection` 直接读取，零 N+1 follow 风暴。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { argsObjectOf, extractSlugFromToolArgs, resultBlockText, toolWritePathsOf, WRITE_TOOLS } from './journal-wire.ts'
import { finalPathOfWithin } from '../run/final-target.ts'
import { asRecord } from '../shared/text-fold.ts'

export const RESEARCH_RUN_PROJECTION_KEY = 'researchRun' as const

export type ResearchRunPhase = 'idle' | 'intake' | 'running' | 'hitl_pending' | 'delivered'
export type ResearchRunHitlKind = 'hitl1' | 'hitl2' | 'other'
/** 细粒度 HITL 卡片判型（单一事实源，供投影与外部 MCP HitlResolver 共用）。 */
export type HitlCardKind = 'hitl1_intake' | 'hitl1_plan' | 'hitl2_delivery' | 'clarification'

/** Client-visible wire projection value for one Session's Deep Research run state. */
export interface ResearchRunProjection {
  readonly schemaVersion: 1
  readonly slug: string | null
  readonly phase: ResearchRunPhase
  readonly hitlKind: ResearchRunHitlKind | null
  readonly deliveredPath: string | null
  /** 交付之后是否重新开工（同 bundle 重跑）；null = 交付态未被重开（BUG-771）。 */
  readonly reopenedAt?: number | null
  /** 是否 fork 继承种子会话（`header.isSeeded === true`）：继承交付态不得夺走原会话归属（BUG-852）。 */
  readonly isSeeded?: boolean
  readonly updatedAt: number
}

/** Host checkpoint-safe plain-JSON fold state (keeps write/read binding separate to prevent pre-check hijack). */
/** 最近一次 write tool/call 的可撤销快照；失败 tool/result 时回滚（BUG-884）。 */
export interface PendingWriteRollback {
  readonly callId: string
  readonly writeSlug: string | null
  readonly readSlug: string | null
  readonly kickoffSeen: boolean
  readonly deliveredPath: string | null
  readonly deliveredTurn: number | null
  readonly reopenedAt: number | null
}

export interface ResearchRunProjectionState {
  readonly schemaVersion: 1
  readonly writeSlug: string | null
  readonly readSlug: string | null
  readonly kickoffSeen: boolean
  readonly pendingAskCallId: string | null
  readonly hitlKind: ResearchRunHitlKind | null
  readonly deliveredPath: string | null
  /** 会话工作区根（header.cwd）：绝对 present 路径的归属校验；旧 checkpoint 无此字段 = null。 */
  readonly cwd: string | null
  /** 当前交付所属回合（wire 事件的 data.turn）；缺省 null = 回合未知，不据回合判重开。 */
  readonly deliveredTurn: number | null
  /** 交付后重开时刻（同 bundle 更晚回合的写）；下一次 present 清空。 */
  readonly reopenedAt: number | null
  /** 是否 fork 继承种子会话（`header.isSeeded === true`）（BUG-852）。 */
  readonly isSeeded?: boolean
  /** fork 继承前缀长度（Session.inheritedEventCount）：seq 小于它的继承事件不属于本会话（BUG-929）。 */
  readonly inheritedEventCount?: number
  /** 最近一次 write tool/call 前的撤销快照（BUG-884）；tool/result 失败时回滚、成功/未知时清除。 */
  readonly pendingWrite?: PendingWriteRollback | null
  /** 并发 write tool/call 的按序撤销快照栈（BUG-1047，上限 32）；旧 checkpoint 无此字段时回落 pendingWrite。 */
  readonly pendingWrites?: readonly PendingWriteRollback[]
  readonly updatedAt: number
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    researchRun: ResearchRunProjection
  }
  interface SessionProjectionStateMap {
    researchRun: ResearchRunProjectionState
  }
}

const RUN_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const TIMED_PENDING_RE = /"pending"\s*:\s*true/
const FINAL_VERSION_FILE_RE = /^v([1-9]\d{0,5})\.md$/

/** 交付后的记账写（不是重跑）：journal/run 与 ops 回执——写它们不得把已交付报告翻成重跑中。 */
const BOOKKEEPING_WRITE_PATH_RE = /(?:^|[\\/])(?:journal\.md|run\.md|delivered\.json|acceptance\.md|manifest\.json|audit\.md)$/

function turnNumberOf(data: Record<string, unknown> | undefined): number | null {
  const turn = data?.turn
  return typeof turn === 'number' && Number.isSafeInteger(turn) && turn >= 0 ? turn : null
}

interface WireEventLike {
  readonly type?: unknown
  readonly time?: unknown
  readonly seq?: unknown
  readonly data?: Record<string, unknown> | undefined
}

function eventTimeMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.trunc(value)
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed) && parsed >= 0) return Math.trunc(parsed)
  }
  return null
}

function slugFromToolArgs(name: string, args: unknown): string | null {
  return extractSlugFromToolArgs(name, args, RUN_SLUG_RE)
}

const HITL2_CARD_TEXT_RE = /定稿（按现稿交付）|按现稿定稿|finalize|deliver as[- ]is/i
const HITL1_PLAN_TEXT_RE = /按计划开跑|修订计划|run as planned|revise plan/i
const HITL1_INTAKE_TEXT_RE = /研究类型|research type/i

/**
 * 细粒度判定 `ask_user_question` 参数（或 SDK `questions` 数组）所属的深研 HITL 卡片类型。
 * 结构化 `question.id` 优先，其次按锚定选项文案回落；无法归类时一律显式返回 `'clarification'`（不猜测）。
 */
export function classifyHitlCard(input: unknown): HitlCardKind {
  const obj = argsObjectOf(input)
  const questions: readonly unknown[] = Array.isArray(input)
    ? input
    : (obj !== null && Array.isArray(obj.questions) ? obj.questions : [])
  const ids = new Set<string>()
  for (const q of questions) {
    const id = (q as { id?: unknown } | null)?.id
    if (typeof id === 'string' && id.trim() !== '') ids.add(id.trim())
  }
  if (ids.has('hitl2_delivery')) return 'hitl2_delivery'
  if (ids.has('hitl1_plan')) return 'hitl1_plan'
  if (ids.has('research_type')) return 'hitl1_intake'

  const texts = questions.length > 0
    ? `${questions.map(q => JSON.stringify(q ?? {})).join('\n')}\n${obj === null ? '' : JSON.stringify(obj)}`
    : (obj === null ? '' : JSON.stringify(obj))
  if (texts === '') return 'clarification'
  if (HITL2_CARD_TEXT_RE.test(texts)) return 'hitl2_delivery'
  if (HITL1_PLAN_TEXT_RE.test(texts)) return 'hitl1_plan'
  if (HITL1_INTAKE_TEXT_RE.test(texts)) return 'hitl1_intake'
  return 'clarification'
}

function hitlKindFromArgs(args: unknown): ResearchRunHitlKind {
  const kind = classifyHitlCard(args)
  if (kind === 'hitl2_delivery') return 'hitl2'
  if (kind === 'hitl1_intake' || kind === 'hitl1_plan') return 'hitl1'
  return 'other'
}

function isResearchBriefSkill(name: string, args: unknown): boolean {
  if (name !== 'skill') return false
  const obj = argsObjectOf(args)
  return obj !== null && obj.name === 'research-brief'
}

function resultTextOf(data: Record<string, unknown> | undefined): string {
  const message = data?.message as { readonly content?: unknown } | undefined
  const content = message?.content
  if (!Array.isArray(content)) return ''
  return content.map(resultBlockText).join('')
}

function isResultForCall(data: Record<string, unknown> | undefined, callId: string): boolean {
  if (callId === '' || data === undefined) return false
  const message = data.message as { readonly toolCallId?: unknown; readonly source?: { readonly callId?: unknown } } | undefined
  return message?.toolCallId === callId
    || message?.source?.callId === callId
    || data.callId === callId
}

/** tool/result 的 error.code（DSH 崩溃恢复的 TOOL_OUTCOME_UNKNOWN 即由此出现）。 */
function resultErrorCode(data: Record<string, unknown> | undefined): string | undefined {
  const error = asRecord(data?.error)
  return typeof error?.code === 'string' ? error.code : undefined
}

function isToolOutcomeUnknown(data: Record<string, unknown> | undefined): boolean {
  return resultErrorCode(data) === 'TOOL_OUTCOME_UNKNOWN'
}

/** 写入失败（护栏拒绝等）：message.isError 或带 error 身份；不算成功写入。
 * TOOL_OUTCOME_UNKNOWN 是崩溃恢复的“不知道有没有写”，不能当失败回滚（写可能已落盘）。 */
function isFailedToolResult(data: Record<string, unknown> | undefined): boolean {
  if (isToolOutcomeUnknown(data)) return false
  const message = asRecord(data?.message)
  return message?.isError === true || resultErrorCode(data) !== undefined
}

function normalizeFinalPath(raw: unknown, cwd: string | null): string | null {
  // 单一地址语义 = final-target：绝对路径必须落在会话 cwd 内，相对路径只认根/archive/_abandoned 的 drt_。
  return finalPathOfWithin(raw, cwd ?? undefined)
}
function finalFamilyRank(path: string): number {
  if (path.includes('/final/readable')) return 3
  if (FINAL_VERSION_FILE_RE.test(path.slice(path.lastIndexOf('/') + 1))) return 2
  return 1
}

function slugFromFinalPath(path: string): string | null {
  const m = /^(?:archive\/|_abandoned\/)?drt_([^/]+)\//.exec(path)
  return m?.[1] !== undefined && RUN_SLUG_RE.test(m[1]) ? m[1] : null
}

function effectiveSlugOf(state: ResearchRunProjectionState): string | null {
  if (state.writeSlug !== null) return state.writeSlug
  if (state.kickoffSeen) return null
  return state.readSlug
}

function phaseOf(state: ResearchRunProjectionState): ResearchRunPhase {
  if (typeof state.pendingAskCallId === 'string' && state.pendingAskCallId !== '') return 'hitl_pending'
  if (state.deliveredPath !== null) return 'delivered'
  if (effectiveSlugOf(state) !== null) return 'running'
  if (state.kickoffSeen) return 'intake'
  return 'idle'
}

/** Build the initial checkpoint-safe state for a Session header. */
export function initialResearchRunState(header?: {
  readonly createdAt?: unknown
  readonly cwd?: unknown
  readonly isSeeded?: unknown
}, inheritedEventCount?: number): ResearchRunProjectionState {
  const inherited = typeof inheritedEventCount === 'number' && Number.isSafeInteger(inheritedEventCount) && inheritedEventCount >= 0
    ? inheritedEventCount
    : 0
  return {
    schemaVersion: 1,
    writeSlug: null,
    readSlug: null,
    kickoffSeen: false,
    pendingAskCallId: null,
    hitlKind: null,
    deliveredPath: null,
    cwd: typeof header?.cwd === 'string' && header.cwd.trim() !== '' ? header.cwd : null,
    deliveredTurn: null,
    reopenedAt: null,
    isSeeded: header?.isSeeded === true,
    inheritedEventCount: inherited,
    updatedAt: eventTimeMs(header?.createdAt) ?? 0,
  }
}

/**
 * Pure incremental transition over one committed Session event.
 * Returns the exact same `state` reference (`Object.is`) for uninterested or malformed events.
 */
export function applyResearchRunEvent(
  state: ResearchRunProjectionState,
  event: unknown,
): ResearchRunProjectionState {
  if (typeof event !== 'object' || event === null) return state
  const e = event as WireEventLike
  const type = e.type
  if (typeof type !== 'string') return state
  // BUG-929：fork 的继承前缀（seq < inheritedEventCount）不是本会话事实（vendor user-questions 同源跳过）。
  if (typeof e.seq === 'number' && e.seq < (state.inheritedEventCount ?? 0)) return state
  // BUG-926：data:null 不是 record（typeof null === 'object'），按 malformed 原样返回 state。
  const data = asRecord(e.data) ?? undefined
  const ts = eventTimeMs(e.time) ?? state.updatedAt

  if (type === 'tool/call') {
    const name = typeof data?.name === 'string' ? data.name : ''
    if (name === '') return state
    const args = data?.arguments
    if (name === 'ask_user_question') {
      // BUG-1056：缺失/空/非串 callId 的 ask 无法被 isResultForCall 解除，直接忽略避免永久锁定 hitl_pending。
      const callId = typeof data?.callId === 'string' && data.callId.length > 0 ? data.callId : null
      if (callId === null) return state
      const kind = hitlKindFromArgs(args)
      const kickoffSeen = state.kickoffSeen || kind === 'hitl1'
      if (
        state.pendingAskCallId === callId
        && state.hitlKind === kind
        && state.kickoffSeen === kickoffSeen
        && state.updatedAt === ts
      ) return state
      return {
        ...state,
        kickoffSeen,
        pendingAskCallId: callId,
        hitlKind: kind,
        updatedAt: ts,
      }
    }
    const kickoffAdd = isResearchBriefSkill(name, args)
    const slug = slugFromToolArgs(name, args)
    if (!kickoffAdd && slug === null) return state
    const writeSlug = slug !== null && WRITE_TOOLS.has(name) ? slug : state.writeSlug
    const readSlug = slug !== null && !WRITE_TOOLS.has(name) && state.writeSlug === null ? slug : state.readSlug
    const kickoffSeen = state.kickoffSeen || kickoffAdd
    const switchedWriteSlug = writeSlug !== null && writeSlug !== state.writeSlug
    const writeCallId = slug !== null && WRITE_TOOLS.has(name) && typeof data?.callId === 'string' ? data.callId : null
    const deliveredPath = switchedWriteSlug ? null : state.deliveredPath
    // BUG-771：交付后同一 bundle 的「更晚回合」写 = 重跑重开；记账写（journal/run/ops 回执）不算，
    // 新 present 才清空。回合号缺省（旧日志/合成事件）时保守不判重开，绝不伪造进行态。
    const callTurn = turnNumberOf(data)
    const writtenPaths = WRITE_TOOLS.has(name) ? toolWritePathsOf(name, args) : []
    // BUG-804：一次多文件 apply_patch 可同时触及多个 drt_<slug>；只有属于当前 writeSlug 的实质写
    // 才能把本 bundle 标成 reopened。别的 bundle 的 findings 不得借道本 bundle 的重开判定。
    const belongsToWriteSlug = (target: string, bundleSlug: string): boolean => {
      const normalized = target.replaceAll('\\', '/')
      const marker = `drt_${bundleSlug}/`
      const at = normalized.indexOf(marker)
      return at === 0 || (at > 0 && normalized[at - 1] === '/')
    }
    const hasSubstantiveWrite = writeSlug !== null && writtenPaths.some((p) => {
      const normalized = p.replaceAll('\\', '/')
      return belongsToWriteSlug(normalized, writeSlug) && !BOOKKEEPING_WRITE_PATH_RE.test(normalized)
    })
    const reopenedEvidence = deliveredPath !== null
      && !switchedWriteSlug
      && writeSlug !== null
      && writeSlug === state.writeSlug
      && hasSubstantiveWrite
      && callTurn !== null
      && state.deliveredTurn !== null
      && callTurn > state.deliveredTurn
    const reopenedAt = reopenedEvidence
      ? (state.reopenedAt ?? ts)
      : (switchedWriteSlug || deliveredPath === null ? null : state.reopenedAt)
    if (
      writeSlug === state.writeSlug
      && readSlug === state.readSlug
      && kickoffSeen === state.kickoffSeen
      && deliveredPath === state.deliveredPath
      && reopenedAt === state.reopenedAt
    ) return state
    const prevPending = state.pendingWrites !== undefined
      ? state.pendingWrites
      : (state.pendingWrite !== undefined && state.pendingWrite !== null ? [state.pendingWrite] : [])
    const nextPending = writeCallId === null || writeCallId === ''
      ? prevPending
      : [
        ...prevPending.slice(-31),
        {
          callId: writeCallId,
          writeSlug: state.writeSlug,
          readSlug: state.readSlug,
          kickoffSeen: state.kickoffSeen,
          deliveredPath: state.deliveredPath,
          deliveredTurn: state.deliveredTurn,
          reopenedAt: state.reopenedAt,
        },
      ]
    return {
      ...state,
      writeSlug,
      readSlug,
      kickoffSeen,
      deliveredPath,
      reopenedAt,
      ...(writeCallId === null || writeCallId === '' ? {} : {
        pendingWrite: null,
        pendingWrites: nextPending,
      }),
      updatedAt: ts,
    }
  }

  if (type === 'tool/result') {
    const pending = state.pendingWrites !== undefined
      ? state.pendingWrites
      : (state.pendingWrite !== undefined && state.pendingWrite !== null ? [state.pendingWrite] : [])
    const matchIdx = pending.findIndex(item => isResultForCall(data, item.callId))
    if (matchIdx >= 0) {
      const entry = pending[matchIdx]
      if (entry === undefined) return state
      if (isFailedToolResult(data)) {
        // BUG-884 / BUG-1047：并发 write 按 callId 索引；若非末位失败，把其前态 rebase 给后一位；
        // 若末位失败，直接回滚至其前态。
        if (matchIdx + 1 < pending.length) {
          const next = pending[matchIdx + 1]
          if (next === undefined) return state
          const rebased: PendingWriteRollback = {
            ...entry,
            callId: next.callId,
          }
          const remaining = [
            ...pending.slice(0, matchIdx),
            rebased,
            ...pending.slice(matchIdx + 2),
          ]
          return { ...state, pendingWrite: null, pendingWrites: remaining, updatedAt: ts }
        }
        const remaining = pending.slice(0, matchIdx)
        return {
          ...state,
          writeSlug: entry.writeSlug,
          readSlug: entry.readSlug,
          kickoffSeen: entry.kickoffSeen,
          deliveredPath: entry.deliveredPath,
          deliveredTurn: entry.deliveredTurn,
          reopenedAt: entry.reopenedAt,
          pendingWrite: null,
          pendingWrites: remaining,
          updatedAt: ts,
        }
      }
      // 成功或 TOOL_OUTCOME_UNKNOWN：提交至 matchIdx，丢弃 0..matchIdx 防止更早失败回滚已提交写。
      const remaining = pending.slice(matchIdx + 1)
      return { ...state, pendingWrite: null, pendingWrites: remaining, updatedAt: ts }
    }
    if (state.pendingAskCallId === null) return state
    if (!isResultForCall(data, state.pendingAskCallId)) return state
    if (TIMED_PENDING_RE.test(resultTextOf(data))) return state
    if (isToolOutcomeUnknown(data)) return state
    return {
      ...state,
      pendingAskCallId: null,
      hitlKind: null,
      updatedAt: ts,
    }
  }

  if (type === 'user/message') {
    if (state.pendingAskCallId === null) return state
    // BUG-900：vendor 的 settle 判据 = source.kind === 'user-question-reply' 且 callId 命中当前 pending ask；
    // 普通 source.kind='user' 消息（time-context / guard / 子代理通知同族）不得清待决。
    const replySource = asRecord(data?.source)
    if (replySource?.kind !== 'user-question-reply' || replySource.callId !== state.pendingAskCallId) return state
    return {
      ...state,
      pendingAskCallId: null,
      hitlKind: null,
      updatedAt: ts,
    }
  }

  if (type === 'deliverables/presented') {
    const files = data?.files
    if (!Array.isArray(files)) return state
    let best: { path: string; rank: number } | null = null
    for (const file of files) {
      const path = normalizeFinalPath((file as { path?: unknown } | null | undefined)?.path, state.cwd)
      if (path === null) continue
      const rank = finalFamilyRank(path)
      if (best === null || rank > best.rank) best = { path, rank }
    }
    if (best === null) return state
    const inferredSlug = state.writeSlug ?? slugFromFinalPath(best.path)
    const deliveredTurn = turnNumberOf(data) ?? state.deliveredTurn
    if (
      state.deliveredPath === best.path
      && state.writeSlug === inferredSlug
      && state.deliveredTurn === deliveredTurn
      && state.reopenedAt === null
      && state.updatedAt === ts
    ) return state
    return {
      ...state,
      writeSlug: inferredSlug,
      deliveredPath: best.path,
      deliveredTurn,
      reopenedAt: null,
      // BUG-1047：deliverables/presented 为已提交事实，清空旧 pendingWrites 避免迟到失败 write 抹掉交付路径。
      pendingWrite: null,
      pendingWrites: [],
      updatedAt: ts,
    }
  }

  return state
}

const projectedViewCache = new WeakMap<ResearchRunProjectionState, ResearchRunProjection>()

/**
 * Project checkpoint state into its stable client wire view.
 * Reuses the cached view object per state reference so identical states keep `Object.is`.
 */
export function projectResearchRunView(state: ResearchRunProjectionState): ResearchRunProjection {
  const cached = projectedViewCache.get(state)
  if (cached !== undefined) return cached
  const phase = phaseOf(state)
  const view: ResearchRunProjection = {
    schemaVersion: 1,
    slug: effectiveSlugOf(state),
    phase,
    hitlKind: phase === 'hitl_pending' ? state.hitlKind : null,
    deliveredPath: state.deliveredPath,
    reopenedAt: state.reopenedAt,
    isSeeded: state.isSeeded === true,
    updatedAt: state.updatedAt,
  }
  projectedViewCache.set(state, view)
  return view
}

/** Convenience pure fold over an ordered event sequence (for tests and offline verification). */
export function foldResearchRunEvents(
  events: readonly unknown[],
  header?: { readonly createdAt?: unknown; readonly cwd?: unknown; readonly isSeeded?: unknown },
  inheritedEventCount?: number,
): ResearchRunProjection {
  let state = initialResearchRunState(header, inheritedEventCount)
  for (const event of events) state = applyResearchRunEvent(state, event)
  return projectResearchRunView(state)
}

/**
 * 协议是否已锁定提交（M6 快照隔离）：
 * 一旦会话写盘过研究目录（`writeSlug !== null`）或已交付终稿（`deliveredPath !== null`），
 * 停用工作区开题默认注入与输入框旁默认入口，避免改下场默认串扰在跑旧场。
 */
export function isSessionProtocolLocked(
  events: readonly unknown[],
  header?: { readonly createdAt?: unknown; readonly cwd?: unknown; readonly isSeeded?: unknown },
): boolean {
  let state = initialResearchRunState(header)
  for (const event of events) state = applyResearchRunEvent(state, event)
  return state.writeSlug !== null || state.deliveredPath !== null
}

/** Minimal browser `useSessions` snapshot slice needed to read `researchRun` projections. */
export interface ResearchSessionsSnapshotLike {
  readonly ids: readonly SessionId[]
  readonly byId: Readonly<Record<string, {
    readonly id: SessionId
    readonly origin?: string
    readonly cwd?: string
    readonly updatedAt?: number
    readonly projectionValues?: Readonly<Record<string, unknown>> & { readonly researchRun?: unknown }
  } | undefined>>
  readonly projectionsBySession?: Readonly<Record<string, {
    readonly values?: Readonly<Record<string, unknown>> & { readonly researchRun?: unknown }
  } | undefined>>
}

function parsePhase(raw: unknown): ResearchRunPhase | null {
  if (raw === 'idle' || raw === 'intake' || raw === 'running' || raw === 'hitl_pending' || raw === 'delivered') return raw
  return null
}

function parseHitlKind(raw: unknown): ResearchRunHitlKind | null {
  if (raw === null) return null
  if (raw === 'hitl1' || raw === 'hitl2' || raw === 'other') return raw
  return null
}

function isNormalizedProjectionView(raw: unknown): raw is ResearchRunProjection {
  const rec = asRecord(raw)
  if (rec === null || rec.schemaVersion !== 1 || typeof rec.updatedAt !== 'number') return false
  if (parsePhase(rec.phase) === null) return false
  if (typeof rec.slug !== 'string' && rec.slug !== null) return false
  if (rec.hitlKind !== null && parseHitlKind(rec.hitlKind) === null) return false
  if (typeof rec.deliveredPath !== 'string' && rec.deliveredPath !== null) return false
  if (rec.reopenedAt !== undefined && rec.reopenedAt !== null && typeof rec.reopenedAt !== 'number') return false
  if (rec.isSeeded !== undefined && typeof rec.isSeeded !== 'boolean') return false
  return true
}

function asProjectionView(raw: unknown): ResearchRunProjection | null {
  if (isNormalizedProjectionView(raw)) return raw
  const rec = asRecord(raw)
  if (rec === null || rec.schemaVersion !== 1 || typeof rec.updatedAt !== 'number') return null
  const phase = parsePhase(rec.phase)
  if (phase === null) return null
  const slug = typeof rec.slug === 'string' ? rec.slug : rec.slug === null ? null : undefined
  const hitlKind = rec.hitlKind === null || rec.hitlKind === undefined ? null : parseHitlKind(rec.hitlKind)
  const deliveredPath = typeof rec.deliveredPath === 'string' ? rec.deliveredPath : rec.deliveredPath === null ? null : undefined
  const reopenedAt = typeof rec.reopenedAt === 'number' ? rec.reopenedAt : rec.reopenedAt === null ? null : undefined
  if (slug === undefined || deliveredPath === undefined) return null
  if (rec.hitlKind !== null && rec.hitlKind !== undefined && hitlKind === null) return null
  return {
    schemaVersion: 1,
    slug,
    phase,
    hitlKind,
    deliveredPath,
    ...(reopenedAt !== undefined ? { reopenedAt } : {}),
    ...(typeof rec.isSeeded === 'boolean' ? { isSeeded: rec.isSeeded } : {}),
    updatedAt: rec.updatedAt,
  }
}

/**
 * Read one Session's `researchRun` projection from the browser sessions snapshot.
 * Prefers the live sequenced projection store, falling back to cold-cached listing hints.
 */
export function selectSessionResearchProjection(
  sessions: ResearchSessionsSnapshotLike,
  sessionId: SessionId,
): ResearchRunProjection | null {
  const live = asProjectionView(sessions.projectionsBySession?.[sessionId]?.values?.researchRun)
  if (live !== null) return live
  return asProjectionView(sessions.byId[sessionId]?.projectionValues?.researchRun)
}

function normalizeCwd(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  return trimmed === '' ? null : trimmed
}

export type SessionDotState = 'warning' | 'done' | 'ongoing' | 'idle'

/**
 * 推导会话列表与起步卡共用的状态圆点语义：
 *   - `hitl_pending` → `warning`
 *   - `delivered` → `done`
 *   - `running === true` → `ongoing`
 *   - 其余暂停/历史/闲置会话 → `idle`
 */
export function resolveSessionDotState(
  projection: (Pick<ResearchRunProjection, 'phase'> & { readonly reopenedAt?: number | null }) | null | undefined,
  isLiveRunning: boolean,
): SessionDotState {
  if (projection?.phase === 'hitl_pending') return 'warning'
  // BUG-884：reopenedAt 只描述“以重开”不是活；先判 running，否则停止的重开会话永久转圈。
  if (projection?.phase === 'delivered' && (projection.reopenedAt ?? null) === null) return 'done'
  return isLiveRunning ? 'ongoing' : 'idle'
}

export type RunSessionMatch =
  | {
    readonly kind: 'owned'
    readonly sessionId: SessionId
    readonly projection: ResearchRunProjection
    readonly isActive: boolean
  }
  | { readonly kind: 'orphan' }

/**
 * Resolve which non-subagent local Session owns a workspace `drt_<slug>` bundle.
 * Matches exact `slug` plus normalized `cwd` (when both are known); never fabricates
 * ownership from `activeSessionId` when no Session's projection claims the slug.
 */
export function resolveRunSessionMatch(input: {
  readonly slug: string
  readonly workspaceCwd: string | null
  readonly activeSessionId: SessionId | null
  readonly archivedIds?: ReadonlySet<string> | undefined
  readonly sessions: ResearchSessionsSnapshotLike
}): RunSessionMatch {
  const targetSlug = input.slug.trim().replace(/^drt_/, '')
  if (targetSlug === '') return { kind: 'orphan' }
  const targetCwd = normalizeCwd(input.workspaceCwd)
  let best: {
    sessionId: SessionId
    projection: ResearchRunProjection
    score: number
    isActive: boolean
    isInherited: boolean
  } | null = null

  for (const id of input.sessions.ids) {
    if (input.archivedIds?.has(id) === true) continue
    const row = input.sessions.byId[id]
    if (row === undefined || row.origin === 'subagent') continue
    const projection = selectSessionResearchProjection(input.sessions, id)
    if (projection === null || projection.slug !== targetSlug) continue
    const rowCwd = normalizeCwd(row.cwd)
    if (targetCwd !== null && rowCwd !== null && rowCwd !== targetCwd) continue
    const isInherited = projection.isSeeded === true || row.origin === 'rewind'
    const isActive = id === input.activeSessionId
    const score = Math.max(projection.updatedAt, row.updatedAt ?? 0)
    const beatsBest = best === null
      || (!isInherited && best.isInherited)
      || (isInherited === best.isInherited && (score > best.score || (score === best.score && isActive && !best.isActive)))
    if (beatsBest) {
      best = { sessionId: id, projection, score, isActive, isInherited }
    }
  }

  if (best === null) return { kind: 'orphan' }
  return {
    kind: 'owned',
    sessionId: best.sessionId,
    projection: best.projection,
    isActive: best.isActive,
  }
}
