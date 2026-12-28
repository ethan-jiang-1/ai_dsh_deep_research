/**
 * Host 半：研究驾驶舱的双半宿主入口（bundle 行 name = 本包名）。
 *
 * 惰性挂载 Host `sessionProjections` 单元 `researchRun`：从已提交会话日志确定性增量折算
 * 当前会话绑定 run slug、阶段、HITL 挂起态与终稿交付路径，零额外磁盘写入，浏览器侧经
 * `useSessions` 直接消费（零 N+1 follow 订阅）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-team'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-app-boot'
import type { SessionEvent, SessionHeader, SessionId, SessionLogOffset, SessionSeq } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition, ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-session-projection-cache'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-session-title'
import {
  appendFallbackSessionTitle,
  getOptionalHostService,
  isLiveHostSession,
  toSessionSeq,
  toResearchRunStateSchema,
  toResearchRunViewSchema,
  toSessionEventLikes,
  toSessionEvents,
  toSessionSummary,
} from './host/dsh-seam.ts'
import {
  RESEARCH_RUN_PROJECTION_KEY,
  applyResearchRunEvent,
  foldResearchRunEvents,
  initialResearchRunState,
  projectResearchRunView,
  type ResearchRunHitlKind,
  type ResearchRunPhase,
  type ResearchRunProjection,
  type ResearchRunProjectionState,
  type PendingWriteRollback,
} from './lib/events/research-projection.ts'
import {
  buildColdSessionSummary,
  deriveFallbackSessionTitle,
  isNonTopLevelHeader,
  isPlaceholderCoachTitle,
  isResearchRunActiveInEvents,
  shouldRenameColdUntitled,
  type DeriveFallbackTitleOptions,
  type ProjectionSnapshotLike,
} from './session-title-fallback.ts'
import {
  buildProjectionSafeEvents,
  readRawSessionFallback,
} from './session-log-fallback.ts'
import { runAnchorForCaller } from './lib/events/run-anchor.ts'
import { durableAgentPresetOf } from './lib/events/journal-wire.ts'
import { asRecord } from './lib/shared/text-fold.ts'
import { resolveAssemblyCaller } from './host/assembly-preset.ts'
import { isForeignPreset, loadPackPresetIds } from './host/research-presets.ts'

const PACK_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function loadPresetDisplayLabels(packRoot: string = PACK_ROOT): Readonly<Record<string, string>> {
  const candidates = [join(packRoot, 'presets'), join(packRoot, '..', 'presets')]
  const presetsDir = candidates.find(dir => existsSync(dir))
  if (presetsDir === undefined) return {}
  const labels: Record<string, string> = {}
  for (const file of readdirSync(presetsDir)) {
    if (!file.endsWith('.patch.yml')) continue
    const id = file.slice(0, -'.patch.yml'.length)
    try {
      const yml = readFileSync(join(presetsDir, file), 'utf8')
      const configBlock = yml.split(/\n\s+config:/)[1]?.split(/\n\s+plugins:/)[0] ?? ''
      const match = /^\s+name:\s*['"]?([^\r\n'"]+)['"]?\s*$/m.exec(configBlock)
      const label = match?.[1]?.trim()
      if (label !== undefined && label !== '') labels[id] = label
    } catch {
      /* @silent-catch: unreadable preset yaml falls back to preset id */
    }
  }
  return labels
}

interface HostLoggerLike {
  warn?(message: string, detail?: unknown): void
  info?(message: string, detail?: unknown): void
}

interface LoggerCarrier {
  readonly logger?: HostLoggerLike | ((name: string) => HostLoggerLike | undefined)
}

function resolveLogger(host: LoggerCarrier): HostLoggerLike | undefined {
  const { logger } = host
  if (typeof logger === 'function') {
    return logger('deep-research-pack')
  }
  return logger
}

function warnHost(host: LoggerCarrier, message: string, detail?: unknown): void {
  try {
    const target = resolveLogger(host)
    if (typeof target?.warn === 'function') {
      target.warn(detail === undefined ? message : `${message}: ${JSON.stringify(detail)}`)
      return
    }
  } catch {
    /* @silent-catch: 测试桩 logger 缺席或异常时退回 console.warn，不阻断宿主对账 */
  }
  console.warn(message, detail ?? '')
}

function infoHost(host: LoggerCarrier, message: string): void {
  try {
    resolveLogger(host)?.info?.(message)
  } catch {
    /* @silent-catch: 测试桩 logger 缺席或异常时忽略信息日志 */
  }
}

const RECONCILE_CACHE_KEYS = [RESEARCH_RUN_PROJECTION_KEY, 'title', 'agentPreset', 'sessionListMetadata'] as const
const RECONCILE_WORK_SLICE_MS = 16

function hasResearchRunLag(snapshot: ProjectionSnapshotLike): boolean {
  const meta = asRecord(Reflect.get(snapshot, 'meta'))
  if (meta === null) return false
  const rrSeq = asRecord(meta[RESEARCH_RUN_PROJECTION_KEY])?.seq
  if (typeof rrSeq !== 'number') return false
  for (const [key, entry] of Object.entries(meta)) {
    if (key === RESEARCH_RUN_PROJECTION_KEY) continue
    const seq = asRecord(entry)?.seq
    if (typeof seq === 'number' && seq > rrSeq) return true
  }
  return false
}

function needsResearchRunBackfill(snapshot: ProjectionSnapshotLike): boolean {
  if (snapshot.values.sessionListMetadata?.blank === true) return false
  const rr = snapshot.values[RESEARCH_RUN_PROJECTION_KEY]
  if (rr === undefined || rr === null) return true
  if (snapshot.values.sessionListMetadata === undefined) return true
  return hasResearchRunLag(snapshot)
}

function hasNonDurableClosers(data: ColdSessionData): boolean {
  const persisted: unknown = Reflect.get(data, 'persistedEventCount')
  const seq: unknown = Reflect.get(data, 'seq')
  return typeof persisted === 'number' && typeof seq === 'number' && seq > persisted
}

function hasSnapshotError(snapshot: unknown): boolean {
  if (typeof snapshot !== 'object' || snapshot === null) return false
  if ('error' in snapshot) return true
  const meta = asRecord(Reflect.get(snapshot, 'meta'))
  if (meta === null) return false
  return Object.values(meta).some(entry => asRecord(entry)?.error === true)
}

function waitForAbortable(promise: Promise<void>, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise<void>((resolve) => {
    const onAbort = (): void => { resolve() }
    signal.addEventListener('abort', onAbort, { once: true })
    void promise.finally(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    })
  })
}

function waitForAppReady(host: Context, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  const appReady = getOptionalHostService(host, 'appReady')
  const onReady: unknown = typeof appReady === 'object' && appReady !== null
    ? Reflect.get(appReady, 'onReady')
    : undefined
  if (typeof onReady !== 'function') return Promise.resolve()
  return new Promise<void>((resolve) => {
    const state = { done: false }
    let cancel: (() => void) | undefined
    const finish = (): void => {
      if (state.done) return
      state.done = true
      signal.removeEventListener('abort', onAbort)
      resolve()
    }
    const onAbort = (): void => {
      if (typeof cancel === 'function') cancel()
      finish()
    }
    signal.addEventListener('abort', onAbort, { once: true })
    const maybeCancel: unknown = Reflect.apply(onReady, appReady, [finish])
    if (typeof maybeCancel === 'function') {
      cancel = maybeCancel as () => void
      if (state.done) cancel()
    }
  })
}

/** 0.3.0 冷会话读面：读模式 open + getProjections（替代 0.2.2 cache.coldSnapshot 的官方等价面）。 */
/** 冷读 open 的只读数据面（由 Context['sessionData'].open 的真实签名推得，不另 import 未声明的包）。 */
type ColdSessionData = Awaited<ReturnType<Context['sessionData']['open']>>

async function readColdProjection(
  host: Context,
  header: SessionHeader,
  signal: AbortSignal,
): Promise<{ data: ColdSessionData; snapshot: ProjectionSnapshotLike; hasError: boolean }> {
  const data = await host.sessionData.open(header.id, { mode: 'read', signal })
  const snapshot = host.sessionProjections.getProjections(data, undefined)
  return { data, snapshot, hasError: hasSnapshotError(snapshot) }
}

/** BUG-881：`sessionProjectionCache.write` 内部只用 id/header/inherited cut/readonlyView——冷读数据
 * 是同一份 SessionData 的只读视图，包成最小结构面走官方缓存写路径（不 resume、不泄漏 Agent）。
 * `sessions.get(id) !== session` 会自动跳过 live flush，只落 detached checkpoint。 */
interface ProjectionCacheSubject {
  readonly id: SessionHeader['id']
  readonly header: SessionHeader
  readonly inheritedEventCount: SessionLogOffset
  readonlyView(): ColdSessionData
}
interface ProjectionCacheLike {
  write(session: ProjectionCacheSubject): Promise<void>
}
function projectionCacheOf(host: Context): ProjectionCacheLike | undefined {
  const candidate = getOptionalHostService(host, 'sessionProjectionCache') as Partial<ProjectionCacheLike> | undefined
  return candidate !== undefined && typeof candidate.write === 'function' ? candidate as ProjectionCacheLike : undefined
}
function projectionCacheSubject(data: ColdSessionData): ProjectionCacheSubject {
  return {
    id: data.header.id,
    header: data.header,
    inheritedEventCount: data.inheritedEventCount,
    readonlyView: () => data,
  }
}

/** BUG-881：summary 键闭集过滤——`getProjections(data, undefined)` 是全投影（含 summary:false 的
 * token/todo/timeline 等）；`api-session/added` 的 SessionSummary 只能带 summaryKeys()。 */
function summarySnapshotOf(host: Context, snapshot: ProjectionSnapshotLike): ProjectionSnapshotLike {
  if (typeof host.sessionProjections.summaryKeys !== 'function') return snapshot
  const keys = new Set<string>(host.sessionProjections.summaryKeys())
  const values: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(snapshot.values)) {
    if (keys.has(key)) values[key] = value
  }
  return { asOfSeq: snapshot.asOfSeq, values }
}

/** 最近的人类 `user/message` seq（V4 非 user 标题必须引用更早的真实 human 消息）。 */
function latestHumanUserSeq(events: readonly SessionEvent[]): SessionSeq | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i]
    if (event?.type !== 'user/message') continue
    const data: unknown = event.data
    if (typeof data !== 'object' || data === null || !('source' in data)) continue
    const source: unknown = data.source
    if (typeof source === 'object' && source !== null && 'kind' in source && source.kind === 'user' && typeof event.seq === 'number') {
      return event.seq
    }
  }
  return null
}

async function reconcileColdSessions(
  host: Context,
  signal: AbortSignal,
  titleOptions: DeriveFallbackTitleOptions,
  managedPresets: ReadonlySet<string>,
): Promise<void> {
  const records = await host.sessionQuery.listSessions(signal)
  const liveSessions = host.get('sessions')
  const dshHomePath = host.get('dshHomePath')
  const sessionsRoot = typeof dshHomePath === 'function' ? dshHomePath('sessions') : undefined
  const onFallbackWarn = (message: string, detail?: unknown): void => { warnHost(host, message, detail) }
  const readFallback = (sessionId: string) => readRawSessionFallback(sessionId, {
    ...(sessionsRoot === undefined ? {} : { sessionsRoot }),
    onWarn: onFallbackWarn,
  })
  let folded = 0
  let renamedCount = 0
  const aborted = (): boolean => signal.aborted
  let yieldDeadline = performance.now() + RECONCILE_WORK_SLICE_MS

  for (const record of records) {
    if (aborted()) return
    if (performance.now() >= yieldDeadline) {
      await new Promise<void>(resolve => setImmediate(resolve))
      if (aborted()) return
      yieldDeadline = performance.now() + RECONCILE_WORK_SLICE_MS
    }
    const { header } = record
    if (isNonTopLevelHeader(header)) {
      continue
    }
    if (liveSessions?.get(header.id) !== undefined) {
      continue
    }

    try {
      // BUG-1022 / DSH 0.3.0：migration-required 会话严禁 open('read'/'write')（JSONL 会投毒假 v4 缓存，
      // SQLite 会静默触发磁盘迁移）；只做零 I/O 低格式 ['title'] 读，对齐官方 session-controller/list.ts。
      if (record.formatStatus === 'migration-required') {
        host.sessionProjections.getProjectionsFromCache(
          header,
          ['title'],
          { acceptLowerFormatVersion: true },
        )
        continue
      }

      // 零 I/O 窄键读：仅解码所需 4 列避免启动期阻塞事件循环。
      let snapshot = host.sessionProjections.getProjectionsFromCache(
        header,
        RECONCILE_CACHE_KEYS,
        {},
      ) as ProjectionSnapshotLike | undefined
      // 先看投影中的 agentPreset 再判外部预设（冻结 header.agentPreset 可能已切到 lead）。
      const cachedPreset = snapshot?.values.agentPreset
      const effectivePreset = (typeof cachedPreset === 'string' && cachedPreset.trim() !== '')
        ? cachedPreset
        : header.agentPreset
      if (isForeignPreset(effectivePreset, managedPresets)) {
        continue
      }

      let inspected: {
        readonly meta: SessionHeader
        readonly inheritedEventCount: SessionLogOffset
        readonly events: readonly SessionEvent[]
      } | undefined
      let inspectFailed = false
      let touched = false
      let foldHasError = false
      let coldData: ColdSessionData | undefined

      const observeCold = async (): Promise<{
        readonly meta: SessionHeader
        readonly inheritedEventCount: SessionLogOffset
        readonly events: readonly SessionEvent[]
      }> => {
        const observation = await host.sessionQuery.observeSession(header.id, { signal, projectionMode: 'none' })
        try {
          return {
            meta: observation.header,
            inheritedEventCount: observation.inheritedEventCount,
            events: await observation.data.readEvents(),
          }
        } finally {
          observation[Symbol.dispose]()
        }
      }

      const needsFold = snapshot === undefined || needsResearchRunBackfill(snapshot)
      if (needsFold) {
        try {
          const cold = await readColdProjection(host, header, signal)
          if (aborted()) return
          snapshot = cold.snapshot
          coldData = cold.data
          foldHasError = cold.hasError
          folded += 1
          touched = true
        } catch {
          if (aborted()) return
          // 读打开失败（历史 v4 校验错/损坏日志/持久化缺席）：退回 observation / 原始日志安全前缀重建。
          try {
            inspected = await observeCold()
          } catch (inspectError) {
            if (aborted()) return
            inspectFailed = true
            const fallback = readFallback(header.id)
            if (fallback === undefined) {
              throw inspectError
            }
            inspected = {
              meta: header,
              inheritedEventCount: fallback.inheritedEventCount as SessionLogOffset,
              events: toSessionEvents(fallback.events),
            }
          }
          if (aborted()) return
          try {
            snapshot = coldSnapshotFromEvents(inspected.meta, toSessionEvents(inspected.events))
            folded += 1
            touched = true
          } catch (foldError) {
            inspectFailed = true
            warnHost(host, 'BUG-514 coldSnapshot fell back to safe event prefix', {
              sessionId: header.id,
              error: String(foldError),
            })
            const safeEvents = buildProjectionSafeEvents(
              header,
              toSessionEventLikes(inspected.events),
              false,
              titleOptions,
            )
            try {
              snapshot = coldSnapshotFromEvents(header, toSessionEvents(safeEvents))
              folded += 1
              touched = true
            } catch (fallbackColdError) {
              warnHost(host, 'BUG-514 coldSnapshot safe fallback failed', {
                sessionId: header.id,
                error: String(fallbackColdError),
              })
              continue
            }
          }
        }
      }

      if (snapshot === undefined) {
        continue
      }

      if (isForeignPreset(snapshot.values.agentPreset, managedPresets)) {
        continue
      }

      if (shouldRenameColdUntitled(header, snapshot)) {
        if (!inspectFailed) {
          try {
            if (inspected === undefined && coldData !== undefined) {
              const maybeReadEvents: unknown = Reflect.get(coldData, 'readEvents')
              if (typeof maybeReadEvents === 'function') {
                const evs = await (Reflect.apply(maybeReadEvents, coldData, []) as Promise<readonly SessionEvent[]>)
                inspected = {
                  meta: coldData.header,
                  inheritedEventCount: coldData.inheritedEventCount,
                  events: evs,
                }
              }
            }
            inspected ??= await observeCold()
          } catch (inspectError) {
            inspectFailed = true
            warnHost(host, 'BUG-514 cold session inspect before rename failed', {
              sessionId: header.id,
              error: String(inspectError),
            })
          }
        }
        if (aborted()) return

        if (inspectFailed) {
          const rawEvents = inspected !== undefined
            ? toSessionEventLikes(inspected.events)
            : (readFallback(header.id)?.events ?? [])
          const safeEvents = buildProjectionSafeEvents(header, rawEvents, true, titleOptions)
          try {
            snapshot = coldSnapshotFromEvents(header, toSessionEvents(safeEvents))
            renamedCount += 1
            touched = true
          } catch (fallbackColdError) {
            warnHost(host, 'BUG-514 cold rename safe fallback failed', {
              sessionId: header.id,
              error: String(fallbackColdError),
            })
            continue
          }
        } else if (inspected !== undefined) {
          const fallbackTitle = deriveFallbackSessionTitle(
            inspected.meta,
            toSessionEventLikes(inspected.events),
            titleOptions,
          )
          // BUG-881：不要 sessionController.rename——它对冷会话 agents.resume()，永久泄漏活 Agent 与写锁、
          // 强制迁移旧版，还把确定性兜底钉成 source:user（锁死后续 LLM 命名）。改走 sessionData 的
          // write open 直接追加合法 session/title（source:fallback，引用早前 human seq）并 flush/close。
          const events = toSessionEvents(inspected.events)
          const userSeq = latestHumanUserSeq(events)
          if (userSeq !== null && record.formatStatus === 'current' && !aborted() && liveSessions?.get(header.id) === undefined) {
            const writeData = await host.sessionData.open(header.id, { mode: 'write', signal })
            try {
              writeData.append([{
                type: 'session/title',
                seq: toSessionSeq(writeData.seq),
                time: Date.now(),
                data: { title: fallbackTitle, messageSeqs: [userSeq], source: { kind: 'fallback' } },
              }])
              await writeData.flush()
            } finally {
              await writeData.close()
            }
            if (aborted()) return
            const afterWrite = host.sessionProjections.getProjections(writeData, undefined) as ProjectionSnapshotLike
            foldHasError = hasSnapshotError(afterWrite)
            snapshot = {
              ...afterWrite,
              values: {
                ...snapshot.values,
                ...afterWrite.values,
                title: typeof afterWrite.values.title === 'string' && afterWrite.values.title.length > 0
                  ? afterWrite.values.title
                  : fallbackTitle,
              },
            }
            coldData = writeData
          } else {
            // V4 非 user 标题必须引用 human user/message；没有就不写日志（绝不把它钉成 user 标题）。
            // 只为本次冷列表摘要保留派生标题（下一次启动会重新派生，不制造假持久化）。
            snapshot = { ...snapshot, values: { ...snapshot.values, title: fallbackTitle } }
          }
          renamedCount += 1
          touched = true
        }
      }

      if (
        touched
        && coldData !== undefined
        && !foldHasError
        && !hasNonDurableClosers(coldData)
        && !aborted()
        && liveSessions?.get(header.id) === undefined
      ) {
        const cache = projectionCacheOf(host)
        if (cache !== undefined) {
          try {
            await cache.write(projectionCacheSubject(coldData))
          } catch (cacheError) {
            if (aborted()) return
            warnHost(host, 'BUG-881 cold projection cache write failed', {
              sessionId: header.id,
              error: String(cacheError),
            })
          }
        }
      }

      if (touched && snapshot.values.sessionListMetadata?.blank !== true && !aborted() && liveSessions?.get(header.id) === undefined) {
        host.emit('api-session/added', toSessionSummary(buildColdSessionSummary(
          header,
          record.formatStatus,
          summarySnapshotOf(host, snapshot),
        )))
      }
    } catch (error) {
      if (aborted()) return
      warnHost(host, 'BUG-514 cold session reconcile skipped failed record', {
        sessionId: header.id,
        error: String(error),
      })
    }
  }
  infoHost(host, `deep-research-pack: cold title reconcile checked=${records.length} folded=${folded} renamed=${renamedCount}`)
}

/** 0.3.0 下从一段事件重折最小投影快照（替代已删 coldSnapshot 的安全前缀重建面）：只给标题/blank 判定用。 */
function coldSnapshotFromEvents(
  header: SessionHeader,
  events: readonly SessionEvent[],
): ProjectionSnapshotLike {
  const folded = foldResearchRunEvents(events, header)
  let title: string | null = null
  // BUG-943：统一走 durableAgentPresetOf 唯一正本（header init + 最后一条 agent-preset/selected 覆盖）。
  const agentPreset = durableAgentPresetOf(events, header)
  let blank = true
  let lastPromptAt: number | null = null
  for (const event of events) {
    if (event.type === 'session/title' && typeof event.data.title === 'string' && event.data.title.trim().length > 0) {
      title = event.data.title
    }
    if (event.type === 'turn/start') blank = false
    // BUG-814：对齐官方 sessionListMetadataDefinition.apply（仅 source.kind === 'user' 推进 lastPromptAt）。
    if (event.type === 'user/message') {
      const msgSource: unknown = event.data.source
      if (typeof msgSource === 'object' && msgSource !== null && 'kind' in msgSource && msgSource.kind === 'user') {
        lastPromptAt = event.time
      }
    }
  }
  return {
    asOfSeq: events.length > 0 ? (events[events.length - 1]?.seq ?? -1) : -1,
    values: {
      [RESEARCH_RUN_PROJECTION_KEY]: folded,
      title,
      agentPreset,
      sessionListMetadata: { blank, lastPromptAt },
    },
  }
}

const VALID_PHASES: ReadonlySet<string> = new Set<ResearchRunPhase>(['idle', 'intake', 'running', 'hitl_pending', 'delivered'])
const VALID_HITL_KINDS: ReadonlySet<string> = new Set<ResearchRunHitlKind>(['hitl1', 'hitl2', 'other'])
const STATE_KEYS = new Set(['schemaVersion', 'writeSlug', 'readSlug', 'kickoffSeen', 'pendingAskCallId', 'hitlKind', 'deliveredPath', 'cwd', 'deliveredTurn', 'reopenedAt', 'isSeeded', 'inheritedEventCount', 'pendingWrite', 'pendingWrites', 'updatedAt'])
const PENDING_WRITE_KEYS = new Set(['callId', 'writeSlug', 'readSlug', 'kickoffSeen', 'deliveredPath', 'deliveredTurn', 'reopenedAt'])
const VIEW_KEYS = new Set(['schemaVersion', 'slug', 'phase', 'hitlKind', 'deliveredPath', 'reopenedAt', 'isSeeded', 'updatedAt'])

function expectRecord(raw: unknown, allowedKeys: ReadonlySet<string>, label: string): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${label}: expected plain object`)
  }
  const rec = raw as Record<string, unknown>
  for (const key of Object.keys(rec)) {
    if (!allowedKeys.has(key)) throw new Error(`${label}: unexpected key "${key}"`)
  }
  return rec
}

function expectNullableNonEmptyString(value: unknown, field: string): string | null {
  if (value === null) return null
  if (typeof value === 'string' && value.length > 0) return value
  throw new Error(`researchRun.${field}: expected non-empty string or null`)
}

function expectNullableString(value: unknown, field: string): string | null {
  if (value === null || typeof value === 'string') return value
  throw new Error(`researchRun.${field}: expected string or null`)
}

function expectNullableTurn(value: unknown, field: string): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value
  throw new Error(`researchRun.${field}: expected non-negative integer or null`)
}

function expectTimestamp(value: unknown, field: string): number {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value
  throw new Error(`researchRun.${field}: expected non-negative safe integer`)
}

function expectOptionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'boolean') return value
  throw new Error(`researchRun.${field}: expected boolean`)
}

function parsePendingWrite(raw: unknown): PendingWriteRollback | undefined {
  if (raw === undefined || raw === null) return undefined
  const rec = expectRecord(raw, PENDING_WRITE_KEYS, 'researchRunState.pendingWrite')
  if (typeof rec.callId !== 'string') throw new Error('researchRunState.pendingWrite.callId: expected string')
  if (typeof rec.kickoffSeen !== 'boolean') throw new Error('researchRunState.pendingWrite.kickoffSeen: expected boolean')
  return {
    callId: rec.callId,
    writeSlug: expectNullableNonEmptyString(rec.writeSlug, 'pendingWrite.writeSlug'),
    readSlug: expectNullableNonEmptyString(rec.readSlug, 'pendingWrite.readSlug'),
    kickoffSeen: rec.kickoffSeen,
    deliveredPath: expectNullableNonEmptyString(rec.deliveredPath, 'pendingWrite.deliveredPath'),
    deliveredTurn: expectNullableTurn(rec.deliveredTurn, 'pendingWrite.deliveredTurn'),
    reopenedAt: expectNullableTurn(rec.reopenedAt, 'pendingWrite.reopenedAt'),
  }
}

function parseResearchRunState(raw: unknown): ResearchRunProjectionState {
  const rec = expectRecord(raw, STATE_KEYS, 'researchRunState')
  if (rec.schemaVersion !== 1) throw new Error('researchRunState.schemaVersion: expected 1')
  if (typeof rec.kickoffSeen !== 'boolean') throw new Error('researchRunState.kickoffSeen: expected boolean')
  const hitlKind = rec.hitlKind === null
    ? null
    : (typeof rec.hitlKind === 'string' && VALID_HITL_KINDS.has(rec.hitlKind) ? (rec.hitlKind as ResearchRunHitlKind) : null)
  if (rec.hitlKind !== null && hitlKind === null) throw new Error('researchRunState.hitlKind: invalid enum')
  const isSeeded = expectOptionalBoolean(rec.isSeeded, 'isSeeded')
  const inheritedEventCount = rec.inheritedEventCount === undefined
    ? undefined
    : expectTimestamp(rec.inheritedEventCount, 'inheritedEventCount')
  const pendingWrite = parsePendingWrite(rec.pendingWrite)
  const pendingWrites = rec.pendingWrites === undefined
    ? undefined
    : (Array.isArray(rec.pendingWrites)
      ? rec.pendingWrites.map((item) => {
        const parsed = parsePendingWrite(item)
        if (parsed === undefined) throw new Error('researchRunState.pendingWrites: expected object entries')
        return parsed
      })
      : (() => { throw new Error('researchRunState.pendingWrites: expected array') })())
  return {
    schemaVersion: 1,
    writeSlug: expectNullableNonEmptyString(rec.writeSlug, 'writeSlug'),
    readSlug: expectNullableNonEmptyString(rec.readSlug, 'readSlug'),
    kickoffSeen: rec.kickoffSeen,
    pendingAskCallId: expectNullableString(rec.pendingAskCallId, 'pendingAskCallId'),
    hitlKind,
    deliveredPath: expectNullableNonEmptyString(rec.deliveredPath, 'deliveredPath'),
    cwd: rec.cwd === undefined ? null : expectNullableNonEmptyString(rec.cwd, 'cwd'),
    deliveredTurn: expectNullableTurn(rec.deliveredTurn, 'deliveredTurn'),
    reopenedAt: expectNullableTurn(rec.reopenedAt, 'reopenedAt'),
    ...(isSeeded === undefined ? {} : { isSeeded }),
    ...(inheritedEventCount === undefined ? {} : { inheritedEventCount }),
    ...(pendingWrite === undefined ? {} : { pendingWrite }),
    ...(pendingWrites === undefined ? {} : { pendingWrites }),
    updatedAt: expectTimestamp(rec.updatedAt, 'updatedAt'),
  }
}

function parseResearchRunView(raw: unknown): ResearchRunProjection {
  const rec = expectRecord(raw, VIEW_KEYS, 'researchRunView')
  if (rec.schemaVersion !== 1) throw new Error('researchRunView.schemaVersion: expected 1')
  if (typeof rec.phase !== 'string' || !VALID_PHASES.has(rec.phase)) {
    throw new Error('researchRunView.phase: invalid phase')
  }
  const hitlKind = rec.hitlKind === null
    ? null
    : (typeof rec.hitlKind === 'string' && VALID_HITL_KINDS.has(rec.hitlKind) ? (rec.hitlKind as ResearchRunHitlKind) : null)
  if (rec.hitlKind !== null && hitlKind === null) throw new Error('researchRunView.hitlKind: invalid enum')
  const isSeeded = expectOptionalBoolean(rec.isSeeded, 'isSeeded')
  return {
    schemaVersion: 1,
    slug: expectNullableNonEmptyString(rec.slug, 'slug'),
    phase: rec.phase as ResearchRunPhase,
    hitlKind,
    deliveredPath: expectNullableNonEmptyString(rec.deliveredPath, 'deliveredPath'),
    reopenedAt: expectNullableTurn(rec.reopenedAt, 'reopenedAt'),
    ...(isSeeded === undefined ? {} : { isSeeded }),
    updatedAt: expectTimestamp(rec.updatedAt, 'updatedAt'),
  }
}

const researchRunProjectionDefinition = {
  key: RESEARCH_RUN_PROJECTION_KEY,
  stateVersion: 2,
  stateSchema: toResearchRunStateSchema(parseResearchRunState),
  init: (header, inheritedEventCount) => initialResearchRunState(header, inheritedEventCount),
  apply: (state, event) => applyResearchRunEvent(state, event),
  wire: {
    viewSchema: toResearchRunViewSchema(parseResearchRunView),
    view: projectResearchRunView,
  },
} satisfies ProjectionDefinition<typeof RESEARCH_RUN_PROJECTION_KEY, ResearchRunProjectionState>

/** Host 半顶层无硬依赖（headless/无 sessionProjections 场景通过 ctx.inject 惰性降级）。 */
export const inject: readonly string[] = []

/** Host plugin body：惰性注册 `researchRun` 投影单元及 BUG-514 冷/热无「未命名」兜底。 */
interface SystemPromptContextService {
  context(input: {
    readonly name: string
    readonly order: number
    readonly interpolate?: boolean
    readonly required?: boolean
    readonly text: (context: unknown) => string
  }): (() => void) | undefined
}

function isSystemPromptContextService(value: unknown): value is SystemPromptContextService {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'context') === 'function'
}

interface AnchorSessionLike {
  readonly header?: { readonly createdAt?: unknown; readonly cwd?: unknown }
  readonly inheritedEventCount?: unknown
  snapshotEvents(): readonly unknown[]
}

function isAnchorSessionLike(value: unknown): value is AnchorSessionLike {
  if (typeof value !== 'object' || value === null) return false
  const header: unknown = Reflect.get(value, 'header')
  return typeof Reflect.get(value, 'snapshotEvents') === 'function'
    && (header === undefined || (typeof header === 'object' && header !== null))
}

function propOfUnknown(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined
  return Reflect.get(value, key)
}

function anchorSessionOf(context: unknown): AnchorSessionLike | null {
  const session = propOfUnknown(propOfUnknown(context, 'agent'), 'session')
  return isAnchorSessionLike(session) ? session : null
}

export function apply(ctx: Context): void {
  const titleOptions: DeriveFallbackTitleOptions = { presetLabels: loadPresetDisplayLabels() }
  const researchPresets = loadPackPresetIds(PACK_ROOT)
  let resolveProjectionReady: () => void = () => {}
  const projectionReady = new Promise<void>((resolve) => { resolveProjectionReady = resolve })

  ctx.inject(['sessionProjections'], (scoped) => {
    scoped.effect(() => {
      let disposed = false
      let handle: ProjectionHandle<ResearchRunProjectionState> | undefined
      void scoped.sessionProjections.register(researchRunProjectionDefinition).then(
        (registered) => {
          resolveProjectionReady()
          if (disposed) {
            void registered.dispose().catch((error: unknown) => {
              warnHost(scoped, 'researchRun late projection dispose failed', { error: String(error) })
            })
            return
          }
          handle = registered
        },
        (error: unknown) => {
          resolveProjectionReady()
          if (!disposed) warnHost(scoped, 'researchRun projection register failed', { error: String(error) })
        },
      )
      return () => {
        disposed = true
        resolveProjectionReady()
        const current = handle
        handle = undefined
        if (current !== undefined) {
          return current.dispose()
        }
        return undefined
      }
    }, 'deep-research-pack: researchRun session projection')
  })

  // 离散 run-anchor（Issue 4 / B2）：压缩后重发由 DSH RuntimeContextProjection 自动完成；
  // required:true 只保证 includeRuntimeContext:false 抑制时仍保留锚点；非深研 preset（含 method-editor）或未绑定 slug 返回空串。
  ctx.inject(['systemPrompt'], (scoped) => {
    const systemPromptService = getOptionalHostService(scoped, 'systemPrompt')
    if (!isSystemPromptContextService(systemPromptService)) return
    scoped.effect(() => {
      const dispose = systemPromptService.context({
        name: 'research:run-anchor',
        order: 207,
        interpolate: false,
        required: true,
        text: (context: unknown) => {
          const session = anchorSessionOf(context)
          if (session === null) return ''
          const inheritedEventCount = typeof session.inheritedEventCount === 'number' ? session.inheritedEventCount : 0
          const view = foldResearchRunEvents(session.snapshotEvents(), session.header, inheritedEventCount)
          const caller = resolveAssemblyCaller(scoped, context)
          return runAnchorForCaller({ preset: caller.preset, researchPresets, view })
        },
      })
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    }, 'deep-research-pack: research run anchor context')
  })

  // 仅对 Lead 根会话自动开启 Agent Teams（避免 defaultEnabled: true 污染 method-editor 等独立会话；
  // 历史 0.2.1 Lead 会话若无 team/mode 事件也无缝自动开启，已显式关过 team/mode: false 的会话则尊重用户选择）。
  type TeamAgent = Parameters<Context['agentTeams']['setEnabled']>[0]
  interface AgentRegistryLike { get?(id: unknown): TeamAgent | undefined }
  ctx.inject(['agentTeams'], (scoped) => {
    type PresetServiceLike = {
      composedPreset?(ctx: unknown): string | undefined
      presetForSession?(session: unknown): string | null
    }
    const presetService = (): PresetServiceLike | undefined => (
      getOptionalHostService(scoped, 'agentPresets') as PresetServiceLike | undefined
    )
    // BUG-881：agent/created 只覆盖创建瞬间；空白 Lead 之后被 select 成 method-editor 时，此前自动开启的
    // team/mode:true 仍留在会话上，造成 Team 权限污染。preset 以 composedPreset 为准（选择后 header 冻结）。
    const presetOf = (agent: TeamAgent, fallback?: string): string | null => {
      const presets = presetService()
      const composed = typeof presets?.composedPreset === 'function' ? presets.composedPreset(agent.ctx) : undefined
      const recorded = typeof presets?.presetForSession === 'function' ? presets.presetForSession(agent.session) : undefined
      if (typeof composed === 'string' && composed !== '') return composed
      if (typeof recorded === 'string' && recorded !== '') return recorded
      if (typeof fallback === 'string' && fallback !== '') return fallback
      const headerPreset: unknown = agent.session.header.agentPreset
      return typeof headerPreset === 'string' && headerPreset !== '' ? headerPreset : null
    }
    scoped.effect(
      () => scoped.on('agent/created', async ({ agent, source, signal }) => {
        if (agent.session.header.origin === 'subagent' || agent.session.header.isSeeded) return
        const preset = presetOf(agent)
        if (preset !== 'lead') return
        if (source !== 'startup') {
          if (source !== 'resume') return
          // oxlint-disable-next-line typescript/no-deprecated -- agentTeams lacks explicit-selection state on resume.
          const hasExplicitMode = agent.session.snapshotEvents().some(event => event.type === 'team/mode')
          if (hasExplicitMode) return
        }
        if (scoped.agentTeams.isEnabled(agent)) return
        await scoped.agentTeams.setEnabled(agent, true, signal)
      }),
      'deep-research-pack: auto-enable Agent Teams for Lead root sessions',
    )
    const onPresetSelected = async (sessionId: SessionId, selectedPreset: string): Promise<void> => {
      const agents = getOptionalHostService(scoped, 'agents') as AgentRegistryLike | undefined
      const agent = typeof agents?.get === 'function' ? agents.get(sessionId) : undefined
      if (agent === undefined) return
      if (agent.session.header.origin === 'subagent' || agent.session.header.isSeeded) return
      const preset = presetOf(agent, selectedPreset)
      if (preset === 'lead') {
        if (scoped.agentTeams.isEnabled(agent)) return
        // 切入 lead 时对称开启 agentTeams，除非用户曾显式关闭 team/mode: false（BUG-1024）
        // oxlint-disable-next-line typescript/no-deprecated -- selection must inspect existing team/mode history before toggling.
        const events = typeof agent.session.snapshotEvents === 'function' ? agent.session.snapshotEvents() : []
        const explicitDisabled = events.some((ev) => {
          if (ev.type !== 'team/mode') return false
          const data = asRecord(ev.data)
          return data?.enabled === false
        })
        if (explicitDisabled) return
        await scoped.agentTeams.setEnabled(agent, true)
        return
      }
      if (!scoped.agentTeams.isEnabled(agent)) return
      await scoped.agentTeams.setEnabled(agent, false)
    }
    scoped.effect(
      () => scoped.on('agent-preset/selected', (sessionId, selectedPreset) => {
        void onPresetSelected(sessionId, selectedPreset).catch((error: unknown) => {
          warnHost(scoped, 'deep-research-pack: preset selection handler failed', { error: String(error) })
        })
      }),
      'deep-research-pack: clear Agent Teams mode when a blank session leaves lead preset',
    )
  })

  // 启动冷态对账：等待 researchRun 注册与 appReady（存在时）就绪后再读窄键缓存；
  // 缺 researchRun / 过期 ver / seq 滞后（且非 blank、非 migration-required、非外部 preset）时只读冷折并回写 cache。
  ctx.inject(['sessionQuery', 'sessionProjections', 'sessionData', 'sessionController'], (scoped) => {
    scoped.effect(() => {
      const abort = new AbortController()
      const isAborted = (): boolean => abort.signal.aborted
      void (async () => {
        await waitForAbortable(projectionReady, abort.signal)
        if (isAborted()) return
        await waitForAppReady(scoped, abort.signal)
        if (isAborted()) return
        await reconcileColdSessions(scoped, abort.signal, titleOptions, researchPresets)
      })().catch((error: unknown) => {
        if (isAborted()) return
        warnHost(scoped, 'BUG-514 cold session reconciliation failed', { error: String(error) })
      })
      return () => { abort.abort() }
    }, 'deep-research-pack: cold session title reconciliation')
  })

  // 活会话尾保底：仅当 turn/end 仍未写入任何标题时，
  // 才以确定性文本/角色+工作区命名补写，绝不抢占 LLM 自动命名与 subagent。
  ctx.inject(['sessionTitle'], (scoped) => {
    scoped.effect(
      () => {
        let disposed = false
        const disposeListener = scoped.on('session/event', (session, sessionEvent) => {
          if (sessionEvent.type !== 'turn/end') {
            return
          }
          const { header } = session
          if (isNonTopLevelHeader(header)) {
            return
          }
          const presetsSvc = getOptionalHostService(scoped, 'agentPresets')
          const presetForSession: unknown = typeof presetsSvc === 'object' && presetsSvc !== null
            ? Reflect.get(presetsSvc, 'presetForSession')
            : undefined
          const rawActivePreset: unknown = typeof presetForSession === 'function'
            ? Reflect.apply(presetForSession, presetsSvc, [session])
            : undefined
          const activePreset = typeof rawActivePreset === 'string' && rawActivePreset !== ''
            ? rawActivePreset
            : header.agentPreset
          if (isForeignPreset(activePreset, researchPresets)) {
            return
          }
          // 必须离开 session/event 同步发布栈再写回同一 session，否则 DSH Session.publicationEntry() 抛重入错；
          // 真会话写 non-pinning `{ kind: 'fallback' }` 事件而非 sessionTitle.rename()，避免 supersede 中止在途 LLM 命名（BUG-631）。
          queueMicrotask(() => {
            if (disposed) return
            if (!isLiveHostSession(scoped, session)) {
              return
            }
            const existingTitle = scoped.sessionTitle.get(session)
            // oxlint-disable-next-line typescript/no-deprecated -- Sync fallback check awaits async event history API.
            const events = toSessionEventLikes(session.snapshotEvents())
            const existingText = existingTitle?.title
            const needsPlaceholderUpgrade = isPlaceholderCoachTitle(existingText)
              && isResearchRunActiveInEvents(header, events)
            if (existingTitle !== undefined && !needsPlaceholderUpgrade) {
              return
            }
            const fallbackTitle = deriveFallbackSessionTitle(header, events, titleOptions)
            if (existingText !== undefined && existingText.trim() === fallbackTitle) {
              return
            }
            try {
              if (!appendFallbackSessionTitle(session, fallbackTitle)) {
                scoped.sessionTitle.rename(session, fallbackTitle)
              }
            } catch (error) {
              warnHost(scoped, 'BUG-514 live session title fallback failed', {
                sessionId: session.id,
                eventType: sessionEvent.type,
                error: String(error),
              })
            }
          })
        })
        return () => {
          disposed = true
          disposeListener()
        }
      },
      'deep-research-pack: live session title fallback',
    )
  })
}
