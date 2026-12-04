// research-commands-shortcuts.spec.mjs — R2.2 Composer `/` 命令、`@` 研究引用与全局快捷键直测回归。
import test from 'node:test'
import assert from 'node:assert/strict'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.mjs'
import { registerResearchCommands } from '../../../packages/deep-research-pack/src/client/research-commands.ts'
import { registerResearchShortcuts } from '../../../packages/deep-research-pack/src/client/research-shortcuts.ts'
import { registerResearchTriggers, researchReferenceRule } from '../../../packages/deep-research-pack/src/client/research-triggers.tsx'
import { bindingIssue, isWebBindingAllowed, normalizeBinding } from '../../../vendor/dsh/packages/client/shortcuts/src/protocol.ts'

const tZh = makeTranslator(zh)
const tEn = makeTranslator(en)

function makeFakeContext(services) {
  const disposers = []
  return {
    get: (name) => services[name],
    inject: (names, cb) => {
      const scoped = {
        ...services,
        effect: (fn) => {
          const d = fn()
          if (typeof d === 'function') disposers.push(d)
        },
      }
      if (names.every((n) => services[n] !== undefined)) cb(scoped)
    },
    disposeAll: () => { for (const d of disposers) d() },
  }
}

test('registerResearchCommands：注册 /research-defaults 装饰 + /lens /method /hub 命令并执行闭环', async () => {
  const registered = new Map()
  const decorated = new Map()
  const executed = []
  const openedHub = []
  const ctx = makeFakeContext({
    commandUi: {
      register: (c) => { registered.set(c.name, c); return () => { registered.delete(c.name) } },
      decorate: (d) => { decorated.set(d.name, d); return () => { decorated.delete(d.name) } },
    },
  })

  registerResearchCommands(ctx, {
    t: tZh,
    defaultsStore: {
      getSnapshot: () => ({ phase: 'ready', value: { effort: 'standard' }, revision: 2 }),
      refresh: async () => {},
    },
    readLibrary: async () => ({ state: 'ok', entries: [{ name: '我的尽调法', summary: '先查招股书' }] }),
    executeDefaultsCommand: async (sid, line) => { executed.push([sid, line]); return { ok: true } },
    openHubTab: (tab) => { openedHub.push(tab) },
  })

  assert.ok(decorated.has('research-defaults'), '应装饰 Host /research-defaults')
  assert.deepEqual([...registered.keys()].sort(), ['hub', 'lens', 'method'])

  // 验 /research-defaults popupSelect 选项与执行
  const defSpec = decorated.get('research-defaults').ui
  const defOpts = await defSpec.options({ sessionId: 's1' }, new AbortController().signal)
  assert.ok(defOpts.some((o) => o.id === 'depth:standard' && o.active === true))
  await defSpec.onSelect({ id: 'depth:deep', label: '深度档' }, { sessionId: 's1' })
  assert.deepEqual(executed, [['s1', '/research-defaults set {"patch":{"effort":"deep"},"expectedRevision":2}']])

  // 验 /lens 含 8 条内置透镜
  const lensOpts = await registered.get('lens').ui.options({ sessionId: 's1' }, new AbortController().signal)
  assert.equal(lensOpts.length, 8)
  assert.ok(lensOpts.some((o) => o.id === 'adversarial'))

  // 验 /method 含工作区自定义 + 内置打法
  const methodOpts = await registered.get('method').ui.options({ sessionId: 's1' }, new AbortController().signal)
  assert.ok(methodOpts.some((o) => o.id === 'custom:我的尽调法'))
  assert.ok(methodOpts.some((o) => o.id === 'builtin:事实核查'))

  // 验 /hub action
  registered.get('hub').ui.run({ sessionId: 's1' })
  assert.deepEqual(openedHub, ['runs'])

  ctx.disposeAll()
  assert.equal(registered.size, 0)
  assert.equal(decorated.size, 0)
})

test('registerResearchShortcuts：三条快捷键全部通过 DSH 真实协议校验（含 web:macos/windows 白名单）', () => {
  const shortcuts = []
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
      const [runtime, platform] = profile.split(':')
      const normalized = normalizeBinding(rawBinding, platform)
      assert.equal(bindingIssue(normalized, runtime, platform), null, `${cmd.id} (${profile}) 不得命中保留键`)
      if (runtime === 'web') {
        assert.equal(isWebBindingAllowed(normalized, platform), true, `${cmd.id} (${profile}) 必须通过 Web 白名单`)
      }
    }
  }

  // 无会话时 status/graph 阻塞，hub 仍可开
  assert.equal(shortcuts[0].resolve({}).status, 'blocked')
  assert.equal(shortcuts[1].resolve({}).status, 'blocked')
  const hubRes = shortcuts[2].resolve({})
  assert.equal(hubRes.status, 'handled')
  hubRes.run()
  assert.equal(hubOpened, 1)

  active = true
  shortcuts[0].resolve({}).run()
  shortcuts[1].resolve({}).run()
  assert.equal(statusOpened, 1)
  assert.equal(graphOpened, 1)
})

test('registerResearchTriggers / researchReferenceRule：@ 补全证据卡与计划节点并直达预览', async () => {
  const sources = []
  const openedEv = []
  const openedGraph = []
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
  const src = sources[0]
  const cands = await src.candidates({ sessionId: 's1' }, { query: '', position: 'inline', drilled: false, signal: new AbortController().signal })
  assert.ok(cands.some((c) => c.label === 'sec-10k.md'), '应列出合法证据卡')
  assert.ok(!cands.some((c) => c.label === '_failed.md'), '不得列出 _failed.md')
  assert.ok(cands.some((c) => c.label === 'W1'), '应列出活跃计划节点')

  const evCand = cands.find((c) => c.label === 'sec-10k.md')
  const picked = src.onPick({ candidate: evCand })
  assert.equal(picked.insert.ref, '@drt_alpha/evidence/sec-10k.md')
  assert.equal(src.openReference({ sessionId: 's1' }, { ref: picked.insert.ref, appearance: 'file' }), true)
  assert.deepEqual(openedEv, [['s1', 'drt_alpha', 'sec-10k.md']])

  assert.equal(src.openReference({ sessionId: 's1' }, { ref: '@drt_alpha/W1', appearance: 'file' }), true)
  assert.deepEqual(openedGraph, ['W1'], 'BUG-479：点击计划节点 @ 引用必须向 openGraph 透传 nodeId')
  assert.equal(src.openReference({ sessionId: 's1' }, { ref: '@drt_alpha/N2.1', appearance: 'file' }), true)
  assert.deepEqual(openedGraph, ['W1', 'N2.1'], 'BUG-577：点击 N 系列计划节点 @ 引用同样直达 openGraph')
  const nRule = researchReferenceRule.match('核对 @drt_alpha/N2.1 的依赖', 0)
  assert.equal(nRule?.data.kind, 'plan_node')
  assert.equal(nRule?.data.nodeId, 'N2.1')

  const node = researchReferenceRule.match('请复核 @drt_alpha/evidence/sec-10k.md 的口径', 0)
  assert.equal(node?.id, 'researchRef')
  assert.equal(node?.data.cardName, 'sec-10k.md')
})

// 负例留证 2026-11-28：BUG-470——冷会话未预热时 phase='loading'，/research-defaults 弹窗全标「自动」；
// 且 Host 返回 kind='error' 时 executeDefaultsCommand 吞错不抛出。
// 红配方：去掉 options() 里的 loading 预热 refresh → 本例红（refreshCalls=0、active 全错）。
test('BUG-470 registerResearchCommands：冷会话打开 /research-defaults 自动 refresh 并正确高亮 active，失败不静默', async () => {
  const decorated = new Map()
  let snap = { phase: 'loading', value: { revision: 0 }, revision: 0 }
  let refreshCalls = 0
  const ctx = makeFakeContext({
    commandUi: {
      register: () => () => {},
      decorate: (d) => { decorated.set(d.name, d); return () => { decorated.delete(d.name) } },
    },
  })

  registerResearchCommands(ctx, {
    t: tZh,
    defaultsStore: {
      getSnapshot: () => snap,
      refresh: async () => {
        refreshCalls += 1
        snap = { phase: 'ready', value: { effort: 'deep', revision: 4 }, revision: 4 }
      },
    },
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: false, error: 'error stale revision=5' }),
    openHubTab: () => {},
  })

  const defSpec = decorated.get('research-defaults').ui
  const opts = await defSpec.options({ sessionId: 's-cold' }, new AbortController().signal)
  assert.equal(refreshCalls, 1, '冷会话首次打开弹窗应先 refresh')
  assert.ok(opts.some((o) => o.id === 'depth:deep' && o.active === true), 'refresh 后应高亮磁盘当前档位')

  await assert.rejects(
    () => defSpec.onSelect({ id: 'depth:quick', label: '快速档' }, { sessionId: 's-cold' }),
    /stale/,
    '命令返回失败时 onSelect 必须显性抛错不静默',
  )
})

test('registerResearchCommands：英文界面 /method 弹窗内置打法本地化无中文残留', async () => {
  const registered = new Map()
  const ctx = makeFakeContext({
    commandUi: {
      register: (d) => { registered.set(d.name, d); return () => { registered.delete(d.name) } },
      decorate: () => () => {},
    },
  })
  registerResearchCommands(ctx, {
    t: tEn,
    defaultsStore: { getSnapshot: () => ({ phase: 'ready', value: {}, revision: 0 }), refresh: async () => {} },
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: true }),
    openHubTab: () => {},
  })
  const opts = await registered.get('method').ui.options({ sessionId: 's1' }, new AbortController().signal)
  const builtinOpts = opts.filter((o) => o.id.startsWith('builtin:'))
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
    let registeredSource = null
    const locale = new LocaleRuntime(ctx)
    locale.setLanguage?.('zh-CN')
    ctx.provide('locale', locale)
    ctx.provide('inputTriggers', {
      registerSource: (src) => { registeredSource = src; return () => { registeredSource = null } },
    })
    ctx.provide('sessions', {
      subagentAddress: () => undefined,
      binding: () => ({ session: { getSnapshot: () => ({ openState: 'open' }) } }),
      using: async (_id, _opts, fn) => await fn({ binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } }),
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
      defaultsStore: { getSnapshot: () => ({ phase: 'ready', value: {}, revision: 1 }), refresh: async () => {} },
      readLibrary: async () => ({ state: 'absent' }),
      executeDefaultsCommand: async () => ({ ok: true }),
      openHubTab: () => {},
    })
    await Promise.resolve()

    const session = { sessionId: 's1' }
    const zhRows = await registeredSource.candidates(session, { query: '', position: 'leading', signal: new AbortController().signal })
    const zhDef = zhRows.find((r) => r.name === 'research-defaults')
    assert.ok(zhDef, 'BUG-553：中文 slash 菜单必须包含 research-defaults 候选')
    assert.equal(zhDef.label, zh.cmdDefaultsLabel, 'BUG-553：中文斜杠菜单应显示本地化名称')
    assert.equal(zhDef.description, zh.cmdDefaultsDesc, 'BUG-553：中文斜杠菜单不得出现中英混拼 /')

    curT = tEn
    const enRows = await registeredSource.candidates(session, { query: '', position: 'leading', signal: new AbortController().signal })
    const enDef = enRows.find((r) => r.name === 'research-defaults')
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
  const registered = new Map()
  const decorated = new Map()
  const appended = []
  let activeT = tZh
  const ctx = makeFakeContext({
    commandUi: {
      register: (def) => { registered.set(def.name, def); return () => {} },
      decorate: (def) => { decorated.set(def.name, def); return () => {} },
    },
    sessions: {
      binding: (sid) => ({ session: { id: sid } }),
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
    defaultsStore: {
      getSnapshot: () => ({ phase: 'ready', value: { effort: 'deep' }, revision: 2 }),
      refresh: async () => {},
    },
    readLibrary: async () => ({ state: 'ok', entries: [] }),
    executeDefaultsCommand: async () => ({ ok: true }),
    openHubTab: () => {},
  })

  const zhDefaults = await decorated.get('research-defaults').ui.options({ sessionId: 's1' }, new AbortController().signal)
  const zhSourceAuto = zhDefaults.find((o) => o.id === 'source:auto')
  assert.ok(zhSourceAuto, 'BUG-559：/research-defaults 必须包含 source:auto 选项')
  assert.equal(zhSourceAuto.active, true, 'source.authority 未设时 source:auto 应标记 active')
  for (const opt of zhDefaults) {
    assert.ok(opt.detail && opt.detail.length > 0, `${opt.id} detail 不能为空`)
    assert.doesNotMatch(opt.detail, /effort:|shape:|^(?:primary|secondary|any)$/, `BUG-560：中文 detail 不得硬编码英文：${opt.id}=${opt.detail}`)
  }

  activeT = tEn
  const enDefaults = await decorated.get('research-defaults').ui.options({ sessionId: 's1' }, new AbortController().signal)
  for (const opt of enDefaults) {
    assert.doesNotMatch(opt.detail ?? '', /[\u4e00-\u9fa5]/, `BUG-560：英文 detail 不得残留中文：${opt.id}=${opt.detail}`)
    const zhMatch = zhDefaults.find((z) => z.id === opt.id)
    assert.notEqual(opt.detail, zhMatch?.detail, `BUG-560：${opt.id} 的中英文 detail 必须分别本地化`)
  }

  const enMethodCmd = registered.get('method')
  const enMethodOpts = await enMethodCmd.ui.options({ sessionId: 's1' }, new AbortController().signal)
  const landscapeOpt = enMethodOpts.find((o) => o.id === 'builtin:领域地图')
  assert.ok(landscapeOpt, 'builtin 选项应保留 canonical option.id')
  assert.notEqual(landscapeOpt.label, '领域地图', '英文 locale 下展示 label 应为英文')
  enMethodCmd.ui.onSelect(landscapeOpt, { sessionId: 's1' })
  await new Promise((resolve) => setTimeout(resolve, 25))
  assert.equal(appended.length, 1)
  assert.match(appended[0].text, /领域地图/, 'BUG-561：/method 写入草稿指令必须引用 canonical 名称「领域地图」而非翻译后 label')
  assert.doesNotMatch(appended[0].text, new RegExp(landscapeOpt.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'BUG-561：不得把翻译显示名写进规范方法名')
})
