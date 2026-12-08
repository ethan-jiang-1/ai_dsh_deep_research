// exploratory-round5-ui-contracts.spec.ts — 第五轮探索批中无独立组件测试的 UI 修复守卫（源码形状 + 打印/布局契约）。
// 负例留证 2026-12-09：BUG-730——DAG 固定像素宽在窄栏裁根节点；红配方：删 compact `width: 100%` 规则 → 本例红。
// 负例留证 2026-12-09：BUG-733——终稿打印无 @media print 收口；红配方：删 module 的 @media print 或 installFinalPrintStyles → 本例红。
// 负例留证 2026-12-09：BUG-734——全屏 studio 分屏前未退 fullscreen；红配方：删 `if (isFullscreen) props.toggleFullscreen?.()` → 本例红。
// 负例留证 2026-12-09：BUG-736——侧栏截断标题无 title；红配方：删行标题的 title={item.title} → 本例红。
// 负例留证 2026-12-09：BUG-739——active orphan 标「只读归档」；红配方：把徽标改回恒 hubReadonlyArchive → 本例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8')

test('BUG-730 compact DAG 按容器宽度缩放（viewBox 比例保留）', () => {
  const css = read('packages/deep-research-pack/src/client/research-graph/graph.module.css')
  assert.match(css, /\.dagWrap\[data-dag-mode='compact'\] \.dagSvg\s*\{[^}]*width:\s*100%/s)
  assert.match(css, /\.dagWrap\[data-dag-mode='compact'\] \.dagSvg\s*\{[^}]*height:\s*auto/s)
})

test('BUG-733 终稿打印：module @media print + 宿主侧收口样式', () => {
  const css = read('packages/deep-research-pack/src/client/research-final/ResearchFinalTab.module.css')
  assert.match(css, /@media print\s*\{[\s\S]*?\.toolbar[\s\S]*?display:\s*none/s)
  const styles = read('packages/deep-research-pack/src/client/contract/styles.ts')
  assert.match(styles, /installFinalPrintStyles/)
  assert.match(styles, /\[data-testid="research-sidebar-shell"\][\s\S]*?display:\s*none/)
  assert.match(styles, /FGIY2q_rightbarCol[\s\S]*?width:\s*100%/)
})

test('BUG-734 分屏看状态在全屏态先退出 fullscreen', () => {
  const src = read('packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  assert.match(src, /if \(isFullscreen\) props\.toggleFullscreen\?\.\(\)\s*\n\s*openStatusPane\(\{ preferNewPane: true \}\)/)
})

test('BUG-736 侧栏行标题全部带 title 全文可恢复', () => {
  const src = read('packages/deep-research-pack/src/client/sidebar/SidebarBrowserSections.tsx')
  const hits = src.match(/title=\{item\.title\}/g) ?? []
  assert.ok(hits.length >= 5, `行标题 title 属性数量不足：${hits.length}`)
})

test('BUG-739 active orphan 徽标不再写「只读归档」', () => {
  const src = read('packages/deep-research-pack/src/client/research-hub/RunsView.tsx')
  assert.match(src, /isLiveLocation \? 'hubReadonlyOrphan' : 'hubReadonlyArchive'/)
  const locales = read('packages/deep-research-pack/src/client/locales/zh-cockpit.ts')
  assert.match(locales, /hubReadonlyOrphan: '只读 · 无归属会话'/)
})
