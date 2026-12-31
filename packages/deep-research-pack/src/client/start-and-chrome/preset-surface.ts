/**
 * preset-surface.ts —— 单用户入口（Lead）零选择器架构的三处极小客户端收口：
 *   1. 为 `settings.agentPreset` 补齐 8 条 zh/en 兜底字典（0.3.0 起 settings 插件清单并入 Plugins 页）；
 *   2. 顶栏异常态只读提示 `NonLeadHeaderBadge`（仅非 `lead` 顶层会话渲染）；
 *   3. 历史脏 `selectedDefault` 幂等自愈（仅当明确写入了非 `'lead'` 值时写回 `'lead'`，全新用户零写入）。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type {
  RemoteResult,
  SettingsDescribeValue,
  SettingsNamespaceView,
} from '@deepseek-ai/dsh-api-remotes/client'
import { reportClientSoftError } from '../contract/dsh-seam.ts'
import {
  MODEL_OPTIONS_AGENT_TEAM_ID,
  MODEL_OPTIONS_SLOT,
  RESEARCH_HEADER_PILL_SLOT,
  RESEARCH_NON_LEAD_BADGE_ID,
  SETTINGS_ACTION_SLOT,
  SETTINGS_DEVELOPER_TOOLS_ID,
  SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT,
  SETTINGS_OPEN_DOCUMENT_ID,
} from '../contract/keys.ts'
import {
  AGENT_PRESET_LOCALE_NS,
  agentPresetFallbackEn,
  agentPresetFallbackZh,
} from '../locales/preset-fallback.ts'
export { AGENT_PRESET_LOCALE_NS, agentPresetFallbackEn, agentPresetFallbackZh } from '../locales/preset-fallback.ts'
import { NonLeadHeaderBadge } from './internal/NonLeadHeaderBadge.tsx'

export const AGENT_PRESET_SETTINGS_NS = 'agent-preset-registry'
export const LEAD_PRESET_ID = 'lead'

export interface DirtySelectedDefault {
  readonly current: string
  readonly revision: number
}

export interface PresetSettingsRemoteLike {
  describe(): Promise<RemoteResult<SettingsDescribeValue>>
  update(
    ns: string,
    patch: { selectedDefault: string },
    expectedRevision: number | undefined,
  ): Promise<RemoteResult<SettingsNamespaceView>>
}

function readSelectedDefault(raw: unknown): string | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const val: unknown = Reflect.get(raw, 'selectedDefault')
  if (typeof val !== 'string') return undefined
  const trimmed = val.trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * 仅当配置可写且 `agent-preset-registry` 的 `selectedDefault` 明确存在且不为 `'lead'` 时返回脏记录；
 * 全新安装（`selectedDefault` 缺席）或已为 `'lead'` 时返回 `null`（零写入）。
 */
export function findDirtySelectedDefault(describe: SettingsDescribeValue): DirtySelectedDefault | null {
  if (!describe.writable) return null
  const entry = describe.namespaces.find(ns => ns.ns === AGENT_PRESET_SETTINGS_NS)
  if (entry === undefined) return null
  const current = readSelectedDefault(entry.user) ?? readSelectedDefault(entry.value)
  if (current === undefined || current === LEAD_PRESET_ID) return null
  return { current, revision: entry.revision }
}

export type ReconcileDefaultOutcome = 'clean' | 'updated' | 'readonly' | 'failed'

/**
 * 幂等检查并自愈脏 `selectedDefault` 回 `'lead'`；遇 `settings/conflict` 最多重试一次。
 * 所有失败走 `reportClientSoftError` 降级，不阻断启动与会话使用。
 */
export async function reconcileSelectedDefault(
  remoteSettings: PresetSettingsRemoteLike,
  isCancelled: () => boolean = () => false,
): Promise<ReconcileDefaultOutcome> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (isCancelled()) return 'clean'
    let described: RemoteResult<SettingsDescribeValue>
    try {
      described = await remoteSettings.describe()
    } catch (error) {
      reportClientSoftError('preset-surface.describe', error)
      return 'failed'
    }
    if (isCancelled()) return 'clean'
    if (!described.ok) {
      reportClientSoftError('preset-surface.describe', described.error.message)
      return 'failed'
    }
    if (!described.value.writable) return 'readonly'
    const dirty = findDirtySelectedDefault(described.value)
    if (dirty === null) return 'clean'

    let updated: RemoteResult<SettingsNamespaceView>
    try {
      updated = await remoteSettings.update(
        AGENT_PRESET_SETTINGS_NS,
        { selectedDefault: LEAD_PRESET_ID },
        dirty.revision,
      )
    } catch (error) {
      reportClientSoftError('preset-surface.update', error)
      return 'failed'
    }
    if (updated.ok) return 'updated'
    if (updated.error.code === 'settings/conflict' && attempt === 0) continue
    reportClientSoftError('preset-surface.update', updated.error.message)
    return 'failed'
  }
  return 'failed'
}

function NullSlotOccupant(): null {
  return null
}

/** 在 `research-client` 的 `scoped` 内挂载单入口预设与消费级设置收口能力（全量受 `scoped.effect` 清理）。 */
export function registerPresetSurface(scoped: ClientContext): void {
  scoped.effect(() => {
    const offZh = scoped.locale.register(AGENT_PRESET_LOCALE_NS, 'zh', agentPresetFallbackZh)
    const offEn = scoped.locale.register(AGENT_PRESET_LOCALE_NS, 'en', agentPresetFallbackEn)
    return () => {
      offEn()
      offZh()
    }
  }, 'deep-research-pack: agentPreset fallback dictionaries')

  scoped.effect(() => scoped.slots.inject(RESEARCH_HEADER_PILL_SLOT, () => scoped.slots.register({
    name: RESEARCH_HEADER_PILL_SLOT,
    id: RESEARCH_NON_LEAD_BADGE_ID,
    order: -10,
    locale: 'deepResearchPack',
  }, NonLeadHeaderBadge)), 'deep-research-pack: non-lead header badge')

  // V5.5 消费级设置收口：经原生 SlotCore list 槽 priority: -1 遮蔽 ui-settings-general 的两项开发者条目
  // （「打开配置文件」与「显示代码工作视图」），不依赖 CSS :has 或本地化文本匹配，随 fiber dispose 自动还原。
  scoped.effect(() => scoped.slots.inject(SETTINGS_ACTION_SLOT, () => scoped.slots.register({
    name: SETTINGS_ACTION_SLOT,
    id: SETTINGS_OPEN_DOCUMENT_ID,
    priority: -1,
    order: 0,
  }, NullSlotOccupant)), 'deep-research-pack: shadow settings open-document action')
  scoped.effect(() => scoped.slots.inject(SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT, () => scoped.slots.register({
    name: SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT,
    id: SETTINGS_DEVELOPER_TOOLS_ID,
    priority: -1,
    order: 15,
  }, NullSlotOccupant)), 'deep-research-pack: shadow settings developer-tools toggle')

  // 0.2.2 Agent Teams 自动由 Host 仅对 Lead 开启；用 SlotCore priority: -1 精准隐藏模型菜单中的开关防误关，
  // 团队任务与队员状态由研究驾驶舱「研究状态 › 推理脉络 / 队员动态」原生承接（ui-session-panel 已禁用）。
  scoped.effect(() => scoped.slots.inject(MODEL_OPTIONS_SLOT, () => scoped.slots.register({
    name: MODEL_OPTIONS_SLOT,
    id: MODEL_OPTIONS_AGENT_TEAM_ID,
    priority: -1,
    order: 0,
  }, NullSlotOccupant)), 'deep-research-pack: shadow model-menu agent-team toggle')

  scoped.inject(['remote.settings'], (withSettings) => {
    withSettings.effect(() => {
      let cancelled = false
      const isCancelled = (): boolean => cancelled
      let requested = 0
      let pending: Promise<void> | undefined

      const schedule = (): void => {
        if (isCancelled()) return
        requested += 1
        if (pending !== undefined) return
        pending = (async () => {
          try {
            while (!isCancelled()) {
              const revision = requested
              await reconcileSelectedDefault(withSettings.remote.settings, isCancelled)
              if (isCancelled() || requested === revision) break
            }
          } finally {
            pending = undefined
          }
        })()
      }

      const disposers = [
        withSettings.on('connection/reset', schedule),
        withSettings.remote.$on('settings/document-updated', (ns) => {
          if (String(ns) === AGENT_PRESET_SETTINGS_NS) schedule()
        }),
      ]
      schedule()

      return async () => {
        cancelled = true
        for (const dispose of disposers) dispose()
        await pending
      }
    }, 'deep-research-pack: reconcile selectedDefault to lead')
  })
}
