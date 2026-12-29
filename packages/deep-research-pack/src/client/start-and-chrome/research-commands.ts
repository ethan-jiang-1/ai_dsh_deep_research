/**
 * research-commands.ts —— Composer 原生 `/` 研究指令流（`ctx.commandUi`）。
 *
 * - `decorate('research-defaults')`：将 Host `/research-defaults` 的空调用升级为分组交互选择弹窗；
 * - `register('lens')`：8 条内置研究透镜模糊速选，选中后在 token 消费完毕时追加结构化草稿；
 * - `register('method')`：工作区方法库 + 内置打法模糊速选，选中后追加方法采用指令草稿；
 * - `register('hub')`：一键打开全局「研究工作台」。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
import type { SelectOption } from '@deepseek-ai/dsh-client-ui-commands/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  IconBrowseOutlineRegular,
  IconInspectOutlineRegular,
  IconSkillOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { BUILTIN_PREFERENCES } from '../../lib/shared/config-tables.ts'
import { BUILT_IN_LENSES } from '../../lib/workspace/runs-catalog.ts'
import {
  buildLensDraftInstruction,
  buildMethodDraftInstruction,
  defaultsCommandLineForOption,
} from '../../lib/events/research-references.ts'
import { parseCommandOutcome } from '../../lib/workspace/research-defaults.ts'
import { displayNameOf, displaySummaryOf } from '../contract/builtin-display.ts'
import type { DefaultsSnapshot, DefaultsStore } from '../contract/defaults-contract.ts'
import type { HubTab } from '../contract/hub-types.ts'
import type { CockpitLocaleKey } from '../locales/zh-cockpit.ts'
import {
  RESEARCH_CMD_DEFAULTS,
  RESEARCH_CMD_HUB,
  RESEARCH_CMD_LENS,
  RESEARCH_CMD_METHOD,
} from '../contract/keys.ts'

export interface ResearchCommandsDeps {
  readonly t: TranslateNS<'deepResearchPack'>
  readonly defaultsStore: DefaultsStore
  readonly readLibrary: (sessionId: SessionId, signal: AbortSignal) => Promise<{
    readonly state: string
    readonly entries?: readonly { readonly name: string; readonly summary?: string }[]
  }>
  readonly executeDefaultsCommand: (sessionId: SessionId, line: string) => Promise<{ readonly ok: boolean; readonly error?: string }>
  readonly openHubTab: (tab: HubTab) => void
  readonly openDefaults?: (sessionId: SessionId) => void
}

function appendDraftAfterTokenConsume(
  ctx: ClientContext,
  sessionId: SessionId,
  prompt: string,
  pendingTimers: Set<ReturnType<typeof setTimeout>>,
): void {
  const timer = setTimeout(() => {
    pendingTimers.delete(timer)
    const sessions = ctx.get('sessions')
    const conversation = ctx.get('conversation')
    const binding = sessions?.binding(sessionId)
    if (binding === undefined || conversation === undefined) return
    try {
      conversation.input.requestDraftInitialization(binding, { prompt, whenDraftExists: 'append' })
    } catch {
      /* @silent-catch: composer session may have closed before deferred draft append */
    }
  }, 0)
  pendingTimers.add(timer)
}

/** 将 `/research-defaults` 命令底层回执串转译为用户可读的本地化错误提示（BUG-722）。 */
export function formatDefaultsCommandError(
  rawError: string | undefined,
  t: TranslateNS<'deepResearchPack'>,
): string {
  const raw = rawError?.trim() ?? ''
  if (raw === '') return t('defaultsIoError', { detail: t('unknownError') })
  const parsed = parseCommandOutcome(raw)
  if (parsed.code === 'unknown-keys') {
    const detail = raw.replace(/^error\s+unknown-keys\s*/i, '').trim() || raw
    return t('defaultsUnknownKeysReceipt', { detail })
  }
  if (parsed.code === 'stale') return t('defaultsStale')
  if (parsed.code === 'invalid') return t('defaultsInvalidField')
  if (parsed.code === 'io') return t('defaultsIoError', { detail: raw.replace(/^error\s+io\s*/i, '').trim() || raw })
  return t('defaultsIoError', { detail: raw })
}

type DefaultsOptionSnap = Pick<DefaultsSnapshot, 'phase' | 'value'> & {
  readonly warnings?: readonly { readonly code?: string }[]
}

function buildDefaultsOptions(
  t: TranslateNS<'deepResearchPack'>,
  snap: DefaultsOptionSnap | null,
): readonly SelectOption[] {
  const isUnreadable = snap?.phase === 'unreadable'
  const hasUnknownKeys = (snap?.warnings ?? []).some(w => w.code === 'unknown')
  if (isUnreadable || hasUnknownKeys) {
    const recoveryGroup = { name: 'recovery', label: t('cmdDefaultsGroupRecovery') }
    const resetGroup = { name: 'reset', label: t('cmdDefaultsGroupReset') }
    return [
      {
        id: 'action:open-config',
        label: t('cmdDefaultsOpenConfig'),
        detail: isUnreadable ? t('cmdDefaultsOpenConfigUnreadableDetail') : t('cmdDefaultsOpenConfigUnknownDetail'),
        group: recoveryGroup,
      },
      { id: 'reset:clear', label: t('defaultsClear'), detail: t('cmdDefaultsClearDetail'), group: resetGroup },
    ]
  }
  const depthGroup = { name: 'depth', label: t('defaultsDepth') }
  const outputGroup = { name: 'output', label: t('defaultsOutput') }
  const sourceGroup = { name: 'source', label: t('defaultsAuthority') }
  const resetGroup = { name: 'reset', label: t('cmdDefaultsGroupReset') }
  const current = snap?.phase === 'ready' ? snap.value : null
  const curEffort = current?.effort ?? null
  const curShape = current?.output?.shape ?? null
  const curAuth = current?.source?.authority ?? null
  return [
    { id: 'depth:quick', label: t('defaultsDepthQuick'), detail: t('cmdDefaultsDetailDepthQuick'), group: depthGroup, active: curEffort === 'quick' },
    { id: 'depth:standard', label: t('defaultsDepthStandard'), detail: t('cmdDefaultsDetailDepthStandard'), group: depthGroup, active: curEffort === 'standard' },
    { id: 'depth:deep', label: t('defaultsDepthDeep'), detail: t('cmdDefaultsDetailDepthDeep'), group: depthGroup, active: curEffort === 'deep' },
    { id: 'depth:auto', label: t('defaultsDepthAuto'), detail: t('cmdDefaultsDetailDepthAuto'), group: depthGroup, active: curEffort === null },
    { id: 'output:full_report', label: t('defaultsShapeFullReport'), detail: t('cmdDefaultsDetailOutputFullReport'), group: outputGroup, active: curShape === 'full_report' },
    { id: 'output:one_page_memo', label: t('defaultsShapeOnePageMemo'), detail: t('cmdDefaultsDetailOutputOnePageMemo'), group: outputGroup, active: curShape === 'one_page_memo' },
    { id: 'output:comparison_table', label: t('defaultsShapeComparisonTable'), detail: t('cmdDefaultsDetailOutputComparisonTable'), group: outputGroup, active: curShape === 'comparison_table' },
    { id: 'output:landscape_map', label: t('defaultsShapeLandscapeMap'), detail: t('cmdDefaultsDetailOutputLandscapeMap'), group: outputGroup, active: curShape === 'landscape_map' },
    { id: 'output:timeline', label: t('defaultsShapeTimeline'), detail: t('cmdDefaultsDetailOutputTimeline'), group: outputGroup, active: curShape === 'timeline' },
    { id: 'output:quick_answer', label: t('defaultsShapeQuickAnswer'), detail: t('cmdDefaultsDetailOutputQuickAnswer'), group: outputGroup, active: curShape === 'quick_answer' },
    { id: 'output:auto', label: t('defaultsShapeAuto'), detail: t('cmdDefaultsDetailOutputAuto'), group: outputGroup, active: curShape === null },
    { id: 'source:primary', label: t('defaultsAuthorityPrimary'), detail: t('cmdDefaultsDetailSourcePrimary'), group: sourceGroup, active: curAuth === 'primary' },
    { id: 'source:secondary', label: t('defaultsAuthoritySecondary'), detail: t('cmdDefaultsDetailSourceSecondary'), group: sourceGroup, active: curAuth === 'secondary' },
    { id: 'source:any', label: t('defaultsAuthorityAny'), detail: t('cmdDefaultsDetailSourceAny'), group: sourceGroup, active: curAuth === 'any' },
    { id: 'source:auto', label: t('defaultsAuthorityAuto'), detail: t('cmdDefaultsDetailSourceAuto'), group: sourceGroup, active: curAuth === null },
    { id: 'reset:clear', label: t('defaultsClear'), detail: t('cmdDefaultsClearDetail'), group: resetGroup },
  ]
}

interface CommandCandidateRow {
  readonly name: string
  readonly label?: string
  readonly description?: string
  readonly section?: string
}

type CommandCandidatesFn = (
  session: unknown,
  req: { readonly query?: string; readonly position?: string; readonly signal?: AbortSignal } | undefined,
) => Promise<readonly CommandCandidateRow[]>

/** 惰性注入 `commandUi` 并以 `scoped.effect` 注册全部 `/` 研究指令（无 `commandUi` 的环境静默跳过）。 */
export function registerResearchCommands(ctx: ClientContext, deps: ResearchCommandsDeps): void {
  const { t, defaultsStore, readLibrary, executeDefaultsCommand, openHubTab, openDefaults } = deps
  ctx.inject(['commandUi'], (scoped) => {
    const pendingDraftTimers = new Set<ReturnType<typeof setTimeout>>()
    scoped.effect(() => () => {
      for (const timer of pendingDraftTimers) clearTimeout(timer)
      pendingDraftTimers.clear()
    }, 'deep-research-pack: clear pending slash command draft timers')
    scoped.effect(() => {
      const ui: object = scoped.commandUi
      const hasOwn = Object.prototype.hasOwnProperty.call(ui, 'candidates')
      const origDesc = hasOwn ? Object.getOwnPropertyDescriptor(ui, 'candidates') : undefined
      const proto: unknown = Object.getPrototypeOf(ui)
      const rawBase: unknown = hasOwn
        ? Reflect.get(ui, 'candidates')
        : (typeof proto === 'object' && proto !== null ? Reflect.get(proto, 'candidates') : undefined)
      if (typeof rawBase !== 'function') return () => {}
      const baseFn = rawBase as CommandCandidatesFn
      // BUG-693：BUG-687 将 permission 收窄为唯一 workspace-write 且 V5.5 已禁用 ui-permission，
      // 过滤已无切换意义的宿主 /permission 工程命令（覆盖空查询与非空搜索）。
      const hiddenSlashCommands = new Set<string>(['permission'])
      const isVisibleRow = (row: { readonly name: string }): boolean => !hiddenSlashCommands.has(row.name)
      const localizeRow = <T extends { readonly name: string; readonly label?: string; readonly description?: string }>(row: T): T => (
        row.name === RESEARCH_CMD_DEFAULTS
          ? { ...row, label: t('cmdDefaultsLabel'), description: t('cmdDefaultsDesc') }
          : row
      )
      const stripSection = <T extends { readonly section?: unknown }>(row: T): Omit<T, 'section'> => {
        if (!('section' in row)) return row
        const { section: _section, ...rest } = row
        return rest
      }
      Object.defineProperty(ui, 'candidates', {
        configurable: true,
        writable: true,
        value: async function localizedDefaultsCandidate(
          this: unknown,
          session: unknown,
          req: { readonly query?: string; readonly position?: string; readonly signal?: AbortSignal } | undefined,
        ) {
          const query = typeof req?.query === 'string' ? req.query : ''
          if (query === '') {
            const rows = await baseFn.call(this, session, req)
            return rows.filter(isVisibleRow).map(localizeRow)
          }
          // BUG-679：CommandUiRuntime.candidates 会先用英文内部名过滤，因此非空查询先取全量可见项，
          // 剥除空查询 section 并在本地化后用共享 TextSearchIndex（0.3.0 取代已删 rankByName）排序筛选，
          // 确保 `/研究`、`/project` 等可命中。
          const allRows = await baseFn.call(this, session, { ...req, query: '' })
          const localized = allRows.filter(isVisibleRow).map(row => stripSection(localizeRow(row)))
          // 每查询重建索引：列表随命令/语言变化，值级开销仅在非空输入路径触发。
          return new TextSearchIndex(localized, item => ({ fuzzy: [item.name, item.label] })).search(query)
        },
      })
      return () => {
        if (origDesc !== undefined) Object.defineProperty(ui, 'candidates', origDesc)
        else Reflect.deleteProperty(ui, 'candidates')
      }
    }, 'deep-research-pack: /research-defaults slash menu locale overlay')

    scoped.effect(() => scoped.commandUi.decorate({
      name: RESEARCH_CMD_DEFAULTS,
      available: () => true,
      ui: {
        kind: 'popupSelect',
        searchLabels: () => ({
          placeholder: t('cmdDefaultsSearchPlaceholder'),
          empty: t('cmdDefaultsEmpty'),
          noResults: t('cmdNoResults'),
        }),
        options: async (session) => {
          await defaultsStore.refresh(session.sessionId)
          const snap = defaultsStore.getSnapshot(session.sessionId)
          return buildDefaultsOptions(t, snap)
        },
        onSelect: async (option, session) => {
          if (option.id === 'action:open-config') {
            if (openDefaults !== undefined) openDefaults(session.sessionId)
            else openHubTab('defaults')
            return
          }
          let snap = defaultsStore.getSnapshot(session.sessionId)
          if (snap.phase === 'loading') {
            await defaultsStore.refresh(session.sessionId)
            snap = defaultsStore.getSnapshot(session.sessionId)
          }
          const revision = snap.phase === 'ready' ? snap.revision : null
          const currentValue = snap.phase === 'ready' ? snap.value : null
          const line = defaultsCommandLineForOption(option.id, revision, currentValue)
          if (line === null) return
          const res = await executeDefaultsCommand(session.sessionId, line)
          if (!res.ok) {
            await defaultsStore.refresh(session.sessionId).catch(() => {
              /* @silent-catch: revision sync refresh is best-effort before surfacing command conflict */
            })
            throw new Error(formatDefaultsCommandError(res.error, t))
          }
          void defaultsStore.refresh(session.sessionId)
        },
      },
    }), 'deep-research-pack: /research-defaults popup decoration')

    scoped.effect(() => scoped.commandUi.register({
      name: RESEARCH_CMD_LENS,
      label: () => t('cmdLensLabel'),
      description: () => t('cmdLensDesc'),
      icon: IconInspectOutlineRegular,
      available: () => true,
      ui: {
        kind: 'popupSelect',
        searchLabels: () => ({
          placeholder: t('cmdLensSearchPlaceholder'),
          empty: t('hubLensesEmpty'),
          noResults: t('cmdNoResults'),
        }),
        options: () => Promise.resolve(BUILT_IN_LENSES.map((lens) => {
          const name = t(`lens_${lens.id}_name` as CockpitLocaleKey)
          const when = t(`lens_${lens.id}_when` as CockpitLocaleKey)
          const bias = t(`lens_${lens.id}_bias` as CockpitLocaleKey)
          return {
            id: lens.id,
            label: name,
            badge: lens.id,
            detail: `${when} · ${t('hubLensBias')}: ${bias}`,
          }
        })),
        onSelect: (option, session) => {
          const prompt = buildLensDraftInstruction(option.id, option.label, t)
          appendDraftAfterTokenConsume(ctx, session.sessionId, prompt, pendingDraftTimers)
        },
      },
    }), 'deep-research-pack: /lens command')

    scoped.effect(() => scoped.commandUi.register({
      name: RESEARCH_CMD_METHOD,
      label: () => t('cmdMethodLabel'),
      description: () => t('cmdMethodDesc'),
      icon: IconSkillOutlineRegular,
      available: () => true,
      ui: {
        kind: 'popupSelect',
        searchLabels: () => ({
          placeholder: t('cmdMethodSearchPlaceholder'),
          empty: t('noMatchingMethods'),
          noResults: t('cmdNoResults'),
        }),
        options: async (session, signal) => {
          const customGroup = { name: 'custom', label: t('cmdMethodGroupWorkspace') }
          const builtinGroup = { name: 'builtin', label: t('cmdMethodGroupBuiltin') }
          const rows: SelectOption[] = []
          try {
            const lib = await readLibrary(session.sessionId, signal)
            const rawEntries: unknown = lib.entries
            if (lib.state === 'ok' && Array.isArray(rawEntries) && lib.entries !== undefined) {
              for (const entry of lib.entries) {
                rows.push({
                  id: `custom:${entry.name}`,
                  label: entry.name,
                  ...(entry.summary !== undefined && entry.summary !== '' ? { detail: entry.summary } : {}),
                  group: customGroup,
                })
              }
            }
          } catch {
            /* @silent-catch: workspace method library lookup falls back to built-in catalog */
          }
          for (const pref of BUILTIN_PREFERENCES) {
            rows.push({
              id: `builtin:${pref.name}`,
              label: displayNameOf(pref.name, t),
              detail: displaySummaryOf(pref.name, t, pref.summary),
              group: builtinGroup,
            })
          }
          return rows
        },
        onSelect: (option, session) => {
          const methodName = option.id.startsWith('custom:')
            ? option.id.slice('custom:'.length)
            : option.id.startsWith('builtin:')
              ? option.id.slice('builtin:'.length)
              : option.label
          const prompt = buildMethodDraftInstruction(methodName, t)
          appendDraftAfterTokenConsume(ctx, session.sessionId, prompt, pendingDraftTimers)
        },
      },
    }), 'deep-research-pack: /method command')

    scoped.effect(() => scoped.commandUi.register({
      name: RESEARCH_CMD_HUB,
      label: () => t('cmdHubLabel'),
      description: () => t('cmdHubDesc'),
      icon: IconBrowseOutlineRegular,
      available: () => true,
      ui: {
        kind: 'action',
        run: () => { openHubTab('runs') },
      },
    }), 'deep-research-pack: /hub command')
  })
}
