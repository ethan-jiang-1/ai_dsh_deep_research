---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-708：单工作区默认态隐藏工作区条导致侧栏完全缺失「添加研究目录」UI 入口

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 单工作区头部工具组新增带离场守卫保护的「添加研究目录」图标按钮，单测与真实 Chromium 复测通过。

## 症状

在全新安装或仅配置了 1 个研究工作区的默认状态下，左侧栏中完全找不到任何可见按钮或菜单项可以添加第二个研究目录（`hasWsPicker=false, addWsBtnCount=0`）。用户若想添加新的研究项目目录，只能盲猜未在界面展示的快捷键或退回命令行操作。

## 分诊与授权

- 严重级：P1 — 默认单工作区形态（99% 新用户首屏）直接缺失多项目扩展入口，形成明显的 UI 死胡同
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`、`SidebarRowMenu.tsx`、`SidebarBrowserSections.tsx` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：可发现性原则——核心工作区操作必须具备至少一处可见 UI 入口
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `explore-part3.mjs` 在默认单工作区环境下实测 `hasWsPicker=false, addWsBtnCount=0`
边界：② 客户端单测 + ④ 真实 Chromium

1. 启动仅含 1 个研究工作区的 Web 端；
2. 审视整个左侧栏（顶部、分组头、底部）：无工作区切换器、无「添加研究目录…」按钮。

## 根因（已证）

- `packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx:277` 硬编码 `const showWorkspaceBar = workspacesState.items.length > 1`；
- 全仓唯一挂载 `chooseWorkspace`（`sidebarWorkspaceAdd` / 「添加研究目录…」）的入口就在 `SidebarWorkspaceBar` 下拉菜单内（`SidebarRowMenu.tsx:311`），当 `items.length <= 1` 时该入口连同切换条一并消失。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 单工作区时在侧栏头部控制位（与搜索图标按钮并列，零新增整行视觉噪音）提供轻量的「添加研究目录」图标按钮（`data-testid="research-sidebar-add-workspace"`，带 Tooltip 与 `guardLeave` 保护），保留 V5.5 单工作区零多余条带的克制视觉，同时消除添加工作区死胡同。

## 修法

1. `ResearchSidebarBrowser.tsx`：
   - 抽出 `addWorkspace` 回调（遵守 `guardLeave` 与 `actions.runSafe(chooseWorkspace)`）；
   - 当 `!showWorkspaceBar` 时，构造轻量工具组 `headerTools`（含「添加研究目录」图标按钮 `data-testid="research-sidebar-add-workspace"` + 既有搜索图标按钮）交给 `SidebarBrowserSections` 放在首分组右侧操作位（以及空态/零会话兜底头栏，保证即使 0 会话也能添加工作区）；
   - 当 `showWorkspaceBar`（多工作区）时维持 `SidebarWorkspaceBar`（内含切换 + `添加研究目录…`）+ 搜索按钮；
2. `SidebarBrowserSections.tsx`：兼容渲染该操作组，并在单工作区零会话且未搜索时同样展示顶栏操作位，确保永不消失；
3. 增补先红后绿单测覆盖 0 工作区、1 工作区、多工作区三种形态。

## 修复判据

1. 新增 `BUG-708` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 单工作区态可见且可点击 `[data-testid="research-sidebar-add-workspace"]` 并拉起目录选择弹框；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx` 在单工作区默认态于侧栏首分组右侧工具组提供 `[data-testid="research-sidebar-add-workspace"]`（遵守 `guardLeave` 离场守卫）；`tests/cockpit/client/research-sidebar.spec.mjs` 增补先红后绿永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-708\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-708：单工作区默认态必须提供可见的添加研究目录按钮"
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
