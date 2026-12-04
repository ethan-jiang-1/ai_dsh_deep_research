---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-575：`ResearchHubPanel` 忽略左栏当前选中的工作区目录，始终回扫保留会话 `cwd` 所在旧工作区

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — ResearchHubPanel 经 Observable 订阅 sidebar selectedWorkspacePath 过滤并切换活跃会话，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在多工作区模式下，当用户于左侧栏工作区筛选器切换选中了 Workspace B，而 `mainView` 中仍保留着来自 Workspace A 的旧会话时，打开「Research Hub（研究工作台）」仍扫描并展示 Workspace A 的 `drt_*` 研究档案，完全不展示已选中的 Workspace B 中的任何研究。

## 分诊与授权
- 严重级：P1（多工作区切换后进入全局工作台看到的却是另一个项目的档案与方法库，容易在错误目录发起研究或打开错误报告）
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx`（解析工作区目标时未消费 `RESEARCH_SIDEBAR_WORKSPACES_SLOT` 的 `selectedWorkspacePath`）
- DSH 不变量：工作区筛选选中项与全局工作台视图应当保持同一目标工作区一致
- 触及面：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx`
- 授权：待定（需确定「全部工作区 `null`」与指定工作区时 Hub 的聚合/筛选优先级）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3.mjs` `D3_hubIgnoresSelectedWorkspace` 在双临时工作区下渲染 `ResearchHubPanel`。

实测输入：左栏槽 `RESEARCH_SIDEBAR_WORKSPACES_SLOT` 返回 `selectedWorkspacePath: wsB`，会话列表唯一保留会话 `s-a` 的 `cwd: wsA`：
```json
{
  "hubRenderedRunFromWsA": true,
  "hubRenderedRunFromWsB": false
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx` 仅从会话列表挑选 `activeSessionId` 对应的会话与 `cwd` 作为扫描目标，未订阅/消费左侧栏工作区槽位选中的 `selectedWorkspacePath`。

## 牵出的失败类
侧边栏与全局 Hub 各自独立选取“当前工作区”口径，多工作区并发时视图指向分裂。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchHubPanel.tsx",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-hub-panel.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-575：侧栏选中 Workspace B 时 ResearchHubPanel 仍锁定 Workspace A 旧保留会话"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-hub-panel.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
