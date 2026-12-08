// first-attempt.ts — 穿透 Retry-Masking 的首次尝试成功率与 DSH `session-stats` 口径对齐核（keyless 纯函数）。
//
// 为什么存在：只看终态产物（如 verdicts-r3 PASS 或重抓成功后的 evidence）会掩盖首次尝试时的
// 契约漂移、工具失败与多轮打回。本模块与 `run-trajectory-core.ts` 协同，拆报：
//   1. `artifacts`：每个研究工件首次 write/edit 是否一次性命中目标（无 tool error 且未紧跟同文件重写/修补）；
//   2. `fetches`：每条去重 URL 首次 `web_fetch` 是否一次成功（对照后续重试后终态）；
//   3. `verdicts`：Critic r1 首次复核支持率 vs 终态支持率（若 bundle 提供）；
//   4. `timing`：对齐 `@deepseek-ai/dsh-session-stats`（`step/start` → `assistant/message`、`tool/call` → `tool/result`）。

/** Critic 判定四态计数（bundle 侧事实；`total` = 四态之和）。 */
export interface VerdictCounts {
  supported: number
  partially_supported: number
  unsupported: number
  unverifiable: number
  total: number
}

/** 一场会话的事件流（`events` 按盘上顺序；`missing` = 日志缺席，跳过不计）。 */
export interface FirstAttemptSession {
  sessionId: string
  events: readonly Record<string, unknown>[]
  missing?: boolean
}

/** `summarizeFirstAttempt` 的输入（会话树 + 可选的 bundle 侧判定事实）。 */
export interface FirstAttemptInput {
  sessions: readonly FirstAttemptSession[]
  bundleFacts?: {
    r1VerdictCounts?: VerdictCounts | null
    verdictCounts?: VerdictCounts | null
  } | null
}

/** 值树 → 记录（非对象 = 空对象）：JSON 槽的逐层收口。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** 事件 `data` 槽（缺席/非对象 = 空记录，同 `ev.data?.x` 的读法）。 */
function dataOf(event: Record<string, unknown>): Record<string, unknown> {
  const data = event.data
  return isRecord(data) ? data : {}
}

/** 严格 true 判据（非 boolean 或 false 一律 false——JSON 里的 "true"/1 不算）。 */
function isTrue(value: unknown): boolean {
  return typeof value === 'boolean' && value
}

/** 参数表里首个字符串字段（全部缺席/非字符串 → ''，不猜语义）。 */
function firstStringField(record: Record<string, unknown>, ...keys: readonly string[]): string {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string') return value
  }
  return ''
}

function safeJson(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') return {}
  try {
    const val: unknown = JSON.parse(raw)
    return isRecord(val) ? val : {}
  } catch {
    return {}
  }
}

function normTarget(p: string): string {
  return p.trim().replaceAll('\\', '/').replace(/^(?:\.\/)+/, '')
}

function isTrackedResearchArtifact(p: string): boolean {
  return /(?:^|\/)(?:evidence\/[^/]+\.md|leads\.md|findings\.md|review\/claims\.json)$/.test(p)
}

/** 单个研究工件的首次尝试记账。 */
interface ArtifactAttemptRow {
  firstOk: boolean | null
  totalAttempts: number
  hadGuardContext: boolean
}

/** 单条 URL 的抓取尝试记账。 */
interface UrlFetchRow {
  firstOk: boolean | null
  finalOk: boolean
  totalAttempts: number
}

/** `tool/call` 的一次调用（按 callId 索引，用于配对 `tool/result`）。 */
interface CallRow {
  name: string
  target: string
  time: number | null
}

/**
 * 提取会话树的首次尝试（first-attempt）质量与 `dsh-session-stats` 耗时对齐指标。
 */
export function summarizeFirstAttempt(input: FirstAttemptInput) {
  const artifactTargets = new Map<string, ArtifactAttemptRow>()
  const urlFetches = new Map<string, UrlFetchRow>()

  let closedTurns = 0
  let closedSteps = 0
  let llmMs = 0
  let toolMs = 0

  for (const s of input.sessions) {
    if (s.missing) continue
    const callById = new Map<string, CallRow>()
    const sessionArtifactTargets = new Set<string>()
    let lastTurnCounted = -1
    let openStep: { step: number, startTime: number } | null = null

    for (const ev of s.events) {
      if (!isRecord(ev)) continue
      const data = dataOf(ev)
      const t = typeof ev.time === 'number' ? ev.time : null
      if (ev.type === 'step/start') {
        if (typeof data.step === 'number' && t !== null) openStep = { step: data.step, startTime: t }
      } else if (ev.type === 'assistant/message') {
        if (openStep !== null && t !== null && t >= openStep.startTime) {
          llmMs += t - openStep.startTime
          openStep = null
        }
      } else if (ev.type === 'step/end') {
        closedSteps += 1
        openStep = null
        const turn = typeof data.turn === 'number' ? data.turn : null
        if (turn !== null && turn !== lastTurnCounted) {
          closedTurns += 1
          lastTurnCounted = turn
        }
      } else if (ev.type === 'tool/call') {
        const callId = typeof data.callId === 'string' ? data.callId : ''
        const name = typeof data.name === 'string' ? data.name : ''
        const args = safeJson(data.arguments)
        let target = ''
        if (name === 'write' || name === 'edit') {
          target = normTarget(firstStringField(args, 'file_path', 'path'))
        } else if (name === 'web_fetch') {
          target = firstStringField(args, 'url').trim()
        }
        if (callId !== '') callById.set(callId, { name, target, time: t })
      } else if (ev.type === 'tool/result') {
        const message = isRecord(data.message) ? data.message : {}
        const source = isRecord(message.source) ? message.source : {}
        const callId = typeof message.toolCallId === 'string'
          ? message.toolCallId
          : typeof source.callId === 'string'
            ? source.callId
            : typeof data.callId === 'string'
              ? data.callId
              : ''
        const call = callById.get(callId)
        if (call === undefined) continue
        if (call.time !== null && t !== null && t >= call.time) toolMs += t - call.time
        const isErr = isTrue(message.isError) || isTrue(data.isError)
        const hasGuardNotice = Array.isArray(data.additionalContexts)
          && data.additionalContexts.some(c => JSON.stringify(c).includes('[guard:'))

        if ((call.name === 'write' || call.name === 'edit') && isTrackedResearchArtifact(call.target)) {
          sessionArtifactTargets.add(call.target)
          const prev = artifactTargets.get(call.target)
          if (prev === undefined) {
            artifactTargets.set(call.target, {
              firstOk: !isErr && !hasGuardNotice,
              totalAttempts: 1,
              hadGuardContext: hasGuardNotice,
            })
          } else {
            prev.totalAttempts += 1
            if (hasGuardNotice) prev.hadGuardContext = true
            // 首次写成功但紧跟着在同一文件补 edit/write（多半因格式/内容重修），不再算一次成型
            prev.firstOk = false
          }
        } else if (call.name === 'web_fetch' && call.target !== '') {
          const ok = !isErr
          const prev = urlFetches.get(call.target)
          if (prev === undefined) {
            urlFetches.set(call.target, { firstOk: ok, finalOk: ok, totalAttempts: 1 })
          } else {
            prev.totalAttempts += 1
            if (ok) prev.finalOk = true
          }
        }
      } else if (ev.type === 'user/message') {
        // DSH agent-loop（agent.ts）在工具执行后将 post-execute additionalContexts 以 user/message 落盘。
        const content = Array.isArray(data.content) ? data.content : []
        const text = content.map(b => (isRecord(b) && typeof b.text === 'string' ? b.text : '')).join('\n')
        if (!text.includes('[guard:')) continue
        const esc = (raw: string): string => raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        for (const target of sessionArtifactTargets) {
          const row = artifactTargets.get(target)
          if (row === undefined) continue
          const base = target.split('/').at(-1) ?? target
          const hitTarget = new RegExp(`(?:^|[^A-Za-z0-9_.-])${esc(target)}(?![A-Za-z0-9_.-])`).test(text)
          const hitBase = new RegExp(`(?:^|[^A-Za-z0-9_.-])${esc(base)}(?![A-Za-z0-9_.-])`).test(text)
          if (hitTarget || hitBase) {
            row.hadGuardContext = true
            row.firstOk = false
          }
        }
      }
    }
  }

  let artifactsFirstOk = 0
  let artifactsGuardCaught = 0
  for (const row of artifactTargets.values()) {
    if (row.firstOk) artifactsFirstOk += 1
    if (row.hadGuardContext) artifactsGuardCaught += 1
  }
  const artifactsTotal = artifactTargets.size

  let fetchFirstOk = 0
  let fetchFinalOk = 0
  for (const row of urlFetches.values()) {
    if (row.firstOk) fetchFirstOk += 1
    if (row.finalOk) fetchFinalOk += 1
  }
  const fetchTotal = urlFetches.size

  const r1 = input.bundleFacts?.r1VerdictCounts ?? null
  const fin = input.bundleFacts?.verdictCounts ?? null

  return {
    artifacts: {
      total: artifactsTotal,
      firstAttemptOk: artifactsFirstOk,
      firstAttemptRate: artifactsTotal > 0 ? Number((artifactsFirstOk / artifactsTotal).toFixed(4)) : null,
      guardRemediations: artifactsGuardCaught,
    },
    fetches: {
      totalUrls: fetchTotal,
      firstAttemptOk: fetchFirstOk,
      finalOk: fetchFinalOk,
      firstAttemptRate: fetchTotal > 0 ? Number((fetchFirstOk / fetchTotal).toFixed(4)) : null,
      finalRate: fetchTotal > 0 ? Number((fetchFinalOk / fetchTotal).toFixed(4)) : null,
    },
    criticVerdicts: r1 || fin
      ? {
        r1SupportedRate: r1 && r1.total > 0 ? Number((r1.supported / r1.total).toFixed(4)) : null,
        finalSupportedRate: fin && fin.total > 0 ? Number((fin.supported / fin.total).toFixed(4)) : null,
      }
      : null,
    sessionStatsAligned: { turns: closedTurns, steps: closedSteps, llmMs, toolMs },
  }
}
