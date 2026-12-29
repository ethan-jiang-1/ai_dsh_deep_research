// preset-surface — 单入口（Lead）零选择器三处边界收口（兜底字典 / 脏默认自愈 / 异常态顶栏标）回归。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { installClientDom } from '../client-dom-helpers.ts'
import { renderToStaticMarkup } from 'react-dom/server'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { SlotRegistry } from '../../../vendor/dsh/packages/client/ui-renderer/src/client/index.ts'
import { presetDisplayText } from '../../../vendor/dsh/packages/preset/agent-preset-registry/src/display.ts'
import type {} from '@deepseek-ai/dsh-api-settings-controller/types'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type {
  RemoteResult,
  SettingsDescribeValue,
  SettingsNamespaceView,
} from '@deepseek-ai/dsh-api-remotes/client'
import type { SlotMap } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  makeGlobalStandardProps,
  makeSelectorHook,
  makeSessionListState,
  makeSessionProjectionSnapshot,
  makeSessionStandardProps,
  makeSessionSummary,
} from '../client-fixture-helpers.ts'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '../../../packages/deep-research-pack/src/client/index.ts'
import type {} from '../../../vendor/dsh/packages/client/ui-model-selection/src/client/slots.ts'
import {
  AGENT_PRESET_LOCALE_NS,
  AGENT_PRESET_SETTINGS_NS,
  LEAD_PRESET_ID,
  agentPresetFallbackEn,
  agentPresetFallbackZh,
  findDirtySelectedDefault,
  reconcileSelectedDefault,
  registerPresetSurface,
  type PresetSettingsRemoteLike,
} from '../../../packages/deep-research-pack/src/client/start-and-chrome/preset-surface.ts'
import {
  NonLeadHeaderBadge,
  readSessionAgentPreset,
  resolveNonLeadPreset,
  type NonLeadHeaderBadgeProps,
} from '../../../packages/deep-research-pack/src/client/start-and-chrome/NonLeadHeaderBadge.tsx'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import {
  RESEARCH_HEADER_PILL_SLOT,
  RESEARCH_NON_LEAD_BADGE_ID,
  SETTINGS_ACTION_SLOT,
  SETTINGS_DEVELOPER_TOOLS_ID,
  SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT,
  SETTINGS_OPEN_DOCUMENT_ID,
} from '../../../packages/deep-research-pack/src/client/contract/keys.ts'

type SettingsUpdateResult = RemoteResult<SettingsNamespaceView>
type SessionsSnapshot = Parameters<Parameters<NonLeadHeaderBadgeProps['useSessions']>[0]>[0]
type SessionRowSummary = SessionsSnapshot['byId'][SessionId]
type ProjectionEntry = NonNullable<SessionsSnapshot['projectionsBySession'][SessionId]>

function isZeroArgSlotComponent(value: unknown): value is () => unknown {
  return typeof value === 'function'
}

function invokeSlotComponent(component: unknown): unknown {
  if (!isZeroArgSlotComponent(component)) throw new Error('expected slot component function')
  return component()
}

const NullRootOccupant = ({ renderSlot: _renderSlot }: { renderSlot: unknown }): null => null

installClientDom()

const activeContexts: Context[] = []
afterEach(async () => {
  while (activeContexts.length > 0) {
    const ctx = activeContexts.pop()
    if (ctx !== undefined) await ctx.fiber.dispose().catch(() => {})
  }
})

function makeNsView(ns: string, selectedDefault: string | undefined, revision: number): SettingsNamespaceView {
  return {
    ns,
    autoGenerate: false,
    schema: {},
    value: selectedDefault === undefined ? {} : { selectedDefault },
    ...(selectedDefault === undefined ? {} : { user: { selectedDefault } }),
    applies: 'live',
    secrets: [],
    revision,
  }
}

function makeConflictFailure(): SettingsUpdateResult {
  return {
    ok: false,
    error: new RemoteError('settings/conflict', 'stale', {
      ns: AGENT_PRESET_SETTINGS_NS,
      expected: 10,
      actual: 11,
    }),
  }
}

function makeTranslator(dict: Record<string, string>): NonLeadHeaderBadgeProps['t'] {
  return (key, params) => {
    const tpl = dict[key] ?? key
    if (!params) return tpl
    return tpl.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m))
  }
}

interface MakeBadgePropsOptions {
  readonly sessionId?: string
  readonly byId?: Record<string, { readonly id?: string; readonly origin?: 'subagent'; readonly projectionValues?: Record<string, unknown> }>
  readonly projectionsBySession?: Record<string, { readonly values?: Record<string, unknown> }>
  readonly dict?: Record<string, string>
}

function makeBadgeProps({ sessionId = 's1', byId = {}, projectionsBySession = {}, dict = zh }: MakeBadgePropsOptions): NonLeadHeaderBadgeProps {
  const sid = SessionId(sessionId)
  const typedById: Record<string, SessionRowSummary> = {}
  for (const [k, row] of Object.entries(byId)) {
    typedById[k] = makeSessionSummary({
      id: SessionId(row.id ?? k),
      ...(row.origin !== undefined ? { origin: row.origin } : {}),
      ...(row.projectionValues !== undefined ? { projectionValues: row.projectionValues } : {}),
    })
  }
  const typedProjections: Record<string, ProjectionEntry> = {}
  for (const [k, proj] of Object.entries(projectionsBySession)) {
    typedProjections[k] = makeSessionProjectionSnapshot(proj)
  }
  const snapshot: SessionsSnapshot = makeSessionListState({
    phase: 'ready',
    ids: Object.keys(byId).map(SessionId),
    byId: typedById,
    projectionsBySession: typedProjections,
  })
  return {
    ...makeGlobalStandardProps({ useSessions: makeSelectorHook(snapshot) }),
    ...makeSessionStandardProps(sid),
    t: makeTranslator(dict),
  }
}

test('preset-fallback：settings.agentPreset 8 键 zh/en 完整且 presetDisplayText 不回退裸 key', async () => {
  assert.deepEqual(Object.keys(agentPresetFallbackZh).sort(), Object.keys(agentPresetFallbackEn).sort())
  assert.equal(Object.keys(agentPresetFallbackZh).length, 8)
  for (const [k, v] of [...Object.entries(agentPresetFallbackZh), ...Object.entries(agentPresetFallbackEn)]) {
    assert.ok(v.trim().length > 0, `${k} 不可为空`)
  }
  const ctx = new Context()
  activeContexts.push(ctx)
  const locale = new LocaleRuntime(ctx)
  locale.register(AGENT_PRESET_LOCALE_NS, 'zh', agentPresetFallbackZh)
  locale.register(AGENT_PRESET_LOCALE_NS, 'en', agentPresetFallbackEn)
  const bound = locale.bind(AGENT_PRESET_LOCALE_NS)
  for (const id of ['standard', 'ptc', 'minimal', 'cordis']) {
    const zhText = presetDisplayText({ id }, bound)
    assert.notEqual(zhText.name, id)
    assert.doesNotMatch(zhText.name, /^preset/)
    assert.ok(zhText.description && !zhText.description.startsWith('preset'))
  }
  locale.setLocale('en')
  for (const id of ['standard', 'ptc', 'minimal', 'cordis']) {
    const enText = presetDisplayText({ id }, bound)
    assert.doesNotMatch(enText.name, /^preset/)
    assert.doesNotMatch(enText.name, /[\u4e00-\u9fff]/)
  }
})

test('findDirtySelectedDefault & reconcileSelectedDefault：全状态边界矩阵', async () => {
  assert.equal(findDirtySelectedDefault({
    writable: true,
    hasDocument: true,
    namespaces: [makeNsView(AGENT_PRESET_SETTINGS_NS, undefined, 1)],
  }), null)
  assert.equal(findDirtySelectedDefault({
    writable: true,
    hasDocument: true,
    namespaces: [makeNsView(AGENT_PRESET_SETTINGS_NS, LEAD_PRESET_ID, 2)],
  }), null)

  let updates: Array<{ ns: string; patch: { selectedDefault: string }; rev: number | undefined }> = []
  const readonlyOutcome = await reconcileSelectedDefault({
    describe: async () => ({
      ok: true,
      value: {
        writable: false,
        hasDocument: true,
        namespaces: [makeNsView(AGENT_PRESET_SETTINGS_NS, 'standard', 3)],
      },
    }),
    update: async (ns, patch, rev) => {
      updates.push({ ns, patch, rev })
      return { ok: true, value: makeNsView(ns, patch.selectedDefault, 4) }
    },
  })
  assert.equal(readonlyOutcome, 'readonly')
  assert.equal(updates.length, 0)

  updates = []
  const dirtyOutcome = await reconcileSelectedDefault({
    describe: async () => ({
      ok: true,
      value: {
        writable: true,
        hasDocument: true,
        namespaces: [makeNsView(AGENT_PRESET_SETTINGS_NS, 'standard', 7)],
      },
    }),
    update: async (ns, patch, rev) => {
      updates.push({ ns, patch, rev })
      return { ok: true, value: makeNsView(ns, LEAD_PRESET_ID, 8) }
    },
  })
  assert.equal(dirtyOutcome, 'updated')
  assert.deepEqual(updates, [{ ns: AGENT_PRESET_SETTINGS_NS, patch: { selectedDefault: LEAD_PRESET_ID }, rev: 7 }])

  let rev = 10
  updates = []
  const conflictOutcome = await reconcileSelectedDefault({
    describe: async () => ({
      ok: true,
      value: {
        writable: true,
        hasDocument: true,
        namespaces: [makeNsView(AGENT_PRESET_SETTINGS_NS, 'ptc', rev)],
      },
    }),
    update: async (ns, patch, expectedRev): Promise<SettingsUpdateResult> => {
      updates.push({ ns, patch, rev: expectedRev })
      if (expectedRev === 10) {
        rev = 11
        return makeConflictFailure()
      }
      return { ok: true, value: makeNsView(ns, LEAD_PRESET_ID, 12) }
    },
  })
  assert.equal(conflictOutcome, 'updated')
  assert.equal(updates.length, 2)
  assert.equal(updates[0]?.rev, 10)
  assert.equal(updates[1]?.rev, 11)

  updates = []
  const stuckOutcome = await reconcileSelectedDefault({
    describe: async () => ({
      ok: true,
      value: {
        writable: true,
        hasDocument: true,
        namespaces: [makeNsView(AGENT_PRESET_SETTINGS_NS, 'minimal', 1)],
      },
    }),
    update: async (ns, patch, expectedRev): Promise<SettingsUpdateResult> => {
      updates.push({ ns, patch, rev: expectedRev })
      return makeConflictFailure()
    },
  })
  assert.equal(stuckOutcome, 'failed')
  assert.equal(updates.length, 2)

  const errOutcome = await reconcileSelectedDefault({
    describe: async () => { throw new Error('transport down') },
    update: async ns => ({ ok: true, value: makeNsView(ns, LEAD_PRESET_ID, 1) }),
  })
  assert.equal(errOutcome, 'failed')
})

test('registerPresetSurface：真 Cordis 事件联动与 HMR 卸载（仅目标 ns 触发，缺 remote.settings 不崩溃）', async () => {
  const ctx = new Context()
  activeContexts.push(ctx)
  const locale = new LocaleRuntime(ctx)
  ctx.provide('locale', locale)
  await ctx.plugin(SlotRegistry).await()
  const slots = ctx.get('slots')
  if (slots === undefined) throw new Error('slots unavailable')
  slots.register({
    name: 'root',
    children: {
      [RESEARCH_HEADER_PILL_SLOT]: { kind: 'list', scope: 'session' },
      [SETTINGS_ACTION_SLOT]: { kind: 'list', scope: 'root' },
      [SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT]: { kind: 'list', scope: 'root' },
    },
  }, NullRootOccupant)
  const upstreamOpenDoc = () => 'upstream-open-doc'
  const upstreamDevTools = () => 'upstream-dev-tools'
  slots.register({ name: SETTINGS_ACTION_SLOT, id: SETTINGS_OPEN_DOCUMENT_ID, order: 0 }, upstreamOpenDoc)
  slots.register({ name: SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT, id: SETTINGS_DEVELOPER_TOOLS_ID, order: 15 }, upstreamDevTools)

  let selectedDefault: string | undefined = 'standard'
  let revision = 1
  const updateCalls: Array<{ patch: { selectedDefault: string }; expectedRevision: number | undefined }> = []
  type RemoteListener = (...args: never[]) => unknown
  const listeners = new Map<string, Set<RemoteListener>>()
  const remoteSettings: PresetSettingsRemoteLike = {
    describe: async () => ({
      ok: true,
      value: {
        writable: true,
        hasDocument: true,
        namespaces: [makeNsView(AGENT_PRESET_SETTINGS_NS, selectedDefault, revision)],
      },
    }),
    update: async (_ns, patch, expectedRevision) => {
      updateCalls.push({ patch, expectedRevision })
      selectedDefault = patch.selectedDefault
      revision += 1
      return { ok: true, value: makeNsView(AGENT_PRESET_SETTINGS_NS, selectedDefault, revision) }
    },
  }
  const remote = {
    $on: (event: string, fn: RemoteListener) => {
      const set = listeners.get(event) ?? new Set<RemoteListener>()
      set.add(fn)
      listeners.set(event, set)
      return () => { set.delete(fn) }
    },
    settings: {
      describe: () => remoteSettings.describe(),
      update: (ns: string, patch: Record<string, unknown>, expectedRevision?: number) => {
        const nextDefault = typeof patch['selectedDefault'] === 'string' ? patch['selectedDefault'] : ''
        return remoteSettings.update(ns, { selectedDefault: nextDefault }, expectedRevision)
      },
    },
  }
  ctx.provide('remote', remote)
  ctx.provide('remote.settings', remoteSettings)

  const pluginFiber = ctx.plugin({
    inject: ['slots', 'locale'],
    apply(scoped) {
      registerPresetSurface(scoped)
    },
  })
  await pluginFiber.await()
  await new Promise(resolve => setTimeout(resolve, 20))

  assert.equal(updateCalls.length, 1, '挂载时应自动将脏 standard 自愈回 lead')
  assert.equal(selectedDefault, LEAD_PRESET_ID)
  assert.equal(slots.entries(RESEARCH_HEADER_PILL_SLOT).filter(e => e.options?.id === RESEARCH_NON_LEAD_BADGE_ID).length, 1)
  const actionWinner = slots.entriesOfSlot(SETTINGS_ACTION_SLOT).find(e => e.options?.id === SETTINGS_OPEN_DOCUMENT_ID)
  const devToolsWinner = slots.entriesOfSlot(SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT)
    .find(e => e.options?.id === SETTINGS_DEVELOPER_TOOLS_ID)
  assert.equal(actionWinner?.options?.priority, -1, 'open-document 必须被 priority: -1 遮蔽')
  assert.equal(invokeSlotComponent(actionWinner?.component), null)
  assert.equal(devToolsWinner?.options?.priority, -1, 'developer-tools 必须被 priority: -1 遮蔽')
  assert.equal(invokeSlotComponent(devToolsWinner?.component), null)

  selectedDefault = 'ptc'
  for (const fn of listeners.get('settings/document-updated') ?? []) Reflect.apply(fn, undefined, ['ui-theme', 2])
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(updateCalls.length, 1)

  for (const fn of listeners.get('settings/document-updated') ?? []) Reflect.apply(fn, undefined, [AGENT_PRESET_SETTINGS_NS, 3])
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(updateCalls.length, 2)
  assert.equal(selectedDefault, LEAD_PRESET_ID)

  selectedDefault = 'minimal'
  ctx.emit('connection/reset')
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(updateCalls.length, 3, 'connection/reset 应重新触发脏默认自愈')
  assert.equal(selectedDefault, LEAD_PRESET_ID)

  await pluginFiber.dispose()
  assert.equal((listeners.get('settings/document-updated') ?? new Set()).size, 0)
  assert.equal(slots.entries(RESEARCH_HEADER_PILL_SLOT).length, 0)
  assert.equal(slots.entriesOfSlot(SETTINGS_ACTION_SLOT).find(e => e.options?.id === SETTINGS_OPEN_DOCUMENT_ID)?.component, upstreamOpenDoc, 'dispose 后应自动还原上游 open-document')
  assert.equal(slots.entriesOfSlot(SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT).find(e => e.options?.id === SETTINGS_DEVELOPER_TOOLS_ID)?.component, upstreamDevTools, 'dispose 后应自动还原上游 developer-tools')

  // 中途 dispose 取消保护：挂起的 describe 返回后不应继续写入 update，且 dispose 应正常收敛。
  type DescribeResult = RemoteResult<SettingsDescribeValue>
  let resolveSlowDescribe: (value: DescribeResult) => void = () => {}
  const slowDescribePromise = new Promise<DescribeResult>((resolve) => { resolveSlowDescribe = resolve })
  let markDescribeStarted: () => void = () => {}
  const describeStarted = new Promise<void>((resolve) => { markDescribeStarted = resolve })
  let slowUpdateCount = 0
  const slowRemoteSettings: PresetSettingsRemoteLike = {
    describe: () => {
      markDescribeStarted()
      return slowDescribePromise
    },
    update: async (ns) => {
      slowUpdateCount += 1
      return { ok: true, value: makeNsView(ns, LEAD_PRESET_ID, 2) }
    },
  }
  const cancelCtx = new Context()
  activeContexts.push(cancelCtx)
  cancelCtx.provide('locale', new LocaleRuntime(cancelCtx))
  await cancelCtx.plugin(SlotRegistry).await()
  const cancelSlots = cancelCtx.get('slots')
  if (cancelSlots === undefined) throw new Error('slots unavailable')
  cancelSlots.register({
    name: 'root',
    children: { [RESEARCH_HEADER_PILL_SLOT]: { kind: 'list', scope: 'session' } },
  }, NullRootOccupant)
  cancelCtx.provide('remote', {
    $on: () => () => {},
    settings: {
      describe: () => slowRemoteSettings.describe(),
      update: (ns: string, patch: Record<string, unknown>, expectedRevision?: number) => {
        const nextDefault = typeof patch['selectedDefault'] === 'string' ? patch['selectedDefault'] : ''
        return slowRemoteSettings.update(ns, { selectedDefault: nextDefault }, expectedRevision)
      },
    },
  })
  cancelCtx.provide('remote.settings', slowRemoteSettings)

  const cancelFiber = cancelCtx.plugin({
    inject: ['slots', 'locale'],
    apply(scoped) {
      registerPresetSurface(scoped)
    },
  })
  await cancelFiber.await()
  await describeStarted
  let disposeSettled = false
  const disposePromise = cancelFiber.dispose().then(() => { disposeSettled = true })
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(disposeSettled, false, '挂起的 describe 未返回前 dispose 应等待静默退出')
  resolveSlowDescribe({
    ok: true,
    value: {
      writable: true,
      hasDocument: true,
      namespaces: [makeNsView(AGENT_PRESET_SETTINGS_NS, 'standard', 1)],
    },
  })
  await disposePromise
  assert.equal(disposeSettled, true)
  assert.equal(slowUpdateCount, 0, 'dispose 中途取消时挂起的 describe 返回后不得再写 update')
})

test('NonLeadHeaderBadge & resolveNonLeadPreset：lead / 缺省 / 子代理静默，非 lead 顶层双语展示且 selector 返回稳定原始值', () => {
  const observedSlices: unknown[] = []
  const snapshot: SessionsSnapshot = makeSessionListState({
    phase: 'ready',
    ids: [SessionId('s1')],
    byId: { [SessionId('s1')]: makeSessionSummary({ id: SessionId('s1'), projectionValues: { agentPreset: 'standard' } }) },
    projectionsBySession: {},
  })
  const spyProps: NonLeadHeaderBadgeProps = {
    ...makeGlobalStandardProps({
      useSessions: (selector) => {
        const slice = selector(snapshot)
        observedSlices.push(slice)
        return slice
      },
    }),
    ...makeSessionStandardProps(SessionId('s1')),
    t: makeTranslator(zh),
  }
  void NonLeadHeaderBadge(spyProps)
  void NonLeadHeaderBadge(spyProps)
  assert.equal(observedSlices[0], 'standard')
  assert.equal(Object.is(observedSlices[0], observedSlices[1]), true, 'useSessions selector 应返回稳定原始字符串避免无效重渲染')
  assert.equal(readSessionAgentPreset(undefined), undefined)
  assert.equal(readSessionAgentPreset({ agentPreset: '  ' }), undefined)
  assert.equal(readSessionAgentPreset({ agentPreset: 'standard' }), 'standard')

  assert.equal(resolveNonLeadPreset(undefined, undefined), null)
  assert.equal(resolveNonLeadPreset('lead', undefined), null)
  assert.equal(resolveNonLeadPreset('critic', 'subagent'), null)
  assert.equal(resolveNonLeadPreset('scout', 'subagent'), null)
  assert.deepEqual(resolveNonLeadPreset('standard', undefined), { id: 'standard', labelKey: 'nonLeadPresetStandard' })
  assert.deepEqual(resolveNonLeadPreset('method-editor', undefined), { id: 'method-editor', labelKey: null })
  assert.deepEqual(resolveNonLeadPreset('custom-mode', undefined), { id: 'custom-mode', labelKey: null })

  assert.equal(renderToStaticMarkup(NonLeadHeaderBadge(makeBadgeProps({
    byId: { s1: { id: 's1', projectionValues: { agentPreset: 'lead' } } },
  }))), '')
  assert.equal(renderToStaticMarkup(NonLeadHeaderBadge(makeBadgeProps({
    byId: { s1: { id: 's1', origin: 'subagent', projectionValues: { agentPreset: 'critic' } } },
  }))), '')

  const zhHtml = renderToStaticMarkup(NonLeadHeaderBadge(makeBadgeProps({
    byId: { s1: { id: 's1', projectionValues: { agentPreset: 'lead' } } },
    projectionsBySession: { s1: { values: { agentPreset: 'standard' } } },
    dict: zh,
  })))
  assert.match(zhHtml, /data-testid="non-lead-preset-badge"/)
  assert.match(zhHtml, /data-non-lead-preset="standard"/)
  assert.match(zhHtml, /通用对话/)
  assert.match(zhHtml, /title="当前会话运行在「通用对话」/)

  const enBuiltInHtml = renderToStaticMarkup(NonLeadHeaderBadge(makeBadgeProps({
    byId: { s1: { id: 's1', projectionValues: { agentPreset: 'standard' } } },
    dict: en,
  })))
  assert.match(enBuiltInHtml, /General chat/)
  assert.doesNotMatch(enBuiltInHtml, /[\u4e00-\u9fff]/)

  const enFallbackHtml = renderToStaticMarkup(NonLeadHeaderBadge(makeBadgeProps({
    byId: { s1: { id: 's1', projectionValues: { agentPreset: 'method-editor' } } },
    dict: en,
  })))
  assert.match(enFallbackHtml, /Non-research mode: method-editor/)
  assert.doesNotMatch(enFallbackHtml, /[\u4e00-\u9fff]/)

  const unknownHtml = renderToStaticMarkup(NonLeadHeaderBadge(makeBadgeProps({
    byId: { s1: { id: 's1', projectionValues: { agentPreset: 'legacy-x' } } },
    dict: zh,
  })))
  assert.match(unknownHtml, /非研究模式：legacy-x/)
})

test('V5.5 消费级设置原生 SlotCore 遮蔽（阶段③ 生命周期）：priority -1 遮蔽 open-document 与 developer-tools，保留同槽其余项，dispose 后原样恢复', async () => {
  const ctx = new Context()
  activeContexts.push(ctx)
  ctx.provide('locale', new LocaleRuntime(ctx))
  await ctx.plugin(SlotRegistry).await()
  const slots = ctx.get('slots')
  if (slots === undefined) throw new Error('slots unavailable')

  const NativeOpenDoc = () => 'NATIVE_OPEN_DOC'
  const NativeDevTools = () => 'NATIVE_DEV_TOOLS'
  const NativeVersion = () => 'NATIVE_VERSION'
  const NativeTeamToggle = () => 'NATIVE_TEAM_TOGGLE'
  slots.register({
    name: 'root',
    children: {
      [RESEARCH_HEADER_PILL_SLOT]: { kind: 'list', scope: 'session' },
      [SETTINGS_ACTION_SLOT]: { kind: 'list', scope: 'root' },
      [SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT]: { kind: 'list', scope: 'root' },
      'conversation.input.model.options': { kind: 'list', scope: 'session' },
    },
  }, NullRootOccupant)
  slots.register({ name: SETTINGS_ACTION_SLOT, id: SETTINGS_OPEN_DOCUMENT_ID, order: 10 }, NativeOpenDoc)
  slots.register({ name: SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT, id: SETTINGS_DEVELOPER_TOOLS_ID, order: 15 }, NativeDevTools)
  slots.register({ name: SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT, id: 'current-version', order: 100 }, NativeVersion)
  slots.register({ name: 'conversation.input.model.options', id: 'agent-team', order: 10 }, NativeTeamToggle)

  const readSlotById = (slotName: keyof SlotMap, id: string) =>
    slots.entries(slotName).find(e => e.options.id === id)

  assert.equal(readSlotById(SETTINGS_ACTION_SLOT, SETTINGS_OPEN_DOCUMENT_ID)?.component, NativeOpenDoc)
  assert.equal(readSlotById(SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT, SETTINGS_DEVELOPER_TOOLS_ID)?.component, NativeDevTools)
  assert.equal(readSlotById('conversation.input.model.options', 'agent-team')?.component, NativeTeamToggle)

  const fiber = ctx.plugin({
    inject: ['slots', 'locale'],
    apply(scoped) {
      registerPresetSurface(scoped)
    },
  })
  await fiber.await()

  const shadowedDoc = readSlotById(SETTINGS_ACTION_SLOT, SETTINGS_OPEN_DOCUMENT_ID)
  const shadowedDev = readSlotById(SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT, SETTINGS_DEVELOPER_TOOLS_ID)
  const shadowedTeam = readSlotById('conversation.input.model.options', 'agent-team')
  const keptVer = readSlotById(SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT, 'current-version')
  assert.ok(shadowedDoc !== undefined && shadowedDev !== undefined && shadowedTeam !== undefined)
  assert.equal(invokeSlotComponent(shadowedDoc.component), null, 'open-document 必须被 priority -1 空占位遮蔽返回 null')
  assert.equal(invokeSlotComponent(shadowedDev.component), null, 'developer-tools 必须被 priority -1 空占位遮蔽返回 null')
  assert.equal(invokeSlotComponent(shadowedTeam.component), null, '0.2.2 模型菜单 agent-team 开关必须被 priority -1 空占位遮蔽返回 null')
  assert.equal(keptVer?.component, NativeVersion, '同槽其他消费设置项（current-version）不得被误伤')

  await fiber.dispose()
  assert.equal(readSlotById(SETTINGS_ACTION_SLOT, SETTINGS_OPEN_DOCUMENT_ID)?.component, NativeOpenDoc, 'dispose 后原生 open-document 必须洁净复现')
  assert.equal(readSlotById(SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT, SETTINGS_DEVELOPER_TOOLS_ID)?.component, NativeDevTools, 'dispose 后原生 developer-tools 必须洁净复现')
  assert.equal(readSlotById('conversation.input.model.options', 'agent-team')?.component, NativeTeamToggle, 'dispose 后原生 agent-team 开关必须洁净复现')
})
