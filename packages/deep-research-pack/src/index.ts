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
import type {} from '@deepseek-ai/dsh-app-boot'
import type { SessionEvent, SessionHeader, SessionLogOffset } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition, ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-session-projection-cache'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-session-title'
import {
  appendFallbackSessionTitle,
  getOptionalHostService,
  isLiveHostSession,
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
} from './lib/events/research-projection.ts'
import {
  buildColdSessionSummary,
  deriveFallbackSessionTitle,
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
import { resolveAssemblyCaller } from './host/assembly-preset.ts'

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

/** 0.3.0 冷会话读面：读模式 open + getProjections（替代 0.2.2 cache.coldSnapshot 的官方等价面）。 */
async function readColdProjection(
  host: Context,
  header: SessionHeader,
): Promise<ProjectionSnapshotLike> {
  const data = await host.sessionData.open(header.id, { mode: 'read' })
  return host.sessionProjections.getProjections(data, undefined)
}

async function reconcileColdSessions(
  host: Context,
  signal: AbortSignal,
  titleOptions: DeriveFallbackTitleOptions,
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

  for (const record of records) {
    if (aborted()) return
    const { header } = record
    if (!header.cwd || header.parentSession !== undefined || header.origin === 'subagent') {
      continue
    }
    if (liveSessions?.get(header.id) !== undefined) {
      continue
    }

    try {
      // 零 I/O 读：先读当前格式缓存；miss 时按官方 session-controller 语义回落 acceptLowerFormatVersion（BUG-813）。
      let snapshot = host.sessionProjections.getProjectionsFromCache(header, undefined, {}) as ProjectionSnapshotLike | undefined
      if (snapshot === undefined) {
        snapshot = host.sessionProjections.getProjectionsFromCache(
          header,
          undefined,
          { acceptLowerFormatVersion: true },
        )
      }
      let inspected: {
        readonly meta: SessionHeader
        readonly inheritedEventCount: SessionLogOffset
        readonly events: readonly SessionEvent[]
      } | undefined
      let inspectFailed = false
      let touched = false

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

      if (snapshot === undefined) {
        try {
          snapshot = await readColdProjection(host, header)
          folded += 1
          touched = true
        } catch {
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

      let renamedLive = false
      if (shouldRenameColdUntitled(header, snapshot)) {
        if (!inspectFailed) {
          try {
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
          const renamed = (await host.sessionController.rename({
            sessionId: header.id,
            title: fallbackTitle,
          })) as { readonly seq?: number; readonly title?: string } | undefined
          if (aborted()) return
          renamedLive = true
          const cachedAfterRename = host.sessionProjections.getProjectionsFromCache(
            header,
            undefined,
            {},
          ) as ProjectionSnapshotLike | undefined
          snapshot = {
            asOfSeq: cachedAfterRename?.asOfSeq ?? renamed?.seq ?? snapshot.asOfSeq,
            values: {
              ...snapshot.values,
              ...cachedAfterRename?.values,
              title: typeof cachedAfterRename?.values.title === 'string' && cachedAfterRename.values.title.length > 0
                ? cachedAfterRename.values.title
                : (renamed?.title || fallbackTitle),
            },
          }
          renamedCount += 1
          touched = true
        }
      }

      if (touched && !renamedLive && snapshot.values.sessionListMetadata?.blank !== true) {
        host.emit('api-session/added', toSessionSummary(buildColdSessionSummary(header, record.formatStatus, snapshot)))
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
      agentPreset: header.agentPreset ?? null,
      sessionListMetadata: { blank, lastPromptAt },
    },
  }
}

const VALID_PHASES: ReadonlySet<string> = new Set<ResearchRunPhase>(['idle', 'intake', 'running', 'hitl_pending', 'delivered'])
const VALID_HITL_KINDS: ReadonlySet<string> = new Set<ResearchRunHitlKind>(['hitl1', 'hitl2', 'other'])
const STATE_KEYS = new Set(['schemaVersion', 'writeSlug', 'readSlug', 'kickoffSeen', 'pendingAskCallId', 'hitlKind', 'deliveredPath', 'cwd', 'deliveredTurn', 'reopenedAt', 'isSeeded', 'updatedAt'])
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

function parseResearchRunState(raw: unknown): ResearchRunProjectionState {
  const rec = expectRecord(raw, STATE_KEYS, 'researchRunState')
  if (rec.schemaVersion !== 1) throw new Error('researchRunState.schemaVersion: expected 1')
  if (typeof rec.kickoffSeen !== 'boolean') throw new Error('researchRunState.kickoffSeen: expected boolean')
  const hitlKind = rec.hitlKind === null
    ? null
    : (typeof rec.hitlKind === 'string' && VALID_HITL_KINDS.has(rec.hitlKind) ? (rec.hitlKind as ResearchRunHitlKind) : null)
  if (rec.hitlKind !== null && hitlKind === null) throw new Error('researchRunState.hitlKind: invalid enum')
  const isSeeded = expectOptionalBoolean(rec.isSeeded, 'isSeeded')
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
  stateVersion: 1,
  stateSchema: toResearchRunStateSchema(parseResearchRunState),
  init: header => initialResearchRunState(header),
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

/** 盘上全部研究 preset/worker 的 id（用于锚点的非深研哨兵；不硬编码角色清单）。 */
function loadResearchPresetIds(packRoot: string = PACK_ROOT): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const root of [packRoot, join(packRoot, '..')]) {
    for (const sub of ['presets', 'workers']) {
      const dir = join(root, sub)
      if (!existsSync(dir)) continue
      for (const file of readdirSync(dir)) {
        if (file.endsWith('.patch.yml')) ids.add(file.slice(0, -'.patch.yml'.length))
      }
    }
  }
  return ids
}

export function apply(ctx: Context): void {
  const titleOptions: DeriveFallbackTitleOptions = { presetLabels: loadPresetDisplayLabels() }

  ctx.inject(['sessionProjections'], (scoped) => {
    scoped.effect(() => {
      let disposed = false
      let handle: ProjectionHandle<ResearchRunProjectionState> | undefined
      void scoped.sessionProjections.register(researchRunProjectionDefinition).then(
        (registered) => {
          if (disposed) {
            void registered.dispose().catch((error: unknown) => {
              warnHost(scoped, 'researchRun late projection dispose failed', { error: String(error) })
            })
            return
          }
          handle = registered
        },
        (error: unknown) => {
          if (!disposed) warnHost(scoped, 'researchRun projection register failed', { error: String(error) })
        },
      )
      return () => {
        disposed = true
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
  const systemPromptService = getOptionalHostService(ctx, 'systemPrompt')
  if (isSystemPromptContextService(systemPromptService)) {
    const researchPresets = loadResearchPresetIds()
    ctx.effect(() => {
      const dispose = systemPromptService.context({
        name: 'research:run-anchor',
        order: 207,
        interpolate: false,
        required: true,
        text: (context: unknown) => {
          const session = anchorSessionOf(context)
          if (session === null) return ''
          const view = foldResearchRunEvents(session.snapshotEvents(), session.header)
          const caller = resolveAssemblyCaller(ctx, context)
          return runAnchorForCaller({ preset: caller.preset, researchPresets, view })
        },
      })
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    }, 'deep-research-pack: research run anchor context')
  }

  // 仅对 Lead 根会话自动开启 Agent Teams（避免 defaultEnabled: true 污染 method-editor 等独立会话；
  // 历史 0.2.1 Lead 会话若无 team/mode 事件也无缝自动开启，已显式关过 team/mode: false 的会话则尊重用户选择）。
  ctx.inject(['agentTeams'], (scoped) => {
    scoped.effect(
      () => scoped.on('agent/created', async ({ agent, source, signal }) => {
        if (agent.session.header.origin === 'subagent' || agent.session.header.isSeeded) return
        const presets = getOptionalHostService(scoped, 'agentPresets') as { presetForSession?(session: unknown): string | null } | undefined
        const preset = presets?.presetForSession?.(agent.session) ?? agent.session.header.agentPreset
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
  })

  // 启动冷态对账：优先经 acceptLowerFormatVersion 回落读取兼容缓存行（不强写缓存），
  // 仅真正缺缓存或损坏日志时折算折叠（folded）并按需补写无标题会话。
  ctx.inject(['sessionQuery', 'sessionProjections', 'sessionData', 'sessionController'], (scoped) => {
    scoped.effect(() => {
      const abort = new AbortController()
      void reconcileColdSessions(scoped, abort.signal, titleOptions).catch((error: unknown) => {
        if (abort.signal.aborted) return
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
          if (!header.cwd || header.parentSession !== undefined || header.origin === 'subagent') {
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
