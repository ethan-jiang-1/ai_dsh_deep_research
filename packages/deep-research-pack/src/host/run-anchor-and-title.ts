/**
 * Host 装配子系统：离散 run-anchor 上下文注入、Lead 专属 Agent Teams 自动开关与活会话兜底标题。
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-team'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-title'
import { appendFallbackSessionTitle, getOptionalHostService, isLiveHostSession, toSessionEventLikes } from './dsh-seam.ts'
import { foldResearchRunEvents } from '../lib/events/research-projection.ts'
import { runAnchorForCaller } from '../lib/events/run-anchor.ts'
import { asRecord } from '../lib/shared/text-fold.ts'
import {
  deriveFallbackSessionTitle,
  isNonTopLevelHeader,
  isPlaceholderCoachTitle,
  isResearchRunActiveInEvents,
  type DeriveFallbackTitleOptions,
} from '../session-title-fallback.ts'
import { resolveAssemblyCaller } from './assembly-preset.ts'
import { isForeignPreset } from './research-presets.ts'
import { warnHost } from './cold-reconcile.ts'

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

/** 注入离散 `research:run-anchor` 上下文。 */
export function registerRunAnchorContext(ctx: Context, researchPresets: ReadonlySet<string>): void {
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
}

/** 仅对 Lead 根会话自动开启 Agent Teams；切换离开 Lead 时对称关闭（由入口 `index.ts` 注册 `agent-preset/selected` 监听）。 */
export function registerLeadAgentTeams(
  ctx: Context,
  onAttachPresetSelection: (scoped: Context, handler: (sessionId: SessionId, selectedPreset: string) => Promise<void>) => void,
): void {
  type TeamAgent = Parameters<Context['agentTeams']['setEnabled']>[0]
  interface AgentRegistryLike { get?(id: unknown): TeamAgent | undefined }
  ctx.inject(['agentTeams'], (scoped) => {
    type PresetServiceLike = {
      composedPreset?(ctx: unknown): string | undefined
      presetForSession?(session: unknown): string | null
    }
    const isPresetServiceLike = (value: unknown): value is PresetServiceLike => {
      if (typeof value !== 'object' || value === null) return false
      const composed: unknown = Reflect.get(value, 'composedPreset')
      const forSession: unknown = Reflect.get(value, 'presetForSession')
      return (composed === undefined || typeof composed === 'function')
        && (forSession === undefined || typeof forSession === 'function')
    }
    const isAgentRegistryLike = (value: unknown): value is AgentRegistryLike => {
      if (typeof value !== 'object' || value === null) return false
      const getFn: unknown = Reflect.get(value, 'get')
      return getFn === undefined || typeof getFn === 'function'
    }
    const presetService = (): PresetServiceLike | undefined => {
      const svc = getOptionalHostService(scoped, 'agentPresets')
      return isPresetServiceLike(svc) ? svc : undefined
    }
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
      const rawAgents = getOptionalHostService(scoped, 'agents')
      const agents = isAgentRegistryLike(rawAgents) ? rawAgents : undefined
      const agent = typeof agents?.get === 'function' ? agents.get(sessionId) : undefined
      if (agent === undefined) return
      if (agent.session.header.origin === 'subagent' || agent.session.header.isSeeded) return
      const preset = presetOf(agent, selectedPreset)
      if (preset === 'lead') {
        if (scoped.agentTeams.isEnabled(agent)) return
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
    onAttachPresetSelection(scoped, onPresetSelected)
  })
}

/** 活会话 `turn/end` 尾保底标题（非 pinning `fallback` 事件，不抢占 LLM 自动命名）。 */
export function registerLiveTitleFallback(
  ctx: Context,
  researchPresets: ReadonlySet<string>,
  titleOptions: DeriveFallbackTitleOptions,
): void {
  ctx.inject(['sessionTitle'], (scoped) => {
    scoped.effect(
      () => {
        let disposed = false
        const disposeListener = scoped.on('session/event', (session, sessionEvent) => {
          if (sessionEvent.type !== 'turn/end') return
          const { header } = session
          if (isNonTopLevelHeader(header)) return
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
          if (isForeignPreset(activePreset, researchPresets)) return
          queueMicrotask(() => {
            if (disposed) return
            if (!isLiveHostSession(scoped, session)) return
            const existingTitle = scoped.sessionTitle.get(session)
            // oxlint-disable-next-line typescript/no-deprecated -- Sync fallback check awaits async event history API.
            const events = toSessionEventLikes(session.snapshotEvents())
            const existingText = existingTitle?.title
            const needsPlaceholderUpgrade = isPlaceholderCoachTitle(existingText)
              && isResearchRunActiveInEvents(header, events)
            if (existingTitle !== undefined && !needsPlaceholderUpgrade) return
            const fallbackTitle = deriveFallbackSessionTitle(header, events, titleOptions)
            if (existingText !== undefined && existingText.trim() === fallbackTitle) return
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
