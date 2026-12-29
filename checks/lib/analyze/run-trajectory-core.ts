// checks/lib/analyze/run-trajectory-core.ts — 多角色研究轨迹体检纯核（keyless，零 IO）。
import { summarizeFirstAttempt } from './first-attempt.ts'
import type { VerdictCounts } from './first-attempt.ts'
import { objectOf, textOfStringOrEmpty } from '../shared/unknown-readers.ts'
import { durableAgentPresetOf } from '../shared/agent-preset.ts'
export type { VerdictCounts }

/** 从 DSH V4 `assistant/message` 的 `usage` 对象提取有限 token 增量（单源共用）。 */
export function extractUsageTokenDelta(usage: Readonly<Record<string, unknown>>): {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
} {
  const inp = Number(usage.inputTokens ?? 0)
  const out = Number(usage.outputTokens ?? 0)
  const cr = Number(usage.cacheReadTokens ?? 0)
  const cw = Number(usage.cacheWriteTokens ?? 0)
  return {
    inputTokens: Number.isFinite(inp) ? inp : 0,
    outputTokens: Number.isFinite(out) ? out : 0,
    cacheReadTokens: Number.isFinite(cr) ? cr : 0,
    cacheWriteTokens: Number.isFinite(cw) ? cw : 0,
  }
}
//
// 从 Lead 根会话 + 全部子会话（teammate / subagent）的事件流还原整棵角色树、汇总成本/步数/技能，
// 并检出深研域 5 类非确定性反模式（Diagnostic Smells）；同时支持按时间窗关联原生 web.log 的
// `[deep-research:*]` 运行留痕。只读投影（show），不做交付放行裁决。

/** 一条会话事件：判据按 `type` 分支，未知字段统一收窄（`data` 段 = 键值包，逐层按需收窄）。 */
export interface TrajectoryEvent {
  [key: string]: unknown
  type?: string | undefined
  time?: number | undefined
  createdAt?: number | undefined
  parentSession?: string | undefined
  agentPreset?: string | undefined
  delegationDepth?: number | undefined
  id?: string | undefined
  data?: Readonly<Record<string, unknown>> | null | undefined
}

/** 轨迹体检的会话输入。 */
export interface TrajectorySessionInput {
  sessionId: string
  events: readonly TrajectoryEvent[]
  missing?: boolean
}

/** bundle 侧的盘上事实（对账交付叙述数字用）。 */
export interface TrajectoryBundleFacts {
  slug?: string
  evidenceCount?: number | null
  verdictCounts?: VerdictCounts | null
  r1VerdictCounts?: VerdictCounts | null
}

/** 一条反模式检出（`step` 缺省 = 无法定位到步）。 */
export interface TrajectorySmell {
  code: 'missing-skill' | 'fetch-anomaly' | 'orchestration-drift' | 'write-conflict' | 'count-mismatch' | 'missing-child'
  severity: 'warn' | 'error'
  sessionId: string
  step?: number | undefined
  detail: string
}

/** 单个会话的拓扑/成本/行为汇总。 */
export interface SessionSummary {
  sessionId: string
  parentSession: string | null
  role: string
  label: string | null
  delegationDepth: number
  turns: number
  steps: number
  createdAt: number | null
  lastEventAt: number | null
  wallClockMs: number
  toolCalls: number
  toolErrors: number
  inTok: number
  outTok: number
  cacheReadTok: number
  cacheHitRate: number
  maxContext: number
  loadedSkills: string[]
  goalCompleted: boolean
  missing: boolean
}

/** 工具调用参数（`JSON.parse` 后的对象；判据按需读键）。 */
type ToolCallArgs = Readonly<Record<string, unknown>>

const UUID_RE = /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/gi
const MOJIBAKE_RE = /\ufffd/g

/** 按候选顺序取第一个字符串字段（缺失/非字符串跳过；全缺 = 空串）。 */
const firstTextOf = (...values: readonly unknown[]): string => {
  for (const value of values) {
    if (typeof value === 'string') return value
  }
  return ''
}

export function normalizeSessionId(id: unknown): string {
  return textOfStringOrEmpty(id).replace(/^session-/, '')
}

/**
 * 从 DSH 原生权威事件（`subagent/catalog`、`team/member`）提取确切子会话 ID。
 * 缺盘时可据此 100% 确定地标出 `missing-child`，不会把网页随机 UUID 误判为缺席子会话。
 */
export function discoverExplicitChildSessionIds(events: readonly TrajectoryEvent[], selfId = ''): string[] {
  const selfNorm = normalizeSessionId(selfId)
  const found = new Set<string>()
  for (const ev of events) {
    const data = objectOf(ev.data)
    if (ev.type === 'subagent/catalog' && typeof data?.childId === 'string') {
      const id = normalizeSessionId(data.childId).toLowerCase()
      if (id !== '' && id !== selfNorm) found.add(id)
    } else if (ev.type === 'team/member') {
      const member = objectOf(data?.member)
      if (member !== null && typeof member.id === 'string') {
        const id = normalizeSessionId(member.id).toLowerCase()
        if (id !== '' && id !== selfNorm) found.add(id)
      }
    }
  }
  return [...found]
}

/**
 * 从会话事件文本中提取可能关联的子会话 UUID（供本地目录精准寻址，不扫全盘）。
 */
export function discoverReferencedSessionIds(events: readonly TrajectoryEvent[], selfId = ''): string[] {
  const selfNorm = normalizeSessionId(selfId)
  const found = new Set<string>(discoverExplicitChildSessionIds(events, selfId))
  for (const ev of events) {
    if (ev.type === 'tool/result' || ev.type === 'user/message' || ev.type === 'agent/inbox/spliced' || ev.type === 'subagent/spawned') {
      const text = JSON.stringify(ev.data ?? '')
      for (const match of text.matchAll(UUID_RE)) {
        const id = (match[1] ?? '').toLowerCase()
        if (id !== selfNorm) found.add(id)
      }
    }
  }
  return [...found]
}

/** 解析工具调用参数字符串（畸形/非字符串 → 空对象，不 throw）。 */
function safeParseJson(raw: unknown): ToolCallArgs {
  if (typeof raw !== 'string') return {}
  try {
    const val: unknown = JSON.parse(raw)
    const rec = objectOf(val)
    return rec ?? {}
  } catch {
    return {}
  }
}

/** 从工具调用里提取被加载的 skill 名（`skill` 工具或 read SKILL.md 回退）。 */
function skillLoadedFromCall(name: string, args: ToolCallArgs): string | null {
  if (name === 'skill' && typeof args.name === 'string' && args.name.trim() !== '') return args.name.trim()
  if (name === 'read') {
    const m = /\/skills\/([^/]+)\/SKILL\.md$/i.exec(firstTextOf(args.file_path, args.path))
    if (m) return m[1] ?? null
  }
  return null
}

/** 把消息 content 段拍平成文本（字符串原样；块数组取 text 块拼接）。 */
function contentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((block) => {
    const rec = objectOf(block)
    const text = rec?.text
    return typeof text === 'string' ? text : ''
  }).join('\n')
}

/**
 * 汇总单个会话的拓扑元信息、成本与行为事实。
 */
export function summarizeSession(input: TrajectorySessionInput): SessionSummary {
  const { sessionId, events, missing = false } = input
  if (missing) {
    return {
      sessionId, parentSession: null, role: 'unknown', label: null, delegationDepth: 1,
      turns: 0, steps: 0, createdAt: null, lastEventAt: null, wallClockMs: 0,
      toolCalls: 0, toolErrors: 0, inTok: 0, outTok: 0, cacheReadTok: 0, cacheHitRate: 0,
      maxContext: 0, loadedSkills: [], goalCompleted: false, missing: true,
    }
  }

  let parentSession: string | null = null
  const role = durableAgentPresetOf(events) ?? 'unknown'
  let label: string | null = null
  let delegationDepth = 0
  let turns = 0
  let steps = 0
  let createdAt: number | null = null
  let lastEventAt: number | null = null
  let toolCalls = 0
  let toolErrors = 0
  let inTok = 0
  let outTok = 0
  let cacheReadTok = 0
  let maxContext = 0
  let goalCompleted = false
  const loadedSkills = new Set<string>()

  for (const ev of events) {
    const data = objectOf(ev.data)
    const createdValue = ev.createdAt
    if (typeof createdValue === 'number' && createdAt === null) createdAt = createdValue
    const eventTime = ev.time
    if (typeof eventTime === 'number') {
      if (createdAt === null) createdAt = eventTime
      if (lastEventAt === null || eventTime > lastEventAt) lastEventAt = eventTime
    }
    if (ev.type === 'session') {
      if (typeof ev.parentSession === 'string') parentSession = ev.parentSession
      if (typeof ev.delegationDepth === 'number') delegationDepth = ev.delegationDepth
    } else if (ev.type === 'subagent/descriptor') {
      const labelValue = data?.label
      if (typeof labelValue === 'string') label = labelValue
    } else if (ev.type === 'session/title') {
      const titleValue = data?.title
      if (typeof titleValue === 'string' && label === null) label = titleValue
    } else if (ev.type === 'step/start') {
      const turnValue = data?.turn
      if (typeof turnValue === 'number') turns = Math.max(turns, turnValue)
      steps += 1
    } else if (ev.type === 'goal/change' && data?.operation === 'complete') {
      goalCompleted = true
    } else if (ev.type === 'tool/call') {
      toolCalls += 1
      const sk = skillLoadedFromCall(textOfStringOrEmpty(data?.name), safeParseJson(data?.arguments))
      if (sk !== null) loadedSkills.add(sk)
    } else if (ev.type === 'tool/result') {
      const txt = contentText(objectOf(data?.message)?.content)
      // BUG-902：v4 的 isError 在 data.message.isError（旧 data.isError 兼容 fallback）。
      if (objectOf(data?.message)?.isError === true || data?.isError || /^Error:/i.test(txt)) toolErrors += 1
    } else if (ev.type === 'assistant/message') {
      const message = objectOf(data?.message)
      const usage = objectOf(data?.usage) ?? objectOf(message?.usage)
      if (usage !== null) {
        const delta = extractUsageTokenDelta(usage)
        inTok += delta.inputTokens
        outTok += delta.outputTokens
        cacheReadTok += delta.cacheReadTokens
        const ctxSize = delta.inputTokens + delta.cacheReadTokens + delta.cacheWriteTokens
        if (ctxSize > maxContext) maxContext = ctxSize
      }
    }
  }

  const totalInput = inTok + cacheReadTok
  const cacheHitRate = totalInput > 0 ? Number((cacheReadTok / totalInput).toFixed(4)) : 0
  const wallClockMs = createdAt !== null && lastEventAt !== null && lastEventAt >= createdAt ? lastEventAt - createdAt : 0

  return {
    sessionId, parentSession, role, label, delegationDepth,
    turns, steps, createdAt, lastEventAt, wallClockMs,
    toolCalls, toolErrors, inTok, outTok, cacheReadTok, cacheHitRate,
    maxContext, loadedSkills: [...loadedSkills], goalCompleted, missing: false,
  }
}

/** `detectTrajectorySmells` 的入参。 */
export interface DetectTrajectorySmellsInput {
  sessions: readonly TrajectorySessionInput[]
  rootSessionId: string
  bundleFacts?: TrajectoryBundleFacts | null | undefined
  localTimeoutMs?: number | undefined
}

/**
 * 检出深研域 5 类非确定性反模式（外加缺失子会话显性告警）。
 */
export function detectTrajectorySmells({ sessions, rootSessionId, bundleFacts = null, localTimeoutMs = 10_000 }: DetectTrajectorySmellsInput): TrajectorySmell[] {
  const smells: TrajectorySmell[] = []
  const nativeTasks = new Map<string, { subject: string, status: string, revision: number }>()
  const toolTasks = new Map<string, { subject: string, status: string }>()
  let taskCounter = 0
  let rootGoalCompleted = false

  for (const s of sessions) {
    if (s.missing) {
      smells.push({
        code: 'missing-child',
        severity: 'warn',
        sessionId: s.sessionId,
        detail: `子会话日志缺失：${s.sessionId}（仅导出单会话或文件已移走）`,
      })
      continue
    }

    const isRoot = normalizeSessionId(s.sessionId) === normalizeSessionId(rootSessionId)
    const loadedSkills = new Set<string>()
    /** 单会话内按 callId 记下的调用事实（tool/result 侧回看参数与时刻）。 */
    interface CallFact {
      name: string
      args: ToolCallArgs
      time: number | null
      step: number | undefined
    }
    const callsById = new Map<string, CallFact>()
    const subagentsPerStep = new Map<string, { step: number, count: number, batchLikes: number }>()
    const missingSkillKinds = new Set<string>()
    const rootFinalTexts: string[] = []

    for (const ev of s.events) {
      if (isRoot && ev.type === 'goal/change' && ev.data?.operation === 'complete') rootGoalCompleted = true
      const task = objectOf(ev.data?.task)
      if (ev.type === 'team/task' && task !== null && typeof task.id === 'string') {
        const revisionValue = task.revision
        const rev = typeof revisionValue === 'number' ? revisionValue : 0
        const prev = nativeTasks.get(task.id)
        if (!prev || rev >= prev.revision) {
          nativeTasks.set(task.id, {
            subject: typeof task.subject === 'string' ? task.subject : task.id,
            status: typeof task.status === 'string' ? task.status : 'pending',
            revision: rev,
          })
        }
      }

      if (ev.type === 'tool/call') {
        const name = textOfStringOrEmpty(ev.data?.name)
        const args = safeParseJson(ev.data?.arguments)
        const turnValue = ev.data?.turn
        const turn = typeof turnValue === 'number' ? turnValue : 0
        const stepValue = ev.data?.step
        const step = typeof stepValue === 'number' ? stepValue : undefined
        const callId = typeof ev.data?.callId === 'string' ? ev.data.callId : ''
        if (callId !== '') callsById.set(callId, { name, args, time: typeof ev.time === 'number' ? ev.time : null, step })

        const sk = skillLoadedFromCall(name, args)
        if (sk !== null) loadedSkills.add(sk)
        if (name === 'subagent' && step !== undefined) {
          const k = `${turn}:${step}`
          const prev = subagentsPerStep.get(k)
          // claim 复核批次判型（BUG-499/500）：synthesis §5 的「串行逐批」只管辖 claim 复核批次；
          // Wave 并行的证据派发（plan 的 Wave 分组）是设计，不在此判据。
          const preset = firstTextOf(args.agent_preset, args.preset, args.role).trim().toLowerCase()
          const batchLike = preset !== 'analyst' && preset !== 'scout'
            && /claim|复核|裁决|verdict|批次/i.test(JSON.stringify(args))
          subagentsPerStep.set(k, { step, count: (prev?.count ?? 0) + 1, batchLikes: (prev?.batchLikes ?? 0) + (batchLike ? 1 : 0) })
        }
        if (name === 'write' || name === 'edit') {
          const fp = firstTextOf(args.file_path, args.path)
          if (isRoot && /(?:^|\/)(?:findings|final)\.md$/.test(fp) && !loadedSkills.has('synthesis')) missingSkillKinds.add('synthesis')
          if (!isRoot && /(?:^|\/)evidence\/[^/]+\.md$/.test(fp) && !loadedSkills.has('evidence-extraction')) missingSkillKinds.add('evidence')
          if (!isRoot && /(?:^|\/)review\.md$/.test(fp) && !loadedSkills.has('adversarial-review')) missingSkillKinds.add('review')
          if (!isRoot && /(?:^|\/)leads\.md$/.test(fp) && !loadedSkills.has('lead-mapping')) missingSkillKinds.add('leads')
        }
        if (name === 'team_task_create') {
          taskCounter += 1
          const tid = `task-${taskCounter}`
          toolTasks.set(tid, { subject: typeof args.subject === 'string' ? args.subject : tid, status: 'pending' })
        } else if (name === 'team_task_update' && typeof args.task_id === 'string') {
          const prev = toolTasks.get(args.task_id) ?? { subject: args.task_id, status: 'pending' }
          if (args.action === 'claim' || args.action === 'reassign') prev.status = 'in_progress'
          else if (args.action === 'complete') prev.status = 'completed'
          else if (args.action === 'cancel') prev.status = 'cancelled'
          toolTasks.set(args.task_id, prev)
        } else if (isRoot && name === 'ask_user_question') {
          const qs: unknown[] = Array.isArray(args.questions) ? args.questions : []
          for (const q of qs) {
            const question = objectOf(q)
            if (typeof question?.question === 'string') rootFinalTexts.push(question.question)
          }
        }
      } else if (ev.type === 'tool/result') {
        const message = objectOf(ev.data?.message)
        const callId = firstTextOf(ev.data?.callId, message?.toolCallId)
        const call = callsById.get(callId)
        const txt = contentText(message?.content)
        const eventStep = ev.data?.step
        const step = call?.step ?? (typeof eventStep === 'number' ? eventStep : undefined)

        if (call !== undefined && call.name === 'web_fetch') {
          const url = textOfStringOrEmpty(call.args.url)
          const elapsed = call.time !== null && typeof ev.time === 'number' ? ev.time - call.time : null
          if (/Error:\s*web fetch aborted/i.test(txt)) {
            const nearLocalTimeout = elapsed !== null && elapsed >= localTimeoutMs - 1000 && elapsed <= localTimeoutMs + 3000
            smells.push({
              code: 'fetch-anomaly',
              severity: nearLocalTimeout ? 'error' : 'warn',
              sessionId: s.sessionId,
              step,
              detail: nearLocalTimeout
                ? `web_fetch 约 ${elapsed}ms 报 web fetch aborted（疑似本地超时误判 WEB_ABORTED 跳过回退）：${url}`
                : `web_fetch 报 web fetch aborted（${elapsed ?? '?'}ms）：${url}`,
            })
          } else if (/WEB_REDIRECT_BLOCKED/.test(txt) && /^Error:/i.test(txt)) {
            smells.push({ code: 'fetch-anomaly', severity: 'warn', sessionId: s.sessionId, step, detail: `web_fetch 跨源重定向失败：${url}` })
          } else if (/WEB_UNSUPPORTED_CONTENT_TYPE/.test(txt) && /^Error:/i.test(txt)) {
            smells.push({ code: 'fetch-anomaly', severity: 'warn', sessionId: s.sessionId, step, detail: `web_fetch 不支持的内容类型（如 PDF）：${url}` })
          } else if (/HTTP 200\)/.test(txt)) {
            const badChars = txt.match(MOJIBAKE_RE)?.length ?? 0
            if (badChars >= 4) {
              smells.push({ code: 'fetch-anomaly', severity: 'warn', sessionId: s.sessionId, step, detail: `web_fetch HTTP 200 含 ${badChars} 处替换符 U+FFFD（疑似 GBK/非 UTF-8 乱码）：${url}` })
            }
          }
        } else if (call !== undefined && call.name === 'wait_agent' && /no-active-peer/i.test(txt)) {
          smells.push({ code: 'orchestration-drift', severity: 'warn', sessionId: s.sessionId, step, detail: 'wait_agent 返回 no-active-peer（无活跃 teammate，疑似对 one-shot subagent 误调）' })
        }

        if (/FS_STALE_VERSION|file changed since it was read|file has not been read/i.test(txt)) {
          const target = call === undefined ? '' : firstTextOf(call.args.file_path, call.args.path)
          smells.push({
            code: 'write-conflict',
            severity: 'warn',
            sessionId: s.sessionId,
            step,
            detail: `写盘前置冲突（${/not been read/i.test(txt) ? '未读先改' : '并发版本陈旧'}）：${target || '(unknown)'}`,
          })
        }
      } else if (isRoot && ev.type === 'assistant/message') {
        const txt = contentText(objectOf(ev.data?.message)?.content)
        if (txt.trim() !== '') rootFinalTexts.push(txt)
      }
    }

    // 1) Skill 漏载检查（写盘前必须已加载 skill 或 read 对应 SKILL.md）
    if (missingSkillKinds.has('synthesis')) smells.push({ code: 'missing-skill', severity: 'error', sessionId: s.sessionId, detail: 'Lead 写入 findings.md/final.md 前未加载 synthesis skill' })
    if (missingSkillKinds.has('evidence')) smells.push({ code: 'missing-skill', severity: 'warn', sessionId: s.sessionId, detail: '子会话写入 evidence/*.md 前未加载 evidence-extraction skill' })
    if (missingSkillKinds.has('review')) smells.push({ code: 'missing-skill', severity: 'warn', sessionId: s.sessionId, detail: '子会话写入 review.md 前未加载 adversarial-review skill' })
    if (missingSkillKinds.has('leads')) smells.push({ code: 'missing-skill', severity: 'warn', sessionId: s.sessionId, detail: '子会话写入 leads.md 前未加载 lead-mapping skill' })

    // 3a) claim 复核批次同 step 并发（违反 synthesis §5 串行逐批；BUG-499 实抓形态）——
    // Wave 并行的证据派发是设计（plan 的 Wave 分组），不在此判据（BUG-500 误报修正）。
    for (const { step, batchLikes } of subagentsPerStep.values()) {
      if (batchLikes >= 2) {
        smells.push({ code: 'orchestration-drift', severity: 'warn', sessionId: s.sessionId, step, detail: `同 step 并发派发 ${batchLikes} 个 claim 复核批次（违反串行逐批等待约定；Wave 并行取证不在此判）` })
      }
    }

    // 5) 交付叙述数字 vs 盘上实数对账
    if (isRoot && bundleFacts) {
      const joinedText = rootFinalTexts.join('\n')
      const evidenceCount = bundleFacts.evidenceCount
      if (typeof evidenceCount === 'number' && evidenceCount > 0) {
        const cardClaims = [...joinedText.matchAll(/(\d+)\s*张证据卡/g)].map(m => Number(m[1]))
        const mismatched = [...new Set(cardClaims.filter(n => n !== evidenceCount))]
        if (mismatched.length > 0) {
          smells.push({
            code: 'count-mismatch',
            severity: 'warn',
            sessionId: s.sessionId,
            detail: `Lead 叙述声称 ${mismatched.join('/')} 张证据卡，盘上 evidence/*.md 实际 ${evidenceCount} 张`,
          })
        }
      }
      const verdictCounts = bundleFacts.verdictCounts
      if (verdictCounts) {
        const vc = verdictCounts
        const pairs = [
          ...[...joinedText.matchAll(/(\d+)\s*supported[、,，/\s]+(\d+)\s*partially/gi)].map(m => [Number(m[1]), Number(m[2])]),
          ...[...joinedText.matchAll(/(\d+)\s*支持\s*[/、,，]\s*(\d+)\s*部分/g)].map(m => [Number(m[1]), Number(m[2])]),
        ]
        const badPairs = pairs.filter(([sup, part]) => sup !== vc.supported || part !== vc.partially_supported)
        if (badPairs.length > 0) {
          const sample = badPairs[0] ?? []
          smells.push({
            code: 'count-mismatch',
            severity: 'error',
            sessionId: s.sessionId,
            detail: `Lead 叙述声称 ${sample[0]} supported / ${sample[1]} partially，盘上 verdicts 实际 ${vc.supported} supported / ${vc.partially_supported} partially（共 ${vc.total} 条）`,
          })
        }
      }
    }
  }

  // 3b) goal 完成但仍有未闭合 team_task（优先认原生 team/task 事件权威终态）
  if (rootGoalCompleted) {
    const authoritativeTasks = nativeTasks.size > 0 ? nativeTasks : toolTasks
    const unclosed = [...authoritativeTasks.entries()].filter(([, t]) => !/^(?:completed|cancelled|canceled)$/.test(t.status))
    if (unclosed.length > 0) {
      smells.push({
        code: 'orchestration-drift',
        severity: 'warn',
        sessionId: rootSessionId,
        detail: `goal 已 complete 但仍有 ${unclosed.length} 条 team_task 未闭合：${unclosed.map(([id, t]) => `${id}(${t.status})`).join(', ')}`,
      })
    }
  }

  return smells
}

/**
 * 从宿主 web.log 摘出 `[deep-research:*]` 运行留痕（若带 ISO 时间戳则按会话时间窗过滤）。
 * @param text web.log 原文。
 * @param window 会话时间窗（epoch ms；缺省 = 不过滤）。
 * @returns 命中的原始行（trim 后）。
 */
export function sliceDeepResearchWebLog(text: string, window: { startMs?: number | null | undefined, endMs?: number | null | undefined } = {}): string[] {
  const startMs = typeof window.startMs === 'number' ? window.startMs - 5_000 : null
  const endMs = typeof window.endMs === 'number' ? window.endMs + 5_000 : null
  const out: string[] = []
  for (const rawLine of text.split('\n')) {
    if (!rawLine.includes('[deep-research:')) continue
    const iso = /\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/.exec(rawLine)?.[1]
    if (iso && startMs !== null && endMs !== null) {
      const ts = Date.parse(iso)
      if (Number.isFinite(ts) && (ts < startMs || ts > endMs)) continue
    }
    out.push(rawLine.trim())
  }
  return out
}

/** `analyzeTrajectory` 的入参。 */
export interface AnalyzeTrajectoryInput {
  rootSessionId: string
  sessions: readonly TrajectorySessionInput[]
  bundleFacts?: TrajectoryBundleFacts | null | undefined
  webLog?: { status: 'not-requested' | 'absent' | 'ok', text?: string | undefined } | undefined
  localTimeoutMs?: number | undefined
}

/**
 * 主分析入口（纯函数）：聚合整棵多角色树总账、Smells 与 web.log 留痕。
 */
export function analyzeTrajectory(input: AnalyzeTrajectoryInput) {
  const summaries = input.sessions.map(summarizeSession)
  const root = summaries.find(s => normalizeSessionId(s.sessionId) === normalizeSessionId(input.rootSessionId)) ?? summaries[0] ?? null
  const smells = detectTrajectorySmells({
    sessions: input.sessions,
    rootSessionId: input.rootSessionId,
    bundleFacts: input.bundleFacts ?? null,
    localTimeoutMs: input.localTimeoutMs,
  })
  const totals = summaries.reduce((acc, s) => {
    acc.sessions += 1
    acc.missing += s.missing ? 1 : 0
    acc.steps += s.steps
    acc.toolCalls += s.toolCalls
    acc.toolErrors += s.toolErrors
    acc.inTok += s.inTok
    acc.outTok += s.outTok
    acc.cacheReadTok += s.cacheReadTok
    acc.maxContext = Math.max(acc.maxContext, s.maxContext)
    return acc
  }, { sessions: 0, missing: 0, steps: 0, toolCalls: 0, toolErrors: 0, inTok: 0, outTok: 0, cacheReadTok: 0, maxContext: 0 })

  const totalInput = totals.inTok + totals.cacheReadTok
  const cacheHitRate = totalInput > 0 ? Number((totals.cacheReadTok / totalInput).toFixed(4)) : 0
  const webLogStatus = input.webLog?.status ?? 'not-requested'
  const webLogLines = webLogStatus === 'ok'
    ? sliceDeepResearchWebLog(input.webLog?.text ?? '', { startMs: root?.createdAt, endMs: root?.lastEventAt })
    : []
  const firstAttempt = summarizeFirstAttempt({ sessions: input.sessions, bundleFacts: input.bundleFacts ?? null })

  return {
    rootSessionId: input.rootSessionId,
    slug: input.bundleFacts?.slug ?? null,
    totals: { ...totals, cacheHitRate, wallClockMs: root?.wallClockMs ?? 0 },
    firstAttempt,
    sessions: summaries,
    smells,
    webLog: { status: webLogStatus, lines: webLogLines },
  }
}

/**
 * 格式化人类可读的轨迹体检报告。
 */
export function formatTrajectoryReport(report: ReturnType<typeof analyzeTrajectory>): string {
  const lines: string[] = []
  const title = report.slug ? `${report.slug} (${report.rootSessionId})` : report.rootSessionId
  lines.push(`run-trajectory: ${title}`)
  lines.push(
    `总账: 会话 ${report.totals.sessions}（缺 ${report.totals.missing}） · 步数 ${report.totals.steps} · 工具 ${report.totals.toolCalls}（错 ${report.totals.toolErrors}） · 墙钟 ${Math.round(report.totals.wallClockMs / 1000)}s · in=${report.totals.inTok} out=${report.totals.outTok} cacheHit=${(report.totals.cacheHitRate * 100).toFixed(1)}% maxCtx=${report.totals.maxContext}`,
  )
  const fa = report.firstAttempt
  const pct = (v: number | null): string => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`)
  lines.push(
    `First-Attempt: 产物一次成型 ${fa.artifacts.firstAttemptOk}/${fa.artifacts.total}(${pct(fa.artifacts.firstAttemptRate)}, guard纠偏=${fa.artifacts.guardRemediations}) · 抓取首访 ${fa.fetches.firstAttemptOk}/${fa.fetches.totalUrls}(${pct(fa.fetches.firstAttemptRate)} → 终态 ${pct(fa.fetches.finalRate)})${fa.criticVerdicts ? ` · Critic r1=${pct(fa.criticVerdicts.r1SupportedRate)} → 终态 ${pct(fa.criticVerdicts.finalSupportedRate)}` : ''}`,
  )
  lines.push('')
  lines.push('角色树:')
  for (const s of report.sessions) {
    const tag = s.missing ? 'MISSING' : `${s.role}${s.label ? `「${s.label.slice(0, 28)}」` : ''}`
    const skills = s.loadedSkills.length > 0 ? s.loadedSkills.join(',') : 'none'
    lines.push(`  [d=${s.delegationDepth}] ${s.sessionId.slice(0, 24)}  ${tag}  steps=${s.steps} tools=${s.toolCalls}(err=${s.toolErrors}) skills=[${skills}]`)
  }
  lines.push('')
  lines.push(`Smells (${report.smells.length}):`)
  if (report.smells.length === 0) {
    lines.push('  （无）')
  } else {
    for (const sm of report.smells) {
      const loc = sm.step !== undefined ? `${sm.sessionId.slice(0, 16)}#step${sm.step}` : sm.sessionId.slice(0, 16)
      lines.push(`  [${sm.severity.toUpperCase()}][${sm.code}] ${loc} — ${sm.detail}`)
    }
  }
  if (report.webLog.status === 'absent') {
    lines.push('')
    lines.push('web-log: absent（指定文件不存在）')
  } else if (report.webLog.status === 'ok') {
    lines.push('')
    lines.push(`web-log 留痕 (${report.webLog.lines.length}):`)
    for (const l of report.webLog.lines.slice(0, 30)) lines.push(`  ${l}`)
  }
  return lines.join('\n')
}
