// v61-final-html.spec.ts — V6.1 R2/R3：交付后补进 final/ 的 HTML 版要在终稿呈现；刷新语义两级。
//
// 负例留证 2026-12-10：终稿页签视图模型无 html 位（research 题 final-file-surfacing）——
// lead 手写 final/report-v1.html 完全不可见；在读用户对文件增补只得到一条不可懂的「重试」。
// 红配方：删 ResearchFinalTab 的 html 视图/工具栏入口；或把 refreshActionOf 改回「visible 一律 stale」。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { loadRtl, makeMaliciousRunSource } from '../client-dom-helpers.ts'

const stubAs = <T>(value: Partial<T>): T => value as T
const makeUiTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => interpolate(String(table[key]), params)
const tZh = makeUiTranslator(zh)
const { render, fireEvent, cleanup, act } = await loadRtl()

const HTML_TEXT = '<!doctype html><html><body><h1>可视化报告</h1><p>lead 手写 HTML 版</p></body></html>'

function makeRun() {
  return makeMaliciousRunSource({
    tree: {
      drt_demo: {
        final: {
          'v1.md': '# 审计源\n\n正文\n',
          'readable-v1.md': '# 读者版\n\n正文\n',
          'brief.json': JSON.stringify({
            schemaVersion: 1, title: 't',
            thesis: { headline: '一句话结论', verdict: 'supported' }, kpis: [],
            boundaries: { verifiedCount: 7, blindspots: [] },
          }),
          'report-v1.html': HTML_TEXT,
        },
      },
    },
  })
}

function tabInfo(fullscreen: boolean, address = 'dsh-resource://file/session/s1/drt_demo/final/readable-v1.md'): SidebarRightTabInfo {
  return stubAs<SidebarRightTabInfo>({
    sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen }),
    panel: stubAs<SidebarRightTabInfo['panel']>({ isFloating: false }),
    tab: stubAs<SidebarRightTabInfo['tab']>({
      navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address }),
      visible: true,
      actions: stubAs<SidebarRightTabInfo['tab']['actions']>({ openTab: () => {}, bindCommands: () => () => {} }),
    }),
  })
}

// 负例留证 2026-12-20：BUG-886——发现与读取 policy 用两套文件名语法，报告-v1.html / Report.HTML 可发现但读 invalid。
test('BUG-886 R1 盘面正本：artifactPolicyOf / readPolicyOf 接受非 ASCII 与大写 .html', async () => {
  const { artifactPolicyOf, isHtmlViewFileName } = await import('../../../packages/deep-research-pack/src/lib/run/artifact-read.ts')
  const { readPolicyOf } = await import('../../../packages/deep-research-pack/src/lib/run/run-context.ts')
  const { htmlViewNamesOf } = await import('../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.equal(isHtmlViewFileName('报告-v1.html'), true)
  assert.equal(isHtmlViewFileName('Report.HTML'), true)
  for (const name of ['报告-v1.html', 'Report.HTML']) {
    assert.deepEqual(artifactPolicyOf(`final/${name}`), { nonEmpty: true, json: false })
    assert.equal(readPolicyOf(`final/${name}`), 'eof', 'HTML 读全文不落 40 行截断')
    assert.ok(htmlViewNamesOf([name]).includes(name), '发现同一文件名')
  }
})

async function renderFinal(overrides: Record<string, unknown> = {}) {
  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const run = makeRun()
  const view = render(createElement(ResearchFinalTab, stubAs<Parameters<typeof ResearchFinalTab>[0]>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => tabInfo(false),
    runSource: () => run.source,
    ...overrides,
  })))
  for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise(r => setTimeout(r, 15)) })
  return { view, run }
}

test('V6.1 R2：final/ 有 html → 终稿工具栏出「HTML」入口；点击视图内嵌渲染（iframe sandbox，无脚本）', async () => {
  const { view } = await renderFinal()
  try {
    // SegmentedControl 选项不支持 testid（vendor 原语）——契约按工具栏文案断言
    const seg = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(seg !== undefined, 'V6.1：工具栏出「HTML」入口')
    fireEvent.click(seg)
    const frame = view.container.querySelector('iframe[data-testid="final-html-frame"]') as HTMLIFrameElement | null
    assert.ok(frame !== null, 'V6.1：HTML 视图 = 内嵌 iframe')
    assert.equal(frame.getAttribute('sandbox'), '', 'iframe 必须 sandbox（bundle 内容不执行脚本）')
    assert.ok((frame.getAttribute('srcdoc') ?? '').includes('可视化报告'), 'srcDoc 承载 lead 的 html 正文')
  } finally { cleanup() }
})

test('V6.1 R2：无 html 的终稿 → 不出「HTML」入口（不冒充）', async () => {
  const { makeMaliciousRunSource: mmrs } = await import('../client-dom-helpers.ts')
  const run = mmrs({ tree: { drt_demo: { final: { 'v1.md': '# v1\n\n正文\n', 'readable-v1.md': '# 读者版\n\n正文\n' } } } })
  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const view = render(createElement(ResearchFinalTab, stubAs<Parameters<typeof ResearchFinalTab>[0]>({
    sessionId: SessionId('s1'), t: tZh,
    useTabInfo: () => tabInfo(false, 'dsh-resource://file/session/s1/drt_demo/final/readable-v1.md'),
    runSource: () => run.source,
  })))
  try {
    for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise(r => setTimeout(r, 15)) })
    assert.equal(view.container.querySelector('[data-testid="final-html-seg"]'), null, '无 html 不得出 HTML 入口')
  } finally { cleanup() }
})

// 负例留证 2026-12-13：BUG-789——同源 `text/html` blob 经 `window.open(url)` 打开时继承 DSH Origin
// 且保留 opener；报告里的 `<script>` 可在宿主同源执行（Stored XSS / Reverse Tabnabbing）。
// 红配方：恢复 `window.open(URL.createObjectURL(new Blob([htmlView.text], { type: 'text/html' })))`
// 且不设 download → 下方「window.open 零调用」与 download 断言转红。
test('BUG-789：终稿 HTML 只走安全下载，不打开同源 blob 窗口', async () => {
  const blobs: Blob[] = []
  const prevCreate = URL.createObjectURL.bind(URL)
  const prevRevoke = URL.revokeObjectURL.bind(URL)
  const anchorProto = Object.getPrototypeOf(document.createElement('a')) as { click: () => void }
  const prevClick = anchorProto.click
  const prevOpen = window.open
  let opened = 0
  let downloaded: { href: string; download: string } | null = null
  URL.createObjectURL = (blob) => { blobs.push(blob as Blob); return 'blob:mock' }
  URL.revokeObjectURL = () => {}
  anchorProto.click = function clickProbe(this: HTMLAnchorElement) {
    downloaded = { href: this.href, download: this.download }
  }
  window.open = () => { opened += 1; return null }
  try {
    const { view } = await renderFinal({ sessionId: SessionId('s1') })
    const seg = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(seg !== undefined)
    fireEvent.click(seg)
    const btn = view.container.querySelector('[data-testid="final-html-download"]')
    assert.ok(btn !== null, 'HTML 视图提供安全下载')
    fireEvent.click(btn)
    assert.equal(opened, 0, '不得调用 window.open 打开同源 blob')
    assert.deepEqual(downloaded, { href: 'blob:mock', download: 'report-v1.html' }, '必须走 <a download>')
    assert.equal(blobs[0]?.type, 'text/html;charset=utf-8')
    const source = readFileSync(fileURLToPath(new URL('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx', import.meta.url)), 'utf8')
    assert.ok(!/window\.open\s*\(/.test(source), '终稿组件不得保留 window.open 出口')
    assert.match(source, /anchor\.download = /, '下载必须设置 download 文件名')
  } finally {
    URL.createObjectURL = prevCreate
    URL.revokeObjectURL = prevRevoke
    anchorProto.click = prevClick
    window.open = prevOpen
    cleanup()
  }
})

test('V6.1 R3 refreshActionOf：类型级变化自动 load（含在读）；内容级在读 → stale、不在读 → load', async () => {
  const { refreshActionOf } = await import('../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.equal(refreshActionOf({ typeChanged: true, contentChanged: false, visible: true }), 'load', '类型级：新增视图载体自动载入，不打断也不吞掉')
  assert.equal(refreshActionOf({ typeChanged: true, contentChanged: false, visible: false }), 'load')
  assert.equal(refreshActionOf({ typeChanged: false, contentChanged: true, visible: true }), 'stale', '内容修订在读 → stale 提示（用户继续读）')
  assert.equal(refreshActionOf({ typeChanged: false, contentChanged: true, visible: false }), 'load', '不在读 → 直接载入')
  assert.equal(refreshActionOf({ typeChanged: false, contentChanged: false, visible: true }), 'none')
})

test('V6.1 R3 changedWatchedNames：内容修订列出具体文件名（封顶 2 + 计数）', async () => {
  const { changedWatchedNames } = await import('../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.deepEqual(
    changedWatchedNames([{ name: 'final/v1.md', changed: true }, { name: 'final/brief.json', changed: false }]),
    ['final/v1.md'],
  )
  assert.deepEqual(
    changedWatchedNames([
      { name: 'final/v1.md', changed: true },
      { name: 'final/brief.json', changed: true },
      { name: 'final/report-v1.html', changed: true },
    ]),
    ['final/v1.md', 'final/brief.json', '＋1'],
    '封顶 2 个 + 计数',
  )
  assert.deepEqual(changedWatchedNames([]), [])
})

// 负例留证 2026-12-20：BUG-886——studioActive 分支只走 studio-shell proseContent，HTML view
// 的 `<iframe data-testid="final-html-frame">` 永远不可达（全屏/宽幕阅读无法呈现 HTML 版）。
test('BUG-886：全屏 Studio 下点击「HTML」视图仍渲染 final-html-frame', async () => {
  const { view } = await renderFinal({ useTabInfo: () => tabInfo(true) })
  try {
    const seg = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(seg !== undefined, '前置：工具栏有 HTML 入口')
    fireEvent.click(seg)
    const frame = view.container.querySelector('iframe[data-testid="final-html-frame"]') as HTMLIFrameElement | null
    assert.ok(frame !== null, 'Studio 中 HTML iframe 必须可达')
    assert.equal(view.container.querySelector('[data-testid="final-studio-shell"]') !== null, true, '仍在 Studio shell 内')
    assert.equal(frame.getAttribute('sandbox'), '', '仍 sandbox 禁脚本')
  } finally { cleanup() }
})

test('侧栏 HTML 视图不渲染目录按钮与 TOC 抽屉', async () => {
  const { view } = await renderFinal({ useTabInfo: () => tabInfo(false) })
  try {
    const seg = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(seg !== undefined)
    fireEvent.click(seg)
    assert.ok(view.container.querySelector('iframe[data-testid="final-html-frame"]') !== null)
    const tocBtn = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.getAttribute('aria-label') ?? '') === zh.finalTocToggle)
    assert.equal(tocBtn, undefined, 'HTML iframe 视图不应渲染目录切换按钮')
    assert.equal(view.container.querySelector('[data-testid="final-studio-toc"]'), null, 'HTML iframe 视图不应渲染目录抽屉')
  } finally { cleanup() }
})

// 负例留证 2026-12-20：BUG-886——brief-status 只用 htmlViews[0] 且 watchTargetOf 不传 htmlName，
// 选 v1 仍读 report-v2.html，监听还盯旧 md 路径；view='html' 时 watch target 必须按 version 选。
test('BUG-886：loadFinalBundleArtifacts 按 target 版本选 HTML 且 watch target= html', async () => {
  const { loadFinalBundleArtifacts } = await import('../../../packages/deep-research-pack/src/client/research-final/brief-status.ts')
  const { finalReadPlan } = await import('../../../packages/deep-research-pack/src/lib/run/final-target.ts')
  const run = makeMaliciousRunSource({ tree: { drt_demo: { final: {
    'v1.md': '# v1\n\n正文一\n',
    'v2.md': '# v2\n\n正文二\n',
    'report-v1.html': '<h1>v1</h1>',
    'report-v2.html': '<h1>v2</h1>',
  } } } })
  const plan = finalReadPlan('drt_demo/final/v1.md')
  assert.ok(plan !== null)
  const result = await loadFinalBundleArtifacts({
    runSource: run.source, plan, userSelectedView: true, currentView: 'html', signal: new AbortController().signal,
  })
  assert.ok(result.ok, 'load 必须成功')
  assert.equal(result.htmlName, 'final/report-v1.html', 'v1 target 要选 report-v1.html')
  assert.equal(result.primaryName, 'final/report-v1.html', 'view=html 的 watch target 必须是选中的 HTML')
  assert.equal(result.nextView, 'html')
})

// 负例留证 2026-12-22：BUG-1053 — ResearchFinalTab 切文档未重置 htmlViews/htmlView/setSigRef/staleFiles，
// 且 watchTargetOf 漏传 htmlName。
test('BUG-1053 ResearchFinalTab：从含 HTML 的 Run A 切到无 HTML 的 Run B 不残留 HTML 视图；watchTargetOf 命中 htmlName 且 doc-reset 清空残态', async () => {
  const { watchTargetOf } = await import('../../../packages/deep-research-pack/src/lib/run/final-target.ts')
  const { finalBundleReducer } = await import('../../../packages/deep-research-pack/src/client/research-final/final-bundle-state.ts')
  assert.equal(
    watchTargetOf({
      view: 'html',
      body: 'ok',
      reader: 'ok',
      brief: 'absent',
      audit: 'final/v1.md',
      readerName: 'final/readable-v1.md',
      briefName: null,
      htmlName: 'final/report-v1.html',
      draft: 'final.md',
    }),
    'final/report-v1.html',
    'BUG-1053：view=html 时 watchTargetOf 必须跟踪 htmlName',
  )
  const reset = finalBundleReducer({
    kind: 'ready',
    loadEpoch: 3,
    stale: true,
    staleFiles: ['final/report-v1.html'],
    data: {
      dir: 'drt_with_html',
      resolvedPath: 'drt_with_html/final/v1.md',
      availableVersions: [1],
      bodyState: 'ok',
      readerState: 'absent',
      briefState: 'absent',
      text: '# A',
      draftText: null,
      readerText: null,
      briefDoc: null,
      htmlViews: ['report-v1.html'],
      htmlView: { name: 'final/report-v1.html', text: HTML_TEXT },
      claimsSummary: {
        claimsState: 'absent', verdictsState: 'absent', rows: [],
        counts: { total: 0, supported: 0, partial: 0, unsupported: 0, insufficient: 0, unverified: 0, critical: 0 },
      },
      readerName: null,
      briefName: null,
      shownVersion: 1,
      fallback: false,
      versions: 1,
      reviewVerdict: 'absent',
      reviewDetail: null,
    },
  }, { kind: 'doc-reset' })
  assert.equal(reset.kind, 'loading', 'BUG-1053：doc-reset 必须离开 ready 并清空旧 htmlView/htmlViews/staleFiles')
  assert.equal(reset.loadEpoch, 4)

  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const run = makeMaliciousRunSource({
    tree: {
      drt_with_html: { final: { 'v1.md': '# A\n\n正文 A\n', 'readable-v1.md': '# 读者 A\n\nA\n', 'report-v1.html': HTML_TEXT } },
      drt_no_html: { final: { 'v1.md': '# B\n\n正文 B\n', 'readable-v1.md': '# 读者 B\n\nB\n' } },
    },
  })
  const makeProps = (address: string) => stubAs<Parameters<typeof ResearchFinalTab>[0]>({
    useTabInfo: () => tabInfo(false, address),
    sessionId: SessionId('s1'),
    t: tZh,
    follow: async function* () {},
    runSource: () => run.source,
  })
  const htmlTabOf = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
  const view = render(createElement(ResearchFinalTab, makeProps('dsh-resource://file/session/s1/drt_with_html/final/readable-v1.md')))
  try {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)) })
    assert.ok(htmlTabOf(view.container) !== undefined, 'Run A 含 HTML 视图入口')
    view.rerender(createElement(ResearchFinalTab, makeProps('dsh-resource://file/session/s1/drt_no_html/final/readable-v1.md')))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)) })
    assert.equal(htmlTabOf(view.container), undefined, 'BUG-1053：切到无 HTML 的 Run B 后不得残留 HTML 入口')
  } finally {
    cleanup()
  }
})
