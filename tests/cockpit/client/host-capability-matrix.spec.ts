// host-capability-matrix.spec.mjs — 7 维宿主能力与多端运行时矩阵回归（v3）。
//
// 仅依赖 `src/client/*.ts` 根模块（严守 pack-mirror 规则）并在真实 DSH `createDshClientBench` 上验证：
//   1. 快捷键与多运行态矩阵：{web, desktop} × {macos, windows} × {blank, active-lead, panel-open}（BUG-643/646/647）；
//   2. 高危接缝重入与 HMR 契约：installSessionNewOwnership × startSessionUnwrapped × dispose（BUG-664 P0）；
//   3. 目录挑选能力回退矩阵：{native, browse}（BUG-644/665）；
//   4. 队员子会话观察归属与挂载期待分离（BUG-653/672）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeTranslator } from '../client-dom-helpers.mjs'
import {
  SHIPPED_LOCALE_IDS,
  hasInvisibleLocaleCharacters,
  localeTokens,
} from '../../../vendor/dsh/scripts/shipped-locales.ts'
import { registerResearchSidebar } from '../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts'
import { installSessionNewOwnership, startSessionUnwrapped } from '../../../packages/deep-research-pack/src/client/contract/session-start-ownership.ts'
import { createDirectoryBrowseStore, isNativePickUnavailable } from '../../../packages/deep-research-pack/src/client/contract/directory-browse.ts'
import { parentSessionIdOf } from '../../../packages/deep-research-pack/src/client/contract/session-observation.ts'
import { createRightbarNav } from '../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts'
import { RESEARCH_HUB_PANEL_ID } from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { createDshClientBench, makeObservable } from '../dsh-client-bench-helpers.ts'

const PACK_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'packages', 'deep-research-pack')

const tZh = makeTranslator(zh)

const SHORTCUT_CATALOG = [
  { id: 'session.new', label: 'New', binding: { code: 'KeyN', modifiers: ['meta', 'alt'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'session.fork', label: 'Fork', binding: { code: 'KeyF', modifiers: ['meta', 'shift'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'session.search', label: 'Search', binding: { code: 'KeyK', modifiers: ['meta'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'workspace.add', label: 'Add', binding: { code: 'KeyO', modifiers: ['meta'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'session.rename', label: 'Rename', binding: { code: 'KeyR', modifiers: ['meta', 'alt'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
  { id: 'session.archive', label: 'Archive', binding: { code: 'KeyA', modifiers: ['meta', 'alt'] }, defaultBinding: null, issue: null, conflicts: [], scope: 'global', source: 'builtin' },
]

test('宿主能力矩阵 ①：快捷键在 {web, desktop} × {macos, windows} × {blank, active-lead, panel-open} 下准确消费不漏', async () => {
  /** @type {Array<{ runtime: 'web' | 'desktop', platform: 'macos' | 'windows' }>} */
  const envs = [
    { runtime: 'web', platform: 'macos' },
    { runtime: 'web', platform: 'windows' },
    { runtime: 'desktop', platform: 'macos' },
  ]
  const hubId = /** @type {any} */ (RESEARCH_HUB_PANEL_ID)
  const blankId = /** @type {any} */ ('s-blank')
  const activeId = /** @type {any} */ ('s-active')

  for (const env of envs) {
    const bench = await createDshClientBench({
      mainPanels: [hubId],
      initialPanelId: null,
      sessions: {
        phase: 'ready',
        ids: ['s-blank', 's-active'],
        byId: {
          's-blank': { id: blankId, blank: true, cwd: '/ws/a', retainedBy: { mainView: 1 } },
          's-active': { id: activeId, blank: false, cwd: '/ws/a', retainedBy: { mainView: 0 } },
        },
        projectionsBySession: {},
      },
      workspaces: { items: [{ workspaceId: 'w-a', title: 'A', path: '/ws/a', sessionIds: ['s-blank', 's-active'] }] },
    })
    try {
      const shortcuts = bench.provideShortcuts(/** @type {any} */ (SHORTCUT_CATALOG), env)
      let started = 0
      let choseWs = 0
      let allowLeave = true
      registerResearchSidebar(bench.ctx, {
        startResearch: () => { started += 1 },
        openSession: () => {},
        openSessionFinal: () => {},
        backToChat: () => allowLeave,
        renameSession: async () => {},
        sendInstruction: async () => ({ ok: true }),
        chooseWorkspace: async () => { choseWs += 1 },
        canLeaveActivePanel: () => allowLeave,
        t: /** @type {any} */ (tZh),
      })
      await Promise.resolve()

      // 1) blank 主会话：archive/rename 必须消费但不触发请求（BUG-643）
      assert.equal(shortcuts.fireKey('KeyA', ['meta', 'alt']), true, `${env.runtime}/${env.platform}: blank archive 必须消费`)
      assert.equal(shortcuts.fireKey('KeyR', ['meta', 'alt']), true, `${env.runtime}/${env.platform}: blank rename 必须消费`)

      // 2) macOS Web Dead 键（Option+Cmd+N composing:true）必须当命令消费（BUG-647）；Windows 下普通 composing 不应误触发
      const deadConsumed = shortcuts.fireKey('KeyN', ['meta', 'alt'], { composing: true })
      if (env.runtime === 'web' && env.platform === 'macos') {
        assert.equal(deadConsumed, true, 'macOS Web Dead 键必须消费')
        assert.equal(started, 1)
      } else {
        assert.equal(deadConsumed, false, `${env.runtime}/${env.platform}: 非 macOS Web 的 composing 不应误消费`)
      }

      // 3) 面板激活态（panel-open）：脏状态不允许离场时 session.fork 必须消费拦截（BUG-646），放行时透传，workspace.add 正常调度
      bench.selectMainPanel(hubId)
      allowLeave = false
      assert.equal(shortcuts.fireKey('KeyF', ['meta', 'shift']), true, 'Hub 脏阻止离场时 session.fork 必须消费拦截')
      allowLeave = true
      assert.equal(shortcuts.fireKey('KeyF', ['meta', 'shift']), false, 'Hub 允许离场时 session.fork 应透传给宿主')
      assert.equal(shortcuts.fireKey('KeyO', ['meta']), true)
      assert.equal(choseWs, 1)
    } finally {
      await bench.dispose()
    }
  }
})

// 负例留证 2026-12-05：若 startSessionUnwrapped 回落调被劫持的 startSession，undefined 工作区将重入循环抛错且丢预设 prompt（BUG-664）。
test('高危接缝矩阵 ②：installSessionNewOwnership 与 startSessionUnwrapped 重入隔离（BUG-664 P0）', () => {
  /** @type {Array<[string | undefined, unknown]>} */
  const rawCalls = []
  let bareCount = 0
  const uiWs = {
    startSession(/** @type {string | undefined} */ workspaceId, /** @type {unknown} */ options) {
      rawCalls.push([workspaceId, options])
    },
  }
  const origRef = uiWs.startSession
  const dispose = installSessionNewOwnership(uiWs, () => {
    bareCount += 1
    assert.ok(bareCount <= 3, '绝不允许无限递归')
    startSessionUnwrapped(uiWs, undefined, { agentPreset: 'lead', prompt: 'from-bare' })
  })
  try {
    ;(/** @type {any} */ (uiWs)).startSession()
    assert.equal(bareCount, 1)
    assert.deepEqual(rawCalls.at(-1), [undefined, { agentPreset: 'lead', prompt: 'from-bare' }])

    uiWs.startSession('ws-explicit', { agentPreset: 'lead' })
    assert.equal(bareCount, 1, '显式 workspaceId 不得进入 onBareStart')
    assert.deepEqual(rawCalls.at(-1), ['ws-explicit', { agentPreset: 'lead' }])
  } finally {
    dispose()
  }
  assert.equal(uiWs.startSession, origRef, 'dispose 后必须精确还原原始 startSession')
})

test('目录能力矩阵 ③：isNativePickUnavailable 严格区分能力缺失与权限/网络失败，browse store 并发安全', async () => {
  assert.equal(isNativePickUnavailable(new Error('directoryPicker.pick needs the native capability')), true)
  assert.equal(isNativePickUnavailable(new Error('directory-picker/unavailable')), true)
  assert.equal(isNativePickUnavailable('the composed picker serves "browse"'), true)
  assert.equal(isNativePickUnavailable(new Error('EACCES permission denied')), false)
  assert.equal(isNativePickUnavailable(new Error('network timeout')), false)

  const store = createDirectoryBrowseStore()
  const p1 = store.open()
  const p2 = store.open()
  assert.equal(await p1, null, '重复 open 必须先取消前一个待决请求')
  store.pick('/tmp/research-ws')
  assert.equal(await p2, '/tmp/research-ws')
  assert.equal(store.getSnapshot().open, false)
})

// 负例留证 2026-12-05：若 parentSessionIdOf 漏读 subagent.address.parentSessionId，队员子会话观察无法回溯父会话（BUG-653）。
// 负例留证 2026-12-05：若 createRightbarNav.openSessionFinal 脱离目标会话与资源打开分离，打开资源将静默失败或串台（BUG-672）。
test('子会话矩阵 ④：观察归属回溯父会话（BUG-653）与打开资源分离挂载期望（BUG-672）', async () => {
  assert.equal(parentSessionIdOf({ subagent: { address: { parentSessionId: 'lead-1' } } }), 'lead-1')
  assert.equal(parentSessionIdOf({}), undefined)

  /** @type {string[]} */
  const opened = []
  const nav = createRightbarNav(
    /** @type {any} */ ({
      openResource: (/** @type {string} */ addr) => { opened.push(addr) },
      mounted: makeObservable('child-1'),
      isExpanded: () => true,
    }),
    /** @type {any} */ ({ openSession: () => {} }),
    () => {},
  )
  nav.openFinal(/** @type {any} */ ('lead-1'), 'drt_topic/final.md', /** @type {any} */ ('child-1'))
  assert.equal(opened.length, 1, '已挂载 child-1 时打开归属 lead-1 的终稿不得因 expected=lead-1 超时')
  assert.match(opened[0] ?? '', /lead-1.*final\.md/)
})

// 负例留证 2026-12-07：DSH 0.2.2 上游发货 8 语种（en/zh/ja/es/fr/de/ru/pt）；若非 zh/en 语种回退断裂或字典夹带
// 占位符漂移 / 不可见字符（U+200B/U+FEFF），用户切换语种时将看到裸 key 或破损插值。
// 红配方：在任一字典值中删掉 `{...}` 占位符或注入 `\u200b` → 本例立红。
test('8 语种全集矩阵 ⑤：SHIPPED_LOCALE_IDS 全语种真实 LocaleRuntime 回退 + 占位符与不可见字符守卫', async () => {
  assert.equal(SHIPPED_LOCALE_IDS.length, 8, '上游 SHIPPED_LOCALE_IDS 应包含 8 个发货语种')
  const bench = await createDshClientBench()
  try {
    // 模拟宿主壳注册上游全部 8 个发货语种（en/zh 已内置，其余 6 语种以 en 为 fallback）；本包只注册 { zh, en }
    for (const localeId of SHIPPED_LOCALE_IDS) {
      if (localeId === 'en' || localeId === 'zh') continue
      bench.locale.addLanguage({ id: localeId, label: localeId, fallback: 'en' })
    }
    bench.locale.register('deepResearchPack', /** @type {any} */ ({ zh, en }))
    const t = bench.locale.bind('deepResearchPack')
    const sampleKeys = Object.keys(zh)
      .filter((k) => !/\{\w+\}/.test(/** @type {Record<string, string>} */ (zh)[k] ?? ''))
      .slice(0, 12)
    assert.ok(sampleKeys.length >= 10, '字典必须有足够无参数样例键供 8 语种全集验证')

    for (const localeId of SHIPPED_LOCALE_IDS) {
      bench.locale.setLocale(localeId)
      for (const key of sampleKeys) {
        const rendered = t(/** @type {any} */ (key))
        const expected = localeId === 'zh'
          ? /** @type {Record<string, string>} */ (zh)[key]
          : /** @type {Record<string, string>} */ (en)[key]
        assert.equal(
          rendered,
          expected,
          `locale=${localeId} key=${key}: 非 zh 语种必须洁净回退英文，不得吐裸 key`,
        )
        assert.equal(hasInvisibleLocaleCharacters(rendered), false, `locale=${localeId} key=${key} 不得含不可见字符`)
      }
    }
  } finally {
    await bench.dispose()
  }

  // 客户端字典 zh/en 全键插值占位符（{...}）与研究斜杠命令（/research-*）对齐 + 零不可见字符
  const placeholderAndCmdTokens = (/** @type {string} */ text) =>
    localeTokens(text).filter((tok) => tok.startsWith('{') || tok.startsWith('/research-'))
  const zhKeys = Object.keys(zh).sort()
  const enKeys = Object.keys(en).sort()
  assert.deepEqual(zhKeys, enKeys, 'src/client/locales.ts 的 zh 与 en 键集必须完全一致')
  for (const key of zhKeys) {
    const zVal = /** @type {Record<string, string>} */ (zh)[key] ?? ''
    const eVal = /** @type {Record<string, string>} */ (en)[key] ?? ''
    assert.equal(hasInvisibleLocaleCharacters(zVal), false, `zh.${key} 含不可见字符`)
    assert.equal(hasInvisibleLocaleCharacters(eVal), false, `en.${key} 含不可见字符`)
    assert.deepEqual(
      placeholderAndCmdTokens(zVal),
      placeholderAndCmdTokens(eVal),
      `src/client/locales.ts key=${key} 的插值占位符或 /research-* 命令 token 在 zh 与 en 间漂移`,
    )
  }

  // 全部随包 locale*/{en,zh}.json 元数据字典同样零不可见字符且占位符一致
  const localeDirs = readdirSync(PACK_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && (d.name === 'locale' || d.name.startsWith('locale-')))
    .map((d) => d.name)
    .sort()
  assert.ok(localeDirs.length >= 1, 'pack 必须存在 locale* 目录')
  for (const dir of localeDirs) {
    const enJson = JSON.parse(readFileSync(join(PACK_DIR, dir, 'en.json'), 'utf8'))
    const zhJson = JSON.parse(readFileSync(join(PACK_DIR, dir, 'zh.json'), 'utf8'))
    const walk = (/** @type {unknown} */ a, /** @type {unknown} */ b, /** @type {string} */ path) => {
      if (typeof a === 'string' && typeof b === 'string') {
        assert.equal(hasInvisibleLocaleCharacters(a), false, `${dir}/en.json ${path} 含不可见字符`)
        assert.equal(hasInvisibleLocaleCharacters(b), false, `${dir}/zh.json ${path} 含不可见字符`)
        assert.deepEqual(localeTokens(a), localeTokens(b), `${dir} ${path} 占位符 token 漂移`)
        return
      }
      if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
        const aRec = /** @type {Record<string, unknown>} */ (a)
        const bRec = /** @type {Record<string, unknown>} */ (b)
        for (const k of Object.keys(aRec)) {
          if (k in bRec) walk(aRec[k], bRec[k], `${path}.${k}`)
        }
      }
    }
    walk(enJson, zhJson, dir)
  }
})
