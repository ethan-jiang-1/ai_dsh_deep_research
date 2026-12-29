/**
 * Host 冷会话对账与日志辅助：启动期补折缺失/滞后的 `researchRun` 缓存并补写无标题冷会话兜底标题。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-app-boot'
import type { SessionEvent, SessionHeader, SessionLogOffset, SessionSeq } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-projection-cache'
import type {} from '@deepseek-ai/dsh-session-query'
import {
  getOptionalHostService,
  toSessionEventLikes,
  toSessionEvents,
  toSessionSeq,
  toSessionSummary,
} from './dsh-seam.ts'
import { RESEARCH_RUN_PROJECTION_KEY } from '../lib/events/research-projection.ts'
import {
  buildColdSessionSummary,
  deriveFallbackSessionTitle,
  isNonTopLevelHeader,
  shouldRenameColdUntitled,
  type DeriveFallbackTitleOptions,
  type ProjectionSnapshotLike,
} from '../session-title-fallback.ts'
import { buildProjectionSafeEvents, readRawSessionFallback } from '../session-log-fallback.ts'
import { asRecord } from '../lib/shared/text-fold.ts'
import { isForeignPreset } from './research-presets.ts'
import { coldSnapshotFromEvents } from './projection-codec.ts'

interface HostLoggerLike {
  warn?(message: string, detail?: unknown): void
  info?(message: string, detail?: unknown): void
}

export interface LoggerCarrier {
  readonly logger?: HostLoggerLike | ((name: string) => HostLoggerLike | undefined)
}

function resolveLogger(host: LoggerCarrier): HostLoggerLike | undefined {
  const { logger } = host
  if (typeof logger === 'function') return logger('deep-research-pack')
  return logger
}

export function warnHost(host: LoggerCarrier, message: string, detail?: unknown): void {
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

/** 从 pack `presets/*.patch.yml` 读取展示标题映射（不可读回退 preset id）。 */
export function loadPresetDisplayLabels(packRoot: string): Readonly<Record<string, string>> {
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

const RECONCILE_CACHE_KEYS = [RESEARCH_RUN_PROJECTION_KEY, 'title', 'agentPreset', 'sessionListMetadata'] as const
const RECONCILE_WORK_SLICE_MS = 16

type ColdSessionData = Awaited<ReturnType<Context['sessionData']['open']>>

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

export function waitForAbortable(promise: Promise<void>, signal: AbortSignal): Promise<void> {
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

export function waitForAppReady(host: Context, signal: AbortSignal): Promise<void> {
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

async function readColdProjection(
  host: Context,
  header: SessionHeader,
  signal: AbortSignal,
): Promise<{ data: ColdSessionData; snapshot: ProjectionSnapshotLike; hasError: boolean }> {
  const data = await host.sessionData.open(header.id, { mode: 'read', signal })
  const snapshot = host.sessionProjections.getProjections(data, undefined)
  return { data, snapshot, hasError: hasSnapshotError(snapshot) }
}

interface ProjectionCacheSubject {
  readonly id: SessionHeader['id']
  readonly header: SessionHeader
  readonly inheritedEventCount: SessionLogOffset
  readonlyView(): ColdSessionData
}

interface ProjectionCacheLike {
  write(session: ProjectionCacheSubject): Promise<void>
}

function isProjectionCacheLike(value: unknown): value is ProjectionCacheLike {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'write') === 'function'
}

function projectionCacheOf(host: Context): ProjectionCacheLike | undefined {
  const candidate = getOptionalHostService(host, 'sessionProjectionCache')
  return isProjectionCacheLike(candidate) ? candidate : undefined
}

function projectionCacheSubject(data: ColdSessionData): ProjectionCacheSubject {
  return {
    id: data.header.id,
    header: data.header,
    inheritedEventCount: data.inheritedEventCount,
    readonlyView: () => data,
  }
}

function summarySnapshotOf(host: Context, snapshot: ProjectionSnapshotLike): ProjectionSnapshotLike {
  if (typeof host.sessionProjections.summaryKeys !== 'function') return snapshot
  const keys = new Set<string>(host.sessionProjections.summaryKeys())
  const values: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(snapshot.values)) {
    if (keys.has(key)) values[key] = value
  }
  return { asOfSeq: snapshot.asOfSeq, values }
}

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

/** 扫描并回填冷态深研会话的 `researchRun` 投影缓存与兜底标题。 */
export async function reconcileColdSessions(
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
    if (isNonTopLevelHeader(header)) continue
    if (liveSessions?.get(header.id) !== undefined) continue

    try {
      if (record.formatStatus === 'migration-required') {
        host.sessionProjections.getProjectionsFromCache(
          header,
          ['title'],
          { acceptLowerFormatVersion: true },
        )
        continue
      }

      let snapshot = host.sessionProjections.getProjectionsFromCache(
        header,
        RECONCILE_CACHE_KEYS,
        {},
      ) as ProjectionSnapshotLike | undefined
      const cachedPreset = snapshot?.values.agentPreset
      const effectivePreset = (typeof cachedPreset === 'string' && cachedPreset.trim() !== '')
        ? cachedPreset
        : header.agentPreset
      if (isForeignPreset(effectivePreset, managedPresets)) continue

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
          try {
            inspected = await observeCold()
          } catch (inspectError) {
            if (aborted()) return
            inspectFailed = true
            const fallback = readFallback(header.id)
            if (fallback === undefined) throw inspectError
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

      if (snapshot === undefined) continue
      if (isForeignPreset(snapshot.values.agentPreset, managedPresets)) continue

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
