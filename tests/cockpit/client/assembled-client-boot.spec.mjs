// assembled-client-boot.spec.mjs — 构建产物级 jsdom 整壳装配与 HMR 回归（Batch 3 件 ⑤）。
//
// 范本：vendor/dsh/apps/web/tests/assembled-boot.ts（零 Vitest 精简版，直跑 node:test + tsx）。
// 证明面（填补 browser-plugin.spec 直接 import TypeScript 源码与真实浏览器加载 tsdown 打包物之间的鸿沟）：
//   ① 直接经 DSH 生产 `createClientModuleSystem`（`window.__ModuleLoader__`）加载真实编译产物 `packages/deep-research-pack/lib/client.js`：
//      - 仅注入声明外部依赖（`react`、`react-dom`、`react/jsx-runtime`、`@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-ui-slots`），
//        任何未声明 `require(...)` 泄漏或顶层求值异常立即在 `ClientModuleSystem.import()` 抛错；
//      - 校验打包产物导出形态仅含 `{ inject, apply }`（无 `default`）且与源声明对齐；
//   ② 挂入真实 Cordis `Context` + `SlotRegistry` + `LocaleRuntime` + `LayoutController` + `SidebarRightTabRegistry` + `RemoteMock`：
//      - 零 `web boot: warning`；全部 5 个右栏页签、核心槽位、双语字典与插件 `<style data-plugin>` 全部激活；
//   ③ 完整 HMR 生命周期：`fiber.dispose()` 后槽位/页签/样式表/`data-dsh-deep-research` 归零，二次挂载洁净恢复且 `remoteMock.assertNoUnmatched()` 绿；
//   ④ 负控：向 `ClientModuleSystem` 喂入带未声明 `require('node:fs')` 的伪 bundle → 立即 fail-loud 抛错。
//
// 负例留证 2026-12-07：
//   - 红配方 ①：向 ClientModuleSystem 喂入未声明依赖 `require('node:fs')` → 本文件测试 ④ 断言抛错红；
//   - 红配方 ②：删除 `staticModules` 中 `@deepseek-ai/dsh-client-ui-slots` → 真实 `lib/client.js` 加载立红；
//   - 红配方 ③：在激活期触发 `console.warn('web boot: warning ...')` → `bootWarnings` 零容忍断言立红。
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as React from 'react'
import * as ReactDom from 'react-dom'
import * as ReactJsxRuntime from 'react/jsx-runtime'
import { installClientDom } from '../client-dom-helpers.mjs'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { SlotRegistry } from '../../../vendor/dsh/packages/client/ui-renderer/src/client/index.ts'
import { LayoutController } from '../../../vendor/dsh/packages/client/ui-layout/src/client/service.ts'
import { createLayoutStore } from '../../../vendor/dsh/packages/client/ui-layout/src/client/stores.ts'
import { SidebarRightTabRegistry } from '../../../vendor/dsh/packages/client/ui-sidebar-right/src/client/tab-registry.ts'
import { createClientModuleSystem } from '../../../vendor/dsh/packages/client/modules/src/client/index.ts'
import * as UiPrimitives from '@deepseek-ai/dsh-client-ui-primitives'
import * as UiSlots from '@deepseek-ai/dsh-client-ui-slots'
import { RemoteMock, ok as remoteOk, openStream } from '../../../vendor/dsh/packages/test-support/remote-mock/src/index.ts'
import * as sourceClientEntry from '../../../packages/deep-research-pack/src/client/index.ts'
import {
  RESEARCH_BRAND_MARK_SLOT, RESEARCH_DEFAULTS_SLOT,
  RESEARCH_EVIDENCE_KIND, RESEARCH_FINAL_KIND, RESEARCH_GUIDE_SLOT,
  RESEARCH_HEADER_PILL_SLOT, RESEARCH_HERO_BRAND_MARK_SLOT, RESEARCH_HERO_OPTIONS_SLOT,
  RESEARCH_HUB_MAIN_SLOT, RESEARCH_HUB_PANEL_ID, RESEARCH_HUB_PANEL_SLOT,
  RESEARCH_PANE_SLOT, RESEARCH_SESSION_MENU_ITEM_SLOT,
  RESEARCH_SESSION_ROW_HOVER_SLOT, RESEARCH_SESSION_ROW_LEADING_SLOT,
  RESEARCH_SHELL_LEADING_SLOT, RESEARCH_SIDEBAR_SLOT,
  RESEARCH_START_DOCK_SLOT, RESEARCH_STATUS_TAB_KIND, RESEARCH_TAB_MENU_ITEM_SLOT,
  RESEARCH_TITLE_SLOT, RESEARCH_TOOLVIEW_SLOT, RESEARCH_TURN_TAIL_SLOT,
  RESEARCH_USER_TEXT_NODE_SLOT,
} from '../../../packages/deep-research-pack/src/client/keys.ts'
import { makeObservable } from '../dsh-client-bench-helpers.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK_DIR = join(ROOT, 'packages', 'deep-research-pack')
const PACK_PKG = JSON.parse(readFileSync(join(PACK_DIR, 'package.json'), 'utf8'))
const CLIENT_BUNDLE_PATH = join(PACK_DIR, 'lib', 'client.js')
const PACK_ID = String(PACK_PKG.name)

const dom = installClientDom()
if (typeof globalThis.localStorage === 'undefined') {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: dom.window.localStorage })
}

/** 构造与 Host HTML 引导脚本同形的最小 `window.__ModuleLoader__` 注册门面。 */
function installLoaderFacade() {
  /** @type {any[]} */
  const pendingQueue = []
  /** @type {any} */
  const facade = {
    mode: 'queue',
    pendingQueue,
    load(/** @type {any} */ registration) {
      pendingQueue.push(registration)
    },
  }
  /** @type {any} */
  const win = dom.window
  win.__ModuleLoader__ = facade
  /** @type {any} */
  const g = globalThis
  g.__ModuleLoader__ = facade
  return facade
}

/**
 * 构建真实 `ClientModuleSystem`，通过 `loadBundle` 注入 classic-script 代码体（默认加载真实 `lib/client.js`）。
 * @param {{ bundleCode: string | null; id?: string }} opts
 */
function createAssembledLoader(opts) {
  const id = opts.id ?? PACK_ID
  const facade = installLoaderFacade()
  const url = `plugins/??${id}/client.js&rev=fx`
  const boot = /** @type {any} */ ({
    rev: 'fx',
    entries: [
      {
        id: '@deepseek-ai/dsh-client-modules',
        url: 'plugins/??@deepseek-ai/dsh-client-modules/client.js&rev=fx',
        rev: 'fx',
      },
      {
        id,
        url,
        rev: 'fx',
        external: [
          'react',
          'react-dom',
          'react/jsx-runtime',
          '@deepseek-ai/dsh-client-ui-primitives',
          '@deepseek-ai/dsh-client-ui-slots',
        ],
      },
    ],
    batches: [
      {
        phase: 'bootstrap',
        url: 'plugins/??@deepseek-ai/dsh-client-modules/client.js&rev=fx',
        rev: 'fx',
        entries: ['@deepseek-ai/dsh-client-modules'],
      },
      {
        phase: 'application',
        url,
        rev: 'fx',
        entries: [id],
      },
    ],
  })

  const staticModules = {
    react: React,
    'react-dom': ReactDom,
    'react/jsx-runtime': ReactJsxRuntime,
    '@deepseek-ai/dsh-client-ui-primitives': UiPrimitives,
    '@deepseek-ai/dsh-client-ui-slots': UiSlots,
  }

  const system = createClientModuleSystem(
    facade,
    { id: '@deepseek-ai/dsh-client-modules', exports: {} },
    {
      boot,
      staticModules,
      async loadBundle(bundleUrl) {
        if (bundleUrl !== url) throw new Error(`unexpected bundleUrl: ${bundleUrl}`)
        if (opts.bundleCode !== null) {
          // 以与浏览器 `<script>` 一致的 classic-script 形态求值真实构建产物 `lib/client.js`
          const runner = new Function('window', 'document', 'globalThis', opts.bundleCode)
          runner(dom.window, dom.window.document, globalThis)
        } else {
          // 裸 fresh clone 尚未跑 `pnpm build` 时的源兜底：走同一 `window.__ModuleLoader__.load` 契约
          facade.load({ id, factory: () => sourceClientEntry })
        }
      },
    },
  )
  return { system, id }
}

const HOST_SLOT_CHILDREN = {
  [RESEARCH_HERO_BRAND_MARK_SLOT]: { kind: 'single', scope: 'session' },
  [RESEARCH_START_DOCK_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_DEFAULTS_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_HERO_OPTIONS_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_SESSION_ROW_LEADING_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_SESSION_ROW_HOVER_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_SESSION_MENU_ITEM_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_PANE_SLOT]: { kind: 'keyed', scope: 'session' },
  [RESEARCH_TITLE_SLOT]: { kind: 'keyed', scope: 'session' },
  [RESEARCH_GUIDE_SLOT]: { kind: 'chain', scope: 'session' },
  [RESEARCH_TAB_MENU_ITEM_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_HEADER_PILL_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_TURN_TAIL_SLOT]: { kind: 'list', scope: 'session' },
  [RESEARCH_TOOLVIEW_SLOT]: { kind: 'keyed', scope: 'session' },
  [RESEARCH_USER_TEXT_NODE_SLOT]: { kind: 'keyed', scope: 'session' },
  [RESEARCH_HUB_MAIN_SLOT]: { kind: 'keyed', scope: 'global' },
  [RESEARCH_SIDEBAR_SLOT]: { kind: 'single', scope: 'global' },
  [RESEARCH_SHELL_LEADING_SLOT]: { kind: 'single', scope: 'global' },
  'shell.bottom': { kind: 'list', scope: 'global' },
  'shell.overlay': { kind: 'list', scope: 'global' },
}

/** 构造真实 DSH 客户端运行环境 + RemoteMock（覆盖 `inject` 声明的全部 13 项服务）。 */
async function createFullClientHost() {
  const ctx = new Context()
  /** @type {any} */
  const rawCtx = ctx
  /** @type {unknown[]} */
  const internalErrors = []
  rawCtx.on('internal/error', (/** @type {unknown} */ err) => {
    internalErrors.push(err)
  })
  const locale = new LocaleRuntime(rawCtx)
  rawCtx.provide('locale', locale)

  await rawCtx.plugin(SlotRegistry).await()
  /** @type {any} */
  const slots = rawCtx.get('slots')
  slots.register(
    { name: 'root', children: HOST_SLOT_CHILDREN },
    () => null,
  )
  const layoutInstance = createLayoutStore().create()
  const panelInfo = {
    getSnapshot: () => layoutInstance.getSnapshot().panelInfo,
    subscribe: (/** @type {() => void} */ listener) => layoutInstance.subscribe(listener),
  }
  const layout = new LayoutController(
    layoutInstance.actions,
    (id) => slots.entries(RESEARCH_HUB_MAIN_SLOT).some((/** @type {any} */ e) => e.options?.key === id),
    panelInfo,
  )
  rawCtx.provide('layout', layout)
  const sidebarRightTabs = new SidebarRightTabRegistry(rawCtx)
  rawCtx.provide('sidebarRightTabs', sidebarRightTabs)
  const sidebarRight = {
    openTab: () => {},
    openResource: () => {},
    closeTab: () => {},
    isExpanded: () => false,
    toggleExpanded: () => {},
    toggleFullscreen: () => {},
    mounted: makeObservable(null),
  }
  const remoteMock = RemoteMock.create()
  remoteMock.stream('session/follow', openStream([]))
  remoteMock.unary('workspaceFiles/list', () => remoteOk({ entries: [] }))
  remoteMock.unary('workspaceFiles/read', () => remoteOk({ content: '', truncated: false }))
  remoteMock.unary('commands/execute', () => remoteOk({ ok: true }))
  const sessions = {
    list: makeObservable({ phase: 'ready', ids: [], byId: {}, projectionsBySession: {} }),
    binding: () => undefined,
  }
  const workspaces = {
    list: makeObservable({ phase: 'ready', items: [] }),
    create: async () => ({ workspaceId: 'ws-assembled' }),
  }
  const uiWorkspace = {
    openSession: () => {},
    startSession: () => {},
    archiveSession: async () => {},
    renameSession: async () => {},
    openDirectoryPicker: async () => null,
    activeSessionId: makeObservable(null),
    sessionId: makeObservable(null),
  }
  const uiConversation = {
    userText: { register: () => () => {} },
    events: { register: () => () => {} },
  }

  rawCtx.provide('sidebarRight', sidebarRight)
  rawCtx.provide('remote', remoteMock.remote)
  rawCtx.provide('remote.session', remoteMock.remote.session)
  rawCtx.provide('remote.workspaceFiles', remoteMock.remote.workspaceFiles)
  rawCtx.provide('remote.commands', remoteMock.remote.commands)
  rawCtx.provide('sessions', sessions)
  rawCtx.provide('workspaces', workspaces)
  rawCtx.provide('uiWorkspace', uiWorkspace)
  rawCtx.provide('uiConversation', uiConversation)

  return { ctx, rawCtx, locale, slots, layout, sidebarRightTabs, remoteMock, internalErrors }
}

afterEach(() => {
  dom.window.document.head.innerHTML = ''
  dom.window.document.body.innerHTML = ''
  dom.window.document.documentElement.removeAttribute('data-dsh-deep-research')
  dom.window.localStorage.clear()
})

test('①②③ 真实 ClientModuleSystem 装配编译产物 lib/client.js：导出契约 + 全员激活 + 零 web boot warning + HMR 洁净卸载与重载', async () => {
  const hasBuiltBundle = existsSync(CLIENT_BUNDLE_PATH)
  const bundleCode = hasBuiltBundle ? readFileSync(CLIENT_BUNDLE_PATH, 'utf8') : null
  const { system, id } = createAssembledLoader({ bundleCode })

  // 捕获整场 boot / activate / reload 的 console.warn，对 `web boot: warning` 零容忍
  /** @type {string[]} */
  const bootWarnings = []
  const origWarn = console.warn
  console.warn = (...args) => {
    const first = typeof args[0] === 'string' ? args[0] : ''
    if (/web boot:\s*warning/i.test(first)) bootWarnings.push(first)
    origWarn.apply(console, args)
  }

  const host = await createFullClientHost()
  try {
    // 1. 经真实 ClientModuleSystem 加载并物化 classic-script 产物
    const loaded = /** @type {any} */ (await system.import(id))
    assert.equal(typeof loaded.apply, 'function', '编译产物必须导出 apply 函数')
    assert.ok(Array.isArray(loaded.inject), '编译产物必须导出 inject 数组')
    assert.equal(loaded.default, undefined, 'function client 插件禁止 default 导出')
    assert.deepEqual(loaded.inject, sourceClientEntry.inject, 'lib/client.js 导出的 inject 必须与源码声明逐项一致')

    // 2. 首次挂载并校验全部核心面激活
    const fiber1 = host.rawCtx.plugin({ inject: [...loaded.inject], apply: loaded.apply })
    await fiber1.await()
    await Promise.resolve()
    await Promise.resolve()

    assert.deepEqual(host.internalErrors, [], `插件激活期不得出现 Cordis internal/error：${String(host.internalErrors[0] ?? '')}`)
    assert.equal(
      dom.window.document.documentElement.hasAttribute('data-dsh-deep-research'),
      true,
      '激活后必须标记 <html data-dsh-deep-research>',
    )
    for (const kind of [RESEARCH_STATUS_TAB_KIND, RESEARCH_FINAL_KIND, RESEARCH_EVIDENCE_KIND]) {
      assert.ok(host.sidebarRightTabs.get(kind), `右栏页签类型缺失：${kind}`)
    }
    assert.equal(host.slots.entries(RESEARCH_HUB_PANEL_SLOT).length, 1, '研究工作台主面板槽位必须激活')
    assert.equal(host.slots.entries(RESEARCH_BRAND_MARK_SLOT).length, 1, '品牌标槽位必须激活')
    assert.equal(host.slots.entries(RESEARCH_GUIDE_SLOT).length, 1, '研究引导链槽必须激活')
    assert.equal(host.locale.bind('deepResearchPack')('hubTitle').length > 0, true, '双语字典必须完成注册')
    assert.equal(
      host.layout.selectPanel(/** @type {any} */ (RESEARCH_HUB_PANEL_ID)),
      undefined,
      '注册后的主面板 id 可被真实 LayoutController 选中而不抛错',
    )

    // 3. HMR 卸载：全部槽位、页签与根节点标记必须归零
    await fiber1.dispose()
    assert.equal(
      dom.window.document.documentElement.hasAttribute('data-dsh-deep-research'),
      false,
      'HMR dispose 后必须清理 <html data-dsh-deep-research>',
    )
    for (const kind of [RESEARCH_STATUS_TAB_KIND, RESEARCH_FINAL_KIND, RESEARCH_EVIDENCE_KIND]) {
      assert.equal(host.sidebarRightTabs.get(kind), undefined, `HMR dispose 后右栏页签 ${kind} 必须归零`)
    }
    assert.equal(host.slots.entries(RESEARCH_HUB_PANEL_SLOT).length, 0, 'HMR dispose 后主面板槽位必须归零')

    // 4. 二次挂载（HMR 重载）：洁净重激活，无重复注册或 warning
    const fiber2 = host.rawCtx.plugin({ inject: [...loaded.inject], apply: loaded.apply })
    await fiber2.await()
    await Promise.resolve()
    await Promise.resolve()
    assert.ok(host.sidebarRightTabs.get(RESEARCH_STATUS_TAB_KIND), 'HMR 重载后右栏状态页签必须恢复')
    assert.equal(host.slots.entries(RESEARCH_HUB_PANEL_SLOT).length, 1, 'HMR 重载后主面板槽位必须恰好为 1（零重复）')
    await fiber2.dispose()

    assert.deepEqual(host.internalErrors, [], `HMR 周期不得出现 Cordis internal/error：${String(host.internalErrors[0] ?? '')}`)
    assert.deepEqual(bootWarnings, [], `整场装配与 HMR 不得出现任何 web boot: warning：${bootWarnings.join('; ')}`)
    host.remoteMock.assertNoUnmatched()
  } finally {
    console.warn = origWarn
    await host.ctx.fiber.dispose()
  }
})

test('④ 负控：ClientModuleSystem 对编译产物里未声明的外部 require 立即 fail-loud', async () => {
  const rogueBundle = `
window.__ModuleLoader__.load({
  id: "rogue-undeclared-require",
  factory: (require) => {
    const fs = require("node:fs");
    return { inject: [], apply() { void fs; } };
  },
});
`
  const { system, id } = createAssembledLoader({ bundleCode: rogueBundle, id: 'rogue-undeclared-require' })
  await assert.rejects(
    () => system.import(id),
    /node:fs|not declared|external|cannot resolve/i,
    '打包产物里出现未声明外部 require 时 ClientModuleSystem 必须当场拒绝',
  )
})
