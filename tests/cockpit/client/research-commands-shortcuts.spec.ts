// research-commands-shortcuts.spec.ts — R2.2 Composer `/` 命令、`@` 研究引用与全局快捷键直测回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  makeDefaultsSnapshot,
  makeDefaultsStore,
  makeGlobalStandardProps,
  makePackTranslator as makeTypedPackTranslator,
  makeSessionListState,
  makeSessionStandardProps,
  makeSessionSummary,
} from '../client-fixture-helpers.ts'
import type {
  ActionSpec,
  CommandContribution,
  CommandDecoration,
  CommandUiContract,
  PopupSelectSpec,
} from '@deepseek-ai/dsh-client-ui-commands/client'
import type {
  ShortcutCommand,
  ShortcutContext,
  ShortcutPlatform,
  ShortcutRuntime,
  Shortcuts,
} from '@deepseek-ai/dsh-client-shortcuts/client'
import type { UserTextTransformContext } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {
  InputTriggerServiceContract,
  InputTriggerSource,
} from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import type { DefaultsSnapshot, DefaultsStore } from '../../../packages/deep-research-pack/src/client/contract/defaults-contract.ts'
import type { HubTab } from '../../../packages/deep-research-pack/src/client/contract/hub-types.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.ts'
import { registerResearchCommands } from '../../../packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts'
import { registerResearchShortcuts } from '../../../packages/deep-research-pack/src/client/start-and-chrome/research-shortcuts.ts'
import { registerResearchTriggers, researchReferenceRule } from '../../../packages/deep-research-pack/src/client/start-and-chrome/index.ts'
import { bindingIssue, isWebBindingAllowed, normalizeBinding } from '../../../vendor/dsh/packages/client/shortcuts/src/protocol.ts'

const S1 = SessionId('s1')
const S_COLD = SessionId('s-cold')
const S_LOCKED = SessionId('s-locked')
const EMPTY_TEXT_CTX: UserTextTransformContext = { read: () => undefined }

function makePackTranslator(table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> {
  const raw = makeTranslator({ ...table })
  return (key, params) => {
    if (params === undefined) return raw(key)
    const mapped: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === 'string' || typeof v === 'number') mapped[k] = v
      else if (typeof v === 'boolean' || v === null) mapped[k] = String(v)
      else if (v !== undefined) mapped[k] = JSON.stringify(v) ?? ''
    }
    return raw(key, mapped)
  }
}

const tZh = makePackTranslator(zh)
const tEn = makePackTranslator(en)

const snapStub = (partial: Partial<DefaultsSnapshot>): DefaultsSnapshot => ({
  phase: 'ready',
  value: { schema: 1, revision: 0 },
  problems: [],
  warnings: [],
  methodDefault: null,
  methodConflict: false,
  methodRead: 'absent',
  revision: 0,
  pending: false,
  outcome: null,
  ...partial,
})

const defaultsStoreStub = (
  getSnapshot: DefaultsStore['getSnapshot'],
  refresh: DefaultsStore['refresh'] = async () => {},
): DefaultsStore => makeDefaultsStore({ getSnapshot, refresh })

function asPopupUi(entry: CommandDecoration | CommandContribution | undefined): PopupSelectSpec {
  assert.ok(entry !== undefined && entry.ui.kind === 'popupSelect')
  return entry.ui
}

function asActionUi(entry: CommandContribution | undefined): ActionSpec {
  assert.ok(entry !== undefined && entry.ui.kind === 'action')
  return entry.ui
}

interface FakeContextServices {
  readonly commandUi?: Partial<CommandUiContract> & {
    candidates?: (
      session: unknown,
      req: { readonly query?: string; readonly position?: string; readonly signal?: AbortSignal } | undefined,
    ) => Promise<readonly { readonly name: string; readonly label?: string; readonly description?: string; readonly section?: string }[]>
  }
  readonly shortcuts?: Partial<Shortcuts>
  readonly sessions?: {
    readonly list?: { readonly getSnapshot: () => unknown }
    readonly binding?: (sid: SessionId) => { readonly session: { readonly id: SessionId } }
  }
  readonly inputTriggers?: Partial<InputTriggerServiceContract>
  readonly conversation?: {
    readonly input?: {
      readonly requestDraftInitialization?: (
        binding: { readonly session: { readonly id: SessionId } },
        opts: { readonly prompt: string; readonly whenDraftExists?: string },
      ) => void
    }
  }
}

interface FakeClientContext extends ClientContext {
  disposeAll(): void
}

function lookupService(services: FakeContextServices, name: string): object | undefined {
  switch (name) {
    case 'commandUi': return services.commandUi
    case 'shortcuts': return services.shortcuts
    case 'sessions': return services.sessions
    case 'inputTriggers': return services.inputTriggers
    case 'conversation': return services.conversation
    default: return undefined
  }
}

function makeFakeContext(services: FakeContextServices): FakeClientContext {
  const disposers: Array<() => void> = []
  const fake: object = {
    get: (name: string) => lookupService(services, name),
    inject: (names: readonly string[], cb: (scoped: ClientContext) => void) => {
      const scoped: object = {
        ...services,
        effect: (fn: () => (() => void) | undefined) => {
          const d = fn()
          if (typeof d === 'function') disposers.push(d)
        },
      }
      if (names.every(n => lookupService(services, n) !== undefined)) cb(scoped as ClientContext)
    },
    disposeAll: () => { for (const d of disposers) d() },
  }
  return fake as FakeClientContext
}

test('registerResearchCommands：注册 /research-defaults 装饰 + /lens /method /hub 命令并执行闭环', async () => {
  const registered = new Map<string, CommandContribution>()
  const decorated = new Map<string, CommandDecoration>()
  const executed: Array<readonly [SessionId, string]> = []
  const openedHub: HubTab[] = []
  const ctx = makeFakeContext({
    commandUi: {
      register: (c) => { registered.set(c.name, c); return () => { registered.delete(c.name) } },
      decorate: (d) => { decorated.set(d.name, d); return () => { decorated.delete(d.name) } },
    },
  })

  registerResearchCommands(ctx, {
    t: tZh,
    defaultsStore: defaultsStoreStub(
      () => snapStub({ phase: 'ready', value: { schema: 1, effort: 'standard', revision: 2 }, revision: 2 }),
    ),
    readLibrary: async () => ({ state: 'ok', entries: [{ name: '我的尽调法', summary: '先查招股书' }] }),
    executeDefaultsCommand: async (sid, line) => { executed.push([sid, line]); return { ok: true } },
    openHubTab: (tab) => { openedHub.push(tab) },
  })

  assert.ok(decorated.has('research-defaults'), '应装饰 Host /research-defaults')
  assert.deepEqual([...registered.keys()].sort(), ['hub', 'lens', 'method'])

  // 验 /research-defaults popupSelect 选项与执行
  const defSpec = asPopupUi(decorated.get('research-defaults'))
  const defOpts = await defSpec.options({ sessionId: S1 }, new AbortController().signal)
  assert.ok(defOpts.some(o => o.id === 'depth:standard' && o.active === true))
  await defSpec.onSelect({ id: 'depth:deep', label: '深度档' }, { sessionId: S1 })
  assert.deepEqual(executed, [[S1, '/research-defaults set {"patch":{"effort":"deep"},"expectedRevision":2}']])

  // 验 /lens 含 8 条内置透镜
  const lensOpts = await asPopupUi(registered.get('lens')).options({ sessionId: S1 }, new AbortController().signal)
  assert.equal(lensOpts.length, 8)
  assert.ok(lensOpts.some(o => o.id === 'adversarial'))

  // 验 /method 含工作区自定义 + 内置打法
  const methodOpts = await asPopupUi(registered.get('method')).options({ sessionId: S1 }, new AbortController().signal)
  assert.ok(methodOpts.some(o => o.id === 'custom:我的尽调法'))
  assert.ok(methodOpts.some(o => o.id === 'builtin:事实核查'))

  // 验 /hub action
  asActionUi(registered.get('hub')).run({ sessionId: S1 })
  assert.deepEqual(openedHub, ['runs'])

  ctx.disposeAll()
  assert.equal(registered.size, 0)
  assert.equal(decorated.size, 0)
})

test('registerResearchShortcuts：三条快捷键全部通过 DSH 真实协议校验（含 web:macos/windows 白名单）', () => {
  const shortcuts: ShortcutCommand[] = []
  let active = false
  let statusOpened = 0
  let graphOpened = 0
  let hubOpened = 0
  const ctx = makeFakeContext({
    shortcuts: {
      register: (cmd) => { shortcuts.push(cmd); return () => {} },
    },
  })

  registerResearchShortcuts(ctx, {
    t: tZh,
    openStatus: () => { statusOpened += 1 },
    openGraph: () => { graphOpened += 1 },
    openHub: () => { hubOpened += 1 },
    hasActiveSession: () => active,
  })

  assert.equal(shortcuts.length, 3)
  for (const cmd of shortcuts) {
    for (const [profile, rawBinding] of Object.entries(cmd.defaults)) {
      if (rawBinding === undefined) continue
      const [runtime, platform] = profile.split(':')
      if ((runtime !== 'web' && runtime !== 'desktop')
        || (platform !== 'macos' && platform !== 'windows' && platform !== 'linux')) {
        assert.fail(`unexpected shortcut profile: ${profile}`)
      }
      const typedRuntime: ShortcutRuntime = runtime
      const typedPlatform: ShortcutPlatform = platform
      const normalized = normalizeBinding(rawBinding, typedPlatform)
      assert.equal(bindingIssue(normalized, typedRuntime, typedPlatform), null, `${cmd.id} (${profile}) 不得命中保留键`)
      if (typedRuntime === 'web') {
        assert.equal(isWebBindingAllowed(normalized, typedPlatform), true, `${cmd.id} (${profile}) 必须通过 Web 白名单`)
      }
    }
  }

  // 无会话时 status/graph 阻塞，hub 仍可开
  const [statusCmd, graphCmd, hubCmd] = shortcuts
  assert.ok(statusCmd !== undefined && graphCmd !== undefined && hubCmd !== undefined)
  const emptyCtx: ShortcutContext = { region: 'page', modal: null, target: null }
  assert.equal(statusCmd.resolve(emptyCtx).status, 'blocked')
  assert.equal(graphCmd.resolve(emptyCtx).status, 'blocked')
  const hubRes = hubCmd.resolve(emptyCtx)
  assert.equal(hubRes.status, 'handled')
  hubRes.run()
  assert.equal(hubOpened, 1)

  active = true
  const statusRes = statusCmd.resolve(emptyCtx)
  const graphRes = graphCmd.resolve(emptyCtx)
  assert.equal(statusRes.status, 'handled')
  assert.equal(graphRes.status, 'handled')
  statusRes.run()
  graphRes.run()
  assert.equal(statusOpened, 1)
  assert.equal(graphOpened, 1)
})

test('registerResearchTriggers / researchReferenceRule：@ 补全证据卡与计划节点并直达预览', async () => {
  const sources: InputTriggerSource[] = []
  const openedEv: Array<readonly [SessionId, string, string]> = []
  const openedGraph: Array<string | undefined> = []
  const run = makeMaliciousRunSource({
    tree: {
      drt_alpha: {
        evidence: { 'sec-10k.md': '# 10-K\n', '_failed.md': '# failed\n' },
        'plan.md': '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n| W1 | | active | scan | 收集公开年报 | scout | | leads.md | 3 sources | 5m | std | t1 |\n',
      },
    },
  })
  const ctx = makeFakeContext({
    sessions: {
      list: {
        getSnapshot: () => ({
          projectionsBySession: {
            s1: { values: { researchRun: { schemaVersion: 1, slug: 'alpha', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 1 } } },
          },
          byId: {},
        }),
      },
    },
    inputTriggers: {
      registerSource: (src) => { sources.push(src); return () => {} },
    },
  })

  registerResearchTriggers(ctx, {
    t: tZh,
    runSource: () => run.source,
    openEvidence: (sid, dir, card) => { openedEv.push([sid, dir, card]) },
    openGraph: (nodeId) => { openedGraph.push(nodeId) },
  })

  assert.equal(sources.length, 1)
  const [src] = sources
  assert.ok(src !== undefined)
  const cands = await src.candidates({ sessionId: S1 }, { query: '', position: 'inline', drilled: false, signal: new AbortController().signal })
  assert.ok(cands.some(c => c.label === 'sec-10k.md'), '应列出合法证据卡')
  assert.ok(!cands.some(c => c.label === '_failed.md'), '不得列出 _failed.md')
  assert.ok(cands.some(c => c.label === 'W1'), '应列出活跃计划节点')

  const evCand = cands.find(c => c.label === 'sec-10k.md')
  assert.ok(evCand !== undefined)
  const picked = src.onPick({
    candidate: evCand,
    session: { sessionId: S1 },
    position: 'inline',
    via: 'menu',
    action: 'pick',
    span: { start: 0, end: 1, draftRev: 0 },
  })
  assert.ok(picked !== undefined && typeof picked === 'object' && 'insert' in picked)
  assert.equal(picked.insert.ref, '@drt_alpha/evidence/sec-10k.md')
  assert.ok(src.openReference !== undefined)
  assert.equal(src.openReference({ sessionId: S1 }, { ref: picked.insert.ref, appearance: 'file' }), true)
  assert.deepEqual(openedEv, [[S1, 'drt_alpha', 'sec-10k.md']])

  assert.equal(src.openReference({ sessionId: S1 }, { ref: '@drt_alpha/W1', appearance: 'file' }), true)
  assert.deepEqual(openedGraph, ['W1'], 'BUG-479：点击计划节点 @ 引用必须向 openGraph 透传 nodeId')
  assert.equal(src.openReference({ sessionId: S1 }, { ref: '@drt_alpha/N2.1', appearance: 'file' }), true)
  assert.deepEqual(openedGraph, ['W1', 'N2.1'], 'BUG-577：点击 N 系列计划节点 @ 引用同样直达 openGraph')
  const nRule = researchReferenceRule.match('核对 @drt_alpha/N2.1 的依赖', 0, EMPTY_TEXT_CTX)
  assert.ok(nRule !== undefined && nRule.id === 'researchRef')
  assert.equal(nRule.data.kind, 'plan_node')
  assert.equal(nRule.data.nodeId, 'N2.1')

  const node = researchReferenceRule.match('请复核 @drt_alpha/evidence/sec-10k.md 的口径', 0, EMPTY_TEXT_CTX)
  assert.ok(node !== undefined && node.id === 'researchRef')
  assert.equal(node.data.cardName, 'sec-10k.md')
})

// 负例留证 2026-11-28：BUG-470——冷会话未预热时 phase='loading'，/research-defaults 弹窗全标「自动」；
// 且 Host 返回 kind='error' 时 executeDefaultsCommand 吞错不抛出。
// 红配方：去掉 options() 里的 loading 预热 refresh → 本例红（refreshCalls=0、active 全错）。
test('BUG-470 registerResearchCommands：冷会话打开 /research-defaults 自动 refresh 并正确高亮 active，失败不静默', async () => {
  const decorated = new Map<string, CommandDecoration>()
  let snap: DefaultsSnapshot = snapStub({ phase: 'loading', value: { schema: 1, revision: 0 }, revision: 0 })
  let refreshCalls = 0
  const ctx = makeFakeContext({
    commandUi: {
      register: () => () => {},
      decorate: (d) => { decorated.set(d.name, d); return () => { decorated.delete(d.name) } },
    },
  })

  registerResearchCommands(ctx, {
    t: tZh,
    defaultsStore: defaultsStoreStub(
      () => snap,
      async () => {
        refreshCalls += 1
        snap = snapStub({ phase: 'ready', value: { schema: 1, effort: 'deep', revision: 4 }, revision: 4 })
      },
    ),
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: false, error: 'error stale revision=5' }),
    openHubTab: () => {},
  })

  const defSpec = asPopupUi(decorated.get('research-defaults'))
  const opts = await defSpec.options({ sessionId: S_COLD }, new AbortController().signal)
  assert.equal(refreshCalls, 1, '冷会话首次打开弹窗应先 refresh')
  assert.ok(opts.some(o => o.id === 'depth:deep' && o.active === true), 'refresh 后应高亮磁盘当前档位')

  await assert.rejects(
    async () => { await defSpec.onSelect({ id: 'depth:quick', label: '快速档' }, { sessionId: S_COLD }) },
    /已在别处修改|stale/,
    '命令返回失败时 onSelect 必须显性抛错不静默',
  )
})

test('registerResearchCommands：英文界面 /method 弹窗内置打法本地化无中文残留', async () => {
  const registered = new Map<string, CommandContribution>()
  const ctx = makeFakeContext({
    commandUi: {
      register: (d) => { registered.set(d.name, d); return () => { registered.delete(d.name) } },
      decorate: () => () => {},
    },
  })
  registerResearchCommands(ctx, {
    t: tEn,
    defaultsStore: defaultsStoreStub(() => snapStub({ phase: 'ready', value: { schema: 1, revision: 0 }, revision: 0 })),
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: true }),
    openHubTab: () => {},
  })
  const opts = await asPopupUi(registered.get('method')).options({ sessionId: S1 }, new AbortController().signal)
  const builtinOpts = opts.filter(o => o.id.startsWith('builtin:'))
  assert.ok(builtinOpts.length >= 5)
  for (const o of builtinOpts) {
    assert.doesNotMatch(`${o.label} ${o.detail ?? ''}`, /[\u4e00-\u9fa5]/, `${o.id} 英文弹窗不得残留中文`)
  }
})

// 负例留证 2026-12-04：BUG-553——/research-defaults 的斜杠菜单项硬编码双语混写且缺乏客户侧本地化覆盖；红配方：移除 candidates 本地化覆写或恢复 Host 混写描述 → BUG-553 用例红。
test('BUG-553 registerResearchCommands × CommandUiRuntime：/ 菜单内 research-defaults 行中英文彻底本地化，无斜杠混写', async () => {
  const { Context } = await import('../../../vendor/dsh/vendor/cordis/src/index.ts')
  const { LocaleRuntime } = await import('../../../vendor/dsh/packages/client/locale/src/client/index.ts')
  const { CommandUiRuntime } = await import('../../../vendor/dsh/packages/client/ui-commands/src/client/index.ts')

  const ctx = new Context()
  try {
    let registeredSource: InputTriggerSource | null = null
    const locale = new LocaleRuntime(ctx)
    locale.setLocale('zh')
    ctx.provide('locale', locale)
    ctx.provide('inputTriggers', {
      registerSource: (src: InputTriggerSource) => { registeredSource = src; return () => { registeredSource = null } },
    })
    ctx.provide('sessions', {
      subagentAddress: () => undefined,
      binding: () => ({ session: { getSnapshot: () => ({ openState: 'open' }) } }),
      using: <T>(
        _id: SessionId,
        _opts: { readonly source: string },
        fn: (
          binding: { readonly binding: { readonly session: { readonly getSnapshot: () => { readonly openState: string } } } },
        ) => Promise<T>,
      ): Promise<T> => fn({ binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } }),
      sessionOf: () => undefined,
    })
    const remoteCommands = {
      list: async () => ({
        ok: true,
        value: [{ name: 'research-defaults', description: 'Project research defaults', input: { hint: 'show | set <json>' } }],
      }),
    }
    ctx.provide('remote', { $on: () => () => {}, commands: remoteCommands })
    ctx.provide('remote.commands', remoteCommands)
    await ctx.plugin(CommandUiRuntime).await()

    let curT = tZh
    registerResearchCommands(ctx, {
      t: (k, p) => curT(k, p),
      defaultsStore: defaultsStoreStub(() => snapStub({ phase: 'ready', value: { schema: 1, revision: 1 }, revision: 1 })),
      readLibrary: async () => ({ state: 'absent' }),
      executeDefaultsCommand: async () => ({ ok: true }),
      openHubTab: () => {},
    })
    await Promise.resolve()

    const session = { sessionId: S1 }
    assert.ok(registeredSource !== null)
    const activeSource: InputTriggerSource = registeredSource
    const zhRows = await activeSource.candidates(session, { query: '', position: 'leading', drilled: false, signal: new AbortController().signal })
    const zhDef = zhRows.find(r => r.name === 'research-defaults')
    assert.ok(zhDef, 'BUG-553：中文 slash 菜单必须包含 research-defaults 候选')
    assert.equal(zhDef.label, zh.cmdDefaultsLabel, 'BUG-553：中文斜杠菜单应显示本地化名称')
    assert.equal(zhDef.description, zh.cmdDefaultsDesc, 'BUG-553：中文斜杠菜单不得出现中英混拼 /')

    curT = tEn
    const enRows = await activeSource.candidates(session, { query: '', position: 'leading', drilled: false, signal: new AbortController().signal })
    const enDef = enRows.find(r => r.name === 'research-defaults')
    assert.ok(enDef)
    assert.equal(enDef.label, en.cmdDefaultsLabel, 'BUG-553：英文斜杠菜单应显示英文 label')
    assert.equal(enDef.description, en.cmdDefaultsDesc, 'BUG-553：英文斜杠菜单应显示英文 description')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-04：BUG-559 / BUG-560 / BUG-561——/research-defaults 缺 source:auto 且 detail 硬编码英文，
// /method 传 option.label（英文场景下把本地化显示名当规范名写入提示词）。
test('BUG-559 / BUG-560 / BUG-561 registerResearchCommands：source:auto、双语 detail 与 /method 规范名', async () => {
  const registered = new Map<string, CommandContribution>()
  const decorated = new Map<string, CommandDecoration>()
  const appended: Array<{ readonly sid: SessionId; readonly text: string }> = []
  let activeT = tZh
  const ctx = makeFakeContext({
    commandUi: {
      register: (def) => { registered.set(def.name, def); return () => {} },
      decorate: (def) => { decorated.set(def.name, def); return () => {} },
    },
    sessions: {
      binding: sid => ({ session: { id: sid } }),
    },
    conversation: {
      input: {
        requestDraftInitialization: (binding, opts) => {
          appended.push({ sid: binding.session.id, text: opts.prompt })
        },
      },
    },
  })
  registerResearchCommands(ctx, {
    t: (k, p) => activeT(k, p),
    defaultsStore: defaultsStoreStub(() => snapStub({ phase: 'ready', value: { schema: 1, effort: 'deep', revision: 2 }, revision: 2 })),
    readLibrary: async () => ({ state: 'ok', entries: [] }),
    executeDefaultsCommand: async () => ({ ok: true }),
    openHubTab: () => {},
  })

  const zhDefaults = await asPopupUi(decorated.get('research-defaults')).options({ sessionId: S1 }, new AbortController().signal)
  const zhSourceAuto = zhDefaults.find(o => o.id === 'source:auto')
  assert.ok(zhSourceAuto, 'BUG-559：/research-defaults 必须包含 source:auto 选项')
  assert.equal(zhSourceAuto.active, true, 'source.authority 未设时 source:auto 应标记 active')
  for (const opt of zhDefaults) {
    assert.ok(opt.detail && opt.detail.length > 0, `${opt.id} detail 不能为空`)
    assert.doesNotMatch(opt.detail, /effort:|shape:|^(?:primary|secondary|any)$/, `BUG-560：中文 detail 不得硬编码英文：${opt.id}=${opt.detail}`)
  }

  activeT = tEn
  const enDefaults = await asPopupUi(decorated.get('research-defaults')).options({ sessionId: S1 }, new AbortController().signal)
  for (const opt of enDefaults) {
    assert.doesNotMatch(opt.detail ?? '', /[\u4e00-\u9fa5]/, `BUG-560：英文 detail 不得残留中文：${opt.id}=${opt.detail}`)
    const zhMatch = zhDefaults.find(z => z.id === opt.id)
    assert.notEqual(opt.detail, zhMatch?.detail, `BUG-560：${opt.id} 的中英文 detail 必须分别本地化`)
  }

  const enMethodUi = asPopupUi(registered.get('method'))
  const enMethodOpts = await enMethodUi.options({ sessionId: S1 }, new AbortController().signal)
  const landscapeOpt = enMethodOpts.find(o => o.id === 'builtin:领域地图')
  assert.ok(landscapeOpt, 'builtin 选项应保留 canonical option.id')
  assert.notEqual(landscapeOpt.label, '领域地图', '英文 locale 下展示 label 应为英文')
  await enMethodUi.onSelect(landscapeOpt, { sessionId: S1 })
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.equal(appended.length, 1)
  const [firstAppended] = appended
  assert.ok(firstAppended !== undefined)
  assert.match(firstAppended.text, /领域地图/, 'BUG-561：/method 写入草稿指令必须引用 canonical 名称「领域地图」而非翻译后 label')
  assert.doesNotMatch(firstAppended.text, new RegExp(landscapeOpt.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'BUG-561：不得把翻译显示名写进规范方法名')
})

// 负例留证 2026-12-05：BUG-628 / BUG-629——/research-defaults 的 onSelect 忽略现值兄弟字段，
// 且 popup 在 ready 态从不 refresh，失败后也不刷新 revision 导致持续 409 冲突。
test('BUG-628 & BUG-629 registerResearchCommands：切 output/source 保留兄弟字段；ready 态重开与冲突失败后自动 refresh', async () => {
  const { mkdtempSync, rmSync, writeFileSync, readFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const path = await import('node:path')
  const { runDefaultsCommand } = await import('../../../packages/deep-research-pack/src/defaults/command.ts')
  const { parseDefaults } = await import('../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts')

  const ws = mkdtempSync(path.join(tmpdir(), 'dr-cmd-628-629-'))
  const file = path.join(ws, 'research-defaults.json')
  try {
    writeFileSync(file, JSON.stringify({
      schema: 1,
      revision: 1,
      updatedAt: '2026-12-05T00:00:00Z',
      effort: 'quick',
      output: { shape: 'full_report', audience: 'board' },
      source: { authority: 'primary', families: ['official'], recency: '12m' },
    }), 'utf8')

    let snap: DefaultsSnapshot = snapStub({ phase: 'loading' })
    const syncFromDisk = () => {
      const parsed = parseDefaults(readFileSync(file, 'utf8'))
      snap = snapStub({ phase: 'ready', value: parsed.value, revision: parsed.value.revision })
    }
    syncFromDisk()

    let refreshCalls = 0
    const decorated = new Map<string, CommandDecoration>()
    const ctx = makeFakeContext({
      commandUi: {
        register: () => () => {},
        decorate: (def) => { decorated.set(def.name, def); return () => {} },
      },
    })
    registerResearchCommands(ctx, {
      t: tZh,
      defaultsStore: defaultsStoreStub(
        () => snap,
        async () => {
          refreshCalls += 1
          syncFromDisk()
        },
      ),
      readLibrary: async () => ({ state: 'ok', entries: [] }),
      executeDefaultsCommand: async (_sid, line) => {
        const res = runDefaultsCommand({ cwd: ws, rawInput: line.replace(/^\/research-defaults\s+/, '') })
        if (res.kind !== 'success') return { ok: false, error: res.text }
        return { ok: true }
      },
      openHubTab: () => {},
    })

    // 1. BUG-629a：外部文件升版至 revision=2 & effort=deep，store 仍停留在 ready rev=1 时重开 popup 必须 refresh
    writeFileSync(file, JSON.stringify({
      schema: 1,
      revision: 2,
      updatedAt: '2026-12-05T00:01:00Z',
      effort: 'deep',
      output: { shape: 'full_report', audience: 'board' },
      source: { authority: 'primary', families: ['official'], recency: '12m' },
    }), 'utf8')

    const decUi = asPopupUi(decorated.get('research-defaults'))
    const opts = await decUi.options({ sessionId: S1 }, new AbortController().signal)
    assert.equal(refreshCalls, 1, 'BUG-629：ready 态打开 /research-defaults popup 也必须 refresh')
    assert.equal(opts.find(o => o.id === 'depth:deep')?.active, true, 'BUG-629：刷新后必须反映磁盘最新 effort=deep')

    // 2. BUG-628：选 output:one_page_memo 与 source:secondary 必须保留兄弟字段
    await decUi.onSelect({ id: 'output:one_page_memo', label: '一页备忘录' }, { sessionId: S1 })
    await new Promise(r => setTimeout(r, 15))
    const diskAfterOut = parseDefaults(readFileSync(file, 'utf8')).value
    assert.equal(diskAfterOut.output?.shape, 'one_page_memo')
    assert.equal(diskAfterOut.output?.audience, 'board', 'BUG-628：选 output:one_page_memo 不得抹掉 audience')

    await decUi.onSelect({ id: 'source:secondary', label: '二手来源' }, { sessionId: S1 })
    await new Promise(r => setTimeout(r, 15))
    const diskAfterSrc = parseDefaults(readFileSync(file, 'utf8')).value
    assert.equal(diskAfterSrc.source?.authority, 'secondary')
    assert.deepEqual(diskAfterSrc.source?.families, ['official'], 'BUG-628：选 source:secondary 不得抹掉 families')
    assert.equal(diskAfterSrc.source?.recency, '12m')

    // 3. BUG-629b：popup 打开后外部再次改写文件制造 revision 冲突，首击抛错同时自动 refresh，使紧随其后的重试一次成功
    const latestRev = diskAfterSrc.revision
    writeFileSync(file, JSON.stringify({
      ...JSON.parse(readFileSync(file, 'utf8')),
      revision: latestRev + 1,
      effort: 'quick',
    }), 'utf8')
    let firstErr: unknown = null
    try {
      await decUi.onSelect({ id: 'depth:standard', label: '标准档' }, { sessionId: S1 })
    } catch (err) {
      firstErr = err
    }
    assert.ok(firstErr !== null, '冲突时首击应显性报错')
    assert.equal(snap.revision, latestRev + 1, 'BUG-629：冲突失败后必须立即 refresh 更新 store revision')
    await decUi.onSelect({ id: 'depth:standard', label: '标准档' }, { sessionId: S1 })
    const finalDisk = parseDefaults(readFileSync(file, 'utf8')).value
    assert.equal(finalDisk.effort, 'standard', 'BUG-629：自动刷新 revision 后重试必须成功落盘')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-05：BUG-630——ResearchRefChip 与 openReference 硬编码 `drt_${slug}` 丢弃 archive/ / _abandoned/ 前缀。
test('BUG-630 research-triggers：点击归档/放弃态 @ 引用芯片透传完整 runDir 与含点号文件名', async () => {
  const React = await import('react')
  const { loadRtl } = await import('../client-dom-helpers.ts')
  const { ResearchRefChip } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/index.ts')
  type ResearchRefChipProps = Parameters<typeof ResearchRefChip>[0]
  const rtl = await loadRtl()
  const opened: Array<{ readonly sid: SessionId; readonly runDir: string; readonly cardFile: string }> = []
  let registeredSource: InputTriggerSource | null = null
  const ctx = makeFakeContext({
    inputTriggers: {
      registerSource: (src) => { registeredSource = src; return () => {} },
    },
  })
  try {
    registerResearchTriggers(ctx, {
      t: tZh,
      runSource: () => makeMaliciousRunSource({}).source,
      openEvidence: (sid, runDir, cardFile) => { opened.push({ sid, runDir, cardFile }) },
      openGraph: () => {},
    })
    const node = researchReferenceRule.match('见 @archive/drt_topic/evidence/ev-1.2.md', 0, EMPTY_TEXT_CTX)
    assert.ok(node !== undefined && node.id === 'researchRef', 'BUG-630：rules 必须命中 archive 下的含点号证据卡')
    const view = rtl.render(React.createElement(ResearchRefChip, {
      ...makeGlobalStandardProps(),
      ...makeSessionStandardProps(S1),
      node,
      raw: '@archive/drt_topic/evidence/ev-1.2.md',
      interactive: true,
      t: tZh,
      openEvidence: (sid, runDir, cardFile) => { opened.push({ sid, runDir, cardFile }) },
      openGraph: () => {},
    } satisfies ResearchRefChipProps))
    rtl.fireEvent.click(view.getByRole('button'))
    assert.deepEqual(opened[0], {
      sid: S1,
      runDir: 'archive/drt_topic',
      cardFile: 'ev-1.2.md',
    }, 'BUG-630：ResearchRefChip 点击必须保留 archive/ 前缀')

    assert.ok(registeredSource !== null)
    const activeSource: InputTriggerSource = registeredSource
    assert.ok(activeSource.openReference !== undefined)
    const handled = activeSource.openReference({ sessionId: S1 }, { ref: '@_abandoned/drt_topic/evidence/ev-1.2.md' })
    assert.equal(handled, true)
    assert.deepEqual(opened[1], {
      sid: S1,
      runDir: '_abandoned/drt_topic',
      cardFile: 'ev-1.2.md',
    }, 'BUG-630：openReference 必须保留 _abandoned/ 前缀')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-693——BUG-687 收窄 permission 为唯一 workspace-write 后，/ 菜单仍暴露失效的
// /permission 工程命令；红配方：去掉 candidates 中的 permission 过滤 → BUG-693 用例红。
test('BUG-693 registerResearchCommands：空查询与非空查询均过滤已收口单预设的 /permission 命令', async () => {
  const hostRows = [
    { name: 'file', label: '文件', description: 'Attach file' },
    { name: 'permission', label: '权限', description: 'Switch permission preset' },
    { name: 'model', label: '模型', description: 'Select model' },
    { name: 'research-defaults', label: 'research-defaults', description: 'Project research defaults' },
  ]
  const commandUi: NonNullable<FakeContextServices['commandUi']> & {
    candidates: NonNullable<NonNullable<FakeContextServices['commandUi']>['candidates']>
  } = {
    register: () => () => {},
    decorate: () => () => {},
    candidates: async (_session, req) => {
      const q = typeof req?.query === 'string' ? req.query.trim().toLowerCase() : ''
      if (q === '') return hostRows
      return hostRows.filter(r => r.name.includes(q))
    },
  }
  const ctx = makeFakeContext({ commandUi })
  registerResearchCommands(ctx, {
    t: tZh,
    defaultsStore: defaultsStoreStub(() => snapStub({ phase: 'ready', value: { schema: 1, revision: 1 }, revision: 1 })),
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: true }),
    openHubTab: () => {},
  })

  const emptyRows = await commandUi.candidates({ sessionId: S1 }, { query: '' })
  assert.equal(
    emptyRows.some(r => r.name === 'permission'),
    false,
    'BUG-693：空查询 / 菜单不得暴露失效的 /permission 工程命令',
  )
  assert.ok(emptyRows.some(r => r.name === 'research-defaults'), '不应误删正常研究命令')

  const permRows = await commandUi.candidates({ sessionId: S1 }, { query: 'perm' })
  assert.equal(
    permRows.some(r => r.name === 'permission'),
    false,
    'BUG-693：搜索 /perm 同样不得命中已隐藏的 /permission 命令',
  )
})

// 负例留证 2026-12-07：BUG-719——停留在 Research Hub 主面板时 sidebarRight.mounted 为 undefined，
// 导致 Primary+Shift+S/G 快捷键完全失效；红配方：去掉 resolveShortcutTargetSessionId 或 index.ts 里 backToChat() 先退 Hub → BUG-719 用例红。
test('BUG-719 research-shortcuts：Research Hub 打开期间仍识别保留会话并先经受保护 backToChat 再打开状态/图谱页签', async () => {
  const mod = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/research-shortcuts.ts')
  assert.equal(typeof mod.resolveShortcutTargetSessionId, 'function', 'BUG-719：必须导出 resolveShortcutTargetSessionId')

  const S_HUB_BG = SessionId('s-hub-bg')
  const S_FALLBACK = SessionId('s-fallback')
  const S_DELETED = SessionId('s-deleted')

  const sid = mod.resolveShortcutTargetSessionId({
    mountedSessionId: undefined,
    mainViewSessionId: S_HUB_BG,
    storedSessionId: S_FALLBACK,
    hasSession: id => id === S_HUB_BG || id === S_FALLBACK,
  })
  assert.equal(sid, S_HUB_BG, 'BUG-719：rightbar.mounted 为空（Hub 激活）时应回退解析 retained mainView 会话')

  const fallbackSid = mod.resolveShortcutTargetSessionId({
    mountedSessionId: undefined,
    mainViewSessionId: undefined,
    storedSessionId: S_FALLBACK,
    hasSession: id => id === S_FALLBACK,
  })
  assert.equal(fallbackSid, S_FALLBACK, '仅剩持久选中且存在于 byId 的会话时亦应命中')

  const missingSid = mod.resolveShortcutTargetSessionId({
    mountedSessionId: undefined,
    mainViewSessionId: undefined,
    storedSessionId: S_DELETED,
    hasSession: () => false,
  })
  assert.equal(missingSid, undefined, '无任何有效会话时返回 undefined 以阻塞状态/图谱快捷键')
})

// 负例留证 2026-12-07：BUG-722——/research-defaults 在研究默认含未知字段（unknown-keys 写锁）时仍展示写选项并直接向界面
// 抛出原始英文协议串 `error unknown-keys ...`；红配方：options 只传 snap.value 或 onSelect 裸抛 res.error → BUG-722 用例红。
test('BUG-722 registerResearchCommands：/research-defaults 感知写锁状态并提供直达配置面板恢复项，失败抛本地化错误', async () => {
  const mod = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts')
  assert.equal(typeof mod.formatDefaultsCommandError, 'function', 'BUG-722：必须导出 formatDefaultsCommandError')

  const decorated = new Map<string, CommandDecoration>()
  const openedTabs: HubTab[] = []
  const snap: DefaultsSnapshot = snapStub({
    phase: 'ready',
    value: { schema: 1, revision: 1 },
    problems: [],
    warnings: [{ field: 'rogueKey', code: 'unknown', detail: 'rogueKey' }],
    revision: 1,
  })
  const ctx = makeFakeContext({
    commandUi: {
      register: () => () => {},
      decorate: (d) => { decorated.set(d.name, d); return () => { decorated.delete(d.name) } },
    },
  })

  mod.registerResearchCommands(ctx, {
    t: tZh,
    defaultsStore: defaultsStoreStub(() => snap),
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: false, error: 'error unknown-keys rogueKey=unknown' }),
    openHubTab: (tab) => { openedTabs.push(tab) },
  })

  const ui = asPopupUi(decorated.get('research-defaults'))
  const lockedOpts = await ui.options({ sessionId: S_LOCKED }, new AbortController().signal)
  assert.ok(lockedOpts.some(o => o.id === 'action:open-config'), 'BUG-722：unknown-keys 写锁态必须提供前往默认配置面板的恢复选项')
  assert.ok(lockedOpts.some(o => o.id === 'reset:clear'), '写锁态应保留清除全部默认选项')
  assert.equal(lockedOpts.some(o => o.id.startsWith('depth:')), false, 'BUG-722：写锁态不得再列出点击必失败的 depth/output/source 写选项')

  await ui.onSelect({ id: 'action:open-config', label: '打开默认配置面板' }, { sessionId: S_LOCKED })
  assert.deepEqual(openedTabs, ['defaults'], '缺省 openDefaults 时选择前往默认配置面板应直接打开 Hub defaults 页签，不再错跳 methods')

  // 显式传 openDefaults 时，优先由 openDefaults 决策开题默认弹窗或 Hub defaults 页签
  const routedDefaults: SessionId[] = []
  openedTabs.length = 0
  decorated.clear()
  mod.registerResearchCommands(ctx, {
    t: tZh,
    defaultsStore: defaultsStoreStub(() => snap),
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: false, error: 'error unknown-keys rogueKey=unknown' }),
    openHubTab: (tab) => { openedTabs.push(tab) },
    openDefaults: (sid) => { routedDefaults.push(sid) },
  })
  await asPopupUi(decorated.get('research-defaults')).onSelect(
    { id: 'action:open-config', label: '打开默认配置面板' },
    { sessionId: S_LOCKED },
  )
  assert.deepEqual(routedDefaults, [S_LOCKED])
  assert.deepEqual(openedTabs, [])

  await assert.rejects(
    async () => { await ui.onSelect({ id: 'depth:deep', label: '深度档' }, { sessionId: S_LOCKED }) },
    (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err)
      return !/^error\s+unknown-keys/i.test(msg) && /未识别字段|rogueKey/.test(msg)
    },
    'BUG-722：命令写失败不得裸抛英文协议串 `error unknown-keys ...`',
  )
})

// 负例留证 2026-12-06：BUG-643 / BUG-647 / BUG-679 / BUG-700 — 空白会话归档消费、macOS Dead 键消费、/research-defaults 本地化检索与 Hub 双向切换。
test('BUG-643 / BUG-647 快捷键消费：空白会话先消费归档/重命名，macOS Web Option+Cmd+N Dead 键归研究侧', async () => {
  const { createDshClientBench } = await import('../dsh-client-bench-helpers.ts')
  const { registerResearchSidebar } = await import('../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts')
  const { RESEARCH_SIDEBAR_WORKSPACES_SLOT } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const mkRow = (id: string, code: string, modifiers: readonly ('alt' | 'meta' | 'shift')[]) => ({
    id: brandString<ShortcutCommand['id']>(id),
    label: id,
    aliases: [],
    binding: { code, modifiers: [...modifiers] },
    modified: false,
    issue: null,
    conflicts: [],
    keys: [],
    aria: id,
  })
  const rows = [mkRow('session.new', 'KeyN', ['alt', 'meta']), mkRow('session.rename', 'KeyG', ['alt', 'meta']), mkRow('session.archive', 'KeyA', ['alt', 'meta'])]
  const mkSess = (blank: boolean) => makeSessionListState({
    phase: 'ready',
    ids: [SessionId('s-main')],
    byId: { [SessionId('s-main')]: makeSessionSummary({ id: SessionId('s-main'), cwd: '/ws/a', blank, retainedBy: { mainView: 1 } }) },
    projectionsBySession: {},
  })

  const b1 = await createDshClientBench({ sessions: mkSess(true), shortcuts: rows })
  try {
    registerResearchSidebar(b1.ctx, {
      startResearch: () => {}, openSession: () => {}, openSessionFinal: () => {}, backToChat: () => true,
      renameSession: async () => {}, sendInstruction: async () => ({ ok: true }), chooseWorkspace: async () => {}, t: tZh,
    })
    await Promise.resolve()
    const ws1 = b1.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]?.inject?.() as {
      hooks: { archiveRequests: { getSnapshot(): number }; renameRequests: { getSnapshot(): number } }
    }
    assert.equal(b1.shortcuts?.fireKey('KeyA', ['alt', 'meta']), true)
    assert.equal(ws1.hooks.archiveRequests.getSnapshot(), 0)
    assert.equal(b1.shortcuts?.fireKey('KeyG', ['alt', 'meta']), true)
    assert.equal(ws1.hooks.renameRequests.getSnapshot(), 0)
  } finally { await b1.dispose() }

  const started: Array<string | undefined> = []
  const b2 = await createDshClientBench({ sessions: mkSess(false) })
  b2.provideShortcuts(rows, { runtime: 'web', platform: 'macos' })
  try {
    registerResearchSidebar(b2.ctx, {
      startResearch: (cwd) => { started.push(cwd) }, openSession: () => {}, openSessionFinal: () => {}, backToChat: () => true,
      renameSession: async () => {}, sendInstruction: async () => ({ ok: true }), chooseWorkspace: async () => {}, t: tZh,
    })
    await Promise.resolve()
    const ws2 = b2.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]?.inject?.() as {
      hooks: { selectedWorkspacePath: { set?(v: string): void } }
    }
    ws2.hooks.selectedWorkspacePath.set?.('/ws/target')
    assert.equal(b2.shortcuts?.fireKey('KeyN', ['meta', 'alt'], { composing: true }), true)
    assert.deepEqual(started, ['/ws/target'])
    assert.equal(b2.shortcuts?.fireKey('KeyN', ['shift'], { composing: true }), false)
  } finally { await b2.dispose() }
})

test('BUG-679 /research-defaults：非空查询按本地化显示标题与内部名均可检索命中', async () => {
  const { TextSearchIndex } = await import('@deepseek-ai/dsh-util-text-search')
  for (const [localeT, expectedLabel, queries] of [
    [tZh, '开题默认', ['开题', '默认', 'research-defaults']],
    [tEn, 'Kickoff defaults', ['kickoff', 'defaults', 'research-defaults']],
  ] as const) {
    const catalog = [{ name: 'compact', description: 'Compact history' }, { name: 'research-defaults', description: 'Manage project defaults' }]
    const commandUi = {
      decorate: () => () => {}, register: () => () => {},
      async candidates(_s: unknown, req?: { query?: string }) {
        return req?.query === '' ? catalog.map(c => ({ ...c, section: 'Commands' })) : new TextSearchIndex(catalog, item => ({ fuzzy: [item.name] })).search(req?.query ?? '')
      },
    }
    const fakeCtx = makeFakeContext({ commandUi })
    registerResearchCommands(fakeCtx, {
      t: makeTypedPackTranslator(localeT === tZh ? zh : en),
      defaultsStore: makeDefaultsStore({ getSnapshot: () => makeDefaultsSnapshot() }),
      readLibrary: async () => ({ state: 'absent' }),
      executeDefaultsCommand: async () => ({ ok: true }),
      openHubTab: () => {},
    })
    const emptyHit = (await commandUi.candidates({}, { query: '' })).find(r => r.name === 'research-defaults')
    assert.equal(typeof emptyHit === 'object' && emptyHit !== null ? Reflect.get(emptyHit, 'label') : undefined, expectedLabel)
    assert.equal(typeof emptyHit === 'object' && emptyHit !== null ? Reflect.get(emptyHit, 'section') : undefined, 'Commands')
    for (const q of queries) {
      const hit = (await commandUi.candidates({}, { query: q })).find(r => r.name === 'research-defaults')
      assert.equal(typeof hit === 'object' && hit !== null ? Reflect.get(hit, 'label') : undefined, expectedLabel)
      assert.equal(typeof hit === 'object' && hit !== null ? Reflect.get(hit, 'section') : undefined, undefined)
    }
    fakeCtx.disposeAll()
  }
})

test('BUG-700 createHubNavControl & index.ts：Primary+Shift+D 双向切换 Hub（受离场守卫），返回对话同步退出残留全屏右栏', async () => {
  const { createHubNavControl } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const hubPanelId = brandString<MainPanelId>('deep-research-hub')
  let activePanelId: MainPanelId | null = null
  let exitFsCalls = 0
  const nav = createHubNavControl(
    { selectPanel: (id) => { activePanelId = id }, panelInfo: { getSnapshot: () => ({ activePanelId }) } },
    hubPanelId,
    { onBackToChat: () => { exitFsCalls += 1 } },
  )
  nav.toggleHub(); assert.equal(activePanelId, 'deep-research-hub')
  nav.registerHubLeaveGuard(() => false); nav.toggleHub(); assert.equal(activePanelId, 'deep-research-hub')
  nav.registerHubLeaveGuard(() => true); nav.toggleHub(); assert.equal(activePanelId, null); assert.equal(exitFsCalls, 1)
  nav.openHub(); nav.closePanelUnchecked(); assert.equal(activePanelId, null); assert.equal(exitFsCalls, 2)
})

test('UX-17 registerResearchShortcuts × ShortcutRegistry：与 DSH session.toggleRead (Primary+Shift+KeyU) 共存零冲突并正常分发', async () => {
  const { ShortcutRegistry } = await import('../../../vendor/dsh/packages/client/shortcuts/src/client/registry.ts')
  for (const profile of ['web:macos', 'web:windows'] as const) {
    const [runtime, platform] = profile.split(':') as ['web', 'macos' | 'windows']
    const registry = new ShortcutRegistry(runtime, platform)
    registry.register({
      id: brandString<ShortcutCommand['id']>('session.toggleRead'),
      label: () => 'Toggle read',
      aliases: ['mark as read'],
      defaults: {
        'desktop:macos': { code: 'KeyU', modifiers: ['primary', 'shift'] },
        'desktop:windows': { code: 'KeyU', modifiers: ['primary', 'shift'] },
        'web:macos': { code: 'KeyU', modifiers: ['primary', 'shift'] },
        'web:windows': { code: 'KeyU', modifiers: ['primary', 'shift'] },
      },
      regions: ['page', 'editable'],
      modals: [],
      resolve: () => ({ status: 'handled', run: () => {} }),
    })
    let openedStatus = 0
    let openedGraph = 0
    let openedHub = 0
    const ctx = makeFakeContext({
      shortcuts: {
        register: cmd => registry.register(cmd),
      },
    })
    registerResearchShortcuts(ctx, {
      t: tZh,
      openStatus: () => { openedStatus += 1 },
      openGraph: () => { openedGraph += 1 },
      openHub: () => { openedHub += 1 },
      hasActiveSession: () => true,
    })
    const keyCtx: ShortcutContext = { region: 'page', modal: null, target: null }
    for (const key of ['KeyS', 'KeyG', 'KeyD'] as const) {
      let consumed = 0
      const hit = registry.dispatch({
        code: key,
        control: platform === 'windows',
        meta: platform === 'macos',
        shift: true,
        alt: false,
        repeat: false,
        defaultPrevented: false,
        composing: false,
      }, keyCtx, () => { consumed += 1 })
      assert.equal(hit.status, 'handled', `${profile} ${key} 应命中 handled`)
      assert.equal(consumed, 1)
    }
    assert.equal(openedStatus, 1, `${profile} Primary+Shift+KeyS 应打开状态`)
    assert.equal(openedGraph, 1, `${profile} Primary+Shift+KeyG 应打开图谱`)
    assert.equal(openedHub, 1, `${profile} Primary+Shift+KeyD 应打开工作台`)
    ctx.disposeAll()
  }
})
