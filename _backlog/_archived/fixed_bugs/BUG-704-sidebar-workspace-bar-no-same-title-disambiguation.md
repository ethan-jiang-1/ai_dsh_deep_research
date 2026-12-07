---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-704：左侧栏多工作区切换器不区分同名目录（DSH 0.2.2 路径消歧退化）

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `sidebar-partition.ts` 导出 `distinguishingWorkspaceLabels()` 并接入 `SidebarWorkspaceBar` 下拉项与触发器标签，单测与真实 Chromium 复测通过。

## 症状

当用户添加了两个末级目录同名但父路径不同的研究工作区（例如 `/tmp/a/research-workspace` 与 `/tmp/b/research-workspace`），左侧栏 `SidebarWorkspaceBar` 下拉菜单与触发器按钮均只显示裸 `ws.title`，渲染出两条完全一模一样的 `research-workspace`，用户无法分辨当前选中的是哪一个目录。

## 分诊与授权

- 严重级：P1 — 多工作区高频同名目录（如 `workspace` / `research` / `docs`）完全无法辨识，导致在错误目录发起或查看研究
- 表面 / 边界：`packages/deep-research-pack/src/client/SidebarRowMenu.tsx`、`src/lib/workspace/sidebar-partition.ts` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：对齐 DSH 0.2.2 `ui-workspace` `distinguishingPathSuffixes()` 最小区分路径后缀
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `explore-all.mjs` 在真实 Chromium 中创建两个同名 `research-workspace` 目录后 100% 复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 通过 `workspace/create` 注册两个同名目录（如 `.../ws-a/research-workspace` 与 `.../ws-b/research-workspace`）；
2. 点击左侧栏工作区切换按钮 `[data-testid="research-sidebar-ws-picker"]`；
3. 观察菜单项文本为 `["全部空间","research-workspace","research-workspace","添加研究目录…"]`，触发器选中后同样只显示 `research-workspace`。

## 根因（已证）

- DSH 0.2.2 原生 `ui-workspace` 新增了 `distinguishingPathSuffixes()`（`vendor/dsh/packages/client/ui-workspace/src/client/path-suffix.ts`），对同名工作区计算最短可区分尾部路径段；
- 本包在 `priority: -1` 接管 `sidebar.workspaces` 时，`SidebarRowMenu.tsx:289-339`（`SidebarWorkspaceBar`）直接展示 `ws.title`，未计算或展示区分后缀。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `src/lib/workspace/sidebar-partition.ts` 新增纯函数 `distinguishingWorkspaceLabels()`（算法与 DSH 0.2.2 `distinguishingPathSuffixes` 语义对齐：唯一标题保持原样，同名工作区附上最短区分路径后缀），并由 `SidebarWorkspaceBar` 的触发器标签与菜单项共用。

## 修法

1. `src/lib/workspace/sidebar-partition.ts`：导出纯函数 `distinguishingWorkspaceSuffixes(workspaces)`，为存在同名兄弟的工作区计算最短区分尾部路径段（保留原生路径分隔符，唯一标题不加后缀）；
2. `src/client/SidebarRowMenu.tsx`（`SidebarWorkspaceBar`）：
   - 菜单项同时展示标题与区分后缀（或 `ws.title` + `description`/后缀，并在触发器与 `title` 中体现可区分标签），确保同名目录在列表与已选态均一眼可辨；
3. 增补先红后绿单测覆盖同名/异名/多级父路径/Windows 分隔符场景。

## 修复判据

1. 新增 `BUG-704` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中两个同名 `research-workspace` 在切换器菜单与触发器均清晰显示不同父路径后缀；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts` 导出 `distinguishingWorkspaceLabels()` 对齐 DSH 0.2.2 最小区分路径后缀算法；`SidebarRowMenu.tsx` 的 `SidebarWorkspaceBar` 在菜单与按钮触发器均展示消歧标签并附完整路径 `title`；`tests/cockpit/client/research-sidebar.spec.mjs` 增补先红后绿永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-704\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: 同名工作区 A 须带区分后缀，实际：[\"全部空间\",\"research-workspace\",\"research-workspace\",\"unique-lab\",\"添加研究目录…\"]"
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
