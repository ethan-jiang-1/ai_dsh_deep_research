---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-741：默认入口下 Hub 为空且无工作区提示/切换

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：ResearchHubPanel/RunsView

## 症状

侧栏「全部空间」+ 当前 blank 在 cdp-ask 工作区时，方法与归档显示「当前筛选下没有 drt_* 研究档案」且无工作区 label/切换；切到 research-workspace 重开才见 6 卡。

## 复现

diag-hub-click vs ws-hub。

## 根因（已证）

Hub 按当前会话 cwd 取 runSource，空则空态；未显示 scoped workspace 或提供切换。

## 修法

Hub 顶栏显示当前工作区并提供切换/回研究工作区；空态说明作用域。

## 修复判据

默认入口可见当前工作区名与切换，empty 不再像全局无数据。

## 证据

runtime/exploratory/shots/diag-hub-click.png；ws-hub.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx",
    "packages/deep-research-pack/src/client/apply.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "packages/deep-research-pack/src/client/research-hub/hub.module.css",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-741\"",
    "exit": 1,
    "output": "Hub 无 hub-workspace-scope / chooseWorkspace，用例红"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
