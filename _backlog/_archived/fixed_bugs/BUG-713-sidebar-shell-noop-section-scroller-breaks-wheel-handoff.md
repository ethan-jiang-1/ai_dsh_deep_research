---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-713：左侧栏壳用 `NOOP_SECTION_SCROLLER` 屏蔽了 DSH 0.2.2 侧栏滚轮接力（`SectionScroller`）协议

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 新增 `sidebar-scroll-handoff.ts` 替换 `NOOP_SECTION_SCROLLER`，`ResearchSidebarShell` 与 `ResearchSidebarBrowser`/`SidebarBrowserSections` 完成 DSH 0.2.2 `SectionScroller` 滚轮接力闭环。

## 症状

DSH 0.2.2 原生 `ui-sidebar` 引入了侧栏滚轮接力协议（`SidebarSectionHookContext.useSectionScroller().bindScrollerRef` + `scroll-handoff`）：当用户在左侧栏顶部导航区（如「方法与归档」或加载了 `--inspector` 后的多面板列表）滚动鼠标滚轮时，滚轮手势会平滑接力滚动下方会话列表，且导航区支持随滚动收起。但本包以 `priority: -1` 替换 `sidebar` 时：
1. `ResearchSidebarShell.tsx:44-45` 硬编码了空实现 `NOOP_SECTION_SCROLLER = { bindScrollerRef: () => {} }`；
2. `ResearchSidebarBrowser.tsx` 也从未调用 `useSectionScroller().bindScrollerRef` 绑定列表滚动容器；
导致在矮视口或指针停在左侧栏上半区时滚动滚轮完全失效，DSH 0.2.2 侧栏 `SectionScroller` 槽契约名存实亡。

## 分诊与授权

- 严重级：P1 — DSH 0.2.2 `sidebar` 槽位核心交互契约退化，且阻断了宿主或下游插件（如 `--inspector` 多面板）依赖 `useSectionScroller` 的统一滚动接力
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarShell.tsx`、`ResearchSidebarShell.module.css`、`ResearchSidebarBrowser.tsx`、`SidebarBrowserSections.tsx` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：对齐 DSH 0.2.2 `SidebarRoot` + `scroll-handoff` 槽位协议，不以 noop 空壳吞掉原生 `SectionScroller`
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — 源码 `ResearchSidebarShell.tsx:44-45` 静态空壳 + 真实 DOM `wheel` 事件派发在左侧栏导航区 100% 复现列表 `scrollTop` 保持 `0`
边界：② 客户端单测 + ④ 真实 Chromium

1. 在左侧栏有多条可滚动会话的场景下，将鼠标停在侧栏顶部「方法与归档」导航行上向下滚动鼠标滚轮（`WheelEvent({ deltaY: 120 })`）；
2. 观察下方会话列表滚动容器的 `scrollTop` 纹丝不动（`0`）。

## 根因（已证）

- `packages/deep-research-pack/src/client/ResearchSidebarShell.tsx:44-45` 定义 `const NOOP_SECTION_SCROLLER: SectionScroller = { bindScrollerRef: () => {} }` 且从未注册滚轮接力监听；
- `packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx` 未消费 `props.useSectionScroller` 并绑定到 `SidebarBrowserSections` 的 `.scrollArea` 容器。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `packages/deep-research-pack/src/client/` 新增极薄自包含 `sidebar-scroll-handoff.ts`（对齐 `vendor/dsh/packages/client/ui-sidebar/src/client/scroll-handoff.ts` 协议，处理顶部导航/壳区域滚轮向 `bindScrollerRef` 绑定容器的平滑接力与动量续接，且在 `drawer`/modal/Ctrl 缩放/水平滚轮时礼让原生滚动），接入 `ResearchSidebarShell` 的 `hookContext` 并由 `ResearchSidebarBrowser` → `SidebarBrowserSections` 绑定 `.scrollArea` ref。

## 修法

1. 新建 `packages/deep-research-pack/src/client/sidebar-scroll-handoff.ts`：实现 `createSidebarScrollHandoff()`，返回 `{ bindViewportRef, useSectionScroller }`（支持把发生在侧栏非滚动区/导航区的垂直滚轮手势平滑转交给绑定的 section scroller，保留原生动量与水平/缩放手势豁免，卸载自动移除监听）；
2. `ResearchSidebarShell.tsx`：移除 `NOOP_SECTION_SCROLLER`，使用 `useRef(createSidebarScrollHandoff())` 把 `bindViewportRef` 绑到侧栏内容包装容器，并把真实 `{ useSectionScroller }` 通过 `hookContext` 传给 `RESEARCH_SIDEBAR_WORKSPACES_SLOT`；
3. `ResearchSidebarBrowser.tsx` & `SidebarBrowserSections.tsx`：调用 `props.useSectionScroller?.().bindScrollerRef` 绑定 `.scrollArea` 元素；
4. 增补先红后绿单测验证顶部导航区 `wheel` 事件正确推动 `.scrollArea.scrollTop`、水平/Ctrl 滚轮放行、以及卸载清理监听。

## 修复判据

1. 新增 `BUG-713` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中在侧栏顶部导航区滚动滚轮可流畅驱动会话列表滚动；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：新建 `packages/deep-research-pack/src/client/sidebar-scroll-handoff.ts` 实现 `createSidebarScrollHandoff()`；`ResearchSidebarShell.tsx` 移除 `NOOP_SECTION_SCROLLER` 绑定真实 viewport ref 与 `hookContext`；`ResearchSidebarBrowser.tsx` 与 `SidebarBrowserSections.tsx` 接入 `useSectionScroller().bindScrollerRef`；`tests/cockpit/client/research-sidebar.spec.mjs` 增补先红后绿永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/sidebar-scroll-handoff.ts",
    "packages/deep-research-pack/src/client/ResearchSidebarShell.tsx",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-713\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-713：ResearchSidebarShell 不得继续使用空操作 NOOP_SECTION_SCROLLER"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```
