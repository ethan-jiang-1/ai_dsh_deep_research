---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-531：多工作区删掉当前筛选目录后侧栏卡死在幽灵路径显示空列表，且相对时间不随时间刷新

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — 删除已选工作区自动收敛回全部空间不露原始路径，wide 态加 60s 定时器刷新相对时间且卸载清理，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

`ResearchSidebarBrowser` 存在两处本地视图状态陈旧（stale UI state）缺陷：

1. **多工作区筛选残留幽灵路径**：当用户拥有 `>= 3` 个工作区、在侧栏工作区切换条选中工作区 B，随后在别处删除了工作区 B（仍剩工作区 A 和 C，故 `workspacesState.items.length > 1` 依然成立）时，`selectedWorkspacePath` 仍指向已删除的路径 B——切换条按钮直接裸露文件系统原始绝对路径，且整个左侧栏过滤为空列表，直到用户手动改回「全部工作区」。
2. **相对时间冻结不刷新**：`ResearchSidebarBrowser` 仅在组件渲染时同步取一次 `const nowMs = Date.now()`，无任何定时刷新机制；若页面停留在当前研究报告且无新会话快照到达，左侧栏所有条目的相对时间（如「刚刚」「18 分钟」）会一直停在首次渲染时的旧值。

## 分诊与授权

- 严重级：P2 — 边缘状态下的显示失真，不阻断核心主路径，但影响长期常驻页面的可信度。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`、`packages/deep-research-pack/src/client/SidebarRowMenu.tsx` / client
- DSH 不变量：verify the world — 视图筛选态与时间显示必须随真实世界状态收敛，不滞留在已失效的快照上
- 触及面：none — 局部组件状态收敛
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 读码已证 + 单测可 100% 复现
边界：client

1. 审阅 [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L113、L175–184）：`selectedWorkspacePath` 无 `useEffect` 或派生校验对齐 `workspacesState.items`，删除当前选中工作区后仍原样传入 `partitionSidebarSessions(..., { workspaceCwd: effectiveWorkspaceCwd })`。
2. 审阅 [SidebarRowMenu.tsx](../../../packages/deep-research-pack/src/client/SidebarRowMenu.tsx)（L177–179）：`workspaces.find((ws) => ws.path === selectedPath)?.title ?? selectedPath` 在找不到工作区时直接回退显示原始路径字符串。
3. 审阅 [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L189）：`const nowMs = Date.now()` 未绑定分钟级 `setInterval`（且组件卸载清理）。

## 根因（假设 → 已证）

已证：
1. `effectiveWorkspaceCwd` 只检查 `workspacesState.items.length > 1`，未检查 `workspacesState.items.some((ws) => ws.path === selectedWorkspacePath)`。
2. 相对时间缺少低频（如每 60s）刷新驱动，完全寄生在无关的外部 re-render 上。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（局部 React 派生校验 + 60s 清理型定时器）
- 受控筛选值引用外部可变集合（`workspacesState.items`）的 key/path 时，渲染层必须做「存在性回退」派生，避免集合缩减后留下悬空筛选条件。

## 修法

待定（本轮只建卡排查，不改代码）。方向参考：
- 将 `effectiveWorkspaceCwd` 派生为：`workspacesState.items.length > 1 && selectedWorkspacePath !== null && workspacesState.items.some((ws) => ws.path === selectedWorkspacePath) ? selectedWorkspacePath : null`，并在 `SidebarWorkspaceBar` 同步传 `effectiveWorkspaceCwd`；
- 增加 `useState(() => Date.now())` + 60s `window.setInterval`（卸载清理、仅在 `wide` 态开启），让相对时间自然演进。

## 修复判据

1. 多工作区下选中 `/ws/b` 后，将 `workspacesState.items` 更新为仅剩 `/ws/a` 和 `/ws/c`，侧栏自动回落「全部工作区」并显示剩余工作区会话，不出现原始路径 `/ws/b` 或假空列表。
2. 页面静置超过 1 分钟且无新会话快照到达时，「刚刚」自动更新为「1 分钟」，卸载组件后无遗留定时器。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-531：删除选中工作区后仍卡死幽灵路径筛选，且静置 1 分钟相对时间保持刚刚不变"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
