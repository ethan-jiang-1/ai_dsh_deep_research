// research-commands-shortcuts.spec.mjs — R2.2 Composer `/` 命令、`@` 研究引用与全局快捷键直测回归。
import test from 'node:test'
import assert from 'node:assert/strict'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.mjs'
import { registerResearchCommands } from '../../../packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts'
import { registerResearchShortcuts } from '../../../packages/deep-research-pack/src/client/start-and-chrome/research-shortcuts.ts'
import { registerResearchTriggers, researchReferenceRule } from '../../../packages/deep-research-pack/src/client/start-and-chrome/research-triggers.tsx'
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
    /已在别处修改|stale/,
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
      defaultsStore: { getSnapshot: () => ({ phase: 'ready', value: { schema: 1, revision: 1 }, revision: 1 }), refresh: async () => {} },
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

// 负例留证 2026-12-05：BUG-628 / BUG-629——/research-defaults 的 onSelect 忽略现值兄弟字段，
// 且 popup 在 ready 态从不 refresh，失败后也不刷新 revision 导致持续 409 冲突。
test('BUG-628 & BUG-629 registerResearchCommands：切 output/source 保留兄弟字段；ready 态重开与冲突失败后自动 refresh', async () => {
  const { mkdtempSync, rmSync, writeFileSync, readFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { runDefaultsCommand } = await import('../../../packages/deep-research-pack/src/defaults/command.ts')
  const { parseDefaults } = await import('../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts')

  const ws = mkdtempSync(join(tmpdir(), 'dr-cmd-628-629-'))
  const file = join(ws, 'research-defaults.json')
  try {
    writeFileSync(file, JSON.stringify({
      schema: 1,
      revision: 1,
      updatedAt: '2026-12-05T00:00:00Z',
      effort: 'quick',
      output: { shape: 'full_report', audience: 'board' },
      source: { authority: 'primary', families: ['official'], recency: '12m' },
    }), 'utf8')

    let snap = { phase: 'loading', error: null }
    const syncFromDisk = () => {
      const parsed = parseDefaults(readFileSync(file, 'utf8'))
      snap = { phase: 'ready', value: parsed.value, revision: parsed.value.revision }
    }
    syncFromDisk()

    let refreshCalls = 0
    const decorated = new Map()
    const ctx = makeFakeContext({
      commandUi: {
        register: () => () => {},
        decorate: (def) => { decorated.set(def.name, def); return () => {} },
      },
    })
    registerResearchCommands(ctx, {
      t: tZh,
      defaultsStore: {
        getSnapshot: () => snap,
        refresh: async () => {
          refreshCalls += 1
          syncFromDisk()
        },
      },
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

    const dec = decorated.get('research-defaults')
    const opts = await dec.ui.options({ sessionId: 's1' }, new AbortController().signal)
    assert.equal(refreshCalls, 1, 'BUG-629：ready 态打开 /research-defaults popup 也必须 refresh')
    assert.equal(opts.find((o) => o.id === 'depth:deep')?.active, true, 'BUG-629：刷新后必须反映磁盘最新 effort=deep')

    // 2. BUG-628：选 output:one_page_memo 与 source:secondary 必须保留兄弟字段
    await dec.ui.onSelect({ id: 'output:one_page_memo' }, { sessionId: 's1' })
    await new Promise((r) => setTimeout(r, 15))
    const diskAfterOut = parseDefaults(readFileSync(file, 'utf8')).value
    assert.equal(diskAfterOut.output?.shape, 'one_page_memo')
    assert.equal(diskAfterOut.output?.audience, 'board', 'BUG-628：选 output:one_page_memo 不得抹掉 audience')

    await dec.ui.onSelect({ id: 'source:secondary' }, { sessionId: 's1' })
    await new Promise((r) => setTimeout(r, 15))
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
    let firstErr = null
    try {
      await dec.ui.onSelect({ id: 'depth:standard' }, { sessionId: 's1' })
    } catch (err) {
      firstErr = err
    }
    assert.ok(firstErr !== null, '冲突时首击应显性报错')
    assert.equal(snap.revision, latestRev + 1, 'BUG-629：冲突失败后必须立即 refresh 更新 store revision')
    await dec.ui.onSelect({ id: 'depth:standard' }, { sessionId: 's1' })
    const finalDisk = parseDefaults(readFileSync(file, 'utf8')).value
    assert.equal(finalDisk.effort, 'standard', 'BUG-629：自动刷新 revision 后重试必须成功落盘')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-05：BUG-630——ResearchRefChip 与 openReference 硬编码 `drt_${slug}` 丢弃 archive/ / _abandoned/ 前缀。
test('BUG-630 research-triggers：点击归档/放弃态 @ 引用芯片透传完整 runDir 与含点号文件名', async () => {
  const React = await import('react')
  const { loadRtl } = await import('../client-dom-helpers.mjs')
  const { ResearchRefChip } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/research-triggers.tsx')
  const rtl = await loadRtl()
  const opened = []
  let registeredSource = null
  const ctx = makeFakeContext({
    inputTriggers: {
      registerSource: (src) => { registeredSource = src; return () => {} },
    },
  })
  try {
    registerResearchTriggers(ctx, {
      t: tZh,
      runSource: () => makeMaliciousRunSource({}),
      openEvidence: (sid, runDir, cardFile) => opened.push({ sid, runDir, cardFile }),
      openGraph: () => {},
    })
    const node = researchReferenceRule.match('见 @archive/drt_topic/evidence/ev-1.2.md', 0)
    assert.ok(node, 'BUG-630：rules 必须命中 archive 下的含点号证据卡')
    const view = rtl.render(React.createElement(ResearchRefChip, {
      node,
      raw: '@archive/drt_topic/evidence/ev-1.2.md',
      interactive: true,
      sessionId: 's1',
      openEvidence: (sid, runDir, cardFile) => opened.push({ sid, runDir, cardFile }),
      openGraph: () => {},
    }))
    rtl.fireEvent.click(view.getByRole('button'))
    assert.deepEqual(opened[0], {
      sid: 's1',
      runDir: 'archive/drt_topic',
      cardFile: 'ev-1.2.md',
    }, 'BUG-630：ResearchRefChip 点击必须保留 archive/ 前缀')

    const handled = registeredSource.openReference({ sessionId: 's1' }, { ref: '@_abandoned/drt_topic/evidence/ev-1.2.md' })
    assert.equal(handled, true)
    assert.deepEqual(opened[1], {
      sid: 's1',
      runDir: '_abandoned/drt_topic',
      cardFile: 'ev-1.2.md',
    }, 'BUG-630：openReference 必须保留 _abandoned/ 前缀')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-693——BUG-687 收窄 permission 为唯一 workspace-write 后，/ 菜单仍暴露失效的 /permission 工程命令；红配方：去掉 candidates 中的 permission 过滤 → BUG-693 用例红。
test('BUG-693 registerResearchCommands：空查询与非空查询均过滤已收口单预设的 /permission 命令', async () => {
  const hostRows = [
    { name: 'file', label: '文件', description: 'Attach file' },
    { name: 'permission', label: '权限', description: 'Switch permission preset' },
    { name: 'model', label: '模型', description: 'Select model' },
    { name: 'research-defaults', label: 'research-defaults', description: 'Project research defaults' },
  ]
  const commandUi = {
    register: () => () => {},
    decorate: () => () => {},
    candidates: async (_session, req) => {
      const q = typeof req?.query === 'string' ? req.query.trim().toLowerCase() : ''
      if (q === '') return hostRows
      return hostRows.filter((r) => r.name.includes(q))
    },
  }
  const ctx = makeFakeContext({ commandUi })
  registerResearchCommands(/** @type {any} */ (ctx), {
    t: tZh,
    defaultsStore: /** @type {any} */ ({ getSnapshot: () => ({ phase: 'ready', value: { schema: 1, revision: 1 }, revision: 1 }), refresh: async () => {} }),
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: true }),
    openHubTab: () => {},
  })

  const emptyRows = await commandUi.candidates({ sessionId: 's1' }, { query: '' })
  assert.equal(
    emptyRows.some((r) => r.name === 'permission'),
    false,
    'BUG-693：空查询 / 菜单不得暴露失效的 /permission 工程命令',
  )
  assert.ok(emptyRows.some((r) => r.name === 'research-defaults'), '不应误删正常研究命令')

  const permRows = await commandUi.candidates({ sessionId: 's1' }, { query: 'perm' })
  assert.equal(
    permRows.some((r) => r.name === 'permission'),
    false,
    'BUG-693：搜索 /perm 同样不得命中已隐藏的 /permission 命令',
  )
})

// 负例留证 2026-12-07：BUG-719——停留在 Research Hub 主面板时 sidebarRight.mounted 为 undefined，导致 Primary+Shift+U/G 快捷键完全失效；红配方：去掉 resolveShortcutTargetSessionId 或 index.ts 里 backToChat() 先退 Hub → BUG-719 用例红。
test('BUG-719 research-shortcuts：Research Hub 打开期间仍识别保留会话并先经受保护 backToChat 再打开状态/图谱页签', async () => {
  const mod = /** @type {any} */ (await import('../../../packages/deep-research-pack/src/client/start-and-chrome/research-shortcuts.ts'))
  assert.equal(typeof mod.resolveShortcutTargetSessionId, 'function', 'BUG-719：必须导出 resolveShortcutTargetSessionId')

  const sid = mod.resolveShortcutTargetSessionId({
    mountedSessionId: undefined,
    mainViewSessionId: 's-hub-bg',
    storedSessionId: 's-fallback',
    hasSession: (id) => id === 's-hub-bg' || id === 's-fallback',
  })
  assert.equal(sid, 's-hub-bg', 'BUG-719：rightbar.mounted 为空（Hub 激活）时应回退解析 retained mainView 会话')

  const fallbackSid = mod.resolveShortcutTargetSessionId({
    mountedSessionId: undefined,
    mainViewSessionId: undefined,
    storedSessionId: 's-fallback',
    hasSession: (id) => id === 's-fallback',
  })
  assert.equal(fallbackSid, 's-fallback', '仅剩持久选中且存在于 byId 的会话时亦应命中')

  const missingSid = mod.resolveShortcutTargetSessionId({
    mountedSessionId: undefined,
    mainViewSessionId: undefined,
    storedSessionId: 's-deleted',
    hasSession: () => false,
  })
  assert.equal(missingSid, undefined, '无任何有效会话时返回 undefined 以阻塞状态/图谱快捷键')
})

// 负例留证 2026-12-07：BUG-722——/research-defaults 在研究默认含未知字段（unknown-keys 写锁）时仍展示写选项并直接向界面抛出原始英文协议串 `error unknown-keys ...`；红配方：options 只传 snap.value 或 onSelect 裸抛 res.error → BUG-722 用例红。
test('BUG-722 registerResearchCommands：/research-defaults 感知写锁状态并提供直达配置面板恢复项，失败抛本地化错误', async () => {
  const mod = /** @type {any} */ (await import('../../../packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts'))
  assert.equal(typeof mod.formatDefaultsCommandError, 'function', 'BUG-722：必须导出 formatDefaultsCommandError')

  const decorated = new Map()
  const openedTabs = []
  let snap = {
    phase: 'ready',
    value: { schema: 1, revision: 1 },
    problems: [],
    warnings: [{ field: 'rogueKey', code: 'unknown', detail: 'rogueKey' }],
    revision: 1,
  }
  const ctx = makeFakeContext({
    commandUi: {
      register: () => () => {},
      decorate: (d) => { decorated.set(d.name, d); return () => { decorated.delete(d.name) } },
    },
  })

  mod.registerResearchCommands(ctx, {
    t: tZh,
    defaultsStore: { getSnapshot: () => snap, refresh: async () => {} },
    readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async () => ({ ok: false, error: 'error unknown-keys rogueKey=unknown' }),
    openHubTab: (tab) => { openedTabs.push(tab) },
  })

  const ui = decorated.get('research-defaults').ui
  const lockedOpts = await ui.options({ sessionId: 's-locked' }, new AbortController().signal)
  assert.ok(lockedOpts.some((o) => o.id === 'action:open-config'), 'BUG-722：unknown-keys 写锁态必须提供前往默认配置面板的恢复选项')
  assert.ok(lockedOpts.some((o) => o.id === 'reset:clear'), '写锁态应保留清除全部默认选项')
  assert.equal(lockedOpts.some((o) => o.id.startsWith('depth:')), false, 'BUG-722：写锁态不得再列出点击必失败的 depth/output/source 写选项')

  await ui.onSelect({ id: 'action:open-config', label: '打开默认配置面板' }, { sessionId: 's-locked' })
  assert.deepEqual(openedTabs, ['methods'], '选择前往默认配置面板应直接打开 Hub methods 页签')

  await assert.rejects(
    () => ui.onSelect({ id: 'depth:deep', label: '深度档' }, { sessionId: 's-locked' }),
    (err) => {
      const msg = err instanceof Error ? err.message : String(err)
      return !/^error\s+unknown-keys/i.test(msg) && /未识别字段|rogueKey/.test(msg)
    },
    'BUG-722：命令写失败不得裸抛英文协议串 `error unknown-keys ...`',
  )
})
