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

test('V6.1 R1 盘面正本：artifactPolicyOf 的 final/*.html 登记在场（防回退；验证 the world）', () => {
  const text = readFileSync(fileURLToPath(new URL('../../../packages/deep-research-pack/src/lib/run/artifact-read.ts', import.meta.url)), 'utf8')
  assert.ok(
    text.includes('/^final\\/[A-Za-z0-9') && text.includes('\\.html$/.test(name)'),
    'html 读取策略必须登记在 ARTIFACT_POLICY 正本——移除即红',
  )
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
