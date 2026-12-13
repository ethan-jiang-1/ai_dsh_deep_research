// 负例留证 2026-12-09：BUG-770——默认 select 150px 裁掉选项文本；红配方：改回 150px → 本例红。
// 负例留证 2026-12-09：BUG-769——证据路径/TOC L3 11px 对比度 3.71；红配方：改回 tertiary → 本例红。
// 负例留证 2026-12-09：BUG-768——内置方法开始要两次点击；红配方：applyBuiltinReference 改回 setWorkbenchStage(source) → 本例红。
// 负例留证 2026-12-09：BUG-767——390 分屏 EN 原生 Status 页签裁成 Stat；红配方：删 tabStatusShort 分支 → 本例红。
// 负例留证 2026-12-09：BUG-766——plan 非法同时显示「计划版本未知」；红配方：恢复 statusPlanVersionUnknown 行 → 本例红。
// 负例留证 2026-12-09：BUG-765——plan 非法只显示「计划文件非法」无明细；红配方：删 detailKey → 本例红。
// 负例留证 2026-12-09：BUG-764——delivered.json 非法只显示泛化回执错误；红配方：删 receipt detail 行 → 本例红。
// 负例留证 2026-12-09：BUG-763——核查清单筛选切走再回丢「全部」；红配方：删受控 filter/父级 state → 本例红。
// 负例留证 2026-12-09：BUG-756——分屏引用再把报告列拆成 287px；红配方：preferNewPane 改回 true → 本例红。
// 负例留证 2026-12-09：BUG-743——无投影 lead 报告被归入其他对话；红配方：classify 改回 other → 本例红。
// 负例留证 2026-12-09：BUG-742——宿主 Escape 绕过脏草稿守卫；红配方：删 MethodLibraryView capture keydown → 本例红。
// 负例留证 2026-12-09：BUG-735——文件树 final.md 与 openFinal(final/vN.md) 生成两个终稿页签；红配方：删 duplicateFinalTabIds 的 run 归并 → 本例红。
// 负例留证 2026-12-09：BUG-762——窄分屏状态横向溢出无滚动提示；红配方：删 root scrollbar 规则 → 本例红。
// 负例留证 2026-12-09：BUG-761——390 Hub 复制路径被裁成复制路；红配方：删 copyPathBtn min-width 84px → 本例红。
// 负例留证 2026-12-09：BUG-760——移动抽屉末行被 footer 盖住；红配方：删 mobile padding-bottom 72px → 本例红。
// 负例留证 2026-12-09：BUG-759——EN 分屏状态视图切换裁掉 Reasoning；红配方：恢复 Progress & coverage → 本例红。
// 负例留证 2026-12-09：BUG-758——EN 1024 分屏工具栏显示 Rea…/Clai…；红配方：把 narrowTabs 改回 isCompactViewport → 本例红。
// 负例留证 2026-12-09：BUG-753——交付胶囊 hover 写简报但点击开终稿；红配方：把 pillHoverDelivered 改回简报 → 本例红。
// 负例留证 2026-12-09：BUG-750——窄容器矩阵右列被藏且无提示；红配方：删 matrixHint/container 规则 → 本例红。
// 负例留证 2026-12-09：BUG-749——窄分屏队员计数器被标题 min-width:auto 顶出；红配方：删 BUG-749 CSS 块 → 本例红。
// 负例留证 2026-12-09：BUG-741——Hub 空态不显示工作区作用域；红配方：删 hub-workspace-scope/chooseWorkspace → 本例红。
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
import { duplicateFinalTabIds } from '../../../packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts'
import { partitionSidebarSessions } from '../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts'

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

test('BUG-749 窄分屏队员标题让位，计数器保持可达', () => {
  const css = read('packages/deep-research-pack/src/client/research-status/status.module.css')
  assert.match(css, /BUG-749[\s\S]*?\[data-disclosure-row\]\)\s*\{[^}]*min-width:\s*0/s)
  assert.match(css, /span\[class\*="_title_"\][\s\S]*?text-overflow:\s*ellipsis/s)
})

test('BUG-750 议题矩阵窄容器显示横向滚动提示与可见滚动条', () => {
  const css = read('packages/deep-research-pack/src/client/research-status/status.module.css')
  assert.match(css, /@container \(max-width: 560px\)[\s\S]*?\.matrixHint[\s\S]*?display:\s*block/s)
  const radar = read('packages/deep-research-pack/src/client/research-status/QualityRadar.tsx')
  assert.match(radar, /statusMatrixScrollHint/)
})

test('BUG-741 Hub 显式标出工作区并提供切换入口', () => {
  const hub = read('packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx')
  assert.match(hub, /data-testid="hub-workspace-scope"/)
  assert.match(hub, /chooseWorkspace\(\)/)
  assert.match(hub, /hubWorkspaceSwitch/)
  const apply = read('packages/deep-research-pack/src/client/apply.ts')
  assert.match(apply, /chooseWorkspace,\s*\n\s*readStoredSessionId/)
})

test('BUG-753 交付胶囊 hover 文案与实际点击（终稿）一致', () => {
  const zh = read('packages/deep-research-pack/src/client/locales/zh-cockpit.ts')
  assert.match(zh, /pillHoverDelivered: '[^']*终稿/)
  assert.doesNotMatch(zh, /pillHoverDelivered: '[^']*简报/)
  const en = read('packages/deep-research-pack/src/client/locales/en-cockpit.ts')
  assert.match(en, /pillHoverDelivered: '[^']*final report/)
})


test('BUG-758 终稿工具栏 <720px 用短标签，EN 1024 分屏不再显示 Rea…/Clai…', () => {
  const src = read('packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx')
  assert.match(src, /narrowTabs = isCompactViewport \|\| \(toolbarWidth !== null && toolbarWidth < 720\)/)
  assert.match(src, /finalTabReaderShort/)
  assert.match(src, /finalTabAuditShort/)
  const en = read('packages/deep-research-pack/src/client/locales/en-cockpit.ts')
  assert.match(en, /finalTabReaderShort: 'Read'/)
  assert.match(en, /finalTabAuditShort: 'Audit'/)
})

test('BUG-759 EN 状态视图切换在窄分屏用 Progress/Graph，不再裁掉 Reasoning', () => {
  const en = read('packages/deep-research-pack/src/client/locales/en-v55.ts')
  assert.match(en, /statusViewOverview: 'Progress'/)
  assert.match(en, /statusViewGraph: 'Graph'/)
})

test('BUG-760 移动抽屉底部留出 native footer 高度', () => {
  const css = read('packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.module.css')
  assert.match(css, /@media \(max-width: 768px\)[\s\S]*?padding-bottom: 72px/s)
})

test('BUG-761 Hub「复制路径」按钮在 390 不再被裁成「复制路」', () => {
  const src = read('packages/deep-research-pack/src/client/research-hub/RunsView.tsx')
  assert.match(src, /className=\{css\.copyPathBtn\}/)
  assert.match(src, /title=\{t\('hubCopyPath'\)\}/)
  const css = read('packages/deep-research-pack/src/client/research-hub/hub.module.css')
  assert.match(css, /\.copyPathBtn[\s\S]*?min-width: 84px/)
})

test('BUG-762 窄分屏状态根有可见横向滚动条', () => {
  const css = read('packages/deep-research-pack/src/client/research-status/status.module.css')
  assert.match(css, /BUG-762[\s\S]*?\.root::-webkit-scrollbar[\s\S]*?height: 6px/s)
})

test('BUG-735 同一 run 的终稿页签按 contentId 去重，保留 final.md', () => {
  const base = 'dsh-resource://file/session/s1/workspace/research-workspace/drt_x/'
  const tabs = [
    { sessionId: 's1', tabId: 't1', kind: 'research-final', contentId: base + 'final/v1.md' },
    { sessionId: 's1', tabId: 't2', kind: 'research-final', contentId: base + 'final.md' },
    { sessionId: 's2', tabId: 't3', kind: 'research-final', contentId: base + 'final.md' },
    { sessionId: 's1', tabId: 't4', kind: 'research-evidence', contentId: base + 'evidence/c1.md' },
    { sessionId: 's1', tabId: 't5', kind: 'research-final', contentId: 'dsh-resource://file/session/s1/workspace/research-workspace/drt_y/final.md' },
  ]
  assert.deepEqual(duplicateFinalTabIds(tabs), ['t1'], '只关闭同 session 同 run 的旧终稿；跨 session/run/kind 不动')
  const noFinal = tabs.filter(t => !t.contentId.endsWith('/final.md'))
  assert.deepEqual(duplicateFinalTabIds(noFinal).length, 0, '无重复时零关闭')
})

test('BUG-743 无投影的 lead 会话进入 pending，不再冒充普通对话', () => {
  const base = { id: 's1', title: 'delivered report', blank: false, updatedAt: 1, agentPreset: 'lead', projection: null }
  const chat = { id: 's2', title: 'plain chat', blank: false, updatedAt: 1, agentPreset: 'analyst', projection: null }
  const partitioned = partitionSidebarSessions([base, chat])
  assert.deepEqual(partitioned.pending.map(x => x.id), ['s1'], 'lead 无投影进待识别')
  assert.deepEqual(partitioned.other.map(x => x.id), ['s2'], '非 lead 普通对话保持 other')
  const sections = read('packages/deep-research-pack/src/client/sidebar/SidebarBrowserSections.tsx')
  assert.match(sections, /data-sidebar-section="pending"/)
  assert.match(sections, /sidebarSectionPending/)
})

test('BUG-742 方法编辑 portal 的 Escape 先过脏草稿守卫', () => {
  const src = read('packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx')
  assert.match(src, /addEventListener\('keydown', onKeyDown, true\)/)
  assert.match(src, /leaveStatusRef\.current\(\) === 'allow'/)
  assert.match(src, /event\.stopPropagation\(\)/)
})

test('BUG-756 分屏点引用不再 preferNewPane，报告列不被压到 287px', () => {
  const src = read('packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  assert.match(src, /preferNewPane: isFullscreen/)
  assert.doesNotMatch(src, /openResource\([^\n]+, \{ preferNewPane: true \}\)/)
})

test('BUG-763 核查清单筛选由父级持有，切换证据视图返回不丢', () => {
  const view = read('packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx')
  assert.match(view, /filter\?: ClaimRiskFilter/)
  assert.match(view, /onFilterChange/)
  const tab = read('packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  assert.match(tab, /const \[claimsFilter, setClaimsFilter\]/)
  assert.match(tab, /onFilterChange={setClaimsFilter}/)
})

test('BUG-764 delivered.json 非法/空/读失败显示具体明细', () => {
  const tab = read('packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  assert.match(tab, /statusReceiptInvalidDetail/)
  assert.match(tab, /statusReceiptEmptyDetail/)
  assert.match(tab, /statusReceiptReadFailedDetail/)
})

test('BUG-765 plan invalid/empty 的 notice 带可翻译明细', () => {
  const state = read('packages/deep-research-pack/src/client/research-status/status-state.ts')
  assert.match(state, /statusPlanInvalidDetail/)
  assert.match(state, /statusPlanEmptyDetail/)
  const tab = read('packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  assert.match(tab, /notice\.detailKey/)
})

test('BUG-766 plan 非法时不再同时显示「计划版本未知」矛盾文案', () => {
  const tab = read('packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  assert.doesNotMatch(tab, /statusPlanVersionUnknown/)
})

test('BUG-767 390 分屏 EN 原生 Status 页签用短标题，不再裁成 Stat', () => {
  const apply = read('packages/deep-research-pack/src/client/apply.ts')
  assert.match(apply, /tabStatusShort/)
  assert.match(apply, /innerWidth < 480/)
  const en = read('packages/deep-research-pack/src/client/locales/en.ts')
  assert.match(en, /tabStatusShort: 'Info'/)
})

test('BUG-768 内置方法「以此为基础开始」直接进访谈，不再二次落到 source 选择', () => {
  const state = read('packages/deep-research-pack/src/client/method-library/useDraftState.ts')
  const start = state.indexOf('const applyBuiltinReference')
  const end = state.indexOf('const startBlank', start)
  const fn = state.slice(start, end)
  assert.match(fn, /startBuiltinSource\(/)
  assert.doesNotMatch(fn, /setWorkbenchStage\('source'\)/)
})

test('BUG-769 证据路径与 TOC L3 小字对比度用 secondary 令牌', () => {
  const css = read('packages/deep-research-pack/src/client/research-final/ResearchFinalTab.module.css')
  assert.match(css, /\.studioEvidencePath \{[^}]*color: var\(--dsw-alias-label-secondary\)/s)
  assert.match(css, /\.tocSubItemL3 \{[^}]*color: var\(--dsw-alias-label-secondary\)/s)
})

test('BUG-770 项目默认 select 宽度不再把「自动（由 Lead 判断）」截成省略号', () => {
  const css = read('packages/deep-research-pack/src/client/defaults/defaults.module.css')
  assert.match(css, /\.controlFixed \{[^}]*flex: 0 1 190px/s)
})

// 负例留证 2026-12-13：BUG-796——`path.indexOf('drt_')` 命中父目录 `my_drt_workspace`，把
// drt_alpha 与 drt_beta 归成同一分组互关页签。红配方：恢复无边界 indexOf → 本例返回 ['t-beta']。
test('BUG-796：父目录含 drt_ 子串时不同 run 不互关；同 bundle 仍去重', () => {
  const base = 'dsh-resource://file/session/s1/projects/my_drt_workspace/'
  const tabs = [
    { sessionId: 's1', tabId: 't-alpha', kind: 'research-final', contentId: base + 'drt_alpha/final.md' },
    { sessionId: 's1', tabId: 't-beta', kind: 'research-final', contentId: base + 'drt_beta/final/v1.md' },
  ]
  assert.deepEqual(duplicateFinalTabIds(tabs), [], '不同 bundle 不得互相关闭')
  const same = [
    { sessionId: 's1', tabId: 't-a1', kind: 'research-final', contentId: base + 'drt_alpha/final/v1.md' },
    { sessionId: 's1', tabId: 't-a2', kind: 'research-final', contentId: base + 'drt_alpha/final.md' },
  ]
  assert.deepEqual(duplicateFinalTabIds(same), ['t-a1'], '同 bundle 仍保留 final.md')
})
