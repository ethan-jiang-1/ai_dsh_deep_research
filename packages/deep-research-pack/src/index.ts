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
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import {
  RESEARCH_RUN_PROJECTION_KEY,
  applyResearchRunEvent,
  initialResearchRunState,
  projectResearchRunView,
  type ResearchRunHitlKind,
  type ResearchRunPhase,
  type ResearchRunProjection,
  type ResearchRunProjectionState,
} from './lib/events/research-projection.ts'
import {
  buildColdSessionSummary,
  deriveFallbackSessionTitle,
  shouldRenameColdUntitled,
  type ColdSessionSummary,
  type DeriveFallbackTitleOptions,
  type ProjectionSnapshotLike,
  type SessionEventLike,
  type SessionHeaderLike,
} from './session-title-fallback.ts'
import {
  buildProjectionSafeEvents,
  readRawSessionFallback,
} from './session-log-fallback.ts'

const PACK_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function loadPresetDisplayLabels(packRoot: string = PACK_ROOT): Readonly<Record<string, string>> {
  const candidates = [join(packRoot, 'presets'), join(packRoot, '..', 'presets')]
  const presetsDir = candidates.find((dir) => existsSync(dir))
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

interface SessionQueryRecordLike {
  readonly header: SessionHeaderLike
  readonly formatStatus?: string
}

interface SessionQueryLike {
  listSessions(signal?: AbortSignal): Promise<readonly SessionQueryRecordLike[]>
}

interface SessionProjectionCacheLike {
  cachedSnapshot(meta: SessionHeaderLike): ProjectionSnapshotLike | undefined
  coldSnapshot(
    meta: SessionHeaderLike,
    inheritedEventCount: number,
    events: readonly SessionEventLike[],
  ): ProjectionSnapshotLike
}

interface InspectedSessionLike {
  readonly meta: SessionHeaderLike
  readonly inheritedEventCount: number
  readonly events: readonly SessionEventLike[]
}

interface SessionControllerLike {
  inspect(sessionId: string, signal?: AbortSignal): Promise<InspectedSessionLike>
  rename(request: { readonly sessionId: string; readonly title: string }): Promise<{
    readonly title: string
    readonly seq?: number
  }>
}

interface LiveSessionLike {
  readonly id: string
  readonly header: SessionHeaderLike
  snapshotEvents(): readonly SessionEventLike[]
}

interface SessionTitleServiceLike {
  get(session: LiveSessionLike): { readonly title: string } | undefined
  rename(session: LiveSessionLike, title: string): { readonly title: string; readonly eventSeq?: number }
}

interface HostLoggerLike {
  warn?(message: string, detail?: unknown): void
  info?(message: string, detail?: unknown): void
}

interface HostReconcileContextLike {
  readonly sessionQuery: SessionQueryLike
  readonly sessionProjectionCache: SessionProjectionCacheLike
  readonly sessionController: SessionControllerLike
  get?(name: 'sessions'): { get?(id: string): unknown } | undefined
  get?(name: 'dshHomePath'): ((...segments: string[]) => string) | undefined
  emit(event: 'api-session/added', summary: ColdSessionSummary): void
  readonly logger?: HostLoggerLike | ((name: string) => HostLoggerLike | undefined)
}

interface HostLiveTitleContextLike {
  readonly sessionTitle: SessionTitleServiceLike
  on(
    event: 'session/event',
    listener: (session: LiveSessionLike, sessionEvent: SessionEventLike) => void,
  ): () => void
  readonly logger?: HostLoggerLike | ((name: string) => HostLoggerLike | undefined)
}

function resolveLogger(
  host: { readonly logger?: HostLoggerLike | ((name: string) => HostLoggerLike | undefined) },
): HostLoggerLike | undefined {
  const { logger } = host
  if (typeof logger === 'function') {
    return logger('deep-research-pack')
  }
  return logger
}

function warnHost(
  host: { readonly logger?: HostLoggerLike | ((name: string) => HostLoggerLike | undefined) },
  message: string,
  detail?: unknown,
): void {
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

function infoHost(
  host: { readonly logger?: HostLoggerLike | ((name: string) => HostLoggerLike | undefined) },
  message: string,
): void {
  try {
    resolveLogger(host)?.info?.(message)
  } catch {
    /* @silent-catch: 测试桩 logger 缺席或异常时忽略信息日志 */
  }
}

async function reconcileColdSessions(
  host: HostReconcileContextLike,
  signal: AbortSignal,
  titleOptions: DeriveFallbackTitleOptions,
): Promise<void> {
  const records = await host.sessionQuery.listSessions(signal)
  const liveSessions = host.get?.('sessions')
  const dshHomePath = host.get?.('dshHomePath')
  const sessionsRoot = typeof dshHomePath === 'function' ? dshHomePath('sessions') : undefined
  const onFallbackWarn = (message: string, detail?: unknown): void => { warnHost(host, message, detail) }
  const readFallback = (sessionId: string) => readRawSessionFallback(sessionId, {
    ...(sessionsRoot === undefined ? {} : { sessionsRoot }),
    onWarn: onFallbackWarn,
  })
  let warmed = 0
  let renamedCount = 0

  for (const record of records) {
    if (signal.aborted) return
    const { header } = record
    if (!header.cwd || header.parentSession !== undefined || header.origin === 'subagent') {
      continue
    }
    if (liveSessions?.get?.(header.id) !== undefined) {
      continue
    }

    try {
      let snapshot = host.sessionProjectionCache.cachedSnapshot(header)
      let inspected: InspectedSessionLike | undefined
      let inspectFailed = false
      let touched = false

      if (snapshot === undefined) {
        try {
          inspected = await host.sessionController.inspect(header.id, signal)
        } catch (inspectError) {
          if (signal.aborted) return
          inspectFailed = true
          const fallback = readFallback(header.id)
          if (fallback === undefined) {
            throw inspectError
          }
          inspected = {
            meta: header,
            inheritedEventCount: fallback.inheritedEventCount,
            events: fallback.events,
          }
        }
        if (signal.aborted) return
        try {
          snapshot = host.sessionProjectionCache.coldSnapshot(
            inspected.meta,
            inspected.inheritedEventCount,
            inspected.events,
          )
        } catch (coldError) {
          inspectFailed = true
          warnHost(host, 'BUG-514 coldSnapshot fell back to safe event prefix', {
            sessionId: header.id,
            error: String(coldError),
          })
          const safeEvents = buildProjectionSafeEvents(header, inspected.events, false, titleOptions)
          snapshot = host.sessionProjectionCache.coldSnapshot(header, 0, safeEvents)
        }
        warmed += 1
        touched = true
      }

      if (shouldRenameColdUntitled(header, snapshot)) {
        if (!inspectFailed) {
          try {
            inspected ??= await host.sessionController.inspect(header.id, signal)
          } catch (inspectError) {
            inspectFailed = true
            warnHost(host, 'BUG-514 cold session inspect before rename failed', {
              sessionId: header.id,
              error: String(inspectError),
            })
          }
        }
        if (signal.aborted) return

        if (inspectFailed) {
          const rawEvents = inspected?.events ?? readFallback(header.id)?.events ?? []
          const safeEvents = buildProjectionSafeEvents(header, rawEvents, true, titleOptions)
          snapshot = host.sessionProjectionCache.coldSnapshot(header, 0, safeEvents)
          renamedCount += 1
          touched = true
        } else if (inspected !== undefined) {
          const fallbackTitle = deriveFallbackSessionTitle(inspected.meta, inspected.events, titleOptions)
          const renamed = await host.sessionController.rename({
            sessionId: header.id,
            title: fallbackTitle,
          })
          if (signal.aborted) return
          const cachedAfterRename = host.sessionProjectionCache.cachedSnapshot(header)
          snapshot = {
            asOfSeq: cachedAfterRename?.asOfSeq ?? renamed.seq ?? snapshot.asOfSeq,
            values: {
              ...snapshot.values,
              ...cachedAfterRename?.values,
              title: typeof cachedAfterRename?.values.title === 'string' && cachedAfterRename.values.title.length > 0
                ? cachedAfterRename.values.title
                : (renamed.title || fallbackTitle),
            },
          }
          renamedCount += 1
          touched = true
        }
      }

      if (touched && snapshot.values.sessionListMetadata?.blank !== true) {
        host.emit('api-session/added', buildColdSessionSummary(header, record.formatStatus, snapshot))
      }
    } catch (error) {
      if (signal.aborted) return
      warnHost(host, 'BUG-514 cold session reconcile skipped failed record', {
        sessionId: header.id,
        error: String(error),
      })
    }
  }
  infoHost(host, `deep-research-pack: cold title reconcile checked=${records.length} warmed=${warmed} renamed=${renamedCount}`)
}

const VALID_PHASES: ReadonlySet<string> = new Set<ResearchRunPhase>(['idle', 'intake', 'running', 'hitl_pending', 'delivered'])
const VALID_HITL_KINDS: ReadonlySet<string> = new Set<ResearchRunHitlKind>(['hitl1', 'hitl2', 'other'])
const STATE_KEYS = new Set(['schemaVersion', 'writeSlug', 'readSlug', 'kickoffSeen', 'pendingAskCallId', 'hitlKind', 'deliveredPath', 'updatedAt'])
const VIEW_KEYS = new Set(['schemaVersion', 'slug', 'phase', 'hitlKind', 'deliveredPath', 'updatedAt'])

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

function expectTimestamp(value: unknown, field: string): number {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value
  throw new Error(`researchRun.${field}: expected non-negative safe integer`)
}

function parseResearchRunState(raw: unknown): ResearchRunProjectionState {
  const rec = expectRecord(raw, STATE_KEYS, 'researchRunState')
  if (rec.schemaVersion !== 1) throw new Error('researchRunState.schemaVersion: expected 1')
  if (typeof rec.kickoffSeen !== 'boolean') throw new Error('researchRunState.kickoffSeen: expected boolean')
  const hitlKind = rec.hitlKind === null
    ? null
    : (typeof rec.hitlKind === 'string' && VALID_HITL_KINDS.has(rec.hitlKind) ? (rec.hitlKind as ResearchRunHitlKind) : null)
  if (rec.hitlKind !== null && hitlKind === null) throw new Error('researchRunState.hitlKind: invalid enum')
  return {
    schemaVersion: 1,
    writeSlug: expectNullableNonEmptyString(rec.writeSlug, 'writeSlug'),
    readSlug: expectNullableNonEmptyString(rec.readSlug, 'readSlug'),
    kickoffSeen: rec.kickoffSeen,
    pendingAskCallId: expectNullableString(rec.pendingAskCallId, 'pendingAskCallId'),
    hitlKind,
    deliveredPath: expectNullableNonEmptyString(rec.deliveredPath, 'deliveredPath'),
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
  return {
    schemaVersion: 1,
    slug: expectNullableNonEmptyString(rec.slug, 'slug'),
    phase: rec.phase as ResearchRunPhase,
    hitlKind,
    deliveredPath: expectNullableNonEmptyString(rec.deliveredPath, 'deliveredPath'),
    updatedAt: expectTimestamp(rec.updatedAt, 'updatedAt'),
  }
}

const researchRunProjectionDefinition = {
  key: RESEARCH_RUN_PROJECTION_KEY,
  stateVersion: 1,
  stateSchema: { parse: parseResearchRunState } as unknown as ProjectionDefinition<typeof RESEARCH_RUN_PROJECTION_KEY, ResearchRunProjectionState>['stateSchema'],
  init: (header) => initialResearchRunState(header),
  apply: (state, event) => applyResearchRunEvent(state, event),
  wire: {
    viewSchema: { parse: parseResearchRunView } as unknown as NonNullable<ProjectionDefinition<typeof RESEARCH_RUN_PROJECTION_KEY, ResearchRunProjectionState>['wire']>['viewSchema'],
    view: projectResearchRunView,
  },
} satisfies ProjectionDefinition<typeof RESEARCH_RUN_PROJECTION_KEY, ResearchRunProjectionState>

/** Host 半顶层无硬依赖（headless/无 sessionProjections 场景通过 ctx.inject 惰性降级）。 */
export const inject: readonly string[] = []

/** Host plugin body：惰性注册 `researchRun` 投影单元及 BUG-514 冷/热无「未命名」兜底。 */
export function apply(ctx: Context): void {
  const titleOptions: DeriveFallbackTitleOptions = { presetLabels: loadPresetDisplayLabels() }

  ctx.inject(['sessionProjections'], (scoped) => {
    scoped.effect(
      () => scoped.sessionProjections.register(researchRunProjectionDefinition),
      'deep-research-pack: researchRun session projection',
    )
  })

  // 启动冷态对账：恢复缺失 session_projcache（保留 blank 空壳判定与日志标题），
  // 并为仍缺标题的非空顶层会话持久化补写可读标题并推送 `api-session/added`。
  ctx.inject(['sessionQuery', 'sessionProjectionCache', 'sessionController'] as never, (scoped) => {
    const host = scoped as unknown as HostReconcileContextLike
    scoped.effect(() => {
      const abort = new AbortController()
      void reconcileColdSessions(host, abort.signal, titleOptions).catch((error) => {
        if (abort.signal.aborted) return
        warnHost(host, 'BUG-514 cold session reconciliation failed', { error: String(error) })
      })
      return () => abort.abort()
    }, 'deep-research-pack: cold session title reconciliation')
  })

  // 活会话尾保底：仅当 turn/end（或已开启回合的 session/disposed）仍未写入任何标题时，
  // 才以确定性文本/角色+工作区命名补写，绝不抢占 LLM 自动命名与 subagent。
  ctx.inject(['sessionTitle'] as never, (scoped) => {
    const host = scoped as unknown as HostLiveTitleContextLike
    scoped.effect(
      () =>
        host.on('session/event', (session, sessionEvent) => {
          if (sessionEvent.type !== 'turn/end' && sessionEvent.type !== 'session/disposed') {
            return
          }
          const { header } = session
          if (!header.cwd || header.parentSession !== undefined || header.origin === 'subagent') {
            return
          }
          if (host.sessionTitle.get(session) !== undefined) {
            return
          }
          const events = session.snapshotEvents()
          if (
            sessionEvent.type === 'session/disposed'
            && !events.some((entry) => entry.type === 'turn/start')
          ) {
            return
          }
          const fallbackTitle = deriveFallbackSessionTitle(header, events, titleOptions)
          try {
            host.sessionTitle.rename(session, fallbackTitle)
          } catch (error) {
            warnHost(host, 'BUG-514 live session title fallback failed', {
              sessionId: session.id,
              eventType: sessionEvent.type,
              error: String(error),
            })
          }
        }),
      'deep-research-pack: live session title fallback',
    )
  })
}
